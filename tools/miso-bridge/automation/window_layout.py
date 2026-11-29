"""LD플레이어 창을 CRM 오른쪽에 두는 크기. 창을 실제로 옮기는 일은 데스크톱 쪽에서 한다."""
from __future__ import annotations

from typing import Any

PHONE_WIDTH = 900
PHONE_HEIGHT = 1600
DEFAULT_SIDE_MENU_PX = 46


def player_window_rect(bounds: dict[str, Any] | None, *, side_menu_px: int = DEFAULT_SIDE_MENU_PX) -> dict[str, int]:
    """높이 = 작업 영역 높이. 폭 = 900×1600 비율에 LD 옆 메뉴를 더한 값."""
    screen = bounds or {}
    left = int(screen.get('availLeft', screen.get('left', 0)) or 0)
    top = int(screen.get('availTop', screen.get('top', 0)) or 0)
    height = int(screen.get('availHeight', screen.get('height', 1080)) or 1080)
    height = max(480, height)
    if screen.get('soomgoLeft') is not None:
        x = int(screen['soomgoLeft'])
    else:
        x = left + int(screen.get('crmWidth', 0) or 0)
    content_width = max(1, round(height * PHONE_WIDTH / PHONE_HEIGHT))
    menu = side_menu_px if 20 <= side_menu_px <= 120 else DEFAULT_SIDE_MENU_PX
    return {'x': x, 'y': top, 'width': content_width + menu, 'height': height}
