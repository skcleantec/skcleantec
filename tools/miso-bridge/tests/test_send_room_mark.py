"""보내기 중에는 이름·서비스·날짜가 같으면 같은 방이다."""
from __future__ import annotations

import unittest
import xml.etree.ElementTree as ET

from automation.chat_extract import open_room_chat_id, same_send_room, send_room_mark


ROOM = """<hierarchy>
  <node text="가*나" content-desc="" clickable="false" bounds="[140,80][320,140]"/>
  <node text="" content-desc="12월 9일(수), 견적 제출" clickable="true" bounds="[40,220][860,400]"/>
  <node text="이사청소/입주청소" content-desc="" clickable="false" bounds="[48,300][420,348]"/>
  <node text="메시지를 입력해주세요" content-desc="" resource-id="chat-composer-input" clickable="true" bounds="[40,1480][760,1560]"/>
</hierarchy>"""

ROOM_AFTER_TEXT = """<hierarchy>
  <node text="" content-desc="거주청소, 1월 2일" clickable="true" bounds="[40,450][700,620]"/>
  <node text="가*나" content-desc="" clickable="false" bounds="[140,80][320,140]"/>
  <node text="" content-desc="12월 9일(수), 견적 제출" clickable="true" bounds="[40,220][860,400]"/>
  <node text="이사청소/입주청소" content-desc="" clickable="false" bounds="[48,300][420,348]"/>
  <node text="메시지를 입력해주세요" content-desc="" resource-id="chat-composer-input" clickable="true" bounds="[40,1480][760,1560]"/>
</hierarchy>"""

OTHER_ROOM = """<hierarchy>
  <node text="다*라" content-desc="" clickable="false" bounds="[140,80][320,140]"/>
  <node text="" content-desc="12월 9일(수), 견적 제출" clickable="true" bounds="[40,220][860,400]"/>
  <node text="이사청소/입주청소" content-desc="" clickable="false" bounds="[48,300][420,348]"/>
  <node text="메시지를 입력해주세요" content-desc="" resource-id="chat-composer-input" clickable="true" bounds="[40,1480][760,1560]"/>
</hierarchy>"""

CHAT_LIST = """<hierarchy>
  <node text="가*나 고객" content-desc="입주청소 • 12월 9일" clickable="true" bounds="[0,200][800,360]"/>
  <node text="다*라 고객" content-desc="입주청소 • 12월 10일" clickable="true" bounds="[0,370][800,530]"/>
</hierarchy>"""


DATE_WITHOUT_WEEKDAY = ROOM.replace('12월 9일(수)', '12월 9일')
OTHER_DATE = ROOM.replace('12월 9일(수)', '1월 2일')


class SendRoomMarkTest(unittest.TestCase):
    def test_message_changes_chat_id_but_not_the_send_mark(self) -> None:
        before = ET.fromstring(ROOM)
        after = ET.fromstring(ROOM_AFTER_TEXT)
        mark = send_room_mark(before)
        self.assertEqual(mark, ('가*나', '이사청소/입주청소', '12월9일(수)'))
        self.assertNotEqual(open_room_chat_id(before), open_room_chat_id(after))
        self.assertTrue(same_send_room(mark, after))

    def test_weekday_wording_stays_the_same_day(self) -> None:
        mark = send_room_mark(ET.fromstring(ROOM))
        self.assertTrue(same_send_room(mark, ET.fromstring(DATE_WITHOUT_WEEKDAY)))
        self.assertFalse(same_send_room(mark, ET.fromstring(OTHER_DATE)))

    def test_other_room_or_list_stops(self) -> None:
        mark = send_room_mark(ET.fromstring(ROOM))
        self.assertFalse(same_send_room(mark, ET.fromstring(OTHER_ROOM)))
        self.assertFalse(same_send_room(mark, ET.fromstring(CHAT_LIST)))
        self.assertIsNone(send_room_mark(ET.fromstring(CHAT_LIST)))


if __name__ == '__main__':
    unittest.main()
