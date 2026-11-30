"""대화 목록 첫 화면만 주기적으로 읽어 고객의 새 메시지를 알린다. 보내기는 하지 않는다."""
from __future__ import annotations

import json
import re
import threading
import time
import uuid
from pathlib import Path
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


_published: dict[str, Any] = {'enabled': True, 'intervalSec': 20, 'chatAlerts': []}


def _publish() -> None:
    """상태 조회가 이 잠금을 기다리지 않도록, 만든 목록만 바꿔 끼운다."""
    global _published
    _published = {'enabled': _enabled, 'intervalSec': _interval, 'chatAlerts': list(_alerts)}


def watch_view() -> dict[str, Any]:
    return _published


def set_watch(*, enabled: bool, interval_sec: int | None = None) -> dict[str, Any]:
    global _enabled, _interval, _seen_once, _baseline
    with _lock:
        _enabled = bool(enabled)
        if interval_sec is not None:
            _interval = max(15, min(300, int(interval_sec)))
        if not _enabled:
            _seen_once = False
            _baseline = {}
        _publish()
        view = {'enabled': _enabled, 'intervalSec': _interval}
    ensure_started()
    return view


def ack_chat_ids(chat_ids: list[str]) -> int:
    wanted = {str(item).strip() for item in chat_ids if str(item).strip()}
    if not wanted:
        return 0
    with _lock:
        before = len(_alerts)
        _alerts[:] = [row for row in _alerts if row.get('chatId') not in wanted and row.get('alertId') not in wanted]
        _publish()
        return before - len(_alerts)


def _preview_is_outgoing(preview: str, outgoing: set[str]) -> bool:
    cleaned = re.sub(r'\s+', ' ', (preview or '').strip())
    if not cleaned:
        return False
    return any(cleaned == item or cleaned in item or item in cleaned for item in outgoing)


def diff_alerts(
    previous: dict[str, tuple[str, str, int]],
    rows: list[dict[str, Any]],
    *,
    first: bool,
    outgoing: set[str] | None = None,
) -> tuple[list[dict[str, Any]], dict[str, tuple[str, str, int]]]:
    """안 읽음 숫자가 늘거나, 고객 미리보기가 바뀔 때만 알린다.

    시각만 바뀐 것, 우리가 보낸 문구와 같은 미리보기, 보낸 사람이 구분되지 않는
    미리보기 변경은 알리지 않는다. 화면에 새로 들어온 줄만으로는 알리지 않는다.
    outgoing 을 넘기면 잠금을 다시 잡지 않는다.
    """
    known = set(_outgoing) if outgoing is None else set(outgoing)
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
            alerts.append(_alert(row, 'reply'))
            continue
        if _preview_is_outgoing(preview, known):
            continue
        if preview and preview != old_preview and count > 0:
            alerts.append(_alert(row, 'reply'))
    return alerts, current


def _alert(row: dict[str, Any], kind: str) -> dict[str, Any]:
    from automation.chat_list import _now_iso

    return {
        'alertId': uuid.uuid4().hex[:16],
        'chatId': str(row.get('chatId') or ''),
        'title': str(row.get('title') or ''),
        'preview': str(row.get('preview') or ''),
        'updatedAtLabel': str(row.get('updatedAtLabel') or ''),
        'serviceSummary': str(row.get('serviceSummary') or ''),
        'unread': bool(row.get('unread') or row.get('unreadCount')),
        'kind': kind,
        'at': _now_iso(),
    }


def absorb_visible_rooms(
    seen: set[str],
    seeded: bool,
    rows: list[dict[str, Any]],
) -> tuple[list[dict[str, Any]], set[str], bool]:
    """첫 실행은 지금 화면의 방을 본 방으로만 둔다. 그 다음부터 새 방만 한 번 알린다."""
    visible = [str(row.get('chatId') or '') for row in rows if str(row.get('chatId') or '')]
    if not seeded:
        return [], seen | set(visible), True
    alerts: list[dict[str, Any]] = []
    remembered = set(seen)
    for row in rows:
        chat_id = str(row.get('chatId') or '')
        if not chat_id or chat_id in remembered:
            continue
        remembered.add(chat_id)
        alerts.append(_alert(row, 'new_room'))
    return alerts, remembered, True


def pick_first_screen_row(
    rows: list[dict[str, Any]],
    *,
    chat_id: str,
    title: str,
) -> tuple[str, dict[str, Any] | None]:
    """첫 화면에서만 고른다. 같은 이름이 둘이면 누르지 않는다."""
    from automation.chat_list import normalize_customer_name

    wanted_name = normalize_customer_name(title)
    if wanted_name:
        same = [row for row in rows if normalize_customer_name(str(row.get('title') or '')) == wanted_name]
        if len(same) >= 2:
            return 'SAME_NAME', None
    matches = [row for row in rows if str(row.get('chatId') or '') == chat_id]
    if len(matches) != 1:
        return 'NOT_ON_FIRST_SCREEN', None
    return 'ok', matches[0]


def list_is_idle(*, page_mode: str, automation: bool) -> bool:
    return page_mode == 'chat_list' and not automation


_NEW_REQUEST_MARKS = ('새 요청', '새 채팅', '상담 요청', '새로운 고객')
_MESSAGE_MARKS = ('메시지를 보냈', '메세지를 보냈', '새 메시지', '새 메세지')


def notification_records(blob: str) -> list[dict[str, str]]:
    """알림 원문에서 미소 알림의 제목·본문만 고른다. 지우거나 누르지 않는다."""
    found: list[dict[str, str]] = []
    chunks = re.split(r'\n\s*NotificationRecord', blob or '')
    for chunk in chunks:
        if 'com.miso' not in chunk:
            continue
        title = _notif_field(chunk, 'android.title')
        text = _notif_field(chunk, 'android.text')
        key = ''
        match = re.search(r'key=([^\s]+)', chunk)
        if match:
            key = match.group(1)
        if title or text:
            found.append({'key': key, 'title': title, 'text': text})
    return found


def _notif_field(chunk: str, name: str) -> str:
    match = re.search(rf'{re.escape(name)}=String \((.*?)\)', chunk)
    if match:
        return match.group(1).strip()
    match = re.search(rf'{re.escape(name)}=(.+)', chunk)
    if not match:
        return ''
    return match.group(1).split('\n', 1)[0].strip()


def alerts_from_notifications(records: list[dict[str, str]], seen_keys: set[str]) -> list[dict[str, Any]]:
    """확인된 문구만 알림으로 만든다. 새 요청으로 보이면 new_room, 그 외 미소 알림은 notification."""
    alerts: list[dict[str, Any]] = []
    for record in records:
        key = record.get('key') or ''
        if key and key in seen_keys:
            continue
        blob = f"{record.get('title') or ''} {record.get('text') or ''}"
        if any(mark in blob for mark in _NEW_REQUEST_MARKS):
            kind = 'new_room'
        elif any(mark in blob for mark in _MESSAGE_MARKS):
            kind = 'notification'
        else:
            continue
        alert = _alert(
            {
                'chatId': '',
                'title': record.get('title') or '알림',
                'preview': record.get('text') or '',
                'serviceSummary': '',
            },
            kind,
        )
        if key:
            alert['notificationKey'] = key
        alerts.append(alert)
    return alerts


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
    if not foreground_miso:
        _note_background_notifications(serial)
        return None
    if not watch_should_read(paused=paused, automation=False, foreground_miso=foreground_miso, page_mode='chat_list'):
        return None
    with _lock:
        baseline = dict(_baseline)
        first = not _seen_once
        outgoing = set(_outgoing)
        seen, seeded = _seen_snapshot()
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
    alerts, current = diff_alerts(baseline, rows, first=first, outgoing=outgoing)
    room_alerts, seen, seeded = absorb_visible_rooms(seen, seeded, rows)
    alerts.extend(room_alerts)
    with _lock:
        _baseline = current
        _seen_once = True
        _store_seen(seen, seeded)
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
        _publish()
        return added


_seen_ids: set[str] = set()
_seeded = False
_seen_loaded = False
_notif_keys: set[str] = set()


def _seen_path() -> Path:
    from desktop.config import APP_DATA_DIR

    return Path(APP_DATA_DIR) / 'seen-chats.json'


def _load_seen() -> None:
    global _seen_ids, _seeded, _seen_loaded
    if _seen_loaded:
        return
    _seen_loaded = True
    try:
        data = json.loads(_seen_path().read_text(encoding='utf-8'))
    except (OSError, json.JSONDecodeError):
        return
    if isinstance(data, dict):
        _seeded = bool(data.get('seeded'))
        _seen_ids = {str(item) for item in data.get('ids') or [] if str(item)}


def _seen_snapshot() -> tuple[set[str], bool]:
    _load_seen()
    return set(_seen_ids), _seeded


def _store_seen(seen: set[str], seeded: bool) -> None:
    global _seen_ids, _seeded
    _seen_ids = set(seen)
    _seeded = seeded
    path = _seen_path()
    try:
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(
            json.dumps({'seeded': seeded, 'ids': sorted(_seen_ids)}, ensure_ascii=False),
            encoding='utf-8',
        )
    except OSError:
        return


def _note_background_notifications(serial: str | None) -> None:
    """앱이 뒤에 있을 때만 알림 글을 읽는다. 알림창을 열거나 지우지 않는다."""
    from automation.adb_client import shell

    try:
        blob = shell(serial, 'dumpsys notification --noredact', timeout=6)
    except (RuntimeError, OSError):
        return
    records = notification_records(blob)
    with _lock:
        alerts = alerts_from_notifications(
            [row for row in records if not row.get('key') or row['key'] not in _notif_keys],
            set(),
        )
        for alert in alerts:
            key = str(alert.get('notificationKey') or '')
            if key:
                _notif_keys.add(key)
            _alerts.append(alert)
        if len(_alerts) > 40:
            del _alerts[:-40]
        if alerts:
            _publish()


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
