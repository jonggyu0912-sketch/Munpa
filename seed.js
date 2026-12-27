// seed.js
import {
  MARTIAL_ART_CATEGORIES,
  STYLE_TAGS,
  ELEMENT_TAGS,
  getCategoryPreset,
  normalizeArtCategory,
  rollTalentGrade,
  rollConstitution,
  calculateSectHistoryBreakdown
} from "./realmRules.js";
import {
  generateMartialArtName,
  generateArtMoves,
  sanitizeArtName
} from "./naming.js";

const VALID_ORG_TYPES = ["문파", "세가", "방파", "교단"];
const VALID_ALIGNMENTS = ["정파", "중립", "사파", "마교"];

const ROLE_BY_ORG = {
  문파: "장문인",
  세가: "가주",
  방파: "방주",
  교단: "교주"
};

const ALT_DIMENSION_PRESETS = [
  {
    name: "적월무림",
    concept: "붉은 달빛 아래 고대 검기가 깨어난 황야의 무림",
    calendarName: "적월력",
    alignmentLabels: { 정파: "성도", 중립: "관조", 사파: "방랑", 마교: "월식" },
    orgLabels: { 문파: "종문", 세가: "혈족", 방파: "결사", 교단: "교파" }
  },
  {
    name: "창해강호",
    concept: "끝없는 군도와 해협을 무대로 무인들이 패권을 다투는 해양 무림",
    calendarName: "창해력",
    alignmentLabels: { 정파: "조류", 중립: "표류", 사파: "격랑", 마교: "심해" },
    orgLabels: { 문파: "도장", 세가: "가문", 방파: "선단", 교단: "신전" }
  },
  {
    name: "운해천계",
    concept: "구름 위 고원과 협곡에 세워진 선협풍의 고원 무림",
    calendarName: "운기력",
    alignmentLabels: { 정파: "청명", 중립: "은둔", 사파: "흑풍", 마교: "적야" },
    orgLabels: { 문파: "선종", 세가: "벌족", 방파: "연맹", 교단: "마전" }
  },
  {
    name: "현철대륙",
    concept: "기이한 병기와 내공 단련이 극에 달한 전란의 이차원 무림",
    calendarName: "현철력",
    alignmentLabels: { 정파: "질서", 중립: "실리", 사파: "패도", 마교: "혼돈" },
    orgLabels: { 문파: "학파", 세가: "명가", 방파: "상단", 교단: "성교" }
  }
];

const ALT_ORDER_PRESETS = [
  { clanTier1: "삼대혈족", clanTier2: "오대벌족", clanElevationSuffix: "벌족", sectTier1: "오대종문", sectTier2: "팔황일각" },
  { clanTier1: "삼대명가", clanTier2: "육대성씨", clanElevationSuffix: "명가", sectTier1: "사대도장", sectTier2: "구천일련" },
  { clanTier1: "삼대가주", clanTier2: "오대군벌", clanElevationSuffix: "군벌", sectTier1: "오대학파", sectTier2: "칠성삼맹" }
];

const ALT_CRISIS_PRESETS = [
  {
    demonicRiseTitle: "심연교단 봉기",
    demonicCultName: "흑월신전",
    demonicBossFamily: "묵",
    demonicBossGiven: "천야",
    demonicBossTitle: "흑월주",
    demonicArtName: "월식단혼도",
    allianceName: "중주연합",
    factionWarTitle: "양극패권전",
    orthodoxLeagueName: "성도동맹",
    unorthodoxLeagueName: "격랑패련"
  },
  {
    demonicRiseTitle: "적성대란",
    demonicCultName: "적성마전",
    demonicBossFamily: "설",
    demonicBossGiven: "무영",
    demonicBossTitle: "적성군",
    demonicArtName: "성화멸절장",
    allianceName: "천하수호맹",
    factionWarTitle: "질서혼돈전",
    orthodoxLeagueName: "청명연맹",
    unorthodoxLeagueName: "흑풍결사"
  }
];

const REGION_SLOTS = [
  { id: "reg_01", x: 52, y: 46 }, { id: "reg_02", x: 38, y: 44 },
  { id: "reg_03", x: 68, y: 40 }, { id: "reg_04", x: 50, y: 31 },
  { id: "reg_05", x: 63, y: 24 }, { id: "reg_06", x: 65, y: 56 },
  { id: "reg_07", x: 78, y: 54 }, { id: "reg_08", x: 75, y: 69 },
  { id: "reg_09", x: 53, y: 61 }, { id: "reg_10", x: 52, y: 76 },
  { id: "reg_11", x: 33, y: 64 }, { id: "reg_12", x: 68, y: 81 },
  { id: "reg_13", x: 24, y: 38 }, { id: "reg_14", x: 14, y: 28 }
];

const ALT_REGION_NAMES = [
  "중주원", "적사령", "청옥협", "은하벌", "창해안", "운무곡", "현철령",
  "벽람주", "낙성원", "빙하곡", "금강평", "흑수만", "적송림", "황혼령",
  "자운봉", "백로도", "심연협", "고월평", "뇌전산", "비취만"
];

const ALT_NAMING_POOL = {
  clanSurnames: ["단", "설", "묵", "연", "구", "곽", "엄", "변", "추", "봉", "하", "위", "노", "민"],
  commonSurnames: ["진", "소", "여", "우", "기", "도", "윤", "서", "임", "한", "조", "백", "현", "운"],
  givenSyllables: ["랑", "설", "현", "묵", "연", "청", "벽", "휘", "진", "령", "광", "운", "율", "하", "결", "담"],
  sectPrefixes: ["적", "벽", "창", "은", "흑", "낙", "성", "월", "운", "빙", "금", "현", "태", "자"],
  sectCores: ["월", "해", "성", "연", "림", "봉", "협", "원", "강", "곡", "설", "야", "명", "뢰"]
};

const TRAIT_POOL = [
  "강직함", "고고함", "지략가", "실리주의", "쾌검선호", "내공중시",
  "유강겸제", "냉혹함", "호탕함", "신중함", "의협심", "집념", "자유분방", "은둔성향"
];

const STARTER_WEAPON_CATS = ["검법", "도법", "창법", "봉·곤법", "권법", "장법", "지·조법", "각·퇴법"];

function nextId(state, prefix) {
  state.meta.seq += 1;
  return `${prefix}_${String(state.meta.seq).padStart(4, "0")}`;
}

function pick(arr) {
  return arr[Math.floor(Math.random() * arr.length)];
}

function shuffle(arr) {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function randInt(min, max) {
  return min + Math.floor(Math.random() * (max - min + 1));
}

function pickElementForCategory(category) {
  if (category === "독공") return "독";
  if (category === "속성기공") return pick(["음", "양", "뢰"]);
  return Math.random() < 0.72 ? "무" : pick(["음", "양", "뢰"]);
}

function randomGivenName(syllables) {
  const s1 = pick(syllables);
  const s2 = pick(syllables);
  return Math.random() < 0.2 ? s1 : `${s1}${s2}`;
}

function buildRandomSectName(orgType, familyName, pool) {
  const pre = pick(pool.sectPrefixes);
  const core = pick(pool.sectCores);
  if (orgType === "세가") return `${familyName}${pick(["장", "원", "가"])}`;
  if (orgType === "방파") return `${pre}${core}${pick(["방", "련", "회"])}`;
  if (orgType === "교단") return `${pre}${core}${pick(["교", "전", "궁"])}`;
  return `${pre}${core}${pick(["문", "종", "각"])}`;
}

function createStarterCommissions(state, startRegionId) {
  const regName = state.world.regions[startRegionId]?.name || "중주";
  return [
    {
      id: nextId(state, "comm"),
      title: `${regName} 산중 약초 채집`,
      type: "herb",
      regionId: startRegionId,
      reqRank: 0,
      targetPower: 165,
      silverReward: 24,
      repReward: 0,
      herbReward: 2,
      intelReward: 1,
      riskLevel: "낮음",
      dilemmaType: "herb_poacher",
      completed: false
    },
    {
      id: nextId(state, "comm"),
      title: `${regName} 영세 상단 호위`,
      type: "escort",
      regionId: startRegionId,
      reqRank: 0,
      targetPower: 240,
      silverReward: 52,
      repReward: 2,
      herbReward: 0,
      intelReward: 1,
      riskLevel: "보통",
      dilemmaType: "bandit_bribe",
      completed: false
    },
    {
      id: nextId(state, "comm"),
      title: `${regName} 실종 상인 수색`,
      type: "search",
      regionId: startRegionId,
      reqRank: 0,
      targetPower: 210,
      silverReward: 38,
      repReward: 2,
      herbReward: 1,
      intelReward: 2,
      riskLevel: "보통",
      dilemmaType: "hidden_cache",
      completed: false
    },
    {
      id: nextId(state, "comm"),
      title: `${regName} 외곽 흑도 산적 토벌`,
      type: "bandit",
      regionId: startRegionId,
      reqRank: 1,
      targetPower: 350,
      silverReward: 82,
      repReward: 7,
      herbReward: 1,
      intelReward: 1,
      riskLevel: "높음",
      dilemmaType: "captive_mercy",
      completed: false
    }
  ];
}

// =========================================================
// 1. 강호력 1년 이차원 무림 초기 상태 생성 (스키마 v5)
// =========================================================
export function createInitialState(options = {}) {
  const dim = structuredClone(pick(ALT_DIMENSION_PRESETS));
  const orderTemplates = { ...pick(ALT_ORDER_PRESETS) };
  const crisisTemplates = { ...pick(ALT_CRISIS_PRESETS) };
  const namingPool = structuredClone(ALT_NAMING_POOL);

  const state = {
    meta: {
      schemaVersion: 5,
      seq: 0,
      savedAt: new Date().toISOString(),
      worldYear: 1,
      season: 1,
      turn: 1,
      playerSectId: null
    },
    world: {
      dimension: dim,
      orderTemplates,
      crisisTemplates,
      namingPool,
      era: {
        index: 0,
        name: "무림태동기",
        startedYear: 1
      },
      regions: {},
      ruins: {},
      commissions: [],
      namedOrders: [],
      coalitions: [],
      rankings: [],
      tournaments: {
        lastHeldYear: 0,
        pending: null,
        history: []
      },
      pendingSecretRealm: null,
      pendingDiplomacy: null,
      pendingSuccession: null,
      pendingSectEvent: null,
      pendingCommissionDilemma: null,
      // v5 양방향 외교 · 경매장 · 조정 · 살수문
      pendingEnvoy: null,
      lastEnvoyTurn: 0,
      pendingAuction: null,
      lastAuctionYear: 0,
      pendingCourt: null,
      lastCourtYear: 0,
      pendingAssassin: null,
      lastAssassinTurn: 0,
      activeCrisis: null,
      crisisHistory: [],
      lastGeniusYear: -30,
      lastNaturalRealmYear: null,
      supremeSect: null
    },
    sects: {},
    characters: {},
    martialArts: {},
    legacies: {},
    relics: {},
    gears: {}, // v5 개인 장착 신병 · 보갑 · 영물
    chronicle: []
  };

  // 1) 이차원 14개 거점 랜덤 생성
  const pickedRegionNames = shuffle(ALT_REGION_NAMES).slice(0, REGION_SLOTS.length);
  REGION_SLOTS.forEach((slot, idx) => {
    state.world.regions[slot.id] = {
      name: pickedRegionNames[idx],
      x: Math.max(10, Math.min(90, slot.x + randInt(-3, 3))),
      y: Math.max(14, Math.min(86, slot.y + randInt(-3, 3))),
      controllerSectId: null,
      wilderness: randInt(72, 95),
      talentPool: randInt(52, 74)
    };
  });

  // 2) 플레이어 초막 문파 · 개파조사(일류) · 1세대 원전 외공(이류) & 심법(삼류) · 1대제자 2명
  const orgType = VALID_ORG_TYPES.includes(options.orgType) ? options.orgType : pick(VALID_ORG_TYPES);
  const alignment = VALID_ALIGNMENTS.includes(options.alignment) ? options.alignment : pick(VALID_ALIGNMENTS);
  const startRegionId = state.world.regions[options.regionId] ? options.regionId : pick(Object.keys(state.world.regions));

  const founderFamilyName =
    options.founderFamilyName?.trim() ||
    pick(orgType === "세가" ? namingPool.clanSurnames : namingPool.commonSurnames);
  const founderGivenName = options.founderGivenName?.trim() || randomGivenName(namingPool.givenSyllables);
  const sectName = options.sectName?.trim() || buildRandomSectName(orgType, founderFamilyName, namingPool);

  const starterArtCategory = options.starterArtCategory
    ? normalizeArtCategory(options.starterArtCategory)
    : pick(STARTER_WEAPON_CATS);
  const starterPreset = getCategoryPreset(starterArtCategory);
  const starterElement = pickElementForCategory(starterPreset.category);
  const usedArtNames = new Set();

  const starterArtName = options.starterArtName?.trim()
    ? sanitizeArtName(options.starterArtName.trim())
    : generateMartialArtName({
        category: starterPreset.category,
        styleTag: starterPreset.defaultStyle,
        element: starterElement,
        rankIndex: 1,
        pool: namingPool,
        usedNames: usedArtNames
      });
  usedArtNames.add(starterArtName);

  const innerArtName = generateMartialArtName({
    category: "내가심법",
    styleTag: "유",
    element: "무",
    rankIndex: 0,
    pool: namingPool,
    usedNames: usedArtNames
  });
  usedArtNames.add(innerArtName);

  const playerSectId = nextId(state, "sect");
  const founderId = nextId(state, "char");
  const starterArtId = nextId(state, "art");
  const innerArtId = nextId(state, "art");

  state.meta.playerSectId = playerSectId;

  // 개파 주력 외공 (이류급)
  state.martialArts[starterArtId] = {
    id: starterArtId,
    name: starterArtName,
    category: starterPreset.category,
    styleTag: starterPreset.defaultStyle,
    element: starterElement,
    rankIndex: 1,
    integrity: "intact",
    isForbidden: false,
    forbiddenType: null,
    discoveredByWorld: false,
    originSectId: playerSectId,
    creatorId: founderId,
    createdYear: 1,
    evolution: {
      parentArtId: null,
      generation: 1,
      keywords: [starterPreset.defaultStyle, starterPreset.category],
      schismDoctrine: null
    },
    combat: {
      powerCoef: 1.12,
      qiCost: 10,
      counterTags: starterPreset.counterTags,
      weakTags: starterPreset.weakTags
    },
    lore: {
      summary: `${founderFamilyName}${founderGivenName}이(가) ${dim.name}에서 문파의 기틀로 정립한 독자 ${starterPreset.category}.`,
      moves: generateArtMoves({
        artName: starterArtName,
        category: starterPreset.category,
        styleTag: starterPreset.defaultStyle,
        element: starterElement,
        count: 3
      })
    },
    enlightenmentNotes: []
  };

  // 기초 토납 심법 (삼류급 — 정통 무협 명칭 적용)
  const innerPreset = getCategoryPreset("내가심법");
  state.martialArts[innerArtId] = {
    id: innerArtId,
    name: innerArtName,
    category: "내가심법",
    styleTag: "유",
    element: "무",
    rankIndex: 0,
    integrity: "intact",
    isForbidden: false,
    forbiddenType: null,
    discoveredByWorld: false,
    originSectId: playerSectId,
    creatorId: founderId,
    createdYear: 1,
    evolution: {
      parentArtId: null,
      generation: 1,
      keywords: ["정심", "내가심법"],
      schismDoctrine: null
    },
    combat: {
      powerCoef: 1.02,
      qiCost: 6,
      counterTags: innerPreset.counterTags,
      weakTags: innerPreset.weakTags
    },
    lore: {
      summary: "초막 시절부터 제자들의 단전과 경맥을 다스리기 위해 구전되어 온 정통 토납 심결.",
      moves: generateArtMoves({
        artName: innerArtName,
        category: "내가심법",
        styleTag: "유",
        element: "무",
        count: 3
      })
    },
    enlightenmentNotes: []
  };

  state.sects[playerSectId] = {
    id: playerSectId,
    name: sectName,
    orgType,
    alignment,
    tier: 0,
    status: "active",
    isPlayer: true,
    regionId: startRegionId,
    foundedYear: 1,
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
    nextJoinOrder: 4,
    commissionsDoneThisTurn: 0,
    schismDoctrine: null,
    lineage: {
      founderId,
      parentSectId: null,
      surname: orgType === "세가" ? founderFamilyName : null,
      generationCount: 1
    },
    milestones: {
      peakRankAchieved: 2,
      peakAchievedYear: 1,
      majorFeats: 0,
      geniusFastTrackUntil: 0,
      lowActivityYears: 0
    },
    historyScore: 0,
    leaderId: founderId,
    aiProfile: "플레이어",
    resources: { silver: 160, pills: 0, elixirs: 0, herbs: 2, intel: 0, reputation: 12 },
    facilities: { trainingGround: 1, library: 1, apothecary: 0, escortAgency: 0 },
    ownedArtIds: [starterArtId, innerArtId],
    relations: {},
    lastApprenticeYear: 0,
    lastJointTrainingYear: 0,
    lastExchangeYear: 0
  };

  const founderTraits = shuffle(TRAIT_POOL).slice(0, 2);
  const founderTalent = rollTalentGrade({ minGradeIdx: 2, allowCentury: false });
  state.characters[founderId] = {
    id: founderId,
    familyName: founderFamilyName,
    givenName: founderGivenName,
    title: null,
    sectId: playerSectId,
    origin: "개파조사",
    role: ROLE_BY_ORG[orgType] || "장문인",
    status: "active",
    recruitType: "founder",
    absGen: 0,
    joinOrder: 1,
    loyalty: 100,
    masterId: null,
    activity: null,
    talentGrade: founderTalent,
    talentTier: founderTalent === "prodigy" ? "prodigy" : "normal",
    constitution: rollConstitution({ chance: 0.08 }),
    fortune: randInt(48, 80),
    ambition: randInt(76, 92),
    innerDemon: 0,
    winStreak: 0,
    gearIds: [],
    timeline: { birthYear: 1 - randInt(26, 34), joinYear: 1, deathYear: null },
    family: { parentIds: [], childrenIds: [] },
    realm: { rankIndex: 2, exp: 5, bottleneck: false, bottleneckTurns: 0, seclusionBonus: 0, limitBreakCount: 0 },
    stats: {
      physique: randInt(64, 78),
      insight: randInt(68, 82),
      mind: randInt(66, 80),
      hp: 100,
      maxHp: 100
    },
    agingDecay: 0,
    feats: { duelsWon: 0, commissionsDone: 0, nemesisKilled: 0 },
    traits: ["개파조사", ...founderTraits],
    learnedArts: {
      [starterArtId]: { mastery: 76, equipped: true, awakened: false },
      [innerArtId]: { mastery: 70, equipped: true, awakened: false }
    },
    primaryArtId: starterArtId,
    bonds: {},
    enlightenmentLogs: [],
    mentorLegacyId: null
  };

  // 초기 1대제자 2명 (대사형 joinOrder 2, 이사형 joinOrder 3)
  const starterDiscipleIds = [];
  for (let i = 0; i < 2; i++) {
    const dId = nextId(state, "char");
    starterDiscipleIds.push(dId);
    const fam = orgType === "세가" ? founderFamilyName : pick(namingPool.commonSurnames);
    const tGrade = rollTalentGrade({ minGradeIdx: i === 0 ? 1 : 0, allowCentury: false });
    const con = rollConstitution({ chance: 0.06 });

    state.characters[dId] = {
      id: dId,
      familyName: fam,
      givenName: randomGivenName(namingPool.givenSyllables),
      title: null,
      sectId: playerSectId,
      origin: orgType === "세가" ? "가문혈통" : "어린입문생",
      role: "내문제자",
      status: "active",
      recruitType: orgType === "세가" ? "bloodline" : "disciple",
      absGen: 1,
      joinOrder: 2 + i,
      loyalty: randInt(84, 94),
      masterId: founderId,
      activity: null,
      talentGrade: tGrade,
      talentTier: tGrade === "prodigy" ? "prodigy" : "normal",
      constitution: con,
      fortune: randInt(32, 78),
      ambition: randInt(34, 66),
      innerDemon: 0,
      winStreak: 0,
      gearIds: [],
      timeline: { birthYear: 1 - randInt(13, 16), joinYear: 1, deathYear: null },
      family: { parentIds: [], childrenIds: [] },
      realm: { rankIndex: 0, exp: randInt(3, 12), bottleneck: false, bottleneckTurns: 0, seclusionBonus: 0, limitBreakCount: 0 },
      stats: {
        physique: randInt(48, 66),
        insight: randInt(52, 72),
        mind: randInt(50, 70),
        hp: con?.id === "yin_block" ? 70 : 95,
        maxHp: con?.id === "yin_block" ? 70 : 95
      },
      agingDecay: 0,
      feats: { duelsWon: 0, commissionsDone: 0, nemesisKilled: 0 },
      traits: [pick(TRAIT_POOL)],
      learnedArts: {
        [starterArtId]: { mastery: 14, equipped: true, awakened: false },
        [innerArtId]: { mastery: 12, equipped: true, awakened: false }
      },
      primaryArtId: starterArtId,
      bonds: {
        [founderId]: { type: "respect", score: 70, reason: "거두어 무공을 가르쳐 준 직속 사부" }
      },
      enlightenmentLogs: [],
      mentorLegacyId: null
    };
  }

  if (starterDiscipleIds.length === 2) {
    const [d1, d2] = starterDiscipleIds;
    state.characters[d1].bonds[d2] = { type: "sworn", score: 52, reason: "초막 시절부터 함께 땀 흘린 동문 사제" };
    state.characters[d2].bonds[d1] = { type: "sworn", score: 52, reason: "입문 초기부터 의지해 온 동문 대사형" };
  }

  // 초기 역사 점수 동기화
  state.sects[playerSectId].historyScore = calculateSectHistoryBreakdown(state, state.sects[playerSectId]).total;

  // 3) 1세대 무소속 무인 15명 완전 랜덤 생성
  const originSlots = [
    "산중은사", "산중은사", "산중은사", "산중은사", "산중은사", "산중은사",
    "지방호족", "지방호족", "지방호족", "지방호족", "지방호족",
    "상단녹림", "상단녹림",
    "이단구도", "이단구도"
  ];
  const clanSurnamesShuffled = shuffle(
    namingPool.clanSurnames.filter((s) => s !== founderFamilyName)
  );
  let clanIdx = 0;

  for (let i = 0; i < originSlots.length; i++) {
    const origin = originSlots[i];
    const charId = nextId(state, "char");
    const familyName =
      origin === "지방호족"
        ? clanSurnamesShuffled[clanIdx++ % clanSurnamesShuffled.length]
        : pick(namingPool.commonSurnames);
    const givenName = randomGivenName(namingPool.givenSyllables);
    const rankIndex = Math.random() < 0.60 ? 2 : 1;
    const age = randInt(23, 37);
    const tGrade = rollTalentGrade({ minGradeIdx: rankIndex >= 2 ? 1 : 0, allowCentury: false });
    const con = rollConstitution({ chance: 0.05 });

    const learnedArts = {};
    let primaryArtId = null;

    if (rankIndex === 2 || Math.random() < 0.65) {
      const artId = nextId(state, "art");
      const cat = pick(MARTIAL_ART_CATEGORIES);
      const preset = getCategoryPreset(cat);
      const artRank = Math.max(0, rankIndex - 1);
      const artStyle = Math.random() < 0.6 ? preset.defaultStyle : pick(STYLE_TAGS);
      const artElem = pickElementForCategory(preset.category);
      const isForbidden = origin === "이단구도" && Math.random() < 0.35;
      const forbiddenType = isForbidden ? pick(["absorb", "blood", "soul"]) : null;

      const artName = generateMartialArtName({
        category: preset.category,
        styleTag: artStyle,
        element: artElem,
        rankIndex: artRank,
        isForbidden,
        forbiddenType,
        pool: namingPool,
        usedNames: usedArtNames
      });
      usedArtNames.add(artName);

      state.martialArts[artId] = {
        id: artId,
        name: artName,
        category: preset.category,
        styleTag: artStyle,
        element: artElem,
        rankIndex: artRank,
        integrity: "intact",
        isForbidden,
        forbiddenType,
        discoveredByWorld: false,
        originSectId: null,
        creatorId: charId,
        createdYear: 1,
        evolution: { parentArtId: null, generation: 1, keywords: [artStyle, preset.category], schismDoctrine: null },
        combat: {
          powerCoef: Number((1.02 + artRank * 0.11 + (isForbidden ? 0.12 : 0)).toFixed(2)),
          qiCost: 10 + artRank * 2,
          counterTags: preset.counterTags,
          weakTags: preset.weakTags
        },
        lore: {
          summary: isForbidden
            ? `${familyName}${givenName}이(가) 금기를 깨고 익혀 온 음산한 마공 ${artName}.`
            : `${familyName}${givenName}이(가) ${dim.name}을(를) 유람하며 정립한 독자 ${preset.category}.`,
          moves: generateArtMoves({
            artName,
            category: preset.category,
            styleTag: artStyle,
            element: artElem,
            isForbidden,
            forbiddenType,
            count: 3
          })
        },
        enlightenmentNotes: []
      };
      learnedArts[artId] = { mastery: randInt(58, 76), equipped: true, awakened: false };
      primaryArtId = artId;
    }

    state.characters[charId] = {
      id: charId,
      familyName,
      givenName,
      title: null,
      sectId: null,
      origin,
      role: "무소속",
      status: "active",
      recruitType: "guest",
      absGen: null,
      joinOrder: null,
      loyalty: randInt(48, 64),
      masterId: null,
      activity: null,
      talentGrade: tGrade,
      talentTier: tGrade === "prodigy" ? "prodigy" : "normal",
      constitution: con,
      fortune: randInt(25, 85),
      ambition: randInt(72, 94),
      innerDemon: origin === "이단구도" ? randInt(10, 26) : 0,
      winStreak: 0,
      gearIds: [],
      timeline: { birthYear: 1 - age, joinYear: null, deathYear: null },
      family: { parentIds: [], childrenIds: [] },
      realm: { rankIndex, exp: randInt(6, 26), bottleneck: false, bottleneckTurns: 0, seclusionBonus: 0, limitBreakCount: 0 },
      stats: {
        physique: randInt(54, 82),
        insight: randInt(56, 84),
        mind: randInt(54, 80),
        hp: 100,
        maxHp: 100
      },
      agingDecay: 0,
      feats: { duelsWon: 0, commissionsDone: 0, nemesisKilled: 0 },
      traits: shuffle(TRAIT_POOL).slice(0, 2),
      learnedArts,
      primaryArtId,
      bonds: {},
      enlightenmentLogs: [],
      mentorLegacyId: null
    };
  }

  // 4) 첫 분기 강호 의뢰 생성
  state.world.commissions = createStarterCommissions(state, startRegionId);

  // 5) 개막 연대기 기록
  const regName = state.world.regions[startRegionId].name;
  state.chronicle.push({
    id: nextId(state, "log_1_1"),
    year: 1,
    season: 1,
    turn: 1,
    type: "world_start",
    importance: 3,
    refs: { sectIds: [playerSectId], charIds: [founderId], artIds: [starterArtId] },
    outcome: { regionId: startRegionId, dimensionName: dim.name },
    narrative: `${dim.calendarName} 1년 봄, '${dim.name}'(${dim.concept})의 태동기. ${regName}의 허름한 초막에서 ${founderFamilyName}${founderGivenName}이(가) 제자 둘을 거두고 '${sectName}'의 기틀을 세웠다.`
  });

  return state;
}

// =========================================================
// 2. Gemini API가 창조한 이차원 청사진을 초기 상태에 안전 반영
// =========================================================
function cleanStr(val, fallback, maxLen = 18) {
  const s = String(val ?? "").trim();
  return s.length >= 1 && s.length <= maxLen ? s : fallback;
}

function cleanArray(arr, fallback, minLen = 4, maxLen = 16) {
  if (!Array.isArray(arr)) return fallback;
  const cleaned = arr.map((x) => String(x || "").trim()).filter((x) => x.length >= 1 && x.length <= 6);
  return cleaned.length >= minLen ? cleaned.slice(0, maxLen) : fallback;
}

export function applyWorldBlueprint(state, bp) {
  if (!bp || typeof bp !== "object") return state;

  if (bp.dimension && typeof bp.dimension === "object") {
    const d = state.world.dimension;
    d.name = cleanStr(bp.dimension.name, d.name, 20);
    d.concept = cleanStr(bp.dimension.concept, d.concept, 80);
    d.calendarName = cleanStr(bp.dimension.calendarName, d.calendarName, 10);

    if (bp.dimension.alignmentLabels && typeof bp.dimension.alignmentLabels === "object") {
      for (const k of VALID_ALIGNMENTS) {
        d.alignmentLabels[k] = cleanStr(bp.dimension.alignmentLabels[k], d.alignmentLabels[k], 8);
      }
    }
    if (bp.dimension.orgLabels && typeof bp.dimension.orgLabels === "object") {
      for (const k of VALID_ORG_TYPES) {
        d.orgLabels[k] = cleanStr(bp.dimension.orgLabels[k], d.orgLabels[k], 8);
      }
    }
  }

  if (bp.orderTemplates && typeof bp.orderTemplates === "object") {
    const o = state.world.orderTemplates;
    o.clanTier1 = cleanStr(bp.orderTemplates.clanTier1, o.clanTier1, 12);
    o.clanTier2 = cleanStr(bp.orderTemplates.clanTier2, o.clanTier2, 12);
    o.clanElevationSuffix = cleanStr(bp.orderTemplates.clanElevationSuffix, o.clanElevationSuffix, 6);
    o.sectTier1 = cleanStr(bp.orderTemplates.sectTier1, o.sectTier1, 12);
    o.sectTier2 = cleanStr(bp.orderTemplates.sectTier2, o.sectTier2, 12);
  }

  if (bp.crisisTemplates && typeof bp.crisisTemplates === "object") {
    const c = state.world.crisisTemplates;
    for (const key of Object.keys(c)) {
      c[key] = cleanStr(bp.crisisTemplates[key], c[key], 18);
    }
  }

  if (bp.namingPool && typeof bp.namingPool === "object") {
    const n = state.world.namingPool;
    n.clanSurnames = cleanArray(bp.namingPool.clanSurnames, n.clanSurnames, 6, 16);
    n.commonSurnames = cleanArray(bp.namingPool.commonSurnames, n.commonSurnames, 6, 16);
    n.givenSyllables = cleanArray(bp.namingPool.givenSyllables, n.givenSyllables, 8, 20);
    n.sectPrefixes = cleanArray(bp.namingPool.sectPrefixes, n.sectPrefixes, 6, 16);
    n.sectCores = cleanArray(bp.namingPool.sectCores, n.sectCores, 6, 16);
  }

  if (Array.isArray(bp.regions) && bp.regions.length > 0) {
    const regKeys = Object.keys(state.world.regions);
    const usedRegNames = new Set();
    regKeys.forEach((k, idx) => {
      const candidate = cleanStr(bp.regions[idx], state.world.regions[k].name, 8);
      if (!usedRegNames.has(candidate)) {
        state.world.regions[k].name = candidate;
        usedRegNames.add(candidate);
      }
    });
  }

  const pSect = state.sects[state.meta.playerSectId];
  const founder = pSect?.leaderId ? state.characters[pSect.leaderId] : null;
  const starterArt = pSect?.ownedArtIds?.[0] ? state.martialArts[pSect.ownedArtIds[0]] : null;
  const disciples = Object.values(state.characters)
    .filter((c) => c.sectId === pSect?.id && c.id !== founder?.id)
    .sort((a, b) => (a.joinOrder || 99) - (b.joinOrder || 99));

  if (bp.playerSect && pSect) {
    const ps = bp.playerSect;
    if (VALID_ORG_TYPES.includes(ps.orgType)) pSect.orgType = ps.orgType;
    if (VALID_ALIGNMENTS.includes(ps.alignment)) pSect.alignment = ps.alignment;
    pSect.name = cleanStr(ps.name, pSect.name, 14);

    if (founder && ps.founder) {
      founder.familyName = cleanStr(ps.founder.familyName, founder.familyName, 4);
      founder.givenName = cleanStr(ps.founder.givenName, founder.givenName, 4);
      founder.role = ROLE_BY_ORG[pSect.orgType] || "장문인";
      if (Array.isArray(ps.founder.traits) && ps.founder.traits.length > 0) {
        founder.traits = ["개파조사", ...ps.founder.traits.map((t) => cleanStr(t, "", 10)).filter(Boolean).slice(0, 2)];
      }
    }

    pSect.lineage.surname = pSect.orgType === "세가" && founder ? founder.familyName : null;

    if (starterArt && ps.starterArt) {
      const sa = ps.starterArt;
      starterArt.name = sanitizeArtName(cleanStr(sa.name, starterArt.name, 14), starterArt.name);
      if (sa.category) {
        const preset = getCategoryPreset(normalizeArtCategory(sa.category));
        starterArt.category = preset.category;
        starterArt.styleTag = STYLE_TAGS.includes(sa.styleTag) ? sa.styleTag : preset.defaultStyle;
        starterArt.element = ELEMENT_TAGS.includes(sa.element) ? sa.element : pickElementForCategory(preset.category);
        starterArt.combat.counterTags = preset.counterTags;
        starterArt.combat.weakTags = preset.weakTags;
        starterArt.evolution.keywords = [starterArt.styleTag, preset.category];
      }
      if (sa.summary) starterArt.lore.summary = cleanStr(sa.summary, starterArt.lore.summary, 120);
      if (Array.isArray(sa.moves) && sa.moves.length >= 2) {
        starterArt.lore.moves = sa.moves.map((m) => cleanStr(m, "", 12)).filter(Boolean).slice(0, 4);
      }
    }

    if (Array.isArray(ps.disciples)) {
      disciples.forEach((d, idx) => {
        const src = ps.disciples[idx];
        if (!src) return;
        d.familyName = pSect.orgType === "세가" && founder
          ? founder.familyName
          : cleanStr(src.familyName, d.familyName, 4);
        d.givenName = cleanStr(src.givenName, d.givenName, 4);
        d.recruitType = pSect.orgType === "세가" ? "bloodline" : "disciple";
        if (Array.isArray(src.traits) && src.traits.length > 0) {
          d.traits = src.traits.map((t) => cleanStr(t, "", 10)).filter(Boolean).slice(0, 2);
        }
      });
    }
  }

  if (Array.isArray(bp.wanderers)) {
    const wanderers = Object.values(state.characters).filter((c) => c.sectId === null);
    wanderers.forEach((w, idx) => {
      const src = bp.wanderers[idx];
      if (!src) return;
      w.familyName = cleanStr(src.familyName, w.familyName, 4);
      w.givenName = cleanStr(src.givenName, w.givenName, 4);
      if (Array.isArray(src.traits) && src.traits.length > 0) {
        w.traits = src.traits.map((t) => cleanStr(t, "", 10)).filter(Boolean).slice(0, 2);
      }

      const artId = Object.keys(w.learnedArts || {})[0];
      const art = artId ? state.martialArts[artId] : null;
      if (art) {
        art.name = sanitizeArtName(cleanStr(src.artName, art.name, 14), art.name);
        if (src.artCategory) {
          const preset = getCategoryPreset(normalizeArtCategory(src.artCategory));
          art.category = preset.category;
          art.styleTag = preset.defaultStyle;
          art.element = pickElementForCategory(preset.category);
          art.combat.counterTags = preset.counterTags;
          art.combat.weakTags = preset.weakTags;
        }
        if (src.artSummary) {
          art.lore.summary = cleanStr(src.artSummary, art.lore.summary, 110);
        }
      }
    });
  }

  if (pSect && state.world.regions[pSect.regionId]) {
    state.world.commissions = createStarterCommissions(state, pSect.regionId);
    pSect.historyScore = calculateSectHistoryBreakdown(state, pSect).total;
  }

  if (state.chronicle?.[0] && pSect && founder) {
    const dim = state.world.dimension;
    const regName = state.world.regions[pSect.regionId]?.name || "중주";
    state.chronicle[0].outcome.dimensionName = dim.name;
    state.chronicle[0].narrative =
      cleanStr(bp.openingNarrative, "", 220) ||
      `${dim.calendarName} 1년 봄, '${dim.name}'(${dim.concept})의 여명기. ${regName}에서 ${founder.familyName}${founder.givenName}이(가) '${pSect.name}'의 깃발을 올리며 새로운 무림사가 시작되었다.`;
  }

  return state;
}
