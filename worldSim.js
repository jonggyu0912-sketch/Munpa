// worldSim.js
import {
  REALM_NAMES,
  isCenturyGeniusChar,
  getYearRealmCap,
  evaluateRealmBreakthroughRules,
  acclaimSupremeSectOnNaturalRealm,
  refreshSupremeSectStatus
} from "./realmRules.js";

export const BALANCE_CONFIG = {
  maxActiveSects: 22,
  targetWandererPool: 10,
  targetOrgQuota: { 문파: 11, 세가: 6, 방파: 3, 교단: 2 },
  geniusMinYear: 20,
  geniusCooldownYears: 55
};

// 등급별 NPC 자연 명성 상한 (이 이상은 고수 돌파·절학·대회·위기·천재로만 돌파 가능)
const PASSIVE_REP_CAP_BY_TIER = [65, 170, 390, 760, 1250];

// 위상(tier 1~4) 절대 승급 기준 (main.js UI 심사표와 동일)
const TIER_REQUIREMENTS = {
  1: { score: 90,  rep: 45,  members: 4, longevity: 0,  fastLongevity: 0,  reqRank: 2 },
  2: { score: 260, rep: 190, members: 5, longevity: 20, fastLongevity: 7,  reqRank: 2 },
  3: { score: 560, rep: 480, members: 6, longevity: 38, fastLongevity: 14, reqRank: 4, reqEvolvedArt: true },
  4: { score: 960, rep: 920, members: 7, longevity: 58, fastLongevity: 22, reqRank: 5, reqMajorFeat: true }
};

const TIER_NAMES = ["초막", "지방문관", "일대명문", "대문파", "천하명문"];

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

const MAX_LIFESPAN = [62, 68, 76, 90, 106, 126, 152, 188];
const BREAKTHROUGH_REP_REWARD = [0, 0, 10, 45, 95, 175, 260, 380];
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

const CATEGORY_MATCHUP_PRESET = {
  검법: { counterTags: ["중병기", "장법"], weakTags: ["호신강기", "암기"] },
  도법: { counterTags: ["호신강기", "검법"], weakTags: ["보법", "쾌검"] },
  창법: { counterTags: ["보법", "도법"], weakTags: ["암기", "장법"] },
  장법: { counterTags: ["암기", "창법"], weakTags: ["검법", "호신강기"] },
  암기: { counterTags: ["검법", "창법"], weakTags: ["보법", "호신강기"] },
  심법: { counterTags: ["음공", "암기"], weakTags: ["중병기", "도법"] }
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
    (c) => c.sectId === sectId && c.status === "active"
  );
}

function getSectLegacies(state, sectId) {
  if (!sectId) return [];
  return Object.values(state.legacies || {}).filter((l) => l.sectId === sectId);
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

  if (state.meta.season === 1) {
    refreshSupremeSectStatus(state, events);
    evaluateWorldEra(state, events);
    evaluateNamedOrders(state, events);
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
// 2. 인물 노화 · 자연사 · 유산 전환 · NPC 경지 돌파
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
    if (char.status !== "active" && char.status !== "injured") continue;

    const age = getAge(state, char);
    const maxLife = MAX_LIFESPAN[char.realm.rankIndex] ?? 65;

    if (age > maxLife * 0.86) {
      const deathChance = Math.min(0.32, ((age - maxLife * 0.86) / 16) * 0.14);
      if (Math.random() < deathChance) {
        handleCharacterDeath(state, char, events);
        continue;
      }
    }

    const sect = char.sectId ? state.sects?.[char.sectId] : null;
    if (sect && sect.isPlayer) continue;

    if (char.status === "injured") {
      char.stats.hp = Math.min(char.stats.maxHp, char.stats.hp + Math.round(char.stats.maxHp * 0.22));
      if (char.stats.hp >= Math.floor(char.stats.maxHp * 0.7)) {
        char.status = "active";
      }
      continue;
    }

    const genius = isCenturyGenius(char);
    const legInfo = sect ? sectLegacyCache.get(sect.id) : null;
    const effInsight = (char.stats.insight || 50) + (legInfo?.maxInsightAdd || 0);
    const sectBoost = sect ? 1 + (sect.tier || 0) * 0.06 + Math.min(0.20, (legInfo?.count || 0) * 0.05) : 0.90;
    const rankDamp = 1 / (1 + (char.realm.rankIndex || 0) * (genius ? 0.09 : 0.17));
    const geniusMult = genius ? 2.4 : 1.0;

    const gain = Math.max(
      2,
      Math.round((effInsight / 12) * sectBoost * rankDamp * geniusMult * (0.85 + Math.random() * 0.35))
    );
    char.realm.exp = Math.min(100, (char.realm.exp || 0) + gain);

    for (const info of Object.values(char.learnedArts || {})) {
      if (info.mastery < 100) {
        info.mastery = Math.min(100, info.mastery + Math.max(1, Math.round((effInsight / 28) * (genius ? 2 : 1))));
      }
    }

    const curRank = char.realm.rankIndex || 0;
    const targetRank = curRank + 1;
    if (char.realm.exp < 100 || curRank >= 7) continue;

    const rule = evaluateRealmBreakthroughRules(state, char, targetRank);
    if (!rule.allowed) {
      char.realm.exp = 100;
      continue;
    }

    if (!genius) {
      if (targetRank === 5 && effInsight < 72) { char.realm.exp = 85; continue; }
      if (targetRank === 6 && (effInsight < 80 || (legInfo?.count || 0) < 1)) { char.realm.exp = 85; continue; }
      if (targetRank === 7 && (effInsight < 86 || (legInfo?.count || 0) < 2)) { char.realm.exp = 88; continue; }
    }

    const insightBonus = (effInsight - 55) * 0.0018;
    const legacyBonus = Math.min(0.08, (legInfo?.maxBreakAdd || 0) + (legInfo?.count || 0) * 0.008);
    const geniusBonus = genius ? (targetRank >= 6 ? 0.06 : 0.16) : 0;
    const retryBonus = char.realm.bottleneck ? 0.015 : 0;

    const rawRate = clamp(rule.baseRate + insightBonus + legacyBonus + geniusBonus + retryBonus, 0.002, 0.85);
    const breakChance = clamp(
      rawRate * rule.tierMultiplier * rule.scarcityMultiplier * rule.naturalCycleMult,
      0.0005,
      genius ? 0.88 : 0.72
    );

    if (Math.random() < breakChance) {
      char.realm.rankIndex = targetRank;
      char.realm.exp = 0;
      char.realm.bottleneck = false;
      char.stats.maxHp += 15 + targetRank * 6;
      char.stats.hp = char.stats.maxHp;

      if (targetRank === 7) {
        acclaimSupremeSectOnNaturalRealm(state, char, events);
        continue;
      }

      let createdArtId = null;
      if (sect) {
        const ms = ensureSectMilestones(sect);
        if (targetRank >= ms.peakRankAchieved || year - ms.peakAchievedYear > 15) {
          ms.peakRankAchieved = Math.max(ms.peakRankAchieved, targetRank);
          ms.peakAchievedYear = year;
        }

        const repBase = BREAKTHROUGH_REP_REWARD[targetRank] || 0;
        sect.resources.reputation += Math.round(repBase * (genius ? 1.65 : 1.0));

        if (genius && targetRank >= 3) {
          ms.geniusFastTrackUntil = Math.max(ms.geniusFastTrackUntil, year + 35);
          if (targetRank >= 5) ms.majorFeats += 1;
        }

        const artChance = genius ? 0.75 : 0.28;
        if (targetRank >= 4 && sect.ownedArtIds.length < 5 && Math.random() < artChance) {
          createdArtId = createEvolvedNpcArt(state, char, sect, genius);
          sect.resources.reputation += genius ? 65 : 30;
        }
      }

      if (targetRank >= 3) {
        const rankName = REALM_NAMES[targetRank] || `${targetRank}경`;
        const tagText = genius ? "불세출의 천재 " : "";
        const upsetNote = rule.overSteps > 0 ? " 문파 위상의 한계를 뛰어넘은 기적적인 돌파였다." : "";
        const artNote = createdArtId
          ? ` 이 깨달음으로 절학 '${state.martialArts[createdArtId].name}'을(를) 창안했다.`
          : "";
        pushEvent(state, events, {
          type: "npc_breakthrough",
          importance: targetRank >= 5 || genius ? 3 : 2,
          refs: {
            charIds: [char.id],
            sectIds: sect ? [sect.id] : [],
            artIds: createdArtId ? [createdArtId] : []
          },
          outcome: {
            rankIndex: targetRank,
            rankName,
            isGenius: genius,
            upsetBreakthrough: rule.overSteps > 0,
            createdArtId
          },
          narrative: `${cal} ${year}년 ${SEASONS[state.meta.season]}, ${sect ? sect.name + "의 " : "재야의 "}${tagText}${fullName(char)}이(가) 경지의 벽을 넘어 '${rankName}'에 도달했다.${upsetNote}${artNote}`
        });
      }
    } else {
      char.realm.exp = 80;
      char.realm.bottleneck = true;
    }
  }
}

function handleCharacterDeath(state, char, events) {
  const year = state.meta.worldYear;
  const cal = getCal(state);
  char.status = "dead";
  char.timeline.deathYear = year;

  const name = fullName(char);
  const sect = char.sectId ? state.sects?.[char.sectId] : null;
  const genius = isCenturyGenius(char);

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

  if (sect && sect.leaderId === char.id) {
    const candidates = getActiveMembers(state, sect.id).sort(
      (a, b) => b.realm.rankIndex - a.realm.rankIndex || b.stats.insight - a.stats.insight
    );
    if (candidates.length > 0) {
      const heir = candidates[0];
      sect.leaderId = heir.id;
      heir.role = ROLE_BY_ORG[sect.orgType] || "장문인";
      sect.lineage.generationCount += 1;

      if (!sect.isPlayer) {
        const gap = Math.max(0, char.realm.rankIndex - heir.realm.rankIndex);
        sect.resources.reputation = Math.max(20, Math.round(sect.resources.reputation * (0.90 - gap * 0.05)));
      }
    } else {
      sect.leaderId = null;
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
// 2-B. 불세출의 천재(평균 80~110년 주기) 출현 판정
// ---------------------------------------------------------
function trySpawnCenturyGenius(state, events) {
  const year = state.meta.worldYear;
  const cal = getCal(state);
  if (year < BALANCE_CONFIG.geniusMinYear) return;

  if (typeof state.world.lastGeniusYear !== "number") {
    state.world.lastGeniusYear = -30;
  }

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
  if (roll >= 0.55 && roll < 0.90 && weakSects.length > 0) {
    targetSect = pick(weakSects);
  } else if (roll >= 0.90 && midSects.length > 0) {
    targetSect = pick(midSects);
  }

  const id = nextId(state, "char");
  const origin = targetSect
    ? targetSect.orgType === "세가"
      ? "가문혈통"
      : "문파입문"
    : pick(["산중은사", "지방호족", "상단녹림", "이단구도"]);

  const familyName =
    targetSect?.orgType === "세가" && targetSect.lineage?.surname
      ? targetSect.lineage.surname
      : origin === "지방호족"
        ? pick(pool.clanSurnames)
        : pick(pool.commonSurnames);
  const givenName = pick(pool.givenSyllables) + pick(pool.givenSyllables);
  const age = 17 + Math.floor(Math.random() * 4);

  const char = {
    id,
    familyName,
    givenName,
    title: "만고의 기재",
    sectId: targetSect ? targetSect.id : null,
    origin,
    role: targetSect ? "진전제자" : "무소속",
    status: "active",
    talentTier: "century_genius",
    ambition: 74 + Math.floor(Math.random() * 24),
    timeline: { birthYear: year - age, joinYear: targetSect ? year : null, deathYear: null },
    family: { parentIds: [], childrenIds: [] },
    realm: { rankIndex: 2, exp: 35, bottleneck: false },
    stats: {
      physique: 85 + Math.floor(Math.random() * 12),
      insight: 93 + Math.floor(Math.random() * 8),
      mind: 84 + Math.floor(Math.random() * 13),
      hp: 130,
      maxHp: 130
    },
    traits: ["불세출의천재", pick(["쾌검선호", "내공중시", "지략가", "유강겸제"])],
    learnedArts: {},
    mentorLegacyId: null
  };

  if (targetSect) {
    const bestArtId = targetSect.ownedArtIds[targetSect.ownedArtIds.length - 1] || targetSect.ownedArtIds[0];
    if (bestArtId) {
      char.learnedArts[bestArtId] = { mastery: 50, equipped: true };
    } else {
      const artId = createSignatureArt(state, char, targetSect.id);
      targetSect.ownedArtIds.push(artId);
    }
    const ms = ensureSectMilestones(targetSect);
    ms.geniusFastTrackUntil = Math.max(ms.geniusFastTrackUntil, year + 35);
    targetSect.resources.reputation += 40;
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

// ---------------------------------------------------------
// 2-C. 일반 재야 신진 무인 자연 유입 (차원별 고유 성씨·이름 풀 사용)
// ---------------------------------------------------------
function processWandererInflow(state) {
  const activeSects = getActiveSects(state);
  const unaffiliated = Object.values(state.characters || {}).filter(
    (c) => c.status === "active" && c.sectId === null
  );

  if (unaffiliated.length >= BALANCE_CONFIG.targetWandererPool) return;

  const pool = getPool(state);
  const counts = { 문파: 0, 세가: 0, 방파: 0, 교단: 0 };
  for (const s of activeSects) {
    if (s.orgType in counts) counts[s.orgType] += 1;
  }
  for (const u of unaffiliated) {
    const mapped = ORIGIN_TO_ORG[u.origin]?.orgType;
    if (mapped && mapped in counts) counts[mapped] += 1;
  }

  const quota = BALANCE_CONFIG.targetOrgQuota;
  const originWeights = [
    { origin: "산중은사", weight: Math.max(1, (quota.문파 - counts.문파) * 3 + 2) },
    { origin: "지방호족", weight: Math.max(1, (quota.세가 - counts.세가) * 3 + 1.5) },
    { origin: "상단녹림", weight: Math.max(1, (quota.방파 - counts.방파) * 3 + 1) },
    { origin: "이단구도", weight: Math.max(0.5, (quota.교단 - counts.교단) * 2 + 0.5) }
  ];

  const spawnCount = unaffiliated.length <= 4 ? 2 : 1;
  const year = state.meta.worldYear;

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
    const age = 18 + Math.floor(Math.random() * 11);

    const isProdigy = Math.random() < 0.05;
    const baseRank = isProdigy ? 1 : Math.random() < 0.35 ? 1 : 0;

    const char = {
      id,
      familyName,
      givenName,
      title: null,
      sectId: null,
      origin: chosenOrigin,
      role: "무소속",
      status: "active",
      talentTier: isProdigy ? "prodigy" : "normal",
      ambition: 55 + Math.floor(Math.random() * 38),
      timeline: { birthYear: year - age, joinYear: null, deathYear: null },
      family: { parentIds: [], childrenIds: [] },
      realm: { rankIndex: baseRank, exp: 15 + Math.floor(Math.random() * 40), bottleneck: false },
      stats: {
        physique: isProdigy ? 68 + Math.floor(Math.random() * 14) : 45 + Math.floor(Math.random() * 28),
        insight: isProdigy ? 75 + Math.floor(Math.random() * 11) : 48 + Math.floor(Math.random() * 26),
        mind: isProdigy ? 66 + Math.floor(Math.random() * 14) : 46 + Math.floor(Math.random() * 26),
        hp: 100,
        maxHp: 100
      },
      traits: isProdigy
        ? ["기재", pick(["쾌검선호", "내공중시", "지략가"])]
        : [pick(["의협심", "실리주의", "고고함", "호탕함"])],
      learnedArts: {},
      mentorLegacyId: null
    };

    if (baseRank >= 1 && (isProdigy || Math.random() < 0.5)) {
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
// 3. 무소속 고수의 개파 · 창가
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
  for (const s of activeSects) {
    sectCountByRegion[s.regionId] = (sectCountByRegion[s.regionId] || 0) + 1;
  }

  const candidateRegions =
    emptyRegions.length > 0
      ? emptyRegions
      : regions
          .slice()
          .sort((a, b) => (sectCountByRegion[a[0]] || 0) - (sectCountByRegion[b[0]] || 0))
          .slice(0, 4);

  const unaffiliated = Object.values(state.characters || {}).filter(
    (c) => c.status === "active" && c.sectId === null
  );

  const usedClanSurnames = new Set(
    activeSects.filter((s) => s.orgType === "세가" && s.lineage?.surname).map((s) => s.lineage.surname)
  );
  const usedSectNames = new Set(Object.values(state.sects || {}).map((s) => s.name));

  for (const char of unaffiliated) {
    const age = getAge(state, char);
    const genius = isCenturyGenius(char);
    const hasArt = Object.keys(char.learnedArts || {}).length > 0;
    const profile = ORIGIN_TO_ORG[char.origin] || ORIGIN_TO_ORG["산중은사"];

    if (genius && age < 24) continue;
    if (char.realm.rankIndex < 2 || char.ambition < 66 || age < 21) continue;
    if (!hasArt && char.stats.insight < 62) continue;

    let effectiveProfile = profile;
    if (profile.orgType === "세가" && usedClanSurnames.has(char.familyName)) {
      effectiveProfile = ORIGIN_TO_ORG["산중은사"];
    }

    const scarcityBoost = activeSects.length < 12 ? 0.06 : 0;
    const chance =
      (genius ? 0.28 : 0.10) + scarcityBoost + (char.ambition - 66) * 0.004 + (char.realm.rankIndex - 2) * 0.05;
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

    const sectName = buildUniqueSectName(state, char, effectiveProfile, region.name, usedSectNames);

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
      historyScore: 45 + char.realm.rankIndex * 18,
      leaderId: char.id,
      aiProfile: effectiveProfile.aiProfile,
      resources: { silver: 300, elixirs: 2, reputation: genius ? 110 : 35 },
      facilities: { trainingGround: 1, library: 1, apothecary: 0, escortAgency: 0 },
      ownedArtIds: [...artIds],
      relations: {}
    };

    char.sectId = sectId;
    char.role = ROLE_BY_ORG[effectiveProfile.orgType];
    char.timeline.joinYear = year;

    if (!region.controllerSectId) {
      region.controllerSectId = sectId;
    }
    region.wilderness = Math.max(0, region.wilderness - 18);

    spawnDisciplesForSect(state, state.sects[sectId], 3);

    pushEvent(state, events, {
      type: "sect_founded",
      importance: 3,
      refs: { sectIds: [sectId], charIds: [char.id], artIds },
      outcome: { orgType: effectiveProfile.orgType, regionId, sectName, foundedByGenius: genius },
      narrative: `${cal} ${year}년 ${SEASONS[state.meta.season]}, ${region.name}에서 ${genius ? "불세출의 천재 " : ""}${fullName(char)}이(가) '${sectName}'(${getOrgLabel(state, effectiveProfile.orgType)})을(를) 개창했다.`
    });

    break;
  }
}

// ---------------------------------------------------------
// 4. 세력 성장 · 위상 절대 심사 · 강등 · 분파 · 멸문
// ---------------------------------------------------------
function processSectLifecycle(state, events) {
  const year = state.meta.worldYear;
  const cal = getCal(state);
  const yearCap = getYearRealmCap(year);
  const ord = getOrderTemplates(state);

  for (const sect of Object.values(state.sects || {})) {
    if (sect.status !== "active") continue;

    const ms = ensureSectMilestones(sect);
    const members = getActiveMembers(state, sect.id);

    if (members.length === 0) {
      extinguishSect(state, sect, "후계 단절", events);
      continue;
    }

    const sortedRanks = members.map((m) => m.realm.rankIndex).sort((a, b) => b - a);
    const topRank = sortedRanks[0] ?? 0;
    const secondRank = sortedRanks[1] ?? 0;
    const hasActiveGenius = members.some((m) => isCenturyGenius(m));
    const isSupreme = Boolean(state.world?.supremeSect?.active && state.world.supremeSect.sectId === sect.id);

    if (topRank >= ms.peakRankAchieved) {
      ms.peakRankAchieved = topRank;
      ms.peakAchievedYear = year;
    }
    if (hasActiveGenius) {
      ms.geniusFastTrackUntil = Math.max(ms.geniusFastTrackUntil, year + 20);
    }

    if (!sect.isPlayer) {
      sect.resources.silver += 42 + sect.tier * 32 - members.length * 9;

      const passiveCap = PASSIVE_REP_CAP_BY_TIER[sect.tier] ?? 170;
      const expectedTopRank = Math.min(yearCap, 2 + Math.floor(sect.tier * 0.7));

      if (year - sect.foundedYear >= 25 && topRank < expectedTopRank && !hasActiveGenius && !isSupreme) {
        sect.resources.reputation = Math.max(15, sect.resources.reputation - 4);
      } else if (sect.resources.reputation < passiveCap) {
        const gain = Math.max(1, Math.floor(members.length / 3));
        sect.resources.reputation = Math.min(passiveCap, sect.resources.reputation + gain);
      }

      const maxCap = 4 + sect.tier * 2;
      if (members.length < maxCap && sect.resources.silver > 140 && Math.random() < 0.28) {
        spawnDisciplesForSect(state, sect, 1);
      }

      if (sect.resources.silver < -220 && members.length <= 2 && !isSupreme && Math.random() < 0.22) {
        extinguishSect(state, sect, "재정 파탄과 세력 쇠퇴", events);
        continue;
      }
    }

    const longevity = Math.max(0, year - sect.foundedYear);
    const longevityScore = Math.min(120, longevity * 2);
    const legacyCount = getSectLegacies(state, sect.id).length;
    const hasEvolvedArt = sect.ownedArtIds.some((id) => (state.martialArts?.[id]?.evolution?.generation || 1) >= 2);
    const geniusPrestigeBonus = hasActiveGenius ? 120 : 0;
    const supremeBonus = isSupreme ? 200 : 0;

    sect.historyScore = Math.floor(
      longevityScore +
        Math.min(100, sect.lineage.generationCount * 18) +
        sect.resources.reputation * 0.55 +
        topRank * 55 +
        secondRank * 24 +
        sect.ownedArtIds.length * 16 +
        legacyCount * 16 +
        ms.majorFeats * 90 +
        geniusPrestigeBonus +
        supremeBonus
    );

    if (state.meta.season === 1) {
      const prevTier = sect.tier;
      const evaluatedTier = evaluateSectTier(state, sect, {
        longevity,
        memberCount: members.length,
        topRank,
        hasEvolvedArt,
        hasActiveGenius
      });

      if (evaluatedTier > prevTier) {
        sect.tier = hasActiveGenius ? Math.min(4, prevTier + 2, evaluatedTier) : prevTier + 1;
        ms.lowActivityYears = 0;

        if (sect.tier >= 2) {
          const fastNote = hasActiveGenius ? " 불세출의 천재가 이끈 경이로운 도약이었다." : "";
          pushEvent(state, events, {
            type: "sect_tier_up",
            importance: sect.tier >= 3 ? 3 : 2,
            refs: { sectIds: [sect.id] },
            outcome: { prevTier, newTier: sect.tier, tierName: TIER_NAMES[sect.tier], fastTracked: hasActiveGenius },
            narrative: `${cal} ${year}년 봄, ${sect.name}의 위상이 '${TIER_NAMES[sect.tier]}'(으)로 격상되었다.${fastNote}`
          });
        }
      } else if (evaluatedTier < prevTier && prevTier >= 2 && !isSupreme) {
        const req = TIER_REQUIREMENTS[prevTier];
        const clearlyDeclined =
          topRank < req.reqRank - 1 && sect.historyScore < req.score * 0.78 && !hasActiveGenius;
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

    // 가문(세가) 호칭 격상 (차원별 고유 접미사 적용)
    const clanSuffix = ord.clanElevationSuffix || "벌족";
    if (
      sect.orgType === "세가" &&
      sect.tier >= 2 &&
      (sect.lineage.generationCount >= 2 || longevity >= 20) &&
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

    if (!sect.isPlayer && (sect.orgType === "문파" || sect.orgType === "교단")) {
      tryTriggerSchism(state, sect, members, events);
    }
  }
}

function evaluateSectTier(state, sect, ctx) {
  const year = state.meta.worldYear;
  const ms = ensureSectMilestones(sect);
  const fastTrack = ctx.hasActiveGenius || year <= (ms.geniusFastTrackUntil || 0);

  const effectivePeakRank =
    year - (ms.peakAchievedYear || 0) <= 25
      ? Math.max(ctx.topRank, ms.peakRankAchieved || 0)
      : ctx.topRank;

  for (let tier = 4; tier >= 1; tier--) {
    const req = TIER_REQUIREMENTS[tier];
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

function tryTriggerSchism(state, sect, members, events) {
  if (getActiveSects(state).length >= BALANCE_CONFIG.maxActiveSects) return;
  if (sect.tier < 1 || members.length < 5) return;

  const rebel = members.find(
    (m) =>
      m.id !== sect.leaderId &&
      !isCenturyGenius(m) &&
      m.realm.rankIndex >= 2 &&
      m.ambition >= 74 &&
      getAge(state, m) >= 26
  );
  if (!rebel || Math.random() > 0.055) return;

  const year = state.meta.worldYear;
  const cal = getCal(state);
  const pool = getPool(state);
  const branchId = nextId(state, "sect");
  const usedNames = new Set(Object.values(state.sects || {}).map((s) => s.name));
  const baseRoot = sect.name.replace(/^[가-힣]{1,2}씨\s+/, "");
  let branchName = `${pick(pool.sectPrefixes)}${baseRoot}`;
  if (usedNames.has(branchName)) {
    branchName = `${rebel.familyName}파 ${baseRoot}`;
  }

  const carriedArts = sect.ownedArtIds.slice(0, Math.max(1, Math.ceil(sect.ownedArtIds.length / 2)));
  const branchAlignment = sect.alignment === "정파" && rebel.ambition >= 92 ? "사파" : sect.alignment;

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
    lineage: {
      founderId: rebel.id,
      parentSectId: sect.id,
      surname: null,
      generationCount: 1
    },
    milestones: {
      peakRankAchieved: rebel.realm.rankIndex,
      peakAchievedYear: year,
      majorFeats: 0,
      geniusFastTrackUntil: 0,
      lowActivityYears: 0
    },
    historyScore: Math.floor(sect.historyScore * 0.35),
    leaderId: rebel.id,
    aiProfile: "세력확장형",
    resources: { silver: Math.floor(sect.resources.silver * 0.25), elixirs: 1, reputation: 50 },
    facilities: { trainingGround: 1, library: 1, apothecary: 0, escortAgency: 0 },
    ownedArtIds: carriedArts,
    relations: { [sect.id]: -55 }
  };

  sect.relations[branchId] = -55;
  sect.resources.silver = Math.floor(sect.resources.silver * 0.75);

  rebel.sectId = branchId;
  rebel.role = ROLE_BY_ORG[sect.orgType];
  const followers = members
    .filter((m) => m.id !== sect.leaderId && m.id !== rebel.id)
    .slice(0, 2);
  for (const f of followers) {
    f.sectId = branchId;
    f.role = "내문제자";
  }

  pushEvent(state, events, {
    type: "sect_schism",
    importance: 3,
    refs: { sectIds: [sect.id, branchId], charIds: [rebel.id], artIds: carriedArts },
    outcome: { parentSectId: sect.id, branchSectId: branchId },
    narrative: `${cal} ${year}년 ${SEASONS[state.meta.season]}, ${sect.name}의 고수 ${fullName(rebel)}이(가) 무공 노선 갈등 끝에 제자들을 이끌고 '${branchName}'으로 분파했다.`
  });
}

function extinguishSect(state, sect, reason, events) {
  const year = state.meta.worldYear;
  const cal = getCal(state);
  sect.status = "extinct";
  sect.extinctYear = year;

  const region = state.world.regions?.[sect.regionId];
  if (region && region.controllerSectId === sect.id) {
    region.controllerSectId = null;
    region.wilderness = Math.min(100, region.wilderness + 25);
  }

  pushEvent(state, events, {
    type: "sect_extinct",
    importance: 3,
    refs: { sectIds: [sect.id], artIds: sect.ownedArtIds },
    outcome: { reason, lostArtCount: sect.ownedArtIds.length },
    narrative: `${cal} ${year}년 ${SEASONS[state.meta.season]}, ${sect.name}이(가) ${reason}(으)로 끝내 멸문했다. 소장 비급들은 세간 어딘가로 흩어졌다.`
  });
}

// ---------------------------------------------------------
// 5. 시대 전환 및 차원별 동적 천하 호칭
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

  // (A) 혈족·세가 계보
  const qualifiedClans = activeSects
    .filter((s) => s.orgType === "세가" && s.tier >= 2 && year - s.foundedYear >= 16)
    .sort((a, b) => b.tier - a.tier || b.historyScore - a.historyScore);

  if (qualifiedClans.length >= 5) {
    upsertNamedOrder(state, events, {
      key: "clan_order",
      title: ord.clanTier2,
      orgType: "세가",
      memberSectIds: qualifiedClans.slice(0, 5).map((s) => s.id)
    });
  } else if (qualifiedClans.length >= 3) {
    upsertNamedOrder(state, events, {
      key: "clan_order",
      title: ord.clanTier1,
      orgType: "세가",
      memberSectIds: qualifiedClans.slice(0, 3).map((s) => s.id)
    });
  }

  // (B) 종문·결사 계보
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
      memberSectIds: [
        ...qualifiedSects.slice(0, 9).map((s) => s.id),
        qualifiedGangs[0].id
      ]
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
  if (!changed) {
    existing.lastUpdatedYear = year;
    return;
  }

  const prevTitle = existing.title;
  const entered = memberSectIds.filter((id) => !prevSet.has(id)).map((id) => state.sects[id]?.name).filter(Boolean);
  const exited = existing.memberSectIds
    .filter((id) => !memberSectIds.includes(id))
    .map((id) => state.sects[id]?.name)
    .filter(Boolean);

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

// ---------------------------------------------------------
// 유틸리티 · 무공 생성 · 제자 충원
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

function createSignatureArt(state, founder, sectId) {
  const pool = getPool(state);
  const artId = nextId(state, "art");
  const categories = ["검법", "도법", "장법", "창법", "암기", "심법"];
  const category = pick(categories);
  const preset = CATEGORY_MATCHUP_PRESET[category] || { counterTags: [], weakTags: [] };

  state.martialArts[artId] = {
    id: artId,
    name: `${pick(pool.sectPrefixes)}${pick(pool.sectCores)}${category}`,
    category,
    rankIndex: Math.max(1, founder.realm.rankIndex),
    originSectId: sectId,
    creatorId: founder.id,
    createdYear: state.meta.worldYear,
    evolution: { parentArtId: null, generation: 1, keywords: ["개파", category] },
    combat: {
      powerCoef: Number((1.05 + founder.realm.rankIndex * 0.12).toFixed(2)),
      qiCost: 12,
      counterTags: [...preset.counterTags],
      weakTags: [...preset.weakTags]
    },
    lore: {
      summary: `${fullName(founder)}이(가) 정립한 ${category} 계열 무학.`,
      moves: ["초식", "중식", "종식"]
    }
  };
  founder.learnedArts[artId] = { mastery: 75, equipped: true };
  return artId;
}

function createEvolvedNpcArt(state, creator, sect, isGenius = false) {
  const pool = getPool(state);
  const parentId = sect.ownedArtIds[sect.ownedArtIds.length - 1] || null;
  const parent = parentId ? state.martialArts[parentId] : null;
  const category = parent?.category || getPrimaryArtCategory(state, creator);
  const preset = CATEGORY_MATCHUP_PRESET[category] || { counterTags: [], weakTags: [] };
  const gen = (parent?.evolution?.generation || 1) + 1;

  const artId = nextId(state, "art");
  const name = isGenius
    ? `${pick(pool.sectPrefixes)}${pick(pool.sectCores)}천절${category.slice(0, 1)}결`
    : `${pick(pool.sectPrefixes)}${pick(pool.sectCores)}절학${category.slice(0, 1)}결`;

  state.martialArts[artId] = {
    id: artId,
    name,
    category,
    rankIndex: creator.realm.rankIndex,
    originSectId: sect.id,
    creatorId: creator.id,
    createdYear: state.meta.worldYear,
    evolution: {
      parentArtId: parent?.id || null,
      generation: gen,
      keywords: [isGenius ? "천재창안" : REALM_NAMES[creator.realm.rankIndex], category]
    },
    combat: {
      powerCoef: Number(clamp((parent?.combat?.powerCoef || 1.15) + (isGenius ? 0.22 : 0.14), 1.1, 2.5).toFixed(2)),
      qiCost: (parent?.combat?.qiCost || 12) + 4,
      counterTags: [...preset.counterTags],
      weakTags: [...preset.weakTags]
    },
    lore: {
      summary: `${sect.name}의 ${isGenius ? "불세출의 천재 " : ""}${fullName(creator)}이(가) ${REALM_NAMES[creator.realm.rankIndex]}의 깨달음으로 완성한 진전 절학.`,
      moves: ["제1초", "제2초", "절정종식"]
    }
  };

  sect.ownedArtIds.push(artId);
  creator.learnedArts[artId] = { mastery: isGenius ? 80 : 65, equipped: true };
  return artId;
}

function getPrimaryArtCategory(state, char) {
  const artIds = Object.keys(char.learnedArts || {});
  if (artIds.length === 0) return "심법";
  return state.martialArts?.[artIds[0]]?.category || "심법";
}

function spawnDisciplesForSect(state, sect, count) {
  const year = state.meta.worldYear;
  const pool = getPool(state);

  for (let i = 0; i < count; i++) {
    const id = nextId(state, "char");
    const familyName =
      sect.orgType === "세가" && sect.lineage?.surname
        ? sect.lineage.surname
        : pick(pool.commonSurnames);
    const givenName = pick(pool.givenSyllables) + pick(pool.givenSyllables);
    const age = 15 + Math.floor(Math.random() * 7);

    const isGifted = Math.random() < 0.04 + (sect.tier || 0) * 0.015;
    const bestArtId = sect.ownedArtIds[sect.ownedArtIds.length - 1] || sect.ownedArtIds[0];

    state.characters[id] = {
      id,
      familyName,
      givenName,
      title: null,
      sectId: sect.id,
      origin: sect.orgType === "세가" ? "가문혈통" : "문파입문",
      role: "내문제자",
      status: "active",
      talentTier: isGifted ? "prodigy" : "normal",
      ambition: 32 + Math.floor(Math.random() * 64),
      timeline: { birthYear: year - age, joinYear: year, deathYear: null },
      family: { parentIds: [], childrenIds: [] },
      realm: { rankIndex: 0, exp: Math.floor(Math.random() * 35), bottleneck: false },
      stats: {
        physique: (isGifted ? 62 : 42) + Math.floor(Math.random() * 28),
        insight: (isGifted ? 74 : 44) + Math.floor(Math.random() * 26),
        mind: (isGifted ? 62 : 44) + Math.floor(Math.random() * 26),
        hp: 100,
        maxHp: 100
      },
      traits: isGifted ? ["기재"] : [],
      learnedArts: bestArtId ? { [bestArtId]: { mastery: 18, equipped: true } } : {},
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
