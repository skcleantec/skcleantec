/**
 * 상담봇 초안용 「우리 기준 견적」 — 텔레CRM AI 견적(실제 발주서에서 배운 기준표·규칙)을
 * 숨고·미소 요청서와 고객 말에서 읽은 집 정보로 계산해 봇에게 넘긴다.
 * 평수를 어디서도 못 읽으면 금액을 내지 않고, 봇이 평수(와 집 구조)를 한 번에 여쭙게 한다.
 */
import { soomgoFactsFromPairs, soomgoMemoToPairs } from '../../lib/soomgoRequestCheck.js';
import { SQM_PER_PYEONG, parseAreaReading, readRoomStructureFromText, type TelecrmAreaResolveResult } from '../telecrm/telecrmAreaResolve.js';
import { recordTelecrmAreaCaseOnce, resolveTelecrmAreaForTenant } from '../telecrm/telecrmAreaResolve.service.js';
import { predictTelecrmAiQuote } from '../telecrm/telecrmAiQuoteModel.service.js';
import type { TelecrmAiQuote } from '../../lib/telecrmQuoteCrewLearning.js';

/** 요청서·대화에서 읽은 집 정보 */
export type AiChatbotRoomFacts = {
  /** 공급 평수(㎡면 평으로 바꾼 것, 소수 첫째 자리) */
  pyeong: number | null;
  /** 평수를 어디서 읽었나 */
  pyeongFrom: 'request' | 'chat' | null;
  /** 고객이 면적 칸에 적은 글 그대로(「84㎡」「84A 타입」) — CRM 면적 규칙으로 다시 읽는 데 쓴다 */
  areaRaw: string | null;
  /** 숨고 「방 개수」 답 원문 */
  roomText: string | null;
  /** 면적을 환산·확인해야 할 때 봇에게 알릴 말 */
  areaNote: string | null;
  /** 사람이 볼 면적 해석 근거 한 줄(관제 견적 칸) — 치환·확인이 없으면 null */
  areaReason: string | null;
  /** 고객이 대화에서 「공급이에요」「전용이에요」라고 답한 것(요청서 값에 붙여 다시 읽는다) */
  areaMark: '공급' | '전용' | null;
  /** 요청서·대화에서 읽은 단지 이름(「○○아파트」「○○자이 2단지」) — 건축물대장을 단지 이름으로 찾는 데 쓴다 */
  complexName: string | null;
  /** 아파트·빌라·오피스텔 같은 건물 이름(요청서 글 그대로) */
  propertyType: string | null;
  isOneRoom: boolean;
  roomCount: number | null;
  bathroomCount: number | null;
  balconyCount: number | null;
  /** 복층 — 요청서에 그 질문이 없으면 null */
  loft: boolean | null;
  /** 지역·주소 글 */
  region: string | null;
  serviceType: string | null;
};

const ONE_ROOM_ANSWER = /원룸|1\.5룸|1룸|오피스텔/;

function pyeongOfAnswer(answer: string | null | undefined): number | null {
  const r = parseAreaReading(String(answer ?? ''));
  if (!r || !(r.value > 0)) return null;
  const p = r.unit === 'sqm' ? r.value / SQM_PER_PYEONG : r.value;
  if (!(p > 0) || p > 500) return null;
  return Math.round(p * 10) / 10;
}

/** 미소 주문 정보 글(「평수: 30평」 「방: 거실 + 방 3개 이상」 …)에서 읽는다 */
function misoFacts(text: string): AiChatbotRoomFacts {
  const line = (key: string) => {
    const m = text.match(new RegExp(`^\\s*${key}\\s*:\\s*(.+)$`, 'm'));
    return m ? m[1].trim() : '';
  };
  const roomText = line('방');
  const st = readRoomStructureFromText(roomText);
  const n = roomText.match(/방\s*(\d+)\s*개/);
  const rooms = st.rooms ?? (n ? Number(n[1]) : null);
  const bath = text.match(/화장실\s*(\d+)\s*개/);
  return {
    pyeong: pyeongOfAnswer(line('평수')),
    pyeongFrom: null,
    areaRaw: line('평수') || null,
    roomText: roomText || null,
    areaNote: null,
    areaReason: null,
    areaMark: null,
    complexName: null,
    propertyType: line('건물') || null,
    isOneRoom: st.oneRoom || ONE_ROOM_ANSWER.test(roomText),
    roomCount: rooms,
    bathroomCount: bath ? Number(bath[1]) : null,
    balconyCount: null,
    loft: null,
    region: line('지역') || null,
    serviceType: line('서비스') || null,
  };
}

/** 숨고 요청서 글(확장 프로그램이 저장한 것) — 질문·답 짝으로 읽는다 */
function soomgoFacts(text: string): AiChatbotRoomFacts {
  const f = soomgoFactsFromPairs(soomgoMemoToPairs(text));
  const head = (key: string) => {
    const m = text.match(new RegExp(`^\\s*${key}\\s*:\\s*(.+)$`, 'm'));
    return m ? m[1].trim() : '';
  };
  const pyeong = pyeongOfAnswer(f.areaAnswer) ?? pyeongOfAnswer(head('평수'));
  const roomAnswer = `${f.roomAnswer} ${f.buildingType}`;
  return {
    pyeong,
    pyeongFrom: null,
    areaRaw: f.areaAnswer || head('평수').replace(/평$/, '') || null,
    roomText: f.roomAnswer || null,
    areaNote: null,
    areaReason: null,
    areaMark: null,
    complexName: null,
    propertyType: f.buildingType || null,
    isOneRoom: ONE_ROOM_ANSWER.test(roomAnswer) || f.roomCount === 1.5,
    roomCount: f.roomCount,
    bathroomCount: f.bathroomCount,
    balconyCount: f.balconyCount,
    loft: f.loft,
    region: f.region || head('지역') || null,
    serviceType: f.serviceType || head('서비스') || null,
  };
}

const EMPTY: AiChatbotRoomFacts = { pyeong: null, pyeongFrom: null, areaRaw: null, roomText: null, areaNote: null, areaReason: null, areaMark: null, complexName: null, propertyType: null, isOneRoom: false, roomCount: null, bathroomCount: null, balconyCount: null, loft: null, region: null, serviceType: null };

/** 「공급 34평」「전용 84㎡」「전용면적 84」처럼 표시가 붙은 면적 글 */
const MARKED_AREA = /(공급|전용|실평수|분양)\s*(?:면적|평수)?\s*[:：]?\s*(?:약\s*)?\d{1,4}(?:[.,]\d+)?\s*[A-Za-z]?\s*(?:㎡|m²|m\^?2|제곱\s*미터|제곱|평)?/;
/** 숫자 없이 「전용이에요」「공급 평수예요」처럼 어느 쪽인지만 답한 말 */
const MARK_ANSWER = /(공급|전용)\s*(?:면적|평수|평)?\s*(?:이에요|예요|이예요|이요|요|입니다|임|이네요|맞아요|같아요|인데요|이고요|으로|이에용|이죠|입니당)?/;
/** 단지 이름 — 「○○아파트」 또는 브랜드 이름(+ N단지·N차) */
const COMPLEX_NAME = /([가-힣A-Za-z0-9·]{2,16}아파트(?:\s*\d{1,2}\s*(?:단지|차))?|[가-힣A-Za-z0-9]{0,10}(?:자이|래미안|푸르지오|힐스테이트|e편한세상|더샵|아이파크|롯데캐슬|SK뷰|호반베르디움|우미린|데시앙|스위첸|두산위브|하늘채|어울림|꿈에그린|센트레빌|리슈빌|스타힐스|한신더휴|파크리오|베르디움|한라비발디|포레나|해링턴플레이스|리버파크|센트럴파크)(?:\s*\d{1,2}\s*(?:단지|차))?)/;

function complexNameIn(text: string): string | null {
  const m = String(text ?? '').match(COMPLEX_NAME);
  if (!m) return null;
  const name = m[1].replace(/\s+/g, ' ').trim();
  // 「아파트」 한 단어뿐이거나 건물 종류 답(「아파트 방 3개」)은 단지 이름이 아니다
  if (/^(?:신축|구축|일반|우리|저희|현재|새)?아파트/.test(name)) return null;
  return name;
}

/** 고객 말이 「공급/전용」 중 어느 쪽인지만 답한 것인지 — 숫자가 있으면 값으로 읽고, 짧은 답만 믿는다 */
function markAnswerIn(text: string): '공급' | '전용' | null {
  const t = text.replace(/\s+/g, ' ').trim();
  if (/\d/.test(t) || t.length > 24) return null;
  const m = t.match(MARK_ANSWER);
  if (!m) return null;
  // 「전용 주차」「공급 안 돼요」처럼 면적 말이 아닌 것은 뺀다
  if (/주차|안\s*돼|안돼|불가|업체|회사/.test(t)) return null;
  return m[1] as '공급' | '전용';
}

/**
 * 요청서 먼저, 거기 없는 것은 고객이 대화에서 한 말로 채운다(평수·건물·방 수).
 * customerTexts 는 고객이 한 말만, 오래된 것부터.
 */
export function roomFactsFromText(channel: string, requestInfo: string | null | undefined, customerTexts: string[] = []): AiChatbotRoomFacts {
  const text = String(requestInfo ?? '').trim();
  const base: AiChatbotRoomFacts = !text ? { ...EMPTY } : channel === 'miso' || /^\[미소 주문 정보\]/.test(text) ? misoFacts(text) : soomgoFacts(text);
  if (base.pyeong != null) base.pyeongFrom = 'request';
  base.complexName = complexNameIn(text);
  // 고객 말 — 가장 최근 말이 우선
  let chatArea = false;
  for (const raw of [...customerTexts].reverse()) {
    const t = String(raw ?? '');
    if (!t.trim()) continue;
    if (!base.complexName) base.complexName = complexNameIn(t);
    if (!chatArea) {
      // 고객이 대화에서 「공급 34평」「전용 84㎡」처럼 표시를 붙여 말하면 요청서 값보다 그 말이 먼저다(더 최근·더 분명)
      const marked = t.match(MARKED_AREA);
      if (marked) {
        chatArea = true;
        base.areaRaw = t.length <= 80 ? t.trim() : marked[0];
        base.pyeong = pyeongOfAnswer(marked[0]) ?? base.pyeong;
        base.pyeongFrom = 'chat';
      } else if (!base.areaMark) {
        // 「전용이에요」 — 요청서(또는 앞서 말한) 값에 붙여 다시 읽는다
        base.areaMark = markAnswerIn(t);
      }
    }
    if (base.pyeong == null) {
      // 「25평」「84㎡」처럼 단위가 붙은 것만 믿는다(날짜·금액 숫자와 헷갈리지 않게)
      if (/\d\s*(평|㎡|m²|m\^?2|제곱)/i.test(t)) {
        const p = pyeongOfAnswer(t);
        if (p != null) {
          base.pyeong = p;
          base.pyeongFrom = 'chat';
          base.areaRaw = (t.match(/\d+(?:\.\d+)?\s*(?:평|㎡|m²|m\^?2|제곱\s*미터)/i) ?? [t])[0];
        }
      }
    }
    if (!base.propertyType) {
      const b = t.match(/아파트|오피스텔|빌라|다세대|주택|상가|사무실|원룸/);
      if (b) base.propertyType = b[0];
    }
    if (base.roomCount == null) {
      const st = readRoomStructureFromText(t);
      const n = t.match(/방\s*(\d+)\s*개/);
      if (st.rooms != null) {
        base.roomCount = st.rooms;
        base.isOneRoom = base.isOneRoom || st.oneRoom;
      } else if (n) base.roomCount = Number(n[1]);
    }
    if (base.bathroomCount == null) {
      const n = t.match(/화장실\s*(\d+)\s*개/);
      if (n) base.bathroomCount = Number(n[1]);
    }
  }
  if (!base.isOneRoom && base.propertyType && /원룸/.test(base.propertyType)) base.isOneRoom = true;
  if (base.areaMark && base.areaRaw && !/공급|전용|실평수|분양/.test(base.areaRaw)) base.areaRaw = `${base.areaMark} ${base.areaRaw}`;
  return base;
}

function won(n: number): string {
  return `${Math.round(n).toLocaleString('ko-KR')}원`;
}

/** 집 정보를 한 줄로(봇이 「○○ 기준」이라고 말할 때 쓴다) */
export function describeRoomFacts(f: AiChatbotRoomFacts): string {
  const bits = [
    f.pyeong != null ? `${f.pyeong % 1 === 0 ? f.pyeong : f.pyeong.toFixed(1)}평` : '',
    f.propertyType ?? '',
    f.isOneRoom && !/원룸/.test(f.propertyType ?? '') ? '원룸' : '',
    f.roomCount != null && !f.isOneRoom ? `방 ${f.roomCount}` : '',
    f.bathroomCount != null ? `화장실 ${f.bathroomCount}` : '',
    f.balconyCount != null ? `베란다 ${f.balconyCount}` : '',
    f.loft ? '복층' : '',
  ].filter(Boolean);
  return bits.join(' · ');
}

/** 「84A 타입」「46형」처럼 숫자만 있는 아파트 형 표기 → 전용 ㎡로 본다 */
function sqmFromTypeLabel(raw: string): number | null {
  const m = raw.replace(/\s+/g, '').match(/^(\d{2,3})[A-Za-z]?(?:형|타입|type)?$/i);
  if (!m) return null;
  const n = Number(m[1]);
  return n >= 20 && n <= 300 ? n : null;
}

/**
 * CRM 면적 규칙으로 평수를 다시 읽는다 — 아파트 ㎡는 공급평으로, 「84형」은 전용 84㎡로,
 * 단위 없는 숫자가 애매하면 금액을 내지 않고 봇이 확인하게 한다.
 */
async function resolveArea(tenantId: string, brandId: string | null, f: AiChatbotRoomFacts): Promise<void> {
  const raw = (f.areaRaw ?? '').trim();
  if (!raw) return;
  const region = (f.region ?? '').trim();
  // 사례(고객 답 학습)는 동네 + 단지 이름으로 묶는다. 건축물대장은 번지·길이 있거나 「동 + 단지 이름」일 때만 찾는다(동 이름만으로는 아무 건물이나 집힌다)
  const address = region ? [region, f.complexName ?? ''].filter(Boolean).join(' ') : null;
  const ledgerAddress = region && /\d/.test(region) ? region : region && f.complexName ? `${region} ${f.complexName}` : '';
  const ask = (r: string) =>
    resolveTelecrmAreaForTenant({ tenantId, operatingCompanyId: brandId, raw: r, buildingType: f.propertyType, propertyType: f.propertyType, address, ledgerAddress, ledgerMustMention: ledgerAddress && !/\d/.test(region) ? f.complexName : null, roomCount: f.roomCount, bathroomCount: f.bathroomCount, isOneRoom: f.isOneRoom, roomText: f.roomText });
  let r: TelecrmAreaResolveResult;
  try {
    r = await ask(raw);
    if (r.pyeong == null && !r.candidates.length) {
      const sqm = sqmFromTypeLabel(raw);
      if (sqm != null) {
        r = await ask(`${sqm}㎡`);
        if (r.pyeong != null) r = { ...r, reason: `고객이 적은 「${raw}」을 전용 ${sqm}㎡로 보고 ${r.reason}` };
      }
    }
  } catch (e) {
    console.error('[ai-chatbot] area resolve failed', e instanceof Error ? e.message : e);
    return;
  }
  if (r.status === '확정' && r.pyeong != null && r.pyeong > 0) {
    const converted = r.customerValue != null && Math.round(r.customerValue) !== Math.round(r.pyeong);
    f.pyeong = r.pyeong;
    if (converted || f.areaMark) f.areaReason = r.reason;
    // 고객이 「전용/공급」을 답해 확정된 것은 사례로 남긴다 — 같은 동네·같은 값이 또 오면(2건째부터) 묻지 않고 확정
    if (f.areaMark && address && r.customerValue != null) {
      void recordTelecrmAreaCaseOnce({ tenantId, operatingCompanyId: brandId, address, customerValue: r.customerValue, customerMark: null, supplyPyeong: r.pyeong }).catch((e) => console.error('[ai-chatbot] area case save failed', e instanceof Error ? e.message : e));
    }
    // 치환이 확정이면 되묻지 않고 바로 금액 — 대신 근거 한 줄을 금액과 같이 적는다(표마왕 원칙: 바로 주고 고지)
    if (converted || /형|타입/.test(raw)) f.areaNote = `고객이 적은 면적 「${raw}」은 우리 기준으로 공급 ${r.pyeong}평으로 계산했다(${r.reason}). 금액을 바로 안내하되, 같은 답장에 「${raw.replace(/\s+/g, ' ')}은 공급 ${r.pyeong}평 기준으로 계산했어요. 다르면 알려 주세요」처럼 근거를 한 줄 붙인다. 평수가 맞는지 따로 묻지 않는다.`;
    return;
  }
  if (r.candidates.length) {
    // 숨고는 「공급면적(평수)」 칸에 적은 것이라 단위 없는 숫자는 평으로 본다 — 다만 60 이상이면 ㎡일 가능성이 커서 여쭌다
    const asPyeong = r.customerValue != null && r.customerValue < 60 ? r.candidates.find((c) => c.pyeong === r.customerValue) : undefined;
    if (asPyeong && r.reinterpreted !== 'sqm') {
      f.pyeong = asPyeong.pyeong;
      return;
    }
    // 아파트 견적은 공급평 기준(표마왕 원칙) — ㎡ 표시 없이 「25평」「25」처럼 60 미만 숫자로 왔으면 공급 평수로 보고 되묻지 않는다(CRM의 「25~26평은 확인」 띠는 봇에는 쓰지 않음)
    const sqmWritten = /㎡|m²|m\^?2|제곱|평방/i.test(raw);
    if (r.customerValue != null && r.customerValue < 60 && !sqmWritten && r.reinterpreted !== 'sqm') {
      f.pyeong = r.customerValue;
      return;
    }
    f.pyeong = null;
    f.areaReason = `「${raw}」 → ${r.candidates.map((c) => c.label).join(' 또는 ')} — 고객에게 공급·전용 확인 중`;
    f.areaNote = `고객이 적은 면적 「${raw}」은 ${r.candidates.map((c) => `${c.label}`).join(' 또는 ')}일 수 있어 금액을 내지 않았다. 어느 쪽인지 한 번만 여쭌다 — 고르기 쉽게 「적어 주신 ${r.customerValue != null ? r.customerValue : raw}이(가) 공급 평수인지, 전용 면적인지만 알려 주시면 바로 금액 안내드릴게요」처럼 묻고, 그 메시지에는 금액을 넣지 않는다. 고객이 답하면 그 기준으로 바로 금액을 안내한다.`;
    return;
  }
  // 숫자를 못 읽은 글 — 단순 읽기 결과(있다면)도 믿지 않고 여쭙게 한다
  f.pyeong = null;
  f.areaReason = `「${raw}」 → 평수를 읽지 못함 — 고객에게 공급 평수 여쭘`;
  f.areaNote = `고객이 면적 칸에 「${raw}」이라고만 적어 평수를 알 수 없다. 공급 평수를 여쭌다.`;
}

/** 관제 견적 칸용 — 요청서·고객 말을 읽고 CRM 면적 규칙으로 평수까지 정한 집 정보(봇 초안과 같은 조건) */
export async function roomFactsResolved(args: { tenantId: string; brandId: string | null; channel: string; requestInfo: string | null | undefined; customerTexts: string[] }): Promise<AiChatbotRoomFacts> {
  const facts = roomFactsFromText(args.channel, args.requestInfo, args.customerTexts);
  await resolveArea(args.tenantId, args.brandId, facts);
  return facts;
}

export type AiChatbotCrmQuoteResult = {
  facts: AiChatbotRoomFacts;
  quote: TelecrmAiQuote | null;
  /** 봇 지침에 붙일 글 */
  note: string;
};

/** 금액을 못 낸 이유를 봇 지침으로 — 무엇을 여쭤야 하는지 */
function askNote(f: AiChatbotRoomFacts): string {
  const missing = [
    f.pyeong == null ? '공급 평수' : '',
    !f.propertyType ? '건물 종류(아파트·빌라·오피스텔 등)' : '',
    f.roomCount == null && !f.isOneRoom ? '방 개수' : '',
    f.bathroomCount == null ? '화장실 개수' : '',
  ].filter(Boolean);
  return [
    '## 우리 기준 견적',
    `- 아직 금액을 계산하지 못했다 — ${f.pyeong == null ? '평수를 요청서에서도 대화에서도 읽지 못했다' : '집 정보가 모자라다'}.`,
    `- 고객에게 ${missing.join('·')}를 한 번에 여쭌다. 이미 말한 것은 다시 묻지 않는다. 평수를 모르는 동안은 금액을 지어내지 않는다.`,
  ].join('\n');
}

/**
 * 방의 요청서·고객 말로 텔레CRM AI 견적을 내고, 봇 지침 글로 만든다.
 * 계산에 실패해도 초안은 써야 하므로 예외를 밖으로 내지 않는다.
 */
export async function crmQuoteForRoom(args: {
  tenantId: string;
  brandId: string;
  channel: string;
  requestInfo: string | null | undefined;
  /** 고객이 한 말(오래된 것부터) — 요청서에 없는 평수·구조를 여기서 찾는다 */
  customerTexts: string[];
}): Promise<AiChatbotCrmQuoteResult> {
  const facts = roomFactsFromText(args.channel, args.requestInfo, args.customerTexts);
  await resolveArea(args.tenantId, args.brandId, facts);
  if (facts.pyeong == null) return { facts, quote: null, note: [askNote(facts), facts.areaNote ? `- ${facts.areaNote}` : ''].filter(Boolean).join('\n') };
  let quote: TelecrmAiQuote | null = null;
  try {
    quote = await predictTelecrmAiQuote(args.tenantId, {
      operatingCompanyId: args.brandId,
      areaPyeong: facts.pyeong,
      propertyType: facts.propertyType,
      isOneRoom: facts.isOneRoom,
      roomCount: facts.roomCount,
      bathroomCount: facts.bathroomCount,
      balconyCount: facts.balconyCount,
      oneRoomLoft: facts.loft,
      memoText: [String(args.requestInfo ?? ''), ...args.customerTexts.slice(-6)].filter(Boolean).join('\n'),
      address: facts.region,
    });
  } catch (e) {
    console.error('[ai-chatbot] crm quote failed', e instanceof Error ? e.message : e);
  }
  if (!quote || !(quote.amountWon > 0)) {
    return {
      facts,
      quote: null,
      note: [
        '## 우리 기준 견적',
        `- 집 정보(${describeRoomFacts(facts)})는 읽었지만 이 구조는 배운 예약이 없어 금액을 계산하지 못했다.`,
        '- 금액은 설정의 견적 기준·계산 메모대로 안내하고, 「말씀해 주신 내용 기준이라 현장 상황에 따라 달라질 수 있어요」를 꼭 붙인다.',
      ].join('\n'),
    };
  }
  const parts = (quote.parts ?? []).filter((p) => p.label && p.amountWon !== 0);
  const partLines = parts.length > 1 ? parts.map((p) => (/\d원/.test(p.label) ? `  · ${p.label}` : `  · ${p.label}: ${p.amountWon > 0 && !/기본|기준/.test(p.label) ? '+' : ''}${won(p.amountWon)}`)) : [];
  const loftLine = quote.loft && quote.loft.amountWon > 0 ? `- 복층 추가 ${won(quote.loft.amountWon)}이 위 금액에 포함되어 있다.` : '';
  const where = facts.pyeongFrom === 'chat' ? '고객이 대화에서 말한 평수' : '요청서에 적힌 평수';
  const note = [
    '## 우리 기준 견적 (실제 예약 기록으로 계산한 금액 — 이 금액이 먼저다)',
    `- 기준: ${describeRoomFacts(facts)} (${where})`,
    `- 기본 청소 견적가: ${won(quote.amountWon)}`,
    ...partLines,
    loftLine,
    facts.areaNote ? `- ${facts.areaNote} 면적 환산은 여기 적힌 평수를 따른다(응대 규칙의 ㎡÷3.3058 환산이나 「평수가 있으면 바로 금액 안내」보다 이 항목이 먼저다).` : '',
    '- 견적가를 말할 때 이 금액을 그대로 쓴다. 설정의 「계산할 때 지킬 것」 메모(평수×금액, 지역 비율)로 다시 계산하지 않는다 — 지역 추가가 있다면 이 금액에 이미 들어 있다.',
    '- 대화에 우리가 먼저 보낸 견적서가 있으면 그 「정상가」가 이 금액과 같아야 정상이다. 견적서의 「만점후기 작성 시 ○○만 원」「리뷰 시 ○○만 원」처럼 페이백을 뺀 금액은 견적가가 아니다 — 그 금액을 견적가로 말하지 않는다. 다르게 적힌 금액이 있으면 위 금액을 따른다.',
    '- 추가 요금표(곰팡이·가전 등)는 이 금액 위에 따로 더한다. 페이백·예약금·잔금은 규칙대로.',
    `- 「${describeRoomFacts(facts).split(' · ').slice(0, 2).join(' ')} 기준」이라고 밝히고, 고객이 말한 평수·구조와 실제가 다르면 금액이 달라질 수 있다고 알린다.`,
  ]
    .filter(Boolean)
    .join('\n');
  return { facts, quote, note };
}
