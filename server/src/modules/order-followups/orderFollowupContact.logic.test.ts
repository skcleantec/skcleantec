import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  buildFollowupContactHistory,
  contactPhoneDigits,
  summarizeFollowupContact,
  type FollowupContactCall,
  type FollowupContactLog,
} from './orderFollowupContact.logic.js';

const createdAt = new Date('2026-12-01T00:00:00.000Z');

function call(partial: Partial<FollowupContactCall> & Pick<FollowupContactCall, 'status' | 'at'>): FollowupContactCall {
  return {
    phone: '010-1111-2222',
    durationSec: null,
    actorName: '직원',
    memo: null,
    ...partial,
  };
}

describe('부재·보류 연락 요약', () => {
  it('하이픈이 있어도 같은 번호의 통화만, 만든 뒤의 것만 센다', () => {
    const summary = summarizeFollowupContact({
      deferCount: 2,
      createdAt,
      phones: ['010-1111-2222', null],
      lastDeferAt: new Date('2026-12-02T01:00:00.000Z'),
      calls: [
        call({ status: 'NO_ANSWER', at: new Date('2026-12-03T01:00:00.000Z'), phone: '01011112222' }),
        call({ status: 'CONNECTED', at: new Date('2026-12-03T02:00:00.000Z'), durationSec: 180 }),
        call({ status: 'DIAL_ATTEMPT', at: new Date('2026-12-03T03:00:00.000Z') }),
        call({ status: 'NO_ANSWER', at: new Date('2026-11-01T00:00:00.000Z') }),
        call({ status: 'CONNECTED', at: new Date('2026-12-04T00:00:00.000Z'), phone: '010-9999-8888' }),
      ],
    });
    assert.equal(summary.deferCount, 2);
    assert.equal(summary.callCount, 3);
    assert.equal(summary.connectedCount, 1);
    assert.equal(summary.noAnswerCount, 1);
    assert.equal(summary.lastContactAt, '2026-12-03T03:00:00.000Z');
    assert.equal(summary.lastContactKind, 'DIAL_ATTEMPT');
    assert.equal(JSON.stringify(summary).includes('010'), false);
  });

  it('마지막 연락은 통화와 부재 중 더 최근 것이다', () => {
    const summary = summarizeFollowupContact({
      deferCount: 1,
      createdAt,
      phones: ['01011112222'],
      lastDeferAt: new Date('2026-12-05T09:00:00.000Z'),
      calls: [call({ status: 'NO_ANSWER', at: new Date('2026-12-04T09:00:00.000Z') })],
    });
    assert.equal(summary.lastContactKind, 'DEFER');
    assert.equal(summary.lastContactAt, '2026-12-05T09:00:00.000Z');
    assert.equal(summary.noAnswerCount, 1);
  });

  it('번호가 짧거나 비어 있으면 통화를 세지 않는다', () => {
    assert.equal(contactPhoneDigits('12-34'), '');
    const summary = summarizeFollowupContact({
      deferCount: 0,
      createdAt,
      phones: ['1234', ''],
      lastDeferAt: null,
      calls: [call({ status: 'CONNECTED', at: new Date('2026-12-02T00:00:00.000Z'), phone: '1234' })],
    });
    assert.equal(summary.callCount, 0);
    assert.equal(summary.lastContactAt, null);
    assert.equal(summary.lastContactKind, null);
  });
});

describe('부재·보류 접촉 이력', () => {
  it('통화·부재·상태를 최신순으로 합치고 50건을 넘기지 않는다', () => {
    const logs: FollowupContactLog[] = [
      {
        action: 'DEFER',
        at: new Date('2026-12-02T00:00:00.000Z'),
        actorName: '직원',
        detail: JSON.stringify({ deferCount: 1, note: '다시 전화' }),
      },
      {
        action: 'STATUS',
        at: new Date('2026-12-04T00:00:00.000Z'),
        actorName: '직원',
        detail: JSON.stringify({ from: 'ABSENT', to: 'ON_HOLD' }),
      },
      {
        action: 'MEMO',
        at: new Date('2026-12-01T12:00:00.000Z'),
        actorName: '직원',
        detail: '오후 통화',
      },
      {
        action: 'CREATE',
        at: new Date('2026-12-06T00:00:00.000Z'),
        actorName: '직원',
        detail: null,
      },
    ];
    const calls = [
      call({
        status: 'CONNECTED',
        at: new Date('2026-12-03T00:00:00.000Z'),
        durationSec: 180,
        memo: '가격 안내',
      }),
      call({ status: 'NO_ANSWER', at: new Date('2026-11-30T00:00:00.000Z') }),
    ];
    const items = buildFollowupContactHistory({
      createdAt,
      phones: ['010-1111-2222'],
      calls,
      logs,
    });
    assert.deepEqual(
      items.map((item) => item.kind),
      ['STATUS', 'CONNECTED', 'DEFER', 'MEMO'],
    );
    assert.equal(items[0]?.label, '상태 → 보류');
    assert.equal(items[1]?.label, '통화됨 3분');
    assert.equal(items[1]?.durationSec, 180);
    assert.equal(items[1]?.note, '가격 안내');
    assert.equal(items[2]?.label, '부재+1');
    assert.equal(items[2]?.note, '다시 전화');
    assert.equal(items[3]?.label, '메모');
    const many = buildFollowupContactHistory({
      createdAt,
      phones: ['01011112222'],
      calls: Array.from({ length: 60 }, (_, index) =>
        call({
          status: 'NO_ANSWER',
          at: new Date(createdAt.getTime() + (index + 1) * 1000),
        }),
      ),
      logs: [],
    });
    assert.equal(many.length, 50);
    assert.equal(many[0]?.label, '안 받음');
    assert.equal(many[0]?.at, new Date(createdAt.getTime() + 60 * 1000).toISOString());
  });
});
