// 청소비서 CRM 화면 ↔ 숨고 연동 확장 사이 다리. CRM 화면이 보낸 요청만 받는다. (미소 확장과 같은 방식, 표시는 __cbSoomgo)
(() => {
  const VERSION = chrome.runtime.getManifest().version;
  const origin = location.origin;
  const mark = () => {
    try {
      document.documentElement.dataset.cbSoomgoExt = VERSION;
    } catch {
      /* ignore */
    }
  };
  mark();
  document.addEventListener('DOMContentLoaded', mark);

  // 확장이 새 버전으로 바뀌면 이 다리는 끊긴다 — 끊긴 다리는 조용히 물러나고, 새 다리(새로 심김)가 대답한다
  const alive = () => {
    try {
      return Boolean(chrome.runtime && chrome.runtime.id);
    } catch {
      return false;
    }
  };
  const onReq = (e) => {
    if (e.source !== window || e.origin !== origin) return;
    const d = e.data;
    if (!d || d.__cbSoomgo !== 'req' || typeof d.id !== 'string' || typeof d.cmd !== 'string') return;
    if (!alive()) {
      window.removeEventListener('message', onReq);
      return;
    }
    try {
      chrome.runtime.sendMessage({ kind: 'req', cmd: d.cmd, args: d.args ?? null }, (res) => {
        const err = chrome.runtime.lastError;
        window.postMessage(
          {
            __cbSoomgo: 'res',
            id: d.id,
            ...(res || { ok: false, code: 'NO_RESPONSE', error: err?.message || '숨고 연동 확장이 대답하지 않습니다.' }),
          },
          origin,
        );
      });
    } catch {
      window.postMessage(
        { __cbSoomgo: 'res', id: d.id, ok: false, code: 'EXT_RELOADED', error: '숨고 연동 확장이 새로 설치됐습니다. CRM 창을 새로고침해 주세요.' },
        origin,
      );
    }
  };
  window.addEventListener('message', onReq);

  chrome.runtime.onMessage.addListener((msg) => {
    if (msg && msg.kind === 'event') window.postMessage({ __cbSoomgo: 'event', event: msg.event }, origin);
  });

  window.postMessage({ __cbSoomgo: 'hello', version: VERSION }, origin);
})();
