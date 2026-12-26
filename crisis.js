// crisis.js
import {
  REALM_NAMES,
  calculateCombatPower,
  simulateDuel,
  simulateSectMatch
} from "./combat.js";
import { ensureSectMilestones } from "./worldSim.js";
import { getYearRealmCap } from "./realmRules.js";

const SEASONS = ["", "봄", "여름", "가을", "겨울"];

const CRISIS_TEMPLATES = {
  demonic_cult_rise: {
    key: "demonic_cult_rise",
    title: "마교 대두",
    stages: [
      {
        stage: 1,
        name: "1단계: 마도의 전조",
        desc: "변방에서 정체불명의 혈교 무인들이 출몰해 소문파와 상단을 습격하고 있습니다.",
        durationTurns: 4,
        threatPerTurn: 8,
        clearThreatTarget: 0
      },
      {
        stage: 2,
        name: "2단계: 중원 침공",
        desc: "마교의 정예 호법과 장로들이 중원 거점을 향해 전면 진격을 개시했습니다.",
        durationTurns: 5,
        threatPerTurn: 11,
        clearThreatTarget: 0
      },
      {
        stage: 3,
        name: "3단계: 혈전과 교주 결전",
        desc: "마교 본대가 중원 무림의 심장부를 포위했습니다. 교주와 정예를 꺾어야 위기가 끝납니다.",
        durationTurns: 5,
        threatPerTurn: 14,
        clearThreatTarget: 0
      }
    ]
  },
  orthodox_unorthodox_war: {
    key: "orthodox_unorthodox_war",
    title: "정사대전",
    stages: [
      {
        stage: 1,
        name: "1단계: 국지 충돌과 연맹 결성",
        desc: "정파와 사파 간 누적된 원한이 폭발해 각 진영이 연맹을 결성하고 기선 제압에 나섰습니다.",
        durationTurns: 4,
        threatPerTurn: 7,
        clearThreatTarget: 0
      },
      {
        stage: 2,
        name: "2단계: 전면 세력전",
        desc: "양대 진영의 주력 고수들이 중원 곳곳에서 격돌하며 사상자가 속출하고 있습니다.",
        durationTurns: 5,
        threatPerTurn: 10,
        clearThreatTarget: 0
      },
      {
        stage: 3,
        name: "3단계: 천하 패권 결전",
        desc: "무림의 주도권을 걸고 양 진영의 최정예가 최후의 대전장에 집결했습니다.",
        durationTurns: 5,
        threatPerTurn: 13,
        clearThreatTarget: 0
      }
    ]
  }
};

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
    (c) => c.sectId === sectId && c.status === "active"
  );
}

// =========================================================
// 0. 위기·대회 상태 안전 초기화 (구버전 세이브 호환)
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
  if (!("activeCrisis" in state.world)) {
    state.world.activeCrisis = null;
  }
  if (!Array.isArray(state.world.crisisHistory)) {
    state.world.crisisHistory = [];
  }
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

  // 1) 진행 중인 천하비무대회 마감 체크 (여름 공고 -> 겨울 진입 시 미응답이면 NPC만으로 자동 진행)
  const pendingTourney = state.world.tournaments.pending;
  if (pendingTourney && (year > pendingTourney.year || season >= 4)) {
    const autoRes = runTournament(state, { playerCharId: null, silentSkip: true });
    if (autoRes.ok && autoRes.log) events.push(autoRes.log);
  }

  // 2) 주기적 천하비무대회 공고 (강호력 30년 이상, 10년 주기, 위기 미발생 시 여름 공고)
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

  // 3) 진행 중인 다단계 위기 턴 진행 또는 신규 위기 발동 체크
  if (state.world.activeCrisis) {
    advanceActiveCrisis(state, events);
  } else if (year >= 30 && season === 1) {
    tryTriggerNewCrisis(state, events);
  }

  return {
    events,
    pendingTournament: state.world.tournaments.pending,
    activeCrisis: state.world.activeCrisis
  };
}

// =========================================================
// 2. 주기적 천하비무대회 (공고 · 4/8강 토너먼트 실행)
// =========================================================
function scheduleTournament(state, events) {
  const year = state.meta.worldYear;
  const edition = state.world.tournaments.history.length + 1;
  const host = getActiveSects(state).sort((a, b) => b.historyScore - a.historyScore)[0];

  state.world.tournaments.pending = {
    id: nextId(state, "tourney"),
    edition,
    year,
    title: `제${edition}회 천하비무대회`,
    hostSectId: host?.id || null,
    hostSectName: host?.name || "중원 무림",
    deadlineSeason: 3
  };

  pushEvent(state, events, {
    type: "tournament_announced",
    importance: 3,
    refs: { sectIds: host ? [host.id] : [] },
    outcome: { edition, hostSectId: host?.id || null },
    narrative: `강호력 ${year}년 여름, ${host ? host.name + "의 주도 아래" : "중원 각 문파의 합의로"} '제${edition}회 천하비무대회' 개최가 천하에 공표되었다.`
  });
}

export function runTournament(state, options = {}) {
  ensureCrisisState(state);
  const pending = state.world.tournaments.pending;
  if (!pending) {
    return { ok: false, reason: "현재 개최 예정인 천하비무대회가 없습니다." };
  }

  const playerSectId = state.meta.playerSectId;
  const playerChar = options.playerCharId ? state.characters?.[options.playerCharId] : null;
  if (options.playerCharId && (!playerChar || playerChar.sectId !== playerSectId || playerChar.status !== "active")) {
    return { ok: false, reason: "출전 가능한 본 문파 소속 활동 제자가 아닙니다." };
  }

  const repMap = new Map();
  for (const sect of getActiveSects(state)) {
    if (sect.id === playerSectId) continue;
    const top = getActiveMembers(state, sect.id)
      .sort((a, b) => calculateCombatPower(state, b).total - calculateCombatPower(state, a).total)[0];
    if (top) repMap.set(top.id, top);
  }

  for (const c of Object.values(state.characters || {})) {
    if (c.status === "active" && c.sectId === null && (c.realm?.rankIndex ?? 0) >= 2) {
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
        startHpA: fA.stats.maxHp,
        startHpB: fB.stats.maxHp
      });

      const winner = state.characters[duel.winnerId];
      const loser = state.characters[duel.loserId];
      nextRound.push(winner);

      if (currentRound.length === 2) {
        runnerUp = loser;
      }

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
  const seasonText = SEASONS[state.meta.season] || "";

  // 우승자·준우승자 보상 및 천하 공적(majorFeats) 적립
  if ((champion.realm?.rankIndex ?? 0) < 7) {
    champion.title = "천하제일인";
  }
  champion.realm.exp = Math.min(100, (champion.realm.exp || 0) + 25);

  if (champSect) {
    champSect.resources.reputation += 90;
    champSect.resources.silver += 450;
    champSect.resources.elixirs += 3;
    champSect.historyScore += 60;

    const ms = ensureSectMilestones(champSect);
    ms.majorFeats += 1;
    if ((champion.realm?.rankIndex ?? 0) >= ms.peakRankAchieved) {
      ms.peakRankAchieved = champion.realm.rankIndex;
      ms.peakAchievedYear = year;
    }
  }
  if (runnerUpSect) {
    runnerUpSect.resources.reputation += 40;
    runnerUpSect.resources.silver += 200;
    runnerUpSect.resources.elixirs += 1;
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
    narrative: `강호력 ${year}년 ${seasonText}, ${pending.title} 결승에서 ${champSect ? champSect.name + "의 " : "재야의 "}${fullName(champion)}이(가) ${fullName(runnerUp)}을(를) 꺾고 우승해 '천하제일인'의 칭호를 얻었다.`
  });

  return { ok: true, record, log };
}

// =========================================================
// 3. 다단계 강호 위기 발동 · 진행 · 해결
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
    name: "중원무림맹",
    alignment: "연합",
    leaderSectId: defenders[0] || playerSect?.id || null,
    memberSectIds: defenders,
    formedYear: year
  });

  const template = CRISIS_TEMPLATES.demonic_cult_rise;
  const stageCfg = template.stages[0];

  state.world.activeCrisis = {
    id: nextId(state, "crisis"),
    key: template.key,
    title: template.title,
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
    outcome: { crisisKey: template.key, antagonistSectId: cultSect.id, stage: 1 },
    narrative: `강호력 ${year}년 봄, 변방에서 세를 불린 '${cultSect.name}'이(가) 중원을 겨누며 '마교 대두'의 서막이 올랐다. 중원 각 문파는 중원무림맹을 결성해 대응에 나섰다.`
  });
}

function startOrthodoxUnorthodoxWar(state, orthodox, unorthodox, events) {
  const year = state.meta.worldYear;
  const playerSect = state.sects[state.meta.playerSectId];

  const orthodoxIds = orthodox.sort((a, b) => b.historyScore - a.historyScore).map((s) => s.id);
  const unorthodoxIds = unorthodox.sort((a, b) => b.historyScore - a.historyScore).map((s) => s.id);

  upsertCoalition(state, {
    key: "orthodox_league",
    name: "정파무림맹",
    alignment: "정파",
    leaderSectId: orthodoxIds[0],
    memberSectIds: orthodoxIds,
    formedYear: year
  });
  upsertCoalition(state, {
    key: "unorthodox_league",
    name: "사파패도련",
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

  const template = CRISIS_TEMPLATES.orthodox_unorthodox_war;
  const stageCfg = template.stages[0];

  state.world.activeCrisis = {
    id: nextId(state, "crisis"),
    key: template.key,
    title: template.title,
    startedYear: year,
    stage: 1,
    stageTurnsLeft: stageCfg.durationTurns,
    threat: 30,
    antagonistSectId: antagonist.id,
    antagonistName: playerIsUnorthodox ? `정파무림맹(${antagonist.name})` : `사파패도련(${antagonist.name})`,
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
    outcome: { crisisKey: template.key, antagonistSectId: antagonist.id, stage: 1 },
    narrative: `강호력 ${year}년 봄, ${state.sects[orthodoxIds[0]].name}을(를) 필두로 한 정파무림맹과 ${state.sects[unorthodoxIds[0]].name}이(가) 이끄는 사파패도련이 정면 충돌하며 '정사대전'이 발발했다.`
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

  const template = CRISIS_TEMPLATES[crisis.key];
  const stageCfg = template.stages[crisis.stage - 1];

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
      const nextCfg = template.stages[crisis.stage - 1];
      crisis.stageTurnsLeft = nextCfg.durationTurns;

      ensureCrisisBossRoster(state, antagonist, crisis.stage + 1);

      pushEvent(state, events, {
        type: "crisis_escalated",
        importance: 3,
        refs: { sectIds: [antagonist.id] },
        outcome: { crisisKey: crisis.key, stage: crisis.stage, threat: crisis.threat },
        narrative: `강호력 ${state.meta.worldYear}년 ${SEASONS[state.meta.season]}, '${crisis.title}'이(가) ${nextCfg.name}(으)로 격화되며 강호의 위기감(위협도 ${crisis.threat}%)이 극에 달했다.`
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
// 4. 플레이어 위기 개입 행동 (토벌 파견 · 군자금 지원 · 문파 수성)
// =========================================================
export function resolveCrisisAction(state, actionType, options = {}) {
  ensureCrisisState(state);
  const crisis = state.world.activeCrisis;
  const playerSect = state.sects?.[state.meta.playerSectId];

  if (!crisis || !playerSect) {
    return { ok: false, reason: "현재 진행 중인 강호 위기가 없습니다." };
  }
  if (crisis.actedThisTurn) {
    return { ok: false, reason: "이번 분기에는 이미 위기 대응 행동을 수행했습니다." };
  }

  const year = state.meta.worldYear;
  const seasonText = SEASONS[state.meta.season] || "";

  // (A) 군자금·영약 지원
  if (actionType === "support") {
    const silverCost = 150 + crisis.stage * 80;
    const elixirCost = crisis.stage >= 2 ? 1 : 0;

    if (playerSect.resources.silver < silverCost) {
      return { ok: false, reason: `지원에 필요한 은자(${silverCost}냥)가 부족합니다.` };
    }
    if (playerSect.resources.elixirs < elixirCost) {
      return { ok: false, reason: `지원에 필요한 영약(${elixirCost}개)이 부족합니다.` };
    }

    playerSect.resources.silver -= silverCost;
    playerSect.resources.elixirs -= elixirCost;
    playerSect.resources.reputation += 18 + crisis.stage * 8;

    const threatDrop = 14 + crisis.stage * 2;
    crisis.threat = clamp(crisis.threat - threatDrop, 0, 100);
    crisis.playerContribution += 20;
    crisis.actedThisTurn = true;

    const log = pushEvent(state, null, {
      type: "crisis_support",
      importance: 2,
      refs: { sectIds: [playerSect.id] },
      outcome: { actionType, silverCost, elixirCost, threatDrop, threatNow: crisis.threat },
      narrative: `강호력 ${year}년 ${seasonText}, ${playerSect.name}이(가) 은자 ${silverCost}냥${elixirCost ? `과 영약 ${elixirCost}개` : ""}를 전선에 지원해 '${crisis.title}'의 기세를 꺾었다.`
    });

    if (crisis.threat <= 0) {
      const endEvents = [];
      concludeCrisis(state, true, "연합군의 전방위 압박과 보급 우세", endEvents);
      return { ok: true, actionType, threatDrop, concluded: true, victory: true, log, endLog: endEvents[0] };
    }

    return { ok: true, actionType, threatDrop, concluded: false, log };
  }

  // (B) 문파 수성
  if (actionType === "fortify") {
    const silverCost = 80;
    if (playerSect.resources.silver < silverCost) {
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
      narrative: `강호력 ${year}년 ${seasonText}, ${playerSect.name}은(는) 산문을 굳게 닫고 수성 진형을 정비해 난세에 대비했다.`
    });

    return { ok: true, actionType, concluded: false, log };
  }

  // (C) 정예 토벌대 파견 (1~2단계: 1:1 선봉 격파 / 3단계: 3인 연승전 최종 결전)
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
        teamAIds: options.charIds,
        lethal: false,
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

    const playerRoster = Array.isArray(options.charIds) && options.charIds.length > 0
      ? options.charIds
          .map((id) => state.characters?.[id])
          .filter((c) => c && c.sectId === playerSect.id && c.status === "active")
      : getActiveMembers(state, playerSect.id).sort(
          (a, b) => calculateCombatPower(state, b).total - calculateCombatPower(state, a).total
        );

    const fighter = playerRoster[0];
    if (!fighter) {
      crisis.actedThisTurn = false;
      return { ok: false, reason: "파견할 수 있는 활동 제자가 없습니다." };
    }

    const enemyIdx = crisis.stage === 1 ? Math.min(enemyMembers.length - 1, 2) : Math.min(enemyMembers.length - 1, 1);
    const enemyFighter = enemyMembers[enemyIdx];

    const duel = simulateDuel(state, fighter.id, enemyFighter.id, {
      lethal: false,
      applyState: true
    });

    const won = duel.winnerId === fighter.id;
    const threatDelta = won ? -(20 + crisis.stage * 4) : 8;
    crisis.threat = clamp(crisis.threat + threatDelta, 0, 100);
    crisis.playerContribution += won ? 35 : 10;

    if (won) {
      playerSect.resources.reputation += 25 + crisis.stage * 10;
    }

    const log = pushEvent(state, null, {
      type: "crisis_skirmish",
      importance: 2,
      refs: { sectIds: [playerSect.id, antagonist.id], charIds: [fighter.id, enemyFighter.id] },
      outcome: { stage: crisis.stage, won, threatDelta, threatNow: crisis.threat },
      narrative: won
        ? `강호력 ${year}년 ${seasonText}, ${playerSect.name}의 ${fullName(fighter)}이(가) 전선에서 ${antagonist.name}의 ${fullName(enemyFighter)}을(를) 제압하며 위기를 크게 늦췄다.`
        : `강호력 ${year}년 ${seasonText}, ${playerSect.name}의 ${fullName(fighter)}이(가) ${antagonist.name}의 ${fullName(enemyFighter)}과(와) 격돌했으나 중과부적으로 물러났다.`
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
// 5. 위기 종결 정산 (보상 · 천하 공적 적립 · 후유증)
// =========================================================
function concludeCrisis(state, victory, reason, events) {
  const crisis = state.world.activeCrisis;
  if (!crisis) return;

  const year = state.meta.worldYear;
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
      const repReward = Math.round(80 * contribScale);
      const silverReward = Math.round(350 * contribScale);
      const elixirReward = Math.max(1, Math.round(2 * contribScale));

      playerSect.resources.reputation += repReward;
      playerSect.resources.silver += silverReward;
      playerSect.resources.elixirs += elixirReward;
      playerSect.historyScore += Math.round(50 * contribScale);

      // 실질 기여도 30 이상일 때만 천하 공적(majorFeats) 인정
      if (crisis.playerContribution >= 30) {
        const ms = ensureSectMilestones(playerSect);
        ms.majorFeats += 1;
        playerFeatEarned = true;
      }
    }

    // NPC 연합 수장 문파도 격퇴 공적 1회 인정
    const leadAllyId = (crisis.allySectIds || []).find((id) => id !== playerSect?.id);
    const leadAlly = leadAllyId ? state.sects?.[leadAllyId] : null;
    if (leadAlly && leadAlly.status === "active") {
      const allyMs = ensureSectMilestones(leadAlly);
      allyMs.majorFeats += 1;
    }

    if (antagonist) {
      antagonist.resources.silver = Math.max(0, Math.floor(antagonist.resources.silver * 0.4));
      antagonist.resources.reputation = Math.max(0, antagonist.resources.reputation - 80);
      if (!isAntagonistSupreme) {
        antagonist.tier = Math.max(1, antagonist.tier - 1);
      }
    }
  } else {
    for (const reg of Object.values(state.world.regions || {})) {
      reg.wilderness = clamp((reg.wilderness || 50) + 12, 0, 100);
    }

    if (playerSect) {
      const penaltyMult = crisis.fortified ? 0.3 : 1.0;
      const silverLoss = Math.round(playerSect.resources.silver * 0.28 * penaltyMult);
      const repLoss = Math.round(55 * penaltyMult);
      playerSect.resources.silver = Math.max(0, playerSect.resources.silver - silverLoss);
      playerSect.resources.reputation = Math.max(0, playerSect.resources.reputation - repLoss);
    }

    const weakVictim = getActiveSects(state)
      .filter((s) => !s.isPlayer && s.id !== crisis.antagonistSectId && s.tier <= 1)
      .sort((a, b) => a.historyScore - b.historyScore)[0];
    if (weakVictim) {
      weakVictim.status = "extinct";
      weakVictim.extinctYear = year;
    }

    if (antagonist) {
      antagonist.resources.reputation += 100;
      antagonist.historyScore += 70;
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
      ? `강호력 ${year}년 ${seasonText}, '${crisis.title}'이(가) ${reason}(으)로 종식되었다. 중원은 큰 피해를 딛고 새로운 질서를 맞이했다.`
      : `강호력 ${year}년 ${seasonText}, 중원 무림은 끝내 '${crisis.title}'을(를) 막지 못하고(${reason}) 막대한 상흔을 입었다.`
  });
}

// =========================================================
// 6. 내부 헬퍼 (연도 경지 상한 준수 신흥 마교 생성 · 보스 로스터 · 요약)
// =========================================================
function spawnAntagonistCult(state) {
  const year = state.meta.worldYear;
  const eraIndex = state.world.era?.index ?? 1;
  const yearCap = getYearRealmCap(year);

  const regionId = state.world.regions?.reg_xiyu
    ? "reg_xiyu"
    : state.world.regions?.reg_gansu
      ? "reg_gansu"
      : Object.keys(state.world.regions)[0];

  const sectId = nextId(state, "sect");
  const artId = nextId(state, "art");
  const leaderId = nextId(state, "char");

  // 연도별 경지 상한 엄수 (자연경은 보스로 임의 생성 금지 -> 최대 현경 6)
  const bossRank = Math.min(yearCap, clamp(2 + eraIndex, 2, 6));

  state.martialArts[artId] = {
    id: artId,
    name: "천마혈살공",
    category: "도법",
    rankIndex: bossRank,
    originSectId: sectId,
    creatorId: leaderId,
    createdYear: year,
    evolution: { parentArtId: null, generation: 2, keywords: ["천마", "혈기", "패도"] },
    combat: {
      powerCoef: Number((1.15 + bossRank * 0.14).toFixed(2)),
      qiCost: 18,
      counterTags: ["검법", "호신강기"],
      weakTags: ["심법", "보법"]
    },
    lore: {
      summary: "변방에서 전해 내려온 극양극패의 마도 절학.",
      moves: ["혈풍강림", "마기단절", "천마멸살"]
    }
  };

  state.sects[sectId] = {
    id: sectId,
    name: "혈마신교",
    orgType: "교단",
    alignment: "마교",
    tier: clamp(1 + Math.floor(eraIndex / 2), 1, 3),
    status: "active",
    isPlayer: false,
    regionId,
    foundedYear: year,
    extinctYear: null,
    lineage: { founderId: leaderId, parentSectId: null, surname: null, generationCount: 1 },
    milestones: {
      peakRankAchieved: bossRank,
      peakAchievedYear: year,
      majorFeats: 0,
      geniusFastTrackUntil: 0,
      lowActivityYears: 0
    },
    historyScore: 220 + eraIndex * 60,
    leaderId,
    aiProfile: "패권형",
    resources: { silver: 900, elixirs: 6, reputation: 180 },
    facilities: { trainingGround: 3, library: 2, apothecary: 1, escortAgency: 1 },
    ownedArtIds: [artId],
    relations: {}
  };

  const leaderHp = 115 + bossRank * 14;
  state.characters[leaderId] = {
    id: leaderId,
    familyName: "천",
    givenName: "혈마",
    title: "혈마교주",
    sectId,
    origin: "이단구도",
    role: "교주",
    status: "active",
    talentTier: "normal",
    ambition: 98,
    timeline: { birthYear: year - 38, joinYear: year, deathYear: null },
    family: { parentIds: [], childrenIds: [] },
    realm: { rankIndex: bossRank, exp: 40, bottleneck: false },
    stats: { physique: 82, insight: 84, mind: 72, hp: leaderHp, maxHp: leaderHp },
    traits: ["극단주의", "패도"],
    learnedArts: { [artId]: { mastery: 85, equipped: true } },
    mentorLegacyId: null
  };

  ensureCrisisBossRoster(state, state.sects[sectId], 3);
  return state.sects[sectId];
}

function ensureCrisisBossRoster(state, sect, minCount) {
  const current = getActiveMembers(state, sect.id);
  if (current.length >= minCount) return;

  const year = state.meta.worldYear;
  const eraIndex = state.world.era?.index ?? 1;
  const yearCap = getYearRealmCap(year);
  const artId = sect.ownedArtIds[0] || null;
  const titles = ["좌호법", "우호법", "혈랑장로", "흑풍선봉"];

  for (let i = current.length; i < minCount; i++) {
    const id = nextId(state, "char");
    const rank = Math.min(yearCap, clamp(1 + eraIndex, 1, 5));
    const maxHp = 105 + rank * 12;

    state.characters[id] = {
      id,
      familyName: ["혈", "흑", "백", "독"][i % 4],
      givenName: ["풍", "랑", "살", "영"][i % 4] + "객",
      title: titles[i % titles.length],
      sectId: sect.id,
      origin: "위기정예",
      role: "장로",
      status: "active",
      talentTier: "normal",
      ambition: 80,
      timeline: { birthYear: year - (26 + i * 4), joinYear: year, deathYear: null },
      family: { parentIds: [], childrenIds: [] },
      realm: { rankIndex: rank, exp: 30, bottleneck: false },
      stats: { physique: 70 + i * 3, insight: 70, mind: 65, hp: maxHp, maxHp },
      traits: ["호전적"],
      learnedArts: artId ? { [artId]: { mastery: 65, equipped: true } } : {},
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

  const stageCfg = CRISIS_TEMPLATES[c.key]?.stages[c.stage - 1];
  const antagonist = state.sects?.[c.antagonistSectId];
  const topEnemies = antagonist
    ? getActiveMembers(state, antagonist.id)
        .sort((a, b) => calculateCombatPower(state, b).total - calculateCombatPower(state, a).total)
        .slice(0, 3)
        .map((e) => ({
          id: e.id,
          name: fullName(e),
          realmName: REALM_NAMES[e.realm?.rankIndex ?? 0],
          power: calculateCombatPower(state, e).total
        }))
    : [];

  return {
    ...c,
    stageName: stageCfg?.name || `${c.stage}단계`,
    stageDesc: stageCfg?.desc || "",
    supportSilverCost: 150 + c.stage * 80,
    supportElixirCost: c.stage >= 2 ? 1 : 0,
    fortifySilverCost: 80,
    topEnemies
  };
}
