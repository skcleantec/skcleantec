"""LD플레이어 설치·설정 상태. 이 PC의 플레이어는 켜지 않고 고치지도 않는다."""
from __future__ import annotations

import tempfile
import unittest
from pathlib import Path
from unittest import mock

import automation.ldplayer as ld
import automation.ldplayer_install as install
import automation.ldplayer_setup as setup
import automation.phone_source as phone
from automation.ldplayer import patch_phone_settings, write_instance_config
from automation.status_probe import resolve_setup_stage

_OLD_STAGES = {'no_emulator', 'emulator_off', 'locale_pending', 'warming'}


class StageTest(unittest.TestCase):
    def test_stages(self) -> None:
        cases = [
            ({'player_installed': False, 'install_phase': 'idle'}, 'no_ldplayer'),
            ({'player_installed': False, 'install_phase': 'downloading'}, 'ldplayer_installing'),
            ({'player_installed': True, 'install_phase': 'installer_open'}, 'ldplayer_installing'),
            ({'player_installed': True, 'install_phase': 'installed', 'setup_active': True}, 'ldplayer_setup'),
            ({'player_installed': True, 'install_phase': 'installed', 'player_running': False}, 'ldplayer_off'),
            ({'player_installed': True, 'install_phase': 'installed', 'player_running': True, 'online': False}, 'booting'),
            (
                {
                    'player_installed': True,
                    'install_phase': 'installed',
                    'player_running': True,
                    'online': True,
                    'phone_busy': True,
                },
                'phone_busy',
            ),
            (
                {
                    'player_installed': True,
                    'install_phase': 'installed',
                    'player_running': True,
                    'online': False,
                    'phone_frozen': True,
                },
                'phone_frozen',
            ),
            (
                {
                    'player_installed': True,
                    'install_phase': 'installed',
                    'player_running': True,
                    'online': True,
                    'miso_installed': False,
                },
                'no_miso',
            ),
            (
                {
                    'player_installed': True,
                    'install_phase': 'installed',
                    'player_running': True,
                    'online': True,
                    'miso_installed': True,
                    'logged_in': False,
                },
                'miso_logged_out',
            ),
            (
                {
                    'player_installed': True,
                    'install_phase': 'installed',
                    'player_running': True,
                    'online': True,
                    'miso_installed': True,
                    'logged_in': True,
                },
                'ready',
            ),
        ]
        for extra, expected in cases:
            kwargs = {
                'player_installed': True,
                'install_phase': 'installed',
                'setup_active': False,
                'player_running': True,
                'online': True,
                'phone_busy': False,
                'miso_installed': True,
                'logged_in': True,
            }
            kwargs.update(extra)
            stage = resolve_setup_stage(**kwargs)
            self.assertEqual(stage, expected)
            self.assertNotIn(stage, _OLD_STAGES)


class ConfigPatchTest(unittest.TestCase):
    def test_only_size_and_adb_change(self) -> None:
        original = {
            'advancedSettings.resolution': {'width': 1280, 'height': 720},
            'advancedSettings.resolutionDpi': 240,
            'basicSettings.adbDebug': 0,
            'propertySettings.phoneIMEI': 'keep-me',
        }
        patched = patch_phone_settings(original)
        self.assertEqual(original['advancedSettings.resolution']['width'], 1280)
        self.assertEqual(patched['advancedSettings.resolution'], {'width': 900, 'height': 1600})
        self.assertEqual(patched['advancedSettings.resolutionDpi'], 320)
        self.assertEqual(patched['basicSettings.adbDebug'], 1)
        self.assertEqual(patched['propertySettings.phoneIMEI'], 'keep-me')
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / 'leidian0.config'
            write_instance_config(path, patched)
            text = path.read_text(encoding='utf-8')
        self.assertIn('keep-me', text)
        self.assertIn('"width": 900', text)

    def test_running_player_is_not_rewritten(self) -> None:
        written: list[Path] = []
        orig_install = phone.ldplayer_install
        orig_running = ld.is_running
        orig_write = ld.write_instance_config
        phone.ldplayer_install = lambda: (Path('C:/ld-test-not-real'), 'test')  # type: ignore[method-assign]
        ld.is_running = lambda install, index: True  # type: ignore[method-assign]
        ld.write_instance_config = lambda path, data: written.append(path)  # type: ignore[method-assign]
        try:
            setup.run_setup_once()
        finally:
            phone.ldplayer_install = orig_install  # type: ignore[method-assign]
            ld.is_running = orig_running  # type: ignore[method-assign]
            ld.write_instance_config = orig_write  # type: ignore[method-assign]
        self.assertEqual(written, [])


class SignatureTest(unittest.TestCase):
    def tearDown(self) -> None:
        install._set('idle', None, '')

    def test_bad_signature_does_not_open(self) -> None:
        opened: list[Path] = []
        install.accept_and_open(
            Path('installer.exe'),
            read_signature=lambda path: ('NotSigned', 'CN=Other'),
            launch=lambda path: opened.append(path),
        )
        self.assertEqual(opened, [])
        self.assertEqual(install.install_view(installed=False)['phase'], 'failed')
        self.assertIn('실행하지 않았습니다', install.install_view(installed=False)['message'])

    def test_download_reports_percent(self) -> None:
        payload = b'abcdefgh'
        seen: list[int] = []

        class _Response:
            headers = {'Content-Length': str(len(payload))}

            def read(self, size: int) -> bytes:
                chunk = payload[self._pos : self._pos + size]
                self._pos += len(chunk)
                return chunk

            def __enter__(self):
                self._pos = 0
                return self

            def __exit__(self, *args):
                return False

        with tempfile.TemporaryDirectory() as tmp:
            dest = Path(tmp) / 'LDPlayer9.exe'
            with mock.patch('urllib.request.urlopen', return_value=_Response()):
                install.download_installer(dest, seen.append)
            self.assertEqual(dest.read_bytes(), payload)
        self.assertIn(100, seen)
        self.assertTrue(any(0 < value < 100 for value in seen))
