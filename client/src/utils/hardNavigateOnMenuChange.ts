import { canCheckAppVersion, checkAppVersion, installAppVersionCheck, isAppVersionStale } from './appVersionCheck';
import { isCbiseoStaffNativeApp } from './cbiseoNativeApp';
import { canSoftNavigate } from './softNavRules';
import { scrollStaffAppToTop } from './staffAppScrollRestore';

/**
 * 메뉴·다른 화면으로 갈 때
 * - 자주 쓰는 업무 메뉴끼리는 화면만 바꾼다(앱 전체를 다시 열면 메뉴마다 몇 초씩 걸린다).
 * - 새 버전이 올라왔거나 그 밖의 화면이면, 최신 index.html 을 받도록 전체를 새로 연다.
 */

function isModifiedClick(event: MouseEvent): boolean {
  return event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0;
}

export function shouldHardNavigateOnMenuClick(
  anchor: HTMLAnchorElement,
  event: MouseEvent,
  current: Pick<Location, 'origin' | 'pathname'> = window.location,
): boolean {
  if (event.defaultPrevented) return false;
  if (isModifiedClick(event)) return false;
  if (anchor.target && anchor.target !== '_self') return false;
  if (anchor.hasAttribute('download')) return false;
  if (anchor.dataset.softNav === 'true') return false;
  const raw = anchor.getAttribute('href');
  if (!raw || raw.startsWith('#') || raw.startsWith('mailto:') || raw.startsWith('tel:')) return false;
  let url: URL;
  try {
    url = new URL(anchor.href);
  } catch {
    return false;
  }
  if (url.origin !== current.origin) return false;
  if (url.pathname.startsWith('/assets/')) return false;
  return url.pathname !== current.pathname;
}

function onDocumentClick(event: MouseEvent) {
  // 업무 앱은 메뉴를 통째로 다시 열면 WebView 기록이 현재 화면으로 바뀌어 뒤로가기가 앱을 끈다.
  // 넓은 화면(태블릿)은 하단 탭이 없고 상단 메뉴만 있어, 스케줄로 들어가는 첫 이동에서 바로 드러난다.
  if (isCbiseoStaffNativeApp()) return;
  if (new URLSearchParams(window.location.search).get('staffView') === '1') return;
  const target = event.target;
  if (!(target instanceof Element)) return;
  const anchor = target.closest('a[href]');
  if (!(anchor instanceof HTMLAnchorElement)) return;
  if (!shouldHardNavigateOnMenuClick(anchor, event)) return;
  const from = window.location.pathname;
  if (canCheckAppVersion() && !isAppVersionStale() && canSoftNavigate(from, anchor.pathname)) {
    void checkAppVersion();
    // 화면만 바뀌면 앞 화면에서 내려 둔 위치가 남는다 — 새 화면은 맨 위부터
    window.setTimeout(() => {
      if (window.location.pathname !== from) scrollStaffAppToTop();
    }, 0);
    return;
  }
  event.preventDefault();
  window.location.assign(`${anchor.pathname}${anchor.search}${anchor.hash}`);
}

export function installHardNavigateOnMenuChange(): void {
  document.addEventListener('click', onDocumentClick, true);
  installAppVersionCheck();
}
