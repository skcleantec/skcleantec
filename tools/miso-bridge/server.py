"""Miso bridge HTTP server — port 17891 (skeleton phase)."""
from __future__ import annotations

import faulthandler
import json
import logging
import signal
import sys
import threading
import time
from datetime import datetime, timezone, timedelta
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from typing import Any
from urllib.parse import parse_qs, urlparse

from automation.chat_extract import extract_current_chat
from automation.chat_list import CHAT_REQUIRED_MESSAGE, open_chats
from automation.chat_send import send_chat_message
from automation.emulator_launcher import (
    open_miso_app,
    open_miso_install_screen,
    our_emulator_online,
    start_emulator_detached,
)
from automation.status_probe import build_status_payload
from bridge_config import HOST, PORT
from version_info import APP_VERSION, BRIDGE_API_VERSION

logging.basicConfig(
    level=logging.INFO,
    format='%(asctime)s [%(levelname)s] %(message)s',
    datefmt='%H:%M:%S',
)
logger = logging.getLogger('miso-bridge')

KST = timezone(timedelta(hours=9))
_crm_status_at = 0.0


def _action_status(payload: dict) -> int:
    code = str(payload.get('code') or '')
    if code in (
        'NOT_IN_ROOM',
        'ROOM_MISMATCH',
        'DRAFT_IN_CHAT',
        'BUSY_IN_ROOM',
        'NOT_ON_FIRST_SCREEN',
        'SAME_NAME',
        'TEXT_MISMATCH',
        'IMAGE_COUNT',
    ):
        return 409
    if payload.get('ok'):
        return 200
    if code == 'BAD_REQUEST':
        return 400
    return 503


def _exception_code(exc: BaseException, default: str = 'UI_CHANGED') -> str:
    code = getattr(exc, 'code', None)
    if isinstance(code, str) and code:
        return code
    return default


def note_crm_status_request() -> None:
    global _crm_status_at
    _crm_status_at = time.time()


def crm_status_recent() -> bool:
    return (time.time() - _crm_status_at) <= 60


def _dump_status_hang() -> None:
    """상태 조회가 5초를 넘으면 모든 스레드 스택을 로그에 남긴다."""
    from desktop.config import APP_DATA_DIR

    path = APP_DATA_DIR / 'status-hang.log'
    try:
        path.parent.mkdir(parents=True, exist_ok=True)
        with path.open('a', encoding='utf-8') as handle:
            handle.write(f'\n--- status hang {time.strftime("%H:%M:%S")} ---\n')
            faulthandler.dump_traceback(handle, all_threads=True)
    except OSError:
        logger.exception('status hang dump failed')
    logger.error('status hung over 5s; stacks in %s', path)


def _request_is_from_crm(handler: BaseHTTPRequestHandler) -> bool:
    client = (handler.headers.get('X-Cbiseo-Client') or '').strip().lower()
    if client == 'tray':
        return False
    if client == 'crm':
        return True
    return bool((handler.headers.get('Origin') or '').strip())


def _send_cors_headers(handler: BaseHTTPRequestHandler) -> None:
    handler.send_header('Access-Control-Allow-Origin', '*')
    handler.send_header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
    handler.send_header(
        'Access-Control-Allow-Headers',
        'Content-Type, Authorization, Access-Control-Request-Private-Network, X-Cbiseo-Client',
    )
    handler.send_header('Access-Control-Allow-Private-Network', 'true')
    handler.send_header('Access-Control-Max-Age', '86400')


def _json_response(handler: BaseHTTPRequestHandler, status: int, payload: dict[str, Any]) -> None:
    body = json.dumps(payload, ensure_ascii=False).encode('utf-8')
    handler.send_response(status)
    handler.send_header('Content-Type', 'application/json; charset=utf-8')
    _send_cors_headers(handler)
    handler.send_header('Content-Length', str(len(body)))
    handler.end_headers()
    handler.wfile.write(body)


def _read_json_body(handler: BaseHTTPRequestHandler) -> dict[str, Any]:
    length = int(handler.headers.get('Content-Length') or 0)
    if length <= 0:
        return {}
    raw = handler.rfile.read(length)
    if not raw:
        return {}
    data = json.loads(raw.decode('utf-8'))
    return data if isinstance(data, dict) else {}


class BridgeHandler(BaseHTTPRequestHandler):
    server_version = f'MisoBridge/{APP_VERSION}'

    def log_message(self, fmt: str, *args: Any) -> None:
        logger.info('%s - %s', self.address_string(), fmt % args)

    def do_OPTIONS(self) -> None:
        self.send_response(204)
        _send_cors_headers(self)
        self.end_headers()

    def do_GET(self) -> None:
        parsed = urlparse(self.path)
        path = parsed.path.rstrip('/') or '/'
        if path == '/status':
            hang = threading.Timer(5.0, _dump_status_hang)
            hang.daemon = True
            hang.start()
            try:
                if _request_is_from_crm(self):
                    note_crm_status_request()
                qs = parse_qs(parsed.query or '')
                lite = qs.get('lite', [''])[0] in ('1', 'true', 'yes')
                payload = build_status_payload(lite=lite)
                payload['crmConnected'] = crm_status_recent()
                from automation.chat_list import screen_held
                from automation.chat_watch import watch_view
                from automation.room_watch import room_view

                room = room_view()
                payload['chatAlerts'] = list(watch_view().get('chatAlerts') or [])
                payload['room'] = room
                payload['idleOnList'] = room.get('pageMode') == 'chat_list' and not screen_held()
                _json_response(self, 200, payload)
            except Exception as e:
                logger.exception('status failed')
                _json_response(
                    self,
                    500,
                    {
                        'ok': False,
                        'error': f'상태 조회 실패: {e}',
                        'code': 'BRIDGE_NOT_READY',
                    },
                )
            finally:
                hang.cancel()
            return
        _json_response(self, 404, {'ok': False, 'error': 'not found', 'code': 'NOT_FOUND'})

    def do_POST(self) -> None:
        path = urlparse(self.path).path.rstrip('/') or '/'
        try:
            body = _read_json_body(self)
        except json.JSONDecodeError:
            _json_response(self, 400, {'ok': False, 'error': 'JSON 형식 오류', 'code': 'BAD_REQUEST'})
            return

        if path == '/open-chats':
            try:
                force_launch = bool(body.get('forceLaunch'))
                payload = open_chats(force_launch=force_launch, limit=body.get('limit', 30))
                status = 200 if payload.get('ok') else 503
                _json_response(self, status, payload)
            except Exception as e:
                logger.exception('open-chats failed')
                _json_response(
                    self,
                    500,
                    {
                        'ok': False,
                        'error': f'채팅 목록 연결 실패: {e}',
                        'code': _exception_code(e),
                        'items': [],
                    },
                )
            return

        if path == '/extract':
            try:
                chat_id = str(body.get('chatId') or body.get('chat_id') or '').strip() or None
                payload = extract_current_chat(chat_id=chat_id)
                _json_response(self, _action_status(payload), payload)
            except Exception as e:
                logger.exception('extract failed')
                err_name = type(e).__name__
                if 'Timeout' in err_name:
                    msg = (
                        '에뮬레이터가 응답하지 않습니다. 「응답 없음」 팝업 → 「대기」 후 '
                        '미소 채팅방을 연 뒤 다시 시도해 주세요.'
                    )
                    code = 'ADB_TIMEOUT'
                else:
                    msg = f'정보 가져오기 실패: {e}'
                    code = _exception_code(e)
                _json_response(
                    self,
                    500,
                    {
                        'ok': False,
                        'error': msg,
                        'code': code,
                    },
                )
            return

        if path == '/send-message':
            text = str(body.get('text') or body.get('message') or '').strip()
            if not text:
                _json_response(
                    self,
                    400,
                    {'ok': False, 'error': 'message 필드가 필요합니다.', 'code': 'BAD_REQUEST'},
                )
                return
            chat_id = str(body.get('chatId') or body.get('chat_id') or '').strip() or None
            try:
                payload = send_chat_message(message=text, chat_id=chat_id)
                _json_response(self, _action_status(payload), payload)
            except Exception as e:
                logger.exception('send-message failed')
                _json_response(
                    self,
                    500,
                    {
                        'ok': False,
                        'error': f'메시지 전송 실패: {e}',
                        'code': _exception_code(e),
                    },
                )
            return

        if path == '/emulator/show':
            from desktop.single_instance import emulator_show_response

            status, payload = emulator_show_response(online=our_emulator_online())
            _json_response(self, status, payload)
            return

        if path == '/emulator/start':
            ok, detail = start_emulator_detached()
            if ok:
                _json_response(
                    self,
                    200,
                    {
                        'ok': True,
                        'message': detail,
                    },
                )
            else:
                _json_response(
                    self,
                    500,
                    {'ok': False, 'error': detail, 'code': 'BRIDGE_NOT_READY'},
                )
            return

        if path == '/ldplayer/install':
            from automation.ldplayer_install import request_install

            ok, detail = request_install()
            _json_response(self, 200, {'ok': ok, 'message': detail})
            return

        if path == '/ldplayer/setup':
            from automation.ldplayer_setup import request_setup

            ok, detail = request_setup()
            _json_response(self, 200, {'ok': ok, 'message': detail})
            return

        if path == '/ldplayer/reboot':
            from automation.ldplayer_reboot import request_reboot

            ok, detail = request_reboot()
            _json_response(self, 200 if ok else 503, {'ok': ok, 'message': detail})
            return

        if path == '/phone/fix-resolution':
            from automation.phone_source import fix_phone_resolution

            ok, detail = fix_phone_resolution()
            if ok:
                _json_response(self, 200, {'ok': True, 'message': detail})
            else:
                _json_response(
                    self,
                    500,
                    {'ok': False, 'error': detail, 'code': 'BRIDGE_NOT_READY'},
                )
            return

        if path == '/miso/open':
            ok, detail = open_miso_app()
            if ok:
                _json_response(self, 200, {'ok': True, 'message': detail})
            else:
                _json_response(self, 503, {'ok': False, 'error': detail, 'code': 'BRIDGE_NOT_READY'})
            return

        if path == '/arrange-layout':
            from desktop.emulator_window import arrange_player_window

            screen = body.get('screen') if isinstance(body.get('screen'), dict) else body
            payload = arrange_player_window(screen)
            _json_response(self, 200 if payload.get('ok') else 503, payload)
            return

        if path == '/return-list':
            from automation.chat_list import return_to_chat_list

            payload = return_to_chat_list()
            _json_response(self, _action_status(payload), payload)
            return

        if path == '/send-sequence':
            from automation.chat_send import send_sequence
            from automation.list_actions import send_from_list

            steps = body.get('steps') if isinstance(body.get('steps'), list) else []
            chat_id = str(body.get('chatId') or '').strip() or None
            try:
                gap = int(body['gapMs']) if body.get('gapMs') is not None else None
            except (TypeError, ValueError):
                gap = None
            if body.get('fromList'):
                payload = send_from_list(steps=steps, chat_id=chat_id or '', gap_ms=gap)
            else:
                payload = send_sequence(steps=steps, chat_id=chat_id, gap_ms=gap)
            _json_response(self, _action_status(payload), payload)
            return

        if path == '/watch/chat-list':
            from automation.chat_watch import set_watch

            interval = body.get('intervalSec')
            try:
                interval_sec = int(interval) if interval is not None else None
            except (TypeError, ValueError):
                interval_sec = None
            view = set_watch(enabled=bool(body.get('enabled')), interval_sec=interval_sec)
            _json_response(self, 200, {'ok': True, **view})
            return

        if path == '/watch/ack':
            from automation.chat_watch import ack_chat_ids

            raw = body.get('chatIds')
            ids = [str(item) for item in raw] if isinstance(raw, list) else []
            _json_response(self, 200, {'ok': True, 'acked': ack_chat_ids(ids)})
            return

        if path == '/chat/transcript':
            from automation.chat_list import MisoChatError
            from automation.chat_transcript import extract_transcript

            chat_id = str(body.get('chatId') or '').strip()
            if not chat_id:
                _json_response(self, 400, {'ok': False, 'error': 'chatId 가 필요합니다.', 'code': 'BAD_REQUEST'})
                return
            try:
                limit = int(body.get('maxMessages') or 80)
            except (TypeError, ValueError):
                limit = 80
            try:
                payload = extract_transcript(chat_id=chat_id, max_messages=limit)
                _json_response(self, 200 if payload.get('ok') else 503, payload)
            except MisoChatError as exc:
                _json_response(self, 503, {'ok': False, 'error': str(exc), 'code': getattr(exc, 'code', 'CHAT_NOT_FOUND')})
            except Exception as exc:
                logger.exception('transcript failed')
                _json_response(self, 500, {'ok': False, 'error': '대화 내용을 읽지 못했습니다.', 'code': 'UI_CHANGED'})
            return

        if path == '/chat/open-alert':
            from automation.list_actions import open_alert

            payload = open_alert(str(body.get('alertId') or '').strip())
            _json_response(self, _action_status(payload), payload)
            return

        if path == '/chat/open':
            from automation.chat_open import open_named_chat

            try:
                payload = open_named_chat(
                    chat_id=str(body.get('chatId') or '').strip() or None,
                    title=str(body.get('title') or '').strip() or None,
                    service_summary=str(body.get('serviceSummary') or '').strip() or None,
                )
                _json_response(self, 200 if payload.get('ok') else 503, payload)
            except Exception:
                logger.exception('chat open failed')
                _json_response(self, 503, {'ok': False, 'error': '채팅방을 열지 못했습니다.', 'code': 'SCREEN_READ_FAILED'})
            return

        if path == '/update':
            from desktop.bridge_control import request_update

            _json_response(self, 200, request_update())
            return

        if path == '/restart':
            from desktop.bridge_control import request_restart

            _json_response(self, 200, request_restart())
            return

        if path == '/miso/install':
            ok, detail = open_miso_install_screen()
            if ok:
                _json_response(self, 200, {'ok': True, 'message': detail})
            else:
                _json_response(self, 503, {'ok': False, 'error': detail, 'code': 'BRIDGE_NOT_READY'})
            return

        _json_response(self, 404, {'ok': False, 'error': 'not found', 'code': 'NOT_FOUND'})


def main() -> None:
    server = ThreadingHTTPServer((HOST, PORT), BridgeHandler)
    from automation.chat_watch import ensure_started, set_watch
    from automation.room_watch import ensure_started as ensure_room_started

    set_watch(enabled=True, interval_sec=20)
    ensure_started()
    ensure_room_started()
    logger.info(
        'Miso bridge v%s (API %s) listening on http://%s:%s',
        APP_VERSION,
        BRIDGE_API_VERSION,
        HOST,
        PORT,
    )

    def _handle_stop(*_args: Any) -> None:
        raise SystemExit(0)

    signal.signal(signal.SIGTERM, _handle_stop)
    if hasattr(signal, 'SIGINT'):
        signal.signal(signal.SIGINT, _handle_stop)
    if hasattr(signal, 'SIGBREAK'):
        signal.signal(signal.SIGBREAK, _handle_stop)

    try:
        server.serve_forever()
    except (KeyboardInterrupt, SystemExit):
        pass
    finally:
        server.server_close()


if __name__ == '__main__':
    main()
