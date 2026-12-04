import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  appendOrderFollowupPlatformFilter,
  followupMatchesPlatform,
  parseOrderFollowupPlatform,
} from './orderFollowupPlatformFilter.js';

const catalogLabels = ['숨고', '미소', '당근', '네이버', '크린토피아', '지인소개'] as const;

describe('부재보류 유입 플랫폼 필터', () => {
  it('soomgo·miso 만 받고 다른 값은 무시한다', () => {
    assert.equal(parseOrderFollowupPlatform('soomgo'), 'soomgo');
    assert.equal(parseOrderFollowupPlatform('miso'), 'miso');
    assert.equal(parseOrderFollowupPlatform(undefined), null);
    assert.equal(parseOrderFollowupPlatform(''), null);
    assert.equal(parseOrderFollowupPlatform('당근'), null);
    assert.equal(parseOrderFollowupPlatform('SOOMGO'), null);
  });

  it('soomgo 는 숨고, miso 는 미소, 필터가 없으면 모두 포함한다', () => {
    const rows = [
      { leadSource: '숨고', inquirySource: null },
      { leadSource: null, inquirySource: '미소' },
      { leadSource: '숨고(광고)', inquirySource: '전화' },
      { leadSource: null, inquirySource: '당근' },
      { leadSource: null, inquirySource: null },
    ];
    assert.deepEqual(
      rows.map((row) => followupMatchesPlatform({ ...row, platform: 'soomgo' })),
      [true, false, true, false, false],
    );
    assert.deepEqual(
      rows.map((row) => followupMatchesPlatform({ ...row, platform: 'miso' })),
      [false, true, false, false, false],
    );
    assert.deepEqual(
      rows.map((row) => followupMatchesPlatform({ ...row, platform: null })),
      [true, true, true, true, true],
    );
  });

  it('카탈로그 라벨 중 숨고·미소만 해당 플랫폼에 걸린다', () => {
    for (const label of catalogLabels) {
      assert.equal(followupMatchesPlatform({ leadSource: label, platform: 'soomgo' }), label.includes('숨고'));
      assert.equal(followupMatchesPlatform({ inquirySource: label, platform: 'miso' }), label.includes('미소'));
    }
  });

  it('목록 건수 조건에 플랫폼을 더하고 날짜·골드DB·연락처 조건은 유지한다', () => {
    const where = {
      tenantId: 'tenant-1',
      goldDb: true,
      createdAt: { gte: new Date('2026-12-01T00:00:00.000Z') },
      OR: [{ customerPhone: { endsWith: '1234' } }],
      AND: [{ status: { in: ['REQUESTED', 'ABSENT', 'ON_HOLD'] } }],
    };
    appendOrderFollowupPlatformFilter(where, 'soomgo');
    assert.equal(where.goldDb, true);
    assert.equal(where.OR.length, 1);
    assert.equal(where.AND.length, 2);
    assert.deepEqual(where.AND[1], {
      OR: [
        { leadSource: { contains: '숨고' } },
        { inquiry: { is: { source: { contains: '숨고' } } } },
      ],
    });

    const untouched = {
      tenantId: 'tenant-1',
      AND: [{ status: { notIn: ['FULFILLED'] } }],
    };
    appendOrderFollowupPlatformFilter(untouched, 'naver');
    assert.equal(untouched.AND.length, 1);
  });
});
