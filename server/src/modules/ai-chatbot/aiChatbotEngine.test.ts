import test from 'node:test';
import assert from 'node:assert/strict';
import { buildSystemPrompt, parseChatLog, pickTestScene, toChatMessages } from './aiChatbotEngine.js';
import { DEFAULT_AI_CHATBOT_BRAND } from '../../lib/aiChatbot.js';

const LOG = `[채널] 숨고
[결과] 고용됨(예약 성사)
[고객 메시지] 3개

— 2026년 12월 1일 화요일 —
우리 (오전 9:00): [견적서] 서비스 견적
우리 (오전 9:00): 🏆 숨고 고용횟수 1위
둘째 줄
숨고 안내 (오전 9:05): 숨고 알리미
고객이 견적을 읽었어요.
고객 (오전 9:10): 32평인데 얼마예요?
우리 (오전 9:12): 공급면적 32평 맞으실까요?
고객 (오전 9:13): 네
고객 (오전 9:13): 토요일 가능한가요?
우리 (오전 9:15): 토요일 오전 가능합니다.
우리 (오전 9:15): 주소 알려 주세요.
고객 (오전 9:20): [사진 1장]`;

test('채팅 기록을 대화로 되돌린다', () => {
  const t = parseChatLog(LOG);
  assert.equal(t.filter((x) => x.from === 'c').length, 4);
  assert.equal(t[1].text, '🏆 숨고 고용횟수 1위\n둘째 줄');
  assert.equal(t[2].from, 's');
});

test('시험 장면 — 고객 말 뒤에 상담사가 직접 답한 곳', () => {
  const s = pickTestScene(parseChatLog(LOG));
  assert.ok(s);
  assert.equal(s.customerMessage, '네\n토요일 가능한가요?');
  assert.equal(s.humanReply, '토요일 오전 가능합니다.\n주소 알려 주세요.');
  assert.equal(s.context.at(-1)?.text, '공급면적 32평 맞으실까요?');
  const m = toChatMessages(s.context, s.customerMessage);
  assert.equal(m[0].role, 'user');
  assert.equal(m.at(-1)?.role, 'user');
  for (let i = 1; i < m.length; i++) assert.notEqual(m[i].role, m[i - 1].role);
});

test('자동 문구만 있는 방은 장면이 없다', () => {
  assert.equal(pickTestScene(parseChatLog('우리 (오전 9:00): [견적서] 서비스 견적\n고객 (오전 9:10): 얼마예요?\n우리 (오전 9:11): 🏆 숨고 1위')), null);
});

test('지침에 규칙·자료가 들어가고 꺼진 규칙은 빠진다', () => {
  const brand = { ...DEFAULT_AI_CHATBOT_BRAND, rules: DEFAULT_AI_CHATBOT_BRAND.rules.map((r) => (r.id === 'h-nego' ? { ...r, on: false } : r)) };
  const p = buildSystemPrompt({ brandName: '시험', brand, knowledge: [{ kind: 'PRICE', title: '견적기준', body: '30평 30만원' }, { kind: 'CALL_LOG', title: '통화', body: '비밀' }] });
  assert.ok(p.includes('30평 30만원'));
  assert.ok(p.includes('공급면적'));
  assert.ok(!p.includes('가격을 깎아 달라고 하면'));
  assert.ok(!p.includes('비밀'));
});
