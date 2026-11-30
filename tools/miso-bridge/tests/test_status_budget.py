"""멈춘 adb 여도 /status 는 제한 시간 안에 stale 로 답한다."""
from __future__ import annotations

import threading
import time
import unittest

from automation import status_budget
from automation.status_budget import cached_answer, reset_status_cache


class StatusBudgetTest(unittest.TestCase):
    def setUp(self) -> None:
        self._release = threading.Event()
        reset_status_cache()

    def tearDown(self) -> None:
        self._release.set()
        time.sleep(0.05)
        reset_status_cache()

    def test_hung_probe_returns_stale_within_budget(self) -> None:
        def hang() -> dict:
            self._release.wait(30)
            return {'ok': True, 'setupStage': 'ready'}

        started = time.perf_counter()
        payload = cached_answer(0.3, hang)
        elapsed = time.perf_counter() - started
        self.assertLess(elapsed, 1.0)
        self.assertTrue(payload['stale'])
        self.assertTrue(payload['ok'])

    def test_old_snapshot_returns_immediately_while_probe_hangs(self) -> None:
        status_budget._snapshot = {'ok': True, 'setupStage': 'ready', 'resolution': '900x1600'}
        status_budget._snapshot_at = time.time() - 30

        def hang() -> dict:
            self._release.wait(30)
            return {'ok': True, 'setupStage': 'booting'}

        started = time.perf_counter()
        payload = cached_answer(2.0, hang)
        elapsed = time.perf_counter() - started
        self.assertLess(elapsed, 0.5)
        self.assertTrue(payload['stale'])
        self.assertEqual(payload['setupStage'], 'ready')
        self.assertEqual(payload['resolution'], '900x1600')
