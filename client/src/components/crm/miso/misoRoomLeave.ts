/**
 * 미소 전용 — LD플레이어에서 채팅방을 나가거나 다른 방으로 옮겼는지 판단한다.
 * 숨고(utils/crmSoomgoRoomLeave)와 같은 규칙이지만 서로 영향을 주지 않게 따로 둔다.
 */
import type { MisoRoomState } from '@shared/misoBridge';

export type MisoRoomSnapshot = {
  inRoom: boolean;
  chatId: string | null;
};

/** CRM이 직접 옮긴 직후. 다른 방으로 연 것만 제외하고, 목록으로 나간 것은 비운다. */
export type MisoSelfNavKind = 'open-room' | 'return-list' | 'auto-send';

export type MisoRoomLeaveDecision = 'clear-list' | 'clear-room' | 'keep' | 'defer' | 'noop';

export function misoRoomSnapshot(room: MisoRoomState | null | undefined): MisoRoomSnapshot {
  const inRoom = room?.pageMode === 'chat_room';
  const chatId = inRoom ? room?.chatId?.trim() || null : null;
  return { inRoom, chatId };
}

/**
 * - 방→목록, 사용자가 방→다른 방: 내용이 있으면 비움
 * - CRM이 연 방(open-room)·자동 메시지(auto-send)·「목록으로」(return-list): 유지
 * - 가져오기·보내기 중: 보류
 * - 내용 없음: 비우지 않음
 */
export function decideMisoRoomLeave(input: {
  prev: MisoRoomSnapshot | null;
  next: MisoRoomSnapshot;
  hasContent: boolean;
  busy: boolean;
  selfNav: MisoSelfNavKind | null;
}): MisoRoomLeaveDecision {
  if (input.busy) return 'defer';
  if (!input.prev) return 'keep';
  if (input.selfNav === 'return-list' || input.selfNav === 'auto-send') return 'keep';

  const leftRoom = input.prev.inRoom && !input.next.inRoom;
  const switchedRoom =
    input.prev.inRoom &&
    input.next.inRoom &&
    Boolean(input.prev.chatId) &&
    Boolean(input.next.chatId) &&
    input.prev.chatId !== input.next.chatId;

  if (switchedRoom && input.selfNav === 'open-room') return 'keep';
  if (!leftRoom && !switchedRoom) return 'keep';
  if (!input.hasContent) return 'noop';
  if (leftRoom) return 'clear-list';
  return 'clear-room';
}
