// jianghuEvents.js
import {
  REALM_NAMES,
  MARTIAL_ART_CATEGORIES,
  STYLE_TAGS,
  ELEMENT_TAGS,
  FORBIDDEN_ART_TYPES,
  getCategoryPreset,
  getYearRealmCap,
  calculateSectHistoryBreakdown
} from "./realmRules.js";
import {
  generateMartialArtName,
  generateArtMoves,
  generatePersonalGearName
} from "./naming.js";
import {
  calculateCombatPower,
  simulateDuel,
  simulateSectMatch,
  simulateSectWar
} from "./combat.js";

const SEASONS = ["", "봄", "여름", "가을", "겨울"];
const WEAPON_CATEGORIES = ["검법", "도법", "창법", "봉·곤법", "기문병기"];

function clamp(val, min, max) {
  return Math.max(min, Math.min(max, val));
}

function pick(arr) {
  return arr[Math.floor(Math.random() * arr.length)];
}

function randInt(min, max) {
  return min + Math.floor(Math.random() * (max - min + 1));
}

function fullName(c) {
  return c ? `${c.familyName || ""}${c.givenName || ""}` : "미상";
}

function getCal(state) {
  return state.world?.dimension?.calendarName || "신력";
}

function nextId(state, prefix) {
  state.meta.seq = (state.meta.seq || 1) + 1;
  return `${prefix}_${String(state.meta.seq).padStart(4, "0")}`;
}

function getPlayerSect(state) {
  return state.sects?.[state.meta.playerSectId] || null;
}

function getActiveNpcSects(state) {
  return Object.values(state.sects || {}).filter((s) => s.status === "active" && !s.isPlayer);
}

function getActiveMembers(state, sectId) {
  return Object.values(state.characters || {}).filter(
    (c) => c.sectId === sectId && c.status === "active"
  );
}

function syncHistoryScore(state, sect) {
  if (!sect) return;
  sect.historyScore = calculateSectHistoryBreakdown(state, sect).total;
}

function pushEventLog(state, events, payload) {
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
  if (Array.isArray(events)) events.push(log);
  return log;
}

function adjustRelation(sectA, sectB, delta) {
  if (!sectA || !sectB || sectA.id === sectB.id) return;
  sectA.relations = sectA.relations || {};
  sectB.relations = sectB.relations || {};
  sectA.relations[sectB.id] = clamp((sectA.relations[sectB.id] || 0) + delta, -100, 100);
  sectB.relations[sectA.id] = clamp((sectB.relations[sectA.id] || 0) + delta, -100, 100);
}

// =========================================================
// 0. 금기 마공 비급 생성 공용 헬퍼 (경매장 · 유적 · 이단 기연 공용)
// =========================================================
export function createForbiddenArt(state, options = {}) {
  const year = state.meta.worldYear;
  const yearCap = getYearRealmCap(year);
  const rankIndex = clamp(
    Number.isFinite(options.rankIndex) ? options.rankIndex : Math.min(yearCap, Math.max(2, Math.floor(year / 45) + 2)),
    1,
    Math.min(6, yearCap)
  );
  const forbiddenType = FORBIDDEN_ART_TYPES[options.forbiddenType]
    ? options.forbiddenType
    : pick(["absorb", "blood", "soul"]);
  const fSpec = FORBIDDEN_ART_TYPES[forbiddenType];
  const catPool =
    forbiddenType === "absorb" ? ["내가심법", "속성기공", "장법"] :
    forbiddenType === "blood" ? ["도법", "권법", "장법", "속성기공"] :
    ["음공·진법", "독공", "지·조법", "속성기공"];
  const category = options.category || pick(catPool);
  const preset = getCategoryPreset(category);
  const styleTag = forbiddenType === "blood" ? "패" : forbiddenType === "soul" ? "환" : "변";
  const element = forbiddenType === "blood" ? "양" : "음";
  const usedNames = new Set(Object.values(state.martialArts || {}).map((a) => a?.name).filter(Boolean));

  const name = generateMartialArtName({
    category,
    styleTag,
    element,
    rankIndex,
    isForbidden: true,
    forbiddenType,
    pool: state.world?.namingPool,
    usedNames
  });

  const artId = nextId(state, "art");
  const art = {
    id: artId,
    name,
    category,
    styleTag,
    element,
    rankIndex,
    integrity: options.integrity || "intact",
    isForbidden: true,
    forbiddenType,
    discoveredByWorld: false,
    originSectId: options.originSectId || null,
    creatorId: options.creatorId || null,
    createdYear: year,
    evolution: {
      parentArtId: null,
      generation: 1,
      keywords: [fSpec.name.slice(0, 2), styleTag, category],
      schismDoctrine: null
    },
    combat: {
      powerCoef: Number((1.16 + rankIndex * 0.14).toFixed(2)),
      qiCost: 14 + rankIndex * 3,
      counterTags: [...preset.counterTags],
      weakTags: [...preset.weakTags]
    },
    lore: {
      summary: `${fSpec.desc} 금기를 깨는 대가로 단기간에 경지를 끌어올리는 사악한 비급.`,
      moves: generateArtMoves({
        artName: name,
        category,
        styleTag,
        element,
        isForbidden: true,
        forbiddenType,
        count: 3
      })
    },
    enlightenmentNotes: []
  };

  state.martialArts[artId] = art;
  return art;
}

// =========================================================
// 1. 매 분기 강호 양방향 이벤트 총괄 진입점
// =========================================================
export function processJianghuEventsTurn(state) {
  const events = [];
  const playerSect = getPlayerSect(state);
  if (!playerSect || playerSect.status !== "active") {
    return { events, triggered: null };
  }

  const turn = state.meta.turn;
  const year = state.meta.worldYear;
  const season = state.meta.season;

  // 지난 분기 미처리 대기 이벤트 자동 만료 정리
  if (state.world.pendingEnvoy && turn > (state.world.pendingEnvoy.deadlineTurn || 0)) {
    autoExpireEnvoy(state, events);
  }
  if (state.world.pendingAuction && (year > state.world.pendingAuction.year || season > 2)) {
    const res = finalizeAuction(state);
    if (res.ok && res.logs?.length) events.push(...res.logs);
  }
  if (state.world.pendingCourt && year > state.world.pendingCourt.year) {
    const res = resolveCourtEdict(state, "refuse");
    if (res.ok && res.log) events.push(res.log);
  }
  if (state.world.pendingAssassin && turn > (state.world.pendingAssassin.deadlineTurn || 0)) {
    const res = resolveAssassinRaid(state, "auto_guard");
    if (res.ok && res.log) events.push(res.log);
  }

  // 봉문(封門) 중인 문파는 외부 사신·경매·살수 야습이 차단됨 (단, 조정 칙서는 예외 가능)
  const isLocked = Boolean(playerSect.seclusionLock);
  let triggered = null;

  // 1) 10년 주기 강호 경매장 개장 (봄, 10년+, 위기/봉문 아닐 때)
  if (
    !isLocked &&
    season === 1 &&
    year >= 10 &&
    !state.world.activeCrisis &&
    !state.world.pendingAuction &&
    year - (state.world.lastAuctionYear || 0) >= 10
  ) {
    openGrandAuction(state, events);
    triggered = "auction";
  }

  // 2) 살수문 야습 (혈원 세력이 존재할 때, 8분기 쿨타임)
  if (
    !isLocked &&
    !state.world.pendingAssassin &&
    !state.world.pendingEnvoy &&
    turn - (state.world.lastAssassinTurn || 0) >= 8
  ) {
    if (tryTriggerAssassinRaid(state, events)) {
      triggered = triggered || "assassin";
    }
  }

  // 3) 조정(관부) 특무기관 개입 (일대명문 Tier 2+ 또는 무림공적 · 12년 쿨타임)
  if (
    !state.world.pendingCourt &&
    !state.world.activeCrisis &&
    season === 3 &&
    year >= 15 &&
    ((playerSect.tier || 0) >= 2 || playerSect.publicEnemy) &&
    year - (state.world.lastCourtYear || 0) >= 12
  ) {
    if (Math.random() < (playerSect.publicEnemy ? 0.45 : 0.25)) {
      triggerCourtIntervention(state, events);
      triggered = triggered || "court";
    }
  }

  // 4) 타 문파 사신 · 도전장 (양방향 외교 · 4분기 쿨타임)
  if (
    !isLocked &&
    !state.world.pendingEnvoy &&
    !state.world.pendingAssassin &&
    !state.world.activeCrisis &&
    turn - (state.world.lastEnvoyTurn || 0) >= 4
  ) {
    if (tryTriggerIncomingEnvoy(state, events)) {
      triggered = triggered || "envoy";
    }
  }

  return { events, triggered };
}

// =========================================================
// 2. 타 문파 사신 방문 & 도전장 (양방향 외교 8종)
// =========================================================
function tryTriggerIncomingEnvoy(state, events) {
  const playerSect = getPlayerSect(state);
  const npcs = getActiveNpcSects(state).filter((s) => getActiveMembers(state, s.id).length > 0);
  if (!playerSect || npcs.length === 0) return false;

  // 기본 발생 확률 (무림공적이나 혈원이 있으면 상승)
  const hasHostile = npcs.some((s) => (playerSect.relations?.[s.id] || 0) <= -30);
  const baseProb = playerSect.publicEnemy ? 0.55 : hasHostile ? 0.42 : 0.34;
  if (Math.random() > baseProb) return false;

  const year = state.meta.worldYear;
  const season = state.meta.season;
  const turn = state.meta.turn;
  const cal = getCal(state);

  const candidates = [];

  for (const s of npcs) {
    const rel = Number(playerSect.relations?.[s.id] || 0);
    const sameRegion = s.regionId === playerSect.regionId;
    const isBranchPair =
      s.lineage?.parentSectId === playerSect.id || playerSect.lineage?.parentSectId === s.id;
    const isAllied = playerSect.pacts?.[s.id] === "alliance";
    const isSuzerain = playerSect.suzerainId === s.id;
    const isVassal = s.suzerainId === playerSect.id;

    // (1) 산문 습격 (혈원 -70 이하 또는 무림공적 토벌 정파)
    if ((rel <= -70 || (playerSect.publicEnemy && s.alignment === "정파" && s.tier >= 1)) && !isAllied) {
      candidates.push({ type: "raid", sect: s, weight: playerSect.publicEnemy ? 26 : 20 });
    }
    // (2) 화친 사신 (적대 -30 이하이면서 본 문파보다 약세)
    if (rel <= -30 && (s.historyScore || 0) < (playerSect.historyScore || 0) * 0.9 && (s.resources?.silver || 0) >= 80) {
      candidates.push({ type: "peace_envoy", sect: s, weight: 10 });
    }
    // (3) 강대 NPC -> 약소 본문 자릿세·의탁 압박
    if (
      (playerSect.tier || 0) <= 1 &&
      (s.tier || 0) >= (playerSect.tier || 0) + 2 &&
      !isAllied &&
      !isSuzerain &&
      rel < 30 &&
      (sameRegion || s.alignment === "사파" || s.alignment === "마교")
    ) {
      candidates.push({ type: "extortion", sect: s, weight: sameRegion ? 20 : 12 });
    }
    // (4) 약소 NPC -> 강대 본문 산하 의탁 청원
    if (
      (playerSect.tier || 0) >= 2 &&
      (s.tier || 0) <= (playerSect.tier || 0) - 2 &&
      !s.suzerainId &&
      !isVassal &&
      rel >= 0
    ) {
      candidates.push({ type: "vassal_plea", sect: s, weight: 14 });
    }
    // (5) 정식 비무 도전장 (도장 깨기 — 경쟁, 동일 거점, 분파 정통성 대결)
    if (rel > -70 && rel < 20 && !isAllied && !isSuzerain && !isVassal) {
      const w = (isBranchPair ? 24 : 0) + (sameRegion ? 14 : 0) + (rel <= -25 ? 14 : 7);
      candidates.push({ type: "challenge", sect: s, weight: w });
    }
    // (6) 우호 문파 축하 예물 증정
    if (rel >= 25 || isAllied || isVassal) {
      candidates.push({ type: "gift", sect: s, weight: isAllied ? 16 : 11 });
    }
    // (7) 우호 문파 친선 교류전 초청
    if (rel >= 25 || isAllied) {
      candidates.push({ type: "friendly_invite", sect: s, weight: 12 });
    }
    // (8) 우호 문파 혈맹 / 비급 교환 역제안
    if (rel >= 50) {
      const theirOffer = (s.ownedArtIds || [])
        .map((id) => state.martialArts?.[id])
        .find((a) => a && a.integrity === "intact" && !a.isForbidden && !playerSect.ownedArtIds.includes(a.id));
      const myOffer = (playerSect.ownedArtIds || [])
        .map((id) => state.martialArts?.[id])
        .find((a) => a && a.integrity === "intact" && !a.isForbidden && !s.ownedArtIds.includes(a.id));

      if (!isAllied || (theirOffer && myOffer)) {
        candidates.push({
          type: "exchange_offer",
          sect: s,
          extra: { isAllied, theirOffer, myOffer },
          weight: 13
        });
      }
    }
  }

  if (candidates.length === 0) return false;

  const totalWeight = candidates.reduce((sum, c) => sum + c.weight, 0);
  let r = Math.random() * totalWeight;
  let picked = candidates[0];
  for (const c of candidates) {
    r -= c.weight;
    if (r <= 0) {
      picked = c;
      break;
    }
  }

  const from = picked.sect;
  const envoyId = nextId(state, "env");
  let envoy = null;

  if (picked.type === "gift") {
    const silver = 45 + (from.tier || 0) * 20;
    const herbs = Math.random() < 0.6 ? 2 : 0;
    const intel = herbs === 0 ? 2 : 1;
    envoy = {
      id: envoyId,
      type: "gift",
      fromSectId: from.id,
      fromSectName: from.name,
      year,
      season,
      deadlineTurn: turn + 1,
      title: `${from.name}의 우호 사신 방문`,
      desc: `'${from.name}'에서 본 문파의 번영을 기원하며 은자 ${silver}냥${herbs ? `, 약재 ${herbs}개` : ""}${intel ? `, 강호 정보 ${intel}` : ""}을 예물로 보내왔습니다.`,
      payload: { silver, herbs, intel },
      options: [
        { key: "accept", label: `정중히 수령 (은자+${silver} · 우호+8)` },
        { key: "reciprocate", label: `답례품(60냥) 회신 (명성+6 · 우호+18)` }
      ]
    };
  } else if (picked.type === "friendly_invite") {
    envoy = {
      id: envoyId,
      type: "friendly_invite",
      fromSectId: from.id,
      fromSectName: from.name,
      year,
      season,
      deadlineTurn: turn + 1,
      title: `${from.name}의 친선 연무 교류전 초청`,
      desc: `'${from.name}'의 사신이 찾아와 양 문파 젊은 제자들의 기량을 겨루는 친선 교류전을 청했습니다. (살기 없음 · 경험치·우호·인연 형성)`,
      payload: {},
      options: [
        { key: "accept_lineup", label: "출전 편성 후 교류전 응낙", needsLineup: true, lineupKind: "envoy_friendly" },
        { key: "decline", label: "정중히 사양 (우호-4)" }
      ]
    };
  } else if (picked.type === "exchange_offer") {
    const { isAllied, theirOffer, myOffer } = picked.extra;
    if (!isAllied && Math.random() < 0.55) {
      envoy = {
        id: envoyId,
        type: "alliance_offer",
        fromSectId: from.id,
        fromSectName: from.name,
        year,
        season,
        deadlineTurn: turn + 1,
        title: `${from.name}의 세교 혈맹 제안`,
        desc: `'${from.name}'에서 오랜 우의를 바탕으로 양 문파가 환란을 함께하는 혈맹을 맺자고 먼저 사신을 보내왔습니다. (예식 비용 부담 없음)`,
        payload: {},
        options: [
          { key: "accept", label: "혈맹 수락 (혈맹 체결 · 우호+20 · 명성+8)" },
          { key: "decline", label: "시기상조라며 거절 (우호-8)" }
        ]
      };
    } else if (theirOffer && myOffer) {
      envoy = {
        id: envoyId,
        type: "art_exchange_offer",
        fromSectId: from.id,
        fromSectName: from.name,
        year,
        season,
        deadlineTurn: turn + 1,
        title: `${from.name}의 장경각 비급 교환 제안`,
        desc: `'${from.name}'에서 자신들의 '${theirOffer.name}'(${REALM_NAMES[theirOffer.rankIndex]}·${theirOffer.category})과 본 문파의 '${myOffer.name}' 사본을 맞교환하자고 제안했습니다.`,
        payload: { theirArtId: theirOffer.id, myArtId: myOffer.id },
        options: [
          { key: "accept", label: `비급 맞교환 수락 ('${theirOffer.name}' 획득 · 우호+12)` },
          { key: "decline", label: "비전 유출 불가로 거절 (우호-5)" }
        ]
      };
    } else {
      return false;
    }
  } else if (picked.type === "challenge") {
    const isBranch =
      from.lineage?.parentSectId === playerSect.id || playerSect.lineage?.parentSectId === from.id;
    envoy = {
      id: envoyId,
      type: "challenge",
      fromSectId: from.id,
      fromSectName: from.name,
      year,
      season,
      deadlineTurn: turn + 1,
      title: isBranch
        ? `분파 정통성 도전장: ${from.name}`
        : `문파 비무 도전장: ${from.name}`,
      desc: isBranch
        ? `같은 뿌리에서 갈라진 '${from.name}'이(가) 정통성을 가려보자며 정예 3인을 이끌고 산문 앞에 도전장을 내밀었습니다.`
        : `'${from.name}'의 고수들이 본 문파의 무학 수준을 시험하겠다며 3인 연승 비무(도장 깨기)를 신청해 왔습니다. 거절하면 강호의 비웃음을 삽니다.`,
      payload: { isBranch },
      options: [
        { key: "accept_lineup", label: "출전 편성 후 비무 응전 (승리 시 명성 대폭↑)", needsLineup: true, lineupKind: "envoy_challenge" },
        { key: "decline", label: "도전 거절 (안전 · 명성-14 · 제자 충성-3)" }
      ]
    };
  } else if (picked.type === "extortion") {
    const tribute = 75 + (from.tier || 2) * 25;
    envoy = {
      id: envoyId,
      type: "extortion",
      fromSectId: from.id,
      fromSectName: from.name,
      year,
      season,
      deadlineTurn: turn + 1,
      title: `${from.name}의 자릿세 · 복종 압박`,
      desc: `거대 세력 '${from.name}'의 사자가 오만한 태도로 찾아와 보호비 은자 ${tribute}냥을 바치거나 산하로 들어오라고 협박합니다.`,
      payload: { tribute },
      options: [
        { key: "pay", label: `은자 ${tribute}냥 상납하고 굴복 (생존 · 제자 충성-5)` },
        { key: "vassal", label: `${from.name} 산하 의탁 수용 (분기 공납 15% · 보호)` },
        { key: "resist_lineup", label: "모욕을 거부하고 항전 편성 (즉각 비무 · 우호-35)", needsLineup: true, lineupKind: "envoy_challenge" }
      ]
    };
  } else if (picked.type === "vassal_plea") {
    envoy = {
      id: envoyId,
      type: "vassal_plea",
      fromSectId: from.id,
      fromSectName: from.name,
      year,
      season,
      deadlineTurn: turn + 1,
      title: `${from.name}의 산하 의탁 청원`,
      desc: `약소 세력 '${from.name}'이(가) 본 문파의 위세를 우러러 매 분기 공납을 바치고 산하 문파로 들어가겠다고 청원해 왔습니다.`,
      payload: {},
      options: [
        { key: "accept", label: "산하 편입 수용 (분기 공납 확보 · 명성+10)" },
        { key: "decline", label: "거절 (우호-6)" }
      ]
    };
  } else if (picked.type === "raid") {
    const appeaseSilver = Math.max(120, Math.round((playerSect.resources.silver || 0) * 0.35));
    envoy = {
      id: envoyId,
      type: "raid",
      fromSectId: from.id,
      fromSectName: from.name,
      year,
      season,
      deadlineTurn: turn + 1,
      title: playerSect.publicEnemy
        ? `무림공적 토벌대 산문 습격: ${from.name}`
        : `혈원 숙적 산문 습격: ${from.name}`,
      desc: playerSect.publicEnemy
        ? `금기 마공 발각을 명분으로 '${from.name}'이(가) 정예 토벌대를 이끌고 산문 앞까지 들이닥쳤습니다!`
        : `불구대천의 숙적 '${from.name}'이(가) 전면 혈전을 선포하며 산문을 포위했습니다!`,
      payload: { appeaseSilver },
      options: [
        { key: "defend_lineup", label: "정예 편성 후 산문 방어 전면전 (생사 결전)", needsLineup: true, lineupKind: "envoy_raid" },
        { key: "appease", label: `배상금 ${appeaseSilver}냥 바치고 휴전 (명성-22 · 우호+35)` }
      ]
    };
  } else if (picked.type === "peace_envoy") {
    const offerSilver = Math.min(180, Math.max(60, Math.round((from.resources.silver || 100) * 0.25)));
    envoy = {
      id: envoyId,
      type: "peace_envoy",
      fromSectId: from.id,
      fromSectName: from.name,
      year,
      season,
      deadlineTurn: turn + 1,
      title: `${from.name}의 화친 사신 방문`,
      desc: `그동안 적대해 온 '${from.name}'이(가) 은자 ${offerSilver}냥을 화친 예물로 들고 와 묵은 원한을 털어내자고 청했습니다.`,
      payload: { offerSilver },
      options: [
        { key: "accept", label: `화친 수락 (은자+${offerSilver} · 관계 중립 회복)` },
        { key: "reject", label: "사신을 쫓아낸다 (우호-15)" }
      ]
    };
  }

  if (!envoy) return false;
  state.world.pendingEnvoy = envoy;
  state.world.lastEnvoyTurn = turn;

  pushEventLog(state, events, {
    type: `envoy_${envoy.type}`,
    importance: envoy.type === "raid" || envoy.type === "challenge" ? 3 : 2,
    refs: { sectIds: [playerSect.id, from.id] },
    outcome: { envoyType: envoy.type, fromSectId: from.id },
    narrative: `${cal} ${year}년 ${SEASONS[season] || ""}, ${envoy.title} — ${envoy.desc}`
  });

  return true;
}

function autoExpireEnvoy(state, events) {
  const env = state.world.pendingEnvoy;
  if (!env) return;
  if (env.type === "raid") {
    const res = resolveEnvoy(state, "appease");
    if (res.ok && res.log) events.push(res.log);
  } else if (env.type === "challenge") {
    const res = resolveEnvoy(state, "decline");
    if (res.ok && res.log) events.push(res.log);
  } else {
    state.world.pendingEnvoy = null;
  }
}

export function resolveEnvoy(state, choiceKey, options = {}) {
  const env = state.world.pendingEnvoy;
  const playerSect = getPlayerSect(state);
  if (!env || !playerSect) {
    return { ok: false, reason: "처리할 타 문파 사신·도전장이 없습니다." };
  }

  const from = state.sects?.[env.fromSectId];
  const year = state.meta.worldYear;
  const cal = getCal(state);
  const seasonText = SEASONS[state.meta.season] || "";

  if (!from || from.status !== "active") {
    state.world.pendingEnvoy = null;
    return { ok: false, reason: "상대 세력이 더 이상 존재하지 않습니다." };
  }

  // 1) 예물 증정
  if (env.type === "gift") {
    const { silver = 0, herbs = 0, intel = 0 } = env.payload || {};
    if (choiceKey === "reciprocate") {
      if ((playerSect.resources.silver || 0) < 60) {
        return { ok: false, reason: "답례품 준비에 필요한 은자(60냥)가 부족합니다." };
      }
      playerSect.resources.silver = playerSect.resources.silver - 60 + silver;
      playerSect.resources.herbs = (playerSect.resources.herbs || 0) + herbs;
      playerSect.resources.intel = (playerSect.resources.intel || 0) + intel;
      playerSect.resources.reputation += 6;
      adjustRelation(playerSect, from, 18);
    } else {
      playerSect.resources.silver += silver;
      playerSect.resources.herbs = (playerSect.resources.herbs || 0) + herbs;
      playerSect.resources.intel = (playerSect.resources.intel || 0) + intel;
      adjustRelation(playerSect, from, 8);
    }
    state.world.pendingEnvoy = null;
    syncHistoryScore(state, playerSect);
    const log = pushEventLog(state, null, {
      type: "envoy_gift_resolved",
      importance: 1,
      refs: { sectIds: [playerSect.id, from.id] },
      narrative: `${cal} ${year}년 ${seasonText}, ${from.name}이(가) 보낸 예물을 ${choiceKey === "reciprocate" ? "받고 정중한 답례를 회신해 두터운 교분을 쌓았다" : "정중히 수령하고 사의를 표했다"}.`
    });
    return { ok: true, log };
  }

  // 2) 친선 교류전 초청
  if (env.type === "friendly_invite") {
    state.world.pendingEnvoy = null;
    if (choiceKey === "decline") {
      adjustRelation(playerSect, from, -4);
      const log = pushEventLog(state, null, {
        type: "envoy_declined",
        importance: 1,
        refs: { sectIds: [playerSect.id, from.id] },
        narrative: `${cal} ${year}년 ${seasonText}, ${from.name}의 친선 교류전 초청을 사양했다.`
      });
      return { ok: true, log };
    }
    const matchRes = simulateSectMatch(state, playerSect.id, from.id, {
      mode: "winner_stays",
      friendly: true,
      teamAPlan: options.teamAPlan
    });
    if (!matchRes.ok) return matchRes;
    return { ok: true, matchResult: matchRes, battleKind: "friendly", log: matchRes.log };
  }

  // 3) 혈맹 역제안
  if (env.type === "alliance_offer") {
    state.world.pendingEnvoy = null;
    if (choiceKey === "accept") {
      playerSect.pacts = playerSect.pacts || {};
      from.pacts = from.pacts || {};
      playerSect.pacts[from.id] = "alliance";
      from.pacts[playerSect.id] = "alliance";
      adjustRelation(playerSect, from, 20);
      playerSect.resources.reputation += 8;
      syncHistoryScore(state, playerSect);
      const log = pushEventLog(state, null, {
        type: "alliance_formed",
        importance: 3,
        refs: { sectIds: [playerSect.id, from.id] },
        narrative: `${cal} ${year}년 ${seasonText}, ${from.name}의 제안에 화답해 양 문파가 세교의 혈맹을 체결했다.`
      });
      return { ok: true, log };
    }
    adjustRelation(playerSect, from, -8);
    const log = pushEventLog(state, null, {
      type: "envoy_declined",
      importance: 1,
      refs: { sectIds: [playerSect.id, from.id] },
      narrative: `${cal} ${year}년 ${seasonText}, ${from.name}의 혈맹 제안을 시기상조라며 정중히 거절했다.`
    });
    return { ok: true, log };
  }

  // 4) 비급 교환 역제안
  if (env.type === "art_exchange_offer") {
    state.world.pendingEnvoy = null;
    const { theirArtId, myArtId } = env.payload || {};
    const theirArt = theirArtId ? state.martialArts?.[theirArtId] : null;
    const myArt = myArtId ? state.martialArts?.[myArtId] : null;
    if (choiceKey === "accept" && theirArt && myArt) {
      if (!playerSect.ownedArtIds.includes(theirArt.id)) playerSect.ownedArtIds.push(theirArt.id);
      if (!from.ownedArtIds.includes(myArt.id)) from.ownedArtIds.push(myArt.id);
      adjustRelation(playerSect, from, 12);
      const log = pushEventLog(state, null, {
        type: "art_exchanged",
        importance: 3,
        refs: { sectIds: [playerSect.id, from.id], artIds: [theirArt.id, myArt.id] },
        narrative: `${cal} ${year}년 ${seasonText}, ${from.name}의 제안으로 '${theirArt.name}'과(와) '${myArt.name}'의 사본을 교환했다.`
      });
      return { ok: true, log };
    }
    adjustRelation(playerSect, from, -5);
    const log = pushEventLog(state, null, {
      type: "envoy_declined",
      importance: 1,
      refs: { sectIds: [playerSect.id, from.id] },
      narrative: `${cal} ${year}년 ${seasonText}, ${from.name}의 장경각 비급 교환 제안을 거절했다.`
    });
    return { ok: true, log };
  }

  // 5) 문파 비무 도전장 (도장 깨기)
  if (env.type === "challenge") {
    state.world.pendingEnvoy = null;
    if (choiceKey === "decline") {
      playerSect.resources.reputation = Math.max(0, playerSect.resources.reputation - 14);
      for (const m of getActiveMembers(state, playerSect.id)) {
        if (m.id !== playerSect.leaderId) m.loyalty = clamp((m.loyalty ?? 70) - 3, 0, 100);
      }
      syncHistoryScore(state, playerSect);
      const log = pushEventLog(state, null, {
        type: "challenge_declined",
        importance: 2,
        refs: { sectIds: [playerSect.id, from.id] },
        narrative: `${cal} ${year}년 ${seasonText}, ${playerSect.name}은(는) ${from.name}의 비무 도전장을 사양해 강호에 약세를 보였다는 뒷말이 돌았다 (명성 -14).`
      });
      return { ok: true, log };
    }
    const matchRes = simulateSectMatch(state, playerSect.id, from.id, {
      mode: "winner_stays",
      friendly: false,
      teamAPlan: options.teamAPlan
    });
    if (!matchRes.ok) return matchRes;
    // 찾아온 도장 깨기 격퇴 시 추가 명성 보너스
    if (matchRes.winnerSectId === playerSect.id) {
      playerSect.resources.reputation += 10;
      syncHistoryScore(state, playerSect);
    }
    return { ok: true, matchResult: matchRes, battleKind: "match", log: matchRes.log };
  }

  // 6) 강대 세력 자릿세 · 복종 압박
  if (env.type === "extortion") {
    const tribute = env.payload?.tribute || 100;
    if (choiceKey === "pay") {
      const paid = Math.min(playerSect.resources.silver || 0, tribute);
      playerSect.resources.silver -= paid;
      from.resources.silver += paid;
      adjustRelation(playerSect, from, 8);
      for (const m of getActiveMembers(state, playerSect.id)) {
        if (m.id !== playerSect.leaderId) m.loyalty = clamp((m.loyalty ?? 70) - 5, 0, 100);
      }
      state.world.pendingEnvoy = null;
      const log = pushEventLog(state, null, {
        type: "extortion_paid",
        importance: 2,
        refs: { sectIds: [playerSect.id, from.id] },
        narrative: `${cal} ${year}년 ${seasonText}, 세력 격차를 감안해 ${from.name}에 은자 ${paid}냥을 바치고 치욕을 삼켰다.`
      });
      return { ok: true, log };
    }
    if (choiceKey === "vassal") {
      playerSect.suzerainId = from.id;
      from.vassalIds = from.vassalIds || [];
      if (!from.vassalIds.includes(playerSect.id)) from.vassalIds.push(playerSect.id);
      adjustRelation(playerSect, from, 22);
      state.world.pendingEnvoy = null;
      const log = pushEventLog(state, null, {
        type: "vassal_pledged",
        importance: 3,
        refs: { sectIds: [playerSect.id, from.id] },
        narrative: `${cal} ${year}년 ${seasonText}, 생존을 위해 ${playerSect.name}이(가) ${from.name}의 산하로 들어가기로 약조했다.`
      });
      return { ok: true, log };
    }
    // resist_lineup
    state.world.pendingEnvoy = null;
    adjustRelation(playerSect, from, -35);
    const matchRes = simulateSectMatch(state, playerSect.id, from.id, {
      mode: "winner_stays",
      friendly: false,
      teamAPlan: options.teamAPlan
    });
    if (!matchRes.ok) return matchRes;
    if (matchRes.winnerSectId === playerSect.id) {
      playerSect.resources.reputation += 22;
      syncHistoryScore(state, playerSect);
    }
    return { ok: true, matchResult: matchRes, battleKind: "match", log: matchRes.log };
  }

  // 7) 약소 세력의 산하 의탁 청원
  if (env.type === "vassal_plea") {
    state.world.pendingEnvoy = null;
    if (choiceKey === "accept") {
      from.suzerainId = playerSect.id;
      playerSect.vassalIds = playerSect.vassalIds || [];
      if (!playerSect.vassalIds.includes(from.id)) playerSect.vassalIds.push(from.id);
      adjustRelation(playerSect, from, 25);
      playerSect.resources.reputation += 10;
      syncHistoryScore(state, playerSect);
      const log = pushEventLog(state, null, {
        type: "vassal_accepted",
        importance: 3,
        refs: { sectIds: [playerSect.id, from.id] },
        narrative: `${cal} ${year}년 ${seasonText}, ${playerSect.name}이(가) ${from.name}을(를) 산하 문파로 받아들여 세력을 넓혔다.`
      });
      return { ok: true, log };
    }
    adjustRelation(playerSect, from, -6);
    const log = pushEventLog(state, null, {
      type: "envoy_declined",
      importance: 1,
      refs: { sectIds: [playerSect.id, from.id] },
      narrative: `${cal} ${year}년 ${seasonText}, ${from.name}의 산하 의탁 청원을 거절했다.`
    });
    return { ok: true, log };
  }

  // 8) 혈원 / 무림공적 토벌 산문 습격 (방어전 시 플레이어가 defender -> teamBPlan!)
  if (env.type === "raid") {
    state.world.pendingEnvoy = null;
    if (choiceKey === "appease") {
      const cost = Math.min(playerSect.resources.silver || 0, env.payload?.appeaseSilver || 150);
      playerSect.resources.silver -= cost;
      from.resources.silver += cost;
      playerSect.resources.reputation = Math.max(0, playerSect.resources.reputation - 22);
      adjustRelation(playerSect, from, 35);
      syncHistoryScore(state, playerSect);
      const log = pushEventLog(state, null, {
        type: "raid_appeased",
        importance: 3,
        refs: { sectIds: [playerSect.id, from.id] },
        narrative: `${cal} ${year}년 ${seasonText}, 산문 앞까지 들이닥친 ${from.name}에 배상금 ${cost}냥을 내어주고 굴욕적인 휴전을 맺었다 (명성 -22).`
      });
      return { ok: true, log };
    }
    const warRes = simulateSectWar(state, from.id, playerSect.id, {
      teamBPlan: options.teamAPlan
    });
    if (!warRes.ok) return warRes;
    return { ok: true, matchResult: warRes, battleKind: "war", log: warRes.log };
  }

  // 9) 화친 사신
  if (env.type === "peace_envoy") {
    state.world.pendingEnvoy = null;
    if (choiceKey === "accept") {
      const gain = Math.min(from.resources.silver || 0, env.payload?.offerSilver || 80);
      from.resources.silver = Math.max(0, from.resources.silver - gain);
      playerSect.resources.silver += gain;
      playerSect.relations[from.id] = -5;
      from.relations[playerSect.id] = -5;
      const log = pushEventLog(state, null, {
        type: "peace_accepted",
        importance: 2,
        refs: { sectIds: [playerSect.id, from.id] },
        narrative: `${cal} ${year}년 ${seasonText}, ${from.name}이(가) 바친 화친금 ${gain}냥을 받고 양 문파의 적대 관계를 거두었다.`
      });
      return { ok: true, log };
    }
    adjustRelation(playerSect, from, -15);
    const log = pushEventLog(state, null, {
      type: "peace_rejected",
      importance: 2,
      refs: { sectIds: [playerSect.id, from.id] },
      narrative: `${cal} ${year}년 ${seasonText}, ${from.name}의 화친 사신을 일축해 양측의 골이 더욱 깊어졌다.`
    });
    return { ok: true, log };
  }

  state.world.pendingEnvoy = null;
  return { ok: false, reason: "알 수 없는 사신 유형입니다." };
}

// =========================================================
// 3. 10년 주기 강호 경매장 / 암시장 (개인 신병 · 영약 · 잔결 · 금기 마공 입찰)
// =========================================================
export function openGrandAuction(state, events = []) {
  const year = state.meta.worldYear;
  const cal = getCal(state);
  const yearCap = getYearRealmCap(year);
  const usedGearNames = new Set(Object.values(state.gears || {}).map((g) => g?.name).filter(Boolean));
  const usedArtNames = new Set(Object.values(state.martialArts || {}).map((a) => a?.name).filter(Boolean));
  const wealthyNpcs = getActiveNpcSects(state)
    .filter((s) => (s.resources?.silver || 0) >= 240)
    .sort((a, b) => (b.resources.silver || 0) - (a.resources.silver || 0));

  const pickNpcCeiling = (basePrice) => {
    const bidder = wealthyNpcs.length ? pick(wealthyNpcs.slice(0, 5)) : null;
    if (!bidder) return { bidder: null, maxBid: 0 };
    const budget = Math.floor((bidder.resources.silver || 0) * (0.35 + Math.random() * 0.25));
    const maxBid = Math.max(basePrice, Math.min(budget, Math.round(basePrice * (1.35 + Math.random() * 0.9))));
    return { bidder, maxBid };
  };

  const lots = [];

  // 매물 1: 개인 장착 명검/신병 (weapon)
  const wCat = pick(WEAPON_CATEGORIES);
  const wElem = pick(["무", "음", "양", "뢰"]);
  const wPower = clamp(28 + Math.floor(year / 20) * 5 + randInt(0, 14), 28, 72);
  const wName = generatePersonalGearName({ gearType: "weapon", element: wElem, usedNames: usedGearNames });
  usedGearNames.add(wName);
  const wBase = 180 + wPower * 4;
  const wNpc = pickNpcCeiling(wBase);
  lots.push({
    id: nextId(state, "lot"),
    kind: "gear",
    title: `${wName} (${wCat} 신병)`,
    desc: `개인 장착 병기 · 기본 무력 +${wPower} (${wCat} 주력 장착 시 +${Math.round(wPower * 1.25)})`,
    gearSpec: { name: wName, gearType: "weapon", weaponCategory: wCat, element: wElem, powerBonus: wPower, demonResist: 0 },
    currentBid: wBase,
    minIncrement: 35,
    highestBidderId: null,
    highestBidderName: "입찰 없음",
    npcRivalId: wNpc.bidder?.id || null,
    npcRivalName: wNpc.bidder?.name || null,
    npcMaxBid: wNpc.maxBid,
    status: "open"
  });

  // 매물 2: 보갑 또는 청심 영물 (방어 + 심마 저항)
  const isArmor = Math.random() < 0.5;
  const aType = isArmor ? "armor" : "accessory";
  const aPower = isArmor ? randInt(24, 48) : randInt(16, 32);
  const aDemon = isArmor ? randInt(10, 20) : randInt(22, 38);
  const aName = generatePersonalGearName({ gearType: aType, element: "무", usedNames: usedGearNames });
  const aBase = 160 + aPower * 3 + aDemon * 3;
  const aNpc = pickNpcCeiling(aBase);
  lots.push({
    id: nextId(state, "lot"),
    kind: "gear",
    title: `${aName} (${isArmor ? "호신 보갑" : "청심 영물"})`,
    desc: `개인 장착 장비 · 무력 +${aPower} · 심마 저항 +${aDemon}% (마공·주화입마 억제)`,
    gearSpec: { name: aName, gearType: aType, weaponCategory: null, element: "무", powerBonus: aPower, demonResist: aDemon },
    currentBid: aBase,
    minIncrement: 30,
    highestBidderId: null,
    highestBidderName: "입찰 없음",
    npcRivalId: aNpc.bidder?.id || null,
    npcRivalName: aNpc.bidder?.name || null,
    npcMaxBid: aNpc.maxBid,
    status: "open"
  });

  // 매물 3: 천지영약 1주
  const eBase = 360 + Math.min(240, Math.floor(year / 25) * 25);
  const eNpc = pickNpcCeiling(eBase);
  lots.push({
    id: nextId(state, "lot"),
    kind: "elixir",
    title: "천년 영지 · 천지영약 1주",
    desc: "절맥 100% 타통 · 돌파 확률 +16% · 복용 시 병목 즉시 해소 및 환골탈태(한계 확장) 기연",
    count: 1,
    currentBid: eBase,
    minIncrement: 50,
    highestBidderId: null,
    highestBidderName: "입찰 없음",
    npcRivalId: eNpc.bidder?.id || null,
    npcRivalName: eNpc.bidder?.name || null,
    npcMaxBid: eNpc.maxBid,
    status: "open"
  });

  // 매물 4: 고대 잔결 비급 또는 금기 마공 1권
  const sellForbidden = Math.random() < 0.45;
  if (sellForbidden) {
    const fType = pick(["absorb", "blood", "soul"]);
    const fRank = clamp(Math.min(yearCap, 2 + Math.floor(year / 50)), 2, 5);
    const fSpec = FORBIDDEN_ART_TYPES[fType];
    const fBase = 260 + fRank * 75;
    const fNpc = pickNpcCeiling(fBase);
    lots.push({
      id: nextId(state, "lot"),
      kind: "forbidden_art",
      title: `암시장 금기 비급 (${REALM_NAMES[fRank]}급 ${fSpec.name})`,
      desc: `수련 ×${fSpec.speedMult} · 전투력 +${Math.round(fSpec.powerBonus * 100)}% (심마 누적 · 발각 시 무림공적 위험)`,
      artSpec: { rankIndex: fRank, forbiddenType: fType },
      currentBid: fBase,
      minIncrement: 45,
      highestBidderId: null,
      highestBidderName: "입찰 없음",
      npcRivalId: fNpc.bidder?.id || null,
      npcRivalName: fNpc.bidder?.name || null,
      npcMaxBid: fNpc.maxBid,
      status: "open"
    });
  } else {
    const lostExisting = Object.values(state.martialArts || {}).find((a) => a.integrity === "lost");
    const rCat = lostExisting ? lostExisting.category : pick(MARTIAL_ART_CATEGORIES);
    const rRank = lostExisting ? lostExisting.rankIndex : clamp(Math.min(yearCap, 2 + Math.floor(year / 45)), 2, 5);
    const rName = lostExisting
      ? lostExisting.name
      : generateMartialArtName({ category: rCat, rankIndex: rRank, pool: state.world?.namingPool, usedNames: usedArtNames });
    const rBase = 210 + rRank * 65;
    const rNpc = pickNpcCeiling(rBase);
    lots.push({
      id: nextId(state, "lot"),
      kind: "fragmented_art",
      title: `고대 비급 잔결: ${rName} (${REALM_NAMES[rRank]}·${rCat})`,
      desc: "일부 소실된 고대 잔결. 장경각에서 복원하면 온전한 상급 비급으로 되살릴 수 있습니다.",
      existingArtId: lostExisting?.id || null,
      artSpec: { name: rName, category: rCat, rankIndex: rRank },
      currentBid: rBase,
      minIncrement: 40,
      highestBidderId: null,
      highestBidderName: "입찰 없음",
      npcRivalId: rNpc.bidder?.id || null,
      npcRivalName: rNpc.bidder?.name || null,
      npcMaxBid: rNpc.maxBid,
      status: "open"
    });
  }

  state.world.pendingAuction = {
    id: nextId(state, "auc"),
    year,
    title: `${getCal(state)} ${year}년 강호 만보경매장`,
    lots
  };
  state.world.lastAuctionYear = year;

  pushEventLog(state, events, {
    type: "auction_opened",
    importance: 3,
    refs: {},
    outcome: { year, lotCount: lots.length },
    narrative: `${cal} ${year}년 봄, 10년 만에 '${state.world.pendingAuction.title}'이(가) 개장해 신병·영약·고대 비급을 노린 천하 세력들이 모여들었다.`
  });

  return state.world.pendingAuction;
}

export function placeAuctionBid(state, lotId) {
  const auc = state.world.pendingAuction;
  const playerSect = getPlayerSect(state);
  if (!auc || !playerSect) return { ok: false, reason: "현재 개장 중인 경매장이 없습니다." };

  const lot = auc.lots.find((l) => l.id === lotId);
  if (!lot || lot.status !== "open") return { ok: false, reason: "입찰 가능한 매물이 아닙니다." };
  if (lot.highestBidderId === playerSect.id) {
    return { ok: false, reason: "이미 본 문파가 최고가 입찰 중입니다." };
  }

  const nextPrice = lot.highestBidderId ? lot.currentBid + lot.minIncrement : lot.currentBid;

  // 다른 매물에 이미 입찰해 묶여있는 은자 계산
  const reservedSilver = auc.lots
    .filter((l) => l.id !== lot.id && l.highestBidderId === playerSect.id)
    .reduce((sum, l) => sum + l.currentBid, 0);

  if ((playerSect.resources.silver || 0) - reservedSilver < nextPrice) {
    return {
      ok: false,
      reason: `가용 은자가 부족합니다 (필요 ${nextPrice}냥 / 예약 제외 가용 ${Math.max(0, (playerSect.resources.silver || 0) - reservedSilver)}냥).`
    };
  }

  lot.currentBid = nextPrice;
  lot.highestBidderId = playerSect.id;
  lot.highestBidderName = playerSect.name;

  // NPC 경쟁 문파 즉시 맞입찰 판정
  let counterBid = false;
  if (lot.npcRivalId && lot.npcMaxBid >= lot.currentBid + lot.minIncrement && Math.random() < 0.72) {
    const rival = state.sects?.[lot.npcRivalId];
    if (rival && rival.status === "active" && (rival.resources.silver || 0) >= lot.currentBid + lot.minIncrement) {
      lot.currentBid += lot.minIncrement;
      lot.highestBidderId = rival.id;
      lot.highestBidderName = rival.name;
      counterBid = true;
    }
  }

  return {
    ok: true,
    lot,
    counterBid,
    message: counterBid
      ? `'${lot.npcRivalName}'이(가) 즉시 ${lot.currentBid}냥으로 맞입찰했습니다!`
      : `'${lot.title}'에 ${lot.currentBid}냥 최고가 입찰에 성공했습니다.`
  };
}

export function finalizeAuction(state) {
  const auc = state.world.pendingAuction;
  const playerSect = getPlayerSect(state);
  if (!auc) return { ok: false, reason: "종료할 경매장이 없습니다." };

  const year = state.meta.worldYear;
  const cal = getCal(state);
  const seasonText = SEASONS[state.meta.season] || "";
  const wonByPlayer = [];
  const logs = [];

  for (const lot of auc.lots) {
    let winnerSect = lot.highestBidderId ? state.sects?.[lot.highestBidderId] : null;

    // 아무도 입찰 안 한 매물은 NPC 경쟁자가 최저가에 낙찰
    if (!winnerSect && lot.npcRivalId) {
      const rival = state.sects?.[lot.npcRivalId];
      if (rival && rival.status === "active" && (rival.resources.silver || 0) >= lot.currentBid) {
        winnerSect = rival;
      }
    }

    if (!winnerSect || (winnerSect.resources.silver || 0) < lot.currentBid) {
      lot.status = "passed";
      continue;
    }

    winnerSect.resources.silver -= lot.currentBid;
    lot.status = "sold";

    let grantedLabel = lot.title;
    const artIds = [];

    if (lot.kind === "gear" && lot.gearSpec) {
      const gid = nextId(state, "gear");
      state.gears = state.gears || {};
      state.gears[gid] = {
        id: gid,
        ...lot.gearSpec,
        ownerSectId: winnerSect.id,
        equippedCharId: null,
        acquiredYear: year,
        lore: `${cal} ${year}년 강호 만보경매장에서 ${lot.currentBid}냥에 낙찰된 명품.`
      };
      winnerSect.ownedGearIds = winnerSect.ownedGearIds || [];
      winnerSect.ownedGearIds.push(gid);
      grantedLabel = lot.gearSpec.name;
    } else if (lot.kind === "elixir") {
      winnerSect.resources.elixirs = (winnerSect.resources.elixirs || 0) + (lot.count || 1);
      grantedLabel = "천지영약 1주";
    } else if (lot.kind === "forbidden_art" && lot.artSpec) {
      const fArt = createForbiddenArt(state, {
        rankIndex: lot.artSpec.rankIndex,
        forbiddenType: lot.artSpec.forbiddenType,
        originSectId: null
      });
      winnerSect.ownedArtIds.push(fArt.id);
      artIds.push(fArt.id);
      grantedLabel = `${fArt.name}(금기 마공)`;
    } else if (lot.kind === "fragmented_art") {
      let art = lot.existingArtId ? state.martialArts?.[lot.existingArtId] : null;
      if (art) {
        art.integrity = "fragmented";
      } else {
        const preset = getCategoryPreset(lot.artSpec.category);
        const aid = nextId(state, "art");
        art = {
          id: aid,
          name: lot.artSpec.name,
          category: preset.category,
          styleTag: preset.defaultStyle,
          element: preset.category === "독공" ? "독" : "무",
          rankIndex: lot.artSpec.rankIndex,
          integrity: "fragmented",
          isForbidden: false,
          forbiddenType: null,
          discoveredByWorld: false,
          originSectId: null,
          creatorId: null,
          createdYear: year,
          evolution: { parentArtId: null, generation: 1, keywords: [preset.defaultStyle, preset.category], schismDoctrine: null },
          combat: {
            powerCoef: Number((1.06 + lot.artSpec.rankIndex * 0.13).toFixed(2)),
            qiCost: 12 + lot.artSpec.rankIndex * 2,
            counterTags: [...preset.counterTags],
            weakTags: [...preset.weakTags]
          },
          lore: {
            summary: `${cal} ${year}년 강호 경매장에서 흘러나온 고대 ${preset.category} 잔결.`,
            moves: generateArtMoves({ artName: lot.artSpec.name, category: preset.category, styleTag: preset.defaultStyle, count: 3 })
          },
          enlightenmentNotes: []
        };
        state.martialArts[aid] = art;
      }
      if (!winnerSect.ownedArtIds.includes(art.id)) winnerSect.ownedArtIds.push(art.id);
      artIds.push(art.id);
      grantedLabel = `${art.name}(잔결)`;
    }

    if (playerSect && winnerSect.id === playerSect.id) {
      wonByPlayer.push(`${grantedLabel}(${lot.currentBid}냥)`);
      const log = pushEventLog(state, logs, {
        type: "auction_won",
        importance: 2,
        refs: { sectIds: [playerSect.id], artIds },
        outcome: { price: lot.currentBid, item: grantedLabel },
        narrative: `${cal} ${year}년 ${seasonText}, 강호 만보경매장에서 ${playerSect.name}이(가) 은자 ${lot.currentBid}냥에 '${grantedLabel}'을(를) 낙찰받았다.`
      });
      void log;
    }
  }

  state.world.pendingAuction = null;

  return {
    ok: true,
    wonByPlayer,
    logs,
    summary: wonByPlayer.length
      ? `경매 종료! 낙찰 품목: ${wonByPlayer.join(", ")}`
      : "경매장이 폐장되었습니다. (낙찰받은 품목 없음)"
  };
}

// =========================================================
// 4. 살수문 (혈원 적대 문파 야습 & 플레이어 암살 청부)
// =========================================================
function tryTriggerAssassinRaid(state, events) {
  const playerSect = getPlayerSect(state);
  if (!playerSect) return false;

  const bloodFoes = getActiveNpcSects(state).filter(
    (s) => (playerSect.relations?.[s.id] || 0) <= -65 && (s.resources?.silver || 0) >= 150
  );
  if (bloodFoes.length === 0) return false;

  // 조정 우호가 높으면 치안 비호로 암살 확률 감소
  const courtShield = (playerSect.courtFavor || 0) >= 35 ? 0.55 : 1.0;
  if (Math.random() > 0.16 * courtShield) return false;

  const targets = getActiveMembers(state, playerSect.id).sort(
    (a, b) =>
      Number(b.talentGrade === "century_genius" || b.talentGrade === "genius") -
        Number(a.talentGrade === "century_genius" || a.talentGrade === "genius") ||
      b.realm.rankIndex - a.realm.rankIndex
  );
  if (targets.length === 0) return false;

  const sponsor = pick(bloodFoes);
  const target = targets[0];
  const assassinRank = clamp(Math.min(getYearRealmCap(state.meta.worldYear), target.realm.rankIndex), 1, 5);
  const bribeCost = 180 + assassinRank * 65;

  state.world.pendingAssassin = {
    id: nextId(state, "assn"),
    year: state.meta.worldYear,
    season: state.meta.season,
    deadlineTurn: state.meta.turn + 1,
    sponsorSectId: sponsor.id,
    sponsorSectName: sponsor.name,
    targetCharId: target.id,
    targetCharName: fullName(target),
    assassinRank,
    bribeCost,
    desc: `한밤중 흑의 살수가 산문 담을 넘어 '${fullName(target)}'(${REALM_NAMES[target.realm.rankIndex]})의 처소를 급습했습니다! (추정 경지: ${REALM_NAMES[assassinRank]})`
  };
  state.world.lastAssassinTurn = state.meta.turn;

  pushEventLog(state, events, {
    type: "assassin_raid_alert",
    importance: 3,
    refs: { sectIds: [playerSect.id], charIds: [target.id] },
    outcome: { targetCharId: target.id, assassinRank },
    narrative: `${getCal(state)} ${state.meta.worldYear}년 ${SEASONS[state.meta.season] || ""}, 살수문의 흑의 자객이 야음을 틈타 ${playerSect.name}의 ${fullName(target)}을(를) 노리고 기습해 왔다!`
  });

  return true;
}

export function resolveAssassinRaid(state, choiceKey, options = {}) {
  const raid = state.world.pendingAssassin;
  const playerSect = getPlayerSect(state);
  if (!raid || !playerSect) return { ok: false, reason: "진행 중인 살수 야습이 없습니다." };

  const year = state.meta.worldYear;
  const cal = getCal(state);
  const seasonText = SEASONS[state.meta.season] || "";
  const target = state.characters?.[raid.targetCharId];
  const sponsor = state.sects?.[raid.sponsorSectId];

  if (choiceKey === "bribe") {
    const cost = raid.bribeCost || 220;
    if ((playerSect.resources.silver || 0) < cost) {
      return { ok: false, reason: `살수문 매수에 필요한 은자(${cost}냥)가 부족합니다.` };
    }
    playerSect.resources.silver -= cost;
    state.world.pendingAssassin = null;
    const log = pushEventLog(state, null, {
      type: "assassin_bribed",
      importance: 2,
      refs: { sectIds: [playerSect.id], charIds: target ? [target.id] : [] },
      narrative: `${cal} ${year}년 ${seasonText}, 급히 은자 ${cost}냥을 내어 살수문 자객을 되돌려 보내며 ${raid.targetCharName}의 목숨을 건졌다.`
    });
    return { ok: true, won: true, log };
  }

  // 호위 교전 (출전 지정 호위 무사 또는 대상 본인)
  const slot0 = Array.isArray(options.teamAPlan) && options.teamAPlan.length > 0 ? options.teamAPlan[0] : null;
  let guard = slot0?.charId ? state.characters?.[slot0.charId] : null;
  if (!guard || guard.sectId !== playerSect.id || guard.status !== "active") {
    guard = target && target.status === "active"
      ? target
      : getActiveMembers(state, playerSect.id).sort((a, b) => calculateCombatPower(state, b).total - calculateCombatPower(state, a).total)[0];
  }
  state.world.pendingAssassin = null;
  if (!guard) return { ok: false, reason: "맞설 수 있는 활동 문도가 없습니다." };

  // 임시 살수 객체 생성
  const killerId = nextId(state, "char");
  const artId = nextId(state, "art");
  const preset = getCategoryPreset("암기술");
  const artName = generateMartialArtName({ category: "암기술", styleTag: "환", element: "독", rankIndex: Math.max(0, raid.assassinRank - 1) });
  state.martialArts[artId] = {
    id: artId,
    name: artName,
    category: "암기술",
    styleTag: "환",
    element: "독",
    rankIndex: Math.max(0, raid.assassinRank - 1),
    integrity: "intact",
    isForbidden: false,
    forbiddenType: null,
    discoveredByWorld: false,
    originSectId: null,
    creatorId: killerId,
    createdYear: year,
    evolution: { parentArtId: null, generation: 1, keywords: ["환", "암기술"], schismDoctrine: null },
    combat: { powerCoef: Number((1.06 + raid.assassinRank * 0.12).toFixed(2)), qiCost: 12, counterTags: [...preset.counterTags], weakTags: [...preset.weakTags] },
    lore: { summary: "살수문의 비전 암살술.", moves: generateArtMoves({ artName, category: "암기술", styleTag: "환", count: 3 }) },
    enlightenmentNotes: []
  };
  const kHp = 95 + raid.assassinRank * 14;
  state.characters[killerId] = {
    id: killerId,
    familyName: "흑",
    givenName: "영살",
    title: "살수문 자객",
    sectId: null,
    origin: "살수문",
    role: "살수",
    status: "active",
    recruitType: "guest",
    absGen: null,
    joinOrder: null,
    loyalty: 50,
    masterId: null,
    activity: null,
    talentGrade: "gifted",
    talentTier: "normal",
    constitution: null,
    fortune: 45,
    ambition: 60,
    innerDemon: 20,
    winStreak: 0,
    gearIds: [],
    timeline: { birthYear: year - 28, joinYear: null, deathYear: null },
    family: { parentIds: [], childrenIds: [] },
    realm: { rankIndex: raid.assassinRank, exp: 0, bottleneck: false, bottleneckTurns: 0, seclusionBonus: 0, limitBreakCount: 0 },
    stats: { physique: 62 + raid.assassinRank * 4, insight: 64 + raid.assassinRank * 3, mind: 58, hp: kHp, maxHp: kHp },
    agingDecay: 0,
    feats: { duelsWon: 0, commissionsDone: 0, nemesisKilled: 0 },
    traits: ["냉혹함"],
    learnedArts: { [artId]: { mastery: 72, equipped: true, awakened: false } },
    primaryArtId: artId,
    bonds: {},
    enlightenmentLogs: [],
    mentorLegacyId: null
  };

  const duel = simulateDuel(state, guard.id, killerId, {
    lethal: true,
    isRealCombat: true,
    applyState: true,
    artAId: slot0?.artId || null
  });

  const killer = state.characters[killerId];
  const won = duel.winnerId === guard.id;
  let mastermindRevealed = false;

  if (won) {
    killer.status = "dead";
    killer.timeline.deathYear = year;
    playerSect.resources.reputation += 12;
    playerSect.resources.intel = (playerSect.resources.intel || 0) + 2;
    if (sponsor && Math.random() < 0.72) {
      mastermindRevealed = true;
      adjustRelation(playerSect, sponsor, -40);
    }
    syncHistoryScore(state, playerSect);
  } else {
    // 살수 도주 (재야 영입 불가 상태로 전환)
    killer.status = "retired";
    if (target && target.status !== "dead") {
      if (Math.random() < 0.35) {
        target.status = "dead";
        target.timeline.deathYear = year;
      } else {
        target.stats.hp = Math.max(8, Math.round(target.stats.maxHp * 0.22));
        target.status = "injured";
      }
    }
  }

  const revealNote = mastermindRevealed && sponsor ? ` 자객의 품에서 '${sponsor.name}'의 밀서가 발견되어 배후가 탄로 났다!` : "";
  const log = pushEventLog(state, null, {
    type: won ? "assassin_repelled" : "assassin_succeeded",
    importance: 3,
    refs: {
      sectIds: [playerSect.id, mastermindRevealed && sponsor ? sponsor.id : null].filter(Boolean),
      charIds: [guard.id, target?.id].filter(Boolean)
    },
    outcome: { won, mastermindRevealed, sponsorSectId: mastermindRevealed ? sponsor?.id : null },
    narrative: won
      ? `${cal} ${year}년 ${seasonText}, ${fullName(guard)}이(가) 살수문 자객의 야습을 격퇴하고 ${raid.targetCharName}을(를) 지켜냈다.${revealNote}`
      : `${cal} ${year}년 ${seasonText}, 살수문 자객의 야습을 막지 못해 ${raid.targetCharName}이(가) ${target?.status === "dead" ? "끝내 암살당했다" : "치명적인 중상을 입었다"}.`
  });

  return { ok: true, won, duel, mastermindRevealed, log };
}

export function hireAssassinContract(state, targetSectId, targetCharId) {
  const playerSect = getPlayerSect(state);
  const targetSect = state.sects?.[targetSectId];
  const target = state.characters?.[targetCharId];
  if (!playerSect || !targetSect || !target || target.sectId !== targetSect.id || target.status === "dead") {
    return { ok: false, reason: "암살을 청부할 생존 대상이 올바르지 않습니다." };
  }
  if (playerSect.seclusionLock) {
    return { ok: false, reason: "문파 봉문 중에는 암살 청부를 진행할 수 없습니다." };
  }

  const silverCost = 240 + (target.realm?.rankIndex || 0) * 90;
  const intelCost = 2;
  if ((playerSect.resources.silver || 0) < silverCost) {
    return { ok: false, reason: `살수문 청부금(${silverCost}냥)이 부족합니다.` };
  }
  if ((playerSect.resources.intel || 0) < intelCost) {
    return { ok: false, reason: `대상 동선 파악에 강호 정보 ${intelCost}가 필요합니다.` };
  }

  playerSect.resources.silver -= silverCost;
  playerSect.resources.intel -= intelCost;

  const hasEnforcer = Boolean(targetSect.positions?.enforcer && state.characters?.[targetSect.positions.enforcer]?.status !== "dead");
  const successChance = clamp(
    0.58 - (target.realm?.rankIndex || 0) * 0.08 - (hasEnforcer ? 0.12 : 0),
    0.15,
    0.72
  );
  const success = Math.random() < successChance;
  const exposed = Math.random() < (success ? 0.25 : 0.45);

  const year = state.meta.worldYear;
  const cal = getCal(state);
  const seasonText = SEASONS[state.meta.season] || "";
  const tName = fullName(target);
  let killed = false;

  if (success) {
    if (Math.random() < 0.62) {
      target.status = "dead";
      target.timeline.deathYear = year;
      killed = true;
    } else {
      target.stats.hp = Math.max(8, Math.round(target.stats.maxHp * 0.18));
      target.status = "injured";
      target.crippled = Math.random() < 0.35;
    }
  }

  if (exposed) {
    playerSect.relations[targetSect.id] = -100;
    targetSect.relations[playerSect.id] = -100;
    playerSect.resources.reputation = Math.max(0, playerSect.resources.reputation - 30);
    if (playerSect.alignment === "정파") {
      for (const other of getActiveNpcSects(state)) {
        if (other.alignment === "정파") adjustRelation(playerSect, other, -18);
      }
    }
    syncHistoryScore(state, playerSect);
  }

  const exposeNote = exposed ? " 그러나 배후가 탄로 나 영구 혈원이 되고 강호 명성이 추락했다!" : " 흔적은 완벽히 감춰졌다.";
  const log = pushEventLog(state, null, {
    type: success ? "contract_assassination_success" : "contract_assassination_fail",
    importance: 3,
    refs: { sectIds: [playerSect.id, targetSect.id], charIds: [target.id] },
    outcome: { success, killed, exposed },
    narrative: success
      ? `${cal} ${year}년 ${seasonText}, 살수문의 암살자가 ${targetSect.name}의 ${tName}을(를) 기습해 ${killed ? "숨통을 끊었다" : "치명상을 입혔다"}.${exposeNote}`
      : `${cal} ${year}년 ${seasonText}, ${targetSect.name}의 ${tName}을(를) 노린 암살 청부가 경계망에 막혀 실패했다.${exposeNote}`
  });

  return { ok: true, success, killed, exposed, log };
}

// =========================================================
// 5. 관무불가침 & 조정(관부) 특무기관 개입
// =========================================================
function triggerCourtIntervention(state, events) {
  const playerSect = getPlayerSect(state);
  if (!playerSect) return false;

  const year = state.meta.worldYear;
  const cal = getCal(state);
  const season = state.meta.season;
  const silverDemand = 140 + (playerSect.tier || 2) * 75;

  const kind = playerSect.publicEnemy
    ? "investigation"
    : Math.random() < 0.55
      ? "tax_levy"
      : "rebel_suppression";

  const specs = {
    tax_levy: {
      title: "조정 관부 군량 · 특별세 징수 칙서",
      desc: `관무불가침의 불문율을 깨고 조정 특무기관 사자가 찾아와 변방 군비 명목으로 은자 ${silverDemand}냥 상납을 요구합니다.`,
      options: [
        { key: "comply", label: `조정에 협조 (은자-${silverDemand} · 관부 우호+25 · 강호 명성-15)` },
        { key: "refuse", label: "관무불가침을 들어 거절 (강호 명성+16 · 관부 우호-25 · 상단 압박)" }
      ]
    },
    rebel_suppression: {
      title: "조정 특무기관의 반군 토벌 협조 요청",
      desc: "조정에서 인근 산채의 반군 토벌에 문파의 무력을 빌려주면 후한 포상금과 치안 비호를 내리겠다고 제안해 왔습니다.",
      options: [
        { key: "comply", label: "조정 토벌 협조 (은자+160 · 관부 우호+25 · 강호 명성-18)" },
        { key: "refuse", label: "관의 개가 될 수 없다며 거절 (강호 명성+18 · 관부 우호-20)" }
      ]
    },
    investigation: {
      title: "조정 특무기관의 금기 마공 사찰",
      desc: "무림공적 소문을 접한 조정 특무기관이 문파 장경각을 수색하겠다며 압박해 왔습니다.",
      options: [
        { key: "bribe", label: `은밀히 은자 ${silverDemand + 60}냥 뇌물로 무마 (조용히 종결)` },
        { key: "refuse", label: "정면 거부 (명성+10 · 관부 우호-35 · 포쾌 견제)" }
      ]
    }
  };

  const chosen = specs[kind];
  state.world.pendingCourt = {
    id: nextId(state, "court"),
    kind,
    year,
    season,
    silverDemand,
    title: chosen.title,
    desc: chosen.desc,
    options: chosen.options
  };
  state.world.lastCourtYear = year;

  pushEventLog(state, events, {
    type: "court_intervention",
    importance: 3,
    refs: { sectIds: [playerSect.id] },
    outcome: { kind },
    narrative: `${cal} ${year}년 ${SEASONS[season] || ""}, ${chosen.title} — 조정 특무기관의 그림자가 ${playerSect.name}의 산문 앞에 드리워졌다.`
  });

  return true;
}

export function resolveCourtEdict(state, choiceKey) {
  const edict = state.world.pendingCourt;
  const playerSect = getPlayerSect(state);
  if (!edict || !playerSect) return { ok: false, reason: "처리할 조정 칙서가 없습니다." };

  const year = state.meta.worldYear;
  const cal = getCal(state);
  const seasonText = SEASONS[state.meta.season] || "";

  if (choiceKey === "bribe") {
    const cost = (edict.silverDemand || 200) + 60;
    if ((playerSect.resources.silver || 0) < cost) {
      return { ok: false, reason: `뇌물에 필요한 은자(${cost}냥)가 부족합니다.` };
    }
    playerSect.resources.silver -= cost;
    playerSect.courtFavor = clamp((playerSect.courtFavor || 0) + 10, -100, 100);
    state.world.pendingCourt = null;
    const log = pushEventLog(state, null, {
      type: "court_resolved",
      importance: 2,
      refs: { sectIds: [playerSect.id] },
      narrative: `${cal} ${year}년 ${seasonText}, 조정 특무기관 관리에게 은자 ${cost}냥을 찔러 주어 사찰을 조용히 덮었다.`
    });
    return { ok: true, log };
  }

  state.world.pendingCourt = null;

  if (choiceKey === "comply") {
    if (edict.kind === "tax_levy") {
      const paid = Math.min(playerSect.resources.silver || 0, edict.silverDemand || 200);
      playerSect.resources.silver -= paid;
      playerSect.resources.reputation = Math.max(0, playerSect.resources.reputation - 15);
    } else {
      playerSect.resources.silver += 160;
      playerSect.resources.reputation = Math.max(0, playerSect.resources.reputation - 18);
    }
    playerSect.courtFavor = clamp((playerSect.courtFavor || 0) + 25, -100, 100);
    syncHistoryScore(state, playerSect);

    const log = pushEventLog(state, null, {
      type: "court_complied",
      importance: 2,
      refs: { sectIds: [playerSect.id] },
      narrative: `${cal} ${year}년 ${seasonText}, ${playerSect.name}이(가) 조정의 요구에 협조해 관부의 비호를 얻었으나, 강호인들 사이에서 관아와 결탁했다는 비난을 들었다.`
    });
    return { ok: true, log };
  }

  // refuse
  playerSect.courtFavor = clamp((playerSect.courtFavor || 0) - 25, -100, 100);
  playerSect.resources.reputation += edict.kind === "rebel_suppression" ? 18 : 16;
  const fine = Math.min(playerSect.resources.silver || 0, 70);
  playerSect.resources.silver -= fine;
  syncHistoryScore(state, playerSect);

  const log = pushEventLog(state, null, {
    type: "court_refused",
    importance: 2,
    refs: { sectIds: [playerSect.id] },
    narrative: `${cal} ${year}년 ${seasonText}, ${playerSect.name}이(가) 관무불가침의 기개를 세워 조정의 요구를 일축했다. 강호의 찬사가 쏟아졌으나 관부의 세무 압박(${fine}냥 손실)이 뒤따랐다.`
  });
  return { ok: true, log };
}
