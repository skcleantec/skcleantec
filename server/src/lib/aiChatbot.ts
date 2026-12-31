/** shared/aiChatbot.ts 와 같은 내용 — 서버는 shared 를 바로 못 읽어 따로 둔다 */
/**
 * AI 상담봇 「청소비서」 — 설정·학습 자료 모양.
 * 설정은 업체 공용(tenant.config.aiChatbot), 브랜드별로 따로 켠다. 관리자만 바꾼다.
 */
export const AI_CHATBOT_STAGES = ['off', 'draft', 'partial', 'full'] as const;
export type AiChatbotStage = (typeof AI_CHATBOT_STAGES)[number];
export const AI_CHATBOT_STAGE_LABEL: Record<AiChatbotStage, string> = {
  off: '꺼짐',
  draft: '1단계 · 초안만 (사람이 눌러야 보냄)',
  partial: '2단계 · 쉬운 답만 자동',
  full: '3단계 · 24시간 자동',
};

export const AI_CHATBOT_DEFAULT_MODEL = 'claude-sonnet-5-5';

export const AI_CHATBOT_DEFAULT_DISCLOSURE =
  '안녕하세요, AI 상담도우미 청소비서가 상담을 도와드리고 있어요. 관리자도 같이 내용을 보고 있으니 편하게 말씀해 주세요 😊';

/** 근무 때 봇이 일하는 단계 (끄기는 「쉼」으로 표현) */
export const AI_CHATBOT_WORK_STAGES = ['draft', 'partial', 'full'] as const;
export type AiChatbotWorkStage = (typeof AI_CHATBOT_WORK_STAGES)[number];
export const AI_CHATBOT_WORK_STAGE_SHORT: Record<AiChatbotWorkStage, string> = { draft: '초안만', partial: '쉬운 질문만', full: '자동' };

/** 하루 근무 — on=false 면 쉼 */
export type AiChatbotDayPlan = { on: boolean; from: string; to: string; stage: AiChatbotWorkStage; memo?: string };

export const AI_CHATBOT_TONES = ['neat', 'warm', 'lively'] as const;
export type AiChatbotTone = (typeof AI_CHATBOT_TONES)[number];
export const AI_CHATBOT_TONE_LABEL: Record<AiChatbotTone, string> = { neat: '깔끔하게', warm: '다정하게', lively: '활기차게' };

export const AI_CHATBOT_RULE_KINDS = ['quote', 'handoff', 'forbid'] as const;
export type AiChatbotRuleKind = (typeof AI_CHATBOT_RULE_KINDS)[number];
export const AI_CHATBOT_RULE_KIND_LABEL: Record<AiChatbotRuleKind, string> = { quote: '견적 규칙', handoff: '사람에게 넘기기', forbid: '하면 안 되는 말' };
export type AiChatbotRule = { id: string; kind: AiChatbotRuleKind; title: string; body: string; on: boolean; /** 끌 수 없는 규칙 */ locked?: boolean };

/** 시·도 (받는 지역 고르기) */
export const AI_CHATBOT_SIDO = ['서울', '경기', '인천', '강원', '충북', '충남', '대전', '세종', '전북', '전남', '광주', '경북', '경남', '대구', '울산', '부산', '제주'] as const;

export const AI_CHATBOT_DEFAULT_AFTER_HOURS = '지금은 상담 시간이 아니에요. 내일 오전에 바로 답드릴게요 🙏';

/** 처음부터 들어 있는 규칙 — 표마왕이 정한 원칙 + 숨고 약관상 꼭 지킬 것 */
export const AI_CHATBOT_DEFAULT_RULES: AiChatbotRule[] = [
  { id: 'q-area', kind: 'quote', title: '평수는 요청서에 있으면 묻지 않고 바로 간단 견적 주기', body: '요청서나 대화에 평수가 있으면 다시 묻지 않는다. 그 평수를 공급평수로 보고 「○○평 기준」이라고 밝히며 견적 기준의 금액을 바로 안내하고, 「공급평수 기준 금액이라 실제 공급평수가 다르면 금액이 달라질 수 있어요」라고 꼭 알린다. 평수를 어디에서도 알 수 없을 때만 평수를 여쭌다.', on: true },
  { id: 'q-extras', kind: 'quote', title: '간단 견적과 함께 추가 요금이 생길 만한 것을 한 번에 미리 여쭙기', body: '처음 금액을 안내할 때 같은 답장에서 추가 요금이 생길 수 있는 사항을 한 번에 모아 여쭌다: 심한 곰팡이나 시트지·스티커 제거가 있는지, 리모델링(인테리어)을 했다면 준공 청소는 받으셨는지, 공사 분진이 남아 있는지. 「당일에 별도 추가 요금이 생기지 않도록 미리 확인드리는 거예요」라고 이유를 꼭 말한다. 고객이 이미 답한 항목은 다시 묻지 않고, 같은 질문을 되풀이하지 않는다.', on: true },
  { id: 'q-nofake', kind: 'quote', title: '할인·마감 임박을 지어내지 않기', body: '견적 기준에 없는 할인이나 「오늘만」 같은 말은 하지 않는다.', on: true, locked: true },
  { id: 'h-nego', kind: 'handoff', title: '가격을 깎아 달라고 하면 사람에게', body: '금액 조율은 답하지 않고 「담당자가 바로 확인해 드릴게요」라고 한 뒤 텔레그램으로 알린다.', on: true },
  { id: 'h-angry', kind: 'handoff', title: '화가 났거나 불만이면 바로 사람에게', body: '사과 한마디만 하고 더 설명하지 않는다. 텔레그램에 「급함」으로 알린다.', on: true },
  { id: 'f-human', kind: 'forbid', title: '사람인 척하지 않기', body: '「사람이세요?」라고 물으면 AI 상담도우미라고 답한다.', on: true, locked: true },
  { id: 'f-repeat', kind: 'forbid', title: '같은 문장을 되풀이해 보내지 않기', body: '고객 메시지에만 답하고, 똑같은 문장을 여러 번 보내지 않는다.', on: true, locked: true },
];

/** 정해진 서식 — 봇이 고쳐 쓰지 않고 그대로 보내는 글 (견적 안내·예약금 입금 방법·발주서 안내 등) */
export type AiChatbotForm = { id: string; name: string; /** 언제 보내는지 (봇이 읽고 판단) */ when: string; /** 보낼 글. 한 줄에 --- 만 쓰면 거기서 메시지를 나눈다 */ body: string; on: boolean };

/** 견적 금액표 한 줄 (예: 「공급 35평 아파트」 350,000원) */
export type AiChatbotPriceRow = { id: string; label: string; price: number };
/** 추가 요금을 받는 방식 — fixed 정해진 금액 · unit 개수·평수마다 · range 범위(현장에서 확정) · site 금액 없이 현장 확인 */
export const AI_CHATBOT_EXTRA_MODES = ['fixed', 'unit', 'range', 'site'] as const;
export type AiChatbotExtraMode = (typeof AI_CHATBOT_EXTRA_MODES)[number];
export const AI_CHATBOT_EXTRA_MODE_LABEL: Record<AiChatbotExtraMode, string> = { fixed: '정해진 금액', unit: '개수·평수마다', range: '범위로 안내', site: '현장 확인 후' };
/**
 * 이런 때는 얼마를 더한다(빼려면 음수).
 * mode 가 없으면 fixed. unit: amount 는 단위(unit)마다의 금액. range: amount~max. site: 금액을 말하지 않는다.
 * ask: 견적을 안내한 뒤 봇이 먼저 여쭙는 항목. note: 안내할 때 덧붙일 말. group: 화면에서 묶어 보이는 이름.
 */
export type AiChatbotExtra = { id: string; when: string; amount: number; on: boolean; mode?: AiChatbotExtraMode; max?: number; unit?: string; ask?: boolean; note?: string; group?: string };
/** 추가 요금 한 줄을 금액 글로 — 「+30,000원」「장당 +10,000원」「+100,000~150,000원」「현장 확인 후」 */
export function aiChatbotExtraAmountText(x: AiChatbotExtra): string {
  const w = (n: number) => `${Math.abs(n).toLocaleString('ko-KR')}원`;
  const sign = x.amount >= 0 ? '+' : '−';
  const mode = x.mode ?? 'fixed';
  if (mode === 'site') return '현장 확인 후';
  if (mode === 'range') return `${sign}${Math.abs(x.amount).toLocaleString('ko-KR')}~${w(x.max ?? x.amount)}`;
  if (mode === 'unit') return `${x.unit || '개'}당 ${sign}${w(x.amount)}`;
  return `${sign}${w(x.amount)}`;
}
export type AiChatbotPricing = {
  /** 리뷰 페이백 금액(0 이면 안내하지 않음)과 조건 */
  payback: number;
  paybackWhen: string;
  rows: AiChatbotPriceRow[];
  extras: AiChatbotExtra[];
  /** 계산할 때 지킬 것(자유롭게) */
  memo: string;
};
/** 그 날짜 예약 받기 — closed 마감, limited 조건에 맞는 집만 */
export type AiChatbotBooking = { state: 'closed' | 'limited'; condition: string };
/** 관리자가 말로 가르친 것 */
export type AiChatbotNote = { id: string; text: string };

export type AiChatbotBrandSettings = {
  stage: AiChatbotStage;
  /** 고객 방마다 봇이 처음 답할 때 한 번 붙이는 안내 */
  disclosure: string;
  /** 위 안내를 채팅으로 보낼지 (끄면 채팅으로는 알리지 않는다 — 사람인 척하지 않는 규칙은 그대로) */
  disclosureOn: boolean;
  forms: AiChatbotForm[];
  /** 평수(공급면적)를 다시 확인한 뒤 AI 견적 금액을 말해도 되는지 */
  quoteAllowed: boolean;
  /** 사람 속도 — 읽고 답하기까지 기다리는 시간(초) */
  replyDelayMinSec: number;
  replyDelayMaxSec: number;
  tone: AiChatbotTone;
  /** 답 길이 */
  replyLength: 'short' | 'detail';
  /** 매주 기본 근무 — 0 일요일 … 6 토요일 */
  weekly: AiChatbotDayPlan[];
  /** 날짜별로 따로 정한 근무 (YYYY-MM-DD) */
  dates: Record<string, AiChatbotDayPlan>;
  /** 응대 채널 */
  channels: { soomgo: boolean; miso: boolean };
  /** 받는 시·도 / 받지 않는 곳(시·군·구 이름) */
  regions: { allow: string[]; deny: string[] };
  rules: AiChatbotRule[];
  /** 기본 규칙 묶음 번호 — 나중에 생긴 기본 규칙을 예전 저장분에 한 번만 넣어 주려고 */
  rulesVer?: number;
  /** 근무 시간 밖 안내 */
  afterHours: { on: boolean; text: string };
  /** 텔레그램 알림 */
  notify: { onDraft: boolean; onHandoff: boolean; onStop: boolean };
  /** 고객 「접속 중」 활용 — nudgeOnline: 답 없는 고객 재문의는 접속 중일 때만 · tellBot: 지침에 「지금 접속 중」 한 줄 */
  presence: { nudgeOnline: boolean; tellBot: boolean };
  /** 마케터 통화 가능 시간(HH:MM) — 이 안이면 통화 요청을 바로 마케터에게 전달, 밖이면 연락처·편한 시간을 받아 둔다 */
  callHours: { from: string; to: string };
  /** 견적 금액·페이백·추가 금액 */
  pricing: AiChatbotPricing;
  /** 날짜별 예약 받기 (YYYY-MM-DD) — 없는 날은 평소대로 받는다 */
  booking: Record<string, AiChatbotBooking>;
  /** 말로 가르친 것 */
  notes: AiChatbotNote[];
  /** 다른 브랜드 설정 따라가기 — 그 브랜드 id. 요금·규칙·근무·말투 등은 그 브랜드 것을 쓰고, 단계·채널·알림·첫 안내·견적 문구만 이 브랜드 것 */
  follow?: string;
};

export type AiChatbotSettings = {
  /** 브랜드(운영 업체 id) → 설정 */
  brands: Record<string, AiChatbotBrandSettings>;
  /** 「봇 모두 멈추기」 — 켜져 있으면 어느 브랜드도 답하지 않는다 */
  paused: boolean;  /** 답을 쓰는 AI 모델 이름 (모델 비교로 고른다) */
  model: string;
};

function defaultWeekly(): AiChatbotDayPlan[] {
  return [0, 1, 2, 3, 4, 5, 6].map((d) => ({ on: d !== 0, from: d === 6 ? '10:00' : '09:00', to: d === 6 ? '18:00' : '22:00', stage: 'draft' as AiChatbotWorkStage }));
}

export const DEFAULT_AI_CHATBOT_BRAND: AiChatbotBrandSettings = {
  stage: 'off',
  disclosure: AI_CHATBOT_DEFAULT_DISCLOSURE,
  disclosureOn: false,
  forms: [],
  quoteAllowed: true,
  replyDelayMinSec: 3,
  replyDelayMaxSec: 15,
  tone: 'warm',
  replyLength: 'short',
  weekly: defaultWeekly(),
  dates: {},
  channels: { soomgo: true, miso: false },
  regions: { allow: ['서울', '경기', '인천'], deny: [] },
  rules: AI_CHATBOT_DEFAULT_RULES,
  afterHours: { on: true, text: AI_CHATBOT_DEFAULT_AFTER_HOURS },
  notify: { onDraft: true, onHandoff: true, onStop: true },
  presence: { nudgeOnline: false, tellBot: false },
  callHours: { from: '09:00', to: '18:00' },
  pricing: { payback: 0, paybackWhen: '', rows: [], extras: [], memo: '' },
  booking: {},
  notes: [],
};

function clampInt(v: unknown, min: number, max: number, fallback: number): number {
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, Math.round(n))) : fallback;
}
function obj(v: unknown): Record<string, unknown> {
  return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
}
function hhmm(v: unknown, fallback: string): string {
  const m = typeof v === 'string' ? v.trim().match(/^(\d{1,2}):(\d{2})$/) : null;
  if (!m) return fallback;
  const h = Number(m[1]);
  const mi = Number(m[2]);
  if (h > 24 || mi > 59 || (h === 24 && mi > 0)) return fallback;
  return `${String(h).padStart(2, '0')}:${String(mi).padStart(2, '0')}`;
}
function text(v: unknown, max: number, fallback = ''): string {
  return typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : fallback;
}

export function sanitizeAiChatbotDayPlan(raw: unknown, fallback: AiChatbotDayPlan): AiChatbotDayPlan {
  const o = obj(raw);
  const from = hhmm(o.from, fallback.from);
  let to = hhmm(o.to, fallback.to);
  if (to <= from) to = fallback.to > from ? fallback.to : '24:00';
  const stage = (AI_CHATBOT_WORK_STAGES as readonly string[]).includes(String(o.stage)) ? (o.stage as AiChatbotWorkStage) : fallback.stage;
  const memo = text(o.memo, 60);
  return { on: typeof o.on === 'boolean' ? o.on : fallback.on, from, to, stage, ...(memo ? { memo } : {}) };
}

function sanitizeRules(raw: unknown): AiChatbotRule[] {
  if (!Array.isArray(raw)) return AI_CHATBOT_DEFAULT_RULES.map((r) => ({ ...r }));
  const out: AiChatbotRule[] = [];
  const seen = new Set<string>();
  for (const item of raw.slice(0, 60)) {
    const o = obj(item);
    const id = text(o.id, 40).replace(/[^A-Za-z0-9_-]/g, '');
    const kind = (AI_CHATBOT_RULE_KINDS as readonly string[]).includes(String(o.kind)) ? (o.kind as AiChatbotRuleKind) : null;
    const title = text(o.title, 80);
    const body = text(o.body, 600);
    // 없앤 규칙(예약금을 업체 계좌로 받고 전화번호를 주고받으므로) — 저장돼 있어도 버린다
    if (id === 'f-offplatform') continue;
    if (!id || !kind || !title || seen.has(id)) continue;
    seen.add(id);
    const base = AI_CHATBOT_DEFAULT_RULES.find((r) => r.id === id);
    const locked = Boolean(base?.locked);
    // 예전 기본 문구(평수를 한 번 더 묻기)로 저장돼 있으면 새 기본 문구로 바꾼다 — 직접 고친 문구는 그대로 둔다
    if (id === 'q-area' && base && (body.startsWith('고객이 평수를 말해도 공급면적(공급평수)이 맞는지 한 번 더 묻고') || body.startsWith('고객이 평수를 말하면 공급평수가 맞는지 되묻지 않는다. 그 평수를 공급평수로 보고 견적 기준의 금액을 바로 안내하면서'))) {
      out.push({ ...base, on: o.on !== false });
      continue;
    }
    // 끌 수 없는 규칙은 내용도 기본 그대로 둔다
    out.push(locked && base ? { ...base } : { id, kind, title, body, on: o.on !== false });
  }
  // 끌 수 없는 규칙이 빠져 있으면 다시 넣는다
  for (const r of AI_CHATBOT_DEFAULT_RULES) if (r.locked && !seen.has(r.id)) out.push({ ...r });
  return out;
}

/** 지금 기본 규칙 묶음 번호 — 2: 「추가 요금 미리 여쭙기」(q-extras) */
export const AI_CHATBOT_RULES_VER = 2;
function rulesWithNewDefaults(rules: AiChatbotRule[], ver: number): { rules: AiChatbotRule[]; rulesVer: number } {
  if (ver < 2 && !rules.some((r) => r.id === 'q-extras')) {
    const add = AI_CHATBOT_DEFAULT_RULES.find((r) => r.id === 'q-extras');
    const at = rules.findIndex((r) => r.id === 'q-area');
    if (add) rules = at >= 0 ? [...rules.slice(0, at + 1), { ...add }, ...rules.slice(at + 1)] : [{ ...add }, ...rules];
  }
  return { rules, rulesVer: AI_CHATBOT_RULES_VER };
}

function sanitizeForms(raw: unknown): AiChatbotForm[] {
  if (!Array.isArray(raw)) return [];
  const out: AiChatbotForm[] = [];
  const seen = new Set<string>();
  for (const item of raw.slice(0, 30)) {
    const o = obj(item);
    const id = text(o.id, 40).replace(/[^A-Za-z0-9_-]/g, '');
    // 이름에 대괄호·줄바꿈이 있으면 봇이 서식을 가리키는 표시와 헷갈린다
    const name = text(o.name, 40).replace(/[\[\]\n]/g, ' ').trim();
    const body = typeof o.body === 'string' ? o.body.replace(/\r\n/g, '\n').trim().slice(0, 3000) : '';
    if (!id || !name || !body || seen.has(id) || out.some((f) => f.name === name)) continue;
    seen.add(id);
    out.push({ id, name, when: text(o.when, 200), body, on: o.on !== false });
  }
  return out;
}

/** 서식 글을 보낼 메시지들로 나눈다 (--- 줄 기준) */
export function splitAiChatbotFormBody(body: string): string[] {
  return body
    .split(/\n\s*---+\s*\n/)
    .map((x) => x.trim())
    .filter(Boolean)
    .slice(0, 6);
}

function cleanId(v: unknown): string {
  return text(v, 40).replace(/[^A-Za-z0-9_-]/g, '');
}
export function sanitizeAiChatbotPricing(raw: unknown): AiChatbotPricing {
  const o = obj(raw);
  const rows: AiChatbotPriceRow[] = [];
  for (const item of (Array.isArray(o.rows) ? o.rows : []).slice(0, 80)) {
    const r = obj(item);
    const id = cleanId(r.id);
    const label = text(r.label, 60);
    if (!id || !label || rows.some((x) => x.id === id || x.label === label)) continue;
    rows.push({ id, label, price: clampInt(r.price, 0, 100_000_000, 0) });
  }
  const extras: AiChatbotExtra[] = [];
  for (const item of (Array.isArray(o.extras) ? o.extras : []).slice(0, 150)) {
    const r = obj(item);
    const id = cleanId(r.id);
    const when = text(r.when, 200);
    if (!id || !when || extras.some((x) => x.id === id)) continue;
    const mode = (AI_CHATBOT_EXTRA_MODES as readonly string[]).includes(String(r.mode)) ? (r.mode as AiChatbotExtraMode) : 'fixed';
    const amount = mode === 'site' ? 0 : clampInt(r.amount, -100_000_000, 100_000_000, 0);
    const unit = text(r.unit, 10);
    const note = text(r.note, 200);
    const group = text(r.group, 30);
    extras.push({
      id,
      when,
      amount,
      on: r.on !== false,
      ...(mode !== 'fixed' ? { mode } : {}),
      ...(mode === 'range' ? { max: Math.max(amount, clampInt(r.max, 0, 100_000_000, amount)) } : {}),
      ...(mode === 'unit' ? { unit: unit || '개' } : {}),
      ...(r.ask === true ? { ask: true } : {}),
      ...(note ? { note } : {}),
      ...(group ? { group } : {}),
    });
  }
  return { payback: clampInt(o.payback, 0, 10_000_000, 0), paybackWhen: text(o.paybackWhen, 200), rows, extras, memo: typeof o.memo === 'string' ? o.memo.trim().slice(0, 2000) : '' };
}
function sanitizeBooking(raw: unknown): Record<string, AiChatbotBooking> {
  const out: Record<string, AiChatbotBooking> = {};
  for (const [k, v] of Object.entries(obj(raw)).slice(0, 400)) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(k)) continue;
    const o = obj(v);
    const condition = text(o.condition, 200);
    if (o.state === 'closed') out[k] = { state: 'closed', condition };
    else if (o.state === 'limited' && condition) out[k] = { state: 'limited', condition };
  }
  return out;
}
function sanitizeNotes(raw: unknown): AiChatbotNote[] {
  const out: AiChatbotNote[] = [];
  for (const item of (Array.isArray(raw) ? raw : []).slice(0, 100)) {
    const o = obj(item);
    const id = cleanId(o.id);
    const t = typeof o.text === 'string' ? o.text.trim().slice(0, 600) : '';
    if (!id || !t || out.some((x) => x.id === id)) continue;
    out.push({ id, text: t });
  }
  return out;
}

export function sanitizeAiChatbotBrand(raw: unknown): AiChatbotBrandSettings {
  const o = obj(raw);
  const D = DEFAULT_AI_CHATBOT_BRAND;
  const stage = (AI_CHATBOT_STAGES as readonly string[]).includes(String(o.stage)) ? (o.stage as AiChatbotStage) : 'off';
  const disclosure = text(o.disclosure, 300, AI_CHATBOT_DEFAULT_DISCLOSURE);
  const min = clampInt(o.replyDelayMinSec, 1, 120, 3);
  const max = Math.max(min, clampInt(o.replyDelayMaxSec, 1, 300, 15));
  const weeklyRaw = Array.isArray(o.weekly) ? o.weekly : [];
  const weekly = D.weekly.map((d, i) => sanitizeAiChatbotDayPlan(weeklyRaw[i], d));
  const dates: Record<string, AiChatbotDayPlan> = {};
  for (const [k, v] of Object.entries(obj(o.dates)).slice(0, 400)) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(k)) continue;
    const dow = new Date(`${k}T00:00:00Z`).getUTCDay();
    if (Number.isNaN(dow)) continue;
    dates[k] = sanitizeAiChatbotDayPlan(v, weekly[dow]);
  }
  const ch = obj(o.channels);
  const rg = obj(o.regions);
  const allow = Array.isArray(rg.allow) ? (AI_CHATBOT_SIDO as readonly string[]).filter((s) => (rg.allow as unknown[]).includes(s)) : [...D.regions.allow];
  const deny = Array.isArray(rg.deny) ? [...new Set((rg.deny as unknown[]).map((x) => text(x, 20)).filter(Boolean))].slice(0, 60) : [];
  const ah = obj(o.afterHours);
  const nt = obj(o.notify);
  const pr = obj(o.presence);
  const chh = obj(o.callHours);
  const hm = (v: unknown, d: string) => (typeof v === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(v) ? v : d);
  return {
    stage,
    disclosure,
    disclosureOn: o.disclosureOn === true,
    forms: sanitizeForms(o.forms),
    quoteAllowed: o.quoteAllowed !== false,
    replyDelayMinSec: min,
    replyDelayMaxSec: max,
    tone: (AI_CHATBOT_TONES as readonly string[]).includes(String(o.tone)) ? (o.tone as AiChatbotTone) : D.tone,
    replyLength: o.replyLength === 'detail' ? 'detail' : 'short',
    weekly,
    dates,
    channels: { soomgo: ch.soomgo !== false, miso: ch.miso === true },
    regions: { allow, deny },
    ...rulesWithNewDefaults(sanitizeRules(o.rules), Array.isArray(o.rules) ? clampInt(o.rulesVer, 1, 99, 1) : AI_CHATBOT_RULES_VER),
    afterHours: { on: ah.on !== false, text: text(ah.text, 200, AI_CHATBOT_DEFAULT_AFTER_HOURS) },
    notify: { onDraft: nt.onDraft !== false, onHandoff: nt.onHandoff !== false, onStop: nt.onStop !== false },
    presence: { nudgeOnline: pr.nudgeOnline === true, tellBot: pr.tellBot === true },
    callHours: { from: hm(chh.from, '09:00'), to: hm(chh.to, '18:00') },
    pricing: sanitizeAiChatbotPricing(o.pricing),
    booking: sanitizeBooking(o.booking),
    notes: sanitizeNotes(o.notes),
    ...(typeof o.follow === 'string' && /^[0-9a-f-]{8,40}$/i.test(o.follow) ? { follow: o.follow } : {}),
  };
}

/** 따라가기를 켜도 이 브랜드 것으로 두는 항목 (나머지는 따라가는 브랜드 것) */
export const AI_CHATBOT_FOLLOW_OWN_KEYS = ['stage', 'channels', 'notify', 'disclosure', 'disclosureOn', 'forms', 'follow'] as const;
type OwnKey = (typeof AI_CHATBOT_FOLLOW_OWN_KEYS)[number];
function followTarget(settings: AiChatbotSettings, brandId: string): string | null {
  const f = settings.brands[brandId]?.follow;
  return f && f !== brandId && settings.brands[f] ? f : null;
}
/** 봇이 실제로 쓰는 브랜드 설정 — 따라가기를 켰으면 따라가는 브랜드 설정에 이 브랜드의 단계·채널·알림·안내·문구를 얹는다 */
export function aiChatbotBrandFor(settings: AiChatbotSettings, brandId: string): AiChatbotBrandSettings {
  const own = settings.brands[brandId] ?? DEFAULT_AI_CHATBOT_BRAND;
  const target = followTarget(settings, brandId);
  if (!target) return own;
  const base = settings.brands[target]!;
  const out = { ...base } as AiChatbotBrandSettings;
  for (const k of AI_CHATBOT_FOLLOW_OWN_KEYS) (out as Record<OwnKey, unknown>)[k] = own[k];
  if (!own.follow) delete out.follow;
  return out;
}
/** 따라가기 중인 브랜드 화면에서 고친 설정 저장 — 이 브랜드 몫은 이 브랜드에, 나머지는 따라가는 브랜드에 저장한다 */
export function aiChatbotSaveBrandFollowing(settings: AiChatbotSettings, brandId: string, next: AiChatbotBrandSettings): AiChatbotSettings {
  const target = next.follow && next.follow !== brandId && settings.brands[next.follow] ? next.follow : null;
  if (!target) return { ...settings, brands: { ...settings.brands, [brandId]: next } };
  const own = { ...(settings.brands[brandId] ?? DEFAULT_AI_CHATBOT_BRAND) } as AiChatbotBrandSettings;
  for (const k of AI_CHATBOT_FOLLOW_OWN_KEYS) (own as Record<OwnKey, unknown>)[k] = next[k];
  const shared = { ...next } as AiChatbotBrandSettings;
  for (const k of AI_CHATBOT_FOLLOW_OWN_KEYS) (shared as Record<OwnKey, unknown>)[k] = settings.brands[target]![k];
  if (!settings.brands[target]!.follow) delete shared.follow;
  return { ...settings, brands: { ...settings.brands, [brandId]: own, [target]: shared } };
}
/** 말로 가르친 것·규칙 적용 등 공통 설정을 바꿀 브랜드 — 따라가기 중이면 따라가는 브랜드 */
export function aiChatbotSharedBrandId(settings: AiChatbotSettings, brandId: string): string {
  return followTarget(settings, brandId) ?? brandId;
}

export function sanitizeAiChatbotSettings(raw: unknown): AiChatbotSettings {
  const o = obj(raw);
  const brands: Record<string, AiChatbotBrandSettings> = {};
  for (const [id, v] of Object.entries(obj(o.brands)).slice(0, 50)) {
    if (/^[0-9a-f-]{8,40}$/i.test(id)) brands[id] = sanitizeAiChatbotBrand(v);
  }
  const model = typeof o.model === 'string' && /^[A-Za-z0-9._:-]{2,80}$/.test(o.model.trim()) ? o.model.trim() : AI_CHATBOT_DEFAULT_MODEL;
  return { brands, paused: o.paused === true, model };
}

/** 그 날짜의 근무 — 따로 정한 날이면 그것, 아니면 요일 기본 */
export function aiChatbotPlanForDate(b: AiChatbotBrandSettings, ymd: string): { plan: AiChatbotDayPlan; custom: boolean } {
  const custom = b.dates[ymd];
  if (custom) return { plan: custom, custom: true };
  const dow = new Date(`${ymd}T00:00:00Z`).getUTCDay();
  return { plan: b.weekly[Number.isNaN(dow) ? 0 : dow], custom: false };
}

/** 지금(한국 시간) 봇이 일하는지 — 꺼짐·멈춤·쉼·시간 밖이면 null, 일하면 그 단계 */
export function aiChatbotActiveStage(settings: AiChatbotSettings, brandId: string, now: Date = new Date()): AiChatbotWorkStage | null {
  const b = settings.brands[brandId] ? aiChatbotBrandFor(settings, brandId) : undefined;
  if (!b || settings.paused || b.stage === 'off') return null;
  const kst = new Date(now.getTime() + 9 * 3600 * 1000);
  const ymd = kst.toISOString().slice(0, 10);
  const hm = kst.toISOString().slice(11, 16);
  const { plan } = aiChatbotPlanForDate(b, ymd);
  if (!plan.on || hm < plan.from || hm >= plan.to) return null;
  // 브랜드 전체 단계가 그날 단계보다 낮으면 낮은 쪽을 따른다 (전체가 「초안만」이면 달력이 「자동」이어도 초안만)
  const order: AiChatbotWorkStage[] = ['draft', 'partial', 'full'];
  const cap = order.indexOf(b.stage as AiChatbotWorkStage);
  return order[Math.min(cap, order.indexOf(plan.stage))];
}

/** 말로 가르치기 — AI 가 내놓는 「이렇게 바꿀게요」 한 건 */
export type AiChatbotChange =
  | { op: 'rule_add'; kind: AiChatbotRuleKind; title: string; body: string; /** 다른 브랜드와 같은 id 로 넣을 때(함께 적용) */ id?: string; on?: boolean }
  | { op: 'rule_update'; id: string; title?: string; body?: string; on?: boolean }
  | { op: 'rule_remove'; id: string }
  | { op: 'payback_set'; amount: number; when?: string }
  | { op: 'price_set'; label: string; price: number }
  | { op: 'price_remove'; label: string }
  | { op: 'extra_add'; when: string; amount: number; mode?: AiChatbotExtraMode; max?: number; unit?: string; ask?: boolean; note?: string }
  /** 있는 추가 금액 줄 고치기 — 적은 것만 바뀌고 나머지(먼저 여쭙기·메모·묶음)는 그대로 둔다 */
  | { op: 'extra_update'; id: string; when?: string; amount?: number; mode?: AiChatbotExtraMode; max?: number; unit?: string; ask?: boolean; note?: string; on?: boolean }
  | { op: 'extra_remove'; id: string }
  | { op: 'pricing_memo'; text: string }
  | { op: 'booking_set'; ymd: string; state: 'open' | 'closed' | 'limited'; condition?: string }
  | { op: 'note_add'; text: string }
  | { op: 'note_remove'; id: string }
  /** 면적(전용·공급) 해석 규칙 — 봇 설정이 아니라 CRM 면적 규칙(AI 견적 규칙)에 저장된다. text 는 사람이 읽는 요약, spec 은 서버가 만든 규칙 내용 */
  | { op: 'area_rule'; text: string; spec: Record<string, unknown> };

const won = (n: number) => `${n.toLocaleString('ko-KR')}원`;

/** AI 가 준 변경 목록을 걸러 낸다(모르는 것·빈 것은 버린다) */
export function sanitizeAiChatbotChanges(raw: unknown): AiChatbotChange[] {
  const out: AiChatbotChange[] = [];
  for (const item of (Array.isArray(raw) ? raw : []).slice(0, 20)) {
    const o = obj(item);
    const op = String(o.op ?? '');
    const num = (v: unknown) => (Number.isFinite(Number(v)) ? Math.round(Number(v)) : null);
    if (op === 'rule_add') {
      const kind = (AI_CHATBOT_RULE_KINDS as readonly string[]).includes(String(o.kind)) ? (o.kind as AiChatbotRuleKind) : null;
      const title = text(o.title, 80);
      if (kind && title) out.push({ op, kind, title, body: text(o.body, 600) });
    } else if (op === 'rule_update') {
      const id = cleanId(o.id);
      if (id) out.push({ op, id, ...(text(o.title, 80) ? { title: text(o.title, 80) } : {}), ...(text(o.body, 600) ? { body: text(o.body, 600) } : {}), ...(typeof o.on === 'boolean' ? { on: o.on } : {}) });
    } else if (op === 'rule_remove' || op === 'extra_remove' || op === 'note_remove') {
      const id = cleanId(o.id);
      if (id) out.push({ op, id });
    } else if (op === 'payback_set') {
      const amount = num(o.amount);
      if (amount != null && amount >= 0) out.push({ op, amount, ...(text(o.when, 200) ? { when: text(o.when, 200) } : {}) });
    } else if (op === 'price_set') {
      const label = text(o.label, 60);
      const price = num(o.price);
      if (label && price != null && price >= 0) out.push({ op, label, price });
    } else if (op === 'price_remove') {
      const label = text(o.label, 60);
      if (label) out.push({ op, label });
    } else if (op === 'extra_add') {
      const when = text(o.when, 200);
      const amount = num(o.amount);
      const mode = (AI_CHATBOT_EXTRA_MODES as readonly string[]).includes(String(o.mode)) ? (o.mode as AiChatbotExtraMode) : 'fixed';
      const max = num(o.max);
      const unit = text(o.unit, 10);
      const note = text(o.note, 200);
      if (when && (amount != null || mode === 'site'))
        out.push({ op, when, amount: amount ?? 0, ...(mode !== 'fixed' ? { mode } : {}), ...(mode === 'range' && max != null ? { max } : {}), ...(mode === 'unit' && unit ? { unit } : {}), ...(o.ask === true ? { ask: true } : {}), ...(note ? { note } : {}) });
    } else if (op === 'extra_update') {
      const id = cleanId(o.id);
      const when = text(o.when, 200);
      const amount = num(o.amount);
      const mode = (AI_CHATBOT_EXTRA_MODES as readonly string[]).includes(String(o.mode)) ? (o.mode as AiChatbotExtraMode) : null;
      const max = num(o.max);
      const unit = text(o.unit, 10);
      const note = typeof o.note === 'string' ? o.note.trim().slice(0, 200) : null;
      const c: Extract<AiChatbotChange, { op: 'extra_update' }> = {
        op,
        id,
        ...(when ? { when } : {}),
        ...(amount != null ? { amount } : {}),
        ...(mode ? { mode } : {}),
        ...(max != null ? { max } : {}),
        ...(unit ? { unit } : {}),
        ...(typeof o.ask === 'boolean' ? { ask: o.ask } : {}),
        ...(note != null ? { note } : {}),
        ...(typeof o.on === 'boolean' ? { on: o.on } : {}),
      };
      if (id && Object.keys(c).length > 2) out.push(c);
    } else if (op === 'pricing_memo') {
      out.push({ op, text: typeof o.text === 'string' ? o.text.trim().slice(0, 2000) : '' });
    } else if (op === 'booking_set') {
      const ymd = String(o.ymd ?? '');
      const state = o.state === 'closed' || o.state === 'limited' || o.state === 'open' ? o.state : null;
      const condition = text(o.condition, 200);
      if (/^\d{4}-\d{2}-\d{2}$/.test(ymd) && state && (state !== 'limited' || condition)) out.push({ op, ymd, state, ...(condition ? { condition } : {}) });
    } else if (op === 'note_add') {
      const t = typeof o.text === 'string' ? o.text.trim().slice(0, 600) : '';
      if (t) out.push({ op, text: t });
    } else if (op === 'area_rule') {
      const t = typeof o.text === 'string' ? o.text.trim().slice(0, 300) : '';
      const spec = o.spec && typeof o.spec === 'object' && !Array.isArray(o.spec) ? (o.spec as Record<string, unknown>) : null;
      if (t && spec && typeof spec.kind === 'string') out.push({ op, text: t, spec });
    }
  }
  return out;
}

/** 변경 한 건을 사람이 읽는 한 줄로 */
export function describeAiChatbotChange(c: AiChatbotChange, b: AiChatbotBrandSettings): string {
  const ruleTitle = (id: string) => b.rules.find((r) => r.id === id)?.title ?? '(없는 규칙)';
  switch (c.op) {
    case 'rule_add':
      return `규칙 추가 (${AI_CHATBOT_RULE_KIND_LABEL[c.kind]}): ${c.title}${c.body ? ` — ${c.body}` : ''}`;
    case 'rule_update':
      return `규칙 고치기 「${ruleTitle(c.id)}」${c.on === false ? ' → 끄기' : c.on === true ? ' → 켜기' : ''}${c.title ? ` → ${c.title}` : ''}${c.body ? ` — ${c.body}` : ''}`;
    case 'rule_remove':
      return `규칙 빼기: ${ruleTitle(c.id)}`;
    case 'payback_set':
      return c.amount > 0 ? `페이백 ${won(c.amount)}${c.when ? ` (${c.when})` : ''}` : '페이백 안내하지 않기';
    case 'price_set':
      return `견적 금액: ${c.label} → ${won(c.price)}`;
    case 'price_remove':
      return `견적 금액에서 빼기: ${c.label}`;
    case 'extra_add':
      return `추가 금액: ${c.when} → ${aiChatbotExtraAmountText({ id: '', on: true, ...c })}${c.ask ? ' (먼저 여쭙기)' : ''}`;
    case 'extra_update': {
      const cur = b.pricing.extras.find((x) => x.id === c.id);
      if (!cur) return '추가 금액 고치기: (없는 항목)';
      const next = { ...cur, ...c, op: undefined } as AiChatbotExtra;
      const parts: string[] = [];
      if (c.when && c.when !== cur.when) parts.push(`조건 「${cur.when}」 → 「${c.when}」`);
      if (aiChatbotExtraAmountText(next) !== aiChatbotExtraAmountText(cur)) parts.push(`${aiChatbotExtraAmountText(cur)} → ${aiChatbotExtraAmountText(next)}`);
      if (typeof c.ask === 'boolean' && c.ask !== Boolean(cur.ask)) parts.push(c.ask ? '먼저 여쭙기' : '먼저 여쭙지 않기');
      if (c.note != null && c.note !== (cur.note ?? '')) parts.push(`메모 「${c.note || '(비움)'}」`);
      if (typeof c.on === 'boolean' && c.on !== cur.on) parts.push(c.on ? '켜기' : '끄기');
      return `추가 금액 고치기 「${cur.when}」: ${parts.join(', ') || '(바뀌는 것 없음)'}`;
    }
    case 'extra_remove':
      return `추가 금액 빼기: ${b.pricing.extras.find((x) => x.id === c.id)?.when ?? '(없는 항목)'}`;
    case 'pricing_memo':
      return `계산 메모 바꾸기: ${c.text || '(비움)'}`;
    case 'booking_set':
      return `${c.ymd} 예약: ${c.state === 'closed' ? '마감' : c.state === 'limited' ? `조건부 — ${c.condition}` : '다시 받기'}`;
    case 'note_add':
      return `기억하기: ${c.text}`;
    case 'area_rule':
      return `면적 해석 규칙(CRM AI 견적 규칙에 저장): ${c.text}`;
    case 'note_remove':
      return `기억에서 빼기: ${b.notes.find((n) => n.id === c.id)?.text ?? '(없는 항목)'}`;
  }
}

/** 변경을 설정에 적용한다(끌 수 없는 규칙은 건드리지 않는다) */
export function applyAiChatbotChanges(brand: AiChatbotBrandSettings, changes: AiChatbotChange[]): AiChatbotBrandSettings {
  let b: AiChatbotBrandSettings = { ...brand, rules: [...brand.rules], pricing: { ...brand.pricing, rows: [...brand.pricing.rows], extras: [...brand.pricing.extras] }, booking: { ...brand.booking }, notes: [...brand.notes] };
  let n = 0;
  const newId = (p: string) => `${p}${Date.now().toString(36)}${(n++).toString(36)}`;
  const isLocked = (id: string) => Boolean(AI_CHATBOT_DEFAULT_RULES.find((r) => r.id === id)?.locked);
  for (const c of changes) {
    if (c.op === 'rule_add') b.rules.push({ id: c.id && !b.rules.some((r) => r.id === c.id) ? c.id : newId('u'), kind: c.kind, title: c.title, body: c.body, on: c.on ?? true });
    else if (c.op === 'rule_update' && !isLocked(c.id)) b.rules = b.rules.map((r) => (r.id === c.id ? { ...r, ...(c.title ? { title: c.title } : {}), ...(c.body ? { body: c.body } : {}), ...(typeof c.on === 'boolean' ? { on: c.on } : {}) } : r));
    else if (c.op === 'rule_remove' && !isLocked(c.id)) b.rules = b.rules.filter((r) => r.id !== c.id);
    else if (c.op === 'payback_set') b.pricing = { ...b.pricing, payback: c.amount, ...(c.when !== undefined ? { paybackWhen: c.when } : {}) };
    else if (c.op === 'price_set') {
      const hit = b.pricing.rows.some((r) => r.label === c.label);
      b.pricing.rows = hit ? b.pricing.rows.map((r) => (r.label === c.label ? { ...r, price: c.price } : r)) : [...b.pricing.rows, { id: newId('p'), label: c.label, price: c.price }];
    } else if (c.op === 'price_remove') b.pricing.rows = b.pricing.rows.filter((r) => r.label !== c.label);
    else if (c.op === 'extra_add') b.pricing.extras.push({ id: newId('x'), when: c.when, amount: c.amount, on: true, ...(c.mode ? { mode: c.mode } : {}), ...(c.max != null ? { max: c.max } : {}), ...(c.unit ? { unit: c.unit } : {}), ...(c.ask ? { ask: true } : {}), ...(c.note ? { note: c.note } : {}) });
    else if (c.op === 'extra_update')
      b.pricing.extras = b.pricing.extras.map((x) => {
        if (x.id !== c.id) return x;
        // 적은 것만 바꾼다 — 먼저 여쭙기·메모·묶음은 손대지 않으면 그대로
        const n: AiChatbotExtra = { ...x, ...(c.when ? { when: c.when } : {}), ...(c.amount != null ? { amount: c.amount } : {}), ...(c.mode ? { mode: c.mode } : {}), ...(c.max != null ? { max: c.max } : {}), ...(c.unit ? { unit: c.unit } : {}), ...(typeof c.ask === 'boolean' ? { ask: c.ask } : {}), ...(c.note != null ? { note: c.note } : {}), ...(typeof c.on === 'boolean' ? { on: c.on } : {}) };
        if ((n.mode ?? 'fixed') !== 'range') delete n.max;
        if ((n.mode ?? 'fixed') !== 'unit') delete n.unit;
        if (!n.ask) delete n.ask;
        if (!n.note) delete n.note;
        return n;
      });
    else if (c.op === 'extra_remove') b.pricing.extras = b.pricing.extras.filter((x) => x.id !== c.id);
    else if (c.op === 'pricing_memo') b.pricing = { ...b.pricing, memo: c.text };
    else if (c.op === 'booking_set') {
      if (c.state === 'open') delete b.booking[c.ymd];
      else b.booking[c.ymd] = { state: c.state, condition: c.condition ?? '' };
    } else if (c.op === 'note_add') b.notes.push({ id: newId('n'), text: c.text });
    else if (c.op === 'note_remove') b.notes = b.notes.filter((x) => x.id !== c.id);
  }
  b = sanitizeAiChatbotBrand(b);
  return b;
}

/** 학습 자료 종류 */
export const AI_CHATBOT_DOC_KINDS = ['MANUAL', 'PRICE', 'CARD', 'PRINCIPLE', 'CALL_LOG', 'CHAT_LOG', 'ETC'] as const;
export type AiChatbotDocKind = (typeof AI_CHATBOT_DOC_KINDS)[number];
export const AI_CHATBOT_DOC_KIND_LABEL: Record<AiChatbotDocKind, string> = {
  MANUAL: '교본',
  PRICE: '견적·가격 기준',
  CARD: '대응 카드',
  PRINCIPLE: '상담 원칙',
  CALL_LOG: '통화 기록',
  CHAT_LOG: '채팅 기록',
  ETC: '기타',
};

/** 파일 이름으로 종류를 짐작 (올릴 때 기본값) */
export function guessAiChatbotDocKind(fileName: string): AiChatbotDocKind {
  const n = fileName.normalize('NFC');
  // 날짜로 시작하는 이름(261105_010_가격안내)은 내용 제목과 상관없이 통화 기록이다
  if (/^\d{6,8}[_-]/.test(n)) return 'CALL_LOG';
  if (/견적|가격|단가/.test(n)) return 'PRICE';
  if (/대응\s*카드/.test(n)) return 'CARD';
  if (/원칙|스킬/.test(n)) return 'PRINCIPLE';
  if (/교본|매뉴얼|가이드|확인/.test(n)) return 'MANUAL';
  if (/통화|녹취|전사|\d{6,8}[_-]/.test(n)) return 'CALL_LOG';
  if (/채팅|숨고|미소/.test(n)) return 'CHAT_LOG';
  return 'ETC';
}

/** 통화·채팅 기록 속 휴대폰·안심번호를 가린다 (010-1234-5678 → 010-****-****) */
export function maskPhonesInText(text: string): string {
  return text.replace(/\b(01[016789]|050\d)[\s.-]?\d{3,4}[\s.-]?\d{4,5}\b/g, (_m, head: string) => `${head}-****-****`);
}
