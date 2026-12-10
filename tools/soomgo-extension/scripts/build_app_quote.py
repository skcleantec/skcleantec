"""마케터 앱(안드로이드) 숨고 채팅방 「견적보내기」 스크립트를 만든다.
PC 확장의 「정보 갖고오기」(요청서 열어 읽기·채팅 글 읽기)와 「보내기」(글·사진)를 그대로 묶어 앱 화면 안에서 돌린다.
실행: python3 tools/soomgo-extension/scripts/build_app_quote.py
"""
import pathlib
import re

root = pathlib.Path(__file__).resolve().parents[1]
ext = root / "extension"
out = root.parents[1] / "apps/telecrm-android/app/src/main/assets/soomgo/quote.js"

parse = (ext / "parse.js").read_text(encoding="utf-8")
gen = (ext / "soomgo-scripts.gen.js").read_text(encoding="utf-8")
bg = (ext / "bg.js").read_text(encoding="utf-8")


def bg_func(name: str) -> str:
    """bg.js 의 페이지 함수 하나를 통째로 꺼낸다(중괄호 짝 맞추기)."""
    m = re.search(r"^(async )?function " + re.escape(name) + r"\(", bg, re.M)
    if not m:
        raise SystemExit(f"bg.js 에 {name} 이 없습니다")
    i = bg.index("{", m.end())
    depth = 0
    j = i
    in_str = None
    while j < len(bg):
        ch = bg[j]
        if in_str:
            if ch == "\\":
                j += 2
                continue
            if ch == in_str:
                in_str = None
        elif ch in "'\"`":
            in_str = ch
        elif ch == "{":
            depth += 1
        elif ch == "}":
            depth -= 1
            if depth == 0:
                return bg[m.start() : j + 1]
        j += 1
    raise SystemExit(f"{name} 끝을 찾지 못했습니다")


req_items = re.search(r"const REQ_ITEMS = (`[^`]+`);", bg).group(1)

page_funcs = "\n".join(
    bg_func(n)
    for n in [
        "customerMessagesInPage",
        "hasRequestItemsInPage",
        "putSendTextInPage",
        "finishSendInPage",
        "uploadImagesInPage",
        "closeOpenWindowsInPage",
        "anyOpenWindowInPage",
    ]
)

driver = r"""
var REQ_ITEMS = __REQ_ITEMS__;
var DELAY = 450;
function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
function safe(fn) { try { return fn(); } catch (e) { return undefined; } }
async function asafe(fn) { try { return await fn(); } catch (e) { return undefined; } }
function chatIdNow() { var m = location.pathname.match(/\/pro\/chats\/(\d+)/); return m ? m[1] : null; }

async function dismissOverlays(maxRounds) {
  for (var i = 0; i < (maxRounds || 2); i++) {
    if (!safe(function () { return SG.isBlockingOverlay(); })) break;
    var ok = safe(function () { return SG.dismissBlocking(); });
    if (!ok) ok = safe(function () { return SG.dismissMaintenance(); });
    if (!ok) break;
    await sleep(DELAY * 0.3);
  }
}
function readRequestOnce() {
  var raw = safe(function () { return SG.extractBvRequest(); });
  if (!raw || typeof raw !== 'object') raw = safe(function () { return SG.extractRequest(); });
  return SGP.shapeRequestRaw(raw);
}
function isOpen() { return Boolean(safe(function () { return SG.isRequestOpen(); })); }
function hasItems() { return Boolean(safe(function () { return hasRequestItemsInPage(REQ_ITEMS); })); }
async function waitRequestReady(ms) {
  var end = Date.now() + ms, stable = 0, last = -1;
  while (Date.now() < end) {
    if (!isOpen()) { stable = 0; await sleep(100); continue; }
    var d = readRequestOnce() || {};
    var n = SGP.cleanPairCount(d);
    if (SGP.isComplete(d)) {
      stable = n === last && n > 0 ? stable + 1 : 1;
      last = n;
      if (stable >= 2) return true;
      await sleep(250);
    } else { stable = 0; last = -1; await sleep(100); }
  }
  return SGP.isComplete(readRequestOnce() || {});
}
async function closeRequest() {
  for (var i = 0; i < 5; i++) {
    if (!isOpen()) return true;
    safe(function () { return SG.closeRequest(); });
    await sleep(DELAY * 0.28);
  }
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true }));
  await sleep(DELAY * 0.22);
  return !isOpen();
}
async function tryOpenVia(fn, waitMs) {
  var clicked = safe(fn);
  if (!clicked) return false;
  await sleep(DELAY * 0.35);
  if (!hasItems()) { safe(function () { return SG.clickRequestDetailTab(); }); await sleep(DELAY * 0.25); }
  if (hasItems()) return true;
  return waitRequestReady(waitMs);
}
async function openRequest() {
  await dismissOverlays(2);
  if (isOpen()) { var d0 = readRequestOnce(); if (d0 && SGP.isComplete(d0)) return true; }
  var openers = [SG.openProfileRequest, SG.openCustomerRequestView, SG.openInlineRequestView, SG.openRequestByHeader];
  for (var k = 0; k < openers.length; k++) {
    if (!openers[k]) continue;
    await dismissOverlays(2);
    if (await tryOpenVia(openers[k], 4000)) return true;
    if (isOpen() && hasItems()) return true;
    if (isOpen() && !hasItems()) { await closeRequest(); await sleep(DELAY * 0.2); }
  }
  return isOpen() && hasItems();
}
async function closeAll(roomPath) {
  for (var i = 0; i < 4; i++) {
    if (!safe(function () { return anyOpenWindowInPage(); })) break;
    safe(function () { return closeOpenWindowsInPage(); });
    await sleep(200);
  }
  var now = location.pathname.replace(/\/$/, '');
  if (roomPath && now !== roomPath && now.indexOf(roomPath) === 0) { history.back(); await sleep(400); }
}

/** 이 방 고객 정보 — 요청서(평수·방·화장실·주소…) + 고객이 보낸 글. 고객에게 아무것도 보내지 않는다 */
async function extractRoom() {
  var chatId = chatIdNow();
  if (!chatId) return { ok: false, error: '고객 채팅방을 먼저 열어 주세요.' };
  var roomPath = location.pathname.replace(/\/$/, '');
  await dismissOverlays(1);
  var header = safe(function () { return SG.getHeaderName(); });
  var headerName = typeof header === 'string' && header.trim() ? header.trim() : null;
  var req = {};
  await closeRequest();
  await sleep(DELAY * 0.15);
  var opened = await openRequest();
  if (opened) {
    await waitRequestReady(8000);
    for (var i = 0; i < 6; i++) {
      if (i > 0) await sleep(300);
      if (!isOpen()) break;
      req = SGP.mergePayload(req, readRequestOnce() || {});
      var memo = SGP.buildMemo(req);
      if (memo) req.requestMemo = memo;
      if (SGP.isComplete(req)) break;
    }
    await closeRequest();
    await sleep(DELAY * 0.12);
  }
  await closeAll(roomPath);
  var messages = safe(function () { return customerMessagesInPage(); }) || [];
  var parsed = SGP.fieldsFromTexts(messages) || {};
  // 요청서를 못 열었거나 빈 칸이면 고객이 채팅에 쓴 글에서 「32평」·「방3」·「화장실2」를 찾는다
  var joined = messages.join('\n');
  function firstNum(re) { var m = joined.match(re); return m ? m[1] : null; }
  if (!parsed.pyeong) parsed.pyeong = firstNum(/(\d{1,3}(?:\.\d)?)\s*평/);
  if (!parsed.roomCount) parsed.roomCount = firstNum(/방\s*(?:은|이|개수)?\s*(\d)\s*(?:개|칸)?/);
  if (!parsed.bathroomCount) parsed.bathroomCount = firstNum(/화장실\s*(?:은|이|개수)?\s*(\d)/);
  var memoText = [req.requestMemo || '', messages.join('\n')].filter(Boolean).join('\n').slice(0, 3000);
  return {
    ok: true,
    chatId: chatId,
    nickname: req.customerName || headerName || null,
    requestOpened: Boolean(opened),
    pyeong: req.pyeong != null && String(req.pyeong).trim() ? String(req.pyeong) : (parsed.pyeong || null),
    roomCount: req.roomCount || parsed.roomCount || null,
    bathroomCount: req.bathroomCount || parsed.bathroomCount || null,
    verandaCount: req.verandaCount || parsed.verandaCount || null,
    buildingType: req.buildingType || null,
    serviceType: req.serviceType || null,
    region: req.region || parsed.address || null,
    phone: parsed.phone && String(parsed.phone).replace(/\D/g, '').indexOf('01') === 0 ? String(parsed.phone) : null,
    memoText: memoText
  };
}

/** 열린 방에 글 하나 보내기 — 방이 바뀌었으면 보내지 않는다 */
async function sendText(text, wantChatId) {
  var cur = chatIdNow();
  if (!cur) return { ok: false, error: '채팅방이 열려 있지 않아요.' };
  if (wantChatId && cur !== String(wantChatId)) return { ok: false, error: '채팅방이 바뀌어 보내지 않았어요.' };
  await dismissOverlays(1);
  var put = safe(function () { return putSendTextInPage(text); });
  if (!put || !put.ok) return { ok: false, error: '숨고 입력칸을 찾지 못했어요.' };
  for (var i = 0; i < 6; i++) {
    await sleep(i === 0 ? 200 : 400);
    var r2 = safe(function () { return finishSendInPage(text, 'cb-app-none'); });
    if (!r2 || r2.state === 'sent') return chatIdNow() === cur ? { ok: true } : { ok: false, error: '보내는 중에 채팅방을 벗어났어요.' };
  }
  return { ok: false, error: '글을 넣었지만 보내졌는지 확인하지 못했어요. 입력칸을 확인해 주세요.' };
}

/** 사진 보내기 — 앱이 받아 둔 사진(base64) */
async function sendImages(files, wantChatId) {
  var cur = chatIdNow();
  if (!cur || (wantChatId && cur !== String(wantChatId))) return { ok: false, error: '채팅방이 바뀌어 사진을 보내지 않았어요.' };
  await dismissOverlays(1);
  var r = await asafe(function () { return uploadImagesInPage(files); });
  if (!r || !r.ok) return { ok: false, error: r && r.attached ? '사진은 넣었는데 보내기 단추를 못 찾았어요. 숨고 화면에서 확인해 주세요.' : '사진 첨부 칸을 찾지 못했어요.' };
  await sleep(1500);
  return { ok: true };
}

// 앱 ↔ 화면: 일을 시키고 결과는 window.__cbSgJobs[id] 에 남긴다(앱이 읽어 감)
window.__cbSgJobs = window.__cbSgJobs || {};
window.__cbSgRun = function (id, cmd, args) {
  window.__cbSgJobs[id] = null;
  var p = cmd === 'extract' ? extractRoom()
    : cmd === 'sendText' ? sendText(args.text, args.chatId)
    : cmd === 'sendImages' ? sendImages(args.files, args.chatId)
    : cmd === 'header' ? Promise.resolve({ ok: true, chatId: chatIdNow(), name: (function () { try { var h = SG.getHeaderName(); return typeof h === 'string' ? h.trim() : ''; } catch (e) { return ''; } })() })
    : Promise.resolve({ ok: false, error: '모르는 요청' });
  p.then(function (r) { window.__cbSgJobs[id] = r || { ok: false }; },
    function (e) { window.__cbSgJobs[id] = { ok: false, error: String((e && e.message) || e) }; });
  return true;
};
window.__cbSgTake = function (id) {
  var r = window.__cbSgJobs[id];
  if (r == null) return '';
  delete window.__cbSgJobs[id];
  return JSON.stringify(r);
};
""".replace("__REQ_ITEMS__", req_items)

body = (
    "/* 자동 생성 — tools/soomgo-extension/scripts/build_app_quote.py. 직접 고치지 말 것 */\n"
    "(function(){\n"
    "if (window.__cbSgQuoteReady) return;\n"
    "window.__cbSgQuoteReady = true;\n"
    + parse
    + "\n"
    + gen.replace('var SG = (typeof SG !== "undefined" && SG) || {};', "var SG = {};")
    + "\n"
    + page_funcs
    + "\n"
    + driver
    + "\n})();\n"
)
out.parent.mkdir(parents=True, exist_ok=True)
out.write_text(body, encoding="utf-8")
print(out, len(body))
