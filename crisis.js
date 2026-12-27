// crisis.js
import {
  REALM_NAMES,
  getYearRealmCap,
  getCategoryPreset,
  rollTalentGrade,
  rollConstitution,
  calculateSectHistoryBreakdown
} from "./realmRules.js";
import { generateArtMoves } from "./naming.js";
import {
  calculateCombatPower,
  getPrimaryArtEntry,
  simulateDuel,
  simulateSectMatch
} from "./combat.js";
import { ensureSectMilestones } from "./worldSim.js";

const SEASONS = ["", "봄", "여름", "가을", "겨울"];

const DEFAULT_CRISIS_NAMES = {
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
};

const SECRET_REALM_SUFFIXES = [
  "고대 비경",
  "영맥 동굴",
  "선인의 터",
  "숨겨진 약곡",
  "천년 석실"
];

const CRISIS_STAGE_SPECS = {
  demonic_cult_rise: [
    {
      stage: 1,
      name: "1단계: 이변의 전조",
      desc: (cn) => `변방에서 '${cn.demonicCultName}' 소속의 정체불명 무인들이 출몰해 소세력과 상단을 습격하고 있습니다.`,
      durationTurns: 4,
      threatPerTurn: 8
    },
    {
      stage: 2,
      name: "2단계: 전면 침공",
      desc: (cn) => `'${cn.demonicCultName}'의 정예 호법과 장로들이 주요 거점을 향해 전면 진격을 개시했습니다.`,
      durationTurns: 5,
      threatPerTurn: 11
    },
    {
      stage: 3,
      name: "3단계: 혈전과 수장 결전",
      desc: (cn) => `'${cn.demonicCultName}' 본대가 심장부를 포위했습니다. 적 수장과 정예를 꺾어야 위기가 끝납니다.`,
      durationTurns: 5,
      threatPerTurn: 14
    }
  ],
  orthodox_unorthodox_war: [
    {
      stage: 1,
      name: "1단계: 국지 충돌과 연맹 결성",
      desc: (cn) => `${cn.orthodoxLeagueName}과(와) ${cn.unorthodoxLeagueName} 간 누적된 갈등이 폭발해 각 진영이 기선 제압에 나섰습니다.`,
      durationTurns: 4,
      threatPerTurn: 7
    },
    {
      stage: 2,
      name: "2단계: 전면 세력전",
      desc: (cn) => `양대 진영(${cn.orthodoxLeagueName} · ${cn.unorthodoxLeagueName})의 주력 고수들이 곳곳에서 격돌하며 사상자가 속출하고 있습니다.`,
      durationTurns: 5,
      threatPerTurn: 10
    },
    {
      stage: 3,
      name: "3단계: 천하 패권 결전",
      desc: () => "무림의 주도권을 걸고 양 진영의 최정예가 최후의 대전장에 집결했습니다.",
      durationTurns: 5,
      threatPerTurn: 13
    }
  ]
};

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

function nextId(state, prefix) {
  state.meta.seq = (state.meta.seq || 1) + 1;
  return `${prefix}_${String(state.meta.seq).padStart(4, "0")}`;
}

function getCal(state) {
  return state.world?.dimension?.calendarName || "신력";
}

function getDimName(state) {
  return state.world?.dimension?.name || "천하";
}

function getCrisisNames(state) {
  return { ...DEFAULT_CRISIS_NAMES, ...(state.world?.crisisTemplates || {}) };
}

function syncHistoryScore(state, sect) {
  if (!sect) return;
  sect.historyScore = calculateSectHistoryBreakdown(state, sect).total;
}

function pushEvent(state, events, payload) {
  const year = state.meta.worldYear;
  const season = state.meta.season;
  const log = {
    id: nextId(state, `log_${year}_${season}`),
    year,
    season,
    turn: state.meta.turn,
    type: payload.type,
    importance: payload.importance ?? 3,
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

function getActiveSects(state) {
  return Object.values(state.sects || {}).filter((s) => s.status === "active");
}

function getActiveMembers(state, sectId) {
  return Object.values(state.characters || {}).filter(
    (c) => c.sectId === sectId && c.status === "active" && !c.crippled
  );
}

// =========================================================
// 0. 위기 · 대회 · 비경 쟁탈전 상태 안전 초기화
// =========================================================
export function ensureCrisisState(state) {
  if (!state.world) state.world = {};
  if (!Array.isArray(state.world.coalitions)) state.world.coalitions = [];
  if (!state.world.tournaments) {
    state.world.tournaments = {
      lastHeldYear: 0,
      pending: null,
      history: []
    };
  }
  if (!("activeCrisis" in state.world)) state.world.activeCrisis = null;
  if (!Array.isArray(state.world.crisisHistory)) state.world.crisisHistory = [];
  if (!("pendingSecretRealm" in state.world)) state.world.pendingSecretRealm = null;
  if (typeof state.world.lastSecretRealmYear !== "number") state.world.lastSecretRealmYear = 0;
  if (!Array.isArray(state.world.secretRealmHistory)) state.world.secretRealmHistory = [];
  return state.world;
}

// =========================================================
// 1. 매 턴 실행 진입점 (runWorldTurn 직후 호출)
// =========================================================
export function processWorldCrisesAndTournaments(state) {
  ensureCrisisState(state);
  const events = [];
  const year = state.meta.worldYear;
  const season = state.meta.season;
  const playerSect = state.sects?.[state.meta.playerSectId];
  const isLocked = Boolean(playerSect?.seclusionLock);

  const pendingTourney = state.world.tournaments.pending;
  if (pendingTourney && (year > pendingTourney.year || season >= 4)) {
    const autoRes = runTournament(state, { playerCharId: null, silentSkip: true });
    if (autoRes.ok && autoRes.log) events.push(autoRes.log);
  }

  const pendingRealm = state.world.pendingSecretRealm;
  if (pendingRealm && (year > pendingRealm.year || season > pendingRealm.deadlineSeason)) {
    const skipRes = resolveSecretRealm(state, { skip: true });
    if (skipRes.ok && skipRes.log) events.push(skipRes.log);
  }

  // 천하비무대회 공고 (30년 이상, 10년 주기, 여름 공고)
  const tourneyState = state.world.tournaments;
  const canScheduleTournament =
    year >= 30 &&
    season === 2 &&
    (state.world.era?.index ?? 0) >= 1 &&
    !state.world.activeCrisis &&
    !tourneyState.pending &&
    year - (tourneyState.lastHeldYear || 0) >= 10 &&
    getActiveSects(state).length >= 4;

  if (canScheduleTournament) {
    scheduleTournament(state, events);
  }

  // 강호 비경 쟁탈전 출현 (봉문 중에는 플레이어 대상 출현 생략)
  const canTriggerSecretRealm =
    !isLocked &&
    year >= 14 &&
    (season === 1 || season === 3) &&
    !state.world.activeCrisis &&
    !state.world.pendingSecretRealm &&
    !state.world.tournaments.pending &&
    year - (state.world.lastSecretRealmYear || 0) >= 18 &&
    getActiveSects(state).filter((s) => !s.isPlayer).length >= 2;

  if (canTriggerSecretRealm) {
    const yearsOver = year - (state.world.lastSecretRealmYear || 0) - 18;
    const chance = clamp(0.10 + yearsOver * 0.025, 0.10, 0.35);
    if (Math.random() < chance) {
      triggerSecretRealm(state, events);
    }
  }

  if (state.world.activeCrisis) {
    advanceActiveCrisis(state, events);
  } else if (year >= 30 && season === 1) {
    tryTriggerNewCrisis(state, events);
  }

  return {
    events,
    pendingTournament: state.world.tournaments.pending,
    pendingSecretRealm: state.world.pendingSecretRealm,
    activeCrisis: state.world.activeCrisis
  };
}

// =========================================================
// 2. 강호 비경 쟁탈전 (출전 편성 주력 무공 지원 · 천지영약 · 실전 비급)
// =========================================================
function triggerSecretRealm(state, events) {
  const year = state.meta.worldYear;
  const season = state.meta.season;
  const cal = getCal(state);

  const playerSect = state.sects?.[state.meta.playerSectId];
  const npcSects = getActiveSects(state)
    .filter((s) => !s.isPlayer && getActiveMembers(state, s.id).length > 0)
    .sort(
      (a, b) =>
        Math.abs((a.tier || 0) - (playerSect?.tier || 0)) -
        Math.abs((b.tier || 0) - (playerSect?.tier || 0))
    );

  if (npcSects.length === 0) return;

  const rivalPool = npcSects.slice(0, Math.min(5, npcSects.length));
  const rivalSect = pick(rivalPool);

  const ruins = Object.values(state.world.ruins || {}).filter((r) => !r.explored);
  const chosenRuin = ruins.length > 0 && Math.random() < 0.65 ? pick(ruins) : null;

  const regionId =
    chosenRuin?.regionId || pickFrontierRegionId(state) || Object.keys(state.world.regions || {})[0];
  const regionName = state.world.regions?.[regionId]?.name || "변방";
  const title = chosenRuin
    ? `${chosenRuin.name} 비경 개방`
    : `${regionName} ${pick(SECRET_REALM_SUFFIXES)}`;

  let rewardLostArtId = null;
  if (chosenRuin && Array.isArray(chosenRuin.lostArtIds)) {
    rewardLostArtId =
      chosenRuin.lostArtIds.find(
        (id) => state.martialArts?.[id] && !(playerSect?.ownedArtIds || []).includes(id)
      ) || null;
  }

  state.world.pendingSecretRealm = {
    id: nextId(state, "srealm"),
    title,
    regionId,
    regionName,
    ruinId: chosenRuin?.id || null,
    year,
    deadlineSeason: Math.min(4, season + 1),
    rivalSectId: rivalSect.id,
    rivalSectName: rivalSect.name,
    rewardElixirs: 1,
    rewardLostArtId
  };

  const artHint =
    rewardLostArtId && state.martialArts?.[rewardLostArtId]
      ? ` 실전된 비급 '${state.martialArts[rewardLostArtId].name}'과`
      : "";

  pushEvent(state, events, {
    type: "secret_realm_opened",
    importance: 3,
    refs: {
      sectIds: [rivalSect.id],
      artIds: rewardLostArtId ? [rewardLostArtId] : []
    },
    outcome: { regionId, rivalSectId: rivalSect.id, ruinId: chosenRuin?.id || null },
    narrative: `${cal} ${year}년 ${SEASONS[season]}, ${regionName} 일대에 '${title}'이(가) 세상에 드러났다.${artHint} 천지영약의 영기가 감지되자 '${rivalSect.name}'이(가) 먼저 고수를 파견했다.`
  });
}

export function resolveSecretRealm(state, options = {}) {
  ensureCrisisState(state);
  const realm = state.world.pendingSecretRealm;
  if (!realm) {
    return { ok: false, reason: "현재 개방된 강호 비경이 없습니다." };
  }

  const year = state.meta.worldYear;
  const cal = getCal(state);
  const seasonText = SEASONS[state.meta.season] || "";
  const playerSect = state.sects?.[state.meta.playerSectId];
  const rivalSect = state.sects?.[realm.rivalSectId];

  const slot0 = Array.isArray(options.teamAPlan) && options.teamAPlan.length > 0 ? options.teamAPlan[0] : null;
  const chosenCharId = slot0?.charId || options.playerCharId || null;
  const chosenArtId = slot0?.artId || options.playerArtId || null;

  if (!options.skip && playerSect?.seclusionLock) {
    return { ok: false, reason: "문파 봉문(封門) 중에는 비경 쟁탈전에 출전할 수 없습니다. 봉문을 해제하거나 포기하세요." };
  }

  state.world.pendingSecretRealm = null;
  state.world.lastSecretRealmYear = year;

  if (options.skip || !chosenCharId || !playerSect) {
    if (rivalSect && rivalSect.status === "active") {
      rivalSect.resources.elixirs = (rivalSect.resources.elixirs || 0) + 1;
      rivalSect.resources.reputation += 22;
      if (realm.rewardLostArtId && state.martialArts?.[realm.rewardLostArtId]) {
        const art = state.martialArts[realm.rewardLostArtId];
        art.integrity = "intact";
        if (!rivalSect.ownedArtIds.includes(art.id)) rivalSect.ownedArtIds.push(art.id);
      }
      syncHistoryScore(state, rivalSect);
    }
    if (realm.ruinId && state.world.ruins?.[realm.ruinId]) {
      state.world.ruins[realm.ruinId].explored = true;
    }

    const log = pushEvent(state, null, {
      type: "secret_realm_claimed",
      importance: 2,
      refs: { sectIds: rivalSect ? [rivalSect.id] : [] },
      outcome: { winnerSectId: rivalSect?.id || null, playerSkipped: true },
      narrative: `${cal} ${year}년 ${seasonText}, '${realm.title}'의 기연은 결국 ${rivalSect ? rivalSect.name : "타 세력"}의 손에 넘어갔다.`
    });
    return { ok: true, skipped: true, won: false, log };
  }

  const fighter = state.characters?.[chosenCharId];
  if (!fighter || fighter.sectId !== playerSect.id || fighter.status !== "active" || fighter.crippled) {
    state.world.pendingSecretRealm = realm;
    return { ok: false, reason: "파견할 수 있는 건강한 활동 제자가 아닙니다." };
  }

  const rivalMembers = rivalSect
    ? getActiveMembers(state, rivalSect.id).sort(
        (a, b) => calculateCombatPower(state, b).total - calculateCombatPower(state, a).total
      )
    : [];
  const rivalFighter = rivalMembers[0] || null;

  let duel = null;
  let won = true;

  if (rivalFighter) {
    duel = simulateDuel(state, fighter.id, rivalFighter.id, {
      lethal: false,
      isRealCombat: true,
      applyState: true,
      artAId: chosenArtId
    });
    won = duel.winnerId === fighter.id;
  }

  if (realm.ruinId && state.world.ruins?.[realm.ruinId]) {
    state.world.ruins[realm.ruinId].explored = true;
  }

  let recoveredArt = null;
  if (won) {
    playerSect.resources.elixirs = (playerSect.resources.elixirs || 0) + (realm.rewardElixirs || 1);
    playerSect.resources.reputation += 24;
    playerSect.resources.silver += 85;
    fighter.loyalty = clamp((fighter.loyalty ?? 70) + 6, 0, 100);

    if (realm.rewardLostArtId && state.martialArts?.[realm.rewardLostArtId]) {
      recoveredArt = state.martialArts[realm.rewardLostArtId];
      recoveredArt.integrity = Math.random() < 0.6 ? "intact" : "fragmented";
      if (!playerSect.ownedArtIds.includes(recoveredArt.id)) {
        playerSect.ownedArtIds.push(recoveredArt.id);
      }
    }
  } else if (rivalSect) {
    rivalSect.resources.elixirs = (rivalSect.resources.elixirs || 0) + 1;
    rivalSect.resources.reputation += 24;
  }

  if (rivalSect) {
    playerSect.relations[rivalSect.id] = clamp((playerSect.relations[rivalSect.id] || 0) - 14, -100, 100);
    rivalSect.relations[playerSect.id] = clamp((rivalSect.relations[playerSect.id] || 0) - 14, -100, 100);
    syncHistoryScore(state, rivalSect);
  }
  syncHistoryScore(state, playerSect);

  state.world.secretRealmHistory.push({
    id: realm.id,
    year,
    title: realm.title,
    winnerSectId: won ? playerSect.id : rivalSect?.id || null,
    recoveredArtId: recoveredArt?.id || null
  });

  const artNote = recoveredArt
    ? ` 실전 비급 '${recoveredArt.name}'(${recoveredArt.integrity === "intact" ? "완본" : "잔결"})도 함께 확보했다.`
    : "";

  const log = pushEvent(state, null, {
    type: won ? "secret_realm_victory" : "secret_realm_defeat",
    importance: 3,
    refs: {
      sectIds: [playerSect.id, rivalSect?.id].filter(Boolean),
      charIds: [fighter.id, rivalFighter?.id].filter(Boolean),
      artIds: recoveredArt ? [recoveredArt.id] : []
    },
    outcome: {
      won,
      elixirGained: won ? realm.rewardElixirs || 1 : 0,
      recoveredArtId: recoveredArt?.id || null
    },
    narrative: won
      ? `${cal} ${year}년 ${seasonText}, '${realm.title}' 쟁탈전에서 ${playerSect.name}의 ${fullName(fighter)}이(가) ${rivalSect ? rivalSect.name + "의 " + fullName(rivalFighter) + "을(를) 꺾고" : "선봉을 돌파해"} 귀한 천지영약 1주를 차지했다.${artNote}`
      : `${cal} ${year}년 ${seasonText}, '${realm.title}' 쟁탈전에서 ${playerSect.name}의 ${fullName(fighter)}이(가) ${rivalSect ? rivalSect.name + "의 " + fullName(rivalFighter) : "경쟁 고수"}에게 패해 천지영약을 내주고 물러났다.`
  });

  return { ok: true, skipped: false, won, duel, recoveredArt, log };
}

// =========================================================
// 3. 주기적 천하비무대회 (출전 주력 무공 지원 · 새 명성/역사점수 동기화)
// =========================================================
function scheduleTournament(state, events) {
  const year = state.meta.worldYear;
  const cal = getCal(state);
  const dimName = getDimName(state);
  const edition = state.world.tournaments.history.length + 1;
  const host = getActiveSects(state).sort((a, b) => b.historyScore - a.historyScore)[0];

  state.world.tournaments.pending = {
    id: nextId(state, "tourney"),
    edition,
    year,
    title: `제${edition}회 ${dimName} 비무대회`,
    hostSectId: host?.id || null,
    hostSectName: host?.name || dimName,
    deadlineSeason: 3
  };

  pushEvent(state, events, {
    type: "tournament_announced",
    importance: 3,
    refs: { sectIds: host ? [host.id] : [] },
    outcome: { edition, hostSectId: host?.id || null },
    narrative: `${cal} ${year}년 여름, ${host ? host.name + "의 주도 아래" : `${dimName} 각 세력의 합의로`} '제${edition}회 ${dimName} 비무대회' 개최가 천하에 공표되었다.`
  });
}

export function runTournament(state, options = {}) {
  ensureCrisisState(state);
  const pending = state.world.tournaments.pending;
  if (!pending) {
    return { ok: false, reason: "현재 개최 예정인 비무대회가 없습니다." };
  }

  const playerSectId = state.meta.playerSectId;
  const playerSect = state.sects?.[playerSectId];
  const slot0 = Array.isArray(options.teamAPlan) && options.teamAPlan.length > 0 ? options.teamAPlan[0] : null;
  const chosenCharId = slot0?.charId || options.playerCharId || null;
  const chosenArtId = slot0?.artId || options.playerArtId || null;

  if (chosenCharId && playerSect?.seclusionLock) {
    return { ok: false, reason: "문파 봉문(封門) 중에는 천하비무대회에 출전할 수 없습니다. 불참 관전하거나 봉문을 해제하세요." };
  }

  const playerChar = chosenCharId ? state.characters?.[chosenCharId] : null;
  if (chosenCharId && (!playerChar || playerChar.sectId !== playerSectId || playerChar.status !== "active" || playerChar.crippled)) {
    return { ok: false, reason: "출전 가능한 본 세력 소속 활동 제자가 아닙니다." };
  }

  const repMap = new Map();
  for (const sect of getActiveSects(state)) {
    if (sect.id === playerSectId) continue;
    const top = getActiveMembers(state, sect.id)
      .sort((a, b) => calculateCombatPower(state, b).total - calculateCombatPower(state, a).total)[0];
    if (top) repMap.set(top.id, top);
  }

  for (const c of Object.values(state.characters || {})) {
    if (c.status === "active" && !c.crippled && c.sectId === null && c.origin !== "살수문" && (c.realm?.rankIndex ?? 0) >= 2) {
      repMap.set(c.id, c);
    }
  }

  const npcPool = Array.from(repMap.values()).sort(
    (a, b) => calculateCombatPower(state, b).total - calculateCombatPower(state, a).total
  );

  const entrants = [];
  if (playerChar) entrants.push(playerChar);
  for (const c of npcPool) {
    if (entrants.length >= 8) break;
    if (!entrants.some((e) => e.id === c.id)) entrants.push(c);
  }

  const bracketSize = entrants.length >= 8 ? 8 : entrants.length >= 4 ? 4 : 0;
  if (bracketSize === 0) {
    state.world.tournaments.pending = null;
    state.world.tournaments.lastHeldYear = state.meta.worldYear;
    return { ok: false, reason: "대회 참가 자격을 갖춘 고수가 부족해 대회가 취소되었습니다." };
  }

  let currentRound = entrants.slice(0, bracketSize);
  const bracketLogs = [];
  let runnerUp = null;

  while (currentRound.length > 1) {
    const roundName =
      currentRound.length === 2 ? "결승" : currentRound.length === 4 ? "준결승" : `${currentRound.length}강`;
    const nextRound = [];

    for (let i = 0; i < currentRound.length; i += 2) {
      const fA = currentRound[i];
      const fB = currentRound[i + 1];

      const duel = simulateDuel(state, fA.id, fB.id, {
        lethal: false,
        applyState: false,
        artAId: playerChar && fA.id === playerChar.id ? chosenArtId : null,
        artBId: playerChar && fB.id === playerChar.id ? chosenArtId : null,
        startHpA: fA.stats.maxHp,
        startHpB: fB.stats.maxHp
      });

      const winner = state.characters[duel.winnerId];
      const loser = state.characters[duel.loserId];
      nextRound.push(winner);

      if (currentRound.length === 2) runnerUp = loser;

      bracketLogs.push({
        roundName,
        fighterA: fullName(fA),
        fighterB: fullName(fB),
        winnerId: winner.id,
        winnerName: fullName(winner),
        roundsPlayed: duel.roundsPlayed
      });
    }
    currentRound = nextRound;
  }

  const champion = currentRound[0];
  const champSect = champion.sectId ? state.sects?.[champion.sectId] : null;
  const runnerUpSect = runnerUp?.sectId ? state.sects?.[runnerUp.sectId] : null;
  const year = state.meta.worldYear;
  const cal = getCal(state);
  const seasonText = SEASONS[state.meta.season] || "";

  if ((champion.realm?.rankIndex ?? 0) < 7) {
    champion.title = "천하제일인";
  }
  champion.realm.exp = Number(clamp((champion.realm.exp || 0) + 4.5, 0, 100).toFixed(2));
  champion.feats = champion.feats || { duelsWon: 0, commissionsDone: 0, nemesisKilled: 0 };
  champion.feats.duelsWon += 2;

  if (champSect) {
    champSect.resources.reputation += 65;
    champSect.resources.silver += 280;
    champSect.resources.pills = (champSect.resources.pills || 0) + 2;

    const ms = ensureSectMilestones(champSect);
    ms.majorFeats += 1;
    if ((champion.realm?.rankIndex ?? 0) >= ms.peakRankAchieved) {
      ms.peakRankAchieved = champion.realm.rankIndex;
      ms.peakAchievedYear = year;
    }
    syncHistoryScore(state, champSect);
  }
  if (runnerUpSect) {
    runnerUpSect.resources.reputation += 28;
    runnerUpSect.resources.silver += 120;
    runnerUpSect.resources.pills = (runnerUpSect.resources.pills || 0) + 1;
    syncHistoryScore(state, runnerUpSect);
  }

  const record = {
    id: pending.id,
    edition: pending.edition,
    year,
    title: pending.title,
    championId: champion.id,
    championName: fullName(champion),
    championSectId: champSect?.id || null,
    championSectName: champSect?.name || "무소속",
    runnerUpId: runnerUp?.id || null,
    runnerUpName: runnerUp ? fullName(runnerUp) : null,
    bracketLogs
  };

  state.world.tournaments.history.push(record);
  state.world.tournaments.lastHeldYear = year;
  state.world.tournaments.pending = null;

  const log = pushEvent(state, null, {
    type: "tournament_concluded",
    importance: 3,
    refs: {
      sectIds: [champSect?.id, runnerUpSect?.id].filter(Boolean),
      charIds: [champion.id, runnerUp?.id].filter(Boolean)
    },
    outcome: {
      edition: pending.edition,
      championId: champion.id,
      championSectId: champSect?.id || null,
      runnerUpId: runnerUp?.id || null,
      playerParticipated: Boolean(playerChar)
    },
    narrative: `${cal} ${year}년 ${seasonText}, ${pending.title} 결승에서 ${champSect ? champSect.name + "의 " : "재야의 "}${fullName(champion)}이(가) ${fullName(runnerUp)}을(를) 꺾고 우승해 '천하제일인'의 칭호와 영단 하사를 받았다.`
  });

  return { ok: true, record, log };
}

// =========================================================
// 4. 다단계 강호 위기 발동 · 진행 · 해결
// =========================================================
function tryTriggerNewCrisis(state, events) {
  const year = state.meta.worldYear;
  const eraIndex = state.world.era?.index ?? 0;
  if (eraIndex < 1) return;

  const lastEnded = state.world.crisisHistory.at(-1)?.endedYear || 0;
  if (lastEnded > 0 && year - lastEnded < 15) return;

  const activeSects = getActiveSects(state);
  const orthodox = activeSects.filter((s) => s.alignment === "정파");
  const unorthodox = activeSects.filter((s) => s.alignment === "사파");
  const demonic = activeSects.filter((s) => s.alignment === "마교" || s.orgType === "교단");

  const baseChance = 0.16 + eraIndex * 0.06 + (demonic.length > 0 ? 0.08 : 0);
  if (Math.random() > baseChance) return;

  const canWar = eraIndex >= 2 && orthodox.length >= 2 && unorthodox.length >= 2;
  const pickWar = canWar && (demonic.length === 0 ? Math.random() < 0.6 : Math.random() < 0.45);

  if (pickWar) {
    startOrthodoxUnorthodoxWar(state, orthodox, unorthodox, events);
  } else if (year >= 35 || demonic.length > 0) {
    startDemonicCultCrisis(state, demonic, events);
  }
}

function startDemonicCultCrisis(state, demonicSects, events) {
  const year = state.meta.worldYear;
  const cal = getCal(state);
  const cn = getCrisisNames(state);
  let cultSect = demonicSects.sort((a, b) => b.historyScore - a.historyScore)[0];

  if (!cultSect) {
    cultSect = spawnAntagonistCult(state);
  } else {
    ensureCrisisBossRoster(state, cultSect, 3);
  }

  const playerSect = state.sects[state.meta.playerSectId];
  const defenders = getActiveSects(state)
    .filter((s) => s.id !== cultSect.id && s.alignment !== "마교")
    .sort((a, b) => b.historyScore - a.historyScore)
    .map((s) => s.id);

  upsertCoalition(state, {
    key: "murim_alliance",
    name: cn.allianceName,
    alignment: "연합",
    leaderSectId: defenders[0] || playerSect?.id || null,
    memberSectIds: defenders,
    formedYear: year
  });

  const stageCfg = CRISIS_STAGE_SPECS.demonic_cult_rise[0];

  state.world.activeCrisis = {
    id: nextId(state, "crisis"),
    key: "demonic_cult_rise",
    title: cn.demonicRiseTitle,
    startedYear: year,
    stage: 1,
    stageTurnsLeft: stageCfg.durationTurns,
    threat: 28,
    antagonistSectId: cultSect.id,
    antagonistName: cultSect.name,
    allySectIds: defenders,
    playerContribution: 0,
    fortified: false,
    actedThisTurn: false
  };

  pushEvent(state, events, {
    type: "crisis_started",
    importance: 3,
    refs: { sectIds: [cultSect.id, ...(playerSect ? [playerSect.id] : [])] },
    outcome: { crisisKey: "demonic_cult_rise", antagonistSectId: cultSect.id, stage: 1 },
    narrative: `${cal} ${year}년 봄, 변방에서 세를 불린 '${cultSect.name}'이(가) 천하를 겨누며 '${cn.demonicRiseTitle}'의 서막이 올랐다. 각 세력은 '${cn.allianceName}'을(를) 결성해 대응에 나섰다.`
  });
}

function startOrthodoxUnorthodoxWar(state, orthodox, unorthodox, events) {
  const year = state.meta.worldYear;
  const cal = getCal(state);
  const cn = getCrisisNames(state);
  const playerSect = state.sects[state.meta.playerSectId];

  const orthodoxIds = orthodox.sort((a, b) => b.historyScore - a.historyScore).map((s) => s.id);
  const unorthodoxIds = unorthodox.sort((a, b) => b.historyScore - a.historyScore).map((s) => s.id);

  upsertCoalition(state, {
    key: "orthodox_league",
    name: cn.orthodoxLeagueName,
    alignment: "정파",
    leaderSectId: orthodoxIds[0],
    memberSectIds: orthodoxIds,
    formedYear: year
  });
  upsertCoalition(state, {
    key: "unorthodox_league",
    name: cn.unorthodoxLeagueName,
    alignment: "사파",
    leaderSectId: unorthodoxIds[0],
    memberSectIds: unorthodoxIds,
    formedYear: year
  });

  const playerIsUnorthodox = playerSect && (playerSect.alignment === "사파" || playerSect.alignment === "마교");
  const enemyIds = playerIsUnorthodox ? orthodoxIds : unorthodoxIds;
  const allyIds = playerIsUnorthodox ? unorthodoxIds : orthodoxIds;
  const antagonist = state.sects[enemyIds[0]];

  ensureCrisisBossRoster(state, antagonist, 3);

  const stageCfg = CRISIS_STAGE_SPECS.orthodox_unorthodox_war[0];

  state.world.activeCrisis = {
    id: nextId(state, "crisis"),
    key: "orthodox_unorthodox_war",
    title: cn.factionWarTitle,
    startedYear: year,
    stage: 1,
    stageTurnsLeft: stageCfg.durationTurns,
    threat: 30,
    antagonistSectId: antagonist.id,
    antagonistName: playerIsUnorthodox
      ? `${cn.orthodoxLeagueName}(${antagonist.name})`
      : `${cn.unorthodoxLeagueName}(${antagonist.name})`,
    allySectIds: allyIds,
    enemySectIds: enemyIds,
    playerContribution: 0,
    fortified: false,
    actedThisTurn: false
  };

  pushEvent(state, events, {
    type: "crisis_started",
    importance: 3,
    refs: { sectIds: [orthodoxIds[0], unorthodoxIds[0]] },
    outcome: { crisisKey: "orthodox_unorthodox_war", antagonistSectId: antagonist.id, stage: 1 },
    narrative: `${cal} ${year}년 봄, ${state.sects[orthodoxIds[0]].name}을(를) 필두로 한 '${cn.orthodoxLeagueName}'과(와) ${state.sects[unorthodoxIds[0]].name}이(가) 이끄는 '${cn.unorthodoxLeagueName}'이(가) 정면 충돌하며 '${cn.factionWarTitle}'이(가) 발발했다.`
  });
}

function advanceActiveCrisis(state, events) {
  const crisis = state.world.activeCrisis;
  if (!crisis) return;

  crisis.actedThisTurn = false;

  const antagonist = state.sects?.[crisis.antagonistSectId];
  const enemyMembers = antagonist ? getActiveMembers(state, antagonist.id) : [];

  if (!antagonist || antagonist.status !== "active" || enemyMembers.length === 0) {
    concludeCrisis(state, true, "적대 수장 세력 붕괴", events);
    return;
  }

  const stages = CRISIS_STAGE_SPECS[crisis.key] || CRISIS_STAGE_SPECS.demonic_cult_rise;
  const stageCfg = stages[crisis.stage - 1] || stages[0];

  const allyResistance = Math.min(4, Math.floor((crisis.allySectIds?.length || 1) / 3));
  const netThreatGain = Math.max(3, stageCfg.threatPerTurn - allyResistance);
  crisis.threat = clamp(crisis.threat + netThreatGain, 0, 100);
  crisis.stageTurnsLeft -= 1;

  if (crisis.threat >= 100) {
    concludeCrisis(state, false, "위협도 한계 초과", events);
    return;
  }

  if (crisis.stageTurnsLeft <= 0) {
    if (crisis.stage < 3) {
      crisis.stage += 1;
      const nextCfg = stages[crisis.stage - 1];
      crisis.stageTurnsLeft = nextCfg.durationTurns;

      ensureCrisisBossRoster(state, antagonist, crisis.stage + 1);

      pushEvent(state, events, {
        type: "crisis_escalated",
        importance: 3,
        refs: { sectIds: [antagonist.id] },
        outcome: { crisisKey: crisis.key, stage: crisis.stage, threat: crisis.threat },
        narrative: `${getCal(state)} ${state.meta.worldYear}년 ${SEASONS[state.meta.season]}, '${crisis.title}'이(가) ${nextCfg.name}(으)로 격화되며 천하의 위기감(위협도 ${crisis.threat}%)이 극에 달했다.`
      });
    } else {
      const defended = crisis.threat <= 50;
      concludeCrisis(
        state,
        defended,
        defended ? "장기 소모전 끝 적대 세력 격퇴" : "최종 방어선 붕괴",
        events
      );
    }
  }
}

// =========================================================
// 5. 플레이어 위기 개입 행동 (출전 편성 teamAPlan · 합격진 연동)
// =========================================================
export function resolveCrisisAction(state, actionType, options = {}) {
  ensureCrisisState(state);
  const crisis = state.world.activeCrisis;
  const playerSect = state.sects?.[state.meta.playerSectId];

  if (!crisis || !playerSect) {
    return { ok: false, reason: "현재 진행 중인 천하 위기가 없습니다." };
  }
  if (crisis.actedThisTurn) {
    return { ok: false, reason: "이번 분기에는 이미 위기 대응 행동을 수행했습니다." };
  }
  if (playerSect.seclusionLock && actionType !== "fortify") {
    return { ok: false, reason: "문파 봉문(封門) 중에는 전선에 파견하거나 지원할 수 없습니다. 봉문을 해제하거나 수성만 정비하세요." };
  }

  const year = state.meta.worldYear;
  const cal = getCal(state);
  const seasonText = SEASONS[state.meta.season] || "";

  if (actionType === "support") {
    const silverCost = 140 + crisis.stage * 70;
    const pillCost = crisis.stage >= 2 && (playerSect.tier || 0) >= 3 ? 1 : 0;

    if ((playerSect.resources.silver || 0) < silverCost) {
      return { ok: false, reason: `지원에 필요한 은자(${silverCost}냥)가 부족합니다.` };
    }
    if ((playerSect.resources.pills || 0) < pillCost) {
      return { ok: false, reason: `지원에 필요한 영단(${pillCost}개)이 부족합니다.` };
    }

    playerSect.resources.silver -= silverCost;
    playerSect.resources.pills = Math.max(0, (playerSect.resources.pills || 0) - pillCost);
    playerSect.resources.reputation += 12 + crisis.stage * 5;
    syncHistoryScore(state, playerSect);

    const threatDrop = 14 + crisis.stage * 2;
    crisis.threat = clamp(crisis.threat - threatDrop, 0, 100);
    crisis.playerContribution += 20;
    crisis.actedThisTurn = true;

    const log = pushEvent(state, null, {
      type: "crisis_support",
      importance: 2,
      refs: { sectIds: [playerSect.id] },
      outcome: { actionType, silverCost, pillCost, threatDrop, threatNow: crisis.threat },
      narrative: `${cal} ${year}년 ${seasonText}, ${playerSect.name}이(가) 은자 ${silverCost}냥${pillCost ? `과 영단 ${pillCost}알` : ""}을(를) 전선에 지원해 '${crisis.title}'의 기세를 꺾었다.`
    });

    if (crisis.threat <= 0) {
      const endEvents = [];
      concludeCrisis(state, true, "연합군의 전방위 압박과 보급 우세", endEvents);
      return { ok: true, actionType, threatDrop, concluded: true, victory: true, log, endLog: endEvents[0] };
    }
    return { ok: true, actionType, threatDrop, concluded: false, log };
  }

  if (actionType === "fortify") {
    const silverCost = 70;
    if ((playerSect.resources.silver || 0) < silverCost) {
      return { ok: false, reason: `방어 태세 정비에 은자 ${silverCost}냥이 필요합니다.` };
    }

    playerSect.resources.silver -= silverCost;
    crisis.fortified = true;
    crisis.actedThisTurn = true;

    const log = pushEvent(state, null, {
      type: "crisis_fortify",
      importance: 1,
      refs: { sectIds: [playerSect.id] },
      outcome: { actionType, silverCost },
      narrative: `${cal} ${year}년 ${seasonText}, ${playerSect.name}은(는) 산문을 굳게 닫고 수성 진형을 정비해 난세에 대비했다.`
    });
    return { ok: true, actionType, concluded: false, log };
  }

  if (actionType === "dispatch") {
    const antagonist = state.sects?.[crisis.antagonistSectId];
    if (!antagonist) return { ok: false, reason: "적대 세력을 찾을 수 없습니다." };

    const enemyMembers = getActiveMembers(state, antagonist.id).sort(
      (a, b) => calculateCombatPower(state, b).total - calculateCombatPower(state, a).total
    );
    if (enemyMembers.length === 0) {
      const endEvents = [];
      concludeCrisis(state, true, "적대 세력 와해", endEvents);
      return { ok: true, actionType, concluded: true, victory: true, endLog: endEvents[0] };
    }

    crisis.actedThisTurn = true;

    if (crisis.stage === 3) {
      const matchRes = simulateSectMatch(state, playerSect.id, antagonist.id, {
        mode: "winner_stays",
        teamSize: 3,
        teamAPlan: options.teamAPlan,
        teamAIds: options.charIds,
        lethal: false,
        isRealCombat: true,
        applyState: true
      });
      if (!matchRes.ok) {
        crisis.actedThisTurn = false;
        return matchRes;
      }

      const playerWon = matchRes.winnerSectId === playerSect.id;
      if (playerWon) {
        crisis.playerContribution += 60;
        crisis.threat = 0;
        const endEvents = [];
        concludeCrisis(state, true, `${playerSect.name} 정예의 최종 결전 승리`, endEvents);
        return {
          ok: true,
          actionType,
          victory: true,
          concluded: true,
          matchResult: matchRes,
          endLog: endEvents[0]
        };
      }

      crisis.threat = clamp(crisis.threat + 12, 0, 100);
      crisis.playerContribution += 15;
      if (crisis.threat >= 100) {
        const endEvents = [];
        concludeCrisis(state, false, "최종 결전 패배로 방어선 붕괴", endEvents);
        return {
          ok: true,
          actionType,
          victory: false,
          concluded: true,
          matchResult: matchRes,
          endLog: endEvents[0]
        };
      }
      return { ok: true, actionType, victory: false, concluded: false, matchResult: matchRes };
    }

    // 1~2단계 선봉 단기 결전
    const slot0 = Array.isArray(options.teamAPlan) && options.teamAPlan.length > 0 ? options.teamAPlan[0] : null;
    let fighter = slot0?.charId ? state.characters?.[slot0.charId] : null;
    if (!fighter || fighter.sectId !== playerSect.id || fighter.status !== "active" || fighter.crippled) {
      const playerRoster = Array.isArray(options.charIds) && options.charIds.length > 0
        ? options.charIds
            .map((id) => state.characters?.[id])
            .filter((c) => c && c.sectId === playerSect.id && c.status === "active" && !c.crippled)
        : getActiveMembers(state, playerSect.id).sort(
            (a, b) => calculateCombatPower(state, b).total - calculateCombatPower(state, a).total
          );
      fighter = playerRoster[0] || null;
    }

    if (!fighter) {
      crisis.actedThisTurn = false;
      return { ok: false, reason: "파견할 수 있는 건강한 활동 제자가 없습니다." };
    }

    const enemyIdx = crisis.stage === 1 ? Math.min(enemyMembers.length - 1, 2) : Math.min(enemyMembers.length - 1, 1);
    const enemyFighter = enemyMembers[enemyIdx];

    const duel = simulateDuel(state, fighter.id, enemyFighter.id, {
      lethal: false,
      isRealCombat: true,
      applyState: true,
      artAId: slot0?.artId || null
    });

    const won = duel.winnerId === fighter.id;
    const threatDelta = won ? -(20 + crisis.stage * 4) : 8;
    crisis.threat = clamp(crisis.threat + threatDelta, 0, 100);
    crisis.playerContribution += won ? 35 : 10;

    if (won) {
      playerSect.resources.reputation += 18 + crisis.stage * 6;
      syncHistoryScore(state, playerSect);
    }

    const log = pushEvent(state, null, {
      type: "crisis_skirmish",
      importance: 2,
      refs: { sectIds: [playerSect.id, antagonist.id], charIds: [fighter.id, enemyFighter.id] },
      outcome: { stage: crisis.stage, won, threatDelta, threatNow: crisis.threat },
      narrative: won
        ? `${cal} ${year}년 ${seasonText}, ${playerSect.name}의 ${fullName(fighter)}이(가) 전선에서 ${antagonist.name}의 ${fullName(enemyFighter)}을(를) 제압하며 위기를 크게 늦췄다.`
        : `${cal} ${year}년 ${seasonText}, ${playerSect.name}의 ${fullName(fighter)}이(가) ${antagonist.name}의 ${fullName(enemyFighter)}과(와) 격돌했으나 중과부적으로 물러났다.`
    });

    if (crisis.threat <= 0) {
      const endEvents = [];
      concludeCrisis(state, true, "조기 토벌 성공으로 적대 기세 분쇄", endEvents);
      return { ok: true, actionType, victory: true, concluded: true, duel, log, endLog: endEvents[0] };
    }

    return { ok: true, actionType, victory: won, concluded: false, duel, log };
  }

  return { ok: false, reason: "알 수 없는 위기 대응 행동입니다." };
}

// =========================================================
// 6. 위기 종결 정산 (새 역사 점수 동기화)
// =========================================================
function concludeCrisis(state, victory, reason, events) {
  const crisis = state.world.activeCrisis;
  if (!crisis) return;

  const year = state.meta.worldYear;
  const cal = getCal(state);
  const dimName = getDimName(state);
  const seasonText = SEASONS[state.meta.season] || "";
  const playerSect = state.sects?.[state.meta.playerSectId];
  const antagonist = state.sects?.[crisis.antagonistSectId];
  const isAntagonistSupreme = Boolean(
    state.world?.supremeSect?.active && state.world.supremeSect.sectId === antagonist?.id
  );

  let playerFeatEarned = false;

  if (victory) {
    if (playerSect) {
      const contribScale = clamp(crisis.playerContribution / 50, 0.3, 2.0);
      const repReward = Math.round(55 * contribScale);
      const silverReward = Math.round(220 * contribScale);
      const pillReward = Math.max(1, Math.round(2 * contribScale));

      playerSect.resources.reputation += repReward;
      playerSect.resources.silver += silverReward;
      playerSect.resources.pills = (playerSect.resources.pills || 0) + pillReward;

      if (crisis.playerContribution >= 30) {
        const ms = ensureSectMilestones(playerSect);
        ms.majorFeats += 1;
        playerFeatEarned = true;
      }
      syncHistoryScore(state, playerSect);
    }

    const leadAllyId = (crisis.allySectIds || []).find((id) => id !== playerSect?.id);
    const leadAlly = leadAllyId ? state.sects?.[leadAllyId] : null;
    if (leadAlly && leadAlly.status === "active") {
      const allyMs = ensureSectMilestones(leadAlly);
      allyMs.majorFeats += 1;
      syncHistoryScore(state, leadAlly);
    }

    if (antagonist) {
      antagonist.resources.silver = Math.max(0, Math.floor(antagonist.resources.silver * 0.4));
      antagonist.resources.reputation = Math.max(0, antagonist.resources.reputation - 60);
      if (!isAntagonistSupreme) {
        antagonist.tier = Math.max(1, antagonist.tier - 1);
      }
      syncHistoryScore(state, antagonist);
    }
  } else {
    for (const reg of Object.values(state.world.regions || {})) {
      reg.wilderness = clamp((reg.wilderness || 50) + 12, 0, 100);
    }

    if (playerSect) {
      const penaltyMult = crisis.fortified || playerSect.seclusionLock ? 0.3 : 1.0;
      const silverLoss = Math.round((playerSect.resources.silver || 0) * 0.28 * penaltyMult);
      const repLoss = Math.round(40 * penaltyMult);
      playerSect.resources.silver = Math.max(0, (playerSect.resources.silver || 0) - silverLoss);
      playerSect.resources.reputation = Math.max(0, (playerSect.resources.reputation || 0) - repLoss);
      syncHistoryScore(state, playerSect);
    }

    const weakVictim = getActiveSects(state)
      .filter((s) => !s.isPlayer && s.id !== crisis.antagonistSectId && s.tier <= 1)
      .sort((a, b) => a.historyScore - b.historyScore)[0];
    if (weakVictim) {
      weakVictim.status = "extinct";
      weakVictim.extinctYear = year;
    }

    if (antagonist) {
      antagonist.resources.reputation += 75;
      const aMs = ensureSectMilestones(antagonist);
      aMs.majorFeats += 1;
      syncHistoryScore(state, antagonist);
    }
  }

  const summaryRecord = {
    id: crisis.id,
    key: crisis.key,
    title: crisis.title,
    startedYear: crisis.startedYear,
    endedYear: year,
    victory,
    reason,
    antagonistSectId: crisis.antagonistSectId,
    antagonistName: crisis.antagonistName,
    playerContribution: crisis.playerContribution,
    playerFeatEarned
  };

  state.world.crisisHistory.push(summaryRecord);
  state.world.activeCrisis = null;

  pushEvent(state, events, {
    type: victory ? "crisis_victory" : "crisis_defeat",
    importance: 3,
    refs: {
      sectIds: [playerSect?.id, antagonist?.id].filter(Boolean)
    },
    outcome: summaryRecord,
    narrative: victory
      ? `${cal} ${year}년 ${seasonText}, '${crisis.title}'이(가) ${reason}(으)로 종식되었다. ${dimName}은(는) 큰 피해를 딛고 새로운 질서를 맞이했다.`
      : `${cal} ${year}년 ${seasonText}, ${dimName} 각 세력은 끝내 '${crisis.title}'을(를) 막지 못하고(${reason}) 막대한 상흔을 입었다.`
  });
}

// =========================================================
// 7. 적대 교단 생성 · 보스 로스터 (v5 스키마 · 금기 마공) · 위기 요약
// =========================================================
function pickFrontierRegionId(state) {
  const entries = Object.entries(state.world.regions || {});
  if (entries.length === 0) return null;

  const empty = entries.filter(([, reg]) => !reg.controllerSectId);
  const pool = empty.length > 0 ? empty : entries;
  pool.sort((a, b) => (b[1].wilderness || 0) - (a[1].wilderness || 0));
  return pool[0][0];
}

function spawnAntagonistCult(state) {
  const year = state.meta.worldYear;
  const eraIndex = state.world.era?.index ?? 1;
  const yearCap = getYearRealmCap(year);
  const cn = getCrisisNames(state);
  const regionId = pickFrontierRegionId(state);

  const sectId = nextId(state, "sect");
  const artId = nextId(state, "art");
  const leaderId = nextId(state, "char");

  const bossRank = Math.min(yearCap, clamp(2 + eraIndex, 2, 6));
  const artRank = Math.max(1, bossRank - 1);
  const preset = getCategoryPreset("도법");

  state.martialArts[artId] = {
    id: artId,
    name: cn.demonicArtName,
    category: "도법",
    styleTag: "패",
    element: "음",
    rankIndex: artRank,
    integrity: "intact",
    isForbidden: true,
    forbiddenType: "blood",
    discoveredByWorld: true,
    originSectId: sectId,
    creatorId: leaderId,
    createdYear: year,
    evolution: { parentArtId: null, generation: 2, keywords: ["혈공", "패", "도법"], schismDoctrine: null },
    combat: {
      powerCoef: Number((1.14 + artRank * 0.14).toFixed(2)),
      qiCost: 16,
      counterTags: [...preset.counterTags],
      weakTags: [...preset.weakTags]
    },
    lore: {
      summary: `${cn.demonicCultName}이(가) 변방에서 정립한 금기 혈공 절학.`,
      moves: generateArtMoves({
        artName: cn.demonicArtName,
        category: "도법",
        styleTag: "패",
        element: "음",
        isForbidden: true,
        forbiddenType: "blood",
        count: 3
      })
    },
    enlightenmentNotes: []
  };

  state.sects[sectId] = {
    id: sectId,
    name: cn.demonicCultName,
    orgType: "교단",
    alignment: "마교",
    tier: clamp(1 + Math.floor(eraIndex / 2), 1, 3),
    status: "active",
    isPlayer: false,
    regionId,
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
    courtFavor: -40,
    nextJoinOrder: 2,
    commissionsDoneThisTurn: 0,
    schismDoctrine: null,
    lastApprenticeYear: 0,
    lastJointTrainingYear: 0,
    lastExchangeYear: 0,
    lineage: { founderId: leaderId, parentSectId: null, surname: null, generationCount: 1 },
    milestones: {
      peakRankAchieved: bossRank,
      peakAchievedYear: year,
      majorFeats: 0,
      geniusFastTrackUntil: 0,
      lowActivityYears: 0
    },
    historyScore: 0,
    leaderId,
    aiProfile: "패권형",
    resources: { silver: 750, pills: 2, elixirs: 0, herbs: 3, intel: 0, reputation: 150 },
    facilities: { trainingGround: 3, library: 2, apothecary: 1, escortAgency: 1 },
    ownedArtIds: [artId],
    relations: {}
  };

  const leaderHp = 115 + bossRank * 14;
  state.characters[leaderId] = {
    id: leaderId,
    familyName: cn.demonicBossFamily,
    givenName: cn.demonicBossGiven,
    title: cn.demonicBossTitle,
    sectId,
    origin: "이단구도",
    role: "교주",
    status: "active",
    crippled: false,
    recruitType: "founder",
    absGen: 0,
    joinOrder: 1,
    loyalty: 100,
    masterId: null,
    activity: null,
    talentGrade: rollTalentGrade({ minGradeIdx: 3, allowCentury: false }),
    talentTier: "prodigy",
    constitution: rollConstitution({ chance: 0.20 }),
    fortune: 68,
    ambition: 98,
    innerDemon: 35,
    winStreak: 0,
    gearIds: [],
    timeline: { birthYear: year - 38, joinYear: year, deathYear: null },
    family: { parentIds: [], childrenIds: [] },
    realm: { rankIndex: bossRank, exp: 30, bottleneck: false, bottleneckTurns: 0, seclusionBonus: 0, limitBreakCount: 0 },
    stats: { physique: 82, insight: 84, mind: 72, hp: leaderHp, maxHp: leaderHp },
    agingDecay: 0,
    feats: { duelsWon: 0, commissionsDone: 0, nemesisKilled: 0 },
    traits: ["극단주의", "패도"],
    learnedArts: { [artId]: { mastery: 85, equipped: true, awakened: false } },
    primaryArtId: artId,
    bonds: {},
    enlightenmentLogs: [],
    mentorLegacyId: null
  };

  ensureCrisisBossRoster(state, state.sects[sectId], 3);
  syncHistoryScore(state, state.sects[sectId]);
  return state.sects[sectId];
}

function ensureCrisisBossRoster(state, sect, minCount) {
  const current = getActiveMembers(state, sect.id);
  if (current.length >= minCount) return;

  const year = state.meta.worldYear;
  const eraIndex = state.world.era?.index ?? 1;
  const yearCap = getYearRealmCap(year);
  const artId = sect.ownedArtIds[0] || null;
  const pool = state.world?.namingPool;
  const surnames = pool?.commonSurnames?.length ? pool.commonSurnames : ["묵", "설", "단", "연"];
  const syllables = pool?.givenSyllables?.length ? pool.givenSyllables : ["랑", "현", "영", "결"];
  const titles = ["좌호법", "우호법", "선봉장로", "집법사"];

  const leader = sect.leaderId ? state.characters?.[sect.leaderId] : null;
  const baseGen = leader && typeof leader.absGen === "number" ? leader.absGen + 1 : 1;

  for (let i = current.length; i < minCount; i++) {
    const id = nextId(state, "char");
    const rank = Math.min(yearCap, clamp(1 + eraIndex, 1, 5));
    const maxHp = 105 + rank * 12;
    const joinOrder = sect.nextJoinOrder || (i + 2);
    sect.nextJoinOrder = joinOrder + 1;

    state.characters[id] = {
      id,
      familyName: surnames[i % surnames.length],
      givenName: syllables[i % syllables.length] + syllables[(i + 3) % syllables.length],
      title: titles[i % titles.length],
      sectId: sect.id,
      origin: "위기정예",
      role: "장로",
      status: "active",
      crippled: false,
      recruitType: "disciple",
      absGen: baseGen,
      joinOrder,
      loyalty: 85,
      masterId: sect.leaderId || null,
      activity: null,
      talentGrade: rollTalentGrade({ minGradeIdx: 2, allowCentury: false }),
      talentTier: "normal",
      constitution: null,
      fortune: 52,
      ambition: 80,
      innerDemon: sect.alignment === "마교" ? 22 : 0,
      winStreak: 0,
      gearIds: [],
      timeline: { birthYear: year - (26 + i * 4), joinYear: year, deathYear: null },
      family: { parentIds: [], childrenIds: [] },
      realm: { rankIndex: rank, exp: 20, bottleneck: false, bottleneckTurns: 0, seclusionBonus: 0, limitBreakCount: 0 },
      stats: { physique: 70 + i * 3, insight: 70, mind: 65, hp: maxHp, maxHp },
      agingDecay: 0,
      feats: { duelsWon: 0, commissionsDone: 0, nemesisKilled: 0 },
      traits: ["호전적"],
      learnedArts: artId ? { [artId]: { mastery: 65, equipped: true, awakened: false } } : {},
      primaryArtId: artId,
      bonds: {},
      enlightenmentLogs: [],
      mentorLegacyId: null
    };
  }
}

function upsertCoalition(state, coalition) {
  const idx = state.world.coalitions.findIndex((c) => c.key === coalition.key);
  if (idx >= 0) state.world.coalitions[idx] = coalition;
  else state.world.coalitions.push(coalition);
}

export function getCrisisSummary(state) {
  ensureCrisisState(state);
  const c = state.world.activeCrisis;
  if (!c) return null;

  const cn = getCrisisNames(state);
  const playerSect = state.sects?.[state.meta.playerSectId];
  const stages = CRISIS_STAGE_SPECS[c.key] || CRISIS_STAGE_SPECS.demonic_cult_rise;
  const stageCfg = stages[c.stage - 1] || stages[0];
  const antagonist = state.sects?.[c.antagonistSectId];
  const topEnemies = antagonist
    ? getActiveMembers(state, antagonist.id)
        .sort((a, b) => calculateCombatPower(state, b).total - calculateCombatPower(state, a).total)
        .slice(0, 3)
        .map((e) => {
          const pArt = getPrimaryArtEntry(state, e)?.art || null;
          return {
            id: e.id,
            name: fullName(e),
            realmName: REALM_NAMES[e.realm?.rankIndex ?? 0],
            power: calculateCombatPower(state, e).total,
            primaryArtName: pArt ? pArt.name : "기본 무술",
            primaryArtCategory: pArt ? pArt.category : "무",
            primaryArtStyle: pArt ? pArt.styleTag : "강"
          };
        })
    : [];

  return {
    ...c,
    stageName: stageCfg?.name || `${c.stage}단계`,
    stageDesc: typeof stageCfg?.desc === "function" ? stageCfg.desc(cn) : "",
    supportSilverCost: 140 + c.stage * 70,
    supportPillCost: c.stage >= 2 && (playerSect?.tier || 0) >= 3 ? 1 : 0,
    fortifySilverCost: 70,
    topEnemies
  };
}
