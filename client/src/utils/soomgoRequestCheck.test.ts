import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { checkSoomgoRequest, soomgoCountFromAnswer, soomgoDateFromAnswer, soomgoFactsFromPairs, soomgoMemoToPairs } from '../../../shared/soomgoRequestCheck.ts';

/** 실제 숨고 요청서(2026-12) 모양 그대로 — 양식 A */
const MEMO_A = `어떤 서비스를 원하시나요?
이사청소

어떤 건물인가요?
아파트

방 개수를 선택해주세요.
3개

화장실 개수를 선택해주세요.
1개

베란다 개수를 선택해주세요.
3개

공간에 해당하는 항목을 선택해주세요.
해당 없음

추가로 원하시는 서비스가 있나요?
없음

공급면적(평수)을 입력해 주세요.
59m2

청소 희망일을 선택해주세요.
원하는 날짜가 있어요. : 2026년 12월 14일(월)

지역을 선택해주세요.
경기 시흥시 대야동

청소 관련 문의사항을 알려주세요!
고수와 상담 시 논의할게요`;

/** 양식 B */
const MEMO_B = `건물 유형을 선택해주세요.
오피스텔

방은 몇 개인가요?
2개

화장실은 몇 개인가요?
기타: 4

베란다는 몇 개인가요?
청소할 필요 없어요.

복층인가요?
네.

테라스가 있나요?
아니요.

추가로 원하시는 서비스가 있나요?
곰팡이 제거 외부 유리창 청소

청소 공간의 면적을 입력해주세요.
전용 18평

서비스를 받고 싶은 날이 언제인가요?
협의 가능해요.

서비스를 받고 싶은 지역이 어디인가요?
서울 강서구 등촌1동

청소 관련 희망사항을 알려주세요!
지금 작성할게요: 방 3개 중 2개만, 2027 1 5 이후면 좋겠어요`;

describe('숨고 요청서 점검', () => {
  it('메모를 질문·답 묶음으로 나눈다', () => {
    assert.equal(soomgoMemoToPairs(MEMO_A).length, 11);
    assert.equal(soomgoMemoToPairs(MEMO_B).length, 11);
    assert.equal(soomgoMemoToPairs('').length, 0);
  });

  it('양식 A — 각 칸 값을 메모에서 읽는다', () => {
    const f = soomgoFactsFromPairs(soomgoMemoToPairs(MEMO_A));
    assert.equal(f.serviceType, '이사청소');
    assert.equal(f.buildingType, '아파트');
    assert.equal(f.roomCount, 3);
    assert.equal(f.bathroomCount, 1);
    assert.equal(f.balconyCount, 3);
    assert.equal(f.areaAnswer, '59m2');
    assert.equal(f.areaQuestion, '공급면적(평수)을 입력해 주세요.');
    assert.equal(f.preferredDate, '2026-12-14');
    assert.equal(f.region, '경기 시흥시 대야동');
    assert.equal(f.note, '');
  });

  it('양식 B — 질문 말이 달라도 읽는다', () => {
    const f = soomgoFactsFromPairs(soomgoMemoToPairs(MEMO_B));
    assert.equal(f.has.service, false);
    assert.equal(f.buildingType, '오피스텔');
    assert.equal(f.roomCount, 2);
    assert.equal(f.bathroomCount, 4);
    assert.equal(f.balconyCount, null);
    assert.equal(f.loft, true);
    assert.equal(f.terrace, false);
    assert.equal(f.areaAnswer, '전용 18평');
    assert.equal(f.preferredDate, '');
    assert.equal(f.region, '서울 강서구 등촌1동');
    assert.equal(f.extraServices, '곰팡이 제거 외부 유리창 청소');
  });

  it('맞게 갖고온 값은 그대로 두고 모두 「같음」', () => {
    const r = checkSoomgoRequest({ requestMemo: MEMO_A, pyeong: '59m2', roomCount: 3, bathroomCount: 1, balconyCount: 3, region: '경기 시흥시 대야동', preferredDate: '원하는 날짜가 있어요. : 2026년 12월 14일(월)', serviceType: '이사청소', buildingType: '아파트' });
    assert.equal(r.complete, true);
    assert.equal(r.changed, 0);
    assert.equal(r.needCheck, 0);
    assert.equal(r.data.preferredDate, '2026-12-14');
    assert.equal(r.data.roomCount, 3);
  });

  it('틀리거나 빈 칸은 메모 기준으로 고친다', () => {
    const r = checkSoomgoRequest({ requestMemo: MEMO_A, pyeong: '3', roomCount: 1, bathroomCount: null, balconyCount: 3, region: null, preferredDate: null });
    assert.equal(r.data.roomCount, 3);
    assert.equal(r.data.bathroomCount, 1);
    assert.equal(r.data.pyeong, '59m2');
    assert.equal(r.data.region, '경기 시흥시 대야동');
    assert.equal(r.data.preferredDate, '2026-12-14');
    assert.equal(r.lines.find((l) => l.key === 'room')?.status, 'fixed');
    assert.equal(r.lines.find((l) => l.key === 'bathroom')?.status, 'filled');
    assert.equal(r.lines.find((l) => l.key === 'area')?.status, 'fixed');
    assert.equal(r.data.requestPairs?.length, 11);
  });

  it('날짜를 고르지 않았으면 메모의 다른 숫자를 날짜로 잡지 않는다', () => {
    const r = checkSoomgoRequest({ requestMemo: MEMO_B, preferredDate: '2027-01-05' });
    assert.equal(r.data.preferredDate, null);
    assert.equal(r.data.balconyCount, null);
    assert.equal(r.data.bathroomCount, 4);
  });

  it('요청서를 못 읽었으면 아무것도 바꾸지 않고 알린다', () => {
    const r = checkSoomgoRequest({ requestMemo: '', pyeong: '24', roomCount: 3 });
    assert.equal(r.complete, false);
    assert.equal(r.data.pyeong, '24');
    assert.equal(r.data.roomCount, 3);
    assert.equal(r.lines[0].status, 'check');
  });

  it('질문이 빠진 요청서는 빠진 것을 알려 준다', () => {
    const cut = MEMO_A.split('\n\n').slice(0, 4).join('\n\n');
    const r = checkSoomgoRequest({ requestMemo: cut, pyeong: '24평', region: '서울 강서구' });
    assert.equal(r.complete, false);
    assert.deepEqual(r.missing, ['면적', '희망일', '지역']);
    assert.equal(r.data.pyeong, '24평');
    assert.equal(r.data.region, '서울 강서구');
  });

  it('개수·날짜 답 읽기', () => {
    assert.equal(soomgoCountFromAnswer('3개'), 3);
    assert.equal(soomgoCountFromAnswer('기타: 4'), 4);
    assert.equal(soomgoCountFromAnswer('기타: 작은 베란다 3개'), 3);
    assert.equal(soomgoCountFromAnswer('청소할 필요 없음'), null);
    assert.equal(soomgoCountFromAnswer('기타: 사진첨부'), null);
    assert.equal(soomgoDateFromAnswer('원하는 날짜가 있어요.: 2027년 2월 28일(일)'), '2027-02-28');
    assert.equal(soomgoDateFromAnswer('2026-12-05'), '2026-12-05');
    assert.equal(soomgoDateFromAnswer('기타: 12/20 오후타임 원합니다'), '');
    assert.equal(soomgoDateFromAnswer('일주일 이내로 진행하고 싶어요.'), '');
  });
});

/** 숨고 연동 프로그램(parse.js)의 「빠진 기본 질문」 판단이 점검과 같은지 */
describe('숨고 연동 프로그램 — 빠진 기본 질문', async () => {
  const { createRequire } = await import('node:module');
  const SGP = createRequire(import.meta.url)('../../../tools/soomgo-extension/extension/parse.js') as {
    missingBasics: (d: { requestPairs?: { question: string; answer: string }[] }) => string[];
    buildMemo: (d: { requestPairs?: { question: string; answer: string }[] }) => string | null;
  };
  it('두 양식 모두 다 읽었으면 빠진 것이 없다', () => {
    assert.deepEqual(SGP.missingBasics({ requestPairs: soomgoMemoToPairs(MEMO_A) }), []);
    assert.deepEqual(SGP.missingBasics({ requestPairs: soomgoMemoToPairs(MEMO_B) }), []);
  });
  it('덜 읽었으면 점검과 같은 것을 빠졌다고 본다', () => {
    const cut = soomgoMemoToPairs(MEMO_A).slice(0, 4);
    assert.deepEqual(SGP.missingBasics({ requestPairs: cut }), ['면적', '희망일', '지역']);
    assert.deepEqual(checkSoomgoRequest({ requestPairs: cut }).missing, ['면적', '희망일', '지역']);
    assert.equal(SGP.missingBasics({}).length, 6);
  });
  it('메모는 읽은 질문·답 전체 그대로다', () => {
    assert.equal(SGP.buildMemo({ requestPairs: soomgoMemoToPairs(MEMO_A) }), MEMO_A);
    assert.equal(SGP.buildMemo({ requestPairs: soomgoMemoToPairs(MEMO_B) }), MEMO_B);
  });
});
