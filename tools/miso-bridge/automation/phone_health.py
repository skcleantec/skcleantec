"""LD플레이어가 굳었는지 판정한다. 굳었다고 미소를 지운 것으로 보지 않는다."""
from __future__ import annotations

import time

FROZEN_NOTE = 'LD플레이어가 멈췄습니다. 다시 켜 주세요.'
FAILURES_TO_FREEZE = 2
CLOCK_SKEW_SEC = 10 * 60
FAST_FAILURE_SPAN_SEC = 45.0
MOTION_MAX_SEC = 120.0
WAKE_GAP_SEC = 30.0
FAILURE_DEBOUNCE_SEC = 8.0

_slow_failures = 0
_fast_failures = 0
_fail_started = 0.0
_last_fail_at = 0.0
_device_unix: int | None = None
_frozen_since: str | None = None
_last_miso: bool | None = None
_last_work = 0.0
_last_wall = 0.0


def judge_phone_frozen(
    *,
    consecutive_failures: int,
    device_unix: int | None,
    pc_unix: int,
) -> bool:
    """응답이 연속으로 끊기거나, 기기 시각이 PC 와 10분 이상 다르면 멈춘 것이다."""
    if consecutive_failures >= FAILURES_TO_FREEZE:
        return True
    if device_unix is None:
        return False
    return abs(int(pc_unix) - int(device_unix)) >= CLOCK_SKEW_SEC


def reset_health() -> None:
    """시험·다시 켜기 시작 때 판정만 비운다."""
    global _slow_failures, _fast_failures, _fail_started, _last_fail_at, _device_unix, _frozen_since
    _slow_failures = 0
    _fast_failures = 0
    _fail_started = 0.0
    _last_fail_at = 0.0
    _device_unix = None
    _frozen_since = None


def touch_work() -> None:
    """실제 명령이 끝났다는 표시. 이 표시가 2분 없으면 동작 중을 푼다."""
    global _last_work
    _last_work = time.monotonic()


def remember_miso(installed: bool | None) -> None:
    global _last_miso
    if installed is not None:
        _last_miso = installed


def note_device_unix(value: int | None) -> None:
    global _device_unix
    _device_unix = value


def note_probe_ok() -> None:
    global _slow_failures, _fast_failures, _fail_started
    _slow_failures = 0
    _fast_failures = 0
    _fail_started = 0.0
    touch_work()


def note_probe_failure(*, slow: bool) -> None:
    """같은 읽기의 재시도는 한 번으로 센다."""
    global _slow_failures, _fast_failures, _fail_started, _last_fail_at
    now = time.monotonic()
    if _last_fail_at > 0 and now - _last_fail_at < FAILURE_DEBOUNCE_SEC:
        return
    _last_fail_at = now
    if _fail_started <= 0:
        _fail_started = now
    if slow:
        _slow_failures += 1
    else:
        _fast_failures += 1


def _consecutive() -> int:
    if _slow_failures >= FAILURES_TO_FREEZE:
        return _slow_failures
    if _fast_failures >= FAILURES_TO_FREEZE and _fail_started > 0:
        if time.monotonic() - _fail_started >= FAST_FAILURE_SPAN_SEC:
            return _fast_failures
    return 0


def health_view() -> dict:
    """frozen, frozenSince, misoKnown. 멈춤이 풀리면 frozenSince 를 지운다."""
    global _frozen_since
    frozen = judge_phone_frozen(
        consecutive_failures=_consecutive(),
        device_unix=_device_unix,
        pc_unix=int(time.time()),
    )
    if frozen and not _frozen_since:
        from automation.chat_list import _now_iso

        _frozen_since = _now_iso()
    if not frozen:
        _frozen_since = None
    return {
        'frozen': frozen,
        'frozenSince': _frozen_since,
        'misoKnown': _last_miso,
    }


def settle_automation() -> bool:
    """작업 표시가 2분 넘게 없으면 동작 중을 푼다. 켜진 플레이어는 끄지 않는다."""
    from automation.chat_list import is_automation_active, release_stuck_automation

    if not is_automation_active():
        return False
    if _last_work <= 0:
        touch_work()
        return True
    if time.monotonic() - _last_work < MOTION_MAX_SEC:
        return True
    release_stuck_automation()
    return False


def maybe_reconnect_after_pause() -> None:
    """루프가 30초 이상 비면(절전에서 깨어난 뒤) adb 를 한 번 다시 연결한다."""
    global _last_wall
    now = time.time()
    previous = _last_wall
    _last_wall = now
    if previous <= 0 or now - previous < WAKE_GAP_SEC:
        return
    from automation.ldplayer_setup import setup_active

    if setup_active():
        return
    try:
        from automation.ldplayer import connect_player
        from automation.phone_source import ldplayer_index, ldplayer_install

        install, _how = ldplayer_install()
        if install is None:
            return
        connect_player(install, ldplayer_index())
    except Exception:
        return
