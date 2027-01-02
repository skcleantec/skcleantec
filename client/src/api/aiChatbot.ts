import {
  sanitizeAiChatbotSettings,
  type AiChatbotChange,
  type AiChatbotDocKind,
  type AiChatbotSettings,
} from '@shared/aiChatbot';

const API = '/api/crm/ai-chatbot';

function authHeaders(token: string): HeadersInit {
  return { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };
}
async function fail(res: Response, fallback: string): Promise<never> {
  const j = (await res.json().catch(() => ({}))) as { error?: string };
  throw new Error(j.error ?? fallback);
}

export type AiChatbotDocSummary = {
  id: string;
  kind: AiChatbotDocKind;
  title: string;
  sourceName: string | null;
  charCount: number;
  isActive: boolean;
  operatingCompanyId: string | null;
  updatedAt: string;
};
export type AiChatbotDoc = AiChatbotDocSummary & { body: string };

export async function fetchAiChatbotSettings(token: string): Promise<{ settings: AiChatbotSettings; canEdit: boolean; canWork: boolean }> {
  const res = await fetch(`${API}/settings`, { headers: authHeaders(token) });
  if (!res.ok) await fail(res, 'AI 상담봇 설정을 불러오지 못했어요.');
  const j = (await res.json()) as { settings?: unknown; canEdit?: boolean; canWork?: boolean };
  return { settings: sanitizeAiChatbotSettings(j.settings), canEdit: j.canEdit === true, canWork: j.canWork === true || j.canEdit === true };
}

/** 마케터에게 보일 AI 상담봇 화면(hide 에 든 화면은 마케터에게 안 보임) · CRM 에 상담봇 알림을 띄울지 */
export type AiBotStaffView = { hide: string[]; crm: boolean; canEdit: boolean; canWork: boolean; me?: string | null };
export async function fetchAiBotStaffView(token: string): Promise<AiBotStaffView> {
  return jsonOrThrow(await fetch(`${API}/staff-view`, { headers: authHeaders(token) }), '마케터 화면 설정을 불러오지 못했어요.');
}
export async function saveAiBotStaffView(token: string, body: { hide: string[]; crm: boolean }): Promise<void> {
  await jsonOrThrow(await fetch(`${API}/staff-view`, { method: 'PUT', headers: authHeaders(token), body: JSON.stringify(body) }), '저장하지 못했어요.');
}

/** 학습 기록에 함께 남길 것 — 어디서 바꿨는지, 사람이 시킨 말 */
export type AiBotLearnMeta = { source: string; instruction?: string };
export async function saveAiChatbotSettings(token: string, settings: AiChatbotSettings, learn?: AiBotLearnMeta): Promise<AiChatbotSettings> {
  const res = await fetch(`${API}/settings`, { method: 'PUT', headers: authHeaders(token), body: JSON.stringify({ settings, ...(learn ? { learn } : {}) }) });
  if (!res.ok) await fail(res, '설정을 저장하지 못했어요.');
  return sanitizeAiChatbotSettings(((await res.json()) as { settings?: unknown }).settings);
}

/** 말로 가르친 것 적용 — 서버의 지금 설정에 바뀔 것만 얹는다(이 화면이 들고 있던 옛 설정으로 덮어쓰지 않는다) */
export async function applyAiBotChanges(token: string, operatingCompanyId: string, changes: unknown[], learn?: AiBotLearnMeta, moreBrandIds?: string[]): Promise<AiChatbotSettings> {
  const res = await fetch(`${API}/teach/apply`, { method: 'POST', headers: authHeaders(token), body: JSON.stringify({ operatingCompanyId, ...(moreBrandIds?.length ? { operatingCompanyIds: moreBrandIds } : {}), changes, ...(learn ? { learn } : {}) }) });
  if (!res.ok) await fail(res, '적용하지 못했어요.');
  return sanitizeAiChatbotSettings(((await res.json()) as { settings?: unknown }).settings);
}

export async function fetchAiChatbotDocs(token: string): Promise<{ items: AiChatbotDocSummary[]; totalChars: number; canEdit: boolean }> {
  const res = await fetch(`${API}/knowledge`, { headers: authHeaders(token) });
  if (!res.ok) await fail(res, '학습 자료를 불러오지 못했어요.');
  return res.json();
}

export async function fetchAiChatbotDoc(token: string, id: string): Promise<AiChatbotDoc> {
  const res = await fetch(`${API}/knowledge/${encodeURIComponent(id)}`, { headers: authHeaders(token) });
  if (!res.ok) await fail(res, '자료를 불러오지 못했어요.');
  return ((await res.json()) as { item: AiChatbotDoc }).item;
}

export type AiChatbotDocUpload = { kind: AiChatbotDocKind; title: string; body: string; sourceName?: string | null; operatingCompanyId?: string | null };

/** 여러 자료 올리기 — 한 번에 너무 크지 않게 나눠 보낸다 */
export async function uploadAiChatbotDocs(
  token: string,
  docs: AiChatbotDocUpload[],
  onProgress?: (done: number, total: number) => void,
): Promise<{ created: number; updated: number; skipped: number }> {
  const out = { created: 0, updated: 0, skipped: 0 };
  let batch: AiChatbotDocUpload[] = [];
  let size = 0;
  let done = 0;
  const flush = async () => {
    if (!batch.length) return;
    const res = await fetch(`${API}/knowledge`, { method: 'POST', headers: authHeaders(token), body: JSON.stringify({ docs: batch }) });
    if (!res.ok) await fail(res, '자료를 올리지 못했어요.');
    const j = (await res.json()) as typeof out;
    out.created += j.created;
    out.updated += j.updated;
    out.skipped += j.skipped;
    done += batch.length;
    onProgress?.(done, docs.length);
    batch = [];
    size = 0;
  };
  for (const d of docs) {
    if (batch.length >= 20 || size + d.body.length > 700_000) await flush();
    batch.push(d);
    size += d.body.length;
  }
  await flush();
  return out;
}

export async function patchAiChatbotDoc(
  token: string,
  id: string,
  patch: Partial<{ kind: AiChatbotDocKind; title: string; body: string; isActive: boolean; operatingCompanyId: string | null }>,
): Promise<void> {
  const res = await fetch(`${API}/knowledge/${encodeURIComponent(id)}`, { method: 'PATCH', headers: authHeaders(token), body: JSON.stringify(patch) });
  if (!res.ok) await fail(res, '자료를 고치지 못했어요.');
}

export async function deleteAiChatbotDoc(token: string, id: string): Promise<void> {
  const res = await fetch(`${API}/knowledge/${encodeURIComponent(id)}`, { method: 'DELETE', headers: authHeaders(token) });
  if (!res.ok) await fail(res, '자료를 지우지 못했어요.');
}

// ───────────── 모델 비교 시험 ─────────────
export type AiCompareAnswer = { text: string; error: string | null };
export type AiCompareItem = {
  id: string;
  context: { from: 'c' | 'p' | 's'; text: string }[];
  customerMessage: string;
  /** 투표한 뒤에만 온다 — 실제 상담사가 한 답 */
  humanReply: string | null;
  first: AiCompareAnswer | null;
  second: AiCompareAnswer | null;
  ready: boolean;
  vote: 'first' | 'second' | 'tie' | 'none' | null;
};
export type AiCompareSide = { answered: number; avgMs: number; inTok: number; outTok: number };
export type AiCompareRun = {
  runId: string;
  total: number;
  ready: number;
  voted: number;
  items: AiCompareItem[];
  result: { modelA: string; modelB: string; winsA: number; winsB: number; tie: number; none: number; a: AiCompareSide; b: AiCompareSide } | null;
};

async function jsonOrThrow<T>(res: Response, fallback: string): Promise<T> {
  const data = (await res.json().catch(() => ({}))) as { error?: string };
  if (!res.ok) throw new Error(data.error || fallback);
  return data as T;
}
function auth(token: string): Record<string, string> {
  return { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };
}
export async function fetchAiCompareModels(token: string): Promise<{ anthropic: string[]; openai: string[]; hasAnthropicKey: boolean; hasOpenAiKey: boolean }> {
  return jsonOrThrow(await fetch(`${API}/compare/models`, { headers: auth(token) }), '모델 목록을 불러오지 못했어요.');
}
export async function fetchAiCompare(token: string): Promise<{ run: AiCompareRun | null; canEdit: boolean }> {
  return jsonOrThrow(await fetch(`${API}/compare`, { headers: auth(token) }), '비교 시험을 불러오지 못했어요.');
}
export async function startAiCompare(token: string, body: { modelA: string; modelB: string; count: number; operatingCompanyId: string | null }): Promise<{ runId: string; total: number }> {
  return jsonOrThrow(await fetch(`${API}/compare`, { method: 'POST', headers: auth(token), body: JSON.stringify(body) }), '비교 시험을 만들지 못했어요.');
}
export async function generateAiCompareItem(token: string, id: string): Promise<{ ok: boolean; errorA?: string | null; errorB?: string | null }> {
  return jsonOrThrow(await fetch(`${API}/compare/${id}/generate`, { method: 'POST', headers: auth(token) }), '답을 쓰지 못했어요.');
}
export async function voteAiCompareItem(token: string, id: string, pick: 'first' | 'second' | 'tie' | 'none'): Promise<{ item: AiCompareItem }> {
  return jsonOrThrow(await fetch(`${API}/compare/${id}/vote`, { method: 'POST', headers: auth(token), body: JSON.stringify({ pick }) }), '저장하지 못했어요.');
}

// ───────────── 연습 대화 · 초안함 ─────────────
export type AiBotTurn = { from: 'c' | 'p' | 's'; text: string; images?: string[]; /** 보낸 시각(밀리초) — 숨고 창·미소에서 읽은 것 */ ts?: number };
/** 답과 함께 나가는 정해진 서식 */
export type AiBotFormOut = { name: string; messages: string[] };
/** 봇이 대화에서 모은 발주서 내용 — 사람이 확인한 뒤 발급한다 */
export type AiBotOrderFields = { name: string; pyeong: number | null; date: string; time: string; total: number | null; deposit: number | null; phone?: string | null; /** 총액에 들어 있는 추가 요금 — 발주서 「추가 시공」 칸으로 간다 */ extras?: { name: string; amount: number }[] };
export async function practiceAiChatbot(token: string, body: { operatingCompanyId: string | null; messages: AiBotTurn[] }): Promise<{ text: string; handoffReason: string | null; forms: AiBotFormOut[]; note: string | null; order: AiBotOrderFields | null; hasPhone: boolean; model: string; ms: number }> {
  return jsonOrThrow(await fetch(`${API}/practice`, { method: 'POST', headers: auth(token), body: JSON.stringify(body) }), '답을 쓰지 못했어요.');
}
export type AiBotDraft = {
  id: string;
  operatingCompanyId: string | null;
  chatId: string;
  customerLabel: string;
  customerMessage: string;
  context: AiBotTurn[];
  draftText: string;
  disclosure: string | null;
  forms: AiBotFormOut[] | null;
  note: string | null;
  action: { type: 'orderform'; fields: AiBotOrderFields } | null;
  handoffReason: string | null;
  model: string;
  /** PASSED = 사람이 직접 답해서 기록만 남은 초안 */
  status: 'PENDING' | 'APPROVED' | 'SENDING' | 'SENT' | 'DISMISSED' | 'FAILED' | 'PASSED';
  finalText: string | null;
  decidedVia: string | null;
  decidedAt: string | null;
  sentAt: string | null;
  error: string | null;
  /** 이 고객 말에 사람이 실제로 보낸 답 */
  humanReply?: string | null;
  /** 초안 평가 — good 이대로 좋음 · fixed 고쳐 줌 */
  review?: 'good' | 'fixed' | 'skip' | null;
  reviewText?: string | null;
  reviewNote?: string | null;
  reviewedAt?: string | null;
  createdAt: string;
};
export type AiBotUsageRow = { day: string; kind: string; model: string; calls: number; inputTokens: number; cacheWrite: number; cacheRead: number; outputTokens: number };
/** AI 에 쓴 양(최근 며칠) */
export async function fetchAiBotUsage(token: string, days = 7): Promise<AiBotUsageRow[]> {
  const res = await fetch(`${API}/usage?days=${days}`, { headers: { Authorization: `Bearer ${token}` } });
  const data = (await res.json().catch(() => ({}))) as { items?: AiBotUsageRow[]; error?: string };
  if (!res.ok) throw new Error(data.error || '쓴 양을 불러오지 못했어요.');
  return data.items ?? [];
}

export async function fetchAiBotDrafts(token: string, tab: 'pending' | 'done' | 'dismissed'): Promise<{ items: AiBotDraft[]; pending: number; canEdit: boolean }> {
  return jsonOrThrow(await fetch(`${API}/drafts?tab=${tab}`, { headers: auth(token) }), '초안을 불러오지 못했어요.');
}
export async function decideAiBotDraft(token: string, id: string, action: 'send' | 'dismiss', text?: string): Promise<void> {
  await jsonOrThrow(await fetch(`${API}/drafts/${id}/decide`, { method: 'POST', headers: auth(token), body: JSON.stringify({ action, text }) }), '처리하지 못했어요.');
}
export async function createAiBotDraft(
  token: string,
  body: { operatingCompanyId: string; chatId: string; customerName: string | null; messages: AiBotTurn[] },
): Promise<{ item?: AiBotDraft; skipped?: string }> {
  return jsonOrThrow(await fetch(`${API}/drafts`, { method: 'POST', headers: auth(token), body: JSON.stringify(body) }), '초안을 쓰지 못했어요.');
}
export async function fetchAiBotOutbox(token: string, operatingCompanyId: string, channel: 'soomgo' | 'miso' = 'soomgo'): Promise<{ items: { id: string; chatId: string; finalText: string | null; disclosure: string | null; forms: AiBotFormOut[] | null }[] }> {
  return jsonOrThrow(await fetch(`${API}/drafts/outbox?operatingCompanyId=${encodeURIComponent(operatingCompanyId)}${channel === 'miso' ? '&channel=miso' : ''}`, { headers: auth(token) }), '보낼 글을 불러오지 못했어요.');
}
export async function reportAiBotDraftResult(token: string, id: string, ok: boolean, error?: string): Promise<void> {
  await jsonOrThrow(await fetch(`${API}/drafts/${id}/result`, { method: 'POST', headers: auth(token), body: JSON.stringify({ ok, error }) }), '결과를 남기지 못했어요.');
}

// ───────────── 관제 ─────────────
/** 서비스접수·부재보류에서 찾은 같은 고객 — weak 면 지역이 달라 「비슷한 고객」으로만 본다 */
export type AiBotCrmMatch = { kind: 'inquiry' | 'followup'; id: string; status: string; label: string; step: number | null; date: string | null; weak: boolean; ambiguous?: number };
/** wait 확인 기다림 · human 마케터가 맡음 · turn 답할 차례 · bot 봇 응대 중 · marketer 마케터 응대 중 · idle 고객 답 기다림 */
export type AiBotRoomState = 'wait' | 'human' | 'turn' | 'bot' | 'marketer' | 'idle';
/** 우리 쪽 마지막 답을 보낸 쪽 — name 이 없고 how 도 없으면 숨고·미소 창에서 바로 보낸 글 */
export type AiBotLastBy = { who: 'bot' | 'person'; name: string | null; how: string | null };
export type AiBotRoomCard = {
  id: string;
  operatingCompanyId: string | null;
  channel: string;
  chatId: string;
  customerLabel: string;
  meta: string | null;
  /** 「[사진 N장]」 글만 있고 사진이 안 들어온 말이 있음 */
  photoGap?: boolean;
  /** 요청서를 아직 못 읽은 숨고 방 */
  requestGap?: boolean;
  step: number;
  state: AiBotRoomState;
  crm?: AiBotCrmMatch | null;
  lastBy: AiBotLastBy | null;
  humanTakeover: boolean;
  /** 맡은 사람 이름(맡았을 때만) — 「○○ 접촉 중」 */
  takeoverBy: string | null;
  takeoverById?: string | null;
  takeoverAt: string | null;
  /** 고객이 우리를 고용한 때 — 있으면 사후관리 방 */
  hiredAt?: string | null;
  /** 닫힌 방(타업체 고용 필터)일 때만 */
  endedAt?: string | null;
  endedReason?: string | null;
  /** 고객이 통화를 원해 마케터에게 넘긴 때 — 관제 맨 위 전화 표시(「통화 완료」로 비움) */
  callWantedAt?: string | null;
  /** 숨고 즐겨찾기(하트) — null 모름 */
  favorite?: boolean | null;
  /** 고객이 지금 숨고에 접속 중인지 — null 모름 */
  online?: boolean | null;
  /** 접속 중으로 마지막 확인된 때 */
  onlineAt?: string | null;
  /** 접속 여부를 마지막으로 확인한 때 */
  onlineCheckedAt?: string | null;
  sending: boolean;
  lastCustomer: string | null;
  lastOur: string | null;
  lastCustomerAt: string | null;
  lastOurAt: string | null;
  draft: AiBotDraft | null;
};
export type AiBotRoomDetail = {
  id: string;
  operatingCompanyId: string | null;
  channel: string;
  chatId: string;
  customerLabel: string;
  meta: string | null;
  /** 고객이 견적 요청서에 적은 내용(평수·날짜·요청 사항) — 아직 못 읽었으면 null */
  requestInfo: string | null;
  crm?: AiBotCrmMatch | null;
  step: number;
  humanTakeover: boolean;
  takeoverBy?: string | null;
  /** 우리가 보낸 글에는 보낸 사람(by)·방법(how)이 붙는다 — 기록이 없으면 숨고에서 직접 보낸 것 */
  messages: (AiBotTurn & { by?: string | null; how?: string; at?: string })[];
  /** 봇이 견적에 쓰는 집 정보 — 요청서·고객 말에서 읽은 것 */
  /** 희망 날짜·시간대와 그날 자리(청소비서 스케줄) — 봇이 본 것과 같은 계산 */
  schedule?: { kind: 'date' | 'period' | 'none'; ymd: string | null; text: string | null; slot: '오전' | '오후' | '사이' | 'any' | null; am: number | null; pm: number | null; state: '가능' | '불가' | '확인 필요' | '묻는 중' | '사이 통화' | null } | null;
  quoteFacts?: { pyeong: number | null; propertyType: string | null; isOneRoom: boolean; roomCount: number | null; bathroomCount: number | null; balconyCount: number | null; loft: boolean | null; region: string | null; /** 면적을 바꿔 읽었거나 확인 중일 때의 근거 한 줄 */ areaReason?: string | null } | null;
  lastCustomerAt: string | null;
  lastOurAt: string | null;
  nudges: number;
  endedAt: string | null;
  endedReason?: string | null;
  hiredAt?: string | null;
  /** 고객이 통화를 원해 마케터에게 넘긴 때 — 관제 맨 위 전화 표시(「통화 완료」로 비움) */
  callWantedAt?: string | null;
  favorite?: boolean | null;
  online?: boolean | null;
  onlineAt?: string | null;
  onlineCheckedAt?: string | null;
};
/** chats 를 주면 그 방들만(「soomgo:123」), 없으면 진행 중인 방 전체 */
export async function fetchAiBotRooms(
  token: string,
  chats?: readonly string[],
  /** 'hired_other' — 타업체 고용으로 닫힌 방(최근 60일)만 */
  ended?: 'hired_other',
): Promise<{ items: AiBotRoomCard[]; canEdit: boolean; canWork?: boolean; /** 내가 「닫기」한 방 → 닫은 시각 */ hidden?: Record<string, string> }> {
  const q = new URLSearchParams();
  if (chats?.length) q.set('chats', chats.join(','));
  if (ended) q.set('ended', ended);
  const qs = q.toString();
  return jsonOrThrow(await fetch(`${API}/rooms${qs ? `?${qs}` : ''}`, { headers: auth(token) }), '대화 목록을 불러오지 못했어요.');
}
export async function fetchAiBotRoom(token: string, id: string): Promise<{ room: AiBotRoomDetail; drafts: AiBotDraft[] }> {
  return jsonOrThrow(await fetch(`${API}/rooms/${id}`, { headers: auth(token) }), '대화를 불러오지 못했어요.');
}
/** 다른 사람이 맡은 방을 가져오려 하면 TakenError(이름 포함) — force 로 다시 부르면 가져온다 */
export class AiBotRoomTakenError extends Error {
  takenBy: string | null;
  constructor(message: string, takenBy: string | null) {
    super(message);
    this.takenBy = takenBy;
  }
}
export async function patchAiBotRoom(token: string, id: string, body: { humanTakeover?: boolean; end?: boolean; done?: boolean; reopen?: boolean; step?: number; force?: boolean; keepDraft?: boolean; reason?: string }): Promise<{ crmDone?: number }> {
  const res = await fetch(`${API}/rooms/${id}`, { method: 'PATCH', headers: auth(token), body: JSON.stringify(body) });
  if (res.status === 409) {
    const j = (await res.json().catch(() => ({}))) as { error?: string; takenBy?: string | null };
    throw new AiBotRoomTakenError(j.error || '다른 직원이 맡고 있는 방이에요.', j.takenBy ?? null);
  }
  return jsonOrThrow(res, '바꾸지 못했어요.');
}
/** 목록에서 「닫기」 — 나에게만 안 보인다. 고객이 새로 말하면 다시 나타난다 */
export async function hideAiBotRoom(token: string, id: string, opts?: { /** 답을 보낸 뒤 자동으로 닫는 것(작업 기록에 따로 남기지 않는다) */ auto?: boolean }): Promise<void> {
  await jsonOrThrow(await fetch(`${API}/rooms/${id}/hide`, { method: 'POST', headers: auth(token), body: JSON.stringify({ auto: opts?.auto === true }) }), '닫지 못했어요.');
}
export async function sayInAiBotRoom(token: string, id: string, text: string): Promise<void> {
  await jsonOrThrow(await fetch(`${API}/rooms/${id}/say`, { method: 'POST', headers: auth(token), body: JSON.stringify({ text }) }), '보내지 못했어요.');
}
export async function syncAiBotRoom(
  token: string,
  body: { operatingCompanyId: string; chatId: string; customerName: string | null; meta?: string | null; hiredMe?: boolean; hiredOther?: boolean; messages: AiBotTurn[]; requestInfo?: string; /** 기본 soomgo */ channel?: 'soomgo' | 'miso'; /** 대화만 바꾸기(사진 채우기) — 초안·시간은 그대로 */ refreshOnly?: boolean },
): Promise<{ roomId: string | null; ended: string | null; draft: string | null }> {
  return jsonOrThrow(await fetch(`${API}/rooms/sync`, { method: 'POST', headers: auth(token), body: JSON.stringify(body) }), '대화를 올리지 못했어요.');
}
export async function tickAiBotRooms(token: string): Promise<{ ended: number; nudged: number }> {
  return jsonOrThrow(await fetch(`${API}/rooms/tick`, { method: 'POST', headers: auth(token) }), '대화 상태를 갱신하지 못했어요.');
}

/** 말로 가르치기 — AI 의 답과 「이렇게 바꿀게요」 목록 (저장은 화면에서 적용을 눌러야 된다) */
/** 대화방에서 「앞으로도 이렇게」로 넘길 때 같이 주는 상황 — 규칙이 너무 넓게 잡히지 않게 */
export type AiBotTeachRoomContext = { customerMessage?: string; instruction: string; before?: string; after?: string };
export async function teachAiBot(token: string, operatingCompanyId: string, messages: { role: 'user' | 'assistant'; text: string }[], roomContext?: AiBotTeachRoomContext): Promise<{ reply: string; changes: AiChatbotChange[] }> {
  return jsonOrThrow(await fetch(`${API}/teach`, { method: 'POST', headers: auth(token), body: JSON.stringify({ operatingCompanyId, messages, roomContext }) }), '답을 받지 못했어요.');
}
/** 대화방 「이렇게 고쳐」 — 지금 초안에 지시 한 줄을 얹어 다시 쓴다(이번 답에만) */
export async function reviseAiBotRoom(token: string, id: string, instruction: string, previous: string): Promise<{ item: AiBotDraft; previous: string | null }> {
  return jsonOrThrow(await fetch(`${API}/rooms/${id}/revise`, { method: 'POST', headers: auth(token), body: JSON.stringify({ instruction, previous }) }), '초안을 고쳐 쓰지 못했어요.');
}

/** 브랜드별 미소 계정(비밀번호는 저장됐는지만) */
export type AiBotMisoAccount = { brandId: string; loginId: string; hasPassword: boolean; setAt: string; setBy: string };
export async function fetchAiBotMisoAccounts(token: string): Promise<{ items: AiBotMisoAccount[] }> {
  return jsonOrThrow(await fetch(`${API}/accounts/miso`, { headers: auth(token) }), '미소 계정을 불러오지 못했어요.');
}
export async function saveAiBotMisoAccount(token: string, brandId: string, body: { loginId: string; password?: string; actorPassword?: string; clear?: boolean }): Promise<void> {
  await jsonOrThrow(await fetch(`${API}/accounts/miso/${encodeURIComponent(brandId)}`, { method: 'PUT', headers: auth(token), body: JSON.stringify(body) }), '미소 계정을 저장하지 못했어요.');
}

/** 미소 로그인 상태 — 풀리면 관제 위에 띠만 띄운다(로그인은 사람이 미소 창에서 직접) */
export type AiBotMisoLogin = { stage: 'ok' | 'out'; brandId: string; at: string | null };
export async function fetchAiBotMisoLogin(token: string): Promise<AiBotMisoLogin> {
  return jsonOrThrow(await fetch(`${API}/miso-login`, { headers: auth(token) }), '미소 로그인 상태를 불러오지 못했어요.');
}
export async function reportAiBotMisoLogin(token: string, brandId: string, report: 'in' | 'out'): Promise<void> {
  await jsonOrThrow(await fetch(`${API}/miso-login/runner`, { method: 'POST', headers: auth(token), body: JSON.stringify({ brandId, report }) }), '미소 로그인 상태를 알리지 못했어요.');
}

/** 상담사 답에서 찾은 응대 규칙 후보 */
export type AiBotRuleSuggestion = { title: string; body: string; why: string; count: number; examples: { customer: string; bot: string; human: string }[] };
/** 1~2분 걸린다 — 시작한 뒤 3초마다 다 됐는지 묻는다 */
export async function suggestAiBotRules(token: string, operatingCompanyId: string, onWait?: (sec: number) => void): Promise<{ items: AiBotRuleSuggestion[]; pairs: number; note?: string }> {
  const { jobId } = await jsonOrThrow<{ jobId: string }>(await fetch(`${API}/rules/suggest`, { method: 'POST', headers: auth(token), body: JSON.stringify({ operatingCompanyId }) }), '규칙 후보 찾기를 시작하지 못했어요.');
  for (let i = 0; i < 100; i++) {
    await new Promise((r) => setTimeout(r, 3000));
    const r = await jsonOrThrow<{ done: boolean; sec?: number; items?: AiBotRuleSuggestion[]; pairs?: number; note?: string }>(await fetch(`${API}/rules/suggest/${jobId}`, { headers: auth(token) }), '규칙 후보를 찾지 못했어요.');
    if (r.done) return { items: r.items ?? [], pairs: r.pairs ?? 0, note: r.note };
    onWait?.(r.sec ?? 0);
  }
  throw new Error('너무 오래 걸려요. 잠시 뒤 다시 눌러 주세요.');
}

/** 숨고 창으로 직접 보낸 것(내 문구·사진)을 관제 대화에 적어 둔다 */
export async function reportAiBotRoomSent(token: string, id: string, texts: string[], kind: 'phrase' | 'photo' | 'action' | 'quote' = 'phrase', label?: string): Promise<void> {
  await jsonOrThrow(await fetch(`${API}/rooms/${id}/sent`, { method: 'POST', headers: auth(token), body: JSON.stringify({ texts, kind, label }) }), '보낸 내용을 적어 두지 못했어요.');
}

/** 채팅방 작업 기록 — 누가 언제 무엇을 했는지 */
export type AiBotRoomEvent = { id: string; roomId: string | null; channel: string; chatId: string; customerLabel: string; operatingCompanyId: string | null; userId: string | null; userName: string; action: string; detail: string; createdAt: string };
export async function fetchAiBotEvents(token: string, q: { chatId?: string; channel?: string; action?: string; user?: string } = {}): Promise<{ items: AiBotRoomEvent[] }> {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(q)) if (v) p.set(k, v);
  return jsonOrThrow(await fetch(`${API}/events?${p}`, { headers: auth(token) }), '작업 기록을 불러오지 못했어요.');
}

/** CRM 숨고 창으로 보낸 글을 내 이름으로 적어 둔다(관제에서 누가 보냈는지 보이게). 실패해도 조용히 넘어간다 */
export function logSoomgoSentByMe(token: string | null, chatId: string | null | undefined, texts: string[]): void {
  if (!token || !chatId || !texts.some((t) => t.trim())) return;
  void fetch(`${API}/sent-log`, { method: 'POST', headers: auth(token), body: JSON.stringify({ chatId, texts }) }).catch(() => undefined);
}

/** 보내기 전에 잡기 — false 면 다른 창·PC 가 이미 보내는 중 */
export async function claimAiBotDraft(token: string, id: string): Promise<boolean> {
  const r = await jsonOrThrow<{ ok: boolean }>(await fetch(`${API}/drafts/${id}/claim`, { method: 'POST', headers: auth(token) }), '보낼 글을 잡지 못했어요.');
  return r.ok;
}

// ───────────── 대화 기록 ─────────────
export type AiBotHistoryRoom = {
  id: string;
  channel: string;
  chatId: string;
  operatingCompanyId: string | null;
  customerLabel: string;
  meta: string | null;
  ended: boolean;
  endedReason: string | null;
  lastText: string;
  /** 봇 초안 수 · 그중 평가한 수 */
  drafts: number;
  reviewed: number;
  lastDraftAt: string | null;
};
export type AiBotHistoryRow = { kind: 'c' | 'p'; text: string; images?: string[]; by?: string | null; how?: string } | { kind: 'draft'; draft: AiBotDraft };
export async function fetchAiBotHistoryRooms(token: string, operatingCompanyId: string): Promise<{ items: AiBotHistoryRoom[] }> {
  return jsonOrThrow(await fetch(`${API}/history/rooms?operatingCompanyId=${encodeURIComponent(operatingCompanyId)}`, { headers: auth(token) }), '대화 기록을 불러오지 못했어요.');
}
export async function fetchAiBotHistoryRoom(token: string, id: string): Promise<{ room: Pick<AiBotHistoryRoom, 'id' | 'channel' | 'chatId' | 'operatingCompanyId' | 'customerLabel' | 'meta' | 'ended' | 'endedReason'>; timeline: AiBotHistoryRow[]; canEdit: boolean }> {
  return jsonOrThrow(await fetch(`${API}/history/rooms/${id}`, { headers: auth(token) }), '대화를 불러오지 못했어요.');
}
/** 초안 평가 — 평가한 답은 봇이 본보기로 배운다 */
export async function reviewAiBotDraft(token: string, id: string, verdict: 'good' | 'fixed' | 'clear' | 'skip', text?: string, note?: string): Promise<void> {
  await jsonOrThrow(await fetch(`${API}/drafts/${id}/review`, { method: 'POST', headers: auth(token), body: JSON.stringify({ verdict, text, note }) }), '평가를 남기지 못했어요.');
}

/** 학습 기록 한 번 — 무엇이 어떻게 바뀌었는지 */
export type AiBotLearnLine = { part: 'price' | 'extra' | 'explain'; key: string; text: string };
/** 상담사가 실제로 보낸 답이 몇 건 쌓였는지 */
export async function fetchAiBotExampleStats(token: string, operatingCompanyId: string): Promise<{ human: number; max: number; perDraft: number }> {
  return jsonOrThrow(await fetch(`${API}/examples/stats?operatingCompanyId=${encodeURIComponent(operatingCompanyId)}`, { headers: auth(token) }), '쌓인 답을 세지 못했어요.');
}
/** 텔레그램 알림 — 브랜드마다 연결한 방 */
export type AiBotTelegramStatus = { token: boolean; bot: string | null; /** 텔레그램 보내기 켜짐 */ on: boolean; rooms: Record<string, { title: string; linkedAt: string; linkedBy: string }> };
export async function fetchAiBotTelegram(token: string): Promise<AiBotTelegramStatus> {
  return jsonOrThrow(await fetch(`${API}/telegram`, { headers: auth(token) }), '텔레그램 연결 상태를 불러오지 못했어요.');
}
export async function getAiBotTelegramCode(token: string, operatingCompanyId: string): Promise<{ code: string; expiresInSec: number }> {
  return jsonOrThrow(await fetch(`${API}/telegram/link-code`, { method: 'POST', headers: auth(token), body: JSON.stringify({ operatingCompanyId }) }), '연결 코드를 받지 못했어요.');
}
export async function testAiBotTelegram(token: string, operatingCompanyId: string): Promise<{ sent: boolean }> {
  return jsonOrThrow(await fetch(`${API}/telegram/test`, { method: 'POST', headers: auth(token), body: JSON.stringify({ operatingCompanyId }) }), '시험 알림을 보내지 못했어요.');
}
export async function setAiBotTelegramOn(token: string, on: boolean): Promise<AiBotTelegramStatus> {
  return jsonOrThrow(await fetch(`${API}/telegram/power`, { method: 'POST', headers: auth(token), body: JSON.stringify({ on }) }), '텔레그램 알림을 켜거나 끄지 못했어요.');
}
export async function unlinkAiBotTelegram(token: string, operatingCompanyId: string): Promise<{ ok: boolean }> {
  return jsonOrThrow(await fetch(`${API}/telegram/unlink`, { method: 'POST', headers: auth(token), body: JSON.stringify({ operatingCompanyId }) }), '연결을 끊지 못했어요.');
}
export type AiBotLearnLog = { id: string; userName: string | null; source: string; instruction: string | null; lines: AiBotLearnLine[]; createdAt: string };
export async function fetchAiBotLearnLog(token: string, operatingCompanyId: string): Promise<{ items: AiBotLearnLog[] }> {
  return jsonOrThrow(await fetch(`${API}/learn-log?operatingCompanyId=${encodeURIComponent(operatingCompanyId)}`, { headers: auth(token) }), '학습 기록을 불러오지 못했어요.');
}

/** 상담 창에서 열려 있는 방의 대화를 관제로 올린다(읽기만 — CRM 을 쓰는 직원 누구나) */
export async function observeAiBotRoom(
  token: string,
  body: { operatingCompanyId: string; chatId: string; customerName: string | null; hiredOther?: boolean; messages: AiBotTurn[] },
): Promise<{ roomId: string | null; ended: string | null; draft: string | null }> {
  const res = await fetch(`${API}/rooms/observe`, { method: 'POST', headers: auth(token), body: JSON.stringify(body) });
  if (!res.ok) throw new Error(`${res.status} 대화를 올리지 못했어요.`);
  return (await res.json()) as { roomId: string | null; ended: string | null; draft: string | null };
}

/** 실시간으로 받은 글을 방에 들어가지 않고 관제에 바로 붙인다. needRead: 관제에 없는(또는 끝난) 방 — 한 번 제대로 읽어야 한다 */
export async function pushAiBotLive(
  token: string,
  body: { operatingCompanyId: string; channel?: 'soomgo' | 'miso'; events: { chatId: string; from: 'c' | 'p'; text: string; at: number; name?: string | null; images?: string[] }[] },
): Promise<{ appended: number; rooms: number; drafting: number; needRead: string[] }> {
  return jsonOrThrow(await fetch(`${API}/rooms/live`, { method: 'POST', headers: auth(token), body: JSON.stringify(body) }), '새 글을 올리지 못했어요.');
}

/** 숨고에서 「이미 나간 채팅방」으로 뜨는 방을 관제에서 뺀다 */
export async function markAiBotRoomLeft(token: string, chatId: string, channel: 'soomgo' | 'miso' = 'soomgo'): Promise<{ ended: number }> {
  return jsonOrThrow(await fetch(`${API}/rooms/left`, { method: 'POST', headers: auth(token), body: JSON.stringify({ chatId, channel }) }), '방을 정리하지 못했어요.');
}

/** 수집하는 컴퓨터 — mine: 이 컴퓨터가 그 컴퓨터인지. quietSec: 그 컴퓨터에서 마지막 소식이 온 지 몇 초(서버를 다시 켠 뒤 아직 소식이 없으면 null) */
export type AiBotRunnerView = {
  mine: boolean;
  runner: { name: string; setAt: string; /** 봇 켜짐 */ on: boolean; quietSec: number | null } | null;
  /** 기본 수집 컴퓨터(미소 + 따로 정하지 않은 브랜드의 숨고) */
  base?: { name: string; mine: boolean; quietSec: number | null };
  /** 숨고를 따로 맡긴 브랜드 — 같은 맥의 다른 크롬 프로필 등 */
  brands?: { brandId: string; name: string; mine: boolean; quietSec: number | null }[];
};
/** 봇을 돌려도 되는지 묻기 — 「수집하는 컴퓨터」로 정해진 컴퓨터만 mine:true */
export async function holdAiBotRunnerSeat(token: string, body: { channel: 'soomgo' | 'miso'; device: string; name: string; brandId?: string }): Promise<AiBotRunnerView> {
  return jsonOrThrow(await fetch(`${API}/runner/seat`, { method: 'POST', headers: auth(token), body: JSON.stringify(body) }), '수집하는 컴퓨터를 확인하지 못했어요.');
}
export async function fetchAiBotRunner(token: string, device: string, brandId?: string): Promise<AiBotRunnerView> {
  return jsonOrThrow(await fetch(`${API}/runner?device=${encodeURIComponent(device)}${brandId ? `&brand=${encodeURIComponent(brandId)}` : ''}`, { headers: auth(token) }), '수집하는 컴퓨터를 확인하지 못했어요.');
}
/** 봇 켜기·끄기 — 어느 컴퓨터에서 눌러도 수집하는 컴퓨터가 따른다 */
export async function setAiBotRunnerPower(token: string, body: { on: boolean; device: string }): Promise<AiBotRunnerView> {
  return jsonOrThrow(await fetch(`${API}/runner/power`, { method: 'POST', headers: auth(token), body: JSON.stringify(body) }), '봇을 켜거나 끄지 못했어요.');
}
export async function chooseAiBotRunner(token: string, body: { device: string; name: string; brandId?: string; clear?: boolean }): Promise<AiBotRunnerView> {
  return jsonOrThrow(await fetch(`${API}/runner/choose`, { method: 'POST', headers: auth(token), body: JSON.stringify(body) }), '수집하는 컴퓨터를 바꾸지 못했어요.');
}

/** 사람 호출 — 봇이 스스로 못 푸는 일(로그인 풀림 등). 같은 호출은 30분에 한 번만 나간다. test: 누른 사람에게만 */
export async function callAiBotHuman(
  token: string,
  body: { channel: 'soomgo' | 'miso'; reason: 'login' | 'window'; brandName?: string | null; test?: boolean },
): Promise<{ sent: number; skipped: boolean }> {
  return jsonOrThrow(await fetch(`${API}/alert`, { method: 'POST', headers: auth(token), body: JSON.stringify(body) }), '호출을 보내지 못했어요.');
}

/** 수집 점검 — 숨고 목록의 마지막 말과 관제에 저장된 말이 다른 방 */
/** 숨고 목록 줄의 고객번호·접속 중·즐겨찾기·고용 상태(확장이 화면 자료·실시간 신호에서 읽은 것) */
export type AiBotListMeta = { chatId: string; userId?: string | null; online?: boolean | null; onlineAt?: number | null; favorite?: boolean | null; hireStatus?: string | null; otherHire?: string | null; status?: string | null };
export async function checkAiBotRooms(token: string, rows: { chatId: string; preview: string }[], meta?: AiBotListMeta[]): Promise<{ checked: number; known: number; stale: string[] }> {
  return jsonOrThrow(await fetch(`${API}/rooms/check`, { method: 'POST', headers: auth(token), body: JSON.stringify({ rows, ...(meta?.length ? { meta } : {}) }) }), '수집 상태를 확인하지 못했어요.');
}

/** 숨고 즐겨찾기(하트) 켜고 끄기 — 수집 컴퓨터의 숨고 창이 처리하고 결과는 방 목록에 반영된다 */
export async function markAiBotRoomCallDone(token: string, id: string): Promise<void> {
  await jsonOrThrow(await fetch(`${API}/rooms/${id}/call-done`, { method: 'POST', headers: auth(token) }), '통화 완료로 바꾸지 못했어요.');
}
export async function setAiBotRoomFavorite(token: string, id: string, on: boolean): Promise<{ queued: boolean; favorite: boolean | null }> {
  return jsonOrThrow(await fetch(`${API}/rooms/${id}/favorite`, { method: 'POST', headers: auth(token), body: JSON.stringify({ on }) }), '즐겨찾기를 바꾸지 못했어요.');
}
export async function reportAiBotRoomFavorite(token: string, id: string, body: { favorite: boolean | null; error?: string }): Promise<void> {
  await jsonOrThrow(await fetch(`${API}/rooms/${id}/favorite/result`, { method: 'POST', headers: auth(token), body: JSON.stringify(body) }), '즐겨찾기 결과를 남기지 못했어요.');
}

/** 초안 다시 쓰기 — 지금 설정(방금 가르친 것 포함)으로 같은 고객 말에 초안을 새로 쓴다. 고객에게는 나가지 않는다 */
export async function redraftAiBotRoom(token: string, id: string): Promise<{ item: AiBotDraft; previous: string | null }> {
  return jsonOrThrow(await fetch(`${API}/rooms/${id}/redraft`, { method: 'POST', headers: auth(token) }), '초안을 다시 쓰지 못했어요.');
}
