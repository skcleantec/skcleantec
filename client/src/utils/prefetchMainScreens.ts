import { loadScheduleScreen } from '../routes/scheduleScreenLoader';

/**
 * 관리자 화면을 PC에서 열었을 때, 한가해지면 자주 쓰는 화면 파일을 미리 받아 둔다.
 * (배포 뒤 처음 누르는 메뉴도 바로 열리게) 휴대폰·데이터 절약 모드에서는 하지 않는다.
 */
const START_DELAY_MS = 5_000;
const SCREENS: readonly { path: string; load: () => Promise<unknown> }[] = [
  { path: '/admin/schedule', load: loadScheduleScreen },
  { path: '/admin/inquiries', load: () => import('../pages/admin/AdminInquiriesPage') },
  { path: '/admin/dashboard', load: () => import('../pages/admin/AdminDashboardPage') },
  { path: '/admin/schedule', load: () => import('../components/admin/ScheduleInquiryDetailModal') },
];

export function installMainScreenPrefetch(): void {
  const here = window.location.pathname;
  if (!SCREENS.some((s) => here === s.path || here.startsWith(`${s.path}/`))) return;
  const saveData = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData;
  if (saveData || !window.matchMedia('(min-width: 1024px) and (pointer: fine)').matches) return;
  const idle = (fn: () => void) => ('requestIdleCallback' in window ? window.requestIdleCallback(fn, { timeout: 10_000 }) : setTimeout(fn, 1_000));
  let i = 0;
  const next = () => {
    const s = SCREENS[i++];
    if (!s) return;
    // 못 받아도 괜찮다 — 그 메뉴를 누를 때 다시 받는다
    s.load().catch(() => undefined).finally(() => idle(next));
  };
  window.setTimeout(() => idle(next), START_DELAY_MS);
}
