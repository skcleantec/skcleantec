"""가상폰(에뮬레이터) 창. 새로 켠 직후 한 번만 최소화하고, 사용자가 열면 그대로 둔다."""
from __future__ import annotations

import ctypes
import sys
from ctypes import wintypes

from bridge_config import MISO_AVD

SW_RESTORE = 9
SW_MINIMIZE = 6
HWND_TOP = 0
SWP_SHOWWINDOW = 0x0040
_HUMAN_STAGES = frozenset({'no_miso', 'miso_logged_out'})
_user_opened = False
_minimized_hwnds: set[int] = set()
_revealed_reasons: set[str] = set()


class _Rect(ctypes.Structure):
    _fields_ = [
        ('left', ctypes.c_long),
        ('top', ctypes.c_long),
        ('right', ctypes.c_long),
        ('bottom', ctypes.c_long),
    ]


def reset_emulator_window_state() -> None:
    """테스트용. 프로세스 안의 창 정책만 비운다."""
    global _user_opened
    _user_opened = False
    _minimized_hwnds.clear()
    _revealed_reasons.clear()


def user_opened_emulator() -> bool:
    return _user_opened


def mark_user_opened() -> None:
    global _user_opened
    _user_opened = True


def _install_reveal_path():
    from desktop.config import APP_DATA_DIR

    return APP_DATA_DIR / 'reveal.install'


def note_install_screen_opened() -> None:
    """첫 설치 마법사·설치 화면 열기 직후. 트레이가 창을 앞으로 띄울 때까지 남긴다."""
    from desktop.config import ensure_app_data

    ensure_app_data()
    try:
        _install_reveal_path().write_text('1', encoding='utf-8')
    except OSError:
        pass


def install_reveal_pending() -> bool:
    try:
        return _install_reveal_path().is_file()
    except OSError:
        return False


def clear_install_reveal() -> None:
    try:
        _install_reveal_path().unlink()
    except OSError:
        pass


def _find_hwnd() -> int | None:
    if sys.platform != 'win32':
        return None
    user32 = ctypes.windll.user32
    needle = MISO_AVD.strip() or 'CbiseoMiso'
    found: list[int] = []

    @ctypes.WINFUNCTYPE(wintypes.BOOL, wintypes.HWND, wintypes.LPARAM)
    def visit(hwnd: int, _lparam: int) -> bool:
        length = user32.GetWindowTextLengthW(hwnd)
        if length <= 0:
            return True
        buffer = ctypes.create_unicode_buffer(length + 1)
        user32.GetWindowTextW(hwnd, buffer, length + 1)
        class_name = ctypes.create_unicode_buffer(128)
        user32.GetClassNameW(hwnd, class_name, 128)
        if class_name.value == 'ConsoleWindowClass':
            return True
        if needle in buffer.value:
            found.append(hwnd)
        return True

    user32.EnumWindows(visit, 0)
    return found[0] if found else None


def _show_window(hwnd: int, cmd: int) -> None:
    if sys.platform != 'win32':
        return
    ctypes.windll.user32.ShowWindow(hwnd, cmd)


def _is_iconic(hwnd: int) -> bool:
    if sys.platform != 'win32':
        return False
    return bool(ctypes.windll.user32.IsIconic(hwnd))


def _restore_and_focus(hwnd: int, anchor=None) -> None:
    if sys.platform != 'win32':
        return
    user32 = ctypes.windll.user32
    user32.ShowWindow(hwnd, SW_RESTORE)
    rect = _Rect()
    user32.GetWindowRect(hwnd, ctypes.byref(rect))
    width = max(320, rect.right - rect.left)
    height = max(480, rect.bottom - rect.top)
    x = rect.left
    y = rect.top
    if anchor is not None:
        try:
            anchor.update_idletasks()
            x = int(anchor.winfo_rootx()) + int(anchor.winfo_width()) + 8
            y = int(anchor.winfo_rooty())
        except Exception:
            pass
    user32.SetWindowPos(hwnd, HWND_TOP, x, y, width, height, SWP_SHOWWINDOW)
    foreground = user32.GetForegroundWindow()
    foreground_thread = user32.GetWindowThreadProcessId(foreground, None)
    target_thread = user32.GetWindowThreadProcessId(hwnd, None)
    attached = False
    if foreground_thread and target_thread and foreground_thread != target_thread:
        attached = bool(user32.AttachThreadInput(foreground_thread, target_thread, True))
    user32.BringWindowToTop(hwnd)
    user32.SetForegroundWindow(hwnd)
    if attached:
        user32.AttachThreadInput(foreground_thread, target_thread, False)


def _reveal_reason(setup_stage: str, install_reveal: bool) -> str:
    if install_reveal:
        return 'install'
    if setup_stage in _HUMAN_STAGES:
        return setup_stage
    return ''


def sync_emulator_visibility(
    *,
    setup_stage: str = '',
    automation_active: bool = False,
    always_visible: bool = False,
    install_reveal: bool = False,
) -> str:
    """leave | show. LD플레이어 창은 최소화하거나 크기를 바꾸지 않는다."""
    del always_visible
    if automation_active:
        return 'leave'
    reason = _reveal_reason(setup_stage, install_reveal)
    if reason and reason not in _revealed_reasons:
        ok, _message = bring_emulator_to_front(None)
        if not ok:
            return 'leave'
        _revealed_reasons.add(reason)
        return 'show'
    return 'leave'


def minimize_emulator_window() -> None:
    """호환용. 같은 핸들은 한 번만 최소화한다."""
    sync_emulator_visibility()


def _focus_without_resize(hwnd: int) -> None:
    """최소화만 풀고 앞으로 가져온다. 창 크기는 바꾸지 않는다."""
    if sys.platform != 'win32':
        return
    user32 = ctypes.windll.user32
    user32.ShowWindow(hwnd, SW_RESTORE)
    foreground = user32.GetForegroundWindow()
    foreground_thread = user32.GetWindowThreadProcessId(foreground, None)
    target_thread = user32.GetWindowThreadProcessId(hwnd, None)
    attached = False
    if foreground_thread and target_thread and foreground_thread != target_thread:
        attached = bool(user32.AttachThreadInput(foreground_thread, target_thread, True))
    user32.BringWindowToTop(hwnd)
    user32.SetForegroundWindow(hwnd)
    if attached:
        user32.AttachThreadInput(foreground_thread, target_thread, False)


def _window_alive(hwnd: int) -> bool:
    if sys.platform != 'win32' or not hwnd:
        return False
    return bool(ctypes.windll.user32.IsWindow(hwnd))


def _find_titled_hwnd(needle: str) -> int | None:
    if sys.platform != 'win32' or not needle:
        return None
    user32 = ctypes.windll.user32
    found: list[int] = []

    @ctypes.WINFUNCTYPE(wintypes.BOOL, wintypes.HWND, wintypes.LPARAM)
    def visit(hwnd: int, _lparam: int) -> bool:
        length = user32.GetWindowTextLengthW(hwnd)
        if length <= 0:
            return True
        buffer = ctypes.create_unicode_buffer(length + 1)
        user32.GetWindowTextW(hwnd, buffer, length + 1)
        class_name = ctypes.create_unicode_buffer(128)
        user32.GetClassNameW(hwnd, class_name, 128)
        if class_name.value == 'ConsoleWindowClass':
            return True
        if needle in buffer.value:
            found.append(hwnd)
        return True

    user32.EnumWindows(visit, 0)
    return found[0] if found else None


def arrange_player_window(bounds: dict) -> dict:
    """CRM 오른쪽에 LD플레이어를 붙인다. 최소화돼 있으면 풀고 앞으로 가져온다."""
    from automation.window_layout import player_window_rect

    if sys.platform != 'win32':
        return {'ok': False, 'error': 'LD플레이어 창은 Windows에서만 옮길 수 있습니다.'}
    hwnd = _player_hwnd()
    if not hwnd:
        return {'ok': False, 'error': 'LD플레이어 창을 찾지 못했습니다.'}
    user32 = ctypes.windll.user32
    if _is_iconic(hwnd):
        user32.ShowWindow(hwnd, SW_RESTORE)
    rect = player_window_rect(bounds, side_menu_px=_side_menu_px(hwnd))
    user32.SetWindowPos(hwnd, HWND_TOP, rect['x'], rect['y'], rect['width'], rect['height'], SWP_SHOWWINDOW)
    _focus_without_resize(hwnd)
    placed = _Rect()
    user32.GetWindowRect(hwnd, ctypes.byref(placed))
    return {
        'ok': True,
        'x': int(placed.left),
        'y': int(placed.top),
        'width': int(placed.right - placed.left),
        'height': int(placed.bottom - placed.top),
    }


def _player_hwnd() -> int:
    from automation.ldplayer import instance_by_index
    from automation.phone_source import ldplayer_index, ldplayer_install

    install, _how = ldplayer_install()
    hwnd = 0
    title = 'LDPlayer'
    if install is not None:
        row = instance_by_index(install, ldplayer_index())
        if row is not None:
            hwnd = row.top_hwnd
            title = row.name or title
    if not _window_alive(hwnd):
        hwnd = _find_titled_hwnd(title) or _find_titled_hwnd('LDPlayer') or 0
    return int(hwnd or 0)


def _side_menu_px(hwnd: int) -> int:
    from automation.window_layout import DEFAULT_SIDE_MENU_PX, PHONE_HEIGHT, PHONE_WIDTH

    rect = _Rect()
    if not ctypes.windll.user32.GetWindowRect(hwnd, ctypes.byref(rect)):
        return DEFAULT_SIDE_MENU_PX
    width = rect.right - rect.left
    height = rect.bottom - rect.top
    if height < 400 or width < 200:
        return DEFAULT_SIDE_MENU_PX
    extra = int(width - round(height * PHONE_WIDTH / PHONE_HEIGHT))
    if 20 <= extra <= 120:
        return extra
    return DEFAULT_SIDE_MENU_PX


def bring_emulator_to_front(anchor=None) -> tuple[bool, str]:
    """LD플레이어 창을 앞으로만 가져온다. 크기는 바꾸지 않는다."""
    del anchor
    return _bring_ldplayer_to_front()


def _bring_ldplayer_to_front() -> tuple[bool, str]:
    if sys.platform != 'win32':
        return False, 'LD플레이어 창은 Windows에서만 앞으로 띄울 수 있습니다.'
    hwnd = _player_hwnd()
    if not hwnd:
        return False, 'LD플레이어 창을 찾지 못했습니다. 잠시 후 다시 눌러 주세요.'
    mark_user_opened()
    _focus_without_resize(hwnd)
    return True, 'LD플레이어 화면을 앞으로 가져왔습니다.'
