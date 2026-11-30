"""LD플레이어 반응 속도. 켜져 있으면 끄지 않고 애니메이션만 끈다."""
from __future__ import annotations

import ctypes
import threading

_lock = threading.Lock()
_animation_done = False
_offline_done = False
_note = ''

_SPEED_NOTE = '코어·메모리·프레임·소리는 LD플레이어가 꺼진 뒤에 맞춥니다.'
_GLOBAL_NOTE = '프레임·소리는 LD플레이어 전체 설정에서 바꾸지 못했습니다. 설정에서 프레임 30, 소리를 꺼 주세요.'


def total_memory_mb() -> int:
    if hasattr(ctypes, 'windll'):
        class _MemoryStatus(ctypes.Structure):
            _fields_ = [
                ('dwLength', ctypes.c_ulong),
                ('dwMemoryLoad', ctypes.c_ulong),
                ('ullTotalPhys', ctypes.c_ulonglong),
                ('ullAvailPhys', ctypes.c_ulonglong),
                ('ullTotalPageFile', ctypes.c_ulonglong),
                ('ullAvailPageFile', ctypes.c_ulonglong),
                ('ullTotalVirtual', ctypes.c_ulonglong),
                ('ullAvailVirtual', ctypes.c_ulonglong),
                ('ullAvailExtendedVirtual', ctypes.c_ulonglong),
            ]

        status = _MemoryStatus()
        status.dwLength = ctypes.sizeof(status)
        if ctypes.windll.kernel32.GlobalMemoryStatusEx(ctypes.byref(status)):
            return int(status.ullTotalPhys // (1024 * 1024))
    return 16384


def speed_targets(total_mb: int) -> tuple[int, int]:
    """16GB 미만이면 2코어·3072MB. ldconsole 가 3072 를 거부하면 2048 로 다시 시도한다."""
    if total_mb < 16 * 1024:
        return 2, 3072
    return 4, 4096


def speed_note() -> str:
    with _lock:
        return _note


def speed_state(*, running: bool) -> str:
    with _lock:
        if running and _animation_done:
            return 'done'
        if not running and _offline_done and _animation_done:
            return 'done'
        if _offline_done or _animation_done:
            return 'doing'
    return 'todo'


def apply_animation_off(serial: str | None) -> bool:
    """창 전환 애니메이션만 끈다. 플레이어는 끄지 않는다."""
    global _animation_done
    if not serial:
        return False
    with _lock:
        if _animation_done:
            return True
    from automation.adb_client import shell

    try:
        for key in ('window_animation_scale', 'transition_animation_scale', 'animator_duration_scale'):
            shell(serial, f'settings put global {key} 0', timeout=8)
        with _lock:
            _animation_done = True
            if not _offline_done:
                _note = _SPEED_NOTE
        return True
    except (RuntimeError, OSError):
        return False


def apply_offline_speed(install, index: int) -> bool:
    """꺼져 있을 때만 코어·메모리·프레임·소리를 맞춘다."""
    global _offline_done, _note
    from automation.ldplayer import is_running, run_ldconsole

    if is_running(install, index):
        with _lock:
            _note = _SPEED_NOTE
        return False
    cpu, memory = speed_targets(total_memory_mb())
    code, _out, _err = run_ldconsole(
        install,
        ['modify', '--index', str(index), '--cpu', str(cpu), '--memory', str(memory)],
        timeout=40,
    )
    if code != 0 and memory == 3072:
        code, _out, _err = run_ldconsole(
            install,
            ['modify', '--index', str(index), '--cpu', str(cpu), '--memory', '2048'],
            timeout=40,
        )
    global_code, _gout, _gerr = run_ldconsole(
        install,
        ['globalsetting', '--fps', '30', '--audio', '0'],
        timeout=20,
    )
    with _lock:
        _offline_done = code == 0
        if global_code != 0:
            _note = _GLOBAL_NOTE
        elif code == 0:
            _note = ''
    return code == 0


def remember_deferred() -> None:
    global _note
    with _lock:
        if not _offline_done:
            _note = _SPEED_NOTE
