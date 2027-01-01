import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dateFromText, readWantedDate, slotFromText } from './aiChatbotScheduleRead.js';

const TODAY = '2026-12-31'; // 목요일

test('날짜 읽기 — 절대·상대 날짜를 오늘 기준 실제 날짜로', () => {
  assert.equal(dateFromText('2월 2일 오전 가능할까요', TODAY)?.ymd, '2027-02-02');
  assert.equal(dateFromText('1/5 괜찮아요', TODAY)?.ymd, '2027-01-05');
  assert.equal(dateFromText('2027-01-10 이요', TODAY)?.ymd, '2027-01-10');
  assert.equal(dateFromText('내일 되나요', TODAY)?.ymd, '2027-01-01');
  assert.equal(dateFromText('모레요', TODAY)?.ymd, '2027-01-02');
  assert.equal(dateFromText('다음 주 토요일요', TODAY)?.ymd, '2027-01-09');
  assert.equal(dateFromText('이번 주 토요일', TODAY)?.ymd, '2027-01-02');
  assert.equal(dateFromText('토요일에 가능해요?', TODAY)?.ymd, '2027-01-02');
  assert.equal(dateFromText('5일에 이사해요', TODAY)?.ymd, '2027-01-05');
  assert.equal(dateFromText('3일 뒤에 연락드릴게요', TODAY), null);
  assert.equal(dateFromText('250,000원이요', TODAY), null);
  assert.equal(dateFromText('34평이에요', TODAY), null);
});

test('시간대 읽기 — 오전·오후·사이·아무 때나', () => {
  assert.equal(slotFromText('오전이요'), '오전');
  assert.equal(slotFromText('아침 일찍 와 주세요'), '오전');
  assert.equal(slotFromText('오후 2시쯤'), '오후');
  assert.equal(slotFromText('점심쯤 가능할까요'), '사이');
  assert.equal(slotFromText('12시요'), '사이');
  assert.equal(slotFromText('9시요'), '오전');
  assert.equal(slotFromText('2월 20일 1시쯤 부탁드립니다'), '사이');
  assert.equal(slotFromText('오후 1시요'), '사이');
  assert.equal(slotFromText('3시쯤 와 주세요'), '오후');
  assert.equal(slotFromText('오전 10시'), '오전');
  assert.equal(slotFromText('아무 때나 괜찮아요'), 'any');
  assert.equal(slotFromText('평수는 34평'), null);
});

test('요청서 「원하는 날짜가 있어요 : 2027년 2월 2일(화)」 → 날짜 확정, 시간대 없음', () => {
  const w = readWantedDate('서비스: 입주청소\n희망 날짜: 원하는 날짜가 있어요. : 2027년 2월 2일(화)\n지역: 서울', [], TODAY);
  assert.equal(w.kind, 'date');
  assert.equal(w.ymd, '2027-02-02');
  assert.equal(w.slot, null);
  assert.equal(w.from, 'request');
});

test('요청서 「가장 빠른 일정」 → 시기만 · 대화에서 「1월 5일 오전요」 → 날짜·시간대 확정(대화가 먼저)', () => {
  const a = readWantedDate('희망 날짜: 가장 빠른 일정', [], TODAY);
  assert.equal(a.kind, 'period');
  const b = readWantedDate('희망 날짜: 가장 빠른 일정', ['안녕하세요', '1월 5일 오전요'], TODAY);
  assert.equal(b.kind, 'date');
  assert.equal(b.ymd, '2027-01-05');
  assert.equal(b.slot, '오전');
  assert.equal(b.from, 'chat');
});

test('날짜는 요청서, 시간대는 나중 대화에서 「오후요」', () => {
  const w = readWantedDate('희망 날짜: 원하는 날짜가 있어요. : 2027년 1월 20일(수)', ['견적 얼마예요', '오후요'], TODAY);
  assert.equal(w.ymd, '2027-01-20');
  assert.equal(w.slot, '오후');
});
