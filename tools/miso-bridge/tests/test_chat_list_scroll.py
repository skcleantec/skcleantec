"""대화 목록을 넘길 때 겹침·끝·개수 제한. 기기는 건드리지 않는다."""
from __future__ import annotations

import unittest
import xml.etree.ElementTree as ET

from automation.chat_list import is_profile_mark, list_time_label, parse_list_rows, stable_chat_id
from automation.chat_list_scroll import (
    append_new_rows,
    clamp_chat_limit,
    has_more_after,
    list_swipe_points,
    note_seen_page,
    page_ends_list,
    reset_screen_memory,
    screen_index_for,
)


def _row(chat_id: str) -> dict:
    return {'chatId': chat_id}


class ScrollCollectTest(unittest.TestCase):
    def test_overlap_is_dropped_and_order_stays(self) -> None:
        collected: list[dict] = []
        self.assertEqual(append_new_rows(collected, [_row('a'), _row('b')]), 2)
        added = append_new_rows(collected, [_row('b'), _row('c'), _row('a')])
        self.assertEqual(added, 1)
        self.assertEqual([row['chatId'] for row in collected], ['a', 'b', 'c'])

    def test_end_when_a_scrolled_page_adds_nothing(self) -> None:
        self.assertFalse(page_ends_list(4, scrolled=False))
        self.assertFalse(page_ends_list(1, scrolled=True))
        self.assertTrue(page_ends_list(0, scrolled=True))
        self.assertFalse(page_ends_list(0, scrolled=True, page_changed=False, stalls=0))
        self.assertFalse(page_ends_list(0, scrolled=True, page_changed=False, stalls=1))
        self.assertTrue(page_ends_list(0, scrolled=True, page_changed=False, stalls=2))
        self.assertFalse(has_more_after(reached_end=True))
        self.assertTrue(has_more_after(reached_end=False))

    def test_limit_cuts_from_the_top(self) -> None:
        collected: list[dict] = []
        append_new_rows(collected, [_row(str(i)) for i in range(10)])
        limited = collected[: clamp_chat_limit(3)]
        self.assertEqual([row['chatId'] for row in limited], ['0', '1', '2'])
        self.assertEqual(clamp_chat_limit(None), 30)
        self.assertEqual(clamp_chat_limit(''), 30)
        self.assertEqual(clamp_chat_limit('nope'), 30)
        self.assertEqual(clamp_chat_limit(0), 1)
        self.assertEqual(clamp_chat_limit(200), 200)
        self.assertEqual(clamp_chat_limit(500), 200)

    def test_swipe_stays_vertical(self) -> None:
        x, start_y, end_y = list_swipe_points(900, 1600, toward='older')
        self.assertEqual(x, 450)
        self.assertGreater(start_y, end_y)
        self.assertGreaterEqual(start_y - end_y, int(1600 * 0.55))
        x_up, up_start, up_end = list_swipe_points(900, 1600, toward='newer')
        self.assertEqual(x_up, x)
        self.assertLess(up_start, up_end)


class TimeLabelTest(unittest.TestCase):
    def test_clock_and_date_labels(self) -> None:
        self.assertEqual(
            list_time_label(['가*나 고객', '오후 3:02', '견적 제출 • 입주청소 11월 2일']),
            '오후 3:02',
        )
        self.assertEqual(
            list_time_label(['가*나 고객', '11월 27일', '안내 문구', '상담 중 ∙ 입주청소 12월 1일']),
            '11월 27일',
        )

    def test_row_keeps_visible_time_label(self) -> None:
        root = ET.fromstring(
            '<hierarchy><node text="" clickable="true" bounds="[0,360][900,552]" '
            'content-desc="가, 가*나 고객, 11월 27일, 안내 문구, 견적 제출 ∙ 입주청소 12월 1일"/>'
            '</hierarchy>'
        )
        rows = parse_list_rows(root)
        self.assertEqual(rows[0]['updatedAtLabel'], '11월 27일')
        self.assertEqual(rows[0]['title'], '가*나 고객')
        self.assertEqual(rows[0]['preview'], '안내 문구')
        self.assertNotEqual(rows[0]['preview'], '가')


class BoundsRowTest(unittest.TestCase):
    def test_profile_mark_is_the_small_left_letter(self) -> None:
        self.assertTrue(is_profile_mark('가', '[65,409][110,471]', '[0,400][900,632]'))
        self.assertFalse(is_profile_mark('가*나 고객', '[176,400][724,432]', '[0,400][900,632]'))
        self.assertFalse(is_profile_mark('3', '[800,400][848,448]', '[0,400][900,632]'))

    def test_boxes_split_name_time_message_and_status(self) -> None:
        root = ET.fromstring(
            '<hierarchy><node clickable="true" bounds="[0,400][900,632]" '
            'content-desc="가, 가*나 고객, 오후 3:02, 첫 줄 안내, 둘째 줄 안내, 견적 제출 · 이사청소/입주청소 11월 30일(월)">'
            '<node text="가" bounds="[65,409][110,471]" clickable="false"/>'
            '<node text="가*나 고객" bounds="[176,400][724,432]" clickable="false"/>'
            '<node text="오후 3:02" bounds="[740,400][868,428]" clickable="false"/>'
            '<node text="첫 줄 안내" bounds="[176,440][852,480]" clickable="false"/>'
            '<node text="둘째 줄 안내" bounds="[176,484][852,524]" clickable="false"/>'
            '<node text="견적 제출 · 이사청소/입주청소 11월 30일(월)" bounds="[176,536][868,568]" clickable="false"/>'
            '</node></hierarchy>'
        )
        rows = parse_list_rows(root)
        self.assertEqual(len(rows), 1)
        row = rows[0]
        self.assertEqual(row['title'], '가*나 고객')
        self.assertEqual(row['updatedAtLabel'], '오후 3:02')
        self.assertEqual(row['preview'], '첫 줄 안내 둘째 줄 안내')
        self.assertEqual(row['statusLabel'], '견적 제출')
        self.assertEqual(row['rawStatusText'], '견적 제출 · 이사청소/입주청소 11월 30일(월)')
        self.assertEqual(row['chatId'], stable_chat_id(row['title'], row['serviceSummary']))
        self.assertLessEqual(len(row['preview']), 120)

    def test_message_with_customer_word_stays_preview(self) -> None:
        root = ET.fromstring(
            '<hierarchy><node clickable="true" bounds="[0,400][900,632]" '
            'content-desc="가, 가*나 고객, 오후 3:02, 고객 글 · 메모, 견적 제출 · 입주청소 12월 1일">'
            '<node text="가" bounds="[65,409][110,471]" clickable="false"/>'
            '<node text="가*나 고객" bounds="[176,400][724,432]" clickable="false"/>'
            '<node text="오후 3:02" bounds="[740,400][868,428]" clickable="false"/>'
            '<node text="고객 글 · 메모" bounds="[176,460][852,520]" clickable="false"/>'
            '<node text="견적 제출 · 입주청소 12월 1일" bounds="[176,536][868,568]" clickable="false"/>'
            '</node></hierarchy>'
        )
        row = parse_list_rows(root)[0]
        self.assertEqual(row['title'], '가*나 고객')
        self.assertEqual(row['preview'], '고객 글 · 메모')
        self.assertEqual(row['statusLabel'], '견적 제출')


class ScreenMemoryTest(unittest.TestCase):
    def test_first_screen_wins_when_a_row_repeats(self) -> None:
        reset_screen_memory()
        note_seen_page([{'chatId': 'a'}, {'chatId': 'b'}], 0)
        note_seen_page([{'chatId': 'b'}, {'chatId': 'c'}], 3)
        self.assertEqual(screen_index_for('a'), 0)
        self.assertEqual(screen_index_for('b'), 0)
        self.assertEqual(screen_index_for('c'), 3)
        self.assertIsNone(screen_index_for('missing'))
        reset_screen_memory()


if __name__ == '__main__':
    unittest.main()
