"""열린 채팅을 위로 올리며 읽는다. 입력칸은 건드리지 않고, 사진은 「[사진]」만 남긴다."""
from __future__ import annotations

import time
from typing import Any

from automation.adb_client import shell
from automation.chat_list import is_automation_active
from automation.chat_list_scroll import _screen_size
from automation.uiautomator import dump_ui, parse_bounds, press_back

_PHOTO = '[사진]'
_MAX_SWIPES = 12


def read_transcript(root, *, max_messages: int = 80, width: int = 900, height: int = 1600) -> list[dict[str, str]]:
    messages: list[dict[str, str]] = []
    pending_time = ''
    for node in root.iter('node'):
        bounds = parse_bounds(node.get('bounds') or '')
        if not bounds:
            continue
        x1, y1, x2, y2 = bounds
        if y1 > int(height * 0.86):
            continue
        text = (node.get('text') or '').strip()
        desc = (node.get('content-desc') or '').strip()
        kind = node.get('class') or ''
        label = text or desc
        if _is_time_label(label):
            pending_time = label
            continue
        if 'Image' in kind or '사진' in desc or '사진' in text:
            body = _PHOTO
        elif text and not _is_chrome(text):
            body = text[:500]
        else:
            continue
        sender = 'customer' if ((x1 + x2) / 2) < width * 0.55 else 'me'
        messages.append({'from': sender, 'text': body, 'timeLabel': pending_time})
        pending_time = ''
    return messages[:max_messages]


def _is_time_label(label: str) -> bool:
    if not label or len(label) > 16:
        return False
    return label[:2] in ('오전', '오후') or (label.endswith('일') and '월' in label[:4])


def _is_chrome(text: str) -> bool:
    return text in ('메시지를 입력해주세요', '보내기', '전송') or '채팅하기' in text


def extract_transcript(*, chat_id: str, max_messages: int = 80) -> dict[str, Any]:
    from automation.chat_list import open_chat_by_id

    limit = max(1, min(200, int(max_messages or 80)))
    if is_automation_active():
        return {'ok': False, 'error': '다른 작업을 끝내고 다시 시도해 주세요.', 'code': 'PHONE_BUSY', 'chatId': chat_id}
    serial = _serial()
    open_chat_by_id(serial, chat_id)
    collected: list[dict[str, str]] = []
    seen: set[tuple[str, str]] = set()
    truncated = False
    for swipe in range(_MAX_SWIPES + 1):
        root = dump_ui(serial, 'miso-transcript')
        width, height = _screen_size(serial)
        page = read_transcript(root, max_messages=limit, width=width, height=height)
        fresh = []
        for row in page:
            key = (row['from'], row['text'])
            if key in seen:
                continue
            seen.add(key)
            fresh.append(row)
        collected = fresh + collected
        if len(collected) >= limit:
            truncated = True
            collected = collected[:limit]
            break
        if swipe == _MAX_SWIPES or not fresh and swipe:
            break
        _scroll_older(serial)
        time.sleep(0.25)
    press_back(serial, 1)
    return {'ok': True, 'chatId': chat_id, 'messages': collected, 'truncated': truncated}


def _serial() -> str | None:
    from automation.emulator_launcher import our_emulator_serial

    return our_emulator_serial()


def _scroll_older(serial: str | None) -> None:
    """위쪽 글을 보려면 손가락을 아래로 내린다. 길게 누르지 않도록 짧게 이동한다."""
    width, height = _screen_size(serial)
    x = max(1, width // 2)
    shell(
        serial,
        f'input swipe {x} {int(height * 0.32)} {x} {int(height * 0.72)} 280',
        timeout=8,
    )
