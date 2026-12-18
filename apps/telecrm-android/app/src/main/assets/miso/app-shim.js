// 텔레CRM 앱 「미소」 화면 — 크롬 확장 스크립트(compact.js·miso-agent.js)를 앱 안 화면에서 돌리기 위한 대역.
// 확장이 쓰는 chrome.runtime / chrome.storage 중 필요한 것만 흉내 낸다. 미소에 아무것도 보내지 않는다.
(() => {
  if (window.__cbAppShim) return;
  window.__cbAppShim = true;
  // 앱 화면의 실제 높이를 CSS 에 알려 준다 — 100vh 가 폰에서 실제 보이는 높이와 달라 채팅 아래 흰 빈칸이 생기던 것 막기
  const setVh = () => {
    try {
      const h = (window.visualViewport && window.visualViewport.height) || window.innerHeight;
      // body 에 zoom(app-extra.css) 이 걸려 있으면 그 안의 px 은 zoom 배로 보이므로 나눠서 넣는다
      const z = (document.body && parseFloat(getComputedStyle(document.body).zoom)) || 1;
      if (h > 0) document.documentElement.style.setProperty('--cb-vh', h / (z > 0 ? z : 1) + 'px');
    } catch (e) {
      /* 못 재면 100vh 그대로 */
    }
  };
  setVh();
  window.addEventListener('resize', setVh);
  if (window.visualViewport) window.visualViewport.addEventListener('resize', setVh);
  document.addEventListener('DOMContentLoaded', setVh);
  window.addEventListener('load', setVh);
  window.__cbSetVh = setVh; // 앱이 CSS 를 입힌 뒤 다시 재게 한다
  const listeners = [];
  const storageListeners = [];
  let store = {};
  try {
    store = JSON.parse(localStorage.getItem('cb.app.store') || '{}') || {};
  } catch (e) {
    store = {};
  }
  const save = () => {
    try {
      localStorage.setItem('cb.app.store', JSON.stringify(store));
    } catch (e) {
      /* 저장 못 해도 이번 화면에서는 동작 */
    }
  };
  const appVersion = () => {
    try {
      return (window.CbApp && window.CbApp.version()) || 'app';
    } catch (e) {
      return 'app';
    }
  };
  const runtime = {
    id: 'cb-telecrm-app',
    lastError: undefined,
    getManifest: () => ({ version: appVersion() }),
    getURL: (p) => p,
    sendMessage: (msg, cb) => {
      let res = { ok: true };
      try {
        if (msg && msg.kind === 'req' && msg.cmd === 'selfUpdate') {
          res = { ok: true, reloading: true };
          setTimeout(() => location.reload(), 50);
        } else if (msg && msg.kind === 'marks-post' && window.CbApp && msg.item) {
          // 방에서 읽은 딱지(다른업체고용·계약확정·끝난 주문) → 앱이 청소비서 서버를 거쳐 오토봇에 올린다
          window.CbApp.onMarkPost(JSON.stringify(msg.item));
        } else if (msg && msg.kind === 'miso-event' && window.CbApp) {
          window.CbApp.onEvent(JSON.stringify(msg.event || null));
        }
      } catch (e) {
        /* ignore */
      }
      if (typeof cb === 'function') setTimeout(() => cb(res), 0);
    },
    onMessage: { addListener: (fn) => listeners.push(fn) },
  };
  const keysOf = (keys) =>
    keys == null ? Object.keys(store) : Array.isArray(keys) ? keys : typeof keys === 'string' ? [keys] : Object.keys(keys);
  const local = {
    get: (keys, cb) => {
      const out = {};
      for (const k of keysOf(keys)) if (k in store) out[k] = store[k];
      if (typeof cb === 'function') setTimeout(() => cb(out), 0);
      return Promise.resolve(out);
    },
    set: (obj, cb) => {
      const changes = {};
      for (const [k, v] of Object.entries(obj || {})) {
        changes[k] = { oldValue: store[k], newValue: v };
        store[k] = v;
      }
      save();
      for (const f of storageListeners) {
        try {
          f(changes, 'local');
        } catch (e) {
          /* ignore */
        }
      }
      if (typeof cb === 'function') setTimeout(cb, 0);
      return Promise.resolve();
    },
  };
  const base = window.chrome && typeof window.chrome === 'object' ? window.chrome : {};
  window.chrome = Object.assign(base, {
    runtime,
    storage: { local, onChanged: { addListener: (fn) => storageListeners.push(fn) } },
  });
  // 앱 → 화면 요청 (예: 고객 방 열기). 결과는 CbApp.onResult(reqId, json) 로 돌려준다.
  window.__cbAppCmd = (reqId, cmd, args) => {
    const msg = { kind: 'cmd', cmd, args };
    let done = false;
    const reply = (res) => {
      if (done) return;
      done = true;
      try {
        window.CbApp.onResult(String(reqId), JSON.stringify(res || null));
      } catch (e) {
        /* ignore */
      }
    };
    if (!listeners.length) reply({ ok: false, code: 'NOT_READY' });
    for (const fn of listeners) {
      try {
        fn(msg, {}, reply);
      } catch (e) {
        reply({ ok: false, code: 'AGENT_ERROR' });
      }
    }
    setTimeout(() => reply({ ok: false, code: 'TIMEOUT' }), 30000);
    return true;
  };
})();
