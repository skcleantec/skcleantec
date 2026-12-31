import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { classifyAiQuote } from './telecrmAiQuoteClassify.js';
import { resolveAiQuoteCore, skAiQuoteBaseRows } from './telecrmAiQuoteBase.js';
import {
  draftAreaTeaching,
  judgeBareAreaUnit,
  resolveTelecrmArea,
  type AreaCaseRow,
  type AreaLedgerGroup,
} from './telecrmAreaResolve.js';

const TYPE59: AreaLedgerGroup = { exclusiveSqm: 59, supplyPyeong: 25 };
const TYPE84: AreaLedgerGroup = { exclusiveSqm: 84, supplyPyeong: 34 };

describe('면적 해석', () => {
  it('앞에 적은 평수는 뒤의 ㎡보다 먼저 쓴다', () => {
    const result = resolveTelecrmArea({ raw: '24평 (전용 59㎡)', buildingType: '아파트' });
    assert.equal(result.status, '확정');
    assert.equal(result.pyeong, 24);
  });

  it('공급이라고 적은 84㎡는 공급 25평', () => {
    const result = resolveTelecrmArea({ raw: '공급면적 84㎡', buildingType: '아파트' });
    assert.equal(result.status, '확정');
    assert.equal(result.pyeong, 25);
  });

  it('공급이라고 적은 25평은 공급 25평', () => {
    const result = resolveTelecrmArea({ raw: '공급면적 25평', buildingType: '아파트' });
    assert.equal(result.status, '확정');
    assert.equal(result.pyeong, 25);
  });

  it('아파트 전용 84㎡는 공급 34평', () => {
    const result = resolveTelecrmArea({ raw: '전용 84㎡', buildingType: '아파트' });
    assert.equal(result.status, '확정');
    assert.equal(result.pyeong, 34);
  });

  it('20평대는 숫자로 확정하지 않는다', () => {
    const result = resolveTelecrmArea({ raw: '공급면적 20평대', buildingType: '아파트' });
    assert.equal(result.status, '확인 필요');
    assert.equal(result.pyeong, null);
  });

  it('아파트 33평은 공급 33평', () => {
    const result = resolveTelecrmArea({ raw: '33평', buildingType: '아파트' });
    assert.equal(result.status, '확정');
    assert.equal(result.pyeong, 33);
    assert.equal(result.source, '기본 규칙');
  });

  it('아파트 25평이고 주소가 없으면 확인 필요', () => {
    const result = resolveTelecrmArea({ raw: '25평', buildingType: '아파트' });
    assert.equal(result.status, '확인 필요');
    assert.equal(result.pyeong, null);
    assert.equal(result.candidates.some((row) => row.pyeong === 25), true);
    assert.equal(result.candidates.some((row) => row.pyeong === 34), true);
  });

  it('단지에 59형만 있으면 공급 25평', () => {
    const result = resolveTelecrmArea({ raw: '25평', buildingType: '아파트', address: '래미안아파트', ledger: [TYPE59] });
    assert.equal(result.status, '확정');
    assert.equal(result.pyeong, 25);
    assert.equal(result.source, '건축물대장');
  });

  it('건축물대장 공급 33.9평은 34평으로 견적', () => {
    const result = resolveTelecrmArea({
      raw: '33평',
      buildingType: '아파트',
      address: '잠실엘스',
      ledger: [{ exclusiveSqm: 84.8, supplyPyeong: 33.9 }],
    });
    assert.equal(result.status, '확정');
    assert.equal(result.pyeong, 34);
    assert.equal(result.source, '건축물대장');
    assert.match(result.reason, /공급 34평 \(건축물대장 33\.9평\)/);
  });

  it('건축물대장 후보 25.7과 33.9는 26평과 34평', () => {
    const result = resolveTelecrmArea({
      raw: '25평',
      buildingType: '아파트',
      address: '잠실엘스',
      ledger: [
        { exclusiveSqm: 60, supplyPyeong: 25.7 },
        { exclusiveSqm: 84.8, supplyPyeong: 33.9 },
      ],
    });
    assert.equal(result.status, '확인 필요');
    assert.equal(result.pyeong, null);
    assert.equal(result.candidates[0]?.pyeong, 26);
    assert.equal(result.candidates[0]?.label, '공급 26평(59형)');
    assert.equal(result.candidates[1]?.pyeong, 34);
    assert.equal(result.candidates[1]?.label, '공급 34평(84형)');
  });

  it('단지에 84형만 있으면 공급 34평', () => {
    const result = resolveTelecrmArea({ raw: '25평', buildingType: '아파트', address: '래미안아파트', ledger: [TYPE84] });
    assert.equal(result.status, '확정');
    assert.equal(result.pyeong, 34);
    assert.equal(result.source, '건축물대장');
  });

  it('오피스텔 공급 30평은 전용 16평', () => {
    const result = resolveTelecrmArea({ raw: '공급 30평', buildingType: '오피스텔' });
    assert.equal(result.status, '확정');
    assert.equal(result.pyeong, 16);
  });

  it('빌라 공급 20평은 비율이 없으면 확인 필요', () => {
    const result = resolveTelecrmArea({ raw: '공급 20평', buildingType: '빌라(연립)' });
    assert.equal(result.status, '확인 필요');
    assert.equal(result.pyeong, 20); // 빈칸 대신 고객이 적은 값, 확인 필요 표시
  });

  it('아파트 84는 확인 필요, 후보 34평과 84평', () => {
    const result = resolveTelecrmArea({ raw: '84', buildingType: '아파트' });
    assert.equal(result.status, '확인 필요');
    assert.equal(result.pyeong, null);
    assert.equal(result.candidates[0]?.pyeong, 34);
    assert.match(result.candidates[0]?.label ?? '', /84형/);
    assert.equal(result.candidates[1]?.pyeong, 84);
    assert.match(result.candidates[1]?.label ?? '', /84평/);
  });

  it('아파트 59는 확인 필요, 후보 25평과 59평', () => {
    const result = resolveTelecrmArea({ raw: '59', buildingType: '아파트' });
    assert.equal(result.status, '확인 필요');
    assert.equal(result.pyeong, null);
    assert.equal(result.candidates[0]?.pyeong, 25);
    assert.match(result.candidates[0]?.label ?? '', /59형/);
    assert.equal(result.candidates[1]?.pyeong, 59);
  });

  it('공급 22평은 전용 학습보다 고객 표시가 우선', () => {
    const taught = draftAreaTeaching('아파트 고객이 22평이라고 하면 전용이야');
    assert.ok(taught);
    const result = resolveTelecrmArea({ raw: '공급 22평', buildingType: '아파트', rules: taught.rules.map((row) => row.spec) });
    assert.equal(result.status, '확정');
    assert.equal(result.pyeong, 22);
    assert.equal(result.source, '기본 규칙');
  });

  it('아파트 22평을 전용으로 배우면 공급 30평 (전용 22평 ≈ 74㎡ = 74형, 실측 30평)', () => {
    const taught = draftAreaTeaching('아파트 고객이 22평이라고 하면 전용이야');
    assert.ok(taught);
    const result = resolveTelecrmArea({ raw: '22평', buildingType: '아파트', rules: taught.rules.map((row) => row.spec) });
    assert.equal(result.status, '확정');
    assert.equal(result.pyeong, 30);
    assert.equal(result.source, '사장님 기준');
    assert.match(taught.reply, /30평/);
  });

  it('같은 단지 사례 2건이면 확정', () => {
    const cases: AreaCaseRow[] = [
      { addressKey: '래미안아파트', customerValue: 25, customerMark: null, supplyPyeong: 25 },
      { addressKey: '래미안아파트', customerValue: 25, customerMark: null, supplyPyeong: 25 },
    ];
    const result = resolveTelecrmArea({
      raw: '25평',
      buildingType: '아파트',
      address: '래미안아파트 101동 1502호',
      cases,
      ledger: [TYPE59, TYPE84],
    });
    assert.equal(result.status, '확정');
    assert.equal(result.pyeong, 25);
    assert.equal(result.source, '사례');
    assert.match(result.reason, /사례 2건/);
  });
});

describe('방 구조로 평·㎡ 가리기', () => {
  it('오피스텔 1.5룸 31은 9평이고 기준표 15만', () => {
    const result = resolveTelecrmArea({
      raw: '31',
      buildingType: '오피스텔',
      roomText: '기타: 1.5룸',
      bathroomCount: 1,
    });
    assert.equal(result.status, '확정');
    assert.equal(result.pyeong, 9);
    assert.equal(result.reinterpreted, 'sqm');
    assert.equal(result.literalPyeong, 31);
    assert.equal(result.reason, '고객이 적은 값 31 · 오피스텔 1.5룸 → 31㎡로 봄 → 전용 9평');
    assert.doesNotMatch(result.reason, /아파트 공급/);
    const classified = classifyAiQuote({
      propertyTypeLabel: '오피스텔',
      isOneRoom: true,
      roomCount: 1,
      bathroomCount: 1,
      areaPyeong: result.pyeong,
    });
    const quote = resolveAiQuoteCore({ classified, propertyLabel: '오피스텔', baseRows: skAiQuoteBaseRows() });
    assert.equal(quote?.amountWon, 150000);
    assert.match(quote?.label ?? '', /20평 이하/);
    assert.match(quote?.label ?? '', /기준표/);
  });

  it('오피스텔 원룸 15는 15평 그대로', () => {
    const result = resolveTelecrmArea({ raw: '15', buildingType: '오피스텔', isOneRoom: true, roomText: '원룸' });
    assert.equal(result.pyeong, 15);
    assert.equal(result.status, '확정');
    assert.equal(result.reinterpreted, null);
  });

  it('아파트 방3 84는 확인 필요이고 후보에 공급 34평', () => {
    const result = resolveTelecrmArea({ raw: '84', buildingType: '아파트', roomCount: 3, bathroomCount: 2 });
    assert.equal(result.status, '확인 필요');
    assert.equal(result.pyeong, null);
    assert.equal(result.reinterpreted, null);
    assert.equal(result.candidates.some((row) => row.pyeong === 34), true);
    assert.match(result.candidates.find((row) => row.pyeong === 34)?.label ?? '', /84형/);
  });

  it('아파트 방3 84㎡는 공급 34평', () => {
    const result = resolveTelecrmArea({ raw: '84㎡', buildingType: '아파트', roomCount: 3, bathroomCount: 2 });
    assert.equal(result.status, '확정');
    assert.equal(result.pyeong, 34);
    assert.equal(result.reinterpreted, null);
  });

  it('아파트 방3 59는 확인 필요', () => {
    const result = resolveTelecrmArea({ raw: '59', buildingType: '아파트', roomCount: 3, bathroomCount: 2 });
    assert.equal(result.status, '확인 필요');
    assert.equal(result.pyeong, null);
    assert.equal(result.reinterpreted, null);
    assert.equal(result.candidates.some((row) => row.pyeong === 25), true);
  });

  it('아파트 방2 공급면적 73은 공급 22평', () => {
    const result = resolveTelecrmArea({ raw: '공급면적 73', buildingType: '아파트', roomCount: 2, bathroomCount: 1 });
    assert.equal(result.status, '확정');
    assert.equal(result.pyeong, 22);
    assert.equal(result.reinterpreted, 'sqm');
    assert.equal(result.literalPyeong, 73);
    assert.equal(result.reason, '고객이 적은 값 73 · 아파트 방2 → 73㎡로 봄 → 공급 22평');
  });

  it('아파트 방2 공급면적 84는 대표 전용 크기라 확인 필요', () => {
    const result = resolveTelecrmArea({ raw: '공급면적 84', buildingType: '아파트', roomCount: 2, bathroomCount: 1 });
    assert.equal(result.status, '확인 필요');
    assert.equal(result.pyeong, null);
    assert.equal(result.reinterpreted, 'sqm');
    assert.equal(result.candidates.some((row) => row.pyeong === 34), true);
  });

  it('빌라 방2 59는 전용 18평', () => {
    const result = resolveTelecrmArea({ raw: '59', buildingType: '빌라', roomCount: 2, bathroomCount: 1 });
    assert.equal(result.status, '확정');
    assert.equal(result.pyeong, 18);
    assert.equal(result.reinterpreted, 'sqm');
    assert.equal(result.literalPyeong, 59);
    assert.equal(result.reason, '고객이 적은 값 59 · 빌라 방2 → 59㎡로 봄 → 전용 18평');
  });

  it('방3 33은 33평 그대로이고 아파트는 공급', () => {
    const result = resolveTelecrmArea({ raw: '33', buildingType: '아파트', roomCount: 3 });
    assert.equal(result.pyeong, 33);
    assert.equal(result.reinterpreted, null);
    assert.match(result.reason, /아파트 공급 33평 \(기본 규칙\)/);
  });

  it('31평이라고 적으면 오피스텔 1.5룸이어도 31평', () => {
    const result = resolveTelecrmArea({
      raw: '31평',
      buildingType: '오피스텔',
      roomText: '기타: 1.5룸',
      bathroomCount: 1,
    });
    assert.equal(result.pyeong, 31);
    assert.equal(result.reinterpreted, null);
    assert.match(result.reason, /오피스텔 전용 31평/);
    assert.doesNotMatch(result.reason, /아파트 공급/);
  });

  it('방 정보가 없으면 아파트 84는 지금처럼 확인 필요', () => {
    const result = resolveTelecrmArea({ raw: '84', buildingType: '아파트' });
    assert.equal(result.status, '확인 필요');
    assert.equal(result.pyeong, null);
    assert.equal(result.reinterpreted, null);
  });

  it('빌라 기본 문구는 전용', () => {
    const result = resolveTelecrmArea({ raw: '18평', buildingType: '빌라(연립)' });
    assert.equal(result.pyeong, 18);
    assert.match(result.reason, /빌라\(연립\) 전용 18평/);
    assert.doesNotMatch(result.reason, /아파트 공급/);
  });

  it('주거 유형만 오피스텔이면 아파트 공급이라고 하지 않는다', () => {
    const result = resolveTelecrmArea({ raw: '18평', propertyType: '오피스텔' });
    assert.match(result.reason, /오피스텔 전용 18평/);
    assert.doesNotMatch(result.reason, /아파트/);
  });

  it('사장님이 오피스텔 31평 규칙을 적어 두면 ㎡로 바꾸지 않는다', () => {
    const taught = draftAreaTeaching('오피스텔 고객이 31평이라고 하면 전용이야');
    assert.ok(taught);
    const result = resolveTelecrmArea({
      raw: '31',
      buildingType: '오피스텔',
      roomText: '기타: 1.5룸',
      bathroomCount: 1,
      rules: taught.rules.map((row) => row.spec),
    });
    assert.equal(result.reinterpreted, null);
    assert.notEqual(result.pyeong, 9);
    assert.equal(result.source, '사장님 기준');
  });

  it('방 수가 기타여도 원문에서 투룸을 읽어 ㎡로만 가린다', () => {
    const judged = judgeBareAreaUnit({ value: 59, unitExplicit: false, roomCount: null, roomText: '기타: 투룸' });
    assert.equal(judged.applied, true);
    if (judged.applied) {
      assert.equal(judged.reinterpreted, 'sqm');
      assert.equal(judged.literalPyeong, 59);
      assert.match(judged.speech, /투룸/);
    }
  });

  it('방3 84는 평과 ㎡가 둘 다 범위 안이라 구조를 적용하지 않는다', () => {
    const judged = judgeBareAreaUnit({ value: 84, unitExplicit: false, buildingType: '아파트', roomCount: 3 });
    assert.equal(judged.applied, false);
  });
});

describe('면적 해석 — 공급㎡·전용㎡·전용평·표시 없는 ㎡ (2026-12-31, 건축물대장 2,130세대 실측 표)', () => {
  const apt3 = { buildingType: '아파트', roomCount: 3, bathroomCount: 2 };

  it('전용 84㎡는 공급 34평, 전용 59㎡는 25평, 74→30, 101→40, 114→44 (실측 표)', () => {
    for (const [sqm, pyeong] of [
      [84, 34],
      [59, 25],
      [74, 30],
      [101, 40],
      [114, 44],
      [49, 21],
      [39, 17],
    ] as const) {
      const r = resolveTelecrmArea({ raw: `전용 ${sqm}㎡`, ...apt3 });
      assert.equal(r.status, '확정', `${sqm}㎡`);
      assert.equal(r.pyeong, pyeong, `${sqm}㎡`);
    }
  });

  it('「전용 84.5평」은 ㎡로 보고 공급 34평', () => {
    const r = resolveTelecrmArea({ raw: '전용 84.5평', ...apt3 });
    assert.equal(r.status, '확정');
    assert.equal(r.pyeong, 34);
    assert.match(r.reason, /㎡로 봄|㎡/);
  });

  it('「전용 25평」(40 미만)은 그대로 전용평 → 공급 34평', () => {
    const r = resolveTelecrmArea({ raw: '전용 25평', ...apt3 });
    assert.equal(r.status, '확정');
    assert.equal(r.pyeong, 34);
  });

  it('값이 여럿이면 공급㎡를 먼저 쓴다: 19평(공급 62.36㎡, 전용 42.75㎡) → 19평', () => {
    const r = resolveTelecrmArea({ raw: '19평(공급면적 62.36㎡, 전용면적 42.75㎡)', buildingType: '아파트' });
    assert.equal(r.status, '확정');
    assert.equal(r.pyeong, 19);
  });

  it('「공급 29평 . 전용 22평」 → 공급 29평', () => {
    const r = resolveTelecrmArea({ raw: '공급 29평 . 전용 22평', buildingType: '아파트' });
    assert.equal(r.status, '확정');
    assert.equal(r.pyeong, 29);
  });

  it('표시 없는 ㎡가 대표 전용 크기면 전용으로 확정: 84.97㎡ → 34평, 59m2 → 25평', () => {
    assert.equal(resolveTelecrmArea({ raw: '84.97㎡', ...apt3 }).pyeong, 34);
    const r = resolveTelecrmArea({ raw: '59m2', buildingType: '아파트', roomCount: 2, bathroomCount: 1 });
    assert.equal(r.status, '확정');
    assert.equal(r.pyeong, 25);
  });

  it('표시 없는 ㎡가 대표 크기가 아니고 구조로도 못 가리면 전용·공급 두 후보로 묻는다: 147m2 방4', () => {
    const r = resolveTelecrmArea({ raw: '147m2', buildingType: '아파트', roomCount: 4, bathroomCount: 2 });
    assert.equal(r.status, '확인 필요');
    assert.equal(r.candidates.length, 2);
    assert.ok(r.candidates.some((c) => /전용/.test(c.label)) && r.candidates.some((c) => /공급/.test(c.label)));
  });

  it('표시 없는 ㎡를 방 구조로 가린다: 투룸 아파트 110m2 → 공급 33평(전용으로 보면 44평이라 투룸 범위 밖)', () => {
    const r = resolveTelecrmArea({ raw: '110m2', buildingType: '아파트', roomCount: 2, bathroomCount: 1 });
    assert.equal(r.status, '확정');
    assert.equal(r.pyeong, 33);
    assert.match(r.reason, /방2 구조에 맞는 쪽/);
  });

  it('표시 없는 ㎡가 구조로도 둘 다 되면 묻는다: 투룸 아파트 63m2 → 전용(25평)·공급(19평) 후보', () => {
    const r = resolveTelecrmArea({ raw: '63m2', buildingType: '아파트', roomCount: 2, bathroomCount: 1 });
    assert.equal(r.status, '확인 필요');
    assert.deepEqual(r.candidates.map((c) => c.pyeong).sort((x, y) => x - y), [19, 25]);
  });

  it('공급 112㎡ → 34평', () => {
    const r = resolveTelecrmArea({ raw: '공급 112㎡', ...apt3 });
    assert.equal(r.status, '확정');
    assert.equal(r.pyeong, 34);
  });

  it('숫자 뒤 타입 글자가 붙은 ㎡도 읽는다: 「96B㎡ (전용48B)」 오피스텔 → 전용 48㎡ → 15평, 「84A㎡」 아파트 → 34평', () => {
    const r = resolveTelecrmArea({ raw: '96B㎡ (전용48B)', buildingType: '오피스텔', roomCount: 2 });
    assert.equal(r.status, '확정');
    assert.equal(r.pyeong, 15);
    assert.equal(resolveTelecrmArea({ raw: '84A㎡', buildingType: '아파트', roomCount: 3, bathroomCount: 2 }).pyeong, 34);
  });

  it('표에 없는 전용 크기는 실측 비율(0.75)로: 전용 70㎡ → 28평', () => {
    const r = resolveTelecrmArea({ raw: '전용 70㎡', ...apt3 });
    assert.equal(r.status, '확정');
    assert.equal(r.pyeong, 28);
  });
});
