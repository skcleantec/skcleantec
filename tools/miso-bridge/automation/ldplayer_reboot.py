"""사람이 눌렀을 때만 우리 LD플레이어 인스턴스를 다시 켠다."""
from __future__ import annotations

import logging
import threading
import time

logger = logging.getLogger('miso-bridge')

_lock = threading.Lock()
_worker: threading.Thread | None = None


def request_reboot() -> tuple[bool, str]:
    """바로 돌려준다. 진행은 autoSetup·phase 로 본다. 다른 인스턴스는 끄지 않는다."""
    global _worker
    from automation.ldplayer_setup import begin_progress
    from automation.phone_health import reset_health, touch_work

    with _lock:
        if _worker is not None and _worker.is_alive():
            return True, 'LD플레이어를 이미 다시 켜는 중입니다.'
        if not begin_progress():
            return True, 'LD플레이어 설정을 이미 진행하고 있습니다.'
        touch_work()
        reset_health()
        thread = threading.Thread(target=_run, name='ldplayer-reboot', daemon=True)
        _worker = thread
    thread.start()
    return True, 'LD플레이어를 다시 켜는 중입니다.'


def _run() -> None:
    from automation.ldplayer_setup import end_progress, mark_step
    from automation.phone_health import touch_work

    try:
        mark_step('boot', 'doing')
        install, index = _our_instance()
        if install is None:
            mark_step('boot', 'failed')
            return
        _restart_instance(install, index)
        mark_step('adb', 'doing')
        if not _wait_boot(install, index):
            mark_step('boot', 'failed')
            mark_step('adb', 'failed')
            return
        mark_step('adb', 'done')
        mark_step('boot', 'done')
        touch_work()
        _open_chat_list()
    except Exception:
        logger.exception('ldplayer reboot failed')
        mark_step('boot', 'failed')
    finally:
        end_progress()


def _our_instance():
    from automation.phone_source import ldplayer_index, ldplayer_install

    install, _how = ldplayer_install()
    if install is None:
        return None, 0
    return install, ldplayer_index()


def _restart_instance(install, index: int) -> None:
    from automation.ldplayer import is_running, launch, quit_instance

    quit_instance(install, index)
    deadline = time.time() + 40
    while time.time() < deadline and is_running(install, index):
        time.sleep(1)
    launch(install, index)


def _wait_boot(install, index: int) -> bool:
    from automation.adb_client import shell
    from automation.ldplayer import connect_player
    from automation.phone_health import touch_work

    deadline = time.time() + 120
    while time.time() < deadline:
        result = connect_player(install, index)
        if result.serial:
            try:
                if shell(result.serial, 'getprop sys.boot_completed', timeout=8).strip() == '1':
                    touch_work()
                    return True
            except (RuntimeError, OSError):
                pass
        time.sleep(2)
    return False


def continue_after_launch() -> None:
    """크기 맞춘 뒤 다시 켠 다음, 부팅을 기다려 미소 채팅 목록까지 연다."""
    global _worker
    with _lock:
        if _worker is not None and _worker.is_alive():
            return
        thread = threading.Thread(target=_after_launch, name='ldplayer-after-launch', daemon=True)
        _worker = thread
    thread.start()


def _after_launch() -> None:
    from automation.ldplayer_setup import begin_progress, end_progress, mark_step
    from automation.phone_health import touch_work

    owned = begin_progress()
    try:
        install, index = _our_instance()
        if install is None:
            return
        if owned:
            mark_step('boot', 'doing')
            mark_step('adb', 'doing')
        if not _wait_boot(install, index):
            if owned:
                mark_step('boot', 'failed')
                mark_step('adb', 'failed')
            return
        if owned:
            mark_step('adb', 'done')
            mark_step('boot', 'done')
        touch_work()
        _open_chat_list()
    except Exception:
        logger.exception('open chat list after launch failed')
        if owned:
            mark_step('boot', 'failed')
    finally:
        if owned:
            end_progress()


def _open_chat_list() -> None:
    from automation.chat_list import open_chats
    from automation.emulator_launcher import open_miso_app

    open_miso_app()
    open_chats(limit=1)
