import assert from 'node:assert/strict';
import test from 'node:test';
import { digestMessages, pickLastBy } from './aiChatbotRoomDigest.js';

const at = new Date('2026-12-31T00:00:00Z');

test('방 요약 — 마지막 고객 말·우리 말과 사진 빠짐', () => {
  const d = digestMessages(
    [
      { from: 'p', text: '[사진 2장]' },
      { from: 'c', text: 'ㄱ'.repeat(200) },
      { from: 'p', text: '네 확인했습니다' },
      { from: 's', text: '안내' },
    ],
    at,
  );
  assert.equal(d.lastFrom, 's');
  assert.equal(d.lastTalkFrom, 'p');
  assert.equal(d.lastCustomer?.length, 160);
  assert.equal(d.lastOurText, '네 확인했습니다');
  assert.equal(d.photoGap, true);
});

test('방 요약 — 빈 대화·사진 주소 있음', () => {
  assert.deepEqual(digestMessages(null, at), { updatedAt: at.getTime(), lastFrom: null, lastTalkFrom: null, lastCustomer: null, lastOurText: null, photoGap: false });
  assert.equal(digestMessages([{ from: 'c', text: '(사진 1장)', images: ['x'] }], at).photoGap, false);
});

test('보낸 사람 — 같은 글이 먼저, 없으면 앞 40자, 그래도 없으면 사람', () => {
  const l = (text: string, kind: string, userName = '') => ({ channel: 'soomgo', chatId: '1', userName, kind, text });
  assert.deepEqual(pickLastBy([l('안녕하세요 고객님 반갑습니다 추가', 'manual', '김'), l('안녕하세요  고객님\n반갑습니다', 'bot')], '안녕하세요 고객님 반갑습니다'), { who: 'bot', name: null, how: 'bot' });
  assert.deepEqual(pickLastBy([l('안녕하세요 고객님 반갑습니다 추가', 'manual', '김')], '안녕하세요 고객님 반갑습니다'), { who: 'person', name: '김', how: 'manual' });
  assert.deepEqual(pickLastBy([], '네'), { who: 'person', name: null, how: null });
});
