/**
 * 숨고 채팅방 번호는 「방 번호 + 이름(닉네임)」이 같을 때만 그 고객의 것으로 본다.
 * 방 번호만 믿으면, 다른 고객을 접수란에 올린 채 저장할 때 엉뚱한 방 번호가 그 고객 기록에 붙는다.
 */

/** 방에 도착했지만 그 방 닉네임을 아직 확인하지 못함 — 확인될 때까지 방 번호를 쓰지 않는다 */
export const SOOMGO_ROOM_NICK_UNVERIFIED = '\u0000unverified';

/** 공백을 빼고 소문자로(서버 soomgoNicknameKey 와 같은 기준) */
export function crmChatNameKey(raw: string | null | undefined): string {
  return (raw ?? '').replace(/\s+/g, '').toLowerCase();
}

/** 방 닉네임이 고객 이름들(닉네임·고객명) 가운데 하나와 같은가 */
export function crmChatRoomNameMatches(roomNick: string | null | undefined, names: Array<string | null | undefined>): boolean {
  const key = crmChatNameKey(roomNick);
  if (key.length < 2) return false;
  return names.some((name) => crmChatNameKey(name) === key);
}

/**
 * 지금 접수란 고객에게 쓸 채팅 키.
 * - 미소(miso:)는 고객번호 자체가 고객이라 그대로 쓴다.
 * - 숨고(sg:)는 방 닉네임이 접수란 닉네임·고객명과 같을 때만 쓴다.
 * - roomNick 이 null 이면 닉네임을 알 수 없는 예전 방식 — 그대로 쓴다.
 */
export function crmChatKeyForCustomer(
  rawKey: string,
  roomNick: string | null,
  names: Array<string | null | undefined>,
): string {
  if (!rawKey) return '';
  if (!rawKey.startsWith('sg:')) return rawKey;
  if (roomNick == null) return rawKey;
  if (roomNick === SOOMGO_ROOM_NICK_UNVERIFIED) return '';
  return crmChatRoomNameMatches(roomNick, names) ? rawKey : '';
}
