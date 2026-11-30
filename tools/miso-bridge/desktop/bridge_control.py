"""업데이트 확인과 연동 다시 시작. LD플레이어는 끄지 않는다."""
from __future__ import annotations

from desktop.config import APP_DATA_DIR, ensure_app_data

RESTART_FLAG_PATH = APP_DATA_DIR / 'restart.request'


def request_update() -> dict:
    from desktop.config import UPDATE_FLAG_PATH

    ensure_app_data()
    UPDATE_FLAG_PATH.write_text('prompt', encoding='utf-8')
    return {'ok': True, 'message': '업데이트 확인을 요청했습니다.'}


def request_restart() -> dict:
    ensure_app_data()
    RESTART_FLAG_PATH.write_text('bridge', encoding='utf-8')
    return {'ok': True, 'message': '연동 프로그램을 다시 시작합니다.'}
