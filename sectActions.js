// sectActions.js
import { getEffectiveStats, REALM_NAMES } from "./combat.js";
import { ensureSectMilestones, isCenturyGenius } from "./worldSim.js";

export const FACILITY_CONFIG = {
  trainingGround: {
    name: "연무장",
    maxLevel: 5,
    baseCost: 180,
    costScale: 1.7,
    minRepPerLevel: 25,
    desc: "제자 수련 경험치, 무공 숙련도, 경지 돌파 확률 증가"
  },
  library: {
    name: "장경각",
    maxLevel: 5,
    baseCost: 220,
    costScale: 1.75,
    minRepPerLevel: 35,
    desc: "무공 개량(진화) 성공률 및 최대 진화 세대 상한 확장"
  },
  apothecary: {
    name: "약방",
    maxLevel: 5,
    baseCost: 200,
    costScale: 1.65,
    minRepPerLevel: 20,
    desc: "턴당 부상 회복량 증가 및 계절별 영약 자동 제조"
  },
  escortAgency: {
    name: "표국",
    maxLevel: 5,
    baseCost: 250,
    costScale: 1.8,
    minRepPerLevel: 40,
    desc: "턴당 문파 은자 수입 증가 및 재야 인재 초빙 확률 보정"
  }
};

// 무공 계열별 기본 상성 태그 (combat.js 상성 계산에 반영)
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

const SEASONS = ["", "봄", "여름", "가을", "겨울"];

function clamp(val, min, max) {
  return Math.max(min, Math.min(max, val));
}

function fullName(char) {
  if (!char) return "미상";
  return `${char.familyName || ""}${char.givenName || ""}`;
}

function nextId(state, prefix) {
  state.meta.seq = (state.meta.seq || 1) + 1;
  return `${prefix}_${String(state.meta.seq).padStart(4, "0")}`;
}

function getPlayerSect(state) {
  const id = state.meta?.playerSectId;
  return id ? state.sects?.[id] || null : null;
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

// =========================================================
// 1. 제자 수련 (개별 수련 및 턴 일괄 수련, 천재 가속 포함)
// =========================================================
export function trainDisciple(state, charId, options = {}) {
  const char = state.characters?.[charId];
  const sect = char?.sectId ? state.sects?.[char.sectId] : null;
  if (!char || !sect) {
    return { ok: false, reason: "수련 대상 제자 또는 문파를 찾을 수 없습니다." };
  }
  if (char.status !== "active") {
    return { ok: false, reason: `${fullName(char)}은(는) 현재 수련 가능한 상태가 아닙니다(${char.status}).` };
  }

  // focus: "balanced" | "realm" | "art"
  const focus = options.focus || "balanced";
  const eff = getEffectiveStats(state, char);
  const trainingLv = Number(sect.facilities?.trainingGround) || 0;
  const genius = isCenturyGenius(char);

  const realmWeight = focus === "realm" ? 1.35 : focus === "art" ? 0.65 : 1.0;
  const artWeight = focus === "art" ? 1.4 : focus === "realm" ? 0.6 : 1.0;

  const baseExp = (eff.insight * 0.14 + eff.mind * 0.05) * (1 + trainingLv * 0.15);
  const rankDamp = 1 / (1 + (char.realm.rankIndex || 0) * (genius ? 0.10 : 0.18));
  const geniusMult = genius ? 2.4 : 1.0;
  const expGain = Math.max(
    2,
    Math.round(baseExp * rankDamp * realmWeight * geniusMult * (0.9 + Math.random() * 0.2))
  );

  const prevExp = Number(char.realm.exp) || 0;
  char.realm.exp = clamp(prevExp + expGain, 0, 100);

  const artGains = [];
  const targetArtIds = options.artId
    ? [options.artId]
    : Object.entries(char.learnedArts || {})
        .filter(([, info]) => info?.equipped)
        .map(([id]) => id);

  for (const artId of targetArtIds) {
    const entry = char.learnedArts?.[artId];
    const art = state.martialArts?.[artId];
    if (!entry || !art || entry.mastery >= 100) continue;

    let legacyMult = 1;
    if (eff.legacy?.bonus?.specialtyCategory === art.category) {
      legacyMult = 1.25;
    }
    const diffPenalty = Math.max(0.4, 1 - Math.max(0, art.rankIndex - char.realm.rankIndex) * 0.2);
    const masteryGain = Math.max(
      1,
      Math.round((eff.insight * 0.1 + trainingLv * 1.5) * artWeight * legacyMult * diffPenalty * (genius ? 1.8 : 1.0))
    );

    const before = entry.mastery;
    entry.mastery = clamp(before + masteryGain, 0, 100);
    artGains.push({ artId, artName: art.name, gain: entry.mastery - before, mastery: entry.mastery });
  }

  return {
    ok: true,
    charId: char.id,
    charName: fullName(char),
    expGain: char.realm.exp - prevExp,
    expNow: char.realm.exp,
    readyForBreakthrough: char.realm.exp >= 100 && char.realm.rankIndex < REALM_NAMES.length - 1,
    artGains
  };
}

// =========================================================
// 2. 부상 회복 (턴 자동 회복 + 긴급 치료)
// =========================================================
export function processRecovery(state, sectId) {
  const sect = state.sects?.[sectId];
  if (!sect) return [];

  const apothecaryLv = Number(sect.facilities?.apothecary) || 0;
  const members = Object.values(state.characters || {}).filter(
    (c) => c.sectId === sectId && (c.status === "active" || c.status === "injured")
  );

  const recovered = [];
  for (const char of members) {
    if (char.stats.hp >= char.stats.maxHp && char.status === "active") continue;

    const rate = char.status === "injured" ? 0.18 + apothecaryLv * 0.06 : 0.12 + apothecaryLv * 0.04;
    const heal = Math.max(8, Math.round(char.stats.maxHp * rate));
    const beforeHp = char.stats.hp;
    char.stats.hp = clamp(beforeHp + heal, 0, char.stats.maxHp);

    let statusRestored = false;
    if (char.status === "injured" && char.stats.hp >= Math.floor(char.stats.maxHp * 0.7)) {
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

  const useElixir = Boolean(options.useElixir);
  const silverCost = useElixir ? 30 : 60;

  if ((sect.resources.silver || 0) < silverCost) {
    return { ok: false, reason: `치료에 필요한 은자(${silverCost}냥)가 부족합니다.` };
  }
  if (useElixir && (sect.resources.elixirs || 0) < 1) {
    return { ok: false, reason: "문파에 보유한 영약이 부족합니다." };
  }

  sect.resources.silver -= silverCost;
  if (useElixir) sect.resources.elixirs -= 1;

  const apothecaryLv = Number(sect.facilities?.apothecary) || 0;
  const healRatio = useElixir ? 0.65 + apothecaryLv * 0.05 : 0.35 + apothecaryLv * 0.05;
  const beforeHp = char.stats.hp;
  char.stats.hp = clamp(beforeHp + Math.round(char.stats.maxHp * healRatio), 0, char.stats.maxHp);

  const statusRestored = char.status === "injured" && char.stats.hp >= Math.floor(char.stats.maxHp * 0.7);
  if (statusRestored) char.status = "active";

  return {
    ok: true,
    charName: fullName(char),
    healed: char.stats.hp - beforeHp,
    hpNow: char.stats.hp,
    statusRestored,
    silverCost,
    elixirUsed: useElixir ? 1 : 0
  };
}

// =========================================================
// 3. 재야 인재 영입 (후보 조회 · 확률 미리보기 · 영입 실행)
// =========================================================
export function getRecruitCandidates(state) {
  return Object.values(state.characters || {})
    .filter((c) => c.status === "active" && c.sectId === null)
    .sort(
      (a, b) =>
        Number(isCenturyGenius(b)) - Number(isCenturyGenius(a)) ||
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
  const genius = isCenturyGenius(target);

  const base = 0.32;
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
    recommendedOffer: (genius ? 240 : 80) + target.realm.rankIndex * 70,
    breakdown: {
      base: Math.round(base * 100),
      repAndTier: Math.round((repBonus + tierBonus) * 100),
      offerBonus: Math.round(offerBonus * 100),
      escortBonus: Math.round(escortBonus * 100),
      clanBonus: Math.round(clanBonus * 100),
      resistance: -Math.round((ambitionPenalty + rankPenalty + geniusPenalty) * 100)
    }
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
  const seasonText = SEASONS[state.meta.season] || "";
  const name = fullName(target);
  const genius = isCenturyGenius(target);
  const acquiredArtIds = [];

  if (success) {
    target.sectId = sect.id;
    target.timeline.joinYear = year;
    target.role = genius ? "진전제자" : target.realm.rankIndex >= 2 ? "장로" : "내문제자";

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
      const ms = ensureSectMilestones(sect);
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
      ? ` 독자 비급 ${acquiredArtIds.length}종도 함께 문파에 전해졌다.`
      : "";
  const geniusNote =
    genius && success ? " 천재의 입문 소식에 중원이 들썩이며 문파의 쾌속 도약이 시작되었다." : "";

  const log = pushLog(state, {
    type: success ? "recruit_success" : "recruit_fail",
    importance: success && (target.realm.rankIndex >= 2 || genius) ? 3 : 2,
    refs: { sectIds: [sect.id], charIds: [target.id], artIds: acquiredArtIds },
    outcome: { success, isGenius: genius, chance: preview.chance, spentSilver, acquiredArtIds },
    narrative: success
      ? `강호력 ${year}년 ${seasonText}, 재야의 ${genius ? "불세출의 천재 " : ""}${REALM_NAMES[target.realm.rankIndex]} 무인 ${name}이(가) ${sect.name}의 ${target.role}(으)로 합류했다.${artNote}${geniusNote}`
      : `강호력 ${year}년 ${seasonText}, ${sect.name}이(가) 재야의 ${genius ? "천재 " : ""}무인 ${name}에게 출사를 청했으나 뜻을 이루지 못했다.`
  });

  return { ok: true, success, isGenius: genius, spentSilver, acquiredArtIds, preview, log };
}

// =========================================================
// 4. 시설 증축
// =========================================================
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
  const seasonText = SEASONS[state.meta.season] || "";
  const log = pushLog(state, {
    type: "facility_upgraded",
    importance: 1,
    refs: { sectIds: [sect.id] },
    outcome: { facilityKey, newLevel: info.nextLevel, silverCost: info.silverCost },
    narrative: `강호력 ${year}년 ${seasonText}, ${sect.name}이(가) 은자 ${info.silverCost}냥을 들여 ${info.name}을(를) ${info.nextLevel}단계로 증축했다.`
  });

  return { ok: true, info, log };
}

// =========================================================
// 5. 기존 무공 개량 · 진화 (원본 보존 + 계보 생성)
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
  if (mastery < 70) {
    return { canEvolve: false, reason: `원본 무공 숙련도가 70 이상이어야 합니다 (현재 ${mastery}).` };
  }

  const silverCost = 140 + currentGen * 110 + parent.rankIndex * 50;
  if ((sect.resources.silver || 0) < silverCost) {
    return { canEvolve: false, reason: `연구 비용(${silverCost}냥)이 부족합니다.` };
  }

  const eff = getEffectiveStats(state, creator);
  const genius = isCenturyGenius(creator);
  const baseChance = 0.52;
  const insightBonus = (eff.insight - 50) * 0.005;
  const libraryBonus = libraryLv * 0.05;
  const masteryBonus = (mastery - 70) * 0.004;
  const geniusBonus = genius ? 0.15 : 0;
  const genPenalty = (currentGen - 1) * 0.08;

  const chance = Number(
    clamp(baseChance + insightBonus + libraryBonus + masteryBonus + geniusBonus - genPenalty, 0.15, 0.95).toFixed(3)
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
  const seasonText = SEASONS[state.meta.season] || "";
  const success = Math.random() < preview.chance;

  if (!success) {
    const entry = creator.learnedArts[parentArtId];
    entry.mastery = clamp(entry.mastery + 4, 0, 100);

    const log = pushLog(state, {
      type: "art_evolve_fail",
      importance: 2,
      refs: { sectIds: [sect.id], charIds: [creator.id], artIds: [parentArtId] },
      outcome: { success: false, silverCost: preview.silverCost, chance: preview.chance },
      narrative: `강호력 ${year}년 ${seasonText}, ${fullName(creator)}이(가) '${parent.name}' 개량에 몰두했으나 새로운 경지에 이르지 못했다.`
    });

    return { ok: true, success: false, preview, newArt: null, log };
  }

  const genius = isCenturyGenius(creator);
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
    narrative: `강호력 ${year}년 ${seasonText}, ${fullName(creator)}이(가) '${parent.name}'을(를) 개량해 ${preview.nextRankName}급 절학 '${newArt.name}'을(를) 창안했다.`
  });

  return { ok: true, success: true, preview, newArt, log };
}

// =========================================================
// 6. 무공 전수 · 유산 사부 배정
// =========================================================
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
// 7. 턴 종료 시 플레이어 문파 일괄 정산 (수입 · 수련 · 회복)
// =========================================================
export function processPlayerSectTurn(state, discipleFocusMap = {}) {
  const sect = getPlayerSect(state);
  if (!sect || sect.status !== "active") return null;

  const members = Object.values(state.characters || {}).filter(
    (c) => c.sectId === sect.id && (c.status === "active" || c.status === "injured")
  );

  const trainingLv = Number(sect.facilities?.trainingGround) || 0;
  const libraryLv = Number(sect.facilities?.library) || 0;
  const apothecaryLv = Number(sect.facilities?.apothecary) || 0;
  const escortLv = Number(sect.facilities?.escortAgency) || 0;

  // 1) 시설 수입 및 유지비 정산
  const baseIncome =
    70 + sect.tier * 35 + escortLv * 55 + Math.floor((sect.resources.reputation || 0) * 0.15);
  const upkeep = members.length * 14 + (trainingLv + libraryLv + apothecaryLv + escortLv) * 8;
  const netSilver = baseIncome - upkeep;
  sect.resources.silver = Math.max(0, (sect.resources.silver || 0) + netSilver);

  let elixirsGained = 0;
  if (apothecaryLv >= 3) {
    elixirsGained = 1 + (Math.random() < (apothecaryLv - 2) * 0.25 ? 1 : 0);
  } else if (apothecaryLv > 0 && Math.random() < apothecaryLv * 0.35) {
    elixirsGained = 1;
  }
  sect.resources.elixirs = (sect.resources.elixirs || 0) + elixirsGained;

  // 2) 활동 제자 자율 수련
  const trainingResults = [];
  for (const m of members) {
    if (m.status !== "active") continue;
    const focus = discipleFocusMap[m.id] || "balanced";
    const res = trainDisciple(state, m.id, { focus });
    if (res.ok) trainingResults.push(res);
  }

  // 3) 부상 회복
  const recoveryResults = processRecovery(state, sect.id);

  return {
    economy: { baseIncome, upkeep, netSilver, elixirsGained },
    trainingResults,
    recoveryResults
  };
}
