import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { computeSettlementDueForLeader, type InquiryAmt } from './teamLeaderPayrollMonthAccrual.service.js';

const job = (svc: number, extra: number): InquiryAmt => ({ svc, extra, addCompanyDepositSum: 0, addFieldReceivedSum: 0 });
const jobs = (...rows: InquiryAmt[]) => new Map(rows.map((row, i) => [`inq${i}`, row]));
const leader = (mode: 'FIXED_PER_JOB_WON' | 'PERCENT_OF_GENERAL_SERVICE_BPS', value: number, extraBps: number | null) => ({
  id: 'tl',
  teamLeaderGeneralSettlementMode: mode,
  teamLeaderGeneralSettlementValue: value,
  teamLeaderAdditionalReceiptCompanyShareBps: null,
  teamLeaderExtraWorkShareBps: extraBps,
});

describe('팀장 정산 — 추가 시공 비율', () => {
  it('비율로 받는 팀장: 입주청소 금액과 추가 시공을 다른 비율로 계산해 더한다', () => {
    const out = computeSettlementDueForLeader(leader('PERCENT_OF_GENERAL_SERVICE_BPS', 5000, 3000), jobs(job(500000, 300000)));
    assert.equal(out.settlementDueExtraWork, 90000);
    assert.equal(out.settlementDueGeneral, 190000);
    assert.equal(out.extraWorkSalesSum, 300000);
  });

  it('건당 고정으로 받는 팀장: 건당 금액에 추가 시공 × 비율을 더한다', () => {
    const out = computeSettlementDueForLeader(leader('FIXED_PER_JOB_WON', 120000, 3000), jobs(job(500000, 300000)));
    assert.equal(out.settlementDueGeneral, 210000);
    assert.equal(out.settlementDueExtraWork, 90000);
  });

  it('비율을 켜지 않으면 지금까지와 같다', () => {
    const percent = computeSettlementDueForLeader(leader('PERCENT_OF_GENERAL_SERVICE_BPS', 5000, null), jobs(job(500000, 300000)));
    assert.equal(percent.settlementDueGeneral, 250000);
    assert.equal(percent.settlementDueExtraWork, 0);
    const fixed = computeSettlementDueForLeader(leader('FIXED_PER_JOB_WON', 120000, null), jobs(job(500000, 300000)));
    assert.equal(fixed.settlementDueGeneral, 120000);
  });

  it('추가 시공이 없는 접수는 비율을 켜도 달라지지 않는다', () => {
    const out = computeSettlementDueForLeader(leader('PERCENT_OF_GENERAL_SERVICE_BPS', 5000, 3000), jobs(job(240000, 0), job(300000, 0)));
    assert.equal(out.settlementDueGeneral, 270000);
    assert.equal(out.settlementDueExtraWork, 0);
  });
});
