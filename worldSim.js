// worldSim.js
import {
  REALM_NAMES,
  TIER_NAMES,
  SECT_TIER_REQUIREMENTS,
  MARTIAL_ART_CATEGORIES,
  STYLE_TAGS,
  STYLE_LABELS,
  getAlignmentRule,
  syncSectLeaderVacancy,
  getArtSlotRole,
  getRealmQualitativeStage,
  getCategoryPreset,
  isCenturyGeniusChar,
  getTalentInfo,
  getConstitutionInfo,
  rollTalentGrade,
  rollConstitution,
  rollConstitutionForSect,
  scoreConstitutionSectFit,
  getYearRealmCap,
  evaluateRealmBreakthroughRules,
  getArtCreationTargetRank,
  evaluateArtEvolutionUpgrade,
  acclaimSupremeSectOnNaturalRealm,
  refreshSupremeSectStatus,
  calculateSectHistoryBreakdown
} from "./realmRules.js";
import {
  generateMartialArtName,
  generateEvolvedArtName,
  generateSchismArtName,
  generateArtMoves
} from "./naming.js";
import {
  calculateCombatPower,
  tryAwardJianghuTitle,
  simulateSectMatch,
  simulateSectWar
} from "./combat.js";

export const BALANCE_CONFIG = {
  maxActiveSects: 24,
  targetWandererPool: 14,
  targetOrgQuota: { 문파: 12, 세가: 6, 방파: 4, 교단: 2 },
  geniusMinYear: 20,
  geniusCooldownYears: 55
};

const ART_CAPACITY_BY_TIER = [2, 3, 5, 7, 9];

const ORIGIN_TO_ORG = {
  산중은사: { orgType: "문파", suffix: ["문", "종", "각"], alignment: "정파", aiProfile: "수성형" },
  지방호족: { orgType: "세가", suffix: ["장", "원", "가"], alignment: "중립", aiProfile: "혈연확장형" },
  상단녹림: { orgType: "방파", suffix: ["방", "련", "회"], alignment: "사파", aiProfile: "세력확장형" },
  이단구도: { orgType: "교단", suffix: ["교", "전", "궁"], alignment: "마교", aiProfile: "패권형" }
};

const ROLE_BY_ORG = {
  문파: "장문인",
  세가: "가주",
  방파: "방주",
  교단: "교주"
};

const MAX_LIFESPAN = [64, 70, 78, 92, 108, 128, 155, 190];
const BREAKTHROUGH_REP_REWARD = [0, 2, 6, 30, 65, 130, 220, 340];
const REALM_EXP_RATE_BY_RANK = [0.29, 0.17, 0.10, 0.06, 0.036, 0.022, 0.014, 0.008];
const SEASONS = ["", "봄", "여름", "가을", "겨울"];

const DEFAULT_POOL = {
  clanSurnames: ["단", "설", "묵", "연", "구", "곽", "엄", "변", "추", "봉", "하", "위", "노", "민"],
  commonSurnames: ["진", "소", "여", "우", "기", "도", "윤", "서", "임", "한", "조", "백", "현", "운"],
  givenSyllables: ["랑", "설", "현", "묵", "연", "청", "벽", "휘", "진", "령", "광", "운", "율", "하", "결", "담"],
  sectPrefixes: ["적", "벽", "창", "은", "흑", "낙", "성", "월", "운", "빙", "금", "현", "태", "자"],
  sectCores: ["월", "해", "성", "연", "림", "봉", "협", "원", "강", "곡", "설", "야", "명", "뢰"]
};

const DEFAULT_ORDERS = {
  clanTier1: "삼대혈족",
  clanTier2: "오대벌족",
  clanElevationSuffix: "벌족",
  sectTier1: "오대종문",
  sectTier2: "팔황일각"
};

function clamp(val, min, max) {
  return Math.max(min, Math.min(max, val));
}

function nextId(state, prefix) {
  state.meta.seq = (state.meta.seq || 1) + 1;
  return `${prefix}_${String(state.meta.seq).padStart(4, "0")}`;
}

function pick(arr) {
  return arr[Math.floor(Math.random() * arr.length)];
}

function fullName(char) {
  return `${char?.familyName || ""}${char?.givenName || ""}`;
}

function getCal(state) {
  return state.world?.dimension?.calendarName || "신력";
}

function getOrgLabel(state, orgType) {
  return state.world?.dimension?.orgLabels?.[orgType] || orgType;
}

function getPool(state) {
  const p = state.world?.namingPool;
  return {
    clanSurnames: p?.clanSurnames?.length ? p.clanSurnames : DEFAULT_POOL.clanSurnames,
    commonSurnames: p?.commonSurnames?.length ? p.commonSurnames : DEFAULT_POOL.commonSurnames,
    givenSyllables: p?.givenSyllables?.length ? p.givenSyllables : DEFAULT_POOL.givenSyllables,
    sectPrefixes: p?.sectPrefixes?.length ? p.sectPrefixes : DEFAULT_POOL.sectPrefixes,
    sectCores: p?.sectCores?.length ? p.sectCores : DEFAULT_POOL.sectCores
  };
}

function getOrderTemplates(state) {
  return { ...DEFAULT_ORDERS, ...(state.world?.orderTemplates || {}) };
}

function getAge(state, char) {
  const endYear = char.timeline.deathYear ?? state.meta.worldYear;
  return endYear - char.timeline.birthYear;
}

function getActiveSects(state) {
  return Object.values(state.sects || {}).filter((s) => s.status === "active");
}

function getActiveMembers(state, sectId) {
  return Object.values(state.characters || {}).filter(
    (c) => c.sectId === sectId && c.status === "active" && !c.crippled
  );
}

function getLivingMembers(state, sectId) {
  return Object.values(state.characters || {}).filter(
    (c) => c.sectId === sectId && c.status !== "dead"
  );
}

function getSectLegacies(state, sectId) {
  if (!sectId) return [];
  return Object.values(state.legacies || {}).filter((l) => l.sectId === sectId);
}

function hasActiveNpcPos(state, sect, posKey) {
  const cid = sect?.positions?.[posKey];
  if (!cid) return false;
  const c = state.characters?.[cid];
  return Boolean(c && c.sectId === sect.id && c.status !== "dead" && !c.crippled);
}

export function ensureSectMilestones(sect) {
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

export function isCenturyGenius(char) {
  return isCenturyGeniusChar(char);
}

function pushEvent(state, events, payload) {
  const log = {
    id: nextId(state, `log_${state.meta.worldYear}_${state.meta.season}`),
    year: state.meta.worldYear,
    season: state.meta.season,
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
  events.push(log);
  return log;
}

function pickElementForCategory(category) {
  if (category === "독공") return "독";
  if (category === "속성기공") return pick(["음", "양", "뢰"]);
  return Math.random() < 0.72 ? "무" : pick(["음", "양", "뢰"]);
}

// =========================================================
// 메인 진입점: 매 턴(계절) 실행
// =========================================================
export function runWorldTurn(state) {
  const events = [];

  advanceTime(state);
  processActorsAndAging(state, events);

  if (state.meta.season === 1 || state.meta.season === 3) {
    processWandererInflow(state);
  }
  if (state.meta.season === 1) {
    trySpawnCenturyGenius(state, events);
  }

  processFoundings(state, events);
  processSectLifecycle(state, events);

  if (state.meta.season === 2 || state.meta.season === 4) {
    processAutonomousNpcArts(state, events);
  }

  if (state.meta.season === 3) {
    processNpcDiplomacyAndWars(state, events);
  }

  if (state.meta.season === 1) {
    refreshSupremeSectStatus(state, events);
    evaluateWorldEra(state, events);
    evaluateNamedOrders(state, events);
    if (state.meta.worldYear % 20 === 0) {
      evaluateWorldRankings(state, events);
    }
  }

  pruneRoutineLogs(state, 100);

  return { state, events };
}

// ---------------------------------------------------------
// 1. 시간 진행
// ---------------------------------------------------------
function advanceTime(state) {
  state.meta.turn += 1;
  state.meta.season += 1;
  if (state.meta.season > 4) {
    state.meta.season = 1;
    state.meta.worldYear += 1;
  }
}

// ---------------------------------------------------------
// 2. 인물 노화 · 절맥 타통 · NPC 정사마 수련/돌파 · 자체 폐관/영단
// ---------------------------------------------------------
function processActorsAndAging(state, events) {
  const year = state.meta.worldYear;
  const cal = getCal(state);

  const sectLegacyCache = new Map();
  for (const leg of Object.values(state.legacies || {})) {
    if (!leg?.sectId) continue;
    const prev = sectLegacyCache.get(leg.sectId) || { count: 0, maxBreakAdd: 0, maxInsightAdd: 0 };
    prev.count += 1;
    prev.maxBreakAdd = Math.max(prev.maxBreakAdd, Number(leg.bonus?.breakthroughRateAdd) || 0);
    prev.maxInsightAdd = Math.max(prev.maxInsightAdd, Number(leg.bonus?.insightAdd) || 0);
    sectLegacyCache.set(leg.sectId, prev);
  }

  for (const char of Object.values(state.characters || {})) {
    if (char.status === "dead") continue;

    const age = getAge(state, char);
    const rank = char.realm?.rankIndex ?? 0;
    const con = getConstitutionInfo(char);
    const baseLife = MAX_LIFESPAN[rank] ?? 66;
    const demonLifePenalty = (char.innerDemon || 0) >= 60 ? 8 : 0;
    const maxLife = Math.max(
      34,
      (con?.id === "poison_body" && !con.awakened ? Math.round(baseLife * 0.78) : baseLife) - demonLifePenalty
    );

    const decayThreshold = con?.id === "iron_bones" ? maxLife * 0.85 : rank >= 5 ? maxLife * 0.83 : maxLife * 0.75;
    if (state.meta.season === 1 && age > decayThreshold) {
      char.agingDecay = Math.min(35, (char.agingDecay || 0) + (rank >= 5 ? 1 : 2));
    }

    if (age > maxLife * 0.88) {
      const deathChance = Math.min(0.30, ((age - maxLife * 0.88) / 16) * 0.13);
      if (Math.random() < deathChance) {
        handleCharacterDeath(state, char, events);
        continue;
      }
    }

    const sect = char.sectId ? state.sects?.[char.sectId] : null;
    if (sect && sect.isPlayer) continue;
    if (char.crippled) continue;

    const alignRule = getAlignmentRule(sect);

    // NPC 미각성 절맥 적극 타통
    if (con && con.needsAwakening && !con.awakened) {
      if (con.id === "yin_block" && age >= 25 && Math.random() < 0.07) {
        handleCharacterDeath(state, char, events);
        continue;
      }
      if (con.id === "yang_block") {
        char.stats.hp = Math.max(15, char.stats.hp - 5);
      }
      if (sect) {
        const fit = scoreConstitutionSectFit(state, char, sect);
        const hasElixir = (sect.resources?.elixirs || 0) > 0;
        const hasHighMaster = getLivingMembers(state, sect.id).some((m) => m.id !== char.id && (m.realm?.rankIndex || 0) >= 3);
        const awakenProb =
          (hasElixir ? 0.35 : 0) +
          (hasHighMaster ? 0.08 : 0) +
          (sect.tier >= 2 ? 0.05 : 0) +
          (fit.matched ? 0.09 : 0);

        if (awakenProb > 0 && Math.random() < awakenProb) {
          if (hasElixir) sect.resources.elixirs -= 1;
          char.constitution.awakened = true;
          char.stats.maxHp += con.id === "yin_block" ? 30 : 18;
          char.stats.hp = char.stats.maxHp;
          pushEvent(state, events, {
            type: "constitution_awakened",
            importance: 3,
            refs: { sectIds: [sect.id], charIds: [char.id] },
            outcome: { conId: con.id, awakenedName: con.awakenedName },
            narrative: `${cal} ${year}년 ${SEASONS[state.meta.season]}, ${sect.name}의 ${fullName(char)}이(가) 문파의 지원 속에 막혀 있던 ${con.name}을(를) 타통해 '${con.awakenedName}'(으)로 각성했다.`
          });
        }
      }
    }

    // NPC 고령 은거 (태상장로 전환 · 정사마 승계 규칙 적용)
    if (
      state.meta.season === 1 &&
      sect &&
      char.status === "active" &&
      age >= maxLife * 0.80 &&
      rank >= 2 &&
      Math.random() < 0.14
    ) {
      const others = getActiveMembers(state, sect.id).filter((m) => m.id !== char.id);
      if (others.length > 0) {
        char.status = "retired";
        char.role = "태상장로";
        if (sect.leaderId === char.id) {
          syncSectLeaderVacancy(state, sect.id, {
            formerLeaderId: char.id,
            formerLeaderName: fullName(char),
            reason: "은거 선위"
          });
        }
        continue;
      }
    }

    if (char.status === "retired") continue;

    if ((char.realm?.bottleneckTurns || 0) > 0) {
      char.realm.bottleneckTurns = Math.max(0, char.realm.bottleneckTurns - 1);
      if (char.realm.bottleneckTurns === 0) char.realm.bottleneck = false;
    }

    // NPC 자체 폐관수련 진행
    if (char.status === "secluded") {
      if (char.activity) {
        char.activity.turnsLeft -= 1;
        char.realm.exp = Number(clamp((char.realm.exp || 0) + 1.8, 0, 100).toFixed(2));
        if ((char.innerDemon || 0) > 0) {
          char.innerDemon = Math.max(0, char.innerDemon - Math.round(7 * alignRule.demonDecayMult));
        }
        if (char.activity.turnsLeft <= 0) {
          char.status = "active";
          char.activity = null;
          char.realm.seclusionBonus = Math.max(char.realm.seclusionBonus || 0, 0.14);
          char.realm.bottleneckTurns = 0;
          char.realm.bottleneck = false;
        }
      } else {
        char.status = "active";
      }
      continue;
    }

    if ((char.innerDemon || 0) > 0 && Math.random() < 0.40) {
      char.innerDemon = Math.max(0, char.innerDemon - Math.max(1, Math.round(2.5 * alignRule.demonDecayMult)));
    }

    if (char.status === "injured") {
      const apothLv = Number(sect?.facilities?.apothecary) || 0;
      char.stats.hp = Math.min(char.stats.maxHp, char.stats.hp + Math.round(char.stats.maxHp * (0.22 + apothLv * 0.05)));
      if (char.stats.hp >= Math.floor(char.stats.maxHp * 0.7)) {
        char.status = "active";
      }
      continue;
    }

    if (char.status !== "active") continue;

    // NPC 정사마 수련 공식
    const talent = getTalentInfo(char);
    const genius = isCenturyGenius(char);
    const legInfo = sect ? sectLegacyCache.get(sect.id) : null;
    const effInsight = (char.stats.insight || 50) + (legInfo?.maxInsightAdd || 0);
    const trainingLv = Number(sect?.facilities?.trainingGround) || 0;
    const instructorBonus = hasActiveNpcPos(state, sect, "instructor") ? 0.12 : 0;
    const master = char.masterId ? state.characters?.[char.masterId] : null;
    const masterBonus =
      master && master.status !== "dead" && master.sectId === char.sectId
        ? clamp(0.10 + ((master.stats?.insight || 55) / 450), 0.10, 0.28)
        : 0;

    const sectBoost = sect
      ? (1 + trainingLv * 0.11 + (sect.tier || 0) * 0.04) * (1 + instructorBonus + masterBonus)
      : 0.92;
    const alignTrainMult = rank <= 2 ? alignRule.earlyTrainMult : alignRule.lateTrainMult;
    const rankRate = REALM_EXP_RATE_BY_RANK[clamp(rank, 0, REALM_EXP_RATE_BY_RANK.length - 1)];
    const wallMult = effInsight < 60 && rank >= 1 && (talent.id === "ordinary" || talent.id === "average") ? 0.35 : 1.0;
    const conSpeed = con ? con.speedMult : 1.0;
    const hasForbidden = Object.entries(char.learnedArts || {}).some(
      ([aid, info]) => info?.equipped && state.martialArts?.[aid]?.isForbidden
    );
    const forbiddenMult = hasForbidden ? 1.85 : 1.0;
    if (hasForbidden) char.innerDemon = clamp((char.innerDemon || 0) + 2, 0, 100);

    const gain = Number(
      Math.max(
        0.15,
        (effInsight * 0.072 + (char.stats.mind || 50) * 0.025) *
          sectBoost *
          alignTrainMult *
          rankRate *
          talent.speedMult *
          conSpeed *
          wallMult *
          forbiddenMult *
          (0.88 + Math.random() * 0.24)
      ).toFixed(2)
    );
    char.realm.exp = Number(Math.min(100, (char.realm.exp || 0) + gain).toFixed(2));

    for (const [artId, info] of Object.entries(char.learnedArts || {})) {
      if (!info.equipped) continue;
      const art = state.martialArts?.[artId];
      const cap = art?.integrity === "fragmented" ? 75 : art?.integrity === "draft" ? 60 : 100;
      if (info.mastery < cap) {
        const sapaEarly = rank <= 2 && alignRule.key === "사파" ? 1.2 : 1.0;
        const gainArt = Math.max(
          1,
          Math.round(((effInsight * 0.042 + trainingLv * 0.75) * (1 + instructorBonus + masterBonus * 0.5)) * sapaEarly * Math.min(2.0, talent.speedMult))
        );
        info.mastery = Math.min(cap, info.mastery + gainArt);
        if (art?.integrity === "intact" && info.mastery >= 100 && !info.awakened) {
          info.awakened = true;
        }
      }
    }

    if (
      sect &&
      rank >= 1 &&
      ((char.realm.exp >= 100 && (char.realm.seclusionBonus || 0) < 0.08 && rank >= 2) ||
        ((char.innerDemon || 0) >= 40 && rank >= 2)) &&
      Math.random() < 0.24
    ) {
      char.status = "secluded";
      char.activity = { type: "seclusion", turnsLeft: 3, totalTurns: 3 };
      continue;
    }

    const targetRank = rank + 1;
    if (char.realm.exp < 100 || rank >= 7 || (char.realm.bottleneckTurns || 0) > 0) continue;

    const npcHasElixir = Boolean(sect && (sect.resources?.elixirs || 0) > 0);
    const rule = evaluateRealmBreakthroughRules(state, char, targetRank, { useElixir: npcHasElixir });
    if (!rule.allowed) {
      char.realm.exp = 100;
      continue;
    }

    if (!genius) {
      if (targetRank === 3 && effInsight < 65) { char.realm.exp = 78; char.realm.bottleneckTurns = 3; continue; }
      if (targetRank === 4 && effInsight < 72) { char.realm.exp = 78; char.realm.bottleneckTurns = 4; continue; }
      if (targetRank === 5 && (effInsight < 78 || (legInfo?.count || 0) < 1)) { char.realm.exp = 75; char.realm.bottleneckTurns = 5; continue; }
      if (targetRank === 6 && (effInsight < 84 || (legInfo?.count || 0) < 1)) { char.realm.exp = 75; char.realm.bottleneckTurns = 6; continue; }
      if (targetRank === 7 && (effInsight < 88 || (legInfo?.count || 0) < 2)) { char.realm.exp = 75; char.realm.bottleneckTurns = 7; continue; }
    }

    let pillsUsed = 0;
    if (sect && (sect.resources?.pills || 0) > 0 && targetRank >= 2) {
      pillsUsed = Math.min(2, sect.resources.pills);
      sect.resources.pills -= pillsUsed;
    }
    let usedElixir = false;
    if (npcHasElixir && (rule.personalLimitBreak || rule.eraBreakthrough || targetRank >= 4)) {
      sect.resources.elixirs -= 1;
      usedElixir = true;
    }
    const secBonus = Math.max(0, Number(char.realm.seclusionBonus) || 0);
    char.realm.seclusionBonus = 0;

    const insightBonus = (effInsight - 55) * 0.0020;
    const facilityBonus = trainingLv * 0.015;
    const pillBonus = pillsUsed * 0.035 + (usedElixir ? 0.16 : 0);
    const legacyBonus = Math.min(0.08, (legInfo?.maxBreakAdd || 0) + (legInfo?.count || 0) * 0.008);
    const geniusBonus = genius ? (targetRank >= 6 ? 0.06 : 0.14) : talent.id === "genius" ? 0.06 : 0;
    const alignHighAdd = targetRank >= 3 ? alignRule.highRankBreakAdd : 0;
    const alignHighMult = targetRank >= 3 ? alignRule.highRankBreakMult : 1.0;

    const rawRate = clamp(
      (rule.baseRate * 0.78 + insightBonus + facilityBonus + pillBonus + secBonus + legacyBonus + geniusBonus + alignHighAdd) * alignHighMult,
      0.005,
      0.84
    );
    const breakChance = clamp(
      rawRate * rule.tierMultiplier * rule.scarcityMultiplier * rule.naturalCycleMult,
      0.001,
      genius ? 0.86 : 0.72
    );

    if (Math.random() < breakChance) {
      char.realm.rankIndex = targetRank;
      char.realm.exp = 0;
      char.realm.bottleneck = false;
      char.realm.bottleneckTurns = 0;
      if (rule.personalLimitBreak && (char.realm.limitBreakCount || 0) < 3) {
        char.realm.limitBreakCount = (char.realm.limitBreakCount || 0) + 1;
      }
      char.stats.maxHp += 15 + targetRank * 6;
      char.stats.hp = char.stats.maxHp;

      let rejuvenated = false;
      if (targetRank === 5) {
        if ((char.agingDecay || 0) > 0) rejuvenated = true;
        char.agingDecay = 0;
        char.stats.maxHp += 35;
        char.stats.hp = char.stats.maxHp;
        char.innerDemon = Math.max(0, (char.innerDemon || 0) - 20);
      }

      if (targetRank === 7) {
        acclaimSupremeSectOnNaturalRealm(state, char, events);
        continue;
      }

      if (sect) {
        const ms = ensureSectMilestones(sect);
        if (targetRank >= ms.peakRankAchieved || year - ms.peakAchievedYear > 15) {
          ms.peakRankAchieved = Math.max(ms.peakRankAchieved, targetRank);
          ms.peakAchievedYear = year;
        }
        const repBase = BREAKTHROUGH_REP_REWARD[targetRank] || 0;
        sect.resources.reputation += Math.round(repBase * (genius ? 1.45 : 1.0) * alignRule.repGainMult);
        if (genius && targetRank >= 3) {
          ms.geniusFastTrackUntil = Math.max(ms.geniusFastTrackUntil, year + 35);
          if (targetRank >= 5) ms.majorFeats += 1;
        }
      }

      if (targetRank >= 4 && !char.title) {
        tryAwardJianghuTitle(state, char, "realm_peak");
      }

      if (targetRank >= 3 || rule.eraBreakthrough) {
        const rankName = REALM_NAMES[targetRank] || `${targetRank}경`;
        const stageInfo = getRealmQualitativeStage(targetRank);
        const tagText = genius ? "불세출의 천재 " : "";
        const specialNote =
          targetRank === 5 && rejuvenated
            ? " 화경의 반로환동이 일어나 노쇠를 털어내고 전성기를 되찾았다."
            : rule.eraBreakthrough
              ? " 시대의 벽을 깬 역천의 돌파였다."
              : rule.personalLimitBreak
                ? " 타고난 자질의 한계를 뚫은 파경이었다."
                : rule.overSteps > 0
                  ? " 문파 위상의 한계를 뛰어넘은 돌파였다."
                  : "";
        pushEvent(state, events, {
          type: "npc_breakthrough",
          importance: targetRank >= 5 || genius || rule.eraBreakthrough ? 3 : 2,
          refs: { charIds: [char.id], sectIds: sect ? [sect.id] : [] },
          outcome: { rankIndex: targetRank, rankName, stageLabel: stageInfo.label, isGenius: genius, eraBreakthrough: rule.eraBreakthrough, rejuvenated },
          narrative: `${cal} ${year}년 ${SEASONS[state.meta.season]}, ${sect ? sect.name + "의 " : "재야의 "}${tagText}${fullName(char)}이(가) '${rankName}'(${stageInfo.label})의 경지에 도달했다.${specialNote}`
        });
      }
    } else {
      char.realm.exp = 48;
      char.realm.bottleneck = true;
      char.realm.bottleneckTurns = 3 + Math.floor(targetRank / 2);
    }
  }
}

function handleCharacterDeath(state, char, events) {
  const year = state.meta.worldYear;
  const cal = getCal(state);
  char.status = "dead";
  char.activity = null;
  char.timeline.deathYear = year;

  for (const gid of char.gearIds || []) {
    if (state.gears?.[gid]) state.gears[gid].equippedCharId = null;
  }
  char.gearIds = [];

  const name = fullName(char);
  const sect = char.sectId ? state.sects?.[char.sectId] : null;
  const genius = isCenturyGenius(char);

  if (sect?.positions) {
    for (const k of Object.keys(sect.positions)) {
      if (sect.positions[k] === char.id) sect.positions[k] = null;
    }
  }

  if (char.realm.rankIndex >= 2 && sect) {
    const existing = getSectLegacies(state, sect.id);
    const legId = nextId(state, "leg");
    state.legacies[legId] = {
      id: legId,
      sourceCharId: char.id,
      sectId: sect.id,
      createdYear: year,
      type: genius || char.realm.rankIndex === 7 ? "century_legacy" : "mentor_spirit",
      bonus: {
        insightAdd: (genius ? 10 : 4) + char.realm.rankIndex * 2,
        breakthroughRateAdd: Number(((genius ? 0.07 : 0.02) + char.realm.rankIndex * 0.015).toFixed(3)),
        specialtyCategory: getPrimaryArtCategory(state, char)
      },
      summary: genius
        ? `백년에 한 번 난 천재 ${name}(${REALM_NAMES[char.realm.rankIndex]})이(가) 남긴 천고의 무학 유산.`
        : `${name}(${REALM_NAMES[char.realm.rankIndex]})이(가) 생전 남긴 무공 구결과 깨달음.`
    };

    if (existing.length >= 6) {
      const weakest = existing.sort((a, b) => a.bonus.breakthroughRateAdd - b.bonus.breakthroughRateAdd)[0];
      if (weakest && weakest.bonus.breakthroughRateAdd < state.legacies[legId].bonus.breakthroughRateAdd) {
        const inUse = Object.values(state.characters).some((c) => c.mentorLegacyId === weakest.id);
        if (!inUse) delete state.legacies[weakest.id];
      }
    }
  }

  if (char.realm.rankIndex === 7) {
    if (!state.world.ruins) state.world.ruins = {};
    const ruinId = nextId(state, "ruin");
    const regionId = sect?.regionId || Object.keys(state.world.regions || {})[0] || "reg_01";
    state.world.ruins[ruinId] = {
      id: ruinId,
      name: `${name} 대종사 좌화처`,
      regionId,
      originSectName: sect?.name || "재야",
      createdYear: year,
      lostArtIds: Object.keys(char.learnedArts || {}),
      explored: false
    };
  }

  // 장문인 사망 시 공용 후계자 복구 헬퍼 호출 (플레이어 pendingSuccession / NPC 정사마 자동 승계)
  if (sect && sect.leaderId === char.id) {
    const prevRank = char.realm.rankIndex;
    const syncRes = syncSectLeaderVacancy(state, sect.id, {
      formerLeaderId: char.id,
      formerLeaderName: name,
      reason: "타계"
    });
    if (!sect.isPlayer && syncRes.autoHeirId && state.characters?.[syncRes.autoHeirId]) {
      const heir = state.characters[syncRes.autoHeirId];
      const gap = Math.max(0, prevRank - (heir.realm?.rankIndex || 0));
      sect.resources.reputation = Math.max(15, Math.round(sect.resources.reputation * (0.92 - gap * 0.04)));
    }
  }

  if (char.realm.rankIndex >= 3 || genius || (sect && sect.isPlayer)) {
    pushEvent(state, events, {
      type: "character_death",
      importance: 3,
      refs: { charIds: [char.id], sectIds: sect ? [sect.id] : [] },
      outcome: { age: getAge(state, char), rankIndex: char.realm.rankIndex, isGenius: genius },
      narrative: `${cal} ${year}년 ${SEASONS[state.meta.season]}, ${sect ? sect.name + "의 " : ""}${genius ? "불세출의 천재 " : ""}${REALM_NAMES[char.realm.rankIndex]} 고수 ${name}이(가) 향년 ${getAge(state, char)}세로 세상을 떠났다.`
    });
  }
}

// ---------------------------------------------------------
// 2-B. 불세출의 천재 출현 & 시대 연동 재야 무인 유입 (15년+ 문파 생성 복구 핵심)
// ---------------------------------------------------------
function trySpawnCenturyGenius(state, events) {
  const year = state.meta.worldYear;
  const cal = getCal(state);
  if (year < BALANCE_CONFIG.geniusMinYear) return;

  if (typeof state.world.lastGeniusYear !== "number") state.world.lastGeniusYear = -30;
  const yearsSince = year - state.world.lastGeniusYear;
  if (yearsSince < BALANCE_CONFIG.geniusCooldownYears) return;

  const spawnChance = clamp(0.012 + (yearsSince - BALANCE_CONFIG.geniusCooldownYears) * 0.0018, 0.012, 0.085);
  if (Math.random() > spawnChance) return;

  state.world.lastGeniusYear = year;

  const pool = getPool(state);
  const activeNpcSects = getActiveSects(state).filter((s) => !s.isPlayer);
  const weakSects = activeNpcSects.filter((s) => s.tier <= 1);
  const midSects = activeNpcSects.filter((s) => s.tier === 2);

  const roll = Math.random();
  let targetSect = null;
  if (roll >= 0.55 && roll < 0.90 && weakSects.length > 0) targetSect = pick(weakSects);
  else if (roll >= 0.90 && midSects.length > 0) targetSect = pick(midSects);

  const id = nextId(state, "char");
  const origin = targetSect
    ? targetSect.orgType === "세가" ? "가문혈통" : "문파입문"
    : pick(["산중은사", "지방호족", "상단녹림", "이단구도"]);

  const familyName =
    targetSect?.orgType === "세가" && targetSect.lineage?.surname
      ? targetSect.lineage.surname
      : origin === "지방호족"
        ? pick(pool.clanSurnames)
        : pick(pool.commonSurnames);
  const givenName = pick(pool.givenSyllables) + pick(pool.givenSyllables);
  const age = 17 + Math.floor(Math.random() * 4);
  const con = targetSect
    ? rollConstitutionForSect(state, targetSect, { chance: 0.28, affinityRatio: 0.80 })
    : rollConstitution({ chance: 0.25 });

  let absGen = null;
  let joinOrder = null;
  if (targetSect) {
    const leader = targetSect.leaderId ? state.characters?.[targetSect.leaderId] : null;
    absGen = leader && typeof leader.absGen === "number" ? leader.absGen + 1 : 1;
    joinOrder = targetSect.nextJoinOrder || 1;
    targetSect.nextJoinOrder = joinOrder + 1;
  }

  const char = {
    id,
    familyName,
    givenName,
    title: "만고의 기재",
    sectId: targetSect ? targetSect.id : null,
    origin,
    role: targetSect ? "진전제자" : "무소속",
    status: "active",
    crippled: false,
    recruitType: targetSect ? "disciple" : "guest",
    absGen,
    joinOrder,
    loyalty: targetSect ? 88 : 55,
    masterId: targetSect?.leaderId || null,
    activity: null,
    talentGrade: "century_genius",
    talentTier: "century_genius",
    constitution: con,
    fortune: 65 + Math.floor(Math.random() * 35),
    ambition: 74 + Math.floor(Math.random() * 24),
    innerDemon: 0,
    winStreak: 0,
    gearIds: [],
    timeline: { birthYear: year - age, joinYear: targetSect ? year : null, deathYear: null },
    family: { parentIds: [], childrenIds: [] },
    realm: { rankIndex: 2, exp: 15, bottleneck: false, bottleneckTurns: 0, seclusionBonus: 0, limitBreakCount: 0 },
    stats: {
      physique: 84 + Math.floor(Math.random() * 12),
      insight: 92 + Math.floor(Math.random() * 9),
      mind: 84 + Math.floor(Math.random() * 13),
      hp: 130,
      maxHp: 130
    },
    agingDecay: 0,
    feats: { duelsWon: 0, commissionsDone: 0, nemesisKilled: 0 },
    traits: ["불세출의천재", pick(["쾌검선호", "내공중시", "지략가", "유강겸제"])],
    learnedArts: {},
    primaryArtId: null,
    bonds: {},
    enlightenmentLogs: [],
    mentorLegacyId: null
  };

  if (targetSect) {
    const bestArtId = targetSect.ownedArtIds[targetSect.ownedArtIds.length - 1] || targetSect.ownedArtIds[0];
    if (bestArtId) {
      char.learnedArts[bestArtId] = { mastery: 50, equipped: true, awakened: false };
      char.primaryArtId = bestArtId;
    } else {
      const artId = createSignatureArt(state, char, targetSect.id);
      targetSect.ownedArtIds.push(artId);
    }
    const ms = ensureSectMilestones(targetSect);
    ms.geniusFastTrackUntil = Math.max(ms.geniusFastTrackUntil, year + 35);
    targetSect.resources.reputation += 35;
  } else {
    createSignatureArt(state, char, null);
  }

  state.characters[id] = char;

  const locationText = targetSect
    ? `${TIER_NAMES[targetSect.tier] || "소문파"} '${targetSect.name}'에서`
    : `재야(${origin})에서`;

  pushEvent(state, events, {
    type: "century_genius_born",
    importance: 3,
    refs: { charIds: [id], sectIds: targetSect ? [targetSect.id] : [] },
    outcome: { sectId: targetSect?.id || null, insight: char.stats.insight, origin },
    narrative: `${cal} ${year}년 봄, 백년에 한 번 나올까 말까 한 불세출의 천재 ${fullName(char)}(${age}세, 일류)이(가) ${locationText} 세상에 모습을 드러냈다.`
  });
}

function processWandererInflow(state) {
  const activeSects = getActiveSects(state);
  const unaffiliated = Object.values(state.characters || {}).filter(
    (c) => c.status === "active" && c.sectId === null && !c.crippled && c.origin !== "살수문"
  );

  if (unaffiliated.length >= BALANCE_CONFIG.targetWandererPool) return;

  const pool = getPool(state);
  const counts = { 문파: 0, 세가: 0, 방파: 0, 교단: 0 };
  for (const s of activeSects) if (s.orgType in counts) counts[s.orgType] += 1;
  for (const u of unaffiliated) {
    const mapped = ORIGIN_TO_ORG[u.origin]?.orgType;
    if (mapped && mapped in counts) counts[mapped] += 1;
  }

  const quota = BALANCE_CONFIG.targetOrgQuota;
  const originWeights = [
    { origin: "산중은사", weight: Math.max(1, (quota.문파 - counts.문파) * 3 + 2.5) },
    { origin: "지방호족", weight: Math.max(1, (quota.세가 - counts.세가) * 3 + 1.8) },
    { origin: "상단녹림", weight: Math.max(1, (quota.방파 - counts.방파) * 3 + 1.5) },
    { origin: "이단구도", weight: Math.max(0.6, (quota.교단 - counts.교단) * 2.2 + 0.8) }
  ];

  const spawnCount = unaffiliated.length <= 7 ? 3 : unaffiliated.length <= 10 ? 2 : 1;
  const year = state.meta.worldYear;
  const yearCap = getYearRealmCap(year);
  const usedClanSurnames = new Set(
    activeSects.filter((s) => s.orgType === "세가" && s.lineage?.surname).map((s) => s.lineage.surname)
  );

  for (let i = 0; i < spawnCount; i++) {
    const chosenOrigin = weightedPick(originWeights);
    const id = nextId(state, "char");

    let familyName;
    if (chosenOrigin === "지방호족") {
      const freshSurnames = pool.clanSurnames.filter((s) => !usedClanSurnames.has(s));
      familyName = pick(freshSurnames.length > 0 ? freshSurnames : pool.clanSurnames);
      usedClanSurnames.add(familyName);
    } else {
      familyName = pick(pool.commonSurnames);
    }

    const givenName = pick(pool.givenSyllables) + pick(pool.givenSyllables);
    const talentGrade = rollTalentGrade({ allowCentury: false, bonusShift: year >= 15 ? 0.15 : 0 });
    const con = rollConstitution({ chance: 0.06 });
    const isHigh = talentGrade === "prodigy" || talentGrade === "genius";

    // 시대 연동 재야 실력자 유입: 10년 이후 절반 이상이 이류~일류(후반엔 절정) 개파 후보로 등장
    let baseRank = 0;
    let age = 18 + Math.floor(Math.random() * 10);
    let ambition = 56 + Math.floor(Math.random() * 38);
    if (year >= 10) {
      const r = Math.random();
      if (year >= 110 && yearCap >= 3 && r < 0.16) {
        baseRank = 3;
        age = 29 + Math.floor(Math.random() * 12);
        ambition = 72 + Math.floor(Math.random() * 25);
      } else if (r < 0.44) {
        baseRank = Math.min(yearCap, 2);
        age = 24 + Math.floor(Math.random() * 11);
        ambition = 68 + Math.floor(Math.random() * 28);
      } else if (r < 0.78) {
        baseRank = 1;
        age = 21 + Math.floor(Math.random() * 9);
      }
    } else {
      baseRank = isHigh ? 2 : Math.random() < 0.55 ? 1 : 0;
      if (baseRank >= 2) age = 24 + Math.floor(Math.random() * 9);
    }

    const statBonus = talentGrade === "genius" ? 16 : talentGrade === "prodigy" ? 10 : talentGrade === "gifted" ? 5 : 0;
    const maxHp = 100 + baseRank * 16;
    const char = {
      id,
      familyName,
      givenName,
      title: null,
      sectId: null,
      origin: chosenOrigin,
      role: "무소속",
      status: "active",
      crippled: false,
      recruitType: "guest",
      absGen: null,
      joinOrder: null,
      loyalty: 55,
      masterId: null,
      activity: null,
      talentGrade,
      talentTier: isHigh ? "prodigy" : "normal",
      constitution: con,
      fortune: 20 + Math.floor(Math.random() * 75),
      ambition: clamp(ambition, 40, 98),
      innerDemon: chosenOrigin === "이단구도" ? 12 : 0,
      winStreak: 0,
      gearIds: [],
      timeline: { birthYear: year - age, joinYear: null, deathYear: null },
      family: { parentIds: [], childrenIds: [] },
      realm: {
        rankIndex: baseRank,
        exp: baseRank === 1 ? 35 + Math.floor(Math.random() * 45) : 10 + Math.floor(Math.random() * 25),
        bottleneck: false,
        bottleneckTurns: 0,
        seclusionBonus: 0,
        limitBreakCount: 0
      },
      stats: {
        physique: 48 + statBonus + baseRank * 4 + Math.floor(Math.random() * 22),
        insight: 50 + statBonus + baseRank * 3 + Math.floor(Math.random() * 22),
        mind: 48 + statBonus + baseRank * 3 + Math.floor(Math.random() * 22),
        hp: maxHp,
        maxHp
      },
      agingDecay: 0,
      feats: { duelsWon: 0, commissionsDone: 0, nemesisKilled: 0 },
      traits: isHigh
        ? [getTalentInfo({ talentGrade }).name, pick(["쾌검선호", "내공중시", "지략가"])]
        : [pick(["의협심", "실리주의", "고고함", "호탕함"])],
      learnedArts: {},
      primaryArtId: null,
      bonds: {},
      enlightenmentLogs: [],
      mentorLegacyId: null
    };

    if (baseRank >= 1) {
      createSignatureArt(state, char, null);
    }
    state.characters[id] = char;
  }
}

function weightedPick(items) {
  const total = items.reduce((sum, it) => sum + it.weight, 0);
  let r = Math.random() * total;
  for (const it of items) {
    r -= it.weight;
    if (r <= 0) return it.origin;
  }
  return items[0].origin;
}

// ---------------------------------------------------------
// 3. 무소속 고수의 개파 · 창가 (15년 이후 지속 생성 · 활성 14곳 미만 이류 신흥 개파 허용)
// ---------------------------------------------------------
function processFoundings(state, events) {
  const activeSects = getActiveSects(state);
  if (activeSects.length >= BALANCE_CONFIG.maxActiveSects) return;

  const year = state.meta.worldYear;
  const cal = getCal(state);
  const regions = Object.entries(state.world.regions || {});
  if (regions.length === 0) return;

  const emptyRegions = regions.filter(([, reg]) => reg.controllerSectId === null);
  const sectCountByRegion = {};
  for (const s of activeSects) sectCountByRegion[s.regionId] = (sectCountByRegion[s.regionId] || 0) + 1;

  const candidateRegions =
    emptyRegions.length > 0
      ? emptyRegions
      : regions.slice().sort((a, b) => (sectCountByRegion[a[0]] || 0) - (sectCountByRegion[b[0]] || 0)).slice(0, 5);

  const unaffiliated = Object.values(state.characters || {}).filter(
    (c) => c.status === "active" && c.sectId === null && !c.crippled && c.origin !== "살수문"
  );
  const usedClanSurnames = new Set(
    activeSects.filter((s) => s.orgType === "세가" && s.lineage?.surname).map((s) => s.lineage.surname)
  );
  const usedSectNames = new Set(Object.values(state.sects || {}).map((s) => s.name));

  const maxNewThisTurn = activeSects.length < 10 ? 2 : 1;
  let foundedCount = 0;

  for (const char of unaffiliated) {
    if (foundedCount >= maxNewThisTurn) break;
    if (activeSects.length + foundedCount >= BALANCE_CONFIG.maxActiveSects) break;

    const age = getAge(state, char);
    const genius = isCenturyGenius(char);
    const hasArt = Object.keys(char.learnedArts || {}).length > 0;
    const profile = ORIGIN_TO_ORG[char.origin] || ORIGIN_TO_ORG["산중은사"];

    if (genius && age < 24) continue;
    if (age < 20) continue;

    // 활성 문파가 14곳 미만이면 이류(경험치 50%+ 또는 무공 보유) + 야망 62+ 신흥 개파도 허용
    const allowFledgling = activeSects.length + foundedCount < 14;
    const rankOk =
      char.realm.rankIndex >= 2 ||
      (allowFledgling && char.realm.rankIndex >= 1 && (hasArt || (char.realm.exp || 0) >= 50));
    const minAmbition = allowFledgling ? 62 : 68;
    if (!rankOk || char.ambition < minAmbition) continue;
    if (!hasArt && char.stats.insight < 58) continue;

    let effectiveProfile = profile;
    if (profile.orgType === "세가" && usedClanSurnames.has(char.familyName)) {
      effectiveProfile = ORIGIN_TO_ORG["산중은사"];
    }

    const earlyBoost = year <= 8 && activeSects.length < 6 ? 0.22 : 0;
    const scarcityBoost = activeSects.length < 14 ? 0.14 : activeSects.length < 19 ? 0.06 : 0;
    const chance = clamp(
      (genius ? 0.30 : 0.14) +
        earlyBoost +
        scarcityBoost +
        (char.ambition - minAmbition) * 0.005 +
        Math.max(0, char.realm.rankIndex - 1) * 0.06,
      0.10,
      0.72
    );
    if (Math.random() > chance) continue;

    const [regionId, region] = pick(candidateRegions);
    const sectId = nextId(state, "sect");

    const artIds = Object.keys(char.learnedArts || {});
    if (artIds.length === 0) {
      const artId = createSignatureArt(state, char, sectId);
      artIds.push(artId);
    } else {
      for (const aId of artIds) {
        if (state.martialArts[aId] && !state.martialArts[aId].originSectId) {
          state.martialArts[aId].originSectId = sectId;
        }
      }
    }

    if (artIds.length < 2) {
      const hasInner = artIds.some((id) => getArtSlotRole(state.martialArts?.[id]?.category) === "inner");
      const subCat = hasInner ? pick(["보법", "경공"]) : "내가심법";
      const subArtId = createSignatureArt(state, char, sectId, { forcedCategory: subCat, forcedRank: 0 });
      artIds.push(subArtId);
    }

    const sectName = buildUniqueSectName(state, char, effectiveProfile, region.name, usedSectNames);
    usedSectNames.add(sectName);
    if (effectiveProfile.orgType === "세가") usedClanSurnames.add(char.familyName);

    state.sects[sectId] = {
      id: sectId,
      name: sectName,
      orgType: effectiveProfile.orgType,
      alignment: effectiveProfile.alignment,
      tier: 0,
      status: "active",
      isPlayer: false,
      regionId,
      foundedYear: year,
      extinctYear: null,
      policy: "balanced",
      suzerainId: null,
      vassalIds: [],
      pacts: {},
      relicIds: [],
      ownedGearIds: [],
      positions: { enforcer: null, instructor: null, librarian: null, steward: null },
      seclusionLock: null,
      publicEnemy: false,
      courtFavor: effectiveProfile.alignment === "정파" ? 10 : effectiveProfile.alignment === "마교" ? -25 : 0,
      nextJoinOrder: 2,
      commissionsDoneThisTurn: 0,
      schismDoctrine: null,
      lastApprenticeYear: 0,
      lastJointTrainingYear: 0,
      lastExchangeYear: 0,
      lineage: {
        founderId: char.id,
        parentSectId: null,
        surname: effectiveProfile.orgType === "세가" ? char.familyName : null,
        generationCount: 1
      },
      milestones: {
        peakRankAchieved: char.realm.rankIndex,
        peakAchievedYear: year,
        majorFeats: 0,
        geniusFastTrackUntil: genius ? year + 40 : 0,
        lowActivityYears: 0
      },
      historyScore: 0,
      leaderId: char.id,
      aiProfile: effectiveProfile.aiProfile,
      resources: { silver: 260, pills: 0, elixirs: 0, herbs: 2, intel: 0, reputation: genius ? 80 : 30 },
      facilities: { trainingGround: 1, library: 1, apothecary: 0, escortAgency: 0 },
      ownedArtIds: [...artIds],
      relations: {}
    };

    char.sectId = sectId;
    char.role = ROLE_BY_ORG[effectiveProfile.orgType];
    char.recruitType = "founder";
    char.absGen = 0;
    char.joinOrder = 1;
    char.loyalty = 100;
    char.timeline.joinYear = year;

    if (!region.controllerSectId) region.controllerSectId = sectId;
    region.wilderness = Math.max(0, region.wilderness - 18);

    spawnDisciplesForSect(state, state.sects[sectId], 3);
    state.sects[sectId].historyScore = calculateSectHistoryBreakdown(state, state.sects[sectId]).total;

    pushEvent(state, events, {
      type: "sect_founded",
      importance: 3,
      refs: { sectIds: [sectId], charIds: [char.id], artIds },
      outcome: { orgType: effectiveProfile.orgType, regionId, sectName, foundedByGenius: genius },
      narrative: `${cal} ${year}년 ${SEASONS[state.meta.season]}, ${region.name}에서 ${genius ? "불세출의 천재 " : ""}${fullName(char)}이(가) '${sectName}'(${getOrgLabel(state, effectiveProfile.orgType)})을(를) 개창했다.`
    });

    foundedCount += 1;
  }
}

// ---------------------------------------------------------
// 4. 세력 성장 · NPC 전력 강화 · 개파 지망생 보호 스카우트 · 위상 심사
// ---------------------------------------------------------
const NPC_ESCORT_INCOME = [0, 70, 165, 290, 460, 680];

function autoAssignNpcPositions(state, sect, activeMembers) {
  if ((sect.tier || 0) < 2) return;
  sect.positions = sect.positions || { enforcer: null, instructor: null, librarian: null, steward: null };

  const candidates = activeMembers
    .filter((m) => m.id !== sect.leaderId && !m.crippled)
    .sort((a, b) => b.realm.rankIndex - a.realm.rankIndex || b.stats.insight - a.stats.insight);

  const used = new Set();
  for (const k of ["enforcer", "instructor", "librarian", "steward"]) {
    const cur = sect.positions[k];
    if (cur && candidates.some((c) => c.id === cur)) {
      used.add(cur);
    } else {
      sect.positions[k] = null;
    }
  }

  for (const k of ["enforcer", "instructor", "librarian", "steward"]) {
    if (sect.positions[k]) continue;
    const pickCand = candidates.find((c) => !used.has(c.id));
    if (pickCand) {
      sect.positions[k] = pickCand.id;
      used.add(pickCand.id);
    }
  }
}

function optimizeNpcSectArtsAndGears(state, sect, activeMembers) {
  if (!sect || activeMembers.length === 0) return;

  const usableArts = (sect.ownedArtIds || [])
    .map((id) => state.martialArts?.[id])
    .filter((a) => a && a.integrity !== "lost" && a.integrity !== "draft")
    .sort((a, b) => (b.rankIndex || 0) - (a.rankIndex || 0) || (b.combat?.powerCoef || 1) - (a.combat?.powerCoef || 1));

  if (usableArts.length > 0) {
    const bestAttack = usableArts.find((a) => {
      const r = getArtSlotRole(a.category);
      return r === "attack" || r === "trick";
    });
    const bestInner = usableArts.find((a) => getArtSlotRole(a.category) === "inner");
    const bestMove = usableArts.find((a) => getArtSlotRole(a.category) === "movement");

    const targetList = [bestAttack, bestInner, bestMove].filter(Boolean);
    for (const a of usableArts) {
      if (targetList.length >= 3) break;
      if (!targetList.some((x) => x.id === a.id)) targetList.push(a);
    }

    for (const m of activeMembers) {
      m.learnedArts = m.learnedArts || {};
      const desiredIds = new Set(targetList.map((a) => a.id));

      for (const art of targetList) {
        if (!m.learnedArts[art.id]) {
          const initMastery = Math.min(40, 14 + (m.realm?.rankIndex || 0) * 6);
          m.learnedArts[art.id] = { mastery: initMastery, equipped: true, awakened: false };
        }
      }

      for (const info of Object.values(m.learnedArts)) {
        info.equipped = false;
      }
      let eqCount = 0;
      for (const art of targetList) {
        if (eqCount >= 3) break;
        if (m.learnedArts[art.id]) {
          m.learnedArts[art.id].equipped = true;
          eqCount += 1;
        }
      }

      const primaryCand = targetList.find((a) => {
        const r = getArtSlotRole(a.category);
        return (r === "attack" || r === "trick") && desiredIds.has(a.id);
      }) || targetList[0];
      if (primaryCand && m.learnedArts[primaryCand.id]?.equipped) {
        m.primaryArtId = primaryCand.id;
      }
    }
  }

  const ownedGears = (sect.ownedGearIds || [])
    .map((gid) => state.gears?.[gid])
    .filter((g) => g && g.ownerSectId === sect.id && !g.equippedCharId);
  if (ownedGears.length === 0) return;

  const rankedMembers = activeMembers
    .slice()
    .sort((a, b) => (b.realm?.rankIndex || 0) - (a.realm?.rankIndex || 0) || (b.stats?.insight || 50) - (a.stats?.insight || 50));

  for (const gear of ownedGears) {
    const holder = rankedMembers.find((m) => {
      const existingTypes = (m.gearIds || []).map((id) => state.gears?.[id]?.gearType).filter(Boolean);
      return !existingTypes.includes(gear.gearType);
    });
    if (holder) {
      holder.gearIds = holder.gearIds || [];
      holder.gearIds.push(gear.id);
      gear.equippedCharId = holder.id;
    }
  }
}

// NPC 문파의 체질 궁합 우선 재야 무인 스카우트 (개파 지망생 ambition 78+ 보호)
function tryNpcRecruitWanderer(state, sect, livingCount, events) {
  const maxCap = 5 + (sect.tier || 0) * 2;
  if (livingCount >= maxCap || (sect.resources?.silver || 0) < 220) return false;

  const protectFounders = getActiveSects(state).length < 18;
  const wanderers = Object.values(state.characters || {}).filter(
    (c) =>
      c.status === "active" &&
      c.sectId === null &&
      !c.crippled &&
      c.origin !== "살수문" &&
      !(protectFounders && (c.ambition || 50) >= 78)
  );
  if (wanderers.length === 0) return false;

  const scored = wanderers
    .map((w) => {
      const fit = scoreConstitutionSectFit(state, w, sect);
      const rankScore = (w.realm?.rankIndex || 0) * 18;
      const geniusScore = isCenturyGenius(w) ? 45 : 0;
      return { char: w, fit, total: fit.score * 1.4 + rankScore + geniusScore };
    })
    .sort((a, b) => b.total - a.total);

  const best = scored[0];
  if (!best) return false;

  const chance = best.fit.matched ? 0.34 : 0.10;
  if (Math.random() > chance) return false;

  const target = best.char;
  const cost = 100 + (target.realm?.rankIndex || 0) * 50;
  if (sect.resources.silver < cost) return false;

  sect.resources.silver -= cost;
  target.sectId = sect.id;
  target.timeline.joinYear = state.meta.worldYear;
  target.recruitType = best.fit.matched ? "disciple" : "guest";
  target.role = best.fit.matched ? "진전제자" : (target.realm?.rankIndex || 0) >= 2 ? "객경장로" : "객경";
  target.loyalty = best.fit.matched ? 85 : 68;

  const leader = sect.leaderId ? state.characters?.[sect.leaderId] : null;
  if (best.fit.matched) {
    target.absGen = leader && typeof leader.absGen === "number" ? leader.absGen + 1 : 1;
    target.masterId = leader?.id || null;
  }
  const joinOrder = sect.nextJoinOrder || 1;
  sect.nextJoinOrder = joinOrder + 1;
  target.joinOrder = joinOrder;

  for (const artId of Object.keys(target.learnedArts || {})) {
    if (state.martialArts?.[artId] && !sect.ownedArtIds.includes(artId)) {
      sect.ownedArtIds.push(artId);
    }
  }

  if (best.fit.matched || isCenturyGenius(target) || (target.realm?.rankIndex || 0) >= 2) {
    const con = getConstitutionInfo(target);
    const conNote = con ? ` (${con.displayName} · 문파 ${best.fit.label})` : "";
    pushEvent(state, events, {
      type: "npc_recruit_success",
      importance: con || isCenturyGenius(target) ? 2 : 1,
      refs: { sectIds: [sect.id], charIds: [target.id] },
      outcome: { matched: best.fit.matched },
      narrative: `${getCal(state)} ${state.meta.worldYear}년 ${SEASONS[state.meta.season]}, ${sect.name}이(가) 재야의 ${REALM_NAMES[target.realm.rankIndex]} 무인 ${fullName(target)}을(를) 문하로 영입했다.${conNote}`
    });
  }

  return true;
}

function tryNpcSectDialogueEnlightenment(state, sect, members) {
  if (members.length < 2 || Math.random() > 0.16) return;
  const seeker = members
    .filter((m) => (m.realm?.bottleneckTurns || 0) > 0 || (m.realm?.exp || 0) >= 75)
    .sort((a, b) => (b.realm?.bottleneckTurns || 0) - (a.realm?.bottleneckTurns || 0))[0];
  if (!seeker) return;

  if ((seeker.realm.bottleneckTurns || 0) > 0) {
    seeker.realm.bottleneckTurns = Math.max(0, seeker.realm.bottleneckTurns - 2);
    if (seeker.realm.bottleneckTurns === 0) seeker.realm.bottleneck = false;
  }
  seeker.realm.exp = Number(clamp((seeker.realm.exp || 0) + 2.2, 0, 100).toFixed(2));
  seeker.realm.seclusionBonus = Number(clamp((seeker.realm.seclusionBonus || 0) + 0.06, 0, 0.24).toFixed(3));
}

function processSectLifecycle(state, events) {
  const year = state.meta.worldYear;
  const cal = getCal(state);
  const ord = getOrderTemplates(state);

  for (const sect of Object.values(state.sects || {})) {
    if (sect.status !== "active") continue;

    const ms = ensureSectMilestones(sect);
    const living = getLivingMembers(state, sect.id);
    const members = living.filter((m) => m.status === "active" && !m.crippled);

    if (living.length === 0) {
      extinguishSect(state, sect, "후계 단절", events);
      continue;
    }

    // 모든 활성 문파 장문인 공석 자동 검증·복구
    syncSectLeaderVacancy(state, sect.id);

    const alignRule = getAlignmentRule(sect);
    const isSupreme = Boolean(state.world?.supremeSect?.active && state.world.supremeSect.sectId === sect.id);
    const breakdownPreview = calculateSectHistoryBreakdown(state, sect);
    const topRank = breakdownPreview.topRank;
    const hasActiveGenius = breakdownPreview.hasActiveGenius;

    if (topRank >= ms.peakRankAchieved) {
      ms.peakRankAchieved = topRank;
      ms.peakAchievedYear = year;
    }
    if (hasActiveGenius) {
      ms.geniusFastTrackUntil = Math.max(ms.geniusFastTrackUntil, year + 20);
    }

    if (!sect.isPlayer) {
      const escortLv = clamp(Number(sect.facilities?.escortAgency) || 0, 0, 5);
      const escortInc = Math.round((NPC_ESCORT_INCOME[escortLv] || 0) * alignRule.escortIncomeMult);
      let income = 52 + sect.tier * 46 + escortInc - living.length * 8;
      if (sect.suzerainId && state.sects?.[sect.suzerainId]?.status === "active") {
        const tribute = Math.max(10, Math.round(Math.max(0, income) * 0.15));
        income -= tribute;
        state.sects[sect.suzerainId].resources.silver += tribute;
      }
      sect.resources.silver += income;

      const targetFacLv = Math.min(5, Math.max(1, sect.tier + 1));
      if (sect.resources.silver > 340 && Math.random() < 0.18) {
        const facKeys = ["trainingGround", "library", "escortAgency", "apothecary"];
        const lowestKey = facKeys
          .filter((k) => (sect.facilities[k] || 0) < targetFacLv)
          .sort((a, b) => (sect.facilities[a] || 0) - (sect.facilities[b] || 0))[0];
        if (lowestKey) {
          sect.facilities[lowestKey] = (sect.facilities[lowestKey] || 0) + 1;
          sect.resources.silver -= 220;
        }
      }

      if (
        sect.tier >= 2 &&
        (sect.facilities?.apothecary || 0) >= 2 &&
        (sect.resources.pills || 0) < 4 &&
        sect.resources.silver > 620 &&
        Math.random() < 0.15
      ) {
        sect.resources.silver -= 380;
        sect.resources.pills = (sect.resources.pills || 0) + 1;
      }

      if (state.meta.season === 1 && (sect.resources.reputation || 0) > 80) {
        const decay = Math.max(2, Math.round((sect.resources.reputation - 80) * 0.04));
        sect.resources.reputation = Math.max(80, sect.resources.reputation - decay);
      }

      const activeDeedRep = Math.floor((members.length * 0.55 + topRank * 1.2 + (sect.tier || 0) * 0.9) * alignRule.repGainMult);
      if (Math.random() < 0.58) {
        sect.resources.reputation += Math.max(1, activeDeedRep);
      }

      optimizeNpcSectArtsAndGears(state, sect, members);
      tryNpcSectDialogueEnlightenment(state, sect, members);

      if (state.meta.season === 1) {
        autoAssignNpcPositions(state, sect, members);
      }

      const maxCap = 5 + sect.tier * 2;
      if (living.length < maxCap && sect.resources.silver > 160) {
        const scouted = state.meta.season === 2 && tryNpcRecruitWanderer(state, sect, living.length, events);
        if (!scouted && Math.random() < 0.26) {
          spawnDisciplesForSect(state, sect, 1);
        }
      }

      if (
        state.meta.season === 1 &&
        sect.tier >= 3 &&
        (sect.relicIds?.length || 0) === 0 &&
        sect.resources.silver > 1500 &&
        Math.random() < 0.08
      ) {
        createNpcRelic(state, sect, events);
      }

      if (sect.resources.silver < -240 && living.length <= 2 && !isSupreme && Math.random() < 0.20) {
        extinguishSect(state, sect, "재정 파탄과 세력 쇠퇴", events);
        continue;
      }
    }

    const finalBreakdown = calculateSectHistoryBreakdown(state, sect);
    sect.historyScore = finalBreakdown.total;

    if (state.meta.season === 1) {
      const prevTier = sect.tier;
      const evaluatedTier = evaluateSectTier(state, sect, {
        longevity: finalBreakdown.longevity,
        memberCount: members.length,
        topRank: finalBreakdown.topRank,
        hasEvolvedArt: finalBreakdown.hasEvolvedArt,
        hasActiveGenius: finalBreakdown.hasActiveGenius
      });

      if (evaluatedTier > prevTier) {
        sect.tier = finalBreakdown.hasActiveGenius ? Math.min(4, prevTier + 2, evaluatedTier) : prevTier + 1;
        ms.lowActivityYears = 0;

        if (sect.tier >= 2) {
          const fastNote = finalBreakdown.hasActiveGenius ? " 불세출의 천재가 이끈 경이로운 도약이었다." : "";
          pushEvent(state, events, {
            type: "sect_tier_up",
            importance: sect.tier >= 3 ? 3 : 2,
            refs: { sectIds: [sect.id] },
            outcome: { prevTier, newTier: sect.tier, tierName: TIER_NAMES[sect.tier], fastTracked: finalBreakdown.hasActiveGenius },
            narrative: `${cal} ${year}년 봄, ${sect.name}의 위상이 '${TIER_NAMES[sect.tier]}'(으)로 격상되었다.${fastNote}`
          });
        }
      } else if (evaluatedTier < prevTier && prevTier >= 2 && !isSupreme) {
        const req = SECT_TIER_REQUIREMENTS[prevTier];
        const clearlyDeclined =
          finalBreakdown.topRank < req.reqRank - 1 &&
          sect.historyScore < req.score * 0.78 &&
          !finalBreakdown.hasActiveGenius;
        if (clearlyDeclined) {
          ms.lowActivityYears += 1;
          if (ms.lowActivityYears >= 12) {
            sect.tier = prevTier - 1;
            ms.lowActivityYears = 0;
            pushEvent(state, events, {
              type: "sect_tier_down",
              importance: 2,
              refs: { sectIds: [sect.id] },
              outcome: { prevTier, newTier: sect.tier, tierName: TIER_NAMES[sect.tier] },
              narrative: `${cal} ${year}년 봄, 후계 고수가 끊긴 ${sect.name}의 위세가 꺾여 '${TIER_NAMES[sect.tier]}'(으)로 위상이 내려앉았다.`
            });
          }
        } else {
          ms.lowActivityYears = 0;
        }
      } else {
        ms.lowActivityYears = 0;
      }
    }

    const clanSuffix = ord.clanElevationSuffix || "벌족";
    if (
      sect.orgType === "세가" &&
      sect.tier >= 2 &&
      (sect.lineage.generationCount >= 2 || finalBreakdown.longevity >= 20) &&
      sect.lineage.surname &&
      !sect.name.endsWith(clanSuffix)
    ) {
      const oldName = sect.name;
      sect.name = `${sect.lineage.surname}${clanSuffix}`;
      pushEvent(state, events, {
        type: "clan_elevated",
        importance: 3,
        refs: { sectIds: [sect.id] },
        outcome: { oldName, newName: sect.name },
        narrative: `${cal} ${year}년, 대를 이어 위세를 떨친 ${oldName}이(가) 천하인들에게 '${sect.name}'로 불리기 시작했다.`
      });
    }

    if (!sect.isPlayer && (sect.orgType === "문파" || sect.orgType === "교단" || sect.orgType === "방파")) {
      tryTriggerSchism(state, sect, members, events);
    }
  }
}

// ---------------------------------------------------------
// 4-B. 분파 원류 계승·노선 분화 무공 & 전 NPC 문파 상시 자율 창안/개량
// ---------------------------------------------------------
function buildSchismDoctrine(rebel, parentArt, branchAlignment) {
  const traits = rebel.traits || [];
  const origStyle = parentArt?.styleTag || "강";

  if (traits.includes("쾌검선호") || traits.includes("자유분방")) {
    return {
      style: origStyle === "쾌" ? "변" : "쾌",
      element: parentArt?.element || "무",
      shiftToInner: false,
      summary: "원류 무공의 무거움을 덜어내고 극한의 속도와 변화로 재해석하는 쾌·변 노선",
      evolvedFromParent: false
    };
  }
  if (traits.includes("내공중시") || traits.includes("은둔성향")) {
    return {
      style: "유",
      element: parentArt?.element || "무",
      shiftToInner: true,
      summary: "겉초식보다 원류에 담긴 기운의 근본을 내공 심법으로 승화시키는 내공 노선",
      evolvedFromParent: false
    };
  }
  if (branchAlignment === "사파" || branchAlignment === "마교" || traits.includes("냉혹함")) {
    return {
      style: "패",
      element: Math.random() < 0.5 ? "음" : "독",
      shiftToInner: false,
      summary: "원류의 정공 틀을 깨고 극한의 살초와 패도로 밀어붙이는 패도 노선",
      evolvedFromParent: false
    };
  }
  const altStyles = STYLE_TAGS.filter((t) => t !== origStyle);
  const chosenStyle = pick(altStyles);
  return {
    style: chosenStyle,
    element: parentArt?.element || "무",
    shiftToInner: false,
    summary: `원류 무공의 뿌리를 계승하되 '${STYLE_LABELS[chosenStyle] || chosenStyle}'의 묘리로 발전시킨 독자 노선`,
    evolvedFromParent: false
  };
}

function processAutonomousNpcArts(state, events) {
  const year = state.meta.worldYear;
  const cal = getCal(state);
  const seasonText = SEASONS[state.meta.season] || "";
  const pool = getPool(state);

  const npcSects = getActiveSects(state).filter((s) => !s.isPlayer);
  if (npcSects.length === 0) return;

  const usedNames = new Set(Object.values(state.martialArts || {}).map((a) => a.name));
  let createdThisTurn = 0;

  for (const sect of npcSects) {
    if (createdThisTurn >= 2) break;
    if (!sect.lineage?.parentSectId || !sect.schismDoctrine || sect.schismDoctrine.evolvedFromParent) continue;
    if (year - (sect.foundedYear || 1) < 5) continue;

    const leader = sect.leaderId ? state.characters?.[sect.leaderId] : getActiveMembers(state, sect.id)[0];
    if (!leader || leader.status !== "active" || (leader.realm?.rankIndex || 0) < 2) continue;

    const parentArtId = sect.ownedArtIds[0];
    const parentArt = parentArtId ? state.martialArts?.[parentArtId] : null;
    if (!parentArt) continue;
    if (Math.random() > 0.28) continue;

    const doc = sect.schismDoctrine;
    const category = doc.shiftToInner ? "내가심법" : parentArt.category;
    const preset = getCategoryPreset(category);
    const libLv = Number(sect.facilities?.library) || 1;
    const rankEval = evaluateArtEvolutionUpgrade(state, parentArt, leader, libLv);
    const rankedUp = rankEval.canRankUp && Math.random() < rankEval.rankUpChance * 0.7;
    const finalRank = rankedUp ? rankEval.targetRankIfRankUp : parentArt.rankIndex;

    const artName = generateSchismArtName({
      parentArt,
      doctrine: doc,
      category,
      rankIndex: finalRank,
      pool,
      usedNames
    });
    usedNames.add(artName);

    const artId = nextId(state, "art");
    const rootKeywords = (parentArt.evolution?.keywords || []).slice(0, 2);
    const newArt = {
      id: artId,
      name: artName,
      category,
      styleTag: doc.style || preset.defaultStyle,
      element: doc.element || parentArt.element || "무",
      rankIndex: finalRank,
      integrity: "intact",
      isForbidden: Boolean(parentArt.isForbidden),
      forbiddenType: parentArt.forbiddenType || null,
      discoveredByWorld: false,
      originSectId: sect.id,
      creatorId: leader.id,
      createdYear: year,
      evolution: {
        parentArtId: parentArt.id,
        generation: (parentArt.evolution?.generation || 1) + 1,
        keywords: Array.from(new Set([...rootKeywords, doc.style || preset.defaultStyle, category])).slice(0, 4),
        schismDoctrine: doc.summary
      },
      combat: {
        powerCoef: Number(clamp((parentArt.combat?.powerCoef || 1.1) + (rankedUp ? 0.13 : 0.08), 1.05, 2.45).toFixed(2)),
        qiCost: (parentArt.combat?.qiCost || 10) + 2,
        counterTags: [...preset.counterTags],
        weakTags: [...preset.weakTags]
      },
      lore: {
        summary: `${sect.name}의 ${fullName(leader)}이(가) 원류 '${parentArt.name}'의 뿌리를 계승하되 ${doc.summary}(으)로 재해석해 창안한 분파 진전 ${category}.`,
        moves: generateArtMoves({
          artName,
          category,
          styleTag: doc.style || preset.defaultStyle,
          element: doc.element || parentArt.element || "무",
          count: 3
        })
      },
      enlightenmentNotes: [
        {
          year,
          charId: leader.id,
          charName: fullName(leader),
          kind: "schism_art",
          text: `원류 '${parentArt.name}'의 특성을 품고 분파 독자 노선(${doc.summary})으로 가지를 뻗어 '${artName}'을(를) 완성했다.`
        }
      ]
    };

    state.martialArts[artId] = newArt;
    sect.ownedArtIds.push(artId);
    leader.learnedArts[artId] = { mastery: 62, equipped: true, awakened: false };
    leader.primaryArtId = artId;
    doc.evolvedFromParent = true;
    sect.resources.reputation += 14 + finalRank * 4;
    createdThisTurn += 1;

    pushEvent(state, events, {
      type: "schism_art_created",
      importance: 3,
      refs: { sectIds: [sect.id, sect.lineage.parentSectId].filter(Boolean), charIds: [leader.id], artIds: [parentArt.id, artId] },
      outcome: { artId, parentArtId: parentArt.id, rankIndex: finalRank, rankedUp },
      narrative: `${cal} ${year}년 ${seasonText}, 분파 ${sect.name}의 ${fullName(leader)}이(가) 원류 '${parentArt.name}'의 뿌리를 자기들의 방향(${doc.summary})으로 발전시켜 독자 ${REALM_NAMES[finalRank]}급 비급 '${artName}'을(를) 창안했다.`
    });
  }

  const shuffled = npcSects.slice().sort(() => Math.random() - 0.5);
  for (const sect of shuffled) {
    if (createdThisTurn >= 2) break;
    const cap = ART_CAPACITY_BY_TIER[sect.tier] ?? 3;
    if ((sect.ownedArtIds?.length || 0) >= cap) continue;

    const topMaster = getActiveMembers(state, sect.id)
      .sort((a, b) => b.realm.rankIndex - a.realm.rankIndex || b.stats.insight - a.stats.insight)[0];
    if (!topMaster || (topMaster.realm?.rankIndex || 0) < 2) continue;

    const con = getConstitutionInfo(topMaster);
    const genius = isCenturyGenius(topMaster);
    const baseProb = 0.045 + (sect.tier || 0) * 0.018 + (genius ? 0.08 : 0) + (con?.id === "dao_embryo" ? 0.05 : 0);
    if (Math.random() > baseProb) continue;

    const libLv = Number(sect.facilities?.library) || 1;
    const ownIntactArts = (sect.ownedArtIds || [])
      .map((id) => state.martialArts?.[id])
      .filter((a) => a && a.integrity === "intact");

    const ownedRoles = new Set(ownIntactArts.map((a) => getArtSlotRole(a.category)));
    const missingMovement = !ownedRoles.has("movement");
    const missingInner = !ownedRoles.has("inner");
    const preferEvolve = ownIntactArts.length > 0 && !missingInner && !missingMovement && Math.random() < 0.62;

    if (preferEvolve) {
      const parentArt = ownIntactArts[ownIntactArts.length - 1];
      if ((parentArt.evolution?.generation || 1) >= 1 + libLv) continue;

      const rankEval = evaluateArtEvolutionUpgrade(state, parentArt, topMaster, libLv);
      const rankedUp = rankEval.canRankUp && Math.random() < rankEval.rankUpChance;
      const finalRank = rankedUp ? rankEval.targetRankIfRankUp : parentArt.rankIndex;
      const preset = getCategoryPreset(parentArt.category);
      const nextGen = (parentArt.evolution?.generation || 1) + 1;

      const artName = generateEvolvedArtName({
        parentArt,
        styleTag: parentArt.styleTag || preset.defaultStyle,
        element: parentArt.element || "무",
        rankIndex: finalRank,
        generation: nextGen,
        pool,
        usedNames
      });
      usedNames.add(artName);

      const artId = nextId(state, "art");
      state.martialArts[artId] = {
        id: artId,
        name: artName,
        category: parentArt.category,
        styleTag: parentArt.styleTag || preset.defaultStyle,
        element: parentArt.element || "무",
        rankIndex: finalRank,
        integrity: "intact",
        isForbidden: Boolean(parentArt.isForbidden),
        forbiddenType: parentArt.forbiddenType || null,
        discoveredByWorld: false,
        originSectId: sect.id,
        creatorId: topMaster.id,
        createdYear: year,
        evolution: {
          parentArtId: parentArt.id,
          generation: nextGen,
          keywords: Array.from(new Set([...(parentArt.evolution?.keywords || []).slice(0, 2), parentArt.styleTag || preset.defaultStyle, parentArt.category])).slice(0, 4),
          schismDoctrine: null
        },
        combat: {
          powerCoef: Number(clamp((parentArt.combat?.powerCoef || 1.1) + (rankedUp ? 0.13 : 0.07), 1.05, 2.5).toFixed(2)),
          qiCost: (parentArt.combat?.qiCost || 10) + (rankedUp ? 4 : 2),
          counterTags: [...(parentArt.combat?.counterTags || preset.counterTags)],
          weakTags: [...(parentArt.combat?.weakTags || preset.weakTags)]
        },
        lore: {
          summary: `${sect.name}의 ${fullName(topMaster)}이(가) '${parentArt.name}'을(를) 갈고닦아 ${rankedUp ? REALM_NAMES[finalRank] + "급으로 격상시킨" : "완성도를 끌어올린"} ${parentArt.category}.`,
          moves: generateArtMoves({
            artName,
            category: parentArt.category,
            styleTag: parentArt.styleTag || preset.defaultStyle,
            element: parentArt.element || "무",
            isForbidden: Boolean(parentArt.isForbidden),
            forbiddenType: parentArt.forbiddenType || "blood",
            count: 3
          })
        },
        enlightenmentNotes: [
          {
            year,
            charId: topMaster.id,
            charName: fullName(topMaster),
            kind: "art_evolved",
            text: `${fullName(topMaster)}이(가) '${parentArt.name}'을(를) 발전시켜 '${artName}'을(를) 남겼다.`
          }
        ]
      };

      sect.ownedArtIds.push(artId);
      topMaster.learnedArts[artId] = { mastery: 58, equipped: true, awakened: false };
      topMaster.primaryArtId = artId;
      sect.resources.reputation += rankedUp ? 18 + finalRank * 6 : 8 + finalRank * 3;
      createdThisTurn += 1;

      if (rankedUp || finalRank >= 3) {
        pushEvent(state, events, {
          type: "npc_art_evolved",
          importance: finalRank >= 4 || rankedUp ? 3 : 2,
          refs: { sectIds: [sect.id], charIds: [topMaster.id], artIds: [parentArt.id, artId] },
          outcome: { artId, rankIndex: finalRank, rankedUp },
          narrative: `${cal} ${year}년 ${seasonText}, ${sect.name}의 ${fullName(topMaster)}이(가) '${parentArt.name}'을(를) 승화시켜 ${REALM_NAMES[finalRank]}급 절학 '${artName}'을(를) 정립했다.`
        });
      }
    } else {
      const rankPlan = getArtCreationTargetRank(state, topMaster, libLv);
      const greatSuccess = rankPlan.greatSuccessChance > 0 && Math.random() < rankPlan.greatSuccessChance;
      const finalRank = greatSuccess ? rankPlan.greatSuccessRank : rankPlan.baseRank;

      let category;
      if (missingInner) {
        category = pick(["내가심법", "속성기공", "호신외공"]);
      } else if (missingMovement) {
        category = pick(["보법", "경공"]);
      } else {
        const ownedCats = new Set(ownIntactArts.map((a) => a.category));
        const sapaPrefer = sect.alignment === "사파" ? ["독공", "암기술", "기문병기", "도법"] : [];
        const freshSapa = sapaPrefer.filter((c) => !ownedCats.has(c));
        const freshCats = MARTIAL_ART_CATEGORIES.filter((c) => !ownedCats.has(c));
        category = freshSapa.length && Math.random() < 0.55
          ? pick(freshSapa)
          : pick(freshCats.length ? freshCats : MARTIAL_ART_CATEGORIES);
      }

      const preset = getCategoryPreset(category);
      const styleTag = Math.random() < 0.65 ? preset.defaultStyle : pick(STYLE_TAGS);
      const element = pickElementForCategory(category);
      const isForbidden = sect.alignment === "마교" && Math.random() < 0.42;
      const forbiddenType = isForbidden ? pick(["absorb", "blood", "soul"]) : null;

      const artName = generateMartialArtName({
        category,
        styleTag,
        element,
        rankIndex: finalRank,
        isForbidden,
        forbiddenType,
        pool,
        usedNames
      });
      usedNames.add(artName);

      const artId = nextId(state, "art");
      state.martialArts[artId] = {
        id: artId,
        name: artName,
        category,
        styleTag,
        element,
        rankIndex: finalRank,
        integrity: "intact",
        isForbidden,
        forbiddenType,
        discoveredByWorld: false,
        originSectId: sect.id,
        creatorId: topMaster.id,
        createdYear: year,
        evolution: { parentArtId: null, generation: 1, keywords: [styleTag, category], schismDoctrine: null },
        combat: {
          powerCoef: Number(clamp(1.04 + finalRank * 0.13 + (greatSuccess ? 0.08 : 0) + (isForbidden ? 0.10 : 0), 1.04, 2.4).toFixed(2)),
          qiCost: 10 + finalRank * 3,
          counterTags: [...preset.counterTags],
          weakTags: [...preset.weakTags]
        },
        lore: {
          summary: `${sect.name}의 ${fullName(topMaster)}이(가) 문파 무학의 폭을 넓히기 위해 독자 창안한 ${REALM_NAMES[finalRank]}급 ${category}.`,
          moves: generateArtMoves({ artName, category, styleTag, element, isForbidden, forbiddenType, count: 3 })
        },
        enlightenmentNotes: [
          {
            year,
            charId: topMaster.id,
            charName: fullName(topMaster),
            kind: "art_created",
            text: `${fullName(topMaster)}이(가) 문파의 새 계열 무공 '${artName}'을(를) 창안했다.`
          }
        ]
      };

      sect.ownedArtIds.push(artId);
      topMaster.learnedArts[artId] = {
        mastery: 52,
        equipped: Object.values(topMaster.learnedArts || {}).filter((x) => x.equipped).length < 3,
        awakened: false
      };
      sect.resources.reputation += finalRank >= 3 ? 16 + (finalRank - 2) * 8 : 4 + finalRank * 3;
      createdThisTurn += 1;

      if (finalRank >= 2 || greatSuccess) {
        pushEvent(state, events, {
          type: "npc_art_created",
          importance: finalRank >= 3 || greatSuccess ? 3 : 2,
          refs: { sectIds: [sect.id], charIds: [topMaster.id], artIds: [artId] },
          outcome: { artId, rankIndex: finalRank, greatSuccess },
          narrative: `${cal} ${year}년 ${seasonText}, ${sect.name}의 ${fullName(topMaster)}이(가) 독자 ${REALM_NAMES[finalRank]}급 ${category} '${artName}'을(를) 창안해 장경각에 봉안했다.`
        });
      }
    }
  }
}

function createNpcRelic(state, sect, events) {
  const pool = getPool(state);
  const year = state.meta.worldYear;
  const cal = getCal(state);
  const category = pick(["장문신병", "전승옥패", "비전보갑"]);
  const name = `${pick(pool.sectPrefixes)}${pick(pool.sectCores)}${category === "전승옥패" ? "령패" : "신검"}`;
  const relicId = nextId(state, "relic");

  if (!state.relics) state.relics = {};
  state.relics[relicId] = {
    id: relicId,
    name,
    category,
    originSectId: sect.id,
    ownerSectId: sect.id,
    createdYear: year,
    powerBonus: 45 + sect.tier * 8,
    repBonus: 35,
    lore: `${cal} ${year}년 ${sect.name}이(가) 대문파의 권위를 상징하기 위해 남긴 전승 신물.`
  };
  sect.relicIds = sect.relicIds || [];
  sect.relicIds.push(relicId);
  sect.resources.silver -= 1200;
  sect.resources.reputation += 35;

  pushEvent(state, events, {
    type: "relic_crafted",
    importance: 2,
    refs: { sectIds: [sect.id] },
    outcome: { relicId, name },
    narrative: `${cal} ${year}년 봄, ${sect.name}이(가) 장문신물 '${name}'을(를) 주조해 문파의 상징으로 삼았다.`
  });
}

function evaluateSectTier(state, sect, ctx) {
  const year = state.meta.worldYear;
  const ms = ensureSectMilestones(sect);
  const fastTrack = ctx.hasActiveGenius || year <= (ms.geniusFastTrackUntil || 0);
  const effectivePeakRank =
    year - (ms.peakAchievedYear || 0) <= 25 ? Math.max(ctx.topRank, ms.peakRankAchieved || 0) : ctx.topRank;

  for (let tier = 4; tier >= 1; tier--) {
    const req = SECT_TIER_REQUIREMENTS[tier];
    const minLongevity = fastTrack ? req.fastLongevity : req.longevity;

    if (sect.historyScore < req.score) continue;
    if ((sect.resources?.reputation || 0) < req.rep) continue;
    if (ctx.memberCount < req.members) continue;
    if (ctx.longevity < minLongevity) continue;
    if (effectivePeakRank < req.reqRank) continue;
    if (req.reqEvolvedArt && !ctx.hasEvolvedArt && !fastTrack) continue;
    if (req.reqMajorFeat && (ms.majorFeats || 0) < 1 && !ctx.hasActiveGenius) continue;
    return tier;
  }
  return 0;
}

// 분파 발생 확률 5% -> 12% 상향 (중후반에도 신흥 분파가 꾸준히 갈라져 나오도록 개선)
function tryTriggerSchism(state, sect, members, events) {
  if (getActiveSects(state).length >= BALANCE_CONFIG.maxActiveSects) return;
  if (sect.tier < 1 || members.length < 4) return;

  const rebel = members.find(
    (m) =>
      m.id !== sect.leaderId &&
      !isCenturyGenius(m) &&
      m.realm.rankIndex >= 1 &&
      m.ambition >= 70 &&
      getAge(state, m) >= 24
  );
  const prob = sect.alignment === "사파" ? 0.14 : 0.12;
  if (!rebel || Math.random() > prob) return;

  const year = state.meta.worldYear;
  const cal = getCal(state);
  const pool = getPool(state);
  const branchId = nextId(state, "sect");
  const usedNames = new Set(Object.values(state.sects || {}).map((s) => s.name));
  const baseRoot = sect.name.replace(/^[가-힣]{1,2}씨\s+/, "");
  let branchName = `${pick(pool.sectPrefixes)}${baseRoot}`;
  if (usedNames.has(branchName)) branchName = `${rebel.familyName}파 ${baseRoot}`;

  const carriedArts = sect.ownedArtIds.slice(0, Math.max(1, Math.ceil(sect.ownedArtIds.length / 2)));
  const rootArt = carriedArts[0] ? state.martialArts?.[carriedArts[0]] : null;
  const branchAlignment = sect.alignment === "정파" && rebel.ambition >= 86 ? "사파" : sect.alignment;
  const doctrine = buildSchismDoctrine(rebel, rootArt, branchAlignment);

  const followers = members.filter((m) => m.id !== sect.leaderId && m.id !== rebel.id).slice(0, 2);

  state.sects[branchId] = {
    id: branchId,
    name: branchName,
    orgType: sect.orgType,
    alignment: branchAlignment,
    tier: 0,
    status: "active",
    isPlayer: false,
    regionId: sect.regionId,
    foundedYear: year,
    extinctYear: null,
    policy: "balanced",
    suzerainId: null,
    vassalIds: [],
    pacts: {},
    relicIds: [],
    ownedGearIds: [],
    positions: { enforcer: null, instructor: null, librarian: null, steward: null },
    seclusionLock: null,
    publicEnemy: false,
    courtFavor: 0,
    nextJoinOrder: 2 + followers.length,
    commissionsDoneThisTurn: 0,
    schismDoctrine: doctrine,
    lastApprenticeYear: 0,
    lastJointTrainingYear: 0,
    lastExchangeYear: 0,
    lineage: { founderId: rebel.id, parentSectId: sect.id, surname: null, generationCount: 1 },
    milestones: { peakRankAchieved: rebel.realm.rankIndex, peakAchievedYear: year, majorFeats: 0, geniusFastTrackUntil: 0, lowActivityYears: 0 },
    historyScore: 0,
    leaderId: rebel.id,
    aiProfile: "세력확장형",
    resources: { silver: Math.max(180, Math.floor(sect.resources.silver * 0.25)), pills: 0, elixirs: 0, herbs: 1, intel: 0, reputation: 35 },
    facilities: { trainingGround: 1, library: 1, apothecary: 0, escortAgency: 0 },
    ownedArtIds: carriedArts,
    relations: { [sect.id]: -65 }
  };

  sect.relations[branchId] = -65;
  sect.resources.silver = Math.floor(sect.resources.silver * 0.75);

  rebel.sectId = branchId;
  rebel.role = ROLE_BY_ORG[sect.orgType];
  rebel.absGen = 0;
  rebel.joinOrder = 1;
  rebel.masterId = null;

  followers.forEach((f, idx) => {
    f.sectId = branchId;
    f.role = "내문제자";
    f.absGen = 1;
    f.joinOrder = 2 + idx;
    f.masterId = rebel.id;
  });

  state.sects[branchId].historyScore = calculateSectHistoryBreakdown(state, state.sects[branchId]).total;

  pushEvent(state, events, {
    type: "sect_schism",
    importance: 3,
    refs: { sectIds: [sect.id, branchId], charIds: [rebel.id], artIds: carriedArts },
    outcome: { parentSectId: sect.id, branchSectId: branchId, doctrine: doctrine.summary },
    narrative: `${cal} ${year}년 ${SEASONS[state.meta.season]}, ${sect.name}의 고수 ${fullName(rebel)}이(가) 무학 노선 갈등(${doctrine.summary}) 끝에 제자들을 이끌고 '${branchName}'으로 분파했다.`
  });
}

function extinguishSect(state, sect, reason, events) {
  const year = state.meta.worldYear;
  const cal = getCal(state);
  sect.status = "extinct";
  sect.extinctYear = year;

  if (sect.suzerainId && state.sects?.[sect.suzerainId]) {
    state.sects[sect.suzerainId].vassalIds = (state.sects[sect.suzerainId].vassalIds || []).filter((id) => id !== sect.id);
    sect.suzerainId = null;
  }
  for (const vid of sect.vassalIds || []) {
    if (state.sects?.[vid]) state.sects[vid].suzerainId = null;
  }
  sect.vassalIds = [];

  const region = state.world.regions?.[sect.regionId];
  if (region && region.controllerSectId === sect.id) {
    region.controllerSectId = null;
    region.wilderness = Math.min(100, region.wilderness + 25);
  }

  const activeOtherSects = getActiveSects(state).filter((s) => s.id !== sect.id);
  const lostArtIds = [];
  for (const aId of sect.ownedArtIds || []) {
    const ownedElsewhere = activeOtherSects.some((other) => other.ownedArtIds?.includes(aId));
    const art = state.martialArts?.[aId];
    if (art && !ownedElsewhere) {
      art.integrity = "lost";
      lostArtIds.push(aId);
    }
  }

  if (!state.world.ruins) state.world.ruins = {};
  const ruinId = nextId(state, "ruin");
  state.world.ruins[ruinId] = {
    id: ruinId,
    name: `${sect.name} 옛터`,
    regionId: sect.regionId,
    originSectName: sect.name,
    createdYear: year,
    lostArtIds,
    explored: false
  };

  pushEvent(state, events, {
    type: "sect_extinct",
    importance: 3,
    refs: { sectIds: [sect.id], artIds: lostArtIds },
    outcome: { reason, ruinId, lostArtCount: lostArtIds.length },
    narrative: `${cal} ${year}년 ${SEASONS[state.meta.season]}, ${sect.name}이(가) ${reason}(으)로 끝내 멸문해 폐허('${sect.name} 옛터')로 남았다.${lostArtIds.length > 0 ? ` 고유 비급 ${lostArtIds.length}종이 실전되었다.` : ""}`
  });
}

// ---------------------------------------------------------
// 4-C. 정사마 외교 역학 (마교 위기 시 정사연합 · 중립 독립성 · 후기지수 비무)
// ---------------------------------------------------------
function adjustPairRelation(sA, sB, delta) {
  sA.relations = sA.relations || {};
  sB.relations = sB.relations || {};
  sA.relations[sB.id] = clamp((sA.relations[sB.id] || 0) + delta, -100, 100);
  sB.relations[sA.id] = clamp((sB.relations[sA.id] || 0) + delta, -100, 100);
}

function processNpcDiplomacyAndWars(state, events) {
  const activeSects = getActiveSects(state);
  const npcSects = activeSects.filter((s) => !s.isPlayer);
  if (npcSects.length < 2) return;

  const year = state.meta.worldYear;
  const cal = getCal(state);
  const seasonText = SEASONS[state.meta.season] || "";
  const playerSect = state.sects?.[state.meta.playerSectId];
  const demonicCrisisActive = state.world?.activeCrisis?.type === "demonic_rise";
  const hasStrongDemonic = activeSects.some((s) => s.alignment === "마교" && (s.tier || 0) >= 2);

  for (let i = 0; i < npcSects.length; i++) {
    for (let j = i + 1; j < npcSects.length; j++) {
      const a = npcSects[i];
      const b = npcSects[j];
      const isVassalPair = a.suzerainId === b.id || b.suzerainId === a.id;
      const isAllied = a.pacts?.[b.id] === "alliance";
      const isParentBranch = a.lineage?.parentSectId === b.id || b.lineage?.parentSectId === a.id;

      let delta = 0;
      if (isParentBranch && !isAllied) delta -= 4;
      if (a.regionId === b.regionId && !isVassalPair && !isAllied) delta -= 5;
      if ((a.publicEnemy && b.alignment === "정파") || (b.publicEnemy && a.alignment === "정파")) delta -= 12;

      const pairAligns = new Set([a.alignment, b.alignment]);

      if (a.alignment === b.alignment && !isParentBranch) {
        delta += a.alignment === "사파" ? 1 : 3;
      } else if (pairAligns.has("마교")) {
        // 마교는 평상시 정파·사파 모두와 적대적 대립
        if (!pairAligns.has("중립")) delta -= 7;
        else delta -= 2;
      } else if (pairAligns.has("정파") && pairAligns.has("사파")) {
        // 평소엔 정사 대립, 그러나 마교 대두 위기나 강대 마교 출현 시 '정사연합' 기류로 결속
        if (demonicCrisisActive || hasStrongDemonic) delta += 5;
        else delta -= 4;
      }

      const hasCommonEnemy = activeSects.some(
        (other) =>
          other.id !== a.id &&
          other.id !== b.id &&
          (a.relations?.[other.id] || 0) <= -50 &&
          (b.relations?.[other.id] || 0) <= -50
      );
      if (hasCommonEnemy) delta += 6;
      if (delta !== 0) adjustPairRelation(a, b, delta);
    }
  }

  let vassalEventDone = false;
  for (const s of npcSects) {
    if (vassalEventDone) break;
    if (s.suzerainId) {
      const suz = state.sects?.[s.suzerainId];
      if (!suz || suz.status !== "active") { s.suzerainId = null; continue; }
      if (suz.tier <= s.tier + 1 && Math.random() < 0.25) {
        s.suzerainId = null;
        suz.vassalIds = (suz.vassalIds || []).filter((id) => id !== s.id);
        adjustPairRelation(s, suz, -55);
        pushEvent(state, events, {
          type: "vassal_independent",
          importance: 3,
          refs: { sectIds: [s.id, suz.id] },
          narrative: `${cal} ${year}년 ${seasonText}, 세력을 키운 ${s.name}이(가) 종주 ${suz.name}의 위세가 기운 틈을 타 독립을 선포했다.`
        });
        vassalEventDone = true;
      }
    } else if (s.tier <= 1 && Math.random() < 0.14) {
      const protector = npcSects
        .filter((big) => big.id !== s.id && big.tier >= s.tier + 2 && (s.relations?.[big.id] || 0) >= 0)
        .sort((a, b) => Number(b.regionId === s.regionId) - Number(a.regionId === s.regionId) || b.historyScore - a.historyScore)[0];
      if (protector) {
        s.suzerainId = protector.id;
        protector.vassalIds = protector.vassalIds || [];
        if (!protector.vassalIds.includes(s.id)) protector.vassalIds.push(s.id);
        adjustPairRelation(s, protector, 24);
        pushEvent(state, events, {
          type: "vassal_pledged",
          importance: 2,
          refs: { sectIds: [s.id, protector.id] },
          narrative: `${cal} ${year}년 ${seasonText}, 신생 ${s.name}이(가) 강대 세력 ${protector.name}의 산하에 의탁했다.`
        });
        vassalEventDone = true;
      }
    }
  }

  let allianceEventDone = false;
  for (let i = 0; i < npcSects.length && !allianceEventDone; i++) {
    for (let j = i + 1; j < npcSects.length && !allianceEventDone; j++) {
      const a = npcSects[i];
      const b = npcSects[j];
      if ((a.relations?.[b.id] || 0) < 70) continue;

      if (a.pacts?.[b.id] !== "alliance") {
        a.pacts = a.pacts || {};
        b.pacts = b.pacts || {};
        a.pacts[b.id] = "alliance";
        b.pacts[a.id] = "alliance";
        pushEvent(state, events, {
          type: "alliance_formed",
          importance: 2,
          refs: { sectIds: [a.id, b.id] },
          narrative: `${cal} ${year}년 ${seasonText}, 돈독한 교류를 이어온 ${a.name}과(와) ${b.name}이(가) 세교의 혈맹을 맺었다.`
        });
        allianceEventDone = true;
      } else if (a.orgType === "세가" && b.orgType === "세가" && Math.random() < 0.14) {
        spawnMarriageHeir(state, a, b, events);
        allianceEventDone = true;
      } else if (Math.random() < 0.12) {
        for (const c of [...getActiveMembers(state, a.id), ...getActiveMembers(state, b.id)]) {
          c.realm.exp = Number(clamp((c.realm.exp || 0) + 1.5, 0, 100).toFixed(2));
        }
        allianceEventDone = true;
      }
    }
  }

  let conflictDone = false;
  for (let i = 0; i < npcSects.length && !conflictDone; i++) {
    for (let j = i + 1; j < npcSects.length && !conflictDone; j++) {
      const a = npcSects[i];
      const b = npcSects[j];
      if (getActiveMembers(state, a.id).length === 0 || getActiveMembers(state, b.id).length === 0) continue;

      const rel = a.relations?.[b.id] || 0;
      const isParentBranch = a.lineage?.parentSectId === b.id || b.lineage?.parentSectId === a.id;

      if (rel <= -70 && Math.random() < (isParentBranch ? 0.30 : 0.22)) {
        if (
          playerSect &&
          playerSect.status === "active" &&
          !playerSect.seclusionLock &&
          !state.world.pendingDiplomacy &&
          ((playerSect.tier || 0) >= 1 || (playerSect.resources?.reputation || 0) >= 70) &&
          Math.random() < 0.45
        ) {
          state.world.pendingDiplomacy = {
            id: nextId(state, "dip"),
            type: "war_mediation",
            sectAId: a.id,
            sectBId: b.id,
            sectAName: a.name,
            sectBName: b.name,
            year,
            summary: `숙적 관계인 '${a.name}'과(와) '${b.name}'이(가) 전면 혈전 직전에 도달해 ${playerSect.name}의 입장 표명을 요구하고 있습니다.`
          };
          conflictDone = true;
          break;
        }

        const allyA = findNpcWarAlly(state, a, b.id);
        const allyB = findNpcWarAlly(state, b, a.id);
        const warRes = simulateSectWar(state, a.id, b.id, {
          attackerAllySectId: allyA?.id || null,
          defenderAllySectId: allyB?.id || null
        });
        if (warRes.ok && warRes.log) events.push(warRes.log);
        conflictDone = true;
      } else if (rel <= -30 && rel > -70 && Math.random() < (isParentBranch ? 0.16 : 0.08)) {
        // 일반 문파 비무는 후기지수(제자)전 기본 적용 (마교가 연루된 실력 시험만 전력전)
        const involveDemonic = a.alignment === "마교" || b.alignment === "마교";
        const matchRes = simulateSectMatch(state, a.id, b.id, {
          mode: "winner_stays",
          juniorOnly: !involveDemonic
        });
        if (matchRes.ok && matchRes.log) events.push(matchRes.log);
        conflictDone = true;
      }
    }
  }
}

function findNpcWarAlly(state, sect, enemyId) {
  if (sect.suzerainId && sect.suzerainId !== enemyId) {
    const suz = state.sects?.[sect.suzerainId];
    if (suz && suz.status === "active" && !suz.isPlayer) return suz;
  }
  const allyId = Object.keys(sect.pacts || {}).find(
    (id) => id !== enemyId && sect.pacts[id] === "alliance" && state.sects?.[id]?.status === "active" && !state.sects[id].isPlayer
  );
  return allyId ? state.sects[allyId] : null;
}

function spawnMarriageHeir(state, clanA, clanB, events) {
  const year = state.meta.worldYear;
  const cal = getCal(state);
  const pool = getPool(state);
  const id = nextId(state, "char");
  const familyName = clanA.lineage?.surname || pick(pool.clanSurnames);
  const givenName = pick(pool.givenSyllables) + pick(pool.givenSyllables);
  const bestArtId = clanA.ownedArtIds[clanA.ownedArtIds.length - 1] || clanA.ownedArtIds[0];

  const leaderA = clanA.leaderId ? state.characters?.[clanA.leaderId] : null;
  const leaderB = clanB.leaderId ? state.characters?.[clanB.leaderId] : null;
  const absGen = leaderA && typeof leaderA.absGen === "number" ? leaderA.absGen + 1 : 1;
  const joinOrder = clanA.nextJoinOrder || 1;
  clanA.nextJoinOrder = joinOrder + 1;

  const talentGrade = rollTalentGrade({ minGradeIdx: 2, sectTier: clanA.tier, allowCentury: false });
  const con =
    (leaderA?.constitution && Math.random() < 0.3) ? structuredClone(leaderA.constitution) :
    (leaderB?.constitution && Math.random() < 0.3) ? structuredClone(leaderB.constitution) :
    rollConstitutionForSect(state, clanA, { chance: 0.10, affinityRatio: 0.75 });

  const heir = {
    id,
    familyName,
    givenName,
    title: null,
    sectId: clanA.id,
    origin: "가문혈통",
    role: "진전제자",
    status: "active",
    crippled: false,
    recruitType: "bloodline",
    absGen,
    joinOrder,
    loyalty: 95,
    masterId: clanA.leaderId || null,
    activity: null,
    talentGrade,
    talentTier: talentGrade === "prodigy" || talentGrade === "genius" ? "prodigy" : "normal",
    constitution: con,
    fortune: 35 + Math.floor(Math.random() * 60),
    ambition: 55 + Math.floor(Math.random() * 30),
    innerDemon: 0,
    winStreak: 0,
    gearIds: [],
    timeline: { birthYear: year - 14, joinYear: year, deathYear: null },
    family: { parentIds: [clanA.leaderId, clanB.leaderId].filter(Boolean), childrenIds: [] },
    realm: { rankIndex: 0, exp: 12, bottleneck: false, bottleneckTurns: 0, seclusionBonus: 0, limitBreakCount: 0 },
    stats: {
      physique: 64 + Math.floor(Math.random() * 14),
      insight: 72 + Math.floor(Math.random() * 14),
      mind: 64 + Math.floor(Math.random() * 14),
      hp: 100,
      maxHp: 100
    },
    agingDecay: 0,
    feats: { duelsWon: 0, commissionsDone: 0, nemesisKilled: 0 },
    traits: [getTalentInfo({ talentGrade }).name, "명문혈통"],
    learnedArts: bestArtId ? { [bestArtId]: { mastery: 20, equipped: true, awakened: false } } : {},
    primaryArtId: bestArtId || null,
    bonds: {},
    enlightenmentLogs: [],
    mentorLegacyId: null
  };

  state.characters[id] = heir;
  clanA.resources.reputation += 14;
  clanB.resources.reputation += 14;

  pushEvent(state, events, {
    type: "clan_marriage",
    importance: 3,
    refs: { sectIds: [clanA.id, clanB.id], charIds: [id] },
    outcome: { heirId: id },
    narrative: `${cal} ${year}년 ${SEASONS[state.meta.season]}, 두 명문 혈족 ${clanA.name}과(와) ${clanB.name}이(가) 연혼을 맺어 양가의 혈통을 이은 ${getTalentInfo(heir).name} ${fullName(heir)}이(가) 강호에 이름을 올렸다.`
  });
}

// ---------------------------------------------------------
// 5. 시대 전환 · 차원별 동적 천하 호칭 · 20년 주기 천하방
// ---------------------------------------------------------
function evaluateWorldEra(state, events) {
  const year = state.meta.worldYear;
  const cal = getCal(state);
  const activeSects = getActiveSects(state);
  const tier1Plus = activeSects.filter((s) => s.tier >= 1).length;
  const tier2Plus = activeSects.filter((s) => s.tier >= 2).length;
  const tier3Plus = activeSects.filter((s) => s.tier >= 3).length;

  let nextEra = null;
  if (state.world.era.index === 0 && activeSects.length >= 6 && tier1Plus >= 4) {
    nextEra = { index: 1, name: "군웅할거기" };
  } else if (state.world.era.index === 1 && tier2Plus >= 5) {
    nextEra = { index: 2, name: "패권분립기" };
  } else if (state.world.era.index === 2 && tier3Plus >= 2 && state.world.namedOrders.length >= 1) {
    nextEra = { index: 3, name: "무림전성기" };
  }

  if (nextEra) {
    state.world.era = { ...nextEra, startedYear: year };
    pushEvent(state, events, {
      type: "era_changed",
      importance: 3,
      refs: {},
      outcome: { eraIndex: nextEra.index, eraName: nextEra.name },
      narrative: `${cal} ${year}년, 강호의 판도가 바뀌며 새로운 시대 '${nextEra.name}'가 열렸다.`
    });
  }
}

function evaluateNamedOrders(state, events) {
  const year = state.meta.worldYear;
  const activeSects = getActiveSects(state);
  const ord = getOrderTemplates(state);

  const qualifiedClans = activeSects
    .filter((s) => s.orgType === "세가" && s.tier >= 2 && year - s.foundedYear >= 16)
    .sort((a, b) => b.tier - a.tier || b.historyScore - a.historyScore);

  if (qualifiedClans.length >= 5) {
    upsertNamedOrder(state, events, { key: "clan_order", title: ord.clanTier2, orgType: "세가", memberSectIds: qualifiedClans.slice(0, 5).map((s) => s.id) });
  } else if (qualifiedClans.length >= 3) {
    upsertNamedOrder(state, events, { key: "clan_order", title: ord.clanTier1, orgType: "세가", memberSectIds: qualifiedClans.slice(0, 3).map((s) => s.id) });
  }

  const qualifiedSects = activeSects
    .filter((s) => s.orgType === "문파" && s.alignment !== "마교" && s.tier >= 2 && year - s.foundedYear >= 20)
    .sort((a, b) => b.tier - a.tier || b.historyScore - a.historyScore);
  const pillarSects = qualifiedSects.filter((s) => s.tier >= 3).length;
  const qualifiedGangs = activeSects
    .filter((s) => s.orgType === "방파" && s.tier >= 2 && year - s.foundedYear >= 18)
    .sort((a, b) => b.tier - a.tier || b.historyScore - a.historyScore);

  if (qualifiedSects.length >= 9 && pillarSects >= 2 && qualifiedGangs.length >= 1) {
    upsertNamedOrder(state, events, {
      key: "orthodox_order",
      title: ord.sectTier2,
      orgType: "복합",
      memberSectIds: [...qualifiedSects.slice(0, 9).map((s) => s.id), qualifiedGangs[0].id]
    });
  } else if (qualifiedSects.length >= 5 && (pillarSects >= 1 || qualifiedSects[0].historyScore >= 300)) {
    upsertNamedOrder(state, events, {
      key: "orthodox_order",
      title: ord.sectTier1,
      orgType: "문파",
      memberSectIds: qualifiedSects.slice(0, 5).map((s) => s.id)
    });
  }
}

function upsertNamedOrder(state, events, { key, title, orgType, memberSectIds }) {
  const year = state.meta.worldYear;
  const cal = getCal(state);
  const existing = state.world.namedOrders.find((o) => o.key === key);

  if (!existing) {
    state.world.namedOrders.push({
      id: nextId(state, "order"),
      key,
      title,
      orgType,
      establishedYear: year,
      lastUpdatedYear: year,
      memberSectIds
    });

    const names = memberSectIds.map((id) => state.sects[id].name).join(", ");
    pushEvent(state, events, {
      type: "order_established",
      importance: 3,
      refs: { sectIds: memberSectIds },
      outcome: { title, memberSectIds },
      narrative: `${cal} ${year}년, 천하의 공론을 통해 '${title}'(${names})의 질서가 처음으로 성립되었다.`
    });
    return;
  }

  const isUpgraded = existing.title !== title;
  const isReviewCycle = year - existing.lastUpdatedYear >= 10;
  const hasExtinctMember = existing.memberSectIds.some((id) => state.sects[id]?.status !== "active");
  if (!isUpgraded && !isReviewCycle && !hasExtinctMember) return;

  const prevSet = new Set(existing.memberSectIds);
  const changed = isUpgraded || memberSectIds.some((id) => !prevSet.has(id));
  if (!changed) { existing.lastUpdatedYear = year; return; }

  const prevTitle = existing.title;
  const entered = memberSectIds.filter((id) => !prevSet.has(id)).map((id) => state.sects[id]?.name).filter(Boolean);
  const exited = existing.memberSectIds.filter((id) => !memberSectIds.includes(id)).map((id) => state.sects[id]?.name).filter(Boolean);

  existing.title = title;
  existing.orgType = orgType;
  existing.memberSectIds = memberSectIds;
  existing.lastUpdatedYear = year;

  const names = memberSectIds.map((id) => state.sects[id].name).join(", ");
  const shiftNote =
    !isUpgraded && entered.length > 0 && exited.length > 0
      ? ` (${exited.join(", ")} 탈락 / ${entered.join(", ")} 신규 편입)`
      : "";

  pushEvent(state, events, {
    type: isUpgraded ? "order_upgraded" : "order_reshuffled",
    importance: 3,
    refs: { sectIds: memberSectIds },
    outcome: { prevTitle, title, memberSectIds, entered, exited },
    narrative: isUpgraded
      ? `${cal} ${year}년, 세력이 팽창하며 '${prevTitle}'가 '${title}'(${names})(으)로 격상되었다.`
      : `${cal} ${year}년, 세력 부침에 따라 '${title}'의 명단이 재편되었다${shiftNote}.`
  });
}

function evaluateWorldRankings(state, events) {
  const year = state.meta.worldYear;
  const cal = getCal(state);

  const topWarriors = Object.values(state.characters || {})
    .filter((c) => c.status !== "dead" && !c.crippled)
    .map((c) => ({
      charId: c.id,
      name: fullName(c),
      sectName: c.sectId ? state.sects?.[c.sectId]?.name || "무소속" : "무소속",
      realmName: REALM_NAMES[c.realm?.rankIndex ?? 0] || "삼류",
      power: calculateCombatPower(state, c).total
    }))
    .sort((a, b) => b.power - a.power)
    .slice(0, 5);

  const topSects = getActiveSects(state)
    .sort((a, b) => b.historyScore - a.historyScore)
    .slice(0, 5)
    .map((s) => ({ sectId: s.id, name: s.name, tierName: TIER_NAMES[s.tier] || "초막", historyScore: s.historyScore }));

  const topArts = Object.values(state.martialArts || {})
    .filter((a) => a.integrity === "intact")
    .sort((a, b) => b.rankIndex - a.rankIndex || (b.combat?.powerCoef || 0) - (a.combat?.powerCoef || 0))
    .slice(0, 3)
    .map((a) => ({ artId: a.id, name: a.name, realmName: REALM_NAMES[a.rankIndex ?? 0] || "삼류", powerCoef: a.combat?.powerCoef || 1 }));

  if (!Array.isArray(state.world.rankings)) state.world.rankings = [];
  state.world.rankings.push({ id: nextId(state, "rank"), year, topWarriors, topSects, topArts });
  if (state.world.rankings.length > 25) state.world.rankings.shift();

  const w1 = topWarriors[0];
  const s1 = topSects[0];
  const a1 = topArts[0];
  if (!w1 || !s1) return;

  pushEvent(state, events, {
    type: "world_ranking_published",
    importance: 3,
    refs: { charIds: [w1.charId], sectIds: [s1.sectId], artIds: a1 ? [a1.artId] : [] },
    outcome: { year, topWarrior: w1.name, topSect: s1.name, topArt: a1?.name || null },
    narrative: `${cal} ${year}년 천하방이 반포되었다. 당대 제일 고수는 ${w1.sectName}의 ${w1.name}(${w1.realmName}), 제일 세력은 '${s1.name}'${a1 ? `, 제일 절학은 '${a1.name}'` : ""}(으)로 기록되었다.`
  });
}

// ---------------------------------------------------------
// 유틸리티 · 초기 무공 생성 · NPC 제자 충원
// ---------------------------------------------------------
function buildUniqueSectName(state, founder, profile, regionName, usedNames) {
  const pool = getPool(state);
  const suffix = pick(profile.suffix);
  if (profile.orgType === "세가") {
    const candidate = `${founder.familyName}${suffix}`;
    return usedNames.has(candidate) ? `${regionName}${founder.familyName}${suffix}` : candidate;
  }
  for (let i = 0; i < 6; i++) {
    const candidate = `${pick(pool.sectPrefixes)}${pick(pool.sectCores)}${suffix}`;
    if (!usedNames.has(candidate)) return candidate;
  }
  return `${regionName}${founder.givenName.slice(0, 1)}${suffix}`;
}

function createSignatureArt(state, founder, sectId, options = {}) {
  const pool = getPool(state);
  const artId = nextId(state, "art");
  const category = options.forcedCategory || pick(MARTIAL_ART_CATEGORIES);
  const preset = getCategoryPreset(category);
  const artRank = Number.isFinite(options.forcedRank)
    ? options.forcedRank
    : Math.max(0, (founder.realm?.rankIndex || 1) - 1);
  const styleTag = Math.random() < 0.65 ? preset.defaultStyle : pick(STYLE_TAGS);
  const element = pickElementForCategory(preset.category);
  const isForbidden = !options.forcedCategory && founder.origin === "이단구도" && Math.random() < 0.35;
  const forbiddenType = isForbidden ? pick(["absorb", "blood", "soul"]) : null;

  const artName = generateMartialArtName({
    category: preset.category,
    styleTag,
    element,
    rankIndex: artRank,
    isForbidden,
    forbiddenType,
    pool,
    usedNames: state
  });

  state.martialArts[artId] = {
    id: artId,
    name: artName,
    category: preset.category,
    styleTag,
    element,
    rankIndex: artRank,
    integrity: "intact",
    isForbidden,
    forbiddenType,
    discoveredByWorld: false,
    originSectId: sectId,
    creatorId: founder.id,
    createdYear: state.meta.worldYear,
    evolution: { parentArtId: null, generation: 1, keywords: [styleTag, preset.category], schismDoctrine: null },
    combat: {
      powerCoef: Number((1.04 + artRank * 0.13 + (isForbidden ? 0.10 : 0)).toFixed(2)),
      qiCost: 10 + artRank * 2,
      counterTags: [...preset.counterTags],
      weakTags: [...preset.weakTags]
    },
    lore: {
      summary: `${fullName(founder)}이(가) 정립한 ${preset.category} 계열 무학.`,
      moves: generateArtMoves({ artName, category: preset.category, styleTag, element, isForbidden, forbiddenType, count: 3 })
    },
    enlightenmentNotes: []
  };

  const eqCount = Object.values(founder.learnedArts || {}).filter((x) => x.equipped).length;
  founder.learnedArts[artId] = { mastery: options.forcedCategory ? 58 : 72, equipped: eqCount < 3, awakened: false };
  if (!founder.primaryArtId) founder.primaryArtId = artId;
  return artId;
}

function getPrimaryArtCategory(state, char) {
  if (char.primaryArtId && state.martialArts?.[char.primaryArtId]) {
    return state.martialArts[char.primaryArtId].category;
  }
  const artIds = Object.keys(char.learnedArts || {});
  if (artIds.length === 0) return "내가심법";
  return state.martialArts?.[artIds[0]]?.category || "내가심법";
}

function spawnDisciplesForSect(state, sect, count) {
  const year = state.meta.worldYear;
  const pool = getPool(state);

  const mentors = getLivingMembers(state, sect.id).filter((m) => typeof m.absGen === "number");
  const leader = sect.leaderId ? state.characters?.[sect.leaderId] : mentors[0] || null;

  for (let i = 0; i < count; i++) {
    const id = nextId(state, "char");
    const familyName =
      sect.orgType === "세가" && sect.lineage?.surname ? sect.lineage.surname : pick(pool.commonSurnames);
    const givenName = pick(pool.givenSyllables) + pick(pool.givenSyllables);
    const age = 13 + Math.floor(Math.random() * 6);

    const mentor = mentors.length > 1 && Math.random() < 0.45 ? pick(mentors) : leader;
    const absGen = mentor && typeof mentor.absGen === "number" ? mentor.absGen + 1 : 1;
    const joinOrder = sect.nextJoinOrder || 1;
    sect.nextJoinOrder = joinOrder + 1;

    const talentGrade = rollTalentGrade({ sectTier: sect.tier || 0, allowCentury: false });
    const con = rollConstitutionForSect(state, sect, { chance: 0.055, affinityRatio: 0.74 });
    const isHigh = talentGrade === "prodigy" || talentGrade === "genius";
    const statBonus = talentGrade === "genius" ? 16 : talentGrade === "prodigy" ? 10 : talentGrade === "gifted" ? 5 : 0;

    const learnedArts = {};
    let primaryArtId = null;
    for (const aid of (sect.ownedArtIds || []).slice(0, 3)) {
      if (state.martialArts?.[aid]) {
        learnedArts[aid] = { mastery: 16, equipped: true, awakened: false };
        if (!primaryArtId) primaryArtId = aid;
      }
    }

    state.characters[id] = {
      id,
      familyName,
      givenName,
      title: null,
      sectId: sect.id,
      origin: sect.orgType === "세가" ? "가문혈통" : "문파입문",
      role: "내문제자",
      status: "active",
      crippled: false,
      recruitType: sect.orgType === "세가" ? "bloodline" : "disciple",
      absGen,
      joinOrder,
      loyalty: 82,
      masterId: mentor?.id || null,
      activity: null,
      talentGrade,
      talentTier: isHigh ? "prodigy" : "normal",
      constitution: con,
      fortune: 20 + Math.floor(Math.random() * 75),
      ambition: 32 + Math.floor(Math.random() * 64),
      innerDemon: 0,
      winStreak: 0,
      gearIds: [],
      timeline: { birthYear: year - age, joinYear: year, deathYear: null },
      family: { parentIds: [], childrenIds: [] },
      realm: { rankIndex: 0, exp: Math.floor(Math.random() * 10), bottleneck: false, bottleneckTurns: 0, seclusionBonus: 0, limitBreakCount: 0 },
      stats: {
        physique: 42 + statBonus + Math.floor(Math.random() * 24),
        insight: 44 + statBonus + Math.floor(Math.random() * 24),
        mind: 44 + statBonus + Math.floor(Math.random() * 24),
        hp: 100,
        maxHp: 100
      },
      agingDecay: 0,
      feats: { duelsWon: 0, commissionsDone: 0, nemesisKilled: 0 },
      traits: isHigh ? [getTalentInfo({ talentGrade }).name] : [],
      learnedArts,
      primaryArtId,
      bonds: {},
      enlightenmentLogs: [],
      mentorLegacyId: null
    };
  }
}

function pruneRoutineLogs(state, maxRoutine) {
  let routineCount = 0;
  state.chronicle = (state.chronicle || [])
    .slice()
    .reverse()
    .filter((log) => {
      if (log.importance >= 2) return true;
      routineCount += 1;
      return routineCount <= maxRoutine;
    })
    .reverse();
}
