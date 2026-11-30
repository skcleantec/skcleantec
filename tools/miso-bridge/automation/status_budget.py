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
    """캐시만 읽어 바로 답한다. adb 가 끝날 때까지 기다리지 않는다."""
    global _inflight
    snap = _snapshot
    at = _snapshot_at
    if isinstance(snap, dict) and (time.time() - at) <= budget:
        out = dict(snap)
        out.pop('_at', None)
        out['stale'] = False
        return out
    if _inflight is None or not _inflight.is_alive():
        with _lock:
            if _inflight is None or not _inflight.is_alive():
                _inflight = threading.Thread(
                    target=_refresh,
                    args=(refresh,),
                    name='status-refresh',
                    daemon=True,
                )
                _inflight.start()
    if isinstance(snap, dict):
        previous = dict(snap)
        previous.pop('_at', None)
        previous['stale'] = True
        return previous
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
