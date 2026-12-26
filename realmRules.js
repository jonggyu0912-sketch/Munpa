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

// 경지별 기하급수적 기본 돌파율 (0->1 ... 6->7)
export const EXPONENTIAL_BASE_RATE = [0.54, 0.32, 0.15, 0.07, 0.028, 0.01, 0.0045];

// 전 강호 현역 생존자 소프트캡 (초과 시 기하급수적 감쇠)
export const GLOBAL_REALM_SOFT_CAP = [999, 999, 45, 16, 6, 3, 1, 1];

// 문파 위상(tier)별 기본 지원 경지 상한 (초과 도전 시 9:1 확률 억제)
export const SECT_TIER_REALM_CEILING = {
  unaffiliated: 2, // 무소속 재야: 일류까지 정상, 절정 이상 10% 예외
  0: 1,            // 초막: 이류까지 정상, 일류는 10% 예외
  1: 2,            // 지방문관: 일류까지 정상, 절정은 10% 예외
  2: 3,            // 일대명문: 절정까지 정상, 초절정은 10% 예외
  3: 5,            // 대문파: 화경까지 정상, 현경은 10% 예외
  4: 6             // 천하명문: 현경까지 정상 (자연경은 700년 개방 시 기본 자격)
};

export const NATURAL_REALM_CONFIG = {
  unlockYear: 501,
  minCooldownYears: 580,       // 최소 580년 봉인 후 점진 개방 -> 평균 ~700년 주기
  supremeLingeringYears: 60    // 자연경 고수 타계 후 천하제일문파 여광 유지 연수
};

const SEASONS = ["", "봄", "여름", "가을", "겨울"];

function clamp(val, min, max) {
  return Math.max(min, Math.min(max, val));
}

function fullName(char) {
  return `${char?.familyName || ""}${char?.givenName || ""}`;
}

function nextId(state, prefix) {
  state.meta.seq = (state.meta.seq || 1) + 1;
  return `${prefix}_${String(state.meta.seq).padStart(4, "0")}`;
}

export function isCenturyGeniusChar(char) {
  return char?.talentTier === "century_genius" || Boolean(char?.traits?.includes("불세출의천재"));
}

// =========================================================
// 1. 강호력 연도별 절대 경지 상한
// =========================================================
export function getYearRealmCap(year) {
  const y = Number(year) || 1;
  if (y <= 100) return 2; // 100년까지 일류 제한
  if (y <= 300) return 4; // 300년까지 초절정 제한
  if (y <= 500) return 6; // 500년까지 현경 제한
  return 7;               // 501년부터 자연경 개방
}

export function getYearRealmCapInfo(year) {
  const cap = getYearRealmCap(year);
  if (cap === 2) return { cap, capName: REALM_NAMES[2], nextUnlockYear: 101, nextRealmName: "절정~초절정" };
  if (cap === 4) return { cap, capName: REALM_NAMES[4], nextUnlockYear: 301, nextRealmName: "화경~현경" };
  if (cap === 6) return { cap, capName: REALM_NAMES[6], nextUnlockYear: 501, nextRealmName: "자연경" };
  return { cap, capName: REALM_NAMES[7], nextUnlockYear: null, nextRealmName: null };
}

// =========================================================
// 2. 문파 위상별 기본 지원 경지 및 현역 고수 분포 조회
// =========================================================
export function getSectRealmCeiling(sect) {
  if (!sect || sect.status !== "active") return SECT_TIER_REALM_CEILING.unaffiliated;
  return SECT_TIER_REALM_CEILING[sect.tier] ?? 2;
}

export function getLivingCountAtOrAbove(state, minRankIndex) {
  let count = 0;
  for (const c of Object.values(state.characters || {})) {
    if (c.status !== "dead" && (c.realm?.rankIndex ?? 0) >= minRankIndex) {
      count += 1;
    }
  }
  return count;
}

// =========================================================
// 3. 자연경 700년 주기 개방 판정
// =========================================================
export function getNaturalRealmGateStatus(state) {
  const year = state.meta?.worldYear || 1;
  if (year < NATURAL_REALM_CONFIG.unlockYear) {
    return {
      open: false,
      reason: `강호력 ${NATURAL_REALM_CONFIG.unlockYear}년 이후부터 자연경이 열립니다.`,
      cycleBonus: 1
    };
  }

  // 이미 천하에 현역 자연경 고수가 살아 있다면 중복 출현 차단
  if (getLivingCountAtOrAbove(state, 7) >= 1) {
    return {
      open: false,
      reason: "이미 천하에 생존한 자연경 고수가 있어 새 자연경이 나지 않습니다.",
      cycleBonus: 0
    };
  }

  const lastYear = state.world?.lastNaturalRealmYear;
  if (typeof lastYear === "number") {
    const elapsed = year - lastYear;
    if (elapsed < NATURAL_REALM_CONFIG.minCooldownYears) {
      return {
        open: false,
        reason: `자연경은 약 700년에 한 번 출현합니다 (직전 강호력 ${lastYear}년, ${NATURAL_REALM_CONFIG.minCooldownYears - elapsed}년 남음).`,
        cycleBonus: 0
      };
    }
    // 580년 경과 후 점진적으로 개방 배율 상승 -> 평균 약 700년 주기 수렴
    const ramp = clamp(0.4 + ((elapsed - NATURAL_REALM_CONFIG.minCooldownYears) / 180) * 1.6, 0.4, 2.4);
    return { open: true, reason: null, cycleBonus: ramp };
  }

  // 최초 자연경(501년 이후): 501~700년 구간에 서서히 배율 상승
  const firstRamp = clamp(0.5 + ((year - NATURAL_REALM_CONFIG.unlockYear) / 200) * 1.5, 0.5, 2.2);
  return { open: true, reason: null, cycleBonus: firstRamp };
}

// =========================================================
// 4. 통합 경지 돌파 제약 · 배율 평가 (NPC · 플레이어 공용)
// =========================================================
export function evaluateRealmBreakthroughRules(state, char, targetRank) {
  const year = state.meta?.worldYear || 1;
  const yearCap = getYearRealmCap(year);

  if (targetRank > 7) {
    return { allowed: false, reason: "이미 최고 경지(자연경)에 도달했습니다." };
  }

  // 1) 연도 절대 제한 검사 (100년 일류 / 300년 초절정 / 500년 현경)
  if (targetRank > yearCap) {
    const info = getYearRealmCapInfo(year);
    return {
      allowed: false,
      reason: `강호력 ${info.nextUnlockYear - 1}년까지는 '${info.capName}' 경지가 한계입니다 (${info.nextUnlockYear}년 해금).`
    };
  }

  // 2) 자연경 700년 주기 개방 검사
  let naturalCycleMult = 1;
  if (targetRank === 7) {
    const gate = getNaturalRealmGateStatus(state);
    if (!gate.open) {
      return { allowed: false, reason: gate.reason };
    }
    naturalCycleMult = gate.cycleBonus;
  }

  // 3) 문파 위상별 경지 한계 (9:1 예외 규칙)
  const sect = char?.sectId ? state.sects?.[char.sectId] : null;
  const sectCeiling = getSectRealmCeiling(sect);
  const genius = isCenturyGeniusChar(char);

  // 자연경(7)은 천하명문(tier 4)이 기본 자격, 그 미만 위상은 예외 판정
  const effectiveCeiling = targetRank === 7 && sect?.tier === 4 ? 7 : sectCeiling;
  const overSteps = Math.max(0, targetRank - effectiveCeiling);

  let tierMultiplier = 1.0;
  let tierWarning = null;
  if (overSteps === 1) {
    // 10에 9는 문파 위상이 높아야 함 -> 미달 시 확률 1/10 (천재는 0.28로 소폭 완화)
    tierMultiplier = genius ? 0.28 : 0.10;
    tierWarning = `문파 위상 한계(${REALM_NAMES[effectiveCeiling]}) 초월 도전: 돌파율 ${Math.round(tierMultiplier * 100)}% 적용`;
  } else if (overSteps >= 2) {
    tierMultiplier = genius ? 0.08 : 0.015;
    tierWarning = `문파 위상 한계 2단계 이상 초월: 극희귀 예외(${(tierMultiplier * 100).toFixed(1)}%) 적용`;
  }

  // 4) 기하급수적 희소성 감쇠 (전 강호 현역 수 기반)
  const livingAtTarget = getLivingCountAtOrAbove(state, targetRank);
  const softCap = GLOBAL_REALM_SOFT_CAP[targetRank] ?? 1;
  let scarcityMultiplier = 1.0;
  if (targetRank >= 3 && livingAtTarget >= softCap) {
    scarcityMultiplier = Number(Math.pow(0.42, livingAtTarget - softCap + 1).toFixed(4));
  }

  const baseRate = EXPONENTIAL_BASE_RATE[targetRank - 1] ?? 0.0045;

  return {
    allowed: true,
    reason: null,
    baseRate,
    yearCap,
    sectCeiling: effectiveCeiling,
    overSteps,
    tierMultiplier,
    tierWarning,
    livingAtTarget,
    softCap,
    scarcityMultiplier,
    naturalCycleMult
  };
}

// =========================================================
// 5. 자연경 탄생 -> 천하제일문파 추대 및 유지/만료 관리
// =========================================================
export function acclaimSupremeSectOnNaturalRealm(state, char, events = null) {
  const year = state.meta?.worldYear || 1;
  const season = state.meta?.season || 1;
  const seasonText = SEASONS[season] || "";

  state.world.lastNaturalRealmYear = year;

  const sect = char?.sectId ? state.sects?.[char.sectId] : null;
  const masterName = fullName(char);
  char.title = "자연경 대종사";

  if (!sect || sect.status !== "active") {
    const soloLog = {
      id: nextId(state, `log_${year}_${season}`),
      year,
      season,
      turn: state.meta.turn,
      type: "natural_realm_ascended",
      importance: 3,
      refs: { sectIds: [], charIds: [char.id], artIds: [] },
      outcome: { masterId: char.id, sectId: null },
      narrative: `강호력 ${year}년 ${seasonText}, 700년에 한 번 나올까 말까 한 자연경 대종사 '${masterName}'이(가) 재야에서 탄생해 온 천하가 경외했다.`
    };
    state.chronicle.push(soloLog);
    if (Array.isArray(events)) events.push(soloLog);
    return { supremeSect: null, log: soloLog };
  }

  // 소속 문파를 즉시 천하명문(4) + 천하제일문파로 추대
  sect.tier = 4;
  sect.resources.reputation += 500;
  sect.historyScore += 450;
  sect.milestones = sect.milestones || {
    peakRankAchieved: 7,
    peakAchievedYear: year,
    majorFeats: 0,
    geniusFastTrackUntil: 0,
    lowActivityYears: 0
  };
  sect.milestones.peakRankAchieved = 7;
  sect.milestones.peakAchievedYear = year;
  sect.milestones.majorFeats += 3;

  state.world.supremeSect = {
    sectId: sect.id,
    sectName: sect.name,
    masterId: char.id,
    masterName,
    acclaimedYear: year,
    masterDeathYear: null,
    expiresYear: null, // 생존 중 무기한, 타계 시 +60년 여광 부여
    active: true
  };

  const log = {
    id: nextId(state, `log_${year}_${season}`),
    year,
    season,
    turn: state.meta.turn,
    type: "supreme_sect_acclaimed",
    importance: 3,
    refs: { sectIds: [sect.id], charIds: [char.id], artIds: [] },
    outcome: {
      sectId: sect.id,
      sectName: sect.name,
      masterId: char.id,
      masterName,
      acclaimedYear: year
    },
    narrative: `강호력 ${year}년 ${seasonText}, ${sect.name}에서 700년 만의 자연경 대종사 ${masterName}이(가) 탄생했다. 천하 무림은 만장일치로 '${sect.name}'을(를) '천하제일문파'로 추대했다.`
  };

  state.chronicle.push(log);
  if (Array.isArray(events)) events.push(log);

  return { supremeSect: state.world.supremeSect, log };
}

export function refreshSupremeSectStatus(state, events = null) {
  const sup = state.world?.supremeSect;
  if (!sup || !sup.active) return;

  const year = state.meta?.worldYear || 1;
  const season = state.meta?.season || 1;
  const sect = state.sects?.[sup.sectId];
  const master = state.characters?.[sup.masterId];

  // 문파 멸문 시 즉시 추대 해제
  if (!sect || sect.status !== "active") {
    sup.active = false;
    sup.expiresYear = year;
    return;
  }

  // 자연경 대종사 타계 시 그 시점부터 60년간 천하제일문파 여광 유지
  if (master && master.status === "dead" && sup.expiresYear === null) {
    const deathYear = master.timeline?.deathYear ?? year;
    sup.masterDeathYear = deathYear;
    sup.expiresYear = deathYear + NATURAL_REALM_CONFIG.supremeLingeringYears;
  }

  // 여광 기한 만료 시 천하제일문파 호칭 종료
  if (sup.expiresYear !== null && year >= sup.expiresYear) {
    sup.active = false;
    const log = {
      id: nextId(state, `log_${year}_${season}`),
      year,
      season,
      turn: state.meta.turn,
      type: "supreme_sect_expired",
      importance: 3,
      refs: { sectIds: [sect.id], charIds: master ? [master.id] : [], artIds: [] },
      outcome: { sectId: sect.id, sectName: sect.name, acclaimedYear: sup.acclaimedYear, endedYear: year },
      narrative: `강호력 ${year}년, 자연경 대종사 ${sup.masterName}의 여광이 저물며 ${sect.name}이(가) 누리던 '천하제일문파'의 시대가 막을 내렸다.`
    };
    state.chronicle.push(log);
    if (Array.isArray(events)) events.push(log);
  }
}
