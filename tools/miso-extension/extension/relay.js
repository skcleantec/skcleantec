// 청소비서 CRM 화면 ↔ 확장 프로그램 사이 다리. CRM 화면이 보낸 요청만 받는다.
(() => {
  const VERSION = chrome.runtime.getManifest().version;
  const origin = location.origin;
  const mark = () => {
    try {
      document.documentElement.dataset.cbMisoExt = VERSION;
    } catch {
      /* ignore */
    }
  };
  mark();
  document.addEventListener('DOMContentLoaded', mark);

  window.addEventListener('message', (e) => {
    if (e.source !== window || e.origin !== origin) return;
    const d = e.data;
    if (!d || d.__cbMiso !== 'req' || typeof d.id !== 'string' || typeof d.cmd !== 'string') return;
    try {
      chrome.runtime.sendMessage({ kind: 'req', cmd: d.cmd, args: d.args ?? null }, (res) => {
        const err = chrome.runtime.lastError;
        window.postMessage(
          { __cbMiso: 'res', id: d.id, ...(res || { ok: false, code: 'NO_RESPONSE', error: err?.message || '확장 프로그램이 대답하지 않습니다.' }) },
          origin,
        );
      });
    } catch (err) {
      window.postMessage(
        { __cbMiso: 'res', id: d.id, ok: false, code: 'EXT_RELOADED', error: '확장 프로그램이 새로 설치됐습니다. CRM 창을 새로고침해 주세요.' },
        origin,
      );
    }
  });

  chrome.runtime.onMessage.addListener((msg) => {
    if (msg && msg.kind === 'event') window.postMessage({ __cbMiso: 'event', event: msg.event }, origin);
  });

  // 로그인 토큰은 이 페이지 저장소에서만 읽고, 확장 저장소에는 넣지 않는다.
  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (!msg || msg.kind !== 'pull-ext-key') return;
    const token = readCrmToken();
    if (!token) {
      sendResponse({ status: 401 });
      return;
    }
    fetch(`${origin}/api/crm/miso-customers/ext-key`, {
      headers: { Authorization: `Bearer ${token}` },
      cache: 'no-store',
      credentials: 'include',
    })
      .then(async (res) => {
        if (res.status !== 200) {
          sendResponse({ status: res.status });
          return;
        }
        const data = await res.json().catch(() => null);
        const key = data && typeof data.key === 'string' ? data.key.trim() : '';
        sendResponse({ status: 200, key });
      })
      .catch(() => sendResponse({ status: 0 }));
    return true;
  });

  function readCrmToken() {
    try {
      return localStorage.getItem('sk_admin_token') || sessionStorage.getItem('sk_admin_token') || '';
    } catch {
      return '';
    }
  }

  window.postMessage({ __cbMiso: 'hello', version: VERSION }, origin);
})();
