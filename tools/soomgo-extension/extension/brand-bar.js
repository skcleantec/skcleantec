// 숨고 창 맨 위 줄 — 지금 어느 브랜드 숨고인지 색으로 크게 보여 준다(타나클린·SK클린텍 헷갈리지 않게).
// 새 버전은 저절로 바뀐다(숨고 창만 새로 읽힘). 오른쪽 「새로고침」을 누르면 확장·숨고 창·CRM 이 함께 새로 읽힌다.
// 숨고 연동 확장이 띄운 숨고 창에서만 보인다. 숨고에 아무것도 보내지 않는다.
(() => {
  if (window.__cbSoomgoBrandBar) return;
  window.__cbSoomgoBrandBar = true;
  const H = 30;
  const PALETTE = ['#2563eb', '#16a34a', '#9333ea', '#ea580c', '#db2777', '#0d9488'];
  function colorFor(brand) {
    const n = String(brand?.name || '');
    if (/타나/.test(n)) return '#16a34a';
    if (/sk/i.test(n)) return '#2563eb';
    let h = 0;
    for (const ch of String(brand?.key || n)) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
    return PALETTE[h % PALETTE.length];
  }

  const style = document.createElement('style');
  style.textContent = `
#cb-sg-bar{position:fixed;top:0;left:0;right:0;height:${H}px;z-index:2147483646;display:flex;align-items:center;gap:8px;padding:0 8px;color:#fff;font:600 13px/1 system-ui,'Apple SD Gothic Neo','Malgun Gothic',sans-serif;box-shadow:0 1px 3px rgba(0,0,0,.25)}
#cb-sg-bar .b{font-size:14px;font-weight:800;letter-spacing:-.2px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#cb-sg-bar .v{margin-left:auto;font-weight:500;font-size:11px;opacity:.85;white-space:nowrap}
#cb-sg-bar button{flex:none;border:1px solid rgba(255,255,255,.7);background:rgba(255,255,255,.15);color:#fff;border-radius:6px;padding:4px 8px;font:600 11px/1 system-ui,sans-serif;cursor:pointer}
#cb-sg-bar.up button{background:#fde047;color:#422006;border-color:#fde047}
html.cb-sg-on body{margin-top:${H}px!important}
html.cb-sg-on header, html.cb-sg-on [class*="Header"][style*="fixed"]{top:${H}px!important}`;
  (document.head || document.documentElement).appendChild(style);

  const bar = document.createElement('div');
  bar.id = 'cb-sg-bar';
  bar.innerHTML = '<span class="b"></span><span class="v"></span><button type="button">새로고침</button>';
  const nameEl = bar.querySelector('.b');
  const verEl = bar.querySelector('.v');
  const btn = bar.querySelector('button');
  let mine = false;
  let brand = null;
  let update = null;

  function render() {
    if (!mine) {
      bar.remove();
      document.documentElement.classList.remove('cb-sg-on');
      return;
    }
    if (!bar.isConnected) document.documentElement.appendChild(bar);
    document.documentElement.classList.add('cb-sg-on');
    bar.style.background = brand ? colorFor(brand) : '#475569';
    nameEl.textContent = brand?.name ? `${brand.name} 숨고` : '브랜드 미선택 — CRM에서 숨고 연동을 켜 주세요';
    let running = '';
    try {
      running = chrome.runtime.getManifest().version;
    } catch {
      /* 확장이 바뀜 */
    }
    const has = Boolean(update && update.latest && update.latest !== running);
    bar.classList.toggle('up', has);
    btn.textContent = has ? '업데이트' : '새로고침';
    btn.title = has ? `새 버전 ${update.latest} — 누르면 숨고 창과 CRM 이 함께 새로 읽힙니다` : '확장·숨고 창·CRM 을 함께 새로 읽습니다';
    verEl.textContent = has ? `숨고 연동 ${running} → ${update.latest}` : `숨고 연동 ${running}`;
    document.title = brand?.name ? `[${brand.name}] 숨고` : document.title;
  }

  btn.addEventListener('click', () => {
    btn.disabled = true;
    btn.textContent = '새로 읽는 중…';
    try {
      chrome.runtime.sendMessage({ kind: 'req', cmd: 'applyUpdate', args: null }, () => {
        void chrome.runtime.lastError;
      });
    } catch {
      location.reload();
    }
  });

  async function load() {
    try {
      const me = await chrome.runtime.sendMessage({ kind: 'whoami' });
      mine = Boolean(me && me.mine);
      const v = await chrome.storage.local.get(['currentBrand', 'soomgoUpdate']);
      brand = v.currentBrand || null;
      update = v.soomgoUpdate || null;
    } catch {
      mine = false;
    }
    render();
  }
  chrome.storage.onChanged.addListener((ch, area) => {
    if (area !== 'local') return;
    if (ch.currentBrand) brand = ch.currentBrand.newValue || null;
    if (ch.soomgoUpdate) update = ch.soomgoUpdate.newValue || null;
    if (ch.currentBrand || ch.soomgoUpdate) render();
  });
  // 숨고는 화면 이동 때 페이지를 새로 읽지 않으므로 가끔 제목·줄을 다시 맞춘다
  setInterval(() => {
    if (mine && !bar.isConnected) render();
    if (mine && brand?.name && !document.title.startsWith(`[${brand.name}]`)) render();
  }, 1500);
  void load();
})();
