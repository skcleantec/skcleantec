import type { SoomgoExtractedChat } from '@shared/soomgoBridge';
import { soomgoFactsFromPairs, soomgoMemoToPairs } from '../../../shared/soomgoRequestCheck';
import { splitSoomgoPhones } from './crmContactPhone';
import type { CrmIntakeKind } from '../components/crm/intake/crmIntakeSubmit';

export type SoomgoImportFieldKey =
  | 'customerName'
  | 'nickname'
  | 'contactPhone'
  | 'safePhone'
  | 'pyeong'
  | 'address'
  | 'preferredMoveInCleanYmd'
  | 'requestMemo'
  | 'roomCount'
  | 'bathroomCount'
  | 'balconyCount';

export function formatSoomgoCountForCrm(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(value)) return '';
  return String(value);
}

const SQM_PER_PYEONG = 3.305785;
/** 아파트는 고객이 아는 ㎡가 대부분 전용면적 — 공급(평형)은 전용의 약 1.33배 (59㎡ → 24평, 84㎡ → 34평) */
const APT_EXCLUSIVE_TO_SUPPLY = 1.33;
const SQM_UNIT = /(\d{1,4}(?:[.,]\d+)?)\s*(?:㎡|m²|m\^?2|제곱\s*미터|제곱m|제곱|평방\s*미터|미터|헤베|sqm)/i;

export type SoomgoAreaParse = {
  /** 접수란에 넣을 평수 (숫자 글자) */
  pyeong: string;
  /** 고객이 ㎡로 적었으면 그 값 */
  sqm: number | null;
  /** 상담사에게 보여 줄 한 줄 (㎡를 평으로 바꿨을 때 등) */
  note: string | null;
};

/**
 * 숨고 추출 면적 — 「24」「24평」「59제곱미터」「84㎡」 등.
 * ㎡로 적은 경우: 아파트(또는 유형 모름)는 전용면적으로 보고 공급 평형으로, 그 밖의 건물은 ㎡ ÷ 3.3 으로 바꿈.
 */
export function parseSoomgoAreaForCrm(
  raw: string | number | null | undefined,
  buildingType?: string | null,
): SoomgoAreaParse {
  if (raw == null) return { pyeong: '', sqm: null, note: null };
  const t = String(raw).trim();
  if (!t) return { pyeong: '', sqm: null, note: null };

  const sqmMatch = t.match(SQM_UNIT);
  const pyeongWord = t.match(/(\d{1,4}(?:\.\d+)?)\s*평(?!\s*대)/);
  const sqmIsFirst = Boolean(sqmMatch && (!pyeongWord || (sqmMatch.index ?? 0) < (pyeongWord.index ?? 0)));
  if (sqmMatch && sqmIsFirst) {
    const sqm = parseFloat(sqmMatch[1].replace(/,/g, '.'));
    if (Number.isFinite(sqm) && sqm > 0) {
      const before = t.slice(Math.max(0, (sqmMatch.index ?? 0) - 12), sqmMatch.index ?? 0);
      const supply = /공급|분양/.test(before);
      const building = (buildingType ?? '').trim();
      const isApt = !building || /아파트/.test(building);
      const pyeong = Math.max(
        1,
        Math.round(supply || !isApt ? sqm / SQM_PER_PYEONG : (sqm * APT_EXCLUSIVE_TO_SUPPLY) / SQM_PER_PYEONG),
      );
      return {
        pyeong: String(pyeong),
        sqm,
        note: supply
          ? `고객이 공급 ${sqm}㎡로 적어서 ${pyeong}평으로 바꿨어요`
          : isApt
            ? `고객이 ${sqm}㎡로 적어서 ${pyeong}평으로 바꿨어요 (아파트 전용면적 기준 — 다르면 평수를 고쳐 주세요)`
            : `고객이 ${sqm}㎡로 적어서 ${pyeong}평으로 바꿨어요 (㎡ ÷ 3.3 — 다르면 평수를 고쳐 주세요)`,
      };
    }
  }

  const plain = t.match(/^(\d{1,4}(?:\.\d+)?)$/);
  const withUnit = t.match(/(\d{1,4}(?:\.\d+)?)\s*평(?!\s*대)(?:형|수)?/);
  let value: string | null = plain?.[1] ?? withUnit?.[1] ?? null;
  if (value == null && /평\s*대/.test(t)) return { pyeong: '', sqm: null, note: null };
  if (value == null) {
    const n = parseFloat(t.replace(/,/g, ''));
    if (Number.isFinite(n) && n > 0 && n <= 9999) value = String(n);
  }
  // 숫자가 없는 글(「거실만」 등)은 평수 칸에 넣지 않는다
  if (value == null) return { pyeong: '', sqm: null, note: null };
  const n = parseFloat(value);
  // 단위 없이 59·84 처럼 아파트 대표 ㎡ 숫자를 적은 경우 — 바꾸지는 않고 확인만 부탁
  const looksLikeSqm = !withUnit && [39, 49, 59, 74, 84, 101, 114, 135].includes(Math.round(n));
  return {
    pyeong: value,
    sqm: null,
    note: looksLikeSqm ? `평수가 ${value}로 들어왔어요. ㎡로 적은 숫자인지 고객에게 확인해 주세요` : null,
  };
}

/** 숨고 추출 평수 — 숫자 글자만 (설명이 필요하면 parseSoomgoAreaForCrm) */
export function parseSoomgoPyeongForCrm(
  raw: string | number | null | undefined,
  buildingType?: string | null,
): string {
  return parseSoomgoAreaForCrm(raw, buildingType).pyeong;
}

const AREA_SUPPLY_WORD = /공급|분양/;
const AREA_EXCLUSIVE_WORD = /전용|실평/;

function soomgoAreaQuestionScore(question: string): number {
  if (/공급\s*면적|전용\s*면적|실평/.test(question)) return 4;
  if (/평수|평형/.test(question)) return 3;
  const withoutWeekday = question.replace(/평일/g, '');
  if (/희망/.test(withoutWeekday) && !/면적/.test(withoutWeekday)) return 0;
  if (/면적|크기|넓이|몇\s*평/.test(withoutWeekday)) return 2;
  if (/평/.test(withoutWeekday)) return 2;
  return 0;
}

/** 요청서 질문 중 면적 답을 고른다. 「공급면적」「평수」가 「면적」보다 앞선다. */
export function pickSoomgoAreaPair<T extends { question?: string | null; answer?: string | null }>(
  pairs: T[] | null | undefined,
): T | null {
  let best: T | null = null;
  let bestScore = 0;
  let bestIndex = Number.POSITIVE_INFINITY;
  (pairs ?? []).forEach((pair, index) => {
    // 숫자가 없는 답(「거실만」)은 면적 답으로 고르지 않는다
    if (!/\d/.test(pair.answer ?? '')) return;
    const score = soomgoAreaQuestionScore(pair.question ?? '');
    if (score > bestScore || (score === bestScore && score > 0 && index < bestIndex)) {
      best = pair;
      bestScore = score;
      bestIndex = index;
    }
  });
  return best;
}

/**
 * 견적 평수로 넘길 글. 면적 질문·답만 쓴다.
 * 질문에 공급·전용이 있고 답에 그 말이 없으면, 답 바로 앞에 그 말을 붙인다.
 * 답에 이미 공급·전용이 있으면 고객이 적은 쪽을 그대로 둔다.
 */
export function buildSoomgoAreaResolveRaw(
  question: string | null | undefined,
  answer: string | null | undefined,
): string {
  const written = (answer ?? '').replace(/\s+/g, ' ').trim();
  if (!written) return '';
  if (AREA_SUPPLY_WORD.test(written) || AREA_EXCLUSIVE_WORD.test(written)) return written;
  const asked = (question ?? '').replace(/\s+/g, ' ').trim();
  if (AREA_EXCLUSIVE_WORD.test(asked) && !AREA_SUPPLY_WORD.test(asked)) return `전용면적 ${written}`;
  if (AREA_SUPPLY_WORD.test(asked)) return `공급면적 ${written}`;
  return written;
}

export function resolveSoomgoAddress(data: SoomgoExtractedChat): string {
  return (data.region || data.address)?.trim() || '';
}

function compactSoomgoLabel(value: string): string {
  return value.replace(/\s+/g, ' ').trim();
}

/** 가져온 이름이 지역·주소와 같으면 이름에 넣지 않는다 */
export function soomgoCustomerNameForIntake(data: {
  customerName?: string | null;
  nickname?: string | null;
  region?: string | null;
  address?: string | null;
}): string {
  const name = compactSoomgoLabel(data.customerName || data.nickname || '');
  const place = compactSoomgoLabel(data.region || data.address || '');
  if (!name) return '';
  if (place && name === place) return '';
  return name;
}

/** 부재·보류 메모 + 숨고 요청 상세 — 짧은 쪽만 덮어쓰지 않음 */
export function pickRicherSoomgoRequestMemo(existing: string, incoming: string): string {
  const a = existing.trim();
  const b = incoming.trim();
  if (!b) return a;
  if (!a) return b;
  if (b.includes(a)) return b;
  if (a.includes(b)) return a;
  return `${a}\n\n${b}`;
}

/** CRM·접수 API용 — 빈 문자열이면 undefined */
export function parseCrmRoomCountInput(raw: string): number | undefined {
  const t = raw.trim();
  if (!t) return undefined;
  const n = parseInt(t, 10);
  if (!Number.isFinite(n) || n < 0 || n > 99) return undefined;
  return n;
}

/** 부재·보류 저장 — 빈 값은 null로 명시 전송 */
export function parseCrmRoomCountOrNull(raw: string): number | null {
  const parsed = parseCrmRoomCountInput(raw);
  return parsed === undefined ? null : parsed;
}

export type SoomgoImportSummary = {
  filled: SoomgoImportFieldKey[];
  lines: string[];
  empty: string[];
};

export function normalizeSoomgoPreferredDate(raw: string | null | undefined): string {
  const t = raw?.trim() ?? '';
  if (!t) return '';
  const iso = t.match(/(\d{4}-\d{2}-\d{2})/);
  if (iso) return iso[1];
  const m = t.match(/(\d{4})[.\-/년\s]*(\d{1,2})[.\-/월\s]*(\d{1,2})/);
  if (!m) return t.length === 10 && /^\d{4}-\d{2}-\d{2}$/.test(t) ? t : '';
  const mm = m[2].padStart(2, '0');
  const dd = m[3].padStart(2, '0');
  return `${m[1]}-${mm}-${dd}`;
}

/** 브릿지 preferredDate + 요청 메모에서만 희망일 해석 (채팅 타임스탬프 제외) */
export function resolveSoomgoPreferredDate(data: SoomgoExtractedChat): string {
  const direct = normalizeSoomgoPreferredDate(data.preferredDate);
  if (direct) return direct;
  // 요청서 메모에 날짜 질문이 있으면 그 답만 본다 — 메모의 다른 숫자를 날짜로 잡지 않는다
  const facts = soomgoFactsFromPairs(soomgoMemoToPairs(data.requestMemo || data.memo));
  if (facts.has.date) return facts.preferredDate;
  const memo = [data.requestMemo, data.memo].filter(Boolean).join('\n');
  return normalizeSoomgoPreferredDate(memo);
}

export type SoomgoIntakeDefaults = {
  kind: CrmIntakeKind;
  contactUnknown: boolean;
};

/** 숨고 import 시 처리구분·전화번호 없음 기본값 */
export function deriveSoomgoIntakeDefaults(data: SoomgoExtractedChat): SoomgoIntakeDefaults {
  const { contactPhone, safePhone } = splitSoomgoPhones(data);
  const noPhone = !contactPhone && !safePhone;
  if (noPhone || data.phoneConsultPending) {
    return { kind: 'requested', contactUnknown: true };
  }
  return { kind: 'absent', contactUnknown: false };
}

export function summarizeSoomgoImport(data: SoomgoExtractedChat): SoomgoImportSummary {
  const filled: SoomgoImportFieldKey[] = [];
  const lines: string[] = [];
  const empty: string[] = [];

  const name = soomgoCustomerNameForIntake(data);
  if (name) {
    filled.push('customerName', 'nickname');
    lines.push(`고객명·닉네임 → 접수란 상단`);
  } else {
    empty.push('고객명');
  }

  const { contactPhone, safePhone } = splitSoomgoPhones(data);
  if (contactPhone) {
    filled.push('contactPhone');
    lines.push(`연락처 → 접수란 (${contactPhone})`);
  }
  if (safePhone) {
    filled.push('safePhone');
    lines.push(`안심번호 → 접수란 (${safePhone})`);
  }

  if (data.pyeong) {
    filled.push('pyeong');
    // 견적 평수는 면적 해석(공급·전용·건축물대장)이 정한다 — 여기서는 고객이 적은 값만 보여 준다
    lines.push(`평수 → 고객이 적은 값 「${String(data.pyeong).trim()}」 (견적 평수는 평수 칸 아래에 표시)`);
  } else {
    empty.push('평수');
  }

  const region = resolveSoomgoAddress(data);
  if (region) {
    filled.push('address');
    lines.push(`주소/지역 → 추가 필드`);
  } else {
    empty.push('주소');
  }

  const preferred = resolveSoomgoPreferredDate(data);
  if (preferred) {
    filled.push('preferredMoveInCleanYmd');
    lines.push(`희망일 → 추가 필드 (${preferred})`);
  } else if (data.preferredDate) {
    empty.push('희망일(형식)');
  } else {
    empty.push('희망일');
  }

  const memo = (data.requestMemo || data.memo)?.trim() || '';
  if (memo) {
    filled.push('requestMemo');
    lines.push('요청 상세 → 추가 필드 메모');
  }

  if (data.roomCount != null) {
    filled.push('roomCount');
    lines.push(`방 ${data.roomCount}개 → 추가 필드`);
  }
  if (data.bathroomCount != null) {
    filled.push('bathroomCount');
    lines.push(`화장실 ${data.bathroomCount}개 → 추가 필드`);
  }
  if (data.balconyCount != null) {
    filled.push('balconyCount');
    lines.push(`베란다 ${data.balconyCount}개 → 추가 필드`);
  }

  if (data.hiredOther) {
    lines.push('다른 고수 고용 → 접수란 경고 표시');
  }

  return { filled, lines, empty };
}

export function soomgoImportNoticeText(
  summary: SoomgoImportSummary,
  opts?: { safePhoneSkipped?: boolean; phoneConsultPending?: boolean; phoneConsultAction?: string | null },
): string {
  if (summary.lines.length === 0) {
    return '숨고에서 가져올 정보가 없습니다. 채팅방에서 고객명·고객 요청 모달을 확인해 주세요.';
  }
  const hint =
    summary.filled.some((k) =>
      k === 'pyeong' ||
      k === 'address' ||
      k === 'preferredMoveInCleanYmd' ||
      k === 'requestMemo' ||
      k === 'roomCount' ||
      k === 'bathroomCount' ||
      k === 'balconyCount',
    )
      ? ' 평수·주소·희망일·방/화장실/베란다는 접수란 「주소·희망일 등 추가」를 펼쳐 확인하세요.'
      : '';
  let tail = '';
  const hasContact = summary.filled.includes('contactPhone');
  const hasSafe = summary.filled.includes('safePhone');
  if (opts?.safePhoneSkipped && !hasContact && !hasSafe) {
    tail = ' 안심번호 없음(채팅만 희망) — 채팅방 유지됨.';
  } else if (hasSafe && hasContact) {
    tail = ' 연락처·안심번호를 각각 넣었습니다.';
  } else if (hasSafe) {
    tail = ' 안심번호를 넣었습니다.';
  }
  if (opts?.phoneConsultAction === 'requested') {
    tail += ' 전화상담 요청을 숨고에 보냈습니다.';
  } else if (opts?.phoneConsultPending && opts?.phoneConsultAction === 'failed') {
    tail += ' 전화상담 요청 자동 클릭에 실패했습니다. 숨고 채팅에서 직접 요청해 주세요.';
  }
  if (opts?.phoneConsultPending && !hasContact && !hasSafe) {
    tail += ' 처리구분은 요청, 전화번호 없음으로 채웠습니다.';
  }
  return `숨고 정보를 접수란에 채웠습니다: ${summary.lines.join(' · ')}.${hint}${tail}`;
}
