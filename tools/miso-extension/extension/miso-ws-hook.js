/**
 * 미소 채팅(센드버드)이 화면에 실시간으로 알려 주는 「메시지가 왔다」 신호를 옆에서 같이 듣는다(읽기만 — 아무것도 보내지 않는다).
 * 방에 들어가지 않아도 새 글의 내용을 바로 알 수 있다. 들은 것은 window.postMessage 로 미소 연동(miso-agent)에 넘긴다.
 *
 * 고객 번호: 고객이 보낸 글은 보낸 사람 아이디가 「Customer_고객번호」다.
 *            우리가 보낸 글은 방 주소(channel_url)로 찾는다 — 고객 글에서 본 방 주소, 없으면 목록 줄에서 읽는다.
 */
(function () {
  if (window.__cbMisoWsHook) return;
  window.__cbMisoWsHook = 1;
  var seen = {};
  var roomOf = {}; // channel_url → 고객 번호
  var fileKey = ''; // 사진 주소 뒤에 붙는 열람 꼬리표(미소가 사진마다 똑같이 붙인다)

  /** 사진 열람 꼬리표를 배운다 — 화면에 이미 떠 있는 사진 주소에서 */
  function learnFileKey() {
    if (fileKey) return fileKey;
    try {
      var imgs = document.querySelectorAll('img');
      for (var i = 0; i < imgs.length && !fileKey; i++) {
        var m = /sendbird\.com\/[^?]+\?(?:.*&)?auth=([^&]+)/.exec(imgs[i].currentSrc || imgs[i].src || '');
        if (m) fileKey = m[1];
      }
    } catch (e) {
      /* 넘어간다 */
    }
    return fileKey;
  }
  /** 사진 메시지의 사진 주소들(꼬리표를 붙여 관제에서 바로 보이게). 꼬리표를 모르면 빈 목록 — 방에 들어가 읽는다 */
  function fileUrls(j) {
    var list = Array.isArray(j.files) && j.files.length ? j.files : [{ url: j.url, file_type: j.type, require_auth: j.require_auth }];
    var out = [];
    for (var i = 0; i < list.length && out.length < 10; i++) {
      var f = list[i] || {};
      var u = String(f.url || '');
      if (!/^https:\/\/[a-z0-9.-]*sendbird\.com\//i.test(u)) continue;
      if (!/^image\//i.test(String(f.file_type || f.type || ''))) continue;
      if (f.require_auth !== false && u.indexOf('auth=') < 0) {
        var k = learnFileKey();
        if (!k) return [];
        u += (u.indexOf('?') < 0 ? '?' : '&') + 'auth=' + k;
      }
      if (u.length <= 600) out.push(u);
    }
    return out;
  }

  /** 채팅 목록 줄(리액트)에서 방 주소 ↔ 고객 번호를 배운다 */
  function learnFromList() {
    try {
      var labels = document.querySelectorAll('label');
      for (var i = 0; i < labels.length; i++) {
        var m = /\((\d{5,})\)/.exec(labels[i].textContent || '');
        if (!m) continue;
        var key = Object.keys(labels[i]).find(function (k) { return k.indexOf('__reactFiber') === 0; });
        var f = key ? labels[i][key] : null;
        for (var d = 0; d < 8 && f; d++) {
          var p = f.memoizedProps;
          var ch = p && p.channel;
          var url = ch && (ch._url || ch.url);
          if (url) {
            roomOf[String(url)] = m[1];
            break;
          }
          f = f.return;
        }
      }
    } catch (e) {
      /* 화면 모양이 바뀌어도 미소는 그대로 돈다 */
    }
  }

  function onMsg(ev) {
    try {
      var raw = ev && ev.data;
      if (typeof raw !== 'string' || raw.length > 200000) return;
      var cmd = raw.slice(0, 4);
      if (cmd === 'LOGI') {
        // 접속할 때 한 번 오는 신호 — 사진 열람 꼬리표가 들어 있다
        try {
          var lg = JSON.parse(raw.slice(4));
          if (lg && typeof lg.ekey === 'string' && lg.ekey) fileKey = encodeURIComponent(lg.ekey);
        } catch (e2) {
          /* 넘어간다 */
        }
        return;
      }
      if (cmd !== 'MESG' && cmd !== 'FILE') return;
      var j = JSON.parse(raw.slice(4));
      if (!j || j.msg_id == null || !j.channel_url || !j.user) return;
      var id = String(j.msg_id);
      if (seen[id]) return;
      seen[id] = 1;
      var uid = String(j.user.guest_id || j.user.user_id || '');
      var cm = /^Customer_(\d{3,})$/.exec(uid);
      var from = cm ? 'c' : 'p';
      var url = String(j.channel_url);
      if (cm) roomOf[url] = cm[1];
      if (!roomOf[url]) learnFromList();
      var customerId = roomOf[url] || null;
      if (!customerId) return; // 어느 고객 방인지 모르면 넘어간다(목록을 다시 볼 때 읽힌다)
      var text = cmd === 'MESG'
        ? String(j.message || '').split('\n').map(function (x) { return x.replace(/\s+$/, ''); }).join('\n').replace(/\n{3,}/g, '\n\n').trim().slice(0, 3000)
        : '';
      window.postMessage(
        {
          __cbMisoWs: {
            id: id,
            customerId: customerId,
            from: from,
            name: cm && j.user.name ? String(j.user.name).slice(0, 40) : null,
            text: text,
            kind: cmd === 'MESG' ? 'TEXT' : 'FILE',
            images: cmd === 'FILE' ? fileUrls(j) : [],
            at: Number(j.ts) || Date.now(),
          },
        },
        location.origin,
      );
    } catch (e) {
      /* 모르는 모양의 신호는 넘어간다 */
    }
  }

  function attach(ws) {
    try {
      if (!ws || ws.__cbHooked) return;
      ws.__cbHooked = 1;
      if (String(ws.url || '').indexOf('sendbird.com') < 0) return;
      ws.addEventListener('message', onMsg);
    } catch (e) {
      /* 못 붙여도 미소 화면은 그대로 돈다 */
    }
  }
  try {
    // 이미 열려 있는 연결 — 미소가 다음에 무엇이든 보낼 때(몇 초마다 보내는 확인 포함) 붙는다
    var send = WebSocket.prototype.send;
    WebSocket.prototype.send = function () {
      attach(this);
      return send.apply(this, arguments);
    };
    // 앞으로 열리는 연결 — 열리자마자 붙는다
    var Native = window.WebSocket;
    window.WebSocket = new Proxy(Native, {
      construct: function (target, args) {
        var ws = new target(...args);
        attach(ws);
        return ws;
      },
    });
  } catch (e) {
    /* 훅을 못 걸어도 미소 화면은 그대로 돈다 */
  }
})();
