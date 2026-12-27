// combat.js
import {
  REALM_NAMES,
  STYLE_COUNTERS,
  FORBIDDEN_ART_TYPES,
  getAlignmentRule,
  syncSectLeaderVacancy,
  getRealmQualitativeStage,
  getArtSlotRole,
  isCenturyGeniusChar,
  getTalentInfo,
  getConstitutionInfo,
  getPersonalRealmCeiling,
  evaluateRealmBreakthroughRules,
  acclaimSupremeSectOnNaturalRealm,
  calculateSectHistoryBreakdown
} from "./realmRules.js";
import { generateJianghuTitle } from "./naming.js";

export { REALM_NAMES };

const SEASONS = ["", "봄", "여름", "가을", "겨울"];
const BASE_REALM_POWER = [75, 135, 225, 360, 540, 790, 1120, 1650];
const BREAKTHROUGH_REP_REWARD = [0, 2, 6, 30, 65, 130, 220, 340];

const BREAKTHROUGH_PREREQS = {
  1: { minMastery: 45, minInsight: 0,  needEvolvedOrLegacy: false, needLegacy: false },
  2: { minMastery: 70, minInsight: 0,  needEvolvedOrLegacy: false, needLegacy: false },
  3: { minMastery: 85, minInsight: 65, needEvolvedOrLegacy: false, needLegacy: false, altFeats: 3 },
  4: { minMastery: 90, minInsight: 72, needEvolvedOrLegacy: true,  needLegacy: false },
  5: { minMastery: 95, minInsight: 78, needEvolvedOrLegacy: true,  needLegacy: true },
  6: { minMastery: 96, minInsight: 84, needEvolvedOrLegacy: true,  needLegacy: true },
  7: { minMastery: 98, minInsight: 88, needEvolvedOrLegacy: true,  needLegacy: true }
};

function clamp(val, min, max) {
  return Math.max(min, Math.min(max, val));
}

function fullName(c) {
  if (!c) return "미상";
  return `${c.familyName || ""}${c.givenName || ""}`;
}

function getCal(state) {
  return state.world?.dimension?.calendarName || "신력";
}

function nextId(state, prefix) {
  state.meta.seq = (state.meta.seq || 1) + 1;
  return `${prefix}_${String(state.meta.seq).padStart(4, "0")}`;
}

function ensureMilestones(sect) {
  if (!sect.milestones) {
    sect.milestones = {
      peakRankAchieved: 0,
      peakAchievedYear: 0,
      majorFeats: 0,
      geniusFastTrackUntil: 0,
      lowActivityYears: 0
    };
  }
  return sect.milestones;
}

function pushCombatLog(state, payload) {
  const year = state.meta.worldYear;
  const season = state.meta.season;
  const log = {
    id: nextId(state, `log_${year}_${season}`),
    year,
    season,
    turn: state.meta.turn,
    type: payload.type,
    importance: payload.importance ?? 2,
    refs: {
      sectIds: payload.refs?.sectIds ?? [],
      charIds: payload.refs?.charIds ?? [],
      artIds: payload.refs?.artIds ?? []
    },
    outcome: payload.outcome ?? {},
    narrative: payload.narrative
  };
  state.chronicle.push(log);
  return log;
}

function syncHistoryScore(state, sect) {
  if (!sect) return;
  sect.historyScore = calculateSectHistoryBreakdown(state, sect).total;
}

// =========================================================
// 1. 후기지수(제자) 출전 자격 판정 · 장착 무공 · 합격진 · 개인 신병
// =========================================================
export function getJuniorEligibleMembers(state, sectId) {
  const sect = state.sects?.[sectId];
  const allActive = Object.values(state.characters || {}).filter(
    (c) => c.sectId === sectId && c.status === "active" && !c.crippled
  );
  if (!sect || allActive.length === 0) {
    return { members: [], fallbackUsed: false, excludedCount: 0 };
  }

  const leader = sect.leaderId ? state.characters?.[sect.leaderId] : null;
  let baseGen = 0;
  if (leader && typeof leader.absGen === "number") {
    baseGen = leader.absGen;
  } else {
    const gens = allActive.map((c) => c.absGen).filter((g) => typeof g === "number");
    baseGen = gens.length ? Math.min(...gens) : 0;
  }

  const positionHolderIds = new Set(Object.values(sect.positions || {}).filter(Boolean));

  // 수장 · 장로 배분(absGen <= baseGen) · 4대 보직 장로 · 객경장로 제외 = 후기지수(일대·이대·삼대 제자)
  const strictJuniors = allActive.filter((c) => {
    if (c.id === sect.leaderId) return false;
    if (positionHolderIds.has(c.id)) return false;
    if (c.role === "객경장로" || c.role === "태상장로" || c.role === "장로") return false;
    if (typeof c.absGen === "number" && c.absGen <= baseGen) return false;
    return true;
  });

  if (strictJuniors.length > 0) {
    return {
      members: strictJuniors,
      fallbackUsed: false,
      excludedCount: allActive.length - strictJuniors.length
    };
  }

  // 제자층이 얇아 보직 장로만 남은 경우: 수장만 제외한 인원으로 1차 완화
  const nonLeader = allActive.filter((c) => c.id !== sect.leaderId);
  if (nonLeader.length > 0) {
    return {
      members: nonLeader,
      fallbackUsed: true,
      excludedCount: allActive.length - nonLeader.length
    };
  }

  // 초창기 1인 문파 등 제자가 전무한 경우만 예외적으로 수장 출전 허용
  return {
    members: allActive,
    fallbackUsed: true,
    excludedCount: 0
  };
}

export function getEquippedArtEntries(state, char) {
  return Object.entries(char?.learnedArts || {})
    .filter(([artId, info]) => Boolean(state.martialArts?.[artId]) && Boolean(info?.equipped))
    .map(([artId, info]) => ({ art: state.martialArts[artId], info }))
    .sort((a, b) => (b.info.mastery || 0) - (a.info.mastery || 0));
}

function getAllLearnedArtEntries(state, char) {
  return Object.entries(char?.learnedArts || {})
    .filter(([artId]) => Boolean(state.martialArts?.[artId]))
    .map(([artId, info]) => ({ art: state.martialArts[artId], info }))
    .sort((a, b) => Number(b.info.equipped) - Number(a.info.equipped) || (b.info.mastery || 0) - (a.info.mastery || 0));
}

export function getPrimaryArtEntry(state, char, overrideArtId = null) {
  if (!char) return null;

  if (overrideArtId && char.learnedArts?.[overrideArtId] && state.martialArts?.[overrideArtId]) {
    return { art: state.martialArts[overrideArtId], info: char.learnedArts[overrideArtId] };
  }

  if (
    char.primaryArtId &&
    char.learnedArts?.[char.primaryArtId]?.equipped &&
    state.martialArts?.[char.primaryArtId]
  ) {
    return { art: state.martialArts[char.primaryArtId], info: char.learnedArts[char.primaryArtId] };
  }

  const equipped = getEquippedArtEntries(state, char);
  if (equipped.length > 0) return equipped[0];

  const all = getAllLearnedArtEntries(state, char);
  return all[0] || null;
}

export function getArtLineageRootId(state, artId) {
  let curId = artId;
  const visited = new Set();
  for (let i = 0; i < 12; i++) {
    if (!curId || visited.has(curId)) break;
    visited.add(curId);
    const art = state.martialArts?.[curId];
    if (!art) break;
    const parentId = art.evolution?.parentArtId;
    if (!parentId || !state.martialArts?.[parentId]) return curId;
    curId = parentId;
  }
  return curId || null;
}

export function evaluateFormationSynergy(state, teamPlan = []) {
  const empty = {
    active: false,
    name: null,
    count: 0,
    powerMult: 1.0,
    halveWeakness: false,
    memberIds: [],
    rootArtId: null,
    rootArtName: null
  };
  if (!Array.isArray(teamPlan) || teamPlan.length < 2) return empty;

  const groups = new Map();
  for (const slot of teamPlan) {
    const char = slot?.char || (slot?.charId ? state.characters?.[slot.charId] : null);
    if (!char || char.status !== "active" || !char.sectId) continue;
    if (typeof char.absGen !== "number") continue;

    const artEntry = getPrimaryArtEntry(state, char, slot?.artId || null);
    const rootId = artEntry?.art?.id ? getArtLineageRootId(state, artEntry.art.id) : null;
    if (!rootId) continue;

    const key = `${char.sectId}::${char.absGen}::${rootId}`;
    if (!groups.has(key)) groups.set(key, { rootId, ids: [] });
    const g = groups.get(key);
    if (!g.ids.includes(char.id)) g.ids.push(char.id);
  }

  let best = null;
  for (const g of groups.values()) {
    if (g.ids.length >= 2 && (!best || g.ids.length > best.ids.length)) {
      best = g;
    }
  }
  if (!best) return empty;

  const isThree = best.ids.length >= 3;
  const rootArt = state.martialArts?.[best.rootId];
  return {
    active: true,
    name: isThree ? "삼재합격진(三才陣)" : "양의합격진(兩儀陣)",
    count: best.ids.length,
    powerMult: isThree ? 1.20 : 1.12,
    halveWeakness: true,
    memberIds: [...best.ids],
    rootArtId: best.rootId,
    rootArtName: rootArt?.name || "동문 원류"
  };
}

export function checkInnerOuterHarmony(state, char) {
  const equipped = getEquippedArtEntries(state, char);
  if (equipped.length === 0) {
    return { hasHarmony: false, hasElementConflict: false, roles: [] };
  }

  const roles = new Set(equipped.map((e) => getArtSlotRole(e.art.category)));
  const hasAttack = roles.has("attack") || roles.has("trick");
  const hasInner = roles.has("inner");
  const hasMovement = roles.has("movement");
  const hasHarmony = hasAttack && hasInner && hasMovement;

  const elements = new Set(equipped.map((e) => e.art.element || "무"));
  const con = getConstitutionInfo(char);
  const hasElementConflict =
    elements.has("음") && elements.has("양") && con?.id !== "yin_yang_harmony";

  return { hasHarmony, hasElementConflict, roles: Array.from(roles) };
}

export function getCharacterGearBonus(state, char, primaryArt = null) {
  if (!char || !Array.isArray(char.gearIds) || char.gearIds.length === 0) {
    return { powerBonus: 0, demonResist: 0, gearNames: [] };
  }

  let powerBonus = 0;
  let demonResist = 0;
  const gearNames = [];

  for (const gid of char.gearIds) {
    const g = state.gears?.[gid];
    if (!g) continue;
    let p = Number(g.powerBonus) || 0;
    if (g.gearType === "weapon" && g.weaponCategory && primaryArt?.category === g.weaponCategory) {
      p = Math.round(p * 1.25);
    }
    powerBonus += p;
    demonResist += Number(g.demonResist) || 0;
    gearNames.push(g.name);
  }

  return {
    powerBonus: Math.min(180, powerBonus),
    demonResist: Math.min(60, demonResist),
    gearNames
  };
}

// =========================================================
// 2. 업적 기반 강호 별호(別號) 자동 수여
// =========================================================
const PROTECTED_TITLES = new Set(["대종사", "천하제일인", "만고의 기재"]);

export function tryAwardJianghuTitle(state, char, achievementType, art = null) {
  if (!char || char.status === "dead") return null;
  if (char.title && PROTECTED_TITLES.has(char.title)) return null;
  if (char.title && achievementType !== "nemesis_kill" && achievementType !== "life_death_break") {
    return null;
  }

  const usedTitles = new Set(
    Object.values(state.characters || {})
      .map((c) => c?.title)
      .filter(Boolean)
  );
  const con = getConstitutionInfo(char);
  const primaryArt = art || getPrimaryArtEntry(state, char)?.art || null;
  const newTitle = generateJianghuTitle({
    art: primaryArt,
    constitution: con,
    achievementType,
    usedTitles
  });
  if (!newTitle) return null;

  char.title = newTitle;
  const sect = char.sectId ? state.sects?.[char.sectId] : null;
  if (sect) {
    sect.resources.reputation += 12;
    syncHistoryScore(state, sect);
  }

  const reasonMap = {
    duel_streak: "비무 5연승의 기세로",
    nemesis_kill: "불구대천의 원수를 베어 넘긴 일전으로",
    life_death_break: "생사의 기로에서 자질의 한계를 부순 기적으로",
    poison_master: "독공의 극의를 깨우친 위명으로",
    forbidden_master: "금기 마공을 대성한 공포의 이름으로",
    mastery_peak: "무공 초식을 대성 각성시킨 경지로",
    realm_peak: `${REALM_NAMES[char.realm?.rankIndex ?? 4]}의 위용으로`
  };

  pushCombatLog(state, {
    type: "jianghu_title_earned",
    importance: 2,
    refs: { charIds: [char.id], sectIds: sect ? [sect.id] : [], artIds: primaryArt ? [primaryArt.id] : [] },
    outcome: { title: newTitle, achievementType },
    narrative: `${getCal(state)} ${state.meta.worldYear}년 ${SEASONS[state.meta.season] || ""}, ${sect ? sect.name + "의 " : ""}${fullName(char)}이(가) ${reasonMap[achievementType] || "강호의 활약으로"} '${newTitle}'이라는 별호를 얻었다.`
  });

  return newTitle;
}

// =========================================================
// 3. 실효 능력치 계산
// =========================================================
export function getEffectiveStats(state, char) {
  if (!char) {
    return { physique: 50, insight: 50, mind: 50, legacyInsightAdd: 0, agingDecay: 0, legacy: null, con: null };
  }

  const legacy = char.mentorLegacyId ? state.legacies?.[char.mentorLegacyId] || null : null;
  const legacyInsightAdd = Number(legacy?.bonus?.insightAdd) || 0;
  const con = getConstitutionInfo(char);
  const rawDecay = Math.max(0, Number(char.agingDecay) || 0);
  const agingDecay = con?.id === "iron_bones" ? Math.floor(rawDecay * 0.55) : rawDecay;

  let conPhysique = 0;
  let conInsight = 0;
  let conMind = 0;
  if (con) {
    if (con.id === "yin_block" && !con.awakened) conPhysique -= 14;
    if (con.id === "iron_bones") conPhysique += 10;
    if (con.id === "dao_embryo") conInsight += 6;
    if (con.id === "killing_star") conMind -= 8;
  }

  const physique = Math.max(18, Math.round((Number(char.stats?.physique) || 50) + conPhysique - agingDecay));
  const insight = Math.max(20, Math.round((Number(char.stats?.insight) || 50) + conInsight + legacyInsightAdd));
  const mind = Math.max(20, Math.round((Number(char.stats?.mind) || 50) + conMind - Math.floor(agingDecay * 0.25)));

  return { physique, insight, mind, legacyInsightAdd, agingDecay, legacy, con };
}

// =========================================================
// 4. 경지 돌파 확률 · 정사마 규칙 반영 · 반로환동
// =========================================================
export function calculateBreakthroughChance(state, char, options = {}) {
  if (!char || char.status === "dead") {
    return { canAttempt: false, reason: "생존 인물이 아닙니다.", chance: 0, qiDeviationRisk: 0 };
  }
  if (char.crippled) {
    return { canAttempt: false, reason: "단전이 파괴되어 더 이상 무공 경지를 돌파할 수 없습니다.", chance: 0, qiDeviationRisk: 0 };
  }
  if (char.status !== "active") {
    const label =
      char.status === "secluded" ? "폐관수련 중" :
      char.status === "roaming" ? "강호 유람 중" :
      char.status === "retired" ? "은거 중" : "부상 회복 중";
    return { canAttempt: false, reason: `현재 ${label}이라 돌파를 시도할 수 없습니다.`, chance: 0, qiDeviationRisk: 0 };
  }

  const curRank = char.realm?.rankIndex ?? 0;
  const targetRank = curRank + 1;
  if (targetRank >= REALM_NAMES.length) {
    return { canAttempt: false, reason: "이미 천하 극경인 자연경에 도달했습니다.", chance: 0, qiDeviationRisk: 0 };
  }
  if ((char.realm?.exp ?? 0) < 100) {
    return { canAttempt: false, reason: `경지 수련 경험치가 100%에 도달해야 합니다 (현재 ${Number(char.realm?.exp || 0).toFixed(1)}%).`, chance: 0, qiDeviationRisk: 0 };
  }

  const bottleneckTurns = Math.max(0, Number(char.realm?.bottleneckTurns) || 0);
  if (bottleneckTurns > 0) {
    return {
      canAttempt: false,
      reason: `병목 정체 중 (${bottleneckTurns}분기 남음 · 천지영약 복용 또는 문답·비무 깨달음으로 단축 가능)`,
      chance: 0,
      qiDeviationRisk: 0
    };
  }

  const sect = char.sectId ? state.sects?.[char.sectId] : null;
  const alignRule = getAlignmentRule(sect);
  const eff = getEffectiveStats(state, char);
  const con = eff.con;
  const talent = getTalentInfo(char);
  const genius = isCenturyGeniusChar(char);

  if (con?.id === "yin_block" && !con.awakened && targetRank >= 2) {
    return {
      canAttempt: false,
      reason: "미각성 구음절맥이 경맥을 막고 있어 일류 이상으로 나아갈 수 없습니다. 먼저 절맥을 타통하세요.",
      chance: 0,
      qiDeviationRisk: 0
    };
  }

  const learned = getAllLearnedArtEntries(state, char);
  const maxMastery = learned.length ? Math.max(...learned.map((x) => Number(x.info.mastery) || 0)) : 0;
  const hasIntactHighArt = learned.some(
    (x) => (x.art.evolution?.generation || 1) >= 2 && x.art.integrity === "intact" && (x.info.mastery || 0) >= 85
  );
  const hasLegacy = Boolean(eff.legacy) || (sect ? Object.values(state.legacies || {}).some((l) => l.sectId === sect.id) : false);
  const totalFeats = (char.feats?.duelsWon || 0) + (char.feats?.commissionsDone || 0);

  const pre = BREAKTHROUGH_PREREQS[targetRank];
  if (pre) {
    if (maxMastery < pre.minMastery) {
      return {
        canAttempt: false,
        reason: `${REALM_NAMES[targetRank]} 돌파에는 무공 숙련도 ${pre.minMastery}% 이상 필요 (현재 ${maxMastery}%)`,
        chance: 0,
        qiDeviationRisk: 0
      };
    }
    if (!genius && pre.minInsight > 0) {
      const featPass = pre.altFeats && totalFeats >= pre.altFeats;
      if (eff.insight < pre.minInsight && !featPass) {
        return {
          canAttempt: false,
          reason: pre.altFeats
            ? `실효 오성 ${pre.minInsight}+ 또는 실전·의뢰 공적 ${pre.altFeats}회 이상 필요 (현재 오성 ${eff.insight} / 공적 ${totalFeats}회)`
            : `실효 오성 ${pre.minInsight} 이상 필요 (현재 ${eff.insight})`,
          chance: 0,
          qiDeviationRisk: 0
        };
      }
    }
    if (!genius && pre.needEvolvedOrLegacy && !hasIntactHighArt && !hasLegacy && maxMastery < 95) {
      return {
        canAttempt: false,
        reason: "2세대+ 완본 절학(숙련 85%+) 또는 선대 유산 전승이 필요합니다.",
        chance: 0,
        qiDeviationRisk: 0
      };
    }
    if (!genius && pre.needLegacy && !hasLegacy) {
      return {
        canAttempt: false,
        reason: `${REALM_NAMES[targetRank]} 이상은 문파 선대 유산의 전승이 필수입니다.`,
        chance: 0,
        qiDeviationRisk: 0
      };
    }
  }

  const pillsUsed = clamp(Math.floor(Number(options.pillsUsed ?? 0)), 0, 3);
  const useElixir = Boolean(options.useElixir);

  const rule = evaluateRealmBreakthroughRules(state, char, targetRank, { useElixir });
  if (!rule.allowed) {
    return { canAttempt: false, reason: rule.reason || "현재 조건으로 돌파할 수 없습니다.", chance: 0, qiDeviationRisk: 0 };
  }

  const trainingLv = Number(sect?.facilities?.trainingGround) || 0;
  const seclusionBonus = Math.max(0, Number(char.realm?.seclusionBonus) || 0);
  const insightBonus = (eff.insight - 55) * 0.0022;
  const facilityBonus = trainingLv * 0.015;
  const legacyBonus = Number(eff.legacy?.bonus?.breakthroughRateAdd) || 0;
  const seclusionLockBonus = sect?.seclusionLock ? 0.04 : 0;

  const itemEffMult = con?.id === "poison_immune" ? 1.3 : 1.0;
  const pillBonus = pillsUsed * 0.035 * itemEffMult;
  const elixirBonus = useElixir ? 0.16 * itemEffMult : 0;

  const talentBonus =
    talent.id === "century_genius" ? (targetRank >= 6 ? 0.07 : 0.14) :
    talent.id === "genius" ? 0.07 :
    talent.id === "prodigy" ? 0.03 : 0;

  const conBonus =
    con?.id === "martial_body" ? 0.10 :
    con?.id === "dao_embryo" ? 0.06 :
    (con?.id === "yin_block" && !con.awakened) ? -0.15 : 0;

  // 정사마 고경지 돌파 차이: 정파(절정+ +5%), 사파(절정+ ×0.85)
  const alignHighAdd = targetRank >= 3 ? alignRule.highRankBreakAdd : 0;
  const alignHighMult = targetRank >= 3 ? alignRule.highRankBreakMult : 1.0;

  const adjustedBase = (rule.baseRate || 0.20) * 0.76;
  const rawRate = clamp(
    (adjustedBase + insightBonus + facilityBonus + legacyBonus + seclusionLockBonus + pillBonus + elixirBonus + seclusionBonus + talentBonus + conBonus + alignHighAdd) * alignHighMult,
    0.008,
    0.88
  );

  const tierMult = rule.tierMultiplier ?? 1;
  const scarcityMult = rule.scarcityMultiplier ?? 1;
  const naturalMult = rule.naturalCycleMult ?? 1;

  const chance = Number(
    clamp(rawRate * tierMult * scarcityMult * naturalMult, 0.001, genius ? 0.88 : 0.78).toFixed(4)
  );

  const innerDemon = Math.max(0, Number(char.innerDemon) || 0);
  const gearInfo = getCharacterGearBonus(state, char);
  let baseRisk = 0.09 + targetRank * 0.048 + innerDemon * 0.0026;
  if (rule.personalLimitBreak) baseRisk += 0.10;
  if (rule.eraBreakthrough) baseRisk += 0.12;
  const mindMitigation = Math.max(0, (eff.mind - 50) * 0.0022) + gearInfo.demonResist * 0.0015;
  const itemMitigation = pillsUsed * 0.04 + (useElixir ? 0.12 : 0) + seclusionBonus * 0.35;
  const tierRiskAdd = (rule.overSteps || 0) > 0 ? 0.12 : 0;

  let riskRaw = (baseRisk + tierRiskAdd - mindMitigation - itemMitigation) * alignRule.qiDeviationMult;
  if (con?.id === "open_meridians") riskRaw *= 0.5;
  if (con?.id === "yang_block") riskRaw *= con.awakened ? 0.55 : 2.0;
  if (con?.id === "killing_star") riskRaw += 0.07;

  const qiDeviationRisk = Number(clamp(riskRaw, 0.02, 0.85).toFixed(3));

  const warnNotes = [];
  if (rule.tierWarning) warnNotes.push(rule.tierWarning);
  if (targetRank >= 3 && alignRule.key === "사파") warnNotes.push("사파 속성 무학의 한계(절정+ 돌파 ×0.85 · 내상 위험 +25%)");
  if (innerDemon >= 20) warnNotes.push(`심마(${innerDemon}) 영향으로 주화입마 위험 상승`);
  if (rule.personalLimitBreak) {
    warnNotes.push(`천부 한계(${REALM_NAMES[rule.personalCeiling]}) 파경 도전 · 성공 시 개인 한계 영구 확장`);
  }
  if (rule.eraBreakthrough) {
    warnNotes.push("시대 경지 상한 +1단계 역천 파격 도전 (실패 시 중상·장기 병목)");
  }

  return {
    canAttempt: true,
    reason: null,
    targetRankIndex: targetRank,
    targetRankName: REALM_NAMES[targetRank],
    chance,
    qiDeviationRisk,
    tierWarning: warnNotes.length ? warnNotes.join(" | ") : null,
    personalLimitBreak: rule.personalLimitBreak,
    eraBreakthrough: rule.eraBreakthrough,
    breakdown: {
      baseRate: adjustedBase,
      insightBonus,
      facilityBonus,
      legacyBonus,
      pillBonus,
      elixirBonus,
      seclusionBonus,
      talentBonus,
      conBonus,
      tierMult,
      scarcityMult,
      naturalMult
    }
  };
}

export function attemptBreakthrough(state, charId, options = {}) {
  const char = state.characters?.[charId];
  const sect = char?.sectId ? state.sects?.[char.sectId] : null;
  if (!char || !sect) {
    return { ok: false, reason: "돌파 대상 제자 또는 문파를 찾을 수 없습니다." };
  }

  const pillsUsed = clamp(Math.floor(Number(options.pillsUsed ?? 0)), 0, 3);
  const useElixir = Boolean(options.useElixir);

  if ((sect.resources.pills || 0) < pillsUsed) {
    return { ok: false, reason: `보유한 영단이 부족합니다 (${sect.resources.pills || 0}/${pillsUsed}개).` };
  }
  if (useElixir && (sect.resources.elixirs || 0) < 1) {
    return { ok: false, reason: "보유한 천지영약이 없습니다." };
  }

  const calc = calculateBreakthroughChance(state, char, { pillsUsed, useElixir });
  if (!calc.canAttempt) {
    return { ok: false, reason: calc.reason };
  }

  sect.resources.pills = Math.max(0, (sect.resources.pills || 0) - pillsUsed);
  if (useElixir) {
    sect.resources.elixirs = Math.max(0, (sect.resources.elixirs || 0) - 1);
  }
  const hadSeclusion = (char.realm.seclusionBonus || 0) > 0;
  char.realm.seclusionBonus = 0;

  const year = state.meta.worldYear;
  const cal = getCal(state);
  const seasonText = SEASONS[state.meta.season] || "";
  const name = fullName(char);
  const prevRankName = REALM_NAMES[char.realm.rankIndex] || "삼류";
  const targetRank = calc.targetRankIndex;
  const targetRankName = calc.targetRankName;
  const stageInfo = getRealmQualitativeStage(targetRank);
  const success = Math.random() < calc.chance;
  const con = getConstitutionInfo(char);
  const alignRule = getAlignmentRule(sect);

  if (success) {
    char.realm.rankIndex = targetRank;
    char.realm.exp = 0;
    char.realm.bottleneck = false;
    char.realm.bottleneckTurns = 0;
    char.stats.maxHp += 15 + targetRank * 6;
    char.stats.hp = char.stats.maxHp;
    char.loyalty = clamp((char.loyalty ?? 70) + 6, 0, 100);

    let limitBroken = false;
    if (calc.personalLimitBreak && (char.realm.limitBreakCount || 0) < 3) {
      char.realm.limitBreakCount = (char.realm.limitBreakCount || 0) + 1;
      limitBroken = true;
    }

    let rejuvenated = false;
    if (targetRank === 5) {
      if ((char.agingDecay || 0) > 0) rejuvenated = true;
      char.agingDecay = 0;
      char.stats.maxHp += 35;
      char.stats.hp = char.stats.maxHp;
      char.innerDemon = Math.max(0, (char.innerDemon || 0) - 20);
    }

    const catalyst =
      calc.eraBreakthrough ? "시대의 벽을 부수는 역천의 깨달음" :
      limitBroken ? "타고난 재능의 족쇄를 끊는 돈오" :
      useElixir ? "천지영약의 영기 융합" :
      hadSeclusion ? "폐관·논무로 쌓아 둔 깨달음의 폭발" :
      pillsUsed > 0 ? `영단 ${pillsUsed}알의 진기 보조` : "오랜 수련과 실전의 축적";

    char.enlightenmentLogs = char.enlightenmentLogs || [];
    const enlightenmentEntry = {
      id: nextId(state, "enl"),
      year,
      season: state.meta.season,
      kind: "realm_breakthrough",
      title: `${prevRankName} → ${targetRankName} 돌파 (${stageInfo.label})`,
      trigger: catalyst,
      insight: `${catalyst} 끝에 단전의 막힌 기혈이 일순에 뚫리며 ${targetRankName}(${stageInfo.label})의 경계에 올라섰다.`,
      aftermath:
        targetRank === 5
          ? "화경의 환골탈태와 반로환동이 일어나 노쇠와 묵은 내상이 씻겨 나가며 전성기의 활력을 되찾았다."
          : stageInfo.combatDesc
    };
    char.enlightenmentLogs.push(enlightenmentEntry);

    if (targetRank === 7) {
      const events = [];
      const supRes = acclaimSupremeSectOnNaturalRealm(state, char, events);
      const log = events[0] || state.chronicle[state.chronicle.length - 1];
      return {
        ok: true,
        success: true,
        targetRankIndex: targetRank,
        targetRankName,
        limitBroken,
        rejuvenated,
        eraBreakthrough: calc.eraBreakthrough,
        enlightenmentEntry,
        supremeSect: supRes || state.world.supremeSect,
        log
      };
    }

    const ms = ensureMilestones(sect);
    if (targetRank >= ms.peakRankAchieved || year - ms.peakAchievedYear > 15) {
      ms.peakRankAchieved = Math.max(ms.peakRankAchieved, targetRank);
      ms.peakAchievedYear = year;
    }

    const genius = isCenturyGeniusChar(char);
    const repGain = Math.round(
      (BREAKTHROUGH_REP_REWARD[targetRank] || 0) *
        (genius ? 1.4 : 1.0) *
        (calc.eraBreakthrough ? 1.5 : 1.0) *
        alignRule.repGainMult
    );
    sect.resources.reputation += repGain;
    if ((genius && targetRank >= 5) || calc.eraBreakthrough) {
      ms.majorFeats += 1;
    }
    syncHistoryScore(state, sect);

    if (targetRank >= 4 && !char.title) {
      tryAwardJianghuTitle(state, char, "realm_peak");
    }

    const specialTag = calc.eraBreakthrough
      ? " 시대의 한계를 뛰어넘는 역천의 돌파로 "
      : limitBroken
        ? " 타고난 자질의 벽을 깨뜨린 파경 끝에 "
        : " ";
    const rejuvNote = targetRank === 5
      ? rejuvenated
        ? " 반로환동이 일어나 백발과 노쇠가 물러나고 전성기 기혈을 되찾았다."
        : " 화경의 환골탈태를 이루며 육신과 진기가 새로 태어났다."
      : "";

    const log = pushCombatLog(state, {
      type: "player_breakthrough_success",
      importance: targetRank >= 3 || genius || limitBroken || calc.eraBreakthrough ? 3 : 2,
      refs: { sectIds: [sect.id], charIds: [char.id] },
      outcome: {
        success: true,
        rankIndex: targetRank,
        rankName: targetRankName,
        stageLabel: stageInfo.label,
        pillsUsed,
        useElixir,
        limitBroken,
        rejuvenated,
        eraBreakthrough: calc.eraBreakthrough
      },
      narrative: `${cal} ${year}년 ${seasonText}, ${sect.name}의 ${name}이(가)${specialTag}${catalyst}을(를) 거쳐 마침내 '${targetRankName}'(${stageInfo.label})의 경지에 올랐다.${rejuvNote}`
    });

    return {
      ok: true,
      success: true,
      targetRankIndex: targetRank,
      targetRankName,
      limitBroken,
      rejuvenated,
      eraBreakthrough: calc.eraBreakthrough,
      enlightenmentEntry,
      supremeSect: null,
      log
    };
  }

  const isHardFail = calc.eraBreakthrough || calc.personalLimitBreak;
  let cooldownTurns = isHardFail ? 8 + Math.floor(Math.random() * 3) : 4 + Math.floor(targetRank / 2);
  if (con?.id === "dao_embryo") {
    cooldownTurns = Math.max(2, Math.ceil(cooldownTurns * 0.5));
  }

  char.realm.exp = isHardFail ? 38 : 45;
  char.realm.bottleneck = true;
  char.realm.bottleneckTurns = cooldownTurns;

  const qiDeviation = Math.random() < calc.qiDeviationRisk;
  if (qiDeviation) {
    const dmg = Math.round(char.stats.maxHp * (isHardFail ? 0.62 : 0.45 + Math.random() * 0.2));
    char.stats.hp = Math.max(8, char.stats.hp - dmg);
    char.status = "injured";
    char.innerDemon = clamp((char.innerDemon || 0) + 10, 0, 100);
  }

  const log = pushCombatLog(state, {
    type: "player_breakthrough_fail",
    importance: qiDeviation || isHardFail ? 2 : 1,
    refs: { sectIds: [sect.id], charIds: [char.id] },
    outcome: { success: false, targetRankName, qiDeviation, bottleneckTurns: cooldownTurns, isHardFail },
    narrative: qiDeviation
      ? `${cal} ${year}년 ${seasonText}, ${sect.name}의 ${name}이(가) '${targetRankName}' 돌파 중 진기가 역류해 주화입마 내상을 입고 심마가 깊어지며 ${cooldownTurns}분기 병목에 갇혔다.`
      : `${cal} ${year}년 ${seasonText}, ${sect.name}의 ${name}이(가) '${targetRankName}' 돌파에 실패해 진기가 흩어지며 ${cooldownTurns}분기 병목 정체에 빠졌다.`
  });

  return { ok: true, success: false, qiDeviation, bottleneckTurns: cooldownTurns, log };
}

// =========================================================
// 5. 상성 · 인물 관계 · 합격진 · 개인 신병 · 정사마 전투력 계산
// =========================================================
export function evaluateMatchup(artA, artB, charA = null, options = {}) {
  if (!artA || !artB) {
    return { multiplier: 1, countered: [], weakened: [] };
  }

  const conA = getConstitutionInfo(charA);
  const tagsB = new Set([artB.category, artB.styleTag, artB.element, ...(artB.evolution?.keywords || [])].filter(Boolean));
  const countered = (artA.combat?.counterTags || []).filter((t) => tagsB.has(t));
  let weakened = (artA.combat?.weakTags || []).filter((t) => tagsB.has(t));

  if (artA.styleTag && artB.styleTag) {
    if (STYLE_COUNTERS[artA.styleTag]?.includes(artB.styleTag)) {
      countered.push(`${artA.styleTag}→${artB.styleTag}`);
    } else if (STYLE_COUNTERS[artB.styleTag]?.includes(artA.styleTag)) {
      weakened.push(`${artB.styleTag}→${artA.styleTag}`);
    }
  }

  if (conA && (conA.id === "poison_immune" || (conA.id === "poison_body" && conA.awakened))) {
    weakened = weakened.filter((w) => w !== "독공" && w !== "독");
    if (artB.category === "독공" || artB.element === "독") {
      countered.push("만독면역");
    }
  }

  let positive = countered.length * 0.07;
  let negative = weakened.length * 0.065;

  if (conA?.id === "spirit_eye") {
    negative *= 0.5;
    positive += 0.08;
  }
  if (options.halveWeakness) {
    negative *= 0.5;
  }

  const mult = Number(clamp(1 + positive - negative, 0.80, 1.30).toFixed(2));
  return {
    multiplier: mult,
    countered: Array.from(new Set(countered)),
    weakened: Array.from(new Set(weakened))
  };
}

export function getBondCombatModifier(charA, charB) {
  if (!charA || !charB) return { mult: 1.0, type: null, label: null, extraLethal: false };
  const bond = charA.bonds?.[charB.id];
  if (!bond) return { mult: 1.0, type: null, label: null, extraLethal: false };

  if (bond.type === "nemesis") return { mult: 1.12, type: "nemesis", label: "불구대천 원수 (+12%)", extraLethal: true };
  if (bond.type === "lover") return { mult: 0.88, type: "lover", label: "도려 구면 (-12%)", extraLethal: false };
  if (bond.type === "sworn") return { mult: 0.92, type: "sworn", label: "지기 구면 (-8%)", extraLethal: false };
  if (bond.type === "rival") return { mult: 1.05, type: "rival", label: "경쟁 투지 (+5%)", extraLethal: false };
  if (bond.type === "respect") return { mult: 0.95, type: "respect", label: "은인 예우 (-5%)", extraLethal: false };
  return { mult: 1.0, type: null, label: null, extraLethal: false };
}

function getCharacterRelicBonus(state, char) {
  if (!char?.sectId) return 0;
  const sect = state.sects?.[char.sectId];
  if (!sect || !Array.isArray(sect.relicIds) || sect.relicIds.length === 0) return 0;
  if (sect.leaderId !== char.id) return 0;

  let bonus = 0;
  for (const rid of sect.relicIds) {
    const relic = state.relics?.[rid];
    if (relic && relic.ownerSectId === sect.id) {
      bonus += Number(relic.powerBonus) || 35;
    }
  }
  return Math.min(120, bonus);
}

export function calculateCombatPower(state, char, opponent = null, options = {}) {
  if (!char) {
    return {
      total: 0,
      primaryArtId: null,
      primaryArtName: "기본 무술",
      matchup: { multiplier: 1, countered: [], weakened: [] },
      bondMod: { mult: 1, type: null, label: null, extraLethal: false },
      harmony: { hasHarmony: false, hasElementConflict: false },
      formation: null,
      breakdown: { baseRealm: 0, statPower: 0, artPower: 0, legacyMatchBonus: 0, relicBonus: 0, gearBonus: 0, hpFactor: 1 }
    };
  }

  if (char.crippled) {
    return {
      total: 15,
      primaryArtId: null,
      primaryArtName: "폐인 (단전 파괴)",
      matchup: { multiplier: 1, countered: [], weakened: [] },
      bondMod: { mult: 1, type: null, label: null, extraLethal: false },
      harmony: { hasHarmony: false, hasElementConflict: false },
      formation: null,
      breakdown: { baseRealm: 10, statPower: 5, artPower: 0, legacyMatchBonus: 0, relicBonus: 0, gearBonus: 0, hpFactor: 1 }
    };
  }

  const sect = char.sectId ? state.sects?.[char.sectId] : null;
  const alignRule = getAlignmentRule(sect);
  const eff = getEffectiveStats(state, char);
  const con = eff.con;
  const rankIdx = clamp(char.realm?.rankIndex ?? 0, 0, BASE_REALM_POWER.length - 1);
  const baseRealm = BASE_REALM_POWER[rankIdx];
  const statPower = eff.physique * 1.15 + eff.insight * 0.9 + eff.mind * 0.75;

  const primary = getPrimaryArtEntry(state, char, options.artId || null);
  const primaryArt = primary?.art || null;
  const mastery = Number(primary?.info?.mastery) || 0;
  const awakened = Boolean(primary?.info?.awakened);
  const harmony = checkInnerOuterHarmony(state, char);

  let artPower = 0;
  let isForbiddenUsed = false;
  if (primaryArt) {
    const integrityMult =
      primaryArt.integrity === "fragmented" ? 0.72 :
      primaryArt.integrity === "draft" ? 0.60 :
      primaryArt.integrity === "lost" ? 0.50 : 1.0;

    const rankFactor = 1 + (primaryArt.rankIndex || 0) * 0.16;
    const coef = Number(primaryArt.combat?.powerCoef) || 1.1;

    let awakenMult = 1.0;
    if (awakened) {
      awakenMult = con?.id === "weapon_heart" && con.weaponSpecialty === primaryArt.category ? 1.24 : 1.12;
    }

    let conArtMult = 1.0;
    if (con) {
      if (
        con.id === "yin_block" &&
        con.awakened &&
        (primaryArt.element === "음" || ["내가심법", "속성기공", "장법", "음공·진법"].includes(primaryArt.category))
      ) conArtMult += 0.22;
      if (
        con.id === "yang_block" &&
        con.awakened &&
        (primaryArt.element === "양" || ["강", "패"].includes(primaryArt.styleTag))
      ) conArtMult += 0.20;
      if (con.id === "poison_body" && con.awakened && (primaryArt.category === "독공" || primaryArt.element === "독")) {
        conArtMult += 0.30;
      }
      if (con.id === "weapon_heart" && con.weaponSpecialty === primaryArt.category) conArtMult += 0.18;
      if (
        con.id === "iron_bones" &&
        ["호신외공", "권법", "장법", "지·조법", "각·퇴법"].includes(primaryArt.category)
      ) conArtMult += 0.18;
    }

    // 사파: 독공·암기술·기문병기·변/환 묘리 실전 변칙 위력 +8%
    let sapaTrickMult = 1.0;
    if (
      alignRule.trickArtBonus > 0 &&
      (["독공", "암기술", "기문병기"].includes(primaryArt.category) || ["변", "환"].includes(primaryArt.styleTag))
    ) {
      sapaTrickMult = 1 + alignRule.trickArtBonus;
    }

    let forbiddenMult = 1.0;
    if (primaryArt.isForbidden) {
      isForbiddenUsed = true;
      const fSpec = FORBIDDEN_ART_TYPES[primaryArt.forbiddenType] || FORBIDDEN_ART_TYPES.blood;
      forbiddenMult = 1 + (fSpec.powerBonus || 0.20);
    }

    const harmonyMult = harmony.hasHarmony ? 1.10 : 1.0;
    const conflictMult = harmony.hasElementConflict ? 0.94 : 1.0;

    artPower =
      (35 + mastery * 1.45) *
      coef *
      rankFactor *
      integrityMult *
      awakenMult *
      conArtMult *
      sapaTrickMult *
      forbiddenMult *
      harmonyMult *
      conflictMult;
  }

  const oppPrimary = opponent
    ? getPrimaryArtEntry(state, opponent, options.oppArtId || null)?.art || null
    : null;
  const formation = options.formation?.active ? options.formation : null;
  const matchup = evaluateMatchup(primaryArt, oppPrimary, char, {
    halveWeakness: Boolean(formation?.halveWeakness)
  });
  const bondMod = opponent ? getBondCombatModifier(char, opponent) : { mult: 1.0, type: null, label: null, extraLethal: false };

  let legacyMatchBonus = 0;
  if (eff.legacy && primaryArt && eff.legacy.bonus?.specialtyCategory === primaryArt.category) {
    legacyMatchBonus = 28 + (eff.legacy.bonus?.insightAdd || 0) * 2;
  }

  const relicBonus = getCharacterRelicBonus(state, char);
  const gearInfo = getCharacterGearBonus(state, char, primaryArt);
  const maxHp = Math.max(1, Number(char.stats?.maxHp) || 100);
  const hpRatio = clamp((Number(char.stats?.hp) || 0) / maxHp, 0, 1);
  const hpFactor = Number((0.45 + 0.55 * hpRatio).toFixed(2));

  const killingStarMult =
    con?.id === "killing_star" && (options.isRealCombat || bondMod.type === "nemesis") ? 1.20 : 1.0;
  // 마교: 실전 전투력 +10% (친선 교류전 제외)
  const alignCombatMult = options.isRealCombat ? alignRule.realCombatMult : 1.0;
  const formationMult = formation ? formation.powerMult : 1.0;

  const rawTotal =
    (baseRealm + statPower + artPower * matchup.multiplier + legacyMatchBonus + relicBonus + gearInfo.powerBonus) *
    hpFactor *
    bondMod.mult *
    killingStarMult *
    alignCombatMult *
    formationMult;
  const total = Number(Math.max(10, rawTotal).toFixed(1));

  const artLabel = primaryArt
    ? primaryArt.integrity === "fragmented"
      ? `${primaryArt.name}(잔결)`
      : primaryArt.integrity === "draft"
        ? `${primaryArt.name}(초고)`
        : primaryArt.name
    : "기본 무술";

  return {
    total,
    primaryArtId: primaryArt?.id || null,
    primaryArtName: artLabel,
    isForbiddenUsed,
    matchup,
    bondMod,
    harmony,
    formation,
    gearNames: gearInfo.gearNames,
    breakdown: {
      baseRealm: Math.round(baseRealm),
      statPower: Math.round(statPower),
      artPower: Math.round(artPower * matchup.multiplier),
      legacyMatchBonus: Math.round(legacyMatchBonus),
      relicBonus: Math.round(relicBonus),
      gearBonus: Math.round(gearInfo.powerBonus),
      hpFactor
    }
  };
}

// =========================================================
// 6. 비무 · 실전 중 깨달음
// =========================================================
function tryCombatEnlightenment(state, { char, opponent, myArt, oppArt, mySnap, roundsPlayed, won, friendly }) {
  if (!char || char.status === "dead" || char.crippled) return null;
  if (char.lastCombatEnlightenmentTurn === state.meta.turn) return null;

  const myRank = char.realm?.rankIndex ?? 0;
  const oppRank = opponent?.realm?.rankIndex ?? 0;
  const toughOpponent = oppRank >= myRank;
  const toughMatchup = (mySnap?.matchup?.multiplier ?? 1) < 1;
  const intenseFight = roundsPlayed >= 6;

  if (!toughOpponent && !toughMatchup && !intenseFight && !friendly) return null;

  const eff = getEffectiveStats(state, char);
  const con = eff.con;
  const inBottleneck = (char.realm?.bottleneckTurns || 0) > 0 || (char.realm?.exp || 0) >= 80;

  let chance = 0.08;
  if (oppRank > myRank) chance += 0.14;
  else if (oppRank === myRank) chance += 0.06;
  if (toughMatchup) chance += 0.09;
  if (intenseFight) chance += 0.07;
  if (!won) chance += 0.08;
  if (friendly) chance += 0.06;
  if (inBottleneck) chance += 0.07;
  chance += Math.max(0, (eff.insight - 60) * 0.0025);
  if (con?.id === "dao_embryo" || con?.id === "spirit_eye" || con?.id === "martial_body") chance += 0.08;

  if (Math.random() > clamp(chance, 0.06, 0.48)) return null;

  char.lastCombatEnlightenmentTurn = state.meta.turn;

  let masteryGain = 0;
  if (myArt && char.learnedArts?.[myArt.id]) {
    const entry = char.learnedArts[myArt.id];
    const cap = myArt.integrity === "fragmented" ? 75 : myArt.integrity === "draft" ? 60 : 100;
    if (entry.mastery < cap) {
      const before = entry.mastery;
      const add = 5 + Math.floor(Math.random() * 6);
      entry.mastery = clamp(before + add, 0, cap);
      masteryGain = entry.mastery - before;
    }
  }

  const expGain = Number((2.0 + Math.random() * 3.0 + (oppRank > myRank ? 1.0 : 0)).toFixed(2));
  const prevExp = Number(char.realm.exp) || 0;
  char.realm.exp = Number(clamp(prevExp + expGain, 0, 100).toFixed(2));

  let bottleneckCut = 0;
  if ((char.realm.bottleneckTurns || 0) > 0) {
    const beforeBt = char.realm.bottleneckTurns;
    char.realm.bottleneckTurns = Math.max(0, beforeBt - 2);
    if (char.realm.bottleneckTurns === 0) char.realm.bottleneck = false;
    bottleneckCut = beforeBt - char.realm.bottleneckTurns;
  }

  const btBonusAdd = Number((0.04 + Math.random() * 0.04).toFixed(3));
  char.realm.seclusionBonus = Number(clamp((char.realm.seclusionBonus || 0) + btBonusAdd, 0, 0.28).toFixed(3));

  const year = state.meta.worldYear;
  const season = state.meta.season;
  const cal = getCal(state);
  const seasonText = SEASONS[season] || "";
  const oppName = fullName(opponent);
  const oppSect = opponent?.sectId ? state.sects?.[opponent.sectId] : null;
  const mySect = char.sectId ? state.sects?.[char.sectId] : null;

  const oppArtDesc = oppArt ? `${oppArt.name}(${oppArt.category}·${oppArt.styleTag || "강"})` : "실전 초식";
  const myArtDesc = myArt ? myArt.name : "자신의 무학";
  const outcomeDesc = won ? "격전 끝에 승리를 거두며" : "패배의 충격 속에 초식을 되짚다";
  const triggerText = `${oppSect ? oppSect.name + "의 " : ""}${oppName}이(가) 펼친 ${oppArtDesc}와(과) ${roundsPlayed}합을 겨루며 ${outcomeDesc}`;

  const rewardParts = [];
  if (masteryGain > 0 && myArt) rewardParts.push(`${myArt.name} 숙련 +${masteryGain}%`);
  rewardParts.push(`경험치 +${(char.realm.exp - prevExp).toFixed(1)}%`);
  if (bottleneckCut > 0) rewardParts.push(`병목 -${bottleneckCut}분기`);
  rewardParts.push(`다음 돌파 +${Math.round(btBonusAdd * 100)}%`);

  const enl = {
    id: nextId(state, "enl"),
    year,
    season,
    kind: "combat_enlightenment",
    artId: myArt?.id || null,
    partnerCharId: opponent?.id || null,
    title: `비무 중 깨달음 (${oppName}과(와)의 ${roundsPlayed}합 공방)`,
    trigger: triggerText,
    insight: `${oppName}의 ${oppArtDesc}을(를) 몸으로 받아내다 ${myArtDesc}의 호흡과 초식 전환에 숨어 있던 빈틈을 깨우쳤다.`,
    aftermath: `실전의 여운 속에서 기운이 한층 정련되었다 (${rewardParts.join(" · ")}).`
  };

  char.enlightenmentLogs = char.enlightenmentLogs || [];
  char.enlightenmentLogs.push(enl);

  if (myArt) {
    myArt.enlightenmentNotes = myArt.enlightenmentNotes || [];
    myArt.enlightenmentNotes.push({
      year,
      charId: char.id,
      charName: fullName(char),
      kind: "combat_enlightenment",
      text: `${oppName}의 ${oppArtDesc}와(과) 겨루다 '${myArt.name}'의 실전 이치를 깨달았다.`
    });
  }

  const isPlayerRelated = Boolean(mySect?.isPlayer);
  const log = pushCombatLog(state, {
    type: "combat_enlightenment",
    importance: isPlayerRelated ? 2 : 1,
    refs: {
      sectIds: [mySect?.id, oppSect?.id].filter(Boolean),
      charIds: [char.id, opponent?.id].filter(Boolean),
      artIds: [myArt?.id, oppArt?.id].filter(Boolean)
    },
    outcome: {
      masteryGain,
      expGain: Number((char.realm.exp - prevExp).toFixed(2)),
      bottleneckCut,
      btBonusAdd,
      won
    },
    narrative: `${cal} ${year}년 ${seasonText}, ${mySect ? mySect.name + "의 " : ""}${fullName(char)}이(가) ${triggerText} 실전의 깨달음을 얻었다 (${rewardParts.join(" · ")}).`
  });

  return {
    kind: "combat_enlightenment",
    charId: char.id,
    charName: fullName(char),
    partnerCharId: opponent?.id || null,
    artId: myArt?.id || null,
    enlightenmentEntry: enl,
    log,
    extra: {
      opponentName: oppName,
      opponentArtName: oppArt?.name || null,
      opponentArtCategory: oppArt?.category || null,
      opponentArtStyle: oppArt?.styleTag || null,
      roundsPlayed,
      won,
      friendly: Boolean(friendly),
      toughMatchup
    }
  };
}

// =========================================================
// 7. 1:1 합(合) 단위 비무 · 실전 시뮬레이션 (전사 시 장문인 공석 자동 복구 연동)
// =========================================================
function registerBloodVengeance(state, victim, killer) {
  const victimName = fullName(victim);
  const killerName = fullName(killer);
  const reason = `소중한 이(${victimName})를 베어 넘긴 불구대천의 원수`;

  for (const c of Object.values(state.characters || {})) {
    if (c.status === "dead" || c.id === killer.id || c.id === victim.id) continue;
    const b = c.bonds?.[victim.id];
    const isClose =
      (b && ["sworn", "lover", "respect"].includes(b.type)) ||
      c.masterId === victim.id ||
      victim.masterId === c.id;
    if (!isClose) continue;

    c.bonds = c.bonds || {};
    c.bonds[killer.id] = { type: "nemesis", score: -100, reason };
    c.innerDemon = clamp((c.innerDemon || 0) + 25, 0, 100);
  }

  const vSect = victim.sectId ? state.sects?.[victim.sectId] : null;
  if (vSect?.leaderId && vSect.leaderId !== victim.id && state.characters?.[vSect.leaderId]?.status !== "dead") {
    const leader = state.characters[vSect.leaderId];
    leader.bonds = leader.bonds || {};
    leader.bonds[killer.id] = {
      type: "nemesis",
      score: -85,
      reason: `본 문파 문도 ${victimName}을(를) 전장에서 살해한 적수(${killerName})`
    };
  }
}

function handleForbiddenArtInCombat(state, char, art, options = {}) {
  if (!char || !art || !art.isForbidden) return { exposed: false };
  const fSpec = FORBIDDEN_ART_TYPES[art.forbiddenType] || FORBIDDEN_ART_TYPES.blood;
  const gearInfo = getCharacterGearBonus(state, char, art);
  const sect = char.sectId ? state.sects?.[char.sectId] : null;
  const alignRule = getAlignmentRule(sect);
  const hasEnforcer = Boolean(sect?.positions?.enforcer && state.characters?.[sect.positions.enforcer]?.status !== "dead");

  const demonGain = Math.max(
    1,
    Math.round((fSpec.demonPerFight || 6) * (1 - gearInfo.demonResist / 120) * (hasEnforcer ? 0.75 : 1.0))
  );
  char.innerDemon = clamp((char.innerDemon || 0) + demonGain, 0, 100);

  // 마교(allowForbiddenPublic: true)는 공개 실전 사용 발각 페널티 면제
  if (!options.secret && sect && !alignRule.allowForbiddenPublic && !sect.publicEnemy) {
    const exposeChance = options.lethal ? 0.36 : 0.22;
    if (Math.random() < exposeChance) {
      art.discoveredByWorld = true;
      sect.publicEnemy = true;
      sect.resources.reputation = Math.max(0, sect.resources.reputation - 30);
      for (const other of Object.values(state.sects || {})) {
        if (other.id !== sect.id && other.status === "active" && other.alignment === "정파") {
          sect.relations[other.id] = clamp((sect.relations[other.id] || 0) - 45, -100, 100);
          other.relations[sect.id] = clamp((other.relations[sect.id] || 0) - 45, -100, 100);
        }
      }
      pushCombatLog(state, {
        type: "forbidden_art_exposed",
        importance: 3,
        refs: { sectIds: [sect.id], charIds: [char.id], artIds: [art.id] },
        outcome: { exposed: true, artId: art.id },
        narrative: `${getCal(state)} ${state.meta.worldYear}년 ${SEASONS[state.meta.season] || ""}, ${sect.name}의 ${fullName(char)}이(가) 실전에서 금기 마공 '${art.name}'을(를) 펼친 사실이 강호에 탄로 나 정파 세력들로부터 '무림공적'으로 지탄받기 시작했다.`
      });
      return { exposed: true };
    }
  }
  return { exposed: false };
}

export function simulateDuel(state, charAId, charBId, options = {}) {
  const cA = state.characters?.[charAId];
  const cB = state.characters?.[charBId];
  if (!cA || !cB) {
    return { ok: false, reason: "대결 대상을 찾을 수 없습니다." };
  }

  const lethal = Boolean(options.lethal);
  const isRealCombat = Boolean(options.isRealCombat ?? !options.friendly);
  const applyState = options.applyState !== false;

  const snapA = calculateCombatPower(state, cA, cB, {
    artId: options.artAId || null,
    oppArtId: options.artBId || null,
    isRealCombat,
    formation: options.formationA || null
  });
  const snapB = calculateCombatPower(state, cB, cA, {
    artId: options.artBId || null,
    oppArtId: options.artAId || null,
    isRealCombat,
    formation: options.formationB || null
  });

  let hpA = Math.max(1, Math.round(options.startHpA ?? cA.stats.hp));
  let hpB = Math.max(1, Math.round(options.startHpB ?? cB.stats.hp));

  const nameA = fullName(cA);
  const nameB = fullName(cB);
  const artObjA = snapA.primaryArtId ? state.martialArts?.[snapA.primaryArtId] : null;
  const artObjB = snapB.primaryArtId ? state.martialArts?.[snapB.primaryArtId] : null;
  const movesA = artObjA?.lore?.moves?.length ? artObjA.lore.moves : ["일격"];
  const movesB = artObjB?.lore?.moves?.length ? artObjB.lore.moves : ["일격"];

  const rounds = [];
  const maxRounds = 12;
  let round = 0;

  while (round < maxRounds && hpA > 0 && hpB > 0) {
    round += 1;
    const rollA = snapA.total * (0.84 + Math.random() * 0.32);
    const rollB = snapB.total * (0.84 + Math.random() * 0.32);

    const aWinsRound = rollA >= rollB;
    const margin = Math.abs(rollA - rollB) / Math.max(1, Math.min(rollA, rollB));
    const dmgBase = 14 + Math.round(margin * 34) + Math.floor(Math.random() * 8);

    if (aWinsRound) {
      const dmg = Math.max(8, Math.min(hpB, Math.round(dmgBase * (lethal ? 1.15 : 0.92))));
      hpB = Math.max(0, hpB - dmg);
      const move = movesA[(round - 1) % movesA.length];
      rounds.push({
        round,
        dominant: nameA,
        usedArt: `${snapA.primaryArtName}(${move})`,
        damage: dmg,
        hpA,
        hpB,
        summary: `${round}합: ${nameA}의 ${snapA.primaryArtName} '${move}' 적중 (-${dmg})`
      });
    } else {
      const dmg = Math.max(8, Math.min(hpA, Math.round(dmgBase * (lethal ? 1.15 : 0.92))));
      hpA = Math.max(0, hpA - dmg);
      const move = movesB[(round - 1) % movesB.length];
      rounds.push({
        round,
        dominant: nameB,
        usedArt: `${snapB.primaryArtName}(${move})`,
        damage: dmg,
        hpA,
        hpB,
        summary: `${round}합: ${nameB}의 ${snapB.primaryArtName} '${move}' 적중 (-${dmg})`
      });
    }
  }

  const aWon = hpA > hpB || (hpA === hpB && snapA.total >= snapB.total);
  const winner = aWon ? cA : cB;
  const loser = aWon ? cB : cA;
  const winnerArt = aWon ? artObjA : artObjB;
  const winnerRemainHp = aWon ? Math.max(1, hpA) : Math.max(1, hpB);
  let lethalKill = false;
  let lifeDeathBreak = false;
  let demonCleansed = false;
  const combatEnlightenments = [];

  if (applyState) {
    const finalHpA = Math.max(lethal ? 0 : 12, hpA);
    const finalHpB = Math.max(lethal ? 0 : 12, hpB);
    cA.stats.hp = Math.min(cA.stats.maxHp, finalHpA);
    cB.stats.hp = Math.min(cB.stats.maxHp, finalHpB);

    winner.feats = winner.feats || { duelsWon: 0, commissionsDone: 0, nemesisKilled: 0 };
    winner.feats.duelsWon += 1;
    winner.winStreak = (winner.winStreak || 0) + 1;
    loser.winStreak = 0;

    handleForbiddenArtInCombat(state, cA, artObjA, { lethal, secret: options.secret });
    handleForbiddenArtInCombat(state, cB, artObjB, { lethal, secret: options.secret });

    const winRank = winner.realm?.rankIndex ?? 0;
    const loseRank = loser.realm?.rankIndex ?? 0;
    const winExpGain = loseRank > winRank ? 1.4 : loseRank === winRank ? 0.9 : 0.2;
    const loseExpGain = winRank >= loseRank ? 0.55 : 0.15;

    winner.realm.exp = Number(clamp((winner.realm.exp || 0) + winExpGain, 0, 100).toFixed(2));
    loser.realm.exp = Number(clamp((loser.realm.exp || 0) + loseExpGain, 0, 100).toFixed(2));

    if (loseRank > winRank && !options.friendly) {
      loser.innerDemon = clamp((loser.innerDemon || 0) + 12, 0, 100);
    }

    if (winner.winStreak >= 5 && !winner.title) {
      tryAwardJianghuTitle(state, winner, "duel_streak", winnerArt);
    }

    if (
      loseRank > winRank &&
      winnerRemainHp <= winner.stats.maxHp * 0.35 &&
      (winner.realm.limitBreakCount || 0) < 3
    ) {
      const fortune = Number(winner.fortune) || 50;
      const lbChance = 0.18 + (fortune / 100) * 0.22;
      if (Math.random() < lbChance) {
        winner.realm.limitBreakCount = (winner.realm.limitBreakCount || 0) + 1;
        lifeDeathBreak = true;
        const newCeil = REALM_NAMES[getPersonalRealmCeiling(winner)] || "절정";
        winner.enlightenmentLogs = winner.enlightenmentLogs || [];
        winner.enlightenmentLogs.push({
          id: nextId(state, "enl"),
          year: state.meta.worldYear,
          season: state.meta.season,
          kind: "life_death_break",
          title: `생사경 파경 (천부 한계 → ${newCeil})`,
          trigger: `상위 경지 강적 ${fullName(loser)}과의 사투`,
          insight: `생사의 기로에서 억눌려 있던 잠재력이 터져 나와 타고난 자질의 한계가 '${newCeil}'까지 열렸다.`,
          aftermath: "죽음의 문턱을 넘고 온 눈빛이 한층 날카로워졌다."
        });
        tryAwardJianghuTitle(state, winner, "life_death_break", winnerArt);
      }
    }

    const nemesisLethal = (snapA.bondMod.extraLethal || snapB.bondMod.extraLethal) && loser.stats.hp <= 15;
    if ((lethal && loser.stats.hp <= 0) || (nemesisLethal && Math.random() < 0.25)) {
      if (Math.random() < (lethal ? 0.45 : 0.55)) {
        loser.status = "dead";
        loser.activity = null;
        loser.timeline.deathYear = state.meta.worldYear;
        lethalKill = true;

        // 장문인·수장 전사 시 즉시 후계자 배너/승계 동기화
        if (loser.sectId) {
          syncSectLeaderVacancy(state, loser.sectId, {
            formerLeaderId: loser.id,
            formerLeaderName: fullName(loser),
            reason: "전장 전사"
          });
        }

        if (winner.bonds?.[loser.id]?.type === "nemesis") {
          winner.feats.nemesisKilled = (winner.feats.nemesisKilled || 0) + 1;
          if ((winner.innerDemon || 0) >= 20) {
            winner.innerDemon = Math.max(0, (winner.innerDemon || 0) - 45);
            winner.realm.seclusionBonus = Math.max(winner.realm.seclusionBonus || 0, 0.12);
            demonCleansed = true;
          }
          tryAwardJianghuTitle(state, winner, "nemesis_kill", winnerArt);
        }

        registerBloodVengeance(state, loser, winner);
      } else {
        loser.stats.hp = Math.max(8, Math.round(loser.stats.maxHp * 0.15));
        loser.status = "injured";
      }
    } else if (loser.stats.hp < Math.floor(loser.stats.maxHp * 0.45)) {
      const conL = getConstitutionInfo(loser);
      if (!(conL?.id === "iron_bones" && Math.random() < 0.35)) {
        loser.status = "injured";
      }
    }

    if (winner.stats.hp < Math.floor(winner.stats.maxHp * 0.35)) {
      const conW = getConstitutionInfo(winner);
      if (!(conW?.id === "iron_bones" && Math.random() < 0.35)) {
        winner.status = "injured";
      }
    }

    for (const ch of [winner, loser]) {
      if (ch.status !== "dead" && getConstitutionInfo(ch)?.id === "killing_star" && Math.random() < 0.16) {
        ch.stats.hp = Math.max(10, ch.stats.hp - 14);
        ch.innerDemon = clamp((ch.innerDemon || 0) + 5, 0, 100);
      }
    }

    if (!options.skipEnlightenment) {
      const enlA = tryCombatEnlightenment(state, {
        char: cA,
        opponent: cB,
        myArt: artObjA,
        oppArt: artObjB,
        mySnap: snapA,
        roundsPlayed: round,
        won: aWon,
        friendly: Boolean(options.friendly)
      });
      if (enlA) combatEnlightenments.push(enlA);

      const enlB = tryCombatEnlightenment(state, {
        char: cB,
        opponent: cA,
        myArt: artObjB,
        oppArt: artObjA,
        mySnap: snapB,
        roundsPlayed: round,
        won: !aWon,
        friendly: Boolean(options.friendly)
      });
      if (enlB) combatEnlightenments.push(enlB);
    }
  }

  return {
    ok: true,
    winnerId: winner.id,
    loserId: loser.id,
    winnerName: fullName(winner),
    loserName: fullName(loser),
    winnerRemainHp,
    roundsPlayed: round,
    rounds,
    lethalKill,
    lifeDeathBreak,
    demonCleansed,
    combatEnlightenments,
    powerSnapshot: {
      [cA.id]: snapA,
      [cB.id]: snapB
    }
  };
}

// =========================================================
// 8. 문파 공식 비무 (후기지수 제자전 / 장문·원로 전력전 구분 지원)
// =========================================================
function resolveTeamPlan(state, sectId, teamSize = 3, explicitPlan = null, explicitIds = null, juniorOnly = false) {
  if (Array.isArray(explicitPlan) && explicitPlan.length > 0) {
    const picked = explicitPlan
      .map((slot) => {
        const char = state.characters?.[slot?.charId];
        if (!char || char.sectId !== sectId || char.status !== "active" || char.crippled) return null;
        return { char, artId: slot.artId || char.primaryArtId || null };
      })
      .filter(Boolean);
    if (picked.length > 0) return picked.slice(0, teamSize);
  }

  if (Array.isArray(explicitIds) && explicitIds.length > 0) {
    const picked = explicitIds
      .map((id) => state.characters?.[id])
      .filter((c) => c && c.sectId === sectId && c.status === "active" && !c.crippled)
      .map((char) => ({ char, artId: char.primaryArtId || null }));
    if (picked.length > 0) return picked.slice(0, teamSize);
  }

  const pool = juniorOnly
    ? getJuniorEligibleMembers(state, sectId).members
    : Object.values(state.characters || {}).filter(
        (c) => c.sectId === sectId && c.status === "active" && !c.crippled
      );

  return pool
    .slice()
    .sort((a, b) => calculateCombatPower(state, b).total - calculateCombatPower(state, a).total)
    .slice(0, teamSize)
    .map((char) => ({ char, artId: char.primaryArtId || null }));
}

function detectSchismMatchMeta(state, sectA, sectB) {
  const isParentBranch =
    sectA.lineage?.parentSectId === sectB.id || sectB.lineage?.parentSectId === sectA.id;
  if (!isParentBranch) return null;

  const branch = sectA.lineage?.parentSectId === sectB.id ? sectA : sectB;
  const parent = branch.id === sectA.id ? sectB : sectA;
  const sharedOriginArt = (parent.ownedArtIds || [])
    .map((id) => state.martialArts?.[id])
    .find((a) => a && (a.evolution?.generation || 1) === 1);

  return {
    parentSectName: parent.name,
    branchSectName: branch.name,
    sharedOriginArtName: sharedOriginArt?.name || null,
    schismDoctrine: branch.schismDoctrine?.summary || null
  };
}

export function simulateSectMatch(state, sectAId, sectBId, options = {}) {
  const sectA = state.sects?.[sectAId];
  const sectB = state.sects?.[sectBId];
  if (!sectA || !sectB || sectA.status !== "active" || sectB.status !== "active") {
    return { ok: false, reason: "비무 가능한 활성 세력이 아닙니다." };
  }

  const teamSize = options.teamSize || 3;
  const mode = options.mode || "winner_stays";
  // 일반 비무·친선 교류전은 기본 후기지수(제자)전, 명시적 false 시 장문·원로 전력전
  const juniorOnly = options.juniorOnly !== false;
  const planA = resolveTeamPlan(state, sectAId, teamSize, options.teamAPlan, options.teamAIds, juniorOnly);
  const planB = resolveTeamPlan(state, sectBId, teamSize, options.teamBPlan, options.teamBIds, juniorOnly);

  if (planA.length === 0 || planB.length === 0) {
    return { ok: false, reason: "출전 가능한 활동 문도가 부족합니다." };
  }

  const formationA = evaluateFormationSynergy(state, planA);
  const formationB = evaluateFormationSynergy(state, planB);

  const matches = [];
  const combatEnlightenments = [];
  let idxA = 0;
  let idxB = 0;
  let hpA = planA[0].char.stats.hp;
  let hpB = planB[0].char.stats.hp;
  let winsA = 0;
  let winsB = 0;

  while (idxA < planA.length && idxB < planB.length) {
    const slotA = planA[idxA];
    const slotB = planB[idxB];
    const fA = slotA.char;
    const fB = slotB.char;

    const duel = simulateDuel(state, fA.id, fB.id, {
      lethal: Boolean(options.lethal),
      isRealCombat: options.isRealCombat ?? !options.friendly,
      friendly: Boolean(options.friendly),
      applyState: options.applyState !== false,
      artAId: slotA.artId,
      artBId: slotB.artId,
      formationA: formationA.active && formationA.memberIds.includes(fA.id) ? formationA : null,
      formationB: formationB.active && formationB.memberIds.includes(fB.id) ? formationB : null,
      startHpA: mode === "winner_stays" ? hpA : fA.stats.hp,
      startHpB: mode === "winner_stays" ? hpB : fB.stats.hp
    });

    if (duel.combatEnlightenments?.length) {
      combatEnlightenments.push(...duel.combatEnlightenments);
    }

    matches.push({
      matchNo: matches.length + 1,
      fighterA: fullName(fA),
      fighterB: fullName(fB),
      ...duel
    });

    if (duel.winnerId === fA.id) {
      winsA += 1;
      idxB += 1;
      if (mode === "winner_stays") {
        hpA = Math.min(fA.stats.maxHp, duel.winnerRemainHp + Math.round(fA.stats.maxHp * 0.14));
        if (idxB < planB.length) hpB = planB[idxB].char.stats.hp;
      } else {
        idxA += 1;
      }
    } else {
      winsB += 1;
      idxA += 1;
      if (mode === "winner_stays") {
        hpB = Math.min(fB.stats.maxHp, duel.winnerRemainHp + Math.round(fB.stats.maxHp * 0.14));
        if (idxA < planA.length) hpA = planA[idxA].char.stats.hp;
      } else {
        idxB += 1;
      }
    }
  }

  const aWon = mode === "winner_stays" ? idxB >= planB.length : winsA >= winsB;
  const winnerSect = aWon ? sectA : sectB;
  const loserSect = aWon ? sectB : sectA;

  if (options.applyState !== false) {
    const winAlign = getAlignmentRule(winnerSect);
    if (options.friendly) {
      sectA.resources.reputation += 6;
      sectB.resources.reputation += 6;
    } else {
      const tierDiffBonus = Math.max(0, (loserSect.tier || 0) - (winnerSect.tier || 0)) * 8;
      const fullBonus = juniorOnly ? 0 : 8;
      winnerSect.resources.reputation += Math.round((18 + tierDiffBonus + fullBonus) * winAlign.repGainMult);
      loserSect.resources.reputation = Math.max(0, loserSect.resources.reputation - (juniorOnly ? 8 : 12));
    }

    syncHistoryScore(state, sectA);
    syncHistoryScore(state, sectB);

    if (!options.skipRelationDelta) {
      const delta = options.friendly ? 10 : juniorOnly ? -8 : -14;
      sectA.relations[sectB.id] = clamp((sectA.relations[sectB.id] || 0) + delta, -100, 100);
      sectB.relations[sectA.id] = clamp((sectB.relations[sectA.id] || 0) + delta, -100, 100);
    }

    if (options.friendly && matches.length > 0 && Math.random() < 0.55) {
      const first = matches[0];
      const w = state.characters?.[first.winnerId];
      const l = state.characters?.[first.loserId];
      if (w && l && !w.bonds?.[l.id]) {
        const bType = Math.random() < 0.65 ? "sworn" : "rival";
        const reason = bType === "sworn" ? "친선 교류전에서 검을 섞으며 의기투합한 지기" : "교류전에서 호각을 겨룬 라이벌";
        w.bonds = w.bonds || {};
        l.bonds = l.bonds || {};
        w.bonds[l.id] = { type: bType, score: bType === "sworn" ? 55 : -25, reason };
        l.bonds[w.id] = { type: bType, score: bType === "sworn" ? 55 : -25, reason };
      }
    }
  }

  const year = state.meta.worldYear;
  const cal = getCal(state);
  const seasonText = SEASONS[state.meta.season] || "";
  const schismMeta = detectSchismMatchMeta(state, sectA, sectB);

  const formNotes = [];
  if (formationA.active) formNotes.push(`${sectA.name} ${formationA.name}`);
  if (formationB.active) formNotes.push(`${sectB.name} ${formationB.name}`);
  const formSuffix = formNotes.length ? ` [${formNotes.join(" · ")} 발동]` : "";
  const scopeLabel = juniorOnly ? "후기지수 " : "장문·원로 전력 ";

  const log = pushCombatLog(state, {
    type: options.friendly ? "friendly_exchange" : "sect_match",
    importance: sectA.isPlayer || sectB.isPlayer ? 3 : 2,
    refs: {
      sectIds: [sectA.id, sectB.id],
      charIds: Array.from(new Set([...planA.map((p) => p.char.id), ...planB.map((p) => p.char.id)]))
    },
    outcome: {
      mode,
      juniorOnly,
      friendly: Boolean(options.friendly),
      winnerSectId: winnerSect.id,
      loserSectId: loserSect.id,
      matchCount: matches.length,
      schismMeta,
      formationA: formationA.active ? formationA : null,
      formationB: formationB.active ? formationB : null
    },
    narrative: options.friendly
      ? `${cal} ${year}년 ${seasonText}, ${sectA.name}과(와) ${sectB.name}이(가) ${scopeLabel}친선 연무 교류전을 열어 우의를 다졌다(${winnerSect.name} 우세 · ${matches.length}전).${formSuffix}`
      : `${cal} ${year}년 ${seasonText}, ${sectA.name}과(와) ${sectB.name}의 ${scopeLabel}문파 비무에서 ${winnerSect.name}이(가) ${matches.length}전 끝에 승리를 거두었다.${formSuffix}`
  });

  return {
    ok: true,
    juniorOnly,
    winnerSectId: winnerSect.id,
    loserSectId: loserSect.id,
    winnerSectName: winnerSect.name,
    loserSectName: loserSect.name,
    schismMeta,
    formationA: formationA.active ? formationA : null,
    formationB: formationB.active ? formationB : null,
    matches,
    combatEnlightenments,
    log
  };
}

// =========================================================
// 9. 전면 문파전 (장문·고수 총출동 생사 사투 · 마교/사파 약탈 보정)
// =========================================================
export function simulateSectWar(state, attackerSectId, defenderSectId, options = {}) {
  const attacker = state.sects?.[attackerSectId];
  const defender = state.sects?.[defenderSectId];
  if (!attacker || !defender || attacker.status !== "active" || defender.status !== "active") {
    return { ok: false, reason: "전쟁 가능한 활성 세력이 아닙니다." };
  }

  const planA = resolveTeamPlan(state, attackerSectId, 4, options.teamAPlan, options.teamAIds, false);
  const planB = resolveTeamPlan(state, defenderSectId, 4, options.teamBPlan, options.teamBIds, false);

  if (options.attackerAllySectId) {
    const allyTop = resolveTeamPlan(state, options.attackerAllySectId, 1, null, null, false)[0];
    if (allyTop) planA.push(allyTop);
  }
  if (options.defenderAllySectId) {
    const allyTop = resolveTeamPlan(state, options.defenderAllySectId, 1, null, null, false)[0];
    if (allyTop) planB.push(allyTop);
  }

  if (planA.length === 0 || planB.length === 0) {
    return { ok: false, reason: "교전 가능한 활동 문도가 없습니다." };
  }

  const formationA = evaluateFormationSynergy(state, planA);
  const formationB = evaluateFormationSynergy(state, planB);

  const matches = [];
  const casualties = [];
  const combatEnlightenments = [];
  let idxA = 0;
  let idxB = 0;
  let hpA = planA[0].char.stats.hp;
  let hpB = planB[0].char.stats.hp;

  while (idxA < planA.length && idxB < planB.length) {
    const slotA = planA[idxA];
    const slotB = planB[idxB];
    const fA = slotA.char;
    const fB = slotB.char;

    const duel = simulateDuel(state, fA.id, fB.id, {
      lethal: true,
      isRealCombat: true,
      applyState: true,
      artAId: slotA.artId,
      artBId: slotB.artId,
      formationA: formationA.active && formationA.memberIds.includes(fA.id) ? formationA : null,
      formationB: formationB.active && formationB.memberIds.includes(fB.id) ? formationB : null,
      startHpA: hpA,
      startHpB: hpB
    });

    if (duel.lethalKill) casualties.push(duel.loserId);
    if (duel.combatEnlightenments?.length) combatEnlightenments.push(...duel.combatEnlightenments);

    matches.push({
      matchNo: matches.length + 1,
      fighterA: fullName(fA),
      fighterB: fullName(fB),
      ...duel
    });

    if (duel.winnerId === fA.id) {
      idxB += 1;
      hpA = Math.min(fA.stats.maxHp, duel.winnerRemainHp + Math.round(fA.stats.maxHp * 0.1));
      if (idxB < planB.length) hpB = planB[idxB].char.stats.hp;
    } else {
      idxA += 1;
      hpB = Math.min(fB.stats.maxHp, duel.winnerRemainHp + Math.round(fB.stats.maxHp * 0.1));
      if (idxA < planA.length) hpA = planA[idxA].char.stats.hp;
    }
  }

  const attackerWon = idxB >= planB.length;
  const winner = attackerWon ? attacker : defender;
  const loser = attackerWon ? defender : attacker;
  const winAlign = getAlignmentRule(winner);

  // 마교(+40%) · 사파(+15%) 약탈량 반영
  const lootRatio = Math.min(0.48, 0.28 * winAlign.warLootMult);
  const silverLoot = Math.round((loser.resources.silver || 0) * lootRatio);
  loser.resources.silver = Math.max(0, (loser.resources.silver || 0) - silverLoot);
  winner.resources.silver += silverLoot;
  winner.resources.reputation += Math.round((35 + (loser.tier || 0) * 8) * winAlign.repGainMult);
  loser.resources.reputation = Math.max(0, loser.resources.reputation - 35);

  if ((loser.tier || 0) >= 2 && (loser.tier || 0) >= (winner.tier || 0)) {
    const ms = ensureMilestones(winner);
    ms.majorFeats += 1;
  }

  attacker.relations[defender.id] = clamp((attacker.relations[defender.id] || 0) - 35, -100, 100);
  defender.relations[attacker.id] = clamp((defender.relations[attacker.id] || 0) - 35, -100, 100);

  let plunderedRelicId = null;
  if (Array.isArray(loser.relicIds) && loser.relicIds.length > 0 && Math.random() < 0.65) {
    plunderedRelicId = loser.relicIds.shift();
    const relic = state.relics?.[plunderedRelicId];
    if (relic) {
      relic.ownerSectId = winner.id;
      winner.relicIds = winner.relicIds || [];
      if (!winner.relicIds.includes(plunderedRelicId)) winner.relicIds.push(plunderedRelicId);
      winner.resources.reputation += 30;
      loser.resources.reputation = Math.max(0, loser.resources.reputation - 50);
      attacker.relations[defender.id] = -100;
      defender.relations[attacker.id] = -100;
    }
  }

  let plunderedArtId = null;
  let fragmentedArtId = null;
  const loserArts = (loser.ownedArtIds || []).filter((id) => Boolean(state.martialArts?.[id]));
  const artLootChance = Math.min(0.75, 0.45 * winAlign.warLootMult);
  if (loserArts.length > 0 && Math.random() < artLootChance) {
    const targetArtId = loserArts[loserArts.length - 1];
    const targetArt = state.martialArts[targetArtId];
    if (Math.random() < 0.6 && !winner.ownedArtIds.includes(targetArtId)) {
      winner.ownedArtIds.push(targetArtId);
      plunderedArtId = targetArtId;
    } else if (targetArt && targetArt.integrity === "intact") {
      targetArt.integrity = "fragmented";
      fragmentedArtId = targetArtId;
    }
  }

  const loserRegion = state.world.regions?.[loser.regionId];
  if (loserRegion && loserRegion.controllerSectId === loser.id) {
    loserRegion.controllerSectId = winner.id;
  }

  const remainingLoserMembers = Object.values(state.characters || {}).filter(
    (c) => c.sectId === loser.id && c.status !== "dead"
  );
  let defenderExtinct = false;
  if (remainingLoserMembers.length === 0 || (!loser.isPlayer && remainingLoserMembers.length <= 1 && Math.random() < 0.45)) {
    defenderExtinct = true;
    loser.status = "extinct";
    loser.extinctYear = state.meta.worldYear;
    if (loserRegion && loserRegion.controllerSectId === loser.id) {
      loserRegion.controllerSectId = null;
    }
    if (!state.world.ruins) state.world.ruins = {};
    const ruinId = nextId(state, "ruin");
    const buriedArts = loser.ownedArtIds.slice();
    for (const aId of buriedArts) {
      const a = state.martialArts?.[aId];
      if (a && !winner.ownedArtIds.includes(aId)) {
        a.integrity = "lost";
      }
    }
    state.world.ruins[ruinId] = {
      id: ruinId,
      name: `${loser.name} 옛터`,
      regionId: loser.regionId,
      originSectName: loser.name,
      createdYear: state.meta.worldYear,
      lostArtIds: buriedArts,
      explored: false
    };
  }

  syncHistoryScore(state, winner);
  syncHistoryScore(state, loser);

  const year = state.meta.worldYear;
  const cal = getCal(state);
  const seasonText = SEASONS[state.meta.season] || "";
  const schismMeta = detectSchismMatchMeta(state, attacker, defender);
  const extraNotes = [];
  if (formationA.active) extraNotes.push(`${attacker.name} ${formationA.name}`);
  if (formationB.active) extraNotes.push(`${defender.name} ${formationB.name}`);
  if (casualties.length > 0) extraNotes.push(`전사자 ${casualties.length}명 발생`);
  if (plunderedRelicId && state.relics?.[plunderedRelicId]) extraNotes.push(`신물 '${state.relics[plunderedRelicId].name}' 탈취`);
  if (plunderedArtId && state.martialArts?.[plunderedArtId]) extraNotes.push(`비급 '${state.martialArts[plunderedArtId].name}' 약탈`);
  if (fragmentedArtId && state.martialArts?.[fragmentedArtId]) extraNotes.push(`'${state.martialArts[fragmentedArtId].name}' 잔결화`);
  if (defenderExtinct) extraNotes.push(`${loser.name} 멸문`);

  const log = pushCombatLog(state, {
    type: "sect_war",
    importance: 3,
    refs: {
      sectIds: [attacker.id, defender.id],
      charIds: casualties,
      artIds: [plunderedArtId, fragmentedArtId].filter(Boolean)
    },
    outcome: {
      winnerSectId: winner.id,
      loserSectId: loser.id,
      silverLoot,
      casualties,
      plunderedRelicId,
      plunderedArtId,
      fragmentedArtId,
      defenderExtinct,
      schismMeta,
      formationA: formationA.active ? formationA : null,
      formationB: formationB.active ? formationB : null
    },
    narrative: `${cal} ${year}년 ${seasonText}, ${attacker.name}과(와) ${defender.name}의 전면 혈전에서 ${winner.name}이(가) 승리했다.${extraNotes.length ? ` (${extraNotes.join(" · ")})` : ""}`
  });

  return {
    ok: true,
    winnerSectId: winner.id,
    loserSectId: loser.id,
    winnerSectName: winner.name,
    loserSectName: loser.name,
    schismMeta,
    formationA: formationA.active ? formationA : null,
    formationB: formationB.active ? formationB : null,
    matches,
    combatEnlightenments,
    casualties,
    silverLoot,
    plunderedRelicId,
    plunderedArtId,
    fragmentedArtId,
    defenderExtinct,
    log
  };
}
