"""대화 목록을 넘길 때 겹침·끝·개수 제한. 기기는 건드리지 않는다."""
from __future__ import annotations

import unittest
import xml.etree.ElementTree as ET

from automation.chat_list import list_time_label, parse_list_rows
from automation.chat_list_scroll import (
    append_new_rows,
    clamp_chat_limit,
    has_more_after,
    list_swipe_points,
    page_ends_list,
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


if __name__ == '__main__':
    unittest.main()
