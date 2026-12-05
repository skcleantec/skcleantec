"""마케터 앱(안드로이드) 숨고 창에서 쓰는 「닉네임으로 채팅방 찾기」 스크립트를 만든다.
PC 확장과 같은 규칙(parse.js 의 queryAliases·pickByAddress, 숨고 연동 프로그램의 fillSearch·findAllInRows)을 그대로 묶는다.
실행: python3 tools/soomgo-extension/scripts/build_app_find_room.py
"""
import pathlib
import re

root = pathlib.Path(__file__).resolve().parents[1]
ext = root / "extension"
out = root.parents[1] / "apps/telecrm-android/app/src/main/assets/soomgo/find-room.js"

parse = (ext / "parse.js").read_text(encoding="utf-8")
gen = (ext / "soomgo-scripts.gen.js").read_text(encoding="utf-8")


def pick(name: str) -> str:
    start = gen.index(f'SG["{name}"] = function')
    end = gen.index("\n};", start) + 3
    return gen[start:end]


driver = r"""
window.__cbFindRoom = function (nick, name, addr) {
  window.__cbFindRoomResult = null;
  var aliases = SGP.queryAliases(nick, name);
  if (!aliases.length) { window.__cbFindRoomResult = { ok: false, error: '닉네임이 너무 짧아 찾을 수 없어요.' }; return; }
  var q = nick || name;
  var tries = 0;
  var lastErr = null;
  function poll(r) {
    var res = SG.findAllInRows(aliases);
    var items = (res && res.ok && res.items ? res.items : []).filter(function (x) { return x && x.chatId; });
    if (items.length) {
      var pick = SGP.pickByAddress(items, addr);
      if (!pick) {
        var ex = items.filter(function (x) { return x.match === 'exact'; });
        if (ex.length === 1) pick = ex[0];
      }
      if (pick) { window.__cbFindRoomResult = { ok: true, chatId: String(pick.chatId) }; return; }
      lastErr = addr
        ? '「' + q + '」 이름은 ' + items.length + '건 찾았지만 저장된 주소와 맞는 채팅방이 없어요. 목록에서 골라 주세요.'
        : '「' + q + '」 같은 이름 채팅방이 ' + items.length + '건이에요. 목록에서 골라 주세요.';
    }
    if (r < 14) { setTimeout(function () { poll(r + 1); }, 550); return; }
    window.__cbFindRoomResult = { ok: false, error: lastErr || '「' + q + '」 채팅방을 찾지 못했어요.' };
  }
  function fill() {
    var f = SG.fillSearch(q);
    if (!f || !f.ok) {
      if (++tries < 20) { setTimeout(fill, 400); return; }
      window.__cbFindRoomResult = { ok: false, error: '숨고 채팅 목록 검색칸을 찾지 못했어요.' };
      return;
    }
    setTimeout(function () { poll(0); }, 900);
  }
  fill();
};
"""

body = (
    "/* 자동 생성 — tools/soomgo-extension/scripts/build_app_find_room.py. 직접 고치지 말 것 */\n"
    "(function(){\n"
    + parse
    + "\nvar SG = {};\n"
    + pick("fillSearch")
    + "\n"
    + pick("findAllInRows")
    + "\n"
    + driver
    + "\n})();\n"
)
out.parent.mkdir(parents=True, exist_ok=True)
out.write_text(body, encoding="utf-8")
print(out, len(body))
