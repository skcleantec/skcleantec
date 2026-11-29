import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  REMIND_PUSH_BODY,
  REMIND_PUSH_TITLE,
  canManageNotices,
  countNoticeReads,
  pickOpenNoticePrompt,
  remindCooldownError,
  deliverNoticePushes,
  remindPushCalls,
  resendPushCalls,
  resendRequestError,
  resendTooSoon,
} from './messageNotice.logic.js';

const t0 = new Date('2026-11-29T01:00:00.000Z');
const later = new Date('2026-11-29T02:00:00.000Z');

describe('공지 사람 기준 읽음', () => {
  it('다시 받은 사람은 한 명이고, 가장 최근 것을 본다', () => {
    const once = countNoticeReads(
      [
        { personId: 'a', createdAt: t0, readAt: t0, attachmentsViewedAt: null },
        { personId: 'a', createdAt: later, readAt: null, attachmentsViewedAt: null },
      ],
      false,
    );
    assert.deepEqual(once, { readCount: 0, totalCount: 1 });

    const readLatest = countNoticeReads(
      [
        { personId: 'a', createdAt: t0, readAt: null, attachmentsViewedAt: null },
        { personId: 'a', createdAt: later, readAt: later, attachmentsViewedAt: null },
      ],
      false,
    );
    assert.deepEqual(readLatest, { readCount: 1, totalCount: 1 });
  });

  it('다시 보내기로 새로 받은 사람은 인원에 더해진다', () => {
    const counted = countNoticeReads(
      [
        { personId: 'a', createdAt: t0, readAt: t0, attachmentsViewedAt: null },
        { personId: 'b', createdAt: later, readAt: null, attachmentsViewedAt: null },
      ],
      false,
    );
    assert.deepEqual(counted, { readCount: 1, totalCount: 2 });
  });
});

describe('공지 안내 창', () => {
  it('읽으면 빠지고, 새 알림이 오면 그 시각을 고른다', () => {
    const first = { id: 'old', promptedAt: t0, read: false };
    const read = { id: 'read', promptedAt: later, read: true };
    assert.equal(pickOpenNoticePrompt([read, first])?.id, 'old');
    assert.equal(pickOpenNoticePrompt([{ ...first, read: true }]), null);

    const again = { id: 'new', promptedAt: new Date(later.getTime() + 1000), read: false };
    const picked = pickOpenNoticePrompt([first, again]);
    assert.equal(picked?.id, 'new');
    assert.equal(picked?.promptedAt.toISOString(), again.promptedAt.toISOString());
  });
});

describe('공지 다시 알림·다시 보내기', () => {
  it('한 시간이 안 되면 429', () => {
    const now = new Date(t0.getTime() + 30 * 60 * 1000);
    const blocked = remindCooldownError(t0, now);
    assert.equal(blocked?.status, 429);
    assert.equal(blocked?.retryAfterMinutes, 30);
    assert.equal(blocked?.message, '같은 공지는 30분 뒤에 다시 알릴 수 있어요.');
    assert.equal(remindCooldownError(null, now), null);
  });

  it('권한·잘못된 대상·30초는 거절한다', () => {
    assert.equal(canManageNotices('ADMIN'), true);
    assert.equal(canManageNotices('MARKETER'), true);
    assert.equal(canManageNotices('TEAM_LEADER'), false);

    const now = new Date(t0.getTime() + 10_000);
    const base = {
      allowedUserIds: new Set(['u1']),
      allowedCrewIds: new Set(['c1']),
      lastResendAt: new Map<string, Date | null>(),
      now,
    };
    assert.equal(resendRequestError({ ...base, userIds: [], crewGroupIds: [] }), 'empty');
    assert.equal(resendRequestError({ ...base, userIds: ['other'], crewGroupIds: [] }), 'forbidden');
    assert.equal(resendRequestError({ ...base, userIds: [], crewGroupIds: ['nope'] }), 'forbidden');
    assert.equal(
      resendRequestError({
        ...base,
        userIds: ['u1'],
        crewGroupIds: [],
        lastResendAt: new Map([['user:u1', t0]]),
      }),
      'soon',
    );
    assert.equal(resendTooSoon(t0, new Date(t0.getTime() + 31_000)), false);
    assert.equal(resendRequestError({ ...base, userIds: ['u1'], crewGroupIds: ['c1'] }), null);
  });

  it('받는 사람마다 다른 메시지 번호로 알림을 만든다', async () => {
    const calls = remindPushCalls([
      { receiverId: 'leader', messageId: 'm-leader', senderId: 'admin', senderName: '관리', senderRole: 'ADMIN' },
      { receiverId: 'marketer', messageId: 'm-marketer', senderId: 'admin', senderName: '관리', senderRole: 'ADMIN' },
    ]);
    const sent: Array<{ messageId: string; title?: string; body?: string; receiverIds: string[] }> = [];
    await deliverNoticePushes(calls, async (input) => {
      sent.push(input);
    });
    assert.deepEqual(
      sent.map((row) => row.messageId),
      ['m-leader', 'm-marketer'],
    );
    assert.equal(sent[0]?.title, REMIND_PUSH_TITLE);
    assert.equal(sent[0]?.body, REMIND_PUSH_BODY);
    assert.deepEqual(sent[0]?.receiverIds, ['leader']);
    assert.notEqual(sent[0]?.messageId, sent[1]?.messageId);

    const resent = resendPushCalls(
      [{ receiverId: 'leader', messageId: 'm-new' }],
      { senderId: 'marketer', senderName: '마케터', senderRole: 'MARKETER' },
      '내일 회의',
    );
    assert.equal(resent[0]?.messageId, 'm-new');
    assert.equal(resent[0]?.title, '현장 공지');
    assert.equal(resent[0]?.preview, '내일 회의');
    assert.equal(resent[0]?.body, undefined);
  });
});
