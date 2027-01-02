import { shrinkImageForUpload } from '../utils/shrinkImageForUpload';
import type {
  SoomgoMessagePresetDto,
  SoomgoMessageStep,
  SoomgoAutoMessagePresetDto,
  SoomgoQuoteAutoMessagePresetDto,
  SoomgoQuoteSetPresetDto,
  SoomgoCallAutoMessagePresetDto,
} from '@shared/soomgoMessagePresets';
import type { SoomgoIntakeAutoTriggerKind } from '@shared/soomgoMessagePresets';

const API = '/api/crm';

/** 숨고 문구(프리셋)를 고치면 알린다 — 숨고 창 「내 문구」 줄을 바로 새로 */
export const SOOMGO_PRESETS_CHANGED_EVENT = 'crm-soomgo-presets-changed';
function notifyPresetsChanged(): void {
  try {
    window.dispatchEvent(new Event(SOOMGO_PRESETS_CHANGED_EVENT));
  } catch {
    /* 화면 밖에서 부르면 무시 */
  }
}

function authHeaders(token: string): HeadersInit {
  return { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };
}

export type { SoomgoMessagePresetDto, SoomgoMessageStep };

export async function fetchTelecrmSoomgoMessagePresets(
  token: string,
  opts?: { scope?: 'work' | 'shared' | 'personal'; includeInactive?: boolean },
): Promise<{ presets: SoomgoMessagePresetDto[] }> {
  const q = new URLSearchParams();
  if (opts?.scope) q.set('scope', opts.scope);
  if (opts?.includeInactive) q.set('includeInactive', '1');
  const res = await fetch(`${API}/soomgo-message-presets?${q}`, { headers: authHeaders(token) });
  const data = (await res.json()) as { error?: string; presets?: SoomgoMessagePresetDto[] };
  if (!res.ok) throw new Error(data.error ?? '숨고 메시지 프리셋을 불러올 수 없습니다.');
  return { presets: data.presets ?? [] };
}

export async function createTelecrmSoomgoMessagePreset(
  token: string,
  input: {
    label: string;
    steps: SoomgoMessageStep[];
    ownerScope?: 'shared' | 'personal';
    sortOrder?: number;
  },
): Promise<SoomgoMessagePresetDto> {
  const res = await fetch(`${API}/soomgo-message-presets`, {
    method: 'POST',
    headers: authHeaders(token),
    body: JSON.stringify(input),
  });
  const data = (await res.json()) as SoomgoMessagePresetDto & { error?: string };
  if (!res.ok) throw new Error(data.error ?? '프리셋 추가 실패');
  notifyPresetsChanged();
  return data;
}

export type SoomgoPresetUseState = {
  presetId: string;
  favorite: boolean;
  useCount: number;
  lastUsedAt: string | null;
};

export async function fetchTelecrmSoomgoPresetUseStates(token: string): Promise<SoomgoPresetUseState[]> {
  const res = await fetch(`${API}/soomgo-message-presets/use-states`, { headers: authHeaders(token) });
  const data = (await res.json()) as { error?: string; states?: SoomgoPresetUseState[] };
  if (!res.ok) throw new Error(data.error ?? '문구 기록을 불러오지 못했어요.');
  return data.states ?? [];
}

export async function markTelecrmSoomgoPresetUsed(token: string, id: string): Promise<SoomgoPresetUseState> {
  const res = await fetch(`${API}/soomgo-message-presets/${id}/used`, {
    method: 'POST',
    headers: authHeaders(token),
  });
  const data = (await res.json()) as SoomgoPresetUseState & { error?: string };
  if (!res.ok) throw new Error(data.error ?? '사용 기록을 남기지 못했어요.');
  return data;
}

export async function setTelecrmSoomgoPresetFavorite(
  token: string,
  id: string,
  favorite: boolean,
): Promise<SoomgoPresetUseState> {
  const res = await fetch(`${API}/soomgo-message-presets/${id}/favorite`, {
    method: 'PUT',
    headers: authHeaders(token),
    body: JSON.stringify({ favorite }),
  });
  const data = (await res.json()) as SoomgoPresetUseState & { error?: string };
  if (!res.ok) throw new Error(data.error ?? '즐겨찾기를 바꾸지 못했어요.');
  return data;
}

export async function updateTelecrmSoomgoMessagePreset(
  token: string,
  id: string,
  patch: Partial<Pick<SoomgoMessagePresetDto, 'label' | 'steps' | 'slotNumber' | 'sortOrder' | 'isActive'>> & {
    ownerScope?: 'shared' | 'personal';
  },
): Promise<SoomgoMessagePresetDto> {
  const res = await fetch(`${API}/soomgo-message-presets/${id}`, {
    method: 'PATCH',
    headers: authHeaders(token),
    body: JSON.stringify(patch),
  });
  const data = (await res.json()) as SoomgoMessagePresetDto & { error?: string };
  if (!res.ok) throw new Error(data.error ?? '프리셋 수정 실패');
  notifyPresetsChanged();
  return data;
}

export async function deleteTelecrmSoomgoMessagePreset(token: string, id: string, password: string): Promise<void> {
  const res = await fetch(`${API}/soomgo-message-presets/${id}`, {
    method: 'DELETE',
    headers: authHeaders(token),
    body: JSON.stringify({ password }),
  });
  const data = (await res.json()) as { error?: string };
  if (!res.ok) throw new Error(data.error ?? '프리셋 삭제 실패');
  notifyPresetsChanged();
}

export async function fetchTelecrmSoomgoAutoMessages(
  token: string,
  operatingCompanyId?: string | null,
): Promise<{
  items: SoomgoAutoMessagePresetDto[];
  fallbackFromDefault?: boolean;
}> {
  const q = new URLSearchParams();
  if (operatingCompanyId) q.set('operatingCompanyId', operatingCompanyId);
  const res = await fetch(`${API}/soomgo-message-presets/auto-messages?${q}`, { headers: authHeaders(token) });
  const data = (await res.json()) as {
    error?: string;
    items?: SoomgoAutoMessagePresetDto[];
    fallbackFromDefault?: boolean;
  };
  if (!res.ok) throw new Error(data.error ?? '자동 메시지 설정을 불러올 수 없습니다.');
  return { items: data.items ?? [], fallbackFromDefault: data.fallbackFromDefault };
}

export async function resolveTelecrmSoomgoIntakeAutoMessageForSend(
  token: string,
  triggerKind: SoomgoIntakeAutoTriggerKind,
  operatingCompanyId?: string | null,
): Promise<{ item: SoomgoAutoMessagePresetDto | null }> {
  const q = new URLSearchParams({ triggerKind });
  if (operatingCompanyId) q.set('operatingCompanyId', operatingCompanyId);
  const res = await fetch(`${API}/soomgo-message-presets/auto-messages/resolve?${q}`, {
    headers: authHeaders(token),
  });
  const data = (await res.json()) as {
    error?: string;
    item?: SoomgoAutoMessagePresetDto | null;
  };
  if (!res.ok) throw new Error(data.error ?? '자동 메시지를 불러올 수 없습니다.');
  return { item: data.item ?? null };
}

export async function updateTelecrmSoomgoAutoMessage(
  token: string,
  triggerKind: SoomgoIntakeAutoTriggerKind,
  input: { steps: SoomgoMessageStep[]; isActive: boolean; operatingCompanyId?: string | null },
): Promise<SoomgoAutoMessagePresetDto> {
  const res = await fetch(`${API}/soomgo-message-presets/auto-messages/${encodeURIComponent(triggerKind)}`, {
    method: 'PUT',
    headers: authHeaders(token),
    body: JSON.stringify(input),
  });
  const data = (await res.json()) as SoomgoAutoMessagePresetDto & { error?: string };
  if (!res.ok) throw new Error(data.error ?? '자동 메시지 저장 실패');
  return data;
}

export async function fetchTelecrmSoomgoQuoteAutoMessage(
  token: string,
  operatingCompanyId?: string | null,
): Promise<{
  item: SoomgoQuoteAutoMessagePresetDto;
  fallbackFromDefault?: boolean;
  defaultItem?: SoomgoQuoteAutoMessagePresetDto;
}> {
  const q = new URLSearchParams();
  if (operatingCompanyId) q.set('operatingCompanyId', operatingCompanyId);
  const res = await fetch(`${API}/soomgo-message-presets/auto-messages/auto_quote?${q}`, {
    headers: authHeaders(token),
  });
  const data = (await res.json()) as {
    error?: string;
    item?: SoomgoQuoteAutoMessagePresetDto;
    fallbackFromDefault?: boolean;
    defaultItem?: SoomgoQuoteAutoMessagePresetDto;
  };
  if (!res.ok) throw new Error(data.error ?? '견적보내기 설정을 불러올 수 없습니다.');
  if (!data.item) throw new Error('견적보내기 설정을 불러올 수 없습니다.');
  return {
    item: data.item,
    fallbackFromDefault: data.fallbackFromDefault,
    defaultItem: data.defaultItem,
  };
}

export async function resolveTelecrmSoomgoQuoteAutoMessageForSend(
  token: string,
  operatingCompanyId?: string | null,
): Promise<{ item: SoomgoQuoteAutoMessagePresetDto | null }> {
  const q = new URLSearchParams();
  if (operatingCompanyId) q.set('operatingCompanyId', operatingCompanyId);
  const res = await fetch(`${API}/soomgo-message-presets/auto-messages/auto_quote/resolve?${q}`, {
    headers: authHeaders(token),
  });
  const data = (await res.json()) as {
    error?: string;
    item?: SoomgoQuoteAutoMessagePresetDto | null;
  };
  if (!res.ok) throw new Error(data.error ?? '견적보내기 서식을 불러올 수 없습니다.');
  return { item: data.item ?? null };
}

/** 「견적 세트」 뒤 문구(브랜드별) — 설정 화면용 */
export async function fetchTelecrmSoomgoQuoteSet(token: string, operatingCompanyId: string): Promise<{ item: SoomgoQuoteSetPresetDto }> {
  const q = new URLSearchParams({ operatingCompanyId });
  const res = await fetch(`${API}/soomgo-message-presets/auto-messages/auto_quote_set?${q}`, { headers: authHeaders(token) });
  const data = (await res.json()) as { error?: string; item?: SoomgoQuoteSetPresetDto };
  if (!res.ok || !data.item) throw new Error(data.error ?? '견적 세트 설정을 불러올 수 없습니다.');
  return { item: data.item };
}

/** 보낼 때 — 켜져 있고 문구가 있을 때만 item, 아니면 null(단추 숨김) */
export async function resolveTelecrmSoomgoQuoteSetForSend(token: string, operatingCompanyId?: string | null): Promise<{ item: SoomgoQuoteSetPresetDto | null }> {
  const q = new URLSearchParams();
  if (operatingCompanyId) q.set('operatingCompanyId', operatingCompanyId);
  const res = await fetch(`${API}/soomgo-message-presets/auto-messages/auto_quote_set/resolve?${q}`, { headers: authHeaders(token) });
  const data = (await res.json()) as { error?: string; item?: SoomgoQuoteSetPresetDto | null };
  if (!res.ok) throw new Error(data.error ?? '견적 세트 문구를 불러올 수 없습니다.');
  return { item: data.item ?? null };
}

export async function updateTelecrmSoomgoQuoteSet(token: string, input: { steps: SoomgoMessageStep[]; isActive: boolean; operatingCompanyId: string }): Promise<SoomgoQuoteSetPresetDto> {
  const res = await fetch(`${API}/soomgo-message-presets/auto-messages/auto_quote_set`, { method: 'PUT', headers: authHeaders(token), body: JSON.stringify(input) });
  const data = (await res.json()) as SoomgoQuoteSetPresetDto & { error?: string };
  if (!res.ok) throw new Error(data.error ?? '견적 세트 저장 실패');
  return data;
}

export async function updateTelecrmSoomgoQuoteAutoMessage(
  token: string,
  input: {
    steps: SoomgoMessageStep[];
    isActive: boolean;
    paybackWon?: number | null;
    operatingCompanyId?: string | null;
  },
): Promise<SoomgoQuoteAutoMessagePresetDto> {
  const res = await fetch(`${API}/soomgo-message-presets/auto-messages/auto_quote`, {
    method: 'PUT',
    headers: authHeaders(token),
    body: JSON.stringify(input),
  });
  const data = (await res.json()) as SoomgoQuoteAutoMessagePresetDto & { error?: string };
  if (!res.ok) throw new Error(data.error ?? '견적보내기 설정 저장 실패');
  return data;
}

export async function fetchTelecrmSoomgoCallAutoMessage(
  token: string,
  operatingCompanyId?: string | null,
): Promise<{
  item: SoomgoCallAutoMessagePresetDto;
  fallbackFromDefault?: boolean;
  defaultItem?: SoomgoCallAutoMessagePresetDto;
}> {
  const q = new URLSearchParams();
  if (operatingCompanyId) q.set('operatingCompanyId', operatingCompanyId);
  const res = await fetch(`${API}/soomgo-message-presets/auto-messages/call?${q}`, {
    headers: authHeaders(token),
  });
  const data = (await res.json()) as {
    error?: string;
    item?: SoomgoCallAutoMessagePresetDto;
    fallbackFromDefault?: boolean;
    defaultItem?: SoomgoCallAutoMessagePresetDto;
  };
  if (!res.ok) throw new Error(data.error ?? '통화 자동 안내 설정을 불러올 수 없습니다.');
  if (!data.item) throw new Error('통화 자동 안내 설정을 불러올 수 없습니다.');
  return {
    item: data.item,
    fallbackFromDefault: data.fallbackFromDefault,
    defaultItem: data.defaultItem,
  };
}

export async function resolveTelecrmSoomgoCallAutoMessageForSend(
  token: string,
  operatingCompanyId?: string | null,
): Promise<{ item: SoomgoCallAutoMessagePresetDto | null }> {
  const q = new URLSearchParams();
  if (operatingCompanyId) q.set('operatingCompanyId', operatingCompanyId);
  const res = await fetch(`${API}/soomgo-message-presets/auto-messages/call/resolve?${q}`, {
    headers: authHeaders(token),
  });
  const data = (await res.json()) as {
    error?: string;
    item?: SoomgoCallAutoMessagePresetDto | null;
  };
  if (!res.ok) throw new Error(data.error ?? '통화 자동 안내를 불러올 수 없습니다.');
  return { item: data.item ?? null };
}

export async function updateTelecrmSoomgoCallAutoMessage(
  token: string,
  input: {
    steps: SoomgoMessageStep[];
    isActive: boolean;
    operatingCompanyId?: string | null;
  },
): Promise<SoomgoCallAutoMessagePresetDto> {
  const res = await fetch(`${API}/soomgo-message-presets/auto-messages/call`, {
    method: 'PUT',
    headers: authHeaders(token),
    body: JSON.stringify(input),
  });
  const data = (await res.json()) as SoomgoCallAutoMessagePresetDto & { error?: string };
  if (!res.ok) throw new Error(data.error ?? '통화 자동 안내 저장 실패');
  return data;
}

export async function uploadTelecrmSoomgoPresetImage(token: string, file: File): Promise<string> {
  const fd = new FormData();
  fd.append('image', await shrinkImageForUpload(file));
  const res = await fetch(`${API}/soomgo-message-presets/upload-image`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    body: fd,
  });
  const data = (await res.json()) as { url?: string; error?: string };
  if (!res.ok) throw new Error(data.error ?? '이미지 업로드 실패');
  if (!data.url) throw new Error('이미지 URL을 받지 못했습니다.');
  return data.url;
}
