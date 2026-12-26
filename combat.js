// combat.js
import {
  REALM_NAMES,
  isCenturyGeniusChar,
  evaluateRealmBreakthroughRules,
  acclaimSupremeSectOnNaturalRealm
} from "./realmRules.js";

export { REALM_NAMES };

const SEASONS = ["", "봄", "여름", "가을", "겨울"];

// 경지별 기본 전투력 (삼류 ~ 자연경)
const BASE_REALM_POWER = [75, 135, 225, 360, 540, 790, 1120, 1650];

// 경지 돌파 시 문파 명성 보상
const BREAKTHROUGH_REP_REWARD = [0, 8, 18, 55, 115, 200, 310, 480];

// 경지별 돌파 필수 선행 조건
const BREAKTHROUGH_PREREQS = {
  1: { minMastery: 40, minInsight: 0,  needEvolvedOrLegacy: false, needLegacy: false },
  2: { minMastery: 65, minInsight: 0,  needEvolvedOrLegacy: false, needLegacy: false },
  3: { minMastery: 85, minInsight: 65, needEvolvedOrLegacy: false, needLegacy: false, altFeats: 3 },
  4: { minMastery: 90, minInsight: 72, needEvolvedOrLegacy: true,  needLegacy: false },
  5: { minMastery: 95, minInsight: 78, needEvolvedOrLegacy: true,  needLegacy: true },
  6: { minMastery: 95, minInsight: 84, needEvolvedOrLegacy: true,  needLegacy: true },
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

function getLearnedArtEntries(state, char) {
  return Object.entries(char?.learnedArts || {})
    .filter(([artId]) => Boolean(state.martialArts?.[artId]))
    .map(([artId, info]) => ({ art: state.martialArts[artId], info }))
    .sort((a, b) => Number(b.info.equipped) - Number(a.info.equipped) || (b.info.mastery || 0) - (a.info.mastery || 0));
}

// =========================================================
// 1. 실효 능력치 계산 (선대 유산 + 노쇠 감쇠 반영)
// =========================================================
export function getEffectiveStats(state, char) {
  if (!char) {
    return { physique: 50, insight: 50, mind: 50, legacyInsightAdd: 0, agingDecay: 0, legacy: null };
  }

  const legacy = char.mentorLegacyId ? state.legacies?.[char.mentorLegacyId] || null : null;
  const legacyInsightAdd = Number(legacy?.bonus?.insightAdd) || 0;
  const agingDecay = Math.max(0, Number(char.agingDecay) || 0);

  // 노쇠는 근골에 가장 크게, 심성에 소폭 반영 (오성은 유지)
  const physique = Math.max(20, Math.round((Number(char.stats?.physique) || 50) - agingDecay));
  const insight = Math.max(20, Math.round((Number(char.stats?.insight) || 50) + legacyInsightAdd));
  const mind = Math.max(20, Math.round((Number(char.stats?.mind) || 50) - Math.floor(agingDecay * 0.25)));

  return {
    physique,
    insight,
    mind,
    legacyInsightAdd,
    agingDecay,
    legacy
  };
}

// =========================================================
// 2. 경지 돌파 확률 및 선행 조건 검증 (영단 · 영약 · 폐관수련)
// =========================================================
export function calculateBreakthroughChance(state, char, options = {}) {
  if (!char || char.status === "dead") {
    return { canAttempt: false, reason: "생존 인물이 아닙니다.", chance: 0, qiDeviationRisk: 0 };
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
      reason: `병목 정체 중 (${bottleneckTurns}분기 남음 · 천지영약 복용 시 즉시 해소)`,
      chance: 0,
      qiDeviationRisk: 0
    };
  }

  const sect = char.sectId ? state.sects?.[char.sectId] : null;
  const eff = getEffectiveStats(state, char);
  const genius = isCenturyGeniusChar(char);
  const learned = getLearnedArtEntries(state, char);
  const maxMastery = learned.length ? Math.max(...learned.map((x) => Number(x.info.mastery) || 0)) : 0;
  const hasIntactHighArt = learned.some(
    (x) => (x.art.evolution?.generation || 1) >= 2 && x.art.integrity !== "fragmented" && (x.info.mastery || 0) >= 85
  );
  const hasLegacy = Boolean(eff.legacy) || (sect ? Object.values(state.legacies || {}).some((l) => l.sectId === sect.id) : false);
  const totalFeats = (char.feats?.duelsWon || 0) + (char.feats?.commissionsDone || 0);

  // 선행 조건 점검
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
        reason: "2세대+ 온전한 절학(숙련 85%+) 또는 선대 유산 전승이 필요합니다.",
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

  // 연도 상한 · 문파 위상 9:1 규칙 · 희소성 · 자연경 700년 주기 점검
  const rule = evaluateRealmBreakthroughRules(state, char, targetRank);
  if (!rule.allowed) {
    return {
      canAttempt: false,
      reason: rule.reason || "현재 시대 조건으로 돌파할 수 없습니다.",
      chance: 0,
      qiDeviationRisk: 0
    };
  }

  // 영단(pillsUsed: 0~3) & 기연 영약(useElixir: true/false) 분리 적용
  const pillsUsed = clamp(Math.floor(Number(options.pillsUsed ?? 0)), 0, 3);
  const useElixir = Boolean(options.useElixir);

  const trainingLv = Number(sect?.facilities?.trainingGround) || 0;
  const seclusionBonus = Math.max(0, Number(char.realm?.seclusionBonus) || 0);
  const insightBonus = (eff.insight - 55) * 0.0022;
  const facilityBonus = trainingLv * 0.015;
  const legacyBonus = Number(eff.legacy?.bonus?.breakthroughRateAdd) || 0;
  const pillBonus = pillsUsed * 0.035;
  const elixirBonus = useElixir ? 0.16 : 0;
  const geniusBonus = genius ? (targetRank >= 6 ? 0.07 : 0.16) : 0;

  // 전반적 난이도 상향: 기본 확률을 realmRules의 78% 수준으로 압축
  const adjustedBase = (rule.baseRate || 0.25) * 0.78;
  const rawRate = clamp(
    adjustedBase + insightBonus + facilityBonus + legacyBonus + pillBonus + elixirBonus + seclusionBonus + geniusBonus,
    0.01,
    0.88
  );

  const tierMult = rule.tierMultiplier ?? 1;
  const scarcityMult = rule.scarcityMultiplier ?? 1;
  const naturalMult = rule.naturalCycleMult ?? 1;

  const chance = Number(
    clamp(rawRate * tierMult * scarcityMult * naturalMult, 0.001, genius ? 0.90 : 0.80).toFixed(4)
  );

  // 주화입마(내상) 위험도
  const baseRisk = 0.08 + targetRank * 0.045;
  const mindMitigation = Math.max(0, (eff.mind - 50) * 0.0022);
  const itemMitigation = pillsUsed * 0.04 + (useElixir ? 0.12 : 0) + seclusionBonus * 0.35;
  const tierRiskAdd = (rule.overSteps || 0) > 0 ? 0.12 : 0;
  const qiDeviationRisk = Number(clamp(baseRisk + tierRiskAdd - mindMitigation - itemMitigation, 0.03, 0.65).toFixed(3));

  const tierWarning =
    rule.tierWarning ||
    ((rule.overSteps || 0) > 0
      ? `문파 위상 지원 경지(${REALM_NAMES[rule.sectCeiling ?? 1]})를 ${rule.overSteps}단계 초과해 9:1 감쇠(×${tierMult.toFixed(2)})가 적용됩니다.`
      : null);

  return {
    canAttempt: true,
    reason: null,
    targetRankIndex: targetRank,
    targetRankName: REALM_NAMES[targetRank],
    chance,
    qiDeviationRisk,
    tierWarning,
    breakdown: {
      baseRate: adjustedBase,
      insightBonus,
      facilityBonus,
      legacyBonus,
      pillBonus,
      elixirBonus,
      seclusionBonus,
      geniusBonus,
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

  // 자원 및 폐관수련 축적 보너스 소모
  sect.resources.pills = Math.max(0, (sect.resources.pills || 0) - pillsUsed);
  if (useElixir) {
    sect.resources.elixirs = Math.max(0, (sect.resources.elixirs || 0) - 1);
  }
  char.realm.seclusionBonus = 0;

  const year = state.meta.worldYear;
  const cal = getCal(state);
  const seasonText = SEASONS[state.meta.season] || "";
  const name = fullName(char);
  const targetRank = calc.targetRankIndex;
  const targetRankName = calc.targetRankName;
  const success = Math.random() < calc.chance;

  if (success) {
    char.realm.rankIndex = targetRank;
    char.realm.exp = 0;
    char.realm.bottleneck = false;
    char.realm.bottleneckTurns = 0;
    char.stats.maxHp += 15 + targetRank * 6;
    char.stats.hp = char.stats.maxHp;
    char.loyalty = clamp((char.loyalty ?? 70) + 6, 0, 100);

    // 자연경(7) 돌파 시 천하제일문파 추대
    if (targetRank === 7) {
      const events = [];
      const supRes = acclaimSupremeSectOnNaturalRealm(state, char, events);
      const log = events[0] || state.chronicle[state.chronicle.length - 1];
      return {
        ok: true,
        success: true,
        targetRankIndex: targetRank,
        targetRankName,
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
    const repGain = Math.round((BREAKTHROUGH_REP_REWARD[targetRank] || 10) * (genius ? 1.5 : 1.0));
    sect.resources.reputation += repGain;
    if (genius && targetRank >= 5) {
      ms.majorFeats += 1;
    }

    const itemNote =
      useElixir && pillsUsed > 0 ? " 천지영약과 영단의 기운을 빌려" :
      useElixir ? " 기연으로 얻은 천지영약의 영기를 흡수해" :
      pillsUsed > 0 ? ` 영단 ${pillsUsed}알의 도움으로` : "";

    const log = pushCombatLog(state, {
      type: "player_breakthrough_success",
      importance: targetRank >= 3 || genius ? 3 : 2,
      refs: { sectIds: [sect.id], charIds: [char.id] },
      outcome: { success: true, rankIndex: targetRank, rankName: targetRankName, pillsUsed, useElixir },
      narrative: `${cal} ${year}년 ${seasonText}, ${sect.name}의 ${name}이(가)${itemNote} 오랜 벽을 깨고 마침내 '${targetRankName}'의 경지에 올랐다.`
    });

    return { ok: true, success: true, targetRankIndex: targetRank, targetRankName, supremeSect: null, log };
  }

  // 돌파 실패: 경험치 45%로 대폭 후퇴 + 4~7분기 병목 정체
  const cooldownTurns = 4 + Math.floor(targetRank / 2);
  char.realm.exp = 45;
  char.realm.bottleneck = true;
  char.realm.bottleneckTurns = cooldownTurns;

  const qiDeviation = Math.random() < calc.qiDeviationRisk;
  if (qiDeviation) {
    const dmg = Math.round(char.stats.maxHp * (0.45 + Math.random() * 0.25));
    char.stats.hp = Math.max(10, char.stats.hp - dmg);
    char.status = "injured";
  }

  const log = pushCombatLog(state, {
    type: "player_breakthrough_fail",
    importance: qiDeviation ? 2 : 1,
    refs: { sectIds: [sect.id], charIds: [char.id] },
    outcome: { success: false, targetRankName, qiDeviation, bottleneckTurns: cooldownTurns },
    narrative: qiDeviation
      ? `${cal} ${year}년 ${seasonText}, ${sect.name}의 ${name}이(가) '${targetRankName}' 돌파 중 진기가 역류해 내상을 입고 ${cooldownTurns}분기 동안 병목에 갇혔다.`
      : `${cal} ${year}년 ${seasonText}, ${sect.name}의 ${name}이(가) '${targetRankName}' 돌파에 실패해 진기가 흩어졌으며 ${cooldownTurns}분기 동안 병목 정체에 빠졌다.`
  });

  return { ok: true, success: false, qiDeviation, bottleneckTurns: cooldownTurns, log };
}

// =========================================================
// 3. 전투력 계산 (경지 + 능력치 + 무공 온전도/상성 + 유산 + 신물)
// =========================================================
function evaluateMatchup(artA, artB) {
  if (!artA || !artB) {
    return { multiplier: 1, countered: [], weakened: [] };
  }

  const tagsB = new Set([artB.category, ...(artB.evolution?.keywords || [])]);
  const countered = (artA.combat?.counterTags || []).filter((t) => tagsB.has(t));
  const weakened = (artA.combat?.weakTags || []).filter((t) => tagsB.has(t));

  let mult = 1 + countered.length * 0.08 - weakened.length * 0.07;
  mult = Number(clamp(mult, 0.82, 1.24).toFixed(2));

  return { multiplier: mult, countered, weakened };
}

function getCharacterRelicBonus(state, char) {
  if (!char?.sectId) return 0;
  const sect = state.sects?.[char.sectId];
  if (!sect || !Array.isArray(sect.relicIds) || sect.relicIds.length === 0) return 0;

  // 문파 신물은 현임 수장(장문인/가주/방주/교주)이 휴대해 위력을 발휘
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

export function calculateCombatPower(state, char, opponent = null) {
  if (!char) {
    return {
      total: 0,
      primaryArtId: null,
      primaryArtName: "맨손",
      matchup: { multiplier: 1, countered: [], weakened: [] },
      breakdown: { baseRealm: 0, statPower: 0, artPower: 0, legacyMatchBonus: 0, relicBonus: 0, hpFactor: 1 }
    };
  }

  const eff = getEffectiveStats(state, char);
  const rankIdx = clamp(char.realm?.rankIndex ?? 0, 0, BASE_REALM_POWER.length - 1);
  const baseRealm = BASE_REALM_POWER[rankIdx];
  const statPower = eff.physique * 1.15 + eff.insight * 0.9 + eff.mind * 0.75;

  const learned = getLearnedArtEntries(state, char);
  const primary = learned[0] || null;
  const primaryArt = primary?.art || null;
  const mastery = Number(primary?.info?.mastery) || 0;

  let artPower = 0;
  if (primaryArt) {
    const integrityMult =
      primaryArt.integrity === "fragmented" ? 0.72 :
      primaryArt.integrity === "lost" ? 0.50 : 1.0;
    const rankFactor = 1 + (primaryArt.rankIndex || 0) * 0.16;
    const coef = Number(primaryArt.combat?.powerCoef) || 1.1;
    artPower = (35 + mastery * 1.45) * coef * rankFactor * integrityMult;
  }

  const oppPrimary = opponent ? getLearnedArtEntries(state, opponent)[0]?.art || null : null;
  const matchup = evaluateMatchup(primaryArt, oppPrimary);

  let legacyMatchBonus = 0;
  if (eff.legacy && primaryArt && eff.legacy.bonus?.specialtyCategory === primaryArt.category) {
    legacyMatchBonus = 28 + (eff.legacy.bonus?.insightAdd || 0) * 2;
  }

  const relicBonus = getCharacterRelicBonus(state, char);
  const maxHp = Math.max(1, Number(char.stats?.maxHp) || 100);
  const hpRatio = clamp((Number(char.stats?.hp) || 0) / maxHp, 0, 1);
  const hpFactor = Number((0.45 + 0.55 * hpRatio).toFixed(2));

  const rawTotal = (baseRealm + statPower + artPower * matchup.multiplier + legacyMatchBonus + relicBonus) * hpFactor;
  const total = Number(Math.max(10, rawTotal).toFixed(1));

  return {
    total,
    primaryArtId: primaryArt?.id || null,
    primaryArtName: primaryArt ? (primaryArt.integrity === "fragmented" ? `${primaryArt.name}(잔결)` : primaryArt.name) : "기본 무술",
    matchup,
    breakdown: {
      baseRealm: Math.round(baseRealm),
      statPower: Math.round(statPower),
      artPower: Math.round(artPower * matchup.multiplier),
      legacyMatchBonus: Math.round(legacyMatchBonus),
      relicBonus: Math.round(relicBonus),
      hpFactor
    }
  };
}

// =========================================================
// 4. 1:1 합(合) 단위 비무 · 실전 시뮬레이션
// =========================================================
export function simulateDuel(state, charAId, charBId, options = {}) {
  const cA = state.characters?.[charAId];
  const cB = state.characters?.[charBId];
  if (!cA || !cB) {
    return { ok: false, reason: "대결 대상을 찾을 수 없습니다." };
  }

  const lethal = Boolean(options.lethal);
  const applyState = options.applyState !== false;

  const snapA = calculateCombatPower(state, cA, cB);
  const snapB = calculateCombatPower(state, cB, cA);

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
  let lethalKill = false;

  if (applyState) {
    const finalHpA = Math.max(lethal ? 0 : 12, hpA);
    const finalHpB = Math.max(lethal ? 0 : 12, hpB);
    cA.stats.hp = Math.min(cA.stats.maxHp, finalHpA);
    cB.stats.hp = Math.min(cB.stats.maxHp, finalHpB);

    winner.feats = winner.feats || { duelsWon: 0, commissionsDone: 0 };
    winner.feats.duelsWon += 1;
    winner.realm.exp = Number(clamp((winner.realm.exp || 0) + 1.8, 0, 100).toFixed(2));
    loser.realm.exp = Number(clamp((loser.realm.exp || 0) + 0.8, 0, 100).toFixed(2));

    if (lethal && loser.stats.hp <= 0) {
      // 실전 살수 시 45% 확률로 전사, 아니면 중상
      if (Math.random() < 0.45) {
        loser.status = "dead";
        loser.timeline.deathYear = state.meta.worldYear;
        lethalKill = true;
      } else {
        loser.stats.hp = Math.max(8, Math.round(loser.stats.maxHp * 0.15));
        loser.status = "injured";
      }
    } else if (loser.stats.hp < Math.floor(loser.stats.maxHp * 0.45)) {
      loser.status = "injured";
    }
    if (winner.stats.hp < Math.floor(winner.stats.maxHp * 0.35)) {
      winner.status = "injured";
    }
  }

  return {
    ok: true,
    winnerId: winner.id,
    loserId: loser.id,
    winnerName: fullName(winner),
    loserName: fullName(loser),
    winnerRemainHp: aWon ? Math.max(1, hpA) : Math.max(1, hpB),
    roundsPlayed: round,
    rounds,
    lethalKill,
    powerSnapshot: {
      [cA.id]: snapA,
      [cB.id]: snapB
    }
  };
}

// =========================================================
// 5. 문파 공식 비무 (3인 연승전 / 순번제)
// =========================================================
function selectTeamRoster(state, sectId, teamSize = 3, explicitIds = null) {
  if (Array.isArray(explicitIds) && explicitIds.length > 0) {
    const picked = explicitIds
      .map((id) => state.characters?.[id])
      .filter((c) => c && c.sectId === sectId && c.status === "active");
    if (picked.length > 0) return picked.slice(0, teamSize);
  }
  return Object.values(state.characters || {})
    .filter((c) => c.sectId === sectId && c.status === "active")
    .sort((a, b) => calculateCombatPower(state, b).total - calculateCombatPower(state, a).total)
    .slice(0, teamSize);
}

export function simulateSectMatch(state, sectAId, sectBId, options = {}) {
  const sectA = state.sects?.[sectAId];
  const sectB = state.sects?.[sectBId];
  if (!sectA || !sectB || sectA.status !== "active" || sectB.status !== "active") {
    return { ok: false, reason: "비무 가능한 활성 세력이 아닙니다." };
  }

  const teamSize = options.teamSize || 3;
  const mode = options.mode || "winner_stays";
  const rosterA = selectTeamRoster(state, sectAId, teamSize, options.teamAIds);
  const rosterB = selectTeamRoster(state, sectBId, teamSize, options.teamBIds);

  if (rosterA.length === 0 || rosterB.length === 0) {
    return { ok: false, reason: "출전 가능한 활동 문도가 부족합니다." };
  }

  const matches = [];
  let idxA = 0;
  let idxB = 0;
  let hpA = rosterA[0].stats.hp;
  let hpB = rosterB[0].stats.hp;
  let winsA = 0;
  let winsB = 0;

  while (idxA < rosterA.length && idxB < rosterB.length) {
    const fA = rosterA[idxA];
    const fB = rosterB[idxB];

    const duel = simulateDuel(state, fA.id, fB.id, {
      lethal: Boolean(options.lethal),
      applyState: options.applyState !== false,
      startHpA: mode === "winner_stays" ? hpA : fA.stats.hp,
      startHpB: mode === "winner_stays" ? hpB : fB.stats.hp
    });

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
        hpA = Math.min(fA.stats.maxHp, duel.winnerRemainHp + Math.round(fA.stats.maxHp * 0.15));
        if (idxB < rosterB.length) hpB = rosterB[idxB].stats.hp;
      } else {
        idxA += 1;
      }
    } else {
      winsB += 1;
      idxA += 1;
      if (mode === "winner_stays") {
        hpB = Math.min(fB.stats.maxHp, duel.winnerRemainHp + Math.round(fB.stats.maxHp * 0.15));
        if (idxA < rosterA.length) hpA = rosterA[idxA].stats.hp;
      } else {
        idxB += 1;
      }
    }
  }

  const aWon = mode === "winner_stays" ? idxB >= rosterB.length : winsA >= winsB;
  const winnerSect = aWon ? sectA : sectB;
  const loserSect = aWon ? sectB : sectA;

  if (options.applyState !== false) {
    winnerSect.resources.reputation += 22;
    winnerSect.historyScore += 18;
    loserSect.resources.reputation = Math.max(0, loserSect.resources.reputation - 8);

    // 공식 비무 후 우호도 소폭 변동 (경쟁 구도 형성)
    if (!options.skipRelationDelta) {
      const delta = options.friendly ? 6 : -10;
      sectA.relations[sectB.id] = clamp((sectA.relations[sectB.id] || 0) + delta, -100, 100);
      sectB.relations[sectA.id] = clamp((sectB.relations[sectA.id] || 0) + delta, -100, 100);
    }
  }

  const year = state.meta.worldYear;
  const cal = getCal(state);
  const seasonText = SEASONS[state.meta.season] || "";

  const log = pushCombatLog(state, {
    type: "sect_match",
    importance: sectA.isPlayer || sectB.isPlayer ? 3 : 2,
    refs: {
      sectIds: [sectA.id, sectB.id],
      charIds: Array.from(new Set([...rosterA.map((c) => c.id), ...rosterB.map((c) => c.id)]))
    },
    outcome: {
      mode,
      winnerSectId: winnerSect.id,
      loserSectId: loserSect.id,
      matchCount: matches.length
    },
    narrative: `${cal} ${year}년 ${seasonText}, ${sectA.name}과(와) ${sectB.name}의 문파 비무에서 ${winnerSect.name}이(가) ${matches.length}전 끝에 승리를 거두었다.`
  });

  return {
    ok: true,
    winnerSectId: winnerSect.id,
    loserSectId: loserSect.id,
    winnerSectName: winnerSect.name,
    loserSectName: loserSect.name,
    matches,
    log
  };
}

// =========================================================
// 6. 전면 문파전 (혈원 전쟁 · 약탈 · 비급 잔결 · 신물 탈취 · 멸문 유적화)
// =========================================================
export function simulateSectWar(state, attackerSectId, defenderSectId, options = {}) {
  const attacker = state.sects?.[attackerSectId];
  const defender = state.sects?.[defenderSectId];
  if (!attacker || !defender || attacker.status !== "active" || defender.status !== "active") {
    return { ok: false, reason: "전쟁 가능한 활성 세력이 아닙니다." };
  }

  const rosterA = selectTeamRoster(state, attackerSectId, 4);
  const rosterB = selectTeamRoster(state, defenderSectId, 4);

  // 혈맹/종주 구원군 합류 지원
  if (options.attackerAllySectId) {
    const allyTop = selectTeamRoster(state, options.attackerAllySectId, 1)[0];
    if (allyTop) rosterA.push(allyTop);
  }
  if (options.defenderAllySectId) {
    const allyTop = selectTeamRoster(state, options.defenderAllySectId, 1)[0];
    if (allyTop) rosterB.push(allyTop);
  }

  if (rosterA.length === 0 || rosterB.length === 0) {
    return { ok: false, reason: "교전 가능한 활동 문도가 없습니다." };
  }

  const matches = [];
  const casualties = [];
  let idxA = 0;
  let idxB = 0;
  let hpA = rosterA[0].stats.hp;
  let hpB = rosterB[0].stats.hp;

  while (idxA < rosterA.length && idxB < rosterB.length) {
    const fA = rosterA[idxA];
    const fB = rosterB[idxB];

    const duel = simulateDuel(state, fA.id, fB.id, {
      lethal: true,
      applyState: true,
      startHpA: hpA,
      startHpB: hpB
    });

    if (duel.lethalKill) {
      casualties.push(duel.loserId);
    }

    matches.push({
      matchNo: matches.length + 1,
      fighterA: fullName(fA),
      fighterB: fullName(fB),
      ...duel
    });

    if (duel.winnerId === fA.id) {
      idxB += 1;
      hpA = Math.min(fA.stats.maxHp, duel.winnerRemainHp + Math.round(fA.stats.maxHp * 0.1));
      if (idxB < rosterB.length) hpB = rosterB[idxB].stats.hp;
    } else {
      idxA += 1;
      hpB = Math.min(fB.stats.maxHp, duel.winnerRemainHp + Math.round(fB.stats.maxHp * 0.1));
      if (idxA < rosterA.length) hpA = rosterA[idxA].stats.hp;
    }
  }

  const attackerWon = idxB >= rosterB.length;
  const winner = attackerWon ? attacker : defender;
  const loser = attackerWon ? defender : attacker;

  // 전리품 정산: 은자 · 명성 · 우호도(영구 혈원)
  const silverLoot = Math.round((loser.resources.silver || 0) * 0.28);
  loser.resources.silver = Math.max(0, (loser.resources.silver || 0) - silverLoot);
  winner.resources.silver += silverLoot;
  winner.resources.reputation += 45;
  winner.historyScore += 40;
  loser.resources.reputation = Math.max(0, loser.resources.reputation - 40);

  attacker.relations[defender.id] = clamp((attacker.relations[defender.id] || 0) - 35, -100, 100);
  defender.relations[attacker.id] = clamp((defender.relations[attacker.id] || 0) - 35, -100, 100);

  // 신물 약탈 (패배 문파가 신물을 보유 시 65% 확률로 탈취 -> 영구 원한)
  let plunderedRelicId = null;
  if (Array.isArray(loser.relicIds) && loser.relicIds.length > 0 && Math.random() < 0.65) {
    plunderedRelicId = loser.relicIds.shift();
    const relic = state.relics?.[plunderedRelicId];
    if (relic) {
      relic.ownerSectId = winner.id;
      winner.relicIds = winner.relicIds || [];
      if (!winner.relicIds.includes(plunderedRelicId)) winner.relicIds.push(plunderedRelicId);
      winner.resources.reputation += 35;
      loser.resources.reputation = Math.max(0, loser.resources.reputation - 55);
      attacker.relations[defender.id] = -100;
      defender.relations[attacker.id] = -100;
    }
  }

  // 비급 약탈 또는 장경각 소실로 잔결(fragmented)화
  let plunderedArtId = null;
  let fragmentedArtId = null;
  const loserArts = (loser.ownedArtIds || []).filter((id) => Boolean(state.martialArts?.[id]));
  if (loserArts.length > 0 && Math.random() < 0.45) {
    const targetArtId = loserArts[loserArts.length - 1];
    const targetArt = state.martialArts[targetArtId];
    if (Math.random() < 0.55 && !winner.ownedArtIds.includes(targetArtId)) {
      winner.ownedArtIds.push(targetArtId);
      plunderedArtId = targetArtId;
    } else if (targetArt && targetArt.integrity === "intact") {
      targetArt.integrity = "fragmented";
      fragmentedArtId = targetArtId;
    }
  }

  // 거점 패권 탈취
  const loserRegion = state.world.regions?.[loser.regionId];
  if (loserRegion && loserRegion.controllerSectId === loser.id) {
    loserRegion.controllerSectId = winner.id;
  }

  // 패배 세력 멸문 여부 판정 (플레이어 문파는 문도가 완전히 0명일 때만 멸문)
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
    // 멸문 유적 생성 (실전 비급 보관)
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

  const year = state.meta.worldYear;
  const cal = getCal(state);
  const seasonText = SEASONS[state.meta.season] || "";
  const extraNotes = [];
  if (casualties.length > 0) extraNotes.push(`전사자 ${casualties.length}명 발생`);
  if (plunderedRelicId && state.relics?.[plunderedRelicId]) {
    extraNotes.push(`문파 신물 '${state.relics[plunderedRelicId].name}' 탈취`);
  }
  if (plunderedArtId && state.martialArts?.[plunderedArtId]) {
    extraNotes.push(`비급 '${state.martialArts[plunderedArtId].name}' 약탈`);
  }
  if (fragmentedArtId && state.martialArts?.[fragmentedArtId]) {
    extraNotes.push(`'${state.martialArts[fragmentedArtId].name}' 소실로 잔결화`);
  }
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
      defenderExtinct
    },
    narrative: `${cal} ${year}년 ${seasonText}, ${attacker.name}과(와) ${defender.name}의 전면 혈전에서 ${winner.name}이(가) 승리했다.${extraNotes.length ? ` (${extraNotes.join(" · ")})` : ""}`
  });

  return {
    ok: true,
    winnerSectId: winner.id,
    loserSectId: loser.id,
    winnerSectName: winner.name,
    loserSectName: loser.name,
    matches,
    casualties,
    silverLoot,
    plunderedRelicId,
    plunderedArtId,
    fragmentedArtId,
    defenderExtinct,
    log
  };
}
