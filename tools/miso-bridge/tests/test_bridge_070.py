"""0.7.0 지금 화면, 창 위치. 고객 글은 넣지 않는다."""
from __future__ import annotations

import unittest
import xml.etree.ElementTree as ET

from automation.chat_send import _find_add_button, _find_attach_button, _find_photo_tile
from automation.room_watch import read_room
from automation.window_layout import player_window_rect

ROOM_XML = """<hierarchy>
  <node text="가*나" content-desc="" resource-id="chat-header-title" clickable="false" bounds="[140,80][320,140]"/>
  <node text="" content-desc="11월 2일(금), 견적 제출, 입주청소" clickable="true" bounds="[40,200][860,360]"/>
  <node text="메시지를 입력해주세요" content-desc="" resource-id="chat-composer-input" clickable="true" bounds="[40,1480][760,1560]"/>
</hierarchy>"""


class WindowLayoutTest(unittest.TestCase):
    def test_height_matches_work_area_and_width_keeps_phone_ratio(self) -> None:
        rect = player_window_rect(
            {'availLeft': 0, 'availTop': 12, 'availWidth': 1920, 'availHeight': 1600, 'crmWidth': 800},
            side_menu_px=46,
        )
        self.assertEqual(rect['y'], 12)
        self.assertEqual(rect['x'], 800)
        self.assertEqual(rect['height'], 1600)
        self.assertEqual(rect['width'], 900 + 46)

    def test_soomgo_left_wins(self) -> None:
        rect = player_window_rect({'availLeft': 0, 'crmWidth': 100, 'soomgoLeft': 640, 'availHeight': 800})
        self.assertEqual(rect['x'], 640)


class RoomReadTest(unittest.TestCase):
    def test_header_becomes_chat_room(self) -> None:
        snap = read_room(ET.fromstring(ROOM_XML))
        self.assertEqual(snap['pageMode'], 'chat_room')
        self.assertEqual(snap['title'], '가*나')
        self.assertTrue(snap['chatId'])
        self.assertIn('입주청소', snap['serviceSummary'] or '')


class ImagePickerTest(unittest.TestCase):
    def test_image_button_has_no_label(self) -> None:
        root = ET.fromstring(
            '''<hierarchy>
            <node text="메시지를 입력해주세요" resource-id="chat-composer-input" clickable="true" bounds="[94,1501][800,1577]"/>
            <node text="" content-desc="" resource-id="com.miso:id/chat-image-button" clickable="true" bounds="[0,1501][94,1589]"/>
            </hierarchy>'''
        )
        button = _find_attach_button(root)
        self.assertIsNotNone(button)
        self.assertTrue(button.resource_id.endswith('chat-image-button'))

    def test_add_button_is_the_send(self) -> None:
        root = ET.fromstring(
            '''<hierarchy>
            <node text="" resource-id="com.miso:id/button_add" clickable="true" bounds="[700,1400][880,1520]"/>
            </hierarchy>'''
        )
        button = _find_add_button(root)
        self.assertIsNotNone(button)
        self.assertTrue(button.resource_id.endswith('button_add'))

    def test_picker_cell_is_not_a_chat_photo(self) -> None:
        chat = ET.fromstring(
            '''<hierarchy>
            <node text="메시지를 입력해주세요" resource-id="chat-composer-input" clickable="true" bounds="[94,1501][800,1577]"/>
            <node class="android.widget.ImageView" clickable="false" bounds="[40,400][300,660]"/>
            </hierarchy>'''
        )
        self.assertIsNone(_find_photo_tile(chat))
        picker = ET.fromstring(
            '''<hierarchy>
            <node resource-id="picker_tab_recyclerview" bounds="[0,310][900,1600]">
              <node class="android.widget.FrameLayout" clickable="true" bounds="[0,422][220,642]"/>
            </node>
            </hierarchy>'''
        )
        self.assertEqual(_find_photo_tile(picker), (0, 422, 220, 642))
        labeled = ET.fromstring(
            '''<hierarchy>
            <node resource-id="picker_tab_recyclerview" bounds="[0,310][900,1600]">
              <node class="android.widget.FrameLayout" text="카메라" clickable="true" bounds="[0,422][220,642]"/>
              <node class="android.widget.FrameLayout" clickable="true" content-desc="최근 항목" bounds="[230,422][450,642]"/>
            </node>
            </hierarchy>'''
        )
        self.assertEqual(_find_photo_tile(labeled), (230, 422, 450, 642))
