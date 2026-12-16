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

describe('규칙 예외(unless)', () => {
  const unless = [
    { propertyTypeNot: '아파트', isOneRoom: true },
    { propertyTypeNot: '아파트', roomCount: 1, bathroomCount: 1, balconyCount: 1 },
  ];
  const dj: TelecrmAiQuoteRuleSpec = { ...daejeon, condition: { ...daejeon.condition, unless } };
  const addr = '대전광역시 유성구';

  it('아파트가 아닌 원룸(체크)은 올리지 않는다', () => {
    const hit = applyTelecrmAiQuoteRules(150000, [dj], { areaPyeong: 10, isOneRoom: true, address: addr }, { typeLabel: '오피스텔' });
    assert.equal(hit.amountWon, 150000);
    assert.equal(hit.parts.length, 0);
  });

  it('아파트가 아닌 방1·화1·베1 도 올리지 않는다', () => {
    const hit = applyTelecrmAiQuoteRules(200000, [dj], { areaPyeong: 12, roomCount: 1, bathroomCount: 1, balconyCount: 1, address: addr }, { typeLabel: '빌라(연립)' });
    assert.equal(hit.amountWon, 200000);
  });

  it('아파트 원룸은 그대로 올린다', () => {
    const hit = applyTelecrmAiQuoteRules(200000, [dj], { areaPyeong: 15, isOneRoom: true, address: addr }, { typeLabel: '아파트' });
    assert.equal(hit.amountWon, 220000);
  });

  it('아파트가 아니어도 방 3개 집은 올린다', () => {
    const hit = applyTelecrmAiQuoteRules(250000, [dj], { areaPyeong: 24, roomCount: 3, bathroomCount: 1, balconyCount: 1, address: addr }, { typeLabel: '빌라(연립)' });
    assert.equal(hit.amountWon, 275000);
  });

  it('빈 예외는 아무것도 막지 않는다', () => {
    const loose: TelecrmAiQuoteRuleSpec = { ...daejeon, condition: { ...daejeon.condition, unless: [{}] } };
    const hit = applyTelecrmAiQuoteRules(320000, [loose], { areaPyeong: 24, address: addr });
    assert.equal(hit.amountWon, 352000);
  });
});
