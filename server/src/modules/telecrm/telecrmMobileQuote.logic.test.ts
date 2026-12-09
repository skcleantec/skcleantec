import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  buildMobileQuotePayload,
  fillMobileQuoteText,
  mobileQuoteChatKey,
  parseMobileQuotePyeong,
} from './telecrmMobileQuote.logic.js';

test('견적 서식 바꿔 넣기 — PC 와 같은 칸', () => {
  const t = fillMobileQuoteText('{닉네임}님 {평수}평 {견적가}, 이벤트가 { 이벤트가 } (페이백 {페이백금액})', {
    nickname: '표정오',
    quoteTotalWon: 350000,
    paybackWon: 20000,
    pyeong: '35',
  });
  assert.equal(t, '표정오님 35평 350,000원, 이벤트가 330,000원 (페이백 20,000원)');
});

test('닉네임 없으면 고객명, 둘 다 없으면 고객', () => {
  assert.equal(fillMobileQuoteText('{닉네임}', { customerName: '홍길동' }), '홍길동');
  assert.equal(fillMobileQuoteText('{고객명}', {}), '고객');
});

test('평수 읽기', () => {
  assert.equal(parseMobileQuotePyeong('32평'), 32);
  assert.equal(parseMobileQuotePyeong('24.5'), 24.5);
  assert.equal(parseMobileQuotePyeong('105㎡'), 31.8);
  assert.equal(parseMobileQuotePyeong(''), null);
  assert.equal(parseMobileQuotePyeong('0'), null);
});

test('보낸 견적 기록 내용', () => {
  const p = buildMobileQuotePayload(34, 340000);
  assert.equal(p.pyeong, '34');
  assert.equal(p.grandTotalWon, 340000);
  assert.match(p.copyText, /34평 기본견적 340,000원/);
  assert.match(p.copyText, /합계 340,000원/);
});

test('채팅 열쇠', () => {
  assert.equal(mobileQuoteChatKey('soomgo', '240454371'), 'sg:240454371');
  assert.equal(mobileQuoteChatKey('miso', '3882923'), 'miso:3882923');
  assert.equal(mobileQuoteChatKey('kakao', '123'), null);
});
