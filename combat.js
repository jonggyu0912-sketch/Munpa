// combat.js
import {
  REALM_NAMES,
  evaluateRealmBreakthroughRules,
  acclaimSupremeSectOnNaturalRealm
} from "./realmRules.js";
import { ensureSectMilestones, isCenturyGenius } from "./worldSim.js";

export { REALM_NAMES };

// 경지별 기초 무력 (인접 단계 간 약 1.5~1.7배 격차)
const REALM_BASE_POWER = [100, 180, 300, 480, 740, 1100, 1600, 2300];
const SEASONS = ["", "봄", "여름", "가을", "겨울"];

function clamp(val, min, max) {
  return Math.max(min, Math.min(max, val));
}

function round1(val) {
  const num = Number(val);
  return Number.isFinite(num) ? Math.round(num * 10) / 10 : 0;
}

function fullName(char) {
  if (!char) return "미상";
  return `${char.familyName || ""}${char.givenName || ""}`;
}

function nextId(state, prefix) {
  state.meta.seq = (state.meta.seq || 1) + 1;
  return `${prefix}_${String(state.meta.seq).padStart(4, "0")}`;
}

function getLegacy(state, char) {
  if (!char?.mentorLegacyId) return null;
  return state.legacies?.[char.mentorLegacyId] || null;
}

function getEquippedArts(state, char) {
  const entries = Object.entries(char?.learnedArts || {});
  const equipped = entries
    .filter(([artId, info]) => info?.equipped && state.martialArts?.[artId])
    .map(([artId, info]) => ({
      art: state.martialArts[artId],
      mastery: Number(info.mastery) || 0
    }));

  if (equipped.length > 0) return equipped;

  // 장착 무공이 비어 있다면 보유 무공 중 숙련도 최상위 1개를 기본 사용
  return entries
    .filter(([artId]) => Boolean(state.martialArts?.[artId]))
    .map(([artId, info]) => ({
      art: state.martialArts[artId],
      mastery: Number(info?.mastery) || 0
    }))
    .sort((a, b) => b.mastery - a.mastery)
    .slice(0, 1);
}

// =========================================================
// 1. 유산 보너스 포함 실효 능력치 계산
// =========================================================
export function getEffectiveStats(state, char) {
  const base = char?.stats || { physique: 50, insight: 50, mind: 50, hp: 100, maxHp: 100 };
  const legacy = getLegacy(state, char);
  const insightAdd = Number(legacy?.bonus?.insightAdd) || 0;

  return {
    physique: Number(base.physique) || 50,
    insight: (Number(base.insight) || 50) + insightAdd,
    mind: Number(base.mind) || 50,
    hp: Number(base.hp) ?? 100,
    maxHp: Number(base.maxHp) || 100,
    legacyInsightAdd: insightAdd,
    legacy
  };
}

// =========================================================
// 2. 경지 돌파 확률 사전 계산 (연도 제한 · 9:1 위상 · 희소성 통합)
// =========================================================
export function calculateBreakthroughChance(state, char, options = {}) {
  const rank = char?.realm?.rankIndex ?? 0;
  const targetRank = rank + 1;
  const rule = evaluateRealmBreakthroughRules(state, char, targetRank);

  if (!rule.allowed) {
    return {
      canAttempt: false,
      reason: rule.reason,
      chance: 0,
      qiDeviationRisk: 0,
      breakdown: {}
    };
  }

  const exp = Number(char?.realm?.exp) || 0;
  if (exp < 100 && !options.ignoreExpReq) {
    return {
      canAttempt: false,
      reason: `수련 경험치가 부족합니다 (${exp}/100).`,
      chance: 0,
      qiDeviationRisk: 0,
      breakdown: {}
    };
  }

  const eff = getEffectiveStats(state, char);
  const sect = char.sectId ? state.sects?.[char.sectId] : null;
  const elixirsUsed = clamp(Number(options.elixirsUsed) || 0, 0, 3);
  const genius = isCenturyGenius(char);

  const statBonus = (eff.insight - 50) * 0.0024 + (eff.mind - 50) * 0.0012;
  const elixirBonus = elixirsUsed * (targetRank >= 5 ? 0.035 : 0.07);
  const facilityBonus = sect
    ? (Number(sect.facilities?.trainingGround) || 0) * 0.012 +
      (Number(sect.facilities?.library) || 0) * 0.008
    : 0;

  let legacyBonus = Number(eff.legacy?.bonus?.breakthroughRateAdd) || 0;
  const equipped = getEquippedArts(state, char);
  const matchesSpecialty =
    eff.legacy?.bonus?.specialtyCategory &&
    equipped.some((item) => item.art.category === eff.legacy.bonus.specialtyCategory);
  if (matchesSpecialty) {
    legacyBonus += 0.025;
  }

  const geniusBonus = genius ? (targetRank >= 6 ? 0.08 : 0.18) : 0;
  const retryBonus = char.realm?.bottleneck ? 0.025 : 0;

  // 기본 기하급수 확률 + 보정 합산 후 문파 위상(9:1) · 희소성 · 700년 배율 적용
  const preMult = clamp(
    rule.baseRate + statBonus + elixirBonus + facilityBonus + legacyBonus + geniusBonus + retryBonus,
    0.005,
    0.92
  );
  const chance = clamp(
    preMult * rule.tierMultiplier * rule.scarcityMultiplier * rule.naturalCycleMult,
    0.001,
    0.92
  );

  // 실패 시 주화입마(내상) 확률: 문파 위상 초월 시 위험 증가, 천재는 소폭 경감
  const qiDeviationRisk = clamp(
    0.16 + rank * 0.045 - (eff.mind - 50) * 0.004 - (genius ? 0.05 : 0) + (rule.overSteps > 0 ? 0.08 : 0),
    0.03,
    0.65
  );

  return {
    canAttempt: true,
    reason: null,
    targetRank,
    targetRankName: REALM_NAMES[targetRank],
    isGenius: genius,
    tierWarning: rule.tierWarning,
    chance: Number(chance.toFixed(4)),
    qiDeviationRisk: Number(qiDeviationRisk.toFixed(3)),
    breakdown: {
      baseRate: round1(rule.baseRate * 100),
      statBonus: round1(statBonus * 100),
      elixirBonus: round1(elixirBonus * 100),
      facilityBonus: round1(facilityBonus * 100),
      legacyBonus: round1(legacyBonus * 100),
      geniusBonus: round1(geniusBonus * 100),
      retryBonus: round1(retryBonus * 100),
      tierMult: rule.tierMultiplier,
      scarcityMult: rule.scarcityMultiplier
    }
  };
}

// =========================================================
// 3. 경지 돌파 실행 (자원 소모 · 마일스톤 · 자연경 추대 연동)
// =========================================================
export function attemptBreakthrough(state, charId, options = {}) {
  const char = state.characters?.[charId];
  if (!char || char.status !== "active") {
    return { ok: false, reason: "활동 중인 제자가 아닙니다." };
  }

  const sect = char.sectId ? state.sects?.[char.sectId] : null;
  const elixirsUsed = clamp(Number(options.elixirsUsed) || 0, 0, 3);

  if (elixirsUsed > 0 && (!sect || (sect.resources?.elixirs || 0) < elixirsUsed)) {
    return { ok: false, reason: "문파에 보유한 영약이 부족합니다." };
  }

  const preview = calculateBreakthroughChance(state, char, {
    elixirsUsed,
    ignoreExpReq: options.ignoreExpReq
  });
  if (!preview.canAttempt) {
    return { ok: false, reason: preview.reason };
  }

  if (sect && elixirsUsed > 0) {
    sect.resources.elixirs -= elixirsUsed;
  }

  const roll = Math.random();
  const success = roll < preview.chance;
  const year = state.meta.worldYear;
  const seasonText = SEASONS[state.meta.season] || "";
  const name = fullName(char);
  const genius = isCenturyGenius(char);

  let qiDeviation = false;
  let hpLost = 0;
  let repGain = 0;
  let featEarned = false;

  if (success) {
    char.realm.rankIndex = preview.targetRank;
    char.realm.exp = 0;
    char.realm.bottleneck = false;
    char.stats.maxHp += 15 + preview.targetRank * (genius ? 6 : 5);
    char.stats.hp = char.stats.maxHp;

    // 700년 만의 자연경(7) 달성 시 즉시 천하제일문파 추대 및 전용 대사건 기록
    if (preview.targetRank === 7) {
      const supremeRes = acclaimSupremeSectOnNaturalRealm(state, char);
      return {
        ok: true,
        success: true,
        qiDeviation: false,
        hpLost: 0,
        repGain: 500,
        featEarned: true,
        preview,
        supremeSect: supremeRes.supremeSect,
        log: supremeRes.log
      };
    }

    if (sect) {
      const repScale = genius ? 1.7 : 1.0;
      repGain = Math.round((15 + preview.targetRank * 24) * repScale);
      sect.resources.reputation += repGain;

      const ms = ensureSectMilestones(sect);
      if (preview.targetRank >= ms.peakRankAchieved || year - (ms.peakAchievedYear || 0) > 15) {
        ms.peakRankAchieved = Math.max(ms.peakRankAchieved, preview.targetRank);
        ms.peakAchievedYear = year;
      }

      if (genius && preview.targetRank >= 3) {
        ms.geniusFastTrackUntil = Math.max(ms.geniusFastTrackUntil || 0, year + 35);
        if (preview.targetRank >= 5) {
          ms.majorFeats += 1;
          featEarned = true;
        }
      }
    }
  } else {
    char.realm.exp = 70;
    char.realm.bottleneck = true;

    if (Math.random() < preview.qiDeviationRisk) {
      qiDeviation = true;
      hpLost = Math.floor(char.stats.maxHp * (0.18 + Math.random() * 0.14));
      char.stats.hp = Math.max(10, char.stats.hp - hpLost);
      if (char.stats.hp <= char.stats.maxHp * 0.45) {
        char.status = "injured";
      }
    }
  }

  const geniusTag = genius ? "불세출의 천재 " : "";
  const featNote = featEarned ? " 천하가 주목하는 대공적으로 문파의 위상이 크게 치솟았다." : "";
  const narrative = success
    ? `강호력 ${year}년 ${seasonText}, ${geniusTag}${name}이(가) 영약 ${elixirsUsed}개를 복용하고 병목을 깨뜨려 '${preview.targetRankName}' 경지에 올랐다.${featNote}`
    : qiDeviation
      ? `강호력 ${year}년 ${seasonText}, ${name}이(가) '${preview.targetRankName}' 돌파에 실패하며 경맥이 역류해 내상(-${hpLost} HP)을 입었다.`
      : `강호력 ${year}년 ${seasonText}, ${name}이(가) '${preview.targetRankName}' 돌파를 시도했으나 벽을 넘지 못했다.`;

  const log = {
    id: nextId(state, `log_${year}_${state.meta.season}`),
    year,
    season: state.meta.season,
    turn: state.meta.turn,
    type: success ? "breakthrough_success" : "breakthrough_fail",
    importance: success && (preview.targetRank >= 3 || genius) ? 3 : 2,
    refs: {
      sectIds: sect ? [sect.id] : [],
      charIds: [char.id],
      artIds: []
    },
    outcome: {
      success,
      targetRank: preview.targetRank,
      chance: preview.chance,
      elixirsUsed,
      isGenius: genius,
      repGain,
      featEarned,
      qiDeviation,
      hpLost
    },
    narrative
  };

  if (options.recordLog !== false) {
    state.chronicle.push(log);
  }

  return { ok: true, success, qiDeviation, hpLost, repGain, featEarned, preview, log };
}

// =========================================================
// 4. 무공 상성(counterTags / weakTags) 및 전투력 계산
// =========================================================
function collectDefenderProfileTags(char, equippedArts) {
  const tags = new Set();
  for (const trait of char?.traits || []) tags.add(trait);
  for (const { art } of equippedArts) {
    if (art.category) tags.add(art.category);
    for (const kw of art.evolution?.keywords || []) tags.add(kw);
  }
  return tags;
}

export function evaluateTagMatchup(selfEquipped, oppChar, oppEquipped) {
  const oppTags = collectDefenderProfileTags(oppChar, oppEquipped);
  const countered = [];
  const weakened = [];

  for (const { art } of selfEquipped) {
    for (const tag of art.combat?.counterTags || []) {
      if (oppTags.has(tag) && !countered.includes(tag)) countered.push(tag);
    }
    for (const tag of art.combat?.weakTags || []) {
      if (oppTags.has(tag) && !weakened.includes(tag)) weakened.push(tag);
    }
  }

  const counterBonus = Math.min(0.25, countered.length * 0.10);
  const weakPenalty = Math.min(0.20, weakened.length * 0.08);
  const multiplier = Number((1 + counterBonus - weakPenalty).toFixed(3));

  return { multiplier, countered, weakened };
}

export function calculateCombatPower(state, char, opponent = null, currentHpOverride = null) {
  const rank = char?.realm?.rankIndex ?? 0;
  const eff = getEffectiveStats(state, char);
  const equipped = getEquippedArts(state, char);

  // 1) 경지 기초 무력 + 근골·오성 보정
  const baseRealm = REALM_BASE_POWER[rank] ?? 100;
  const statPower = eff.physique * 1.6 + eff.insight * 1.1 + eff.mind * 0.5;

  // 2) 장착 무공 기여도 (최대 3개 합산, 주력 무공 100% / 보조 45%)
  const sortedArts = [...equipped].sort(
    (a, b) => (b.art.combat?.powerCoef || 1) * b.mastery - (a.art.combat?.powerCoef || 1) * a.mastery
  );
  let artPower = 0;
  let legacyMatchBonus = 0;

  sortedArts.slice(0, 3).forEach((item, idx) => {
    const weight = idx === 0 ? 1.0 : 0.45;
    const coef = Number(item.art.combat?.powerCoef) || 1.0;
    const artRankScale = 1 + (item.art.rankIndex || 0) * 0.14;
    const genScale = 1 + Math.max(0, (item.art.evolution?.generation || 1) - 1) * 0.08;
    const masteryFactor = 0.4 + (item.mastery / 100) * 0.85;

    const singlePower = 75 * coef * artRankScale * genScale * masteryFactor * weight;
    artPower += singlePower;

    if (
      eff.legacy?.bonus?.specialtyCategory &&
      item.art.category === eff.legacy.bonus.specialtyCategory
    ) {
      legacyMatchBonus += singlePower * 0.15;
    }
  });

  // 3) 상대가 지정된 경우 무공 상성 배율 적용
  let matchup = { multiplier: 1, countered: [], weakened: [] };
  if (opponent) {
    const oppEquipped = getEquippedArts(state, opponent);
    matchup = evaluateTagMatchup(equipped, opponent, oppEquipped);
  }

  // 4) 현재 체력(부상) 페널티 (최대 30% 하락)
  const hpNow = currentHpOverride !== null ? currentHpOverride : eff.hp;
  const hpRatio = clamp(hpNow / Math.max(1, eff.maxHp), 0.1, 1);
  const hpFactor = 0.7 + hpRatio * 0.3;

  const subtotal = baseRealm + statPower + artPower + legacyMatchBonus;
  const total = round1(subtotal * matchup.multiplier * hpFactor);

  return {
    total,
    primaryArtName: sortedArts[0]?.art?.name || "기본 권각",
    matchup,
    breakdown: {
      baseRealm: round1(baseRealm),
      statPower: round1(statPower),
      artPower: round1(artPower),
      legacyMatchBonus: round1(legacyMatchBonus),
      matchupMult: matchup.multiplier,
      hpFactor: round1(hpFactor)
    }
  };
}

// =========================================================
// 5. 1대1 비무 시뮬레이션 (합 단위 공방 로그 생성)
// =========================================================
export function simulateDuel(state, charAId, charBId, options = {}) {
  const charA = state.characters?.[charAId];
  const charB = state.characters?.[charBId];
  if (!charA || !charB) {
    return { ok: false, reason: "비무 대상 인물을 찾을 수 없습니다." };
  }

  const maxRounds = options.maxRounds || 5;
  const lethal = Boolean(options.lethal);

  let hpA = options.startHpA ?? charA.stats.hp;
  let hpB = options.startHpB ?? charB.stats.hp;
  const maxHpA = charA.stats.maxHp || 100;
  const maxHpB = charB.stats.maxHp || 100;

  const initPowerA = calculateCombatPower(state, charA, charB, hpA);
  const initPowerB = calculateCombatPower(state, charB, charA, hpB);

  const rounds = [];
  let winner = null;
  let loser = null;

  for (let r = 1; r <= maxRounds; r++) {
    const powA = calculateCombatPower(state, charA, charB, hpA);
    const powB = calculateCombatPower(state, charB, charA, hpB);

    const rollA = powA.total * (0.88 + Math.random() * 0.24);
    const rollB = powB.total * (0.88 + Math.random() * 0.24);

    const ratio = rollA / Math.max(1, rollB);
    let dmgToB = 0;
    let dmgToA = 0;

    if (ratio >= 1) {
      dmgToB = Math.round(clamp(16 * ratio, 12, 48));
      dmgToA = Math.round(clamp(10 / ratio, 4, 18));
    } else {
      dmgToA = Math.round(clamp(16 / ratio, 12, 48));
      dmgToB = Math.round(clamp(10 * ratio, 4, 18));
    }

    hpB = Math.max(0, hpB - dmgToB);
    hpA = Math.max(0, hpA - dmgToA);

    const dominant = rollA >= rollB ? fullName(charA) : fullName(charB);
    const usedArt = rollA >= rollB ? powA.primaryArtName : powB.primaryArtName;

    rounds.push({
      round: r,
      dominant,
      usedArt,
      dmgToA,
      dmgToB,
      hpA,
      hpB,
      summary: `${r}합: ${dominant}의 '${usedArt}' 공세 우위 (${fullName(charA)} -${dmgToA}, ${fullName(charB)} -${dmgToB})`
    });

    const stopThresholdA = lethal ? 0 : Math.floor(maxHpA * 0.15);
    const stopThresholdB = lethal ? 0 : Math.floor(maxHpB * 0.15);

    if (hpB <= stopThresholdB || hpA <= stopThresholdA) {
      winner = hpA >= hpB ? charA : charB;
      loser = winner === charA ? charB : charA;
      break;
    }
  }

  if (!winner) {
    const pctA = hpA / maxHpA;
    const pctB = hpB / maxHpB;
    winner = pctA >= pctB ? charA : charB;
    loser = winner === charA ? charB : charA;
  }

  if (options.applyState !== false) {
    charA.stats.hp = Math.max(lethal ? 0 : 10, hpA);
    charB.stats.hp = Math.max(lethal ? 0 : 10, hpB);

    if (lethal && loser.stats.hp <= 0) {
      loser.status = "dead";
      loser.timeline.deathYear = state.meta.worldYear;
    } else if (loser.stats.hp <= loser.stats.maxHp * 0.35) {
      loser.status = "injured";
    }
  }

  return {
    ok: true,
    winnerId: winner.id,
    loserId: loser.id,
    winnerName: fullName(winner),
    loserName: fullName(loser),
    roundsPlayed: rounds.length,
    remainingHp: { [charA.id]: hpA, [charB.id]: hpB },
    powerSnapshot: {
      [charA.id]: initPowerA,
      [charB.id]: initPowerB
    },
    rounds
  };
}

// =========================================================
// 6. 문파 비무 (3인 연승전 / 1:1 순번제 지원)
// =========================================================
export function simulateSectMatch(state, sectAId, sectBId, options = {}) {
  const sectA = state.sects?.[sectAId];
  const sectB = state.sects?.[sectBId];
  if (!sectA || !sectB) {
    return { ok: false, reason: "비무 대상 문파를 찾을 수 없습니다." };
  }

  const teamSize = options.teamSize || 3;
  const mode = options.mode || "winner_stays"; // "winner_stays" | "best_of_3"

  const pickRoster = (sectId, explicitIds) => {
    if (Array.isArray(explicitIds) && explicitIds.length > 0) {
      return explicitIds
        .map((id) => state.characters[id])
        .filter((c) => c && c.status === "active")
        .slice(0, teamSize);
    }
    return Object.values(state.characters)
      .filter((c) => c.sectId === sectId && c.status === "active")
      .sort((a, b) => calculateCombatPower(state, b).total - calculateCombatPower(state, a).total)
      .slice(0, teamSize);
  };

  const teamA = pickRoster(sectAId, options.teamAIds);
  const teamB = pickRoster(sectBId, options.teamBIds);

  if (teamA.length === 0 || teamB.length === 0) {
    return { ok: false, reason: "출전 가능한 활동 제자가 부족합니다." };
  }

  const matches = [];
  let winnerSect = null;
  let loserSect = null;

  if (mode === "winner_stays") {
    let idxA = 0;
    let idxB = 0;
    let hpA = teamA[0].stats.hp;
    let hpB = teamB[0].stats.hp;

    while (idxA < teamA.length && idxB < teamB.length) {
      const fA = teamA[idxA];
      const fB = teamB[idxB];

      const duel = simulateDuel(state, fA.id, fB.id, {
        startHpA: hpA,
        startHpB: hpB,
        lethal: Boolean(options.lethal),
        applyState: options.applyState !== false
      });

      matches.push({
        matchNo: matches.length + 1,
        fighterA: fullName(fA),
        fighterB: fullName(fB),
        ...duel
      });

      if (duel.winnerId === fA.id) {
        idxB += 1;
        hpA = Math.min(fA.stats.maxHp, duel.remainingHp[fA.id] + Math.round(fA.stats.maxHp * 0.15));
        if (idxB < teamB.length) hpB = teamB[idxB].stats.hp;
      } else {
        idxA += 1;
        hpB = Math.min(fB.stats.maxHp, duel.remainingHp[fB.id] + Math.round(fB.stats.maxHp * 0.15));
        if (idxA < teamA.length) hpA = teamA[idxA].stats.hp;
      }
    }

    winnerSect = idxA < teamA.length ? sectA : sectB;
    loserSect = winnerSect === sectA ? sectB : sectA;
  } else {
    let winsA = 0;
    let winsB = 0;
    const count = Math.min(teamA.length, teamB.length);

    for (let i = 0; i < count; i++) {
      const duel = simulateDuel(state, teamA[i].id, teamB[i].id, {
        lethal: Boolean(options.lethal),
        applyState: options.applyState !== false
      });
      matches.push({
        matchNo: i + 1,
        fighterA: fullName(teamA[i]),
        fighterB: fullName(teamB[i]),
        ...duel
      });
      if (duel.winnerId === teamA[i].id) winsA += 1;
      else winsB += 1;
    }

    winnerSect = winsA >= winsB ? sectA : sectB;
    loserSect = winnerSect === sectA ? sectB : sectA;
  }

  const repGain = 20 + loserSect.tier * 12;
  winnerSect.resources.reputation += repGain;
  loserSect.resources.reputation = Math.max(0, loserSect.resources.reputation - Math.floor(repGain * 0.4));

  const relDelta = options.lethal ? -35 : -5;
  sectA.relations[sectBId] = clamp((sectA.relations[sectBId] || 0) + relDelta, -100, 100);
  sectB.relations[sectAId] = clamp((sectB.relations[sectAId] || 0) + relDelta, -100, 100);

  const year = state.meta.worldYear;
  const seasonText = SEASONS[state.meta.season] || "";
  const log = {
    id: nextId(state, `log_${year}_${state.meta.season}`),
    year,
    season: state.meta.season,
    turn: state.meta.turn,
    type: "sect_match",
    importance: 3,
    refs: {
      sectIds: [sectAId, sectBId],
      charIds: [...teamA.map((c) => c.id), ...teamB.map((c) => c.id)],
      artIds: []
    },
    outcome: {
      mode,
      winnerSectId: winnerSect.id,
      loserSectId: loserSect.id,
      totalMatches: matches.length,
      repGain
    },
    narrative: `강호력 ${year}년 ${seasonText}, ${sectA.name}과(와) ${sectB.name}의 문파 비무(${matches.length}전)에서 ${winnerSect.name}이(가) 승리하며 명성 ${repGain}을(를) 얻었다.`
  };

  if (options.recordLog !== false) {
    state.chronicle.push(log);
  }

  return {
    ok: true,
    winnerSectId: winnerSect.id,
    winnerSectName: winnerSect.name,
    loserSectName: loserSect.name,
    matches,
    log
  };
}
