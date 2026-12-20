// 청소비서 미소 연동 — 미소 창 배치와 요청 전달
const MISO_URL = 'https://miso.kr/partner-web/chat';
const MISO_MATCH = 'https://miso.kr/partner-web/*';
const CRM_MATCH = [
  'https://www.cbiseo.com/*',
  'https://cbiseo.com/*',
  'https://clean-solution-staging.up.railway.app/*',
  'https://www.skcleantec.com/*',
  'https://skcleantec.com/*',
];

async function getStoredWindowId() {
  const v = await chrome.storage.session.get('misoWindowId');
  return typeof v.misoWindowId === 'number' ? v.misoWindowId : null;
}

const AUTOBOT_MISO_WIN = 'autobotMisoWindowId';
async function getAutobotWindowId() {
  const v = await chrome.storage.session.get(AUTOBOT_MISO_WIN);
  return typeof v[AUTOBOT_MISO_WIN] === 'number' ? v[AUTOBOT_MISO_WIN] : null;
}

// 상담사가 마지막으로 만진 미소 탭 — 미소 창이 여러 개 열려 있어도 「보고 있는 그 창」과 이야기한다
async function getActiveMisoTabId() {
  const v = await chrome.storage.session.get('activeMisoTabId');
  return typeof v.activeMisoTabId === 'number' ? v.activeMisoTabId : null;
}

async function findMisoTab() {
  const autobotId = await getAutobotWindowId();
  const activeId = await getActiveMisoTabId();
  if (activeId != null) {
    try {
      const t = await chrome.tabs.get(activeId);
      if (t && t.windowId !== autobotId && (t.url || '').startsWith('https://miso.kr/partner-web')) return t;
    } catch {
      /* 닫힌 탭 */
    }
  }
  const wid = await getStoredWindowId();
  if (wid != null && wid !== autobotId) {
    try {
      const tabs = await chrome.tabs.query({ windowId: wid });
      const t = tabs.find((x) => (x.url || '').startsWith('https://miso.kr/partner-web'));
      if (t) return t;
    } catch {
      /* 창이 닫힘 */
    }
  }
  // 확장이 다시 깔리면 기억해 둔 창 번호가 지워진다 → CRM 옆 미소 창(팝업 창)을 먼저 찾아 다시 기억한다.
  // 오토봇 전용 창과 일반 크롬 탭에 열어 둔 미소는 여기서 고르지 않는다.
  const all = await chrome.tabs.query({ url: MISO_MATCH });
  if (!all.length) return null;
  let popupTab = null;
  for (const t of all) {
    if (t.windowId === autobotId) continue;
    try {
      const w = await chrome.windows.get(t.windowId);
      if (w.type === 'popup') {
        popupTab = t;
        break;
      }
    } catch {
      /* 닫힌 창 */
    }
  }
  const rest = all.filter((t) => t.windowId !== autobotId);
  const pick = popupTab || rest.find((t) => (t.url || '').includes('/partner-web/chat')) || rest[0] || null;
  if (!pick) return null;
  if (popupTab) await chrome.storage.session.set({ misoWindowId: popupTab.windowId });
  return pick;
}

function clampBounds(b) {
  const r = {};
  for (const k of ['left', 'top', 'width', 'height']) {
    const n = Math.round(Number(b?.[k]));
    if (Number.isFinite(n)) r[k] = n;
  }
  if (r.width != null) r.width = Math.max(360, r.width);
  if (r.height != null) r.height = Math.max(480, r.height);
  return r;
}

// ── CRM 창과 미소 창을 한 쌍으로 ─────────────────────
// 다른 프로그램 창을 쓰다가 CRM(또는 미소) 창으로 돌아오면 짝 창도 바로 뒤에 같이 올린다 — 한쪽만 다른 창 뒤에 숨지 않게.
const PAIR_CRM_KEY = 'crmPairWindowId';
let pairBusyUntil = 0;
let lastFocusedWin = chrome.windows.WINDOW_ID_NONE;
async function rememberCrmWindow(id) {
  if (typeof id !== 'number') return;
  const v = await chrome.storage.session.get(PAIR_CRM_KEY);
  if (v[PAIR_CRM_KEY] !== id) await chrome.storage.session.set({ [PAIR_CRM_KEY]: id });
}
async function pairWindowIds() {
  const v = await chrome.storage.session.get(PAIR_CRM_KEY);
  const crm = typeof v[PAIR_CRM_KEY] === 'number' ? v[PAIR_CRM_KEY] : null;
  const other = await getStoredWindowId();
  if (crm == null || other == null || crm === other) return null;
  // CRM 창 앞 탭이 아직 텔레CRM 일 때만
  const [active] = await chrome.tabs.query({ windowId: crm, active: true }).catch(() => []);
  if (!active || !/\/admin\/crm/.test(active.url || '')) return null;
  return { crm, other };
}
/** back 창을 먼저 올리고 front 창을 맨 앞으로 — 둘 다 다른 프로그램 창 위에 */
async function raisePair(front, back) {
  pairBusyUntil = Date.now() + 1000;
  try {
    const bw = await chrome.windows.get(back);
    if (bw.state === 'minimized') return; // 상담사가 일부러 내린 창은 건드리지 않는다
    await chrome.windows.update(back, { focused: true });
    await new Promise((r) => setTimeout(r, 70));
    await chrome.windows.update(front, { focused: true });
  } catch {
    /* 닫힌 창 */
  }
}
chrome.windows.onFocusChanged.addListener(async (winId) => {
  const prev = lastFocusedWin;
  lastFocusedWin = winId;
  if (winId === chrome.windows.WINDOW_ID_NONE || Date.now() < pairBusyUntil) return;
  const pair = await pairWindowIds().catch(() => null);
  if (!pair) return;
  if (winId === pair.crm && prev !== pair.other) await raisePair(pair.crm, pair.other);
  else if (winId === pair.other && prev !== pair.crm) await raisePair(pair.other, pair.crm);
});

async function placeMisoWindow(args) {
  const bounds = clampBounds(args?.bounds);
  const focused = Boolean(args?.focus);
  const remember = async (winId, tabId) => {
    await chrome.storage.session.set({ misoWindowId: winId, ...(tabId != null ? { activeMisoTabId: tabId } : {}) });
  };
  // 1) 이미 있는 미소 창을 쓴다 — 새 창을 또 만들지 않는다(중복 방지)
  const all = await chrome.tabs.query({ url: MISO_MATCH });
  const withWin = [];
  for (const t of all) {
    try {
      withWin.push({ t, w: await chrome.windows.get(t.windowId) });
    } catch {
      /* 닫힌 창 */
    }
  }
  const stored = await getStoredWindowId();
  const autobotId = await getAutobotWindowId();
  const popups = withWin.filter((x) => x.w.type === 'popup' && x.w.id !== autobotId);
  const keep = popups.find((x) => x.w.id === stored) || popups[0] || null;
  if (keep) {
    // 미소 팝업 창이 여러 개면 하나만 남기고 닫는다
    for (const x of popups) if (x !== keep) chrome.windows.remove(x.w.id).catch(() => {});
    await chrome.windows.update(keep.w.id, { ...bounds, state: 'normal', focused });
    await remember(keep.w.id, keep.t.id);
    return { ok: true, created: false };
  }
  // 2) 일반 크롬 탭에 미소가 떠 있으면 그 탭을 독립 창으로 옮긴다
  const inTab =
    withWin.find((x) => x.w.id !== autobotId && (x.t.url || '').includes('/partner-web/chat')) ||
    withWin.find((x) => x.w.id !== autobotId) ||
    null;
  if (inTab && inTab.t.id != null) {
    const w = await chrome.windows.create({ tabId: inTab.t.id, type: 'popup', focused, ...bounds });
    await remember(w.id, inTab.t.id);
    return { ok: true, created: false, moved: true };
  }
  // 3) 없으면 새 독립 창
  const w = await chrome.windows.create({ url: MISO_URL, type: 'popup', focused, ...bounds });
  const [t] = await chrome.tabs.query({ windowId: w.id });
  await remember(w.id, t && t.id != null ? t.id : null);
  return { ok: true, created: true };
}

async function forwardToMiso(cmd, args) {
  const tab = await findMisoTab();
  if (!tab || tab.id == null) {
    return { ok: false, code: 'NO_MISO_WINDOW', error: '미소 창이 없습니다. 「미소 연동」을 다시 눌러 주세요.' };
  }
  try {
    const res = await chrome.tabs.sendMessage(tab.id, { kind: 'cmd', cmd, args });
    return res || { ok: false, code: 'NO_RESPONSE', error: '미소 창이 대답하지 않습니다. 미소 창을 새로고침해 주세요.' };
  } catch {
    // 확장이 새로 깔리거나 업데이트되면 열려 있던 미소 창과 연결이 끊긴다 → 미소 창을 한 번 새로 읽고 다시 시도
    if (tab.status === 'complete' && (await reloadAndWait(tab.id))) {
      try {
        const res = await chrome.tabs.sendMessage(tab.id, { kind: 'cmd', cmd, args });
        if (res) return res;
      } catch {
        /* 아래 안내 */
      }
    }
    return { ok: false, code: 'MISO_NOT_READY', error: '미소 창이 아직 준비되지 않았습니다. 잠시 뒤 다시 눌러 주세요.' };
  }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const reloading = new Map();
function reloadAndWait(tabId) {
  if (reloading.has(tabId)) return reloading.get(tabId);
  const p = (async () => {
    try {
      await chrome.tabs.reload(tabId);
    } catch {
      return false;
    }
    for (let i = 0; i < 40; i++) {
      await sleep(300);
      try {
        const r = await chrome.tabs.sendMessage(tabId, { kind: 'cmd', cmd: 'status', args: null });
        if (r) return true;
      } catch {
        /* 아직 */
      }
    }
    return false;
  })().finally(() => reloading.delete(tabId));
  reloading.set(tabId, p);
  return p;
}

// 확장이 업데이트되면(웹 스토어 자동 업데이트 포함) 열려 있던 미소 창을 새로 읽어 다시 이어 준다
// 0.8.8: 미소 창에서 「새로고침」·「업데이트」를 누르면 열려 있는 텔레CRM 탭도 같이 새로 읽는다
// (적던 접수는 CRM 이 「이어서 쓰기」로 남겨 두고, 저장 안 한 내용이 있으면 크롬이 떠날지 먼저 묻는다)
chrome.runtime.onInstalled.addListener(async (details) => {
  try {
    const tabs = await chrome.tabs.query({ url: MISO_MATCH });
    for (const t of tabs) if (t.id != null) chrome.tabs.reload(t.id).catch(() => {});
  } catch {
    /* ignore */
  }
  if (!details || details.reason !== 'update') return;
  try {
    const crmTabs = await chrome.tabs.query({ url: CRM_MATCH });
    for (const t of crmTabs) {
      if (t.id == null || !/\/(admin\/)?crm(\/|\?|$)/.test(t.url || '')) continue;
      chrome.tabs.reload(t.id).catch(() => {});
    }
  } catch {
    /* ignore */
  }
});


// 미소로 보낼 사진을 받아 온다 — 청소비서 사진 저장소 주소만
const IMAGE_HOSTS = [/\.r2\.dev$/, /^res\.cloudinary\.com$/, /(^|\.)cbiseo\.com$/, /(^|\.)skcleantec\.com$/, /^clean-solution-staging\.up\.railway\.app$/];
async function fetchImage(args) {
  let u;
  try {
    u = new URL(String(args?.url || ''));
  } catch {
    return { ok: false, code: 'BAD_URL', error: '사진 주소가 올바르지 않습니다.' };
  }
  if (u.protocol !== 'https:' || !IMAGE_HOSTS.some((re) => re.test(u.hostname))) {
    return { ok: false, code: 'HOST_NOT_ALLOWED', error: '청소비서에 올린 사진만 보낼 수 있습니다.' };
  }
  const res = await fetch(u.toString(), { credentials: 'omit' });
  if (!res.ok) return { ok: false, code: 'FETCH_FAILED', error: `사진을 불러오지 못했습니다. (${res.status})` };
  const buf = new Uint8Array(await res.arrayBuffer());
  if (buf.length > 15 * 1024 * 1024) return { ok: false, code: 'TOO_BIG', error: '사진이 너무 큽니다(15MB 넘음).' };
  let bin = '';
  for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode.apply(null, buf.subarray(i, i + 0x8000));
  const mime = res.headers.get('content-type') || 'image/jpeg';
  return { ok: true, base64: btoa(bin), mime };
}

async function handle(msg) {
  const version = chrome.runtime.getManifest().version;
  // 방을 열거나 글을 보내는 등 「일하는 중」 표시 — 그동안에는 스스로 다시 읽지 않는다
  if (!['ping', 'status', 'list', 'listSnapshot', 'setRole', 'updateStatus'].includes(msg.cmd)) lastWorkAt = Date.now();
  switch (msg.cmd) {
    case 'ping': {
      const tab = await findMisoTab();
      return { ok: true, version, misoOpen: Boolean(tab) };
    }
    case 'setRole':
      // AI 상담봇이 이 미소 창을 쓰는 동안 창 맨 위에 「상담봇」을 붙인다(봇이 1분마다 다시 알린다 — 3분 넘게 소식이 없으면 떼어진다)
      await chrome.storage.local.set({ cbBotRole: msg.args && msg.args.role === 'bot' ? { at: Date.now() } : null });
      return { ok: true, version };
    case 'place': {
      const r = await placeMisoWindow(msg.args);
      // 미소 창을 새로 띄우거나 옮기면 윈도우가 다른 크롬 창을 앞으로 올릴 때가 있다 — CRM 창을 다시 앞으로
      if (!(msg.args && msg.args.focus) && msg.fromWindowId != null) {
        // 미소 창을 다른 프로그램 창 위로 올리고 CRM 창을 맨 앞으로(둘 다 보이게)
        await rememberCrmWindow(msg.fromWindowId);
        await new Promise((r2) => setTimeout(r2, 150));
        const mw = await getStoredWindowId();
        if (mw != null && mw !== msg.fromWindowId) await raisePair(msg.fromWindowId, mw);
        else await chrome.windows.update(msg.fromWindowId, { focused: true }).catch(() => {});
      }
      return r;
    }
    case 'fetchImage':
      return fetchImage(msg.args);
    case 'show': {
      const tab = await findMisoTab();
      if (!tab) return placeMisoWindow({ ...(msg.args || {}), focus: true });
      await chrome.windows.update(tab.windowId, { focused: true, state: 'normal' });
      return { ok: true };
    }
    case 'selfUpdate': {
      // 폴더로 깐 확장은 (도우미가 있으면) 새 파일을 바로 받은 뒤 다시 읽고, 웹 스토어 확장은 새 버전이 있으면 받아서 다시 시작
      const fromStore = Boolean(chrome.runtime.getManifest().update_url);
      if (!fromStore) await nativeUpdate(true);
      if (fromStore) {
        const r = await new Promise((resolve) => {
          try {
            chrome.runtime.requestUpdateCheck((status, details) => resolve({ status, details }));
          } catch (e) {
            resolve({ status: 'error' });
          }
        });
        if (r.status !== 'update_available') return { ok: true, reloading: false, status: r.status, version };
      }
      setTimeout(() => chrome.runtime.reload(), 150);
      return { ok: true, reloading: true, version };
    }
    case 'updateStatus': {
      // 새 버전 받기 점검용 (키·고객 정보 없음)
      const v = await chrome.storage.session.get(['cbRemoteLast', 'cbNativeLast', 'cbNativeFailAt']);
      const u = (await chrome.storage.local.get('cbExtUpdate')).cbExtUpdate || null;
      return { ok: true, version, id: chrome.runtime.id, remote: v.cbRemoteLast || null, native: v.cbNativeLast || null, failAt: v.cbNativeFailAt || null, pending: u };
    }
    case 'setBadges': {
      // 청소비서 저장 상태(B) — { 고객번호: { label, tone } } 를 미소 창이 읽는 저장소에 둔다
      const map = msg.args && typeof msg.args.badges === 'object' ? msg.args.badges : {};
      const clean = {};
      for (const [id, b] of Object.entries(map)) {
        if (!/^\d{5,10}$/.test(id) || !b || (typeof b.label !== 'string' && !b.phone)) continue;
        clean[id] = {
          label: typeof b.label === 'string' ? b.label.slice(0, 12) : '',
          tone: typeof b.tone === 'string' ? b.tone : 'crm',
          phone: Boolean(b.phone),
        };
      }
      const cur = (await chrome.storage.local.get('cbMisoCrmBadges')).cbMisoCrmBadges || {};
      const next = msg.args && msg.args.replace ? clean : { ...cur, ...clean };
      const ids = Object.keys(next);
      if (ids.length > 3000) for (const id of ids.slice(0, ids.length - 3000)) delete next[id];
      await chrome.storage.local.set({ cbMisoCrmBadges: next });
      return { ok: true, count: Object.keys(clean).length };
    }
    default:
      return forwardToMiso(msg.cmd, msg.args);
  }
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (!msg) return false;
  if (msg.kind === 'req') {
    // 미소 창을 띄운 뒤 CRM 창을 다시 앞으로 — 다른 크롬 창이 앞에 뜨지 않게
    if (sender && sender.tab && sender.tab.windowId != null) {
      msg.fromWindowId = sender.tab.windowId;
      if (/\/admin\/crm/.test(sender.tab.url || '')) rememberCrmWindow(sender.tab.windowId).catch(() => {});
    }
    handle(msg).then(sendResponse, (e) => sendResponse({ ok: false, code: 'EXT_ERROR', error: String(e?.message || e) }));
    return true;
  }
  if (msg.kind === 'whoami') {
    // 이 미소 화면이 CRM·상담봇이 쓰는 그 미소 창인지(오토봇 전용 창·일반 탭이 아닌지)
    findMisoTab().then((t) => sendResponse({ mine: Boolean(t && sender && sender.tab && t.id === sender.tab.id) }), () => sendResponse({ mine: false }));
    return true;
  }
  if (msg.kind === 'marks-post') {
    // 미소 방에서 읽은 딱지 → 오토봇 서버 (연결 키가 있을 때만, 같은 내용은 한 번만)
    pushMark(msg.item).then(() => sendResponse({ ok: true }), () => sendResponse({ ok: true }));
    return true;
  }
  if (msg.kind === 'marks-autolink') {
    // 오토봇 화면에서만 온다 (manifest 의 autobot-link.js)
    const url = sender && sender.url ? sender.url : '';
    if (!/^https:\/\/auto\.skcleantec\.com\/miso-alimtalk/.test(url)) {
      sendResponse({ ok: false });
      return false;
    }
    autoLink(msg.key).then(sendResponse, () => sendResponse({ ok: false }));
    return true;
  }
  if (msg.kind === 'marks-link') {
    // 설정 화면: 연결 키 저장·확인 (키 글자는 돌려주지 않는다)
    linkCheck(msg.save).then(sendResponse, () => sendResponse({ ok: false, reason: 'error' }));
    return true;
  }
  if (msg.kind === 'autobot-open-room') {
    const url = sender && sender.url ? sender.url : '';
    const cid = String(msg.cid ?? '').trim();
    const fromAutobot = /^https:\/\/auto\.skcleantec\.com\/(inbox|miso-alimtalk)/.test(url);
    const windowOnly = cid === '';
    if (!fromAutobot || (!windowOnly && !/^\d{5,10}$/.test(cid))) {
      sendResponse({ ok: false });
      return false;
    }
    sendResponse({ ok: true });
    if (windowOnly) void ensureAutobotMisoWindow().catch(() => {});
    else void openAutobotMisoRoom(cid);
    return false;
  }
  if (msg.kind === 'touch') {
    // 상담사가 이 미소 탭을 만졌다 → 이 탭이 「지금 일하는 미소 창」
    // 오토봇 전용 창을 만져도 CRM 미소 창은 바꾸지 않는다.
    const tabId = sender && sender.tab ? sender.tab.id : null;
    if (tabId != null) {
      getAutobotWindowId().then((autobotId) => {
        if (sender.tab && sender.tab.windowId === autobotId) {
          sendResponse({ ok: true, changed: false });
          return;
        }
        getActiveMisoTabId().then((cur) => {
          if (cur !== tabId) chrome.storage.session.set({ activeMisoTabId: tabId });
          sendResponse({ ok: true, changed: cur !== tabId });
        });
      });
      return true;
    }
    return false;
  }
  if (msg.kind === 'miso-event') {
    // 미소 창 → 열려 있는 CRM 화면들로 전달. 미소 탭이 여러 개면 「지금 일하는 창」의 신호만.
    const fromTab = sender && sender.tab ? sender.tab.id : null;
    (async () => {
      if (fromTab != null && sender.tab && sender.tab.windowId === (await getAutobotWindowId())) return;
      const active = await findMisoTab();
      if (active && fromTab != null && active.id !== fromTab) return;
      const tabs = await chrome.tabs.query({ url: CRM_MATCH });
      for (const t of tabs) {
        if (t.id != null) chrome.tabs.sendMessage(t.id, { kind: 'event', event: msg.event }).catch(() => {});
      }
    })();
    return false;
  }
  return false;
});

// ── 주소로 미소 방 열기 (0.8.2) ─────────────────────────
// 오토봇 텔레그램 「미소」 버튼 = 새 탭 /crm?miso=고객번호.
// 이미 열린 텔레CRM 탭이 있으면: 그 탭을 앞으로 → 미소 창에서 그 방을 연다 → 새 탭은 닫는다(크롬이 직접 닫으므로 막히지 않음).
// 열린 텔레CRM 이 없으면 새 탭을 그대로 두고, CRM 화면이 직접 연다.
const LINK_HOSTS = ['www.cbiseo.com', 'cbiseo.com', 'clean-solution-staging.up.railway.app', 'www.skcleantec.com', 'skcleantec.com'];
const linkHandled = new Map(); // tabId → 처리 시각 (같은 탭 두 번 처리 방지)

function misoLinkId(url) {
  try {
    const u = new URL(url);
    if (!LINK_HOSTS.includes(u.hostname)) return null;
    if (!/^\/(crm|admin\/crm)\/?$/.test(u.pathname)) return null;
    const id = (u.searchParams.get('miso') || '').replace(/\D/g, '');
    return /^\d{5,10}$/.test(id) ? id : null;
  } catch {
    return null;
  }
}

async function handleMisoLink(tabId, url) {
  const id = misoLinkId(url);
  if (!id) return;
  const last = linkHandled.get(tabId);
  if (last && Date.now() - last < 15000) return;
  linkHandled.set(tabId, Date.now());
  const tabs = await chrome.tabs.query({ url: CRM_MATCH });
  const crm = tabs
    .filter((t) => t.id !== tabId && t.id != null && /\/admin\/crm/.test(t.url || '') && !misoLinkId(t.url || ''))
    .sort((a, b) => (b.lastAccessed || 0) - (a.lastAccessed || 0))[0];
  if (!crm) return; // 열린 텔레CRM 이 없음 → 새 탭이 직접 처리
  await chrome.tabs.remove(tabId).catch(() => {});
  await chrome.tabs.update(crm.id, { active: true }).catch(() => {});
  await chrome.windows.update(crm.windowId, { focused: true }).catch(() => {});
  const res = await forwardToMiso('openRoom', { customerId: id });
  const miso = await findMisoTab();
  if (miso && miso.windowId != null) await chrome.windows.update(miso.windowId, { focused: true, state: 'normal' }).catch(() => {});
  if (!res || !res.ok) {
    chrome.tabs
      .sendMessage(crm.id, { kind: 'event', event: { type: 'link-open-failed', customerId: id, error: (res && res.error) || '미소 창에서 방을 열지 못했습니다.' } })
      .catch(() => {});
  }
}

chrome.tabs.onUpdated.addListener((tabId, info, tab) => {
  const url = info.url || (info.status === 'loading' ? tab.url : null);
  if (url) void handleMisoLink(tabId, url);
});
chrome.tabs.onRemoved.addListener((tabId) => linkHandled.delete(tabId));

chrome.windows.onRemoved.addListener(async (id) => {
  if ((await getStoredWindowId()) === id) await chrome.storage.session.remove('misoWindowId');
  if ((await getAutobotWindowId()) === id) await chrome.storage.session.remove(AUTOBOT_MISO_WIN);
});

// 오토봇 「메시지 현황」의 미소 채팅방 — CRM 미소 창과 다른 팝업 하나에서만 연다.
async function autobotMisoBounds() {
  const crmId = await getStoredWindowId();
  if (crmId != null) {
    try {
      const w = await chrome.windows.get(crmId);
      if (w && w.type === 'popup' && w.width && w.height) {
        return {
          left: Math.max(0, (w.left || 0) - 48),
          top: (w.top || 0) + 36,
          width: w.width,
          height: w.height,
        };
      }
    } catch {
      /* CRM 미소 창이 없으면 아래 기본 크기 */
    }
  }
  let cur = null;
  try {
    cur = await chrome.windows.getCurrent();
  } catch {
    cur = null;
  }
  const width = 480;
  const height = Math.max(480, (cur && cur.height) || 800);
  const left = Math.max(0, ((cur && cur.left) || 0) + ((cur && cur.width) || 1280) - width - 48);
  const top = ((cur && cur.top) || 0) + 36;
  return { left, top, width, height };
}

async function ensureAutobotMisoWindow() {
  const id = await getAutobotWindowId();
  if (id != null) {
    try {
      const w = await chrome.windows.get(id, { populate: true });
      const tab = (w.tabs || []).find((t) => (t.url || '').startsWith('https://miso.kr/partner-web'));
      if (w.type === 'popup' && tab && tab.id != null) {
        await chrome.windows.update(id, { focused: true, state: 'normal' });
        return { tab, created: false };
      }
    } catch {
      /* 닫힌 창 */
    }
    await chrome.storage.session.remove(AUTOBOT_MISO_WIN);
  }
  const bounds = await autobotMisoBounds();
  const w = await chrome.windows.create({ url: MISO_URL, type: 'popup', focused: true, ...bounds });
  await chrome.storage.session.set({ [AUTOBOT_MISO_WIN]: w.id });
  const [tab] = await chrome.tabs.query({ windowId: w.id });
  return { tab: tab || null, created: true };
}

async function autobotCmd(tabId, cmd, args) {
  try {
    return await chrome.tabs.sendMessage(tabId, { kind: 'cmd', cmd, args });
  } catch {
    return null;
  }
}

async function openAutobotMisoRoom(cid) {
  let ensured;
  try {
    ensured = await ensureAutobotMisoWindow();
  } catch {
    return;
  }
  const tab = ensured && ensured.tab;
  if (!tab || tab.id == null) return;
  if (ensured.created) {
    let ready = false;
    for (let i = 0; i < 40 && !ready; i++) {
      ready = Boolean(await autobotCmd(tab.id, 'status', null));
      if (!ready) await sleep(300);
    }
    if (!ready) return;
  }
  await autobotCmd(tab.id, 'backToList', null);
  await autobotCmd(tab.id, 'openRoom', { customerId: cid });
}


// ── 새 버전 알아채기 (0.5.3) ─────────────────────────────
// - 웹 스토어 확장: 크롬이 새 버전을 받아 두면 onUpdateAvailable 이 온다 + 1시간마다 확인 요청
// - 폴더 확장(개발용): 폴더의 manifest.json 버전이 지금 도는 버전과 다르면
// 알게 된 새 버전은 storage.local 'cbExtUpdate' 에 두고, 미소 창 위쪽 줄이 「업데이트」로 바뀐다.
async function setUpdate(latest) {
  const running = chrome.runtime.getManifest().version;
  const next = latest && latest !== running ? { latest, running, at: Date.now() } : null;
  const cur = (await chrome.storage.local.get('cbExtUpdate')).cbExtUpdate || null;
  if (JSON.stringify(cur && { latest: cur.latest, running: cur.running }) === JSON.stringify(next && { latest: next.latest, running: next.running })) return;
  await chrome.storage.local.set({ cbExtUpdate: next });
}
chrome.runtime.onUpdateAvailable.addListener((details) => {
  void setUpdate(details && details.version);
});
// AI 상담봇 전용 컴퓨터에는 「업데이트」를 눌러 줄 사람이 없다 — 새 판이 폴더에 받아져 있고, 상담봇이 이 창을 쓰는 중이며(cbBotRole),
// 방을 열거나 글을 보내는 일이 30초 넘게 없을 때 스스로 다시 읽는다. 사람이 쓰는 PC(상담봇 표시 없음)는 지금처럼 「업데이트」를 눌러야 바뀐다.
let lastWorkAt = 0;
let autoApplying = false;
async function autoApplyOnBotPc(diskVersion) {
  if (autoApplying || !diskVersion || chrome.runtime.getManifest().update_url) return;
  if (verNum(diskVersion) <= verNum(chrome.runtime.getManifest().version)) return;
  if (Date.now() - lastWorkAt < 30000) return;
  const v = await chrome.storage.local.get('cbBotRole');
  if (!v.cbBotRole || Date.now() - (Number(v.cbBotRole.at) || 0) > 3 * 60 * 1000) return;
  autoApplying = true;
  setTimeout(() => chrome.runtime.reload(), 150);
}
async function checkFolderVersion() {
  if (chrome.runtime.getManifest().update_url) return; // 스토어 확장
  try {
    const res = await fetch(chrome.runtime.getURL('manifest.json'), { cache: 'no-store' });
    const m = await res.json();
    await setUpdate(m && m.version);
    await autoApplyOnBotPc(m && m.version);
  } catch (e) {
    /* ignore */
  }
}
function checkStore() {
  if (!chrome.runtime.getManifest().update_url) return;
  try {
    chrome.runtime.requestUpdateCheck((status, details) => {
      if (status === 'update_available') void setUpdate(details && details.version);
    });
  } catch (e) {
    /* 너무 자주 물으면 크롬이 막는다 — 다음에 */
  }
}
chrome.runtime.onInstalled.addListener(() => void setUpdate(null));
chrome.alarms?.create?.('cbExtUpdate', { periodInMinutes: 60 });
chrome.alarms?.onAlarm?.addListener((a) => {
  if (a.name === 'cbExtUpdate') checkStore();
  if (a.name === 'cbFolderVer') void checkFolderVersion();
});
// 폴더 확장: 업데이트 도우미(10분마다)가 폴더를 바꾸면 1분 안에 「업데이트」가 뜨게
if (!chrome.runtime.getManifest().update_url) chrome.alarms?.create?.('cbFolderVer', { periodInMinutes: 1 });
// 서비스 워커가 깨어 있을 때 폴더 버전은 자주 본다(가벼움)
setInterval(checkFolderVersion, 15000);
void checkFolderVersion();


// ── 오토봇 서버 딱지 (0.7.0) ─────────────────────────────
// 미소재접촉·미소견적접촉(오토봇)과 이 확장이 같은 고객 딱지를 쓴다.
// - 읽기: 켜질 때 + 1분마다 → storage.local 'cbMisoServerMarks' (미소 창이 그 값으로 딱지를 그림)
// - 쓰기: 미소 방에서 읽은 다른업체고용·계약확정·끝난 주문 상태
// - 연결 키(storage.local 'cbMisoLinkKey')가 없거나 서버가 응답하지 않으면 조용히 이 PC 기억만 쓴다.
// - 키·고객 이름은 콘솔·화면에 찍지 않는다.
const MARKS_URL = 'https://auto.skcleantec.com/api/v1/ext/miso/marks';
const LINK_KEY = 'cbMisoLinkKey';
const SERVER_MARKS = 'cbMisoServerMarks';
const MARKS_SENT = 'cbMisoMarksSent';
const MARK_KINDS = new Set(['hired', 'contract', 'closed']);

async function linkKey() {
  const v = await chrome.storage.local.get(LINK_KEY);
  const k = v && typeof v[LINK_KEY] === 'string' ? v[LINK_KEY].trim() : '';
  return k || null;
}

function cleanMarks(raw) {
  const out = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const [id, m] of Object.entries(raw)) {
    if (!/^\d{5,10}$/.test(id) || !m) continue;
    // 0.8.3: 오토봇 「전화 가능 고객 스캔」으로 번호를 본 고객은 phone:true (또는 kind 'phone') → 📞
    const phone = m.phone === true || m.kind === 'phone';
    const kind = MARK_KINDS.has(m.kind) ? m.kind : '';
    if (!kind && !phone) continue;
    out[id] = { kind, word: typeof m.word === 'string' ? m.word.slice(0, 12) : '', at: Number(m.at) || 0, phone };
  }
  return out;
}

// 돌려줌: { ok, count } / { ok:false, reason:'nokey'|'auth'|'network' }
// 연결 상태 (미소 창 위쪽 줄이 읽음): { state: 'ok'|'nokey'|'broken', at, count }
const LINK_STATE = 'cbMarksLink';
async function setLinkState(state, count) {
  const cur = (await chrome.storage.local.get(LINK_STATE))[LINK_STATE] || {};
  if (cur.state === state && (count == null || cur.count === count)) return;
  await chrome.storage.local.set({ [LINK_STATE]: { state, at: Date.now(), count: count == null ? cur.count || 0 : count } });
}
async function pullMarks() {
  const r = await pullMarksRaw();
  if (r.ok) {
    await setLinkState('ok', r.count);
    await chrome.storage.session.set({ cbMarksKeyRejected: false });
  } else await setLinkState(r.reason === 'nokey' ? 'nokey' : 'broken');
  return r;
}
async function pullMarksRaw() {
  const key = await linkKey();
  if (!key) {
    if (!extKeyBusy) void requestExtKeyFromCrm(false);
    return { ok: false, reason: 'nokey' };
  }
  try {
    const res = await fetch(MARKS_URL, { headers: { 'X-Miso-Ext-Key': key }, cache: 'no-store' });
    if (res.status === 401 || res.status === 403) {
      await chrome.storage.session.set({ cbMarksKeyRejected: true });
      if (!extKeyBusy) void requestExtKeyFromCrm(false);
      return { ok: false, reason: 'auth' };
    }
    if (!res.ok) return { ok: false, reason: 'network' };
    const j = await res.json();
    if (!j || j.ok !== true) return { ok: false, reason: 'network' };
    const marks = cleanMarks(j.marks);
    await chrome.storage.local.set({ [SERVER_MARKS]: marks });
    await dropStoredPhones(marks);
    return { ok: true, count: Object.keys(marks).length };
  } catch (e) {
    return { ok: false, reason: 'network' };
  }
}

// 연결 직후 한 번: 이 PC에 모아 둔 옛 딱지(다른업체고용·계약확정·끝난 주문)를 200건씩 올린다
const BULK_DONE = 'cbMarksBulkDone';
async function uploadLocalNotes() {
  const key = await linkKey();
  if (!key) return { ok: false };
  const done = (await chrome.storage.local.get(BULK_DONE))[BULK_DONE];
  if (done) return { ok: true, skipped: true };
  const notes = (await chrome.storage.local.get('cbMisoNotes')).cbMisoNotes || {};
  const items = [];
  for (const [id, n] of Object.entries(notes)) {
    if (!/^\d{5,10}$/.test(id) || !n) continue;
    const it = { id, name: '', hired: n.hired === true, contract: n.contract === true };
    if (typeof n.closed === 'string' && n.closed) it.word = n.closed.slice(0, 12);
    if (it.hired || it.contract || it.word) items.push(it);
  }
  const sent = (await chrome.storage.local.get(MARKS_SENT))[MARKS_SENT] || {};
  for (let i = 0; i < items.length; i += 200) {
    const chunk = items.slice(i, i + 200);
    try {
      const res = await fetch(MARKS_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Miso-Ext-Key': key },
        body: JSON.stringify({ items: chunk }),
      });
      if (res.status === 401 || res.status === 403) {
        await setLinkState('broken');
        return { ok: false };
      }
      if (!res.ok) return { ok: false }; // 다음 받기 때 다시
    } catch (e) {
      return { ok: false };
    }
    for (const it of chunk) sent[it.id] = [it.hired ? 1 : 0, it.contract ? 1 : 0, 'word' in it ? it.word : '~'].join('|');
  }
  await chrome.storage.local.set({ [BULK_DONE]: Date.now(), [MARKS_SENT]: trimMap(sent) });
  return { ok: true, count: items.length };
}
// 받기 + (처음이면) 옛 딱지 올리기 + 다시 받기
async function syncMarks() {
  const r = await pullMarks();
  if (!r.ok) return r;
  const done = (await chrome.storage.local.get(BULK_DONE))[BULK_DONE];
  if (done) return r;
  const u = await uploadLocalNotes();
  if (u.ok && !u.skipped && u.count) return pullMarks();
  return r;
}

let pushChain = Promise.resolve();
function pushMark(raw) {
  pushChain = pushChain.then(() => pushMarkNow(raw)).catch(() => {});
  return pushChain;
}
async function pushMarkNow(raw) {
  if (!raw || !/^\d{5,10}$/.test(String(raw.id || ''))) return;
  const key = await linkKey();
  if (!key) return;
  const id = String(raw.id);
  const item = {
    id,
    name: typeof raw.name === 'string' ? raw.name.slice(0, 20) : '',
    hired: raw.hired === true,
    contract: raw.contract === true,
  };
  if (typeof raw.word === 'string') item.word = raw.word.slice(0, 12);
  if (raw.phone === true) item.phone = true;
  else if (raw.phone === false) item.phone = false;
  if (typeof raw.date === 'string' && (raw.date === '' || /^\d{4}-\d{2}-\d{2}$/.test(raw.date))) item.date = raw.date;
  const hasDate = typeof item.date === 'string';
  const clearingPhone = item.phone === false;
  if (!item.hired && !item.contract && !('word' in item) && item.phone !== true && !clearingPhone && !hasDate) return;
  const phoneSig = item.phone === true ? 1 : clearingPhone ? 0 : '~';
  const sig = [item.hired ? 1 : 0, item.contract ? 1 : 0, 'word' in item ? item.word : '~', phoneSig, hasDate ? item.date : '~'].join('|');
  const sent = (await chrome.storage.local.get(MARKS_SENT))[MARKS_SENT] || {};
  // 서버에 이미 같은 딱지가 있으면 보내지 않는다
  const server = (await chrome.storage.local.get(SERVER_MARKS))[SERVER_MARKS] || {};
  const cur = server[id];
  const serverHasPhone = Boolean(cur && (cur.phone === true || cur.kind === 'phone'));
  // 번호 없음을 이미 올려 둔 뒤 서버에 수화기가 다시 생기면 한 번은 더 뺀다
  if (sent[id] === sig && !(clearingPhone && serverHasPhone)) return;
  const phoneKnown = item.phone !== true || serverHasPhone;
  const onlyPhone = !item.hired && !item.contract && !('word' in item) && !hasDate;
  const dateSame = !hasDate || (cur && cur.date === item.date);
  const same =
    cur &&
    phoneKnown &&
    dateSame &&
    ((onlyPhone && !clearingPhone && cur.phone === true) ||
      (item.hired && cur.kind === 'hired' && !clearingPhone) ||
      (!item.hired && item.contract && cur.kind === 'contract' && !('word' in item) && !clearingPhone) ||
      (!item.hired && !item.contract && cur.kind === 'closed' && item.word === cur.word && !clearingPhone));
  const nothingNew = !clearingPhone && !item.phone && !item.hired && !item.contract && item.word === '' && !hasDate && (!cur || cur.kind !== 'closed');
  // 번호 있음만 알리는 건인데 서버에 이미 다른 딱지가 있으면 보내지 않는다(그 딱지를 지우는 것으로 읽히지 않게)
  const phoneOnlyOverMark = onlyPhone && !clearingPhone && cur && MARK_KINDS.has(cur.kind);
  // 서버에 수화기가 없으면 phone:false 는 다시 올리지 않는다
  if (clearingPhone && !serverHasPhone) {
    sent[id] = sig;
    await chrome.storage.local.set({ [MARKS_SENT]: trimMap(sent) });
    return;
  }
  if (same || nothingNew || phoneOnlyOverMark) {
    sent[id] = sig;
    await chrome.storage.local.set({ [MARKS_SENT]: trimMap(sent) });
    return;
  }
  try {
    const res = await fetch(MARKS_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Miso-Ext-Key': key },
      body: JSON.stringify({ items: [item] }),
    });
    if (res.status === 401 || res.status === 403) await setLinkState('broken');
    if (!res.ok) return; // 401·서버 문제 → 다음에 다시
  } catch (e) {
    return;
  }
  sent[id] = sig;
  // 서버 결과를 기다리지 않고 이 PC 사본에도 바로 반영 (우선순위: hired > contract > closed)
  const next = { ...server };
  const now = Date.now();
  if (item.hired) next[id] = { kind: 'hired', word: '', at: now };
  else if (item.contract && !(cur && cur.kind === 'hired')) next[id] = { kind: 'contract', word: '', at: now };
  else if ('word' in item && !(cur && (cur.kind === 'hired' || cur.kind === 'contract'))) {
    if (item.word) next[id] = { kind: 'closed', word: item.word, at: now };
    else delete next[id];
  }
  if (hasDate) {
    const row = next[id] || { kind: '', word: '', at: now };
    if (item.date) next[id] = { ...row, date: item.date };
    else if (next[id]) {
      const rest = { ...next[id] };
      delete rest.date;
      next[id] = rest;
    }
  }
  if (item.phone === true) {
    const row = next[id] || { kind: '', word: '', at: now };
    next[id] = { ...row, phone: true };
  } else if (clearingPhone && next[id]) {
    const row = next[id];
    const kind = row.kind && row.kind !== 'phone' ? row.kind : '';
    if (kind) next[id] = { ...row, kind, phone: false };
    else delete next[id];
  }
  await chrome.storage.local.set({ [MARKS_SENT]: trimMap(sent), [SERVER_MARKS]: next });
}
async function dropStoredPhones(marks) {
  const notes = (await chrome.storage.local.get('cbMisoNotes')).cbMisoNotes || {};
  let changed = false;
  for (const id of Object.keys(notes)) {
    const cur = notes[id];
    if (!cur || cur.phone !== true) continue;
    const s = marks[id];
    if (s && (s.phone === true || s.kind === 'phone')) continue;
    notes[id] = { ...cur, phone: false };
    changed = true;
  }
  if (changed) await chrome.storage.local.set({ cbMisoNotes: notes });
}
function trimMap(m) {
  const ids = Object.keys(m);
  if (ids.length > 3000) for (const id of ids.slice(0, ids.length - 3000)) delete m[id];
  return m;
}

// 설정 화면: save 가 문자열이면 키 저장(빈 글 = 지우기) 후 연결 확인
async function linkCheck(save) {
  if (typeof save === 'string') {
    const k = save.trim();
    if (k) await saveLinkKey(k);
    else {
      await chrome.storage.local.remove([LINK_KEY, MARKS_SENT, BULK_DONE]);
      await chrome.storage.local.set({ [SERVER_MARKS]: {} });
      await setLinkState('nokey');
      return { ok: true, hasKey: false };
    }
  }
  const hasKey = Boolean(await linkKey());
  if (!hasKey) {
    await setLinkState('nokey');
    return { ok: true, hasKey: false };
  }
  const r = await syncMarks();
  return { ...r, hasKey: true };
}
async function saveLinkKey(k) {
  const cur = await linkKey();
  if (cur === k) return;
  // 키가 바뀌면 「보냈음」 기억과 옛 딱지 올리기 기록을 새로 시작
  await chrome.storage.local.set({ [LINK_KEY]: k, [MARKS_SENT]: {} });
  await chrome.storage.local.remove(BULK_DONE);
}

// 오토봇 「이 PC의 미소 확장 연결하기」 → autobot-link.js 가 보낸 키 (형식: mx_ 로 시작, 20자 이상)
async function autoLink(key) {
  const k = typeof key === 'string' ? key.trim() : '';
  if (!/^mx_[A-Za-z0-9_-]{17,200}$/.test(k)) return { ok: false, reason: 'format' };
  await saveLinkKey(k);
  const r = await syncMarks();
  return { ok: true, linked: Boolean(r.ok) };
}

// CRM에 로그인돼 있으면 연결 키를 받아 수동 연결과 같은 칸에 저장한다.
// 토큰은 확장 저장소에 두지 않는다. 403·404만 멈춘다. 로그인이 없으면 1분마다, 그 밖 실패는 10분에 한 번.
const EXT_KEY_RE = /^mx_[A-Za-z0-9_-]{17,200}$/;
const EXT_KEY_GAP_MS = 10 * 60 * 1000;
const EXT_KEY_LOGIN_GAP_MS = 60 * 1000;
let extKeyTriedAt = 0;
let extKeyGapMs = EXT_KEY_GAP_MS;
let extKeyHalt = false;
let extKeyFlight = null;
let extKeyBusy = false;

function isCrmPage(url) {
  try {
    return LINK_HOSTS.includes(new URL(url).hostname);
  } catch {
    return false;
  }
}

async function extKeyNeeded() {
  if (!(await linkKey())) return true;
  const v = await chrome.storage.session.get('cbMarksKeyRejected');
  return v.cbMarksKeyRejected === true;
}

async function requestExtKeyFromCrm(fromOpen) {
  if (extKeyFlight) return extKeyFlight;
  extKeyFlight = requestExtKeyNow(fromOpen).finally(() => {
    extKeyFlight = null;
  });
  return extKeyFlight;
}

async function requestExtKeyNow(fromOpen) {
  if (fromOpen) extKeyHalt = false;
  if (!(await extKeyNeeded())) return;
  if (!fromOpen && (extKeyHalt || Date.now() - extKeyTriedAt < extKeyGapMs)) return;
  extKeyTriedAt = Date.now();
  extKeyBusy = true;
  try {
    const tabs = await chrome.tabs.query({ url: CRM_MATCH });
    const ordered = tabs
      .filter((t) => t.id != null)
      .sort((a, b) => (/\/crm/.test(b.url || '') ? 1 : 0) - (/\/crm/.test(a.url || '') ? 1 : 0));
    let status = 0;
    let key = '';
    for (const t of ordered) {
      try {
        const res = await chrome.tabs.sendMessage(t.id, { kind: 'pull-ext-key' });
        if (!res || typeof res.status !== 'number') continue;
        status = res.status;
        key = typeof res.key === 'string' ? res.key : '';
        break;
      } catch {
        /* 이 탭에는 다리가 아직 없다 */
      }
    }
    if (status === 403 || status === 404) {
      extKeyHalt = true;
      extKeyGapMs = EXT_KEY_GAP_MS;
      return;
    }
    if (status === 401) {
      extKeyHalt = false;
      extKeyGapMs = (await linkKey()) ? EXT_KEY_GAP_MS : EXT_KEY_LOGIN_GAP_MS;
      return;
    }
    const trimmed = key.trim();
    if (status !== 200 || !EXT_KEY_RE.test(trimmed)) {
      extKeyGapMs = EXT_KEY_GAP_MS;
      return;
    }
    extKeyHalt = false;
    extKeyGapMs = EXT_KEY_GAP_MS;
    await chrome.storage.session.set({ cbMarksKeyRejected: false });
    await autoLink(trimmed);
  } finally {
    extKeyBusy = false;
  }
}

chrome.tabs.onUpdated.addListener((_tabId, info, tab) => {
  if (info.url && isCrmPage(info.url)) {
    void requestExtKeyFromCrm(true);
    return;
  }
  if (info.status === 'complete' && isCrmPage(tab.url || '')) void requestExtKeyFromCrm(true);
});

chrome.alarms?.create?.('cbMisoMarks', { periodInMinutes: 1 });
chrome.alarms?.onAlarm?.addListener((a) => {
  if (a.name === 'cbMisoMarks') void syncMarks();
});
chrome.runtime.onStartup?.addListener?.(() => void syncMarks());
chrome.runtime.onInstalled.addListener(() => void syncMarks());
// 서비스 워커가 깰 때마다 부르지 않게 1분에 한 번만
(async () => {
  const v = await chrome.storage.session.get('cbMarksPulledAt');
  if (Date.now() - (Number(v && v.cbMarksPulledAt) || 0) < 60000) return;
  await chrome.storage.session.set({ cbMarksPulledAt: Date.now() });
  void syncMarks();
})();


// ── 폴더판 바로 받기 (0.7.3) ─────────────────────────────
// 30초마다 배포 파일(latest.json)을 보고 새 버전이 있으면, PC 도우미(설치 묶음이 등록한 com.cbiseo.miso_updater)에게
// 바로 받아 달라고 한다 → 폴더 파일이 바뀌면 미소 창 위쪽이 「업데이트」로 바뀐다. 도우미가 없으면 10분 작업이 받는다.
// 새 버전 정보 — ① 오토봇(auto.skcleantec.com, 서버가 GitHub 을 대신 보고 바로 알려 줌) ② 없으면 GitHub raw(최대 5분 늦음)
// GitHub API 는 같은 사무실 PC들이 1시간 60번 제한을 같이 써서 막히므로 쓰지 않는다.
const LATEST_SOURCES = ['https://auto.skcleantec.com/api/v1/ext/miso/latest', 'https://raw.githubusercontent.com/skcleantec/skcleantec/staging/tools/miso-extension/dist/latest.json'];
function verNum(v) {
  return String(v || '').split('.').map((x) => parseInt(x, 10) || 0).reduce((a, x) => a * 1000 + x, 0);
}
const NATIVE_HOST = 'com.cbiseo.miso_updater';
let nativeBusy = null;
function nativeUpdate(force, latest) {
  if (nativeBusy) return nativeBusy;
  nativeBusy = (async () => {
    if (!force) {
      const v = await chrome.storage.session.get('cbNativeFailAt');
      if (Date.now() - (Number(v && v.cbNativeFailAt) || 0) < 60000) return { ok: false, skipped: true };
    }
    const r = await new Promise((resolve) => {
      try {
        chrome.runtime.sendNativeMessage(NATIVE_HOST, { cmd: 'update', ...(latest ? { version: latest.version, zip: latest.zip, sha256: latest.sha256 } : {}) }, (res) => {
          if (chrome.runtime.lastError || !res) resolve({ ok: false, error: chrome.runtime.lastError ? String(chrome.runtime.lastError.message || '').slice(0, 160) : 'no-reply' });
          else resolve(res);
        });
      } catch (e) {
        resolve({ ok: false });
      }
    });
    if (r.ok && r.version && r.version === chrome.runtime.getManifest().version) r.ok = false, (r.error = r.error || 'not-updated');
    await chrome.storage.session.set({ cbNativeLast: { at: Date.now(), ok: Boolean(r.ok), error: r.error || null, version: r.version || null } });
    if (!r.ok) await chrome.storage.session.set({ cbNativeFailAt: Date.now() });
    await checkFolderVersion();
    return r;
  })().finally(() => {
    nativeBusy = null;
  });
  return nativeBusy;
}
async function checkRemote() {
  if (chrome.runtime.getManifest().update_url) return;
  try {
    let j = null;
    for (const url of LATEST_SOURCES) {
      try {
        const res = await fetch(url, { cache: 'no-store' });
        if (!res.ok) continue;
        const b = await res.json();
        // 여러 곳 가운데 가장 높은 판을 쓴다 — 오토봇 서버가 새 판을 몇십 분 늦게 알려 줄 때가 있다
        if (b && typeof b.version === 'string' && typeof b.zip === 'string' && /^[0-9a-f]{64}$/i.test(String(b.sha256 || ''))) {
          if (!j || verNum(b.version) > verNum(j.version)) j = b;
        }
      } catch (e) {
        /* 다음 곳 */
      }
    }
    if (!j) return;
    await chrome.storage.session.set({ cbRemoteLast: { at: Date.now(), version: j && j.version } });
    const running = chrome.runtime.getManifest().version;
    // 캐시에 남은 예전 판을 보고 거꾸로 내려가지 않게 「더 높은 판」일 때만
    if (!j || typeof j.version !== 'string' || verNum(j.version) <= verNum(running)) return;
    // 폴더에 이미 받아져 있으면 도우미를 부를 필요 없음
    const disk = await fetch(chrome.runtime.getURL('manifest.json'), { cache: 'no-store' }).then((r) => r.json()).catch(() => null);
    if (disk && disk.version === j.version) {
      await setUpdate(disk.version);
      return;
    }
    await nativeUpdate(false, j);
  } catch (e) {
    /* 다음에 */
  }
}
if (!chrome.runtime.getManifest().update_url) {
  chrome.alarms?.create?.('cbRemoteVer', { periodInMinutes: 0.5 });
  chrome.alarms?.onAlarm?.addListener((a) => {
    if (a.name === 'cbRemoteVer') void checkRemote();
  });
  void checkRemote();
}
