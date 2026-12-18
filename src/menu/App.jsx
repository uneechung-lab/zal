import { useState, useEffect, useCallback, useMemo } from "react";
import { createClient } from "@supabase/supabase-js";
import MenuRecommendation from "../employee/MenuRecommendation";
import { cleanAndMergeRestaurants, buildActiveAreas } from "../recommendations";

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL;
const SUPABASE_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY;
const supabase = createClient(SUPABASE_URL, SUPABASE_KEY);

const MENUS = [
  { name: "제육볶음", emoji: "🥩", cat: "한식" },
  { name: "돈까스", emoji: "🍱", cat: "일식" },
  { name: "짜장면", emoji: "🍜", cat: "중식" },
  { name: "국밥", emoji: "🍲", cat: "한식" },
  { name: "햄버거", emoji: "🍔", cat: "양식" },
  { name: "김치찌개", emoji: "🥘", cat: "한식" },
  { name: "초밥", emoji: "🍣", cat: "일식" },
  { name: "마라탕", emoji: "🍲", cat: "중식" },
  { name: "샐러드", emoji: "🥗", cat: "건강식" }
];

export default function PublicMenuApp() {
  const [recAreas, setRecAreas] = useState([]);
  const [recRestaurants, setRecRestaurants] = useState([]);
  const [recLoading, setRecLoading] = useState(true);
  const [pick, setPick] = useState(() => MENUS[Math.floor(Math.random() * MENUS.length)]);

  const { initialArea, initialCategory } = useMemo(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      return {
        initialArea: params.get("area") || null,
        initialCategory: params.get("cat") || null
      };
    } catch {
      return { initialArea: null, initialCategory: null };
    }
  }, []);

  const doPick = useCallback(() => {
    setPick(MENUS[Math.floor(Math.random() * MENUS.length)]);
  }, []);

  const fetchRecommendations = useCallback(async () => {
    setRecLoading(true);
    try {
      const [areaRes, storeRes] = await Promise.all([
        supabase.from("meal_area_stats").select("*"),
        supabase.from("meal_recommendation_stats").select("*")
      ]);

      if (!areaRes.error && !storeRes.error && Array.isArray(storeRes.data)) {
        const merged = cleanAndMergeRestaurants(storeRes.data);
        const activeAreas = buildActiveAreas(areaRes.data || [], merged);
        setRecRestaurants(merged);
        setRecAreas(activeAreas);
      }
    } catch (e) {
      console.warn("fetchRecommendations failed:", e);
    } finally {
      setRecLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchRecommendations();
  }, [fetchRecommendations]);

  return (
    <div
      style={{
        display: "flex",
        justifyContent: "center",
        alignItems: "stretch",
        position: "fixed",
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        background: "#f2f2eb",
        fontFamily: "'Outfit', 'Pretendard', sans-serif",
        letterSpacing: "-0.5px"
      }}
    >
      <style>{`
        @media (max-width: 1540px) {
          .main-ci { display: none !important; }
        }
        @media (max-width: 1060px) {
          .desktop-panel { display: none !important; }
          .app-container { width: 100% !important; border-left: none !important; }
        }
        .desktop-panel, .brand-title-wrap, .feature-list-wrap, .visual-img-wrap, .main-ci {
          transition: all 0.4s cubic-bezier(0.4, 0, 0.2, 1);
        }
        @media (max-height: 860px) {
          .desktop-panel { padding-top: 60px !important; }
          .brand-title-wrap { margin-top: 0 !important; }
          .feature-list-wrap { margin-top: 24px !important; }
          .visual-img-wrap { margin-top: 40px !important; }
          .main-ci { top: 30px !important; height: 50px !important; }
        }
        @media (max-height: 720px) {
          .desktop-panel { padding-top: 30px !important; }
          .feature-list-wrap { margin-top: 16px !important; }
          .visual-img-wrap { margin-top: 20px !important; }
        }
      `}</style>

      <img
        src="/ci.png"
        className="main-ci"
        style={{
          position: "fixed",
          top: 40,
          left: 40,
          height: 64,
          width: "auto",
          objectFit: "contain",
          zIndex: 100,
          pointerEvents: "none"
        }}
        alt="다음정보시스템즈 CI"
      />

      <div
        className="desktop-panel"
        style={{
          width: 840,
          flexShrink: 0,
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "center",
          paddingRight: 320,
          paddingLeft: 60,
          paddingTop: 220,
          position: "relative",
          zIndex: 10
        }}
      >
        <div className="brand-title-wrap" style={{ marginTop: 0 }}>
          <h1 style={{ fontSize: 56, fontWeight: 900, lineHeight: 1.15, letterSpacing: "-2px", color: "#000", margin: 0 }}>
            점심 한 끼,
            <br />
            <span style={{ position: "relative", display: "inline-block" }}>
              10초에
              <div style={{ position: "absolute", bottom: 2, left: -4, right: -4, height: 20, background: "#FEC601", opacity: 0.8, zIndex: -1 }} />
            </span>{" "}
            정산!
          </h1>
          <p style={{ fontSize: 18, color: "rgba(0,0,0,0.6)", marginTop: 24, fontWeight: 600 }}>
            영수증 업로드 한 번이면 충분합니다.
          </p>

          <div className="feature-list-wrap" style={{ marginTop: 48, display: "flex", flexDirection: "column", gap: 16 }}>
            {[
              { icon: "✨", t: "AI OCR 영수증 자동 분석", d: "번거로운 입력 없이 업로드 한번으로 끝" },
              { icon: "📊", t: "실시간 정산 현황 확인", d: "내 승인 내역과 이번 달 한도를 한눈에" },
              { icon: "🚀", t: "종이 영수증 없는 간편 신청", d: "복잡한 절차 없이 10초면 신청 완료" }
            ].map((f, i) => (
              <div key={i} style={{ display: "flex", alignItems: "center", gap: 16 }}>
                <div
                  style={{
                    width: 44,
                    height: 44,
                    borderRadius: 14,
                    background: "#fff",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    fontSize: 20,
                    boxShadow: "0 8px 20px rgba(0,0,0,0.04)"
                  }}
                >
                  {f.icon}
                </div>
                <div>
                  <div style={{ fontSize: 16, fontWeight: 800, color: "#111" }}>{f.t}</div>
                  <div style={{ fontSize: 14, fontWeight: 500, color: "rgba(0,0,0,0.4)", marginTop: 2 }}>{f.d}</div>
                </div>
              </div>
            ))}
          </div>

          <div className="visual-img-wrap" style={{ position: "relative", width: "100%", maxWidth: 440, marginTop: 80 }}>
            <img
              src="/zaleat_cc.png"
              style={{ width: "100%", objectFit: "contain", display: "block", position: "relative", zIndex: 2 }}
              alt="zaleat_visual"
            />
            <div
              style={{
                position: "absolute",
                bottom: "40px",
                left: "50%",
                transform: "translateX(calc(-50% + 10px))",
                width: "95%",
                height: "32px",
                background: "rgba(0,0,0,0.3)",
                borderRadius: "50%",
                filter: "blur(10px)",
                zIndex: 1
              }}
            />
          </div>
        </div>
      </div>

      <div
        className="app-container"
        style={{
          width: 460,
          flexShrink: 0,
          height: "100%",
          boxShadow: "30px 30px 60px -15px rgba(0,0,0,0.12)",
          borderLeft: "1px solid rgba(0,0,0,0.05)",
          display: "flex",
          flexDirection: "column",
          position: "relative",
          overflow: "hidden",
          background: "#FFFBF0",
          zIndex: 10
        }}
      >
        <MenuRecommendation
          isPublicShare
          initialArea={initialArea}
          initialCategory={initialCategory}
          pick={pick}
          doPick={doPick}
          userSubs={[]}
          recAreas={recAreas}
          recRestaurants={recRestaurants}
          recLoading={recLoading}
          onRefreshRecommendations={fetchRecommendations}
        />
      </div>
    </div>
  );
}
