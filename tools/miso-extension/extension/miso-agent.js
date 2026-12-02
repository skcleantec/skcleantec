// 청소비서 미소 연동 — 미소 파트너 웹 안에서 CRM 요청을 처리한다.
// 누르는 것: 고객 ID 검색칸, 채팅 목록 줄, 전화번호 「새로고침」뿐. 금액 수정·계약금 단추는 절대 누르지 않는다.
(() => {
  if (window.__cbMisoAgent) return;
  // 오토봇(자동화 크롬)이 이 표시를 남긴 프로필에서는 아무것도 하지 않는다
  try { if (localStorage.getItem('cbiseo.automation') === '1') return; } catch (e) { /* 못 읽으면 평소대로 */ }
  window.__cbMisoAgent = true;

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const ID_RE = /\((\d{5,10})\)\s*$/;
  // 010-1234-5678, 0504-1234-5678(안심번호), 02-123-4567 모두
  const PHONE_RE = /(0\d{1,3})[-\s.]?(\d{3,4})[-\s.]?(\d{4})(?!\d)/;


  function formatPhone(raw) {
    const d = String(raw).replace(/\D/g, '');
    if (d.startsWith('02')) return d.length === 9 ? `${d.slice(0, 2)}-${d.slice(2, 5)}-${d.slice(5)}` : `${d.slice(0, 2)}-${d.slice(2, 6)}-${d.slice(6)}`;
    if (d.length === 12) return `${d.slice(0, 4)}-${d.slice(4, 8)}-${d.slice(8)}`;
    if (d.length === 11) return `${d.slice(0, 3)}-${d.slice(3, 7)}-${d.slice(7)}`;
    if (d.length === 10) return `${d.slice(0, 3)}-${d.slice(3, 6)}-${d.slice(6)}`;
    return d;
  }

  const listBody = () => document.querySelector('.sendbird-channel-list__body');
  const roomArea = () => document.querySelector('main > div > div > div > div:nth-child(2)');
  const searchInput = () => document.getElementById('customerId');

  function loggedIn() {
    return !location.pathname.includes('/login');
  }

  function currentRoom() {
    const area = roomArea();
    if (!area || !document.querySelector('.sendbird-conversation')) return null;
    const head = area.children[0];
    const text = head ? head.textContent.trim() : '';
    const m = text.match(ID_RE);
    if (!m) return null;
    return { customerId: m[1], title: text.replace(ID_RE, '').trim() };
  }

  function setInputValue(el, value) {
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
    setter.call(el, value);
    el.dispatchEvent(new Event('input', { bubbles: true }));
  }

  function listRows() {
    const body = listBody();
    if (!body) return [];
    return [...body.querySelectorAll('label')]
      .filter((l) => ID_RE.test(l.textContent.trim()))
      .map((l) => ({ label: l, customerId: l.textContent.trim().match(ID_RE)[1] }));
  }

  async function waitFor(fn, timeoutMs, stepMs = 150) {
    const end = Date.now() + timeoutMs;
    while (Date.now() < end) {
      const v = fn();
      if (v) return v;
      await sleep(stepMs);
    }
    return null;
  }

  async function openRoom(args) {
    const id = String(args?.customerId || '').replace(/\D/g, '');
    if (!id) return { ok: false, code: 'BAD_ID', error: '고객 ID가 없습니다.' };
    if (!loggedIn()) return { ok: false, code: 'LOGGED_OUT', error: '미소 웹 로그인이 풀렸습니다. 미소 창에서 다시 로그인해 주세요.' };
    const now = currentRoom();
    if (now && now.customerId === id) return { ok: true, room: now, already: true };
    if (!location.pathname.includes('/partner-web/chat')) {
      const link = document.querySelector('#left a[href*="chat"]');
      if (!link) return { ok: false, code: 'NOT_CHAT_PAGE', error: '미소 「내 채팅」 화면을 열 수 없습니다.' };
      link.click();
      await waitFor(() => location.pathname.includes('/partner-web/chat') && searchInput(), 8000);
    }
    const inp = await waitFor(searchInput, 8000);
    if (!inp) return { ok: false, code: 'NO_SEARCH', error: '미소 화면이 바뀌어 고객 ID 검색칸을 찾지 못했습니다.' };
    setInputValue(inp, id);
    const row = await waitFor(() => {
      const rows = listRows();
      return rows.length > 0 && rows.every((r) => r.customerId === id) ? rows[0] : null;
    }, 8000);
    if (!row) {
      setInputValue(inp, '');
      return { ok: false, code: 'NOT_FOUND', error: `미소에서 고객 ID ${id} 채팅방을 찾지 못했습니다.` };
    }
    row.label.click();
    const opened = await waitFor(() => {
      const r = currentRoom();
      return r && r.customerId === id ? r : null;
    }, 8000);
    setInputValue(inp, '');
    if (!opened) return { ok: false, code: 'OPEN_FAILED', error: '채팅방을 열지 못했습니다. 다시 눌러 주세요.' };
    document.documentElement.classList.add('cb-open');
    document.documentElement.classList.remove('cb-info');
    return { ok: true, room: opened };
  }

  /** 주문 상세 정보 칸: 「항목 이름 → 값」 */
  function readDetailPairs(detail) {
    const pairs = {};
    for (const d of detail.querySelectorAll('div')) {
      if (d.children.length !== 2) continue;
      const k = d.children[0];
      if (k.childElementCount !== 0) continue;
      const key = k.textContent.trim();
      if (!key || key.length > 20 || key in pairs) continue;
      pairs[key] = d.children[1].textContent.trim();
    }
    return pairs;
  }


  // 전화번호 찾기 — 글자·입력칸 값·tel 링크를 모두 본다
  function phoneTexts(root) {
    if (!root) return '';
    const parts = [root.textContent || ''];
    for (const el of root.querySelectorAll('input, textarea')) if (el.value) parts.push(el.value);
    for (const a of root.querySelectorAll('a[href^="tel:"]')) parts.push(a.getAttribute('href').slice(4));
    return parts.join(' ');
  }
  function phoneBlock(detail) {
    const label = [...detail.querySelectorAll('*')].find(
      (e) => e.childElementCount === 0 && /^(고객\s*)?(전화번호|연락처|휴대폰)$/.test(e.textContent.trim()),
    );
    if (!label) return null;
    let blk = label.parentElement;
    // 라벨만 있는 칸이면 한 단계 위까지
    for (let i = 0; i < 2 && blk && blk.textContent.trim().length <= label.textContent.trim().length + 6; i++) blk = blk.parentElement;
    return blk;
  }
  function findPhoneIn(text) {
    const cleaned = String(text || '').replace(/(제출한 견적|견적 제출 일시|계약금)[^\n]*/g, ' ');
    const m = cleaned.match(PHONE_RE);
    if (!m) return null;
    const d = m[0].replace(/\D/g, '');
    // 날짜·금액 같은 숫자 줄은 빼고 전화번호 모양만
    if (!/^(01[016789]|050\d|0[2-6]\d?|070|080)/.test(d)) return null;
    return formatPhone(m[0]);
  }
  async function readPhone(detail, area) {
    const blk = phoneBlock(detail);
    const refresh = [...detail.querySelectorAll('button')].find((b) => b.textContent.replace(/\s/g, '') === '새로고침');
    let phone = findPhoneIn(phoneTexts(blk));
    if (!phone && refresh) {
      refresh.click();
      phone = await waitFor(() => findPhoneIn(phoneTexts(blk || detail)), 7000, 200);
    }
    if (!phone) phone = findPhoneIn(phoneTexts(blk)) || null;
    const note = blk
      ? blk.textContent.replace(/전화번호|연락처|새로고침/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80)
      : '';
    return { phone, note, found: Boolean(blk), hadRefresh: Boolean(refresh) };
  }

  // 전화번호 칸 모양 보기(숫자는 가림) — 고칠 때만 쓴다
  function phoneDebug() {
    const room = currentRoom();
    const area = roomArea();
    const detail = area && area.children[1] ? area.children[1].children[0] : null;
    if (!room || !detail) return { ok: false, code: 'NO_ROOM' };
    const blk = phoneBlock(detail);
    const mask = (t) => String(t || '').replace(/\d/g, '#');
    const tree = (e, d = 0) =>
      d > 5
        ? ''
        : `${'  '.repeat(d)}<${e.tagName.toLowerCase()}${e.value ? ` value="${mask(e.value)}"` : ''}>${
            e.childElementCount === 0 ? ' ' + mask(e.textContent.trim()).slice(0, 40) : ''
          }\n` + [...e.children].map((c) => tree(c, d + 1)).join('');
    return {
      ok: true,
      found: Boolean(blk),
      blockTree: blk ? tree(blk).slice(0, 1500) : '',
      detailHasPhoneShape: Boolean(findPhoneIn(phoneTexts(detail))),
      areaHasPhoneShape: Boolean(findPhoneIn(phoneTexts(area))),
      buttons: [...detail.querySelectorAll('button')].map((b) => b.textContent.trim()).slice(0, 12),
    };
  }

  async function extract() {
    if (!loggedIn()) return { ok: false, code: 'LOGGED_OUT', error: '미소 웹 로그인이 풀렸습니다. 미소 창에서 다시 로그인해 주세요.' };
    const room = currentRoom();
    if (!room) return { ok: false, code: 'NO_ROOM', error: '미소 창에서 고객 채팅방을 먼저 열어 주세요.' };
    const area = roomArea();
    const detail = area && area.children[1] ? area.children[1].children[0] : null;
    if (!detail || !detail.textContent.includes('주문 상세 정보')) {
      return { ok: false, code: 'NO_DETAIL', error: '미소 화면이 바뀌어 주문 상세 정보를 찾지 못했습니다.' };
    }

    // 전화번호: 「새로고침」으로 불러온다(누르는 것은 이 단추 하나)
    const phoneInfo = await readPhone(detail, area);
    const phone = phoneInfo.phone;
    const phoneBlockText = phoneInfo.note;

    const pairs = readDetailPairs(detail);
    const status = (() => {
      const head = [...detail.querySelectorAll('*')].find((e) => e.childElementCount === 0 && e.textContent.trim() === '주문 상세 정보');
      const badge = head && head.parentElement ? [...head.parentElement.children].find((c) => c !== head) : null;
      return badge ? badge.textContent.trim() : null;
    })();
    // 「이사청소/입주청소」 아래 날짜 줄
    const serviceKey = Object.keys(pairs).find((k) => /청소|이사|폐기물|탄성|코트/.test(k) && /\d{4}년|\d+월/.test(pairs[k]));
    const serviceDate = serviceKey ? pairs[serviceKey] : null;
    const memoEl = detail.querySelector('textarea');

    const orderDetail = {
      screenTitle: serviceKey || null,
      serviceDate,
      quoteAmount: pairs['제출한 견적'] || null,
      quoteSubmittedAt: pairs['견적 제출 일시'] || null,
      areaPyung: pairs['평 수'] || pairs['평수'] || null,
      serviceTypeDetail: pairs['서비스 타입'] || null,
      roomLayout: pairs['방개수'] || pairs['방 개수'] || null,
      residenceType: pairs['거주지 종류'] || null,
      serviceAddress: pairs['서비스 주소'] || null,
      statusLabel: status,
    };
    return {
      ok: true,
      source: 'miso',
      via: 'web',
      extractedAt: new Date().toISOString(),
      chatId: room.customerId,
      customerName: room.title.replace(/\s*고객님\s*$/, '').trim() || null,
      phone,
      phoneAvailable: Boolean(phone),
      phoneNote: phone ? null : phoneBlockText || '전화번호가 표시되지 않았습니다.',
      requestSummary: [serviceKey, serviceDate].filter(Boolean).join(' · ') || null,
      serviceAddress: orderDetail.serviceAddress,
      address: orderDetail.serviceAddress,
      statusLabel: status,
      quoteAmount: orderDetail.quoteAmount,
      scheduledAt: serviceDate,
      memo: memoEl ? memoEl.value.trim() || null : null,
      deposit: pairs['계약금'] || null,
      orderDetail,
    };
  }


  // ── 보내기: 열린 방이 대상 고객과 같을 때만 ──
  const norm = (t) => String(t || '').replace(/ /g, ' ').replace(/\r/g, '').replace(/\n+$/, '').trim();

  function ensureRoomVisible() {
    document.documentElement.classList.add('cb-open');
    document.documentElement.classList.remove('cb-info');
  }

  async function sendStep(args) {
    if (!loggedIn()) return { ok: false, code: 'LOGGED_OUT', error: '미소 웹 로그인이 풀렸습니다. 미소 창에서 다시 로그인해 주세요.' };
    const want = String(args?.customerId || '').replace(/\D/g, '');
    const room = currentRoom();
    if (!room) return { ok: false, code: 'NO_ROOM', error: '미소 창에 열린 채팅방이 없습니다.' };
    if (!want || room.customerId !== want) {
      return { ok: false, code: 'ROOM_MISMATCH', error: '미소 창에 열린 방이 보낼 고객과 다릅니다. 보내지 않았습니다.' };
    }
    ensureRoomVisible();
    await sleep(120);
    const step = args?.step || {};
    if (step.type === 'text') {
      const box = document.querySelector('.sendbird-message-input--textarea');
      if (!box) return { ok: false, code: 'NO_INPUT', error: '미소 화면이 바뀌어 입력칸을 찾지 못했습니다.' };
      const text = String(step.text || '');
      if (!norm(text)) return { ok: true, skipped: true };
      box.replaceChildren();
      text.split('\n').forEach((line, i) => {
        if (i > 0) box.appendChild(document.createElement('br'));
        box.appendChild(document.createTextNode(line));
      });
      box.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: text }));
      await sleep(250);
      if (norm(box.innerText) !== norm(text)) {
        box.replaceChildren();
        box.dispatchEvent(new InputEvent('input', { bubbles: true }));
        return { ok: false, code: 'TEXT_MISMATCH', error: '입력칸 글이 보낼 글과 달라 보내지 않았습니다.' };
      }
      box.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true, cancelable: true }));
      const sent = await waitFor(() => norm(box.innerText) === '', 6000);
      if (!sent) return { ok: false, code: 'SEND_TIMEOUT', error: '글을 보냈는지 확인하지 못했습니다. 미소 창을 확인해 주세요.' };
      return { ok: true };
    }
    if (step.type === 'image') {
      const inp = document.querySelector('.sendbird-message-input--attach-input');
      if (!inp) return { ok: false, code: 'NO_ATTACH', error: '미소 화면이 바뀌어 사진 첨부를 찾지 못했습니다.' };
      let bytes;
      try {
        const bin = atob(String(step.base64 || ''));
        bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      } catch {
        return { ok: false, code: 'BAD_IMAGE', error: '사진 자료가 올바르지 않습니다.' };
      }
      if (!bytes.length) return { ok: false, code: 'BAD_IMAGE', error: '사진 자료가 비어 있습니다.' };
      const file = new File([bytes], String(step.name || 'photo.jpg'), { type: String(step.mime || 'image/jpeg') });
      const imgCount = () => document.querySelectorAll('.sendbird-conversation img').length;
      const before = imgCount();
      const dt = new DataTransfer();
      dt.items.add(file);
      inp.files = dt.files;
      inp.dispatchEvent(new Event('change', { bubbles: true }));
      const ok = await waitFor(() => imgCount() > before, 20000, 250);
      if (!ok) return { ok: false, code: 'IMAGE_TIMEOUT', error: '사진을 보냈는지 확인하지 못했습니다. 미소 창을 확인해 주세요.' };
      return { ok: true };
    }
    return { ok: false, code: 'BAD_STEP', error: '보낼 내용이 없습니다.' };
  }


  // ── 채팅 목록 지켜보기 (0.4.0) ──────────────────────────────
  // 목록이 바뀌면 CRM에 지금 목록(위 20줄)을 알려 준다. 고르는 것·판단은 CRM이 한다.
  // 방을 열거나 누르지 않는다(안 읽음 표시가 그대로 남게).
  function rowOf(label) {
    let el = label;
    for (let i = 0; i < 6 && el.parentElement; i++) {
      const up = el.parentElement;
      const ids = [...up.querySelectorAll('label')].filter((l) => ID_RE.test(l.textContent.trim()));
      if (ids.length > 1) break;
      el = up;
    }
    return el;
  }

  function readRow(label, index) {
    const titleText = label.textContent.trim();
    const customerId = titleText.match(ID_RE)[1];
    const row = rowOf(label);
    const leaves = [...row.querySelectorAll('*')].filter((e) => e.children.length === 0 && e.textContent.trim());
    const texts = leaves.map((e) => e.textContent.trim());
    const timeLabel = texts.find((t) => t !== titleText && /(전|어제|\d{1,2}:\d{2}|\d+월|\d+\.\d+)$/.test(t) && t.length <= 12) || '';
    let unread = 0;
    for (const t of texts) {
      if (t === timeLabel || t === titleText) continue;
      const m = t.match(/^(\d{1,3})\+?$/);
      if (m) unread = Math.max(unread, parseInt(m[1], 10));
    }
    const preview = texts
      .filter((t) => t !== titleText && t !== timeLabel && !/^\d{1,3}\+?$/.test(t))
      .join(' ')
      .replace(/\s+/g, ' ')
      .slice(0, 160);
    return {
      index,
      customerId,
      title: titleText.replace(ID_RE, '').trim(),
      timeLabel,
      preview,
      unread,
    };
  }

  function listSnapshot() {
    if (!location.pathname.includes('/partner-web/chat')) return { ok: true, active: false, rows: [] };
    const search = searchInput();
    // 고객 ID 검색 중이면 목록이 걸러져 있으므로 보내지 않는다
    if (search && search.value.trim()) return { ok: true, active: false, filtered: true, rows: [] };
    const tab = document.querySelector('[role="tab"][aria-selected="true"], button[aria-selected="true"]');
    const rows = listRows()
      .slice(0, 30)
      .map((r, i) => readRow(r.label, i));
    return { ok: true, active: true, tab: tab ? tab.textContent.trim() : '', rows, at: Date.now() };
  }

  let lastSig = '';
  let observed = null;
  let observer = null;
  let pushTimer = null;
  function pushList(force) {
    clearTimeout(pushTimer);
    pushTimer = setTimeout(() => {
      const snap = listSnapshot();
      if (!snap.active) return;
      const sig = snap.rows.map((r) => `${r.customerId}|${r.unread}|${r.preview}`).join('\n');
      if (!force && sig === lastSig) return;
      lastSig = sig;
      try {
        chrome.runtime.sendMessage({ kind: 'miso-event', event: { type: 'list', ...snap } });
      } catch (e) {
        /* 확장이 다시 깔렸으면 조용히 멈춘다 */
      }
    }, 400);
  }
  function ensureObserver() {
    const body = listBody();
    if (body === observed) return;
    if (observer) observer.disconnect();
    observed = body;
    if (!body) return;
    observer = new MutationObserver(() => pushList(false));
    observer.observe(body, { childList: true, subtree: true, characterData: true });
    pushList(true);
  }
  setInterval(ensureObserver, 1500);
  // 안전망: 30초마다 한 번은 지금 목록을 다시 보낸다(CRM을 늦게 연 경우 등)
  setInterval(() => pushList(true), 30000);

  function status() {
    return {
      ok: true,
      loggedIn: loggedIn(),
      page: location.pathname.replace('/partner-web', '') || '/',
      room: currentRoom(),
    };
  }

  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (!msg || msg.kind !== 'cmd') return false;
    const run = async () => {
      switch (msg.cmd) {
        case 'status':
          return status();
        case 'openRoom':
          return openRoom(msg.args);
        case 'extract':
          return extract();
        case 'sendStep':
          return sendStep(msg.args);
        case 'listSnapshot':
          return listSnapshot();
        case 'phoneDebug':
          return phoneDebug();
        default:
          return { ok: false, code: 'UNKNOWN', error: `모르는 요청: ${msg.cmd}` };
      }
    };
    run().then(sendResponse, (e) => sendResponse({ ok: false, code: 'AGENT_ERROR', error: String(e?.message || e) }));
    return true;
  });
})();
