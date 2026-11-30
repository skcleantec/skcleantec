"""화면 읽기 실패는 다시 시도하고, 6.2611.1 화면은 목록 오류로 구분한다."""
from __future__ import annotations

import unittest
import xml.etree.ElementTree as ET
from pathlib import Path

import automation.uiautomator as ui
from automation.chat_extract import is_chat_detail
from automation.chat_list import parse_list_rows
from automation.screen_match import (
    chat_load_error_message,
    dismiss_light_notices,
    find_chat_tab,
)
from automation.uiautomator import ScreenReadError

FIXTURE = Path(__file__).resolve().parent / 'fixtures' / 'chat-screen-6.2611.1.xml'

LIST_ROW_XML = """<?xml version="1.0" encoding="utf-8"?>
<hierarchy rotation="0">
  <node text="" content-desc="가, 가*나 고객, 11월 1일 10:00, 안내 문구, 기한 만료 • 입주청소 11월 2일"
        clickable="true" bounds="[0,500][1080,700]" class="android.view.ViewGroup" />
</hierarchy>
"""


class DumpRetryTest(unittest.TestCase):
    def setUp(self) -> None:
        self._sleeps: list[float] = []
        ui.time.sleep = lambda seconds: self._sleeps.append(seconds)  # type: ignore[method-assign]
        ui.release_uiautomator = lambda serial: None  # type: ignore[method-assign]

    def test_failed_dump_retries_then_screen_read_failed(self) -> None:
        calls = {'n': 0}

        def shell_result(serial, command, timeout=30.0):
            calls['n'] += 1
            return 0, 'ERROR: could not get idle state.', ''

        ui.shell_result = shell_result  # type: ignore[method-assign]
        with self.assertRaises(ScreenReadError) as caught:
            ui.dump_ui('emulator-5554', 'miso-test')
        self.assertEqual(caught.exception.code, 'SCREEN_READ_FAILED')
        self.assertIn('화면을 읽지 못했습니다', str(caught.exception))
        self.assertEqual(calls['n'], 2)
        self.assertEqual(self._sleeps.count(0.4), 1)

    def test_second_dump_is_used(self) -> None:
        calls = {'n': 0}

        def shell_result(serial, command, timeout=30.0):
            calls['n'] += 1
            if calls['n'] == 1:
                return 0, 'ERROR: could not get idle state.', ''
            return 0, 'UI hierchary dumped to: /sdcard/miso-test.xml', ''

        def pull_file(serial, remote, local):
            local.write_text(
                '<?xml version="1.0"?><hierarchy><node text="대화" /></hierarchy>',
                encoding='utf-8',
            )

        ui.shell_result = shell_result  # type: ignore[method-assign]
        ui.pull_file = pull_file  # type: ignore[method-assign]
        root = ui.dump_ui('emulator-5554', 'miso-test')
        self.assertEqual(calls['n'], 2)
        self.assertEqual(root.find('node').get('text'), '대화')


class ChatScreenFixtureTest(unittest.TestCase):
    def setUp(self) -> None:
        self.root = ET.parse(FIXTURE).getroot()

    def test_chat_tab_is_the_clickable_badge_label(self) -> None:
        tab = find_chat_tab(self.root)
        self.assertIsNotNone(tab)
        assert tab is not None
        self.assertTrue(tab.clickable)
        self.assertIn('대화하기', tab.content_desc)
        self.assertNotEqual(tab.text, '대화하기')

    def test_error_phrase_inside_a_chat_card_is_not_a_screen_error(self) -> None:
        root = ET.fromstring(
            '<hierarchy>'
            '<node text="" clickable="true" bounds="[0,360][900,552]" '
            'content-desc="가, 가*나 고객, 오전 10:00, 잠시 후 다시 시도, 견적 제출 ∙ 이사청소/입주청소 12월 11일(금)"/>'
            '</hierarchy>'
        )
        self.assertIsNone(chat_load_error_message(root))
        rows = parse_list_rows(root)
        self.assertEqual(len(rows), 1)
        self.assertEqual(rows[0]['title'], '가*나 고객')
        self.assertEqual(rows[0]['preview'], '잠시 후 다시 시도')
        self.assertEqual(rows[0]['statusLabel'], '견적 제출')
        self.assertIn('이사청소/입주청소', rows[0]['serviceSummary'])
        self.assertIn('12월11일', rows[0]['serviceSummary'])
        message = chat_load_error_message(self.root)
        self.assertIsNotNone(message)
        assert message is not None
        self.assertIn('문제가 발생했습니다', message)
        self.assertEqual(parse_list_rows(self.root), [])
        self.assertFalse(is_chat_detail(self.root))

    def test_close_button_is_tapped_and_payment_is_not(self) -> None:
        tapped: list[str] = []

        def tap_node(serial, node):
            tapped.append(node.text or node.content_desc)

        import automation.screen_match as screen

        screen.tap_node = tap_node  # type: ignore[method-assign]
        notice = ET.fromstring(
            '<hierarchy><node text="닫기" content-desc="" clickable="true" bounds="[10,10][80,40]"/></hierarchy>'
        )
        self.assertTrue(screen.dismiss_light_notices(None, notice))
        self.assertEqual(tapped, ['닫기'])
        payment = ET.fromstring(
            '<hierarchy>'
            '<node text="결제하기" content-desc="" clickable="true" bounds="[10,10][80,40]"/>'
            '<node text="확인" content-desc="" clickable="true" bounds="[10,50][80,90]"/>'
            '</hierarchy>'
        )
        self.assertFalse(screen.dismiss_light_notices(None, payment))
        self.assertEqual(tapped, ['닫기'])

    def test_placeholder_list_row_parses_without_a_real_name(self) -> None:
        root = ET.fromstring(LIST_ROW_XML)
        rows = parse_list_rows(root)
        self.assertEqual(len(rows), 1)
        self.assertIn('고객', rows[0]['title'])
        self.assertEqual(rows[0]['statusLabel'], '기한 만료')
        self.assertNotIn('010', rows[0]['rawContentDesc'])


class PartnerConsoleEntryTest(unittest.TestCase):
    def test_catalog_home_opens_partner_scheme_and_skips_start(self) -> None:
        from automation import chat_list

        catalog = ET.fromstring(
            '<hierarchy>'
            '<node text="" content-desc="AI 홈" clickable="true" resource-id="tab-ai-home" bounds="[0,1500][200,1580]"/>'
            '<node text="" content-desc="마이페이지" clickable="true" resource-id="tab-my-page" bounds="[600,1500][880,1580]"/>'
            '<node text="시작하기" content-desc="시작하기" clickable="true" resource-id="my-page-start-button" bounds="[40,400][860,512]"/>'
            '</hierarchy>'
        )
        partner = ET.fromstring(
            '<hierarchy>'
            '<node text="" content-desc="30, 대화하기" clickable="true" resource-id="tab-chat" bounds="[600,1500][880,1580]"/>'
            '</hierarchy>'
        )
        commands: list[str] = []
        taps: list[str] = []
        ui.shell = lambda serial, command, timeout=30: commands.append(command)  # type: ignore[method-assign]
        ui.time.sleep = lambda seconds: None  # type: ignore[method-assign]
        chat_list.dump_ui = lambda serial, tag: partner  # type: ignore[method-assign]
        chat_list.tap_node = lambda serial, node: taps.append(node.content_desc or node.text)  # type: ignore[method-assign]

        root, blocked = chat_list._settle_screen('serial', catalog, 't')

        self.assertIsNone(blocked)
        self.assertTrue(any('miso-partner://' in command for command in commands))
        self.assertEqual(taps, [])
        self.assertIsNotNone(find_chat_tab(root))


class RoomMatchTest(unittest.TestCase):
    def test_same_customer_matches_when_header_has_no_service_type(self) -> None:
        from automation.chat_extract import (
            open_room_chat_id,
            parse_header_summary,
            room_matches_requested_chat,
        )
        from automation.chat_list import stable_chat_id

        target = stable_chat_id('가*나 고객', '입주청소 11월2일')
        root = ET.fromstring(
            '<hierarchy>'
            '<node text="가*나" content-desc="" bounds="[40,80][200,130]" clickable="false"/>'
            '<node text="" content-desc="11월 2일(금), 견적 제출, ￦10,000, 기타" '
            'bounds="[40,200][860,360]" clickable="true"/>'
            '</hierarchy>'
        )
        header = parse_header_summary('11월 2일(금), 견적 제출, ￦10,000, 기타')
        self.assertEqual(header['serviceType'], '')
        self.assertIn('11월', header['serviceDate'])
        self.assertTrue(header['priceHint'])
        self.assertNotEqual(open_room_chat_id(root), target)
        self.assertTrue(room_matches_requested_chat(root, target, {'title': '가*나 고객'}))
        self.assertFalse(room_matches_requested_chat(root, target, {'title': '다*라 고객'}))

    def test_detail_back_does_not_tap_call(self) -> None:
        from automation.chat_extract import _tap_detail_back

        tapped: list[tuple[int, int]] = []
        import automation.chat_extract as extract

        extract.tap = lambda serial, x, y: tapped.append((x, y))  # type: ignore[method-assign]
        root = ET.fromstring(
            '<hierarchy>'
            '<node text="" content-desc="" resource-id="back-button" clickable="true" bounds="[16,96][88,168]"/>'
            '<node text="전화하기" content-desc="" clickable="true" bounds="[700,1400][880,1500]"/>'
            '</hierarchy>'
        )
        _tap_detail_back(None, root)
        self.assertEqual(tapped, [(52, 132)])


ROOM_XML = """<?xml version="1.0" encoding="utf-8"?>
<hierarchy>
  <node text="가*나" content-desc="" resource-id="chat-header-title" clickable="false" bounds="[140,80][320,140]"/>
  <node text="" content-desc="11월 2일(금), 견적 제출, 입주청소" clickable="true" bounds="[40,200][860,360]"/>
  <node text="{composer}" content-desc="" resource-id="chat-composer-input" clickable="true" bounds="[40,1480][760,1560]"/>
</hierarchy>
"""

OTHER_TAB_XML = """<?xml version="1.0" encoding="utf-8"?>
<hierarchy>
  <node text="" content-desc="내 일정" resource-id="tab-my-jobs" clickable="true" bounds="[0,1500][180,1580]"/>
  <node text="" content-desc="대화하기" resource-id="tab-chat" clickable="true" bounds="[540,1500][720,1580]"/>
</hierarchy>
"""

CUSTOMER_XML = """<?xml version="1.0" encoding="utf-8"?>
<hierarchy>
  <node text="" content-desc="AI 홈" resource-id="tab-ai-home" clickable="true" bounds="[0,1500][220,1580]"/>
  <node text="" content-desc="마이페이지" resource-id="tab-my-page" clickable="true" bounds="[660,1500][880,1580]"/>
</hierarchy>
"""


class ScreenKindTest(unittest.TestCase):
    def test_classifies_list_room_other_tab_and_customer(self) -> None:
        from automation.chat_list import classify_miso_screen, composer_draft_text

        self.assertEqual(classify_miso_screen(ET.fromstring(LIST_ROW_XML)), 'chat_list')
        empty = ET.fromstring(ROOM_XML.format(composer='메시지를 입력해주세요'))
        self.assertEqual(classify_miso_screen(empty), 'chat_room')
        self.assertEqual(composer_draft_text(empty), '')
        draft = ET.fromstring(ROOM_XML.format(composer='남겨 둔 글'))
        self.assertEqual(classify_miso_screen(draft), 'chat_room')
        self.assertEqual(composer_draft_text(draft), '남겨 둔 글')
        self.assertEqual(classify_miso_screen(ET.fromstring(OTHER_TAB_XML)), 'other_tab')
        self.assertEqual(classify_miso_screen(ET.fromstring(CUSTOMER_XML)), 'customer')
        self.assertEqual(classify_miso_screen(ET.fromstring('<hierarchy/>')), 'unknown')

    def test_open_room_is_not_reported_as_the_list(self) -> None:
        from automation.chat_list import classify_miso_screen
        from automation.room_watch import publish_room, room_view

        root = ET.fromstring(
            '<hierarchy>'
            '<node text="" content-desc="가, 가*나 고객, 11월 2일, 기한 만료 • 입주청소" '
            'clickable="true" bounds="[40,200][860,360]"/>'
            '<node text="메시지를 입력해주세요" content-desc="" resource-id="chat-composer-input" '
            'clickable="true" bounds="[40,1480][760,1560]"/>'
            '</hierarchy>'
        )
        self.assertEqual(classify_miso_screen(root), 'chat_room')
        publish_room(root)
        self.assertEqual(room_view()['pageMode'], 'chat_room')

    def test_draft_text_does_not_leave_the_room(self) -> None:
        from automation import chat_list

        moved: list[str] = []
        chat_list.press_back = lambda serial, times=1: moved.append('back')  # type: ignore[method-assign]
        chat_list.tap_node = lambda serial, node: moved.append('tap')  # type: ignore[method-assign]
        root = ET.fromstring(ROOM_XML.format(composer='남겨 둔 글'))
        _same, error = chat_list._exit_open_chat_room('serial', root)
        self.assertEqual(error, chat_list.DRAFT_IN_CHAT_MESSAGE)
        self.assertEqual(moved, [])

    def test_empty_composer_backs_out_once(self) -> None:
        from automation import chat_list

        moved: list[str] = []
        chat_list.press_back = lambda serial, times=1: moved.append('back')  # type: ignore[method-assign]
        chat_list.time.sleep = lambda seconds: None  # type: ignore[method-assign]
        chat_list.dump_ui = lambda serial, tag: ET.fromstring(LIST_ROW_XML)  # type: ignore[method-assign]
        root = ET.fromstring(ROOM_XML.format(composer='메시지를 입력해주세요'))
        landed, error = chat_list._exit_open_chat_room('serial', root)
        self.assertIsNone(error)
        self.assertEqual(moved, ['back'])
        self.assertEqual(chat_list.classify_miso_screen(landed), 'chat_list')
