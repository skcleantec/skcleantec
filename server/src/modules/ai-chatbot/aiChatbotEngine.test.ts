import test from 'node:test';
import assert from 'node:assert/strict';
import { buildSystemPrompt, callRequestBlock, inCallHours, extrasBlockForMessage, parseChatLog, pickExtrasForMessage, pickTestScene, toChatMessages } from './aiChatbotEngine.js';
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
  assert.ok(p.includes('공급평수 기준'));
  assert.ok(!p.includes('가격을 깎아 달라고 하면'));
  assert.ok(!p.includes('비밀'));
});

import { formatForChat, parseBotReply } from './aiChatbotEngine.js';

test('서식 줄·넘김 줄을 풀어낸다 — 없는 서식은 버린다', () => {
  const brand = { ...DEFAULT_AI_CHATBOT_BRAND, forms: [{ id: 'f1', name: '예약금 입금 방법', when: '예약하겠다고 하면', body: '계좌 안내\n---\n입금 후 알려 주세요', on: true }, { id: 'f2', name: '꺼진 서식', when: '', body: 'x', on: false }] };
  const r = parseBotReply('[넘김: 가격 조율]\n네, 예약 도와드릴게요.\n[서식: 예약금 입금 방법]\n[서식: 지어낸 서식]\n[서식: 꺼진 서식]', brand);
  assert.equal(r.handoffReason, '가격 조율');
  assert.equal(r.text, '네, 예약 도와드릴게요.');
  assert.deepEqual(r.forms, [{ name: '예약금 입금 방법', messages: ['계좌 안내', '입금 후 알려 주세요'] }]);
  assert.ok(buildSystemPrompt({ brandName: 'x', brand, knowledge: [] }).includes('「예약금 입금 방법」'));
  assert.ok(!buildSystemPrompt({ brandName: 'x', brand, knowledge: [] }).includes('꺼진 서식'));
});

test('한 줄로 이어 쓴 답은 문장마다 줄을 바꾼다', () => {
  const one = '문의 주셔서 감사합니다 😊 토요일 오전은 보통 8~9시 시작이고, 오전·오후 금액은 같아요. 해당 날짜에 팀이 비는지는 확인 후 안내드릴게요. 집이 몇 평인지 알려주시겠어요?';
  const out = formatForChat(one);
  assert.ok(out.split('\n').length >= 4);
  assert.equal(formatForChat('이미\n줄바꿈'), '이미\n줄바꿈');
  assert.equal(formatForChat('짧은 답이에요.'), '짧은 답이에요.');
});

test('입금확인·발주서 줄을 풀어낸다', () => {
  const a = parseBotReply('[입금확인: 홍길동]', DEFAULT_AI_CHATBOT_BRAND);
  assert.equal(a.depositQuery, '홍길동');
  assert.equal(a.text, '');
  const b = parseBotReply('발주서 링크를 알림톡으로 보내 드릴게요.\n[발주서: 이름=홍길동; 평수=32; 날짜=2026-12-19; 시간=오전; 총액=320,000; 예약금=30000]', DEFAULT_AI_CHATBOT_BRAND);
  assert.deepEqual(b.order, { name: '홍길동', pyeong: 32, date: '2026-12-19', time: '오전', total: 320000, deposit: 30000 });
  assert.equal(b.text, '발주서 링크를 알림톡으로 보내 드릴게요.');
  const c = parseBotReply('안내드릴게요.\n[발주서: 이름=; 평수=; 날짜=; 시간=; 총액=; 예약금=]', DEFAULT_AI_CHATBOT_BRAND);
  assert.deepEqual(c.order, { name: '', pyeong: null, date: '', time: '', total: null, deposit: null });
});

test('추가 요금 사전 확인은 견적 뒤 두 번째 메시지로 나눈다', () => {
  const one = '36평 기준으로 안내드릴게요 😊\n\n💰 견적가 : 360,000원\n\n당일에 별도 추가 요금이 생기지 않도록 미리 확인드리는 거예요.\n\n1. 심한 곰팡이\n\n위 사항에 포함되는 부분이 있으실까요?';
  const r = parseBotReply(one, DEFAULT_AI_CHATBOT_BRAND);
  const parts = r.text.split(/\n\s*---+\s*\n/);
  assert.equal(parts.length, 2);
  assert.ok(parts[0].includes('360,000원') && !parts[0].includes('당일에'));
  assert.ok(parts[1].startsWith('당일에 별도 추가 요금이'));
  // 이미 나눴거나 확인 문구로 시작하면 그대로
  assert.equal(parseBotReply('당일에 별도 추가 요금이 생기지 않도록 미리 확인드리는 거예요.\n1. 곰팡이', DEFAULT_AI_CHATBOT_BRAND).text.includes('---'), false);
  assert.equal(parseBotReply('견적\n---\n당일에 별도 추가 요금이 생기지 않도록', DEFAULT_AI_CHATBOT_BRAND).text.split('---').length, 2);
});

test('고객이 대기료를 물으면 「입실 대기」 추가 요금 줄을 뽑는다 — 표에 있는데 기준 없다고 하지 않게', () => {
  const brand = {
    ...DEFAULT_AI_CHATBOT_BRAND,
    quoteAllowed: true,
    pricing: {
      ...DEFAULT_AI_CHATBOT_BRAND.pricing,
      extras: [
        { id: 'a', on: true, when: '입실 대기 (1시간 이상)', amount: 50000, group: '그 밖' },
        { id: 'b', on: true, when: '화장실 곰팡이 (한 곳 전체)', amount: 100000, max: 150000, mode: 'range' as const, group: '곰팡이·실리콘' },
        { id: 'c', on: true, when: '에어컨 벽걸이·시스템 (외관·날개·필터)', amount: 20000, mode: 'unit' as const, unit: '대', group: '가전' },
        { id: 'd', on: false, when: '꺼진 항목 대기', amount: 1, group: '그 밖' },
      ],
    },
  };
  const hit = pickExtrasForMessage(brand, '혹시 청소가 늦어지게 될 경우 대기료는 시간당 얼마일까요?');
  assert.deepEqual(hit.map((x) => x.id), ['a']);
  const block = extrasBlockForMessage(brand, '대기료는 시간당 얼마일까요?');
  assert.match(block, /입실 대기 \(1시간 이상\): \+50,000원/);
  assert.match(block, /기준이 없다/);
  assert.deepEqual(pickExtrasForMessage(brand, '에어컨 2대 있는데 추가금 있나요').map((x) => x.id), ['c']);
  assert.deepEqual(pickExtrasForMessage(brand, '화장실에 곰팡이가 좀 있어요').map((x) => x.id), ['b']);
  assert.equal(pickExtrasForMessage(brand, '내일 12시 가능할까요').length, 0);
  assert.equal(extrasBlockForMessage({ ...brand, quoteAllowed: false }, '대기료 얼마예요'), '');
});

test('통화 요청 — 통화 시간 안이면 마케터에게 바로 전달, 밖이면 연락처·편한 시간 받기', () => {
  const brand = { ...DEFAULT_AI_CHATBOT_BRAND, callHours: { from: '09:00', to: '18:00' } };
  const at = (h: number) => new Date(Date.UTC(2026, 11, 31, h - 9, 0, 0)); // 한국 시각 h시
  assert.equal(inCallHours(brand, at(10)), true);
  assert.equal(inCallHours(brand, at(18)), false);
  assert.match(callRequestBlock(brand, at(10)), /담당 마케터에게 바로 전달/);
  assert.match(callRequestBlock(brand, at(10)), /\[넘김: 통화 요청\]/);
  assert.match(callRequestBlock(brand, at(20)), /휴대폰 번호와 통화 가능한 편한 시간/);
  assert.match(callRequestBlock(brand, at(10)), /0504/);
  assert.match(callRequestBlock(brand, at(20)), /9:00 이후/);
});
