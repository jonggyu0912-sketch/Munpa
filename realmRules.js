// realmRules.js

export const REALM_NAMES = [
  "삼류",
  "이류",
  "일류",
  "절정",
  "초절정",
  "화경",
  "현경",
  "자연경"
];

export const TIER_NAMES = ["초막", "지방문관", "일대명문", "대문파", "천하명문"];

// =========================================================
// 0. 정사마(정파 · 사파 · 마교 · 중립) 진영 핵심 규칙 중앙 정의
// =========================================================
export const ALIGNMENT_RULES = {
  정파: {
    key: "정파",
    title: "정파 (正派 · 정종 축적)",
    summary: "초반 수련은 묵직하나 절정+ 돌파(+5%)·주화입마(-30%)·심마 정화(2배)에 강세. 의협·위기 명성 +25%, 배분 순리 승계 중시, 금기 마공 엄금.",
    earlyTrainMult: 0.95,
    lateTrainMult: 1.0,
    highRankBreakAdd: 0.05,
    highRankBreakMult: 1.0,
    qiDeviationMult: 0.70,
    demonDecayMult: 2.0,
    realCombatMult: 1.0,
    trickArtBonus: 0,
    allowForbiddenPublic: false,
    repGainMult: 1.25,
    commissionSilverMult: 1.0,
    escortIncomeMult: 1.0,
    warLootMult: 1.0,
    assassinCostMult: 1.0,
    extraIntelOnAction: false,
    betrayalRiskMult: 0.85,
    successionRule: "hierarchy",
    neutralDipShield: false
  },
  사파: {
    key: "사파",
    title: "사파 (邪派 · 속성 실리)",
    summary: "삼류~일류 수련·숙련 +25%, 독·암기·기문·변/환 위력 +8%, 의뢰 은자 +25%, 살수 청부 -25%, 자릿세 요구 해금. 대신 절정+ 벽이 두껍고(×0.85·내상+25%) 적자·약한 수장에 배신 1.5배.",
    earlyTrainMult: 1.25,
    lateTrainMult: 1.0,
    highRankBreakAdd: 0,
    highRankBreakMult: 0.85,
    qiDeviationMult: 1.25,
    demonDecayMult: 0.9,
    realCombatMult: 1.0,
    trickArtBonus: 0.08,
    allowForbiddenPublic: false,
    repGainMult: 0.92,
    commissionSilverMult: 1.25,
    escortIncomeMult: 1.0,
    warLootMult: 1.15,
    assassinCostMult: 0.75,
    extraIntelOnAction: true,
    betrayalRiskMult: 1.50,
    successionRule: "merit",
    neutralDipShield: false
  },
  마교: {
    key: "마교",
    title: "마교 (魔教 · 극한 패도)",
    summary: "전 구간 수련 +15%, 실전 전투력 +10%, 약탈 +40%, 금기 마공 발각 면제, 고유 [고독·혈전 수련] 해금, 최강자 지명 강자존 승계. 대신 표국 수입 -15%·정파·관부와 상시 적대.",
    earlyTrainMult: 1.15,
    lateTrainMult: 1.15,
    highRankBreakAdd: 0,
    highRankBreakMult: 1.0,
    qiDeviationMult: 1.15,
    demonDecayMult: 0.75,
    realCombatMult: 1.10,
    trickArtBonus: 0,
    allowForbiddenPublic: true,
    repGainMult: 1.0,
    commissionSilverMult: 0.95,
    escortIncomeMult: 0.85,
    warLootMult: 1.40,
    assassinCostMult: 0.90,
    extraIntelOnAction: false,
    betrayalRiskMult: 1.10,
    successionRule: "strongest",
    neutralDipShield: false
  },
  중립: {
    key: "중립",
    title: "중립 (中立 · 가업 자중)",
    summary: "수련·돌파 패널티가 없으며 정파·사파 어느 진영과 교류·연혼해도 반대 진영의 외교 감점 파장이 발생하지 않습니다.",
    earlyTrainMult: 1.0,
    lateTrainMult: 1.0,
    highRankBreakAdd: 0,
    highRankBreakMult: 1.0,
    qiDeviationMult: 1.0,
    demonDecayMult: 1.15,
    realCombatMult: 1.0,
    trickArtBonus: 0,
    allowForbiddenPublic: false,
    repGainMult: 1.0,
    commissionSilverMult: 1.0,
    escortIncomeMult: 1.05,
    warLootMult: 1.0,
    assassinCostMult: 1.0,
    extraIntelOnAction: false,
    betrayalRiskMult: 0.95,
    successionRule: "hierarchy",
    neutralDipShield: true
  }
};

export function getAlignmentRule(sectOrAlignment) {
  const key = typeof sectOrAlignment === "string" ? sectOrAlignment : sectOrAlignment?.alignment;
  return ALIGNMENT_RULES[key] || ALIGNMENT_RULES["중립"];
}

// 전 사망 경로 및 세이브 로드 시 장문인 공석 자동 감지 · 후계자 배너/승계 복구 헬퍼
const LEADER_ROLE_BY_ORG = {
  문파: "장문인",
  세가: "가주",
  방파: "방주",
  교단: "교주"
};

export function syncSectLeaderVacancy(state, sectId, options = {}) {
  const sect = sectId ? state?.sects?.[sectId] : null;
  if (!sect || sect.status !== "active") return { vacant: false };

  const curLeader = sect.leaderId ? state.characters?.[sect.leaderId] : null;
  const isLeaderValid = Boolean(
    curLeader &&
    curLeader.sectId === sect.id &&
    curLeader.status !== "dead" &&
    curLeader.status !== "retired" &&
    !curLeader.crippled
  );

  if (isLeaderValid) {
    if (sect.isPlayer && state.world?.pendingSuccession?.sectId === sect.id) {
      state.world.pendingSuccession = null;
    }
    return { vacant: false };
  }

  const formerLeaderId = options.formerLeaderId || sect.leaderId || null;
  const formerLeader = formerLeaderId ? state.characters?.[formerLeaderId] : null;
  const formerLeaderName =
    options.formerLeaderName ||
    (formerLeader ? `${formerLeader.familyName || ""}${formerLeader.givenName || ""}` : "선대 수장");
  const reason = options.reason || (formerLeader?.status === "retired" ? "은거 선위" : "타계 · 유고");

  sect.leaderId = null;

  const livingMembers = Object.values(state.characters || {}).filter(
    (c) => c.sectId === sect.id && c.status !== "dead" && !c.crippled
  );
  if (livingMembers.length === 0) {
    if (sect.isPlayer && state.world?.pendingSuccession?.sectId === sect.id) {
      state.world.pendingSuccession = null;
    }
    return { vacant: true, noCandidates: true };
  }

  if (sect.isPlayer) {
    if (!state.world.pendingSuccession) {
      state.world.pendingSuccession = {
        sectId: sect.id,
        formerLeaderId,
        formerLeaderName,
        reason,
        year: state.meta?.worldYear || 1
      };
    }
    return { vacant: true, pendingSuccession: state.world.pendingSuccession };
  }

  // NPC 세력 자동 승계 (정사마 승계 규칙 반영)
  const nonRetired = livingMembers.filter((c) => c.status !== "retired");
  const pool = nonRetired.length > 0 ? nonRetired : livingMembers;
  const rule = getAlignmentRule(sect);

  pool.sort((a, b) => {
    if (rule.successionRule === "strongest") {
      // 마교: 무력(경지·능력치) 절대 최강자 승계
      const scoreA = (a.realm?.rankIndex || 0) * 100 + (a.stats?.physique || 50) + (a.stats?.insight || 50);
      const scoreB = (b.realm?.rankIndex || 0) * 100 + (b.stats?.physique || 50) + (b.stats?.insight || 50);
      return scoreB - scoreA;
    }
    if (rule.successionRule === "merit") {
      // 사파: 경지·실력·야망 우선
      return (
        (b.realm?.rankIndex || 0) - (a.realm?.rankIndex || 0) ||
        (b.ambition || 50) - (a.ambition || 50) ||
        (a.joinOrder ?? 9999) - (b.joinOrder ?? 9999)
      );
    }
    // 정파·중립: 배분·입문 서열 우선
    return (
      (a.absGen ?? 99) - (b.absGen ?? 99) ||
      (b.realm?.rankIndex || 0) - (a.realm?.rankIndex || 0) ||
      (a.joinOrder ?? 9999) - (b.joinOrder ?? 9999)
    );
  });

  const heir = pool[0];
  if (heir) {
    if (heir.status === "retired") heir.status = "active";
    sect.leaderId = heir.id;
    heir.role = LEADER_ROLE_BY_ORG[sect.orgType] || "장문인";
    heir.loyalty = 100;
    if (sect.lineage) sect.lineage.generationCount = (sect.lineage.generationCount || 1) + 1;
    return { vacant: false, autoHeirId: heir.id };
  }

  return { vacant: true };
}

// 경지별 질적 무학 경계 (전투 서사 · 상세 UI · 반로환동 연동)
export const REALM_QUALITATIVE_STAGES = [
  { rankIndex: 0, label: "외공 단련 · 단전 축기", combatDesc: "근골과 기본 초식을 익혀 단전에 갓 내공을 모으는 단계" },
  { rankIndex: 1, label: "진기(眞氣) 운용", combatDesc: "내공을 경맥으로 돌려 병기와 권각에 진기를 실어 날리는 단계" },
  { rankIndex: 2, label: "검기·도기(氣) 발현", combatDesc: "병기 끝으로 수 치의 기운을 뿜어내며 초식이 본격적인 위력을 내는 단계" },
  { rankIndex: 3, label: "호신강기 · 초식 원숙", combatDesc: "전신을 감싸는 호신강기를 펼치고 기운으로 사물을 베어내는 일대 고수" },
  { rankIndex: 4, label: "검강(罡) · 기세 압도", combatDesc: "응축된 강기를 자유자재로 쏘아 보내며 기세만으로 하수를 제압하는 단계" },
  { rankIndex: 5, label: "환골탈태 · 반로환동(返老還童)", combatDesc: "돌파 시 쌓였던 노쇠와 묵은 내상을 씻어내고 전성기 육체를 되찾는 대고수" },
  { rankIndex: 6, label: "이기어검 · 심검(心劍)", combatDesc: "초식의 틀을 벗어나 의념과 검기만으로 허공을 가르는 천하 절세 고수" },
  { rankIndex: 7, label: "천인합일 · 자연경", combatDesc: "천지의 기운과 호흡을 일치시켜 700년 강호사에 전설로 남는 대종사" }
];

export function getRealmQualitativeStage(rankIndex) {
  const idx = Math.min(REALM_QUALITATIVE_STAGES.length - 1, Math.max(0, Number(rankIndex) || 0));
  return REALM_QUALITATIVE_STAGES[idx];
}

// 문파 위상 승급 심사 기준
export const SECT_TIER_REQUIREMENTS = {
  1: { score: 170, rep: 40,  members: 4, longevity: 5,  fastLongevity: 0,  reqRank: 2 },
  2: { score: 310, rep: 140, members: 5, longevity: 22, fastLongevity: 8,  reqRank: 2 },
  3: { score: 520, rep: 320, members: 6, longevity: 42, fastLongevity: 15, reqRank: 4, reqEvolvedArt: true },
  4: { score: 820, rep: 620, members: 7, longevity: 65, fastLongevity: 24, reqRank: 5, reqMajorFeat: true }
};

// 문파 4대 핵심 보직 (일대명문 Tier 2 이상 해금)
export const SECT_POSITIONS = {
  enforcer: {
    key: "enforcer",
    title: "집법장로",
    desc: "문파 내 하극상·이탈 위험을 억제하고, 문도들의 심마 누적을 완화합니다."
  },
  instructor: {
    key: "instructor",
    title: "전공장로",
    desc: "모든 활동 제자의 분기 수련 경험치와 무공 숙련도 상승을 +12% 끌어올립니다."
  },
  librarian: {
    key: "librarian",
    title: "장경각주",
    desc: "무공 창안·개량·잔결 복원 성공률을 +10% 높이고 연구 비용을 15% 절감합니다."
  },
  steward: {
    key: "steward",
    title: "외무당주",
    desc: "강호 의뢰 은자 보수 +15%, 객경 초빙·외교 우호 보정 및 정보 수집을 강화합니다."
  }
};

// 금기 무공(마공 · 사공) 3계열
export const FORBIDDEN_ART_TYPES = {
  absorb: {
    key: "absorb",
    name: "흡공(吸功)",
    desc: "타인의 진기를 끌어와 수련 속도를 극대화하지만, 이질적인 기운이 충돌해 심마가 빠르게 쌓입니다.",
    speedMult: 2.25,
    powerBonus: 0.18,
    demonPerTrain: 4,
    demonPerFight: 7
  },
  blood: {
    key: "blood",
    name: "혈공(血功)",
    desc: "자신의 혈기와 수명을 태워 압도적인 살상력을 뽑아내는 금기 무공입니다.",
    speedMult: 2.05,
    powerBonus: 0.26,
    demonPerTrain: 3,
    demonPerFight: 8
  },
  soul: {
    key: "soul",
    name: "혼공(魂功)",
    desc: "상대의 정신을 뒤흔들고 영혼을 잠식하는 마공. 수련자의 심성을 갉아먹습니다.",
    speedMult: 2.15,
    powerBonus: 0.22,
    demonPerTrain: 4,
    demonPerFight: 6
  }
};

const BASE_BREAKTHROUGH_RATES = [0.68, 0.44, 0.28, 0.16, 0.10, 0.055, 0.025, 0.012];
const GLOBAL_SCARCITY_SOFT_CAP = [999, 999, 38, 18, 9, 4, 2, 1];
const SECT_TIER_CEILING = [1, 2, 3, 5, 6];

// =========================================================
// 1. 재능 6등급
// =========================================================
export const TALENT_GRADES = {
  ordinary: {
    id: "ordinary",
    name: "범재",
    weight: 45,
    speedMult: 0.75,
    naturalMaxRank: 1,
    badgeClass: "",
    desc: "평범한 자질. 특별한 기연이나 영약 없이는 이류가 한계입니다."
  },
  average: {
    id: "average",
    name: "평재",
    weight: 32,
    speedMult: 1.0,
    naturalMaxRank: 2,
    badgeClass: "",
    desc: "무난한 자질. 평생 정진하면 일류 경지에 닿을 수 있습니다."
  },
  gifted: {
    id: "gifted",
    name: "준재",
    weight: 15,
    speedMult: 1.3,
    naturalMaxRank: 3,
    badgeClass: "badge-jade",
    desc: "문파의 기둥감. 절정 고수로 성장할 잠재력을 지녔습니다."
  },
  prodigy: {
    id: "prodigy",
    name: "기재",
    weight: 6.0,
    speedMult: 1.7,
    naturalMaxRank: 4,
    badgeClass: "badge-info",
    desc: "한 세대를 이끌 기재. 초절정까지 막힘없이 바라볼 수 있습니다."
  },
  genius: {
    id: "genius",
    name: "천재",
    weight: 1.8,
    speedMult: 2.2,
    naturalMaxRank: 5,
    badgeClass: "badge-accent",
    desc: "수십 년에 한 번 나올 천재. 화경의 문턱과 시대 파격 돌파에 도전할 수 있습니다."
  },
  century_genius: {
    id: "century_genius",
    name: "만고천재",
    weight: 0.2,
    speedMult: 2.8,
    naturalMaxRank: 7,
    badgeClass: "badge-genius",
    desc: "백년에 한 번 난 불세출의 천재. 문파 위상 쾌속 승급과 극경 돌파의 자격을 지닙니다."
  }
};

export const TALENT_GRADE_ORDER = [
  "ordinary",
  "average",
  "gifted",
  "prodigy",
  "genius",
  "century_genius"
];

export function rollTalentGrade(options = {}) {
  const sectTier = Number(options.sectTier) || 0;
  const minGradeIdx = Math.max(0, Number(options.minGradeIdx) || 0);
  const allowCentury = Boolean(options.allowCentury);
  const bonusShift = Number(options.bonusShift) || 0;

  const pool = TALENT_GRADE_ORDER
    .slice(minGradeIdx, allowCentury ? 6 : 5)
    .map((key, idx) => {
      const g = TALENT_GRADES[key];
      const tierBoost = idx >= 2 ? 1 + sectTier * 0.14 + bonusShift : Math.max(0.55, 1 - sectTier * 0.05);
      return { key, weight: Math.max(0.1, g.weight * tierBoost) };
    });

  const total = pool.reduce((s, p) => s + p.weight, 0);
  let r = Math.random() * total;
  for (const p of pool) {
    r -= p.weight;
    if (r <= 0) return p.key;
  }
  return pool[0]?.key || "ordinary";
}

export function isCenturyGeniusChar(char) {
  if (!char) return false;
  return (
    char.talentGrade === "century_genius" ||
    char.talentTier === "century_genius" ||
    Boolean(char.traits?.includes("불세출의천재"))
  );
}

export function getTalentInfo(char) {
  if (!char) return TALENT_GRADES.average;
  if (char.talentGrade && TALENT_GRADES[char.talentGrade]) {
    return TALENT_GRADES[char.talentGrade];
  }
  if (isCenturyGeniusChar(char)) return TALENT_GRADES.century_genius;
  if (char.talentTier === "prodigy" || char.traits?.includes("기재")) return TALENT_GRADES.prodigy;
  const ins = Number(char.stats?.insight) || 55;
  if (ins >= 84) return TALENT_GRADES.genius;
  if (ins >= 74) return TALENT_GRADES.gifted;
  if (ins >= 60) return TALENT_GRADES.average;
  return TALENT_GRADES.ordinary;
}

// =========================================================
// 2. 특수 체질 12종 + 문파 궁합 매칭 엔진
// =========================================================
export const CONSTITUTIONS = {
  yin_block: {
    id: "yin_block",
    group: "sealed",
    name: "구음절맥",
    awakenedName: "구음신맥",
    needsAwakening: true,
    weight: 10,
    limitBonus: 2,
    speedMultSealed: 0.30,
    speedMultAwakened: 2.40,
    desc: "아홉 경맥이 음기로 막혀 수련이 극도로 더디고 25~32세 전 요절 위험이 있습니다. (영약 또는 절정+ 사부 내공 주입으로 타통 가능)",
    awakenedDesc: "구음절맥을 타통해 각성한 신맥. 요절 해제, 수련 ×2.4, 천부 한계 +2, 음·내공·장법 위력 +22%."
  },
  yang_block: {
    id: "yang_block",
    group: "sealed",
    name: "구양절맥",
    awakenedName: "순양신맥",
    needsAwakening: true,
    weight: 10,
    limitBonus: 1,
    speedMultSealed: 0.55,
    speedMultAwakened: 2.20,
    desc: "극양지기가 경맥을 태워 매 분기 체력이 소모되고 돌파 시 주화입마 위험이 2배로 뜁니다. (타통 시 순양신맥 각성)",
    awakenedDesc: "순양신맥 각성. 수련 ×2.2, 천부 한계 +1, 양·강맹 외공 위력 +20%, 겨울 페널티 무시, 내상 위험 대폭 감소."
  },
  poison_body: {
    id: "poison_body",
    group: "sealed",
    name: "천독지체",
    awakenedName: "만독성체",
    needsAwakening: true,
    weight: 7,
    limitBonus: 1,
    speedMultSealed: 0.70,
    speedMultAwakened: 1.85,
    desc: "선천 독기가 몸에 서려 수명이 짧고 동문과 어울리기 어렵습니다. (영약·고수 내공으로 독맥 정화 시 만독성체 각성)",
    awakenedDesc: "만독성체 각성. 모든 독 면역, 독공 위력 +30%, 천부 한계 +1, 의뢰·비경 생존력 대폭 상승."
  },
  martial_body: {
    id: "martial_body",
    group: "martial",
    name: "천무지체",
    awakenedName: "천무지체",
    needsAwakening: false,
    weight: 8,
    limitBonus: 1,
    speedMultAwakened: 1.45,
    desc: "무공을 위해 태어난 몸. 모든 무공 숙련 +40%, 경지 돌파 +10%, 천부 한계 +1. (단, 유람·의뢰 시 강적 조우율 상승)"
  },
  weapon_heart: {
    id: "weapon_heart",
    group: "martial",
    name: "태생검심",
    awakenedName: "태생검심",
    needsAwakening: false,
    weight: 11,
    limitBonus: 1,
    speedMultAwakened: 1.20,
    desc: "특정 병기(검·도·창 중 1종)와 혼연일체. 해당 병기 위력 +18%, 숙련 100 초식 각성 보너스 2배, 천부 한계 +1."
  },
  iron_bones: {
    id: "iron_bones",
    group: "martial",
    name: "천근지골",
    awakenedName: "천근지골",
    needsAwakening: false,
    weight: 12,
    limitBonus: 0,
    speedMultAwakened: 1.10,
    desc: "강철 같은 근골. 호신외공·권각 위력 +18%, 의뢰·전투 부상 확률 -35%, 노쇠 시작 지연."
  },
  dao_embryo: {
    id: "dao_embryo",
    group: "dao",
    name: "선천도태",
    awakenedName: "선천도태",
    needsAwakening: false,
    weight: 7,
    limitBonus: 1,
    speedMultAwakened: 1.35,
    desc: "도와 내공에 타고난 감응. 폐관수련 효율 1.5배, 병목 반감, 무공 창안·개량 +15%, 돌파 시 돈오(한계 돌파) 확률 대폭 상승."
  },
  open_meridians: {
    id: "open_meridians",
    group: "dao",
    name: "백맥구통",
    awakenedName: "백맥구통",
    needsAwakening: false,
    weight: 10,
    limitBonus: 1,
    speedMultAwakened: 1.30,
    desc: "백맥이 막힘없이 열린 체질. 내가심법·속성기공 수련 +35%, 주화입마 위험 반감, 제자 절맥 타통 성공률 +25%."
  },
  yin_yang_harmony: {
    id: "yin_yang_harmony",
    group: "dao",
    name: "음양화합체",
    awakenedName: "음양화합체",
    needsAwakening: false,
    weight: 8,
    limitBonus: 1,
    speedMultAwakened: 1.20,
    desc: "음·양 속성 무공을 상충 없이 병행 장착 가능. 합동 수련·도려 혼인 시 상대방 수련 효율도 동반 상승."
  },
  poison_immune: {
    id: "poison_immune",
    group: "special",
    name: "만독불침체",
    awakenedName: "만독불침체",
    needsAwakening: false,
    weight: 9,
    limitBonus: 0,
    speedMultAwakened: 1.05,
    desc: "독공·암기 상성 피해 급감. 영단·천지영약 효능 +30% 및 환골탈태(한계 확장) 발동 확률 대폭 상승."
  },
  killing_star: {
    id: "killing_star",
    group: "special",
    name: "천살지체",
    awakenedName: "천살지체",
    needsAwakening: false,
    weight: 8,
    limitBonus: 1,
    speedMultAwakened: 1.25,
    desc: "실전·전면전·원수 교전 시 무력 +20%. 단, 심성이 불안정해 심마·광증 위험과 문파 내 불화가 잦음."
  },
  spirit_eye: {
    id: "spirit_eye",
    group: "special",
    name: "영안",
    awakenedName: "영안",
    needsAwakening: false,
    weight: 9,
    limitBonus: 0,
    speedMultAwakened: 1.15,
    desc: "초식의 빈틈을 꿰뚫는 눈. 상대 상성 불리 반감·파훼 +10%, 잔결 복원·유적 기연 발견 확률 대폭 상승."
  }
};

const WEAPON_HEART_CHOICES = ["검법", "도법", "창법"];

export function rollConstitution(options = {}) {
  const chance = options.chance ?? 0.048;
  if (Math.random() > chance) return null;

  const list = Object.values(CONSTITUTIONS);
  const total = list.reduce((s, c) => s + c.weight, 0);
  let r = Math.random() * total;
  let picked = list[0];
  for (const c of list) {
    r -= c.weight;
    if (r <= 0) {
      picked = c;
      break;
    }
  }

  return {
    id: picked.id,
    awakened: !picked.needsAwakening,
    weaponSpecialty: picked.id === "weapon_heart"
      ? WEAPON_HEART_CHOICES[Math.floor(Math.random() * WEAPON_HEART_CHOICES.length)]
      : null
  };
}

export function getConstitutionInfo(char) {
  const raw = char?.constitution;
  if (!raw) return null;
  const id = typeof raw === "string" ? raw : raw.id;
  const spec = CONSTITUTIONS[id];
  if (!spec) return null;

  const awakened = spec.needsAwakening ? Boolean(raw.awakened) : true;
  const weaponSpecialty = raw.weaponSpecialty || (id === "weapon_heart" ? "검법" : null);
  const displayName =
    id === "weapon_heart" && weaponSpecialty
      ? `${spec.name}(${weaponSpecialty.slice(0, 1)})`
      : awakened
        ? spec.awakenedName
        : `${spec.name}[미각성]`;

  return {
    ...spec,
    awakened,
    weaponSpecialty,
    displayName,
    activeDesc: awakened ? (spec.awakenedDesc || spec.desc) : spec.desc,
    speedMult: awakened ? (spec.speedMultAwakened || 1.0) : (spec.speedMultSealed || 1.0),
    effectiveLimitBonus: awakened ? (spec.limitBonus || 0) : 0
  };
}

function getSectMartialProfile(state, sect) {
  const categories = new Set();
  const styles = new Set();
  const elements = new Set();
  const roles = new Set();
  let intactCount = 0;
  let hasForbidden = false;

  for (const artId of sect?.ownedArtIds || []) {
    const a = state?.martialArts?.[artId];
    if (!a || a.integrity === "lost") continue;
    categories.add(a.category);
    if (a.styleTag) styles.add(a.styleTag);
    if (a.element) elements.add(a.element);
    roles.add(getArtSlotRole(a.category));
    if (a.integrity === "intact") intactCount += 1;
    if (a.isForbidden) hasForbidden = true;
  }

  return {
    categories,
    styles,
    elements,
    roles,
    intactCount,
    hasForbidden,
    alignment: sect?.alignment || "중립",
    orgType: sect?.orgType || "문파",
    tier: Number(sect?.tier) || 0,
    libraryLv: Number(sect?.facilities?.library) || 0,
    apothecaryLv: Number(sect?.facilities?.apothecary) || 0,
    trainingLv: Number(sect?.facilities?.trainingGround) || 0
  };
}

export function scoreConstitutionSectFit(state, conOrChar, sect) {
  const empty = { score: 0, matched: false, label: "무관", reasons: [] };
  if (!sect || !conOrChar) return empty;

  const rawCon = conOrChar.constitution !== undefined ? conOrChar.constitution : conOrChar;
  if (!rawCon) return empty;
  const id = typeof rawCon === "string" ? rawCon : rawCon.id;
  if (!id || !CONSTITUTIONS[id]) return empty;

  const weaponSpecialty = typeof rawCon === "object" ? rawCon.weaponSpecialty || null : null;
  const p = getSectMartialProfile(state, sect);
  let score = 0;
  const reasons = [];

  const hasAnyCat = (arr) => arr.some((c) => p.categories.has(c));

  if (id === "yin_block") {
    if (p.elements.has("음")) { score += 45; reasons.push("음·한기 무공 보유"); }
    if (hasAnyCat(["내가심법", "속성기공", "장법", "음공·진법"])) { score += 28; reasons.push("내공·장법·음공 계열"); }
    if (p.styles.has("유")) { score += 12; reasons.push("유(柔) 묘리 조화"); }
    if (p.alignment === "정파" || p.alignment === "중립") score += 8;
  } else if (id === "yang_block") {
    if (p.elements.has("양")) { score += 45; reasons.push("양·화기 무공 보유"); }
    if (p.styles.has("강") || p.styles.has("패")) { score += 25; reasons.push("강·패(剛覇) 외공 기풍"); }
    if (hasAnyCat(["속성기공", "도법", "권법", "장법", "호신외공"])) { score += 20; reasons.push("강맹 외공·기공 계열"); }
  } else if (id === "poison_body") {
    if (p.categories.has("독공") || p.elements.has("독")) { score += 55; reasons.push("독공 비전 보유"); }
    if (p.alignment === "사파" || p.alignment === "마교") { score += 22; reasons.push("독맥 수용 성향"); }
    if (p.categories.has("암기술")) { score += 12; reasons.push("암기·독술 연계"); }
    if (p.apothecaryLv >= 2) { score += 10; reasons.push("약방 단약 지원"); }
  } else if (id === "martial_body") {
    if (p.intactCount >= 3) { score += 28; reasons.push("다채로운 장경각 비급"); }
    if (p.roles.size >= 3) { score += 24; reasons.push("내·외·신법 균형 체계"); }
    if (p.tier >= 2) { score += 20; reasons.push("일대명문 이상 무학 기반"); }
    if (p.trainingLv >= 2) { score += 16; reasons.push("우수한 연무장 환경"); }
  } else if (id === "weapon_heart") {
    if (weaponSpecialty) {
      if (p.categories.has(weaponSpecialty)) {
        score += 68;
        reasons.push(`주력 ${weaponSpecialty} 일치`);
      }
    } else if (hasAnyCat(WEAPON_HEART_CHOICES)) {
      score += 54;
      reasons.push("검·도·창 병기 무학 보유");
    }
    if (p.orgType === "문파" || p.orgType === "세가") { score += 12; reasons.push("정통 병기 전승"); }
  } else if (id === "iron_bones") {
    if (p.categories.has("호신외공")) { score += 40; reasons.push("호신외공 비전"); }
    if (hasAnyCat(["권법", "장법", "지·조법", "각·퇴법", "봉·곤법"])) { score += 30; reasons.push("권각·봉곤 외공 계열"); }
    if (p.styles.has("중") || p.styles.has("강")) { score += 15; reasons.push("중·강(重剛) 기풍"); }
    if (p.orgType === "방파") { score += 12; reasons.push("방파 실전 외공"); }
  } else if (id === "dao_embryo") {
    if (hasAnyCat(["내가심법", "속성기공", "음공·진법"])) { score += 36; reasons.push("내공·심법 수련 전통"); }
    if (p.alignment === "정파" || p.alignment === "중립") { score += 22; reasons.push("정심 구도 성향"); }
    if (p.libraryLv >= 2) { score += 18; reasons.push("풍부한 장경각 학문"); }
    if (p.orgType === "문파") { score += 12; reasons.push("정통 문파 수련"); }
  } else if (id === "open_meridians") {
    if (hasAnyCat(["내가심법", "속성기공"])) { score += 46; reasons.push("내가심법·속성기공 보유"); }
    if (p.alignment === "정파") { score += 20; reasons.push("정통 내공 가풍"); }
    if (p.apothecaryLv >= 1 || p.trainingLv >= 2) { score += 14; reasons.push("체계적 내공 육성"); }
  } else if (id === "yin_yang_harmony") {
    if (p.elements.has("음") && p.elements.has("양")) { score += 72; reasons.push("음·양 양속성 비급 겸비"); }
    else if (p.elements.has("음") || p.elements.has("양")) { score += 32; reasons.push("속성 기공 기반"); }
    if (p.roles.has("inner") && p.roles.has("attack")) { score += 20; reasons.push("내외 겸수 체계"); }
    if (p.tier >= 2) score += 10;
  } else if (id === "poison_immune") {
    if (p.categories.has("독공") || p.elements.has("독")) { score += 45; reasons.push("독공 계열 활용"); }
    if (p.apothecaryLv >= 2) { score += 28; reasons.push("약방 영단·약재 기반"); }
    if (p.categories.has("암기술")) { score += 16; reasons.push("암기·독술 문파"); }
  } else if (id === "killing_star") {
    if (p.alignment === "사파" || p.alignment === "마교") { score += 40; reasons.push("사파·마교 패도 기풍"); }
    if (p.styles.has("패") || p.hasForbidden) { score += 30; reasons.push("패도·금기 살초 보유"); }
    if (hasAnyCat(["도법", "암기술", "지·조법"])) { score += 20; reasons.push("살상 특화 무학"); }
  } else if (id === "spirit_eye") {
    if (hasAnyCat(["암기술", "기문병기", "음공·진법", "보법", "경공"])) { score += 45; reasons.push("기문·신법·암기 계열"); }
    if (p.styles.has("변") || p.styles.has("환")) { score += 24; reasons.push("변·환(變幻) 초식 묘리"); }
    if (p.libraryLv >= 2) { score += 12; reasons.push("비급 연구·복원 기반"); }
  }

  const finalScore = Math.min(100, Math.max(0, Math.round(score)));
  const label =
    finalScore >= 65 ? "천생연분" :
    finalScore >= 42 ? "높은 궁합" :
    finalScore >= 22 ? "무난한 궁합" : "무관";

  return {
    score: finalScore,
    matched: finalScore >= 42,
    label,
    reasons
  };
}

export function rollConstitutionForSect(state, sect, options = {}) {
  const chance = options.chance ?? 0.052;
  if (Math.random() > chance) return null;

  const affinityRatio = options.affinityRatio ?? 0.72;
  if (!sect || Math.random() > affinityRatio) {
    return rollConstitution({ chance: 1 });
  }

  const profile = getSectMartialProfile(state, sect);
  const ownedWeapons = WEAPON_HEART_CHOICES.filter((w) => profile.categories.has(w));
  const list = Object.values(CONSTITUTIONS);

  const weighted = list.map((c) => {
    const sampleCon =
      c.id === "weapon_heart"
        ? { id: c.id, weaponSpecialty: ownedWeapons[0] || null }
        : { id: c.id };
    const fit = scoreConstitutionSectFit(state, sampleCon, sect);
    const mult = fit.score >= 60 ? 3.8 : fit.score >= 40 ? 2.4 : fit.score >= 20 ? 1.15 : 0.25;
    return { spec: c, weight: Math.max(0.2, c.weight * mult) };
  });

  const total = weighted.reduce((s, w) => s + w.weight, 0);
  let r = Math.random() * total;
  let picked = weighted[0].spec;
  for (const w of weighted) {
    r -= w.weight;
    if (r <= 0) {
      picked = w.spec;
      break;
    }
  }

  let weaponSpecialty = null;
  if (picked.id === "weapon_heart") {
    weaponSpecialty = ownedWeapons.length > 0
      ? ownedWeapons[Math.floor(Math.random() * ownedWeapons.length)]
      : WEAPON_HEART_CHOICES[Math.floor(Math.random() * WEAPON_HEART_CHOICES.length)];
  }

  return {
    id: picked.id,
    awakened: !picked.needsAwakening,
    weaponSpecialty
  };
}

// =========================================================
// 3. 무공 5대 대분류 · 17개 계열 · 묘리(7) · 속성(5)
// =========================================================
export const MARTIAL_ART_GROUPS = [
  { group: "병기 외공", slotRole: "attack", categories: ["검법", "도법", "창법", "봉·곤법", "기문병기"] },
  { group: "권각 외공", slotRole: "attack", categories: ["권법", "장법", "지·조법", "각·퇴법"] },
  { group: "내공 · 호신", slotRole: "inner", categories: ["내가심법", "속성기공", "호신외공"] },
  { group: "신법 · 경공", slotRole: "movement", categories: ["보법", "경공"] },
  { group: "기문 · 이술", slotRole: "trick", categories: ["암기술", "독공", "음공·진법"] }
];

export const MARTIAL_ART_CATEGORIES = MARTIAL_ART_GROUPS.flatMap((g) => g.categories);

export const LEGACY_CATEGORY_MAP = {
  수법: "지·조법",
  암기: "암기술",
  심법: "내가심법"
};

export function normalizeArtCategory(cat) {
  const mapped = LEGACY_CATEGORY_MAP[cat] || cat;
  return MARTIAL_ART_CATEGORIES.includes(mapped) ? mapped : "검법";
}

export function getArtSlotRole(category) {
  const norm = normalizeArtCategory(category);
  const found = MARTIAL_ART_GROUPS.find((g) => g.categories.includes(norm));
  return found ? found.slotRole : "attack";
}

export const STYLE_TAGS = ["강", "유", "쾌", "중", "변", "패", "환"];
export const STYLE_LABELS = {
  강: "강(剛·직선파괴)",
  유: "유(柔·흘려넘김)",
  쾌: "쾌(快·극속연타)",
  중: "중(重·묵직압박)",
  변: "변(變·궤적변화)",
  패: "패(覇·기세압도)",
  환: "환(幻·교란기습)"
};

export const STYLE_COUNTERS = {
  강: ["유", "환"],
  유: ["쾌", "패"],
  쾌: ["중", "변"],
  중: ["강", "패"],
  변: ["강", "중"],
  패: ["변", "환"],
  환: ["쾌", "유"]
};

export const ELEMENT_TAGS = ["무", "음", "양", "독", "뢰"];
export const ELEMENT_LABELS = {
  무: "무속성",
  음: "음·한기",
  양: "양·화기",
  독: "독·부식",
  뢰: "뢰·전격"
};

export const CATEGORY_MATCHUP_PRESET = {
  검법: { counterTags: ["장법", "봉·곤법"], weakTags: ["호신외공", "암기술"], defaultStyle: "쾌" },
  도법: { counterTags: ["호신외공", "검법"], weakTags: ["보법", "지·조법"], defaultStyle: "패" },
  창법: { counterTags: ["보법", "도법"], weakTags: ["암기술", "기문병기"], defaultStyle: "강" },
  "봉·곤법": { counterTags: ["권법", "암기술"], weakTags: ["검법", "각·퇴법"], defaultStyle: "중" },
  기문병기: { counterTags: ["창법", "검법"], weakTags: ["패", "호신외공"], defaultStyle: "변" },
  권법: { counterTags: ["암기술", "지·조법"], weakTags: ["창법", "장법"], defaultStyle: "강" },
  장법: { counterTags: ["권법", "기문병기"], weakTags: ["검법", "호신외공"], defaultStyle: "유" },
  "지·조법": { counterTags: ["도법", "보법"], weakTags: ["호신외공", "권법"], defaultStyle: "변" },
  "각·퇴법": { counterTags: ["봉·곤법", "장법"], weakTags: ["창법", "보법"], defaultStyle: "쾌" },
  내가심법: { counterTags: ["음공·진법", "독공"], weakTags: ["도법", "패"], defaultStyle: "유" },
  속성기공: { counterTags: ["호신외공", "권법"], weakTags: ["내가심법", "쾌"], defaultStyle: "패" },
  호신외공: { counterTags: ["검법", "암기술"], weakTags: ["도법", "속성기공"], defaultStyle: "중" },
  보법: { counterTags: ["도법", "각·퇴법"], weakTags: ["창법", "음공·진법"], defaultStyle: "쾌" },
  경공: { counterTags: ["암기술", "독공"], weakTags: ["음공·진법", "창법"], defaultStyle: "환" },
  암기술: { counterTags: ["검법", "창법"], weakTags: ["호신외공", "경공"], defaultStyle: "환" },
  독공: { counterTags: ["호신외공", "장법"], weakTags: ["내가심법", "경공"], defaultStyle: "변" },
  "음공·진법": { counterTags: ["보법", "경공"], weakTags: ["내가심법", "강"], defaultStyle: "환" }
};

export function getCategoryPreset(category) {
  const norm = normalizeArtCategory(category);
  const p = CATEGORY_MATCHUP_PRESET[norm] || CATEGORY_MATCHUP_PRESET["검법"];
  return {
    category: norm,
    counterTags: [...p.counterTags],
    weakTags: [...p.weakTags],
    defaultStyle: p.defaultStyle
  };
}

// =========================================================
// 4. 역사 점수 공식 및 항목별 산출 내역
// =========================================================
export function calculateSectHistoryBreakdown(state, sect) {
  if (!sect) {
    return { total: 0, items: [], topRank: 0, secondRank: 0, hasEvolvedArt: false, hasActiveGenius: false, longevity: 0 };
  }

  const year = Math.max(1, Number(state?.meta?.worldYear) || 1);
  const endYear = sect.status === "extinct" && sect.extinctYear ? sect.extinctYear : year;
  const longevity = Math.max(0, endYear - (sect.foundedYear || 1));

  const living = Object.values(state.characters || {}).filter(
    (c) => c.sectId === sect.id && c.status !== "dead"
  );
  const sortedRanks = living.map((m) => m.realm?.rankIndex ?? 0).sort((a, b) => b - a);
  const topRank = sortedRanks[0] ?? 0;
  const secondRank = sortedRanks[1] ?? 0;
  const hasActiveGenius = living.some((m) => isCenturyGeniusChar(m));
  const isSupreme = Boolean(state.world?.supremeSect?.active && state.world.supremeSect.sectId === sect.id);

  const longevityScore = Math.min(200, Math.floor(longevity * 2));
  const genCount = Math.max(1, Number(sect.lineage?.generationCount) || 1);
  const generationScore = Math.min(120, genCount * 20);
  const masterScore = topRank * 48 + secondRank * 22;

  const ownCreatedArts = (sect.ownedArtIds || [])
    .map((id) => state.martialArts?.[id])
    .filter((a) => a && a.integrity !== "lost" && a.originSectId === sect.id);

  const artPointsList = ownCreatedArts
    .map((a) => 10 + (a.rankIndex || 0) * 10 + Math.max(0, (a.evolution?.generation || 1) - 1) * 8)
    .sort((a, b) => b - a)
    .slice(0, 4);
  const originalArtScore = artPointsList.reduce((sum, v) => sum + v, 0);
  const hasEvolvedArt = ownCreatedArts.some((a) => (a.evolution?.generation || 1) >= 2 && a.integrity === "intact");

  const legacyCount = Object.values(state.legacies || {}).filter((l) => l.sectId === sect.id).length;
  const relicCount = (sect.relicIds || []).filter((id) => state.relics?.[id]?.ownerSectId === sect.id).length;
  const heritageScore = Math.min(100, legacyCount * 16) + relicCount * 35;

  const majorFeats = Number(sect.milestones?.majorFeats) || 0;
  const featScore = majorFeats * 85;

  const rep = Math.max(0, Number(sect.resources?.reputation) || 0);
  const repScore = Math.min(180, Math.floor(rep * 0.20));

  const specialScore = (hasActiveGenius ? 90 : 0) + (isSupreme ? 180 : 0);

  const total =
    longevityScore +
    generationScore +
    masterScore +
    originalArtScore +
    heritageScore +
    featScore +
    repScore +
    specialScore;

  const items = [
    { key: "longevity", label: "존속 세월", value: longevityScore, detail: `${longevity}년 (최대 200)` },
    { key: "generation", label: "세대 계승", value: generationScore, detail: `제${genCount}대 (최대 120)` },
    { key: "master", label: "당대 고수", value: masterScore, detail: `${REALM_NAMES[topRank]} · ${REALM_NAMES[secondRank]}` },
    { key: "art", label: "자파 절학", value: originalArtScore, detail: `자파 창안 ${Math.min(4, ownCreatedArts.length)}/4종` },
    { key: "heritage", label: "유산·신물", value: heritageScore, detail: `유산 ${legacyCount} · 신물 ${relicCount}` },
    { key: "feat", label: "천하 공적", value: featScore, detail: `${majorFeats}회` },
    { key: "rep", label: "명성 반영", value: repScore, detail: `명성 ${Math.round(rep)}×0.2 (최대 180)` }
  ];
  if (specialScore > 0) {
    items.push({
      key: "special",
      label: "천재·종주 위광",
      value: specialScore,
      detail: [hasActiveGenius ? "만고천재" : "", isSupreme ? "천하제일문파" : ""].filter(Boolean).join("+")
    });
  }

  return {
    total,
    items,
    topRank,
    secondRank,
    hasEvolvedArt,
    hasActiveGenius,
    longevity
  };
}

// =========================================================
// 5. 연도별 경지 상한 · 개인 한계 · 심마 · 문파 위상 9:1 · 파경 규칙
// =========================================================
export function getYearRealmCap(year) {
  const y = Math.max(1, Number(year) || 1);
  if (y <= 100) return 2;
  if (y <= 300) return 4;
  if (y <= 500) return 6;
  return 7;
}

export function getYearRealmCapInfo(year) {
  const y = Math.max(1, Number(year) || 1);
  const capIndex = getYearRealmCap(y);
  let nextUnlockYear = null;
  let nextRealmName = null;

  if (y <= 100) { nextUnlockYear = 101; nextRealmName = "절정·초절정"; }
  else if (y <= 300) { nextUnlockYear = 301; nextRealmName = "화경·현경"; }
  else if (y <= 500) { nextUnlockYear = 501; nextRealmName = "자연경"; }

  return { capIndex, capName: REALM_NAMES[capIndex] || "일류", nextUnlockYear, nextRealmName };
}

export function getSectRealmCeiling(sect) {
  if (!sect) return 1;
  const tier = Math.min(4, Math.max(0, Number(sect.tier) || 0));
  return SECT_TIER_CEILING[tier] ?? 1;
}

export function getPersonalRealmCeiling(char) {
  const talent = getTalentInfo(char);
  const con = getConstitutionInfo(char);
  const limitBreaks = Math.max(0, Number(char?.realm?.limitBreakCount) || 0);
  const base = talent.naturalMaxRank + (con?.effectiveLimitBonus || 0) + limitBreaks;
  return Math.min(7, Math.max(1, base));
}

export function getNaturalRealmGateStatus(state) {
  const year = Math.max(1, Number(state?.meta?.worldYear) || 1);
  if (year < 501) {
    return { open: false, nextOpenYear: 501, reason: `자연경은 501년 이후부터 관문이 열립니다 (${501 - year}년 남음).` };
  }
  const lastYear = state?.world?.lastNaturalRealmYear;
  if (typeof lastYear === "number" && Number.isFinite(lastYear)) {
    const nextOpenYear = lastYear + 700;
    if (year < nextOpenYear) {
      return { open: false, nextOpenYear, reason: `700년 주기 봉인 중 (${nextOpenYear}년 재개방 예정).` };
    }
  }
  return { open: true, nextOpenYear: year, reason: null };
}

export function evaluateRealmBreakthroughRules(state, char, targetRank, options = {}) {
  const year = Math.max(1, Number(state?.meta?.worldYear) || 1);
  const yearCap = getYearRealmCap(year);
  const sect = char?.sectId ? state.sects?.[char.sectId] : null;
  const sectCeiling = getSectRealmCeiling(sect);
  const personalCeiling = getPersonalRealmCeiling(char);
  const talent = getTalentInfo(char);
  const con = getConstitutionInfo(char);
  const fortune = Number(char?.fortune) || 50;
  const innerDemon = Math.max(0, Number(char?.innerDemon) || 0);

  const useElixir = Boolean(options.useElixir);
  const seclusionBonus = Number(char?.realm?.seclusionBonus) || 0;
  const hasLegacy = Boolean(char?.mentorLegacyId) || (sect ? Object.values(state.legacies || {}).some((l) => l.sectId === sect.id) : false);

  if (innerDemon >= 40 && targetRank >= 3) {
    return {
      allowed: false,
      reason: `심마(${innerDemon}/100)가 마음을 어지럽혀 ${REALM_NAMES[targetRank]} 돌파가 막혔습니다. 폐관수련·문답으로 심마를 정화하거나 원수를 갚아 집념을 해소하세요.`,
      personalCeiling,
      sectCeiling
    };
  }

  let naturalCycleMult = 1;
  if (targetRank === 7) {
    const gate = getNaturalRealmGateStatus(state);
    if (!gate.open) {
      return { allowed: false, reason: gate.reason, personalCeiling, sectCeiling };
    }
    naturalCycleMult = isCenturyGeniusChar(char) ? 0.65 : 0.28;
  }

  let eraBreakthrough = false;
  let eraMult = 1;
  if (targetRank > yearCap) {
    const canAttemptEraBreak =
      targetRank === yearCap + 1 &&
      targetRank < 7 &&
      (talent.id === "genius" || talent.id === "century_genius" || (con && con.awakened && con.effectiveLimitBonus >= 1)) &&
      (useElixir || seclusionBonus >= 0.08 || fortune >= 82);

    if (!canAttemptEraBreak) {
      const capInfo = getYearRealmCapInfo(year);
      return {
        allowed: false,
        reason: `시대 경지 상한(${capInfo.capName})에 막혔습니다. (천재+/각성체질 + 영약·폐관·높은 운으로 +1 파격 돌파 가능)`,
        personalCeiling,
        sectCeiling
      };
    }
    eraBreakthrough = true;
    eraMult = 0.22 + (fortune / 100) * 0.14;
  }

  let personalLimitBreak = false;
  let personalMult = 1;
  if (targetRank > personalCeiling) {
    const canOverstep = targetRank === personalCeiling + 1;
    const isDaoEmbryo = con?.id === "dao_embryo";
    const hasBreakCatalyst =
      useElixir ||
      (seclusionBonus >= 0.06 && (hasLegacy || fortune >= 65 || isDaoEmbryo)) ||
      (fortune >= 78 && hasLegacy) ||
      isDaoEmbryo;

    if (!canOverstep || !hasBreakCatalyst) {
      return {
        allowed: false,
        reason: `타고난 재능 한계(${REALM_NAMES[personalCeiling]})에 막혔습니다. 천지영약 복용(환골탈태), 폐관수련+선대 유산, 또는 생사경 기연으로 한계를 깨야 합니다.`,
        personalCeiling,
        sectCeiling
      };
    }

    personalLimitBreak = true;
    const fortuneFactor = 0.14 + (fortune / 100) * 0.26;
    const daoBoost = isDaoEmbryo ? 0.14 : 0;
    const elixirBoost = useElixir ? 0.22 : 0;
    personalMult = Math.min(0.68, fortuneFactor + daoBoost + elixirBoost);
  }

  const overSteps = Math.max(0, targetRank - sectCeiling);
  const tierMultiplier = overSteps > 0 ? Number(Math.pow(0.11, overSteps).toFixed(4)) : 1;
  const tierWarning =
    overSteps > 0
      ? `문파 위상 지원 경지(${REALM_NAMES[sectCeiling]})를 ${overSteps}단계 초과해 9:1 감쇠(×${tierMultiplier.toFixed(2)}) 적용`
      : null;

  const aliveAtTarget = Object.values(state.characters || {}).filter(
    (c) => c.status !== "dead" && (c.realm?.rankIndex ?? 0) >= targetRank
  ).length;
  const softCap = GLOBAL_SCARCITY_SOFT_CAP[targetRank] ?? 999;
  const scarcityMultiplier =
    aliveAtTarget >= softCap ? Math.max(0.18, Number((softCap / (aliveAtTarget + 1)).toFixed(3))) : 1;

  const baseRate = BASE_BREAKTHROUGH_RATES[targetRank] ?? 0.05;

  return {
    allowed: true,
    reason: null,
    baseRate: Number((baseRate * eraMult * personalMult).toFixed(4)),
    tierMultiplier,
    scarcityMultiplier,
    naturalCycleMult,
    overSteps,
    sectCeiling,
    personalCeiling,
    personalLimitBreak,
    eraBreakthrough,
    tierWarning
  };
}

// =========================================================
// 6. 무공 창안 · 개량(진화) 등급 상한 규칙
// =========================================================
export function getLibraryArtRankCap(libraryLv) {
  const lv = Math.max(0, Number(libraryLv) || 0);
  if (lv <= 0) return 0;
  if (lv === 1) return 1;
  if (lv === 2) return 2;
  if (lv === 3) return 3;
  if (lv === 4) return 4;
  return 6;
}

export function getArtCreationTargetRank(state, creator, libraryLv) {
  const creatorRank = Math.max(0, Number(creator?.realm?.rankIndex) || 0);
  const yearCap = getYearRealmCap(state?.meta?.worldYear || 1);
  const libCap = getLibraryArtRankCap(libraryLv);

  const baseRank = Math.max(0, creatorRank - 1);
  const cappedBase = Math.min(baseRank, libCap, yearCap);

  const talent = getTalentInfo(creator);
  const con = getConstitutionInfo(creator);
  const canGreatSuccessSameRank =
    creatorRank >= 2 &&
    creatorRank <= libCap &&
    creatorRank <= yearCap &&
    (Number(creator?.stats?.insight) || 0) >= 82 &&
    Number(libraryLv) >= 3 &&
    (talent.id === "genius" || talent.id === "century_genius" || con?.id === "dao_embryo");

  return {
    baseRank: cappedBase,
    greatSuccessRank: canGreatSuccessSameRank ? creatorRank : cappedBase,
    greatSuccessChance: canGreatSuccessSameRank ? 0.22 : 0,
    libCap,
    yearCap
  };
}

export function evaluateArtEvolutionUpgrade(state, parentArt, creator, libraryLv) {
  const parentRank = Math.max(0, Number(parentArt?.rankIndex) || 0);
  const creatorRank = Math.max(0, Number(creator?.realm?.rankIndex) || 0);
  const mastery = Number(creator?.learnedArts?.[parentArt?.id]?.mastery) || 0;
  const yearCap = getYearRealmCap(state?.meta?.worldYear || 1);
  const libCap = getLibraryArtRankCap(libraryLv);
  const talent = getTalentInfo(creator);
  const con = getConstitutionInfo(creator);

  const nextRank = Math.min(7, parentRank + 1);
  const isSpecialTalent = talent.id === "genius" || talent.id === "century_genius" || con?.id === "dao_embryo";
  const reqCreatorRank = isSpecialTalent ? nextRank : nextRank + 1;
  const reqMastery = nextRank >= 4 ? 100 : 95;
  const sect = creator?.sectId ? state.sects?.[creator.sectId] : null;
  const hasLegacy = sect ? Object.values(state.legacies || {}).some((l) => l.sectId === sect.id) : false;

  const reasons = [];
  if (parentArt?.integrity !== "intact") reasons.push("원본 비급이 완본이어야 등급 승급 가능");
  if (nextRank > yearCap) reasons.push(`시대 상한(${REALM_NAMES[yearCap]}) 초과`);
  if (nextRank > libCap) reasons.push(`장경각 Lv.${libraryLv} 상한(${REALM_NAMES[libCap]}) 초과`);
  if (creatorRank < reqCreatorRank) {
    reasons.push(`등급 승급은 ${REALM_NAMES[Math.min(7, reqCreatorRank)]} 이상 경지 필요`);
  }
  if (mastery < reqMastery) reasons.push(`원본 숙련도 ${reqMastery}% 이상 필요 (현재 ${mastery}%)`);
  if (nextRank >= 5 && !hasLegacy) reasons.push("화경급 이상 절학 격상은 선대 유산 필수");

  const canRankUp = reasons.length === 0 && parentRank < 7;
  return {
    canRankUp,
    targetRankIfRankUp: canRankUp ? nextRank : parentRank,
    rankUpChance: canRankUp ? (nextRank >= 5 ? 0.30 : 0.48) : 0,
    blockReason: reasons[0] || null
  };
}

// =========================================================
// 7. 자연경 대종사 탄생 및 천하제일문파 추대 · 여광 만료
// =========================================================
export function acclaimSupremeSectOnNaturalRealm(state, char, events = []) {
  const year = state.meta.worldYear;
  const season = state.meta.season;
  const cal = state.world?.dimension?.calendarName || "신력";
  const seasons = ["", "봄", "여름", "가을", "겨울"];
  const fullName = `${char.familyName || ""}${char.givenName || ""}`;
  const sect = char.sectId ? state.sects?.[char.sectId] : null;

  state.world.lastNaturalRealmYear = year;
  char.title = "대종사";

  const makeLog = (payload) => {
    state.meta.seq = (state.meta.seq || 1) + 1;
    const log = {
      id: `log_${year}_${season}_${String(state.meta.seq).padStart(4, "0")}`,
      year,
      season,
      turn: state.meta.turn,
      type: payload.type,
      importance: 3,
      refs: payload.refs,
      outcome: payload.outcome,
      narrative: payload.narrative
    };
    state.chronicle.push(log);
    if (Array.isArray(events)) events.push(log);
    return log;
  };

  makeLog({
    type: "natural_realm_ascended",
    refs: { charIds: [char.id], sectIds: sect ? [sect.id] : [] },
    outcome: { rankIndex: 7, rankName: "자연경" },
    narrative: `${cal} ${year}년 ${seasons[season] || ""}, ${sect ? sect.name + "의 " : "재야의 "}${fullName}이(가) 천지의 이치를 꿰뚫어 700년 만의 신화적 극경 '자연경'에 등극했다.`
  });

  if (sect && sect.status === "active") {
    sect.tier = 4;
    sect.resources.reputation += 320;
    if (sect.milestones) {
      sect.milestones.peakRankAchieved = 7;
      sect.milestones.peakAchievedYear = year;
      sect.milestones.majorFeats = (sect.milestones.majorFeats || 0) + 2;
    }
    sect.historyScore = calculateSectHistoryBreakdown(state, sect).total;

    state.world.supremeSect = {
      active: true,
      sectId: sect.id,
      sectName: sect.name,
      masterId: char.id,
      masterName: fullName,
      acclaimedYear: year,
      expiresYear: null
    };

    makeLog({
      type: "supreme_sect_acclaimed",
      refs: { sectIds: [sect.id], charIds: [char.id] },
      outcome: { sectId: sect.id, masterId: char.id },
      narrative: `${cal} ${year}년 ${seasons[season] || ""}, 자연경 대종사 ${fullName}을(를) 배출한 '${sect.name}'이(가) 천하 만인의 추앙을 받아 '천하제일문파'로 추대되었다.`
    });
  }

  return state.world.supremeSect;
}

export function refreshSupremeSectStatus(state, events = []) {
  const sup = state.world?.supremeSect;
  if (!sup || !sup.active) return;

  const year = state.meta.worldYear;
  const cal = state.world?.dimension?.calendarName || "신력";
  const sect = state.sects?.[sup.sectId];
  const master = state.characters?.[sup.masterId];

  if (!sect || sect.status !== "active") {
    sup.active = false;
    return;
  }

  if ((!master || master.status === "dead") && sup.expiresYear === null) {
    sup.expiresYear = year + 50;
  }

  if (sup.expiresYear !== null && year > sup.expiresYear) {
    sup.active = false;
    state.meta.seq = (state.meta.seq || 1) + 1;
    const log = {
      id: `log_${year}_${state.meta.season}_${String(state.meta.seq).padStart(4, "0")}`,
      year,
      season: state.meta.season,
      turn: state.meta.turn,
      type: "supreme_sect_expired",
      importance: 3,
      refs: { sectIds: [sect.id] },
      outcome: { sectId: sect.id },
      narrative: `${cal} ${year}년 봄, 대종사 ${sup.masterName}의 여광이 반세기 만에 잦아들며 '${sect.name}'의 천하제일문파 추대가 역사의 뒤안길로 물러났다.`
    };
    state.chronicle.push(log);
    if (Array.isArray(events)) events.push(log);
  }
}
