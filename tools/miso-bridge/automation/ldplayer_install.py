"""LD플레이어 9 공식 설치 파일을 받아 서명을 확인한 뒤 설치 창만 연다."""
from __future__ import annotations

import os
import threading
import urllib.request
from pathlib import Path

# ldplayer.net 지원 문서에 적힌 LDPlayer 9 공식 설치 주소.
INSTALLER_URL = 'https://res.ldrescdn.com/download/LDPlayer9.exe?n=LDPlayer9_ens_1001_ld.exe'
# 설치 파일 Authenticode 서명 이름. 다르면 실행하지 않는다.
# LD플레이어 회사(JUST OKAY LIMITED). https://www.ldplayer.net/about.html
SIGNER_NAME = 'JUST OKAY LIMITED'
# 이 주소는 1.5MB 온라인 설치 파일이다. 조용히 깔면 같이 오는 광고 프로그램을 기본으로 받는다.
# 설치 창만 열고, 「설치」는 사람이 누른다.
SILENT_INSTALL = False

_lock = threading.Lock()
_phase = 'idle'
_percent: int | None = None
_message = ''
_worker: threading.Thread | None = None


class SignatureRejected(Exception):
    pass


def signature_is_trusted(status: str, subject: str) -> bool:
    if status != 'Valid' or not SIGNER_NAME:
        return False
    return SIGNER_NAME in (subject or '')


def install_view(*, installed: bool) -> dict:
    with _lock:
        phase = _phase
        percent = _percent
        message = _message
    if phase in ('downloading', 'installer_open', 'failed'):
        body: dict = {'phase': phase, 'message': message or _default_message(phase)}
        if phase == 'downloading' and percent is not None:
            body['percent'] = percent
        return body
    if installed:
        return {'phase': 'installed', 'message': 'LD플레이어가 설치되어 있습니다.'}
    return {'phase': 'idle', 'message': 'LD플레이어 설치를 시작해 주세요.'}


def request_install() -> tuple[bool, str]:
    """바로 돌려준다. 받기·서명 확인·설치 창은 뒤에서 진행하고 /status 로 본다."""
    from automation.ldplayer import discover_install_dir

    found, _how = discover_install_dir()
    if found is not None:
        _set('installed', None, 'LD플레이어가 이미 설치되어 있습니다.')
        return True, 'LD플레이어가 이미 설치되어 있습니다.'
    global _worker
    with _lock:
        if _worker is not None and _worker.is_alive():
            return True, 'LD플레이어 설치를 이미 진행하고 있습니다.'
        thread = threading.Thread(target=_run_install, name='ldplayer-install', daemon=True)
        _worker = thread
    thread.start()
    return True, 'LD플레이어 설치 파일을 받기 시작했습니다.'


def download_installer(dest: Path, on_progress) -> None:
    dest.parent.mkdir(parents=True, exist_ok=True)
    tmp = dest.with_suffix('.part')
    request = urllib.request.Request(INSTALLER_URL, headers={'User-Agent': 'CbiseoMisoBridge/0.5.0'})
    with urllib.request.urlopen(request, timeout=60) as response:
        total = int(response.headers.get('Content-Length') or 0)
        got = 0
        with tmp.open('wb') as handle:
            while True:
                chunk = response.read(256 * 1024)
                if not chunk:
                    break
                handle.write(chunk)
                got += len(chunk)
                if total:
                    on_progress(min(99, int(got * 100 / total)))
                else:
                    on_progress(0)
    tmp.replace(dest)
    on_progress(100)


def read_authenticode(path: Path) -> tuple[str, str]:
    import json
    import subprocess

    script = (
        "$s = Get-AuthenticodeSignature -LiteralPath $env:MISO_LD_INSTALLER; "
        "[Console]::Out.Write((@{ Status = [string]$s.Status; "
        "Subject = [string]$s.SignerCertificate.Subject } | ConvertTo-Json -Compress))"
    )
    env = os.environ.copy()
    env['MISO_LD_INSTALLER'] = str(path)
    result = subprocess.run(
        ['powershell', '-NoProfile', '-Command', script],
        capture_output=True,
        text=True,
        timeout=60,
        env=env,
        creationflags=getattr(subprocess, 'CREATE_NO_WINDOW', 0),
    )
    raw = (result.stdout or '').strip()
    try:
        data = json.loads(raw)
    except json.JSONDecodeError:
        return 'UnknownError', ''
    return str(data.get('Status') or ''), str(data.get('Subject') or '')


def launch_signed_installer(path: Path) -> None:
    if SILENT_INSTALL:
        raise SignatureRejected('조용한 설치는 쓰지 않습니다.')
    os.startfile(str(path))  # noqa: S606  — 서명 확인 뒤에만 설치 창을 연다.


def accept_and_open(path: Path, *, read_signature=read_authenticode, launch=None) -> None:
    opener = launch_signed_installer if launch is None else launch
    status, subject = read_signature(path)
    if not signature_is_trusted(status, subject):
        _set('failed', None, '설치 파일 서명이 달라 실행하지 않았습니다.')
        return
    _set('installer_open', None, '설치 창을 열었습니다. 「설치」를 눌러 주세요.')
    opener(path)


def installer_cache_path() -> Path:
    from desktop.config import APP_DATA_DIR

    return APP_DATA_DIR / 'ldplayer-setup' / 'LDPlayer9.exe'


def _run_install() -> None:
    dest = installer_cache_path()
    try:
        _set('downloading', 0, 'LD플레이어 설치 파일을 받는 중')

        def on_progress(percent: int) -> None:
            _set('downloading', percent, 'LD플레이어 설치 파일을 받는 중')

        download_installer(dest, on_progress)
        accept_and_open(dest)
        if _phase_now() == 'installer_open':
            _wait_until_installed()
    except Exception:
        _set('failed', None, 'LD플레이어 설치 파일을 받지 못했습니다.')


def _wait_until_installed() -> None:
    import time

    from automation.ldplayer import discover_install_dir

    deadline = time.time() + 30 * 60
    while time.time() < deadline:
        found, _how = discover_install_dir()
        if found is not None:
            _set('installed', None, 'LD플레이어 설치가 끝났습니다.')
            from automation.ldplayer_setup import request_setup

            request_setup()
            return
        time.sleep(3)
    _set('failed', None, '설치 창을 열었지만 LD플레이어가 아직 없습니다.')


def _phase_now() -> str:
    with _lock:
        return _phase


def _set(phase: str, percent: int | None, message: str) -> None:
    global _phase, _percent, _message
    with _lock:
        _phase = phase
        _percent = percent
        _message = message


def _default_message(phase: str) -> str:
    if phase == 'downloading':
        return 'LD플레이어 설치 파일을 받는 중'
    if phase == 'installer_open':
        return '설치 창을 열었습니다. 「설치」를 눌러 주세요.'
    if phase == 'failed':
        return 'LD플레이어 설치에 실패했습니다.'
    return ''
