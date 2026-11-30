"""작업이 없을 때 2초마다 지금 화면만 읽어 둔다. 상태 조회는 이 캐시를 그대로 준다."""
from __future__ import annotations

import threading
import time
from datetime import datetime
from typing import Any

_lock = threading.Lock()
_stop = threading.Event()
_thread: threading.Thread | None = None
_room: dict[str, Any] = {
    'pageMode': 'unknown',
    'chatId': None,
    'title': None,
    'serviceSummary': None,
    'checkedAt': None,
}


_started = time.time()


_published: dict[str, Any] = dict(_room)


def room_view() -> dict[str, Any]:
    snap = _published
    out = {
        'pageMode': snap.get('pageMode'),
        'chatId': snap.get('chatId'),
        'title': snap.get('title'),
        'serviceSummary': snap.get('serviceSummary'),
        'checkedAt': snap.get('checkedAt'),
    }
    out['stale'] = _is_stale(out.get('checkedAt'))
    return out


def _is_stale(checked_at: str | None) -> bool:
    if not checked_at:
        return time.time() - _started >= 60
    try:
        moment = datetime.fromisoformat(str(checked_at))
    except ValueError:
        return True
    now = datetime.now(moment.tzinfo) if moment.tzinfo else datetime.now()
    return (now - moment).total_seconds() >= 60


def current_chat_id() -> str:
    with _lock:
        return str(_room.get('chatId') or '')


def _page_mode(kind: str) -> str:
    if kind == 'chat_list':
        return 'chat_list'
    if kind == 'chat_room':
        return 'chat_room'
    if kind == 'unknown':
        return 'unknown'
    return 'other'


def read_room(root) -> dict[str, Any]:
    from automation.chat_extract import open_room_chat_id, parse_customer_name, room_service_summary
    from automation.chat_list import classify_miso_screen, list_ids_for_name, _now_iso

    kind = classify_miso_screen(root)
    page = _page_mode(kind)
    title = None
    summary = None
    chat_id = None
    if page == 'chat_room':
        title = parse_customer_name(root) or None
        summary = room_service_summary(root) or None
        header_id = open_room_chat_id(root)
        known = list_ids_for_name(title or '')
        chat_id = (next(iter(known)) if len(known) == 1 else header_id) or None
    return {
        'pageMode': page,
        'chatId': chat_id,
        'title': title,
        'serviceSummary': summary,
        'checkedAt': _now_iso(),
    }


def publish_room(root) -> None:
    """방금 읽은 화면으로 /status room 을 바로 바꾼다."""
    snap = read_room(root)
    global _published
    published = dict(snap)
    with _lock:
        _room.clear()
        _room.update(snap)
        _published = published


def refresh_room() -> None:
    from automation.chat_list import _adb_lock, is_automation_active
    from automation.emulator_launcher import our_emulator_serial
    from automation.uiautomator import dump_ui

    if is_automation_active():
        return
    serial = our_emulator_serial()
    with _adb_lock:
        root = dump_ui(serial, 'miso-room')
        snap = read_room(root)
    global _published
    published = dict(snap)
    with _lock:
        _room.clear()
        _room.update(snap)
        _published = published


def ensure_started() -> None:
    global _thread
    if _thread is not None and _thread.is_alive():
        return
    _stop.clear()
    _thread = threading.Thread(target=_loop, name='miso-room-watch', daemon=True)
    _thread.start()


def _loop() -> None:
    while not _stop.is_set():
        try:
            from automation.phone_health import maybe_reconnect_after_pause, settle_automation

            maybe_reconnect_after_pause()
            settle_automation()
            refresh_room()
        except Exception:
            pass
        _stop.wait(2.0)
