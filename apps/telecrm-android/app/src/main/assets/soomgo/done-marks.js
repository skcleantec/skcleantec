/* 숨고 채팅 목록 「✓ 상담완료」 딱지 — 앱(SoomgoWebActivity)이 넣어 준다.
   window.__cbSoomgoListRows()  → 보이는 목록 줄 [{chatId, nickname}] (JSON 글)
   window.__cbSoomgoDoneApply([채팅방 번호…]) → 그 줄에 딱지를 붙인다(숨고 화면 내용은 건드리지 않는다) */
(function () {
  if (window.__cbSoomgoDoneApply) return;
  var done = {};
  var CLS = 'cb-sg-done';

  function roomOf(a) {
    var m = (a.getAttribute('href') || '').match(/\/pro\/chats\/(\d{4,12})/);
    return m ? m[1] : '';
  }
  function nameOf(a) {
    var el = a.querySelector('h4, h3, [class*="nickname"], [class*="user-name"]');
    if (!el) return '';
    var t = '';
    for (var i = 0; i < el.childNodes.length; i++) {
      var n = el.childNodes[i];
      if (n.nodeType === 3) t += n.textContent;
      else if (!(n.classList && (n.classList.contains(CLS) || n.classList.contains('cb-sg-read')))) t += n.textContent;
    }
    return t.replace(/\s+/g, ' ').trim();
  }
  function rows() {
    var out = [];
    var seen = {};
    var anchors = document.querySelectorAll('a[href*="/pro/chats/"]');
    for (var i = 0; i < anchors.length && out.length < 60; i++) {
      var a = anchors[i];
      var id = roomOf(a);
      if (!id || seen[id]) continue;
      if (a.getBoundingClientRect().height < 40) continue;
      var nick = nameOf(a);
      if (nick.length < 2) continue;
      seen[id] = 1;
      out.push({ chatId: id, nickname: nick });
    }
    return out;
  }
  function paint() {
    var anchors = document.querySelectorAll('a[href*="/pro/chats/"]');
    for (var i = 0; i < anchors.length; i++) {
      var a = anchors[i];
      var id = roomOf(a);
      var have = a.querySelector('.' + CLS);
      if (!id || !done[id]) {
        if (have) have.remove();
        continue;
      }
      if (have) continue;
      var chip = document.createElement('span');
      chip.className = CLS;
      chip.style.cssText = 'display:inline-block;margin-left:6px;padding:1px 7px;border-radius:999px;background:#e2e8f0;color:#334155;border:1px solid #94a3b8;font:700 11px/1.5 system-ui,-apple-system,sans-serif;white-space:nowrap;vertical-align:middle';
      chip.textContent = '✓ 상담완료';
      var nameEl = a.querySelector('h4, h3, [class*="nickname"], [class*="user-name"]');
      (nameEl || a).appendChild(chip);
    }
  }
  var queued = false;
  new MutationObserver(function (list) {
    for (var i = 0; i < list.length; i++) {
      var t = list[i].target;
      if (t && t.classList && t.classList.contains(CLS)) continue;
      if (queued) return;
      queued = true;
      setTimeout(function () { queued = false; paint(); }, 250);
      return;
    }
  }).observe(document.documentElement, { childList: true, subtree: true });

  window.__cbSoomgoListRows = function () { return JSON.stringify(rows()); };
  window.__cbSoomgoDoneApply = function (ids) {
    done = {};
    (ids || []).forEach(function (id) { done[String(id)] = 1; });
    paint();
  };
})();
