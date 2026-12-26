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

// 하위 호환용 참조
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
  "너는 정통 무협 연대기 사관이자 비급 편찬가다.",
  "반드시 입력된 JSON의 연도(강호력), 시대명, 현재 연도 경지 상한, 인물, 문파, 승패 및 수치 결과를 100% 사실로 고정하고 서술한다.",
  "입력 데이터에 없는 기존 무협 고유명사(소림, 무당, 화산, 남궁세가, 마교 등)를 임의로 등장시키지 마라.",
  "특히 '무림태동기'에는 거대 명문이나 구파일방이 아직 존재하지 않는 거친 개척기 분위기를 유지하라.",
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
  "supreme_sect_expired"
]);

let memoryApiKey = "";
let memoryPreset = "auto"; // "auto" | "flash" | "pro"
let memoryModels = { ...DEFAULT_MODEL_IDS };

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
  const flashPool = ids.filter((id) => /flash/i.test(id)).sort((a, b) => scoreModelCandidate(b) - scoreModelCandidate(a));
  const proPool = ids.filter((id) => /pro/i.test(id)).sort((a, b) => scoreModelCandidate(b) - scoreModelCandidate(a));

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
        const isTextGemini =
          id.startsWith("gemini-") &&
          methods.includes("generateContent") &&
          !/(image|tts|audio|live|embedding|vision|robotics|computer-use|aqa)/i.test(id);
        return isTextGemini;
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
// 2. Gemini REST JSON 호출 코어 (타임아웃 · 404 폴백 · 파싱 방어)
// =========================================================
async function callGeminiJSON({
  prompt,
  modelTier = "flash",
  temperature = 0.75,
  timeoutMs = 18000,
  overrideModel = null,
  allowFallback = true
}) {
  const apiKey = getApiKey();
  if (!apiKey) {
    return { ok: false, skipped: true, reason: "API 키가 설정되지 않아 기본 로그를 유지합니다." };
  }

  const model = overrideModel || resolveModel(modelTier);
  const url = `${API_BASE}/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;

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

    // 선택한 모델이 종료(404)되었을 경우 안전 기본 모델로 1회 자동 재시도
    if (res.status === 404 && allowFallback && model !== FALLBACK_MODEL) {
      clearTimeout(timer);
      return callGeminiJSON({
        prompt,
        modelTier,
        temperature,
        timeoutMs,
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

  return {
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
    role: c.role,
    origin: c.origin,
    realm: REALM_NAMES[c.realm?.rankIndex ?? 0] || "삼류",
    isCenturyGenius: isCenturyGeniusChar(c),
    traits: c.traits || []
  };
}

function summarizeSect(state, sectId) {
  const s = state.sects?.[sectId];
  if (!s) return null;
  const regionName = state.world?.regions?.[s.regionId]?.name || "중원";
  const isSupreme = Boolean(state.world?.supremeSect?.active && state.world.supremeSect.sectId === s.id);
  return {
    id: s.id,
    name: s.name,
    orgType: s.orgType,
    alignment: s.alignment,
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
    keywords: a.evolution?.keywords || []
  };
}

function getRecentMajorHistory(state, excludeIds = new Set()) {
  return (state.chronicle || [])
    .filter((log) => log.importance >= 3 && !excludeIds.has(log.id))
    .slice(-3)
    .map((log) => `[강호력 ${log.year}년 ${SEASONS[log.season] || ""}] ${log.narrative}`);
}

// =========================================================
// 4. 주요 세계 이벤트 배치 서사화
// =========================================================
export async function enrichEventsWithAI(state, events, options = {}) {
  const targets = (events || []).filter((e) => e && e.importance >= (options.minImportance ?? 3));
  if (targets.length === 0) return { ok: true, updatedCount: 0, skipped: true };

  const allowRename = Boolean(options.allowRename);
  const excludeIds = new Set(targets.map((e) => e.id));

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
    ? `- type이 "sect_founded"인 경우, 지역과 창시자 특성에 어울리는 자연스러운 문파·세가·방파명 1개를 refinedSectName에 제안할 수 있다(세가라면 창시자 성씨를 유지하고 기존 세력명과 겹치지 않게 할 것).`
    : `- 문파명과 인물명은 입력된 그대로 유지하고 refinedSectName은 null로 두어라.`;

  const prompt = [
    "아래 강호 연대기 사건들을 정통 무협 사서(史書) 문체로 다듬어라.",
    "작성 규칙:",
    "- 각 사건의 narrative는 2~3문장(110~190자 내외)으로 간결하고 현장감 있게 작성한다.",
    "- 반드시 '강호력 N년 계절' 시점과 입력된 인물·문파·결과를 정확히 반영한다.",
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
    temperature: 0.75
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
    evolvedArt: {
      category: newArt.category,
      realm: REALM_NAMES[newArt.rankIndex] || "일류",
      generation: newArt.evolution?.generation || 2,
      keywords: newArt.evolution?.keywords || [],
      powerCoef: newArt.combat?.powerCoef,
      counterTags: newArt.combat?.counterTags || [],
      weakTags: newArt.combat?.weakTags || []
    }
  };

  const prompt = [
    "문파의 고수가 기존 무공을 개량·진화시켜 창안한 신규 무공 비급의 설정을 작성하라.",
    "작성 규칙:",
    "- name: keywords와 category, 문파 기풍이 자연스럽게 녹아든 한자식 무협 비급명(3~8자).",
    "- summary: 원본 무공(parentArt)의 어떤 한계를 어떻게 극복했는지, counterTags에 강하고 weakTags에 주의해야 하는 실전 특징을 담아 2문장으로 작성.",
    "- moves: 해당 경지와 계열에 어울리는 대표 초식명 3~4개 배열(부연 설명 없이 순수 초식명만 3~7자).",
    "- narrative: 이 비급의 창안을 알리는 강호 연대기 1~2문장(강호력 연도와 계절, 창안자, 새 비급명 포함).",
    "- 출력 JSON 형식:",
    '  { "name": "비급명", "summary": "해설 2문장", "moves": ["초식1", "초식2", "초식3"], "narrative": "연대기 기록" }',
    "",
    "입력 데이터:",
    JSON.stringify(payload)
  ].join("\n");

  const result = await callGeminiJSON({
    prompt,
    modelTier: options.modelTier || "pro",
    temperature: 0.85
  });

  if (!result.ok) return result;

  const { name, summary, moves, narrative } = result.data || {};
  const artRef = state.martialArts[newArt.id];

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

  return { ok: true, art: artRef, log, model: result.model };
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
    "아래 문파 비무 결과를 바탕으로 강호 연대기에 남길 비무 기록을 작성하라.",
    "작성 규칙:",
    "- 입력된 각 대전의 승자, 사용 무공, 상성 우위(matchupNotes), 최종 승리 문파를 절대 왜곡하지 마라.",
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
    temperature: 0.75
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
