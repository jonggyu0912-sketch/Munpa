// sectActions.js
import {
  getEffectiveStats,
  calculateCombatPower,
  simulateSectWar,
  REALM_NAMES
} from "./combat.js";
import { isCenturyGeniusChar } from "./realmRules.js";

export const FACILITY_CONFIG = {
  trainingGround: {
    name: "연무장",
    maxLevel: 5,
    baseCost: 180,
    costScale: 1.72,
    minRepPerLevel: 25,
    desc: "제자 수련 경험치, 무공 숙련도, 경지 돌파 확률 증가"
  },
  library: {
    name: "장경각",
    maxLevel: 5,
    baseCost: 220,
    costScale: 1.75,
    minRepPerLevel: 35,
    desc: "신규 무공 창안 · 기존 비급 개량 성공률 및 진화 세대 상한 확장"
  },
  apothecary: {
    name: "약방",
    maxLevel: 5,
    baseCost: 210,
    costScale: 1.68,
    minRepPerLevel: 25,
    desc: "부상 회복량 증가 및 치료비 절감 (대문파 이상 · Lv.3부터 영단 제조 해금)"
  },
  escortAgency: {
    name: "표국",
    maxLevel: 5,
    baseCost: 260,
    costScale: 1.82,
    minRepPerLevel: 40,
    desc: "분기별 안정 수입 증가 및 재야 고수 초빙 확률 보정"
  }
};

export const SECT_POLICIES = {
  balanced: {
    name: "중용 유지",
    desc: "균형 잡힌 내정과 수련을 유지합니다. (특수 보정 없음)"
  },
  strict: {
    name: "엄격 수련",
    desc: "수련 경험치·초식 숙련 +25% / 매 분기 체력 소모 및 충성도 소폭 하락"
  },
  mercantile: {
    name: "실리 경영",
    desc: "의뢰 은자 보수·시설 수입 +30% / 정파·질서 성향 세력과 우호도 서서히 감소"
  },
  chivalrous: {
    name: "의협 행보",
    desc: "의뢰 명성 +35% / 은자 보수 -25%, 의뢰 수행 시 부상 위험 소폭 증가"
  },
  secluded: {
    name: "은둔 자중",
    desc: "문파 유지비 -20%, 적대 습격 억제 / 명성 자연 성장 정체"
  }
};

export const MARTIAL_ART_CATEGORIES = [
  "검법",
  "도법",
  "창법",
  "장법",
  "수법",
  "암기",
  "보법",
  "심법"
];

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

const ROLE_BY_ORG = {
  문파: "장문인",
  세가: "가주",
  방파: "방주",
  교단: "교주"
};

const SEASONS = ["", "봄", "여름", "가을", "겨울"];
// 경지별 현실적 수련 속도 감쇠 (삼류->이류 5~7년, 이류->일류 9~12년, 일류->절정 15~20년+)
const REALM_EXP_RATE_BY_RANK = [0.68, 0.42, 0.25, 0.16, 0.10, 0.065, 0.04, 0.02];

function clamp(val, min, max) {
  return Math.max(min, Math.min(max, val));
}

function pick(arr) {
  return arr[Math.floor(Math.random() * arr.length)];
}

function fullName(char) {
  if (!char) return "미상";
  return `${char.familyName || ""}${char.givenName || ""}`;
}

function getCal(state) {
  return state.world?.dimension?.calendarName || "신력";
}

function nextId(state, prefix) {
  state.meta.seq = (state.meta.seq || 1) + 1;
  return `${prefix}_${String(state.meta.seq).padStart(4, "0")}`;
}

function getPlayerSect(state) {
  const id = state.meta?.playerSectId;
  return id ? state.sects?.[id] || null : null;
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

function getPool(state) {
  const p = state.world?.namingPool;
  return {
    clanSurnames: p?.clanSurnames?.length ? p.clanSurnames : ["단", "설", "묵", "연", "구", "곽", "엄", "변"],
    commonSurnames: p?.commonSurnames?.length ? p.commonSurnames : ["진", "소", "여", "우", "기", "도", "윤", "서"],
    givenSyllables: p?.givenSyllables?.length ? p.givenSyllables : ["랑", "설", "현", "묵", "연", "청", "벽", "휘"],
    sectPrefixes: p?.sectPrefixes?.length ? p.sectPrefixes : ["적", "벽", "창", "은", "흑", "낙", "성", "월"],
    sectCores: p?.sectCores?.length ? p.sectCores : ["월", "해", "성", "연", "림", "봉", "협", "원"]
  };
}

function pushLog(state, payload) {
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

export function getRelationTier(score) {
  const v = Number(score) || 0;
  if (v >= 70) return { key: "alliance", label: "혈맹 · 세교", badge: "badge-jade" };
  if (v >= 30) return { key: "friendly", label: "우호 교류", badge: "badge-info" };
  if (v <= -70) return { key: "blood_feud", label: "혈원 · 숙적", badge: "badge-danger" };
  if (v <= -30) return { key: "rival", label: "경쟁 · 견제", badge: "badge-accent" };
  return { key: "neutral", label: "중립", badge: "" };
}

// =========================================================
// 1. 제자 수련 (현실적 경지 속도 + 직속 사부 보정 + 방침 반영)
// =========================================================
export function getMasterMentorshipBonus(state, char) {
  if (!char?.masterId) return 0;
  const master = state.characters?.[char.masterId];
  if (!master || master.status === "dead" || master.sectId !== char.sectId) return 0;
  if (master.status === "roaming") return 0;

  const masterEff = getEffectiveStats(state, master);
  const rankGap = Math.max(0, (master.realm?.rankIndex || 0) - (char.realm?.rankIndex || 0));
  const retiredBonus = master.status === "retired" ? 0.06 : 0; // 태상장로 은거 지도 보정
  const raw = 0.08 + (masterEff.insight / 420) + Math.min(0.12, rankGap * 0.04) + retiredBonus;
  return Number(clamp(raw, 0.10, 0.36).toFixed(2));
}

export function trainDisciple(state, charId, options = {}) {
  const char = state.characters?.[charId];
  const sect = char?.sectId ? state.sects?.[char.sectId] : null;
  if (!char || !sect) {
    return { ok: false, reason: "수련 대상 제자 또는 문파를 찾을 수 없습니다." };
  }
  if (char.status !== "active") {
    return { ok: false, reason: `${fullName(char)}은(는) 현재 수련 가능한 상태가 아닙니다(${char.status}).` };
  }

  const focus = options.focus || "balanced";
  const eff = getEffectiveStats(state, char);
  const trainingLv = Number(sect.facilities?.trainingGround) || 0;
  const genius = isCenturyGeniusChar(char);
  const policy = sect.policy || "balanced";
  const policyMult = policy === "strict" ? 1.25 : 1.0;
  const masterBonus = getMasterMentorshipBonus(state, char);

  const realmWeight = focus === "realm" ? 1.32 : focus === "art" ? 0.65 : 1.0;
  const artWeight = focus === "art" ? 1.38 : focus === "realm" ? 0.62 : 1.0;

  const curRank = clamp(char.realm?.rankIndex ?? 0, 0, REALM_EXP_RATE_BY_RANK.length - 1);
  const rankRate = REALM_EXP_RATE_BY_RANK[curRank];
  const baseUnit = (eff.insight * 0.075 + eff.mind * 0.025) * (1 + trainingLv * 0.12) * (1 + masterBonus);
  const geniusMult = genius ? 2.4 : 1.0;

  const expGain = Number(
    Math.max(0.4, baseUnit * rankRate * realmWeight * policyMult * geniusMult * (0.9 + Math.random() * 0.2)).toFixed(2)
  );

  const prevExp = Number(char.realm.exp) || 0;
  char.realm.exp = Number(clamp(prevExp + expGain, 0, 100).toFixed(2));

  // 엄격 수련 방침 대가: 체력 소모 및 충성도 소폭 하락
  if (policy === "strict" && char.id !== sect.leaderId) {
    char.stats.hp = Math.max(Math.round(char.stats.maxHp * 0.6), char.stats.hp - 5);
    char.loyalty = clamp((char.loyalty ?? 70) - 1, 0, 100);
  }

  const artGains = [];
  const targetArtIds = options.artId
    ? [options.artId]
    : Object.entries(char.learnedArts || {})
        .filter(([, info]) => info?.equipped)
        .map(([id]) => id);

  for (const artId of targetArtIds) {
    const entry = char.learnedArts?.[artId];
    const art = state.martialArts?.[artId];
    if (!entry || !art) continue;

    // 잔결(fragmented) 비급은 숙련도 75% 상한
    const masteryCap = art.integrity === "fragmented" ? 75 : 100;
    if (entry.mastery >= masteryCap) continue;

    let legacyMult = 1;
    if (eff.legacy?.bonus?.specialtyCategory === art.category) {
      legacyMult = 1.22;
    }
    const diffPenalty = Math.max(0.35, 1 - Math.max(0, art.rankIndex - curRank) * 0.22);
    const masteryGain = Math.max(
      1,
      Math.round(
        (eff.insight * 0.055 + trainingLv * 0.9) *
          (1 + masterBonus * 0.8) *
          artWeight *
          policyMult *
          legacyMult *
          diffPenalty *
          (genius ? 1.85 : 1.0)
      )
    );

    const before = entry.mastery;
    entry.mastery = clamp(before + masteryGain, 0, masteryCap);
    artGains.push({ artId, artName: art.name, gain: entry.mastery - before, mastery: entry.mastery });
  }

  return {
    ok: true,
    charId: char.id,
    charName: fullName(char),
    expGain: Number((char.realm.exp - prevExp).toFixed(2)),
    expNow: char.realm.exp,
    readyForBreakthrough: char.realm.exp >= 100 && curRank < REALM_NAMES.length - 1,
    artGains
  };
}

// =========================================================
// 2. 부상 회복 · 긴급 치료 (영단 사용 · 약방 치료비 절감)
// =========================================================
export function processRecovery(state, sectId) {
  const sect = state.sects?.[sectId];
  if (!sect) return [];

  const apothecaryLv = Number(sect.facilities?.apothecary) || 0;
  const members = Object.values(state.characters || {}).filter(
    (c) => c.sectId === sectId && c.status !== "dead"
  );

  const recovered = [];
  for (const char of members) {
    // 병목 쿨타임 감소
    if ((char.realm?.bottleneckTurns || 0) > 0) {
      char.realm.bottleneckTurns = Math.max(0, char.realm.bottleneckTurns - 1);
      if (char.realm.bottleneckTurns === 0) {
        char.realm.bottleneck = false;
      }
    }

    if (char.status !== "active" && char.status !== "injured") continue;
    if (char.stats.hp >= char.stats.maxHp && char.status === "active") continue;

    const rate = char.status === "injured" ? 0.16 + apothecaryLv * 0.06 : 0.12 + apothecaryLv * 0.04;
    const heal = Math.max(8, Math.round(char.stats.maxHp * rate));
    const beforeHp = char.stats.hp;
    char.stats.hp = clamp(beforeHp + heal, 0, char.stats.maxHp);

    let statusRestored = false;
    if (char.status === "injured" && char.stats.hp >= Math.floor(char.stats.maxHp * 0.72)) {
      char.status = "active";
      statusRestored = true;
    }

    recovered.push({
      charId: char.id,
      charName: fullName(char),
      healed: char.stats.hp - beforeHp,
      hpNow: char.stats.hp,
      maxHp: char.stats.maxHp,
      statusRestored
    });
  }

  return recovered;
}

export function treatDisciple(state, charId, options = {}) {
  const char = state.characters?.[charId];
  const sect = char?.sectId ? state.sects?.[char.sectId] : null;
  if (!char || !sect) return { ok: false, reason: "치료할 제자를 찾을 수 없습니다." };
  if (char.status === "dead") return { ok: false, reason: "사망한 인물은 치료할 수 없습니다." };
  if (char.stats.hp >= char.stats.maxHp && char.status === "active") {
    return { ok: false, reason: "이미 체력이 완전한 상태입니다." };
  }

  const apothecaryLv = Number(sect.facilities?.apothecary) || 0;
  const discount = Math.min(0.45, apothecaryLv * 0.09);
  const usePill = Boolean(options.usePill ?? options.useElixir);
  const silverCost = Math.round((usePill ? 25 : 65) * (1 - discount));

  if ((sect.resources.silver || 0) < silverCost) {
    return { ok: false, reason: `치료에 필요한 은자(${silverCost}냥)가 부족합니다.` };
  }
  if (usePill && (sect.resources.pills || 0) < 1) {
    return { ok: false, reason: "문파에 보유한 영단이 부족합니다." };
  }

  sect.resources.silver -= silverCost;
  if (usePill) sect.resources.pills -= 1;

  const healRatio = usePill ? 0.70 + apothecaryLv * 0.05 : 0.34 + apothecaryLv * 0.05;
  const beforeHp = char.stats.hp;
  char.stats.hp = clamp(beforeHp + Math.round(char.stats.maxHp * healRatio), 0, char.stats.maxHp);
  char.loyalty = clamp((char.loyalty ?? 70) + (usePill ? 6 : 2), 0, 100);

  const statusRestored = char.status === "injured" && char.stats.hp >= Math.floor(char.stats.maxHp * 0.7);
  if (statusRestored) char.status = "active";

  return {
    ok: true,
    charName: fullName(char),
    healed: char.stats.hp - beforeHp,
    hpNow: char.stats.hp,
    statusRestored,
    silverCost,
    pillUsed: usePill ? 1 : 0
  };
}

// =========================================================
// 3. 강호 의뢰 시스템 (초막 생계 + 약재 수급 + 기연 영약/실전 비급)
// =========================================================
export function refreshCommissions(state) {
  const sect = getPlayerSect(state);
  if (!sect) return [];

  const reg = state.world.regions?.[sect.regionId];
  const regName = reg?.name || "중주";
  const isWinter = state.meta.season === 4;
  const tier = sect.tier || 0;

  const list = [
    {
      id: nextId(state, "comm"),
      title: `${regName} 산중 약초 채집`,
      type: "herb",
      regionId: sect.regionId,
      reqRank: 0,
      targetPower: 165 + tier * 40,
      silverReward: isWinter ? 45 : 60 + tier * 20,
      repReward: 4 + tier,
      herbReward: isWinter ? 1 : 2,
      riskLevel: "낮음",
      completed: false
    },
    {
      id: nextId(state, "comm"),
      title: `${regName} 상단 행로 호위`,
      type: "escort",
      regionId: sect.regionId,
      reqRank: 0,
      targetPower: 245 + tier * 75,
      silverReward: 115 + tier * 55,
      repReward: 8 + tier * 3,
      herbReward: 0,
      riskLevel: "보통",
      completed: false
    },
    {
      id: nextId(state, "comm"),
      title: `${regName} 외곽 흑도·산적 소탕`,
      type: "bandit",
      regionId: sect.regionId,
      reqRank: 1,
      targetPower: 365 + tier * 100,
      silverReward: 175 + tier * 80,
      repReward: 15 + tier * 5,
      herbReward: 1,
      riskLevel: "높음",
      completed: false
    }
  ];

  // 미탐사 멸문 유적이 존재하면 유적 탐사 의뢰 추가 (실전 비급 / 기연 영약 발견 확률 상승)
  const unexploredRuins = Object.values(state.world.ruins || {}).filter((r) => !r.explored);
  if (unexploredRuins.length > 0 && !isWinter) {
    const ruin = pick(unexploredRuins);
    list.push({
      id: nextId(state, "comm"),
      title: `유적 탐사: ${ruin.name}`,
      type: "ruin",
      ruinId: ruin.id,
      regionId: ruin.regionId,
      reqRank: 1,
      targetPower: 430 + tier * 95,
      silverReward: 130 + tier * 60,
      repReward: 18 + tier * 4,
      herbReward: 2,
      riskLevel: "위험",
      completed: false
    });
  } else if (!isWinter) {
    list.push({
      id: nextId(state, "comm"),
      title: `${regName} 영지 분쟁 중재`,
      type: "mediate",
      regionId: sect.regionId,
      reqRank: 1,
      targetPower: 310 + tier * 85,
      silverReward: 140 + tier * 65,
      repReward: 20 + tier * 6,
      herbReward: 0,
      riskLevel: "보통",
      completed: false
    });
  }

  state.world.commissions = list;
  return list;
}

export function dispatchCommission(state, commissionId, charId) {
  const sect = getPlayerSect(state);
  const char = state.characters?.[charId];
  const comm = (state.world.commissions || []).find((c) => c.id === commissionId);

  if (!sect || !char || !comm) {
    return { ok: false, reason: "의뢰 또는 파견 제자를 찾을 수 없습니다." };
  }
  if (comm.completed) {
    return { ok: false, reason: "이번 분기에 이미 완료된 의뢰입니다." };
  }
  if (char.sectId !== sect.id || char.status !== "active") {
    return { ok: false, reason: "활동 중인 본 문파 제자만 파견할 수 있습니다." };
  }
  if (char.actedCommissionTurn === state.meta.turn) {
    return { ok: false, reason: `${fullName(char)}은(는) 이번 분기에 이미 의뢰를 수행했습니다.` };
  }

  const pow = calculateCombatPower(state, char).total;
  const ratio = pow / Math.max(100, comm.targetPower);
  const policy = sect.policy || "balanced";

  let successChance = clamp(0.45 + (ratio - 0.75) * 0.65, 0.15, 0.96);
  if (comm.type === "herb") successChance = clamp(successChance + 0.12, 0.35, 0.98);
  if (policy === "chivalrous") successChance = clamp(successChance - 0.04, 0.15, 0.95);

  const success = Math.random() < successChance;
  comm.completed = true;
  char.actedCommissionTurn = state.meta.turn;

  const year = state.meta.worldYear;
  const cal = getCal(state);
  const seasonText = SEASONS[state.meta.season] || "";
  const name = fullName(char);

  if (success) {
    let silverGain = comm.silverReward;
    let repGain = comm.repReward;
    if (policy === "mercantile") silverGain = Math.round(silverGain * 1.30);
    if (policy === "chivalrous") {
      repGain = Math.round(repGain * 1.35);
      silverGain = Math.round(silverGain * 0.75);
    }

    sect.resources.silver += silverGain;
    sect.resources.reputation += repGain;
    sect.resources.herbs = (sect.resources.herbs || 0) + (comm.herbReward || 0);

    char.feats = char.feats || { duelsWon: 0, commissionsDone: 0 };
    char.feats.commissionsDone += 1;
    char.realm.exp = Number(clamp((char.realm.exp || 0) + 1.5, 0, 100).toFixed(2));
    char.loyalty = clamp((char.loyalty ?? 70) + 3, 0, 100);

    // 소모 체력
    const fatigue = comm.riskLevel === "위험" ? 26 : comm.riskLevel === "높음" ? 18 : 8;
    char.stats.hp = Math.max(20, char.stats.hp - fatigue);

    // 기연 판정: 천지영약 발견 또는 유적 실전 비급 재발견
    let foundElixir = false;
    let recoveredArt = null;

    const elixirChance = comm.type === "ruin" ? 0.16 : comm.type === "herb" ? 0.055 : 0.025;
    if (Math.random() < elixirChance) {
      sect.resources.elixirs = (sect.resources.elixirs || 0) + 1;
      foundElixir = true;
    }

    if (comm.type === "ruin" && comm.ruinId && state.world.ruins?.[comm.ruinId]) {
      const ruin = state.world.ruins[comm.ruinId];
      ruin.explored = true;
      const lostId = (ruin.lostArtIds || []).find(
        (id) => state.martialArts?.[id] && !sect.ownedArtIds.includes(id)
      );
      if (lostId && Math.random() < 0.55) {
        const art = state.martialArts[lostId];
        art.integrity = Math.random() < 0.45 ? "intact" : "fragmented";
        sect.ownedArtIds.push(lostId);
        recoveredArt = art;
      }
    }

    const extraNotes = [];
    if (comm.herbReward) extraNotes.push(`약재 ${comm.herbReward}개`);
    if (foundElixir) extraNotes.push("기연으로 천지영약 1주 발견");
    if (recoveredArt) extraNotes.push(`실전 비급 '${recoveredArt.name}'(${recoveredArt.integrity === "intact" ? "완본" : "잔결"}) 발굴`);

    const log = pushLog(state, {
      type: foundElixir || recoveredArt ? "serendipity_found" : "commission_success",
      importance: foundElixir || recoveredArt ? 3 : 1,
      refs: {
        sectIds: [sect.id],
        charIds: [char.id],
        artIds: recoveredArt ? [recoveredArt.id] : []
      },
      outcome: { silverGain, repGain, foundElixir, recoveredArtId: recoveredArt?.id || null },
      narrative: `${cal} ${year}년 ${seasonText}, ${sect.name}의 ${name}이(가) '${comm.title}' 의뢰를 완수해 은자 ${silverGain}냥과 명성 ${repGain}을 얻었다.${extraNotes.length ? ` (${extraNotes.join(" · ")})` : ""}`
    });

    return { ok: true, success: true, silverGain, repGain, foundElixir, recoveredArt, log };
  }

  // 실패 시 부상(위험 의뢰는 극저확률 전사)
  const severeRisk = comm.riskLevel === "위험" || comm.riskLevel === "높음";
  const dmg = Math.round(char.stats.maxHp * (severeRisk ? 0.55 : 0.35));
  char.stats.hp = Math.max(8, char.stats.hp - dmg);
  char.status = "injured";
  char.loyalty = clamp((char.loyalty ?? 70) - 3, 0, 100);

  let died = false;
  if (comm.riskLevel === "위험" && ratio < 0.7 && Math.random() < 0.14) {
    char.status = "dead";
    char.timeline.deathYear = year;
    died = true;
  }

  const log = pushLog(state, {
    type: "commission_fail",
    importance: died ? 3 : 2,
    refs: { sectIds: [sect.id], charIds: [char.id] },
    outcome: { success: false, died },
    narrative: died
      ? `${cal} ${year}년 ${seasonText}, '${comm.title}' 수행 중 ${name}이(가) 험난한 변고를 당해 끝내 돌아오지 못했다.`
      : `${cal} ${year}년 ${seasonText}, ${name}이(가) '${comm.title}' 의뢰 수행에 실패하고 부상을 입은 채 귀환했다.`
  });

  return { ok: true, success: false, died, log };
}

// =========================================================
// 4. 어린 입문생 모집 vs 재야 객경 초빙 · 충성도 관리
// =========================================================
export function recruitApprentice(state) {
  const sect = getPlayerSect(state);
  if (!sect) return { ok: false, reason: "문파를 찾을 수 없습니다." };

  const year = state.meta.worldYear;
  if ((sect.lastApprenticeYear || 0) >= year) {
    return { ok: false, reason: "입문생 모집은 1년에 한 번만 진행할 수 있습니다." };
  }

  const silverCost = 40;
  if ((sect.resources.silver || 0) < silverCost) {
    return { ok: false, reason: `입문생 정착 비용(${silverCost}냥)이 부족합니다.` };
  }

  sect.resources.silver -= silverCost;
  sect.lastApprenticeYear = year;

  const pool = getPool(state);
  const id = nextId(state, "char");
  const isClan = sect.orgType === "세가" && Boolean(sect.lineage?.surname);
  const familyName = isClan ? sect.lineage.surname : pick(pool.commonSurnames);
  const givenName = pick(pool.givenSyllables) + pick(pool.givenSyllables);
  const age = 12 + Math.floor(Math.random() * 4);
  const isProdigy = Math.random() < 0.08 + (sect.tier || 0) * 0.025;
  const starterArtId = sect.ownedArtIds[0] || null;

  const char = {
    id,
    familyName,
    givenName,
    title: null,
    sectId: sect.id,
    origin: isClan ? "가문혈통" : "어린입문생",
    role: "내문제자",
    status: "active",
    recruitType: isClan ? "bloodline" : "disciple",
    loyalty: 85 + Math.floor(Math.random() * 11),
    masterId: sect.leaderId || null,
    activity: null,
    talentTier: isProdigy ? "prodigy" : "normal",
    ambition: 28 + Math.floor(Math.random() * 42),
    timeline: { birthYear: year - age, joinYear: year, deathYear: null },
    family: { parentIds: [], childrenIds: [] },
    realm: { rankIndex: 0, exp: 0, bottleneck: false, bottleneckTurns: 0, seclusionBonus: 0 },
    stats: {
      physique: (isProdigy ? 62 : 44) + Math.floor(Math.random() * 20),
      insight: (isProdigy ? 72 : 48) + Math.floor(Math.random() * 20),
      mind: (isProdigy ? 64 : 48) + Math.floor(Math.random() * 20),
      hp: 90,
      maxHp: 90
    },
    agingDecay: 0,
    feats: { duelsWon: 0, commissionsDone: 0 },
    traits: isProdigy ? ["기재", "충직함"] : ["충직함"],
    learnedArts: starterArtId ? { [starterArtId]: { mastery: 8, equipped: true } } : {},
    mentorLegacyId: null
  };

  state.characters[id] = char;

  const log = pushLog(state, {
    type: "apprentice_joined",
    importance: isProdigy ? 2 : 1,
    refs: { sectIds: [sect.id], charIds: [id] },
    outcome: { age, isProdigy },
    narrative: `${getCal(state)} ${year}년 ${SEASONS[state.meta.season] || ""}, ${age}세의 어린 ${isProdigy ? "기재 " : ""}입문생 ${fullName(char)}이(가) ${sect.name}의 산문에 들어 정통 제자가 되었다.`
  });

  return { ok: true, char, isProdigy, log };
}

export function rewardDisciple(state, charId, silverCost = 50) {
  const sect = getPlayerSect(state);
  const char = state.characters?.[charId];
  if (!sect || !char || char.sectId !== sect.id || char.status === "dead") {
    return { ok: false, reason: "포상 대상 제자를 찾을 수 없습니다." };
  }
  if ((sect.resources.silver || 0) < silverCost) {
    return { ok: false, reason: `포상에 필요한 은자(${silverCost}냥)가 부족합니다.` };
  }

  sect.resources.silver -= silverCost;
  const gain = 12 + Math.floor(silverCost / 25) * 2;
  char.loyalty = clamp((char.loyalty ?? 60) + gain, 0, 100);
  return { ok: true, charName: fullName(char), loyaltyNow: char.loyalty, silverCost };
}

export function getRecruitCandidates(state) {
  return Object.values(state.characters || {})
    .filter((c) => c.status === "active" && c.sectId === null)
    .sort(
      (a, b) =>
        Number(isCenturyGeniusChar(b)) - Number(isCenturyGeniusChar(a)) ||
        b.realm.rankIndex - a.realm.rankIndex ||
        b.stats.insight - a.stats.insight
    );
}

export function calculateRecruitChance(state, targetCharId, options = {}) {
  const sect = getPlayerSect(state);
  const target = state.characters?.[targetCharId];
  if (!sect || !target || target.sectId !== null || target.status !== "active") {
    return { canRecruit: false, reason: "영입 가능한 무소속 인물이 아닙니다.", chance: 0 };
  }

  const silverOffer = Math.max(0, Number(options.silverOffer) || 0);
  const escortLv = Number(sect.facilities?.escortAgency) || 0;
  const genius = isCenturyGeniusChar(target);

  const base = 0.30;
  const repBonus = Math.min(0.28, (sect.resources.reputation || 0) * 0.0012);
  const tierBonus = (sect.tier || 0) * 0.06;
  const offerBonus = Math.min(0.32, (silverOffer / 500) * 0.32);
  const escortBonus = escortLv * 0.03;

  const ambitionPenalty = Math.max(0, (target.ambition - 50) * 0.0075);
  const rankPenalty = (target.realm.rankIndex || 0) * 0.09;
  const geniusPenalty = genius ? 0.10 : 0;

  const clanBonus =
    sect.orgType === "세가" && sect.lineage?.surname && sect.lineage.surname === target.familyName
      ? 0.15
      : 0;

  const raw =
    base + repBonus + tierBonus + offerBonus + escortBonus + clanBonus - ambitionPenalty - rankPenalty - geniusPenalty;
  const chance = Number(clamp(raw, 0.05, 0.92).toFixed(3));

  return {
    canRecruit: true,
    isGenius: genius,
    chance,
    recommendedOffer: (genius ? 240 : 80) + target.realm.rankIndex * 70
  };
}

export function recruitWanderer(state, targetCharId, options = {}) {
  const sect = getPlayerSect(state);
  const target = state.characters?.[targetCharId];
  const silverOffer = Math.max(0, Number(options.silverOffer) || 0);

  const preview = calculateRecruitChance(state, targetCharId, { silverOffer });
  if (!preview.canRecruit) return { ok: false, reason: preview.reason };

  if ((sect.resources.silver || 0) < silverOffer) {
    return { ok: false, reason: `예물로 제시할 은자(${silverOffer}냥)가 부족합니다.` };
  }

  const success = Math.random() < preview.chance;
  const spentSilver = success
    ? silverOffer
    : Math.min(sect.resources.silver, Math.max(20, Math.round(silverOffer * 0.3)));
  sect.resources.silver = Math.max(0, sect.resources.silver - spentSilver);

  const year = state.meta.worldYear;
  const cal = getCal(state);
  const seasonText = SEASONS[state.meta.season] || "";
  const name = fullName(target);
  const genius = isCenturyGeniusChar(target);
  const acquiredArtIds = [];

  if (success) {
    target.sectId = sect.id;
    target.timeline.joinYear = year;
    target.recruitType = "guest";
    target.loyalty = 48 + Math.floor(Math.random() * 18); // 외부 객경은 초기 충성도가 낮음
    target.role = genius ? "진전제자" : target.realm.rankIndex >= 2 ? "객경장로" : "객경";

    for (const artId of Object.keys(target.learnedArts || {})) {
      if (state.martialArts?.[artId] && !sect.ownedArtIds.includes(artId)) {
        sect.ownedArtIds.push(artId);
        acquiredArtIds.push(artId);
      }
    }

    const starterArtId = sect.ownedArtIds[0];
    if (starterArtId && !target.learnedArts[starterArtId]) {
      target.learnedArts[starterArtId] = {
        mastery: 10,
        equipped: Object.keys(target.learnedArts).length === 0
      };
    }

    sect.resources.reputation += 8 + target.realm.rankIndex * 6;

    if (genius) {
      const ms = ensureMilestones(sect);
      ms.geniusFastTrackUntil = Math.max(ms.geniusFastTrackUntil || 0, year + 35);
      if (target.realm.rankIndex >= ms.peakRankAchieved) {
        ms.peakRankAchieved = target.realm.rankIndex;
        ms.peakAchievedYear = year;
      }
      sect.resources.reputation += 45;
    }
  }

  const artNote =
    acquiredArtIds.length > 0
      ? ` 독자 비급 ${acquiredArtIds.length}종도 함께 전해졌다.`
      : "";
  const geniusNote =
    genius && success ? " 천재의 합류로 문파의 쾌속 승급 특혜가 열렸다." : "";

  const log = pushLog(state, {
    type: success ? "recruit_success" : "recruit_fail",
    importance: success && (target.realm.rankIndex >= 2 || genius) ? 3 : 2,
    refs: { sectIds: [sect.id], charIds: [target.id], artIds: acquiredArtIds },
    outcome: { success, isGenius: genius, chance: preview.chance, spentSilver, acquiredArtIds },
    narrative: success
      ? `${cal} ${year}년 ${seasonText}, 재야의 ${genius ? "불세출의 천재 " : ""}${REALM_NAMES[target.realm.rankIndex]} 무인 ${name}이(가) ${sect.name}의 ${target.role}(으)로 초빙되었다.${artNote}${geniusNote}`
      : `${cal} ${year}년 ${seasonText}, ${sect.name}이(가) 재야의 무인 ${name}에게 출사를 청했으나 거절당했다.`
  });

  return { ok: true, success, isGenius: genius, spentSilver, acquiredArtIds, preview, log };
}

// =========================================================
// 5. 직속 사제 배정 · 은거(태상장로) · 후계 지명 · 유람 · 폐관수련
// =========================================================
export function assignDirectMaster(state, charId, masterId) {
  const sect = getPlayerSect(state);
  const char = state.characters?.[charId];
  if (!sect || !char || char.sectId !== sect.id || char.status === "dead") {
    return { ok: false, reason: "대상 제자를 찾을 수 없습니다." };
  }
  if (!masterId) {
    char.masterId = null;
    return { ok: true, charName: fullName(char), masterName: null };
  }
  if (masterId === charId) {
    return { ok: false, reason: "자기 자신을 사부로 삼을 수 없습니다." };
  }
  const master = state.characters?.[masterId];
  if (!master || master.sectId !== sect.id || master.status === "dead") {
    return { ok: false, reason: "사부는 본 문파 소속 생존 인물이어야 합니다." };
  }
  if (master.masterId === charId) {
    return { ok: false, reason: "상호 사제 관계는 지정할 수 없습니다." };
  }

  char.masterId = masterId;
  char.loyalty = clamp((char.loyalty ?? 70) + 4, 0, 100);
  return { ok: true, charName: fullName(char), masterName: fullName(master) };
}

export function retireCharacter(state, charId) {
  const sect = getPlayerSect(state);
  const char = state.characters?.[charId];
  if (!sect || !char || char.sectId !== sect.id || char.status === "dead") {
    return { ok: false, reason: "은거할 인물을 찾을 수 없습니다." };
  }
  if (char.status === "retired") {
    return { ok: false, reason: "이미 일선에서 물러나 은거 중입니다." };
  }

  const wasLeader = sect.leaderId === char.id;
  const activeOthers = Object.values(state.characters || {}).filter(
    (c) => c.sectId === sect.id && c.id !== char.id && c.status !== "dead" && c.status !== "retired"
  );
  if (wasLeader && activeOthers.length === 0) {
    return { ok: false, reason: "뒤를 이을 활동 제자가 없어 장문인이 은거할 수 없습니다." };
  }

  char.status = "retired";
  char.activity = null;
  char.role = "태상장로";

  if (wasLeader) {
    sect.leaderId = null;
    state.world.pendingSuccession = {
      sectId: sect.id,
      formerLeaderId: char.id,
      formerLeaderName: fullName(char),
      reason: "은거 선위",
      year: state.meta.worldYear
    };
  }

  const log = pushLog(state, {
    type: "character_retired",
    importance: wasLeader ? 3 : 2,
    refs: { sectIds: [sect.id], charIds: [char.id] },
    outcome: { wasLeader },
    narrative: `${getCal(state)} ${state.meta.worldYear}년 ${SEASONS[state.meta.season] || ""}, ${sect.name}의 ${fullName(char)}이(가) 일선에서 물러나 태상장로로 은거하며 후학 지도에 전념하기로 했다.`
  });

  return { ok: true, charName: fullName(char), triggeredSuccession: wasLeader, log };
}

export function resolveSuccession(state, heirCharId) {
  const pending = state.world.pendingSuccession;
  const sect = getPlayerSect(state);
  const heir = state.characters?.[heirCharId];

  if (!pending || !sect || !heir || heir.sectId !== sect.id || heir.status === "dead" || heir.status === "retired") {
    return { ok: false, reason: "적합한 후계자 후보가 아닙니다." };
  }

  sect.leaderId = heir.id;
  heir.role = ROLE_BY_ORG[sect.orgType] || "장문인";
  heir.loyalty = 100;
  sect.lineage.generationCount = (sect.lineage.generationCount || 1) + 1;

  // 후계 경쟁에서 밀려난 야망 높은 고수들은 충성도 하락 (문파 내 정치)
  const disgruntled = [];
  const members = Object.values(state.characters || {}).filter(
    (c) => c.sectId === sect.id && c.id !== heir.id && c.status !== "dead" && c.status !== "retired"
  );
  for (const m of members) {
    if (m.realm.rankIndex > heir.realm.rankIndex || (m.ambition >= 72 && m.realm.rankIndex >= heir.realm.rankIndex)) {
      const drop = 14 + Math.floor((m.ambition - 50) * 0.25);
      m.loyalty = clamp((m.loyalty ?? 70) - drop, 0, 100);
      disgruntled.push(fullName(m));
    }
  }

  state.world.pendingSuccession = null;

  const disNote = disgruntled.length > 0 ? ` 한편 ${disgruntled.join(", ")} 등 실력파 원로들 사이에서는 미묘한 불만이 감돌았다.` : "";
  const log = pushLog(state, {
    type: "sect_succession",
    importance: 3,
    refs: { sectIds: [sect.id], charIds: [heir.id] },
    outcome: { heirId: heir.id, generation: sect.lineage.generationCount, disgruntled },
    narrative: `${getCal(state)} ${state.meta.worldYear}년 ${SEASONS[state.meta.season] || ""}, ${fullName(heir)}이(가) ${sect.name} 제${sect.lineage.generationCount}대 ${heir.role} 자리에 올랐다.${disNote}`
  });

  return { ok: true, heirName: fullName(heir), disgruntled, log };
}

export function startRoaming(state, charId, turns = 4) {
  const sect = getPlayerSect(state);
  const char = state.characters?.[charId];
  if (!sect || !char || char.sectId !== sect.id || char.status !== "active") {
    return { ok: false, reason: "강호 유람을 떠날 수 있는 활동 제자가 아닙니다." };
  }
  const travelCost = 35;
  if ((sect.resources.silver || 0) < travelCost) {
    return { ok: false, reason: `유람 노자(${travelCost}냥)가 부족합니다.` };
  }

  sect.resources.silver -= travelCost;
  char.status = "roaming";
  char.activity = {
    type: "roaming",
    turnsLeft: clamp(Number(turns) || 4, 2, 8),
    totalTurns: clamp(Number(turns) || 4, 2, 8)
  };
  char.loyalty = clamp((char.loyalty ?? 70) + 5, 0, 100);

  return { ok: true, charName: fullName(char), turns: char.activity.turnsLeft };
}

export function startSeclusion(state, charId, turns = 4) {
  const sect = getPlayerSect(state);
  const char = state.characters?.[charId];
  if (!sect || !char || char.sectId !== sect.id || char.status !== "active") {
    return { ok: false, reason: "폐관수련에 들 수 있는 활동 제자가 아닙니다." };
  }

  char.status = "secluded";
  char.activity = {
    type: "seclusion",
    turnsLeft: clamp(Number(turns) || 4, 2, 12),
    totalTurns: clamp(Number(turns) || 4, 2, 12)
  };

  return { ok: true, charName: fullName(char), turns: char.activity.turnsLeft };
}

export function cancelActivity(state, charId) {
  const sect = getPlayerSect(state);
  const char = state.characters?.[charId];
  if (!sect || !char || char.sectId !== sect.id) {
    return { ok: false, reason: "대상 인물을 찾을 수 없습니다." };
  }
  if (char.status !== "roaming" && char.status !== "secluded") {
    return { ok: false, reason: "현재 유람이나 폐관수련 중인 제자가 아닙니다." };
  }

  const prev = char.status === "roaming" ? "강호 유람" : "폐관수련";
  char.status = "active";
  char.activity = null;
  return { ok: true, charName: fullName(char), prev };
}

// =========================================================
// 6. 대문파 연단 제조 (영단) · 천지영약 복용 · 문파 신물 제작
// =========================================================
export function getPillCraftInfo(state) {
  const sect = getPlayerSect(state);
  if (!sect) return { canCraft: false, reason: "문파 정보 없음" };

  const tier = sect.tier || 0;
  const apothecaryLv = Number(sect.facilities?.apothecary) || 0;
  const silverCost = 480;
  const herbCost = 3;

  if (tier < 3) {
    return {
      canCraft: false,
      reason: "영단 연단 제조는 문파 위상 '대문파(3단계)' 이상부터 해금됩니다.",
      silverCost,
      herbCost,
      chance: 0
    };
  }
  if (apothecaryLv < 3) {
    return {
      canCraft: false,
      reason: `영단 제조에는 약방 Lv.3 이상이 필요합니다 (현재 Lv.${apothecaryLv}).`,
      silverCost,
      herbCost,
      chance: 0
    };
  }

  const chance = Number(clamp(0.55 + (apothecaryLv - 2) * 0.10, 0.55, 0.88).toFixed(2));
  const hasSilver = (sect.resources.silver || 0) >= silverCost;
  const hasHerbs = (sect.resources.herbs || 0) >= herbCost;

  let reason = null;
  if (!hasSilver) reason = `은자가 부족합니다 (${sect.resources.silver}/${silverCost}냥).`;
  else if (!hasHerbs) reason = `약재가 부족합니다 (${sect.resources.herbs || 0}/${herbCost}개).`;

  return { canCraft: hasSilver && hasHerbs, reason, silverCost, herbCost, chance };
}

export function craftPills(state) {
  const sect = getPlayerSect(state);
  const info = getPillCraftInfo(state);
  if (!info.canCraft) return { ok: false, reason: info.reason, info };

  sect.resources.silver -= info.silverCost;
  sect.resources.herbs -= info.herbCost;

  const success = Math.random() < info.chance;
  const year = state.meta.worldYear;
  const cal = getCal(state);
  const seasonText = SEASONS[state.meta.season] || "";

  if (!success) {
    const log = pushLog(state, {
      type: "pill_craft_fail",
      importance: 1,
      refs: { sectIds: [sect.id] },
      outcome: { success: false },
      narrative: `${cal} ${year}년 ${seasonText}, ${sect.name} 약방에서 화후 조절에 실패해 연단이 폐단되고 말았다.`
    });
    return { ok: true, success: false, gained: 0, log };
  }

  const crit = Math.random() < 0.22;
  const gained = crit ? 2 : 1;
  sect.resources.pills = (sect.resources.pills || 0) + gained;

  const log = pushLog(state, {
    type: "pill_crafted",
    importance: 1,
    refs: { sectIds: [sect.id] },
    outcome: { success: true, gained },
    narrative: `${cal} ${year}년 ${seasonText}, ${sect.name} 약방의 단로에서 맑은 단향이 퍼지며 영단 ${gained}알이 완성되었다.`
  });

  return { ok: true, success: true, gained, log };
}

export function consumeElixir(state, charId) {
  const sect = getPlayerSect(state);
  const char = state.characters?.[charId];
  if (!sect || !char || char.sectId !== sect.id || char.status === "dead") {
    return { ok: false, reason: "영약을 복용할 생존 제자를 찾을 수 없습니다." };
  }
  if ((sect.resources.elixirs || 0) < 1) {
    return { ok: false, reason: "보유한 천지영약이 없습니다. (기연·비경 쟁탈전에서만 획득 가능)" };
  }

  sect.resources.elixirs -= 1;
  char.realm.bottleneck = false;
  char.realm.bottleneckTurns = 0;
  char.realm.exp = Number(clamp((char.realm.exp || 0) + 32, 0, 100).toFixed(2));
  char.stats.physique = Math.min(100, char.stats.physique + 2);
  char.stats.insight = Math.min(100, char.stats.insight + 2);
  char.stats.mind = Math.min(100, char.stats.mind + 2);
  char.stats.maxHp += 15;
  char.stats.hp = char.stats.maxHp;
  if (char.status === "injured") char.status = "active";
  char.loyalty = clamp((char.loyalty ?? 70) + 12, 0, 100);

  const log = pushLog(state, {
    type: "elixir_consumed",
    importance: 2,
    refs: { sectIds: [sect.id], charIds: [char.id] },
    outcome: { expNow: char.realm.exp },
    narrative: `${getCal(state)} ${state.meta.worldYear}년 ${SEASONS[state.meta.season] || ""}, ${sect.name}의 ${fullName(char)}이(가) 천지영약을 복용해 막힌 병목을 깨고 체질과 오성을 크게 끌어올렸다.`
  });

  return { ok: true, charName: fullName(char), log };
}

export function getRelicCraftInfo(state) {
  const sect = getPlayerSect(state);
  if (!sect) return { canCraft: false, reason: "문파 정보 없음" };

  const owned = (sect.relicIds || []).filter((id) => state.relics?.[id]?.ownerSectId === sect.id);
  const silverCost = 1400;

  if ((sect.tier || 0) < 3) {
    return { canCraft: false, reason: "문파 신물 제작은 대문파(3단계) 이상부터 가능합니다.", silverCost };
  }
  if (owned.length >= 2) {
    return { canCraft: false, reason: "문파 신물은 최대 2점까지만 보유할 수 있습니다.", silverCost };
  }
  if ((sect.resources.silver || 0) < silverCost) {
    return { canCraft: false, reason: `신물 제작 비용(${silverCost}냥)이 부족합니다.`, silverCost };
  }
  return { canCraft: true, reason: null, silverCost };
}

export function craftSectRelic(state, options = {}) {
  const sect = getPlayerSect(state);
  const info = getRelicCraftInfo(state);
  if (!info.canCraft) return { ok: false, reason: info.reason };

  sect.resources.silver -= info.silverCost;
  const pool = getPool(state);
  const category = options.category || pick(["장문신병", "전승옥패", "비전보갑"]);
  const name =
    String(options.customName || "").trim() ||
    `${pick(pool.sectPrefixes)}${pick(pool.sectCores)}${category === "전승옥패" ? "령패" : "신검"}`;

  const relicId = nextId(state, "relic");
  const powerBonus = 45 + (sect.tier || 3) * 8;
  const relic = {
    id: relicId,
    name,
    category,
    originSectId: sect.id,
    ownerSectId: sect.id,
    createdYear: state.meta.worldYear,
    powerBonus,
    repBonus: 65,
    lore: `${getCal(state)} ${state.meta.worldYear}년, ${sect.name}의 위상을 상징하기 위해 주조한 전승 신물.`
  };

  if (!state.relics) state.relics = {};
  state.relics[relicId] = relic;
  sect.relicIds = sect.relicIds || [];
  sect.relicIds.push(relicId);
  sect.resources.reputation += relic.repBonus;

  const log = pushLog(state, {
    type: "relic_crafted",
    importance: 3,
    refs: { sectIds: [sect.id] },
    outcome: { relicId, name, powerBonus },
    narrative: `${getCal(state)} ${state.meta.worldYear}년 ${SEASONS[state.meta.season] || ""}, ${sect.name}이(가) 천하에 위엄을 드러낼 문파 신물 '${name}'(${category})을(를) 완성해 장문신물로 봉안했다.`
  });

  return { ok: true, relic, log };
}

// =========================================================
// 7. 문파 방침 변경 · 시설 증축
// =========================================================
export function setSectPolicy(state, policyKey) {
  const sect = getPlayerSect(state);
  if (!sect || !SECT_POLICIES[policyKey]) {
    return { ok: false, reason: "존재하지 않는 문파 방침입니다." };
  }
  sect.policy = policyKey;
  return { ok: true, policyKey, policyName: SECT_POLICIES[policyKey].name };
}

export function getFacilityUpgradeInfo(state, facilityKey) {
  const sect = getPlayerSect(state);
  const cfg = FACILITY_CONFIG[facilityKey];
  if (!sect || !cfg) return { canUpgrade: false, reason: "존재하지 않는 시설입니다." };

  const currentLevel = Number(sect.facilities?.[facilityKey]) || 0;
  if (currentLevel >= cfg.maxLevel) {
    return {
      canUpgrade: false,
      reason: `${cfg.name}은(는) 이미 최고 단계입니다.`,
      facilityKey,
      name: cfg.name,
      desc: cfg.desc,
      currentLevel,
      maxLevel: cfg.maxLevel
    };
  }

  const nextLevel = currentLevel + 1;
  const silverCost = Math.round(cfg.baseCost * Math.pow(cfg.costScale, currentLevel));
  const reqReputation = currentLevel * cfg.minRepPerLevel;

  const hasSilver = (sect.resources.silver || 0) >= silverCost;
  const hasRep = (sect.resources.reputation || 0) >= reqReputation;

  let reason = null;
  if (!hasSilver) reason = `은자가 부족합니다 (${sect.resources.silver}/${silverCost}냥).`;
  else if (!hasRep) reason = `문파 명성이 부족합니다 (${sect.resources.reputation}/${reqReputation}).`;

  return {
    canUpgrade: hasSilver && hasRep,
    reason,
    facilityKey,
    name: cfg.name,
    desc: cfg.desc,
    currentLevel,
    nextLevel,
    maxLevel: cfg.maxLevel,
    silverCost,
    reqReputation
  };
}

export function upgradeFacility(state, facilityKey) {
  const sect = getPlayerSect(state);
  const info = getFacilityUpgradeInfo(state, facilityKey);
  if (!info.canUpgrade) return { ok: false, reason: info.reason, info };

  sect.resources.silver -= info.silverCost;
  sect.facilities[facilityKey] = info.nextLevel;
  sect.resources.reputation += 6 * info.nextLevel;

  const year = state.meta.worldYear;
  const cal = getCal(state);
  const seasonText = SEASONS[state.meta.season] || "";
  const log = pushLog(state, {
    type: "facility_upgraded",
    importance: 1,
    refs: { sectIds: [sect.id] },
    outcome: { facilityKey, newLevel: info.nextLevel, silverCost: info.silverCost },
    narrative: `${cal} ${year}년 ${seasonText}, ${sect.name}이(가) 은자 ${info.silverCost}냥을 들여 ${info.name}을(를) ${info.nextLevel}단계로 증축했다.`
  });

  return { ok: true, info, log };
}

// =========================================================
// 8. 기존 무공 개량 · 신규 1세대 무공 창안 · 전수 · 유산 사부
// =========================================================
export function getEvolutionPreview(state, parentArtId, creatorId) {
  const sect = getPlayerSect(state);
  const parent = state.martialArts?.[parentArtId];
  const creator = state.characters?.[creatorId];

  if (!sect || !parent || !creator) {
    return { canEvolve: false, reason: "원본 무공 또는 개량 주체를 찾을 수 없습니다." };
  }
  if (!sect.ownedArtIds.includes(parentArtId)) {
    return { canEvolve: false, reason: "문파가 소장하지 않은 비급입니다." };
  }
  if (creator.sectId !== sect.id || creator.status !== "active") {
    return { canEvolve: false, reason: "활동 중인 본 문파 소속 인물이 아닙니다." };
  }

  const libraryLv = Number(sect.facilities?.library) || 0;
  if (libraryLv < 1) {
    return { canEvolve: false, reason: "무공 개량을 위해서는 장경각 1단계 이상이 필요합니다." };
  }

  const currentGen = parent.evolution?.generation || 1;
  const maxAllowedGen = 1 + libraryLv;
  if (currentGen >= maxAllowedGen) {
    return {
      canEvolve: false,
      reason: `장경각 ${libraryLv}단계에서는 ${maxAllowedGen}세대까지만 진화할 수 있습니다.`
    };
  }

  const mastery = Number(creator.learnedArts?.[parentArtId]?.mastery) || 0;
  const minMastery = parent.integrity === "fragmented" ? 65 : 70;
  if (mastery < minMastery) {
    return { canEvolve: false, reason: `원본 무공 숙련도가 ${minMastery} 이상이어야 합니다 (현재 ${mastery}).` };
  }

  const silverCost = 140 + currentGen * 110 + parent.rankIndex * 50;
  if ((sect.resources.silver || 0) < silverCost) {
    return { canEvolve: false, reason: `연구 비용(${silverCost}냥)이 부족합니다.` };
  }

  const eff = getEffectiveStats(state, creator);
  const genius = isCenturyGeniusChar(creator);
  const baseChance = 0.50;
  const insightBonus = (eff.insight - 50) * 0.005;
  const libraryBonus = libraryLv * 0.05;
  const masteryBonus = (mastery - minMastery) * 0.004;
  const geniusBonus = genius ? 0.15 : 0;
  const genPenalty = (currentGen - 1) * 0.08;

  const chance = Number(
    clamp(baseChance + insightBonus + libraryBonus + masteryBonus + geniusBonus - genPenalty, 0.15, 0.94).toFixed(3)
  );
  const nextRankIndex = clamp(Math.min(parent.rankIndex + 1, creator.realm.rankIndex + 1), parent.rankIndex, 7);

  return {
    canEvolve: true,
    reason: null,
    chance,
    silverCost,
    nextGeneration: currentGen + 1,
    nextRankIndex,
    nextRankName: REALM_NAMES[nextRankIndex]
  };
}

export function evolveMartialArt(state, parentArtId, creatorId, options = {}) {
  const sect = getPlayerSect(state);
  const parent = state.martialArts?.[parentArtId];
  const creator = state.characters?.[creatorId];

  const preview = getEvolutionPreview(state, parentArtId, creatorId);
  if (!preview.canEvolve) return { ok: false, reason: preview.reason, preview };

  sect.resources.silver -= preview.silverCost;

  const year = state.meta.worldYear;
  const cal = getCal(state);
  const seasonText = SEASONS[state.meta.season] || "";
  const success = Math.random() < preview.chance;

  if (!success) {
    const entry = creator.learnedArts[parentArtId];
    const cap = parent.integrity === "fragmented" ? 75 : 100;
    entry.mastery = clamp(entry.mastery + 4, 0, cap);

    const log = pushLog(state, {
      type: "art_evolve_fail",
      importance: 2,
      refs: { sectIds: [sect.id], charIds: [creator.id], artIds: [parentArtId] },
      outcome: { success: false, silverCost: preview.silverCost, chance: preview.chance },
      narrative: `${cal} ${year}년 ${seasonText}, ${fullName(creator)}이(가) '${parent.name}' 개량에 몰두했으나 새로운 경지에 이르지 못했다.`
    });

    return { ok: true, success: false, preview, newArt: null, log };
  }

  const genius = isCenturyGeniusChar(creator);
  const customKeywords = Array.isArray(options.keywords)
    ? options.keywords.map((k) => String(k).trim()).filter(Boolean).slice(0, 4)
    : [];
  const mergedKeywords = Array.from(
    new Set([...customKeywords, ...(parent.evolution?.keywords || []), parent.category])
  ).slice(0, 4);

  const preset = CATEGORY_MATCHUP_PRESET[parent.category] || { counterTags: [], weakTags: [] };
  const counterTags = Array.from(new Set([...(parent.combat?.counterTags || []), ...preset.counterTags])).slice(0, 3);
  const weakTags = Array.from(new Set([...(parent.combat?.weakTags || []), ...preset.weakTags])).slice(0, 2);

  const newArtId = nextId(state, "art");
  const fallbackName =
    customKeywords.length > 0
      ? `${customKeywords[0]}${parent.name.replace(/기초|초식/g, "")}`
      : `개량 ${parent.name} ${preview.nextGeneration}식`;

  const coefGain = genius ? 0.20 : 0.14;
  const newArt = {
    id: newArtId,
    name: options.customName?.trim() || fallbackName,
    category: parent.category,
    rankIndex: preview.nextRankIndex,
    integrity: "intact",
    originSectId: sect.id,
    creatorId: creator.id,
    createdYear: year,
    evolution: {
      parentArtId: parent.id,
      generation: preview.nextGeneration,
      keywords: mergedKeywords
    },
    combat: {
      powerCoef: Number(clamp((parent.combat?.powerCoef || 1.1) + coefGain, 1.0, 2.5).toFixed(2)),
      qiCost: (parent.combat?.qiCost || 10) + 4,
      counterTags,
      weakTags
    },
    lore: {
      summary: `${fullName(creator)}이(가) '${parent.name}'의 초식을 발전시켜 정립한 ${preview.nextRankName}급 ${parent.category}.`,
      moves: [`${mergedKeywords[0] || "개량"}초식`, "연환변초", "절정종식"]
    }
  };

  state.martialArts[newArtId] = newArt;
  sect.ownedArtIds.push(newArtId);
  creator.learnedArts[newArtId] = { mastery: genius ? 70 : 55, equipped: true };
  sect.resources.reputation += (genius ? 30 : 15) + preview.nextRankIndex * 8;

  const log = pushLog(state, {
    type: "art_evolved",
    importance: 3,
    refs: { sectIds: [sect.id], charIds: [creator.id], artIds: [parent.id, newArtId] },
    outcome: {
      success: true,
      parentArtId: parent.id,
      newArtId,
      generation: preview.nextGeneration,
      rankIndex: preview.nextRankIndex,
      silverCost: preview.silverCost
    },
    narrative: `${cal} ${year}년 ${seasonText}, ${fullName(creator)}이(가) '${parent.name}'을(를) 개량해 ${preview.nextRankName}급 절학 '${newArt.name}'을(를) 창안했다.`
  });

  return { ok: true, success: true, preview, newArt, log };
}

export function getCreationPreview(state, creatorId, options = {}) {
  const sect = getPlayerSect(state);
  const creator = state.characters?.[creatorId];

  if (!sect || !creator) {
    return { canCreate: false, reason: "창안 주체 제자 또는 문파를 찾을 수 없습니다." };
  }
  if (creator.sectId !== sect.id || creator.status !== "active") {
    return { canCreate: false, reason: "활동 중인 본 문파 소속 인물이 아닙니다." };
  }

  const libraryLv = Number(sect.facilities?.library) || 0;
  if (libraryLv < 1) {
    return { canCreate: false, reason: "신규 무공 창안에는 장경각 1단계 이상이 필요합니다." };
  }

  const rank = creator.realm?.rankIndex ?? 0;
  const genius = isCenturyGeniusChar(creator);
  if (rank < 2 && !genius) {
    return { canCreate: false, reason: "독자 무공 창안은 최소 '일류' 경지 이상부터 가능합니다." };
  }

  const silverCost = 220 + rank * 90;
  if ((sect.resources.silver || 0) < silverCost) {
    return { canCreate: false, reason: `창안 연구 비용(${silverCost}냥)이 부족합니다.` };
  }

  const eff = getEffectiveStats(state, creator);
  const baseChance = 0.44;
  const insightBonus = (eff.insight - 55) * 0.006;
  const libraryBonus = libraryLv * 0.05;
  const rankBonus = Math.max(0, rank - 2) * 0.04;
  const geniusBonus = genius ? 0.18 : 0;

  const chance = Number(
    clamp(baseChance + insightBonus + libraryBonus + rankBonus + geniusBonus, 0.18, 0.94).toFixed(3)
  );
  const targetRankIndex = clamp(rank, 1, 7);
  const category = MARTIAL_ART_CATEGORIES.includes(options.category) ? options.category : "검법";

  return {
    canCreate: true,
    reason: null,
    chance,
    silverCost,
    category,
    targetRankIndex,
    targetRankName: REALM_NAMES[targetRankIndex]
  };
}

export function createOriginalMartialArt(state, creatorId, options = {}) {
  const sect = getPlayerSect(state);
  const creator = state.characters?.[creatorId];
  const preview = getCreationPreview(state, creatorId, options);

  if (!preview.canCreate) {
    return { ok: false, reason: preview.reason, preview };
  }

  sect.resources.silver -= preview.silverCost;

  const year = state.meta.worldYear;
  const cal = getCal(state);
  const seasonText = SEASONS[state.meta.season] || "";
  const success = Math.random() < preview.chance;

  if (!success) {
    creator.realm.exp = Number(clamp((creator.realm.exp || 0) + 3, 0, 100).toFixed(2));
    const log = pushLog(state, {
      type: "art_create_fail",
      importance: 2,
      refs: { sectIds: [sect.id], charIds: [creator.id], artIds: [] },
      outcome: { success: false, silverCost: preview.silverCost, category: preview.category },
      narrative: `${cal} ${year}년 ${seasonText}, ${fullName(creator)}이(가) 새로운 ${preview.category} 창안에 몰두했으나 초식의 맥이 이어지지 않아 다음을 기약했다.`
    });
    return { ok: true, success: false, preview, newArt: null, log, rivalCreations: [] };
  }

  const genius = isCenturyGeniusChar(creator);
  const customKeywords = Array.isArray(options.keywords)
    ? options.keywords.map((k) => String(k).trim()).filter(Boolean).slice(0, 4)
    : [];
  const mergedKeywords = Array.from(new Set([...customKeywords, "창안", preview.category])).slice(0, 4);
  const preset = CATEGORY_MATCHUP_PRESET[preview.category] || { counterTags: [], weakTags: [] };

  const pool = getPool(state);
  const pre = pick(pool.sectPrefixes);
  const core = pick(pool.sectCores);
  const fallbackName =
    customKeywords.length > 0
      ? `${customKeywords[0]}${preview.category}`
      : `${pre}${core}독존${preview.category}`;

  const newArtId = nextId(state, "art");
  const powerCoef = Number(
    clamp(1.08 + preview.targetRankIndex * 0.15 + (genius ? 0.14 : 0), 1.1, 2.5).toFixed(2)
  );

  const newArt = {
    id: newArtId,
    name: options.customName?.trim() || fallbackName,
    category: preview.category,
    rankIndex: preview.targetRankIndex,
    integrity: "intact",
    originSectId: sect.id,
    creatorId: creator.id,
    createdYear: year,
    evolution: {
      parentArtId: null,
      generation: 1,
      keywords: mergedKeywords
    },
    combat: {
      powerCoef,
      qiCost: 12 + preview.targetRankIndex * 3,
      counterTags: [...preset.counterTags],
      weakTags: [...preset.weakTags]
    },
    lore: {
      summary: `${sect.name}의 ${fullName(creator)}이(가) 독자적인 무학관을 정립해 백지에서 창안한 ${preview.targetRankName}급 ${preview.category}.`,
      moves: [`${customKeywords[0] || pre}기초식`, `${customKeywords[1] || core}연환식`, "독존종식"]
    }
  };

  state.martialArts[newArtId] = newArt;
  sect.ownedArtIds.push(newArtId);
  creator.learnedArts[newArtId] = { mastery: genius ? 72 : 58, equipped: true };
  sect.resources.reputation += (genius ? 40 : 22) + preview.targetRankIndex * 10;

  const log = pushLog(state, {
    type: "art_created",
    importance: 3,
    refs: { sectIds: [sect.id], charIds: [creator.id], artIds: [newArtId] },
    outcome: {
      success: true,
      newArtId,
      category: preview.category,
      rankIndex: preview.targetRankIndex,
      silverCost: preview.silverCost
    },
    narrative: `${cal} ${year}년 ${seasonText}, ${sect.name}의 ${fullName(creator)}이(가) 천하에 없던 독자 ${preview.targetRankName}급 ${preview.category} '${newArt.name}'을(를) 창안해 장경각에 봉안했다.`
  });

  const rivalCreations = triggerRivalArtCreation(state, newArt);

  return { ok: true, success: true, preview, newArt, log, rivalCreations };
}

function triggerRivalArtCreation(state, playerArt) {
  const year = state.meta.worldYear;
  const cal = getCal(state);
  const seasonText = SEASONS[state.meta.season] || "";
  const pool = getPool(state);
  const playerSect = getPlayerSect(state);

  // 경쟁·적대 관계 문파 우선 정렬
  const rivalSects = Object.values(state.sects || {})
    .filter((s) => s.status === "active" && !s.isPlayer && (s.ownedArtIds?.length || 0) < 8)
    .sort((a, b) => {
      const aRival = (playerSect?.relations?.[a.id] || 0) <= -25 ? 1 : 0;
      const bRival = (playerSect?.relations?.[b.id] || 0) <= -25 ? 1 : 0;
      return bRival - aRival || b.historyScore - a.historyScore;
    });

  if (rivalSects.length === 0) return [];

  const targetCount = rivalSects.length >= 3 && Math.random() < 0.55 ? 2 : 1;
  const candidates = rivalSects.slice(0, Math.min(6, rivalSects.length));
  const pickedSects = [];

  while (pickedSects.length < targetCount && candidates.length > 0) {
    const idx = Math.floor(Math.random() * candidates.length);
    pickedSects.push(candidates.splice(idx, 1)[0]);
  }

  const results = [];
  const usedNames = new Set(Object.values(state.martialArts || {}).map((a) => a.name));

  for (const rSect of pickedSects) {
    const masters = Object.values(state.characters || {})
      .filter((c) => c.sectId === rSect.id && c.status === "active")
      .sort((a, b) => b.realm.rankIndex - a.realm.rankIndex || b.stats.insight - a.stats.insight);

    const creator = masters[0];
    if (!creator || (creator.realm?.rankIndex ?? 0) < 1) continue;

    const category = pick(MARTIAL_ART_CATEGORIES);
    const preset = CATEGORY_MATCHUP_PRESET[category] || { counterTags: [], weakTags: [] };
    const rankIndex = clamp(creator.realm.rankIndex, 1, 7);

    let artName = `${pick(pool.sectPrefixes)}${pick(pool.sectCores)}${category}`;
    if (usedNames.has(artName)) {
      artName = `${rSect.name.slice(0, 2)}${pick(pool.sectCores)}${category}`;
    }
    usedNames.add(artName);

    const artId = nextId(state, "art");
    const newArt = {
      id: artId,
      name: artName,
      category,
      rankIndex,
      integrity: "intact",
      originSectId: rSect.id,
      creatorId: creator.id,
      createdYear: year,
      evolution: { parentArtId: null, generation: 1, keywords: ["무학경합", category] },
      combat: {
        powerCoef: Number(clamp(1.06 + rankIndex * 0.14, 1.08, 2.4).toFixed(2)),
        qiCost: 12 + rankIndex * 3,
        counterTags: [...preset.counterTags],
        weakTags: [...preset.weakTags]
      },
      lore: {
        summary: `${rSect.name}의 ${fullName(creator)}이(가) '${playerArt.name}'의 출현에 자극받아 대항하기 위해 창안한 ${REALM_NAMES[rankIndex]}급 ${category}.`,
        moves: [`${pick(pool.sectPrefixes)}기초식`, `${pick(pool.sectCores)}파쇄식`, "응수종식"]
      }
    };

    state.martialArts[artId] = newArt;
    rSect.ownedArtIds.push(artId);
    creator.learnedArts[artId] = { mastery: 60, equipped: true };
    rSect.resources.reputation += 15 + rankIndex * 6;

    const rLog = pushLog(state, {
      type: "rival_art_created",
      importance: 2,
      refs: { sectIds: [rSect.id], charIds: [creator.id], artIds: [artId] },
      outcome: { artId, category, rankIndex, inspiredByArtId: playerArt.id },
      narrative: `${cal} ${year}년 ${seasonText}, '${playerArt.name}' 창안 소식에 자극받은 ${rSect.name}의 ${fullName(creator)} 역시 자파의 신공 '${artName}'(${REALM_NAMES[rankIndex]}급)을(를) 창안하며 무학 경합이 벌어졌다.`
    });

    results.push({ sect: rSect, creator, art: newArt, log: rLog });
  }

  return results;
}

export function teachArtToDisciple(state, charId, artId) {
  const sect = getPlayerSect(state);
  const char = state.characters?.[charId];
  const art = state.martialArts?.[artId];

  if (!sect || !char || !art || char.sectId !== sect.id) {
    return { ok: false, reason: "전수 대상 제자 또는 비급이 올바르지 않습니다." };
  }
  if (!sect.ownedArtIds.includes(artId)) {
    return { ok: false, reason: "문파 장경각에 없는 비급입니다." };
  }
  if (char.learnedArts?.[artId]) {
    return { ok: false, reason: "이미 익힌 무공입니다." };
  }

  char.learnedArts[artId] = {
    mastery: 10,
    equipped: Object.keys(char.learnedArts || {}).length < 3
  };
  char.loyalty = clamp((char.loyalty ?? 70) + 5, 0, 100);
  return { ok: true, charName: fullName(char), artName: art.name };
}

export function assignLegacyMentor(state, charId, legacyId) {
  const sect = getPlayerSect(state);
  const char = state.characters?.[charId];
  const legacy = legacyId ? state.legacies?.[legacyId] : null;

  if (!sect || !char || char.sectId !== sect.id) {
    return { ok: false, reason: "대상 제자를 찾을 수 없습니다." };
  }
  if (legacyId && (!legacy || legacy.sectId !== sect.id)) {
    return { ok: false, reason: "본 문파에 귀속된 유산이 아닙니다." };
  }

  char.mentorLegacyId = legacyId || null;
  return { ok: true, charName: fullName(char), legacyId: char.mentorLegacyId };
}

// =========================================================
// 9. 플레이어 능동 외교 (예물 · 혈맹 · 합동 수련 · 산하 의탁 · 중재)
// =========================================================
function applyRelationRipple(state, playerSect, targetSect, delta) {
  playerSect.relations[targetSect.id] = clamp((playerSect.relations[targetSect.id] || 0) + delta, -100, 100);
  targetSect.relations[playerSect.id] = clamp((targetSect.relations[playerSect.id] || 0) + delta, -100, 100);

  // 연쇄 외교 파장: 대상의 혈맹은 동조, 대상의 혈원(숙적)은 반감
  for (const [otherId, score] of Object.entries(targetSect.relations || {})) {
    if (otherId === playerSect.id) continue;
    const other = state.sects?.[otherId];
    if (!other || other.status !== "active") continue;

    if (score >= 70) {
      const ripple = Math.round(delta * 0.35);
      playerSect.relations[otherId] = clamp((playerSect.relations[otherId] || 0) + ripple, -100, 100);
      other.relations[playerSect.id] = clamp((other.relations[playerSect.id] || 0) + ripple, -100, 100);
    } else if (score <= -70) {
      const ripple = -Math.round(delta * 0.35);
      playerSect.relations[otherId] = clamp((playerSect.relations[otherId] || 0) + ripple, -100, 100);
      other.relations[playerSect.id] = clamp((other.relations[playerSect.id] || 0) + ripple, -100, 100);
    }
  }
}

export function sendDiplomaticGift(state, targetSectId, silverCost = 120) {
  const sect = getPlayerSect(state);
  const target = state.sects?.[targetSectId];
  if (!sect || !target || target.status !== "active" || target.isPlayer) {
    return { ok: false, reason: "예물을 보낼 수 있는 대상 세력이 아닙니다." };
  }
  if ((sect.resources.silver || 0) < silverCost) {
    return { ok: false, reason: `예물 준비에 은자 ${silverCost}냥이 필요합니다.` };
  }

  sect.resources.silver -= silverCost;
  target.resources.silver += Math.round(silverCost * 0.7);
  const gain = 16 + Math.floor(Math.random() * 8);
  applyRelationRipple(state, sect, target, gain);

  return {
    ok: true,
    targetName: target.name,
    gain,
    relationNow: sect.relations[target.id]
  };
}

export function proposeAlliance(state, targetSectId) {
  const sect = getPlayerSect(state);
  const target = state.sects?.[targetSectId];
  if (!sect || !target || target.status !== "active" || target.isPlayer) {
    return { ok: false, reason: "동맹을 제안할 수 있는 세력이 아닙니다." };
  }

  const rel = sect.relations[target.id] || 0;
  if (sect.pacts?.[target.id] === "alliance") {
    return { ok: false, reason: "이미 혈맹·세교 관계입니다." };
  }
  if (rel < 45) {
    return { ok: false, reason: `혈맹 체결에는 우호도 45 이상이 필요합니다 (현재 ${rel}).` };
  }

  const silverCost = 160;
  if ((sect.resources.silver || 0) < silverCost) {
    return { ok: false, reason: `맹약 예식에 은자 ${silverCost}냥이 필요합니다.` };
  }

  sect.resources.silver -= silverCost;
  sect.pacts = sect.pacts || {};
  target.pacts = target.pacts || {};
  sect.pacts[target.id] = "alliance";
  target.pacts[sect.id] = "alliance";
  applyRelationRipple(state, sect, target, Math.max(20, 75 - rel));

  const log = pushLog(state, {
    type: "alliance_formed",
    importance: 3,
    refs: { sectIds: [sect.id, target.id] },
    outcome: { pact: "alliance" },
    narrative: `${getCal(state)} ${state.meta.worldYear}년 ${SEASONS[state.meta.season] || ""}, ${sect.name}과(와) ${target.name}이(가) 세교의 맹약을 맺고 환란을 함께하기로 약조했다.`
  });

  return { ok: true, targetName: target.name, log };
}

export function requestJointTraining(state, targetSectId) {
  const sect = getPlayerSect(state);
  const target = state.sects?.[targetSectId];
  if (!sect || !target || target.status !== "active" || target.isPlayer) {
    return { ok: false, reason: "합동 수련을 요청할 세력이 아닙니다." };
  }
  if ((sect.relations[target.id] || 0) < 30) {
    return { ok: false, reason: "합동 수련은 우호도 30 이상인 세력에만 요청할 수 있습니다." };
  }
  if (sect.lastJointTrainingYear === state.meta.worldYear) {
    return { ok: false, reason: "합동 수련은 1년에 한 번만 진행할 수 있습니다." };
  }

  const silverCost = 70;
  if ((sect.resources.silver || 0) < silverCost) {
    return { ok: false, reason: `교류 비용(${silverCost}냥)이 부족합니다.` };
  }

  sect.resources.silver -= silverCost;
  sect.lastJointTrainingYear = state.meta.worldYear;
  applyRelationRipple(state, sect, target, 8);

  const affected = Object.values(state.characters || {}).filter(
    (c) => (c.sectId === sect.id || c.sectId === target.id) && c.status === "active"
  );
  for (const c of affected) {
    c.realm.exp = Number(clamp((c.realm.exp || 0) + 2.8, 0, 100).toFixed(2));
    for (const info of Object.values(c.learnedArts || {})) {
      if (info.equipped && info.mastery < 100) info.mastery = clamp(info.mastery + 3, 0, 100);
    }
  }

  const log = pushLog(state, {
    type: "joint_training",
    importance: 2,
    refs: { sectIds: [sect.id, target.id] },
    outcome: { participants: affected.length },
    narrative: `${getCal(state)} ${state.meta.worldYear}년 ${SEASONS[state.meta.season] || ""}, ${sect.name}과(와) ${target.name}의 제자들이 합동 수련을 열어 서로의 무학을 교류했다.`
  });

  return { ok: true, targetName: target.name, log };
}

export function requestVassalage(state, suzerainSectId) {
  const sect = getPlayerSect(state);
  const suzerain = state.sects?.[suzerainSectId];
  if (!sect || !suzerain || suzerain.status !== "active" || suzerain.isPlayer) {
    return { ok: false, reason: "산하 의탁할 수 있는 세력이 아닙니다." };
  }
  if (sect.suzerainId) {
    return { ok: false, reason: "이미 다른 종주 세력의 산하에 의탁 중입니다." };
  }
  if ((suzerain.tier || 0) < (sect.tier || 0) + 2) {
    return { ok: false, reason: "본 문파보다 위상이 2단계 이상 높은 대세력에만 산하 의탁할 수 있습니다." };
  }
  if ((sect.relations[suzerain.id] || 0) < 0) {
    return { ok: false, reason: "우호도가 0 이상이어야 산하 의탁을 받아들입니다." };
  }

  sect.suzerainId = suzerain.id;
  suzerain.vassalIds = suzerain.vassalIds || [];
  if (!suzerain.vassalIds.includes(sect.id)) suzerain.vassalIds.push(sect.id);
  applyRelationRipple(state, sect, suzerain, 22);

  const log = pushLog(state, {
    type: "vassal_pledged",
    importance: 3,
    refs: { sectIds: [sect.id, suzerain.id] },
    outcome: { suzerainId: suzerain.id },
    narrative: `${getCal(state)} ${state.meta.worldYear}년 ${SEASONS[state.meta.season] || ""}, ${sect.name}이(가) ${suzerain.name}의 산하에 의탁해 공납을 바치고 보호를 약조받았다.`
  });

  return { ok: true, suzerainName: suzerain.name, log };
}

export function declareIndependence(state) {
  const sect = getPlayerSect(state);
  if (!sect || !sect.suzerainId) {
    return { ok: false, reason: "현재 의탁 중인 종주 문파가 없습니다." };
  }

  const suzerain = state.sects?.[sect.suzerainId];
  sect.suzerainId = null;
  if (suzerain) {
    suzerain.vassalIds = (suzerain.vassalIds || []).filter((id) => id !== sect.id);
    applyRelationRipple(state, sect, suzerain, -48);
  }

  const log = pushLog(state, {
    type: "vassal_independent",
    importance: 3,
    refs: { sectIds: [sect.id, suzerain?.id].filter(Boolean) },
    outcome: { formerSuzerainId: suzerain?.id || null },
    narrative: `${getCal(state)} ${state.meta.worldYear}년 ${SEASONS[state.meta.season] || ""}, ${sect.name}이(가) ${suzerain ? suzerain.name + "의 산하에서 벗어나" : "종속을 끊고"} 독자적인 독립을 선포했다.`
  });

  return { ok: true, formerName: suzerain?.name || "구 종주", log };
}

export function resolveDiplomacyRequest(state, choice) {
  const req = state.world.pendingDiplomacy;
  const playerSect = getPlayerSect(state);
  if (!req || !playerSect) return { ok: false, reason: "현재 대기 중인 외교 요청이 없습니다." };

  const sectA = state.sects?.[req.sectAId];
  const sectB = state.sects?.[req.sectBId];
  state.world.pendingDiplomacy = null;

  if (!sectA || !sectB || sectA.status !== "active" || sectB.status !== "active") {
    return { ok: false, reason: "분쟁 당사자 세력이 더 이상 존재하지 않습니다." };
  }

  const year = state.meta.worldYear;
  const cal = getCal(state);
  const seasonText = SEASONS[state.meta.season] || "";

  if (choice === "mediate") {
    const chance = clamp(0.42 + (playerSect.tier || 0) * 0.12 + (playerSect.resources.reputation || 0) * 0.0005, 0.35, 0.90);
    const ok = Math.random() < chance;
    if (ok) {
      sectA.relations[sectB.id] = clamp((sectA.relations[sectB.id] || -70) + 38, -100, 100);
      sectB.relations[sectA.id] = clamp((sectB.relations[sectA.id] || -70) + 38, -100, 100);
      applyRelationRipple(state, playerSect, sectA, 15);
      applyRelationRipple(state, playerSect, sectB, 15);
      playerSect.resources.reputation += 40;
      const log = pushLog(state, {
        type: "diplomacy_mediated",
        importance: 3,
        refs: { sectIds: [playerSect.id, sectA.id, sectB.id] },
        outcome: { success: true },
        narrative: `${cal} ${year}년 ${seasonText}, ${playerSect.name}의 중재로 일촉즉발이던 ${sectA.name}과(와) ${sectB.name}의 전면 혈전이 극적으로 무마되었다.`
      });
      return { ok: true, log };
    }
    const warRes = simulateSectWar(state, sectA.id, sectB.id);
    return { ok: true, log: warRes.log, warResult: warRes, reason: "중재가 결렬되어 결국 전쟁이 발발했습니다." };
  }

  if (choice === "sideA" || choice === "sideB") {
    const ally = choice === "sideA" ? sectA : sectB;
    const enemy = choice === "sideA" ? sectB : sectA;
    applyRelationRipple(state, playerSect, ally, 28);
    applyRelationRipple(state, playerSect, enemy, -40);
    const warRes = simulateSectWar(state, sectA.id, sectB.id, {
      attackerAllySectId: choice === "sideA" ? playerSect.id : null,
      defenderAllySectId: choice === "sideB" ? playerSect.id : null
    });
    if (warRes.ok && warRes.winnerSectId === ally.id) {
      playerSect.resources.silver += 180;
      playerSect.resources.reputation += 35;
    }
    return { ok: true, log: warRes.log, warResult: warRes };
  }

  // ignore: 방관
  const warRes = simulateSectWar(state, sectA.id, sectB.id);
  return { ok: true, log: warRes.log, warResult: warRes };
}

// =========================================================
// 10. 턴 종료 시 플레이어 문파 일괄 정산
//     (초막 저수입 · 겨울 월동비 · 유람/폐관 처리 · 충성도/배신 · 의뢰 갱신)
// =========================================================
export function processPlayerSectTurn(state, discipleFocusMap = {}) {
  const sect = getPlayerSect(state);
  if (!sect || sect.status !== "active") return null;

  const year = state.meta.worldYear;
  const cal = getCal(state);
  const seasonText = SEASONS[state.meta.season] || "";
  const isWinter = state.meta.season === 4;
  const policy = sect.policy || "balanced";

  const members = Object.values(state.characters || {}).filter(
    (c) => c.sectId === sect.id && c.status !== "dead"
  );

  // 1) 유람 · 폐관수련 턴 진행 및 완료 정산
  for (const m of members) {
    if (!m.activity || (m.status !== "roaming" && m.status !== "secluded")) continue;
    m.activity.turnsLeft -= 1;

    if (m.status === "secluded") {
      m.realm.exp = Number(clamp((m.realm.exp || 0) + 2.2, 0, 100).toFixed(2));
    }

    if (m.activity.turnsLeft <= 0) {
      const total = m.activity.totalTurns || 4;
      const type = m.activity.type;
      m.status = "active";
      m.activity = null;

      if (type === "seclusion") {
        const bonus = Number(clamp(0.06 + total * 0.015, 0.08, 0.18).toFixed(3));
        m.realm.seclusionBonus = Math.max(m.realm.seclusionBonus || 0, bonus);
        m.realm.bottleneckTurns = Math.max(0, (m.realm.bottleneckTurns || 0) - Math.ceil(total / 2));
        if (m.realm.bottleneckTurns === 0) m.realm.bottleneck = false;

        pushLog(state, {
          type: "seclusion_complete",
          importance: 2,
          refs: { sectIds: [sect.id], charIds: [m.id] },
          outcome: { seclusionBonus: bonus },
          narrative: `${cal} ${year}년 ${seasonText}, ${fullName(m)}이(가) ${total}분기 동안의 폐관수련을 마치고 출관해 다음 돌파 확률(+${Math.round(bonus * 100)}%)을 크게 끌어올렸다.`
        });
      } else if (type === "roaming") {
        resolveRoamingReturn(state, sect, m, total);
      }
    }
  }

  // 2) 현실적 수입 및 유지비 정산 (초막은 의뢰 없이 적자 구조)
  const trainingLv = Number(sect.facilities?.trainingGround) || 0;
  const libraryLv = Number(sect.facilities?.library) || 0;
  const apothecaryLv = Number(sect.facilities?.apothecary) || 0;
  const escortLv = Number(sect.facilities?.escortAgency) || 0;

  let baseIncome =
    20 + sect.tier * 40 + escortLv * 55 + Math.floor((sect.resources.reputation || 0) * 0.12);
  if (policy === "mercantile") baseIncome = Math.round(baseIncome * 1.30);

  // 산하 문파 공납 수입
  let vassalTributeIn = 0;
  for (const vid of sect.vassalIds || []) {
    const vSect = state.sects?.[vid];
    if (vSect && vSect.status === "active") {
      vassalTributeIn += 25 + (vSect.tier || 0) * 18;
    }
  }
  baseIncome += vassalTributeIn;

  // 종주 문파 상납 지출
  let suzerainTributeOut = 0;
  if (sect.suzerainId && state.sects?.[sect.suzerainId]?.status === "active") {
    suzerainTributeOut = Math.max(15, Math.round(baseIncome * 0.15));
    state.sects[sect.suzerainId].resources.silver += suzerainTributeOut;
  }

  // 제자 유지비: 객경(22냥) > 정통 입문생(11냥) > 은거 태상장로(7냥)
  let memberUpkeep = 0;
  for (const m of members) {
    if (m.status === "retired") memberUpkeep += 7;
    else if (m.recruitType === "guest") memberUpkeep += 22;
    else memberUpkeep += 11;
  }
  const facilityUpkeep = (trainingLv + libraryLv + apothecaryLv + escortLv) * 9;
  let upkeep = memberUpkeep + facilityUpkeep + suzerainTributeOut;
  if (isWinter) upkeep = Math.round(upkeep * 1.28);
  if (policy === "secluded") upkeep = Math.round(upkeep * 0.80);

  const netSilver = baseIncome - upkeep;
  const wentDeficit = (sect.resources.silver || 0) + netSilver < 0;
  sect.resources.silver = Math.max(0, (sect.resources.silver || 0) + netSilver);

  // 실리 경영 방침 대가: 정파 세력 우호도 소폭 감소
  if (policy === "mercantile" && state.meta.season === 1) {
    for (const other of Object.values(state.sects || {})) {
      if (!other.isPlayer && other.status === "active" && other.alignment === "정파") {
        sect.relations[other.id] = clamp((sect.relations[other.id] || 0) - 3, -100, 100);
        other.relations[sect.id] = clamp((other.relations[sect.id] || 0) - 3, -100, 100);
      }
    }
  }

  // 약방은 영약/영단 자동 생산 불가 (Lv.2+에서 소량의 약재만 채집 보조)
  let herbsGained = 0;
  if (apothecaryLv >= 2 && Math.random() < apothecaryLv * 0.16) {
    herbsGained = 1;
    sect.resources.herbs = (sect.resources.herbs || 0) + 1;
  }

  // 3) 활동 제자 수련 및 회복
  const trainingResults = [];
  for (const m of members) {
    if (m.status !== "active") continue;
    const focus = discipleFocusMap[m.id] || "balanced";
    const res = trainDisciple(state, m.id, { focus });
    if (res.ok) trainingResults.push(res);
  }
  const recoveryResults = processRecovery(state, sect.id);

  // 4) 충성도 변동 및 이탈·비급 유출·강제 분파 판정
  processLoyaltyAndBetrayal(state, sect, members, wentDeficit);

  // 5) 다음 분기 의뢰 목록 갱신
  refreshCommissions(state);

  return {
    economy: { baseIncome, upkeep, netSilver, herbsGained, wentDeficit, isWinter },
    trainingResults,
    recoveryResults
  };
}

function resolveRoamingReturn(state, sect, char, totalTurns) {
  const year = state.meta.worldYear;
  const cal = getCal(state);
  const seasonText = SEASONS[state.meta.season] || "";
  const name = fullName(char);

  char.realm.exp = Number(clamp((char.realm.exp || 0) + totalTurns * 2.4, 0, 100).toFixed(2));
  char.feats = char.feats || { duelsWon: 0, commissionsDone: 0 };
  char.feats.duelsWon += 1;

  const roll = Math.random();
  let outcomeText = "강호의 여러 고수들과 검을 섞으며 견문을 넓히고 귀환했다.";
  let imp = 2;
  const artIds = [];

  if (roll < 0.14) {
    // 기연 1: 천지영약 획득
    sect.resources.elixirs = (sect.resources.elixirs || 0) + 1;
    outcomeText = "깊은 협곡의 비경에서 천지영약 1주를 얻는 기연을 누리고 귀환했다.";
    imp = 3;
  } else if (roll < 0.24) {
    // 기연 2: 실전된 비급 재발견
    const lostArts = Object.values(state.martialArts || {}).filter(
      (a) => a.integrity === "lost" && !sect.ownedArtIds.includes(a.id)
    );
    if (lostArts.length > 0) {
      const art = pick(lostArts);
      art.integrity = Math.random() < 0.4 ? "intact" : "fragmented";
      sect.ownedArtIds.push(art.id);
      char.learnedArts[art.id] = { mastery: 20, equipped: false };
      artIds.push(art.id);
      outcomeText = `오래된 폐허에서 실전되었던 비급 '${art.name}'(${art.integrity === "intact" ? "완본" : "잔결"})을(를) 찾아내 문파에 바쳤다.`;
      imp = 3;
    } else {
      sect.resources.reputation += 28;
      if (!char.title && char.realm.rankIndex >= 2) {
        char.title = `${pick(["청풍", "적월", "유운", "비영", "고검"])}객`;
        outcomeText = `강호 각지에서 이름을 떨쳐 '${char.title}'이라는 별호를 얻고 금의환향했다.`;
      }
    }
  } else if (roll < 0.42) {
    // 별호 획득 및 명성 상승
    sect.resources.reputation += 20;
    if (!char.title && char.realm.rankIndex >= 2) {
      char.title = `${pick(["창해", "벽혈", "낙성", "은하", "빙심"])}무인`;
      outcomeText = `강호 비무에서 연승해 '${char.title}'의 별호를 얻고 문파의 이름을 드높였다.`;
    }
  } else if (roll > 0.85) {
    // 유람 중 부상 귀환
    char.stats.hp = Math.max(15, Math.round(char.stats.maxHp * 0.35));
    char.status = "injured";
    outcomeText = "정체불명의 강적과 혈투를 벌여 큰 부상을 입었으나 값진 실전 경험을 안고 귀환했다.";
  }

  pushLog(state, {
    type: imp === 3 ? "serendipity_found" : "roaming_return",
    importance: imp,
    refs: { sectIds: [sect.id], charIds: [char.id], artIds },
    outcome: { totalTurns },
    narrative: `${cal} ${year}년 ${seasonText}, 강호 유람을 떠났던 ${sect.name}의 ${name}이(가) ${outcomeText}`
  });
}

function processLoyaltyAndBetrayal(state, sect, members, wentDeficit) {
  const year = state.meta.worldYear;
  const cal = getCal(state);
  const seasonText = SEASONS[state.meta.season] || "";

  for (const m of members) {
    if (m.id === sect.leaderId || m.status === "retired" || m.status === "dead") continue;

    if (wentDeficit) {
      m.loyalty = clamp((m.loyalty ?? 60) - (m.recruitType === "guest" ? 9 : 4), 0, 100);
    }
    if (m.status === "injured") {
      m.loyalty = clamp((m.loyalty ?? 60) - 3, 0, 100);
    }
    if (!wentDeficit && m.recruitType !== "guest" && sect.policy !== "strict") {
      m.loyalty = clamp((m.loyalty ?? 70) + 1, 0, 100);
    }

    // 충성도 30 미만 시 이탈 · 비급 유출 · 배신 분파
    if ((m.loyalty ?? 70) < 30 && Math.random() < 0.24) {
      const name = fullName(m);
      const stolenArtId =
        sect.ownedArtIds.length > 1 && Math.random() < 0.45
          ? sect.ownedArtIds[sect.ownedArtIds.length - 1]
          : null;

      if (m.ambition >= 75 && m.realm.rankIndex >= 2 && Object.keys(state.sects).length < 26) {
        // 배신 후 분파 독립
        const branchId = nextId(state, "sect");
        const branchName = `${m.familyName}파 신문`;
        const carriedArts = stolenArtId ? [stolenArtId] : sect.ownedArtIds.slice(0, 1);

        state.sects[branchId] = {
          id: branchId,
          name: branchName,
          orgType: "문파",
          alignment: sect.alignment === "정파" ? "사파" : sect.alignment,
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
          lineage: { founderId: m.id, parentSectId: sect.id, surname: null, generationCount: 1 },
          milestones: { peakRankAchieved: m.realm.rankIndex, peakAchievedYear: year, majorFeats: 0, geniusFastTrackUntil: 0, lowActivityYears: 0 },
          historyScore: 50,
          leaderId: m.id,
          aiProfile: "세력확장형",
          resources: { silver: 180, pills: 0, elixirs: 0, herbs: 1, reputation: 35 },
          facilities: { trainingGround: 1, library: 1, apothecary: 0, escortAgency: 0 },
          ownedArtIds: carriedArts,
          relations: { [sect.id]: -80 }
        };
        sect.relations[branchId] = -80;
        m.sectId = branchId;
        m.role = "장문인";
        m.loyalty = 100;

        pushLog(state, {
          type: "disciple_betrayal",
          importance: 3,
          refs: { sectIds: [sect.id, branchId], charIds: [m.id], artIds: carriedArts },
          outcome: { betrayed: true, branchSectId: branchId },
          narrative: `${cal} ${year}년 ${seasonText}, 대우에 불만을 품은 ${sect.name}의 ${name}이(가) 비급을 빼돌려 배신하고 '${branchName}'을(를) 세워 적대 세력이 되었다.`
        });
      } else {
        // 무단 이탈 (비급 유출 가능)
        m.sectId = null;
        m.role = "무소속";
        m.masterId = null;
        if (stolenArtId && state.martialArts?.[stolenArtId]) {
          m.learnedArts[stolenArtId] = { mastery: 30, equipped: true };
        }

        pushLog(state, {
          type: "disciple_deserted",
          importance: stolenArtId ? 3 : 2,
          refs: { sectIds: [sect.id], charIds: [m.id], artIds: stolenArtId ? [stolenArtId] : [] },
          outcome: { stolenArtId },
          narrative: stolenArtId
            ? `${cal} ${year}년 ${seasonText}, 충성심이 바닥난 ${name}이(가) 장경각의 '${state.martialArts[stolenArtId].name}' 필사본을 훔쳐 ${sect.name}을(를) 무단 이탈했다.`
            : `${cal} ${year}년 ${seasonText}, 불만이 쌓인 ${name}이(가) 끝내 ${sect.name}을(를) 떠나 재야로 자취를 감췄다.`
        });
      }
      break;
    }
  }
}
