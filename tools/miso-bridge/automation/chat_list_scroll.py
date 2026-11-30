"""대화 목록을 아래로 넘기며 모은다. 가로는 움직이지 않는다."""
from __future__ import annotations

import re
import time
from typing import Any, Callable

from automation.adb_client import shell
from automation.uiautomator import dump_ui

DEFAULT_CHAT_LIMIT = 30
MAX_CHAT_LIMIT = 200
LIST_BUDGET_SEC = 150.0
_SWIPE_MS = 420
_AFTER_SWIPE_SEC = 0.15
_JUMP_GAP_SEC = _AFTER_SWIPE_SEC
_screen_of: dict[str, int] = {}
_top_chat_id = ''
_top_ready_until = 0.0

ReadRows = Callable[[Any], list[dict[str, Any]]]


def clamp_chat_limit(raw: Any) -> int:
    """없으면 30, 최대 200."""
    if raw is None or raw is False or raw == '':
        return DEFAULT_CHAT_LIMIT
    try:
        value = int(raw)
    except (TypeError, ValueError):
        return DEFAULT_CHAT_LIMIT
    if value < 1:
        return 1
    return min(value, MAX_CHAT_LIMIT)


def append_new_rows(collected: list[dict[str, Any]], page: list[dict[str, Any]]) -> int:
    """chatId 가 이미 있으면 뺀다. 처음 본 줄은 위에서부터 순서를 유지한다."""
    seen = {str(row.get('chatId') or '') for row in collected}
    added = 0
    for row in page:
        chat_id = str(row.get('chatId') or '')
        if not chat_id or chat_id in seen:
            continue
        seen.add(chat_id)
        collected.append(row)
        added += 1
    return added


def list_swipe_points(width: int, height: int, *, toward: str) -> tuple[int, int, int]:
    """세로로만 움직인다. 거리는 화면 높이의 약 70%이고, 목록 안에서 끝난다."""
    width = max(1, width)
    height = max(1, height)
    x = width // 2
    top = max(1, int(height * 0.20))
    bottom = max(top + 1, int(height * 0.80))
    distance = max(1, int(height * 0.70))
    if toward == 'older':
        start_y = bottom
        end_y = max(top, start_y - distance)
    else:
        start_y = top
        end_y = min(bottom, start_y + distance)
    if start_y == end_y:
        end_y = min(bottom, start_y + 1)
    return x, start_y, end_y


def page_ends_list(
    added: int,
    *,
    scrolled: bool,
    page_changed: bool = True,
    stalls: int = 0,
    max_stalls: int = 2,
) -> bool:
    """넘긴 뒤에 새 줄이 없으면 목록 끝이다.

    화면이 그대로면 제스처가 안 먹은 것이라, 몇 번은 더 넘긴 뒤에 끝으로 본다.
    """
    if not scrolled or added > 0:
        return False
    if not page_changed and stalls < max_stalls:
        return False
    return True


def has_more_after(*, reached_end: bool) -> bool:
    return not reached_end


def reset_screen_memory() -> None:
    global _top_chat_id, _top_ready_until
    _screen_of.clear()
    _top_chat_id = ''
    _top_ready_until = 0.0


def mark_list_at_top(seconds: float = 25.0) -> None:
    global _top_ready_until
    _top_ready_until = time.monotonic() + seconds


def clear_list_at_top() -> None:
    global _top_ready_until
    _top_ready_until = 0.0


def list_recently_at_top() -> bool:
    return bool(_top_chat_id) and time.monotonic() < _top_ready_until


def note_seen_page(page: list[dict[str, Any]], index: int) -> None:
    """chatId 가 처음 보인 화면(넘긴 횟수). 더 아래 화면의 겹침은 덮어쓰지 않는다."""
    global _top_chat_id
    if index == 0 and page:
        _top_chat_id = str(page[0].get('chatId') or _top_chat_id)
    for row in page:
        chat_id = str(row.get('chatId') or '')
        if not chat_id or chat_id in _screen_of:
            continue
        _screen_of[chat_id] = index


def screen_index_for(chat_id: str) -> int | None:
    return _screen_of.get((chat_id or '').strip())


def _screen_size(serial: str | None) -> tuple[int, int]:
    try:
        raw = shell(serial, 'wm size', timeout=8)
    except (RuntimeError, OSError):
        return 900, 1600
    match = re.search(r'(\d+)x(\d+)', raw or '')
    if not match:
        return 900, 1600
    return int(match.group(1)), int(match.group(2))


def _swipe(serial: str | None, *, toward: str, size: tuple[int, int]) -> None:
    x, start_y, end_y = list_swipe_points(size[0], size[1], toward=toward)
    shell(serial, f'input swipe {x} {start_y} {x} {end_y} {_SWIPE_MS}', timeout=12)


def _read(root, read_rows: ReadRows) -> list[dict[str, Any]]:
    return list(read_rows(root) or [])


def _first_id(rows: list[dict[str, Any]]) -> str:
    if not rows:
        return ''
    return str(rows[0].get('chatId') or '')


def _page_ids(rows: list[dict[str, Any]]) -> tuple[str, ...]:
    return tuple(str(row.get('chatId') or '') for row in rows)


def _read_or_settle(serial: str | None, root, read_rows: ReadRows, tag: str):
    """같은 화면에서 같은 방이 겹쳐 보이면 한 번 더 읽고, 그래도 같으면 그대로 오류."""
    if root is None:
        root = dump_ui(serial, tag)
    try:
        return root, _read(root, read_rows)
    except Exception as exc:
        if getattr(exc, 'code', '') != 'DUPLICATE_CHAT':
            raise
        time.sleep(0.45)
        nxt = dump_ui(serial, tag)
        return nxt, _read(nxt, read_rows)


def ensure_list_top(serial: str | None, root, read_rows: ReadRows):
    """이미 맨 위면 한 번만 확인하고, 아니면 맨 위에 닿을 때까지 올린다."""
    size = _screen_size(serial)
    root, before = _read_or_settle(serial, root, read_rows, 'miso-chat-list-top')
    if not before:
        return root
    _swipe(serial, toward='newer', size=size)
    time.sleep(_AFTER_SWIPE_SEC)
    current = dump_ui(serial, 'miso-chat-list-top')
    current, after = _read_or_settle(serial, current, read_rows, 'miso-chat-list-top')
    if _first_id(before) == _first_id(after):
        # 맨 위에서 아래로 당기면 새로고침이 걸려 다음 넘김이 무시될 수 있다.
        time.sleep(0.9)
        return dump_ui(serial, 'miso-chat-list-top')
    root = current
    for _ in range(24):
        _swipe(serial, toward='newer', size=size)
        time.sleep(_AFTER_SWIPE_SEC)
        nxt = dump_ui(serial, 'miso-chat-list-top')
        nxt, page = _read_or_settle(serial, nxt, read_rows, 'miso-chat-list-top')
        if _first_id(page) == _first_id(_read(root, read_rows)):
            time.sleep(0.9)
            return dump_ui(serial, 'miso-chat-list-top')
        root = nxt
    return root


def _restore_top(serial: str | None, scrolls: int, size: tuple[int, int]) -> None:
    count = max(0, scrolls)
    for _ in range(count):
        _swipe(serial, toward='newer', size=size)
        time.sleep(0.2)
    if count:
        time.sleep(0.6)
        mark_list_at_top()


def gather_chat_list(
    serial: str | None,
    root,
    read_rows: ReadRows,
    *,
    limit: int,
) -> tuple[list[dict[str, Any]], bool]:
    """맨 위부터 limit 까지 모은다. 끝나면 목록을 다시 맨 위로 올린다."""
    limit = clamp_chat_limit(limit)
    size = _screen_size(serial)
    root = ensure_list_top(serial, root, read_rows)
    collected: list[dict[str, Any]] = []
    root, page = _read_or_settle(serial, root, read_rows, 'miso-chat-list-more')
    note_seen_page(page, 0)
    append_new_rows(collected, page)
    if len(collected) >= limit:
        mark_list_at_top()
        return collected[:limit], True
    deadline = time.monotonic() + LIST_BUDGET_SEC
    scrolls = 0
    stalls = 0
    previous_ids = _page_ids(page)
    try:
        while time.monotonic() < deadline:
            _swipe(serial, toward='older', size=size)
            scrolls += 1
            time.sleep(_AFTER_SWIPE_SEC if stalls == 0 else 0.35)
            root = dump_ui(serial, 'miso-chat-list-more')
            try:
                root, page = _read_or_settle(serial, root, read_rows, 'miso-chat-list-more')
            except Exception as exc:
                if getattr(exc, 'code', '') != 'DUPLICATE_CHAT' or stalls >= 2:
                    raise
                stalls += 1
                continue
            note_seen_page(page, scrolls)
            added = append_new_rows(collected, page)
            if len(collected) >= limit:
                return collected[:limit], True
            ids = _page_ids(page)
            page_changed = bool(ids) and ids != previous_ids
            if not ids and previous_ids:
                page_changed = False
            if page_ends_list(
                added,
                scrolled=True,
                page_changed=page_changed,
                stalls=stalls,
            ):
                return collected, False
            stalls = 0 if added > 0 or page_changed else stalls + 1
            previous_ids = ids or previous_ids
        return collected[:limit], True
    finally:
        _restore_top(serial, scrolls + 2, size)


def _row_on_page(page: list[dict[str, Any]], chat_id: str) -> dict[str, Any] | None:
    for row in page:
        if str(row.get('chatId') or '') == chat_id:
            return row
    return None


def _jump_older(serial: str | None, size: tuple[int, int], count: int) -> None:
    clear_list_at_top()
    for _ in range(max(0, count)):
        _swipe(serial, toward='older', size=size)
        time.sleep(_JUMP_GAP_SEC)


def _align_top(serial: str | None, root, read_rows: ReadRows, hint: int):
    """기억한 맨 위면 그대로 두고, 아니면 그쪽으로 올린 뒤 확인한다."""
    _root, page = _read_or_settle(serial, root, read_rows, 'miso-chat-list-top')
    if _top_chat_id and _first_id(page) == _top_chat_id:
        return root
    size = _screen_size(serial)
    _jump_newer = hint + 2
    for _ in range(max(4, _jump_newer)):
        _swipe(serial, toward='newer', size=size)
        time.sleep(_JUMP_GAP_SEC)
    time.sleep(0.35)
    current = dump_ui(serial, 'miso-chat-list-top')
    current, after = _read_or_settle(serial, current, read_rows, 'miso-chat-list-top')
    if _top_chat_id and _first_id(after) == _top_chat_id:
        return current
    return ensure_list_top(serial, current, read_rows)


def _seek_remembered(
    serial: str | None,
    root,
    read_rows: ReadRows,
    chat_id: str,
    hint: int,
    *,
    trust_top: bool = False,
) -> dict[str, Any] | None:
    """기억한 화면까지 읽고 넘긴 뒤, 그 화면과 앞뒤 한 화면만 읽는다."""
    size = _screen_size(serial)
    if not trust_top:
        root = _align_top(serial, root, read_rows, hint)
    _jump_older(serial, size, hint)
    root = dump_ui(serial, 'miso-chat-list-seek')
    root, page = _read_or_settle(serial, root, read_rows, 'miso-chat-list-seek')
    found = _row_on_page(page, chat_id)
    if found:
        return found
    _swipe(serial, toward='older', size=size)
    time.sleep(_AFTER_SWIPE_SEC)
    root = dump_ui(serial, 'miso-chat-list-seek')
    root, page = _read_or_settle(serial, root, read_rows, 'miso-chat-list-seek')
    found = _row_on_page(page, chat_id)
    if found:
        return found
    _swipe(serial, toward='newer', size=size)
    time.sleep(_JUMP_GAP_SEC)
    _swipe(serial, toward='newer', size=size)
    time.sleep(_AFTER_SWIPE_SEC)
    root = dump_ui(serial, 'miso-chat-list-seek')
    _root, page = _read_or_settle(serial, root, read_rows, 'miso-chat-list-seek')
    found = _row_on_page(page, chat_id)
    return found


class ListMatchError(RuntimeError):
    def __init__(self, code: str):
        super().__init__(code)
        self.code = code


def seek_matching_row(
    serial: str | None,
    root,
    read_rows: ReadRows,
    predicate,
) -> dict[str, Any] | None:
    """맨 위부터 조건에 맞는 첫 줄을 찾는다. 같은 화면에 두 줄이면 더 내리지 않는다."""
    size = _screen_size(serial)
    try:
        root, page = _read_or_settle(serial, root, read_rows, 'miso-chat-list-seek')
    except Exception as exc:
        if getattr(exc, 'code', '') == 'DUPLICATE_CHAT':
            raise ListMatchError('DUPLICATE_CHAT') from exc
        raise
    hits = [row for row in page if predicate(row)]
    if len(hits) > 1:
        raise ListMatchError('DUPLICATE_CHAT')
    if len(hits) == 1:
        return hits[0]
    root = ensure_list_top(serial, root, read_rows)
    deadline = time.monotonic() + LIST_BUDGET_SEC
    previous: tuple[str, ...] | None = None
    scrolls = 0
    stalls = 0
    found: dict[str, Any] | None = None
    try:
        while time.monotonic() < deadline:
            root, page = _read_or_settle(serial, root, read_rows, 'miso-chat-list-seek')
            hits = [row for row in page if predicate(row)]
            if len(hits) > 1:
                raise ListMatchError('DUPLICATE_CHAT')
            if len(hits) == 1:
                found = hits[0]
                return found
            ids = _page_ids(page)
            if previous is not None and ids == previous:
                stalls += 1
                if stalls > 2:
                    return None
            else:
                stalls = 0
            previous = ids
            _swipe(serial, toward='older', size=size)
            scrolls += 1
            time.sleep(_AFTER_SWIPE_SEC if stalls == 0 else 0.35)
            root = dump_ui(serial, 'miso-chat-list-seek')
        return None
    finally:
        if found is None:
            _restore_top(serial, scrolls + 2, size)


def seek_chat_row(
    serial: str | None,
    root,
    read_rows: ReadRows,
    chat_id: str,
    *,
    trust_top: bool = False,
) -> dict[str, Any] | None:
    """맨 위부터 내려가며 chatId 줄을 찾는다. 없으면 None."""
    target = (chat_id or '').strip()
    if not target:
        return None
    root, page = _read_or_settle(serial, root, read_rows, 'miso-chat-list-seek')
    found = _row_on_page(page, target)
    if found is not None:
        return found
    hint = screen_index_for(target)
    if hint is not None:
        found = _seek_remembered(
            serial, root, read_rows, target, hint, trust_top=trust_top and hint > 0
        )
        if found is not None:
            return found
    size = _screen_size(serial)
    root = ensure_list_top(serial, root, read_rows)
    deadline = time.monotonic() + LIST_BUDGET_SEC
    previous: tuple[str, ...] | None = None
    scrolls = 0
    stalls = 0
    found: dict[str, Any] | None = None
    try:
        while time.monotonic() < deadline:
            root, page = _read_or_settle(serial, root, read_rows, 'miso-chat-list-seek')
            for row in page:
                if str(row.get('chatId') or '') == target:
                    found = row
                    return found
            ids = _page_ids(page)
            if previous is not None and ids == previous:
                stalls += 1
                if stalls > 2:
                    return None
            else:
                stalls = 0
            previous = ids
            _swipe(serial, toward='older', size=size)
            scrolls += 1
            time.sleep(_AFTER_SWIPE_SEC if stalls == 0 else 0.35)
            root = dump_ui(serial, 'miso-chat-list-seek')
        return None
    finally:
        if found is None:
            _restore_top(serial, scrolls + 2, size)
