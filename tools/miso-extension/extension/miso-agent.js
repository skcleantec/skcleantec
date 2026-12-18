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
    // 로그인·본인 인증 화면이면 로그인 안 된 것
    return !/\/(login|auth|signin|sign-in|verify|certif)/i.test(location.pathname);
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

  // 목록 줄 이름표 글자 — 우리가 붙인 딱지(.cb-badges)는 빼고
  function labelText(l) {
    let t = '';
    for (const n of l.childNodes) {
      if (n.nodeType === 3) t += n.textContent;
      else if (!(n.classList && n.classList.contains('cb-badges'))) t += n.textContent;
    }
    return t.trim();
  }

  function listRows() {
    const body = listBody();
    if (!body) return [];
    return [...body.querySelectorAll('label')]
      .filter((l) => ID_RE.test(labelText(l)))
      .map((l) => ({ label: l, customerId: labelText(l).match(ID_RE)[1] }));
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
    if (now && now.customerId === id) {
      // 미소에는 이미 그 방이 떠 있다(좁은 화면에서 목록으로 나와 숨겨 둔 경우 포함) → 다시 보이게만
      document.documentElement.classList.add('cb-open');
      document.documentElement.classList.remove('cb-info');
      return { ok: true, room: now, already: true };
    }
    if (!location.pathname.includes('/partner-web/chat')) {
      const link = document.querySelector('#left a[href*="chat"]');
      if (!link) return { ok: false, code: 'NOT_CHAT_PAGE', error: '미소 「내 채팅」 화면을 열 수 없습니다.' };
      link.click();
      await waitFor(() => location.pathname.includes('/partner-web/chat') && searchInput(), 8000);
    }
    // 방 안에 있으면(좁은 화면) 먼저 목록 화면으로 — 숨은 목록에서는 검색·누르기가 잘 안 먹는다
    document.documentElement.classList.remove('cb-open', 'cb-info');
    await sleep(80);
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
  // 전화번호 칸 — 「전화번호 [새로고침]」 줄과 그 아래 값 줄을 함께 감싼 칸만 본다(엄격)
  function ownText(el) {
    let t = '';
    for (const n of el.childNodes) if (n.nodeType === 3) t += n.textContent;
    return t.replace(/\s+/g, '').trim();
  }
  function phoneParts(detail) {
    const refresh = [...detail.querySelectorAll('button')].find((b) => b.textContent.replace(/\s/g, '') === '새로고침') || null;
    let label = [...detail.querySelectorAll('*')].find((e) => /^(고객)?(전화번호|연락처|휴대폰)$/.test(ownText(e)) || (e.childElementCount === 0 && /^(고객\s*)?(전화번호|연락처|휴대폰)$/.test(e.textContent.trim())));
    // 머리줄: 라벨과 새로고침 단추를 함께 가진 가장 작은 칸
    let head = null;
    if (refresh) {
      head = refresh.parentElement;
      while (head && head !== detail && !/전화번호|연락처|휴대폰/.test(head.textContent)) head = head.parentElement;
    } else if (label) {
      head = label;
    }
    if (!head || head === detail) return { head: null, block: null, refresh };
    // 값 줄까지 담은 칸: 머리줄의 부모(머리줄 바로 아래 형제가 값)
    const block = head.parentElement && head.parentElement !== detail ? head.parentElement : head;
    return { head, block, refresh };
  }
  function phoneValueText(parts) {
    if (!parts.block) return '';
    if (parts.block === parts.head) return phoneTexts(parts.block);
    // 머리줄(라벨·단추) 글자는 빼고 나머지 형제들만
    // 머리줄 바로 다음 칸(값 줄)만 — 다른 항목 숫자를 잘못 읽지 않게
    let el = parts.head;
    while (el && el.parentElement !== parts.block) el = el.parentElement;
    const next = el ? el.nextElementSibling : null;
    return next ? phoneTexts(next) : '';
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
  async function readPhone(detail) {
    const parts = phoneParts(detail);
    const valueNow = phoneValueText(parts).replace(/\s+/g, ' ').trim();
    let phone = findPhoneIn(valueNow);
    // 「새로고침」은 번호 칸이 비었거나 번호를 불러오라는 안내일 때만 누른다.
    // 「채팅 상담을 원하는 고객이에요」처럼 번호를 안 주는 고객이면 기다리지 않는다(느려지는 원인).
    const noPhoneCustomer = /채팅\s*상담|전화\s*(상담)?\s*(을|를)?\s*원하지|비공개|번호\s*없/.test(valueNow);
    if (!phone && parts.refresh && !noPhoneCustomer) {
      parts.refresh.click();
      phone = await waitFor(() => findPhoneIn(phoneValueText(phoneParts(detail))), 3000, 150);
    }
    const note = parts.block ? phoneValueText(phoneParts(detail)).replace(/\s+/g, ' ').trim().slice(0, 80) : '';
    const value = note;
    const chatOnly = !phone && Boolean(parts.block) && /채팅\s*상담을\s*원하는\s*고객/.test(value);
    return { phone: phone || null, note, found: Boolean(parts.block), hadRefresh: Boolean(parts.refresh), chatOnly };
  }


  // 전화번호 칸 모양 보기(숫자는 가림) — 고칠 때만 쓴다
  function phoneDebug() {
    const room = currentRoom();
    const area = roomArea();
    const detail = area && area.children[1] ? area.children[1].children[0] : null;
    if (!room || !detail) return { ok: false, code: 'NO_ROOM' };
    const parts = phoneParts(detail);
    const mask = (t) => String(t || '').replace(/\d/g, '#');
    const tree = (e, d = 0) =>
      d > 6
        ? ''
        : `${'  '.repeat(d)}<${e.tagName.toLowerCase()}${e === parts.head ? ' HEAD' : ''}${e.value ? ` value="${mask(e.value)}"` : ''}>${
            ownText(e) ? ' ' + mask(ownText(e)).slice(0, 40) : ''
          }\n` + [...e.children].map((c) => tree(c, d + 1)).join('');
    const top = parts.block ? parts.block.parentElement || parts.block : null;
    return {
      ok: true,
      found: Boolean(parts.block),
      hasRefresh: Boolean(parts.refresh),
      valueShape: mask(phoneValueText(parts)).slice(0, 60),
      phoneFound: Boolean(findPhoneIn(phoneValueText(parts))),
      blockTree: top ? tree(top).slice(0, 2500) : '',
    };
  }


  async function extract() {
    if (!loggedIn()) return { ok: false, code: 'LOGGED_OUT', error: '미소 웹 로그인이 풀렸습니다. 미소 창에서 다시 로그인해 주세요.' };
    const room = currentRoom();
    if (!room) return { ok: false, code: 'NO_ROOM', error: '미소 창에서 고객 채팅방을 먼저 열어 주세요.' };
    // 방을 막 열었으면 주문 상세 정보가 그려질 때까지 잠깐(최대 3초) 기다린다
    const detail = await waitFor(() => {
      const a = roomArea();
      const d = a && a.children[1] ? a.children[1].children[0] : null;
      return d && d.textContent.includes('주문 상세 정보') ? d : null;
    }, 3000, 100);
    const area = roomArea();
    if (!detail) {
      return { ok: false, code: 'NO_DETAIL', error: '미소 화면이 바뀌어 주문 상세 정보를 찾지 못했습니다.' };
    }

    // 전화번호: 「새로고침」으로 불러온다(누르는 것은 이 단추 하나)
    const phoneInfo = await readPhone(detail);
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
      platformNotice: (() => {
        const n = roomNotices();
        const patch = { ...n };
        if (phone) patch.phone = true;
        else if (phoneInfo.chatOnly) patch.phone = false;
        rememberNotes(room.customerId, patch);
        return n;
      })(),
    };
  }


  // ── 보내기: 열린 방이 대상 고객과 같을 때만 ──
  const norm = (t) => String(t || '').replace(/ /g, ' ').replace(/\r/g, '').replace(/\n+$/, '').trim();

  function ensureRoomVisible() {
    document.documentElement.classList.add('cb-open');
    document.documentElement.classList.remove('cb-info');
  }

  // 사진이 아직 올라가는 중인지 — 올리는 동안 미소는 내 PC의 임시 그림(blob:)을 먼저 보여 준다
  function pendingUploads(prefix = 'blob:') {
    const conv = document.querySelector('.sendbird-conversation');
    if (!conv) return 0;
    let n = 0;
    for (const img of conv.querySelectorAll('img')) if ((img.getAttribute('src') || '').startsWith(prefix)) n++;
    return n;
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
    // 앞 사진이 다 올라가기 전에 다음 글을 보내면 순서가 뒤바뀐다 → 끝날 때까지 기다림
    if (pendingUploads() > 0) {
      const done = await waitFor(() => pendingUploads() === 0, 45000, 250);
      if (!done) return { ok: false, code: 'UPLOAD_SLOW', error: '앞 사진이 아직 올라가는 중입니다. 잠시 뒤 다시 보내 주세요.' };
    }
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
      await sleep(500);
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
      const dataBefore = pendingUploads('data:image');
      const dt = new DataTransfer();
      dt.items.add(file);
      inp.files = dt.files;
      inp.dispatchEvent(new Event('change', { bubbles: true }));
      const ok = await waitFor(() => imgCount() > before, 20000, 250);
      if (!ok) return { ok: false, code: 'IMAGE_TIMEOUT', error: '사진을 보냈는지 확인하지 못했습니다. 미소 창을 확인해 주세요.' };
      // 화면에 먼저 뜬 건 임시 그림 — 실제로 다 올라갈 때까지 기다려야 다음 글이 뒤에 붙는다
      await sleep(300);
      const uploaded = await waitFor(() => pendingUploads() === 0 && pendingUploads('data:image') <= dataBefore, 45000, 250);
      if (!uploaded) return { ok: false, code: 'UPLOAD_SLOW', error: '사진이 아직 올라가는 중입니다. 미소 창을 확인해 주세요.' };
      await sleep(400);
      return { ok: true };
    }
    return { ok: false, code: 'BAD_STEP', error: '보낼 내용이 없습니다.' };
  }



  // ── 방 안 안내 읽기 (0.5.0) — 「다른 업체 고용」 「계약 확정」 ─────────────
  // 미소 안내 예: 「다른 파트너가 선택되어 채팅이 종료되었습니다.」, 고객 글 예: 「다른 곳과 계약했습니다」
  const HIRED_RE = /다른\s*(업체|곳|분|고수|파트너)[을를과와에가이]?\s*(고용|선택|계약|맡기)/;
  const CONTRACT_RE = /계약이\s*확정/;
  function roomNotices() {
    const conv = document.querySelector('.sendbird-conversation');
    if (!conv) return { hired: false, contract: false, text: '' };
    // 방 아래쪽(최근) 글만 본다
    const tail = (conv.textContent || '').replace(/\s+/g, ' ').slice(-2500);
    const hm = tail.match(new RegExp('[^.!?]{0,30}' + HIRED_RE.source + '[^.!?]{0,30}'));
    const cm = tail.match(new RegExp('[^.!?]{0,20}' + CONTRACT_RE.source + '[^.!?]{0,20}'));
    return {
      hired: Boolean(hm),
      contract: Boolean(cm),
      text: ((hm && hm[0]) || (cm && cm[0]) || '').trim().slice(0, 120),
    };
  }

  // 본 것을 기억 (A) — 이 PC의 크롬에만
  const NOTE_KEY = 'cbMisoNotes';
  const CRM_KEY = 'cbMisoCrmBadges';
  // 오토봇 서버 딱지 (0.7.0) — bg.js 가 5분마다 받아 둔다. 연결 키가 없으면 비어 있다.
  const SERVER_KEY = 'cbMisoServerMarks';
  let notes = {};
  let crmBadges = {};
  let serverMarks = {};
  try {
    chrome.storage.local.get([NOTE_KEY, CRM_KEY, SERVER_KEY], (v) => {
      notes = (v && v[NOTE_KEY]) || {};
      crmBadges = (v && v[CRM_KEY]) || {};
      serverMarks = (v && v[SERVER_KEY]) || {};
      if (v && Object.prototype.hasOwnProperty.call(v, SERVER_KEY)) clearPhonesMissingFromServer(serverMarks);
      renderBadges();
    });
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area !== 'local') return;
      if (changes[NOTE_KEY]) notes = changes[NOTE_KEY].newValue || {};
      if (changes[CRM_KEY]) crmBadges = changes[CRM_KEY].newValue || {};
      if (changes[SERVER_KEY]) {
        const next = changes[SERVER_KEY].newValue || {};
        clearPhonesMissingFromServer(next);
        serverMarks = next;
      }
      renderBadges();
    });
  } catch (e) {
    /* 저장소를 못 쓰면 딱지 없이 */
  }
  function rememberNotes(customerId, n) {
    if (!customerId) return;
    const cur = notes[customerId] || {};
    const phone = typeof n.phone === 'boolean' ? n.phone : Boolean(cur.phone);
    const next = {
      hired: Boolean(n.hired || cur.hired),
      contract: Boolean(n.contract || cur.contract),
      phone,
      // 끝난 주문 상태 글(취소 등). 상태를 읽었을 때만 바꾸고(빈 글 = 떼기), 못 읽었으면 그대로
      closed: typeof n.closed === 'string' ? n.closed : cur.closed || '',
    };
    const clearingPhone = n.phone === false;
    if (!clearingPhone && !next.hired && !next.contract && !next.phone && !next.closed && !cur.closed) return;
    if (
      Boolean(cur.hired) === next.hired &&
      Boolean(cur.contract) === next.contract &&
      Boolean(cur.phone) === next.phone &&
      (cur.closed || '') === next.closed
    )
      return;
    notes = { ...notes, [customerId]: { ...next, at: Date.now() } };
    const ids = Object.keys(notes);
    if (ids.length > 3000) for (const id of ids.slice(0, ids.length - 3000)) delete notes[id];
    try {
      chrome.storage.local.set({ [NOTE_KEY]: notes });
    } catch (e) {
      /* ignore */
    }
  }
  function serverPhoneOn(mark) {
    return Boolean(mark && (mark.phone === true || mark.kind === 'phone'));
  }
  function clearPhonesMissingFromServer(incoming) {
    let changed = false;
    const copy = { ...notes };
    for (const id of Object.keys(copy)) {
      const cur = copy[id];
      if (!cur || cur.phone !== true) continue;
      if (serverPhoneOn(incoming[id])) continue;
      copy[id] = { ...cur, phone: false };
      changed = true;
    }
    if (!changed) return;
    notes = copy;
    try {
      chrome.storage.local.set({ [NOTE_KEY]: notes });
    } catch (e) {
      /* ignore */
    }
  }
  function forgetServerPhone(customerId) {
    const s = serverMarks[customerId];
    if (!serverPhoneOn(s)) return;
    const copy = { ...serverMarks };
    if (s.kind && s.kind !== 'phone') copy[customerId] = { ...s, phone: false };
    else delete copy[customerId];
    serverMarks = copy;
    try {
      chrome.storage.local.set({ [SERVER_KEY]: copy });
    } catch (e) {
      /* ignore */
    }
  }


  // 목록 딱지 — 미소 기억(A, 이 PC) + 오토봇 서버 딱지(모든 PC) + 청소비서 저장 상태(B)
  // 0.7.0: 이름 칸 글자(textContent)는 건드리지 않는다. 오토봇이 같은 화면의 이름 글자로 고객을 찾기 때문.
  //        → 이름표에 data-cb-a / data-cb-b 표시만 달고, compact.css 의 ::before/::after 가 그린다.
  //        a = 미소 상태(📞·다른업체고용·계약확정·취소 등), b = 청소비서 저장 상태
  // 상태 우선순위: 다른업체고용 > 계약확정 > 끝난 주문(취소 등)
  function misoState(customerId) {
    const n = notes[customerId] || {};
    const s = serverMarks[customerId];
    if (n.hired || (s && s.kind === 'hired')) return { text: '다른업체고용', tone: 'hired' };
    if (n.contract || (s && s.kind === 'contract')) return { text: '계약확정', tone: 'contract' };
    const w = n.closed || (s && s.kind === 'closed' && s.word) || '';
    if (w) return { text: String(w).slice(0, 12), tone: 'closed' };
    return null;
  }
  function badgeMarks(customerId) {
    const n = notes[customerId];
    const c = crmBadges[customerId];
    const s = serverMarks[customerId];
    const serverPhone = serverPhoneOn(s);
    const localOff = Boolean(n && n.phone === false);
    const phone = Boolean(serverPhone || (n && n.phone) || (c && c.phone && !localOff));
    const st = misoState(customerId);
    let a = null;
    if (st) a = { text: (phone ? '📞 ' : '') + st.text, tone: st.tone };
    else if (phone) a = { text: '📞', tone: 'phone' };
    let b = null;
    if (c && c.label && !(c.label === '다른업체고용' && st && st.tone === 'hired')) b = { text: c.label, tone: c.tone || 'crm' };
    return { a, b };
  }
  function applyMarks(el, m) {
    if (!el) return;
    const set = (k, v) => {
      if (v == null || v === '') {
        if (el.hasAttribute(k)) el.removeAttribute(k);
      } else if (el.getAttribute(k) !== v) el.setAttribute(k, v);
    };
    set('data-cb-a', m.a ? m.a.text : null);
    set('data-cb-at', m.a ? m.a.tone : null);
    set('data-cb-b', m.b ? m.b.text : null);
    set('data-cb-bt', m.b ? m.b.tone : null);
  }
  // 방 제목(「○○ 고객님 (번호)」) 글자가 든 칸
  function roomTitleEl() {
    const area = roomArea();
    const head = area && area.children[0];
    if (!head) return null;
    const leaf = [...head.querySelectorAll('*')].find((e) => e.childElementCount === 0 && ID_RE.test(e.textContent.trim()));
    return leaf || null;
  }
  let rendering = false;
  function renderBadges() {
    if (rendering) return;
    rendering = true;
    try {
      if (listBody()) {
        for (const { label, customerId } of listRows()) {
          // 예전 판(0.6.x)이 이름표 안에 넣어 둔 딱지 글자가 남아 있으면 치운다
          const old = label.querySelector(':scope > .cb-badges');
          if (old) old.remove();
          applyMarks(label, badgeMarks(customerId));
        }
      }
      const room = currentRoom();
      if (room) applyMarks(roomTitleEl(), badgeMarks(room.customerId));
    } finally {
      rendering = false;
    }
  }

  // 방 「주문 상세 정보」 제목 옆 상태 글 (견적 참여 중 / 취소 / 계약 완료 …). 못 읽으면 null
  const ENDED_RE = /취소|기한\s*만료|계약\s*완료|서비스\s*완료|대화\s*종료/;
  function roomStatusWord() {
    const a = roomArea();
    const d = a && a.children[1] ? a.children[1].children[0] : null;
    if (!d || !d.textContent.includes('주문 상세 정보')) return null;
    const head = [...d.querySelectorAll('*')].find((e) => e.childElementCount === 0 && e.textContent.trim() === '주문 상세 정보');
    const badge = head && head.parentElement ? [...head.parentElement.children].find((c) => c !== head) : null;
    const t = badge ? badge.textContent.replace(/\s+/g, ' ').trim() : '';
    return t || null;
  }
  // 정보 칸을 읽었을 때만 true/false. 못 읽었으면 null — 이때 phone:false 를 올리면 안 된다.
  function phoneRequestState() {
    const a = roomArea();
    const d = a && a.children[1] ? a.children[1].children[0] : null;
    if (!d || !String(d.textContent || '').includes('주문 상세 정보')) return null;
    const parts = phoneParts(d);
    if (!parts.block) return null;
    const value = phoneValueText(parts).replace(/\s+/g, ' ').trim();
    if (!value) return null;
    if (findPhoneIn(value)) return true;
    if (/채팅\s*상담을\s*원하는\s*고객/.test(value)) return false;
    return null;
  }
  // 열린 방에서 읽은 딱지를 이 PC에 기억하고, 오토봇 서버에도 알린다(bg.js 가 보냄 · 같은 내용은 안 보냄)
  function reportRoomMarks(room) {
    if (!room) return;
    const n = roomNotices();
    const word = roomStatusWord();
    const item = { id: room.customerId, name: room.title.replace(/\s*고객님\s*$/, '').trim(), hired: n.hired, contract: n.contract };
    let closed;
    if (word != null) {
      if (ENDED_RE.test(word)) closed = word.slice(0, 12);
      else {
        const prev = notes[room.customerId];
        const s = serverMarks[room.customerId];
        if ((prev && prev.closed) || (s && s.kind === 'closed')) closed = '';
      }
      if (closed !== undefined) item.word = closed;
    }
    const seen = phoneRequestState();
    rememberNotes(room.customerId, { hired: n.hired, contract: n.contract, ...(closed !== undefined ? { closed } : {}), ...(seen === true || seen === false ? { phone: seen } : {}) });
    if (seen === false) forgetServerPhone(room.customerId);
    if (seen === true) item.phone = true;
    else if (seen === false) item.phone = false;
    else if (notes[room.customerId] && notes[room.customerId].phone === true) item.phone = true;
    if (!item.hired && !item.contract && !('word' in item) && item.phone !== true && item.phone !== false) return;
    try {
      chrome.runtime.sendMessage({ kind: 'marks-post', item }, () => void chrome.runtime.lastError);
    } catch (e) {
      /* 확장이 다시 깔렸으면 조용히 */
    }
  }
  setInterval(() => {
    const room = visibleRoom();
    if (!room) return;
    reportRoomMarks(room);
    applyMarks(roomTitleEl(), badgeMarks(room.customerId));
  }, 1500);

  // 방이 바뀌면 CRM에 알린다(→ CRM이 자동으로 정보 갖고오기) + 안내를 기억
  // 좁은 화면에서는 「← 목록」을 눌러도 미소 쪽 대화는 화면 뒤에 그대로 남아 있다(우리가 숨기기만 함).
  // 그래서 「지금 상담사 눈에 방이 보이는가」로 판단한다: 좁은 화면이면 cb-open 일 때만 방이 열린 것.
  function visibleRoom() {
    const room = currentRoom();
    if (!room) return null;
    const html = document.documentElement;
    if (html.classList.contains('cb-compact') && !html.classList.contains('cb-open')) return null;
    return room;
  }

  // 상담사가 이 미소 창을 만지면 「지금 일하는 창」으로 알리고, 지금 보이는 방을 다시 알려 CRM과 맞춘다
  let lastTouch = 0;
  function touch() {
    const now = Date.now();
    if (now - lastTouch < 1500) return;
    lastTouch = now;
    try {
      chrome.runtime.sendMessage({ kind: 'touch' }, (res) => {
        void chrome.runtime.lastError;
        if (res && res.changed) lastRoomId = '\u0000'; // 다음 확인 때 지금 방을 다시 알림
      });
    } catch (e) {
      /* ignore */
    }
  }
  window.addEventListener('pointerdown', touch, true);
  window.addEventListener('keydown', touch, true);
  window.addEventListener('focus', touch);

  let lastRoomId = '';
  setInterval(() => {
    const room = visibleRoom();
    const id = room ? room.customerId : '';
    if (room) {
      const n = roomNotices();
      rememberNotes(room.customerId, n);
    }
    if (id === lastRoomId) return;
    const prevId = lastRoomId;
    lastRoomId = id;
    if (!room) {
      // 방에서 목록으로 나옴 → CRM이 「저장할까요?」를 묻고 접수란을 비운다
      if (prevId && prevId !== '\u0000') {
        try {
          chrome.runtime.sendMessage({ kind: 'miso-event', event: { type: 'room', room: null, left: prevId } });
        } catch (e) {
          /* ignore */
        }
      }
      return;
    }
    // 방 내용이 그려질 시간을 조금 준다
    setTimeout(() => {
      const again = visibleRoom();
      if (!again || again.customerId !== id) return;
      try {
        chrome.runtime.sendMessage({ kind: 'miso-event', event: { type: 'room', room: again, notices: roomNotices() } });
      } catch (e) {
        /* ignore */
      }
    }, 300);
  }, 300);

  // ── 채팅 목록 지켜보기 (0.4.0) ──────────────────────────────
  // 목록이 바뀌면 CRM에 지금 목록(위 20줄)을 알려 준다. 고르는 것·판단은 CRM이 한다.
  // 방을 열거나 누르지 않는다(안 읽음 표시가 그대로 남게).
  function rowOf(label) {
    let el = label;
    for (let i = 0; i < 6 && el.parentElement; i++) {
      const up = el.parentElement;
      const ids = [...up.querySelectorAll('label')].filter((l) => ID_RE.test(labelText(l)));
      if (ids.length > 1) break;
      el = up;
    }
    return el;
  }

  function readRow(label, index) {
    const titleText = labelText(label);
    const customerId = titleText.match(ID_RE)[1];
    const row = rowOf(label);
    const leaves = [...row.querySelectorAll('*')].filter((e) => e.children.length === 0 && e.textContent.trim() && !e.closest('.cb-badges'));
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
    }, 80);
  }
  function ensureObserver() {
    const body = listBody();
    renderBadges();
    if (body === observed) return;
    if (observer) observer.disconnect();
    observed = body;
    if (!body) return;
    observer = new MutationObserver(() => {
      renderBadges();
      pushList(false);
    });
    observer.observe(body, { childList: true, subtree: true, characterData: true });
    pushList(true);
  }
  setInterval(ensureObserver, 1500);
  // 안전망: 30초마다 한 번은 지금 목록을 다시 보낸다(CRM을 늦게 연 경우 등)
  setInterval(() => pushList(true), 30000);


  // ── 스캔 (0.6.2) — CRM 「스캔」 메뉴가 쓰는 도구 ─────────────────
  // 목록을 아래로 내려 고객 줄을 원하는 개수만큼 모은다(방은 열지 않음)
  async function collectList(args) {
    const want = Math.max(1, Math.min(200, Number(args?.count) || 20));
    if (!location.pathname.includes('/partner-web/chat')) return { ok: false, code: 'NOT_CHAT_PAGE', error: '미소 「내 채팅」 화면에서 해 주세요.' };
    const search = searchInput();
    if (search && search.value.trim()) setInputValue(search, '');
    const body = listBody();
    if (!body) return { ok: false, code: 'NO_LIST', error: '미소 채팅 목록을 찾지 못했습니다.' };
    const scroller = (() => {
      let el = body;
      while (el && el !== document.body) {
        const cs = getComputedStyle(el);
        if (/(auto|scroll)/.test(cs.overflowY) && el.scrollHeight > el.clientHeight + 4) return el;
        el = el.parentElement;
      }
      return body;
    })();
    const seen = new Map();
    const take = () => {
      for (const r of listRows()) {
        if (seen.has(r.customerId)) continue;
        const row = readRow(r.label, seen.size);
        seen.set(r.customerId, row);
      }
    };
    take();
    let still = 0;
    while (seen.size < want && still < 3) {
      const before = seen.size;
      scroller.scrollTop = scroller.scrollHeight;
      await sleep(700);
      take();
      still = seen.size === before ? still + 1 : 0;
    }
    scroller.scrollTop = 0;
    return { ok: true, rows: [...seen.values()].slice(0, want), total: seen.size };
  }

  // 방에서 목록 화면으로 (좁은 화면 「← 목록」과 같음)
  // ── 대화 읽기 (AI 상담봇용): 지금 열린 방의 글을 위에서부터 순서대로 ──
  // 방을 옮기지 않고 화면에 올라와 있는 글만 읽는다. customerId 를 주면 그 방이 열려 있을 때만 읽는다.
  /** 메시지 한 칸에 실린 사진 주소(미소 사진 저장소 것만) */
  function picUrls(el) {
    const out = [];
    const add = (u) => {
      if (u && /^https:\/\/[a-z0-9.-]*sendbird\.com\//i.test(u) && u.length <= 600 && !out.includes(u)) out.push(u);
    };
    for (const im of el.querySelectorAll('img')) add(im.currentSrc || im.src);
    for (const e of el.querySelectorAll('.sendbird-thumbnail-message-item-body, .sendbird-multiple-files-image-renderer, [class*="image-renderer"]')) {
      const m = /url\(["']?(.*?)["']?\)/.exec(getComputedStyle(e).backgroundImage || '');
      if (m) add(m[1]);
    }
    return out;
  }

  /** 주문 상세 정보(평수·서비스·방·주소·견적) — 읽기만 한다(전화번호 「새로고침」은 누르지 않는다) */
  async function readOrder() {
    const detail = await waitFor(() => {
      const a = roomArea();
      const d = a && a.children[1] ? a.children[1].children[0] : null;
      return d && d.textContent.includes('주문 상세 정보') ? d : null;
    }, 1500, 100);
    if (!detail) return null;
    const pairs = readDetailPairs(detail);
    const serviceKey = Object.keys(pairs).find((k) => /청소|이사|폐기물|탄성|코트/.test(k) && /\d{4}년|\d+월/.test(pairs[k]));
    const pick = (...keys) => {
      for (const k of keys) if (pairs[k]) return pairs[k];
      return null;
    };
    return {
      service: serviceKey || null,
      serviceDate: serviceKey ? pairs[serviceKey] : null,
      serviceType: pick('서비스 타입'),
      pyeong: pick('평 수', '평수'),
      rooms: pick('방개수', '방 개수'),
      residence: pick('거주지 종류'),
      address: pick('서비스 주소'),
      quote: pick('제출한 견적'),
      deposit: pick('계약금'),
    };
  }

  async function transcript(args) {
    if (!loggedIn()) return { ok: false, code: 'LOGGED_OUT', error: '미소 웹 로그인이 풀렸습니다. 미소 창에서 다시 로그인해 주세요.' };
    const room = currentRoom();
    if (!room) return { ok: false, code: 'NO_ROOM', error: '미소 창에 열린 채팅방이 없습니다.' };
    const want = String(args?.customerId || '').replace(/\D/g, '');
    if (want && room.customerId !== want) return { ok: false, code: 'ROOM_MISMATCH', error: '미소 창에 열린 방이 다른 고객입니다.' };
    const conv = document.querySelector('.sendbird-conversation');
    const messages = [];
    const lazy = [];
    for (const el of conv.querySelectorAll('.sendbird-msg-hoc')) {
      const id = el.getAttribute('data-sb-message-id') || '';
      const at = Number(el.getAttribute('data-sb-created-at')) || 0;
      const content = el.querySelector('.sendbird-message-content');
      let from = 's';
      if (content && !el.querySelector('.sendbird-admin-message')) from = content.classList.contains('outgoing') ? 'p' : 'c';
      const body = el.querySelector('.sendbird-text-message-item-body');
      let text = '';
      if (body) {
        text = String(body.innerText || body.textContent || '')
          .replace(/ /g, ' ')
          .split('\n')
          .map((l) => l.replace(/\s+$/, ''))
          .join('\n')
          .replace(/\n{3,}/g, '\n\n')
          .trim();
      }
      const pics = el.querySelectorAll('.sendbird-thumbnail-message-item-body, .sendbird-multiple-files-image-renderer').length;
      if (!text && pics) text = '[사진]';
      if (!text && from === 's') text = String((el.querySelector('.sendbird-admin-message') || el).textContent || '').replace(/\s+/g, ' ').trim();
      if (!text) continue;
      const msg = { id, at, from, text: text.slice(0, 3000) };
      if (pics) {
        const urls = picUrls(el);
        if (urls.length) msg.images = urls.slice(0, 10);
        else lazy.push({ el, msg });
      }
      messages.push(msg);
    }
    // 화면 밖 사진은 아직 안 불러와져 주소가 없다 — 최근 대화(끝에서 15개 글) 안의 사진만, 4장까지, 모두 합쳐 1.5초 안에 받는다.
    // (옛 사진까지 다 받으려면 방 하나 읽는 데 몇 초씩 걸려 새 고객 글이 늦게 올라온다)
    const recent = new Set(messages.slice(-15));
    const lazyRecent = lazy.filter((it) => recent.has(it.msg)).slice(-4);
    if (lazyRecent.length) {
      const top = conv.querySelector('.sendbird-conversation__messages-padding') || conv;
      const until = Date.now() + 1500;
      for (const it of lazyRecent.reverse()) {
        if (Date.now() >= until) break;
        try {
          it.el.scrollIntoView({ block: 'center' });
        } catch {
          /* 넘어간다 */
        }
        const urls = await waitFor(() => {
          const u = picUrls(it.el);
          return u.length ? u : null;
        }, Math.max(100, Math.min(500, until - Date.now())), 80);
        if (urls) it.msg.images = urls.slice(0, 10);
      }
      // 읽던 자리(맨 아래)로 돌려놓는다
      const last = conv.querySelector('.sendbird-msg-hoc:last-of-type') || top.lastElementChild;
      try {
        if (last) last.scrollIntoView({ block: 'end' });
      } catch {
        /* 넘어간다 */
      }
    }
    const n = roomNotices();
    const order = args?.withOrder === false ? null : await readOrder();
    return { ok: true, room, visible: Boolean(visibleRoom()), hiredOther: n.hired, contract: n.contract, order, messages: messages.slice(-80) };
  }

  function backToList() {
    document.documentElement.classList.remove('cb-open', 'cb-info');
    return { ok: true };
  }

  // ── 실시간 글 (0.8.18) — 미소가 알려 주는 새 글을 방에 들어가지 않고 받는다 ──
  // miso-ws-hook.js(미소 화면 안)가 들은 것을 넘겨받아, 청소비서 화면으로 바로 보내고 최근 200개는 들고 있는다.
  const wsEvents = [];
  window.addEventListener('message', (e) => {
    if (e.source !== window || e.origin !== location.origin) return;
    const m = e.data && e.data.__cbMisoWs;
    if (!m || !m.id || !/^\d{3,}$/.test(String(m.customerId || ''))) return;
    if (wsEvents.some((x) => x.id === String(m.id))) return;
    const ev = {
      id: String(m.id),
      customerId: String(m.customerId),
      from: m.from === 'c' ? 'c' : 'p',
      name: m.name ? String(m.name).slice(0, 40) : null,
      text: String(m.text || '').slice(0, 3000),
      kind: m.kind === 'FILE' ? 'FILE' : 'TEXT',
      images: Array.isArray(m.images) ? m.images.filter((u) => typeof u === 'string' && /^https:\/\/[a-z0-9.-]*sendbird\.com\//i.test(u) && u.length <= 600).slice(0, 10) : [],
      at: Number(m.at) || Date.now(),
      capturedAt: Date.now(),
    };
    wsEvents.push(ev);
    if (wsEvents.length > 200) wsEvents.splice(0, wsEvents.length - 200);
    try {
      chrome.runtime.sendMessage({ kind: 'miso-event', event: { type: 'chat', msg: ev } });
    } catch (err) {
      /* 확장이 다시 깔렸으면 조용히 멈춘다 */
    }
  });


  // ── 로그인(문자 인증) ─────────────────────────────────────────────
  // 미소 로그인 화면: 전화번호 넣기 → 「다음」 → 문자로 온 인증번호 넣기 → 확인.
  // 화면 모양을 정확히 모르므로 보이는 입력칸·단추를 글자로 찾는다. 번호·인증번호는 어디에도 남기지 않는다.
  const shown = (el) => {
    if (!el || !el.isConnected) return false;
    const r = el.getBoundingClientRect();
    const cs = getComputedStyle(el);
    return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none';
  };
  const loginInputs = () => [...document.querySelectorAll('input')].filter((el) => shown(el) && !['hidden', 'checkbox', 'radio', 'submit', 'button'].includes(el.type) && !el.disabled && !el.readOnly);
  const loginButtons = () => [...document.querySelectorAll('button, [role="button"], input[type="submit"]')].filter((el) => shown(el));
  const btnText = (el) => (el.innerText || el.value || el.getAttribute('aria-label') || '').replace(/\s+/g, '');
  function inputHint(el) {
    const id = el.id ? document.querySelector(`label[for="${CSS.escape(el.id)}"]`) : null;
    return [el.placeholder, el.getAttribute('aria-label'), el.name, id ? id.textContent : '', el.closest('label') ? el.closest('label').textContent : ''].filter(Boolean).join(' ').replace(/\s+/g, ' ').trim().slice(0, 60);
  }
  function pressButton(words) {
    const btns = loginButtons();
    for (const w of words) {
      const b = btns.find((x) => btnText(x) === w) || btns.find((x) => btnText(x).includes(w));
      if (b) {
        if (b.disabled || b.getAttribute('aria-disabled') === 'true') return { ok: false, label: btnText(b), disabled: true };
        b.click();
        return { ok: true, label: btnText(b) };
      }
    }
    return { ok: false };
  }
  /** 로그인 화면 모양만 알려 준다(입력칸 설명·단추 글자·안내 글) — 값은 읽지 않는다 */
  function loginPeek() {
    const text = (document.body.innerText || '').replace(/\d{3}-?\d{3,4}-?\d{4}/g, '***').replace(/\s+/g, ' ').trim().slice(0, 400);
    return {
      ok: true,
      loggedIn: loggedIn(),
      page: location.pathname.replace('/partner-web', '') || '/',
      inputs: loginInputs().map((el) => ({ type: el.type, hint: inputHint(el), maxLength: el.maxLength > 0 ? el.maxLength : null, filled: Boolean(el.value) })),
      buttons: loginButtons().map(btnText).filter(Boolean).slice(0, 12),
      text,
    };
  }
  const waitMs = (ms) => new Promise((r) => setTimeout(r, ms));
  // 본인 인증 칸 알아보기 — 칸 설명(placeholder·라벨) 글자로 판단
  const isCodeField = (el) => /인증\s*번호|인증코드|코드|code|otp/i.test(inputHint(el)) || el.autocomplete === 'one-time-code';
  function fieldKind(el) {
    const h = inputHint(el);
    if (isCodeField(el)) return 'code';
    if (/이름|성명|name/i.test(h)) return 'name';
    if (/생년|생일|birth|yyyy|yymmdd/i.test(h)) return 'birth';
    if (el.type === 'tel' || /전화|휴대폰|핸드폰|phone|010/i.test(h)) return 'phone';
    return '';
  }
  function birthFor(el, birth) {
    // 8자리(19860101)를 받는 칸인지 6자리(860101)인지 칸 모양으로 고른다
    const h = inputHint(el);
    const want8 = el.maxLength === 8 || el.maxLength === 10 || /yyyy|8자리/i.test(h);
    const want6 = el.maxLength === 6 || /yymmdd|6자리/i.test(h);
    let b8 = birth;
    if (birth.length === 6) b8 = (Number(birth.slice(0, 2)) > Number(String(new Date().getFullYear()).slice(2)) ? '19' : '20') + birth;
    if (want6) return b8.slice(2);
    if (want8) return b8;
    return birth;
  }
  /**
   * 본인 인증: 이름·생년월일·전화번호를 칸마다 넣고 「인증번호 받기」(없으면 「다음」)를 누른다.
   * 화면이 여러 번 넘어갈 수 있어 최대 4번 되풀이한다. 인증번호 칸이 보이면 멈춘다.
   */
  async function loginPhone(args) {
    if (loggedIn()) return { ok: true, already: true };
    const val = {
      phone: String(args?.phone || '').replace(/\D/g, ''),
      name: String(args?.name || '').trim(),
      birth: String(args?.birth || '').replace(/\D/g, ''),
    };
    if (val.phone.length < 9) return { ok: false, code: 'NO_PHONE', error: '전화번호가 없어요.' };
    const pressed = [];
    for (let step = 0; step < 4; step++) {
      const ins = loginInputs();
      const missing = [];
      let filled = 0;
      for (const el of ins) {
        const k = fieldKind(el);
        if (!k || k === 'code') continue;
        if (!val[k]) {
          missing.push(k);
          continue;
        }
        const v = k === 'birth' ? birthFor(el, val.birth) : val[k];
        if (el.value.replace(/\D/g, '') === v.replace(/\D/g, '') && k !== 'name') continue;
        if (k === 'name' && el.value.trim() === v) continue;
        el.focus();
        setInputValue(el, v);
        el.dispatchEvent(new Event('change', { bubbles: true }));
        el.dispatchEvent(new Event('blur', { bubbles: true }));
        filled++;
        await waitMs(150);
      }
      // 칸 설명이 없는 한 칸짜리 화면 — 첫 화면(전화번호만)
      if (!filled && ins.length === 1 && !fieldKind(ins[0]) && !ins[0].value) {
        setInputValue(ins[0], val.phone);
        filled++;
      }
      if (missing.length) {
        const label = { name: '이름', birth: '생년월일', phone: '전화번호' };
        return { ok: false, code: 'NEED_INFO', error: `미소가 ${[...new Set(missing)].map((m) => label[m]).join('·')}을(를) 물어요. 브랜드별 계정 → 미소에 넣어 주세요.`, peek: loginPeek() };
      }
      await waitMs(400);
      const b = pressButton(['인증번호받기', '인증번호요청', '인증번호발송', '인증요청', '인증하기', '다음', '확인']);
      if (!b.ok) {
        if (pressed.length) break;
        return { ok: false, code: 'NO_BUTTON', error: b.disabled ? `「${b.label}」 단추가 눌리지 않아요(넣은 정보를 확인해 주세요).` : '「다음」 단추를 찾지 못했어요.', peek: loginPeek() };
      }
      pressed.push(b.label);
      await waitMs(1800);
      if (loggedIn()) return { ok: true, pressed, loggedIn: true };
      // 인증번호 칸이 나왔고 「받기」 단추를 이미 눌렀으면 끝
      const codeShown = loginInputs().some(isCodeField);
      if (codeShown && /인증/.test(b.label)) break;
      if (codeShown) {
        // 인증번호 칸은 보이는데 아직 「인증번호 받기」를 안 눌렀을 수 있다
        const again = pressButton(['인증번호받기', '인증번호요청', '인증번호발송', '인증요청']);
        if (again.ok) {
          pressed.push(again.label);
          await waitMs(1200);
        }
        break;
      }
    }
    return { ok: true, pressed, peek: loginPeek() };
  }
  async function loginCode(args) {
    if (loggedIn()) return { ok: true, already: true };
    const code = String(args?.code || '').replace(/\D/g, '');
    if (code.length < 4) return { ok: false, code: 'NO_CODE', error: '인증번호가 없어요.' };
    const ins = loginInputs();
    const el =
      ins.find((x) => /인증|코드|code|otp/i.test(inputHint(x)) || x.autocomplete === 'one-time-code') ||
      ins.find((x) => !x.value && x.type !== 'tel') ||
      ins.find((x) => !x.value) ||
      null;
    // 한 칸에 한 글자씩 받는 모양(칸이 여러 개, 한 글자씩)
    const boxes = ins.filter((x) => x.maxLength === 1);
    if (boxes.length >= code.length) {
      for (let i = 0; i < code.length; i++) {
        boxes[i].focus();
        setInputValue(boxes[i], code[i]);
        await waitMs(60);
      }
    } else if (el) {
      el.focus();
      setInputValue(el, code);
      el.dispatchEvent(new Event('change', { bubbles: true }));
    } else return { ok: false, code: 'NO_FIELD', error: '미소 창에서 인증번호 칸을 찾지 못했어요.', peek: loginPeek() };
    await waitMs(500);
    // 숫자를 다 넣으면 스스로 넘어가는 화면도 있다 — 단추가 있으면 누른다
    let b = { ok: false };
    if (!loggedIn()) b = pressButton(['확인', '인증하기', '인증', '로그인', '시작하기', '다음', '완료']);
    for (let i = 0; i < 16 && !loggedIn(); i++) await waitMs(500);
    return { ok: true, pressed: b.label || null, loggedIn: loggedIn(), peek: loggedIn() ? null : loginPeek() };
  }

  function status() {
    return {
      ok: true,
      chatEvents: wsEvents.slice(-200),
      loggedIn: loggedIn(),
      page: location.pathname.replace('/partner-web', '') || '/',
      // 상담사 눈에 보이는 방만 「열린 방」 (좁은 화면에서 목록으로 나왔으면 없음)
      room: visibleRoom(),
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
        case 'collectList':
          return collectList(msg.args);
        case 'transcript':
          return transcript(msg.args);
        case 'backToList':
          return backToList();
        case 'loginPeek':
          return loginPeek();
        case 'loginPhone':
          return loginPhone(msg.args);
        case 'loginCode':
          return loginCode(msg.args);
        default:
          return { ok: false, code: 'UNKNOWN', error: `모르는 요청: ${msg.cmd}` };
      }
    };
    run().then(sendResponse, (e) => sendResponse({ ok: false, code: 'AGENT_ERROR', error: String(e?.message || e) }));
    return true;
  });
})();
