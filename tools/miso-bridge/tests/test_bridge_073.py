"""0.7.3 열린 방만 읽기, 다른 화면이면 멈춤, 감시는 쉬고, 고객 메시지만 알린다."""
from __future__ import annotations

import unittest
import xml.etree.ElementTree as ET

from automation.chat_extract import other_screen_than, room_service_summary
from automation.chat_list import remember_list_rows, summary_matching_room
from automation.chat_open import already_in_requested_room
from automation.chat_watch import diff_alerts, is_outgoing_preview, remember_outgoing, watch_should_read
from automation.room_watch import read_room


DATE_ONLY_ROOM = """<hierarchy>
  <node text="가*나" content-desc="" resource-id="chat-header-title" clickable="false" bounds="[140,80][320,140]"/>
  <node text="" content-desc="12월 9일(수), 견적 제출" clickable="true" bounds="[40,220][860,400]"/>
  <node text="이사청소/입주청소" content-desc="" clickable="false" bounds="[48,300][420,348]"/>
  <node text="메시지를 입력해주세요" content-desc="" resource-id="chat-composer-input" clickable="true" bounds="[40,1480][760,1560]"/>
</hierarchy>"""


class OpenRoomSummaryTest(unittest.TestCase):
    def test_service_kind_is_kept_with_the_date(self) -> None:
        root = ET.fromstring(DATE_ONLY_ROOM)
        summary = room_service_summary(root)
        self.assertIn('이사청소/입주청소', summary)
        self.assertIn('12월9일', summary)
        snap = read_room(root)
        self.assertEqual(snap['pageMode'], 'chat_room')
        self.assertIn('이사청소/입주청소', snap['serviceSummary'] or '')

    def test_remembered_list_summary_fills_a_date_only_header(self) -> None:
        remember_list_rows(
            [{'chatId': 'abc', 'title': '가*나 고객', 'serviceSummary': '이사청소/입주청소 12월9일(수)'}]
        )
        self.assertIn('이사청소', summary_matching_room('가*나', '12월9일(수)'))


class OtherRoomStopTest(unittest.TestCase):
    def test_list_or_other_name_stops(self) -> None:
        self.assertTrue(other_screen_than('가*나', page_mode='chat_list', current_name='', on_detail=False))
        self.assertTrue(other_screen_than('가*나', page_mode='chat_room', current_name='다*라', on_detail=False))
        self.assertFalse(other_screen_than('가*나', page_mode='chat_room', current_name='가*나', on_detail=False))
        self.assertFalse(other_screen_than('가*나', page_mode='other', current_name='', on_detail=True))
        self.assertTrue(other_screen_than('가*나', page_mode='chat_list', current_name='', on_detail=True))


class OpenVisibleRoomTest(unittest.TestCase):
    def test_same_room_does_not_need_the_list(self) -> None:
        self.assertTrue(already_in_requested_room('header', 'header', set()))
        self.assertTrue(already_in_requested_room('other', 'list-id', {'list-id'}))
        self.assertFalse(already_in_requested_room('other', 'list-id', {'list-id', 'second'}))


class WatchPauseTest(unittest.TestCase):
    def test_room_other_app_and_pause_are_skipped(self) -> None:
        self.assertFalse(watch_should_read(paused=True, automation=False, foreground_miso=True, page_mode='chat_list'))
        self.assertFalse(watch_should_read(paused=False, automation=True, foreground_miso=True, page_mode='chat_list'))
        self.assertFalse(watch_should_read(paused=False, automation=False, foreground_miso=False, page_mode='chat_list'))
        self.assertFalse(watch_should_read(paused=False, automation=False, foreground_miso=True, page_mode='chat_room'))
        self.assertTrue(watch_should_read(paused=False, automation=False, foreground_miso=True, page_mode='chat_list'))


class CustomerAlertTest(unittest.TestCase):
    def test_unread_count_alerts_and_our_phrase_does_not(self) -> None:
        remember_outgoing('⭐고객님 서비스당일 안내')
        previous = {'a': ('이전', '오후 1:00', 0), 'b': ('⭐고객님 서비스당일 안내', '오후 1:00', 0)}
        rows = [
            {'chatId': 'a', 'title': '가*나', 'preview': '이전', 'updatedAtLabel': '오후 1:05', 'unreadCount': 2},
            {'chatId': 'b', 'title': '다*라', 'preview': '⭐고객님 서비스당일 안내', 'updatedAtLabel': '오후 1:06', 'unreadCount': 0},
            {'chatId': 'c', 'title': '마*바', 'preview': '처음', 'updatedAtLabel': '오후 1:07', 'unreadCount': 0},
        ]
        alerts, _current = diff_alerts(previous, rows, first=False)
        self.assertEqual([row['chatId'] for row in alerts], ['a'])
        self.assertTrue(is_outgoing_preview('⭐고객님 서비스당일 안내'))

    def test_preview_change_without_unread_is_not_an_alert(self) -> None:
        previous = {'a': ('이전', '오후 1:00', 0)}
        rows = [{'chatId': 'a', 'title': '가*나', 'preview': '다른 문구', 'updatedAtLabel': '오후 1:05', 'unreadCount': 0}]
        alerts, _current = diff_alerts(previous, rows, first=False)
        self.assertEqual(alerts, [])
