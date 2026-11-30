"""요청 정보 칸에 버튼 글자가 들어가지 않는지 확인한다."""
from __future__ import annotations

import unittest
import xml.etree.ElementTree as ET

from automation.chat_extract import (
    build_extract_payload,
    merge_order_detail,
    parse_order_detail,
    parse_order_nodes,
)


def _node(text: str, bounds: str, *, desc: str = '', clickable: str = 'false', rid: str = '') -> str:
    return (
        f'<node text="{text}" content-desc="{desc}" resource-id="{rid}" '
        f'clickable="{clickable}" bounds="{bounds}"/>'
    )


class OrderDetailTextTest(unittest.TestCase):
    def test_area_skips_buttons_and_keeps_number_note(self) -> None:
        detail = parse_order_detail(['평 수', '전화하기', '채팅하기', '24 (전용)', '서비스 타입', '이사청소'])
        self.assertEqual(detail['areaPyung'], '24 (전용)')
        self.assertEqual(detail['serviceTypeDetail'], '이사청소')

    def test_area_accepts_pyeong_and_sqm(self) -> None:
        self.assertEqual(parse_order_detail(['평 수', '33평'])['areaPyung'], '33평')
        self.assertEqual(parse_order_detail(['평 수', '84㎡'])['areaPyung'], '84㎡')
        self.assertEqual(parse_order_detail(['평 수', '33'])['areaPyung'], '33')

    def test_area_stays_empty_when_only_buttons(self) -> None:
        detail = parse_order_detail(['평 수', '전화하기', '채팅하기', '견적서 보기'])
        self.assertNotIn('areaPyung', detail)

    def test_area_does_not_take_the_next_field(self) -> None:
        detail = parse_order_detail(['평 수', '전화하기', '서비스 타입', '이사청소'])
        self.assertNotIn('areaPyung', detail)
        self.assertEqual(detail['serviceTypeDetail'], '이사청소')

    def test_room_and_bath_keep_counts_only(self) -> None:
        detail = parse_order_detail(
            ['방 개수', '채팅하기', '거실 + 방 2개', '욕실 개수', '전화하기', '2개']
        )
        self.assertEqual(detail['roomLayout'], '거실 + 방 2개')
        self.assertEqual(detail['bathroomCount'], '2개')
        empty = parse_order_detail(['욕실 개수', '견적서 보기'])
        self.assertNotIn('bathroomCount', empty)

    def test_other_fields_reject_buttons(self) -> None:
        detail = parse_order_detail(
            [
                '견적 금액',
                '견적서 보기',
                '견적 제출 일시',
                '전화하기',
                '6월 22일(월) 오후 4시 35분',
                '서비스 주소',
                '채팅하기',
                '강원도 원주시 중앙로 1',
                '서비스 타입',
                '통화하기',
            ]
        )
        self.assertNotIn('quoteAmount', detail)
        self.assertEqual(detail['quoteSubmittedAt'], '6월 22일(월) 오후 4시 35분')
        self.assertEqual(detail['serviceAddress'], '강원도 원주시 중앙로 1')
        self.assertNotIn('serviceTypeDetail', detail)
        kept = parse_order_detail(['견적 금액', '상담 후 결정'])
        self.assertEqual(kept['quoteAmount'], '상담 후 결정')


class OrderDetailNodeTest(unittest.TestCase):
    def test_reads_area_under_label_not_button_above(self) -> None:
        top = ET.fromstring(
            '<hierarchy>'
            + _node('견적 금액', '[40,758][200,806]')
            + _node('150,000원', '[40,814][280,862]')
            + _node('평 수', '[40,1544][200,1286]')
            + _node('전화하기', '[40,1352][200,1400]', clickable='true', rid='rfq-chat-button')
            + '</hierarchy>'
        )
        scrolled = ET.fromstring(
            '<hierarchy>'
            + _node('전화하기', '[40,254][200,302]', clickable='true')
            + _node('평 수', '[40,550][200,598]')
            + _node('24 (전용)', '[40,606][280,654]')
            + _node('서비스 타입', '[40,702][220,750]')
            + _node('이사청소', '[40,758][240,806]')
            + _node('방 개수', '[40,854][200,902]')
            + _node('거실 + 방 2개', '[40,910][360,958]')
            + _node('서비스 주소', '[40,1158][240,1206]')
            + _node('강원도 원주시 중앙로 1', '[40,1214][640,1262]')
            + _node('채팅하기', '[40,1400][240,1460]', clickable='true')
            + '</hierarchy>'
        )
        merged = merge_order_detail(parse_order_nodes(top), parse_order_nodes(scrolled))
        self.assertEqual(merged['areaPyung'], '24 (전용)')
        self.assertEqual(merged['quoteAmount'], '150,000원')
        self.assertEqual(merged['serviceTypeDetail'], '이사청소')
        self.assertEqual(merged['roomLayout'], '거실 + 방 2개')
        self.assertEqual(merged['serviceAddress'], '강원도 원주시 중앙로 1')
        self.assertNotIn('전화하기', merged.values())
        self.assertNotIn('채팅하기', merged.values())


class ExtractPayloadFilterTest(unittest.TestCase):
    def test_summary_drops_button_text(self) -> None:
        payload = build_extract_payload(
            chat_id='room',
            customer_name='가*나',
            header={'serviceType': '입주청소', 'serviceDate': '6월 30일(화)', 'priceHint': '￦10,000'},
            order_detail={
                'areaPyung': '전화하기',
                'serviceTypeDetail': '채팅하기',
                'roomLayout': '견적서 보기',
                'serviceAddress': '전화하기',
                'quoteAmount': '견적서 보기',
                'serviceDate': '전화하기',
            },
            phone=None,
            phone_available=False,
            phone_note=None,
            messages_preview=None,
        )
        self.assertNotIn('전화하기', payload['requestSummary'])
        self.assertNotIn('채팅하기', payload['requestSummary'])
        self.assertNotIn('견적서 보기', payload['requestSummary'])
        self.assertEqual(payload['requestSummary'], '입주청소')
        self.assertIsNone(payload['serviceAddress'])
        self.assertEqual(payload['quoteAmount'], '￦10,000')
        self.assertEqual(payload['scheduledAt'], '6월 30일(화)')
        self.assertNotIn('areaPyung', payload['orderDetail'])
        self.assertNotIn('serviceAddress', payload['orderDetail'])


if __name__ == '__main__':
    unittest.main()
