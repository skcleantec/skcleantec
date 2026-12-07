import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  MOBILE_OPEN_FOLLOWUP_DEDUPE_MS,
  buildMobileOpenFollowupPayload,
  claimMobileOpenFollowup,
} from './telecrmMobileOpenFollowup.logic.js';

describe('앱에서 PC CRM 으로 부재 고객 열기', () => {
  it('전화번호는 숫자만 보내고 없는 연결은 비운다', () => {
    const payload = buildMobileOpenFollowupPayload({
      customerPhone: '010-1111-2222',
      followupId: 'followup-1',
      inquiryId: '  ',
      operatingCompanyId: null,
      customerName: ' 김고객 ',
    });
    assert.deepEqual(payload, {
      type: 'telecrm:mobile-open',
      phone: '01011112222',
      followupId: 'followup-1',
      inquiryId: null,
      operatingCompanyId: null,
      customerName: '김고객',
    });
    assert.equal(JSON.stringify(payload).includes('010-'), false);
  });

  it('같은 사용자·같은 부재 건은 5초 안에 한 번만 연다', () => {
    const seen = new Map<string, number>();
    const key = { tenantId: 'tenant-a', userId: 'user-1', followupId: 'followup-1' };
    const now = 1_000_000;
    assert.equal(claimMobileOpenFollowup(seen, key, now), true);
    assert.equal(claimMobileOpenFollowup(seen, key, now + MOBILE_OPEN_FOLLOWUP_DEDUPE_MS - 1), false);
    assert.equal(claimMobileOpenFollowup(seen, key, now + MOBILE_OPEN_FOLLOWUP_DEDUPE_MS), true);
    assert.equal(
      claimMobileOpenFollowup(seen, { ...key, followupId: 'followup-2' }, now + 10),
      true,
    );
    assert.equal(
      claimMobileOpenFollowup(seen, { ...key, userId: 'user-2' }, now + 10),
      true,
    );
    assert.equal(
      claimMobileOpenFollowup(seen, { ...key, tenantId: 'tenant-b' }, now + 10),
      true,
    );
  });
});
