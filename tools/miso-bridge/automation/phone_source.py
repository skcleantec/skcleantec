"""폰 고르기. phoneSource 가 ldplayer 이면 LD플레이어, avd 이면 기존 가상폰."""
from __future__ import annotations

import time

from automation.adb_client import AdbDevice, list_devices, shell
from pathlib import Path

from automation.ldplayer import (
    ADB_LOCAL_NOTE,
    FIX_RESOLUTION_NOTE,
    LOCALE_NOTE,
    TIMEZONE_NOTE,
    WM_SIZE_NOTE,
    ConnectResult,
    connect_player,
    discover_install_dir,
    format_resolution,
    is_running,
    launch,
    modify_resolution,
    quit_instance,
    read_configured_resolution,
    read_wm_size,
    resolution_matches,
)
from bridge_config import MISO_AVD

PHONE_LDPLAYER = 'ldplayer'
PHONE_AVD = 'avd'
PHONE_NAMES = {
    PHONE_LDPLAYER: 'LD플레이어',
    PHONE_AVD: '가상폰',
}
_SEOUL = 'Asia/Seoul'
_CONNECT_TTL_SEC = 3.0
_connect_cache: tuple[float, ConnectResult] | None = None


def reset_phone_cache() -> None:
    global _connect_cache
    _connect_cache = None


def _load() -> dict:
    from desktop.config import load_config

    return load_config()


def _save(data: dict) -> None:
    from desktop.config import save_config

    save_config(data)


def ensure_phone_config() -> dict:
    cfg = _load()
    changed = False
    raw = str(cfg.get('phoneSource') or '').strip().lower()
    found = None
    how = ''
    if raw not in (PHONE_LDPLAYER, PHONE_AVD):
        found, how = discover_install_dir()
        raw = PHONE_LDPLAYER if found is not None else PHONE_AVD
        cfg['phoneSource'] = raw
        changed = True
    block = cfg.get('ldplayer')
    if not isinstance(block, dict):
        block = {}
        cfg['ldplayer'] = block
        changed = True
    if 'index' not in block:
        block['index'] = 0
        changed = True
    if raw == PHONE_LDPLAYER and not str(block.get('installDir') or '').strip():
        if found is None:
            found, how = discover_install_dir()
        if found is not None:
            block['installDir'] = str(found)
            block['foundBy'] = how
            changed = True
    if changed:
        _save(cfg)
    return cfg


def phone_source() -> str:
    raw = str(ensure_phone_config().get('phoneSource') or '').strip().lower()
    if raw == PHONE_LDPLAYER:
        return PHONE_LDPLAYER
    return PHONE_AVD


def using_ldplayer() -> bool:
    return phone_source() == PHONE_LDPLAYER


def phone_name(source: str | None = None) -> str:
    key = source or phone_source()
    return PHONE_NAMES.get(key, PHONE_NAMES[PHONE_AVD])


def ldplayer_index() -> int:
    block = ensure_phone_config().get('ldplayer')
    if not isinstance(block, dict):
        return 0
    try:
        return int(block.get('index', 0))
    except (TypeError, ValueError):
        return 0


def ldplayer_install() -> tuple[Path | None, str]:
    block = ensure_phone_config().get('ldplayer')
    configured = ''
    if isinstance(block, dict):
        configured = str(block.get('installDir') or '').strip()
    return discover_install_dir(configured=configured)


def _named_avd_serial() -> str | None:
    for device in list_devices():
        if not device.serial.startswith('emulator-') or device.state != 'device':
            continue
        try:
            name = shell(device.serial, 'getprop ro.boot.qemu.avd_name', timeout=8).strip()
        except (RuntimeError, OSError):
            continue
        if name == MISO_AVD:
            return device.serial
    return None


def _first_emulator_serial() -> str | None:
    for device in list_devices():
        if device.serial.startswith('emulator-') and device.state == 'device':
            return device.serial
    return None


def _ld_connect(*, force: bool = False) -> ConnectResult:
    global _connect_cache
    now = time.time()
    if not force and _connect_cache and now - _connect_cache[0] < _CONNECT_TTL_SEC:
        return _connect_cache[1]
    install, _how = ldplayer_install()
    if install is None:
        result = ConnectResult(serial=None, notes=['LD플레이어를 찾지 못했습니다.'])
    else:
        result = connect_player(install, ldplayer_index())
    _connect_cache = (now, result)
    return result


def our_phone_serial() -> str | None:
    if using_ldplayer():
        return _ld_connect().serial
    return _named_avd_serial()


def command_device() -> AdbDevice | None:
    if using_ldplayer():
        serial = _ld_connect().serial
        if not serial:
            return None
        return AdbDevice(serial=serial, state='device')
    serial = _named_avd_serial() or _first_emulator_serial()
    if not serial:
        return None
    return AdbDevice(serial=serial, state='device')


def player_installed() -> bool:
    if not using_ldplayer():
        from bridge_config import resolve_emulator

        return resolve_emulator().is_file()
    install, _how = ldplayer_install()
    return install is not None


def player_running() -> bool:
    if not using_ldplayer():
        return our_phone_serial() is not None
    install, _how = ldplayer_install()
    if install is None:
        return False
    try:
        return is_running(install, ldplayer_index())
    except OSError:
        return False


def phone_window_online() -> bool:
    if using_ldplayer():
        return player_running()
    return our_phone_serial() is not None


def _configured_size() -> tuple[int | None, int | None, int | None]:
    install, _how = ldplayer_install()
    if install is None:
        return None, None, None
    try:
        return read_configured_resolution(install, ldplayer_index())
    except OSError:
        return None, None, None


def phone_status_fields(*, serial: str | None) -> dict:
    source = phone_source()
    if source != PHONE_LDPLAYER:
        resolution = ''
        if serial:
            wm = read_wm_size(serial)
            if wm:
                resolution = format_resolution(wm[0], wm[1])
        return {
            'phoneSource': PHONE_AVD,
            'phoneName': PHONE_NAMES[PHONE_AVD],
            'resolution': resolution,
            'resolutionOk': True,
            'notes': [],
        }
    install, _how = ldplayer_install()
    if install is None:
        return {
            'phoneSource': PHONE_LDPLAYER,
            'phoneName': PHONE_NAMES[PHONE_LDPLAYER],
            'resolution': '',
            'resolutionOk': False,
            'notes': ['LD플레이어를 찾지 못했습니다.'],
        }
    width, height, dpi = _configured_size()
    configured_ok = resolution_matches(width, height, dpi)
    wm = read_wm_size(serial) if serial else None
    wm_ok = wm is None or (wm[0] == 900 and wm[1] == 1600)
    if wm:
        resolution = format_resolution(wm[0], wm[1])
    else:
        resolution = format_resolution(width, height)
    notes: list[str] = []
    if not configured_ok:
        notes.append(FIX_RESOLUTION_NOTE)
    elif not wm_ok:
        notes.append(WM_SIZE_NOTE)
    connect = _ld_connect()
    if connect.serial is None:
        for note in connect.notes:
            if note not in notes:
                notes.append(note)
    return {
        'phoneSource': PHONE_LDPLAYER,
        'phoneName': PHONE_NAMES[PHONE_LDPLAYER],
        'resolution': resolution,
        'resolutionOk': bool(configured_ok and wm_ok),
        'notes': notes,
    }


def locale_timezone_notes(locale: str, timezone: str) -> list[str]:
    """LD플레이어는 언어·시간대를 바꾸지 않고, 다르면 안내만 한다."""
    if not using_ldplayer():
        return []
    notes: list[str] = []
    from automation.device_locale import is_korean_locale

    if locale and not is_korean_locale(locale):
        notes.append(LOCALE_NOTE)
    if timezone and timezone != _SEOUL:
        notes.append(TIMEZONE_NOTE)
    return notes


def phone_offline_message(default: str) -> str:
    if not using_ldplayer():
        return default
    if not player_installed():
        return 'LD플레이어를 찾지 못했습니다.'
    if not player_running():
        return 'LD플레이어가 꺼져 있습니다. 켠 뒤 다시 시도해 주세요.'
    connect = _ld_connect()
    if connect.notes:
        return connect.notes[0]
    return ADB_LOCAL_NOTE


def start_selected_phone() -> tuple[bool, str]:
    """꺼져 있을 때만 크기를 맞춘 뒤 켠다. 켜져 있으면 끄지 않는다."""
    reset_phone_cache()
    install, _how = ldplayer_install()
    if install is None:
        return False, 'LD플레이어를 찾지 못했습니다.'
    index = ldplayer_index()
    running = is_running(install, index)
    width, height, dpi = read_configured_resolution(install, index)
    ok = resolution_matches(width, height, dpi)
    if running:
        if not ok:
            return True, FIX_RESOLUTION_NOTE
        return True, 'LD플레이어가 이미 켜져 있습니다. 잠시 후 「다시 확인」을 눌러 주세요.'
    if not ok:
        code, out, err = modify_resolution(install, index)
        if code != 0:
            detail = (err or out).strip() or '창 크기를 바꾸지 못했습니다.'
            return False, detail
    code, out, err = launch(install, index)
    if code != 0:
        detail = (err or out).strip() or 'LD플레이어를 켜지 못했습니다.'
        return False, detail
    return True, 'LD플레이어를 켜는 중입니다. 잠시 후 「다시 확인」을 눌러 주세요.'


def _wait_stopped(install, index: int, timeout: float = 35.0) -> bool:
    deadline = time.time() + timeout
    while time.time() < deadline:
        if not is_running(install, index):
            return True
        time.sleep(1)
    return not is_running(install, index)


def fix_phone_resolution() -> tuple[bool, str]:
    """사용자가 『크기 맞추고 다시 켜기』를 눌렀을 때만 끄고 크기를 맞춘 뒤 다시 켠다."""
    if not using_ldplayer():
        return False, '이 동작은 LD플레이어를 쓸 때만 가능합니다.'
    install, _how = ldplayer_install()
    if install is None:
        return False, 'LD플레이어를 찾지 못했습니다.'
    index = ldplayer_index()
    width, height, dpi = read_configured_resolution(install, index)
    if resolution_matches(width, height, dpi) and is_running(install, index):
        wm = None
        serial = _ld_connect().serial
        if serial:
            wm = read_wm_size(serial)
        if wm is None or (wm[0] == 900 and wm[1] == 1600):
            return True, 'LD플레이어 창 크기가 이미 모바일(900×1600)입니다.'
    reset_phone_cache()
    if is_running(install, index):
        quit_instance(install, index)
        if not _wait_stopped(install, index):
            return False, 'LD플레이어를 끄지 못했습니다. 잠시 후 다시 눌러 주세요.'
    code, out, err = modify_resolution(install, index)
    if code != 0:
        detail = (err or out).strip() or '창 크기를 바꾸지 못했습니다.'
        return False, detail
    code, out, err = launch(install, index)
    if code != 0:
        detail = (err or out).strip() or 'LD플레이어를 다시 켜지 못했습니다.'
        return False, detail
    reset_phone_cache()
    return True, 'LD플레이어 창 크기를 모바일(900×1600)로 맞추고 다시 켰습니다.'
