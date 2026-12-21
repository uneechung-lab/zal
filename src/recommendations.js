// src/recommendations.js
// 「오늘 뭐 먹지? v2」 직원 영수증 기반 권역별 맛집 추천 및 정제 모듈

export const SELECTED_AREA_STORAGE_KEY = "zal_menu_selected_area";
export const MENU_UPGRADE_POPUP_STORAGE_KEY = "zal_popup_menu_v2_1218_dismissed";
export const YEOUIDO_ONLY_CUTOFF_DATE = "2026-06-15";

/**
 * 2026-06-15 이전 영수증 날짜 여부 판별 (해당 기간 영수증은 전부 여의도 근무자)
 */
export function isBeforeYeouidoCutoff(dateStr) {
  if (!dateStr) return false;
  let s = String(dateStr).trim().replace(/\./g, "-").replace(/\//g, "-");
  if (/^\d{2}-\d{2}-\d{2}/.test(s)) s = `20${s}`;
  const m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (!m) return false;
  const normalized = `${m[1]}-${m[2].padStart(2, "0")}-${m[3].padStart(2, "0")}`;
  return normalized < YEOUIDO_ONLY_CUTOFF_DATE;
}

/**
 * 「오늘 뭐 먹지?」 업그레이드 공지 팝업 노출 기간(2026.12.18 ~ 2026.12.31) 여부 판별
 */
export function isMenuUpgradePopupActive(now = new Date()) {
  const y = now.getFullYear();
  const m = now.getMonth() + 1;
  const d = now.getDate();
  return y === 2026 && m === 12 && d >= 18;
}

export const FILTER_CATEGORIES = [
  { key: "전체", label: "전체" },
  { key: "한식", label: "한식" },
  { key: "일식", label: "일식" },
  { key: "중식", label: "중식" },
  { key: "양식", label: "양식·버거" },
  { key: "분식", label: "분식" },
  { key: "가볍게", label: "베이커리" },
  { key: "under12k", label: "₩12,000 이하" }
];

const EXCLUDED_CATEGORIES = new Set([
  "편의점",
  "병원",
  "구독 서비스",
  "구독",
  "약국",
  "마트",
  "슈퍼마켓",
  "식품",
  "미분류",
  ""
]);

const EXCLUDED_STORE_PATTERNS = [
  /^gs25/i,
  /^cu(\s|$)/i,
  /세븐일레븐|7-?eleven/i,
  /이마트24|emart24/i,
  /미니스톱|ministop/i,
  /지에스리테일|gs리테일/i,
  /b\.?g\.?f\.?리테일/i,
  /claude\.ai|openai|chatgpt|cursor|subscription/i,
  /병원|의원|약국|치과|한의원/,
  /오티디코퍼레이션|otd\s*corp|디스트릭트\s*엠|district\s*m/i,
  /^매장$/
];

const CATEGORY_EMOJI = {
  "한식": "🍲",
  "일식": "🍱",
  "중식": "🥟",
  "양식": "🍔",
  "분식": "🍜",
  "가볍게": "🥐",
  "일반음식점": "🍽️"
};

/**
 * 상호명에서 법인 표기 제거 및 표시용 정리
 */
export function cleanStoreDisplayName(rawName) {
  if (!rawName) return "";
  return String(rawName)
    .replace(/^\s*(\(주\)|주식회사|\(유\)|유한회사|\(재\)|재단법인|\(사\)|사단법인)\s*/gi, "")
    .replace(/\s*(\(주\)|주식회사|\(유\)|유한회사)\s*/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * 상호명 비교용 정규화 키 생성
 */
export function normalizeStoreKey(rawName) {
  return cleanStoreDisplayName(rawName)
    .replace(/[^\p{L}\p{N}]/gu, "")
    .toLowerCase();
}

/**
 * 원시 카테고리를 추천 필터용 표준 카테고리로 정규화
 */
export function normalizeMealCategory(rawCategory, storeName = "") {
  const c = (rawCategory || "").trim();
  const s = (storeName || "").trim();

  if (EXCLUDED_CATEGORIES.has(c)) return null;
  if (EXCLUDED_STORE_PATTERNS.some(re => re.test(s))) return null;

  // 상호명 기준 명확한 카테고리 보정 (OCR 오분류 방지)
  if (/밀피유/.test(s)) return "양식";

  if (c === "한식" || c === "일반한식" || c === "샤브샤브") return "한식";
  if (c === "일식" || c === "돈까스") return "일식";
  if (c === "중식") return "중식";
  if (c === "양식" || c === "서양음식" || c === "패스트푸드") return "양식";
  if (c === "분식") return "분식";
  if (
    c === "카페" ||
    c === "카페/디저트" ||
    c === "카페/음식점" ||
    c === "베이커리" ||
    c === "제과점" ||
    c === "제과점/아이스크림점" ||
    c === "커피전문점"
  ) {
    return "가볍게";
  }
  if (c === "일반음식점" || c === "음식점") {
    // 상호명으로 힌트가 있으면 보조 분류
    if (/초밥|스시|라멘|돈까스|돈카츠|소바|우동|카츠|가츠|기소야|백소정|코코이찌방야/.test(s)) return "일식";
    if (/짜장|짬뽕|마라|중화|차이나|탕수육|딤섬/.test(s)) return "중식";
    if (/버거|피자|파스타|샐러드|샐러디|포케|보울|샌드위치|타코|브런치|스테이크|써브웨이/.test(s)) return "양식";
    if (/김밥|떡볶이|분식|만두|라면/.test(s)) return "분식";
    if (/베이커리|베이글|빵|카페|커피|스타벅스|투썸|이디야|메가커피/.test(s)) return "가볍게";
    if (/국밥|순대|순두부|감자탕|김치찌개|부대찌개|보쌈|설렁탕|해장국|삼겹|갈비|칼국수|수제비|비빔밥|백반|한식|식당|덮밥|짜글이|볶음|냉면|쌈밥|미나리/.test(s)) return "한식";
    return "일반음식점";
  }

  return "일반음식점";
}

export function getCategoryEmoji(category) {
  return CATEGORY_EMOJI[category] || "🍽️";
}

/**
 * 상호명과 카테고리에 가장 어울리는 음식 이모지 반환
 */
export function getFoodEmoji(storeName = "", category = "") {
  const s = String(storeName || "");
  if (/칼국수|수제비|국수|라면|라멘|우동|소바|냉면|쌀국수|멘츠루|짜장|짬뽕/.test(s)) return "🍜";
  if (/초밥|스시|회/.test(s)) return "🍣";
  if (/돈까스|돈카츠|카츠|가츠|밀피유|기소야|백소정|코코이찌방야|카레/.test(s)) return "🍱";
  if (/버거|패티|맥도날드|롯데리아|버거킹/.test(s)) return "🍔";
  if (/샐러드|샐러디|포케|보울|다이어트|프로티너|프레퍼스|르베지왕/.test(s)) return "🥗";
  if (/피자|파스타/.test(s)) return "🍝";
  if (/샌드위치|써브웨이|에그드랍|토스트/.test(s)) return "🥪";
  if (/베이글|베이커리|빵|제과/.test(s)) return "🥐";
  if (/카페|커피|스타벅스|투썸|이디야|메가/.test(s)) return "☕";
  if (/김밥|떡볶이|분식/.test(s)) return "🍙";
  if (/삼겹|갈비|고기|보쌈|화포식당|스테이크|돈감|돈가스/.test(s)) return "🥩";
  if (/만두|중화|차이나|딤섬|탕수육/.test(s)) return "🥟";
  if (/치킨|닭/.test(s)) return "🍗";
  if (/국밥|순대|순두부|감자탕|김치찌개|부대찌개|설렁탕|해장국|찌개|짜글이|덮밥/.test(s)) return "🍲";
  return getCategoryEmoji(category);
}

/**
 * 주소 또는 상호명 텍스트에서 대표 권역명 추론 (OCR 보조/폴백)
 */
export function inferAreaFromText(address = "", storeName = "") {
  const text = `${address || ""} ${storeName || ""}`.trim();
  if (!text) return null;

  const rules = [
    [/여의도|여의대로|국제금융로|의사당대로|전경련|한경련|fki|ifc|더현대|하나증권|하나대투|한화금융|국회의사당|샛강|디스트릭트\s*y|디스트릭트\s*와이|district\s*y/i, "여의도"],
    [/서울대입구|봉천동|관악로|남부순환로.*관악|샤로수길|낙성대/i, "서울대입구"],
    [/을지로|명동|충무로|삼일대로|센터원|디스트릭트\s*엠|district\s*m|명동성당/i, "을지로·명동"],
    [/광화문|종각|종로|청계천|시청역|태평로|무교동|서린동/i, "광화문·종로"],
    [/판교|삼평동|백현동|대왕판교로|sk\s*c&c|skc&c/i, "판교"],
    [/공덕|마포대|도화동|마포역|용강동/i, "마포·공덕"],
    [/상암|디지털미디어시티|dmc|월드컵북로/i, "상암"],
    [/가산디지털|가산동|구로디지털|구로동/i, "가산·구로"],
    [/강남역|역삼|테헤란로|선릉|삼성동|코엑스|논현/i, "강남·역삼"],
    [/서초|교대|양재/i, "서초·교대"],
    [/성수|서울숲|뚝섬/i, "성수"],
    [/잠실|송파|석촌|방이동/i, "잠실"],
    [/용산|신용산|삼각지|한강대로/i, "용산"],
    [/홍대|합정|연남|망원|서교동/i, "홍대·합정"],
    [/신길/i, "여의도"]
  ];

  for (const [re, area] of rules) {
    if (re.test(text)) return area;
  }
  return null;
}

/**
 * OCR에서 반환된 area 문자열 정리
 */
export function normalizeAreaName(rawArea, address = "", storeName = "") {
  const cleaned = (rawArea || "").trim();
  if (cleaned && cleaned !== "미분류" && cleaned !== "기타" && cleaned !== "알수없음" && cleaned !== "없음") {
    // 흔한 변형 통일
    if (/^여의도/.test(cleaned)) return "여의도";
    if (/^서울대입구/.test(cleaned)) return "서울대입구";
    if (/을지로|명동/.test(cleaned)) return "을지로·명동";
    if (/광화문|종로|종각/.test(cleaned)) return "광화문·종로";
    if (/^판교/.test(cleaned)) return "판교";
    if (/마포|공덕/.test(cleaned)) return "마포·공덕";
    if (/강남|역삼|선릉/.test(cleaned)) return "강남·역삼";
    if (/가산|구로/.test(cleaned)) return "가산·구로";
    return cleaned;
  }
  return inferAreaFromText(address, storeName);
}

/**
 * 유사한 OCR 오타(예: 스테이이영 vs 스테이영, 매운순대가 vs 매운순대갸) 판별용 간단 편집거리
 */
function levenshtein(a, b) {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  if (Math.abs(a.length - b.length) > 1) return 2;

  const dp = Array.from({ length: a.length + 1 }, (_, i) => i);
  for (let j = 1; j <= b.length; j++) {
    let prev = dp[0];
    dp[0] = j;
    for (let i = 1; i <= a.length; i++) {
      const temp = dp[i];
      dp[i] = a[i - 1] === b[j - 1]
        ? prev
        : Math.min(prev, dp[i], dp[i - 1]) + 1;
      prev = temp;
    }
  }
  return dp[a.length];
}

/**
 * 집계된 식당 목록에서 비식당 제외 + 유사 오타 상호명 병합
 */
export function cleanAndMergeRestaurants(rawRows) {
  if (!Array.isArray(rawRows)) return [];

  const filtered = [];
  for (const row of rawRows) {
    const rawName = row.display_name || row.store_name || "";
    const displayName = cleanStoreDisplayName(rawName);
    if (!displayName) continue;

    const category = normalizeMealCategory(row.category, displayName);
    if (!category) continue;

    const key = normalizeStoreKey(displayName);
    if (!key) continue;

    filtered.push({
      store_area: row.store_area,
      store_key: key,
      display_name: displayName,
      category,
      visit_count: Number(row.visit_count || 0),
      unique_visitors: Number(row.unique_visitors || 1),
      recent_90d_count: Number(row.recent_90d_count || 0),
      avg_amount: Number(row.avg_amount || 0),
      last_visited: row.last_visited || ""
    });
  }

  // 방문 횟수 많은 순으로 정렬해 대표 상호명을 기준으로 유사 오타 병합
  filtered.sort((a, b) => b.visit_count - a.visit_count);
  const merged = [];

  for (const item of filtered) {
    const target = merged.find(m => {
      if (m.store_area !== item.store_area) return false;
      if (m.store_key === item.store_key) return true;
      // 4글자 이상 상호명에서 1글자 이하 OCR 오타(예: 스테이이영/스테이영, 패티바이번/패티바이븐) 병합
      if (m.store_key.length >= 4 && item.store_key.length >= 4) {
        return levenshtein(m.store_key, item.store_key) <= 1;
      }
      return false;
    });

    if (target) {
      const totalVisits = target.visit_count + item.visit_count;
      target.avg_amount = totalVisits > 0
        ? Math.round((target.avg_amount * target.visit_count + item.avg_amount * item.visit_count) / totalVisits)
        : target.avg_amount;
      target.visit_count = totalVisits;
      target.recent_90d_count += item.recent_90d_count;
      target.unique_visitors = Math.max(target.unique_visitors, item.unique_visitors);
      if (item.last_visited > target.last_visited) target.last_visited = item.last_visited;
      if (target.category === "일반음식점" && item.category !== "일반음식점") {
        target.category = item.category;
      }
    } else {
      merged.push({ ...item });
    }
  }

  return merged;
}

/**
 * 활성 권역 목록 생성 (최근 6개월 내 영수증 5건 이상 또는 식당 2곳 이상인 권역 자동 승격)
 */
export function buildActiveAreas(areaStatsRows, mergedRestaurants) {
  const validStoreCountByArea = {};
  for (const r of mergedRestaurants) {
    validStoreCountByArea[r.store_area] = (validStoreCountByArea[r.store_area] || 0) + 1;
  }

  const areas = (areaStatsRows || [])
    .filter(a => {
      if (!a.store_area || a.store_area === "미분류" || a.store_area === "기타") return false;
      const validStores = validStoreCountByArea[a.store_area] || 0;
      if (validStores === 0) return false;
      const recent6m = Number(a.recent_6m_count || 0);
      return recent6m >= 5;
    })
    .map(a => ({
      area: a.store_area,
      activeUsers: Number(a.active_users || a.total_users || 1),
      recent3mCount: Number(a.recent_3m_count || 0),
      recent6mCount: Number(a.recent_6m_count || 0),
      totalCount: Number(a.total_count || 0),
      storeCount: validStoreCountByArea[a.store_area] || 0
    }))
    .sort((a, b) => b.recent3mCount - a.recent3mCount || b.totalCount - a.totalCount);

  return areas;
}

/**
 * 사용자의 최근 영수증에서 가장 많이 방문한 기본 권역 추정
 */
export function detectDefaultArea(userSubs, activeAreas) {
  const activeSet = new Set(activeAreas.map(a => a.area));

  try {
    const saved = localStorage.getItem(SELECTED_AREA_STORAGE_KEY);
    if (saved && (saved === "전체" || activeSet.has(saved))) {
      return saved;
    }
  } catch {}

  if (Array.isArray(userSubs) && userSubs.length > 0) {
    const counts = {};
    for (const s of userSubs.slice(0, 30)) {
      const area = normalizeAreaName(s.store_area, s.store_address, s.store_name);
      if (area && activeSet.has(area)) {
        counts[area] = (counts[area] || 0) + 1;
      }
    }
    const best = Object.entries(counts).sort((a, b) => b[1] - a[1])[0];
    if (best) return best[0];
  }

  return activeAreas[0]?.area || "전체";
}

/**
 * 권역 규모별 탄력 추천 점수 계산 및 후보군 반환
 * - 대규모 권역(활동 직원 4명 이상): 2명 이상 방문한 검증 맛집 우선
 * - 소규모 파견지(활동 직원 1~3명): 1명이라도 2회 이상 재방문한 단골집 포함
 */
export function getRankedRestaurants({
  restaurants,
  areaInfoMap,
  selectedArea,
  categoryFilter = "전체"
}) {
  let list = restaurants.filter(r => {
    if (selectedArea && selectedArea !== "전체" && r.store_area !== selectedArea) {
      return false;
    }
    if (categoryFilter === "under12k") {
      return r.avg_amount > 0 && r.avg_amount <= 12000;
    }
    if (categoryFilter && categoryFilter !== "전체") {
      return r.category === categoryFilter;
    }
    // 기본 '전체'에서는 카페·베이커리 단독은 가급적 식사류 우선(단, 식사류가 너무 적으면 포함)
    return true;
  });

  if (categoryFilter === "전체") {
    const mealOnly = list.filter(r => r.category !== "가볍게");
    if (mealOnly.length >= 3) {
      list = mealOnly;
    }
  }

  const areaInfo = selectedArea && selectedArea !== "전체" ? areaInfoMap[selectedArea] : null;
  const isLargeHub = !areaInfo || areaInfo.activeUsers >= 4;

  // 탄력 풀 필터링 (결과가 너무 적으면 단계적 완화)
  let pool = list;
  if (isLargeHub) {
    const multiVisitor = list.filter(r => r.unique_visitors >= 2);
    if (multiVisitor.length >= 3) {
      pool = multiVisitor;
    } else {
      const repeatVisited = list.filter(r => r.visit_count >= 2);
      if (repeatVisited.length >= 3) pool = repeatVisited;
    }
  } else {
    const repeatVisited = list.filter(r => r.visit_count >= 2);
    if (repeatVisited.length >= 2) {
      pool = repeatVisited;
    }
  }

  // 종합 점수 계산 (방문자 수 + 최근 90일 인기도 + 누적 방문)
  const scored = pool.map(r => {
    const score = (r.unique_visitors * 4) + (r.recent_90d_count * 2) + r.visit_count;
    return {
      ...r,
      score,
      isSmallHub: !isLargeHub
    };
  });

  scored.sort((a, b) => b.score - a.score || b.visit_count - a.visit_count);
  return scored;
}

/**
 * 선택한 권역·필터에 해당하는 전체 식당 목록을 인기순으로 반환
 * - 상위권은 추천 검증 풀(getRankedRestaurants) 순서를 유지하고,
 *   그 아래로 해당 권역의 나머지 식당을 종합 점수순으로 이어서 노출
 */
export function getAllRankedRestaurants({
  restaurants,
  areaInfoMap,
  selectedArea,
  categoryFilter = "전체"
}) {
  const areaInfo = selectedArea && selectedArea !== "전체" ? areaInfoMap[selectedArea] : null;
  const isLargeHub = !areaInfo || areaInfo.activeUsers >= 4;

  const primary = getRankedRestaurants({
    restaurants,
    areaInfoMap,
    selectedArea,
    categoryFilter
  });

  const primaryKeys = new Set(primary.map(r => `${r.store_area}::${r.store_key}`));

  const rest = restaurants
    .filter(r => {
      if (selectedArea && selectedArea !== "전체" && r.store_area !== selectedArea) {
        return false;
      }
      if (categoryFilter === "under12k") {
        if (!(r.avg_amount > 0 && r.avg_amount <= 12000)) return false;
      } else if (categoryFilter && categoryFilter !== "전체") {
        if (r.category !== categoryFilter) return false;
      }
      return !primaryKeys.has(`${r.store_area}::${r.store_key}`);
    })
    .map(r => {
      const score = (r.unique_visitors * 4) + (r.recent_90d_count * 2) + r.visit_count;
      return {
        ...r,
        score,
        isSmallHub: !isLargeHub
      };
    });

  rest.sort((a, b) => {
    if (categoryFilter === "전체") {
      const aLight = a.category === "가볍게" ? 1 : 0;
      const bLight = b.category === "가볍게" ? 1 : 0;
      if (aLight !== bLight) return aLight - bLight;
    }
    return (
      b.score - a.score ||
      b.visit_count - a.visit_count ||
      String(b.last_visited || "").localeCompare(String(a.last_visited || ""))
    );
  });

  return [...primary, ...rest];
}

/**
 * 내가 최근 7일 내 방문한 식당 정규화 키 Set 추출
 */
export function getRecentUserStoreKeys(userSubs, days = 7) {
  const keys = new Set();
  if (!Array.isArray(userSubs)) return keys;
  const cutoff = new Date();
  cutoff.setDate(cutoff.getDate() - days);

  for (const s of userSubs) {
    if (!s.date || !s.store_name) continue;
    const d = new Date(s.date);
    if (!isNaN(d.getTime()) && d >= cutoff) {
      const k = normalizeStoreKey(s.store_name);
      if (k) keys.add(k);
    }
  }
  return keys;
}

/**
 * 식당 고유 식별 키 생성 (권역 + 정규화 상호명)
 */
export function getRestaurantId(r) {
  if (!r) return null;
  return `${r.store_area || ""}::${r.store_key || ""}`;
}

/**
 * 랜덤 식당 1곳 추천 (직전 추천, 이미 추천된 식당, 최근 7일 방문 식당 우선 회피)
 * - uniform: true 시 후보군 전체에서 균등 랜덤 선택 (전체 식당 순환 추천용)
 * - uniform: false 시 후보군 전체에서 점수 가중치 기반 랜덤 선택
 */
export function pickSmartRestaurant(
  rankedList,
  { excludeKey = null, excludeKeys = new Set(), recentKeys = new Set(), uniform = false } = {}
) {
  if (!rankedList || rankedList.length === 0) return null;
  if (rankedList.length === 1) return rankedList[0];

  const isExcludedSingle = (r) => {
    if (!excludeKey) return false;
    return r.store_key === excludeKey || getRestaurantId(r) === excludeKey;
  };
  const isExcludedSet = (r) => {
    if (!excludeKeys || excludeKeys.size === 0) return false;
    return excludeKeys.has(getRestaurantId(r)) || excludeKeys.has(r.store_key);
  };

  // 1순위: 직전 추천 제외 + 이미 추천한 식당 제외 + 내가 최근 7일 내 방문한 곳 제외
  let candidates = rankedList.filter(
    (r) => !isExcludedSingle(r) && !isExcludedSet(r) && !recentKeys.has(r.store_key)
  );
  // 2순위: 직전 추천 제외 + 이미 추천한 식당 제외
  if (candidates.length === 0) {
    candidates = rankedList.filter((r) => !isExcludedSingle(r) && !isExcludedSet(r));
  }
  // 3순위: 한 바퀴 모두 추천한 경우 직전 추천만 제외하고 전체에서 다시 선택
  if (candidates.length === 0) {
    candidates = rankedList.filter((r) => !isExcludedSingle(r));
  }
  if (candidates.length === 0) {
    candidates = rankedList;
  }

  if (uniform) {
    return candidates[Math.floor(Math.random() * candidates.length)];
  }

  // 전체 후보군에서 점수 기반 가중 랜덤 선택
  const weights = candidates.map((r) => Math.pow(Math.max(1, r.score || 1), 0.75));
  const totalWeight = weights.reduce((a, b) => a + b, 0);

  let rand = Math.random() * totalWeight;
  for (let i = 0; i < candidates.length; i++) {
    rand -= weights[i];
    if (rand <= 0) return candidates[i];
  }
  return candidates[0];
}

/**
 * 카드에 표시할 소셜 프루프 문구 생성
 */
export function formatRestaurantBadge(r) {
  if (!r) return "";
  const areaPrefix = r.store_area ? `${r.store_area} ` : "";
  if (r.unique_visitors >= 2) {
    return `${areaPrefix}직원 ${r.unique_visitors}명이 ${r.visit_count}번 찾은 맛집`;
  }
  if (r.visit_count >= 2) {
    return `${areaPrefix}동료가 ${r.visit_count}번 찾은 단골집`;
  }
  return `${areaPrefix}동료가 방문한 식당`;
}
