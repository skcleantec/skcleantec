"""목록 첫 화면에서만 방을 열고, 목록에서 대기 중일 때만 보낸다."""
from __future__ import annotations

import time
from typing import Any

BUSY_MESSAGE = '상담 화면이라 보내지 않았습니다.'
NOT_ON_SCREEN_MESSAGE = '첫 화면에 그 방이 없습니다.'
SAME_NAME_MESSAGE = '같은 이름 방이 둘이라 열지 않았습니다.'


def _find_alert(alert_id: str) -> dict[str, Any] | None:
    from automation.chat_watch import watch_view

    for row in watch_view().get('chatAlerts') or []:
        if str(row.get('alertId') or '') == alert_id:
            return row
    return None


def _busy(code: str, message: str) -> dict[str, Any]:
    return {'ok': False, 'error': message, 'code': code}


def open_alert(alert_id: str) -> dict[str, Any]:
    """첫 화면의 그 행만 누른다. 없으면 다른 방을 찾지 않는다."""
    alert = _find_alert(alert_id)
    if alert is None:
        return _busy('NOT_ON_FIRST_SCREEN', NOT_ON_SCREEN_MESSAGE)
    if alert.get('notificationKey') and not alert.get('chatId'):
        return _open_notification(alert)
    return _open_listed(alert)


def _open_listed(alert: dict[str, Any]) -> dict[str, Any]:
    from automation.adb_client import first_online_emulator
    from automation.chat_list import (
        _adb_lock,
        classify_miso_screen,
        hold_screen,
        normalize_customer_name,
        parse_list_rows,
        screen_held,
        tap_chat_row,
    )
    from automation.chat_watch import ack_chat_ids, pause_watch, pick_first_screen_row
    from automation.room_watch import read_room
    from automation.uiautomator import dump_ui, press_back

    if screen_held():
        return _busy('BUSY_IN_ROOM', BUSY_MESSAGE)
    pause_watch(30)
    hold_screen(True)
    try:
        with _adb_lock:
            device = first_online_emulator()
            if not device:
                return _busy('BRIDGE_NOT_READY', '에뮬레이터(adb)가 연결되지 않았습니다.')
            serial = device.serial
            root = dump_ui(serial, 'miso-open-alert', timeout=8, attempts=1)
            if classify_miso_screen(root) != 'chat_list':
                return _busy('NOT_ON_FIRST_SCREEN', NOT_ON_SCREEN_MESSAGE)
            try:
                rows = parse_list_rows(root)
            except Exception:
                rows = []
            code, row = pick_first_screen_row(
                rows,
                chat_id=str(alert.get('chatId') or ''),
                title=str(alert.get('title') or ''),
            )
            if code != 'ok' or row is None:
                message = SAME_NAME_MESSAGE if code == 'SAME_NAME' else NOT_ON_SCREEN_MESSAGE
                return _busy(code, message)
            tap_chat_row(serial, row)
            time.sleep(0.8)
            opened = dump_ui(serial, 'miso-open-alert-room', timeout=8, attempts=1)
            snap = read_room(opened)
            wanted = str(alert.get('chatId') or '')
            title_ok = normalize_customer_name(str(snap.get('title') or '')) == normalize_customer_name(
                str(alert.get('title') or '')
            )
            if snap.get('pageMode') != 'chat_room' or (snap.get('chatId') != wanted and not title_ok):
                if snap.get('pageMode') == 'chat_room':
                    press_back(serial, 1)
                return _busy('ROOM_MISMATCH', '연 방이 그 방이 아닙니다.')
        ack_chat_ids([str(alert.get('alertId') or ''), wanted])
        return {'ok': True, 'chatId': snap.get('chatId') or wanted, 'title': snap.get('title')}
    finally:
        hold_screen(False)
        pause_watch(10)


def _open_notification(alert: dict[str, Any]) -> dict[str, Any]:
    """알림 한 건만 누른다. 옆으로 밀거나 모두 지우지는 않는다."""
    from automation.adb_client import first_online_emulator, shell
    from automation.chat_list import _adb_lock, normalize_customer_name
    from automation.chat_watch import ack_chat_ids, pause_watch
    from automation.room_watch import read_room
    from automation.uiautomator import collect_nodes, dump_ui, press_back, tap_node

    pause_watch(30)
    try:
        with _adb_lock:
            device = first_online_emulator()
            if not device:
                return _busy('BRIDGE_NOT_READY', '에뮬레이터(adb)가 연결되지 않았습니다.')
            serial = device.serial
            shell(serial, 'cmd statusbar expand-notifications', timeout=5)
            time.sleep(0.6)
            root = dump_ui(serial, 'miso-notification', timeout=8, attempts=1)
            needle = str(alert.get('title') or '').strip()
            node = None
            for item in collect_nodes(root):
                blob = f'{item.text} {item.content_desc}'
                if needle and needle in blob and item.clickable:
                    node = item
                    break
            if node is None:
                shell(serial, 'cmd statusbar collapse', timeout=5)
                return _busy('NOT_ON_FIRST_SCREEN', NOT_ON_SCREEN_MESSAGE)
            tap_node(serial, node)
            time.sleep(0.8)
            opened = dump_ui(serial, 'miso-notification-room', timeout=8, attempts=1)
            snap = read_room(opened)
            title_ok = normalize_customer_name(str(snap.get('title') or '')) == normalize_customer_name(needle)
            if snap.get('pageMode') != 'chat_room' or not title_ok:
                if snap.get('pageMode') == 'chat_room':
                    press_back(serial, 1)
                return _busy('ROOM_MISMATCH', '연 방이 그 방이 아닙니다.')
        ack_chat_ids([str(alert.get('alertId') or '')])
        return {'ok': True, 'chatId': snap.get('chatId'), 'title': snap.get('title')}
    finally:
        pause_watch(10)


def send_from_list(*, steps: list[dict[str, Any]], chat_id: str, gap_ms: int | None = None) -> dict[str, Any]:
    """목록에서 대기 중일 때만 그 방을 열어 보내고 목록으로 돌아온다."""
    from automation.adb_client import first_online_emulator
    from automation.chat_list import (
        _adb_lock,
        classify_miso_screen,
        hold_screen,
        normalize_customer_name,
        parse_list_rows,
        return_to_chat_list,
        screen_held,
        tap_chat_row,
    )
    from automation.chat_send import send_chat_image, send_chat_message
    from automation.chat_watch import list_is_idle, pause_watch, pick_first_screen_row
    from automation.room_watch import read_room
    from automation.uiautomator import dump_ui, press_back

    if screen_held():
        return _busy('BUSY_IN_ROOM', BUSY_MESSAGE)
    if not isinstance(steps, list) or not steps or not chat_id:
        return {'ok': False, 'sent': 0, 'steps': [], 'error': '보낼 내용이 없습니다.', 'code': 'BAD_REQUEST'}
    pause_watch(30)
    hold_screen(True)
    opened = False
    step_results: list[dict[str, Any]] = []
    try:
        with _adb_lock:
            device = first_online_emulator()
            if not device:
                return _busy('BRIDGE_NOT_READY', '에뮬레이터(adb)가 연결되지 않았습니다.')
            serial = device.serial
            root = dump_ui(serial, 'miso-from-list', timeout=8, attempts=1)
            page = classify_miso_screen(root)
            if not list_is_idle(page_mode='chat_list' if page == 'chat_list' else page, automation=False):
                return _busy('BUSY_IN_ROOM', BUSY_MESSAGE)
            try:
                rows = parse_list_rows(root)
            except Exception:
                rows = []
            title = next((str(row.get('title') or '') for row in rows if row.get('chatId') == chat_id), '')
            code, row = pick_first_screen_row(rows, chat_id=chat_id, title=title)
            if code != 'ok' or row is None:
                message = SAME_NAME_MESSAGE if code == 'SAME_NAME' else NOT_ON_SCREEN_MESSAGE
                return _busy(code if code != 'ok' else 'NOT_ON_FIRST_SCREEN', message)
            tap_chat_row(serial, row)
            opened = True
            time.sleep(0.8)
            room_root = dump_ui(serial, 'miso-from-list-room', timeout=8, attempts=1)
            snap = read_room(room_root)
            same_name = normalize_customer_name(str(snap.get('title') or '')) == normalize_customer_name(title)
            if snap.get('pageMode') != 'chat_room' or (snap.get('chatId') != chat_id and not same_name):
                if snap.get('pageMode') == 'chat_room':
                    press_back(serial, 1)
                    opened = False
                return _busy('ROOM_MISMATCH', '연 방이 그 방이 아닙니다.')
        gap = 0.8 if gap_ms is None else max(0, int(gap_ms)) / 1000
        sent = 0
        for index, step in enumerate(steps):
            kind = str(step.get('type') or '') if isinstance(step, dict) else ''
            if kind == 'text':
                result = send_chat_message(message=str(step.get('text') or ''), chat_id=chat_id)
            elif kind == 'image':
                result = send_chat_image(url=str(step.get('url') or ''), chat_id=chat_id)
            else:
                result = {'ok': False, 'error': '보낼 내용이 없습니다.', 'code': 'BAD_REQUEST'}
            ok = bool(result.get('ok'))
            step_results.append({'index': index, 'type': kind, 'ok': ok})
            if not ok:
                return {
                    'ok': False,
                    'sent': sent,
                    'failedAt': index,
                    'steps': step_results,
                    'error': result.get('error') or '보내지 못했습니다.',
                    'code': result.get('code'),
                }
            sent += 1
            if index + 1 < len(steps):
                time.sleep(gap)
        back = return_to_chat_list()
        opened = False
        return {'ok': bool(back.get('ok')), 'sent': sent, 'steps': step_results, 'returnedToList': bool(back.get('ok'))}
    finally:
        if opened:
            return_to_chat_list()
        hold_screen(False)
        pause_watch(10)
