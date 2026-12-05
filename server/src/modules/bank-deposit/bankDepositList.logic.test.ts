import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  depositListBaseWhere,
  depositListItemWhere,
  depositSearchAmountWon,
  isBankDepositListStatus,
} from './bankDepositList.logic.js';

const range = {
  gte: new Date('2026-12-01T00:00:00.000Z'),
  lte: new Date('2026-12-05T14:59:59.999Z'),
};

const base = {
  tenantId: 'tenant-1',
  range,
  status: null,
  kind: null,
  operatingCompanyId: null,
  q: null,
};

describe('입금 목록 LINKED_ANY', () => {
  it('연결됨은 자동 연결과 직접 연결만 고른다', () => {
    assert.equal(isBankDepositListStatus('LINKED_ANY'), true);
    const where = depositListItemWhere({ ...base, status: 'LINKED_ANY' });
    assert.deepEqual(where.status, { in: ['AUTO_LINKED', 'LINKED'] });
  });

  it('한 상태는 그 상태만 고르고, 없는 구분은 거절한다', () => {
    assert.deepEqual(depositListItemWhere({ ...base, status: 'NEEDS_REVIEW' }).status, 'NEEDS_REVIEW');
    assert.equal(isBankDepositListStatus('LINKED_ALL'), false);
  });
});

describe('입금 목록 total 조건', () => {
  it('total 은 목록과 같이 기간·브랜드·상태·종류·검색을 센다', () => {
    const where = depositListItemWhere({
      ...base,
      status: 'LINKED_ANY',
      kind: 'DEPOSIT',
      operatingCompanyId: 'brand-1',
      q: '50,000원',
    });
    assert.equal(where.tenantId, 'tenant-1');
    assert.deepEqual(where.depositedAt, { gte: range.gte, lte: range.lte });
    assert.equal(where.operatingCompanyId, 'brand-1');
    assert.deepEqual(where.status, { in: ['AUTO_LINKED', 'LINKED'] });
    assert.equal(where.linkedKind, 'DEPOSIT');
    const or = where.OR;
    assert.ok(Array.isArray(or));
    assert.equal(or.some((row) => 'depositorName' in row), true);
    assert.equal(or.some((row) => row.amountWon === 50000), true);
    assert.equal(
      or.some((row) => row.linkedInquiry?.is?.tenantId === 'tenant-1'),
      true,
    );
  });

  it('위 칸 숫자는 기간·브랜드만 세고 상태·검색은 빼 둔다', () => {
    const counts = depositListBaseWhere({
      ...base,
      status: 'LINKED_ANY',
      kind: 'DEPOSIT',
      operatingCompanyId: 'brand-1',
      q: '김고객',
    });
    assert.equal(counts.tenantId, 'tenant-1');
    assert.equal(counts.operatingCompanyId, 'brand-1');
    assert.equal('status' in counts, false);
    assert.equal('OR' in counts, false);
    assert.equal('linkedKind' in counts, false);
  });
});

describe('입금 검색 금액', () => {
  it('쉼표·원만 뺀 숫자는 금액이고, 이름만이면 금액이 아니다', () => {
    assert.equal(depositSearchAmountWon('50,000원'), 50000);
    assert.equal(depositSearchAmountWon('김고객'), null);
    assert.equal(depositSearchAmountWon('김50000'), 50000);
  });
});
