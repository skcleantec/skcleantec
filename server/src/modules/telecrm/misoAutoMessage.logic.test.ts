import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  MISO_CLAIM_TTL_MS,
  decideMisoAutoMessageClaim,
  decideMisoAutoMessageRecord,
  misoPresetVisible,
  misoSentChatIds,
  type MisoSentLogRef,
} from './misoAutoMessage.logic.js';

const now = new Date('2026-11-30T05:00:00.000Z');
const tenant = 'tenant-1';
const otherTenant = 'tenant-2';
const brandA = 'brand-a';
const brandB = 'brand-b';
const me = 'user-me';
const other = 'user-other';

describe('미소 새 방 자동 메시지', () => {
  it('같은 chatId 에 sent 가 이미 있으면 두 번째는 ALREADY_SENT', () => {
    assert.deepEqual(decideMisoAutoMessageRecord({ result: 'sent', alreadySent: false }), { ok: true });
    assert.deepEqual(decideMisoAutoMessageRecord({ result: 'sent', alreadySent: true }), {
      ok: false,
      code: 'ALREADY_SENT',
    });
    assert.deepEqual(decideMisoAutoMessageRecord({ result: 'failed', alreadySent: true }), { ok: true });
  });

  it('다른 사람이 5분 안에 잡았으면 claim 은 409, 같은 사람은 다시 잡는다', () => {
    const fresh = new Date(now.getTime() - MISO_CLAIM_TTL_MS + 1);
    const held = decideMisoAutoMessageClaim({
      alreadySent: false,
      claim: { userId: other, claimedAt: fresh },
      actorUserId: me,
      now,
    });
    assert.deepEqual(held, { ok: false, code: 'CLAIMED' });

    const mine = decideMisoAutoMessageClaim({
      alreadySent: false,
      claim: { userId: me, claimedAt: fresh },
      actorUserId: me,
      now,
    });
    assert.deepEqual(mine, { ok: true, action: 'refresh' });
  });

  it('5분이 지난 claim 은 다른 사람도 다시 잡는다', () => {
    const expired = new Date(now.getTime() - MISO_CLAIM_TTL_MS);
    const decision = decideMisoAutoMessageClaim({
      alreadySent: false,
      claim: { userId: other, claimedAt: expired },
      actorUserId: me,
      now,
    });
    assert.deepEqual(decision, { ok: true, action: 'refresh' });
  });

  it('이미 보냈으면 claim 도 ALREADY_SENT', () => {
    const decision = decideMisoAutoMessageClaim({
      alreadySent: true,
      claim: null,
      actorUserId: me,
      now,
    });
    assert.deepEqual(decision, { ok: false, code: 'ALREADY_SENT' });
  });

  it('다른 브랜드·다른 업체의 sent 는 보이지 않는다', () => {
    const rows: MisoSentLogRef[] = [
      { tenantId: tenant, operatingCompanyId: brandA, chatId: 'room-1', result: 'sent' },
      { tenantId: tenant, operatingCompanyId: brandA, chatId: 'room-2', result: 'failed' },
      { tenantId: tenant, operatingCompanyId: brandB, chatId: 'room-1', result: 'sent' },
      { tenantId: otherTenant, operatingCompanyId: brandA, chatId: 'room-3', result: 'sent' },
    ];
    assert.deepEqual(
      misoSentChatIds(rows, { tenantId: tenant, operatingCompanyId: brandA, chatIds: ['room-1', 'room-2', 'room-3'] }),
      ['room-1'],
    );
    assert.deepEqual(
      misoSentChatIds(rows, { tenantId: tenant, operatingCompanyId: brandB, chatIds: ['room-1'] }),
      ['room-1'],
    );
    assert.deepEqual(
      misoSentChatIds(rows, { tenantId: tenant, operatingCompanyId: brandA, chatIds: ['room-9'] }),
      [],
    );
  });

  it('다른 브랜드 저장 문구는 목록에 나오지 않는다', () => {
    const sharedA = { tenantId: tenant, operatingCompanyId: brandA, ownerUserId: null };
    const personalA = { tenantId: tenant, operatingCompanyId: brandA, ownerUserId: me };
    const sharedB = { tenantId: tenant, operatingCompanyId: brandB, ownerUserId: null };
    const query = { tenantId: tenant, operatingCompanyId: brandA, userId: me, scope: 'work' as const };
    assert.equal(misoPresetVisible(sharedA, query), true);
    assert.equal(misoPresetVisible(personalA, query), true);
    assert.equal(misoPresetVisible(sharedB, query), false);
    assert.equal(
      misoPresetVisible(sharedA, { ...query, tenantId: otherTenant }),
      false,
    );
    assert.equal(
      misoPresetVisible(personalA, { ...query, scope: 'shared' }),
      false,
    );
  });
});
