"""LD플레이어 9 — 설치 위치, ldconsole, 창 크기, adb 연결.

기기 정보(제조사·모델·IMEI)는 읽거나 바꾸지 않는다.
"""
from __future__ import annotations

import json
import re
import subprocess
import sys
from dataclasses import dataclass
from pathlib import Path

from automation.adb_client import AdbDevice, list_devices, output_has_server_mismatch, run_adb

TARGET_WIDTH = 900
TARGET_HEIGHT = 1600
TARGET_DPI = 320
RESOLUTION_LABEL = '900x1600'
DEFAULT_INSTALL = Path(r'C:\LDPlayer\LDPlayer9')

FIX_RESOLUTION_NOTE = (
    'LD플레이어 창 크기를 모바일(900×1600)로 바꿔야 합니다. 『크기 맞추고 다시 켜기』를 누르세요.'
)
WM_SIZE_NOTE = (
    '실제 화면 크기가 설정(900×1600)과 다릅니다. 『크기 맞추고 다시 켜기』를 누르세요.'
)
ADB_LOCAL_NOTE = 'LD플레이어 설정 › 기타 설정 › ADB 디버깅을 『로컬 연결 열기』로 바꿔 주세요.'
LOCALE_NOTE = 'LD플레이어 언어가 한국어(ko-KR)가 아닙니다.'
TIMEZONE_NOTE = 'LD플레이어 시간대가 서울(Asia/Seoul)이 아닙니다.'

_SERIAL_RE = re.compile(r'(127\.0\.0\.1:\d+|emulator-\d+)')
_WM_OVERRIDE_RE = re.compile(r'Override size:\s*(\d+)x(\d+)', re.IGNORECASE)
_WM_PHYSICAL_RE = re.compile(r'Physical size:\s*(\d+)x(\d+)', re.IGNORECASE)


@dataclass(frozen=True)
class LdInstance:
    index: int
    name: str
    top_hwnd: int
    bind_hwnd: int
    android_started: int
    pid: int
    vbox_pid: int
    width: int | None = None
    height: int | None = None
    dpi: int | None = None


@dataclass(frozen=True)
class ConnectResult:
    serial: str | None
    notes: list[str]


def adb_port(index: int) -> int:
    return 5555 + index * 2


def emulator_serial_for(index: int) -> str:
    return f'emulator-{5554 + index * 2}'


def tcp_serial_for(index: int) -> str:
    return f'127.0.0.1:{adb_port(index)}'


def resolution_matches(width: int | None, height: int | None, dpi: int | None) -> bool:
    return width == TARGET_WIDTH and height == TARGET_HEIGHT and dpi == TARGET_DPI


def format_resolution(width: int | None, height: int | None) -> str:
    if not width or not height:
        return ''
    return f'{width}x{height}'


def parse_list2_line(line: str) -> LdInstance | None:
    parts = [part.strip() for part in line.strip().split(',')]
    if len(parts) < 7 or not parts[0].isdigit():
        return None
    width = height = dpi = None
    head = parts
    if len(parts) >= 10 and all(parts[i].lstrip('-').isdigit() for i in (-3, -2, -1)):
        width, height, dpi = (int(parts[-3]), int(parts[-2]), int(parts[-1]))
        head = parts[:-3]
    if len(head) < 7:
        return None
    try:
        index = int(head[0])
        top_hwnd = int(head[-5])
        bind_hwnd = int(head[-4])
        started = int(head[-3])
        pid = int(head[-2])
        vbox_pid = int(head[-1])
    except ValueError:
        return None
    name = ','.join(head[1:-5]).strip()
    return LdInstance(
        index=index,
        name=name,
        top_hwnd=top_hwnd,
        bind_hwnd=bind_hwnd,
        android_started=started,
        pid=pid,
        vbox_pid=vbox_pid,
        width=width,
        height=height,
        dpi=dpi,
    )


def parse_list2(text: str) -> list[LdInstance]:
    rows: list[LdInstance] = []
    for line in text.splitlines():
        row = parse_list2_line(line)
        if row is not None:
            rows.append(row)
    return rows


def parse_isrunning(text: str) -> bool | None:
    token = (text or '').strip().lower()
    if token.startswith('running') or token == '1':
        return True
    if token.startswith('stop') or token == '0':
        return False
    return None


def parse_resolution_config(data: dict) -> tuple[int | None, int | None, int | None]:
    raw = data.get('advancedSettings.resolution')
    width = height = None
    if isinstance(raw, dict):
        try:
            width = int(raw.get('width'))
            height = int(raw.get('height'))
        except (TypeError, ValueError):
            width = height = None
    try:
        dpi = int(data.get('advancedSettings.resolutionDpi'))
    except (TypeError, ValueError):
        dpi = None
    return width, height, dpi


def parse_adb_debug(data: dict) -> int | None:
    try:
        return int(data.get('basicSettings.adbDebug'))
    except (TypeError, ValueError):
        return None


def parse_wm_size(text: str) -> tuple[int, int] | None:
    match = _WM_OVERRIDE_RE.search(text or '') or _WM_PHYSICAL_RE.search(text or '')
    if not match:
        match = re.search(r'(\d+)x(\d+)', text or '')
    if not match:
        return None
    return int(match.group(1)), int(match.group(2))


def parse_console_serial(text: str) -> str | None:
    match = re.search(r'-s\s+(\S+)', text or '')
    if match and _SERIAL_RE.fullmatch(match.group(1)):
        return match.group(1)
    match = _SERIAL_RE.search(text or '')
    return match.group(1) if match else None


def choose_serial(
    devices: list[AdbDevice],
    *,
    index: int,
    console_serial: str | None,
) -> str | None:
    """127.0.0.1 포트를 먼저 고르고, ldconsole 가 알려 준 serial 만 그다음으로 고른다."""
    online = {device.serial for device in devices if device.state == 'device'}
    tcp = tcp_serial_for(index)
    if tcp in online:
        return tcp
    if console_serial and console_serial in online:
        return console_serial
    return None


def _console_exists(path: Path) -> bool:
    return (path / 'ldconsole.exe').is_file()


def _registry_dirs() -> list[Path]:
    if sys.platform != 'win32':
        return []
    import winreg

    found: list[Path] = []

    def _take(raw: str) -> None:
        text = str(raw or '').strip().strip('"')
        if not text:
            return
        path = Path(text)
        if path.suffix.lower() == '.exe':
            path = path.parent
        found.append(path)

    uninstall = (
        (winreg.HKEY_LOCAL_MACHINE, r'SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall'),
        (winreg.HKEY_LOCAL_MACHINE, r'SOFTWARE\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall'),
        (winreg.HKEY_CURRENT_USER, r'SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall'),
    )
    for hive, key_path in uninstall:
        try:
            with winreg.OpenKey(hive, key_path) as root:
                count = winreg.QueryInfoKey(root)[0]
                for i in range(count):
                    try:
                        name = winreg.EnumKey(root, i)
                        with winreg.OpenKey(root, name) as sub:
                            display, _ = winreg.QueryValueEx(sub, 'DisplayName')
                    except OSError:
                        continue
                    if 'ldplayer' not in str(display).lower():
                        continue
                    for value_name in ('InstallLocation', 'DisplayIcon'):
                        try:
                            raw, _ = winreg.QueryValueEx(sub, value_name)
                        except OSError:
                            continue
                        _take(str(raw))
        except OSError:
            continue
    direct = (
        (winreg.HKEY_CURRENT_USER, r'Software\leidian\LDPlayer9'),
        (winreg.HKEY_LOCAL_MACHINE, r'SOFTWARE\leidian\LDPlayer9'),
        (winreg.HKEY_CURRENT_USER, r'Software\ChangZhi2\dnplayer'),
        (winreg.HKEY_LOCAL_MACHINE, r'SOFTWARE\WOW6432Node\leidian\LDPlayer9'),
    )
    for hive, key_path in direct:
        try:
            with winreg.OpenKey(hive, key_path) as key:
                for value_name in ('InstallDir', 'Path', 'InstallPath'):
                    try:
                        raw, _ = winreg.QueryValueEx(key, value_name)
                    except OSError:
                        continue
                    _take(str(raw))
        except OSError:
            continue
    return found


def _running_dnplayer_dirs() -> list[Path]:
    if sys.platform != 'win32':
        return []
    script = (
        "Get-CimInstance Win32_Process -Filter \"Name='dnplayer.exe'\" | "
        'Select-Object -ExpandProperty ExecutablePath'
    )
    try:
        proc = subprocess.run(
            ['powershell', '-NoProfile', '-Command', script],
            capture_output=True,
            text=True,
            timeout=12,
            encoding='utf-8',
            errors='replace',
            creationflags=getattr(subprocess, 'CREATE_NO_WINDOW', 0),
        )
    except (OSError, subprocess.TimeoutExpired):
        return []
    found: list[Path] = []
    for line in (proc.stdout or '').splitlines():
        text = line.strip()
        if text:
            found.append(Path(text).parent)
    return found


def discover_install_dir(
    *,
    configured: str = '',
    exists=None,
    registry_dirs=None,
    process_dirs=None,
) -> tuple[Path | None, str]:
    """찾기 순서: 설정 경로, C:\\LDPlayer\\LDPlayer9, 레지스트리, 실행 중인 dnplayer.exe."""
    has = exists or _console_exists
    if configured:
        path = Path(configured)
        if has(path):
            return path, 'config'
    if has(DEFAULT_INSTALL):
        return DEFAULT_INSTALL, 'default'
    for path in (registry_dirs if registry_dirs is not None else _registry_dirs()):
        if has(path):
            return path, 'registry'
    for path in (process_dirs if process_dirs is not None else _running_dnplayer_dirs()):
        if has(path):
            return path, 'process'
    return None, ''


def run_ldconsole(install: Path, args: list[str], timeout: float = 30.0) -> tuple[int, str, str]:
    """시간 안에 안 끝나면 자식까지 끊는다. 잠금을 잡은 채 무한정 기다리지 않는다."""
    exe = install / 'ldconsole.exe'
    if not exe.is_file():
        return 127, '', f'ldconsole not found: {exe}'
    try:
        proc = subprocess.Popen(
            [str(exe), *args],
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            text=True,
            encoding='utf-8',
            errors='replace',
            creationflags=getattr(subprocess, 'CREATE_NO_WINDOW', 0),
        )
    except OSError as exc:
        return 1, '', str(exc)
    try:
        out, err = proc.communicate(timeout=timeout)
    except subprocess.TimeoutExpired:
        subprocess.run(
            ['taskkill', '/F', '/T', '/PID', str(proc.pid)],
            capture_output=True,
            text=True,
            timeout=5,
            creationflags=getattr(subprocess, 'CREATE_NO_WINDOW', 0),
        )
        try:
            out, err = proc.communicate(timeout=3)
        except subprocess.TimeoutExpired:
            proc.kill()
            out, err = proc.communicate(timeout=3)
        return 124, out or '', 'ldconsole timeout'
    return proc.returncode or 0, out or '', err or ''


def list_instances(install: Path) -> list[LdInstance]:
    _code, out, err = run_ldconsole(install, ['list2'], timeout=15)
    return parse_list2(out or err)


def instance_by_index(install: Path, index: int) -> LdInstance | None:
    for row in list_instances(install):
        if row.index == index:
            return row
    return None


def is_running(install: Path, index: int) -> bool:
    _code, out, err = run_ldconsole(install, ['isrunning', '--index', str(index)], timeout=15)
    parsed = parse_isrunning(out or err)
    if parsed is not None:
        return parsed
    row = instance_by_index(install, index)
    if row is None:
        return False
    return row.android_started == 1 or row.pid > 0


def config_path(install: Path, index: int) -> Path:
    return install / 'vms' / 'config' / f'leidian{index}.config'


def read_instance_config(install: Path, index: int) -> dict:
    path = config_path(install, index)
    if not path.is_file():
        return {}
    try:
        data = json.loads(path.read_text(encoding='utf-8'))
    except (OSError, json.JSONDecodeError):
        return {}
    return data if isinstance(data, dict) else {}


def read_configured_resolution(install: Path, index: int) -> tuple[int | None, int | None, int | None]:
    row = instance_by_index(install, index)
    if row is not None and row.width and row.height and row.dpi:
        return row.width, row.height, row.dpi
    width, height, dpi = parse_resolution_config(read_instance_config(install, index))
    if row is not None:
        width = row.width or width
        height = row.height or height
        dpi = row.dpi or dpi
    return width, height, dpi


def read_adb_debug(install: Path, index: int) -> int | None:
    return parse_adb_debug(read_instance_config(install, index))


def launch(install: Path, index: int) -> tuple[int, str, str]:
    return run_ldconsole(install, ['launch', '--index', str(index)], timeout=40)


def quit_instance(install: Path, index: int) -> tuple[int, str, str]:
    return run_ldconsole(install, ['quit', '--index', str(index)], timeout=40)


def modify_resolution(install: Path, index: int) -> tuple[int, str, str]:
    return run_ldconsole(
        install,
        ['modify', '--index', str(index), '--resolution', f'{TARGET_WIDTH},{TARGET_HEIGHT},{TARGET_DPI}'],
        timeout=40,
    )


def _stop_bundled_adb(install: Path) -> None:
    """LD플레이어에 딸린 adb 만 끝낸다. 플레이어 본체는 건드리지 않는다."""
    if sys.platform != 'win32':
        return
    root = str(install).replace("'", '')
    script = (
        "Get-CimInstance Win32_Process -Filter \"Name='adb.exe'\" | "
        f"Where-Object {{ $_.ExecutablePath -and $_.ExecutablePath.ToLower().StartsWith('{root.lower()}') }} | "
        'ForEach-Object { $_.ProcessId }'
    )
    try:
        proc = subprocess.run(
            ['powershell', '-NoProfile', '-Command', script],
            capture_output=True,
            text=True,
            timeout=12,
            encoding='utf-8',
            errors='replace',
            creationflags=getattr(subprocess, 'CREATE_NO_WINDOW', 0),
        )
    except (OSError, subprocess.TimeoutExpired):
        return
    for line in (proc.stdout or '').splitlines():
        pid = line.strip()
        if pid.isdigit():
            subprocess.run(
                ['taskkill', '/F', '/PID', pid],
                capture_output=True,
                creationflags=getattr(subprocess, 'CREATE_NO_WINDOW', 0),
            )


def reclaim_bridge_adb(install: Path | None) -> None:
    """버전 차이로 서버가 서로 죽을 때는 브릿지 adb 하나만 남긴다."""
    if install is not None:
        _stop_bundled_adb(install)
    run_adb(['kill-server'], timeout=15)
    run_adb(['start-server'], timeout=20)


def _connect_tcp(index: int) -> tuple[int, str]:
    code, out, err = run_adb(['connect', tcp_serial_for(index)], timeout=8)
    return code, f'{out}\n{err}'


def console_adb_serial(install: Path, index: int) -> str | None:
    _code, out, err = run_ldconsole(
        install,
        ['adb', '--index', str(index), '--command', 'get-serialno'],
        timeout=20,
    )
    return parse_console_serial(f'{out}\n{err}')


def connect_player(install: Path, index: int) -> ConnectResult:
    notes: list[str] = []
    code_text = ''
    try:
        _code, code_text = _connect_tcp(index)
    except OSError as exc:
        code_text = str(exc)
    if output_has_server_mismatch(code_text):
        reclaim_bridge_adb(install)
        _code, code_text = _connect_tcp(index)
        if output_has_server_mismatch(code_text):
            reclaim_bridge_adb(install)
            _code, code_text = _connect_tcp(index)
    devices = list_devices()
    serial = choose_serial(devices, index=index, console_serial=None)
    if serial:
        return ConnectResult(serial=serial, notes=notes)
    adb_debug = read_adb_debug(install, index)
    console_serial = None
    if adb_debug != 0:
        console_serial = console_adb_serial(install, index)
        if output_has_server_mismatch(code_text) or console_serial:
            reclaim_bridge_adb(install)
            _connect_tcp(index)
            devices = list_devices()
            serial = choose_serial(devices, index=index, console_serial=console_serial)
            if serial:
                return ConnectResult(serial=serial, notes=notes)
    notes.append(ADB_LOCAL_NOTE)
    return ConnectResult(serial=None, notes=notes)


def patch_phone_settings(data: dict) -> dict:
    """해상도 900×1600·dpi 320·ADB 로컬 연결만 바꾼다. 기기 식별 값은 그대로 둔다."""
    updated = dict(data)
    raw = updated.get('advancedSettings.resolution')
    resolution = dict(raw) if isinstance(raw, dict) else {}
    resolution['width'] = TARGET_WIDTH
    resolution['height'] = TARGET_HEIGHT
    updated['advancedSettings.resolution'] = resolution
    updated['advancedSettings.resolutionDpi'] = TARGET_DPI
    updated['basicSettings.adbDebug'] = 1
    return updated


def write_instance_config(path: Path, data: dict) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data, ensure_ascii=False, indent=4), encoding='utf-8')


def read_wm_size(serial: str) -> tuple[int, int] | None:
    from automation.adb_client import shell

    try:
        return parse_wm_size(shell(serial, 'wm size', timeout=8))
    except (RuntimeError, OSError):
        return None
