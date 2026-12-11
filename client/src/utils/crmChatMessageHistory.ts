/**
 * 숨고·미소 알림함 「받은 메시지 기록」 — 고객이 보낸 채팅만 시간순으로 남긴다.
 * 우리가 보낸 글·숨고/미소 안내(견적 읽음, 시스템 글)는 남기지 않는다(넣는 쪽에서 고객 글만 골라 넣는다).
 * 읽음·방 들어가기로 대기 알림이 사라져도 기록은 7일 동안 남는다. 이 PC 브라우저에만 저장한다.
 */
export type ChatHistoryPlatform = 'soomgo' | 'miso';

export type ChatHistoryEntry = {
  chatId: string;
  name: string;
  text: string;
  at: number;
};

const KEEP_MS = 7 * 24 * 60 * 60 * 1000;
const MAX = 400;

function key(platform: ChatHistoryPlatform, scope: string): string {
  return `crmChatHistory:${platform}:${scope || 'default'}`;
}

export function loadChatHistory(platform: ChatHistoryPlatform, scope: string): ChatHistoryEntry[] {
  try {
    const raw = window.localStorage.getItem(key(platform, scope));
    const list = raw ? (JSON.parse(raw) as ChatHistoryEntry[]) : [];
    if (!Array.isArray(list)) return [];
    const cut = Date.now() - KEEP_MS;
    return list.filter((e) => e && typeof e.chatId === 'string' && typeof e.text === 'string' && e.at >= cut);
  } catch {
    return [];
  }
}

function save(platform: ChatHistoryPlatform, scope: string, list: ChatHistoryEntry[]) {
  try {
    window.localStorage.setItem(key(platform, scope), JSON.stringify(list.slice(-MAX)));
  } catch {
    /* 저장 못 하면 이번 화면에서만 */
  }
}

function norm(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}

/**
 * 고객 글을 기록에 더한다 — 그 방의 바로 앞 기록과 글이 같으면(같은 미리보기를 다시 본 것) 넣지 않는다.
 * 더한 것이 있으면 새 목록을, 없으면 null 을 돌려준다.
 */
export function appendChatHistory(
  platform: ChatHistoryPlatform,
  scope: string,
  incoming: { chatId: string; name: string | null | undefined; text: string | null | undefined; at?: number }[],
): ChatHistoryEntry[] | null {
  if (!incoming.length) return null;
  const list = loadChatHistory(platform, scope);
  const lastByChat = new Map<string, string>();
  for (const e of list) lastByChat.set(e.chatId, norm(e.text));
  let changed = false;
  for (const row of incoming) {
    const chatId = String(row.chatId || '').trim();
    const text = norm(String(row.text || ''));
    if (!chatId || !text || text === '(채팅 미리보기)' || text === '(내용 없음)') continue;
    if (lastByChat.get(chatId) === text) continue;
    list.push({ chatId, name: norm(String(row.name || '')) || '(이름 미확인)', text: text.slice(0, 500), at: row.at ?? Date.now() });
    lastByChat.set(chatId, text);
    changed = true;
  }
  if (!changed) return null;
  save(platform, scope, list);
  return list.slice(-MAX);
}

export function clearChatHistory(platform: ChatHistoryPlatform, scope: string) {
  save(platform, scope, []);
}

export function formatHistoryTime(at: number): string {
  const d = new Date(at);
  const now = new Date();
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  const sameDay = d.toDateString() === now.toDateString();
  return sameDay ? `${hh}:${mm}` : `${d.getMonth() + 1}/${d.getDate()} ${hh}:${mm}`;
}
