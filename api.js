// api.js
import {
  REALM_NAMES,
  MARTIAL_ART_CATEGORIES,
  STYLE_LABELS,
  ELEMENT_LABELS,
  SECT_POSITIONS,
  FORBIDDEN_ART_TYPES,
  getRealmQualitativeStage,
  getYearRealmCapInfo,
  isCenturyGeniusChar,
  getTalentInfo,
  getConstitutionInfo,
  getPersonalRealmCeiling
} from "./realmRules.js";
import { sanitizeArtName, BANNED_ART_WORDS } from "./naming.js";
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
  "반드시 입력된 JSON의 차원명, 연호, 연도, 경지 상한, 경지 질적 단계(진기·검기·호신강기·검강·반로환동·이기어검), 인물, 재능 등급, 특수 체질, 심마(心魔), 금기 마공, 문파 배분(일대/이대/삼대제자·사형/사제·사백/사숙), 4대 핵심 보직, 봉문(封門), 사형제 합격진, 개인 신병, 조정(관부)·살수문, 실제 인물 관계(결의·도려·질투·은인·원수), 분파 노선, 무공 묘리/속성, 승패 결과를 100% 사실로 고정하고 서술한다.",
  "추상적이고 뻔한 미사여구 대신 눈앞에 그려지는 구체적 디테일(지형, 건축의 낡음, 흉터, 옷자락의 먼지, 칼날의 파열음, 경맥의 흐름, 감정의 골이 생긴 구체적 사건)로 살아 숨 쉬는 세계를 묘사하라.",
  "기존 한국·중국 전통 무협의 고유명사와 클리셰(구파일방, 오대세가, 세외오궁, 소림, 무당, 화산, 아미, 개방, 남궁, 당가, 모용, 제갈, 팽가, 황보, 천마신교, 혈교, 무림맹, 사파련, 하남·섬서·산동·사천·서역 등 현실 지명)를 절대 사용하지 마라.",
  "무공명 작명 시 '개량', '신(新)', '입문', '기초', '독존', '2식/3식' 같은 시스템·기계적 표현을 절대 쓰지 말고 운치 있고 격조 높은 정통 무협 절학명으로 지어라.",
  "절맥 타통 각성, 화경 반로환동, 임종 전공 좌화, 심마 극복 돈오, 비무·사문 문답·타 문파 논무 깨달음, 불세출의 천재 출현, 700년 만의 자연경 대종사 탄생, 멸문 혈전은 그 무게가 전해지도록 묵직하게 기록하라.",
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
  "sect_seclusion_start",
  "sect_seclusion_end",
  "deathbed_qi_transmission",
  "disciple_crippled",
  "forbidden_art_exposed",
  "inner_demon_rampage",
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
  "vassal_accepted",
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
  "world_ranking_published",
  "auction_opened",
  "assassin_raid_alert",
  "assassin_repelled",
  "assassin_succeeded",
  "contract_assassination_success",
  "court_intervention",
  "envoy_raid",
  "envoy_challenge",
  "raid_appeased",
  "constitution_seeker_accepted"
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

function getCharPositionTitle(sect, charId) {
  if (!sect?.positions || !charId) return null;
  for (const [k, cid] of Object.entries(sect.positions)) {
    if (cid === charId && SECT_POSITIONS[k]) return SECT_POSITIONS[k].title;
  }
  return null;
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
  const rankIdx = c.realm?.rankIndex ?? 0;
  const stage = getRealmQualitativeStage(rankIdx);
  const posTitle = getCharPositionTitle(sect, c.id);
  const personalGears = (c.gearIds || []).map((gid) => state.gears?.[gid]?.name).filter(Boolean);
  const demon = Number(c.innerDemon) || 0;

  return {
    id: c.id,
    name: fullName(c),
    title: c.title,
    age: getAge(state, c),
    status: c.crippled ? "단전 파괴(폐인)" : c.status,
    sectName: sect ? sect.name : "무소속",
    role: c.role,
    positionTitle: posTitle,
    hierarchyRank: hInfo ? hInfo.titleLabel : c.role,
    joinOrder: c.joinOrder ?? null,
    origin: c.origin,
    loyalty: c.loyalty ?? 75,
    ambition: c.ambition ?? 50,
    innerDemonState:
      demon >= 70 ? "심마 극심(주화입마 위기)" :
      demon >= 40 ? "심마 깊음(절정 이상 돌파 저해)" :
      demon >= 15 ? "심마 잉태 중" : "심경 평온",
    talentGrade: talent.name,
    personalRealmCeiling: REALM_NAMES[getPersonalRealmCeiling(c)] || "일류",
    constitution: con ? `${con.displayName} (${con.activeDesc})` : null,
    personalGears,
    directMasterName: master ? fullName(master) : null,
    realm: REALM_NAMES[rankIdx] || "삼류",
    realmStage: `${stage.label} (${stage.combatDesc})`,
    isCenturyGenius: isCenturyGeniusChar(c),
    winStreak: c.winStreak || 0,
    feats: c.feats || { duelsWon: 0, commissionsDone: 0, nemesisKilled: 0 },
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
  const gears = (s.ownedGearIds || []).map((id) => state.gears?.[id]?.name).filter(Boolean);

  const positions = {};
  for (const [k, cid] of Object.entries(s.positions || {})) {
    if (cid && state.characters?.[cid] && SECT_POSITIONS[k]) {
      positions[SECT_POSITIONS[k].title] = fullName(state.characters[cid]);
    }
  }

  const cf = Number(s.courtFavor) || 0;
  const courtRelation =
    cf >= 30 ? "조정·관부와 친밀(비호)" :
    cf <= -30 ? "조정·관부와 갈등(견제)" : "관무불가침 중립";

  return {
    id: s.id,
    name: s.name,
    orgType: dim?.orgLabels?.[s.orgType] || s.orgType,
    alignment: dim?.alignmentLabels?.[s.alignment] || s.alignment,
    region: regionName,
    tierName: TIER_NAMES[s.tier] || "초막",
    policy: POLICY_LABELS[s.policy] || "중용 유지",
    seclusionLock: s.seclusionLock ? `봉문(封門) 중 (~${s.seclusionLock.endsYear}년)` : null,
    publicEnemy: s.publicEnemy ? "무림공적 낙인(금기 마공 발각)" : null,
    courtRelation,
    positions,
    isSupremeSect: isSupreme,
    foundedYear: s.foundedYear,
    generationCount: s.lineage?.generationCount ?? 1,
    parentSectName: parentSect ? parentSect.name : null,
    schismDoctrine: s.schismDoctrine?.summary || null,
    suzerainName: suzerain ? suzerain.name : null,
    vassalNames: vassals,
    relicNames: relics,
    personalGearTreasury: gears
  };
}

function summarizeArt(state, artId) {
  const a = state.martialArts?.[artId];
  if (!a) return null;
  const fSpec = a.isForbidden && a.forbiddenType ? FORBIDDEN_ART_TYPES[a.forbiddenType] : null;
  return {
    id: a.id,
    name: a.name,
    category: a.category,
    style: STYLE_LABELS[a.styleTag] || a.styleTag || "강",
    element: ELEMENT_LABELS[a.element] || a.element || "무속성",
    realm: REALM_NAMES[a.rankIndex ?? 0] || "삼류",
    integrity: INTEGRITY_LABELS[a.integrity] || "완본",
    isForbidden: Boolean(a.isForbidden),
    forbiddenKind: fSpec ? `${fSpec.name} (${fSpec.desc})` : null,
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

  return allSects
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
      const priority = Math.abs(score) + (isSuzerain || isVassal ? 80 : 0) + (isAllied ? 70 : 0) + (isParentOrBranch ? 95 : 0) + (sameRegion ? 35 : 0) + sharedLogs.length * 40;
      return { sect: o, score, sameRegion, isSuzerain, isVassal, isAllied, isParentOrBranch, sharedLogs, priority };
    })
    .filter((x) => x.priority >= 20 || x.sect.status === "active")
    .sort((a, b) => b.priority - a.priority)
    .slice(0, 5)
    .map((x) => ({
      targetSectName: x.sect.name,
      targetStatus: x.sect.status === "extinct" ? "멸문" : "활성",
      targetAlignment: state.world?.dimension?.alignmentLabels?.[x.sect.alignment] || x.sect.alignment,
      relationScore: x.score,
      stance: x.isSuzerain ? "종주 세력(의탁 중)" : x.isVassal ? "산하 속국 세력" : x.isAllied ? "혈맹·세교" : x.isParentOrBranch ? "모문파/분파 정통성 갈등" : relationLabel(x.score),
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
    if (!other || other.id === c.id || map.has(other.id)) return;
    const oSect = other.sectId ? state.sects?.[other.sectId] : null;
    const relTitle = sect && other.sectId === sect.id ? getRelativeTitle(state, c.id, other.id) : null;
    map.set(other.id, {
      name: fullName(other),
      age: getAge(state, other),
      sectName: oSect ? oSect.name : "무소속",
      role: other.role,
      sectCallTitle: relTitle,
      realm: REALM_NAMES[other.realm?.rankIndex ?? 0] || "삼류",
      status: other.status === "dead" ? "고인" : "생존",
      actualBond: bondInfo,
      tags: [tag]
    });
  };

  for (const [oid, b] of Object.entries(c.bonds || {})) {
    const other = state.characters?.[oid];
    if (other) addPerson(other, `확정 인연(${BOND_TYPE_LABELS[b.type]?.label || b.type})`, `${b.type}: ${b.reason || ""}`);
  }
  if (c.masterId && state.characters?.[c.masterId]) addPerson(state.characters[c.masterId], "직속 사부");
  for (const other of Object.values(state.characters || {})) {
    if (other.masterId === c.id) addPerson(other, "직속 제자");
  }
  if (sect?.leaderId && sect.leaderId !== c.id) addPerson(state.characters?.[sect.leaderId], "현임 문파 수장");

  const personalLogs = (state.chronicle || []).filter((l) => l.refs?.charIds?.includes(charId)).slice(-5);
  return {
    people: Array.from(map.values()).slice(0, 8),
    personalLogs: personalLogs.map((l) => `[${cal} ${l.year}년] ${l.narrative}`)
  };
}

// =========================================================
// 4. 깨달음 · 영감 전용 AI 편찬 (돌파·대성·비무·사문문답·타문파논무)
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

  let guide = "";
  let loadingLabel = "깨달음의 순간을 편찬 중입니다";

  if (kind === "mastery_completed") {
    guide = "무인이 특정 무공의 숙련을 100% 대성에 이르러 초식을 각성한 찰나의 깨달음을 서술하라. 초식의 궤적·호흡·기운이 어떻게 하나로 통일되었는지 구체적으로 묘사할 것.";
    loadingLabel = `'${art?.name || "무공"}' 대성 각성의 깨달음을 기록 중입니다`;
  } else if (kind === "combat_enlightenment") {
    guide = "비무·실전 도중 상대의 초식을 받아내거나 접전을 치르며 무공의 빈틈과 이치를 깨달은 순간을 서술하라. 억지 감동 대신 검끝·보법·호흡이 맞물리는 현장감을 담을 것.";
    loadingLabel = `'${fullName(char)}'의 비무 중 깨달음을 기록 중입니다`;
  } else if (kind === "sect_dialogue_enlightenment") {
    guide = "문파 내 직속 사부·사숙·사백·사형제와의 문답과 가르침 속에서 막혔던 무학의 매듭이 풀린 순간을 서술하라. 호칭과 사제·동문 사이의 정서를 자연스럽게 담을 것.";
    loadingLabel = `'${fullName(char)}'의 사문 문답 깨달음을 기록 중입니다`;
  } else if (kind === "cross_sect_dialogue_enlightenment") {
    guide = "타 문파 고수·지기와의 논무(論武)와 대화 속에서 다른 계열·묘리의 시선으로 자신의 초식을 되비추며 깨달음을 얻은 순간을 서술하라.";
    loadingLabel = `'${fullName(char)}'의 타 문파 논무 깨달음을 기록 중입니다`;
  } else {
    guide = "무인이 오랜 수련과 병목, 기연·영약·폐관 또는 파경 끝에 새로운 경지(realmStage)의 벽을 부순 깨달음을 서술하라. 화경(rejuvenated)이라면 환골탈태와 반로환동으로 노쇠가 씻겨 나가는 순간을 묘사할 것.";
    loadingLabel = `'${fullName(char)}'의 경지 돌파 깨달음을 편찬 중입니다`;
  }

  const prompt = [
    guide,
    "작성 규칙:",
    "- trigger: 깨달음을 촉발한 구체적 계기 1문장(35~65자).",
    "- insight: 그 순간 무인이 깨달은 무학의 진의와 이치 2문장(90~150자).",
    "- aftermath: 직후 몸·눈빛·검기·기운에 나타난 생생한 변화 1~2문장(60~110자).",
    "- narrative: 연대기에 기록될 2문장(110~170자, 연호·연도·인물명 포함).",
    "- 출력 JSON 형식:",
    '  { "trigger": "계기", "insight": "깨달음의 본질", "aftermath": "직후 변화", "narrative": "연대기 기록" }',
    "",
    "입력 데이터:",
    JSON.stringify(payload)
  ].join("\n");

  const result = await callGeminiJSON({
    prompt,
    modelTier: options.modelTier || (kind === "realm_breakthrough" || kind === "mastery_completed" ? "pro" : "flash"),
    temperature: 0.86,
    loadingLabel
  });

  if (!result.ok) return result;
  const d = result.data || {};

  if (typeof d.trigger === "string" && d.trigger.trim().length > 4) enlightenmentEntry.trigger = d.trigger.trim();
  if (typeof d.insight === "string" && d.insight.trim().length > 10) enlightenmentEntry.insight = d.insight.trim();
  if (typeof d.aftermath === "string" && d.aftermath.trim().length > 8) enlightenmentEntry.aftermath = d.aftermath.trim();
  if (log && typeof d.narrative === "string" && d.narrative.trim().length > 12) log.narrative = d.narrative.trim();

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

      if (sect && !sect.isPlayer && surnameOk && refined.length >= 2 && refined.length <= 12 && !existingNames.has(refined)) {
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
  if (!newArt || !state.martialArts?.[newArt.id]) return { ok: false, reason: "대상 비급 데이터를 찾을 수 없습니다." };
  const parentArt = newArt.evolution?.parentArtId ? summarizeArt(state, newArt.evolution.parentArtId) : null;
  const creator = summarizeChar(state, newArt.creatorId);
  const sect = summarizeSect(state, newArt.originSectId);

  const payload = { worldContext: summarizeWorld(state), sect, creator, parentArt, evolvedArt: summarizeArt(state, newArt.id) };
  const prompt = [
    "고수가 기존 무공을 개량·승화시켜 창안한 신규 무공 비급의 이름, 초식, 해설, 깨달음을 작성하라.",
    "작성 규칙: name은 3~7자 정통 무협명('개량·신·입문·기초·독존·숫자식' 금지). summary 2~3문장, moves 3~4개, inspiration 2문장, narrative 2문장.",
    '출력 JSON: { "name": "", "summary": "", "moves": [], "inspiration": "", "narrative": "" }',
    JSON.stringify(payload)
  ].join("\n");

  const result = await callGeminiJSON({ prompt, modelTier: options.modelTier || "pro", temperature: 0.86, loadingLabel: "승화된 절학의 명칭·초식과 창안 깨달음을 편찬 중입니다" });
  if (!result.ok) return result;
  return applyArtEnrichment(state, newArt.id, log, result.data, result.model, { keepCustomName: Boolean(options.keepCustomName), kind: "art_evolved" });
}

export async function enrichCreatedArtWithAI(state, newArt, log = null, options = {}) {
  if (!newArt || !state.martialArts?.[newArt.id]) return { ok: false, reason: "대상 비급 데이터를 찾을 수 없습니다." };
  const creator = summarizeChar(state, newArt.creatorId);
  const sect = summarizeSect(state, newArt.originSectId);

  const payload = { worldContext: summarizeWorld(state), sect, creator, createdArt: summarizeArt(state, newArt.id) };
  const prompt = [
    "고수가 백지에서 독자적인 1세대 원전 무공을 창안했다. 격조 높은 정통 무협 비급명과 초식, 영감을 작성하라.",
    "작성 규칙: name은 3~7자 정통 무협명('개량·입문·기초·독존·숫자식' 금지). summary 2~3문장, moves 3~4개, inspiration 2문장, narrative 2문장.",
    '출력 JSON: { "name": "", "summary": "", "moves": [], "inspiration": "", "narrative": "" }',
    JSON.stringify(payload)
  ].join("\n");

  const result = await callGeminiJSON({ prompt, modelTier: options.modelTier || "pro", temperature: 0.9, loadingLabel: "신규 창안 무공의 비급서와 영감 비화를 집필 중입니다" });
  if (!result.ok) return result;
  return applyArtEnrichment(state, newArt.id, log, result.data, result.model, { keepCustomName: Boolean(options.keepCustomName), kind: "art_created" });
}

function applyArtEnrichment(state, artId, log, data, model, opts = {}) {
  const { name, summary, moves, inspiration, narrative } = data || {};
  const artRef = state.martialArts[artId];
  const creator = artRef.creatorId ? state.characters?.[artRef.creatorId] : null;
  const prevName = artRef.name;

  if (!opts.keepCustomName && typeof name === "string" && name.trim().length >= 2 && name.trim().length <= 16) {
    const cleaned = sanitizeArtName(name.trim(), prevName);
    const hasBanned = BANNED_ART_WORDS.some((w) => cleaned.includes(w));
    if (!hasBanned && cleaned.length >= 2) {
      artRef.name = artRef.integrity === "draft" ? `${cleaned}(초고)` : cleaned;
    }
  }
  if (typeof summary === "string" && summary.trim().length >= 10) artRef.lore.summary = summary.trim();
  if (Array.isArray(moves) && moves.length >= 2) {
    artRef.lore.moves = moves.map((m) => String(m || "").trim()).filter((m) => m.length >= 2 && m.length <= 16).slice(0, 4);
  }
  if (typeof inspiration === "string" && inspiration.trim().length >= 10) {
    const cleanInsp = inspiration.trim();
    artRef.enlightenmentNotes = artRef.enlightenmentNotes || [];
    if (artRef.enlightenmentNotes.length > 0 && artRef.enlightenmentNotes[artRef.enlightenmentNotes.length - 1].kind === opts.kind) {
      artRef.enlightenmentNotes[artRef.enlightenmentNotes.length - 1].text = cleanInsp;
    } else {
      artRef.enlightenmentNotes.push({ year: state.meta.worldYear, charId: artRef.creatorId, charName: creator ? fullName(creator) : "미상", kind: opts.kind || "art_created", text: cleanInsp });
    }
    if (creator) {
      creator.enlightenmentLogs = creator.enlightenmentLogs || [];
      creator.enlightenmentLogs.push({
        id: `enl_${state.meta.worldYear}_${Math.floor(Math.random() * 9999)}`,
        year: state.meta.worldYear,
        season: state.meta.season,
        kind: opts.kind || "art_created",
        artId: artRef.id,
        title: `'${artRef.name}' ${opts.kind === "art_evolved" ? "개량·승화" : "창안"} 영감`,
        trigger: "장경각 무학 연구와 실전 사유",
        insight: cleanInsp,
        aftermath: `${artRef.category}(${STYLE_LABELS[artRef.styleTag] || artRef.styleTag}) 계열의 새로운 장을 열었다.`
      });
    }
  }

  if (log) {
    if (typeof narrative === "string" && narrative.trim().length >= 10) log.narrative = narrative.trim();
    else if (prevName && prevName !== artRef.name && typeof log.narrative === "string") log.narrative = log.narrative.replaceAll(prevName, artRef.name);
  }

  return { ok: true, art: artRef, log, model };
}

// =========================================================
// 7. 본격 무협 소설급 전투씬 서술
// =========================================================
export async function enrichSectMatchWithAI(state, matchResult, options = {}) {
  if (!matchResult?.ok || !matchResult.log) return { ok: false, reason: "유효한 전투 결과가 아닙니다." };

  const battleKind = options.battleKind || (matchResult.log.type === "sect_war" ? "war" : matchResult.log.type === "friendly_exchange" ? "friendly" : "match");
  const sectIds = matchResult.log.refs?.sectIds || [];
  const sectA = sectIds[0] ? state.sects?.[sectIds[0]] : null;
  const sectB = sectIds[1] ? state.sects?.[sectIds[1]] : null;
  const pairRelationScore = sectA && sectB ? Number(sectA.relations?.[sectB.id] || 0) : 0;

  const payload = {
    worldContext: summarizeWorld(state, new Set([matchResult.log.id])),
    battleKind,
    pairRelation: sectA && sectB ? `${sectA.name} ↔ ${sectB.name} (${relationLabel(pairRelationScore)})` : null,
    schismMeta: matchResult.schismMeta || matchResult.log.outcome?.schismMeta || null,
    formations: { teamA: matchResult.formationA || matchResult.log.outcome?.formationA || null, teamB: matchResult.formationB || matchResult.log.outcome?.formationB || null },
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
        const rankIdx = ch?.realm?.rankIndex ?? 0;
        return {
          name: ch ? fullName(ch) : cid,
          title: ch?.title || null,
          hierarchyRank: hInfo?.titleLabel || ch?.role || null,
          realm: REALM_NAMES[rankIdx] || "삼류",
          realmStage: getRealmQualitativeStage(rankIdx).label,
          constitution: con ? con.displayName : null,
          primaryArt: s.primaryArtName,
          isForbiddenArt: Boolean(s.isForbiddenUsed),
          personalGears: s.gearNames || [],
          formationApplied: s.formation?.name || null,
          hasInnerOuterHarmony: Boolean(s?.harmony?.hasHarmony),
          bondEffect: s?.bondMod?.label || null,
          matchupCountered: s?.matchup?.countered || [],
          matchupWeakened: s?.matchup?.weakened || []
        };
      });
      return { matchNo: m.matchNo, fighterA: m.fighterA, fighterB: m.fighterB, winner: m.winnerName, loser: m.loserName, lethalKill: Boolean(m.lethalKill), lifeDeathBreak: Boolean(m.lifeDeathBreak), demonCleansed: Boolean(m.demonCleansed), roundsPlayed: m.roundsPlayed, fighters };
    })
  };

  const prompt = [
    "아래 전투 데이터를 바탕으로 정통 무협 소설의 한 장면 같은 박진감 넘치는 전투 서사를 작성하라.",
    "battleScene은 4~5개 문단(줄바꿈 두 번 \\n\\n 구분), narrative 2~3문장, highlight 1문장, aftermath 2문장.",
    '출력 JSON: { "narrative": "", "highlight": "", "battleScene": "", "aftermath": "" }',
    JSON.stringify(payload)
  ].join("\n");

  const result = await callGeminiJSON({ prompt, modelTier: options.modelTier || "pro", temperature: 0.85, timeoutMs: 44000, loadingLabel: "고수들의 합(合)과 초식 공방을 전투씬으로 집필 중입니다" });
  if (!result.ok) return result;

  const data = result.data || {};
  if (typeof data.narrative === "string" && data.narrative.trim().length > 15) matchResult.log.narrative = data.narrative.trim();
  if (typeof data.highlight === "string" && data.highlight.trim().length > 5) matchResult.log.outcome.highlight = data.highlight.trim();
  if (typeof data.battleScene === "string" && data.battleScene.trim().length > 40) matchResult.log.outcome.battleScene = data.battleScene.trim();
  if (typeof data.aftermath === "string" && data.aftermath.trim().length > 10) matchResult.log.outcome.aftermath = data.aftermath.trim();

  return { ok: true, log: matchResult.log, model: result.model };
}

// =========================================================
// 8. 새 게임 시작 시 이차원 무림 전체 청사진 창조
// =========================================================
export async function generateAlternateWorldWithAI(options = {}) {
  const themeHint = String(options.themeHint || "").trim();
  const seedNonce = Math.floor(Math.random() * 1000000);

  const prompt = [
    "완전히 새로운 다른 차원의 무림 세계관과 초기 플레이어 문파, 1세대 재야 무인 15명을 JSON으로 창조하라.",
    themeHint ? `차원 컨셉 키워드: "${themeHint}"` : `차원 분위기: 완전 랜덤 (시드 ${seedNonce})`,
    "절대 금지어: 구파일방, 오대세가, 세외오궁, 소림, 무당, 화산, 아미, 개방, 남궁, 당가, 모용, 제갈, 팽가, 황보, 천마신교, 혈교, 무림맹, 하남, 섬서, 산동, 사천, 서역, 개량, 입문심법, 기초심법, 독존.",
    `무공 category는 반드시 다음 17개 중 하나: ${MARTIAL_ART_CATEGORIES.join(", ")}.`,
    JSON.stringify({
      dimension: { name: "이차원 무림명", concept: "핵심 분위기", calendarName: "연호", alignmentLabels: { 정파: "", 중립: "", 사파: "", 마교: "" }, orgLabels: { 문파: "", 세가: "", 방파: "", 교단: "" } },
      regions: ["지명14개"],
      orderTemplates: { clanTier1: "", clanTier2: "", clanElevationSuffix: "벌족", sectTier1: "", sectTier2: "" },
      crisisTemplates: { demonicRiseTitle: "", demonicCultName: "", demonicBossFamily: "", demonicBossGiven: "", demonicBossTitle: "", demonicArtName: "", allianceName: "", factionWarTitle: "", orthodoxLeagueName: "", unorthodoxLeagueName: "" },
      namingPool: { clanSurnames: [], commonSurnames: [], givenSyllables: [], sectPrefixes: [], sectCores: [] },
      playerSect: { name: "", orgType: "문파", alignment: "정파", founder: { familyName: "", givenName: "", traits: [] }, starterArt: { name: "", category: "검법", summary: "", moves: [] }, disciples: [] },
      wanderers: [],
      openingNarrative: ""
    })
  ].join("\n");

  const result = await callGeminiJSON({ prompt, modelTier: options.modelTier || "pro", temperature: 0.95, timeoutMs: 48000, loadingLabel: "새로운 차원의 무림과 1세대 고수들을 창조 중입니다" });
  if (!result.ok) return result;
  return { ok: true, blueprint: result.data, model: result.model };
}

// =========================================================
// 9. 버튼 호출(On-Demand) 초상세 살아있는 사료 편찬 3종
// =========================================================
export async function generateSectDetailWithAI(state, sectId) {
  const s = state.sects?.[sectId];
  if (!s) return { ok: false, reason: "대상 문파를 찾을 수 없습니다." };

  const payload = {
    worldContext: summarizeWorld(state),
    sect: summarizeSect(state, sectId),
    arts: (s.ownedArtIds || []).map((id) => summarizeArt(state, id)).filter(Boolean),
    diplomacy: getSectDiplomaticContext(state, sectId)
  };

  const prompt = [
    "이차원 무림 세력의 초상세 문파 사료와 외교 비사를 JSON으로 편찬하라.",
    JSON.stringify({ motto: "", sanctuary: "", dailyLife: "", emblem: "", rules: [], hierarchyAndPolitics: "", originStory: "", diplomaticChronicles: [{ targetSectName: "", stance: "", incident: "" }], reputationNote: "" }),
    JSON.stringify(payload)
  ].join("\n");

  const result = await callGeminiJSON({ prompt, modelTier: "pro", temperature: 0.85, timeoutMs: 42000, loadingLabel: `'${s.name}'의 살아있는 문파 사료와 외교 비사를 편찬 중입니다` });
  if (!result.ok) return result;

  const d = result.data || {};
  s.detailedLore = {
    motto: String(d.motto || "").trim(),
    sanctuary: String(d.sanctuary || "").trim(),
    dailyLife: String(d.dailyLife || "").trim(),
    emblem: String(d.emblem || "").trim(),
    rules: Array.isArray(d.rules) ? d.rules.map((r) => String(r || "").trim()).filter(Boolean).slice(0, 4) : [],
    hierarchyAndPolitics: String(d.hierarchyAndPolitics || "").trim(),
    originStory: String(d.originStory || "").trim(),
    diplomaticChronicles: Array.isArray(d.diplomaticChronicles) ? d.diplomaticChronicles.slice(0, 5) : [],
    reputationNote: String(d.reputationNote || "").trim(),
    generatedAtYear: state.meta.worldYear
  };
  return { ok: true, detailedLore: s.detailedLore, model: result.model };
}

export async function generateCharacterDetailWithAI(state, charId) {
  const c = state.characters?.[charId];
  if (!c) return { ok: false, reason: "대상 인물을 찾을 수 없습니다." };

  const conn = getCharacterConnectionContext(state, charId);
  const payload = {
    worldContext: summarizeWorld(state),
    character: summarizeChar(state, charId),
    sect: c.sectId ? summarizeSect(state, c.sectId) : null,
    arts: Object.keys(c.learnedArts || {}).map((id) => summarizeArt(state, id)).filter(Boolean),
    enlightenmentLogs: (c.enlightenmentLogs || []).slice(-4),
    surroundingPeople: conn.people,
    personalLogs: conn.personalLogs
  };

  const prompt = [
    "이차원 무림 인물의 초상세 열전과 호오 관계를 JSON으로 편찬하라.",
    JSON.stringify({ appearance: "", habitsAndVoice: "", quote: "", temperament: "", martialPhilosophy: "", lifeStory: "", anecdote: "", relationships: [{ targetName: "", relationType: "", feeling: "", reason: "" }], flaw: "" }),
    JSON.stringify(payload)
  ].join("\n");

  const result = await callGeminiJSON({ prompt, modelTier: "pro", temperature: 0.85, timeoutMs: 42000, loadingLabel: `'${fullName(c)}'의 생애와 배분·호오 관계를 상세 편찬 중입니다` });
  if (!result.ok) return result;

  const d = result.data || {};
  c.detailedLore = {
    appearance: String(d.appearance || "").trim(),
    habitsAndVoice: String(d.habitsAndVoice || "").trim(),
    quote: String(d.quote || "").trim(),
    temperament: String(d.temperament || "").trim(),
    martialPhilosophy: String(d.martialPhilosophy || "").trim(),
    lifeStory: String(d.lifeStory || "").trim(),
    anecdote: String(d.anecdote || "").trim(),
    relationships: Array.isArray(d.relationships) ? d.relationships.slice(0, 5) : [],
    flaw: String(d.flaw || "").trim(),
    generatedAtYear: state.meta.worldYear
  };
  return { ok: true, detailedLore: c.detailedLore, model: result.model };
}

export async function generateArtDetailWithAI(state, artId) {
  const a = state.martialArts?.[artId];
  if (!a) return { ok: false, reason: "대상 무공을 찾을 수 없습니다." };

  const payload = {
    worldContext: summarizeWorld(state),
    art: summarizeArt(state, artId),
    creator: a.creatorId ? summarizeChar(state, a.creatorId) : null,
    sect: a.originSectId ? summarizeSect(state, a.originSectId) : null,
    enlightenmentNotes: (a.enlightenmentNotes || []).slice(-5)
  };

  const prompt = [
    "무공 비급의 초상세 무학 해설서를 JSON으로 편찬하라.",
    JSON.stringify({ originAndMyth: "", qiPrinciple: "", visualAura: "", moveDetails: [{ name: "", stance: "", motion: "", effect: "" }], trainingProcess: "", weaknessAndCounter: "", legacyNote: "" }),
    JSON.stringify(payload)
  ].join("\n");

  const result = await callGeminiJSON({ prompt, modelTier: "pro", temperature: 0.85, timeoutMs: 42000, loadingLabel: `'${a.name}'의 초식 궤적과 운기 비결을 상세 편찬 중입니다` });
  if (!result.ok) return result;

  const d = result.data || {};
  a.detailedLore = {
    originAndMyth: String(d.originAndMyth || "").trim(),
    qiPrinciple: String(d.qiPrinciple || "").trim(),
    visualAura: String(d.visualAura || "").trim(),
    moveDetails: Array.isArray(d.moveDetails) ? d.moveDetails.slice(0, 4) : [],
    trainingProcess: String(d.trainingProcess || "").trim(),
    weaknessAndCounter: String(d.weaknessAndCounter || "").trim(),
    legacyNote: String(d.legacyNote || "").trim(),
    generatedAtYear: state.meta.worldYear
  };
  return { ok: true, detailedLore: a.detailedLore, model: result.model };
}
