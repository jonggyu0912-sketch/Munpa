// state.js
import { createInitialState } from "./seed.js";
import {
  REALM_NAMES,
  TALENT_GRADES,
  CONSTITUTIONS,
  STYLE_TAGS,
  ELEMENT_TAGS,
  FORBIDDEN_ART_TYPES,
  normalizeArtCategory,
  getCategoryPreset,
  isCenturyGeniusChar,
  getTalentInfo,
  getConstitutionInfo,
  calculateSectHistoryBreakdown
} from "./realmRules.js";
import {
  generateMartialArtName,
  generateEvolvedArtName,
  generateArtMoves
} from "./naming.js";

export const CURRENT_SCHEMA_VERSION = 5;

const STORAGE_KEY = "wuxia_sect_state_v2";
const BACKUP_STORAGE_KEY = "wuxia_sect_state_v2_backup";

const COMPOUND_SURNAMES = ["남궁", "제갈", "황보", "모용", "사마", "선우", "독고", "서문", "동방", "하후"];
const VALID_POLICIES = new Set(["balanced", "strict", "mercantile", "chivalrous", "secluded"]);
const VALID_INTEGRITY = new Set(["intact", "fragmented", "lost", "draft"]);
const VALID_BOND_TYPES = new Set(["sworn", "lover", "rival", "respect", "nemesis"]);
const VALID_GEAR_TYPES = new Set(["weapon", "armor", "accessory"]);
const VALID_POSITION_KEYS = ["enforcer", "instructor", "librarian", "steward"];

const LEGACY_UGLY_ART_REGEX = /(^개량|입문심법|기초심법|독존|\d+식$)/;

function isPlainObject(val) {
  return Boolean(val) && typeof val === "object" && !Array.isArray(val);
}

function toFiniteNumber(val, fallback = 0) {
  const num = Number(val);
  return Number.isFinite(num) ? num : fallback;
}

function splitKoreanName(fullName) {
  const clean = String(fullName || "").trim();
  if (!clean) return { familyName: "무", givenName: "명" };
  const compound = COMPOUND_SURNAMES.find((s) => clean.startsWith(s) && clean.length > s.length);
  if (compound) {
    return { familyName: compound, givenName: clean.slice(compound.length) };
  }
  if (clean.length === 1) return { familyName: clean, givenName: "" };
  return { familyName: clean.slice(0, 1), givenName: clean.slice(1) };
}

function extractTrailingSeq(id) {
  if (typeof id !== "string") return 0;
  const match = id.match(/_(\d+)$/);
  return match ? Number(match[1]) || 0 : 0;
}

function inferTalentGradeFromLegacy(c) {
  if (c.talentGrade && TALENT_GRADES[c.talentGrade]) return c.talentGrade;
  if (c.talentTier === "century_genius" || c.traits?.includes("불세출의천재")) return "century_genius";
  if (c.talentTier === "prodigy" || c.traits?.includes("기재")) return "prodigy";
  const ins = toFiniteNumber(c.stats?.insight, 55);
  if (ins >= 84) return "genius";
  if (ins >= 74) return "gifted";
  if (ins >= 60) return "average";
  return "ordinary";
}

function sanitizeConstitution(raw) {
  if (!raw) return null;
  const id = typeof raw === "string" ? raw : raw.id;
  const spec = CONSTITUTIONS[id];
  if (!spec) return null;

  const awakened = spec.needsAwakening ? Boolean(raw.awakened) : true;
  const weaponSpecialty =
    id === "weapon_heart"
      ? ["검법", "도법", "창법"].includes(raw.weaponSpecialty)
        ? raw.weaponSpecialty
        : "검법"
      : null;

  return { id, awakened, weaponSpecialty };
}

// =========================================================
// 1. 스키마 마이그레이션 및 무결성 정제 (v1~v4 -> v5 자동 호환)
// =========================================================
export function migrateAndSanitizeState(raw) {
  if (!isPlainObject(raw)) {
    return { ok: false, reason: "유효한 JSON 객체 형식이 아닙니다.", state: null, warnings: [] };
  }

  const warnings = [];
  const template = createInitialState();
  const state = JSON.parse(JSON.stringify(raw));

  // 1) meta 정규화
  if (!isPlainObject(state.meta)) {
    state.meta = { ...template.meta };
    warnings.push("meta 블록이 누락되어 기본값으로 복구했습니다.");
  }

  const srcVersion = toFiniteNumber(state.meta.schemaVersion, 1);
  state.meta.worldYear = Math.max(1, Math.floor(toFiniteNumber(state.meta.worldYear, 1)));
  state.meta.season = Math.min(4, Math.max(1, Math.floor(toFiniteNumber(state.meta.season, 1))));
  state.meta.turn = Math.max(1, Math.floor(toFiniteNumber(state.meta.turn, 1)));
  state.meta.savedAt = state.meta.savedAt || new Date().toISOString();

  // 2) world 블록 정규화 (v5 사신 · 경매장 · 조정 · 살수문 포함)
  if (!isPlainObject(state.world)) {
    state.world = template.world;
    warnings.push("구버전 세이브를 v5 세계관 구조로 마이그레이션했습니다.");
  } else {
    const tplDim = template.world.dimension;
    if (isPlainObject(state.world.dimension)) {
      state.world.dimension = {
        name: state.world.dimension.name || tplDim.name,
        concept: state.world.dimension.concept || tplDim.concept,
        calendarName: state.world.dimension.calendarName || tplDim.calendarName,
        alignmentLabels: isPlainObject(state.world.dimension.alignmentLabels)
          ? { ...tplDim.alignmentLabels, ...state.world.dimension.alignmentLabels }
          : { ...tplDim.alignmentLabels },
        orgLabels: isPlainObject(state.world.dimension.orgLabels)
          ? { ...tplDim.orgLabels, ...state.world.dimension.orgLabels }
          : { ...tplDim.orgLabels }
      };
    } else {
      state.world.dimension = { ...tplDim };
    }

    state.world.orderTemplates = isPlainObject(state.world.orderTemplates)
      ? { ...template.world.orderTemplates, ...state.world.orderTemplates }
      : { ...template.world.orderTemplates };

    state.world.crisisTemplates = isPlainObject(state.world.crisisTemplates)
      ? { ...template.world.crisisTemplates, ...state.world.crisisTemplates }
      : { ...template.world.crisisTemplates };

    state.world.namingPool = isPlainObject(state.world.namingPool)
      ? {
          clanSurnames: Array.isArray(state.world.namingPool.clanSurnames) && state.world.namingPool.clanSurnames.length
            ? state.world.namingPool.clanSurnames
            : template.world.namingPool.clanSurnames,
          commonSurnames: Array.isArray(state.world.namingPool.commonSurnames) && state.world.namingPool.commonSurnames.length
            ? state.world.namingPool.commonSurnames
            : template.world.namingPool.commonSurnames,
          givenSyllables: Array.isArray(state.world.namingPool.givenSyllables) && state.world.namingPool.givenSyllables.length
            ? state.world.namingPool.givenSyllables
            : template.world.namingPool.givenSyllables,
          sectPrefixes: Array.isArray(state.world.namingPool.sectPrefixes) && state.world.namingPool.sectPrefixes.length
            ? state.world.namingPool.sectPrefixes
            : template.world.namingPool.sectPrefixes,
          sectCores: Array.isArray(state.world.namingPool.sectCores) && state.world.namingPool.sectCores.length
            ? state.world.namingPool.sectCores
            : template.world.namingPool.sectCores
        }
      : structuredClone(template.world.namingPool);

    state.world.era = isPlainObject(state.world.era)
      ? {
          index: Math.max(0, Math.floor(toFiniteNumber(state.world.era.index, 0))),
          name: state.world.era.name || "무림태동기",
          startedYear: Math.max(1, Math.floor(toFiniteNumber(state.world.era.startedYear, 1)))
        }
      : { ...template.world.era };

    state.world.regions =
      isPlainObject(state.world.regions) && Object.keys(state.world.regions).length > 0
        ? state.world.regions
        : template.world.regions;

    state.world.ruins = isPlainObject(state.world.ruins) ? state.world.ruins : {};
    state.world.commissions = Array.isArray(state.world.commissions) ? state.world.commissions : [];
    state.world.namedOrders = Array.isArray(state.world.namedOrders) ? state.world.namedOrders : [];
    state.world.coalitions = Array.isArray(state.world.coalitions) ? state.world.coalitions : [];
    state.world.rankings = Array.isArray(state.world.rankings) ? state.world.rankings : [];

    state.world.tournaments = isPlainObject(state.world.tournaments)
      ? {
          lastHeldYear: Math.max(0, Math.floor(toFiniteNumber(state.world.tournaments.lastHeldYear, 0))),
          pending: isPlainObject(state.world.tournaments.pending) ? state.world.tournaments.pending : null,
          history: Array.isArray(state.world.tournaments.history) ? state.world.tournaments.history : []
        }
      : { lastHeldYear: 0, pending: null, history: [] };

    state.world.pendingSecretRealm = isPlainObject(state.world.pendingSecretRealm) ? state.world.pendingSecretRealm : null;
    state.world.pendingDiplomacy = isPlainObject(state.world.pendingDiplomacy) ? state.world.pendingDiplomacy : null;
    state.world.pendingSuccession = isPlainObject(state.world.pendingSuccession) ? state.world.pendingSuccession : null;
    state.world.pendingSectEvent = isPlainObject(state.world.pendingSectEvent) ? state.world.pendingSectEvent : null;
    state.world.pendingCommissionDilemma = isPlainObject(state.world.pendingCommissionDilemma) ? state.world.pendingCommissionDilemma : null;

    // v5 양방향 외교 · 경매장 · 조정 · 살수문
    state.world.pendingEnvoy = isPlainObject(state.world.pendingEnvoy) ? state.world.pendingEnvoy : null;
    state.world.lastEnvoyTurn = Math.max(0, Math.floor(toFiniteNumber(state.world.lastEnvoyTurn, 0)));
    state.world.pendingAuction = isPlainObject(state.world.pendingAuction) ? state.world.pendingAuction : null;
    state.world.lastAuctionYear = Math.max(0, Math.floor(toFiniteNumber(state.world.lastAuctionYear, 0)));
    state.world.pendingCourt = isPlainObject(state.world.pendingCourt) ? state.world.pendingCourt : null;
    state.world.lastCourtYear = Math.max(0, Math.floor(toFiniteNumber(state.world.lastCourtYear, 0)));
    state.world.pendingAssassin = isPlainObject(state.world.pendingAssassin) ? state.world.pendingAssassin : null;
    state.world.lastAssassinTurn = Math.max(0, Math.floor(toFiniteNumber(state.world.lastAssassinTurn, 0)));

    state.world.activeCrisis = isPlainObject(state.world.activeCrisis) ? state.world.activeCrisis : null;
    state.world.crisisHistory = Array.isArray(state.world.crisisHistory) ? state.world.crisisHistory : [];
    state.world.lastGeniusYear =
      typeof state.world.lastGeniusYear === "number" && Number.isFinite(state.world.lastGeniusYear)
        ? state.world.lastGeniusYear
        : -30;
    state.world.lastNaturalRealmYear =
      typeof state.world.lastNaturalRealmYear === "number" && Number.isFinite(state.world.lastNaturalRealmYear)
        ? state.world.lastNaturalRealmYear
        : null;
    state.world.supremeSect = isPlainObject(state.world.supremeSect) ? state.world.supremeSect : null;
  }

  // 3) 최상위 컬렉션 타입 보장
  state.sects = isPlainObject(state.sects) ? state.sects : {};
  state.characters = isPlainObject(state.characters) ? state.characters : {};
  state.martialArts = isPlainObject(state.martialArts) ? state.martialArts : {};
  state.legacies = isPlainObject(state.legacies) ? state.legacies : {};
  state.relics = isPlainObject(state.relics) ? state.relics : {};
  state.gears = isPlainObject(state.gears) ? state.gears : {};
  state.chronicle = Array.isArray(state.chronicle) ? state.chronicle : [];

  // 4) 문파(sects) 필드 정규화 (v5 봉문 · 4대 보직 · 무림공적 · 조정 우호 · 개인 신병 창고)
  const fallbackRegionId = Object.keys(state.world.regions)[0] || "reg_01";
  for (const [id, s] of Object.entries(state.sects)) {
    if (!isPlainObject(s)) {
      delete state.sects[id];
      continue;
    }
    s.id = s.id || id;
    s.name = s.name || "무명문파";
    s.orgType = s.orgType || "문파";
    s.alignment = s.alignment || "중립";
    s.tier = Math.min(4, Math.max(0, Math.floor(toFiniteNumber(s.tier, 0))));
    s.status = s.status || "active";
    s.isPlayer = Boolean(s.isPlayer);
    s.regionId = state.world.regions[s.regionId] ? s.regionId : fallbackRegionId;
    s.foundedYear = Math.max(1, Math.floor(toFiniteNumber(s.foundedYear, 1)));
    s.extinctYear = s.extinctYear ?? null;

    s.policy = VALID_POLICIES.has(s.policy) ? s.policy : "balanced";
    s.suzerainId = s.suzerainId ?? null;
    s.vassalIds = Array.isArray(s.vassalIds) ? Array.from(new Set(s.vassalIds)) : [];
    s.pacts = isPlainObject(s.pacts) ? s.pacts : {};
    s.relicIds = Array.isArray(s.relicIds) ? Array.from(new Set(s.relicIds)) : [];
    s.ownedGearIds = Array.isArray(s.ownedGearIds) ? Array.from(new Set(s.ownedGearIds)) : [];

    const rawPos = isPlainObject(s.positions) ? s.positions : {};
    s.positions = {
      enforcer: rawPos.enforcer || null,
      instructor: rawPos.instructor || null,
      librarian: rawPos.librarian || null,
      steward: rawPos.steward || null
    };

    s.seclusionLock = isPlainObject(s.seclusionLock) && toFiniteNumber(s.seclusionLock.endsYear, 0) >= state.meta.worldYear
      ? {
          startedYear: Math.max(1, Math.floor(toFiniteNumber(s.seclusionLock.startedYear, state.meta.worldYear))),
          endsYear: Math.max(state.meta.worldYear, Math.floor(toFiniteNumber(s.seclusionLock.endsYear, state.meta.worldYear))),
          years: Math.max(1, Math.floor(toFiniteNumber(s.seclusionLock.years, 3)))
        }
      : null;

    s.publicEnemy = Boolean(s.publicEnemy);
    s.courtFavor = Math.min(100, Math.max(-100, Math.round(toFiniteNumber(s.courtFavor, 0))));
    s.nextJoinOrder = Math.max(1, Math.floor(toFiniteNumber(s.nextJoinOrder, 1)));
    s.commissionsDoneThisTurn = Math.max(0, Math.floor(toFiniteNumber(s.commissionsDoneThisTurn, 0)));
    s.schismDoctrine = isPlainObject(s.schismDoctrine) ? s.schismDoctrine : null;
    s.lastApprenticeYear = Math.max(0, Math.floor(toFiniteNumber(s.lastApprenticeYear, 0)));
    s.lastJointTrainingYear = Math.max(0, Math.floor(toFiniteNumber(s.lastJointTrainingYear, 0)));
    s.lastExchangeYear = Math.max(0, Math.floor(toFiniteNumber(s.lastExchangeYear, 0)));

    if (!isPlainObject(s.lineage)) {
      s.lineage = {
        founderId: s.founderId ?? null,
        parentSectId: null,
        surname: s.orgType === "세가" ? s.name.replace(/세가|벌족|명가|장|원|가$/, "") : null,
        generationCount: 1
      };
    } else {
      s.lineage.founderId = s.lineage.founderId ?? null;
      s.lineage.parentSectId = s.lineage.parentSectId ?? null;
      s.lineage.surname = s.lineage.surname ?? null;
      s.lineage.generationCount = Math.max(1, Math.floor(toFiniteNumber(s.lineage.generationCount, 1)));
    }

    s.milestones = isPlainObject(s.milestones)
      ? {
          peakRankAchieved: Math.min(7, Math.max(0, Math.floor(toFiniteNumber(s.milestones.peakRankAchieved, 0)))),
          peakAchievedYear: Math.max(0, Math.floor(toFiniteNumber(s.milestones.peakAchievedYear, 0))),
          majorFeats: Math.max(0, Math.floor(toFiniteNumber(s.milestones.majorFeats, 0))),
          geniusFastTrackUntil: Math.max(0, Math.floor(toFiniteNumber(s.milestones.geniusFastTrackUntil, 0))),
          lowActivityYears: Math.max(0, Math.floor(toFiniteNumber(s.milestones.lowActivityYears, 0)))
        }
      : {
          peakRankAchieved: 0,
          peakAchievedYear: 0,
          majorFeats: 0,
          geniusFastTrackUntil: 0,
          lowActivityYears: 0
        };

    s.historyScore = Math.max(0, toFiniteNumber(s.historyScore, 25));
    s.leaderId = s.leaderId ?? null;
    s.aiProfile = s.aiProfile || (s.isPlayer ? "플레이어" : "수성형");

    const rawElixirs = Math.max(0, Math.floor(toFiniteNumber(s.resources?.elixirs, 0)));
    const hasPillsField = s.resources && "pills" in s.resources;
    s.resources = {
      silver: toFiniteNumber(s.resources?.silver, 0),
      pills: hasPillsField ? Math.max(0, Math.floor(toFiniteNumber(s.resources?.pills, 0))) : rawElixirs,
      elixirs: hasPillsField ? rawElixirs : 0,
      herbs: Math.max(0, Math.floor(toFiniteNumber(s.resources?.herbs, srcVersion < 3 ? 2 : 0))),
      intel: Math.max(0, Math.floor(toFiniteNumber(s.resources?.intel, 0))),
      reputation: Math.max(0, toFiniteNumber(s.resources?.reputation, 0))
    };

    s.facilities = {
      trainingGround: Math.max(0, Math.floor(toFiniteNumber(s.facilities?.trainingGround, 0))),
      library: Math.max(0, Math.floor(toFiniteNumber(s.facilities?.library, 0))),
      apothecary: Math.max(0, Math.floor(toFiniteNumber(s.facilities?.apothecary, 0))),
      escortAgency: Math.max(0, Math.floor(toFiniteNumber(s.facilities?.escortAgency, 0)))
    };

    s.ownedArtIds = Array.isArray(s.ownedArtIds)
      ? Array.from(new Set(s.ownedArtIds.filter((artId) => Boolean(state.martialArts[artId]))))
      : [];
    s.relations = isPlainObject(s.relations) ? s.relations : {};
    if (s.detailedLore && !isPlainObject(s.detailedLore)) {
      delete s.detailedLore;
    }
  }

  if (!state.meta.playerSectId || !state.sects[state.meta.playerSectId]) {
    const foundPlayer = Object.values(state.sects).find((s) => s.isPlayer);
    if (foundPlayer) {
      state.meta.playerSectId = foundPlayer.id;
    } else {
      return { ok: false, reason: "플레이어 세력 데이터가 손실되어 복구할 수 없습니다.", state: null, warnings };
    }
  }

  for (const s of Object.values(state.sects)) {
    if (s.suzerainId && (!state.sects[s.suzerainId] || state.sects[s.suzerainId].status !== "active" || s.suzerainId === s.id)) {
      s.suzerainId = null;
    }
    s.vassalIds = s.vassalIds.filter(
      (vid) => vid !== s.id && state.sects[vid]?.status === "active" && state.sects[vid]?.suzerainId === s.id
    );
  }

  // 5) 신물(relics) & 개인 신병(gears) 정규화 및 동기화
  for (const [id, r] of Object.entries(state.relics)) {
    if (!isPlainObject(r)) {
      delete state.relics[id];
      continue;
    }
    r.id = r.id || id;
    r.name = r.name || "전승신물";
    r.category = r.category || "신병";
    r.originSectId = r.originSectId && state.sects[r.originSectId] ? r.originSectId : null;
    r.ownerSectId = r.ownerSectId && state.sects[r.ownerSectId]?.status === "active" ? r.ownerSectId : null;
    r.createdYear = Math.max(1, Math.floor(toFiniteNumber(r.createdYear, 1)));
    r.powerBonus = Math.max(0, toFiniteNumber(r.powerBonus, 35));
    r.repBonus = Math.max(0, toFiniteNumber(r.repBonus, 40));
    r.lore = r.lore || "";
  }
  for (const s of Object.values(state.sects)) {
    s.relicIds = s.relicIds.filter((rid) => state.relics[rid] && state.relics[rid].ownerSectId === s.id);
  }
  for (const r of Object.values(state.relics)) {
    if (r.ownerSectId && state.sects[r.ownerSectId] && !state.sects[r.ownerSectId].relicIds.includes(r.id)) {
      state.sects[r.ownerSectId].relicIds.push(r.id);
    }
  }

  for (const [id, g] of Object.entries(state.gears)) {
    if (!isPlainObject(g)) {
      delete state.gears[id];
      continue;
    }
    g.id = g.id || id;
    g.name = g.name || "명검";
    g.gearType = VALID_GEAR_TYPES.has(g.gearType) ? g.gearType : "weapon";
    g.weaponCategory = g.weaponCategory ? normalizeArtCategory(g.weaponCategory) : null;
    g.element = ELEMENT_TAGS.includes(g.element) ? g.element : "무";
    g.powerBonus = Math.max(5, Math.round(toFiniteNumber(g.powerBonus, 30)));
    g.demonResist = Math.max(0, Math.round(toFiniteNumber(g.demonResist, 0)));
    g.ownerSectId = g.ownerSectId && state.sects[g.ownerSectId]?.status === "active" ? g.ownerSectId : null;
    g.equippedCharId = g.equippedCharId && state.characters[g.equippedCharId]?.status !== "dead" ? g.equippedCharId : null;
    g.acquiredYear = Math.max(1, Math.floor(toFiniteNumber(g.acquiredYear, state.meta.worldYear)));
    g.lore = g.lore || "";
  }

  // 6) 무공(martialArts) 17계열 · 묘리 · 속성 · 금기 마공 · 구버전 촌스러운 이름 자동 세탁
  const usedArtNames = new Set(Object.values(state.martialArts || {}).map((a) => a?.name).filter(Boolean));
  let renamedUglyCount = 0;

  for (const [id, a] of Object.entries(state.martialArts)) {
    if (!isPlainObject(a)) {
      delete state.martialArts[id];
      continue;
    }
    a.id = a.id || id;
    const normCat = normalizeArtCategory(a.category || "내가심법");
    const preset = getCategoryPreset(normCat);
    a.category = normCat;
    a.styleTag = STYLE_TAGS.includes(a.styleTag) ? a.styleTag : preset.defaultStyle;
    a.element = ELEMENT_TAGS.includes(a.element) ? a.element : normCat === "독공" ? "독" : "무";
    a.rankIndex = Math.min(7, Math.max(0, Math.floor(toFiniteNumber(a.rankIndex, 0))));
    a.integrity = VALID_INTEGRITY.has(a.integrity) ? a.integrity : "intact";
    a.isForbidden = Boolean(a.isForbidden);
    a.forbiddenType = a.isForbidden && FORBIDDEN_ART_TYPES[a.forbiddenType] ? a.forbiddenType : a.isForbidden ? "blood" : null;
    a.discoveredByWorld = Boolean(a.discoveredByWorld);
    a.originSectId = a.originSectId && state.sects[a.originSectId] ? a.originSectId : null;
    a.creatorId = a.creatorId ?? null;
    a.createdYear = Math.max(1, Math.floor(toFiniteNumber(a.createdYear, 1)));

    a.evolution = {
      parentArtId:
        a.evolution?.parentArtId && state.martialArts[a.evolution.parentArtId]
          ? a.evolution.parentArtId
          : null,
      generation: Math.max(1, Math.floor(toFiniteNumber(a.evolution?.generation, 1))),
      keywords: Array.isArray(a.evolution?.keywords) ? a.evolution.keywords.slice(0, 4) : [],
      schismDoctrine: typeof a.evolution?.schismDoctrine === "string" ? a.evolution.schismDoctrine : null
    };

    a.combat = {
      powerCoef: toFiniteNumber(a.combat?.powerCoef, 1.08),
      qiCost: Math.max(0, toFiniteNumber(a.combat?.qiCost, 10)),
      counterTags: Array.isArray(a.combat?.counterTags) && a.combat.counterTags.length
        ? a.combat.counterTags
        : preset.counterTags,
      weakTags: Array.isArray(a.combat?.weakTags) && a.combat.weakTags.length
        ? a.combat.weakTags
        : preset.weakTags
    };

    // 구버전 기계적 작명('개량 ~ 2식', '~입문심법' 등) 자동 정통 무협명 세탁
    a.name = a.name || "청운심결";
    if (srcVersion < 5 && LEGACY_UGLY_ART_REGEX.test(a.name)) {
      const parentArt = a.evolution.parentArtId ? state.martialArts[a.evolution.parentArtId] : null;
      const newName = parentArt
        ? generateEvolvedArtName({
            parentArt,
            styleTag: a.styleTag,
            element: a.element,
            rankIndex: a.rankIndex,
            generation: a.evolution.generation,
            keywords: a.evolution.keywords,
            pool: state.world.namingPool,
            usedNames: usedArtNames
          })
        : generateMartialArtName({
            category: a.category,
            styleTag: a.styleTag,
            element: a.element,
            rankIndex: a.rankIndex,
            keywords: a.evolution.keywords,
            isForbidden: a.isForbidden,
            forbiddenType: a.forbiddenType || "blood",
            pool: state.world.namingPool,
            usedNames: usedArtNames
          });
      usedArtNames.add(newName);
      a.name = a.integrity === "draft" ? `${newName}(초고)` : newName;
      renamedUglyCount += 1;
    }

    const rawMoves = Array.isArray(a.lore?.moves) ? a.lore.moves : [];
    const hasGenericMoves = rawMoves.length === 0 || rawMoves.some((m) => /^(제\d초|초식|중식|종식|개량초식)$/.test(String(m)));
    a.lore = {
      summary: a.lore?.summary || "",
      moves: hasGenericMoves
        ? generateArtMoves({
            artName: a.name,
            category: a.category,
            styleTag: a.styleTag,
            element: a.element,
            isForbidden: a.isForbidden,
            forbiddenType: a.forbiddenType || "blood",
            count: 3
          })
        : rawMoves
    };
    a.enlightenmentNotes = Array.isArray(a.enlightenmentNotes) ? a.enlightenmentNotes.slice(-12) : [];
    if (a.detailedLore && !isPlainObject(a.detailedLore)) {
      delete a.detailedLore;
    }
  }

  // 7) 인물(characters) 필드 정규화 (v5 심마 · 연승 · 개인 신병 · 폐인 포함)
  for (const [id, c] of Object.entries(state.characters)) {
    if (!isPlainObject(c)) {
      delete state.characters[id];
      continue;
    }
    c.id = c.id || id;

    if (!c.familyName && c.name) {
      const split = splitKoreanName(c.name);
      c.familyName = split.familyName;
      c.givenName = split.givenName;
      delete c.name;
    } else {
      c.familyName = c.familyName || "무";
      c.givenName = c.givenName ?? "";
    }

    c.title = c.title ?? null;
    c.sectId = c.sectId && state.sects[c.sectId] ? c.sectId : null;
    c.origin = c.origin || (c.sectId ? "문파입문" : "재야무인");
    c.role = c.role || (c.sectId ? "내문제자" : "무소속");
    c.status = c.status || "active";
    c.crippled = Boolean(c.crippled);
    c.traits = Array.isArray(c.traits) ? c.traits : [];

    c.talentGrade = inferTalentGradeFromLegacy(c);
    c.talentTier =
      c.talentGrade === "century_genius"
        ? "century_genius"
        : c.talentGrade === "prodigy" || c.talentGrade === "genius"
          ? "prodigy"
          : "normal";

    c.constitution = sanitizeConstitution(c.constitution);
    c.fortune = Math.min(100, Math.max(1, Math.floor(toFiniteNumber(c.fortune, 50))));
    c.ambition = Math.min(100, Math.max(0, Math.floor(toFiniteNumber(c.ambition, 50))));
    c.innerDemon = Math.min(100, Math.max(0, Math.round(toFiniteNumber(c.innerDemon, 0))));
    c.winStreak = Math.max(0, Math.floor(toFiniteNumber(c.winStreak, 0)));
    c.gearIds = Array.isArray(c.gearIds)
      ? Array.from(new Set(c.gearIds.filter((gid) => Boolean(state.gears[gid]))))
      : [];

    if (!c.recruitType) {
      if (c.origin === "개파조사") c.recruitType = "founder";
      else if (c.origin === "가문혈통") c.recruitType = "bloodline";
      else if (c.origin === "어린입문생" || c.origin === "초기입문" || c.origin === "문파입문") c.recruitType = "disciple";
      else c.recruitType = "guest";
    }

    const defaultLoyalty = c.recruitType === "founder" ? 100 : c.recruitType === "guest" ? 58 : 84;
    c.loyalty = Math.min(100, Math.max(0, Math.round(toFiniteNumber(c.loyalty, defaultLoyalty))));
    c.masterId = c.masterId && c.masterId !== c.id ? c.masterId : null;
    c.absGen =
      typeof c.absGen === "number" && Number.isFinite(c.absGen)
        ? Math.max(0, Math.floor(c.absGen))
        : null;
    c.joinOrder =
      typeof c.joinOrder === "number" && Number.isFinite(c.joinOrder)
        ? Math.max(1, Math.floor(c.joinOrder))
        : null;
    c.activity = isPlainObject(c.activity) ? c.activity : null;

    c.timeline = {
      birthYear: toFiniteNumber(c.timeline?.birthYear, state.meta.worldYear - 20),
      joinYear: c.timeline?.joinYear ?? null,
      deathYear: c.timeline?.deathYear ?? null
    };
    if (c.status === "dead" && c.timeline.deathYear === null) {
      c.timeline.deathYear = state.meta.worldYear;
    }

    c.family = {
      parentIds: Array.isArray(c.family?.parentIds) ? c.family.parentIds : [],
      childrenIds: Array.isArray(c.family?.childrenIds) ? c.family.childrenIds : []
    };

    c.realm = {
      rankIndex: Math.min(7, Math.max(0, Math.floor(toFiniteNumber(c.realm?.rankIndex, 0)))),
      exp: Number(Math.min(100, Math.max(0, toFiniteNumber(c.realm?.exp, 0))).toFixed(2)),
      bottleneck: Boolean(c.realm?.bottleneck),
      bottleneckTurns: Math.max(0, Math.floor(toFiniteNumber(c.realm?.bottleneckTurns, 0))),
      seclusionBonus: Math.max(0, toFiniteNumber(c.realm?.seclusionBonus, 0)),
      limitBreakCount: Math.max(0, Math.min(3, Math.floor(toFiniteNumber(c.realm?.limitBreakCount, 0))))
    };

    const maxHp = Math.max(50, Math.floor(toFiniteNumber(c.stats?.maxHp, 100)));
    c.stats = {
      physique: Math.max(1, toFiniteNumber(c.stats?.physique, 50)),
      insight: Math.max(1, toFiniteNumber(c.stats?.insight, 50)),
      mind: Math.max(1, toFiniteNumber(c.stats?.mind, 50)),
      maxHp,
      hp: Math.min(maxHp, Math.max(0, Math.floor(toFiniteNumber(c.stats?.hp, maxHp))))
    };

    c.agingDecay = Math.max(0, toFiniteNumber(c.agingDecay, 0));
    c.feats = {
      duelsWon: Math.max(0, Math.floor(toFiniteNumber(c.feats?.duelsWon, 0))),
      commissionsDone: Math.max(0, Math.floor(toFiniteNumber(c.feats?.commissionsDone, 0))),
      nemesisKilled: Math.max(0, Math.floor(toFiniteNumber(c.feats?.nemesisKilled, 0)))
    };

    const cleanArts = {};
    if (isPlainObject(c.learnedArts)) {
      for (const [artId, info] of Object.entries(c.learnedArts)) {
        if (!state.martialArts[artId]) continue;
        cleanArts[artId] = {
          mastery: Math.min(100, Math.max(0, toFiniteNumber(info?.mastery, 10))),
          equipped: Boolean(info?.equipped),
          awakened: Boolean(info?.awakened)
        };
      }
    }
    c.learnedArts = cleanArts;

    if (c.primaryArtId && (!c.learnedArts[c.primaryArtId] || !c.learnedArts[c.primaryArtId].equipped)) {
      c.primaryArtId = null;
    }
    if (!c.primaryArtId) {
      const bestEquipped = Object.entries(c.learnedArts)
        .filter(([, info]) => info.equipped)
        .sort((a, b) => b[1].mastery - a[1].mastery)[0];
      c.primaryArtId = bestEquipped ? bestEquipped[0] : null;
    }

    c.bonds = isPlainObject(c.bonds) ? c.bonds : {};
    c.enlightenmentLogs = Array.isArray(c.enlightenmentLogs) ? c.enlightenmentLogs.slice(-16) : [];
    c.mentorLegacyId = c.mentorLegacyId && state.legacies[c.mentorLegacyId] ? c.mentorLegacyId : null;
    if (c.detailedLore && !isPlainObject(c.detailedLore)) {
      delete c.detailedLore;
    }
  }

  // 7-B) 사부 · 인연 · 개인 신병 · 보직 참조 정제
  for (const c of Object.values(state.characters)) {
    if (c.masterId && !state.characters[c.masterId]) {
      c.masterId = null;
    }
    const cleanBonds = {};
    for (const [targetId, b] of Object.entries(c.bonds || {})) {
      if (targetId === c.id || !state.characters[targetId] || !isPlainObject(b)) continue;
      cleanBonds[targetId] = {
        type: VALID_BOND_TYPES.has(b.type) ? b.type : "rival",
        score: Math.min(100, Math.max(-100, Math.round(toFiniteNumber(b.score, 0)))),
        reason: String(b.reason || "").trim().slice(0, 80)
      };
    }
    c.bonds = cleanBonds;
  }

  // gears <-> sects / characters 양방향 정합성 동기화
  for (const s of Object.values(state.sects)) {
    s.ownedGearIds = s.ownedGearIds.filter((gid) => state.gears[gid] && state.gears[gid].ownerSectId === s.id);
    for (const pKey of VALID_POSITION_KEYS) {
      const cid = s.positions[pKey];
      const holder = cid ? state.characters[cid] : null;
      if (!holder || holder.sectId !== s.id || holder.status === "dead") {
        s.positions[pKey] = null;
      }
    }
  }
  for (const g of Object.values(state.gears)) {
    if (g.ownerSectId && state.sects[g.ownerSectId] && !state.sects[g.ownerSectId].ownedGearIds.includes(g.id)) {
      state.sects[g.ownerSectId].ownedGearIds.push(g.id);
    }
    if (g.equippedCharId) {
      const holder = state.characters[g.equippedCharId];
      if (!holder || holder.status === "dead" || (g.ownerSectId && holder.sectId !== g.ownerSectId)) {
        g.equippedCharId = null;
      } else if (!holder.gearIds.includes(g.id)) {
        holder.gearIds.push(g.id);
      }
    }
  }

  // 7-C) 배분(absGen) · 입문 순서(joinOrder) 역산 복구 & 새 역사 점수 일괄 동기화
  for (const sect of Object.values(state.sects)) {
    const sectMembers = Object.values(state.characters)
      .filter((c) => c.sectId === sect.id)
      .sort(
        (a, b) =>
          (a.timeline?.joinYear ?? 9999) - (b.timeline?.joinYear ?? 9999) ||
          (a.timeline?.birthYear ?? 9999) - (b.timeline?.birthYear ?? 9999) ||
          a.id.localeCompare(b.id)
      );

    let maxOrder = Math.max(0, sect.nextJoinOrder - 1);
    for (const m of sectMembers) {
      if (m.joinOrder === null) {
        maxOrder += 1;
        m.joinOrder = maxOrder;
      } else {
        maxOrder = Math.max(maxOrder, m.joinOrder);
      }
    }
    sect.nextJoinOrder = Math.max(sect.nextJoinOrder, maxOrder + 1);

    const founder = sect.lineage?.founderId ? state.characters[sect.lineage.founderId] : null;
    if (founder && founder.absGen === null) founder.absGen = 0;

    const leader = sect.leaderId ? state.characters[sect.leaderId] : null;
    if (leader && leader.absGen === null) {
      leader.absGen = Math.max(0, (sect.lineage?.generationCount || 1) - 1);
    }

    for (let pass = 0; pass < 3; pass++) {
      for (const m of sectMembers) {
        if (m.absGen !== null) continue;
        if (m.masterId && state.characters[m.masterId] && typeof state.characters[m.masterId].absGen === "number") {
          m.absGen = state.characters[m.masterId].absGen + 1;
        }
      }
    }
    const baseGen = leader && typeof leader.absGen === "number" ? leader.absGen : 0;
    for (const m of sectMembers) {
      if (m.absGen === null && m.recruitType !== "guest") {
        m.absGen = m.id === sect.leaderId ? baseGen : baseGen + 1;
      }
    }

    // 새 역사 점수 공식으로 재동기화
    sect.historyScore = calculateSectHistoryBreakdown(state, sect).total;
  }

  // 8) 천하제일문파 · 거점 점유 · ID 시퀀스 재동기화
  if (state.world.supremeSect && !state.sects[state.world.supremeSect.sectId]) {
    state.world.supremeSect = null;
  }

  for (const reg of Object.values(state.world.regions)) {
    if (reg.controllerSectId && state.sects[reg.controllerSectId]?.status !== "active") {
      reg.controllerSectId = null;
    }
  }

  let maxSeq = toFiniteNumber(state.meta.seq, 0);
  const idPools = [
    ...Object.keys(state.sects),
    ...Object.keys(state.characters),
    ...Object.keys(state.martialArts),
    ...Object.keys(state.legacies),
    ...Object.keys(state.relics),
    ...Object.keys(state.gears),
    ...Object.keys(state.world.ruins),
    ...state.world.commissions.map((c) => c?.id),
    ...state.world.namedOrders.map((o) => o?.id),
    ...state.world.rankings.map((r) => r?.id),
    ...state.world.tournaments.history.map((t) => t?.id),
    state.world.tournaments.pending?.id,
    state.world.pendingSecretRealm?.id,
    state.world.pendingDiplomacy?.id,
    state.world.pendingSectEvent?.id,
    state.world.pendingEnvoy?.id,
    state.world.pendingAuction?.id,
    state.world.pendingCourt?.id,
    state.world.pendingAssassin?.id,
    state.world.activeCrisis?.id,
    ...state.world.crisisHistory.map((c) => c?.id),
    ...state.chronicle.map((l) => l?.id)
  ];
  for (const id of idPools) {
    maxSeq = Math.max(maxSeq, extractTrailingSeq(id));
  }
  state.meta.seq = maxSeq;
  state.meta.schemaVersion = CURRENT_SCHEMA_VERSION;

  if (srcVersion < 5) {
    const renameNote = renamedUglyCount > 0 ? ` 기계적 무공명 ${renamedUglyCount}종을 정통 무협명으로 정리했습니다.` : "";
    warnings.push(`기존 세이브를 v5(양방향 외교·봉문·보직·전공·파문·마공·심마·합격진·반로환동·경매장·살수문·조정)로 변환했습니다.${renameNote}`);
  }

  return { ok: true, state, warnings };
}

// =========================================================
// 2. localStorage 자동 저장 · 불러오기 · 백업 복구
// =========================================================
export function saveState(state) {
  if (!isPlainObject(state) || !isPlainObject(state.meta)) {
    return { ok: false, reason: "저장할 상태 객체가 올바르지 않습니다." };
  }

  state.meta.savedAt = new Date().toISOString();
  state.meta.schemaVersion = CURRENT_SCHEMA_VERSION;

  try {
    const prev = localStorage.getItem(STORAGE_KEY);
    if (prev) {
      localStorage.setItem(BACKUP_STORAGE_KEY, prev);
    }
    const serialized = JSON.stringify(state);
    localStorage.setItem(STORAGE_KEY, serialized);
    return { ok: true, bytes: serialized.length, savedAt: state.meta.savedAt };
  } catch (err) {
    return { ok: false, reason: `로컬 저장 실패: ${err?.message || "저장소 접근 불가"}` };
  }
}

export function loadState(options = {}) {
  try {
    const rawText = localStorage.getItem(STORAGE_KEY);
    if (!rawText) {
      if (options.fallbackToInitial) {
        return { ok: true, state: createInitialState(options.initialOptions), isNew: true, warnings: [] };
      }
      return { ok: false, reason: "저장된 데이터가 없습니다.", state: null, warnings: [] };
    }

    const parsed = JSON.parse(rawText);
    const migrated = migrateAndSanitizeState(parsed);
    if (migrated.ok) {
      return { ...migrated, isNew: false };
    }

    return restoreBackupState();
  } catch (err) {
    const backup = restoreBackupState();
    if (backup.ok) {
      backup.warnings.unshift("주 저장 데이터가 손상되어 직전 자동 백업으로 복구했습니다.");
      return backup;
    }
    return { ok: false, reason: `불러오기 실패: ${err?.message || "JSON 파싱 오류"}`, state: null, warnings: [] };
  }
}

export function restoreBackupState() {
  try {
    const backupText = localStorage.getItem(BACKUP_STORAGE_KEY);
    if (!backupText) {
      return { ok: false, reason: "복구 가능한 백업 데이터가 없습니다.", state: null, warnings: [] };
    }
    const parsed = JSON.parse(backupText);
    return migrateAndSanitizeState(parsed);
  } catch (err) {
    return { ok: false, reason: `백업 복구 실패: ${err?.message || "오류"}`, state: null, warnings: [] };
  }
}

export function clearSavedState() {
  try {
    localStorage.removeItem(STORAGE_KEY);
    localStorage.removeItem(BACKUP_STORAGE_KEY);
    return { ok: true };
  } catch (err) {
    return { ok: false, reason: err?.message || "초기화 실패" };
  }
}

// =========================================================
// 3. JSON 파일 내보내기 / 불러오기 복구
// =========================================================
export function serializeState(state, pretty = true) {
  state.meta.savedAt = new Date().toISOString();
  state.meta.schemaVersion = CURRENT_SCHEMA_VERSION;
  return JSON.stringify(state, null, pretty ? 2 : 0);
}

export function exportStateToFile(state, filename = null) {
  if (typeof document === "undefined" || typeof Blob === "undefined") {
    return { ok: false, reason: "브라우저 환경에서만 파일 다운로드가 가능합니다." };
  }

  const playerSect = state.sects?.[state.meta?.playerSectId];
  const safeSectName = (playerSect?.name || "wuxia").replace(/[^\w가-힣-]/g, "");
  const calName = (state.world?.dimension?.calendarName || "강호력").replace(/[^\w가-힣-]/g, "");
  const year = state.meta?.worldYear || 1;
  const finalName = filename || `${safeSectName}_${calName}${year}년.json`;

  const json = serializeState(state, true);
  const blob = new Blob([json], { type: "application/json;charset=utf-8" });
  const url = URL.createObjectURL(blob);

  const a = document.createElement("a");
  a.href = url;
  a.download = finalName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);

  return { ok: true, filename: finalName, bytes: json.length };
}

export function importStateFromJSON(jsonText, options = {}) {
  try {
    const parsed = JSON.parse(String(jsonText || ""));
    const result = migrateAndSanitizeState(parsed);
    if (!result.ok) return result;

    if (options.autoSave !== false) {
      saveState(result.state);
    }
    return result;
  } catch (err) {
    return { ok: false, reason: `JSON 파싱 오류: ${err?.message || "올바른 파일이 아닙니다."}`, state: null, warnings: [] };
  }
}

export async function importStateFromFile(file, options = {}) {
  if (!file) return { ok: false, reason: "선택된 파일이 없습니다.", state: null, warnings: [] };
  try {
    const text = await file.text();
    return importStateFromJSON(text, options);
  } catch (err) {
    return { ok: false, reason: `파일 읽기 실패: ${err?.message || "오류"}`, state: null, warnings: [] };
  }
}

// =========================================================
// 4. 인물록 필터링 · 정렬 · 개인/문파 연표 조회
// =========================================================
export function getCharacterAge(state, char) {
  const isDead = char.status === "dead";
  const endYear =
    isDead && Number.isFinite(char.timeline?.deathYear)
      ? char.timeline.deathYear
      : state.meta.worldYear;
  return Math.max(0, endYear - toFiniteNumber(char.timeline?.birthYear, 0));
}

function isSectFounder(state, char) {
  if (char.role === "개파조사") return true;
  return Object.values(state.sects || {}).some((s) => s.lineage?.founderId === char.id);
}

function getPrimaryArtName(state, char) {
  if (char.primaryArtId && state.martialArts?.[char.primaryArtId]) {
    return state.martialArts[char.primaryArtId].name;
  }
  const entries = Object.entries(char.learnedArts || {})
    .filter(([artId]) => Boolean(state.martialArts?.[artId]))
    .sort((a, b) => Number(b[1]?.equipped) - Number(a[1]?.equipped) || (b[1]?.mastery || 0) - (a[1]?.mastery || 0));
  if (entries.length === 0) return "없음";
  return state.martialArts[entries[0][0]].name;
}

export function queryCompendium(state, filters = {}) {
  const {
    sectId = "all",
    rankIndex = "all",
    minRank = null,
    lifeStatus = "all",
    category = "all",
    keyword = "",
    sortBy = "rank_desc"
  } = filters;

  const q = String(keyword || "").trim().toLowerCase();
  const playerSectId = state.meta?.playerSectId;

  const list = Object.values(state.characters || {})
    .map((c) => {
      const sect = c.sectId ? state.sects?.[c.sectId] : null;
      const fullName = `${c.familyName || ""}${c.givenName || ""}`;
      const founder = isSectFounder(state, c);
      const leader = Boolean(sect && sect.leaderId === c.id && c.status !== "dead");
      const peakMaster = (c.realm?.rankIndex ?? 0) >= 3;
      const genius = isCenturyGeniusChar(c);
      const talent = getTalentInfo(c);
      const con = getConstitutionInfo(c);

      return {
        id: c.id,
        fullName,
        title: c.title,
        age: getCharacterAge(state, c),
        status: c.status,
        isAlive: c.status !== "dead",
        role: c.role,
        origin: c.origin,
        recruitType: c.recruitType,
        absGen: c.absGen,
        joinOrder: c.joinOrder,
        loyalty: c.loyalty,
        masterId: c.masterId,
        innerDemon: c.innerDemon || 0,
        talentGrade: talent.id,
        talentName: talent.name,
        constitutionName: con ? con.displayName : null,
        hasConstitution: Boolean(con),
        sectId: c.sectId,
        sectName: sect ? sect.name : "무소속",
        sectStatus: sect ? sect.status : null,
        rankIndex: c.realm?.rankIndex ?? 0,
        realmName: REALM_NAMES[c.realm?.rankIndex ?? 0] || "삼류",
        exp: c.realm?.exp ?? 0,
        joinYear: c.timeline?.joinYear ?? null,
        deathYear: c.timeline?.deathYear ?? null,
        isFounder: founder,
        isLeader: leader,
        isPeakMaster: peakMaster,
        isGenius: genius,
        primaryArtName: getPrimaryArtName(state, c),
        traits: c.traits || [],
        raw: c
      };
    })
    .filter((item) => {
      if (sectId === "player" && item.sectId !== playerSectId) return false;
      if (sectId === "unaffiliated" && item.sectId !== null) return false;
      if (sectId !== "all" && sectId !== "player" && sectId !== "unaffiliated" && item.sectId !== sectId) {
        return false;
      }

      if (rankIndex !== "all" && item.rankIndex !== Number(rankIndex)) return false;
      if (minRank !== null && item.rankIndex < Number(minRank)) return false;

      if (lifeStatus === "alive" && !item.isAlive) return false;
      if (lifeStatus === "dead" && item.isAlive) return false;
      if (["active", "injured", "retired", "secluded", "roaming"].includes(lifeStatus) && item.status !== lifeStatus) {
        return false;
      }

      if (category === "genius" && !item.isGenius) return false;
      if (category === "constitution" && !item.hasConstitution) return false;
      if (category === "founder" && !item.isFounder) return false;
      if (category === "leader" && !item.isLeader) return false;
      if (category === "peakMaster" && !item.isPeakMaster) return false;
      if (category === "titled" && !item.title) return false;

      if (q) {
        const haystack = [
          item.fullName,
          item.title || "",
          item.sectName,
          item.role,
          item.talentName,
          item.constitutionName || "",
          ...item.traits
        ]
          .join(" ")
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }

      return true;
    });

  list.sort((a, b) => {
    if (sortBy === "age_desc") return b.age - a.age || b.rankIndex - a.rankIndex;
    if (sortBy === "join_desc") return (b.joinYear ?? -9999) - (a.joinYear ?? -9999);
    if (sortBy === "name_asc") return a.fullName.localeCompare(b.fullName, "ko");
    return (
      b.rankIndex - a.rankIndex ||
      Number(b.isAlive) - Number(a.isAlive) ||
      Number(b.isGenius) - Number(a.isGenius) ||
      b.exp - a.exp ||
      a.fullName.localeCompare(b.fullName, "ko")
    );
  });

  return list;
}

export function getCompendiumFilterOptions(state) {
  const sects = Object.values(state.sects || {})
    .sort((a, b) => Number(b.isPlayer) - Number(a.isPlayer) || b.tier - a.tier || b.historyScore - a.historyScore)
    .map((s) => ({
      id: s.id,
      name: s.status === "extinct" ? `${s.name} (멸문)` : s.name,
      isPlayer: s.isPlayer,
      status: s.status
    }));

  const allChars = Object.values(state.characters || {});
  const counts = {
    total: allChars.length,
    alive: allChars.filter((c) => c.status !== "dead").length,
    dead: allChars.filter((c) => c.status === "dead").length,
    peakMasters: allChars.filter((c) => (c.realm?.rankIndex ?? 0) >= 3).length,
    constitutions: allChars.filter((c) => Boolean(c.constitution)).length
  };

  return {
    sects,
    realms: REALM_NAMES.map((name, index) => ({ index, name })),
    counts
  };
}

export function getCharacterHistory(state, charId) {
  return (state.chronicle || [])
    .filter((log) => Array.isArray(log.refs?.charIds) && log.refs.charIds.includes(charId))
    .slice()
    .reverse();
}

export function getSectHistory(state, sectId) {
  return (state.chronicle || [])
    .filter((log) => Array.isArray(log.refs?.sectIds) && log.refs.sectIds.includes(sectId))
    .slice()
    .reverse();
}
