"""Build GET /status payload from adb probes."""
from __future__ import annotations

import time

from automation.anr_guard import phone_is_busy
from automation.device_locale import read_device_locale, read_timezone
from automation.emulator_launcher import our_emulator_serial
from bridge_config import MISO_AVD, PORT
from automation.adb_client import (
    first_online_emulator,
    get_foreground_package,
    get_package_version,
    get_page_size,
    is_miso_package,
    list_devices,
    shell,
)
from automation.chat_list import is_automation_active
from version_info import APP_VERSION, BRIDGE_API_VERSION

_full_cache: tuple[float, dict] | None = None
_login_cache: dict[str, tuple[float, bool]] = {}
FULL_CACHE_TTL_SEC = 8.0
LOGIN_CACHE_TTL_SEC = 45.0


def _boot_completed(serial: str) -> bool:
    try:
        return shell(serial, 'getprop sys.boot_completed', timeout=8).strip() == '1'
    except RuntimeError:
        return False


def _probe_logged_in(serial: str) -> bool | None:
    """로그인 화면이 보이면 False. 자동 조작 중에는 마지막 결과만 쓴다."""
    now = time.time()
    cached = _login_cache.get(serial)
    if cached and now - cached[0] < LOGIN_CACHE_TTL_SEC:
        return cached[1]
    if is_automation_active():
        return cached[1] if cached else None
    try:
        from automation.chat_list import _looks_like_login_screen
        from automation.uiautomator import dump_ui

        root = dump_ui(serial, 'miso-status-login')
        logged_in = not _looks_like_login_screen(root)
    except Exception:
        return cached[1] if cached else None
    _login_cache[serial] = (now, logged_in)
    return logged_in


def resolve_setup_stage(
    *,
    player_installed: bool,
    install_phase: str,
    setup_active: bool,
    player_running: bool,
    online: bool,
    phone_busy: bool,
    miso_installed: bool,
    logged_in: bool | None,
    phone_frozen: bool = False,
) -> str:
    if install_phase in ('downloading', 'installer_open'):
        return 'ldplayer_installing'
    if not player_installed:
        return 'no_ldplayer'
    if setup_active:
        return 'ldplayer_setup'
    if not player_running:
        return 'ldplayer_off'
    if phone_frozen:
        return 'phone_frozen'
    if not online:
        return 'booting'
    if phone_busy:
        return 'phone_busy'
    if not miso_installed:
        return 'no_miso'
    if logged_in is False:
        return 'miso_logged_out'
    return 'ready'


def _base_payload(
    *,
    serial: str | None,
    adb_ok: bool,
    device_count: int,
    locale: str,
    timezone: str,
) -> dict:
    return {
        'ok': True,
        'bridgeVersion': BRIDGE_API_VERSION,
        'appVersion': APP_VERSION,
        'phase': 'motion',
        'host': '127.0.0.1',
        'port': PORT,
        'avdName': MISO_AVD,
        'locale': locale,
        'timezone': timezone,
        'gpuMode': 'auto',
        'adbConnected': adb_ok,
        'emulatorReady': adb_ok,
        'emulatorSerial': serial,
        'automationActive': is_automation_active(),
        'deviceCount': device_count,
    }


def _locale_for_status(our_serial: str | None, booted: bool) -> str:
    """표시 언어만 읽는다. 다르면 안내 문구만 붙이고 바꾸지는 않는다."""
    if not our_serial or not booted:
        return ''
    return read_device_locale(our_serial).actual


def _apply_stage(payload: dict, *, serial: str | None, booted: bool, locale: str, timezone: str, miso_installed: bool, logged_in: bool | None, busy: bool) -> dict:
    from automation.ldplayer_install import install_view
    from automation.ldplayer_setup import observe_and_maybe_start, setup_active, setup_view
    from automation.phone_source import phone_status_fields, player_installed, player_running

    installed = player_installed()
    running = player_running() if installed else False
    phone = phone_status_fields(serial=serial)
    observe_and_maybe_start(
        installed=installed,
        running=running,
        size_ok=bool(phone.get('resolutionOk')),
        adb_ok=bool(serial),
        booted=booted,
        locale=locale,
        timezone=timezone,
    )
    install = install_view(installed=installed)
    if running:
        from automation.ldplayer_setup import note_speed_while_running

        note_speed_while_running(serial=serial if booted else None, running=True)
    payload['setupStage'] = resolve_setup_stage(
        player_installed=installed,
        install_phase=str(install.get('phase') or ''),
        setup_active=setup_active(),
        player_running=running,
        online=bool(serial) and booted,
        phone_busy=busy,
        miso_installed=miso_installed,
        logged_in=logged_in,
    )
    payload['install'] = install
    payload['autoSetup'] = setup_view()
    if running:
        from automation.phone_speed import speed_note

        note = speed_note()
        notes = list(payload.get('notes') or [])
        if note and note not in notes:
            notes.append(note)
            payload['notes'] = notes
    return payload


def _with_phone(payload: dict, *, serial: str | None, locale: str, timezone: str) -> dict:
    from automation.phone_source import locale_timezone_notes, phone_status_fields, using_ldplayer

    extra = phone_status_fields(serial=serial)
    notes = list(payload.get('notes') or [])
    for note in extra.pop('notes', []):
        if note not in notes:
            notes.append(note)
    for note in locale_timezone_notes(locale, timezone):
        if note not in notes:
            notes.append(note)
    if using_ldplayer():
        notes = [note for note in notes if note != '가상폰을 한국어로 바꾸는 중']
    payload.update(extra)
    payload['notes'] = notes
    return payload


def build_status_payload(*, lite: bool = False) -> dict:
    """lite 는 2초, full 은 5초 안에 답한다. 못 읽으면 마지막 값에 stale 을 붙인다."""
    from automation.status_budget import cached_answer

    budget = 2.0 if lite else 5.0
    return cached_answer(budget, lambda: _compose_status(lite=lite))


def _compose_status(*, lite: bool = False) -> dict:
    """lite=1 — 폴링용 경량 조회(dumpsys·uiautomator 없음, 에뮬 마우스 방해 최소)."""
    global _full_cache

    devices = list_devices()
    our_serial = our_emulator_serial()
    online = first_online_emulator()
    serial = our_serial or (online.serial if online else None)
    adb_ok = online is not None or our_serial is not None

    if lite:
        booted = bool(serial) and _boot_completed(serial)
        stage_miso, miso_installed, unknown_miso = _miso_for_status(serial, booted)
        _probe_clock(serial, booted)
        locale_value = _locale_for_status(our_serial, booted and our_serial == serial)
        timezone = read_timezone(our_serial) if our_serial and booted else ''
        busy = phone_is_busy() or unknown_miso
        logged_in = _probe_logged_in(serial) if serial and booted and stage_miso and miso_installed else None
        notes = _stage_notes(busy)
        return _finish_status(_apply_stage(
            _with_phone(
            {
            **_base_payload(
                serial=serial,
                adb_ok=adb_ok,
                device_count=len(devices),
                locale=locale_value,
                timezone=timezone,
            ),
            'statusMode': 'lite',
            'misoInstalled': miso_installed,
            'misoAppVersion': None,
            'misoForeground': None,
            'misoLoggedIn': logged_in,
            'pageSize': None,
            'notes': notes,
            'stubs': [],
        },
            serial=serial,
            locale=locale_value,
            timezone=timezone,
        ),
            serial=serial,
            booted=booted,
            locale=locale_value,
            timezone=timezone,
            miso_installed=stage_miso,
            logged_in=logged_in,
            busy=busy,
        ))

    now = time.time()
    if _full_cache and now - _full_cache[0] < FULL_CACHE_TTL_SEC:
        cached = dict(_full_cache[1])
        cached['cached'] = True
        return _finish_status(cached)

    booted = bool(serial) and _boot_completed(serial)
    stage_miso, miso_installed, unknown_miso = _miso_for_status(serial, booted)
    _probe_clock(serial, booted)
    miso_version = get_package_version(serial) if miso_installed else None
    foreground = get_foreground_package(serial) if serial else None
    page_size = get_page_size(serial) if serial else None
    miso_foreground = is_miso_package(foreground) if foreground else False

    locale_value = _locale_for_status(our_serial, booted and our_serial == serial)
    timezone = read_timezone(our_serial) if our_serial and booted else ''
    busy = phone_is_busy() or unknown_miso
    logged_in = _probe_logged_in(serial) if serial and booted and miso_installed else None
    notes = _stage_notes(busy)

    payload = _apply_stage(
        _with_phone(
        {
            **_base_payload(
                serial=serial,
                adb_ok=adb_ok,
                device_count=len(devices),
                locale=locale_value,
                timezone=timezone,
            ),
            'statusMode': 'full',
            'misoInstalled': miso_installed,
            'misoAppVersion': miso_version,
            'misoForeground': miso_foreground,
            'misoLoggedIn': logged_in,
            'misoLoggedInNote': None,
            'currentChatId': None,
            'currentChatTitle': None,
            'pageSize': page_size,
            'notes': notes,
            'stubs': [],
            'cached': False,
        },
        serial=serial,
        locale=locale_value,
        timezone=timezone,
    ),
        serial=serial,
        booted=booted,
        locale=locale_value,
        timezone=timezone,
        miso_installed=stage_miso,
        logged_in=logged_in,
        busy=busy,
    )
    _full_cache = (now, payload)
    return _finish_status(payload)


def _miso_for_status(serial: str | None, booted: bool) -> tuple[bool, bool | None, bool]:
    """단계용 설치 여부, 응답에 넣을 값, 아직 몰라서 바쁨으로 둘지."""
    if not serial or not booted:
        return False, False, False
    state = _probe_miso(serial)
    if state is None:
        return True, None, True
    return state, state, False


def _probe_miso(serial: str | None) -> bool | None:
    """True/False 는 대답이 있을 때. 시간 초과면 None (없다고 보지 않음)."""
    from automation.adb_client import AdbTimeout, probe_miso_package
    from automation.phone_health import remember_miso

    if not serial:
        return None
    try:
        installed = probe_miso_package(serial, timeout=8) is not None
    except AdbTimeout:
        return None
    remember_miso(installed)
    return installed


def _probe_clock(serial: str | None, booted: bool) -> None:
    from automation.adb_client import AdbTimeout, shell
    from automation.phone_health import note_device_unix

    if not serial or not booted:
        return
    try:
        raw = shell(serial, 'date +%s', timeout=8).strip()
        note_device_unix(int(raw))
    except (AdbTimeout, RuntimeError, ValueError):
        return


def _player_running() -> bool:
    from automation.phone_source import player_installed, player_running

    return player_installed() and player_running()


def _finish_status(payload: dict) -> dict:
    from automation.ldplayer_setup import setup_active
    from automation.phone_health import (
        ADB_STUCK_NOTE,
        FROZEN_NOTE,
        adb_server_stuck,
        health_view,
        maybe_reconnect_after_pause,
        maybe_restart_adb_server,
        settle_automation,
    )

    maybe_reconnect_after_pause()
    running = _player_running()
    active = settle_automation()
    payload['automationActive'] = active
    payload['phase'] = 'motion' if active else 'release'
    notes = [
        note
        for note in (payload.get('notes') or [])
        if '동작 중' not in note and note not in (FROZEN_NOTE, ADB_STUCK_NOTE)
    ]
    if active:
        notes.append('연동 프로그램이 동작 중입니다. 화면을 건드리지 말고 끝날 때까지 기다려 주세요.')
    health = health_view()
    if adb_server_stuck() and not setup_active():
        payload['setupStage'] = 'adb_stuck'
        if ADB_STUCK_NOTE not in notes:
            notes.insert(0, ADB_STUCK_NOTE)
        maybe_restart_adb_server()
    elif health['frozen'] and running and not setup_active():
        payload['setupStage'] = 'phone_frozen'
        payload['frozenSince'] = health['frozenSince']
        if FROZEN_NOTE not in notes:
            notes.insert(0, FROZEN_NOTE)
        if payload.get('misoInstalled') is False and health['misoKnown'] is not False:
            payload['misoInstalled'] = health['misoKnown']
    payload['notes'] = notes
    return payload


def _stage_notes(busy: bool) -> list[str]:
    notes: list[str] = []
    if busy:
        notes.append('LD플레이어가 아직 바빠요, 잠시 뒤 다시 확인')
    if is_automation_active():
        notes.append('연동 프로그램이 동작 중입니다. 화면을 건드리지 말고 끝날 때까지 기다려 주세요.')
    return notes
