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
    from automation.emulator_launcher import our_emulator_serial

    try:
        open_chat_by_id(our_emulator_serial(), chosen)
    except MisoChatError as exc:
        return {'ok': False, 'error': str(exc), 'code': getattr(exc, 'code', 'CHAT_NOT_FOUND')}
    return {'ok': True, 'chatId': chosen}
