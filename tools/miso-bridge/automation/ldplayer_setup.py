"""꺼져 있는 LD플레이어만 화면 크기·ADB 로컬 연결을 맞춘 뒤 켠다."""
from __future__ import annotations

import threading
import time

_STEPS = ('size', 'adb', 'boot', 'locale', 'speed')
_lock = threading.Lock()
_steps = {name: 'todo' for name in _STEPS}
_active = False
_attempted = False
_worker: threading.Thread | None = None


def setup_view() -> dict:
    with _lock:
        return {name: _steps[name] for name in _STEPS}


def setup_active() -> bool:
    with _lock:
        return _active


def begin_progress() -> bool:
    """다시 켜기처럼 사람이 누른 진행. 이미 맞추는 중이면 시작하지 않는다."""
    global _active
    with _lock:
        if _active or (_worker is not None and _worker.is_alive()):
            return False
        _active = True
        return True


def end_progress() -> None:
    global _active
    with _lock:
        _active = False


def mark_step(name: str, value: str) -> None:
    if name in _STEPS:
        _mark(name, value)


def observe_and_maybe_start(
    *,
    installed: bool,
    running: bool,
    size_ok: bool,
    adb_ok: bool,
    booted: bool,
    locale: str,
    timezone: str,
) -> None:
    """켜져 있으면 보기만 한다. 꺼져 있고 아직 시도하지 않았을 때만 맞추기를 시작한다."""
    if setup_active() or not installed:
        return
    if running:
        _apply_observation(size_ok=size_ok, adb_ok=adb_ok, booted=booted, locale=locale, timezone=timezone)
        return
    with _lock:
        if _attempted or (_worker is not None and _worker.is_alive()):
            return
    request_setup()


def request_setup() -> tuple[bool, str]:
    """바로 돌려준다. 진행은 /status 의 autoSetup 으로 본다. 켜져 있으면 끄지 않는다."""
    global _worker
    with _lock:
        if _worker is not None and _worker.is_alive():
            return True, 'LD플레이어 설정을 이미 진행하고 있습니다.'
        thread = threading.Thread(target=run_setup_once, name='ldplayer-setup', daemon=True)
        _worker = thread
    thread.start()
    return True, 'LD플레이어 설정을 시작했습니다. 켜져 있으면 끄지 않습니다.'


def run_setup_once() -> None:
    from automation.ldplayer import (
        config_path,
        is_running,
        launch,
        patch_phone_settings,
        read_instance_config,
        write_instance_config,
    )
    from automation.phone_source import ldplayer_index, ldplayer_install

    global _active, _attempted
    with _lock:
        _active = True
        _attempted = True
    try:
        install, _how = ldplayer_install()
        if install is None:
            _mark('size', 'failed')
            return
        index = ldplayer_index()
        if is_running(install, index):
            return
        _mark('speed', 'doing')
        from automation.phone_speed import apply_offline_speed

        apply_offline_speed(install, index)
        _mark('size', 'doing')
        _mark('adb', 'doing')
        current = read_instance_config(install, index)
        write_instance_config(config_path(install, index), patch_phone_settings(current))
        from automation.ldplayer import modify_resolution

        code, out, err = modify_resolution(install, index)
        if code != 0:
            _mark('size', 'failed')
            return
        _mark('size', 'done')
        _mark('adb', 'done')
        _mark('boot', 'doing')
        code, out, err = launch(install, index)
        if code != 0:
            _mark('boot', 'failed')
            return
        if not _wait_boot(install, index):
            _mark('boot', 'failed')
            return
        _mark('boot', 'done')
        _mark_locale(install, index)
        _mark_speed(install, index)
    finally:
        with _lock:
            _active = False


def _wait_boot(install, index: int) -> bool:
    from automation.adb_client import shell
    from automation.ldplayer import connect_player

    deadline = time.time() + 120
    while time.time() < deadline:
        result = connect_player(install, index)
        if result.serial:
            try:
                if shell(result.serial, 'getprop sys.boot_completed', timeout=8).strip() == '1':
                    return True
            except (RuntimeError, OSError):
                pass
        time.sleep(2)
    return False


def _mark_locale(install, index: int) -> None:
    from automation.adb_client import shell
    from automation.device_locale import is_korean_locale, read_device_locale
    from automation.ldplayer import connect_player

    _mark('locale', 'doing')
    result = connect_player(install, index)
    if not result.serial:
        _mark('locale', 'todo')
        return
    parts = read_device_locale(result.serial)
    try:
        timezone = shell(result.serial, 'getprop persist.sys.timezone', timeout=8).strip()
    except (RuntimeError, OSError):
        timezone = ''
    if is_korean_locale(parts.actual) and timezone == 'Asia/Seoul':
        _mark('locale', 'done')
        return
    _mark('locale', 'failed')


def _mark_speed(install, index: int) -> None:
    from automation.ldplayer import connect_player
    from automation.phone_speed import apply_animation_off

    _mark('speed', 'doing')
    result = connect_player(install, index)
    if apply_animation_off(result.serial):
        _mark('speed', 'done')
        return
    _mark('speed', 'failed')


def note_speed_while_running(*, serial: str | None, running: bool) -> None:
    """켜져 있으면 애니메이션만 끄고, 코어·메모리는 다음에 꺼져 있을 때로 남긴다."""
    from automation.phone_speed import apply_animation_off, remember_deferred, speed_state

    if not running:
        return
    remember_deferred()
    if serial:
        apply_animation_off(serial)
    _mark('speed', speed_state(running=True))


def _apply_observation(
    *,
    size_ok: bool,
    adb_ok: bool,
    booted: bool,
    locale: str,
    timezone: str,
) -> None:
    from automation.device_locale import is_korean_locale

    _mark('size', 'done' if size_ok else 'todo')
    _mark('adb', 'done' if adb_ok else 'todo')
    _mark('boot', 'done' if booted else 'doing')
    if locale or timezone:
        korean = is_korean_locale(locale) if locale else False
        seoul = timezone == 'Asia/Seoul'
        if locale and timezone and korean and seoul:
            _mark('locale', 'done')
        elif locale or timezone:
            _mark('locale', 'failed' if (locale and not korean) or (timezone and not seoul) else 'todo')
        else:
            _mark('locale', 'todo')
    elif booted:
        _mark('locale', 'todo')


def _mark(name: str, value: str) -> None:
    with _lock:
        _steps[name] = value
