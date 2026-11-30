"""보내기 전에 입력칸을 다시 읽고, 윈도우 클립보드는 쓰지 않는다."""
from __future__ import annotations

import unittest
import xml.etree.ElementTree as ET

import automation.chat_send as chat_send
import automation.text_input as text_input


def _composer(text: str) -> ET.Element:
    return ET.fromstring(
        '<hierarchy>'
        f'<node text="{text}" content-desc="" resource-id="chat-composer-input" '
        'clickable="true" bounds="[40,1400][760,1500]"/>'
        '</hierarchy>'
    )


class OutgoingTextTest(unittest.TestCase):
    def test_trim_and_newlines_and_emoji(self) -> None:
        self.assertTrue(text_input.outgoing_matches('  가나다\r\n라 🙂  ', '가나다\n라 🙂'))
        self.assertFalse(text_input.outgoing_matches('가나다', '다른 글'))


class ClipboardFreeInputTest(unittest.TestCase):
    def setUp(self) -> None:
        self._shell = text_input.shell
        self._run_adb = text_input.run_adb

    def tearDown(self) -> None:
        text_input.shell = self._shell  # type: ignore[method-assign]
        text_input.run_adb = self._run_adb  # type: ignore[method-assign]

    def test_commit_does_not_call_clipboard(self) -> None:
        commands: list[str] = []

        def shell(serial, command, timeout=30.0):
            commands.append(command)
            return ''

        text_input.shell = shell  # type: ignore[method-assign]
        text_input.run_adb = lambda args, timeout=30: (0, '', '')  # type: ignore[method-assign]
        text_input.commit_text('serial', '한글\n둘째 줄 🙂')
        blob = '\n'.join(commands).lower()
        self.assertNotIn('clipboard', blob)
        self.assertNotIn('279', blob)
        self.assertNotIn('keyevent', blob)
        self.assertTrue(any('ADB_INPUT_B64' in command for command in commands))
        self.assertTrue(any('ADB_CLEAR_TEXT' in command for command in commands))
        self.assertFalse(hasattr(text_input, 'set_clipboard'))
        self.assertFalse(hasattr(text_input, 'paste_clipboard'))
        self.assertFalse(hasattr(text_input, 'type_into_field'))


class MismatchDoesNotSendTest(unittest.TestCase):
    def setUp(self) -> None:
        self._saved = {
            'prepare': text_input.prepare_adb_keyboard,
            'restore': text_input.restore_ime,
            'commit': text_input.commit_text,
            'clear': text_input.clear_focused_input,
            'dump': chat_send.dump_ui,
            'tap': chat_send.tap_node,
            'send': chat_send.find_send_button,
            'enter': chat_send.shell_enter,
            'sleep': chat_send.time.sleep,
        }

    def tearDown(self) -> None:
        text_input.prepare_adb_keyboard = self._saved['prepare']  # type: ignore[method-assign]
        text_input.restore_ime = self._saved['restore']  # type: ignore[method-assign]
        text_input.commit_text = self._saved['commit']  # type: ignore[method-assign]
        text_input.clear_focused_input = self._saved['clear']  # type: ignore[method-assign]
        chat_send.dump_ui = self._saved['dump']  # type: ignore[method-assign]
        chat_send.tap_node = self._saved['tap']  # type: ignore[method-assign]
        chat_send.find_send_button = self._saved['send']  # type: ignore[method-assign]
        chat_send.shell_enter = self._saved['enter']  # type: ignore[method-assign]
        chat_send.time.sleep = self._saved['sleep']  # type: ignore[method-assign]

    def test_different_composer_is_cleared_and_not_sent(self) -> None:
        sent: list[str] = []
        cleared: list[bool] = []
        restored: list[str] = []
        dumps = [
            _composer('메시지를 입력해주세요'),
            _composer('다른 글'),
            _composer('메시지를 입력해주세요'),
        ]

        text_input.prepare_adb_keyboard = lambda serial: 'old-ime'  # type: ignore[method-assign]
        text_input.restore_ime = lambda serial, previous: restored.append(previous)  # type: ignore[method-assign]
        text_input.commit_text = lambda serial, text: None  # type: ignore[method-assign]
        text_input.clear_focused_input = lambda serial: cleared.append(True)  # type: ignore[method-assign]
        chat_send.dump_ui = lambda serial, tag: dumps.pop(0)  # type: ignore[method-assign]
        chat_send.tap_node = lambda serial, node: sent.append('tap')  # type: ignore[method-assign]
        chat_send.find_send_button = lambda root: sent.append('send')  # type: ignore[method-assign]
        chat_send.shell_enter = lambda serial: sent.append('enter')  # type: ignore[method-assign]
        chat_send.time.sleep = lambda seconds: None  # type: ignore[method-assign]

        result = chat_send._deliver_text(
            'serial',
            _composer('메시지를 입력해주세요'),
            '[시험] 0.7.7 글 한 줄',
            '',
        )
        self.assertEqual(result['code'], 'TEXT_MISMATCH')
        self.assertNotIn('[시험]', result['error'])
        self.assertNotIn('다른 글', result['error'])
        self.assertEqual(cleared, [True])
        self.assertEqual(restored, ['old-ime'])
        self.assertNotIn('send', sent)
        self.assertNotIn('enter', sent)


class PhotoCountTest(unittest.TestCase):
    def test_one_selected_photo_is_one_and_two_is_two(self) -> None:
        one = ET.fromstring(
            '<hierarchy>'
            '<node text="1장" content-desc="선택됨" class="android.widget.ImageView" '
            'checked="true" bounds="[0,0][10,10]"/>'
            '</hierarchy>'
        )
        two = ET.fromstring(
            '<hierarchy>'
            '<node text="" content-desc="선택됨" class="android.widget.ImageView" checked="true" bounds="[0,0][10,10]"/>'
            '<node text="" content-desc="선택됨" class="android.widget.ImageView" checked="true" bounds="[20,0][30,10]"/>'
            '</hierarchy>'
        )
        none = ET.fromstring('<hierarchy><node text="카메라" class="android.widget.TextView" bounds="[0,0][10,10]"/></hierarchy>')
        self.assertEqual(chat_send.selected_photo_count(one), 1)
        self.assertEqual(chat_send.selected_photo_count(two), 2)
        self.assertEqual(chat_send.selected_photo_count(none), 0)
