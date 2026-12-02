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

// 상담사가 마지막으로 만진 미소 탭 — 미소 창이 여러 개 열려 있어도 「보고 있는 그 창」과 이야기한다
async function getActiveMisoTabId() {
  const v = await chrome.storage.session.get('activeMisoTabId');
  return typeof v.activeMisoTabId === 'number' ? v.activeMisoTabId : null;
}

async function findMisoTab() {
  const activeId = await getActiveMisoTabId();
  if (activeId != null) {
    try {
      const t = await chrome.tabs.get(activeId);
      if (t && (t.url || '').startsWith('https://miso.kr/partner-web')) return t;
    } catch {
      /* 닫힌 탭 */
    }
  }
  const wid = await getStoredWindowId();
  if (wid != null) {
    try {
      const tabs = await chrome.tabs.query({ windowId: wid });
      const t = tabs.find((x) => (x.url || '').startsWith('https://miso.kr/partner-web'));
      if (t) return t;
    } catch {
      /* 창이 닫힘 */
    }
  }
  // 확장이 다시 깔리면 기억해 둔 창 번호가 지워진다 → CRM 옆 미소 창(팝업 창)을 먼저 찾아 다시 기억한다.
  // 일반 크롬 탭에 미소를 따로 열어 둔 경우 그 탭과 헷갈리지 않게.
  const all = await chrome.tabs.query({ url: MISO_MATCH });
  if (!all.length) return null;
  let popupTab = null;
  for (const t of all) {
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
  const pick = popupTab || all.find((t) => (t.url || '').includes('/partner-web/chat')) || all[0];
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
  const popups = withWin.filter((x) => x.w.type === 'popup');
  const keep = popups.find((x) => x.w.id === stored) || popups[0] || null;
  if (keep) {
    // 미소 팝업 창이 여러 개면 하나만 남기고 닫는다
    for (const x of popups) if (x !== keep) chrome.windows.remove(x.w.id).catch(() => {});
    await chrome.windows.update(keep.w.id, { ...bounds, state: 'normal', focused });
    await remember(keep.w.id, keep.t.id);
    return { ok: true, created: false };
  }
  // 2) 일반 크롬 탭에 미소가 떠 있으면 그 탭을 독립 창으로 옮긴다
  const inTab = withWin.find((x) => (x.t.url || '').includes('/partner-web/chat')) || withWin[0] || null;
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
chrome.runtime.onInstalled.addListener(async () => {
  try {
    const tabs = await chrome.tabs.query({ url: MISO_MATCH });
    for (const t of tabs) if (t.id != null) chrome.tabs.reload(t.id).catch(() => {});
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
  switch (msg.cmd) {
    case 'ping': {
      const tab = await findMisoTab();
      return { ok: true, version, misoOpen: Boolean(tab) };
    }
    case 'place':
      return placeMisoWindow(msg.args);
    case 'fetchImage':
      return fetchImage(msg.args);
    case 'show': {
      const tab = await findMisoTab();
      if (!tab) return placeMisoWindow({ ...(msg.args || {}), focus: true });
      await chrome.windows.update(tab.windowId, { focused: true, state: 'normal' });
      return { ok: true };
    }
    case 'selfUpdate': {
      // 폴더로 깐 확장(개발용)은 파일을 다시 읽고, 웹 스토어 확장은 새 버전이 있으면 받아서 다시 시작
      const fromStore = Boolean(chrome.runtime.getManifest().update_url);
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
    handle(msg).then(sendResponse, (e) => sendResponse({ ok: false, code: 'EXT_ERROR', error: String(e?.message || e) }));
    return true;
  }
  if (msg.kind === 'touch') {
    // 상담사가 이 미소 탭을 만졌다 → 이 탭이 「지금 일하는 미소 창」
    const tabId = sender && sender.tab ? sender.tab.id : null;
    if (tabId != null) {
      getActiveMisoTabId().then((cur) => {
        if (cur !== tabId) chrome.storage.session.set({ activeMisoTabId: tabId });
        sendResponse({ ok: true, changed: cur !== tabId });
      });
      return true;
    }
    return false;
  }
  if (msg.kind === 'miso-event') {
    // 미소 창 → 열려 있는 CRM 화면들로 전달. 미소 탭이 여러 개면 「지금 일하는 창」의 신호만.
    const fromTab = sender && sender.tab ? sender.tab.id : null;
    (async () => {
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

chrome.windows.onRemoved.addListener(async (id) => {
  if ((await getStoredWindowId()) === id) await chrome.storage.session.remove('misoWindowId');
});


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
async function checkFolderVersion() {
  if (chrome.runtime.getManifest().update_url) return; // 스토어 확장
  try {
    const res = await fetch(chrome.runtime.getURL('manifest.json'), { cache: 'no-store' });
    const m = await res.json();
    await setUpdate(m && m.version);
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
});
// 서비스 워커가 깨어 있을 때 폴더 버전은 자주 본다(가벼움)
setInterval(checkFolderVersion, 15000);
void checkFolderVersion();
