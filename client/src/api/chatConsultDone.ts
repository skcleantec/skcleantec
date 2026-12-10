import { crmWorkBrandQueryString } from '../utils/crmWorkBrandQuery';

export type ChatConsultPlatform = 'soomgo' | 'miso';

/** 숨고·미소 채팅방 「상담완료」 — 그 방 고객의 부재·보류를 상담완료로(없으면 만든다). undo 면 되돌린다 */
export async function setChatConsultDone(
  token: string,
  body: { platform: ChatConsultPlatform; chatId: string; nickname?: string; customerName?: string; undo?: boolean },
  operatingCompanyId?: string | null,
): Promise<{ ok: boolean; done: boolean; changed: number; created: boolean }> {
  const res = await fetch(`/api/crm/chat-consult-done${crmWorkBrandQueryString(operatingCompanyId)}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = (await res.json().catch(() => ({}))) as { ok?: boolean; done?: boolean; changed?: number; created?: boolean; error?: string };
  if (!res.ok) throw new Error(data.error ?? '상담완료로 바꾸지 못했어요.');
  return { ok: true, done: Boolean(data.done), changed: data.changed ?? 0, created: Boolean(data.created) };
}
