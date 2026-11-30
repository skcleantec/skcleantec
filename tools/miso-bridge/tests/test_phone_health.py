"""LD플레이어 멈춤 판정. 고객 글은 넣지 않는다."""
from __future__ import annotations

import unittest

from automation.phone_health import CLOCK_SKEW_SEC, judge_phone_frozen


class JudgeFrozenTest(unittest.TestCase):
    def test_consecutive_failures_freeze(self) -> None:
        now = 1_700_000_000
        self.assertFalse(
            judge_phone_frozen(consecutive_failures=1, device_unix=now, pc_unix=now)
        )
        self.assertTrue(
            judge_phone_frozen(consecutive_failures=2, device_unix=now, pc_unix=now)
        )

    def test_clock_skew_freezes(self) -> None:
        now = 1_700_000_000
        self.assertFalse(
            judge_phone_frozen(
                consecutive_failures=0,
                device_unix=now - (CLOCK_SKEW_SEC - 1),
                pc_unix=now,
            )
        )
        self.assertTrue(
            judge_phone_frozen(
                consecutive_failures=0,
                device_unix=now - CLOCK_SKEW_SEC,
                pc_unix=now,
            )
        )

    def test_healthy_phone_is_not_frozen(self) -> None:
        now = 1_700_000_000
        self.assertFalse(
            judge_phone_frozen(consecutive_failures=0, device_unix=now - 30, pc_unix=now)
        )
        self.assertFalse(
            judge_phone_frozen(consecutive_failures=0, device_unix=None, pc_unix=now)
        )
