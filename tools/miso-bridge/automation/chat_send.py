"""Send a chat message in Miso partner app."""
from __future__ import annotations

import logging
import time
from typing import Any

logger = logging.getLogger('miso-bridge')

from automation.adb_client import first_online_emulator
from automation.chat_extract import (
    is_chat_detail,
    open_room_chat_id,
    room_mark_difference,
    send_room_mark,
)
from automation.chat_list import (
    _adb_lock,
    _now_iso,
)
from automation.uiautomator import (
    ScreenReadError,
    collect_nodes,
    dump_ui,
    find_clickable_by_desc_contains,
    tap_node,
)


def find_message_input(root):
    for n in collect_nodes(root):
        blob = f'{n.text} {n.content_desc}'.strip()
        if any(word in blob for word in ('메시지', '메세지')) and ('입력' in blob or '입력해' in blob):
            return n
    for n in collect_nodes(root):
        if n.text in ('메시지를 입력해주세요', '메세지를 입력해주세요', '메시지 입력'):
            return n
    return None


def find_send_button(root):
    for n in collect_nodes(root):
        if not n.clickable:
            continue
        blob = f'{n.text} {n.content_desc}'.strip().lower()
        if blob in ('send', '보내기', '전송') or n.content_desc == 'send':
            return n
    return find_clickable_by_desc_contains(root, 'send')


def _mark_on_screen(serial: str | None, mark: tuple[str, str, str]) -> str | None:
    """한 번 어긋나면 화면이 잠잠해진 뒤 다시 본다. 같으면 None."""
    reason = 'not-room'
    for attempt in range(2):
        if attempt:
            time.sleep(0.6)
        root = dump_ui(serial, 'miso-send-room')
        reason = room_mark_difference(mark, root)
        if reason is None:
            return None
    return reason


def _ensure_mark(serial: str | None, mark: tuple[str, str, str], root) -> str | None:
    reason = room_mark_difference(mark, root)
    if reason is None:
        return None
    return _mark_on_screen(serial, mark)


def _same_open_room(requested: str, current: str, root) -> bool:
    """목록 번호와 머리글 번호가 달라도, 그 이름 방이 하나면 같은 방으로 본다."""
    if requested and requested == current:
        return True
    from automation.chat_extract import parse_customer_name
    from automation.chat_list import list_ids_for_name

    ids = list_ids_for_name(parse_customer_name(root))
    return bool(requested) and requested in ids and len(ids) == 1


def _current_room(serial: str | None):
    """지금 화면이 채팅방이면 그 루트와 구분값을 준다. 다른 방은 열지 않는다."""
    root = dump_ui(serial, 'miso-current-room')
    if not is_chat_detail(root):
        return None, '', {
            'ok': False,
            'error': '미소 채팅방을 먼저 여세요.',
            'code': 'NOT_IN_ROOM',
        }
    current = open_room_chat_id(root)
    return root, current, None


def send_chat_message(
    *,
    message: str,
    chat_id: str | None = None,
    room_mark: tuple[str, str, str] | None = None,
) -> dict[str, Any]:
    from automation.chat_watch import pause_watch

    pause_watch(30)
    try:
        return _send_chat_message(message=message, chat_id=chat_id, room_mark=room_mark)
    finally:
        pause_watch(10)


def _send_chat_message(
    *,
    message: str,
    chat_id: str | None = None,
    room_mark: tuple[str, str, str] | None = None,
) -> dict[str, Any]:
    text = message.strip()
    if not text:
        return {'ok': False, 'error': 'message 필드가 필요합니다.', 'code': 'BAD_REQUEST'}
    target = (chat_id or '').strip()

    with _adb_lock:
        device = first_online_emulator()
        if not device:
            return {
                'ok': False,
                'error': '에뮬레이터(adb)가 연결되지 않았습니다.',
                'code': 'BRIDGE_NOT_READY',
            }

        serial = device.serial
        try:
            chat_root, current, blocked = _current_room(serial)
        except ScreenReadError as e:
            return {'ok': False, 'error': str(e), 'code': e.code}
        except RuntimeError as e:
            return {'ok': False, 'error': str(e), 'code': 'UI_CHANGED'}
        if blocked:
            logger.info('text refused %s', blocked.get('code'))
            return blocked
        if room_mark is not None:
            difference = _ensure_mark(serial, room_mark, chat_root)
            if difference:
                logger.info('text refused ROOM_MISMATCH %s', difference)
                return {
                    'ok': False,
                    'error': '지금 열린 방이 아닙니다.',
                    'code': 'ROOM_MISMATCH',
                    'chatId': current or None,
                }
        elif target and not _same_open_room(target, current, chat_root):
            logger.info('text refused ROOM_MISMATCH')
            return {
                'ok': False,
                'error': '지금 열린 방이 아닙니다.',
                'code': 'ROOM_MISMATCH',
                'chatId': current or None,
            }
        if room_mark is None:
            room_mark = send_room_mark(chat_root)

        root = chat_root
        target = current
        sent = _deliver_text(serial, root, text, target, room_mark=room_mark)
        if sent.get('ok'):
            logger.info('text ok')
        return sent


def _deliver_text(
    serial: str | None,
    root,
    text: str,
    target: str,
    *,
    room_mark: tuple[str, str, str] | None = None,
) -> dict[str, Any]:
        input_node = find_message_input(root)
        if not input_node:
            root = dump_ui(serial, 'miso-send-check')
            input_node = find_message_input(root)
        if not input_node:
            logger.info('text refused UI_CHANGED')
            return {
                'ok': False,
                'error': '채팅 입력창을 찾지 못했습니다. 채팅방 화면인지 확인해 주세요.',
                'code': 'UI_CHANGED',
            }

        from automation.chat_list import composer_draft_text
        from automation.room_watch import publish_room
        from automation.text_input import (
            clear_focused_input,
            commit_text,
            outgoing_matches,
            prepare_adb_keyboard,
            restore_ime,
        )

        previous_ime = ''
        try:
            try:
                previous_ime = prepare_adb_keyboard(serial or '')
            except RuntimeError:
                logger.info('text refused UI_CHANGED')
                return {
                    'ok': False,
                    'error': '글을 입력하지 못했습니다.',
                    'code': 'UI_CHANGED',
                }
            tap_node(serial, input_node)
            time.sleep(0.4)
            confirm = dump_ui(serial, 'miso-send-precheck')
            if room_mark is not None:
                difference = _ensure_mark(serial, room_mark, confirm)
                if difference:
                    logger.info('text refused ROOM_MISMATCH %s', difference)
                    return {
                        'ok': False,
                        'error': '지금 열린 방이 아닙니다.',
                        'code': 'ROOM_MISMATCH',
                        'chatId': open_room_chat_id(confirm) or None,
                    }
            else:
                confirmed = open_room_chat_id(confirm)
                if target and confirmed and confirmed != target:
                    logger.info('text refused ROOM_MISMATCH')
                    return {
                        'ok': False,
                        'error': '지금 열린 방이 아닙니다.',
                        'code': 'ROOM_MISMATCH',
                        'chatId': confirmed,
                    }
            try:
                commit_text(serial or '', text)
            except RuntimeError:
                logger.info('text refused UI_CHANGED')
                return {
                    'ok': False,
                    'error': '글을 입력하지 못했습니다.',
                    'code': 'UI_CHANGED',
                }
            time.sleep(0.4)

            root = dump_ui(serial, 'miso-send-ready')
            if not outgoing_matches(text, composer_draft_text(root)):
                try:
                    clear_focused_input(serial or '')
                except RuntimeError:
                    pass
                logger.info('text refused mismatch')
                try:
                    publish_room(dump_ui(serial, 'miso-send-cleared'))
                except Exception:
                    publish_room(root)
                return {
                    'ok': False,
                    'error': '입력칸의 글이 보내려는 글과 다릅니다.',
                    'code': 'TEXT_MISMATCH',
                }
            send_btn = find_send_button(root)
            if send_btn:
                tap_node(serial, send_btn)
            else:
                shell_enter(serial)
            time.sleep(0.8)

            after = dump_ui(serial, 'miso-send-after')
            publish_room(after)
            if room_mark is not None:
                difference = _ensure_mark(serial, room_mark, after)
                if difference:
                    logger.info('text refused ROOM_MISMATCH %s', difference)
                    return {
                        'ok': False,
                        'error': '지금 열린 방이 아닙니다.',
                        'code': 'ROOM_MISMATCH',
                        'chatId': open_room_chat_id(after) or None,
                    }
            if not is_chat_detail(after):
                logger.info('text refused UI_CHANGED')
                return {
                    'ok': False,
                    'error': '전송 후 채팅 화면을 확인하지 못했습니다.',
                    'code': 'UI_CHANGED',
                }

            from automation.chat_watch import pause_watch, remember_outgoing

            remember_outgoing(text)
            pause_watch(10)
            return {
                'ok': True,
                'sentAt': _now_iso(),
                'message': text,
                'chatId': target,
            }
        finally:
            restore_ime(serial or '', previous_ime)


def shell_enter(serial: str | None) -> None:
    from automation.adb_client import shell

    shell(serial, 'input keyevent 66')


_ATTACH_WORDS = ('사진', '갤러리', '앨범', '이미지', '첨부', '사진첩', 'photo', 'gallery', 'album')
_PICK_WORDS = ('갤러리', '앨범', '사진첩', '사진 보관함', '라이브러리')


def send_sequence(*, steps: list[dict[str, Any]], chat_id: str | None = None, gap_ms: int | None = None) -> dict[str, Any]:
    from automation.chat_list import hold_screen
    from automation.chat_watch import pause_watch

    pause_watch(30)

    if not isinstance(steps, list) or not steps:
        return {'ok': False, 'sent': 0, 'error': '보낼 내용이 없습니다.', 'code': 'BAD_REQUEST'}
    gap = 0.8 if gap_ms is None else max(0, int(gap_ms)) / 1000
    hold_screen(True)
    sent = 0
    room_mark = None
    try:
        with _adb_lock:
            device = first_online_emulator()
            if not device:
                return {
                    'ok': False,
                    'sent': 0,
                    'error': '에뮬레이터(adb)가 연결되지 않았습니다.',
                    'code': 'BRIDGE_NOT_READY',
                }
            try:
                chat_root, current, blocked = _current_room(device.serial)
            except ScreenReadError as exc:
                return {'ok': False, 'sent': 0, 'error': str(exc), 'code': exc.code}
            if blocked:
                _log_step(steps[0] if isinstance(steps[0], dict) else {}, blocked.get('code') or 'NOT_IN_ROOM')
                return {'ok': False, 'sent': 0, **blocked}
            target = (chat_id or '').strip()
            if target and chat_root is not None and not _same_open_room(target, current, chat_root):
                _log_step(steps[0] if isinstance(steps[0], dict) else {}, 'ROOM_MISMATCH')
                return {
                    'ok': False,
                    'sent': 0,
                    'error': '지금 열린 방이 아닙니다.',
                    'code': 'ROOM_MISMATCH',
                    'chatId': current or None,
                }
            room_mark = send_room_mark(chat_root) if chat_root is not None else None
            if room_mark is None:
                _log_step(steps[0] if isinstance(steps[0], dict) else {}, 'NOT_IN_ROOM')
                return {
                    'ok': False,
                    'sent': 0,
                    'error': '미소 채팅방을 먼저 여세요.',
                    'code': 'NOT_IN_ROOM',
                }
        for index, step in enumerate(steps):
            if not isinstance(step, dict):
                return {'ok': False, 'sent': sent, 'failedAt': index, 'error': '보낼 내용이 없습니다.', 'code': 'BAD_REQUEST'}
            kind = str(step.get('type') or '')
            if kind == 'text':
                result = send_chat_message(
                    message=str(step.get('text') or ''),
                    chat_id=chat_id,
                    room_mark=room_mark,
                )
            elif kind == 'image':
                result = send_chat_image(url=str(step.get('url') or ''), chat_id=chat_id, room_mark=room_mark)
            else:
                result = {'ok': False, 'error': '보낼 내용이 없습니다.', 'code': 'BAD_REQUEST'}
            if not result.get('ok'):
                return {
                    'ok': False,
                    'sent': sent,
                    'failedAt': index,
                    'error': result.get('error') or '보내지 못했습니다.',
                    'code': result.get('code'),
                }
            sent += 1
            if index + 1 < len(steps):
                time.sleep(gap)
        return {'ok': True, 'sent': sent}
    finally:
        hold_screen(False)
        pause_watch(10)


def _log_step(step: dict[str, Any], reason: str) -> None:
    kind = str(step.get('type') or '')
    label = kind if kind in ('text', 'image') else 'text'
    logger.info('%s refused %s', label, reason)


def send_chat_image(
    *,
    url: str,
    chat_id: str | None = None,
    room_mark: tuple[str, str, str] | None = None,
) -> dict[str, Any]:
    from automation.chat_watch import pause_watch

    pause_watch(30)
    try:
        return _send_chat_image(url=url, chat_id=chat_id, room_mark=room_mark)
    finally:
        pause_watch(10)


def _send_chat_image(
    *,
    url: str,
    chat_id: str | None = None,
    room_mark: tuple[str, str, str] | None = None,
) -> dict[str, Any]:
    target = (chat_id or '').strip()
    with _adb_lock:
        device = first_online_emulator()
        if not device:
            return {'ok': False, 'error': '에뮬레이터(adb)가 연결되지 않았습니다.', 'code': 'BRIDGE_NOT_READY'}
        serial = device.serial
        logger.info('image begin')
        try:
            _root, current, blocked = _current_room(serial)
        except ScreenReadError as exc:
            logger.info('image failed SCREEN_READ_FAILED')
            return {'ok': False, 'error': str(exc), 'code': exc.code}
        if blocked:
            logger.info('image refused %s', blocked.get('code'))
            return blocked
        if room_mark is not None:
            difference = _ensure_mark(serial, room_mark, _root)
            if difference:
                logger.info('image refused ROOM_MISMATCH %s', difference)
                return {'ok': False, 'error': '지금 열린 방이 아닙니다.', 'code': 'ROOM_MISMATCH', 'chatId': current or None}
        elif target and not _same_open_room(target, current, _root):
            logger.info('image refused ROOM_MISMATCH')
            return {'ok': False, 'error': '지금 열린 방이 아닙니다.', 'code': 'ROOM_MISMATCH', 'chatId': current or None}
        started = time.monotonic()
        try:
            sent = _deliver_image(serial, url, current, room_mark=room_mark)
            logger.info('image ok %.1fs', time.monotonic() - started)
            return sent
        except RuntimeError as exc:
            code = getattr(exc, 'code', None)
            if not isinstance(code, str) or not code:
                code = 'UI_CHANGED'
            logger.info('image refused %s', 'count' if code == 'IMAGE_COUNT' else code)
            return {'ok': False, 'error': str(exc), 'code': code, 'chatId': current}


def _deliver_image(
    serial: str | None,
    url: str,
    target: str,
    *,
    room_mark: tuple[str, str, str] | None = None,
) -> dict[str, Any]:
    import os
    import tempfile
    import urllib.request
    from pathlib import Path

    from automation.adb_client import run_adb, shell
    from automation.chat_extract import looks_like_live_call
    from automation.uiautomator import parse_bounds, press_back, tap

    local = _download_image(url, urllib.request, tempfile, os)
    try:
        remote = '/sdcard/DCIM/Camera/cbiseo-bridge-send.png'
        code, _out, err = run_adb(['-s', serial or '', 'push', str(local), remote], timeout=40)
        if code != 0:
            raise RuntimeError(err.strip() or '사진을 넣지 못했습니다.')
        try:
            shell(serial, f'am broadcast -a android.intent.action.MEDIA_SCANNER_SCAN_FILE -d file://{remote}', timeout=12)
        except RuntimeError:
            pass
        root = dump_ui(serial, 'miso-image-room')
        button = _find_attach_button(root)
        logger.info('image button %s', button is not None)
        if button is None:
            raise RuntimeError('사진 버튼을 찾지 못했습니다.')
        tap_node(serial, button)
        time.sleep(1.0)
        root = dump_ui(serial, 'miso-image-picker')
        if looks_like_live_call(root):
            press_back(serial, 2)
            raise RuntimeError('통화 화면이 떠서 닫았습니다.')
        tile = _find_photo_tile(root)
        if tile is None and not _picker_open(root):
            choice = _find_labeled(root, _PICK_WORDS, bottom=False)
            if choice is not None:
                tap_node(serial, choice)
                time.sleep(0.8)
                root = dump_ui(serial, 'miso-image-grid')
        for _ in range(3):
            if tile is not None:
                break
            time.sleep(0.6)
            root = dump_ui(serial, 'miso-image-grid')
            if looks_like_live_call(root):
                press_back(serial, 2)
                raise RuntimeError('통화 화면이 떠서 닫았습니다.')
            tile = _find_photo_tile(root)
        logger.info('image tile %s picker %s', tile is not None, _picker_open(root))
        if tile is None:
            if _picker_open(root):
                press_back(serial, 1)
            raise RuntimeError('사진첩에서 사진을 고르지 못했습니다.')
        x1, y1, x2, y2 = tile
        tap(serial, (x1 + x2) // 2, (y1 + y2) // 2)
        time.sleep(0.6)
        root = dump_ui(serial, 'miso-image-chosen')
        confirm = None
        for _ in range(4):
            confirm = _find_add_button(root)
            if confirm is not None:
                break
            time.sleep(0.5)
            root = dump_ui(serial, 'miso-image-chosen')
        if confirm is None:
            if _picker_open(root):
                press_back(serial, 1)
            raise RuntimeError('사진을 보내지 못했습니다.')
        count = selected_photo_count(root)
        logger.info('image count %s', count)
        if count != 1:
            if _picker_open(root):
                press_back(serial, 1)
            refused = RuntimeError('사진이 1장이 아니라 보내지 않았습니다.')
            refused.code = 'IMAGE_COUNT'  # type: ignore[attr-defined]
            raise refused
        tap_node(serial, confirm)
        after = root
        for _ in range(5):
            time.sleep(0.7)
            after = dump_ui(serial, 'miso-image-after')
            if looks_like_live_call(after):
                press_back(serial, 2)
                raise RuntimeError('통화 화면이 떠서 닫았습니다.')
            if is_chat_detail(after):
                if room_mark is not None:
                    difference = _ensure_mark(serial, room_mark, after)
                    if difference:
                        mismatch = RuntimeError('다른 방이 열려 사진 보내기를 멈췄습니다.')
                        mismatch.code = 'ROOM_MISMATCH'  # type: ignore[attr-defined]
                        raise mismatch
                from automation.room_watch import publish_room

                publish_room(after)
                return {'ok': True, 'sentAt': _now_iso(), 'chatId': target}
        if _picker_open(after):
            press_back(serial, 1)
        raise RuntimeError('사진을 보낸 뒤 채팅방이 아닙니다.')
    finally:
        Path(local).unlink(missing_ok=True)


def selected_photo_count(root) -> int:
    """첨부 화면에서 고른 사진 수. 장수를 알 수 없으면 0."""
    import re

    explicit: list[int] = []
    chosen = 0
    pattern = re.compile(r'선택\s*(\d+)|(\d+)\s*장|(\d+)\s*개(?:\s*선택)?')
    for node in root.iter('node'):
        text = (node.get('text') or '').strip()
        desc = (node.get('content-desc') or '').strip()
        blob = f'{text} {desc}'.strip()
        if len(blob) <= 24:
            matched = pattern.search(blob)
            if matched:
                explicit.append(int(next(group for group in matched.groups() if group)))
        kind = node.get('class') or ''
        flagged = node.get('checked') == 'true' or node.get('selected') == 'true'
        if '선택됨' in blob or (flagged and ('Image' in kind or 'Check' in kind)):
            chosen += 1
    if explicit:
        return max(explicit)
    return chosen


def _download_image(url: str, urllib_request, tempfile, os) -> str:
    if not (url.startswith('http://') or url.startswith('https://')):
        raise RuntimeError('사진 주소가 없습니다.')
    request = urllib_request.Request(url, headers={'User-Agent': 'CbiseoMisoBridge'})
    with urllib_request.urlopen(request, timeout=30) as response:
        data = response.read(8 * 1024 * 1024 + 1)
    if len(data) < 32 or len(data) > 8 * 1024 * 1024:
        raise RuntimeError('사진을 받지 못했습니다.')
    handle, name = tempfile.mkstemp(suffix='.png')
    os.write(handle, data)
    os.close(handle)
    return name


def _find_add_button(root):
    """고른 사진을 대화에 넣는 단추."""
    for node in collect_nodes(root):
        if node.clickable and node.resource_id.endswith('button_add'):
            return node
    return find_send_button(root) or _find_labeled(root, ('완료', '선택', '확인', '보내기', '추가'), bottom=False)


def _find_attach_button(root):
    """입력칸 왼쪽 사진 단추. 글자가 없고 아이디만 있는 경우가 있다."""
    for node in collect_nodes(root):
        if not node.clickable:
            continue
        if node.resource_id.endswith('chat-image-button'):
            return node
    return _find_labeled(root, _ATTACH_WORDS, bottom=True)


def _find_labeled(root, words: tuple[str, ...], *, bottom: bool):
    found = []
    for node in collect_nodes(root):
        if not node.clickable:
            continue
        blob = f'{node.text} {node.content_desc}'.strip()
        if '전화' in blob or '통화' in blob:
            continue
        if not any(word.lower() in blob.lower() for word in words):
            continue
        bounds = node.center
        if bottom and bounds and bounds[1] < 1100:
            continue
        found.append(node)
    return found[0] if found else None


def _picker_grid(root):
    for node in root.iter('node'):
        rid = node.get('resource-id') or ''
        if 'picker_tab_recyclerview' in rid or rid.endswith('picker_tab_viewpager'):
            return node
    return None


def _picker_open(root) -> bool:
    if _picker_grid(root) is not None:
        return True
    for node in root.iter('node'):
        rid = node.get('resource-id') or ''
        if rid.endswith('bottom_sheet'):
            return True
    return False


def _find_photo_tile(root):
    """사진 고르기 칸의 맨 위 칸. 대화 안 사진은 고르지 않는다."""
    from automation.chat_extract import is_chat_detail
    from automation.uiautomator import parse_bounds

    grid = _picker_grid(root)
    if grid is None and is_chat_detail(root):
        return None
    scope = grid if grid is not None else root
    best = None
    for node in scope.iter('node'):
        if node is scope:
            continue
        kind = node.get('class') or ''
        clickable = node.get('clickable') == 'true'
        image = 'Image' in kind and 'ImageButton' not in kind
        cell = clickable and kind.endswith(('FrameLayout', 'View', 'ViewGroup'))
        if not image and not cell:
            continue
        bounds = parse_bounds(node.get('bounds') or '')
        if not bounds:
            continue
        x1, y1, x2, y2 = bounds
        if y1 < 300 or (x2 - x1) < 80 or (y2 - y1) < 80 or (x2 - x1) > 420:
            continue
        if y1 > 1450:
            continue
        blob = f"{node.get('text') or ''} {node.get('content-desc') or ''}".strip()
        if blob in ('카메라', '촬영', '카메라 촬영', '사진 촬영'):
            continue
        if best is None or y1 < best[1] or (y1 == best[1] and x1 < best[0]):
            best = bounds
    return best
