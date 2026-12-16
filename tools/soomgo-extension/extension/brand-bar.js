// 숨고 창 맨 위 줄 — 지금 어느 브랜드 숨고인지 색으로 크게 보여 준다(타나클린·SK클린텍 헷갈리지 않게).
// 새 버전은 저절로 바뀐다(숨고 창만 새로 읽힘). 오른쪽 「새로고침」을 누르면 확장·숨고 창·CRM 이 함께 새로 읽힌다.
// 숨고 연동 확장이 띄운 숨고 창에서만 보인다. 숨고에 아무것도 보내지 않는다.
// 같은 이름 숨고 쿠키가 두 개면(예전 버전이 도메인 전체에 다시 쓴 것) 도메인 전체 쪽만 지운다 — 숨고 로그인·로그아웃이 꼬이지 않게.
// 숨고 쪽(soomgo.com 전용) 쿠키는 남으므로 로그인은 그대로 유지된다. 모든 숨고 화면에서 한 번 돈다.
(() => {
  try {
    const names = (document.cookie || '').split(';').map((c) => c.split('=')[0].trim()).filter(Boolean);
    const seen = new Set();
    const dup = new Set();
    for (const n of names) (seen.has(n) ? dup : seen).add(n);
    for (const n of dup) {
      document.cookie = n + '=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/; domain=.soomgo.com';
    }
  } catch (e) {
    /* 무시 */
  }
})();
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
#cb-sg-bar.up button.re{background:#fde047;color:#422006;border-color:#fde047}
#cb-sg-bar button.call{background:#fff;color:#0f172a;border-color:#fff}
#cb-sg-bar button.call.done{background:rgba(255,255,255,.15);color:#fff;border-color:rgba(255,255,255,.7)}
#cb-sg-bar button.done-c{background:#fff;color:#334155;border-color:#fff}
#cb-sg-bar button.done-c.on{background:#334155;color:#fff;border-color:#e2e8f0}
.cb-sg-donemark{position:absolute;right:10px;top:6px;z-index:2;pointer-events:none;background:#e2e8f0;color:#334155;border:1px solid #94a3b8;border-radius:999px;padding:1px 6px;font:700 10.5px/1.4 system-ui,'Apple SD Gothic Neo','Malgun Gothic',sans-serif;white-space:nowrap}
#cb-sg-bar .cm{font-weight:500;font-size:11px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-width:0}
.cb-sg-callmark{position:absolute;right:10px;bottom:6px;z-index:2;pointer-events:none;background:#fef3c7;color:#92400e;border:1px solid #fcd34d;border-radius:999px;padding:1px 6px;font:700 10.5px/1.4 system-ui,'Apple SD Gothic Neo','Malgun Gothic',sans-serif;white-space:nowrap}
html.cb-sg-on body{margin-top:${H}px!important}`;
  (document.head || document.documentElement).appendChild(style);

  const bar = document.createElement('div');
  bar.id = 'cb-sg-bar';
  bar.innerHTML =
    '<span class="b"></span><button type="button" class="call" hidden>📞 전화요청</button><button type="button" class="done-c" hidden>✓ 상담완료</button><span class="cm"></span><span class="v"></span><button type="button" class="re">새로고침</button>';
  const nameEl = bar.querySelector('.b');
  const verEl = bar.querySelector('.v');
  const btn = bar.querySelector('.re');
  const callBtn = bar.querySelector('.call');
  const callMsg = bar.querySelector('.cm');
  const doneBtn = bar.querySelector('.done-c');
  let doneIds = {};
  let mine = false;
  let brand = null;
  let update = null;
  // AI 상담봇이 쓰는 창이면 맨 앞에 「상담봇」을 붙인다 — 재접촉·견적접촉 창, 사람이 켠 창과 헷갈리지 않게
  let botRole = null;
  const isBot = () => Boolean(botRole && Date.now() - (Number(botRole.at) || 0) < 3 * 60 * 1000);
  const BOT_TAG = '🤖 상담봇';
  const wantTitle = () => (brand?.name ? `${isBot() ? `${BOT_TAG} · ` : ''}[${brand.name}] 숨고` : isBot() ? `${BOT_TAG} · 숨고` : '');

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
    nameEl.textContent = (isBot() ? `${BOT_TAG} · ` : '') + (brand?.name ? `${brand.name} 숨고` : isBot() ? '브랜드를 연결하는 중…' : '브랜드 미선택 — CRM에서 숨고 연동을 켜 주세요');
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
    if (wantTitle() && document.title !== wantTitle()) document.title = wantTitle();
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

  // ───── 전화요청: 숨고 창 맨 위 줄 단추 → 이 방 고객에게 「전화상담 요청」을 보내고, 채팅 목록에 「📞 전화요청」 표시를 남긴다
  let called = {};
  function roomId() {
    const m = location.pathname.match(/\/pro\/chats\/(\d+)/);
    return m ? m[1] : '';
  }
  function renderDone() {
    const id = roomId();
    doneBtn.hidden = !id;
    if (!id || doneBtn.disabled) return;
    const on = Boolean(doneIds[id]);
    doneBtn.classList.toggle('on', on);
    doneBtn.textContent = on ? '✓ 상담완료됨' : '✓ 상담완료';
    doneBtn.title = on
      ? '상담완료로 정리한 고객입니다. 다시 누르면 상담완료를 되돌립니다.'
      : '더 상담하지 않아도 되는 고객 — 청소비서 부재·보류에서 상담완료로 바꾸고 전화 목록에서 뺍니다.';
  }
  doneBtn.addEventListener('click', async () => {
    if (doneBtn.disabled) return;
    const id = roomId();
    if (!id) return;
    const undo = Boolean(doneIds[id]);
    doneBtn.disabled = true;
    doneBtn.textContent = undo ? '되돌리는 중…' : '저장 중…';
    callMsg.textContent = '';
    try {
      const r = await chrome.runtime.sendMessage({ kind: 'consultDone', undo });
      callMsg.textContent = r && r.ok ? (undo ? '상담완료를 되돌리는 중이에요' : `${r.nickname || '고객'} — CRM에 상담완료로 저장하는 중`) : (r && r.error) || '상담완료로 바꾸지 못했어요';
    } catch {
      callMsg.textContent = '확장이 응답하지 않아요 — 「새로고침」을 눌러 주세요';
    } finally {
      doneBtn.disabled = false;
      renderDone();
      setTimeout(() => {
        callMsg.textContent = '';
      }, 6000);
    }
  });
  function renderCall() {
    renderDone();
    const id = roomId();
    callBtn.hidden = !id;
    if (!id) {
      callMsg.textContent = '';
      return;
    }
    if (callBtn.disabled) return;
    const done = Boolean(called[id]);
    callBtn.classList.toggle('done', done);
    callBtn.textContent = done ? '📞 전화요청함' : '📞 전화요청';
    callBtn.title = done ? '이미 전화상담을 요청한 고객입니다. 다시 누르면 한 번 더 요청합니다.' : '이 고객에게 숨고 「전화상담 요청」을 보냅니다.';
  }
  callBtn.addEventListener('click', async () => {
    if (callBtn.disabled) return;
    callBtn.disabled = true;
    callBtn.textContent = '요청 중…';
    callMsg.textContent = '';
    try {
      const r = await chrome.runtime.sendMessage({ kind: 'phoneRequest' });
      if (r && r.ok) callMsg.textContent = '전화상담 요청을 보냈어요';
      else callMsg.textContent = (r && r.error) || '전화상담 요청을 보내지 못했어요';
    } catch {
      callMsg.textContent = '확장이 응답하지 않아요 — 「새로고침」을 눌러 주세요';
    } finally {
      callBtn.disabled = false;
      renderCall();
      setTimeout(() => {
        callMsg.textContent = '';
      }, 6000);
    }
  });
  // 숨고 전화 아이콘에서 직접 「전화상담 요청하기」를 눌러도 표시를 남긴다
  document.addEventListener(
    'click',
    (e) => {
      if (!mine || !e.isTrusted || !roomId()) return;
      const el = e.target && e.target.closest ? e.target.closest('button, a, [role="button"]') : null;
      if (!el) return;
      if (!/전화상담\s*요청하기/.test(el.textContent || '')) return;
      try {
        chrome.runtime.sendMessage({ kind: 'phoneMark' }, () => void chrome.runtime.lastError);
      } catch {
        /* 확장이 바뀜 */
      }
    },
    true,
  );
  function markDoneList() {
    const anchors = document.querySelectorAll('a[href*="/pro/chats/"]');
    for (const a of anchors) {
      const m = (a.getAttribute('href') || '').match(/\/pro\/chats\/(\d+)/);
      if (!m) continue;
      const has = a.querySelector(':scope > .cb-sg-donemark');
      if (!doneIds[m[1]]) {
        if (has) has.remove();
        continue;
      }
      if (has) continue;
      const r = a.getBoundingClientRect();
      if (r.height < 40) continue;
      if (getComputedStyle(a).position === 'static') a.style.position = 'relative';
      const tag = document.createElement('span');
      tag.className = 'cb-sg-donemark';
      tag.textContent = '✓ 상담완료';
      a.appendChild(tag);
    }
  }
  function markList() {
    if (!mine) return;
    markDoneList();
    const ids = called;
    const anchors = document.querySelectorAll('a[href*="/pro/chats/"]');
    for (const a of anchors) {
      const m = (a.getAttribute('href') || '').match(/\/pro\/chats\/(\d+)/);
      if (!m) continue;
      const has = a.querySelector(':scope > .cb-sg-callmark');
      if (!ids[m[1]]) {
        if (has) has.remove();
        continue;
      }
      if (has) continue;
      const r = a.getBoundingClientRect();
      if (r.height < 40) continue; // 목록 줄만(채팅방 안 링크 제외)
      if (getComputedStyle(a).position === 'static') a.style.position = 'relative';
      const tag = document.createElement('span');
      tag.className = 'cb-sg-callmark';
      tag.textContent = '📞 전화요청';
      a.appendChild(tag);
    }
  }

  async function load() {
    try {
      const me = await chrome.runtime.sendMessage({ kind: 'whoami' });
      mine = Boolean(me && me.mine);
      const v = await chrome.storage.local.get(['currentBrand', 'soomgoUpdate', 'soomgoPhoneRequested', 'soomgoConsultDone', 'cbBotRole']);
      botRole = v.cbBotRole || null;
      doneIds = v.soomgoConsultDone && typeof v.soomgoConsultDone === 'object' ? v.soomgoConsultDone : {};
      brand = v.currentBrand || null;
      update = v.soomgoUpdate || null;
      called = v.soomgoPhoneRequested && typeof v.soomgoPhoneRequested === 'object' ? v.soomgoPhoneRequested : {};
    } catch {
      mine = false;
    }
    render();
  }
  chrome.storage.onChanged.addListener((ch, area) => {
    if (area !== 'local') return;
    if (ch.currentBrand) brand = ch.currentBrand.newValue || null;
    if (ch.soomgoUpdate) update = ch.soomgoUpdate.newValue || null;
    if (ch.cbBotRole) botRole = ch.cbBotRole.newValue || null;
    if (ch.currentBrand || ch.soomgoUpdate || ch.cbBotRole) render();
    if (ch.soomgoConsultDone) {
      doneIds = ch.soomgoConsultDone.newValue && typeof ch.soomgoConsultDone.newValue === 'object' ? ch.soomgoConsultDone.newValue : {};
      renderDone();
      markList();
    }
    if (ch.soomgoPhoneRequested) {
      called = ch.soomgoPhoneRequested.newValue && typeof ch.soomgoPhoneRequested.newValue === 'object' ? ch.soomgoPhoneRequested.newValue : {};
      renderCall();
      markList();
    }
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
      // 이미 내린 칸 — 숨고가 다시 그리며(글 입력·이름 누르기) 원래 자리로 되돌리면 다시 내린다
      if (el.dataset.cbSgTop) {
        const orig = parseFloat(el.dataset.cbSgTop);
        const want = `${(Number.isNaN(orig) ? 0 : orig) + H}px`;
        if (st.top !== want) el.style.setProperty('top', want, 'important');
        continue;
      }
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
      el.dataset.cbSgTop = String(topPx);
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
  // 스크롤하다 줄 밑으로 들어간 고정·붙는 칸(채팅방 머리 — 고객 이름) 찾기.
  // 위 pushDown 은 몇 단계 위쪽만 보므로 깊은 곳의 머리줄을 놓친다 — 줄 바로 밑 점을 찍어 그 자리에 있는 칸을 직접 찾는다.
  function fixUnderBar() {
    if (!mine || !document.body) return;
    const w = window.innerWidth;
    const seen = new Set();
    for (const fx of [0.08, 0.3, 0.5, 0.7, 0.92]) {
      let stack = [];
      try {
        stack = document.elementsFromPoint(Math.round(w * fx), H - 3);
      } catch {
        continue;
      }
      for (const hit of stack) {
        if (hit === bar || bar.contains(hit) || hit === document.body || hit === document.documentElement) continue;
        let el = hit;
        while (el && el !== document.body && el !== document.documentElement) {
          if (seen.has(el)) break;
          seen.add(el);
          const st = getComputedStyle(el);
          if (st.position === 'fixed' || st.position === 'sticky') {
            const r = el.getBoundingClientRect();
            // 화면 전체를 덮는 창(대화창 틀)은 pushDown 이 맡는다 — 머리줄처럼 낮은 칸만
            if (r.top < H - 1 && r.bottom > 0 && r.height < window.innerHeight * 0.6) {
              const cur = parseFloat(st.top);
              const base = Number.isNaN(cur) ? 0 : cur;
              const next = base + (H - r.top);
              el.style.setProperty('top', `${next}px`, 'important');
              if (!el.dataset.cbSgTop) el.dataset.cbSgTop = String(next - H);
            }
            break;
          }
          el = el.parentElement;
        }
      }
    }
  }
  let fixRaf = 0;
  function scheduleFix() {
    if (fixRaf) return;
    fixRaf = requestAnimationFrame(() => {
      fixRaf = 0;
      fixUnderBar();
    });
  }
  // 스크롤할 때마다 바로(0.5초 기다리지 않고) 줄 밑을 확인한다 — 안쪽 스크롤 칸도 잡히게 capture 로 듣는다
  document.addEventListener('scroll', scheduleFix, true);
  window.addEventListener('scroll', scheduleFix, { passive: true });

  let pushT = null;
  function schedulePush() {
    if (pushT) return;
    pushT = setTimeout(() => {
      pushT = null;
      pushDown();
      fixUnderBar();
    }, 500);
  }
  new MutationObserver(schedulePush).observe(document.documentElement, { childList: true, subtree: true });
  window.addEventListener('resize', () => {
    document.querySelectorAll('[data-cb-sg-top],[data-cb-sg-h]').forEach((el) => {
      if (el.dataset.cbSgTop) el.style.removeProperty('top');
      delete el.dataset.cbSgTop;
      delete el.dataset.cbSgH;
    });
    schedulePush();
  });
  // 숨고는 글을 치거나 고객 이름을 누르면 머리줄 모양(style)만 바꿔 다시 그린다 — 그때도 다시 맞춘다
  ['click', 'input', 'keyup', 'scroll'].forEach((ev) => document.addEventListener(ev, schedulePush, true));
  new MutationObserver((list) => {
    for (const m of list) {
      const t = m.target;
      if (t && t.dataset && t.dataset.cbSgTop) {
        const orig = parseFloat(t.dataset.cbSgTop);
        if (getComputedStyle(t).top !== `${(Number.isNaN(orig) ? 0 : orig) + H}px`) {
          schedulePush();
          return;
        }
      }
    }
  }).observe(document.documentElement, { attributes: true, attributeFilter: ['style', 'class'], subtree: true });

  // 숨고는 화면 이동 때 페이지를 새로 읽지 않으므로 가끔 제목·줄을 다시 맞춘다
  setInterval(() => {
    if (mine && !bar.isConnected) render();
    if (mine && wantTitle() && document.title !== wantTitle()) render();
    if (mine && nameEl.textContent.startsWith(BOT_TAG) !== isBot()) render();
    if (mine) {
      pushDown();
      fixUnderBar();
      renderCall();
      markList();
    }
  }, 1500);
  void load();
})();

// 숨고 목록에 새 말이 잡히면(감시 도구가 화면에 띄운 신호) 확장에 바로 넘긴다 — 청소비서 AI 상담봇이 곧바로 알게
(() => {
  window.addEventListener('message', (e) => {
    if (e.source !== window || e.origin !== location.origin) return;
    if (!e.data || e.data.__cbSoomgoPage !== 'chat') return;
    try {
      if (chrome.runtime && chrome.runtime.id) chrome.runtime.sendMessage({ kind: 'pageChat' }).catch(() => {});
    } catch {
      /* 확장이 새로 설치되는 중이면 넘어간다 */
    }
  });
})();
