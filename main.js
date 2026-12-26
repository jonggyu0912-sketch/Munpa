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
  MARTIAL_ART_CATEGORIES,
  treatDisciple,
  getRecruitCandidates,
  calculateRecruitChance,
  recruitWanderer,
  getFacilityUpgradeInfo,
  upgradeFacility,
  getEvolutionPreview,
  evolveMartialArt,
  getCreationPreview,
  createOriginalMartialArt,
  teachArtToDisciple,
  assignLegacyMentor,
  processPlayerSectTurn
} from "./sectActions.js";
import {
  ensureCrisisState,
  processWorldCrisesAndTournaments,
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

const TIER_REQUIREMENTS = {
  1: { score: 90,  rep: 45,  members: 4, longevity: 0,  fastLongevity: 0,  reqRank: 2 },
  2: { score: 260, rep: 190, members: 5, longevity: 20, fastLongevity: 7,  reqRank: 2 },
  3: { score: 560, rep: 480, members: 6, longevity: 38, fastLongevity: 14, reqRank: 4, reqEvolvedArt: true },
  4: { score: 960, rep: 920, members: 7, longevity: 58, fastLongevity: 22, reqRank: 5, reqMajorFeat: true }
};

const LOADING_TIPS = [
  "강호력 1~100년은 일류, 101~300년은 초절정, 301~500년은 현경까지 경지 상한이 점진적으로 개방됩니다.",
  "문파 위상보다 높은 경지에 도전하면 9:1 규칙으로 돌파 확률이 급감합니다. 시설과 명성을 쌓아 위상을 먼저 올리세요.",
  "불세출의 천재를 영입하면 수련 속도 2.4배, 문파 위상 쾌속 승급(존속 연수 단축) 특혜가 발동합니다.",
  "501년 이후 700년 주기로 자연경 대종사가 탄생하면 해당 문파는 '천하제일문파'로 추대됩니다.",
  "백지에서 1세대 독자 무공을 창안하면 강호의 경쟁 문파들도 자극을 받아 자파의 신공을 연쇄 창안합니다.",
  "일류 이상 고수가 타계하면 문파에 '선대 유산'이 남습니다. 제자에게 유산 사부를 배정해 돌파 확률을 높이세요.",
  "무공마다 상성 유리·불리 태그가 존재합니다. 비무 전에 상대 주력 무공의 상성을 확인하면 전세가 달라집니다.",
  "문파·인물·무공 상세 모달에서 [AI 상세 편찬] 버튼을 누르면 사료가 생성되어 세이브에 영구 저장됩니다."
];

// 앱 UI 상태
const ui = {
  activeTab: "overview",
  discipleFocus: {},
  breakthroughElixirs: {},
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
      ui.tipTimer = setInterval(showNextTip, 3800);
      overlay.classList.add("open");
    }
  } else {
    overlay.classList.remove("open");
    clearInterval(ui.tipTimer);
    ui.tipTimer = null;
  }
});

// =========================================================
// 유틸리티 · 이차원 라벨 · 클릭 링크 헬퍼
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

  const topRank = activeMembers.length
    ? Math.max(...activeMembers.map((m) => m.realm?.rankIndex ?? 0))
    : 0;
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
// 핵심 턴 진행 (1분기 / 1년 / 10년 + 대사건 자동 정지)
// =========================================================
const AUTO_STOP_EVENTS = new Set([
  "century_genius_born",
  "natural_realm_ascended",
  "supreme_sect_acclaimed"
]);

async function advanceSeasons(count = 1) {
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

    if (count > 1) {
      const special = turnEvents.find((e) => AUTO_STOP_EVENTS.has(e.type));
      if (special) {
        stopReason = special.narrative;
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

  const capText = capInfo.nextUnlockYear
    ? `경지 상한: ${capInfo.capName} (~${capInfo.nextUnlockYear - 1}년)`
    : "경지 상한: 자연경 개방";

  document.getElementById("hdr-sect-name").textContent =
    `${isPlayerSupreme ? "[천하제일문파] " : ""}${sect.name} (${displayOrg(sect.orgType)} · ${displayAlign(sect.alignment)})`;
  document.getElementById("hdr-world-meta").textContent =
    `${dimName()} | ${calName()} ${year}년 ${seasonText} | ${eraName} | ${regionName} · ${TIER_NAMES[sect.tier] || "초막"} | ${capText}`;

  const members = Object.values(state.characters || {}).filter(
    (c) => c.sectId === sect.id && c.status !== "dead"
  );
  const netText = ui.lastEconomy
    ? ` (${ui.lastEconomy.netSilver >= 0 ? "+" : ""}${fmt(ui.lastEconomy.netSilver)}/분기)`
    : "";

  document.getElementById("resource-strip").innerHTML = `
    <div class="stat-box"><span class="stat-label">은자</span><span class="stat-value">${fmt(sect.resources.silver)}냥<span class="small muted">${esc(netText)}</span></span></div>
    <div class="stat-box"><span class="stat-label">영약</span><span class="stat-value">${fmt(sect.resources.elixirs)}개</span></div>
    <div class="stat-box"><span class="stat-label">명성 / 역사 점수</span><span class="stat-value">${fmt(sect.resources.reputation)} / ${fmt(sect.historyScore)}</span></div>
    <div class="stat-box"><span class="stat-label">문도 / 소장 비급</span><span class="stat-value">${members.length}명 / ${sect.ownedArtIds.length}종</span></div>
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
// 탭 1: 문파 현황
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
    fastTrackNote = `<div class="small" style="color:#f6e2b3;margin-top:4px;">문하의 천재(${namesHtml})가 위상을 견인 중입니다. 존속 기한 대폭 단축, 연 최대 2단계 도약, 절학·공적 특혜가 적용됩니다.</div>`;
  } else if (prog.fastTrack) {
    statusBadge = `<span class="badge badge-accent">쾌속 승급 유지 중 (${calName()} ${prog.fastTrackUntil}년까지)</span>`;
    fastTrackNote = `<div class="small" style="color:var(--accent);margin-top:4px;">천재의 여광이 남아 있어 존속 기한 단축 및 절학 특혜가 유지됩니다.</div>`;
  }

  const ceilingLine = `<div class="small muted" style="margin-top:3px;">현재 위상 기본 지원 경지: <strong>${esc(REALM_NAMES[ceilingRank])}</strong> (초과 경지 돌파 시 9:1 규칙으로 확률 급감)</div>`;

  const demotionWarn =
    prog.lowActivityYears > 0 && !isPlayerSupreme
      ? `<div class="small" style="color:var(--danger);margin-top:6px;">위상 하락 경고: 후계 고수 부재 및 점수 미달 누적 ${prog.lowActivityYears}/12년 (12년 도달 시 위상 강등)</div>`
      : "";

  if (!nextName) {
    return `
      <section class="panel tier-panel ${prog.fastTrack || isPlayerSupreme ? "fast-track" : ""}">
        <div class="panel-head">
          <h2 class="panel-title">문파 위상: ${esc(curName)} (최고 위상 도달)</h2>
          ${statusBadge}
        </div>
        <div class="small muted">
          천하 공적 ${prog.ms.majorFeats || 0}회 | 최근 25년 최고 경지 ${esc(REALM_NAMES[prog.effectivePeakRank])} | 존속 ${prog.longevity}년
        </div>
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
    ? `<div class="small" style="color:var(--jade);margin-top:8px;font-weight:600;">모든 승급 조건을 충족했습니다. 다음 해 봄 정기 심사 시 '${esc(nextName)}'(으)로 위상이 격상됩니다.</div>`
    : "";

  return `
    <section class="panel tier-panel ${prog.fastTrack ? "fast-track" : ""}">
      <div class="panel-head">
        <div>
          <h2 class="panel-title">문파 위상 승급 심사: ${esc(curName)} → ${esc(nextName)} (${metCount}/${prog.checks.length})</h2>
        </div>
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
  const activeDisciples = Object.values(state.characters || {})
    .filter((c) => c.sectId === sect.id && c.status === "active")
    .sort((a, b) => calculateCombatPower(state, b).total - calculateCombatPower(state, a).total);

  let eventBannerHtml = renderSupremeSectBanner();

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
            군자금 지원 (${crisis.supportSilverCost}냥${crisis.supportElixirCost ? ` + 영약 ${crisis.supportElixirCost}` : ""})
          </button>
          <button class="btn-sm" data-action="crisis-action" data-type="fortify" ${crisis.actedThisTurn || crisis.fortified ? "disabled" : ""}>
            ${crisis.fortified ? "수성 정비 완료" : `문파 수성 (${crisis.fortifySilverCost}냥)`}
          </button>
        </div>
      </section>
    `;
  }

  if (pendingTourney) {
    const optionsHtml = activeDisciples
      .map((c) => {
        const pow = calculateCombatPower(state, c).total;
        return `<option value="${esc(c.id)}">${esc(fullName(c))} (${esc(REALM_NAMES[c.realm.rankIndex])} · 무력 ${fmt(pow)})</option>`;
      })
      .join("");

    eventBannerHtml += `
      <section class="panel tourney-panel">
        <div class="panel-head">
          <h2 class="panel-title">${esc(pendingTourney.title)} 개최 공고</h2>
          <span class="badge badge-accent">주최: ${sectLink(pendingTourney.hostSectId, pendingTourney.hostSectName, "link-btn-accent")}</span>
        </div>
        <p class="small muted" style="margin:0 0 8px;">우승 시 천하제일인 별호, 천하 공적 +1, 명성 90, 은자 450냥, 영약 3개를 획득합니다.</p>
        <div class="controls-inline">
          <select id="tourney-fighter-select">
            ${optionsHtml || `<option value="">출전 가능 제자 없음</option>`}
          </select>
          <button class="btn-primary btn-sm" data-action="run-tournament" data-skip="0" ${activeDisciples.length === 0 ? "disabled" : ""}>대표 출전</button>
          <button class="btn-sm" data-action="run-tournament" data-skip="1">불참 관전</button>
        </div>
      </section>
    `;
  }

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

  const candidates = getRecruitCandidates(state).slice(0, 8);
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
                  <span class="small muted">${getCharacterAge(state, c)}세 · ${esc(c.origin)}</span>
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
          <h2 class="panel-title">문파 시설 내정</h2>
          <span class="small muted">세대 ${sect.lineage.generationCount}대 · 개창 ${sect.foundedYear}년</span>
        </div>
        <div class="item-list">${facilityHtml}</div>
      </section>

      <section class="panel">
        <div class="panel-head">
          <h2 class="panel-title">재야 인재 초빙</h2>
          <span class="small muted">이름·비급 클릭 시 상세 정보 확인</span>
        </div>
        <div class="item-list">${recruitHtml}</div>
      </section>
    </div>
  `;
}

// =========================================================
// 탭 2: 제자 · 무공 (신규 1세대 무공 창안 + 기존 무공 개량)
// =========================================================
function renderDisciplesTab(sect) {
  const members = Object.values(state.characters || {})
    .filter((c) => c.sectId === sect.id && c.status !== "dead")
    .sort(
      (a, b) =>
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
      const pow = calculateCombatPower(state, c);
      const focus = ui.discipleFocus[c.id] || "balanced";
      const elixirs = ui.breakthroughElixirs[c.id] ?? 0;
      const bt = calculateBreakthroughChance(state, c, { elixirsUsed: elixirs });
      const learnedHtml = Object.entries(c.learnedArts || {})
        .filter(([id]) => Boolean(state.martialArts[id]))
        .map(([id, info]) => `${artLink(id, null, "link-btn-sub")}(${info.mastery}%)`)
        .join(", ");

      const unlearnedArts = ownedArts.filter((a) => !c.learnedArts?.[a.id]);
      const statusBadge =
        c.status === "injured"
          ? `<span class="badge badge-danger">부상</span>`
          : `<span class="badge badge-jade">활동</span>`;

      let breakthroughUi = "";
      let breakthroughWarnHtml = "";

      if (bt.canAttempt) {
        const tierMult = bt.breakdown?.tierMult ?? 1;
        const scarcityMult = bt.breakdown?.scarcityMult ?? 1;

        breakthroughUi = `
          <select data-action="change-bt-elixir" data-char-id="${esc(c.id)}">
            <option value="0" ${elixirs === 0 ? "selected" : ""}>영약 0개</option>
            <option value="1" ${elixirs === 1 ? "selected" : ""}>영약 1개</option>
            <option value="2" ${elixirs === 2 ? "selected" : ""}>영약 2개</option>
            <option value="3" ${elixirs === 3 ? "selected" : ""}>영약 3개</option>
          </select>
          <button class="btn-primary btn-sm" data-action="attempt-breakthrough" data-char-id="${esc(c.id)}">
            ${esc(bt.targetRankName)} 돌파 (${fmtPct(bt.chance)} / 내상 ${fmt(bt.qiDeviationRisk * 100)}%)
          </button>
          ${tierMult < 1 ? `<span class="badge badge-danger">위상 한계 초월 (×${fmt(tierMult, 2)})</span>` : ""}
        `;

        const warnParts = [];
        if (bt.tierWarning) warnParts.push(bt.tierWarning);
        if (scarcityMult < 1) {
          warnParts.push(`천하 현역 고수 포화로 희소성 감쇠(×${fmt(scarcityMult, 2)}) 적용 중`);
        }
        if (warnParts.length > 0) {
          breakthroughWarnHtml = `<div class="warn-note">${esc(warnParts.join(" | "))}</div>`;
        }
      } else if ((c.realm?.exp ?? 0) >= 100 && (c.realm?.rankIndex ?? 0) < REALM_NAMES.length - 1 && bt.reason) {
        breakthroughUi = `<span class="lock-note">돌파 제한: ${esc(bt.reason)}</span>`;
      }

      return `
        <div class="item-card ${genius ? "genius-card" : ""}">
          <div class="row">
            <div>
              ${charLink(c.id)}
              ${getTalentBadgeHtml(c)}
              ${c.title ? `<span class="badge badge-accent">${esc(c.title)}</span>` : ""}
              <span class="badge">${esc(c.role)}</span>
              <span class="badge">${esc(REALM_NAMES[c.realm.rankIndex])} (${fmt(c.realm.exp)}%)</span>
              ${statusBadge}
            </div>
            <span class="small">전투력 <strong>${fmt(pow.total, 1)}</strong> · ${getCharacterAge(state, c)}세</span>
          </div>

          <div class="small muted" style="margin-top:4px;">
            HP ${c.stats.hp}/${c.stats.maxHp} | 근골 ${c.stats.physique} · 오성 ${c.stats.insight} · 심성 ${c.stats.mind} | 주력: ${learnedHtml || "없음"}
          </div>

          <div class="controls-inline">
            <select data-action="change-focus" data-char-id="${esc(c.id)}">
              <option value="balanced" ${focus === "balanced" ? "selected" : ""}>균형 수련</option>
              <option value="realm" ${focus === "realm" ? "selected" : ""}>경지 집중</option>
              <option value="art" ${focus === "art" ? "selected" : ""}>초식 집중</option>
            </select>

            ${
              sectLegacies.length > 0
                ? `<select data-action="assign-legacy" data-char-id="${esc(c.id)}">
                     <option value="">유산 사부 없음</option>
                     ${sectLegacies
                       .map((l) => {
                         const src = state.characters[l.sourceCharId];
                         const label = `${src ? fullName(src) : "선대"} (${l.bonus.specialtyCategory} +${fmt(l.bonus.breakthroughRateAdd * 100, 1)}%)`;
                         return `<option value="${esc(l.id)}" ${c.mentorLegacyId === l.id ? "selected" : ""}>${esc(label)}</option>`;
                       })
                       .join("")}
                   </select>`
                : ""
            }

            ${
              c.stats.hp < c.stats.maxHp || c.status === "injured"
                ? `<button class="btn-sm" data-action="treat-disciple" data-char-id="${esc(c.id)}" data-elixir="0">치료 (60냥)</button>
                   <button class="btn-sm" data-action="treat-disciple" data-char-id="${esc(c.id)}" data-elixir="1">영약 치료 (30냥+영약1)</button>`
                : ""
            }

            ${breakthroughUi}

            ${
              unlearnedArts.length > 0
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
      return `
        <div class="item-card">
          <div class="row">
            <div>
              ${artLink(a.id)}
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
    `문파 위상 지원: ${REALM_NAMES[sectCeiling]} (초과 시 9:1 감쇠)` +
    (state.meta.worldYear >= 501 ? ` | 자연경 관문: ${naturalGate.open ? "개방 중" : "봉인 중"}` : "");

  return `
    <section class="panel">
      <div class="panel-head">
        <div>
          <h2 class="panel-title">본 문파 제자 및 유산 전승 (${members.length}명)</h2>
          <div class="small muted" style="margin-top:2px;">${esc(realmPolicySummary)}</div>
        </div>
        <span class="small muted">선대 유산: ${sectLegacies.length}건</span>
      </div>
      <div class="item-list">${memberCards || `<div class="small muted">생존 문도가 없습니다.</div>`}</div>
    </section>

    <section class="panel">
      <div class="panel-head">
        <h2 class="panel-title">장경각 소장 비급 (${ownedArts.length}종)</h2>
        <span class="small muted">비급명 클릭 시 초식·계보·AI 상세 해설 확인</span>
      </div>
      <div class="item-list">${artCards}</div>
    </section>

    <div class="grid-2">
      <section class="panel">
        <div class="panel-head">
          <h2 class="panel-title">신규 무공 창안 (1세대 원전)</h2>
          <span class="small muted">일류+ · 창안 시 타 문파도 연쇄 창안</span>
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
// 탭 3: 강호 · 인물록 (SVG 고지도형 여지도 + 전 문파 마커 클릭)
// =========================================================
function renderParchmentMapHtml(activeSects, sup) {
  const regions = state.world.regions || {};

  // 지역별 활성 문파 그룹화 (같은 지역에 여러 문파가 생겨도 겹치지 않게 원형 분산 배치)
  const sectsByRegion = {};
  for (const s of activeSects) {
    if (!sectsByRegion[s.regionId]) sectsByRegion[s.regionId] = [];
    sectsByRegion[s.regionId].push(s);
  }

  const regionLabelsHtml = Object.entries(regions)
    .map(([, reg]) => {
      return `<div class="map-region-label" style="left:${reg.x}%;top:${Math.max(8, reg.y - 6)}%;">${esc(reg.name)}</div>`;
    })
    .join("");

  const offsets = [
    [0, 3],
    [-9, 7],
    [9, 7],
    [-9, -3],
    [9, -3],
    [0, 11]
  ];

  const sectMarkersHtml = Object.entries(sectsByRegion)
    .flatMap(([regionId, list]) => {
      const reg = regions[regionId];
      if (!reg) return [];
      return list.slice(0, 6).map((s, idx) => {
        const [dx, dy] = offsets[idx % offsets.length];
        const left = Math.max(8, Math.min(92, reg.x + dx));
        const top = Math.max(12, Math.min(90, reg.y + dy));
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
        <!-- 대륙 외곽선 및 내륙 지형 -->
        <path d="M90,175 Q175,85 335,102 Q480,68 645,95 Q815,112 910,205 Q940,320 865,425 Q745,510 560,492 Q365,515 215,435 Q85,365 90,175 Z"
              fill="url(#landGrad)" stroke="#4a4334" stroke-width="2" />
        <path d="M150,200 Q285,135 450,155 Q650,130 820,235 Q850,350 755,425 Q545,465 310,410 Q155,355 150,200 Z"
              fill="none" stroke="rgba(197,159,89,0.14)" stroke-width="1.2" stroke-dasharray="6 5" />
        <!-- 주요 대하(강줄기) 2개 -->
        <path d="M155,215 Q325,245 485,220 T845,255" fill="none" stroke="rgba(93,155,217,0.34)" stroke-width="4" stroke-linecap="round" />
        <path d="M210,365 Q410,325 585,372 T835,345" fill="none" stroke="rgba(93,155,217,0.28)" stroke-width="3.2" stroke-linecap="round" />
        <!-- 산맥 능선 -->
        <g fill="none" stroke="rgba(197,159,89,0.26)" stroke-width="1.6" stroke-linejoin="round">
          <polyline points="230,180 250,155 270,180 290,158 310,182" />
          <polyline points="560,152 580,128 602,154 624,132 646,156" />
          <polyline points="355,310 375,284 398,312 420,288 442,314" />
          <polyline points="670,395 692,370 714,398 736,374 758,400" />
        </g>
        <!-- 고지도 방위표 -->
        <g transform="translate(928,62)" stroke="rgba(197,159,89,0.45)" stroke-width="1.2" fill="none">
          <circle cx="0" cy="0" r="22" />
          <line x1="0" y1="-26" x2="0" y2="26" />
          <line x1="-26" y1="0" x2="26" y2="0" />
          <polygon points="0,-22 -4,-8 4,-8" fill="rgba(197,159,89,0.65)" />
        </g>
      </svg>
      ${regionLabelsHtml}
      ${sectMarkersHtml}
    </div>
    <div class="map-legend">
      <span><i class="legend-dot" style="background:#c59f59;"></i>본 문파 / 천하제일문파</span>
      <span><i class="legend-dot" style="background:#5d9bd9;"></i>일반 세력</span>
      <span><i class="legend-dot" style="background:#d95d5d;"></i>이단·교단</span>
      <span>문파 마커를 클릭하면 상세 사료로 이동합니다.</span>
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
      const statusText = item.isAlive ? (item.status === "injured" ? "부상" : "생존") : `사망(${item.deathYear}년)`;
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

  const sectRows = activeSects
    .map((s) => {
      const regName = state.world.regions[s.regionId]?.name || "-";
      const leader = s.leaderId ? state.characters[s.leaderId] : null;
      const activeList = Object.values(state.characters || {}).filter((c) => c.sectId === s.id && c.status === "active");
      const hasGenius = activeList.some((c) => isCenturyGenius(c));
      const fastTrack = hasGenius || state.meta.worldYear <= (s.milestones?.geniusFastTrackUntil || 0);
      const isSup = Boolean(sup && sup.sectId === s.id);
      const rel = s.isPlayer ? "-" : fmt(playerSect.relations?.[s.id] || 0);

      const tierExtra = [
        isSup ? `<span class="badge badge-supreme">천하제일문파</span>` : "",
        hasGenius ? `<span class="badge badge-genius">천재 보유</span>` : fastTrack ? `<span class="badge badge-accent">쾌속</span>` : ""
      ]
        .filter(Boolean)
        .join("");

      return `
        <tr>
          <td>
            <div class="cell-inline">
              ${sectLink(s.id)}
              ${s.isPlayer ? `<span class="badge badge-accent">본문</span>` : ""}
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
              ${
                leader
                  ? `${charLink(leader.id)} <span class="small muted">(${esc(REALM_NAMES[leader.realm.rankIndex])})</span>`
                  : "공석"
              }
            </div>
          </td>
          <td>${activeList.length}명</td>
          <td>${fmt(s.historyScore)}</td>
          <td>${rel}</td>
          <td>
            ${
              s.isPlayer
                ? `<span class="small muted">-</span>`
                : `<button class="btn-sm" data-action="sect-match" data-sect-id="${esc(s.id)}">문파 비무</button>`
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
        <span class="small muted">활성 세력 ${activeSects.length}곳 표시 중</span>
      </div>
      ${renderParchmentMapHtml(activeSects, sup)}
    </section>

    <section class="panel">
      <div class="panel-head">
        <h2 class="panel-title">천하 질서 · 동적 호칭</h2>
        <span class="small muted">${esc(state.world.era.name)} · 상한 ${esc(capInfo.capName)}</span>
      </div>
      <div class="item-list">${ordersHtml}</div>
    </section>

    <section class="panel">
      <div class="panel-head">
        <h2 class="panel-title">천하 세력 현황 및 문파 비무</h2>
        <span class="small muted">세력명·수장 클릭 시 상세 정보 열람</span>
      </div>
      <div class="table-wrap">
        <table>
          <thead>
            <tr><th>세력명</th><th>유형·성향</th><th>거점</th><th>위상</th><th>현임 수장</th><th>활동</th><th>역사점수</th><th>우호</th><th>행동</th></tr>
          </thead>
          <tbody>${sectRows}</tbody>
        </table>
      </div>
    </section>

    <section class="panel">
      <div class="panel-head">
        <h2 class="panel-title" id="compendium-count">인물록 (검색 ${compendium.length}명 / 전체 ${opts.counts.total}명)</h2>
        <span class="small muted">생존 ${opts.counts.alive} · 사망 ${opts.counts.dead} · 절정+ ${opts.counts.peakMasters} · 불세출의 천재 ${geniusTotal}명</span>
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
// 탭 4: 연대기 로그
// =========================================================
function buildLogRefChipsHtml(refs) {
  if (!refs) return "";
  const chips = [];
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
          ${buildLogRefChipsHtml(l.refs)}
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
// 공용 상세 모달 제어 + 버튼 호출(On-Demand) AI 상세 편찬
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
// 상세 모달 1: 인물 상세 (+ AI 열전 편찬 버튼)
// ---------------------------------------------------------
function openCharacterDetailModal(charId, options = {}) {
  const c = state.characters?.[charId];
  if (!c) return;

  pushDetailNavigation("char", charId, options.fromBack);

  const genius = isCenturyGenius(c);
  const sect = c.sectId ? state.sects?.[c.sectId] : null;
  const sectLabel = sect
    ? `${sect.name}${sect.status === "extinct" ? " (멸문)" : ""}`
    : "무소속 재야";
  const age = getCharacterAge(state, c);
  const realmName = REALM_NAMES[c.realm?.rankIndex ?? 0] || "삼류";
  const eff = getEffectiveStats(state, c);
  const pow = calculateCombatPower(state, c);

  const statusLabel =
    c.status === "dead"
      ? `사망 (${calName()} ${c.timeline?.deathYear ?? "?"}년 · 향년 ${age}세)`
      : c.status === "injured"
        ? `부상 (${age}세)`
        : `생존 활동 (${age}세)`;

  const birthText =
    c.timeline?.birthYear <= 0
      ? `개벽 전 ${Math.abs(c.timeline.birthYear) + 1}년생`
      : `${calName()} ${c.timeline?.birthYear}년생`;

  const dl = c.detailedLore;
  const loreSectionHtml = dl
    ? `
      <div class="lore-box">
        <div class="row" style="margin-bottom:6px;">
          <strong class="small" style="color:var(--accent);">인물 열전 (AI 사료 · ${calName()} ${dl.generatedAtYear || 1}년 편찬)</strong>
          <button class="btn-sm" data-action="gen-char-lore" data-char-id="${esc(c.id)}">재편찬</button>
        </div>
        ${dl.appearance ? `<div class="lore-field"><div class="lore-label">외모 · 기풍 · 병기</div><div class="small">${esc(dl.appearance)}</div></div>` : ""}
        ${dl.temperament ? `<div class="lore-field"><div class="lore-label">성품 · 언행</div><div class="small">${esc(dl.temperament)}</div></div>` : ""}
        ${dl.martialPhilosophy ? `<div class="lore-field"><div class="lore-label">무학관 · 전투 스타일</div><div class="small">${esc(dl.martialPhilosophy)}</div></div>` : ""}
        ${dl.anecdote ? `<div class="lore-field"><div class="lore-label">강호 일화</div><div class="small">${esc(dl.anecdote)}</div></div>` : ""}
        ${dl.flaw ? `<div class="lore-field"><div class="lore-label">인간적 결함 · 약점</div><div class="small">${esc(dl.flaw)}</div></div>` : ""}
      </div>
    `
    : `
      <div class="controls-inline" style="margin:8px 0 10px;">
        <button class="btn-primary btn-sm" data-action="gen-char-lore" data-char-id="${esc(c.id)}">AI 인물 열전 상세 편찬</button>
        <span class="small muted">외모, 무학관, 대표 일화, 결함을 생성해 영구 저장합니다.</span>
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
          const counters = (art.combat?.counterTags || []).join(", ");
          const weaks = (art.combat?.weakTags || []).join(", ");
          return `
            <div class="item-card">
              <div class="row">
                <div>
                  ${artLink(art.id)}
                  ${info.equipped ? `<span class="badge badge-jade">장착 중</span>` : `<span class="badge">보유</span>`}
                  <span class="badge badge-accent">${esc(REALM_NAMES[art.rankIndex])}</span>
                  <span class="badge">${esc(art.category)} · ${art.evolution?.generation || 1}세대</span>
                </div>
                <span class="small">숙련 <strong>${fmt(info.mastery)}%</strong> · 위력 x${fmt(art.combat?.powerCoef, 2)}</span>
              </div>
              ${art.lore?.summary ? `<div class="small" style="margin-top:4px;">${esc(art.lore.summary)}</div>` : ""}
              <div class="small muted" style="margin-top:3px;">
                초식: ${esc(moves || "미상")}
                ${counters ? ` | 유리: ${esc(counters)}` : ""}
                ${weaks ? ` | 불리: ${esc(weaks)}` : ""}
              </div>
            </div>
          `;
        })
        .join("")
    : `<div class="small muted">습득한 무공이 없습니다.</div>`;

  const mentorLegacy = c.mentorLegacyId ? state.legacies?.[c.mentorLegacyId] : null;
  const ownLegacy = Object.values(state.legacies || {}).find((l) => l.sourceCharId === c.id);
  let legacyNoteHtml = "";

  if (genius) {
    legacyNoteHtml += `
      <div class="item-card genius-card" style="margin-bottom:8px;">
        <div class="small" style="color:#f6e2b3;">
          <strong>불세출의 천재 특권:</strong> 수련 속도 2.4배 · 경지 돌파 보정 · 위상 초월 페널티 완화 · 소속 문파 쾌속 승급 견인
        </div>
      </div>
    `;
  }
  if (mentorLegacy) {
    legacyNoteHtml += `
      <div class="item-card" style="margin-bottom:8px;">
        <div class="small"><strong>전승 사부 유산:</strong> ${charLink(mentorLegacy.sourceCharId, null, "link-btn-accent")} (${esc(mentorLegacy.bonus.specialtyCategory)} 특화 · 오성 +${mentorLegacy.bonus.insightAdd} · 돌파 +${fmt(mentorLegacy.bonus.breakthroughRateAdd * 100, 1)}%)</div>
      </div>
    `;
  }
  if (ownLegacy) {
    legacyNoteHtml += `
      <div class="item-card" style="margin-bottom:8px;">
        <div class="small"><strong>후대에 남긴 유산:</strong> ${esc(ownLegacy.summary)} (${esc(ownLegacy.bonus.specialtyCategory)} · 돌파 +${fmt(ownLegacy.bonus.breakthroughRateAdd * 100, 1)}%)</div>
      </div>
    `;
  }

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
      출신: ${esc(c.origin)} | ${esc(birthText)}${c.timeline?.joinYear ? ` | 입문 ${calName()} ${c.timeline.joinYear}년` : ""} | 야망 ${c.ambition}
    </div>
    <div class="controls-inline" style="margin-top:6px;">
      ${c.realm?.rankIndex === 7 ? `<span class="badge badge-supreme">자연경 대종사</span>` : ""}
      ${getTalentBadgeHtml(c)}
      ${(c.traits || []).map((t) => `<span class="badge">${esc(t)}</span>`).join("")}
    </div>

    ${loreSectionHtml}

    <div class="kv-grid">
      <div class="kv-item"><span class="stat-label">경지 / 경험치</span><strong>${esc(realmName)} (${fmt(c.realm?.exp)}%)</strong></div>
      <div class="kv-item"><span class="stat-label">총 전투력</span><strong>${fmt(pow.total, 1)}</strong></div>
      <div class="kv-item"><span class="stat-label">체력</span><strong>${c.stats.hp} / ${c.stats.maxHp}</strong></div>
      <div class="kv-item"><span class="stat-label">근골 / 오성 / 심성</span><strong>${eff.physique} / ${eff.insight}${eff.legacyInsightAdd ? `(+${eff.legacyInsightAdd})` : ""} / ${eff.mind}</strong></div>
    </div>

    ${legacyNoteHtml}

    <div class="panel-title" style="margin:12px 0 6px;">장착 및 습득 무공 (${artEntries.length}종)</div>
    <div class="item-list">${artsHtml}</div>

    <hr class="divider" />

    <div class="panel-title" style="margin:0 0 8px;">개인 연표 (${historyLogs.length}건)</div>
    <div class="item-list">${historyHtml}</div>
  `;

  openDetailModal(titleText, subtitleText, bodyHtml);
}

// ---------------------------------------------------------
// 상세 모달 2: 문파 상세 (+ AI 사료 편찬 버튼)
// ---------------------------------------------------------
function openSectDetailModal(sectId, options = {}) {
  const s = state.sects?.[sectId];
  if (!s) return;

  pushDetailNavigation("sect", sectId, options.fromBack);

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
  const hasGenius = livingMembers.some((c) => isCenturyGenius(c));
  const fastTrack = hasGenius || state.meta.worldYear <= (ms.geniusFastTrackUntil || 0);

  const belongedOrders = (state.world?.namedOrders || [])
    .filter((o) => Array.isArray(o.memberSectIds) && o.memberSectIds.includes(s.id))
    .map((o) => o.title);

  const dl = s.detailedLore;
  const loreSectionHtml = dl
    ? `
      <div class="lore-box">
        <div class="row" style="margin-bottom:6px;">
          <strong class="small" style="color:var(--accent);">문파 사료 (AI 편찬 · ${calName()} ${dl.generatedAtYear || 1}년)</strong>
          <button class="btn-sm" data-action="gen-sect-lore" data-sect-id="${esc(s.id)}">재편찬</button>
        </div>
        ${dl.motto ? `<div class="lore-field"><div class="lore-label">문파 기풍 · 가훈</div><div class="small">${esc(dl.motto)}</div></div>` : ""}
        ${dl.sanctuary ? `<div class="lore-field"><div class="lore-label">본산 지형 · 산문</div><div class="small">${esc(dl.sanctuary)}</div></div>` : ""}
        ${dl.emblem ? `<div class="lore-field"><div class="lore-label">상징 문양 · 복식</div><div class="small">${esc(dl.emblem)}</div></div>` : ""}
        ${dl.rules?.length ? `<div class="lore-field"><div class="lore-label">문규 · 계율</div><div class="small">${dl.rules.map((r, i) => `${i + 1}. ${esc(r)}`).join("<br>")}</div></div>` : ""}
        ${dl.originStory ? `<div class="lore-field"><div class="lore-label">개창 비화</div><div class="small">${esc(dl.originStory)}</div></div>` : ""}
        ${dl.reputationNote ? `<div class="lore-field"><div class="lore-label">강호의 평가</div><div class="small">${esc(dl.reputationNote)}</div></div>` : ""}
      </div>
    `
    : `
      <div class="controls-inline" style="margin:8px 0 10px;">
        <button class="btn-primary btn-sm" data-action="gen-sect-lore" data-sect-id="${esc(s.id)}">AI 문파 사료 상세 편찬</button>
        <span class="small muted">기풍, 산문 묘사, 문양, 문규, 개창 비화를 생성해 영구 저장합니다.</span>
      </div>
    `;

  const relEntries = Object.entries(s.relations || {})
    .filter(([otherId]) => Boolean(state.sects?.[otherId]))
    .sort((a, b) => b[1] - a[1]);

  const relHtml = relEntries.length
    ? relEntries
        .map(([otherId, score]) => {
          const badgeCls = score >= 25 ? "badge-jade" : score <= -25 ? "badge-danger" : "";
          return `<span class="badge ${badgeCls}">${sectLink(otherId, null, "link-btn-sub")} ${score > 0 ? `+${score}` : score}</span>`;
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
                </div>
                <span class="small">무력 <strong>${fmt(pow, 1)}</strong> · ${getCharacterAge(state, c)}세</span>
              </div>
              <div class="small muted" style="margin-top:3px;">
                주력 무공: ${primaryArt ? artLink(primaryArt.id, primaryArt.name, "link-btn-sub") : "없음"}
                ${c.status === "injured" ? " | 부상 중" : ""}
              </div>
            </div>
          `;
        })
        .join("")
    : `<div class="small muted">현재 생존한 활동 문도가 없습니다.</div>`;

  const artsHtml = ownedArts.length
    ? ownedArts
        .map(
          (a) => `
            <div class="item-card">
              <div class="row">
                <div>
                  ${artLink(a.id)}
                  <span class="badge badge-accent">${esc(REALM_NAMES[a.rankIndex])}</span>
                  <span class="badge">${esc(a.category)} · ${a.evolution?.generation || 1}세대</span>
                </div>
                <span class="small muted">위력 x${fmt(a.combat?.powerCoef, 2)}</span>
              </div>
              ${a.lore?.summary ? `<div class="small muted" style="margin-top:3px;">${esc(a.lore.summary)}</div>` : ""}
            </div>
          `
        )
        .join("")
    : `<div class="small muted">소장 중인 비급이 없습니다.</div>`;

  const legaciesHtml = legacies.length
    ? legacies
        .map(
          (l) => `
            <div class="item-card">
              <div class="small">
                <strong>${charLink(l.sourceCharId)}</strong> (${esc(l.bonus.specialtyCategory)} 특화 · 오성 +${l.bonus.insightAdd} · 돌파 +${fmt(l.bonus.breakthroughRateAdd * 100, 1)}%)
              </div>
              <div class="small muted" style="margin-top:2px;">${esc(l.summary)}</div>
            </div>
          `
        )
        .join("")
    : `<div class="small muted">축적된 선대 유산이 없습니다.</div>`;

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

  const fac = s.facilities || {};
  const facText = `연무장 Lv.${fac.trainingGround || 0} · 장경각 Lv.${fac.library || 0} · 약방 Lv.${fac.apothecary || 0} · 표국 Lv.${fac.escortAgency || 0}`;

  const badgesHtml = [
    isSupreme ? `<span class="badge badge-supreme">천하제일문파</span>` : "",
    s.isPlayer ? `<span class="badge badge-accent">본 문파</span>` : "",
    s.status === "extinct" ? `<span class="badge badge-danger">멸문 (${s.extinctYear}년)</span>` : `<span class="badge badge-jade">활성</span>`,
    hasGenius ? `<span class="badge badge-genius">천재 보유</span>` : fastTrack ? `<span class="badge badge-accent">쾌속 승급</span>` : "",
    ...belongedOrders.map((o) => `<span class="badge badge-info">${esc(o)}</span>`)
  ]
    .filter(Boolean)
    .join(" ");

  const actionRow =
    !s.isPlayer && s.status === "active"
      ? `<div class="controls-inline" style="margin-bottom:8px;"><button class="btn-primary btn-sm" data-action="sect-match" data-sect-id="${esc(s.id)}">이 문파에 비무 신청 (3인 연승전)</button></div>`
      : "";

  const subtitleText = `${displayOrg(s.orgType)} · ${displayAlign(s.alignment)} · ${regName} · ${tierName} (지원 경지 ${REALM_NAMES[ceilingRank]})`;

  const bodyHtml = `
    <div class="controls-inline" style="margin-top:0;margin-bottom:8px;">${badgesHtml}</div>
    ${actionRow}
    <div class="small muted">
      개창: ${esc(calName())} ${s.foundedYear}년 (${longevity}년 존속 · 제${s.lineage?.generationCount || 1}대) |
      개파조사: ${s.lineage?.founderId ? charLink(s.lineage.founderId, null, "link-btn-accent") : "미상"} |
      현임 수장: ${s.leaderId ? charLink(s.leaderId) : "공석"}
      ${s.lineage?.parentSectId ? ` | 모문파: ${sectLink(s.lineage.parentSectId, null, "link-btn-sub")}` : ""}
    </div>
    <div class="small muted" style="margin-top:3px;">시설: ${esc(facText)}</div>

    ${loreSectionHtml}

    <div class="kv-grid">
      <div class="kv-item"><span class="stat-label">위상 / 지원 경지</span><strong>${esc(tierName)} (${esc(REALM_NAMES[ceilingRank])})</strong></div>
      <div class="kv-item"><span class="stat-label">역사 점수 / 명성</span><strong>${fmt(s.historyScore)} / ${fmt(s.resources?.reputation)}</strong></div>
      <div class="kv-item"><span class="stat-label">천하 공적 / 역대 최고</span><strong>${ms.majorFeats || 0}회 / ${esc(REALM_NAMES[ms.peakRankAchieved || 0])}</strong></div>
      <div class="kv-item"><span class="stat-label">문도 / 비급 / 유산</span><strong>${livingMembers.length}명 / ${ownedArts.length}종 / ${legacies.length}건</strong></div>
    </div>

    <div class="small" style="margin-bottom:10px;"><strong>외교 관계:</strong> ${relHtml}</div>

    <div class="panel-title" style="margin:12px 0 6px;">생존 문도 (${livingMembers.length}명)</div>
    <div class="item-list">${membersHtml}</div>

    <hr class="divider" />

    <div class="panel-title" style="margin:0 0 6px;">소장 비급 (${ownedArts.length}종)</div>
    <div class="item-list">${artsHtml}</div>

    <hr class="divider" />

    <div class="panel-title" style="margin:0 0 6px;">선대 유산 (${legacies.length}건)</div>
    <div class="item-list">${legaciesHtml}</div>

    <hr class="divider" />

    <div class="panel-title" style="margin:0 0 8px;">문파 연혁 (${historyLogs.length}건)</div>
    <div class="item-list">${historyHtml}</div>
  `;

  openDetailModal(s.name, subtitleText, bodyHtml);
}

// ---------------------------------------------------------
// 상세 모달 3: 무공 상세 (+ AI 무학 해설서 편찬 버튼)
// ---------------------------------------------------------
function openArtDetailModal(artId, options = {}) {
  const a = state.martialArts?.[artId];
  if (!a) return;

  pushDetailNavigation("art", artId, options.fromBack);

  const realmName = REALM_NAMES[a.rankIndex ?? 0] || "삼류";
  const gen = a.evolution?.generation || 1;
  const parentArt = a.evolution?.parentArtId ? state.martialArts?.[a.evolution.parentArtId] : null;
  const childArts = Object.values(state.martialArts || {}).filter(
    (other) => other.evolution?.parentArtId === a.id
  );

  const holdingSects = Object.values(state.sects || {}).filter(
    (s) => Array.isArray(s.ownedArtIds) && s.ownedArtIds.includes(a.id)
  );

  const learners = Object.values(state.characters || {})
    .filter((c) => Boolean(c.learnedArts?.[a.id]))
    .sort(
      (aChar, bChar) =>
        Number(bChar.status !== "dead") - Number(aChar.status !== "dead") ||
        (bChar.learnedArts[a.id]?.mastery || 0) - (aChar.learnedArts[a.id]?.mastery || 0) ||
        bChar.realm.rankIndex - aChar.realm.rankIndex
    );

  const artHistory = (state.chronicle || [])
    .filter((l) => Array.isArray(l.refs?.artIds) && l.refs.artIds.includes(a.id))
    .slice()
    .reverse();

  const dl = a.detailedLore;
  const loreSectionHtml = dl
    ? `
      <div class="lore-box">
        <div class="row" style="margin-bottom:6px;">
          <strong class="small" style="color:var(--accent);">심층 무학 해설서 (AI 편찬 · ${calName()} ${dl.generatedAtYear || 1}년)</strong>
          <button class="btn-sm" data-action="gen-art-lore" data-art-id="${esc(a.id)}">재편찬</button>
        </div>
        ${dl.qiPrinciple ? `<div class="lore-field"><div class="lore-label">운기조식 · 발경 원리</div><div class="small">${esc(dl.qiPrinciple)}</div></div>` : ""}
        ${
          dl.moveDetails?.length
            ? `<div class="lore-field">
                 <div class="lore-label">초식별 상세 전개</div>
                 ${dl.moveDetails
                   .map(
                     (m, idx) => `
                       <div class="move-detail-card">
                         <div class="small"><strong>${idx + 1}초 · ${esc(m.name)}</strong></div>
                         <div class="small muted" style="margin-top:2px;">${esc(m.motion)}</div>
                         ${m.effect ? `<div class="small" style="color:var(--jade);margin-top:2px;">위력: ${esc(m.effect)}</div>` : ""}
                       </div>
                     `
                   )
                   .join("")}
               </div>`
            : ""
        }
        ${dl.weaknessAndCounter ? `<div class="lore-field"><div class="lore-label">약점 및 파훼법</div><div class="small">${esc(dl.weaknessAndCounter)}</div></div>` : ""}
        ${dl.legacyNote ? `<div class="lore-field"><div class="lore-label">수련 유의사항 · 무림사적 가치</div><div class="small">${esc(dl.legacyNote)}</div></div>` : ""}
      </div>
    `
    : `
      <div class="controls-inline" style="margin:8px 0 10px;">
        <button class="btn-primary btn-sm" data-action="gen-art-lore" data-art-id="${esc(a.id)}">AI 무학 해설서 상세 편찬</button>
        <span class="small muted">운기 원리, 초식별 동작·위력, 약점과 파훼법을 생성해 영구 저장합니다.</span>
      </div>
    `;

  const movesHtml = (a.lore?.moves || []).length
    ? a.lore.moves.map((m, idx) => `<span class="badge">${idx + 1}초 · ${esc(m)}</span>`).join(" ")
    : `<span class="small muted">기록된 초식 없음</span>`;

  const keywordsHtml = (a.evolution?.keywords || []).length
    ? a.evolution.keywords.map((k) => `<span class="badge badge-info">#${esc(k)}</span>`).join(" ")
    : "";

  const counterHtml = (a.combat?.counterTags || []).length
    ? a.combat.counterTags.map((t) => `<span class="badge badge-jade">${esc(t)}</span>`).join(" ")
    : `<span class="small muted">없음</span>`;

  const weakHtml = (a.combat?.weakTags || []).length
    ? a.combat.weakTags.map((t) => `<span class="badge badge-danger">${esc(t)}</span>`).join(" ")
    : `<span class="small muted">없음</span>`;

  const childHtml = childArts.length
    ? childArts.map((ch) => `${artLink(ch.id)} (${ch.evolution?.generation || 2}세대 · ${esc(REALM_NAMES[ch.rankIndex])})`).join(", ")
    : `<span class="muted">파생된 상위 개량 무공 없음</span>`;

  const holdingSectsHtml = holdingSects.length
    ? holdingSects
        .map((s) => `${sectLink(s.id)}${s.status === "extinct" ? " (멸문)" : ""}`)
        .join(", ")
    : `<span class="muted">현재 소장 문파 없음 (재야 전승 또는 실전)</span>`;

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

  const historyHtml = artHistory.length
    ? artHistory
        .map(
          (l) => `
            <div class="log-entry imp-${l.importance || 1}">
              <div class="small muted">${esc(calName())} ${l.year}년 ${SEASONS[l.season] || ""} · [${esc(l.type)}]</div>
              <div class="small" style="margin-top:2px;">${esc(l.narrative)}</div>
            </div>
          `
        )
        .join("")
    : `<div class="small muted">연대기에 기록된 관련 사건이 없습니다.</div>`;

  const subtitleText = `${a.category} · ${realmName}급 · ${gen}세대 · ${calName()} ${a.createdYear || 1}년 창안`;

  const bodyHtml = `
    <div class="small muted">
      창안자: ${a.creatorId ? charLink(a.creatorId, null, "link-btn-accent") : "미상"} |
      발원 세력: ${a.originSectId ? sectLink(a.originSectId, null, "link-btn-accent") : "재야 독자 창안"}
    </div>
    ${keywordsHtml ? `<div class="controls-inline" style="margin-top:6px;">${keywordsHtml}</div>` : ""}

    ${loreSectionHtml}

    <div class="kv-grid">
      <div class="kv-item"><span class="stat-label">무공 등급</span><strong>${esc(realmName)}</strong></div>
      <div class="kv-item"><span class="stat-label">위력 계수</span><strong>x${fmt(a.combat?.powerCoef, 2)}</strong></div>
      <div class="kv-item"><span class="stat-label">진화 세대</span><strong>${gen}세대</strong></div>
      <div class="kv-item"><span class="stat-label">내공 소모</span><strong>${fmt(a.combat?.qiCost)}</strong></div>
    </div>

    <div class="item-card" style="margin-bottom:10px;">
      <div class="small">${esc(a.lore?.summary || "전해지는 해설이 없습니다.")}</div>
      <div class="controls-inline" style="margin-top:8px;">${movesHtml}</div>
    </div>

    <div class="item-card" style="margin-bottom:10px;">
      <div class="small"><strong>상성 유리:</strong> ${counterHtml}</div>
      <div class="small" style="margin-top:4px;"><strong>상성 불리:</strong> ${weakHtml}</div>
    </div>

    <div class="item-card" style="margin-bottom:10px;">
      <div class="small"><strong>원류 무공:</strong> ${parentArt ? `${artLink(parentArt.id)} (${parentArt.evolution?.generation || 1}세대)` : `<span class="muted">1세대 원전</span>`}</div>
      <div class="small" style="margin-top:4px;"><strong>파생 진화:</strong> ${childHtml}</div>
      <div class="small" style="margin-top:4px;"><strong>소장 문파:</strong> ${holdingSectsHtml}</div>
    </div>

    <div class="panel-title" style="margin:12px 0 6px;">습득 무인 (${learners.length}명)</div>
    <div class="item-list">${learnersHtml}</div>

    <hr class="divider" />

    <div class="panel-title" style="margin:0 0 8px;">비급 연대기 (${artHistory.length}건)</div>
    <div class="item-list">${historyHtml}</div>
  `;

  openDetailModal(a.name, subtitleText, bodyHtml);
}

// ---------------------------------------------------------
// 상세 모달 4: 문파 비무 / 위기 토벌 결과 모달
// ---------------------------------------------------------
function openMatchResultModal(matchResult, titleOverride = null) {
  if (!matchResult?.ok) return;

  ui.detailStack = [];
  ui.currentDetail = null;
  ui.activeMatchModal = matchResult;

  const modeLabel = matchResult.log?.outcome?.mode === "best_of_3" ? "순번제 대결" : "3인 연승전(승자승)";
  const title = titleOverride || `문파 비무 결과: ${matchResult.winnerSectName} 승`;
  const subtitle = `${matchResult.winnerSectName} vs ${matchResult.loserSectName} · ${modeLabel} · 총 ${matchResult.matches.length}전`;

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
            weakened.length ? `<span class="badge badge-danger">상성 불리: ${esc(weakened.join(", "))}</span>` : ""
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
            <span class="badge badge-accent">${esc(m.winnerName)} 승 (${m.roundsPlayed}합)</span>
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
      <div class="small muted">비무 연대기 기록</div>
      <div id="match-modal-narrative" style="margin-top:3px;">${esc(matchResult.log?.narrative || "")}</div>
      <div id="match-modal-highlight" class="small" style="color:var(--accent);margin-top:4px;${highlight ? "" : "display:none;"}">
        ${highlight ? `명장면: ${esc(highlight)}` : ""}
      </div>
    </div>
    <div class="panel-title" style="margin:0 0 8px;">합(合) 단위 공방 기록</div>
    <div class="item-list">${matchesHtml}</div>
  `;

  openDetailModal(title, subtitle, bodyHtml);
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
    hlEl.textContent = `명장면: ${matchResult.log.outcome.highlight}`;
    hlEl.style.display = "block";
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
    matches: [
      {
        matchNo: 1,
        fighterA: nameA,
        fighterB: nameB,
        ...duel
      }
    ]
  };
}

// =========================================================
// 설정 모달 제어 (API 키 · 모델 ID · 최신 모델 자동 조회)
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

  const summary = `${res.models.length}종 조회 · 적용됨 (${savedIds.flash} / ${savedIds.pro})`;
  if (statusEl) statusEl.textContent = summary;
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
  if (e.target.id === "detail-modal") {
    closeDetailModal();
    return;
  }
  if (e.target.id === "settings-modal") {
    closeSettingsModal();
    return;
  }

  const tabBtn = e.target.closest("[data-tab]");
  if (tabBtn) {
    ui.activeTab = tabBtn.dataset.tab;
    renderAll();
    return;
  }

  const btn = e.target.closest("[data-action]");
  if (!btn) return;
  const action = btn.dataset.action;

  if (action === "next-turn") {
    await advanceSeasons(1);
  } else if (action === "skip-year") {
    await advanceSeasons(4);
  } else if (action === "skip-decade") {
    await advanceSeasons(40);
  } else if (action === "open-settings") {
    openSettingsModal();
  } else if (action === "close-settings") {
    closeSettingsModal();
  } else if (action === "close-detail") {
    closeDetailModal();
  } else if (action === "detail-back") {
    navigateDetailBack();
  } else if (action === "open-player-sect") {
    openSectDetailModal(state.meta.playerSectId);
  } else if (action === "open-char-detail") {
    openCharacterDetailModal(btn.dataset.charId);
  } else if (action === "open-sect-detail") {
    openSectDetailModal(btn.dataset.sectId);
  } else if (action === "open-art-detail") {
    openArtDetailModal(btn.dataset.artId);
  } else if (action === "gen-sect-lore") {
    if (!getApiKey()) {
      showNotice("AI 상세 편찬을 사용하려면 설정에서 Gemini API 키를 먼저 등록해 주세요.", true);
      return;
    }
    const sectId = btn.dataset.sectId;
    const res = await generateSectDetailWithAI(state, sectId);
    if (!res.ok) {
      showNotice(res.reason, true);
      return;
    }
    saveState(state);
    openSectDetailModal(sectId, { fromBack: true });
    showNotice(`문파 사료 편찬 완료 (${res.model}).`);
  } else if (action === "gen-char-lore") {
    if (!getApiKey()) {
      showNotice("AI 상세 편찬을 사용하려면 설정에서 Gemini API 키를 먼저 등록해 주세요.", true);
      return;
    }
    const charId = btn.dataset.charId;
    const res = await generateCharacterDetailWithAI(state, charId);
    if (!res.ok) {
      showNotice(res.reason, true);
      return;
    }
    saveState(state);
    openCharacterDetailModal(charId, { fromBack: true });
    showNotice(`인물 열전 편찬 완료 (${res.model}).`);
  } else if (action === "gen-art-lore") {
    if (!getApiKey()) {
      showNotice("AI 상세 편찬을 사용하려면 설정에서 Gemini API 키를 먼저 등록해 주세요.", true);
      return;
    }
    const artId = btn.dataset.artId;
    const res = await generateArtDetailWithAI(state, artId);
    if (!res.ok) {
      showNotice(res.reason, true);
      return;
    }
    saveState(state);
    openArtDetailModal(artId, { fromBack: true });
    showNotice(`무학 해설서 편찬 완료 (${res.model}).`);
  } else if (action === "save-api-settings") {
    setApiKey(document.getElementById("input-api-key")?.value || "");
    setModelMode(document.getElementById("select-model-mode")?.value || "auto");
    const savedIds = setModelIds({
      flash: document.getElementById("input-flash-model")?.value,
      pro: document.getElementById("input-pro-model")?.value
    });
    const statusEl = document.getElementById("api-status-text");
    if (statusEl) {
      statusEl.textContent = getApiKey()
        ? `저장 완료 (${savedIds.flash} / ${savedIds.pro})`
        : "키 제거됨 (오프라인 모드)";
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
    const res = treatDisciple(state, btn.dataset.charId, { useElixir: btn.dataset.elixir === "1" });
    showNotice(
      res.ok ? `${res.charName} 치료 완료 (+${res.healed} HP${res.statusRestored ? ", 활동 복귀" : ""}).` : res.reason,
      !res.ok
    );
    if (res.ok) commitAndRender();
  } else if (action === "attempt-breakthrough") {
    const charId = btn.dataset.charId;
    const elixirsUsed = ui.breakthroughElixirs[charId] ?? 0;
    const res = attemptBreakthrough(state, charId, { elixirsUsed });
    if (!res.ok) showNotice(res.reason, true);
    else {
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
  } else if (action === "sect-match") {
    const res = simulateSectMatch(state, state.meta.playerSectId, btn.dataset.sectId, { mode: "winner_stays" });
    if (!res.ok) {
      showNotice(res.reason, true);
      return;
    }
    showNotice(res.log.narrative);
    commitAndRender();
    openMatchResultModal(res);

    if (getApiKey()) {
      const aiRes = await enrichSectMatchWithAI(state, res);
      if (aiRes.ok) {
        showNotice(res.log.narrative);
        saveState(state);
        renderAll();
        refreshOpenMatchModalIfNeeded(res);
      }
    }
  } else if (action === "crisis-action") {
    const crisisBefore = getCrisisSummary(state);
    const res = resolveCrisisAction(state, btn.dataset.type);
    if (!res.ok) {
      showNotice(res.reason, true);
      return;
    }
    const msg = res.endLog?.narrative || res.log?.narrative || res.matchResult?.log?.narrative || "위기 대응을 수행했습니다.";
    showNotice(msg, res.victory === false);
    commitAndRender();

    if (res.matchResult) {
      openMatchResultModal(res.matchResult, `천하 위기 최종 결전: ${res.matchResult.winnerSectName} 승`);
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
    }

    if (res.endLog && getApiKey()) {
      await enrichEventsWithAI(state, [res.endLog]);
      commitAndRender();
    }
  } else if (action === "run-tournament") {
    const skip = btn.dataset.skip === "1";
    const fighterId = skip ? null : document.getElementById("tourney-fighter-select")?.value || null;
    const res = runTournament(state, { playerCharId: fighterId });
    if (!res.ok) {
      showNotice(res.reason, true);
      return;
    }
    showNotice(res.log.narrative);
    commitAndRender();

    if (getApiKey()) {
      await enrichEventsWithAI(state, [res.log]);
      commitAndRender();
    }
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
    if (!res.ok) {
      showNotice(res.reason, true);
      return;
    }
    state = res.state;
    ensureCrisisState(state);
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
  if (action === "change-focus") {
    ui.discipleFocus[el.dataset.charId] = el.value;
  } else if (action === "change-bt-elixir") {
    ui.breakthroughElixirs[el.dataset.charId] = Number(el.value) || 0;
    renderAll();
  } else if (action === "assign-legacy") {
    const res = assignLegacyMentor(state, el.dataset.charId, el.value || null);
    showNotice(res.ok ? `${res.charName}의 사부 유산이 갱신되었습니다.` : res.reason, !res.ok);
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
      showNotice(`'${dim.name}'(${dim.concept})의 역사가 랜덤 문파로 시작되었습니다.`);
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
    if (!preview.canCreate) {
      showNotice(preview.reason, true);
      return;
    }

    const res = createOriginalMartialArt(state, creatorId, { category, keywords, customName });
    if (!res.ok) {
      showNotice(res.reason, true);
      return;
    }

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
    if (!preview.canEvolve) {
      showNotice(preview.reason, true);
      return;
    }

    const res = evolveMartialArt(state, parentArtId, creatorId, { keywords, customName });
    if (!res.ok) {
      showNotice(res.reason, true);
      return;
    }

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
