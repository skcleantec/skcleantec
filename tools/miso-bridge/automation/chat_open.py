"""이름 또는 채팅 번호로 그 방만 연다. 같은 이름이 여러 개면 열지 않는다."""
from __future__ import annotations

from typing import Any

from automation.chat_list import (
    MisoChatError,
    canonical_service_summary,
    normalize_customer_name,
    open_chat_by_id,
    open_chats,
)


def matching_chat_ids(
    items: list[dict[str, Any]],
    *,
    title: str,
    service_summary: str | None,
) -> list[str]:
    name = normalize_customer_name(title)
    wanted = canonical_service_summary(service_summary or '')
    found: list[str] = []
    for row in items:
        if normalize_customer_name(str(row.get('title') or '')) != name:
            continue
        if service_summary:
            summary = canonical_service_summary(str(row.get('serviceSummary') or row.get('rawStatusText') or ''))
            if summary != wanted:
                continue
        chat_id = str(row.get('chatId') or '')
        if chat_id and chat_id not in found:
            found.append(chat_id)
    return found


def already_in_requested_room(header_id: str, requested: str, name_ids: set[str]) -> bool:
    """지금 방이 그 번호면 목록으로 나가지 않는다. 같은 이름의 다른 방은 그대로 두지 않는다."""
    wanted = (requested or '').strip()
    if not wanted:
        return False
    if (header_id or '') == wanted:
        return True
    return wanted in name_ids and len(name_ids) == 1


def open_named_chat(
    *,
    chat_id: str | None = None,
    title: str | None = None,
    service_summary: str | None = None,
) -> dict[str, Any]:
    chosen = (chat_id or '').strip()
    if not chosen:
        if not (title or '').strip():
            return {'ok': False, 'error': '이름 또는 채팅 번호가 필요합니다.', 'code': 'BAD_REQUEST'}
        def _is_title(row: dict[str, Any]) -> bool:
            return bool(
                matching_chat_ids(
                    [row],
                    title=title or '',
                    service_summary=service_summary,
                )
            )

        listed = open_chats(match=_is_title)
        if not listed.get('ok'):
            return listed
        return {'ok': True, 'chatId': listed.get('chatId')}
    from automation.chat_extract import open_room_chat_id, parse_customer_name
    from automation.chat_list import list_ids_for_name
    from automation.emulator_launcher import our_emulator_serial
    from automation.uiautomator import dump_ui

    serial = our_emulator_serial()
    try:
        current = dump_ui(serial, 'miso-open-by-id')
        title = parse_customer_name(current)
        if already_in_requested_room(open_room_chat_id(current), chosen, list_ids_for_name(title)):
            return {'ok': True, 'chatId': chosen}
        open_chat_by_id(serial, chosen)
    except MisoChatError as exc:
        return {'ok': False, 'error': str(exc), 'code': getattr(exc, 'code', 'CHAT_NOT_FOUND')}
    return {'ok': True, 'chatId': chosen}
