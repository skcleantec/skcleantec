/**
 * 서버가 업데이트(재시작)로 잠깐 응답하지 못할 때 「새로운 업데이트가 진행 중입니다」 안내를 띄운다.
 *
 * - 화면이 이미 열려 있을 때: 우리 서버(/api/…) 요청이 502·503·504 이거나 연결이 끊기면
 *   /api/health 로 한 번 더 확인하고, 서버가 정말 멈춘 경우에만 안내를 띄운다(한 요청 실패로는 안 띄움).
 *   서버가 돌아오면 「업데이트가 끝났어요」로 바꾸고 잠시 뒤 스스로 닫힌다.
 * - 처음 페이지를 열 때 서버가 멈춰 있으면: public/update-sw.js 가 public/updating.html 을 보여 준다.
 *
 * fetch 결과·예외는 그대로 돌려준다(화면 동작은 바꾸지 않음). 리액트와 무관한 DOM 이라 화면이 깨져도 보인다.
 */

const ROOT_ID = 'cbiseo-server-update-notice';
let originalFetch: typeof window.fetch | null = null;
let showing = false;
let checking = false;
let pollTimer: number | undefined;

function isOurApi(input: RequestInfo | URL): boolean {
  try {
    const raw = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    const url = new URL(raw, window.location.href);
    return url.origin === window.location.origin && url.pathname.startsWith('/api/') && !url.pathname.startsWith('/api/health');
  } catch {
    return false;
  }
}

async function serverIsUp(): Promise<boolean> {
  const f = originalFetch ?? window.fetch.bind(window);
  try {
    const res = await f('/api/health', { cache: 'no-store' });
    return res.ok;
  } catch {
    return false;
  }
}

function render(state: 'updating' | 'done') {
  let root = document.getElementById(ROOT_ID);
  if (!root) {
    root = document.createElement('div');
    root.id = ROOT_ID;
    root.setAttribute('role', 'status');
    root.setAttribute('aria-live', 'polite');
    root.style.cssText = [
      'position:fixed', 'left:0', 'right:0', 'top:0', 'z-index:2147483000',
      'display:flex', 'justify-content:center', 'pointer-events:none',
      'padding:calc(env(safe-area-inset-top, 0px) + 10px) max(12px, env(safe-area-inset-right, 0px)) 0 max(12px, env(safe-area-inset-left, 0px))',
    ].join(';');
    document.body.appendChild(root);
  }
  const done = state === 'done';
  root.innerHTML = '';
  const card = document.createElement('div');
  card.style.cssText = [
    'pointer-events:auto', 'max-width:420px', 'width:100%', 'box-sizing:border-box',
    `background:${done ? '#047857' : '#121828'}`, 'color:#fff', 'border-radius:14px',
    'padding:12px 14px', 'display:flex', 'align-items:center', 'gap:10px',
    'box-shadow:0 8px 24px rgba(15,23,42,0.25)', "font-family:'Pretendard','Noto Sans KR',system-ui,sans-serif",
  ].join(';');
  const text = document.createElement('div');
  text.style.cssText = 'flex:1;min-width:0;line-height:1.4';
  const title = document.createElement('div');
  title.style.cssText = 'font-size:14px;font-weight:700';
  title.textContent = done ? '업데이트가 끝났어요' : '새로운 업데이트가 진행 중입니다';
  const sub = document.createElement('div');
  sub.style.cssText = 'font-size:12px;opacity:0.8;margin-top:2px';
  sub.textContent = done ? '이제 그대로 쓰시면 돼요.' : '잠시 후 자동으로 다시 연결돼요. 안 되면 새로고침을 눌러 주세요.';
  text.append(title, sub);
  card.appendChild(text);
  if (!done) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = '새로고침';
    btn.style.cssText =
      'flex-shrink:0;border:0;border-radius:9px;background:#fff;color:#121828;font:inherit;font-size:13px;font-weight:700;padding:8px 12px;cursor:pointer';
    btn.addEventListener('click', () => window.location.reload());
    card.appendChild(btn);
  }
  root.appendChild(card);
}

function hide() {
  document.getElementById(ROOT_ID)?.remove();
}

function startPolling() {
  window.clearTimeout(pollTimer);
  const tick = async () => {
    if (await serverIsUp()) {
      showing = false;
      render('done');
      window.setTimeout(() => {
        if (!showing) hide();
      }, 2500);
      return;
    }
    pollTimer = window.setTimeout(tick, 3000);
  };
  pollTimer = window.setTimeout(tick, 3000);
}

async function suspect() {
  if (showing || checking) return;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return; // 휴대폰 인터넷 끊김은 업데이트 아님
  checking = true;
  try {
    if (await serverIsUp()) return;
    showing = true;
    render('updating');
    startPolling();
  } finally {
    checking = false;
  }
}

export function installServerUpdateNotice() {
  if (typeof window === 'undefined' || originalFetch) return;
  originalFetch = window.fetch.bind(window);
  const base = originalFetch;
  window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const ours = isOurApi(input);
    try {
      const res = await base(input, init);
      if (ours && (res.status === 502 || res.status === 503 || res.status === 504)) void suspect();
      return res;
    } catch (err) {
      const aborted = err instanceof DOMException && err.name === 'AbortError';
      if (ours && !aborted) void suspect();
      throw err;
    }
  };

  // 처음 열 때 서버가 멈춰 있으면 안내 쪽을 보여 주는 서비스 워커 (배포 화면에서만)
  if (import.meta.env.PROD && 'serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('/update-sw.js', { scope: '/' }).catch(() => {});
    });
  }
}
