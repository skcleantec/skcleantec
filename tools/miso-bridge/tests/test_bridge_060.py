"""0.6.0 속도 기준, 목록 알림, 대화 읽기, 같은 이름 열기."""
from __future__ import annotations

import unittest
import xml.etree.ElementTree as ET

from automation.chat_extract import looks_like_live_call
from automation.chat_open import matching_chat_ids
from automation.chat_transcript import read_transcript
from automation.chat_watch import diff_alerts
from automation.phone_speed import speed_targets


class SpeedTargetTest(unittest.TestCase):
    def test_under_16gb_uses_two_cores(self) -> None:
        self.assertEqual(speed_targets(8 * 1024), (2, 3072))

    def test_16gb_uses_four_cores(self) -> None:
        self.assertEqual(speed_targets(16 * 1024), (4, 4096))


class WatchDiffTest(unittest.TestCase):
    def test_first_read_is_baseline_only(self) -> None:
        alerts, current = diff_alerts({}, [{'chatId': 'a', 'title': '가*나', 'preview': '안내', 'updatedAtLabel': '오후 1:00', 'unread': False}], first=True)
        self.assertEqual(alerts, [])
        self.assertIn('a', current)

    def test_new_id_and_changed_preview(self) -> None:
        previous = {'a': ('안내', '오후 1:00', False)}
        rows = [
            {'chatId': 'a', 'title': '가*나', 'preview': '새 안내', 'updatedAtLabel': '오후 1:00', 'unread': True},
            {'chatId': 'b', 'title': '다*라', 'preview': '처음', 'updatedAtLabel': '오후 2:00', 'unread': False},
        ]
        alerts, _current = diff_alerts(previous, rows, first=False)
        kinds = {row['chatId']: row['kind'] for row in alerts}
        self.assertEqual(kinds, {'a': 'new_message', 'b': 'new_chat'})


class TranscriptReadTest(unittest.TestCase):
    def test_photo_is_placeholder_and_sides_split(self) -> None:
        root = ET.fromstring(
            '''<hierarchy>
            <node text="안녕하세요" bounds="[40,400][300,480]" class="android.widget.TextView"/>
            <node text="" content-desc="사진" bounds="[560,520][820,760]" class="android.widget.ImageView"/>
            <node text="오후 3:02" bounds="[40,780][180,820]" class="android.widget.TextView"/>
            <node text="확인했습니다" bounds="[560,840][860,920]" class="android.widget.TextView"/>
            </hierarchy>'''
        )
        rows = read_transcript(root, width=900, height=1600)
        self.assertEqual(rows[0]['from'], 'customer')
        self.assertEqual(rows[1]['text'], '[사진]')
        self.assertEqual(rows[2]['from'], 'me')
        self.assertEqual(rows[2]['timeLabel'], '오후 3:02')
        self.assertTrue(all('고객' not in row['text'] for row in rows))


class OpenMatchTest(unittest.TestCase):
    def test_same_name_is_not_a_single_room(self) -> None:
        items = [
            {'chatId': '1', 'title': '가*나 고객', 'serviceSummary': '입주청소'},
            {'chatId': '2', 'title': '가*나 고객', 'serviceSummary': '입주청소'},
        ]
        self.assertEqual(len(matching_chat_ids(items, title='가*나 고객', service_summary='입주청소')), 2)

    def test_different_service_is_not_selected(self) -> None:
        items = [{'chatId': '1', 'title': '가*나 고객', 'serviceSummary': '이사청소'}]
        self.assertEqual(matching_chat_ids(items, title='가*나 고객', service_summary='입주청소'), [])


class LiveCallGuardTest(unittest.TestCase):
    def test_call_screen_is_recognized(self) -> None:
        root = ET.fromstring('<hierarchy><node text="통화 종료" bounds="[0,0][10,10]"/></hierarchy>')
        self.assertTrue(looks_like_live_call(root))
