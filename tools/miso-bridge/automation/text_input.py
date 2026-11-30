"""Type text on the emulator without the Windows clipboard.

Korean, newlines, and emoji go through the in-device ADB keyboard
(ADB_INPUT_B64). This module never reads or writes the PC clipboard.
"""

from __future__ import annotations

import base64
import tempfile
import time
from pathlib import Path

from .adb_client import run_adb, shell

ADB_KEYBOARD_PACKAGE = 'com.android.adbkeyboard'
ADB_KEYBOARD_IME = 'com.android.adbkeyboard/.AdbIME'
_TYPE_FILE = '/sdcard/miso-type.b64'


def apk_path() -> Path:
    return Path(__file__).resolve().parents[1] / 'assets' / 'ADBKeyboard.apk'


def outgoing_text(text: str) -> str:
    """Trim the edges and normalize newlines before comparing the composer."""
    return (text or '').replace('\r\n', '\n').replace('\r', '\n').strip()


def outgoing_matches(expected: str, actual: str) -> bool:
    return outgoing_text(expected) == outgoing_text(actual)


def _installed(serial: str) -> bool:
    try:
        out = shell(serial, f'pm path {ADB_KEYBOARD_PACKAGE}')
    except RuntimeError:
        return False
    return 'package:' in out


def adb_keyboard_current(serial: str) -> bool:
    """LDPlayer keeps the old id in settings, so the live input method is read from dumpsys."""
    try:
        dump = shell(serial, 'dumpsys input_method', timeout=8)
    except RuntimeError:
        return False
    for line in dump.splitlines():
        if 'mCurId=' in line and ADB_KEYBOARD_PACKAGE in line:
            return True
    return False


def prepare_adb_keyboard(serial: str) -> str:
    """Install and select the in-device keyboard. Returns the previous IME id."""
    previous = shell(serial, 'settings get secure default_input_method').strip()
    if previous in ('', 'null') or ADB_KEYBOARD_PACKAGE in previous:
        previous = 'com.android.inputmethod.pinyin/.InputService'
    if not _installed(serial):
        apk = apk_path()
        if not apk.is_file():
            raise RuntimeError('글 입력 키보드가 없습니다.')
        code, _out, _err = run_adb(['-s', serial, 'install', '-r', str(apk)], timeout=90)
        if code != 0 or not _installed(serial):
            raise RuntimeError('글 입력 키보드를 설치하지 못했습니다.')
    shell(serial, f'ime enable {ADB_KEYBOARD_IME}')
    for _ in range(3):
        shell(serial, f'ime set {ADB_KEYBOARD_IME}')
        time.sleep(0.3)
        if adb_keyboard_current(serial):
            return previous
    raise RuntimeError('글 입력 키보드를 켜지 못했습니다.')


def restore_ime(serial: str, previous: str) -> None:
    if not previous or previous == ADB_KEYBOARD_IME:
        return
    try:
        shell(serial, f'ime set {previous}')
    except RuntimeError:
        pass


def commit_text(serial: str, text: str) -> None:
    """Put text into the focused field via an in-device broadcast. No PC clipboard."""
    encoded = base64.b64encode(outgoing_text(text).encode('utf-8'))
    with tempfile.NamedTemporaryFile(delete=False) as handle:
        handle.write(encoded)
        local = handle.name
    try:
        code, _out, _err = run_adb(['-s', serial, 'push', local, _TYPE_FILE], timeout=20)
        if code != 0:
            raise RuntimeError('글을 기기에 전달하지 못했습니다.')
        shell(serial, 'am broadcast -a ADB_CLEAR_TEXT')
        shell(serial, f'am broadcast -a ADB_INPUT_B64 --es msg "$(cat {_TYPE_FILE})"')
    finally:
        Path(local).unlink(missing_ok=True)
        try:
            shell(serial, f'rm -f {_TYPE_FILE}')
        except RuntimeError:
            pass


def clear_focused_input(serial: str) -> None:
    shell(serial, 'am broadcast -a ADB_CLEAR_TEXT')
