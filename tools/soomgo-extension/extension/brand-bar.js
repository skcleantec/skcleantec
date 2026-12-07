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
html.cb-sg-on body{margin-top:${H}px!important}`;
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
    schedulePush();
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
  // 숨고 화면이 줄 아래에서 시작하게 — 화면 맨 위에 붙은(고정) 머리줄·전체 화면 칸을 줄 높이만큼 내린다.
  // 숨고 채팅방 머리(고객 이름·뒤로)가 줄에 가려 잘리던 것을 막는다.
  function pushDown() {
    if (!mine || !document.body) return;
    const vh = window.innerHeight;
    // 모든 요소를 보면 무거우므로 위쪽 몇 단계와 머리줄 후보만 본다
    const all = document.body.querySelectorAll(
      'body>*,body>*>*,body>*>*>*,body>*>*>*>*,body>*>*>*>*>*,body>*>*>*>*>*>*,body>*>*>*>*>*>*>*,header,nav,[class*="header" i],[class*="sticky" i],[class*="search" i],[class*="tab" i]',
    );
    for (let i = 0; i < all.length; i++) {
      const el = all[i];
      if (el === bar || bar.contains(el)) continue;
      const st = getComputedStyle(el);
      if (st.position !== 'fixed' && st.position !== 'sticky') continue;
      if (el.dataset.cbSgTop) continue;
      const r = el.getBoundingClientRect();
      if (r.height < 4 || r.width < 40) continue;
      const topPx = parseFloat(st.top);
      if (st.top === 'auto' || Number.isNaN(topPx)) continue;
      if (st.position === 'fixed') {
        // 화면 위쪽에 붙은 고정 칸만(아래쪽 칸·가운데 창은 그대로)
        if (r.top > 160 || topPx > 160) continue;
        el.style.setProperty('top', `${topPx + H}px`, 'important');
        // 화면을 꽉 채우는 칸이면 아래가 넘치지 않게 높이도 줄인다
        if (r.height >= vh - 2 && st.bottom === 'auto') el.style.setProperty('height', `calc(100% - ${topPx + H}px)`, 'important');
      } else {
        // 스크롤하면 위에 붙는 칸(머리줄·검색칸·탭) — 붙는 자리를 색 줄 높이만큼 내린다.
        // 붙는 자리가 머리줄 아래(예: 72px)여도 머리줄이 같이 내려가므로 똑같이 내린다
        if (topPx > 400) continue;
        // 안쪽 스크롤 칸 안에서 붙는 것(그 칸 기준)은 건드리지 않는다 — 화면 전체 스크롤에 붙는 것만
        let sc = el.parentElement;
        let inner = false;
        while (sc && sc !== document.body && sc !== document.documentElement) {
          const o = getComputedStyle(sc).overflowY;
          if (o === 'auto' || o === 'scroll' || o === 'overlay') {
            inner = true;
            break;
          }
          sc = sc.parentElement;
        }
        if (inner) continue;
        el.style.setProperty('top', `${topPx + H}px`, 'important');
      }
      el.dataset.cbSgTop = '1';
    }
    // 화면 높이(100vh)로 짜인 칸은 줄 높이만큼 줄여 입력칸이 아래로 밀려 잘리지 않게
    // 화면 높이에 딱 맞춘 틀(채팅방)만 막대 높이만큼 줄인다. 내용이 화면보다 긴 틀(채팅 목록 — 페이지째 스크롤)은 줄이면
    // 아래 안내(숨고소개·고객센터)가 목록 위로 겹쳐 올라오므로 건드리지 않는다. 숨고는 화면을 바꿔도 같은 틀을 쓰므로 매번 다시 잰다.
    const fits = [];
    document.querySelectorAll('[data-cb-sg-h]').forEach((el) => {
      el.style.removeProperty('height');
      el.style.removeProperty('max-height');
      delete el.dataset.cbSgH;
    });
    let node = document.body;
    for (let d = 0; d < 5 && node; d++) {
      let next = null;
      for (const ch of node.children) {
        if (ch === bar) continue;
        const r = ch.getBoundingClientRect();
        if (r.height >= vh - 1 && getComputedStyle(ch).position !== 'fixed') {
          if (r.height <= vh + H + 2) fits.push(ch);
          next = ch;
          break;
        }
      }
      node = next;
    }
    for (const ch of fits) {
      ch.style.setProperty('height', `calc(100vh - ${H}px)`, 'important');
      ch.style.setProperty('max-height', `calc(100vh - ${H}px)`, 'important');
      ch.dataset.cbSgH = '1';
    }
  }
  let pushT = null;
  function schedulePush() {
    if (pushT) return;
    pushT = setTimeout(() => {
      pushT = null;
      pushDown();
    }, 500);
  }
  new MutationObserver(schedulePush).observe(document.documentElement, { childList: true, subtree: true });
  window.addEventListener('resize', () => {
    document.querySelectorAll('[data-cb-sg-top],[data-cb-sg-h]').forEach((el) => {
      delete el.dataset.cbSgTop;
      delete el.dataset.cbSgH;
    });
    schedulePush();
  });

  // 숨고는 화면 이동 때 페이지를 새로 읽지 않으므로 가끔 제목·줄을 다시 맞춘다
  setInterval(() => {
    if (mine && !bar.isConnected) render();
    if (mine && brand?.name && !document.title.startsWith(`[${brand.name}]`)) render();
  }, 1500);
  void load();
})();
