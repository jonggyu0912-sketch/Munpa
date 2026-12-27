// main.js
import { createInitialState, applyWorldBlueprint } from "./seed.js";
import { runWorldTurn, ensureSectMilestones, isCenturyGenius } from "./worldSim.js";
import {
  REALM_NAMES,
  TIER_NAMES,
  SECT_TIER_REQUIREMENTS,
  SECT_POSITIONS,
  FORBIDDEN_ART_TYPES,
  MARTIAL_ART_GROUPS,
  STYLE_TAGS,
  STYLE_LABELS,
  ELEMENT_TAGS,
  ELEMENT_LABELS,
  getAlignmentRule,
  syncSectLeaderVacancy,
  getRealmQualitativeStage,
  getYearRealmCapInfo,
  getSectRealmCeiling,
  getPersonalRealmCeiling,
  getNaturalRealmGateStatus,
  getTalentInfo,
  getConstitutionInfo,
  scoreConstitutionSectFit,
  calculateSectHistoryBreakdown
} from "./realmRules.js";
import {
  getJuniorEligibleMembers,
  getEffectiveStats,
  calculateBreakthroughChance,
  attemptBreakthrough,
  calculateCombatPower,
  getPrimaryArtEntry,
  checkInnerOuterHarmony,
  evaluateFormationSynergy,
  getCharacterGearBonus,
  simulateSectMatch
} from "./combat.js";
import {
  getAssassinContractCost,
  processJianghuEventsTurn,
  resolveEnvoy,
  placeAuctionBid,
  finalizeAuction,
  resolveAssassinRaid,
  hireAssassinContract,
  resolveCourtEdict
} from "./jianghuEvents.js";
import {
  FACILITY_CONFIG,
  SECT_POLICIES,
  BOND_TYPE_LABELS,
  getSectEconomyBreakdown,
  getRelationTier,
  getSectHierarchy,
  getCharacterSectRelations,
  toggleEquipArt,
  setPrimaryArt,
  toggleEquipGear,
  holdBloodTrial,
  extortSectTribute,
  startSectSeclusionLock,
  endSectSeclusionLock,
  assignSectPosition,
  transmitQiOnDeathbed,
  punishDisciple,
  getDialoguePartners,
  holdMartialDialogue,
  getMasterMentorshipBonus,
  awakenConstitution,
  treatDisciple,
  getCommissionLimit,
  refreshCommissions,
  dispatchCommission,
  resolveCommissionDilemma,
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
  exchangeArtWithSect,
  sendExchangeStudent,
  proposeSectMarriage,
  infiltrateSectForArt,
  requestVassalage,
  declareIndependence,
  resolveDiplomacyRequest,
  resolveSectEvent,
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
  generateEnlightenmentWithAI,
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
const INTEGRITY_LABELS = { intact: "완본", fragmented: "잔결", draft: "초고", lost: "실전" };
const GEAR_TYPE_LABELS = { weapon: "신병", armor: "보갑", accessory: "영물" };

const LOADING_TIPS = [
  "일반 문파 비무와 친선 교류전은 후기지수(일대·이대·삼대 제자)들이 나서며, 전면전·위기 결전·살수 방어전에서는 장문인과 고수들이 총출동합니다.",
  "정파는 절정+ 돌파와 심마 정화에 강하고, 사파는 초반 속성 수련과 은자·자릿세·살수 할인에, 마교는 실전 무력 +10%·금기 마공 면제·혈전 수련에 특화됩니다.",
  "표국은 유지비가 없는 핵심 수익 시설입니다. 본 문파가 거점을 통제하면 표국 수입이 추가로 +20% 늘어납니다.",
  "인물 상세 모달에서 [문답 · 논무 청하기]로 사부·사숙·사형제·타 문파 지기와 대화해 병목을 줄이고 깨달음을 얻을 수 있습니다.",
  "동급 이상 상대와의 접전이나 상성 불리 극복, 패배 후 복기 중에도 실전 깨달음이 터져 무공 숙련과 돌파 보정을 얻습니다.",
  "문파의 주력 무공·속성·성향에 맞는 특수 체질 인재가 입문하거나 직접 산문을 찾아와 입문을 청원합니다.",
  "같은 배분 사형제 2~3인이 같은 원류 계보 무공으로 함께 출전하면 양의진(+12%)·삼재진(+20%) 합격진이 발동하고 상성 불리가 반감됩니다.",
  "화경(5단계)에 도달하면 환골탈태와 반로환동이 일어나 그동안 쌓인 노쇠가 0으로 초기화됩니다.",
  "10년마다 봄에 열리는 강호 만보경매장에서 개인 장착 신병·보갑·영물, 천지영약, 고대 잔결 비급을 입찰할 수 있습니다."
];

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
  lineupContext: null,
  tipTimer: null,
  tipIndex: 0
};

const initialLoad = loadState({ fallbackToInitial: true });
let state = initialLoad.state;
ensureCrisisState(state);
// 기존 세이브가 장문인 공석 상태였다면 로드 즉시 후계자 지명 배너 자동 복구
syncSectLeaderVacancy(state, state.meta.playerSectId);
if (!Array.isArray(state.world.commissions) || state.world.commissions.length === 0) {
  refreshCommissions(state);
}

// =========================================================
// 전역 API 로딩 오버레이 + 게임 팁 순환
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
// 유틸리티 · 라벨 · 배지 · 링크 헬퍼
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
  return getPrimaryArtEntry(state, char)?.art || null;
}

function getTalentBadgeHtml(char) {
  const t = getTalentInfo(char);
  return `<span class="badge ${t.badgeClass || ""}" title="${esc(t.desc)}">${esc(t.name)}</span>`;
}

function getConBadgeHtml(char) {
  const con = getConstitutionInfo(char);
  if (!con) return "";
  const cls = con.needsAwakening && !con.awakened ? "badge-con-sealed" : "badge-con";
  return `<span class="badge ${cls}" title="${esc(con.activeDesc)}">${esc(con.displayName)}</span>`;
}

function getPositionTitleForChar(sect, charId) {
  if (!sect?.positions || !charId) return null;
  for (const [k, cid] of Object.entries(sect.positions)) {
    if (cid === charId && SECT_POSITIONS[k]) return SECT_POSITIONS[k].title;
  }
  return null;
}

function getPositionBadgeHtml(sect, charId) {
  const t = getPositionTitleForChar(sect, charId);
  return t ? `<span class="badge badge-pos">${esc(t)}</span>` : "";
}

function getInnerDemonBadgeHtml(char) {
  const d = Number(char?.innerDemon) || 0;
  if (d < 15) return "";
  const cls = d >= 40 ? "badge-danger" : "badge-demon";
  const tip = d >= 40 ? "심마 40+: 절정 이상 돌파 차단 · 폐관/문답 정화 또는 원수 참살 필요" : "심마 누적 중 (주화입마 위험 증가)";
  return `<span class="badge ${cls}" title="${esc(tip)}">심마 ${d}</span>`;
}

function getStatusBadgeHtml(char) {
  if (char.status === "dead") return `<span class="badge">사망</span>`;
  if (char.crippled) return `<span class="badge badge-danger">폐인</span>`;
  if (char.status === "injured") return `<span class="badge badge-danger">부상</span>`;
  if (char.status === "retired") return `<span class="badge badge-purple">은거</span>`;
  if (char.status === "roaming") {
    const label = char.activity?.type === "exchange" ? "유학" : "유람";
    return `<span class="badge badge-info">${label} (${char.activity?.turnsLeft || 1}분기)</span>`;
  }
  if (char.status === "secluded") {
    return `<span class="badge badge-accent">폐관 (${char.activity?.turnsLeft || 1}분기)</span>`;
  }
  return `<span class="badge badge-jade">활동</span>`;
}

function renderCategoryOptgroupsHtml(selectedCat = "검법") {
  return MARTIAL_ART_GROUPS.map(
    (g) => `
      <optgroup label="${esc(g.group)}">
        ${g.categories
          .map((cat) => `<option value="${esc(cat)}" ${cat === selectedCat ? "selected" : ""}>${esc(cat)}</option>`)
          .join("")}
      </optgroup>
    `
  ).join("");
}

function renderParagraphsHtml(text) {
  return String(text || "")
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean)
    .map((p) => `<p>${esc(p).replace(/\n/g, "<br>")}</p>`)
    .join("");
}

function renderHistoryBreakdownHtml(sect) {
  const bd = calculateSectHistoryBreakdown(state, sect);
  return `
    <div style="margin-top:10px;padding-top:9px;border-top:1px dashed var(--border);">
      <div class="row">
        <span class="small"><strong>역사 점수 산출 내역 (합계 ${fmt(bd.total)}점)</strong></span>
        <span class="small muted">타 문파 비급 수집은 미반영 · 자파 절학 및 세월·공적 중심</span>
      </div>
      <div class="history-breakdown-grid">
        ${bd.items
          .map(
            (it) => `
              <div class="history-breakdown-item">
                <span class="hb-label">${esc(it.label)}</span>
                <span class="hb-val">+${fmt(it.value)}</span>
                <span class="hb-sub">${esc(it.detail)}</span>
              </div>
            `
          )
          .join("")}
      </div>
    </div>
  `;
}

function getSectTierProgress(sect) {
  const year = state.meta.worldYear;
  const ms = ensureSectMilestones(sect);
  const bd = calculateSectHistoryBreakdown(state, sect);
  const activeMembers = Object.values(state.characters || {}).filter(
    (c) => c.sectId === sect.id && c.status === "active" && !c.crippled
  );
  const activeGeniuses = activeMembers.filter((m) => isCenturyGenius(m));
  const hasActiveGenius = activeGeniuses.length > 0;
  const fastTrack = hasActiveGenius || year <= (ms.geniusFastTrackUntil || 0);
  const effectivePeakRank =
    year - (ms.peakAchievedYear || 0) <= 25 ? Math.max(bd.topRank, ms.peakRankAchieved || 0) : bd.topRank;

  const curTier = sect.tier || 0;
  const nextTier = curTier < 4 ? curTier + 1 : null;
  const checks = [];

  if (nextTier) {
    const req = SECT_TIER_REQUIREMENTS[nextTier];
    const reqLongevity = fastTrack ? req.fastLongevity : req.longevity;

    checks.push({ label: "역사 점수", met: bd.total >= req.score, text: `${fmt(bd.total)} / ${fmt(req.score)}` });
    checks.push({ label: "문파 명성", met: (sect.resources?.reputation || 0) >= req.rep, text: `${fmt(sect.resources?.reputation)} / ${fmt(req.rep)}` });
    checks.push({ label: "활동 문도", met: activeMembers.length >= req.members, text: `${activeMembers.length}명 / ${req.members}명` });
    checks.push({
      label: "존속 연수",
      met: bd.longevity >= reqLongevity,
      text: fastTrack && req.longevity > req.fastLongevity ? `${bd.longevity}년 / ${reqLongevity}년 (일반 ${req.longevity}년)` : `${bd.longevity}년 / ${reqLongevity}년`
    });
    checks.push({
      label: "최고 경지 (최근 25년)",
      met: effectivePeakRank >= req.reqRank,
      text: `${REALM_NAMES[effectivePeakRank] || "삼류"} / ${REALM_NAMES[req.reqRank]} 이상`
    });
    if (req.reqEvolvedArt) {
      checks.push({ label: "자파 2세대+ 절학", met: bd.hasEvolvedArt || fastTrack, text: bd.hasEvolvedArt ? "보유 완료" : fastTrack ? "천재 특혜 면제" : "미보유" });
    }
    if (req.reqMajorFeat) {
      const feats = ms.majorFeats || 0;
      checks.push({ label: "천하 공적 (우승·위기·전쟁)", met: feats >= 1 || hasActiveGenius, text: feats >= 1 ? `${feats}회 달성` : hasActiveGenius ? "천재 보유 특혜" : "0회 / 1회" });
    }
  }

  return {
    curTier,
    nextTier,
    ms,
    longevity: bd.longevity,
    topRank: bd.topRank,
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
  syncSectLeaderVacancy(state, state.meta.playerSectId);
  saveState(state);
  renderAll();
}

// =========================================================
// 핵심 턴 진행 (1분기 / 1년 / 10년)
// =========================================================
const AUTO_STOP_EVENTS = new Set([
  "century_genius_born",
  "natural_realm_ascended",
  "supreme_sect_acclaimed",
  "constitution_awakened",
  "yin_block_death",
  "sect_war",
  "schism_art_created",
  "disciple_betrayal",
  "serendipity_found",
  "world_ranking_published",
  "forbidden_art_exposed",
  "inner_demon_rampage",
  "sect_seclusion_end"
]);

async function advanceSeasons(count = 1) {
  syncSectLeaderVacancy(state, state.meta.playerSectId);
  if (state.world.pendingSuccession) {
    showNotice("장문인 자리가 공석입니다. 문파 현황에서 후계자를 먼저 지명해 주세요.", true);
    ui.activeTab = "overview";
    renderAll();
    return;
  }
  if (state.world.pendingCommissionDilemma) {
    showNotice("진행 중인 의뢰 돌발 선택을 먼저 결정해 주세요.", true);
    ui.activeTab = "overview";
    renderAll();
    return;
  }
  if (state.world.pendingAssassin) {
    showNotice("살수문 자객의 야습이 진행 중입니다! 먼저 대응을 선택해 주세요.", true);
    ui.activeTab = "overview";
    renderAll();
    return;
  }

  const collectedEvents = [];
  const awakenedQueue = [];
  const dialogueEnlQueue = [];
  let lastReport = null;
  let turnsRun = 0;
  let stopReason = null;

  for (let i = 0; i < count; i++) {
    const worldRes = runWorldTurn(state);
    const crisisRes = processWorldCrisesAndTournaments(state);
    const jianghuRes = processJianghuEventsTurn(state);
    lastReport = processPlayerSectTurn(state, ui.discipleFocus);
    syncSectLeaderVacancy(state, state.meta.playerSectId);
    turnsRun += 1;

    const turnEvents = [...worldRes.events, ...crisisRes.events, ...jianghuRes.events];
    collectedEvents.push(...turnEvents);
    if (lastReport?.awakenedArts?.length) {
      awakenedQueue.push(...lastReport.awakenedArts);
    }
    if (lastReport?.dialogueEnlightenments?.length) {
      dialogueEnlQueue.push(...lastReport.dialogueEnlightenments);
    }

    if (state.world.pendingSuccession) {
      stopReason = "본 문파 수장이 자리를 비워 후계자 지명이 필요합니다.";
      break;
    }
    if (state.world.pendingAssassin) {
      stopReason = state.world.pendingAssassin.desc;
      break;
    }

    if (count > 1) {
      if (state.world.pendingEnvoy) { stopReason = `${state.world.pendingEnvoy.title} 도착으로 진행을 멈췄습니다.`; break; }
      if (state.world.pendingAuction) { stopReason = `${state.world.pendingAuction.title} 개장으로 진행을 멈췄습니다.`; break; }
      if (state.world.pendingCourt) { stopReason = `${state.world.pendingCourt.title} 도착으로 진행을 멈췄습니다.`; break; }
      if (state.world.pendingSectEvent) { stopReason = `문파 사건 '${state.world.pendingSectEvent.title}' 발생으로 진행을 멈췄습니다.`; break; }
      if (state.world.pendingDiplomacy) { stopReason = state.world.pendingDiplomacy.summary; break; }
      if (state.world.pendingSecretRealm) { stopReason = `강호 비경 '${state.world.pendingSecretRealm.title}' 출현으로 진행을 멈췄습니다.`; break; }
      if (state.world.tournaments?.pending) { stopReason = `${state.world.tournaments.pending.title} 개최 공고로 진행을 멈췄습니다.`; break; }
      if (state.world.activeCrisis) { stopReason = `위기 '${state.world.activeCrisis.title}' 대응을 위해 진행을 멈췄습니다.`; break; }

      const special = turnEvents.find((e) => AUTO_STOP_EVENTS.has(e.type));
      if (special) {
        stopReason = special.narrative;
        break;
      }
    }
  }

  ui.lastEconomy = lastReport?.economy || null;
  commitAndRender();

  if (stopReason) {
    showNotice(`${turnsRun}분기 경과 후 자동 정지: ${stopReason}`);
  } else if (lastReport?.economy?.wentDeficit) {
    showNotice("재정 적자가 발생해 제자 충성도가 하락했습니다. 의뢰를 수행하거나 표국 증축·봉문으로 수지를 맞추세요.", true);
  } else if (awakenedQueue.length > 0) {
    const first = awakenedQueue[0];
    showNotice(`${fullName(first.char)}이(가) '${first.art.name}' 숙련 100% 대성에 도달해 초식을 각성했습니다!`);
  } else if (dialogueEnlQueue.length > 0) {
    showNotice(dialogueEnlQueue[0].log?.narrative || "문답·논무 중 귀한 깨달음이 터졌습니다!");
  } else if (count >= 4) {
    showNotice(`${calName()} ${state.meta.worldYear}년 ${SEASONS[state.meta.season] || ""}까지 ${turnsRun}분기를 진행했습니다.`);
  }

  if (getApiKey()) {
    let aiTouched = false;
    for (const aw of awakenedQueue.slice(0, 2)) {
      await generateEnlightenmentWithAI(state, {
        kind: "mastery_completed",
        charId: aw.char.id,
        artId: aw.art.id,
        enlightenmentEntry: aw.enl,
        log: aw.log
      });
      aiTouched = true;
    }
    for (const de of dialogueEnlQueue.slice(-2)) {
      await generateEnlightenmentWithAI(state, {
        kind: de.kind,
        charId: de.charId,
        artId: de.artId,
        enlightenmentEntry: de.enlightenmentEntry,
        log: de.log,
        extra: de.extra
      });
      aiTouched = true;
    }
    const majorEvents = collectedEvents.filter((e) => e.importance >= 3).slice(-6);
    if (majorEvents.length > 0) {
      const aiRes = await enrichEventsWithAI(state, majorEvents, { allowRename: true });
      if (aiRes.ok && aiRes.updatedCount > 0) {
        showNotice(`연대기 기록 ${aiRes.updatedCount}건이 편찬되었습니다 (${aiRes.model}).`);
        aiTouched = true;
      } else if (!aiRes.skipped && !aiRes.ok) {
        showNotice(`AI 서사 생략: ${aiRes.reason}`, true);
      }
    }
    if (aiTouched) {
      commitAndRender();
    }
  }
}

// =========================================================
// 최상위 렌더링
// =========================================================
function renderAll() {
  const sect = getPlayerSect();
  if (!sect) return;

  // 장문인 공석 상태 상시 자동 감지
  syncSectLeaderVacancy(state, sect.id);

  const year = state.meta.worldYear;
  const seasonText = SEASONS[state.meta.season] || "";
  const eraName = state.world?.era?.name || "무림태동기";
  const regionName = state.world?.regions?.[sect.regionId]?.name || "중주";
  const capInfo = getYearRealmCapInfo(year);
  const sup = getActiveSupremeSect();
  const isPlayerSupreme = Boolean(sup && sup.sectId === sect.id);
  const policyName = SECT_POLICIES[sect.policy || "balanced"]?.name || "중용 유지";
  const lockTag = sect.seclusionLock ? ` | [봉문 ~${sect.seclusionLock.endsYear}년]` : "";
  const enemyTag = sect.publicEnemy ? " | [무림공적]" : "";

  const capText = capInfo.nextUnlockYear
    ? `상한: ${capInfo.capName} (~${capInfo.nextUnlockYear - 1}년)`
    : "상한: 자연경 개방";

  document.getElementById("hdr-sect-name").textContent =
    `${isPlayerSupreme ? "[천하제일문파] " : ""}${sect.name} (${displayOrg(sect.orgType)} · ${displayAlign(sect.alignment)})`;
  document.getElementById("hdr-world-meta").textContent =
    `${dimName()} | ${calName()} ${year}년 ${seasonText}${state.meta.season === 4 ? "(월동비+20%)" : ""} | ${eraName} | ${regionName} · ${TIER_NAMES[sect.tier] || "초막"} | 방침: ${policyName}${lockTag}${enemyTag} | ${capText}`;

  const living = Object.values(state.characters || {}).filter(
    (c) => c.sectId === sect.id && c.status !== "dead"
  );
  const econ = getSectEconomyBreakdown(state, sect);
  const netColor = econ.netSilver >= 0 ? "var(--jade)" : "var(--danger)";
  const netText = ` (${econ.netSilver >= 0 ? "+" : ""}${fmt(econ.netSilver)}/분기)`;
  const gearCount = (sect.ownedGearIds || []).filter((gid) => Boolean(state.gears?.[gid])).length;
  const cf = Number(sect.courtFavor) || 0;
  const cfText = cf >= 30 ? `우호(${cf})` : cf <= -30 ? `견제(${cf})` : `중립(${cf})`;

  document.getElementById("resource-strip").innerHTML = `
    <div class="stat-box"><span class="stat-label">은자 (예상 수지)</span><span class="stat-value">${fmt(sect.resources.silver)}냥<span class="small" style="color:${netColor};">${esc(netText)}</span></span></div>
    <div class="stat-box"><span class="stat-label">영단 / 약재 / 정보</span><span class="stat-value">${fmt(sect.resources.pills)}알 / ${fmt(sect.resources.herbs)} / ${fmt(sect.resources.intel)}</span></div>
    <div class="stat-box"><span class="stat-label">천지영약 / 관부관계</span><span class="stat-value"><span style="color:var(--jade);">${fmt(sect.resources.elixirs)}주</span> · <span class="small">${esc(cfText)}</span></span></div>
    <div class="stat-box"><span class="stat-label">명성 / 역사 점수</span><span class="stat-value">${fmt(sect.resources.reputation)} / ${fmt(sect.historyScore)}</span></div>
    <div class="stat-box"><span class="stat-label">문도 / 비급 / 신병·신물</span><span class="stat-value">${living.length}명 / ${sect.ownedArtIds.length}종 / ${gearCount + (sect.relicIds || []).length}점</span></div>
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
// 공용 배너: 천하제일문파 · 위상 승급 심사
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
    statusBadge = `<span class="badge badge-genius">쾌속 승급 활성 · 만고천재 보유</span>`;
    fastTrackNote = `<div class="small" style="color:#f6e2b3;margin-top:4px;">문하의 천재(${namesHtml})가 위상을 견인 중입니다. 존속 기한 단축, 연 최대 2단계 도약 특혜가 적용됩니다.</div>`;
  } else if (prog.fastTrack) {
    statusBadge = `<span class="badge badge-accent">쾌속 승급 유지 중 (${calName()} ${prog.fastTrackUntil}년까지)</span>`;
  }

  const ceilingLine = `<div class="small muted" style="margin-top:3px;">현재 위상 기본 지원 경지: <strong>${esc(REALM_NAMES[ceilingRank])}</strong> (초과 경지 돌파 시 9:1 감쇠) · 분기 의뢰 한도: <strong>${getCommissionLimit(sect)}건</strong> · 명성 80 이상은 매년 4% 자연 망각</div>`;
  const demotionWarn =
    prog.lowActivityYears > 0 && !isPlayerSupreme
      ? `<div class="small" style="color:var(--danger);margin-top:6px;">위상 하락 경고: 후계 고수 부재 누적 ${prog.lowActivityYears}/12년</div>`
      : "";

  const breakdownHtml = renderHistoryBreakdownHtml(sect);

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
        ${breakdownHtml}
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
      ${breakdownHtml}
    </section>
  `;
}

// =========================================================
// 탭 1: 문파 현황 (장문인 비상 승계 · 정사마 카드 & 혈전 수련 · 분기 수지 내역)
// =========================================================
function renderOverviewTab(sect) {
  const crisis = getCrisisSummary(state);
  const pendingTourney = state.world.tournaments?.pending || null;
  const pendingRealm = state.world.pendingSecretRealm || null;
  const pendingDip = state.world.pendingDiplomacy || null;
  const pendingSucc = state.world.pendingSuccession || null;
  const pendingDilemma = state.world.pendingCommissionDilemma || null;
  const pendingSectEvent = state.world.pendingSectEvent || null;
  const pendingEnvoy = state.world.pendingEnvoy || null;
  const pendingAuction = state.world.pendingAuction || null;
  const pendingCourt = state.world.pendingCourt || null;
  const pendingAssassin = state.world.pendingAssassin || null;

  const alignRule = getAlignmentRule(sect);
  const econ = getSectEconomyBreakdown(state, sect);

  const activeDisciples = Object.values(state.characters || {})
    .filter((c) => c.sectId === sect.id && c.status === "active" && !c.crippled)
    .sort((a, b) => calculateCombatPower(state, b).total - calculateCombatPower(state, a).total);

  const hierarchy = getSectHierarchy(state, sect.id);
  let eventBannerHtml = renderSupremeSectBanner();

  if (sect.seclusionLock) {
    eventBannerHtml += `
      <section class="panel seclusion-lock-panel">
        <div class="panel-head">
          <h2 class="panel-title">문파 봉문(封門) 진행 중 (~${calName()} ${sect.seclusionLock.endsYear}년 봄까지)</h2>
          <button class="btn-sm btn-jade" data-action="end-seclusion-lock">봉문 조기 해제</button>
        </div>
        <div class="small muted">
          산문이 굳게 닫혀 외부 의뢰·비무·사신·살수 야습이 차단됩니다. 유지비 -45%, 수련·폐관·비급 복원 효율 +30%, 돌파 +4% 보정 (매년 명성 -8% 감쇠).
        </div>
      </section>
    `;
  }

  // 장문인 공석 후계자 지명 배너 (활동 제자 부재 시 은거 태상장로 비상 복귀 승계 지원 · 정사마 승계 기준 안내)
  if (pendingSucc) {
    let candidates = Object.values(state.characters || {})
      .filter((c) => c.sectId === sect.id && c.status !== "dead" && c.status !== "retired" && !c.crippled);
    let emergencyRetiredMode = false;
    if (candidates.length === 0) {
      candidates = Object.values(state.characters || {})
        .filter((c) => c.sectId === sect.id && c.status === "retired" && !c.crippled);
      emergencyRetiredMode = candidates.length > 0;
    }

    const powerMap = new Map(candidates.map((c) => [c.id, calculateCombatPower(state, c).total]));
    const maxPower = candidates.length ? Math.max(...candidates.map((c) => powerMap.get(c.id) || 0)) : 0;

    candidates.sort((a, b) => {
      if (alignRule.successionRule === "strongest") {
        return (powerMap.get(b.id) || 0) - (powerMap.get(a.id) || 0);
      }
      if (alignRule.successionRule === "merit") {
        return b.realm.rankIndex - a.realm.rankIndex || (powerMap.get(b.id) || 0) - (powerMap.get(a.id) || 0);
      }
      return (
        (a.absGen ?? 99) - (b.absGen ?? 99) ||
        (a.joinOrder ?? 9999) - (b.joinOrder ?? 9999) ||
        b.realm.rankIndex - a.realm.rankIndex
      );
    });

    const succGuide =
      alignRule.successionRule === "strongest"
        ? "마교 강자존 승계: 배분과 무관하게 전투력 1위 [최강자]를 세우면 전체 충성 +10, 약한 자를 세우면 즉각 반발이 일어납니다."
        : alignRule.successionRule === "merit"
          ? "사파 실력 승계: 배분보다 경지와 무력 1위 실력자를 세워야 문도들이 복종합니다."
          : "정파·중립 순리 승계: 일대제자 대사형을 세우면 문파가 안정되며, 윗배분 사숙이나 선임 사형을 건너뛰면 충성도가 하락합니다.";

    const candHtml = candidates
      .map((c) => {
        const hInfo = hierarchy.byCharId[c.id];
        const isDirect = c.masterId === pendingSucc.formerLeaderId;
        const cPow = powerMap.get(c.id) || 0;
        const isTopPow = cPow >= maxPower && maxPower > 0;
        return `
          <div class="item-card">
            <div class="row">
              <div>
                ${charLink(c.id)}
                <span class="badge ${hInfo?.isHeadSenior ? "badge-accent" : isDirect ? "badge-purple" : ""}">${esc(hInfo?.titleLabel || c.role)}</span>
                ${emergencyRetiredMode ? `<span class="badge badge-amber">비상 복귀</span>` : ""}
                ${isTopPow ? `<span class="badge badge-jade">무력 최강</span>` : ""}
                <span class="badge">${esc(REALM_NAMES[c.realm.rankIndex])}</span>
                ${getTalentBadgeHtml(c)}
                <span class="small muted">무력 ${fmt(cPow, 1)} · 충성 ${c.loyalty} · 야망 ${c.ambition} · ${getCharacterAge(state, c)}세</span>
              </div>
              <button class="btn-primary btn-sm" data-action="resolve-succession" data-char-id="${esc(c.id)}">${emergencyRetiredMode ? "태상 비상 복귀" : "차기 수장 지명"}</button>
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
        <p class="small muted" style="margin:0 0 8px;">${esc(succGuide)}${emergencyRetiredMode ? " (활동 문도가 없어 은거 중인 태상장로의 비상 복귀 승계가 열렸습니다.)" : ""}</p>
        <div class="item-list">${candHtml || `<div class="small muted">지명 가능한 후계자가 없습니다.</div>`}</div>
      </section>
    `;
  }

  if (pendingAssassin) {
    eventBannerHtml += `
      <section class="panel assassin-panel">
        <div class="panel-head">
          <h2 class="panel-title">긴급 경보: 살수문 흑의 자객 야습!</h2>
          <span class="badge badge-danger">표적: ${esc(pendingAssassin.targetCharName)}</span>
        </div>
        <p class="small" style="margin:0 0 8px;">${esc(pendingAssassin.desc)}</p>
        <div class="controls-inline">
          <button class="btn-primary btn-sm" data-action="open-lineup" data-kind="assassin_guard" ${activeDisciples.length === 0 ? "disabled" : ""}>호위 고수 편성 후 생사 교전 (격퇴 시 배후 추적)</button>
          <button class="btn-sm btn-amber" data-action="resolve-assassin-bribe">살수문 매수 철수 (${fmt(pendingAssassin.bribeCost)}냥)</button>
        </div>
      </section>
    `;
  }

  if (pendingEnvoy) {
    const isConSeeker = pendingEnvoy.type === "constitution_seeker";
    const isHostile = ["challenge", "extortion", "raid"].includes(pendingEnvoy.type);
    const panelCls = isConSeeker ? "secret-panel" : `envoy-panel ${isHostile ? "hostile" : ""}`;
    const rightBadge = isConSeeker
      ? `<span class="badge badge-con">체질 인재 산문 내방 · ${esc(pendingEnvoy.payload?.fitLabel || "궁합")}</span>`
      : `<span class="badge ${isHostile ? "badge-danger" : "badge-info"}">방문 세력: ${sectLink(pendingEnvoy.fromSectId, pendingEnvoy.fromSectName, "link-btn-accent")}</span>`;

    const optsHtml = (pendingEnvoy.options || [])
      .map((opt, idx) => {
        if (opt.needsLineup) {
          return `<button class="btn-primary btn-sm" data-action="open-lineup" data-kind="${esc(opt.lineupKind)}" data-sect-id="${esc(pendingEnvoy.fromSectId)}" ${activeDisciples.length === 0 ? "disabled" : ""}>${esc(opt.label)}</button>`;
        }
        return `<button class="${idx === 0 ? "btn-primary" : ""} btn-sm" data-action="resolve-envoy" data-choice="${esc(opt.key)}">${esc(opt.label)}</button>`;
      })
      .join("");

    eventBannerHtml += `
      <section class="panel ${panelCls}">
        <div class="panel-head">
          <h2 class="panel-title">${esc(pendingEnvoy.title)}</h2>
          ${rightBadge}
        </div>
        <p class="small" style="margin:0 0 8px;">${esc(pendingEnvoy.desc)}</p>
        <div class="controls-inline">${optsHtml}</div>
      </section>
    `;
  }

  if (pendingCourt) {
    const optsHtml = (pendingCourt.options || [])
      .map(
        (opt, idx) =>
          `<button class="${idx === 0 ? "btn-purple" : "btn-primary"} btn-sm" data-action="resolve-court" data-choice="${esc(opt.key)}">${esc(opt.label)}</button>`
      )
      .join("");
    eventBannerHtml += `
      <section class="panel court-panel">
        <div class="panel-head">
          <h2 class="panel-title">${esc(pendingCourt.title)}</h2>
          <span class="badge badge-purple">조정 · 관부</span>
        </div>
        <p class="small" style="margin:0 0 8px;">${esc(pendingCourt.desc)}</p>
        <div class="controls-inline">${optsHtml}</div>
      </section>
    `;
  }

  if (pendingAuction) {
    eventBannerHtml += `
      <section class="panel auction-panel">
        <div class="panel-head">
          <h2 class="panel-title">${esc(pendingAuction.title)} 개장 중!</h2>
          <span class="badge badge-amber">희귀 매물 ${pendingAuction.lots.length}점 · 이번 봄~여름 한정</span>
        </div>
        <p class="small muted" style="margin:0 0 8px;">개인 장착 신병·보갑·영물, 천지영약, 고대 잔결 및 금기 비급이 경매에 올랐습니다. 타 문파들과 은자 입찰 경쟁을 벌이세요.</p>
        <div class="controls-inline">
          <button class="btn-primary btn-sm" data-action="open-auction">만보경매장 입장 및 입찰</button>
          <button class="btn-sm" data-action="finalize-auction">경매 즉시 마감·정산</button>
        </div>
      </section>
    `;
  }

  if (pendingDilemma) {
    eventBannerHtml += `
      <section class="panel dilemma-panel">
        <div class="panel-head">
          <h2 class="panel-title">의뢰 돌발 상황: ${esc(pendingDilemma.title)}</h2>
          <span class="badge badge-amber">${esc(pendingDilemma.commissionTitle)} · 파견: ${esc(pendingDilemma.charName)}</span>
        </div>
        <p class="small" style="margin:0 0 8px;">${esc(pendingDilemma.desc)}</p>
        <div class="controls-inline">
          <button class="btn-primary btn-sm" data-action="resolve-dilemma" data-choice="${esc(pendingDilemma.optA.key)}">${esc(pendingDilemma.optA.label)}</button>
          <button class="btn-sm" data-action="resolve-dilemma" data-choice="${esc(pendingDilemma.optB.key)}">${esc(pendingDilemma.optB.label)}</button>
        </div>
      </section>
    `;
  }

  if (pendingSectEvent) {
    const optsHtml = (pendingSectEvent.options || [])
      .map(
        (opt, idx) =>
          `<button class="${idx === 0 ? "btn-primary" : ""} btn-sm" data-action="resolve-sect-event" data-choice="${esc(opt.key)}">${esc(opt.label)}</button>`
      )
      .join("");
    eventBannerHtml += `
      <section class="panel sect-event-panel">
        <div class="panel-head">
          <h2 class="panel-title">강호 · 문파 사건: ${esc(pendingSectEvent.title)}</h2>
          <span class="badge badge-info">결정 필요</span>
        </div>
        <p class="small" style="margin:0 0 8px;">${esc(pendingSectEvent.desc)}</p>
        <div class="controls-inline">${optsHtml}</div>
      </section>
    `;
  }

  if (pendingDip) {
    eventBannerHtml += `
      <section class="panel dip-panel">
        <div class="panel-head">
          <h2 class="panel-title">강호 분쟁 서신: ${sectLink(pendingDip.sectAId, pendingDip.sectAName)} vs ${sectLink(pendingDip.sectBId, pendingDip.sectBName)}</h2>
          <span class="badge badge-info">외교 선택</span>
        </div>
        <p class="small" style="margin:0 0 8px;">${esc(pendingDip.summary)}</p>
        <div class="controls-inline">
          <button class="btn-primary btn-sm" data-action="resolve-dip" data-choice="mediate">중재 시도 (성공 시 양측 우호·명성+25)</button>
          <button class="btn-sm" data-action="resolve-dip" data-choice="sideA">${esc(pendingDip.sectAName)} 측 참전</button>
          <button class="btn-sm" data-action="resolve-dip" data-choice="sideB">${esc(pendingDip.sectBName)} 측 참전</button>
          <button class="btn-sm" data-action="resolve-dip" data-choice="ignore">방관</button>
        </div>
      </section>
    `;
  }

  if (pendingRealm) {
    const lostArt = pendingRealm.rewardLostArtId ? state.martialArts?.[pendingRealm.rewardLostArtId] : null;
    eventBannerHtml += `
      <section class="panel secret-panel">
        <div class="panel-head">
          <h2 class="panel-title">강호 비경 출현: ${esc(pendingRealm.title)}</h2>
          <span class="badge badge-jade">경쟁: ${sectLink(pendingRealm.rivalSectId, pendingRealm.rivalSectName, "link-btn-accent")}</span>
        </div>
        <p class="small" style="margin:0 0 8px;">
          ${esc(pendingRealm.regionName)}에서 비경이 열렸습니다. 승리 시 <strong>천지영약 1주</strong>${lostArt ? ` 및 실전 비급 '${esc(lostArt.name)}'` : ""}을(를) 차지합니다.
        </p>
        <div class="controls-inline">
          <button class="btn-primary btn-sm" data-action="open-lineup" data-kind="secret_realm" ${activeDisciples.length === 0 || sect.seclusionLock ? "disabled" : ""}>출전 고수 · 주력 무공 편성</button>
          <button class="btn-sm" data-action="resolve-srealm-skip">포기</button>
        </div>
      </section>
    `;
  }

  if (crisis) {
    const enemyHtml = crisis.topEnemies
      .map((e) => `${charLink(e.id, e.name)}(${esc(e.realmName)} · ${esc(e.primaryArtCategory)} · 무력 ${fmt(e.power)})`)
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
          <button class="btn-primary btn-sm" data-action="open-lineup" data-kind="${crisis.stage === 3 ? "crisis_stage3" : "crisis_stage12"}" ${crisis.actedThisTurn || activeDisciples.length === 0 || sect.seclusionLock ? "disabled" : ""}>
            ${crisis.stage === 3 ? "정예 3인 최종 결전 편성" : "선봉 고수 · 무공 편성"}
          </button>
          <button class="btn-sm" data-action="crisis-action" data-type="support" ${crisis.actedThisTurn || sect.seclusionLock ? "disabled" : ""}>
            군자금 지원 (${crisis.supportSilverCost}냥${crisis.supportPillCost ? ` + 영단 ${crisis.supportPillCost}` : ""})
          </button>
          <button class="btn-sm" data-action="crisis-action" data-type="fortify" ${crisis.actedThisTurn || crisis.fortified ? "disabled" : ""}>
            ${crisis.fortified ? "수성 정비 완료" : `문파 수성 (${crisis.fortifySilverCost}냥)`}
          </button>
        </div>
      </section>
    `;
  }

  if (pendingTourney) {
    eventBannerHtml += `
      <section class="panel tourney-panel">
        <div class="panel-head">
          <h2 class="panel-title">${esc(pendingTourney.title)} 개최 공고</h2>
          <span class="badge badge-accent">주최: ${sectLink(pendingTourney.hostSectId, pendingTourney.hostSectName, "link-btn-accent")}</span>
        </div>
        <p class="small muted" style="margin:0 0 8px;">우승 시 천하제일인 별호, 천하 공적 +1, 명성 65, 은자 280냥, 영단 2알을 획득합니다.</p>
        <div class="controls-inline">
          <button class="btn-primary btn-sm" data-action="open-lineup" data-kind="tournament" ${activeDisciples.length === 0 || sect.seclusionLock ? "disabled" : ""}>대표 고수 · 주력 무공 편성</button>
          <button class="btn-sm" data-action="run-tournament-skip">불참 관전</button>
        </div>
      </section>
    `;
  }

  const commLimit = getCommissionLimit(sect);
  const commDone = sect.commissionsDoneThisTurn || 0;
  const commLocked = commDone >= commLimit || Boolean(pendingDilemma) || Boolean(sect.seclusionLock);
  const readyForComm = activeDisciples.filter((c) => c.actedCommissionTurn !== state.meta.turn);
  const commFighterOpts = readyForComm
    .map((c) => `<option value="${esc(c.id)}">${esc(fullName(c))} (${esc(REALM_NAMES[c.realm.rankIndex])} · 무력 ${fmt(calculateCombatPower(state, c).total)})</option>`)
    .join("");

  const regControllerId = state.world.regions?.[sect.regionId]?.controllerSectId;
  const taxNote =
    regControllerId && regControllerId !== sect.id && state.sects?.[regControllerId]?.status === "active"
      ? ` · 거점 점유세(${state.sects[regControllerId].name} 15%)`
      : "";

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
            보수: 은자 ${fmt(cm.silverReward)}냥${cm.repReward ? ` · 명성 +${cm.repReward}` : " · 생계 위주(명성 0)"}${cm.herbReward ? ` · 약재 +${cm.herbReward}` : ""}${cm.intelReward ? ` · 정보 +${cm.intelReward}` : ""}
          </div>
          <div class="controls-inline">
            ${
              cm.completed
                ? `<span class="small" style="color:var(--jade);">이번 분기 완료됨</span>`
                : `<select id="comm-char-${esc(cm.id)}" ${commLocked ? "disabled" : ""}>${commFighterOpts || `<option value="">출동 가능 제자 없음</option>`}</select>
                   <button class="btn-sm btn-primary" data-action="dispatch-comm" data-comm-id="${esc(cm.id)}" ${commLocked || readyForComm.length === 0 ? "disabled" : ""}>파견</button>`
            }
          </div>
        </div>
      `;
    })
    .join("");

  const policyOpts = Object.entries(SECT_POLICIES)
    .map(([k, v]) => `<option value="${esc(k)}" ${(sect.policy || "balanced") === k ? "selected" : ""}>${esc(v.name)}</option>`)
    .join("");
  const curPolicyDesc = SECT_POLICIES[sect.policy || "balanced"]?.desc || "";
  const pillInfo = getPillCraftInfo(state);
  const relicInfo = getRelicCraftInfo(state);
  const ownedRelics = (sect.relicIds || []).map((id) => state.relics?.[id]).filter(Boolean);
  const ownedGears = (sect.ownedGearIds || []).map((id) => state.gears?.[id]).filter(Boolean);
  const suzerain = sect.suzerainId ? state.sects?.[sect.suzerainId] : null;

  const nonLeaderLiving = Object.values(state.characters || {})
    .filter((c) => c.sectId === sect.id && c.status !== "dead" && !c.crippled && c.id !== sect.leaderId)
    .sort((a, b) => b.realm.rankIndex - a.realm.rankIndex || b.stats.insight - a.stats.insight);

  const positionsHtml =
    (sect.tier || 0) >= 2
      ? `
        <div class="item-card">
          <div class="row" style="margin-bottom:6px;">
            <strong>4대 핵심 보직 (장로 · 당주 체계)</strong>
            <span class="badge badge-jade">일대명문+ 해금</span>
          </div>
          <div class="positions-grid">
            ${Object.values(SECT_POSITIONS)
              .map((pos) => {
                const holderId = sect.positions?.[pos.key] || "";
                const opts = nonLeaderLiving
                  .map(
                    (m) =>
                      `<option value="${esc(m.id)}" ${m.id === holderId ? "selected" : ""}>${esc(fullName(m))} (${esc(REALM_NAMES[m.realm.rankIndex])})</option>`
                  )
                  .join("");
                return `
                  <div class="req-item">
                    <div class="small" style="font-weight:700;color:var(--jade);">${esc(pos.title)}</div>
                    <div class="small muted" style="font-size:11px;margin:2px 0 5px;">${esc(pos.desc)}</div>
                    <select data-action="assign-position" data-pos-key="${esc(pos.key)}" style="width:100%;">
                      <option value="">공석</option>
                      ${opts}
                    </select>
                  </div>
                `;
              })
              .join("")}
          </div>
        </div>
      `
      : `<div class="item-card"><div class="small muted"><strong>4대 핵심 보직:</strong> 일대명문(2단계) 승급 시 집법장로·전공장로·장경각주·외무당주 임명이 해금됩니다.</div></div>`;

  // 마교 전용 [고독 · 혈전 수련] 카드
  let demonicTrialHtml = "";
  if (sect.alignment === "마교") {
    const doneYear = (sect.lastBloodTrialYear || 0) >= state.meta.worldYear;
    const trialOpts = activeDisciples
      .map((c) => `<option value="${esc(c.id)}">${esc(fullName(c))} (${esc(REALM_NAMES[c.realm.rankIndex])} · 무력 ${fmt(calculateCombatPower(state, c).total)})</option>`)
      .join("");
    const trialOptsB = activeDisciples
      .map((c, idx) => `<option value="${esc(c.id)}" ${idx === 1 ? "selected" : ""}>${esc(fullName(c))} (${esc(REALM_NAMES[c.realm.rankIndex])} · 무력 ${fmt(calculateCombatPower(state, c).total)})</option>`)
      .join("");

    demonicTrialHtml = `
      <div class="item-card forbidden-card">
        <div class="row">
          <strong style="color:#ffbbbb;">마교 고유: 고독 · 혈전 수련 (연 1회)</strong>
          <span class="badge badge-forbidden">승자 경험치+14% · 숙련+9% · 돌파+8%</span>
        </div>
        <div class="small muted" style="margin-top:3px;">문도 둘을 연무장 실전 혈투에 붙여 극한으로 성장시킵니다 (패자 부상 · 양측 심마 누적).</div>
        <div class="controls-inline">
          <select id="blood-trial-a" ${doneYear || activeDisciples.length < 2 ? "disabled" : ""}>${trialOpts || `<option value="">활동 제자 부족</option>`}</select>
          <span class="small muted">vs</span>
          <select id="blood-trial-b" ${doneYear || activeDisciples.length < 2 ? "disabled" : ""}>${trialOptsB || `<option value="">활동 제자 부족</option>`}</select>
          <button class="btn-sm btn-danger" data-action="hold-blood-trial" ${doneYear || activeDisciples.length < 2 ? "disabled" : ""}>
            ${doneYear ? "올해 거행 완료" : "혈전 수련 개시"}
          </button>
        </div>
      </div>
    `;
  }

  // 분기 수지(수입·지출) 투명 내역 카드
  const economyCardHtml = `
    <div class="item-card">
      <div class="row">
        <strong>분기 예상 수지 (표국 Lv.${sect.facilities?.escortAgency || 0}${econ.controlsRegion ? " · 거점 통제+20%" : ""})</strong>
        <span class="badge ${econ.netSilver >= 0 ? "badge-jade" : "badge-danger"}">순수익 ${econ.netSilver >= 0 ? "+" : ""}${fmt(econ.netSilver)}냥</span>
      </div>
      <div class="small muted" style="margin-top:4px;">
        수입 <strong>+${fmt(econ.baseIncome)}냥</strong> (위상 ${fmt(econ.tierIncome)} · 표국 ${fmt(econ.escortIncome)} · 명성 ${fmt(econ.repIncome)}${econ.vassalTributeIn ? ` · 산하공납 ${fmt(econ.vassalTributeIn)}` : ""})
      </div>
      <div class="small muted" style="margin-top:2px;">
        지출 <strong>-${fmt(econ.upkeep)}냥</strong> (문도 인건비 ${fmt(econ.memberUpkeep)} · 시설 유지비 ${fmt(econ.facilityUpkeep)}${econ.suzerainTributeOut ? ` · 종주공납 ${fmt(econ.suzerainTributeOut)}` : ""}${econ.isWinter ? " · 월동+20%" : ""}${econ.isLocked ? " · 봉문-45%" : ""})
      </div>
    </div>
  `;

  const alignBadgeCls =
    sect.alignment === "정파" ? "badge-info" :
    sect.alignment === "사파" ? "badge-amber" :
    sect.alignment === "마교" ? "badge-forbidden" : "badge-jade";

  const governanceHtml = `
    <div class="item-list">
      <div class="item-card">
        <div class="row">
          <strong>진영 기풍: ${esc(alignRule.title)}</strong>
          <span class="badge ${alignBadgeCls}">${esc(displayAlign(sect.alignment))}</span>
        </div>
        <div class="small muted" style="margin-top:4px;">${esc(alignRule.summary)}</div>
      </div>

      ${economyCardHtml}
      ${demonicTrialHtml}

      <div class="item-card">
        <div class="row">
          <strong>문파 운영 방침</strong>
          <select data-action="change-policy">${policyOpts}</select>
        </div>
        <div class="small muted" style="margin-top:4px;">${esc(curPolicyDesc)}</div>
      </div>

      <div class="item-card">
        <div class="row">
          <strong>문파 봉문 (封門 · 산문 폐쇄)</strong>
          ${
            sect.seclusionLock
              ? `<button class="btn-sm btn-jade" data-action="end-seclusion-lock">봉문 해제</button>`
              : `<div class="controls-inline" style="margin-top:0;">
                   <button class="btn-sm" data-action="start-seclusion-lock" data-years="3">3년 봉문</button>
                   <button class="btn-sm" data-action="start-seclusion-lock" data-years="5">5년 봉문</button>
                   <button class="btn-sm" data-action="start-seclusion-lock" data-years="10">10년 봉문</button>
                 </div>`
          }
        </div>
        <div class="small muted" style="margin-top:4px;">유지비 -45%, 외부 습격 차단, 수련·복원 +30% / 대신 의뢰·외교 중단 및 매년 명성 -8% 감쇠</div>
      </div>

      ${positionsHtml}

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
          ${pillInfo.canCraft ? `성공 확률 ${fmt(pillInfo.chance * 100)}% (대성공 시 2알) · 천지영약은 기연·경매로 획득` : esc(pillInfo.reason)}
        </div>
      </div>

      <div class="item-card">
        <div class="row">
          <strong>문파 신물 (${ownedRelics.length}/2점) · 신병 창고 (${ownedGears.length}점)</strong>
          <button class="btn-sm" data-action="craft-relic" ${relicInfo.canCraft ? "" : "disabled"}>
            신물 주조 (${fmt(relicInfo.silverCost)}냥)
          </button>
        </div>
        <div class="small muted" style="margin-top:4px;">
          ${
            ownedRelics.length
              ? `신물: ${ownedRelics.map((r) => `<strong>${esc(r.name)}</strong>(+${r.powerBonus})`).join(", ")}`
              : esc(relicInfo.reason || "현임 수장이 휴대해 전투력을 높입니다.")
          }
          ${
            ownedGears.length
              ? `<br>개인 신병(인물 상세에서 장착): ${ownedGears
                  .map((g) => `${esc(g.name)}(${esc(GEAR_TYPE_LABELS[g.gearType] || "장비")} +${g.powerBonus}${g.equippedCharId && state.characters[g.equippedCharId] ? ` · ${esc(fullName(state.characters[g.equippedCharId]))}` : " · 미착용"})`)
                  .join(" / ")}`
              : ""
          }
        </div>
      </div>
    </div>
  `;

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

  const canRecruitApprentice = (sect.lastApprenticeYear || 0) < state.meta.worldYear;
  const eligibleMasters = Object.values(state.characters || {})
    .filter((c) => c.sectId === sect.id && c.status !== "dead" && !c.crippled && typeof c.absGen === "number")
    .sort((a, b) => a.absGen - b.absGen || (a.joinOrder ?? 9999) - (b.joinOrder ?? 9999));

  const masterSelectOpts = eligibleMasters
    .map((m) => {
      const hInfo = hierarchy.byCharId[m.id];
      const nextGenDiff = m.absGen + 1 - hierarchy.baseGen;
      const genTag = nextGenDiff <= 1 ? "→ 일대제자" : nextGenDiff === 2 ? "→ 이대제자" : nextGenDiff === 3 ? "→ 삼대제자" : "→ 사대제자+";
      return `<option value="${esc(m.id)}">${esc(fullName(m))} (${esc(hInfo?.titleLabel || m.role)} ${genTag})</option>`;
    })
    .join("");

  const hasIntelBonus = (sect.resources.intel || 0) >= 2;
  const candidates = getRecruitCandidates(state).slice(0, 7);
  const recruitHtml = candidates.length
    ? candidates
        .map((c) => {
          const genius = isCenturyGenius(c);
          const recOffer = (genius ? 240 : 80) + c.realm.rankIndex * 70;
          const preview = calculateRecruitChance(state, c.id, { silverOffer: recOffer, useIntel: false });
          const fit = preview.conFit;
          const fitBadge = fit?.matched
            ? `<span class="badge badge-con" title="${esc(fit.reasons.join(", "))}">문파 ${esc(fit.label)} +${Math.round((preview.conFitBonus || 0) * 100)}%</span>`
            : "";
          const artLinks = Object.keys(c.learnedArts || {})
            .filter((id) => Boolean(state.martialArts?.[id]))
            .map((id) => artLink(id, null, "link-btn-sub"))
            .join(", ");

          return `
            <div class="item-card ${genius ? "genius-card" : fit?.matched ? "con-card" : ""}">
              <div class="row">
                <div>
                  ${charLink(c.id)}
                  ${getTalentBadgeHtml(c)}
                  ${getConBadgeHtml(c)}
                  ${fitBadge}
                  <span class="badge">${esc(REALM_NAMES[c.realm.rankIndex])}</span>
                  <span class="small muted">${getCharacterAge(state, c)}세 · 객경(20냥/분기)</span>
                </div>
                <div class="controls-inline" style="margin-top:0;">
                  <button class="btn-sm ${genius || fit?.matched ? "btn-primary" : ""}" data-action="recruit-wanderer" data-char-id="${esc(c.id)}" data-offer="${recOffer}" data-intel="0" ${sect.seclusionLock ? "disabled" : ""}>
                    초빙 (${fmt(recOffer)}냥 · ${fmt(preview.chance * 100)}%)
                  </button>
                  ${
                    hasIntelBonus
                      ? `<button class="btn-sm btn-jade" data-action="recruit-wanderer" data-char-id="${esc(c.id)}" data-offer="${recOffer}" data-intel="1" ${sect.seclusionLock ? "disabled" : ""} title="강호 정보 2를 소모해 초빙 확률 +14%">정보+14%</button>`
                      : ""
                  }
                </div>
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
          <h2 class="panel-title">분기별 강호 의뢰 (${commDone}/${commLimit}건 수행)</h2>
          <span class="small muted">${sect.seclusionLock ? "봉문 중 의뢰 차단" : `표국 수입 외 추가 은자·명성 확보${esc(taxNote)}`}</span>
        </div>
        <div class="item-list">${commHtml || `<div class="small muted">이번 분기 의뢰가 없습니다.</div>`}</div>
      </section>

      <section class="panel">
        <div class="panel-head">
          <h2 class="panel-title">진영 기풍 · 수지 · 방침 · 보직</h2>
          <span class="small muted">세대 ${sect.lineage.generationCount}대 · 개창 ${sect.foundedYear}년</span>
        </div>
        ${governanceHtml}
      </section>
    </div>

    <div class="grid-2">
      <section class="panel">
        <div class="panel-head">
          <h2 class="panel-title">문파 시설 내정</h2>
          <span class="small muted">표국 유지비 0 · 고등급 비급은 장경각</span>
        </div>
        <div class="item-list">${facilityHtml}</div>
      </section>

      <section class="panel">
        <div class="panel-head">
          <h2 class="panel-title">인재 수급 (입문생 스승 지정 · 체질 궁합 객경)</h2>
          <span class="small muted">정보 ${fmt(sect.resources.intel)} 보유</span>
        </div>
        <div class="item-card" style="margin-bottom:10px;">
          <div class="small" style="margin-bottom:6px;"><strong>어린 입문생 모집 (연 1회 · 40냥 · 문파 궁합 체질 우선)</strong></div>
          <div class="controls-inline" style="margin-top:0;">
            <select id="apprentice-master-select" ${!canRecruitApprentice ? "disabled" : ""}>
              ${masterSelectOpts || `<option value="">직속 사부 자동 배정</option>`}
            </select>
            <button class="btn-sm btn-primary" data-action="recruit-apprentice" ${canRecruitApprentice ? "" : "disabled"}>
              ${canRecruitApprentice ? "입문생 모집" : "올해 모집 완료"}
            </button>
          </div>
        </div>
        <div class="item-list">${recruitHtml}</div>
      </section>
    </div>
  `;
}

// =========================================================
// 탭 2: 제자 · 무공
// =========================================================
function renderDiscipleCardHtml(sect, c, hInfo, allMembers, ownedArts, sectLegacies) {
  const genius = isCenturyGenius(c);
  const con = getConstitutionInfo(c);
  const eff = getEffectiveStats(state, c);
  const pow = calculateCombatPower(state, c);
  const gearInfo = getCharacterGearBonus(state, c);
  const harmony = checkInnerOuterHarmony(state, c);
  const focus = ui.discipleFocus[c.id] || "balanced";
  const pillsUsed = ui.breakthroughPills[c.id] ?? 0;
  const useElixir = Boolean(ui.breakthroughUseElixir[c.id]);
  const bt = calculateBreakthroughChance(state, c, { pillsUsed, useElixir });
  const masterBonus = getMasterMentorshipBonus(state, c);
  const personalCeil = getPersonalRealmCeiling(c);
  const stage = getRealmQualitativeStage(c.realm?.rankIndex ?? 0);

  const learnedEntries = Object.entries(c.learnedArts || {})
    .filter(([id]) => Boolean(state.martialArts[id]))
    .sort((a, b) => Number(b[1].equipped) - Number(a[1].equipped) || b[1].mastery - a[1].mastery);

  const learnedHtml = learnedEntries
    .map(([id, info]) => {
      const a = state.martialArts[id];
      const isPrimary = c.primaryArtId === id;
      const frag = a.integrity === "fragmented" ? "[잔결]" : a.integrity === "draft" ? "[초고]" : "";
      const forb = a.isForbidden ? "[마공]" : "";
      const awk = info.awakened ? "★" : "";
      const tag = isPrimary ? "[주력]" : info.equipped ? "[장착]" : "[미장착]";
      return `${artLink(id, null, isPrimary ? "link-btn-accent" : "link-btn-sub")}${forb}${frag}${awk}(${info.mastery}% ${tag})`;
    })
    .join(", ");

  const unlearnedArts = ownedArts.filter((a) => !c.learnedArts?.[a.id]);
  const masterCandidates = allMembers.filter(
    (m) =>
      m.id !== c.id &&
      m.masterId !== c.id &&
      !m.crippled &&
      typeof m.absGen === "number" &&
      (typeof c.absGen !== "number" || m.absGen < c.absGen)
  );
  const loyalty = c.loyalty ?? 75;
  const loyaltyCls = loyalty < 35 ? "badge-danger" : loyalty < 55 ? "badge-accent" : "";

  const needsAwaken = Boolean(con && con.needsAwakening && !con.awakened);
  const awakenHelpers = needsAwaken
    ? allMembers.filter((m) => {
        if (m.id === c.id || m.status === "dead" || m.status === "roaming" || m.crippled) return false;
        const mCon = getConstitutionInfo(m);
        return (m.realm?.rankIndex || 0) >= (mCon?.id === "open_meridians" ? 2 : 3);
      })
    : [];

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
        ${esc(bt.targetRankName)} ${bt.eraBreakthrough ? "역천 " : bt.personalLimitBreak ? "파경 " : ""}돌파 (${fmtPct(bt.chance)} / 내상 ${fmt(bt.qiDeviationRisk * 100)}%)
      </button>
      ${tierMult < 1 ? `<span class="badge badge-danger">9:1 감쇠 (×${fmt(tierMult, 2)})</span>` : ""}
    `;

    const warnParts = [];
    if (bt.tierWarning) warnParts.push(bt.tierWarning);
    if (scarcityMult < 1) warnParts.push(`천하 고수 포화 감쇠(×${fmt(scarcityMult, 2)})`);
    if ((c.realm?.seclusionBonus || 0) > 0) warnParts.push(`폐관·논무 깨달음(+${Math.round(c.realm.seclusionBonus * 100)}%) 대기 중`);
    if (warnParts.length > 0) {
      breakthroughWarnHtml = `<div class="warn-note">${esc(warnParts.join(" | "))}</div>`;
    }
  } else if ((c.realm?.exp ?? 0) >= 100 && (c.realm?.rankIndex ?? 0) < REALM_NAMES.length - 1 && bt.reason) {
    breakthroughUi = `<span class="lock-note">돌파 조건: ${esc(bt.reason)}</span>`;
  } else if ((c.realm?.bottleneckTurns || 0) > 0) {
    breakthroughUi = `<span class="lock-note">병목 정체 ${c.realm.bottleneckTurns}분기 남음</span>`;
  }

  const canAct = c.status === "active" && !c.crippled;
  const isBusy = c.status === "roaming" || c.status === "secluded";
  const bondCount = Object.keys(c.bonds || {}).length;
  const dialogueReady = canAct && (c.lastDialogueYear || 0) < state.meta.worldYear;

  return `
    <div class="item-card ${genius ? "genius-card" : con ? "con-card" : ""}">
      <div class="row">
        <div>
          ${charLink(c.id)}
          <span class="badge ${hInfo?.isHeadSenior ? "badge-accent" : ""}">${esc(hInfo?.titleLabel || c.role)}</span>
          ${getPositionBadgeHtml(sect, c.id)}
          ${getTalentBadgeHtml(c)}
          ${getConBadgeHtml(c)}
          ${c.title ? `<span class="badge badge-accent">${esc(c.title)}</span>` : ""}
          <span class="badge" title="${esc(stage.label)}: ${esc(stage.combatDesc)}">${esc(REALM_NAMES[c.realm.rankIndex])} (${fmt(c.realm.exp, 1)}%)</span>
          ${getStatusBadgeHtml(c)}
          ${getInnerDemonBadgeHtml(c)}
          ${gearInfo.gearNames.length ? `<span class="badge badge-gear" title="${esc(gearInfo.gearNames.join(", "))}">신병 ${gearInfo.gearNames.length}</span>` : ""}
          ${harmony.hasHarmony ? `<span class="badge badge-jade" title="공격 외공 + 내공/호신 + 신법 3슬롯 조합">내외합일+10%</span>` : ""}
          ${harmony.hasElementConflict ? `<span class="badge badge-danger" title="음·양 속성 무공 동시 장착 상충">음양상충-6%</span>` : ""}
          ${c.id !== sect.leaderId ? `<span class="badge ${loyaltyCls}">충성 ${loyalty}</span>` : ""}
          ${(c.agingDecay || 0) > 0 ? `<span class="badge badge-danger">노쇠 -${c.agingDecay}</span>` : ""}
        </div>
        <span class="small">무력 <strong>${fmt(pow.total, 1)}</strong> · ${getCharacterAge(state, c)}세 · 한계 ${esc(REALM_NAMES[personalCeil])}${(c.realm?.limitBreakCount || 0) > 0 ? `(+${c.realm.limitBreakCount})` : ""}</span>
      </div>

      <div class="small muted" style="margin-top:4px;">
        HP ${c.stats.hp}/${c.stats.maxHp} | 근골 ${eff.physique} · 오성 ${eff.insight} · 심성 ${eff.mind} | 경계: ${esc(stage.label)}${masterBonus > 0 ? ` | 지도·유대 +${Math.round(masterBonus * 100)}%` : ""}${bondCount > 0 ? ` | 인연 ${bondCount}명` : ""}
      </div>
      <div class="small muted" style="margin-top:2px;">
        무공: ${learnedHtml || "없음"}
      </div>

      ${
        needsAwaken
          ? `<div class="controls-inline">
               <span class="small" style="color:#f5b3b3;"><strong>${esc(con.name)} 미각성:</strong></span>
               <button class="btn-sm btn-purple" data-action="awaken-con" data-char-id="${esc(c.id)}" data-method="elixir" ${(sect.resources.elixirs || 0) < 1 ? "disabled" : ""}>천지영약으로 타통 (100%)</button>
               ${
                 awakenHelpers.length > 0
                   ? `<select id="awaken-helper-${esc(c.id)}">
                        ${awakenHelpers.map((h) => `<option value="${esc(h.id)}">시술: ${esc(fullName(h))} (${esc(REALM_NAMES[h.realm.rankIndex])})</option>`).join("")}
                      </select>
                      <button class="btn-sm btn-danger" data-action="awaken-con" data-char-id="${esc(c.id)}" data-method="master">고수 내공 타통 (부상 위험)</button>`
                   : `<span class="small muted">(내공 타통은 절정+ 또는 백맥구통 일류+ 고수 필요)</span>`
               }
             </div>`
          : ""
      }

      <div class="controls-inline">
        <button class="btn-sm ${dialogueReady ? "btn-jade" : ""}" data-action="open-char-detail" data-char-id="${esc(c.id)}">상세 · 문답/논무 · 신병</button>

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
          c.status !== "retired" && !c.crippled && masterCandidates.length > 0
            ? `<select data-action="assign-master" data-char-id="${esc(c.id)}">
                 <option value="">직속 사부 없음</option>
                 ${masterCandidates
                   .map((m) => `<option value="${esc(m.id)}" ${c.masterId === m.id ? "selected" : ""}>사부: ${esc(fullName(m))} (${esc(REALM_NAMES[m.realm.rankIndex])}${m.status === "retired" ? "·태상" : ""})</option>`)
                   .join("")}
               </select>`
            : ""
        }

        ${
          sectLegacies.length > 0 && c.status !== "retired" && !c.crippled
            ? `<select data-action="assign-legacy" data-char-id="${esc(c.id)}">
                 <option value="">유산 사부 없음</option>
                 ${sectLegacies
                   .map((l) => {
                     const src = state.characters[l.sourceCharId];
                     return `<option value="${esc(l.id)}" ${c.mentorLegacyId === l.id ? "selected" : ""}>유산: ${esc(src ? fullName(src) : "선대")} (${esc(l.bonus.specialtyCategory)})</option>`;
                   })
                   .join("")}
               </select>`
            : ""
        }

        ${
          c.id !== sect.leaderId && c.status !== "retired" && loyalty < 90
            ? `<button class="btn-sm" data-action="reward-disciple" data-char-id="${esc(c.id)}">포상 (50냥)</button>`
            : ""
        }

        ${
          (c.stats.hp < c.stats.maxHp || c.status === "injured") && c.status !== "retired"
            ? `<button class="btn-sm" data-action="treat-disciple" data-char-id="${esc(c.id)}" data-pill="0">치료</button>
               <button class="btn-sm" data-action="treat-disciple" data-char-id="${esc(c.id)}" data-pill="1" ${(sect.resources.pills || 0) < 1 ? "disabled" : ""}>영단 치료</button>`
            : ""
        }

        ${
          (sect.resources.elixirs || 0) > 0 && c.status !== "retired" && !c.crippled
            ? `<button class="btn-sm btn-jade" data-action="consume-elixir" data-char-id="${esc(c.id)}">천지영약 복용</button>`
            : ""
        }

        ${
          canAct
            ? `<button class="btn-sm" data-action="start-roaming" data-char-id="${esc(c.id)}" ${sect.seclusionLock ? "disabled" : ""}>유람 (35냥)</button>
               <button class="btn-sm" data-action="start-seclusion" data-char-id="${esc(c.id)}">폐관·심마정화 (1년)</button>`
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
                 ${unlearnedArts.map((a) => `<option value="${esc(a.id)}">${esc(a.name)}${a.isForbidden ? "[마공]" : ""} (${esc(REALM_NAMES[a.rankIndex])}·${esc(a.category)})</option>`).join("")}
               </select>
               <button class="btn-sm" data-action="teach-art" data-char-id="${esc(c.id)}">비급 전수</button>`
            : ""
        }
      </div>
      ${breakthroughWarnHtml}
    </div>
  `;
}

function renderDisciplesTab(sect) {
  const allMembers = Object.values(state.characters || {}).filter(
    (c) => c.sectId === sect.id && c.status !== "dead"
  );
  const hierarchy = getSectHierarchy(state, sect.id);
  const sectLegacies = Object.values(state.legacies || {}).filter((l) => l.sectId === sect.id);
  const ownedArts = sect.ownedArtIds.map((id) => state.martialArts[id]).filter(Boolean);
  const capInfo = getYearRealmCapInfo(state.meta.worldYear);
  const sectCeiling = getSectRealmCeiling(sect);
  const naturalGate = getNaturalRealmGateStatus(state);

  const groupedHtml = hierarchy.groups
    .map(
      (grp) => `
        <div class="hierarchy-group">
          <div class="hierarchy-group-head ${grp.key === "guest" ? "guest-head" : ""}">
            <span>${esc(grp.label)} (${grp.members.length}명)</span>
            <span class="small muted">${grp.key === "guest" ? "정통 사부 배정 시 배분 편입" : "입문 순서(대사형→사제) 정렬 · 같은 배분+원류 무공 출전 시 합격진 발동"}</span>
          </div>
          <div class="item-list">
            ${grp.members
              .map((c) => renderDiscipleCardHtml(sect, c, hierarchy.byCharId[c.id], allMembers, ownedArts, sectLegacies))
              .join("")}
          </div>
        </div>
      `
    )
    .join("");

  const artCards = ownedArts
    .map((a) => {
      const parentId = a.evolution?.parentArtId;
      const moves = (a.lore?.moves || []).join(" · ");
      const counters = (a.combat?.counterTags || []).join(", ");
      const weaks = (a.combat?.weakTags || []).join(", ");
      const fSpec = a.isForbidden ? FORBIDDEN_ART_TYPES[a.forbiddenType] || FORBIDDEN_ART_TYPES.blood : null;
      const integrityBadge =
        a.integrity === "fragmented" ? `<span class="badge badge-danger">잔결 (숙련75%·복원가능)</span>` :
        a.integrity === "draft" ? `<span class="badge badge-amber">미완 초고 (복원가능)</span>` :
        a.integrity === "lost" ? `<span class="badge">실전</span>` :
        `<span class="badge badge-jade">완본</span>`;

      return `
        <div class="item-card ${a.isForbidden ? "forbidden-card" : ""}">
          <div class="row">
            <div>
              ${artLink(a.id)}
              ${a.isForbidden ? `<span class="badge badge-forbidden">금기 마공 · ${esc(fSpec?.name || "마공")}</span>` : ""}
              ${a.originSectId === sect.id ? `<span class="badge badge-info">자파 창안</span>` : ""}
              ${integrityBadge}
              <span class="badge badge-accent">${esc(REALM_NAMES[a.rankIndex])}</span>
              <span class="badge">${esc(a.category)} · ${esc(a.styleTag || "강")} · ${esc(a.element || "무")} · ${a.evolution?.generation || 1}세대</span>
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

  const activeMembers = allMembers.filter((m) => m.status === "active" && !m.crippled);
  const artOpts = ownedArts
    .map((a) => `<option value="${esc(a.id)}">${esc(a.name)}${a.isForbidden ? "[마공]" : ""} (${esc(REALM_NAMES[a.rankIndex])} · ${esc(INTEGRITY_LABELS[a.integrity] || "완본")} · ${a.evolution?.generation || 1}세대)</option>`)
    .join("");
  const creatorOpts = activeMembers
    .map((m) => `<option value="${esc(m.id)}">${esc(fullName(m))} (${esc(REALM_NAMES[m.realm.rankIndex])} · 오성 ${m.stats.insight})</option>`)
    .join("");
  const styleOpts = STYLE_TAGS.map((s) => `<option value="${esc(s)}">${esc(STYLE_LABELS[s])}</option>`).join("");
  const elemOpts = ELEMENT_TAGS.map((e) => `<option value="${esc(e)}">${esc(ELEMENT_LABELS[e])}</option>`).join("");

  const realmPolicySummary =
    `연도 상한: ${capInfo.capName}${capInfo.nextUnlockYear ? ` (${capInfo.nextUnlockYear}년 ${capInfo.nextRealmName})` : ""} | ` +
    `위상 지원: ${REALM_NAMES[sectCeiling]} (9:1 감쇠)` +
    (state.meta.worldYear >= 501 ? ` | 자연경: ${naturalGate.open ? "개방" : "봉인"}` : "");

  return `
    <section class="panel">
      <div class="panel-head">
        <div>
          <h2 class="panel-title">본 문파 배분 위계 및 문도 (${allMembers.length}명)</h2>
          <div class="small muted" style="margin-top:2px;">${esc(realmPolicySummary)}</div>
        </div>
        <span class="small muted">선대 유산: ${sectLegacies.length}건 · 천지영약: ${fmt(sect.resources.elixirs)}주</span>
      </div>
      ${groupedHtml || `<div class="small muted">생존 문도가 없습니다.</div>`}
    </section>

    <section class="panel">
      <div class="panel-head">
        <h2 class="panel-title">장경각 소장 비급 (${ownedArts.length}종)</h2>
        <span class="small muted">자파 창안 절학만 역사 점수에 반영 · 비급명 클릭 시 초식·영감·AI 해설서 열람</span>
      </div>
      <div class="item-list">${artCards}</div>
    </section>

    <div class="grid-2">
      <section class="panel">
        <div class="panel-head">
          <h2 class="panel-title">신규 무공 창안 (17계열 원전)</h2>
          <span class="small muted">기본 등급 = 창안자 경지 - 1 · 정통 무협 작명 자동 적용</span>
        </div>
        <form id="create-art-form" class="form-grid">
          <div class="field">
            <label for="cr-creator">창안 주체 (일류 이상 제자)</label>
            <select id="cr-creator">${creatorOpts || `<option value="">활동 중인 제자 없음</option>`}</select>
          </div>
          <div class="field">
            <label for="cr-category">무공 계열 (5대 분류 · 17계열)</label>
            <select id="cr-category">${renderCategoryOptgroupsHtml("검법")}</select>
          </div>
          <div class="grid-2">
            <div class="field">
              <label for="cr-style">초식 묘리 (상성 영향)</label>
              <select id="cr-style">${styleOpts}</select>
            </div>
            <div class="field">
              <label for="cr-element">기운 속성</label>
              <select id="cr-element">${elemOpts}</select>
            </div>
          </div>
          <div class="field">
            <label for="cr-keywords">컨셉 키워드 (쉼표 구분, 최대 4개)</label>
            <input id="cr-keywords" type="text" placeholder="예: 적월, 낙화, 파공, 청풍" />
          </div>
          <div class="field">
            <label for="cr-name">직접 작명 (비워두면 정통 무협명/AI 자동 작명)</label>
            <input id="cr-name" type="text" placeholder="선택 입력" />
          </div>
          <button type="submit" class="btn-primary" ${activeMembers.length === 0 ? "disabled" : ""}>신규 무공 창안 시도</button>
        </form>
      </section>

      <section class="panel">
        <div class="panel-head">
          <h2 class="panel-title">기존 무공 승화(개량) · 잔결/초고 복원</h2>
          <span class="small muted">장경각 Lv.${sect.facilities.library} · 원본 상징어를 계승한 새 절학명 부여</span>
        </div>
        <form id="evolve-art-form" class="form-grid">
          <div class="field">
            <label for="ev-art">원본 비급 (잔결·초고 선택 시 완본 복원)</label>
            <select id="ev-art">${artOpts}</select>
          </div>
          <div class="field">
            <label for="ev-creator">개량·복원 주체 (제자)</label>
            <select id="ev-creator">${creatorOpts || `<option value="">활동 중인 제자 없음</option>`}</select>
          </div>
          <div class="grid-2">
            <div class="field">
              <label for="ev-style">변화 묘리 (선택)</label>
              <select id="ev-style"><option value="">원본 묘리 계승</option>${styleOpts}</select>
            </div>
            <div class="field">
              <label for="ev-element">기운 속성 (선택)</label>
              <select id="ev-element"><option value="">원본 속성 계승</option>${elemOpts}</select>
            </div>
          </div>
          <div class="field">
            <label for="ev-keywords">반영 키워드 (쉼표 구분, 최대 4개)</label>
            <input id="ev-keywords" type="text" placeholder="예: 비연, 유운, 무극, 한빙" />
          </div>
          <div class="field">
            <label for="ev-name">직접 작명 (비워두면 원류 계승 변주/AI 자동 작명)</label>
            <input id="ev-name" type="text" placeholder="선택 입력" />
          </div>
          <button type="submit" class="btn-primary" ${activeMembers.length === 0 ? "disabled" : ""}>무공 승화 · 복원 시도</button>
        </form>
      </section>
    </div>
  `;
}

// =========================================================
// 탭 3: 강호 · 인물록
// =========================================================
function renderParchmentMapHtml(activeSects, sup) {
  const regions = state.world.regions || {};
  const sectsByRegion = {};
  for (const s of activeSects) {
    if (!sectsByRegion[s.regionId]) sectsByRegion[s.regionId] = [];
    sectsByRegion[s.regionId].push(s);
  }

  const offsets = [[0, 3], [-9, 7], [9, 7], [-9, -3], [9, -3], [0, 11]];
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
        const cls = isSup ? "supreme" : s.isPlayer ? "player" : s.alignment === "마교" || s.orgType === "교단" || s.publicEnemy ? "demonic" : "";
        return `<button type="button" class="map-sect-marker ${cls}" data-action="open-sect-detail" data-sect-id="${esc(s.id)}" style="left:${left}%;top:${top}%;" title="${esc(s.name)} (${esc(reg.name)} · ${esc(TIER_NAMES[s.tier] || "초막")})">${esc(s.name)}</button>`;
      });
    })
    .join("");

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
        dipLinesSvg += isAllied
          ? `<line x1="${p1.x}" y1="${p1.y}" x2="${p2.x}" y2="${p2.y}" stroke="rgba(78,168,138,0.72)" stroke-width="2" />`
          : `<line x1="${p1.x}" y1="${p1.y}" x2="${p2.x}" y2="${p2.y}" stroke="rgba(217,93,93,0.72)" stroke-width="1.8" stroke-dasharray="4 4" />`;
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
        <path d="M90,175 Q175,85 335,102 Q480,68 645,95 Q815,112 910,205 Q940,320 865,425 Q745,510 560,492 Q365,515 215,435 Q85,365 90,175 Z" fill="url(#landGrad)" stroke="#4a4334" stroke-width="2" />
        <path d="M150,200 Q285,135 450,155 Q650,130 820,235 Q850,350 755,425 Q545,465 310,410 Q155,355 150,200 Z" fill="none" stroke="rgba(197,159,89,0.14)" stroke-width="1.2" stroke-dasharray="6 5" />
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
      <span><i class="legend-dot" style="background:#d95d5d;"></i>이단·교단·무림공적</span>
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
        item.raw?.crippled ? "폐인" :
        item.status === "injured" ? "부상" :
        item.status === "retired" ? "은거" :
        item.status === "roaming" ? "유람/유학" :
        item.status === "secluded" ? "폐관" : "생존";

      const tags = [
        item.rankIndex === 7 ? `<span class="badge badge-supreme">자연경</span>` : "",
        getTalentBadgeHtml(item.raw),
        getConBadgeHtml(item.raw),
        item.isFounder ? `<span class="badge badge-accent">개파조사</span>` : "",
        item.isLeader ? `<span class="badge badge-jade">수장</span>` : ""
      ].filter(Boolean).join("");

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
  const ordersHtml =
    ordersCards || `<div class="small muted">아직 천하의 공론으로 성립된 질서(${esc(ord ? `${ord.clanTier2} · ${ord.sectTier2}` : "명문 호칭")})가 없습니다.</div>`;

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
    : `<div class="small muted">20년마다 천하방 서열이 반포됩니다.</div>`;

  const sectRows = activeSects
    .map((s) => {
      const regName = state.world.regions[s.regionId]?.name || "-";
      const leader = s.leaderId ? state.characters[s.leaderId] : null;
      const activeList = Object.values(state.characters || {}).filter((c) => c.sectId === s.id && c.status === "active" && !c.crippled);
      const hasGenius = activeList.some((c) => isCenturyGenius(c));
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

      return `
        <tr>
          <td>
            <div class="cell-inline">
              ${sectLink(s.id)}
              ${s.isPlayer ? `<span class="badge badge-accent">본문</span>` : ""}
              ${s.seclusionLock ? `<span class="badge badge-jade">봉문</span>` : ""}
              ${s.publicEnemy ? `<span class="badge badge-danger">무림공적</span>` : ""}
              ${s.lineage?.parentSectId ? `<span class="badge badge-purple">분파</span>` : ""}
              ${(s.relicIds?.length || 0) > 0 ? `<span class="badge">신물</span>` : ""}
            </div>
          </td>
          <td>${esc(displayOrg(s.orgType))} · ${esc(displayAlign(s.alignment))}</td>
          <td>${esc(regName)}</td>
          <td>
            <div class="cell-inline">
              <span>${esc(TIER_NAMES[s.tier] || "초막")}</span>
              ${isSup ? `<span class="badge badge-supreme">천하제일문파</span>` : ""}
              ${hasGenius ? `<span class="badge badge-genius">천재</span>` : ""}
            </div>
          </td>
          <td>
            <div class="cell-inline">
              ${leader ? `${charLink(leader.id)} <span class="small muted">(${esc(REALM_NAMES[leader.realm.rankIndex])})</span>` : "공석"}
            </div>
          </td>
          <td>${activeList.length}명</td>
          <td>${fmt(s.historyScore)} <span class="small muted">(명성 ${fmt(s.resources?.reputation)})</span></td>
          <td>${relTag}</td>
          <td>
            ${
              s.isPlayer
                ? `<span class="small muted">-</span>`
                : `<div class="cell-inline">
                     <button class="btn-sm btn-primary" data-action="open-lineup" data-kind="sect_match" data-sect-id="${esc(s.id)}" ${playerSect.seclusionLock ? "disabled" : ""}>후기지수 비무</button>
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
        <h2 class="panel-title">천하 세력 현황 · 외교 · 후기지수 비무</h2>
        <span class="small muted">장문·원로 포함 전력 비무와 사파 자릿세·암살 청부는 세력명 클릭 후 상세에서 실행</span>
      </div>
      <div class="table-wrap">
        <table>
          <thead>
            <tr><th>세력명</th><th>유형·성향</th><th>거점</th><th>위상</th><th>현임 수장</th><th>활동</th><th>역사점수(명성)</th><th>관계</th><th>행동</th></tr>
          </thead>
          <tbody>${sectRows}</tbody>
        </table>
      </div>
    </section>

    <section class="panel">
      <div class="panel-head">
        <h2 class="panel-title" id="compendium-count">인물록 (검색 ${compendium.length}명 / 전체 ${opts.counts.total}명)</h2>
        <span class="small muted">생존 ${opts.counts.alive} · 사망 ${opts.counts.dead} · 절정+ ${opts.counts.peakMasters} · 특수체질 ${opts.counts.constitutions}명</span>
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
          <option value="constitution" ${f.category === "constitution" ? "selected" : ""}>특수 체질 보유자</option>
          <option value="genius" ${f.category === "genius" ? "selected" : ""}>만고천재</option>
          <option value="founder" ${f.category === "founder" ? "selected" : ""}>개파조사</option>
          <option value="leader" ${f.category === "leader" ? "selected" : ""}>현임 수장</option>
          <option value="peakMaster" ${f.category === "peakMaster" ? "selected" : ""}>절정 이상 고수</option>
          <option value="titled" ${f.category === "titled" ? "selected" : ""}>별호 보유 고수</option>
        </select>

        <input type="text" data-filter="keyword" value="${esc(f.keyword)}" placeholder="이름·별호·재능·체질 검색" style="min-width:150px;" />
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
// 상세 모달 1: 인물 상세 (문답·논무 청하기 · 무공 장착 · 신병 · 전공 · 사문 정리 · 배분 · 인연 · 깨달음)
// ---------------------------------------------------------
function openCharacterDetailModal(charId, options = {}) {
  const c = state.characters?.[charId];
  if (!c) return;

  pushDetailNavigation("char", charId, options.fromBack);

  const sect = c.sectId ? state.sects?.[c.sectId] : null;
  const isPlayerMember = Boolean(sect && sect.isPlayer && c.status !== "dead");
  const sectLabel = sect ? `${sect.name}${sect.status === "extinct" ? " (멸문)" : ""}` : "무소속 재야";
  const age = getCharacterAge(state, c);
  const rankIdx = c.realm?.rankIndex ?? 0;
  const realmName = REALM_NAMES[rankIdx] || "삼류";
  const stage = getRealmQualitativeStage(rankIdx);
  const eff = getEffectiveStats(state, c);
  const pow = calculateCombatPower(state, c);
  const talent = getTalentInfo(c);
  const con = getConstitutionInfo(c);
  const conFit = con && sect ? scoreConstitutionSectFit(state, c, sect) : null;
  const personalCeil = getPersonalRealmCeiling(c);
  const harmony = checkInnerOuterHarmony(state, c);
  const posTitle = getPositionTitleForChar(sect, c.id);
  const gearInfo = getCharacterGearBonus(state, c);

  const hierarchy = sect ? getSectHierarchy(state, sect.id) : null;
  const hInfo = hierarchy?.byCharId?.[c.id] || null;
  const sectRels = sect ? getCharacterSectRelations(state, c.id) : null;

  const statusLabel =
    c.status === "dead" ? `사망 (${calName()} ${c.timeline?.deathYear ?? "?"}년 · 향년 ${age}세)` :
    c.crippled ? `단전 파괴 · 폐인 (${age}세)` :
    c.status === "retired" ? `태상장로 은거 (${age}세)` :
    c.status === "roaming" ? `${c.activity?.type === "exchange" ? "타 문파 유학 중" : "강호 유람 중"} (${age}세)` :
    c.status === "secluded" ? `폐관수련 중 (${age}세)` :
    c.status === "injured" ? `부상 회복 중 (${age}세)` : `생존 활동 (${age}세)`;

  let sectRelHtml = "";
  if (sectRels) {
    const fmtList = (arr) =>
      arr.length
        ? arr
            .slice(0, 10)
            .map((x) => `${charLink(x.char.id, null, "link-btn-sub")}<span class="muted">(${esc(x.title)})</span>`)
            .join(", ")
        : `<span class="muted">없음</span>`;

    sectRelHtml = `
      <div class="hierarchy-tree-box">
        <div class="lore-label" style="margin-bottom:4px;">문파 배분 및 상대 호칭 (${esc(hInfo?.titleLabel || c.role)}${posTitle ? ` · ${esc(posTitle)}` : ""} · 입문 #${c.joinOrder || "-"})</div>
        <div class="hierarchy-tree-row"><strong>윗배분(사부·사백·사숙):</strong> ${fmtList(sectRels.elders)}</div>
        <div class="hierarchy-tree-row"><strong>동배분(사형·사제):</strong> ${fmtList(sectRels.peers)}</div>
        <div class="hierarchy-tree-row"><strong>아랫배분(제자·사질·사손):</strong> ${fmtList(sectRels.juniors)}</div>
      </div>
    `;
  }

  let dialogueBlockHtml = "";
  if (isPlayerMember && c.status === "active" && !c.crippled) {
    const partners = getDialoguePartners(state, c.id);
    const doneThisYear = (c.lastDialogueYear || 0) >= state.meta.worldYear;
    const sectPartners = partners.filter((p) => p.scope === "sect");
    const crossPartners = partners.filter((p) => p.scope === "cross");

    const optGroups = [
      sectPartners.length
        ? `<optgroup label="사문 내 문답 (사부·태상장로: 병목·돌파 / 사숙·사형제: 숙련·심마)">
             ${sectPartners
               .map((p) => `<option value="${esc(p.id)}">[${esc(p.relLabel)}] ${esc(p.name)} (${esc(p.realmName)} · ${esc(p.artSummary)})</option>`)
               .join("")}
           </optgroup>`
        : "",
      crossPartners.length
        ? `<optgroup label="타 문파 · 강호 논무 (타산지석: 경험치·돌파·오성+1 기연)">
             ${crossPartners
               .map((p) => `<option value="${esc(p.id)}">[${esc(p.relLabel)}] ${esc(p.name)} (${esc(p.realmName)} · ${esc(p.artSummary)})</option>`)
               .join("")}
           </optgroup>`
        : ""
    ].filter(Boolean).join("");

    dialogueBlockHtml = `
      <div class="item-card" style="border-color:rgba(78,168,138,0.55);margin-bottom:8px;">
        <div class="small" style="margin-bottom:5px;">
          <strong style="color:var(--jade);">무학 문답 · 논무(論武) 청하기 (인물당 연 1회)</strong>
          <span class="muted"> · 사부·사숙·사형제 또는 타 문파 지기/고수와 대화해 병목 단축·숙련·돌파 깨달음을 얻습니다.</span>
        </div>
        <div class="controls-inline" style="margin-top:0;">
          <select id="dialogue-partner-select" ${doneThisYear || partners.length === 0 ? "disabled" : ""}>
            ${optGroups || `<option value="">대화 가능한 상대가 없습니다</option>`}
          </select>
          <button class="btn-sm btn-jade" data-action="hold-dialogue" data-char-id="${esc(c.id)}" ${doneThisYear || partners.length === 0 ? "disabled" : ""}>
            ${doneThisYear ? "올해 문답 완료" : "문답 · 논무 청하기"}
          </button>
        </div>
      </div>
    `;
  }

  let specialActionsHtml = "";
  if (isPlayerMember) {
    const canTransmit =
      !c.crippled &&
      rankIdx >= 2 &&
      (age >= 55 || c.status === "retired" || (c.agingDecay || 0) >= 6);
    const heirCandidates = canTransmit
      ? Object.values(state.characters || {})
          .filter((m) => m.sectId === sect.id && m.id !== c.id && m.status === "active" && !m.crippled)
          .sort((a, b) => Number(b.masterId === c.id) - Number(a.masterId === c.id) || b.stats.insight - a.stats.insight)
      : [];

    const transmitBlock = canTransmit
      ? `
        <div class="item-card" style="border-color:rgba(158,123,217,0.55);margin-bottom:8px;">
          <div class="small" style="margin-bottom:5px;">
            <strong style="color:#d4c0f7;">임종 전공 (傳功 — 일생의 진기 전수 후 좌화)</strong>
            <span class="muted"> · 후학 경험치 +48%↑ 및 돌파 +16%, 유산 영구 계승 (시전자 사망)</span>
          </div>
          <div class="controls-inline" style="margin-top:0;">
            <select id="transmit-heir-select">
              ${heirCandidates
                .map((h) => `<option value="${esc(h.id)}">${esc(fullName(h))} (${esc(REALM_NAMES[h.realm.rankIndex])} · 근골 ${h.stats.physique}/심성 ${h.stats.mind}${h.masterId === c.id ? " · 직속제자" : ""})</option>`)
                .join("") || `<option value="">전수받을 건강한 활동 제자 없음</option>`}
            </select>
            <button class="btn-sm btn-purple" data-action="transmit-qi" data-char-id="${esc(c.id)}" ${heirCandidates.length === 0 ? "disabled" : ""}>전공 시전 후 좌화</button>
          </div>
        </div>
      `
      : "";

    const punishBlock =
      c.id !== sect.leaderId && !c.crippled
        ? `
          <div class="item-card" style="border-color:rgba(217,93,93,0.45);margin-bottom:8px;">
            <div class="row">
              <div>
                <strong class="small" style="color:#f4a4a4;">사문 정리 (징계 처분)</strong>
                <div class="small muted">파문은 비급 유출·원수화 위험 / 무공 폐기는 유출 차단 대신 친밀 동문 충성 급락·정파 평판 훼손</div>
              </div>
              <div class="controls-inline" style="margin-top:0;">
                <button class="btn-sm" data-action="punish-disciple" data-char-id="${esc(c.id)}" data-mode="expel">파문 (축출)</button>
                <button class="btn-sm btn-danger" data-action="punish-disciple" data-char-id="${esc(c.id)}" data-mode="cripple">무공 폐기 (단전 파괴)</button>
              </div>
            </div>
          </div>
        `
        : "";

    specialActionsHtml = dialogueBlockHtml + transmitBlock + punishBlock;
  }

  let gearSectionHtml = "";
  if (isPlayerMember) {
    const sectGears = (sect.ownedGearIds || []).map((gid) => state.gears?.[gid]).filter(Boolean);
    const gearCards = sectGears.length
      ? sectGears
          .map((g) => {
            const isMine = g.equippedCharId === c.id;
            const holder = g.equippedCharId && state.characters?.[g.equippedCharId] ? fullName(state.characters[g.equippedCharId]) : null;
            return `
              <div class="item-card ${isMine ? "genius-card" : ""}">
                <div class="row">
                  <div>
                    <strong>${esc(g.name)}</strong>
                    <span class="badge badge-gear">${esc(GEAR_TYPE_LABELS[g.gearType] || "장비")}${g.weaponCategory ? `·${esc(g.weaponCategory)}` : ""}</span>
                    ${isMine ? `<span class="badge badge-jade">착용 중</span>` : holder ? `<span class="badge">착용: ${esc(holder)}</span>` : `<span class="badge">창고 보관</span>`}
                  </div>
                  <button class="btn-sm ${isMine ? "" : "btn-primary"}" data-action="toggle-equip-gear" data-char-id="${esc(c.id)}" data-gear-id="${esc(g.id)}">
                    ${isMine ? "장착 해제" : holder ? "회수 후 장착" : "장착"}
                  </button>
                </div>
                <div class="small muted" style="margin-top:3px;">
                  무력 +${g.powerBonus}${g.weaponCategory ? ` (${esc(g.weaponCategory)} 주력 시 +${Math.round(g.powerBonus * 1.25)})` : ""}${g.demonResist ? ` · 심마 저항 +${g.demonResist}%` : ""}
                </div>
              </div>
            `;
          })
          .join("")
      : `<div class="small muted">문파 창고에 보관 중인 개인 신병·보갑·영물이 없습니다. (10년 강호 만보경매장에서 입찰 가능)</div>`;

    gearSectionHtml = `
      <div class="panel-title" style="margin:12px 0 6px;">개인 신병 · 보갑 · 영물 (장착 보정: 무력 +${gearInfo.powerBonus}${gearInfo.demonResist ? ` · 심마저항 +${gearInfo.demonResist}%` : ""})</div>
      <div class="item-list">${gearCards}</div>
    `;
  } else if (gearInfo.gearNames.length > 0) {
    gearSectionHtml = `
      <div class="small" style="margin:8px 0;"><strong>착용 신병·보갑:</strong> ${gearInfo.gearNames.map((n) => `<span class="badge badge-gear">${esc(n)}</span>`).join(" ")}</div>
    `;
  }

  const bondEntries = Object.entries(c.bonds || {})
    .filter(([oid]) => Boolean(state.characters?.[oid]))
    .map(([oid, b]) => ({ other: state.characters[oid], bond: b }));

  const bondsHtml = bondEntries.length
    ? bondEntries
        .map(({ other, bond }) => {
          const meta = BOND_TYPE_LABELS[bond.type] || { label: bond.type, badge: "" };
          const oSect = other.sectId ? state.sects?.[other.sectId]?.name : "무소속";
          return `
            <div class="bond-card">
              <div class="row">
                <div>
                  ${charLink(other.id)} <span class="small muted">(${esc(oSect)} · ${esc(REALM_NAMES[other.realm?.rankIndex ?? 0])}${other.status === "dead" ? " · 고인" : ""})</span>
                </div>
                <span class="badge ${meta.badge}">${esc(meta.label)}</span>
              </div>
              <div class="small muted" style="margin-top:3px;">${esc(bond.reason || "강호에서 맺어진 인연")}</div>
            </div>
          `;
        })
        .join("")
    : `<div class="small muted">아직 강호나 문파에서 특별히 각인된 인연·원한이 없습니다.</div>`;

  const dl = c.detailedLore;
  const loreSectionHtml = dl
    ? `
      <div class="lore-box">
        <div class="row" style="margin-bottom:6px;">
          <strong class="small" style="color:var(--accent);">인물 열전 (AI 초상세 사료 · ${calName()} ${dl.generatedAtYear || 1}년)</strong>
          <button class="btn-sm" data-action="gen-char-lore" data-char-id="${esc(c.id)}">재편찬</button>
        </div>
        ${dl.quote ? `<div class="quote-box">"${esc(dl.quote)}"</div>` : ""}
        ${dl.appearance ? `<div class="lore-field"><div class="lore-label">외모 · 체질 징후 · 복식과 병기</div><div class="small">${esc(dl.appearance)}</div></div>` : ""}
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
        ${dl.flaw ? `<div class="lore-field"><div class="lore-label">인간적 결함 · 약점 · 심마의 근원</div><div class="small">${esc(dl.flaw)}</div></div>` : ""}
      </div>
    `
    : `
      <div class="controls-inline" style="margin:8px 0 10px;">
        <button class="btn-primary btn-sm" data-action="gen-char-lore" data-char-id="${esc(c.id)}">AI 인물 열전 상세 편찬</button>
        <span class="small muted">배분 호칭, 특수 체질, 심마, 실제 인연(호오 관계)을 반영한 열전을 영구 저장합니다.</span>
      </div>
    `;

  const equippedCount = Object.values(c.learnedArts || {}).filter((x) => x.equipped).length;
  const artEntries = Object.entries(c.learnedArts || {})
    .filter(([artId]) => Boolean(state.martialArts?.[artId]))
    .map(([artId, info]) => ({ art: state.martialArts[artId], info }))
    .sort(
      (a, b) =>
        Number(b.art.id === c.primaryArtId) - Number(a.art.id === c.primaryArtId) ||
        Number(b.info.equipped) - Number(a.info.equipped) ||
        b.info.mastery - a.info.mastery
    );

  const artsHtml = artEntries.length
    ? artEntries
        .map(({ art, info }) => {
          const isPrimary = c.primaryArtId === art.id;
          const moves = (art.lore?.moves || []).join(" · ");
          return `
            <div class="item-card ${art.isForbidden ? "forbidden-card" : isPrimary ? "genius-card" : ""}">
              <div class="row">
                <div>
                  ${artLink(art.id)}
                  ${art.isForbidden ? `<span class="badge badge-forbidden">금기 마공</span>` : ""}
                  ${isPrimary ? `<span class="badge badge-accent">주력 무공</span>` : ""}
                  ${info.equipped ? `<span class="badge badge-jade">장착 중</span>` : `<span class="badge">미장착</span>`}
                  ${info.awakened ? `<span class="badge badge-purple">초식 각성★</span>` : ""}
                  <span class="badge">${esc(REALM_NAMES[art.rankIndex])} · ${esc(art.category)} · ${esc(art.styleTag || "강")}/${esc(art.element || "무")}</span>
                </div>
                <span class="small">숙련 <strong>${fmt(info.mastery)}%</strong> · 위력 x${fmt(art.combat?.powerCoef, 2)}</span>
              </div>
              <div class="small muted" style="margin-top:3px;">
                보존: ${esc(INTEGRITY_LABELS[art.integrity] || "완본")} | 초식: ${esc(moves || "미상")}
              </div>
              ${
                isPlayerMember && !c.crippled
                  ? `<div class="controls-inline" style="margin-top:6px;">
                       <button class="btn-sm ${info.equipped ? "" : "btn-jade"}" data-action="toggle-equip-art" data-char-id="${esc(c.id)}" data-art-id="${esc(art.id)}">
                         ${info.equipped ? "장착 해제" : "수련·전투 장착"}
                       </button>
                       ${
                         !isPrimary
                           ? `<button class="btn-sm btn-primary" data-action="set-primary-art" data-char-id="${esc(c.id)}" data-art-id="${esc(art.id)}">기본 주력 무공 지정</button>`
                           : `<span class="small" style="color:var(--accent);">현재 실전 기본 주력</span>`
                       }
                     </div>`
                  : ""
              }
            </div>
          `;
        })
        .join("")
    : `<div class="small muted">습득한 무공이 없습니다.</div>`;

  const enlLogs = (c.enlightenmentLogs || []).slice().reverse();
  const enlHtml = enlLogs.length
    ? enlLogs
        .map(
          (e) => `
            <div class="enlightenment-card">
              <div class="row">
                <strong class="small" style="color:var(--jade);">${esc(e.title)}</strong>
                <span class="small muted">${esc(calName())} ${e.year}년 ${SEASONS[e.season] || ""}</span>
              </div>
              ${e.trigger ? `<div class="small muted" style="margin-top:3px;">계기: ${esc(e.trigger)}</div>` : ""}
              <div class="small" style="margin-top:3px;">${esc(e.insight)}</div>
              ${e.aftermath ? `<div class="small" style="color:#d6c5a1;margin-top:3px;">변화: ${esc(e.aftermath)}</div>` : ""}
            </div>
          `
        )
        .join("")
    : `<div class="small muted">아직 기록된 돌파·비무·문답·대성 깨달음이 없습니다.</div>`;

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
  const subtitleText = `${sectLabel} · ${hInfo?.titleLabel || c.role} · ${realmName} (${stage.label}) · ${statusLabel}`;

  const bodyHtml = `
    <div class="small muted">
      소속: ${sect ? sectLink(sect.id, sectLabel, "link-btn-accent") : "무소속 재야"} |
      출신: ${esc(c.origin)} | 재능: <strong>${esc(talent.name)}</strong> (한계 ${esc(REALM_NAMES[personalCeil])}${(c.realm?.limitBreakCount || 0) > 0 ? ` · 파경+${c.realm.limitBreakCount}` : ""}) |
      심마: <strong>${c.innerDemon || 0}/100</strong> | 복연(운): ${c.fortune ?? 50} | 충성 ${c.loyalty ?? 75} · 야망 ${c.ambition} · 연승 ${c.winStreak || 0}
    </div>
    <div class="controls-inline" style="margin-top:6px;">
      ${rankIdx === 7 ? `<span class="badge badge-supreme">자연경 대종사</span>` : ""}
      ${getPositionBadgeHtml(sect, c.id)}
      ${getTalentBadgeHtml(c)}
      ${getConBadgeHtml(c)}
      ${conFit?.matched ? `<span class="badge badge-jade" title="${esc(conFit.reasons.join(", "))}">문파 궁합: ${esc(conFit.label)}</span>` : ""}
      ${getInnerDemonBadgeHtml(c)}
      ${harmony.hasHarmony ? `<span class="badge badge-jade">내외합일 (+10%)</span>` : ""}
      ${harmony.hasElementConflict ? `<span class="badge badge-danger">음양상충 (-6%)</span>` : ""}
      ${(c.agingDecay || 0) > 0 ? `<span class="badge badge-danger">노쇠 -${c.agingDecay}</span>` : ""}
      ${(c.traits || []).map((t) => `<span class="badge">${esc(t)}</span>`).join("")}
    </div>
    ${con ? `<div class="small" style="margin-top:5px;color:#dfcefa;"><strong>체질 효능 (${esc(con.displayName)}):</strong> ${esc(con.activeDesc)}</div>` : ""}

    ${sectRelHtml}
    ${specialActionsHtml}
    ${loreSectionHtml}

    <div class="kv-grid">
      <div class="kv-item"><span class="stat-label">경지 / 경험치</span><strong>${esc(realmName)} (${fmt(c.realm?.exp, 1)}%)</strong></div>
      <div class="kv-item"><span class="stat-label">총 전투력</span><strong>${fmt(pow.total, 1)}</strong></div>
      <div class="kv-item"><span class="stat-label">체력 / 심마</span><strong>${c.stats.hp}/${c.stats.maxHp} · 심마 ${c.innerDemon || 0}</strong></div>
      <div class="kv-item"><span class="stat-label">실효 근골/오성/심성</span><strong>${eff.physique} / ${eff.insight} / ${eff.mind}</strong></div>
    </div>

    <div class="panel-title" style="margin:12px 0 6px;">장착 및 습득 무공 (장착 ${equippedCount}/3 · 장착한 무공만 자동 수련)</div>
    <div class="item-list">${artsHtml}</div>

    ${gearSectionHtml}

    <hr class="divider" />

    <div class="panel-title" style="margin:0 0 6px;">강호 인연 · 원한 (${bondEntries.length}명)</div>
    ${bondsHtml}

    <hr class="divider" />

    <div class="panel-title" style="margin:0 0 6px;">깨달음의 연대기 (${enlLogs.length}건)</div>
    ${enlHtml}

    <hr class="divider" />

    <div class="panel-title" style="margin:0 0 8px;">개인 연표 (${historyLogs.length}건)</div>
    <div class="item-list">${historyHtml}</div>
  `;

  openDetailModal(titleText, subtitleText, bodyHtml);
}

// ---------------------------------------------------------
// 상세 모달 2: 문파 상세 (후기지수/전력 비무 분리 · 사파 자릿세 · 살수 할인 · 정사마 기풍)
// ---------------------------------------------------------
function openSectDetailModal(sectId, options = {}) {
  const s = state.sects?.[sectId];
  if (!s) return;

  pushDetailNavigation("sect", sectId, options.fromBack);

  const playerSect = getPlayerSect();
  const alignRule = getAlignmentRule(s);
  const ms = ensureSectMilestones(s);
  const sup = getActiveSupremeSect();
  const isSupreme = Boolean(sup && sup.sectId === s.id);
  const regName = state.world?.regions?.[s.regionId]?.name || "중주";
  const tierName = TIER_NAMES[s.tier] || "초막";
  const ceilingRank = getSectRealmCeiling(s);
  const longevity = Math.max(0, (s.extinctYear ?? state.meta.worldYear) - (s.foundedYear || 1));

  const hierarchy = getSectHierarchy(state, s.id);
  const livingMembers = Object.values(state.characters || {}).filter((c) => c.sectId === s.id && c.status !== "dead");
  const ownedArts = (s.ownedArtIds || []).map((id) => state.martialArts?.[id]).filter(Boolean);
  const legacies = Object.values(state.legacies || {}).filter((l) => l.sectId === s.id);
  const relics = (s.relicIds || []).map((id) => state.relics?.[id]).filter(Boolean);
  const suzerain = s.suzerainId ? state.sects?.[s.suzerainId] : null;
  const parentSect = s.lineage?.parentSectId ? state.sects?.[s.lineage.parentSectId] : null;
  const vassals = (s.vassalIds || []).map((id) => state.sects?.[id]).filter((v) => v && v.status === "active");

  const posBadges = Object.entries(s.positions || {})
    .filter(([k, cid]) => cid && state.characters?.[cid] && SECT_POSITIONS[k])
    .map(([k, cid]) => `<span class="badge badge-pos">${esc(SECT_POSITIONS[k].title)}: ${charLink(cid, null, "link-btn-sub")}</span>`)
    .join(" ");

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
        ${dl.originStory ? `<div class="lore-field"><div class="lore-label">개창 · 분파 비화</div><div class="small">${esc(dl.originStory)}</div></div>` : ""}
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
        <span class="small muted">문파의 일상, 보직 권력 구도, 타 문파와의 관계 비사를 편찬해 영구 저장합니다.</span>
      </div>
    `;

  let diplomacyActionsHtml = "";
  if (!s.isPlayer && s.status === "active" && playerSect) {
    const rel = playerSect.relations?.[s.id] || 0;
    const isAllied = playerSect.pacts?.[s.id] === "alliance";
    const isMySuzerain = playerSect.suzerainId === s.id;
    const canVassal = !playerSect.suzerainId && (s.tier || 0) >= (playerSect.tier || 0) + 2 && rel >= 0;
    const locked = Boolean(playerSect.seclusionLock);
    const isPlayerSapa = playerSect.alignment === "사파";
    const extortDoneYear = (playerSect.lastExtortYear || 0) >= state.meta.worldYear;

    const myActiveChars = Object.values(state.characters || {})
      .filter((c) => c.sectId === playerSect.id && c.status === "active" && !c.crippled)
      .sort((a, b) => b.realm.rankIndex - a.realm.rankIndex);
    const charOpts = myActiveChars
      .map((c) => `<option value="${esc(c.id)}">${esc(fullName(c))} (${esc(REALM_NAMES[c.realm.rankIndex])})</option>`)
      .join("");

    const enemyTargets = livingMembers
      .filter((c) => !c.crippled)
      .sort((a, b) => b.realm.rankIndex - a.realm.rankIndex);
    const targetOpts = enemyTargets
      .map((t) => {
        const cost = getAssassinContractCost(state, t);
        return `<option value="${esc(t.id)}">${esc(fullName(t))} (${esc(REALM_NAMES[t.realm.rankIndex])} · ${cost}냥+정보2)</option>`;
      })
      .join("");

    diplomacyActionsHtml = `
      <div class="item-card" style="margin-bottom:10px;">
        <div class="small" style="margin-bottom:6px;">
          <strong>본 문파와의 외교:</strong> 우호 ${rel > 0 ? `+${rel}` : rel} (${esc(getRelationTier(rel).label)})
          ${isAllied ? `<span class="badge badge-jade" style="margin-left:4px;">혈맹 체결됨</span>` : ""}
          ${isMySuzerain ? `<span class="badge badge-accent" style="margin-left:4px;">본 문파의 종주</span>` : ""}
          ${locked ? `<span class="badge badge-jade" style="margin-left:4px;">본 문파 봉문 중 (대외 행동 중단)</span>` : ""}
        </div>
        <div class="controls-inline" style="margin-top:0;">
          <button class="btn-sm" data-action="dip-gift" data-sect-id="${esc(s.id)}" ${locked ? "disabled" : ""}>예물 증정 (120냥)</button>
          <button class="btn-sm btn-jade" data-action="dip-alliance" data-sect-id="${esc(s.id)}" ${locked || isAllied || rel < 45 ? "disabled" : ""}>혈맹 제안 (45+ · 160냥)</button>
          <button class="btn-sm" data-action="dip-joint" data-sect-id="${esc(s.id)}" ${locked || rel < 30 ? "disabled" : ""}>합동 수련·논무 (30+ · 70냥)</button>
          <button class="btn-sm btn-jade" data-action="open-lineup" data-kind="friendly_exchange" data-sect-id="${esc(s.id)}" ${locked || myActiveChars.length === 0 ? "disabled" : ""}>후기지수 교류전</button>
          <button class="btn-sm" data-action="dip-exchange-art" data-sect-id="${esc(s.id)}" ${locked || rel < 55 ? "disabled" : ""}>비급 교환 (55+ · 180냥)</button>
          <button class="btn-primary btn-sm" data-action="open-lineup" data-kind="sect_match" data-sect-id="${esc(s.id)}" ${locked || myActiveChars.length === 0 ? "disabled" : ""}>후기지수 비무</button>
          <button class="btn-sm btn-amber" data-action="open-lineup" data-kind="sect_match_full" data-sect-id="${esc(s.id)}" ${locked || myActiveChars.length === 0 ? "disabled" : ""} title="장문인과 원로까지 직접 출전하는 전력 비무 (관계 하락 큼)">장문·원로 전력 비무</button>
          ${
            isPlayerSapa
              ? `<button class="btn-sm btn-danger" data-action="dip-extort" data-sect-id="${esc(s.id)}" ${locked || extortDoneYear ? "disabled" : ""} title="사파 고유 행동: 무력으로 보호비(은자+정보)를 뜯어냅니다">${extortDoneYear ? "올해 자릿세 완료" : "사파: 자릿세 요구"}</button>`
              : ""
          }
          ${
            isMySuzerain
              ? `<button class="btn-sm btn-danger" data-action="declare-independence">산하 독립 선포</button>`
              : canVassal
                ? `<button class="btn-sm" data-action="dip-vassal" data-sect-id="${esc(s.id)}" ${locked ? "disabled" : ""}>산하 의탁 요청</button>`
                : ""
          }
        </div>
        <div class="controls-inline" style="margin-top:8px;padding-top:8px;border-top:1px dashed var(--border);">
          <span class="small muted">파견 인물:</span>
          <select id="dip-char-select" ${locked || myActiveChars.length === 0 ? "disabled" : ""}>${charOpts || `<option value="">활동 제자 없음</option>`}</select>
          <button class="btn-sm" data-action="dip-exchange-student" data-sect-id="${esc(s.id)}" ${locked || rel < 35 || myActiveChars.length === 0 ? "disabled" : ""}>1년 교환 유학 (35+ · 60냥)</button>
          <button class="btn-sm btn-purple" data-action="dip-marriage" data-sect-id="${esc(s.id)}" ${locked || (!isAllied && rel < 60) || myActiveChars.length === 0 ? "disabled" : ""}>문파 연혼 (60+ · 180냥)</button>
          <button class="btn-sm btn-danger" data-action="dip-infiltrate" data-sect-id="${esc(s.id)}" ${locked || myActiveChars.length === 0 ? "disabled" : ""}>밀정 비급 절취 (90냥)</button>
        </div>
        ${
          enemyTargets.length > 0
            ? `<div class="controls-inline" style="margin-top:8px;padding-top:8px;border-top:1px dashed rgba(217,93,93,0.35);">
                 <span class="small" style="color:#f4a4a4;"><strong>살수문 청부${isPlayerSapa ? " (사파 -25% 할인)" : ""}:</strong></span>
                 <select id="assassin-target-select" ${locked ? "disabled" : ""}>${targetOpts}</select>
                 <button class="btn-sm btn-danger" data-action="hire-assassin" data-sect-id="${esc(s.id)}" ${locked ? "disabled" : ""}>암살 청부 (발각 시 혈원·명성↓)</button>
               </div>`
            : ""
        }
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

  const membersHtml = hierarchy.groups.length
    ? hierarchy.groups
        .map(
          (grp) => `
            <div class="hierarchy-group">
              <div class="hierarchy-group-head ${grp.key === "guest" ? "guest-head" : ""}">
                <span>${esc(grp.label)} (${grp.members.length}명)</span>
              </div>
              <div class="item-list">
                ${grp.members
                  .map((c) => {
                    const pow = calculateCombatPower(state, c).total;
                    const primaryArt = getPrimaryArtObj(c);
                    const hInfo = hierarchy.byCharId[c.id];
                    const harm = checkInnerOuterHarmony(state, c);
                    return `
                      <div class="item-card ${isCenturyGenius(c) ? "genius-card" : ""}">
                        <div class="row">
                          <div>
                            ${charLink(c.id)}
                            <span class="badge ${hInfo?.isHeadSenior ? "badge-accent" : ""}">${esc(hInfo?.titleLabel || c.role)}</span>
                            ${getPositionBadgeHtml(s, c.id)}
                            ${getTalentBadgeHtml(c)}
                            ${getConBadgeHtml(c)}
                            ${harm.hasHarmony ? `<span class="badge badge-jade">내외합일</span>` : ""}
                            <span class="badge">${esc(REALM_NAMES[c.realm.rankIndex])}</span>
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
                  .join("")}
              </div>
            </div>
          `
        )
        .join("")
    : `<div class="small muted">현재 생존한 문도가 없습니다.</div>`;

  const artsHtml = ownedArts.length
    ? ownedArts
        .map(
          (a) => `
            <div class="item-card ${a.isForbidden ? "forbidden-card" : ""}">
              <div class="row">
                <div>
                  ${artLink(a.id)}
                  ${a.isForbidden ? `<span class="badge badge-forbidden">금기 마공</span>` : ""}
                  ${a.originSectId === s.id ? `<span class="badge badge-info">자파 창안</span>` : ""}
                  <span class="badge badge-accent">${esc(REALM_NAMES[a.rankIndex])}</span>
                  <span class="badge">${esc(a.category)} · ${esc(a.styleTag || "강")}/${esc(a.element || "무")} · ${esc(INTEGRITY_LABELS[a.integrity] || "완본")}</span>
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
      <span class="badge badge-info" title="${esc(alignRule.summary)}">${esc(alignRule.title)}</span>
      ${s.seclusionLock ? `<span class="badge badge-jade">봉문 중 (~${s.seclusionLock.endsYear}년)</span>` : ""}
      ${s.publicEnemy ? `<span class="badge badge-danger">무림공적</span>` : ""}
      ${parentSect ? `<span class="badge badge-purple">분파 (모문파: ${esc(parentSect.name)})</span>` : ""}
      ${s.status === "extinct" ? `<span class="badge badge-danger">멸문 (${s.extinctYear}년)</span>` : `<span class="badge badge-jade">활성</span>`}
      <span class="badge">방침: ${esc(SECT_POLICIES[s.policy || "balanced"]?.name || "중용 유지")}</span>
      <span class="badge">시설: 연무${s.facilities?.trainingGround || 0}·장경${s.facilities?.library || 0}·약방${s.facilities?.apothecary || 0}·표국${s.facilities?.escortAgency || 0}</span>
      <span class="badge">관부 우호: ${s.courtFavor || 0}</span>
    </div>

    ${diplomacyActionsHtml}

    <div class="small muted">
      개창: ${esc(calName())} ${s.foundedYear}년 (${longevity}년 · 제${s.lineage?.generationCount || 1}대) |
      개파조사: ${s.lineage?.founderId ? charLink(s.lineage.founderId, null, "link-btn-accent") : "미상"} |
      현임 수장: ${s.leaderId ? charLink(s.leaderId) : "공석"}
      ${parentSect ? ` | 모문파: ${sectLink(parentSect.id, parentSect.name, "link-btn-accent")}` : ""}
      ${suzerain ? ` | 종주: ${sectLink(suzerain.id, suzerain.name, "link-btn-accent")}` : ""}
      ${vassals.length ? ` | 산하 문파: ${vassals.map((v) => sectLink(v.id, v.name, "link-btn-sub")).join(", ")}` : ""}
    </div>
    ${posBadges ? `<div class="controls-inline" style="margin-top:6px;">${posBadges}</div>` : ""}
    ${s.schismDoctrine?.summary ? `<div class="small" style="margin-top:4px;color:#cdb6f5;"><strong>분파 무학 노선:</strong> ${esc(s.schismDoctrine.summary)}</div>` : ""}
    ${relics.length ? `<div class="small" style="margin-top:4px;color:var(--accent);"><strong>보유 문파 신물:</strong> ${relics.map((r) => `${esc(r.name)}(${esc(r.category)} · 무력+${r.powerBonus})`).join(", ")}</div>` : ""}

    ${renderHistoryBreakdownHtml(s)}

    ${loreSectionHtml}

    <div class="kv-grid">
      <div class="kv-item"><span class="stat-label">위상 / 지원 경지</span><strong>${esc(tierName)} (${esc(REALM_NAMES[ceilingRank])})</strong></div>
      <div class="kv-item"><span class="stat-label">역사 점수 / 명성</span><strong>${fmt(s.historyScore)} / ${fmt(s.resources?.reputation)}</strong></div>
      <div class="kv-item"><span class="stat-label">천하 공적 / 역대 최고</span><strong>${ms.majorFeats || 0}회 / ${esc(REALM_NAMES[ms.peakRankAchieved || 0])}</strong></div>
      <div class="kv-item"><span class="stat-label">문도 / 비급 / 유산</span><strong>${livingMembers.length}명 / ${ownedArts.length}종 / ${legacies.length}건</strong></div>
    </div>

    <div class="small" style="margin-bottom:10px;"><strong>외교 관계망:</strong> ${relHtml}</div>

    <div class="panel-title" style="margin:12px 0 6px;">배분별 생존 문도 (${livingMembers.length}명)</div>
    ${membersHtml}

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
// 상세 모달 3: 무공 상세
// ---------------------------------------------------------
function openArtDetailModal(artId, options = {}) {
  const a = state.martialArts?.[artId];
  if (!a) return;

  pushDetailNavigation("art", artId, options.fromBack);

  const realmName = REALM_NAMES[a.rankIndex ?? 0] || "삼류";
  const gen = a.evolution?.generation || 1;
  const fSpec = a.isForbidden ? FORBIDDEN_ART_TYPES[a.forbiddenType] || FORBIDDEN_ART_TYPES.blood : null;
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
        ${dl.trainingProcess ? `<div class="lore-field"><div class="lore-label">수련 과정과 주화입마 · 심마 부작용</div><div class="small">${esc(dl.trainingProcess)}</div></div>` : ""}
        ${dl.weaknessAndCounter ? `<div class="lore-field"><div class="lore-label">구조적 약점 및 파훼법</div><div class="small">${esc(dl.weaknessAndCounter)}</div></div>` : ""}
        ${dl.legacyNote ? `<div class="lore-field"><div class="lore-label">무림사적 위상</div><div class="small">${esc(dl.legacyNote)}</div></div>` : ""}
      </div>
    `
    : `
      <div class="controls-inline" style="margin:8px 0 10px;">
        <button class="btn-primary btn-sm" data-action="gen-art-lore" data-art-id="${esc(a.id)}">AI 무학 해설서 상세 편찬</button>
        <span class="small muted">경맥 운기 원리, 묘리·속성 발현, 초식별 기수식·궤적·파훼법을 영구 저장합니다.</span>
      </div>
    `;

  const movesHtml = (a.lore?.moves || []).length
    ? a.lore.moves.map((m, idx) => `<span class="badge">${idx + 1}초 · ${esc(m)}</span>`).join(" ")
    : `<span class="small muted">기록된 초식 없음</span>`;

  const counterHtml = (a.combat?.counterTags || []).map((t) => `<span class="badge badge-jade">${esc(t)}</span>`).join(" ") || `<span class="small muted">없음</span>`;
  const weakHtml = (a.combat?.weakTags || []).map((t) => `<span class="badge badge-danger">${esc(t)}</span>`).join(" ") || `<span class="small muted">없음</span>`;

  const notes = (a.enlightenmentNotes || []).slice().reverse();
  const notesHtml = notes.length
    ? notes
        .map(
          (n) => `
            <div class="enlightenment-card">
              <div class="row">
                <strong class="small" style="color:var(--jade);">${n.charId ? charLink(n.charId, n.charName, "link-btn-accent") : esc(n.charName || "고수")}</strong>
                <span class="small muted">${esc(calName())} ${n.year}년 · ${esc(n.kind || "깨달음")}</span>
              </div>
              <div class="small" style="margin-top:3px;">${esc(n.text)}</div>
            </div>
          `
        )
        .join("")
    : `<div class="small muted">아직 기록된 창안·비무·문답·대성 영감이 없습니다.</div>`;

  const childHtml = childArts.length
    ? childArts
        .map((ch) => {
          const branchTag = ch.evolution?.schismDoctrine ? `<span class="badge badge-purple" style="margin-left:3px;">분파분화</span>` : "";
          return `${artLink(ch.id)}${branchTag}`;
        })
        .join(", ")
    : "없음";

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
                  ${info.equipped ? `<span class="badge badge-jade">장착</span>` : ""}
                  ${info.awakened ? `<span class="badge badge-purple">각성★</span>` : ""}
                  ${c.status === "dead" ? `<span class="badge">고인</span>` : ""}
                </div>
                <span class="small">숙련 <strong>${fmt(info.mastery)}%</strong> · ${sect ? sectLink(sect.id, sect.name, "link-btn-sub") : "무소속"}</span>
              </div>
            </div>
          `;
        })
        .join("")
    : `<div class="small muted">이 무공을 익힌 기록이 없습니다.</div>`;

  const subtitleText = `${a.isForbidden ? `[금기 마공 · ${fSpec?.name || "마공"}] ` : ""}${a.category} · ${STYLE_LABELS[a.styleTag] || a.styleTag || "강"} · ${ELEMENT_LABELS[a.element] || "무속성"} · ${realmName}급 · ${gen}세대 · ${INTEGRITY_LABELS[a.integrity] || "완본"}`;

  const bodyHtml = `
    <div class="small muted">
      창안: ${esc(calName())} ${a.createdYear || 1}년 |
      창안자: ${a.creatorId ? charLink(a.creatorId, null, "link-btn-accent") : "미상"} |
      발원 세력: ${a.originSectId ? sectLink(a.originSectId, null, "link-btn-accent") : "재야 · 고대 유산"}
    </div>
    ${
      a.isForbidden && fSpec
        ? `<div class="item-card forbidden-card" style="margin-top:8px;">
             <div class="small" style="color:#ffbbbb;">
               <strong>금기 마공 (${esc(fSpec.name)}):</strong> 수련 속도 ×${fSpec.speedMult} · 실전 위력 +${Math.round(fSpec.powerBonus * 100)}% / 수련·실전마다 심마 누적 · 마교 외 공개 실전 시 '무림공적' 발각 위험
             </div>
           </div>`
        : ""
    }
    ${a.evolution?.schismDoctrine ? `<div class="small" style="margin-top:4px;color:#cdb6f5;"><strong>분파 분화 노선:</strong> ${esc(a.evolution.schismDoctrine)}</div>` : ""}

    ${loreSectionHtml}

    <div class="kv-grid">
      <div class="kv-item"><span class="stat-label">무공 등급 / 세대</span><strong>${esc(realmName)} (${gen}세대)</strong></div>
      <div class="kv-item"><span class="stat-label">묘리 / 기운 속성</span><strong>${esc(a.styleTag || "강")} / ${esc(a.element || "무")}</strong></div>
      <div class="kv-item"><span class="stat-label">보존 상태</span><strong>${esc(INTEGRITY_LABELS[a.integrity] || "완본")}</strong></div>
      <div class="kv-item"><span class="stat-label">위력 계수</span><strong>x${fmt(a.combat?.powerCoef, 2)}</strong></div>
    </div>

    <div class="item-card" style="margin-bottom:10px;">
      <div class="small">${esc(a.lore?.summary || "전해지는 해설이 없습니다.")}</div>
      <div class="controls-inline" style="margin-top:8px;">${movesHtml}</div>
    </div>

    <div class="item-card" style="margin-bottom:10px;">
      <div class="small"><strong>상성 유리:</strong> ${counterHtml} | <strong>상성 불리:</strong> ${weakHtml}</div>
      <div class="small" style="margin-top:4px;"><strong>원류 비급:</strong> ${parentArt ? artLink(parentArt.id) : "1세대 원전"} | <strong>파생·분화 계보:</strong> ${childHtml}</div>
      <div class="small" style="margin-top:4px;"><strong>소장 문파:</strong> ${holdingSects.length ? holdingSects.map((s) => sectLink(s.id)).join(", ") : "없음 (실전)"}</div>
    </div>

    <div class="panel-title" style="margin:12px 0 6px;">전승 · 창안 · 비무 · 대성 깨달음 (${notes.length}건)</div>
    ${notesHtml}

    <hr class="divider" />

    <div class="panel-title" style="margin:0 0 6px;">습득 무인 (${learners.length}명)</div>
    <div class="item-list">${learnersHtml}</div>
  `;

  openDetailModal(a.name, subtitleText, bodyHtml);
}

// ---------------------------------------------------------
// 상세 모달 4: 본격 전투씬 + 합격진 + 비무 중 깨달음 + 합(合) 공방 기록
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
  const isFriendly = matchResult.log?.type === "friendly_exchange";
  const isJunior = matchResult.juniorOnly === true || matchResult.log?.outcome?.juniorOnly === true;
  const scopeTag = isWar ? "생사 전면 혈전" : isFriendly ? "후기지수 친선 교류전" : isJunior ? "후기지수 연승 비무" : "장문·원로 전력 비무";
  const title = titleOverride || `${isWar ? "전면 문파전" : isFriendly ? "후기지수 교류전" : isJunior ? "후기지수 비무" : "전력 문파 비무"}: ${matchResult.winnerSectName} 승`;
  const subtitle = `${matchResult.winnerSectName} vs ${matchResult.loserSectName} · ${scopeTag} · 총 ${(matchResult.matches || []).length}전`;
  const schismMeta = matchResult.schismMeta || matchResult.log?.outcome?.schismMeta;
  const formA = matchResult.formationA || matchResult.log?.outcome?.formationA;
  const formB = matchResult.formationB || matchResult.log?.outcome?.formationB;

  const allCombatEnls = matchResult.combatEnlightenments ||
    (matchResult.matches || []).flatMap((m) => m.combatEnlightenments || []);

  const combatEnlBanner = allCombatEnls.length
    ? `<div class="enlightenment-card" style="margin-bottom:10px;">
         <div class="small" style="font-weight:700;color:var(--jade);margin-bottom:3px;">비무 중 실전 깨달음 발현 (${allCombatEnls.length}건)</div>
         ${allCombatEnls
           .map((ce) => `<div class="small">${charLink(ce.charId, ce.charName, "link-btn-accent")}: ${esc(ce.enlightenmentEntry?.insight || ce.log?.narrative || "")}</div>`)
           .join("")}
       </div>`
    : "";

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
          const artText = snap.primaryArtId ? artLink(snap.primaryArtId, snap.primaryArtName, "link-btn-sub") : esc(snap.primaryArtName);
          const tagBadges = [
            countered.length ? `<span class="badge badge-jade">유리: ${esc(countered.join(", "))}</span>` : "",
            weakened.length ? `<span class="badge badge-danger">불리: ${esc(weakened.join(", "))}</span>` : "",
            snap?.formation?.active ? `<span class="badge badge-formation">${esc(snap.formation.name)}</span>` : "",
            snap?.isForbiddenUsed ? `<span class="badge badge-forbidden">금기 마공</span>` : "",
            snap?.gearNames?.length ? `<span class="badge badge-gear">신병: ${esc(snap.gearNames.join(", "))}</span>` : "",
            snap?.bondMod?.label ? `<span class="badge badge-purple">${esc(snap.bondMod.label)}</span>` : "",
            snap?.harmony?.hasHarmony ? `<span class="badge badge-info">내외합일</span>` : "",
            (snap?.breakdown?.relicBonus || 0) > 0 ? `<span class="badge badge-accent">신물</span>` : ""
          ].filter(Boolean).join(" ");
          return `
            <div class="small" style="margin-top:3px;">
              ${charLink(charId)}: 전투력 ${fmt(snap.total, 1)} · '${artText}' (상성 x${fmt(snap.matchup?.multiplier ?? 1, 2)}) ${tagBadges}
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
            <div>
              ${m.lifeDeathBreak ? `<span class="badge badge-genius">생사경 파경!</span>` : ""}
              ${m.demonCleansed ? `<span class="badge badge-jade">원수 참살 · 심마 해소 돈오!</span>` : ""}
              ${(m.combatEnlightenments || []).length ? `<span class="badge badge-jade">실전 깨달음!</span>` : ""}
              <span class="badge ${m.lethalKill ? "badge-danger" : "badge-accent"}">${esc(m.winnerName)} 승 (${m.roundsPlayed}합${m.lethalKill ? " · 전사" : ""})</span>
            </div>
          </div>
          ${snapHtml}
          <div class="round-list">${roundsHtml}</div>
        </div>
      `;
    })
    .join("");

  const highlight = matchResult.log?.outcome?.highlight;
  const schismBanner = schismMeta
    ? `<div class="item-card" style="border-color:var(--purple);margin-bottom:10px;">
         <div class="small" style="color:#cdb6f5;">
           <strong>모문파 · 분파 정통성 대결:</strong> ${esc(schismMeta.parentSectName)} vs ${esc(schismMeta.branchSectName)}
           ${schismMeta.sharedOriginArtName ? ` (공통 원류: ${esc(schismMeta.sharedOriginArtName)})` : ""}
         </div>
       </div>`
    : "";

  const formationBanner =
    formA?.active || formB?.active
      ? `<div class="formation-banner">
           <strong>사형제 합격진 발동:</strong>
           ${formA?.active ? ` ${esc(formA.name)} (${esc(formA.rootArtName)} · 전투력 ×${formA.powerMult.toFixed(2)} · 상성 불리 반감)` : ""}
           ${formB?.active ? ` / 상대 ${esc(formB.name)} (${esc(formB.rootArtName)})` : ""}
         </div>`
      : "";

  const bodyHtml = `
    ${schismBanner}
    ${formationBanner}
    ${combatEnlBanner}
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
  if (narEl && matchResult.log?.narrative) narEl.textContent = matchResult.log.narrative;
  const hlEl = document.getElementById("match-modal-highlight");
  if (hlEl && matchResult.log?.outcome?.highlight) {
    hlEl.textContent = `결정적 찰나: ${matchResult.log.outcome.highlight}`;
    hlEl.style.display = "block";
  }
  const sceneWrap = document.getElementById("match-modal-scene-wrap");
  if (sceneWrap) sceneWrap.innerHTML = buildBattleSceneBlockHtml(matchResult.log);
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
    combatEnlightenments: duel.combatEnlightenments || [],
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

  const playerEnls = (matchResult.combatEnlightenments || []).filter(
    (ce) => state.characters?.[ce.charId]?.sectId === state.meta.playerSectId
  );
  for (const ce of playerEnls.slice(0, 2)) {
    await generateEnlightenmentWithAI(state, {
      kind: "combat_enlightenment",
      charId: ce.charId,
      artId: ce.artId,
      enlightenmentEntry: ce.enlightenmentEntry,
      log: ce.log,
      extra: ce.extra
    });
  }
  if (playerEnls.length > 0) {
    commitAndRender();
  }
}

// =========================================================
// 전투 전 출전 편성 모달 (후기지수 비무 vs 장문·원로 전력전 분리)
// =========================================================
const JUNIOR_ONLY_KINDS = new Set([
  "sect_match",
  "friendly_exchange",
  "envoy_friendly",
  "envoy_challenge"
]);

function getEnemyScoutList(kind, targetSectId) {
  const juniorOnly = JUNIOR_ONLY_KINDS.has(kind);
  let enemySect = targetSectId ? state.sects?.[targetSectId] : null;
  let count = 3;

  if (kind === "secret_realm") {
    enemySect = state.world.pendingSecretRealm?.rivalSectId
      ? state.sects?.[state.world.pendingSecretRealm.rivalSectId]
      : null;
    count = 1;
  } else if (kind === "crisis_stage12") {
    const crisis = state.world.activeCrisis;
    enemySect = crisis?.antagonistSectId ? state.sects?.[crisis.antagonistSectId] : null;
    count = 1;
  } else if (kind === "crisis_stage3") {
    const crisis = state.world.activeCrisis;
    enemySect = crisis?.antagonistSectId ? state.sects?.[crisis.antagonistSectId] : null;
    count = 3;
  } else if (kind === "envoy_friendly" || kind === "envoy_challenge" || kind === "envoy_challenge_full") {
    enemySect = enemySect || (state.world.pendingEnvoy?.fromSectId ? state.sects?.[state.world.pendingEnvoy.fromSectId] : null);
    count = 3;
  } else if (kind === "envoy_raid") {
    enemySect = enemySect || (state.world.pendingEnvoy?.fromSectId ? state.sects?.[state.world.pendingEnvoy.fromSectId] : null);
    count = 4;
  } else if (kind === "assassin_guard") {
    const raid = state.world.pendingAssassin;
    const rankName = REALM_NAMES[raid?.assassinRank ?? 2] || "일류";
    return {
      enemySectName: `살수문 흑의 자객 (추정 ${rankName} · 암기술/독)`,
      fighters: [],
      slotCount: 1,
      juniorOnly: false,
      assassinHint: raid?.desc || "어둠 속 기습 자객을 막아낼 호위 고수를 지정하세요."
    };
  } else if (kind === "tournament") {
    const rivals = Object.values(state.characters || {})
      .filter((c) => c.status === "active" && !c.crippled && c.sectId !== state.meta.playerSectId)
      .sort((a, b) => calculateCombatPower(state, b).total - calculateCombatPower(state, a).total)
      .slice(0, 3);
    return { enemySectName: "대회 우승 후보군", fighters: rivals, slotCount: 1, juniorOnly: false };
  }

  if (!enemySect) return { enemySectName: "적대 세력", fighters: [], slotCount: count, juniorOnly };

  const rawPool = juniorOnly
    ? getJuniorEligibleMembers(state, enemySect.id).members
    : Object.values(state.characters || {}).filter(
        (c) => c.sectId === enemySect.id && c.status === "active" && !c.crippled
      );

  const sorted = rawPool
    .slice()
    .sort((a, b) => calculateCombatPower(state, b).total - calculateCombatPower(state, a).total);

  if (kind === "crisis_stage12" && state.world.activeCrisis) {
    const idx = state.world.activeCrisis.stage === 1 ? Math.min(sorted.length - 1, 2) : Math.min(sorted.length - 1, 1);
    return { enemySectName: enemySect.name, fighters: sorted[idx] ? [sorted[idx]] : [], slotCount: 1, juniorOnly: false };
  }

  return { enemySectName: enemySect.name, fighters: sorted.slice(0, count), slotCount: count, juniorOnly };
}

function openLineupModal(kind, targetSectId = null) {
  const playerSect = getPlayerSect();
  if (!playerSect) return;

  const juniorOnly = JUNIOR_ONLY_KINDS.has(kind);
  const eligibility = juniorOnly
    ? getJuniorEligibleMembers(state, playerSect.id)
    : {
        members: Object.values(state.characters || {}).filter(
          (c) => c.sectId === playerSect.id && c.status === "active" && !c.crippled
        ),
        fallbackUsed: false,
        excludedCount: 0
      };

  const activeMembers = eligibility.members
    .slice()
    .sort((a, b) => calculateCombatPower(state, b).total - calculateCombatPower(state, a).total);

  if (activeMembers.length === 0) {
    showNotice("출전 가능한 건강한 활동 제자가 없습니다.", true);
    return;
  }

  const scout = getEnemyScoutList(kind, targetSectId);
  const slotCount = Math.min(scout.slotCount, activeMembers.length);

  const slots = [];
  for (let i = 0; i < slotCount; i++) {
    const c = activeMembers[i];
    const pArt = getPrimaryArtEntry(state, c)?.art || null;
    slots.push({ charId: c.id, artId: pArt?.id || "" });
  }

  const titleMap = {
    sect_match: `후기지수 문파 비무 편성 (vs ${scout.enemySectName})`,
    sect_match_full: `장문·원로 전력 비무 편성 (vs ${scout.enemySectName})`,
    friendly_exchange: `후기지수 친선 교류전 편성 (vs ${scout.enemySectName})`,
    envoy_friendly: `사신 초청 후기지수 교류전 편성 (vs ${scout.enemySectName})`,
    envoy_challenge: `후기지수 도전장 응전 편성 (vs ${scout.enemySectName})`,
    envoy_challenge_full: `전력 도전장 응전 편성 (vs ${scout.enemySectName})`,
    envoy_raid: `산문 방어 전면 혈전 편성 (vs ${scout.enemySectName})`,
    assassin_guard: `살수문 야습 호위 편성`,
    secret_realm: `강호 비경 쟁탈전 대표 편성`,
    tournament: `천하비무대회 대표 출전 편성`,
    crisis_stage12: `천하 위기 선봉 토벌 편성`,
    crisis_stage3: `천하 위기 최종 결전 3인 편성`
  };

  ui.lineupContext = {
    kind,
    juniorOnly,
    fallbackUsed: eligibility.fallbackUsed,
    excludedCount: eligibility.excludedCount,
    targetSectId,
    title: titleMap[kind] || "출전 편성",
    enemySectName: scout.enemySectName,
    enemyFighters: scout.fighters,
    assassinHint: scout.assassinHint || null,
    slotCount,
    slots
  };

  renderLineupModal();
  document.getElementById("lineup-modal").classList.add("open");
}

function closeLineupModal() {
  ui.lineupContext = null;
  document.getElementById("lineup-modal").classList.remove("open");
}

function renderLineupModal() {
  const ctx = ui.lineupContext;
  if (!ctx) return;

  const playerSect = getPlayerSect();
  const rawMembers = ctx.juniorOnly
    ? getJuniorEligibleMembers(state, playerSect.id).members
    : Object.values(state.characters || {}).filter(
        (c) => c.sectId === playerSect.id && c.status === "active" && !c.crippled
      );

  const activeMembers = rawMembers
    .slice()
    .sort((a, b) => calculateCombatPower(state, b).total - calculateCombatPower(state, a).total);

  document.getElementById("lineup-modal-title").textContent = ctx.title;
  document.getElementById("lineup-modal-subtitle").textContent = ctx.juniorOnly
    ? ctx.fallbackUsed
      ? "후기지수 비무 규정 — 현재 제자층이 얇아 예외적으로 상급 문도 출전이 허용되었습니다."
      : `후기지수 비무 규정 — 양 문파 모두 장문인·장로(${ctx.excludedCount}명)를 제외하고 일대·이대·삼대 제자들만 출전합니다.`
    : ctx.slotCount > 1
      ? "전력 출동 — 장문인과 원로까지 포함한 최정예를 편성하세요. 같은 배분 사형제 2~3인이 같은 원류 무공을 들면 합격진이 발동합니다."
      : "출전할 대표 고수와 이번 대결에서 펼칠 주력 무공을 지정하세요.";

  const slotNames =
    ctx.slotCount === 1
      ? ["대표 출전"]
      : ["1번 · 선봉", "2번 · 중견", "3번 · 부장", "4번 · 대장"];

  const uniqueCharCount = new Set(ctx.slots.map((s) => s.charId)).size;
  const formation = uniqueCharCount === ctx.slots.length
    ? evaluateFormationSynergy(state, ctx.slots)
    : { active: false };

  const formationHtml = formation.active
    ? `<div class="formation-banner">
         <strong>사형제 합격진 활성: ${esc(formation.name)}</strong> — 공통 원류 '${esc(formation.rootArtName)}' (${formation.count}인 동배분) · 해당 제자 전투력 <strong>+${Math.round((formation.powerMult - 1) * 100)}%</strong> · 상성 불리 반감!
       </div>`
    : ctx.slotCount >= 2
      ? `<div class="small muted" style="margin-bottom:8px;">합격진 팁: 같은 배분 사형제 2~3명이 같은 원류 계보의 무공을 주력으로 선택하면 양의진(+12%)·삼재진(+20%)이 발동합니다.</div>`
      : "";

  const enemyHtml = ctx.enemyFighters.length
    ? ctx.enemyFighters
        .map((e, idx) => {
          const pArt = getPrimaryArtEntry(state, e)?.art || null;
          const pow = calculateCombatPower(state, e).total;
          const con = getConstitutionInfo(e);
          const sectName = e.sectId ? state.sects?.[e.sectId]?.name || "" : "재야";
          return `
            <div class="lineup-slot">
              <div class="lineup-slot-head">
                <span>${esc(ctx.kind === "tournament" ? `우승 후보 ${idx + 1}` : slotNames[idx] || `${idx + 1}번`)}</span>
                <span class="badge badge-danger">무력 ${fmt(pow, 1)}</span>
              </div>
              <div class="small">
                <strong>${esc(fullName(e))}</strong>
                <span class="muted">(${esc(sectName)} · ${esc(e.role)} · ${esc(REALM_NAMES[e.realm.rankIndex])} · HP ${e.stats.hp}/${e.stats.maxHp})</span>
                ${con ? `<span class="badge badge-con">${esc(con.displayName)}</span>` : ""}
              </div>
              <div class="small muted" style="margin-top:4px;">
                예상 주력: <strong>${esc(pArt ? pArt.name : "기본 무술")}</strong>
                ${pArt ? `(${esc(pArt.category)} · ${esc(pArt.styleTag || "강")}/${esc(pArt.element || "무")})` : ""}
              </div>
              ${
                pArt
                  ? `<div class="lineup-preview-line">
                       <span class="badge badge-jade">적 유리: ${esc((pArt.combat?.counterTags || []).join(", ") || "없음")}</span>
                       <span class="badge badge-danger">적 약점: ${esc((pArt.combat?.weakTags || []).join(", ") || "없음")}</span>
                     </div>`
                  : ""
              }
            </div>
          `;
        })
        .join("")
    : `<div class="lineup-slot"><div class="small muted">${esc(ctx.assassinHint || "사전 정찰된 적 고수가 없습니다.")}</div></div>`;

  const playerHtml = ctx.slots
    .map((slot, idx) => {
      const char = state.characters?.[slot.charId] || activeMembers[0];
      const charOpts = activeMembers
        .map(
          (m) =>
            `<option value="${esc(m.id)}" ${m.id === char.id ? "selected" : ""}>${esc(fullName(m))} (${esc(REALM_NAMES[m.realm.rankIndex])} · ${typeof m.absGen === "number" ? `${m.absGen}배분` : "객경"} · HP ${m.stats.hp}/${m.stats.maxHp})</option>`
        )
        .join("");

      const learnedArts = Object.entries(char.learnedArts || {})
        .filter(([aid]) => Boolean(state.martialArts?.[aid]))
        .map(([aid, info]) => ({ art: state.martialArts[aid], info }))
        .sort((a, b) => Number(b.info.equipped) - Number(a.info.equipped) || b.info.mastery - a.info.mastery);

      const artOpts = learnedArts.length
        ? learnedArts
            .map(({ art, info }) => {
              const tag = `${art.isForbidden ? "[마공]" : ""}${info.awakened ? "★" : ""}`;
              return `<option value="${esc(art.id)}" ${art.id === slot.artId ? "selected" : ""}>${esc(art.name)}${tag} (${esc(art.category)}·${esc(art.styleTag || "강")}·숙련${info.mastery}%)</option>`;
            })
            .join("")
        : `<option value="">기본 무술</option>`;

      const targetEnemy = ctx.enemyFighters[idx] || ctx.enemyFighters[0] || null;
      const inFormation = formation.active && formation.memberIds.includes(char.id);
      const previewPow = calculateCombatPower(state, char, targetEnemy, {
        artId: slot.artId || null,
        isRealCombat: ctx.kind !== "friendly_exchange" && ctx.kind !== "envoy_friendly",
        formation: inFormation ? formation : null
      });
      const mu = previewPow.matchup;
      const bm = previewPow.bondMod;
      const hpRatio = char.stats.hp / Math.max(1, char.stats.maxHp);

      return `
        <div class="lineup-slot">
          <div class="lineup-slot-head">
            <span>${esc(slotNames[idx] || `${idx + 1}번`)}</span>
            <span class="badge badge-accent">예상 전투력 ${fmt(previewPow.total, 1)}</span>
          </div>
          <div class="form-grid" style="margin-top:0;gap:6px;">
            <select data-action="lineup-char-change" data-slot-idx="${idx}">${charOpts}</select>
            <select data-action="lineup-art-change" data-slot-idx="${idx}">${artOpts}</select>
          </div>
          <div class="lineup-preview-line">
            ${inFormation ? `<span class="badge badge-formation">${esc(formation.name)} 적용</span>` : ""}
            ${
              mu.multiplier > 1
                ? `<span class="badge badge-jade">상성 유리 (×${fmt(mu.multiplier, 2)} · ${esc(mu.countered.join(", "))})</span>`
                : mu.multiplier < 1
                  ? `<span class="badge badge-danger">상성 불리 (×${fmt(mu.multiplier, 2)} · ${esc(mu.weakened.join(", "))})</span>`
                  : `<span class="badge">상성 호각 (×1.00)</span>`
            }
            ${previewPow.isForbiddenUsed ? `<span class="badge badge-forbidden">마공 발각 위험</span>` : ""}
            ${bm?.label ? `<span class="badge badge-purple">${esc(bm.label)}</span>` : ""}
            ${previewPow.harmony?.hasHarmony ? `<span class="badge badge-info">내외합일 +10%</span>` : ""}
            ${hpRatio < 0.7 ? `<span class="badge badge-danger">체력 저하 (${Math.round(hpRatio * 100)}%)</span>` : ""}
          </div>
        </div>
      `;
    })
    .join("");

  document.getElementById("lineup-modal-body").innerHTML = `
    ${formationHtml}
    <div class="lineup-grid">
      <div>
        <div class="small muted" style="margin-bottom:6px;"><strong>상대 정찰 (${esc(ctx.enemySectName)}${ctx.juniorOnly ? " · 후기지수" : ""})</strong></div>
        ${enemyHtml}
      </div>
      <div>
        <div class="small muted" style="margin-bottom:6px;"><strong>본 문파 출전 편성 (${ctx.juniorOnly ? "후기지수 제자" : "전력 최정예"} · 중복 불가)</strong></div>
        ${playerHtml}
      </div>
    </div>
    <div class="controls-inline" style="justify-content:flex-end;margin-top:14px;">
      <button class="btn-sm" data-action="close-lineup">취소</button>
      <button class="btn-primary" data-action="confirm-lineup">이 편성으로 출전 개시</button>
    </div>
  `;
}

async function confirmLineupAndExecute() {
  const ctx = ui.lineupContext;
  if (!ctx) return;

  const ids = ctx.slots.map((s) => s.charId);
  if (new Set(ids).size !== ids.length) {
    showNotice("같은 제자를 여러 순번에 중복 출전시킬 수 없습니다.", true);
    return;
  }

  const teamAPlan = ctx.slots.map((s) => ({ charId: s.charId, artId: s.artId || null }));
  const { kind, targetSectId, juniorOnly } = ctx;
  closeLineupModal();

  if (kind === "sect_match" || kind === "sect_match_full" || kind === "friendly_exchange") {
    const res = simulateSectMatch(state, state.meta.playerSectId, targetSectId, {
      mode: "winner_stays",
      friendly: kind === "friendly_exchange",
      juniorOnly,
      teamAPlan
    });
    if (!res.ok) { showNotice(res.reason, true); return; }
    showNotice(res.log.narrative);
    commitAndRender();
    openMatchResultModal(res);
    await runBattleSceneAI(res, kind === "friendly_exchange" ? "friendly" : "match");
    return;
  }

  if (kind === "envoy_friendly" || kind === "envoy_challenge" || kind === "envoy_challenge_full" || kind === "envoy_raid") {
    const choiceKey = kind === "envoy_raid" ? "defend_lineup" : "accept_lineup";
    const res = resolveEnvoy(state, choiceKey, { teamAPlan });
    if (!res.ok) { showNotice(res.reason, true); return; }
    showNotice(res.log?.narrative || "사신 대결을 마쳤습니다.");
    commitAndRender();
    if (res.matchResult) {
      const titlePrefix =
        kind === "envoy_raid" ? "산문 방어 전면전" :
        kind === "envoy_friendly" ? "후기지수 친선 교류전" :
        kind === "envoy_challenge_full" ? "전력 도전장 응전" : "후기지수 도전장 응전";
      openMatchResultModal(res.matchResult, `${titlePrefix}: ${res.matchResult.winnerSectName} 승`);
      await runBattleSceneAI(res.matchResult, res.battleKind || "match");
    }
    return;
  }

  if (kind === "assassin_guard") {
    const res = resolveAssassinRaid(state, "guard", { teamAPlan });
    if (!res.ok) { showNotice(res.reason, true); return; }
    showNotice(res.log.narrative, !res.won);
    commitAndRender();
    if (res.duel) {
      const pSect = getPlayerSect();
      const wrapped = wrapSingleDuelAsMatchResult(
        res.duel,
        res.log,
        pSect?.name || "본 문파",
        "살수문 자객",
        res.won
      );
      openMatchResultModal(wrapped, `살수문 야습 방어전: ${res.won ? "자객 격퇴" : "호위 실패"}`);
      await runBattleSceneAI(wrapped, "assassin");
    }
    return;
  }

  if (kind === "secret_realm") {
    const realmBefore = state.world.pendingSecretRealm;
    const res = resolveSecretRealm(state, { skip: false, teamAPlan });
    if (!res.ok) { showNotice(res.reason, true); return; }
    showNotice(res.log.narrative, !res.won);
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
    return;
  }

  if (kind === "tournament") {
    const res = runTournament(state, { teamAPlan });
    if (!res.ok) { showNotice(res.reason, true); return; }
    showNotice(res.log.narrative);
    commitAndRender();
    if (getApiKey()) {
      await enrichEventsWithAI(state, [res.log]);
      commitAndRender();
    }
    return;
  }

  if (kind === "crisis_stage12" || kind === "crisis_stage3") {
    const crisisBefore = getCrisisSummary(state);
    const res = resolveCrisisAction(state, "dispatch", { teamAPlan });
    if (!res.ok) { showNotice(res.reason, true); return; }
    const msg = res.endLog?.narrative || res.log?.narrative || res.matchResult?.log?.narrative || "위기 결전을 수행했습니다.";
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
  }
}

// =========================================================
// 10년 주기 강호 만보경매장 입찰 모달
// =========================================================
function openAuctionModal() {
  if (!state.world.pendingAuction) {
    showNotice("현재 개장 중인 강호 경매장이 없습니다.", true);
    return;
  }
  renderAuctionModal();
  document.getElementById("auction-modal").classList.add("open");
}

function closeAuctionModal() {
  document.getElementById("auction-modal").classList.remove("open");
}

function renderAuctionModal() {
  const auc = state.world.pendingAuction;
  const playerSect = getPlayerSect();
  if (!auc || !playerSect) {
    closeAuctionModal();
    return;
  }

  const reserved = auc.lots
    .filter((l) => l.highestBidderId === playerSect.id)
    .reduce((sum, l) => sum + l.currentBid, 0);
  const avail = Math.max(0, (playerSect.resources.silver || 0) - reserved);

  document.getElementById("auction-modal-title").textContent = auc.title;
  document.getElementById("auction-modal-subtitle").textContent =
    `보유 은자 ${fmt(playerSect.resources.silver)}냥 · 입찰 예약 ${fmt(reserved)}냥 · 추가 입찰 가능 ${fmt(avail)}냥`;

  const lotsHtml = auc.lots
    .map((lot) => {
      const isLeading = lot.highestBidderId === playerSect.id;
      const nextPrice = lot.highestBidderId ? lot.currentBid + lot.minIncrement : lot.currentBid;
      const canBid = !isLeading && avail >= nextPrice;
      const kindBadge =
        lot.kind === "gear" ? `<span class="badge badge-gear">개인 장비</span>` :
        lot.kind === "elixir" ? `<span class="badge badge-jade">천지영약</span>` :
        lot.kind === "forbidden_art" ? `<span class="badge badge-forbidden">금기 마공</span>` :
        `<span class="badge badge-purple">고대 잔결</span>`;

      return `
        <div class="auction-lot-card ${isLeading ? "leading" : ""}">
          <div class="row">
            <div>
              <strong>${esc(lot.title)}</strong>
              ${kindBadge}
              ${isLeading ? `<span class="badge badge-jade">본 문파 최고가</span>` : ""}
            </div>
            <span class="small">현재가 <strong>${fmt(lot.currentBid)}냥</strong> (${esc(lot.highestBidderName)})</span>
          </div>
          <div class="small muted" style="margin-top:4px;">${esc(lot.desc)}</div>
          <div class="controls-inline">
            <button class="btn-sm ${isLeading ? "" : "btn-primary"}" data-action="bid-auction-lot" data-lot-id="${esc(lot.id)}" ${canBid ? "" : "disabled"}>
              ${isLeading ? "최고가 유지 중" : `${fmt(nextPrice)}냥 입찰 (+${lot.minIncrement})`}
            </button>
          </div>
        </div>
      `;
    })
    .join("");

  document.getElementById("auction-modal-body").innerHTML = `
    <div class="item-list">${lotsHtml}</div>
    <div class="controls-inline" style="justify-content:flex-end;margin-top:14px;">
      <button class="btn-sm" data-action="close-auction">잠시 나가기</button>
      <button class="btn-primary" data-action="finalize-auction">경매 마감 및 낙찰 정산</button>
    </div>
  `;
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
// 전역 이벤트 위임 (클릭 · 변경 · 입력 · 제출)
// =========================================================
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") {
    closeAuctionModal();
    closeLineupModal();
    closeDetailModal();
    closeSettingsModal();
  }
});

document.addEventListener("click", async (e) => {
  if (e.target.id === "auction-modal") { closeAuctionModal(); return; }
  if (e.target.id === "lineup-modal") { closeLineupModal(); return; }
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
  else if (action === "close-lineup") closeLineupModal();
  else if (action === "open-lineup") openLineupModal(btn.dataset.kind, btn.dataset.sectId || null);
  else if (action === "confirm-lineup") await confirmLineupAndExecute();
  else if (action === "open-auction") openAuctionModal();
  else if (action === "close-auction") closeAuctionModal();
  else if (action === "open-player-sect") openSectDetailModal(state.meta.playerSectId);
  else if (action === "open-char-detail") openCharacterDetailModal(btn.dataset.charId);
  else if (action === "open-sect-detail") openSectDetailModal(btn.dataset.sectId);
  else if (action === "open-art-detail") openArtDetailModal(btn.dataset.artId);
  else if (action === "open-log-scene") openSavedLogSceneModal(btn.dataset.logId);
  else if (action === "toggle-map-dip") {
    ui.showMapDiplomacy = !ui.showMapDiplomacy;
    renderAll();
  }

  // 마교 고유: 고독 · 혈전 수련
  else if (action === "hold-blood-trial") {
    const idA = document.getElementById("blood-trial-a")?.value;
    const idB = document.getElementById("blood-trial-b")?.value;
    const res = holdBloodTrial(state, idA, idB);
    showNotice(res.ok ? res.log.narrative : res.reason, !res.ok);
    if (res.ok) commitAndRender();
  }

  // 사파 고유: 타 문파 자릿세 요구
  else if (action === "dip-extort") {
    const sid = btn.dataset.sectId;
    const res = extortSectTribute(state, sid);
    showNotice(res.ok ? res.log.narrative : res.reason, !res.ok || !res.success);
    if (res.ok) {
      commitAndRender();
      openSectDetailModal(sid, { fromBack: true });
    }
  }

  // 인물 상세: 사부·사숙·사형제·타 문파 문답/논무 청하기
  else if (action === "hold-dialogue") {
    const charId = btn.dataset.charId;
    const partnerId = document.getElementById("dialogue-partner-select")?.value;
    const res = holdMartialDialogue(state, charId, partnerId);
    if (!res.ok) {
      showNotice(res.reason, true);
      return;
    }
    showNotice(res.enlightened ? res.log.narrative : res.message);
    commitAndRender();
    openCharacterDetailModal(charId, { fromBack: true });
    if (res.enlightened && res.enlightenmentEntry && getApiKey()) {
      const aiRes = await generateEnlightenmentWithAI(state, {
        kind: res.kind,
        charId: res.charId,
        artId: res.artId,
        enlightenmentEntry: res.enlightenmentEntry,
        log: res.log,
        extra: res.extra
      });
      if (aiRes.ok) {
        showNotice(`문답 깨달음: ${res.enlightenmentEntry.insight}`);
        commitAndRender();
        if (ui.currentDetail?.type === "char" && ui.currentDetail.id === charId) {
          openCharacterDetailModal(charId, { fromBack: true });
        }
      }
    }
  }

  // 강호 만보경매장 입찰 · 마감 정산
  else if (action === "bid-auction-lot") {
    const res = placeAuctionBid(state, btn.dataset.lotId);
    showNotice(res.ok ? res.message : res.reason, !res.ok || res.counterBid);
    if (res.ok) {
      saveState(state);
      renderAuctionModal();
    }
  } else if (action === "finalize-auction") {
    const res = finalizeAuction(state);
    closeAuctionModal();
    showNotice(res.ok ? res.summary : res.reason, !res.ok);
    if (res.ok) commitAndRender();
  }

  // 타 문파 사신(체질 내방 포함) · 조정 개입 · 살수문 매수 · 암살 청부
  else if (action === "resolve-envoy") {
    const res = resolveEnvoy(state, btn.dataset.choice);
    showNotice(res.ok ? res.log?.narrative || "사신 사안을 처리했습니다." : res.reason, !res.ok);
    if (res.ok) {
      commitAndRender();
      if (res.log && res.log.importance >= 3 && getApiKey()) {
        await enrichEventsWithAI(state, [res.log]);
        commitAndRender();
      }
    }
  } else if (action === "resolve-court") {
    const res = resolveCourtEdict(state, btn.dataset.choice);
    showNotice(res.ok ? res.log.narrative : res.reason, !res.ok);
    if (res.ok) commitAndRender();
  } else if (action === "resolve-assassin-bribe") {
    const res = resolveAssassinRaid(state, "bribe");
    showNotice(res.ok ? res.log.narrative : res.reason, !res.ok);
    if (res.ok) commitAndRender();
  } else if (action === "hire-assassin") {
    const sid = btn.dataset.sectId;
    const targetCharId = document.getElementById("assassin-target-select")?.value;
    const res = hireAssassinContract(state, sid, targetCharId);
    showNotice(res.ok ? res.log.narrative : res.reason, !res.ok || !res.success || res.exposed);
    if (res.ok) {
      commitAndRender();
      openSectDetailModal(sid, { fromBack: true });
      if (getApiKey()) {
        await enrichEventsWithAI(state, [res.log]);
        commitAndRender();
      }
    }
  }

  // 문파 봉문 · 임종 전공 · 사문 정리 · 개인 신병 장착
  else if (action === "start-seclusion-lock") {
    const res = startSectSeclusionLock(state, Number(btn.dataset.years) || 3);
    showNotice(res.ok ? res.log.narrative : res.reason, !res.ok);
    if (res.ok) commitAndRender();
  } else if (action === "end-seclusion-lock") {
    const res = endSectSeclusionLock(state, false);
    showNotice(res.ok ? res.log.narrative : res.reason, !res.ok);
    if (res.ok) commitAndRender();
  } else if (action === "transmit-qi") {
    const elderId = btn.dataset.charId;
    const heirId = document.getElementById("transmit-heir-select")?.value;
    const res = transmitQiOnDeathbed(state, elderId, heirId);
    showNotice(res.ok ? res.log.narrative : res.reason, !res.ok || res.sufferedBacklash);
    if (res.ok) {
      if (res.triggeredSuccession) {
        closeDetailModal();
        ui.activeTab = "overview";
      } else {
        openCharacterDetailModal(heirId, { fromBack: true });
      }
      commitAndRender();
      if (getApiKey()) {
        await enrichEventsWithAI(state, [res.log]);
        commitAndRender();
      }
    }
  } else if (action === "punish-disciple") {
    const res = punishDisciple(state, btn.dataset.charId, btn.dataset.mode);
    showNotice(res.ok ? res.log.narrative : res.reason, !res.ok);
    if (res.ok) {
      commitAndRender();
      openCharacterDetailModal(btn.dataset.charId, { fromBack: true });
    }
  } else if (action === "toggle-equip-gear") {
    const res = toggleEquipGear(state, btn.dataset.charId, btn.dataset.gearId);
    showNotice(res.ok ? `${res.charName}의 '${res.gearName}' ${res.equipped ? "장착 완료" : "장착 해제"}.` : res.reason, !res.ok);
    if (res.ok) {
      commitAndRender();
      openCharacterDetailModal(btn.dataset.charId, { fromBack: true });
    }
  }

  // 무공 수동 장착 / 해제 & 기본 주력 지정
  else if (action === "toggle-equip-art") {
    const res = toggleEquipArt(state, btn.dataset.charId, btn.dataset.artId);
    showNotice(res.ok ? `${res.charName}의 '${res.artName}' ${res.equipped ? "장착 완료" : "장착 해제"}.` : res.reason, !res.ok);
    if (res.ok) {
      commitAndRender();
      openCharacterDetailModal(btn.dataset.charId, { fromBack: true });
    }
  } else if (action === "set-primary-art") {
    const res = setPrimaryArt(state, btn.dataset.charId, btn.dataset.artId);
    showNotice(res.ok ? `${res.charName}의 실전 주력 무공을 '${res.artName}'(으)로 지정했습니다.` : res.reason, !res.ok);
    if (res.ok) {
      commitAndRender();
      openCharacterDetailModal(btn.dataset.charId, { fromBack: true });
    }
  }

  // 절맥 타통 각성
  else if (action === "awaken-con") {
    const charId = btn.dataset.charId;
    const method = btn.dataset.method;
    const helperCharId = method === "master" ? document.getElementById(`awaken-helper-${charId}`)?.value : null;
    const res = awakenConstitution(state, charId, { method, helperCharId });
    showNotice(res.ok ? res.log.narrative : res.reason, !res.ok || !res.success);
    if (res.ok) {
      commitAndRender();
      if (res.success && getApiKey()) {
        await enrichEventsWithAI(state, [res.log]);
        commitAndRender();
      }
    }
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

  // 의뢰 · 의뢰 돌발 선택 · 문파 사건 · 입문생 · 포상 · 연단 · 영약 · 신물 · 유람/폐관/은거 · 후계
  else if (action === "dispatch-comm") {
    const commId = btn.dataset.commId;
    const charId = document.getElementById(`comm-char-${commId}`)?.value;
    const res = dispatchCommission(state, commId, charId);
    if (!res.ok) showNotice(res.reason, true);
    else if (res.pendingDilemma) {
      showNotice(`의뢰 수행 중 돌발 상황 발생: ${res.pendingDilemma.title}`);
      commitAndRender();
    } else {
      showNotice(res.log.narrative, !res.success);
      commitAndRender();
      if ((res.foundElixir || res.recoveredArt) && getApiKey()) {
        await enrichEventsWithAI(state, [res.log]);
        commitAndRender();
      }
    }
  } else if (action === "resolve-dilemma") {
    const res = resolveCommissionDilemma(state, btn.dataset.choice);
    if (!res.ok) showNotice(res.reason, true);
    else {
      showNotice(res.log.narrative, !res.success);
      commitAndRender();
      if ((res.foundElixir || res.recoveredArt) && getApiKey()) {
        await enrichEventsWithAI(state, [res.log]);
        commitAndRender();
      }
    }
  } else if (action === "resolve-sect-event") {
    const res = resolveSectEvent(state, btn.dataset.choice);
    if (!res.ok) showNotice(res.reason, true);
    else {
      const msg = res.dialogueEnlightenment?.log?.narrative || res.log?.narrative;
      if (msg) showNotice(msg);
      commitAndRender();
      if (res.dialogueEnlightenment && getApiKey()) {
        const de = res.dialogueEnlightenment;
        await generateEnlightenmentWithAI(state, {
          kind: de.kind,
          charId: de.charId,
          artId: de.artId,
          enlightenmentEntry: de.enlightenmentEntry,
          log: de.log,
          extra: de.extra
        });
        commitAndRender();
      }
    }
  } else if (action === "recruit-apprentice") {
    const masterId = document.getElementById("apprentice-master-select")?.value || null;
    const res = recruitApprentice(state, masterId);
    showNotice(res.ok ? res.log.narrative : res.reason, !res.ok);
    if (res.ok) commitAndRender();
  } else if (action === "reward-disciple") {
    const res = rewardDisciple(state, btn.dataset.charId, 50);
    const jNote = res.jealousName ? ` (${res.jealousName}이(가) 편애에 질투를 품었습니다)` : "";
    showNotice(res.ok ? `${res.charName}에게 은자 50냥을 포상했습니다 (충성도 ${res.loyaltyNow}).${jNote}` : res.reason, !res.ok);
    if (res.ok) commitAndRender();
  } else if (action === "craft-pills") {
    const res = craftPills(state);
    showNotice(res.ok ? res.log.narrative : res.reason, !res.ok || !res.success);
    if (res.ok) commitAndRender();
  } else if (action === "consume-elixir") {
    const res = consumeElixir(state, btn.dataset.charId);
    const jNote = res.jealousName ? ` (${res.jealousName}이(가) 질투를 품었습니다)` : "";
    showNotice(res.ok ? `${res.log.narrative}${jNote}` : res.reason, !res.ok);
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
    showNotice(res.ok ? `${res.charName}이(가) 1년간 폐관수련 및 심마 정화에 들었습니다.` : res.reason, !res.ok);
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

  // 타 문파 능동 외교 행동
  else if (action === "dip-gift") {
    const sid = btn.dataset.sectId;
    const res = sendDiplomaticGift(state, sid, 120);
    showNotice(res.ok ? `${res.targetName}에 예물을 보내 우호도가 +${res.gain}(현재 ${res.relationNow}) 올랐습니다.` : res.reason, !res.ok);
    if (res.ok) { commitAndRender(); openSectDetailModal(sid, { fromBack: true }); }
  } else if (action === "dip-alliance") {
    const sid = btn.dataset.sectId;
    const res = proposeAlliance(state, sid);
    showNotice(res.ok ? res.log.narrative : res.reason, !res.ok);
    if (res.ok) {
      commitAndRender();
      openSectDetailModal(sid, { fromBack: true });
      if (getApiKey()) { await enrichEventsWithAI(state, [res.log]); commitAndRender(); }
    }
  } else if (action === "dip-joint") {
    const sid = btn.dataset.sectId;
    const res = requestJointTraining(state, sid);
    const msg = res.dialogueEnlightenment?.log?.narrative || res.log?.narrative;
    showNotice(res.ok ? msg : res.reason, !res.ok);
    if (res.ok) {
      commitAndRender();
      openSectDetailModal(sid, { fromBack: true });
      if (res.dialogueEnlightenment && getApiKey()) {
        const de = res.dialogueEnlightenment;
        await generateEnlightenmentWithAI(state, {
          kind: de.kind,
          charId: de.charId,
          artId: de.artId,
          enlightenmentEntry: de.enlightenmentEntry,
          log: de.log,
          extra: de.extra
        });
        commitAndRender();
      }
    }
  } else if (action === "dip-exchange-art") {
    const sid = btn.dataset.sectId;
    const res = exchangeArtWithSect(state, sid);
    showNotice(res.ok ? res.log.narrative : res.reason, !res.ok);
    if (res.ok) {
      commitAndRender();
      openSectDetailModal(sid, { fromBack: true });
      if (getApiKey()) { await enrichEventsWithAI(state, [res.log]); commitAndRender(); }
    }
  } else if (action === "dip-exchange-student") {
    const sid = btn.dataset.sectId;
    const cid = document.getElementById("dip-char-select")?.value;
    const res = sendExchangeStudent(state, cid, sid);
    showNotice(res.ok ? `${res.charName}이(가) ${res.targetName}(으)로 1년 교환 유학을 떠났습니다.` : res.reason, !res.ok);
    if (res.ok) { commitAndRender(); openSectDetailModal(sid, { fromBack: true }); }
  } else if (action === "dip-marriage") {
    const sid = btn.dataset.sectId;
    const cid = document.getElementById("dip-char-select")?.value;
    const res = proposeSectMarriage(state, cid, sid);
    showNotice(res.ok ? res.log.narrative : res.reason, !res.ok);
    if (res.ok) {
      commitAndRender();
      openSectDetailModal(sid, { fromBack: true });
      if (getApiKey()) { await enrichEventsWithAI(state, [res.log]); commitAndRender(); }
    }
  } else if (action === "dip-infiltrate") {
    const sid = btn.dataset.sectId;
    const cid = document.getElementById("dip-char-select")?.value;
    const res = infiltrateSectForArt(state, cid, sid);
    showNotice(res.ok ? res.log.narrative : res.reason, !res.ok || !res.success);
    if (res.ok) {
      commitAndRender();
      openSectDetailModal(sid, { fromBack: true });
      if (getApiKey()) { await enrichEventsWithAI(state, [res.log]); commitAndRender(); }
    }
  } else if (action === "dip-vassal") {
    const sid = btn.dataset.sectId;
    const res = requestVassalage(state, sid);
    showNotice(res.ok ? res.log.narrative : res.reason, !res.ok);
    if (res.ok) { commitAndRender(); openSectDetailModal(sid, { fromBack: true }); }
  } else if (action === "declare-independence") {
    const res = declareIndependence(state);
    showNotice(res.ok ? res.log.narrative : res.reason, !res.ok);
    if (res.ok) {
      commitAndRender();
      if (ui.currentDetail?.type === "sect") openSectDetailModal(ui.currentDetail.id, { fromBack: true });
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

  // 비경 포기 · 비무대회 불참 · 위기 비전투 대응
  else if (action === "resolve-srealm-skip") {
    const res = resolveSecretRealm(state, { skip: true });
    showNotice(res.ok ? res.log.narrative : res.reason, !res.ok);
    if (res.ok) commitAndRender();
  } else if (action === "run-tournament-skip") {
    const res = runTournament(state, { playerCharId: null });
    showNotice(res.ok ? res.log.narrative : res.reason, !res.ok);
    if (res.ok) {
      commitAndRender();
      if (getApiKey()) { await enrichEventsWithAI(state, [res.log]); commitAndRender(); }
    }
  } else if (action === "crisis-action") {
    const res = resolveCrisisAction(state, btn.dataset.type);
    if (!res.ok) { showNotice(res.reason, true); return; }
    const msg = res.endLog?.narrative || res.log?.narrative || "위기 대응을 수행했습니다.";
    showNotice(msg, res.victory === false);
    commitAndRender();
    if (res.endLog && getApiKey()) {
      await enrichEventsWithAI(state, [res.endLog]);
      commitAndRender();
    }
  }

  // 설정 · 세이브 · 내정 · 초빙 · 치료 · 돌파 · 전수 · 로그 필터
  else if (action === "save-api-settings") {
    setApiKey(document.getElementById("input-api-key")?.value || "");
    setModelMode(document.getElementById("select-model-mode")?.value || "auto");
    const savedIds = setModelIds({
      flash: document.getElementById("input-flash-model")?.value,
      pro: document.getElementById("input-pro-model")?.value
    });
    const statusEl = document.getElementById("api-status-text");
    if (statusEl) statusEl.textContent = getApiKey() ? `저장 완료 (${savedIds.flash} / ${savedIds.pro})` : "키 제거됨 (오프라인 모드)";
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
    const res = recruitWanderer(state, btn.dataset.charId, {
      silverOffer: Number(btn.dataset.offer),
      useIntel: btn.dataset.intel === "1"
    });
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
      if (res.success && res.enlightenmentEntry && getApiKey()) {
        const enlRes = await generateEnlightenmentWithAI(state, {
          kind: "realm_breakthrough",
          charId,
          enlightenmentEntry: res.enlightenmentEntry,
          log: res.log,
          extra: {
            targetRankName: res.targetRankName,
            limitBroken: res.limitBroken,
            rejuvenated: res.rejuvenated,
            eraBreakthrough: res.eraBreakthrough
          }
        });
        if (enlRes.ok) {
          showNotice(`돌파 깨달음: ${res.enlightenmentEntry.insight}`);
          commitAndRender();
        }
      }
    }
  } else if (action === "teach-art") {
    const charId = btn.dataset.charId;
    const sel = document.getElementById(`teach-select-${charId}`);
    const res = teachArtToDisciple(state, charId, sel?.value);
    const forbWarn = res.isForbidden ? " (금기 마공 전수: 심마 누적 및 발각 주의)" : "";
    showNotice(res.ok ? `${res.charName}에게 '${res.artName}' 전수 완료.${forbWarn}` : res.reason, !res.ok);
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
    syncSectLeaderVacancy(state, state.meta.playerSectId);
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

  if (action === "lineup-char-change" && ui.lineupContext) {
    const idx = Number(el.dataset.slotIdx);
    const charId = el.value;
    const char = state.characters?.[charId];
    const defaultArt = char ? getPrimaryArtEntry(state, char)?.art?.id || "" : "";
    if (ui.lineupContext.slots[idx]) {
      ui.lineupContext.slots[idx] = { charId, artId: defaultArt };
      renderLineupModal();
    }
    return;
  }
  if (action === "lineup-art-change" && ui.lineupContext) {
    const idx = Number(el.dataset.slotIdx);
    if (ui.lineupContext.slots[idx]) {
      ui.lineupContext.slots[idx].artId = el.value;
      renderLineupModal();
    }
    return;
  }

  if (action === "assign-position") {
    const res = assignSectPosition(state, el.dataset.posKey, el.value || null);
    showNotice(
      res.ok
        ? res.charName
          ? `${res.charName}을(를) ${res.positionTitle}(으)로 임명했습니다.`
          : `${res.positionTitle} 보직을 공석으로 비웠습니다.`
        : res.reason,
      !res.ok
    );
    if (res.ok) commitAndRender();
  } else if (action === "change-policy") {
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
    const styleTag = document.getElementById("cr-style")?.value;
    const element = document.getElementById("cr-element")?.value;
    const keywords = document
      .getElementById("cr-keywords")
      .value.split(",")
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 4);
    const customName = document.getElementById("cr-name").value.trim();

    const preview = getCreationPreview(state, creatorId, { category, styleTag, element });
    if (!preview.canCreate) { showNotice(preview.reason, true); return; }

    const res = createOriginalMartialArt(state, creatorId, { category, styleTag, element, keywords, customName });
    if (!res.ok) { showNotice(res.reason, true); return; }

    if (res.newArt && getApiKey()) {
      const aiRes = await enrichCreatedArtWithAI(state, res.newArt, res.log, {
        keepCustomName: Boolean(customName)
      });
      if (aiRes.ok) {
        const lastNote = aiRes.art.enlightenmentNotes?.at(-1)?.text || "";
        showNotice(`'${aiRes.art.name}' 창안 및 영감 기록 완료${lastNote ? `: ${lastNote}` : "."}`);
        commitAndRender();
        return;
      }
    }

    showNotice(res.log.narrative, !res.success && !res.partialDraft);
    commitAndRender();
    return;
  }

  if (e.target.id === "evolve-art-form") {
    e.preventDefault();
    const parentArtId = document.getElementById("ev-art")?.value;
    const creatorId = document.getElementById("ev-creator")?.value;
    const styleTag = document.getElementById("ev-style")?.value || undefined;
    const element = document.getElementById("ev-element")?.value || undefined;
    const keywords = document
      .getElementById("ev-keywords")
      .value.split(",")
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 4);
    const customName = document.getElementById("ev-name").value.trim();

    const preview = getEvolutionPreview(state, parentArtId, creatorId);
    if (!preview.canEvolve) { showNotice(preview.reason, true); return; }

    const res = evolveMartialArt(state, parentArtId, creatorId, { styleTag, element, keywords, customName });
    if (!res.ok) { showNotice(res.reason, true); return; }

    if (res.success && res.newArt && getApiKey()) {
      if (res.restored) {
        await enrichEventsWithAI(state, [res.log]);
        showNotice(res.log.narrative);
        commitAndRender();
        return;
      }
      const aiRes = await enrichEvolvedArtWithAI(state, res.newArt, res.log, {
        keepCustomName: Boolean(customName)
      });
      if (aiRes.ok) {
        const lastNote = aiRes.art.enlightenmentNotes?.at(-1)?.text || "";
        showNotice(`'${aiRes.art.name}' 승화 및 깨달음 기록 완료${lastNote ? `: ${lastNote}` : "."}`);
        commitAndRender();
        return;
      }
    }

    showNotice(res.log.narrative, !res.success);
    commitAndRender();
  }
});

// 최초 화면 렌더링
renderAll();
if (initialLoad.warnings?.length) {
  showNotice(initialLoad.warnings[0]);
}
