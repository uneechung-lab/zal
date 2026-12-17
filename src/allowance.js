// src/allowance.js
// 월별 1일 식대 지원 단가 정책
// - 2026년 12월 이전(포함): 1일 10,000원
// - 2027년 1월 이후(포함): 1일 12,000원 (+2,000원 상향)

export const ALLOWANCE_INCREASE_YEAR = 2027;
export const ALLOWANCE_INCREASE_MONTH = 1;
export const DAILY_ALLOWANCE_BEFORE_2027 = 10000;
export const DAILY_ALLOWANCE_FROM_2027 = 12000;

/**
 * 특정 연월의 1일 식대 지원 단가를 반환합니다.
 * @param {number|string} [yearOrMonthStr] - 연도 숫자 또는 "2027.01" / "2027-01" 형태 문자열 (생략 시 현재 날짜 기준)
 * @param {number} [month] - 월 (1~12, yearOrMonthStr이 연도 숫자일 때)
 * @returns {number} 1일 식대 지원 단가 (원)
 */
export function getDailyMealAllowance(yearOrMonthStr, month) {
  let y, m;

  if (yearOrMonthStr === undefined || yearOrMonthStr === null) {
    const now = new Date();
    y = now.getFullYear();
    m = now.getMonth() + 1;
  } else if (typeof yearOrMonthStr === "string") {
    const parts = yearOrMonthStr.split(/[.\-]/).map(Number);
    y = parts[0];
    m = parts[1] || 1;
  } else {
    y = Number(yearOrMonthStr);
    m = month !== undefined ? Number(month) : 1;
  }

  if (!y || isNaN(y) || !m || isNaN(m)) {
    return DAILY_ALLOWANCE_BEFORE_2027;
  }

  if (
    y > ALLOWANCE_INCREASE_YEAR ||
    (y === ALLOWANCE_INCREASE_YEAR && m >= ALLOWANCE_INCREASE_MONTH)
  ) {
    return DAILY_ALLOWANCE_FROM_2027;
  }

  return DAILY_ALLOWANCE_BEFORE_2027;
}

export const NEW_YEAR_2027_POPUP_STORAGE_KEY = "zal_popup_2027_allowance_dismissed";

/**
 * 2027년 1월 식대 상향 안내 팝업 노출 기간(2027.01.01 ~ 2027.01.31) 여부 판별
 * @param {Date} [now]
 * @returns {boolean}
 */
export function is2027NewYearPopupActive(now = new Date()) {
  const y = now.getFullYear();
  const m = now.getMonth() + 1;
  return y === 2027 && m === 1;
}
