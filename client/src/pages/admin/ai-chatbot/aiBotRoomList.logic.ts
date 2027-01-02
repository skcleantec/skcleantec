import type { AiBotRoomCard } from '../../../api/aiChatbot';

export const roomKey = (r: { channel: string; chatId: string }) => `${r.channel}:${r.chatId}`;

/** 바뀐 방만 받은 것을 목록에 끼운다 — 물어본 방인데 안 온 방은 끝났거나 빠진 방이라 지운다. 새로 바뀐 방이 앞(서버와 같은 순서) */
export function mergeRooms(list: AiBotRoomCard[], asked: readonly string[], got: AiBotRoomCard[]): AiBotRoomCard[] {
  const gone = new Set([...asked, ...got.map(roomKey)]);
  return [...got, ...list.filter((r) => !gone.has(roomKey(r)))];
}

const IDLE_MS = 10 * 60_000;
/** 우리가 답하고 10분이 지나면 「고객 답 기다림」 — 시간만 지나 바뀌는 상태라 서버에 묻지 않고 여기서 바꾼다(서버 roomState 와 같은 기준) */
export function ageRooms(list: AiBotRoomCard[], now: number): AiBotRoomCard[] {
  let changed = false;
  const next = list.map((r) => {
    if (r.state !== 'bot' && r.state !== 'marketer') return r;
    const our = r.lastOurAt ? Date.parse(r.lastOurAt) : 0;
    const cus = r.lastCustomerAt ? Date.parse(r.lastCustomerAt) : 0;
    if (now - (our <= cus ? cus + 1000 : our) <= IDLE_MS) return r;
    changed = true;
    return { ...r, state: 'idle' as const };
  });
  return changed ? next : list;
}

/**
 * 내가 「닫기」한 방인가 — 닫은 뒤 고객이 새로 말했으면(lastCustomerAt 이 더 나중) 다시 보인다.
 * hidden: 방 id → 닫은 시각
 */
export function isRoomHiddenForMe(room: Pick<AiBotRoomCard, 'id' | 'lastCustomerAt'>, hidden: Readonly<Record<string, string>>): boolean {
  const at = hidden[room.id];
  if (!at) return false;
  const closed = Date.parse(at);
  if (!Number.isFinite(closed)) return false;
  const spoke = room.lastCustomerAt ? Date.parse(room.lastCustomerAt) : 0;
  return !(spoke > closed);
}
