/* 자동 생성 — 손으로 고치지 말 것. tools/soomgo-extension/scripts/gen_scripts.py 를 다시 돌린다. */
/* 원본: tools/soomgo-bridge/automation (숨고 연동 프로그램과 같은 화면 읽기) */
var SG = (typeof SG !== "undefined" && SG) || {};
SG["getHeaderName"] = function () {

function normalizeSoomgoDisplayNameLine(t) {
  if (!t) return '';
  return t.split('\n')[0].replace(/\s+/g, ' ').trim();
}
function isRejectedSoomgoDisplayNameLine(t) {
  if (!t) return true;
  if (/^(고객|익명|상대방)$/.test(t)) return true;
  if (t === '접속 중' || t.indexOf('채팅') >= 0 || t === '고객 요청' || t === '요청 상세') return true;
  if (t.indexOf('시간') >= 0 && t.indexOf('전') >= 0) return true;
  if (/청소업체/.test(t) && (/[•·]/.test(t) || /[시군구읍면]/.test(t))) return true;
  if (/^(이사\/입주|입주\/이사)/.test(t) && (/[•·]/.test(t) || /[시군구읍면]/.test(t))) return true;
  return false;
}
function isPlausibleRegion(line) {
  if (!line || line.length < 4 || line.length > 40) return false;
  return /[가-힣]+(?:시|군|구)/.test(line);
}
function isServiceOrMoveLine(line) {
  if (!line) return false;
  if (line.indexOf('청소업체') >= 0) return true;
  if (line.indexOf('이사') >= 0 && line.indexOf('입주') >= 0) return true;
  return false;
}
function isQuestionOrAnswerLine(line) {
  if (!line) return false;
  if (/[?？]/.test(line)) return true;
  if (/알려|선택해|입력해|원하시/.test(line)) return true;
  return false;
}
function trustSoomgoNameSlot(raw) {
  var t = normalizeSoomgoDisplayNameLine(raw);
  if (!t || t.length < 1 || t.length > 20) return '';
  if (isRejectedSoomgoDisplayNameLine(t)) return '';
  return t;
}
function isSoomgoNameFallbackLine(t) {
  t = normalizeSoomgoDisplayNameLine(t);
  var trusted = trustSoomgoNameSlot(t);
  if (!trusted) return false;
  if (isPlausibleRegion(trusted)) return false;
  if (isServiceOrMoveLine(trusted)) return false;
  if (isQuestionOrAnswerLine(trusted)) return false;
  return true;
}
function isSoomgoDisplayName(t) {
  return isSoomgoNameFallbackLine(t);
}
function pickSoomgoCustomerName(slotRaw, lines) {
  if (slotRaw != null && String(slotRaw).replace(/\s+/g, '').length > 0) {
    return trustSoomgoNameSlot(slotRaw) || null;
  }
  var arr = lines || [];
  for (var i = 0; i < arr.length; i++) {
    if (isSoomgoNameFallbackLine(arr[i])) return normalizeSoomgoDisplayNameLine(arr[i]);
  }
  return null;
}
function isName(t) {
  return isSoomgoDisplayName(t);
}
var SOOMGO_NAME_CAPTURE = "([\uAC00-\uD7A3A-Za-z\u4E00-\u9FFF][\uAC00-\uD7A3A-Za-z0-9\u4E00-\u9FFF\s\-'.·]{1,11})";

function visible(el) {
  if (!el || !el.getBoundingClientRect) return false;
  var r = el.getBoundingClientRect();
  if (r.width < 2 || r.height < 2) return false;
  var st = window.getComputedStyle(el);
  return st.display !== 'none' && st.visibility !== 'hidden';
}
var profileButtons = document.querySelectorAll('button[aria-label*="프로필 보기"], button[aria-label*="프로필"]');
for (var pb = 0; pb < profileButtons.length; pb++) {
  var pbtn = profileButtons[pb];
  if (!visible(pbtn)) continue;
  var aria = (pbtn.getAttribute('aria-label') || '').trim();
  var ariaName = aria.replace(/\s*프로필.*$/, '').trim();
  var trustedAria = trustSoomgoNameSlot(ariaName);
  if (trustedAria) return trustedAria;
  var trustedBtn = trustSoomgoNameSlot(pbtn.textContent || '');
  if (trustedBtn) return trustedBtn;
}
var header = document.querySelector('header, [class*="chat-header"], [class*="ChatHeader"], [class*="room-header"]');
if (!header) {
  var leftPane = document.querySelector('[class*="chat-room"], main');
  header = leftPane || document.body;
}
var headings = header.querySelectorAll('h1, h2, h3, h4');
for (var hi = 0; hi < headings.length; hi++) {
  var heading = headings[hi];
  if (!visible(heading)) continue;
  var trustedHeading = trustSoomgoNameSlot(heading.textContent || '');
  if (trustedHeading) return trustedHeading;
}
var nodes = header.querySelectorAll('button, a, [role="button"], span, div, p');
for (var i = 0; i < nodes.length; i++) {
  var el = nodes[i];
  if (!visible(el)) continue;
  var t = (el.textContent || '').trim();
  if (!isSoomgoNameFallbackLine(t)) continue;
  var r = el.getBoundingClientRect();
  if (r.top > 220) continue;
  return normalizeSoomgoDisplayNameLine(t);
}
return null;

};
SG["openProfileRequest"] = function () {

function normalizeSoomgoDisplayNameLine(t) {
  if (!t) return '';
  return t.split('\n')[0].replace(/\s+/g, ' ').trim();
}
function isRejectedSoomgoDisplayNameLine(t) {
  if (!t) return true;
  if (/^(고객|익명|상대방)$/.test(t)) return true;
  if (t === '접속 중' || t.indexOf('채팅') >= 0 || t === '고객 요청' || t === '요청 상세') return true;
  if (t.indexOf('시간') >= 0 && t.indexOf('전') >= 0) return true;
  if (/청소업체/.test(t) && (/[•·]/.test(t) || /[시군구읍면]/.test(t))) return true;
  if (/^(이사\/입주|입주\/이사)/.test(t) && (/[•·]/.test(t) || /[시군구읍면]/.test(t))) return true;
  return false;
}
function isPlausibleRegion(line) {
  if (!line || line.length < 4 || line.length > 40) return false;
  return /[가-힣]+(?:시|군|구)/.test(line);
}
function isServiceOrMoveLine(line) {
  if (!line) return false;
  if (line.indexOf('청소업체') >= 0) return true;
  if (line.indexOf('이사') >= 0 && line.indexOf('입주') >= 0) return true;
  return false;
}
function isQuestionOrAnswerLine(line) {
  if (!line) return false;
  if (/[?？]/.test(line)) return true;
  if (/알려|선택해|입력해|원하시/.test(line)) return true;
  return false;
}
function trustSoomgoNameSlot(raw) {
  var t = normalizeSoomgoDisplayNameLine(raw);
  if (!t || t.length < 1 || t.length > 20) return '';
  if (isRejectedSoomgoDisplayNameLine(t)) return '';
  return t;
}
function isSoomgoNameFallbackLine(t) {
  t = normalizeSoomgoDisplayNameLine(t);
  var trusted = trustSoomgoNameSlot(t);
  if (!trusted) return false;
  if (isPlausibleRegion(trusted)) return false;
  if (isServiceOrMoveLine(trusted)) return false;
  if (isQuestionOrAnswerLine(trusted)) return false;
  return true;
}
function isSoomgoDisplayName(t) {
  return isSoomgoNameFallbackLine(t);
}
function pickSoomgoCustomerName(slotRaw, lines) {
  if (slotRaw != null && String(slotRaw).replace(/\s+/g, '').length > 0) {
    return trustSoomgoNameSlot(slotRaw) || null;
  }
  var arr = lines || [];
  for (var i = 0; i < arr.length; i++) {
    if (isSoomgoNameFallbackLine(arr[i])) return normalizeSoomgoDisplayNameLine(arr[i]);
  }
  return null;
}
function isName(t) {
  return isSoomgoDisplayName(t);
}
var SOOMGO_NAME_CAPTURE = "([\uAC00-\uD7A3A-Za-z\u4E00-\u9FFF][\uAC00-\uD7A3A-Za-z0-9\u4E00-\u9FFF\s\-'.·]{1,11})";

function visible(el) {
  if (!el || !el.getBoundingClientRect) return false;
  var r = el.getBoundingClientRect();
  if (r.width < 2 || r.height < 2) return false;
  var st = window.getComputedStyle(el);
  return st.display !== 'none' && st.visibility !== 'hidden' && parseFloat(st.opacity || '1') > 0.05;
}
var best = null;
var bestScore = -1;
var buttons = document.querySelectorAll('button[aria-label*="프로필 보기"], button[aria-label*="프로필"]');
for (var i = 0; i < buttons.length; i++) {
  var btn = buttons[i];
  if (!visible(btn)) continue;
  var aria = ((btn.getAttribute('aria-label') || '') + ' ' + (btn.textContent || '')).replace(/\s+/g, ' ').trim();
  if (aria.indexOf('프로필') < 0) continue;
  var r = btn.getBoundingClientRect();
  var score = 100;
  if (r.top < 180) score += 40;
  if (r.left < 420) score += 30;
  if (score > bestScore) { bestScore = score; best = btn; }
}
if (best && bestScore >= 100) {
  best.click();
  return true;
}
return false;

};
SG["openCustomerRequestView"] = function () {

function visible(el) {
  if (!el || !el.getBoundingClientRect) return false;
  var r = el.getBoundingClientRect();
  if (r.width < 2 || r.height < 2) return false;
  var st = window.getComputedStyle(el);
  return st.display !== 'none' && st.visibility !== 'hidden' && parseFloat(st.opacity || '1') > 0.05;
}
var nodes = document.querySelectorAll('button, a, [role="button"], span, div');
for (var i = 0; i < nodes.length; i++) {
  var el = nodes[i];
  if (!visible(el)) continue;
  var label = ((el.textContent || '') + ' ' + (el.getAttribute('aria-label') || '')).replace(/\s+/g, ' ').trim();
  if (label === '고객 요청 보기') {
    (el.closest('button, a, [role="button"]') || el).click();
    return true;
  }
  if (label.indexOf('고객 요청') >= 0 && label.indexOf('보기') >= 0 && label.length < 24) {
    (el.closest('button, a, [role="button"]') || el).click();
    return true;
  }
}
return false;

};
SG["openInlineRequestView"] = function () {

function visible(el) {
  if (!el || !el.getBoundingClientRect) return false;
  var r = el.getBoundingClientRect();
  if (r.width < 2 || r.height < 2) return false;
  var st = window.getComputedStyle(el);
  return st.display !== 'none' && st.visibility !== 'hidden' && parseFloat(st.opacity || '1') > 0.05;
}
var best = null;
var bestScore = -1;
var nodes = document.querySelectorAll('button, a, [role="button"], span, div');
for (var i = 0; i < nodes.length; i++) {
  var el = nodes[i];
  if (!visible(el)) continue;
  var label = ((el.textContent || '') + ' ' + (el.getAttribute('aria-label') || '') + ' ' + (el.getAttribute('title') || '')).replace(/\s+/g, ' ').trim();
  if (label.indexOf('전체보기') < 0) continue;
  var host = el.closest('div, section, article, li, main') || el;
  var hostText = (host.innerText || host.textContent || '').replace(/\s+/g, ' ').trim();
  var score = 0;
  if (/요청서|고객\s*요청|요청\s*상세/.test(hostText)) score += 90;
  if (hostText.indexOf('평') >= 0 || hostText.indexOf('방') >= 0) score += 40;
  var r = el.getBoundingClientRect();
  if (r.top > 120 && r.top < 720) score += 25;
  if (el.tagName === 'BUTTON' || el.getAttribute('role') === 'button') score += 20;
  if (score > bestScore) { bestScore = score; best = el; }
}
if (best && bestScore >= 70) {
  var target = best.closest('button, a, [role="button"]') || best;
  target.click();
  return true;
}
return false;

};
SG["clickRequestDetailTab"] = function () {

function visible(el) {
  if (!el || !el.getBoundingClientRect) return false;
  var r = el.getBoundingClientRect();
  if (r.width < 2 || r.height < 2) return false;
  var st = window.getComputedStyle(el);
  return st.display !== 'none' && st.visibility !== 'hidden';
}
var tabs = document.querySelectorAll('button, a, [role="tab"], [role="button"], span, div');
for (var i = 0; i < tabs.length; i++) {
  var el = tabs[i];
  if (!visible(el)) continue;
  var t = (el.textContent || '').replace(/\s+/g, ' ').trim();
  if (t !== '요청 상세' && t !== '고객 요청') continue;
  var r = el.getBoundingClientRect();
  if (r.top > 260) continue;
  var target = el.closest('button, a, [role="tab"], [role="button"]') || el;
  target.click();
  return true;
}
return false;

};
SG["openRequestByHeader"] = function () {

function normalizeSoomgoDisplayNameLine(t) {
  if (!t) return '';
  return t.split('\n')[0].replace(/\s+/g, ' ').trim();
}
function isRejectedSoomgoDisplayNameLine(t) {
  if (!t) return true;
  if (/^(고객|익명|상대방)$/.test(t)) return true;
  if (t === '접속 중' || t.indexOf('채팅') >= 0 || t === '고객 요청' || t === '요청 상세') return true;
  if (t.indexOf('시간') >= 0 && t.indexOf('전') >= 0) return true;
  if (/청소업체/.test(t) && (/[•·]/.test(t) || /[시군구읍면]/.test(t))) return true;
  if (/^(이사\/입주|입주\/이사)/.test(t) && (/[•·]/.test(t) || /[시군구읍면]/.test(t))) return true;
  return false;
}
function isPlausibleRegion(line) {
  if (!line || line.length < 4 || line.length > 40) return false;
  return /[가-힣]+(?:시|군|구)/.test(line);
}
function isServiceOrMoveLine(line) {
  if (!line) return false;
  if (line.indexOf('청소업체') >= 0) return true;
  if (line.indexOf('이사') >= 0 && line.indexOf('입주') >= 0) return true;
  return false;
}
function isQuestionOrAnswerLine(line) {
  if (!line) return false;
  if (/[?？]/.test(line)) return true;
  if (/알려|선택해|입력해|원하시/.test(line)) return true;
  return false;
}
function trustSoomgoNameSlot(raw) {
  var t = normalizeSoomgoDisplayNameLine(raw);
  if (!t || t.length < 1 || t.length > 20) return '';
  if (isRejectedSoomgoDisplayNameLine(t)) return '';
  return t;
}
function isSoomgoNameFallbackLine(t) {
  t = normalizeSoomgoDisplayNameLine(t);
  var trusted = trustSoomgoNameSlot(t);
  if (!trusted) return false;
  if (isPlausibleRegion(trusted)) return false;
  if (isServiceOrMoveLine(trusted)) return false;
  if (isQuestionOrAnswerLine(trusted)) return false;
  return true;
}
function isSoomgoDisplayName(t) {
  return isSoomgoNameFallbackLine(t);
}
function pickSoomgoCustomerName(slotRaw, lines) {
  if (slotRaw != null && String(slotRaw).replace(/\s+/g, '').length > 0) {
    return trustSoomgoNameSlot(slotRaw) || null;
  }
  var arr = lines || [];
  for (var i = 0; i < arr.length; i++) {
    if (isSoomgoNameFallbackLine(arr[i])) return normalizeSoomgoDisplayNameLine(arr[i]);
  }
  return null;
}
function isName(t) {
  return isSoomgoDisplayName(t);
}
var SOOMGO_NAME_CAPTURE = "([\uAC00-\uD7A3A-Za-z\u4E00-\u9FFF][\uAC00-\uD7A3A-Za-z0-9\u4E00-\u9FFF\s\-'.·]{1,11})";

function isFavoriteButton(el) {
  if (!el) return false;
  var label = ((el.getAttribute('aria-label') || '') + ' ' + (el.textContent || '') + ' ' + (el.getAttribute('title') || '')).trim();
  if (/찜|즐겨|관심|하트|favorite|like|bookmark|scrap|heart/i.test(label)) return true;
  if (el.querySelector('[class*="heart"], [class*="Heart"], [class*="favorite"], [class*="Favorite"], [class*="like"], [class*="Like"], [class*="scrap"], [class*="Scrap"], [class*="bookmark"], [class*="Bookmark"]')) return true;
  var quick = el.closest('.quick-btn-container, [class*="quick-btn"]');
  if (quick) {
    var qlist = quick.querySelectorAll('button, a[role="button"], [role="button"]');
    if (qlist.length >= 2 && qlist[qlist.length - 1] === el && !/전화|통화|call/i.test(label)) return true;
  }
  try {
    var header = el.closest('[class*="chat-header"], [class*="ChatHeader"], header, [class*="info-area"]');
    if (header && (el.querySelector('svg') || el.querySelector('img'))) {
      var er = el.getBoundingClientRect();
      if (er.width >= 8 && er.height >= 8 && er.top < 160) {
        var iconBtns = [];
        var nodes = header.querySelectorAll('button, [role="button"]');
        for (var hi = 0; hi < nodes.length; hi++) {
          var b = nodes[hi];
          var br = b.getBoundingClientRect();
          if (br.width < 8 || br.height < 8 || br.top > 160) continue;
          if (b.querySelector('svg, img')) iconBtns.push(b);
        }
        if (iconBtns.length >= 2) {
          iconBtns.sort(function(a, b) { return a.getBoundingClientRect().right - b.getBoundingClientRect().right; });
          if (iconBtns[iconBtns.length - 1] === el && !/전화|통화|call/i.test(label)) return true;
        }
      }
    }
  } catch (e) {}
  return false;
}

function visible(el) {
  if (!el || !el.getBoundingClientRect) return false;
  var r = el.getBoundingClientRect();
  if (r.width < 2 || r.height < 2) return false;
  var st = window.getComputedStyle(el);
  return st.display !== 'none' && st.visibility !== 'hidden' && parseFloat(st.opacity || '1') > 0.05;
}
function scoreNameClick(el) {
  if (!visible(el) || isFavoriteButton(el)) return -1;
  var t = (el.textContent || '').trim();
  var first = t.split('\n')[0].trim();
  if (!isSoomgoDisplayName(first)) return -1;
  var r = el.getBoundingClientRect();
  var score = 0;
  if (r.top < 130) score += 60;
  if (r.left < 420) score += 50;
  if (r.width < 280 && r.height < 80) score += 20;
  if (el.tagName === 'BUTTON' || el.tagName === 'A' || el.getAttribute('role') === 'button') score += 35;
  if (t.indexOf('접속') >= 0 || t.indexOf('전') >= 0) score += 15;
  if (el.closest('header, [class*="header"], [class*="Header"], [class*="chat-header"], [class*="ChatHeader"]')) score += 25;
  return score;
}
var scopes = document.querySelectorAll('header, [class*="chat-header"], [class*="ChatHeader"], [class*="room-header"], main');
var best = null;
var bestScore = -1;
for (var s = 0; s < scopes.length; s++) {
  var scope = scopes[s];
  var nodes = scope.querySelectorAll('button, a, [role="button"], h1, h2, h3, h4, span, div, p');
  for (var i = 0; i < nodes.length; i++) {
    var sc = scoreNameClick(nodes[i]);
    if (sc > bestScore) { bestScore = sc; best = nodes[i]; }
  }
}
if (best && bestScore >= 50) {
  var target = best.closest('button, a, [role="button"]') || best;
  target.click();
  return true;
}
var viewNodes = document.querySelectorAll('button, a, [role="button"]');
for (var v = 0; v < viewNodes.length; v++) {
  var btn = viewNodes[v];
  if (!visible(btn)) continue;
  var label = (btn.textContent || '').trim();
  if (label.indexOf('고객 요청') >= 0 && (label.indexOf('보기') >= 0 || label === '고객 요청')) {
    btn.click();
    return true;
  }
}
return false;

};
SG["extractBvRequest"] = function () {

function normalizeSoomgoDisplayNameLine(t) {
  if (!t) return '';
  return t.split('\n')[0].replace(/\s+/g, ' ').trim();
}
function isRejectedSoomgoDisplayNameLine(t) {
  if (!t) return true;
  if (/^(고객|익명|상대방)$/.test(t)) return true;
  if (t === '접속 중' || t.indexOf('채팅') >= 0 || t === '고객 요청' || t === '요청 상세') return true;
  if (t.indexOf('시간') >= 0 && t.indexOf('전') >= 0) return true;
  if (/청소업체/.test(t) && (/[•·]/.test(t) || /[시군구읍면]/.test(t))) return true;
  if (/^(이사\/입주|입주\/이사)/.test(t) && (/[•·]/.test(t) || /[시군구읍면]/.test(t))) return true;
  return false;
}
function isPlausibleRegion(line) {
  if (!line || line.length < 4 || line.length > 40) return false;
  return /[가-힣]+(?:시|군|구)/.test(line);
}
function isServiceOrMoveLine(line) {
  if (!line) return false;
  if (line.indexOf('청소업체') >= 0) return true;
  if (line.indexOf('이사') >= 0 && line.indexOf('입주') >= 0) return true;
  return false;
}
function isQuestionOrAnswerLine(line) {
  if (!line) return false;
  if (/[?？]/.test(line)) return true;
  if (/알려|선택해|입력해|원하시/.test(line)) return true;
  return false;
}
function trustSoomgoNameSlot(raw) {
  var t = normalizeSoomgoDisplayNameLine(raw);
  if (!t || t.length < 1 || t.length > 20) return '';
  if (isRejectedSoomgoDisplayNameLine(t)) return '';
  return t;
}
function isSoomgoNameFallbackLine(t) {
  t = normalizeSoomgoDisplayNameLine(t);
  var trusted = trustSoomgoNameSlot(t);
  if (!trusted) return false;
  if (isPlausibleRegion(trusted)) return false;
  if (isServiceOrMoveLine(trusted)) return false;
  if (isQuestionOrAnswerLine(trusted)) return false;
  return true;
}
function isSoomgoDisplayName(t) {
  return isSoomgoNameFallbackLine(t);
}
function pickSoomgoCustomerName(slotRaw, lines) {
  if (slotRaw != null && String(slotRaw).replace(/\s+/g, '').length > 0) {
    return trustSoomgoNameSlot(slotRaw) || null;
  }
  var arr = lines || [];
  for (var i = 0; i < arr.length; i++) {
    if (isSoomgoNameFallbackLine(arr[i])) return normalizeSoomgoDisplayNameLine(arr[i]);
  }
  return null;
}
function isName(t) {
  return isSoomgoDisplayName(t);
}
var SOOMGO_NAME_CAPTURE = "([\uAC00-\uD7A3A-Za-z\u4E00-\u9FFF][\uAC00-\uD7A3A-Za-z0-9\u4E00-\u9FFF\s\-'.·]{1,11})";

function visible(el) {
  if (!el || !el.getBoundingClientRect) return false;
  var r = el.getBoundingClientRect();
  if (r.width < 2 || r.height < 2) return false;
  var st = window.getComputedStyle(el);
  return st.display !== 'none' && st.visibility !== 'hidden' && parseFloat(st.opacity || '1') > 0.01;
}
function isPlausibleRegion(line) {
  if (!line || line.length < 4 || line.length > 40) return false;
  return /[가-힣]+(?:시|군|구)/.test(line);
}
function findRequestItems() {
  var selectors = [
    '.modal.show li[data-name="request-item"]',
    '[id*="BV_modal_body"] li[data-name="request-item"]',
    '[id*="BV_modal_outer"] li[data-name="request-item"]',
    '.mobile-full-modal li[data-name="request-item"]',
    '.request-view li[data-name="request-item"]'
  ];
  for (var si = 0; si < selectors.length; si++) {
    var nodes = document.querySelectorAll(selectors[si]);
    if (nodes.length > 0) return nodes;
  }
  return document.querySelectorAll('li[data-name="request-item"]');
}
function findModalBody() {
  var items = findRequestItems();
  if (items.length > 0) {
    var host = items[0].closest('.modal-body, [id*="BV_modal_body"], .modal-content, .request-view, .content-modal-body');
    if (host) return host;
  }
  var candidates = document.querySelectorAll(
    '.modal.show .modal-body, [id*="BV_modal_body"], .modal-body'
  );
  for (var i = 0; i < candidates.length; i++) {
    var body = candidates[i];
    if (!visible(body)) continue;
    if (body.querySelector('li[data-name="request-item"], [data-type="request"]')) return body;
  }
  return null;
}
var requestItems = findRequestItems();
var body = findModalBody();
if (!body && requestItems.length > 0) {
  body = requestItems[0].closest('.modal-body, [id*="BV_modal_body"], .modal-content, .request-view, .content-modal-body')
    || requestItems[0].parentElement;
}
if (!body && requestItems.length === 0) return null;
var requestRoot = body ? body.querySelector('[data-type="request"]') : null;
if (!requestRoot && requestItems.length > 0) {
  requestRoot = requestItems[0].closest('[data-type="request"]') || requestItems[0].parentElement;
}
var requestSection = requestRoot || body;
function isDateQuestion(text) {
  if (!text) return false;
  return /날짜|희망|원하는|언제|일정|청소.*날|입주.*날|이사.*날/.test(text);
}
function pickIsoFromDateContext(text) {
  if (!text || !isDateQuestion(text)) return null;
  var iso = text.match(/(\d{4}-\d{2}-\d{2})/);
  return iso ? iso[1] : null;
}
function pushPair(q, a) {
  q = (q || '').replace(/\s+/g, ' ').trim();
  a = (a || '').replace(/\s+/g, ' ').trim();
  if (!a || (q && q === a)) return;
  pairs.push({ question: q, answer: a });
}
function readRowPair(row) {
  if (!row || !visible(row)) return null;
  var labelEl = row.querySelector('dt, th, [class*="label"], [class*="question"], .col:first-child, :scope > div:first-child');
  var valueEl = row.querySelector('dd, td, [class*="value"], [class*="answer"], .col:last-child, :scope > div:last-child');
  if (labelEl && valueEl && labelEl !== valueEl) {
    return { q: (labelEl.textContent || '').replace(/\s+/g, ' ').trim(), a: (valueEl.textContent || '').replace(/\s+/g, ' ').trim() };
  }
  var kids = [];
  for (var c = 0; c < row.children.length; c++) {
    if (visible(row.children[c])) kids.push(row.children[c]);
  }
  if (kids.length >= 2) {
    return {
      q: (kids[0].textContent || '').replace(/\s+/g, ' ').trim(),
      a: (kids[kids.length - 1].textContent || '').replace(/\s+/g, ' ').trim()
    };
  }
  return null;
}

var userBlock = body.querySelector('[data-type="user"]');
var customerName = null;
var region = null;
if (userBlock) {
  var nameEl = userBlock.querySelector('[data-type="user-info"] h4, h4.headline2, h4');
  var nameSlotFound = false;
  if (nameEl) {
    nameSlotFound = true;
    var trustedNm = trustSoomgoNameSlot(nameEl.textContent || '');
    if (trustedNm) customerName = trustedNm;
  }
  var regionEls = userBlock.querySelectorAll('h6, [data-type="user-info"] h6');
  for (var re = 0; re < regionEls.length; re++) {
    var rl = (regionEls[re].textContent || '').replace(/\s+/g, ' ').trim();
    if (!rl || rl.indexOf('청소업체') >= 0 || rl.indexOf('이사') >= 0 && rl.indexOf('입주') >= 0) continue;
    if (!region && isPlausibleRegion(rl)) region = rl;
  }
  if (!nameSlotFound || !region) {
    var userLines = (userBlock.innerText || '').split('\n').map(function(l){ return l.trim(); }).filter(function(l){ return l.length > 0; });
    for (var u = 0; u < userLines.length; u++) {
      var ul = userLines[u];
      if (!nameSlotFound && !customerName && isSoomgoNameFallbackLine(ul)) customerName = normalizeSoomgoDisplayNameLine(ul);
      if (!region && isPlausibleRegion(ul) && !isServiceOrMoveLine(ul)) region = ul;
    }
  }
}

var pairs = [];
for (var ri = 0; ri < requestItems.length; ri++) {
  var item = requestItems[ri];
  var qEl = item.querySelector('[data-name="question"], p[data-name="question"]');
  var aEl = item.querySelector('[data-name="answer"], p[data-name="answer"]');
  if (qEl && aEl) {
    pushPair(qEl.textContent, aEl.textContent);
  }
}
if (pairs.length === 0) {
  var lines = (requestSection.innerText || '').split('\n').map(function(l){ return l.trim(); }).filter(function(l){ return l.length > 0; });
  var pendingQ = null;
  for (var j = 0; j < lines.length; j++) {
    var line = lines[j];
    if (line === '요청 상세' || line === '고객 요청') continue;
    if (/[?？]$/.test(line) || line.indexOf('몇') >= 0 || line.indexOf('원하') >= 0 || line.indexOf('어떤') >= 0) {
      pendingQ = line;
    } else if (pendingQ) {
      pairs.push({ question: pendingQ, answer: line });
      pendingQ = null;
    } else if (/입주|이사|아파트|빌라|\d+\s*평|\d+개/.test(line)) {
      pairs.push({ question: '', answer: line });
    }
  }
}

var requestText = requestRoot
  ? (requestRoot.innerText || requestRoot.textContent || '').trim()
  : '';
if (!requestText && requestItems.length > 0) {
  var chunks = [];
  for (var rt = 0; rt < requestItems.length; rt++) {
    chunks.push((requestItems[rt].innerText || requestItems[rt].textContent || '').trim());
  }
  requestText = chunks.join('\n').trim();
}
var text = body ? (body.innerText || body.textContent || '').trim() : requestText;
var preferredDate = null;
for (var pi = 0; pi < pairs.length; pi++) {
  var pd = pickIsoFromDateContext((pairs[pi].question || '') + ' ' + (pairs[pi].answer || ''));
  if (pd) { preferredDate = pd; break; }
}
if (!preferredDate) {
  var reqLines = requestText.split('\n');
  for (var rl = 0; rl < reqLines.length; rl++) {
    var pd2 = pickIsoFromDateContext(reqLines[rl]);
    if (pd2) { preferredDate = pd2; break; }
  }
}
var pyeong = null;
var pyeongM = requestText.match(/(\d{1,4})\s*평(?:형|수)?/);
if (pyeongM) pyeong = pyeongM[1];

if (pairs.length === 0 && !pyeong && !region && !customerName && !preferredDate) return null;
return {
  customerName: customerName,
  region: region,
  preferredDate: preferredDate,
  pyeong: pyeong,
  pairs: pairs,
  rawText: text,
  source: 'bv-modal'
};

};
SG["extractRequest"] = function () {

function normalizeSoomgoDisplayNameLine(t) {
  if (!t) return '';
  return t.split('\n')[0].replace(/\s+/g, ' ').trim();
}
function isRejectedSoomgoDisplayNameLine(t) {
  if (!t) return true;
  if (/^(고객|익명|상대방)$/.test(t)) return true;
  if (t === '접속 중' || t.indexOf('채팅') >= 0 || t === '고객 요청' || t === '요청 상세') return true;
  if (t.indexOf('시간') >= 0 && t.indexOf('전') >= 0) return true;
  if (/청소업체/.test(t) && (/[•·]/.test(t) || /[시군구읍면]/.test(t))) return true;
  if (/^(이사\/입주|입주\/이사)/.test(t) && (/[•·]/.test(t) || /[시군구읍면]/.test(t))) return true;
  return false;
}
function isPlausibleRegion(line) {
  if (!line || line.length < 4 || line.length > 40) return false;
  return /[가-힣]+(?:시|군|구)/.test(line);
}
function isServiceOrMoveLine(line) {
  if (!line) return false;
  if (line.indexOf('청소업체') >= 0) return true;
  if (line.indexOf('이사') >= 0 && line.indexOf('입주') >= 0) return true;
  return false;
}
function isQuestionOrAnswerLine(line) {
  if (!line) return false;
  if (/[?？]/.test(line)) return true;
  if (/알려|선택해|입력해|원하시/.test(line)) return true;
  return false;
}
function trustSoomgoNameSlot(raw) {
  var t = normalizeSoomgoDisplayNameLine(raw);
  if (!t || t.length < 1 || t.length > 20) return '';
  if (isRejectedSoomgoDisplayNameLine(t)) return '';
  return t;
}
function isSoomgoNameFallbackLine(t) {
  t = normalizeSoomgoDisplayNameLine(t);
  var trusted = trustSoomgoNameSlot(t);
  if (!trusted) return false;
  if (isPlausibleRegion(trusted)) return false;
  if (isServiceOrMoveLine(trusted)) return false;
  if (isQuestionOrAnswerLine(trusted)) return false;
  return true;
}
function isSoomgoDisplayName(t) {
  return isSoomgoNameFallbackLine(t);
}
function pickSoomgoCustomerName(slotRaw, lines) {
  if (slotRaw != null && String(slotRaw).replace(/\s+/g, '').length > 0) {
    return trustSoomgoNameSlot(slotRaw) || null;
  }
  var arr = lines || [];
  for (var i = 0; i < arr.length; i++) {
    if (isSoomgoNameFallbackLine(arr[i])) return normalizeSoomgoDisplayNameLine(arr[i]);
  }
  return null;
}
function isName(t) {
  return isSoomgoDisplayName(t);
}
var SOOMGO_NAME_CAPTURE = "([\uAC00-\uD7A3A-Za-z\u4E00-\u9FFF][\uAC00-\uD7A3A-Za-z0-9\u4E00-\u9FFF\s\-'.·]{1,11})";

function visible(el) {
  if (!el || !el.getBoundingClientRect) return false;
  var r = el.getBoundingClientRect();
  if (r.width < 40 || r.height < 40) return false;
  var st = window.getComputedStyle(el);
  return st.display !== 'none' && st.visibility !== 'hidden' && parseFloat(st.opacity || '1') > 0.05;
}
function isBoilerplateLine(line) {
  if (!line) return true;
  if (line === '고객 요청' || line === '고객 요청 보기' || line === '요청 상세') return true;
  if (line === '알림 끄기' || line === '신고하기' || line.indexOf('채팅방 나가기') >= 0) return true;
  if (line === '프로필 관리' || line === '받은 견적' || line === '마이페이지') return true;
  if (line === '전체보기' || line === '고용 요청' || line === '숨고페이 요청' || line === '일정 등록') return true;
  if (line.indexOf('고객님이 견적') >= 0) return true;
  if (/^\d{4}년\s*\d{1,2}월\s*\d{1,2}일/.test(line)) return true;
  if (line.indexOf('브레이브모바일') >= 0 || line.indexOf('통신판매중개자') >= 0) return true;
  if (line.indexOf('100% 사기') >= 0 || line.indexOf('전자세금계산서') >= 0) return true;
  if (line.indexOf('거래당사자') >= 0 && line.length > 40) return true;
  return false;
}
function hasRequestContentSignals(text) {
  if (!text) return false;
  if (text.indexOf('?') >= 0 || text.indexOf('？') >= 0) return true;
  if (/\d{1,4}\s*평/.test(text)) return true;
  if (/방\s*개수|화장실|베란다/.test(text)) return true;
  if (/[가-힣]+(?:시|군|구)/.test(text) && text.indexOf('마이페이지') < 0) return true;
  return false;
}
function isSidebarDrawer(text) {
  if (!text) return false;
  return text.indexOf('프로필 관리') >= 0 && text.indexOf('마이페이지') >= 0 && !hasRequestContentSignals(text);
}
function isPlausibleRegion(line) {
  if (!line || line.length < 4 || line.length > 40) return false;
  if (isBoilerplateLine(line)) return false;
  if (/브레이브|통신판매|사기|기관|주식|거래당|세금계산서/.test(line)) return false;
  return /[가-힣]+(?:시|군|구)/.test(line);
}
function isQuestion(line) {
  if (!line || isBoilerplateLine(line)) return false;
  return /[?？]$/.test(line)
    || line.indexOf('선택해') >= 0
    || line.indexOf('입력해') >= 0
    || line.indexOf('알려주세요') >= 0
    || line.indexOf('원하시나요') >= 0
    || line.indexOf('원하세요') >= 0
    || line.indexOf('어떤') >= 0
    || line.indexOf('몇') >= 0
    || line.indexOf('있나요') >= 0
    || line.indexOf('있어요') >= 0 && line.indexOf('날짜') >= 0;
}
function findRequestModal() {
  var bvBody = document.querySelector('.modal.show .modal-body [data-type="request"], .modal-body.content-modal-body [data-type="request"]');
  if (bvBody && visible(bvBody.closest('.modal-body') || bvBody)) {
    return bvBody.closest('.modal-body, .content-modal-body, .request-view, [role="dialog"]') || bvBody;
  }
  var best = null;
  var bestScore = -1;
  var selectors = '[role="dialog"], .modal.show, [class*="modal"], [class*="Modal"], [class*="drawer"], [class*="Drawer"], [class*="sheet"], [class*="Sheet"], [class*="panel"], [class*="Panel"], aside, section';
  var roots = document.querySelectorAll(selectors);
  for (var i = 0; i < roots.length; i++) {
    var el = roots[i];
    if (!visible(el)) continue;
    var t = (el.innerText || el.textContent || '');
    if (el.querySelector('[data-type="request"]') && visible(el.querySelector('[data-type="request"]'))) {
      return el.querySelector('.modal-body, .content-modal-body, .request-view, [role="dialog"]') || el;
    }
    if (t.indexOf('고객 요청') < 0 || t.indexOf('요청 상세') < 0) continue;
    if (isSidebarDrawer(t)) continue;
    if (!hasRequestContentSignals(t)) continue;
    if (t.indexOf('숨고전화') >= 0 || t.indexOf('안심번호로 통화') >= 0) continue;
    if (t.indexOf('브레이브모바일') >= 0 && t.indexOf('?') < 0 && t.indexOf('평') < 0) continue;
    var score = 0;
    if (el.getAttribute('role') === 'dialog') score += 80;
    var cls = (el.className || '').toString();
    if (/modal|drawer|sheet|panel/i.test(cls)) score += 40;
    var r = el.getBoundingClientRect();
    var area = r.width * r.height;
    if (area > 80000) score -= 30;
    if (area < 120000) score += 20;
    if (t.indexOf('?') >= 0 || t.indexOf('평') >= 0 || /\d{4}-\d{2}-\d{2}/.test(t)) score += 35;
    if (score > bestScore) { bestScore = score; best = el; }
  }
  return bestScore >= 20 ? best : null;
}
var modal = findRequestModal();
if (!modal) return null;
var text = (modal.innerText || modal.textContent || '').trim();
var lines = text.split('\n').map(function(l){ return l.trim(); }).filter(function(l){ return l.length > 0; });
var pairs = [];
var pendingQ = null;
var inDetail = false;
for (var j = 0; j < lines.length; j++) {
  var line = lines[j];
  if (isBoilerplateLine(line)) continue;
  if (line === '요청 상세') { inDetail = true; continue; }
  if (line === '고객 요청' || line.indexOf('인터넷') >= 0) continue;
  if (isQuestion(line)) {
    pendingQ = line;
  } else if (pendingQ) {
    if (!isBoilerplateLine(line)) pairs.push({ question: pendingQ, answer: line });
    pendingQ = null;
  } else if (inDetail && line.length > 0 && line.length < 80 && !isBoilerplateLine(line)) {
    pairs.push({ question: '', answer: line });
  }
}
var slotEl = modal.querySelector('[data-type="user"] h4, h4.headline2, header h4, h4');
var customerName = null;
var nameSlotFound = false;
if (slotEl) {
  nameSlotFound = true;
  var trustedSlot = trustSoomgoNameSlot(slotEl.textContent || '');
  customerName = trustedSlot || null;
}
var region = null;
var skipWords = ['고객 요청', '요청 상세', '인터넷', '선택', '입력', '알려', '이사/입주', '청소업체'];
for (var k = 0; k < Math.min(lines.length, 24); k++) {
  var cand = lines[k];
  if (isBoilerplateLine(cand)) continue;
  if (skipWords.some(function(w){ return cand.indexOf(w) >= 0; })) continue;
  if (!nameSlotFound && !customerName && isSoomgoNameFallbackLine(cand)) customerName = normalizeSoomgoDisplayNameLine(cand);
  if (!region && isPlausibleRegion(cand) && !isServiceOrMoveLine(cand)) region = cand;
}
var preferredDate = null;
for (var pi = 0; pi < pairs.length; pi++) {
  var pq = pairs[pi].question || '';
  var pa = pairs[pi].answer || '';
  if (!/날짜|희망|원하는|언제|일정/.test(pq) && !/날짜|희망|원하는|언제|일정/.test(pa)) continue;
  var dm = (pq + ' ' + pa).match(/(\d{4}-\d{2}-\d{2})/);
  if (dm) { preferredDate = dm[1]; break; }
}
var pyeong = null;
var pyeongM = text.match(/(\d{1,4})\s*평/);
if (pyeongM) pyeong = pyeongM[1];
return { customerName: customerName, region: region, preferredDate: preferredDate, pyeong: pyeong, pairs: pairs, rawText: text };

};
SG["isRequestOpen"] = function () {

function visible(el) {
  if (!el || !el.getBoundingClientRect) return false;
  var r = el.getBoundingClientRect();
  if (r.width < 2 || r.height < 2) return false;
  var st = window.getComputedStyle(el);
  return st.display !== 'none' && st.visibility !== 'hidden' && parseFloat(st.opacity || '1') > 0.05;
}

function isFavoriteButton(el) {
  if (!el) return false;
  var label = ((el.getAttribute('aria-label') || '') + ' ' + (el.textContent || '') + ' ' + (el.getAttribute('title') || '')).trim();
  if (/찜|즐겨|관심|하트|favorite|like|bookmark|scrap|heart/i.test(label)) return true;
  if (el.querySelector('[class*="heart"], [class*="Heart"], [class*="favorite"], [class*="Favorite"], [class*="like"], [class*="Like"], [class*="scrap"], [class*="Scrap"], [class*="bookmark"], [class*="Bookmark"]')) return true;
  var quick = el.closest('.quick-btn-container, [class*="quick-btn"]');
  if (quick) {
    var qlist = quick.querySelectorAll('button, a[role="button"], [role="button"]');
    if (qlist.length >= 2 && qlist[qlist.length - 1] === el && !/전화|통화|call/i.test(label)) return true;
  }
  try {
    var header = el.closest('[class*="chat-header"], [class*="ChatHeader"], header, [class*="info-area"]');
    if (header && (el.querySelector('svg') || el.querySelector('img'))) {
      var er = el.getBoundingClientRect();
      if (er.width >= 8 && er.height >= 8 && er.top < 160) {
        var iconBtns = [];
        var nodes = header.querySelectorAll('button, [role="button"]');
        for (var hi = 0; hi < nodes.length; hi++) {
          var b = nodes[hi];
          var br = b.getBoundingClientRect();
          if (br.width < 8 || br.height < 8 || br.top > 160) continue;
          if (b.querySelector('svg, img')) iconBtns.push(b);
        }
        if (iconBtns.length >= 2) {
          iconBtns.sort(function(a, b) { return a.getBoundingClientRect().right - b.getBoundingClientRect().right; });
          if (iconBtns[iconBtns.length - 1] === el && !/전화|통화|call/i.test(label)) return true;
        }
      }
    }
  } catch (e) {}
  return false;
}

function hasRequestContentSignals(text) {
  if (!text) return false;
  if (text.indexOf('?') >= 0 || text.indexOf('？') >= 0) return true;
  if (/\d{1,4}\s*평/.test(text)) return true;
  if (/방\s*개수|화장실|베란다/.test(text)) return true;
  if (/[가-힣]+(?:시|군|구)/.test(text) && text.indexOf('마이페이지') < 0) return true;
  return false;
}
function isSidebarDrawer(text) {
  if (!text) return false;
  return text.indexOf('프로필 관리') >= 0 && text.indexOf('마이페이지') >= 0 && !hasRequestContentSignals(text);
}
function findCustomerRequestModalRoot() {
  var bvReq = document.querySelector(
    '.modal.show li[data-name="request-item"], ' +
    '[id*="BV_modal_body"] li[data-name="request-item"], ' +
    '.content-modal-body [data-type="request"] li[data-name="request-item"]'
  );
  if (bvReq && visible(bvReq)) {
    var host = bvReq.closest('[role="dialog"], .modal.show, [id*="BV_modal_outer"], .mobile-full-modal, [class*="modal"]');
    if (host && visible(host)) return host;
  }
  var preferred = document.querySelector('.modal.show, [id*="BV_modal_outer"].show, .mobile-full-modal.show, [class*="content-modal"].show');
  if (preferred && visible(preferred)) {
    var pt = (preferred.innerText || '');
    if ((pt.indexOf('고객 요청') >= 0 || pt.indexOf('요청 상세') >= 0) && !isSidebarDrawer(pt)) return preferred;
  }
  var best = null;
  var bestArea = Infinity;
  var roots = document.querySelectorAll('[role="dialog"], .modal.show, [class*="modal"], [class*="Modal"], [class*="mobile-full-modal"], [class*="content-modal"]');
  for (var i = 0; i < roots.length; i++) {
    var el = roots[i];
    if (!visible(el)) continue;
    var t = (el.innerText || '');
    if (t.indexOf('고객 요청') < 0 && t.indexOf('요청 상세') < 0) continue;
    if (isSidebarDrawer(t)) continue;
    var r = el.getBoundingClientRect();
    if (r.width < 120 || r.height < 120) continue;
    var area = r.width * r.height;
    if (area < bestArea) { bestArea = area; best = el; }
  }
  return best;
}
function findRequestModalCloseButton(modal) {
  if (!modal) return null;
  var modalRect = modal.getBoundingClientRect();
  var explicit = modal.querySelector('[aria-label*="닫기"], [aria-label*="Close"], .btn-close, [class*="CloseButton"], [class*="close-button"], [data-dismiss="modal"]');
  if (explicit && visible(explicit) && !isFavoriteButton(explicit)) {
    return explicit.closest('button, [role="button"]') || explicit;
  }
  var best = null;
  var bestScore = -1;
  var buttons = modal.querySelectorAll('button, [role="button"]');
  for (var i = 0; i < buttons.length; i++) {
    var btn = buttons[i];
    if (!visible(btn) || isFavoriteButton(btn)) continue;
    var r = btn.getBoundingClientRect();
    if (r.top > modalRect.top + 96) continue;
    if (r.right > modalRect.right + 8) continue;
    if (r.left < modalRect.left - 8) continue;
    var label = ((btn.getAttribute('aria-label') || '') + ' ' + (btn.textContent || '') + ' ' + (btn.getAttribute('title') || '')).trim();
    if (/보낸견적|확인하러|견적|고용|숨고페이|일정/.test(label)) continue;
    var score = 0;
    if (/닫기|close/i.test(label)) score += 120;
    if (label === '' || label === '×' || label === '✕' || label === 'X') score += 90;
    if (btn.querySelector('svg, img')) score += 25;
    score += Math.max(0, 120 - (r.right - modalRect.left));
    if (score > bestScore) { bestScore = score; best = btn; }
  }
  return bestScore >= 40 ? best : null;
}

var modal = findCustomerRequestModalRoot();
if (!modal) return false;
var t = (modal.innerText || '');
return hasRequestContentSignals(t) || modal.querySelector('li[data-name="request-item"], [data-type="request"]');

};
SG["closeRequest"] = function () {

function visible(el) {
  if (!el || !el.getBoundingClientRect) return false;
  var r = el.getBoundingClientRect();
  if (r.width < 2 || r.height < 2) return false;
  var st = window.getComputedStyle(el);
  return st.display !== 'none' && st.visibility !== 'hidden' && parseFloat(st.opacity || '1') > 0.05;
}

function isFavoriteButton(el) {
  if (!el) return false;
  var label = ((el.getAttribute('aria-label') || '') + ' ' + (el.textContent || '') + ' ' + (el.getAttribute('title') || '')).trim();
  if (/찜|즐겨|관심|하트|favorite|like|bookmark|scrap|heart/i.test(label)) return true;
  if (el.querySelector('[class*="heart"], [class*="Heart"], [class*="favorite"], [class*="Favorite"], [class*="like"], [class*="Like"], [class*="scrap"], [class*="Scrap"], [class*="bookmark"], [class*="Bookmark"]')) return true;
  var quick = el.closest('.quick-btn-container, [class*="quick-btn"]');
  if (quick) {
    var qlist = quick.querySelectorAll('button, a[role="button"], [role="button"]');
    if (qlist.length >= 2 && qlist[qlist.length - 1] === el && !/전화|통화|call/i.test(label)) return true;
  }
  try {
    var header = el.closest('[class*="chat-header"], [class*="ChatHeader"], header, [class*="info-area"]');
    if (header && (el.querySelector('svg') || el.querySelector('img'))) {
      var er = el.getBoundingClientRect();
      if (er.width >= 8 && er.height >= 8 && er.top < 160) {
        var iconBtns = [];
        var nodes = header.querySelectorAll('button, [role="button"]');
        for (var hi = 0; hi < nodes.length; hi++) {
          var b = nodes[hi];
          var br = b.getBoundingClientRect();
          if (br.width < 8 || br.height < 8 || br.top > 160) continue;
          if (b.querySelector('svg, img')) iconBtns.push(b);
        }
        if (iconBtns.length >= 2) {
          iconBtns.sort(function(a, b) { return a.getBoundingClientRect().right - b.getBoundingClientRect().right; });
          if (iconBtns[iconBtns.length - 1] === el && !/전화|통화|call/i.test(label)) return true;
        }
      }
    }
  } catch (e) {}
  return false;
}

function hasRequestContentSignals(text) {
  if (!text) return false;
  if (text.indexOf('?') >= 0 || text.indexOf('？') >= 0) return true;
  if (/\d{1,4}\s*평/.test(text)) return true;
  if (/방\s*개수|화장실|베란다/.test(text)) return true;
  if (/[가-힣]+(?:시|군|구)/.test(text) && text.indexOf('마이페이지') < 0) return true;
  return false;
}
function isSidebarDrawer(text) {
  if (!text) return false;
  return text.indexOf('프로필 관리') >= 0 && text.indexOf('마이페이지') >= 0 && !hasRequestContentSignals(text);
}
function findCustomerRequestModalRoot() {
  var bvReq = document.querySelector(
    '.modal.show li[data-name="request-item"], ' +
    '[id*="BV_modal_body"] li[data-name="request-item"], ' +
    '.content-modal-body [data-type="request"] li[data-name="request-item"]'
  );
  if (bvReq && visible(bvReq)) {
    var host = bvReq.closest('[role="dialog"], .modal.show, [id*="BV_modal_outer"], .mobile-full-modal, [class*="modal"]');
    if (host && visible(host)) return host;
  }
  var preferred = document.querySelector('.modal.show, [id*="BV_modal_outer"].show, .mobile-full-modal.show, [class*="content-modal"].show');
  if (preferred && visible(preferred)) {
    var pt = (preferred.innerText || '');
    if ((pt.indexOf('고객 요청') >= 0 || pt.indexOf('요청 상세') >= 0) && !isSidebarDrawer(pt)) return preferred;
  }
  var best = null;
  var bestArea = Infinity;
  var roots = document.querySelectorAll('[role="dialog"], .modal.show, [class*="modal"], [class*="Modal"], [class*="mobile-full-modal"], [class*="content-modal"]');
  for (var i = 0; i < roots.length; i++) {
    var el = roots[i];
    if (!visible(el)) continue;
    var t = (el.innerText || '');
    if (t.indexOf('고객 요청') < 0 && t.indexOf('요청 상세') < 0) continue;
    if (isSidebarDrawer(t)) continue;
    var r = el.getBoundingClientRect();
    if (r.width < 120 || r.height < 120) continue;
    var area = r.width * r.height;
    if (area < bestArea) { bestArea = area; best = el; }
  }
  return best;
}
function findRequestModalCloseButton(modal) {
  if (!modal) return null;
  var modalRect = modal.getBoundingClientRect();
  var explicit = modal.querySelector('[aria-label*="닫기"], [aria-label*="Close"], .btn-close, [class*="CloseButton"], [class*="close-button"], [data-dismiss="modal"]');
  if (explicit && visible(explicit) && !isFavoriteButton(explicit)) {
    return explicit.closest('button, [role="button"]') || explicit;
  }
  var best = null;
  var bestScore = -1;
  var buttons = modal.querySelectorAll('button, [role="button"]');
  for (var i = 0; i < buttons.length; i++) {
    var btn = buttons[i];
    if (!visible(btn) || isFavoriteButton(btn)) continue;
    var r = btn.getBoundingClientRect();
    if (r.top > modalRect.top + 96) continue;
    if (r.right > modalRect.right + 8) continue;
    if (r.left < modalRect.left - 8) continue;
    var label = ((btn.getAttribute('aria-label') || '') + ' ' + (btn.textContent || '') + ' ' + (btn.getAttribute('title') || '')).trim();
    if (/보낸견적|확인하러|견적|고용|숨고페이|일정/.test(label)) continue;
    var score = 0;
    if (/닫기|close/i.test(label)) score += 120;
    if (label === '' || label === '×' || label === '✕' || label === 'X') score += 90;
    if (btn.querySelector('svg, img')) score += 25;
    score += Math.max(0, 120 - (r.right - modalRect.left));
    if (score > bestScore) { bestScore = score; best = btn; }
  }
  return bestScore >= 40 ? best : null;
}

var modal = findCustomerRequestModalRoot();
if (!modal) {
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true }));
  return 'escape_no_modal';
}
var closeBtn = findRequestModalCloseButton(modal);
if (closeBtn) {
  closeBtn.click();
  return 'close_button';
}
var backdrop = document.querySelector('.modal-backdrop.show, .modal-backdrop, [class*="Backdrop"].show, [class*="backdrop"].show');
if (backdrop && visible(backdrop)) {
  backdrop.click();
  return 'backdrop';
}
document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true }));
return 'escape';

};
SG["requestReadyLight"] = function () {

function visible(el) {
  if (!el || !el.getBoundingClientRect) return false;
  var r = el.getBoundingClientRect();
  if (r.width < 2 || r.height < 2) return false;
  var st = window.getComputedStyle(el);
  return st.display !== 'none' && st.visibility !== 'hidden';
}
var bvReq = document.querySelector(
  '.modal.show li[data-name="request-item"], ' +
  '[id*="BV_modal_body"] li[data-name="request-item"], ' +
  '.content-modal-body [data-type="request"] li[data-name="request-item"]'
);
if (bvReq && visible(bvReq)) return true;
function hasRequestContentSignals(text) {
  if (!text) return false;
  if (text.indexOf('?') >= 0 || text.indexOf('？') >= 0) return true;
  if (/\d{1,4}\s*평/.test(text)) return true;
  if (/방\s*개수|화장실|베란다/.test(text)) return true;
  if (/[가-힣]+(?:시|군|구)/.test(text) && text.indexOf('마이페이지') < 0) return true;
  return false;
}
function isSidebarDrawer(text) {
  if (!text) return false;
  return text.indexOf('프로필 관리') >= 0 && text.indexOf('마이페이지') >= 0 && !hasRequestContentSignals(text);
}
var roots = document.querySelectorAll('[role="dialog"], [class*="modal"], [class*="Modal"], [class*="drawer"], [class*="Drawer"], [class*="sheet"], [class*="Sheet"], aside, section, div');
for (var i = 0; i < roots.length; i++) {
  if (!visible(roots[i])) continue;
  var t = (roots[i].innerText || '');
  if (t.indexOf('고객 요청') >= 0 && t.indexOf('요청 상세') >= 0 && t.length > 72 && !isSidebarDrawer(t) && hasRequestContentSignals(t)) return true;
}
return false;

};
SG["openCallModal"] = function () {

function isFavoriteButton(el) {
  if (!el) return false;
  var label = ((el.getAttribute('aria-label') || '') + ' ' + (el.textContent || '') + ' ' + (el.getAttribute('title') || '')).trim();
  if (/찜|즐겨|관심|하트|favorite|like|bookmark|scrap|heart/i.test(label)) return true;
  if (el.querySelector('[class*="heart"], [class*="Heart"], [class*="favorite"], [class*="Favorite"], [class*="like"], [class*="Like"], [class*="scrap"], [class*="Scrap"], [class*="bookmark"], [class*="Bookmark"]')) return true;
  var quick = el.closest('.quick-btn-container, [class*="quick-btn"]');
  if (quick) {
    var qlist = quick.querySelectorAll('button, a[role="button"], [role="button"]');
    if (qlist.length >= 2 && qlist[qlist.length - 1] === el && !/전화|통화|call/i.test(label)) return true;
  }
  try {
    var header = el.closest('[class*="chat-header"], [class*="ChatHeader"], header, [class*="info-area"]');
    if (header && (el.querySelector('svg') || el.querySelector('img'))) {
      var er = el.getBoundingClientRect();
      if (er.width >= 8 && er.height >= 8 && er.top < 160) {
        var iconBtns = [];
        var nodes = header.querySelectorAll('button, [role="button"]');
        for (var hi = 0; hi < nodes.length; hi++) {
          var b = nodes[hi];
          var br = b.getBoundingClientRect();
          if (br.width < 8 || br.height < 8 || br.top > 160) continue;
          if (b.querySelector('svg, img')) iconBtns.push(b);
        }
        if (iconBtns.length >= 2) {
          iconBtns.sort(function(a, b) { return a.getBoundingClientRect().right - b.getBoundingClientRect().right; });
          if (iconBtns[iconBtns.length - 1] === el && !/전화|통화|call/i.test(label)) return true;
        }
      }
    }
  } catch (e) {}
  return false;
}

function visible(el) {
  if (!el || !el.getBoundingClientRect) return false;
  var r = el.getBoundingClientRect();
  if (r.width < 16 || r.height < 16) return false;
  var st = window.getComputedStyle(el);
  return st.display !== 'none' && st.visibility !== 'hidden' && st.opacity !== '0';
}
function hasPhoneIcon(el) {
  if (!el) return false;
  if (isFavoriteButton(el)) return false;
  var label = ((el.getAttribute('aria-label') || '') + ' ' + (el.textContent || '') + ' ' + (el.getAttribute('title') || '')).trim();
  if (/전화|통화|call/i.test(label)) return true;
  if (el.querySelector('[class*="phone"], [class*="Phone"], [class*="call"], [class*="Call"], [data-testid*="phone"], [data-testid*="call"]')) return true;
  /* 하트(찜)도 prisma-icon svg — svg만으로는 전화로 보지 않음 */
  return false;
}
function scorePhoneButton(el) {
  if (!visible(el) || isFavoriteButton(el)) return -1;
  var r = el.getBoundingClientRect();
  if (r.top > 140) return -1;
  var vw = window.innerWidth || 1200;
  var score = 0;
  if (r.right > vw * 0.72) score += 40;
  if (r.top < 90) score += 20;
  if (hasPhoneIcon(el)) score += 50;
  var label = ((el.getAttribute('aria-label') || '') + ' ' + (el.textContent || '')).trim();
  if (/전화|통화/i.test(label)) score += 30;
  if (/안심번호|채팅|메시지|더보기|설정/i.test(label)) score -= 80;
  if (el.closest('footer, [class*="composer"], [class*="input"]')) score -= 100;
  return score;
}
var quickContainers = document.querySelectorAll('.quick-btn-container, [class*="quick-btn"]');
for (var qc = 0; qc < quickContainers.length; qc++) {
  var qbtns = quickContainers[qc].querySelectorAll('button, a[role="button"], [role="button"]');
  var phoneBtn = null;
  var phoneScore = -1;
  for (var qb = 0; qb < qbtns.length; qb++) {
    var qbtn = qbtns[qb];
    if (isFavoriteButton(qbtn) || !visible(qbtn)) continue;
    if (!hasPhoneIcon(qbtn)) continue;
    var sc = scorePhoneButton(qbtn);
    if (sc > phoneScore) { phoneScore = sc; phoneBtn = qbtn; }
  }
  if (phoneBtn && phoneScore >= 0) {
    phoneBtn.click();
    return true;
  }
  if (qbtns.length >= 1) {
    for (var qb2 = 0; qb2 < qbtns.length; qb2++) {
      var fallbackBtn = qbtns[qb2];
      if (isFavoriteButton(fallbackBtn) || !visible(fallbackBtn)) continue;
      fallbackBtn.click();
      return true;
    }
  }
}
var best = null;
var bestScore = -1;
var nodes = document.querySelectorAll('header button, header a, [class*="header"] button, [class*="Header"] button, [class*="toolbar"] button, button, a[role="button"], [role="button"]');
for (var i = 0; i < nodes.length; i++) {
  var el = nodes[i];
  var sc = scorePhoneButton(el);
  if (sc > bestScore) { bestScore = sc; best = el; }
}
if (best && bestScore >= 30) {
  best.click();
  return true;
}
return false;

};
SG["callModalText"] = function () {

function visibleText(el) {
  if (!el) return '';
  var style = window.getComputedStyle(el);
  if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') return '';
  return (el.innerText || el.textContent || '').trim();
}
var chunks = [];
var roots = document.querySelectorAll('[role="dialog"], [class*="modal"], [class*="Modal"], [class*="overlay"], [class*="Overlay"]');
for (var i = 0; i < roots.length; i++) {
  var t = visibleText(roots[i]);
  if (t && (t.indexOf('숨고전화') >= 0 || t.indexOf('안심번호') >= 0 || /050\d/.test(t))) chunks.push(t);
}
var all = document.querySelectorAll('button, p, span, div, h1, h2, h3, strong');
for (var j = 0; j < all.length; j++) {
  var el = all[j];
  var t2 = visibleText(el);
  if (!t2 || t2.length > 120) continue;
  if (/050\d[-\s]?\d{3,4}[-\s]?\d{4}/.test(t2)) chunks.push(t2);
}
if (!chunks.length) {
  var body = (document.body.innerText || '');
  if (body.indexOf('숨고전화') >= 0 || body.indexOf('안심번호로 통화하기') >= 0) chunks.push(body);
}
return chunks.join('\n');

};
SG["closeCallModal"] = function () {

function visible(el) {
  if (!el || !el.getBoundingClientRect) return false;
  var r = el.getBoundingClientRect();
  if (r.width < 8 || r.height < 8) return false;
  var st = window.getComputedStyle(el);
  return st.display !== 'none' && st.visibility !== 'hidden' && parseFloat(st.opacity || '1') > 0.05;
}
function findCallModal() {
  var roots = document.querySelectorAll('[role="dialog"], [class*="modal"], [class*="Modal"], [class*="overlay"], [class*="Overlay"], [class*="sheet"], [class*="Sheet"]');
  for (var i = 0; i < roots.length; i++) {
    var t = (roots[i].innerText || '');
    if (t.indexOf('숨고전화') >= 0 || t.indexOf('안심번호로 통화') >= 0 || /050\d/.test(t)) return roots[i];
  }
  var body = (document.body.innerText || '');
  if (body.indexOf('숨고전화로 통화') >= 0 || body.indexOf('안심번호로 통화하기') >= 0) return document.body;
  return null;
}
function normLabel(el) {
  return ((el.getAttribute('aria-label') || '') + ' ' + (el.textContent || '') + ' ' + (el.getAttribute('title') || '')).replace(/\s+/g, ' ').trim();
}
var modal = findCallModal();
if (!modal) {
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true }));
  return 'escape';
}
var modalRect = modal.getBoundingClientRect();
var nodes = modal.querySelectorAll('button, [role="button"], a, span, p, div');
var cancelBest = null;
var cancelScore = -1;
for (var i = 0; i < nodes.length; i++) {
  var el = nodes[i];
  if (!visible(el)) continue;
  var label = normLabel(el);
  if (!label || label.length > 24) continue;
  if (label !== '취소' && !/^취소$/i.test(label)) continue;
  var r = el.getBoundingClientRect();
  var score = 100;
  if (r.bottom >= modalRect.bottom - 140) score += 60;
  if (r.top >= modalRect.top + 80) score += 20;
  if (el.tagName === 'BUTTON' || el.tagName === 'A' || el.getAttribute('role') === 'button') score += 25;
  if (score > cancelScore) { cancelScore = score; cancelBest = el; }
}
if (cancelBest && cancelScore >= 100) {
  cancelBest.click();
  return 'cancel';
}
var best = null;
var bestScore = -1;
var buttons = modal.querySelectorAll('button, [role="button"], a, span, p');
for (var j = 0; j < buttons.length; j++) {
  var btn = buttons[j];
  if (!visible(btn)) continue;
  var lbl = normLabel(btn);
  var br = btn.getBoundingClientRect();
  var sc = 0;
  if (/^취소$/i.test(lbl)) sc += 90;
  if (/닫기|close/i.test(lbl)) sc += 40;
  if (/안심번호|통화하기/i.test(lbl)) sc -= 200;
  if (br.bottom >= modalRect.bottom - 120) sc += 30;
  if (br.top <= modalRect.top + 80 && br.right >= modalRect.right - 80) sc += 15;
  if (sc > bestScore) { bestScore = sc; best = btn; }
}
if (best && bestScore >= 40) {
  best.click();
  return 'fallback';
}
document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true }));
return 'escape';

};
SG["isPhoneConsultOpen"] = function () {

function visible(el) {
  if (!el || !el.getBoundingClientRect) return false;
  var r = el.getBoundingClientRect();
  if (r.width < 40 || r.height < 40) return false;
  var st = window.getComputedStyle(el);
  return st.display !== 'none' && st.visibility !== 'hidden' && parseFloat(st.opacity || '1') > 0.05;
}
var roots = document.querySelectorAll('[role="dialog"], [class*="modal"], [class*="Modal"], [class*="sheet"], [class*="Sheet"], [class*="overlay"], [class*="Overlay"]');
for (var i = 0; i < roots.length; i++) {
  if (!visible(roots[i])) continue;
  var t = (roots[i].innerText || roots[i].textContent || '');
  if (t.indexOf('전화상담') >= 0 && (t.indexOf('요청') >= 0 || t.indexOf('승인') >= 0)) return true;
}
return false;

};
SG["clickPhoneConsult"] = function () {

function visible(el) {
  if (!el || !el.getBoundingClientRect) return false;
  var r = el.getBoundingClientRect();
  if (r.width < 16 || r.height < 16) return false;
  var st = window.getComputedStyle(el);
  return st.display !== 'none' && st.visibility !== 'hidden' && parseFloat(st.opacity || '1') > 0.05;
}
function findConsultModal() {
  var roots = document.querySelectorAll('[role="dialog"], [class*="modal"], [class*="Modal"], [class*="sheet"], [class*="Sheet"], [class*="overlay"], [class*="Overlay"]');
  for (var i = 0; i < roots.length; i++) {
    if (!visible(roots[i])) continue;
    var t = (roots[i].innerText || roots[i].textContent || '');
    if (t.indexOf('전화상담') >= 0 && (t.indexOf('요청') >= 0 || t.indexOf('승인') >= 0)) return roots[i];
  }
  return null;
}
var modal = findConsultModal();
if (!modal) return false;
var nodes = modal.querySelectorAll('button, a, [role="button"]');
for (var i = 0; i < nodes.length; i++) {
  var el = nodes[i];
  if (!visible(el)) continue;
  var label = (el.textContent || '').replace(/\s+/g, ' ').trim();
  if (label.indexOf('전화상담 요청하기') >= 0) {
    el.click();
    return true;
  }
}
return false;

};
SG["closePhoneConsult"] = function () {

function visible(el) {
  if (!el || !el.getBoundingClientRect) return false;
  var r = el.getBoundingClientRect();
  if (r.width < 8 || r.height < 8) return false;
  var st = window.getComputedStyle(el);
  return st.display !== 'none' && st.visibility !== 'hidden' && parseFloat(st.opacity || '1') > 0.05;
}
function findConsultModal() {
  var roots = document.querySelectorAll('[role="dialog"], [class*="modal"], [class*="Modal"], [class*="sheet"], [class*="Sheet"], [class*="overlay"], [class*="Overlay"]');
  for (var i = 0; i < roots.length; i++) {
    var t = (roots[i].innerText || roots[i].textContent || '');
    if (t.indexOf('전화상담') >= 0 && (t.indexOf('요청') >= 0 || t.indexOf('승인') >= 0)) return roots[i];
  }
  return null;
}
function normLabel(el) {
  return ((el.getAttribute('aria-label') || '') + ' ' + (el.textContent || '') + ' ' + (el.getAttribute('title') || '')).replace(/\s+/g, ' ').trim();
}
var modal = findConsultModal();
if (!modal) {
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true }));
  return 'escape';
}
var nodes = modal.querySelectorAll('button, a, [role="button"], span, p');
for (var i = 0; i < nodes.length; i++) {
  var el = nodes[i];
  if (!visible(el)) continue;
  var label = normLabel(el);
  if (/^취소$/i.test(label) || label.indexOf('닫기') >= 0) {
    el.click();
    return 'cancel';
  }
}
document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true }));
return 'escape';

};
SG["fillSearch"] = function () {

function setNativeInputValue(el, value) {
  var proto = window.HTMLInputElement.prototype;
  var desc = Object.getOwnPropertyDescriptor(proto, 'value');
  var setter = desc && desc.set;
  if (setter) setter.call(el, value);
  else el.value = value;
  el.dispatchEvent(new Event('input', { bubbles: true }));
  el.dispatchEvent(new Event('change', { bubbles: true }));
}
function fillChatListSearch(query) {
  var q = (query || '').trim();
  if (!q) return { ok: false, reason: 'empty' };
  var selectors = [
    'input[type="search"]',
    'input[placeholder*="채팅"]',
    'input[placeholder*="검색"]',
    'input[aria-label*="채팅"]',
    'input[aria-label*="검색"]',
    'input[name*="search" i]'
  ];
  var seen = {};
  var inputs = [];
  for (var si = 0; si < selectors.length; si++) {
    var nodes = document.querySelectorAll(selectors[si]);
    for (var ni = 0; ni < nodes.length; ni++) {
      var node = nodes[ni];
      if (!node || seen[node]) continue;
      seen[node] = true;
      inputs.push(node);
    }
  }
  for (var i = 0; i < inputs.length; i++) {
    var el = inputs[i];
    if (!el.offsetParent && el.getAttribute('type') !== 'search') continue;
    var ph = (el.getAttribute('placeholder') || '') + (el.getAttribute('aria-label') || '');
    if (/메시지/.test(ph) && !/채팅|고객|닉|이름|목록/.test(ph)) continue;
    try { el.focus(); } catch (e) {}
    setNativeInputValue(el, q);
    try {
      el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', bubbles: true }));
      el.dispatchEvent(new KeyboardEvent('keyup', { key: 'Enter', code: 'Enter', bubbles: true }));
    } catch (e2) {}
    return { ok: true, method: 'input', placeholder: ph.slice(0, 80) };
  }
  return { ok: false, reason: 'no_input' };
}
return fillChatListSearch(arguments[0]);

};
SG["findInRows"] = function () {

function normalizeSoomgoDisplayNameLine(t) {
  if (!t) return '';
  return t.split('\n')[0].replace(/\s+/g, ' ').trim();
}
function isRejectedSoomgoDisplayNameLine(t) {
  if (!t) return true;
  if (/^(고객|익명|상대방)$/.test(t)) return true;
  if (t === '접속 중' || t.indexOf('채팅') >= 0 || t === '고객 요청' || t === '요청 상세') return true;
  if (t.indexOf('시간') >= 0 && t.indexOf('전') >= 0) return true;
  if (/청소업체/.test(t) && (/[•·]/.test(t) || /[시군구읍면]/.test(t))) return true;
  if (/^(이사\/입주|입주\/이사)/.test(t) && (/[•·]/.test(t) || /[시군구읍면]/.test(t))) return true;
  return false;
}
function isPlausibleRegion(line) {
  if (!line || line.length < 4 || line.length > 40) return false;
  return /[가-힣]+(?:시|군|구)/.test(line);
}
function isServiceOrMoveLine(line) {
  if (!line) return false;
  if (line.indexOf('청소업체') >= 0) return true;
  if (line.indexOf('이사') >= 0 && line.indexOf('입주') >= 0) return true;
  return false;
}
function isQuestionOrAnswerLine(line) {
  if (!line) return false;
  if (/[?？]/.test(line)) return true;
  if (/알려|선택해|입력해|원하시/.test(line)) return true;
  return false;
}
function trustSoomgoNameSlot(raw) {
  var t = normalizeSoomgoDisplayNameLine(raw);
  if (!t || t.length < 1 || t.length > 20) return '';
  if (isRejectedSoomgoDisplayNameLine(t)) return '';
  return t;
}
function isSoomgoNameFallbackLine(t) {
  t = normalizeSoomgoDisplayNameLine(t);
  var trusted = trustSoomgoNameSlot(t);
  if (!trusted) return false;
  if (isPlausibleRegion(trusted)) return false;
  if (isServiceOrMoveLine(trusted)) return false;
  if (isQuestionOrAnswerLine(trusted)) return false;
  return true;
}
function isSoomgoDisplayName(t) {
  return isSoomgoNameFallbackLine(t);
}
function pickSoomgoCustomerName(slotRaw, lines) {
  if (slotRaw != null && String(slotRaw).replace(/\s+/g, '').length > 0) {
    return trustSoomgoNameSlot(slotRaw) || null;
  }
  var arr = lines || [];
  for (var i = 0; i < arr.length; i++) {
    if (isSoomgoNameFallbackLine(arr[i])) return normalizeSoomgoDisplayNameLine(arr[i]);
  }
  return null;
}
function isName(t) {
  return isSoomgoDisplayName(t);
}
var SOOMGO_NAME_CAPTURE = "([\uAC00-\uD7A3A-Za-z\u4E00-\u9FFF][\uAC00-\uD7A3A-Za-z0-9\u4E00-\u9FFF\s\-'.·]{1,11})";

function normNick(s) {
  if (!s) return '';
  s = normalizeSoomgoDisplayNameLine(String(s)).replace(/^내\s*고용\s*/i, '').trim().toLowerCase();
  return s;
}
function rowNameFromAnchor(a) {
  var row = a;
  for (var up = 0; up < 12 && row; up++) {
    var tag = (row.tagName || '').toLowerCase();
    if (tag === 'li' || tag === 'article' || row.getAttribute('role') === 'listitem') break;
    row = row.parentElement;
  }
  if (!row) row = a;
  var nameEl = row.querySelector('h4, h3, [class*="nickname"], [class*="user-name"]');
  if (nameEl) return trustSoomgoNameSlot(nameEl.textContent || '');
  var lines = (row.innerText || row.textContent || '').split(/\n+/).map(function(x) {
    return normalizeSoomgoDisplayNameLine(x);
  }).filter(Boolean);
  for (var i = 0; i < lines.length; i++) {
    var line = lines[i].replace(/^내\s*고용\s*/i, '').trim();
    if (isSoomgoNameFallbackLine(line)) return line;
  }
  return '';
}
function findNickInDom(target) {
  var want = normNick(target);
  if (!want) return { ok: false, reason: 'empty_target' };
  var anchors = document.querySelectorAll('a[href*="/pro/chats/"]');
  var exact = null, partial = null;
  for (var i = 0; i < anchors.length; i++) {
    var href = (anchors[i].getAttribute('href') || '').toLowerCase();
    var m = href.match(/\/pro\/chats\/(\d+)/);
    if (!m) continue;
    var chatId = m[1];
    var name = rowNameFromAnchor(anchors[i]);
    var nn = normNick(name);
    if (!nn) continue;
    if (nn === want) {
      exact = { chatId: chatId, nickname: name, match: 'exact' };
      break;
    }
    if (!partial && (nn.indexOf(want) >= 0 || want.indexOf(nn) >= 0)) {
      partial = { chatId: chatId, nickname: name, match: 'partial' };
    }
  }
  var hit = exact || partial;
  if (!hit) return { ok: false, reason: 'not_found' };
  return { ok: true, chatId: hit.chatId, nickname: hit.nickname, match: hit.match };
}
return findNickInDom(arguments[0]);

};
SG["findAllInRows"] = function () {

function normalizeSoomgoDisplayNameLine(t) {
  if (!t) return '';
  return t.split('\n')[0].replace(/\s+/g, ' ').trim();
}
function isRejectedSoomgoDisplayNameLine(t) {
  if (!t) return true;
  if (/^(고객|익명|상대방)$/.test(t)) return true;
  if (t === '접속 중' || t.indexOf('채팅') >= 0 || t === '고객 요청' || t === '요청 상세') return true;
  if (t.indexOf('시간') >= 0 && t.indexOf('전') >= 0) return true;
  if (/청소업체/.test(t) && (/[•·]/.test(t) || /[시군구읍면]/.test(t))) return true;
  if (/^(이사\/입주|입주\/이사)/.test(t) && (/[•·]/.test(t) || /[시군구읍면]/.test(t))) return true;
  return false;
}
function isPlausibleRegion(line) {
  if (!line || line.length < 4 || line.length > 40) return false;
  return /[가-힣]+(?:시|군|구)/.test(line);
}
function isServiceOrMoveLine(line) {
  if (!line) return false;
  if (line.indexOf('청소업체') >= 0) return true;
  if (line.indexOf('이사') >= 0 && line.indexOf('입주') >= 0) return true;
  return false;
}
function isQuestionOrAnswerLine(line) {
  if (!line) return false;
  if (/[?？]/.test(line)) return true;
  if (/알려|선택해|입력해|원하시/.test(line)) return true;
  return false;
}
function trustSoomgoNameSlot(raw) {
  var t = normalizeSoomgoDisplayNameLine(raw);
  if (!t || t.length < 1 || t.length > 20) return '';
  if (isRejectedSoomgoDisplayNameLine(t)) return '';
  return t;
}
function isSoomgoNameFallbackLine(t) {
  t = normalizeSoomgoDisplayNameLine(t);
  var trusted = trustSoomgoNameSlot(t);
  if (!trusted) return false;
  if (isPlausibleRegion(trusted)) return false;
  if (isServiceOrMoveLine(trusted)) return false;
  if (isQuestionOrAnswerLine(trusted)) return false;
  return true;
}
function isSoomgoDisplayName(t) {
  return isSoomgoNameFallbackLine(t);
}
function pickSoomgoCustomerName(slotRaw, lines) {
  if (slotRaw != null && String(slotRaw).replace(/\s+/g, '').length > 0) {
    return trustSoomgoNameSlot(slotRaw) || null;
  }
  var arr = lines || [];
  for (var i = 0; i < arr.length; i++) {
    if (isSoomgoNameFallbackLine(arr[i])) return normalizeSoomgoDisplayNameLine(arr[i]);
  }
  return null;
}
function isName(t) {
  return isSoomgoDisplayName(t);
}
var SOOMGO_NAME_CAPTURE = "([\uAC00-\uD7A3A-Za-z\u4E00-\u9FFF][\uAC00-\uD7A3A-Za-z0-9\u4E00-\u9FFF\s\-'.·]{1,11})";

function normNick(s) {
  if (!s) return '';
  s = normalizeSoomgoDisplayNameLine(String(s)).replace(/^내\s*고용\s*/i, '').trim().toLowerCase();
  return s;
}
function rowNameFromAnchor(a) {
  var row = a;
  for (var up = 0; up < 12 && row; up++) {
    var tag = (row.tagName || '').toLowerCase();
    if (tag === 'li' || tag === 'article' || row.getAttribute('role') === 'listitem') break;
    row = row.parentElement;
  }
  if (!row) row = a;
  var nameEl = row.querySelector('h4, h3, [class*="nickname"], [class*="user-name"]');
  if (nameEl) return trustSoomgoNameSlot(nameEl.textContent || '');
  var lines = (row.innerText || row.textContent || '').split(/\n+/).map(function(x) {
    return normalizeSoomgoDisplayNameLine(x.replace(/\s+/g, ' ').trim());
  }).filter(Boolean);
  for (var i = 0; i < lines.length; i++) {
    var line = lines[i].replace(/^내\s*고용\s*/i, '').trim();
    if (isSoomgoNameFallbackLine(line)) return line;
  }
  return '';
}
function rowRegionFromAnchor(a) {
  var row = a;
  for (var up = 0; up < 12 && row; up++) {
    var tag = (row.tagName || '').toLowerCase();
    if (tag === 'li' || tag === 'article' || row.getAttribute('role') === 'listitem') break;
    row = row.parentElement;
  }
  if (!row) row = a;
  var lines = (row.innerText || row.textContent || '').split(/\n+/).map(function(x) {
    return normalizeSoomgoDisplayNameLine(x.replace(/\s+/g, ' ').trim());
  }).filter(Boolean);
  for (var i = 0; i < lines.length; i++) {
    var line = lines[i];
    if (/청소업체/.test(line) && (/[•·]/.test(line) || /[시군구읍면]/.test(line))) {
      var parts = line.split(/[•·]/);
      if (parts.length > 1) return parts[parts.length - 1].trim();
      return line;
    }
    if (/^(서울|부산|대구|인천|광주|대전|울산|세종|경기|강원|충북|충남|전북|전남|경북|경남|제주)/.test(line) && /[시군구읍면]/.test(line)) {
      return line;
    }
  }
  return '';
}
function findAllNickInDom(targets) {
  var wants = [];
  if (Array.isArray(targets)) {
    for (var ti = 0; ti < targets.length; ti++) {
      var w = normNick(targets[ti]);
      if (w && wants.indexOf(w) < 0) wants.push(w);
    }
  } else {
    var single = normNick(targets);
    if (single) wants.push(single);
  }
  if (!wants.length) return { ok: false, reason: 'empty_target', items: [] };
  var anchors = document.querySelectorAll('a[href*="/pro/chats/"]');
  var items = [];
  var seen = {};
  for (var i = 0; i < anchors.length; i++) {
    var href = (anchors[i].getAttribute('href') || '').toLowerCase();
    var m = href.match(/\/pro\/chats\/(\d+)/);
    if (!m) continue;
    var chatId = m[1];
    if (seen[chatId]) continue;
    var name = rowNameFromAnchor(anchors[i]);
    var nn = normNick(name);
    if (!nn) continue;
    var matchType = null;
    for (var wi = 0; wi < wants.length; wi++) {
      if (nn === wants[wi]) {
        matchType = 'exact';
        break;
      }
    }
    if (!matchType) continue;
    seen[chatId] = true;
    items.push({
      chatId: chatId,
      nickname: name,
      match: matchType,
      serviceRegion: rowRegionFromAnchor(anchors[i]) || null
    });
  }
  return { ok: true, items: items };
}
return findAllNickInDom(arguments[0]);

};
SG["scrollList"] = function () {

(function() {
  var amount = arguments[0] || 480;
  var candidates = [
    document.querySelector('main'),
    document.querySelector('ul[class*="css-"]'),
    document.scrollingElement,
    document.documentElement
  ];
  for (var i = 0; i < candidates.length; i++) {
    var el = candidates[i];
    if (!el) continue;
    var before = el.scrollTop;
    el.scrollTop = before + amount;
    if (el.scrollTop > before) return { moved: true, top: el.scrollTop };
  }
  try {
    window.scrollBy(0, amount);
    return { moved: true, via: 'window' };
  } catch (e) {}
  return { moved: false };
})()

};
SG["isBlockingOverlay"] = function () {

function visible(el) {
  if (!el || !el.getBoundingClientRect) return false;
  var r = el.getBoundingClientRect();
  if (r.width < 100 || r.height < 60) return false;
  var st = window.getComputedStyle(el);
  if (st.display === 'none' || st.visibility === 'hidden' || parseFloat(st.opacity || '1') < 0.05) return false;
  return true;
}
function isProtectedModal(text) {
  if (!text) return true;
  if (text.indexOf('고객 요청') >= 0 || text.indexOf('요청 상세') >= 0) return true;
  if (text.indexOf('안심번호') >= 0 || text.indexOf('숨고전화') >= 0) return true;
  return false;
}
function isBlocking(text) {
  if (!text || text.length < 6) return false;
  if (isProtectedModal(text)) return false;
  var keys = ['시스템 점검', '서비스 점검', '점검 안내', '점검 중', '일시 중단', '점검으로',
    '공지사항', '업데이트 안내', '새로운 기능', '이벤트 안내', '긴급 공지'];
  for (var i = 0; i < keys.length; i++) {
    if (text.indexOf(keys[i]) >= 0) return true;
  }
  if (text.indexOf('점검') >= 0 && (text.indexOf('안내') >= 0 || text.indexOf('진행') >= 0)) return true;
  if (text.indexOf('점검 사전') >= 0) return true;
  return false;
}
var bodyAll = (document.body.innerText || '');
if (bodyAll.indexOf('시스템 점검 사전 안내') >= 0) return true;
if (bodyAll.indexOf('시스템 점검') >= 0 && bodyAll.indexOf('점검 종료') >= 0) return true;
var roots = document.querySelectorAll('[role="dialog"], [class*="modal"], [class*="Modal"], [class*="popup"], [class*="Popup"], [class*="overlay"], [class*="Overlay"], [class*="drawer"], [class*="Drawer"]');
for (var i = 0; i < roots.length; i++) {
  var el = roots[i];
  if (!visible(el)) continue;
  var t = (el.innerText || el.textContent || '').trim();
  if (isBlocking(t)) return true;
}
return false;

};
SG["dismissBlocking"] = function () {

function visible(el) {
  if (!el || !el.getBoundingClientRect) return false;
  var r = el.getBoundingClientRect();
  if (r.width < 8 || r.height < 8) return false;
  var st = window.getComputedStyle(el);
  if (st.display === 'none' || st.visibility === 'hidden' || parseFloat(st.opacity || '1') < 0.05) return false;
  return true;
}
function isProtectedModal(text) {
  if (!text) return true;
  if (text.indexOf('고객 요청') >= 0 || text.indexOf('요청 상세') >= 0) return true;
  if (text.indexOf('안심번호') >= 0 || text.indexOf('숨고전화') >= 0) return true;
  return false;
}
function isBlocking(text) {
  if (!text || text.length < 6) return false;
  if (isProtectedModal(text)) return false;
  var keys = ['시스템 점검', '서비스 점검', '점검 안내', '점검 중', '일시 중단', '점검으로',
    '공지사항', '업데이트 안내', '새로운 기능', '이벤트 안내', '긴급 공지'];
  for (var i = 0; i < keys.length; i++) {
    if (text.indexOf(keys[i]) >= 0) return true;
  }
  if (text.indexOf('점검') >= 0 && (text.indexOf('안내') >= 0 || text.indexOf('진행') >= 0)) return true;
  return false;
}
function findBlockingRoot() {
  var roots = document.querySelectorAll('[role="dialog"], [class*="modal"], [class*="Modal"], [class*="popup"], [class*="Popup"], [class*="overlay"], [class*="Overlay"], [class*="drawer"], [class*="Drawer"]');
  for (var i = 0; i < roots.length; i++) {
    var el = roots[i];
    if (!visible(el)) continue;
    var t = (el.innerText || el.textContent || '').trim();
    if (isBlocking(t)) return el;
  }
  return null;
}
function scoreDismiss(btn, rootRect) {
  if (!visible(btn)) return -1;
  var r = btn.getBoundingClientRect();
  var label = ((btn.getAttribute('aria-label') || '') + ' ' + (btn.textContent || '') + ' ' + (btn.getAttribute('title') || '')).trim();
  var score = 0;
  if (/^확인$|^닫기$|^OK$|^Close$/i.test(label)) score += 60;
  if (/나중에|다음에|건너|skip|later/i.test(label)) score += 45;
  if (/닫기|close|취소|확인/i.test(label)) score += 35;
  if (/자세히|more|detail/i.test(label)) score -= 80;
  if (label === '' || label === '×' || label === '✕' || label === 'X') score += 40;
  if (r.top <= rootRect.top + 80) score += 20;
  if (r.right >= rootRect.right - 80) score += 30;
  if (btn.querySelector('svg, img')) score += 10;
  if (label.length > 24) score -= 20;
  return score;
}
var root = findBlockingRoot();
if (!root) return false;
var rootRect = root.getBoundingClientRect();
var best = null;
var bestScore = -1;
var buttons = root.querySelectorAll('button, [role="button"], a');
for (var i = 0; i < buttons.length; i++) {
  var sc = scoreDismiss(buttons[i], rootRect);
  if (sc > bestScore) { bestScore = sc; best = buttons[i]; }
}
if (best && bestScore >= 30) {
  best.click();
  return true;
}
document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true }));
return true;

};
SG["dismissMaintenance"] = function () {

function visible(el) {
  if (!el || !el.getBoundingClientRect) return false;
  var r = el.getBoundingClientRect();
  if (r.width < 4 || r.height < 4) return false;
  var st = window.getComputedStyle(el);
  if (st.display === 'none' || st.visibility === 'hidden' || parseFloat(st.opacity || '1') < 0.05) return false;
  return true;
}
var body = (document.body.innerText || '');
if (body.indexOf('시스템 점검') < 0 && body.indexOf('점검 사전') < 0) return false;
var nodes = document.querySelectorAll('button, a, [role="button"], span, p, div');
var best = null;
var bestScore = -1;
for (var i = 0; i < nodes.length; i++) {
  var el = nodes[i];
  if (!visible(el)) continue;
  var t = (el.textContent || '').trim();
  if (t !== '닫기') continue;
  var r = el.getBoundingClientRect();
  var score = 0;
  if (el.tagName === 'BUTTON' || el.tagName === 'A' || el.getAttribute('role') === 'button') score += 30;
  if (r.width < 180 && r.height < 56) score += 20;
  score += Math.min(r.top, 400) * 0.05;
  if (score > bestScore) { bestScore = score; best = el; }
}
if (best && bestScore >= 20) {
  best.click();
  return true;
}
return false;

};
SG["sendMessage"] = function () {

var message = arguments[0];
function isVisible(el) {
  if (!el || !el.getBoundingClientRect) return false;
  var r = el.getBoundingClientRect();
  if (r.width < 20 || r.height < 8) return false;
  var st = window.getComputedStyle(el);
  return st.display !== 'none' && st.visibility !== 'hidden' && st.opacity !== '0';
}
function setNativeValue(el, text) {
  var proto = el.tagName === 'TEXTAREA' ? window.HTMLTextAreaElement.prototype : window.HTMLInputElement.prototype;
  var desc = Object.getOwnPropertyDescriptor(proto, 'value');
  if (desc && desc.set) desc.set.call(el, text);
  else el.value = text;
  el.dispatchEvent(new InputEvent('input', { bubbles: true, cancelable: true, inputType: 'insertText', data: text }));
  el.dispatchEvent(new Event('change', { bubbles: true }));
}
document.querySelectorAll('.quick-message-tooltip, [class*="tooltip"]').forEach(function(t) {
  try { t.style.display = 'none'; } catch (e) {}
});
function setContentEditableMultiline(el, text) {
  el.focus();
  el.innerHTML = '';
  var lines = String(text).split('\n');
  for (var li = 0; li < lines.length; li++) {
    if (li > 0) el.appendChild(document.createElement('br'));
    if (lines[li].length) el.appendChild(document.createTextNode(lines[li]));
  }
  el.dispatchEvent(new InputEvent('input', { bubbles: true, cancelable: true, inputType: 'insertText' }));
  el.dispatchEvent(new Event('change', { bubbles: true }));
}
function setInputValue(el, text) {
  el.focus();
  if (el.tagName === 'TEXTAREA' || el.tagName === 'INPUT') {
    setNativeValue(el, text);
  } else {
    setContentEditableMultiline(el, text);
  }
}
var input = document.querySelector('textarea[name="message-input"], textarea.message-input');
if (!input || !isVisible(input)) {
  var inputs = document.querySelectorAll('textarea, [contenteditable="true"], [contenteditable=""], div[role="textbox"]');
  var bestBottom = -1;
  for (var i = 0; i < inputs.length; i++) {
    var el = inputs[i];
    if (!isVisible(el)) continue;
    var r = el.getBoundingClientRect();
    if (r.bottom >= bestBottom) {
      bestBottom = r.bottom;
      input = el;
    }
  }
}
if (!input) return { ok: false, reason: 'input_not_found' };
setInputValue(input, message);
var root = input.closest('form, footer, [class*="chat"], [class*="Chat"], [class*="composer"], [class*="input"]') || input.parentElement || document;
var buttons = root.querySelectorAll('button, [role="button"], img.btn-submit, .btn-submit');
var sendBtn = null;
for (var j = 0; j < buttons.length; j++) {
  var btn = buttons[j];
  if (!isVisible(btn)) continue;
  var label = ((btn.getAttribute('aria-label') || '') + ' ' + (btn.textContent || '') + ' ' + (btn.getAttribute('alt') || '')).trim();
  if (/전송|보내기|submit|send/i.test(label) || btn.className.indexOf('submit') >= 0) {
    sendBtn = btn;
    break;
  }
}
if (!sendBtn) {
  var allBtns = document.querySelectorAll('button, [role="button"]');
  var ir = input.getBoundingClientRect();
  var best = null;
  var bestDist = 99999;
  for (var k = 0; k < allBtns.length; k++) {
    var b = allBtns[k];
    if (!isVisible(b)) continue;
    var br = b.getBoundingClientRect();
    if (br.left < ir.right - 8) continue;
    if (Math.abs(br.bottom - ir.bottom) > 72) continue;
    if (br.width < 28 || br.height < 28) continue;
    var dist = br.left - ir.right;
    if (dist < bestDist) { bestDist = dist; best = b; }
  }
  sendBtn = best;
}
if (sendBtn) {
  try {
    sendBtn.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true }));
    sendBtn.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, cancelable: true }));
    sendBtn.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
    sendBtn.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, cancelable: true }));
    sendBtn.click();
  } catch (e) { sendBtn.click(); }
  var cleared = !input.value || input.value.trim() === '';
  if (!cleared && input.textContent != null) cleared = !input.textContent.trim();
  return { ok: true, reason: cleared ? 'clicked_cleared' : 'clicked' };
}
try {
  ['keydown','keypress','keyup'].forEach(function(type) {
    input.dispatchEvent(new KeyboardEvent(type, {
      key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true, cancelable: true
    }));
  });
  return { ok: true, reason: 'enter' };
} catch (e) {
  return { ok: false, reason: 'send_button_not_found' };
}

};
SG["ensureComposer"] = function () {

(function() {
  function isVisible(el) {
    if (!el || !el.getBoundingClientRect) return false;
    var r = el.getBoundingClientRect();
    if (r.width < 20 || r.height < 8) return false;
    var st = window.getComputedStyle(el);
    return st.display !== 'none' && st.visibility !== 'hidden' && st.opacity !== '0';
  }
  var inputs = document.querySelectorAll(
    'textarea[name="message-input"], textarea.message-input, textarea, '
    + '[contenteditable="true"], [contenteditable=""], div[role="textbox"]'
  );
  var best = null;
  var bestBottom = -1;
  for (var i = 0; i < inputs.length; i++) {
    var el = inputs[i];
    if (!isVisible(el)) continue;
    var r = el.getBoundingClientRect();
    if (r.bottom >= bestBottom) {
      bestBottom = r.bottom;
      best = el;
    }
  }
  if (!best) return false;
  var root = best.closest('form, footer, [class*="composer"], [class*="input"], [class*="chat"]')
    || best.parentElement;
  if (root && root.scrollIntoView) {
    root.scrollIntoView({ block: 'end', inline: 'nearest' });
  } else {
    best.scrollIntoView({ block: 'end', inline: 'nearest' });
  }
  return true;
})();

};
SG["installChatWatcher"] = function () {

function normalizeSoomgoDisplayNameLine(t) {
  if (!t) return '';
  return t.split('\n')[0].replace(/\s+/g, ' ').trim();
}
function isRejectedSoomgoDisplayNameLine(t) {
  if (!t) return true;
  if (/^(고객|익명|상대방)$/.test(t)) return true;
  if (t === '접속 중' || t.indexOf('채팅') >= 0 || t === '고객 요청' || t === '요청 상세') return true;
  if (t.indexOf('시간') >= 0 && t.indexOf('전') >= 0) return true;
  if (/청소업체/.test(t) && (/[•·]/.test(t) || /[시군구읍면]/.test(t))) return true;
  if (/^(이사\/입주|입주\/이사)/.test(t) && (/[•·]/.test(t) || /[시군구읍면]/.test(t))) return true;
  return false;
}
function isPlausibleRegion(line) {
  if (!line || line.length < 4 || line.length > 40) return false;
  return /[가-힣]+(?:시|군|구)/.test(line);
}
function isServiceOrMoveLine(line) {
  if (!line) return false;
  if (line.indexOf('청소업체') >= 0) return true;
  if (line.indexOf('이사') >= 0 && line.indexOf('입주') >= 0) return true;
  return false;
}
function isQuestionOrAnswerLine(line) {
  if (!line) return false;
  if (/[?？]/.test(line)) return true;
  if (/알려|선택해|입력해|원하시/.test(line)) return true;
  return false;
}
function trustSoomgoNameSlot(raw) {
  var t = normalizeSoomgoDisplayNameLine(raw);
  if (!t || t.length < 1 || t.length > 20) return '';
  if (isRejectedSoomgoDisplayNameLine(t)) return '';
  return t;
}
function isSoomgoNameFallbackLine(t) {
  t = normalizeSoomgoDisplayNameLine(t);
  var trusted = trustSoomgoNameSlot(t);
  if (!trusted) return false;
  if (isPlausibleRegion(trusted)) return false;
  if (isServiceOrMoveLine(trusted)) return false;
  if (isQuestionOrAnswerLine(trusted)) return false;
  return true;
}
function isSoomgoDisplayName(t) {
  return isSoomgoNameFallbackLine(t);
}
function pickSoomgoCustomerName(slotRaw, lines) {
  if (slotRaw != null && String(slotRaw).replace(/\s+/g, '').length > 0) {
    return trustSoomgoNameSlot(slotRaw) || null;
  }
  var arr = lines || [];
  for (var i = 0; i < arr.length; i++) {
    if (isSoomgoNameFallbackLine(arr[i])) return normalizeSoomgoDisplayNameLine(arr[i]);
  }
  return null;
}
function isName(t) {
  return isSoomgoDisplayName(t);
}
var SOOMGO_NAME_CAPTURE = "([\uAC00-\uD7A3A-Za-z\u4E00-\u9FFF][\uAC00-\uD7A3A-Za-z0-9\u4E00-\u9FFF\s\-'.·]{1,11})";

var SOOMGO_HIRED_OTHER_MARKER = '다른 고수를 고용함';
function containsSoomgoHiredOther(text) {
  return (text || '').replace(/\s+/g, ' ').indexOf(SOOMGO_HIRED_OTHER_MARKER) >= 0;
}

if (!window.__soomgoBridgeChatListWatch) {
  window.__soomgoBridgeChatListWatch = {
    installed: true,
    events: [],
    lastScanAt: 0,
    scanTimer: null,
    watchChatIds: {},
    scanIntervalMs: 2000,
  };

  window.__soomgoBridgeSetWatchChatIds = function(ids) {
    var map = {};
    if (ids && ids.length) {
      for (var i = 0; i < ids.length; i++) map[String(ids[i])] = true;
    }
    window.__soomgoBridgeChatListWatch.watchChatIds = map;
    var ms = Object.keys(map).length ? 1000 : 2000;
    if (window.__soomgoBridgeChatListWatch.scanTimer) {
      clearInterval(window.__soomgoBridgeChatListWatch.scanTimer);
    }
    window.__soomgoBridgeChatListWatch.scanIntervalMs = ms;
    window.__soomgoBridgeChatListWatch.scanTimer = window.setInterval(function() {
      window.__soomgoBridgeRunChatScan();
    }, ms);
    window.__soomgoBridgeRunChatScan();
  };

  window.__soomgoExtractChatRowFromDom = function(anchorEl) {
    function norm(s) { return (s || '').replace(/\s+/g, ' ').trim(); }
    function stripDecor(s) {
      return norm(s).replace(/[\u{2600}-\u{27BF}\u{1F300}-\u{1FAFF}\u{FE00}-\u{FE0F}\u{200D}🤍❤️⭐]/gu, '').trim();
    }
    function isTimeText(t) {
      var s = norm(t);
      return /^(오전|오후)\s*\d{1,2}:\d{2}$/.test(s) || /^\d+분 전$/.test(s) || /^\d+시간 전$/.test(s) || s === '어제' || s === '방금';
    }
    function isSmart(t) { return /스마트\s*견적|총\s*[\d,]+\s*원\s*부터|총\s*[\d,]+\s*원/.test(norm(t)); }
    function isQuoteRead(t) { return /견적.*(읽|확인)|고객님이\s*견적|견적서를\s*확인|읽었습니다/.test(norm(t)); }
    function isSystem(t) { return /🏆|숨고\s*고용|숨고패스|자동\s*응답|숨고\s*알림/.test(norm(t)); }
    function isRegionLine(t) {
      var s = norm(t);
      if (!s || isSmart(s)) return false;
      if (/청소업체/.test(s) && (/[•·]/.test(s) || /[시군구읍면]/.test(s))) return true;
      if (/^(이사\/입주|입주\/이사|입주\s*청소|이사\s*청소)/.test(s) && (/[•·]/.test(s) || /[시군구읍면]/.test(s))) return true;
      return false;
    }
    function isNameText(t) {
      return isSoomgoDisplayName(t);
    }
    function splitHiredMeName(raw) {
      var t = normalizeSoomgoDisplayNameLine(raw);
      if (!t) return { name: null, hiredMe: false };
      if (!/^내\s*고용/.test(t)) {
        var plain = trustSoomgoNameSlot(t);
        return { name: plain && isSoomgoNameFallbackLine(plain) ? plain : null, hiredMe: false };
      }
      var rest = t.replace(/^내\s*고용/, '').trim();
      if (!rest) return { name: null, hiredMe: true };
      var nm = trustSoomgoNameSlot(rest);
      return { name: nm && isSoomgoNameFallbackLine(nm) ? nm : null, hiredMe: true };
    }
    function readPreviewFromEl(el) {
      if (!el) return { text: '', time: null };
      var clone = el.cloneNode(true);
      var spans = clone.querySelectorAll('span');
      var time = null;
      for (var si = 0; si < spans.length; si++) {
        var st = norm(spans[si].textContent);
        if (isTimeText(st)) {
          if (!time) time = st;
          spans[si].remove();
        }
      }
      var p = clone.querySelector('p');
      var text = norm((p || clone).textContent);
      var tm = text.match(/\s*((오전|오후)\s*\d{1,2}:\d{2})\s*$/);
      if (tm && tm.index != null) {
        if (!time) time = norm(tm[1]);
        text = text.slice(0, tm.index).trim();
      }
      return { text: text, time: time };
    }
    function findThreeLineBlock(root) {
      var best = null;
      var divs = root.querySelectorAll('div');
      for (var di = 0; di < divs.length; di++) {
        var parent = divs[di];
        var kids = parent.children;
        if (!kids || kids.length < 3) continue;
        var lineEls = [];
        var lineTexts = [];
        for (var k = 0; k < kids.length; k++) {
          var tag = (kids[k].tagName || '').toLowerCase();
          if (tag !== 'div') { lineEls = []; break; }
          var t = norm(kids[k].textContent);
          if (!t) continue;
          lineEls.push(kids[k]);
          lineTexts.push(t);
        }
        if (lineEls.length < 3) continue;
        var regionIdx = -1;
        for (var r = 0; r < lineTexts.length; r++) {
          if (isRegionLine(lineTexts[r])) { regionIdx = r; break; }
        }
        if (regionIdx < 1) continue;
        var score = 100;
        if (regionIdx === 1) score += 40;
        if (lineEls.length === 3) score += 20;
        if (isNameText(lineTexts[0])) score += 30;
        if (!best || score > best.score) {
          best = { score: score, lineEls: lineEls, lineTexts: lineTexts, regionIdx: regionIdx };
        }
      }
      return best;
    }
    function classifyKind(text) {
      if (!text) return 'unknown';
      if (isSmart(text)) return 'smart_quote';
      if (isQuoteRead(text)) return 'quote_read';
      if (isSystem(text)) return 'system';
      return 'message';
    }

    if (!anchorEl) return null;
    var block = findThreeLineBlock(anchorEl);
    if (!block) return null;

    var nameLine = normalizeSoomgoDisplayNameLine(block.lineTexts[0] || '');
    var hiredSplit = splitHiredMeName(nameLine);
    var name = hiredSplit.name;
    if (!name && isSoomgoNameFallbackLine(nameLine) && !isStatusLine(nameLine)) name = nameLine;
    if (!name) return null;
    var hiredMe = hiredSplit.hiredMe;
    var rowRoot = anchorEl;
    for (var ru = 0; ru < 12 && rowRoot; ru++) {
      var rtag = (rowRoot.tagName || '').toLowerCase();
      if (rtag === 'li' || rtag === 'article' || rowRoot.getAttribute('role') === 'listitem') break;
      rowRoot = rowRoot.parentElement;
    }
    var rowText = rowRoot ? (rowRoot.innerText || rowRoot.textContent || '') : (anchorEl.innerText || '');
    var hiredOther = containsSoomgoHiredOther(rowText) || containsSoomgoHiredOther(nameLine);

    var messageEl = null;
    var messageRaw = '';
    for (var mi = block.regionIdx + 1; mi < block.lineEls.length; mi++) {
      if (isSmart(block.lineTexts[mi])) continue;
      if (isRegionLine(block.lineTexts[mi])) continue;
      messageEl = block.lineEls[mi];
      messageRaw = block.lineTexts[mi];
      break;
    }
    if (!messageEl) return null;

    var msgRead = readPreviewFromEl(messageEl);
    var messagePreview = msgRead.text || norm(messageRaw);
    if (messagePreview && isSmart(messagePreview)) messagePreview = '';
    if (messagePreview && isRegionLine(messagePreview)) messagePreview = '';

    var previewKind = classifyKind(messagePreview);
    if (previewKind === 'smart_quote') messagePreview = '';

    var rawLines = [name];
    if (messagePreview) rawLines.push(messagePreview);

    return {
      customerName: name,
      hiredMe: hiredMe,
      hiredOther: hiredOther,
      serviceRegion: null,
      messagePreview: messagePreview || null,
      parseQuality: 'dom',
      previewKind: previewKind,
      listTimeLabel: msgRead.time,
      rawLines: rawLines
    };
  };

  window.__soomgoParseChatRow = function(rawLines, rawBlock, rowEl) {
    function norm(s) { return (s || '').replace(/\s+/g, ' ').trim(); }
    function isSkip(line) {
      var t = norm(line);
      return !t || /^\d{1,2}$/.test(t) || /^(오전|오후)\s*\d{1,2}:\d{2}$/.test(t) || /^\d+분 전$/.test(t) || /^\d+시간 전$/.test(t) || t === '어제' || t === '방금';
    }
    function isSmart(line) { return /스마트\s*견적|총\s*[\d,]+\s*원/.test(norm(line)); }
    function isQuoteRead(line) { return /견적.*(읽|확인)|고객님이\s*견적|견적서를\s*확인|읽었습니다/.test(norm(line)); }
    function isSystem(line) { return /🏆|숨고\s*고용|숨고패스|자동\s*응답|숨고\s*알림/.test(norm(line)); }
    function isRegionLine(line) {
      var t = norm(line);
      if (!t || isSmart(t)) return false;
      if (/청소업체/.test(t) && (/[•·]/.test(t) || /[시군구읍면]/.test(t))) return true;
      if (/^(이사\/입주|입주\/이사|입주\s*청소|이사\s*청소)/.test(t) && (/[•·]/.test(t) || /청소/.test(t))) return true;
      if (/[•·]/.test(t) && /(청소|입주|이사|업체)/.test(t) && t.length <= 80) return true;
      return false;
    }
    function fmtRegion(svc, reg) {
      return norm(svc).replace(/([가-힣a-zA-Z0-9])(이사\/입주|입주\/이사)/gi, '$1 $2') + ' • ' + norm(reg);
    }
    function splitRegionMsg(tail) {
      var t = norm(tail);
      var idx = t.search(/\s+(?:고객님이|고객님|안녕하세요|안녕하세|안녕|견적|문의|감사|반갑|확인|사진|주소|평수|네[,!]?)\s*/);
      if (idx >= 4) return { region: t.slice(0, idx).trim(), message: t.slice(idx).trim() };
      var glued = t.match(/^(.+?(?:\d+동|[가-힣]{1,5}동|[가-힣]{1,5}읍|[가-힣]{1,5}면|[가-힣]{1,5}리|[가-힣]{1,5}가))(.{4,})$/);
      if (glued && glued[1] && glued[2] && /(?:서울|부산|대구|인천|광주|대전|울산|세종|경기|강원|충북|충남|전북|전남|경북|경남|제주|[시군구읍면])/.test(glued[1]) && /(?:\d+동|[가-힣]{1,5}동|[가-힣]{1,5}읍|[가-힣]{1,5}면|[가-힣]{1,5}리|[가-힣]{1,5}가)$/.test(glued[1])) {
        return { region: glued[1].trim(), message: glued[2].trim() };
      }
      var spaced = t.match(/^(.+?(?:\d+동|[가-힣]{1,5}동|[가-힣]{1,5}읍|[가-힣]{1,5}면))\s+(.{4,})$/);
      if (spaced && spaced[1] && spaced[2] && /(?:서울|부산|대구|인천|광주|대전|울산|세종|경기|강원|충북|충남|전북|전남|경북|경남|제주|[시군구읍면])/.test(spaced[1])) {
        return { region: spaced[1].trim(), message: spaced[2].trim() };
      }
      return { region: t, message: null };
    }
    function splitHeader(line) {
      var t = stripDecor(line);
      var m = t.match(new RegExp('^' + SOOMGO_NAME_CAPTURE + '\s*(이사\/입주(?:\s*청소업체)?|입주\/이사(?:\s*청소업체)?)\s*[•·]\s*(.+)$'))
        || t.match(new RegExp('^' + SOOMGO_NAME_CAPTURE + '(이사\/입주(?:\s*청소업체)?|입주\/이사(?:\s*청소업체)?)\s*[•·]\s*(.+)$'))
        || t.match(new RegExp('^' + SOOMGO_NAME_CAPTURE + '\s*(이사\/입주(?:\s*청소업체)?|입주\/이사(?:\s*청소업체)?)(.+)$'))
        || t.match(new RegExp('^' + SOOMGO_NAME_CAPTURE + '(이사\/입주(?:\s*청소업체)?|입주\/이사(?:\s*청소업체)?)(.+)$'));
      if (m) {
        var peeled = splitRegionMsg(m[3]);
        return { name: m[1], region: fmtRegion(m[2], peeled.region), trailingMessage: peeled.message };
      }
      var svc = t.match(/^(이사\/입주(?:\s*청소업체)?|입주\/이사(?:\s*청소업체)?)\s*[•·]\s*(.+)$/)
        || t.match(/^(이사\/입주(?:\s*청소업체)?|입주\/이사(?:\s*청소업체)?)(.+)$/);
      if (svc) {
        var peeledSvc = splitRegionMsg(svc[2]);
        return { name: null, region: fmtRegion(svc[1], peeledSvc.region), trailingMessage: peeledSvc.message };
      }
      return null;
    }
    function stripTime(line) {
      var tm = line.match(/\s*((오전|오후)\s*\d{1,2}:\d{2}|\d+분 전|\d+시간 전|어제|방금|\d{1,2}:\d{2})\s*$/);
      if (tm && tm.index != null) return { text: line.slice(0, tm.index).trim(), time: norm(tm[1]) };
      return { text: line, time: null };
    }
    function stripDecor(s) {
      return norm(s).replace(/[\u{2600}-\u{27BF}\u{1F300}-\u{1FAFF}\u{FE00}-\u{FE0F}\u{200D}🤍❤️⭐]/gu, '').trim();
    }
    function isStatusLine(line) {
      var t = stripDecor(line);
      return /정상|누적\s*시공|건\s*이상|프로\s*모드|상담\s*(전|중|완료)|🟠|🟡|🔴/.test(t);
    }
    function isNameOnly(line) {
      return isSoomgoDisplayName(line);
    }
    function pickNameOnly(line) {
      var raw = normalizeSoomgoDisplayNameLine(line);
      if (raw && isSoomgoNameFallbackLine(raw) && !isStatusLine(raw)) return raw;
      var t = stripDecor(line);
      if (!t) return null;
      var h = splitHeader(t);
      if (h && h.name && isSoomgoNameFallbackLine(h.name)) return trustSoomgoNameSlot(h.name) || h.name;
      if (isNameOnly(t) && !isRegionLine(t) && !isStatusLine(t)) return normalizeSoomgoDisplayNameLine(t);
      return null;
    }
    function buildLines(linesIn, block) {
      var out = [];
      for (var i = 0; i < linesIn.length; i++) {
        if (!isSkip(linesIn[i])) out.push(norm(linesIn[i]));
      }
      if (out.length > 1) return out;
      var one = norm(block || out[0] || '');
      if (!one) return out;
      one = one.replace(/\s*총\s*[\d,]+\s*원.*스마트\s*견적\s*$/i, '').trim();
      var st = stripTime(one);
      var h = splitHeader(st.text);
      if (h) {
        out = [h.name];
        if (h.trailingMessage) out.push(h.trailingMessage);
        return out;
      }
      if (st.text) out = [st.text];
      return out;
    }

    var customerName = null;
    var messagePreview = '';
    var listTimeLabel = null;
    var parseQuality = 'fallback';
    var previewKind = 'unknown';
    var nameLineIdx = -1;

    var lines = buildLines(rawLines || [], rawBlock);

    for (var ni = 0; ni < Math.min(lines.length, 5); ni++) {
      if (isStatusLine(lines[ni]) || isSmart(lines[ni])) continue;
      var picked = pickNameOnly(lines[ni]);
      if (picked) {
        customerName = picked;
        nameLineIdx = ni;
        break;
      }
    }

    if (!customerName && rowEl) {
      var nameNodes = rowEl.querySelectorAll('strong, b, [class*="nickname" i], [class*="name" i], [class*="title" i]');
      for (var dn = 0; dn < nameNodes.length; dn++) {
        var pickedDom = pickNameOnly(nameNodes[dn].textContent || '');
        if (pickedDom) { customerName = pickedDom; break; }
      }
    }

    for (var j = 0; j < lines.length; j++) {
      var line = norm(lines[j]);
      if (!line || isSkip(line)) continue;
      var stripped = stripTime(line);
      if (stripped.time && !listTimeLabel) listTimeLabel = stripped.time;
      if (j <= nameLineIdx) continue;
      if (isRegionLine(line) || isSmart(line)) continue;
      var msg = norm(stripped.text);
      if (!msg || isSkip(msg) || isRegionLine(msg) || isSmart(msg)) continue;
      if (customerName && msg === customerName) continue;
      if (isQuoteRead(msg)) {
        if (!messagePreview) {
          messagePreview = msg;
          previewKind = 'quote_read';
          parseQuality = customerName ? 'full' : 'partial';
        }
        continue;
      }
      if (!messagePreview) {
        messagePreview = msg;
        previewKind = isSystem(msg) ? 'system' : 'message';
        parseQuality = customerName ? 'full' : 'partial';
      }
    }

    if (!messagePreview && rowEl) {
      var domSelectors = [
        '[class*="lastMessage" i]', '[class*="LastMessage" i]',
        '[class*="messagePreview" i]', '[class*="previewMessage" i]',
        '[class*="chatPreview" i]'
      ];
      for (var dsi = 0; dsi < domSelectors.length && !messagePreview; dsi++) {
        var nodes = rowEl.querySelectorAll(domSelectors[dsi]);
        for (var ni2 = 0; ni2 < nodes.length; ni2++) {
          var dt = norm(nodes[ni2].textContent);
          if (!dt || isRegionLine(dt) || isSmart(dt) || isSkip(dt) || isStatusLine(dt)) continue;
          if (customerName && dt.indexOf(customerName) === 0 && dt.length <= customerName.length + 2) continue;
          messagePreview = stripTime(dt).text;
          if (messagePreview) {
            parseQuality = customerName ? 'full' : 'partial';
            previewKind = isQuoteRead(messagePreview) ? 'quote_read' : (isSystem(messagePreview) ? 'system' : 'message');
            break;
          }
        }
      }
    }

    if (!listTimeLabel && rawBlock) {
      var tm2 = rawBlock.match(/(오전|오후)\s*\d{1,2}:\d{2}|\d+분 전|\d+시간 전|어제|방금/);
      if (tm2) listTimeLabel = norm(tm2[0]);
    }

    if (messagePreview && isSmart(messagePreview)) {
      messagePreview = '';
      previewKind = 'unknown';
    }

    if (previewKind === 'unknown' && messagePreview) previewKind = 'message';
    var hiredOther = containsSoomgoHiredOther(rawBlock || '')
      || (rawLines || []).some(function(l) { return containsSoomgoHiredOther(l); });
    if (rowEl) {
      hiredOther = hiredOther || containsSoomgoHiredOther(rowEl.innerText || rowEl.textContent || '');
    }
    return {
      customerName: customerName,
      hiredOther: hiredOther,
      serviceRegion: null,
      messagePreview: messagePreview || null,
      parseQuality: parseQuality,
      previewKind: previewKind,
      listTimeLabel: listTimeLabel
    };
  };

  window.__soomgoBridgeScanChatRows = function() {
    var out = [];
    var seen = {};
    var anchors = document.querySelectorAll('a[href*="/pro/chats/"]');
    for (var i = 0; i < anchors.length; i++) {
      var a = anchors[i];
      var href = (a.getAttribute('href') || '').toLowerCase();
      var m = href.match(/\/pro\/chats\/(\d+)/);
      if (!m) continue;
      var chatId = m[1];
      if (seen[chatId]) continue;
      seen[chatId] = true;

      var row = a;
      for (var up = 0; up < 15 && row; up++) {
        var tag = (row.tagName || '').toLowerCase();
        var txt = (row.innerText || row.textContent || '').replace(/\s+/g, ' ').trim();
        if (tag === 'li' || tag === 'article' || row.getAttribute('role') === 'listitem') {
          if (txt.length >= 8) break;
        }
        var r = row.getBoundingClientRect ? row.getBoundingClientRect() : null;
        if (r && r.height >= 48 && r.width >= 160 && txt.length >= 8) break;
        row = row.parentElement;
      }
      if (!row) row = a;

      var clone = row.cloneNode(true);
      var badgeNodesPre = clone.querySelectorAll('span, div, p, strong');
      for (var bp = 0; bp < badgeNodesPre.length; bp++) {
        var bel = badgeNodesPre[bp];
        var btxt = (bel.textContent || '').trim();
        if (!/^\d{1,2}$/.test(btxt)) continue;
        var brect = bel.getBoundingClientRect ? bel.getBoundingClientRect() : null;
        var rrect = row.getBoundingClientRect ? row.getBoundingClientRect() : null;
        if (!brect || !rrect) continue;
        if (brect.width < 14 || brect.width > 44 || brect.height < 14 || brect.height > 44) continue;
        if (brect.left < rrect.left + rrect.width * 0.45) continue;
        bel.remove();
      }

      var rawBlock = (clone.innerText || clone.textContent || row.innerText || row.textContent || '');
      var rawLines = rawBlock.split(/\n+/).map(function(s) {
        return s.replace(/\s+/g, ' ').trim();
      }).filter(Boolean);

      if (rawLines.length <= 1 && rawBlock) {
        var sqSplit = rawBlock.replace(/\s+/g, ' ').trim().match(/^(.+?)\s*(총\s*[\d,]+\s*원\s*부터\s*•?\s*스마트\s*견적)\s*$/i);
        if (sqSplit) {
          rawLines = [sqSplit[1].trim(), sqSplit[2].trim()];
        }
      }

      var parsed = window.__soomgoExtractChatRowFromDom(a);
      if (!parsed || (!parsed.customerName && !parsed.messagePreview)) {
        parsed = window.__soomgoParseChatRow(rawLines, rawBlock, row);
      }
      if (parsed && parsed.parseQuality === 'dom' && parsed.rawLines && parsed.rawLines.length) {
        rawLines = parsed.rawLines.slice();
      }

      var unreadCount = 0;
      var badgeNodes = row.querySelectorAll('span, div, p, strong');
      var rowRect = row.getBoundingClientRect ? row.getBoundingClientRect() : null;
      for (var b = 0; b < badgeNodes.length; b++) {
        var bt = (badgeNodes[b].textContent || '').trim();
        if (!/^\d{1,2}$/.test(bt)) continue;
        var br = badgeNodes[b].getBoundingClientRect ? badgeNodes[b].getBoundingClientRect() : null;
        if (!br || br.width < 14 || br.width > 44 || br.height < 14 || br.height > 44) continue;
        if (rowRect && br.left < rowRect.left + rowRect.width * 0.45) continue;
        var n = parseInt(bt, 10);
        if (n > unreadCount) unreadCount = n;
      }

      var messagePreview = parsed.messagePreview || '';
      var previewText = messagePreview || '(채팅 미리보기)';
      var previewKind = parsed.previewKind || 'unknown';
      if (previewKind === 'unknown' && /스마트\s*견적|총\s*[\d,]+\s*원/.test(previewText)) previewKind = 'smart_quote';

      out.push({
        chatId: chatId,
        customerName: parsed.customerName,
        hiredMe: parsed.hiredMe === true,
        hiredOther: parsed.hiredOther === true,
        serviceRegion: parsed.serviceRegion,
        previewText: previewText.slice(0, 500),
        messagePreview: messagePreview ? messagePreview.slice(0, 500) : null,
        parseQuality: parsed.parseQuality || 'fallback',
        previewKind: previewKind,
        unreadCount: unreadCount,
        listTimeLabel: parsed.listTimeLabel,
        rawLines: rawLines.slice(0, 12),
        capturedAt: Date.now(),
      });
    }
    return out;
  };

  window.__soomgoBridgePushChatEvents = function(rows) {
    if (!rows || !rows.length) return;
    var watchMap = window.__soomgoBridgeChatListWatch.watchChatIds || {};
    for (var i = 0; i < rows.length; i++) {
      var r = rows[i];
      if (!r || !r.chatId) continue;
      if (!r.customerName && !r.messagePreview) continue;
      var watched = !!watchMap[String(r.chatId)];
      if ((r.unreadCount || 0) < 1 && r.previewKind !== 'quote_read' && !watched) continue;
      if (r.previewKind === 'smart_quote' && !watched) continue;
      window.__soomgoBridgeChatListWatch.events.push(r);
      if (window.__soomgoBridgeChatListWatch.events.length > 80) {
        window.__soomgoBridgeChatListWatch.events.shift();
      }
    }
  };

  window.__soomgoBridgeRunChatScan = function() {
    try {
      var rows = window.__soomgoBridgeScanChatRows();
      window.__soomgoBridgePushChatEvents(rows);
      window.__soomgoBridgeChatListWatch.lastScanAt = Date.now();
    } catch (e) {}
  };

  window.__soomgoBridgeDrainChatEvents = function() {
    var q = window.__soomgoBridgeChatListWatch.events.slice();
    window.__soomgoBridgeChatListWatch.events = [];
    return q;
  };

  var root = document.body;
  if (root && window.MutationObserver) {
    var mo = new MutationObserver(function() {
      window.__soomgoBridgeRunChatScan();
    });
    mo.observe(root, { childList: true, subtree: true, characterData: true });
  }

  window.__soomgoBridgeChatListWatch.scanTimer = window.setInterval(function() {
    window.__soomgoBridgeRunChatScan();
  }, 2000);

  window.__soomgoBridgeRunChatScan();
}
return true;

};
SG["setWatchChatIds"] = function () {

if (window.__soomgoBridgeSetWatchChatIds) {
  window.__soomgoBridgeSetWatchChatIds(arguments[0] || []);
}
return true;

};
SG["drainChatEvents"] = function () {

if (!window.__soomgoBridgeDrainChatEvents) return [];
return window.__soomgoBridgeDrainChatEvents();

};
SG["chatListSnapshot"] = function () {

if (window.__soomgoBridgeScanChatRows) {
  return window.__soomgoBridgeScanChatRows();
}
return [];

};
SG["installCallWatcher"] = function () {

if (!window.__soomgoBridgeCallWatch) {
  window.__soomgoBridgeCallWatch = true;
  window.__soomgoBridgePendingCall = null;
  document.addEventListener('click', function(e) {
    var node = e.target;
    if (!node || !node.closest) return;
    var btn = node.closest('button, a, [role="button"]') || node;
    var text = (btn.textContent || '').replace(/\s+/g, ' ').trim();
    if (!text.includes('안심번호로 통화하기')) return;
    var root = btn.closest('[role="dialog"]')
      || btn.closest('[class*="modal"]')
      || btn.closest('[class*="Modal"]')
      || document.body;
    var bodyText = (root.innerText || root.textContent || '');
    var m = bodyText.match(/050\d[-\s]?\d{3,4}[-\s]?\d{4}/);
    if (!m) return;
    window.__soomgoBridgePendingCall = { phone: m[0], at: Date.now() };
  }, true);
}
return true;

};
SG["displayNameHelpers"] = function () {

function normalizeSoomgoDisplayNameLine(t) {
  if (!t) return '';
  return t.split('\n')[0].replace(/\s+/g, ' ').trim();
}
function isRejectedSoomgoDisplayNameLine(t) {
  if (!t) return true;
  if (/^(고객|익명|상대방)$/.test(t)) return true;
  if (t === '접속 중' || t.indexOf('채팅') >= 0 || t === '고객 요청' || t === '요청 상세') return true;
  if (t.indexOf('시간') >= 0 && t.indexOf('전') >= 0) return true;
  if (/청소업체/.test(t) && (/[•·]/.test(t) || /[시군구읍면]/.test(t))) return true;
  if (/^(이사\/입주|입주\/이사)/.test(t) && (/[•·]/.test(t) || /[시군구읍면]/.test(t))) return true;
  return false;
}
function isPlausibleRegion(line) {
  if (!line || line.length < 4 || line.length > 40) return false;
  return /[가-힣]+(?:시|군|구)/.test(line);
}
function isServiceOrMoveLine(line) {
  if (!line) return false;
  if (line.indexOf('청소업체') >= 0) return true;
  if (line.indexOf('이사') >= 0 && line.indexOf('입주') >= 0) return true;
  return false;
}
function isQuestionOrAnswerLine(line) {
  if (!line) return false;
  if (/[?？]/.test(line)) return true;
  if (/알려|선택해|입력해|원하시/.test(line)) return true;
  return false;
}
function trustSoomgoNameSlot(raw) {
  var t = normalizeSoomgoDisplayNameLine(raw);
  if (!t || t.length < 1 || t.length > 20) return '';
  if (isRejectedSoomgoDisplayNameLine(t)) return '';
  return t;
}
function isSoomgoNameFallbackLine(t) {
  t = normalizeSoomgoDisplayNameLine(t);
  var trusted = trustSoomgoNameSlot(t);
  if (!trusted) return false;
  if (isPlausibleRegion(trusted)) return false;
  if (isServiceOrMoveLine(trusted)) return false;
  if (isQuestionOrAnswerLine(trusted)) return false;
  return true;
}
function isSoomgoDisplayName(t) {
  return isSoomgoNameFallbackLine(t);
}
function pickSoomgoCustomerName(slotRaw, lines) {
  if (slotRaw != null && String(slotRaw).replace(/\s+/g, '').length > 0) {
    return trustSoomgoNameSlot(slotRaw) || null;
  }
  var arr = lines || [];
  for (var i = 0; i < arr.length; i++) {
    if (isSoomgoNameFallbackLine(arr[i])) return normalizeSoomgoDisplayNameLine(arr[i]);
  }
  return null;
}
function isName(t) {
  return isSoomgoDisplayName(t);
}
var SOOMGO_NAME_CAPTURE = "([\uAC00-\uD7A3A-Za-z\u4E00-\u9FFF][\uAC00-\uD7A3A-Za-z0-9\u4E00-\u9FFF\s\-'.·]{1,11})";

return { trustSoomgoNameSlot: trustSoomgoNameSlot, isSoomgoDisplayName: isSoomgoDisplayName };
};
