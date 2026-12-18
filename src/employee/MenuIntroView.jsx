import SpacedText from "../SpacedText";

const BG = "#FFFBF0";

const BackIcon = ({ color = "#111", size = 24 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
    <path d="M19 12H5M12 19l-7-7 7-7" />
  </svg>
);

export default function MenuIntroView({ onClose, recAreas = [], recRestaurants = [] }) {
  const totalVisits = recRestaurants.reduce((sum, r) => sum + Number(r.visit_count || 0), 0);

  return (
    <div
      style={{
        position: "absolute",
        inset: 0,
        zIndex: 960,
        display: "flex",
        flexDirection: "column",
        background: BG,
        height: "100%",
        overflow: "hidden"
      }}
    >
      {/* Header (식대 지원 정책과 동일 구조) */}
      <div style={{ padding: "24px 28px", display: "flex", alignItems: "center", gap: 16, flexShrink: 0 }}>
        <button
          type="button"
          onClick={onClose}
          aria-label="뒤로 가기"
          style={{ background: "none", border: "none", cursor: "pointer", padding: 0, display: "flex" }}
        >
          <BackIcon />
        </button>
        <span style={{ fontWeight: 800, fontSize: 18, color: "#111" }}>서비스 소개</span>
      </div>

      {/* Scrollable Body (식대 지원 정책과 동일 여백/카드 톤) */}
      <div style={{ flex: 1, overflowY: "auto", padding: "0 28px 40px" }}>
        {/* Hero Section */}
        <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "4px 0 18px", marginLeft: -12, marginRight: -6 }}>
          <div style={{ width: "clamp(134px, 36vw, 168px)", flexShrink: 0 }}>
            <img
              src="/menu_hero.png"
              alt="오늘 뭐 먹지? 잘먹이 캐릭터"
              style={{
                width: "100%",
                height: "auto",
                display: "block"
              }}
            />
          </div>
          <div style={{ minWidth: 0, flex: 1, marginTop: 24 }}>
            <h1 style={{ fontSize: 20, fontWeight: 950, margin: "0 0 7px", color: "#000", letterSpacing: "-0.8px" }}>
              오늘 뭐 먹지?
            </h1>
            <p
              style={{
                fontSize: "clamp(11.5px, 3.1vw, 14px)",
                color: "#666",
                fontWeight: 700,
                lineHeight: 1.55,
                letterSpacing: "-0.6px",
                margin: 0,
                wordBreak: "keep-all"
              }}
            >
              별점보다 확실한 영수증 피셜!
              <br />
              다음정보시스템즈 임직원이 자주 찾는
              <br />
              근무지 주변 찐맛집을 추천해요.
            </p>
          </div>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 28 }}>
          {/* 섹션 1: 추천 로직 소개 */}
          <section>
            <div style={{ background: "#fff", borderRadius: 32, padding: "30px 28px", boxShadow: "0 10px 40px rgba(0,0,0,0.03)", border: "1.5px solid #FDF5E6" }}>
              <div style={{ display: "flex", flexDirection: "column", gap: 22 }}>
                {[
                  {
                    icon: "🧾",
                    t: "실제 영수증 데이터 기반",
                    d: "광고·별점 대신 임직원이 직접 결제하고 재방문한 식대 영수증만 집계해요."
                  },
                  {
                    icon: "📊",
                    t: "인기 점수 자동 산출",
                    d: "방문 직원 수·최근 90일 방문·누적 방문을 합산해 요즘 진짜 인기 있는 곳을 우선 추천해요."
                  },
                  {
                    icon: "🎯",
                    t: "맞춤 추천 & 중복 회피",
                    d: "상위 인기 식당 중심으로 가중치 랜덤 추천을 제공하고, 로그인 시 최근 7일 내 내가 간 곳은 피해줘요."
                  }
                ].map((item, i) => (
                  <div key={i} style={{ display: "flex", gap: 18, alignItems: "flex-start" }}>
                    <div style={{ fontSize: 26, lineHeight: 1.2, flexShrink: 0 }}>{item.icon}</div>
                    <div>
                      <p style={{ fontSize: 16.5, fontWeight: 900, margin: "0 0 4px", color: "#111" }}>
                        <SpacedText>{item.t}</SpacedText>
                      </p>
                      <p style={{ fontSize: 14, color: "#666", fontWeight: 600, lineHeight: 1.55, margin: 0 }}>
                        <SpacedText>{item.d}</SpacedText>
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </section>

          {/* 섹션 2: 실시간 데이터 현황 */}
          <section>
            <div style={{ background: "#fff", borderRadius: 32, padding: "30px 28px", boxShadow: "0 10px 40px rgba(0,0,0,0.03)" }}>
              <h2 style={{ fontSize: 17, fontWeight: 900, color: "#111", margin: "0 0 22px" }}>실시간 데이터 현황</h2>
              <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
                {[
                  { label: "검증된 식당", val: `${recRestaurants.length.toLocaleString()}곳` },
                  { label: "활성 근무 권역", val: `${recAreas.length}개 지역` },
                  { label: "누적 방문 집계", val: `${totalVisits.toLocaleString()}회`, accent: true },
                  { label: "개인정보 보호", val: "익명 통계만 공개" }
                ].map((row, idx) => (
                  <div key={idx} style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <span style={{ fontSize: 15.5, color: "#999", fontWeight: 700 }}>{row.label}</span>
                    <span
                      style={{
                        fontSize: 15.5,
                        fontWeight: 900,
                        color: row.accent ? "#B87020" : "#111"
                      }}
                    >
                      {row.val}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </section>

          {/* 섹션 3: 자동 정제 및 권역 확장 */}
          <section>
            <div style={{ background: "#fff", borderRadius: 32, padding: "30px 28px", boxShadow: "0 10px 40px rgba(0,0,0,0.03)" }}>
              <h2 style={{ fontSize: 17, fontWeight: 900, margin: "0 0 18px", color: "#111" }}>
                자동 정제 및 권역 확장
              </h2>
              <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                {[
                  { icon: "🧹", text: "편의점·약국 등 비식당 자동 제외 & 오타 상호 병합" },
                  { icon: "📍", text: "최근 6개월 영수증 5건 이상 쌓이면 권역 자동 추가" },
                  { icon: "🔄", text: "영수증이 쌓일수록 순위와 평균 식대 실시간 반영" }
                ].map((rule, idx) => (
                  <div key={idx} style={{ background: "#F9F9F9", borderRadius: 16, padding: "14px 18px", display: "flex", alignItems: "center", gap: 12 }}>
                    <span style={{ fontSize: 17, flexShrink: 0 }}>{rule.icon}</span>
                    <span style={{ fontSize: 14, color: "#444", fontWeight: 700, lineHeight: 1.45 }}>
                      <SpacedText>{rule.text}</SpacedText>
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </section>

          {/* 섹션 3: 잘먹(ZAL) 서비스 소개 */}
          <section>
            <div style={{ background: "#fff", borderRadius: 32, padding: "30px 28px", boxShadow: "0 10px 40px rgba(0,0,0,0.03)" }}>
              <h2 style={{ fontSize: 17, fontWeight: 900, color: "#111", margin: "0 0 14px" }}>
                <SpacedText>{`"ZAL:잘먹"은 어떤 앱인가요?`}</SpacedText>
              </h2>
              <a
                href="https://yozm.wishket.com/magazine/detail/3995/#:~:text=%EC%A0%95%EC%9C%A4%ED%9D%AC%20%EB%8B%98%20%3C%EC%B6%9C%EC%B2%98%3A%20%EC%9A%94%EC%A6%98IT%3E"
                target="_blank"
                rel="noopener noreferrer"
                style={{
                  marginBottom: 16,
                  background: "#FFFBF0",
                  border: "1.5px solid #F5E6C4",
                  borderRadius: 20,
                  padding: "14px 16px",
                  display: "flex",
                  alignItems: "center",
                  gap: 11,
                  textDecoration: "none",
                  cursor: "pointer"
                }}
              >
                <span style={{ fontSize: 26, lineHeight: 1.15, flexShrink: 0, width: 28, textAlign: "center" }}>🏆</span>
                <div style={{ minWidth: 0, flex: 1, textAlign: "center" }}>
                  <p style={{ fontSize: 13.5, fontWeight: 800, color: "#9A5B13", margin: "0 0 3px", lineHeight: 1.4, wordBreak: "keep-all" }}>
                    <SpacedText>요즘IT × Notion 로컬앱 자랑대회 본선</SpacedText>
                  </p>
                  <p style={{ fontSize: 12.5, fontWeight: 600, color: "#7D6440", margin: 0, lineHeight: 1.5, wordBreak: "keep-all" }}>
                    <SpacedText>54개 출품작 중 TOP 4 선정 · 후기 보러가기</SpacedText>
                  </p>
                </div>
                <span style={{ width: 28, flexShrink: 0, display: "flex", alignItems: "center", justifyContent: "center" }}>
                  <svg
                    width="16"
                    height="16"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="#B8843B"
                    strokeWidth="2.6"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="M9 18l6-6-6-6" />
                  </svg>
                </span>
              </a>
              <p style={{ fontSize: 14, color: "#666", fontWeight: 600, lineHeight: 1.6, margin: "0 0 20px" }}>
                다음정보시스템즈 임직원의 점심 식대 정산을 10초 만에 끝낼 수 있도록 만든 사내 복지 앱이에요. 매일 쌓이는 영수증이 자연스럽게 우리만의 맛집 지도가 됩니다.
              </p>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                {[
                  { icon: "✨", t: "10초 AI 정산", d: "영수증 자동 분석" },
                  { icon: "📊", t: "실시간 현황", d: "월별 식대 한눈에" },
                  { icon: "📍", t: "권역별 맛집", d: "동료 검증 리스트" },
                  { icon: "🗺️", t: "지도 연동", d: "원클릭 길찾기" }
                ].map((item, i) => (
                  <div
                    key={i}
                    style={{
                      background: "#F9F9F9",
                      padding: "18px 14px",
                      borderRadius: 24,
                      display: "flex",
                      flexDirection: "column",
                      alignItems: "center",
                      textAlign: "center",
                      gap: 6
                    }}
                  >
                    <span style={{ fontSize: 24 }}>{item.icon}</span>
                    <span style={{ fontSize: 14.5, fontWeight: 800, color: "#111" }}>{item.t}</span>
                    <span style={{ fontSize: 12, fontWeight: 600, color: "#888" }}>{item.d}</span>
                  </div>
                ))}
              </div>
            </div>
          </section>

          {/* 섹션 4: 만든 회사 소개 */}
          <section>
            <div style={{ background: "#fff", borderRadius: 32, padding: "30px 28px", boxShadow: "0 10px 40px rgba(0,0,0,0.03)" }}>
              <h2
                style={{
                  fontSize: 17,
                  fontWeight: 900,
                  color: "#111",
                  margin: "0 0 18px",
                  display: "flex",
                  alignItems: "center",
                  gap: 7,
                  flexWrap: "wrap"
                }}
              >
                <img
                  src="/ci.png"
                  alt="다음정보시스템즈"
                  style={{ height: 28, width: "auto", objectFit: "contain", display: "block" }}
                />
                <span>가 만들었어요!</span>
              </h2>
              <p style={{ fontSize: 14, color: "#555", fontWeight: 600, lineHeight: 1.65, margin: 0, wordBreak: "keep-all" }}>
                <strong style={{ color: "#111", fontWeight: 800 }}>다음정보시스템즈</strong>는 금융 산업에 특화된 기술력과 구축 경험을 기반으로 고객 비즈니스에 최적화된 금융 솔루션과 서비스를 제공합니다. 안정적인 시스템 구축부터 AI 기반 혁신 기술까지, 우리는 금융 IT의 새로운 기준을 만들어가고 있습니다.
              </p>
            </div>
          </section>

          {/* 제작 취지 안내 (카드 외부) */}
          <section style={{ paddingBottom: 8 }}>
            <div style={{ padding: "4px 6px", display: "flex", gap: 12, alignItems: "flex-start" }}>
              <span style={{ fontSize: 20, flexShrink: 0, lineHeight: 1.3 }}>💛</span>
              <div>
                <h3 style={{ fontSize: 14.5, fontWeight: 800, color: "#B87020", margin: "0 0 5px" }}>
                  일상의 작은 불편을 기술로 풀어요
                </h3>
                <p style={{ fontSize: 13, color: "#8C6D3F", fontWeight: 600, lineHeight: 1.55, margin: 0, wordBreak: "keep-all" }}>
                  임직원들의 매일 점심 고민과 번거로운 식대 정산을 해결하기 위해 ‘잘먹’을 직접 만들었고, 그렇게 모인 진짜 맛집 데이터를 함께 나눕니다.
                </p>
              </div>
            </div>
          </section>
        </div>
      </div>

      {/* 하단 고정 CTA 바: 입사지원 | 프로젝트 문의 */}
      <div
        style={{
          padding: "14px 28px",
          paddingBottom: "calc(env(safe-area-inset-bottom, 16px) + 14px)",
          display: "flex",
          gap: 10,
          flexShrink: 0,
          background: BG,
          borderTop: "1px solid rgba(0,0,0,0.05)"
        }}
      >
        <a
          href="https://www.daumis.com/careers-jobs.html"
          target="_blank"
          rel="noopener noreferrer"
          style={{
            flex: 1,
            padding: "16px 12px",
            borderRadius: 16,
            border: "1.5px solid #e6e3da",
            background: "#fff",
            color: "#111",
            fontWeight: 800,
            fontSize: 15,
            textAlign: "center",
            textDecoration: "none",
            whiteSpace: "nowrap"
          }}
        >
          입사지원
        </a>
        <a
          href="https://www.daumis.com/overview.html?inquiry=open"
          target="_blank"
          rel="noopener noreferrer"
          style={{
            flex: 1.35,
            padding: "16px 12px",
            borderRadius: 16,
            border: "none",
            background: "#000",
            color: "#fff",
            fontWeight: 800,
            fontSize: 15,
            textAlign: "center",
            textDecoration: "none",
            whiteSpace: "nowrap"
          }}
        >
          <SpacedText>프로젝트 · 협업 문의</SpacedText>
        </a>
      </div>
    </div>
  );
}
