/**
 * 숨고가 화면에 실시간으로 알려 주는 「채팅 메시지가 왔다」 신호를 옆에서 같이 듣는다(읽기만 — 아무것도 보내지 않는다).
 * 채팅 목록의 「안 읽음」 표시와 달리, 상담사가 그 방을 보고 있거나 먼저 읽어도 빠지지 않는다.
 * 들은 것은 window.__cbWsMsgs 에 쌓아 두고, 확장이 거둬 간다.
 */
(function () {
  if (window.__cbWsHook) return;
  window.__cbWsHook = 1;
  var Q = (window.__cbWsMsgs = window.__cbWsMsgs || []);
  var seen = {};
  // 숨고 목록 화면이 보이는 방마다 「이 고객이 지금 접속 중인가」를 묻고 받는 답(isActiveChannel) — 고객번호별로 마지막 답만 둔다(읽기만, 우리가 묻지는 않는다)
  var P = (window.__cbWsPresence = window.__cbWsPresence || {});
  function onMsg(ev) {
    try {
      var raw = ev && ev.data;
      if (typeof raw !== 'string' || raw.length > 200000) return;
      if (raw.indexOf('isActiveChannel') >= 0) {
        var pj = JSON.parse(raw);
        var pd = pj && pj.data;
        if (pd && pd.type === 'isActiveChannel' && typeof pd.channel === 'string') {
          var um = pd.channel.match(/userid-(\d+)/);
          if (um) P[um[1]] = { active: pd.isActive === true, at: Date.now() };
        }
        return;
      }
      if (raw.indexOf('chatData') < 0) return;
      var j = JSON.parse(raw);
      if (!j || !j.data || j.data.type !== 'chatMessage') return;
      var c = j.data.chatData;
      if (!c || !c.chat || c.chat.id == null || c.id == null) return;
      var id = String(c.id);
      if (seen[id]) return;
      seen[id] = 1;
      var role = c.sender && c.sender.role;
      var from = role === 'customer' ? 'c' : role === 'provider' ? 'p' : 's';
      var cust = from === 'c' ? c.sender : c.receiver;
      var text = String(c.message || '')
        .split('\n')
        .map(function (x) { return x.trim(); })
        .filter(Boolean)
        .join('\n')
        .slice(0, 3000);
      Q.push({
        id: id,
        chatId: String(c.chat.id),
        from: from,
        name: cust && cust.name ? String(cust.name).slice(0, 40) : null,
        text: text,
        kind: String(c.type || ''),
        files: Array.isArray(c.files) ? c.files.length : c.file ? 1 : 0,
        at: Date.parse(c.created_at) || Date.now(),
      });
      if (Q.length > 300) Q.splice(0, Q.length - 300);
      window.postMessage({ __cbSoomgoPage: 'chat' }, location.origin);
    } catch (e) {
      /* 모르는 모양의 신호는 넘어간다 */
    }
  }
  function attach(ws) {
    try {
      if (!ws || ws.__cbHooked) return;
      ws.__cbHooked = 1;
      if (String(ws.url || '').indexOf('soomgo') < 0) return;
      ws.addEventListener('message', onMsg);
    } catch (e) {
      /* 못 붙여도 숨고 화면은 그대로 돈다 */
    }
  }
  try {
    // 이미 열려 있는 연결 — 숨고가 다음에 무엇이든 보낼 때(몇 초마다 보내는 응답 포함) 붙는다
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
    /* 붙이지 못하면 예전 방식(목록의 안 읽음 표시)만 쓴다 */
  }
})();
