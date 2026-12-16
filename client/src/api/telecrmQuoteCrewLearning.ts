import type {
  TelecrmAiQuote,
  TelecrmAiQuoteChatMessage,
  TelecrmAiQuoteChatReply,
  TelecrmAiQuoteModelStatus,
  TelecrmAiQuoteGuidelineDto,
  TelecrmAiQuoteRuleDto,
  TelecrmAiQuoteRuleExample,
  TelecrmAiQuoteRuleParseResult,
  TelecrmAiQuoteRuleSpec,
} from '@shared/telecrmQuoteCrewLearning';

import type {
  TelecrmQuoteCrewLearningBackfillResult,
  TelecrmQuoteCrewLearningHints,
  TelecrmQuoteCrewLearningOverview,
  TelecrmPropertyChoiceOptions,
} from '@shared/telecrmQuoteCrewLearning';

const API = '/api/crm';

async function parseJson<T>(res: Response): Promise<T> {
  const data = (await res.json()) as T & { error?: string };
  if (!res.ok) throw new Error(data.error || res.statusText);
  return data;
}

export async function fetchTelecrmQuoteCrewLearningOverview(
  token: string,
): Promise<TelecrmQuoteCrewLearningOverview> {
  const res = await fetch(`${API}/quote-learning/overview`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  return parseJson<TelecrmQuoteCrewLearningOverview>(res);
}

export async function fetchTelecrmQuoteCrewLearningHints(
  token: string,
  query: {
    pyeong?: string;
    propertyType?: string;
    buildingType?: string;
    isOneRoom?: boolean;
    oneRoomLoft?: boolean | null;
    memoText?: string;
    /** 접수란 주소 — 지역 비율 규칙 */
    address?: string;
    roomCount?: string;
    bathroomCount?: string;
    balconyCount?: string;
    operatingCompanyId?: string;
    /** false 면 지침(2층) 판단을 기다리지 않는 빠른 답 — 답의 quote.judgePending 이 true 면 한 번 더 불러 반영한다 */
    judge?: boolean;
  },
): Promise<TelecrmQuoteCrewLearningHints> {
  const params = new URLSearchParams();
  if (query.pyeong?.trim()) params.set('pyeong', query.pyeong.trim());
  if (query.propertyType?.trim()) params.set('propertyType', query.propertyType.trim());
  if (query.buildingType?.trim()) params.set('buildingType', query.buildingType.trim());
  if (query.isOneRoom) params.set('isOneRoom', 'true');
  if (query.oneRoomLoft === true) params.set('oneRoomLoft', 'true');
  else if (query.oneRoomLoft === false) params.set('oneRoomLoft', 'false');
  if (query.memoText?.trim()) params.set('memoText', query.memoText.trim().slice(0, 2000));
  if (query.address?.trim()) params.set('address', query.address.trim().slice(0, 300));
  if (query.roomCount?.trim()) params.set('roomCount', query.roomCount.trim());
  if (query.bathroomCount?.trim()) params.set('bathroomCount', query.bathroomCount.trim());
  if (query.balconyCount?.trim()) params.set('balconyCount', query.balconyCount.trim());
  if (query.operatingCompanyId?.trim()) params.set('operatingCompanyId', query.operatingCompanyId.trim());
  if (query.judge === false) params.set('judge', '0');
  const qs = params.toString();
  const res = await fetch(`${API}/quote-learning/hints${qs ? `?${qs}` : ''}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  return parseJson<TelecrmQuoteCrewLearningHints>(res);
}

export type TelecrmQuoteCrewLearningBackfillResponse = TelecrmQuoteCrewLearningBackfillResult & {
  overview: TelecrmQuoteCrewLearningOverview;
};

export async function backfillTelecrmQuoteCrewLearning(
  token: string,
  /** 비우면 전체 접수를 학습 (서버가 500건씩 나눠 처리) */
  limit?: number,
): Promise<TelecrmQuoteCrewLearningBackfillResponse> {
  const res = await fetch(`${API}/quote-learning/backfill`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(limit != null ? { limit } : {}),
  });
  return parseJson<TelecrmQuoteCrewLearningBackfillResponse>(res);
}

/** 접수란 건축물 유형·건물 형태 선택지 — 손님 발주서와 같은 목록 */
export async function fetchTelecrmPropertyChoiceOptions(token: string): Promise<TelecrmPropertyChoiceOptions> {
  const res = await fetch(`${API}/quote-learning/property-options`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  return parseJson<TelecrmPropertyChoiceOptions>(res);
}

// ── AI 견적 — 말로 넣는 규칙 · 학습 상태 · 직접 물어보기 ──
function jsonHeaders(token: string) {
  return { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };
}

function brandQs(operatingCompanyId?: string | null): string {
  return operatingCompanyId ? `?operatingCompanyId=${encodeURIComponent(operatingCompanyId)}` : '';
}

export async function fetchTelecrmAiQuoteStatus(token: string, operatingCompanyId?: string | null) {
  const res = await fetch(`${API}/quote-learning/ai-quote/status${brandQs(operatingCompanyId)}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  return parseJson<TelecrmAiQuoteModelStatus>(res);
}

export async function fetchTelecrmAiQuoteRules(token: string) {
  const res = await fetch(`${API}/quote-learning/ai-quote/rules`, { headers: { Authorization: `Bearer ${token}` } });
  return parseJson<{ items: TelecrmAiQuoteRuleDto[] }>(res);
}

export async function parseTelecrmAiQuoteRule(token: string, text: string, operatingCompanyId?: string | null) {
  const res = await fetch(`${API}/quote-learning/ai-quote/rules/parse`, {
    method: 'POST',
    headers: jsonHeaders(token),
    body: JSON.stringify({ text, operatingCompanyId: operatingCompanyId ?? undefined }),
  });
  return parseJson<TelecrmAiQuoteRuleParseResult>(res);
}

export async function saveTelecrmAiQuoteRule(
  token: string,
  input: { text: string; spec: TelecrmAiQuoteRuleSpec; operatingCompanyId?: string | null; /** 학습 기록에 남길 출처 (없으면 「말로 가르치기」) */ learnSource?: string },
) {
  const res = await fetch(`${API}/quote-learning/ai-quote/rules`, {
    method: 'POST',
    headers: jsonHeaders(token),
    body: JSON.stringify({ ...input, operatingCompanyId: input.operatingCompanyId ?? undefined }),
  });
  return parseJson<{ rule: TelecrmAiQuoteRuleDto; examples: TelecrmAiQuoteRuleExample[]; status: TelecrmAiQuoteModelStatus }>(res);
}

export async function updateTelecrmAiQuoteRule(token: string, id: string, patch: { isActive?: boolean }) {
  const res = await fetch(`${API}/quote-learning/ai-quote/rules/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    headers: jsonHeaders(token),
    body: JSON.stringify(patch),
  });
  return parseJson<{ rule: TelecrmAiQuoteRuleDto; status: TelecrmAiQuoteModelStatus }>(res);
}

export async function fetchTelecrmAiQuoteGuidelines(token: string, operatingCompanyId?: string | null) {
  const res = await fetch(`${API}/quote-learning/ai-quote/guidelines${brandQs(operatingCompanyId)}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  return parseJson<{ items: TelecrmAiQuoteGuidelineDto[] }>(res);
}

export async function saveTelecrmAiQuoteGuideline(
  token: string,
  input: { text: string; operatingCompanyId?: string | null },
) {
  const res = await fetch(`${API}/quote-learning/ai-quote/guidelines`, {
    method: 'POST',
    headers: jsonHeaders(token),
    body: JSON.stringify({ text: input.text, operatingCompanyId: input.operatingCompanyId ?? undefined }),
  });
  return parseJson<{ item: TelecrmAiQuoteGuidelineDto }>(res);
}

export async function updateTelecrmAiQuoteGuideline(
  token: string,
  id: string,
  patch: { text?: string; isActive?: boolean; sortOrder?: number },
) {
  const res = await fetch(`${API}/quote-learning/ai-quote/guidelines/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    headers: jsonHeaders(token),
    body: JSON.stringify(patch),
  });
  return parseJson<{ item: TelecrmAiQuoteGuidelineDto }>(res);
}

export async function deleteTelecrmAiQuoteGuideline(token: string, id: string) {
  const res = await fetch(`${API}/quote-learning/ai-quote/guidelines/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${token}` },
  });
  return parseJson<{ ok: true }>(res);
}

export async function deleteTelecrmAiQuoteRule(token: string, id: string) {
  const res = await fetch(`${API}/quote-learning/ai-quote/rules/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${token}` },
  });
  return parseJson<{ ok: true; status: TelecrmAiQuoteModelStatus }>(res);
}

export async function previewTelecrmAiQuote(
  token: string,
  input: {
    pyeong: number;
    roomCount?: number | null;
    bathroomCount?: number | null;
    balconyCount?: number | null;
    isOneRoom?: boolean;
    oneRoomLoft?: boolean | null;
    memoText?: string | null;
    address?: string | null;
    propertyType?: string | null;
    operatingCompanyId?: string | null;
  },
) {
  const res = await fetch(`${API}/quote-learning/ai-quote/preview`, {
    method: 'POST',
    headers: jsonHeaders(token),
    body: JSON.stringify(input),
  });
  return parseJson<{ quote: TelecrmAiQuote | null }>(res);
}

export async function resolveTelecrmArea(
  token: string,
  input: {
    raw: string;
    buildingType?: string;
    propertyType?: string;
    address?: string;
    operatingCompanyId?: string | null;
    roomCount?: number | null;
    bathroomCount?: number | null;
    isOneRoom?: boolean | null;
    roomText?: string | null;
  },
) {
  const res = await fetch(`${API}/quote-learning/area/resolve`, {
    method: 'POST',
    headers: jsonHeaders(token),
    body: JSON.stringify(input),
  });
  return parseJson<import('@shared/telecrmAreaResolve').TelecrmAreaResolveResult>(res);
}

export async function saveTelecrmAreaCase(
  token: string,
  input: {
    address: string;
    customerValue: number;
    customerMark?: string | null;
    supplyPyeong: number;
    operatingCompanyId?: string | null;
  },
) {
  const res = await fetch(`${API}/quote-learning/area/cases`, {
    method: 'POST',
    headers: jsonHeaders(token),
    body: JSON.stringify(input),
  });
  return parseJson<{ saved: boolean }>(res);
}

export async function fetchTelecrmAreaRules(token: string, operatingCompanyId?: string | null) {
  const q = operatingCompanyId ? `?operatingCompanyId=${encodeURIComponent(operatingCompanyId)}` : '';
  const res = await fetch(`${API}/quote-learning/area/rules${q}`, { headers: { Authorization: `Bearer ${token}` } });
  return parseJson<{ caseCount: number; items: import('@shared/telecrmAreaResolve').TelecrmAreaRuleDto[] }>(res);
}

export async function saveTelecrmAreaRule(
  token: string,
  input: { spec: import('@shared/telecrmAreaResolve').TelecrmAreaRuleSpec; operatingCompanyId?: string | null },
) {
  const res = await fetch(`${API}/quote-learning/area/rules`, {
    method: 'POST',
    headers: jsonHeaders(token),
    body: JSON.stringify(input),
  });
  return parseJson<{ rule: import('@shared/telecrmAreaResolve').TelecrmAreaRuleDto }>(res);
}

export async function updateTelecrmAreaRule(
  token: string,
  id: string,
  patch: { isActive: boolean },
  operatingCompanyId?: string | null,
) {
  const res = await fetch(`${API}/quote-learning/area/rules/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    headers: jsonHeaders(token),
    body: JSON.stringify({ ...patch, operatingCompanyId: operatingCompanyId ?? undefined }),
  });
  return parseJson<{ ok: true }>(res);
}

export async function deleteTelecrmAreaRule(token: string, id: string, password: string) {
  const res = await fetch(`${API}/quote-learning/area/rules/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    headers: jsonHeaders(token),
    body: JSON.stringify({ password }),
  });
  return parseJson<{ ok: true }>(res);
}

export type TelecrmAiQuoteBaseRowDto = {
  id: string;
  sortOrder: number;
  isActive: boolean;
  label: string;
  kind: 'fixed' | 'perPyeong';
  amountWon: number;
  condition: string;
};

export type TelecrmAiQuoteCorrectionItem = {
  baseRowId: string;
  label: string;
  tableAmountWon: number;
  sentAmountWon: number;
  count: number;
  lastAt: string;
};

export async function fetchTelecrmAiQuoteBaseRows(token: string) {
  const res = await fetch(`${API}/quote-learning/ai-quote/base-rows`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  return parseJson<{ items: TelecrmAiQuoteBaseRowDto[] }>(res);
}

export async function updateTelecrmAiQuoteBaseRow(
  token: string,
  id: string,
  patch: { amountWon?: number; isActive?: boolean },
) {
  const res = await fetch(`${API}/quote-learning/ai-quote/base-rows/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    headers: jsonHeaders(token),
    body: JSON.stringify(patch),
  });
  return parseJson<{ ok: true }>(res);
}

export async function fetchTelecrmAiQuoteCorrections(token: string) {
  const res = await fetch(`${API}/quote-learning/ai-quote/corrections`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  return parseJson<{ items: TelecrmAiQuoteCorrectionItem[] }>(res);
}

export async function applyTelecrmAiQuoteCorrection(token: string, baseRowId: string, amountWon: number) {
  const res = await fetch(`${API}/quote-learning/ai-quote/corrections/${encodeURIComponent(baseRowId)}/apply`, {
    method: 'POST',
    headers: jsonHeaders(token),
    body: JSON.stringify({ amountWon }),
  });
  return parseJson<{ ok: true }>(res);
}

export async function dismissTelecrmAiQuoteCorrection(token: string, baseRowId: string, sentAmountWon: number) {
  const res = await fetch(`${API}/quote-learning/ai-quote/corrections/${encodeURIComponent(baseRowId)}/dismiss`, {
    method: 'POST',
    headers: jsonHeaders(token),
    body: JSON.stringify({ sentAmountWon }),
  });
  return parseJson<{ ok: true }>(res);
}

export async function fetchTelecrmAiQuoteLoft(token: string, operatingCompanyId?: string | null) {
  const q = operatingCompanyId ? `?operatingCompanyId=${encodeURIComponent(operatingCompanyId)}` : '';
  const res = await fetch(`${API}/quote-learning/ai-quote/loft${q}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  return parseJson<{ amountWon: number }>(res);
}

export async function saveTelecrmAiQuoteLoft(token: string, amountWon: number, operatingCompanyId?: string | null) {
  const res = await fetch(`${API}/quote-learning/ai-quote/loft`, {
    method: 'PUT',
    headers: jsonHeaders(token),
    body: JSON.stringify({ amountWon, operatingCompanyId: operatingCompanyId ?? undefined }),
  });
  return parseJson<{ amountWon: number }>(res);
}

export async function chatTelecrmAiQuoteRule(
  token: string,
  messages: TelecrmAiQuoteChatMessage[],
  operatingCompanyId?: string | null,
) {
  const res = await fetch(`${API}/quote-learning/ai-quote/rules/chat`, {
    method: 'POST',
    headers: jsonHeaders(token),
    body: JSON.stringify({ messages, operatingCompanyId: operatingCompanyId ?? undefined }),
  });
  return parseJson<TelecrmAiQuoteChatReply>(res);
}

/** 접수란 보조 체크 칸 (AI 견적 규칙이 보는 체크) */
export async function fetchTelecrmAiQuoteCheckFields(token: string) {
  const res = await fetch(`${API}/quote-learning/ai-quote/check-fields`, { headers: { Authorization: `Bearer ${token}` } });
  return parseJson<{ items: import('@shared/telecrmQuoteCrewLearning').TelecrmAiQuoteCheckFieldDto[] }>(res);
}

export async function addTelecrmAiQuoteCheckField(token: string, label: string) {
  const res = await fetch(`${API}/quote-learning/ai-quote/check-fields`, { method: 'POST', headers: jsonHeaders(token), body: JSON.stringify({ label }) });
  return parseJson<{ item: import('@shared/telecrmQuoteCrewLearning').TelecrmAiQuoteCheckFieldDto }>(res);
}

export async function removeTelecrmAiQuoteCheckField(token: string, id: string) {
  const res = await fetch(`${API}/quote-learning/ai-quote/check-fields/${encodeURIComponent(id)}`, { method: 'DELETE', headers: { Authorization: `Bearer ${token}` } });
  return parseJson<{ ok: true }>(res);
}

/** 대화에서 정한 바꾸기(규칙·지침 고치기·끄기·지우기, 기준표·복층 금액, 체크 칸)와 새 지침을 적용 */
export async function applyTelecrmAiQuoteEdits(
  token: string,
  edits: import('@shared/telecrmQuoteCrewLearning').TelecrmAiQuoteEdit[],
  operatingCompanyId?: string | null,
  learn?: { learnSource?: string; instruction?: string },
  guidelines?: import('@shared/telecrmQuoteCrewLearning').TelecrmAiQuoteGuidelineDraft[],
) {
  const res = await fetch(`${API}/quote-learning/ai-quote/chat/apply${brandQs(operatingCompanyId)}`, {
    method: 'POST',
    headers: jsonHeaders(token),
    body: JSON.stringify({ edits, ...(guidelines?.length ? { guidelines } : {}), ...(learn ?? {}) }),
  });
  return parseJson<{ applied: string[]; failed: string[]; status: TelecrmAiQuoteModelStatus }>(res);
}

/** 학습 기록 — 가르칠 때마다 무엇이 어떻게 바뀌었는지 */
export async function fetchTelecrmAiQuoteLearnLog(token: string) {
  const res = await fetch(`${API}/quote-learning/ai-quote/learn-log`, { headers: { Authorization: `Bearer ${token}` } });
  return parseJson<{ items: import('@shared/telecrmQuoteCrewLearning').TelecrmAiQuoteLearnLogDto[] }>(res);
}

/** AI 견적 학습 내용이 바뀌었을 때 같은 화면의 다른 카드도 다시 읽게 하는 신호 */
export const TELECRM_AI_QUOTE_CHANGED_EVENT = 'cb:ai-quote-learn-changed';
export function notifyTelecrmAiQuoteChanged(): void {
  window.dispatchEvent(new Event(TELECRM_AI_QUOTE_CHANGED_EVENT));
}
