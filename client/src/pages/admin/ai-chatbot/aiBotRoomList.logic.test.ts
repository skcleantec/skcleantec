import assert from 'node:assert/strict';
import test from 'node:test';
import type { AiBotRoomCard } from '../../../api/aiChatbot';
import { ageRooms, mergeRooms } from './aiBotRoomList.logic';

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
