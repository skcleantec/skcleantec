// 청소비서 숨고 연동 (크롬 확장) — 숨고 창 배치, 브랜드별 로그인 보관·전환, 정보 갖고오기·방 열기·보내기.
// 숨고 화면 읽기는 숨고 연동 프로그램(tools/soomgo-bridge)과 같은 스크립트를 쓴다(soomgo-scripts.gen.js).
importScripts('soomgo-scripts.gen.js', 'parse.js');

const SOOMGO_ORIGIN = 'https://soomgo.com';
const SOOMGO_MATCH = 'https://soomgo.com/*';
const CHAT_LIST_URL = 'https://soomgo.com/pro/chats';
const LOGIN_URL = 'https://soomgo.com/login';
const CRM_MATCH = [
  'https://www.cbiseo.com/*',
  'https://cbiseo.com/*',
  'https://clean-solution-staging.up.railway.app/*',
  'https://www.skcleantec.com/*',
  'https://skcleantec.com/*',
];
const DELAY = 450; // 숨고 연동 프로그램 REQUEST_MODAL_DELAY(0.45초)와 같게

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ───────────── 숨고 창 찾기·배치 ─────────────
async function sess(key) {
  const v = await chrome.storage.session.get(key);
  return v[key];
}

async function findSoomgoTab() {
  const tabId = await sess('soomgoTabId');
  if (typeof tabId === 'number') {
    try {
      const t = await chrome.tabs.get(tabId);
      if (t && (t.url || t.pendingUrl || '').startsWith(SOOMGO_ORIGIN)) return t;
    } catch {
      /* 닫힘 */
    }
  }
  const all = await chrome.tabs.query({ url: SOOMGO_MATCH });
  if (!all.length) return null;
  for (const t of all) {
    try {
      const w = await chrome.windows.get(t.windowId);
      if (w.type === 'popup') {
        await chrome.storage.session.set({ soomgoTabId: t.id, soomgoWindowId: w.id });
        return t;
      }
    } catch {
      /* 닫힌 창 */
    }
  }
  return null; // 일반 탭에 떠 있는 숨고는 상담사 것 — 쓰지 않는다
}

function clampBounds(b) {
  const r = {};
  for (const k of ['left', 'top', 'width', 'height']) {
    const n = Math.round(Number(b?.[k]));
    if (Number.isFinite(n)) r[k] = n;
  }
  if (r.width != null) r.width = Math.max(380, r.width);
  if (r.height != null) r.height = Math.max(480, r.height);
  return r;
}


// ── CRM 창과 숨고 창을 한 쌍으로 ─────────────────────
// 다른 프로그램 창을 쓰다가 CRM(또는 숨고) 창으로 돌아오면 짝 창도 바로 뒤에 같이 올린다 — 한쪽만 다른 창 뒤에 숨지 않게.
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
  const other = await soomgoWindowIdNow();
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

async function soomgoWindowIdNow() {
  const t = await findSoomgoTab().catch(() => null);
  return t && t.windowId != null ? t.windowId : null;
}

/** 숨고 창을 새로 띄우거나 옮긴 뒤 — 숨고 창을 다른 프로그램 창 위로 올리고 CRM 창을 맨 앞으로(둘 다 보이게) */
async function refocusCrm(windowId) {
  if (windowId == null) return;
  await rememberCrmWindow(windowId);
  await sleep(150);
  const sg = await soomgoWindowIdNow();
  if (sg != null && sg !== windowId) await raisePair(windowId, sg);
  else await chrome.windows.update(windowId, { focused: true }).catch(() => {});
}

async function placeWindow(args) {
  const bounds = clampBounds(args?.bounds);
  const focused = Boolean(args?.focus);
  const tab = await findSoomgoTab();
  if (tab) {
    // 「지금 보고 있는 화면으로」 — 숨고 창이 다른 가상 데스크톱에 있으면 앞으로 올려도 안 보인다.
    // 크롬은 창을 다른 데스크톱으로 옮길 수 없어서, 숨고 화면을 지금 화면에 새로 여는 창으로 옮겨 담는다(로그인·보던 방은 그대로).
    if (args?.here) {
      try {
        const old = await chrome.windows.get(tab.windowId);
        const keep = bounds.width ? bounds : { left: old.left, top: old.top, width: old.width, height: old.height };
        const w = await chrome.windows.create({ tabId: tab.id, type: 'popup', focused: true, ...keep });
        await chrome.storage.session.set({ soomgoTabId: tab.id, soomgoWindowId: w.id });
        return { ok: true, created: false, moved: true };
      } catch (e) {
        /* 옮기지 못하면 예전처럼 앞으로만 올린다 */
      }
    }
    await chrome.windows.update(tab.windowId, { ...bounds, state: 'normal', focused });
    return { ok: true, created: false };
  }
  const w = await chrome.windows.create({ url: CHAT_LIST_URL, type: 'popup', focused, ...bounds });
  const [t] = await chrome.tabs.query({ windowId: w.id });
  await chrome.storage.session.set({ soomgoTabId: t?.id ?? null, soomgoWindowId: w.id });
  if (t?.id != null) {
    // 뼈대만 그려지면 바로 — 사진·광고까지 기다리지 않는다
    const end = Date.now() + 15000;
    while (Date.now() < end) {
      const rs = await runSafe(t.id, function () { return document.readyState; });
      if (rs === 'interactive' || rs === 'complete') break;
      await sleep(150);
    }
  }
  return { ok: true, created: true };
}

async function requireRightAccount() {
  const st = await status({ light: true });
  if (st.wrongAccount) {
    throw codeErr('WRONG_ACCOUNT', `숨고 창이 다른 브랜드 계정(${st.account})으로 로그인돼 있습니다. 숨고 창에서 로그아웃한 뒤 ${st.brand?.name ?? '작업 브랜드'} 계정으로 로그인해 주세요.`);
  }
}
async function requireTab() {
  const t = await findSoomgoTab();
  if (!t) throw codeErr('NO_WINDOW', '숨고 창이 없습니다. CRM에서 「숨고 연동」을 다시 켜 주세요.');
  return t;
}

function codeErr(code, message) {
  const e = new Error(message);
  e.code = code;
  return e;
}

function waitLoaded(tabId, timeoutMs = 15000) {
  return new Promise((resolve) => {
    let done = false;
    const finish = (v) => {
      if (done) return;
      done = true;
      chrome.tabs.onUpdated.removeListener(onUpd);
      clearTimeout(timer);
      resolve(v);
    };
    const onUpd = (id, info) => {
      if (id === tabId && info.status === 'complete') finish(true);
    };
    const timer = setTimeout(() => finish(false), timeoutMs);
    chrome.tabs.onUpdated.addListener(onUpd);
    chrome.tabs.get(tabId).then((t) => {
      if (t.status === 'complete') finish(true);
    }).catch(() => finish(false));
  });
}

/** 주소를 바꾸고 화면 뼈대(DOM)가 준비되면 바로 다음으로 — 사진·광고까지 다 받을 때까지 기다리지 않는다 */
async function navigate(tabId, url, settleMs = 900) {
  await chrome.tabs.update(tabId, { url });
  await sleep(120);
  const end = Date.now() + 20000;
  while (Date.now() < end) {
    const t = await chrome.tabs.get(tabId).catch(() => null);
    if (!t) break;
    if (t.status === 'complete') break;
    const rs = await runSafe(tabId, function () { return document.readyState; });
    if ((rs === 'interactive' || rs === 'complete') && t.url && !t.pendingUrl) break;
    await sleep(150);
  }
  await sleep(Math.min(settleMs, 350));
}

// 숨고 연동 프로그램의 execute_script 와 같다 — 페이지 안(MAIN)에서 함수를 돌린다
async function run(tabId, fn, args = []) {
  const [res] = await chrome.scripting.executeScript({ target: { tabId }, world: 'MAIN', func: fn, args });
  return res ? res.result : undefined;
}
async function runSafe(tabId, fn, args = []) {
  try {
    return await run(tabId, fn, args);
  } catch {
    return undefined;
  }
}

// ───────────── 화면 상태 ─────────────
function chatIdFromUrl(url) {
  const m = String(url || '').match(/\/pro\/chats\/(\d+)/);
  return m ? m[1] : null;
}
function isProSession(url) {
  const u = String(url || '').toLowerCase();
  if (!u.startsWith(SOOMGO_ORIGIN)) return false;
  if (/\/login|\/sign|\/signup|\/register/.test(u)) return false;
  const path = new URL(u).pathname.replace(/\/$/, '') || '/';
  return path.startsWith('/pro') || path.startsWith('/requests');
}
function pageMode(url) {
  const id = chatIdFromUrl(url);
  if (id) return 'chat_room';
  const path = (() => {
    try {
      return new URL(url).pathname.replace(/\/$/, '');
    } catch {
      return '';
    }
  })();
  if (path === '/pro/chats') return 'chat_list';
  if (/\/login|\/sign/.test(path)) return 'login';
  if (isProSession(url)) return 'other_pro';
  return 'other';
}

function readAccountInPage() {
  // 숨고 맨 위 프로필 그림의 이름(로고 제외) — 지금 로그인한 고수 계정 이름
  var imgs = document.querySelectorAll('header img, nav img');
  for (var i = 0; i < imgs.length; i++) {
    var alt = (imgs[i].getAttribute('alt') || '').trim();
    if (alt && alt.length >= 2 && /[가-힣]/.test(alt) && !/숨고|아이콘|메뉴|로고|화살표|닫기|뒤로/i.test(alt)) return alt.slice(0, 60);
  }
  return null;
}

let lastWatch = null;
async function status(opts) {
  const t = await findSoomgoTab();
  const cur = await currentBrand();
  if (!t) return { ok: true, window: false, loggedIn: false, page: null, chatId: null, brand: cur };
  const url = t.url || '';
  const loggedIn = isProSession(url);
  let account = loggedIn ? (await runSafe(t.id, readAccountInPage)) || null : null;
  if (loggedIn && cur?.key) {
    const okId = await userIdFits(cur.key, await soomgoUserId());
    if (account && okId !== false && (await accountFitsBrand(cur.key, account))) await rememberAccount(cur.key, account);
    else account = ((await chrome.storage.local.get('brandAccounts')).brandAccounts || {})[cur.key] || null; // 채팅방 화면엔 계정 그림이 없다
  }
  // 이 브랜드가 아닌 다른 브랜드 계정으로 로그인돼 있으면 「로그인 안 됨」으로 보고 일을 막는다(엉뚱한 계정으로 보내지 않게)
  const idFit = loggedIn && cur?.key ? await userIdFits(cur.key, await soomgoUserId()) : null;
  const wrongAccount =
    idFit === false || Boolean(idFit === null && loggedIn && account && cur?.key && !(await accountFitsBrand(cur.key, account)));
  // CRM 이 상태를 너무 자주 물어도(예전 CRM 화면 오류: 1초에 수백 번) 숨고 화면 감시는 1.5초에 한 번만 돈다 — 숨고 화면이 흔들리지 않게
  let watch;
  if (opts && opts.light) watch = {};
  else if (!(loggedIn && !wrongAccount)) watch = await watchState();
  else if (lastWatch && lastWatch.tabId === t.id && Date.now() - lastWatch.at < 1500) watch = await watchState();
  else {
    watch = await pollWatchers(t);
    lastWatch = { tabId: t.id, at: Date.now() };
  }
  return {
    ok: true,
    window: true,
    loggedIn: loggedIn && !wrongAccount,
    wrongAccount,
    page: pageMode(url),
    chatId: chatIdFromUrl(url),
    inChatRoom: Boolean(chatIdFromUrl(url)),
    account,
    brand: cur,
    ...watch,
  };
}

// ───────────── 브랜드별 로그인 보관·전환 ─────────────
// 숨고 로그인 상태(soomgo.com 쿠키)를 브랜드마다 이 PC 확장 저장소에 따로 보관하고, 브랜드를 바꾸면 바꿔 끼운다.
// 비밀번호는 다루지 않는다. 처음 한 번은 상담사가 숨고 창에서 직접 로그인한다.
async function currentBrand() {
  const v = await chrome.storage.local.get('currentBrand');
  return v.currentBrand || null;
}
/** 이 계정 이름이 다른 브랜드 것으로 기억돼 있으면 false (로그아웃 전 예전 계정을 새 브랜드로 잘못 기억하지 않게) */
// ── 숨고 계정 번호(쿠키 ajs_user_id / current_usertype_번호)로 브랜드 계정을 가린다 ──
// 화면 맨 위 이름(그림 alt)은 채팅 화면에 없어서, 타나 로그인이 SK 것으로 잘못 보관되는 일이 있었다. 번호는 늘 읽힌다.
async function soomgoUserId() {
  const list = await chrome.cookies.getAll({ domain: 'soomgo.com' }).catch(() => []);
  const ajs = list.find((c) => c.name === 'ajs_user_id');
  if (ajs) {
    let d = ajs.value || '';
    try { d = decodeURIComponent(d); } catch { /* 그대로 */ }
    const digits = d.replace(/\D/g, '');
    if (digits.length >= 4) return digits;
  }
  for (const c of list) {
    const m = /^current_usertype_(\d{4,})$/.exec(c.name);
    if (m) return m[1];
  }
  return null;
}
async function brandUserIds() {
  const v = await chrome.storage.local.get('brandUserIds');
  return v.brandUserIds && typeof v.brandUserIds === 'object' ? v.brandUserIds : {};
}
async function rememberUserId(key, uid) {
  if (!key || !uid) return;
  const ids = await brandUserIds();
  if (ids[key] === uid) return;
  ids[key] = uid;
  await chrome.storage.local.set({ brandUserIds: ids });
}
/** 계정 번호로 본 이 브랜드 계정 여부 — true 맞음 / false 다른 브랜드 계정 / null 모름(번호를 못 읽음·처음) */
async function userIdFits(key, uid) {
  if (!uid) return null;
  const ids = await brandUserIds();
  if (ids[key]) return ids[key] === uid;
  if (Object.keys(ids).some((k) => k !== key && ids[k] === uid)) return false;
  return null;
}

async function accountFitsBrand(key, account) {
  const v = await chrome.storage.local.get(['brandAccounts', 'pendingLoginKey']);
  const map = v.brandAccounts || {};
  return !Object.keys(map).some((k) => k !== key && map[k] === account);
}
async function rememberAccount(key, account) {
  if (!account) return;
  const v = await chrome.storage.local.get('brandAccounts');
  const map = v.brandAccounts || {};
  if (map[key] === account) return;
  map[key] = account;
  await chrome.storage.local.set({ brandAccounts: map });
}

async function snapshotCookies() {
  const list = await allSoomgoCookies();
  return list.map((c) => ({
    name: c.name,
    value: c.value,
    domain: c.domain,
    path: c.path,
    secure: c.secure,
    httpOnly: c.httpOnly,
    sameSite: c.sameSite,
    expirationDate: c.expirationDate,
    hostOnly: c.hostOnly,
  }));
}
function cookieUrl(c) {
  const host = c.domain.replace(/^\./, '');
  return `https://${host}${c.path || '/'}`;
}
async function allSoomgoCookies() {
  // 분할(partitioned) 쿠키까지 — partitionKey 를 주지 않으면 빠진다
  const plain = await chrome.cookies.getAll({ domain: 'soomgo.com' }).catch(() => []);
  let parted = [];
  try {
    parted = await chrome.cookies.getAll({ domain: 'soomgo.com', partitionKey: {} });
  } catch {
    parted = [];
  }
  const seen = new Set();
  const out = [];
  for (const c of [...plain, ...parted]) {
    const id = `${c.domain}|${c.path}|${c.name}|${JSON.stringify(c.partitionKey || null)}`;
    if (seen.has(id)) continue;
    seen.add(id);
    out.push(c);
  }
  return out;
}
async function clearCookies() {
  const list = await allSoomgoCookies();
  const res = await Promise.all(
    list.map((c) =>
      chrome.cookies
        .remove({ url: cookieUrl(c), name: c.name, storeId: c.storeId, ...(c.partitionKey ? { partitionKey: c.partitionKey } : {}) })
        .then((r) => Boolean(r))
        .catch(() => false),
    ),
  );
  return { total: list.length, removed: res.filter(Boolean).length };
}
async function restoreCookies(saved) {
  for (const c of saved || []) {
    const d = {
      url: cookieUrl(c),
      name: c.name,
      value: c.value,
      path: c.path,
      secure: c.secure,
      httpOnly: c.httpOnly,
      sameSite: c.sameSite,
    };
    if (!c.hostOnly) d.domain = c.domain;
    if (c.expirationDate) d.expirationDate = c.expirationDate;
    await chrome.cookies.set(d).catch(() => null);
  }
}
// 숨고 로그인 표(authToken 등)는 페이지에서 읽히는 쿠키에 있다. 확장 쿠키 기능으로 안 보이는 PC가 있어
// 페이지 안에서 직접 읽고(document.cookie) 다시 써서 바꿔 끼운다.
async function snapshotStorage(tabId) {
  return runSafe(tabId, function () {
    var ls = {};
    try {
      for (var i = 0; i < localStorage.length; i++) {
        var k = localStorage.key(i);
        ls[k] = localStorage.getItem(k);
      }
    } catch (e) {}
    return { v: 2, ls: ls, jsCookies: document.cookie || '' };
  });
}
async function restoreStorage(tabId, data, opts) {
  return runSafe(tabId, function (d, keepCookies) {
    function names() {
      return (document.cookie || '').split(';').map(function (c) { return c.split('=')[0].trim(); }).filter(Boolean);
    }
    var past = 'expires=Thu, 01 Jan 1970 00:00:00 GMT';
    var before = keepCookies ? names() : [];
    if (!keepCookies) names().forEach(function (n) {
      document.cookie = n + '=; ' + past + '; path=/';
      document.cookie = n + '=; ' + past + '; path=/; domain=.soomgo.com';
      document.cookie = n + '=; ' + past + '; path=/; domain=soomgo.com';
    });
    var ls = d && d.v === 2 ? d.ls : d;
    try {
      localStorage.clear();
      sessionStorage.clear();
      Object.keys(ls || {}).forEach(function (k) {
        localStorage.setItem(k, ls[k]);
      });
    } catch (e) {}
    if (d && d.v === 2 && d.jsCookies) {
      d.jsCookies.split(';').forEach(function (pair) {
        var t = pair.trim();
        if (!t) return;
        var n = t.split('=')[0].trim();
        // 확장 쿠키 기능으로 이미 넣은 것은 건너뛴다 — 같은 이름이 두 개 생기면 숨고 로그인·로그아웃이 꼬인다
        if (keepCookies && before.indexOf(n) >= 0) return;
        // 숨고는 로그인 쿠키를 soomgo.com 에만 둔다(도메인 전체 X) — 같은 방식으로 넣어야 숨고 로그아웃으로 지워진다
        document.cookie = t + '; path=/; max-age=31536000; secure; samesite=lax';
      });
    }
    return { left: names().length, hasAuth: names().indexOf('authToken') >= 0 };
  }, [data || {}, Boolean(opts && opts.keepCookies)]);
}

/**
 * 예전 버전이 숨고 로그인 쿠키를 도메인 전체(.soomgo.com)에 다시 써서 같은 이름이 두 개 생긴 것을 정리한다.
 * 두 개면 숨고가 쓰는 soomgo.com 쪽만 남기고, 로그인 쿠키(authToken·current_usertype)가 도메인 쪽에만 있으면 soomgo.com 쪽으로 옮긴다.
 * — 그대로 두면 숨고에서 로그아웃해도 안 풀리고, 다른 계정으로 로그인해도 예전 계정으로 돌아간다.
 */
const LOGIN_COOKIE_RE = /^(authToken|current_usertype_\d+)$/;
async function normalizeSoomgoCookies() {
  const list = await chrome.cookies.getAll({ domain: 'soomgo.com' }).catch(() => []);
  const byName = new Map();
  for (const c of list) {
    const k = `${c.name}|${c.path}`;
    if (!byName.has(k)) byName.set(k, []);
    byName.get(k).push(c);
  }
  let fixed = 0;
  for (const group of byName.values()) {
    const host = group.find((c) => c.hostOnly && c.domain === 'soomgo.com');
    const wide = group.filter((c) => !c.hostOnly && c.domain === '.soomgo.com');
    if (!wide.length) continue;
    if (host) {
      for (const c of wide) {
        // www.soomgo.com 주소로 지우면 도메인 전체(.soomgo.com) 쪽만 지워진다(soomgo.com 전용 쿠키는 거기서 안 보임)
        await chrome.cookies.remove({ url: 'https://www.soomgo.com' + (c.path || '/'), name: c.name, storeId: c.storeId }).catch(() => null);
      }
      const left = await chrome.cookies.getAll({ domain: 'soomgo.com', name: host.name }).catch(() => []);
      if (!left.some((c) => c.hostOnly)) {
        await chrome.cookies
          .set({ url: 'https://soomgo.com' + (host.path || '/'), name: host.name, value: host.value, path: host.path, secure: host.secure, httpOnly: host.httpOnly, sameSite: host.sameSite, ...(host.expirationDate ? { expirationDate: host.expirationDate } : {}) })
          .catch(() => null);
      }
      fixed += 1;
      continue;
    }
    if (LOGIN_COOKIE_RE.test(group[0].name)) {
      const c = wide[0];
      await chrome.cookies.remove({ url: 'https://www.soomgo.com' + (c.path || '/'), name: c.name, storeId: c.storeId }).catch(() => null);
      await chrome.cookies
        .set({ url: 'https://soomgo.com' + (c.path || '/'), name: c.name, value: c.value, path: c.path, secure: true, sameSite: c.sameSite, ...(c.expirationDate ? { expirationDate: c.expirationDate } : {}) })
        .catch(() => null);
      fixed += 1;
    }
  }
  return fixed;
}

async function saveSessionFor(key, tab) {
  if (!key) return false;
  const cookies = await snapshotCookies();
  const storage = tab ? await snapshotStorage(tab.id) : null;
  if (!cookies.length && !storage) return false;
  const v = await chrome.storage.local.get('brandSessions');
  const map = v.brandSessions || {};
  map[key] = { cookies, storage: storage || {}, savedAt: Date.now() };
  await chrome.storage.local.set({ brandSessions: map });
  return true;
}

// 숨고 로그인 화면에서 이메일·비밀번호를 채우고 「이메일 로그인」을 누른다 (숨고 연동 프로그램 login_to_soomgo 와 같음)
async function fillSoomgoLoginInPage(email, password) {
  var wait = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };
  function visible(el) {
    if (!el) return false;
    var r = el.getBoundingClientRect();
    var st = window.getComputedStyle(el);
    return r.width > 4 && r.height > 4 && st.display !== 'none' && st.visibility !== 'hidden';
  }
  function first(sel) {
    var list = document.querySelectorAll(sel);
    for (var i = 0; i < list.length; i++) if (visible(list[i])) return list[i];
    return null;
  }
  // 숨고가 예전에 쓴 아이디를 미리 채워 두기도 한다 — 먼저 싹 지우고 새로 넣는다
  async function fill(el, v) {
    var desc = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value');
    for (var t = 0; t < 3; t++) {
      el.focus();
      try { el.select(); } catch (e) {}
      desc.set.call(el, '');
      el.dispatchEvent(new InputEvent('input', { bubbles: true, cancelable: true, inputType: 'deleteContentBackward' }));
      await wait(80);
      desc.set.call(el, v);
      el.dispatchEvent(new InputEvent('input', { bubbles: true, cancelable: true, inputType: 'insertText', data: v }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
      el.dispatchEvent(new Event('blur', { bubbles: true }));
      await wait(250);
      if ((el.value || '') === v) return true;
    }
    return false;
  }
  var SOCIAL = /네이버|카카오|구글|애플|페이스북|naver|kakao|google|apple|facebook/i;
  // 화면 뼈대만 받은 직후일 수 있다 — 로그인 칸이 그려질 때까지 기다린다(최대 8초)
  var emailEl = null;
  var pwEl = null;
  for (var w = 0; w < 40; w++) {
    emailEl = first("input#email, input[name='email'], input[type='email'], input[placeholder*='@'], input[placeholder*='이메일']");
    pwEl = first("input#password, input[name='password'], input[type='password']");
    if (emailEl && pwEl) break;
    await wait(200);
  }
  if (!emailEl) return { ok: false, step: 'email_input' };
  if (!pwEl) return { ok: false, step: 'password_input' };
  await wait(400); // 숨고가 예전 아이디를 채워 넣는 걸 기다린 뒤 지우고 넣는다
  if (!(await fill(emailEl, email))) return { ok: false, step: 'email_fill' };
  if (!(await fill(pwEl, password))) return { ok: false, step: 'password_fill' };
  await wait(200);
  // 비밀번호를 넣는 사이 아이디 칸이 다시 바뀌었으면(자동 채움) 한 번 더
  if ((emailEl.value || '') !== email && !(await fill(emailEl, email))) return { ok: false, step: 'email_refill' };
  var btns = document.querySelectorAll('button');
  var btn = null;
  for (var i = 0; i < btns.length; i++) {
    var b = btns[i];
    if (!visible(b) || b.disabled) continue;
    var label = ((b.getAttribute('aria-label') || '') + ' ' + (b.textContent || '')).trim();
    if (SOCIAL.test(label)) continue;
    if (label.indexOf('이메일 로그인') >= 0 || label.indexOf('로그인') >= 0 && b.type === 'submit') { btn = b; break; }
  }
  if (!btn) {
    var form = pwEl.closest('form');
    var sb = form && form.querySelector("button[type='submit']");
    if (sb && visible(sb) && !SOCIAL.test(sb.textContent || '')) btn = sb;
  }
  if (!btn) return { ok: false, step: 'button' };
  btn.click();
  return { ok: true };
}

async function waitProSession(tabId, ms) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    await sleep(250);
    const t = await chrome.tabs.get(tabId).catch(() => null);
    if (!t) return false;
    const url = t.pendingUrl || t.url || '';
    if (isProSession(url)) return true;
    if (/accounts\.kakao\.com|nid\.naver\.com/.test(url)) return false;
    // 로그인이 끝나 숨고 첫 화면 등으로 넘어가면 기다리지 말고 바로 채팅 목록으로
    if (/^https:\/\/([a-z0-9-]+\.)?soomgo\.com/.test(url) && !/\/login|\/sign/.test(url)) {
      const authed = await runSafe(tabId, function () { return (document.cookie || '').indexOf('authToken=') >= 0; });
      if (authed) {
        await navigate(tabId, CHAT_LIST_URL, 300);
        const t2 = await chrome.tabs.get(tabId).catch(() => null);
        return Boolean(t2 && isProSession(t2.url));
      }
    }
  }
  return false;
}

/** 이메일 로그인 브랜드 — 숨고 로그인 화면을 채워 로그인 (비밀번호는 저장하지 않는다) */
async function autoLogin(tabId, login) {
  if (!login || login.mode !== 'email' || !login.email || !login.password) return { ok: false, reason: 'no_login' };
  for (let attempt = 0; attempt < 2; attempt++) {
    await navigate(tabId, LOGIN_URL, 300);
    const t0 = await chrome.tabs.get(tabId);
    if (isProSession(t0.url)) return { ok: true };
    await dismissOverlays(tabId, 2);
    const r = await runSafe(tabId, fillSoomgoLoginInPage, [login.email, login.password]);
    await chrome.storage.session.set({ lastFill: { at: Date.now(), attempt, r: r || null } });
    if (!r || !r.ok) {
      if (attempt === 0) continue;
      return { ok: false, reason: (r && r.step) || 'fill' };
    }
    let ok = await waitProSession(tabId, 12000);
    if (!ok) {
      const err = await runSafe(tabId, function () {
        var t = document.body ? document.body.innerText : '';
        var m = t.match(/[^\n]*(일치하지|올바르지|확인해 주세요|잘못|실패|인증|보안)[^\n]*/);
        return m ? m[0].slice(0, 120) : null;
      });
      await chrome.storage.session.set({ lastLoginError: err || null });
    }
    if (!ok) {
      // 로그인 뒤 숨고 첫 화면으로 가는 경우 — 채팅으로 가 본다
      const t = await chrome.tabs.get(tabId);
      if (!/\/login|\/sign/.test(t.url || '')) {
        await navigate(tabId, CHAT_LIST_URL, 300);
        ok = isProSession((await chrome.tabs.get(tabId)).url);
      }
    }
    if (ok) return { ok: true };
  }
  return { ok: false, reason: 'still_login' };
}

/** 로그아웃 — 숨고 페이지 쿠키·저장소를 비운다 */
async function logoutSoomgo(tabId) {
  await clearCookies();
  const t = await chrome.tabs.get(tabId).catch(() => null);
  // 이미 숨고 화면이면 그 자리에서 비운다(숨고 첫 화면을 새로 받지 않아 빠름)
  if (!t || !/^https:\/\/soomgo\.com\//.test(t.url || '')) await navigate(tabId, SOOMGO_ORIGIN + '/login', 200);
  await restoreStorage(tabId, {});
  await clearCookies();
}

/** 지금 숨고 창이 이 브랜드로 로그인돼 있게 만든다 (보관본 → 자동 로그인 → 로그인 화면) */
async function ensureBrandLogin(tab, key, login, prevAccount) {
  let st = await status({ light: true });
  const hasCreds = Boolean(login && login.mode === 'email' && login.email && login.password);
  const fits = async () => {
    if (!st.loggedIn) return false;
    const byId = await userIdFits(key, await soomgoUserId());
    if (byId === false) return false; // 다른 브랜드 계정 번호
    if (byId === true) return true;
    // 이 브랜드 계정 번호를 아직 모른다 — 자동 로그인 정보가 있으면 한 번 새로 로그인해 확실히 한다
    if (hasCreds) return false;
    return (!st.account || (await accountFitsBrand(key, st.account))) && !(prevAccount && st.account === prevAccount);
  };
  if (await fits()) {
    if (st.page !== 'chat_list' && st.page !== 'chat_room') await navigate(tab.id, CHAT_LIST_URL, 900);
    return { st: await status(), via: 'session' };
  }
  if (login && login.mode === 'email' && login.email && login.password) {
    await logoutSoomgo(tab.id);
    const r = await autoLogin(tab.id, login);
    st = await status({ light: true });
    if (r.ok && st.loggedIn) {
      // 이 브랜드 숨고 계정(설정의 이메일)으로 막 로그인했다 — 이 번호가 이 브랜드 계정
      await rememberUserId(key, await soomgoUserId());
      await saveSessionFor(key, await chrome.tabs.get(tab.id));
      if (st.account) await rememberAccount(key, st.account);
      await chrome.storage.local.set({ pendingLoginKey: null });
      if (st.page !== 'chat_list' && st.page !== 'chat_room') await navigate(tab.id, CHAT_LIST_URL, 900);
      return { st: await status(), via: 'auto_login' };
    }
    return { st, via: 'auto_login_failed', reason: r.reason };
  }
  if (st.loggedIn) await logoutSoomgo(tab.id);
  await chrome.storage.local.set({ pendingLoginKey: key });
  await navigate(tab.id, LOGIN_URL, 1000);
  return { st: await status(), via: login && login.mode === 'kakao' ? 'kakao_manual' : 'manual' };
}

/** CRM 작업 브랜드에 맞춰 숨고 로그인을 바꾼다. args: { key, name, login?: { email, password, mode } } */
async function useBrand(args) {
  const key = String(args?.key || '').trim();
  const name = String(args?.name || '').trim() || null;
  const login = args?.login || null;
  if (!key) throw codeErr('BAD_ARGS', '브랜드 정보가 없습니다.');
  const cur = await currentBrand();
  const tab = await findSoomgoTab();
  if (!tab) throw codeErr('NO_WINDOW', '숨고 창이 없습니다. 「숨고 연동」을 다시 켜 주세요.');
  const v0 = await chrome.storage.local.get(['brandAccounts']);
  const accounts = v0.brandAccounts || {};
  // 처음 쓰는 PC — 지금 크롬의 숨고 로그인을 이 브랜드 것으로 받아들인다(지우지 않는다)
  const hasCreds = Boolean(login && login.mode === 'email' && login.email && login.password);
  if (!cur?.key && isProSession(tab.url) && !hasCreds) {
    await chrome.storage.local.set({ currentBrand: { key, name } });
    await saveSessionFor(key, tab);
    return { ...(await status()), switched: false, adopted: true };
  }
  const switching = cur?.key !== key;
  const prevAccount = switching && cur?.key ? accounts[cur.key] || null : null;
  if (switching) {
    // 1) 지금 브랜드 로그인 보관 (그 브랜드 계정일 때만)
    if (cur?.key && isProSession(tab.url)) {
      // 계정 번호가 그 브랜드 것으로 확인될 때만 보관(다른 브랜드 로그인을 잘못 보관하지 않게)
      const byId = await userIdFits(cur.key, await soomgoUserId());
      const acc = await runSafe(tab.id, readAccountInPage);
      if (byId === true || (byId === null && (!acc || (await accountFitsBrand(cur.key, acc))))) await saveSessionFor(cur.key, tab);
    }
    await chrome.storage.local.set({ currentBrand: { key, name }, pendingLoginKey: null });
    // 2) 바꿀 브랜드 보관본이 있으면 먼저 넣어 본다
    const v = await chrome.storage.local.get('brandSessions');
    const saved = (v.brandSessions || {})[key] || null;
    await logoutSoomgo(tab.id);
    if (saved) {
      // 쿠키는 원래 모양(soomgo.com/도메인 전체) 그대로 먼저 넣고, 확장 쿠키 기능으로 안 보이던 것만 페이지에서 채운다
      await restoreCookies(saved.cookies);
      await restoreStorage(tab.id, saved.storage, { keepCookies: true });
      await normalizeSoomgoCookies();
      await navigate(tab.id, CHAT_LIST_URL, 1200);
    }
  } else if (name && cur?.name !== name) {
    await chrome.storage.local.set({ currentBrand: { key, name } });
  }
  // 3) 이 브랜드로 로그인돼 있게 (보관본이 안 살아나면 자동 로그인, 카카오는 직접)
  const r = await ensureBrandLogin(tab, key, login, prevAccount);
  await chrome.storage.session.set({
    lastUseBrand: { at: Date.now(), switching, via: r.via, reason: r.reason || null, loginMode: login ? login.mode : null, hasEmail: Boolean(login && login.email), loggedIn: r.st.loggedIn, page: r.st.page },
  });
  const expected = accounts[key] || null;
  return {
    ...r.st,
    switched: switching,
    via: r.via,
    loginFailReason: r.reason || null,
    needLogin: !r.st.loggedIn,
    expectedAccount: expected,
    accountMismatch: Boolean(expected && r.st.account && expected !== r.st.account),
  };
}

/** 상담사가 숨고 창에서 로그인을 마치면 그 상태를 지금 브랜드로 보관 */
async function saveCurrentSession() {
  const cur = await currentBrand();
  const tab = await findSoomgoTab();
  if (!cur?.key || !tab || !isProSession(tab.url)) return { ok: false, code: 'NOT_LOGGED_IN', error: '숨고 창에 로그인한 뒤 다시 눌러 주세요.' };
  await saveSessionFor(cur.key, tab);
  const account = await runSafe(tab.id, readAccountInPage);
  await rememberAccount(cur.key, account);
  return { ok: true, brand: cur, account };
}

// ───────────── 가리는 창·숨고 화면 도우미 ─────────────
async function dismissOverlays(tabId, maxRounds = 2) {
  let closed = 0;
  for (let i = 0; i < maxRounds; i++) {
    const blocking = await runSafe(tabId, SG.isBlockingOverlay);
    if (!blocking) break;
    let ok = await runSafe(tabId, SG.dismissBlocking);
    if (!ok) ok = await runSafe(tabId, SG.dismissMaintenance);
    if (!ok) break;
    closed++;
    await sleep(DELAY * 0.3);
  }
  return closed;
}

function customerMessagesInPage() {
  var msgs = [];
  var allLi = document.querySelectorAll('li');
  for (var i = 0; i < allLi.length; i++) {
    var li = allLi[i];
    if (window.getComputedStyle(li).textAlign === 'right') continue;
    var text = (li.textContent || '').replace(/오전|오후|안읽음|읽음/g, '').trim();
    if (text.length > 1) msgs.push(text);
  }
  return msgs;
}
function hiredOtherInPage() {
  return ((document.body && document.body.innerText) || '').indexOf('다른 고수를 고용함') >= 0;
}

// ───────────── AI 상담봇 학습용: 지난 대화 읽기 (읽기만, 아무것도 보내지 않는다) ─────────────
/** 방 안 대화를 처음부터 읽는다. from: c 고객 · p 우리 · s 숨고 안내 · d 날짜 */
function transcriptInPage() {
  var box = document.querySelector('.chat-messages ul');
  if (!box) return null;
  var out = [];
  var lis = box.children;
  for (var i = 0; i < lis.length; i++) {
    var li = lis[i];
    if (li.tagName !== 'LI') continue;
    var dateEl = li.querySelector(':scope > .date');
    if (dateEl) {
      out.push({ from: 'd', text: (dateEl.innerText || '').replace(/\s+/g, ' ').trim() });
      continue;
    }
    if (li.querySelector('.notice-text-box')) continue; // 숨고 고정 안내문
    var right = window.getComputedStyle(li).textAlign === 'right';
    var raw = (li.innerText || '').split('\n').map(function (x) { return x.trim(); }).filter(Boolean);
    var time = '';
    var lines = [];
    for (var j = 0; j < raw.length; j++) {
      var ln = raw[j];
      if (/^(안읽음|읽음)$/.test(ln)) continue;
      var tm = ln.match(/^(?:(?:안읽음|읽음)\s*)?((?:오전|오후)\s*\d{1,2}:\d{2})$/);
      if (tm) { time = tm[1]; continue; }
      lines.push(ln);
    }
    // 긴 글은 숨고가 「전체보기」로 접어 보여 준다 — 화면에는 잘린 글만 있으므로, 숨고가 들고 있는 원래 글을 쓴다
    var hasMore = false;
    for (var m = lines.length - 1; m >= 0; m--) {
      if (lines[m] === '전체보기') {
        hasMore = true;
        lines.splice(m, 1);
      }
    }
    if (hasMore) {
      try {
        var bubbles = li.querySelectorAll('.message-bubble');
        for (var b = 0; b < bubbles.length; b++) {
          var vm = bubbles[b].__vue__;
          var fullText = vm && vm.message && typeof vm.message.message === 'string' ? vm.message.message : '';
          if (fullText && fullText.length >= lines.join('\n').length - 20) {
            lines = fullText.split('\n').map(function (x) { return x.trim(); }).filter(Boolean);
            break;
          }
        }
      } catch (e) {
        /* 원래 글을 못 찾으면 화면에 보이는 데까지만 */
      }
    }
    var imgEls = li.querySelectorAll('.image-grid-section img, .group-message img, img.chat-image');
    var imgs = imgEls.length;
    var imgUrls = [];
    for (var q = 0; q < imgEls.length && imgUrls.length < 10; q++) {
      var su = imgEls[q].currentSrc || imgEls[q].src || imgEls[q].getAttribute('data-src') || '';
      if (/^https:\/\//.test(su) && su.length <= 600 && imgUrls.indexOf(su) < 0) imgUrls.push(su);
    }
    // 화면에 사진이 아직 안 그려졌거나(늦게 불러옴) 주소가 비어 있으면, 숨고가 들고 있는 메시지 정보(files.images)에서 주소를 꺼낸다
    if (imgUrls.length < Math.min(imgs || 1, 10)) {
      try {
        var nodes = li.querySelectorAll('*');
        for (var v = 0; v < nodes.length && imgUrls.length < 10; v++) {
          var vmm = nodes[v].__vue__ && nodes[v].__vue__.message;
          if (!vmm || typeof vmm !== 'object') continue;
          var list = [];
          if (vmm.files && Array.isArray(vmm.files.images)) list = list.concat(vmm.files.images);
          if (Array.isArray(vmm.files)) list = list.concat(vmm.files);
          if (vmm.file) list.push(vmm.file);
          for (var w = 0; w < list.length && imgUrls.length < 10; w++) {
            var f = list[w];
            var fu = typeof f === 'string' ? f : f && (f.file || f.url || f.thumbnail || '');
            var isImg = typeof f === 'string' || !f.type || /IMAGE/i.test(String(f.type));
            if (isImg && typeof fu === 'string' && /^https:\/\//.test(fu) && fu.length <= 600 && imgUrls.indexOf(fu) < 0) imgUrls.push(fu);
          }
          if (list.length) break;
        }
        if (!imgs && imgUrls.length) imgs = imgUrls.length;
      } catch (e) {
        /* 메시지 정보를 못 읽으면 화면에 보이는 사진만 */
      }
    }
    var isSystem = !right && (!!li.querySelector('[class*="system-"]') || /^(숨고 알리미|거래가 성사됐다면|고객이 견적을|고객에게 고용을|고용이 완료|숨고페이|안전결제|리뷰를 요청)/.test(lines[0] || ''));
    var isQuote = li.classList.contains('is-quote-msg');
    var text = lines.join('\n');
    if (imgs && !text) text = '[사진 ' + imgs + '장]';
    else if (imgs) text += '\n[사진 ' + imgs + '장]';
    if (isQuote) text = '[견적서] ' + text;
    if (!text) continue;
    var item = { from: isSystem ? 's' : right ? 'p' : 'c', text: text.slice(0, 3000), time: time };
    if (imgUrls.length) item.images = imgUrls;
    out.push(item);
  }
  return out;
}
/** 옛 대화가 위에 더 있으면 불러온다(맨 위로 올림). 지금 줄 수를 돌려준다 */
function transcriptLoadOlderInPage() {
  var box = document.querySelector('.chat-messages');
  if (!box) return -1;
  var ul = box.querySelector('ul');
  var first = ul && ul.children[0];
  var el = box;
  for (var i = 0; i < 6 && el; i++) {
    if (el.scrollHeight > el.clientHeight + 20) el.scrollTop = 0;
    el = el.parentElement;
  }
  if (first && first.scrollIntoView) first.scrollIntoView({ block: 'center' });
  window.scrollTo(0, 0);
  return ul ? ul.children.length : 0;
}
/** 채팅 목록 위쪽 갈래(전체·상담 중·내 고용)를 누른다 */
function listPickFilterInPage(label) {
  var els = document.querySelectorAll('button, a, [role="tab"], li, span');
  for (var i = 0; i < els.length; i++) {
    var e = els[i];
    if ((e.textContent || '').trim() !== label) continue;
    var r = e.getBoundingClientRect();
    if (r.width < 20 || r.height < 16 || r.top > 400) continue;
    e.click();
    return true;
  }
  return false;
}
/**
 * 채팅 목록에서 다음 20개를 불러온다. 지금 보이는 방 수를 돌려준다.
 * 숨고는 마지막 방 바로 아래가 화면에 "들어올 때" 다음 묶음을 부른다 — 조금 위로 갔다가 마지막 방을 화면 가운데로 내린다.
 * (창 넓이·스크롤 상자가 달라도 되게 scrollIntoView 로)
 */
function listLoadMoreInPage() {
  var links = document.querySelectorAll('a[href*="/pro/chats/"]');
  var last = links[links.length - 1];
  if (!last) return 0;
  var back = links[Math.max(0, links.length - 6)];
  back.scrollIntoView({ block: 'start' });
  setTimeout(function () {
    last.scrollIntoView({ block: 'center' });
  }, 250);
  return links.length;
}
/**
 * 목록 줄마다 숨고 화면이 들고 있는 자료(chatItem)에서 고객번호·즐겨찾기·고용 상태를 읽고,
 * 실시간 신호로 받은 「접속 중」(window.__cbWsPresence, ws-hook.js)을 고객번호로 붙인다. 읽기만 한다.
 * online: true 접속 중 · false 아님 · null 모름(신호를 아직 못 받음)
 */
function listMetaInPage() {
  var out = [];
  var P = window.__cbWsPresence || {};
  var as = document.querySelectorAll('a[href*="/pro/chats/"]');
  var seen = {};
  for (var i = 0; i < as.length && out.length < 60; i++) {
    var a = as[i];
    var m = (a.getAttribute('href') || '').match(/\/pro\/chats\/(\d+)/);
    if (!m || seen[m[1]]) continue;
    seen[m[1]] = 1;
    var item = null;
    try {
      var keys = Object.keys(a);
      var fk = null;
      for (var k = 0; k < keys.length; k++) if (keys[k].indexOf('__reactFiber') === 0) { fk = keys[k]; break; }
      var f = fk ? a[fk] : null;
      var d = 0;
      while (f && d < 15) {
        var pr = f.memoizedProps;
        if (pr && pr.chatItem && pr.chatItem.id != null) { item = pr.chatItem; break; }
        f = f.return;
        d++;
      }
    } catch (e) { item = null; }
    var userId = item && item.user && item.user.id != null ? String(item.user.id) : null;
    var pres = userId && P[userId] ? P[userId] : null;
    out.push({
      chatId: m[1],
      userId: userId,
      online: pres ? pres.active === true : null,
      onlineAt: pres ? pres.at : null,
      favorite: item && typeof item.is_favorite === 'boolean' ? item.is_favorite : null,
      hireStatus: item && item.hire_status != null ? String(item.hire_status) : null,
      otherHire: item && item.other_provider_hire_status != null ? String(item.other_provider_hire_status) : null,
      status: item && item.status ? String(item.status) : null,
      leaved: item && item.user && typeof item.user.is_leaved === 'boolean' ? item.user.is_leaved : null,
    });
  }
  return out;
}
/** 채팅 목록의 방들을 읽는다(알림 감시 도구와 따로 — 화면을 새로 열어도 항상 된다) */
function learnRowsInPage(max) {
  var out = [];
  var seen = {};
  var as = document.querySelectorAll('a[href*="/pro/chats/"]');
  for (var i = 0; i < as.length; i++) {
    if (max && out.length >= max) break;
    var a = as[i];
    var m = (a.getAttribute('href') || '').match(/\/pro\/chats\/(\d+)/);
    if (!m || seen[m[1]]) continue;
    seen[m[1]] = 1;
    var row = a.closest('li') || a;
    var txt = row.innerText || row.textContent || '';
    var lines = txt.split('\n').map(function (x) { return x.trim(); }).filter(Boolean);
    var unread = 0;
    var els = row.querySelectorAll('span,div,p,strong,em,i');
    for (var j = 0; j < els.length; j++) {
      var e = els[j];
      if (e.children.length) continue;
      var t = (e.textContent || '').trim();
      if (!/^\d{1,3}\+?$/.test(t)) continue;
      var r = e.getBoundingClientRect();
      if (r.width < 12 || r.width > 48 || r.height < 12 || r.height > 48) continue;
      unread = parseInt(t, 10) || 1;
      break;
    }
    var name = null;
    for (var k = 0; k < lines.length; k++) {
      if (/^(내 고용|다른 고수를 고용함)$/.test(lines[k])) continue;
      name = lines[k];
      break;
    }
    var region = null;
    for (var k2 = 0; k2 < lines.length; k2++) {
      var rm = lines[k2].match(/([가-힣]+(?:시|도)\s[가-힣0-9\s]+)$/);
      if (rm && lines[k2].length < 50 && lines[k2] !== name) { region = rm[1].trim(); break; }
    }
    // 마지막 말 한 줄(이름·서비스 줄·시각·금액·숫자를 뺀 첫 줄)
    var preview = null;
    for (var k3 = 0; k3 < lines.length; k3++) {
      var ln = lines[k3];
      if (ln === name) continue;
      if (/^(내 고용|다른 고수를 고용함|스마트견적)$/.test(ln)) continue;
      // 서비스 줄·가운뎃점·지역이 따로따로 나오는 화면
      if (/^[•·]$/.test(ln)) {
        var nx = lines[k3 + 1] || '';
        if (/청소|이사|입주/.test(lines[k3 - 1] || '') && nx.length < 30 && /[가-힣]+(시|군|구|동|읍|면)/.test(nx)) {
          if (!region) region = nx;
          k3++;
        }
        continue;
      }
      if (ln.length < 20 && /(청소업체|청소 업체)$/.test(ln)) continue;
      // 주소만 따로 한 줄로 나오는 화면(서울 강남구 역삼동) — 마지막 말이 아니다
      if (ln.length < 30 && /^(서울|경기|인천|부산|대구|광주|대전|울산|세종|강원|충북|충남|전북|전남|경북|경남|제주)[가-힣]*\s[가-힣0-9\s]+$/.test(ln)) {
        region = ln;
        continue;
      }
      if (/[•·]/.test(ln) && /(청소|이사|입주|견적|원 부터)/.test(ln)) {
        if (!region && /청소|이사|입주/.test(ln)) region = ln.split(/[•·]/).pop().trim() || null;
        continue;
      }
      if (/^(오전|오후)\s?\d|^어제$|^\d{1,2}월\s?\d|^\d{4}\.|^\d+(분|시간|일) 전$|^방금/.test(ln)) continue;
      if (/^총\s?[\d,]+원/.test(ln) || /^\d{1,3}\+?$/.test(ln)) continue;
      preview = ln;
      break;
    }
    // 목록에 보이는 마지막 대화 시각(오전 10:51 · 어제 · 12월 3일 …)
    var timeText = null;
    for (var k4 = 0; k4 < lines.length; k4++) {
      if (/^(오전|오후)\s?\d|^어제$|^\d{1,2}월\s?\d|^\d{4}\.|^\d+(분|시간|일) 전$|^방금/.test(lines[k4]) && lines[k4].length < 16) { timeText = lines[k4]; break; }
    }
    // 그림으로 그려진 이모지는 글자로 안 읽힌다 — 그림 설명(alt)에 든 이모지를 따로 모은다
    var emoji = '';
    var imgs = row.querySelectorAll('img[alt]');
    for (var q = 0; q < imgs.length; q++) {
      var alt = (imgs[q].getAttribute('alt') || '').trim();
      if (alt && alt.length <= 8 && /[^\x00-\x7F]/.test(alt) && !/[가-힣]/.test(alt)) emoji += alt;
    }
    out.push({
      chatId: m[1],
      customerName: name,
      emoji: emoji || null,
      // 그 줄에 보이는 글 전부 — 「고객 갖고오기」가 조건 말·이모지를 여기서 찾는다
      rowText: lines.filter(function (x) {
        return !(x.length < 20 && /업체$/.test(x)) && !(/[•·]/.test(x) && /(청소|이사|입주|견적|원 부터)/.test(x));
      }).join(' ').slice(0, 400),
      timeText: timeText,
      unreadCount: unread,
      hiredMe: txt.indexOf('내 고용') >= 0,
      hiredOther: txt.indexOf('다른 고수를 고용함') >= 0,
      region: region,
      preview: preview,
    });
  }
  return out;
}
async function listRoomsForLearning(args) {
  await requireRightAccount();
  const tab = await requireTab();
  if (pageMode(tab.url) !== 'chat_list') await navigate(tab.id, CHAT_LIST_URL, 1200);
  // 가려진 창은 목록을 더 불러오지 않는다 — 숨고 창을 앞으로
  await chrome.windows.update(tab.windowId, { focused: true, state: 'normal' }).catch(() => {});
  const want = Math.min(1500, Math.max(10, Number(args?.limit) || 60));
  const countInPage = function () { return document.querySelectorAll('a[href*="/pro/chats/"]').length; };
  // 목록이 그려질 때까지 기다린다
  for (let i = 0; i < 25; i++) {
    if ((Number(await runSafe(tab.id, countInPage)) || 0) > 0) break;
    await sleep(400);
  }
  // 숨고 목록 갈래는 주소로 고른다 (내 고용 = is_hired, 상담 중 = is_negotiating)
  const filterKey = { consulting: 'is_negotiating', hired: 'is_hired' }[String(args?.filter || '')] || null;
  const curUrl = ((await chrome.tabs.get(tab.id).catch(() => null)) || {}).url || '';
  const curFilter = (curUrl.match(/[?&]filter=([a-z_]+)/) || [])[1] || null;
  if (curFilter !== filterKey) {
    await navigate(tab.id, filterKey ? `${CHAT_LIST_URL}?filter=${filterKey}` : CHAT_LIST_URL, 1200);
    for (let i = 0; i < 25; i++) {
      if ((Number(await runSafe(tab.id, countInPage)) || 0) > 0) break;
      await sleep(400);
    }
  }
  const steps = [];
  let count = 0;
  let stall = 0;
  for (let i = 0; i < 120; i++) {
    const n = Number(await runSafe(tab.id, listLoadMoreInPage)) || 0;
    if (steps.length < 40) steps.push(n);
    if (n >= want) break;
    stall = n === count ? stall + 1 : 0;
    if (stall >= 4) break; // 더 없음
    count = n;
    await sleep(1500);
  }
  let rows = [];
  for (let i = 0; i < 4 && !rows.length; i++) {
    const got = await runSafe(tab.id, learnRowsInPage);
    rows = Array.isArray(got) ? got.filter((r) => r && r.chatId) : [];
    if (!rows.length) await sleep(800);
  }
  const debug = { steps, anchors: Number(await runSafe(tab.id, countInPage)), width: await runSafe(tab.id, function () { return window.innerWidth; }), url: ((await chrome.tabs.get(tab.id).catch(() => null)) || {}).url || null };
  await runSafe(tab.id, function () { window.scrollTo(0, 0); });
  if (!rows.length) {
    const e = codeErr('LIST_EMPTY', '숨고 채팅 목록을 읽지 못했어요. 숨고 창이 채팅 목록 화면인지 확인한 뒤 다시 눌러 주세요.');
    e.debug = debug;
    throw e;
  }
  return { ok: true, rows: rows.slice(0, want), debug };
}
async function readTranscriptForLearning(args) {
  await requireRightAccount();
  const chatId = String(args?.chatId || '').trim();
  if (!/^\d+$/.test(chatId)) throw codeErr('BAD_ARGS', '채팅방 번호가 올바르지 않습니다.');
  await openRoom({ chatId });
  const tab = await requireTab();
  let prev = -1;
  let same = 0;
  for (let i = 0; i < 24; i++) {
    const n = Number(await runSafe(tab.id, transcriptLoadOlderInPage));
    same = n > 0 && n === prev ? same + 1 : 0;
    if (same >= 2) break; // 두 번 연속 그대로면 맨 처음까지 온 것
    prev = n;
    await sleep(600);
  }
  const messages = (await runSafe(tab.id, transcriptInPage)) || [];
  const header = await runSafe(tab.id, SG.getHeaderName);
  const hiredOther = Boolean(await runSafe(tab.id, hiredOtherInPage));
  // 요청서(고객이 견적 요청 때 적은 평수·날짜 등)도 같이 읽는다 — 봇이 이미 적힌 것을 다시 묻지 않게
  let request = null;
  if (args?.withRequest) {
    try {
      const rq = (await extractCustomerRequest(tab.id)) || {};
      const memo = SGP.buildMemo(rq) || '';
      request = {
        pyeong: rq.pyeong || null,
        region: rq.region || null,
        preferredDate: rq.preferredDate || null,
        serviceType: rq.serviceType || null,
        memo: memo && !SGP.isBoilerplate(memo) && !SGP.isSidebarNavMemo(memo) && !SGP.isChatScrapeMemo(memo) ? memo.slice(0, 1500) : null,
      };
      if (!request.pyeong && !request.region && !request.preferredDate && !request.memo) request = null;
    } catch (e) {
      request = null;
    }
  }
  return {
    ok: true,
    chatId,
    customerName: typeof header === 'string' && header.trim() ? header.trim() : null,
    hiredOther,
    messages,
    request,
  };
}

// ───────────── 고객 요청 창 (CustomerRequestManager) ─────────────
const REQ_ITEMS = `.modal.show li[data-name='request-item'], [id*='BV_modal_body'] li[data-name='request-item'], .mobile-full-modal li[data-name='request-item']`;
function hasRequestItemsInPage(sel) {
  return document.querySelectorAll(sel).length > 0;
}

async function readRequestOnce(tabId) {
  let raw = await runSafe(tabId, SG.extractBvRequest);
  if (!raw || typeof raw !== 'object') raw = await runSafe(tabId, SG.extractRequest);
  return SGP.shapeRequestRaw(raw);
}

async function waitRequestReady(tabId, timeoutMs = 8000) {
  const end = Date.now() + timeoutMs;
  let stable = 0;
  let lastCount = -1;
  while (Date.now() < end) {
    if (!(await runSafe(tabId, SG.isRequestOpen))) {
      stable = 0;
      await sleep(100);
      continue;
    }
    const data = (await readRequestOnce(tabId)) || {};
    const n = SGP.cleanPairCount(data);
    if (SGP.isComplete(data)) {
      stable = n === lastCount && n > 0 ? stable + 1 : 1;
      lastCount = n;
      if (stable >= 2) return true;
      await sleep(250);
    } else {
      stable = 0;
      lastCount = -1;
      await sleep(100);
    }
  }
  return SGP.isComplete((await readRequestOnce(tabId)) || {});
}

async function tryOpenVia(tabId, fn, waitMs) {
  const clicked = await runSafe(tabId, fn);
  if (!clicked) return false;
  await sleep(DELAY * 0.35);
  if (!(await runSafe(tabId, hasRequestItemsInPage, [REQ_ITEMS]))) {
    await runSafe(tabId, SG.clickRequestDetailTab);
    await sleep(DELAY * 0.25);
  }
  if (await runSafe(tabId, hasRequestItemsInPage, [REQ_ITEMS])) return true;
  return waitRequestReady(tabId, waitMs);
}

async function closeRequest(tabId) {
  for (let i = 0; i < 5; i++) {
    if (!(await runSafe(tabId, SG.isRequestOpen))) return true;
    await runSafe(tabId, SG.closeRequest);
    await sleep(DELAY * 0.28);
  }
  await runSafe(tabId, function () {
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true }));
  });
  await sleep(DELAY * 0.22);
  return !(await runSafe(tabId, SG.isRequestOpen));
}

async function openRequest(tabId) {
  await dismissOverlays(tabId, 2);
  if (await runSafe(tabId, SG.isRequestOpen)) {
    const d = await readRequestOnce(tabId);
    if (d && SGP.isComplete(d)) return true;
  }
  for (const fn of [SG.openProfileRequest, SG.openCustomerRequestView, SG.openInlineRequestView, SG.openRequestByHeader]) {
    await dismissOverlays(tabId, 2);
    if (await tryOpenVia(tabId, fn, 4000)) return true;
    const open = await runSafe(tabId, SG.isRequestOpen);
    const items = await runSafe(tabId, hasRequestItemsInPage, [REQ_ITEMS]);
    if (open && items) return true;
    if (open && !items) {
      await closeRequest(tabId);
      await sleep(DELAY * 0.2);
    }
  }
  const open = await runSafe(tabId, SG.isRequestOpen);
  return Boolean(open && (await runSafe(tabId, hasRequestItemsInPage, [REQ_ITEMS])));
}

/** 정보 갖고온 뒤 숨고 화면에 남은 창(요청서·프로필·전화 창 등)을 모두 닫는다 */
function closeOpenWindowsInPage() {
  function vis(el) {
    if (!el || !el.getBoundingClientRect) return false;
    var r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) return false;
    var st = getComputedStyle(el);
    return st.display !== 'none' && st.visibility !== 'hidden' && parseFloat(st.opacity || '1') > 0.05;
  }
  var hosts = document.querySelectorAll('.modal.show, [id*="BV_modal_outer"], .mobile-full-modal, [role="dialog"], [aria-modal="true"]');
  var closed = 0;
  for (var i = 0; i < hosts.length; i++) {
    var h = hosts[i];
    if (!vis(h)) continue;
    var btns = h.querySelectorAll('button, [role="button"], a');
    var hit = null;
    for (var j = 0; j < btns.length && !hit; j++) {
      var b = btns[j];
      if (!vis(b)) continue;
      var lab = ((b.getAttribute('aria-label') || '') + ' ' + (b.getAttribute('title') || '') + ' ' + (b.className && b.className.baseVal == null ? b.className : '')).toLowerCase();
      var txt = (b.textContent || '').replace(/\s+/g, '').trim();
      if (/닫기|close|btn-close/.test(lab) || txt === '닫기' || txt === '×' || txt === '✕' || txt === 'X') hit = b;
    }
    if (hit) {
      hit.click();
      closed++;
    }
  }
  var ev = { key: 'Escape', code: 'Escape', keyCode: 27, which: 27, bubbles: true };
  try {
    (document.activeElement || document.body).dispatchEvent(new KeyboardEvent('keydown', ev));
    document.dispatchEvent(new KeyboardEvent('keydown', ev));
  } catch (e) {}
  var bd = document.querySelector('.modal-backdrop, [class*="backdrop"]');
  if (bd && vis(bd)) {
    bd.click();
    closed++;
  }
  return closed;
}
function anyOpenWindowInPage() {
  var hosts = document.querySelectorAll('.modal.show, [id*="BV_modal_outer"], .mobile-full-modal, [role="dialog"], [aria-modal="true"]');
  for (var i = 0; i < hosts.length; i++) {
    var r = hosts[i].getBoundingClientRect();
    var st = getComputedStyle(hosts[i]);
    if (r.width > 2 && r.height > 2 && st.display !== 'none' && st.visibility !== 'hidden') return true;
  }
  return false;
}
async function closeAllWindows(tabId, roomUrl) {
  for (let i = 0; i < 4; i++) {
    if (!(await runSafe(tabId, anyOpenWindowInPage))) break;
    await runSafe(tabId, closeOpenWindowsInPage);
    await sleep(200);
  }
  // 창을 열면서 주소가 바뀐 경우(요청서 화면 등) 원래 채팅방 주소로 되돌린다
  if (roomUrl) {
    const t = await chrome.tabs.get(tabId).catch(() => null);
    const now = String(t?.url || '').split('#')[0];
    const path = (u) => u.split('?')[0].replace(/\/$/, '');
    // 같은 방 안의 다른 화면(요청서 등)일 때만 — 사용자가 다른 방으로 옮겼으면 건드리지 않는다
    if (t && now && path(now) !== path(roomUrl) && path(now).startsWith(path(roomUrl))) {
      await runSafe(tabId, function () { history.back(); });
      await sleep(400);
    }
  }
}

async function extractCustomerRequest(tabId) {
  const empty = {};
  await dismissOverlays(tabId, 2);
  // 전화 창이 열려 있으면 먼저 닫는다
  if (await isCallModalOpen(tabId)) await closeCallModal(tabId);
  const header = await runSafe(tabId, SG.getHeaderName);
  const headerName = typeof header === 'string' && header.trim() ? header.trim() : null;
  if (headerName) empty.customerName = headerName;
  await closeRequest(tabId);
  await sleep(DELAY * 0.15);
  if (!(await openRequest(tabId))) return empty;
  await waitRequestReady(tabId, 8000);
  let best = {};
  // 요청서를 빠짐없이 읽을 때까지 본다: 기본 질문(건물·방·화장실·면적·희망일·지역)이 다 있고,
  // 두 번 연달아 질문 수가 같아야 끝낸다(화면이 덜 그려진 채 읽고 끝내지 않게).
  const readRounds = async (rounds) => {
    let lastCount = -1;
    for (let i = 0; i < rounds; i++) {
      if (i > 0) await sleep(300);
      if (!(await runSafe(tabId, SG.isRequestOpen))) break;
      const data = (await readRequestOnce(tabId)) || {};
      if (headerName && !data.customerName) data.customerName = headerName;
      best = SGP.mergePayload(best, data);
      // 메모는 항상 「가장 많이 읽은 질문·답」 전체로 다시 만든다 — 메모가 원본(통째 복사본)이다
      const memo = SGP.buildMemo({ requestPairs: best.requestPairs });
      if (memo) best.requestMemo = memo;
      const count = SGP.cleanPairCount(best);
      const steady = count > 0 && count === lastCount;
      lastCount = count;
      if (steady && SGP.isComplete(best) && !SGP.missingBasics(best).length) break;
    }
  };
  await readRounds(6);
  if (SGP.missingBasics(best).length) {
    // 기본 질문이 빠졌으면 요청서를 닫았다 다시 열어 한 번 더 읽는다
    await closeRequest(tabId);
    await sleep(DELAY * 0.2);
    if (await openRequest(tabId)) {
      await waitRequestReady(tabId, 6000);
      await readRounds(5);
    }
  }
  best.requestMissing = SGP.missingBasics(best);
  if (headerName && !best.customerName) best.customerName = headerName;
  await closeRequest(tabId);
  await sleep(DELAY * 0.12);
  return best;
}

// ───────────── 전화(안심번호) 창 (CallModalManager) ─────────────
async function callModalText(tabId) {
  const t = await runSafe(tabId, SG.callModalText);
  return typeof t === 'string' ? t : '';
}
async function isCallModalOpen(tabId) {
  const t = await callModalText(tabId);
  return t.indexOf('안심번호') >= 0 || t.indexOf('숨고전화') >= 0;
}
async function closeCallModal(tabId) {
  for (let i = 0; i < 3; i++) {
    if (!(await isCallModalOpen(tabId))) return true;
    await runSafe(tabId, SG.closeCallModal);
    await sleep(DELAY * 0.22);
  }
  return !(await isCallModalOpen(tabId));
}
async function openCallModal(tabId) {
  await dismissOverlays(tabId, 2);
  if (await isCallModalOpen(tabId)) return true;
  for (let i = 0; i < 3; i++) {
    if (await runSafe(tabId, SG.openCallModal)) {
      await sleep(DELAY * 0.35);
      if (await isCallModalOpen(tabId)) return true;
    }
    await sleep(DELAY * 0.2);
  }
  return isCallModalOpen(tabId);
}
async function isPhoneConsultOpen(tabId) {
  return Boolean(await runSafe(tabId, SG.isPhoneConsultOpen));
}
async function closePhoneConsult(tabId) {
  for (let i = 0; i < 3; i++) {
    if (!(await isPhoneConsultOpen(tabId))) return true;
    await runSafe(tabId, SG.closePhoneConsult);
    await sleep(DELAY * 0.2);
  }
  return !(await isPhoneConsultOpen(tabId));
}
/** 전화상담을 요청한 방 — 숨고 창 채팅 목록에 「📞 전화요청」 표시용 (30일 보관) */
async function markPhoneRequested(chatId) {
  if (!chatId) return;
  const v = await chrome.storage.local.get(['soomgoPhoneRequested']);
  const m = v.soomgoPhoneRequested && typeof v.soomgoPhoneRequested === 'object' ? { ...v.soomgoPhoneRequested } : {};
  m[String(chatId)] = Date.now();
  const cut = Date.now() - 30 * 86400000;
  for (const k of Object.keys(m)) if (!(m[k] > cut)) delete m[k];
  await chrome.storage.local.set({ soomgoPhoneRequested: m });
}
/** 전화 아이콘 → 전화상담 요청하기 → 닫기 (고객에게 「전화상담 요청」이 간다) */
async function requestPhoneConsultation(tabId) {
  const r = await requestPhoneConsultationRaw(tabId);
  if (r === 'requested') {
    try {
      const t = await chrome.tabs.get(tabId);
      await markPhoneRequested(chatIdFromUrl(t.url));
    } catch {
      /* 표시는 못 남겨도 요청은 갔다 */
    }
  }
  return r;
}
async function requestPhoneConsultationRaw(tabId) {
  try {
    await dismissOverlays(tabId, 1);
    if (!(await isPhoneConsultOpen(tabId))) {
      if (!(await openCallModal(tabId))) return 'failed';
      await sleep(DELAY * 0.25);
      if ((await isCallModalOpen(tabId)) && !(await isPhoneConsultOpen(tabId))) {
        await closeCallModal(tabId);
        return 'skipped';
      }
      if (!(await isPhoneConsultOpen(tabId))) return 'failed';
    }
    const clicked = await runSafe(tabId, SG.clickPhoneConsult);
    await sleep(DELAY * 0.35);
    await closePhoneConsult(tabId);
    return clicked ? 'requested' : 'failed';
  } catch {
    await closePhoneConsult(tabId);
    await closeCallModal(tabId);
    return 'failed';
  }
}
/** 전화 창 열기 → 050 번호 읽기 → 취소 (전화는 걸지 않는다) */
async function tryExtractSafePhone(tabId) {
  try {
    if (await isCallModalOpen(tabId)) {
      const p = SGP.safePhoneFromText(await callModalText(tabId));
      if (p) {
        await closeCallModal(tabId);
        return p;
      }
    }
    await dismissOverlays(tabId, 1);
    if (!(await openCallModal(tabId))) return null;
    await sleep(DELAY * 0.15);
    const phone = SGP.safePhoneFromText(await callModalText(tabId));
    await closeCallModal(tabId);
    await sleep(DELAY * 0.1);
    if (await isCallModalOpen(tabId)) await closeCallModal(tabId);
    return phone || null;
  } catch {
    await closeCallModal(tabId);
    return null;
  }
}

// ───────────── 정보 갖고오기 (ChatRoomManager.extract_current_chat) ─────────────
async function extract(args) {
  await requireRightAccount();
  const tab = await requireTab();
  const tabId = tab.id;
  const chatId = chatIdFromUrl(tab.url);
  if (!chatId) throw codeErr('NOT_IN_ROOM', '숨고 창에서 고객 채팅방을 먼저 열어 주세요.');
  await dismissOverlays(tabId, 1);
  const roomUrl = String(tab.url || '').split('#')[0];
  const req = await extractCustomerRequest(tabId);
  await closeAllWindows(tabId, roomUrl);
  const header = await runSafe(tabId, SG.getHeaderName);
  const headerName = typeof header === 'string' && header.trim() ? header.trim() : null;
  const customerName = req.customerName || headerName || null;
  let region = req.region || null;
  if (region && !SGP.isPlausibleRegion(region)) region = null;

  let messages = (await runSafe(tabId, customerMessagesInPage)) || [];
  const parsed = SGP.fieldsFromTexts(messages);
  if (req.pyeong) parsed.pyeong = String(req.pyeong);
  if (region) parsed.address = region;

  let requestMemo = SGP.buildMemo(req) || '';
  if (requestMemo && !SGP.isBoilerplate(requestMemo) && !SGP.isSidebarNavMemo(requestMemo) && !SGP.isChatScrapeMemo(requestMemo)) {
    parsed.memo = requestMemo;
  }

  const consultTexts = messages.slice();
  if (req.requestMemo) consultTexts.push(String(req.requestMemo));
  const phoneConsultPending = SGP.needsPhoneConsult(consultTexts);
  let phoneConsultAction = 'skipped';

  let mobilePhone = null;
  if (parsed.phone && String(parsed.phone).replace(/\D/g, '').startsWith('01')) mobilePhone = String(parsed.phone);

  let safePhone = null;
  let safePhoneSkipped = false;
  const known = String(args?.knownSafePhone || '').trim();
  if (phoneConsultPending && !mobilePhone) {
    // 숨고 연동 프로그램과 같이: 전화상담 승인 대기 고객은 「전화상담 요청」을 보낸다 (args.noPhoneConsult 면 안 함)
    if (!args?.noPhoneConsult) {
      phoneConsultAction = await requestPhoneConsultation(tabId);
      await sleep(DELAY * 0.12);
      messages = (await runSafe(tabId, customerMessagesInPage)) || messages;
    }
    safePhoneSkipped = true;
  } else if (known && known.replace(/\D/g, '').length >= 10) {
    safePhone = known;
    safePhoneSkipped = true;
  } else if (!args?.noSafePhone) {
    safePhone = await tryExtractSafePhone(tabId);
  }

  let preferredDate = req.preferredDate || null;
  if (!preferredDate) {
    const src = [];
    if (req.requestMemo) src.push(String(req.requestMemo));
    for (const p of req.requestPairs || []) src.push(String(p.question || ''), String(p.answer || ''));
    preferredDate = SGP.dateFromTexts(src);
  }
  const phone = mobilePhone || safePhone;
  await closeAllWindows(tabId, roomUrl);
  const t2 = await chrome.tabs.get(tabId).catch(() => tab);
  return {
    ok: true,
    chatId,
    nickname: customerName,
    customerName,
    phone,
    mobilePhone,
    safePhone,
    safePhoneSkipped: safePhone == null && (safePhoneSkipped || phoneConsultPending),
    phoneConsultPending: phoneConsultPending && !phone,
    phoneConsultAction,
    address: parsed.address || null,
    pyeong: parsed.pyeong || null,
    memo: parsed.memo || null,
    preferredDate,
    serviceType: req.serviceType || null,
    buildingType: req.buildingType || null,
    region: region || req.region || null,
    requestMemo: requestMemo || parsed.memo || null,
    requestPairs: req.requestPairs || [],
    /** 끝까지 못 읽은 기본 질문(다 읽었으면 빈 목록) */
    requestMissing: Array.isArray(req.requestMissing) ? req.requestMissing : [],
    roomCount: SGP.parseCount(req.roomCount),
    bathroomCount: SGP.parseCount(req.bathroomCount),
    balconyCount: SGP.parseCount(req.verandaCount),
    lastMessage: messages.length ? messages[messages.length - 1] : null,
    customerMessages: messages.slice(-12),
    currentUrl: (t2.url || '').split('?')[0],
    hiredOther: Boolean(await runSafe(tabId, hiredOtherInPage)),
  };
}

/** 빠른 읽기: 창을 열지 않고 방 번호·고객 이름·채팅만 읽는다(기존 고객 확인용, 0.2초 안팎) */
async function peek() {
  await requireRightAccount();
  const tab = await requireTab();
  const chatId = chatIdFromUrl(tab.url);
  if (!chatId) throw codeErr('NOT_IN_ROOM', '숨고 창에서 고객 채팅방을 먼저 열어 주세요.');
  let header = await runSafe(tab.id, SG.getHeaderName);
  for (let i = 0; i < 8 && !(typeof header === 'string' && header.trim()); i++) {
    await sleep(150); // 방이 막 열려 이름이 아직 안 그려졌을 때
    header = await runSafe(tab.id, SG.getHeaderName);
  }
  const name = typeof header === 'string' && header.trim() ? header.trim() : null;
  const messages = (await runSafe(tab.id, customerMessagesInPage)) || [];
  const parsed = SGP.fieldsFromTexts(messages);
  const mobile = parsed.phone && String(parsed.phone).replace(/\D/g, '').startsWith('01') ? String(parsed.phone) : null;
  return { ok: true, chatId, nickname: name, customerName: name, mobilePhone: mobile };
}

/** 열린 채팅방에서 숨고 「고용 요청」을 보낸다 (실제 고객에게 간다) */
async function hireRequest(args) {
  await requireRightAccount();
  const tab = await requireTab();
  const cur = chatIdFromUrl(tab.url);
  if (!cur) throw codeErr('NOT_IN_ROOM', '숨고 창에서 고객 채팅방을 먼저 열어 주세요.');
  if (!args || String(args.chatId || '') !== cur) throw codeErr('ROOM_CHANGED', '숨고 창의 채팅방이 바뀌었습니다. 다시 확인해 주세요.');
  await dismissOverlays(tab.id, 1);
  const r = await run(tab.id, hireRequestInPage);
  if (!r || !r.ok) {
    const why = { no_button: '이 채팅방에는 「고용 요청」 단추가 없어요(이미 요청했거나 고용이 끝난 방일 수 있어요).', disabled: '지금은 고용 요청을 보낼 수 없는 방이에요.', already: '이미 고용 요청을 보낸 방이에요.', no_dialog: '고용 요청 확인 창이 뜨지 않았어요. 숨고 창에서 확인해 주세요.', still_open: '고용 요청이 보내지지 않았어요. 숨고 창에서 직접 확인해 주세요.' }[r && r.step] || '고용 요청을 보내지 못했어요.';
    throw codeErr('HIRE_REQUEST', why);
  }
  return { ok: true };
}
async function hireRequestInPage() {
  var wait = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };
  function visible(el) {
    var r = el.getBoundingClientRect();
    var st = window.getComputedStyle(el);
    return r.width > 6 && r.height > 6 && st.display !== 'none' && st.visibility !== 'hidden';
  }
  function byText(t, scope) {
    var list = (scope || document).querySelectorAll('button, [role="button"]');
    for (var i = 0; i < list.length; i++) if (visible(list[i]) && (list[i].innerText || '').replace(/\s+/g, ' ').trim() === t) return list[i];
    return null;
  }
  // 사람이 누르는 것과 같은 순서로 누른다(화면이 그냥 click() 만으로는 반응하지 않을 때가 있다)
  function press(el) {
    var r = el.getBoundingClientRect();
    var o = { bubbles: true, cancelable: true, view: window, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2, button: 0 };
    try {
      el.dispatchEvent(new PointerEvent('pointerdown', o));
      el.dispatchEvent(new MouseEvent('mousedown', o));
      el.dispatchEvent(new PointerEvent('pointerup', o));
      el.dispatchEvent(new MouseEvent('mouseup', o));
    } catch (e) {
      /* 못 만들어도 click 은 한다 */
    }
    el.click();
  }
  function requested() {
    return !!byText('고용 요청 중');
  }
  if (requested()) return { ok: false, step: 'already' };
  var open = byText('고용 요청');
  if (!open) return { ok: false, step: 'no_button' };
  if (open.disabled) return { ok: false, step: 'disabled' };
  press(open);
  var go = null;
  for (var i = 0; i < 20 && !go; i++) {
    await wait(250);
    var sheets = document.querySelectorAll('.prisma-contents-modal.open, .modal-container');
    for (var s = 0; s < sheets.length && !go; s++) {
      if (!visible(sheets[s]) || (sheets[s].innerText || '').indexOf('고용을 요청할까요') < 0) continue;
      go = byText('고용 요청하기', sheets[s]);
    }
  }
  if (!go) return { ok: false, step: 'no_dialog' };
  var done = false;
  for (var attempt = 0; attempt < 2 && !done; attempt++) {
    await wait(800); // 창이 다 올라온 뒤에 누른다
    var btn = byText('고용 요청하기');
    if (!btn) { done = requested(); break; }
    press(btn);
    for (var k = 0; k < 16 && !done; k++) {
      await wait(250);
      done = requested();
    }
  }
  if (!done) {
    var later = byText('다음에');
    if (later) later.click();
    return { ok: false, step: 'still_open' };
  }
  // 보낸 뒤 뜨는 「서비스 일정을 등록해 주세요」 창은 닫아 둔다
  for (var c = 0; c < 8; c++) {
    await wait(250);
    var close = byText('닫기');
    if (close) { close.click(); break; }
  }
  return { ok: true };
}

/** 열린 채팅방에서 숨고 「일정 등록」을 한다 — 시작 날짜·시간 (실제 고객에게 알림이 간다) */
async function registerSchedule(args) {
  await requireRightAccount();
  const tab = await requireTab();
  const cur = chatIdFromUrl(tab.url);
  if (!cur) throw codeErr('NOT_IN_ROOM', '숨고 창에서 고객 채팅방을 먼저 열어 주세요.');
  if (!args || String(args.chatId || '') !== cur) throw codeErr('ROOM_CHANGED', '숨고 창의 채팅방이 바뀌었습니다. 다시 확인해 주세요.');
  const ymd = String(args.ymd || '');
  const time = String(args.time || '');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(ymd) || !/^\d{2}:\d{2}$/.test(time)) throw codeErr('BAD_ARGS', '날짜와 시간을 다시 확인해 주세요.');
  await dismissOverlays(tab.id, 1);
  const r = await run(tab.id, registerScheduleInPage, [ymd, time]);
  if (!r || !r.ok) {
    const why = {
      no_button: '이 채팅방에는 「일정 등록」 단추가 없어요(이미 일정이 등록된 방일 수 있어요).',
      no_sheet: '일정 등록 창이 뜨지 않았어요.',
      no_calendar: '날짜 고르는 창이 뜨지 않았어요.',
      month: '그 달로 넘기지 못했어요.',
      no_day: '그 날짜를 고를 수 없어요(지난 날짜일 수 있어요).',
      no_time: '시간 고르는 창이 뜨지 않았어요.',
      time_item: '그 시간을 고를 수 없어요.',
      verify: `고른 값이 달라요(${(r && r.got) || '확인 못 함'}). 등록하지 않았어요.`,
      still_open: '일정 등록을 눌렀는데 등록되지 않았어요. 숨고 창에서 확인해 주세요.',
    }[r && r.step] || '일정을 등록하지 못했어요.';
    throw codeErr('REGISTER_SCHEDULE', why);
  }
  return { ok: true, registered: r.got };
}
async function registerScheduleInPage(ymd, time) {
  var wait = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };
  function visible(el) {
    var r = el.getBoundingClientRect();
    var st = window.getComputedStyle(el);
    return r.width > 6 && r.height > 6 && st.display !== 'none' && st.visibility !== 'hidden';
  }
  function txt(el) { return (el.innerText || '').replace(/\s+/g, ' ').trim(); }
  function byText(t, scope) {
    var list = (scope || document).querySelectorAll('button, [role="button"]');
    for (var i = 0; i < list.length; i++) if (visible(list[i]) && txt(list[i]) === t) return list[i];
    return null;
  }
  function topModal() {
    var ms = document.querySelectorAll('.modal-container');
    var out = null;
    for (var i = 0; i < ms.length; i++) if (visible(ms[i])) out = ms[i];
    return out;
  }
  function rows() {
    var list = document.querySelectorAll('button.field-row');
    var out = [];
    for (var i = 0; i < list.length; i++) if (visible(list[i])) out.push(list[i]);
    return out;
  }
  async function until(fn, tries) {
    for (var i = 0; i < (tries || 20); i++) {
      var v = fn();
      if (v) return v;
      await wait(250);
    }
    return null;
  }
  var Y = Number(ymd.slice(0, 4)), M = Number(ymd.slice(5, 7)), D = Number(ymd.slice(8, 10));
  var hh = Number(time.slice(0, 2)), mm = time.slice(3, 5);
  var ampm = hh < 12 ? '오전' : '오후';
  var h12 = hh % 12 === 0 ? 12 : hh % 12;

  // 1) 일정 등록 창
  var sheetOpen = function () { var r = rows(); return r.length >= 2 ? r : null; };
  if (!sheetOpen()) {
    var open = byText('일정 등록');
    if (!open) return { ok: false, step: 'no_button' };
    open.click();
  }
  var rs = await until(sheetOpen, 20);
  if (!rs) return { ok: false, step: 'no_sheet' };

  // 2) 날짜
  rs[0].click();
  var cal = await until(function () { var m = topModal(); return m && m.querySelector('.date-cell') ? m : null; }, 20);
  if (!cal) return { ok: false, step: 'no_calendar' };
  await wait(400);
  var header = function () { var m = (cal.innerText || '').match(/(\d{4})년\s*(\d{1,2})월/); return m ? Number(m[1]) * 12 + Number(m[2]) : null; };
  var target = Y * 12 + M;
  for (var n = 0; n < 30; n++) {
    var curM = header();
    if (curM === null) return { ok: false, step: 'month' };
    if (curM === target) break;
    var navs = cal.querySelectorAll('button.nav-btn');
    if (navs.length < 2) return { ok: false, step: 'month' };
    (curM < target ? navs[navs.length - 1] : navs[0]).click();
    await wait(450);
  }
  if (header() !== target) return { ok: false, step: 'month' };
  await wait(300);
  var box = cal.getBoundingClientRect();
  var all = cal.querySelectorAll('.date-cell');
  var inView = [];
  for (var c = 0; c < all.length; c++) {
    var cr = all[c].getBoundingClientRect();
    if (cr.width > 0 && cr.left >= box.left - 2 && cr.right <= box.right + 2) inView.push(all[c]);
  }
  var labels = inView.map(function (x) { return txt(x); });
  var first = labels.indexOf('1');
  var nextFirst = first < 0 ? -1 : labels.indexOf('1', first + 1);
  var pick = -1;
  for (var d = 0; d < labels.length; d++) if (labels[d] === String(D) && d >= first && (nextFirst < 0 || d < nextFirst)) { pick = d; break; }
  if (first < 0 || pick < 0) return { ok: false, step: 'no_day' };
  inView[pick].click();
  await wait(500);
  var ok1 = byText('확인', cal);
  if (!ok1 || ok1.disabled) return { ok: false, step: 'no_day' };
  ok1.click();

  // 3) 시간 (날짜를 고르면 시간 창이 이어서 뜬다. 안 뜨면 직접 연다)
  var wheelsOf = function () { var m = topModal(); var w = m ? m.querySelectorAll('.wheel') : []; return w.length >= 3 ? w : null; };
  var wheels = await until(wheelsOf, 10);
  if (!wheels) {
    var r2 = rows();
    if (r2.length >= 2) r2[1].click();
    wheels = await until(wheelsOf, 16);
  }
  if (!wheels) return { ok: false, step: 'no_time' };
  await wait(500);
  var wants = [ampm, h12 + '시', mm + '분'];
  for (var w = 0; w < 3; w++) {
    var items = wheels[w].querySelectorAll('button.wheel-item');
    var hit = null;
    for (var it = 0; it < items.length; it++) if (txt(items[it]) === wants[w]) { hit = items[it]; break; }
    if (!hit) return { ok: false, step: 'time_item' };
    hit.click();
    await wait(900);
  }
  var ok2 = byText('확인', topModal());
  if (!ok2) return { ok: false, step: 'no_time' };
  ok2.click();

  // 4) 고른 값이 맞는지 보고 등록
  var want1 = Y + '.' + ('0' + M).slice(-2) + '.' + ('0' + D).slice(-2);
  var want2 = ampm + ' ' + h12 + ':' + mm;
  var got = '';
  var good = await until(function () {
    var r3 = rows();
    if (r3.length < 2) return null;
    got = txt(r3[0]) + ' / ' + txt(r3[1]);
    return txt(r3[0]).indexOf(want1) >= 0 && txt(r3[1]).indexOf(want2) >= 0 ? true : null;
  }, 12);
  if (!good) {
    var cl = byText('닫기');
    if (cl) cl.click();
    return { ok: false, step: 'verify', got: got };
  }
  var submit = null;
  var subs = document.querySelectorAll('button.submit-btn');
  for (var sb = 0; sb < subs.length; sb++) if (visible(subs[sb]) && txt(subs[sb]) === '일정 등록') submit = subs[sb];
  if (!submit || submit.disabled) return { ok: false, step: 'still_open', got: got };
  submit.click();
  var closed = await until(function () { return rows().length < 2 ? true : null; }, 28);
  if (!closed) return { ok: false, step: 'still_open', got: got };
  return { ok: true, got: want1 + ' ' + want2 };
}

/** 채팅방 화면에 보이는 단추·링크의 이름과 위치(위·가운데·아래)를 모은다. 읽기만 한다 */
function probeRoomInPage() {
  var out = [];
  var seen = {};
  var H = window.innerHeight || 800;
  var nodes = document.querySelectorAll('button, a, [role="button"], [role="menuitem"], [role="tab"]');
  for (var i = 0; i < nodes.length && out.length < 120; i++) {
    var el = nodes[i];
    var r = el.getBoundingClientRect();
    if (r.width < 6 || r.height < 6) continue;
    var st = window.getComputedStyle(el);
    if (st.display === 'none' || st.visibility === 'hidden') continue;
    var label = ((el.getAttribute('aria-label') || '') + ' ' + (el.innerText || el.textContent || '') + ' ' + (el.getAttribute('title') || '')).replace(/\s+/g, ' ').trim();
    var img = el.querySelector && el.querySelector('img[alt]');
    if (!label && img) label = (img.getAttribute('alt') || '').trim();
    if (!label) label = '(이름 없음: ' + String(el.className || '').slice(0, 40) + ')';
    label = label.slice(0, 40);
    var where = r.top < H * 0.2 ? '위' : r.top > H * 0.75 ? '아래' : '가운데';
    var inBubble = !!(el.closest && el.closest('[class*="message"], [class*="Message"], [class*="bubble"], [class*="Bubble"]'));
    var key = where + '|' + label;
    if (seen[key]) continue;
    seen[key] = 1;
    out.push({ label: label, where: where, tag: el.tagName.toLowerCase(), inBubble: inBubble, disabled: !!el.disabled });
  }
  return out;
}

// ───────────── 방 열기 ─────────────
/** 숨고 화면이 채팅방인지, 방 대신 안내 화면인지 (페이지 안에서 실행) */
function roomBlockedInPage() {
  if (document.querySelector('.chat-messages')) return 'room';
  const t = String((document.body && document.body.innerText) || '').slice(0, 600);
  if (/이미 나간 채팅방/.test(t)) return 'left';
  if (/요청을 처리할 수 없습니다/.test(t)) return 'busy';
  return '';
}

async function openRoom(args) {
  const chatId = String(args?.chatId || '').trim();
  if (!/^\d+$/.test(chatId)) throw codeErr('BAD_ARGS', '채팅방 번호가 올바르지 않습니다.');
  const tab = await requireTab();
  if (chatIdFromUrl(tab.url) === chatId) return { ok: true, chatId, already: true };
  await navigate(tab.id, `${SOOMGO_ORIGIN}/pro/chats/${chatId}?from=chatroom`, 1000);
  const t = await chrome.tabs.get(tab.id);
  if (chatIdFromUrl(t.url) !== chatId) throw codeErr('OPEN_FAILED', '채팅방을 열지 못했습니다.');
  // 숨고가 방 대신 안내 화면을 띄우는 경우 — 「이미 나간 채팅방」(다시 못 들어감)·「요청을 처리할 수 없습니다」(잠시 뒤 다시)
  for (let i = 0; i < 4; i++) {
    const kind = await runSafe(tab.id, roomBlockedInPage);
    if (kind === 'left') throw codeErr('ROOM_LEFT', '이미 나간 채팅방입니다.');
    if (kind === 'busy') throw codeErr('SOOMGO_BUSY', '숨고가 잠시 요청을 처리하지 못했습니다. 조금 뒤 다시 해 주세요.');
    if (kind === 'room') break;
    await sleep(300);
  }
  await dismissOverlays(tab.id, 2);
  return { ok: true, chatId };
}

/**
 * 열린 방의 머리글에서 즐겨찾기(하트) 단추를 찾아 상태를 읽고, 원하면 누른다. 페이지 안(MAIN)에서 돈다.
 * 돌려주는 것: { found, on, clicked } — on: 지금 하트가 켜져 있는지(눌렀다면 누른 뒤 값)
 */
function favoriteInPage(want) {
  function visible(el) {
    var r = el.getBoundingClientRect();
    if (r.width < 8 || r.height < 8) return false;
    var st = getComputedStyle(el);
    return st.display !== 'none' && st.visibility !== 'hidden';
  }
  function isHeart(el) {
    var label = ((el.getAttribute('aria-label') || '') + ' ' + (el.getAttribute('title') || '') + ' ' + (el.className && el.className.baseVal != null ? el.className.baseVal : el.className || '')).toLowerCase();
    if (/찜|즐겨|관심|하트|favorite|like|bookmark|scrap|heart/.test(label)) return true;
    var svg = el.tagName === 'svg' ? el : el.querySelector('svg');
    if (!svg) return false;
    if (/21\.044|heart|favorite|like/i.test(svg.innerHTML + (svg.getAttribute('class') || ''))) return true;
    return false;
  }
  // 하트가 켜졌는지 — 채워진(fill) 하트거나 붉은 계열 색
  function isOn(el) {
    var pressed = el.getAttribute('aria-pressed');
    if (pressed === 'true') return true;
    if (pressed === 'false') return false;
    var svg = el.tagName === 'svg' ? el : el.querySelector('svg');
    if (!svg) return false;
    var paths = svg.querySelectorAll('path');
    var filled = false;
    for (var i = 0; i < paths.length; i++) {
      var f = paths[i].getAttribute('fill') || '';
      if (f && f !== 'none' && f !== 'currentColor' && f !== 'transparent') filled = true;
    }
    var cs = getComputedStyle(svg);
    var col = cs.color || '';
    var m = col.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
    var red = m ? +m[1] > 180 && +m[2] < 140 : false;
    var fillAttr = svg.getAttribute('fill') || '';
    var fillIsColor = fillAttr && fillAttr !== 'none' && fillAttr !== 'currentColor';
    return filled || red || fillIsColor;
  }
  var scopes = document.querySelectorAll('header, [class*="chat-header"], [class*="ChatHeader"], [class*="room-header"], main');
  var best = null;
  for (var s = 0; s < scopes.length && !best; s++) {
    var nodes = scopes[s].querySelectorAll('button, [role="button"], a, span, div, svg');
    for (var i = 0; i < nodes.length; i++) {
      var el = nodes[i];
      var r = el.getBoundingClientRect();
      if (r.top > 170 || r.top < 0 || !visible(el)) continue;
      if (!isHeart(el)) continue;
      // 누를 수 있는 가장 가까운 조상(button)으로 올라간다
      var btn = el.closest('button, [role="button"], a') || el;
      best = btn;
      break;
    }
  }
  if (!best) return { found: false, on: null, clicked: false };
  var on = isOn(best);
  if (typeof want !== 'boolean' || want === on) return { found: true, on: on, clicked: false };
  best.click();
  return { found: true, on: !on, clicked: true };
}
/** 관제에서 즐겨찾기 켜고 끄기 — 방을 열고 머리글 하트를 누른 뒤 다시 읽어 확인한다 */
async function setFavorite(args) {
  const chatId = String(args?.chatId || '').trim();
  if (!/^\d+$/.test(chatId)) throw codeErr('BAD_ARGS', '채팅방 번호가 올바르지 않습니다.');
  const want = args?.on === true ? true : args?.on === false ? false : null;
  const opened = await openRoom({ chatId });
  const tab = await requireTab();
  await sleep(opened.already ? 200 : 700);
  let r = await runSafe(tab.id, favoriteInPage, [want]);
  if (!r || !r.found) throw codeErr('NO_FAVORITE', '이 방에서 즐겨찾기 단추를 찾지 못했습니다.');
  if (r.clicked) {
    await sleep(700);
    const again = await runSafe(tab.id, favoriteInPage, [null]);
    if (again && again.found) r = { found: true, on: again.on, clicked: true };
  }
  return { ok: true, chatId, favorite: r.on, clicked: r.clicked };
}

async function backToList() {
  const tab = await requireTab();
  if (pageMode(tab.url) !== 'chat_list') await navigate(tab.id, CHAT_LIST_URL, 900);
  return { ok: true };
}

/** 닉네임(고객명)으로 채팅 목록 검색 → 방 열기 (chat_list_search.open_chat_room_by_nickname) */
async function openByNickname(args) {
  await requireRightAccount();
  const nickname = String(args?.nickname || '').trim();
  const customerName = String(args?.customerName || '').trim();
  const address = String(args?.address || '').trim();
  const aliases = SGP.queryAliases(nickname, customerName);
  if (!aliases.length) throw codeErr('BAD_ARGS', '닉네임이 너무 짧습니다.');
  const query = nickname || customerName;
  const tab = await requireTab();
  if (pageMode(tab.url) !== 'chat_list') await navigate(tab.id, CHAT_LIST_URL, 1000);
  await sleep(DELAY * 0.4);
  const fill = await runSafe(tab.id, SG.fillSearch, [query]);
  if (!fill || !fill.ok) throw codeErr('NO_SEARCH', '숨고 채팅 목록 검색창을 찾지 못했습니다.');
  await sleep(900);
  let lastError = null;
  for (let round = 0; round < 14; round++) {
    const res = await runSafe(tab.id, SG.findAllInRows, [aliases]);
    const items = res && res.ok && Array.isArray(res.items) ? res.items.filter((r) => r && r.chatId) : [];
    if (items.length) {
      let pick = SGP.pickByAddress(items, address);
      if (!pick) {
        const exact = items.filter((r) => r.match === 'exact');
        if (exact.length === 1) pick = exact[0];
      }
      if (pick) {
        await openRoom({ chatId: String(pick.chatId) });
        return { ok: true, chatId: String(pick.chatId), nickname: pick.nickname || query, match: pick.match || 'exact', searchUsed: true };
      }
      lastError = address
        ? `「${query}」 이름은 ${items.length}건 찾았지만, 저장된 주소와 맞는 채팅방을 찾지 못했습니다. 주소를 확인해 주세요.`
        : `「${query}」 동명이인 채팅방이 ${items.length}건입니다. 부재·보류에 주소를 저장한 뒤 다시 시도해 주세요.`;
    }
    await sleep(550);
  }
  throw codeErr('NOT_FOUND', lastError || `검색창으로 「${query}」을(를) 찾지 못했습니다.`);
}

// ───────────── 보내기 ─────────────
/** 열린 채팅방에 글을 보낸다. 실제 고객에게 간다 — CRM 「보내기」에서만 부른다. */
async function sendText(args, opts) {
  // prepared: 묶음 보내기(sendSteps)가 계정·가림막을 이미 확인했다
  if (!opts || !opts.prepared) await requireRightAccount();
  const text = String(args?.text || '');
  if (!text.trim()) throw codeErr('BAD_ARGS', '보낼 글이 없습니다.');
  const tab = await requireTab();
  const want = String(args?.chatId || '').trim();
  const cur = chatIdFromUrl(tab.url);
  if (!cur) throw codeErr('NOT_IN_ROOM', '숨고 창에서 고객 채팅방을 먼저 열어 주세요.');
  if (want && want !== cur) throw codeErr('ROOM_CHANGED', '숨고 창의 채팅방이 바뀌었습니다. 다시 확인해 주세요.');
  if (!opts || !opts.prepared) await dismissOverlays(tab.id, 1);
  // 예전(숨고 연동 프로그램) 보내기는 「보내기」 글자가 들어간 첫 단추를 눌러, 좁은 숨고 창에서는
  // 「견적서 보내기」 같은 다른 단추를 눌러 채팅방을 벗어났다 — 입력칸 오른쪽 보내기 단추만 누른다
  const put = await run(tab.id, putSendTextInPage, [text]);
  if (!put || !put.ok) throw codeErr('SEND_FAILED', '숨고 입력칸을 찾지 못했습니다.');
  let via = 'none';
  let done = false;
  for (let i = 0; i < 8; i++) {
    // 글을 넣자마자 보내기 단추를 누르고, 입력칸이 비는 것을 짧게 확인한다
    await sleep(i === 0 ? 60 : 250);
    const r2 = await runSafe(tab.id, finishSendInPage, [text, PHRASE_BAR_ID]);
    if (!r2 || r2.state === 'sent') {
      done = true;
      break;
    }
    via = r2.state;
  }
  const t2 = await chrome.tabs.get(tab.id).catch(() => null);
  if (t2 && chatIdFromUrl(t2.url) !== cur) throw codeErr('ROOM_CHANGED', '보내는 중에 숨고 창이 채팅방을 벗어났습니다. 숨고 창을 확인해 주세요.');
  if (!done) throw codeErr('SEND_FAILED', '글을 넣었지만 보내졌는지 확인하지 못했습니다. 숨고 창 입력칸을 확인해 주세요.');
  return { ok: true, chatId: cur, via };
}

/** 숨고 입력칸에 글만 넣는다(보내기는 finishSendInPage) */
function putSendTextInPage(text) {
  function vis(el) {
    var r = el.getBoundingClientRect();
    var st = getComputedStyle(el);
    return r.width >= 20 && r.height >= 8 && st.display !== 'none' && st.visibility !== 'hidden';
  }
  var input = document.querySelector('textarea[name="message-input"], textarea.message-input');
  if (!input || !vis(input)) {
    var list = document.querySelectorAll('textarea');
    var bottom = -1;
    input = null;
    for (var i = 0; i < list.length; i++) {
      if (!vis(list[i])) continue;
      var r = list[i].getBoundingClientRect();
      if (r.bottom >= bottom) { bottom = r.bottom; input = list[i]; }
    }
  }
  if (!input) return { ok: false };
  input.focus();
  var desc = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value');
  desc.set.call(input, text);
  input.dispatchEvent(new InputEvent('input', { bubbles: true, cancelable: true, inputType: 'insertText', data: text }));
  input.dispatchEvent(new Event('change', { bubbles: true }));
  return { ok: true };
}

const PHRASE_BAR_ID = 'cb-soomgo-phrase-bar';
/** 입력칸에 보낼 글이 그대로 남아 있으면 보내기 단추(없으면 Enter)를 다시 누른다. 이미 보내졌으면 아무것도 안 함 */
function finishSendInPage(text, skipId) {
  var input = document.querySelector('textarea[name="message-input"], textarea.message-input') || document.querySelector('textarea');
  if (!input) return { state: 'no_input' };
  var cur = String(input.value || '').trim();
  if (!cur || cur !== String(text).trim()) return { state: 'sent' };
  function vis(el) {
    var r = el.getBoundingClientRect();
    if (r.width < 20 || r.height < 16) return false;
    var st = getComputedStyle(el);
    return st.display !== 'none' && st.visibility !== 'hidden';
  }
  var ir = input.getBoundingClientRect();
  var best = null;
  var bestDist = 99999;
  var all = document.querySelectorAll('button, [role="button"], img.btn-submit, .btn-submit');
  // 같은 form 의 제출 단추가 있으면 그것(숨고 보내기 단추)
  var form = input.closest('form');
  var sub = form ? form.querySelector('button[type="submit"]') : null;
  if (sub && vis(sub) && !sub.disabled && !(skipId && sub.closest('#' + skipId))) best = sub;
  for (var i = 0; !best && i < all.length; i++) {
    var b = all[i];
    if (skipId && b.closest('#' + skipId)) continue;
    if (!vis(b) || b.disabled) continue;
    // 다른 화면으로 가는 링크·숨고 기능 단추(견적서·고용·숨고페이·일정)는 절대 누르지 않는다
    if (b.tagName === 'A' || b.closest('a[href]')) continue;
    var label = ((b.getAttribute('aria-label') || '') + ' ' + (b.textContent || '') + ' ' + (b.getAttribute('alt') || '')).trim();
    if (/견적|요청|숨고페이|일정|고용|예약|결제|첨부|사진|파일|이모|템플릿|자주/.test(label)) continue;
    var br = b.getBoundingClientRect();
    // 입력칸 오른쪽, 입력칸과 같은 높이에 있는 단추만
    var near = br.left >= ir.right - 8 && br.top < ir.bottom + 8 && br.bottom > ir.top - 8;
    if (!near) continue;
    var d = br.left - ir.right;
    if (d < bestDist) { bestDist = d; best = b; }
  }
  if (best) {
    best.click();
    return { state: 'reclicked' };
  }
  ['keydown', 'keypress', 'keyup'].forEach(function (type) {
    input.dispatchEvent(new KeyboardEvent(type, { key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true, cancelable: true }));
  });
  return { state: 'entered' };
}

/** 입력칸에 글만 넣는다(보내지 않음) — 상담사가 확인 후 직접 보낸다 */
async function putText(args) {
  await requireRightAccount();
  const tab = await requireTab();
  const ok = await run(tab.id, function (text) {
    var input = document.querySelector('textarea[name="message-input"], textarea.message-input') || document.querySelector('textarea');
    if (!input) return false;
    var desc = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value');
    input.focus();
    desc.set.call(input, text);
    input.dispatchEvent(new InputEvent('input', { bubbles: true, data: text, inputType: 'insertText' }));
    return true;
  }, [String(args?.text || '')]);
  if (!ok) throw codeErr('NO_INPUT', '숨고 입력칸을 찾지 못했습니다.');
  return { ok: true };
}

// ───────────── 요청 받기 ─────────────
async function handle(msg) {
  const a = msg.args || {};
  switch (msg.cmd) {
    case 'ping':
      return { ok: true, version: chrome.runtime.getManifest().version };
    case 'status':
      return status();
    case 'place': {
      const r = await placeWindow(a);
      if (!a.focus) await refocusCrm(msg.fromWindowId);
      return r;
    }
    case 'show': {
      const t = await requireTab();
      await chrome.windows.update(t.windowId, { focused: true, state: 'normal' });
      return { ok: true };
    }
    case 'useBrand':
      return useBrand(a);
    case 'setRole':
      // AI 상담봇이 이 숨고 창을 쓰는 동안 창 맨 위에 「상담봇」을 붙인다(봇이 1분마다 다시 알린다 — 3분 넘게 소식이 없으면 떼어진다)
      await chrome.storage.local.set({ cbBotRole: a && a.role === 'bot' ? { at: Date.now() } : null });
      return { ok: true };
    case 'lastLogin':
      return { ok: true, ...(await chrome.storage.session.get(['lastUseBrand', 'lastFill', 'lastLoginError'])) };
    case 'resetBrands':
      // 보관한 브랜드 로그인을 모두 지운다(지금 숨고 로그인은 그대로) — 다음에 처음처럼 지금 로그인을 받아들인다
      await chrome.storage.local.remove(['brandSessions', 'brandAccounts', 'brandUserIds', 'currentBrand', 'pendingLoginKey']);
      return { ok: true };
    case 'forgetBrand': {
      // 잘못 보관된 브랜드 로그인 지우기 (다음에 그 브랜드로 바꾸면 다시 로그인)
      const k = String(a.key || '');
      const v = await chrome.storage.local.get(['brandSessions', 'brandAccounts']);
      const ss = v.brandSessions || {};
      const aa = v.brandAccounts || {};
      delete ss[k];
      delete aa[k];
      await chrome.storage.local.set({ brandSessions: ss, brandAccounts: aa });
      return { ok: true };
    }
    case 'debugCookies': {
      // 진단: 쿠키 이름·도메인만 (값은 보내지 않음)
      const list = await allSoomgoCookies();
      const byUrl = await chrome.cookies.getAll({ url: 'https://soomgo.com/pro/chats' }).catch((e) => String(e));
      const every = await chrome.cookies.getAll({}).catch((e) => String(e));
      const stores = await chrome.cookies.getAllCookieStores().catch((e) => String(e));
      const diag = {
        byUrl: Array.isArray(byUrl) ? byUrl.length : byUrl,
        everySoomgo: Array.isArray(every) ? every.filter((c) => c.domain.indexOf('soomgo') >= 0).length : every,
        everyTotal: Array.isArray(every) ? every.length : null,
        stores: Array.isArray(stores) ? stores.map((x) => `${x.id}:${x.tabIds.length}`) : stores,
        soomgoTab: (await findSoomgoTab())?.id ?? null,
        oneDomain: list[0] ? list[0].domain : null,
      };
      const names = list.map((c) => `${c.domain}${c.path} ${c.name}${c.httpOnly ? ' (http)' : ''}${c.partitionKey ? ' (part)' : ''}`);
      const r = a.clear ? await clearCookies() : null;
      const after = a.clear ? (await allSoomgoCookies()).map((c) => c.name) : null;
      return { ok: true, diag, count: list.length, auth: names.filter((n) => /auth|token|session|sid/i.test(n)), cleared: r, after: after && after.filter((n) => /auth|token/i.test(n)) };
    }
    case 'saveSession':
      return saveCurrentSession();
    case 'openRoom':
      return openRoom(a);
    case 'openByNickname':
      return openByNickname(a);
    case 'backToList':
      return backToList();
    case 'setFavorite':
      return setFavorite(a);
    case 'extract':
      return extract(a);
    case 'hireRequest':
      return hireRequest(a);
    case 'registerSchedule':
      return registerSchedule(a);
    case 'probeRoom': {
      // 열린 채팅방의 단추 이름만 읽는다(아무것도 누르지 않는다) — 관제에 어떤 기능을 넣을지 정하려고
      const tab = await requireTab();
      if (!chatIdFromUrl(tab.url)) throw codeErr('NOT_IN_ROOM', '숨고 창에서 고객 채팅방을 먼저 열어 주세요.');
      const items = (await runSafe(tab.id, probeRoomInPage)) || [];
      return { ok: true, items };
    }
    case 'peek':
      return peek();
    case 'learnListRooms':
      return listRoomsForLearning(a);
    case 'learnReadTranscript':
      return readTranscriptForLearning(a);
    case 'readOpenTranscript':
      return readOpenTranscript();
    case 'selfReload':
      // 폴더판(압축해제) 확장: 디스크의 새 파일로 다시 읽는다
      setTimeout(() => chrome.runtime.reload(), 300);
      return { ok: true };
    case 'probeCall': {
      // 진단용: 전화 창을 열어 글자만 읽고(숫자는 가림) 닫는다. 전화는 걸지 않는다.
      const t = await requireTab();
      const opened = await openCallModal(t.id);
      const text = (await callModalText(t.id)).replace(/\d(?=[\d-]{2,}\d)/g, '#').slice(0, 400);
      await closeCallModal(t.id);
      return { ok: true, opened, text };
    }
    case 'safePhone': {
      const t = await requireTab();
      if (!chatIdFromUrl(t.url)) throw codeErr('NOT_IN_ROOM', '숨고 창에서 고객 채팅방을 먼저 열어 주세요.');
      return { ok: true, phone: (await tryExtractSafePhone(t.id)) || null };
    }
    case 'sendSteps': {
      const rawSteps = (Array.isArray(a.steps) ? a.steps : []).filter(Boolean);
      // 잇달아 있는 사진 차례(묶음)는 한 번에 올린다 — 숨고는 어차피 사진마다 말풍선을 따로 만들고, 올리기 한 번이 3~4초라 제일 큰 시간
      const steps = [];
      for (const st of rawSteps) {
        const prev = steps[steps.length - 1];
        if (st.type === 'images' && st.mode !== 'single' && prev && prev.type === 'images' && prev.mode !== 'single') {
          prev.urls = prev.urls.concat(Array.isArray(st.urls) ? st.urls : []);
        } else if (st.type === 'images') {
          steps.push({ type: 'images', mode: st.mode, urls: (Array.isArray(st.urls) ? st.urls : []).slice() });
        } else steps.push(st);
      }
      // 사진은 먼저 모두 받아 둔다(한꺼번에) — 중간에 못 받으면 아무것도 보내지 않게
      const urls = [];
      for (const st of steps) if (st.type === 'images') for (const u of st.urls) if (!urls.includes(u)) urls.push(u);
      const imageCache = {};
      await Promise.all(urls.map(async (u) => { imageCache[u] = await fetchImageFile(u); }));
      // 계정·가림막 확인은 묶음 전체에서 한 번만 (차례마다 하면 그만큼 느려진다)
      await requireRightAccount();
      const tab0 = await requireTab();
      await dismissOverlays(tab0.id, 1);
      const total = steps.filter((st) => (st.type === 'text' ? String(st.text || '').trim() : st.urls.length)).length;
      let sent = 0;
      const progress = () => {
        if (!a.progressTabId) return;
        chrome.tabs.sendMessage(a.progressTabId, { kind: 'phraseProgress', id: a.phraseId, done: sent, total }).catch(() => {});
      };
      progress();
      for (const st of steps) {
        if (st.type === 'text' && String(st.text || '').trim()) {
          await sendText({ text: st.text, chatId: a.chatId }, { prepared: true });
          sent++;
          progress();
          await sleep(250);
        } else if (st.type === 'images') {
          const files = st.urls.map((u) => imageCache[u]).filter(Boolean);
          if (!files.length) continue;
          const batches = st.mode === 'single' ? files.map((f) => [f]) : [files];
          for (const batch of batches) {
            await sendImages({ files: batch, chatId: a.chatId }, { prepared: true });
            sent++;
            progress();
            await sleep(400);
          }
        }
      }
      return { ok: true, sent };
    }
    case 'applyUpdate':
      return applyUpdate();
    case 'setPhrases': {
      // CRM 이 넘겨 준 「내 문구」 — 숨고 창 입력칸 위 줄에 보인다 (글만, 사진은 개수 표시)
      const items = (Array.isArray(a.items) ? a.items : []).slice(0, 40).map((x) => ({
        id: String(x.id || ''),
        label: String(x.label || '').slice(0, 40),
        text: String(x.text || '').slice(0, 4000),
        imageCount: Number(x.imageCount) || 0,
        // 누르면 바로 보내도록 글·사진 차례 전체(사진 주소 포함)
        steps: (Array.isArray(x.steps) ? x.steps : []).slice(0, 20).map((st) =>
          st && st.type === 'images'
            ? { type: 'images', urls: (Array.isArray(st.urls) ? st.urls : []).map(String).slice(0, 10), mode: st.mode === 'single' ? 'single' : 'bundle' }
            : { type: 'text', text: String((st && st.text) || '').slice(0, 4000) },
        ),
      })).filter((x) => x.id && x.label);
      await chrome.storage.local.set({ soomgoPhrases: items, soomgoPhraseMarketer: String(a.marketerName || '').slice(0, 40) });
      return { ok: true, count: items.length };
    }
    case 'setWatchIds': {
      await wLoad();
      const ids = (Array.isArray(a.ids) ? a.ids : []).map(String).filter((x) => /^\d+$/.test(x)).sort();
      if (ids.join(',') !== W.watchIds.join(',')) {
        W.watchIds = ids;
        W.idsDirty = true;
        await wSave();
      }
      return { ok: true };
    }
    case 'ackAlerts': {
      await wLoad();
      const ids = new Set((Array.isArray(a.ids) ? a.ids : []).map(String));
      W.pending = W.pending.filter((x) => !ids.has(x.id));
      await wSave();
      return { ok: true };
    }
    case 'ackCall': {
      await wLoad();
      const at = Number(a.at) || 0;
      if (W.call && (!at || W.call.at <= at)) {
        W.ackedCallAt = Math.max(W.ackedCallAt || 0, W.call.at);
        W.call = null;
      }
      await wSave();
      const t = await findSoomgoTab();
      if (t) await runSafe(t.id, function () { window.__soomgoBridgePendingCall = null; return true; });
      return { ok: true };
    }
    case 'consultDoneMark': {
      // CRM 이 상담완료 저장을 마친 뒤 알려 준다 — 숨고 창 맨 위 단추·채팅 목록 「✓ 상담완료」 표시
      const id = String(a.chatId || '').replace(/\D/g, '');
      if (!id) return { ok: false };
      const v = await chrome.storage.local.get(['soomgoConsultDone']);
      const m = v.soomgoConsultDone && typeof v.soomgoConsultDone === 'object' ? { ...v.soomgoConsultDone } : {};
      if (a.done) m[id] = Date.now();
      else delete m[id];
      const cut = Date.now() - 180 * 86400000;
      for (const k of Object.keys(m)) if (!(m[k] > cut)) delete m[k];
      await chrome.storage.local.set({ soomgoConsultDone: m });
      return { ok: true };
    }
    case 'putText':
      return putText(a);
    case 'sendText':
      return sendText(a);
    default:
      return { ok: false, code: 'UNKNOWN', error: `모르는 요청: ${msg.cmd}` };
  }
}

// 한 번에 하나씩 — 숨고 창을 두 요청이 동시에 만지지 않게
let queue = Promise.resolve();
chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  // 숨고 창 「내 문구」 단추 — 누르면 지금 방에 바로 보낸다(글·사진)
  if (msg && msg.kind === 'phraseSend') {
    (async () => {
      const mine = await sess('soomgoTabId');
      if (!sender.tab || sender.tab.id !== mine) return { ok: false, error: '청소비서 숨고 창에서만 보낼 수 있어요.' };
      const chatId = chatIdFromUrl(sender.tab.url);
      if (!chatId) return { ok: false, error: '채팅방을 연 뒤 눌러 주세요.' };
      const v = await chrome.storage.local.get(['soomgoPhrases']);
      const item = (Array.isArray(v.soomgoPhrases) ? v.soomgoPhrases : []).find((x) => x.id === msg.id);
      if (!item) return { ok: false, error: '문구를 찾지 못했어요. CRM 을 새로고침해 주세요.' };
      const raw = Array.isArray(item.steps) && item.steps.length ? item.steps : item.text ? [{ type: 'text', text: item.text }] : [];
      if (!raw.length) return { ok: false, error: '보낼 내용이 없어요.' };
      // {고객명}·{닉네임} 은 지금 방 고객 이름으로, {마케터명} 은 CRM 이 넘긴 이름으로 바꾼다
      const head = await runSafe(sender.tab.id, SG.getHeaderName);
      const nick = typeof head === 'string' && head.trim() ? head.trim().replace(/\s*(고객님|고객|님)$/u, '') : '고객';
      const marketer = String((await chrome.storage.local.get(['soomgoPhraseMarketer'])).soomgoPhraseMarketer || '') || '상담사';
      const fill = (t) =>
        String(t || '')
          .replace(/\{([^{}\n]{1,30})\}/g, (_m, k) => `{${String(k).trim()}}`)
          .replace(/\{고객명\}/g, nick)
          .replace(/\{닉네임\}/g, nick)
          .replace(/\{마케터명\}/g, marketer);
      const steps = raw.map((st) => (st.type === 'text' ? { type: 'text', text: fill(st.text) } : st));
      // {평수}·{예상가} 처럼 여기서 못 채우는 칸이 남으면 보내지 않고 입력칸에만 넣는다(고쳐서 보내게)
      const left = steps.find((st) => st.type === 'text' && /\{[^{}\n]{1,10}\}/.test(st.text));
      if (left) return { ok: false, needEdit: true, text: left.text, error: '채울 칸이 남아 입력칸에 넣었어요. 고친 뒤 보내 주세요.' };
      const run = () => handle({ cmd: 'sendSteps', args: { steps, chatId, progressTabId: sender.tab.id, phraseId: msg.id } }).catch((e) => ({ ok: false, error: e?.message || String(e) }));
      const p = (queue = queue.then(run, run));
      return await p;
    })().then(sendResponse, (e) => sendResponse({ ok: false, error: e?.message || String(e) }));
    return true;
  }
  // 숨고 창 맨 위 「📞 전화요청」 단추 — 지금 방 고객에게 전화상담 요청을 보낸다
  if (msg && msg.kind === 'phoneRequest') {
    (async () => {
      const mine = await sess('soomgoTabId');
      if (!sender.tab || sender.tab.id !== mine) return { ok: false, error: '청소비서 숨고 창에서만 요청할 수 있어요.' };
      if (!chatIdFromUrl(sender.tab.url)) return { ok: false, error: '채팅방을 연 뒤 눌러 주세요.' };
      const tabId = sender.tab.id;
      const run = () => requestPhoneConsultation(tabId).catch(() => 'failed');
      const res = await (queue = queue.then(run, run));
      if (res === 'requested') return { ok: true };
      if (res === 'skipped') return { ok: false, error: '이 고객은 전화상담 요청을 보낼 수 없어요(이미 번호 공개 등)' };
      return { ok: false, error: '전화상담 요청 창을 찾지 못했어요. 숨고 전화 아이콘에서 직접 눌러 주세요.' };
    })().then(sendResponse, (e) => sendResponse({ ok: false, error: e?.message || String(e) }));
    return true;
  }
  // 숨고 창 맨 위 「✓ 상담완료」 — 이 방 고객을 청소비서 부재·보류에서 상담완료로(저장은 로그인된 CRM 창이 한다)
  if (msg && msg.kind === 'consultDone') {
    (async () => {
      const mine = await sess('soomgoTabId');
      if (!sender.tab || sender.tab.id !== mine) return { ok: false, error: '청소비서 숨고 창에서만 쓸 수 있어요.' };
      const chatId = chatIdFromUrl(sender.tab.url);
      if (!chatId) return { ok: false, error: '채팅방을 연 뒤 눌러 주세요.' };
      const head = await runSafe(sender.tab.id, SG.getHeaderName);
      const nickname = typeof head === 'string' ? head.trim().replace(/\s*(고객님|고객|님)$/u, '') : '';
      if (nickname.length < 2) return { ok: false, error: '고객 닉네임을 읽지 못했어요. 잠시 뒤 다시 눌러 주세요.' };
      const crmTabs = await chrome.tabs.query({ url: CRM_MATCH });
      if (!crmTabs.length) return { ok: false, error: '청소비서 CRM 창이 열려 있어야 저장돼요.' };
      const event = { type: 'consultDone', chatId, nickname, undo: msg.undo === true };
      for (const t of crmTabs) chrome.tabs.sendMessage(t.id, { kind: 'event', event }).catch(() => {});
      return { ok: true, nickname };
    })().then(sendResponse, (e) => sendResponse({ ok: false, error: e?.message || String(e) }));
    return true;
  }
  // 숨고 전화 아이콘에서 직접 「전화상담 요청하기」를 눌렀을 때 — 표시만 남긴다
  if (msg && msg.kind === 'pageChat') {
    void onPageChatSignal(sender.tab);
    return false;
  }
  if (msg && msg.kind === 'phoneMark') {
    (async () => {
      const mine = await sess('soomgoTabId');
      if (!sender.tab || sender.tab.id !== mine) return { ok: false };
      await markPhoneRequested(chatIdFromUrl(sender.tab.url));
      return { ok: true };
    })().then(sendResponse, () => sendResponse({ ok: false }));
    return true;
  }
  if (msg && msg.kind === 'whoami') {
    sess('soomgoTabId').then((id) => sendResponse({ tabId: sender.tab ? sender.tab.id : null, mine: Boolean(sender.tab && sender.tab.id === id) }));
    return true;
  }
  if (!msg || msg.kind !== 'req') return;
  // 숨고 창을 띄운 뒤 CRM 창을 다시 앞으로 — 다른 크롬 창이 앞에 뜨지 않게
  if (sender && sender.tab && sender.tab.windowId != null) {
    msg.fromWindowId = sender.tab.windowId;
    if (/\/admin\/crm/.test(sender.tab.url || '')) rememberCrmWindow(sender.tab.windowId).catch(() => {});
  }
  const busyFree = msg.cmd === 'ping' || msg.cmd === 'status';
  const job = async () => {
    try {
      return await handle(msg);
    } catch (e) {
      return { ok: false, code: e?.code || 'ERROR', error: e?.message || String(e) };
    }
  };
  const counted = async () => {
    busyJobs++;
    try {
      return await job();
    } finally {
      busyJobs--;
    }
  };
  const p = busyFree ? job() : (queue = queue.then(counted, counted));
  p.then(sendResponse);
  return true;
});

// 숨고 창의 방이 바뀌면 CRM 에 알린다
chrome.tabs.onUpdated.addListener(async (tabId, info, tab) => {
  if (!info.url) return;
  const mine = await sess('soomgoTabId');
  if (tabId !== mine) return;
  // 카카오·직접 로그인을 마치면 숨고가 첫 화면 등으로 보낸다 — 로그인됐으면 바로 채팅 목록으로(그래야 아래에서 보관됨)
  if (!isProSession(info.url) && /^https:\/\/soomgo\.com\//.test(info.url) && !/\/login|\/sign/.test(info.url)) {
    const pv = await chrome.storage.local.get('pendingLoginKey');
    if (pv.pendingLoginKey) {
      await sleep(600);
      const authed = await runSafe(tabId, function () { return (document.cookie || '').indexOf('authToken=') >= 0; });
      if (authed) chrome.tabs.update(tabId, { url: CHAT_LIST_URL }).catch(() => {});
    }
  }
  // 브랜드 전환 뒤 상담사가 숨고에 로그인을 마치면 그 로그인을 지금 브랜드로 저절로 보관
  if (isProSession(info.url)) {
    const v = await chrome.storage.local.get(['pendingLoginKey', 'currentBrand']);
    if (v.pendingLoginKey && v.currentBrand?.key === v.pendingLoginKey) {
      await sleep(1500);
      const account = await runSafe(tabId, readAccountInPage);
      const uid = await soomgoUserId();
      if ((await userIdFits(v.pendingLoginKey, uid)) === false) return; // 아직 다른 브랜드 계정
      if (account && !(await accountFitsBrand(v.pendingLoginKey, account))) return; // 아직 다른 브랜드 계정
      await rememberUserId(v.pendingLoginKey, uid);
      await saveSessionFor(v.pendingLoginKey, tab);
      await rememberAccount(v.pendingLoginKey, account);
      await chrome.storage.local.set({ pendingLoginKey: null });
    }
  }
  const event = { type: 'room', chatId: chatIdFromUrl(info.url), page: pageMode(info.url) };
  const crmTabs = await chrome.tabs.query({ url: CRM_MATCH });
  for (const t of crmTabs) chrome.tabs.sendMessage(t.id, { kind: 'event', event }).catch(() => {});
});

// ───────────── 폴더판 저절로 새 버전 받기 ─────────────
// 2분마다 배포 파일(latest.json)을 보고, 새 버전이면 PC 도우미(설치 묶음이 등록한 com.cbiseo.soomgo_updater)에게 받아 달라고 한다.
// 폴더에 새 파일이 들어오면 숨고 일을 하고 있지 않을 때 스스로 다시 읽는다. 도우미가 없으면 10분 작업이 받는다.
const LATEST_URL = 'https://raw.githubusercontent.com/skcleantec/skcleantec/staging/tools/soomgo-extension/dist/latest.json';
const NATIVE_HOST = 'com.cbiseo.soomgo_updater';
let busyJobs = 0;
function verNum(v) {
  return String(v || '').split('.').map((x) => parseInt(x, 10) || 0).reduce((a, x) => a * 1000 + x, 0);
}
async function diskVersion() {
  const d = await fetch(chrome.runtime.getURL('manifest.json'), { cache: 'no-store' }).then((r) => r.json()).catch(() => null);
  return d && d.version ? d.version : null;
}
// 새 버전이 폴더에 받아지면 숨고 창 위쪽 줄 단추가 「업데이트」로 바뀐다 (누르면 확장·숨고 창·CRM 을 함께 새로 읽음)
async function reloadIfNewOnDisk() {
  const disk = await diskVersion();
  const running = chrome.runtime.getManifest().version;
  const has = Boolean(disk && verNum(disk) > verNum(running));
  const cur = (await chrome.storage.local.get('soomgoUpdate')).soomgoUpdate || null;
  if (has && (!cur || cur.latest !== disk)) await chrome.storage.local.set({ soomgoUpdate: { latest: disk } });
  if (!has && cur) await chrome.storage.local.remove('soomgoUpdate');
  // 저절로 바꾼다 — 정보 갖고오기·보내기 중이 아닐 때만. CRM 화면은 새로고침하지 않고(쓰던 접수란이 날아가지 않게) 다리만 다시 심는다
  if (has && busyJobs === 0) {
    await chrome.storage.local.set({ reloadSoomgoAfterUpdate: Date.now() });
    chrome.runtime.reload();
    return true;
  }
  return false;
}
/** 업데이트·새로고침 단추 — 새 파일을 받아 두고 확장을 다시 읽은 뒤 숨고 창·CRM 화면도 새로 읽는다 */
async function applyUpdate() {
  try {
    const res = await fetch(LATEST_URL, { cache: 'no-store' });
    const j = res.ok ? await res.json() : null;
    const disk = await diskVersion();
    if (j && typeof j.version === 'string' && (!disk || verNum(disk) < verNum(j.version))) await nativeUpdate(j);
  } catch {
    /* 받은 것까지만 */
  }
  await chrome.storage.local.set({ reloadTabsAfterUpdate: Date.now() });
  setTimeout(() => chrome.runtime.reload(), 200);
  return { ok: true, reloading: true };
}
function nativeUpdate(latest) {
  return new Promise((resolve) => {
    try {
      chrome.runtime.sendNativeMessage(
        NATIVE_HOST,
        { cmd: 'update', ...(latest ? { version: latest.version, zip: latest.zip, sha256: latest.sha256 } : {}) },
        (res) => resolve(chrome.runtime.lastError || !res ? { ok: false } : res),
      );
    } catch {
      resolve({ ok: false });
    }
  });
}
async function checkRemote() {
  if (chrome.runtime.getManifest().update_url) return;
  try {
    if (await reloadIfNewOnDisk()) return;
    const res = await fetch(LATEST_URL, { cache: 'no-store' });
    if (!res.ok) return;
    const j = await res.json();
    if (!j || typeof j.version !== 'string' || typeof j.zip !== 'string' || !/^[0-9a-f]{64}$/i.test(String(j.sha256 || ''))) return;
    if (verNum(j.version) <= verNum(chrome.runtime.getManifest().version)) return;
    const disk = await diskVersion();
    if (!disk || verNum(disk) < verNum(j.version)) await nativeUpdate(j);
    await reloadIfNewOnDisk();
  } catch {
    /* 다음에 */
  }
}
if (!chrome.runtime.getManifest().update_url) {
  chrome.alarms.create('cbSoomgoVer', { periodInMinutes: 2 });
  chrome.alarms.onAlarm.addListener((a) => {
    if (a.name === 'cbSoomgoVer') void checkRemote();
  });
  void checkRemote();
}

// 새 버전으로 바뀌면 이미 열려 있는 CRM 화면에 다리를 다시 심는다 (CRM 새로고침 없이 이어서 쓰게)
chrome.runtime.onStartup.addListener(() => void normalizeSoomgoCookies());
// 숨고 화면이 열릴 때마다 겹친 로그인 쿠키를 정리 (로그인·로그아웃 직후 포함)
let normalizeTimer = null;
chrome.tabs.onUpdated.addListener((_tabId, info, tab) => {
  if (info.status !== 'complete' || !/^https:\/\/([a-z0-9-]+\.)?soomgo\.com\//.test(tab?.url || '')) return;
  if (normalizeTimer) clearTimeout(normalizeTimer);
  normalizeTimer = setTimeout(() => void normalizeSoomgoCookies(), 300);
});
chrome.runtime.onInstalled.addListener(async () => {
  void normalizeSoomgoCookies();
  await chrome.storage.local.remove('soomgoUpdate');
  const v = await chrome.storage.local.get(['reloadTabsAfterUpdate', 'reloadSoomgoAfterUpdate']);
  const reloadAll = v.reloadTabsAfterUpdate && Date.now() - v.reloadTabsAfterUpdate < 60000;
  const reloadSoomgo = reloadAll || (v.reloadSoomgoAfterUpdate && Date.now() - v.reloadSoomgoAfterUpdate < 60000);
  await chrome.storage.local.remove(['reloadTabsAfterUpdate', 'reloadSoomgoAfterUpdate']);
  const tabs = await chrome.tabs.query({ url: CRM_MATCH });
  for (const t of tabs) {
    // 「업데이트」를 눌렀으면 CRM 도 새로 읽고, 아니면 다리만 다시 심는다
    if (reloadAll) chrome.tabs.reload(t.id).catch(() => {});
    else chrome.scripting.executeScript({ target: { tabId: t.id }, files: ['relay.js'] }).catch(() => {});
  }
  if (reloadSoomgo) {
    // 숨고 창 위쪽 줄·내 문구 줄을 새 버전으로 (숨고 창만 새로 읽음)
    const sg = await chrome.tabs.query({ url: SOOMGO_MATCH });
    for (const t of sg) {
      const w = await chrome.windows.get(t.windowId).catch(() => null);
      if (w && w.type === 'popup') chrome.tabs.reload(t.id).catch(() => {});
    }
  }
});


// ───────────── 사진 보내기 (ChatRoomManager.upload_images) ─────────────
async function fetchImageFile(url) {
  const u = String(url || '');
  if (!/^https:\/\//.test(u)) throw codeErr('BAD_IMAGE', '사진 주소가 올바르지 않습니다.');
  const res = await fetch(u, { cache: 'no-store' });
  if (!res.ok) throw codeErr('IMAGE_DOWNLOAD', `사진을 받지 못했습니다 (${res.status}).`);
  const blob = await res.blob();
  if (blob.size > 15 * 1024 * 1024) throw codeErr('IMAGE_TOO_BIG', '사진이 너무 큽니다.');
  const buf = new Uint8Array(await blob.arrayBuffer());
  let bin = '';
  for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode.apply(null, buf.subarray(i, i + 0x8000));
  const type = blob.type && blob.type.startsWith('image/') ? blob.type : 'image/jpeg';
  const ext = type.split('/')[1].replace('jpeg', 'jpg');
  return { b64: btoa(bin), type, name: `photo_${Date.now()}_${Math.random().toString(36).slice(2, 6)}.${ext}` };
}

async function uploadImagesInPage(files) {
  var wait = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };
  function visible(el) {
    if (!el || !el.getBoundingClientRect) return false;
    var r = el.getBoundingClientRect();
    var st = window.getComputedStyle(el);
    return r.width > 6 && r.height > 6 && st.display !== 'none' && st.visibility !== 'hidden';
  }
  function findInput() {
    var list = document.querySelectorAll('input[type="file"], input[accept*="image"]');
    for (var i = 0; i < list.length; i++) if (!list[i].disabled) return list[i];
    return null;
  }
  var msg = document.querySelector('textarea[name="message-input"], textarea.message-input') || document.querySelector('textarea');
  if (msg) { try { msg.focus(); msg.click(); } catch (e) {} await wait(200); }
  var input = findInput();
  if (!input) {
    var sels = ['button[aria-label*="이미지"]', 'button[aria-label*="사진"]', 'button[aria-label*="첨부"]', '[class*="attach"]', 'img[alt*="첨부"]', 'img[alt*="이미지"]'];
    for (var s = 0; s < sels.length && !input; s++) {
      var els = document.querySelectorAll(sels[s]);
      for (var k = 0; k < els.length && !input; k++) {
        if (!visible(els[k])) continue;
        try { els[k].click(); } catch (e) {}
        await wait(350);
        input = findInput();
      }
    }
  }
  if (!input) return { ok: false, step: 'file_input' };
  var dt = new DataTransfer();
  files.forEach(function (f) {
    var bin = atob(f.b64);
    var arr = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
    dt.items.add(new File([arr], f.name, { type: f.type }));
  });
  input.files = dt.files;
  input.dispatchEvent(new Event('input', { bubbles: true }));
  input.dispatchEvent(new Event('change', { bubbles: true }));
  // 첨부 미리보기가 붙을 때까지만 기다린다(그림 수가 늘면 붙은 것). 최대 1.2초
  var cntBefore = document.querySelectorAll('img, [class*="preview"], [class*="thumb"]').length;
  var attached = false;
  for (var a2 = 0; a2 < 8; a2++) {
    await wait(150);
    if (document.querySelectorAll('img, [class*="preview"], [class*="thumb"]').length > cntBefore) { attached = true; break; }
  }
  // 미리보기를 못 알아봐도 예전과 같은 시간(1.1초)은 기다린 셈이 되게
  if (!attached) await wait(300);
  // 첨부 뒤 보내기 단추 (입력칸 오른쪽 · 「전송」)
  var btn = null;
  var cands = document.querySelectorAll('button, [role="button"], img.btn-submit, .btn-submit');
  for (var j = 0; j < cands.length; j++) {
    var b = cands[j];
    if (!visible(b)) continue;
    var label = ((b.getAttribute('aria-label') || '') + ' ' + (b.textContent || '') + ' ' + (b.getAttribute('alt') || '')).trim();
    if (/전송|보내기|submit|send/i.test(label) || String(b.className || '').indexOf('submit') >= 0) { btn = b; break; }
  }
  if (!btn && msg) {
    var ir = msg.getBoundingClientRect();
    var best = null, bestDist = 1e9;
    var all = document.querySelectorAll('button, [role="button"]');
    for (var q = 0; q < all.length; q++) {
      var c = all[q];
      if (!visible(c)) continue;
      var br = c.getBoundingClientRect();
      if (br.left < ir.right - 8 || Math.abs(br.bottom - ir.bottom) > 72 || br.width < 28) continue;
      if (br.left - ir.right < bestDist) { bestDist = br.left - ir.right; best = c; }
    }
    btn = best;
  }
  if (!btn) return { ok: false, step: 'send_button', attached: true };
  // 사진이 실제로 대화에 올라간 것을 보고 나서 끝낸다 — 뒤따르는 글이 사진보다 먼저 가지 않게
  // (사진 수가 달라지거나 대화 칸이 길어지면 올라간 것 — 그 뒤 잠깐 더 변화가 없을 때까지 기다린다)
  var scroller = null;
  var els = document.querySelectorAll('div, section, main, ul');
  for (var e2 = 0; e2 < els.length; e2++) {
    var el = els[e2];
    if (el.scrollHeight > el.clientHeight + 40 && /(auto|scroll)/.test(window.getComputedStyle(el).overflowY) && (!scroller || el.scrollHeight > scroller.scrollHeight)) scroller = el;
  }
  var snap = function () { return document.querySelectorAll('img').length + '|' + (scroller ? scroller.scrollHeight : 0); };
  var before = snap();
  btn.click();
  var last = before;
  var changedAt = 0;
  for (var w = 0; w < 100; w++) {
    await wait(200);
    var now = snap();
    if (now !== last) { last = now; changedAt = Date.now(); }
    else if (changedAt && Date.now() - changedAt > 600) return { ok: true, confirmed: true };
  }
  return { ok: true, confirmed: false };
}

/** 열린 채팅방에 사진을 보낸다 (실제 고객에게 간다) */
async function sendImages(args, opts) {
  if (!opts || !opts.prepared) await requireRightAccount();
  const tab = await requireTab();
  const cur = chatIdFromUrl(tab.url);
  if (!cur) throw codeErr('NOT_IN_ROOM', '숨고 창에서 고객 채팅방을 먼저 열어 주세요.');
  if (args.chatId && String(args.chatId) !== cur) throw codeErr('ROOM_CHANGED', '숨고 창의 채팅방이 바뀌었습니다. 다시 확인해 주세요.');
  if (!opts || !opts.prepared) await dismissOverlays(tab.id, 1);
  const r = await run(tab.id, uploadImagesInPage, [args.files]);
  if (!r || !r.ok) {
    throw codeErr('IMAGE_SEND', r && r.attached ? '사진은 넣었는데 보내기 단추를 찾지 못했습니다. 숨고 창에서 확인해 주세요.' : '숨고 사진 첨부 칸을 찾지 못했습니다.');
  }
  return { ok: true };
}

// ───────────── 새 채팅 알림·안심번호 통화 감지 (ChatListWatcher · CallModalManager) ─────────────
// 숨고 창 안에서 목록 글자만 읽는다(클릭·입력 없음). CRM 이 상태를 물을 때마다 모아 둔 것을 가져온다.
const W = { loaded: false, pending: [], store: [], dedupe: {}, lastPreview: {}, watchIds: [], idsDirty: false, snapshot: [], call: null, ackedCallAt: 0, fb: null, room: null, ws: [], meta: null };
let emitSeq = 0; // 새 말이 잡힐 때마다 오른다
async function wLoad() {
  if (W.loaded) return;
  const v = await chrome.storage.session.get('chatWatch');
  Object.assign(W, v.chatWatch || {});
  W.loaded = true;
}
async function wSave() {
  const { loaded: _l, ...rest } = W;
  void _l;
  await chrome.storage.session.set({ chatWatch: rest });
}
function wShouldEmit(row) {
  const chatId = String(row.chatId || '');
  const preview = String(row.previewText || '').trim();
  const unread = Number(row.unreadCount || 0);
  const kind = String(row.previewKind || '');
  const watched = W.watchIds.includes(chatId);
  const now = Number(row.capturedAt) || Date.now();
  if (watched) {
    if (W.lastPreview[chatId] !== preview) {
      W.lastPreview[chatId] = preview;
      const key = `watch|${chatId}|${preview}`;
      if (W.dedupe[key] && now - W.dedupe[key] < 4000) return false;
      W.dedupe[key] = now;
      return true;
    }
    if (!(unread >= 1 || kind === 'quote_read')) return false;
  } else if (unread < 1 && kind !== 'quote_read') return false;
  if (!String(row.customerName || '').trim() && !String(row.messagePreview || '').trim()) return false;
  if (kind === 'smart_quote' && !watched) return false;
  const key = `${chatId}|${preview}|${unread}`;
  const ttl = watched ? 4000 : 60000;
  if (W.dedupe[key] && now - W.dedupe[key] < ttl) return false;
  W.dedupe[key] = now;
  if (preview) W.lastPreview[chatId] = preview;
  return true;
}
function wRow(row, withId) {
  const out = {
    chatId: String(row.chatId || ''),
    customerName: row.customerName || null,
    hiredMe: Boolean(row.hiredMe),
    hiredOther: Boolean(row.hiredOther),
    serviceRegion: row.serviceRegion || null,
    previewText: String(row.previewText || '').trim() || '(내용 없음)',
    messagePreview: String(row.messagePreview || '').trim() || null,
    parseQuality: row.parseQuality || 'fallback',
    previewKind: row.previewKind || 'unknown',
    unreadCount: Number(row.unreadCount || 0),
    listTimeLabel: row.listTimeLabel || null,
    rawLines: Array.isArray(row.rawLines) ? row.rawLines : null,
    capturedAt: Number(row.capturedAt) || Date.now(),
  };
  return withId ? { id: crypto.randomUUID(), ...out } : out;
}
async function watchState() {
  await wLoad();
  return {
    chatWatchActive: true,
    callWatchActive: true,
    chatAlerts: W.pending,
    chatAlertCount: W.pending.length,
    chatInbox: W.store.slice().reverse(),
    openRoom: W.room || null,
    chatEvents: Array.isArray(W.ws) ? W.ws : [],
    chatListSnapshot: W.snapshot,
    chatMeta: W.meta && Array.isArray(W.meta.rows) ? W.meta.rows : [],
    chatMetaAt: W.meta ? W.meta.at : null,
    watchedChatIds: W.watchIds,
    pendingCallPhone: W.call ? W.call.phone : null,
    pendingCallAt: W.call ? W.call.at : null,
  };
}
/** 숨고 화면이 바뀔 때(목록으로 가기 등) DOM 변화마다 목록 전체를 다시 읽어 버벅이던 것을 막는다.
 *  변화가 몰려도 최대 1초에 한 번만 읽고, 마지막 변화 뒤 한 번은 꼭 읽는다. */
function throttleChatScanInPage() {
  var w = window;
  if (!w.__soomgoBridgeRunChatScan || w.__cbScanThrottled) return true;
  var raw = w.__soomgoBridgeRunChatScan;
  var last = 0;
  var timer = null;
  var GAP = 1000;
  function run() {
    timer = null;
    last = Date.now();
    raw();
  }
  w.__soomgoBridgeRunChatScan = function () {
    if (timer) return;
    var wait = last + GAP - Date.now();
    if (wait <= 0) wait = 0;
    timer = setTimeout(run, Math.max(wait, 150));
  };
  w.__cbScanThrottled = true;
  return true;
}

/**
 * 숨고 목록에 새 말이 잡히는 순간 알린다 — 감시 도구가 사건을 쌓을 때 화면에 신호를 띄우고,
 * 숨고 화면에 심어 둔 다리(brand-bar.js)가 그 신호를 확장에 넘긴다. (기다렸다 묻는 대신 바로 알기)
 */
function hookChatEventsInPage() {
  var w = window.__soomgoBridgeChatListWatch;
  if (!w || !w.events || w.__cbPushHooked) return true;
  var orig = w.events.push;
  w.events.push = function () {
    var r = orig.apply(this, arguments);
    try {
      window.postMessage({ __cbSoomgoPage: 'chat' }, location.origin);
    } catch (e) {
      /* 신호를 못 띄워도 예전처럼 물어볼 때 가져간다 */
    }
    return r;
  };
  w.__cbPushHooked = true;
  return true;
}

let pageChatTimer = null;
/** 숨고 화면이 「새 말이 왔다」고 알리면 — 사건을 거둬 두고 청소비서 화면들에 바로 알린다 */
async function onPageChatSignal(senderTab) {
  const mine = await sess('soomgoTabId');
  if (!senderTab || senderTab.id !== mine) return;
  if (pageChatTimer) return; // 한꺼번에 여러 줄이 바뀌어도 한 번만
  pageChatTimer = setTimeout(async () => {
    pageChatTimer = null;
    try {
      const t = await chrome.tabs.get(mine);
      const before = emitSeq;
      await pollWatchers(t);
      if (emitSeq === before) return; // 화면만 바뀌고 새 말은 없다
      const crmTabs = await chrome.tabs.query({ url: CRM_MATCH });
      for (const c of crmTabs) chrome.tabs.sendMessage(c.id, { kind: 'event', event: { type: 'chat' } }).catch(() => {});
    } catch {
      /* 창이 닫혔으면 넘어간다 */
    }
  }, 400);
}

/** 숨고 목록이 바뀌는 순간 신호를 띄운다(감시 도구가 못 읽는 화면에서도 바로 알기) */
function watchListChangesInPage() {
  if (window.__cbListObs || !document.body) return true;
  var t = null;
  window.__cbListObs = new MutationObserver(function () {
    if (t) return;
    t = setTimeout(function () {
      t = null;
      try {
        window.postMessage({ __cbSoomgoPage: 'chat' }, location.origin);
      } catch (e) {
        /* 못 띄워도 물어볼 때 가져간다 */
      }
    }, 700);
  });
  window.__cbListObs.observe(document.body, { childList: true, subtree: true, characterData: true });
  return true;
}
/** 열려 있는 방의 대화 모양 — 줄 수와 마지막 줄 글(달라지면 새 말이 온 것) */
function roomSigInPage() {
  var ul = document.querySelector('.chat-messages ul');
  if (!ul) return '';
  var n = ul.children.length;
  if (!n) return '';
  var last = ul.children[n - 1];
  var txt = String((last && (last.innerText || last.textContent)) || '').replace(/\s+/g, ' ').trim();
  return n + '|' + txt.slice(-120);
}
/** 지금 열려 있는 방의 대화를 그대로 읽는다 — 화면을 옮기지 않는다(상담사가 쓰는 중이어도 방해하지 않게) */
async function readOpenTranscript() {
  const tab = await requireTab();
  const chatId = chatIdFromUrl(tab.url);
  if (!chatId) return { ok: false, error: '열려 있는 채팅방이 없어요.' };
  const messages = (await runSafe(tab.id, transcriptInPage)) || [];
  const header = await runSafe(tab.id, SG.getHeaderName);
  const after = await chrome.tabs.get(tab.id).catch(() => null);
  // 읽는 사이 다른 방으로 옮겼으면 버린다(다른 방 대화가 섞이지 않게)
  if (!after || chatIdFromUrl(after.url) !== chatId) return { ok: false, error: '읽는 사이 방이 바뀌었어요.' };
  return {
    ok: true,
    chatId,
    customerName: typeof header === 'string' && header.trim() ? header.trim() : null,
    hiredOther: Boolean(await runSafe(tab.id, hiredOtherInPage)),
    messages,
  };
}
/** 직접 읽은 목록에서 「새 말이 온 방」을 골라 쌓는다. 처음 읽을 때는 기준만 잡는다(전부터 쌓인 것은 건드리지 않는다) */
function fbApply(rows) {
  const first = !W.fb;
  const sig = W.fb || {};
  const now = Date.now();
  rows.forEach((r, idx) => {
    const chatId = String(r.chatId || '');
    if (!chatId) return;
    const preview = String(r.preview || '').trim();
    const hired = r.hiredMe ? 'm' : r.hiredOther ? 'o' : '';
    const unread = Number(r.unreadCount || 0);
    const s = `${preview}|${unread}|${hired}`;
    const prev = sig[chatId];
    sig[chatId] = s;
    if (first || prev === s) return;
    if (prev === undefined && idx > 4) return; // 스크롤로 새로 보인 옛 방
    const hiredChanged = Boolean(hired) && (prev === undefined ? false : !prev.endsWith(`|${hired}`));
    const kind = /견적을 읽었어요/.test(preview) ? 'quote_read' : /채팅방을 나갔습니다|채팅방을 나갔어요/.test(preview) ? 'left' : 'message';
    if (!hiredChanged && (unread < 1 || kind !== 'message')) return;
    const alert = wRow(
      { chatId, customerName: r.customerName, hiredMe: r.hiredMe, hiredOther: r.hiredOther, serviceRegion: r.region, previewText: preview, messagePreview: preview, parseQuality: 'list', previewKind: kind, unreadCount: unread, capturedAt: now },
      true,
    );
    W.store.push(alert);
    W.pending.push(alert);
    emitSeq++;
  });
  const keys = Object.keys(sig);
  if (keys.length > 3000) for (const k of keys.slice(0, keys.length - 2000)) delete sig[k];
  W.fb = sig;
  W.snapshot = rows.map((r) => wRow({ ...r, serviceRegion: r.region, previewText: r.preview, messagePreview: r.preview, previewKind: 'message' }, false));
}

async function pollWatchers(tab) {
  await wLoad();
  const mode = pageMode(tab.url);
  try {
    // 숨고가 실시간으로 알려 주는 「메시지가 왔다」 신호 — 어느 화면에 있든(목록·방 안) 모든 방의 새 말이 잡힌다
    if (isProSession(tab.url)) {
      const hooked = await runSafe(tab.id, function () { return !!window.__cbWsHook; });
      if (hooked === false) await chrome.scripting.executeScript({ target: { tabId: tab.id }, world: 'MAIN', files: ['ws-hook.js'] }).catch(() => {});
      const got = await runSafe(tab.id, function () {
        var q = window.__cbWsMsgs;
        return q && q.length ? q.splice(0, q.length) : [];
      });
      if (Array.isArray(got) && got.length) {
        if (!Array.isArray(W.ws)) W.ws = [];
        const have = new Set(W.ws.map((x) => x.id));
        for (const e of got) {
          if (!e || !e.id || !e.chatId || have.has(e.id)) continue;
          have.add(e.id);
          W.ws.push({ id: String(e.id), chatId: String(e.chatId), from: e.from === 'c' ? 'c' : e.from === 'p' ? 'p' : 's', name: e.name || null, text: String(e.text || '').slice(0, 3000), kind: String(e.kind || ''), files: Number(e.files) || 0, at: Number(e.at) || Date.now(), capturedAt: Date.now() });
          emitSeq++;
        }
        if (W.ws.length > 300) W.ws = W.ws.slice(-300);
      }
    }
    if (mode === 'chat_list' || mode === 'chat_room') await runSafe(tab.id, watchListChangesInPage);
    // 목록 줄의 고객번호·접속 중·즐겨찾기·고용 상태 — 화면 자료와 실시간 신호에서 읽는다(목록이 보일 때만)
    if (mode === 'chat_list' || mode === 'chat_room') {
      const meta = await runSafe(tab.id, listMetaInPage);
      if (Array.isArray(meta) && meta.length) W.meta = { at: Date.now(), rows: meta };
    }
    if (mode === 'chat_list' || mode === 'chat_room') {
      const installed = await runSafe(tab.id, function () {
        return !!(window.__soomgoBridgeChatListWatch && window.__soomgoBridgeChatListWatch.installed);
      });
      if (!installed) await runSafe(tab.id, SG.installChatWatcher);
      await runSafe(tab.id, throttleChatScanInPage);
      await runSafe(tab.id, hookChatEventsInPage);
      if (!installed || W.idsDirty) {
        await runSafe(tab.id, SG.setWatchChatIds, [W.watchIds]);
        W.idsDirty = false;
      }
      const raw = (await runSafe(tab.id, SG.drainChatEvents)) || [];
      for (const item of Array.isArray(raw) ? raw : []) {
        if (!item || typeof item !== 'object' || !wShouldEmit(item)) continue;
        const alert = wRow(item, true);
        W.store.push(alert);
        W.pending.push(alert);
        emitSeq++;
      }
      if (W.store.length > 200) W.store = W.store.slice(-200);
      if (W.pending.length > 50) W.pending = W.pending.slice(-50);
      const cut = Date.now() - 10 * 60000;
      for (const k of Object.keys(W.dedupe)) if (W.dedupe[k] < cut) delete W.dedupe[k];
      if (mode === 'chat_list') {
        const snap = await runSafe(tab.id, SG.chatListSnapshot);
        if (Array.isArray(snap) && snap.length) W.snapshot = snap.filter((r) => r && r.chatId).map((r) => wRow(r, false));
        else {
          // 감시 도구가 이 화면 모양(좁은 숨고 창)을 못 읽을 때 — 목록을 직접 읽어 달라진 줄을 찾는다
          const rows = await runSafe(tab.id, learnRowsInPage, [40]);
          if (Array.isArray(rows) && rows.length) fbApply(rows);
        }
      }
    }
    if (mode === 'chat_room') {
      // 지금 열려 있는 방의 대화가 달라졌는지(새 말·방 바꿈) — 상담사가 보고 있는 방은 「안 읽음」이 없어 목록으로는 못 잡는다
      const openId = chatIdFromUrl(tab.url);
      const roomSig = await runSafe(tab.id, roomSigInPage);
      if (openId && typeof roomSig === 'string' && roomSig) {
        if (!W.room || W.room.chatId !== openId || W.room.sig !== roomSig) {
          W.room = { chatId: openId, sig: roomSig, at: Date.now() };
          emitSeq++;
        }
      }
      await runSafe(tab.id, SG.installCallWatcher);
      const pc = await runSafe(tab.id, function () { return window.__soomgoBridgePendingCall || null; });
      if (pc && pc.phone && Number(pc.at) > (W.ackedCallAt || 0) && (!W.call || W.call.at !== pc.at)) {
        W.call = { phone: SGP.safePhoneFromText(pc.phone) || SGP.formatSafePhone(pc.phone), at: Number(pc.at) || Date.now() };
      }
    }
  } catch {
    /* 감시는 못 해도 일은 계속 */
  }
  await wSave();
  return watchState();
}
