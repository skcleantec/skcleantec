import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  listMisoCustomerRecords,
  lookupMisoCustomersFromRows,
  MISO_OTHER_COMPANY_HIRED_LOG,
  parseMisoCustomerIds,
  parseMisoNoticeText,
  planMisoPlatformStatus,
  type MisoStoredRow,
} from './misoCustomerStatus.logic.js';

const BRAND = 'brand-a';
const OTHER = 'brand-b';

function row(partial: Partial<MisoStoredRow> & Pick<MisoStoredRow, 'id' | 'status'>): MisoStoredRow {
  return {
    customerName: '고객',
    customerPhone: '010-1111-2222',
    nickname: '3882923',
    updatedAt: new Date('2026-12-01T00:00:00.000Z'),
    operatingCompanyId: BRAND,
    ...partial,
  };
}

describe('미소 고객번호 형식', () => {
  it('5~10자리 숫자만 받고 중복은 한 번만 남긴다', () => {
    const ok = parseMisoCustomerIds(['3882923', ' 3882923 ', '12345', '1234567890']);
    assert.deepEqual(ok, { ids: ['3882923', '12345', '1234567890'] });
  });

  it('짧거나 글자가 섞이거나 50개를 넘으면 거절한다', () => {
    assert.equal('error' in parseMisoCustomerIds(['1234']), true);
    assert.equal('error' in parseMisoCustomerIds(['3882923a']), true);
    assert.equal('error' in parseMisoCustomerIds('3882923'), true);
    assert.equal('error' in parseMisoCustomerIds([]), true);
    assert.equal('error' in parseMisoCustomerIds(Array.from({ length: 51 }, (_, i) => String(10000 + i))), true);
    assert.equal('error' in parseMisoNoticeText('가'.repeat(201)), true);
  });
});

describe('미소 고객번호 조회', () => {
  it('접수가 있으면 더 최근인 부재·보류보다 접수를 고른다', () => {
    const customers = lookupMisoCustomersFromRows({
      customerIds: ['3882923', '55555'],
      operatingCompanyId: BRAND,
      inquiries: [
        row({
          id: 'inq-1',
          status: 'RECEIVED',
          nickname: '3882923',
          updatedAt: new Date('2026-12-01T00:00:00.000Z'),
          customerPhone: '',
        }),
      ],
      followups: [
        row({
          id: 'fu-new',
          status: 'ABSENT',
          nickname: '3882923',
          updatedAt: new Date('2026-12-02T00:00:00.000Z'),
        }),
        row({
          id: 'fu-only',
          status: 'ON_HOLD',
          nickname: '55555',
          updatedAt: new Date('2026-11-01T00:00:00.000Z'),
        }),
      ],
    });
    assert.equal(customers.length, 2);
    assert.equal(customers[0]?.kind, 'inquiry');
    assert.equal(customers[0]?.id, 'inq-1');
    assert.equal(customers[0]?.statusLabel, '예약완료');
    assert.equal(customers[0]?.customerPhone, undefined);
    assert.equal(customers[1]?.kind, 'followup');
    assert.equal(customers[1]?.statusLabel, '보류·고민');
  });

  it('다른 브랜드 기록은 보이지 않는다', () => {
    const customers = lookupMisoCustomersFromRows({
      customerIds: ['3882923'],
      operatingCompanyId: BRAND,
      inquiries: [],
      followups: [
        row({ id: 'other', status: 'ABSENT', operatingCompanyId: OTHER, customerName: '다른브랜드' }),
      ],
    });
    assert.deepEqual(customers, []);
    const listed = listMisoCustomerRecords({
      customerId: '3882923',
      operatingCompanyId: BRAND,
      inquiries: [row({ id: 'inq-b', status: 'RECEIVED', operatingCompanyId: OTHER })],
      followups: [row({ id: 'fu-a', status: 'ABSENT' })],
    });
    assert.deepEqual(listed.map((item) => item.id), ['fu-a']);
  });
});

describe('미소 안내로 상태 바꾸기', () => {
  it('끝나지 않은 부재·보류만 바꾸고, 입금 완료·처리 완료·접수는 그대로 충돌로 남긴다', () => {
    const plan = planMisoPlatformStatus({
      customerId: '3882923',
      operatingCompanyId: BRAND,
      status: 'OTHER_COMPANY_HIRED',
      noticeText: '다른 업체를 고용했어요',
      inquiries: [row({ id: 'inq-1', status: 'RECEIVED' })],
      followups: [
        row({ id: 'open', status: 'ABSENT' }),
        row({ id: 'deposit', status: 'DEPOSIT_PENDING', updatedAt: new Date('2026-12-02T00:00:00.000Z') }),
        row({ id: 'reserved', status: 'RESERVED' }),
        row({ id: 'done', status: 'FULFILLED' }),
        row({ id: 'other-brand', status: 'ABSENT', operatingCompanyId: OTHER }),
      ],
    });
    assert.deepEqual(plan.changedIds.sort(), ['deposit', 'open']);
    assert.equal(plan.conflict, true);
    assert.equal(plan.logs.length, 2);
    assert.equal(plan.logs.some((log) => log.followupId === 'reserved'), false);
    const detail = JSON.parse(plan.logs[0]?.detail ?? '{}') as { note?: string };
    assert.equal(detail.note, MISO_OTHER_COMPANY_HIRED_LOG);
    assert.equal(plan.records.some((item) => item.id === 'other-brand'), false);
    assert.equal(plan.records.find((item) => item.id === 'reserved')?.status, 'RESERVED');
    assert.equal(plan.records.find((item) => item.id === 'open')?.status, 'OTHER_COMPANY_HIRED');
  });

  it('이미 다른업체고용이면 두 번째에도 기록을 만들지 않는다', () => {
    const first = planMisoPlatformStatus({
      customerId: '3882923',
      operatingCompanyId: BRAND,
      status: 'OTHER_COMPANY_HIRED',
      noticeText: null,
      inquiries: [],
      followups: [row({ id: 'open', status: 'ON_HOLD' })],
    });
    assert.equal(first.logs.length, 1);
    assert.equal(first.conflict, false);
    const second = planMisoPlatformStatus({
      customerId: '3882923',
      operatingCompanyId: BRAND,
      status: 'OTHER_COMPANY_HIRED',
      noticeText: null,
      inquiries: [],
      followups: [row({ id: 'open', status: 'OTHER_COMPANY_HIRED' })],
    });
    assert.deepEqual(second.changedIds, []);
    assert.deepEqual(second.logs, []);
    assert.equal(second.conflict, false);
    assert.equal(second.records[0]?.statusLabel, '다른업체고용');
  });

  it('계약 확정은 기록을 보여 주기만 하고 바꾸지 않는다', () => {
    const plan = planMisoPlatformStatus({
      customerId: '3882923',
      operatingCompanyId: BRAND,
      status: 'CONTRACT_CONFIRMED',
      noticeText: null,
      inquiries: [],
      followups: [row({ id: 'open', status: 'REQUESTED' })],
    });
    assert.deepEqual(plan.changedIds, []);
    assert.deepEqual(plan.logs, []);
    assert.equal(plan.records[0]?.status, 'REQUESTED');
  });
});
