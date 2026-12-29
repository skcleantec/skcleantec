import { test } from 'node:test';
import assert from 'node:assert/strict';
import { describeRoomFacts, roomFactsFromText } from './aiChatbotCrmQuote.js';

const SOOMGO = `서비스: 입주청소
평수: 84m^2평
지역: 서울 강북구 미아동
희망 날짜: 원하는 날짜가 있어요. : 2027년 2월 2일(화)
요청서 내용:
어떤 서비스를 원하시나요?
입주청소

어떤 건물인가요?
아파트

방 개수를 선택해주세요.
3개

화장실 개수를 선택해주세요.
2개

베란다 개수를 선택해주세요.
2개

공간에 해당하는 항목을 선택해주세요.
베란다 확장

공급면적(평수)을 입력해 주세요.
84m^2

지역을 선택해주세요.
서울 강북구 미아동`;

test('숨고 요청서 — ㎡는 평으로, 건물·방·화장실·베란다·지역을 읽는다', () => {
  const f = roomFactsFromText('soomgo', SOOMGO);
  // 단순 읽기는 25.4평 — 아파트 ㎡→공급평 환산은 CRM 면적 규칙(resolveArea)이 금액 계산 직전에 한다
  assert.equal(f.pyeong, 25.4);
  assert.equal(f.areaRaw, '84m^2');
  assert.equal(f.pyeongFrom, 'request');
  assert.equal(f.propertyType, '아파트');
  assert.equal(f.roomCount, 3);
  assert.equal(f.bathroomCount, 2);
  assert.equal(f.balconyCount, 2);
  assert.equal(f.isOneRoom, false);
  assert.equal(f.region, '서울 강북구 미아동');
  assert.equal(describeRoomFacts(f), '25.4평 · 아파트 · 방 3 · 화장실 2 · 베란다 2');
});

test('미소 주문 정보 — 평수·방·건물·지역', () => {
  const f = roomFactsFromText('miso', `[미소 주문 정보]\n서비스: 이사청소\n평수: 30평\n방: 거실 + 방 3개 이상\n건물: 주택/빌라\n지역: 경기 오산시 유엔평화로19번길 54-11 1층\n희망 날짜: 2026년 12월 24일(목)`);
  assert.equal(f.pyeong, 30);
  assert.equal(f.roomCount, 3);
  assert.equal(f.propertyType, '주택/빌라');
  assert.equal(f.region?.startsWith('경기 오산시'), true);
});

test('요청서가 없으면 고객 말에서 평수·건물·방 수를 읽는다 (단위 없는 숫자는 믿지 않는다)', () => {
  const f = roomFactsFromText('soomgo', null, ['내일 2시에 가능할까요?', '빌라 투룸이에요', '전용 18평입니다']);
  assert.equal(f.pyeong, 18);
  assert.equal(f.pyeongFrom, 'chat');
  assert.equal(f.propertyType, '빌라');
  assert.equal(f.roomCount, 2);
  const g = roomFactsFromText('soomgo', null, ['방 3개 화장실 2개고요 32평 아파트요']);
  assert.equal(g.pyeong, 32);
  assert.equal(g.roomCount, 3);
  assert.equal(g.bathroomCount, 2);
  assert.equal(g.propertyType, '아파트');
  const none = roomFactsFromText('soomgo', null, ['25일에 가능해요?', '1200만원이요']);
  assert.equal(none.pyeong, null);
});

test('요청서 평수가 있으면 고객 말의 평수로 덮지 않는다', () => {
  const f = roomFactsFromText('soomgo', SOOMGO, ['30평 아니고요']);
  assert.equal(f.pyeong, 25.4);
  assert.equal(f.areaRaw, '84m^2');
  assert.equal(f.pyeongFrom, 'request');
});

test('원룸 — 오피스텔 원룸은 isOneRoom', () => {
  const f = roomFactsFromText('soomgo', null, ['오피스텔 원룸 8평이에요']);
  assert.equal(f.isOneRoom, true);
  assert.equal(f.pyeong, 8);
});
