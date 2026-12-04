import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { PrismaClient } from '@prisma/client';
import {
  attachPendingInquiryCrm,
  crmQuoteTotalWonFromPayload,
  loadPendingInquiryCrmPrefill,
  pendingInquiryCrmPrefill,
} from './pendingInquiryPrefill.js';

describe('발주서 대기 접수 미리 채우기', () => {
  it('source 와 crmQuoteTotalWon 을 같이 넣는다', () => {
    const pendingInquiry = attachPendingInquiryCrm(
      { customerName: '김청소', customerPhone: '01012345678' },
      pendingInquiryCrmPrefill({
        source: '숨고',
        quotePayload: { grandTotalWon: 180000, pyeong: '24', lines: [] },
      }),
    );
    assert.equal(pendingInquiry.customerName, '김청소');
    assert.equal(pendingInquiry.source, '숨고');
    assert.equal(pendingInquiry.crmQuoteTotalWon, 180000);
  });

  it('견적이 없으면 crmQuoteTotalWon 은 null 이고 유입경로는 유지한다', async () => {
    const db = {
      telecrmConsultationQuote: {
        async findFirst(args: { where: { tenantId: string; inquiryId: string } }) {
          assert.equal(args.where.tenantId, 'tenant-1');
          assert.equal(args.where.inquiryId, 'inquiry-1');
          return null;
        },
      },
    } as unknown as PrismaClient;
    const pendingInquiry = attachPendingInquiryCrm(
      { customerName: '박청소' },
      await loadPendingInquiryCrmPrefill(db, 'tenant-1', 'inquiry-1', '미소'),
    );
    assert.equal(pendingInquiry.source, '미소');
    assert.equal(pendingInquiry.crmQuoteTotalWon, null);
  });

  it('총액은 grandTotalWon 정수만 쓴다', () => {
    assert.equal(crmQuoteTotalWonFromPayload({ grandTotalWon: 250000.9 }), 250000);
    assert.equal(crmQuoteTotalWonFromPayload({ grandTotalWon: '180,000' }), 180000);
    assert.equal(crmQuoteTotalWonFromPayload({ grandTotalWon: null }), null);
    assert.equal(crmQuoteTotalWonFromPayload({ pyeong: '24', lines: [] }), null);
    assert.equal(crmQuoteTotalWonFromPayload(null), null);
    assert.equal(crmQuoteTotalWonFromPayload({ grandTotalWon: -1 }), null);
  });

  it('같은 접수의 견적 중 조회 조건은 최신 한 건이다', async () => {
    let orderBy: unknown;
    const db = {
      telecrmConsultationQuote: {
        async findFirst(args: { orderBy: unknown; where: { tenantId: string } }) {
          orderBy = args.orderBy;
          assert.equal(args.where.tenantId, 'tenant-1');
          return { payload: { grandTotalWon: 99000 } };
        },
      },
    } as unknown as PrismaClient;
    const prefill = await loadPendingInquiryCrmPrefill(db, 'tenant-1', 'inquiry-2', null);
    assert.deepEqual(orderBy, [{ updatedAt: 'desc' }, { createdAt: 'desc' }]);
    assert.equal(prefill.source, null);
    assert.equal(prefill.crmQuoteTotalWon, 99000);
  });
});
