/**
 * 새 버전이 올라왔는지 확인 — 지금 열린 화면의 시작 파일 이름과, 서버가 지금 주는 첫 문서의 시작 파일 이름을 견준다.
 * (배포하면 시작 파일 이름이 바뀐다) 메뉴를 옮길 때 새 버전이 있을 때만 전체를 새로 열기 위한 것.
 */
const ENTRY_RE = /\/assets\/index-[\w-]+\.js/;
const MIN_GAP_MS = 30_000;
const IDLE_CHECK_MS = 5 * 60_000;

let stale = false;
let lastCheckedAt = Date.now();
let checking = false;

export function entryFileOf(html: string): string | null {
  return ENTRY_RE.exec(html)?.[0] ?? null;
}

function loadedEntryFile(): string | null {
  const el = document.querySelector<HTMLScriptElement>('script[type="module"][src*="/assets/index-"]');
  return el ? entryFileOf(el.getAttribute('src') ?? '') : null;
}

/** 새 버전이 확인됐으면 true — 다음 메뉴 이동은 전체를 새로 연다 */
export function isAppVersionStale(): boolean {
  return stale;
}

/** 시작 파일을 못 찾는 환경(개발 서버)에서는 견줄 수 없다 */
export function canCheckAppVersion(): boolean {
  return loadedEntryFile() != null;
}

export async function checkAppVersion(minGapMs = MIN_GAP_MS): Promise<void> {
  if (stale || checking || Date.now() - lastCheckedAt < minGapMs) return;
  const mine = loadedEntryFile();
  if (!mine) return;
  checking = true;
  lastCheckedAt = Date.now();
  try {
    const res = await fetch('/login', { cache: 'no-store', credentials: 'omit' });
    if (!res.ok) return;
    const latest = entryFileOf(await res.text());
    if (latest && latest !== mine) stale = true;
  } catch {
    /* 서버가 바뀌는 중이거나 인터넷 끊김 — 다음에 다시 본다 */
  } finally {
    checking = false;
  }
}

export function installAppVersionCheck(): void {
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') void checkAppVersion();
  });
  window.setInterval(() => {
    if (document.visibilityState === 'visible') void checkAppVersion();
  }, IDLE_CHECK_MS);
}
