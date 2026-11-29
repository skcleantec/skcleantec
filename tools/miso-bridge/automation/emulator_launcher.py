"""LD플레이어를 켜고 미소 앱·설치 화면을 연다."""
from __future__ import annotations

from automation.adb_client import first_online_emulator, shell
from automation.anr_guard import phone_is_busy
from automation.phone_source import our_phone_serial, phone_offline_message, phone_window_online, start_selected_phone
from automation.uiautomator import launch_miso_app
from bridge_config import MISO_PACKAGE


def our_emulator_serial() -> str | None:
    return our_phone_serial()


def our_emulator_online() -> bool:
    return phone_window_online()


def start_emulator_detached() -> tuple[bool, str]:
    return start_selected_phone()


def open_miso_app() -> tuple[bool, str]:
    device = first_online_emulator()
    if not device:
        return False, phone_offline_message('LD플레이어가 켜진 뒤에 미소 앱을 열 수 있습니다.')
    try:
        launch_miso_app(device.serial)
    except RuntimeError:
        return False, '미소 앱을 열지 못했습니다. LD플레이어가 켜진 뒤 다시 시도해 주세요.'
    return True, 'LD플레이어에서 미소 앱을 열었습니다. 로그인한 뒤 「다시 확인」을 눌러 주세요.'


def open_miso_install_screen() -> tuple[bool, str]:
    if phone_is_busy():
        return False, 'LD플레이어가 아직 바빠요, 잠시 뒤 다시 확인'
    device = first_online_emulator()
    if not device:
        return False, phone_offline_message('LD플레이어가 켜진 뒤에 설치 화면을 열 수 있습니다.')
    try:
        shell(
            device.serial,
            f'am start -a android.intent.action.VIEW -d market://details?id={MISO_PACKAGE}',
            timeout=20,
        )
    except RuntimeError:
        return False, '미소 설치 화면을 열지 못했습니다. LD플레이어에서 Play 스토어가 보이는지 확인해 주세요.'
    try:
        from desktop.emulator_window import note_install_screen_opened

        note_install_screen_opened()
    except Exception:
        pass
    return True, 'LD플레이어에서 미소 설치 화면을 열었습니다. 구글 로그인 후 「설치」를 눌러 주세요.'
