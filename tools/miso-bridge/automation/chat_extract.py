"""Scrape current chat detail via header box -> request info screen."""
from __future__ import annotations

import re
import time
from datetime import datetime, timezone, timedelta
from typing import Any

from automation.adb_client import (
    first_online_emulator,
    get_foreground_package,
    is_miso_package,
    shell,
    tap,
)
from automation.anr_guard import dismiss_blocking_dialogs, ensure_emulator_responsive
from automation.chat_list import (
    CHAT_NOT_FOUND_MESSAGE,
    MisoChatError,
    _adb_lock,
    _now_iso,
    canonical_service_summary,
    normalize_customer_name,
    open_chat_by_id,
    parse_list_rows,
    stable_chat_id,
)
from automation.uiautomator import (
    ScreenReadError,
    collect_nodes,
    dump_ui,
    parse_bounds,
    press_back,
    tap_node,
)

KST = timezone(timedelta(hours=9))

DATE_IN_DESC_RE = re.compile(r'\d+월\s*\d+일')
MASKED_NAME_RE = re.compile(r'^[^\s]{1,6}\*[^\s]{0,6}$')

DETAIL_BACK_BOUNDS = (42, 189, 105, 252)
HEADER_BOX_FALLBACK_CENTER = (540, 431)
PHONE_ICON_FALLBACK_CENTER = (985, 220)
PHONE_MODAL_MARKERS = ('전화번호', '연락처', '통화하기', '전화하기', '휴대폰 번호', '고객 연락처')

LABEL_FIELDS: dict[str, str] = {
    '견적 금액': 'quoteAmount',
    '견적 제출 일시': 'quoteSubmittedAt',
    '평 수': 'areaPyung',
    '서비스 타입': 'serviceTypeDetail',
    '방 개수': 'roomLayout',
    '욕실': 'bathroomCount',
    '욕실 개수': 'bathroomCount',
    '화장실': 'bathroomCount',
    '거주지 종류': 'residenceType',
    '거주지 종...': 'residenceType',
    '서비스 주소': 'serviceAddress',
    '복층 여부': 'duplexFlag',
}

_SECTION_LABELS = frozenset({'견적 정보', '주문 정보'})
_ACTION_EXACT = frozenset({
    '전화하기',
    '채팅하기',
    '견적서 보기',
    '견적 보내기',
    '견적서보기',
    '견적 보기',
    '통화하기',
    '전화',
    '채팅',
    '복사',
    '공유하기',
    '공유',
    '닫기',
    '확인',
    '취소',
    '뒤로',
    '뒤로가기',
})
_AREA_VALUE_RE = re.compile(
    r'^\d+(?:[.,]\d+)?(?:\s*(?:평|㎡|m²|m2))?(?:\s*\([^)]{1,20}\))?$'
)
_COUNT_VALUE_RE = re.compile(r'^\d+(?:[.,]\d+)?(?:\s*개)?$')
_DATE_VALUE_RE = re.compile(r'\d+\s*월\s*\d+\s*일|\d{4}[-./]\d{1,2}[-./]\d{1,2}')
_PRICE_ONLY_RE = re.compile(r'^(?:[₩￦]\s*)?\d[\d,]*(?:\s*원)?$|^\d[\d,]*\s*원$')
_PLACE_RE = re.compile(r'[시군구도로길동읍면리]')

STATUS_TO_CODE: dict[str, str] = {
    '기한 만료': 'EXPIRED',
    '견적 대기': 'QUOTE_PENDING',
    '고용 완료': 'HIRED',
    '고용': 'HIRED',
}


def collect_texts(root) -> list[str]:
    out: list[str] = []
    for n in collect_nodes(root):
        t = n.text
        if t and len(t) < 500:
            out.append(t)
    return out


def find_date_summary_box(root) -> tuple[tuple[int, int, int, int] | None, str]:
    """채팅 상세 — 이름 아래 **날짜가 있는 요약 박스** (탭 → 요청 정보 화면)."""
    best: tuple[int, tuple[tuple[int, int, int, int], str]] | None = None
    for n in collect_nodes(root):
        d = n.content_desc
        if not d or ',' not in d:
            continue
        if not DATE_IN_DESC_RE.search(d):
            continue
        bounds = parse_bounds(n.bounds)
        if not bounds:
            continue
        _x1, y1, _x2, y2 = bounds
        if y1 > 700 or y2 < 250:
            continue
        score = 100
        if n.clickable:
            score += 10
        if any(k in d for k in ('기한', '견적', '청소', '이사', '상담', '￦', '₩', '원')):
            score += 5
        if best is None or score > best[0] or (score == best[0] and y1 < best[1][0][1]):
            best = (score, (bounds, d))
    if best:
        return best[1]
    return None, ''


def find_header_box(root) -> tuple[tuple[int, int, int, int] | None, str]:
    """Backward-compatible alias — prefer date summary box."""
    box, desc = find_date_summary_box(root)
    if box:
        return box, desc
    best: tuple[tuple[int, int, int, int], str] | None = None
    for n in collect_nodes(root):
        d = n.content_desc
        if not d or ',' not in d:
            continue
        if not any(k in d for k in ('이사', '청소', '상담', '￦', '₩', '기한', '견적', '원')):
            continue
        bounds = parse_bounds(n.bounds)
        if not bounds:
            continue
        _x1, y1, _x2, y2 = bounds
        if y1 > 700:
            continue
        if best is None or y1 < best[0][1]:
            best = (bounds, d)
    if best:
        return best
    return None, ''


def parse_header_summary(desc: str) -> dict[str, Any]:
    """날짜·상태·서비스·금액을 자리 순서가 아니라 내용으로 가른다."""
    parts = [p.strip() for p in (desc or '').split(',') if p.strip()]
    service_date = next((p for p in parts if DATE_IN_DESC_RE.search(p)), '')
    price = next((p for p in parts if re.search(r'[￦₩원]', p)), '')
    service = next((p for p in parts if any(k in p for k in ('청소', '이사', '상담'))), '')
    status = next((p for p in parts if p not in (service_date, price, service)), '')
    code = STATUS_TO_CODE.get(status, 'UNKNOWN')
    return {
        'serviceDate': service_date,
        'rawStatusText': status,
        'statusLabel': status,
        'statusCode': code,
        'serviceType': service,
        'priceHint': price,
    }


def scroll_order_detail(serial: str | None) -> None:
    """요청 정보 화면을 올린다. 900×1600 에서도 화면 안에서만 움직인다."""
    width, height = 1080, 2400
    try:
        raw = shell(serial, 'wm size', timeout=3)
        match = re.search(r'(\d+)x(\d+)', raw or '')
        if match:
            width, height = int(match.group(1)), int(match.group(2))
    except (RuntimeError, OSError):
        pass
    x = max(1, width // 2)
    start_y = max(1, int(height * 0.72))
    end_y = max(1, int(height * 0.32))
    shell(serial, f'input swipe {x} {start_y} {x} {end_y} 280', timeout=4)
    time.sleep(0.3)


def merge_detail_texts(primary: list[str], secondary: list[str]) -> list[str]:
    seen: set[str] = set()
    out: list[str] = []
    for t in primary + secondary:
        if t in seen:
            continue
        seen.add(t)
        out.append(t)
    return out


def is_action_label(text: str) -> bool:
    """버튼·안내 글자. 평수·주소 값으로 넣지 않는다."""
    raw = (text or '').strip()
    if raw in _ACTION_EXACT:
        return True
    if not raw or re.search(r'\d', raw) or len(raw) > 12:
        return False
    return raw.endswith('하기') or raw.endswith('보기')


def is_area_value(text: str) -> bool:
    """숫자, 숫자+단위(33평·84㎡), 숫자+괄호(24 (전용))."""
    return bool(_AREA_VALUE_RE.match((text or '').strip()))


def is_room_value(text: str) -> bool:
    raw = (text or '').strip()
    if is_action_label(raw) or not re.search(r'\d', raw):
        return False
    if _COUNT_VALUE_RE.match(raw):
        return True
    return bool(re.search(r'방|거실', raw))


def is_bath_value(text: str) -> bool:
    raw = (text or '').strip()
    if is_action_label(raw) or not re.search(r'\d', raw):
        return False
    if _COUNT_VALUE_RE.match(raw):
        return True
    return '욕실' in raw or '화장실' in raw


def is_quote_value(text: str) -> bool:
    raw = (text or '').strip()
    if not raw or is_action_label(raw):
        return False
    if any(token in raw for token in ('상담', '결정', '협의')):
        return True
    return bool(re.search(r'\d', raw) and re.search(r'[₩￦원]', raw))


def is_schedule_value(text: str) -> bool:
    raw = (text or '').strip()
    return bool(raw) and not is_action_label(raw) and bool(_DATE_VALUE_RE.search(raw))


def is_plain_detail_value(text: str) -> bool:
    """주소·서비스·거주지. 버튼·금액만·날짜만은 버린다."""
    raw = (text or '').strip()
    if not raw or is_action_label(raw) or raw in LABEL_FIELDS or raw in _SECTION_LABELS:
        return False
    if raw.startswith('메모') or _PRICE_ONLY_RE.match(raw):
        return False
    if _DATE_VALUE_RE.search(raw) and not _PLACE_RE.search(raw):
        return False
    return True


def accept_field_value(key: str, text: str) -> bool:
    raw = (text or '').strip()
    if not raw or is_action_label(raw):
        return False
    if key == 'areaPyung':
        return is_area_value(raw)
    if key == 'roomLayout':
        return is_room_value(raw)
    if key == 'bathroomCount':
        return is_bath_value(raw)
    if key == 'quoteAmount':
        return is_quote_value(raw)
    if key in ('quoteSubmittedAt', 'serviceDate'):
        return is_schedule_value(raw)
    if key in ('serviceAddress', 'serviceTypeDetail', 'residenceType', 'duplexFlag'):
        return is_plain_detail_value(raw)
    return is_plain_detail_value(raw)


def _is_skippable_detail_text(text: str) -> bool:
    raw = (text or '').strip()
    return raw == '자동' or is_action_label(raw)


def _is_detail_stop(text: str) -> bool:
    raw = (text or '').strip()
    return raw in LABEL_FIELDS or raw in _SECTION_LABELS or raw.startswith('메모')


def _value_after_texts(texts: list[str], index: int, key: str) -> str:
    for nxt in texts[index + 1 :]:
        if _is_skippable_detail_text(nxt):
            continue
        if _is_detail_stop(nxt):
            return ''
        return nxt if accept_field_value(key, nxt) else ''
    return ''


def _value_below_label(
    rows: list[tuple[str, tuple[int, int, int, int] | None]],
    index: int,
    key: str,
    bounds: tuple[int, int, int, int],
) -> str:
    """라벨 바로 아래 글자만 본다. 위쪽 버튼(전화하기)은 건너뛴다."""
    label_top = min(bounds[1], bounds[3])
    label_bottom = max(bounds[1], bounds[3])
    for text, row_bounds in rows[index + 1 :]:
        if row_bounds:
            top = min(row_bounds[1], row_bounds[3])
            if top + 8 < label_top:
                continue
            if top - label_bottom > 180:
                return ''
        if _is_skippable_detail_text(text):
            continue
        if _is_detail_stop(text):
            return ''
        return text if accept_field_value(key, text) else ''
    return ''


def parse_order_detail(texts: list[str]) -> dict[str, Any]:
    detail: dict[str, Any] = {'quoteSubmittedAuto': '자동' in texts}
    if texts and '청소' in texts[0] and not is_action_label(texts[0]):
        detail['screenTitle'] = texts[0]
    filled: set[str] = set()
    for i, t in enumerate(texts):
        key = LABEL_FIELDS.get(t)
        if not key or key in filled:
            continue
        filled.add(key)
        value = _value_after_texts(texts, i, key)
        if value:
            detail[key] = value
    for t in texts:
        if is_schedule_value(t):
            detail.setdefault('serviceDate', t)
            break
    for t in texts:
        if t in STATUS_TO_CODE:
            detail.setdefault('statusLabel', t)
            detail.setdefault('statusCode', STATUS_TO_CODE[t])
            break
    return detail


def parse_order_nodes(root) -> dict[str, Any]:
    """요청 정보 화면에서 라벨 바로 아래 값만 읽는다."""
    rows: list[tuple[str, tuple[int, int, int, int] | None]] = []
    for node in collect_nodes(root):
        text = (node.text or '').strip()
        if not text or len(text) >= 500:
            continue
        rows.append((text, parse_bounds(node.bounds)))
    texts = [text for text, _bounds in rows]
    detail: dict[str, Any] = {'quoteSubmittedAuto': '자동' in texts}
    if texts and '청소' in texts[0] and not is_action_label(texts[0]):
        detail['screenTitle'] = texts[0]
    filled: set[str] = set()
    for index, (text, bounds) in enumerate(rows):
        key = LABEL_FIELDS.get(text)
        if not key or key in filled:
            continue
        filled.add(key)
        if bounds:
            value = _value_below_label(rows, index, key, bounds)
        else:
            value = _value_after_texts(texts, index, key)
        if value:
            detail[key] = value
    for text in texts:
        if is_schedule_value(text):
            detail.setdefault('serviceDate', text)
            break
    for text in texts:
        if text in STATUS_TO_CODE:
            detail.setdefault('statusLabel', text)
            detail.setdefault('statusCode', STATUS_TO_CODE[text])
            break
    return detail


def merge_order_detail(base: dict[str, Any], extra: dict[str, Any]) -> dict[str, Any]:
    """스크롤 전 화면의 값을 유지하고, 비어 있는 칸만 스크롤 후 값으로 채운다."""
    merged = dict(base)
    for key, value in extra.items():
        if key == 'quoteSubmittedAuto':
            merged[key] = bool(merged.get(key) or value)
            continue
        if value and not merged.get(key):
            merged[key] = value
    return merged


def parse_customer_name(root) -> str:
    """채팅 상세 상단 GNB — `이*화` 마스킹 이름 그대로."""
    masked: list[tuple[int, str]] = []
    for n in collect_nodes(root):
        t = n.text.strip()
        if not t or '메시지' in t:
            continue
        bounds = parse_bounds(n.bounds)
        y1 = bounds[1] if bounds else 9999
        if y1 > 320:
            continue
        if MASKED_NAME_RE.match(t):
            masked.append((y1, t))
    if masked:
        masked.sort(key=lambda x: x[0])
        return masked[0][1]
    for n in collect_nodes(root):
        t = n.text.strip()
        if t.endswith(' 고객') and len(t) < 20:
            return t.replace(' 고객', '').strip()
    return ''


def normalize_phone(raw: str) -> str:
    digits = re.sub(r'\D', '', raw)
    if len(digits) == 11 and digits.startswith('010'):
        return f'{digits[:3]}-{digits[3:7]}-{digits[7:]}'
    if len(digits) == 10 and digits.startswith('01'):
        return f'{digits[:3]}-{digits[3:6]}-{digits[6:]}'
    return raw.strip()


def parse_phones(root) -> list[str]:
    blob = '\n'.join(f'{n.text}\n{n.content_desc}' for n in collect_nodes(root))
    seen: set[str] = set()
    out: list[str] = []
    for m in re.finditer(r'0\d{1,2}[- ]?\d{3,4}[- ]?\d{4}', blob):
        formatted = normalize_phone(m.group(0))
        if formatted not in seen:
            seen.add(formatted)
            out.append(formatted)
    return out


def find_phone_icon_bounds(root) -> tuple[int, int, int, int] | None:
    """채팅 상세 우측 상단 전화 아이콘."""
    icon_candidates: list[tuple[int, tuple[int, int, int, int]]] = []
    for n in collect_nodes(root):
        if not n.clickable:
            continue
        bounds = parse_bounds(n.bounds)
        if not bounds:
            continue
        x1, y1, x2, y2 = bounds
        if y1 < 40 or y2 > 280 or x1 < 700:
            continue
        if (x2 - x1) > 180 or (y2 - y1) > 180:
            continue
        blob = f'{n.text} {n.content_desc}'.lower()
        score = x1
        if any(k in blob for k in ('전화', 'phone', 'call', '통화')):
            score += 500
        if x1 >= 900 and (x2 - x1) <= 140 and (y2 - y1) <= 140:
            score += 100
        if score >= 100:
            icon_candidates.append((score, bounds))
    if icon_candidates:
        icon_candidates.sort(key=lambda x: -x[0])
        return icon_candidates[0][1]
    return None


_LIVE_CALL_MARKERS = ('통화 종료', '전화 끊기', '거는 중', '전화 거는 중', 'End call')


def looks_like_live_call(root) -> bool:
    blob = '\n'.join(collect_texts(root))
    return any(marker in blob for marker in _LIVE_CALL_MARKERS)


def is_phone_modal_open(root) -> bool:
    texts = collect_texts(root)
    blob = '\n'.join(texts)
    return any(marker in blob for marker in PHONE_MODAL_MARKERS)


def dismiss_phone_modal(serial: str | None) -> None:
    press_back(serial, 1)
    time.sleep(0.6)


def extract_phone_via_call_icon(serial: str | None, chat_root) -> tuple[str | None, bool, str | None]:
    """
    채팅 상세 우측 전화 아이콘 → 모달에서만 번호 추출 (채팅 버블 번호는 무시).
    """
    icon = find_phone_icon_bounds(chat_root)
    if not icon:
        return None, False, None

    tap_bounds(serial, icon)
    time.sleep(1.6)

    modal_root = dump_ui(serial, 'miso-phone-modal')
    if looks_like_live_call(modal_root):
        press_back(serial, 2)
        return None, False, '통화 화면이 떠서 닫았습니다.'
    if not is_phone_modal_open(modal_root):
        return None, False, None

    blob = '\n'.join(collect_texts(modal_root))
    phones = parse_phones(modal_root)
    dismiss_phone_modal(serial)

    if phones:
        return phones[0], True, None

    note = None
    if any(k in blob for k in ('고용', '표시되지', '없습니다', '상담', '채팅')):
        note = '고용·상담 상태에 따라 연락처가 표시되지 않습니다.'
    return None, False, note


def parse_messages_preview(root) -> str | None:
    """가장 최근 고객 채팅 버블 1건 (상담사·시스템 메시지 제외)."""
    candidates: list[tuple[int, str]] = []
    for n in collect_nodes(root):
        d = n.content_desc
        if not d or len(d) < 8:
            continue
        if any(x in d for x in ('고객,', '기한', 'send', '더보기', '마감')):
            continue
        if '메시지' in d or '상담사:' in d or '청소업체 선정' in d:
            continue
        bounds = parse_bounds(n.bounds)
        if not bounds:
            continue
        x1, y1, _x2, _y2 = bounds
        if x1 > 850:
            continue
        candidates.append((y1, d[:500]))
    if candidates:
        candidates.sort(key=lambda x: x[0], reverse=True)
        return candidates[0][1]
    texts = [t for t in collect_texts(root) if len(t) > 10 and '메시지' not in t and '상담사:' not in t]
    return texts[-1][:200] if texts else None


def is_chat_detail(root) -> bool:
    if find_header_box(root)[0]:
        return True
    list_rows = parse_list_rows(root)
    if len(list_rows) >= 2:
        return False
    for n in collect_nodes(root):
        blob = f'{n.text} {n.content_desc}'.strip()
        if '메시지' in blob and ('입력' in blob or '입력해' in blob):
            return True
        if n.content_desc == 'send':
            return True
        if n.text == '메시지를 입력해주세요':
            return True
    return False


def is_on_miso_chat_screen(root) -> bool:
    """채팅방이 이미 열린 상태 — 목록으로 나가지 않도록 넓게 판별."""
    if is_chat_detail(root):
        return True
    name = parse_customer_name(root)
    box, _desc = find_date_summary_box(root)
    if name and box:
        return True
    if name and any(n.content_desc == 'send' or n.text == '메시지를 입력해주세요' for n in collect_nodes(root)):
        return True
    return False


_SERVICE_KINDS = ('이사청소/입주청소', '입주청소', '이사청소', '거주청소')


def _service_kind(text: str) -> str:
    blob = text or ''
    for phrase in _SERVICE_KINDS:
        if phrase in blob:
            return phrase
    return ''


def _kind_near_header(root) -> str:
    for node in collect_nodes(root):
        bounds = parse_bounds(node.bounds)
        if not bounds or bounds[1] > 520:
            continue
        kind = _service_kind(f'{node.text} {node.content_desc}')
        if kind:
            return kind
    return ''


def room_service_summary(root) -> str:
    """목록과 같이 서비스 종류와 날짜를 붙인다. 날짜만 있으면 목록에서 본 문구를 쓴다."""
    _box, desc = find_date_summary_box(root)
    if not desc:
        _box, desc = find_header_box(root)
    header = parse_header_summary(desc) if desc else {}
    date = str(header.get('serviceDate') or '')
    kind = _service_kind(str(header.get('serviceType') or '')) or _service_kind(desc or '')
    if not kind:
        kind = _kind_near_header(root)
    summary = canonical_service_summary(f'{kind} {date}'.strip())
    if kind:
        return summary
    from automation.chat_list import summary_matching_room

    remembered = summary_matching_room(parse_customer_name(root), date)
    return remembered or summary


def open_room_chat_id(root) -> str:
    """열린 방의 고객명·서비스 요약으로 목록과 같은 구분값을 만든다."""
    name = normalize_customer_name(parse_customer_name(root))
    if not name:
        return ''
    return stable_chat_id(name, room_service_summary(root))


def _top_header_box(root) -> tuple[tuple[int, int, int, int] | None, str]:
    """머리글에서 가장 위에 있는 날짜 상자. 아래 새 메시지는 고르지 않는다."""
    best: tuple[int, tuple[int, int, int, int], str] | None = None
    for node in collect_nodes(root):
        desc = node.content_desc
        if not desc or not DATE_IN_DESC_RE.search(desc):
            continue
        bounds = parse_bounds(node.bounds)
        if not bounds or bounds[1] > 520:
            continue
        if best is None or bounds[1] < best[0]:
            best = (bounds[1], bounds, desc)
    if best:
        return best[1], best[2]
    return None, ''


def send_room_mark(root) -> tuple[str, str, str] | None:
    """보내기 동안의 방. 이름, 서비스, 날짜. 새 메시지 문구는 넣지 않는다."""
    if not is_chat_detail(root):
        return None
    name = normalize_customer_name(parse_customer_name(root))
    if not name:
        return None
    box, desc = _top_header_box(root)
    header = parse_header_summary(desc) if desc else {}
    date = re.sub(r'\s+', '', str(header.get('serviceDate') or ''))
    service = _service_kind(str(header.get('serviceType') or '')) or _service_kind(desc or '')
    if not service and box:
        limit = box[3] + 8
        for node in collect_nodes(root):
            bounds = parse_bounds(node.bounds)
            if not bounds or bounds[1] > limit:
                continue
            service = _service_kind(f'{node.text} {node.content_desc}')
            if service:
                break
    return (name, service, date)


def _month_day(text: str) -> str:
    found = DATE_IN_DESC_RE.search(text or '')
    if not found:
        return ''
    return re.sub(r'\s+', '', found.group(0))


def _same_service(left: str, right: str) -> bool:
    if left == right:
        return True
    return bool(left and right and (left in right or right in left))


def room_mark_difference(mark: tuple[str, str, str] | None, root) -> str | None:
    """같으면 None. 다르면 name, service, date, not-room 중 하나."""
    if not mark or not is_chat_detail(root):
        return 'not-room'
    now = send_room_mark(root)
    if now is None:
        return 'not-room'
    if now[0] != mark[0]:
        return 'name'
    if mark[1] and now[1] and not _same_service(mark[1], now[1]):
        return 'service'
    if mark[2] and now[2] and _month_day(mark[2]) != _month_day(now[2]):
        return 'date'
    return None


def same_send_room(mark: tuple[str, str, str] | None, root) -> bool:
    """같은 보내기 안에서는 이름·서비스·날짜가 같으면 같은 방이다."""
    return room_mark_difference(mark, root) is None


def other_screen_than(expected_name: str, *, page_mode: str, current_name: str, on_detail: bool) -> bool:
    """목록이나 다른 방이면 읽기를 멈춘다. 요청 정보 화면은 같은 읽기로 본다."""
    if page_mode == 'chat_list':
        return True
    if page_mode == 'chat_room':
        expected = normalize_customer_name(expected_name)
        current = normalize_customer_name(current_name)
        return bool(current) and current != expected
    if on_detail:
        return False
    return True


def _leave_open_chat(serial: str | None) -> None:
    press_back(serial, 1)
    time.sleep(0.8)
    root = dump_ui(serial, 'miso-leave-chat')
    if is_on_miso_chat_screen(root):
        press_back(serial, 1)
        time.sleep(0.8)


def _tap_detail_back(serial: str | None, root) -> None:
    """요청 정보 화면의 뒤로만 누른다. 전화하기·채팅하기는 누르지 않는다."""
    for n in collect_nodes(root):
        rid = (n.resource_id or '').rsplit('/', 1)[-1]
        label = f'{n.text} {n.content_desc}'
        if '전화' in label or '채팅하기' in label:
            continue
        if rid == 'back-button' or n.content_desc in ('뒤로', '뒤로가기'):
            center = n.center
            if center:
                tap(serial, *center)
                return
    tap_bounds(serial, DETAIL_BACK_BOUNDS)


def tap_bounds(serial: str | None, bounds: tuple[int, int, int, int]) -> None:
    x1, y1, x2, y2 = bounds
    tap(serial, (x1 + x2) // 2, (y1 + y2) // 2)


def room_matches_requested_chat(root, target: str, row: dict[str, Any] | None = None) -> bool:
    """목록에서 연 방이면, 헤더 문구가 목록과 달라도 고객 이름이 같으면 그 방으로 본다."""
    if not target or not is_on_miso_chat_screen(root):
        return False
    if open_room_chat_id(root) == target:
        return True
    row_name = normalize_customer_name(str((row or {}).get('title') or ''))
    room_name = normalize_customer_name(parse_customer_name(root))
    return bool(row_name and room_name and row_name == room_name)


def _chat_list_visible(root) -> bool:
    try:
        return bool(parse_list_rows(root))
    except MisoChatError:
        return True


def _ensure_chat_detail(
    serial: str | None,
    chat_id: str | None,
    *,
    allow_current: bool = False,
) -> tuple[str, Any | None]:
    """대상 방만 연다. 목록 첫 행으로 대체하지 않는다."""
    dismiss_blocking_dialogs(serial)
    target = (chat_id or '').strip()
    from automation.chat_list_scroll import list_recently_at_top, screen_index_for

    if target and list_recently_at_top() and screen_index_for(target) is not None:
        try:
            row = open_chat_by_id(serial, target, trust_top=True)
        except MisoChatError:
            raise
        except RuntimeError as exc:
            raise MisoChatError(CHAT_NOT_FOUND_MESSAGE, 'CHAT_NOT_FOUND') from exc
        root = dump_ui(serial, 'miso-extract-chat')
        if not room_matches_requested_chat(root, target, row):
            raise MisoChatError(CHAT_NOT_FOUND_MESSAGE, 'CHAT_NOT_FOUND')
        return target, root

    root = dump_ui(serial, 'miso-extract-check')
    on_list = _chat_list_visible(root)
    if not is_on_miso_chat_screen(root) and not on_list and is_miso_package(get_foreground_package(serial)):
        root = dump_ui(serial, 'miso-extract-check-2')
        on_list = _chat_list_visible(root)

    if is_on_miso_chat_screen(root):
        current_id = open_room_chat_id(root)
        if not target:
            if allow_current and current_id:
                return current_id, root
            return '', None
        if current_id == target:
            return target, root
        _leave_open_chat(serial)
        on_list = False

    if not target:
        return '', None

    try:
        row = open_chat_by_id(serial, target, known_root=root if on_list else None)
    except MisoChatError:
        raise
    except RuntimeError as exc:
        raise MisoChatError(CHAT_NOT_FOUND_MESSAGE, 'CHAT_NOT_FOUND') from exc

    root = dump_ui(serial, 'miso-extract-chat')
    if not room_matches_requested_chat(root, target, row):
        raise MisoChatError(CHAT_NOT_FOUND_MESSAGE, 'CHAT_NOT_FOUND')
    return target, root


_DETAIL_VALUE_KEYS = (
    'areaPyung',
    'roomLayout',
    'bathroomCount',
    'quoteAmount',
    'quoteSubmittedAt',
    'serviceDate',
    'serviceAddress',
    'serviceTypeDetail',
    'residenceType',
    'duplexFlag',
)


def _sanitize_order_detail(order_detail: dict[str, Any]) -> dict[str, Any]:
    cleaned = dict(order_detail)
    for key in _DETAIL_VALUE_KEYS:
        value = cleaned.get(key)
        if isinstance(value, str) and value and not accept_field_value(key, value):
            cleaned.pop(key, None)
    return cleaned


def _summary_part(key: str, value: object) -> str:
    text = str(value or '').strip()
    if not text or is_action_label(text) or not accept_field_value(key, text):
        return ''
    return text


def _clean_quote(detail_quote: object, header_quote: object) -> str | None:
    for candidate in (detail_quote, header_quote):
        text = str(candidate or '').strip()
        if is_quote_value(text):
            return text
    return None


def build_extract_payload(
    *,
    chat_id: str,
    customer_name: str,
    header: dict[str, Any],
    order_detail: dict[str, Any],
    phone: str | None,
    phone_available: bool,
    phone_note: str | None,
    messages_preview: str | None,
) -> dict[str, Any]:
    order_detail = _sanitize_order_detail(order_detail)
    summary_parts = [
        _summary_part('serviceTypeDetail', order_detail.get('serviceTypeDetail')),
        _summary_part('areaPyung', order_detail.get('areaPyung')),
        _summary_part('roomLayout', order_detail.get('roomLayout')),
    ]
    summary = ' / '.join(p for p in summary_parts if p)
    status_code = header.get('statusCode') or order_detail.get('statusCode') or 'UNKNOWN'
    address = order_detail.get('serviceAddress') or ''
    if not is_plain_detail_value(str(address)):
        address = ''
    quote = _clean_quote(order_detail.get('quoteAmount'), header.get('priceHint'))
    scheduled = order_detail.get('serviceDate') or header.get('serviceDate') or ''
    if scheduled and not is_schedule_value(str(scheduled)):
        scheduled = header.get('serviceDate') if is_schedule_value(str(header.get('serviceDate') or '')) else ''
    payload: dict[str, Any] = {
        'ok': True,
        'source': 'miso',
        'extractedAt': _now_iso(),
        'chatId': chat_id or None,
        'customerName': customer_name or None,
        'phone': phone,
        'phoneAvailable': phone_available,
        'requestSummary': summary or header.get('serviceType') or '',
        'serviceAddress': address or None,
        'address': address or None,
        'statusLabel': header.get('statusLabel') or order_detail.get('statusLabel'),
        'statusCode': status_code,
        'quoteAmount': quote,
        'scheduledAt': scheduled or None,
        'rawStatusText': header.get('rawStatusText') or order_detail.get('statusLabel'),
        'messagesPreview': messages_preview,
        'orderDetail': order_detail,
    }
    if phone_note:
        payload['phoneNote'] = phone_note
    return payload


_EXTRACT_BUDGET_SEC = 30.0
ROOM_MISMATCH_MESSAGE = '다른 화면이 열려 읽기를 멈췄습니다.'


def _on_order_detail(root) -> bool:
    """채팅 문구 한 줄이 아니라, 요청 정보 항목이 두 개 이상일 때만 그 화면으로 본다."""
    blob = '\n'.join(collect_texts(root))
    keys = ('서비스 주소', '평 수', '서비스 타입', '견적 금액', '방 개수')
    return sum(1 for key in keys if key in blob) >= 2


def _step(steps: list[dict[str, int | str]], name: str, started: float) -> None:
    steps.append({'name': name, 'ms': int((time.monotonic() - started) * 1000)})


def _mismatch(steps: list[dict[str, Any]]) -> dict[str, Any]:
    return {
        'ok': False,
        'error': ROOM_MISMATCH_MESSAGE,
        'code': 'ROOM_MISMATCH',
        'stepMs': steps,
    }


def _extract_open_room() -> dict[str, Any]:
    """지금 열린 방만 읽는다. 목록으로 나가지 않고, 다른 방을 열지 않는다."""
    from automation.chat_list import classify_miso_screen

    with _adb_lock:
        device = first_online_emulator()
        if not device:
            from automation.phone_source import phone_offline_message

            return {
                'ok': False,
                'error': phone_offline_message('에뮬레이터(adb)가 연결되지 않았습니다.'),
                'code': 'BRIDGE_NOT_READY',
            }
        serial = device.serial
        deadline = time.monotonic() + _EXTRACT_BUDGET_SEC
        steps: list[dict[str, Any]] = []

        def _dump(tag: str):
            remaining = deadline - time.monotonic()
            if remaining < 1.5:
                raise ScreenReadError()
            return dump_ui(serial, tag, timeout=min(5.0, remaining), attempts=1, release=False)

        try:
            started = time.monotonic()
            root = _dump('miso-extract-room')
            _step(steps, 'screen', started)
        except ScreenReadError as exc:
            return {'ok': False, 'error': str(exc), 'code': exc.code, 'stepMs': steps}
        mode = classify_miso_screen(root)
        if mode != 'chat_room' or not is_on_miso_chat_screen(root):
            return {
                'ok': False,
                'error': '미소 채팅방을 먼저 여세요.',
                'code': 'NOT_IN_ROOM',
                'stepMs': steps,
            }
        expected = normalize_customer_name(parse_customer_name(root))
        if not expected:
            return {
                'ok': False,
                'error': '미소 채팅방을 먼저 여세요.',
                'code': 'NOT_IN_ROOM',
                'stepMs': steps,
            }
        room_id = open_room_chat_id(root)
        customer = parse_customer_name(root)
        messages_preview = parse_messages_preview(root)
        _box, header_desc = find_date_summary_box(root)
        if not header_desc:
            _box, header_desc = find_header_box(root)
        header = parse_header_summary(header_desc) if header_desc else {}

        def _left(current) -> bool:
            return other_screen_than(
                expected,
                page_mode=classify_miso_screen(current),
                current_name=parse_customer_name(current),
                on_detail=_on_order_detail(current) or is_phone_modal_open(current),
            )

        order_detail: dict[str, Any] = {}
        if time.monotonic() < deadline:
            started = time.monotonic()
            if _box:
                tap_bounds(serial, _box)
            else:
                tap(serial, *HEADER_BOX_FALLBACK_CENTER)
            time.sleep(0.8)
            try:
                detail_root = _dump('miso-extract-detail')
            except ScreenReadError as exc:
                return {'ok': False, 'error': str(exc), 'code': exc.code, 'stepMs': steps}
            if _left(detail_root):
                _step(steps, 'detail', started)
                return _mismatch(steps)
            order_detail = parse_order_nodes(detail_root)
            if time.monotonic() + 6 < deadline and _on_order_detail(detail_root):
                scroll_order_detail(serial)
                try:
                    scrolled = _dump('miso-extract-detail-scroll')
                except ScreenReadError:
                    scrolled = detail_root
                order_detail = merge_order_detail(order_detail, parse_order_nodes(scrolled))
            _step(steps, 'detail', started)
            if _on_order_detail(detail_root) and time.monotonic() < deadline:
                started = time.monotonic()
                _tap_detail_back(serial, detail_root)
                time.sleep(0.5)
                try:
                    back_root = _dump('miso-extract-back')
                except ScreenReadError as exc:
                    return {'ok': False, 'error': str(exc), 'code': exc.code, 'stepMs': steps}
                _step(steps, 'back', started)
                if _left(back_root):
                    return _mismatch(steps)
                root = back_root

        phone = None
        phone_available = False
        phone_note = None
        if time.monotonic() < deadline:
            started = time.monotonic()
            try:
                phone_root = _dump('miso-phone-chat')
            except ScreenReadError:
                phone_root = root
            if _left(phone_root):
                _step(steps, 'phone', started)
                return _mismatch(steps)
            try:
                in_room = classify_miso_screen(phone_root) == 'chat_room' and not _on_order_detail(phone_root)
                icon = find_phone_icon_bounds(phone_root) if in_room else None
                if icon:
                    tap_bounds(serial, icon)
                    time.sleep(0.8)
                    modal = _dump('miso-phone-modal')
                    if _left(modal):
                        _step(steps, 'phone', started)
                        return _mismatch(steps)
                    if looks_like_live_call(modal):
                        press_back(serial, 1)
                        phone_note = '통화 화면이 떠서 닫았습니다.'
                    elif is_phone_modal_open(modal):
                        found = parse_phones(modal)
                        dismiss_phone_modal(serial)
                        if found:
                            phone, phone_available = found[0], True
                        elif any(k in '\n'.join(collect_texts(modal)) for k in ('고용', '표시되지', '없습니다')):
                            phone_note = '고용·상담 상태에 따라 연락처가 표시되지 않습니다.'
                after = _dump('miso-extract-after')
            except (ScreenReadError, RuntimeError, OSError):
                _step(steps, 'phone', started)
                return _mismatch(steps)
            _step(steps, 'phone', started)
            if _left(after):
                return _mismatch(steps)

        has_order = any(
            order_detail.get(key)
            for key in (
                'serviceTypeDetail',
                'areaPyung',
                'roomLayout',
                'quoteAmount',
                'serviceDate',
                'serviceAddress',
            )
        )
        if not customer and not header.get('serviceDate') and not has_order:
            return {
                'ok': False,
                'error': '요청 정보를 읽지 못했습니다. 날짜 요약 박스가 보이는 채팅방인지 확인해 주세요.',
                'code': 'UI_CHANGED',
                'stepMs': steps,
            }
        payload = build_extract_payload(
            chat_id=room_id,
            customer_name=customer,
            header=header,
            order_detail=order_detail,
            phone=phone,
            phone_available=phone_available,
            phone_note=phone_note,
            messages_preview=messages_preview,
        )
        payload['stepMs'] = steps
        return payload


def extract_current_chat(*, chat_id: str | None = None) -> dict[str, Any]:
    """정보 갖고오기. 방 번호가 없으면 지금 열린 방만 읽고 그 방에 둔다."""
    from automation.chat_watch import pause_watch

    pause_watch(30)
    try:
        if not (chat_id or '').strip():
            return _extract_open_room()
        return _extract_named_chat(chat_id)
    finally:
        pause_watch(10)


def _extract_named_chat(chat_id: str | None = None) -> dict[str, Any]:
    with _adb_lock:
        device = first_online_emulator()
        if not device:
            from automation.phone_source import phone_offline_message

            return {
                'ok': False,
                'error': phone_offline_message('에뮬레이터(adb)가 연결되지 않았습니다.'),
                'code': 'BRIDGE_NOT_READY',
            }

        serial = device.serial
        blocked = ensure_emulator_responsive(serial)
        if blocked:
            return {'ok': False, 'error': blocked, 'code': 'ADB_ANR'}
        try:
            resolved_id, chat_root = _ensure_chat_detail(
                serial,
                chat_id,
                allow_current=not (chat_id or '').strip(),
            )
        except MisoChatError as e:
            return {'ok': False, 'error': str(e), 'code': e.code}
        except ScreenReadError as e:
            return {'ok': False, 'error': str(e), 'code': e.code}
        except RuntimeError as e:
            return {'ok': False, 'error': str(e), 'code': 'UI_CHANGED'}
        except Exception as e:
            err_name = type(e).__name__
            if 'Timeout' in err_name:
                return {
                    'ok': False,
                    'error': (
                        '에뮬레이터가 응답하지 않습니다. 「응답 없음」 팝업이 떠 있으면 「대기」를 누르고, '
                        '미소 채팅방을 연 뒤 다시 시도해 주세요.'
                    ),
                    'code': 'ADB_TIMEOUT',
                }
            raise

        if chat_root is None:
            if (chat_id or '').strip():
                return {
                    'ok': False,
                    'error': CHAT_NOT_FOUND_MESSAGE,
                    'code': 'CHAT_NOT_FOUND',
                }
            return {
                'ok': False,
                'error': '미소 채팅방을 먼저 여세요.',
                'code': 'NOT_IN_ROOM',
                'chatId': None,
            }

        customer = parse_customer_name(chat_root)
        messages_preview = parse_messages_preview(chat_root)
        box_bounds, header_desc = find_date_summary_box(chat_root)
        if not box_bounds:
            box_bounds, header_desc = find_header_box(chat_root)
        header = parse_header_summary(header_desc) if header_desc else {}

        if box_bounds:
            tap_bounds(serial, box_bounds)
        else:
            tap(serial, *HEADER_BOX_FALLBACK_CENTER)
        time.sleep(1.2)

        detail_root = dump_ui(serial, 'miso-extract-detail')
        scroll_order_detail(serial)
        scrolled_root = dump_ui(serial, 'miso-extract-detail-scroll')
        order_detail = merge_order_detail(parse_order_nodes(detail_root), parse_order_nodes(scrolled_root))

        _tap_detail_back(serial, detail_root)
        time.sleep(0.6)

        phone_root = dump_ui(serial, 'miso-phone-chat')
        phone, phone_available, phone_note = extract_phone_via_call_icon(serial, phone_root)

        has_order = any(
            order_detail.get(k)
            for k in (
                'serviceTypeDetail',
                'areaPyung',
                'roomLayout',
                'quoteAmount',
                'serviceDate',
                'serviceAddress',
            )
        )
        if not customer and not header.get('serviceDate') and not has_order:
            return {
                'ok': False,
                'error': '요청 정보를 읽지 못했습니다. 날짜 요약 박스가 보이는 채팅방인지 확인해 주세요.',
                'code': 'UI_CHANGED',
            }

        requested = (chat_id or '').strip()
        room_id = requested or open_room_chat_id(chat_root) or resolved_id

        payload = build_extract_payload(
            chat_id=room_id or resolved_id,
            customer_name=customer,
            header=header,
            order_detail=order_detail,
            phone=phone,
            phone_available=phone_available,
            phone_note=phone_note,
            messages_preview=messages_preview,
        )

        after = dump_ui(serial, 'miso-extract-after')
        if not is_on_miso_chat_screen(after):
            press_back(serial, 1)

        return payload
