import { useState, useEffect, useMemo, useRef } from "react";
import {
  SELECTED_AREA_STORAGE_KEY,
  detectDefaultArea,
  getRankedRestaurants,
  getAllRankedRestaurants,
  getRecentUserStoreKeys,
  getRestaurantId,
  pickSmartRestaurant,
  getFoodEmoji
} from "../recommendations";
import MenuIntroView from "./MenuIntroView";
import SpacedText from "../SpacedText";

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

const ShareIcon = ({ color = "#111", size = 15 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
    <circle cx="18" cy="5" r="3" />
    <circle cx="6" cy="12" r="3" />
    <circle cx="18" cy="19" r="3" />
    <line x1="8.59" y1="13.51" x2="15.42" y2="17.49" />
    <line x1="15.41" y1="6.51" x2="8.59" y2="10.49" />
  </svg>
);

const HelpIcon = ({ color = "#111", size = 22 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
    <circle cx="12" cy="12" r="10" />
    <path d="M9.3 9.3a2.8 2.8 0 0 1 5.3.9c0 1.9-2.6 2.5-2.6 4" />
    <circle cx="12" cy="17.3" r="0.65" fill={color} />
  </svg>
);

const LinkIcon = ({ color = "#999", size = 16 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" />
    <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" />
  </svg>
);

const CopyIcon = ({ color = "#fff", size = 14 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
    <rect x="9" y="9" width="13" height="13" rx="2" ry="2" />
    <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
  </svg>
);

const KakaoIcon = ({ color = "#191919", size = 20 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill={color}>
    <path d="M12 3C6.477 3 2 6.463 2 10.736c0 2.752 1.825 5.165 4.58 6.535l-1.168 4.287a.35.35 0 0 0 .527.386l5.026-3.337c.34.035.685.054 1.035.054 5.523 0 10-3.463 10-7.735C22 6.463 17.523 3 12 3z" />
  </svg>
);

const ListDocIcon = ({ color = "#111", size = 19 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
    <polyline points="14 2 14 8 20 8" />
    <line x1="8" y1="13" x2="16" y2="13" />
    <line x1="8" y1="17" x2="13" y2="17" />
  </svg>
);

const DeviceShareIcon = ({ color = "#111", size = 19 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8" />
    <polyline points="16 6 12 2 8 6" />
    <line x1="12" y1="2" x2="12" y2="15" />
  </svg>
);

const MailIcon = ({ color = "#F59E0B", size = 19 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
    <rect x="2" y="4" width="20" height="16" rx="2.5" />
    <polyline points="22 6 12 13 2 6" />
  </svg>
);

const KAKAO_JS_KEY = import.meta.env.VITE_KAKAO_JS_KEY || "";

const loadKakaoSdk = () =>
  new Promise((resolve, reject) => {
    if (window.Kakao) {
      resolve(window.Kakao);
      return;
    }
    const existing = document.querySelector('script[data-kakao-sdk="true"]');
    if (existing) {
      existing.addEventListener("load", () => resolve(window.Kakao));
      existing.addEventListener("error", reject);
      return;
    }
    const script = document.createElement("script");
    script.src = "https://t1.kakaocdn.net/kakao_js_sdk/2.7.4/kakao.min.js";
    script.async = true;
    script.dataset.kakaoSdk = "true";
    script.onload = () => resolve(window.Kakao);
    script.onerror = reject;
    document.head.appendChild(script);
  });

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
  onRefreshRecommendations,
  isPublicShare = false,
  initialArea = null,
  initialCategory = null
}) {
  const [mode, setMode] = useState("restaurants"); // "restaurants" | "roulette"
  const [selectedArea, setSelectedArea] = useState("전체");
  const [areaInitialized, setAreaInitialized] = useState(false);
  const [categoryFilter, setCategoryFilter] = useState(() => {
    if (initialCategory && CLEAN_FILTERS.some((f) => f.key === initialCategory)) {
      return initialCategory;
    }
    return "전체";
  });
  const [isAreaPickerOpen, setIsAreaPickerOpen] = useState(false);
  const [isShareModalOpen, setIsShareModalOpen] = useState(false);
  const [isIntroOpen, setIsIntroOpen] = useState(false);
  const [linkCopied, setLinkCopied] = useState(false);
  const [currentRec, setCurrentRec] = useState(null);
  const [shareToast, setShareToast] = useState("");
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
  const toastTimerRef = useRef(null);
  const copyTimerRef = useRef(null);
  const seenRecIdsRef = useRef(new Set());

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
      const areaSet = new Set(recAreas.map((a) => a.area));
      if (initialArea && (initialArea === "전체" || areaSet.has(initialArea))) {
        setSelectedArea(initialArea);
      } else {
        const defArea = detectDefaultArea(userSubs, recAreas);
        setSelectedArea(defArea);
      }
      setAreaInitialized(true);
    }
  }, [recAreas, userSubs, areaInitialized, initialArea]);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    };
  }, []);

  const showToast = (msg) => {
    setShareToast(msg);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setShareToast(""), 2400);
  };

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
    if (allRankedList.length > 0) {
      const initialPool = rankedList.length > 0 ? rankedList : allRankedList;
      const picked = pickSmartRestaurant(initialPool, { recentKeys });
      const pickedId = getRestaurantId(picked);
      seenRecIdsRef.current = pickedId ? new Set([pickedId]) : new Set();
      setCurrentRec(picked);
    } else {
      seenRecIdsRef.current = new Set();
      setCurrentRec(null);
    }
  }, [allRankedList, rankedList, recentKeys]);

  const handleReroll = () => {
    if (allRankedList.length === 0) return;
    const currentId = getRestaurantId(currentRec);
    const next = pickSmartRestaurant(allRankedList, {
      excludeKey: currentId,
      excludeKeys: seenRecIdsRef.current,
      recentKeys,
      uniform: true
    });
    const nextId = getRestaurantId(next);
    if (nextId) {
      if (seenRecIdsRef.current.has(nextId)) {
        seenRecIdsRef.current = new Set([nextId]);
      } else {
        seenRecIdsRef.current.add(nextId);
      }
    }
    setCurrentRec(next);
  };

  const visibleList = useMemo(
    () => allRankedList.slice(0, visibleCount),
    [allRankedList, visibleCount]
  );
  const hasMore = visibleList.length < allRankedList.length;

  const areaLabel = selectedArea === "전체" ? "전체" : selectedArea;
  const activeFilterLabel = useMemo(
    () => CLEAN_FILTERS.find((f) => f.key === categoryFilter)?.label || "전체",
    [categoryFilter]
  );

  const shareUrl = useMemo(() => {
    const params = new URLSearchParams();
    if (selectedArea) params.set("area", selectedArea);
    if (categoryFilter && categoryFilter !== "전체") params.set("cat", categoryFilter);
    return `${window.location.origin}/menu.html${params.toString() ? `?${params.toString()}` : ""}`;
  }, [selectedArea, categoryFilter]);

  const shareTitle = `오늘 뭐 먹지? · ${areaLabel} 인기 맛집`;
  const shareDescription = `영수증으로 검증된 ${areaLabel === "전체" ? "인기" : `${areaLabel} 인기`} 맛집을 확인해 보세요!`;

  const copyTextToClipboard = async (text) => {
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch {
      // fallback below
    }
    try {
      const textarea = document.createElement("textarea");
      textarea.value = text;
      textarea.setAttribute("readonly", "");
      textarea.style.position = "fixed";
      textarea.style.opacity = "0";
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand("copy");
      document.body.removeChild(textarea);
      return true;
    } catch {
      return false;
    }
  };

  const handleCopyLink = async () => {
    const ok = await copyTextToClipboard(shareUrl);
    if (ok) {
      setLinkCopied(true);
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
      copyTimerRef.current = setTimeout(() => setLinkCopied(false), 2000);
      showToast("공유 링크가 복사되었습니다");
    } else {
      showToast("링크 복사에 실패했습니다");
    }
  };

  const handleKakaoShare = async () => {
    if (KAKAO_JS_KEY) {
      try {
        const Kakao = await loadKakaoSdk();
        if (Kakao) {
          if (!Kakao.isInitialized()) Kakao.init(KAKAO_JS_KEY);
          Kakao.Share.sendDefault({
            objectType: "feed",
            content: {
              title: shareTitle,
              description: `${shareDescription} (식당 ${allRankedList.length}곳)`,
              imageUrl: `${window.location.origin}/menu_og.png?v=2`,
              imageWidth: 1200,
              imageHeight: 630,
              link: {
                mobileWebUrl: shareUrl,
                webUrl: shareUrl
              }
            },
            buttons: [
              {
                title: "맛집 보러가기",
                link: {
                  mobileWebUrl: shareUrl,
                  webUrl: shareUrl
                }
              }
            ]
          });
          setIsShareModalOpen(false);
          return;
        }
      } catch (e) {
        console.warn("Kakao share fallback:", e);
      }
    }

    const isMobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent || "");
    if (isMobile && typeof navigator.share === "function") {
      try {
        await navigator.share({ title: shareTitle, text: shareDescription, url: shareUrl });
        setIsShareModalOpen(false);
        return;
      } catch (err) {
        if (err?.name === "AbortError") return;
      }
    }

    const ok = await copyTextToClipboard(`${shareTitle}\n${shareDescription}\n${shareUrl}`);
    if (ok) {
      setIsShareModalOpen(false);
      showToast("링크 복사 완료! 카카오톡에 붙여넣어 공유하세요");
    } else {
      showToast("공유 복사에 실패했습니다");
    }
  };

  const handleCopySummary = async () => {
    const topFive = allRankedList.slice(0, 5);
    const lines = [
      `🍽️ ${shareTitle}${categoryFilter !== "전체" ? ` (${activeFilterLabel})` : ""}`,
      ...topFive.map(
        (item, i) =>
          `${i + 1}. ${item.display_name} (${item.category}${item.avg_amount > 0 ? ` · 평균 ₩${item.avg_amount.toLocaleString()}` : ""}, ${item.visit_count}회)`
      ),
      "",
      `전체 맛집 보기: ${shareUrl}`
    ];
    const ok = await copyTextToClipboard(lines.join("\n"));
    if (ok) {
      setIsShareModalOpen(false);
      showToast("인기 맛집 목록이 복사되었습니다");
    } else {
      showToast("목록 복사에 실패했습니다");
    }
  };

  const handleDeviceShare = async () => {
    if (typeof navigator.share === "function") {
      try {
        await navigator.share({ title: shareTitle, text: shareDescription, url: shareUrl });
        setIsShareModalOpen(false);
        return;
      } catch (err) {
        if (err?.name === "AbortError") return;
      }
    }
    const ok = await copyTextToClipboard(shareUrl);
    if (ok) {
      setIsShareModalOpen(false);
      showToast("공유 링크가 복사되었습니다");
    } else {
      showToast("링크 복사에 실패했습니다");
    }
  };

  const handleEmailShare = () => {
    const subject = encodeURIComponent(shareTitle);
    const body = encodeURIComponent(`${shareDescription}\n\n${shareUrl}`);
    window.location.href = `mailto:?subject=${subject}&body=${body}`;
    setIsShareModalOpen(false);
  };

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

  const isInitialLoading = recLoading && recRestaurants.length === 0;

  return (
    <div style={{ flex: 1, display: "flex", flexDirection: "column", background: BG, height: "100%", overflow: "hidden", position: "relative" }}>
      <style>{`
        @keyframes zalMenuSkeletonShimmer {
          0% { background-position: 200% 0; }
          100% { background-position: -200% 0; }
        }
        .zal-menu-skeleton {
          background: linear-gradient(90deg, #F3F0E6 25%, #EAE5D6 50%, #F3F0E6 75%);
          background-size: 200% 100%;
          animation: zalMenuSkeletonShimmer 1.35s ease-in-out infinite;
        }
      `}</style>
      {/* Top Bar (정산 내역과 동일) */}
      <div style={{ padding: "24px 28px 12px", display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexShrink: 0 }}>
        <div style={{ display: "flex", alignItems: "center", gap: isPublicShare ? 10 : 16 }}>
          {isPublicShare ? (
            <img
              src="/bi_zaleat.png"
              alt="잘먹"
              style={{ width: 28, height: 28, objectFit: "contain", display: "block" }}
            />
          ) : (
            <button
              onClick={() => {
                setStep("home");
                window.history.replaceState({}, "", window.location.pathname);
              }}
              style={{ background: "none", border: "none", cursor: "pointer", padding: 0, display: "flex" }}
            >
              <BackIcon />
            </button>
          )}
          <span style={{ fontWeight: 800, fontSize: 18, color: "#111" }}>오늘 뭐 먹지?</span>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 10, flexShrink: 0 }}>
          <button
            type="button"
            onClick={() => {
              setLinkCopied(false);
              setIsShareModalOpen(true);
            }}
            title="공유하기"
            aria-label="공유하기"
            style={{
              background: "none",
              border: "none",
              padding: 4,
              cursor: "pointer",
              display: "flex",
              alignItems: "center",
              justifyContent: "center"
            }}
          >
            <ShareIcon color="#111" size={20} />
          </button>
          <button
            type="button"
            onClick={() => setIsIntroOpen(true)}
            title="서비스 소개"
            aria-label="서비스 소개"
            style={{
              background: "none",
              border: "none",
              padding: 4,
              cursor: "pointer",
              display: "flex",
              alignItems: "center",
              justifyContent: "center"
            }}
          >
            <HelpIcon color="#111" size={22} />
          </button>
        </div>
      </div>

      {/* Sub Header: Left Area Selector & Right Mode Toggle (정산 내역 월 선택 + 뷰 토글과 동일 구조) */}
      <div style={{ padding: "0 28px 16px", display: "flex", justifyContent: "space-between", alignItems: "center", flexShrink: 0 }}>
        {mode === "restaurants" ? (
          isInitialLoading ? (
            <div
              aria-hidden="true"
              className="zal-menu-skeleton"
              style={{ width: 88, height: 24, borderRadius: 8 }}
            />
          ) : (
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
                <SpacedText>{selectedArea}</SpacedText>
              </span>
              {recAreas.length > 0 && <ChevronDownIcon color="#666" size={16} />}
            </button>
          )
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
            {isInitialLoading ? (
              <div role="status" aria-label="맛집 데이터를 불러오는 중" style={{ display: "flex", flexDirection: "column", gap: 16 }}>
                {/* 오늘의 추천 카드 스켈레톤 */}
                <div style={{ background: "#fff", borderRadius: 28, padding: "24px", boxShadow: "0 10px 30px rgba(0,0,0,0.03)" }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 14 }}>
                    <div className="zal-menu-skeleton" style={{ width: 96, height: 14, borderRadius: 7 }} />
                    <div className="zal-menu-skeleton" style={{ width: 78, height: 22, borderRadius: 20 }} />
                  </div>

                  <div style={{ display: "flex", flexDirection: "column", alignItems: "center", padding: "8px 4px 24px" }}>
                    <div className="zal-menu-skeleton" style={{ width: 68, height: 68, borderRadius: "50%", marginBottom: 16 }} />
                    <div className="zal-menu-skeleton" style={{ width: 118, height: 16, borderRadius: 8, marginBottom: 10 }} />
                    <div className="zal-menu-skeleton" style={{ width: 184, height: 26, borderRadius: 10 }} />
                  </div>

                  <div style={{ display: "flex", gap: 10 }}>
                    <div className="zal-menu-skeleton" style={{ flex: 1, height: 47, borderRadius: 16 }} />
                    <div className="zal-menu-skeleton" style={{ flex: 1.4, height: 47, borderRadius: 16 }} />
                  </div>
                </div>

                {/* 인기 TOP 섹션 헤더 스켈레톤 */}
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "12px 4px 0" }}>
                  <div className="zal-menu-skeleton" style={{ width: 118, height: 16, borderRadius: 8 }} />
                  <div className="zal-menu-skeleton" style={{ width: 78, height: 13, borderRadius: 7 }} />
                </div>

                {/* 식당 리스트 카드 스켈레톤 */}
                <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                  {[152, 178, 138, 166, 144].map((nameWidth, idx) => (
                    <div
                      key={idx}
                      style={{
                        background: "#fff",
                        borderRadius: 24,
                        padding: "20px 24px",
                        boxShadow: "0 10px 30px rgba(0,0,0,0.03)",
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                        gap: 14
                      }}
                    >
                      <div style={{ display: "flex", alignItems: "center", gap: 14, minWidth: 0, flex: 1 }}>
                        <div className="zal-menu-skeleton" style={{ width: 24, height: 18, borderRadius: 6, flexShrink: 0 }} />
                        <div style={{ minWidth: 0, flex: 1, display: "flex", flexDirection: "column", gap: 7 }}>
                          <div className="zal-menu-skeleton" style={{ width: 116, height: 12, borderRadius: 6 }} />
                          <div className="zal-menu-skeleton" style={{ width: nameWidth, maxWidth: "100%", height: 18, borderRadius: 8 }} />
                        </div>
                      </div>
                      <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 5, flexShrink: 0 }}>
                        <div className="zal-menu-skeleton" style={{ width: 34, height: 16, borderRadius: 6 }} />
                        <div className="zal-menu-skeleton" style={{ width: 24, height: 11, borderRadius: 5 }} />
                      </div>
                    </div>
                  ))}
                </div>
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
                      <SpacedText>{`오늘의 추천 · ${currentRec.category}`}</SpacedText>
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
                      <SpacedText>
                        {currentRec.unique_visitors >= 2
                          ? `직원 ${currentRec.unique_visitors}명 · ${currentRec.visit_count}회`
                          : currentRec.visit_count >= 2
                            ? `단골 ${currentRec.visit_count}회`
                            : `방문 ${currentRec.visit_count}회`}
                      </SpacedText>
                    </span>
                  </div>

                  <div style={{ textAlign: "center", padding: "8px 4px 24px" }}>
                    <div style={{ fontSize: 68, lineHeight: 1.1, marginBottom: 14 }}>
                      {getFoodEmoji(currentRec.display_name, currentRec.category)}
                    </div>

                    <div style={{ display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 6, marginBottom: 8 }}>
                      <span style={{ fontSize: 14, fontWeight: 700, color: "#888" }}>
                        <SpacedText>
                          {currentRec.avg_amount > 0 ? `평균 ₩${currentRec.avg_amount.toLocaleString()}` : currentRec.store_area}
                        </SpacedText>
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
                        <SpacedText>
                          {visibleCount > INITIAL_VISIBLE_COUNT
                            ? `${selectedArea === "전체" ? "전체" : selectedArea} 전체 식당 (${visibleList.length}/${allRankedList.length})`
                            : `${selectedArea === "전체" ? "전체" : selectedArea} 인기 TOP ${visibleList.length}`}
                        </SpacedText>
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
                                <SpacedText>
                                  {`${selectedArea === "전체" && item.store_area ? `${item.store_area} · ` : ""}${item.category}${item.avg_amount > 0 ? ` · 평균 ₩${item.avg_amount.toLocaleString()}` : ""}`}
                                </SpacedText>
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
                      <SpacedText>{opt.label}</SpacedText>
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

      {/* 공유하기 바텀시트 */}
      {isShareModalOpen && (
        <div style={{ position: "absolute", inset: 0, zIndex: 1050, display: "flex", flexDirection: "column", justifyContent: "flex-end" }}>
          <div
            onClick={() => setIsShareModalOpen(false)}
            style={{ position: "absolute", inset: 0, background: "rgba(0,0,0,0.5)", backdropFilter: "blur(4px)" }}
          />
          <div
            style={{
              position: "relative",
              background: "#fff",
              borderTopLeftRadius: 32,
              borderTopRightRadius: 32,
              padding: "12px 24px 28px",
              paddingBottom: "calc(env(safe-area-inset-bottom, 16px) + 20px)",
              display: "flex",
              flexDirection: "column",
              boxShadow: "0 -12px 40px rgba(0,0,0,0.14)"
            }}
          >
            {/* Drag Handle */}
            <div style={{ width: 40, height: 4, borderRadius: 99, background: "#E5E7EB", margin: "0 auto 14px" }} />

            {/* Header */}
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 18 }}>
              <div>
                <div style={{ fontSize: 11, fontWeight: 800, color: "#B45309", letterSpacing: "0.08em", marginBottom: 4 }}>
                  SHARE MENU
                </div>
                <h3 style={{ fontSize: 22, fontWeight: 900, color: "#111", margin: 0, letterSpacing: "-0.6px" }}>
                  맛집 추천 공유하기
                </h3>
              </div>
              <button
                type="button"
                aria-label="닫기"
                onClick={() => setIsShareModalOpen(false)}
                style={{
                  width: 34,
                  height: 34,
                  borderRadius: "50%",
                  background: "#F5F5F5",
                  border: "none",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  cursor: "pointer",
                  flexShrink: 0
                }}
              >
                <CloseIcon color="#777" size={16} />
              </button>
            </div>

            {/* Preview Card */}
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: 14,
                padding: 14,
                borderRadius: 20,
                background: "#FAF9F5",
                border: "1px solid #F0EFEA",
                marginBottom: 14
              }}
            >
              <div
                style={{
                  width: 62,
                  height: 62,
                  borderRadius: 14,
                  background: "#FFF5D6",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  padding: 4,
                  flexShrink: 0,
                  overflow: "hidden"
                }}
              >
                <img
                  src="/zaleat.png"
                  alt="오늘 뭐 먹지"
                  style={{
                    width: "100%",
                    height: "100%",
                    objectFit: "contain",
                    display: "block"
                  }}
                />
              </div>
              <div style={{ minWidth: 0, flex: 1 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 6, flexWrap: "wrap" }}>
                  <span
                    style={{
                      background: "#111",
                      color: "#fff",
                      fontSize: 11,
                      fontWeight: 800,
                      padding: "3px 9px",
                      borderRadius: 99
                    }}
                  >
                    <SpacedText>{areaLabel}</SpacedText>
                  </span>
                  <span
                    style={{
                      background: "#fff",
                      color: "#666",
                      border: "1px solid #EAE9E3",
                      fontSize: 11,
                      fontWeight: 700,
                      padding: "2px 9px",
                      borderRadius: 99
                    }}
                  >
                    <SpacedText>{categoryFilter === "전체" ? "영수증 피셜" : activeFilterLabel}</SpacedText>
                  </span>
                </div>
                <div
                  style={{
                    fontSize: 15,
                    fontWeight: 900,
                    color: "#111",
                    letterSpacing: "-0.4px",
                    whiteSpace: "nowrap",
                    overflow: "hidden",
                    textOverflow: "ellipsis"
                  }}
                >
                  <SpacedText>{shareTitle}</SpacedText>
                </div>
                <div style={{ fontSize: 12, fontWeight: 600, color: "#999", marginTop: 3 }}>
                  <SpacedText>{`식당 ${allRankedList.length}곳 · 로그인 없이 바로 열람`}</SpacedText>
                </div>
              </div>
            </div>

            {/* URL Copy Row */}
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: 8,
                padding: "6px 6px 6px 14px",
                borderRadius: 16,
                background: "#FAF9F5",
                border: "1px solid #ECEBE5",
                marginBottom: 16
              }}
            >
              <span style={{ display: "flex", flexShrink: 0 }}>
                <LinkIcon color="#999" size={16} />
              </span>
              <span
                style={{
                  flex: 1,
                  minWidth: 0,
                  fontSize: 13,
                  fontWeight: 700,
                  color: "#444",
                  whiteSpace: "nowrap",
                  overflow: "hidden",
                  textOverflow: "ellipsis"
                }}
              >
                {shareUrl}
              </span>
              <button
                type="button"
                onClick={handleCopyLink}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 6,
                  padding: "10px 14px",
                  borderRadius: 12,
                  border: "none",
                  background: linkCopied ? "#16A34A" : "#111",
                  color: "#fff",
                  fontSize: 13,
                  fontWeight: 800,
                  cursor: "pointer",
                  whiteSpace: "nowrap",
                  flexShrink: 0,
                  transition: "background 0.2s"
                }}
              >
                <CopyIcon color="#fff" size={14} />
                <span>{linkCopied ? "복사됨" : "링크 복사"}</span>
              </button>
            </div>

            {/* 4-Column Share Action Tiles */}
            <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 10 }}>
              <button
                type="button"
                onClick={handleKakaoShare}
                style={{
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: 8,
                  padding: "14px 4px 12px",
                  borderRadius: 18,
                  background: "#FAF9F5",
                  border: "1px solid #F0EFEA",
                  cursor: "pointer"
                }}
              >
                <span
                  style={{
                    width: 40,
                    height: 40,
                    borderRadius: 12,
                    background: "#FEE500",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    boxShadow: "0 2px 8px rgba(0,0,0,0.05)"
                  }}
                >
                  <KakaoIcon color="#191919" size={20} />
                </span>
                <span style={{ fontSize: 12, fontWeight: 800, color: "#222" }}>카카오톡</span>
              </button>

              <button
                type="button"
                onClick={handleCopySummary}
                style={{
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: 8,
                  padding: "14px 4px 12px",
                  borderRadius: 18,
                  background: "#FAF9F5",
                  border: "1px solid #F0EFEA",
                  cursor: "pointer"
                }}
              >
                <span
                  style={{
                    width: 40,
                    height: 40,
                    borderRadius: 12,
                    background: "#fff",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    boxShadow: "0 2px 8px rgba(0,0,0,0.05)"
                  }}
                >
                  <ListDocIcon color="#111" size={19} />
                </span>
                <span style={{ fontSize: 12, fontWeight: 800, color: "#222" }}>목록 복사</span>
              </button>

              <button
                type="button"
                onClick={handleDeviceShare}
                style={{
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: 8,
                  padding: "14px 4px 12px",
                  borderRadius: 18,
                  background: "#FAF9F5",
                  border: "1px solid #F0EFEA",
                  cursor: "pointer"
                }}
              >
                <span
                  style={{
                    width: 40,
                    height: 40,
                    borderRadius: 12,
                    background: "#fff",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    boxShadow: "0 2px 8px rgba(0,0,0,0.05)"
                  }}
                >
                  <DeviceShareIcon color="#111" size={19} />
                </span>
                <span style={{ fontSize: 12, fontWeight: 800, color: "#222" }}>기기 공유</span>
              </button>

              <button
                type="button"
                onClick={handleEmailShare}
                style={{
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: 8,
                  padding: "14px 4px 12px",
                  borderRadius: 18,
                  background: "#FAF9F5",
                  border: "1px solid #F0EFEA",
                  cursor: "pointer"
                }}
              >
                <span
                  style={{
                    width: 40,
                    height: 40,
                    borderRadius: 12,
                    background: "#fff",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    boxShadow: "0 2px 8px rgba(0,0,0,0.05)"
                  }}
                >
                  <MailIcon color="#F59E0B" size={19} />
                </span>
                <span style={{ fontSize: 12, fontWeight: 800, color: "#222" }}>이메일</span>
              </button>
            </div>

            <p style={{ margin: "16px 0 0", fontSize: 12, fontWeight: 600, color: "#999", textAlign: "center" }}>
              공유된 링크를 열면 이 권역 맛집 추천으로 바로 이동합니다.
            </p>
          </div>
        </div>
      )}

      {isIntroOpen && (
        <MenuIntroView
          onClose={() => setIsIntroOpen(false)}
          recAreas={recAreas}
          recRestaurants={recRestaurants}
        />
      )}

      {shareToast && (
        <div
          role="status"
          aria-live="polite"
          style={{
            position: "absolute",
            left: "50%",
            bottom: 28,
            transform: "translateX(-50%)",
            background: "rgba(17,17,17,0.92)",
            color: "#fff",
            padding: "11px 18px",
            borderRadius: 999,
            fontSize: 13,
            fontWeight: 700,
            whiteSpace: "nowrap",
            zIndex: 1100,
            boxShadow: "0 10px 24px rgba(0,0,0,0.18)",
            pointerEvents: "none"
          }}
        >
          {shareToast}
        </div>
      )}
    </div>
  );
}
