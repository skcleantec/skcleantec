"""상태 조회가 adb·ldconsole 을 끝까지 기다리지 않게 한다."""
from __future__ import annotations

import threading
import time

from version_info import APP_VERSION

_lock = threading.Lock()
_snapshot: dict | None = None
_snapshot_at = 0.0
_inflight: threading.Thread | None = None


def reset_status_cache() -> None:
    global _snapshot, _snapshot_at, _inflight
    with _lock:
        _snapshot = None
        _snapshot_at = 0.0
        _inflight = None


def cached_answer(budget: float, refresh) -> dict:
    """budget 초 안에 새 값이 없으면 마지막 값에 stale 을 붙여 바로 돌려준다."""
    global _inflight, _snapshot, _snapshot_at
    with _lock:
        age = time.time() - _snapshot_at if _snapshot is not None else None
        if _snapshot is not None and age is not None and age <= budget:
            out = dict(_snapshot)
            out.pop('_at', None)
            out['stale'] = False
            return out
        if _inflight is None or not _inflight.is_alive():
            _inflight = threading.Thread(
                target=_refresh,
                args=(refresh,),
                name='status-refresh',
                daemon=True,
            )
            _inflight.start()
        inflight = _inflight
        previous = dict(_snapshot) if _snapshot is not None else None
    if previous is not None:
        previous.pop('_at', None)
        previous['stale'] = True
        return previous
    inflight.join(budget)
    with _lock:
        if _snapshot is not None:
            out = dict(_snapshot)
            out.pop('_at', None)
            out['stale'] = False
            return out
    return {
        'ok': True,
        'stale': True,
        'appVersion': APP_VERSION,
        'phase': 'release',
        'setupStage': 'booting',
    }


def _refresh(refresh) -> None:
    global _snapshot, _snapshot_at
    try:
        value = refresh()
    except Exception:
        return
    if not isinstance(value, dict):
        return
    with _lock:
        _snapshot = dict(value)
        _snapshot_at = time.time()
