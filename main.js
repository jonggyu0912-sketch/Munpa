// main.js
import { createInitialState, applyWorldBlueprint } from "./seed.js";
import { runWorldTurn, ensureSectMilestones, isCenturyGenius } from "./worldSim.js";
import {
  getYearRealmCapInfo,
  getSectRealmCeiling,
  getNaturalRealmGateStatus
} from "./realmRules.js";
import {
  REALM_NAMES,
  getEffectiveStats,
  calculateBreakthroughChance,
  attemptBreakthrough,
  calculateCombatPower,
  simulateSectMatch
} from "./combat.js";
import {
  FACILITY_CONFIG,
  SECT_POLICIES,
  MARTIAL_ART_CATEGORIES,
  getRelationTier,
  getMasterMentorshipBonus,
  treatDisciple,
  refreshCommissions,
  dispatchCommission,
  recruitApprentice,
  rewardDisciple,
  getRecruitCandidates,
  calculateRecruitChance,
  recruitWanderer,
  assignDirectMaster,
  retireCharacter,
  resolveSuccession,
  startRoaming,
  startSeclusion,
  cancelActivity,
  getPillCraftInfo,
  craftPills,
  consumeElixir,
  getRelicCraftInfo,
  craftSectRelic,
  setSectPolicy,
  getFacilityUpgradeInfo,
  upgradeFacility,
  getEvolutionPreview,
  evolveMartialArt,
  getCreationPreview,
  createOriginalMartialArt,
  teachArtToDisciple,
  assignLegacyMentor,
  sendDiplomaticGift,
  proposeAlliance,
  requestJointTraining,
  requestVassalage,
  declareIndependence,
  resolveDiplomacyRequest,
  processPlayerSectTurn
} from "./sectActions.js";
import {
  ensureCrisisState,
  processWorldCrisesAndTournaments,
  resolveSecretRealm,
  runTournament,
  resolveCrisisAction,
  getCrisisSummary
} from "./crisis.js";
import {
  saveState,
  loadState,
  clearSavedState,
  exportStateToFile,
  importStateFromFile,
  getCharacterAge,
  queryCompendium,
  getCompendiumFilterOptions,
  getCharacterHistory,
  getSectHistory
} from "./state.js";
import {
  setApiKey,
  getApiKey,
  setModelMode,
  getModelMode,
  setModelIds,
  getModelIds,
  fetchAvailableModels,
  setApiLoadingHandler,
  enrichEventsWithAI,
  enrichEvolvedArtWithAI,
  enrichCreatedArtWithAI,
  enrichSectMatchWithAI,
  generateAlternateWorldWithAI,
  generateSectDetailWithAI,
  generateCharacterDetailWithAI,
  generateArtDetailWithAI
} from "./api.js";

const SEASONS = ["", "봄", "여름", "가을", "겨울"];
const TIER_NAMES = ["초막", "지방문관", "일대명문", "대문파", "천하명문"];
const INTEGRITY_LABELS = { intact: "완본", fragmented: "잔결", lost: "실전" };

const TIER_REQUIREMENTS = {
  1: { score: 90,  rep: 45,  members: 4, longevity: 0,  fastLongevity: 0,  reqRank: 2 },
  2: { score: 260, rep: 190, members: 5, longevity: 20, fastLongevity: 7,  reqRank: 2 },
  3: { score: 560, rep: 480, members: 6, longevity: 38, fastLongevity: 14, reqRank: 4, reqEvolvedArt: true },
  4: { score: 960, rep: 920, members: 7, longevity: 58, fastLongevity: 22, reqRank: 5, reqMajorFeat: true }
};

const LOADING_TIPS = [
  "초막 시절에는 기본 수입이 적고 겨울 유지비가 높습니다. 분기별 강호 의뢰로 생계와 약재를 확보하세요.",
  "어린 입문생은 유지비가 낮고 충성도가 높지만, 외부 객경은 대우가 나쁘거나 적자가 나면 비급을 들고 배신할 수 있습니다.",
  "영단은 대문파(3단계) 이상·약방 Lv.3부터 연단 제조가 열리며, 천지영약은 오직 의뢰·유람 기연과 비경 쟁탈전에서만 얻습니다.",
  "경지 돌파에 실패하면 경험치가 크게 후퇴하고 수 분기 동안 병목 정체에 빠집니다. 폐관수련이나 천지영약으로 대비하세요.",
  "제자에게 문파 내 고수를 직속 사부로 배정하면 수련 효율이 최대 36% 오르며, 은거한 태상장로는 지도 보너스가 더 높습니다.",
  "타 문파 상세 모달에서 예물 증정, 혈맹 체결, 합동 수련, 산하 의탁 등 능동 외교를 펼칠 수 있습니다.",
  "대문파가 주조한 문파 신물은 현임 수장의 전투력을 크게 높여주지만, 전면전에서 패배하면 약탈당할 수 있습니다.",
  "문파·인물·무공 상세 모달의 [AI 상세 편찬]을 누르면 외교 비사, 인물 호오 관계, 초식 궤적까지 영구 사료로 기록됩니다."
];

// 앱 UI 상태
const ui = {
  activeTab: "overview",
  discipleFocus: {},
  breakthroughPills: {},
  breakthroughUseElixir: {},
  showMapDiplomacy: true,
  compendiumFilter: {
    sectId: "all",
    rankIndex: "all",
    lifeStatus: "all",
    category: "all",
    keyword: ""
  },
  chronicleMinImp: 1,
  lastEconomy: null,
  activeMatchModal: null,
  currentDetail: null,
  detailStack: [],
  tipTimer: null,
  tipIndex: 0
};

const initialLoad = loadState({ fallbackToInitial: true });
let state = initialLoad.state;
ensureCrisisState(state);
if (!Array.isArray(state.world.commissions) || state.world.commissions.length === 0) {
  refreshCommissions(state);
}

// =========================================================
// 전역 API 로딩 오버레이 + 게임 팁 순환 연동
// =========================================================
function showNextTip() {
  const tipEl = document.getElementById("loading-tip-text");
  if (!tipEl) return;
  tipEl.textContent = LOADING_TIPS[ui.tipIndex % LOADING_TIPS.length];
  ui.tipIndex = (ui.tipIndex + 1) % LOADING_TIPS.length;
}

setApiLoadingHandler(({ isLoading, label, model }) => {
  const overlay = document.getElementById("loading-overlay");
  const titleEl = document.getElementById("loading-title");
  const subEl = document.getElementById("loading-sub");
  if (!overlay) return;

  if (isLoading) {
    if (titleEl) titleEl.textContent = label || "사관이 기록을 편찬하고 있습니다";
    if (subEl) subEl.textContent = model ? `${model} 응답 대기 중...` : "Gemini API 응답 대기 중...";
    if (!overlay.classList.contains("open")) {
      ui.tipIndex = Math.floor(Math.random() * LOADING_TIPS.length);
      showNextTip();
      clearInterval(ui.tipTimer);
      ui.tipTimer = setInterval(showNextTip, 4000);
      overlay.classList.add("open");
    }
  } else {
    overlay.classList.remove("open");
    clearInterval(ui.tipTimer);
    ui.tipTimer = null;
  }
});

// =========================================================
// 유틸리티 · 라벨 · 링크 헬퍼
// =========================================================
function esc(val) {
  return String(val ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function fmt(val, digits = 0) {
  const num = Number(val);
  if (!Number.isFinite(num)) return "0";
  return digits > 0 ? num.toFixed(digits) : Math.round(num).toLocaleString("ko-KR");
}

function fmtPct(ratio) {
  const pct = Number(ratio) * 100;
  if (!Number.isFinite(pct)) return "0%";
  if (pct > 0 && pct < 1) return `${pct.toFixed(2)}%`;
  return `${pct.toFixed(1)}%`;
}

function fullName(c) {
  return `${c?.familyName || ""}${c?.givenName || ""}`;
}

function calName() {
  return state.world?.dimension?.calendarName || "신력";
}

function dimName() {
  return state.world?.dimension?.name || "이차원 무림";
}

function displayOrg(orgType) {
  return state.world?.dimension?.orgLabels?.[orgType] || orgType;
}

function displayAlign(alignment) {
  return state.world?.dimension?.alignmentLabels?.[alignment] || alignment;
}

function getPlayerSect() {
  return state.sects?.[state.meta.playerSectId] || null;
}

function getActiveSupremeSect() {
  const sup = state.world?.supremeSect;
  return sup && sup.active ? sup : null;
}

function charLink(charId, labelOverride = null, extraClass = "") {
  const c = state.characters?.[charId];
  const label = labelOverride || (c ? fullName(c) : "미상");
  if (!c) return esc(label);
  return `<button type="button" class="link-btn ${extraClass}" data-action="open-char-detail" data-char-id="${esc(charId)}">${esc(label)}</button>`;
}

function sectLink(sectId, labelOverride = null, extraClass = "") {
  const s = state.sects?.[sectId];
  const label = labelOverride || (s ? s.name : "무소속");
  if (!s) return esc(label);
  return `<button type="button" class="link-btn ${extraClass}" data-action="open-sect-detail" data-sect-id="${esc(sectId)}">${esc(label)}</button>`;
}

function artLink(artId, labelOverride = null, extraClass = "") {
  const a = state.martialArts?.[artId];
  const label = labelOverride || (a ? a.name : "없음");
  if (!a) return esc(label);
  return `<button type="button" class="link-btn ${extraClass}" data-action="open-art-detail" data-art-id="${esc(artId)}">${esc(label)}</button>`;
}

function getPrimaryArtObj(char) {
  const entries = Object.entries(char?.learnedArts || {})
    .filter(([artId]) => Boolean(state.martialArts?.[artId]))
    .sort((a, b) => Number(b[1]?.equipped) - Number(a[1]?.equipped) || (b[1]?.mastery || 0) - (a[1]?.mastery || 0));
  if (entries.length === 0) return null;
  return state.martialArts[entries[0][0]];
}

function getTalentBadgeHtml(char) {
  if (isCenturyGenius(char)) {
    return `<span class="badge badge-genius">불세출의 천재</span>`;
  }
  if (char?.talentTier === "prodigy" || char?.traits?.includes("기재")) {
    return `<span class="badge badge-info">기재</span>`;
  }
  return "";
}

function getStatusBadgeHtml(char) {
  if (char.status === "dead") return `<span class="badge">사망</span>`;
  if (char.status === "injured") return `<span class="badge badge-danger">부상</span>`;
  if (char.status === "retired") return `<span class="badge badge-purple">은거</span>`;
  if (char.status === "roaming") {
    return `<span class="badge badge-info">유람 (${char.activity?.turnsLeft || 1}분기)</span>`;
  }
  if (char.status === "secluded") {
    return `<span class="badge badge-accent">폐관 (${char.activity?.turnsLeft || 1}분기)</span>`;
  }
  return `<span class="badge badge-jade">활동</span>`;
}

function renderParagraphsHtml(text) {
  return String(text || "")
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean)
    .map((p) => `<p>${esc(p).replace(/\n/g, "<br>")}</p>`)
    .join("");
}

function getSectTierProgress(sect) {
  const year = state.meta.worldYear;
  const ms = ensureSectMilestones(sect);
  const activeMembers = Object.values(state.characters || {}).filter(
    (c) => c.sectId === sect.id && c.status === "active"
  );
  const activeGeniuses = activeMembers.filter((m) => isCenturyGenius(m));
  const hasActiveGenius = activeGeniuses.length > 0;
  const fastTrack = hasActiveGenius || year <= (ms.geniusFastTrackUntil || 0);
  const longevity = Math.max(0, year - (sect.foundedYear || 1));

  const living = Object.values(state.characters || {}).filter((c) => c.sectId === sect.id && c.status !== "dead");
  const topRank = living.length ? Math.max(...living.map((m) => m.realm?.rankIndex ?? 0)) : 0;
  const effectivePeakRank =
    year - (ms.peakAchievedYear || 0) <= 25
      ? Math.max(topRank, ms.peakRankAchieved || 0)
      : topRank;

  const hasEvolvedArt = (sect.ownedArtIds || []).some(
    (id) => (state.martialArts?.[id]?.evolution?.generation || 1) >= 2
  );

  const curTier = sect.tier || 0;
  const nextTier = curTier < 4 ? curTier + 1 : null;
  const checks = [];

  if (nextTier) {
    const req = TIER_REQUIREMENTS[nextTier];
    const reqLongevity = fastTrack ? req.fastLongevity : req.longevity;

    checks.push({
      label: "역사 점수",
      met: (sect.historyScore || 0) >= req.score,
      text: `${fmt(sect.historyScore)} / ${fmt(req.score)}`
    });
    checks.push({
      label: "문파 명성",
      met: (sect.resources?.reputation || 0) >= req.rep,
      text: `${fmt(sect.resources?.reputation)} / ${fmt(req.rep)}`
    });
    checks.push({
      label: "활동 문도",
      met: activeMembers.length >= req.members,
      text: `${activeMembers.length}명 / ${req.members}명`
    });
    checks.push({
      label: "존속 연수",
      met: longevity >= reqLongevity,
      text:
        fastTrack && req.longevity > req.fastLongevity
          ? `${longevity}년 / ${reqLongevity}년 (일반 ${req.longevity}년)`
          : `${longevity}년 / ${reqLongevity}년`
    });
    checks.push({
      label: "최고 경지 (최근 25년)",
      met: effectivePeakRank >= req.reqRank,
      text: `${REALM_NAMES[effectivePeakRank] || "삼류"} / ${REALM_NAMES[req.reqRank]} 이상`
    });

    if (req.reqEvolvedArt) {
      checks.push({
        label: "2세대+ 진전 절학",
        met: hasEvolvedArt || fastTrack,
        text: hasEvolvedArt ? "보유 완료" : fastTrack ? "천재 특혜 면제" : "미보유"
      });
    }
    if (req.reqMajorFeat) {
      const feats = ms.majorFeats || 0;
      checks.push({
        label: "천하 공적 (우승·위기·자연경)",
        met: feats >= 1 || hasActiveGenius,
        text: feats >= 1 ? `${feats}회 달성` : hasActiveGenius ? "천재 보유 특혜" : "0회 / 1회"
      });
    }
  }

  return {
    curTier,
    nextTier,
    ms,
    longevity,
    topRank,
    effectivePeakRank,
    activeGeniuses,
    hasActiveGenius,
    fastTrack,
    fastTrackUntil: ms.geniusFastTrackUntil || 0,
    lowActivityYears: ms.lowActivityYears || 0,
    checks,
    allMet: checks.length > 0 && checks.every((c) => c.met)
  };
}

function showNotice(message, isError = false) {
  const bar = document.getElementById("notice-bar");
  if (!bar) return;
  bar.textContent = message;
  bar.classList.toggle("error", Boolean(isError));
  bar.classList.add("show");
}

function commitAndRender() {
  saveState(state);
  renderAll();
}

// =========================================================
// 핵심 턴 진행 (1분기 / 1년 / 10년 + 주요 선택지 자동 정지)
// =========================================================
const AUTO_STOP_EVENTS = new Set([
  "century_genius_born",
  "natural_realm_ascended",
  "supreme_sect_acclaimed",
  "sect_war",
  "disciple_betrayal",
  "serendipity_found",
  "world_ranking_published"
]);

async function advanceSeasons(count = 1) {
  if (state.world.pendingSuccession) {
    showNotice("장문인 자리가 공석입니다. 문파 현황에서 후계자를 먼저 지명해 주세요.", true);
    ui.activeTab = "overview";
    renderAll();
    return;
  }

  const collectedEvents = [];
  let lastReport = null;
  let turnsRun = 0;
  let stopReason = null;

  for (let i = 0; i < count; i++) {
    const worldRes = runWorldTurn(state);
    const crisisRes = processWorldCrisesAndTournaments(state);
    lastReport = processPlayerSectTurn(state, ui.discipleFocus);
    turnsRun += 1;

    const turnEvents = [...worldRes.events, ...crisisRes.events];
    collectedEvents.push(...turnEvents);

    if (state.world.pendingSuccession) {
      stopReason = "본 문파 수장이 자리를 비워 후계자 지명이 필요합니다.";
      break;
    }

    if (count > 1) {
      const special = turnEvents.find((e) => AUTO_STOP_EVENTS.has(e.type));
      if (special) {
        stopReason = special.narrative;
        break;
      }
      if (state.world.pendingDiplomacy) {
        stopReason = state.world.pendingDiplomacy.summary;
        break;
      }
      if (state.world.pendingSecretRealm) {
        stopReason = `강호 비경 '${state.world.pendingSecretRealm.title}' 출현으로 진행을 멈췄습니다.`;
        break;
      }
      if (state.world.tournaments?.pending) {
        stopReason = `${state.world.tournaments.pending.title} 개최 공고로 진행을 멈췄습니다.`;
        break;
      }
      if (state.world.activeCrisis) {
        stopReason = `위기 '${state.world.activeCrisis.title}' 대응을 위해 진행을 멈췄습니다.`;
        break;
      }
    }
  }

  ui.lastEconomy = lastReport?.economy || null;
  commitAndRender();

  if (stopReason) {
    showNotice(`${turnsRun}분기 경과 후 자동 정지: ${stopReason}`);
  } else if (lastReport?.economy?.wentDeficit) {
    showNotice(`재정 적자가 발생해 제자 충성도가 하락했습니다. 의뢰를 수행해 은자를 확보하세요.`, true);
  } else if (count >= 4) {
    showNotice(`${calName()} ${state.meta.worldYear}년 ${SEASONS[state.meta.season] || ""}까지 ${turnsRun}분기를 진행했습니다.`);
  }

  const majorEvents = collectedEvents.filter((e) => e.importance >= 3).slice(-6);
  if (majorEvents.length > 0 && getApiKey()) {
    const aiRes = await enrichEventsWithAI(state, majorEvents, { allowRename: true });
    if (aiRes.ok && aiRes.updatedCount > 0) {
      showNotice(`연대기 기록 ${aiRes.updatedCount}건이 갱신되었습니다 (${aiRes.model}).`);
      commitAndRender();
    } else if (!aiRes.skipped && !aiRes.ok) {
      showNotice(`AI 서사 생략: ${aiRes.reason}`, true);
    }
  }
}

// =========================================================
// 최상위 렌더링
// =========================================================
function renderAll() {
  const sect = getPlayerSect();
  if (!sect) return;

  const year = state.meta.worldYear;
  const seasonText = SEASONS[state.meta.season] || "";
  const eraName = state.world?.era?.name || "무림태동기";
  const regionName = state.world?.regions?.[sect.regionId]?.name || "중주";
  const capInfo = getYearRealmCapInfo(year);
  const sup = getActiveSupremeSect();
  const isPlayerSupreme = Boolean(sup && sup.sectId === sect.id);
  const policyName = SECT_POLICIES[sect.policy || "balanced"]?.name || "중용 유지";

  const capText = capInfo.nextUnlockYear
    ? `상한: ${capInfo.capName} (~${capInfo.nextUnlockYear - 1}년)`
    : "상한: 자연경 개방";

  document.getElementById("hdr-sect-name").textContent =
    `${isPlayerSupreme ? "[천하제일문파] " : ""}${sect.name} (${displayOrg(sect.orgType)} · ${displayAlign(sect.alignment)})`;
  document.getElementById("hdr-world-meta").textContent =
    `${dimName()} | ${calName()} ${year}년 ${seasonText}${state.meta.season === 4 ? "(월동비↑)" : ""} | ${eraName} | ${regionName} · ${TIER_NAMES[sect.tier] || "초막"} | 방침: ${policyName} | ${capText}`;

  const living = Object.values(state.characters || {}).filter(
    (c) => c.sectId === sect.id && c.status !== "dead"
  );
  const netText = ui.lastEconomy
    ? ` (${ui.lastEconomy.netSilver >= 0 ? "+" : ""}${fmt(ui.lastEconomy.netSilver)}/분기)`
    : "";

  document.getElementById("resource-strip").innerHTML = `
    <div class="stat-box"><span class="stat-label">은자</span><span class="stat-value">${fmt(sect.resources.silver)}냥<span class="small muted">${esc(netText)}</span></span></div>
    <div class="stat-box"><span class="stat-label">영단 / 약재</span><span class="stat-value">${fmt(sect.resources.pills)}알 / ${fmt(sect.resources.herbs)}개</span></div>
    <div class="stat-box"><span class="stat-label">천지영약 (기연)</span><span class="stat-value" style="color:var(--jade);">${fmt(sect.resources.elixirs)}주</span></div>
    <div class="stat-box"><span class="stat-label">명성 / 역사 점수</span><span class="stat-value">${fmt(sect.resources.reputation)} / ${fmt(sect.historyScore)}</span></div>
    <div class="stat-box"><span class="stat-label">문도 / 비급 / 신물</span><span class="stat-value">${living.length}명 / ${sect.ownedArtIds.length}종 / ${(sect.relicIds || []).length}점</span></div>
  `;

  document.querySelectorAll("#main-tabs .tab-btn").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.tab === ui.activeTab);
  });

  const container = document.getElementById("tab-content");
  if (ui.activeTab === "overview") container.innerHTML = renderOverviewTab(sect);
  else if (ui.activeTab === "disciples") container.innerHTML = renderDisciplesTab(sect);
  else if (ui.activeTab === "jianghu") container.innerHTML = renderJianghuTab(sect);
  else container.innerHTML = renderChronicleTab();
}

// =========================================================
// 공용 배너: 천하제일문파 추대 현황
// =========================================================
function renderSupremeSectBanner() {
  const sup = getActiveSupremeSect();
  if (!sup) return "";

  const isPlayer = sup.sectId === state.meta.playerSectId;
  const statusText =
    sup.expiresYear !== null
      ? `대종사 타계 후 여광 유지 중 (${calName()} ${sup.expiresYear}년까지)`
      : "자연경 대종사 현역 생존 중 (추대 유지)";

  return `
    <section class="panel supreme-panel">
      <div class="panel-head">
        <div>
          <h2 class="panel-title">
            <span class="badge badge-supreme" style="margin-right:6px;">천하제일문파</span>
            ${sectLink(sup.sectId, sup.sectName, "link-btn-accent")}${isPlayer ? " (본 문파)" : ""}
          </h2>
        </div>
        <span class="small muted">추대 ${calName()} ${sup.acclaimedYear}년</span>
      </div>
      <div class="small">
        700년 만의 자연경 대종사 ${charLink(sup.masterId, sup.masterName)}을(를) 배출해 천하의 종주로 추대되었습니다.
        <span class="muted">(${esc(statusText)})</span>
      </div>
    </section>
  `;
}

// =========================================================
// 탭 1: 문파 현황 (후계 · 외교중재 · 비경 · 의뢰 · 방침/연단/신물 · 시설 · 입문생/객경)
// =========================================================
function renderSectTierPanel(sect) {
  const prog = getSectTierProgress(sect);
  const curName = TIER_NAMES[prog.curTier] || "초막";
  const nextName = prog.nextTier !== null ? TIER_NAMES[prog.nextTier] : null;
  const ceilingRank = getSectRealmCeiling(sect);
  const sup = getActiveSupremeSect();
  const isPlayerSupreme = Boolean(sup && sup.sectId === sect.id);

  let statusBadge = `<span class="badge">일반 승급 심사 (매년 봄 판정)</span>`;
  let fastTrackNote = "";

  if (isPlayerSupreme) {
    statusBadge = `<span class="badge badge-supreme">천하제일문파 추대 보호 중</span>`;
  } else if (prog.hasActiveGenius) {
    const namesHtml = prog.activeGeniuses.map((g) => charLink(g.id, fullName(g), "link-btn-accent")).join(", ");
    statusBadge = `<span class="badge badge-genius">쾌속 승급 활성 · 불세출의 천재 보유</span>`;
    fastTrackNote = `<div class="small" style="color:#f6e2b3;margin-top:4px;">문하의 천재(${namesHtml})가 위상을 견인 중입니다. 존속 기한 단축, 연 최대 2단계 도약 특혜가 적용됩니다.</div>`;
  } else if (prog.fastTrack) {
    statusBadge = `<span class="badge badge-accent">쾌속 승급 유지 중 (${calName()} ${prog.fastTrackUntil}년까지)</span>`;
  }

  const ceilingLine = `<div class="small muted" style="margin-top:3px;">현재 위상 기본 지원 경지: <strong>${esc(REALM_NAMES[ceilingRank])}</strong> (초과 경지 돌파 시 9:1 감쇠)</div>`;
  const demotionWarn =
    prog.lowActivityYears > 0 && !isPlayerSupreme
      ? `<div class="small" style="color:var(--danger);margin-top:6px;">위상 하락 경고: 후계 고수 부재 누적 ${prog.lowActivityYears}/12년</div>`
      : "";

  if (!nextName) {
    return `
      <section class="panel tier-panel ${prog.fastTrack || isPlayerSupreme ? "fast-track" : ""}">
        <div class="panel-head">
          <h2 class="panel-title">문파 위상: ${esc(curName)} (최고 위상 도달)</h2>
          ${statusBadge}
        </div>
        <div class="small muted">천하 공적 ${prog.ms.majorFeats || 0}회 | 최근 25년 최고 경지 ${esc(REALM_NAMES[prog.effectivePeakRank])} | 존속 ${prog.longevity}년</div>
        ${ceilingLine}
        ${fastTrackNote}
        ${demotionWarn}
      </section>
    `;
  }

  const metCount = prog.checks.filter((c) => c.met).length;
  const checksHtml = prog.checks
    .map(
      (c) => `
        <div class="req-item ${c.met ? "met" : "unmet"}">
          <div class="req-top">
            <span>${esc(c.label)}</span>
            <span class="${c.met ? "badge badge-jade" : "badge"}">${c.met ? "충족" : "미달"}</span>
          </div>
          <div class="req-val">${esc(c.text)}</div>
        </div>
      `
    )
    .join("");

  const readyNote = prog.allMet
    ? `<div class="small" style="color:var(--jade);margin-top:8px;font-weight:600;">모든 승급 조건 충족 — 다음 해 봄 '${esc(nextName)}'(으)로 위상이 격상됩니다.</div>`
    : "";

  return `
    <section class="panel tier-panel ${prog.fastTrack ? "fast-track" : ""}">
      <div class="panel-head">
        <h2 class="panel-title">문파 위상 승급 심사: ${esc(curName)} → ${esc(nextName)} (${metCount}/${prog.checks.length})</h2>
        ${statusBadge}
      </div>
      ${ceilingLine}
      ${fastTrackNote}
      ${demotionWarn}
      <div class="req-grid">${checksHtml}</div>
      ${readyNote}
    </section>
  `;
}

function renderOverviewTab(sect) {
  const crisis = getCrisisSummary(state);
  const pendingTourney = state.world.tournaments?.pending || null;
  const pendingRealm = state.world.pendingSecretRealm || null;
  const pendingDip = state.world.pendingDiplomacy || null;
  const pendingSucc = state.world.pendingSuccession || null;

  const activeDisciples = Object.values(state.characters || {})
    .filter((c) => c.sectId === sect.id && c.status === "active")
    .sort((a, b) => calculateCombatPower(state, b).total - calculateCombatPower(state, a).total);

  let eventBannerHtml = renderSupremeSectBanner();

  // 1) 후계자 지명 배너 (장문인 타계 또는 은거 시 최우선)
  if (pendingSucc) {
    const candidates = Object.values(state.characters || {})
      .filter((c) => c.sectId === sect.id && c.status !== "dead" && c.status !== "retired")
      .sort(
        (a, b) =>
          Number(b.masterId === pendingSucc.formerLeaderId) - Number(a.masterId === pendingSucc.formerLeaderId) ||
          b.realm.rankIndex - a.realm.rankIndex ||
          b.loyalty - a.loyalty
      );

    const candHtml = candidates
      .map((c) => {
        const isDirect = c.masterId === pendingSucc.formerLeaderId;
        const typeLabel = c.recruitType === "guest" ? "객경" : isDirect ? "직계 수제자" : "정통 제자";
        return `
          <div class="item-card">
            <div class="row">
              <div>
                ${charLink(c.id)}
                <span class="badge ${isDirect ? "badge-purple" : ""}">${typeLabel}</span>
                <span class="badge badge-accent">${esc(REALM_NAMES[c.realm.rankIndex])}</span>
                <span class="small muted">충성 ${c.loyalty} · 야망 ${c.ambition} · ${getCharacterAge(state, c)}세</span>
              </div>
              <button class="btn-primary btn-sm" data-action="resolve-succession" data-char-id="${esc(c.id)}">차기 수장 지명</button>
            </div>
          </div>
        `;
      })
      .join("");

    eventBannerHtml += `
      <section class="panel succession-panel">
        <div class="panel-head">
          <h2 class="panel-title">후계자 지명: ${esc(pendingSucc.formerLeaderName)} (${esc(pendingSucc.reason)})</h2>
          <span class="badge badge-purple">선택 필수</span>
        </div>
        <p class="small muted" style="margin:0 0 8px;">직계 수제자를 세울지, 실력파 원로를 세울지 결정하세요. 밀려난 고경지 야망가는 충성도가 크게 흔들립니다.</p>
        <div class="item-list">${candHtml || `<div class="small muted">지명 가능한 후계자가 없습니다.</div>`}</div>
      </section>
    `;
  }

  // 2) 타 문파 전면전 중재 · 참전 요청 배너
  if (pendingDip) {
    eventBannerHtml += `
      <section class="panel dip-panel">
        <div class="panel-head">
          <h2 class="panel-title">강호 분쟁 서신 도착: ${sectLink(pendingDip.sectAId, pendingDip.sectAName)} vs ${sectLink(pendingDip.sectBId, pendingDip.sectBName)}</h2>
          <span class="badge badge-info">외교 선택</span>
        </div>
        <p class="small" style="margin:0 0 8px;">${esc(pendingDip.summary)}</p>
        <div class="controls-inline">
          <button class="btn-primary btn-sm" data-action="resolve-dip" data-choice="mediate">중재 시도 (성공 시 양측 우호·명성+40)</button>
          <button class="btn-sm" data-action="resolve-dip" data-choice="sideA">${esc(pendingDip.sectAName)} 측 참전</button>
          <button class="btn-sm" data-action="resolve-dip" data-choice="sideB">${esc(pendingDip.sectBName)} 측 참전</button>
          <button class="btn-sm" data-action="resolve-dip" data-choice="ignore">방관</button>
        </div>
      </section>
    `;
  }

  // 3) 강호 비경 쟁탈전 배너 (천지영약 · 실전 비급 기연)
  if (pendingRealm) {
    const fighterOpts = activeDisciples
      .map((c) => `<option value="${esc(c.id)}">${esc(fullName(c))} (${esc(REALM_NAMES[c.realm.rankIndex])} · 무력 ${fmt(calculateCombatPower(state, c).total)})</option>`)
      .join("");
    const lostArt = pendingRealm.rewardLostArtId ? state.martialArts?.[pendingRealm.rewardLostArtId] : null;

    eventBannerHtml += `
      <section class="panel secret-panel">
        <div class="panel-head">
          <h2 class="panel-title">강호 비경 출현: ${esc(pendingRealm.title)}</h2>
          <span class="badge badge-jade">경쟁: ${sectLink(pendingRealm.rivalSectId, pendingRealm.rivalSectName, "link-btn-accent")}</span>
        </div>
        <p class="small" style="margin:0 0 8px;">
          ${esc(pendingRealm.regionName)}에서 희귀한 비경이 열렸습니다. 승리 시 <strong>천지영약 1주</strong>${lostArt ? ` 및 실전 비급 '${esc(lostArt.name)}'` : ""}을(를) 차지합니다.
        </p>
        <div class="controls-inline">
          <select id="srealm-fighter-select">${fighterOpts || `<option value="">파견 가능 제자 없음</option>`}</select>
          <button class="btn-primary btn-sm" data-action="resolve-srealm" data-skip="0" ${activeDisciples.length === 0 ? "disabled" : ""}>대표 고수 파견 (1:1 쟁탈전)</button>
          <button class="btn-sm" data-action="resolve-srealm" data-skip="1">포기</button>
        </div>
      </section>
    `;
  }

  // 4) 천하 위기 배너
  if (crisis) {
    const enemyHtml = crisis.topEnemies
      .map((e) => `${charLink(e.id, e.name)}(${esc(e.realmName)} · 무력 ${fmt(e.power)})`)
      .join(", ");

    eventBannerHtml += `
      <section class="panel alert-panel">
        <div class="panel-head">
          <h2 class="panel-title">천하 위기: ${esc(crisis.title)} - ${esc(crisis.stageName)}</h2>
          <span class="badge badge-danger">위협도 ${fmt(crisis.threat)}% · 잔여 ${crisis.stageTurnsLeft}분기</span>
        </div>
        <p class="small" style="margin:0 0 6px;">${esc(crisis.stageDesc)}</p>
        <div class="progress-track"><div class="progress-fill" style="width:${crisis.threat}%;"></div></div>
        <div class="small muted">
          적대 세력: ${sectLink(crisis.antagonistSectId, crisis.antagonistName)} | 주력: ${enemyHtml || "확인 불가"} | 기여도: ${fmt(crisis.playerContribution)}
        </div>
        <div class="controls-inline">
          <button class="btn-primary btn-sm" data-action="crisis-action" data-type="dispatch" ${crisis.actedThisTurn ? "disabled" : ""}>
            ${crisis.stage === 3 ? "정예 3인 최종 결전 파견" : "대표 고수 선봉 토벌"}
          </button>
          <button class="btn-sm" data-action="crisis-action" data-type="support" ${crisis.actedThisTurn ? "disabled" : ""}>
            군자금 지원 (${crisis.supportSilverCost}냥${crisis.supportPillCost ? ` + 영단 ${crisis.supportPillCost}` : ""})
          </button>
          <button class="btn-sm" data-action="crisis-action" data-type="fortify" ${crisis.actedThisTurn || crisis.fortified ? "disabled" : ""}>
            ${crisis.fortified ? "수성 정비 완료" : `문파 수성 (${crisis.fortifySilverCost}냥)`}
          </button>
        </div>
      </section>
    `;
  }

  // 5) 천하비무대회 공고 배너
  if (pendingTourney) {
    const optionsHtml = activeDisciples
      .map((c) => `<option value="${esc(c.id)}">${esc(fullName(c))} (${esc(REALM_NAMES[c.realm.rankIndex])} · 무력 ${fmt(calculateCombatPower(state, c).total)})</option>`)
      .join("");

    eventBannerHtml += `
      <section class="panel tourney-panel">
        <div class="panel-head">
          <h2 class="panel-title">${esc(pendingTourney.title)} 개최 공고</h2>
          <span class="badge badge-accent">주최: ${sectLink(pendingTourney.hostSectId, pendingTourney.hostSectName, "link-btn-accent")}</span>
        </div>
        <p class="small muted" style="margin:0 0 8px;">우승 시 천하제일인 별호, 천하 공적 +1, 명성 90, 은자 450냥, 영단 2알을 획득합니다.</p>
        <div class="controls-inline">
          <select id="tourney-fighter-select">${optionsHtml || `<option value="">출전 가능 제자 없음</option>`}</select>
          <button class="btn-primary btn-sm" data-action="run-tournament" data-skip="0" ${activeDisciples.length === 0 ? "disabled" : ""}>대표 출전</button>
          <button class="btn-sm" data-action="run-tournament" data-skip="1">불참 관전</button>
        </div>
      </section>
    `;
  }

  // 6) 강호 의뢰 패널 (초막 생계 · 약재 · 기연 영약)
  const readyForComm = activeDisciples.filter((c) => c.actedCommissionTurn !== state.meta.turn);
  const commFighterOpts = readyForComm
    .map((c) => `<option value="${esc(c.id)}">${esc(fullName(c))} (${esc(REALM_NAMES[c.realm.rankIndex])} · 무력 ${fmt(calculateCombatPower(state, c).total)})</option>`)
    .join("");

  const commHtml = (state.world.commissions || [])
    .map((cm) => {
      const riskCls = cm.riskLevel === "위험" || cm.riskLevel === "높음" ? "badge-danger" : cm.riskLevel === "보통" ? "badge-accent" : "badge-jade";
      return `
        <div class="item-card">
          <div class="row">
            <div>
              <strong>${esc(cm.title)}</strong>
              <span class="badge ${riskCls}">위험: ${esc(cm.riskLevel)}</span>
              ${cm.type === "ruin" ? `<span class="badge badge-purple">유적 기연</span>` : ""}
            </div>
            <span class="small muted">권장 무력 ${fmt(cm.targetPower)}</span>
          </div>
          <div class="small muted" style="margin-top:3px;">
            보수: 은자 ${fmt(cm.silverReward)}냥 · 명성 +${cm.repReward}${cm.herbReward ? ` · 약재 +${cm.herbReward}` : ""}
          </div>
          <div class="controls-inline">
            ${
              cm.completed
                ? `<span class="small" style="color:var(--jade);">이번 분기 완료됨</span>`
                : `<select id="comm-char-${esc(cm.id)}">${commFighterOpts || `<option value="">출동 가능 제자 없음</option>`}</select>
                   <button class="btn-sm btn-primary" data-action="dispatch-comm" data-comm-id="${esc(cm.id)}" ${readyForComm.length === 0 ? "disabled" : ""}>파견</button>`
            }
          </div>
        </div>
      `;
    })
    .join("");

  // 7) 문파 방침 · 연단 · 신물 · 종속 현황
  const policyOpts = Object.entries(SECT_POLICIES)
    .map(([k, v]) => `<option value="${esc(k)}" ${(sect.policy || "balanced") === k ? "selected" : ""}>${esc(v.name)}</option>`)
    .join("");
  const curPolicyDesc = SECT_POLICIES[sect.policy || "balanced"]?.desc || "";
  const pillInfo = getPillCraftInfo(state);
  const relicInfo = getRelicCraftInfo(state);
  const ownedRelics = (sect.relicIds || []).map((id) => state.relics?.[id]).filter(Boolean);
  const suzerain = sect.suzerainId ? state.sects?.[sect.suzerainId] : null;

  const governanceHtml = `
    <div class="item-list">
      <div class="item-card">
        <div class="row">
          <strong>문파 운영 방침</strong>
          <select data-action="change-policy">${policyOpts}</select>
        </div>
        <div class="small muted" style="margin-top:4px;">${esc(curPolicyDesc)}</div>
      </div>

      ${
        suzerain
          ? `<div class="item-card">
               <div class="row">
                 <div><strong>종주 문파 의탁 중:</strong> ${sectLink(suzerain.id, suzerain.name, "link-btn-accent")}</div>
                 <button class="btn-sm btn-danger" data-action="declare-independence">독립 선포</button>
               </div>
               <div class="small muted" style="margin-top:3px;">매 분기 수입의 15%를 공납하고 보호를 받고 있습니다.</div>
             </div>`
          : ""
      }

      <div class="item-card">
        <div class="row">
          <strong>단로 연단 제조 (영단)</strong>
          <button class="btn-sm btn-jade" data-action="craft-pills" ${pillInfo.canCraft ? "" : "disabled"}>
            연단 시도 (${fmt(pillInfo.silverCost)}냥 · 약재 ${pillInfo.herbCost})
          </button>
        </div>
        <div class="small muted" style="margin-top:4px;">
          ${pillInfo.canCraft ? `성공 확률 ${fmt(pillInfo.chance * 100)}% (대성공 시 2알) · 천지영약은 기연으로만 획득` : esc(pillInfo.reason)}
        </div>
      </div>

      <div class="item-card">
        <div class="row">
          <strong>문파 신물 (${ownedRelics.length}/2점)</strong>
          <button class="btn-sm" data-action="craft-relic" ${relicInfo.canCraft ? "" : "disabled"}>
            신물 주조 (${fmt(relicInfo.silverCost)}냥)
          </button>
        </div>
        <div class="small muted" style="margin-top:4px;">
          ${
            ownedRelics.length
              ? ownedRelics.map((r) => `<strong>${esc(r.name)}</strong>(${esc(r.category)} · 수장 무력 +${r.powerBonus})`).join(" / ")
              : esc(relicInfo.reason || "현임 수장이 휴대해 전투력과 명성을 높입니다. (전면전 패배 시 약탈 위험)")
          }
        </div>
      </div>
    </div>
  `;

  // 8) 시설 내정
  const facilityHtml = Object.keys(FACILITY_CONFIG)
    .map((key) => {
      const info = getFacilityUpgradeInfo(state, key);
      const isMax = info.currentLevel >= info.maxLevel;
      return `
        <div class="item-card">
          <div class="row">
            <strong>${esc(info.name)} <span class="badge badge-accent">Lv.${info.currentLevel}</span></strong>
            ${
              isMax
                ? `<span class="small muted">최고 단계</span>`
                : `<button class="btn-sm" data-action="upgrade-facility" data-key="${esc(key)}" ${info.canUpgrade ? "" : "disabled"}>
                     증축 (${fmt(info.silverCost)}냥 · 명성 ${fmt(info.reqReputation)})
                   </button>`
            }
          </div>
          <div class="small muted" style="margin-top:4px;">${esc(info.desc)}</div>
          ${!isMax && !info.canUpgrade && info.reason ? `<div class="small" style="color:#d8a46f;margin-top:3px;">${esc(info.reason)}</div>` : ""}
        </div>
      `;
    })
    .join("");

  // 9) 어린 입문생 모집 + 재야 객경 초빙
  const canRecruitApprentice = (sect.lastApprenticeYear || 0) < state.meta.worldYear;
  const candidates = getRecruitCandidates(state).slice(0, 7);
  const recruitHtml = candidates.length
    ? candidates
        .map((c) => {
          const genius = isCenturyGenius(c);
          const recOffer = (genius ? 240 : 80) + c.realm.rankIndex * 70;
          const preview = calculateRecruitChance(state, c.id, { silverOffer: recOffer });
          const artLinks = Object.keys(c.learnedArts || {})
            .filter((id) => Boolean(state.martialArts?.[id]))
            .map((id) => artLink(id, null, "link-btn-sub"))
            .join(", ");

          return `
            <div class="item-card ${genius ? "genius-card" : ""}">
              <div class="row">
                <div>
                  ${charLink(c.id)}
                  ${getTalentBadgeHtml(c)}
                  <span class="badge">${esc(REALM_NAMES[c.realm.rankIndex])}</span>
                  <span class="small muted">${getCharacterAge(state, c)}세 · 객경(유지비↑)</span>
                </div>
                <button class="btn-sm ${genius ? "btn-primary" : ""}" data-action="recruit-wanderer" data-char-id="${esc(c.id)}" data-offer="${recOffer}">
                  초빙 (${fmt(recOffer)}냥 · ${fmt(preview.chance * 100)}%)
                </button>
              </div>
              <div class="small muted" style="margin-top:4px;">
                근골 ${c.stats.physique} · 오성 ${c.stats.insight} · 심성 ${c.stats.mind} · 야망 ${c.ambition}${artLinks ? ` | 비급: ${artLinks}` : ""}
              </div>
            </div>
          `;
        })
        .join("")
    : `<div class="small muted">현재 재야에 머무는 무소속 무인이 없습니다.</div>`;

  return `
    ${eventBannerHtml}
    ${renderSectTierPanel(sect)}
    <div class="grid-2">
      <section class="panel">
        <div class="panel-head">
          <h2 class="panel-title">분기별 강호 의뢰</h2>
          <span class="small muted">초막 생계 · 약재 · 기연 영약</span>
        </div>
        <div class="item-list">${commHtml || `<div class="small muted">이번 분기 의뢰가 없습니다.</div>`}</div>
      </section>

      <section class="panel">
        <div class="panel-head">
          <h2 class="panel-title">문파 방침 · 연단 · 신물</h2>
          <span class="small muted">세대 ${sect.lineage.generationCount}대 · 개창 ${sect.foundedYear}년</span>
        </div>
        ${governanceHtml}
      </section>
    </div>

    <div class="grid-2">
      <section class="panel">
        <div class="panel-head">
          <h2 class="panel-title">문파 시설 내정</h2>
          <span class="small muted">약방 Lv.3+ & 대문파 시 연단 해금</span>
        </div>
        <div class="item-list">${facilityHtml}</div>
      </section>

      <section class="panel">
        <div class="panel-head">
          <h2 class="panel-title">인재 수급 (입문생 · 객경)</h2>
          <button class="btn-sm btn-primary" data-action="recruit-apprentice" ${canRecruitApprentice ? "" : "disabled"}>
            ${canRecruitApprentice ? "어린 입문생 모집 (40냥 · 연1회)" : "올해 입문생 모집 완료"}
          </button>
        </div>
        <div class="item-list">${recruitHtml}</div>
      </section>
    </div>
  `;
}

// =========================================================
// 탭 2: 제자 · 무공 (사제 계보 · 충성도 · 유람/폐관/은거 · 영단/영약 돌파 · 창안/개량)
// =========================================================
function renderDisciplesTab(sect) {
  const members = Object.values(state.characters || {})
    .filter((c) => c.sectId === sect.id && c.status !== "dead")
    .sort(
      (a, b) =>
        Number(b.id === sect.leaderId) - Number(a.id === sect.leaderId) ||
        Number(isCenturyGenius(b)) - Number(isCenturyGenius(a)) ||
        b.realm.rankIndex - a.realm.rankIndex ||
        b.stats.insight - a.stats.insight
    );

  const sectLegacies = Object.values(state.legacies || {}).filter((l) => l.sectId === sect.id);
  const ownedArts = sect.ownedArtIds.map((id) => state.martialArts[id]).filter(Boolean);
  const capInfo = getYearRealmCapInfo(state.meta.worldYear);
  const sectCeiling = getSectRealmCeiling(sect);
  const naturalGate = getNaturalRealmGateStatus(state);

  const memberCards = members
    .map((c) => {
      const genius = isCenturyGenius(c);
      const eff = getEffectiveStats(state, c);
      const pow = calculateCombatPower(state, c);
      const focus = ui.discipleFocus[c.id] || "balanced";
      const pillsUsed = ui.breakthroughPills[c.id] ?? 0;
      const useElixir = Boolean(ui.breakthroughUseElixir[c.id]);
      const bt = calculateBreakthroughChance(state, c, { pillsUsed, useElixir });
      const masterBonus = getMasterMentorshipBonus(state, c);

      const learnedHtml = Object.entries(c.learnedArts || {})
        .filter(([id]) => Boolean(state.martialArts[id]))
        .map(([id, info]) => {
          const a = state.martialArts[id];
          const frag = a.integrity === "fragmented" ? "[잔결]" : "";
          return `${artLink(id, null, "link-btn-sub")}${frag}(${info.mastery}%)`;
        })
        .join(", ");

      const unlearnedArts = ownedArts.filter((a) => !c.learnedArts?.[a.id]);
      const masterCandidates = members.filter((m) => m.id !== c.id && m.masterId !== c.id);
      const loyalty = c.loyalty ?? 75;
      const loyaltyCls = loyalty < 35 ? "badge-danger" : loyalty < 55 ? "badge-accent" : "";
      const typeLabel = c.recruitType === "guest" ? "객경" : c.recruitType === "founder" ? "조사" : c.recruitType === "bloodline" ? "혈통" : "정통";

      let breakthroughUi = "";
      let breakthroughWarnHtml = "";

      if (bt.canAttempt) {
        const tierMult = bt.breakdown?.tierMult ?? 1;
        const scarcityMult = bt.breakdown?.scarcityMult ?? 1;

        breakthroughUi = `
          <select data-action="change-bt-pill" data-char-id="${esc(c.id)}">
            <option value="0" ${pillsUsed === 0 ? "selected" : ""}>영단 0알</option>
            <option value="1" ${pillsUsed === 1 ? "selected" : ""}>영단 1알</option>
            <option value="2" ${pillsUsed === 2 ? "selected" : ""}>영단 2알</option>
            <option value="3" ${pillsUsed === 3 ? "selected" : ""}>영단 3알</option>
          </select>
          ${
            (sect.resources.elixirs || 0) > 0
              ? `<label class="small" style="display:inline-flex;align-items:center;gap:4px;">
                   <input type="checkbox" data-action="toggle-bt-elixir" data-char-id="${esc(c.id)}" ${useElixir ? "checked" : ""} style="width:auto;" />
                   천지영약 투입 (+16%)
                 </label>`
              : ""
          }
          <button class="btn-primary btn-sm" data-action="attempt-breakthrough" data-char-id="${esc(c.id)}">
            ${esc(bt.targetRankName)} 돌파 (${fmtPct(bt.chance)} / 내상 ${fmt(bt.qiDeviationRisk * 100)}%)
          </button>
          ${tierMult < 1 ? `<span class="badge badge-danger">9:1 감쇠 (×${fmt(tierMult, 2)})</span>` : ""}
        `;

        const warnParts = [];
        if (bt.tierWarning) warnParts.push(bt.tierWarning);
        if (scarcityMult < 1) warnParts.push(`천하 고수 포화 감쇠(×${fmt(scarcityMult, 2)})`);
        if ((c.realm?.seclusionBonus || 0) > 0) warnParts.push(`폐관수련 깨달음 (+${Math.round(c.realm.seclusionBonus * 100)}%) 대기 중`);
        if (warnParts.length > 0) {
          breakthroughWarnHtml = `<div class="warn-note">${esc(warnParts.join(" | "))}</div>`;
        }
      } else if ((c.realm?.exp ?? 0) >= 100 && (c.realm?.rankIndex ?? 0) < REALM_NAMES.length - 1 && bt.reason) {
        breakthroughUi = `<span class="lock-note">돌파 조건: ${esc(bt.reason)}</span>`;
      } else if ((c.realm?.bottleneckTurns || 0) > 0) {
        breakthroughUi = `<span class="lock-note">병목 정체 ${c.realm.bottleneckTurns}분기 남음</span>`;
      }

      const canAct = c.status === "active";
      const isBusy = c.status === "roaming" || c.status === "secluded";

      return `
        <div class="item-card ${genius ? "genius-card" : ""}">
          <div class="row">
            <div>
              ${charLink(c.id)}
              ${getTalentBadgeHtml(c)}
              ${c.title ? `<span class="badge badge-accent">${esc(c.title)}</span>` : ""}
              <span class="badge">${esc(c.role)} · ${typeLabel}</span>
              <span class="badge">${esc(REALM_NAMES[c.realm.rankIndex])} (${fmt(c.realm.exp, 1)}%)</span>
              ${getStatusBadgeHtml(c)}
              ${c.id !== sect.leaderId ? `<span class="badge ${loyaltyCls}">충성 ${loyalty}</span>` : ""}
              ${(c.agingDecay || 0) > 0 ? `<span class="badge badge-danger">노쇠 -${c.agingDecay}</span>` : ""}
            </div>
            <span class="small">무력 <strong>${fmt(pow.total, 1)}</strong> · ${getCharacterAge(state, c)}세</span>
          </div>

          <div class="small muted" style="margin-top:4px;">
            HP ${c.stats.hp}/${c.stats.maxHp} | 근골 ${eff.physique} · 오성 ${eff.insight} · 심성 ${eff.mind}${masterBonus > 0 ? ` | 사부 지도 +${Math.round(masterBonus * 100)}%` : ""} | 주력: ${learnedHtml || "없음"}
          </div>

          <div class="controls-inline">
            ${
              canAct
                ? `<select data-action="change-focus" data-char-id="${esc(c.id)}">
                     <option value="balanced" ${focus === "balanced" ? "selected" : ""}>균형 수련</option>
                     <option value="realm" ${focus === "realm" ? "selected" : ""}>경지 집중</option>
                     <option value="art" ${focus === "art" ? "selected" : ""}>초식 집중</option>
                   </select>`
                : ""
            }

            ${
              c.status !== "retired" && masterCandidates.length > 0
                ? `<select data-action="assign-master" data-char-id="${esc(c.id)}">
                     <option value="">직속 사부 없음</option>
                     ${masterCandidates
                       .map((m) => `<option value="${esc(m.id)}" ${c.masterId === m.id ? "selected" : ""}>사부: ${esc(fullName(m))} (${esc(REALM_NAMES[m.realm.rankIndex])}${m.status === "retired" ? "·태상" : ""})</option>`)
                       .join("")}
                   </select>`
                : ""
            }

            ${
              sectLegacies.length > 0 && c.status !== "retired"
                ? `<select data-action="assign-legacy" data-char-id="${esc(c.id)}">
                     <option value="">유산 사부 없음</option>
                     ${sectLegacies
                       .map((l) => {
                         const src = state.characters[l.sourceCharId];
                         const label = `유산: ${src ? fullName(src) : "선대"} (${l.bonus.specialtyCategory})`;
                         return `<option value="${esc(l.id)}" ${c.mentorLegacyId === l.id ? "selected" : ""}>${esc(label)}</option>`;
                       })
                       .join("")}
                   </select>`
                : ""
            }

            ${
              c.id !== sect.leaderId && c.status !== "retired" && loyalty < 90
                ? `<button class="btn-sm" data-action="reward-disciple" data-char-id="${esc(c.id)}">포상 (50냥 · 충성↑)</button>`
                : ""
            }

            ${
              (c.stats.hp < c.stats.maxHp || c.status === "injured") && c.status !== "retired"
                ? `<button class="btn-sm" data-action="treat-disciple" data-char-id="${esc(c.id)}" data-pill="0">치료</button>
                   <button class="btn-sm" data-action="treat-disciple" data-char-id="${esc(c.id)}" data-pill="1" ${(sect.resources.pills || 0) < 1 ? "disabled" : ""}>영단 치료</button>`
                : ""
            }

            ${
              (sect.resources.elixirs || 0) > 0 && c.status !== "retired"
                ? `<button class="btn-sm btn-jade" data-action="consume-elixir" data-char-id="${esc(c.id)}">천지영약 복용</button>`
                : ""
            }

            ${
              canAct
                ? `<button class="btn-sm" data-action="start-roaming" data-char-id="${esc(c.id)}">강호 유람 (1년 · 35냥)</button>
                   <button class="btn-sm" data-action="start-seclusion" data-char-id="${esc(c.id)}">폐관수련 (1년)</button>`
                : isBusy
                  ? `<button class="btn-sm" data-action="cancel-activity" data-char-id="${esc(c.id)}">조기 복귀</button>`
                  : ""
            }

            ${
              c.status !== "retired" && (getCharacterAge(state, c) >= 48 || (c.agingDecay || 0) > 0)
                ? `<button class="btn-sm" data-action="retire-char" data-char-id="${esc(c.id)}">태상장로 은거</button>`
                : ""
            }

            ${breakthroughUi}

            ${
              unlearnedArts.length > 0 && canAct
                ? `<select id="teach-select-${esc(c.id)}">
                     ${unlearnedArts.map((a) => `<option value="${esc(a.id)}">${esc(a.name)} (${esc(REALM_NAMES[a.rankIndex])})</option>`).join("")}
                   </select>
                   <button class="btn-sm" data-action="teach-art" data-char-id="${esc(c.id)}">비급 전수</button>`
                : ""
            }
          </div>
          ${breakthroughWarnHtml}
        </div>
      `;
    })
    .join("");

  const artCards = ownedArts
    .map((a) => {
      const parentId = a.evolution?.parentArtId;
      const moves = (a.lore?.moves || []).join(" · ");
      const counters = (a.combat?.counterTags || []).join(", ");
      const weaks = (a.combat?.weakTags || []).join(", ");
      const integrityBadge =
        a.integrity === "fragmented"
          ? `<span class="badge badge-danger">잔결 (숙련 상한 75%)</span>`
          : a.integrity === "lost"
            ? `<span class="badge">실전</span>`
            : `<span class="badge badge-jade">완본</span>`;

      return `
        <div class="item-card">
          <div class="row">
            <div>
              ${artLink(a.id)}
              ${integrityBadge}
              <span class="badge badge-accent">${esc(REALM_NAMES[a.rankIndex])}</span>
              <span class="badge">${esc(a.category)} · ${a.evolution?.generation || 1}세대</span>
            </div>
            <span class="small muted">위력 계수 x${fmt(a.combat?.powerCoef, 2)}</span>
          </div>
          <div class="small" style="margin-top:4px;">${esc(a.lore?.summary || "")}</div>
          <div class="small muted" style="margin-top:3px;">
            초식: ${esc(moves || "미상")}
            ${parentId && state.martialArts[parentId] ? ` | 원류: ${artLink(parentId, null, "link-btn-sub")}` : ""}
            ${counters ? ` | 유리: ${esc(counters)}` : ""}
            ${weaks ? ` | 불리: ${esc(weaks)}` : ""}
          </div>
        </div>
      `;
    })
    .join("");

  const activeMembers = members.filter((m) => m.status === "active");
  const artOpts = ownedArts.map((a) => `<option value="${esc(a.id)}">${esc(a.name)} (${a.evolution?.generation || 1}세대)</option>`).join("");
  const creatorOpts = activeMembers
    .map((m) => `<option value="${esc(m.id)}">${esc(fullName(m))} (${esc(REALM_NAMES[m.realm.rankIndex])} · 오성 ${m.stats.insight})</option>`)
    .join("");
  const catOpts = MARTIAL_ART_CATEGORIES.map((c) => `<option value="${esc(c)}">${esc(c)}</option>`).join("");

  const realmPolicySummary =
    `연도 상한: ${capInfo.capName}${capInfo.nextUnlockYear ? ` (${capInfo.nextUnlockYear}년 ${capInfo.nextRealmName} 해금)` : ""} | ` +
    `위상 지원: ${REALM_NAMES[sectCeiling]} (초과 시 9:1)` +
    (state.meta.worldYear >= 501 ? ` | 자연경 관문: ${naturalGate.open ? "개방 중" : "봉인 중"}` : "");

  return `
    <section class="panel">
      <div class="panel-head">
        <div>
          <h2 class="panel-title">본 문파 문도 및 사제 계보 (${members.length}명)</h2>
          <div class="small muted" style="margin-top:2px;">${esc(realmPolicySummary)}</div>
        </div>
        <span class="small muted">선대 유산: ${sectLegacies.length}건 · 천지영약: ${fmt(sect.resources.elixirs)}주</span>
      </div>
      <div class="item-list">${memberCards || `<div class="small muted">생존 문도가 없습니다.</div>`}</div>
    </section>

    <section class="panel">
      <div class="panel-head">
        <h2 class="panel-title">장경각 소장 비급 (${ownedArts.length}종)</h2>
        <span class="small muted">비급명 클릭 시 초식 궤적·운기·AI 상세 해설 확인</span>
      </div>
      <div class="item-list">${artCards}</div>
    </section>

    <div class="grid-2">
      <section class="panel">
        <div class="panel-head">
          <h2 class="panel-title">신규 무공 창안 (1세대 원전)</h2>
          <span class="small muted">일류+ · 창안 시 경쟁 문파 연쇄 창안</span>
        </div>
        <form id="create-art-form" class="form-grid">
          <div class="field">
            <label for="cr-creator">창안 주체 (일류 이상 제자)</label>
            <select id="cr-creator">${creatorOpts || `<option value="">활동 중인 제자 없음</option>`}</select>
          </div>
          <div class="field">
            <label for="cr-category">무공 계열</label>
            <select id="cr-category">${catOpts}</select>
          </div>
          <div class="field">
            <label for="cr-keywords">컨셉 키워드 (쉼표 구분, 최대 4개)</label>
            <input id="cr-keywords" type="text" placeholder="예: 적월, 은신, 파공, 극한" />
          </div>
          <div class="field">
            <label for="cr-name">직접 작명 (비워두면 AI 또는 자동 작명)</label>
            <input id="cr-name" type="text" placeholder="선택 입력" />
          </div>
          <button type="submit" class="btn-primary" ${activeMembers.length === 0 ? "disabled" : ""}>신규 무공 창안 시도</button>
        </form>
      </section>

      <section class="panel">
        <div class="panel-head">
          <h2 class="panel-title">기존 무공 개량 · 진화</h2>
          <span class="small muted">장경각 Lv.${sect.facilities.library} · 원본 숙련 70+ 필요</span>
        </div>
        <form id="evolve-art-form" class="form-grid">
          <div class="field">
            <label for="ev-art">원본 비급</label>
            <select id="ev-art">${artOpts}</select>
          </div>
          <div class="field">
            <label for="ev-creator">개량 주체 (제자)</label>
            <select id="ev-creator">${creatorOpts || `<option value="">활동 중인 제자 없음</option>`}</select>
          </div>
          <div class="field">
            <label for="ev-keywords">반영 키워드 (쉼표 구분, 최대 4개)</label>
            <input id="ev-keywords" type="text" placeholder="예: 쾌검, 연환, 낙화, 파쇄" />
          </div>
          <div class="field">
            <label for="ev-name">직접 작명 (비워두면 AI 또는 자동 작명)</label>
            <input id="ev-name" type="text" placeholder="선택 입력" />
          </div>
          <button type="submit" class="btn-primary" ${activeMembers.length === 0 ? "disabled" : ""}>무공 개량 시도</button>
        </form>
      </section>
    </div>
  `;
}

// =========================================================
// 탭 3: 강호 · 인물록 (SVG 여지도 외교선·유적 + 천하방 + 세력 외교)
// =========================================================
function renderParchmentMapHtml(activeSects, sup) {
  const regions = state.world.regions || {};
  const sectsByRegion = {};
  for (const s of activeSects) {
    if (!sectsByRegion[s.regionId]) sectsByRegion[s.regionId] = [];
    sectsByRegion[s.regionId].push(s);
  }

  const offsets = [
    [0, 3],
    [-9, 7],
    [9, 7],
    [-9, -3],
    [9, -3],
    [0, 11]
  ];

  // 문파별 화면 좌표 선계산 (SVG 외교선 정확 정렬용)
  const sectPosMap = {};
  const sectMarkersHtml = Object.entries(sectsByRegion)
    .flatMap(([regionId, list]) => {
      const reg = regions[regionId];
      if (!reg) return [];
      return list.slice(0, 6).map((s, idx) => {
        const [dx, dy] = offsets[idx % offsets.length];
        const left = Math.max(8, Math.min(92, reg.x + dx));
        const top = Math.max(12, Math.min(90, reg.y + dy));
        sectPosMap[s.id] = { x: left * 10, y: top * 5.6 };

        const isSup = Boolean(sup && sup.sectId === s.id);
        const cls = isSup
          ? "supreme"
          : s.isPlayer
            ? "player"
            : s.alignment === "마교" || s.orgType === "교단"
              ? "demonic"
              : "";
        return `<button type="button" class="map-sect-marker ${cls}" data-action="open-sect-detail" data-sect-id="${esc(s.id)}" style="left:${left}%;top:${top}%;" title="${esc(s.name)} (${esc(reg.name)} · ${esc(TIER_NAMES[s.tier] || "초막")})">${esc(s.name)}</button>`;
      });
    })
    .join("");

  // SVG 외교선 (혈맹: 청록 실선, 산하 의탁: 금색 점선, 혈원·숙적: 적색 점선)
  let dipLinesSvg = "";
  if (ui.showMapDiplomacy) {
    const drawnPairs = new Set();
    for (const s of activeSects) {
      const p1 = sectPosMap[s.id];
      if (!p1) continue;

      if (s.suzerainId && sectPosMap[s.suzerainId]) {
        const key = [s.id, s.suzerainId].sort().join("::vas");
        if (!drawnPairs.has(key)) {
          drawnPairs.add(key);
          const p2 = sectPosMap[s.suzerainId];
          dipLinesSvg += `<line x1="${p1.x}" y1="${p1.y}" x2="${p2.x}" y2="${p2.y}" stroke="rgba(197,159,89,0.68)" stroke-width="1.8" stroke-dasharray="5 4" />`;
        }
      }

      for (const [otherId, score] of Object.entries(s.relations || {})) {
        if (!sectPosMap[otherId]) continue;
        const pairKey = [s.id, otherId].sort().join("::rel");
        if (drawnPairs.has(pairKey)) continue;

        const isAllied = s.pacts?.[otherId] === "alliance" || score >= 70;
        const isBloodFeud = score <= -70;
        if (!isAllied && !isBloodFeud) continue;

        drawnPairs.add(pairKey);
        const p2 = sectPosMap[otherId];
        if (isAllied) {
          dipLinesSvg += `<line x1="${p1.x}" y1="${p1.y}" x2="${p2.x}" y2="${p2.y}" stroke="rgba(78,168,138,0.72)" stroke-width="2" />`;
        } else {
          dipLinesSvg += `<line x1="${p1.x}" y1="${p1.y}" x2="${p2.x}" y2="${p2.y}" stroke="rgba(217,93,93,0.72)" stroke-width="1.8" stroke-dasharray="4 4" />`;
        }
      }
    }
  }

  const regionLabelsHtml = Object.entries(regions)
    .map(([, reg]) => `<div class="map-region-label" style="left:${reg.x}%;top:${Math.max(8, reg.y - 6)}%;">${esc(reg.name)}</div>`)
    .join("");

  const ruinsHtml = Object.values(state.world.ruins || {})
    .filter((r) => !r.explored && regions[r.regionId])
    .slice(0, 8)
    .map((r, i) => {
      const reg = regions[r.regionId];
      const left = Math.max(8, Math.min(92, reg.x + (i % 2 === 0 ? -7 : 7)));
      const top = Math.max(12, Math.min(92, reg.y + 11));
      return `<div class="map-ruin-marker" style="left:${left}%;top:${top}%;" title="미탐사 유적: ${esc(r.name)}">[유적] ${esc(r.name.slice(0, 8))}</div>`;
    })
    .join("");

  return `
    <div class="map-canvas">
      <svg class="map-svg" viewBox="0 0 1000 560" preserveAspectRatio="none" aria-hidden="true">
        <defs>
          <radialGradient id="landGrad" cx="50%" cy="48%" r="55%">
            <stop offset="0%" stop-color="#2c2921" stop-opacity="0.95" />
            <stop offset="75%" stop-color="#1e2124" stop-opacity="0.9" />
            <stop offset="100%" stop-color="#14181d" stop-opacity="0.98" />
          </radialGradient>
        </defs>
        <path d="M90,175 Q175,85 335,102 Q480,68 645,95 Q815,112 910,205 Q940,320 865,425 Q745,510 560,492 Q365,515 215,435 Q85,365 90,175 Z"
              fill="url(#landGrad)" stroke="#4a4334" stroke-width="2" />
        <path d="M150,200 Q285,135 450,155 Q650,130 820,235 Q850,350 755,425 Q545,465 310,410 Q155,355 150,200 Z"
              fill="none" stroke="rgba(197,159,89,0.14)" stroke-width="1.2" stroke-dasharray="6 5" />
        <path d="M155,215 Q325,245 485,220 T845,255" fill="none" stroke="rgba(93,155,217,0.34)" stroke-width="4" stroke-linecap="round" />
        <path d="M210,365 Q410,325 585,372 T835,345" fill="none" stroke="rgba(93,155,217,0.28)" stroke-width="3.2" stroke-linecap="round" />
        <g fill="none" stroke="rgba(197,159,89,0.26)" stroke-width="1.6" stroke-linejoin="round">
          <polyline points="230,180 250,155 270,180 290,158 310,182" />
          <polyline points="560,152 580,128 602,154 624,132 646,156" />
          <polyline points="355,310 375,284 398,312 420,288 442,314" />
          <polyline points="670,395 692,370 714,398 736,374 758,400" />
        </g>
        <g transform="translate(928,62)" stroke="rgba(197,159,89,0.45)" stroke-width="1.2" fill="none">
          <circle cx="0" cy="0" r="22" />
          <line x1="0" y1="-26" x2="0" y2="26" />
          <line x1="-26" y1="0" x2="26" y2="0" />
          <polygon points="0,-22 -4,-8 4,-8" fill="rgba(197,159,89,0.65)" />
        </g>
        ${dipLinesSvg}
      </svg>
      ${regionLabelsHtml}
      ${ruinsHtml}
      ${sectMarkersHtml}
    </div>
    <div class="map-legend">
      <span><i class="legend-dot" style="background:#c59f59;"></i>본 문파 / 천하제일문파</span>
      <span><i class="legend-dot" style="background:#5d9bd9;"></i>일반 세력</span>
      <span><i class="legend-dot" style="background:#d95d5d;"></i>이단·교단</span>
      <span style="color:#4ea88a;"><i class="legend-line"></i>혈맹</span>
      <span style="color:#c59f59;"><i class="legend-line" style="border-top-style:dashed;"></i>산하 의탁</span>
      <span style="color:#d95d5d;"><i class="legend-line" style="border-top-style:dashed;"></i>혈원·숙적</span>
    </div>
  `;
}

function buildCompendiumRowsHtml(compendium) {
  if (!compendium.length) {
    return `<tr><td colspan="7" class="muted">조건에 맞는 인물이 없습니다.</td></tr>`;
  }
  return compendium
    .slice(0, 60)
    .map((item) => {
      const statusText =
        !item.isAlive ? `사망(${item.deathYear}년)` :
        item.status === "injured" ? "부상" :
        item.status === "retired" ? "은거" :
        item.status === "roaming" ? "유람" :
        item.status === "secluded" ? "폐관" : "생존";
      const talentBadge = getTalentBadgeHtml(item.raw);
      const tags = [
        item.rankIndex === 7 ? `<span class="badge badge-supreme">자연경</span>` : "",
        talentBadge,
        item.isFounder ? `<span class="badge badge-accent">개파조사</span>` : "",
        item.isLeader ? `<span class="badge badge-jade">수장</span>` : ""
      ]
        .filter(Boolean)
        .join("");

      const primaryArt = getPrimaryArtObj(item.raw);

      return `
        <tr>
          <td>
            <div class="cell-inline">
              ${charLink(item.id, item.fullName)}
              ${item.title ? `<span class="small muted">[${esc(item.title)}]</span>` : ""}
              ${tags}
            </div>
          </td>
          <td>${item.sectId ? sectLink(item.sectId, item.sectName, "link-btn-sub") : esc(item.sectName)}</td>
          <td>${esc(item.role)}</td>
          <td>${esc(item.realmName)}</td>
          <td>${item.age}세</td>
          <td>${primaryArt ? artLink(primaryArt.id, primaryArt.name, "link-btn-sub") : "없음"}</td>
          <td>${esc(statusText)}</td>
        </tr>
      `;
    })
    .join("");
}

function renderJianghuTab(playerSect) {
  const sup = getActiveSupremeSect();
  const capInfo = getYearRealmCapInfo(state.meta.worldYear);

  const activeSects = Object.values(state.sects || {})
    .filter((s) => s.status === "active")
    .sort((a, b) => {
      const aSup = Number(Boolean(sup && sup.sectId === a.id));
      const bSup = Number(Boolean(sup && sup.sectId === b.id));
      return bSup - aSup || b.tier - a.tier || b.historyScore - a.historyScore;
    });

  let ordersCards = "";
  if (sup) {
    ordersCards += `
      <div class="item-card genius-card">
        <div class="row">
          <div><span class="badge badge-supreme">천하제일문파</span> ${sectLink(sup.sectId, sup.sectName, "link-btn-accent")}</div>
          <span class="small muted">추대 ${sup.acclaimedYear}년</span>
        </div>
        <div class="small" style="margin-top:4px;">
          자연경 대종사 ${charLink(sup.masterId, sup.masterName)} 배출${sup.expiresYear ? ` (여광 ${sup.expiresYear}년까지)` : " (현역 생존)"}
        </div>
      </div>
    `;
  }

  ordersCards += (state.world.namedOrders || [])
    .map((o) => {
      const namesHtml = o.memberSectIds.map((id) => sectLink(id, null, "link-btn-sub")).join(", ");
      return `
        <div class="item-card">
          <div class="row">
            <strong>${esc(o.title)}</strong>
            <span class="small muted">성립 ${calName()} ${o.establishedYear}년 (갱신 ${o.lastUpdatedYear}년)</span>
          </div>
          <div class="small" style="margin-top:4px;">${namesHtml}</div>
        </div>
      `;
    })
    .join("");

  const ord = state.world?.orderTemplates;
  const orderHint = ord ? `${ord.clanTier2} · ${ord.sectTier2} 등` : "명문 집단 호칭";
  const ordersHtml =
    ordersCards || `<div class="small muted">아직 천하의 공론으로 성립된 질서(${esc(orderHint)})가 없습니다.</div>`;

  // 최신 20년 주기 천하방(서열 기록)
  const latestRank = (state.world.rankings || []).at(-1) || null;
  const rankingHtml = latestRank
    ? `
      <div class="item-list">
        <div class="item-card">
          <div class="small muted">${esc(calName())} ${latestRank.year}년 반포 · 당대 최강 고수 5인</div>
          <div class="small" style="margin-top:4px;">
            ${latestRank.topWarriors
              .map((w, i) => `${i + 1}위 ${charLink(w.charId, w.name)}(${esc(w.sectName)} · ${esc(w.realmName)})`)
              .join(" / ")}
          </div>
        </div>
        <div class="item-card">
          <div class="small muted">천하 제일 절학 3종</div>
          <div class="small" style="margin-top:4px;">
            ${latestRank.topArts
              .map((a, i) => `${i + 1}위 ${artLink(a.artId, a.name)}(${esc(a.realmName)} · x${fmt(a.powerCoef, 2)})`)
              .join(" / ")}
          </div>
        </div>
      </div>
    `
    : `<div class="small muted">강호력 20년부터 20년마다 천하방 서열이 반포됩니다.</div>`;

  const sectRows = activeSects
    .map((s) => {
      const regName = state.world.regions[s.regionId]?.name || "-";
      const leader = s.leaderId ? state.characters[s.leaderId] : null;
      const activeList = Object.values(state.characters || {}).filter((c) => c.sectId === s.id && c.status === "active");
      const hasGenius = activeList.some((c) => isCenturyGenius(c));
      const fastTrack = hasGenius || state.meta.worldYear <= (s.milestones?.geniusFastTrackUntil || 0);
      const isSup = Boolean(sup && sup.sectId === s.id);

      const relVal = playerSect.relations?.[s.id] || 0;
      const relTier = getRelationTier(relVal);
      const relTag = s.isPlayer
        ? "-"
        : `<div class="cell-inline">
             <span>${relVal > 0 ? `+${relVal}` : relVal}</span>
             <span class="badge ${relTier.badge}">${esc(relTier.label)}</span>
             ${playerSect.suzerainId === s.id ? `<span class="badge badge-accent">종주</span>` : ""}
             ${s.suzerainId === playerSect.id ? `<span class="badge badge-jade">산하</span>` : ""}
           </div>`;

      const tierExtra = [
        isSup ? `<span class="badge badge-supreme">천하제일문파</span>` : "",
        hasGenius ? `<span class="badge badge-genius">천재</span>` : fastTrack ? `<span class="badge badge-accent">쾌속</span>` : ""
      ]
        .filter(Boolean)
        .join("");

      return `
        <tr>
          <td>
            <div class="cell-inline">
              ${sectLink(s.id)}
              ${s.isPlayer ? `<span class="badge badge-accent">본문</span>` : ""}
              ${(s.relicIds?.length || 0) > 0 ? `<span class="badge badge-purple">신물</span>` : ""}
            </div>
          </td>
          <td>${esc(displayOrg(s.orgType))} · ${esc(displayAlign(s.alignment))}</td>
          <td>${esc(regName)}</td>
          <td>
            <div class="cell-inline">
              <span>${esc(TIER_NAMES[s.tier] || "초막")}</span>
              ${tierExtra}
            </div>
          </td>
          <td>
            <div class="cell-inline">
              ${leader ? `${charLink(leader.id)} <span class="small muted">(${esc(REALM_NAMES[leader.realm.rankIndex])})</span>` : "공석"}
            </div>
          </td>
          <td>${activeList.length}명</td>
          <td>${fmt(s.historyScore)}</td>
          <td>${relTag}</td>
          <td>
            ${
              s.isPlayer
                ? `<span class="small muted">-</span>`
                : `<div class="cell-inline">
                     <button class="btn-sm" data-action="sect-match" data-sect-id="${esc(s.id)}">비무</button>
                     <button class="btn-sm" data-action="open-sect-detail" data-sect-id="${esc(s.id)}">외교·상세</button>
                   </div>`
            }
          </td>
        </tr>
      `;
    })
    .join("");

  const f = ui.compendiumFilter;
  const opts = getCompendiumFilterOptions(state);
  const compendium = queryCompendium(state, f);
  const geniusTotal = Object.values(state.characters || {}).filter((c) => isCenturyGenius(c)).length;

  return `
    <section class="panel">
      <div class="panel-head">
        <h2 class="panel-title">${esc(dimName())} 여지도</h2>
        <div class="controls-inline" style="margin-top:0;">
          <span class="small muted">활성 세력 ${activeSects.length}곳 · 유적 ${Object.values(state.world.ruins || {}).filter((r) => !r.explored).length}곳</span>
          <button class="btn-sm ${ui.showMapDiplomacy ? "btn-primary" : ""}" data-action="toggle-map-dip">
            외교선 ${ui.showMapDiplomacy ? "표시 중" : "숨김"}
          </button>
        </div>
      </div>
      ${renderParchmentMapHtml(activeSects, sup)}
    </section>

    <div class="grid-2">
      <section class="panel">
        <div class="panel-head">
          <h2 class="panel-title">천하 질서 · 동적 호칭</h2>
          <span class="small muted">${esc(state.world.era.name)} · 상한 ${esc(capInfo.capName)}</span>
        </div>
        <div class="item-list">${ordersHtml}</div>
      </section>

      <section class="panel">
        <div class="panel-head">
          <h2 class="panel-title">천하방 (20년 주기 서열 기록)</h2>
          <span class="small muted">누적 ${state.world.rankings?.length || 0}회 반포</span>
        </div>
        ${rankingHtml}
      </section>
    </div>

    <section class="panel">
      <div class="panel-head">
        <h2 class="panel-title">천하 세력 현황 · 외교 · 문파 비무</h2>
        <span class="small muted">세력명 클릭 시 외교(예물·혈맹·합동수련·의탁) 및 상세 사료 열람</span>
      </div>
      <div class="table-wrap">
        <table>
          <thead>
            <tr><th>세력명</th><th>유형·성향</th><th>거점</th><th>위상</th><th>현임 수장</th><th>활동</th><th>역사점수</th><th>관계</th><th>행동</th></tr>
          </thead>
          <tbody>${sectRows}</tbody>
        </table>
      </div>
    </section>

    <section class="panel">
      <div class="panel-head">
        <h2 class="panel-title" id="compendium-count">인물록 (검색 ${compendium.length}명 / 전체 ${opts.counts.total}명)</h2>
        <span class="small muted">생존 ${opts.counts.alive} · 사망 ${opts.counts.dead} · 절정+ ${opts.counts.peakMasters} · 천재 ${geniusTotal}명</span>
      </div>
      <div class="controls-inline" style="margin-top:0;margin-bottom:10px;">
        <select data-filter="sectId">
          <option value="all" ${f.sectId === "all" ? "selected" : ""}>전체 소속</option>
          <option value="player" ${f.sectId === "player" ? "selected" : ""}>본 문파</option>
          <option value="unaffiliated" ${f.sectId === "unaffiliated" ? "selected" : ""}>무소속 재야</option>
          ${opts.sects.map((s) => `<option value="${esc(s.id)}" ${f.sectId === s.id ? "selected" : ""}>${esc(s.name)}</option>`).join("")}
        </select>

        <select data-filter="rankIndex">
          <option value="all" ${f.rankIndex === "all" ? "selected" : ""}>전체 경지</option>
          ${opts.realms.map((r) => `<option value="${r.index}" ${String(f.rankIndex) === String(r.index) ? "selected" : ""}>${esc(r.name)}</option>`).join("")}
        </select>

        <select data-filter="lifeStatus">
          <option value="all" ${f.lifeStatus === "all" ? "selected" : ""}>생사 전체</option>
          <option value="alive" ${f.lifeStatus === "alive" ? "selected" : ""}>생존 인물</option>
          <option value="dead" ${f.lifeStatus === "dead" ? "selected" : ""}>역대 고인</option>
          <option value="retired" ${f.lifeStatus === "retired" ? "selected" : ""}>은거 태상장로</option>
        </select>

        <select data-filter="category">
          <option value="all" ${f.category === "all" ? "selected" : ""}>분류 전체</option>
          <option value="genius" ${f.category === "genius" ? "selected" : ""}>불세출의 천재</option>
          <option value="founder" ${f.category === "founder" ? "selected" : ""}>개파조사</option>
          <option value="leader" ${f.category === "leader" ? "selected" : ""}>현임 수장</option>
          <option value="peakMaster" ${f.category === "peakMaster" ? "selected" : ""}>절정 이상 고수</option>
        </select>

        <input type="text" data-filter="keyword" value="${esc(f.keyword)}" placeholder="이름·문파·특성 검색" style="min-width:150px;" />
      </div>

      <div class="table-wrap">
        <table>
          <thead>
            <tr><th>이름</th><th>소속</th><th>직책</th><th>경지</th><th>나이</th><th>대표 무공</th><th>상태</th></tr>
          </thead>
          <tbody id="compendium-tbody">${buildCompendiumRowsHtml(compendium)}</tbody>
        </table>
      </div>
    </section>
  `;
}

// =========================================================
// 탭 4: 연대기 로그 (전투씬 재열람 버튼 포함)
// =========================================================
function buildLogRefChipsHtml(log) {
  const refs = log?.refs;
  const chips = [];
  if (log?.outcome?.battleScene) {
    chips.push(`<button type="button" class="ref-chip" style="border-color:var(--accent);color:var(--accent);" data-action="open-log-scene" data-log-id="${esc(log.id)}">전투씬 전문 읽기</button>`);
  }
  if (refs) {
    for (const id of (refs.sectIds || []).slice(0, 4)) {
      const s = state.sects?.[id];
      if (s) chips.push(`<button type="button" class="ref-chip" data-action="open-sect-detail" data-sect-id="${esc(id)}">문파: ${esc(s.name)}</button>`);
    }
    for (const id of (refs.charIds || []).slice(0, 4)) {
      const c = state.characters?.[id];
      if (c) chips.push(`<button type="button" class="ref-chip" data-action="open-char-detail" data-char-id="${esc(id)}">인물: ${esc(fullName(c))}</button>`);
    }
    for (const id of (refs.artIds || []).slice(0, 3)) {
      const a = state.martialArts?.[id];
      if (a) chips.push(`<button type="button" class="ref-chip" data-action="open-art-detail" data-art-id="${esc(id)}">무공: ${esc(a.name)}</button>`);
    }
  }
  return chips.length ? `<div class="controls-inline" style="margin-top:6px;">${chips.join("")}</div>` : "";
}

function renderChronicleTab() {
  const logs = (state.chronicle || [])
    .filter((l) => (l.importance ?? 1) >= ui.chronicleMinImp)
    .slice()
    .reverse()
    .slice(0, 120);

  const listHtml = logs
    .map((l) => {
      const seasonText = SEASONS[l.season] || "";
      const highlight = l.outcome?.highlight
        ? `<div class="small" style="color:var(--accent);margin-top:4px;">명장면: ${esc(l.outcome.highlight)}</div>`
        : "";
      return `
        <div class="log-entry imp-${l.importance || 1}">
          <div class="small muted">${esc(calName())} ${l.year}년 ${seasonText} · [${esc(l.type)}]</div>
          <div style="margin-top:2px;">${esc(l.narrative)}</div>
          ${highlight}
          ${buildLogRefChipsHtml(l)}
        </div>
      `;
    })
    .join("");

  return `
    <section class="panel">
      <div class="panel-head">
        <h2 class="panel-title">${esc(dimName())} 연대기 (${logs.length}건 표시)</h2>
        <div class="controls-inline" style="margin-top:0;">
          <button class="btn-sm ${ui.chronicleMinImp === 1 ? "btn-primary" : ""}" data-action="filter-log" data-imp="1">전체</button>
          <button class="btn-sm ${ui.chronicleMinImp === 2 ? "btn-primary" : ""}" data-action="filter-log" data-imp="2">중요 이상</button>
          <button class="btn-sm ${ui.chronicleMinImp === 3 ? "btn-primary" : ""}" data-action="filter-log" data-imp="3">역사 대사건만</button>
        </div>
      </div>
      <div class="item-list">${listHtml || `<div class="small muted">표시할 연대기 기록이 없습니다.</div>`}</div>
    </section>
  `;
}

// =========================================================
// 공용 상세 모달 제어 + 버튼 호출(On-Demand) 초상세 사료 렌더링
// =========================================================
function pushDetailNavigation(type, id, fromBack = false) {
  if (!fromBack && ui.currentDetail && (ui.currentDetail.type !== type || ui.currentDetail.id !== id)) {
    ui.detailStack.push(ui.currentDetail);
    if (ui.detailStack.length > 20) ui.detailStack.shift();
  }
  ui.currentDetail = { type, id };
  ui.activeMatchModal = null;
}

function openDetailModal(title, subtitle, bodyHtml) {
  document.getElementById("detail-modal-title").textContent = title;
  document.getElementById("detail-modal-subtitle").textContent = subtitle;
  document.getElementById("detail-modal-body").innerHTML = bodyHtml;

  const backBtn = document.getElementById("detail-modal-back");
  if (backBtn) {
    backBtn.style.display = ui.detailStack.length > 0 ? "inline-block" : "none";
  }

  const modal = document.getElementById("detail-modal");
  modal.classList.add("open");
  const box = modal.querySelector(".modal-box");
  if (box) box.scrollTop = 0;
}

function closeDetailModal() {
  ui.activeMatchModal = null;
  ui.currentDetail = null;
  ui.detailStack = [];
  document.getElementById("detail-modal").classList.remove("open");
}

function navigateDetailBack() {
  const prev = ui.detailStack.pop();
  if (!prev) return;
  if (prev.type === "char") openCharacterDetailModal(prev.id, { fromBack: true });
  else if (prev.type === "sect") openSectDetailModal(prev.id, { fromBack: true });
  else if (prev.type === "art") openArtDetailModal(prev.id, { fromBack: true });
}

// ---------------------------------------------------------
// 상세 모달 1: 인물 상세 (인물 호오 관계 · 대사 · 사제 계보 포함)
// ---------------------------------------------------------
function openCharacterDetailModal(charId, options = {}) {
  const c = state.characters?.[charId];
  if (!c) return;

  pushDetailNavigation("char", charId, options.fromBack);

  const genius = isCenturyGenius(c);
  const sect = c.sectId ? state.sects?.[c.sectId] : null;
  const sectLabel = sect ? `${sect.name}${sect.status === "extinct" ? " (멸문)" : ""}` : "무소속 재야";
  const age = getCharacterAge(state, c);
  const realmName = REALM_NAMES[c.realm?.rankIndex ?? 0] || "삼류";
  const eff = getEffectiveStats(state, c);
  const pow = calculateCombatPower(state, c);

  const directMaster = c.masterId ? state.characters?.[c.masterId] : null;
  const directDisciples = Object.values(state.characters || {}).filter((o) => o.masterId === c.id);

  const statusLabel =
    c.status === "dead" ? `사망 (${calName()} ${c.timeline?.deathYear ?? "?"}년 · 향년 ${age}세)` :
    c.status === "retired" ? `태상장로 은거 (${age}세)` :
    c.status === "roaming" ? `강호 유람 중 (${age}세)` :
    c.status === "secluded" ? `폐관수련 중 (${age}세)` :
    c.status === "injured" ? `부상 회복 중 (${age}세)` : `생존 활동 (${age}세)`;

  const dl = c.detailedLore;
  const loreSectionHtml = dl
    ? `
      <div class="lore-box">
        <div class="row" style="margin-bottom:6px;">
          <strong class="small" style="color:var(--accent);">인물 열전 (AI 초상세 사료 · ${calName()} ${dl.generatedAtYear || 1}년)</strong>
          <button class="btn-sm" data-action="gen-char-lore" data-char-id="${esc(c.id)}">재편찬</button>
        </div>
        ${dl.quote ? `<div class="quote-box">"${esc(dl.quote)}"</div>` : ""}
        ${dl.appearance ? `<div class="lore-field"><div class="lore-label">외모 · 흉터 · 복식과 병기</div><div class="small">${esc(dl.appearance)}</div></div>` : ""}
        ${dl.habitsAndVoice ? `<div class="lore-field"><div class="lore-label">말투 · 버릇 · 일상 취향</div><div class="small">${esc(dl.habitsAndVoice)}</div></div>` : ""}
        ${dl.temperament ? `<div class="lore-field"><div class="lore-label">성품과 내면 갈등</div><div class="small">${esc(dl.temperament)}</div></div>` : ""}
        ${dl.lifeStory ? `<div class="lore-field"><div class="lore-label">생애와 전환점</div><div class="small">${esc(dl.lifeStory)}</div></div>` : ""}
        ${dl.martialPhilosophy ? `<div class="lore-field"><div class="lore-label">무학관 · 전투 습관</div><div class="small">${esc(dl.martialPhilosophy)}</div></div>` : ""}
        ${dl.anecdote ? `<div class="lore-field"><div class="lore-label">강호 일화</div><div class="small">${esc(dl.anecdote)}</div></div>` : ""}
        ${
          dl.relationships?.length
            ? `<div class="lore-field">
                 <div class="lore-label">인간관계 · 호오(好惡)와 사연</div>
                 ${dl.relationships
                   .map(
                     (r) => `
                       <div class="rel-card">
                         <div class="row">
                           <strong class="small">${esc(r.targetName)} <span class="muted">(${esc(r.relationType)})</span></strong>
                           <span class="badge badge-accent">${esc(r.feeling)}</span>
                         </div>
                         <div class="small muted" style="margin-top:3px;">${esc(r.reason)}</div>
                       </div>
                     `
                   )
                   .join("")}
               </div>`
            : ""
        }
        ${dl.flaw ? `<div class="lore-field"><div class="lore-label">인간적 결함 · 약점</div><div class="small">${esc(dl.flaw)}</div></div>` : ""}
      </div>
    `
    : `
      <div class="controls-inline" style="margin:8px 0 10px;">
        <button class="btn-primary btn-sm" data-action="gen-char-lore" data-char-id="${esc(c.id)}">AI 인물 열전 상세 편찬</button>
        <span class="small muted">외모·대사·생애와 누구를 좋아하고 싫어하는지(호오 관계)를 편찬해 영구 저장합니다.</span>
      </div>
    `;

  const artEntries = Object.entries(c.learnedArts || {})
    .filter(([artId]) => Boolean(state.martialArts?.[artId]))
    .map(([artId, info]) => ({ art: state.martialArts[artId], info }))
    .sort((a, b) => Number(b.info.equipped) - Number(a.info.equipped) || b.info.mastery - a.info.mastery);

  const artsHtml = artEntries.length
    ? artEntries
        .map(({ art, info }) => {
          const moves = (art.lore?.moves || []).join(" · ");
          return `
            <div class="item-card">
              <div class="row">
                <div>
                  ${artLink(art.id)}
                  ${info.equipped ? `<span class="badge badge-jade">장착 중</span>` : `<span class="badge">보유</span>`}
                  <span class="badge badge-accent">${esc(REALM_NAMES[art.rankIndex])}</span>
                  <span class="badge">${esc(art.category)} · ${esc(INTEGRITY_LABELS[art.integrity] || "완본")}</span>
                </div>
                <span class="small">숙련 <strong>${fmt(info.mastery)}%</strong> · 위력 x${fmt(art.combat?.powerCoef, 2)}</span>
              </div>
              <div class="small muted" style="margin-top:3px;">초식: ${esc(moves || "미상")}</div>
            </div>
          `;
        })
        .join("")
    : `<div class="small muted">습득한 무공이 없습니다.</div>`;

  const historyLogs = getCharacterHistory(state, c.id);
  const historyHtml = historyLogs.length
    ? historyLogs
        .map(
          (l) => `
            <div class="log-entry imp-${l.importance || 1}">
              <div class="small muted">${esc(calName())} ${l.year}년 ${SEASONS[l.season] || ""} · [${esc(l.type)}]</div>
              <div class="small" style="margin-top:2px;">${esc(l.narrative)}</div>
            </div>
          `
        )
        .join("")
    : `<div class="small muted">기록된 개인 연표 사건이 아직 없습니다.</div>`;

  const titleText = `${fullName(c)}${c.title ? ` [${c.title}]` : ""}`;
  const subtitleText = `${sectLabel} · ${c.role} · ${realmName} · ${statusLabel}`;

  const bodyHtml = `
    <div class="small muted">
      소속: ${sect ? sectLink(sect.id, sectLabel, "link-btn-accent") : "무소속 재야"} |
      출신: ${esc(c.origin)} | 충성도 ${c.loyalty ?? 75} | 야망 ${c.ambition} | 비무 승 ${c.feats?.duelsWon || 0}회 · 의뢰 ${c.feats?.commissionsDone || 0}회
    </div>
    <div class="small muted" style="margin-top:3px;">
      직속 사부: ${directMaster ? charLink(directMaster.id, null, "link-btn-accent") : "없음"} |
      직속 제자: ${directDisciples.length ? directDisciples.map((d) => charLink(d.id, null, "link-btn-sub")).join(", ") : "없음"}
    </div>
    <div class="controls-inline" style="margin-top:6px;">
      ${c.realm?.rankIndex === 7 ? `<span class="badge badge-supreme">자연경 대종사</span>` : ""}
      ${getTalentBadgeHtml(c)}
      ${(c.agingDecay || 0) > 0 ? `<span class="badge badge-danger">노쇠 -${c.agingDecay}</span>` : ""}
      ${(c.traits || []).map((t) => `<span class="badge">${esc(t)}</span>`).join("")}
    </div>

    ${loreSectionHtml}

    <div class="kv-grid">
      <div class="kv-item"><span class="stat-label">경지 / 경험치</span><strong>${esc(realmName)} (${fmt(c.realm?.exp, 1)}%)</strong></div>
      <div class="kv-item"><span class="stat-label">총 전투력</span><strong>${fmt(pow.total, 1)}</strong></div>
      <div class="kv-item"><span class="stat-label">체력</span><strong>${c.stats.hp} / ${c.stats.maxHp}</strong></div>
      <div class="kv-item"><span class="stat-label">실효 근골/오성/심성</span><strong>${eff.physique} / ${eff.insight} / ${eff.mind}</strong></div>
    </div>

    <div class="panel-title" style="margin:12px 0 6px;">장착 및 습득 무공 (${artEntries.length}종)</div>
    <div class="item-list">${artsHtml}</div>

    <hr class="divider" />

    <div class="panel-title" style="margin:0 0 8px;">개인 연표 (${historyLogs.length}건)</div>
    <div class="item-list">${historyHtml}</div>
  `;

  openDetailModal(titleText, subtitleText, bodyHtml);
}

// ---------------------------------------------------------
// 상세 모달 2: 문파 상세 (살아있는 일상·외교 비사 + 플레이어 능동 외교 버튼)
// ---------------------------------------------------------
function openSectDetailModal(sectId, options = {}) {
  const s = state.sects?.[sectId];
  if (!s) return;

  pushDetailNavigation("sect", sectId, options.fromBack);

  const playerSect = getPlayerSect();
  const ms = ensureSectMilestones(s);
  const sup = getActiveSupremeSect();
  const isSupreme = Boolean(sup && sup.sectId === s.id);
  const regName = state.world?.regions?.[s.regionId]?.name || "중주";
  const tierName = TIER_NAMES[s.tier] || "초막";
  const ceilingRank = getSectRealmCeiling(s);
  const longevity = Math.max(0, (s.extinctYear ?? state.meta.worldYear) - (s.foundedYear || 1));

  const livingMembers = Object.values(state.characters || {})
    .filter((c) => c.sectId === s.id && c.status !== "dead")
    .sort(
      (a, b) =>
        Number(b.id === s.leaderId) - Number(a.id === s.leaderId) ||
        b.realm.rankIndex - a.realm.rankIndex ||
        calculateCombatPower(state, b).total - calculateCombatPower(state, a).total
    );

  const ownedArts = (s.ownedArtIds || []).map((id) => state.martialArts?.[id]).filter(Boolean);
  const legacies = Object.values(state.legacies || {}).filter((l) => l.sectId === s.id);
  const relics = (s.relicIds || []).map((id) => state.relics?.[id]).filter(Boolean);
  const suzerain = s.suzerainId ? state.sects?.[s.suzerainId] : null;
  const vassals = (s.vassalIds || []).map((id) => state.sects?.[id]).filter((v) => v && v.status === "active");

  const dl = s.detailedLore;
  const loreSectionHtml = dl
    ? `
      <div class="lore-box">
        <div class="row" style="margin-bottom:6px;">
          <strong class="small" style="color:var(--accent);">문파 사료 · 외교 비사 (AI 편찬 · ${calName()} ${dl.generatedAtYear || 1}년)</strong>
          <button class="btn-sm" data-action="gen-sect-lore" data-sect-id="${esc(s.id)}">재편찬</button>
        </div>
        ${dl.motto ? `<div class="lore-field"><div class="lore-label">문파 기풍 · 가훈</div><div class="small">${esc(dl.motto)}</div></div>` : ""}
        ${dl.sanctuary ? `<div class="lore-field"><div class="lore-label">본산 지형 · 산문</div><div class="small">${esc(dl.sanctuary)}</div></div>` : ""}
        ${dl.dailyLife ? `<div class="lore-field"><div class="lore-label">문파의 살아있는 일상</div><div class="small">${esc(dl.dailyLife)}</div></div>` : ""}
        ${dl.emblem ? `<div class="lore-field"><div class="lore-label">상징 문양 · 복식</div><div class="small">${esc(dl.emblem)}</div></div>` : ""}
        ${dl.rules?.length ? `<div class="lore-field"><div class="lore-label">문규 · 계율과 징계</div><div class="small">${dl.rules.map((r, i) => `${i + 1}. ${esc(r)}`).join("<br>")}</div></div>` : ""}
        ${dl.hierarchyAndPolitics ? `<div class="lore-field"><div class="lore-label">내부 위계와 권력 구도</div><div class="small">${esc(dl.hierarchyAndPolitics)}</div></div>` : ""}
        ${dl.originStory ? `<div class="lore-field"><div class="lore-label">개창 비화와 변천</div><div class="small">${esc(dl.originStory)}</div></div>` : ""}
        ${
          dl.diplomaticChronicles?.length
            ? `<div class="lore-field">
                 <div class="lore-label">타 문파와의 관계 비사 (호오의 배경 사건)</div>
                 ${dl.diplomaticChronicles
                   .map(
                     (d) => `
                       <div class="dip-card">
                         <div class="row">
                           <strong class="small">${esc(d.targetSectName)}</strong>
                           <span class="badge badge-info">${esc(d.stance)}</span>
                         </div>
                         <div class="small muted" style="margin-top:3px;">${esc(d.incident)}</div>
                       </div>
                     `
                   )
                   .join("")}
               </div>`
            : ""
        }
        ${dl.reputationNote ? `<div class="lore-field"><div class="lore-label">강호의 평가와 이면의 소문</div><div class="small">${esc(dl.reputationNote)}</div></div>` : ""}
      </div>
    `
    : `
      <div class="controls-inline" style="margin:8px 0 10px;">
        <button class="btn-primary btn-sm" data-action="gen-sect-lore" data-sect-id="${esc(s.id)}">AI 문파 사료 · 외교 비사 편찬</button>
        <span class="small muted">문파의 일상, 내부 정치, 타 문파와 왜 사이가 좋거나 나쁜지 사건 비사를 편찬합니다.</span>
      </div>
    `;

  // 플레이어 능동 외교 행동 버튼
  let diplomacyActionsHtml = "";
  if (!s.isPlayer && s.status === "active" && playerSect) {
    const rel = playerSect.relations?.[s.id] || 0;
    const isAllied = playerSect.pacts?.[s.id] === "alliance";
    const isMySuzerain = playerSect.suzerainId === s.id;
    const canVassal = !playerSect.suzerainId && (s.tier || 0) >= (playerSect.tier || 0) + 2 && rel >= 0;

    diplomacyActionsHtml = `
      <div class="item-card" style="margin-bottom:10px;">
        <div class="small" style="margin-bottom:6px;">
          <strong>본 문파와의 외교:</strong> 우호 ${rel > 0 ? `+${rel}` : rel} (${esc(getRelationTier(rel).label)})
          ${isAllied ? `<span class="badge badge-jade" style="margin-left:4px;">혈맹 체결됨</span>` : ""}
          ${isMySuzerain ? `<span class="badge badge-accent" style="margin-left:4px;">본 문파의 종주</span>` : ""}
        </div>
        <div class="controls-inline" style="margin-top:0;">
          <button class="btn-sm" data-action="dip-gift" data-sect-id="${esc(s.id)}">예물 증정 (120냥)</button>
          <button class="btn-sm btn-jade" data-action="dip-alliance" data-sect-id="${esc(s.id)}" ${isAllied || rel < 45 ? "disabled" : ""}>혈맹 제안 (우호45+ · 160냥)</button>
          <button class="btn-sm" data-action="dip-joint" data-sect-id="${esc(s.id)}" ${rel < 30 ? "disabled" : ""}>합동 수련 (우호30+ · 70냥)</button>
          ${
            isMySuzerain
              ? `<button class="btn-sm btn-danger" data-action="declare-independence">산하 독립 선포</button>`
              : canVassal
                ? `<button class="btn-sm" data-action="dip-vassal" data-sect-id="${esc(s.id)}">산하 의탁 요청 (보호 획득)</button>`
                : ""
          }
          <button class="btn-primary btn-sm" data-action="sect-match" data-sect-id="${esc(s.id)}">문파 비무 (3인 연승전)</button>
        </div>
      </div>
    `;
  }

  const relEntries = Object.entries(s.relations || {})
    .filter(([otherId]) => Boolean(state.sects?.[otherId]))
    .sort((a, b) => b[1] - a[1]);

  const relHtml = relEntries.length
    ? relEntries
        .map(([otherId, score]) => {
          const t = getRelationTier(score);
          const pactTag = s.pacts?.[otherId] === "alliance" ? "·혈맹" : "";
          return `<span class="badge ${t.badge}">${sectLink(otherId, null, "link-btn-sub")} ${score > 0 ? `+${score}` : score}(${t.label}${pactTag})</span>`;
        })
        .join(" ")
    : `<span class="small muted">기록된 주요 외교 관계 없음</span>`;

  const membersHtml = livingMembers.length
    ? livingMembers
        .map((c) => {
          const pow = calculateCombatPower(state, c).total;
          const primaryArt = getPrimaryArtObj(c);
          return `
            <div class="item-card ${isCenturyGenius(c) ? "genius-card" : ""}">
              <div class="row">
                <div>
                  ${charLink(c.id)}
                  ${c.id === s.leaderId ? `<span class="badge badge-jade">현임 수장</span>` : ""}
                  ${getTalentBadgeHtml(c)}
                  <span class="badge">${esc(c.role)}</span>
                  <span class="badge badge-accent">${esc(REALM_NAMES[c.realm.rankIndex])}</span>
                  ${getStatusBadgeHtml(c)}
                </div>
                <span class="small">무력 <strong>${fmt(pow, 1)}</strong> · ${getCharacterAge(state, c)}세</span>
              </div>
              <div class="small muted" style="margin-top:3px;">
                주력 무공: ${primaryArt ? artLink(primaryArt.id, primaryArt.name, "link-btn-sub") : "없음"}
              </div>
            </div>
          `;
        })
        .join("")
    : `<div class="small muted">현재 생존한 문도가 없습니다.</div>`;

  const artsHtml = ownedArts.length
    ? ownedArts
        .map(
          (a) => `
            <div class="item-card">
              <div class="row">
                <div>
                  ${artLink(a.id)}
                  <span class="badge badge-accent">${esc(REALM_NAMES[a.rankIndex])}</span>
                  <span class="badge">${esc(a.category)} · ${esc(INTEGRITY_LABELS[a.integrity] || "완본")}</span>
                </div>
                <span class="small muted">위력 x${fmt(a.combat?.powerCoef, 2)}</span>
              </div>
            </div>
          `
        )
        .join("")
    : `<div class="small muted">소장 중인 비급이 없습니다.</div>`;

  const historyLogs = getSectHistory(state, s.id).slice(0, 30);
  const historyHtml = historyLogs.length
    ? historyLogs
        .map(
          (l) => `
            <div class="log-entry imp-${l.importance || 1}">
              <div class="small muted">${esc(calName())} ${l.year}년 ${SEASONS[l.season] || ""} · [${esc(l.type)}]</div>
              <div class="small" style="margin-top:2px;">${esc(l.narrative)}</div>
            </div>
          `
        )
        .join("")
    : `<div class="small muted">기록된 문파 연혁이 없습니다.</div>`;

  const subtitleText = `${displayOrg(s.orgType)} · ${displayAlign(s.alignment)} · ${regName} · ${tierName} (지원 경지 ${REALM_NAMES[ceilingRank]})`;

  const bodyHtml = `
    <div class="controls-inline" style="margin-top:0;margin-bottom:8px;">
      ${isSupreme ? `<span class="badge badge-supreme">천하제일문파</span>` : ""}
      ${s.isPlayer ? `<span class="badge badge-accent">본 문파</span>` : ""}
      ${s.status === "extinct" ? `<span class="badge badge-danger">멸문 (${s.extinctYear}년)</span>` : `<span class="badge badge-jade">활성</span>`}
      <span class="badge">방침: ${esc(SECT_POLICIES[s.policy || "balanced"]?.name || "중용 유지")}</span>
    </div>

    ${diplomacyActionsHtml}

    <div class="small muted">
      개창: ${esc(calName())} ${s.foundedYear}년 (${longevity}년 · 제${s.lineage?.generationCount || 1}대) |
      개파조사: ${s.lineage?.founderId ? charLink(s.lineage.founderId, null, "link-btn-accent") : "미상"} |
      현임 수장: ${s.leaderId ? charLink(s.leaderId) : "공석"}
      ${suzerain ? ` | 종주: ${sectLink(suzerain.id, suzerain.name, "link-btn-accent")}` : ""}
      ${vassals.length ? ` | 산하 문파: ${vassals.map((v) => sectLink(v.id, v.name, "link-btn-sub")).join(", ")}` : ""}
    </div>
    ${relics.length ? `<div class="small" style="margin-top:4px;color:var(--accent);"><strong>보유 문파 신물:</strong> ${relics.map((r) => `${esc(r.name)}(${esc(r.category)} · 무력+${r.powerBonus})`).join(", ")}</div>` : ""}

    ${loreSectionHtml}

    <div class="kv-grid">
      <div class="kv-item"><span class="stat-label">위상 / 지원 경지</span><strong>${esc(tierName)} (${esc(REALM_NAMES[ceilingRank])})</strong></div>
      <div class="kv-item"><span class="stat-label">역사 점수 / 명성</span><strong>${fmt(s.historyScore)} / ${fmt(s.resources?.reputation)}</strong></div>
      <div class="kv-item"><span class="stat-label">천하 공적 / 역대 최고</span><strong>${ms.majorFeats || 0}회 / ${esc(REALM_NAMES[ms.peakRankAchieved || 0])}</strong></div>
      <div class="kv-item"><span class="stat-label">문도 / 비급 / 유산</span><strong>${livingMembers.length}명 / ${ownedArts.length}종 / ${legacies.length}건</strong></div>
    </div>

    <div class="small" style="margin-bottom:10px;"><strong>외교 관계망:</strong> ${relHtml}</div>

    <div class="panel-title" style="margin:12px 0 6px;">생존 문도 (${livingMembers.length}명)</div>
    <div class="item-list">${membersHtml}</div>

    <hr class="divider" />

    <div class="panel-title" style="margin:0 0 6px;">소장 비급 (${ownedArts.length}종)</div>
    <div class="item-list">${artsHtml}</div>

    <hr class="divider" />

    <div class="panel-title" style="margin:0 0 8px;">문파 연혁 (${historyLogs.length}건)</div>
    <div class="item-list">${historyHtml}</div>
  `;

  openDetailModal(s.name, subtitleText, bodyHtml);
}

// ---------------------------------------------------------
// 상세 모달 3: 무공 상세 (초식 자세·궤적·파괴력·운기 원리·잔결/실전)
// ---------------------------------------------------------
function openArtDetailModal(artId, options = {}) {
  const a = state.martialArts?.[artId];
  if (!a) return;

  pushDetailNavigation("art", artId, options.fromBack);

  const realmName = REALM_NAMES[a.rankIndex ?? 0] || "삼류";
  const gen = a.evolution?.generation || 1;
  const parentArt = a.evolution?.parentArtId ? state.martialArts?.[a.evolution.parentArtId] : null;
  const childArts = Object.values(state.martialArts || {}).filter((other) => other.evolution?.parentArtId === a.id);
  const holdingSects = Object.values(state.sects || {}).filter((s) => Array.isArray(s.ownedArtIds) && s.ownedArtIds.includes(a.id));

  const learners = Object.values(state.characters || {})
    .filter((c) => Boolean(c.learnedArts?.[a.id]))
    .sort(
      (x, y) =>
        Number(y.status !== "dead") - Number(x.status !== "dead") ||
        (y.learnedArts[a.id]?.mastery || 0) - (x.learnedArts[a.id]?.mastery || 0)
    );

  const dl = a.detailedLore;
  const loreSectionHtml = dl
    ? `
      <div class="lore-box">
        <div class="row" style="margin-bottom:6px;">
          <strong class="small" style="color:var(--accent);">심층 무학 해설서 (AI 편찬 · ${calName()} ${dl.generatedAtYear || 1}년)</strong>
          <button class="btn-sm" data-action="gen-art-lore" data-art-id="${esc(a.id)}">재편찬</button>
        </div>
        ${dl.originAndMyth ? `<div class="lore-field"><div class="lore-label">창안 영감과 전승 비화</div><div class="small">${esc(dl.originAndMyth)}</div></div>` : ""}
        ${dl.qiPrinciple ? `<div class="lore-field"><div class="lore-label">경맥 운기조식 · 발경 원리</div><div class="small">${esc(dl.qiPrinciple)}</div></div>` : ""}
        ${dl.visualAura ? `<div class="lore-field"><div class="lore-label">실전 발현 묘사 (검기·파열음·기세)</div><div class="small">${esc(dl.visualAura)}</div></div>` : ""}
        ${
          dl.moveDetails?.length
            ? `<div class="lore-field">
                 <div class="lore-label">초식별 기수식 · 궤적 · 파괴력</div>
                 ${dl.moveDetails
                   .map(
                     (m, idx) => `
                       <div class="move-detail-card">
                         <div class="small"><strong>${idx + 1}초 · ${esc(m.name)}</strong></div>
                         ${m.stance ? `<div class="small" style="color:#d8c49a;margin-top:2px;">기수식: ${esc(m.stance)}</div>` : ""}
                         <div class="small muted" style="margin-top:2px;">${esc(m.motion)}</div>
                         ${m.effect ? `<div class="small" style="color:var(--jade);margin-top:2px;">파괴력: ${esc(m.effect)}</div>` : ""}
                       </div>
                     `
                   )
                   .join("")}
               </div>`
            : ""
        }
        ${dl.trainingProcess ? `<div class="lore-field"><div class="lore-label">수련 과정과 주화입마 부작용</div><div class="small">${esc(dl.trainingProcess)}</div></div>` : ""}
        ${dl.weaknessAndCounter ? `<div class="lore-field"><div class="lore-label">구조적 약점 및 파훼법</div><div class="small">${esc(dl.weaknessAndCounter)}</div></div>` : ""}
        ${dl.legacyNote ? `<div class="lore-field"><div class="lore-label">무림사적 위상</div><div class="small">${esc(dl.legacyNote)}</div></div>` : ""}
      </div>
    `
    : `
      <div class="controls-inline" style="margin:8px 0 10px;">
        <button class="btn-primary btn-sm" data-action="gen-art-lore" data-art-id="${esc(a.id)}">AI 무학 해설서 상세 편찬</button>
        <span class="small muted">경맥 운기 원리, 검기 묘사, 초식별 기수식·궤적·파훼법을 편찬해 영구 저장합니다.</span>
      </div>
    `;

  const movesHtml = (a.lore?.moves || []).length
    ? a.lore.moves.map((m, idx) => `<span class="badge">${idx + 1}초 · ${esc(m)}</span>`).join(" ")
    : `<span class="small muted">기록된 초식 없음</span>`;

  const counterHtml = (a.combat?.counterTags || []).map((t) => `<span class="badge badge-jade">${esc(t)}</span>`).join(" ") || `<span class="small muted">없음</span>`;
  const weakHtml = (a.combat?.weakTags || []).map((t) => `<span class="badge badge-danger">${esc(t)}</span>`).join(" ") || `<span class="small muted">없음</span>`;

  const learnersHtml = learners.length
    ? learners
        .slice(0, 20)
        .map((c) => {
          const info = c.learnedArts[a.id];
          const sect = c.sectId ? state.sects?.[c.sectId] : null;
          return `
            <div class="item-card">
              <div class="row">
                <div>
                  ${charLink(c.id)}
                  <span class="badge">${esc(REALM_NAMES[c.realm.rankIndex])}</span>
                  ${info.equipped ? `<span class="badge badge-jade">장착 중</span>` : ""}
                  ${c.status === "dead" ? `<span class="badge">고인</span>` : ""}
                </div>
                <span class="small">숙련 <strong>${fmt(info.mastery)}%</strong> · ${sect ? sectLink(sect.id, sect.name, "link-btn-sub") : "무소속"}</span>
              </div>
            </div>
          `;
        })
        .join("")
    : `<div class="small muted">이 무공을 익힌 기록이 없습니다.</div>`;

  const subtitleText = `${a.category} · ${realmName}급 · ${gen}세대 · ${INTEGRITY_LABELS[a.integrity] || "완본"} · ${calName()} ${a.createdYear || 1}년 창안`;

  const bodyHtml = `
    <div class="small muted">
      창안자: ${a.creatorId ? charLink(a.creatorId, null, "link-btn-accent") : "미상"} |
      발원 세력: ${a.originSectId ? sectLink(a.originSectId, null, "link-btn-accent") : "재야 독자 창안"}
    </div>

    ${loreSectionHtml}

    <div class="kv-grid">
      <div class="kv-item"><span class="stat-label">무공 등급</span><strong>${esc(realmName)}</strong></div>
      <div class="kv-item"><span class="stat-label">보존 상태</span><strong>${esc(INTEGRITY_LABELS[a.integrity] || "완본")}</strong></div>
      <div class="kv-item"><span class="stat-label">위력 계수</span><strong>x${fmt(a.combat?.powerCoef, 2)}</strong></div>
      <div class="kv-item"><span class="stat-label">진화 세대</span><strong>${gen}세대</strong></div>
    </div>

    <div class="item-card" style="margin-bottom:10px;">
      <div class="small">${esc(a.lore?.summary || "전해지는 해설이 없습니다.")}</div>
      <div class="controls-inline" style="margin-top:8px;">${movesHtml}</div>
    </div>

    <div class="item-card" style="margin-bottom:10px;">
      <div class="small"><strong>상성 유리:</strong> ${counterHtml} | <strong>상성 불리:</strong> ${weakHtml}</div>
      <div class="small" style="margin-top:4px;"><strong>원류:</strong> ${parentArt ? artLink(parentArt.id) : "1세대 원전"} | <strong>파생:</strong> ${childArts.length ? childArts.map((ch) => artLink(ch.id)).join(", ") : "없음"}</div>
      <div class="small" style="margin-top:4px;"><strong>소장 문파:</strong> ${holdingSects.length ? holdingSects.map((s) => sectLink(s.id)).join(", ") : "없음 (실전)"}</div>
    </div>

    <div class="panel-title" style="margin:12px 0 6px;">습득 무인 (${learners.length}명)</div>
    <div class="item-list">${learnersHtml}</div>
  `;

  openDetailModal(a.name, subtitleText, bodyHtml);
}

// ---------------------------------------------------------
// 상세 모달 4: 본격 전투씬 + 합(合) 공방 기록 모달
// ---------------------------------------------------------
function buildBattleSceneBlockHtml(log) {
  const scene = log?.outcome?.battleScene;
  const aftermath = log?.outcome?.aftermath;
  if (!scene) {
    return getApiKey()
      ? `<div class="small muted" style="margin-bottom:10px;">전투씬 소설 본문을 집필 중이거나 아직 편찬되지 않았습니다.</div>`
      : `<div class="small muted" style="margin-bottom:10px;">Gemini API 키를 등록하면 합(合) 단위 공방이 무협 소설급 전투씬으로 자동 집필됩니다.</div>`;
  }
  return `
    <div class="battle-scene-box">
      <div class="lore-label" style="margin-bottom:6px;">현장 전투 서사</div>
      ${renderParagraphsHtml(scene)}
      ${aftermath ? `<div class="battle-aftermath"><strong>전투의 여파:</strong> ${esc(aftermath)}</div>` : ""}
    </div>
  `;
}

function openMatchResultModal(matchResult, titleOverride = null) {
  if (!matchResult?.ok) return;

  ui.detailStack = [];
  ui.currentDetail = null;
  ui.activeMatchModal = matchResult;

  const isWar = matchResult.log?.type === "sect_war";
  const modeLabel = isWar ? "생사 전면 혈전" : matchResult.log?.outcome?.mode === "best_of_3" ? "순번제 대결" : "연승전";
  const title = titleOverride || `${isWar ? "전면 문파전" : "문파 비무"}: ${matchResult.winnerSectName} 승`;
  const subtitle = `${matchResult.winnerSectName} vs ${matchResult.loserSectName} · ${modeLabel} · 총 ${(matchResult.matches || []).length}전`;

  const matchesHtml = (matchResult.matches || [])
    .map((m) => {
      const snapEntries = Object.entries(m.powerSnapshot || {});
      const fighterIds = snapEntries.map(([id]) => id);
      const fighterAHtml = fighterIds[0] ? charLink(fighterIds[0], m.fighterA) : esc(m.fighterA);
      const fighterBHtml = fighterIds[1] ? charLink(fighterIds[1], m.fighterB) : esc(m.fighterB);

      const snapHtml = snapEntries
        .map(([charId, snap]) => {
          const countered = snap?.matchup?.countered || [];
          const weakened = snap?.matchup?.weakened || [];
          const matchedArt = Object.values(state.martialArts || {}).find((art) => art.name === snap.primaryArtName);
          const artText = matchedArt ? artLink(matchedArt.id, matchedArt.name, "link-btn-sub") : esc(snap.primaryArtName);
          const tagBadges = [
            countered.length ? `<span class="badge badge-jade">상성 유리: ${esc(countered.join(", "))}</span>` : "",
            weakened.length ? `<span class="badge badge-danger">상성 불리: ${esc(weakened.join(", "))}</span>` : "",
            (snap?.breakdown?.relicBonus || 0) > 0 ? `<span class="badge badge-purple">신물 가호</span>` : ""
          ].join(" ");
          return `
            <div class="small" style="margin-top:3px;">
              ${charLink(charId)}: 전투력 ${fmt(snap.total, 1)} · 주력 '${artText}' (상성 x${fmt(snap.matchup?.multiplier ?? 1, 2)}) ${tagBadges}
            </div>
          `;
        })
        .join("");

      const roundsHtml = (m.rounds || [])
        .map(
          (r) => `
            <div class="round-row">
              <span>${esc(r.summary)}</span>
              <span class="muted">잔여 HP ${r.hpA} / ${r.hpB}</span>
            </div>
          `
        )
        .join("");

      return `
        <div class="item-card">
          <div class="row">
            <strong>제${m.matchNo}전: ${fighterAHtml} vs ${fighterBHtml}</strong>
            <span class="badge ${m.lethalKill ? "badge-danger" : "badge-accent"}">${esc(m.winnerName)} 승 (${m.roundsPlayed}합${m.lethalKill ? " · 전사" : ""})</span>
          </div>
          ${snapHtml}
          <div class="round-list">${roundsHtml}</div>
        </div>
      `;
    })
    .join("");

  const highlight = matchResult.log?.outcome?.highlight;
  const bodyHtml = `
    <div class="log-entry imp-3" style="margin-bottom:12px;">
      <div class="small muted">연대기 기록</div>
      <div id="match-modal-narrative" style="margin-top:3px;">${esc(matchResult.log?.narrative || "")}</div>
      <div id="match-modal-highlight" class="small" style="color:var(--accent);margin-top:4px;${highlight ? "" : "display:none;"}">
        ${highlight ? `결정적 찰나: ${esc(highlight)}` : ""}
      </div>
    </div>

    <div id="match-modal-scene-wrap">${buildBattleSceneBlockHtml(matchResult.log)}</div>

    <div class="panel-title" style="margin:0 0 8px;">합(合) 단위 실전 기록</div>
    <div class="item-list">${matchesHtml}</div>
  `;

  openDetailModal(title, subtitle, bodyHtml);
}

function openSavedLogSceneModal(logId) {
  const log = (state.chronicle || []).find((l) => l.id === logId);
  if (!log || !log.outcome?.battleScene) return;

  ui.detailStack = [];
  ui.currentDetail = null;
  ui.activeMatchModal = null;

  const bodyHtml = `
    <div class="log-entry imp-3" style="margin-bottom:12px;">
      <div class="small muted">${esc(calName())} ${log.year}년 ${SEASONS[log.season] || ""}</div>
      <div style="margin-top:3px;">${esc(log.narrative)}</div>
      ${log.outcome.highlight ? `<div class="small" style="color:var(--accent);margin-top:4px;">결정적 찰나: ${esc(log.outcome.highlight)}</div>` : ""}
    </div>
    ${buildBattleSceneBlockHtml(log)}
  `;

  openDetailModal("전투 연대기 전문", `${calName()} ${log.year}년 ${SEASONS[log.season] || ""} · ${log.type}`, bodyHtml);
}

function refreshOpenMatchModalIfNeeded(matchResult) {
  if (ui.activeMatchModal !== matchResult) return;
  const modal = document.getElementById("detail-modal");
  if (!modal?.classList.contains("open")) return;

  const narEl = document.getElementById("match-modal-narrative");
  if (narEl && matchResult.log?.narrative) {
    narEl.textContent = matchResult.log.narrative;
  }
  const hlEl = document.getElementById("match-modal-highlight");
  if (hlEl && matchResult.log?.outcome?.highlight) {
    hlEl.textContent = `결정적 찰나: ${matchResult.log.outcome.highlight}`;
    hlEl.style.display = "block";
  }
  const sceneWrap = document.getElementById("match-modal-scene-wrap");
  if (sceneWrap) {
    sceneWrap.innerHTML = buildBattleSceneBlockHtml(matchResult.log);
  }
}

function wrapSingleDuelAsMatchResult(duel, log, playerSectName, enemySectName, won) {
  const fIds = Object.keys(duel.powerSnapshot || {});
  const nameA = state.characters?.[fIds[0]] ? fullName(state.characters[fIds[0]]) : "선봉";
  const nameB = state.characters?.[fIds[1]] ? fullName(state.characters[fIds[1]]) : "적 선봉";
  return {
    ok: true,
    winnerSectName: won ? playerSectName : enemySectName,
    loserSectName: won ? enemySectName : playerSectName,
    log,
    matches: [{ matchNo: 1, fighterA: nameA, fighterB: nameB, ...duel }]
  };
}

async function runBattleSceneAI(matchResult, battleKind = "match") {
  if (!getApiKey() || !matchResult?.ok) return;
  const aiRes = await enrichSectMatchWithAI(state, matchResult, { battleKind });
  if (aiRes.ok) {
    showNotice(matchResult.log.narrative);
    saveState(state);
    renderAll();
    refreshOpenMatchModalIfNeeded(matchResult);
  }
}

// =========================================================
// 설정 모달 제어
// =========================================================
function openSettingsModal() {
  const ids = getModelIds();
  const apiKeyInput = document.getElementById("input-api-key");
  const modeSelect = document.getElementById("select-model-mode");
  const flashInput = document.getElementById("input-flash-model");
  const proInput = document.getElementById("input-pro-model");
  const statusEl = document.getElementById("api-status-text");

  if (apiKeyInput) apiKeyInput.value = getApiKey();
  if (modeSelect) modeSelect.value = getModelMode();
  if (flashInput) flashInput.value = ids.flash;
  if (proInput) proInput.value = ids.pro;
  if (statusEl) {
    statusEl.textContent = getApiKey() ? `설정됨 (${ids.flash} / ${ids.pro})` : "미설정 (오프라인 모드)";
  }

  document.getElementById("settings-modal").classList.add("open");
}

function closeSettingsModal() {
  document.getElementById("settings-modal").classList.remove("open");
}

async function handleFetchModels(btn) {
  const keyInput = document.getElementById("input-api-key")?.value?.trim() || "";
  const statusEl = document.getElementById("api-status-text");
  const flashInput = document.getElementById("input-flash-model");
  const proInput = document.getElementById("input-pro-model");
  const dataList = document.getElementById("available-models-list");

  if (!keyInput) {
    if (statusEl) statusEl.textContent = "먼저 API 키를 입력해 주세요.";
    return;
  }

  btn.disabled = true;
  if (statusEl) statusEl.textContent = "사용 가능한 최신 모델 조회 중...";

  const res = await fetchAvailableModels(keyInput);
  btn.disabled = false;

  if (!res.ok) {
    if (statusEl) statusEl.textContent = res.reason;
    showNotice(res.reason, true);
    return;
  }

  if (dataList) {
    dataList.innerHTML = res.models
      .map((m) => `<option value="${esc(m.id)}">${esc(m.displayName)}</option>`)
      .join("");
  }

  setApiKey(keyInput);
  const savedIds = setModelIds(res.recommended);
  if (flashInput) flashInput.value = savedIds.flash;
  if (proInput) proInput.value = savedIds.pro;

  if (statusEl) statusEl.textContent = `${res.models.length}종 조회 · 적용됨 (${savedIds.flash} / ${savedIds.pro})`;
  showNotice(`최신 Gemini 모델 자동 적용 완료: Flash=${savedIds.flash}, Pro=${savedIds.pro}`);
}

// =========================================================
// 전역 이벤트 위임
// =========================================================
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") {
    closeDetailModal();
    closeSettingsModal();
  }
});

document.addEventListener("click", async (e) => {
  if (e.target.id === "detail-modal") { closeDetailModal(); return; }
  if (e.target.id === "settings-modal") { closeSettingsModal(); return; }

  const tabBtn = e.target.closest("[data-tab]");
  if (tabBtn) {
    ui.activeTab = tabBtn.dataset.tab;
    renderAll();
    return;
  }

  const btn = e.target.closest("[data-action]");
  if (!btn) return;
  const action = btn.dataset.action;

  if (action === "next-turn") await advanceSeasons(1);
  else if (action === "skip-year") await advanceSeasons(4);
  else if (action === "skip-decade") await advanceSeasons(40);
  else if (action === "open-settings") openSettingsModal();
  else if (action === "close-settings") closeSettingsModal();
  else if (action === "close-detail") closeDetailModal();
  else if (action === "detail-back") navigateDetailBack();
  else if (action === "open-player-sect") openSectDetailModal(state.meta.playerSectId);
  else if (action === "open-char-detail") openCharacterDetailModal(btn.dataset.charId);
  else if (action === "open-sect-detail") openSectDetailModal(btn.dataset.sectId);
  else if (action === "open-art-detail") openArtDetailModal(btn.dataset.artId);
  else if (action === "open-log-scene") openSavedLogSceneModal(btn.dataset.logId);
  else if (action === "toggle-map-dip") {
    ui.showMapDiplomacy = !ui.showMapDiplomacy;
    renderAll();
  }

  // AI 초상세 사료 버튼 편찬 (문파 · 인물 · 무공)
  else if (action === "gen-sect-lore") {
    if (!getApiKey()) { showNotice("설정에서 Gemini API 키를 먼저 등록해 주세요.", true); return; }
    const sectId = btn.dataset.sectId;
    const res = await generateSectDetailWithAI(state, sectId);
    if (!res.ok) { showNotice(res.reason, true); return; }
    saveState(state);
    openSectDetailModal(sectId, { fromBack: true });
    showNotice(`문파 사료 및 외교 비사 편찬 완료 (${res.model}).`);
  } else if (action === "gen-char-lore") {
    if (!getApiKey()) { showNotice("설정에서 Gemini API 키를 먼저 등록해 주세요.", true); return; }
    const charId = btn.dataset.charId;
    const res = await generateCharacterDetailWithAI(state, charId);
    if (!res.ok) { showNotice(res.reason, true); return; }
    saveState(state);
    openCharacterDetailModal(charId, { fromBack: true });
    showNotice(`인물 열전 및 호오 관계 편찬 완료 (${res.model}).`);
  } else if (action === "gen-art-lore") {
    if (!getApiKey()) { showNotice("설정에서 Gemini API 키를 먼저 등록해 주세요.", true); return; }
    const artId = btn.dataset.artId;
    const res = await generateArtDetailWithAI(state, artId);
    if (!res.ok) { showNotice(res.reason, true); return; }
    saveState(state);
    openArtDetailModal(artId, { fromBack: true });
    showNotice(`심층 무학 해설서 편찬 완료 (${res.model}).`);
  }

  // 의뢰 · 입문생 · 포상 · 연단 · 영약 · 신물 · 유람/폐관/은거 · 후계
  else if (action === "dispatch-comm") {
    const commId = btn.dataset.commId;
    const charId = document.getElementById(`comm-char-${commId}`)?.value;
    const res = dispatchCommission(state, commId, charId);
    if (!res.ok) showNotice(res.reason, true);
    else {
      showNotice(res.log.narrative, !res.success);
      commitAndRender();
      if ((res.foundElixir || res.recoveredArt) && getApiKey()) {
        await enrichEventsWithAI(state, [res.log]);
        commitAndRender();
      }
    }
  } else if (action === "recruit-apprentice") {
    const res = recruitApprentice(state);
    showNotice(res.ok ? res.log.narrative : res.reason, !res.ok);
    if (res.ok) commitAndRender();
  } else if (action === "reward-disciple") {
    const res = rewardDisciple(state, btn.dataset.charId, 50);
    showNotice(res.ok ? `${res.charName}에게 은자 50냥을 포상했습니다 (충성도 ${res.loyaltyNow}).` : res.reason, !res.ok);
    if (res.ok) commitAndRender();
  } else if (action === "craft-pills") {
    const res = craftPills(state);
    showNotice(res.ok ? res.log.narrative : res.reason, !res.ok || !res.success);
    if (res.ok) commitAndRender();
  } else if (action === "consume-elixir") {
    const res = consumeElixir(state, btn.dataset.charId);
    showNotice(res.ok ? res.log.narrative : res.reason, !res.ok);
    if (res.ok) commitAndRender();
  } else if (action === "craft-relic") {
    const res = craftSectRelic(state);
    showNotice(res.ok ? res.log.narrative : res.reason, !res.ok);
    if (res.ok) {
      commitAndRender();
      if (getApiKey()) {
        await enrichEventsWithAI(state, [res.log]);
        commitAndRender();
      }
    }
  } else if (action === "start-roaming") {
    const res = startRoaming(state, btn.dataset.charId, 4);
    showNotice(res.ok ? `${res.charName}이(가) 1년간 강호 유람을 떠났습니다.` : res.reason, !res.ok);
    if (res.ok) commitAndRender();
  } else if (action === "start-seclusion") {
    const res = startSeclusion(state, btn.dataset.charId, 4);
    showNotice(res.ok ? `${res.charName}이(가) 1년간 폐관수련에 들었습니다.` : res.reason, !res.ok);
    if (res.ok) commitAndRender();
  } else if (action === "cancel-activity") {
    const res = cancelActivity(state, btn.dataset.charId);
    showNotice(res.ok ? `${res.charName}이(가) ${res.prev}을(를) 중단하고 복귀했습니다.` : res.reason, !res.ok);
    if (res.ok) commitAndRender();
  } else if (action === "retire-char") {
    const res = retireCharacter(state, btn.dataset.charId);
    showNotice(res.ok ? res.log.narrative : res.reason, !res.ok);
    if (res.ok) {
      if (res.triggeredSuccession) ui.activeTab = "overview";
      commitAndRender();
    }
  } else if (action === "resolve-succession") {
    const res = resolveSuccession(state, btn.dataset.charId);
    showNotice(res.ok ? res.log.narrative : res.reason, !res.ok);
    if (res.ok) {
      commitAndRender();
      if (getApiKey()) {
        await enrichEventsWithAI(state, [res.log]);
        commitAndRender();
      }
    }
  }

  // 외교 행동 (예물 · 혈맹 · 합동수련 · 산하 의탁 · 독립 · 중재)
  else if (action === "dip-gift") {
    const sid = btn.dataset.sectId;
    const res = sendDiplomaticGift(state, sid, 120);
    showNotice(res.ok ? `${res.targetName}에 예물을 보내 우호도가 +${res.gain}(현재 ${res.relationNow}) 올랐습니다.` : res.reason, !res.ok);
    if (res.ok) {
      commitAndRender();
      openSectDetailModal(sid, { fromBack: true });
    }
  } else if (action === "dip-alliance") {
    const sid = btn.dataset.sectId;
    const res = proposeAlliance(state, sid);
    showNotice(res.ok ? res.log.narrative : res.reason, !res.ok);
    if (res.ok) {
      commitAndRender();
      openSectDetailModal(sid, { fromBack: true });
      if (getApiKey()) {
        await enrichEventsWithAI(state, [res.log]);
        commitAndRender();
      }
    }
  } else if (action === "dip-joint") {
    const sid = btn.dataset.sectId;
    const res = requestJointTraining(state, sid);
    showNotice(res.ok ? res.log.narrative : res.reason, !res.ok);
    if (res.ok) {
      commitAndRender();
      openSectDetailModal(sid, { fromBack: true });
    }
  } else if (action === "dip-vassal") {
    const sid = btn.dataset.sectId;
    const res = requestVassalage(state, sid);
    showNotice(res.ok ? res.log.narrative : res.reason, !res.ok);
    if (res.ok) {
      commitAndRender();
      openSectDetailModal(sid, { fromBack: true });
    }
  } else if (action === "declare-independence") {
    const res = declareIndependence(state);
    showNotice(res.ok ? res.log.narrative : res.reason, !res.ok);
    if (res.ok) {
      commitAndRender();
      if (ui.currentDetail?.type === "sect") {
        openSectDetailModal(ui.currentDetail.id, { fromBack: true });
      }
    }
  } else if (action === "resolve-dip") {
    const res = resolveDiplomacyRequest(state, btn.dataset.choice);
    if (!res.ok) { showNotice(res.reason, true); return; }
    showNotice(res.reason || res.log?.narrative || "외교 사안을 처리했습니다.");
    commitAndRender();
    if (res.warResult?.ok) {
      openMatchResultModal(res.warResult, `강호 전면 혈전: ${res.warResult.winnerSectName} 승`);
      await runBattleSceneAI(res.warResult, "war");
    } else if (res.log && getApiKey()) {
      await enrichEventsWithAI(state, [res.log]);
      commitAndRender();
    }
  }

  // 비경 쟁탈전 · 문파 비무 · 위기 · 비무대회
  else if (action === "resolve-srealm") {
    const skip = btn.dataset.skip === "1";
    const fighterId = skip ? null : document.getElementById("srealm-fighter-select")?.value || null;
    const realmBefore = state.world.pendingSecretRealm;
    const res = resolveSecretRealm(state, { skip, playerCharId: fighterId });
    if (!res.ok) { showNotice(res.reason, true); return; }
    showNotice(res.log.narrative, !res.skipped && !res.won);
    commitAndRender();

    if (res.duel) {
      const pSect = getPlayerSect();
      const wrapped = wrapSingleDuelAsMatchResult(
        res.duel,
        res.log,
        pSect?.name || "본 문파",
        realmBefore?.rivalSectName || "경쟁 세력",
        res.won
      );
      openMatchResultModal(wrapped, `비경 쟁탈전 (${realmBefore?.title || "비경"}): ${res.won ? "승리" : "패배"}`);
      await runBattleSceneAI(wrapped, "secret_realm");
    }
  } else if (action === "sect-match") {
    const res = simulateSectMatch(state, state.meta.playerSectId, btn.dataset.sectId, { mode: "winner_stays" });
    if (!res.ok) { showNotice(res.reason, true); return; }
    showNotice(res.log.narrative);
    commitAndRender();
    openMatchResultModal(res);
    await runBattleSceneAI(res, "match");
  } else if (action === "crisis-action") {
    const crisisBefore = getCrisisSummary(state);
    const res = resolveCrisisAction(state, btn.dataset.type);
    if (!res.ok) { showNotice(res.reason, true); return; }
    const msg = res.endLog?.narrative || res.log?.narrative || res.matchResult?.log?.narrative || "위기 대응을 수행했습니다.";
    showNotice(msg, res.victory === false);
    commitAndRender();

    if (res.matchResult) {
      openMatchResultModal(res.matchResult, `천하 위기 최종 결전: ${res.matchResult.winnerSectName} 승`);
      await runBattleSceneAI(res.matchResult, "crisis");
    } else if (res.duel) {
      const pSect = getPlayerSect();
      const wrapped = wrapSingleDuelAsMatchResult(
        res.duel,
        res.log,
        pSect?.name || "본 문파",
        crisisBefore?.antagonistName || "적대 세력",
        res.victory
      );
      openMatchResultModal(wrapped, `위기 전선 선봉전: ${res.victory ? "격퇴 성공" : "후퇴"}`);
      await runBattleSceneAI(wrapped, "crisis");
    }

    if (res.endLog && getApiKey()) {
      await enrichEventsWithAI(state, [res.endLog]);
      commitAndRender();
    }
  } else if (action === "run-tournament") {
    const skip = btn.dataset.skip === "1";
    const fighterId = skip ? null : document.getElementById("tourney-fighter-select")?.value || null;
    const res = runTournament(state, { playerCharId: fighterId });
    if (!res.ok) { showNotice(res.reason, true); return; }
    showNotice(res.log.narrative);
    commitAndRender();
    if (getApiKey()) {
      await enrichEventsWithAI(state, [res.log]);
      commitAndRender();
    }
  }

  // 기존 내정 · 설정 · 저장
  else if (action === "save-api-settings") {
    setApiKey(document.getElementById("input-api-key")?.value || "");
    setModelMode(document.getElementById("select-model-mode")?.value || "auto");
    const savedIds = setModelIds({
      flash: document.getElementById("input-flash-model")?.value,
      pro: document.getElementById("input-pro-model")?.value
    });
    const statusEl = document.getElementById("api-status-text");
    if (statusEl) {
      statusEl.textContent = getApiKey() ? `저장 완료 (${savedIds.flash} / ${savedIds.pro})` : "키 제거됨 (오프라인 모드)";
    }
    showNotice("API 및 모델 설정이 저장되었습니다.");
  } else if (action === "fetch-models") {
    await handleFetchModels(btn);
  } else if (action === "export-save") {
    const res = exportStateToFile(state);
    showNotice(res.ok ? `세이브 파일 내보내기 완료: ${res.filename}` : res.reason, !res.ok);
  } else if (action === "import-save-trigger") {
    document.getElementById("input-import-file").click();
  } else if (action === "upgrade-facility") {
    const res = upgradeFacility(state, btn.dataset.key);
    showNotice(res.ok ? `${res.info.name} ${res.info.nextLevel}단계 증축 완료.` : res.reason, !res.ok);
    if (res.ok) commitAndRender();
  } else if (action === "recruit-wanderer") {
    const res = recruitWanderer(state, btn.dataset.charId, { silverOffer: Number(btn.dataset.offer) });
    if (!res.ok) showNotice(res.reason, true);
    else {
      showNotice(res.log.narrative, !res.success);
      commitAndRender();
      if (res.success && res.isGenius && getApiKey()) {
        await enrichEventsWithAI(state, [res.log]);
        commitAndRender();
      }
    }
  } else if (action === "treat-disciple") {
    const res = treatDisciple(state, btn.dataset.charId, { usePill: btn.dataset.pill === "1" });
    showNotice(
      res.ok ? `${res.charName} 치료 완료 (+${res.healed} HP${res.statusRestored ? ", 활동 복귀" : ""}).` : res.reason,
      !res.ok
    );
    if (res.ok) commitAndRender();
  } else if (action === "attempt-breakthrough") {
    const charId = btn.dataset.charId;
    const pillsUsed = ui.breakthroughPills[charId] ?? 0;
    const useElixir = Boolean(ui.breakthroughUseElixir[charId]);
    const res = attemptBreakthrough(state, charId, { pillsUsed, useElixir });
    if (!res.ok) showNotice(res.reason, true);
    else {
      ui.breakthroughUseElixir[charId] = false;
      showNotice(res.log.narrative, !res.success);
      commitAndRender();
      if (res.success && (res.supremeSect || res.log?.importance >= 3) && getApiKey()) {
        await enrichEventsWithAI(state, [res.log]);
        commitAndRender();
      }
    }
  } else if (action === "teach-art") {
    const charId = btn.dataset.charId;
    const sel = document.getElementById(`teach-select-${charId}`);
    const res = teachArtToDisciple(state, charId, sel?.value);
    showNotice(res.ok ? `${res.charName}에게 '${res.artName}' 전수 완료.` : res.reason, !res.ok);
    if (res.ok) commitAndRender();
  } else if (action === "filter-log") {
    ui.chronicleMinImp = Number(btn.dataset.imp) || 1;
    renderAll();
  }
});

document.addEventListener("change", async (e) => {
  const el = e.target;

  if (el.id === "input-import-file") {
    const file = el.files?.[0];
    el.value = "";
    if (!file) return;
    const res = await importStateFromFile(file, { autoSave: true });
    if (!res.ok) { showNotice(res.reason, true); return; }
    state = res.state;
    ensureCrisisState(state);
    if (!state.world.commissions?.length) refreshCommissions(state);
    closeSettingsModal();
    const warnText = res.warnings.length ? ` (${res.warnings[0]})` : "";
    showNotice(`세이브 복구 완료: ${calName()} ${state.meta.worldYear}년${warnText}`);
    renderAll();
    return;
  }

  if (el.dataset.filter && el.dataset.filter !== "keyword") {
    ui.compendiumFilter[el.dataset.filter] = el.value;
    renderAll();
    return;
  }

  const action = el.dataset.action;
  if (action === "change-policy") {
    const res = setSectPolicy(state, el.value);
    showNotice(res.ok ? `문파 방침이 '${res.policyName}'(으)로 변경되었습니다.` : res.reason, !res.ok);
    if (res.ok) commitAndRender();
  } else if (action === "change-focus") {
    ui.discipleFocus[el.dataset.charId] = el.value;
  } else if (action === "change-bt-pill") {
    ui.breakthroughPills[el.dataset.charId] = Number(el.value) || 0;
    renderAll();
  } else if (action === "toggle-bt-elixir") {
    ui.breakthroughUseElixir[el.dataset.charId] = Boolean(el.checked);
    renderAll();
  } else if (action === "assign-master") {
    const res = assignDirectMaster(state, el.dataset.charId, el.value || null);
    showNotice(res.ok ? `${res.charName}의 직속 사부가 ${res.masterName || "없음"}(으)로 설정되었습니다.` : res.reason, !res.ok);
    if (res.ok) commitAndRender();
  } else if (action === "assign-legacy") {
    const res = assignLegacyMentor(state, el.dataset.charId, el.value || null);
    showNotice(res.ok ? `${res.charName}의 유산 사부가 갱신되었습니다.` : res.reason, !res.ok);
    if (res.ok) commitAndRender();
  }
});

document.addEventListener("input", (e) => {
  if (e.target.dataset?.filter === "keyword") {
    ui.compendiumFilter.keyword = e.target.value;
    const tbody = document.getElementById("compendium-tbody");
    const countEl = document.getElementById("compendium-count");
    if (tbody) {
      const compendium = queryCompendium(state, ui.compendiumFilter);
      const total = Object.keys(state.characters || {}).length;
      tbody.innerHTML = buildCompendiumRowsHtml(compendium);
      if (countEl) {
        countEl.textContent = `인물록 (검색 ${compendium.length}명 / 전체 ${total}명)`;
      }
    }
  }
});

document.addEventListener("submit", async (e) => {
  if (e.target.id === "new-game-form") {
    e.preventDefault();
    const themeHint = document.getElementById("ng-theme-hint")?.value.trim() || "";
    const useAi = Boolean(document.getElementById("ng-use-ai")?.checked) && Boolean(getApiKey());
    const submitBtn = document.getElementById("btn-new-world");

    clearSavedState();
    state = createInitialState();
    ensureCrisisState(state);
    ui.activeTab = "overview";
    ui.lastEconomy = null;

    if (useAi) {
      if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.textContent = "API가 새 차원의 무림을 창조 중...";
      }
      const aiRes = await generateAlternateWorldWithAI({ themeHint });
      if (submitBtn) {
        submitBtn.disabled = false;
        submitBtn.textContent = "현재 기록 초기화 후 새 차원 개벽";
      }

      if (aiRes.ok && aiRes.blueprint) {
        applyWorldBlueprint(state, aiRes.blueprint);
        closeSettingsModal();
        const dim = state.world.dimension;
        showNotice(`'${dim.name}' 개벽 완료 (${aiRes.model}): ${dim.concept}`);
        commitAndRender();
        return;
      }
      showNotice(`AI 차원 창조 실패로 오프라인 랜덤 차원으로 시작합니다 (${aiRes.reason}).`, true);
    } else {
      const dim = state.world.dimension;
      showNotice(`'${dim.name}'(${dim.concept})의 역사가 초막에서 시작되었습니다.`);
    }

    closeSettingsModal();
    commitAndRender();
    return;
  }

  if (e.target.id === "create-art-form") {
    e.preventDefault();
    const creatorId = document.getElementById("cr-creator")?.value;
    const category = document.getElementById("cr-category")?.value;
    const keywords = document
      .getElementById("cr-keywords")
      .value.split(",")
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 4);
    const customName = document.getElementById("cr-name").value.trim();

    const preview = getCreationPreview(state, creatorId, { category });
    if (!preview.canCreate) { showNotice(preview.reason, true); return; }

    const res = createOriginalMartialArt(state, creatorId, { category, keywords, customName });
    if (!res.ok) { showNotice(res.reason, true); return; }

    const rivalNote =
      res.rivalCreations?.length > 0
        ? ` (경쟁 문파 ${res.rivalCreations.map((r) => `${r.sect.name} '${r.art.name}'`).join(", ")} 연쇄 창안)`
        : "";
    showNotice(`${res.log.narrative}${rivalNote}`, !res.success);
    commitAndRender();

    if (res.success && res.newArt && !customName && getApiKey()) {
      const aiRes = await enrichCreatedArtWithAI(state, res.newArt, res.log);
      if (aiRes.ok) {
        showNotice(`신규 1세대 독자 무공 '${aiRes.art.name}' 창안 완료.${rivalNote}`);
        commitAndRender();
      }
    }
    return;
  }

  if (e.target.id === "evolve-art-form") {
    e.preventDefault();
    const parentArtId = document.getElementById("ev-art")?.value;
    const creatorId = document.getElementById("ev-creator")?.value;
    const keywords = document
      .getElementById("ev-keywords")
      .value.split(",")
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 4);
    const customName = document.getElementById("ev-name").value.trim();

    const preview = getEvolutionPreview(state, parentArtId, creatorId);
    if (!preview.canEvolve) { showNotice(preview.reason, true); return; }

    const res = evolveMartialArt(state, parentArtId, creatorId, { keywords, customName });
    if (!res.ok) { showNotice(res.reason, true); return; }

    showNotice(res.log.narrative, !res.success);
    commitAndRender();

    if (res.success && res.newArt && !customName && getApiKey()) {
      const aiRes = await enrichEvolvedArtWithAI(state, res.newArt, res.log);
      if (aiRes.ok) {
        showNotice(`신규 진화 절학 '${aiRes.art.name}'이(가) 장경각에 등재되었습니다.`);
        commitAndRender();
      }
    }
  }
});

// 최초 화면 렌더링
renderAll();
if (initialLoad.warnings?.length) {
  showNotice(initialLoad.warnings[0]);
}
