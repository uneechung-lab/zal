import { useState, useEffect, useMemo, useRef } from "react";
import {
  SELECTED_AREA_STORAGE_KEY,
  detectDefaultArea,
  getRankedRestaurants,
  getAllRankedRestaurants,
  getRecentUserStoreKeys,
  pickSmartRestaurant,
  getFoodEmoji
} from "../recommendations";

const BG = "#FFFBF0";
const INITIAL_VISIBLE_COUNT = 10;
const LOAD_MORE_STEP = 5;

const CLEAN_FILTERS = [
  { key: "전체", label: "전체" },
  { key: "한식", label: "한식" },
  { key: "일식", label: "일식" },
  { key: "중식", label: "중식" },
  { key: "양식", label: "양식" },
  { key: "분식", label: "분식" },
  { key: "가볍게", label: "베이커리" },
  { key: "under12k", label: "1.2만 이하" }
];

const BackIcon = ({ color = "#111", size = 24 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
    <path d="M19 12H5M12 19l-7-7 7-7" />
  </svg>
);

const ChevronDownIcon = ({ color = "#666", size = 16 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round">
    <polyline points="6 9 12 15 18 9" />
  </svg>
);

const CloseIcon = ({ color = "#999", size = 20 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
    <path d="M18 6 6 18M6 6l12 12" />
  </svg>
);

const openNaverMap = (storeName, area) => {
  if (!storeName) return;
  const query = area && area !== "전체" && !storeName.includes(area.split("·")[0])
    ? `${area.split("·")[0]} ${storeName}`
    : storeName;
  window.open(`https://m.map.naver.com/search2/search.naver?query=${encodeURIComponent(query)}`, "_blank");
};

export default function MenuRecommendation({
  setStep,
  pick,
  doPick,
  userSubs = [],
  recAreas = [],
  recRestaurants = [],
  recLoading = false,
  onRefreshRecommendations
}) {
  const [mode, setMode] = useState("restaurants"); // "restaurants" | "roulette"
  const [selectedArea, setSelectedArea] = useState("전체");
  const [areaInitialized, setAreaInitialized] = useState(false);
  const [categoryFilter, setCategoryFilter] = useState("전체");
  const [isAreaPickerOpen, setIsAreaPickerOpen] = useState(false);
  const [currentRec, setCurrentRec] = useState(null);
  const filterKey = `${selectedArea}::${categoryFilter}`;
  const [visibleState, setVisibleState] = useState({
    key: filterKey,
    count: INITIAL_VISIBLE_COUNT
  });
  const visibleCount = visibleState.key === filterKey ? visibleState.count : INITIAL_VISIBLE_COUNT;
  const filterStripRef = useRef(null);
  const chipRefs = useRef({});
  const scrollContainerRef = useRef(null);
  const listItemRefs = useRef({});
  const pendingScrollIndexRef = useRef(null);

  useEffect(() => {
    const el = chipRefs.current[categoryFilter];
    if (el && typeof el.scrollIntoView === "function") {
      el.scrollIntoView({ behavior: "smooth", inline: "center", block: "nearest" });
    }
  }, [categoryFilter]);

  const areaInfoMap = useMemo(() => {
    const map = {};
    for (const a of recAreas) map[a.area] = a;
    return map;
  }, [recAreas]);

  useEffect(() => {
    if (!areaInitialized && recAreas.length > 0) {
      const defArea = detectDefaultArea(userSubs, recAreas);
      setSelectedArea(defArea);
      setAreaInitialized(true);
    }
  }, [recAreas, userSubs, areaInitialized]);

  const handleSelectArea = (area) => {
    pendingScrollIndexRef.current = null;
    setSelectedArea(area);
    setIsAreaPickerOpen(false);
    if (scrollContainerRef.current) {
      scrollContainerRef.current.scrollTop = 0;
    }
    try {
      localStorage.setItem(SELECTED_AREA_STORAGE_KEY, area);
    } catch {}
  };

  const handleSelectCategory = (key) => {
    pendingScrollIndexRef.current = null;
    setCategoryFilter(key);
    if (scrollContainerRef.current) {
      scrollContainerRef.current.scrollTop = 0;
    }
  };

  useEffect(() => {
    pendingScrollIndexRef.current = null;
    if (scrollContainerRef.current) {
      scrollContainerRef.current.scrollTop = 0;
    }
  }, [selectedArea, categoryFilter]);

  const recentKeys = useMemo(() => getRecentUserStoreKeys(userSubs, 7), [userSubs]);

  const rankedList = useMemo(() => {
    return getRankedRestaurants({
      restaurants: recRestaurants,
      areaInfoMap,
      selectedArea,
      categoryFilter
    });
  }, [recRestaurants, areaInfoMap, selectedArea, categoryFilter]);

  const allRankedList = useMemo(() => {
    return getAllRankedRestaurants({
      restaurants: recRestaurants,
      areaInfoMap,
      selectedArea,
      categoryFilter
    });
  }, [recRestaurants, areaInfoMap, selectedArea, categoryFilter]);

  useEffect(() => {
    if (rankedList.length > 0) {
      setCurrentRec(pickSmartRestaurant(rankedList, { recentKeys }));
    } else {
      setCurrentRec(null);
    }
  }, [rankedList, recentKeys]);

  const handleReroll = () => {
    if (rankedList.length === 0) return;
    setCurrentRec(
      pickSmartRestaurant(rankedList, {
        excludeKey: currentRec?.store_key,
        recentKeys
      })
    );
  };

  const visibleList = useMemo(
    () => allRankedList.slice(0, visibleCount),
    [allRankedList, visibleCount]
  );
  const hasMore = visibleList.length < allRankedList.length;

  useEffect(() => {
    const targetIdx = pendingScrollIndexRef.current;
    if (targetIdx === null) return;
    pendingScrollIndexRef.current = null;

    const rafId = window.requestAnimationFrame(() => {
      const container = scrollContainerRef.current;
      const firstNewEl = listItemRefs.current[targetIdx];
      if (!container || !firstNewEl) return;

      const containerRect = container.getBoundingClientRect();
      const itemRect = firstNewEl.getBoundingClientRect();
      const targetTop = container.scrollTop + (itemRect.top - containerRect.top) - 16;
      container.scrollTo({
        top: Math.max(0, targetTop),
        behavior: "smooth"
      });
    });

    return () => window.cancelAnimationFrame(rafId);
  }, [visibleList.length]);

  const handleLoadMore = (e) => {
    e.currentTarget.blur();
    pendingScrollIndexRef.current = visibleList.length;
    setVisibleState((prev) => ({
      key: filterKey,
      count: (prev.key === filterKey ? prev.count : INITIAL_VISIBLE_COUNT) + LOAD_MORE_STEP
    }));
  };

  return (
    <div style={{ flex: 1, display: "flex", flexDirection: "column", background: BG, height: "100%", overflow: "hidden", position: "relative" }}>
      {/* Top Bar (정산 내역과 동일) */}
      <div style={{ padding: "24px 28px 12px", display: "flex", alignItems: "center", gap: 16, flexShrink: 0 }}>
        <button
          onClick={() => {
            setStep("home");
            window.history.replaceState({}, "", window.location.pathname);
          }}
          style={{ background: "none", border: "none", cursor: "pointer", padding: 0, display: "flex" }}
        >
          <BackIcon />
        </button>
        <span style={{ fontWeight: 800, fontSize: 18, color: "#111" }}>오늘 뭐 먹지?</span>
      </div>

      {/* Sub Header: Left Area Selector & Right Mode Toggle (정산 내역 월 선택 + 뷰 토글과 동일 구조) */}
      <div style={{ padding: "0 28px 16px", display: "flex", justifyContent: "space-between", alignItems: "center", flexShrink: 0 }}>
        {mode === "restaurants" ? (
          <button
            type="button"
            onClick={() => recAreas.length > 0 && setIsAreaPickerOpen(true)}
            style={{
              background: "none",
              border: "none",
              padding: 0,
              cursor: recAreas.length > 0 ? "pointer" : "default",
              display: "inline-flex",
              alignItems: "center",
              gap: 6
            }}
          >
            <span style={{ fontSize: 18, fontWeight: 900, color: "#111", letterSpacing: "-0.4px" }}>
              {selectedArea}
            </span>
            {recAreas.length > 0 && <ChevronDownIcon color="#666" size={16} />}
          </button>
        ) : (
          <span style={{ fontSize: 18, fontWeight: 900, color: "#111", letterSpacing: "-0.4px" }}>
            메뉴 룰렛
          </span>
        )}

        {/* Right Mode Toggle (정산 내역 리스트/캘린더 아이콘 토글과 동일 스타일) */}
        <div style={{ display: "flex", background: "#f5f5f5", borderRadius: 12, padding: 3, border: "1.5px solid #eee" }}>
          <button
            type="button"
            title="직원 맛집"
            aria-label="직원 맛집"
            onClick={() => setMode("restaurants")}
            style={{
              background: mode === "restaurants" ? "#fff" : "transparent",
              border: mode === "restaurants" ? "1.5px solid #111" : "none",
              borderRadius: 9,
              padding: "6px 12px",
              cursor: "pointer",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              boxShadow: mode === "restaurants" ? "0 2px 6px rgba(0,0,0,0.05)" : "none",
              marginRight: 2
            }}
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke={mode === "restaurants" ? "#111" : "#888"} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
              <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z" />
              <circle cx="12" cy="10" r="3" />
            </svg>
          </button>
          <button
            type="button"
            title="메뉴 룰렛"
            aria-label="메뉴 룰렛"
            onClick={() => {
              setMode("roulette");
              if (!pick && doPick) doPick();
            }}
            style={{
              background: mode === "roulette" ? "#fff" : "transparent",
              border: mode === "roulette" ? "1.5px solid #111" : "none",
              borderRadius: 9,
              padding: "6px 12px",
              cursor: "pointer",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              boxShadow: mode === "roulette" ? "0 2px 6px rgba(0,0,0,0.05)" : "none"
            }}
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke={mode === "roulette" ? "#111" : "#888"} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
              <rect x="3" y="3" width="18" height="18" rx="3" ry="3" />
              <circle cx="8.5" cy="8.5" r="1.2" fill={mode === "roulette" ? "#111" : "#888"} stroke="none" />
              <circle cx="15.5" cy="8.5" r="1.2" fill={mode === "roulette" ? "#111" : "#888"} stroke="none" />
              <circle cx="12" cy="12" r="1.2" fill={mode === "roulette" ? "#111" : "#888"} stroke="none" />
              <circle cx="8.5" cy="15.5" r="1.2" fill={mode === "roulette" ? "#111" : "#888"} stroke="none" />
              <circle cx="15.5" cy="15.5" r="1.2" fill={mode === "roulette" ? "#111" : "#888"} stroke="none" />
            </svg>
          </button>
        </div>
      </div>

      {mode === "roulette" ? (
        /* 메뉴 룰렛 모드 */
        <>
          <div style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", padding: "20px", textAlign: "center" }}>
            <div style={{ fontSize: "min(18vh, 92px)", marginBottom: 24 }}>{pick?.emoji || "🍽️"}</div>
            <p style={{ fontSize: 15, color: "#999", marginBottom: 8, fontWeight: 700 }}>{pick?.cat}</p>
            <h2 style={{ fontSize: 30, fontWeight: 900, margin: 0, letterSpacing: "-1px", color: "#111" }}>
              {pick?.name} 어떠세요?
            </h2>
          </div>

          <div style={{ padding: "16px 28px 32px", display: "flex", gap: 12, flexShrink: 0, paddingBottom: "calc(env(safe-area-inset-bottom, 24px) + 16px)" }}>
            <button
              type="button"
              onClick={() => {
                if (pick?.name) {
                  window.open(`https://m.map.naver.com/search2/search.naver?query=${encodeURIComponent("내 주변 " + pick.name)}`, "_blank");
                }
              }}
              disabled={!pick}
              style={{ flex: 1, padding: "18px", borderRadius: 16, border: "1.5px solid #eee", background: "#fff", color: "#333", fontWeight: 800, fontSize: 15, cursor: "pointer", whiteSpace: "nowrap" }}
            >
              지도 보기
            </button>
            <button
              type="button"
              onClick={doPick}
              style={{ flex: 1.8, padding: "18px", borderRadius: 16, border: "none", background: "#000", color: "#fff", fontWeight: 800, fontSize: 15, cursor: "pointer", whiteSpace: "nowrap" }}
            >
              다른 메뉴 추천
            </button>
          </div>
        </>
      ) : (
        /* 직원 맛집 추천 + 인기 TOP 10 */
        <>
          {/* Filter Pills (정산 내역 필터 칩과 동일 스타일) */}
          <div
            ref={filterStripRef}
            className="no-scrollbar"
            onWheel={(e) => {
              if (filterStripRef.current && Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
                filterStripRef.current.scrollLeft += e.deltaY;
              }
            }}
            style={{
              padding: "0 28px 12px",
              display: "flex",
              gap: 8,
              overflowX: "auto",
              flexShrink: 0,
              WebkitOverflowScrolling: "touch",
              scrollBehavior: "smooth"
            }}
          >
            {CLEAN_FILTERS.map((f) => {
              const active = categoryFilter === f.key;
              return (
                <button
                  key={f.key}
                  ref={(node) => {
                    if (node) chipRefs.current[f.key] = node;
                  }}
                  type="button"
                  onClick={() => handleSelectCategory(f.key)}
                  style={{
                    flexShrink: 0,
                    background: active ? "#000" : "#fff",
                    color: active ? "#fff" : "#999",
                    border: "none",
                    borderRadius: 30,
                    padding: "8px 16px",
                    fontSize: 13,
                    fontWeight: 800,
                    cursor: "pointer",
                    transition: "0.2s",
                    whiteSpace: "nowrap"
                  }}
                >
                  {f.label}
                </button>
              );
            })}
          </div>

          {/* Scrollable Content (정산 내역 카드 리스트와 동일 여백/라운드/섀도우) */}
          <div ref={scrollContainerRef} style={{ flex: 1, overflowY: "auto", overflowAnchor: "none", padding: "12px 28px 100px" }}>
            {recLoading && recRestaurants.length === 0 ? (
              <div style={{ background: "#fff", borderRadius: 28, padding: "48px 24px", textAlign: "center", boxShadow: "0 10px 30px rgba(0,0,0,0.03)" }}>
                <p style={{ margin: 0, fontSize: 14, color: "#999", fontWeight: 700 }}>
                  맛집 데이터를 불러오는 중...
                </p>
              </div>
            ) : recRestaurants.length === 0 ? (
              <div style={{ background: "#fff", borderRadius: 28, padding: "40px 24px", textAlign: "center", boxShadow: "0 10px 30px rgba(0,0,0,0.03)" }}>
                <p style={{ margin: "0 0 8px", fontSize: 16, fontWeight: 900, color: "#111" }}>
                  집계된 맛집 데이터가 없습니다
                </p>
                <p style={{ margin: "0 0 24px", fontSize: 13, color: "#999", fontWeight: 600 }}>
                  영수증이 쌓이면 권역별 인기 식당이 자동으로 표시됩니다.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setMode("roulette");
                    if (!pick && doPick) doPick();
                  }}
                  style={{ padding: "14px 24px", borderRadius: 16, border: "none", background: "#000", color: "#fff", fontSize: 14, fontWeight: 800, cursor: "pointer" }}
                >
                  메뉴 룰렛 보기
                </button>
              </div>
            ) : !currentRec ? (
              <div style={{ background: "#fff", borderRadius: 28, padding: "40px 24px", textAlign: "center", boxShadow: "0 10px 30px rgba(0,0,0,0.03)" }}>
                <p style={{ margin: "0 0 8px", fontSize: 16, fontWeight: 900, color: "#111" }}>
                  해당 조건의 식당이 없습니다
                </p>
                <p style={{ margin: "0 0 20px", fontSize: 13, color: "#999", fontWeight: 600 }}>
                  다른 카테고리나 권역을 선택해 보세요.
                </p>
                <button
                  type="button"
                  onClick={() => handleSelectCategory("전체")}
                  style={{ padding: "12px 22px", borderRadius: 16, border: "none", background: "#000", color: "#fff", fontSize: 13, fontWeight: 800, cursor: "pointer" }}
                >
                  전체 보기
                </button>
              </div>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
                {/* 오늘의 추천 카드 (정산 내역 카드와 동일한 톤 & 여백) */}
                <div style={{ background: "#fff", borderRadius: 28, padding: "24px", boxShadow: "0 10px 30px rgba(0,0,0,0.03)" }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 14 }}>
                    <p style={{ margin: 0, fontSize: 12, color: "#bbb", fontWeight: 700 }}>
                      오늘의 추천 · {currentRec.category}
                    </p>
                    <span
                      style={{
                        background: "#FFF5D6",
                        color: "#9A6700",
                        fontSize: 11,
                        fontWeight: 700,
                        padding: "3px 10px",
                        borderRadius: 20
                      }}
                    >
                      {currentRec.unique_visitors >= 2
                        ? `직원 ${currentRec.unique_visitors}명 · ${currentRec.visit_count}회`
                        : `단골 ${currentRec.visit_count}회`}
                    </span>
                  </div>

                  <div style={{ textAlign: "center", padding: "8px 4px 24px" }}>
                    <div style={{ fontSize: 68, lineHeight: 1.1, marginBottom: 14 }}>
                      {getFoodEmoji(currentRec.display_name, currentRec.category)}
                    </div>

                    <div style={{ display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 6, marginBottom: 8 }}>
                      <span style={{ fontSize: 14, fontWeight: 700, color: "#888" }}>
                        {currentRec.avg_amount > 0 ? `평균 ₩${currentRec.avg_amount.toLocaleString()}` : currentRec.store_area}
                      </span>
                      {currentRec.recent_90d_count >= 2 && (
                        <span style={{ background: "#E2F5EC", color: "#16a34a", fontSize: 11, fontWeight: 700, padding: "2px 8px", borderRadius: 20 }}>
                          최근 인기
                        </span>
                      )}
                    </div>

                    <h3
                      style={{
                        margin: 0,
                        fontSize: 22,
                        fontWeight: 900,
                        color: "#111",
                        letterSpacing: "-0.7px",
                        lineHeight: 1.35,
                        wordBreak: "keep-all"
                      }}
                    >
                      {currentRec.display_name} 어떠세요?
                    </h3>
                  </div>

                  <div style={{ display: "flex", gap: 10 }}>
                    <button
                      type="button"
                      onClick={() => openNaverMap(currentRec.display_name, currentRec.store_area)}
                      style={{
                        flex: 1,
                        padding: "14px",
                        borderRadius: 16,
                        border: "1.5px solid #eee",
                        background: "#fff",
                        color: "#333",
                        fontSize: 14,
                        fontWeight: 800,
                        cursor: "pointer"
                      }}
                    >
                      지도 보기
                    </button>
                    <button
                      type="button"
                      onClick={handleReroll}
                      style={{
                        flex: 1.4,
                        padding: "14px",
                        borderRadius: 16,
                        border: "none",
                        background: "#000",
                        color: "#fff",
                        fontSize: 14,
                        fontWeight: 800,
                        cursor: "pointer"
                      }}
                    >
                      다른 식당 추천
                    </button>
                  </div>
                </div>

                {/* 인기 TOP 10 / 권역 전체 식당 리스트 */}
                {visibleList.length > 0 && (
                  <>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "12px 4px 0" }}>
                      <span style={{ fontSize: 14, fontWeight: 900, color: "#111" }}>
                        {visibleCount > INITIAL_VISIBLE_COUNT
                          ? `${selectedArea === "전체" ? "전체" : selectedArea} 전체 식당 (${visibleList.length}/${allRankedList.length})`
                          : `${selectedArea === "전체" ? "전체" : selectedArea} 인기 TOP ${visibleList.length}`}
                      </span>
                      <span style={{ fontSize: 12, fontWeight: 700, color: "#bbb" }}>
                        클릭 시 지도 이동
                      </span>
                    </div>

                    {/* 정산 내역 카드와 동일한 개별 화이트 카드 리스트 */}
                    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                      {visibleList.map((item, idx) => (
                        <div
                          key={`${item.store_area}-${item.store_key}`}
                          ref={(node) => {
                            if (node) listItemRefs.current[idx] = node;
                            else delete listItemRefs.current[idx];
                          }}
                          onClick={() => openNaverMap(item.display_name, item.store_area)}
                          style={{
                            background: "#fff",
                            borderRadius: 24,
                            padding: "20px 24px",
                            boxShadow: "0 10px 30px rgba(0,0,0,0.03)",
                            cursor: "pointer",
                            display: "flex",
                            justifyContent: "space-between",
                            alignItems: "center",
                            gap: 14
                          }}
                        >
                          <div style={{ display: "flex", alignItems: "center", gap: 14, minWidth: 0, flex: 1 }}>
                            <span
                              style={{
                                fontSize: 15,
                                fontWeight: 900,
                                color: idx < 3 ? "#111" : "#ccc",
                                minWidth: 24,
                                textAlign: "center",
                                flexShrink: 0
                              }}
                            >
                              {idx + 1}
                            </span>
                            <div style={{ minWidth: 0, flex: 1 }}>
                              <p style={{ margin: "0 0 4px", fontSize: 12, color: "#bbb", fontWeight: 700 }}>
                                {selectedArea === "전체" && item.store_area ? `${item.store_area} · ` : ""}
                                {item.category}
                                {item.avg_amount > 0 ? ` · 평균 ₩${item.avg_amount.toLocaleString()}` : ""}
                              </p>
                              <h4
                                style={{
                                  margin: 0,
                                  fontSize: 16,
                                  fontWeight: 900,
                                  color: "#111",
                                  letterSpacing: "-0.4px",
                                  whiteSpace: "nowrap",
                                  overflow: "hidden",
                                  textOverflow: "ellipsis"
                                }}
                              >
                                {item.display_name}
                              </h4>
                            </div>
                          </div>

                          <div style={{ textAlign: "right", flexShrink: 0 }}>
                            <span style={{ fontSize: 15, fontWeight: 900, color: "#000", display: "block" }}>
                              {item.visit_count}회
                            </span>
                            {item.unique_visitors >= 2 && (
                              <span style={{ fontSize: 11, fontWeight: 700, color: "#bbb" }}>
                                {item.unique_visitors}명
                              </span>
                            )}
                          </div>
                        </div>
                      ))}

                      {hasMore && (
                        <button
                          type="button"
                          onClick={handleLoadMore}
                          style={{
                            width: "100%",
                            padding: "16px",
                            borderRadius: 20,
                            border: "1.5px solid #eee",
                            background: "#fff",
                            color: "#111",
                            fontSize: 14,
                            fontWeight: 800,
                            cursor: "pointer",
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "center",
                            gap: 6,
                            boxShadow: "0 10px 30px rgba(0,0,0,0.03)"
                          }}
                        >
                          <span>더보기</span>
                          <span style={{ fontSize: 12, fontWeight: 700, color: "#999" }}>
                            ({visibleList.length}/{allRankedList.length})
                          </span>
                          <ChevronDownIcon color="#666" size={15} />
                        </button>
                      )}
                    </div>
                  </>
                )}
              </div>
            )}
          </div>
        </>
      )}

      {/* 권역 선택 바텀시트 (BottomSheetPicker와 동일한 미니멀 스타일) */}
      {isAreaPickerOpen && (
        <div style={{ position: "absolute", inset: 0, zIndex: 1000, display: "flex", flexDirection: "column", justifyContent: "flex-end" }}>
          <div
            onClick={() => setIsAreaPickerOpen(false)}
            style={{ position: "absolute", inset: 0, background: "rgba(0,0,0,0.5)", backdropFilter: "blur(4px)" }}
          />
          <div
            style={{
              position: "relative",
              background: "#fff",
              borderTopLeftRadius: 36,
              borderTopRightRadius: 36,
              padding: "32px 28px 36px",
              maxHeight: "70vh",
              display: "flex",
              flexDirection: "column"
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
              <h3 style={{ fontSize: 22, fontWeight: 900, color: "#111", margin: 0 }}>권역 선택</h3>
              <button
                type="button"
                onClick={() => setIsAreaPickerOpen(false)}
                style={{ background: "none", border: "none", cursor: "pointer", padding: 0 }}
              >
                <CloseIcon />
              </button>
            </div>
            <p style={{ fontSize: 13, color: "#aaa", margin: "4px 0 24px", fontWeight: 600 }}>
              영수증이 쌓인 프로젝트 근무지가 자동으로 추가됩니다.
            </p>

            <div style={{ overflowY: "auto", display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
              {[
                ...recAreas.map((a) => ({
                  key: a.area,
                  label: a.area,
                  meta: `식당 ${a.storeCount}곳`
                })),
                {
                  key: "전체",
                  label: "전체",
                  meta: `총 ${recRestaurants.length}곳`
                }
              ].map((opt) => {
                const active = selectedArea === opt.key;
                return (
                  <button
                    key={opt.key}
                    type="button"
                    onClick={() => handleSelectArea(opt.key)}
                    style={{
                      display: "flex",
                      flexDirection: "column",
                      alignItems: "flex-start",
                      justifyContent: "center",
                      padding: "14px 16px",
                      borderRadius: 16,
                      border: active ? "1.5px solid #000" : "1.5px solid #f0f0f0",
                      background: active ? "#000" : "#fff",
                      cursor: "pointer",
                      textAlign: "left",
                      minWidth: 0
                    }}
                  >
                    <div
                      style={{
                        fontSize: 15,
                        fontWeight: 800,
                        color: active ? "#fff" : "#111",
                        whiteSpace: "nowrap",
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                        width: "100%"
                      }}
                    >
                      {opt.label}
                    </div>
                    <div style={{ fontSize: 12, color: active ? "rgba(255,255,255,0.65)" : "#999", fontWeight: 600, marginTop: 3 }}>
                      {opt.meta}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
