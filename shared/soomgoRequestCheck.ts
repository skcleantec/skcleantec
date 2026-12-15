/**
 * 숨고 「고객 요청」 점검 — 요청서 메모(질문·답 전체 복사본)를 기준으로, 접수란 각 칸에 들어갈 값이 맞는지 다시 본다.
 *
 * 원칙
 *  - 메모가 원본이다. 메모에 그 질문이 있으면 메모 답으로 맞춘다(다르면 고치고, 비었으면 채운다).
 *  - 메모에 그 질문이 없으면 갖고온 값을 그대로 두고 「확인 필요」로만 알린다.
 *  - 화면을 다시 읽지 않는다(글만 본다) — 느려지지 않는다.
 *
 * 숨고 요청서는 두 가지 양식이 있다(2026-12 실제 요청서 28건으로 확인).
 *  A: 어떤 서비스를 원하시나요? / 어떤 건물인가요? / 방 개수를 선택해주세요. / 화장실 개수… / 베란다 개수… /
 *     공간에 해당하는 항목… / 추가로 원하시는 서비스… / 공급면적(평수)… / 청소 희망일… / 지역을 선택… / 청소 관련 문의사항…
 *  B: 건물 유형을 선택… / 방은 몇 개인가요? / 화장실은 몇 개인가요? / 베란다는 몇 개인가요? / 복층인가요? / 테라스가 있나요? /
 *     추가로 원하시는 서비스… / 청소 공간의 면적… / 서비스를 받고 싶은 날이 언제인가요? / 서비스를 받고 싶은 지역이 어디인가요? / 청소 관련 희망사항…
 *
 * ⚠️ 고정 코드: 이 파일과 숨고 정보 갖고오기(확장 parse.js·soomgo-scripts.gen.js 의 요청서 읽기)는
 *    `.cursor/rules/soomgo-request-import-frozen.mdc` 를 따른다. 표마왕 승인 없이 바꾸지 않는다.
 */

export type SoomgoCheckPair = { question: string; answer: string };

/** 점검에 쓰는 갖고온 값(숨고 정보 갖고오기 결과의 일부) */
export type SoomgoCheckInput = {
  pyeong?: string | null;
  preferredDate?: string | null;
  serviceType?: string | null;
  buildingType?: string | null;
  region?: string | null;
  address?: string | null;
  requestMemo?: string | null;
  memo?: string | null;
  requestPairs?: { question?: string | null; answer?: string | null }[] | null;
  roomCount?: number | null;
  bathroomCount?: number | null;
  balconyCount?: number | null;
};

export type SoomgoRequestFacts = {
  pairs: SoomgoCheckPair[];
  /** 질문이 있었는지(있으면 그 답이 기준) */
  has: {
    service: boolean;
    building: boolean;
    room: boolean;
    bathroom: boolean;
    balcony: boolean;
    area: boolean;
    date: boolean;
    region: boolean;
  };
  serviceType: string;
  buildingType: string;
  roomCount: number | null;
  bathroomCount: number | null;
  balconyCount: number | null;
  roomAnswer: string;
  bathroomAnswer: string;
  balconyAnswer: string;
  areaQuestion: string;
  areaAnswer: string;
  /** YYYY-MM-DD (날짜를 고르지 않았으면 빈 글) */
  preferredDate: string;
  dateAnswer: string;
  region: string;
  /** 복층·테라스·베란다 확장 — 질문이 없으면 null */
  loft: boolean | null;
  terrace: boolean | null;
  balconyExpanded: boolean | null;
  extraServices: string;
  note: string;
};

export type SoomgoCheckStatus = 'ok' | 'fixed' | 'filled' | 'check';
export type SoomgoCheckLine = {
  key: 'memo' | 'service' | 'building' | 'room' | 'bathroom' | 'balcony' | 'area' | 'date' | 'region';
  label: string;
  status: SoomgoCheckStatus;
  /** 상담사에게 보여 줄 한 줄 */
  text: string;
};

export type SoomgoCheckResult<T> = {
  /** 메모 기준으로 맞춘 값 */
  data: T;
  facts: SoomgoRequestFacts;
  lines: SoomgoCheckLine[];
  /** 요청서를 빠짐없이 읽었는가(기본 질문이 모두 있다) */
  complete: boolean;
  /** 빠진 기본 질문 이름 */
  missing: string[];
  /** 고치거나 채운 칸 수 */
  changed: number;
  /** 사람이 봐야 하는 칸 수 */
  needCheck: number;
};

function clean(v: unknown): string {
  return v == null ? '' : String(v).replace(/ /g, ' ').trim();
}
function oneLine(v: unknown): string {
  return clean(v).replace(/\s+/g, ' ');
}

/** 메모 글 → 질문·답 묶음. 묶음은 빈 줄로 나뉘고, 첫 줄이 질문·나머지가 답이다. */
export function soomgoMemoToPairs(memo: string | null | undefined): SoomgoCheckPair[] {
  const text = clean(memo).replace(/\r/g, '');
  if (!text) return [];
  const out: SoomgoCheckPair[] = [];
  for (const block of text.split(/\n[ \t]*\n+/)) {
    const lines = block.split('\n').map((l) => l.trim()).filter(Boolean);
    if (lines.length < 2) continue;
    out.push({ question: lines[0], answer: lines.slice(1).join('\n') });
  }
  return out;
}

function isRoomQ(q: string): boolean {
  return /방\s*개수|방은|방이\s*몇|방\s*수/.test(q) && !/화장실|베란다/.test(q);
}
function isBathroomQ(q: string): boolean {
  return /화장실/.test(q);
}
function isBalconyQ(q: string): boolean {
  return /베란다/.test(q) && /개수|몇\s*개|몇개/.test(q);
}
function isServiceQ(q: string): boolean {
  return /서비스/.test(q) && !/추가/.test(q) && /원하|종류/.test(q) && !/날|지역|언제|어디/.test(q);
}
function isBuildingQ(q: string): boolean {
  return /건물|주거\s*형태/.test(q);
}
function isDateQ(q: string): boolean {
  return /희망일|날짜|받고\s*싶은\s*날|언제/.test(q);
}
function isRegionQ(q: string): boolean {
  return /지역|주소|위치|어디/.test(q) && !isDateQ(q);
}
/** 면적 질문 — 「평일」「희망」은 아니다 */
function areaScore(q: string): number {
  const t = q.replace(/평일/g, '');
  if (/공급\s*면적|전용\s*면적|실평/.test(t)) return 4;
  if (/평수|평형/.test(t)) return 3;
  if (/희망/.test(t) && !/면적/.test(t)) return 0;
  if (/면적|넓이|몇\s*평/.test(t)) return 2;
  return 0;
}

/** 「3개」「기타: 4」「5개 이상」→ 숫자, 「청소할 필요 없음」「없음」→ null */
export function soomgoCountFromAnswer(answer: string): number | null {
  const t = oneLine(answer);
  if (!t) return null;
  if (/필요\s*없|해당\s*없|^없|없음|없어요/.test(t)) return null;
  const m = t.match(/(\d{1,2})\s*개/) ?? t.match(/(\d{1,2})/);
  if (!m) return null;
  const n = parseInt(m[1], 10);
  return n >= 0 && n <= 99 ? n : null;
}

/** 「원하는 날짜가 있어요. : 2026년 12월 14일(월)」「2026-12-14」「2026.12.14」→ 2026-12-14. 날짜가 없으면 빈 글 */
export function soomgoDateFromAnswer(answer: string): string {
  const t = oneLine(answer);
  const iso = t.match(/(20\d{2})-(\d{1,2})-(\d{1,2})/);
  const kor = t.match(/(20\d{2})\s*년\s*(\d{1,2})\s*월\s*(\d{1,2})\s*일/);
  const dot = t.match(/(20\d{2})\s*[./]\s*(\d{1,2})\s*[./]\s*(\d{1,2})/);
  const m = iso ?? kor ?? dot;
  if (!m) return '';
  const mm = parseInt(m[2], 10);
  const dd = parseInt(m[3], 10);
  if (mm < 1 || mm > 12 || dd < 1 || dd > 31) return '';
  return `${m[1]}-${String(mm).padStart(2, '0')}-${String(dd).padStart(2, '0')}`;
}

function yesNo(answer: string): boolean | null {
  const t = oneLine(answer);
  if (/^네|^예|있어요|맞아요/.test(t)) return true;
  if (/^아니|없어요|없음/.test(t)) return false;
  return null;
}

/** 질문·답 묶음에서 각 칸에 들어갈 값을 뽑는다 */
export function soomgoFactsFromPairs(input: { question?: string | null; answer?: string | null }[] | null | undefined): SoomgoRequestFacts {
  const pairs: SoomgoCheckPair[] = (input ?? [])
    .map((p) => ({ question: oneLine(p?.question), answer: clean(p?.answer) }))
    .filter((p) => p.question && p.answer);
  const f: SoomgoRequestFacts = {
    pairs,
    has: { service: false, building: false, room: false, bathroom: false, balcony: false, area: false, date: false, region: false },
    serviceType: '',
    buildingType: '',
    roomCount: null,
    bathroomCount: null,
    balconyCount: null,
    roomAnswer: '',
    bathroomAnswer: '',
    balconyAnswer: '',
    areaQuestion: '',
    areaAnswer: '',
    preferredDate: '',
    dateAnswer: '',
    region: '',
    loft: null,
    terrace: null,
    balconyExpanded: null,
    extraServices: '',
    note: '',
  };
  let bestArea = 0;
  for (const { question: q, answer } of pairs) {
    const a = oneLine(answer);
    // 면적 질문 — 점수가 높은 질문(공급면적 > 평수 > 면적), 같으면 먼저 나온 것. 숫자가 없는 답은 면적이 아니다.
    const score = areaScore(q);
    if (score > 0 && /\d/.test(a)) {
      if (score > bestArea) {
        bestArea = score;
        f.has.area = true;
        f.areaQuestion = q;
        f.areaAnswer = a;
      }
      continue;
    }
    if (isRoomQ(q)) {
      if (!f.has.room) {
        f.has.room = true;
        f.roomAnswer = a;
        f.roomCount = soomgoCountFromAnswer(a);
      }
    } else if (isBalconyQ(q)) {
      if (!f.has.balcony) {
        f.has.balcony = true;
        f.balconyAnswer = a;
        f.balconyCount = soomgoCountFromAnswer(a);
      }
    } else if (isBathroomQ(q)) {
      if (!f.has.bathroom) {
        f.has.bathroom = true;
        f.bathroomAnswer = a;
        f.bathroomCount = soomgoCountFromAnswer(a);
      }
    } else if (/복층/.test(q)) {
      f.loft = yesNo(a);
    } else if (/테라스/.test(q)) {
      f.terrace = yesNo(a);
    } else if (/공간/.test(q) && /항목|해당/.test(q)) {
      if (/복층/.test(a)) f.loft = true;
      if (/테라스/.test(a)) f.terrace = true;
      if (/베란다\s*확장/.test(a)) f.balconyExpanded = true;
    } else if (/추가/.test(q) && /서비스/.test(q)) {
      f.extraServices = /^없음|^아니/.test(a) ? '' : a;
    } else if (isDateQ(q)) {
      if (!f.has.date) {
        f.has.date = true;
        f.dateAnswer = a;
        f.preferredDate = soomgoDateFromAnswer(a);
      }
    } else if (isServiceQ(q)) {
      if (!f.has.service) {
        f.has.service = true;
        f.serviceType = a;
      }
    } else if (isBuildingQ(q)) {
      if (!f.has.building) {
        f.has.building = true;
        f.buildingType = a;
      }
    } else if (isRegionQ(q)) {
      if (!f.has.region) {
        f.has.region = true;
        f.region = a;
      }
    } else if (/문의사항|희망사항|요청사항/.test(q)) {
      f.note = /상담\s*시\s*논의/.test(a) ? '' : a.replace(/^지금\s*작성할게요\s*[:：]\s*/, '');
    }
  }
  return f;
}

function firstNumber(v: unknown): string {
  const m = oneLine(v).replace(/,/g, '').match(/\d{1,4}(?:\.\d+)?/);
  return m ? String(parseFloat(m[0])) : '';
}
function sameText(a: unknown, b: unknown): boolean {
  return oneLine(a).replace(/\s+/g, '') === oneLine(b).replace(/\s+/g, '');
}

/**
 * 갖고온 값을 요청서 메모와 맞춰 본다. 메모에 질문이 있으면 메모 답으로 맞춘 값을 돌려준다.
 * 메모가 없으면(요청서를 못 읽음) 아무것도 바꾸지 않고 「확인 필요」만 알린다.
 */
export function checkSoomgoRequest<T extends SoomgoCheckInput>(input: T): SoomgoCheckResult<T> {
  const memoPairs = soomgoMemoToPairs(input.requestMemo || input.memo);
  const givenPairs = (input.requestPairs ?? [])
    .map((p) => ({ question: oneLine(p?.question), answer: clean(p?.answer) }))
    .filter((p) => p.question && p.answer);
  // 메모가 원본. 메모가 비었거나 질문 수가 더 적으면 갖고온 질문·답을 쓴다.
  const pairs = memoPairs.length >= givenPairs.length ? memoPairs : givenPairs;
  const facts = soomgoFactsFromPairs(pairs);
  const data: T = { ...input };
  const lines: SoomgoCheckLine[] = [];
  const add = (key: SoomgoCheckLine['key'], label: string, status: SoomgoCheckStatus, text: string) => lines.push({ key, label, status, text });

  if (!pairs.length) {
    add('memo', '요청서', 'check', '요청서를 읽지 못했어요. 「정보 갖고오기」를 한 번 더 눌러 주세요.');
    return { data, facts, lines, complete: false, missing: ['요청서'], changed: 0, needCheck: 1 };
  }
  if (memoPairs.length && givenPairs.length && memoPairs.length !== givenPairs.length) {
    add('memo', '요청서', 'check', `메모의 질문 수(${memoPairs.length})와 읽은 질문 수(${givenPairs.length})가 달라요. 메모를 기준으로 맞췄어요.`);
  }
  // 칸에 쓰이는 질문·답도 같은 원본으로 맞춘다(면적·방 질문을 CRM 이 여기서 고른다)
  (data as SoomgoCheckInput).requestPairs = pairs;

  const count = (key: 'room' | 'bathroom' | 'balcony', label: string, field: 'roomCount' | 'bathroomCount' | 'balconyCount', has: boolean, want: number | null, answer: string) => {
    const got = input[field] ?? null;
    if (!has) {
      if (got != null) add(key, label, 'check', `${label} ${got} — 메모에 이 질문이 없어요. 확인해 주세요.`);
      return;
    }
    (data as SoomgoCheckInput)[field] = want;
    if (want == null && !/필요\s*없|해당\s*없|없음|없어요/.test(answer)) {
      add(key, label, 'check', `${label} — 고객 답 「${answer.slice(0, 30)}」 숫자가 없어 비워 뒀어요.`);
    } else if (got === want) add(key, label, 'ok', want == null ? `${label} 없음` : `${label} ${want}`);
    else if (got == null) add(key, label, 'filled', `${label} ${want} (메모에서 채움)`);
    else add(key, label, 'fixed', want == null ? `${label} ${got} → 없음 (메모 기준으로 고침)` : `${label} ${got} → ${want} (메모 기준으로 고침)`);
  };
  count('room', '방', 'roomCount', facts.has.room, facts.roomCount, facts.roomAnswer);
  count('bathroom', '화장실', 'bathroomCount', facts.has.bathroom, facts.bathroomCount, facts.bathroomAnswer);
  count('balcony', '베란다', 'balconyCount', facts.has.balcony, facts.balconyCount, facts.balconyAnswer);

  // 면적 — 고객이 적은 글 그대로 넘긴다(공급·전용·㎡ 판단은 평수 칸이 한다). 숫자만 견준다.
  if (facts.has.area) {
    const got = oneLine(input.pyeong);
    (data as SoomgoCheckInput).pyeong = facts.areaAnswer.slice(0, 60);
    const a = firstNumber(got);
    const b = firstNumber(facts.areaAnswer);
    if (!got) add('area', '면적', 'filled', `면적 「${facts.areaAnswer.slice(0, 30)}」 (메모에서 채움)`);
    else if (a === b) add('area', '면적', 'ok', `면적 「${facts.areaAnswer.slice(0, 30)}」`);
    else add('area', '면적', 'fixed', `면적 「${got.slice(0, 20)}」 → 「${facts.areaAnswer.slice(0, 30)}」 (메모 기준으로 고침)`);
  } else if (oneLine(input.pyeong)) {
    add('area', '면적', 'check', `면적 「${oneLine(input.pyeong).slice(0, 20)}」 — 메모에 면적 질문이 없어요. 확인해 주세요.`);
  }

  // 희망일 — 날짜 질문의 답에서만 읽는다(메모의 다른 숫자를 날짜로 잡지 않는다)
  if (facts.has.date) {
    const got = soomgoDateFromAnswer(oneLine(input.preferredDate));
    (data as SoomgoCheckInput).preferredDate = facts.preferredDate || null;
    if (!facts.preferredDate) {
      if (/\d/.test(facts.dateAnswer)) add('date', '희망일', 'check', `희망일 — 고객 답 「${facts.dateAnswer.slice(0, 30)}」 날짜로 읽지 못해 비워 뒀어요.`);
      else add('date', '희망일', 'ok', `희망일 미정 (「${facts.dateAnswer.slice(0, 20)}」)`);
    } else if (got === facts.preferredDate) add('date', '희망일', 'ok', `희망일 ${facts.preferredDate}`);
    else if (!got) add('date', '희망일', 'filled', `희망일 ${facts.preferredDate} (메모에서 채움)`);
    else add('date', '희망일', 'fixed', `희망일 ${got} → ${facts.preferredDate} (메모 기준으로 고침)`);
  }

  if (facts.has.region) {
    const got = oneLine(input.region || input.address);
    (data as SoomgoCheckInput).region = facts.region;
    if (!got) add('region', '지역', 'filled', `지역 ${facts.region} (메모에서 채움)`);
    else if (sameText(got, facts.region)) add('region', '지역', 'ok', `지역 ${facts.region}`);
    else add('region', '지역', 'fixed', `지역 「${got.slice(0, 20)}」 → 「${facts.region}」 (메모 기준으로 고침)`);
  }

  const text = (key: 'service' | 'building', label: string, field: 'serviceType' | 'buildingType', has: boolean, want: string) => {
    if (!has) return;
    const got = oneLine(input[field]);
    (data as SoomgoCheckInput)[field] = want;
    if (!got) add(key, label, 'filled', `${label} ${want} (메모에서 채움)`);
    else if (sameText(got, want)) add(key, label, 'ok', `${label} ${want}`);
    else add(key, label, 'fixed', `${label} 「${got.slice(0, 20)}」 → 「${want}」 (메모 기준으로 고침)`);
  };
  text('service', '서비스', 'serviceType', facts.has.service, facts.serviceType);
  text('building', '건물', 'buildingType', facts.has.building, facts.buildingType);

  // 빠짐 점검 — 두 양식 모두에 있는 기본 질문
  const missing: string[] = [];
  if (!facts.has.building) missing.push('건물');
  if (!facts.has.room) missing.push('방');
  if (!facts.has.bathroom) missing.push('화장실');
  if (!facts.has.area) missing.push('면적');
  if (!facts.has.date) missing.push('희망일');
  if (!facts.has.region) missing.push('지역');
  if (missing.length) {
    add('memo', '요청서', 'check', `요청서에서 ${missing.join('·')} 질문을 못 읽었어요. 「정보 갖고오기」를 한 번 더 눌러 주세요.`);
  }

  return {
    data,
    facts,
    lines,
    complete: missing.length === 0,
    missing,
    changed: lines.filter((l) => l.status === 'fixed' || l.status === 'filled').length,
    needCheck: lines.filter((l) => l.status === 'check').length,
  };
}

/** 접수란 안내에 붙일 점검 결과 글 (줄마다 한 가지) */
export function soomgoCheckBannerLines(result: SoomgoCheckResult<unknown>): string[] {
  const out: string[] = [];
  const ok = result.lines.filter((l) => l.status === 'ok').length;
  const changed = result.lines.filter((l) => l.status === 'fixed' || l.status === 'filled');
  const check = result.lines.filter((l) => l.status === 'check');
  if (result.complete && !changed.length && !check.length) {
    out.push(`✔ 요청서 점검 — ${ok}개 칸이 메모와 같아요`);
    return out;
  }
  if (ok) out.push(`✔ 요청서 점검 — ${ok}개 칸이 메모와 같아요`);
  for (const l of changed) out.push(`✎ ${l.text}`);
  for (const l of check) out.push(`⚠ ${l.text}`);
  return out;
}
