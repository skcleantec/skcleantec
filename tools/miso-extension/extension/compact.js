// 청소비서 미소 웹 좁은 화면 (시험판) — 화면 모양만 바꾼다. 미소에 아무것도 보내지 않는다.
(() => {
  if (window.__cbMisoCompact) return;
  // 오토봇(자동화 크롬)이 이 표시를 남긴 프로필에서는 아무것도 하지 않는다
  try { if (localStorage.getItem('cbiseo.automation') === '1') return; } catch (e) { /* 못 읽으면 평소대로 */ }
  window.__cbMisoCompact = true;
  const root = document.documentElement;
  const COMPACT_MAX = 1000;

  const bar = document.createElement('div');
  bar.id = 'cb-bar';
  bar.innerHTML =
    '<button type="button" class="cb-menu" title="미소 메뉴 펼치기">☰ 메뉴</button>' +
    '<button type="button" class="cb-back cb-only-open">← 목록</button>' +
    '<span class="cb-title">미소</span>' +
    '<button type="button" class="cb-info-btn cb-only-open" title="주문 상세 정보 보기">정보</button>' +
    '<button type="button" class="cb-done-btn cb-only-open" title="더 상담하지 않아도 되는 고객 — 청소비서 부재·보류에서 상담완료로 바꾸고 전화 목록에서 뺍니다">✓ 상담완료</button>' +
    '<span class="cb-ext cb-only-list"><span class="cb-ext-name">청소비서 미소 연동</span> <b class="cb-ext-ver"></b></span>' +
    '<button type="button" class="cb-link cb-only-list" title="오토봇과 같은 고객 딱지를 쓰는지 보여 줍니다"></button>' +
    '<button type="button" class="cb-ext-reload cb-only-list" title="확장 프로그램을 새 버전으로 다시 읽습니다">새로고침</button>';
  document.body.appendChild(bar);
  try {
    bar.querySelector('.cb-ext-ver').textContent = chrome.runtime.getManifest().version;
  } catch (e) {
    /* ignore */
  }
  // 새 버전이 있으면 「업데이트」로 바뀐다
  const reloadBtn = bar.querySelector('.cb-ext-reload');
  const extBox = bar.querySelector('.cb-ext');
  function showUpdate(u) {
    let running = '';
    try {
      running = chrome.runtime.getManifest().version;
    } catch (e) {
      /* ignore */
    }
    const has = Boolean(u && u.latest && u.latest !== running);
    bar.classList.toggle('cb-has-update', has);
    reloadBtn.textContent = has ? '업데이트' : '새로고침';
    reloadBtn.title = has ? `새 버전 ${u.latest} 이(가) 있습니다. 눌러서 바꿉니다.` : '확장 프로그램을 새 버전으로 다시 읽습니다';
    extBox.querySelector('.cb-ext-ver').textContent = has ? `${running} → ${u.latest} 새 버전` : running;
  }
  try {
    chrome.storage.local.get('cbExtUpdate', (v) => showUpdate(v && v.cbExtUpdate));
    chrome.storage.onChanged.addListener((ch, area) => {
      if (area === 'local' && ch.cbExtUpdate) showUpdate(ch.cbExtUpdate.newValue);
    });
  } catch (e) {
    /* ignore */
  }
  // 오토봇 딱지 연결 상태 (bg.js 가 1분마다 갱신)
  const linkEl = bar.querySelector('.cb-link');
  function showLink(st) {
    const state = st && st.state ? st.state : 'nokey';
    linkEl.dataset.state = state;
    linkEl.textContent =
      state === 'ok' ? `오토봇 딱지 연결됨 · ${Number(st.count) || 0}건` : state === 'broken' ? '오토봇 딱지 연결 끊김' : '오토봇 딱지 연결 안 됨';
    linkEl.title =
      state === 'ok'
        ? '다른 PC·오토봇과 같은 딱지를 씁니다'
        : state === 'broken'
          ? '오토봇 서버에 닿지 않습니다. 지금은 이 PC에서 본 딱지만 보입니다. 누르면 오토봇 연결 화면을 엽니다'
          : '누르면 오토봇 연결 화면을 엽니다. 「이 PC의 미소 확장 연결하기」를 누르면 끝납니다';
  }
  linkEl.addEventListener('click', () => {
    if (linkEl.dataset.state === 'ok') return;
    window.open('https://auto.skcleantec.com/miso-alimtalk', '_blank', 'noopener');
  });
  try {
    chrome.storage.local.get('cbMarksLink', (v) => showLink(v && v.cbMarksLink));
    chrome.storage.onChanged.addListener((ch, area) => {
      if (area === 'local' && ch.cbMarksLink) showLink(ch.cbMarksLink.newValue);
    });
  } catch (e) {
    showLink(null);
  }
  // AI 상담봇이 쓰는 창이면 맨 앞에 「상담봇」을 붙인다 — 재접촉·견적접촉 창, 사람이 켠 창과 헷갈리지 않게
  (() => {
    const BOT_TAG = '🤖 상담봇';
    let botRole = null;
    // 상담봇이 쓰는 그 미소 창에서만 붙인다(오토봇 재접촉·견적접촉 창, 일반 탭에 연 미소에는 붙이지 않는다)
    let mine = false;
    const askMine = () => {
      try {
        chrome.runtime.sendMessage({ kind: 'whoami' }, (r) => {
          void chrome.runtime.lastError;
          const next = Boolean(r && r.mine);
          if (next !== mine) {
            mine = next;
            showRole();
          }
        });
      } catch (e) {
        /* 확장이 바뀜 */
      }
    };
    const isBot = () => mine && Boolean(botRole && Date.now() - (Number(botRole.at) || 0) < 3 * 60 * 1000);
    const nameEl = bar.querySelector('.cb-ext-name');
    function showRole() {
      const on = isBot();
      bar.classList.toggle('cb-bot', on);
      if (nameEl) nameEl.textContent = on ? `${BOT_TAG} · 청소비서 미소 연동` : '청소비서 미소 연동';
      const t = document.title || '미소';
      if (on && !t.startsWith(BOT_TAG)) document.title = `${BOT_TAG} · ${t}`;
      else if (!on && t.startsWith(BOT_TAG)) document.title = t.slice(BOT_TAG.length).replace(/^\s*·\s*/, '') || '미소';
    }
    try {
      chrome.storage.local.get('cbBotRole', (v) => {
        botRole = (v && v.cbBotRole) || null;
        showRole();
      });
      chrome.storage.onChanged.addListener((ch, area) => {
        if (area === 'local' && ch.cbBotRole) {
          botRole = ch.cbBotRole.newValue || null;
          showRole();
        }
      });
      setInterval(showRole, 2000); // 미소가 화면을 바꾸며 제목을 되돌려도 다시 붙인다
      askMine();
      setInterval(askMine, 15000);
    } catch (e) {
      /* ignore */
    }
  })();
  bar.querySelector('.cb-ext-reload').addEventListener('click', () => {
    const btn = bar.querySelector('.cb-ext-reload');
    btn.disabled = true;
    btn.textContent = '확인 중…';
    try {
      chrome.runtime.sendMessage({ kind: 'req', cmd: 'selfUpdate', args: null }, (res) => {
        void chrome.runtime.lastError;
        if (res && res.ok && res.reloading) {
          btn.textContent = '다시 읽는 중…';
          return; // 확장이 다시 읽히면 이 화면도 새로 읽힌다
        }
        btn.disabled = false;
        btn.textContent = res && res.ok ? '최신 버전' : '새로고침';
        setTimeout(() => (btn.textContent = '새로고침'), 2500);
      });
    } catch (e) {
      // 확장이 이미 바뀌어 연결이 끊긴 화면 → 화면만 새로 읽으면 새 버전으로 붙는다
      location.reload();
    }
  });
  const titleEl = bar.querySelector('.cb-title');

  const listCol = () => document.querySelector('main > div > div > div > div:first-child');
  const roomTitle = () => {
    const el = document.querySelector('main > div > div > div > div:nth-child(2) > div:first-child');
    return el ? el.innerText.trim() : '';
  };
  const pageTitle = () => {
    const el = document.querySelector('main > div > div > label');
    return el ? el.innerText.trim() : '미소';
  };

  function refresh() {
    root.classList.toggle('cb-compact', window.innerWidth < COMPACT_MAX);
    const onChat = location.pathname.includes('/partner-web/chat');
    root.classList.toggle('cb-chat', onChat);
    if (!onChat) root.classList.remove('cb-open', 'cb-info');
    titleEl.textContent = root.classList.contains('cb-open') ? roomTitle() || '채팅' : pageTitle();
  }

  bar.querySelector('.cb-menu').addEventListener('click', () => root.classList.toggle('cb-nav-open'));
  bar.querySelector('.cb-back').addEventListener('click', () => {
    root.classList.remove('cb-open', 'cb-info');
    refresh();
  });
  bar.querySelector('.cb-info-btn').addEventListener('click', () => root.classList.toggle('cb-info'));

  // 「✓ 상담완료」 — 이 방 고객을 청소비서 부재·보류에서 상담완료로(저장은 로그인된 CRM 창이 한다)
  const doneBtn = bar.querySelector('.cb-done-btn');
  const roomId = () => {
    const m = roomTitle().match(/(\d{5,10})/);
    return m ? m[1] : '';
  };
  const roomName = () => roomTitle().replace(/\(?\d{5,10}\)?/, '').replace(/\s*고객님?\s*$/, '').trim();
  // 방 제목에 붙은 청소비서 딱지(data-cb-b)가 「✓ 상담완료」면 이미 정리한 고객
  const isDone = (id) =>
    [...document.querySelectorAll('[data-cb-b]')].some(
      (el) => /상담완료/.test(el.getAttribute('data-cb-b') || '') && (el.textContent || '').includes(id),
    );
  let doneBusy = false;
  function renderDone() {
    if (doneBusy) return;
    const id = roomId();
    const on = Boolean(id && isDone(id));
    doneBtn.classList.toggle('cb-done-on', on);
    doneBtn.textContent = on ? '✓ 상담완료됨' : '✓ 상담완료';
  }
  doneBtn.addEventListener('click', () => {
    const id = roomId();
    if (!id || doneBusy) return;
    const undo = isDone(id);
    doneBusy = true;
    doneBtn.textContent = undo ? '되돌리는 중…' : '저장 중…';
    try {
      chrome.runtime.sendMessage({ kind: 'miso-event', event: { type: 'consultDone', customerId: id, name: roomName(), undo } }, () => {
        void chrome.runtime.lastError;
      });
    } catch (e) {
      /* 확장이 바뀜 */
    }
    // CRM 이 저장하고 딱지를 다시 붙이면 단추도 바뀐다 — 6초 안에 안 바뀌면 CRM 창 확인 안내
    setTimeout(() => {
      doneBusy = false;
      renderDone();
      if (isDone(id) === undo) {
        doneBtn.textContent = 'CRM 창을 확인해 주세요';
        setTimeout(renderDone, 4000);
      }
    }, 6000);
  });

  document.addEventListener(
    'click',
    (e) => {
      const t = e.target;
      if (!(t instanceof Element)) return;
      // 펼친 메뉴 바깥을 누르거나 메뉴를 고르면 접는다
      if (root.classList.contains('cb-nav-open') && !t.closest('#cb-bar .cb-menu')) {
        if (!t.closest('#left') || t.closest('#left a')) root.classList.remove('cb-nav-open');
      }
      // 채팅 목록에서 고객을 누르면 채팅만 보이게
      const col = listCol();
      if (root.classList.contains('cb-chat') && col && col.contains(t) && !t.closest('input, button, label')) {
        setTimeout(() => {
          root.classList.add('cb-open');
          root.classList.remove('cb-info');
          refresh();
        }, 60);
      }
    },
    true,
  );

  window.addEventListener('resize', refresh);
  // 미소 웹은 화면 이동 때 페이지를 새로 읽지 않으므로 주소·제목을 가끔 다시 본다
  let lastPath = location.pathname;
  setInterval(() => {
    if (location.pathname !== lastPath) {
      lastPath = location.pathname;
      root.classList.remove('cb-open', 'cb-info');
    }
    refresh();
    renderDone();
  }, 700);
  refresh();
})();
