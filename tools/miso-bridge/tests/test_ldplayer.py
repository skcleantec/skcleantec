"""LD플레이어 고르기. 켜져 있는 플레이어는 크기 버튼 없이 끄지 않는다."""
from __future__ import annotations

import tempfile
import unittest
from pathlib import Path

import automation.adb_client as adb
import automation.ldplayer as ld
import automation.phone_source as phone
import desktop.config as config
from automation.adb_client import AdbDevice, output_has_server_mismatch
from automation.ldplayer import (
    FIX_RESOLUTION_NOTE,
    WM_SIZE_NOTE,
    choose_serial,
    discover_install_dir,
    parse_isrunning,
    parse_list2,
    parse_wm_size,
    resolution_matches,
)
from automation.phone_source import fix_phone_resolution, phone_status_fields, start_selected_phone
from automation.status_probe import resolve_setup_stage


class ParseTest(unittest.TestCase):
    def test_list2_line_has_size(self) -> None:
        rows = parse_list2('0,LDPlayer,46074722,3278518,1,10840,22840,900,1600,320\n')
        self.assertEqual(len(rows), 1)
        row = rows[0]
        self.assertEqual(row.index, 0)
        self.assertEqual(row.name, 'LDPlayer')
        self.assertEqual(row.top_hwnd, 46074722)
        self.assertEqual((row.width, row.height, row.dpi), (900, 1600, 320))
        self.assertTrue(resolution_matches(row.width, row.height, row.dpi))

    def test_tablet_size_is_not_ok(self) -> None:
        self.assertFalse(resolution_matches(1600, 900, 240))

    def test_isrunning_and_wm_size(self) -> None:
        self.assertTrue(parse_isrunning('running'))
        self.assertFalse(parse_isrunning('stop'))
        self.assertEqual(parse_wm_size('Physical size: 900x1600\nOverride size: 1600x900\n'), (1600, 900))

    def test_discover_order(self) -> None:
        default = Path(r'C:\LDPlayer\LDPlayer9')
        registry = Path(r'D:\from-registry')
        process = Path(r'D:\from-process')
        configured = Path(r'D:\configured')

        def exists(path: Path) -> bool:
            return path in (default, registry, process, configured)

        found, how = discover_install_dir(
            configured=str(configured),
            exists=exists,
            registry_dirs=[registry],
            process_dirs=[process],
        )
        self.assertEqual(found, configured)
        self.assertEqual(how, 'config')

        found, how = discover_install_dir(
            exists=exists,
            registry_dirs=[registry],
            process_dirs=[process],
        )
        self.assertEqual(found, default)
        self.assertEqual(how, 'default')

        found, how = discover_install_dir(
            exists=lambda path: path == registry,
            registry_dirs=[registry],
            process_dirs=[process],
        )
        self.assertEqual(how, 'registry')

        found, how = discover_install_dir(
            exists=lambda path: path == process,
            registry_dirs=[registry],
            process_dirs=[process],
        )
        self.assertEqual(how, 'process')
        self.assertIsNone(
            discover_install_dir(exists=lambda _path: False, registry_dirs=[], process_dirs=[])[0]
        )

    def test_serial_prefers_tcp_and_ignores_other_emulator(self) -> None:
        devices = [
            AdbDevice('emulator-5554', 'device'),
            AdbDevice('127.0.0.1:5555', 'device'),
        ]
        self.assertEqual(choose_serial(devices, index=0, console_serial=None), '127.0.0.1:5555')
        only_emulator = [AdbDevice('emulator-5554', 'device')]
        self.assertIsNone(choose_serial(only_emulator, index=0, console_serial=None))
        self.assertEqual(
            choose_serial(only_emulator, index=0, console_serial='emulator-5554'),
            'emulator-5554',
        )

    def test_server_mismatch_text(self) -> None:
        self.assertTrue(
            output_has_server_mismatch("adb server version (41) doesn't match this client (36); killing...")
        )
        self.assertFalse(output_has_server_mismatch('connected to 127.0.0.1:5555'))


class PhonePolicyTest(unittest.TestCase):
    def setUp(self) -> None:
        self._tmp = tempfile.TemporaryDirectory()
        self._root = Path(self._tmp.name)
        self._orig_app = config.APP_DATA_DIR
        self._orig_config = config.CONFIG_PATH
        config.APP_DATA_DIR = self._root
        config.CONFIG_PATH = self._root / 'config.json'
        phone.reset_phone_cache()
        self._calls: list[list[str]] = []
        self._running = True
        self._orig_run = ld.run_ldconsole
        ld.run_ldconsole = self._run  # type: ignore[method-assign]

    def tearDown(self) -> None:
        ld.run_ldconsole = self._orig_run  # type: ignore[method-assign]
        config.APP_DATA_DIR = self._orig_app
        config.CONFIG_PATH = self._orig_config
        phone.reset_phone_cache()
        self._tmp.cleanup()

    def _use_ldplayer(self) -> None:
        config.save_config(
            {
                'phoneSource': 'ldplayer',
                'ldplayer': {'installDir': str(self._root), 'index': 0, 'foundBy': 'config'},
            }
        )
        (self._root / 'ldconsole.exe').write_text('', encoding='utf-8')

    def _run(self, install: Path, args: list[str], timeout: float = 30.0) -> tuple[int, str, str]:
        self._calls.append(list(args))
        if args[0] == 'isrunning':
            return 0, 'running' if self._running else 'stop', ''
        if args[0] == 'list2':
            return 0, '0,LDPlayer,11,22,1,3,4,1600,900,240\n', ''
        if args[0] == 'quit':
            self._running = False
            return 0, '', ''
        return 0, '', ''

    def test_running_wrong_size_does_not_quit(self) -> None:
        self._use_ldplayer()
        ok, message = start_selected_phone()
        self.assertTrue(ok)
        self.assertEqual(message, FIX_RESOLUTION_NOTE)
        self.assertFalse(any(call[0] == 'quit' for call in self._calls))
        self.assertFalse(any(call[0] == 'modify' for call in self._calls))

    def test_fix_resolution_quits_only_when_asked(self) -> None:
        self._use_ldplayer()
        ok, message = fix_phone_resolution()
        self.assertTrue(ok)
        self.assertIn('다시 켰습니다', message)
        names = [call[0] for call in self._calls]
        self.assertLess(names.index('quit'), names.index('modify'))
        self.assertLess(names.index('modify'), names.index('launch'))
        modify = next(call for call in self._calls if call[0] == 'modify')
        self.assertEqual(modify, ['modify', '--index', '0', '--resolution', '900,1600,320'])

    def test_status_note_when_size_is_wrong(self) -> None:
        self._use_ldplayer()
        phone._ld_connect = lambda force=False: ld.ConnectResult(serial=None, notes=[ld.ADB_LOCAL_NOTE])  # type: ignore[method-assign]
        fields = phone_status_fields(serial=None)
        self.assertEqual(fields['phoneSource'], 'ldplayer')
        self.assertEqual(fields['phoneName'], 'LD플레이어')
        self.assertEqual(fields['resolution'], '1600x900')
        self.assertFalse(fields['resolutionOk'])
        self.assertIn(FIX_RESOLUTION_NOTE, fields['notes'])
        self.assertIn(ld.ADB_LOCAL_NOTE, fields['notes'])

    def test_wm_mismatch_note(self) -> None:
        self._calls.clear()

        def sized(install: Path, args: list[str], timeout: float = 30.0) -> tuple[int, str, str]:
            if args[0] == 'list2':
                return 0, '0,LDPlayer,11,22,1,3,4,900,1600,320\n', ''
            return 0, 'running', ''

        ld.run_ldconsole = sized  # type: ignore[method-assign]
        self._use_ldplayer()
        phone._ld_connect = lambda force=False: ld.ConnectResult(serial='127.0.0.1:5555', notes=[])  # type: ignore[method-assign]
        orig_wm = phone.read_wm_size
        phone.read_wm_size = lambda serial: (1600, 900)  # type: ignore[method-assign]
        try:
            fields = phone_status_fields(serial='127.0.0.1:5555')
        finally:
            phone.read_wm_size = orig_wm  # type: ignore[method-assign]
        self.assertEqual(fields['resolution'], '1600x900')
        self.assertFalse(fields['resolutionOk'])
        self.assertIn(WM_SIZE_NOTE, fields['notes'])
        self.assertNotIn(FIX_RESOLUTION_NOTE, fields['notes'])

    def test_avd_source_skips_tcp_device(self) -> None:
        config.save_config({'phoneSource': 'avd'})
        orig_list = adb.list_devices
        orig_shell = adb.shell
        adb.list_devices = lambda: [  # type: ignore[method-assign]
            AdbDevice('127.0.0.1:5555', 'device'),
            AdbDevice('emulator-5554', 'device'),
        ]
        adb.shell = lambda *args, **kwargs: ''  # type: ignore[method-assign]
        try:
            device = phone.command_device()
        finally:
            adb.list_devices = orig_list  # type: ignore[method-assign]
            adb.shell = orig_shell  # type: ignore[method-assign]
        self.assertIsNotNone(device)
        assert device is not None
        self.assertEqual(device.serial, 'emulator-5554')

    def test_ldplayer_stage_does_not_wait_on_locale(self) -> None:
        stage = resolve_setup_stage(
            devices=[],
            online_serial='127.0.0.1:5555',
            miso_installed=True,
            logged_in=True,
            locale_korean=False,
            source='ldplayer',
            player_running=True,
            player_installed=True,
        )
        self.assertEqual(stage, 'ready')

    def test_locale_note_only(self) -> None:
        config.save_config({'phoneSource': 'ldplayer', 'ldplayer': {'installDir': str(self._root), 'index': 0}})
        notes = phone.locale_timezone_notes('en-US', 'America/New_York')
        self.assertEqual(notes, [ld.LOCALE_NOTE, ld.TIMEZONE_NOTE])
        self.assertEqual(phone.locale_timezone_notes('ko-KR', 'Asia/Seoul'), [])


if __name__ == '__main__':
    unittest.main()
