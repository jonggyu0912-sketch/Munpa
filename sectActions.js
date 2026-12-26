// sectActions.js
import {
  REALM_NAMES,
  MARTIAL_ART_CATEGORIES,
  STYLE_TAGS,
  ELEMENT_TAGS,
  getCategoryPreset,
  normalizeArtCategory,
  getArtSlotRole,
  isCenturyGeniusChar,
  getTalentInfo,
  getConstitutionInfo,
  getPersonalRealmCeiling,
  rollTalentGrade,
  rollConstitution,
  getArtCreationTargetRank,
  evaluateArtEvolutionUpgrade
} from "./realmRules.js";
import {
  getEffectiveStats,
  calculateCombatPower,
  simulateSectWar
} from "./combat.js";

export { MARTIAL_ART_CATEGORIES };

export const FACILITY_CONFIG = {
  trainingGround: {
    name: "연무장",
    maxLevel: 5,
    baseCost: 190,
    costScale: 1.75,
    minRepPerLevel: 28,
    desc: "제자 수련 경험치, 무공 숙련도, 경지 돌파 확률 증가"
  },
  library: {
    name: "장경각",
    maxLevel: 5,
    baseCost: 230,
    costScale: 1.78,
    minRepPerLevel: 35,
    desc: "무공 창안·개량 가능 등급 상한 및 진화 세대 상한 확장 (Lv.1 이류 ~ Lv.5 화경+)"
  },
  apothecary: {
    name: "약방",
    maxLevel: 5,
    baseCost: 220,
    costScale: 1.70,
    minRepPerLevel: 28,
    desc: "부상 회복량 증가 및 치료비 절감 (대문파 이상 · Lv.3부터 영단 제조 해금)"
  },
  escortAgency: {
    name: "표국",
    maxLevel: 5,
    baseCost: 280,
    costScale: 1.85,
    minRepPerLevel: 42,
    desc: "초막 이후 안정적 분기 수입 확보 및 재야 객경 초빙 보정"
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

// 극한 감속된 현실적 수련 속도 (일반 제자 기준 삼류->이류 10~14년, 이류->일류 15~22년, 일류->절정 25~35년)
const REALM_EXP_RATE_BY_RANK = [0.29, 0.17, 0.10, 0.06, 0.036, 0.022, 0.014, 0.008];

const ORDINAL_SENIOR = ["대", "이", "삼", "사", "오", "육", "칠", "팔", "구", "십"];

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
    // 같은 배분 내 서열은 나이가 아니라 입문 순서(joinOrder) 오름차순!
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
  if (diff === 1) {
    return t.masterId === v.id ? "직속 제자" : "사질(師姪)";
  }
  if (diff === 2) {
    return "사손(師孫)";
  }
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
// 2. 무공 수동 장착 · 해제 (최대 3종) & 주력 무공 직접 지정
// =========================================================
export function toggleEquipArt(state, charId, artId) {
  const char = state.characters?.[charId];
  const entry = char?.learnedArts?.[artId];
  const art = state.martialArts?.[artId];
  if (!char || !entry || !art) {
    return { ok: false, reason: "습득한 무공이 아닙니다." };
  }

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
  if (!char || !entry || !art) {
    return { ok: false, reason: "습득한 무공이 아닙니다." };
  }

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

// =========================================================
// 3. 제자 수련 (극한 감속 · 자질 벽 · 체질 · 사부/대사형 · 숙련 100 각성)
// =========================================================
export function getMasterMentorshipBonus(state, char) {
  if (!char?.sectId) return 0;
  let total = 0;

  // 1) 직속 사부 지도 보정 (은거 태상장로는 +6% 추가)
  if (char.masterId) {
    const master = state.characters?.[char.masterId];
    if (master && master.status !== "dead" && master.sectId === char.sectId && master.status !== "roaming") {
      const masterEff = getEffectiveStats(state, master);
      const rankGap = Math.max(0, (master.realm?.rankIndex || 0) - (char.realm?.rankIndex || 0));
      const retiredBonus = master.status === "retired" ? 0.06 : 0;
      total += clamp(0.08 + masterEff.insight / 420 + Math.min(0.12, rankGap * 0.04) + retiredBonus, 0.10, 0.34);
    }
  }

  // 2) 일대제자 대사형 지도 보정 (+6%)
  const hierarchy = getSectHierarchy(state, char.sectId);
  if (hierarchy.headSeniorId && hierarchy.headSeniorId !== char.id) {
    const myInfo = hierarchy.byCharId[char.id];
    if (myInfo && ["gen1", "gen2", "gen3", "gen4Plus"].includes(myInfo.groupKey)) {
      total += 0.06;
    }
  }

  // 3) 동문 결의·도려 유대 보정 (+8% / 음양화합체 상대 시 +12%)
  for (const [otherId, b] of Object.entries(char.bonds || {})) {
    if (b.type !== "sworn" && b.type !== "lover") continue;
    const other = state.characters?.[otherId];
    if (other && other.sectId === char.sectId && other.status === "active") {
      const otherCon = getConstitutionInfo(other);
      total += otherCon?.id === "yin_yang_harmony" ? 0.12 : 0.08;
      break;
    }
  }

  return Number(clamp(total, 0, 0.50).toFixed(2));
}

export function trainDisciple(state, charId, options = {}) {
  const char = state.characters?.[charId];
  const sect = char?.sectId ? state.sects?.[char.sectId] : null;
  if (!char || !sect) return { ok: false, reason: "수련 대상 제자 또는 문파를 찾을 수 없습니다." };
  if (char.status !== "active") {
    return { ok: false, reason: `${fullName(char)}은(는) 현재 수련 가능한 상태가 아닙니다.` };
  }

  const focus = options.focus || "balanced";
  const eff = getEffectiveStats(state, char);
  const talent = getTalentInfo(char);
  const con = eff.con;
  const trainingLv = Number(sect.facilities?.trainingGround) || 0;
  const policy = sect.policy || "balanced";
  const policyMult = policy === "strict" ? 1.25 : 1.0;
  const masterBonus = getMasterMentorshipBonus(state, char);

  const realmWeight = focus === "realm" ? 1.32 : focus === "art" ? 0.65 : 1.0;
  const artWeight = focus === "art" ? 1.38 : focus === "realm" ? 0.62 : 1.0;

  const curRank = clamp(char.realm?.rankIndex ?? 0, 0, REALM_EXP_RATE_BY_RANK.length - 1);
  const rankRate = REALM_EXP_RATE_BY_RANK[curRank];
  const baseUnit = (eff.insight * 0.072 + eff.mind * 0.025) * (1 + trainingLv * 0.11) * (1 + masterBonus);

  // 자질 벽: 오성 60 미만의 범재·평재는 이류 이상 구간에서 수련 효율 65% 급감
  const talentWallMult =
    eff.insight < 60 && curRank >= 1 && (talent.id === "ordinary" || talent.id === "average")
      ? 0.35
      : 1.0;

  const conSpeedMult = con ? con.speedMult : 1.0;
  const expGain = Number(
    Math.max(
      0.15,
      baseUnit * rankRate * talent.speedMult * conSpeedMult * talentWallMult * realmWeight * policyMult * (0.9 + Math.random() * 0.2)
    ).toFixed(2)
  );

  const prevExp = Number(char.realm.exp) || 0;
  char.realm.exp = Number(clamp(prevExp + expGain, 0, 100).toFixed(2));

  // 엄격 수련 방침 대가
  if (policy === "strict" && char.id !== sect.leaderId) {
    char.stats.hp = Math.max(Math.round(char.stats.maxHp * 0.6), char.stats.hp - 5);
    char.loyalty = clamp((char.loyalty ?? 70) - 1, 0, 100);
  }

  // 장착 중인 무공(최대 3종)만 숙련도 상승 + 숙련 100 초식 각성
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

    const masteryCap =
      art.integrity === "fragmented" ? 75 :
      art.integrity === "draft" ? 60 : 100;
    if (entry.mastery >= masteryCap) continue;

    let specialMult = 1;
    if (eff.legacy?.bonus?.specialtyCategory === art.category) specialMult *= 1.20;
    if (con?.id === "martial_body") specialMult *= 1.40;
    if (con?.id === "open_meridians" && (art.category === "내가심법" || art.category === "속성기공")) {
      specialMult *= 1.35;
    }

    // 태상장로 직속 사부가 같은 무공을 85%+ 익혔다면 전수 보정 +30%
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
          specialMult *
          diffPenalty *
          Math.min(2.0, talent.speedMult)
      )
    );

    const before = entry.mastery;
    entry.mastery = clamp(before + masteryGain, 0, masteryCap);
    artGains.push({ artId, artName: art.name, gain: entry.mastery - before, mastery: entry.mastery });

    // 숙련 100 달성 -> 초식 각성 및 깨달음 로그 생성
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
// 4. 절맥 타통 각성 (구음절맥 · 구양절맥 · 천독지체)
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

  // 고경지 사부/원로의 내공 주입으로 타통 시도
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

  // 시술자 내공·체력 대량 소모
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

// =========================================================
// 5. 부상 회복 · 긴급 치료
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
// 6. 강호 의뢰 다양화 (12종 풀 · 분기 수주 제한 · 관할세 · 2지선다 돌발 선택)
// =========================================================
export function getCommissionLimit(sect) {
  const tier = Number(sect?.tier) || 0;
  if (tier === 0) return 1; // 초막은 분기당 1건만 수주 가능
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
      silverReward: 22 + tier * 8,
      repReward: 3 + tier,
      herbReward: isWinter ? 1 : 2,
      intelReward: 1,
      riskLevel: "낮음",
      dilemmaType: "herb_poacher"
    },
    {
      title: `${regName} 영세 상단 행로 호위`,
      type: "escort",
      targetPower: 235 + tier * 65,
      silverReward: 48 + tier * 22,
      repReward: 6 + tier * 2,
      herbReward: 0,
      intelReward: 1,
      riskLevel: "보통",
      dilemmaType: "bandit_bribe"
    },
    {
      title: `${regName} 실종 상인 수색`,
      type: "search",
      targetPower: 205 + tier * 55,
      silverReward: 36 + tier * 15,
      repReward: 5 + tier * 2,
      herbReward: 1,
      intelReward: 2,
      riskLevel: "보통",
      dilemmaType: "hidden_cache"
    },
    {
      title: `${regName} 외곽 흑도 산적 토벌`,
      type: "bandit",
      targetPower: 345 + tier * 85,
      silverReward: 78 + tier * 32,
      repReward: 12 + tier * 3,
      herbReward: 1,
      intelReward: 1,
      riskLevel: "높음",
      dilemmaType: "captive_mercy"
    },
    {
      title: `${regName} 호족 가문 대리 비무`,
      type: "proxy_duel",
      targetPower: 310 + tier * 80,
      silverReward: 72 + tier * 28,
      repReward: 11 + tier * 3,
      herbReward: 0,
      intelReward: 1,
      riskLevel: "높음",
      dilemmaType: "duel_mercy"
    },
    {
      title: `${regName} 위조 비급 감정 의뢰`,
      type: "appraisal",
      targetPower: 190 + tier * 45,
      silverReward: 34 + tier * 16,
      repReward: 5 + tier * 2,
      herbReward: 0,
      intelReward: 2,
      riskLevel: "낮음",
      dilemmaType: "fake_manual"
    },
    {
      title: `${regName} 흉년 곡물 수송대 방어`,
      type: "grain",
      targetPower: 270 + tier * 70,
      silverReward: 45 + tier * 20,
      repReward: 13 + tier * 4,
      herbReward: 0,
      intelReward: 1,
      riskLevel: "보통",
      dilemmaType: "starving_mob"
    },
    {
      title: `${regName} 도적단 두목 야습 암살`,
      type: "assassinate",
      targetPower: 390 + tier * 95,
      silverReward: 95 + tier * 36,
      repReward: 9 + tier * 3,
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
      silverReward: 62 + tier * 25,
      repReward: 9 + tier * 2,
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
      silverReward: 50 + tier * 20,
      repReward: 8 + tier * 2,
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
      silverReward: 68 + tier * 24,
      repReward: 4 + tier,
      herbReward: 0,
      intelReward: 3,
      riskLevel: "높음",
      dilemmaType: "spy_caught"
    });
  }

  // 1건은 항상 생계용 약초 채집 포함, 나머지 3건은 풀에서 무작위 선택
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
      silverReward: 65 + tier * 28,
      repReward: 15 + tier * 4,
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
    optA: { label: "거절하고 정면 돌파 (명성+ · 정파 우호 · 부상 위험)", key: "fight" },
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
    desc: "수색 도중 오래된 은닉처를 발견했으나 독기 흔적이 감돕니다.",
    optA: { label: "위험을 감수하고 깊숙이 탐색 (은자/영약 기연 · 부상 위험)", key: "risk" },
    optB: { label: "안전하게 본래 의뢰만 마무리", key: "safe" }
  },
  captive_mercy: {
    title: "포로가 된 소년 무인",
    desc: "산적 소굴에 잡혀 있던 상단 호위가 목숨을 구해 준 대가로 소문을 전해 주겠다고 합니다.",
    optA: { label: "치료해 돌려보내고 소문을 얻는다 (명성+5 · 정보+2)", key: "mercy" },
    optB: { label: "산적 소굴의 잔여 은자를 끝까지 수색 (은자+35)", key: "loot" }
  },
  duel_mercy: {
    title: "대리 비무의 마지막 일합",
    desc: "상대편 객경의 빈틈이 완전히 열렸습니다. 숨통을 끊으면 호족이 사례금을 더 얹어 주겠다고 합니다.",
    optA: { label: "검끝을 거두고 승부만 가른다 (명성+8 · 원한 회피)", key: "spare" },
    optB: { label: "가혹하게 중상을 입힌다 (은자+45 · 명성-5)", key: "crush" }
  },
  fake_manual: {
    title: "위조 비급 속의 진짜 구결",
    desc: "감정하던 가짜 비급 안쪽 배접지에서 오래된 무학 잔결 몇 줄이 발견되었습니다.",
    optA: { label: "의뢰인에게 정직히 알리고 사례금을 받는다 (은자+35 · 명성+5)", key: "honest" },
    optB: { label: "구결만 베껴 숨긴다 (경험치+1.5 · 정보+2)", key: "copy" }
  },
  starving_mob: {
    title: "굶주린 유민들의 약탈",
    desc: "곡물 마차를 막아선 이들은 산적이 아니라 굶주린 백성들이었습니다.",
    optA: { label: "곡물 일부를 나누어 진정시킨다 (은자-15 · 명성+12)", key: "help" },
    optB: { label: "원칙대로 무력 해산시킨다 (보수 온전 · 명성-5)", key: "strict" }
  },
  secret_letter: {
    title: "봉인이 풀린 밀서",
    desc: "호송하던 밀서의 밀랍이 빗물에 떨어져 안쪽 내용이 살짝 보입니다.",
    optA: { label: "보지 않고 즉시 다시 봉해 전달 (우호+10 · 명성+4)", key: "honor" },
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
    desc: "석실 안쪽 석궤에서 영기가 느껴지지만 바닥에 낡은 기관 장치가 깔려 있습니다.",
    optA: { label: "기관을 뚫고 석궤를 연다 (천지영약/비급 확률 대폭↑ · 중상 위험)", key: "open" },
    optB: { label: "외곽 석비만 탁본하고 철수 (정보+3 · 안전)", key: "safe" }
  }
};

export function dispatchCommission(state, commissionId, charId) {
  const sect = getPlayerSect(state);
  const char = state.characters?.[charId];
  const comm = (state.world.commissions || []).find((c) => c.id === commissionId);

  if (!sect || !char || !comm) {
    return { ok: false, reason: "의뢰 또는 파견 제자를 찾을 수 없습니다." };
  }
  if (state.world.pendingCommissionDilemma) {
    return { ok: false, reason: "먼저 진행 중인 의뢰 돌발 선택을 결정해 주세요." };
  }
  const limit = getCommissionLimit(sect);
  if ((sect.commissionsDoneThisTurn || 0) >= limit) {
    return { ok: false, reason: `현재 위상(${["초막", "지방문관", "일대명문", "대문파", "천하명문"][sect.tier]})에서는 분기당 최대 ${limit}건만 수행할 수 있습니다.` };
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

  // 약 32% 확률로 돌발 2지선다 발생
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
  const pow = calculateCombatPower(state, char).total;
  const con = getConstitutionInfo(char);
  const ratio = pow / Math.max(100, comm.targetPower);
  const policy = sect.policy || "balanced";

  // 경공 장착 시 의뢰 성공률 +8%, 영안은 감정/유적 +15%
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
  if (con?.id === "martial_body") successChance = clamp(successChance - 0.06, 0.15, 0.94); // 강적 조우 변수

  // 선택지 특수 처리
  let extraSilver = 0;
  let extraRep = 0;
  let extraHerbs = 0;
  let extraIntel = 0;
  let extraElixirChance = 0;
  let extraInjuryRisk = 0;
  let dilemmaNote = "";

  if (dilemma) {
    const ck = dilemma.choiceKey;
    if (ck === "bribe") {
      comm.completed = true;
      sect.commissionsDoneThisTurn = (sect.commissionsDoneThisTurn || 0) + 1;
      char.actedCommissionTurn = state.meta.turn;
      sect.resources.silver += 55;
      sect.resources.reputation = Math.max(0, sect.resources.reputation - 6);
      const log = pushLog(state, {
        type: "commission_dilemma",
        importance: 1,
        refs: { sectIds: [sect.id], charIds: [char.id] },
        narrative: `${getCal(state)} ${state.meta.worldYear}년 ${SEASONS[state.meta.season] || ""}, ${fullName(char)}이(가) '${comm.title}' 중 흑도의 회유를 받아들여 은자 55냥을 챙기고 철수했다 (명성 -6).`
      });
      return { ok: true, success: true, silverGain: 55, repGain: -6, log };
    }
    if (ck === "fight") { extraRep += 7; extraInjuryRisk += 0.12; dilemmaNote = "흑도의 회유를 뿌리치고 정면 돌파했다."; }
    if (ck === "share") { extraIntel += 2; extraHerbs += 1; dilemmaNote = "약초꾼과 수확을 나누고 산중 지형을 익혔다."; }
    if (ck === "seize") { extraHerbs += 3; extraRep -= 4; dilemmaNote = "약초를 독차지했으나 뒷소문이 좋지 않았다."; }
    if (ck === "risk" || ck === "open") { extraElixirChance += 0.12; extraSilver += 28; extraInjuryRisk += 0.22; dilemmaNote = "위험한 기관 너머를 탐색했다."; }
    if (ck === "safe") { extraIntel += 2; successChance = Math.min(0.98, successChance + 0.12); }
    if (ck === "mercy") { extraRep += 5; extraIntel += 2; }
    if (ck === "loot") { extraSilver += 35; }
    if (ck === "spare") { extraRep += 8; }
    if (ck === "crush") { extraSilver += 45; extraRep -= 5; }
    if (ck === "honest") { extraSilver += 35; extraRep += 5; }
    if (ck === "copy") { extraIntel += 2; char.realm.exp = Number(clamp((char.realm.exp || 0) + 1.5, 0, 100).toFixed(2)); }
    if (ck === "help") { extraSilver -= 15; extraRep += 12; }
    if (ck === "strict") { extraRep -= 5; }
    if (ck === "honor" && comm.targetSectId && state.sects?.[comm.targetSectId]) {
      extraRep += 4;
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
    let silverGain = Math.max(0, comm.silverReward + extraSilver);
    let repGain = comm.repReward + extraRep;
    if (policy === "mercantile") silverGain = Math.round(silverGain * 1.28);
    if (policy === "chivalrous") {
      repGain = Math.round(repGain * 1.35);
      silverGain = Math.round(silverGain * 0.75);
    }

    // 거점 점유 타 문파 관할세 (15% 자릿세)
    let regionTax = 0;
    const reg = state.world.regions?.[sect.regionId];
    if (reg?.controllerSectId && reg.controllerSectId !== sect.id && state.sects?.[reg.controllerSectId]?.status === "active") {
      regionTax = Math.floor(silverGain * 0.15);
      silverGain = Math.max(0, silverGain - regionTax);
      state.sects[reg.controllerSectId].resources.silver += regionTax;
    }

    const herbsGain = (comm.herbReward || 0) + extraHerbs;
    const intelGain = (comm.intelReward || 0) + extraIntel;

    sect.resources.silver += silverGain;
    sect.resources.reputation = Math.max(0, sect.resources.reputation + repGain);
    sect.resources.herbs = (sect.resources.herbs || 0) + herbsGain;
    sect.resources.intel = (sect.resources.intel || 0) + intelGain;

    char.feats = char.feats || { duelsWon: 0, commissionsDone: 0 };
    char.feats.commissionsDone += 1;
    // 의뢰는 생계·공적 수단: 경지 경험치는 아주 소폭만 상승
    char.realm.exp = Number(clamp((char.realm.exp || 0) + 0.25, 0, 100).toFixed(2));
    char.loyalty = clamp((char.loyalty ?? 70) + 3, 0, 100);

    const fatigue = comm.riskLevel === "위험" ? 26 : comm.riskLevel === "높음" ? 18 : 8;
    char.stats.hp = Math.max(16, char.stats.hp - fatigue);
    if (extraInjuryRisk > 0 && Math.random() < extraInjuryRisk && con?.id !== "iron_bones") {
      char.status = "injured";
    }

    // 기연 판정 (천지영약 / 실전 비급)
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

    const extraNotes = [];
    if (regionTax > 0) extraNotes.push(`거점 관할세 -${regionTax}냥`);
    if (herbsGain > 0) extraNotes.push(`약재 +${herbsGain}`);
    if (intelGain > 0) extraNotes.push(`정보 +${intelGain}`);
    if (foundElixir) extraNotes.push("기연으로 천지영약 1주 발견");
    if (recoveredArt) extraNotes.push(`실전 비급 '${recoveredArt.name}'(${recoveredArt.integrity === "intact" ? "완본" : "잔결"}) 발굴`);
    if (dilemmaNote) extraNotes.push(dilemmaNote);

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

  // 실패 시 부상 (천근지골·만독불침체 완화)
  const severeRisk = comm.riskLevel === "위험" || comm.riskLevel === "높음";
  const dmgScale = con?.id === "iron_bones" ? 0.65 : 1.0;
  const dmg = Math.round(char.stats.maxHp * (severeRisk ? 0.52 : 0.32) * dmgScale);
  char.stats.hp = Math.max(8, char.stats.hp - dmg);
  if (!(con?.id === "iron_bones" && Math.random() < 0.35)) {
    char.status = "injured";
  }
  char.loyalty = clamp((char.loyalty ?? 70) - 3, 0, 100);

  let died = false;
  if (comm.riskLevel === "위험" && ratio < 0.7 && Math.random() < 0.14 && con?.id !== "iron_bones") {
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
      ? `${cal} ${year}년 ${seasonText}, '${comm.title}' 수행 중 ${name}이(가) 변고를 당해 끝내 돌아오지 못했다.`
      : `${cal} ${year}년 ${seasonText}, ${name}이(가) '${comm.title}' 의뢰에 실패하고 부상을 입은 채 귀환했다.`
  });

  return { ok: true, success: false, died, log };
}

// =========================================================
// 7. 어린 입문생 모집(스승 지정!) · 재야 객경 초빙(정보 활용) · 포상(질투 유발)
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

  // 직속 사부 결정 (지정된 사부 우선, 없으면 장문인 또는 정통 문도 중 제자 적은 인물)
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
  const con = rollConstitution({ chance: 0.055 });
  const isHighTalent = talentGrade === "prodigy" || talentGrade === "genius";

  const starterArtId = sect.ownedArtIds[0] || null;
  const innerArtId = sect.ownedArtIds.find((aid) => getArtSlotRole(state.martialArts?.[aid]?.category) === "inner") || null;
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
    feats: { duelsWon: 0, commissionsDone: 0 },
    traits: isHighTalent ? [getTalentInfo({ talentGrade }).name, "충직함"] : ["충직함"],
    learnedArts,
    primaryArtId: starterArtId,
    bonds: master
      ? { [master.id]: { type: "respect", score: 65, reason: "산문에 거두어 준 직속 사부" } }
      : {},
    enlightenmentLogs: [],
    mentorLegacyId: null
  };

  state.characters[id] = char;
  const h = getSectHierarchy(state, sect.id);
  const myTitle = h.byCharId[id]?.titleLabel || "내문제자";
  const conNote = con ? ` (특수 체질: ${getConstitutionInfo(char).displayName})` : "";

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
  const gain = 12 + Math.floor(silverCost / 25) * 2;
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
  const useIntel = Boolean(options.useIntel) && (sect.resources.intel || 0) >= 2;
  const escortLv = Number(sect.facilities?.escortAgency) || 0;
  const genius = isCenturyGeniusChar(target);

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
    base + repBonus + tierBonus + offerBonus + escortBonus + intelBonus + clanBonus - ambitionPenalty - rankPenalty - geniusPenalty;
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
    target.absGen = null; // 외부 객경은 배분 외 (사부 배정 시 정식 입문)
    target.joinOrder = sect.nextJoinOrder || 1;
    sect.nextJoinOrder = target.joinOrder + 1;
    target.loyalty = 48 + Math.floor(Math.random() * 18);
    target.role = genius ? "객경진전" : target.realm.rankIndex >= 2 ? "객경장로" : "객경";

    for (const artId of Object.keys(target.learnedArts || {})) {
      if (state.martialArts?.[artId] && !sect.ownedArtIds.includes(artId)) {
        sect.ownedArtIds.push(artId);
        acquiredArtIds.push(artId);
      }
    }

    sect.resources.reputation += 8 + target.realm.rankIndex * 6;
    if (genius) {
      sect.milestones.geniusFastTrackUntil = Math.max(sect.milestones.geniusFastTrackUntil || 0, year + 35);
      if (target.realm.rankIndex >= sect.milestones.peakRankAchieved) {
        sect.milestones.peakRankAchieved = target.realm.rankIndex;
        sect.milestones.peakAchievedYear = year;
      }
      sect.resources.reputation += 45;
    }
  }

  const log = pushLog(state, {
    type: success ? "recruit_success" : "recruit_fail",
    importance: success && (target.realm.rankIndex >= 2 || genius) ? 3 : 2,
    refs: { sectIds: [sect.id], charIds: [target.id], artIds: acquiredArtIds },
    outcome: { success, isGenius: genius, chance: preview.chance, spentSilver, acquiredArtIds },
    narrative: success
      ? `${cal} ${year}년 ${seasonText}, 재야의 ${genius ? "불세출의 천재 " : ""}${REALM_NAMES[target.realm.rankIndex]} 무인 ${name}이(가) ${sect.name}의 ${target.role}(으)로 초빙되었다.${acquiredArtIds.length ? ` 독자 비급 ${acquiredArtIds.length}종도 함께 전해졌다.` : ""}`
      : `${cal} ${year}년 ${seasonText}, ${sect.name}이(가) 재야의 무인 ${name}에게 출사를 청했으나 거절당했다.`
  });

  return { ok: true, success, isGenius: genius, spentSilver, acquiredArtIds, preview, log };
}

// =========================================================
// 8. 직속 사부 배정(윗배분 제한) · 은거 · 후계 지명(배분 역전 반발) · 유람 · 폐관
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
  if (typeof master.absGen !== "number") {
    return { ok: false, reason: "정통 배분이 없는 외부 객경은 직속 사부가 될 수 없습니다." };
  }
  if (typeof char.absGen === "number" && master.absGen >= char.absGen) {
    return { ok: false, reason: "직속 사부는 반드시 제자보다 윗배분 인물만 지정할 수 있습니다." };
  }
  if (master.masterId === charId) {
    return { ok: false, reason: "상호 사제 관계는 지정할 수 없습니다." };
  }

  // 외부 객경에게 정통 사부를 배정하면 정식 배분 편입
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
    (c) => c.sectId === sect.id && c.id !== char.id && c.status !== "dead" && c.status !== "retired"
  );
  if (wasLeader && activeOthers.length === 0) {
    return { ok: false, reason: "뒤를 이을 활동 제자가 없어 수장이 은거할 수 없습니다." };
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
    narrative: `${getCal(state)} ${state.meta.worldYear}년 ${SEASONS[state.meta.season] || ""}, ${sect.name}의 ${fullName(char)}이(가) 일선에서 물러나 태상장로로 은거하며 후학 전수에 힘쓰기로 했다.`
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

  const prevHierarchy = getSectHierarchy(state, sect.id);
  const wasHeadSenior = prevHierarchy.headSeniorId === heir.id;

  sect.leaderId = heir.id;
  heir.role = ROLE_BY_ORG[sect.orgType] || "장문인";
  heir.loyalty = 100;
  if (typeof heir.absGen !== "number") {
    heir.absGen = prevHierarchy.baseGen + 1;
    heir.recruitType = "disciple";
  }
  sect.lineage.generationCount = (sect.lineage.generationCount || 1) + 1;

  const disgruntled = [];
  const members = Object.values(state.characters || {}).filter(
    (c) => c.sectId === sect.id && c.id !== heir.id && c.status !== "dead" && c.status !== "retired"
  );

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
      m.loyalty = clamp((m.loyalty ?? 70) + 5, 0, 100);
    }
  }

  state.world.pendingSuccession = null;

  const disNote = disgruntled.length > 0 ? ` 배분이나 실력에서 밀려난 ${disgruntled.join(", ")} 사이에 날 선 불만이 감돌았다.` : "";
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
// 9. 연단 제조 · 천지영약 복용(환골탈태 한계 확장) · 신물 제작 · 방침 · 시설
// =========================================================
export function getPillCraftInfo(state) {
  const sect = getPlayerSect(state);
  if (!sect) return { canCraft: false, reason: "문파 정보 없음" };

  const tier = sect.tier || 0;
  const apothecaryLv = Number(sect.facilities?.apothecary) || 0;
  const silverCost = 480;
  const herbCost = 3;

  if (tier < 3) {
    return { canCraft: false, reason: "영단 연단 제조는 대문파(3단계) 이상부터 해금됩니다.", silverCost, herbCost, chance: 0 };
  }
  if (apothecaryLv < 3) {
    return { canCraft: false, reason: `영단 제조에는 약방 Lv.3 이상이 필요합니다 (현재 Lv.${apothecaryLv}).`, silverCost, herbCost, chance: 0 };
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
  if (!sect || !char || char.sectId !== sect.id || char.status === "dead") {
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
  char.realm.exp = Number(clamp((char.realm.exp || 0) + Math.round(28 * mult), 0, 100).toFixed(2));
  char.stats.physique = Math.min(100, char.stats.physique + Math.round(2 * mult));
  char.stats.insight = Math.min(100, char.stats.insight + Math.round(2 * mult));
  char.stats.mind = Math.min(100, char.stats.mind + Math.round(2 * mult));
  char.stats.maxHp += Math.round(15 * mult);
  char.stats.hp = char.stats.maxHp;
  if (char.status === "injured") char.status = "active";
  char.loyalty = clamp((char.loyalty ?? 70) + 12, 0, 100);

  // 환골탈태 판정: 개인 천부 한계 영구 +1 확장 (최대 +3)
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
    narrative: `${getCal(state)} ${state.meta.worldYear}년 ${SEASONS[state.meta.season] || ""}, ${sect.name}의 ${fullName(char)}이(가) 천지영약을 복용해 막힌 병목을 깨고 체질을 끌어올렸다.${expandNote}`
  });

  return {
    ok: true,
    charName: fullName(char),
    limitExpanded,
    jealousName: jealous ? fullName(jealous) : null,
    log
  };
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
  sect.resources.reputation += 6 * info.nextLevel;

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
// 10. 무공 17계열 창안 · 개량 · 잔결/초고 복원 (엄격 등급 난이도)
// =========================================================
export function getCreationPreview(state, creatorId, options = {}) {
  const sect = getPlayerSect(state);
  const creator = state.characters?.[creatorId];

  if (!sect || !creator) return { canCreate: false, reason: "창안 주체 제자 또는 문파를 찾을 수 없습니다." };
  if (creator.sectId !== sect.id || creator.status !== "active") {
    return { canCreate: false, reason: "활동 중인 본 문파 소속 인물이 아닙니다." };
  }

  const libraryLv = Number(sect.facilities?.library) || 0;
  if (libraryLv < 1) return { canCreate: false, reason: "신규 무공 창안에는 장경각 1단계 이상이 필요합니다." };

  const rank = creator.realm?.rankIndex ?? 0;
  const genius = isCenturyGeniusChar(creator);
  if (rank < 2 && !genius) {
    return { canCreate: false, reason: "백지 독자 무공 창안은 최소 '일류' 경지 이상부터 가능합니다." };
  }

  const rankPlan = getArtCreationTargetRank(state, creator, libraryLv);
  const silverCost = 220 + rankPlan.baseRank * 130;
  if ((sect.resources.silver || 0) < silverCost) {
    return { canCreate: false, reason: `창안 연구 비용(${silverCost}냥)이 부족합니다.` };
  }

  const eff = getEffectiveStats(state, creator);
  const con = eff.con;
  const baseChance = 0.40;
  const insightBonus = (eff.insight - 55) * 0.0055;
  const libraryBonus = libraryLv * 0.045;
  const conBonus = con?.id === "dao_embryo" ? 0.15 : 0;
  const geniusBonus = genius ? 0.16 : 0;

  const chance = Number(clamp(baseChance + insightBonus + libraryBonus + conBonus + geniusBonus, 0.16, 0.92).toFixed(3));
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
  const mergedKeywords = Array.from(new Set([...customKeywords, "창안", preview.category])).slice(0, 4);
  const preset = getCategoryPreset(preview.category);
  const pool = getPool(state);
  const pre = pick(pool.sectPrefixes);
  const core = pick(pool.sectCores);
  const fallbackName =
    customKeywords.length > 0 ? `${customKeywords[0]}${preview.category}` : `${pre}${core}독존${preview.category}`;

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

  const newArt = {
    id: newArtId,
    name: options.customName?.trim() || (partialDraft ? `${fallbackName}(초고)` : fallbackName),
    category: preview.category,
    styleTag: preview.styleTag,
    element: preview.element,
    rankIndex: finalRank,
    integrity,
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
      moves: [`${customKeywords[0] || pre}기초식`, `${customKeywords[1] || core}연환식`, "독존종식"]
    },
    enlightenmentNotes: [
      {
        year,
        charId: creator.id,
        charName: fullName(creator),
        kind: "art_created",
        text: `${fullName(creator)}이(가) ${mergedKeywords.join("·")}의 영감을 모아 '${fallbackName}'을(를) 창안했다.`
      }
    ]
  };

  state.martialArts[newArtId] = newArt;
  sect.ownedArtIds.push(newArtId);
  const equippedCount = Object.values(creator.learnedArts || {}).filter((x) => x.equipped).length;
  creator.learnedArts[newArtId] = { mastery: partialDraft ? 30 : 52, equipped: equippedCount < 3, awakened: false };
  sect.resources.reputation += partialDraft ? 6 : 18 + finalRank * 9;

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
  if (creator.sectId !== sect.id || creator.status !== "active") {
    return { canEvolve: false, reason: "활동 중인 본 문파 소속 인물이 아닙니다." };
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

  const silverCost = isRestore
    ? 140 + parent.rankIndex * 70
    : 180 + currentGen * 115 + parent.rankIndex * 90;
  if ((sect.resources.silver || 0) < silverCost) {
    return { canEvolve: false, reason: `연구 비용(${silverCost}냥)이 부족합니다.` };
  }

  const eff = getEffectiveStats(state, creator);
  const con = eff.con;
  const genius = isCenturyGeniusChar(creator);

  const baseChance = isRestore ? 0.56 : 0.44;
  const insightBonus = (eff.insight - 50) * 0.005;
  const libraryBonus = libraryLv * 0.045;
  const masteryBonus = (mastery - minMastery) * 0.003;
  const conBonus = (con?.id === "dao_embryo" ? 0.15 : 0) + (isRestore && con?.id === "spirit_eye" ? 0.18 : 0);
  const geniusBonus = genius ? 0.14 : 0;
  const genPenalty = isRestore ? 0 : (currentGen - 1) * 0.07;

  const chance = Number(
    clamp(baseChance + insightBonus + libraryBonus + masteryBonus + conBonus + geniusBonus - genPenalty, 0.15, 0.94).toFixed(3)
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

  // (A) 잔결 또는 미완 초고 -> 완본 복원
  if (preview.isRestore) {
    const prevState = parent.integrity === "draft" ? "미완 초고" : "잔결 비급";
    parent.integrity = "intact";
    parent.name = parent.name.replace(/\(초고\)$/g, "").trim();
    parent.enlightenmentNotes = parent.enlightenmentNotes || [];
    parent.enlightenmentNotes.push({
      year,
      charId: creator.id,
      charName: fullName(creator),
      kind: "art_restored",
      text: `${fullName(creator)}이(가) ${prevState}이던 '${parent.name}'의 빈 구결을 채워 완본으로 복원했다.`
    });
    sect.resources.reputation += 16 + parent.rankIndex * 6;

    const log = pushLog(state, {
      type: "art_restored",
      importance: 3,
      refs: { sectIds: [sect.id], charIds: [creator.id], artIds: [parent.id] },
      outcome: { restored: true, artId: parent.id },
      narrative: `${cal} ${year}년 ${seasonText}, ${fullName(creator)}이(가) ${prevState}이던 '${parent.name}'의 빠진 초식을 메워 완전한 비급으로 복원해 냈다.`
    });
    return { ok: true, success: true, restored: true, preview, newArt: parent, log };
  }

  // (B) 온전한 비급 개량·진화 (기본 동급 완성도 강화, 조건 충족+확률 통과 시에만 등급 +1)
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
  const fallbackName =
    customKeywords.length > 0
      ? `${customKeywords[0]}${parent.name.replace(/기초|초식/g, "")}`
      : `개량 ${parent.name} ${preview.nextGeneration}식`;

  const coefGain = rankedUp ? 0.14 : 0.08;
  const newArt = {
    id: newArtId,
    name: options.customName?.trim() || fallbackName,
    category: parent.category,
    styleTag: newStyle,
    element: newElement,
    rankIndex: finalRank,
    integrity: "intact",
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
      moves: [`${mergedKeywords[0] || "개량"}초식`, "연환변초", "절정종식"]
    },
    enlightenmentNotes: [
      {
        year,
        charId: creator.id,
        charName: fullName(creator),
        kind: "art_evolved",
        text: `${fullName(creator)}이(가) '${parent.name}'의 결함을 딛고 '${fallbackName}'을(를) 정립했다.`
      }
    ]
  };

  state.martialArts[newArtId] = newArt;
  sect.ownedArtIds.push(newArtId);
  const equippedCount = Object.values(creator.learnedArts || {}).filter((x) => x.equipped).length;
  creator.learnedArts[newArtId] = { mastery: 52, equipped: equippedCount < 3, awakened: false };
  sect.resources.reputation += (rankedUp ? 28 : 14) + finalRank * 8;

  const log = pushLog(state, {
    type: "art_evolved",
    importance: 3,
    refs: { sectIds: [sect.id], charIds: [creator.id], artIds: [parent.id, newArtId] },
    outcome: { success: true, rankedUp, parentArtId: parent.id, newArtId, rankIndex: finalRank },
    narrative: `${cal} ${year}년 ${seasonText}, ${fullName(creator)}이(가) '${parent.name}'을(를) 개량해 ${rankedUp ? `한 단계 격상된 ${REALM_NAMES[finalRank]}급 절학` : `더욱 정교해진 ${REALM_NAMES[finalRank]}급`} '${newArt.name}'을(를) 완성했다.`
  });

  return { ok: true, success: true, rankedUp, preview, newArt, log };
}

export function teachArtToDisciple(state, charId, artId) {
  const sect = getPlayerSect(state);
  const char = state.characters?.[charId];
  const art = state.martialArts?.[artId];

  if (!sect || !char || !art || char.sectId !== sect.id) {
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
  return { ok: true, charName: fullName(char), artName: art.name };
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
// 11. 플레이어 능동 외교 (기본 5종 + 비급 교환 · 유학 · 연혼 · 밀정 잠입)
// =========================================================
function applyRelationRipple(state, playerSect, targetSect, delta) {
  playerSect.relations[targetSect.id] = clamp((playerSect.relations[targetSect.id] || 0) + delta, -100, 100);
  targetSect.relations[playerSect.id] = clamp((targetSect.relations[playerSect.id] || 0) + delta, -100, 100);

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
  return { ok: true, targetName: target.name, gain, relationNow: sect.relations[target.id] };
}

export function proposeAlliance(state, targetSectId) {
  const sect = getPlayerSect(state);
  const target = state.sects?.[targetSectId];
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
  if (!sect || !target || target.status !== "active" || target.isPlayer) return { ok: false, reason: "합동 수련을 요청할 세력이 아닙니다." };
  if ((sect.relations[target.id] || 0) < 30) return { ok: false, reason: "합동 수련은 우호도 30 이상인 세력에만 요청할 수 있습니다." };
  if (sect.lastJointTrainingYear === state.meta.worldYear) return { ok: false, reason: "합동 수련은 1년에 한 번만 진행할 수 있습니다." };
  if ((sect.resources.silver || 0) < 70) return { ok: false, reason: "교류 비용(70냥)이 부족합니다." };

  sect.resources.silver -= 70;
  sect.lastJointTrainingYear = state.meta.worldYear;
  applyRelationRipple(state, sect, target, 8);

  const myMembers = Object.values(state.characters || {}).filter((c) => c.sectId === sect.id && c.status === "active");
  const theirMembers = Object.values(state.characters || {}).filter((c) => c.sectId === target.id && c.status === "active");
  for (const c of [...myMembers, ...theirMembers]) {
    c.realm.exp = Number(clamp((c.realm.exp || 0) + 1.5, 0, 100).toFixed(2));
    for (const info of Object.values(c.learnedArts || {})) {
      if (info.equipped && info.mastery < 100) info.mastery = clamp(info.mastery + 2, 0, 100);
    }
  }

  // 합동 수련 중 양 문파 제자 간 지기·도려 인연 형성
  if (myMembers.length > 0 && theirMembers.length > 0 && Math.random() < 0.45) {
    const a = pick(myMembers);
    const b = pick(theirMembers);
    if (!a.bonds?.[b.id]) {
      const type = Math.random() < 0.25 ? "lover" : "sworn";
      const reason = type === "lover" ? `${target.name}과의 합동 수련 중 정이 싹튼 도려` : `${target.name}과의 합동 수련에서 의기투합한 지기`;
      setBond(a, b, type, type === "lover" ? 72 : 58, reason, true);
    }
  }

  const log = pushLog(state, {
    type: "joint_training",
    importance: 2,
    refs: { sectIds: [sect.id, target.id] },
    narrative: `${getCal(state)} ${state.meta.worldYear}년 ${SEASONS[state.meta.season] || ""}, ${sect.name}과(와) ${target.name}의 문도들이 합동 수련을 열어 서로의 무학을 교류했다.`
  });
  return { ok: true, targetName: target.name, log };
}

export function exchangeArtWithSect(state, targetSectId) {
  const sect = getPlayerSect(state);
  const target = state.sects?.[targetSectId];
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
  if (!sect || !char || !target || target.status !== "active" || target.isPlayer) {
    return { ok: false, reason: "유학을 보낼 제자 또는 대상 문파가 올바르지 않습니다." };
  }
  if (char.sectId !== sect.id || char.status !== "active") {
    return { ok: false, reason: "활동 중인 본 문파 제자만 교환 유학을 보낼 수 있습니다." };
  }
  if ((sect.relations[target.id] || 0) < 35) {
    return { ok: false, reason: "제자 교환 유학은 우호도 35 이상인 세력에만 보낼 수 있습니다." };
  }
  if ((sect.resources.silver || 0) < 60) {
    return { ok: false, reason: "유학 예물 및 여비(60냥)가 부족합니다." };
  }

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
  if (!sect || !char || !target || target.status !== "active" || target.isPlayer) {
    return { ok: false, reason: "연혼 대상이 올바르지 않습니다." };
  }
  if (char.sectId !== sect.id || char.status !== "active") {
    return { ok: false, reason: "활동 중인 본 문파 인물을 선택해 주세요." };
  }
  const rel = sect.relations[target.id] || 0;
  const isAllied = sect.pacts?.[target.id] === "alliance";
  if (!isAllied && rel < 60) {
    return { ok: false, reason: "문파 연혼은 혈맹이거나 우호도 60 이상일 때만 성사됩니다." };
  }
  if ((sect.resources.silver || 0) < 180) {
    return { ok: false, reason: "혼례 준비 비용(180냥)이 부족합니다." };
  }

  const spouse = Object.values(state.characters || {})
    .filter((c) => c.sectId === target.id && c.status === "active")
    .sort((a, b) => b.realm.rankIndex - a.realm.rankIndex)[0];
  if (!spouse) return { ok: false, reason: "상대 문파에 혼례 가능한 활동 인물이 없습니다." };

  sect.resources.silver -= 180;
  setBond(char, spouse, "lover", 85, `${sect.name}과 ${target.name}의 세교 연혼으로 맺어진 도려`, true);
  applyRelationRipple(state, sect, target, 18);

  // 부모 재능·체질 일부를 계승한 2세 제자 입문
  const pool = getPool(state);
  const year = state.meta.worldYear;
  const childId = nextId(state, "char");
  const parentTalentIdx = Math.max(
    ["ordinary", "average", "gifted", "prodigy", "genius", "century_genius"].indexOf(getTalentInfo(char).id),
    ["ordinary", "average", "gifted", "prodigy", "genius", "century_genius"].indexOf(getTalentInfo(spouse).id)
  );
  const childTalent = rollTalentGrade({ minGradeIdx: Math.max(1, parentTalentIdx - 1), sectTier: sect.tier, allowCentury: false });
  const childCon =
    (char.constitution && Math.random() < 0.32) ? structuredClone(char.constitution) :
    (spouse.constitution && Math.random() < 0.32) ? structuredClone(spouse.constitution) :
    rollConstitution({ chance: 0.08 });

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
    timeline: { birthYear: year - 12, joinYear: year, deathYear: null },
    family: { parentIds: [char.id, spouse.id], childrenIds: [] },
    realm: { rankIndex: 0, exp: 5, bottleneck: false, bottleneckTurns: 0, seclusionBonus: 0, limitBreakCount: 0 },
    stats: { physique: 56 + Math.floor(Math.random() * 18), insight: 60 + Math.floor(Math.random() * 20), mind: 56 + Math.floor(Math.random() * 18), hp: 95, maxHp: 95 },
    agingDecay: 0,
    feats: { duelsWon: 0, commissionsDone: 0 },
    traits: ["명문혈통", getTalentInfo({ talentGrade: childTalent }).name],
    learnedArts: starterArtId ? { [starterArtId]: { mastery: 12, equipped: true, awakened: false } } : {},
    primaryArtId: starterArtId,
    bonds: { [char.id]: { type: "respect", score: 85, reason: "무학을 전해 준 친부모이자 사부" } },
    enlightenmentLogs: [],
    mentorLegacyId: null
  };

  sect.resources.reputation += 22;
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
  if (!sect || !spy || !target || target.status !== "active" || target.isPlayer) {
    return { ok: false, reason: "밀정을 보낼 수 있는 세력이 아닙니다." };
  }
  if (spy.sectId !== sect.id || spy.status !== "active") {
    return { ok: false, reason: "활동 중인 본 문파 제자를 선택해야 합니다." };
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
  const chance = clamp(
    0.26 + (spy.realm.rankIndex || 0) * 0.06 + (hasStealth ? 0.16 : 0) + (usedIntel ? 0.14 : 0) + (con?.id === "spirit_eye" ? 0.10 : 0) - (target.tier || 0) * 0.07,
    0.10,
    0.78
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

  // 발각: 즉각 혈원, 밀정 중상 또는 처형
  sect.relations[target.id] = -100;
  target.relations[sect.id] = -100;
  const executed = Math.random() < 0.35;
  if (executed) {
    spy.status = "dead";
    spy.timeline.deathYear = year;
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
      playerSect.resources.reputation += 40;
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
      playerSect.resources.reputation += 35;
    }
    return { ok: true, log: warRes.log, warResult: warRes };
  }

  const warRes = simulateSectWar(state, sectA.id, sectB.id);
  return { ok: true, log: warRes.log, warResult: warRes };
}

// =========================================================
// 12. 문파 내 · 타 문파 돌발 사건 (하극상 · 연회 · 영지 분쟁 · 객잔 시비 · 투항자)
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
    // allow_duel: 실력으로 결판 묵인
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
    sect.resources.reputation += 8;
    applyRelationRipple(state, sect, targetSect, -20);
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
      sect.resources.reputation += 15;
      sect.resources.intel = (sect.resources.intel || 0) + 2;
      applyRelationRipple(state, sect, targetSect, 18);
      const log = pushLog(state, {
        type: "sect_event_resolved",
        importance: 2,
        refs: { sectIds: [sect.id, targetSect.id] },
        narrative: `${cal} ${year}년 ${seasonText}, ${targetSect.name}의 연회에 참석해 교분을 다지고 강호의 소문(정보+2)을 수집했다.`
      });
      return { ok: true, log };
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
        timeline: { birthYear: year - 26, joinYear: year, deathYear: null },
        family: { parentIds: [], childrenIds: [] },
        realm: { rankIndex: Math.min(2, (targetSect.tier || 0) + 1), exp: 15, bottleneck: false, bottleneckTurns: 0, seclusionBonus: 0, limitBreakCount: 0 },
        stats: { physique: 62, insight: 64, mind: 55, hp: 100, maxHp: 100 },
        agingDecay: 0,
        feats: { duelsWon: 0, commissionsDone: 0 },
        traits: ["배신전력", "실리주의"],
        learnedArts: artId ? { [artId]: { mastery: 50, equipped: true, awakened: false } } : {},
        primaryArtId: artId || null,
        bonds: {},
        enlightenmentLogs: [],
        mentorLegacyId: null
      };

      const log = pushLog(state, {
        type: "defector_accepted",
        importance: 3,
        refs: { sectIds: [sect.id, targetSect.id], charIds: [id], artIds: artId ? [artId] : [] },
        narrative: `${cal} ${year}년 ${seasonText}, ${targetSect.name}에서 도망쳐 온 투항자 ${fullName(state.characters[id])}을(를) 수용해 객경과 비급을 얻었으나 ${targetSect.name}과(와) 깊은 원한이 맺혔다.`
      });
      return { ok: true, log };
    }
    sect.resources.silver += 95;
    sect.resources.reputation += 14;
    applyRelationRipple(state, sect, targetSect, 24);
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
// 13. 턴 종료 시 플레이어 문파 일괄 정산
//     (초막 0냥 기본수입 · 겨울 +35% 월동비 · 절맥 페널티/요절 · 인연 형성 · 유람/유학/폐관 · 배신)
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

  // 1) 미각성 절맥 패널티 (구양절맥 HP 소모, 구음절맥 25~32세 요절 위험)
  for (const m of members) {
    const con = getConstitutionInfo(m);
    if (!con || con.awakened) continue;

    if (con.id === "yang_block") {
      m.stats.hp = Math.max(15, m.stats.hp - 7);
    } else if (con.id === "yin_block") {
      const age = getAge(state, m);
      if (age >= 25 && Math.random() < (age >= 30 ? 0.14 : 0.06)) {
        m.status = "dead";
        m.timeline.deathYear = year;
        pushLog(state, {
          type: "yin_block_death",
          importance: 3,
          refs: { sectIds: [sect.id], charIds: [m.id] },
          narrative: `${cal} ${year}년 ${seasonText}, 끝내 구음절맥을 타통하지 못한 ${sect.name}의 ${fullName(m)}이(가) 음기에 잠식되어 향년 ${age}세로 요절했다.`
        });
      }
    }
  }

  const aliveNow = members.filter((m) => m.status !== "dead");

  // 2) 유람 · 타 문파 유학 · 폐관수련 턴 진행 및 완료
  for (const m of aliveNow) {
    if (!m.activity || (m.status !== "roaming" && m.status !== "secluded")) continue;
    m.activity.turnsLeft -= 1;

    if (m.status === "secluded") {
      const con = getConstitutionInfo(m);
      const secGain = con?.id === "dao_embryo" ? 2.4 : 1.5;
      m.realm.exp = Number(clamp((m.realm.exp || 0) + secGain, 0, 100).toFixed(2));
    }

    if (m.activity.turnsLeft <= 0) {
      const total = m.activity.totalTurns || 4;
      const act = m.activity;
      m.status = "active";
      m.activity = null;

      if (act.type === "seclusion") {
        const con = getConstitutionInfo(m);
        const rawBonus = (0.06 + total * 0.015) * (con?.id === "dao_embryo" ? 1.45 : 1.0);
        const bonus = Number(clamp(rawBonus, 0.08, 0.24).toFixed(3));
        m.realm.seclusionBonus = Math.max(m.realm.seclusionBonus || 0, bonus);
        m.realm.bottleneckTurns = Math.max(0, (m.realm.bottleneckTurns || 0) - Math.ceil(total / 2));
        if (m.realm.bottleneckTurns === 0) m.realm.bottleneck = false;

        pushLog(state, {
          type: "seclusion_complete",
          importance: 2,
          refs: { sectIds: [sect.id], charIds: [m.id] },
          narrative: `${cal} ${year}년 ${seasonText}, ${fullName(m)}이(가) ${total}분기 폐관수련을 마치고 출관해 돌파 깨달음(+${Math.round(bonus * 100)}%)을 품었다.`
        });
      } else if (act.type === "exchange") {
        resolveExchangeReturn(state, sect, m, act);
      } else {
        resolveRoamingReturn(state, sect, m, total);
      }
    }
  }

  // 3) 진짜 가난한 초막 경제 정산 (tier 0 기본 수입 0냥!)
  const trainingLv = Number(sect.facilities?.trainingGround) || 0;
  const libraryLv = Number(sect.facilities?.library) || 0;
  const apothecaryLv = Number(sect.facilities?.apothecary) || 0;
  const escortLv = Number(sect.facilities?.escortAgency) || 0;

  let baseIncome =
    (sect.tier === 0 ? 0 : sect.tier * 32) +
    escortLv * 48 +
    Math.floor((sect.resources.reputation || 0) * (sect.tier === 0 ? 0.02 : 0.08));
  if (policy === "mercantile") baseIncome = Math.round(baseIncome * 1.28);

  let vassalTributeIn = 0;
  for (const vid of sect.vassalIds || []) {
    const vSect = state.sects?.[vid];
    if (vSect && vSect.status === "active") vassalTributeIn += 22 + (vSect.tier || 0) * 16;
  }
  baseIncome += vassalTributeIn;

  let suzerainTributeOut = 0;
  if (sect.suzerainId && state.sects?.[sect.suzerainId]?.status === "active") {
    suzerainTributeOut = Math.max(12, Math.round(baseIncome * 0.15));
    state.sects[sect.suzerainId].resources.silver += suzerainTributeOut;
  }

  let memberUpkeep = 0;
  for (const m of aliveNow) {
    const con = getConstitutionInfo(m);
    const base = m.status === "retired" ? 7 : m.recruitType === "guest" ? 28 : 14;
    const winterExtra = isWinter && !(con?.id === "yang_block" && con.awakened) ? 1.35 : 1.0;
    memberUpkeep += Math.round(base * winterExtra);
  }
  const facilityUpkeep = Math.round((trainingLv + libraryLv + apothecaryLv + escortLv) * 9 * (isWinter ? 1.25 : 1.0));
  let upkeep = memberUpkeep + facilityUpkeep + suzerainTributeOut;
  if (policy === "secluded") upkeep = Math.round(upkeep * 0.80);

  const netSilver = baseIncome - upkeep;
  const wentDeficit = (sect.resources.silver || 0) + netSilver < 0;
  sect.resources.silver = Math.max(0, (sect.resources.silver || 0) + netSilver);

  if (policy === "mercantile" && state.meta.season === 1) {
    for (const other of Object.values(state.sects || {})) {
      if (!other.isPlayer && other.status === "active" && other.alignment === "정파") {
        sect.relations[other.id] = clamp((sect.relations[other.id] || 0) - 3, -100, 100);
        other.relations[sect.id] = clamp((other.relations[sect.id] || 0) - 3, -100, 100);
      }
    }
  }

  let herbsGained = 0;
  if (apothecaryLv >= 2 && Math.random() < apothecaryLv * 0.16) {
    herbsGained = 1;
    sect.resources.herbs = (sect.resources.herbs || 0) + 1;
  }

  // 4) 활동 제자 수련 · 숙련 100 초식 각성 수집 · 회복
  const trainingResults = [];
  const awakenedArts = [];
  for (const m of aliveNow) {
    if (m.status !== "active") continue;
    const focus = discipleFocusMap[m.id] || "balanced";
    const res = trainDisciple(state, m.id, { focus });
    if (res.ok) {
      trainingResults.push(res);
      if (res.newlyAwakenedArts?.length) awakenedArts.push(...res.newlyAwakenedArts);
    }
  }
  const recoveryResults = processRecovery(state, sect.id);

  // 5) 문파 내 인물 관계망 자연 발전 & 돌발 사건 생성
  processNaturalBondsAndEvents(state, sect, aliveNow);

  // 6) 충성도 변동 및 이탈 · 동반 이탈 · 배신 분파
  processLoyaltyAndBetrayal(state, sect, aliveNow, wentDeficit);

  // 7) 다음 분기 의뢰 갱신
  refreshCommissions(state);

  return {
    economy: { baseIncome, upkeep, netSilver, herbsGained, wentDeficit, isWinter },
    trainingResults,
    awakenedArts,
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
  if (host) {
    const hostPeer = Object.values(state.characters || {}).find((c) => c.sectId === host.id && c.status === "active");
    if (hostPeer && !char.bonds?.[hostPeer.id]) {
      const bType = Math.random() < 0.25 ? "lover" : "sworn";
      const reason = bType === "lover" ? `${host.name} 유학 시절 인연을 맺은 도려` : `${host.name} 유학 중 사귄 평생의 지기`;
      setBond(char, hostPeer, bType, bType === "lover" ? 75 : 62, reason, true);
      extra = ` ${host.name}의 ${fullName(hostPeer)}과(와) ${bType === "lover" ? "도려의 연" : "지기의 정"}을 맺었다.`;
    }
    const hostArt = (host.ownedArtIds || [])
      .map((id) => state.martialArts?.[id])
      .find((a) => a && a.rankIndex <= 2 && !char.learnedArts?.[a.id]);
    if (hostArt && Math.random() < 0.45) {
      char.learnedArts[hostArt.id] = { mastery: 22, equipped: false, awakened: false };
      extra += ` 교류 중 '${hostArt.name}'의 초식 일부를 익혀 돌아왔다.`;
    }
  }

  pushLog(state, {
    type: "exchange_return",
    importance: 2,
    refs: { sectIds: [sect.id, host?.id].filter(Boolean), charIds: [char.id] },
    narrative: `${cal} ${year}년 ${seasonText}, ${act.targetSectName || "우호 문파"} 유학을 마친 ${fullName(char)}이(가) 한층 넓어진 안목으로 귀환했다.${extra}`
  });
}

function resolveRoamingReturn(state, sect, char, totalTurns) {
  const year = state.meta.worldYear;
  const cal = getCal(state);
  const seasonText = SEASONS[state.meta.season] || "";
  const name = fullName(char);
  const con = getConstitutionInfo(char);

  char.realm.exp = Number(clamp((char.realm.exp || 0) + totalTurns * 1.3, 0, 100).toFixed(2));
  char.feats = char.feats || { duelsWon: 0, commissionsDone: 0 };
  char.feats.duelsWon += 1;
  sect.resources.intel = (sect.resources.intel || 0) + 1;

  const roll = Math.random();
  let outcomeText = "강호 각지의 무인들과 검을 섞으며 견문을 넓히고 귀환했다.";
  let imp = 2;
  const artIds = [];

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
      sect.resources.reputation += 22;
      if (!char.title && char.realm.rankIndex >= 2) {
        char.title = `${pick(["청풍", "적월", "유운", "비영", "고검"])}객`;
        outcomeText = `강호 비무에서 이름을 떨쳐 '${char.title}' 별호를 얻고 금의환향했다.`;
      }
    }
  } else if (roll < 0.45) {
    // 타 문파 고수와 인연(지기·도려·원수) 형성
    const outs = Object.values(state.characters || {}).filter((c) => c.status === "active" && c.sectId && c.sectId !== sect.id);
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
}

function processNaturalBondsAndEvents(state, sect, aliveMembers) {
  const active = aliveMembers.filter((m) => m.status === "active");

  // 1) 같은 배분·같은 사부 동문 간 자연 인연 (나이 역전 시 질투, 일반은 지기)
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

  // 2) 분기 돌발 사건 생성 (이미 대기 사건 없을 때 약 16%)
  if (state.world.pendingSectEvent || Math.random() > 0.16) return;

  const otherSects = Object.values(state.sects || {}).filter((s) => s.status === "active" && !s.isPlayer);

  // (A) 문파 내 질투·라이벌 폭발 -> 연무장 하극상
  const rivalPair = active
    .map((a) => {
      const targetId = Object.keys(a.bonds || {}).find((id) => a.bonds[id].type === "rival" && active.some((x) => x.id === id));
      return targetId ? { a, b: state.characters[targetId] } : null;
    })
    .filter(Boolean)[0];

  if (rivalPair && Math.random() < 0.5) {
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
    return;
  }

  if (otherSects.length === 0) return;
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
        { key: "attend", label: "예물(60냥) 지참 참석 (우호+18 · 명성+15 · 정보+2)" },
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
        { key: "defend", label: "본 문파 제자를 두둔 (충성+12 · 명성+8 · 우호-20)" }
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
        { key: "extradite", label: "포박해 원 문파로 인도 (은자+95 · 우호+24 · 명성+14)" },
        { key: "accept", label: "수용해 객경·비급 확보 (원 문파와 즉각 불화 -65)" }
      ]
    };
  }
}

function processLoyaltyAndBetrayal(state, sect, members, wentDeficit) {
  const year = state.meta.worldYear;
  const cal = getCal(state);
  const seasonText = SEASONS[state.meta.season] || "";

  for (const m of members) {
    if (m.id === sect.leaderId || m.status === "retired" || m.status === "dead") continue;

    // 은인·경애 유대가 수장/동문에게 있으면 충성도 하락 방어
    const hasRespectShield = Object.entries(m.bonds || {}).some(
      ([oid, b]) => b.type === "respect" && state.characters?.[oid]?.sectId === sect.id && state.characters[oid].status !== "dead"
    );

    if (wentDeficit) {
      const drop = m.recruitType === "guest" ? 9 : 4;
      m.loyalty = clamp((m.loyalty ?? 60) - (hasRespectShield ? Math.ceil(drop * 0.5) : drop), 0, 100);
    }
    if (m.status === "injured") {
      m.loyalty = clamp((m.loyalty ?? 60) - 3, 0, 100);
    }
    if (!wentDeficit && m.recruitType !== "guest" && sect.policy !== "strict") {
      m.loyalty = clamp((m.loyalty ?? 70) + 1, 0, 100);
    }

    // 충성도 30 미만 시 이탈 · 결의형제 동반 이탈 · 비급 유출 · 배신 분파
    if ((m.loyalty ?? 70) < 30 && Math.random() < 0.24) {
      const name = fullName(m);
      const stolenArtId =
        sect.ownedArtIds.length > 1 && Math.random() < 0.45
          ? sect.ownedArtIds[sect.ownedArtIds.length - 1]
          : null;

      // 결의·도려 동문 동반 이탈 확인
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
          resources: { silver: 150, pills: 0, elixirs: 0, herbs: 1, intel: 0, reputation: 30 },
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
