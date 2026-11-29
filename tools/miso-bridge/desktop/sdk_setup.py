"""ADB(platform-tools)만 받는다. 가상폰 SDK·시스템 이미지는 받지 않는다."""
from __future__ import annotations

import urllib.request
import zipfile
from collections.abc import Callable

from desktop.config import SDK_DIR, load_setup_state, save_setup_state

PLATFORM_TOOLS_URL = 'https://dl.google.com/android/repository/platform-tools-latest-windows.zip'
Progress = Callable[[str, float], None]


def sdk_ready() -> bool:
    return (SDK_DIR / 'platform-tools' / 'adb.exe').is_file()


def setup_needs_resume() -> bool:
    return not sdk_ready()


def install_packages(progress: Progress) -> None:
    adb = SDK_DIR / 'platform-tools' / 'adb.exe'
    if adb.is_file():
        progress('ADB가 이미 있습니다.', 0.6)
        _mark_ready()
        return
    progress('ADB를 받는 중…', 0.3)
    SDK_DIR.mkdir(parents=True, exist_ok=True)
    archive = SDK_DIR / 'platform-tools-windows.zip'
    urllib.request.urlretrieve(PLATFORM_TOOLS_URL, archive)
    with zipfile.ZipFile(archive) as packed:
        packed.extractall(SDK_DIR)
    if not adb.is_file():
        raise RuntimeError('ADB를 준비하지 못했습니다. 다시 실행하면 이어서 진행합니다.')
    progress('ADB 준비가 끝났습니다.', 0.9)
    _mark_ready()


def _mark_ready() -> None:
    data = load_setup_state()
    data['packages'] = True
    data['boot'] = True
    save_setup_state(data)
