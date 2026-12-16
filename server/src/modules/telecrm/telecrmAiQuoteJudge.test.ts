import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { judgeTelecrmAiQuote, roundTelecrmAiQuoteJudgeWon, settleTelecrmAiQuoteJudge } from './telecrmAiQuoteJudge.service.js';
import type { TelecrmAiQuote } from '../../lib/telecrmQuoteCrewLearning.js';

const guidelines = [{ id: 'g1' }, { id: 'g2' }];

describe('견적 2층 금액 정리', () => {
  it('1만원 단위로 반올림한다', () => {
    assert.equal(roundTelecrmAiQuoteJudgeWon(254000), 250000);
    assert.equal(roundTelecrmAiQuoteJudgeWon(255000), 260000);
    const settled = settleTelecrmAiQuoteJudge({
      baseAmountWon: 200000,
      guidelines,
      raw: { amountWon: 255000, reason: '1번 지침으로 올림', applied: [1] },
      maxRatio: 0.4,
      failed: false,
    });
    assert.equal(settled.amountWon, 260000);
    assert.equal(settled.status, 'applied');
    assert.equal(settled.deltaWon, 60000);
    assert.deepEqual(settled.appliedGuidelineIds, ['g1']);
  });

  it('1층 대비 40% 밖이면 1층 금액을 유지한다', () => {
    const settled = settleTelecrmAiQuoteJudge({
      baseAmountWon: 200000,
      guidelines,
      raw: { amountWon: 290000, reason: '너무 올림', applied: [1] },
      maxRatio: 0.4,
      failed: false,
    });
    assert.equal(settled.status, 'held');
    assert.equal(settled.amountWon, 200000);
    assert.equal(settled.deltaWon, 0);
    assert.deepEqual(settled.appliedGuidelineIds, ['g1']);
  });

  it('적용한 지침이 없으면 1층 금액을 유지한다', () => {
    const settled = settleTelecrmAiQuoteJudge({
      baseAmountWon: 200000,
      guidelines,
      raw: { amountWon: 180000, reason: '이 집과는 무관', applied: [] },
      maxRatio: 0.4,
      failed: false,
    });
    assert.equal(settled.status, 'unchanged');
    assert.equal(settled.amountWon, 200000);
    assert.deepEqual(settled.appliedGuidelineIds, []);
  });

  it('답이 시간 안에 없으면 1층 금액을 유지한다', async () => {
    const base: TelecrmAiQuote = {
      amountWon: 200000,
      parts: [{ label: '기본', amountWon: 200000 }],
      sampleCount: 1,
      trainedAt: '2026-12-16T00:00:00.000Z',
      scope: 'tenant',
    };
    const settled = await judgeTelecrmAiQuote(
      {
        tenantId: 't',
        brand: null,
        propertyLabel: '아파트',
        isOneRoom: false,
        roomCount: 3,
        bathroomCount: 2,
        balconyCount: 1,
        pyeong: 24,
        memoText: '오래된 집',
        base,
        guidelines: [{ id: 'g1', summary: '오래된 집', text: '오래된 집은 조금 더 본다' }],
        similar: [],
      },
      { timeoutMs: 30, callModel: () => new Promise(() => {}) },
    );
    assert.equal(settled.status, 'error');
    assert.equal(settled.amountWon, 200000);
    assert.equal(settled.reason, null);
  });
});
