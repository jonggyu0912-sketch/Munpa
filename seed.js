// seed.js

const INITIAL_REGIONS = {
  reg_henan:    { name: "하남", x: 54, y: 46, wilderness: 75, talentPool: 70 },
  reg_shaanxi:  { name: "섬서", x: 40, y: 45, wilderness: 82, talentPool: 65 },
  reg_shandong: { name: "산동", x: 70, y: 40, wilderness: 78, talentPool: 60 },
  reg_shanxi:   { name: "산서", x: 52, y: 34, wilderness: 84, talentPool: 58 },
  reg_hebei:    { name: "하북", x: 62, y: 28, wilderness: 80, talentPool: 62 },
  reg_anhui:    { name: "안휘", x: 66, y: 56, wilderness: 76, talentPool: 66 },
  reg_jiangsu:  { name: "강소", x: 76, y: 55, wilderness: 72, talentPool: 72 },
  reg_zhejiang: { name: "절강", x: 75, y: 66, wilderness: 78, talentPool: 68 },
  reg_hubei:    { name: "호북", x: 54, y: 60, wilderness: 80, talentPool: 64 },
  reg_hunan:    { name: "호남", x: 53, y: 72, wilderness: 85, talentPool: 56 },
  reg_sichuan:  { name: "사천", x: 34, y: 63, wilderness: 92, talentPool: 62 },
  reg_fujian:   { name: "복건", x: 70, y: 78, wilderness: 88, talentPool: 52 },
  reg_gansu:    { name: "감숙", x: 26, y: 38, wilderness: 94, talentPool: 50 },
  reg_xiyu:     { name: "서역", x: 12, y: 32, wilderness: 96, talentPool: 55 }
};

// 계열별 기본 무공 상성 태그 (1턴 비무부터 상성 계산 활성화)
const CATEGORY_MATCHUP_PRESET = {
  검법: { counterTags: ["중병기", "장법"], weakTags: ["호신강기", "암기"] },
  도법: { counterTags: ["호신강기", "검법"], weakTags: ["보법", "쾌검"] },
  창법: { counterTags: ["보법", "도법"], weakTags: ["암기", "장법"] },
  장법: { counterTags: ["암기", "창법"], weakTags: ["검법", "호신강기"] },
  수법: { counterTags: ["쾌검", "암기"], weakTags: ["중병기", "심법"] },
  암기: { counterTags: ["검법", "창법"], weakTags: ["보법", "호신강기"] },
  보법: { counterTags: ["도법", "암기"], weakTags: ["창법", "진법"] },
  심법: { counterTags: ["음공", "암기"], weakTags: ["중병기", "도법"] }
};

// 강호력 1년 기준 무소속 1세대 무인 15명 시드 (100년 일류 제한 준수)
const FIRST_GEN_WANDERERS = [
  // 산중은사 (6명 -> 향후 정통 문파 후보)
  { familyName: "현", givenName: "공", origin: "산중은사", age: 36, rankIndex: 2, ambition: 78, stats: [68, 76, 82], traits: ["불살계", "권법집착"], art: { name: "나한기초권", category: "장법" } },
  { familyName: "청", givenName: "허", origin: "산중은사", age: 34, rankIndex: 2, ambition: 76, stats: [62, 80, 79], traits: ["도교수행", "유강겸제"], art: { name: "태극초식검", category: "검법" } },
  { familyName: "매", givenName: "연", origin: "산중은사", age: 29, rankIndex: 2, ambition: 82, stats: [66, 78, 72], traits: ["쾌검선호", "고고함"], art: { name: "설매검결", category: "검법" } },
  { familyName: "백", givenName: "운", origin: "산중은사", age: 31, rankIndex: 1, ambition: 75, stats: [64, 74, 76], traits: ["절제", "수성지향"], art: { name: "운무검식", category: "검법" } },
  { familyName: "소", givenName: "청", origin: "산중은사", age: 25, rankIndex: 1, ambition: 74, stats: [60, 77, 75], traits: ["신중함", "내공중시"], art: null },
  { familyName: "진", givenName: "무", origin: "산중은사", age: 27, rankIndex: 2, ambition: 80, stats: [74, 69, 71], traits: ["강직함", "중검선호"], art: { name: "산악중검", category: "검법" } },

  // 지방호족 (5명 -> 향후 세가 후보)
  { familyName: "남궁", givenName: "현", origin: "지방호족", age: 32, rankIndex: 2, ambition: 86, stats: [75, 72, 68], traits: ["가문중시", "패도검"], art: { name: "창공패검", category: "검법" } },
  { familyName: "당", givenName: "독", origin: "지방호족", age: 30, rankIndex: 2, ambition: 84, stats: [58, 82, 66], traits: ["실리주의", "암기정통"], art: { name: "비화수법", category: "암기" } },
  { familyName: "모용", givenName: "혁", origin: "지방호족", age: 28, rankIndex: 2, ambition: 85, stats: [70, 75, 65], traits: ["명예욕", "연환도"], art: { name: "연환패도", category: "도법" } },
  { familyName: "제갈", givenName: "명", origin: "지방호족", age: 33, rankIndex: 1, ambition: 79, stats: [52, 85, 78], traits: ["지략가", "진법연구"], art: { name: "팔괘심법", category: "심법" } },
  { familyName: "팽", givenName: "강", origin: "지방호족", age: 26, rankIndex: 2, ambition: 81, stats: [84, 60, 64], traits: ["호탕함", "중병기"], art: { name: "오호단문도", category: "도법" } },

  // 상단녹림 (2명 -> 향후 방파 후보)
  { familyName: "홍", givenName: "칠", origin: "상단녹림", age: 35, rankIndex: 2, ambition: 80, stats: [78, 70, 74], traits: ["의협심", "정보수집"], art: { name: "타구봉초식", category: "창법" } },
  { familyName: "장", givenName: "표", origin: "상단녹림", age: 31, rankIndex: 1, ambition: 77, stats: [76, 65, 62], traits: ["재물욕", "호위전문"], art: { name: "철산장법", category: "장법" } },

  // 이단구도 (2명 -> 향후 마교/교단 후보)
  { familyName: "혈", givenName: "랑", origin: "이단구도", age: 37, rankIndex: 2, ambition: 92, stats: [82, 76, 58], traits: ["극단주의", "혈기수련"], art: { name: "혈마초식도", category: "도법" } },
  { familyName: "천", givenName: "음", origin: "이단구도", age: 24, rankIndex: 1, ambition: 88, stats: [66, 82, 60], traits: ["냉혹함", "음공선호"], art: null }
];

const ROLE_BY_ORG = {
  문파: "장문인",
  세가: "가주",
  방파: "방주",
  교단: "교주"
};

function nextId(state, prefix) {
  state.meta.seq += 1;
  return `${prefix}_${String(state.meta.seq).padStart(4, "0")}`;
}

function getPresetTags(category) {
  const p = CATEGORY_MATCHUP_PRESET[category] || { counterTags: [], weakTags: [] };
  return { counterTags: [...p.counterTags], weakTags: [...p.weakTags] };
}

export function createInitialState(options = {}) {
  const {
    sectName = "청운초막",
    orgType = "문파",
    alignment = "정파",
    regionId = "reg_henan",
    founderFamilyName = "이",
    founderGivenName = "청운",
    starterArtName = "청운기초검법",
    starterArtCategory = "검법"
  } = options;

  const state = {
    meta: {
      schemaVersion: 2,
      seq: 0,
      savedAt: new Date().toISOString(),
      worldYear: 1,
      season: 1,
      turn: 1,
      playerSectId: null
    },
    world: {
      era: {
        index: 0,
        name: "무림태동기",
        startedYear: 1
      },
      regions: {},
      namedOrders: [],
      coalitions: [],
      tournaments: {
        lastHeldYear: 0,
        pending: null,
        history: []
      },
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
    chronicle: []
  };

  // 1. 중원·변방 거점 14곳 초기화 (모두 미점유 백지 상태)
  for (const [id, r] of Object.entries(INITIAL_REGIONS)) {
    state.world.regions[id] = {
      name: r.name,
      x: r.x,
      y: r.y,
      controllerSectId: null,
      wilderness: r.wilderness,
      talentPool: r.talentPool
    };
  }

  // 2. 플레이어 초기 문파 · 장문인 · 기초 비급 · 초기 입문 제자 2명 생성
  const playerSectId = nextId(state, "sect");
  const founderId = nextId(state, "char");
  const starterArtId = nextId(state, "art");
  const startRegion = state.world.regions[regionId] ? regionId : "reg_henan";
  const starterTags = getPresetTags(starterArtCategory);

  state.meta.playerSectId = playerSectId;

  state.martialArts[starterArtId] = {
    id: starterArtId,
    name: starterArtName,
    category: starterArtCategory,
    rankIndex: 1,
    originSectId: playerSectId,
    creatorId: founderId,
    createdYear: 1,
    evolution: { parentArtId: null, generation: 1, keywords: ["개파", starterArtCategory] },
    combat: {
      powerCoef: 1.12,
      qiCost: 10,
      counterTags: starterTags.counterTags,
      weakTags: starterTags.weakTags
    },
    lore: {
      summary: `${founderFamilyName}${founderGivenName}이(가) 개파를 위해 정립한 입문 절학.`,
      moves: ["기초초식", "연환중식", "마무리종식"]
    }
  };

  state.sects[playerSectId] = {
    id: playerSectId,
    name: sectName,
    orgType,
    alignment,
    tier: 0,
    status: "active",
    isPlayer: true,
    regionId: startRegion,
    foundedYear: 1,
    extinctYear: null,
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
    historyScore: 30,
    leaderId: founderId,
    aiProfile: "플레이어",
    resources: {
      silver: 500,
      elixirs: 5,
      reputation: 20
    },
    facilities: {
      trainingGround: 1,
      library: 1,
      apothecary: 0,
      escortAgency: 0
    },
    ownedArtIds: [starterArtId],
    relations: {}
  };

  state.characters[founderId] = {
    id: founderId,
    familyName: founderFamilyName,
    givenName: founderGivenName,
    title: null,
    sectId: playerSectId,
    origin: "개파조사",
    role: ROLE_BY_ORG[orgType] || "장문인",
    status: "active",
    talentTier: "normal",
    ambition: 85,
    timeline: { birthYear: -25, joinYear: 1, deathYear: null },
    family: { parentIds: [], childrenIds: [] },
    realm: { rankIndex: 2, exp: 20, bottleneck: false },
    stats: { physique: 70, insight: 75, mind: 74, hp: 100, maxHp: 100 },
    traits: ["개파조사", "선구자"],
    learnedArts: {
      [starterArtId]: { mastery: 80, equipped: true }
    },
    mentorLegacyId: null
  };

  const starterDisciples = [
    { familyName: "김", givenName: "도현", age: 17, stats: [62, 68, 65], traits: ["성실함"] },
    { familyName: "서", givenName: "연화", age: 16, stats: [56, 74, 70], traits: ["총명함"] }
  ];

  for (const d of starterDisciples) {
    const charId = nextId(state, "char");
    state.characters[charId] = {
      id: charId,
      familyName: d.familyName,
      givenName: d.givenName,
      title: null,
      sectId: playerSectId,
      origin: "초기입문",
      role: "내문제자",
      status: "active",
      talentTier: "normal",
      ambition: 55,
      timeline: { birthYear: 1 - d.age, joinYear: 1, deathYear: null },
      family: { parentIds: [], childrenIds: [] },
      realm: { rankIndex: 0, exp: 15, bottleneck: false },
      stats: { physique: d.stats[0], insight: d.stats[1], mind: d.stats[2], hp: 100, maxHp: 100 },
      traits: d.traits,
      learnedArts: {
        [starterArtId]: { mastery: 20, equipped: true }
      },
      mentorLegacyId: null
    };
  }

  // 3. 무소속 1세대 무인 15명 생성
  for (const w of FIRST_GEN_WANDERERS) {
    const charId = nextId(state, "char");
    const learnedArts = {};

    if (w.art) {
      const artId = nextId(state, "art");
      const tags = getPresetTags(w.art.category);
      state.martialArts[artId] = {
        id: artId,
        name: w.art.name,
        category: w.art.category,
        rankIndex: w.rankIndex,
        originSectId: null,
        creatorId: charId,
        createdYear: 1,
        evolution: { parentArtId: null, generation: 1, keywords: ["재야", w.art.category] },
        combat: {
          powerCoef: Number((1 + w.rankIndex * 0.12).toFixed(2)),
          qiCost: 12,
          counterTags: tags.counterTags,
          weakTags: tags.weakTags
        },
        lore: {
          summary: `${w.familyName}${w.givenName}이(가) 강호 유람 중 스스로 터득한 무공.`,
          moves: ["제1초", "제2초", "제3초"]
        }
      };
      learnedArts[artId] = { mastery: 75, equipped: true };
    }

    state.characters[charId] = {
      id: charId,
      familyName: w.familyName,
      givenName: w.givenName,
      title: null,
      sectId: null,
      origin: w.origin,
      role: "무소속",
      status: "active",
      talentTier: "normal",
      ambition: w.ambition,
      timeline: { birthYear: 1 - w.age, joinYear: null, deathYear: null },
      family: { parentIds: [], childrenIds: [] },
      realm: { rankIndex: w.rankIndex, exp: 35, bottleneck: false },
      stats: {
        physique: w.stats[0],
        insight: w.stats[1],
        mind: w.stats[2],
        hp: 100,
        maxHp: 100
      },
      traits: w.traits,
      learnedArts,
      mentorLegacyId: null
    };
  }

  // 4. 강호력 1년 개막 연대기 기록
  state.chronicle.push({
    id: nextId(state, "log_1_1"),
    year: 1,
    season: 1,
    turn: 1,
    type: "world_start",
    importance: 3,
    refs: { sectIds: [playerSectId], charIds: [founderId], artIds: [starterArtId] },
    outcome: { regionId: startRegion },
    narrative: `강호력 1년 봄, 아직 이름난 문파도 세가도 없는 태동의 중원에서 ${founderFamilyName}${founderGivenName}이(가) ${state.world.regions[startRegion].name}에 '${sectName}'의 기틀을 세웠다.`
  });

  return state;
}
