"""숨고 브릿지(tools/soomgo-bridge/automation)의 화면 스크립트를 확장용 JS 로 옮긴다.

브릿지가 셀레니움 execute_script 로 돌리던 문자열을 그대로 함수로 감싼다
(arguments·return 이 함수 안에서 똑같이 동작). 브릿지 쪽 화면 읽기를 고치면 이걸 다시 돌린다.
    python3 tools/soomgo-extension/scripts/gen_scripts.py
"""
from __future__ import annotations

import json
import pathlib
import sys
import types

ROOT = pathlib.Path(__file__).resolve().parents[2]
BRIDGE = ROOT / 'soomgo-bridge'
OUT = ROOT / 'soomgo-extension' / 'extension' / 'soomgo-scripts.gen.js'


def _stub(name: str, **attrs):
    mod = types.ModuleType(name)
    for k, v in attrs.items():
        setattr(mod, k, v)
    sys.modules[name] = mod
    return mod


class _Any:
    def __getattr__(self, _):
        return _Any()

    def __call__(self, *a, **k):
        return _Any()


for name in [
    'selenium', 'selenium.webdriver', 'selenium.webdriver.common', 'selenium.webdriver.common.by',
    'selenium.webdriver.common.keys', 'selenium.webdriver.common.action_chains',
    'selenium.webdriver.support', 'selenium.webdriver.support.ui',
    'selenium.webdriver.support.expected_conditions', 'selenium.common',
    'selenium.common.exceptions', 'selenium.webdriver.remote', 'selenium.webdriver.remote.webdriver',
    'selenium.webdriver.chrome', 'selenium.webdriver.chrome.options', 'selenium.webdriver.chrome.service',
]:
    _stub(name)
sys.modules['selenium.webdriver.common.by'].By = _Any()
sys.modules['selenium.webdriver.common.keys'].Keys = _Any()
sys.modules['selenium.webdriver.common.action_chains'].ActionChains = _Any
sys.modules['selenium.webdriver.support.ui'].WebDriverWait = _Any
sys.modules['selenium.webdriver.support'].expected_conditions = _Any()
sys.modules['selenium.webdriver.remote.webdriver'].WebDriver = _Any
for exc in ['StaleElementReferenceException', 'TimeoutException', 'WebDriverException',
            'NoSuchElementException', 'ElementClickInterceptedException', 'JavascriptException',
            'InvalidSessionIdException', 'NoSuchWindowException', 'SessionNotCreatedException']:
    setattr(sys.modules['selenium.common.exceptions'], exc, type(exc, (Exception,), {}))
sys.modules['selenium.webdriver'].Chrome = _Any
sys.modules['selenium.webdriver'].ChromeOptions = _Any
sys.modules['selenium.webdriver.chrome.options'].Options = _Any
sys.modules['selenium.webdriver.chrome.service'].Service = _Any

sys.path.insert(0, str(BRIDGE))

from automation import customer_request, call_modal, chat_list_search, overlay_modals, chat_room, chat_list_watcher  # noqa: E402
from automation import selectors as sel  # noqa: E402

PICK = {
    # 고객 요청(요청 상세) 창
    'getHeaderName': customer_request._GET_HEADER_NAME_JS,
    'openProfileRequest': customer_request._OPEN_PROFILE_REQUEST_MODAL_JS,
    'openCustomerRequestView': customer_request._OPEN_CUSTOMER_REQUEST_VIEW_JS,
    'openInlineRequestView': customer_request._OPEN_INLINE_REQUEST_VIEW_JS,
    'clickRequestDetailTab': customer_request._CLICK_REQUEST_DETAIL_TAB_JS,
    'openRequestByHeader': customer_request._OPEN_REQUEST_MODAL_JS,
    'extractBvRequest': customer_request._EXTRACT_BV_REQUEST_MODAL_JS,
    'extractRequest': customer_request._EXTRACT_REQUEST_MODAL_JS,
    'isRequestOpen': customer_request._IS_REQUEST_MODAL_OPEN_JS,
    'closeRequest': customer_request._CLOSE_REQUEST_MODAL_JS,
    'requestReadyLight': customer_request._MODAL_READY_LIGHT_JS,
    # 전화(안심번호) 창
    'openCallModal': call_modal._OPEN_MODAL_JS,
    'callModalText': call_modal._EXTRACT_MODAL_PHONE_JS,
    'closeCallModal': call_modal._CLOSE_CALL_MODAL_JS,
    'isPhoneConsultOpen': call_modal._IS_PHONE_CONSULT_MODAL_JS,
    'clickPhoneConsult': call_modal._CLICK_PHONE_CONSULT_REQUEST_JS,
    'closePhoneConsult': call_modal._CLOSE_PHONE_CONSULT_MODAL_JS,
    # 채팅 목록 검색
    'fillSearch': chat_list_search._FILL_SEARCH_JS,
    'findInRows': chat_list_search._FIND_IN_ROWS_JS,
    'findAllInRows': chat_list_search._FIND_ALL_IN_ROWS_JS,
    'scrollList': chat_list_search._SCROLL_LIST_JS,
    # 가리는 창 닫기
    'isBlockingOverlay': overlay_modals._IS_BLOCKING_OVERLAY_JS,
    'dismissBlocking': overlay_modals._DISMISS_BLOCKING_JS,
    'dismissMaintenance': overlay_modals._DISMISS_MAINTENANCE_FALLBACK_JS,
    # 채팅방 보내기
    'sendMessage': chat_room._SEND_MESSAGE_JS,
    'ensureComposer': chat_room._ENSURE_COMPOSER_VISIBLE_JS,
    # 새 채팅 알림 (채팅 목록 감시 — 읽기만)
    'installChatWatcher': chat_list_watcher._INSTALL_WATCHER_JS,
    'setWatchChatIds': chat_list_watcher._SET_WATCH_JS,
    'drainChatEvents': chat_list_watcher._DRAIN_JS,
    'chatListSnapshot': chat_list_watcher._SNAPSHOT_JS,
    # 안심번호로 통화하기 감지
    'installCallWatcher': call_modal._INSTALL_WATCHER_JS,
    'displayNameHelpers': sel.SOOMGO_DISPLAY_NAME_JS + '\nreturn { trustSoomgoNameSlot: trustSoomgoNameSlot, isSoomgoDisplayName: isSoomgoDisplayName };',
}

lines = [
    '/* 자동 생성 — 손으로 고치지 말 것. tools/soomgo-extension/scripts/gen_scripts.py 를 다시 돌린다. */',
    '/* 원본: tools/soomgo-bridge/automation (숨고 연동 프로그램과 같은 화면 읽기) */',
    'var SG = (typeof SG !== "undefined" && SG) || {};',
]
for key, src in PICK.items():
    body = src if isinstance(src, str) else str(src)
    lines.append(f'SG[{json.dumps(key)}] = function () {{\n{body}\n}};')
OUT.write_text('\n'.join(lines) + '\n', encoding='utf-8')
print('wrote', OUT, len(PICK), 'scripts')
