import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { ackPending, ackRemindDue, canAckRole, countAcks, shortLoginId } from './messageNoticeAck.logic.js';

const t0 = new Date('2026-12-08T03:00:00Z');
const min = (n: number) => new Date(t0.getTime() + n * 60 * 1000);

describe('공지 확인 요청', () => {
  it('확인 요청이 없거나 눌렀거나 멈췄으면 기다리지 않는다', () => {
    assert.equal(ackPending({ ackRequired: false, ackAt: null, ackStoppedAt: null }), false);
    assert.equal(ackPending({ ackRequired: true, ackAt: t0, ackStoppedAt: null }), false);
    assert.equal(ackPending({ ackRequired: true, ackAt: null, ackStoppedAt: t0 }), false);
    assert.equal(ackPending({ ackRequired: true, ackAt: null, ackStoppedAt: null }), true);
  });

  it('보낸 뒤 10분, 그 뒤로 마지막 알림 10분마다 다시 알린다', () => {
    const base = { ackRequired: true, ackAt: null, ackStoppedAt: null, ackRemindedAt: null, createdAt: t0 };
    assert.equal(ackRemindDue(base, min(9)), false);
    assert.equal(ackRemindDue(base, min(10)), true);
    assert.equal(ackRemindDue({ ...base, ackRemindedAt: min(10) }, min(19)), false);
    assert.equal(ackRemindDue({ ...base, ackRemindedAt: min(10) }, min(20)), true);
  });

  it('7일 지난 공지는 더 알리지 않는다', () => {
    const base = { ackRequired: true, ackAt: null, ackStoppedAt: null, ackRemindedAt: null, createdAt: t0 };
    assert.equal(ackRemindDue(base, min(7 * 24 * 60 + 1)), false);
  });

  it('확인 요청은 팀장·외부업체만', () => {
    assert.equal(canAckRole('TEAM_LEADER'), true);
    assert.equal(canAckRole('EXTERNAL_PARTNER'), true);
    assert.equal(canAckRole('MARKETER'), false);
  });

  it('사람마다 가장 최근 것으로 확인 수를 센다', () => {
    const r = countAcks([
      { personId: 'a', createdAt: t0, ackRequired: true, ackAt: null },
      { personId: 'a', createdAt: min(5), ackRequired: true, ackAt: min(6) },
      { personId: 'b', createdAt: t0, ackRequired: true, ackAt: null },
      { personId: 'c', createdAt: t0, ackRequired: false, ackAt: null },
    ]);
    assert.deepEqual(r, { ackRequired: true, ackTotal: 2, ackCount: 1 });
    assert.deepEqual(countAcks([]), { ackRequired: false, ackTotal: 0, ackCount: 0 });
  });

  it('아이디는 @ 앞만 짧게', () => {
    assert.equal(shortLoginId('cbiseo'), 'cbiseo');
    assert.equal(shortLoginId('jang@example.com'), 'jang');
    assert.equal(shortLoginId(''), null);
  });
});
