import { loadScheduleScreen } from '../routes/scheduleScreenLoader';
import { getToken } from '../stores/auth';
import { rememberedScheduleMonth, scheduleMonthRange } from './scheduleMonthRange';
import { preloadScheduleMonth, readScheduleMonthCache } from './scheduleMonthCache';

/**
 * 스케줄을 빨리 열기 위한 준비
 * - 스케줄 주소로 바로 열면: 화면 파일과 그 달 자료를 동시에 받는다(파일을 다 받은 뒤 자료를 부르지 않게).
 * - 다른 업무 화면에 있으면: 한가할 때 이번 달을 한 번 미리 읽어 둔다.
 * - 스케줄 메뉴를 누르는 순간: 손을 떼기 전에 읽기 시작한다.
 */
const SCHEDULE_PATH = '/admin/schedule';
const IDLE_FROM = ['/admin/dashboard', '/admin/inquiries', '/admin/messages', '/admin/db-marketplace', '/admin/advertising'];
const IDLE_DELAY_MS = 4_000;

const loadScreen = () => loadScheduleScreen().catch(() => undefined);

function readSession(key: string): string | null {
  try {
    return sessionStorage.getItem(key);
  } catch {
    return null;
  }
}

function preloadThisMonth(reuse: boolean): void {
  const token = getToken();
  if (!token) return;
  const now = new Date();
  const { start, end } = scheduleMonthRange(now.getFullYear(), now.getMonth() + 1);
  preloadScheduleMonth(token, start, end, reuse);
}

export function installSchedulePreload(): void {
  const { pathname, search } = window.location;
  const token = getToken();
  if (token && pathname === SCHEDULE_PATH) {
    void loadScreen();
    const qs = new URLSearchParams(search);
    if (!qs.has('date') && !qs.has('openInquiry')) {
      const { year, month } = rememberedScheduleMonth(readSession, new Date());
      const { start, end } = scheduleMonthRange(year, month);
      preloadScheduleMonth(token, start, end, true);
    }
  }

  document.addEventListener(
    'pointerdown',
    (e) => {
      if (e.button !== 0 || !(e.target instanceof Element)) return;
      const a = e.target.closest('a[href]');
      if (!(a instanceof HTMLAnchorElement) || a.origin !== window.location.origin) return;
      if (a.pathname !== SCHEDULE_PATH || a.search || window.location.pathname === SCHEDULE_PATH) return;
      void loadScreen();
      preloadThisMonth(true);
    },
    { capture: true, passive: true },
  );

  const saveData = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData;
  if (saveData || !IDLE_FROM.some((p) => pathname === p || pathname.startsWith(`${p}/`))) return;
  const run = () => {
    const t = getToken();
    if (!t || window.location.pathname === SCHEDULE_PATH) return;
    // 안 보이는 탭이면 부르지 않고, 다시 보일 때 한 번 한다
    if (document.visibilityState !== 'visible') {
      document.addEventListener('visibilitychange', run, { once: true });
      return;
    }
    // 좁은 화면(휴대폰)은 다른 미리 받기를 하지 않으므로 스케줄 화면 파일도 여기서 받아 둔다
    void loadScreen();
    const now = new Date();
    const { start, end } = scheduleMonthRange(now.getFullYear(), now.getMonth() + 1);
    if (!readScheduleMonthCache(t, start, end)) preloadThisMonth(false);
  };
  window.setTimeout(() => {
    if ('requestIdleCallback' in window) window.requestIdleCallback(run, { timeout: 4_000 });
    else setTimeout(run, 1_000);
  }, IDLE_DELAY_MS);
}
