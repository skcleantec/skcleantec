"""대화 목록 첫 화면만 주기적으로 읽어 새 채팅·새 메시지를 알린다. 보내기는 하지 않는다."""
from __future__ import annotations

import threading
import time
from typing import Any

_lock = threading.Lock()
_enabled = True
_interval = 20
_alerts: list[dict[str, Any]] = []
_baseline: dict[str, tuple[str, str, bool]] = {}
_seen_once = False
_stop = threading.Event()
_thread: threading.Thread | None = None


def watch_view() -> dict[str, Any]:
    with _lock:
        return {'enabled': _enabled, 'intervalSec': _interval, 'chatAlerts': list(_alerts)}


def set_watch(*, enabled: bool, interval_sec: int | None = None) -> dict[str, Any]:
    global _enabled, _interval, _seen_once, _baseline
    with _lock:
        _enabled = bool(enabled)
        if interval_sec is not None:
            _interval = max(15, min(300, int(interval_sec)))
        if not _enabled:
            _seen_once = False
            _baseline = {}
        view = {'enabled': _enabled, 'intervalSec': _interval}
    ensure_started()
    return view


def ack_chat_ids(chat_ids: list[str]) -> int:
    wanted = {str(item).strip() for item in chat_ids if str(item).strip()}
    if not wanted:
        return 0
    with _lock:
        before = len(_alerts)
        _alerts[:] = [row for row in _alerts if row.get('chatId') not in wanted]
        return before - len(_alerts)


def diff_alerts(
    previous: dict[str, tuple[str, str, bool]],
    rows: list[dict[str, Any]],
    *,
    first: bool,
) -> tuple[list[dict[str, Any]], dict[str, tuple[str, str, bool]]]:
    """첫 읽기는 기준만 저장한다. 그 다음부터 새 방·바뀐 미리보기를 알린다."""
    current: dict[str, tuple[str, str, bool]] = {}
    alerts: list[dict[str, Any]] = []
    for row in rows:
        chat_id = str(row.get('chatId') or '')
        if not chat_id:
            continue
        preview = str(row.get('preview') or '')
        label = str(row.get('updatedAtLabel') or '')
        unread = bool(row.get('unread'))
        current[chat_id] = (preview, label, unread)
        if first or chat_id not in previous:
            if not first:
                alerts.append(_alert(row, 'new_chat' if chat_id not in previous else 'new_message'))
            continue
        old_preview, old_label, old_unread = previous[chat_id]
        if (preview, label, unread) != (old_preview, old_label, old_unread):
            alerts.append(_alert(row, 'new_message'))
    return alerts, current


def _alert(row: dict[str, Any], kind: str) -> dict[str, Any]:
    return {
        'chatId': str(row.get('chatId') or ''),
        'title': str(row.get('title') or ''),
        'preview': str(row.get('preview') or ''),
        'updatedAtLabel': str(row.get('updatedAtLabel') or ''),
        'unread': bool(row.get('unread')),
        'kind': kind,
    }


def user_recently_touched(serial: str | None) -> bool:
    """최근 10초 안에 화면을 만졌으면 이번 감시를 건너뛴다."""
    if not serial:
        return False
    from automation.adb_client import shell

    try:
        power = shell(serial, 'dumpsys power', timeout=6)
        uptime = shell(serial, 'cat /proc/uptime', timeout=6)
    except (RuntimeError, OSError):
        return False
    last = _last_activity_ms(power)
    now = _uptime_ms(uptime)
    if last is None or now is None:
        return False
    return 0 <= (now - last) < 10000


def _last_activity_ms(text: str) -> int | None:
    for line in text.splitlines():
        if 'mLastUserActivityTime=' not in line:
            continue
        raw = line.split('mLastUserActivityTime=', 1)[1].split()[0].strip()
        if raw.isdigit():
            return int(raw)
    return None


def _uptime_ms(text: str) -> int | None:
    part = (text or '').split()
    if not part:
        return None
    try:
        return int(float(part[0]) * 1000)
    except ValueError:
        return None


def poll_once() -> int:
    """첫 화면만 본다. 채팅방이면 나갔다가 그 방으로만 돌아온다. 지금 방은 알림에서 뺀다."""
    global _seen_once, _baseline
    with _lock:
        if not _enabled:
            return 0
    from automation.chat_extract import open_room_chat_id
    from automation.chat_list import (
        MisoChatError,
        _adb_lock,
        _press_room_back,
        classify_miso_screen,
        composer_draft_text,
        find_row_by_chat_id,
        is_automation_active,
        open_chat_by_id,
        parse_list_rows,
        tap_chat_row,
    )
    from automation.emulator_launcher import our_emulator_serial
    from automation.uiautomator import dump_ui

    if is_automation_active():
        return None
    serial = our_emulator_serial()
    if user_recently_touched(serial):
        return None
    opened_id = ''
    rows: list[dict[str, Any]] = []
    try:
        with _adb_lock:
            root = dump_ui(serial, 'miso-watch')
            if classify_miso_screen(root) == 'chat_room':
                if composer_draft_text(root):
                    return None
                opened_id = open_room_chat_id(root)
                _press_room_back(serial, root)
                time.sleep(0.6)
                root = dump_ui(serial, 'miso-watch-list')
            try:
                rows = parse_list_rows(root)
            except MisoChatError:
                rows = []
            if opened_id:
                row = find_row_by_chat_id(rows, opened_id)
                if row:
                    tap_chat_row(serial, row)
                    time.sleep(0.8)
                else:
                    try:
                        open_chat_by_id(serial, opened_id, known_root=root)
                    except MisoChatError:
                        pass
    except Exception:
        return None
    if not rows:
        return 0
    with _lock:
        alerts, current = diff_alerts(_baseline, rows, first=not _seen_once)
        _baseline = current
        _seen_once = True
        known = {(row.get('chatId'), row.get('kind'), row.get('preview')) for row in _alerts}
        added = 0
        for row in alerts:
            if opened_id and row.get('chatId') == opened_id:
                continue
            key = (row.get('chatId'), row.get('kind'), row.get('preview'))
            if key in known:
                continue
            _alerts.append(row)
            added += 1
        if len(_alerts) > 40:
            del _alerts[:-40]
        return added


def ensure_started() -> None:
    global _thread
    with _lock:
        if _thread is not None and _thread.is_alive():
            return
        _stop.clear()
        _thread = threading.Thread(target=_loop, name='miso-chat-watch', daemon=True)
        _thread.start()


def _loop() -> None:
    next_poll = 0.0
    while not _stop.is_set():
        with _lock:
            interval = _interval
            enabled = _enabled
        if enabled and time.monotonic() >= next_poll:
            try:
                read = poll_once()
            except Exception:
                read = None
            if read is not None:
                next_poll = time.monotonic() + interval
        _stop.wait(1)
