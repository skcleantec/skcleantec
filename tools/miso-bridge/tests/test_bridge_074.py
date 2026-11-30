"""0.7.4 첫 화면의 기존 방은 알리지 않고, 방 안이면 보내지 않으며, 없는 행은 열지 않는다."""
from __future__ import annotations

import time
import unittest

from automation.chat_watch import (
    _lock,
    absorb_visible_rooms,
    alerts_from_notifications,
    diff_alerts,
    list_is_idle,
    pick_first_screen_row,
)


class SeenRoomTest(unittest.TestCase):
    def test_first_screen_is_remembered_without_an_alert(self) -> None:
        rows = [{'chatId': 'old', 'title': '가*나', 'serviceSummary': '입주청소 12월9일(수)'}]
        alerts, seen, seeded = absorb_visible_rooms(set(), False, rows)
        self.assertEqual(alerts, [])
        self.assertTrue(seeded)
        self.assertEqual(seen, {'old'})

    def test_a_new_room_is_alerted_once(self) -> None:
        rows = [
            {'chatId': 'old', 'title': '가*나', 'serviceSummary': '입주청소'},
            {'chatId': 'new', 'title': '다*라', 'serviceSummary': '이사청소 12월1일(화)'},
        ]
        alerts, seen, seeded = absorb_visible_rooms({'old'}, True, rows)
        self.assertEqual([row['kind'] for row in alerts], ['new_room'])
        self.assertEqual(alerts[0]['chatId'], 'new')
        self.assertTrue(alerts[0]['alertId'])
        self.assertIn('이사청소', alerts[0]['serviceSummary'])
        again, _seen, _seeded = absorb_visible_rooms(seen, seeded, rows)
        self.assertEqual(again, [])


class IdleAndOpenTest(unittest.TestCase):
    def test_room_is_not_idle(self) -> None:
        self.assertFalse(list_is_idle(page_mode='chat_room', automation=False))
        self.assertFalse(list_is_idle(page_mode='chat_list', automation=True))
        self.assertTrue(list_is_idle(page_mode='chat_list', automation=False))

    def test_missing_row_and_same_name_are_not_opened(self) -> None:
        rows = [
            {'chatId': 'a', 'title': '가*나 고객'},
            {'chatId': 'b', 'title': '가*나 고객'},
        ]
        code, row = pick_first_screen_row(rows, chat_id='a', title='가*나 고객')
        self.assertEqual(code, 'SAME_NAME')
        self.assertIsNone(row)
        code, row = pick_first_screen_row([{'chatId': 'a', 'title': '가*나 고객'}], chat_id='missing', title='다*라')
        self.assertEqual(code, 'NOT_ON_FIRST_SCREEN')
        self.assertIsNone(row)


class WatchLockTest(unittest.TestCase):
    def test_reply_check_does_not_take_the_watch_lock_again(self) -> None:
        started = time.perf_counter()
        with _lock:
            alerts, _current = diff_alerts(
                {'a': ('이전', '오후 1:00', 0)},
                [{'chatId': 'a', 'title': '가*나', 'preview': '고객 글', 'updatedAtLabel': '오후 1:05', 'unreadCount': 1}],
                first=False,
                outgoing=set(),
            )
        self.assertLess(time.perf_counter() - started, 1.0)
        self.assertEqual(alerts[0]['kind'], 'reply')


class NotificationMarkTest(unittest.TestCase):
    def test_only_a_confirmed_phrase_becomes_an_alert(self) -> None:
        records = [
            {'key': '1', 'title': '미소', 'text': '새 요청이 도착했습니다'},
            {'key': '2', 'title': '미소', 'text': '이벤트를 확인해 주세요'},
        ]
        alerts = alerts_from_notifications(records, set())
        self.assertEqual([row['kind'] for row in alerts], ['new_room'])
        self.assertEqual(alerts_from_notifications(records, {'1'}), [])
