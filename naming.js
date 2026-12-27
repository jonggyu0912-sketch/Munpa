// naming.js

// 작명에서 영구 퇴출할 시스템성 · 기계적 단어
export const BANNED_ART_WORDS = [
  "개량", "입문", "기초", "독존", "자율개량", "문파창안", "분파분화",
  "개파", "창안", "재야", "초식", "중식", "종식", "1식", "2식", "3식", "4식", "5식"
];

const META_KEYWORDS = new Set([
  "개파", "창안", "토납", "입문", "재야", "문파창안", "자율개량", "분파분화",
  "패도", "이단", "검법", "도법", "창법", "봉·곤법", "기문병기", "권법", "장법",
  "지·조법", "각·퇴법", "내가심법", "속성기공", "호신외공", "보법", "경공",
  "암기술", "독공", "음공·진법"
]);

// 17계열 전용 무협 접미사 (하급 0~2 / 중상급 3~4 / 극경 5~7)
const CATEGORY_SUFFIXES = {
  검법: {
    low: ["검결", "검법", "삼검", "검식"],
    mid: ["검의", "십삼검", "쾌검", "검보"],
    peak: ["검강", "신검", "극검", "검경"]
  },
  도법: {
    low: ["도결", "도법", "쾌도", "도식"],
    mid: ["패도", "칠도", "광도", "도보"],
    peak: ["도강", "신도", "멸도", "도경"]
  },
  창법: {
    low: ["창결", "창법", "창식", "장창"],
    mid: ["창의", "십팔창", "파창", "창보"],
    peak: ["창강", "신창", "룡창", "창경"]
  },
  "봉·곤법": {
    low: ["봉법", "곤결", "타봉", "곤법"],
    mid: ["봉보", "곤의", "십이봉", "파봉"],
    peak: ["신봉", "곤강", "극곤", "신곤"]
  },
  기문병기: {
    low: ["편결", "선법", "윤결", "기문결"],
    mid: ["비선보", "연환편", "기문보", "성윤결"],
    peak: ["기문신결", "천기보", "신병경", "무상선"]
  },
  권법: {
    low: ["권결", "권법", "격권", "권식"],
    mid: ["권의", "파권", "연환권", "권보"],
    peak: ["권강", "신권", "극권", "권경"]
  },
  장법: {
    low: ["장결", "장법", "수장", "장식"],
    mid: ["장의", "십팔장", "장보", "파장"],
    peak: ["장강", "신장", "극장", "장경"]
  },
  "지·조법": {
    low: ["지결", "조법", "점혈수", "수결"],
    mid: ["금나수", "신지", "파조", "절맥지"],
    peak: ["신지경", "극조", "절맥신수", "천지결"]
  },
  "각·퇴법": {
    low: ["퇴법", "각결", "연각", "퇴결"],
    mid: ["신퇴", "선풍각", "십이퇴", "파각"],
    peak: ["퇴강", "신각", "극퇴", "비각경"]
  },
  내가심법: {
    low: ["심결", "현결", "운기결", "정공"],
    mid: ["진경", "현공", "심법", "보결"],
    peak: ["신공", "보전", "귀원경", "진결"]
  },
  속성기공: {
    low: ["기공", "기결", "진결", "현기"],
    mid: ["신공", "기경", "현공", "진기결"],
    peak: ["신강", "보전", "천공", "극기경"]
  },
  호신외공: {
    low: ["강체결", "철갑공", "호신결", "경체공"],
    mid: ["현철체", "호신강기", "불괴공", "강체경"],
    peak: ["만겁불괴", "천강신체", "불멸강기", "신체경"]
  },
  보법: {
    low: ["보법", "보결", "유보", "환보"],
    mid: ["신보", "칠성보", "미종보", "연환보"],
    peak: ["신행보", "축지보", "허공보", "무영보"]
  },
  경공: {
    low: ["신법", "제종술", "비행결", "유운보"],
    mid: ["신행법", "답설보", "비영신법", "청풍보"],
    peak: ["등공신법", "어풍신행", "무영신법", "허공답보"]
  },
  암기술: {
    low: ["비침술", "암기결", "비도술", "수침결"],
    mid: ["만화비침", "천라술", "무영암기", "비표결"],
    peak: ["신침경", "멸혼비도", "만천암기", "천라신술"]
  },
  독공: {
    low: ["독결", "부독술", "독장", "청독결"],
    mid: ["독경", "만독결", "산공독", "부골독"],
    peak: ["천독진경", "만독보전", "멸세독공", "극독경"]
  },
  "음공·진법": {
    low: ["음결", "진결", "청음곡", "진법"],
    mid: ["파혼곡", "음공", "팔진도", "섭음결"],
    peak: ["천음진경", "섭혼음공", "만상신진", "절음경"]
  }
};

// 범용 정통 무협 2음절 상징어
const GENERAL_MOTIFS = [
  "벽해", "청운", "낙화", "비연", "창해", "태허", "유운", "설야",
  "적월", "은하", "고산", "추풍", "잔월", "명경", "자운", "비설",
  "백로", "현월", "청명", "성하", "운무", "단풍", "석양", "한강",
  "청풍", "유성", "월하", "백운", "적송", "현하", "벽람", "낙성"
];

// 묘리(강/유/쾌/중/변/패/환)별 상징어
const STYLE_MOTIFS = {
  강: ["파공", "벽력", "열산", "쇄악", "경천", "진악", "철벽", "강풍"],
  유: ["청류", "유수", "운수", "무형", "수월", "연파", "허정", "춘수"],
  쾌: ["섬전", "유성", "비영", "질풍", "추영", "찰나", "비연", "경홍"],
  중: ["중악", "현철", "묵철", "천균", "반석", "거암", "침강", "진산"],
  변: ["연환", "무상", "천변", "만화", "기변", "운룡", "회선", "팔풍"],
  패: ["패왕", "단혼", "천패", "파군", "광풍", "진천", "열공", "멸절"],
  환: ["미종", "환몽", "월영", "무영", "신기", "운몽", "몽환", "은영"]
};

// 속성(무/음/양/독/뢰)별 상징어
const ELEMENT_MOTIFS = {
  무: GENERAL_MOTIFS,
  음: ["현음", "한빙", "빙하", "설한", "극음", "태음", "유명", "빙설"],
  양: ["적양", "염화", "작열", "홍련", "열염", "성화", "단양", "적염"],
  독: ["만독", "벽독", "부골", "청사", "유독", "흑독", "음독", "혈독"],
  뢰: ["자뢰", "천뢰", "벽력", "섬뢰", "분뢰", "광뢰", "뇌정", "진뢰"]
};

// 금기 무공 (마공 · 사공) 전용 어휘
const FORBIDDEN_MOTIFS = {
  absorb: ["흡원", "탈기", "식기", "심연", "흑와", "만상흡", "허공식"],
  blood: ["혈해", "혈염", "적혈", "수라", "연혈", "응혈", "혈살"],
  soul: ["단혼", "섭혼", "구유", "음혼", "멸혼", "흑혼", "명부"]
};

const FORBIDDEN_SUFFIXES = {
  absorb: ["마공", "심결", "탈기경", "마전", "신공"],
  blood: ["혈공", "마결", "살경", "혈전", "마도"],
  soul: ["혼경", "마공", "음결", "멸혼결", "마전"]
};

// 개량 · 승급 시 앞에 붙는 격조 있는 수식어 (숫자·개량 절대 금지)
const ELEVATION_PREFIXES = {
  low: ["비", "청", "유", "현", "적", "운", "은", "벽"],
  mid: ["비연", "파공", "유운", "청명", "적월", "현음", "자운", "낙성"],
  peak: ["태허", "구천", "창해", "만상", "무극", "현천", "혼원", "자미"]
};

// 초식명 동사/형상 어휘
const MOVE_VERBS_BY_CATEGORY = {
  검법: ["가르다", "찌르다", "낙화", "분광", "섬영", "단류", "파공", "회선", "천뢰"],
  도법: ["양단", "횡소", "벽개", "단악", "파진", "낙월", "광풍", "일섬"],
  창법: ["관통", "회창", "룡출", "파운", "질주", "쇄갑", "성낙", "천봉"],
  "봉·곤법": ["타격", "횡격", "진지", "파쇄", "선풍", "연타", "낙뢰"],
  기문병기: ["감기", "회전", "비산", "절단", "교란", "연환", "천라"],
  권법: ["강타", "붕권", "파산", "연환", "진격", "쇄석", "폭풍"],
  장법: ["배산", "도해", "파랑", "추풍", "분운", "한빙", "열염"],
  "지·조법": ["점혈", "절맥", "파기", "분근", "착골", "섬지", "금나"],
  "각·퇴법": ["선풍", "비각", "연환", "파공", "낙영", "질풍", "쇄악"],
  내가심법: ["토납", "주천", "귀원", "응기", "정심", "화경", "통맥"],
  속성기공: ["응축", "방출", "폭발", "호체", "공명", "극화", "진동"],
  호신외공: ["부동", "반탄", "강체", "철벽", "불괴", "호심", "진악"],
  보법: ["전신", "미종", "환영", "회피", "축지", "칠성", "유보"],
  경공: ["답설", "등공", "어풍", "비영", "유운", "무영", "도강"],
  암기술: ["만천", "은침", "연발", "곡사", "추혼", "무영", "비우"],
  독공: ["산독", "침식", "부골", "독무", "응독", "청사", "절명"],
  "음공·진법": ["파혼", "진동", "섭심", "팔문", "미진", "천음", "절향"]
};

const MOVE_ENDINGS = ["식", "결", "격", "참", "파", "영", "류", "섬", "진"];

// 업적 별호(別號) 어휘
const TITLE_CATEGORY_NOUNS = {
  검법: ["검", "검객", "검선", "쾌검"],
  도법: ["도", "패도", "도객", "광도"],
  창법: ["창", "신창", "창객"],
  "봉·곤법": ["봉", "곤객", "타봉"],
  기문병기: ["기객", "선객", "편객"],
  권법: ["권", "철권", "권왕"],
  장법: ["장", "신장", "장객"],
  "지·조법": ["지", "수객", "절맥수"],
  "각·퇴법": ["각", "신퇴", "비각"],
  내가심법: ["도인", "진인", "현사"],
  속성기공: ["기공", "화신", "한객"],
  호신외공: ["철벽", "불괴", "금강"],
  보법: ["유영", "신행", "비보"],
  경공: ["비영", "어풍", "신행객"],
  암기술: ["암영", "비침", "유령"],
  독공: ["독객", "만독", "독성"],
  "음공·진법": ["음객", "진사", "금선"]
};

const TITLE_PREFIX_BY_TRIGGER = {
  duel_streak: ["무패", "승전", "백전", "비무"],
  nemesis_kill: ["복수", "단혼", "혈월", "설한"],
  life_death_break: ["불굴", "파경", "생사", "역천"],
  poison_master: ["만독", "청사", "흑독", "유독"],
  forbidden_master: ["혈해", "심연", "구유", "광마"],
  mastery_peak: ["극의", "명경", "청풍", "태허"],
  realm_peak: ["천하", "현천", "구천", "절세"]
};

const GEAR_SPECS = {
  weapon: {
    prefixes: ["현철", "한빙", "적염", "청강", "자뢰", "월영", "벽옥", "유성", "고월", "은하"],
    nouns: ["신검", "보도", "장창", "보검", "패도", "철선", "옥봉", "단검"]
  },
  armor: {
    prefixes: ["천잠", "현철", "금사", "빙잠", "벽옥", "청운", "유운", "만년"],
    nouns: ["보갑", "호심경", "내갑", "비단갑", "강갑", "영갑"]
  },
  accessory: {
    prefixes: ["청옥", "자미", "명월", "태허", "현음", "적양", "고대", "영맥"],
    nouns: ["옥패", "영주", "반지", "호부", "심인", "영옥"]
  }
};

function pick(arr) {
  return arr[Math.floor(Math.random() * arr.length)];
}

function getTierKey(rankIndex = 0) {
  const r = Number(rankIndex) || 0;
  if (r >= 5) return "peak";
  if (r >= 3) return "mid";
  return "low";
}

function getUsedSet(usedNames) {
  if (!usedNames) return new Set();
  if (usedNames instanceof Set) return usedNames;
  if (Array.isArray(usedNames)) return new Set(usedNames);
  if (typeof usedNames === "object" && usedNames.martialArts) {
    return new Set(Object.values(usedNames.martialArts).map((a) => a?.name).filter(Boolean));
  }
  return new Set();
}

function cleanKeywordList(keywords) {
  if (!Array.isArray(keywords)) return [];
  return keywords
    .map((k) => String(k || "").trim())
    .filter((k) => {
      if (k.length < 1 || k.length > 5) return false;
      if (META_KEYWORDS.has(k)) return false;
      if (BANNED_ART_WORDS.some((w) => k.includes(w))) return false;
      if (/\d/.test(k)) return false;
      return true;
    });
}

// 금지어·숫자식 제거 정제기
export function sanitizeArtName(rawName, fallback = "청운심결") {
  let s = String(rawName || "").trim();
  s = s.replace(/\s+/g, "");
  s = s.replace(/^(개량|신|진개량|개조)+/g, "");
  s = s.replace(/(입문|기초|독존)/g, "");
  s = s.replace(/\d+식$/g, "");
  s = s.replace(/\(초고\)$/g, "").trim();
  if (s.length < 2) return fallback;
  return s.slice(0, 12);
}

// 기존 무공명에서 계승할 핵심 상징 뿌리(2글자 우선) 추출
export function extractArtRoot(artName) {
  let clean = sanitizeArtName(artName, "");
  // 모든 카테고리 접미사 긴 것부터 제거
  const allSuffixes = Object.values(CATEGORY_SUFFIXES)
    .flatMap((t) => [...t.low, ...t.mid, ...t.peak])
    .concat(["심법", "검법", "도법", "창법", "장법", "권법", "보법", "기공", "마공", "신공", "진경", "보전", "심결", "결", "경", "법"])
    .sort((a, b) => b.length - a.length);

  for (const suf of allSuffixes) {
    if (clean.endsWith(suf) && clean.length - suf.length >= 2) {
      clean = clean.slice(0, clean.length - suf.length);
      break;
    }
  }

  // "은기" 같은 2글자 중 끝이 "기"면 한 글자 버리지 않고 보정
  if (clean.length >= 4) {
    return clean.slice(0, 2);
  }
  if (clean.length === 2 || clean.length === 3) {
    return clean.slice(0, 2);
  }
  return "";
}

function getSuffixPool(category, rankIndex, isForbidden, forbiddenType) {
  if (isForbidden) {
    return FORBIDDEN_SUFFIXES[forbiddenType] || FORBIDDEN_SUFFIXES.blood;
  }
  const spec = CATEGORY_SUFFIXES[category] || CATEGORY_SUFFIXES["검법"];
  const tierKey = getTierKey(rankIndex);
  return spec[tierKey] || spec.low;
}

function pickMotif({ styleTag, element, isForbidden, forbiddenType, pool }) {
  if (isForbidden) {
    const fPool = FORBIDDEN_MOTIFS[forbiddenType] || FORBIDDEN_MOTIFS.blood;
    return pick(fPool);
  }

  const r = Math.random();
  if (element && element !== "무" && ELEMENT_MOTIFS[element] && r < 0.45) {
    return pick(ELEMENT_MOTIFS[element]);
  }
  if (styleTag && STYLE_MOTIFS[styleTag] && r < 0.78) {
    return pick(STYLE_MOTIFS[styleTag]);
  }
  if (pool?.sectPrefixes?.length && pool?.sectCores?.length && Math.random() < 0.35) {
    return `${pick(pool.sectPrefixes)}${pick(pool.sectCores)}`;
  }
  return pick(GENERAL_MOTIFS);
}

// =========================================================
// 1. 1세대 신규 · 초기 무공 작명 (17계열 · 묘리 · 속성 · 마공 대응)
// =========================================================
export function generateMartialArtName(options = {}) {
  const {
    category = "검법",
    styleTag = "강",
    element = "무",
    rankIndex = 0,
    keywords = [],
    isForbidden = false,
    forbiddenType = "blood",
    pool = null,
    usedNames = null
  } = options;

  const used = getUsedSet(usedNames);
  const cleanKw = cleanKeywordList(keywords);
  const suffixes = getSuffixPool(category, rankIndex, isForbidden, forbiddenType);

  for (let attempt = 0; attempt < 24; attempt++) {
    let prefix = "";
    if (cleanKw.length > 0 && attempt < 10) {
      const kw = cleanKw[attempt % cleanKw.length];
      prefix = kw.length === 1 ? `${kw}${pick(pool?.sectCores || ["운", "월", "풍", "현", "영"])}` : kw.slice(0, 3);
    } else {
      prefix = pickMotif({ styleTag, element, isForbidden, forbiddenType, pool });
    }

    const suf = pick(suffixes);
    // 중복 음절 방지 (예: 벽해 + 해검 -> 방지)
    if (prefix.endsWith(suf.slice(0, 1))) continue;

    const candidate = `${prefix}${suf}`;
    if (candidate.length >= 3 && candidate.length <= 8 && !used.has(candidate)) {
      return candidate;
    }
  }

  const fallback = `${pick(GENERAL_MOTIFS)}${pick(suffixes)}`;
  if (!used.has(fallback)) return fallback;
  return `${pick(ELEVATION_PREFIXES.mid)}${pick(suffixes)}`;
}

// =========================================================
// 2. 개량(진화) 무공 작명 — 원본 상징어 계승 + 고품격 변주
//    (예: 벽해검결 -> 비연벽해검 -> 창해무극검강)
// =========================================================
export function generateEvolvedArtName(options = {}) {
  const {
    parentArt,
    styleTag,
    element,
    rankIndex,
    generation = 2,
    keywords = [],
    pool = null,
    usedNames = null
  } = options;

  const used = getUsedSet(usedNames);
  const category = parentArt?.category || "검법";
  const effStyle = styleTag || parentArt?.styleTag || "강";
  const effElem = element || parentArt?.element || "무";
  const effRank = Number.isFinite(rankIndex) ? rankIndex : parentArt?.rankIndex || 1;
  const isForbidden = Boolean(parentArt?.isForbidden);
  const forbiddenType = parentArt?.forbiddenType || "blood";

  const root = extractArtRoot(parentArt?.name || "");
  const cleanKw = cleanKeywordList(keywords);
  const suffixes = getSuffixPool(category, effRank, isForbidden, forbiddenType);
  const tierKey = getTierKey(effRank);
  const elevPool = ELEVATION_PREFIXES[generation >= 3 ? "peak" : tierKey] || ELEVATION_PREFIXES.mid;

  for (let attempt = 0; attempt < 28; attempt++) {
    const suf = pick(suffixes);
    let candidate = "";

    if (cleanKw.length > 0 && root && attempt < 8) {
      // 사용자 키워드 + 원본 상징어 계승 + 접미사
      const kw = cleanKw[attempt % cleanKw.length].slice(0, 2);
      const shortSuf = suf.length > 2 ? suf.slice(-2) : suf;
      candidate = attempt % 2 === 0 ? `${kw}${root}${shortSuf}` : `${root}${kw}${shortSuf}`;
    } else if (root && attempt < 18) {
      // 원본 상징어 계승 + 새 묘리/격상 수식어
      const mod = attempt < 10 ? pickMotif({ styleTag: effStyle, element: effElem, isForbidden, forbiddenType, pool }) : pick(elevPool);
      if (mod === root) continue;
      if (mod.length === 1) {
        candidate = `${mod}${root}${suf}`;
      } else {
        // 6자 이내로 정돈 (예: 비연 + 벽해 + 검 -> 비연벽해검, 태허 + 현음 + 진경 -> 태허현음경)
        const compactSuf = suf.length >= 2 && (mod.length + root.length + suf.length) > 6 ? suf.slice(-1) : suf;
        candidate = `${mod}${root}${compactSuf}`;
      }
    } else {
      // 3세대 이상 완전 탈태환골 명칭
      const mod = pick(elevPool);
      const motif = pickMotif({ styleTag: effStyle, element: effElem, isForbidden, forbiddenType, pool });
      if (mod === motif) continue;
      candidate = mod.length === 1 ? `${mod}${motif}${suf}` : `${motif}${suf}`;
    }

    candidate = sanitizeArtName(candidate, "");
    if (
      candidate.length >= 3 &&
      candidate.length <= 7 &&
      candidate !== parentArt?.name &&
      !used.has(candidate)
    ) {
      return candidate;
    }
  }

  return generateMartialArtName({
    category,
    styleTag: effStyle,
    element: effElem,
    rankIndex: effRank,
    keywords: cleanKw,
    isForbidden,
    forbiddenType,
    pool,
    usedNames: used
  });
}

// =========================================================
// 3. 분파 노선 분화 무공 작명 — 원류 뿌리 계승 + 분파 방향성 각인
// =========================================================
export function generateSchismArtName(options = {}) {
  const {
    parentArt,
    doctrine,
    category,
    rankIndex,
    pool = null,
    usedNames = null
  } = options;

  const targetCat = category || parentArt?.category || "검법";
  const targetStyle = doctrine?.style || parentArt?.styleTag || "변";
  const targetElem = doctrine?.element || parentArt?.element || "무";
  const used = getUsedSet(usedNames);

  return generateEvolvedArtName({
    parentArt: { ...parentArt, category: targetCat },
    styleTag: targetStyle,
    element: targetElem,
    rankIndex: Number.isFinite(rankIndex) ? rankIndex : parentArt?.rankIndex || 1,
    generation: (parentArt?.evolution?.generation || 1) + 1,
    keywords: [],
    pool,
    usedNames: used
  });
}

// =========================================================
// 4. 초식명(招式名) 3~4개 자동 생성
// =========================================================
export function generateArtMoves(options = {}) {
  const {
    artName = "",
    category = "검법",
    styleTag = "강",
    element = "무",
    keywords = [],
    isForbidden = false,
    forbiddenType = "blood",
    count = 3
  } = options;

  const root = extractArtRoot(artName) || pick(GENERAL_MOTIFS);
  const verbs = MOVE_VERBS_BY_CATEGORY[category] || MOVE_VERBS_BY_CATEGORY["검법"];
  const cleanKw = cleanKeywordList(keywords);
  const motifPool = isForbidden
    ? (FORBIDDEN_MOTIFS[forbiddenType] || FORBIDDEN_MOTIFS.blood)
    : element !== "무" && ELEMENT_MOTIFS[element]
      ? ELEMENT_MOTIFS[element]
      : STYLE_MOTIFS[styleTag] || GENERAL_MOTIFS;

  const moves = [];
  const used = new Set();

  for (let i = 0; i < count * 4 && moves.length < count; i++) {
    const v = verbs[i % verbs.length];
    let name = "";
    if (i === 0) {
      name = `${root}${v}`;
    } else if (i === 1 && cleanKw.length > 0) {
      name = `${cleanKw[0].slice(0, 2)}${v}`;
    } else {
      const m = pick(motifPool);
      const end = pick(MOVE_ENDINGS);
      name = Math.random() < 0.65 ? `${m}${v}` : `${m}${root.slice(0, 1)}${end}`;
    }
    name = name.replace(/\s+/g, "").slice(0, 6);
    if (name.length >= 3 && !used.has(name)) {
      used.add(name);
      moves.push(name);
    }
  }

  while (moves.length < count) {
    moves.push(`${pick(GENERAL_MOTIFS)}${pick(MOVE_ENDINGS)}`);
  }
  return moves;
}

// =========================================================
// 5. 업적 기반 강호 별호(別號) 자동 생성
// =========================================================
export function generateJianghuTitle(options = {}) {
  const {
    art = null,
    constitution = null,
    achievementType = "duel_streak",
    usedTitles = null
  } = options;

  const used = usedTitles instanceof Set ? usedTitles : new Set(Array.isArray(usedTitles) ? usedTitles : []);
  const category = art?.category || "검법";
  const nouns = TITLE_CATEGORY_NOUNS[category] || TITLE_CATEGORY_NOUNS["검법"];
  const triggerPrefixes = TITLE_PREFIX_BY_TRIGGER[achievementType] || TITLE_PREFIX_BY_TRIGGER.duel_streak;

  const artRoot = art ? extractArtRoot(art.name) : "";
  const styleMotifs = art?.styleTag && STYLE_MOTIFS[art.styleTag] ? STYLE_MOTIFS[art.styleTag] : GENERAL_MOTIFS;
  const elemMotifs = art?.element && art.element !== "무" && ELEMENT_MOTIFS[art.element] ? ELEMENT_MOTIFS[art.element] : null;

  const conPrefixMap = {
    yin_block: ["구음", "한빙", "현음"],
    yang_block: ["순양", "적염", "화양"],
    poison_body: ["만독", "천독", "독성"],
    martial_body: ["천무", "무성", "파천"],
    weapon_heart: ["검심", "신병", "일검"],
    killing_star: ["천살", "혈야", "단혼"],
    spirit_eye: ["영안", "명경", "간파"]
  };
  const conPrefixes = constitution?.id ? conPrefixMap[constitution.id] || null : null;

  for (let i = 0; i < 20; i++) {
    let prefix = "";
    if (i < 4 && artRoot && artRoot.length === 2) prefix = artRoot;
    else if (i < 8 && conPrefixes) prefix = pick(conPrefixes);
    else if (i < 12 && elemMotifs) prefix = pick(elemMotifs);
    else if (i < 16) prefix = pick(triggerPrefixes);
    else prefix = pick(styleMotifs);

    const noun = pick(nouns);
    if (prefix.endsWith(noun.slice(0, 1))) continue;
    const title = `${prefix}${noun}`.slice(0, 6);
    if (title.length >= 3 && !used.has(title)) {
      return title;
    }
  }

  return `${pick(triggerPrefixes)}${pick(nouns)}`.slice(0, 6);
}

// =========================================================
// 6. 강호 경매장 개인 장착 신병 · 보갑 · 영물 작명
// =========================================================
export function generatePersonalGearName(options = {}) {
  const {
    gearType = "weapon",
    element = "무",
    usedNames = null
  } = options;

  const used = getUsedSet(usedNames);
  const spec = GEAR_SPECS[gearType] || GEAR_SPECS.weapon;
  const elemPool = element !== "무" && ELEMENT_MOTIFS[element] ? ELEMENT_MOTIFS[element] : spec.prefixes;

  for (let i = 0; i < 16; i++) {
    const pre = i < 8 ? pick(elemPool) : pick(spec.prefixes);
    const noun = pick(spec.nouns);
    const name = `${pre}${noun}`;
    if (!used.has(name)) return name;
  }

  return `${pick(spec.prefixes)}${pick(spec.nouns)}`;
}
