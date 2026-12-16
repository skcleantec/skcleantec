import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { applyTelecrmAiQuoteRules } from './telecrmAiQuoteModel.service.js';
import type { TelecrmAiQuoteRuleSpec } from '../../lib/telecrmQuoteCrewLearning.js';

function percentRule(keywords: string[], pct: number, roundTo: 1000 | 10000 = 1000): TelecrmAiQuoteRuleSpec {
  return {
    condition: { regionKeywords: keywords },
    action: { kind: 'percent', amountWon: 0, amountPct: pct, roundTo },
    summary: keywords.join('·'),
  };
}

const daejeon = percentRule(['대전'], 10);
const chungnam = percentRule(['충남', '충북'], 20);

describe('지역 비율 규칙', () => {
  it('대전 주소 32만은 10% 더하고 천원 단위로 35.2만', () => {
    const hit = applyTelecrmAiQuoteRules(320000, [daejeon, chungnam], { areaPyeong: 24, address: '대전광역시 서구 둔산동' });
    assert.equal(hit.amountWon, 352000);
    assert.equal(hit.parts[0]?.label, '규칙: 대전 +10% (+32,000원)');
  });

  it('충남은 20%', () => {
    const hit = applyTelecrmAiQuoteRules(320000, [daejeon, chungnam], { areaPyeong: 24, address: '충청남도 천안시' });
    assert.equal(hit.amountWon, 384000);
    assert.match(hit.parts[0]?.label ?? '', /충남 \+20%/);
  });

  it('지역이 아니면 금액이 그대로', () => {
    const hit = applyTelecrmAiQuoteRules(320000, [daejeon, chungnam], { areaPyeong: 24, address: '서울특별시 강남구' });
    assert.equal(hit.amountWon, 320000);
    assert.equal(hit.parts.length, 0);
  });

  it('주소가 비어 있고 메모에 대전만 있으면 대전 규칙을 적용', () => {
    const hit = applyTelecrmAiQuoteRules(320000, [daejeon], { areaPyeong: 24, address: '  ', memoText: '고객 메모\n대전' });
    assert.equal(hit.amountWon, 352000);
  });
});
