import assert from 'node:assert/strict';
import test from 'node:test';
import type { AiBotRoomCard } from '../../../api/aiChatbot';
import { ageRooms, isRoomHiddenForMe, mergeRooms } from './aiBotRoomList.logic';

const r = (chatId: string, x: Partial<AiBotRoomCard> = {}) => ({ id: chatId, channel: 'soomgo', chatId, state: 'turn', lastCustomerAt: null, lastOurAt: null, ...x }) as AiBotRoomCard;
const ids = (l: AiBotRoomCard[]) => l.map((x) => `${x.channel[0]}${x.chatId}`).join(',');

test('바뀐 방은 맨 앞으로, 안 온 방은 지우고, 나머지는 그대로', () => {
  const list = [r('1'), r('2'), r('3'), r('2', { channel: 'miso' })];
  assert.equal(ids(mergeRooms(list, ['soomgo:3', 'soomgo:2'], [r('3', { state: 'wait' })])), 's3,s1,m2');
  assert.equal(ids(mergeRooms(list, ['soomgo:9'], [r('9')])), 's9,s1,s2,s3,m2');
  assert.equal(ids(mergeRooms(list, ['soomgo:9'], [])), 's1,s2,s3,m2');
});
test('답하고 10분이 지나면 고객 답 기다림', () => {
  const now = Date.parse('2026-12-31T10:00:00Z');
  const at = (m: number) => new Date(now - m * 60_000).toISOString();
  const [a, b, c, d] = ageRooms([r('1', { state: 'bot', lastOurAt: at(11), lastCustomerAt: at(20) }), r('2', { state: 'marketer', lastOurAt: at(9), lastCustomerAt: at(20) }), r('3', { state: 'wait', lastOurAt: at(30) }), r('4', { state: 'bot', lastOurAt: at(20), lastCustomerAt: at(5) })], now);
  assert.deepEqual([a.state, b.state, c.state, d.state], ['idle', 'marketer', 'wait', 'bot']);
  const same = [r('1')];
  assert.equal(ageRooms(same, now), same);
});

test('내가 닫은 방은 가리고, 닫은 뒤 고객이 새로 말하면 다시 보인다', () => {
  const hidden = { a: '2027-01-02T01:00:00.000Z' };
  assert.equal(isRoomHiddenForMe({ id: 'a', lastCustomerAt: '2027-01-02T00:50:00.000Z' }, hidden), true);
  assert.equal(isRoomHiddenForMe({ id: 'a', lastCustomerAt: null }, hidden), true);
  assert.equal(isRoomHiddenForMe({ id: 'a', lastCustomerAt: '2027-01-02T01:00:01.000Z' }, hidden), false);
  // 닫지 않은 방 · 시각이 깨진 기록은 가리지 않는다
  assert.equal(isRoomHiddenForMe({ id: 'b', lastCustomerAt: null }, hidden), false);
  assert.equal(isRoomHiddenForMe({ id: 'a', lastCustomerAt: null }, { a: 'x' }), false);
});
