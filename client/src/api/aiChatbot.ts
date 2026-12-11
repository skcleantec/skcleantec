import {
  sanitizeAiChatbotSettings,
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

export async function fetchAiChatbotSettings(token: string): Promise<{ settings: AiChatbotSettings; canEdit: boolean }> {
  const res = await fetch(`${API}/settings`, { headers: authHeaders(token) });
  if (!res.ok) await fail(res, 'AI 상담봇 설정을 불러오지 못했어요.');
  const j = (await res.json()) as { settings?: unknown; canEdit?: boolean };
  return { settings: sanitizeAiChatbotSettings(j.settings), canEdit: j.canEdit === true };
}

export async function saveAiChatbotSettings(token: string, settings: AiChatbotSettings): Promise<AiChatbotSettings> {
  const res = await fetch(`${API}/settings`, { method: 'PUT', headers: authHeaders(token), body: JSON.stringify({ settings }) });
  if (!res.ok) await fail(res, '설정을 저장하지 못했어요.');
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
  patch: Partial<{ kind: AiChatbotDocKind; title: string; body: string; isActive: boolean }>,
): Promise<void> {
  const res = await fetch(`${API}/knowledge/${encodeURIComponent(id)}`, { method: 'PATCH', headers: authHeaders(token), body: JSON.stringify(patch) });
  if (!res.ok) await fail(res, '자료를 고치지 못했어요.');
}

export async function deleteAiChatbotDoc(token: string, id: string): Promise<void> {
  const res = await fetch(`${API}/knowledge/${encodeURIComponent(id)}`, { method: 'DELETE', headers: authHeaders(token) });
  if (!res.ok) await fail(res, '자료를 지우지 못했어요.');
}
