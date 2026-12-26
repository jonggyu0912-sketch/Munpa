// api.js
import {
  REALM_NAMES,
  MARTIAL_ART_CATEGORIES,
  STYLE_LABELS,
  ELEMENT_LABELS,
  getYearRealmCapInfo,
  isCenturyGeniusChar,
  getTalentInfo,
  getConstitutionInfo,
  getPersonalRealmCeiling
} from "./realmRules.js";
import {
  BOND_TYPE_LABELS,
  getSectHierarchy,
  getRelativeTitle
} from "./sectActions.js";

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
const POLICY_LABELS = {
  balanced: "중용 유지",
  strict: "엄격 수련",
  mercantile: "실리 경영",
  chivalrous: "의협 행보",
  secluded: "은둔 자중"
};
const INTEGRITY_LABELS = {
  intact: "완본",
  fragmented: "잔결(일부 소실)",
  draft: "미완 초고",
  lost: "실전(전승 단절)"
};

const API_BASE = "https://generativelanguage.googleapis.com/v1beta/models";

const SYSTEM_INSTRUCTION = [
  "너는 완전히 독창적인 이차원 무림의 연대기 사관이자 정통 무협 소설가다.",
  "반드시 입력된 JSON의 차원명, 연호, 연도, 경지 상한, 인물, 재능 등급, 특수 체질, 문파 배분(일대/이대/삼대제자·사형/사제·사백/사숙), 실제 인물 관계(결의·도려·질투·은인·원수), 분파 노선, 무공 묘리/속성, 승패 결과를 100% 사실로 고정하고 서술한다.",
  "추상적이고 뻔한 미사여구 대신 눈앞에 그려지는 구체적 디테일(지형, 건축의 낡음, 흉터, 옷자락의 먼지, 칼날의 파열음, 경맥의 흐름, 감정의 골이 생긴 구체적 사건)로 살아 숨 쉬는 세계를 묘사하라.",
  "기존 한국·중국 전통 무협의 고유명사와 클리셰(구파일방, 오대세가, 세외오궁, 소림, 무당, 화산, 아미, 개방, 남궁, 당가, 모용, 제갈, 팽가, 황보, 천마신교, 혈교, 무림맹, 사파련, 하남·섬서·산동·사천·서역 등 현실 지명)를 절대 사용하지 마라.",
  "절맥 타통 각성, 타고난 자질의 한계를 깨는 파경, 불세출의 천재 출현, 700년 만의 자연경 대종사 탄생, 멸문 혈전은 그 무게가 전해지도록 묵직하게 기록하라.",
  "이모지, 현대적 유행어, 게임 시스템 용어(HP, 스탯, 수치, 버프, 레벨, 티어, 턴, 슬롯 등)를 절대 쓰지 말고 정통 한국어 무협 문체로 작성하라.",
  "반드시 요청한 JSON 스키마 형식으로만 응답하라."
].join(" ");

const PRO_EVENT_TYPES = new Set([
  "era_changed",
  "order_established",
  "order_upgraded",
  "order_reshuffled",
  "sect_founded",
  "sect_schism",
  "schism_art_created",
  "sect_war",
  "sect_extinct",
  "sect_succession",
  "century_genius_born",
  "constitution_awakened",
  "yin_block_death",
  "sect_tier_up",
  "tournament_concluded",
  "crisis_started",
  "crisis_escalated",
  "crisis_victory",
  "crisis_defeat",
  "natural_realm_ascended",
  "supreme_sect_acclaimed",
  "supreme_sect_expired",
  "art_created",
  "art_evolved",
  "art_restored",
  "art_exchanged",
  "npc_art_evolved",
  "npc_art_created",
  "clan_marriage",
  "sect_marriage",
  "vassal_pledged",
  "vassal_independent",
  "diplomacy_mediated",
  "espionage_success",
  "espionage_failed",
  "defector_accepted",
  "secret_realm_opened",
  "secret_realm_victory",
  "secret_realm_defeat",
  "serendipity_found",
  "relic_crafted",
  "disciple_betrayal",
  "world_ranking_published"
]);

let memoryApiKey = "";
let memoryPreset = "auto";
let memoryModels = { ...DEFAULT_MODEL_IDS };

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
// 1-B. Google API 최신 모델 실시간 조회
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
// 2. Gemini REST JSON 호출 코어
// =========================================================
async function callGeminiJSON({
  prompt,
  modelTier = "flash",
  temperature = 0.8,
  timeoutMs = 38000,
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
// 3. 심층 컨텍스트 추출기 (배분 · 재능 · 체질 · 관계망 · 분파 노선 반영)
// =========================================================
function getAge(state, char) {
  const endYear = char.timeline?.deathYear ?? state.meta.worldYear;
  return Math.max(0, endYear - (char.timeline?.birthYear ?? 0));
}

function fullName(c) {
  return c ? `${c.familyName || ""}${c.givenName || ""}` : "미상";
}

function relationLabel(score) {
  const v = Number(score) || 0;
  if (v >= 70) return "혈맹·세교";
  if (v >= 30) return "우호 교류";
  if (v <= -70) return "혈원·숙적";
  if (v <= -30) return "경쟁·견제";
  return "중립·관망";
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
  const sect = c.sectId ? state.sects?.[c.sectId] : null;
  const master = c.masterId ? state.characters?.[c.masterId] : null;
  const talent = getTalentInfo(c);
  const con = getConstitutionInfo(c);
  const hInfo = sect ? getSectHierarchy(state, sect.id).byCharId[c.id] : null;

  return {
    id: c.id,
    name: fullName(c),
    title: c.title,
    age: getAge(state, c),
    status: c.status,
    sectName: sect ? sect.name : "무소속",
    role: c.role,
    hierarchyRank: hInfo ? hInfo.titleLabel : c.role,
    joinOrder: c.joinOrder ?? null,
    origin: c.origin,
    recruitType:
      c.recruitType === "founder" ? "개파조사" :
      c.recruitType === "bloodline" ? "가문혈통" :
      c.recruitType === "guest" ? "외부 초빙 객경" : "정통 입문 제자",
    loyalty: c.loyalty ?? 75,
    ambition: c.ambition ?? 50,
    talentGrade: talent.name,
    personalRealmCeiling: REALM_NAMES[getPersonalRealmCeiling(c)] || "일류",
    constitution: con ? `${con.displayName} (${con.activeDesc})` : null,
    agingNote: (c.agingDecay || 0) >= 10 ? "고령 노쇠 진행 중" : (c.agingDecay || 0) > 0 ? "초기 노화" : "전성기 또는 성장기",
    directMasterName: master ? fullName(master) : null,
    realm: REALM_NAMES[c.realm?.rankIndex ?? 0] || "삼류",
    isCenturyGenius: isCenturyGeniusChar(c),
    feats: c.feats || { duelsWon: 0, commissionsDone: 0 },
    traits: c.traits || []
  };
}

function summarizeSect(state, sectId) {
  const s = state.sects?.[sectId];
  if (!s) return null;
  const regionName = state.world?.regions?.[s.regionId]?.name || "중주";
  const isSupreme = Boolean(state.world?.supremeSect?.active && state.world.supremeSect.sectId === s.id);
  const dim = state.world?.dimension;
  const suzerain = s.suzerainId ? state.sects?.[s.suzerainId] : null;
  const parentSect = s.lineage?.parentSectId ? state.sects?.[s.lineage.parentSectId] : null;
  const vassals = (s.vassalIds || []).map((id) => state.sects?.[id]?.name).filter(Boolean);
  const relics = (s.relicIds || []).map((id) => state.relics?.[id]?.name).filter(Boolean);

  return {
    id: s.id,
    name: s.name,
    orgType: dim?.orgLabels?.[s.orgType] || s.orgType,
    alignment: dim?.alignmentLabels?.[s.alignment] || s.alignment,
    region: regionName,
    tierName: TIER_NAMES[s.tier] || "초막",
    policy: POLICY_LABELS[s.policy] || "중용 유지",
    isSupremeSect: isSupreme,
    foundedYear: s.foundedYear,
    generationCount: s.lineage?.generationCount ?? 1,
    parentSectName: parentSect ? parentSect.name : null,
    schismDoctrine: s.schismDoctrine?.summary || null,
    suzerainName: suzerain ? suzerain.name : null,
    vassalNames: vassals,
    relicNames: relics
  };
}

function summarizeArt(state, artId) {
  const a = state.martialArts?.[artId];
  if (!a) return null;
  return {
    id: a.id,
    name: a.name,
    category: a.category,
    style: STYLE_LABELS[a.styleTag] || a.styleTag || "강",
    element: ELEMENT_LABELS[a.element] || a.element || "무속성",
    realm: REALM_NAMES[a.rankIndex ?? 0] || "삼류",
    integrity: INTEGRITY_LABELS[a.integrity] || "완본",
    generation: a.evolution?.generation ?? 1,
    keywords: a.evolution?.keywords || [],
    schismDoctrine: a.evolution?.schismDoctrine || null,
    counterTags: a.combat?.counterTags || [],
    weakTags: a.combat?.weakTags || [],
    moves: a.lore?.moves || [],
    summary: a.lore?.summary || ""
  };
}

function getRecentMajorHistory(state, excludeIds = new Set()) {
  const cal = state.world?.dimension?.calendarName || "신력";
  return (state.chronicle || [])
    .filter((log) => log.importance >= 3 && !excludeIds.has(log.id))
    .slice(-4)
    .map((log) => `[${cal} ${log.year}년 ${SEASONS[log.season] || ""}] ${log.narrative}`);
}

function getSectDiplomaticContext(state, sectId) {
  const s = state.sects?.[sectId];
  if (!s) return [];

  const cal = state.world?.dimension?.calendarName || "신력";
  const allSects = Object.values(state.sects || {}).filter((o) => o.id !== sectId);

  const candidates = allSects
    .map((o) => {
      const score = Number(s.relations?.[o.id] || 0);
      const sameRegion = o.regionId === s.regionId && o.status === "active";
      const isSuzerain = s.suzerainId === o.id;
      const isVassal = (s.vassalIds || []).includes(o.id);
      const isAllied = s.pacts?.[o.id] === "alliance";
      const isParentOrBranch = s.lineage?.parentSectId === o.id || o.lineage?.parentSectId === s.id;
      const sharedLogs = (state.chronicle || [])
        .filter((l) => l.refs?.sectIds?.includes(sectId) && l.refs?.sectIds?.includes(o.id))
        .slice(-3)
        .map((l) => `[${cal} ${l.year}년] ${l.narrative}`);

      const priority =
        Math.abs(score) +
        (isSuzerain || isVassal ? 80 : 0) +
        (isAllied ? 70 : 0) +
        (isParentOrBranch ? 95 : 0) +
        (sameRegion ? 35 : 0) +
        sharedLogs.length * 40;

      return { sect: o, score, sameRegion, isSuzerain, isVassal, isAllied, isParentOrBranch, sharedLogs, priority };
    })
    .filter((x) => x.priority >= 20 || x.sect.status === "active")
    .sort((a, b) => b.priority - a.priority)
    .slice(0, 5);

  return candidates.map((x) => ({
    targetSectName: x.sect.name,
    targetStatus: x.sect.status === "extinct" ? "멸문" : "활성",
    targetAlignment: state.world?.dimension?.alignmentLabels?.[x.sect.alignment] || x.sect.alignment,
    relationScore: x.score,
    stance: x.isSuzerain
      ? "종주 세력(의탁 중)"
      : x.isVassal
        ? "산하 속국 세력"
        : x.isAllied
          ? "혈맹·세교"
          : x.isParentOrBranch
            ? "모문파/분파 정통성 갈등"
            : relationLabel(x.score),
    sameRegionConflict: x.sameRegion,
    recordedEvents: x.sharedLogs
  }));
}

function getCharacterConnectionContext(state, charId) {
  const c = state.characters?.[charId];
  if (!c) return { people: [], personalLogs: [] };

  const cal = state.world?.dimension?.calendarName || "신력";
  const sect = c.sectId ? state.sects?.[c.sectId] : null;
  const map = new Map();

  const addPerson = (other, tag, bondInfo = null) => {
    if (!other || other.id === c.id) return;
    const prev = map.get(other.id);
    if (prev) {
      if (!prev.tags.includes(tag)) prev.tags.push(tag);
      if (bondInfo && !prev.actualBond) prev.actualBond = bondInfo;
      return;
    }
    const oSect = other.sectId ? state.sects?.[other.sectId] : null;
    const relTitle = sect && other.sectId === sect.id ? getRelativeTitle(state, c.id, other.id) : null;
    const ageInverted =
      relTitle === "사형" || relTitle === "대사형"
        ? getAge(state, other) < getAge(state, c)
        : relTitle === "사제"
          ? getAge(state, other) > getAge(state, c)
          : false;

    map.set(other.id, {
      name: fullName(other),
      age: getAge(state, other),
      sectName: oSect ? oSect.name : "무소속",
      role: other.role,
      sectCallTitle: relTitle,
      ageVsOrderNote: ageInverted ? "나이와 입문 서열이 역전된 관계" : null,
      realm: REALM_NAMES[other.realm?.rankIndex ?? 0] || "삼류",
      status: other.status === "dead" ? "고인" : "생존",
      actualBond: bondInfo,
      tags: [tag]
    });
  };

  // 1) 실제 형성된 인연/원한(bonds) 최우선 등록
  for (const [oid, b] of Object.entries(c.bonds || {})) {
    const other = state.characters?.[oid];
    if (other) {
      const label = BOND_TYPE_LABELS[b.type]?.label || b.type;
      addPerson(other, `확정 인연(${label})`, `${label}: ${b.reason || ""}`);
    }
  }

  // 2) 직속 사부 · 제자 · 배분 동문
  if (c.masterId && state.characters?.[c.masterId]) {
    addPerson(state.characters[c.masterId], "직속 사부");
  }
  for (const other of Object.values(state.characters || {})) {
    if (other.masterId === c.id) addPerson(other, "직속 제자");
  }
  if (sect) {
    if (sect.leaderId && sect.leaderId !== c.id) {
      addPerson(state.characters?.[sect.leaderId], "현임 문파 수장");
    }
    const mates = Object.values(state.characters || {})
      .filter((o) => o.sectId === sect.id && o.id !== c.id && o.status !== "dead")
      .sort((a, b) => (a.absGen ?? 99) - (b.absGen ?? 99) || (a.joinOrder ?? 999) - (b.joinOrder ?? 999))
      .slice(0, 5);
    for (const m of mates) {
      addPerson(m, getRelativeTitle(state, c.id, m.id) || "동문");
    }
  }

  const personalLogs = (state.chronicle || [])
    .filter((l) => l.refs?.charIds?.includes(charId))
    .slice(-5);
  for (const log of personalLogs) {
    for (const oid of log.refs?.charIds || []) {
      if (oid !== charId) addPerson(state.characters?.[oid], `연대기 인연(${log.type})`);
    }
  }

  return {
    people: Array.from(map.values()).slice(0, 8),
    personalLogs: personalLogs.map((l) => `[${cal} ${l.year}년] ${l.narrative}`)
  };
}

// =========================================================
// 4. 깨달음 · 영감 전용 AI 편찬 (경지 돌파 · 숙련 100 극의 각성)
// =========================================================
export async function generateEnlightenmentWithAI(state, context = {}, options = {}) {
  const { kind, charId, artId, enlightenmentEntry, log, extra } = context;
  const char = state.characters?.[charId];
  if (!char || !enlightenmentEntry) {
    return { ok: false, reason: "깨달음 기록 대상을 찾을 수 없습니다." };
  }

  const sect = char.sectId ? summarizeSect(state, char.sectId) : null;
  const art = artId ? summarizeArt(state, artId) : null;
  const master = char.masterId ? summarizeChar(state, char.masterId) : null;
  const legacy = char.mentorLegacyId ? state.legacies?.[char.mentorLegacyId] : null;

  const payload = {
    worldContext: summarizeWorld(state, new Set(log ? [log.id] : [])),
    kind,
    character: summarizeChar(state, charId),
    sect,
    art,
    directMaster: master,
    legacySummary: legacy?.summary || null,
    extra: extra || {},
    baseEntry: enlightenmentEntry
  };

  const guide =
    kind === "mastery_completed"
      ? "무인이 특정 무공의 숙련을 100% 대성에 이르러 초식을 각성한 찰나의 깨달음을 서술하라. 초식의 궤적·호흡·기운이 어떻게 하나로 통일되었는지 구체적으로 묘사할 것."
      : "무인이 오랜 수련과 병목, 기연·영약·폐관 또는 파경 끝에 새로운 경지의 벽을 부순 깨달음을 서술하라. 어떤 사소한 자연 현상이나 내면의 번뇌 해소에서 돈오가 왔는지, 돌파 직후 몸과 기세가 어떻게 바뀌었는지 구체적으로 묘사할 것.";

  const prompt = [
    guide,
    "작성 규칙:",
    "- trigger: 깨달음을 촉발한 구체적 계기 1문장(35~65자).",
    "- insight: 그 순간 무인이 깨달은 무학의 진의와 이치 2문장(90~150자).",
    "- aftermath: 돌파 또는 각성 직후 몸·눈빛·검기·기운에 나타난 생생한 변화 1~2문장(60~110자).",
    "- narrative: 연대기에 기록될 2문장(110~170자, 연호·연도·인물명·달성 경지/무공명 포함).",
    "- 출력 JSON 형식:",
    '  { "trigger": "계기", "insight": "깨달음의 본질", "aftermath": "직후 변화", "narrative": "연대기 기록" }',
    "",
    "입력 데이터:",
    JSON.stringify(payload)
  ].join("\n");

  const result = await callGeminiJSON({
    prompt,
    modelTier: options.modelTier || "pro",
    temperature: 0.86,
    loadingLabel:
      kind === "mastery_completed"
        ? `'${art?.name || "무공"}' 대성 각성의 깨달음을 기록 중입니다`
        : `'${fullName(char)}'의 경지 돌파 깨달음을 편찬 중입니다`
  });

  if (!result.ok) return result;
  const d = result.data || {};

  if (typeof d.trigger === "string" && d.trigger.trim().length > 4) {
    enlightenmentEntry.trigger = d.trigger.trim();
  }
  if (typeof d.insight === "string" && d.insight.trim().length > 10) {
    enlightenmentEntry.insight = d.insight.trim();
  }
  if (typeof d.aftermath === "string" && d.aftermath.trim().length > 8) {
    enlightenmentEntry.aftermath = d.aftermath.trim();
  }
  if (log && typeof d.narrative === "string" && d.narrative.trim().length > 12) {
    log.narrative = d.narrative.trim();
  }

  // 무공 숙련 100 대성인 경우 해당 비급의 enlightenmentNotes에도 극의 메모 반영
  if (kind === "mastery_completed" && artId && state.martialArts?.[artId]) {
    const notes = state.martialArts[artId].enlightenmentNotes || [];
    const lastNote = notes[notes.length - 1];
    if (lastNote && lastNote.charId === charId && d.insight) {
      lastNote.text = `${fullName(char)}: ${d.insight.trim()}`;
    }
  }

  return { ok: true, entry: enlightenmentEntry, model: result.model };
}

// =========================================================
// 5. 주요 세계 이벤트 배치 서사화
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
    ? `- type이 "sect_founded"인 경우, 이 차원의 분위기와 창시자 특성에 어울리는 독창적 세력명 1개를 refinedSectName에 제안할 수 있다(혈족/세가라면 창시자 성씨 유지, 중복 금지).`
    : `- 세력명과 인물명은 입력된 그대로 유지하고 refinedSectName은 null로 두어라.`;

  const prompt = [
    "아래 이차원 무림 연대기 사건들을 정통 무협 사서(史書) 문체로 생생하게 다듬어라.",
    "작성 규칙:",
    "- 각 사건의 narrative는 2~3문장(120~210자 내외)으로 사건의 원인, 현장감, 강호의 파장이 느껴지게 작성한다.",
    `- 반드시 '${cal} N년 계절' 시점과 입력된 인물·세력·체질·결과를 정확히 반영한다.`,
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
    temperature: 0.78,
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

    if (allowRename && target.type === "sect_founded" && typeof item.refinedSectName === "string") {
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
// 6. 진화(개량) 및 백지 창안 비급 작명 · 초식 · 영감/깨달음 생성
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
    "고수가 기존 무공을 개량·진화시켜 창안한 신규 무공 비급의 설정과 개량 당시의 깨달음을 작성하라.",
    "작성 규칙:",
    "- name: keywords, category, style(묘리), element(속성)가 녹아든 독창적 무협 비급명(3~8자). 사용자가 이미 customName을 넣었다면 입력된 이름을 존중하라.",
    "- summary: 원본 무공(parentArt)의 어떤 한계를 어떻게 극복했는지 2~3문장으로 구체적으로 작성.",
    "- moves: 해당 경지·계열·묘리에 어울리는 대표 초식명 3~4개 배열(3~7자).",
    "- inspiration: 개량 과정에서 무엇을 보고 어떤 결함을 깨달아 새 초식을 빚어냈는지 영감과 깨달음 2문장(90~160자).",
    "- narrative: 이 비급의 개량을 알리는 연대기 2문장(연호·연도·계절, 창안자, 새 비급명, 핵심 깨달음 포함).",
    "- 출력 JSON 형식:",
    '  { "name": "비급명", "summary": "해설", "moves": ["초식1", "초식2", "초식3"], "inspiration": "개량 깨달음", "narrative": "연대기 기록" }',
    "",
    "입력 데이터:",
    JSON.stringify(payload)
  ].join("\n");

  const result = await callGeminiJSON({
    prompt,
    modelTier: options.modelTier || "pro",
    temperature: 0.85,
    loadingLabel: "개량 비급의 명칭·초식과 창안 깨달음을 편찬 중입니다"
  });

  if (!result.ok) return result;
  return applyArtEnrichment(state, newArt.id, log, result.data, result.model, {
    keepCustomName: Boolean(options.keepCustomName),
    kind: "art_evolved"
  });
}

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
    "고수가 기존 무공에 의존하지 않고 백지에서 독자적인 1세대 원전 무공을 창안했다. 비급 설정과 창안 순간의 영감을 작성하라.",
    "작성 규칙:",
    "- name: keywords, category, style(묘리), element(속성), 창안자 체질/성향이 녹아든 독창적 비급명(3~8자).",
    "- summary: 이 무공의 운용 원리와 실전 특징을 담아 2~3문장으로 구체적으로 작성.",
    "- moves: 대표 초식명 3~4개 배열(3~7자).",
    "- inspiration: 창안자가 어떤 자연 현상·사투·고뇌에서 결정적 영감을 얻어 백지 위 첫 초식을 세웠는지 2문장(90~160자).",
    "- narrative: 이 독자 무공의 창안을 알리는 연대기 2문장(연호·연도·계절, 문파, 창안자, 새 비급명, 영감 포함).",
    "- 출력 JSON 형식:",
    '  { "name": "비급명", "summary": "해설", "moves": ["초식1", "초식2", "초식3"], "inspiration": "창안 영감과 깨달음", "narrative": "연대기 기록" }',
    "",
    "입력 데이터:",
    JSON.stringify(payload)
  ].join("\n");

  const result = await callGeminiJSON({
    prompt,
    modelTier: options.modelTier || "pro",
    temperature: 0.9,
    loadingLabel: "신규 창안 무공의 비급서와 영감 비화를 집필 중입니다"
  });

  if (!result.ok) return result;
  return applyArtEnrichment(state, newArt.id, log, result.data, result.model, {
    keepCustomName: Boolean(options.keepCustomName),
    kind: "art_created"
  });
}

function applyArtEnrichment(state, artId, log, data, model, opts = {}) {
  const { name, summary, moves, inspiration, narrative } = data || {};
  const artRef = state.martialArts[artId];
  const creator = artRef.creatorId ? state.characters?.[artRef.creatorId] : null;

  if (!opts.keepCustomName && typeof name === "string" && name.trim().length >= 2 && name.trim().length <= 16) {
    artRef.name = artRef.integrity === "draft" ? `${name.trim()}(초고)` : name.trim();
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
  if (typeof inspiration === "string" && inspiration.trim().length >= 10) {
    const cleanInsp = inspiration.trim();
    artRef.enlightenmentNotes = artRef.enlightenmentNotes || [];
    if (artRef.enlightenmentNotes.length > 0 && artRef.enlightenmentNotes[artRef.enlightenmentNotes.length - 1].kind === opts.kind) {
      artRef.enlightenmentNotes[artRef.enlightenmentNotes.length - 1].text = cleanInsp;
    } else {
      artRef.enlightenmentNotes.push({
        year: state.meta.worldYear,
        charId: artRef.creatorId,
        charName: creator ? fullName(creator) : "미상",
        kind: opts.kind || "art_created",
        text: cleanInsp
      });
    }

    if (creator) {
      creator.enlightenmentLogs = creator.enlightenmentLogs || [];
      creator.enlightenmentLogs.push({
        id: `enl_${state.meta.worldYear}_${Math.floor(Math.random() * 9999)}`,
        year: state.meta.worldYear,
        season: state.meta.season,
        kind: opts.kind || "art_created",
        artId: artRef.id,
        title: `'${artRef.name}' ${opts.kind === "art_evolved" ? "개량·진화" : "창안"} 영감`,
        trigger: "장경각 무학 연구와 실전 사유",
        insight: cleanInsp,
        aftermath: `${artRef.category}(${STYLE_LABELS[artRef.styleTag] || artRef.styleTag}) 계열의 새로운 장을 열었다.`
      });
    }
  }

  if (log && typeof narrative === "string" && narrative.trim().length >= 10) {
    log.narrative = narrative.trim();
  }

  return { ok: true, art: artRef, log, model };
}

// =========================================================
// 7. 본격 무협 소설급 전투씬 서술 (원수/도려 심리 · 분파 원류 대결 · 체질 반영)
// =========================================================
export async function enrichSectMatchWithAI(state, matchResult, options = {}) {
  if (!matchResult?.ok || !matchResult.log) {
    return { ok: false, reason: "유효한 전투 결과가 아닙니다." };
  }

  const battleKind =
    options.battleKind ||
    (matchResult.log.type === "sect_war"
      ? "war"
      : matchResult.log.type === "friendly_exchange"
        ? "friendly"
        : "match");
  const sectIds = matchResult.log.refs?.sectIds || [];

  const sectA = sectIds[0] ? state.sects?.[sectIds[0]] : null;
  const sectB = sectIds[1] ? state.sects?.[sectIds[1]] : null;
  const pairRelationScore = sectA && sectB ? Number(sectA.relations?.[sectB.id] || 0) : 0;

  const payload = {
    worldContext: summarizeWorld(state, new Set([matchResult.log.id])),
    battleKind,
    pairRelation: sectA && sectB ? `${sectA.name} ↔ ${sectB.name} (${relationLabel(pairRelationScore)})` : null,
    schismMeta: matchResult.schismMeta || matchResult.log.outcome?.schismMeta || null,
    sects: sectIds.map((id) => summarizeSect(state, id)).filter(Boolean),
    winnerSectName: matchResult.winnerSectName,
    loserSectName: matchResult.loserSectName,
    outcomeSummary: matchResult.log.outcome || {},
    matches: (matchResult.matches || []).map((m) => {
      const snap = m.powerSnapshot || {};
      const fighters = Object.entries(snap).map(([cid, s]) => {
        const ch = state.characters?.[cid];
        const con = ch ? getConstitutionInfo(ch) : null;
        const pArt = s.primaryArtId ? state.martialArts?.[s.primaryArtId] : null;
        const hInfo = ch?.sectId ? getSectHierarchy(state, ch.sectId).byCharId[ch.id] : null;

        return {
          name: ch ? fullName(ch) : cid,
          hierarchyRank: hInfo?.titleLabel || ch?.role || null,
          realm: REALM_NAMES[ch?.realm?.rankIndex ?? 0] || "삼류",
          age: ch ? getAge(state, ch) : null,
          constitution: con ? con.displayName : null,
          aging: (ch?.agingDecay || 0) >= 10 ? "노쇠한 노고수" : null,
          traits: ch?.traits || [],
          primaryArt: s.primaryArtName,
          artCategory: pArt?.category || null,
          artStyle: pArt ? STYLE_LABELS[pArt.styleTag] || pArt.styleTag : null,
          artElement: pArt ? ELEMENT_LABELS[pArt.element] || pArt.element : null,
          hasInnerOuterHarmony: Boolean(s?.harmony?.hasHarmony),
          bondEffect: s?.bondMod?.label || null,
          matchupCountered: s?.matchup?.countered || [],
          matchupWeakened: s?.matchup?.weakened || [],
          usedRelic: (s?.breakdown?.relicBonus || 0) > 0
        };
      });

      return {
        matchNo: m.matchNo,
        fighterA: m.fighterA,
        fighterB: m.fighterB,
        winner: m.winnerName,
        loser: m.loserName,
        lethalKill: Boolean(m.lethalKill),
        lifeDeathBreak: Boolean(m.lifeDeathBreak),
        roundsPlayed: m.roundsPlayed,
        fighters,
        roundFlow: (m.rounds || []).map((r) => ({
          round: r.round,
          dominant: r.dominant,
          usedArt: r.usedArt,
          summary: r.summary
        }))
      };
    })
  };

  const toneGuide =
    battleKind === "war"
      ? "생사를 건 전면 문파 혈전이다. 살기, 전사자(lethalKill), 산문이 불타거나 신물·비급이 탈취되는 처절한 현장감을 그려라."
      : battleKind === "secret_realm"
        ? "고대 비경과 천지영약을 두고 벌이는 치열한 쟁탈전이다. 신비로운 비경의 지형과 영기 속에서 펼쳐지는 공방을 그려라."
        : battleKind === "crisis"
          ? "천하의 운명을 건 위기 전선의 결전이다. 비장하고 압도적인 전장의 열기를 담아라."
          : battleKind === "friendly"
            ? "우호 문파 간의 친선 연무 교류전이다. 살기는 거두되 정교한 초식 공방과 상호 경의가 묻어나게 그려라."
            : "자존심과 명성을 건 정식 문파 비무다. 고수들의 기세 대결, 초식의 궤적, 상성과 묘리 공방의 묘미를 치밀하게 그려라.";

  const prompt = [
    "아래 전투 데이터를 바탕으로 정통 무협 소설의 한 장면 같은 박진감 넘치는 전투 서사를 작성하라.",
    toneGuide,
    "작성 규칙:",
    "- 입력된 각 대전의 승자·패자, 사용 무공의 계열·묘리(강/유/쾌/중/변/패/환)·속성·초식명, 상성 우위/불리, 특수 체질, 원수/도려/지기 심리전(bondEffect), 생사경 파경(lifeDeathBreak), 전사자 여부를 절대 왜곡하지 마라.",
    "- schismMeta가 존재한다면, 모문파와 분파가 같은 원류 무공에서 갈라져 나온 노선 차이를 어떻게 초식으로 증명하려 했는지 반드시 묘사하라.",
    "- battleScene: 4~5개 문단(총 700~1,100자 내외, 문단은 줄바꿈 두 번 \\n\\n으로 구분). 대치와 심리전 → 초반 탐색전과 초식/묘리 공방 → 상성·체질·기세가 갈리는 절정의 한 합 → 결말과 여운 순서로 써라.",
    "- narrative: 연대기 목록에 한눈에 들어올 2~3문장(130~200자)의 정통 사서 요약.",
    "- highlight: 전투에서 가장 전율 돋는 결정적 찰나를 담은 1문장(50~70자).",
    "- aftermath: 전투가 끝난 직후 두 세력(또는 당사자들) 사이에 남은 감정의 여파와 향후 관계 변화 예고 2문장.",
    "- 출력 JSON 형식:",
    '  { "narrative": "연대기 요약", "highlight": "명장면 1줄", "battleScene": "본격 전투씬(문단 구분)", "aftermath": "전투 후 여파" }',
    "",
    "입력 데이터:",
    JSON.stringify(payload)
  ].join("\n");

  const result = await callGeminiJSON({
    prompt,
    modelTier: options.modelTier || "pro",
    temperature: 0.85,
    timeoutMs: 44000,
    loadingLabel: "고수들의 합(合)과 초식 공방을 전투씬으로 집필 중입니다"
  });

  if (!result.ok) return result;

  const data = result.data || {};
  if (typeof data.narrative === "string" && data.narrative.trim().length > 15) {
    matchResult.log.narrative = data.narrative.trim();
  }
  if (typeof data.highlight === "string" && data.highlight.trim().length > 5) {
    matchResult.log.outcome.highlight = data.highlight.trim();
  }
  if (typeof data.battleScene === "string" && data.battleScene.trim().length > 40) {
    matchResult.log.outcome.battleScene = data.battleScene.trim();
  }
  if (typeof data.aftermath === "string" && data.aftermath.trim().length > 10) {
    matchResult.log.outcome.aftermath = data.aftermath.trim();
  }

  return { ok: true, log: matchResult.log, model: result.model };
}

// =========================================================
// 8. 새 게임 시작 시 이차원 무림 전체 청사진 창조 (17계열 무공 대응)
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
    `- 무공 category는 반드시 다음 17개 중 하나를 선택한다: ${MARTIAL_ART_CATEGORIES.join(", ")}.`,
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
    timeoutMs: 48000,
    loadingLabel: "새로운 차원의 무림과 1세대 고수들을 창조 중입니다"
  });

  if (!result.ok) return result;
  return { ok: true, blueprint: result.data, model: result.model };
}

// =========================================================
// 9. 버튼 호출(On-Demand) 초상세 살아있는 사료 편찬 3종 (영구 캐싱)
// =========================================================
export async function generateSectDetailWithAI(state, sectId) {
  const s = state.sects?.[sectId];
  if (!s) return { ok: false, reason: "대상 문파를 찾을 수 없습니다." };

  const founder = s.lineage?.founderId ? summarizeChar(state, s.lineage.founderId) : null;
  const leader = s.leaderId ? summarizeChar(state, s.leaderId) : null;
  const hierarchy = getSectHierarchy(state, s.id);
  const hierarchySummary = hierarchy.groups.map((g) => ({
    generation: g.label,
    members: g.members.slice(0, 4).map((m) => `${fullName(m)}(${hierarchy.byCharId[m.id]?.titleLabel || m.role})`)
  }));
  const arts = (s.ownedArtIds || []).map((id) => summarizeArt(state, id)).filter(Boolean);
  const diplomacy = getSectDiplomaticContext(state, sectId);
  const sectLogs = (state.chronicle || [])
    .filter((l) => l.refs?.sectIds?.includes(sectId))
    .slice(-5)
    .map((l) => `[${state.world?.dimension?.calendarName || "신력"} ${l.year}년] ${l.narrative}`);

  const payload = {
    worldContext: summarizeWorld(state),
    sect: summarizeSect(state, sectId),
    founder,
    leader,
    hierarchySummary,
    arts,
    diplomacy,
    sectLogs
  };

  const prompt = [
    "아래 이차원 무림의 세력이 진짜로 살아 숨 쉬는 곳처럼 느껴지도록 초상세 문파 사료를 편찬하라.",
    "입력된 거점, 위상, 방침, 개파조사, 배분 위계(장문·일대/이대/삼대제자·대사형·객경), 분파 노선(schismDoctrine), 소장 비급, 신물, 그리고 diplomacy 배열의 타 문파 관계와 기록된 사건을 빠짐없이 반영할 것.",
    "특히 diplomaticChronicles는 diplomacy의 타 문파들과 왜 사이가 좋은지/나쁜지 구체적인 사건을 생생하게 써라.",
    "출력 JSON 형식:",
    JSON.stringify({
      motto: "문파의 핵심 기풍·가훈과 그 안에 담긴 철학 2문장",
      sanctuary: "본산(산문·저택·거점)의 지형, 계절감, 건축의 세월감, 수성 구조 묘사 3문장",
      dailyLife: "문파의 살아있는 일상 풍경(새벽 연무장, 대사형의 제자 지도, 밥 짓는 연기, 재정 사정이 드러나는 생활상) 3문장",
      emblem: "문파의 상징 문양, 깃발, 문도들의 복식과 병기 특징 2문장",
      rules: ["문규 1 (위반 시 징계 포함)", "문규 2 (위반 시 징계 포함)", "문규 3 (위반 시 징계 포함)"],
      hierarchyAndPolitics: "현재 생존한 장문인·일대/이대제자·대사형·객경 사이의 실제 위계 분위기, 은근한 권력 구도나 분파 정통성 의식 묘사 2~3문장",
      originStory: "개창(또는 분파) 당시의 절박했던 비화와 현재 위상까지 걸어온 굴곡 3문장",
      diplomaticChronicles: [
        {
          targetSectName: "상대 문파명",
          stance: "혈맹·세교 / 우호 / 경쟁 / 혈원·숙적 등",
          incident: "왜 사이가 좋거나 나쁜지, 결정적 계기가 된 과거 사건과 현재 시선 2~3문장"
        }
      ],
      reputationNote: "강호 객잔과 무림인들 사이에서 오가는 이 문파에 대한 솔직한 평판과 이면의 소문 2문장"
    }),
    "",
    "입력 데이터:",
    JSON.stringify(payload)
  ].join("\n");

  const result = await callGeminiJSON({
    prompt,
    modelTier: "pro",
    temperature: 0.85,
    timeoutMs: 42000,
    loadingLabel: `'${s.name}'의 살아있는 문파 사료와 외교 비사를 편찬 중입니다`
  });

  if (!result.ok) return result;

  const d = result.data || {};
  const rawDip = Array.isArray(d.diplomaticChronicles) ? d.diplomaticChronicles : [];

  s.detailedLore = {
    motto: String(d.motto || "").trim(),
    sanctuary: String(d.sanctuary || "").trim(),
    dailyLife: String(d.dailyLife || "").trim(),
    emblem: String(d.emblem || "").trim(),
    rules: Array.isArray(d.rules) ? d.rules.map((r) => String(r || "").trim()).filter(Boolean).slice(0, 4) : [],
    hierarchyAndPolitics: String(d.hierarchyAndPolitics || "").trim(),
    originStory: String(d.originStory || "").trim(),
    diplomaticChronicles: rawDip
      .filter((x) => x && x.targetSectName)
      .slice(0, 5)
      .map((x) => ({
        targetSectName: String(x.targetSectName).trim(),
        stance: String(x.stance || "").trim(),
        incident: String(x.incident || "").trim()
      })),
    reputationNote: String(d.reputationNote || "").trim(),
    generatedAtYear: state.meta.worldYear
  };

  return { ok: true, detailedLore: s.detailedLore, model: result.model };
}

export async function generateCharacterDetailWithAI(state, charId) {
  const c = state.characters?.[charId];
  if (!c) return { ok: false, reason: "대상 인물을 찾을 수 없습니다." };

  const sect = c.sectId ? summarizeSect(state, c.sectId) : null;
  const arts = Object.keys(c.learnedArts || {}).map((id) => summarizeArt(state, id)).filter(Boolean);
  const conn = getCharacterConnectionContext(state, charId);

  const payload = {
    worldContext: summarizeWorld(state),
    character: summarizeChar(state, charId),
    sect,
    arts,
    enlightenmentLogs: (c.enlightenmentLogs || []).slice(-4),
    surroundingPeople: conn.people,
    personalLogs: conn.personalLogs
  };

  const prompt = [
    "아래 이차원 무림 인물이 진짜 살아있는 인간처럼 느껴지도록 초상세 인물 열전을 편찬하라.",
    "나이, 노쇠 여부, 재능 등급, 특수 체질(각성/미각성 여부), 경지, 문파 내 배분(일대/이대/삼대제자·대사형·사형·사제), 충성도, 야망, 깨달음 기록을 모순 없이 녹여내라.",
    "특히 relationships에는 surroundingPeople에 있는 실제 주변 인물(직속 사부, 사백·사숙, 사형·사제, 확정 인연(결의·도려·질투·원수))을 중심으로 정확한 문파 호칭(sectCallTitle)을 지켜가며 누구를 좋아하고 누구를 싫어하는지 구체적 사연을 2~5명 작성하라.",
    "출력 JSON 형식:",
    JSON.stringify({
      appearance: "외모, 체격, 손의 굳은살이나 흉터, 특수 체질의 징후, 복식과 병기의 세밀한 묘사 2~3문장",
      habitsAndVoice: "말투의 결, 무의식적 버릇, 수련 외의 사소한 취향 2문장",
      quote: "이 인물의 성격이 한 번에 드러나는 대표적인 실제 대사 1줄 (따옴표 없이)",
      temperament: "겉으로 드러나는 태도와 속마음의 차이, 충성심과 야망이 만드는 내면 갈등 2~3문장",
      martialPhilosophy: "무공을 대하는 철학, 전투 시 선호하는 거리와 승부 습관 2~3문장",
      lifeStory: "어린 시절이나 입문 전의 배경, 인생을 바꾼 결정적 계기 2~3문장",
      anecdote: "강호나 문파 내에 회자되는 생생하고 구체적인 일화 2~3문장",
      relationships: [
        {
          targetName: "상대 인물 이름",
          relationType: "사부 / 사백 / 대사형 / 사제 / 도려 / 원수 등",
          feeling: "경애 / 애틋함 / 경계 / 질투 / 깊은 원한 등",
          reason: "왜 이 사람을 좋아하거나 싫어하게 되었는지 구체적 계기와 현재 태도 2문장"
        }
      ],
      flaw: "이 인물이 지닌 인간적 결함, 치명적 약점, 혹은 아무에게도 말하지 못한 욕망 2문장"
    }),
    "",
    "입력 데이터:",
    JSON.stringify(payload)
  ].join("\n");

  const result = await callGeminiJSON({
    prompt,
    modelTier: "pro",
    temperature: 0.85,
    timeoutMs: 42000,
    loadingLabel: `'${fullName(c)}'의 생애와 배분·호오 관계를 상세 편찬 중입니다`
  });

  if (!result.ok) return result;

  const d = result.data || {};
  const rawRels = Array.isArray(d.relationships) ? d.relationships : [];

  c.detailedLore = {
    appearance: String(d.appearance || "").trim(),
    habitsAndVoice: String(d.habitsAndVoice || "").trim(),
    quote: String(d.quote || "").trim(),
    temperament: String(d.temperament || "").trim(),
    martialPhilosophy: String(d.martialPhilosophy || "").trim(),
    lifeStory: String(d.lifeStory || "").trim(),
    anecdote: String(d.anecdote || "").trim(),
    relationships: rawRels
      .filter((r) => r && r.targetName)
      .slice(0, 5)
      .map((r) => ({
        targetName: String(r.targetName).trim(),
        relationType: String(r.relationType || "").trim(),
        feeling: String(r.feeling || "").trim(),
        reason: String(r.reason || "").trim()
      })),
    flaw: String(d.flaw || "").trim(),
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
  const learners = Object.values(state.characters || {})
    .filter((c) => Boolean(c.learnedArts?.[a.id]))
    .slice(0, 4)
    .map((c) => `${fullName(c)}(${REALM_NAMES[c.realm?.rankIndex ?? 0]}, 숙련 ${c.learnedArts[a.id].mastery}%${c.learnedArts[a.id].awakened ? "·각성" : ""})`);

  const payload = {
    worldContext: summarizeWorld(state),
    art: summarizeArt(state, artId),
    creator,
    sect,
    parentArt: parent,
    enlightenmentNotes: (a.enlightenmentNotes || []).slice(-5),
    notableLearners: learners
  };

  const prompt = [
    "아래 무공 비급이 실제로 존재하는 전설적 무학서처럼 느껴지도록 초상세 무학 해설서를 편찬하라.",
    "입력된 계열(17계열), 묘리(style), 속성(element), 초식명(moves), 완본/잔결/초고/실전 여부(integrity), 상성, 원류 무공 및 분파 노선(schismDoctrine), 역대 깨달음 메모를 모두 녹여내라.",
    "출력 JSON 형식:",
    JSON.stringify({
      originAndMyth: "창안자가 어떤 영감과 사투에서 이 무공을 만들었는지(분파 분화나 잔결/초고 비화 포함) 2~3문장",
      qiPrinciple: "단전에서 시작해 경맥을 도는 구체적인 운기조식 흐름, 호흡법, 발경 원리 3문장",
      visualAura: "이 무공을 펼쳤을 때 나타나는 검기·장풍·기운의 빛깔, 공기 파열음, 주변 환경의 반응 묘사 2~3문장",
      moveDetails: [
        {
          name: "초식명",
          stance: "기수식(시작 자세와 중심 이동) 1문장",
          motion: "병기·손발의 궤적과 변화 과정 2문장",
          effect: "실전 타격감, 파괴력, 적의 방어를 무너뜨리는 원리 1~2문장"
        }
      ],
      trainingProcess: "입문부터 숙련 100 대성까지의 수련 난관, 몸에 나타나는 징후, 주화입마 부작용 2~3문장",
      weaknessAndCounter: "weakTags와 묘리 상성에 취약한 구조적 이유와 절정 고수들이 파훼할 때 노리는 빈틈 2~3문장",
      legacyNote: "강호 무림사에서의 위상과 후대 무인들의 평가 2문장"
    }),
    "",
    "입력 데이터:",
    JSON.stringify(payload)
  ].join("\n");

  const result = await callGeminiJSON({
    prompt,
    modelTier: "pro",
    temperature: 0.85,
    timeoutMs: 42000,
    loadingLabel: `'${a.name}'의 초식 궤적과 운기 비결을 상세 편찬 중입니다`
  });

  if (!result.ok) return result;

  const d = result.data || {};
  const rawMoves = Array.isArray(d.moveDetails) ? d.moveDetails : [];
  a.detailedLore = {
    originAndMyth: String(d.originAndMyth || "").trim(),
    qiPrinciple: String(d.qiPrinciple || "").trim(),
    visualAura: String(d.visualAura || "").trim(),
    moveDetails: rawMoves
      .filter((m) => m && m.name)
      .slice(0, 4)
      .map((m) => ({
        name: String(m.name).trim(),
        stance: String(m.stance || "").trim(),
        motion: String(m.motion || "").trim(),
        effect: String(m.effect || "").trim()
      })),
    trainingProcess: String(d.trainingProcess || "").trim(),
    weaknessAndCounter: String(d.weaknessAndCounter || "").trim(),
    legacyNote: String(d.legacyNote || "").trim(),
    generatedAtYear: state.meta.worldYear
  };

  return { ok: true, detailedLore: a.detailedLore, model: result.model };
}
