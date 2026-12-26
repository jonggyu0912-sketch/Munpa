// api.js
import {
  REALM_NAMES,
  getYearRealmCapInfo,
  isCenturyGeniusChar
} from "./realmRules.js";

export const DEFAULT_MODEL_IDS = {
  flash: "gemini-2.5-flash",
  pro: "gemini-2.5-pro"
};

export const MODEL_PRESETS = { ...DEFAULT_MODEL_IDS };

const FALLBACK_MODEL = "gemini-2.5-flash";

const STORAGE_KEYS = {
  apiKey: "wuxia_gemini_api_key",
  preset: "wuxia_gemini_model_preset",
  flashModel: "wuxia_gemini_model_flash",
  proModel: "wuxia_gemini_model_pro"
};

const SEASONS = ["", "봄", "여름", "가을", "겨울"];
const TIER_NAMES = ["초막", "지방문관", "일대명문", "대문파", "천하명문"];
const API_BASE = "https://generativelanguage.googleapis.com/v1beta/models";

const SYSTEM_INSTRUCTION = [
  "너는 완전히 독창적인 이차원 무림의 연대기 사관이자 세계 창조가다.",
  "반드시 입력된 JSON의 차원명, 연호, 연도, 경지 상한, 인물, 문파, 승패 결과를 100% 사실로 고정하고 서술한다.",
  "기존 한국·중국 전통 무협의 고유명사와 클리셰(구파일방, 오대세가, 세외오궁, 소림, 무당, 화산, 아미, 개방, 남궁, 당가, 모용, 제갈, 팽가, 황보, 천마신교, 혈교, 무림맹, 사파련, 하남·섬서·산동·사천·서역 등 현실 지명)를 절대 사용하지 마라.",
  "불세출의 천재 출현, 700년 만의 자연경 대종사 탄생, 천하제일문파 추대 사건은 그 희소성과 역사적 무게가 드러나도록 장중하게 기록하라.",
  "이모지, 현대적 유행어, 게임 시스템 용어(HP, 버프, 레벨, 티어 등)를 절대 쓰지 말고 간결하고 묵직한 한국어 무협 문체로 작성하라.",
  "반드시 요청한 JSON 스키마 형식으로만 응답하라."
].join(" ");

const PRO_EVENT_TYPES = new Set([
  "era_changed",
  "order_established",
  "order_upgraded",
  "order_reshuffled",
  "sect_founded",
  "sect_schism",
  "century_genius_born",
  "sect_tier_up",
  "tournament_concluded",
  "crisis_started",
  "crisis_escalated",
  "crisis_victory",
  "crisis_defeat",
  "natural_realm_ascended",
  "supreme_sect_acclaimed",
  "supreme_sect_expired",
  "art_created"
]);

let memoryApiKey = "";
let memoryPreset = "auto";
let memoryModels = { ...DEFAULT_MODEL_IDS };

// 전역 API 로딩 오버레이 훅
let loadingHandler = null;
let activeRequestCount = 0;

export function setApiLoadingHandler(fn) {
  loadingHandler = typeof fn === "function" ? fn : null;
}

function notifyLoading(isLoading, label = "", model = "") {
  if (!loadingHandler) return;
  try {
    loadingHandler({ isLoading, label, model, activeCount: activeRequestCount });
  } catch {
    // ignore UI callback errors
  }
}

// =========================================================
// 1. API 키 · 모델 모드 · 커스텀 모델 ID 관리
// =========================================================
export function setApiKey(key) {
  const clean = String(key || "").trim();
  memoryApiKey = clean;
  try {
    if (clean) localStorage.setItem(STORAGE_KEYS.apiKey, clean);
    else localStorage.removeItem(STORAGE_KEYS.apiKey);
  } catch {
    // ignore
  }
}

export function getApiKey() {
  if (memoryApiKey) return memoryApiKey;
  try {
    return localStorage.getItem(STORAGE_KEYS.apiKey) || "";
  } catch {
    return "";
  }
}

export function setModelMode(mode) {
  if (["auto", "flash", "pro"].includes(mode)) {
    memoryPreset = mode;
    try {
      localStorage.setItem(STORAGE_KEYS.preset, mode);
    } catch {
      // ignore
    }
  }
}

export function getModelMode() {
  try {
    return localStorage.getItem(STORAGE_KEYS.preset) || memoryPreset;
  } catch {
    return memoryPreset;
  }
}

export function setModelIds({ flash, pro } = {}) {
  const cleanFlash = String(flash || "").trim();
  const cleanPro = String(pro || "").trim();
  if (cleanFlash) memoryModels.flash = cleanFlash;
  if (cleanPro) memoryModels.pro = cleanPro;

  try {
    if (cleanFlash) localStorage.setItem(STORAGE_KEYS.flashModel, cleanFlash);
    if (cleanPro) localStorage.setItem(STORAGE_KEYS.proModel, cleanPro);
  } catch {
    // ignore
  }
  return getModelIds();
}

export function getModelIds() {
  try {
    return {
      flash: localStorage.getItem(STORAGE_KEYS.flashModel) || memoryModels.flash || DEFAULT_MODEL_IDS.flash,
      pro: localStorage.getItem(STORAGE_KEYS.proModel) || memoryModels.pro || DEFAULT_MODEL_IDS.pro
    };
  } catch {
    return { ...memoryModels };
  }
}

function resolveModel(preferred = "flash") {
  const mode = getModelMode();
  const ids = getModelIds();
  if (mode === "flash") return ids.flash;
  if (mode === "pro") return ids.pro;
  return ids[preferred] || ids.flash;
}

// =========================================================
// 1-B. Google API에서 현재 사용 가능한 최신 모델 실시간 조회
// =========================================================
function parseModelVersion(id) {
  const m = String(id).match(/^gemini-(\d+(?:\.\d+)?)/i);
  return m ? parseFloat(m[1]) : 0;
}

function scoreModelCandidate(id) {
  const ver = parseModelVersion(id);
  const isStable = !/(preview|exp|alpha|beta)/i.test(id);
  const isDated = /-\d{2}-\d{2}$|-\d{3}$/.test(id);
  const isLite = /lite/i.test(id);
  return ver * 100 + (isStable ? 10 : 0) - (isDated ? 3 : 0) - (isLite ? 5 : 0);
}

export function pickRecommendedModels(modelList) {
  const ids = (modelList || []).map((m) => m.id);
  const flashPool = ids
    .filter((id) => /flash/i.test(id))
    .sort((a, b) => scoreModelCandidate(b) - scoreModelCandidate(a));
  const proPool = ids
    .filter((id) => /pro/i.test(id))
    .sort((a, b) => scoreModelCandidate(b) - scoreModelCandidate(a));

  return {
    flash: flashPool[0] || DEFAULT_MODEL_IDS.flash,
    pro: proPool[0] || flashPool[0] || DEFAULT_MODEL_IDS.pro
  };
}

export async function fetchAvailableModels(keyOverride = null) {
  const apiKey = String(keyOverride ?? getApiKey()).trim();
  if (!apiKey) {
    return { ok: false, reason: "먼저 API 키를 입력해 주세요.", models: [] };
  }

  const url = `${API_BASE}?key=${encodeURIComponent(apiKey)}&pageSize=100`;
  try {
    const res = await fetch(url);
    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      return { ok: false, reason: `모델 조회 실패 (${res.status}): ${errText.slice(0, 120)}`, models: [] };
    }

    const raw = await res.json();
    const models = (raw.models || [])
      .filter((m) => {
        const id = String(m.name || "").replace(/^models\//, "");
        const methods = m.supportedGenerationMethods || [];
        return (
          id.startsWith("gemini-") &&
          methods.includes("generateContent") &&
          !/(image|tts|audio|live|embedding|vision|robotics|computer-use|aqa)/i.test(id)
        );
      })
      .map((m) => ({
        id: String(m.name).replace(/^models\//, ""),
        displayName: m.displayName || m.name
      }))
      .sort((a, b) => scoreModelCandidate(b.id) - scoreModelCandidate(a.id));

    const recommended = pickRecommendedModels(models);
    return { ok: true, models, recommended };
  } catch (err) {
    return { ok: false, reason: err?.message || "네트워크 오류", models: [] };
  }
}

// =========================================================
// 2. Gemini REST JSON 호출 코어 (전역 로딩 훅 · 404 폴백 · 타임아웃)
// =========================================================
async function callGeminiJSON({
  prompt,
  modelTier = "flash",
  temperature = 0.75,
  timeoutMs = 24000,
  loadingLabel = "사관이 기록을 편찬하고 있습니다",
  overrideModel = null,
  allowFallback = true
}) {
  const apiKey = getApiKey();
  if (!apiKey) {
    return { ok: false, skipped: true, reason: "API 키가 설정되지 않아 기본 기록을 유지합니다." };
  }

  const model = overrideModel || resolveModel(modelTier);
  const url = `${API_BASE}/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;

  activeRequestCount += 1;
  notifyLoading(true, loadingLabel, model);

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: controller.signal,
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: SYSTEM_INSTRUCTION }] },
        contents: [{ role: "user", parts: [{ text: prompt }] }],
        generationConfig: {
          temperature,
          responseMimeType: "application/json"
        }
      })
    });

    if (res.status === 404 && allowFallback && model !== FALLBACK_MODEL) {
      clearTimeout(timer);
      activeRequestCount = Math.max(0, activeRequestCount - 1);
      return callGeminiJSON({
        prompt,
        modelTier,
        temperature,
        timeoutMs,
        loadingLabel,
        overrideModel: FALLBACK_MODEL,
        allowFallback: false
      });
    }

    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      return { ok: false, reason: `API 오류 (${res.status}): ${errText.slice(0, 140)}` };
    }

    const raw = await res.json();
    const text = raw?.candidates?.[0]?.content?.parts?.[0]?.text || "";
    const parsed = safeParseJSON(text);

    if (!parsed) {
      return { ok: false, reason: "AI 응답 JSON 파싱에 실패했습니다." };
    }

    return { ok: true, data: parsed, model };
  } catch (err) {
    const msg = err?.name === "AbortError" ? "API 응답 시간 초과" : err?.message || "네트워크 오류";
    return { ok: false, reason: msg };
  } finally {
    clearTimeout(timer);
    activeRequestCount = Math.max(0, activeRequestCount - 1);
    if (activeRequestCount === 0) {
      notifyLoading(false, "", "");
    }
  }
}

function safeParseJSON(text) {
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    const cleaned = text.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/i, "").trim();
    try {
      return JSON.parse(cleaned);
    } catch {
      return null;
    }
  }
}

// =========================================================
// 3. 경량 컨텍스트 요약 추출기
// =========================================================
function getAge(state, char) {
  const endYear = char.timeline?.deathYear ?? state.meta.worldYear;
  return Math.max(0, endYear - (char.timeline?.birthYear ?? 0));
}

function summarizeWorld(state, excludeIds = new Set()) {
  const year = state.meta?.worldYear || 1;
  const capInfo = getYearRealmCapInfo(year);
  const sup = state.world?.supremeSect?.active ? state.world.supremeSect : null;
  const dim = state.world?.dimension;

  return {
    dimensionName: dim?.name || "이차원 무림",
    dimensionConcept: dim?.concept || "",
    calendarName: dim?.calendarName || "신력",
    year,
    season: SEASONS[state.meta?.season] || "",
    era: state.world?.era?.name || "무림태동기",
    yearRealmCap: capInfo.capName,
    supremeSect: sup ? `${sup.sectName}(대종사 ${sup.masterName})` : null,
    recentHistory: getRecentMajorHistory(state, excludeIds)
  };
}

function summarizeChar(state, charId) {
  const c = state.characters?.[charId];
  if (!c) return null;
  return {
    id: c.id,
    name: `${c.familyName || ""}${c.givenName || ""}`,
    title: c.title,
    age: getAge(state, c),
    status: c.status,
    role: c.role,
    origin: c.origin,
    realm: REALM_NAMES[c.realm?.rankIndex ?? 0] || "삼류",
    isCenturyGenius: isCenturyGeniusChar(c),
    stats: { physique: c.stats?.physique, insight: c.stats?.insight, mind: c.stats?.mind },
    traits: c.traits || []
  };
}

function summarizeSect(state, sectId) {
  const s = state.sects?.[sectId];
  if (!s) return null;
  const regionName = state.world?.regions?.[s.regionId]?.name || "중주";
  const isSupreme = Boolean(state.world?.supremeSect?.active && state.world.supremeSect.sectId === s.id);
  const dim = state.world?.dimension;
  return {
    id: s.id,
    name: s.name,
    orgType: dim?.orgLabels?.[s.orgType] || s.orgType,
    alignment: dim?.alignmentLabels?.[s.alignment] || s.alignment,
    region: regionName,
    tierName: TIER_NAMES[s.tier] || "초막",
    isSupremeSect: isSupreme,
    foundedYear: s.foundedYear,
    generationCount: s.lineage?.generationCount ?? 1
  };
}

function summarizeArt(state, artId) {
  const a = state.martialArts?.[artId];
  if (!a) return null;
  return {
    id: a.id,
    name: a.name,
    category: a.category,
    realm: REALM_NAMES[a.rankIndex ?? 0] || "삼류",
    generation: a.evolution?.generation ?? 1,
    keywords: a.evolution?.keywords || [],
    powerCoef: a.combat?.powerCoef,
    counterTags: a.combat?.counterTags || [],
    weakTags: a.combat?.weakTags || [],
    moves: a.lore?.moves || []
  };
}

function getRecentMajorHistory(state, excludeIds = new Set()) {
  const cal = state.world?.dimension?.calendarName || "신력";
  return (state.chronicle || [])
    .filter((log) => log.importance >= 3 && !excludeIds.has(log.id))
    .slice(-3)
    .map((log) => `[${cal} ${log.year}년 ${SEASONS[log.season] || ""}] ${log.narrative}`);
}

// =========================================================
// 4. 주요 세계 이벤트 배치 서사화
// =========================================================
export async function enrichEventsWithAI(state, events, options = {}) {
  const targets = (events || []).filter((e) => e && e.importance >= (options.minImportance ?? 3));
  if (targets.length === 0) return { ok: true, updatedCount: 0, skipped: true };

  const allowRename = Boolean(options.allowRename);
  const excludeIds = new Set(targets.map((e) => e.id));
  const cal = state.world?.dimension?.calendarName || "신력";

  const payload = {
    worldContext: summarizeWorld(state, excludeIds),
    events: targets.map((e) => ({
      id: e.id,
      type: e.type,
      baseNarrative: e.narrative,
      outcome: e.outcome,
      sects: (e.refs?.sectIds || []).map((id) => summarizeSect(state, id)).filter(Boolean),
      characters: (e.refs?.charIds || []).map((id) => summarizeChar(state, id)).filter(Boolean),
      arts: (e.refs?.artIds || []).map((id) => summarizeArt(state, id)).filter(Boolean)
    }))
  };

  const renameGuide = allowRename
    ? `- type이 "sect_founded"인 경우, 이 차원의 분위기와 창시자 특성에 어울리는 독창적 세력명 1개를 refinedSectName에 제안할 수 있다(혈족/세가라면 창시자 성씨를 유지하고 기존 세력명과 겹치지 않게 할 것).`
    : `- 세력명과 인물명은 입력된 그대로 유지하고 refinedSectName은 null로 두어라.`;

  const prompt = [
    "아래 이차원 무림 연대기 사건들을 정통 무협 사서(史書) 문체로 다듬어라.",
    "작성 규칙:",
    "- 각 사건의 narrative는 2~3문장(110~190자 내외)으로 간결하고 현장감 있게 작성한다.",
    `- 반드시 '${cal} N년 계절' 시점과 입력된 인물·세력·결과를 정확히 반영한다.`,
    renameGuide,
    "- 출력 JSON 형식:",
    '  { "items": [ { "id": "이벤트ID", "narrative": "서사 문장", "refinedSectName": null } ] }',
    "",
    "입력 데이터:",
    JSON.stringify(payload)
  ].join("\n");

  const needsPro = targets.some((e) => PRO_EVENT_TYPES.has(e.type));
  const result = await callGeminiJSON({
    prompt,
    modelTier: options.modelTier || (needsPro ? "pro" : "flash"),
    temperature: 0.75,
    loadingLabel: `대사건 ${targets.length}건을 연대기에 기록 중입니다`
  });

  if (!result.ok) return result;

  const items = Array.isArray(result.data?.items) ? result.data.items : [];
  const byId = new Map(targets.map((e) => [e.id, e]));
  const existingNames = new Set(Object.values(state.sects || {}).map((s) => s.name));
  let updatedCount = 0;

  for (const item of items) {
    const target = byId.get(item?.id);
    if (!target) continue;

    if (typeof item.narrative === "string" && item.narrative.trim().length > 10) {
      target.narrative = item.narrative.trim();
      updatedCount += 1;
    }

    if (
      allowRename &&
      target.type === "sect_founded" &&
      typeof item.refinedSectName === "string"
    ) {
      const refined = item.refinedSectName.trim();
      const sectId = target.refs?.sectIds?.[0];
      const sect = sectId ? state.sects?.[sectId] : null;
      const surnameOk = !sect?.lineage?.surname || refined.startsWith(sect.lineage.surname);

      if (
        sect &&
        !sect.isPlayer &&
        surnameOk &&
        refined.length >= 2 &&
        refined.length <= 12 &&
        !existingNames.has(refined)
      ) {
        existingNames.delete(sect.name);
        sect.name = refined;
        existingNames.add(refined);
      }
    }
  }

  return { ok: true, updatedCount, model: result.model };
}

// =========================================================
// 5. 진화(개량) 비급 작명 · 초식 · 해설 생성
// =========================================================
export async function enrichEvolvedArtWithAI(state, newArt, log = null, options = {}) {
  if (!newArt || !state.martialArts?.[newArt.id]) {
    return { ok: false, reason: "대상 비급 데이터를 찾을 수 없습니다." };
  }

  const parentArt = newArt.evolution?.parentArtId
    ? summarizeArt(state, newArt.evolution.parentArtId)
    : null;
  const creator = summarizeChar(state, newArt.creatorId);
  const sect = summarizeSect(state, newArt.originSectId);

  const payload = {
    worldContext: summarizeWorld(state),
    sect,
    creator,
    parentArt,
    evolvedArt: summarizeArt(state, newArt.id)
  };

  const prompt = [
    "고수가 기존 무공을 개량·진화시켜 창안한 신규 무공 비급의 설정을 작성하라.",
    "작성 규칙:",
    "- name: keywords와 category, 차원의 기풍이 자연스럽게 녹아든 독창적 무협 비급명(3~8자).",
    "- summary: 원본 무공(parentArt)의 어떤 한계를 어떻게 극복했는지, counterTags에 강하고 weakTags에 주의해야 하는 실전 특징을 담아 2문장으로 작성.",
    "- moves: 해당 경지와 계열에 어울리는 대표 초식명 3~4개 배열(부연 설명 없이 순수 초식명만 3~7자).",
    "- narrative: 이 비급의 창안을 알리는 연대기 1~2문장(연호·연도·계절, 창안자, 새 비급명 포함).",
    "- 출력 JSON 형식:",
    '  { "name": "비급명", "summary": "해설 2문장", "moves": ["초식1", "초식2", "초식3"], "narrative": "연대기 기록" }',
    "",
    "입력 데이터:",
    JSON.stringify(payload)
  ].join("\n");

  const result = await callGeminiJSON({
    prompt,
    modelTier: options.modelTier || "pro",
    temperature: 0.85,
    loadingLabel: "개량 진화 비급의 명칭과 초식을 편찬 중입니다"
  });

  if (!result.ok) return result;
  return applyArtEnrichment(state, newArt.id, log, result.data, result.model);
}

// =========================================================
// 5-B. 백지 신규 창안 비급 작명 · 초식 · 해설 생성
// =========================================================
export async function enrichCreatedArtWithAI(state, newArt, log = null, options = {}) {
  if (!newArt || !state.martialArts?.[newArt.id]) {
    return { ok: false, reason: "대상 비급 데이터를 찾을 수 없습니다." };
  }

  const creator = summarizeChar(state, newArt.creatorId);
  const sect = summarizeSect(state, newArt.originSectId);

  const payload = {
    worldContext: summarizeWorld(state),
    sect,
    creator,
    createdArt: summarizeArt(state, newArt.id)
  };

  const prompt = [
    "고수가 기존 무공에 의존하지 않고 백지에서 완전히 독자적인 1세대 원전 무공을 창안했다.",
    "작성 규칙:",
    "- name: keywords와 category, 창안자의 성향, 이 차원의 분위기가 녹아든 독창적 비급명(3~8자).",
    "- summary: 이 무공이 어떤 깨달음과 운용 원리에서 탄생했는지, 실전 강점(counterTags)을 담아 2문장으로 작성.",
    "- moves: 대표 초식명 3~4개 배열(순수 초식명만 3~7자).",
    "- narrative: 이 독자 무공의 창안을 알리는 연대기 1~2문장(연호·연도·계절, 문파, 창안자, 새 비급명 포함).",
    "- 출력 JSON 형식:",
    '  { "name": "비급명", "summary": "해설 2문장", "moves": ["초식1", "초식2", "초식3"], "narrative": "연대기 기록" }',
    "",
    "입력 데이터:",
    JSON.stringify(payload)
  ].join("\n");

  const result = await callGeminiJSON({
    prompt,
    modelTier: options.modelTier || "pro",
    temperature: 0.9,
    loadingLabel: "신규 창안 무공의 비급서를 집필 중입니다"
  });

  if (!result.ok) return result;
  return applyArtEnrichment(state, newArt.id, log, result.data, result.model);
}

function applyArtEnrichment(state, artId, log, data, model) {
  const { name, summary, moves, narrative } = data || {};
  const artRef = state.martialArts[artId];

  if (typeof name === "string" && name.trim().length >= 2 && name.trim().length <= 16) {
    artRef.name = name.trim();
  }
  if (typeof summary === "string" && summary.trim().length >= 10) {
    artRef.lore.summary = summary.trim();
  }
  if (Array.isArray(moves) && moves.length >= 2) {
    artRef.lore.moves = moves
      .map((m) => String(m || "").trim())
      .filter((m) => m.length >= 2 && m.length <= 16)
      .slice(0, 4);
  }
  if (log && typeof narrative === "string" && narrative.trim().length >= 10) {
    log.narrative = narrative.trim();
  }

  return { ok: true, art: artRef, log, model };
}

// =========================================================
// 6. 문파 비무 전투 서사 생성
// =========================================================
export async function enrichSectMatchWithAI(state, matchResult, options = {}) {
  if (!matchResult?.ok || !matchResult.log) {
    return { ok: false, reason: "유효한 문파 비무 결과가 아닙니다." };
  }

  const sectIds = matchResult.log.refs?.sectIds || [];
  const payload = {
    worldContext: summarizeWorld(state, new Set([matchResult.log.id])),
    sects: sectIds.map((id) => summarizeSect(state, id)).filter(Boolean),
    winnerSectName: matchResult.winnerSectName,
    loserSectName: matchResult.loserSectName,
    mode: matchResult.log.outcome?.mode,
    matches: (matchResult.matches || []).map((m) => {
      const snap = m.powerSnapshot || {};
      const matchupNotes = Object.values(snap)
        .filter((s) => s?.matchup?.countered?.length > 0)
        .map((s) => `${s.primaryArtName}(상성 우위: ${s.matchup.countered.join(", ")})`);

      return {
        matchNo: m.matchNo,
        fighterA: m.fighterA,
        fighterB: m.fighterB,
        winner: m.winnerName,
        roundsPlayed: m.roundsPlayed,
        keyRounds: (m.rounds || [])
          .slice(-2)
          .map((r) => `${r.round}합 ${r.dominant}의 ${r.usedArt} 공세`),
        matchupNotes
      };
    })
  };

  const prompt = [
    "아래 세력 비무 결과를 바탕으로 연대기에 남길 비무 기록을 작성하라.",
    "작성 규칙:",
    "- 입력된 각 대전의 승자, 사용 무공, 상성 우위(matchupNotes), 최종 승리 세력을 절대 왜곡하지 마라.",
    "- narrative: 전체 비무의 결정적 승부처와 승패를 3문장(160~240자)의 정통 무협 문체로 작성.",
    "- highlight: 가장 치열했던 한 장면을 1문장(50자 내외)으로 요약.",
    "- 출력 JSON 형식:",
    '  { "narrative": "비무 연대기", "highlight": "명장면 1줄" }',
    "",
    "입력 데이터:",
    JSON.stringify(payload)
  ].join("\n");

  const result = await callGeminiJSON({
    prompt,
    modelTier: options.modelTier || "pro",
    temperature: 0.75,
    loadingLabel: "비무 대전의 공방 서사를 기록 중입니다"
  });

  if (!result.ok) return result;

  if (typeof result.data?.narrative === "string" && result.data.narrative.trim().length > 15) {
    matchResult.log.narrative = result.data.narrative.trim();
  }
  if (typeof result.data?.highlight === "string" && result.data.highlight.trim().length > 5) {
    matchResult.log.outcome.highlight = result.data.highlight.trim();
  }

  return { ok: true, log: matchResult.log, model: result.model };
}

// =========================================================
// 7. 새 게임 시작 시 이차원 무림 전체 청사진 창조 (API)
// =========================================================
export async function generateAlternateWorldWithAI(options = {}) {
  const themeHint = String(options.themeHint || "").trim();
  const seedNonce = Math.floor(Math.random() * 1000000);

  const prompt = [
    "완전히 새로운 다른 차원의 무림 세계관과 초기 플레이어 문파, 1세대 재야 무인 15명을 JSON으로 창조하라.",
    themeHint
      ? `사용자 차원 컨셉 키워드: "${themeHint}" (이 분위기를 세계관·지명·문파·무공에 강하게 반영할 것)`
      : `차원 분위기: 완전 랜덤 (시드 ${seedNonce} — 기존 중원 대륙이 아닌 독창적 지형·기후·문화권의 무림을 임의로 고안할 것)`,
    "절대 금지어: 구파일방, 오대세가, 세외오궁, 소림, 무당, 화산, 아미, 개방, 남궁, 당가, 모용, 제갈, 팽가, 황보, 천마신교, 혈교, 무림맹, 하남, 섬서, 산동, 사천, 서역.",
    "규칙:",
    "- playerSect.orgType은 반드시 '문파', '세가', '방파', '교단' 중 하나를 무작위 선택한다.",
    "- playerSect.alignment는 반드시 '정파', '중립', '사파', '마교' 중 하나를 무작위 선택한다.",
    "- 무공 category는 반드시 '검법', '도법', '창법', '장법', '수법', '암기', '보법', '심법' 중 하나를 선택한다.",
    "- regions는 이 차원만의 고유 지명 14개 배열(각 2~4글자).",
    "- wanderers는 정확히 15명 배열(성씨와 이름이 겹치지 않게 다양하고 독창적으로 작성).",
    "- orderTemplates는 이 차원에서 훗날 성립할 명문 집단 호칭(기존 구파일방/오대세가 금지).",
    "- crisisTemplates는 이 차원만의 대형 위기명, 적대 교단명, 연합명(기존 마교 대두/정사대전/혈마신교 금지).",
    "- namingPool은 향후 1,000년간 태어날 NPC들을 위한 이 차원 특유의 성씨·이름글자·문파접두어·핵심어 풀.",
    "- 출력 JSON 스키마:",
    JSON.stringify({
      dimension: {
        name: "이차원 무림명(4~8자)",
        concept: "이 차원의 핵심 분위기 1문장(45자 내외)",
        calendarName: "연호(예: 적월력, 3~4자)",
        alignmentLabels: { 정파: "고유명", 중립: "고유명", 사파: "고유명", 마교: "고유명" },
        orgLabels: { 문파: "고유명", 세가: "고유명", 방파: "고유명", 교단: "고유명" }
      },
      regions: ["지명1", "...14개"],
      orderTemplates: {
        clanTier1: "소규모 가문연합 호칭",
        clanTier2: "대규모 가문연합 호칭",
        clanElevationSuffix: "격상 접미사(2자)",
        sectTier1: "소규모 문파연합 호칭",
        sectTier2: "최상위 천하질서 호칭"
      },
      crisisTemplates: {
        demonicRiseTitle: "이단 위기명",
        demonicCultName: "적대 교단명",
        demonicBossFamily: "성(1~2자)",
        demonicBossGiven: "이름(1~2자)",
        demonicBossTitle: "수장 별호",
        demonicArtName: "적대 절학명",
        allianceName: "방어 연합명",
        factionWarTitle: "진영 대전명",
        orthodoxLeagueName: "질서측 동맹명",
        unorthodoxLeagueName: "변혁측 동맹명"
      },
      namingPool: {
        clanSurnames: ["성씨 10개"],
        commonSurnames: ["성씨 10개"],
        givenSyllables: ["이름 한 글자 14개"],
        sectPrefixes: ["접두 1글자 10개"],
        sectCores: ["핵심 1글자 10개"]
      },
      playerSect: {
        name: "플레이어 시작 문파명",
        orgType: "문파|세가|방파|교단",
        alignment: "정파|중립|사파|마교",
        founder: { familyName: "성", givenName: "이름", traits: ["특성1", "특성2"] },
        starterArt: { name: "초기 무공명", category: "검법 등", summary: "해설 1~2문장", moves: ["초식1", "초식2", "초식3"] },
        disciples: [
          { familyName: "성", givenName: "이름", traits: ["특성"] },
          { familyName: "성", givenName: "이름", traits: ["특성"] }
        ]
      },
      wanderers: [
        { familyName: "성", givenName: "이름", traits: ["특성1", "특성2"], artName: "무공명", artCategory: "검법 등", artSummary: "짧은 해설 1문장" }
      ],
      openingNarrative: "개막 연대기 2문장(이 차원의 분위기와 플레이어 개파조사·문파명 포함)"
    })
  ].join("\n");

  const result = await callGeminiJSON({
    prompt,
    modelTier: options.modelTier || "pro",
    temperature: 0.95,
    timeoutMs: 45000,
    loadingLabel: "새로운 차원의 무림과 1세대 고수들을 창조 중입니다"
  });

  if (!result.ok) return result;
  return { ok: true, blueprint: result.data, model: result.model };
}

// =========================================================
// 8. 버튼 호출(On-Demand) 초상세 편찬 3종 (영구 캐싱)
// =========================================================
export async function generateSectDetailWithAI(state, sectId) {
  const s = state.sects?.[sectId];
  if (!s) return { ok: false, reason: "대상 문파를 찾을 수 없습니다." };

  const founder = s.lineage?.founderId ? summarizeChar(state, s.lineage.founderId) : null;
  const leader = s.leaderId ? summarizeChar(state, s.leaderId) : null;
  const arts = (s.ownedArtIds || []).map((id) => summarizeArt(state, id)).filter(Boolean);

  const payload = {
    worldContext: summarizeWorld(state),
    sect: summarizeSect(state, sectId),
    founder,
    leader,
    arts
  };

  const prompt = [
    "아래 이차원 무림의 세력(문파·혈족·결사·교단)에 대한 깊이 있는 설정집(사료)을 편찬하라.",
    "입력된 거점, 성향, 개파조사, 소장 무공과 모순되지 않게 구체적으로 묘사할 것.",
    "출력 JSON 형식:",
    JSON.stringify({
      motto: "문파의 핵심 기풍·가훈 1문장",
      sanctuary: "본산(산문·저택·거점)의 지형과 건축 분위기 묘사 2~3문장",
      emblem: "문파를 상징하는 문양·깃발·복식 특징 1~2문장",
      rules: ["문규/계율 1", "문규/계율 2", "문규/계율 3"],
      originStory: "개창 당시의 비화와 세력이 뿌리내린 배경 2~3문장",
      reputationNote: "강호인들이 이 세력을 평가하는 시선과 소문 1~2문장"
    }),
    "",
    "입력 데이터:",
    JSON.stringify(payload)
  ].join("\n");

  const result = await callGeminiJSON({
    prompt,
    modelTier: "pro",
    temperature: 0.85,
    loadingLabel: `'${s.name}'의 문파 사료를 상세 편찬 중입니다`
  });

  if (!result.ok) return result;

  s.detailedLore = {
    motto: String(result.data?.motto || "").trim(),
    sanctuary: String(result.data?.sanctuary || "").trim(),
    emblem: String(result.data?.emblem || "").trim(),
    rules: Array.isArray(result.data?.rules) ? result.data.rules.map((r) => String(r || "").trim()).filter(Boolean).slice(0, 4) : [],
    originStory: String(result.data?.originStory || "").trim(),
    reputationNote: String(result.data?.reputationNote || "").trim(),
    generatedAtYear: state.meta.worldYear
  };

  return { ok: true, detailedLore: s.detailedLore, model: result.model };
}

export async function generateCharacterDetailWithAI(state, charId) {
  const c = state.characters?.[charId];
  if (!c) return { ok: false, reason: "대상 인물을 찾을 수 없습니다." };

  const sect = c.sectId ? summarizeSect(state, c.sectId) : null;
  const arts = Object.keys(c.learnedArts || {}).map((id) => summarizeArt(state, id)).filter(Boolean);

  const payload = {
    worldContext: summarizeWorld(state),
    character: summarizeChar(state, charId),
    sect,
    arts
  };

  const prompt = [
    "아래 이차원 무림 인물의 열전(인물지)을 상세하게 편찬하라.",
    "나이, 경지, 능력치, 특성, 습득 무공, 소속을 바탕으로 입체적인 인간상을 그릴 것.",
    "출력 JSON 형식:",
    JSON.stringify({
      appearance: "외모, 체격, 눈빛, 주로 걸치는 복식과 병기 묘사 2문장",
      temperament: "평소 말투, 기질, 사람들을 대하는 태도 2문장",
      martialPhilosophy: "무공을 대하는 철학과 전투 시 즐겨 쓰는 스타일 2문장",
      anecdote: "강호에 회자되거나 문파 내에 전해지는 대표 일화 2~3문장",
      flaw: "이 인물이 지닌 인간적 결함이나 약점 1~2문장"
    }),
    "",
    "입력 데이터:",
    JSON.stringify(payload)
  ].join("\n");

  const result = await callGeminiJSON({
    prompt,
    modelTier: "pro",
    temperature: 0.85,
    loadingLabel: `'${c.familyName}${c.givenName}'의 인물 열전을 상세 편찬 중입니다`
  });

  if (!result.ok) return result;

  c.detailedLore = {
    appearance: String(result.data?.appearance || "").trim(),
    temperament: String(result.data?.temperament || "").trim(),
    martialPhilosophy: String(result.data?.martialPhilosophy || "").trim(),
    anecdote: String(result.data?.anecdote || "").trim(),
    flaw: String(result.data?.flaw || "").trim(),
    generatedAtYear: state.meta.worldYear
  };

  return { ok: true, detailedLore: c.detailedLore, model: result.model };
}

export async function generateArtDetailWithAI(state, artId) {
  const a = state.martialArts?.[artId];
  if (!a) return { ok: false, reason: "대상 무공을 찾을 수 없습니다." };

  const creator = a.creatorId ? summarizeChar(state, a.creatorId) : null;
  const sect = a.originSectId ? summarizeSect(state, a.originSectId) : null;
  const parent = a.evolution?.parentArtId ? summarizeArt(state, a.evolution.parentArtId) : null;

  const payload = {
    worldContext: summarizeWorld(state),
    art: summarizeArt(state, artId),
    creator,
    sect,
    parentArt: parent
  };

  const prompt = [
    "아래 무공 비급의 심층 무학 해설서를 편찬하라.",
    "입력된 초식명(moves), 계열, 상성(counterTags/weakTags), 창안자 정보를 충실히 반영할 것.",
    "출력 JSON 형식:",
    JSON.stringify({
      qiPrinciple: "내공 운용(운기조식)과 발경 원리 2~3문장",
      moveDetails: [
        { name: "초식명", motion: "동작과 검로/권로 묘사 1~2문장", effect: "실전 위력과 전술적 용도 1문장" }
      ],
      weaknessAndCounter: "이 무공의 취약점(weakTags 반영)과 고수들이 파훼를 시도하는 방식 2문장",
      legacyNote: "수련 시 주의할 점(주화입마 위험 등)과 비급의 무림사적 가치 1~2문장"
    }),
    "",
    "입력 데이터:",
    JSON.stringify(payload)
  ].join("\n");

  const result = await callGeminiJSON({
    prompt,
    modelTier: "pro",
    temperature: 0.85,
    loadingLabel: `'${a.name}'의 심층 무학 해설서를 편찬 중입니다`
  });

  if (!result.ok) return result;

  const rawMoves = Array.isArray(result.data?.moveDetails) ? result.data.moveDetails : [];
  a.detailedLore = {
    qiPrinciple: String(result.data?.qiPrinciple || "").trim(),
    moveDetails: rawMoves
      .filter((m) => m && m.name)
      .slice(0, 4)
      .map((m) => ({
        name: String(m.name).trim(),
        motion: String(m.motion || "").trim(),
        effect: String(m.effect || "").trim()
      })),
    weaknessAndCounter: String(result.data?.weaknessAndCounter || "").trim(),
    legacyNote: String(result.data?.legacyNote || "").trim(),
    generatedAtYear: state.meta.worldYear
  };

  return { ok: true, detailedLore: a.detailedLore, model: result.model };
}
