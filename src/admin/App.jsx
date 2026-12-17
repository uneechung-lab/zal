import { useState, useMemo, useEffect, useRef } from "react";
import FeedbackSystem, { FeedbackAdminList } from "../FeedbackSystem";
import { createClient } from "@supabase/supabase-js";
import JSZip from "jszip";
import * as XLSX from 'xlsx';
import "./Admin.css";

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL;
const SUPABASE_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY;
const supabase = createClient(SUPABASE_URL, SUPABASE_KEY);

import {
  fetchHolidays,
  isHoliday,
  getHolidayName,
  getAllHolidays,
  getMonthWeekdays,
  getMonthHolidays
} from "../holidays";
import { getDailyMealAllowance } from "../allowance";

const HOLIDAYS = {
  includes: (dateStr) => isHoliday(dateStr),
  filter: (fn) => getAllHolidays().filter(fn),
  map: (fn) => getAllHolidays().map(fn),
  get length() { return getAllHolidays().length; }
};

function getWeeksInMonth(year, month) {
  const weeks = [];
  const firstDay = new Date(year, month - 1, 1);
  const lastDay = new Date(year, month, 0);
  
  let current = new Date(firstDay);
  // Find Monday of the week containing the first day
  while (current.getDay() !== 1) {
    current.setDate(current.getDate() - 1);
  }
  
  while (current <= lastDay) {
    const week = [];
    let hasDayInMonth = false;
    for (let i = 0; i < 5; i++) {
      const d = new Date(current);
      d.setDate(current.getDate() + i);
      if (d.getMonth() + 1 === month && d.getFullYear() === year) {
        week.push(d);
        hasDayInMonth = true;
      } else {
        week.push(null);
      }
    }
    if (hasDayInMonth) weeks.push(week);
    current.setDate(current.getDate() + 7);
  }
  return weeks;
}

// Data transformation helper
const Icon = {
  Alert: ({ size = 16 }) => (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
      <circle cx="12" cy="12" r="12" fill="#E24B4A"/>
      <path d="M12 7V13" stroke="white" strokeWidth="3" strokeLinecap="round"/>
      <circle cx="12" cy="17" r="1.5" fill="white"/>
    </svg>
  ),
  Success: ({ size = 48 }) => (
    <svg width={size} height={size} viewBox="0 0 48 48" fill="none" xmlns="http://www.w3.org/2000/svg">
      <circle cx="24" cy="24" r="24" fill="#10B981"/>
      <path d="M15 24L21 30L33 18" stroke="white" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round"/>
    </svg>
  )
};

function validate(d, allowed, existingSubs = []) {
  const issues = [];
  const isDup = existingSubs.some(s => s.date === d.date && s.id !== d.id);
  if (isDup) issues.push("해당 날짜( " + d.date + " )에 이미 제출된 내역이 있습니다.");
  if (!d.time || !d.time.includes(":")) {
    issues.push("시간 정보를 확인할 수 없습니다.");
  } else {
    const [h, m] = d.time.split(":").map(Number);
    const tot = h * 60 + m;
    if (tot < 630 || tot > 810) issues.push(`결제 시간(${d.time})이 정산 허용 시간(10:30~13:30)을 지났습니다.`);
  }
  // 날짜 검사
  if (!d.date) {
    issues.push("날짜 정보를 확인할 수 없습니다.");
  } else {
    const dow = new Date(d.date).getDay();
    if (dow === 0 || dow === 6 || HOLIDAYS.includes(d.date)) issues.push("주말/공휴일 사용은 지원되지 않습니다.");
  }
  // 업종 및 상점명 검사
  const actualStore = (d.store_name || d.storeName || d.store || d.desc || "").trim();
  if (!actualStore || actualStore === "상호명 없음") {
    issues.push("상호명 정보를 확인할 수 없습니다.");
  }

  const catMatch = allowed.some(t => {
    // 상점명 매칭 (공백 제거 및 대소문자 통일 후 비교)
    const cleanStore = actualStore.replace(/\s+/g, "").toLowerCase();
    const cleanT = t.trim().replace(/\s+/g, "").toLowerCase();
    if (cleanStore && cleanT && (cleanStore.includes(cleanT) || cleanT.includes(cleanStore))) {
      return true;
    }
    // 법인/사업자 표기((주), 주식회사 등) 정규화 후 매칭
    const normStore = cleanStore.replace(/\(주\)|주식회사|\(유\)|유한회사|\(재\)|재단법인|\(사\)|사단법인/gi, "");
    const normT = cleanT.replace(/\(주\)|주식회사|\(유\)|유한회사|\(재\)|재단법인|\(사\)|사단법인/gi, "");
    if (normStore && normT && (normStore.includes(normT) || normT.includes(normStore))) {
      return true;
    }
    // 카테고리 매칭
    const cStr = (d.category || "").split(/[\/,·\s]/);
    return cStr.some(c => {
      const cleanC = c.trim().replace(/\s+/g, "").toLowerCase();
      return cleanC && cleanT && (cleanC.includes(cleanT) || cleanT.includes(cleanC));
    });
  });
  if (!catMatch) issues.push("지원 업종이 아닙니다. (업종: " + (d.category || "미확인") + ")");
  // 금액 검사
  const cleanAmt = String(d.amount || "").replace(/[^\d]/g, "");
  if (!cleanAmt || parseInt(cleanAmt) <= 0) issues.push("금액 정보를 확인할 수 없습니다.");
  
  return issues;
}
const findProfileForSettlement = (profiles, settlement) => {
  const email = (settlement?.user_email || "").trim().toLowerCase();
  if (email) {
    const byEmail = profiles.find(p => (p.email || "").trim().toLowerCase() === email);
    if (byEmail) return byEmail;
  }
  const name = settlement?.user_name || settlement?.userName;
  if (name) {
    return profiles.find(p => (p.full_name || p.name) === name) || null;
  }
  return null;
};

const isSettlementHiddenOrDeactivated = (settlement, profiles, excludedEmailsLower, activeNamesSet) => {
  const email = (settlement?.user_email || "").trim().toLowerCase();
  if (email) {
    return excludedEmailsLower.includes(email);
  }
  const name = settlement?.user_name || "미지정";
  if (activeNamesSet.has(name)) return false;
  return profiles.some(
    p => (p.full_name || p.name) === name && excludedEmailsLower.includes((p.email || "").trim().toLowerCase())
  );
};

const transformData = (settlements, profiles, month, adminLastSeen = {}, annualLeaves = {}, deactivatedEmails = [], hiddenEmails = []) => {
  const filtered = settlements.filter(s => s.date && s.date.startsWith(month.replace('.', '-')));
  const usersMap = {};
  
  const deactivatedEmailsLower = deactivatedEmails.map(e => (e || "").trim().toLowerCase());
  const hiddenEmailsLower = hiddenEmails.map(e => (e || "").trim().toLowerCase());
  const excludedEmailsLower = [...deactivatedEmailsLower, ...hiddenEmailsLower];

  const activeProfiles = profiles.filter(p => !excludedEmailsLower.includes((p.email || "").trim().toLowerCase()));
  const activeNamesSet = new Set(activeProfiles.map(p => p.full_name || p.name).filter(Boolean));
  const activeProfileByName = {};
  activeProfiles.forEach(p => {
    const name = p.full_name || p.name;
    if (name && !activeProfileByName[name]) activeProfileByName[name] = p;
  });

  const makeUserEntry = (key, name, email, department) => ({
    id: key,
    name,
    email: email || "",
    department: department || "기타",
    totalSum: 0,
    approvedSpent: 0,
    pendingSpent: 0,
    rejectedSpent: 0,
    count: 0,
    pendingCount: 0,
    uniqueDates: new Set(),
    history: [],
    rejectionHistory: [],
    unreadCount: 0
  });

  // 1. Add users from active profiles (keyed by email when available)
  activeProfiles.forEach(p => {
    const name = p.full_name || p.name;
    const emailLower = (p.email || "").trim().toLowerCase();
    const key = emailLower || name;
    if (key && !usersMap[key]) {
      usersMap[key] = makeUserEntry(key, name || emailLower, emailLower, p.department);
    }
  });

  // 2. Identify active users from settlements who may not exist in profiles
  settlements.forEach(s => {
    const userName = s.user_name || "미지정";
    if (userName === "미지정" || userName.startsWith("__SYSTEM_")) return;
    if (isSettlementHiddenOrDeactivated(s, profiles, excludedEmailsLower, activeNamesSet)) return;

    const emailLower = (s.user_email || "").trim().toLowerCase();
    const matchedProfile = emailLower
      ? activeProfiles.find(p => (p.email || "").trim().toLowerCase() === emailLower)
      : activeProfileByName[userName];
    const key = emailLower || (matchedProfile?.email || "").trim().toLowerCase() || userName;

    if (!usersMap[key]) {
      usersMap[key] = makeUserEntry(
        key,
        matchedProfile?.full_name || matchedProfile?.name || userName,
        emailLower || (matchedProfile?.email || "").trim().toLowerCase(),
        matchedProfile?.department || "기타"
      );
    }
  });

  // 3. Merge current month settlements into the map
  filtered.forEach(s => {
    if (!s.id || !s.amount) return; // Skip invalid or ghost data
    if (isSettlementHiddenOrDeactivated(s, profiles, excludedEmailsLower, activeNamesSet)) return;

    const userName = s.user_name || "미지정";
    const emailLower = (s.user_email || "").trim().toLowerCase();
    const matchedProfile = emailLower
      ? activeProfiles.find(p => (p.email || "").trim().toLowerCase() === emailLower)
      : activeProfileByName[userName];
    const key = emailLower || (matchedProfile?.email || "").trim().toLowerCase() || userName;
    const u = usersMap[key];
    if (!u) return;

    const amt = parseInt(s.amount || 0);
    const isPending = s.status === "예외요청" || s.status === "보류";
    const isRejected = s.status === "반려";

    u.totalSum += amt;
    u.count += 1;
    
    // Store all per date for smarter summation in Step 4
    if (!u.dailySettlements) u.dailySettlements = {};
    if (!u.dailySettlements[s.date]) u.dailySettlements[s.date] = [];
    u.dailySettlements[s.date].push({ id: s.id, status: s.status, amount: amt });

    u.history.push({
      id: s.id,
      date: s.date + " " + (s.time || ""),
      time: s.time,
      amount: amt,
      desc: s.store_name || s.storeName || "상호명 없음",
      category: s.category,
      violation: isPending,
      violationLog: s.exc_text || s.excText,
      status: s.status,
      image_url: s.image_url,
      actionLogs: s.reject_reason
    });

    // Unread Message Tracking for Admin
    const rr = s.reject_reason || s.rejectReason;
    if (rr && rr.startsWith('[')) {
      try {
        const logs = JSON.parse(rr);
        if (logs.length > 0) {
          const last = logs[logs.length - 1];
          // Only count as unread if the last message is from user AND not a system/deleted message
          if (last.sender === 'user' && !last.isDeleted) {
            const seen = adminLastSeen[s.id];
            if (!seen || new Date(last.time) > new Date(seen)) {
              u.unreadCount += 1;
            }
          }
        }
      } catch(e) {}
    }
  });

  // Step 4: Re-calculate totals based on "Final" status per date/meal
  Object.values(usersMap).forEach(u => {
    if (!u.dailySettlements) return;
    
    // Reset totals that depend on current status
    u.approvedSpent = 0;
    u.pendingSpent = 0;
    u.rejectedSpent = 0;
    u.pendingCount = 0;

    Object.keys(u.dailySettlements).forEach(date => {
      const dayList = u.dailySettlements[date];
      
      // Always sum all items strictly by their status, ignoring the "only one per day" rule for totals
      dayList.forEach(it => {
        if (it.status === "승인완료") {
          u.approvedSpent += it.amount;
        } else if (it.status === "예외요청" || it.status === "보류") {
          u.pendingSpent += it.amount;
          u.pendingCount += 1;
        } else if (it.status === "반려") {
          u.rejectedSpent += it.amount;
        }
      });
    });
  });

  const monthWeekdays = getMonthWeekdays(month);

  return Object.values(usersMap).map(u => {
    const leaveCount = annualLeaves[u.name]?.[month] || 0;
    const netWeekdays = Math.max(0, monthWeekdays - leaveCount);
    return {
      ...u,
      monthWeekdays: netWeekdays,
      leaveDays: leaveCount,
      avg: u.count > 0 ? Math.floor((u.approvedSpent + u.pendingSpent + u.rejectedSpent) / u.count) : 0
    };
  });
};

const SortArrow = () => {
  return (
    <svg width="10" height="12" viewBox="0 0 10 12" style={{ marginLeft: '6px', verticalAlign: 'middle', display: 'inline-block' }}>
      <path 
        d="M2 4.5L5 1.5L8 4.5" 
        stroke="#bbb" 
        strokeWidth="2" 
        strokeLinecap="round" 
        strokeLinejoin="round" 
        fill="none"
      />
      <path 
        d="M2 7.5L5 10.5L8 7.5" 
        stroke="#bbb" 
        strokeWidth="2" 
        strokeLinecap="round" 
        strokeLinejoin="round" 
        fill="none"
      />
    </svg>
  );
};

const STATUS_OPTIONS = [
  { value: 'active',   label: '활성',   bg: '#E6F4EA', color: '#137333', dot: '#34A853' },
  { value: 'inactive', label: '비활성', bg: '#FCE8E6', color: '#C5221F', dot: '#EA4335' },
  { value: 'hidden',   label: '히든',   bg: '#FEF7E0', color: '#B06000', dot: '#FBBC04' },
];

function StatusSelect({ value, onChange }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);

  useEffect(() => {
    const handler = (e) => {
      if (ref.current && !ref.current.contains(e.target)) setOpen(false);
    };
    if (open) document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [open]);

  const current = STATUS_OPTIONS.find(o => o.value === value) || STATUS_OPTIONS[0];

  return (
    <div ref={ref} style={{ position: 'relative', display: 'inline-block', userSelect: 'none', zIndex: open ? 999 : 1 }}>
      {/* Trigger pill */}
      <button
        onClick={() => setOpen(v => !v)}
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: '6px',
          background: current.bg,
          color: current.color,
          border: 'none',
          padding: '6px 14px 6px 10px',
          borderRadius: '20px',
          fontSize: '0.82rem',
          fontWeight: 800,
          cursor: 'pointer',
          outline: 'none',
          transition: 'all 0.15s ease',
          minWidth: '88px',
          justifyContent: 'center',
          opacity: (value === 'inactive' && !open) ? 0.55 : 1
        }}
      >
        <span style={{
          width: '7px', height: '7px', borderRadius: '50%',
          background: current.dot, flexShrink: 0,
          boxShadow: `0 0 5px ${current.dot}88`
        }} />
        {current.label}
        <svg width="9" height="6" viewBox="0 0 9 6" fill="none" style={{ marginLeft: 2, opacity: 0.55, transform: open ? 'rotate(180deg)' : 'none', transition: 'transform 0.2s' }}>
          <path d="M1 1L4.5 5L8 1" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
        </svg>
      </button>

      {/* Dropdown panel */}
      {open && (
        <div style={{
          position: 'absolute',
          top: 'calc(100% + 6px)',
          left: '50%',
          transform: 'translateX(-50%)',
          background: '#fff',
          border: '1px solid #ebebeb',
          borderRadius: '14px',
          boxShadow: '0 8px 30px rgba(0,0,0,0.12)',
          padding: '6px',
          zIndex: 200,
          minWidth: '120px',
          animation: 'fadeInDown 0.12s ease'
        }}>
          {STATUS_OPTIONS.map(opt => {
            const isActive = opt.value === value;
            return (
              <button
                key={opt.value}
                onClick={() => { onChange(opt.value); setOpen(false); }}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px',
                  width: '100%',
                  background: isActive ? opt.bg : 'transparent',
                  color: isActive ? opt.color : '#333',
                  border: 'none',
                  borderRadius: '9px',
                  padding: '8px 12px',
                  fontSize: '0.85rem',
                  fontWeight: isActive ? 800 : 600,
                  cursor: 'pointer',
                  textAlign: 'left',
                  transition: 'background 0.12s',
                }}
                onMouseEnter={e => { if (!isActive) e.currentTarget.style.background = '#f5f5f5'; }}
                onMouseLeave={e => { if (!isActive) e.currentTarget.style.background = 'transparent'; }}
              >
                <span style={{
                  width: '8px', height: '8px', borderRadius: '50%',
                  background: opt.dot, flexShrink: 0,
                  boxShadow: isActive ? `0 0 6px ${opt.dot}99` : 'none'
                }} />
                {opt.label}
                {isActive && (
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" style={{ marginLeft: 'auto', opacity: 0.7 }}>
                    <polyline points="20 6 9 17 4 12"/>
                  </svg>
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

const SORT_OPTIONS = [
  { value: 'upload', label: '업로드순', defaultAsc: false },
  { value: 'date', label: '날짜순', defaultAsc: false },
  { value: 'user', label: '성명순', defaultAsc: true },
];

function PrintSortSelect({ field, asc, onChangeField, onChangeAsc, printViewMode }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);

  useEffect(() => {
    const handler = (e) => {
      if (ref.current && !ref.current.contains(e.target)) setOpen(false);
    };
    if (open) document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [open]);

  const currentOpt = SORT_OPTIONS.find(o => o.value === field) || SORT_OPTIONS[0];
  const visibleOptions = SORT_OPTIONS;

  return (
    <div ref={ref} style={{ position: 'relative', display: 'inline-block', userSelect: 'none', zIndex: open ? 999 : 5 }}>
      {/* Trigger pill */}
      <button
        onClick={() => setOpen(v => !v)}
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: '6px',
          background: '#fff',
          color: '#111',
          border: '1.5px solid #eee',
          padding: '6px 14px',
          borderRadius: '12px',
          fontSize: '0.85rem',
          fontWeight: 800,
          cursor: 'pointer',
          outline: 'none',
          transition: 'all 0.15s ease',
          height: '38px',
          justifyContent: 'center',
          boxSizing: 'border-box',
          boxShadow: '0 2px 8px rgba(0,0,0,0.02)',
        }}
      >
        <span>{currentOpt.label}</span>
        <span style={{ fontSize: '0.72rem', color: '#888', fontWeight: 900, marginLeft: '2px' }}>
          {asc ? '▲' : '▼'}
        </span>
      </button>

      {/* Dropdown panel */}
      {open && (
        <div style={{
          position: 'absolute',
          top: 'calc(100% + 6px)',
          right: 0,
          background: '#fff',
          border: '1px solid #ebebeb',
          borderRadius: '14px',
          boxShadow: '0 8px 30px rgba(0,0,0,0.12)',
          padding: '6px',
          zIndex: 9999,
          minWidth: '130px',
          animation: 'fadeInDownRight 0.12s ease'
        }}>
          {visibleOptions.map(opt => {
            const isActive = opt.value === field;
            return (
              <button
                key={opt.value}
                onClick={() => {
                  if (isActive) {
                    onChangeAsc(!asc);
                  } else {
                    onChangeField(opt.value);
                    onChangeAsc(opt.defaultAsc);
                  }
                  setOpen(false);
                }}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px',
                  width: '100%',
                  background: isActive ? '#f5f5f5' : 'transparent',
                  color: isActive ? '#000' : '#666',
                  border: 'none',
                  borderRadius: '9px',
                  padding: '8px 12px',
                  fontSize: '0.85rem',
                  fontWeight: isActive ? 800 : 600,
                  cursor: 'pointer',
                  textAlign: 'left',
                  transition: 'background 0.12s',
                }}
                onMouseEnter={e => { if (!isActive) e.currentTarget.style.background = '#f9f9f9'; }}
                onMouseLeave={e => { if (!isActive) e.currentTarget.style.background = 'transparent'; }}
              >
                <span>{opt.label}</span>
                {isActive && (
                  <span style={{ fontSize: '0.72rem', color: '#333', marginLeft: 'auto', fontWeight: 900 }}>
                    {asc ? '▲' : '▼'}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}


export default function App() {
  const [, setHolidaysUpdated] = useState(0);
  useEffect(() => {
    const curY = new Date().getFullYear();
    fetchHolidays(curY);
    fetchHolidays(curY + 1);
    const onHolidaysUpdate = () => setHolidaysUpdated(c => c + 1);
    window.addEventListener("zal-holidays-updated", onHolidaysUpdate);
    return () => window.removeEventListener("zal-holidays-updated", onHolidaysUpdate);
  }, []);

  const [isAdminLoggedIn, setIsAdminLoggedIn] = useState(false);
  const [checkingSession, setCheckingSession] = useState(true);
  const [selectedUser, setSelectedUser] = useState(null);
  const [currentView, setCurrentView] = useState("dashboard"); // dashboard, categories, print, leaves, admins
  const [annualLeaves, setAnnualLeaves] = useState({});
  const [originalAnnualLeaves, setOriginalAnnualLeaves] = useState({});
  const [leavesSelectedDept, setLeavesSelectedDept] = useState("전체");
  const [leavesSearchEmployee, setLeavesSearchEmployee] = useState("");

  const [adminEmails, setAdminEmails] = useState([]);
  const [localAdmins, setLocalAdmins] = useState([]);
  const [adminsSelectedDept, setAdminsSelectedDept] = useState("전체");
  const [adminsSearchEmployee, setAdminsSearchEmployee] = useState("");
  
  const [loginEmail, setLoginEmail] = useState("");
  const [loginPassword, setLoginPassword] = useState("");
  const [loginError, setLoginError] = useState("");
  const [isLoggingIn, setIsLoggingIn] = useState(false);

  useEffect(() => {
    setLocalAdmins(adminEmails);
  }, [adminEmails]);


  const fetchAdminEmails = async () => {
    try {
      const { data, error } = await supabase
        .from('settlements')
        .select('*')
        .eq('user_name', '__SYSTEM_ADMINS__')
        .order('created_at', { ascending: false })
        .limit(1);

      if (!error && data && data.length > 0) {
        try {
          const list = JSON.parse(data[0].exc_text || '[]');
          setAdminEmails(list);
        } catch(e) {
          setAdminEmails([]);
        }
      } else {
        setAdminEmails([]);
      }
    } catch (e) {
      console.error("Error fetching admin emails:", e);
    }
  };

  const [deactivatedEmails, setDeactivatedEmails] = useState([]);
  const [localDeactivated, setLocalDeactivated] = useState([]);

  const [hiddenEmails, setHiddenEmails] = useState([]);
  const [localHidden, setLocalHidden] = useState([]);

  useEffect(() => {
    setLocalDeactivated(deactivatedEmails);
  }, [deactivatedEmails]);

  useEffect(() => {
    setLocalHidden(hiddenEmails);
  }, [hiddenEmails]);

  const isLeavesDirty = useMemo(() => {
    return JSON.stringify(annualLeaves) !== JSON.stringify(originalAnnualLeaves);
  }, [annualLeaves, originalAnnualLeaves]);

  const isAdminsDirty = useMemo(() => {
    const sortA = [...adminEmails].sort();
    const sortB = [...localAdmins].sort();
    if (JSON.stringify(sortA) !== JSON.stringify(sortB)) return true;

    const sortC = [...deactivatedEmails].sort();
    const sortD = [...localDeactivated].sort();
    if (JSON.stringify(sortC) !== JSON.stringify(sortD)) return true;

    const sortE = [...hiddenEmails].sort();
    const sortF = [...localHidden].sort();
    if (JSON.stringify(sortE) !== JSON.stringify(sortF)) return true;

    return false;
  }, [adminEmails, localAdmins, deactivatedEmails, localDeactivated, hiddenEmails, localHidden]);

  const navigateWithConfirm = (nextView) => {
    if (isLeavesDirty || isAdminsDirty) {
      customConfirm("변경 사항이 저장되지 않았습니다. 저장하지 않고 화면을 나가시겠습니까?", () => {
        // 로컬 변경 상태를 원본 데이터로 롤백(원복)
        setAnnualLeaves(JSON.parse(JSON.stringify(originalAnnualLeaves)));
        setLocalAdmins([...adminEmails]);
        setLocalDeactivated([...deactivatedEmails]);
        setLocalHidden([...hiddenEmails]);

        setCurrentView(nextView);
        setSelectedUser(null);
        setIsReviewPanelOpen(false);
      });
    } else {
      setCurrentView(nextView);
      setSelectedUser(null);
      setIsReviewPanelOpen(false);
    }
  };

  useEffect(() => {
    const handleBeforeUnload = (e) => {
      if (isLeavesDirty || isAdminsDirty) {
        e.preventDefault();
        e.returnValue = "변경 사항이 저장되지 않았습니다. 저장하지 않고 화면을 나가시겠습니까?";
        return e.returnValue;
      }
    };
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => {
      window.removeEventListener("beforeunload", handleBeforeUnload);
    };
  }, [isLeavesDirty, isAdminsDirty]);

  const fetchDeactivatedEmails = async () => {
    try {
      const { data, error } = await supabase
        .from('settlements')
        .select('*')
        .eq('user_name', '__SYSTEM_DEACTIVATED_USERS__')
        .order('created_at', { ascending: false })
        .limit(1);

      if (!error && data && data.length > 0) {
        try {
          const list = JSON.parse(data[0].exc_text || '[]');
          setDeactivatedEmails(list);
        } catch(e) {
          setDeactivatedEmails([]);
        }
      } else {
        setDeactivatedEmails([]);
      }
    } catch (e) {
      console.error("Error fetching deactivated emails:", e);
    }
  };

  const fetchHiddenEmails = async () => {
    try {
      const { data, error } = await supabase
        .from('settlements')
        .select('*')
        .eq('user_name', '__SYSTEM_HIDDEN_USERS__')
        .order('created_at', { ascending: false })
        .limit(1);

      if (!error && data && data.length > 0) {
        try {
          const list = JSON.parse(data[0].exc_text || '[]');
          setHiddenEmails(list);
        } catch(e) {
          setHiddenEmails([]);
        }
      } else {
        setHiddenEmails([]);
      }
    } catch (e) {
      console.error("Error fetching hidden emails:", e);
    }
  };

  const handleSaveAdminsAndDeactivated = async (newAdmins, newDeactivated, newHidden = localHidden) => {
    try {
      setLoading(true);
      
      const { error: adminErr } = await supabase
        .from('settlements')
        .insert([{
          user_name: '__SYSTEM_ADMINS__',
          date: '2026-06-01',
          exc_text: JSON.stringify(newAdmins),
          status: '승인완료',
          amount: 0,
          store_name: 'SYSTEM',
          category: 'SYSTEM'
        }]);

      const { error: deacErr } = await supabase
        .from('settlements')
        .insert([{
          user_name: '__SYSTEM_DEACTIVATED_USERS__',
          date: '2026-06-01',
          exc_text: JSON.stringify(newDeactivated),
          status: '승인완료',
          amount: 0,
          store_name: 'SYSTEM',
          category: 'SYSTEM'
        }]);

      const { error: hiddenErr } = await supabase
        .from('settlements')
        .insert([{
          user_name: '__SYSTEM_HIDDEN_USERS__',
          date: '2026-06-01',
          exc_text: JSON.stringify(newHidden),
          status: '승인완료',
          amount: 0,
          store_name: 'SYSTEM',
          category: 'SYSTEM'
        }]);

      if (adminErr || deacErr || hiddenErr) {
        customAlert("저장 중 오류가 발생했습니다: " + (adminErr?.message || deacErr?.message || hiddenErr?.message));
      } else {
        setAdminEmails(newAdmins);
        setDeactivatedEmails(newDeactivated);
        setHiddenEmails(newHidden);
        customAlert("어드민 지정 및 계정 상태가\n성공적으로 저장되었습니다!", "success");
      }
    } catch(e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  const fetchAnnualLeaves = async () => {
    try {
      const { data, error } = await supabase
        .from('settlements')
        .select('*')
        .eq('user_name', '__SYSTEM_ANNUAL_LEAVES__')
        .order('created_at', { ascending: false });

      if (!error && data) {
        const leavesMap = {};
        const processedMonths = new Set();

        data.forEach(row => {
          if (!row.date || !row.exc_text) return;
          const [y, m] = row.date.split("-");
          const monthKey = `${y}.${m}`;
          
          if (processedMonths.has(monthKey)) return;
          processedMonths.add(monthKey);

          try {
            const monthData = JSON.parse(row.exc_text);
            Object.keys(monthData).forEach(name => {
              if (!leavesMap[name]) leavesMap[name] = {};
              leavesMap[name][monthKey] = monthData[name];
            });
          } catch(e) {}
        });

        setAnnualLeaves(leavesMap);
        setOriginalAnnualLeaves(JSON.parse(JSON.stringify(leavesMap)));
      }
    } catch (e) {
      console.error("Error fetching annual leaves:", e);
    }
  };
  const [newCategoryName, setNewCategoryName] = useState("");
  const [selectedPrintIds, setSelectedPrintIds] = useState(new Set());
  const [isDownloadingZip, setIsDownloadingZip] = useState(false);
  const [zipDownloadProgress, setZipDownloadProgress] = useState("");
  const [dialogConfig, setDialogConfig] = useState(null); // { message, type: 'confirm'|'alert', onConfirm, onCancel }
  const customAlert = (message, subType = 'alert') => {
    setDialogConfig({ message, type: 'alert', subType });
  };
  const customConfirm = (message, onConfirm) => {
    setDialogConfig({ message, type: 'confirm', onConfirm });
  };
  const [filterType, setFilterType] = useState("pending"); // pending, all, approved
  const [expandedUsers, setExpandedUsers] = useState({});
  const [gridColumns, setGridColumns] = useState(4);
  const [userSortType, setUserSortType] = useState("name"); // name, dept, amount
  const [isSortMenuOpen, setIsSortMenuOpen] = useState(false);
  const [isFilterMenuOpen, setIsFilterMenuOpen] = useState(false);
  const [isFeedbackListOpen, setIsFeedbackListOpen] = useState(false);

  useEffect(() => {
    const closeMenus = () => {
      setIsSortMenuOpen(false);
      setIsFilterMenuOpen(false);
    };
    if (isSortMenuOpen || isFilterMenuOpen) {
      window.addEventListener('click', closeMenus);
    }
    return () => window.removeEventListener('click', closeMenus);
  }, [isSortMenuOpen, isFilterMenuOpen]);

  useEffect(() => {
    const handleResize = () => {
      const w = window.innerWidth;
      if (w < 720) setGridColumns(1);
      else if (w < 1060) setGridColumns(2);
      else if (w < 1400) setGridColumns(3);
      else setGridColumns(4);
    };
    handleResize();
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  const [isReviewPanelOpen, setIsReviewPanelOpen] = useState(false);
  const [reviewIndex, setReviewIndex] = useState(0);
  const [reviewAction, setReviewAction] = useState("approve");
  const [actionLogs, setActionLogs] = useState([]);
  const [historyFilter, setHistoryFilter] = useState("전체");
  const [historySortType, setHistorySortType] = useState("upload");
  const [historyViewMode, setHistoryViewMode] = useState("list");
  const [historyListYear, setHistoryListYear] = useState(() => new Date().getFullYear());
  const [historyListMonth, setHistoryListMonth] = useState(() => new Date().getMonth() + 1);
  const [selectedHistoryItem, setSelectedHistoryItem] = useState(null);
  const [historyInput, setHistoryInput] = useState("");
  const [historyChats, setHistoryChats] = useState({});
  const [allowedCategories, setAllowedCategories] = useState([]);
  const [showReviewShadow, setShowReviewShadow] = useState(false);
  const [showHistoryShadow, setShowHistoryShadow] = useState(false);
  const [showHistoryDetailShadow, setShowHistoryDetailShadow] = useState(false);
  const chatEndRef = useRef(null);

  const pagerRef = useRef(null);


  // Auto-scroll chat to bottom
  useEffect(() => {
    if (chatEndRef.current) {
      chatEndRef.current.scrollIntoView({ behavior: "smooth" });
    }
  }, [actionLogs, historyChats]);

  const handleSendHistoryMsg = () => {
    if (!historyInput.trim() || !selectedHistoryItem) return;
    const itemId = selectedHistoryItem.id;
    const newMsg = {
      sender: 'admin',
      text: historyInput,
      time: '관리자 · 방금 전'
    };
    setHistoryChats(prev => ({
      ...prev,
      [itemId]: [...(prev[itemId] || []), newMsg]
    }));
    setHistoryInput("");
  };

  const handleHistoryApprove = async (item) => {
    let currentLogs = [];
    try {
      if (item.actionLogs && item.actionLogs.startsWith('[')) {
        currentLogs = JSON.parse(item.actionLogs);
      }
    } catch(e) {}
    
    const newLog = { 
      text: historyInput.trim() ? `[${historyInput.trim()}] 승인되었습니다.` : '승인되었습니다.', 
      type: 'approve', 
      sender: 'admin', 
      isDeleted: false, 
      time: new Date().toISOString() 
    };
    const newLogs = [...currentLogs, newLog];
    const newLogsStr = JSON.stringify(newLogs);
    
    await updateSettlementStatus(item.id, '승인완료', newLogsStr);
    setSelectedHistoryItem(prev => ({ 
      ...prev, 
      status: '승인완료', 
      actionLogs: newLogsStr,
      reject_reason: newLogsStr
    }));
    setHistoryInput("");
  };

  const handleHistoryReject = async (item) => {
    let currentLogs = [];
    try {
      if (item.actionLogs && item.actionLogs.startsWith('[')) {
        currentLogs = JSON.parse(item.actionLogs);
      }
    } catch(e) {}
    
    const displayMsg = historyInput.trim() 
       ? `[${historyInput.trim()}] 반려되었습니다.` 
       : `[${item.violationLog || "사용자가 입력한 예외사유"}] 건은 반려되었습니다.`;
       
    const newLog = { 
      text: displayMsg, 
      type: 'reject', 
      sender: 'admin', 
      isDeleted: false, 
      time: new Date().toISOString() 
    };
    const newLogs = [...currentLogs, newLog];
    const newLogsStr = JSON.stringify(newLogs);
    
    await updateSettlementStatus(item.id, '반려', newLogsStr);
    setSelectedHistoryItem(prev => ({ 
      ...prev, 
      status: '반려', 
      actionLogs: newLogsStr,
      reject_reason: newLogsStr
    }));
    setHistoryInput("");
  };

  const updateSettlementStatus = async (id, status, rejectReason = null) => {
    const { error } = await supabase
      .from('settlements')
      .update({ status, reject_reason: rejectReason })
      .eq('id', id);

    if (error) {
      console.error("Error updating status:", error);
      customAlert("상태 업데이트에 실패했습니다.");
    } else {
      // Refresh data
      fetchData();
    }
  };

  const handleApprove = (id) => {
    const msg = document.getElementById('reviewMsgInput').value;
    const newLog = { text: msg ? `[${msg}] 승인되었습니다.` : '승인되었습니다.', type: 'approve', sender: 'admin', isDeleted: false, time: new Date().toISOString() };
    const newLogs = [...actionLogs, newLog];
    setActionLogs(newLogs);
    updateSettlementStatus(id, '승인완료', JSON.stringify(newLogs));
    document.getElementById('reviewMsgInput').value = '';
  };

  const handleReject = (id) => {
    const msg = document.getElementById('reviewMsgInput').value;
    const currentReview = allPendingRequests[reviewIndex] || null;
    const displayMsg = msg 
       ? `[${msg}] 반려되었습니다.` 
       : `[${currentReview?.item.violationLog || "사용자가 입력한 예외사유"}] 건은 반려되었습니다.`;
    const newLog = { text: displayMsg, type: 'reject', sender: 'admin', isDeleted: false, time: new Date().toISOString() };
    const newLogs = [...actionLogs, newLog];
    setActionLogs(newLogs);
    updateSettlementStatus(id, '반려', JSON.stringify(newLogs));
    document.getElementById('reviewMsgInput').value = '';
  };

  // Prevent background scroll
  useEffect(() => {
    if (isReviewPanelOpen || selectedUser) {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = 'unset';
    }
    return () => {
      document.body.style.overflow = 'unset';
    };
  }, [isReviewPanelOpen, selectedUser]);

  const toggleExpand = (e, id) => {
    e.stopPropagation();
    setExpandedUsers(prev => ({ ...prev, [id]: !prev[id] }));
  };

  const [rawSettlements, setRawSettlements] = useState([]);
  const [allProfiles, setAllProfiles] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const checkSession = async () => {
      // 로컬 개발 환경(localhost)인 경우 테스트 편의성을 위해 자동 로그인 우회 (로그아웃 이력 없을 때만)
      if ((window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1') && sessionStorage.getItem('logoutTriggered') !== 'true') {
        sessionStorage.setItem('isAdminLoggedIn', 'true');
        setIsAdminLoggedIn(true);
        fetchData();
        setCheckingSession(false);
        return;
      }

      // 1. sessionStorage에 로그인 완료 플래그가 있는지 확인
      if (sessionStorage.getItem('isAdminLoggedIn') === 'true') {
        setIsAdminLoggedIn(true);
        fetchData();
        setCheckingSession(false);
        return;
      }

      // 2. 로그인 페이지(showroom)에서 window.open으로 열렸는지 referrer 확인
      if (document.referrer && (document.referrer.includes('daum-showroom.vercel.app') || document.referrer.includes('daum-showroom'))) {
        sessionStorage.setItem('isAdminLoggedIn', 'true');
        setIsAdminLoggedIn(true);
        fetchData();
        setCheckingSession(false);
        return;
      }

      // 3. 로그인 페이지(showroom)에서 로그인 성공 후 리다이렉트되어 넘어왔는지 확인 (?login=success)
      const urlParams = new URLSearchParams(window.location.search);
      if (urlParams.get('login') === 'success') {
        sessionStorage.setItem('isAdminLoggedIn', 'true');
        setIsAdminLoggedIn(true);
        fetchData();
        setCheckingSession(false);
        // URL에서 쿼리 파라미터 깔끔하게 제거
        window.history.replaceState({}, document.title, window.location.pathname);
        return;
      }

      // 4. Supabase 세션도 추가 확인 (동일 도메인 세션 유지용 및 잘먹 지정 어드민 연동)
      const { data: { session } } = await supabase.auth.getSession();
      if (session) {
        const email = session.user?.email;
        
        // Fetch designated admins from settlements
        const { data: sData } = await supabase
          .from('settlements')
          .select('*')
          .eq('user_name', '__SYSTEM_ADMINS__')
          .order('created_at', { ascending: false })
          .limit(1);
          
        let isDesignatedAdmin = false;
        if (sData && sData.length > 0) {
          try {
            const adminsList = JSON.parse(sData[0].exc_text || '[]');
            isDesignatedAdmin = adminsList.includes(email);
          } catch(e) {
            console.error(e);
          }
        }
        
        if (isDesignatedAdmin) {
          sessionStorage.setItem('isAdminLoggedIn', 'true');
          setIsAdminLoggedIn(true);
          fetchData();
          setCheckingSession(false);
          return;
        }
      }
      
      // If we reach here, we are not logged in and session check is complete.
      // We will show the premium admin login form directly on admin.html.
      setCheckingSession(false);
    };
    checkSession();
  }, []);

  const [adminLastSeen, setAdminLastSeen] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem('adminLastSeen') || '{}');
    } catch(e) { return {}; }
  });

  const markAsReadByAdmin = (id, time) => {
    const next = { ...adminLastSeen, [id]: time };
    setAdminLastSeen(next);
    localStorage.setItem('adminLastSeen', JSON.stringify(next));
  };

  const fetchData = async () => {
    setLoading(true);
    const { data: sData, error: sError } = await supabase
      .from('settlements')
      .select('*')
      .order('created_at', { ascending: false });
    if (!sError) {
      const filtered = (sData || []).filter(s => !s.user_name || !s.user_name.startsWith("__SYSTEM_"));
      setRawSettlements(filtered);
    }

    const { data: pData, error: pError } = await supabase
      .from('profiles')
      .select('*');
    if (!pError) {
      const seenEmails = new Set();
      const mappedProfiles = (pData || [])
        .filter(p => {
          const em = (p.email || "").trim().toLowerCase();
          if (!em) return true;
          if (seenEmails.has(em)) return false;
          seenEmails.add(em);
          return true;
        })
        .map(p => ({
          ...p,
          department: p.department === "본부" ? "개발" : p.department
        }));
      setAllProfiles(mappedProfiles);
    }
    
    await fetchAnnualLeaves();
    await fetchAdminEmails();
    await fetchDeactivatedEmails();
    await fetchHiddenEmails();
    
    setLoading(false);
  };

  const fetchCategories = async () => {
    const { data, error } = await supabase.from('allowed_categories').select('name').order('created_at', { ascending: false });
    if (!error) setAllowedCategories(data.map(d => d.name));
    else setAllowedCategories(["음식점","한식","중식","일식","양식","분식","카페","커피전문점","제과점","베이커리","편의점","슈퍼마켓","백화점","푸드코트"]);
  };

  useEffect(() => {
    fetchCategories();
  }, []);

  const [selectedMonth, setSelectedMonth] = useState(() => {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, '0');
    return `${y}.${m}`;
  });

  const selectedMonthNum = useMemo(() => {
    if (selectedMonth && selectedMonth.includes('.')) {
      return selectedMonth.split('.')[1];
    }
    return '';
  }, [selectedMonth]);

  const monthOptions = useMemo(() => {
    const options = [];
    const now = new Date();
    for (let i = 3; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const y = d.getFullYear();
      const m = String(d.getMonth() + 1).padStart(2, '0');
      options.push(`${y}.${m}`);
    }
    return options;
  }, []);

  const handlePrevMonth = () => {
    const idx = monthOptions.indexOf(selectedMonth);
    if (idx > 0) setSelectedMonth(monthOptions[idx - 1]);
  };

  const handleNextMonth = () => {
    const idx = monthOptions.indexOf(selectedMonth);
    if (idx < monthOptions.length - 1) setSelectedMonth(monthOptions[idx + 1]);
  };

  // Auto-switch to "Pending" if exists on month change, otherwise "All"
  useEffect(() => {
    if (rawSettlements.length > 0) {
      const hiddenEmailsLower = hiddenEmails.map(e => (e || "").trim().toLowerCase());
      const activeNamesSet = new Set(
        allProfiles
          .filter(p => !hiddenEmailsLower.includes((p.email || "").trim().toLowerCase()))
          .map(p => p.full_name || p.name)
          .filter(Boolean)
      );
      const monthFiltered = rawSettlements
        .filter(s => s.date && s.date.startsWith(selectedMonth.replace('.', '-')))
        .filter(s => !isSettlementHiddenOrDeactivated(s, allProfiles, hiddenEmailsLower, activeNamesSet));
      const hasPending = monthFiltered.some(s => s.status === "예외요청" || s.status === "보류");
      setFilterType(hasPending ? "pending" : "all");
    }
  }, [selectedMonth, rawSettlements, allProfiles, hiddenEmails]);

  const monthlyUsers = useMemo(() => transformData(rawSettlements, allProfiles, selectedMonth, adminLastSeen, annualLeaves, deactivatedEmails, hiddenEmails), [rawSettlements, allProfiles, selectedMonth, adminLastSeen, annualLeaves, deactivatedEmails, hiddenEmails]);
  
  const pathLabel = useMemo(() => {
    if (currentView === "categories") return "관리자 > 업종관리";
    if (currentView === "print") return "관리자 > 영수증출력";
    if (currentView === "leaves") return "관리자 > 연차관리";
    if (isReviewPanelOpen) return "관리자 > 정산 신청 리뷰";
    if (selectedUser) {
      if (selectedHistoryItem) return `관리자 > 사용자 상세(${selectedUser.name}) > 채팅`;
      return `관리자 > 사용자 상세(${selectedUser.name}) > 목록`;
    }
    return "관리자 > 대시보드";
  }, [currentView, isReviewPanelOpen, selectedUser, selectedHistoryItem]);

  const allPendingRequests = useMemo(() => {
    const requests = [];
    const hiddenEmailsLower = hiddenEmails.map(e => (e || "").trim().toLowerCase());
    const activeNamesSet = new Set(
      allProfiles
        .filter(p => !hiddenEmailsLower.includes((p.email || "").trim().toLowerCase()))
        .map(p => p.full_name || p.name)
        .filter(Boolean)
    );
    rawSettlements
      .filter(s => s.date && s.date.startsWith(selectedMonth.replace('.', '-')))
      .filter(s => !isSettlementHiddenOrDeactivated(s, allProfiles, hiddenEmailsLower, activeNamesSet))
      .forEach(s => {
      if (s.status === "예외요청" || s.status === "보류" || s.status === "반려" || (s.status === "승인완료" && (s.exc_text || s.excText))) {
        // "Replaced" logic: Is there another settlement for the same user on the same date with different ID?
        // We consider it replaced if:
        // 1. There is ANY settlement with status "승인완료" on that day.
        // 2. OR there is a NEWER settlement (higher ID) on that day.
        const sEmail = (s.user_email || "").trim().toLowerCase();
        const sameDayRecords = rawSettlements.filter(o => {
          const oEmail = (o.user_email || "").trim().toLowerCase();
          const sameUser = (sEmail && oEmail)
            ? oEmail === sEmail
            : (o.user_name || o.userName || o.full_name) === (s.user_name || s.userName || s.full_name);
          return sameUser && o.date === s.date;
        });
        
        const hasApprovedOnDay = sameDayRecords.some(o => o.status === "승인완료");
        
        let isReplaced = false;
        if (hasApprovedOnDay) {
          // If something is approved, everything NOT approved is replaced
          isReplaced = s.status !== "승인완료";
        } else {
          // If nothing approved, only the LATEST created one is NOT replaced
          const latest = [...sameDayRecords].sort((a, b) => {
            const timeA = a.created_at ? new Date(a.created_at).getTime() : 0;
            const timeB = b.created_at ? new Date(b.created_at).getTime() : 0;
            // If created_at missing, fallback to ID compare (if numeric) or array order
            if (timeA === timeB) return parseInt(b.id) - parseInt(a.id);
            return timeB - timeA;
          })[0];
          isReplaced = String(s.id) !== String(latest?.id);
        }

        const matchedProfile = findProfileForSettlement(allProfiles, s);
        requests.push({ 
          user: { 
            name: s.user_name || "미지정",
            email: sEmail || (matchedProfile?.email || "").trim().toLowerCase(),
            department: matchedProfile?.department || "기타"
          }, 
          item: {
            id: s.id,
            date: s.date + " " + (s.time || ""),
            time: s.time,
            amount: parseInt(s.amount || 0),
            desc: s.store_name || s.storeName || "상호명 없음",
            category: s.category,
            violation: true,
            violationLog: s.exc_text || s.excText,
            status: s.status,
            image_url: s.image_url,
            reject_reason: s.reject_reason || s.rejectReason,
            isReplaced
          }
        });
      }
    });
    return requests;
  }, [rawSettlements, selectedMonth, allProfiles, hiddenEmails]);

  const [printSelectedDept, setPrintSelectedDept] = useState("전체");
  const [printSearchEmployee, setPrintSearchEmployee] = useState("");
  const [printViewMode, setPrintViewMode] = useState("card");

  const uniqueDepartments = useMemo(() => {
    const depts = new Set();
    allProfiles.forEach(p => {
      if (p.department && p.department !== "어드민") depts.add(p.department);
    });
    return ["전체", ...Array.from(depts)];
  }, [allProfiles]);

  const printDeptMemberCounts = useMemo(() => {
    const deactivatedLower = deactivatedEmails.map(e => (e || "").toLowerCase());
    const hiddenLower = hiddenEmails.map(e => (e || "").toLowerCase());
    
    const counts = {};
    let totalCount = 0;
    
    allProfiles.forEach(p => {
      const email = (p.email || "").toLowerCase();
      if (deactivatedLower.includes(email) || hiddenLower.includes(email)) return;
      if (p.department === "어드민") return;
      
      const dept = p.department || "기타";
      counts[dept] = (counts[dept] || 0) + 1;
      totalCount += 1;
    });
    
    return { ...counts, "전체": totalCount };
  }, [allProfiles, deactivatedEmails, hiddenEmails]);

  const printFilteredEmployees = useMemo(() => {
    const deactivatedLower = deactivatedEmails.map(e => (e || "").toLowerCase());
    const hiddenLower = hiddenEmails.map(e => (e || "").toLowerCase());
    
    return allProfiles
      .filter(p => {
        const email = (p.email || "").toLowerCase();
        if (deactivatedLower.includes(email) || hiddenLower.includes(email)) return false;
        if (p.department === "어드민") return false;
        
        if (printSelectedDept !== "전체") {
          return p.department === printSelectedDept;
        }
        return true;
      })
      .map(p => p.full_name || p.name)
      .filter(Boolean)
      .sort((a, b) => a.localeCompare(b, 'ko'));
  }, [allProfiles, printSelectedDept, deactivatedEmails, hiddenEmails]);

  const approvedSettlementsForMonth = useMemo(() => {
    const hiddenEmailsLower = hiddenEmails.map(e => (e || "").trim().toLowerCase());
    const activeNamesSet = new Set(
      allProfiles
        .filter(p => !hiddenEmailsLower.includes((p.email || "").trim().toLowerCase()))
        .map(p => p.full_name || p.name)
        .filter(Boolean)
    );
    return rawSettlements.filter(s => 
      s.status === "승인완료" && 
      s.date && 
      s.date.startsWith(selectedMonth.replace('.', '-')) &&
      !isSettlementHiddenOrDeactivated(s, allProfiles, hiddenEmailsLower, activeNamesSet)
    );
  }, [rawSettlements, selectedMonth, allProfiles, hiddenEmails]);

  const filteredApprovedSettlements = useMemo(() => {
    return approvedSettlementsForMonth.filter(s => {
      const userProfile = findProfileForSettlement(allProfiles, s);
      const userDept = userProfile?.department || "기타";
      const matchDept = printSelectedDept === "전체" || userDept === printSelectedDept;
      const matchEmployee = !printSearchEmployee.trim() || 
        (s.user_name && s.user_name.toLowerCase().includes(printSearchEmployee.toLowerCase()));
      return matchDept && matchEmployee;
    });
  }, [approvedSettlementsForMonth, allProfiles, printSelectedDept, printSearchEmployee]);

  const totalSelectedAmount = useMemo(() => {
    return filteredApprovedSettlements
      .filter(s => selectedPrintIds.has(s.id))
      .reduce((sum, s) => sum + parseInt(s.amount || 0), 0);
  }, [filteredApprovedSettlements, selectedPrintIds]);

  const [usersSortField, setUsersSortField] = useState("name");
  const [usersSortAsc, setUsersSortAsc] = useState(true);
  const [showActiveOnly, setShowActiveOnly] = useState(true);

  const filteredAdminsProfiles = useMemo(() => {
    const list = allProfiles.filter(p => {
      if (adminsSelectedDept !== "전체" && p.department !== adminsSelectedDept) {
        return false;
      }
      if (adminsSearchEmployee.trim() !== "") {
        const name = (p.full_name || p.name || "").toLowerCase();
        if (!name.includes(adminsSearchEmployee.toLowerCase())) {
          return false;
        }
      }
      if (p.email === 'admin@daumit.net') return false;

      // 비활성 사용자 제외 필터 (저장된 DB 기준)
      if (showActiveOnly) {
        const isDeactivated = deactivatedEmails.map(e => (e || "").toLowerCase()).includes((p.email || "").toLowerCase());
        if (isDeactivated) return false;
      }

      return true;
    });

    list.sort((a, b) => {
      const nameA = a.full_name || a.name || "";
      const nameB = b.full_name || b.name || "";
      const deptA = a.department || "기타";
      const deptB = b.department || "기타";
      const emailA = a.email || "";
      const emailB = b.email || "";
      const statusA = localHidden.includes(a.email) ? "히든" : (localDeactivated.includes(a.email) ? "비활성" : "활성");
      const statusB = localHidden.includes(b.email) ? "히든" : (localDeactivated.includes(b.email) ? "비활성" : "활성");
      const adminA = localAdmins.includes(a.email) ? "어드민" : "일반";
      const adminB = localAdmins.includes(b.email) ? "어드민" : "일반";

      let valA, valB;
      if (usersSortField === "name") {
        valA = nameA;
        valB = nameB;
      } else if (usersSortField === "dept") {
        valA = deptA;
        valB = deptB;
      } else if (usersSortField === "email") {
        valA = emailA;
        valB = emailB;
      } else if (usersSortField === "status") {
        valA = statusA;
        valB = statusB;
      } else if (usersSortField === "admin") {
        valA = adminA;
        valB = adminB;
      }

      if (typeof valA === "string") {
        return usersSortAsc 
          ? valA.localeCompare(valB, 'ko') 
          : valB.localeCompare(valA, 'ko');
      } else {
        return usersSortAsc ? valA - valB : valB - valA;
      }
    });

    return list;
  }, [allProfiles, adminsSelectedDept, adminsSearchEmployee, usersSortField, usersSortAsc, localAdmins, localDeactivated, localHidden, showActiveOnly]);

  const [leavesSortField, setLeavesSortField] = useState("name");
  const [leavesSortAsc, setLeavesSortAsc] = useState(true);

  const [printSortField, setPrintSortField] = useState("upload"); // 기본값 'upload'로 변경
  const [printSortAsc, setPrintSortAsc] = useState(false);

  const sortedFilteredApprovedSettlements = useMemo(() => {
    const list = [...filteredApprovedSettlements];
    if (!printSortField) return list;

    list.sort((a, b) => {
      let valA, valB;
      if (printSortField === "date") {
        valA = a.date || "";
        valB = b.date || "";
      } else if (printSortField === "user") {
        valA = a.user_name || "";
        valB = b.user_name || "";
      } else if (printSortField === "store") {
        valA = a.store_name || a.storeName || "";
        valB = b.store_name || b.storeName || "";
      } else if (printSortField === "category") {
        valA = a.category || "";
        valB = b.category || "";
      } else if (printSortField === "amount") {
        valA = parseInt(a.amount || 0);
        valB = parseInt(b.amount || 0);
      } else if (printSortField === "upload") {
        valA = a.created_at || a.id || "";
        valB = b.created_at || b.id || "";
      }

      if (typeof valA === "string") {
        return printSortAsc 
          ? valA.localeCompare(valB, 'ko') 
          : valB.localeCompare(valA, 'ko');
      } else {
        return printSortAsc ? valA - valB : valB - valA;
      }
    });

    return list;
  }, [filteredApprovedSettlements, printSortField, printSortAsc]);

  useEffect(() => {
    if (currentView === "print") {
      setSelectedPrintIds(new Set(filteredApprovedSettlements.map(s => s.id)));
    }
  }, [currentView, filteredApprovedSettlements]);

  const handleAddCategory = async () => {
    const trimmed = newCategoryName.trim();
    if (!trimmed) return;
    
    if (allowedCategories.includes(trimmed)) {
      customAlert('이미 등록된 업종입니다.');
      return;
    }

    const { error } = await supabase.from('allowed_categories').insert([{ name: trimmed }]);
    if (error) {
      console.error(error);
      if (error.code === '23505') {
        customAlert('이미 등록된 업종입니다.');
      } else {
        customAlert('업종 추가에 실패했습니다.');
      }
    } else {
      setNewCategoryName("");
      fetchCategories();
    }
  };

  const handleDeleteCategory = (name) => {
    customConfirm(`"${name}" 업종을 허용 목록에서 삭제하시겠습니까?`, async () => {
      const { error } = await supabase.from('allowed_categories').delete().eq('name', name);
      if (error) {
        console.error(error);
        customAlert('업종 삭제에 실패했습니다.');
      } else {
        fetchCategories();
      }
    });
  };

  const handleExcelUpload = (e) => {
    const file = e.target.files[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      try {
        const data = new Uint8Array(event.target.result);
        const workbook = XLSX.read(data, { type: 'array' });
        const sheetName = workbook.SheetNames[0];
        const sheet = workbook.Sheets[sheetName];
        const rows = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: "" });
        
        console.log("Excel parsed 2D rows:", rows);

        // 1. 스마트 연차 대상 월 판별 (파일명 및 파일 본문 스캔)
        let targetYear = new Date().getFullYear();
        let targetMonth = null;

        // 파일명 검사 (예: 26.05 식대.xlsx -> 2026.05)
        const cleanFileName = file.name.replace(/\s+/g, "");
        const dateMatch = cleanFileName.match(/(\d{2,4})[.-](\d{2})/);
        if (dateMatch) {
          let yStr = dateMatch[1];
          let mStr = dateMatch[2];
          targetYear = yStr.length === 2 ? 2000 + parseInt(yStr) : parseInt(yStr);
          targetMonth = parseInt(mStr);
        } else {
          const monthMatch = cleanFileName.match(/(\d{1,2})월/);
          if (monthMatch) {
            targetMonth = parseInt(monthMatch[1]);
          }
        }

        // 파일 본문 검사 (상단 10줄 스캔하여 "* 05월 식대..." 등 탐색)
        for (let r = 0; r < Math.min(rows.length, 10); r++) {
          const row = rows[r];
          if (!Array.isArray(row)) continue;
          for (let c = 0; c < row.length; c++) {
            const cellVal = String(row[c] || "");
            if (!cellVal) continue;
            
            const mMatch = cellVal.match(/(\d{1,2})\s*월/);
            if (mMatch) {
              targetMonth = parseInt(mMatch[1]);
            }
            const yMatch = cellVal.match(/(\d{2,4})\s*년/);
            if (yMatch) {
              let yStr = yMatch[1];
              targetYear = yStr.length === 2 ? 2000 + parseInt(yStr) : parseInt(yStr);
            }
          }
        }

        let finalMonthStr = selectedMonth;
        if (targetMonth && targetMonth >= 1 && targetMonth <= 12) {
          if (selectedMonth && selectedMonth.includes('.')) {
            const [defY] = selectedMonth.split('.').map(Number);
            if (!isNaN(defY) && !dateMatch) targetYear = defY; // 파일명에 연도가 없었던 경우에만 기존 선택월 연도 활용
          }
          finalMonthStr = `${targetYear}.${String(targetMonth).padStart(2, '0')}`;
        }
        
        console.log("Detected target month:", finalMonthStr);

        // 2. 진짜 헤더 행 탐색
        let headerRowIdx = -1;
        let nameColIdx = -1;
        let leaveColIdx = -1;

        for (let r = 0; r < rows.length; r++) {
          const row = rows[r];
          if (!Array.isArray(row)) continue;
          
          for (let c = 0; c < row.length; c++) {
            const cellVal = String(row[c] || "").replace(/\s+/g, "");
            if (cellVal === "성명" || cellVal === "이름" || cellVal === "사원명" || cellVal === "사용자") {
              nameColIdx = c;
              headerRowIdx = r;
            }
          }
          if (headerRowIdx !== -1) {
            for (let c = 0; c < row.length; c++) {
              const cellVal = String(row[c] || "").replace(/\s+/g, "");
              if (cellVal === "연차사용일" || cellVal === "연차사용" || cellVal === "연차" || cellVal === "휴가" || cellVal === "연차사용일수" || cellVal === "사용일수" || cellVal === "일수") {
                leaveColIdx = c;
              }
            }
            break;
          }
        }

        if (headerRowIdx === -1 || nameColIdx === -1 || leaveColIdx === -1) {
          customAlert("엑셀 파일에서 '성명'과 '연차 사용일' 열을 찾을 수 없습니다. (헤더 행을 스캔하지 못했습니다)");
          return;
        }

        const parsedLeaves = {};
        for (let r = headerRowIdx + 1; r < rows.length; r++) {
          const row = rows[r];
          if (!row || !row[nameColIdx]) continue;
          
          const name = String(row[nameColIdx]).trim();
          if (name === "합계" || name.includes("근무일") || name.includes("순번") || name.includes("성명")) continue;
          
          const leaveVal = parseFloat(row[leaveColIdx]) || 0;
          parsedLeaves[name] = leaveVal;
        }

        if (Object.keys(parsedLeaves).length === 0) {
          customAlert("엑셀 파일에서 유효한 직원 데이터를 파싱하지 못했습니다.");
          return;
        }

        const hasExistingData = Object.keys(annualLeaves).some(name => (annualLeaves[name]?.[finalMonthStr] || 0) > 0);

        const updateState = () => {
          setSelectedMonth(finalMonthStr);

          setAnnualLeaves(prev => {
            const next = { ...prev };
            Object.keys(next).forEach(name => {
              if (next[name]) {
                delete next[name][finalMonthStr];
              }
            });
            Object.keys(parsedLeaves).forEach(name => {
              if (!next[name]) next[name] = {};
              next[name][finalMonthStr] = parsedLeaves[name];
            });
            return next;
          });

          customAlert(`엑셀 파일 분석 결과, [${finalMonthStr}] 데이터로 인식되어 연차가 임시 적용되었습니다. 하단의 '변경사항 저장'을 눌러야 최종 저장됩니다.`, "success");
        };

        if (hasExistingData) {
          customConfirm(`선택된 월 [${finalMonthStr}]에 이미 연차 데이터가 존재합니다. 업로드 시 기존 데이터가 삭제되고 새로운 엑셀 데이터로 대체됩니다. 진행하시겠습니까?`, updateState);
        } else {
          updateState();
        }
      } catch (err) {
        console.error("Excel parse error:", err);
        customAlert("엑셀 파일을 파싱하는 도중 오류가 발생했습니다.");
      }
    };
    reader.readAsArrayBuffer(file);
  };

  const handleSaveLeaves = async () => {
    setLoading(true);
    try {
      const currentMonthLeaves = {};
      Object.keys(annualLeaves).forEach(name => {
        const val = annualLeaves[name]?.[selectedMonth] || 0;
        if (val > 0) {
          currentMonthLeaves[name] = val;
        }
      });

      const [y, m] = selectedMonth.split(".");
      const dateVal = `${y}-${m}-01`;

      const payload = {
        user_name: "__SYSTEM_ANNUAL_LEAVES__",
        store_name: "System Config",
        category: "시스템",
        status: "승인완료",
        date: dateVal,
        exc_text: JSON.stringify(currentMonthLeaves),
        amount: 0
      };

      const { error } = await supabase.from('settlements').insert([payload]);

      if (error) {
        console.error("Error saving annual leaves:", error);
        customAlert("연차 정보 저장에 실패했습니다: " + error.message);
      } else {
        customAlert("연차 정보가 성공적으로 저장되었습니다.", "success");
        setOriginalAnnualLeaves(JSON.parse(JSON.stringify(annualLeaves)));
        fetchData();
      }
    } catch (e) {
      console.error(e);
      customAlert("연차 정보 저장 중 오류가 발생했습니다.");
    } finally {
      setLoading(false);
    }
  };


  useEffect(() => {
    if (isReviewPanelOpen && pagerRef.current) {
      const activeChip = pagerRef.current.children[reviewIndex];
      if (activeChip) {
        activeChip.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
      }
    }
    const currentReview = allPendingRequests[reviewIndex] || null;
    if (currentReview && currentReview.item.reject_reason) {
       try {
          if (currentReview.item.reject_reason.startsWith('[')) {
             const parsed = JSON.parse(currentReview.item.reject_reason);
             setActionLogs(Array.isArray(parsed) ? parsed : []);
          } else {
             const type = currentReview.item.status === '승인완료' ? 'approve' : 'reject';
             setActionLogs([{ text: `[${currentReview.item.reject_reason}] ${type === 'approve' ? '승인' : '반려'}되었습니다.`, type, sender: 'admin', isDeleted: false }]);
          }
       } catch (e) {
          setActionLogs([]);
       }
    } else if (currentReview && (currentReview.item.status === '반려' || currentReview.item.status === '승인완료')) {
        const type = currentReview.item.status === '승인완료' ? 'approve' : 'reject';
        const msg = currentReview.item.status === '반려' && currentReview.item.violationLog 
           ? `[${currentReview.item.violationLog}] 건은 반려되었습니다.`
           : `${type === 'approve' ? '승인 완료!' : '반려되었습니다.'}`;
        setActionLogs([{ text: msg, type, sender: type === 'approve' ? 'ai' : 'admin', isDeleted: false }]);
    } else {
       setActionLogs([]);
    }

    const input = document.getElementById('reviewMsgInput');
    if (input) input.value = '';

    // Mark as read by admin
    if (currentReview && isReviewPanelOpen) {
       try {
          const rr = currentReview.item.reject_reason;
          if (rr && rr.startsWith('[')) {
             const logs = JSON.parse(rr);
             const lastUser = logs.slice().reverse().find(l => l.sender === 'user' && !l.isDeleted);
             if (lastUser && lastUser.time) {
                markAsReadByAdmin(currentReview.item.id, lastUser.time);
             }
          }
       } catch(e) {}
    }

    // Scroll active pager item into view
    setTimeout(() => {
      const activeItem = document.getElementById(`pager-item-${reviewIndex}`);
      if (activeItem && pagerRef.current) {
        activeItem.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' });
      }
    }, 50);
  }, [reviewIndex, isReviewPanelOpen, allPendingRequests]);

  // Mark history item as read when selected
  useEffect(() => {
    if (selectedHistoryItem && selectedHistoryItem.actionLogs) {
      try {
        const rr = selectedHistoryItem.actionLogs;
        if (rr && rr.startsWith('[')) {
          const logs = JSON.parse(rr);
          const lastUser = logs.slice().reverse().find(l => l.sender === 'user' && !l.isDeleted);
          if (lastUser && lastUser.time) {
            markAsReadByAdmin(selectedHistoryItem.id, lastUser.time);
          }
        }
      } catch (e) {
        console.error("Error marking history as read:", e);
      }
    }
  }, [selectedHistoryItem]);

  const totals = useMemo(() => {
    const monthFiltered = rawSettlements.filter(s => s.date && s.date.startsWith(selectedMonth.replace('.', '-')));
    const dailyAllowance = getDailyMealAllowance(selectedMonth);
    
    // 승인된 금액(한도 내) 합계
    const total = monthlyUsers.reduce((acc, u) => acc + Math.min(u.approvedSpent, u.monthWeekdays * dailyAllowance), 0);
      
    // 보류 중인 금액 합계
    // Use monthlyUsers to get consistent counts with the tabs/cards
    const pendingTotal = monthlyUsers.reduce((acc, u) => acc + u.pendingCount, 0);
    const pendingPeople = monthlyUsers.filter(u => u.pendingCount > 0).length;
    const pendingSpentTotal = monthlyUsers.reduce((acc, u) => acc + u.pendingSpent, 0);
    const unreadTotal = monthlyUsers.reduce((acc, u) => acc + (u.unreadCount || 0), 0);
    
    const activePeople = monthlyUsers.filter(u => u.count > 0).length; // Keep for metrics if needed
    const approvedPeople = monthlyUsers.filter(u => u.count > 0 && u.pendingCount === 0).length;
    const totalPeople = monthlyUsers.length;
    
    return { total, pendingSpentTotal, pendingTotal, pendingPeople, unreadTotal, approvedPeople, activePeople, totalPeople };
  }, [rawSettlements, selectedMonth, monthlyUsers]);

  const printFilteredUsersTotal = useMemo(() => {
    if (!printSearchEmployee.trim()) return totals?.total || 0;
    const query = printSearchEmployee.toLowerCase().trim();
    const dailyAllowance = getDailyMealAllowance(selectedMonth);
    return monthlyUsers
      .filter(u => u.name && u.name.toLowerCase().includes(query))
      .reduce((acc, u) => acc + Math.min(u.approvedSpent, u.monthWeekdays * dailyAllowance), 0);
  }, [monthlyUsers, printSearchEmployee, totals, selectedMonth]);


  const handleLogout = async () => {
    await supabase.auth.signOut();
    sessionStorage.removeItem('isAdminLoggedIn');
    sessionStorage.setItem('logoutTriggered', 'true');
    setIsAdminLoggedIn(false);
    window.location.href = 'https://daum-showroom.vercel.app/admin/login.html?brand=zal';
  };

  const handleDownloadZip = async () => {
    const targets = rawSettlements.filter(s => 
      s.status === "승인완료" && 
      s.date && 
      s.date.startsWith(selectedMonth.replace('.', '-')) &&
      selectedPrintIds.has(s.id) &&
      s.image_url
    );

    if (targets.length === 0) {
      customAlert("선택된 내역 중 다운로드 가능한 영수증 이미지가 없습니다.");
      return;
    }

    setIsDownloadingZip(true);
    setZipDownloadProgress(`0 / ${targets.length}`);

    try {
      const zip = new JSZip();
      
      for (let i = 0; i < targets.length; i++) {
        const item = targets[i];
        setZipDownloadProgress(`${i + 1} / ${targets.length}`);

        const response = await fetch(item.image_url);
        if (!response.ok) throw new Error("Image fetch failed");
        
        const blob = await response.blob();
        
        const u = new URL(item.image_url);
        const pathname = u.pathname;
        let ext = pathname.split('.').pop() || "png";
        if (ext.length > 4 || !/^[a-zA-Z0-9]+$/.test(ext)) {
          ext = "png";
        }
        
        const userProfile = findProfileForSettlement(allProfiles, item);
        const dept = userProfile?.department || "기타";
        
        const fileName = `${item.date}_${dept}_${item.user_name || "미지정"}_${parseInt(item.amount || 0)}.${ext}`;
        
        zip.file(fileName, blob);
      }

      setZipDownloadProgress("압축 중...");
      const content = await zip.generateAsync({ type: "blob" });
      
      const link = document.createElement("a");
      link.href = URL.createObjectURL(content);
      link.download = `${selectedMonth}_승인영수증_이미지.zip`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(link.href);
      
      customAlert("성공적으로 영수증 ZIP 압축파일을 생성하여 다운로드했습니다.", "success");
    } catch (e) {
      console.error(e);
      customAlert("이미지 다운로드 및 압축 중 에러가 발생했습니다.");
    } finally {
      setIsDownloadingZip(false);
      setZipDownloadProgress("");
    }
  };

  const filteredUsers = useMemo(() => {
    let list = [...monthlyUsers].filter(u => u.department !== "어드민" && u.name !== "관리자");
    if (filterType === "pending") {
      list = list.filter(u => u.pendingCount > 0);
    } else if (filterType === "approved") {
      list = list.filter(u => u.count > 0 && u.pendingCount === 0);
    } 
    // "all" view shows everyone including 0 usage
    
    if (userSortType === "name") {
      list.sort((a, b) => a.name.localeCompare(b.name, 'ko'));
    } else if (userSortType === "dept") {
      list.sort((a, b) => a.department.localeCompare(b.department, 'ko') || a.name.localeCompare(b.name, 'ko'));
    } else if (userSortType === "amount") {
      list.sort((a, b) => b.approvedSpent - a.approvedSpent || a.name.localeCompare(b.name, 'ko'));
    }
    
    return list;
  }, [monthlyUsers, filterType, userSortType]);

  const currentReview = allPendingRequests[reviewIndex] || null;

  const newMsgIdx = useMemo(() => {
     return allPendingRequests.findIndex(req => {
        if (!req.item.reject_reason) return false;
        try {
           const logs = JSON.parse(req.item.reject_reason);
           if (!Array.isArray(logs) || logs.length === 0) return false;
           const last = logs[logs.length - 1];
           const isNewUser = last.sender === 'user' && !last.isDeleted;
           if (isNewUser) {
              const seen = adminLastSeen[req.item.id];
              return !seen || new Date(last.time) > new Date(seen);
           }
        } catch(e) { return false; }
        return false;
     });
  }, [allPendingRequests, adminLastSeen]);

  const handleLoginSubmit = async (e) => {
    e.preventDefault();
    setLoginError("");
    setIsLoggingIn(true);
    
    try {
      const { data, error } = await supabase.auth.signInWithPassword({
        email: loginEmail,
        password: loginPassword
      });
      
      if (error) {
        setLoginError(error.message === "Invalid login credentials" ? "이메일 또는 비밀번호가 올바르지 않습니다." : error.message);
        setIsLoggingIn(false);
        return;
      }
      
      const email = data.user.email;
      
      // Check if user is deactivated
      const { data: deacData } = await supabase
        .from('settlements')
        .select('*')
        .eq('user_name', '__SYSTEM_DEACTIVATED_USERS__')
        .order('created_at', { ascending: false })
        .limit(1);
        
      if (deacData && deacData.length > 0) {
        try {
          const deactivatedList = JSON.parse(deacData[0].exc_text || '[]');
          if (deactivatedList.includes(email)) {
            await supabase.auth.signOut();
            setLoginError("비활성화된 계정입니다. 관리자에게 문의해 주세요.");
            setIsLoggingIn(false);
            return;
          }
        } catch(e) {
          console.error(e);
        }
      }

      // Fetch designated admins from settlements
      const { data: sData } = await supabase
        .from('settlements')
        .select('*')
        .eq('user_name', '__SYSTEM_ADMINS__')
        .order('created_at', { ascending: false })
        .limit(1);
        
      let isDesignatedAdmin = false;
      if (sData && sData.length > 0) {
        try {
          const adminsList = JSON.parse(sData[0].exc_text || '[]');
          isDesignatedAdmin = adminsList.includes(email);
        } catch(e) {
          console.error(e);
        }
      }
      
      if (isDesignatedAdmin) {
        sessionStorage.setItem('isAdminLoggedIn', 'true');
        sessionStorage.removeItem('logoutTriggered'); // Clear logout flag on successful login!
        setIsAdminLoggedIn(true);
        fetchData();
      } else {
        await supabase.auth.signOut();
        setLoginError("어드민 권한이 없는 계정입니다. 잘먹 직원에 가입 후 어드민으로 지정받으셔야 합니다.");
      }
    } catch(err) {
      setLoginError("로그인 중 오류가 발생했습니다: " + err.message);
    } finally {
      setIsLoggingIn(false);
    }
  };

  if (!isAdminLoggedIn) {
    if (checkingSession) {
      return (
        <div style={{ display: 'flex', width: '100vw', height: '100vh', background: '#fdfbf7', justifyContent: 'center', alignItems: 'center', fontFamily: "'Pretendard', sans-serif" }}>
          <div style={{ width: '48px', height: '48px', border: '5px solid #eaeaea', borderTop: '5px solid #FEC601', borderRadius: '50%', animation: 'spin 1s linear infinite' }}></div>
          <style>{`
            @keyframes spin {
              0% { transform: rotate(0deg); }
              100% { transform: rotate(360deg); }
            }
          `}</style>
        </div>
      );
    }

    window.location.href = 'https://daum-showroom.vercel.app/admin/login.html?brand=zal';
    return null;
  }

  return (
    <div className="admin-container">
      {/* Header */}
      <header className="admin-header">
        <div className="header-inner">
          <div className="logo-section" onClick={() => navigateWithConfirm("dashboard")} style={{ cursor: 'pointer' }}>
            <img src="/bi_zaleat.png" className="logo-img" alt="logo" />
            <div className="logo-text">
              <span className="brand-zal">ZAL</span><span className="sep">:</span>잘먹
            </div>
          </div>
          <div className="header-meta" style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            <button 
              className={`header-nav-btn desktop-only ${currentView === "categories" ? "active" : ""}`}
              onClick={() => navigateWithConfirm("categories")}
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                <line x1="8" y1="6" x2="21" y2="6"></line>
                <line x1="8" y1="12" x2="21" y2="12"></line>
                <line x1="8" y1="18" x2="21" y2="18"></line>
                <line x1="3" y1="6" x2="3.01" y2="6"></line>
                <line x1="3" y1="12" x2="3.01" y2="12"></line>
                <line x1="3" y1="18" x2="3.01" y2="18"></line>
              </svg>
              업종관리
            </button>
            <button 
              className={`header-nav-btn desktop-only ${currentView === "print" ? "active" : ""}`}
              onClick={() => navigateWithConfirm("print")}
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                <polyline points="6 9 6 2 18 2 18 9"></polyline>
                <path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"></path>
                <rect x="6" y="14" width="12" height="8"></rect>
              </svg>
              영수증출력
            </button>
            <button 
              className={`header-nav-btn desktop-only ${currentView === "leaves" ? "active" : ""}`}
              onClick={() => navigateWithConfirm("leaves")}
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                <rect x="3" y="4" width="18" height="18" rx="2" ry="2"></rect>
                <line x1="16" y1="2" x2="16" y2="6"></line>
                <line x1="8" y1="2" x2="8" y2="6"></line>
                <line x1="3" y1="10" x2="21" y2="10"></line>
              </svg>
              연차관리
            </button>
            <button 
              className={`header-nav-btn desktop-only ${currentView === "admins" ? "active" : ""}`}
              onClick={() => navigateWithConfirm("admins")}
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"></path>
                <circle cx="9" cy="7" r="4"></circle>
                <path d="M23 21v-2a4 4 0 0 0-3-3.87"></path>
                <path d="M16 3.13a4 4 0 0 1 0 7.75"></path>
              </svg>
              사용자관리
            </button>
            <button 
              className="header-nav-btn" 
              onClick={handleLogout}
              style={{ 
                borderColor: 'transparent', 
                color: '#ef4444', 
                width: '38px', 
                height: '38px', 
                borderRadius: '50%', 
                padding: 0, 
                justifyContent: 'center' 
              }}
              onMouseOver={e => {
                e.currentTarget.style.backgroundColor = '#fef2f2';
              }}
              onMouseOut={e => {
                e.currentTarget.style.backgroundColor = 'transparent';
              }}
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"></path>
                <polyline points="16 17 21 12 16 7"></polyline>
                <line x1="21" y1="12" x2="9" y2="12"></line>
              </svg>
            </button>
          </div>
        </div>
      </header>

      {currentView === "dashboard" && (
        <>
          {/* Summary Strip (Non-card) */}
          <section className="summary-strip">
        <div className="summary-grid">
          <div className="summary-label l1">오늘 ({new Date().toISOString().slice(5, 10).replace('-', '.')}) 기준</div>
          <div className="summary-label l2">{selectedMonthNum}월 총 입금액</div>
          
          <div className="summary-greeting v1" style={{ position: 'relative' }}>
            <span
              onClick={() => {
                if (newMsgIdx !== -1) {
                  setReviewIndex(newMsgIdx);
                  setIsReviewPanelOpen(true);
                } else {
                  const firstUnreadUser = monthlyUsers.find(u => u.unreadCount > 0);
                  if (firstUnreadUser) {
                    setSelectedUser(firstUnreadUser);
                    // Also try to find the specific unread item in history and select it
                    const unreadItem = firstUnreadUser.history.find(h => {
                       const seen = adminLastSeen[h.id];
                       if (h.actionLogs && h.actionLogs.startsWith('[')) {
                          try {
                             const logs = JSON.parse(h.actionLogs);
                             const last = logs[logs.length-1];
                             return last.sender === 'user' && (!seen || new Date(last.time) > new Date(seen));
                          } catch(e){}
                       }
                       return false;
                    });
                    if (unreadItem) setSelectedHistoryItem(unreadItem);
                  } else {
                    setIsReviewPanelOpen(true);
                  }
                }
              }}
              style={{ cursor: 'pointer', display: 'inline-flex', alignItems: 'center', flexWrap: 'wrap' }}
            >
              <span className="mobile-hide" style={{ marginRight: '4px' }}>관리자님, </span>
              <span className="underline" style={{ color: totals.pendingTotal > 0 ? '#ef4444' : '#15803d' }}>
                <span className="num-spacing summary-num">{totals.pendingTotal}</span>
                건의 
              </span>
              &nbsp;
              <span style={{ position: 'relative' }}>
                <span className="greeting-sub">승인요청이 있습니다.</span>
                {totals.unreadTotal > 0 && (
                  <div className="new-msg-bubble" style={{ position: "absolute", bottom: "115%", right: "-12px", background: "#ef4444", color: "#fff", fontSize: "0.85rem", fontWeight: 500, padding: "5px 12px", borderRadius: "12px", whiteSpace: "nowrap", zIndex: 20, cursor: "pointer", pointerEvents: "auto" }}>
                    새 메시지 도착!
                    <div style={{ position: "absolute", bottom: "-5px", right: "12px", width: 0, height: 0, borderLeft: "5px solid transparent", borderRight: "5px solid transparent", borderTop: "6px solid #ef4444" }} />
                  </div>
                )}
              </span>
            </span>
          </div>
          <div className="summary-amount v2" style={{ textAlign: 'left', justifyContent: 'flex-start' }}>
            <span className="accent-line">₩{totals.total.toLocaleString()}</span>
          </div>
        </div>
      </section>

      {loading && (
        <div style={{ padding: '2rem', textAlign: 'center', color: '#888' }}>
          데이터를 불러오는 중입니다...
        </div>
      )}

      {/* Global Review Panel */}
      {isReviewPanelOpen && (
        <div className="side-panel-overlay" onClick={() => setIsReviewPanelOpen(false)}>
          <div className="side-panel" onClick={e => e.stopPropagation()}>
            <div className="panel-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '1.25rem 1.5rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <button className="close-btn" style={{ fontSize: '1.8rem', opacity: 1, display: 'flex', alignItems: 'center', background: 'none', border: 'none', cursor: 'pointer' }} onClick={() => setIsReviewPanelOpen(false)}>×</button>
                <div className="user-name" style={{ fontSize: '1.15rem', fontWeight: 850 }}>승인 요청</div>
              </div>

              {/* Pagination moved to header */}
              <div 
                className="pager-container" 
                ref={pagerRef} 
                style={{ 
                  margin: 0, 
                  borderBottom: 'none', 
                  maxWidth: '180px', 
                  overflowX: 'auto', 
                  padding: '4px 0',
                  msOverflowStyle: 'none',
                  scrollbarWidth: 'none',
                  display: 'flex',
                  gap: '8px'
                }}
              >
                {allPendingRequests.map((_, idx) => (
                  <div
                    key={idx}
                    id={`pager-item-${idx}`}
                    className={`num-chip ${reviewIndex === idx ? 'active' : ''}`}
                    onClick={() => setReviewIndex(idx)}
                    style={{ flex: '0 0 34px', height: '34px' }}
                  >
                    {idx + 1}
                  </div>
                ))}
              </div>
            </div>

            <div className="panel-content" onScroll={(e) => setShowReviewShadow(e.target.scrollTop > 5)}>
              {/* Pagination removed from here */}

              {currentReview ? (
                <>
                  {/* Sticky Summary Card */}
                  <div style={{ 
                    position: 'sticky', 
                    top: 0, 
                    zIndex: 100, 
                    background: '#fff', 
                    margin: '0 -4px',
                    padding: '4px 4px 10px',
                    boxShadow: showReviewShadow ? '0 10px 20px -10px rgba(0,0,0,0.12)' : 'none',
                    borderBottom: showReviewShadow ? '1px solid rgba(0,0,0,0.05)' : 'none',
                    transition: '0.2s'
                  }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '1rem' }}>
                      <div className="user-name" style={{ fontSize: '0.95rem', fontWeight: 900 }}>{currentReview.user.name}</div>
                      <div className="dept-label" style={{ fontSize: '0.75rem', color: '#999', fontWeight: 600 }}>{currentReview.user.department}</div>
                    </div>

                    <div className="receipt-card" style={{ padding: '1.25rem', marginBottom: 0 }}>
                      <div className="receipt-header">
                        <span className="receipt-date">{currentReview.item.date.split(' ')[0]}</span>
                        <span className="receipt-status-chip" style={currentReview.item.status === '승인완료' ? {background: '#E2F5EC', color: '#1E8A4A'} : currentReview.item.status === '반려' ? {background: '#FEE2E2', color: '#E24B4A'} : {}}>
                          {currentReview.item.status === '승인완료' ? '승인완료' : currentReview.item.status === '반려' ? '반려' : '예외요청'}
                        </span>
                      </div>
                      <div className="receipt-title" style={{ fontWeight: 500, fontSize: '0.9rem', color: '#666', marginTop: 8, marginBottom: 12 }}>
                        {currentReview.item.category || "기타"} · {currentReview.item.desc}
                      </div>
                      {/* Violation Items */}
                      <div style={{ marginBottom: 8 }}>
                        {(() => {
                          const dObj = { 
                            id: currentReview.item.id, 
                            date: currentReview.item.date.split(' ')[0], 
                            time: currentReview.item.time,
                            category: currentReview.item.category,
                            amount: currentReview.item.amount,
                            store_name: currentReview.item.desc || currentReview.item.store_name || currentReview.item.store
                          };
                          const issues = validate(dObj, allowedCategories, rawSettlements);
                          const filteredIssues = issues.filter(iss => !iss.includes("이미 제출된 내역"));
                          if (filteredIssues.length === 0) return null;
                          return filteredIssues.map((iss, idx) => {
                            const isApproved = currentReview.item.status === '승인완료';
                            return (
                              <div key={idx} style={{ 
                                display: "flex", 
                                alignItems: "flex-start", 
                                gap: 6, 
                                color: isApproved ? "rgba(226, 75, 74, 0.4)" : "#e24b4a", 
                                fontSize: '0.85rem', 
                                fontWeight: 700, 
                                lineHeight: 1.4, 
                                marginBottom: 4 
                              }}>
                                <span style={{ flexShrink: 0, marginTop: 1, opacity: isApproved ? 0.4 : 1 }}><Icon.Alert size={15} color={isApproved ? "rgba(226, 75, 74, 0.4)" : "#e24b4a"} /></span>
                                <span style={{ textDecoration: isApproved ? 'line-through' : 'none' }}>{iss}</span>
                              </div>
                            );
                          });
                        })()}
                      </div>
                        <div className="receipt-violation">
                          {currentReview.item.image_url && (
                            <button 
                              className="btn-receipt-view" 
                              onClick={() => window.open(currentReview.item.image_url, '_blank')}
                              style={{ 
                                padding: '6px 14px', 
                                borderRadius: '20px', 
                                border: '1.5px solid #111', 
                                background: 'none', 
                                fontSize: '0.8rem', 
                                fontWeight: 700, 
                                cursor: 'pointer'
                              }}
                            >
                              영수증 보기
                            </button>
                          )}
                        </div>
                      <div className="receipt-footer">
                        <div className="receipt-amount" style={{ fontSize: '1.5rem', fontWeight: 950 }}>₩{Number(currentReview.item.amount || 0).toLocaleString()}</div>
                      </div>
                    </div>
                  </div>

                  {/* Chat Container */}
                  <div className="chat-container">
                    <div className="bubble-wrap user" style={{ alignItems: 'flex-end', width: '100%' }}>
                      <div className="chat-bubble user" style={{ padding: '0.85rem 1.15rem' }}>
                        {currentReview.item.violationLog || "영수증 정산 요청드립니다."}
                      </div>
                      <div className="chat-meta right">
                        {currentReview.user.name} · {currentReview.item.date ? (() => {
                          const d = new Date(currentReview.item.date);
                          const dateStr = `${d.getMonth() + 1}월 ${d.getDate()}일`;
                          const timeStr = currentReview.item.time ? (() => {
                            const [h, m] = currentReview.item.time.split(':').map(Number);
                            const period = h < 12 ? '오전' : '오후';
                            const hour = h % 12 || 12;
                            return `${period} ${hour}:${m.toString().padStart(2, '0')}`;
                          })() : "";
                          return `${dateStr} ${timeStr}`;
                        })() : "방금 전"}
                      </div>
                    </div>

                    {actionLogs.map((log, logIdx) => {
                      const isUser = log.sender === 'user';
                      return (
                        <div key={logIdx} className={`bubble-wrap ${isUser ? 'user' : 'admin'} ${log.isDeleted ? 'is-deleted' : ''}`}>
                          <div style={{ display: 'flex', alignItems: 'center', flexDirection: isUser ? 'row-reverse' : 'row' }}>
                            <div className={`chat-bubble ${isUser ? 'user' : 'admin'} ${log.type === 'approve' ? 'bg-green' : (log.type === 'reject' ? 'bg-red' : '')} ${log.isDeleted ? 'deleted-style' : ''}`} style={{ padding: '0.85rem 1.15rem', width: 'fit-content' }}>
                              {log.text}
                            </div>
                            {!log.isDeleted && !isUser && !currentReview.item.isReplaced && log.type !== 'cancel' && (
                              <button 
                                className="btn-msg-del" 
                                onClick={async () => {
                                  if (currentReview.item.isReplaced) return;
                                  const newLogs = actionLogs.map((item, i) => i === logIdx ? { ...item, isDeleted: true } : item);
                                  const undoLog = { text: "[결정 취소] 이전의 처리가 취소되었습니다.", type: "cancel", sender: "ai", isDeleted: false, time: new Date().toISOString() };
                                  const finalLogs = [...newLogs, undoLog];
                                  setActionLogs(finalLogs);
                                  await updateSettlementStatus(currentReview.item.id, '보류', JSON.stringify(finalLogs));
                                }} 
                                title="삭제" style={{ padding: '0 4px', display: 'flex', alignItems: 'center' }}
                              >
                                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke={log.type === 'approve' ? "#16a34a" : "#e04a4a"} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 6h18" /><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6" /><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2" /><line x1="10" y1="11" x2="10" y2="17" /><line x1="14" y1="11" x2="14" y2="17" /></svg>
                              </button>
                            )}
                          </div>
                          <div className={`chat-meta ${isUser ? 'right' : 'left'}`}>
                            {(() => {
                              let label = isUser ? currentReview.user.name : "관리자";
                              if (log.sender === 'ai' || log.text === "승인 완료!") label = "AI 잘먹이";
                              
                              const rawTime = log.time || currentReview.item.time || currentReview.item.date.split(' ')[1];
                              const timeStr = (() => {
                                if (!rawTime) return "방금 전";
                                const d = new Date(rawTime.includes('T') ? rawTime : (currentReview.item.date.split(' ')[0] + ' ' + rawTime));
                                if (isNaN(d.getTime())) return "방금 전";
                                const dateStr = `${d.getMonth() + 1}월 ${d.getDate()}일`;
                                const period = d.getHours() < 12 ? "오전" : "오후";
                                const hour = d.getHours() % 12 || 12;
                                const min = d.getMinutes().toString().padStart(2, '0');
                                return `${dateStr} ${period} ${hour}:${min}`;
                              })();
                              
                              return `${label} · ${log.isDeleted ? "삭제됨 · " : ""}${timeStr}`;
                            })()}
                          </div>
                        </div>
                      );
                    })}
                    <div ref={chatEndRef} />
                  </div>

                  {/* Sticky Footer */}
                  {(() => {
                    const lastMsg = actionLogs.length > 0 ? actionLogs[actionLogs.length - 1] : null;
                    const activeLogs = actionLogs.filter(log => !log.isDeleted);
                    const hasUserRepliedLast = activeLogs.length > 0 && activeLogs[activeLogs.length - 1].sender === 'user';
                    
                    const isAiApproved = currentReview.item.status === '승인완료' && !actionLogs.some(log => !log.isDeleted && log.sender === 'admin');
                    const isProcessed = (currentReview.item.status === '승인완료' || currentReview.item.status === '반려') && !isAiApproved && !hasUserRepliedLast;
                    const isReplaced = currentReview.item.isReplaced;
                    const isLocalProcessed = actionLogs.some(log => (log.type === 'approve' || log.type === 'reject') && !log.isDeleted) && !hasUserRepliedLast;
                    const effectiveDisabled = isProcessed || isReplaced || isLocalProcessed;
                    
                    return (
                      <div className="panel-footer-fixed">
                        {isReplaced && (
                          <div style={{ padding: '8px 24px', background: 'rgba(0,0,0,0.03)', fontSize: '0.8rem', color: '#999', textAlign: 'center', marginBottom: '8px', fontWeight: 600, width: '100%' }}>
                            {currentReview.user.name}님에 의해 교체된 영수증 입니다.
                          </div>
                        )}
                        <div className={`message-pill-container ${effectiveDisabled ? 'disabled' : ''}`}>
                          <input
                            type="text"
                            id="reviewMsgInput"
                            className="message-pill-input"
                            placeholder={isReplaced ? "교체된 영수증입니다." : (effectiveDisabled ? "정산 처리가 이미 완료되었습니다." : "반려 또는 승인 사유를 입력하세요.")}
                            disabled={effectiveDisabled}
                          />
                        </div>
                        <div className="cta-group" style={{ alignItems: 'center' }}>
                          <button
                            className="btn-nav"
                            disabled={reviewIndex === 0}
                            onClick={() => { if (reviewIndex > 0) setReviewIndex(reviewIndex - 1); }}
                          >
                            ‹
                          </button>

                          <button
                            className="btn-cta reject"
                            disabled={effectiveDisabled}
                            onClick={() => handleReject(currentReview.item.id)}
                          >
                            반려
                          </button>

                          <button
                            className="btn-cta approve"
                            disabled={effectiveDisabled}
                            onClick={() => handleApprove(currentReview.item.id)}
                          >
                            승인
                          </button>

                          <button
                            className="btn-nav"
                            disabled={reviewIndex === allPendingRequests.length - 1}
                            onClick={() => { if (reviewIndex < allPendingRequests.length - 1) setReviewIndex(reviewIndex + 1); }}
                          >
                            ›
                          </button>
                        </div>
                      </div>
                    );
                  })()}
                </>
              ) : (
                <div style={{ textAlign: 'center', padding: '5rem 0', color: '#999', fontSize: '1.05rem', fontWeight: 600 }}>
                  해당 월에 신청된 예외 정산 건이 없습니다.
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Main Content Area */}
      <div className="content-area-wrapper">
        <main className="content-area">
          <div className="filter-section">
            <div className="picker-wrapper">
              <div className="month-picker">
                <button className="picker-arrow" onClick={handlePrevMonth} disabled={selectedMonth === monthOptions[0]}>
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="m15 18-6-6 6-6" /></svg>
                </button>
                <div style={{ minWidth: '100px', textAlign: 'center' }}>{selectedMonth}</div>
                <button className="picker-arrow" onClick={handleNextMonth} disabled={selectedMonth === monthOptions[monthOptions.length - 1]}>
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="m9 18 6-6-6-6" /></svg>
                </button>
              </div>
              <div className="notice-text">
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10" /><line x1="12" y1="16" x2="12" y2="12" /><line x1="12" y1="8" x2="12.01" y2="8" /></svg>
                이전 3개월까지 제공됩니다.
              </div>
            </div>
            <div className="filter-group">
              <div className="tab-group" style={{ alignItems: 'center' }}>
                <div className="sort-selector-wrapper" onClick={(e) => { 
                  e.stopPropagation(); 
                  setIsSortMenuOpen(!isSortMenuOpen);
                  setIsFilterMenuOpen(false);
                }}>
                  <div className="sort-trigger">
                    {userSortType === "name" ? "이름순" : userSortType === "dept" ? "부서별" : "금액순"}
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#333" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" style={{ marginLeft: 6, transform: isSortMenuOpen ? 'rotate(180deg)' : 'none', transition: '0.2s' }}>
                      <path d="m6 9 6 6 6-6"/>
                    </svg>
                  </div>
                  {isSortMenuOpen && (
                    <div className="sort-dropdown shadow-side">
                      {[
                        { val: 'name', label: '이름순' },
                        { val: 'dept', label: '부서별' },
                        { val: 'amount', label: '금액순' }
                      ].map(opt => (
                        <div 
                          key={opt.val}
                          className={`sort-option ${userSortType === opt.val ? 'active' : ''}`}
                          onClick={() => {
                            setUserSortType(opt.val);
                            setIsSortMenuOpen(false);
                          }}
                        >
                          {opt.label}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
                
                <div className="filter-divider" style={{ width: '1px', height: '14px', background: '#eee', margin: '0 8px' }} />

                <div className="sort-selector-wrapper" onClick={(e) => { 
                  e.stopPropagation(); 
                  setIsFilterMenuOpen(!isFilterMenuOpen);
                  setIsSortMenuOpen(false);
                }}>
                  <div className="sort-trigger" style={{ color: filterType === 'pending' && totals.pendingPeople > 0 ? '#ef4444' : '#333' }}>
                    {filterType === "pending" ? `승인요청 (${totals.pendingPeople})` : filterType === "all" ? `전체 (${totals.totalPeople})` : `승인완료 (${totals.approvedPeople})`}
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" style={{ marginLeft: 6, transform: isFilterMenuOpen ? 'rotate(180deg)' : 'none', transition: '0.2s' }}>
                      <path d="m6 9 6 6 6-6"/>
                    </svg>
                  </div>
                  {isFilterMenuOpen && (
                    <div className="sort-dropdown shadow-side" style={{ left: 'auto', right: -10 }}>
                      {[
                        { val: 'pending', label: `승인요청 (${totals.pendingPeople})` },
                        { val: 'all', label: `전체 (${totals.totalPeople})` },
                        { val: 'approved', label: `승인완료 (${totals.approvedPeople})` }
                      ].map(opt => (
                        <div 
                          key={opt.val}
                          className={`sort-option ${filterType === opt.val ? 'active' : ''}`}
                          onClick={() => {
                            setFilterType(opt.val);
                            setIsFilterMenuOpen(false);
                          }}
                        >
                          {opt.label}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>

          </div>

          <div className="user-grid">
            {filteredUsers.length === 0 ? (
              <div style={{ 
                gridColumn: '1 / -1', 
                width: '100%',
                minHeight: '400px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                padding: '4rem 1rem', 
                textAlign: 'center', 
                background: 'transparent', 
                color: '#bbb',
                fontWeight: 600,
                fontSize: '1.05rem',
                margin: '1rem 0'
              }}>
                {filterType === 'pending' ? '현재 신청된 승인 요청 내역이 없습니다.' : '내역이 없습니다.'}
              </div>
            ) : (
              Array.from({ length: gridColumns }).map((_, colIdx) => (
                <div key={colIdx} className="grid-column">
                {filteredUsers
                  .filter((_, i) => i % gridColumns === colIdx)
                  .map(user => (
                    <div
                      key={user.id}
                      className={`user-card ${user.pendingCount > 0 ? 'pending' : ''}`}
                      onClick={() => setSelectedUser(user)}
                    >
                      <div className="card-header">
                        <div>
                          <div className="user-name" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                            {user.name} <span className="dept-label" style={{ fontSize: '0.85rem', color: '#888', fontWeight: 600, marginTop: '2px' }}>{user.department}</span>
                          </div>
                        </div>
                        {user.count > 0 && (
                          <button
                            className={`status-badge ${user.pendingCount > 0 ? 'pending' : ''}`}
                            onClick={(e) => {
                              if (user.pendingCount > 0) {
                                e.stopPropagation();
                                const firstIdx = allPendingRequests.findIndex(req =>
                                  (req.user.email && user.email) ? req.user.email === user.email : req.user.name === user.name
                                );
                                if (firstIdx !== -1) setReviewIndex(firstIdx);
                                setIsReviewPanelOpen(true);
                              }
                            }}
                          >
                            {user.pendingCount > 0 ? <>승인요청(<span className="num-spacing">{user.pendingCount}</span>)</> : '승인 완료'}
                          </button>
                        )}
                      </div>

                      <div className="card-body">
                        <div className="info-hero">
                          <div className="info-label">{selectedMonthNum}월 총 입금 금액</div>
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                            <div className="info-amount">₩{Math.min(user.approvedSpent, user.monthWeekdays * getDailyMealAllowance(selectedMonth)).toLocaleString()}</div>
                            <button className={`more-link ${expandedUsers[user.id] ? 'open' : ''}`} onClick={(e) => toggleExpand(e, user.id)}>
                              더보기
                              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="m6 9 6 6 6-6" /></svg>
                            </button>
                          </div>
                        </div>

                        <div className={`expandable-content ${expandedUsers[user.id] ? 'open' : ''}`}>
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', paddingTop: '16px', borderTop: '1px solid #f5f5f5', marginTop: '16px' }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                              <div className="info-label" style={{ margin: 0 }}>사용 횟수</div>
                              <div style={{ fontWeight: 700 }}><span className="num-spacing">{user.count}</span>회</div>
                            </div>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                              <div className="info-label" style={{ margin: 0 }}>평균 사용액</div>
                              <div style={{ fontWeight: 700 }}>₩{user.avg.toLocaleString()}</div>
                            </div>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                              <div className="info-label" style={{ margin: 0 }}>반려 금액</div>
                              <div style={{ fontWeight: 700, color: user.rejectedSpent > 0 ? '#ef4444' : 'inherit' }}>₩{user.rejectedSpent.toLocaleString()}</div>
                            </div>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                              <div className="info-label" style={{ margin: 0 }}>보류 금액</div>
                              <div 
                                style={{ 
                                  fontWeight: 700, 
                                  color: user.pendingSpent > 0 ? '#ef4444' : 'inherit', 
                                  textDecoration: user.pendingSpent > 0 ? 'underline' : 'none',
                                  cursor: user.pendingSpent > 0 ? 'pointer' : 'default'
                                }}
                                onClick={(e) => {
                                  if (user.pendingSpent > 0) {
                                    e.stopPropagation();
                                    const idx = allPendingRequests.findIndex(r =>
                                      (r.user.email && user.email) ? r.user.email === user.email : r.user.name === user.name
                                    );
                                    if (idx !== -1) setReviewIndex(idx);
                                    setIsReviewPanelOpen(true);
                                  }
                                }}
                              >
                                ₩{user.pendingSpent.toLocaleString()}
                              </div>
                            </div>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                              <div className="info-label" style={{ margin: 0 }}>승인 금액</div>
                              <div style={{ fontWeight: 700 }}>₩{user.approvedSpent.toLocaleString()}</div>
                            </div>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                              <div className="info-label" style={{ margin: 0 }}>연차</div>
                              <div style={{ fontWeight: 700 }}>{user.leaveDays || 0}일</div>
                            </div>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                              <div className="info-label" style={{ margin: 0 }}>실제 근무일</div>
                              <div style={{ fontWeight: 700 }}>{user.monthWeekdays}일</div>
                            </div>
                            <div style={{ 
                              display: 'flex', 
                              justifyContent: 'space-between', 
                              alignItems: 'center', 
                              paddingTop: '20px', 
                              paddingBottom: '12px',
                              marginTop: '16px', 
                              borderTop: '2px solid #eee' 
                            }}>
                              <div style={{ fontSize: '0.95rem', fontWeight: 900, color: '#000' }}>총 사용 금액</div>
                              <div style={{ fontSize: '1.35rem', fontWeight: 950, color: '#000' }}>
                                ₩{(user.approvedSpent + user.pendingSpent).toLocaleString()}
                              </div>
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>
                  ))}
              </div>
            ))
          )}
        </div>
          </main>
        </div>
      </>
    )}

    {/* Annual Leaves Screen */}
    {/* Annual Leaves Screen */}
    {/* Annual Leaves Screen */}
    {currentView === "leaves" && (
      <div className="custom-screen-wrapper">
        <div className="screen-header-row" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <h1 className="screen-title" style={{ display: 'flex', alignItems: 'center', gap: '16px', margin: 0 }}>
            <div className="month-picker" style={{ margin: 0, padding: '4px 8px', display: 'flex', alignItems: 'center', gap: '8px' }}>
              <button className="picker-arrow" onClick={handlePrevMonth} disabled={selectedMonth === monthOptions[0]}>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="m15 18-6-6 6-6" /></svg>
              </button>
              <div style={{ minWidth: '100px', textAlign: 'center', fontSize: '1.75rem', fontWeight: 950 }}>{selectedMonth}</div>
              <button className="picker-arrow" onClick={handleNextMonth} disabled={selectedMonth === monthOptions[monthOptions.length - 1]}>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="m9 18 6-6-6-6" /></svg>
              </button>
            </div>
          </h1>
        </div>

        {/* Filter and Search Row */}
        <div className="print-filter-row" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.5rem', flexWrap: 'wrap', gap: '1rem' }}>
          <div className="filter-area" style={{ display: 'flex', alignItems: 'center', gap: '1rem', flexWrap: 'wrap' }}>
            {/* Department Selection */}
            <div className="filter-select-wrapper" style={{ display: 'flex', alignItems: 'center' }}>
              <div className="filter-chips" style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                {uniqueDepartments.map(dept => (
                  <button 
                    key={dept}
                    className={`filter-chip ${leavesSelectedDept === dept ? 'active' : ''}`}
                    onClick={() => setLeavesSelectedDept(dept)}
                    style={{ margin: 0 }}
                  >
                    {dept}
                  </button>
                ))}
              </div>
            </div>

            {/* Employee Search */}
            <div className="search-input-wrapper" style={{ display: 'flex', alignItems: 'center', position: 'relative' }}>
              <svg 
                width="16" 
                height="16" 
                viewBox="0 0 24 24" 
                fill="none" 
                stroke="#999" 
                strokeWidth="3" 
                strokeLinecap="round" 
                strokeLinejoin="round"
                style={{ position: 'absolute', left: '14px', top: '50%', transform: 'translateY(-50%)', pointerEvents: 'none' }}
              >
                <circle cx="11" cy="11" r="8"></circle>
                <line x1="21" y1="21" x2="16.65" y2="16.65"></line>
              </svg>
              <input 
                type="text" 
                placeholder="직원 이름 검색..." 
                value={leavesSearchEmployee}
                onChange={(e) => setLeavesSearchEmployee(e.target.value)}
                style={{
                  padding: '0.5rem 1rem 0.5rem 2.4rem',
                  borderRadius: '30px',
                  border: '1.5px solid #eee',
                  fontSize: '0.85rem',
                  fontWeight: 600,
                  outline: 'none',
                  width: '200px',
                  height: '38px',
                  transition: 'all 0.2s ease',
                  boxShadow: '0 2px 8px rgba(0,0,0,0.02)',
                  boxSizing: 'border-box'
                }}
              />
              {leavesSearchEmployee && (
                <button 
                  onClick={() => setLeavesSearchEmployee("")}
                  style={{
                    position: 'absolute',
                    right: '10px',
                    top: '50%',
                    transform: 'translateY(-50%)',
                    background: 'none',
                    border: 'none',
                    color: '#bbb',
                    cursor: 'pointer',
                    fontSize: '14px',
                    display: 'flex',
                    alignItems: 'center',
                    padding: 0
                  }}
                >
                  ×
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Leaves Table */}
        <div style={{ background: '#fff', border: '1.5px solid #eee', borderRadius: '24px', padding: '2rem', boxShadow: 'var(--shadow-card)' }}>
          <div className="leaves-header-row">
            <h3 style={{ fontSize: '1.15rem', fontWeight: 900, color: '#000', margin: 0 }}>월간 연차 내역 ({selectedMonth})</h3>
            <div className="leaves-btn-group">
              <input 
                type="file" 
                accept=".xlsx, .xls" 
                onChange={handleExcelUpload} 
                id="excel-file-input" 
                style={{ display: 'none' }} 
              />
              <button 
                onClick={() => document.getElementById('excel-file-input').click()}
                style={{ padding: '12px 24px', borderRadius: '12px', background: '#000', color: '#fff', border: 'none', fontWeight: 800, fontSize: '0.9rem', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '8px', transition: 'var(--transition)' }}
              >
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path><polyline points="17 8 12 3 7 8"></polyline><line x1="12" y1="3" x2="12" y2="15"></line></svg>
                엑셀 파일 업로드
              </button>
              <button 
                onClick={handleSaveLeaves}
                style={{ padding: '12px 24px', borderRadius: '12px', background: '#2E7D32', color: '#fff', border: 'none', fontWeight: 800, fontSize: '0.9rem', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '8px', transition: 'var(--transition)' }}
              >
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"></path><polyline points="17 21 17 13 7 13 7 21"></polyline><polyline points="7 3 7 8 15 8"></polyline></svg>
                변경사항 저장
              </button>
            </div>
          </div>

          <div className="print-table-wrapper">
            <table className="print-dashboard-table">
              <thead>
                <tr>
                  <th style={{ width: '60px', textAlign: 'center' }}>No.</th>
                  <th 
                    onClick={() => {
                      if (leavesSortField === "name") {
                        setLeavesSortAsc(!leavesSortAsc);
                      } else {
                        setLeavesSortField("name");
                        setLeavesSortAsc(true);
                      }
                    }}
                    style={{ cursor: 'pointer', userSelect: 'none' }}
                  >
                    <div style={{ display: 'inline-flex', alignItems: 'center', verticalAlign: 'middle' }}>
                      <span>성명</span>
                      <SortArrow active={leavesSortField === "name"} asc={leavesSortAsc} />
                    </div>
                  </th>
                  <th 
                    onClick={() => {
                      if (leavesSortField === "dept") {
                        setLeavesSortAsc(!leavesSortAsc);
                      } else {
                        setLeavesSortField("dept");
                        setLeavesSortAsc(true);
                      }
                    }}
                    style={{ cursor: 'pointer', userSelect: 'none' }}
                  >
                    <div style={{ display: 'inline-flex', alignItems: 'center', verticalAlign: 'middle' }}>
                      <span>부서</span>
                      <SortArrow active={leavesSortField === "dept"} asc={leavesSortAsc} />
                    </div>
                  </th>
                  <th 
                    onClick={() => {
                      if (leavesSortField === "leave") {
                        setLeavesSortAsc(!leavesSortAsc);
                      } else {
                        setLeavesSortField("leave");
                        setLeavesSortAsc(false);
                      }
                    }}
                    style={{ textAlign: 'center', cursor: 'pointer', userSelect: 'none' }}
                  >
                    <div style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', verticalAlign: 'middle', width: '100%' }}>
                      <span>연차 사용일수</span>
                      <SortArrow active={leavesSortField === "leave"} asc={leavesSortAsc} />
                    </div>
                  </th>
                  <th 
                    onClick={() => {
                      if (leavesSortField === "workday") {
                        setLeavesSortAsc(!leavesSortAsc);
                      } else {
                        setLeavesSortField("workday");
                        setLeavesSortAsc(false);
                      }
                    }}
                    style={{ textAlign: 'center', cursor: 'pointer', userSelect: 'none' }}
                  >
                    <div style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', verticalAlign: 'middle', width: '100%' }}>
                      <span>실제 근무일 (평일)</span>
                      <SortArrow active={leavesSortField === "workday"} asc={leavesSortAsc} />
                    </div>
                  </th>
                  <th 
                    onClick={() => {
                      if (leavesSortField === "limit") {
                        setLeavesSortAsc(!leavesSortAsc);
                      } else {
                        setLeavesSortField("limit");
                        setLeavesSortAsc(false);
                      }
                    }}
                    style={{ textAlign: 'right', cursor: 'pointer', userSelect: 'none' }}
                  >
                    <div style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'flex-end', verticalAlign: 'middle', width: '100%' }}>
                      <span>최종 식대 한도</span>
                      <SortArrow active={leavesSortField === "limit"} asc={leavesSortAsc} />
                    </div>
                  </th>
                </tr>
              </thead>
              <tbody>
                {allProfiles
                  .filter(p => {
                    const name = p.full_name || p.name || "";
                    const dept = p.department || "기타";
                    if (dept === "어드민" || name === "관리자") return false; // 어드민/관리자 계정 제외
                    if (deactivatedEmails.map(e => (e || "").toLowerCase()).includes((p.email || "").toLowerCase())) return false;
                    if (hiddenEmails.map(e => (e || "").toLowerCase()).includes((p.email || "").toLowerCase())) return false; // 히든 사용자 제외
                    const matchDept = leavesSelectedDept === "전체" || dept === leavesSelectedDept;
                    const matchEmployee = !leavesSearchEmployee.trim() || 
                      name.toLowerCase().includes(leavesSearchEmployee.toLowerCase());
                    return matchDept && matchEmployee;
                  })
                  .sort((a, b) => {
                    const nameA = a.full_name || a.name || "";
                    const nameB = b.full_name || b.name || "";
                    const deptA = a.department || "기타";
                    const deptB = b.department || "기타";
                    const leaveA = annualLeaves[nameA]?.[selectedMonth] || 0;
                    const leaveB = annualLeaves[nameB]?.[selectedMonth] || 0;
                    const baseDays = getMonthWeekdays(selectedMonth);
                    const dailyAllowance = getDailyMealAllowance(selectedMonth);
                    const netA = Math.max(0, baseDays - leaveA);
                    const netB = Math.max(0, baseDays - leaveB);
                    const limitA = netA * dailyAllowance;
                    const limitB = netB * dailyAllowance;

                    let valA, valB;
                    if (leavesSortField === "name") {
                      valA = nameA;
                      valB = nameB;
                    } else if (leavesSortField === "dept") {
                      valA = deptA;
                      valB = deptB;
                    } else if (leavesSortField === "leave") {
                      valA = leaveA;
                      valB = leaveB;
                    } else if (leavesSortField === "workday") {
                      valA = netA;
                      valB = netB;
                    } else if (leavesSortField === "limit") {
                      valA = limitA;
                      valB = limitB;
                    }

                    if (typeof valA === "string") {
                      return leavesSortAsc 
                        ? valA.localeCompare(valB, 'ko') 
                        : valB.localeCompare(valA, 'ko');
                    } else {
                      return leavesSortAsc ? valA - valB : valB - valA;
                    }
                  })
                  .map((p, idx) => {
                  const name = p.full_name || p.name;
                  const currentLeaveVal = annualLeaves[name]?.[selectedMonth] || 0;
                  const baseDays = getMonthWeekdays(selectedMonth);
                  const netDays = Math.max(0, baseDays - currentLeaveVal);
                  
                  return (
                    <tr key={idx} style={{ borderBottom: '1px solid #f5f5f5', transition: 'background-color 0.2s' }}>
                      <td style={{ padding: '16px', textAlign: 'center', fontSize: '0.9rem', color: '#888', fontWeight: 700 }}>{idx + 1}</td>
                      <td style={{ padding: '16px', fontSize: '0.95rem', fontWeight: 800, color: '#000' }}>{name}</td>
                      <td style={{ padding: '16px', fontSize: '0.9rem', fontWeight: 600, color: '#666' }}>{p.department || '기타'}</td>
                      <td style={{ padding: '16px', textAlign: 'center' }}>
                        <div style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
                          <button 
                            onClick={() => {
                              setAnnualLeaves(prev => {
                                const next = { ...prev };
                                if (!next[name]) next[name] = {};
                                next[name][selectedMonth] = Math.max(0, currentLeaveVal - 1);
                                return next;
                              });
                            }}
                            style={{ width: '28px', height: '28px', borderRadius: '50%', border: '1.5px solid #ddd', background: '#fff', fontSize: '14px', fontWeight: 900, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                          >-</button>
                          <span style={{ fontSize: '1rem', fontWeight: 800, width: '24px', textAlign: 'center' }}>{currentLeaveVal}</span>
                          <button 
                            onClick={() => {
                              setAnnualLeaves(prev => {
                                const next = { ...prev };
                                if (!next[name]) next[name] = {};
                                next[name][selectedMonth] = Math.min(baseDays, currentLeaveVal + 1);
                                return next;
                              });
                            }}
                            style={{ width: '28px', height: '28px', borderRadius: '50%', border: '1.5px solid #ddd', background: '#fff', fontSize: '14px', fontWeight: 900, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                          >+</button>
                        </div>
                      </td>
                      <td style={{ padding: '16px', fontSize: '0.95rem', fontWeight: 800, color: '#000', textAlign: 'center' }}>{netDays}일</td>
                      <td style={{ padding: '16px', fontSize: '1.05rem', fontWeight: 950, color: '#000', textAlign: 'right' }}>₩{(netDays * getDailyMealAllowance(selectedMonth)).toLocaleString()}원</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    )}

    {/* Admin Management Screen */}
    {currentView === "admins" && (
      <div className="custom-screen-wrapper" style={{ marginTop: '0.5rem' }}>
        {/* Filter and Search Row */}
        <div className="print-filter-row" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.5rem', flexWrap: 'wrap', gap: '1rem' }}>
          <div className="filter-area" style={{ display: 'flex', alignItems: 'center', gap: '1rem', flexWrap: 'wrap' }}>
            <div className="filter-select-wrapper" style={{ display: 'flex', alignItems: 'center' }}>
              <div className="filter-chips" style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                {uniqueDepartments.map(dept => (
                  <button 
                    key={dept}
                    className={`filter-chip ${adminsSelectedDept === dept ? 'active' : ''}`}
                    onClick={() => setAdminsSelectedDept(dept)}
                    style={{ margin: 0 }}
                  >
                    {dept}
                  </button>
                ))}
              </div>
            </div>

            <div className="search-input-wrapper" style={{ display: 'flex', alignItems: 'center', position: 'relative' }}>
              <svg 
                width="16" 
                height="16" 
                viewBox="0 0 24 24" 
                fill="none" 
                stroke="#999" 
                strokeWidth="3" 
                strokeLinecap="round" 
                strokeLinejoin="round"
                style={{ position: 'absolute', left: '14px', top: '50%', transform: 'translateY(-50%)', pointerEvents: 'none' }}
              >
                <circle cx="11" cy="11" r="8"></circle>
                <line x1="21" y1="21" x2="16.65" y2="16.65"></line>
              </svg>
              <input 
                type="text" 
                placeholder="직원 이름 검색..." 
                value={adminsSearchEmployee}
                onChange={(e) => setAdminsSearchEmployee(e.target.value)}
                className="search-input"
                style={{
                  paddingLeft: '38px',
                  paddingRight: '14px',
                  height: '38px',
                  borderRadius: '30px',
                  border: '1.5px solid #eee',
                  outline: 'none',
                  fontSize: '0.9rem',
                  fontWeight: 600,
                  width: '200px',
                  transition: 'all 0.2s ease',
                  background: '#fff'
                }}
              />
            </div>
          </div>
        </div>

        {/* Admins Table Card Container */}
        <div style={{ background: '#fff', border: '1.5px solid #eee', borderRadius: '24px', padding: '2rem', boxShadow: 'var(--shadow-card)' }}>
          <div className="users-header-row">
            <div className="users-title-group">
              <h3 style={{ fontSize: '1.15rem', fontWeight: 900, color: '#000', margin: 0 }}>사용자관리</h3>
              <label style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '0.85rem', fontWeight: 700, color: showActiveOnly ? '#111' : '#888', cursor: 'pointer', userSelect: 'none', transition: 'color 0.2s' }}>
                <input 
                  type="checkbox" 
                  checked={showActiveOnly} 
                  onChange={(e) => setShowActiveOnly(e.target.checked)} 
                  style={{ display: 'none' }}
                />
                <svg 
                  width="14" 
                  height="14" 
                  viewBox="0 0 24 24" 
                  fill="none" 
                  stroke={showActiveOnly ? '#000' : '#ccc'} 
                  strokeWidth="4" 
                  strokeLinecap="round" 
                  strokeLinejoin="round"
                  style={{ transition: 'stroke 0.2s ease, transform 0.2s ease', transform: showActiveOnly ? 'scale(1)' : 'scale(0.95)' }}
                >
                  <polyline points="20 6 9 17 4 12" />
                </svg>
                비활성 사용자 제외
              </label>
            </div>
            <button 
              onClick={() => handleSaveAdminsAndDeactivated(localAdmins, localDeactivated, localHidden)}
              className="users-save-btn"
              style={{ padding: '12px 24px', borderRadius: '12px', background: '#2E7D32', color: '#fff', border: 'none', fontWeight: 800, fontSize: '0.9rem', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '8px', transition: 'var(--transition)' }}
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                <path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"></path>
                <polyline points="17 21 17 13 7 13 7 21"></polyline>
                <polyline points="7 3 7 8 15 8"></polyline>
              </svg>
              변경사항 저장
            </button>
          </div>

          <div className="print-table-wrapper">
            <table className="print-dashboard-table">
              <thead>
                <tr>
                  <th style={{ width: '60px', textAlign: 'center' }}>No.</th>
                  <th 
                    onClick={() => {
                      if (usersSortField === "name") {
                        setUsersSortAsc(!usersSortAsc);
                      } else {
                        setUsersSortField("name");
                        setUsersSortAsc(true);
                      }
                    }}
                    style={{ cursor: 'pointer', userSelect: 'none' }}
                  >
                    <div style={{ display: 'inline-flex', alignItems: 'center', verticalAlign: 'middle' }}>
                      <span>성명</span>
                      <SortArrow active={usersSortField === "name"} asc={usersSortAsc} />
                    </div>
                  </th>
                  <th 
                    onClick={() => {
                      if (usersSortField === "dept") {
                        setUsersSortAsc(!usersSortAsc);
                      } else {
                        setUsersSortField("dept");
                        setUsersSortAsc(true);
                      }
                    }}
                    style={{ cursor: 'pointer', userSelect: 'none' }}
                  >
                    <div style={{ display: 'inline-flex', alignItems: 'center', verticalAlign: 'middle' }}>
                      <span>부서</span>
                      <SortArrow active={usersSortField === "dept"} asc={usersSortAsc} />
                    </div>
                  </th>
                  <th 
                    onClick={() => {
                      if (usersSortField === "email") {
                        setUsersSortAsc(!usersSortAsc);
                      } else {
                        setUsersSortField("email");
                        setUsersSortAsc(true);
                      }
                    }}
                    style={{ cursor: 'pointer', userSelect: 'none' }}
                  >
                    <div style={{ display: 'inline-flex', alignItems: 'center', verticalAlign: 'middle' }}>
                      <span>이메일</span>
                      <SortArrow active={usersSortField === "email"} asc={usersSortAsc} />
                    </div>
                  </th>
                  <th 
                    onClick={() => {
                      if (usersSortField === "status") {
                        setUsersSortAsc(!usersSortAsc);
                      } else {
                        setUsersSortField("status");
                        setUsersSortAsc(true);
                      }
                    }}
                    style={{ textAlign: 'center', cursor: 'pointer', userSelect: 'none' }}
                  >
                    <div style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', verticalAlign: 'middle', width: '100%' }}>
                      <span>계정 상태</span>
                      <SortArrow active={usersSortField === "status"} asc={usersSortAsc} />
                    </div>
                  </th>
                  <th 
                    onClick={() => {
                      if (usersSortField === "admin") {
                        setUsersSortAsc(!usersSortAsc);
                      } else {
                        setUsersSortField("admin");
                        setUsersSortAsc(true);
                      }
                    }}
                    style={{ textAlign: 'right', cursor: 'pointer', userSelect: 'none' }}
                  >
                    <div style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'flex-end', verticalAlign: 'middle', width: '100%' }}>
                      <span>관리자 지정</span>
                      <SortArrow active={usersSortField === "admin"} asc={usersSortAsc} />
                    </div>
                  </th>
                </tr>
              </thead>
              <tbody>
                {filteredAdminsProfiles.length === 0 ? (
                  <tr>
                    <td colSpan="6" style={{ padding: '40px', textAlign: 'center', color: '#999', fontSize: '0.95rem', fontWeight: 600 }}>
                      검색된 직원이 없습니다.
                    </td>
                  </tr>
                ) : (
                  filteredAdminsProfiles.map((p, idx) => {
                    const targetEmailLower = (p.email || "").trim().toLowerCase();
                    const isUserAdmin = localAdmins.map(e => (e || "").trim().toLowerCase()).includes(targetEmailLower);
                    const isUserDeactivated = localDeactivated.map(e => (e || "").trim().toLowerCase()).includes(targetEmailLower);
                    const isUserHidden = localHidden.map(e => (e || "").trim().toLowerCase()).includes(targetEmailLower);
                    return (
                      <tr 
                        key={p.id} 
                        style={{ 
                          borderBottom: '1px solid #f8f9fa', 
                          transition: 'background 0.2s ease'
                        }} 
                        className="table-row-hover"
                      >
                        <td style={{ padding: '16px 20px', textAlign: 'center', fontSize: '0.9rem', color: '#888', fontWeight: 700, opacity: isUserDeactivated ? 0.45 : 1 }}>
                          {idx + 1}
                        </td>
                        <td style={{ padding: '16px 20px', fontSize: '0.95rem', fontWeight: 850, color: '#111', opacity: isUserDeactivated ? 0.45 : 1 }}>
                          {p.full_name || p.name}
                        </td>
                        <td style={{ padding: '16px 20px', fontSize: '0.9rem', fontWeight: 650, color: '#555', opacity: isUserDeactivated ? 0.45 : 1 }}>
                          <span style={{ 
                            background: p.department === '개발' ? '#E8F0FE' : p.department === '신사업' ? '#E6F4EA' : '#F1F3F4',
                            color: p.department === '개발' ? '#1A73E8' : p.department === '신사업' ? '#137333' : '#5F6368',
                            padding: '4px 10px',
                            borderRadius: '12px',
                            fontSize: '0.8rem',
                            fontWeight: 750
                          }}>
                            {p.department || '기타'}
                          </span>
                        </td>
                        <td style={{ padding: '16px 20px', fontSize: '0.9rem', fontWeight: 600, color: '#666', opacity: isUserDeactivated ? 0.45 : 1 }}>
                          {p.email}
                        </td>
                        <td style={{ padding: '16px 20px', textAlign: 'center' }}>
                          <StatusSelect
                            value={isUserHidden ? 'hidden' : (isUserDeactivated ? 'inactive' : 'active')}
                            onChange={(val) => {
                              const targetEmail = (p.email || "").trim().toLowerCase();
                              if (val === 'active') {
                                setLocalDeactivated(prev => prev.filter(email => (email || "").trim().toLowerCase() !== targetEmail));
                                setLocalHidden(prev => prev.filter(email => (email || "").trim().toLowerCase() !== targetEmail));
                              } else if (val === 'inactive') {
                                setLocalDeactivated(prev => [...prev.filter(email => (email || "").trim().toLowerCase() !== targetEmail), p.email]);
                                setLocalHidden(prev => prev.filter(email => (email || "").trim().toLowerCase() !== targetEmail));
                              } else if (val === 'hidden') {
                                setLocalDeactivated(prev => prev.filter(email => (email || "").trim().toLowerCase() !== targetEmail));
                                setLocalHidden(prev => [...prev.filter(email => (email || "").trim().toLowerCase() !== targetEmail), p.email]);
                              }
                            }}
                          />
                        </td>
                        <td style={{ padding: '16px 20px', textAlign: 'right', opacity: isUserDeactivated ? 0.45 : 1 }}>
                          <button
                            onClick={() => {
                              if (isUserDeactivated) return;
                              if (isUserAdmin) {
                                setLocalAdmins(prev => prev.filter(email => email !== p.email));
                              } else {
                                setLocalAdmins(prev => [...prev, p.email]);
                              }
                            }}
                            disabled={isUserDeactivated}
                            style={{
                              background: isUserDeactivated ? '#f5f5f5' : (isUserAdmin ? '#111' : '#fff'),
                              color: isUserDeactivated ? '#aaa' : (isUserAdmin ? '#fff' : '#111'),
                              border: isUserDeactivated ? '1.5px solid #eaeaea' : (isUserAdmin ? '1.5px solid #111' : '1.5px solid #eaeaea'),
                              padding: '6px 16px',
                              borderRadius: '20px',
                              fontSize: '0.85rem',
                              fontWeight: 800,
                              cursor: isUserDeactivated ? 'not-allowed' : 'pointer',
                              transition: 'all 0.2s ease',
                              boxShadow: (!isUserDeactivated && isUserAdmin) ? '0 4px 12px rgba(17,17,17,0.15)' : 'none'
                            }}
                          >
                            {isUserAdmin ? '관리자' : '지정하기'}
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    )}

    {/* Allowed Categories Screen */}
    {currentView === "categories" && (
      <div className="custom-screen-wrapper">
        <div className="screen-header-row mobile-hide">
          <h1 className="screen-title">허용 업종 관리</h1>
        </div>

        <div className="category-stats-row">
          <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
            <div className="info-label" style={{ margin: 0 }}>등록된 허용 업종</div>
            <div style={{ fontSize: '1.5rem', fontWeight: 900 }}>{allowedCategories.length}개</div>
          </div>
          <div className="category-add-form">
            <input
              type="text"
              className="category-input"
              placeholder="새로운 허용 업종 입력 (예: 한식)"
              value={newCategoryName}
              onChange={(e) => setNewCategoryName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleAddCategory();
              }}
            />
            <button className="btn-add-category" onClick={handleAddCategory}>
              추가하기
            </button>
          </div>
        </div>

        <div className="categories-grid">
          {allowedCategories.map((cat, idx) => (
            <div key={idx} className="category-card-item">
              <span className="category-name-text">{cat}</span>
              <button className="btn-delete-cat" onClick={() => handleDeleteCategory(cat)} title="삭제">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                  <line x1="18" y1="6" x2="6" y2="18"></line>
                  <line x1="6" y1="6" x2="18" y2="18"></line>
                </svg>
              </button>
            </div>
          ))}
        </div>
      </div>
    )}

    {/* Receipt Printing Screen */}
    {currentView === "print" && (() => {
      return (
        <div className="custom-screen-wrapper">
          <div className="screen-header-row" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <h1 className="screen-title" style={{ display: 'flex', alignItems: 'center', gap: '16px', margin: 0 }}>
              <div className="month-picker" style={{ margin: 0, padding: '4px 8px', display: 'flex', alignItems: 'center', gap: '8px' }}>
                <button className="picker-arrow" onClick={handlePrevMonth} disabled={selectedMonth === monthOptions[0]}>
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="m15 18-6-6 6-6" /></svg>
                </button>
                <div style={{ minWidth: '100px', textAlign: 'center', fontSize: '1.75rem', fontWeight: 950 }}>{selectedMonth}</div>
                <button className="picker-arrow" onClick={handleNextMonth} disabled={selectedMonth === monthOptions[monthOptions.length - 1]}>
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="m9 18 6-6-6-6" /></svg>
                </button>
              </div>
            </h1>
          </div>

          {/* New Row: Filter and View Mode Switcher */}
          <div className="print-filter-row" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.75rem', flexWrap: 'wrap', gap: '1rem' }}>
            {/* Left: Filter area */}
            <div className="filter-area" style={{ display: 'flex', alignItems: 'center', gap: '1rem', flexWrap: 'wrap' }}>
              {/* Department Selection */}
              <div className="filter-select-wrapper" style={{ display: 'flex', alignItems: 'center' }}>
                <div className="filter-chips" style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                  {uniqueDepartments.map(dept => (
                    <button 
                      key={dept}
                      className={`filter-chip ${printSelectedDept === dept ? 'active' : ''}`}
                      onClick={() => setPrintSelectedDept(dept)}
                      style={{ margin: 0 }}
                    >
                      {dept} ({printDeptMemberCounts[dept] || 0})
                    </button>
                  ))}
                </div>
              </div>

              {/* Employee Search */}
              <div className="search-input-wrapper" style={{ display: 'flex', alignItems: 'center', position: 'relative' }}>
                <svg 
                  width="16" 
                  height="16" 
                  viewBox="0 0 24 24" 
                  fill="none" 
                  stroke="#999" 
                  strokeWidth="3" 
                  strokeLinecap="round" 
                  strokeLinejoin="round"
                  style={{ position: 'absolute', left: '14px', top: '50%', transform: 'translateY(-50%)', pointerEvents: 'none' }}
                >
                  <circle cx="11" cy="11" r="8"></circle>
                  <line x1="21" y1="21" x2="16.65" y2="16.65"></line>
                </svg>
                <input 
                  type="text" 
                  placeholder="직원 이름 검색..." 
                  value={printSearchEmployee}
                  onChange={(e) => setPrintSearchEmployee(e.target.value)}
                  style={{
                    padding: '0.5rem 1rem 0.5rem 2.4rem',
                    borderRadius: '30px',
                    border: '1.5px solid #eee',
                    fontSize: '0.85rem',
                    fontWeight: 600,
                    outline: 'none',
                    width: '200px',
                    height: '38px',
                    transition: 'all 0.2s ease',
                    boxShadow: '0 2px 8px rgba(0,0,0,0.02)',
                    boxSizing: 'border-box'
                  }}
                />
                {printSearchEmployee && (
                  <button 
                    onClick={() => setPrintSearchEmployee("")}
                    style={{
                      position: 'absolute',
                      right: '10px',
                      top: '50%',
                      transform: 'translateY(-50%)',
                      background: 'none',
                      border: 'none',
                      cursor: 'pointer',
                      color: '#999',
                      fontSize: '1.1rem',
                      fontWeight: 'bold',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      padding: '4px'
                    }}
                  >
                    ×
                  </button>
                )}
              </div>
            </div>

            {/* Right: View Mode Toggle */}
            <div className="view-selector-wrapper desktop-only" style={{ display: 'flex', background: '#f5f5f5', borderRadius: 12, padding: 3, border: '1.5px solid #eee' }}>
              <button 
                onClick={() => setPrintViewMode("list")}
                style={{ 
                  background: printViewMode === "list" ? "#fff" : "transparent",
                  border: printViewMode === "list" ? "1.5px solid #111" : "none",
                  borderRadius: 9,
                  padding: "6px 14px",
                  cursor: "pointer",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: "6px",
                  boxShadow: printViewMode === "list" ? "0 2px 6px rgba(0,0,0,0.05)" : "none",
                  fontSize: "0.85rem",
                  fontWeight: 750,
                  color: printViewMode === "list" ? "#111" : "#888",
                  transition: 'all 0.2s'
                }}
              >
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                  <line x1="8" y1="6" x2="21" y2="6"></line>
                  <line x1="8" y1="12" x2="21" y2="12"></line>
                  <line x1="8" y1="18" x2="21" y2="18"></line>
                  <line x1="3" y1="6" x2="3.01" y2="6"></line>
                  <line x1="3" y1="12" x2="3.01" y2="12"></line>
                  <line x1="3" y1="18" x2="3.01" y2="18"></line>
                </svg>
                목록형
              </button>
              <button 
                onClick={() => setPrintViewMode("card")}
                style={{ 
                  background: printViewMode === "card" ? "#fff" : "transparent",
                  border: printViewMode === "card" ? "1.5px solid #111" : "none",
                  borderRadius: 9,
                  padding: "6px 14px",
                  cursor: "pointer",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: "6px",
                  boxShadow: printViewMode === "card" ? "0 2px 6px rgba(0,0,0,0.05)" : "none",
                  fontSize: "0.85rem",
                  fontWeight: 750,
                  color: printViewMode === "card" ? "#111" : "#888",
                  transition: 'all 0.2s'
                }}
              >
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                  <rect x="3" y="3" width="7" height="9" rx="1"></rect>
                  <rect x="14" y="3" width="7" height="5" rx="1"></rect>
                  <rect x="14" y="12" width="7" height="9" rx="1"></rect>
                  <rect x="3" y="16" width="7" height="5" rx="1"></rect>
                </svg>
                카드뷰
              </button>
            </div>
          </div>

          {/* 직원 이름 선택 칩 목록 */}
          <div className="employee-chips-row" style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginBottom: '1rem', background: '#fafafa', padding: '8px 12px', borderRadius: '12px', border: '1.5px solid #f0f0f0', alignItems: 'center' }}>
            {printFilteredEmployees.length === 0 ? (
              <span style={{ fontSize: '0.85rem', color: '#999' }}>해당 부서에 직원이 없습니다.</span>
            ) : (
              printFilteredEmployees.map(name => {
                const isActive = printSearchEmployee.trim().toLowerCase() === name.toLowerCase();
                return (
                  <button
                    key={name}
                    className={`filter-chip ${isActive ? 'active' : ''}`}
                    onClick={() => setPrintSearchEmployee(isActive ? "" : name)}
                    style={{ 
                      padding: '4px 12px', 
                      fontSize: '0.8rem', 
                      fontWeight: isActive ? 800 : 600,
                      borderRadius: '20px',
                      height: 'auto',
                      margin: 0
                    }}
                  >
                    {name}
                  </button>
                );
              })
            )}
          </div>

          <div className="print-dashboard-layout">
            <div className="print-list-panel">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.25rem', flexWrap: 'wrap', gap: '12px' }}>
                <div style={{ fontSize: '1.1rem', fontWeight: 900 }}>
                  총 <span style={{ color: '#ef4444' }}>{filteredApprovedSettlements.length}</span>개의 영수증이 승인되었습니다.
                </div>
                <div className="print-controls-row" style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                  {/* Mobile Only combined row (view mode on left, dropdown on right) */}
                  <div className="mobile-only print-mobile-controls" style={{ width: '100%', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
                    <div className="view-selector-wrapper" style={{ display: 'flex', background: '#f5f5f5', borderRadius: 12, padding: 3, border: '1.5px solid #eee' }}>
                      <button 
                        onClick={() => setPrintViewMode("list")}
                        style={{ 
                          background: printViewMode === "list" ? "#fff" : "transparent",
                          border: printViewMode === "list" ? "1.5px solid #111" : "none",
                          borderRadius: 9,
                          padding: "6px 12px",
                          cursor: "pointer",
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                          gap: "6px",
                          boxShadow: printViewMode === "list" ? "0 2px 6px rgba(0,0,0,0.05)" : "none",
                          fontSize: "0.85rem",
                          fontWeight: 750,
                          color: printViewMode === "list" ? "#111" : "#888",
                          transition: 'all 0.2s'
                        }}
                      >
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                          <line x1="8" y1="6" x2="21" y2="6"></line>
                          <line x1="8" y1="12" x2="21" y2="12"></line>
                          <line x1="8" y1="18" x2="21" y2="18"></line>
                          <line x1="3" y1="6" x2="3.01" y2="6"></line>
                          <line x1="3" y1="12" x2="3.01" y2="12"></line>
                          <line x1="3" y1="18" x2="3.01" y2="18"></line>
                        </svg>
                        목록형
                      </button>
                      <button 
                        onClick={() => setPrintViewMode("card")}
                        style={{ 
                          background: printViewMode === "card" ? "#fff" : "transparent",
                          border: printViewMode === "card" ? "1.5px solid #111" : "none",
                          borderRadius: 9,
                          padding: "6px 12px",
                          cursor: "pointer",
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                          gap: "6px",
                          boxShadow: printViewMode === "card" ? "0 2px 6px rgba(0,0,0,0.05)" : "none",
                          fontSize: "0.85rem",
                          fontWeight: 750,
                          color: printViewMode === "card" ? "#111" : "#888",
                          transition: 'all 0.2s'
                        }}
                      >
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                          <rect x="3" y="3" width="7" height="9" rx="1"></rect>
                          <rect x="14" y="3" width="7" height="5" rx="1"></rect>
                          <rect x="14" y="12" width="7" height="9" rx="1"></rect>
                          <rect x="3" y="16" width="7" height="5" rx="1"></rect>
                        </svg>
                        카드뷰
                      </button>
                    </div>

                    <PrintSortSelect 
                      field={printSortField} 
                      asc={printSortAsc} 
                      onChangeField={setPrintSortField} 
                      onChangeAsc={setPrintSortAsc} 
                      printViewMode={printViewMode} 
                    />
                  </div>

                  {/* Desktop Sort Dropdown */}
                  <div className="desktop-only">
                    <PrintSortSelect 
                      field={printSortField} 
                      asc={printSortAsc} 
                      onChangeField={setPrintSortField} 
                      onChangeAsc={setPrintSortAsc} 
                      printViewMode={printViewMode} 
                    />
                  </div>
                </div>
              </div>

              {printViewMode === "list" ? (
                <div className="print-table-wrapper">
                  <table className="print-dashboard-table">
                    <thead>
                      <tr>
                        <th style={{ width: '60px', userSelect: 'none' }}>
                          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100%', minHeight: '20px' }}>
                            <input
                              type="checkbox"
                              className="table-checkbox"
                              style={{ margin: 0, verticalAlign: 'middle' }}
                              checked={filteredApprovedSettlements.length > 0 && selectedPrintIds.size === filteredApprovedSettlements.length}
                              onChange={(e) => {
                                if (e.target.checked) {
                                  setSelectedPrintIds(new Set(filteredApprovedSettlements.map(s => s.id)));
                                } else {
                                  setSelectedPrintIds(new Set());
                                }
                              }}
                            />
                          </div>
                        </th>
                        <th 
                          onClick={() => {
                            if (printSortField === "date") {
                              setPrintSortAsc(!printSortAsc);
                            } else {
                              setPrintSortField("date");
                              setPrintSortAsc(true);
                            }
                          }}
                          style={{ cursor: 'pointer', userSelect: 'none' }}
                          title="날짜로 정렬"
                        >
                          <div style={{ display: 'inline-flex', alignItems: 'center', verticalAlign: 'middle' }}>
                            <span>날짜</span>
                            <SortArrow active={printSortField === "date"} asc={printSortAsc} />
                          </div>
                        </th>
                        <th 
                          onClick={() => {
                            if (printSortField === "user") {
                              setPrintSortAsc(!printSortAsc);
                            } else {
                              setPrintSortField("user");
                              setPrintSortAsc(true);
                            }
                          }}
                          style={{ cursor: 'pointer', userSelect: 'none' }}
                          title="사용자로 정렬"
                        >
                          <div style={{ display: 'inline-flex', alignItems: 'center', verticalAlign: 'middle' }}>
                            <span>사용자</span>
                            <SortArrow active={printSortField === "user"} asc={printSortAsc} />
                          </div>
                        </th>
                        <th 
                          onClick={() => {
                            if (printSortField === "store") {
                              setPrintSortAsc(!printSortAsc);
                            } else {
                              setPrintSortField("store");
                              setPrintSortAsc(true);
                            }
                          }}
                          style={{ cursor: 'pointer', userSelect: 'none' }}
                          title="사용처로 정렬"
                        >
                          <div style={{ display: 'inline-flex', alignItems: 'center', verticalAlign: 'middle' }}>
                            <span>사용처</span>
                            <SortArrow active={printSortField === "store"} asc={printSortAsc} />
                          </div>
                        </th>
                        <th 
                          onClick={() => {
                            if (printSortField === "category") {
                              setPrintSortAsc(!printSortAsc);
                            } else {
                              setPrintSortField("category");
                              setPrintSortAsc(true);
                            }
                          }}
                          style={{ cursor: 'pointer', userSelect: 'none' }}
                          title="업종으로 정렬"
                        >
                          <div style={{ display: 'inline-flex', alignItems: 'center', verticalAlign: 'middle' }}>
                            <span>업종</span>
                            <SortArrow active={printSortField === "category"} asc={printSortAsc} />
                          </div>
                        </th>
                        <th 
                          onClick={() => {
                            if (printSortField === "amount") {
                              setPrintSortAsc(!printSortAsc);
                            } else {
                              setPrintSortField("amount");
                              setPrintSortAsc(true);
                            }
                          }}
                          style={{ textAlign: 'right', cursor: 'pointer', userSelect: 'none' }}
                          title="금액으로 정렬"
                        >
                          <div style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'flex-end', width: '100%', verticalAlign: 'middle' }}>
                            <span>금액</span>
                            <SortArrow active={printSortField === "amount"} asc={printSortAsc} />
                          </div>
                        </th>
                        <th style={{ textAlign: 'center', width: '80px' }}>영수증</th>
                      </tr>
                    </thead>
                    <tbody>
                      {sortedFilteredApprovedSettlements.length === 0 ? (
                        <tr>
                          <td colSpan="7" style={{ textAlign: 'center', padding: '3rem 0', color: '#999', fontWeight: 600 }}>
                            해당 조건에 승인 완료된 영수증 내역이 없습니다.
                          </td>
                        </tr>
                      ) : (
                        sortedFilteredApprovedSettlements.map(s => (
                          <tr key={s.id}>
                            <td style={{ textAlign: 'center', width: '60px' }}>
                              <input
                                type="checkbox"
                                className="table-checkbox"
                                checked={selectedPrintIds.has(s.id)}
                                onChange={(e) => {
                                  const next = new Set(selectedPrintIds);
                                  if (e.target.checked) {
                                    next.add(s.id);
                                  } else {
                                    next.delete(s.id);
                                    }
                                  setSelectedPrintIds(next);
                                }}
                              />
                            </td>
                            <td>{s.date}</td>
                            <td>
                              {s.user_name || "미지정"}{" "}
                              <span style={{ fontSize: '0.75rem', color: '#888', fontWeight: 600 }}>
                                ({findProfileForSettlement(allProfiles, s)?.department || "기타"})
                              </span>
                            </td>
                            <td>{s.store_name || s.storeName || "상호명 없음"}</td>
                            <td>{s.category || "-"}</td>
                            <td className="amount-cell" style={{ textAlign: 'right' }}>
                              ₩{parseInt(s.amount || 0).toLocaleString()}
                            </td>
                            <td style={{ textAlign: 'center' }}>
                              {s.image_url ? (
                                <img
                                  src={s.image_url}
                                  alt="영수증"
                                  className="table-receipt-thumb"
                                  onClick={() => window.open(s.image_url, '_blank')}
                                />
                              ) : (
                                <span style={{ fontSize: '0.8rem', color: '#ccc' }}>없음</span>
                              )}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              ) : (
                /* Card View Mode */
                <div style={{ marginTop: '1rem' }}>
                  {sortedFilteredApprovedSettlements.length === 0 ? (
                    <div style={{ textAlign: 'center', padding: '5rem 0', color: '#999', fontWeight: 600 }}>
                      해당 조건에 승인 완료된 영수증 내역이 없습니다.
                    </div>
                  ) : (
                    <div className="receipt-masonry-grid">
                      {sortedFilteredApprovedSettlements.map(s => {
                        const dept = findProfileForSettlement(allProfiles, s)?.department || "기타";
                        return (
                          <div 
                            key={s.id} 
                            className="receipt-card-item"
                            onClick={() => {
                              const next = new Set(selectedPrintIds);
                              if (next.has(s.id)) {
                                next.delete(s.id);
                              } else {
                                next.add(s.id);
                              }
                              setSelectedPrintIds(next);
                            }}
                          >
                            {/* Checkbox overlay */}
                            <div 
                              style={{ 
                                position: 'absolute', 
                                top: '12px', 
                                left: '12px', 
                                zIndex: 5, 
                                background: 'rgba(255,255,255,0.9)', 
                                borderRadius: '8px', 
                                padding: '6px', 
                                display: 'flex', 
                                alignItems: 'center',
                                boxShadow: '0 2px 10px rgba(0,0,0,0.1)'
                              }}
                              onClick={(e) => e.stopPropagation()}
                            >
                              <input
                                type="checkbox"
                                className="table-checkbox"
                                checked={selectedPrintIds.has(s.id)}
                                onChange={(e) => {
                                  const next = new Set(selectedPrintIds);
                                  if (e.target.checked) {
                                    next.add(s.id);
                                  } else {
                                    next.delete(s.id);
                                  }
                                  setSelectedPrintIds(next);
                                }}
                              />
                            </div>

                            {/* Receipt Image */}
                            <div style={{ width: '100%', overflow: 'hidden', borderRadius: '12px', background: '#fcfcfc', border: '1px solid #f0f0f0', display: 'flex', justifyContent: 'center', alignItems: 'center', position: 'relative' }}>
                              {s.image_url ? (
                                <img
                                  src={s.image_url}
                                  alt="영수증"
                                  style={{ width: '100%', height: 'auto', display: 'block', objectFit: 'contain', maxHeight: '350px' }}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    window.open(s.image_url, '_blank');
                                  }}
                                />
                              ) : (
                                <div style={{ height: '180px', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#ccc', fontSize: '0.9rem', fontWeight: 600 }}>
                                  영수증 이미지 없음
                                </div>
                              )}
                            </div>

                            {/* Details Footer */}
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', padding: '4px' }}>
                              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                <span style={{ fontSize: '0.8rem', color: '#888', fontWeight: 700 }}>{s.date}</span>
                                <span style={{ fontSize: '0.75rem', background: '#f0f0f0', color: '#666', padding: '2px 8px', borderRadius: '20px', fontWeight: 800 }}>{s.category || "-"}</span>
                              </div>
                              <div style={{ fontSize: '0.95rem', fontWeight: 900, color: '#111', marginTop: '2px' }}>
                                {s.store_name || s.storeName || "상호명 없음"}
                              </div>
                              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '4px', borderTop: '1px solid #f5f5f5', paddingTop: '8px' }}>
                                <span style={{ fontSize: '0.85rem', color: '#333', fontWeight: 750 }}>
                                  {s.user_name || "미지정"} <span style={{ fontSize: '0.75rem', color: '#888', fontWeight: 600 }}>({dept})</span>
                                </span>
                                <span style={{ fontSize: '1.1rem', fontWeight: 950, color: '#000' }}>
                                  ₩{parseInt(s.amount || 0).toLocaleString()}
                                </span>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="print-summary-sidebar">
              <h3 className="summary-sidebar-title">출력 요약 정보</h3>
              <div className="summary-sidebar-stat-row">
                <span className="summary-sidebar-label">조회 연월</span>
                <span className="summary-sidebar-value">{selectedMonth}</span>
              </div>
              <div className="summary-sidebar-stat-row">
                <span className="summary-sidebar-label">선택된 건수</span>
                <span className="summary-sidebar-value">{selectedPrintIds.size}건</span>
              </div>
              <div className="summary-sidebar-stat-row">
                <span className="summary-sidebar-label" style={{ color: '#000', fontWeight: 700 }}>영수증 합계 금액</span>
                <span className="summary-sidebar-value" style={{ color: '#ef4444' }}>
                  ₩{totalSelectedAmount.toLocaleString()}
                </span>
              </div>
              <div className="summary-sidebar-stat-row" style={{ borderTop: '1.5px solid #eee', paddingTop: '16px', marginTop: '4px' }}>
                <span className="summary-sidebar-label" style={{ color: '#000', fontSize: '0.95rem', fontWeight: 800 }}>
                  {printSearchEmployee.trim() ? (
                    `[${printSearchEmployee.trim()}] ${selectedMonthNum}월 입금 금액`
                  ) : (
                    `${selectedMonthNum}월 총 입금 금액`
                  )}
                </span>
                <span className="summary-sidebar-value" style={{ fontSize: '1.35rem', fontWeight: 950, color: '#111' }}>
                  ₩{printSearchEmployee.trim() ? (
                    printFilteredUsersTotal.toLocaleString()
                  ) : (
                    (totals?.total || 0).toLocaleString()
                  )}
                </span>
              </div>
              {/* 인쇄하기 (블랙 버튼) */}
              <button
                className="btn-trigger-print"
                disabled={selectedPrintIds.size === 0}
                onClick={() => window.print()}
                style={{
                  width: '100%',
                  height: '52px',
                  borderRadius: '10px',
                  border: 'none',
                  background: selectedPrintIds.size === 0 ? '#f5f5f5' : '#000',
                  color: selectedPrintIds.size === 0 ? '#ccc' : '#fff',
                  fontWeight: '800',
                  fontSize: '15px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '8px',
                  cursor: selectedPrintIds.size === 0 ? 'not-allowed' : 'pointer',
                  marginBottom: '0px',
                  transition: 'all 0.2s ease-in-out',
                }}
              >
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round">
                  <polyline points="6 9 6 2 18 2 18 9"></polyline>
                  <path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"></path>
                  <rect x="6" y="14" width="12" height="8"></rect>
                </svg>
                인쇄하기
              </button>

              {/* 다운로드 (화이트 버튼) */}
              <button
                className="btn-trigger-zip-download"
                disabled={selectedPrintIds.size === 0 || isDownloadingZip}
                onClick={handleDownloadZip}
                style={{
                  width: '100%',
                  height: '52px',
                  borderRadius: '10px',
                  border: selectedPrintIds.size === 0 ? '1.5px solid #eee' : '1.5px solid #000',
                  background: '#fff',
                  color: (selectedPrintIds.size === 0 || isDownloadingZip) ? '#ccc' : '#000',
                  fontWeight: '800',
                  fontSize: '15px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '8px',
                  cursor: (selectedPrintIds.size === 0 || isDownloadingZip) ? 'not-allowed' : 'pointer',
                  marginTop: '0px',
                  marginBottom: '0px',
                  transition: 'all 0.2s ease-in-out',
                }}
              >
                {isDownloadingZip ? (
                  <>
                    <svg className="spinner" width="16" height="16" viewBox="0 0 50 50" style={{ animation: 'spin 1s linear infinite' }}>
                      <circle cx="25" cy="25" r="20" fill="none" stroke="currentColor" strokeWidth="5" strokeDasharray="80 200" />
                    </svg>
                    <span>준비 중 ({zipDownloadProgress})</span>
                  </>
                ) : (
                  <>
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                      <polyline points="7 10 12 15 17 10" />
                      <line x1="12" y1="15" x2="12" y2="3" />
                    </svg>
                    <span>다운로드</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      );
    })()}

      {/* Side Panel */}
      {selectedUser && (
        <div className="side-panel-overlay" onClick={() => { setSelectedUser(null); setSelectedHistoryItem(null); }}>
          <div className="side-panel shadow-side" onClick={e => e.stopPropagation()}>
            <div className="panel-header">
              <button 
                className="close-btn" 
                style={{ fontSize: '1.8rem', opacity: 1, display: 'flex', alignItems: 'center' }} 
                onClick={() => {
                  if (selectedHistoryItem) setSelectedHistoryItem(null);
                  else setSelectedUser(null);
                }}
              >
                {selectedHistoryItem ? (
                  <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="M19 12H5M12 19l-7-7 7-7"/></svg>
                ) : '×'}
              </button>
              <div className="user-name" style={{ fontSize: '1.15rem', fontWeight: 850 }}>
                {selectedHistoryItem ? "요청 상세" : "정산내역"}
              </div>
            </div>

            <div className="panel-content history-layout" onScroll={(e) => {
              if (!selectedHistoryItem) setShowHistoryShadow(e.target.scrollTop > 5);
            }}>
              {!selectedHistoryItem ? (
                <>
                  <div style={{ zIndex: 10, background: '#fff', position: 'sticky', top: 0, paddingBottom: '1rem', boxShadow: showHistoryShadow ? '0 10px 20px -10px rgba(0,0,0,0.12)' : 'none', borderBottom: showHistoryShadow ? '1px solid rgba(0,0,0,0.05)' : 'none', transition: '0.2s', margin: '0 -4px 0', padding: '0 4px 1rem' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '1.25rem', marginTop: '1rem' }}>
                      <div className="user-name" style={{ fontSize: '1rem', fontWeight: 900 }}>{selectedUser.name}</div>
                      <div className="dept-label" style={{ fontSize: '0.85rem', color: '#888', fontWeight: 600 }}>{selectedUser.department}</div>
                    </div>

                    {/* New Month Selector & View Mode Switcher for Admin Drawer */}
                    <div style={{ padding: "0 0 16px", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                      {/* Left: Month selector */}
                      <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                        <button 
                          onClick={() => {
                            let nm = historyListMonth - 1;
                            let ny = historyListYear;
                            if (nm < 1) { nm = 12; ny--; }
                            setHistoryListYear(ny);
                            setHistoryListMonth(nm);
                          }}
                          style={{ background: "none", border: "none", cursor: "pointer", display: "flex", alignItems: "center", padding: 4 }}
                        >
                          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#666" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><polyline points="15 18 9 12 15 6"></polyline></svg>
                        </button>
                        <span style={{ fontSize: 16, fontWeight: 900, color: "#111" }}>{historyListYear}년 {String(historyListMonth).padStart(2, "0")}월</span>
                        <button 
                          onClick={() => {
                            let nm = historyListMonth + 1;
                            let ny = historyListYear;
                            if (nm > 12) { nm = 1; ny++; }
                            const now = new Date();
                            if (ny > now.getFullYear() || (ny === now.getFullYear() && nm > now.getMonth() + 1)) {
                              return;
                            }
                            setHistoryListYear(ny);
                            setHistoryListMonth(nm);
                          }}
                          style={{ 
                            background: "none", 
                            border: "none", 
                            cursor: "pointer", 
                            display: "flex", 
                            alignItems: "center", 
                            padding: 4,
                            opacity: (() => {
                              const now = new Date();
                              const nextY = historyListMonth === 12 ? historyListYear + 1 : historyListYear;
                              const nextM = historyListMonth === 12 ? 1 : historyListMonth + 1;
                              return (nextY > now.getFullYear() || (nextY === now.getFullYear() && nextM > now.getMonth() + 1)) ? 0.3 : 1;
                            })(),
                            pointerEvents: (() => {
                              const now = new Date();
                              const nextY = historyListMonth === 12 ? historyListYear + 1 : historyListYear;
                              const nextM = historyListMonth === 12 ? 1 : historyListMonth + 1;
                              return (nextY > now.getFullYear() || (nextY === now.getFullYear() && nextM > now.getMonth() + 1)) ? "none" : "auto";
                            })()
                          }}
                        >
                          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#666" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><polyline points="9 18 15 12 9 6"></polyline></svg>
                        </button>
                      </div>

                      {/* Right: View Mode Toggle */}
                      <div style={{ display: "flex", background: "#f5f5f5", borderRadius: 12, padding: 3, border: "1.5px solid #eee" }}>
                        <button 
                          onClick={() => setHistoryViewMode("list")}
                          style={{ 
                            background: historyViewMode === "list" ? "#fff" : "transparent",
                            border: historyViewMode === "list" ? "1.5px solid #111" : "none",
                            borderRadius: 9,
                            padding: "6px 10px",
                            cursor: "pointer",
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "center",
                            boxShadow: historyViewMode === "list" ? "0 2px 6px rgba(0,0,0,0.05)" : "none",
                            marginRight: 2
                          }}
                        >
                          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke={historyViewMode === "list" ? "#111" : "#888"} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                            <line x1="8" y1="6" x2="21" y2="6"></line>
                            <line x1="8" y1="12" x2="21" y2="12"></line>
                            <line x1="8" y1="18" x2="21" y2="18"></line>
                            <line x1="3" y1="6" x2="3.01" y2="6"></line>
                            <line x1="3" y1="12" x2="3.01" y2="12"></line>
                            <line x1="3" y1="18" x2="3.01" y2="18"></line>
                          </svg>
                        </button>
                        <button 
                          onClick={() => setHistoryViewMode("calendar")}
                          style={{ 
                            background: historyViewMode === "calendar" ? "#fff" : "transparent",
                            border: historyViewMode === "calendar" ? "1.5px solid #111" : "none",
                            borderRadius: 9,
                            padding: "6px 10px",
                            cursor: "pointer",
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "center",
                            boxShadow: historyViewMode === "calendar" ? "0 2px 6px rgba(0,0,0,0.05)" : "none"
                          }}
                        >
                          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke={historyViewMode === "calendar" ? "#111" : "#888"} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                            <rect x="3" y="4" width="18" height="18" rx="2" ry="2"></rect>
                            <line x1="16" y1="2" x2="16" y2="6"></line>
                            <line x1="8" y1="2" x2="8" y2="6"></line>
                            <line x1="3" y1="10" x2="21" y2="10"></line>
                          </svg>
                        </button>
                      </div>
                    </div>

                    <div className="history-list-filter-row">
                      <div className="filter-chips">
                        {["전체", "승인", "보류", "반려"].map(f => (
                          <button 
                            key={f} 
                            className={`filter-chip ${historyFilter === f ? 'active' : ''}`}
                            onClick={() => setHistoryFilter(f)}
                          >
                            {f}
                          </button>
                        ))}
                      </div>
                      {historyViewMode === "list" && (
                        <button 
                          className="sort-toggle-btn"
                          onClick={() => setHistorySortType(prev => prev === "upload" ? "date" : "upload")}
                        >
                          <span>{historySortType === "upload" ? "업로드순" : "날짜순"}</span>
                          <div className="sort-arrows">
                             <span className="arrow">▲</span>
                             <span className="arrow">▼</span>
                          </div>
                        </button>
                      )}
                    </div>
                  </div>

                  {historyViewMode === "list" ? (
                    <div className="history-list no-scrollbar" style={{ paddingBottom: '2rem' }}>
                      {(() => {
                        const monthFilteredHistory = (selectedUser.history || []).filter(item => {
                          if (!item.date) return false;
                          const p = item.date.split(" ")[0].split("-");
                          return parseInt(p[0]) === historyListYear && parseInt(p[1]) === historyListMonth;
                        });

                        const filteredHistory = monthFilteredHistory.filter(item => {
                          if (historyFilter === "전체") return true;
                          if (historyFilter === "승인") return item.status === "승인완료";
                          if (historyFilter === "보류") return item.status === "보류" || item.status === "예외요청";
                          if (historyFilter === "반려") return item.status === "반려";
                          return false;
                        });

                        const sortedHistory = [...filteredHistory].sort((a, b) => {
                          if (historySortType === "date") return new Date(a.date) - new Date(b.date);
                          return new Date(b.date) - new Date(a.date);
                        });

                        return sortedHistory.map((item, idx) => {
                          const isViolation = item.status === "보류" || item.status === "예외요청";
                          const isApproved = item.status === "승인완료";
                          const isRejected = item.status === "반려";
                          return (
                            <div key={idx} className="history-item-card" onClick={() => setSelectedHistoryItem(item)}>
                              <div className="history-card-top">
                                <span className="history-meta">{item.date.split(' ')[0]} · {item.category || "식당"}</span>
                                <span className={`history-status-badge ${isApproved ? 'approved' : (isRejected ? 'pending' : 'pending')}`} style={{ background: isRejected ? '#FEE2E2' : '', color: isRejected ? '#E24B4A' : '' }}>
                                  {item.status}
                                </span>
                              </div>
                              <div className="history-card-title">
                                {item.store || item.desc}
                              </div>
                              <div className="history-card-footer">
                                <div className="history-amount">₩{item.amount.toLocaleString()}</div>
                                <button className="history-delete-btn" onClick={(e) => { e.stopPropagation(); customAlert('정산 내역을 삭제하시겠습니까? (이 기능은 데모이며 비활성화되어 있습니다.)'); }}>
                                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#999" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M3 6h18m-2 0v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6m3 0V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"></path></svg>
                                </button>
                              </div>
                            </div>
                          );
                        });
                      })()}
                      {(selectedUser.history || []).filter(item => {
                        if (!item.date) return false;
                        const p = item.date.split(" ")[0].split("-");
                        return parseInt(p[0]) === historyListYear && parseInt(p[1]) === historyListMonth;
                      }).length === 0 && (
                        <div style={{ color: '#ccc', textAlign: 'center', padding: '5rem 0' }}>정산 내역이 없습니다.</div>
                      )}
                    </div>
                  ) : (
                    /* Calendar View (Mon-Fri) for Admin Drawer */
                    <div style={{ display: "flex", flexDirection: "column", overflow: "hidden", paddingBottom: "2rem" }}>
                      {/* Weekday headers */}
                      <div style={{ display: "grid", gridTemplateColumns: "repeat(5, 1fr)", gap: 8, padding: "12px 4px", borderBottom: "1.5px solid #eee", textAlign: "center" }}>
                        {["월", "화", "수", "목", "금"].map((d, idx) => (
                          <span key={idx} style={{ fontSize: 13, fontWeight: 800, color: "#666" }}>{d}</span>
                        ))}
                      </div>

                      {/* Weeks */}
                      <div style={{ display: "flex", flexDirection: "column", gap: 12, padding: "12px 4px" }}>
                        {getWeeksInMonth(historyListYear, historyListMonth).map((week, wIdx) => (
                          <div key={wIdx} style={{ display: "grid", gridTemplateColumns: "repeat(5, 1fr)", gap: 8, textAlign: "center" }}>
                            {week.map((date, dIdx) => {
                              if (!date) {
                                return <div key={dIdx} style={{ height: 64 }} />;
                              }

                              const localY = date.getFullYear();
                              const localM = String(date.getMonth() + 1).padStart(2, '0');
                              const localD = String(date.getDate()).padStart(2, '0');
                              const dateKey = `${localY}-${localM}-${localD}`;

                              // Find history item matching this date
                              const daySub = (selectedUser.history || []).find(h => h.date && h.date.split(' ')[0] === dateKey);

                              const today = new Date();
                              const isToday = localY === today.getFullYear() && date.getMonth() === today.getMonth() && date.getDate() === today.getDate();

                              // Filter condition
                              let matchesFilter = true;
                              if (daySub) {
                                if (historyFilter === "승인") {
                                  matchesFilter = daySub.status === "승인완료";
                                } else if (historyFilter === "보류") {
                                  matchesFilter = daySub.status === "보류" || daySub.status === "예외요청";
                                } else if (historyFilter === "반려") {
                                  matchesFilter = daySub.status === "반려";
                                }
                              } else {
                                matchesFilter = historyFilter === "전체";
                              }

                              const displaySub = matchesFilter ? daySub : null;

                              let isIssue = false;
                              if (displaySub) {
                                isIssue = displaySub.status === "반려" || displaySub.status === "보류" || displaySub.status === "예외요청";
                              }
                              const amountColor = isIssue ? "#E24B4A" : "#3b82f6";

                              return (
                                <div 
                                  key={dIdx}
                                  onClick={() => {
                                    if (displaySub) {
                                      setSelectedHistoryItem(displaySub);
                                    }
                                  }}
                                  style={{
                                    height: 64,
                                    display: "flex",
                                    flexDirection: "column",
                                    alignItems: "center",
                                    justifyContent: "space-between",
                                    padding: "6px 2px",
                                    borderRadius: 12,
                                    cursor: displaySub ? "pointer" : "default",
                                    background: displaySub ? "#fff" : "transparent",
                                    boxShadow: displaySub ? "0 4px 12px rgba(0,0,0,0.02)" : "none",
                                    border: displaySub ? "1px solid #f0f0f0" : "none"
                                  }}
                                >
                                  {/* Day Number */}
                                  <div style={{
                                    width: 24,
                                    height: 24,
                                    borderRadius: "50%",
                                    background: isToday ? "#e5e7eb" : "transparent",
                                    display: "flex",
                                    alignItems: "center",
                                    justifyContent: "center",
                                    fontSize: 12,
                                    fontWeight: isToday ? 900 : 700,
                                    color: isToday ? "#111" : (displaySub ? "#111" : "#bbb")
                                  }}>
                                    {date.getDate()}
                                  </div>

                                  {/* Amount */}
                                  <div style={{ minHeight: 16, display: "flex", alignItems: "center" }}>
                                    {displaySub ? (
                                      <span style={{ fontSize: 10, fontWeight: 900, color: amountColor }}>
                                        {parseInt(displaySub.amount || 0).toLocaleString()}
                                      </span>
                                    ) : (
                                      <span style={{ fontSize: 10, color: "#ccc" }}>-</span>
                                    )}
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </>
              ) : (
                <div className="history-detail-view no-scrollbar" style={{ display: 'flex', flexDirection: 'column', height: '100%', overflow: 'hidden' }}>
                    {/* Sticky Summary Card */}
                    <div style={{ 
                      position: 'relative', 
                      zIndex: 100, 
                      background: '#fff', 
                      padding: '4px 4px 0',
                      margin: '0 -4px',
                      boxShadow: showHistoryDetailShadow ? '0 10px 20px -10px rgba(0,0,0,0.12)' : 'none',
                      borderBottom: showHistoryDetailShadow ? '1px solid rgba(0,0,0,0.05)' : 'none',
                      transition: '0.2s',
                      flexShrink: 0
                    }}>
                      <div className="receipt-card detailed" style={{ 
                        background: '#fff', 
                        borderRadius: '16px', 
                        padding: '24px',
                        boxShadow: '0 4px 20px rgba(0,0,0,0.05)',
                        marginBottom: '16px',
                        border: '1px solid #f0f0f0'
                      }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '16px' }}>
                          <span style={{ fontSize: '0.9rem', color: '#999', fontWeight: 600 }}>{selectedHistoryItem.date.split(' ')[0]}</span>
                          <span style={{ 
                            backgroundColor: selectedHistoryItem.status === '승인완료' ? '#E2F5EC' : (selectedHistoryItem.status === '반려' ? '#FEE2E2' : '#FFF4E5'), 
                            color: selectedHistoryItem.status === '승인완료' ? '#1E8A4A' : (selectedHistoryItem.status === '반려' ? '#E24B4A' : '#D97706'), 
                            padding: '4px 10px', 
                            borderRadius: '8px', 
                            fontSize: '0.75rem', 
                            fontWeight: 700 
                          }}>
                            {selectedHistoryItem.status === '승인완료' ? '승인완료' : (selectedHistoryItem.status === '반려' ? '반려' : '예외요청')}
                          </span>
                        </div>
                        
                        <div style={{ fontSize: '1.1rem', fontWeight: 500, color: '#111', marginBottom: '16px', lineHeight: 1.3 }}>
                          {selectedHistoryItem.category || "메뉴"} · {selectedHistoryItem.desc}
                        </div>

                        <div style={{ marginBottom: '10px' }}>
                          {(() => {
                            const dObj = { 
                              id: selectedHistoryItem.id, 
                              date: selectedHistoryItem.date.split(' ')[0], 
                              time: selectedHistoryItem.time || selectedHistoryItem.date.split(' ')[1],
                              category: selectedHistoryItem.category,
                              amount: selectedHistoryItem.amount,
                              store_name: selectedHistoryItem.desc || selectedHistoryItem.store_name || selectedHistoryItem.store
                            };
                            const issues = validate(dObj, allowedCategories, rawSettlements);
                            const filteredIssues = issues.filter(iss => !iss.includes("이미 제출된 내역"));
                            if (filteredIssues.length === 0) return null;
                            return filteredIssues.map((iss, idx) => {
                              const isApprovedOrRejected = selectedHistoryItem.status === '승인완료' || selectedHistoryItem.status === '반려';
                              return (
                                <div key={idx} style={{ 
                                  display: "flex", 
                                  alignItems: "flex-start", 
                                  gap: 8, 
                                  color: isApprovedOrRejected ? "rgba(226, 75, 74, 0.4)" : "#e24b4a", 
                                  fontSize: '0.85rem', 
                                  fontWeight: 700, 
                                  lineHeight: 1.5, 
                                  marginBottom: 6 
                                }}>
                                  <span style={{ flexShrink: 0, marginTop: 2, opacity: isApprovedOrRejected ? 0.4 : 1 }}><Icon.Alert size={14} /></span>
                                  <span style={{ textDecoration: isApprovedOrRejected ? 'line-through' : 'none' }}>{iss}</span>
                                </div>
                              );
                            });
                          })()}
                        </div>

                        {selectedHistoryItem.image_url && (
                          <button onClick={() => window.open(selectedHistoryItem.image_url, '_blank')} style={{ padding: '6px 14px', borderRadius: '20px', border: '1.5px solid #111', background: 'none', fontSize: '0.8rem', fontWeight: 700, cursor: 'pointer', marginBottom: '16px' }}>영수증 보기</button>
                        )}
                        <div style={{ textAlign: 'right', fontSize: '1.75rem', fontWeight: 950, color: '#111' }}>₩{selectedHistoryItem.amount.toLocaleString()}</div>
                      </div>
                    </div>

                    <div className="detail-scroll-area no-scrollbar" onScroll={e => setShowHistoryDetailShadow(e.target.scrollTop > 5)} style={{ flex: 1, overflowY: 'auto', padding: '0 4px 120px' }}>
                      <div className="history-chat-row">
                        <div className="bubble-wrap user" style={{ width: '100%' }}>
                          <div className="chat-bubble user" style={{ padding: '0.85rem 1.15rem' }}>{selectedHistoryItem.violationLog || "영수증 정산 요청드립니다."}</div>
                          <div className="chat-meta right">{selectedUser.name} · {(() => {
                            const [dPart, tPart] = selectedHistoryItem.date.split(' ');
                            const d = new Date(dPart);
                            const dateStr = `${d.getMonth() + 1}월 ${d.getDate()}일`;
                            const timeStr = tPart ? (() => {
                              const [h, m] = tPart.split(':').map(Number);
                              const period = h < 12 ? '오전' : '오후';
                              const hour = h % 12 || 12;
                              return `${period} ${hour}:${m.toString().padStart(2, '0')}`;
                            })() : "";
                            return `${dateStr} ${timeStr}`;
                          })()}
                          </div>
                        </div>

                        {(() => {
                          let logs = [];
                          try { if (selectedHistoryItem.actionLogs?.startsWith('[')) logs = JSON.parse(selectedHistoryItem.actionLogs); } catch(e) {}
                          return logs.map((log, idx) => {
                            const isUser = log.sender === 'user';
                            const senderLabel = isUser ? selectedUser.name : (log.sender === 'ai' ? "AI 잘먹이" : "관리자");
                            const d = new Date(log.time);
                            const time = `${d.getMonth() + 1}월 ${d.getDate()}일 ${d.getHours() < 12 ? '오전' : '오후'} ${d.getHours() % 12 || 12}:${d.getMinutes().toString().padStart(2, '0')}`;
                            return (
                             <div key={idx} className={`bubble-wrap ${isUser ? 'user' : 'admin'} ${log.isDeleted ? 'is-deleted' : ''}`} style={{ alignSelf: isUser ? 'flex-end' : 'flex-start', width: '100%' }}>
                               <div style={{ display: 'flex', alignItems: 'center', flexDirection: isUser ? 'row-reverse' : 'row' }}>
                                 <div className={`chat-bubble ${isUser ? 'user' : 'admin'} ${log.type === 'approve' ? 'bg-green' : (log.type === 'reject' ? 'bg-red' : '')} ${log.isDeleted ? 'deleted-style' : ''}`} style={{ width: 'fit-content', padding: '0.85rem 1.15rem' }}>{log.text}</div>
                                 {!log.isDeleted && !isUser && log.type !== 'cancel' && (
                                   <button className="btn-msg-del" onClick={async (e) => {
                                      e.stopPropagation();
                                      const currentLogs = JSON.parse(selectedHistoryItem.reject_reason || '[]');
                                      const newLogs = currentLogs.map((item, i) => i === idx ? { ...item, isDeleted: true } : item);
                                      const undoLog = { text: "[결정 취소] 이전의 처리가 취소되었습니다.", type: "cancel", sender: "ai", isDeleted: false, time: new Date().toISOString() };
                                      const finalLogs = [...newLogs, undoLog];
                                      const newStr = JSON.stringify(finalLogs);
                                      await updateSettlementStatus(selectedHistoryItem.id, '보류', newStr);
                                      setSelectedHistoryItem(prev => ({ ...prev, status: '보류', reject_reason: newStr }));
                                   }} title="삭제" style={{ padding: '0 4px', display: 'flex', alignItems: 'center' }}><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke={log.type === 'approve' ? "#16a34a" : "#e04a4a"} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 6h18" /><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6" /><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2" /><line x1="10" y1="11" x2="10" y2="17" /><line x1="14" y1="11" x2="14" y2="17" /></svg></button>
                                 )}
                               </div>
                               <div className={`chat-meta ${isUser ? 'right' : 'left'}`} style={{ width: '100%', textAlign: isUser ? 'right' : 'left' }}>
                                 {(() => {
                                   let label = isUser ? selectedUser.name : "관리자";
                                   if (log.sender === 'ai' || log.text === "승인 완료!") label = "AI 잘먹이";
                                   
                                   const rawTime = log.time || selectedHistoryItem.time || selectedHistoryItem.date.split(' ')[1];
                                   const timeStr = (() => {
                                      if (!rawTime) return "방금 전";
                                      const d = new Date(rawTime.includes('T') ? rawTime : (selectedHistoryItem.date.split(' ')[0] + ' ' + rawTime));
                                      if (isNaN(d.getTime())) return "방금 전";
                                      const dateStr = `${d.getMonth() + 1}월 ${d.getDate()}일`;
                                      const period = d.getHours() < 12 ? "오전" : "오후";
                                      const hour = d.getHours() % 12 || 12;
                                      const min = d.getMinutes().toString().padStart(2, '0');
                                      return `${dateStr} ${period} ${hour}:${min}`;
                                   })();
                                   return `${label} · ${log.isDeleted ? "삭제됨 · " : ""}${timeStr}`;
                                 })()}
                               </div>
                             </div>
                            );
                          });
                        })()}

                        {historyChats[selectedHistoryItem.id]?.map((chat, ci) => (
                           <div key={ci} className={`bubble-wrap ${chat.sender === 'user' ? 'user' : 'admin'}`}>
                             <div className={`chat-bubble ${chat.sender}`} style={{ width: 'fit-content', padding: '0.85rem 1.15rem' }}>{chat.text}</div>
                             <div className={`chat-meta ${chat.sender === 'user' ? 'right' : 'left'}`}>{chat.time}</div>
                           </div>
                        ))}
                        <div ref={chatEndRef} />
                      </div>
                    </div>

                    {/* History Footer */}
                    <div className="panel-footer-fixed" style={{ position: 'absolute', bottom: 0, left: 0, right: 0 }}>
                      {(() => {
                        let parsedActionLogs = [];
                        try {
                          if (selectedHistoryItem.actionLogs && selectedHistoryItem.actionLogs.startsWith('[')) {
                            parsedActionLogs = JSON.parse(selectedHistoryItem.actionLogs);
                          }
                        } catch (e) {}
                        
                        const activeLogs = parsedActionLogs.filter(log => !log.isDeleted);
                        const hasUserRepliedLast = activeLogs.length > 0 && activeLogs[activeLogs.length - 1].sender === 'user';
                        
                        const isAiApproved = selectedHistoryItem.status === '승인완료' && !parsedActionLogs.some(log => !log.isDeleted && log.sender === 'admin');
                        const isHistoryProcessed = (selectedHistoryItem.status === '승인완료' || selectedHistoryItem.status === '반려') && !isAiApproved && !hasUserRepliedLast;
                        
                        return (
                          <>
                            <div className={`message-pill-container ${isHistoryProcessed ? 'disabled' : ''}`}>
                              <input 
                                type="text" 
                                className="message-pill-input" 
                                placeholder={isHistoryProcessed ? "정산 처리가 이미 완료되었습니다." : "반려 또는 승인 사유를 입력하세요."} 
                                disabled={isHistoryProcessed} 
                                value={historyInput} 
                                onChange={e => setHistoryInput(e.target.value)} 
                              />
                            </div>
                            <div className="cta-group" style={{ alignItems: 'center' }}>
                              <button className="btn-nav" disabled={true}>‹</button>
                              <button 
                                className={`btn-cta reject ${isHistoryProcessed ? 'disabled' : ''}`} 
                                disabled={isHistoryProcessed}
                                onClick={() => handleHistoryReject(selectedHistoryItem)}
                              >
                                반려
                              </button>
                              <button 
                                className={`btn-cta approve ${isHistoryProcessed ? 'disabled' : ''}`} 
                                disabled={isHistoryProcessed}
                                onClick={() => handleHistoryApprove(selectedHistoryItem)}
                              >
                                승인
                              </button>
                              <button className="btn-nav" disabled={true}>›</button>
                            </div>
                          </>
                        );
                      })()}
                    </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
      {/* Print only section for window.print() */}
      <div className="print-section">
        <h1 className="print-title">{selectedMonth} 승인 영수증 내역서</h1>
        <div className="print-summary" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', marginBottom: '20px', fontSize: '14px', fontWeight: 'bold' }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
            <span>출력 일시: {new Date().toLocaleString('ko-KR')}</span>
            <span>선택된 건수: {selectedPrintIds.size}건</span>
            <span>영수증 합계 금액: <span style={{ color: '#ef4444' }}>₩{totalSelectedAmount.toLocaleString()}</span></span>
          </div>
          <div style={{ display: 'flex', alignItems: 'flex-end' }}>
            <span style={{ fontSize: '16px', fontWeight: 900, border: '1.5px solid #000', padding: '6px 12px', borderRadius: '6px', background: '#fcfcfc' }}>
              {printSearchEmployee.trim() ? (
                `[${printSearchEmployee.trim()}] ${selectedMonthNum}월 입금 금액: ₩${printFilteredUsersTotal.toLocaleString()}`
              ) : (
                `${selectedMonthNum}월 총 입금 금액: ₩${(totals?.total || 0).toLocaleString()}`
              )}
            </span>
          </div>
        </div>
        {printViewMode === "list" ? (
          <table className="print-table">
            <thead>
              <tr>
                <th style={{ width: '40px' }}>번호</th>
                <th>일자</th>
                <th>사용자</th>
                <th>부서</th>
                <th>가맹점</th>
                <th>업종</th>
                <th style={{ textAlign: 'right' }}>금액</th>
                <th style={{ textAlign: 'center', width: '90px' }}>영수증 이미지</th>
              </tr>
            </thead>
            <tbody>
              {approvedSettlementsForMonth
                .filter(s => selectedPrintIds.has(s.id))
                .map((s, idx) => (
                  <tr key={s.id}>
                    <td style={{ textAlign: 'center' }}>{idx + 1}</td>
                    <td>{s.date}</td>
                    <td>{s.user_name || "미지정"}</td>
                    <td>{findProfileForSettlement(allProfiles, s)?.department || "기타"}</td>
                    <td>{s.store_name || s.storeName || "상호명 없음"}</td>
                    <td>{s.category || "-"}</td>
                    <td className="amount">₩{parseInt(s.amount || 0).toLocaleString()}</td>
                    <td className="img-cell">
                      {s.image_url ? (
                        <img src={s.image_url} alt="영수증" className="print-receipt-img" />
                      ) : (
                        "없음"
                      )}
                    </td>
                  </tr>
                ))}
            </tbody>
          </table>
        ) : (
          /* Printed Card Grid View */
          <div className="print-card-grid">
            {approvedSettlementsForMonth
              .filter(s => selectedPrintIds.has(s.id))
              .map((s, idx) => {
                const dept = findProfileForSettlement(allProfiles, s)?.department || "기타";
                return (
                  <div key={s.id} className="print-card-item">
                    <div className="print-card-badge">No. {idx + 1}</div>
                    
                    <div className="print-card-img-wrapper">
                      {s.image_url ? (
                        <img src={s.image_url} alt="영수증" className="print-card-img" />
                      ) : (
                        <div className="print-card-no-img">영수증 이미지 없음</div>
                      )}
                    </div>
                    
                    <div className="print-card-details">
                      <div className="print-card-row">
                        <span className="print-card-label">일자</span>
                        <span className="print-card-val">{s.date}</span>
                      </div>
                      <div className="print-card-row">
                        <span className="print-card-label">사용자</span>
                        <span className="print-card-val">{s.user_name || "미지정"} ({dept})</span>
                      </div>
                      <div className="print-card-row">
                        <span className="print-card-label">사용처</span>
                        <span className="print-card-val" style={{ fontWeight: 800 }}>{s.store_name || s.storeName || "상호명 없음"}</span>
                      </div>
                      <div className="print-card-row">
                        <span className="print-card-label">업종</span>
                        <span className="print-card-val">{s.category || "-"}</span>
                      </div>
                      <div className="print-card-row print-card-amount-row" style={{ borderTop: '1px dashed #ddd', paddingTop: '6px', marginTop: '6px' }}>
                        <span className="print-card-label" style={{ fontWeight: 800 }}>금액</span>
                        <span className="print-card-val print-amount-text" style={{ fontSize: '1.1rem', fontWeight: 900 }}>
                          ₩{parseInt(s.amount || 0).toLocaleString()}
                        </span>
                      </div>
                    </div>
                  </div>
                );
              })}
          </div>
        )}
      </div>

      {/* Mobile Bottom Navigation */}
      <div className="mobile-bottom-nav">
        <button 
          className={`mobile-nav-item ${currentView === "dashboard" ? "active" : ""}`} 
          onClick={() => navigateWithConfirm("dashboard")}
        >
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
            <rect x="3" y="3" width="7" height="9"></rect>
            <rect x="14" y="3" width="7" height="5"></rect>
            <rect x="14" y="12" width="7" height="9"></rect>
            <rect x="3" y="16" width="7" height="5"></rect>
          </svg>
          <span>대시보드</span>
        </button>
        <button 
          className={`mobile-nav-item ${currentView === "categories" ? "active" : ""}`} 
          onClick={() => navigateWithConfirm("categories")}
        >
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
            <line x1="8" y1="6" x2="21" y2="6"></line>
            <line x1="8" y1="12" x2="21" y2="12"></line>
            <line x1="8" y1="18" x2="21" y2="18"></line>
            <line x1="3" y1="6" x2="3.01" y2="6"></line>
            <line x1="3" y1="12" x2="3.01" y2="12"></line>
            <line x1="3" y1="18" x2="3.01" y2="18"></line>
          </svg>
          <span>업종관리</span>
        </button>
        <button 
          className={`mobile-nav-item ${currentView === "print" ? "active" : ""}`} 
          onClick={() => navigateWithConfirm("print")}
        >
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
            <polyline points="6 9 6 2 18 2 18 9"></polyline>
            <path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"></path>
            <rect x="6" y="14" width="12" height="8"></rect>
          </svg>
          <span>영수증출력</span>
        </button>
        <button 
          className={`mobile-nav-item ${currentView === "leaves" ? "active" : ""}`} 
          onClick={() => navigateWithConfirm("leaves")}
        >
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
            <rect x="3" y="4" width="18" height="18" rx="2" ry="2"></rect>
            <line x1="16" y1="2" x2="16" y2="6"></line>
            <line x1="8" y1="2" x2="8" y2="6"></line>
            <line x1="3" y1="10" x2="21" y2="10"></line>
          </svg>
          <span>연차관리</span>
        </button>
        <button 
          className={`mobile-nav-item ${currentView === "admins" ? "active" : ""}`} 
          onClick={() => navigateWithConfirm("admins")}
        >
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
            <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"></path>
            <circle cx="9" cy="7" r="4"></circle>
            <path d="M23 21v-2a4 4 0 0 0-3-3.87"></path>
            <path d="M16 3.13a4 4 0 0 1 0 7.75"></path>
          </svg>
          <span>사용자관리</span>
        </button>
      </div>

      <FeedbackSystem userName="관리자" currentPath={pathLabel} showAdminView={true} />

      {/* Reusable Custom Modal Dialog Box */}
      {dialogConfig && (
        <div className="side-panel-overlay" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 9999 }}>
          <div className="receipt-card" style={{ maxWidth: '400px', width: '90%', padding: '24px', textAlign: 'center', margin: 0 }}>
            <div style={{ display: 'flex', justifyContent: 'center', marginBottom: '16px' }}>
              {dialogConfig.subType === 'success' ? (
                <Icon.Success size={48} />
              ) : (
                <Icon.Alert size={48} />
              )}
            </div>
            <p style={{ fontSize: '1rem', fontWeight: 800, color: '#111', marginBottom: '24px', lineHeight: 1.5, whiteSpace: 'pre-wrap' }}>
              {dialogConfig.message}
            </p>
            <div style={{ display: 'flex', gap: '12px', justifyContent: 'center' }}>
              {dialogConfig.type === 'confirm' && (
                <button 
                  className="btn-receipt-view" 
                  onClick={() => {
                    dialogConfig.onCancel?.();
                    setDialogConfig(null);
                  }}
                  style={{ flex: 1, border: '1.5px solid #ccc', color: '#666', margin: 0 }}
                >
                  취소
                </button>
              )}
              <button 
                className="btn-add-category" 
                onClick={() => {
                  dialogConfig.onConfirm?.();
                  setDialogConfig(null);
                }}
                style={{ flex: 1, padding: '10px', margin: 0 }}
              >
                확인
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}