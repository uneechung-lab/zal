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
        inset: 0,
        background: "#f2f2eb",
        fontFamily: "'Outfit', 'Pretendard', sans-serif",
        letterSpacing: "-0.5px"
      }}
    >
      <style>{`
        @media (max-width: 520px) {
          .public-menu-frame {
            width: 100% !important;
            box-shadow: none !important;
            border: none !important;
          }
        }
      `}</style>
      <div
        className="public-menu-frame"
        style={{
          width: 460,
          maxWidth: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          position: "relative",
          overflow: "hidden",
          background: "#FFFBF0",
          boxShadow: "0 20px 60px rgba(0,0,0,0.08)",
          borderLeft: "1px solid rgba(0,0,0,0.05)",
          borderRight: "1px solid rgba(0,0,0,0.05)"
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
