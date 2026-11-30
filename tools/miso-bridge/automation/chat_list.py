"""Open Miso 「대화하기」 tab and scrape chat list rows."""
from __future__ import annotations

import hashlib
import re
import threading
import time
from datetime import datetime, timezone, timedelta
from typing import Any

from automation.adb_client import first_online_emulator, get_foreground_package, is_miso_package, tap
from automation.chat_list_scroll import clamp_chat_limit, gather_chat_list, seek_chat_row
from automation.anr_guard import dismiss_blocking_dialogs, ensure_emulator_responsive
from automation.screen_match import (
    chat_load_error_message,
    covering_block_message,
    dismiss_light_notices,
    find_chat_tab,
    find_partner_entry,
    find_retry_button,
    on_catalog_home,
)
from automation.uiautomator import (
    collect_nodes,
    dump_ui,
    launch_miso_app,
    open_partner_console,
    parse_bounds,
    press_back,
    tap_node,
)

KST = timezone(timedelta(hours=9))
_adb_lock = threading.Lock()

LOGIN_HINTS = ('로그인', '휴대폰', '인증번호', '시작하기')

CHAT_NOT_FOUND_MESSAGE = '선택한 채팅방을 찾지 못했습니다. 채팅 목록을 다시 열어 주세요.'
CHAT_REQUIRED_MESSAGE = '보낼 채팅방을 먼저 고르세요.'
DUPLICATE_CHAT_MESSAGE = '같은 이름 채팅이 여러 개'
DRAFT_IN_CHAT_MESSAGE = '미소 채팅방에 쓰던 글이 있어 목록으로 나가지 않았습니다.'
_COMPOSER_PLACEHOLDERS = ('메시지를 입력해주세요', '메세지를 입력해주세요', '메시지 입력')

_UNREAD_RE = re.compile(r'^(?:\d+|안\s*읽음|읽지\s*않음)$')
_CLOCK_RE = re.compile(r'\d{1,2}:\d{2}')
_DATE_RE = re.compile(r'\d+월\s*\d+일(?:\s*\([^)]+\))?')
_PRICE_RE = re.compile(r'[￦₩].*$')
_STATUS_BULLETS = ('•', '∙', '·')


def _is_time_label(part: str) -> bool:
    """목록에 보이는 시각·날짜. 상태 줄의 서비스일은 넣지 않는다."""
    text = (part or '').strip()
    if not text or '고객' in text or _has_status_bullet(text) or _UNREAD_RE.match(text):
        return False
    if _CLOCK_RE.search(text):
        return True
    return re.fullmatch(r'\d+월\s*\d+일(?:\s*\([^)]+\))?', text) is not None


def list_time_label(parts: list[str]) -> str:
    for part in parts:
        if _is_time_label(part):
            return part.strip()
    return ''


def _has_status_bullet(text: str) -> bool:
    return any(bullet in (text or '') for bullet in _STATUS_BULLETS)


def _split_status_bullet(line: str) -> tuple[str, str]:
    text = (line or '').strip()
    for bullet in _STATUS_BULLETS:
        if bullet in text:
            head, tail = text.split(bullet, 1)
            return head.strip(), tail.strip()
    return text, ''


class MisoChatError(RuntimeError):
    def __init__(self, message: str, code: str):
        super().__init__(message)
        self.code = code


def _now_iso() -> str:
    return datetime.now(KST).isoformat(timespec='seconds')


def normalize_customer_name(raw: str) -> str:
    name = re.sub(r'\s*고객\s*$', '', (raw or '').strip())
    return re.sub(r'\s+', ' ', name).strip()


def canonical_service_summary(text: str) -> str:
    """지역·유형·서비스일. 마지막 메시지·시각·안읽음은 넣지 않는다."""
    blob = _PRICE_RE.sub('', re.sub(r'\s+', ' ', (text or '')).strip()).strip()
    found = _DATE_RE.search(blob)
    date = ''
    type_part = blob
    if found:
        date = re.sub(r'\s+', '', found.group(0))
        type_part = f'{blob[: found.start()]} {blob[found.end() :]}'
    type_part = re.sub(r'\s+', ' ', type_part).strip(' •·-')
    return ' '.join(part for part in (type_part, date) if part)


def service_summary_from_status(status_line: str) -> str:
    _head, tail = _split_status_bullet(status_line)
    return canonical_service_summary(tail)


def stable_chat_id(name: str, summary: str) -> str:
    key = f'{normalize_customer_name(name)}|{canonical_service_summary(summary)}'
    return hashlib.sha256(key.encode('utf-8')).hexdigest()[:16]


def _chat_id(raw: str) -> str:
    """전체 문구 해시. 목록 구분값에는 쓰지 않는다."""
    return hashlib.sha256(raw.encode('utf-8')).hexdigest()[:16]


def _parse_status_label(status_line: str) -> str:
    head, _tail = _split_status_bullet(status_line)
    return head


_PREVIEW_MAX = 120


def is_profile_mark(text: str, bounds: str, row_bounds: str) -> bool:
    """프로필 동그라미 안의 한 글자. 이름 줄이 아니다."""
    blob = (text or '').strip()
    if len(blob) != 1 or blob.isdigit():
        return False
    box = parse_bounds(bounds)
    row = parse_bounds(row_bounds)
    if not box or not row:
        return False
    width, height = box[2] - box[0], box[3] - box[1]
    if width < 20 or height < 20 or width > 120 or height > 120:
        return False
    if abs(width - height) > 40:
        return False
    if box[0] > row[0] + max(1, row[2] - row[0]) * 0.28:
        return False
    return True


def _join_preview(parts: list[str]) -> str:
    text = ' '.join(part.strip() for part in parts if part and part.strip())
    text = re.sub(r'\s+', ' ', text).strip()
    return text[:_PREVIEW_MAX]


def _is_combined_desc(blob: str) -> bool:
    return '고객' in blob and _has_status_bullet(blob) and ',' in blob


def _center_y(box: tuple[int, int, int, int]) -> int:
    return (box[1] + box[3]) // 2


def _same_line(a: tuple[int, int, int, int], b: tuple[int, int, int, int]) -> bool:
    return abs(_center_y(a) - _center_y(b)) <= 24


def _assemble_row(
    *,
    name: str,
    time_label: str,
    preview: str,
    status_line: str,
    unread: bool,
    unread_count: int = 0,
    raw: str,
    bounds: str,
) -> dict[str, Any]:
    summary = service_summary_from_status(status_line)
    count = unread_count if unread_count > 0 else (1 if unread else 0)
    return {
        'chatId': stable_chat_id(name, summary),
        'title': name or '고객',
        'preview': preview or None,
        'updatedAt': time_label or None,
        'updatedAtLabel': time_label or None,
        'unread': count > 0,
        'unreadCount': count,
        'statusLabel': _parse_status_label(status_line) or None,
        'rawStatusText': status_line or None,
        'serviceSummary': summary,
        'rawContentDesc': raw,
        'bounds': bounds,
    }


def _row_from_csv(desc: str, bounds: str) -> dict[str, Any]:
    parts = [part.strip() for part in desc.split(',') if part.strip()]
    parts = [part for part in parts if not (len(part) == 1 and not _is_time_label(part))]
    name = next(
        (
            part
            for part in parts
            if '고객' in part and not _CLOCK_RE.search(part) and not _has_status_bullet(part)
        ),
        '',
    )
    time_label = list_time_label(parts)
    status_line = next((part for part in parts if _has_status_bullet(part)), '')
    preview = _join_preview(
        [
            part
            for part in parts
            if part not in (name, time_label, status_line)
            and not _UNREAD_RE.match(part)
            and '고객' not in part
            and not _is_time_label(part)
        ]
    )
    unread = any(_UNREAD_RE.match(part) for part in parts) or '안읽음' in desc or '안 읽음' in desc
    return _assemble_row(
        name=name,
        time_label=time_label,
        preview=preview,
        status_line=status_line,
        unread=unread,
        unread_count=_unread_count(parts, desc),
        raw=desc,
        bounds=bounds,
    )


def _unread_count(parts: list[str], raw: str) -> int:
    """안 읽음 숫자. 글자만 있으면 1, 없으면 0."""
    for part in parts:
        if part.isdigit():
            return int(part)
    if '안읽음' in raw or '안 읽음' in raw or '읽지 않음' in raw:
        return 1
    return 0


def _row_from_boxes(row) -> dict[str, Any] | None:
    """이름 줄·오른쪽 시각·그 아래 메시지·맨 아래 상태 줄."""
    raw = (row.get('content-desc') or '').strip()
    row_bounds = (row.get('bounds') or '').strip()
    pieces: list[tuple[str, tuple[int, int, int, int]]] = []
    for node in row.iter('node'):
        if node is row:
            continue
        blob = (node.get('text') or '').strip() or (node.get('content-desc') or '').strip()
        if not blob or _is_combined_desc(blob):
            continue
        box = parse_bounds(node.get('bounds') or '')
        if not box:
            continue
        if is_profile_mark(blob, node.get('bounds') or '', row_bounds):
            continue
        pieces.append((blob, box))
    if len(pieces) < 2:
        return None
    timed = [(blob, box) for blob, box in pieces if _is_time_label(blob)]
    time_blob, time_box = max(timed, key=lambda item: item[1][0]) if timed else ('', None)
    names = [
        (blob, box)
        for blob, box in pieces
        if '고객' in blob and not _has_status_bullet(blob) and len(blob) <= 24 and blob != time_blob
    ]
    if time_box is not None:
        same = [(blob, box) for blob, box in names if _same_line(box, time_box)]
        if same:
            names = same
    name_blob, name_box = min(names, key=lambda item: item[1][1]) if names else ('', None)
    if not name_blob:
        return None
    statuses = [
        (blob, box)
        for blob, box in pieces
        if blob not in (name_blob, time_blob) and (_has_status_bullet(blob) or '기한' in blob)
    ]
    status_blob, status_box = max(statuses, key=lambda item: item[1][1]) if statuses else ('', None)
    if not status_blob:
        return None
    preview_parts: list[tuple[int, str]] = []
    for blob, box in pieces:
        if blob in (name_blob, time_blob, status_blob):
            continue
        if name_box is not None and _center_y(box) <= name_box[3] - 8:
            continue
        if status_box is not None and _center_y(box) >= status_box[1] + 8:
            continue
        preview_parts.append((_center_y(box), blob))
    preview_parts.sort()
    unread = '안읽음' in raw or '안 읽음' in raw or any(_UNREAD_RE.match(blob) for blob, _box in pieces)
    return _assemble_row(
        name=name_blob,
        time_label=time_blob,
        preview=_join_preview([blob for _y, blob in preview_parts]),
        status_line=status_blob or '',
        unread=unread,
        unread_count=_unread_count([blob for blob, _box in pieces], raw),
        raw=raw,
        bounds=row_bounds,
    )


def parse_list_rows(root) -> list[dict[str, Any]]:
    rows: list[dict[str, Any]] = []
    seen: set[str] = set()
    for node in root.iter('node'):
        if node.get('clickable') != 'true':
            continue
        desc = (node.get('content-desc') or '').strip()
        if not desc:
            continue
        if ' 고객' not in desc and '고객,' not in desc:
            continue
        if not _has_status_bullet(desc) and '기한' not in desc:
            continue
        if desc in seen:
            continue
        seen.add(desc)
        placed = _row_from_boxes(node)
        rows.append(placed if placed is not None else _row_from_csv(desc, (node.get('bounds') or '').strip()))
    by_id: dict[str, int] = {}
    for row in rows:
        by_id[row['chatId']] = by_id.get(row['chatId'], 0) + 1
    if any(count > 1 for count in by_id.values()):
        raise MisoChatError(DUPLICATE_CHAT_MESSAGE, 'DUPLICATE_CHAT')
    remember_list_rows(rows)
    return rows


_ids_by_name: dict[str, set[str]] = {}
_summaries_by_name: dict[str, set[str]] = {}


def remember_list_rows(rows: list[dict[str, Any]]) -> None:
    for row in rows:
        name = normalize_customer_name(str(row.get('title') or ''))
        chat_id = str(row.get('chatId') or '')
        summary = str(row.get('serviceSummary') or '')
        if name and chat_id:
            _ids_by_name.setdefault(name, set()).add(chat_id)
        if name and summary:
            _summaries_by_name.setdefault(name, set()).add(summary)


def list_ids_for_name(name: str) -> set[str]:
    return set(_ids_by_name.get(normalize_customer_name(name), set()))


def summary_matching_room(name: str, date: str) -> str:
    """목록에 기억한 서비스 종류+날짜. 날짜가 하나와만 맞을 때 그 문구를 쓴다."""
    options = _summaries_by_name.get(normalize_customer_name(name), set())
    if not options:
        return ''
    compact = re.sub(r'\s+', '', date or '')
    if compact:
        hits = [item for item in options if compact in re.sub(r'\s+', '', item)]
        if len(hits) == 1:
            return hits[0]
        return ''
    if len(options) == 1:
        only = next(iter(options))
        if '청소' in only or '이사' in only:
            return only
    return ''


def _looks_like_login_screen(root) -> bool:
    blob = '\n'.join(
        f'{n.text}\n{n.content_desc}' for n in collect_nodes(root) if n.text or n.content_desc
    )
    hits = sum(1 for hint in LOGIN_HINTS if hint in blob)
    return hits >= 2


def _resource_tail(node) -> str:
    return (node.resource_id or '').rsplit('/', 1)[-1]


def _is_composer_node(node) -> bool:
    rid = _resource_tail(node)
    if rid == 'chat-composer-input' or 'composer' in rid:
        return True
    blob = f'{node.text} {node.content_desc}'
    return ('메시지' in blob or '메세지' in blob) and '입력' in blob


def composer_draft_text(root) -> str:
    """입력칸에 사람이 써 둔 글. 안내 문구만 있으면 빈 문자열."""
    nodes = collect_nodes(root)
    if not any(_is_composer_node(node) for node in nodes):
        return ''
    for node in nodes:
        if not _is_composer_node(node):
            continue
        text = (node.text or '').strip()
        if text and text not in _COMPOSER_PLACEHOLDERS:
            return text
    for node in root.iter('node'):
        if node.get('focused') != 'true':
            continue
        text = (node.get('text') or '').strip()
        if text and text not in _COMPOSER_PLACEHOLDERS:
            return text
    return ''


def classify_miso_screen(root) -> str:
    """대화 목록 / 채팅방 안 / 다른 탭 / 고객용 화면 / 알 수 없음.

    입력칸이 보이면 채팅방이다. 방 머리글은 목록 줄과 글자가 비슷해서,
    목록을 먼저 보면 보낸 직후에도 목록으로 잘못 읽힌다.
    """
    nodes = collect_nodes(root)
    in_room = any(
        _is_composer_node(node) or _resource_tail(node) == 'chat-header-title'
        for node in nodes
    )
    if in_room:
        return 'chat_room'
    try:
        if parse_list_rows(root):
            return 'chat_list'
    except MisoChatError:
        return 'chat_list'
    if on_catalog_home(root):
        return 'customer'
    if any(_resource_tail(node) == 'channel-list-title' and node.text == '대화' for node in nodes):
        return 'chat_list'
    if find_chat_tab(root):
        return 'other_tab'
    return 'unknown'


def find_room_back_button(root):
    """채팅방 왼쪽 위 뒤로. 입력칸은 고르지 않는다."""
    labeled: list = []
    corner: list = []
    for node in collect_nodes(root):
        if _is_composer_node(node):
            continue
        rid = _resource_tail(node)
        label = f'{node.text} {node.content_desc}'.strip()
        if rid in ('back-button', 'chat-header-back') or label in ('뒤로', '뒤로가기', '←'):
            if node.center:
                labeled.append(node)
            continue
        center = node.center
        if node.clickable and center and center[0] <= 120 and center[1] <= 180:
            corner.append(node)
    if labeled:
        return labeled[0]
    return corner[0] if corner else None


def _press_room_back(serial: str | None, root) -> None:
    button = find_room_back_button(root)
    if button is not None:
        tap_node(serial, button)
        return
    press_back(serial, 1)


def _exit_open_chat_room(serial: str | None, root):
    """채팅방이면 목록이 보이게 뒤로 나간다. 입력칸에 글이 있으면 나가지 않는다."""
    for _ in range(3):
        if classify_miso_screen(root) != 'chat_room':
            return root, None
        if composer_draft_text(root):
            return root, DRAFT_IN_CHAT_MESSAGE
        _press_room_back(serial, root)
        time.sleep(0.9)
        root = dump_ui(serial, 'miso-open-chats-back')
    if classify_miso_screen(root) == 'chat_room' and composer_draft_text(root):
        return root, DRAFT_IN_CHAT_MESSAGE
    if not find_chat_tab(root) and classify_miso_screen(root) not in ('chat_list', 'other_tab'):
        launch_miso_app(serial)
        root = dump_ui(serial, 'miso-open-chats-relaunch')
        root, blocked = _settle_screen(serial, root, 'miso-open-chats-relaunch')
        if blocked:
            return root, blocked
    return root, None


def _on_chat_list(root) -> bool:
    try:
        if parse_list_rows(root):
            return True
    except MisoChatError:
        return True
    for n in collect_nodes(root):
        if '대화하기' in n.content_desc and n.clickable:
            return True
        if n.text == '고객' and n.clickable:
            return True
    return False


def _tap_chat_tab(serial: str | None, root) -> None:
    node = find_chat_tab(root)
    if not node:
        raise MisoChatError('「대화하기」 탭을 찾지 못했습니다.', 'UI_CHANGED')
    tap_node(serial, node)
    time.sleep(1.8)


def _block_payload(message: str) -> dict[str, Any]:
    code = 'MISO_NOT_LOGGED_IN' if '로그인' in message else 'SCREEN_BLOCKED'
    return {'ok': False, 'error': message, 'code': code, 'items': []}


def _settle_screen(serial: str | None, root, tag: str):
    """안내 창을 닫거나, 서비스 목록이면 파트너 화면으로 들어간다."""
    blocked = covering_block_message(root)
    if blocked:
        return root, blocked
    if dismiss_light_notices(serial, root):
        time.sleep(0.8)
        root = dump_ui(serial, f'{tag}-notice')
        blocked = covering_block_message(root)
        if blocked:
            return root, blocked
    if on_catalog_home(root):
        open_partner_console(serial)
        root = dump_ui(serial, f'{tag}-partner')
        if on_catalog_home(root):
            entry = find_partner_entry(root)
            if entry and '시작하기' not in f'{entry.text} {entry.content_desc}':
                tap_node(serial, entry)
                time.sleep(1.6)
                root = dump_ui(serial, f'{tag}-partner-tab')
    return root, None


def _reload_chat_error(serial: str | None, root, tag: str):
    """대화 목록이 안 뜬 오류면 「다시 시도」를 한 번만 누른다."""
    if not chat_load_error_message(root):
        return root
    button = find_retry_button(root)
    if not button:
        return root
    tap_node(serial, button)
    time.sleep(6)
    return dump_ui(serial, f'{tag}-retry')


_hold_screen = threading.Event()


def hold_screen(active: bool) -> None:
    """순서 보내기 사이에 목록 감시가 화면을 나가지 않게 한다."""
    if active:
        _hold_screen.set()
    else:
        _hold_screen.clear()


def screen_held() -> bool:
    """보내기·열기처럼 사람이 시킨 작업이 화면을 잡고 있는지. 배경 화면 읽기는 아니다."""
    return _hold_screen.is_set()


def is_automation_active() -> bool:
    return _adb_lock.locked() or _hold_screen.is_set()


def release_stuck_automation() -> None:
    """동작 표시만 푼다. 새 작업은 새 잠금을 쓰고, 플레이어는 끄지 않는다."""
    global _adb_lock
    hold_screen(False)
    _adb_lock = threading.Lock()


def _open_chats_body(
    serial: str,
    *,
    force_launch: bool = False,
    gentle: bool = False,
    limit: int = 30,
    seek_id: str | None = None,
    known_root=None,
    match=None,
) -> dict[str, Any]:
    root = None
    if known_root is not None and seek_id:
        try:
            if parse_list_rows(known_root):
                root = known_root
        except MisoChatError as e:
            return {'ok': False, 'error': str(e), 'code': e.code, 'items': [], 'hasMore': False}
    if root is not None:
        return _finish_open_chats(serial, root, limit=limit, seek_id=seek_id, match=match)
    dismiss_blocking_dialogs(serial)
    foreground = get_foreground_package(serial)
    if foreground is None:
        dismiss_blocking_dialogs(serial)
        foreground = get_foreground_package(serial)

    if gentle and is_miso_package(foreground):
        pass
    elif not is_miso_package(foreground) or force_launch:
        launch_miso_app(serial)
        if not gentle and foreground is not None:
            press_back(serial, 2)

    root = dump_ui(serial, 'miso-open-chats')
    root, blocked = _settle_screen(serial, root, 'miso-open-chats')
    if blocked:
        return _block_payload(blocked)
    if _looks_like_login_screen(root):
        return {
            'ok': False,
            'error': '미소 파트너 앱에 로그인이 필요합니다. 에뮬레이터에서 로그인한 뒤 다시 시도해 주세요.',
            'code': 'MISO_NOT_LOGGED_IN',
            'items': [],
        }

    if classify_miso_screen(root) == 'chat_room':
        if seek_id:
            from automation.chat_extract import open_room_chat_id, parse_customer_name
            from automation.chat_open import already_in_requested_room

            title = parse_customer_name(root)
            if already_in_requested_room(
                open_room_chat_id(root),
                seek_id,
                list_ids_for_name(title),
            ):
                return {
                    'ok': True,
                    'alreadyOpen': True,
                    'items': [{'chatId': seek_id, 'title': title}],
                    'count': 1,
                    'hasMore': False,
                    'chatId': seek_id,
                    'openedAt': _now_iso(),
                    'screen': 'chat_room',
                }
        if match is not None:
            from automation.chat_extract import open_room_chat_id, parse_customer_name

            current_title = parse_customer_name(root)
            current_id = open_room_chat_id(root)
            if current_title and match({'title': current_title, 'chatId': current_id, 'serviceSummary': ''}):
                return {
                    'ok': True,
                    'items': [{'chatId': current_id, 'title': current_title}],
                    'count': 1,
                    'hasMore': False,
                    'chatId': current_id,
                    'openedAt': _now_iso(),
                    'screen': 'chat_room',
                }
        root, leave_error = _exit_open_chat_room(serial, root)
        if leave_error == DRAFT_IN_CHAT_MESSAGE:
            return {'ok': False, 'error': leave_error, 'code': 'CHAT_DRAFT', 'items': []}
        if leave_error:
            return _block_payload(leave_error)

    try:
        rows = parse_list_rows(root)
    except MisoChatError as e:
        return {'ok': False, 'error': str(e), 'code': e.code, 'items': []}
    if not rows and not _on_chat_list(root):
        try:
            _tap_chat_tab(serial, root)
        except MisoChatError as e:
            return {'ok': False, 'error': str(e), 'code': e.code, 'items': []}
        root = dump_ui(serial, 'miso-open-chats-after-tab')
        root, blocked = _settle_screen(serial, root, 'miso-open-chats-after-tab')
        if blocked:
            return _block_payload(blocked)
        if _looks_like_login_screen(root):
            return {
                'ok': False,
                'error': '미소 파트너 앱에 로그인이 필요합니다.',
                'code': 'MISO_NOT_LOGGED_IN',
                'items': [],
            }
        root = _reload_chat_error(serial, root, 'miso-open-chats-after-tab')
        try:
            rows = parse_list_rows(root)
        except MisoChatError as e:
            return {'ok': False, 'error': str(e), 'code': e.code, 'items': []}
    elif not rows:
        _tap_chat_tab(serial, root)
        time.sleep(1.2)
        root = dump_ui(serial, 'miso-open-chats-retry')
        root = _reload_chat_error(serial, root, 'miso-open-chats-retry')
        try:
            rows = parse_list_rows(root)
        except MisoChatError as e:
            return {'ok': False, 'error': str(e), 'code': e.code, 'items': []}

    if not rows and find_chat_tab(root) and not chat_load_error_message(root):
        time.sleep(4)
        root = dump_ui(serial, 'miso-open-chats-settle')
        root = _reload_chat_error(serial, root, 'miso-open-chats-settle')
        try:
            rows = parse_list_rows(root)
        except MisoChatError as e:
            return {'ok': False, 'error': str(e), 'code': e.code, 'items': []}

    error_message = chat_load_error_message(root)
    badge = 0
    tab = find_chat_tab(root)
    if tab:
        badge_match = re.match(r'\s*(\d+)', tab.content_desc or '')
        badge = int(badge_match.group(1)) if badge_match else 0
    if not rows and (error_message or badge > 0):
        return {
            'ok': False,
            'error': error_message
            or '미소 대화 화면에서 대화 목록을 불러오지 못했습니다.',
            'code': 'CHAT_SCREEN_ERROR',
            'items': [],
        }

    if not rows:
        return {
            'ok': False,
            'error': '채팅 목록을 읽지 못했습니다. 「대화하기」 탭·고객 목록을 확인해 주세요.',
            'code': 'UI_CHANGED',
            'items': [],
            'hasMore': False,
        }

    return _finish_open_chats(serial, root, limit=limit, seek_id=seek_id, match=match)


def _finish_open_chats(
    serial: str,
    root,
    *,
    limit: int,
    seek_id: str | None,
    match=None,
) -> dict[str, Any]:
    try:
        if match is not None:
            from automation.chat_list_scroll import ListMatchError, seek_matching_row

            try:
                found = seek_matching_row(serial, root, parse_list_rows, match)
            except ListMatchError as exc:
                return {
                    'ok': False,
                    'error': DUPLICATE_CHAT_MESSAGE,
                    'code': exc.code,
                    'items': [],
                    'hasMore': False,
                }
            if not found:
                return {
                    'ok': False,
                    'error': CHAT_NOT_FOUND_MESSAGE,
                    'code': 'CHAT_NOT_FOUND',
                    'items': [],
                    'hasMore': False,
                }
            tap_chat_row(serial, found)
            time.sleep(1.0)
            return {
                'ok': True,
                'items': [found],
                'count': 1,
                'hasMore': False,
                'chatId': found.get('chatId'),
                'openedAt': _now_iso(),
                'screen': 'chat_room',
            }
        if seek_id:
            found = seek_chat_row(serial, root, parse_list_rows, seek_id)
            if not found:
                return {
                    'ok': False,
                    'error': CHAT_NOT_FOUND_MESSAGE,
                    'code': 'CHAT_NOT_FOUND',
                    'items': [],
                    'hasMore': False,
                }
            rows = [found]
            has_more = False
        else:
            rows, has_more = gather_chat_list(serial, root, parse_list_rows, limit=limit)
    except MisoChatError as e:
        return {'ok': False, 'error': str(e), 'code': e.code, 'items': [], 'hasMore': False}

    if not rows:
        return {
            'ok': False,
            'error': '채팅 목록을 읽지 못했습니다. 「대화하기」 탭·고객 목록을 확인해 주세요.',
            'code': 'UI_CHANGED',
            'items': [],
            'hasMore': False,
        }

    return {
        'ok': True,
        'items': rows,
        'count': len(rows),
        'hasMore': has_more,
        'openedAt': _now_iso(),
        'screen': 'chat_list',
    }


def find_row_by_chat_id(rows: list[dict[str, Any]], chat_id: str) -> dict[str, Any] | None:
    return next((r for r in rows if r.get('chatId') == chat_id), None)


def tap_chat_row(serial: str | None, row: dict[str, Any]) -> None:
    bounds = parse_bounds(str(row.get('bounds') or ''))
    if not bounds:
        raise RuntimeError('채팅 행 좌표를 찾지 못했습니다.')
    x1, y1, x2, y2 = bounds
    tap(serial, (x1 + x2) // 2, (y1 + y2) // 2)


def open_chat_by_id(serial: str | None, chat_id: str, known_root=None, *, trust_top: bool = False) -> dict[str, Any]:
    """목록 맨 위부터 내려가며 그 방만 연다. 없으면 다른 방으로 바꾸지 않는다."""
    if trust_top:
        from automation.chat_list_scroll import seek_chat_row

        found = seek_chat_row(serial, known_root, parse_list_rows, chat_id, trust_top=True)
        if not found:
            raise MisoChatError(CHAT_NOT_FOUND_MESSAGE, 'CHAT_NOT_FOUND')
        tap_chat_row(serial, found)
        time.sleep(1.0)
        return found
    result = _open_chats_body(serial, gentle=True, seek_id=chat_id, known_root=known_root)
    if not result.get('ok'):
        raise MisoChatError(
            str(result.get('error') or CHAT_NOT_FOUND_MESSAGE),
            str(result.get('code') or 'CHAT_NOT_FOUND'),
        )
    if result.get('alreadyOpen'):
        return {'chatId': chat_id, 'title': str((result.get('items') or [{}])[0].get('title') or '')}
    rows: list[dict[str, Any]] = list(result.get('items') or [])
    row = find_row_by_chat_id(rows, chat_id)
    if not row:
        raise MisoChatError(CHAT_NOT_FOUND_MESSAGE, 'CHAT_NOT_FOUND')
    tap_chat_row(serial, row)
    time.sleep(1.0)
    return row


def return_to_chat_list() -> dict[str, Any]:
    """채팅 목록으로 나온다. 입력칸에 글이 있으면 나가지 않는다."""
    with _adb_lock:
        from automation.adb_client import first_online_emulator
        from automation.uiautomator import dump_ui

        device = first_online_emulator()
        if not device:
            return {'ok': False, 'error': '에뮬레이터(adb)가 연결되지 않았습니다.', 'code': 'BRIDGE_NOT_READY'}
        serial = device.serial
        root = dump_ui(serial, 'miso-return-list')
        if classify_miso_screen(root) != 'chat_room':
            return {'ok': True}
        _root, blocked = _exit_open_chat_room(serial, root)
        if blocked:
            return {'ok': False, 'error': blocked, 'code': 'DRAFT_IN_CHAT'}
        return {'ok': True}


def open_chats(*, force_launch: bool = False, limit: Any = None, match=None) -> dict[str, Any]:
    """Navigate to chat list and return parsed rows."""
    with _adb_lock:
        device = first_online_emulator()
        if not device:
            from automation.phone_source import phone_offline_message

            return {
                'ok': False,
                'error': phone_offline_message(
                    '에뮬레이터가 연결되지 않았습니다. PC에서 「청소비서 미소 연동」을 켠 뒤 다시 시도해 주세요.',
                ),
                'code': 'BRIDGE_NOT_READY',
                'items': [],
            }
        dismiss_blocking_dialogs(device.serial)
        blocked = ensure_emulator_responsive(device.serial)
        if blocked:
            return {
                'ok': False,
                'error': blocked,
                'code': 'ADB_ANR',
                'items': [],
            }
        return _open_chats_body(
            device.serial,
            force_launch=force_launch,
            gentle=True,
            limit=clamp_chat_limit(limit),
            match=match,
        )
