import { shrinkImageForUpload } from '../utils/shrinkImageForUpload';
/** 텔레CRM 미소 전용 저장 문구·새 방 자동 메시지 — 숨고 저장 문구 API와 따로 쓴다. 모든 요청은 브랜드별이다. */
import type {
  MisoAutoMessageLogEntry,
  MisoAutoMessageResult,
  MisoMessagePresetDto,
  MisoMessageStep,
  MisoNewRoomAutoMessageSetting,
} from '@shared/misoMessagePresets';

const PRESETS = '/api/crm/miso-message-presets';
const LOG = '/api/crm/miso-auto-message-log';

export type { MisoMessagePresetDto, MisoMessageStep, MisoNewRoomAutoMessageSetting, MisoAutoMessageLogEntry };

function headers(token: string): HeadersInit {
  return { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };
}

function withBrand(path: string, operatingCompanyId: string, extra?: Record<string, string>): string {
  const q = new URLSearchParams({ operatingCompanyId, ...(extra ?? {}) });
  return `${path}?${q}`;
}

export class MisoApiError extends Error {
  readonly status: number;
  readonly code?: string;
  constructor(message: string, status: number, code?: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

async function call<T>(res: Response, fallback: string): Promise<T> {
  const data = (await res.json().catch(() => ({}))) as T & { error?: string; code?: string };
  if (!res.ok) throw new MisoApiError(data.error ?? fallback, res.status, data.code);
  return data;
}

export async function fetchMisoMessagePresets(
  token: string,
  operatingCompanyId: string,
  opts?: { scope?: 'work' | 'shared' | 'personal'; includeInactive?: boolean },
): Promise<MisoMessagePresetDto[]> {
  const extra: Record<string, string> = {};
  if (opts?.scope) extra.scope = opts.scope;
  if (opts?.includeInactive) extra.includeInactive = '1';
  const res = await fetch(withBrand(PRESETS, operatingCompanyId, extra), { headers: headers(token) });
  const data = await call<{ presets?: MisoMessagePresetDto[] }>(res, '미소 저장 문구를 불러오지 못했습니다.');
  return data.presets ?? [];
}

export async function createMisoMessagePreset(
  token: string,
  operatingCompanyId: string,
  input: { label: string; steps: MisoMessageStep[]; ownerScope?: 'shared' | 'personal'; sortOrder?: number },
): Promise<MisoMessagePresetDto> {
  const res = await fetch(withBrand(PRESETS, operatingCompanyId), {
    method: 'POST',
    headers: headers(token),
    body: JSON.stringify({ ...input, operatingCompanyId }),
  });
  return call<MisoMessagePresetDto>(res, '문구를 저장하지 못했습니다.');
}

export async function updateMisoMessagePreset(
  token: string,
  operatingCompanyId: string,
  id: string,
  patch: Partial<{ label: string; steps: MisoMessageStep[]; isActive: boolean; sortOrder: number; ownerScope: 'shared' | 'personal' }>,
): Promise<MisoMessagePresetDto> {
  const res = await fetch(withBrand(`${PRESETS}/${encodeURIComponent(id)}`, operatingCompanyId), {
    method: 'PATCH',
    headers: headers(token),
    body: JSON.stringify({ ...patch, operatingCompanyId }),
  });
  return call<MisoMessagePresetDto>(res, '문구를 고치지 못했습니다.');
}

export async function deleteMisoMessagePreset(
  token: string,
  operatingCompanyId: string,
  id: string,
  password: string,
): Promise<void> {
  const res = await fetch(withBrand(`${PRESETS}/${encodeURIComponent(id)}`, operatingCompanyId), {
    method: 'DELETE',
    headers: headers(token),
    body: JSON.stringify({ password, operatingCompanyId }),
  });
  await call<{ ok?: boolean }>(res, '문구를 지우지 못했습니다.');
}

export async function markMisoPresetUsed(token: string, operatingCompanyId: string, id: string): Promise<void> {
  const res = await fetch(withBrand(`${PRESETS}/${encodeURIComponent(id)}/used`, operatingCompanyId), {
    method: 'POST',
    headers: headers(token),
    body: JSON.stringify({ operatingCompanyId }),
  });
  await call(res, '사용 기록을 남기지 못했습니다.');
}

export async function uploadMisoPresetImage(token: string, operatingCompanyId: string, file: File): Promise<string> {
  const fd = new FormData();
  fd.append('image', await shrinkImageForUpload(file));
  const res = await fetch(withBrand(`${PRESETS}/upload-image`, operatingCompanyId), {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    body: fd,
  });
  const data = await call<{ url?: string }>(res, '사진을 올리지 못했습니다.');
  if (!data.url) throw new Error('사진 주소를 받지 못했습니다.');
  return data.url;
}

export async function fetchMisoNewRoomAutoMessage(
  token: string,
  operatingCompanyId: string,
): Promise<MisoNewRoomAutoMessageSetting> {
  const res = await fetch(withBrand(`${PRESETS}/auto-messages/new_room`, operatingCompanyId), { headers: headers(token) });
  return call<MisoNewRoomAutoMessageSetting>(res, '새 방 자동 메시지 설정을 불러오지 못했습니다.');
}

export async function updateMisoNewRoomAutoMessage(
  token: string,
  operatingCompanyId: string,
  input: { enabled: boolean; presetId: string | null },
): Promise<MisoNewRoomAutoMessageSetting> {
  const res = await fetch(withBrand(`${PRESETS}/auto-messages/new_room`, operatingCompanyId), {
    method: 'PUT',
    headers: headers(token),
    body: JSON.stringify({ ...input, operatingCompanyId }),
  });
  return call<MisoNewRoomAutoMessageSetting>(res, '새 방 자동 메시지 설정을 저장하지 못했습니다.');
}

/** 이미 자동 메시지를 보낸 방(chatId)만 돌려준다 */
export async function fetchMisoAutoMessageSentChatIds(
  token: string,
  operatingCompanyId: string,
  chatIds: string[],
): Promise<Set<string>> {
  if (chatIds.length === 0) return new Set();
  const res = await fetch(withBrand(LOG, operatingCompanyId, { chatIds: chatIds.join(',') }), { headers: headers(token) });
  const data = await call<{ chatIds?: string[] }>(res, '자동 메시지 기록을 불러오지 못했습니다.');
  return new Set(data.chatIds ?? []);
}

/** 보내기 직전 잠금. 다른 사람이 잡았거나 이미 보냈으면 409(MisoApiError.code CLAIMED·ALREADY_SENT) */
export async function claimMisoAutoMessage(token: string, operatingCompanyId: string, chatId: string): Promise<void> {
  const res = await fetch(`${LOG}/claim`, {
    method: 'POST',
    headers: headers(token),
    body: JSON.stringify({ operatingCompanyId, chatId }),
  });
  await call(res, '자동 메시지 잠금에 실패했습니다.');
}

export async function logMisoAutoMessage(
  token: string,
  input: {
    operatingCompanyId: string;
    chatId: string;
    title: string;
    serviceSummary: string;
    presetId: string | null;
    result: MisoAutoMessageResult;
    error?: string;
  },
): Promise<MisoAutoMessageLogEntry | null> {
  const res = await fetch(LOG, { method: 'POST', headers: headers(token), body: JSON.stringify(input) });
  if (res.status === 409) return null;
  return call<MisoAutoMessageLogEntry>(res, '자동 메시지 기록을 남기지 못했습니다.');
}

/** 저장 문구 → 연동 프로그램이 보내는 순서(글 한 줄 · 사진 한 장씩) */
export function misoPresetToSendSteps(steps: MisoMessageStep[]): ({ type: 'text'; text: string } | { type: 'image'; url: string })[] {
  const out: ({ type: 'text'; text: string } | { type: 'image'; url: string })[] = [];
  for (const st of steps) {
    if (st.type === 'text') {
      if (st.text.trim()) out.push({ type: 'text', text: st.text });
    } else {
      for (const url of st.urls) if (url) out.push({ type: 'image', url });
    }
  }
  return out;
}
