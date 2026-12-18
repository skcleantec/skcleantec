/* 숨고 채팅 목록 「👀 견적 읽음」 딱지 — 앱(SoomgoWebActivity)이 window.__cbSoomgoReadsApply(읽음 목록)으로 넣어 준다.
   목록: { "<채팅방 번호>": { handled: "상담 잡은 사람" | "" , ... } }
   숨고 화면은 다시 그려지므로 바뀔 때마다 다시 붙인다. 숨고 화면 내용은 건드리지 않고 딱지만 덧붙인다. */
(function () {
  if (window.__cbSoomgoReadsApply) return;
  var reads = {};
  var CLS = 'cb-sg-read';

  function style(el) {
    el.style.cssText = [
      'display:inline-block', 'margin-left:6px', 'padding:1px 7px', 'border-radius:999px',
      'background:#fef3c7', 'color:#92400e', 'border:1px solid #fcd34d',
      'font:700 11px/1.5 system-ui,-apple-system,sans-serif', 'white-space:nowrap',
      'vertical-align:middle', 'max-width:100%', 'overflow:hidden', 'text-overflow:ellipsis',
      // 세로 flex 칸 안에 들어가도 위아래로 늘어나지 않게 (숨고 모바일 목록에서 타원으로 깨지던 것)
      'align-self:flex-start', 'flex:none', 'height:auto', 'max-height:20px', 'box-sizing:border-box', 'width:auto',
    ].join(';');
  }

  function label(r) {
    var who = r && typeof r.handled === 'string' ? r.handled.trim() : '';
    return '👀 견적 읽음' + (who ? ' · ' + who + ' 상담 중' : '');
  }

  function roomOf(a) {
    var m = (a.getAttribute('href') || '').match(/\/pro\/chats\/(\d{4,12})/);
    return m ? m[1] : '';
  }

  function paint() {
    var anchors = document.querySelectorAll('a[href*="/pro/chats/"]');
    for (var i = 0; i < anchors.length; i++) {
      var a = anchors[i];
      var room = roomOf(a);
      var r = room && reads[room];
      var have = a.querySelector('.' + CLS);
      if (!r) {
        if (have) have.remove();
        continue;
      }
      var text = label(r);
      if (have) {
        if (have.textContent !== text) have.textContent = text;
        continue;
      }
      var chip = document.createElement('span');
      chip.className = CLS;
      style(chip);
      chip.textContent = text;
      // 이름 글자 바로 옆(같은 줄)에만 붙인다 — 이름 칸이 세로 칸이면 그 안이 아니라 이름 요소 뒤에
      var nameEl = a.querySelector('h4, h3, [class*="nickname"], [class*="user-name"]');
      if (nameEl && nameEl.children.length === 0) nameEl.appendChild(chip);
      else if (nameEl) nameEl.insertAdjacentElement('afterend', chip);
      else a.appendChild(chip);
    }
  }

  var queued = false;
  function schedule() {
    if (queued) return;
    queued = true;
    setTimeout(function () { queued = false; paint(); }, 250);
  }

  new MutationObserver(function (list) {
    for (var i = 0; i < list.length; i++) {
      var t = list[i].target;
      // 우리 딱지가 바뀐 것만이면 다시 그리지 않는다
      if (t && t.classList && t.classList.contains(CLS)) continue;
      schedule();
      return;
    }
  }).observe(document.documentElement, { childList: true, subtree: true });

  window.__cbSoomgoReadsApply = function (next) {
    reads = next && typeof next === 'object' ? next : {};
    paint();
  };
})();
