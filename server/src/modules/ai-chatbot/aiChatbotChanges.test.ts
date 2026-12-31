import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_AI_CHATBOT_BRAND, applyAiChatbotChanges, describeAiChatbotChange, sanitizeAiChatbotChanges, type AiChatbotBrandSettings } from '../../lib/aiChatbot.js';

const brandWith = (): AiChatbotBrandSettings => ({
  ...DEFAULT_AI_CHATBOT_BRAND,
  pricing: {
    ...DEFAULT_AI_CHATBOT_BRAND.pricing,
    extras: [
      { id: 'd100', when: '창틀 곰팡이가 핀 창', amount: 10000, on: true, mode: 'unit', unit: '장', ask: true, note: '1~2장이면 서비스예요', group: '곰팡이·실리콘' },
      { id: 'd101', when: '화장실 곰팡이', amount: 100000, max: 150000, on: true, mode: 'range', ask: true, group: '곰팡이·실리콘' },
    ],
  },
  rules: [...DEFAULT_AI_CHATBOT_BRAND.rules],
});

test('extra_update: 금액만 바꾸면 먼저 여쭙기·메모·묶음은 그대로 남는다', () => {
  const changes = sanitizeAiChatbotChanges([{ op: 'extra_update', id: 'd100', amount: 20000 }]);
  assert.equal(changes.length, 1);
  const out = applyAiChatbotChanges(brandWith(), changes);
  const x = out.pricing.extras.find((e) => e.id === 'd100')!;
  assert.equal(x.amount, 20000);
  assert.equal(x.ask, true);
  assert.equal(x.note, '1~2장이면 서비스예요');
  assert.equal(x.group, '곰팡이·실리콘');
  assert.equal(x.unit, '장');
  assert.equal(describeAiChatbotChange(changes[0], brandWith()), '추가 금액 고치기 「창틀 곰팡이가 핀 창」: 장당 +10,000원 → 장당 +20,000원');
});

test('extra_update: 방식을 바꾸면 안 맞는 칸(max·unit)은 지우고, ask 를 끌 수 있다', () => {
  const out = applyAiChatbotChanges(brandWith(), sanitizeAiChatbotChanges([{ op: 'extra_update', id: 'd101', mode: 'fixed', ask: false }]));
  const x = out.pricing.extras.find((e) => e.id === 'd101')!;
  assert.equal(x.mode ?? 'fixed', 'fixed');
  assert.equal(x.max, undefined);
  assert.equal(x.ask, undefined);
  assert.equal(x.group, '곰팡이·실리콘');
});

test('extra_update: 바꿀 것이 없거나 id 가 없으면 버린다', () => {
  assert.equal(sanitizeAiChatbotChanges([{ op: 'extra_update', id: 'd100' }, { op: 'extra_update', amount: 1000 }]).length, 0);
});

test('rule_add: 함께 적용할 때 준 id 로 들어가고, 이미 있으면 새 id 를 쓴다', () => {
  const b = brandWith();
  const once = applyAiChatbotChanges(b, [{ op: 'rule_add', kind: 'quote', title: '줄바꿈', body: '줄을 바꾼다', id: 'umy9t1uyv0' }]);
  assert.ok(once.rules.some((r) => r.id === 'umy9t1uyv0' && r.on));
  const twice = applyAiChatbotChanges(once, [{ op: 'rule_add', kind: 'quote', title: '줄바꿈2', body: '또', id: 'umy9t1uyv0' }]);
  assert.equal(twice.rules.filter((r) => r.id === 'umy9t1uyv0').length, 1);
  assert.ok(twice.rules.some((r) => r.title === '줄바꿈2' && r.id !== 'umy9t1uyv0'));
});
