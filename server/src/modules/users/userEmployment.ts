import { kstTodayYmd } from '../inquiries/inquiryListDateRange.js';
import { kstText } from '../../lib/kstText.js';

const YMD = /^\d{4}-\d{2}-\d{2}$/;

/** Date → KST 달력 yyyy-mm-dd */
export function dateToYmdKst(d: Date): string {
  return kstText(d).slice(0, 10);
}

export { kstTodayYmd };

/**
 * 입사일 포함, 퇴사일 미포함.
 * - hireDate 없음: 과거 제한 없음
 * - resignationDate 없음: 퇴사 없음
 */
export function isUserEmployedOnYmd(
  hireDate: Date | null,
  resignationDate: Date | null,
  ymd: string
): boolean {
  if (!YMD.test(ymd)) return false;
  if (hireDate) {
    const h = dateToYmdKst(hireDate);
    if (ymd < h) return false;
  }
  if (resignationDate) {
    const r = dateToYmdKst(resignationDate);
    if (ymd >= r) return false;
  }
  return true;
}

function ymdMinusOneDay(ymd: string): string {
  const d = new Date(`${ymd}T12:00:00+09:00`);
  d.setDate(d.getDate() - 1);
  return dateToYmdKst(d);
}

/** 해당 월(KST) 중 하루라도 근무했으면 true — 통계용 */
export function employmentOverlapsMonthKst(
  hireDate: Date | null,
  resignationDate: Date | null,
  monthStartYmd: string,
  monthEndYmd: string
): boolean {
  const firstYmd = hireDate ? dateToYmdKst(hireDate) : '1970-01-01';
  let lastYmd = '9999-12-31';
  if (resignationDate) {
    const r = dateToYmdKst(resignationDate);
    lastYmd = ymdMinusOneDay(r);
  }
  return firstYmd <= monthEndYmd && lastYmd >= monthStartYmd;
}

/** yyyy-mm-dd 문자열 → Date @db.Date 저장용 (정오 KST) */
export function parseYmdToUtcDate(ymd: string): Date | null {
  if (!YMD.test(ymd)) return null;
  return new Date(`${ymd}T12:00:00+09:00`);
}

export function serializeUserDates(u: {
  hireDate: Date | null;
  resignationDate: Date | null;
}): { hireDate: string | null; resignationDate: string | null } {
  return {
    hireDate: u.hireDate ? dateToYmdKst(u.hireDate) : null,
    resignationDate: u.resignationDate ? dateToYmdKst(u.resignationDate) : null,
  };
}

/** 관리자 목록 — 재직 / 퇴사 / 전체 */
export type EmploymentStatusFilter = 'active' | 'resigned' | 'all';

/** 퇴사일(미포함) 기준 — 해당 일자에 퇴사 처리된 상태 */
export function isResignedAsOfYmd(
  hireDate: Date | null,
  resignationDate: Date | null,
  ymd: string
): boolean {
  if (!resignationDate) return false;
  return !isUserEmployedOnYmd(hireDate, resignationDate, ymd);
}

export function filterByEmploymentStatus<
  T extends { hireDate: Date | null; resignationDate: Date | null },
>(users: T[], status: EmploymentStatusFilter, ymd: string = kstTodayYmd()): T[] {
  if (status === 'all') return users;
  if (status === 'active') {
    return users.filter((u) => isUserEmployedOnYmd(u.hireDate, u.resignationDate, ymd));
  }
  return users.filter((u) => isResignedAsOfYmd(u.hireDate, u.resignationDate, ymd));
}

/** 사용자등록·계정 관리 — 퇴사 처리만 제외(미래 입사일 포함). 배정·스케줄은 `isUserEmployedOnYmd` 유지 */
export function filterByManagementEmploymentStatus<
  T extends { hireDate: Date | null; resignationDate: Date | null },
>(users: T[], status: EmploymentStatusFilter, ymd: string = kstTodayYmd()): T[] {
  if (status === 'all') return users;
  if (status === 'active') {
    return users.filter((u) => !isResignedAsOfYmd(u.hireDate, u.resignationDate, ymd));
  }
  return users.filter((u) => isResignedAsOfYmd(u.hireDate, u.resignationDate, ymd));
}
