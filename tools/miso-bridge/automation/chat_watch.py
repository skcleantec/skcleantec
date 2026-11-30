"""대화 목록 첫 화면만 주기적으로 읽어 고객의 새 메시지를 알린다. 보내기는 하지 않는다."""
from __future__ import annotations

import re
import threading
import time
from typing import Any

_lock = threading.Lock()
_enabled = True
_interval = 20
_alerts: list[dict[str, Any]] = []
_baseline: dict[str, tuple[str, str, int]] = {}
_outgoing: set[str] = set()
_seen_once = False
_pause_until = 0.0
_stop = threading.Event()
_thread: threading.Thread | None = None


def pause_watch(seconds: float = 10.0) -> None:
    """읽는 동안과 끝난 뒤 잠시 목록 감시를 쉰다."""
    global _pause_until
    with _lock:
        _pause_until = max(_pause_until, time.monotonic() + max(0.0, float(seconds)))


def watch_is_paused() -> bool:
    with _lock:
        return time.monotonic() < _pause_until


def remember_outgoing(text: str) -> None:
    """우리가 보낸 문구. 목록 미리보기가 이것과 같으면 고객 메시지로 세지 않는다."""
    cleaned = re.sub(r'\s+', ' ', (text or '').strip())
    if not cleaned:
        return
    with _lock:
        _outgoing.add(cleaned[:120])


def is_outgoing_preview(preview: str) -> bool:
    cleaned = re.sub(r'\s+', ' ', (preview or '').strip())
    if not cleaned:
        return False
    with _lock:
        known = set(_outgoing)
    return any(cleaned == item or cleaned in item or item in cleaned for item in known)


def watch_should_read(*, paused: bool, automation: bool, foreground_miso: bool, page_mode: str) -> bool:
    """목록 맨 위만 읽는다. 다른 앱이거나 사람이 방에 있으면 화면을 건드리지 않는다."""
    return (not paused) and (not automation) and foreground_miso and page_mode == 'chat_list'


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
    previous: dict[str, tuple[str, str, int]],
    rows: list[dict[str, Any]],
    *,
    first: bool,
) -> tuple[list[dict[str, Any]], dict[str, tuple[str, str, int]]]:
    """안 읽음 숫자가 늘거나, 고객 미리보기가 바뀔 때만 알린다.

    시각만 바뀐 것, 우리가 보낸 문구와 같은 미리보기, 보낸 사람이 구분되지 않는
    미리보기 변경은 알리지 않는다. 화면에 새로 들어온 줄만으로는 알리지 않는다.
    """
    current: dict[str, tuple[str, str, int]] = {}
    alerts: list[dict[str, Any]] = []
    for row in rows:
        chat_id = str(row.get('chatId') or '')
        if not chat_id:
            continue
        preview = str(row.get('preview') or '')
        label = str(row.get('updatedAtLabel') or '')
        try:
            count = int(row.get('unreadCount') if row.get('unreadCount') is not None else (1 if row.get('unread') else 0))
        except (TypeError, ValueError):
            count = 1 if row.get('unread') else 0
        current[chat_id] = (preview, label, count)
        if first or chat_id not in previous:
            continue
        old_preview, _old_label, old_count = previous[chat_id]
        if count > old_count and count > 0:
            alerts.append(_alert(row, 'new_message'))
            continue
        if is_outgoing_preview(preview):
            continue
        if preview and preview != old_preview and count > 0:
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


def poll_once() -> int | None:
    """목록이 맨 위에 보일 때만 그 화면을 읽는다. 스크롤하거나 방을 열지 않는다."""
    global _seen_once, _baseline
    with _lock:
        if not _enabled:
            return 0
        paused = time.monotonic() < _pause_until
    from automation.adb_client import get_foreground_package, is_miso_package
    from automation.chat_list import MisoChatError, _adb_lock, classify_miso_screen, is_automation_active, parse_list_rows
    from automation.emulator_launcher import our_emulator_serial
    from automation.uiautomator import dump_ui

    if is_automation_active() or paused:
        return None
    serial = our_emulator_serial()
    if user_recently_touched(serial):
        return None
    try:
        foreground_miso = is_miso_package(get_foreground_package(serial))
    except (RuntimeError, OSError):
        return None
    if not watch_should_read(paused=paused, automation=False, foreground_miso=foreground_miso, page_mode='chat_list'):
        return None
    rows: list[dict[str, Any]] = []
    try:
        with _adb_lock:
            root = dump_ui(serial, 'miso-watch')
            if not watch_should_read(
                paused=False,
                automation=False,
                foreground_miso=True,
                page_mode=classify_miso_screen(root),
            ):
                return None
            try:
                rows = parse_list_rows(root)
            except MisoChatError:
                rows = []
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
