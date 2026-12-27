// sectActions.js
import {
  REALM_NAMES,
  MARTIAL_ART_CATEGORIES,
  STYLE_TAGS,
  ELEMENT_TAGS,
  SECT_POSITIONS,
  FORBIDDEN_ART_TYPES,
  getAlignmentRule,
  syncSectLeaderVacancy,
  getCategoryPreset,
  normalizeArtCategory,
  getArtSlotRole,
  isCenturyGeniusChar,
  getTalentInfo,
  getConstitutionInfo,
  getPersonalRealmCeiling,
  rollTalentGrade,
  rollConstitutionForSect,
  scoreConstitutionSectFit,
  getArtCreationTargetRank,
  evaluateArtEvolutionUpgrade,
  calculateSectHistoryBreakdown
} from "./realmRules.js";
import {
  generateMartialArtName,
  generateEvolvedArtName,
  generateArtMoves,
  sanitizeArtName
} from "./naming.js";
import {
  getEffectiveStats,
  calculateCombatPower,
  getPrimaryArtEntry,
  getCharacterGearBonus,
  tryAwardJianghuTitle,
  simulateDuel,
  simulateSectWar
} from "./combat.js";
import { createForbiddenArt } from "./jianghuEvents.js";

export { MARTIAL_ART_CATEGORIES, SECT_POSITIONS };

export const FACILITY_CONFIG = {
  trainingGround: {
    name: "연무장",
    maxLevel: 5,
    baseCost: 190,
    costScale: 1.75,
    minRepPerLevel: 24,
    desc: "제자 수련 경험치, 무공 숙련도, 경지 돌파 확률 증가"
  },
  library: {
    name: "장경각",
    maxLevel: 5,
    baseCost: 230,
    costScale: 1.78,
    minRepPerLevel: 30,
    desc: "무공 창안·개량 가능 등급 상한 및 진화 세대 상한 확장 (Lv.1 이류 ~ Lv.5 화경+)"
  },
  apothecary: {
    name: "약방",
    maxLevel: 5,
    baseCost: 220,
    costScale: 1.70,
    minRepPerLevel: 24,
    desc: "부상 회복량 증가 및 치료비 절감 (대문파 이상 · Lv.3부터 영단 제조 해금)"
  },
  escortAgency: {
    name: "표국",
    maxLevel: 5,
    baseCost: 280,
    costScale: 1.85,
    minRepPerLevel: 35,
    desc: "유지비 없는 핵심 수익 시설 (Lv.1 80 / Lv.2 190 / Lv.3 340 / Lv.4 540 / Lv.5 800냥 · 거점 통제 시 +20%)"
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
    desc: "의뢰 은자 보수·시설 수입 +28% / 정파·질서 성향 세력과 우호도 서서히 감소"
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

export const BOND_TYPE_LABELS = {
  sworn: { label: "결의·지기", badge: "badge-jade" },
  lover: { label: "도려(연인)", badge: "badge-purple" },
  respect: { label: "은인·경애", badge: "badge-info" },
  rival: { label: "질투·라이벌", badge: "badge-accent" },
  nemesis: { label: "불구대천 원수", badge: "badge-danger" }
};

const ROLE_BY_ORG = {
  문파: "장문인",
  세가: "가주",
  방파: "방주",
  교단: "교주"
};

const SEASONS = ["", "봄", "여름", "가을", "겨울"];
const REALM_EXP_RATE_BY_RANK = [0.29, 0.17, 0.10, 0.06, 0.036, 0.022, 0.014, 0.008];
const ORDINAL_SENIOR = ["대", "이", "삼", "사", "오", "육", "칠", "팔", "구", "십"];
const ESCORT_INCOME_TABLE = [0, 80, 190, 340, 540, 800];
const TIER_BASE_INCOME_TABLE = [0, 50, 130, 260, 450];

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

function getAge(state, char) {
  const endYear = char.timeline?.deathYear ?? state.meta.worldYear;
  return Math.max(0, endYear - (char.timeline?.birthYear ?? 0));
}

function syncHistoryScore(state, sect) {
  if (!sect) return;
  sect.historyScore = calculateSectHistoryBreakdown(state, sect).total;
}

function hasActivePosition(state, sect, posKey) {
  const cid = sect?.positions?.[posKey];
  if (!cid) return false;
  const c = state.characters?.[cid];
  return Boolean(c && c.sectId === sect.id && c.status !== "dead" && !c.crippled);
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

export function setBond(charA, charB, type, score, reason, mutual = true) {
  if (!charA || !charB || charA.id === charB.id) return;
  charA.bonds = charA.bonds || {};
  charA.bonds[charB.id] = { type, score: clamp(Math.round(score), -100, 100), reason };
  if (mutual) {
    charB.bonds = charB.bonds || {};
    charB.bonds[charA.id] = { type, score: clamp(Math.round(score), -100, 100), reason };
  }
}

// =========================================================
// 0. 문파 분기 수지(수입·지출) 투명 산출기 (표국 대폭 상향 · 유지비 합리화)
// =========================================================
export function getSectEconomyBreakdown(state, sect = null) {
  const s = sect || getPlayerSect(state);
  if (!s) {
    return {
      tierIncome: 0,
      escortIncome: 0,
      repIncome: 0,
      vassalTributeIn: 0,
      baseIncome: 0,
      memberUpkeep: 0,
      facilityUpkeep: 0,
      suzerainTributeOut: 0,
      upkeep: 0,
      netSilver: 0,
      isWinter: false,
      isLocked: false,
      controlsRegion: false
    };
  }

  const isWinter = state.meta.season === 4;
  const isLocked = Boolean(s.seclusionLock);
  const policy = s.policy || "balanced";
  const alignRule = getAlignmentRule(s);

  const trainingLv = Number(s.facilities?.trainingGround) || 0;
  const libraryLv = Number(s.facilities?.library) || 0;
  const apothecaryLv = Number(s.facilities?.apothecary) || 0;
  const escortLv = clamp(Number(s.facilities?.escortAgency) || 0, 0, 5);

  const controlsRegion = Boolean(state.world?.regions?.[s.regionId]?.controllerSectId === s.id);

  let tierIncome = 0;
  let escortIncome = 0;
  let repIncome = 0;

  if (!isLocked) {
    tierIncome = TIER_BASE_INCOME_TABLE[clamp(Number(s.tier) || 0, 0, 4)] || 0;
    const rawEscort = ESCORT_INCOME_TABLE[escortLv] || 0;
    const regionAdjustedEscort = controlsRegion ? Math.round(rawEscort * 1.20) : rawEscort;
    escortIncome = Math.round(regionAdjustedEscort * alignRule.escortIncomeMult);
    repIncome = Math.floor((s.resources?.reputation || 0) * ((s.tier || 0) === 0 ? 0.04 : 0.12));
  }

  let operatingIncome = tierIncome + escortIncome + repIncome;
  if (policy === "mercantile") operatingIncome = Math.round(operatingIncome * 1.28);
  if ((s.courtFavor || 0) <= -30) operatingIncome = Math.round(operatingIncome * 0.88);

  let vassalTributeIn = 0;
  for (const vid of s.vassalIds || []) {
    const vSect = state.sects?.[vid];
    if (vSect && vSect.status === "active") vassalTributeIn += 28 + (vSect.tier || 0) * 18;
  }

  const baseIncome = operatingIncome + vassalTributeIn;

  const aliveMembers = Object.values(state.characters || {}).filter(
    (c) => c.sectId === s.id && c.status !== "dead"
  );

  let memberUpkeep = 0;
  for (const m of aliveMembers) {
    const con = getConstitutionInfo(m);
    const base = m.status === "retired" ? 6 : m.recruitType === "guest" ? 20 : 10;
    const winterExtra = isWinter && !(con?.id === "yang_block" && con.awakened) ? 1.20 : 1.0;
    memberUpkeep += Math.round(base * winterExtra);
  }

  // 표국은 자체 수익 시설이므로 유지비 제외 · 나머지 3시설은 단계당 5냥
  const facilityUpkeep = Math.round((trainingLv + libraryLv + apothecaryLv) * 5 * (isWinter ? 1.15 : 1.0));

  let suzerainTributeOut = 0;
  if (s.suzerainId && state.sects?.[s.suzerainId]?.status === "active") {
    suzerainTributeOut = Math.max(10, Math.round(baseIncome * 0.15));
  }

  let upkeep = memberUpkeep + facilityUpkeep + suzerainTributeOut;
  if (policy === "secluded") upkeep = Math.round(upkeep * 0.80);
  if (isLocked) upkeep = Math.round(upkeep * 0.55);

  return {
    tierIncome,
    escortIncome,
    repIncome,
    vassalTributeIn,
    baseIncome,
    memberUpkeep,
    facilityUpkeep,
    suzerainTributeOut,
    upkeep,
    netSilver: baseIncome - upkeep,
    isWinter,
    isLocked,
    controlsRegion
  };
}

// =========================================================
// 1. 정통 무협 배분(일대·이대·삼대제자) & 사형·사제/사백·사숙 계산
// =========================================================
function formatSeniorRank(index) {
  if (index === 0) return "대사형";
  if (index < ORDINAL_SENIOR.length) return `${ORDINAL_SENIOR[index]}사형`;
  return `${index + 1}사형`;
}

export function getSectHierarchy(state, sectId) {
  const sect = state.sects?.[sectId];
  if (!sect) return { baseGen: 0, headSeniorId: null, byCharId: {}, groups: [] };

  const living = Object.values(state.characters || {}).filter(
    (c) => c.sectId === sectId && c.status !== "dead"
  );

  const leader = sect.leaderId ? state.characters?.[sect.leaderId] : null;
  let baseGen = 0;
  if (leader && typeof leader.absGen === "number") {
    baseGen = leader.absGen;
  } else {
    const gens = living.map((c) => c.absGen).filter((g) => typeof g === "number");
    baseGen = gens.length ? Math.min(...gens) : 0;
  }

  const bucketDefs = [
    { key: "taishang", label: "태상 배분 (사조 · 태상장로)", members: [] },
    { key: "leaderGen", label: "장문 · 장로 배분", members: [] },
    { key: "gen1", label: "일대제자", members: [] },
    { key: "gen2", label: "이대제자", members: [] },
    { key: "gen3", label: "삼대제자", members: [] },
    { key: "gen4Plus", label: "사대제자 이하", members: [] },
    { key: "guest", label: "외부 객경 (배분 외)", members: [] }
  ];
  const bucketMap = Object.fromEntries(bucketDefs.map((b) => [b.key, b]));

  for (const m of living) {
    if (typeof m.absGen !== "number") {
      bucketMap.guest.members.push(m);
    } else {
      const diff = m.absGen - baseGen;
      if (diff < 0) bucketMap.taishang.members.push(m);
      else if (diff === 0) bucketMap.leaderGen.members.push(m);
      else if (diff === 1) bucketMap.gen1.members.push(m);
      else if (diff === 2) bucketMap.gen2.members.push(m);
      else if (diff === 3) bucketMap.gen3.members.push(m);
      else bucketMap.gen4Plus.members.push(m);
    }
  }

  const byCharId = {};
  let headSeniorId = null;

  for (const b of bucketDefs) {
    b.members.sort((a, bChar) => {
      if (b.key === "leaderGen") {
        if (a.id === sect.leaderId) return -1;
        if (bChar.id === sect.leaderId) return 1;
      }
      return (a.joinOrder ?? 99999) - (bChar.joinOrder ?? 99999) || a.id.localeCompare(bChar.id);
    });

    b.members.forEach((m, idx) => {
      let titleLabel = b.label;
      let isHeadSenior = false;

      if (b.key === "guest") {
        titleLabel = m.role || "외부 객경";
      } else if (b.key === "taishang") {
        titleLabel = m.status === "retired" ? "태상장로" : "사조 원로";
      } else if (b.key === "leaderGen") {
        titleLabel = m.id === sect.leaderId ? (ROLE_BY_ORG[sect.orgType] || "장문인") : `${formatSeniorRank(idx)} · 장로`;
      } else {
        const genTitle = b.key === "gen1" ? "일대제자" : b.key === "gen2" ? "이대제자" : b.key === "gen3" ? "삼대제자" : "사대제자";
        const rankStr = formatSeniorRank(idx);
        titleLabel = `${genTitle} · ${rankStr}`;
        if (b.key === "gen1" && idx === 0 && m.status === "active") {
          headSeniorId = m.id;
          isHeadSenior = true;
        }
      }

      byCharId[m.id] = {
        groupKey: b.key,
        groupLabel: b.label,
        orderInGen: idx + 1,
        seniorRankText: b.key === "guest" ? "객경" : formatSeniorRank(idx),
        titleLabel,
        isHeadSenior
      };
    });
  }

  return {
    baseGen,
    headSeniorId,
    byCharId,
    groups: bucketDefs.filter((b) => b.members.length > 0)
  };
}

export function getRelativeTitle(state, viewerId, targetId) {
  const v = state.characters?.[viewerId];
  const t = state.characters?.[targetId];
  if (!v || !t || v.id === t.id) return null;
  if (!v.sectId || v.sectId !== t.sectId) return null;

  if (typeof v.absGen !== "number" || typeof t.absGen !== "number") {
    return typeof t.absGen !== "number" ? "외부 객경" : "본문 정통 문도";
  }

  const diff = t.absGen - v.absGen;
  if (diff === 0) {
    const h = getSectHierarchy(state, v.sectId);
    const tInfo = h.byCharId[t.id];
    if ((t.joinOrder ?? 99999) < (v.joinOrder ?? 99999)) {
      return tInfo?.orderInGen === 1 ? "대사형" : "사형";
    }
    return "사제";
  }
  if (diff === -1) {
    if (v.masterId === t.id) return "직속 사부";
    const master = v.masterId ? state.characters?.[v.masterId] : null;
    if (master && (t.joinOrder ?? 99999) < (master.joinOrder ?? 99999)) return "사백(師伯)";
    return "사숙(師叔)";
  }
  if (diff === -2) {
    const master = v.masterId ? state.characters?.[v.masterId] : null;
    if (master && master.masterId === t.id) return "사조(태사부)";
    const grandMaster = master?.masterId ? state.characters?.[master.masterId] : null;
    if (grandMaster && (t.joinOrder ?? 99999) < (grandMaster.joinOrder ?? 99999)) return "사백조";
    return "사숙조";
  }
  if (diff === 1) return t.masterId === v.id ? "직속 제자" : "사질(師姪)";
  if (diff === 2) return "사손(師孫)";
  return diff < 0 ? "윗배분 원로" : "아랫배분 후학";
}

export function getCharacterSectRelations(state, charId) {
  const c = state.characters?.[charId];
  if (!c || !c.sectId) return null;

  const peers = Object.values(state.characters || {})
    .filter((o) => o.sectId === c.sectId && o.id !== c.id && o.status !== "dead")
    .sort((a, b) => (a.absGen ?? 99) - (b.absGen ?? 99) || (a.joinOrder ?? 9999) - (b.joinOrder ?? 9999));

  const res = { elders: [], peers: [], juniors: [], guests: [] };
  for (const o of peers) {
    const relTitle = getRelativeTitle(state, c.id, o.id);
    const entry = { char: o, title: relTitle };
    if (typeof o.absGen !== "number") res.guests.push(entry);
    else if (typeof c.absGen === "number" && o.absGen < c.absGen) res.elders.push(entry);
    else if (typeof c.absGen === "number" && o.absGen === c.absGen) res.peers.push(entry);
    else res.juniors.push(entry);
  }
  return res;
}

// =========================================================
// 2. 무공 수동 장착(3슬롯) · 주력 지정 · 개인 신병 장착/해제
// =========================================================
export function toggleEquipArt(state, charId, artId) {
  const char = state.characters?.[charId];
  const entry = char?.learnedArts?.[artId];
  const art = state.martialArts?.[artId];
  if (!char || !entry || !art) return { ok: false, reason: "습득한 무공이 아닙니다." };
  if (char.crippled) return { ok: false, reason: "단전이 파괴된 인물은 무공을 운용할 수 없습니다." };

  if (entry.equipped) {
    entry.equipped = false;
    if (char.primaryArtId === artId) {
      const next = Object.entries(char.learnedArts)
        .filter(([, info]) => info.equipped)
        .sort((a, b) => b[1].mastery - a[1].mastery)[0];
      char.primaryArtId = next ? next[0] : null;
    }
    return { ok: true, equipped: false, charName: fullName(char), artName: art.name };
  }

  const equippedCount = Object.values(char.learnedArts).filter((info) => info.equipped).length;
  if (equippedCount >= 3) {
    return { ok: false, reason: "무공은 최대 3종까지만 동시에 장착할 수 있습니다. 다른 무공을 먼저 해제하세요." };
  }

  entry.equipped = true;
  if (!char.primaryArtId) char.primaryArtId = artId;
  return { ok: true, equipped: true, charName: fullName(char), artName: art.name };
}

export function setPrimaryArt(state, charId, artId) {
  const char = state.characters?.[charId];
  const entry = char?.learnedArts?.[artId];
  const art = state.martialArts?.[artId];
  if (!char || !entry || !art) return { ok: false, reason: "습득한 무공이 아닙니다." };
  if (char.crippled) return { ok: false, reason: "단전이 파괴된 인물은 무공을 운용할 수 없습니다." };

  if (!entry.equipped) {
    const equippedCount = Object.values(char.learnedArts).filter((info) => info.equipped).length;
    if (equippedCount >= 3) {
      return { ok: false, reason: "장착 슬롯(3/3)이 가득 찼습니다. 기존 무공을 하나 해제한 뒤 주력으로 지정하세요." };
    }
    entry.equipped = true;
  }

  char.primaryArtId = artId;
  return { ok: true, charName: fullName(char), artName: art.name };
}

export function toggleEquipGear(state, charId, gearId) {
  const sect = getPlayerSect(state);
  const char = state.characters?.[charId];
  const gear = state.gears?.[gearId];

  if (!sect || !char || !gear || char.sectId !== sect.id || char.status === "dead") {
    return { ok: false, reason: "신병 장착 대상 제자 또는 장비가 올바르지 않습니다." };
  }
  if (gear.ownerSectId !== sect.id) {
    return { ok: false, reason: "본 문파 창고에 보관된 신병이 아닙니다." };
  }

  char.gearIds = char.gearIds || [];

  if (gear.equippedCharId === char.id) {
    gear.equippedCharId = null;
    char.gearIds = char.gearIds.filter((id) => id !== gear.id);
    return { ok: true, equipped: false, charName: fullName(char), gearName: gear.name };
  }

  if (gear.equippedCharId && state.characters?.[gear.equippedCharId]) {
    const prev = state.characters[gear.equippedCharId];
    prev.gearIds = (prev.gearIds || []).filter((id) => id !== gear.id);
  }

  for (const existingId of [...char.gearIds]) {
    const ex = state.gears?.[existingId];
    if (ex && ex.gearType === gear.gearType) {
      ex.equippedCharId = null;
      char.gearIds = char.gearIds.filter((id) => id !== existingId);
    }
  }

  gear.equippedCharId = char.id;
  char.gearIds.push(gear.id);
  return { ok: true, equipped: true, charName: fullName(char), gearName: gear.name };
}

// =========================================================
// 3. 문파 내부 운영 · 정사마 고유 행동 (마교 고독·혈전 수련 / 사파 자릿세 요구)
// =========================================================
export function holdBloodTrial(state, charAId, charBId) {
  const sect = getPlayerSect(state);
  const cA = state.characters?.[charAId];
  const cB = state.characters?.[charBId];
  if (!sect || sect.alignment !== "마교") {
    return { ok: false, reason: "고독·혈전 수련은 마교(교단) 성향 세력 전용 수련법입니다." };
  }
  if (!cA || !cB || cA.id === cB.id || cA.sectId !== sect.id || cB.sectId !== sect.id) {
    return { ok: false, reason: "서로 다른 두 명의 본 문파 제자를 선택해 주세요." };
  }
  if (cA.status !== "active" || cB.status !== "active" || cA.crippled || cB.crippled) {
    return { ok: false, reason: "활동 중인 건강한 제자들만 혈전 수련에 투입할 수 있습니다." };
  }
  if ((sect.lastBloodTrialYear || 0) >= state.meta.worldYear) {
    return { ok: false, reason: "고독·혈전 수련은 1년에 한 번만 거행할 수 있습니다." };
  }

  sect.lastBloodTrialYear = state.meta.worldYear;
  const duel = simulateDuel(state, cA.id, cB.id, {
    lethal: false,
    isRealCombat: true,
    applyState: true
  });
  if (!duel.ok) return duel;

  const winner = state.characters[duel.winnerId];
  const loser = state.characters[duel.loserId];

  // 승자: 극한의 실전 도태로 대폭 성장
  winner.realm.exp = Number(clamp((winner.realm.exp || 0) + 14, 0, 100).toFixed(2));
  winner.realm.seclusionBonus = Number(clamp((winner.realm.seclusionBonus || 0) + 0.08, 0, 0.28).toFixed(3));
  winner.innerDemon = clamp((winner.innerDemon || 0) + 6, 0, 100);
  const wArt = getPrimaryArtEntry(state, winner)?.art;
  if (wArt && winner.learnedArts?.[wArt.id]) {
    const cap = wArt.integrity === "fragmented" ? 75 : wArt.integrity === "draft" ? 60 : 100;
    winner.learnedArts[wArt.id].mastery = clamp(winner.learnedArts[wArt.id].mastery + 9, 0, cap);
  }

  // 패자: 부상·심마를 안고 독기를 품음
  loser.realm.exp = Number(clamp((loser.realm.exp || 0) + 4.5, 0, 100).toFixed(2));
  loser.stats.hp = Math.max(12, Math.min(loser.stats.hp, Math.round(loser.stats.maxHp * 0.38)));
  loser.status = "injured";
  loser.innerDemon = clamp((loser.innerDemon || 0) + 9, 0, 100);

  const log = pushLog(state, {
    type: "blood_trial_held",
    importance: 2,
    refs: { sectIds: [sect.id], charIds: [winner.id, loser.id] },
    outcome: { winnerId: winner.id, loserId: loser.id, rounds: duel.roundsPlayed },
    narrative: `${getCal(state)} ${state.meta.worldYear}년 ${SEASONS[state.meta.season] || ""}, ${sect.name}의 연무장에서 고독·혈전 수련이 열려 ${fullName(winner)}이(가) ${fullName(loser)}을(를) 꺾고 피비린내 속에 무공을 한 단계 끌어올렸다 (경험치+14% · 숙련+9% · 돌파+8%).`
  });

  return { ok: true, winnerName: fullName(winner), loserName: fullName(loser), duel, log };
}

export function extortSectTribute(state, targetSectId) {
  const sect = getPlayerSect(state);
  const target = state.sects?.[targetSectId];
  if (!sect || sect.alignment !== "사파") {
    return { ok: false, reason: "보호비(자릿세) 요구는 사파 성향 세력 전용 외교 행동입니다." };
  }
  if (sect.seclusionLock) return { ok: false, reason: "문파 봉문 중에는 자릿세를 거둘 수 없습니다." };
  if (!target || target.status !== "active" || target.isPlayer) {
    return { ok: false, reason: "자릿세를 요구할 대상 세력이 아닙니다." };
  }
  if ((sect.lastExtortYear || 0) >= state.meta.worldYear) {
    return { ok: false, reason: "타 문파 자릿세 요구는 1년에 한 번만 시도할 수 있습니다." };
  }
  if ((target.tier || 0) > (sect.tier || 0) + 1) {
    return { ok: false, reason: "본 문파보다 위상이 훨씬 높은 대세력은 협박에 굴복하지 않습니다." };
  }

  sect.lastExtortYear = state.meta.worldYear;
  const year = state.meta.worldYear;
  const cal = getCal(state);
  const seasonText = SEASONS[state.meta.season] || "";

  const scoreRatio = (sect.historyScore || 50) / Math.max(40, target.historyScore || 50);
  const chance = clamp(0.38 + (scoreRatio - 0.85) * 0.42 + ((sect.tier || 0) - (target.tier || 0)) * 0.14, 0.18, 0.88);
  const success = Math.random() < chance;

  sect.relations[target.id] = clamp((sect.relations[target.id] || 0) - (success ? 26 : 38), -100, 100);
  target.relations[sect.id] = clamp((target.relations[sect.id] || 0) - (success ? 26 : 38), -100, 100);

  if (success) {
    const demand = 85 + (target.tier || 0) * 50;
    const paid = Math.min(Math.max(45, target.resources.silver || 0), demand);
    target.resources.silver = Math.max(0, (target.resources.silver || 0) - paid);
    sect.resources.silver += paid;
    sect.resources.intel = (sect.resources.intel || 0) + 1;

    // 정파 세력들이 사파의 횡포에 소폭 반감
    for (const other of Object.values(state.sects || {})) {
      if (!other.isPlayer && other.status === "active" && other.alignment === "정파") {
        sect.relations[other.id] = clamp((sect.relations[other.id] || 0) - 4, -100, 100);
        other.relations[sect.id] = clamp((other.relations[sect.id] || 0) - 4, -100, 100);
      }
    }

    const log = pushLog(state, {
      type: "sapa_extortion_success",
      importance: 2,
      refs: { sectIds: [sect.id, target.id] },
      outcome: { silverGain: paid },
      narrative: `${cal} ${year}년 ${seasonText}, ${sect.name}이(가) 무력을 앞세워 ${target.name}에서 보호비 명목으로 은자 ${paid}냥과 지역 정보(+1)를 뜯어냈다.`
    });
    return { ok: true, success: true, silverGain: paid, log };
  }

  sect.resources.reputation = Math.max(0, sect.resources.reputation - 5);
  syncHistoryScore(state, sect);
  const log = pushLog(state, {
    type: "sapa_extortion_fail",
    importance: 2,
    refs: { sectIds: [sect.id, target.id] },
    outcome: { success: false },
    narrative: `${cal} ${year}년 ${seasonText}, ${sect.name}이(가) ${target.name}에 자릿세를 요구했으나 매몰차게 거절당하고 원한만 깊어졌다.`
  });
  return { ok: true, success: false, silverGain: 0, log };
}

export function startSectSeclusionLock(state, years = 3) {
  const sect = getPlayerSect(state);
  if (!sect || sect.status !== "active") return { ok: false, reason: "문파를 찾을 수 없습니다." };
  if (sect.seclusionLock) return { ok: false, reason: "이미 문파 봉문(封門) 중입니다." };
  if (state.world.activeCrisis) return { ok: false, reason: "천하 위기가 진행 중일 때는 봉문에 들 수 없습니다." };

  const dur = clamp(Number(years) || 3, 3, 10);
  const year = state.meta.worldYear;
  const cal = getCal(state);
  const seasonText = SEASONS[state.meta.season] || "";

  sect.seclusionLock = { startedYear: year, endsYear: year + dur, years: dur };

  const reg = state.world.regions?.[sect.regionId];
  if (reg && reg.controllerSectId === sect.id) reg.controllerSectId = null;
  state.world.pendingEnvoy = null;

  const log = pushLog(state, {
    type: "sect_seclusion_start",
    importance: 3,
    refs: { sectIds: [sect.id] },
    outcome: { years: dur, endsYear: year + dur },
    narrative: `${cal} ${year}년 ${seasonText}, ${sect.name}이(가) 산문을 굳게 걸어 잠그고 ${dur}년간 강호와 연을 끊는 봉문(封門)에 들었다. 유지비가 크게 줄고 수련·복원에 집중한다.`
  });
  return { ok: true, years: dur, endsYear: year + dur, log };
}

export function endSectSeclusionLock(state, autoReopen = false) {
  const sect = getPlayerSect(state);
  if (!sect || !sect.seclusionLock) return { ok: false, reason: "현재 봉문 상태가 아닙니다." };

  const dur = Math.max(1, state.meta.worldYear - sect.seclusionLock.startedYear);
  sect.seclusionLock = null;

  const topMasters = Object.values(state.characters || {})
    .filter((c) => c.sectId === sect.id && c.status === "active" && (c.realm?.rankIndex || 0) >= 3)
    .sort((a, b) => b.realm.rankIndex - a.realm.rankIndex);

  if (topMasters.length > 0 && dur >= 3) {
    sect.resources.reputation += 14 + topMasters.length * 6;
    syncHistoryScore(state, sect);
  }

  const masterNote = topMasters.length
    ? ` 절정 이상 고수 ${topMasters.length}인을 앞세운 위용에 강호가 술렁였다.`
    : "";

  const log = pushLog(state, {
    type: "sect_seclusion_end",
    importance: 3,
    refs: { sectIds: [sect.id], charIds: topMasters.slice(0, 2).map((m) => m.id) },
    outcome: { durationYears: dur, autoReopen, topMasterCount: topMasters.length },
    narrative: `${getCal(state)} ${state.meta.worldYear}년 ${SEASONS[state.meta.season] || ""}, ${sect.name}이(가) ${dur}년 만에 봉문(封門)을 풀고 산문을 열어 강호에 다시 모습을 드러냈다.${masterNote}`
  });
  return { ok: true, durationYears: dur, log };
}

export function assignSectPosition(state, positionKey, charId) {
  const sect = getPlayerSect(state);
  const spec = SECT_POSITIONS[positionKey];
  if (!sect || !spec) return { ok: false, reason: "존재하지 않는 보직입니다." };
  if ((sect.tier || 0) < 2) {
    return { ok: false, reason: "문파 4대 핵심 보직은 일대명문(2단계) 이상부터 임명할 수 있습니다." };
  }

  sect.positions = sect.positions || { enforcer: null, instructor: null, librarian: null, steward: null };

  if (!charId) {
    sect.positions[positionKey] = null;
    return { ok: true, positionTitle: spec.title, charName: null };
  }

  const char = state.characters?.[charId];
  if (!char || char.sectId !== sect.id || char.status === "dead" || char.crippled) {
    return { ok: false, reason: "임명할 수 있는 본 문파 생존 문도가 아닙니다." };
  }
  if (char.id === sect.leaderId) {
    return { ok: false, reason: "현임 수장은 별도 장로·당주 보직을 겸임하지 않습니다." };
  }

  for (const k of Object.keys(sect.positions)) {
    if (sect.positions[k] === char.id) sect.positions[k] = null;
  }

  sect.positions[positionKey] = char.id;
  char.loyalty = clamp((char.loyalty ?? 70) + 8, 0, 100);
  return { ok: true, positionTitle: spec.title, charName: fullName(char) };
}

export function transmitQiOnDeathbed(state, elderId, heirId) {
  const sect = getPlayerSect(state);
  const elder = state.characters?.[elderId];
  const heir = state.characters?.[heirId];

  if (!sect || !elder || !heir || elder.sectId !== sect.id || heir.sectId !== sect.id) {
    return { ok: false, reason: "전공 대상 원로와 후학을 찾을 수 없습니다." };
  }
  if (elder.id === heir.id) return { ok: false, reason: "자기 자신에게 전공할 수 없습니다." };
  if (elder.status === "dead" || elder.crippled) return { ok: false, reason: "전공 가능한 생존 원로가 아닙니다." };
  if (heir.status !== "active" || heir.crippled) return { ok: false, reason: "활동 중인 건강한 제자만 전공을 받을 수 있습니다." };
  if ((elder.realm?.rankIndex || 0) < 2) {
    return { ok: false, reason: "전공(傳功)은 일류 경지 이상의 고수만 시전할 수 있습니다." };
  }

  const age = getAge(state, elder);
  if (age < 55 && elder.status !== "retired" && (elder.agingDecay || 0) < 6) {
    return { ok: false, reason: "임종 전공은 55세 이상 노고수 또는 은거한 태상장로만 시전할 수 있습니다." };
  }

  const year = state.meta.worldYear;
  const cal = getCal(state);
  const seasonText = SEASONS[state.meta.season] || "";
  const elderName = fullName(elder);
  const heirName = fullName(heir);
  const wasLeader = sect.leaderId === elder.id;

  const legId = nextId(state, "leg");
  const primaryCat = elder.primaryArtId && state.martialArts?.[elder.primaryArtId]
    ? state.martialArts[elder.primaryArtId].category
    : "내가심법";
  state.legacies[legId] = {
    id: legId,
    sourceCharId: elder.id,
    sectId: sect.id,
    createdYear: year,
    type: "deathbed_transmission",
    bonus: {
      insightAdd: 6 + (elder.realm.rankIndex || 2) * 2,
      breakthroughRateAdd: Number((0.03 + (elder.realm.rankIndex || 2) * 0.015).toFixed(3)),
      specialtyCategory: primaryCat
    },
    summary: `임종 전 ${heirName}에게 일생의 진기를 쏟아붓고 좌화한 ${elderName}(${REALM_NAMES[elder.realm.rankIndex]})의 전공 유산.`
  };

  elder.status = "dead";
  elder.activity = null;
  elder.timeline.deathYear = year;

  if (wasLeader) {
    syncSectLeaderVacancy(state, sect.id, {
      formerLeaderId: elder.id,
      formerLeaderName: elderName,
      reason: "전공 좌화"
    });
  }

  const rankDiff = Math.max(0, (elder.realm.rankIndex || 0) - (heir.realm.rankIndex || 0));
  const heirCap = (heir.stats.physique || 50) + (heir.stats.mind || 50);
  const threshold = 112 + rankDiff * 16;
  const risk = heirCap < threshold ? clamp((threshold - heirCap) * 0.012, 0.08, 0.55) : 0.04;
  const sufferedBacklash = Math.random() < risk;

  const expGain = sufferedBacklash ? 30 + rankDiff * 6 : 48 + rankDiff * 10;
  heir.realm.exp = Number(clamp((heir.realm.exp || 0) + expGain, 0, 100).toFixed(2));
  heir.realm.seclusionBonus = Math.max(heir.realm.seclusionBonus || 0, sufferedBacklash ? 0.08 : 0.16);
  heir.loyalty = 100;
  heir.mentorLegacyId = legId;
  setBond(heir, elder, "respect", 100, "임종 직전 일생의 진기를 물려주고 좌화한 대은사", false);

  if (sufferedBacklash) {
    heir.stats.hp = Math.max(10, Math.round(heir.stats.maxHp * 0.45));
    heir.status = "injured";
    heir.innerDemon = clamp((heir.innerDemon || 0) + 12, 0, 100);
  }

  syncHistoryScore(state, sect);

  const log = pushLog(state, {
    type: "deathbed_qi_transmission",
    importance: 3,
    refs: { sectIds: [sect.id], charIds: [elder.id, heir.id] },
    outcome: { expGain, sufferedBacklash, wasLeader },
    narrative: sufferedBacklash
      ? `${cal} ${year}년 ${seasonText}, ${elderName}이(가) 마지막 숨을 몰아쉬며 ${heirName}에게 일생의 진기를 쏟아붓고 좌화했다. 방대한 내공을 감당하느라 ${heirName}은(는) 내상을 입었으나 큰 깨달음을 품었다.`
      : `${cal} ${year}년 ${seasonText}, 노고수 ${elderName}이(가) ${heirName}에게 일생의 진기를 오롯이 전수(傳功)하고 미소 속에 좌화했다. ${heirName}의 단전이 단숨에 차올랐다.`
  });

  return { ok: true, expGain, sufferedBacklash, triggeredSuccession: wasLeader, log };
}

export function punishDisciple(state, charId, mode = "expel") {
  const sect = getPlayerSect(state);
  const char = state.characters?.[charId];
  if (!sect || !char || char.sectId !== sect.id || char.status === "dead") {
    return { ok: false, reason: "처분할 생존 문도가 아닙니다." };
  }
  if (char.id === sect.leaderId) {
    return { ok: false, reason: "현임 수장은 스스로를 파문하거나 폐공할 수 없습니다." };
  }

  const year = state.meta.worldYear;
  const cal = getCal(state);
  const seasonText = SEASONS[state.meta.season] || "";
  const name = fullName(char);
  const leader = sect.leaderId ? state.characters?.[sect.leaderId] : null;

  for (const k of Object.keys(sect.positions || {})) {
    if (sect.positions[k] === char.id) sect.positions[k] = null;
  }
  for (const gid of char.gearIds || []) {
    if (state.gears?.[gid]) state.gears[gid].equippedCharId = null;
  }
  char.gearIds = [];

  if (mode === "cripple") {
    char.crippled = true;
    char.realm.rankIndex = 0;
    char.realm.exp = 0;
    char.learnedArts = {};
    char.primaryArtId = null;
    char.sectId = null;
    char.role = "폐인";
    char.masterId = null;
    char.absGen = null;
    char.status = "retired";

    if (leader) setBond(char, leader, "nemesis", -100, "단전을 부수어 폐인으로 만든 구 문파 수장", false);

    const upsetNames = [];
    for (const m of Object.values(state.characters || {})) {
      if (m.sectId !== sect.id || m.status === "dead" || m.id === sect.leaderId) continue;
      const b = m.bonds?.[char.id];
      if ((b && ["sworn", "lover", "respect"].includes(b.type)) || m.masterId === char.id || char.masterId === m.id) {
        m.loyalty = clamp((m.loyalty ?? 70) - 20, 0, 100);
        upsetNames.push(fullName(m));
      }
    }

    if (sect.alignment === "정파") {
      sect.resources.reputation = Math.max(0, sect.resources.reputation - 10);
      for (const other of Object.values(state.sects || {})) {
        if (!other.isPlayer && other.status === "active" && other.alignment === "정파") {
          sect.relations[other.id] = clamp((sect.relations[other.id] || 0) - 8, -100, 100);
          other.relations[sect.id] = clamp((other.relations[sect.id] || 0) - 8, -100, 100);
        }
      }
    }
    syncHistoryScore(state, sect);

    const upsetNote = upsetNames.length ? ` 가까운 동문(${upsetNames.join(", ")})들이 가혹한 처분에 크게 동요했다.` : "";
    const log = pushLog(state, {
      type: "disciple_crippled",
      importance: 3,
      refs: { sectIds: [sect.id], charIds: [char.id] },
      outcome: { mode: "cripple", upsetNames },
      narrative: `${cal} ${year}년 ${seasonText}, ${sect.name}은(는) 사문 정리를 단행해 ${name}의 무공을 폐하고 단전을 부순 뒤 산문 밖으로 내쳤다. 비급 유출은 막았으나 찬바람이 돌았다.${upsetNote}`
    });
    return { ok: true, mode: "cripple", log };
  }

  char.sectId = null;
  char.role = "무소속";
  char.masterId = null;
  char.absGen = null;
  char.status = "active";
  char.activity = null;
  if (leader) setBond(char, leader, "nemesis", -85, "사문에서 자신을 내쫓은 구 문파 수장", false);
  syncHistoryScore(state, sect);

  const log = pushLog(state, {
    type: "disciple_expelled",
    importance: 2,
    refs: { sectIds: [sect.id], charIds: [char.id] },
    outcome: { mode: "expel" },
    narrative: `${cal} ${year}년 ${seasonText}, ${sect.name}이(가) ${name}을(를) 파문해 사문에서 축출했다. 무공을 간직한 채 떠난 ${name}은(는) 원한을 품고 강호로 사라졌다.`
  });
  return { ok: true, mode: "expel", log };
}

// =========================================================
// 4. 사문 문답 · 타 문파 논무(論武) 깨달음 시스템
// =========================================================
export function applyDialogueEnlightenment(state, options = {}) {
  const { seeker, partner, sourceLabel = "논무 문답", triggerOverride = null } = options;
  if (!seeker || !partner || seeker.id === partner.id) return null;
  if (seeker.status === "dead" || seeker.crippled || partner.status === "dead") return null;

  const year = state.meta.worldYear;
  const season = state.meta.season;
  const cal = getCal(state);
  const seasonText = SEASONS[season] || "";

  const seekerSect = seeker.sectId ? state.sects?.[seeker.sectId] : null;
  const partnerSect = partner.sectId ? state.sects?.[partner.sectId] : null;
  const isCrossSect = Boolean(partner.sectId !== seeker.sectId);

  const relTitle = !isCrossSect
    ? (partner.status === "retired" ? "태상장로" : getRelativeTitle(state, seeker.id, partner.id) || "동문")
    : `${partnerSect ? partnerSect.name + "의 " : "재야의 "}${partner.role === "무소속" ? "고수" : partner.role}`;

  const seekerArt = getPrimaryArtEntry(state, seeker)?.art || null;
  const partnerArt = getPrimaryArtEntry(state, partner)?.art || null;
  const diffStyleOrCat = Boolean(
    seekerArt && partnerArt && (seekerArt.category !== partnerArt.category || seekerArt.styleTag !== partnerArt.styleTag)
  );

  const isMasterOrElder = !isCrossSect && (
    seeker.masterId === partner.id ||
    partner.status === "retired" ||
    relTitle.includes("사부") ||
    relTitle.includes("사조")
  );
  const isUncle = !isCrossSect && (relTitle.includes("사백") || relTitle.includes("사숙"));
  const isPeer = !isCrossSect && !isMasterOrElder && !isUncle;

  let expGain = 0;
  let masteryGain = 0;
  let bottleneckCut = 0;
  let btBonusAdd = 0;
  let demonDrop = 0;
  let insightUp = false;

  if (isCrossSect) {
    expGain = Number((3.0 + Math.random() * 3.0 + (diffStyleOrCat ? 1.2 : 0)).toFixed(2));
    btBonusAdd = Number((0.06 + Math.random() * 0.06).toFixed(3));
    if ((seeker.realm.bottleneckTurns || 0) > 0) bottleneckCut = 2;
    if (diffStyleOrCat && seeker.stats.insight < 98 && Math.random() < 0.22) {
      seeker.stats.insight += 1;
      insightUp = true;
    }
    if (seekerSect && partnerSect && seekerSect.id !== partnerSect.id) {
      seekerSect.relations[partnerSect.id] = clamp((seekerSect.relations[partnerSect.id] || 0) + 4, -100, 100);
      partnerSect.relations[seekerSect.id] = clamp((partnerSect.relations[seekerSect.id] || 0) + 4, -100, 100);
    }
  } else if (isMasterOrElder) {
    expGain = Number((2.2 + Math.random() * 1.8).toFixed(2));
    btBonusAdd = Number((0.06 + Math.random() * 0.06).toFixed(3));
    if ((seeker.realm.bottleneckTurns || 0) > 0) {
      bottleneckCut = Math.min(seeker.realm.bottleneckTurns, 2 + Math.floor(Math.random() * 3));
    }
    if ((seeker.innerDemon || 0) > 0) demonDrop = 8;
  } else if (isUncle) {
    expGain = Number((1.6 + Math.random() * 1.6).toFixed(2));
    btBonusAdd = Number((0.04 + Math.random() * 0.04).toFixed(3));
    masteryGain = 6 + Math.floor(Math.random() * 5);
    if ((seeker.realm.bottleneckTurns || 0) > 0) bottleneckCut = 1;
  } else {
    expGain = Number((1.5 + Math.random() * 1.4).toFixed(2));
    btBonusAdd = Number((0.03 + Math.random() * 0.03).toFixed(3));
    masteryGain = 5 + Math.floor(Math.random() * 4);
    const bond = seeker.bonds?.[partner.id];
    if ((seeker.innerDemon || 0) > 0 && (bond?.type === "lover" || bond?.type === "sworn" || bond?.type === "respect" || isPeer)) {
      demonDrop = bond?.type === "lover" ? 15 : 10;
    }
  }

  const prevExp = Number(seeker.realm.exp) || 0;
  seeker.realm.exp = Number(clamp(prevExp + expGain, 0, 100).toFixed(2));

  let appliedMasteryGain = 0;
  if (masteryGain > 0 && seekerArt && seeker.learnedArts?.[seekerArt.id]) {
    const entry = seeker.learnedArts[seekerArt.id];
    const cap = seekerArt.integrity === "fragmented" ? 75 : seekerArt.integrity === "draft" ? 60 : 100;
    if (entry.mastery < cap) {
      const before = entry.mastery;
      entry.mastery = clamp(before + masteryGain, 0, cap);
      appliedMasteryGain = entry.mastery - before;
    }
  }

  let appliedBtCut = 0;
  if (bottleneckCut > 0 && (seeker.realm.bottleneckTurns || 0) > 0) {
    const before = seeker.realm.bottleneckTurns;
    seeker.realm.bottleneckTurns = Math.max(0, before - bottleneckCut);
    if (seeker.realm.bottleneckTurns === 0) seeker.realm.bottleneck = false;
    appliedBtCut = before - seeker.realm.bottleneckTurns;
  }

  seeker.realm.seclusionBonus = Number(clamp((seeker.realm.seclusionBonus || 0) + btBonusAdd, 0, 0.28).toFixed(3));
  if (demonDrop > 0) {
    const alignRule = getAlignmentRule(seekerSect);
    const effDrop = Math.round(demonDrop * (alignRule.demonDecayMult >= 1.5 ? 1.3 : 1.0));
    seeker.innerDemon = Math.max(0, (seeker.innerDemon || 0) - effDrop);
    demonDrop = effDrop;
  }

  if (!seeker.bonds?.[partner.id] && Math.random() < 0.45) {
    const bType = isMasterOrElder || isUncle ? "respect" : "sworn";
    const bReason = isCrossSect
      ? `${sourceLabel}에서 무학을 논하며 마음이 통한 타 문파 지기`
      : `${relTitle}으로서 무학의 막힌 곳을 뚫어 준 깊은 인연`;
    setBond(seeker, partner, bType, bType === "respect" ? 72 : 58, bReason, bType === "sworn");
  }

  const rewardParts = [];
  if (appliedMasteryGain > 0 && seekerArt) rewardParts.push(`${seekerArt.name} 숙련 +${appliedMasteryGain}%`);
  if (seeker.realm.exp > prevExp) rewardParts.push(`경험치 +${(seeker.realm.exp - prevExp).toFixed(1)}%`);
  if (appliedBtCut > 0) rewardParts.push(`병목 -${appliedBtCut}분기`);
  rewardParts.push(`다음 돌파 +${Math.round(btBonusAdd * 100)}%`);
  if (demonDrop > 0) rewardParts.push(`심마 -${demonDrop}`);
  if (insightUp) rewardParts.push("오성 영구 +1");

  const kind = isCrossSect ? "cross_sect_dialogue_enlightenment" : "sect_dialogue_enlightenment";
  const partnerName = fullName(partner);
  const triggerText =
    triggerOverride ||
    (isCrossSect
      ? `${sourceLabel} 자리에서 ${relTitle} ${partnerName}과(와) 밤늦도록 무학을 논하던 중`
      : `${relTitle} ${partnerName}의 가르침과 문답을 나누던 중`);

  const insightText = isCrossSect
    ? `${partnerArt ? `'${partnerArt.name}'(${partnerArt.category}·${partnerArt.styleTag})` : "타 문파 무학"}의 시선으로 자신의 초식을 되비추어 보자 오랫동안 막혀 있던 경맥의 이치가 한꺼번에 열렸다.`
    : isMasterOrElder
      ? `${relTitle} ${partnerName}이(가) 툭 던진 호흡과 발경의 핵심 한마디에 꽉 막혀 있던 단전의 매듭이 풀렸다.`
      : isUncle
        ? `${relTitle} ${partnerName}이(가) 짚어 준 낯선 각도의 초식 해석에 ${seekerArt ? `'${seekerArt.name}'` : "자신의 무공"}의 새로운 변화가 떠올랐다.`
        : `${relTitle} ${partnerName}과(와) 초식의 허점을 주고받으며 수련의 사각지대를 깨달았다.`;

  const enl = {
    id: nextId(state, "enl"),
    year,
    season,
    kind,
    artId: seekerArt?.id || null,
    partnerCharId: partner.id,
    title: isCrossSect ? `타 문파 논무 깨달음 (${partnerName})` : `${relTitle} ${partnerName}과의 문답 깨달음`,
    trigger: triggerText,
    insight: insightText,
    aftermath: `대화를 마치고 돌아선 눈빛이 한층 깊어졌다 (${rewardParts.join(" · ")}).`
  };

  seeker.enlightenmentLogs = seeker.enlightenmentLogs || [];
  seeker.enlightenmentLogs.push(enl);

  if (seekerArt && appliedMasteryGain > 0) {
    seekerArt.enlightenmentNotes = seekerArt.enlightenmentNotes || [];
    seekerArt.enlightenmentNotes.push({
      year,
      charId: seeker.id,
      charName: fullName(seeker),
      kind,
      text: `${relTitle} ${partnerName}과의 문답에서 '${seekerArt.name}'의 새로운 이치를 깨달았다.`
    });
  }

  const isPlayerInvolved = Boolean(seekerSect?.isPlayer);
  const log = pushLog(state, {
    type: kind,
    importance: isPlayerInvolved ? 2 : 1,
    refs: {
      sectIds: Array.from(new Set([seekerSect?.id, partnerSect?.id].filter(Boolean))),
      charIds: [seeker.id, partner.id],
      artIds: [seekerArt?.id, partnerArt?.id].filter(Boolean)
    },
    outcome: {
      isCrossSect,
      relTitle,
      expGain: Number((seeker.realm.exp - prevExp).toFixed(2)),
      masteryGain: appliedMasteryGain,
      bottleneckCut: appliedBtCut,
      btBonusAdd,
      demonDrop,
      insightUp
    },
    narrative: `${cal} ${year}년 ${seasonText}, ${seekerSect ? seekerSect.name + "의 " : ""}${fullName(seeker)}이(가) ${triggerText} 큰 깨달음을 얻었다 (${rewardParts.join(" · ")}).`
  });

  return {
    kind,
    charId: seeker.id,
    partnerCharId: partner.id,
    artId: seekerArt?.id || null,
    enlightenmentEntry: enl,
    log,
    extra: {
      partnerName,
      partnerRelationLabel: relTitle,
      partnerSectName: partnerSect?.name || "재야",
      partnerArtName: partnerArt?.name || null,
      partnerArtCategory: partnerArt?.category || null,
      partnerArtStyle: partnerArt?.styleTag || null,
      sourceLabel,
      insightUp,
      demonDrop
    }
  };
}

export function getDialoguePartners(state, charId) {
  const seeker = state.characters?.[charId];
  const sect = seeker?.sectId ? state.sects?.[seeker.sectId] : null;
  if (!seeker || !sect || seeker.status === "dead" || seeker.crippled) return [];

  const partners = [];
  const added = new Set([seeker.id]);

  const sectPeers = Object.values(state.characters || {})
    .filter(
      (c) =>
        c.sectId === sect.id &&
        c.id !== seeker.id &&
        c.status !== "dead" &&
        c.status !== "roaming" &&
        !c.crippled
    )
    .sort((a, b) => {
      const aMaster = Number(seeker.masterId === a.id);
      const bMaster = Number(seeker.masterId === b.id);
      return bMaster - aMaster || b.realm.rankIndex - a.realm.rankIndex || (a.absGen ?? 99) - (b.absGen ?? 99);
    });

  for (const p of sectPeers) {
    added.add(p.id);
    const relLabel = p.status === "retired" ? "태상장로" : getRelativeTitle(state, seeker.id, p.id) || p.role;
    const pArt = getPrimaryArtEntry(state, p)?.art;
    partners.push({
      id: p.id,
      name: fullName(p),
      scope: "sect",
      groupLabel: "사문 내 문답",
      relLabel,
      realmName: REALM_NAMES[p.realm?.rankIndex ?? 0],
      artSummary: pArt ? `${pArt.name}(${pArt.category})` : "무학"
    });
  }

  if (!sect.seclusionLock) {
    for (const [oid, bond] of Object.entries(seeker.bonds || {})) {
      if (added.has(oid) || bond.type === "nemesis") continue;
      const p = state.characters?.[oid];
      if (!p || p.status !== "active" || p.crippled) continue;
      added.add(oid);
      const oSect = p.sectId ? state.sects?.[p.sectId] : null;
      const pArt = getPrimaryArtEntry(state, p)?.art;
      partners.push({
        id: p.id,
        name: fullName(p),
        scope: "cross",
        groupLabel: "타 문파 · 강호 인연 논무",
        relLabel: `${oSect ? oSect.name : "재야"} · ${BOND_TYPE_LABELS[bond.type]?.label || "지인"}`,
        realmName: REALM_NAMES[p.realm?.rankIndex ?? 0],
        artSummary: pArt ? `${pArt.name}(${pArt.category})` : "무학"
      });
    }

    const friendlySects = Object.values(state.sects || {})
      .filter((s) => s.status === "active" && !s.isPlayer && (sect.relations?.[s.id] || 0) >= 30)
      .sort((a, b) => (sect.relations?.[b.id] || 0) - (sect.relations?.[a.id] || 0))
      .slice(0, 5);

    for (const fs of friendlySects) {
      const top = Object.values(state.characters || {})
        .filter((c) => c.sectId === fs.id && c.status === "active" && !c.crippled && !added.has(c.id))
        .sort((a, b) => b.realm.rankIndex - a.realm.rankIndex)[0];
      if (!top) continue;
      added.add(top.id);
      const pArt = getPrimaryArtEntry(state, top)?.art;
      partners.push({
        id: top.id,
        name: fullName(top),
        scope: "cross",
        groupLabel: "우호 문파 고수 논무",
        relLabel: `${fs.name} · ${top.role}`,
        realmName: REALM_NAMES[top.realm?.rankIndex ?? 0],
        artSummary: pArt ? `${pArt.name}(${pArt.category})` : "무학"
      });
    }
  }

  return partners;
}

export function holdMartialDialogue(state, charId, partnerId) {
  const sect = getPlayerSect(state);
  const seeker = state.characters?.[charId];
  const partner = state.characters?.[partnerId];

  if (!sect || !seeker || !partner || seeker.sectId !== sect.id) {
    return { ok: false, reason: "문답 대상을 찾을 수 없습니다." };
  }
  if (seeker.status !== "active" || seeker.crippled) {
    return { ok: false, reason: "활동 중인 건강한 제자만 문답·논무를 청할 수 있습니다." };
  }
  if (partner.status === "dead" || partner.crippled || partner.status === "roaming") {
    return { ok: false, reason: "상대방이 현재 문답을 나눌 수 없는 상태입니다." };
  }

  const isCrossSect = partner.sectId !== sect.id;
  if (isCrossSect && sect.seclusionLock) {
    return { ok: false, reason: "문파 봉문(封門) 중에는 타 문파 인물과 논무할 수 없습니다." };
  }

  const year = state.meta.worldYear;
  if ((seeker.lastDialogueYear || 0) >= year) {
    return { ok: false, reason: `${fullName(seeker)}은(는) 올해 이미 심층 문답·논무를 진행했습니다 (인물당 연 1회).` };
  }

  seeker.lastDialogueYear = year;

  const eff = getEffectiveStats(state, seeker);
  const rankGap = (partner.realm?.rankIndex || 0) - (seeker.realm?.rankIndex || 0);
  const inBottleneck = (seeker.realm?.bottleneckTurns || 0) > 0 || (seeker.realm?.exp || 0) >= 75;
  const seekerArt = getPrimaryArtEntry(state, seeker)?.art || null;
  const partnerArt = getPrimaryArtEntry(state, partner)?.art || null;
  const diffArt = Boolean(seekerArt && partnerArt && (seekerArt.category !== partnerArt.category || seekerArt.styleTag !== partnerArt.styleTag));

  let enlChance = 0.44 + Math.max(0, (eff.insight - 55) * 0.005);
  if (rankGap >= 1) enlChance += 0.16;
  if (seeker.masterId === partner.id || partner.status === "retired") enlChance += 0.12;
  if (inBottleneck) enlChance += 0.14;
  if (isCrossSect && diffArt) enlChance += 0.14;
  if (eff.con?.id === "dao_embryo" || eff.con?.id === "spirit_eye") enlChance += 0.12;

  if (Math.random() < clamp(enlChance, 0.35, 0.88)) {
    const res = applyDialogueEnlightenment(state, {
      seeker,
      partner,
      sourceLabel: isCrossSect ? "강호 논무(論武)" : "사문 문답"
    });
    return { ok: true, enlightened: true, ...res };
  }

  seeker.realm.exp = Number(clamp((seeker.realm.exp || 0) + 1.4, 0, 100).toFixed(2));
  if (seekerArt && seeker.learnedArts?.[seekerArt.id]) {
    const cap = seekerArt.integrity === "fragmented" ? 75 : seekerArt.integrity === "draft" ? 60 : 100;
    seeker.learnedArts[seekerArt.id].mastery = clamp(seeker.learnedArts[seekerArt.id].mastery + 2, 0, cap);
  }
  if ((seeker.innerDemon || 0) > 0) {
    seeker.innerDemon = Math.max(0, seeker.innerDemon - 6);
  }

  return {
    ok: true,
    enlightened: false,
    message: `${fullName(seeker)}이(가) ${fullName(partner)}과(와) 차를 나누며 무학을 논해 마음을 가다듬었다 (경험치 +1.4% · 숙련 +2% · 심마 완화).`
  };
}

// =========================================================
// 5. 제자 수련 (정사마 수련 배율 반영 · 전공장로 · 봉문 · 금기 마공)
// =========================================================
export function getMasterMentorshipBonus(state, char) {
  if (!char?.sectId) return 0;
  const sect = state.sects?.[char.sectId];
  let total = 0;

  if (char.masterId) {
    const master = state.characters?.[char.masterId];
    if (master && master.status !== "dead" && master.sectId === char.sectId && master.status !== "roaming") {
      const masterEff = getEffectiveStats(state, master);
      const rankGap = Math.max(0, (master.realm?.rankIndex || 0) - (char.realm?.rankIndex || 0));
      const retiredBonus = master.status === "retired" ? 0.06 : 0;
      total += clamp(0.08 + masterEff.insight / 420 + Math.min(0.12, rankGap * 0.04) + retiredBonus, 0.10, 0.34);
    }
  }

  const hierarchy = getSectHierarchy(state, char.sectId);
  if (hierarchy.headSeniorId && hierarchy.headSeniorId !== char.id) {
    const myInfo = hierarchy.byCharId[char.id];
    if (myInfo && ["gen1", "gen2", "gen3", "gen4Plus"].includes(myInfo.groupKey)) {
      total += 0.06;
    }
  }

  if (hasActivePosition(state, sect, "instructor")) {
    total += 0.12;
  }

  for (const [otherId, b] of Object.entries(char.bonds || {})) {
    if (b.type !== "sworn" && b.type !== "lover") continue;
    const other = state.characters?.[otherId];
    if (other && other.sectId === char.sectId && other.status === "active") {
      const otherCon = getConstitutionInfo(other);
      total += otherCon?.id === "yin_yang_harmony" ? 0.12 : 0.08;
      break;
    }
  }

  return Number(clamp(total, 0, 0.60).toFixed(2));
}

export function trainDisciple(state, charId, options = {}) {
  const char = state.characters?.[charId];
  const sect = char?.sectId ? state.sects?.[char.sectId] : null;
  if (!char || !sect) return { ok: false, reason: "수련 대상 제자 또는 문파를 찾을 수 없습니다." };
  if (char.status !== "active" || char.crippled) {
    return { ok: false, reason: `${fullName(char)}은(는) 현재 수련 가능한 상태가 아닙니다.` };
  }

  const focus = options.focus || "balanced";
  const eff = getEffectiveStats(state, char);
  const talent = getTalentInfo(char);
  const con = eff.con;
  const alignRule = getAlignmentRule(sect);
  const trainingLv = Number(sect.facilities?.trainingGround) || 0;
  const policy = sect.policy || "balanced";
  const policyMult = policy === "strict" ? 1.25 : 1.0;
  const seclusionLockMult = sect.seclusionLock ? 1.30 : 1.0;
  const masterBonus = getMasterMentorshipBonus(state, char);

  const equippedForbidden = Object.entries(char.learnedArts || {})
    .filter(([aid, info]) => info?.equipped && state.martialArts?.[aid]?.isForbidden)
    .map(([aid]) => state.martialArts[aid]);
  let forbiddenSpeedMult = 1.0;
  if (equippedForbidden.length > 0) {
    const fArt = equippedForbidden[0];
    const fSpec = FORBIDDEN_ART_TYPES[fArt.forbiddenType] || FORBIDDEN_ART_TYPES.blood;
    forbiddenSpeedMult = fSpec.speedMult || 2.1;

    const gearInfo = getCharacterGearBonus(state, char, fArt);
    const hasEnforcer = hasActivePosition(state, sect, "enforcer");
    const demonGain = Math.max(
      1,
      Math.round((fSpec.demonPerTrain || 4) * (1 - gearInfo.demonResist / 120) * (hasEnforcer ? 0.7 : 1.0))
    );
    char.innerDemon = clamp((char.innerDemon || 0) + demonGain, 0, 100);
  }

  const realmWeight = focus === "realm" ? 1.32 : focus === "art" ? 0.65 : 1.0;
  const artWeight = focus === "art" ? 1.38 : focus === "realm" ? 0.62 : 1.0;

  const curRank = clamp(char.realm?.rankIndex ?? 0, 0, REALM_EXP_RATE_BY_RANK.length - 1);
  const alignTrainMult = curRank <= 2 ? alignRule.earlyTrainMult : alignRule.lateTrainMult;
  const rankRate = REALM_EXP_RATE_BY_RANK[curRank];
  const baseUnit = (eff.insight * 0.072 + eff.mind * 0.025) * (1 + trainingLv * 0.11) * (1 + masterBonus);

  const talentWallMult =
    eff.insight < 60 && curRank >= 1 && (talent.id === "ordinary" || talent.id === "average")
      ? 0.35
      : 1.0;

  const conSpeedMult = con ? con.speedMult : 1.0;
  const expGain = Number(
    Math.max(
      0.15,
      baseUnit *
        rankRate *
        talent.speedMult *
        conSpeedMult *
        talentWallMult *
        alignTrainMult *
        realmWeight *
        policyMult *
        seclusionLockMult *
        forbiddenSpeedMult *
        (0.9 + Math.random() * 0.2)
    ).toFixed(2)
  );

  const prevExp = Number(char.realm.exp) || 0;
  char.realm.exp = Number(clamp(prevExp + expGain, 0, 100).toFixed(2));

  if (policy === "strict" && char.id !== sect.leaderId) {
    char.stats.hp = Math.max(Math.round(char.stats.maxHp * 0.6), char.stats.hp - 5);
    char.loyalty = clamp((char.loyalty ?? 70) - 1, 0, 100);
  }

  const artGains = [];
  const newlyAwakenedArts = [];
  const targetArtIds = options.artId
    ? [options.artId]
    : Object.entries(char.learnedArts || {})
        .filter(([, info]) => info?.equipped)
        .map(([id]) => id);

  for (const artId of targetArtIds) {
    const entry = char.learnedArts?.[artId];
    const art = state.martialArts?.[artId];
    if (!entry || !art) continue;

    const masteryCap = art.integrity === "fragmented" ? 75 : art.integrity === "draft" ? 60 : 100;
    if (entry.mastery >= masteryCap) continue;

    let specialMult = curRank <= 2 && alignRule.key === "사파" ? 1.20 : 1;
    if (eff.legacy?.bonus?.specialtyCategory === art.category) specialMult *= 1.20;
    if (con?.id === "martial_body") specialMult *= 1.40;
    if (con?.id === "open_meridians" && (art.category === "내가심법" || art.category === "속성기공")) {
      specialMult *= 1.35;
    }
    if (art.isForbidden) specialMult *= 1.45;

    const master = char.masterId ? state.characters?.[char.masterId] : null;
    if (master?.status === "retired" && (master.learnedArts?.[artId]?.mastery || 0) >= 85) {
      specialMult *= 1.30;
    }

    const diffPenalty = Math.max(0.32, 1 - Math.max(0, art.rankIndex - curRank) * 0.24);
    const masteryGain = Math.max(
      1,
      Math.round(
        (eff.insight * 0.042 + trainingLv * 0.75) *
          (1 + masterBonus * 0.7) *
          artWeight *
          policyMult *
          seclusionLockMult *
          specialMult *
          diffPenalty *
          Math.min(2.0, talent.speedMult)
      )
    );

    const before = entry.mastery;
    entry.mastery = clamp(before + masteryGain, 0, masteryCap);
    artGains.push({ artId, artName: art.name, gain: entry.mastery - before, mastery: entry.mastery });

    if (art.integrity === "intact" && entry.mastery >= 100 && !entry.awakened) {
      entry.awakened = true;
      if (art.combat && (art.combat.powerCoef || 1) < 2.55) {
        art.combat.powerCoef = Number(clamp((art.combat.powerCoef || 1.1) + 0.03, 1.0, 2.55).toFixed(2));
      }

      const year = state.meta.worldYear;
      const enl = {
        id: nextId(state, "enl"),
        year,
        season: state.meta.season,
        kind: "mastery_completed",
        artId: art.id,
        title: `'${art.name}' 대성 (초식 각성)`,
        trigger: "오랜 연마 끝 초식의 극의 통달",
        insight: `${art.name}의 모든 초식을 몸에 새겨 의념만으로 발현하는 대성 경지에 이르렀다.`,
        aftermath: "실전 위력이 영구적으로 강화되었다."
      };
      char.enlightenmentLogs = char.enlightenmentLogs || [];
      char.enlightenmentLogs.push(enl);

      art.enlightenmentNotes = art.enlightenmentNotes || [];
      art.enlightenmentNotes.push({
        year,
        charId: char.id,
        charName: fullName(char),
        kind: "mastery_completed",
        text: `${fullName(char)}이(가) '${art.name}'의 숙련 100% 대성을 이뤄 초식을 각성했다.`
      });

      if (!char.title) {
        if (art.isForbidden) tryAwardJianghuTitle(state, char, "forbidden_master", art);
        else if (art.category === "독공") tryAwardJianghuTitle(state, char, "poison_master", art);
        else if (art.rankIndex >= 3) tryAwardJianghuTitle(state, char, "mastery_peak", art);
      }

      const log = pushLog(state, {
        type: "art_mastery_awakened",
        importance: 2,
        refs: { sectIds: [sect.id], charIds: [char.id], artIds: [art.id] },
        outcome: { artId: art.id, artName: art.name },
        narrative: `${getCal(state)} ${year}년 ${SEASONS[state.meta.season] || ""}, ${sect.name}의 ${fullName(char)}이(가) '${art.name}'의 숙련을 100%까지 끌어올려 초식 각성에 성공했다.`
      });

      newlyAwakenedArts.push({ char, art, enl, log });
    }
  }

  return {
    ok: true,
    charId: char.id,
    charName: fullName(char),
    expGain: Number((char.realm.exp - prevExp).toFixed(2)),
    expNow: char.realm.exp,
    readyForBreakthrough: char.realm.exp >= 100 && curRank < REALM_NAMES.length - 1,
    artGains,
    newlyAwakenedArts
  };
}

// =========================================================
// 6. 절맥 타통 각성 · 부상 회복 · 치료
// =========================================================
export function awakenConstitution(state, charId, options = {}) {
  const sect = getPlayerSect(state);
  const char = state.characters?.[charId];
  const con = getConstitutionInfo(char);

  if (!sect || !char || char.sectId !== sect.id || char.status === "dead") {
    return { ok: false, reason: "대상 제자를 찾을 수 없습니다." };
  }
  if (!con || !con.needsAwakening || con.awakened) {
    return { ok: false, reason: "타통 각성이 필요한 미각성 절맥/독맥 체질이 아닙니다." };
  }

  const method = options.method || "elixir";
  const year = state.meta.worldYear;
  const cal = getCal(state);
  const seasonText = SEASONS[state.meta.season] || "";
  const name = fullName(char);

  if (method === "elixir") {
    if ((sect.resources.elixirs || 0) < 1) {
      return { ok: false, reason: "절맥 타통에 필요한 천지영약이 부족합니다." };
    }
    sect.resources.elixirs -= 1;
    char.constitution.awakened = true;
    char.stats.maxHp += con.id === "yin_block" ? 30 : 15;
    char.stats.hp = char.stats.maxHp;
    char.loyalty = 100;

    const log = pushLog(state, {
      type: "constitution_awakened",
      importance: 3,
      refs: { sectIds: [sect.id], charIds: [char.id] },
      outcome: { conId: con.id, awakenedName: con.awakenedName, method: "elixir" },
      narrative: `${cal} ${year}년 ${seasonText}, 천지영약의 영기를 주입받은 ${sect.name}의 ${name}이(가) 막혔던 ${con.name}을(를) 완전히 타통해 전설의 '${con.awakenedName}'(으)로 각성했다.`
    });
    return { ok: true, success: true, awakenedName: con.awakenedName, log };
  }

  const helper = state.characters?.[options.helperCharId];
  if (!helper || helper.sectId !== sect.id || helper.id === char.id || helper.status === "dead" || helper.status === "roaming") {
    return { ok: false, reason: "내공을 주입할 본 문파 고수를 선택해 주세요." };
  }

  const helperCon = getConstitutionInfo(helper);
  const minRank = helperCon?.id === "open_meridians" ? 2 : 3;
  if ((helper.realm?.rankIndex || 0) < minRank) {
    return {
      ok: false,
      reason: `내공 타통은 최소 ${REALM_NAMES[minRank]} 이상 고수(백맥구통은 일류+)가 시술해야 합니다.`
    };
  }

  helper.stats.hp = Math.max(12, Math.round(helper.stats.hp * 0.45));
  if (helper.stats.hp < helper.stats.maxHp * 0.5) helper.status = "injured";

  const chance = clamp(
    0.48 + (helper.realm.rankIndex - 2) * 0.12 + (helperCon?.id === "open_meridians" ? 0.25 : 0),
    0.45,
    0.95
  );
  const success = Math.random() < chance;

  if (success) {
    char.constitution.awakened = true;
    char.stats.maxHp += con.id === "yin_block" ? 30 : 15;
    char.stats.hp = char.stats.maxHp;
    char.loyalty = 100;
    setBond(char, helper, "respect", 95, `내상을 무릅쓰고 ${con.name}을 타통해 새 생명을 준 대은인`, false);

    const log = pushLog(state, {
      type: "constitution_awakened",
      importance: 3,
      refs: { sectIds: [sect.id], charIds: [char.id, helper.id] },
      outcome: { conId: con.id, awakenedName: con.awakenedName, method: "master" },
      narrative: `${cal} ${year}년 ${seasonText}, ${fullName(helper)}이(가) 내상을 감수하고 전신 진기를 쏟아부은 끝에 ${name}의 ${con.name}을(를) 타통하여 '${con.awakenedName}'(으)로 각성시켰다.`
    });
    return { ok: true, success: true, awakenedName: con.awakenedName, log };
  }

  char.stats.hp = Math.max(10, Math.round(char.stats.hp * 0.5));
  char.status = "injured";
  const log = pushLog(state, {
    type: "constitution_awaken_fail",
    importance: 2,
    refs: { sectIds: [sect.id], charIds: [char.id, helper.id] },
    outcome: { conId: con.id, success: false },
    narrative: `${cal} ${year}년 ${seasonText}, ${fullName(helper)}이(가) ${name}의 ${con.name} 타통을 시도했으나 막힌 기맥이 반발해 둘 다 내상을 입고 물러났다.`
  });
  return { ok: true, success: false, log };
}

export function processRecovery(state, sectId) {
  const sect = state.sects?.[sectId];
  if (!sect) return [];

  const apothecaryLv = Number(sect.facilities?.apothecary) || 0;
  const members = Object.values(state.characters || {}).filter(
    (c) => c.sectId === sectId && c.status !== "dead"
  );

  const recovered = [];
  for (const char of members) {
    if ((char.realm?.bottleneckTurns || 0) > 0) {
      char.realm.bottleneckTurns = Math.max(0, char.realm.bottleneckTurns - 1);
      if (char.realm.bottleneckTurns === 0) char.realm.bottleneck = false;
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
  const silverCost = Math.round((usePill ? 24 : 58) * (1 - discount));

  if ((sect.resources.silver || 0) < silverCost) {
    return { ok: false, reason: `치료에 필요한 은자(${silverCost}냥)가 부족합니다.` };
  }
  if (usePill && (sect.resources.pills || 0) < 1) {
    return { ok: false, reason: "문파에 보유한 영단이 부족합니다." };
  }

  sect.resources.silver -= silverCost;
  if (usePill) sect.resources.pills -= 1;

  const con = getConstitutionInfo(char);
  const pillBoost = con?.id === "poison_immune" ? 1.3 : 1.0;
  const healRatio = (usePill ? 0.68 + apothecaryLv * 0.05 : 0.34 + apothecaryLv * 0.05) * (usePill ? pillBoost : 1);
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
// 7. 강호 의뢰 (정사마 보수·명성·정보 차별화 · 사망 시 장문인 공석 복구)
// =========================================================
export function getCommissionLimit(sect) {
  const tier = Number(sect?.tier) || 0;
  if (tier === 0) return 1;
  if (tier === 1) return 2;
  return 3;
}

export function refreshCommissions(state) {
  const sect = getPlayerSect(state);
  if (!sect) return [];

  sect.commissionsDoneThisTurn = 0;

  const reg = state.world.regions?.[sect.regionId];
  const regName = reg?.name || "중주";
  const season = state.meta.season;
  const isWinter = season === 4;
  const tier = sect.tier || 0;

  const otherActive = Object.values(state.sects || {}).filter((s) => s.status === "active" && !s.isPlayer);
  const friendlySect = otherActive.find((s) => (sect.relations?.[s.id] || 0) >= 20) || otherActive[0] || null;
  const rivalSect = otherActive.find((s) => (sect.relations?.[s.id] || 0) <= -20) || otherActive[otherActive.length - 1] || null;
  const unexploredRuins = Object.values(state.world.ruins || {}).filter((r) => !r.explored);

  const pool = [
    {
      title: `${regName} 산중 약초 채집`,
      type: "herb",
      targetPower: 165 + tier * 35,
      silverReward: 24 + tier * 8,
      repReward: 0,
      herbReward: isWinter ? 1 : 2,
      intelReward: 1,
      riskLevel: "낮음",
      dilemmaType: "herb_poacher"
    },
    {
      title: `${regName} 영세 상단 행로 호위`,
      type: "escort",
      targetPower: 235 + tier * 65,
      silverReward: 52 + tier * 24,
      repReward: 2 + Math.floor(tier / 2),
      herbReward: 0,
      intelReward: 1,
      riskLevel: "보통",
      dilemmaType: "bandit_bribe"
    },
    {
      title: `${regName} 실종 상인 수색`,
      type: "search",
      targetPower: 205 + tier * 55,
      silverReward: 40 + tier * 16,
      repReward: 2,
      herbReward: 1,
      intelReward: 2,
      riskLevel: "보통",
      dilemmaType: "hidden_cache"
    },
    {
      title: `${regName} 외곽 흑도 산적 토벌`,
      type: "bandit",
      targetPower: 345 + tier * 85,
      silverReward: 84 + tier * 34,
      repReward: 7 + tier * 2,
      herbReward: 1,
      intelReward: 1,
      riskLevel: "높음",
      dilemmaType: "captive_mercy"
    },
    {
      title: `${regName} 호족 가문 대리 비무`,
      type: "proxy_duel",
      targetPower: 310 + tier * 80,
      silverReward: 78 + tier * 30,
      repReward: 6 + tier * 2,
      herbReward: 0,
      intelReward: 1,
      riskLevel: "높음",
      dilemmaType: "duel_mercy"
    },
    {
      title: `${regName} 위조 비급 감정 의뢰`,
      type: "appraisal",
      targetPower: 190 + tier * 45,
      silverReward: 38 + tier * 16,
      repReward: 1,
      herbReward: 0,
      intelReward: 2,
      riskLevel: "낮음",
      dilemmaType: "fake_manual"
    },
    {
      title: `${regName} 흉년 곡물 수송대 방어`,
      type: "grain",
      targetPower: 270 + tier * 70,
      silverReward: 48 + tier * 22,
      repReward: 8 + tier * 2,
      herbReward: 0,
      intelReward: 1,
      riskLevel: "보통",
      dilemmaType: "starving_mob"
    },
    {
      title: `${regName} 도적단 두목 야습 암살`,
      type: "assassinate",
      targetPower: 390 + tier * 95,
      silverReward: 100 + tier * 38,
      repReward: 5 + tier,
      herbReward: 1,
      intelReward: 2,
      riskLevel: "위험",
      dilemmaType: "bandit_bribe"
    }
  ];

  if (isWinter) {
    pool.push({
      title: `${regName} 설산 맹수 떼 토벌`,
      type: "beast",
      targetPower: 295 + tier * 75,
      silverReward: 66 + tier * 26,
      repReward: 5 + tier,
      herbReward: 2,
      intelReward: 0,
      riskLevel: "높음",
      dilemmaType: "hidden_cache"
    });
  }
  if (friendlySect) {
    pool.push({
      title: `${friendlySect.name} 긴급 밀서 호송`,
      type: "courier",
      targetSectId: friendlySect.id,
      targetPower: 260 + tier * 65,
      silverReward: 55 + tier * 22,
      repReward: 3 + tier,
      herbReward: 0,
      intelReward: 2,
      riskLevel: "보통",
      dilemmaType: "secret_letter"
    });
  }
  if (rivalSect) {
    pool.push({
      title: `${rivalSect.name} 외곽 상단 동향 염탐`,
      type: "spy_trade",
      targetSectId: rivalSect.id,
      targetPower: 280 + tier * 70,
      silverReward: 74 + tier * 26,
      repReward: 1,
      herbReward: 0,
      intelReward: 3,
      riskLevel: "높음",
      dilemmaType: "spy_caught"
    });
  }

  const chosen = [pool[0]];
  const rest = pool.slice(1).sort(() => Math.random() - 0.5);
  for (const item of rest) {
    if (chosen.length >= 4) break;
    chosen.push(item);
  }

  if (unexploredRuins.length > 0 && !isWinter) {
    const ruin = pick(unexploredRuins);
    chosen[chosen.length - 1] = {
      title: `유적 탐사: ${ruin.name}`,
      type: "ruin",
      ruinId: ruin.id,
      regionId: ruin.regionId,
      targetPower: 410 + tier * 90,
      silverReward: 72 + tier * 30,
      repReward: 10 + tier * 2,
      herbReward: 2,
      intelReward: 2,
      riskLevel: "위험",
      dilemmaType: "ruin_trap"
    };
  }

  state.world.commissions = chosen.map((c) => ({
    id: nextId(state, "comm"),
    regionId: c.regionId || sect.regionId,
    reqRank: c.riskLevel === "위험" || c.riskLevel === "높음" ? 1 : 0,
    completed: false,
    ...c
  }));

  return state.world.commissions;
}

const DILEMMA_TEMPLATES = {
  bandit_bribe: {
    title: "흑도 두목의 은밀한 제안",
    desc: "매복한 흑도 두목이 은자 55냥을 내밀며 '눈 한 번만 감고 물러나면 피를 보지 않겠다'고 회유합니다.",
    optA: { label: "거절하고 정면 돌파 (명성+ · 부상 위험)", key: "fight" },
    optB: { label: "은자 55냥 수령 후 철수 (은자+55 · 명성-6)", key: "bribe" }
  },
  herb_poacher: {
    title: "산중 약초꾼과의 조우",
    desc: "절벽 틈에서 귀한 약초를 두고 타지 약초꾼과 맞닥뜨렸습니다.",
    optA: { label: "정당히 나누고 지형을 묻는다 (정보+2 · 약재+1)", key: "share" },
    optB: { label: "무력으로 제압해 독차지 (약재+3 · 명성-4)", key: "seize" }
  },
  hidden_cache: {
    title: "무너진 석실 발견",
    desc: "수색 도중 오래된 은닉처를 발견했으나 음산한 기운과 독기 흔적이 감돕니다.",
    optA: { label: "위험을 감수하고 깊숙이 탐색 (은자/영약/금기비급 기연 · 부상 위험)", key: "risk" },
    optB: { label: "안전하게 본래 의뢰만 마무리", key: "safe" }
  },
  captive_mercy: {
    title: "포로가 된 소년 무인",
    desc: "산적 소굴에 잡혀 있던 상단 호위가 목숨을 구해 준 대가로 소문을 전해 주겠다고 합니다.",
    optA: { label: "치료해 돌려보내고 소문을 얻는다 (명성+4 · 정보+2)", key: "mercy" },
    optB: { label: "산적 소굴의 잔여 은자를 끝까지 수색 (은자+35)", key: "loot" }
  },
  duel_mercy: {
    title: "대리 비무의 마지막 일합",
    desc: "상대편 객경의 빈틈이 완전히 열렸습니다. 숨통을 끊으면 호족이 사례금을 더 얹어 주겠다고 합니다.",
    optA: { label: "검끝을 거두고 승부만 가른다 (명성+6 · 원한 회피)", key: "spare" },
    optB: { label: "가혹하게 중상을 입힌다 (은자+45 · 명성-5)", key: "crush" }
  },
  fake_manual: {
    title: "위조 비급 속의 진짜 구결",
    desc: "감정하던 가짜 비급 안쪽 배접지에서 오래된 무학 잔결 몇 줄이 발견되었습니다.",
    optA: { label: "의뢰인에게 정직히 알리고 사례금을 받는다 (은자+35 · 명성+3)", key: "honest" },
    optB: { label: "구결만 베껴 숨긴다 (경험치+1.5 · 정보+2)", key: "copy" }
  },
  starving_mob: {
    title: "굶주린 유민들의 약탈",
    desc: "곡물 마차를 막아선 이들은 산적이 아니라 굶주린 백성들이었습니다.",
    optA: { label: "곡물 일부를 나누어 진정시킨다 (은자-15 · 명성+9)", key: "help" },
    optB: { label: "원칙대로 무력 해산시킨다 (보수 온전 · 명성-5)", key: "strict" }
  },
  secret_letter: {
    title: "봉인이 풀린 밀서",
    desc: "호송하던 밀서의 밀랍이 빗물에 떨어져 안쪽 내용이 살짝 보입니다.",
    optA: { label: "보지 않고 즉시 다시 봉해 전달 (우호+10 · 명성+2)", key: "honor" },
    optB: { label: "내용을 몰래 필사해 둔다 (정보+4 · 발각 시 우호↓)", key: "peek" }
  },
  spy_caught: {
    title: "경계병의 눈길",
    desc: "적대 문파 상단을 살피다 순찰 제자와 눈이 마주쳤습니다.",
    optA: { label: "신분을 감추고 즉시 퇴각 (안전 · 정보+1)", key: "retreat" },
    optB: { label: "순찰 제자를 제압하고 장부를 뺏는다 (은자+35 · 정보+3 · 우호-15)", key: "ambush" }
  },
  ruin_trap: {
    title: "고대 유적의 기관실",
    desc: "석실 안쪽 석궤에서 영기와 마기가 뒤섞인 기운이 느껴지지만 바닥에 낡은 기관 장치가 깔려 있습니다.",
    optA: { label: "기관을 뚫고 석궤를 연다 (천지영약/고대비급/금기마공 확률↑ · 중상 위험)", key: "open" },
    optB: { label: "외곽 석비만 탁본하고 철수 (정보+3 · 안전)", key: "safe" }
  }
};

export function dispatchCommission(state, commissionId, charId) {
  const sect = getPlayerSect(state);
  const char = state.characters?.[charId];
  const comm = (state.world.commissions || []).find((c) => c.id === commissionId);

  if (!sect || !char || !comm) return { ok: false, reason: "의뢰 또는 파견 제자를 찾을 수 없습니다." };
  if (sect.seclusionLock) return { ok: false, reason: "문파 봉문(封門) 중에는 외부 의뢰를 수주할 수 없습니다." };
  if (state.world.pendingCommissionDilemma) return { ok: false, reason: "먼저 진행 중인 의뢰 돌발 선택을 결정해 주세요." };

  const limit = getCommissionLimit(sect);
  if ((sect.commissionsDoneThisTurn || 0) >= limit) {
    return { ok: false, reason: `현재 위상(${["초막", "지방문관", "일대명문", "대문파", "천하명문"][sect.tier]})에서는 분기당 최대 ${limit}건만 수행할 수 있습니다.` };
  }
  if (comm.completed) return { ok: false, reason: "이번 분기에 이미 완료된 의뢰입니다." };
  if (char.sectId !== sect.id || char.status !== "active" || char.crippled) {
    return { ok: false, reason: "활동 중인 건강한 본 문파 제자만 파견할 수 있습니다." };
  }
  if (char.actedCommissionTurn === state.meta.turn) {
    return { ok: false, reason: `${fullName(char)}은(는) 이번 분기에 이미 의뢰를 수행했습니다.` };
  }

  const tpl = DILEMMA_TEMPLATES[comm.dilemmaType];
  if (tpl && Math.random() < 0.32) {
    state.world.pendingCommissionDilemma = {
      id: nextId(state, "cdil"),
      commissionId: comm.id,
      commissionTitle: comm.title,
      charId: char.id,
      charName: fullName(char),
      dilemmaType: comm.dilemmaType,
      title: tpl.title,
      desc: tpl.desc,
      optA: tpl.optA,
      optB: tpl.optB
    };
    return { ok: true, pendingDilemma: state.world.pendingCommissionDilemma };
  }

  return finalizeCommission(state, comm, char, null);
}

export function resolveCommissionDilemma(state, choiceKey) {
  const d = state.world.pendingCommissionDilemma;
  if (!d) return { ok: false, reason: "대기 중인 의뢰 선택지가 없습니다." };

  const comm = (state.world.commissions || []).find((c) => c.id === d.commissionId);
  const char = state.characters?.[d.charId];
  state.world.pendingCommissionDilemma = null;

  if (!comm || !char) return { ok: false, reason: "의뢰 대상 데이터를 찾을 수 없습니다." };
  return finalizeCommission(state, comm, char, { dilemmaType: d.dilemmaType, choiceKey });
}

function finalizeCommission(state, comm, char, dilemma) {
  const sect = getPlayerSect(state);
  const alignRule = getAlignmentRule(sect);
  const pow = calculateCombatPower(state, char).total;
  const con = getConstitutionInfo(char);
  const ratio = pow / Math.max(100, comm.targetPower);
  const policy = sect.policy || "balanced";

  const hasLightness = Object.entries(char.learnedArts || {}).some(
    ([id, info]) => info.equipped && state.martialArts?.[id]?.category === "경공"
  );

  let successChance = clamp(0.45 + (ratio - 0.78) * 0.65, 0.15, 0.96);
  if (comm.type === "herb" || comm.type === "appraisal") successChance = clamp(successChance + 0.12, 0.35, 0.98);
  if (hasLightness) successChance = clamp(successChance + 0.08, 0.2, 0.98);
  if (con?.id === "spirit_eye" && (comm.type === "appraisal" || comm.type === "ruin")) {
    successChance = clamp(successChance + 0.15, 0.3, 0.98);
  }
  if (policy === "chivalrous") successChance = clamp(successChance - 0.04, 0.15, 0.95);
  if (con?.id === "martial_body") successChance = clamp(successChance - 0.06, 0.15, 0.94);

  let extraSilver = 0;
  let extraRep = 0;
  let extraHerbs = 0;
  let extraIntel = 0;
  let extraElixirChance = 0;
  let extraForbiddenChance = 0;
  let extraInjuryRisk = 0;
  let dilemmaNote = "";

  if (dilemma) {
    const ck = dilemma.choiceKey;
    if (ck === "bribe") {
      comm.completed = true;
      sect.commissionsDoneThisTurn = (sect.commissionsDoneThisTurn || 0) + 1;
      char.actedCommissionTurn = state.meta.turn;
      sect.resources.silver += 55;
      const repLoss = sect.alignment === "정파" ? 10 : 6;
      sect.resources.reputation = Math.max(0, sect.resources.reputation - repLoss);
      syncHistoryScore(state, sect);
      const log = pushLog(state, {
        type: "commission_dilemma",
        importance: 1,
        refs: { sectIds: [sect.id], charIds: [char.id] },
        narrative: `${getCal(state)} ${state.meta.worldYear}년 ${SEASONS[state.meta.season] || ""}, ${fullName(char)}이(가) '${comm.title}' 중 흑도의 회유를 받아들여 은자 55냥을 챙기고 철수했다 (명성 -${repLoss}).`
      });
      return { ok: true, success: true, silverGain: 55, repGain: -repLoss, log };
    }
    if (ck === "fight") { extraRep += 5; extraInjuryRisk += 0.12; dilemmaNote = "흑도의 회유를 뿌리치고 정면 돌파했다."; }
    if (ck === "share") { extraIntel += 2; extraHerbs += 1; dilemmaNote = "약초꾼과 수확을 나누고 산중 지형을 익혔다."; }
    if (ck === "seize") { extraHerbs += 3; extraRep -= 4; dilemmaNote = "약초를 독차지했으나 뒷소문이 좋지 않았다."; }
    if (ck === "risk" || ck === "open") { extraElixirChance += 0.12; extraForbiddenChance += 0.14; extraSilver += 28; extraInjuryRisk += 0.22; dilemmaNote = "위험한 기관 너머를 탐색했다."; }
    if (ck === "safe") { extraIntel += 2; successChance = Math.min(0.98, successChance + 0.12); }
    if (ck === "mercy") { extraRep += 4; extraIntel += 2; }
    if (ck === "loot") { extraSilver += 35; }
    if (ck === "spare") { extraRep += 6; }
    if (ck === "crush") { extraSilver += 45; extraRep -= 5; }
    if (ck === "honest") { extraSilver += 35; extraRep += 3; }
    if (ck === "copy") { extraIntel += 2; char.realm.exp = Number(clamp((char.realm.exp || 0) + 1.5, 0, 100).toFixed(2)); }
    if (ck === "help") { extraSilver -= 15; extraRep += 9; }
    if (ck === "strict") { extraRep -= 5; }
    if (ck === "honor" && comm.targetSectId && state.sects?.[comm.targetSectId]) {
      extraRep += 2;
      sect.relations[comm.targetSectId] = clamp((sect.relations[comm.targetSectId] || 0) + 10, -100, 100);
      state.sects[comm.targetSectId].relations[sect.id] = clamp((state.sects[comm.targetSectId].relations[sect.id] || 0) + 10, -100, 100);
    }
    if (ck === "peek") {
      extraIntel += 4;
      if (Math.random() < 0.35 && comm.targetSectId && state.sects?.[comm.targetSectId]) {
        sect.relations[comm.targetSectId] = clamp((sect.relations[comm.targetSectId] || 0) - 18, -100, 100);
        dilemmaNote = "밀서를 훔쳐본 흔적이 들통나 외교에 금이 갔다.";
      }
    }
    if (ck === "retreat") { extraIntel += 1; successChance = 0.92; }
    if (ck === "ambush") {
      extraSilver += 35;
      extraIntel += 3;
      if (comm.targetSectId && state.sects?.[comm.targetSectId]) {
        sect.relations[comm.targetSectId] = clamp((sect.relations[comm.targetSectId] || 0) - 15, -100, 100);
        state.sects[comm.targetSectId].relations[sect.id] = clamp((state.sects[comm.targetSectId].relations[sect.id] || 0) - 15, -100, 100);
      }
    }
  }

  const success = Math.random() < successChance;
  comm.completed = true;
  sect.commissionsDoneThisTurn = (sect.commissionsDoneThisTurn || 0) + 1;
  char.actedCommissionTurn = state.meta.turn;

  const year = state.meta.worldYear;
  const cal = getCal(state);
  const seasonText = SEASONS[state.meta.season] || "";
  const name = fullName(char);

  if (success) {
    let silverGain = Math.max(0, Math.round((comm.silverReward + extraSilver) * alignRule.commissionSilverMult));
    let repGain = comm.repReward + extraRep;
    if (repGain > 0) repGain = Math.round(repGain * alignRule.repGainMult);

    if (policy === "mercantile") silverGain = Math.round(silverGain * 1.28);
    if (policy === "chivalrous") {
      repGain = Math.round(repGain * 1.35);
      silverGain = Math.round(silverGain * 0.75);
    }
    const hasSteward = hasActivePosition(state, sect, "steward");
    if (hasSteward) silverGain = Math.round(silverGain * 1.15);

    let regionTax = 0;
    const reg = state.world.regions?.[sect.regionId];
    if (reg?.controllerSectId && reg.controllerSectId !== sect.id && state.sects?.[reg.controllerSectId]?.status === "active") {
      regionTax = Math.floor(silverGain * 0.15);
      silverGain = Math.max(0, silverGain - regionTax);
      state.sects[reg.controllerSectId].resources.silver += regionTax;
    }

    const herbsGain = (comm.herbReward || 0) + extraHerbs;
    const intelGain =
      (comm.intelReward || 0) +
      extraIntel +
      (hasSteward && Math.random() < 0.35 ? 1 : 0) +
      (alignRule.extraIntelOnAction ? 1 : 0);

    sect.resources.silver += silverGain;
    sect.resources.reputation = Math.max(0, sect.resources.reputation + repGain);
    sect.resources.herbs = (sect.resources.herbs || 0) + herbsGain;
    sect.resources.intel = (sect.resources.intel || 0) + intelGain;

    char.feats = char.feats || { duelsWon: 0, commissionsDone: 0, nemesisKilled: 0 };
    char.feats.commissionsDone += 1;
    char.realm.exp = Number(clamp((char.realm.exp || 0) + 0.25, 0, 100).toFixed(2));
    char.loyalty = clamp((char.loyalty ?? 70) + 3, 0, 100);

    const fatigue = comm.riskLevel === "위험" ? 26 : comm.riskLevel === "높음" ? 18 : 8;
    char.stats.hp = Math.max(16, char.stats.hp - fatigue);
    if (extraInjuryRisk > 0 && Math.random() < extraInjuryRisk && con?.id !== "iron_bones") {
      char.status = "injured";
    }

    let foundElixir = false;
    let recoveredArt = null;
    const eyeBonus = con?.id === "spirit_eye" ? 0.06 : 0;
    const elixirChance = (comm.type === "ruin" ? 0.15 : comm.type === "herb" ? 0.045 : 0.02) + extraElixirChance + eyeBonus;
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
      if (lostId && Math.random() < 0.55 + eyeBonus) {
        const art = state.martialArts[lostId];
        art.integrity = Math.random() < 0.45 ? "intact" : "fragmented";
        sect.ownedArtIds.push(lostId);
        recoveredArt = art;
      }
    }

    if (!recoveredArt && extraForbiddenChance > 0 && Math.random() < extraForbiddenChance) {
      const fArt = createForbiddenArt(state, { originSectId: null });
      sect.ownedArtIds.push(fArt.id);
      recoveredArt = fArt;
    }

    syncHistoryScore(state, sect);

    const extraNotes = [];
    if (regionTax > 0) extraNotes.push(`거점 관할세 -${regionTax}냥`);
    if (herbsGain > 0) extraNotes.push(`약재 +${herbsGain}`);
    if (intelGain > 0) extraNotes.push(`정보 +${intelGain}`);
    if (foundElixir) extraNotes.push("기연으로 천지영약 1주 발견");
    if (recoveredArt) {
      extraNotes.push(
        recoveredArt.isForbidden
          ? `금기 마공 '${recoveredArt.name}' 발굴`
          : `실전 비급 '${recoveredArt.name}'(${recoveredArt.integrity === "intact" ? "완본" : "잔결"}) 발굴`
      );
    }
    if (dilemmaNote) extraNotes.push(dilemmaNote);

    const log = pushLog(state, {
      type: foundElixir || recoveredArt ? "serendipity_found" : "commission_success",
      importance: foundElixir || recoveredArt ? 3 : 1,
      refs: { sectIds: [sect.id], charIds: [char.id], artIds: recoveredArt ? [recoveredArt.id] : [] },
      outcome: { silverGain, repGain, foundElixir, recoveredArtId: recoveredArt?.id || null },
      narrative: `${cal} ${year}년 ${seasonText}, ${sect.name}의 ${name}이(가) '${comm.title}' 의뢰를 완수해 은자 ${silverGain}냥${repGain ? `과 명성 ${repGain > 0 ? `+${repGain}` : repGain}` : ""}을 얻었다.${extraNotes.length ? ` (${extraNotes.join(" · ")})` : ""}`
    });

    return { ok: true, success: true, silverGain, repGain, foundElixir, recoveredArt, log };
  }

  const severeRisk = comm.riskLevel === "위험" || comm.riskLevel === "높음";
  const dmgScale = con?.id === "iron_bones" ? 0.65 : 1.0;
  const dmg = Math.round(char.stats.maxHp * (severeRisk ? 0.52 : 0.32) * dmgScale);
  char.stats.hp = Math.max(8, char.stats.hp - dmg);
  if (!(con?.id === "iron_bones" && Math.random() < 0.35)) char.status = "injured";
  char.loyalty = clamp((char.loyalty ?? 70) - 3, 0, 100);

  let died = false;
  if (comm.riskLevel === "위험" && ratio < 0.7 && Math.random() < 0.14 && con?.id !== "iron_bones") {
    char.status = "dead";
    char.activity = null;
    char.timeline.deathYear = year;
    died = true;
    syncSectLeaderVacancy(state, sect.id, {
      formerLeaderId: char.id,
      formerLeaderName: name,
      reason: "의뢰 수행 중 순직"
    });
  }

  const log = pushLog(state, {
    type: "commission_fail",
    importance: died ? 3 : 2,
    refs: { sectIds: [sect.id], charIds: [char.id] },
    outcome: { success: false, died },
    narrative: died
      ? `${cal} ${year}년 ${seasonText}, '${comm.title}' 수행 중 ${name}이(가) 변고를 당해 끝내 돌아오지 못했다.`
      : `${cal} ${year}년 ${seasonText}, ${name}이(가) '${comm.title}' 의뢰에 실패하고 부상을 입은 채 귀환했다.`
  });

  return { ok: true, success: false, died, log };
}

// =========================================================
// 8. 입문생 모집(체질 문파 맞춤) · 재야 객경 초빙(체질 궁합 보너스) · 포상
// =========================================================
export function recruitApprentice(state, masterId = null) {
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

  let master = masterId ? state.characters?.[masterId] : null;
  if (!master || master.sectId !== sect.id || master.status === "dead" || typeof master.absGen !== "number") {
    master = sect.leaderId && state.characters?.[sect.leaderId] && typeof state.characters[sect.leaderId].absGen === "number"
      ? state.characters[sect.leaderId]
      : Object.values(state.characters || {}).find((c) => c.sectId === sect.id && c.status !== "dead" && typeof c.absGen === "number") || null;
  }

  sect.resources.silver -= silverCost;
  sect.lastApprenticeYear = year;

  const pool = getPool(state);
  const id = nextId(state, "char");
  const isClan = sect.orgType === "세가" && Boolean(sect.lineage?.surname);
  const familyName = isClan ? sect.lineage.surname : pick(pool.commonSurnames);
  const givenName = pick(pool.givenSyllables) + pick(pool.givenSyllables);
  const age = 12 + Math.floor(Math.random() * 4);

  const repShift = Math.min(0.4, (sect.resources.reputation || 0) / 1000);
  const talentGrade = rollTalentGrade({ sectTier: sect.tier || 0, bonusShift: repShift, allowCentury: false });
  const con = rollConstitutionForSect(state, sect, { chance: 0.062, affinityRatio: 0.72 });
  const isHighTalent = talentGrade === "prodigy" || talentGrade === "genius";

  const starterArtId = sect.ownedArtIds.find((aid) => !state.martialArts?.[aid]?.isForbidden) || sect.ownedArtIds[0] || null;
  const innerArtId = sect.ownedArtIds.find(
    (aid) => !state.martialArts?.[aid]?.isForbidden && getArtSlotRole(state.martialArts?.[aid]?.category) === "inner"
  ) || null;
  const learnedArts = {};
  if (starterArtId) learnedArts[starterArtId] = { mastery: 8, equipped: true, awakened: false };
  if (innerArtId && innerArtId !== starterArtId) learnedArts[innerArtId] = { mastery: 8, equipped: true, awakened: false };

  const absGen = master && typeof master.absGen === "number" ? master.absGen + 1 : 1;
  const joinOrder = sect.nextJoinOrder || 1;
  sect.nextJoinOrder = joinOrder + 1;

  const statBonus = talentGrade === "genius" ? 18 : talentGrade === "prodigy" ? 12 : talentGrade === "gifted" ? 6 : 0;
  const maxHp = con?.id === "yin_block" ? 68 : con?.id === "iron_bones" ? 110 : 90;

  const char = {
    id,
    familyName,
    givenName,
    title: null,
    sectId: sect.id,
    origin: isClan ? "가문혈통" : "어린입문생",
    role: "내문제자",
    status: "active",
    crippled: false,
    recruitType: isClan ? "bloodline" : "disciple",
    absGen,
    joinOrder,
    loyalty: 85 + Math.floor(Math.random() * 11),
    masterId: master?.id || null,
    activity: null,
    talentGrade,
    talentTier: isHighTalent ? "prodigy" : "normal",
    constitution: con,
    fortune: 20 + Math.floor(Math.random() * 75),
    ambition: 25 + Math.floor(Math.random() * 48),
    innerDemon: 0,
    winStreak: 0,
    gearIds: [],
    timeline: { birthYear: year - age, joinYear: year, deathYear: null },
    family: { parentIds: [], childrenIds: [] },
    realm: { rankIndex: 0, exp: 0, bottleneck: false, bottleneckTurns: 0, seclusionBonus: 0, limitBreakCount: 0 },
    stats: {
      physique: 42 + statBonus + Math.floor(Math.random() * 18),
      insight: 46 + statBonus + Math.floor(Math.random() * 20),
      mind: 46 + statBonus + Math.floor(Math.random() * 18),
      hp: maxHp,
      maxHp
    },
    agingDecay: 0,
    feats: { duelsWon: 0, commissionsDone: 0, nemesisKilled: 0 },
    traits: isHighTalent ? [getTalentInfo({ talentGrade }).name, "충직함"] : ["충직함"],
    learnedArts,
    primaryArtId: starterArtId,
    bonds: master ? { [master.id]: { type: "respect", score: 65, reason: "산문에 거두어 준 직속 사부" } } : {},
    enlightenmentLogs: [],
    mentorLegacyId: null
  };

  state.characters[id] = char;
  const h = getSectHierarchy(state, sect.id);
  const myTitle = h.byCharId[id]?.titleLabel || "내문제자";
  const fit = con ? scoreConstitutionSectFit(state, char, sect) : null;
  const conNote = con
    ? ` (특수 체질: ${getConstitutionInfo(char).displayName}${fit?.matched ? ` · 문파 ${fit.label}` : ""})`
    : "";

  const log = pushLog(state, {
    type: "apprentice_joined",
    importance: isHighTalent || con ? 2 : 1,
    refs: { sectIds: [sect.id], charIds: [id, master?.id].filter(Boolean) },
    outcome: { age, talentGrade, hasConstitution: Boolean(con) },
    narrative: `${getCal(state)} ${year}년 ${SEASONS[state.meta.season] || ""}, ${age}세의 ${getTalentInfo(char).name} 입문생 ${fullName(char)}이(가) ${master ? fullName(master) + "의 직속 제자(" + myTitle + ")" : myTitle}(으)로 ${sect.name}에 입문했다.${conNote}`
  });

  return { ok: true, char, talentGrade, con, log };
}

function triggerFavoritismJealousy(state, sect, favoredChar, reasonText) {
  const peers = Object.values(state.characters || {}).filter(
    (c) =>
      c.sectId === sect.id &&
      c.id !== favoredChar.id &&
      c.id !== sect.leaderId &&
      c.status === "active" &&
      (c.ambition >= 62 || c.recruitType === "guest")
  );
  if (peers.length === 0 || Math.random() > 0.42) return null;

  const jealous = peers.sort((a, b) => b.ambition - a.ambition)[0];
  jealous.loyalty = clamp((jealous.loyalty ?? 65) - 5, 0, 100);
  setBond(jealous, favoredChar, "rival", -45, `${reasonText}으로 장문인의 편애를 받는 데 대한 질투`, false);
  return jealous;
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
  // 사파는 은자 포상에 충성도 반응이 더 큼
  const baseGain = 12 + Math.floor(silverCost / 25) * 2;
  const gain = sect.alignment === "사파" ? Math.round(baseGain * 1.45) : baseGain;
  char.loyalty = clamp((char.loyalty ?? 60) + gain, 0, 100);

  const jealous = triggerFavoritismJealousy(state, sect, char, "은자 포상");
  return {
    ok: true,
    charName: fullName(char),
    loyaltyNow: char.loyalty,
    silverCost,
    jealousName: jealous ? fullName(jealous) : null
  };
}

export function getRecruitCandidates(state) {
  const sect = getPlayerSect(state);
  return Object.values(state.characters || {})
    .filter((c) => c.status === "active" && c.sectId === null && !c.crippled && c.origin !== "살수문")
    .sort((a, b) => {
      const fitA = sect ? scoreConstitutionSectFit(state, a, sect).score : 0;
      const fitB = sect ? scoreConstitutionSectFit(state, b, sect).score : 0;
      return (
        Number(isCenturyGeniusChar(b)) - Number(isCenturyGeniusChar(a)) ||
        Number(fitB >= 42) - Number(fitA >= 42) ||
        b.realm.rankIndex - a.realm.rankIndex ||
        b.stats.insight - a.stats.insight
      );
    });
}

export function calculateRecruitChance(state, targetCharId, options = {}) {
  const sect = getPlayerSect(state);
  const target = state.characters?.[targetCharId];
  if (!sect || !target || target.sectId !== null || target.status !== "active" || target.crippled) {
    return { canRecruit: false, reason: "영입 가능한 무소속 인물이 아닙니다.", chance: 0 };
  }

  const silverOffer = Math.max(0, Number(options.silverOffer) || 0);
  const useIntel = Boolean(options.useIntel) && (sect.resources.intel || 0) >= 2;
  const escortLv = Number(sect.facilities?.escortAgency) || 0;
  const stewardBonus = hasActivePosition(state, sect, "steward") ? 0.08 : 0;
  const genius = isCenturyGeniusChar(target);
  const conFit = scoreConstitutionSectFit(state, target, sect);
  const conFitBonus = conFit.score >= 65 ? 0.18 : conFit.score >= 42 ? 0.11 : 0;

  const base = 0.28;
  const repBonus = Math.min(0.26, (sect.resources.reputation || 0) * 0.0012);
  const tierBonus = (sect.tier || 0) * 0.06;
  const offerBonus = Math.min(0.32, (silverOffer / 500) * 0.32);
  const escortBonus = escortLv * 0.03;
  const intelBonus = useIntel ? 0.14 : 0;

  const ambitionPenalty = Math.max(0, (target.ambition - 50) * 0.0075);
  const rankPenalty = (target.realm.rankIndex || 0) * 0.09;
  const geniusPenalty = genius ? 0.10 : 0;
  const clanBonus =
    sect.orgType === "세가" && sect.lineage?.surname && sect.lineage.surname === target.familyName ? 0.15 : 0;

  const raw =
    base +
    repBonus +
    tierBonus +
    offerBonus +
    escortBonus +
    stewardBonus +
    intelBonus +
    clanBonus +
    conFitBonus -
    ambitionPenalty -
    rankPenalty -
    geniusPenalty;
  const chance = Number(clamp(raw, 0.05, 0.94).toFixed(3));

  return {
    canRecruit: true,
    isGenius: genius,
    conFit,
    conFitBonus,
    chance,
    recommendedOffer: (genius ? 240 : 80) + target.realm.rankIndex * 70
  };
}

export function recruitWanderer(state, targetCharId, options = {}) {
  const sect = getPlayerSect(state);
  const target = state.characters?.[targetCharId];
  if (sect?.seclusionLock) return { ok: false, reason: "문파 봉문(封門) 중에는 외부 객경을 초빙할 수 없습니다." };

  const silverOffer = Math.max(0, Number(options.silverOffer) || 0);
  const useIntel = Boolean(options.useIntel) && (sect.resources.intel || 0) >= 2;

  const preview = calculateRecruitChance(state, targetCharId, { silverOffer, useIntel });
  if (!preview.canRecruit) return { ok: false, reason: preview.reason };
  if ((sect.resources.silver || 0) < silverOffer) {
    return { ok: false, reason: `예물로 제시할 은자(${silverOffer}냥)가 부족합니다.` };
  }

  if (useIntel) sect.resources.intel = Math.max(0, (sect.resources.intel || 0) - 2);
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
    target.absGen = null;
    target.joinOrder = sect.nextJoinOrder || 1;
    sect.nextJoinOrder = target.joinOrder + 1;
    target.loyalty = clamp(48 + Math.floor(Math.random() * 18) + (preview.conFit?.matched ? 10 : 0), 0, 100);
    target.role = genius ? "객경진전" : target.realm.rankIndex >= 2 ? "객경장로" : "객경";

    for (const artId of Object.keys(target.learnedArts || {})) {
      if (state.martialArts?.[artId] && !sect.ownedArtIds.includes(artId)) {
        sect.ownedArtIds.push(artId);
        acquiredArtIds.push(artId);
      }
    }

    const repGain = target.realm.rankIndex >= 3 ? 12 + (target.realm.rankIndex - 2) * 8 : target.realm.rankIndex >= 2 ? 3 : 0;
    sect.resources.reputation += repGain;
    if (genius) {
      sect.milestones.geniusFastTrackUntil = Math.max(sect.milestones.geniusFastTrackUntil || 0, year + 35);
      if (target.realm.rankIndex >= sect.milestones.peakRankAchieved) {
        sect.milestones.peakRankAchieved = target.realm.rankIndex;
        sect.milestones.peakAchievedYear = year;
      }
      sect.resources.reputation += 35;
    }
    syncHistoryScore(state, sect);
  }

  const fitNote = success && preview.conFit?.matched ? ` (체질 궁합 '${preview.conFit.label}'에 이끌려 흔쾌히 응했다)` : "";
  const log = pushLog(state, {
    type: success ? "recruit_success" : "recruit_fail",
    importance: success && (target.realm.rankIndex >= 3 || genius) ? 3 : 2,
    refs: { sectIds: [sect.id], charIds: [target.id], artIds: acquiredArtIds },
    outcome: { success, isGenius: genius, chance: preview.chance, spentSilver, acquiredArtIds },
    narrative: success
      ? `${cal} ${year}년 ${seasonText}, 재야의 ${genius ? "불세출의 천재 " : ""}${REALM_NAMES[target.realm.rankIndex]} 무인 ${name}이(가) ${sect.name}의 ${target.role}(으)로 초빙되었다.${acquiredArtIds.length ? ` 독자 비급 ${acquiredArtIds.length}종도 함께 전해졌다.` : ""}${fitNote}`
      : `${cal} ${year}년 ${seasonText}, ${sect.name}이(가) 재야의 무인 ${name}에게 출사를 청했으나 거절당했다.`
  });

  return { ok: true, success, isGenius: genius, spentSilver, acquiredArtIds, preview, log };
}

// =========================================================
// 9. 직속 사부 배정 · 은거 · 정사마 후계 승계(은거 복귀 지원) · 유람 · 폐관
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
  if (masterId === charId) return { ok: false, reason: "자기 자신을 사부로 삼을 수 없습니다." };

  const master = state.characters?.[masterId];
  if (!master || master.sectId !== sect.id || master.status === "dead") {
    return { ok: false, reason: "사부는 본 문파 소속 생존 인물이어야 합니다." };
  }
  if (typeof master.absGen !== "number") {
    return { ok: false, reason: "정통 배분이 없는 외부 객경은 직속 사부가 될 수 없습니다." };
  }
  if (typeof char.absGen === "number" && master.absGen >= char.absGen) {
    return { ok: false, reason: "직속 사부는 반드시 제자보다 윗배분 인물만 지정할 수 있습니다." };
  }
  if (master.masterId === charId) return { ok: false, reason: "상호 사제 관계는 지정할 수 없습니다." };

  if (char.absGen === null) {
    char.absGen = master.absGen + 1;
    char.recruitType = "disciple";
    char.role = "내문제자";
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
  if (char.status === "retired") return { ok: false, reason: "이미 일선에서 물러나 은거 중입니다." };

  const wasLeader = sect.leaderId === char.id;
  const activeOthers = Object.values(state.characters || {}).filter(
    (c) => c.sectId === sect.id && c.id !== char.id && c.status !== "dead" && c.status !== "retired" && !c.crippled
  );
  if (wasLeader && activeOthers.length === 0) {
    return { ok: false, reason: "뒤를 이을 활동 제자가 없어 수장이 은거할 수 없습니다." };
  }

  char.status = "retired";
  char.activity = null;
  char.role = "태상장로";

  if (wasLeader) {
    syncSectLeaderVacancy(state, sect.id, {
      formerLeaderId: char.id,
      formerLeaderName: fullName(char),
      reason: "은거 선위"
    });
  }

  const log = pushLog(state, {
    type: "character_retired",
    importance: wasLeader ? 3 : 2,
    refs: { sectIds: [sect.id], charIds: [char.id] },
    outcome: { wasLeader },
    narrative: `${getCal(state)} ${state.meta.worldYear}년 ${SEASONS[state.meta.season] || ""}, ${sect.name}의 ${fullName(char)}이(가) 일선에서 물러나 태상장로로 은거하며 후학 전수에 힘쓰기로 했다.`
  });

  return { ok: true, charName: fullName(char), triggeredSuccession: wasLeader, log };
}

export function resolveSuccession(state, heirCharId) {
  const sect = getPlayerSect(state);
  if (!sect) return { ok: false, reason: "문파 정보를 찾을 수 없습니다." };

  // 세이브 복구 등으로 pendingSuccession이 누락되었더라도 공석이면 즉시 허용
  if (!state.world.pendingSuccession) {
    syncSectLeaderVacancy(state, sect.id);
  }
  const pending = state.world.pendingSuccession;
  const heir = state.characters?.[heirCharId];

  if (!pending || !heir || heir.sectId !== sect.id || heir.status === "dead" || heir.crippled) {
    return { ok: false, reason: "적합한 후계자 후보가 아닙니다." };
  }

  const nonRetiredAlive = Object.values(state.characters || {}).filter(
    (c) => c.sectId === sect.id && c.status !== "dead" && c.status !== "retired" && !c.crippled
  );
  // 활동 제자가 있는데 은거 원로를 고르려는 경우만 제한, 활동 제자가 전무하면 은거 태상장로의 비상 복귀 승계 허용!
  if (heir.status === "retired" && nonRetiredAlive.length > 0) {
    return { ok: false, reason: "활동 가능한 후계 제자가 있으므로 은거한 태상장로는 비상 시에만 복귀할 수 있습니다." };
  }

  const prevHierarchy = getSectHierarchy(state, sect.id);
  const wasHeadSenior = prevHierarchy.headSeniorId === heir.id;
  const returnedFromRetirement = heir.status === "retired";
  const alignRule = getAlignmentRule(sect);

  if (returnedFromRetirement || heir.status === "roaming" || heir.status === "secluded") {
    heir.status = "active";
    heir.activity = null;
  }

  for (const k of Object.keys(sect.positions || {})) {
    if (sect.positions[k] === heir.id) sect.positions[k] = null;
  }

  const members = Object.values(state.characters || {}).filter(
    (c) => c.sectId === sect.id && c.id !== heir.id && c.status !== "dead" && c.status !== "retired" && !c.crippled
  );
  const heirPower = calculateCombatPower(state, heir).total;
  const maxOtherPower = members.length ? Math.max(...members.map((m) => calculateCombatPower(state, m).total)) : 0;
  const isStrongest = heirPower >= maxOtherPower;

  sect.leaderId = heir.id;
  heir.role = ROLE_BY_ORG[sect.orgType] || "장문인";
  heir.loyalty = 100;
  if (typeof heir.absGen !== "number") {
    heir.absGen = prevHierarchy.baseGen + 1;
    heir.recruitType = "disciple";
  }
  sect.lineage.generationCount = (sect.lineage.generationCount || 1) + 1;
  syncHistoryScore(state, sect);

  const disgruntled = [];

  if (alignRule.successionRule === "strongest") {
    // 마교: 철두철미한 강자존 승계 (무력 1위면 배분 무관 불만 0 · 전체 충성 +10)
    for (const m of members) {
      const mPow = calculateCombatPower(state, m).total;
      if (isStrongest) {
        m.loyalty = clamp((m.loyalty ?? 70) + 10, 0, 100);
      } else if (mPow > heirPower) {
        const drop = 20 + Math.floor(Math.max(0, m.ambition - 40) * 0.25);
        m.loyalty = clamp((m.loyalty ?? 70) - drop, 0, 100);
        setBond(m, heir, "rival", -65, "더 약한 자가 교주 자리에 오른 데 대한 강자존 반발", false);
        disgruntled.push(fullName(m));
      }
    }
  } else if (alignRule.successionRule === "merit") {
    // 사파: 경지·실력 우선 (배분 건너뛰어도 무력 1위면 크게 문제 없음)
    for (const m of members) {
      const mPow = calculateCombatPower(state, m).total;
      if (mPow > heirPower * 1.05 || (m.realm.rankIndex > heir.realm.rankIndex)) {
        const drop = 14 + Math.floor(Math.max(0, m.ambition - 45) * 0.22);
        m.loyalty = clamp((m.loyalty ?? 70) - drop, 0, 100);
        setBond(m, heir, "rival", -55, "실력이 못 미치는 수장 승계에 대한 불만", false);
        disgruntled.push(fullName(m));
      } else if (isStrongest) {
        m.loyalty = clamp((m.loyalty ?? 70) + 6, 0, 100);
      }
    }
  } else {
    // 정파 · 중립: 배분(일대 대사형) 순리 승계 중시
    for (const m of members) {
      const bypassedSeniorGen = typeof m.absGen === "number" && m.absGen < heir.absGen;
      const bypassedSameGenSenior =
        typeof m.absGen === "number" &&
        m.absGen === heir.absGen &&
        (m.joinOrder ?? 9999) < (heir.joinOrder ?? 9999);
      const higherRealmOrAmbitious =
        m.realm.rankIndex > heir.realm.rankIndex || (m.ambition >= 72 && m.realm.rankIndex >= heir.realm.rankIndex);

      if (bypassedSeniorGen || bypassedSameGenSenior || higherRealmOrAmbitious) {
        const drop = (bypassedSeniorGen ? 18 : bypassedSameGenSenior ? 14 : 10) + Math.floor(Math.max(0, m.ambition - 45) * 0.22);
        m.loyalty = clamp((m.loyalty ?? 70) - drop, 0, 100);
        setBond(m, heir, "rival", -55, "장문 후계 승계에서 밀려난 데 따른 앙금", false);
        disgruntled.push(fullName(m));
      } else if (wasHeadSenior) {
        m.loyalty = clamp((m.loyalty ?? 70) + 6, 0, 100);
      }
    }
  }

  state.world.pendingSuccession = null;

  const retireNote = returnedFromRetirement ? " 비상 시국에 은거를 풀고 복귀해 " : " ";
  const alignNote =
    alignRule.successionRule === "strongest" && isStrongest
      ? " 절대 강자의 등극에 교도들이 일제히 부복했다."
      : disgruntled.length > 0
        ? ` 승계 결과에 불만을 품은 ${disgruntled.join(", ")} 사이에 날 선 기류가 감돌았다.`
        : "";
  const log = pushLog(state, {
    type: "sect_succession",
    importance: 3,
    refs: { sectIds: [sect.id], charIds: [heir.id] },
    outcome: { heirId: heir.id, generation: sect.lineage.generationCount, disgruntled, returnedFromRetirement },
    narrative: `${getCal(state)} ${state.meta.worldYear}년 ${SEASONS[state.meta.season] || ""}, ${fullName(heir)}이(가)${retireNote}${sect.name} 제${sect.lineage.generationCount}대 ${heir.role} 자리에 올랐다.${alignNote}`
  });

  return { ok: true, heirName: fullName(heir), disgruntled, log };
}

export function startRoaming(state, charId, turns = 4) {
  const sect = getPlayerSect(state);
  const char = state.characters?.[charId];
  if (sect?.seclusionLock) return { ok: false, reason: "문파 봉문(封門) 중에는 강호 유람을 보낼 수 없습니다." };
  if (!sect || !char || char.sectId !== sect.id || char.status !== "active" || char.crippled) {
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
  if (!sect || !char || char.sectId !== sect.id || char.status !== "active" || char.crippled) {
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
  if (!sect || !char || char.sectId !== sect.id) return { ok: false, reason: "대상 인물을 찾을 수 없습니다." };
  if (char.status !== "roaming" && char.status !== "secluded") {
    return { ok: false, reason: "현재 유람·유학이나 폐관수련 중인 제자가 아닙니다." };
  }

  const prev = char.activity?.type === "exchange" ? "타 문파 유학" : char.status === "roaming" ? "강호 유람" : "폐관수련";
  char.status = "active";
  char.activity = null;
  return { ok: true, charName: fullName(char), prev };
}

// =========================================================
// 10. 연단 · 천지영약 · 신물 · 방침 · 시설
// =========================================================
export function getPillCraftInfo(state) {
  const sect = getPlayerSect(state);
  if (!sect) return { canCraft: false, reason: "문파 정보 없음" };

  const tier = sect.tier || 0;
  const apothecaryLv = Number(sect.facilities?.apothecary) || 0;
  const silverCost = 480;
  const herbCost = 3;

  if (tier < 3) return { canCraft: false, reason: "영단 연단 제조는 대문파(3단계) 이상부터 해금됩니다.", silverCost, herbCost, chance: 0 };
  if (apothecaryLv < 3) return { canCraft: false, reason: `영단 제조에는 약방 Lv.3 이상이 필요합니다 (현재 Lv.${apothecaryLv}).`, silverCost, herbCost, chance: 0 };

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
      narrative: `${cal} ${year}년 ${seasonText}, ${sect.name} 약방에서 화후 조절에 실패해 연단이 폐단되었다.`
    });
    return { ok: true, success: false, gained: 0, log };
  }

  const gained = Math.random() < 0.22 ? 2 : 1;
  sect.resources.pills = (sect.resources.pills || 0) + gained;

  const log = pushLog(state, {
    type: "pill_crafted",
    importance: 1,
    refs: { sectIds: [sect.id] },
    narrative: `${cal} ${year}년 ${seasonText}, ${sect.name} 약방 단로에서 맑은 단향이 퍼지며 영단 ${gained}알이 완성되었다.`
  });
  return { ok: true, success: true, gained, log };
}

export function consumeElixir(state, charId) {
  const sect = getPlayerSect(state);
  const char = state.characters?.[charId];
  if (!sect || !char || char.sectId !== sect.id || char.status === "dead" || char.crippled) {
    return { ok: false, reason: "영약을 복용할 생존 제자를 찾을 수 없습니다." };
  }
  if ((sect.resources.elixirs || 0) < 1) {
    return { ok: false, reason: "보유한 천지영약이 없습니다." };
  }

  const con = getConstitutionInfo(char);
  const mult = con?.id === "poison_immune" ? 1.3 : 1.0;

  sect.resources.elixirs -= 1;
  char.realm.bottleneck = false;
  char.realm.bottleneckTurns = 0;
  char.innerDemon = Math.max(0, (char.innerDemon || 0) - 20);
  char.realm.exp = Number(clamp((char.realm.exp || 0) + Math.round(28 * mult), 0, 100).toFixed(2));
  char.stats.physique = Math.min(100, char.stats.physique + Math.round(2 * mult));
  char.stats.insight = Math.min(100, char.stats.insight + Math.round(2 * mult));
  char.stats.mind = Math.min(100, char.stats.mind + Math.round(2 * mult));
  char.stats.maxHp += Math.round(15 * mult);
  char.stats.hp = char.stats.maxHp;
  if (char.status === "injured") char.status = "active";
  char.loyalty = clamp((char.loyalty ?? 70) + 12, 0, 100);

  let limitExpanded = false;
  const expandChance = con?.id === "poison_immune" ? 0.65 : 0.38;
  if ((char.realm.limitBreakCount || 0) < 3 && Math.random() < expandChance) {
    char.realm.limitBreakCount = (char.realm.limitBreakCount || 0) + 1;
    limitExpanded = true;
  }

  const jealous = triggerFavoritismJealousy(state, sect, char, "천지영약 하사");
  const newCeilName = REALM_NAMES[getPersonalRealmCeiling(char)] || "절정";
  const expandNote = limitExpanded ? ` 환골탈태가 일어나 타고난 경지 한계가 '${newCeilName}'까지 열렸다!` : "";

  const log = pushLog(state, {
    type: "elixir_consumed",
    importance: limitExpanded ? 3 : 2,
    refs: { sectIds: [sect.id], charIds: [char.id] },
    outcome: { expNow: char.realm.exp, limitExpanded },
    narrative: `${getCal(state)} ${state.meta.worldYear}년 ${SEASONS[state.meta.season] || ""}, ${sect.name}의 ${fullName(char)}이(가) 천지영약을 복용해 병목과 심마를 씻어내고 체질을 끌어올렸다.${expandNote}`
  });

  return { ok: true, charName: fullName(char), limitExpanded, jealousName: jealous ? fullName(jealous) : null, log };
}

export function getRelicCraftInfo(state) {
  const sect = getPlayerSect(state);
  if (!sect) return { canCraft: false, reason: "문파 정보 없음" };
  const owned = (sect.relicIds || []).filter((id) => state.relics?.[id]?.ownerSectId === sect.id);
  const silverCost = 1400;
  if ((sect.tier || 0) < 3) return { canCraft: false, reason: "문파 신물 제작은 대문파(3단계) 이상부터 가능합니다.", silverCost };
  if (owned.length >= 2) return { canCraft: false, reason: "문파 신물은 최대 2점까지만 보유할 수 있습니다.", silverCost };
  if ((sect.resources.silver || 0) < silverCost) return { canCraft: false, reason: `신물 제작 비용(${silverCost}냥)이 부족합니다.`, silverCost };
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
    repBonus: 35,
    lore: `${getCal(state)} ${state.meta.worldYear}년, ${sect.name}의 위상을 상징하기 위해 주조한 전승 신물.`
  };

  if (!state.relics) state.relics = {};
  state.relics[relicId] = relic;
  sect.relicIds = sect.relicIds || [];
  sect.relicIds.push(relicId);
  sect.resources.reputation += relic.repBonus;
  syncHistoryScore(state, sect);

  const log = pushLog(state, {
    type: "relic_crafted",
    importance: 3,
    refs: { sectIds: [sect.id] },
    outcome: { relicId, name, powerBonus },
    narrative: `${getCal(state)} ${state.meta.worldYear}년 ${SEASONS[state.meta.season] || ""}, ${sect.name}이(가) 문파 신물 '${name}'(${category})을(를) 완성해 장문신물로 봉안했다.`
  });
  return { ok: true, relic, log };
}

export function setSectPolicy(state, policyKey) {
  const sect = getPlayerSect(state);
  if (!sect || !SECT_POLICIES[policyKey]) return { ok: false, reason: "존재하지 않는 문파 방침입니다." };
  sect.policy = policyKey;
  return { ok: true, policyKey, policyName: SECT_POLICIES[policyKey].name };
}

export function getFacilityUpgradeInfo(state, facilityKey) {
  const sect = getPlayerSect(state);
  const cfg = FACILITY_CONFIG[facilityKey];
  if (!sect || !cfg) return { canUpgrade: false, reason: "존재하지 않는 시설입니다." };

  const currentLevel = Number(sect.facilities?.[facilityKey]) || 0;
  if (currentLevel >= cfg.maxLevel) {
    return { canUpgrade: false, reason: `${cfg.name}은(는) 이미 최고 단계입니다.`, facilityKey, name: cfg.name, desc: cfg.desc, currentLevel, maxLevel: cfg.maxLevel };
  }

  const nextLevel = currentLevel + 1;
  const silverCost = Math.round(cfg.baseCost * Math.pow(cfg.costScale, currentLevel));
  const reqReputation = currentLevel * cfg.minRepPerLevel;
  const hasSilver = (sect.resources.silver || 0) >= silverCost;
  const hasRep = (sect.resources.reputation || 0) >= reqReputation;

  let reason = null;
  if (!hasSilver) reason = `은자가 부족합니다 (${sect.resources.silver}/${silverCost}냥).`;
  else if (!hasRep) reason = `문파 명성이 부족합니다 (${sect.resources.reputation}/${reqReputation}).`;

  return { canUpgrade: hasSilver && hasRep, reason, facilityKey, name: cfg.name, desc: cfg.desc, currentLevel, nextLevel, maxLevel: cfg.maxLevel, silverCost, reqReputation };
}

export function upgradeFacility(state, facilityKey) {
  const sect = getPlayerSect(state);
  const info = getFacilityUpgradeInfo(state, facilityKey);
  if (!info.canUpgrade) return { ok: false, reason: info.reason, info };

  sect.resources.silver -= info.silverCost;
  sect.facilities[facilityKey] = info.nextLevel;
  sect.resources.reputation += Math.min(2, Math.floor(info.nextLevel / 2));
  syncHistoryScore(state, sect);

  const log = pushLog(state, {
    type: "facility_upgraded",
    importance: 1,
    refs: { sectIds: [sect.id] },
    outcome: { facilityKey, newLevel: info.nextLevel, silverCost: info.silverCost },
    narrative: `${getCal(state)} ${state.meta.worldYear}년 ${SEASONS[state.meta.season] || ""}, ${sect.name}이(가) 은자 ${info.silverCost}냥을 들여 ${info.name}을(를) ${info.nextLevel}단계로 증축했다.`
  });
  return { ok: true, info, log };
}

// =========================================================
// 11. 무공 17계열 창안 · 개량 · 잔결/초고 복원 · 전수 · 유산
// =========================================================
export function getCreationPreview(state, creatorId, options = {}) {
  const sect = getPlayerSect(state);
  const creator = state.characters?.[creatorId];

  if (!sect || !creator) return { canCreate: false, reason: "창안 주체 제자 또는 문파를 찾을 수 없습니다." };
  if (creator.sectId !== sect.id || creator.status !== "active" || creator.crippled) {
    return { canCreate: false, reason: "활동 중인 건강한 본 문파 소속 인물이 아닙니다." };
  }

  const libraryLv = Number(sect.facilities?.library) || 0;
  if (libraryLv < 1) return { canCreate: false, reason: "신규 무공 창안에는 장경각 1단계 이상이 필요합니다." };

  const rank = creator.realm?.rankIndex ?? 0;
  const genius = isCenturyGeniusChar(creator);
  if (rank < 2 && !genius) {
    return { canCreate: false, reason: "백지 독자 무공 창안은 최소 '일류' 경지 이상부터 가능합니다." };
  }

  const rankPlan = getArtCreationTargetRank(state, creator, libraryLv);
  const hasLibrarian = hasActivePosition(state, sect, "librarian");
  const rawCost = 220 + rankPlan.baseRank * 130;
  const silverCost = hasLibrarian ? Math.round(rawCost * 0.85) : rawCost;
  if ((sect.resources.silver || 0) < silverCost) {
    return { canCreate: false, reason: `창안 연구 비용(${silverCost}냥)이 부족합니다.` };
  }

  const eff = getEffectiveStats(state, creator);
  const con = eff.con;
  const baseChance = 0.40;
  const insightBonus = (eff.insight - 55) * 0.0055;
  const libraryBonus = libraryLv * 0.045;
  const librarianBonus = hasLibrarian ? 0.10 : 0;
  const lockBonus = sect.seclusionLock ? 0.08 : 0;
  const conBonus = con?.id === "dao_embryo" ? 0.15 : 0;
  const geniusBonus = genius ? 0.16 : 0;

  const chance = Number(
    clamp(baseChance + insightBonus + libraryBonus + librarianBonus + lockBonus + conBonus + geniusBonus, 0.16, 0.94).toFixed(3)
  );
  const category = normalizeArtCategory(options.category || "검법");
  const preset = getCategoryPreset(category);
  const styleTag = STYLE_TAGS.includes(options.styleTag) ? options.styleTag : preset.defaultStyle;
  const element = ELEMENT_TAGS.includes(options.element) ? options.element : category === "독공" ? "독" : "무";

  return {
    canCreate: true,
    reason: null,
    chance,
    silverCost,
    category,
    styleTag,
    element,
    targetRankIndex: rankPlan.baseRank,
    targetRankName: REALM_NAMES[rankPlan.baseRank],
    greatSuccessRank: rankPlan.greatSuccessRank,
    greatSuccessChance: rankPlan.greatSuccessChance
  };
}

export function createOriginalMartialArt(state, creatorId, options = {}) {
  const sect = getPlayerSect(state);
  const creator = state.characters?.[creatorId];
  const preview = getCreationPreview(state, creatorId, options);
  if (!preview.canCreate) return { ok: false, reason: preview.reason, preview };

  sect.resources.silver -= preview.silverCost;

  const year = state.meta.worldYear;
  const cal = getCal(state);
  const seasonText = SEASONS[state.meta.season] || "";
  const roll = Math.random();
  const success = roll < preview.chance;
  const partialDraft = !success && roll < preview.chance + 0.16;

  const customKeywords = Array.isArray(options.keywords)
    ? options.keywords.map((k) => String(k).trim()).filter(Boolean).slice(0, 4)
    : [];
  const mergedKeywords = Array.from(new Set([...customKeywords, preview.styleTag, preview.category])).slice(0, 4);
  const preset = getCategoryPreset(preview.category);
  const pool = getPool(state);

  if (!success && !partialDraft) {
    creator.realm.exp = Number(clamp((creator.realm.exp || 0) + 1.2, 0, 100).toFixed(2));
    const log = pushLog(state, {
      type: "art_create_fail",
      importance: 2,
      refs: { sectIds: [sect.id], charIds: [creator.id], artIds: [] },
      outcome: { success: false, silverCost: preview.silverCost, category: preview.category },
      narrative: `${cal} ${year}년 ${seasonText}, ${fullName(creator)}이(가) 새로운 ${preview.category} 창안에 몰두했으나 초식의 맥이 이어지지 않아 실패했다.`
    });
    return { ok: true, success: false, partialDraft: false, preview, newArt: null, log };
  }

  const greatSuccess = success && preview.greatSuccessChance > 0 && Math.random() < preview.greatSuccessChance;
  const finalRank = greatSuccess ? preview.greatSuccessRank : preview.targetRankIndex;
  const integrity = partialDraft ? "draft" : "intact";
  const newArtId = nextId(state, "art");
  const powerCoef = Number(clamp(1.04 + finalRank * 0.13 + (greatSuccess ? 0.10 : 0), 1.04, 2.4).toFixed(2));

  const generatedName = generateMartialArtName({
    category: preview.category,
    styleTag: preview.styleTag,
    element: preview.element,
    rankIndex: finalRank,
    keywords: customKeywords,
    pool,
    usedNames: state
  });
  const baseName = options.customName?.trim() ? sanitizeArtName(options.customName.trim(), generatedName) : generatedName;
  const finalName = partialDraft ? `${baseName}(초고)` : baseName;

  const newArt = {
    id: newArtId,
    name: finalName,
    category: preview.category,
    styleTag: preview.styleTag,
    element: preview.element,
    rankIndex: finalRank,
    integrity,
    isForbidden: false,
    forbiddenType: null,
    discoveredByWorld: false,
    originSectId: sect.id,
    creatorId: creator.id,
    createdYear: year,
    evolution: { parentArtId: null, generation: 1, keywords: mergedKeywords, schismDoctrine: null },
    combat: {
      powerCoef,
      qiCost: 10 + finalRank * 3,
      counterTags: [...preset.counterTags],
      weakTags: [...preset.weakTags]
    },
    lore: {
      summary: partialDraft
        ? `${fullName(creator)}이(가) 틀만 세워 장경각에 남긴 미완성 ${preview.category} 초고. 후학이 개량·복원해 완성할 수 있다.`
        : `${sect.name}의 ${fullName(creator)}이(가) 백지에서 창안한 ${REALM_NAMES[finalRank]}급 ${preview.styleTag}(${preview.element}) ${preview.category}.`,
      moves: generateArtMoves({
        artName: baseName,
        category: preview.category,
        styleTag: preview.styleTag,
        element: preview.element,
        keywords: customKeywords,
        count: 3
      })
    },
    enlightenmentNotes: [
      {
        year,
        charId: creator.id,
        charName: fullName(creator),
        kind: "art_created",
        text: `${fullName(creator)}이(가) 오랜 사유 끝에 '${baseName}'의 초식을 정립했다.`
      }
    ]
  };

  state.martialArts[newArtId] = newArt;
  sect.ownedArtIds.push(newArtId);
  const equippedCount = Object.values(creator.learnedArts || {}).filter((x) => x.equipped).length;
  creator.learnedArts[newArtId] = { mastery: partialDraft ? 30 : 52, equipped: equippedCount < 3, awakened: false };

  const repGain = partialDraft ? 1 : finalRank >= 3 ? 16 + (finalRank - 2) * 10 : 4 + finalRank * 3;
  sect.resources.reputation += repGain;
  syncHistoryScore(state, sect);

  const log = pushLog(state, {
    type: partialDraft ? "art_draft_created" : "art_created",
    importance: partialDraft ? 2 : 3,
    refs: { sectIds: [sect.id], charIds: [creator.id], artIds: [newArtId] },
    outcome: { success: !partialDraft, partialDraft, greatSuccess, newArtId, rankIndex: finalRank },
    narrative: partialDraft
      ? `${cal} ${year}년 ${seasonText}, ${fullName(creator)}이(가) 새 ${preview.category}을(를) 끝내 완성하지 못했으나 핵심 구결을 미완 초고 '${newArt.name}'(으)로 장경각에 남겼다.`
      : `${cal} ${year}년 ${seasonText}, ${sect.name}의 ${fullName(creator)}이(가) ${greatSuccess ? "경이로운 대성공 끝에 " : ""}독자 ${REALM_NAMES[finalRank]}급 ${preview.category} '${newArt.name}'을(를) 창안했다.`
  });

  return { ok: true, success: !partialDraft, partialDraft, greatSuccess, preview, newArt, log };
}

export function getEvolutionPreview(state, parentArtId, creatorId) {
  const sect = getPlayerSect(state);
  const parent = state.martialArts?.[parentArtId];
  const creator = state.characters?.[creatorId];

  if (!sect || !parent || !creator) return { canEvolve: false, reason: "원본 무공 또는 개량 주체를 찾을 수 없습니다." };
  if (!sect.ownedArtIds.includes(parentArtId)) return { canEvolve: false, reason: "문파가 소장하지 않은 비급입니다." };
  if (creator.sectId !== sect.id || creator.status !== "active" || creator.crippled) {
    return { canEvolve: false, reason: "활동 중인 건강한 본 문파 소속 인물이 아닙니다." };
  }

  const libraryLv = Number(sect.facilities?.library) || 0;
  if (libraryLv < 1) return { canEvolve: false, reason: "무공 개량·복원에는 장경각 1단계 이상이 필요합니다." };

  const isRestore = parent.integrity === "draft" || parent.integrity === "fragmented";
  const currentGen = parent.evolution?.generation || 1;
  const maxAllowedGen = 1 + libraryLv;
  if (!isRestore && currentGen >= maxAllowedGen) {
    return { canEvolve: false, reason: `장경각 Lv.${libraryLv}에서는 ${maxAllowedGen}세대까지만 진화할 수 있습니다.` };
  }

  const mastery = Number(creator.learnedArts?.[parentArtId]?.mastery) || 0;
  const minMastery = parent.integrity === "draft" ? 50 : parent.integrity === "fragmented" ? 65 : 75;
  if (mastery < minMastery) {
    return { canEvolve: false, reason: `원본 무공 숙련도가 ${minMastery}% 이상이어야 합니다 (현재 ${mastery}%).` };
  }

  const hasLibrarian = hasActivePosition(state, sect, "librarian");
  const rawCost = isRestore
    ? 140 + parent.rankIndex * 70
    : 180 + currentGen * 115 + parent.rankIndex * 90;
  const silverCost = hasLibrarian ? Math.round(rawCost * 0.85) : rawCost;
  if ((sect.resources.silver || 0) < silverCost) {
    return { canEvolve: false, reason: `연구 비용(${silverCost}냥)이 부족합니다.` };
  }

  const eff = getEffectiveStats(state, creator);
  const con = eff.con;
  const genius = isCenturyGeniusChar(creator);

  const baseChance = isRestore ? 0.56 : 0.44;
  const insightBonus = (eff.insight - 50) * 0.005;
  const libraryBonus = libraryLv * 0.045;
  const librarianBonus = hasLibrarian ? 0.10 : 0;
  const lockBonus = sect.seclusionLock ? 0.10 : 0;
  const masteryBonus = (mastery - minMastery) * 0.003;
  const conBonus = (con?.id === "dao_embryo" ? 0.15 : 0) + (isRestore && con?.id === "spirit_eye" ? 0.18 : 0);
  const geniusBonus = genius ? 0.14 : 0;
  const genPenalty = isRestore ? 0 : (currentGen - 1) * 0.07;

  const chance = Number(
    clamp(baseChance + insightBonus + libraryBonus + librarianBonus + lockBonus + masteryBonus + conBonus + geniusBonus - genPenalty, 0.15, 0.95).toFixed(3)
  );

  const rankEval = isRestore
    ? { canRankUp: false, targetRankIfRankUp: parent.rankIndex, rankUpChance: 0, blockReason: "훼손·초고 비급 완본 복원" }
    : evaluateArtEvolutionUpgrade(state, parent, creator, libraryLv);

  return {
    canEvolve: true,
    isRestore,
    reason: null,
    chance,
    silverCost,
    nextGeneration: isRestore ? currentGen : currentGen + 1,
    baseRankIndex: parent.rankIndex,
    canRankUp: rankEval.canRankUp,
    rankUpChance: rankEval.rankUpChance,
    nextRankIndex: rankEval.targetRankIfRankUp,
    nextRankName: REALM_NAMES[rankEval.targetRankIfRankUp],
    rankUpBlockReason: rankEval.blockReason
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
    const cap = parent.integrity === "fragmented" ? 75 : parent.integrity === "draft" ? 60 : 100;
    entry.mastery = clamp(entry.mastery + 3, 0, cap);

    const log = pushLog(state, {
      type: "art_evolve_fail",
      importance: 2,
      refs: { sectIds: [sect.id], charIds: [creator.id], artIds: [parentArtId] },
      outcome: { success: false, silverCost: preview.silverCost },
      narrative: `${cal} ${year}년 ${seasonText}, ${fullName(creator)}이(가) '${parent.name}' ${preview.isRestore ? "복원" : "개량"}에 몰두했으나 결실을 맺지 못했다.`
    });
    return { ok: true, success: false, preview, newArt: null, log };
  }

  if (preview.isRestore) {
    const prevState = parent.integrity === "draft" ? "미완 초고" : "잔결 비급";
    parent.integrity = "intact";
    parent.name = sanitizeArtName(parent.name.replace(/\(초고\)$/g, "").trim(), parent.name);
    parent.enlightenmentNotes = parent.enlightenmentNotes || [];
    parent.enlightenmentNotes.push({
      year,
      charId: creator.id,
      charName: fullName(creator),
      kind: "art_restored",
      text: `${fullName(creator)}이(가) ${prevState}이던 '${parent.name}'의 빈 구결을 채워 완본으로 복원했다.`
    });
    sect.resources.reputation += 8 + parent.rankIndex * 4;
    syncHistoryScore(state, sect);

    const log = pushLog(state, {
      type: "art_restored",
      importance: 3,
      refs: { sectIds: [sect.id], charIds: [creator.id], artIds: [parent.id] },
      outcome: { restored: true, artId: parent.id },
      narrative: `${cal} ${year}년 ${seasonText}, ${fullName(creator)}이(가) ${prevState}이던 '${parent.name}'의 빠진 초식을 메워 완전한 비급으로 복원해 냈다.`
    });
    return { ok: true, success: true, restored: true, preview, newArt: parent, log };
  }

  const rankedUp = preview.canRankUp && Math.random() < preview.rankUpChance;
  const finalRank = rankedUp ? preview.nextRankIndex : preview.baseRankIndex;
  const customKeywords = Array.isArray(options.keywords)
    ? options.keywords.map((k) => String(k).trim()).filter(Boolean).slice(0, 4)
    : [];
  const mergedKeywords = Array.from(new Set([...customKeywords, ...(parent.evolution?.keywords || []), parent.category])).slice(0, 4);
  const preset = getCategoryPreset(parent.category);

  const newStyle = STYLE_TAGS.includes(options.styleTag) ? options.styleTag : parent.styleTag || preset.defaultStyle;
  const newElement = ELEMENT_TAGS.includes(options.element) ? options.element : parent.element || "무";
  const newArtId = nextId(state, "art");

  const generatedName = generateEvolvedArtName({
    parentArt: parent,
    styleTag: newStyle,
    element: newElement,
    rankIndex: finalRank,
    generation: preview.nextGeneration,
    keywords: customKeywords,
    pool: getPool(state),
    usedNames: state
  });
  const finalName = options.customName?.trim()
    ? sanitizeArtName(options.customName.trim(), generatedName)
    : generatedName;

  const coefGain = rankedUp ? 0.14 : 0.08;
  const newArt = {
    id: newArtId,
    name: finalName,
    category: parent.category,
    styleTag: newStyle,
    element: newElement,
    rankIndex: finalRank,
    integrity: "intact",
    isForbidden: Boolean(parent.isForbidden),
    forbiddenType: parent.forbiddenType || null,
    discoveredByWorld: false,
    originSectId: sect.id,
    creatorId: creator.id,
    createdYear: year,
    evolution: {
      parentArtId: parent.id,
      generation: preview.nextGeneration,
      keywords: mergedKeywords,
      schismDoctrine: null
    },
    combat: {
      powerCoef: Number(clamp((parent.combat?.powerCoef || 1.1) + coefGain, 1.0, 2.55).toFixed(2)),
      qiCost: (parent.combat?.qiCost || 10) + (rankedUp ? 4 : 2),
      counterTags: Array.from(new Set([...(parent.combat?.counterTags || []), ...preset.counterTags])).slice(0, 3),
      weakTags: Array.from(new Set([...(parent.combat?.weakTags || []), ...preset.weakTags])).slice(0, 2)
    },
    lore: {
      summary: `${fullName(creator)}이(가) '${parent.name}'의 빈틈을 보완해 ${rankedUp ? REALM_NAMES[finalRank] + "급으로 격상시킨" : "동급 내 완성도를 끌어올린"} ${parent.category}.`,
      moves: generateArtMoves({
        artName: finalName,
        category: parent.category,
        styleTag: newStyle,
        element: newElement,
        keywords: customKeywords,
        isForbidden: Boolean(parent.isForbidden),
        forbiddenType: parent.forbiddenType || "blood",
        count: 3
      })
    },
    enlightenmentNotes: [
      {
        year,
        charId: creator.id,
        charName: fullName(creator),
        kind: "art_evolved",
        text: `${fullName(creator)}이(가) '${parent.name}'의 결함을 딛고 '${finalName}'을(를) 정립했다.`
      }
    ]
  };

  state.martialArts[newArtId] = newArt;
  sect.ownedArtIds.push(newArtId);
  const equippedCount = Object.values(creator.learnedArts || {}).filter((x) => x.equipped).length;
  creator.learnedArts[newArtId] = { mastery: 52, equipped: equippedCount < 3, awakened: false };

  const repGain = rankedUp ? 18 + finalRank * 7 : 8 + finalRank * 3;
  sect.resources.reputation += repGain;
  syncHistoryScore(state, sect);

  const log = pushLog(state, {
    type: "art_evolved",
    importance: 3,
    refs: { sectIds: [sect.id], charIds: [creator.id], artIds: [parent.id, newArtId] },
    outcome: { success: true, rankedUp, parentArtId: parent.id, newArtId, rankIndex: finalRank },
    narrative: `${cal} ${year}년 ${seasonText}, ${fullName(creator)}이(가) '${parent.name}'의 이치를 승화해 ${rankedUp ? `한 단계 격상된 ${REALM_NAMES[finalRank]}급 절학` : `더욱 정교해진 ${REALM_NAMES[finalRank]}급`} '${newArt.name}'을(를) 완성했다.`
  });

  return { ok: true, success: true, rankedUp, preview, newArt, log };
}

export function teachArtToDisciple(state, charId, artId) {
  const sect = getPlayerSect(state);
  const char = state.characters?.[charId];
  const art = state.martialArts?.[artId];

  if (!sect || !char || !art || char.sectId !== sect.id || char.crippled) {
    return { ok: false, reason: "전수 대상 제자 또는 비급이 올바르지 않습니다." };
  }
  if (!sect.ownedArtIds.includes(artId)) return { ok: false, reason: "문파 장경각에 없는 비급입니다." };
  if (char.learnedArts?.[artId]) return { ok: false, reason: "이미 익힌 무공입니다." };

  const equippedCount = Object.values(char.learnedArts || {}).filter((x) => x.equipped).length;
  char.learnedArts[artId] = { mastery: 10, equipped: equippedCount < 3, awakened: false };
  if (!char.primaryArtId && equippedCount < 3) char.primaryArtId = artId;
  char.loyalty = clamp((char.loyalty ?? 70) + 5, 0, 100);

  if (art.rankIndex >= 2) {
    triggerFavoritismJealousy(state, sect, char, `상급 비급 '${art.name}' 전수`);
  }
  return { ok: true, charName: fullName(char), artName: art.name, isForbidden: Boolean(art.isForbidden) };
}

export function assignLegacyMentor(state, charId, legacyId) {
  const sect = getPlayerSect(state);
  const char = state.characters?.[charId];
  const legacy = legacyId ? state.legacies?.[legacyId] : null;
  if (!sect || !char || char.sectId !== sect.id) return { ok: false, reason: "대상 제자를 찾을 수 없습니다." };
  if (legacyId && (!legacy || legacy.sectId !== sect.id)) return { ok: false, reason: "본 문파에 귀속된 유산이 아닙니다." };
  char.mentorLegacyId = legacyId || null;
  return { ok: true, charName: fullName(char), legacyId: char.mentorLegacyId };
}

// =========================================================
// 12. 플레이어 능동 외교 (중립 진영 외교 파장 방패 · 밀정 처형 시 공석 복구)
// =========================================================
function applyRelationRipple(state, playerSect, targetSect, delta) {
  const alignRule = getAlignmentRule(playerSect);
  const stewardMult = delta > 0 && hasActivePosition(state, playerSect, "steward") ? 1.2 : 1.0;
  const effDelta = Math.round(delta * stewardMult);
  playerSect.relations[targetSect.id] = clamp((playerSect.relations[targetSect.id] || 0) + effDelta, -100, 100);
  targetSect.relations[playerSect.id] = clamp((targetSect.relations[playerSect.id] || 0) + effDelta, -100, 100);

  for (const [otherId, score] of Object.entries(targetSect.relations || {})) {
    if (otherId === playerSect.id) continue;
    const other = state.sects?.[otherId];
    if (!other || other.status !== "active") continue;

    if (score >= 70) {
      const ripple = Math.round(effDelta * 0.35);
      if (alignRule.neutralDipShield && ripple < 0) continue;
      playerSect.relations[otherId] = clamp((playerSect.relations[otherId] || 0) + ripple, -100, 100);
      other.relations[playerSect.id] = clamp((other.relations[playerSect.id] || 0) + ripple, -100, 100);
    } else if (score <= -70) {
      const ripple = -Math.round(effDelta * 0.35);
      // 중립 문파는 정파·사파 어느 쪽과 교류해도 반대 진영에서 음수 외교 파장을 받지 않음
      if (alignRule.neutralDipShield && ripple < 0) continue;
      playerSect.relations[otherId] = clamp((playerSect.relations[otherId] || 0) + ripple, -100, 100);
      other.relations[playerSect.id] = clamp((other.relations[playerSect.id] || 0) + ripple, -100, 100);
    }
  }
}

export function sendDiplomaticGift(state, targetSectId, silverCost = 120) {
  const sect = getPlayerSect(state);
  const target = state.sects?.[targetSectId];
  if (sect?.seclusionLock) return { ok: false, reason: "문파 봉문 중에는 대외 사신을 보낼 수 없습니다." };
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
  return { ok: true, targetName: target.name, gain, relationNow: sect.relations[target.id] };
}

export function proposeAlliance(state, targetSectId) {
  const sect = getPlayerSect(state);
  const target = state.sects?.[targetSectId];
  if (sect?.seclusionLock) return { ok: false, reason: "문파 봉문 중에는 혈맹을 체결할 수 없습니다." };
  if (!sect || !target || target.status !== "active" || target.isPlayer) return { ok: false, reason: "동맹을 제안할 수 있는 세력이 아닙니다." };
  const rel = sect.relations[target.id] || 0;
  if (sect.pacts?.[target.id] === "alliance") return { ok: false, reason: "이미 혈맹·세교 관계입니다." };
  if (rel < 45) return { ok: false, reason: `혈맹 체결에는 우호도 45 이상이 필요합니다 (현재 ${rel}).` };
  if ((sect.resources.silver || 0) < 160) return { ok: false, reason: "맹약 예식에 은자 160냥이 필요합니다." };

  sect.resources.silver -= 160;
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
    narrative: `${getCal(state)} ${state.meta.worldYear}년 ${SEASONS[state.meta.season] || ""}, ${sect.name}과(와) ${target.name}이(가) 세교의 혈맹을 맺고 환란을 함께하기로 약조했다.`
  });
  return { ok: true, targetName: target.name, log };
}

export function requestJointTraining(state, targetSectId) {
  const sect = getPlayerSect(state);
  const target = state.sects?.[targetSectId];
  if (sect?.seclusionLock) return { ok: false, reason: "문파 봉문 중에는 합동 수련을 열 수 없습니다." };
  if (!sect || !target || target.status !== "active" || target.isPlayer) return { ok: false, reason: "합동 수련을 요청할 세력이 아닙니다." };
  if ((sect.relations[target.id] || 0) < 30) return { ok: false, reason: "합동 수련은 우호도 30 이상인 세력에만 요청할 수 있습니다." };
  if (sect.lastJointTrainingYear === state.meta.worldYear) return { ok: false, reason: "합동 수련은 1년에 한 번만 진행할 수 있습니다." };
  if ((sect.resources.silver || 0) < 70) return { ok: false, reason: "교류 비용(70냥)이 부족합니다." };

  sect.resources.silver -= 70;
  sect.lastJointTrainingYear = state.meta.worldYear;
  applyRelationRipple(state, sect, target, 8);

  const myMembers = Object.values(state.characters || {}).filter((c) => c.sectId === sect.id && c.status === "active" && !c.crippled);
  const theirMembers = Object.values(state.characters || {}).filter((c) => c.sectId === target.id && c.status === "active" && !c.crippled);
  for (const c of [...myMembers, ...theirMembers]) {
    c.realm.exp = Number(clamp((c.realm.exp || 0) + 1.5, 0, 100).toFixed(2));
    for (const info of Object.values(c.learnedArts || {})) {
      if (info.equipped && info.mastery < 100) info.mastery = clamp(info.mastery + 2, 0, 100);
    }
  }

  let dialogueEnlightenment = null;
  if (myMembers.length > 0 && theirMembers.length > 0) {
    if (Math.random() < 0.45) {
      const a = pick(myMembers);
      const b = pick(theirMembers);
      if (!a.bonds?.[b.id]) {
        const type = Math.random() < 0.25 ? "lover" : "sworn";
        const reason = type === "lover" ? `${target.name}과의 합동 수련 중 정이 싹튼 도려` : `${target.name}과의 합동 수련에서 의기투합한 지기`;
        setBond(a, b, type, type === "lover" ? 72 : 58, reason, true);
      }
    }
    if (Math.random() < 0.52) {
      const seeker = myMembers
        .slice()
        .sort((a, b) => Number((b.realm?.bottleneckTurns || 0) > 0) - Number((a.realm?.bottleneckTurns || 0) > 0) || (b.realm?.exp || 0) - (a.realm?.exp || 0))[0];
      const partner = theirMembers.slice().sort((a, b) => b.realm.rankIndex - a.realm.rankIndex)[0];
      if (seeker && partner) {
        dialogueEnlightenment = applyDialogueEnlightenment(state, {
          seeker,
          partner,
          sourceLabel: `${target.name} 합동 수련`,
          triggerOverride: `${target.name}과의 합동 수련 자리에서 ${fullName(partner)}과(와) 초식 원리를 주고받던 중`
        });
      }
    }
  }

  const log = pushLog(state, {
    type: "joint_training",
    importance: 2,
    refs: { sectIds: [sect.id, target.id] },
    narrative: `${getCal(state)} ${state.meta.worldYear}년 ${SEASONS[state.meta.season] || ""}, ${sect.name}과(와) ${target.name}의 문도들이 합동 수련을 열어 서로의 무학을 교류했다.`
  });
  return { ok: true, targetName: target.name, dialogueEnlightenment, log };
}

export function exchangeArtWithSect(state, targetSectId) {
  const sect = getPlayerSect(state);
  const target = state.sects?.[targetSectId];
  if (sect?.seclusionLock) return { ok: false, reason: "문파 봉문 중에는 비급 교환을 할 수 없습니다." };
  if (!sect || !target || target.status !== "active" || target.isPlayer) return { ok: false, reason: "비급을 교환할 수 있는 세력이 아닙니다." };
  if ((sect.relations[target.id] || 0) < 55) return { ok: false, reason: "장경각 비급 교환은 우호도 55 이상인 세력만 응합니다." };
  if (sect.lastExchangeYear === state.meta.worldYear) return { ok: false, reason: "비급 교환은 연 1회만 진행할 수 있습니다." };
  if ((sect.resources.silver || 0) < 180) return { ok: false, reason: "필사 및 예물 비용(180냥)이 부족합니다." };

  const theirOffer = (target.ownedArtIds || [])
    .map((id) => state.martialArts?.[id])
    .filter((a) => a && a.integrity === "intact" && !sect.ownedArtIds.includes(a.id))
    .sort((a, b) => a.rankIndex - b.rankIndex)[0];

  const myOffer = (sect.ownedArtIds || [])
    .map((id) => state.martialArts?.[id])
    .filter((a) => a && a.integrity === "intact" && !target.ownedArtIds.includes(a.id))
    .sort((a, b) => a.rankIndex - b.rankIndex)[0];

  if (!theirOffer) return { ok: false, reason: "상대 문파에 본 문파가 소장하지 않은 교환 가능 완본 비급이 없습니다." };

  sect.resources.silver -= 180;
  sect.lastExchangeYear = state.meta.worldYear;
  sect.ownedArtIds.push(theirOffer.id);
  if (myOffer) target.ownedArtIds.push(myOffer.id);
  applyRelationRipple(state, sect, target, 10);

  const log = pushLog(state, {
    type: "art_exchanged",
    importance: 3,
    refs: { sectIds: [sect.id, target.id], artIds: [theirOffer.id, myOffer?.id].filter(Boolean) },
    narrative: `${getCal(state)} ${state.meta.worldYear}년 ${SEASONS[state.meta.season] || ""}, ${sect.name}과(와) ${target.name}이(가) 장경각 비급 사본을 교환해 '${theirOffer.name}'이(가) 본 문파에 전해졌다.`
  });
  return { ok: true, gainedArtName: theirOffer.name, log };
}

export function sendExchangeStudent(state, charId, targetSectId) {
  const sect = getPlayerSect(state);
  const char = state.characters?.[charId];
  const target = state.sects?.[targetSectId];
  if (sect?.seclusionLock) return { ok: false, reason: "문파 봉문 중에는 제자 유학을 보낼 수 없습니다." };
  if (!sect || !char || !target || target.status !== "active" || target.isPlayer) {
    return { ok: false, reason: "유학을 보낼 제자 또는 대상 문파가 올바르지 않습니다." };
  }
  if (char.sectId !== sect.id || char.status !== "active" || char.crippled) {
    return { ok: false, reason: "활동 중인 본 문파 제자만 교환 유학을 보낼 수 있습니다." };
  }
  if ((sect.relations[target.id] || 0) < 35) return { ok: false, reason: "제자 교환 유학은 우호도 35 이상인 세력에만 보낼 수 있습니다." };
  if ((sect.resources.silver || 0) < 60) return { ok: false, reason: "유학 예물 및 여비(60냥)가 부족합니다." };

  sect.resources.silver -= 60;
  char.status = "roaming";
  char.activity = {
    type: "exchange",
    targetSectId: target.id,
    targetSectName: target.name,
    turnsLeft: 4,
    totalTurns: 4
  };
  applyRelationRipple(state, sect, target, 6);
  return { ok: true, charName: fullName(char), targetName: target.name };
}

export function proposeSectMarriage(state, charId, targetSectId) {
  const sect = getPlayerSect(state);
  const char = state.characters?.[charId];
  const target = state.sects?.[targetSectId];
  if (sect?.seclusionLock) return { ok: false, reason: "문파 봉문 중에는 문파 연혼을 진행할 수 없습니다." };
  if (!sect || !char || !target || target.status !== "active" || target.isPlayer) {
    return { ok: false, reason: "연혼 대상이 올바르지 않습니다." };
  }
  if (char.sectId !== sect.id || char.status !== "active") {
    return { ok: false, reason: "활동 중인 본 문파 인물을 선택해 주세요." };
  }
  const rel = sect.relations[target.id] || 0;
  const isAllied = sect.pacts?.[target.id] === "alliance";
  if (!isAllied && rel < 60) return { ok: false, reason: "문파 연혼은 혈맹이거나 우호도 60 이상일 때만 성사됩니다." };
  if ((sect.resources.silver || 0) < 180) return { ok: false, reason: "혼례 준비 비용(180냥)이 부족합니다." };

  const spouse = Object.values(state.characters || {})
    .filter((c) => c.sectId === target.id && c.status === "active")
    .sort((a, b) => b.realm.rankIndex - a.realm.rankIndex)[0];
  if (!spouse) return { ok: false, reason: "상대 문파에 혼례 가능한 활동 인물이 없습니다." };

  sect.resources.silver -= 180;
  setBond(char, spouse, "lover", 85, `${sect.name}과 ${target.name}의 세교 연혼으로 맺어진 도려`, true);
  applyRelationRipple(state, sect, target, 18);

  const pool = getPool(state);
  const year = state.meta.worldYear;
  const childId = nextId(state, "char");
  const orderList = ["ordinary", "average", "gifted", "prodigy", "genius", "century_genius"];
  const parentTalentIdx = Math.max(orderList.indexOf(getTalentInfo(char).id), orderList.indexOf(getTalentInfo(spouse).id));
  const childTalent = rollTalentGrade({ minGradeIdx: Math.max(1, parentTalentIdx - 1), sectTier: sect.tier, allowCentury: false });
  const childCon =
    (char.constitution && Math.random() < 0.34) ? structuredClone(char.constitution) :
    (spouse.constitution && Math.random() < 0.34) ? structuredClone(spouse.constitution) :
    rollConstitutionForSect(state, sect, { chance: 0.10, affinityRatio: 0.75 });

  const starterArtId = sect.ownedArtIds[0] || null;
  const absGen = typeof char.absGen === "number" ? char.absGen + 1 : 1;
  const joinOrder = sect.nextJoinOrder || 1;
  sect.nextJoinOrder = joinOrder + 1;

  state.characters[childId] = {
    id: childId,
    familyName: sect.orgType === "세가" && sect.lineage?.surname ? sect.lineage.surname : char.familyName,
    givenName: pick(pool.givenSyllables) + pick(pool.givenSyllables),
    title: null,
    sectId: sect.id,
    origin: "명문연혼",
    role: "내문제자",
    status: "active",
    crippled: false,
    recruitType: "bloodline",
    absGen,
    joinOrder,
    loyalty: 95,
    masterId: char.id,
    activity: null,
    talentGrade: childTalent,
    talentTier: childTalent === "prodigy" || childTalent === "genius" ? "prodigy" : "normal",
    constitution: childCon,
    fortune: 35 + Math.floor(Math.random() * 60),
    ambition: 40 + Math.floor(Math.random() * 40),
    innerDemon: 0,
    winStreak: 0,
    gearIds: [],
    timeline: { birthYear: year - 12, joinYear: year, deathYear: null },
    family: { parentIds: [char.id, spouse.id], childrenIds: [] },
    realm: { rankIndex: 0, exp: 5, bottleneck: false, bottleneckTurns: 0, seclusionBonus: 0, limitBreakCount: 0 },
    stats: { physique: 56 + Math.floor(Math.random() * 18), insight: 60 + Math.floor(Math.random() * 20), mind: 56 + Math.floor(Math.random() * 18), hp: 95, maxHp: 95 },
    agingDecay: 0,
    feats: { duelsWon: 0, commissionsDone: 0, nemesisKilled: 0 },
    traits: ["명문혈통", getTalentInfo({ talentGrade: childTalent }).name],
    learnedArts: starterArtId ? { [starterArtId]: { mastery: 12, equipped: true, awakened: false } } : {},
    primaryArtId: starterArtId,
    bonds: { [char.id]: { type: "respect", score: 85, reason: "무학을 전해 준 친부모이자 사부" } },
    enlightenmentLogs: [],
    mentorLegacyId: null
  };

  sect.resources.reputation += 12;
  syncHistoryScore(state, sect);
  const log = pushLog(state, {
    type: "sect_marriage",
    importance: 3,
    refs: { sectIds: [sect.id, target.id], charIds: [char.id, spouse.id, childId] },
    narrative: `${getCal(state)} ${year}년 ${SEASONS[state.meta.season] || ""}, ${sect.name}의 ${fullName(char)}과(와) ${target.name}의 ${fullName(spouse)}이(가) 세교 연혼을 맺어 양가의 혈통을 이은 ${getTalentInfo(state.characters[childId]).name} 후계 ${fullName(state.characters[childId])}이(가) 문하에 들어왔다.`
  });
  return { ok: true, child: state.characters[childId], spouseName: fullName(spouse), log };
}

export function infiltrateSectForArt(state, charId, targetSectId) {
  const sect = getPlayerSect(state);
  const spy = state.characters?.[charId];
  const target = state.sects?.[targetSectId];
  if (sect?.seclusionLock) return { ok: false, reason: "문파 봉문 중에는 밀정을 보낼 수 없습니다." };
  if (!sect || !spy || !target || target.status !== "active" || target.isPlayer) {
    return { ok: false, reason: "밀정을 보낼 수 있는 세력이 아닙니다." };
  }
  if (spy.sectId !== sect.id || spy.status !== "active" || spy.crippled) {
    return { ok: false, reason: "활동 중인 건강한 본 문파 제자를 선택해야 합니다." };
  }
  if ((sect.resources.silver || 0) < 90) return { ok: false, reason: "잠입 공작금(90냥)이 부족합니다." };

  const stealable = (target.ownedArtIds || [])
    .map((id) => state.martialArts?.[id])
    .filter((a) => a && a.integrity !== "lost" && !sect.ownedArtIds.includes(a.id));
  if (stealable.length === 0) return { ok: false, reason: "상대 장경각에 빼돌릴 만한 새로운 비급이 없습니다." };

  sect.resources.silver -= 90;
  const usedIntel = (sect.resources.intel || 0) >= 2;
  if (usedIntel) sect.resources.intel -= 2;

  const hasStealth = Object.entries(spy.learnedArts || {}).some(
    ([id, info]) => info.equipped && ["경공", "암기술", "보법"].includes(state.martialArts?.[id]?.category)
  );
  const con = getConstitutionInfo(spy);
  const sapaBonus = sect.alignment === "사파" ? 0.10 : 0;
  const chance = clamp(
    0.26 + (spy.realm.rankIndex || 0) * 0.06 + (hasStealth ? 0.16 : 0) + (usedIntel ? 0.14 : 0) + (con?.id === "spirit_eye" ? 0.10 : 0) + sapaBonus - (target.tier || 0) * 0.07,
    0.10,
    0.82
  );

  const year = state.meta.worldYear;
  const cal = getCal(state);
  const seasonText = SEASONS[state.meta.season] || "";

  if (Math.random() < chance) {
    const stolen = pick(stealable);
    sect.ownedArtIds.push(stolen.id);
    const log = pushLog(state, {
      type: "espionage_success",
      importance: 3,
      refs: { sectIds: [sect.id, target.id], charIds: [spy.id], artIds: [stolen.id] },
      narrative: `${cal} ${year}년 ${seasonText}, ${sect.name}의 ${fullName(spy)}이(가) 야음을 틈타 ${target.name} 장경각에 잠입해 '${stolen.name}'의 필사본을 빼돌리는 데 성공했다.`
    });
    return { ok: true, success: true, stolenArtName: stolen.name, log };
  }

  sect.relations[target.id] = -100;
  target.relations[sect.id] = -100;
  if (sect.alignment === "정파") {
    sect.resources.reputation = Math.max(0, sect.resources.reputation - 18);
    syncHistoryScore(state, sect);
  }
  const executed = Math.random() < 0.35;
  if (executed) {
    spy.status = "dead";
    spy.activity = null;
    spy.timeline.deathYear = year;
    syncSectLeaderVacancy(state, sect.id, {
      formerLeaderId: spy.id,
      formerLeaderName: fullName(spy),
      reason: "잠입 중 처형"
    });
  } else {
    spy.stats.hp = Math.max(8, Math.round(spy.stats.maxHp * 0.2));
    spy.status = "injured";
  }

  const log = pushLog(state, {
    type: "espionage_failed",
    importance: 3,
    refs: { sectIds: [sect.id, target.id], charIds: [spy.id] },
    narrative: executed
      ? `${cal} ${year}년 ${seasonText}, ${target.name} 장경각에 잠입했던 ${sect.name}의 ${fullName(spy)}이(가) 발각되어 현장에서 처형당하며 양 문파가 불구대천의 혈원이 되었다.`
      : `${cal} ${year}년 ${seasonText}, ${target.name} 장경각 잠입이 들통나 ${fullName(spy)}이(가) 중상을 입고 도주했으며 양 문파가 영구 혈원이 되었다.`
  });
  return { ok: true, success: false, executed, log };
}

export function requestVassalage(state, suzerainSectId) {
  const sect = getPlayerSect(state);
  const suzerain = state.sects?.[suzerainSectId];
  if (sect?.seclusionLock) return { ok: false, reason: "문파 봉문 중에는 산하 의탁을 요청할 수 없습니다." };
  if (!sect || !suzerain || suzerain.status !== "active" || suzerain.isPlayer) return { ok: false, reason: "산하 의탁할 수 있는 세력이 아닙니다." };
  if (sect.suzerainId) return { ok: false, reason: "이미 다른 종주 세력의 산하에 의탁 중입니다." };
  if ((suzerain.tier || 0) < (sect.tier || 0) + 2) return { ok: false, reason: "본 문파보다 위상이 2단계 이상 높은 대세력에만 의탁할 수 있습니다." };
  if ((sect.relations[suzerain.id] || 0) < 0) return { ok: false, reason: "우호도가 0 이상이어야 산하 의탁을 받아들입니다." };

  sect.suzerainId = suzerain.id;
  suzerain.vassalIds = suzerain.vassalIds || [];
  if (!suzerain.vassalIds.includes(sect.id)) suzerain.vassalIds.push(sect.id);
  applyRelationRipple(state, sect, suzerain, 22);

  const log = pushLog(state, {
    type: "vassal_pledged",
    importance: 3,
    refs: { sectIds: [sect.id, suzerain.id] },
    narrative: `${getCal(state)} ${state.meta.worldYear}년 ${SEASONS[state.meta.season] || ""}, ${sect.name}이(가) ${suzerain.name}의 산하에 의탁해 공납을 바치고 보호를 약조받았다.`
  });
  return { ok: true, suzerainName: suzerain.name, log };
}

export function declareIndependence(state) {
  const sect = getPlayerSect(state);
  if (!sect || !sect.suzerainId) return { ok: false, reason: "현재 의탁 중인 종주 문파가 없습니다." };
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
    narrative: `${getCal(state)} ${state.meta.worldYear}년 ${SEASONS[state.meta.season] || ""}, ${sect.name}이(가) ${suzerain ? suzerain.name + "의 산하에서 벗어나" : "종속을 끊고"} 독립을 선포했다.`
  });
  return { ok: true, formerName: suzerain?.name || "구 종주", log };
}

export function resolveDiplomacyRequest(state, choice) {
  const req = state.world.pendingDiplomacy;
  const playerSect = getPlayerSect(state);
  if (!req || !playerSect) return { ok: false, reason: "대기 중인 외교 요청이 없습니다." };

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
    if (Math.random() < chance) {
      sectA.relations[sectB.id] = clamp((sectA.relations[sectB.id] || -70) + 38, -100, 100);
      sectB.relations[sectA.id] = clamp((sectB.relations[sectA.id] || -70) + 38, -100, 100);
      applyRelationRipple(state, playerSect, sectA, 15);
      applyRelationRipple(state, playerSect, sectB, 15);
      playerSect.resources.reputation += Math.round(25 * getAlignmentRule(playerSect).repGainMult);
      syncHistoryScore(state, playerSect);
      const log = pushLog(state, {
        type: "diplomacy_mediated",
        importance: 3,
        refs: { sectIds: [playerSect.id, sectA.id, sectB.id] },
        narrative: `${cal} ${year}년 ${seasonText}, ${playerSect.name}의 중재로 ${sectA.name}과(와) ${sectB.name}의 전면 혈전이 극적으로 무마되었다.`
      });
      return { ok: true, log };
    }
    const warRes = simulateSectWar(state, sectA.id, sectB.id);
    return { ok: true, log: warRes.log, warResult: warRes, reason: "중재가 결렬되어 전쟁이 발발했습니다." };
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
      playerSect.resources.silver += 150;
      playerSect.resources.reputation += 22;
      syncHistoryScore(state, playerSect);
    }
    return { ok: true, log: warRes.log, warResult: warRes };
  }

  const warRes = simulateSectWar(state, sectA.id, sectB.id);
  return { ok: true, log: warRes.log, warResult: warRes };
}

// =========================================================
// 13. 문파 내 · 타 문파 돌발 사건 (정파 배신자 수용 평판 반영)
// =========================================================
export function resolveSectEvent(state, choiceKey) {
  const ev = state.world.pendingSectEvent;
  const sect = getPlayerSect(state);
  if (!ev || !sect) return { ok: false, reason: "처리할 문파 사건이 없습니다." };

  state.world.pendingSectEvent = null;
  const year = state.meta.worldYear;
  const cal = getCal(state);
  const seasonText = SEASONS[state.meta.season] || "";
  const targetSect = ev.targetSectId ? state.sects?.[ev.targetSectId] : null;
  const charA = ev.charAId ? state.characters?.[ev.charAId] : null;
  const charB = ev.charBId ? state.characters?.[ev.charBId] : null;

  if (ev.type === "sect_infighting" && charA && charB) {
    if (choiceKey === "punish") {
      charA.loyalty = clamp((charA.loyalty ?? 60) - 10, 0, 100);
      charB.loyalty = clamp((charB.loyalty ?? 60) + 6, 0, 100);
      const log = pushLog(state, {
        type: "sect_event_resolved",
        importance: 2,
        refs: { sectIds: [sect.id], charIds: [charA.id, charB.id] },
        narrative: `${cal} ${year}년 ${seasonText}, 연무장 하극상 사건에서 ${fullName(charA)}에게 엄벌을 내려 문규를 세웠다.`
      });
      return { ok: true, log };
    }
    if (choiceKey === "mediate") {
      charA.loyalty = clamp((charA.loyalty ?? 60) + 4, 0, 100);
      charB.loyalty = clamp((charB.loyalty ?? 60) + 4, 0, 100);
      delete charA.bonds?.[charB.id];
      const log = pushLog(state, {
        type: "sect_event_resolved",
        importance: 2,
        refs: { sectIds: [sect.id], charIds: [charA.id, charB.id] },
        narrative: `${cal} ${year}년 ${seasonText}, 수장의 중재로 ${fullName(charA)}과(와) ${fullName(charB)}이(가) 앙금을 털어냈다.`
      });
      return { ok: true, log };
    }
    charA.realm.exp = Number(clamp((charA.realm.exp || 0) + 1.0, 0, 100).toFixed(2));
    charB.realm.exp = Number(clamp((charB.realm.exp || 0) + 1.0, 0, 100).toFixed(2));
    charA.stats.hp = Math.max(20, charA.stats.hp - 25);
    charB.stats.hp = Math.max(20, charB.stats.hp - 25);
    const log = pushLog(state, {
      type: "sect_event_resolved",
      importance: 2,
      refs: { sectIds: [sect.id], charIds: [charA.id, charB.id] },
      narrative: `${cal} ${year}년 ${seasonText}, ${fullName(charA)}과(와) ${fullName(charB)}의 사적 대련을 묵인해 둘 다 상처를 입었으나 실전 감각을 다졌다.`
    });
    return { ok: true, log };
  }

  if (ev.type === "tavern_brawl" && targetSect && charA) {
    if (choiceKey === "apologize") {
      charA.loyalty = clamp((charA.loyalty ?? 65) - 12, 0, 100);
      applyRelationRipple(state, sect, targetSect, 12);
      const log = pushLog(state, {
        type: "sect_event_resolved",
        importance: 2,
        refs: { sectIds: [sect.id, targetSect.id], charIds: [charA.id] },
        narrative: `${cal} ${year}년 ${seasonText}, 객잔 시비를 일으킨 ${fullName(charA)}을(를) 꾸짖고 ${targetSect.name}에 정중히 사과해 갈등을 덮었다.`
      });
      return { ok: true, log };
    }
    charA.loyalty = clamp((charA.loyalty ?? 65) + 12, 0, 100);
    sect.resources.reputation += 5;
    applyRelationRipple(state, sect, targetSect, -20);
    syncHistoryScore(state, sect);
    const log = pushLog(state, {
      type: "sect_event_resolved",
      importance: 2,
      refs: { sectIds: [sect.id, targetSect.id], charIds: [charA.id] },
      narrative: `${cal} ${year}년 ${seasonText}, ${sect.name}이(가) 제자 ${fullName(charA)}을(를) 두둔하고 나서며 ${targetSect.name}과의 사이에 깊은 골이 파였다.`
    });
    return { ok: true, log };
  }

  if (ev.type === "banquet_invite" && targetSect) {
    if (choiceKey === "attend") {
      if ((sect.resources.silver || 0) < 60) return { ok: false, reason: "연회 예물(60냥)이 부족합니다." };
      sect.resources.silver -= 60;
      sect.resources.reputation += 6;
      sect.resources.intel = (sect.resources.intel || 0) + 2;
      applyRelationRipple(state, sect, targetSect, 18);
      syncHistoryScore(state, sect);

      let dialogueEnlightenment = null;
      const myGuest = Object.values(state.characters || {})
        .filter((c) => c.sectId === sect.id && c.status === "active" && !c.crippled)
        .sort((a, b) => b.realm.rankIndex - a.realm.rankIndex)[0];
      const hostMaster = Object.values(state.characters || {})
        .filter((c) => c.sectId === targetSect.id && c.status === "active" && !c.crippled)
        .sort((a, b) => b.realm.rankIndex - a.realm.rankIndex)[0];
      if (myGuest && hostMaster && Math.random() < 0.40) {
        dialogueEnlightenment = applyDialogueEnlightenment(state, {
          seeker: myGuest,
          partner: hostMaster,
          sourceLabel: `${targetSect.name} 연회`,
          triggerOverride: `${targetSect.name} 연회에서 ${fullName(hostMaster)}과(와) 술잔을 기울이며 무학을 논하던 중`
        });
      }

      const log = pushLog(state, {
        type: "sect_event_resolved",
        importance: 2,
        refs: { sectIds: [sect.id, targetSect.id] },
        narrative: `${cal} ${year}년 ${seasonText}, ${targetSect.name}의 연회에 참석해 교분을 다지고 강호의 소문(정보+2)을 수집했다.`
      });
      return { ok: true, dialogueEnlightenment, log };
    }
    applyRelationRipple(state, sect, targetSect, -6);
    const log = pushLog(state, {
      type: "sect_event_resolved",
      importance: 1,
      refs: { sectIds: [sect.id, targetSect.id] },
      narrative: `${cal} ${year}년 ${seasonText}, 문파 내정에 집중하기 위해 ${targetSect.name}의 연회 초청을 정중히 사양했다.`
    });
    return { ok: true, log };
  }

  if (ev.type === "defector_asylum" && targetSect) {
    if (choiceKey === "accept") {
      applyRelationRipple(state, sect, targetSect, -65);
      if (sect.alignment === "정파") {
        sect.resources.reputation = Math.max(0, sect.resources.reputation - 14);
        for (const other of Object.values(state.sects || {})) {
          if (!other.isPlayer && other.status === "active" && other.alignment === "정파") {
            sect.relations[other.id] = clamp((sect.relations[other.id] || 0) - 8, -100, 100);
            other.relations[sect.id] = clamp((other.relations[sect.id] || 0) - 8, -100, 100);
          }
        }
      }
      const artId = (targetSect.ownedArtIds || []).find((id) => state.martialArts?.[id] && !sect.ownedArtIds.includes(id));
      if (artId) sect.ownedArtIds.push(artId);
      const pool = getPool(state);
      const id = nextId(state, "char");
      const order = sect.nextJoinOrder || 1;
      sect.nextJoinOrder = order + 1;
      state.characters[id] = {
        id,
        familyName: pick(pool.commonSurnames),
        givenName: pick(pool.givenSyllables) + pick(pool.givenSyllables),
        title: null,
        sectId: sect.id,
        origin: `${targetSect.name} 투항`,
        role: "객경",
        status: "active",
        crippled: false,
        recruitType: "guest",
        absGen: null,
        joinOrder: order,
        loyalty: 52,
        masterId: null,
        activity: null,
        talentGrade: rollTalentGrade({ minGradeIdx: 1 }),
        talentTier: "normal",
        constitution: null,
        fortune: 45,
        ambition: 72,
        innerDemon: 10,
        winStreak: 0,
        gearIds: [],
        timeline: { birthYear: year - 26, joinYear: year, deathYear: null },
        family: { parentIds: [], childrenIds: [] },
        realm: { rankIndex: Math.min(2, (targetSect.tier || 0) + 1), exp: 15, bottleneck: false, bottleneckTurns: 0, seclusionBonus: 0, limitBreakCount: 0 },
        stats: { physique: 62, insight: 64, mind: 55, hp: 100, maxHp: 100 },
        agingDecay: 0,
        feats: { duelsWon: 0, commissionsDone: 0, nemesisKilled: 0 },
        traits: ["배신전력", "실리주의"],
        learnedArts: artId ? { [artId]: { mastery: 50, equipped: true, awakened: false } } : {},
        primaryArtId: artId || null,
        bonds: {},
        enlightenmentLogs: [],
        mentorLegacyId: null
      };
      syncHistoryScore(state, sect);

      const log = pushLog(state, {
        type: "defector_accepted",
        importance: 3,
        refs: { sectIds: [sect.id, targetSect.id], charIds: [id], artIds: artId ? [artId] : [] },
        narrative: `${cal} ${year}년 ${seasonText}, ${targetSect.name}에서 도망쳐 온 투항자 ${fullName(state.characters[id])}을(를) 수용해 객경과 비급을 얻었으나 ${targetSect.name}과(와) 깊은 원한이 맺혔다.`
      });
      return { ok: true, log };
    }
    sect.resources.silver += 95;
    sect.resources.reputation += Math.round(7 * getAlignmentRule(sect).repGainMult);
    applyRelationRipple(state, sect, targetSect, 24);
    syncHistoryScore(state, sect);
    const log = pushLog(state, {
      type: "defector_extradited",
      importance: 2,
      refs: { sectIds: [sect.id, targetSect.id] },
      narrative: `${cal} ${year}년 ${seasonText}, ${targetSect.name}의 배신자를 산문 밖에서 포박해 인도하며 두터운 사례(은자 95냥)와 신뢰를 얻었다.`
    });
    return { ok: true, log };
  }

  return { ok: true, log: null };
}

// =========================================================
// 14. 턴 종료 시 플레이어 문파 일괄 정산 (개편 경제 · 정사마 심마/충성 · 공석 감시)
// =========================================================
export function processPlayerSectTurn(state, discipleFocusMap = {}) {
  const sect = getPlayerSect(state);
  if (!sect || sect.status !== "active") return null;

  const year = state.meta.worldYear;
  const cal = getCal(state);
  const seasonText = SEASONS[state.meta.season] || "";
  const policy = sect.policy || "balanced";
  const alignRule = getAlignmentRule(sect);
  const dialogueEnlightenments = [];

  if (state.meta.season === 1) {
    if (sect.seclusionLock) {
      if (year >= sect.seclusionLock.endsYear) {
        endSectSeclusionLock(state, true);
      } else {
        const decay = Math.max(4, Math.round((sect.resources.reputation || 0) * 0.08));
        sect.resources.reputation = Math.max(0, (sect.resources.reputation || 0) - decay);
      }
    } else if ((sect.resources.reputation || 0) > 80) {
      const decay = Math.max(2, Math.round((sect.resources.reputation - 80) * 0.04));
      sect.resources.reputation = Math.max(80, sect.resources.reputation - decay);
    }
  }

  const members = Object.values(state.characters || {}).filter(
    (c) => c.sectId === sect.id && c.status !== "dead"
  );

  const hasEnforcer = hasActivePosition(state, sect, "enforcer");
  for (const m of members) {
    // 정사마 심마 자연 진정 (정파 2배 속도)
    if ((m.innerDemon || 0) > 0 && m.status !== "secluded") {
      const natDrop = Math.round(1.5 * alignRule.demonDecayMult);
      if (natDrop > 0 && Math.random() < 0.65) {
        m.innerDemon = Math.max(0, m.innerDemon - natDrop);
      }
    }

    const con = getConstitutionInfo(m);
    if (con && !con.awakened) {
      if (con.id === "yang_block") {
        m.stats.hp = Math.max(15, m.stats.hp - 7);
      } else if (con.id === "yin_block") {
        const age = getAge(state, m);
        if (age >= 25 && Math.random() < (age >= 30 ? 0.14 : 0.06)) {
          m.status = "dead";
          m.activity = null;
          m.timeline.deathYear = year;
          syncSectLeaderVacancy(state, sect.id, {
            formerLeaderId: m.id,
            formerLeaderName: fullName(m),
            reason: "구음절맥 요절"
          });
          pushLog(state, {
            type: "yin_block_death",
            importance: 3,
            refs: { sectIds: [sect.id], charIds: [m.id] },
            narrative: `${cal} ${year}년 ${seasonText}, 끝내 구음절맥을 타통하지 못한 ${sect.name}의 ${fullName(m)}이(가) 음기에 잠식되어 향년 ${age}세로 요절했다.`
          });
          continue;
        }
      }
    }

    if ((m.innerDemon || 0) >= 85 && m.status === "active" && Math.random() < (hasEnforcer ? 0.12 : 0.25)) {
      m.stats.hp = Math.max(8, Math.round(m.stats.maxHp * 0.28));
      m.status = "injured";
      m.innerDemon = Math.max(50, m.innerDemon - 20);
      pushLog(state, {
        type: "inner_demon_rampage",
        importance: 3,
        refs: { sectIds: [sect.id], charIds: [m.id] },
        narrative: `${cal} ${year}년 ${seasonText}, 극에 달한 심마를 견디지 못한 ${sect.name}의 ${fullName(m)}이(가) 주화입마 광증을 일으켜 중상을 입고 쓰러졌다.`
      });
    }
  }

  const aliveNow = members.filter((m) => m.status !== "dead");

  // 2) 유람 · 타 문파 유학 · 폐관수련 턴 진행
  for (const m of aliveNow) {
    if (!m.activity || (m.status !== "roaming" && m.status !== "secluded")) continue;
    m.activity.turnsLeft -= 1;

    if (m.status === "secluded") {
      const con = getConstitutionInfo(m);
      const lockBoost = sect.seclusionLock ? 1.3 : 1.0;
      const secGain = (con?.id === "dao_embryo" ? 2.4 : 1.5) * lockBoost;
      m.realm.exp = Number(clamp((m.realm.exp || 0) + secGain, 0, 100).toFixed(2));
      if ((m.innerDemon || 0) > 0) {
        const drop = Math.round((con?.id === "dao_embryo" ? 8 : 5) * alignRule.demonDecayMult);
        m.innerDemon = Math.max(0, m.innerDemon - Math.max(3, drop));
      }
    }

    if (m.activity.turnsLeft <= 0) {
      const total = m.activity.totalTurns || 4;
      const act = m.activity;
      m.status = "active";
      m.activity = null;

      if (act.type === "seclusion") {
        const con = getConstitutionInfo(m);
        const prevDemon = m.innerDemon || 0;
        const demonDrop = Math.round((12 + total * 4) * alignRule.demonDecayMult);
        m.innerDemon = Math.max(0, prevDemon - demonDrop);
        const cleansedDemon = prevDemon >= 35 && m.innerDemon < 15;

        const rawBonus =
          (0.06 + total * 0.015) * (con?.id === "dao_embryo" ? 1.45 : 1.0) +
          (cleansedDemon ? 0.07 : 0);
        const bonus = Number(clamp(rawBonus, 0.08, 0.28).toFixed(3));
        m.realm.seclusionBonus = Math.max(m.realm.seclusionBonus || 0, bonus);
        m.realm.bottleneckTurns = Math.max(0, (m.realm.bottleneckTurns || 0) - Math.ceil(total / 2));
        if (m.realm.bottleneckTurns === 0) m.realm.bottleneck = false;

        const demonNote = cleansedDemon ? " 묵었던 심마를 완전히 씻어내는 돈오까지 얻었다!" : "";
        pushLog(state, {
          type: "seclusion_complete",
          importance: cleansedDemon ? 3 : 2,
          refs: { sectIds: [sect.id], charIds: [m.id] },
          narrative: `${cal} ${year}년 ${seasonText}, ${fullName(m)}이(가) ${total}분기 폐관수련을 마치고 출관해 돌파 깨달음(+${Math.round(bonus * 100)}%)을 품었다.${demonNote}`
        });
      } else if (act.type === "exchange") {
        const enl = resolveExchangeReturn(state, sect, m, act);
        if (enl) dialogueEnlightenments.push(enl);
      } else {
        const enl = resolveRoamingReturn(state, sect, m, total);
        if (enl) dialogueEnlightenments.push(enl);
      }
    }
  }

  // 3) 개편 경제 정산 (표국 대폭 상향 · 유지비 합리화)
  const econ = getSectEconomyBreakdown(state, sect);
  if (econ.suzerainTributeOut > 0 && sect.suzerainId && state.sects?.[sect.suzerainId]?.status === "active") {
    state.sects[sect.suzerainId].resources.silver += econ.suzerainTributeOut;
  }

  const wentDeficit = (sect.resources.silver || 0) + econ.netSilver < 0;
  sect.resources.silver = Math.max(0, (sect.resources.silver || 0) + econ.netSilver);

  if (policy === "mercantile" && state.meta.season === 1) {
    for (const other of Object.values(state.sects || {})) {
      if (!other.isPlayer && other.status === "active" && other.alignment === "정파") {
        sect.relations[other.id] = clamp((sect.relations[other.id] || 0) - 3, -100, 100);
        other.relations[sect.id] = clamp((other.relations[sect.id] || 0) - 3, -100, 100);
      }
    }
  }

  const apothecaryLv = Number(sect.facilities?.apothecary) || 0;
  let herbsGained = 0;
  if (apothecaryLv >= 2 && Math.random() < apothecaryLv * 0.16) {
    herbsGained = 1;
    sect.resources.herbs = (sect.resources.herbs || 0) + 1;
  }

  // 4) 활동 제자 수련 · 회복
  const trainingResults = [];
  const awakenedArts = [];
  for (const m of aliveNow) {
    if (m.status !== "active" || m.crippled) continue;
    const focus = discipleFocusMap[m.id] || "balanced";
    const res = trainDisciple(state, m.id, { focus });
    if (res.ok) {
      trainingResults.push(res);
      if (res.newlyAwakenedArts?.length) awakenedArts.push(...res.newlyAwakenedArts);
    }
  }
  const recoveryResults = processRecovery(state, sect.id);

  // 5) 문파 내 인물 관계망 · 자연 사문/타문파 대화 깨달음 · 돌발 사건
  const naturalEnl = processNaturalBondsAndEvents(state, sect, aliveNow);
  if (naturalEnl) dialogueEnlightenments.push(naturalEnl);

  // 6) 정사마 충성도 및 이탈 · 배신 분파
  processLoyaltyAndBetrayal(state, sect, aliveNow, wentDeficit);

  // 7) 공석 장문인 최종 안전 점검 · 다음 분기 의뢰 갱신 · 역사 점수 동기화
  syncSectLeaderVacancy(state, sect.id);
  refreshCommissions(state);
  syncHistoryScore(state, sect);

  return {
    economy: { ...econ, herbsGained, wentDeficit },
    trainingResults,
    awakenedArts,
    dialogueEnlightenments,
    recoveryResults
  };
}

function resolveExchangeReturn(state, sect, char, act) {
  const year = state.meta.worldYear;
  const cal = getCal(state);
  const seasonText = SEASONS[state.meta.season] || "";
  const host = act.targetSectId ? state.sects?.[act.targetSectId] : null;

  char.realm.exp = Number(clamp((char.realm.exp || 0) + 2.5, 0, 100).toFixed(2));
  sect.resources.intel = (sect.resources.intel || 0) + 2;

  let extra = "";
  let dialogueEnl = null;
  if (host) {
    const hostPeers = Object.values(state.characters || {}).filter((c) => c.sectId === host.id && c.status === "active" && !c.crippled);
    const hostPeer = hostPeers.sort((a, b) => b.realm.rankIndex - a.realm.rankIndex)[0] || null;
    if (hostPeer && !char.bonds?.[hostPeer.id]) {
      const bType = Math.random() < 0.25 ? "lover" : "sworn";
      const reason = bType === "lover" ? `${host.name} 유학 시절 인연을 맺은 도려` : `${host.name} 유학 중 사귄 평생의 지기`;
      setBond(char, hostPeer, bType, bType === "lover" ? 75 : 62, reason, true);
      extra = ` ${host.name}의 ${fullName(hostPeer)}과(와) ${bType === "lover" ? "도려의 연" : "지기의 정"}을 맺었다.`;
    }
    const hostArt = (host.ownedArtIds || [])
      .map((id) => state.martialArts?.[id])
      .find((a) => a && a.rankIndex <= 2 && !a.isForbidden && !char.learnedArts?.[a.id]);
    if (hostArt && Math.random() < 0.45) {
      char.learnedArts[hostArt.id] = { mastery: 22, equipped: false, awakened: false };
      extra += ` 교류 중 '${hostArt.name}'의 초식 일부를 익혀 돌아왔다.`;
    }
    if (hostPeer && Math.random() < 0.55) {
      dialogueEnl = applyDialogueEnlightenment(state, {
        seeker: char,
        partner: hostPeer,
        sourceLabel: `${host.name} 교환 유학`,
        triggerOverride: `${host.name} 유학을 마치기 직전 ${fullName(hostPeer)}과(와) 마지막으로 무학을 논하던 중`
      });
    }
  }

  pushLog(state, {
    type: "exchange_return",
    importance: 2,
    refs: { sectIds: [sect.id, host?.id].filter(Boolean), charIds: [char.id] },
    narrative: `${cal} ${year}년 ${seasonText}, ${act.targetSectName || "우호 문파"} 유학을 마친 ${fullName(char)}이(가) 한층 넓어진 안목으로 귀환했다.${extra}`
  });

  return dialogueEnl;
}

function resolveRoamingReturn(state, sect, char, totalTurns) {
  const year = state.meta.worldYear;
  const cal = getCal(state);
  const seasonText = SEASONS[state.meta.season] || "";
  const name = fullName(char);
  const con = getConstitutionInfo(char);
  const alignRule = getAlignmentRule(sect);

  char.realm.exp = Number(clamp((char.realm.exp || 0) + totalTurns * 1.3, 0, 100).toFixed(2));
  char.feats = char.feats || { duelsWon: 0, commissionsDone: 0, nemesisKilled: 0 };
  char.feats.duelsWon += 1;
  sect.resources.intel = (sect.resources.intel || 0) + (alignRule.extraIntelOnAction ? 2 : 1);

  const roll = Math.random();
  let outcomeText = "강호 각지의 무인들과 검을 섞으며 견문을 넓히고 귀환했다.";
  let imp = 2;
  const artIds = [];
  let dialogueEnl = null;

  if (roll < 0.14 + (con?.id === "spirit_eye" ? 0.06 : 0)) {
    sect.resources.elixirs = (sect.resources.elixirs || 0) + 1;
    outcomeText = "깊은 협곡 비경에서 천지영약 1주를 얻는 기연을 누리고 귀환했다.";
    imp = 3;
  } else if (roll < 0.25) {
    const lostArts = Object.values(state.martialArts || {}).filter(
      (a) => a.integrity === "lost" && !sect.ownedArtIds.includes(a.id)
    );
    if (lostArts.length > 0) {
      const art = pick(lostArts);
      art.integrity = Math.random() < 0.4 ? "intact" : "fragmented";
      sect.ownedArtIds.push(art.id);
      char.learnedArts[art.id] = { mastery: 18, equipped: false, awakened: false };
      artIds.push(art.id);
      outcomeText = `폐허 속에서 실전되었던 비급 '${art.name}'(${art.integrity === "intact" ? "완본" : "잔결"})을(를) 찾아내 문파에 바쳤다.`;
      imp = 3;
    } else {
      sect.resources.reputation += 12;
      if (!char.title && char.realm.rankIndex >= 2) {
        const awarded = tryAwardJianghuTitle(state, char, "duel_streak");
        if (awarded) outcomeText = `강호 비무에서 이름을 떨쳐 '${awarded}' 별호를 얻고 금의환향했다.`;
      }
    }
  } else if (roll < 0.52) {
    const outs = Object.values(state.characters || {}).filter((c) => c.status === "active" && !c.crippled && c.sectId && c.sectId !== sect.id);
    if (outs.length > 0) {
      const other = pick(outs);
      const oSect = state.sects?.[other.sectId];
      const bRoll = Math.random();
      const bType = bRoll < 0.45 ? "sworn" : bRoll < 0.70 ? "lover" : "nemesis";
      const reason =
        bType === "sworn" ? `강호 유람 중 술잔을 나누며 의기투합한 ${oSect?.name || ""} 지기` :
        bType === "lover" ? `유람 길에 연모하게 된 ${oSect?.name || ""}의 도려` :
        `유람 중 객잔에서 칼을 맞대고 원한을 맺은 ${oSect?.name || ""} 적수`;
      setBond(char, other, bType, bType === "nemesis" ? -75 : 68, reason, true);
      outcomeText = `유람 중 ${oSect?.name || "타 문파"}의 ${fullName(other)}과(와) ${BOND_TYPE_LABELS[bType].label} 인연을 맺고 돌아왔다.`;

      if (bType !== "nemesis" && Math.random() < 0.50) {
        dialogueEnl = applyDialogueEnlightenment(state, {
          seeker: char,
          partner: other,
          sourceLabel: "강호 유람 객잔 논무",
          triggerOverride: `강호 유람 중 객잔에서 ${oSect ? oSect.name + "의 " : ""}${fullName(other)}과(와) 밤새 무학을 논하던 중`
        });
      }
    }
  } else if (roll > (con?.id === "martial_body" ? 0.72 : 0.85)) {
    char.stats.hp = Math.max(15, Math.round(char.stats.maxHp * 0.35));
    char.status = "injured";
    outcomeText = "정체불명의 강적과 혈투를 벌여 부상을 입었으나 값진 실전 경험을 안고 귀환했다.";
  }

  pushLog(state, {
    type: imp === 3 ? "serendipity_found" : "roaming_return",
    importance: imp,
    refs: { sectIds: [sect.id], charIds: [char.id], artIds },
    narrative: `${cal} ${year}년 ${seasonText}, 강호 유람을 마친 ${sect.name}의 ${name}이(가) ${outcomeText}`
  });

  return dialogueEnl;
}

function processNaturalBondsAndEvents(state, sect, aliveMembers) {
  const active = aliveMembers.filter((m) => m.status === "active" && !m.crippled);
  const hasEnforcer = hasActivePosition(state, sect, "enforcer");
  let naturalEnlightenment = null;

  if (active.length >= 2 && Math.random() < 0.14) {
    const a = pick(active);
    const b = pick(active.filter((x) => x.id !== a.id));
    if (a && b && !a.bonds?.[b.id]) {
      const sameGen = typeof a.absGen === "number" && a.absGen === b.absGen;
      const ageInverted =
        sameGen &&
        (a.joinOrder ?? 999) > (b.joinOrder ?? 999) &&
        getAge(state, a) >= getAge(state, b) + 6;

      if (ageInverted || getConstitutionInfo(a)?.id === "killing_star" || getConstitutionInfo(a)?.id === "poison_body") {
        setBond(a, b, "rival", -38, ageInverted ? "어린 사형 밑에 들어간 데 따른 은근한 자존심 갈등" : "기질 충돌로 빚어진 문파 내 불화", false);
      } else if (sameGen && a.masterId && a.masterId === b.masterId) {
        const bType = Math.random() < 0.18 ? "lover" : "sworn";
        setBond(a, b, bType, bType === "lover" ? 70 : 58, bType === "lover" ? "같은 사부 밑에서 수련하다 정이 든 동문 도려" : "동문수학하며 생사를 함께할 지기", true);
      }
    }
  }

  if (active.length >= 2 && Math.random() < 0.19) {
    const seekers = active
      .filter((m) => (m.realm?.bottleneckTurns || 0) > 0 || (m.realm?.exp || 0) >= 70 || Math.random() < 0.35)
      .sort((a, b) => Number((b.realm?.bottleneckTurns || 0) > 0) - Number((a.realm?.bottleneckTurns || 0) > 0) || (b.realm?.exp || 0) - (a.realm?.exp || 0));
    const seeker = seekers[0] || pick(active);

    const crossFriends = !sect.seclusionLock
      ? Object.entries(seeker.bonds || {})
          .filter(([, b]) => b.type === "sworn" || b.type === "lover" || b.type === "respect")
          .map(([oid]) => state.characters?.[oid])
          .filter((o) => o && o.status === "active" && !o.crippled && o.sectId !== sect.id)
      : [];

    let partner = null;
    if (crossFriends.length > 0 && Math.random() < 0.32) {
      partner = pick(crossFriends);
    } else {
      const sectMentors = aliveMembers.filter(
        (m) => m.id !== seeker.id && !m.crippled && m.status !== "roaming" && m.status !== "dead"
      );
      if (seeker.masterId && sectMentors.some((m) => m.id === seeker.masterId) && Math.random() < 0.45) {
        partner = state.characters[seeker.masterId];
      } else if (sectMentors.length > 0) {
        partner = pick(sectMentors);
      }
    }

    if (partner) {
      naturalEnlightenment = applyDialogueEnlightenment(state, {
        seeker,
        partner,
        sourceLabel: partner.sectId !== sect.id ? "타 문파 지기와의 서신·논무" : "사문 내 일상 문답"
      });
    }
  }

  if (state.world.pendingSectEvent || Math.random() > 0.15) return naturalEnlightenment;

  const rivalPair = active
    .map((a) => {
      const targetId = Object.keys(a.bonds || {}).find((id) => a.bonds[id].type === "rival" && active.some((x) => x.id === id));
      return targetId ? { a, b: state.characters[targetId] } : null;
    })
    .filter(Boolean)[0];

  if (rivalPair && Math.random() < (hasEnforcer ? 0.22 : 0.50)) {
    state.world.pendingSectEvent = {
      id: nextId(state, "sev"),
      type: "sect_infighting",
      title: `문파 내 갈등 폭발: ${fullName(rivalPair.a)} vs ${fullName(rivalPair.b)}`,
      desc: `평소 앙금이 쌓여 있던 ${fullName(rivalPair.a)}이(가) 연무장에서 ${fullName(rivalPair.b)}에게 사적으로 검을 뽑아 들었습니다.`,
      charAId: rivalPair.a.id,
      charBId: rivalPair.b.id,
      options: [
        { key: "punish", label: "선공자 엄벌 (문규 확립 · 가해자 충성↓)" },
        { key: "mediate", label: "직접 중재해 화해 유도 (질투 해소)" },
        { key: "allow_duel", label: "실력으로 결판 묵인 (둘 다 경험치↑ · 부상)" }
      ]
    };
    return naturalEnlightenment;
  }

  if (sect.seclusionLock) return naturalEnlightenment;
  const otherSects = Object.values(state.sects || {}).filter((s) => s.status === "active" && !s.isPlayer);
  if (otherSects.length === 0) return naturalEnlightenment;

  const target = pick(otherSects);
  const rel = sect.relations?.[target.id] || 0;
  const roll = Math.random();

  if (rel >= 15 && roll < 0.4) {
    state.world.pendingSectEvent = {
      id: nextId(state, "sev"),
      type: "banquet_invite",
      title: `${target.name} 개파·탄신 연회 초청`,
      desc: `${target.name}에서 문파 연회에 본 문파를 초청하는 청첩장을 보내왔습니다.`,
      targetSectId: target.id,
      options: [
        { key: "attend", label: "예물(60냥) 지참 참석 (우호+18 · 명성+6 · 정보+2 · 논무 기회)" },
        { key: "decline", label: "정중히 사양 (우호-6)" }
      ]
    };
  } else if (active.length > 0 && roll < 0.72) {
    const ch = pick(active);
    state.world.pendingSectEvent = {
      id: nextId(state, "sev"),
      type: "tavern_brawl",
      title: `객잔 시비 사건 (${target.name})`,
      desc: `외출한 ${fullName(ch)}이(가) 객잔에서 ${target.name} 문도들과 문파 자존심을 두고 시비가 붙었습니다.`,
      targetSectId: target.id,
      charAId: ch.id,
      options: [
        { key: "apologize", label: "제자 문책 후 정중히 사과 (우호+12 · 제자 충성-12)" },
        { key: "defend", label: "본 문파 제자를 두둔 (충성+12 · 명성+5 · 우호-20)" }
      ]
    };
  } else {
    state.world.pendingSectEvent = {
      id: nextId(state, "sev"),
      type: "defector_asylum",
      title: `${target.name} 배신자 투항 요청`,
      desc: `${target.name}에서 도망친 문도가 비급 사본을 품고 산문 앞에 엎드려 의탁을 청하고 있습니다.`,
      targetSectId: target.id,
      options: [
        { key: "extradite", label: "포박해 원 문파로 인도 (은자+95 · 우호+24 · 명성+7)" },
        { key: "accept", label: `수용해 객경·비급 확보 (원 문파와 불화 -65${sect.alignment === "정파" ? " · 정파 명성↓" : ""})` }
      ]
    };
  }

  return naturalEnlightenment;
}

function processLoyaltyAndBetrayal(state, sect, members, wentDeficit) {
  const year = state.meta.worldYear;
  const cal = getCal(state);
  const seasonText = SEASONS[state.meta.season] || "";
  const hasEnforcer = hasActivePosition(state, sect, "enforcer");
  const alignRule = getAlignmentRule(sect);
  const leader = sect.leaderId ? state.characters?.[sect.leaderId] : null;
  const leaderPower = leader ? calculateCombatPower(state, leader).total : 0;

  for (const m of members) {
    if (m.id === sect.leaderId || m.status === "retired" || m.status === "dead") continue;

    const hasRespectShield = Object.entries(m.bonds || {}).some(
      ([oid, b]) => b.type === "respect" && state.characters?.[oid]?.sectId === sect.id && state.characters[oid].status !== "dead"
    );

    if (wentDeficit) {
      const baseDrop = m.recruitType === "guest" ? 9 : 4;
      const alignDrop = sect.alignment === "사파" ? Math.round(baseDrop * 1.4) : baseDrop;
      m.loyalty = clamp((m.loyalty ?? 60) - (hasRespectShield ? Math.ceil(alignDrop * 0.5) : alignDrop), 0, 100);
    }

    // 사파·마교에서 수장이 자기보다 약하면 은근한 하극상 기류
    if ((sect.alignment === "사파" || sect.alignment === "마교") && leader && calculateCombatPower(state, m).total > leaderPower * 1.15 && m.ambition >= 65) {
      m.loyalty = clamp((m.loyalty ?? 60) - 2, 0, 100);
    }

    if (m.status === "injured") m.loyalty = clamp((m.loyalty ?? 60) - 3, 0, 100);
    if (!wentDeficit && m.recruitType !== "guest" && sect.policy !== "strict") {
      m.loyalty = clamp((m.loyalty ?? 70) + 1, 0, 100);
    }

    const baseDesertChance = hasEnforcer ? 0.11 : 0.24;
    const desertChance = clamp(baseDesertChance * alignRule.betrayalRiskMult, 0.05, 0.45);
    if ((m.loyalty ?? 70) < 30 && Math.random() < desertChance) {
      const name = fullName(m);
      const stolenArtId =
        sect.ownedArtIds.length > 1 && Math.random() < 0.45
          ? sect.ownedArtIds[sect.ownedArtIds.length - 1]
          : null;

      const companion = members.find(
        (other) =>
          other.id !== m.id &&
          other.id !== sect.leaderId &&
          other.status === "active" &&
          (m.bonds?.[other.id]?.type === "sworn" || m.bonds?.[other.id]?.type === "lover") &&
          Math.random() < 0.45
      );

      if (m.ambition >= 75 && m.realm.rankIndex >= 2 && Object.keys(state.sects).length < 26) {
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
          ownedGearIds: [],
          positions: { enforcer: null, instructor: null, librarian: null, steward: null },
          seclusionLock: null,
          publicEnemy: false,
          courtFavor: 0,
          nextJoinOrder: companion ? 3 : 2,
          commissionsDoneThisTurn: 0,
          schismDoctrine: {
            style: pick(STYLE_TAGS),
            summary: `${sect.name}의 낡은 틀을 깨고 ${name}이(가) 옳다고 믿은 독자 노선`
          },
          lineage: { founderId: m.id, parentSectId: sect.id, surname: null, generationCount: 1 },
          milestones: { peakRankAchieved: m.realm.rankIndex, peakAchievedYear: year, majorFeats: 0, geniusFastTrackUntil: 0, lowActivityYears: 0 },
          historyScore: 45,
          leaderId: m.id,
          aiProfile: "세력확장형",
          resources: { silver: 150, pills: 0, elixirs: 0, herbs: 1, intel: 0, reputation: 20 },
          facilities: { trainingGround: 1, library: 1, apothecary: 0, escortAgency: 0 },
          ownedArtIds: carriedArts,
          relations: { [sect.id]: -85 }
        };
        sect.relations[branchId] = -85;
        m.sectId = branchId;
        m.role = "장문인";
        m.absGen = 0;
        m.joinOrder = 1;
        m.loyalty = 100;

        if (companion) {
          companion.sectId = branchId;
          companion.role = "내문제자";
          companion.absGen = 1;
          companion.joinOrder = 2;
          companion.masterId = m.id;
        }
        syncHistoryScore(state, state.sects[branchId]);

        const compNote = companion ? ` 결의 동문 ${fullName(companion)}도 뜻을 함께해 뒤따랐다.` : "";
        pushLog(state, {
          type: "disciple_betrayal",
          importance: 3,
          refs: { sectIds: [sect.id, branchId], charIds: [m.id, companion?.id].filter(Boolean), artIds: carriedArts },
          outcome: { betrayed: true, branchSectId: branchId },
          narrative: `${cal} ${year}년 ${seasonText}, 대우에 불만을 품은 ${sect.name}의 ${name}이(가) 비급을 빼돌려 배신하고 '${branchName}'을(를) 세워 적대 분파가 되었다.${compNote}`
        });
      } else {
        m.sectId = null;
        m.role = "무소속";
        m.masterId = null;
        m.absGen = null;
        if (stolenArtId && state.martialArts?.[stolenArtId]) {
          m.learnedArts[stolenArtId] = { mastery: 30, equipped: true, awakened: false };
        }
        if (companion) {
          companion.sectId = null;
          companion.role = "무소속";
          companion.masterId = null;
          companion.absGen = null;
        }

        const compNote = companion ? ` 동문 ${fullName(companion)} 역시 함께 산문을 떠났다.` : "";
        pushLog(state, {
          type: "disciple_deserted",
          importance: stolenArtId || companion ? 3 : 2,
          refs: { sectIds: [sect.id], charIds: [m.id, companion?.id].filter(Boolean), artIds: stolenArtId ? [stolenArtId] : [] },
          narrative: stolenArtId
            ? `${cal} ${year}년 ${seasonText}, 충성심이 바닥난 ${name}이(가) '${state.martialArts[stolenArtId].name}' 필사본을 훔쳐 ${sect.name}을(를) 무단 이탈했다.${compNote}`
            : `${cal} ${year}년 ${seasonText}, 불만이 쌓인 ${name}이(가) 끝내 ${sect.name}을(를) 떠나 재야로 자취를 감췄다.${compNote}`
        });
      }
      break;
    }
  }
}
