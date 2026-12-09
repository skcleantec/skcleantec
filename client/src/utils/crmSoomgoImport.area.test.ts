import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  buildSoomgoAreaResolveRaw,
  parseSoomgoPyeongForCrm,
  pickSoomgoAreaPair,
} from './crmSoomgoImport.ts';

describe('숨고 면적 문구', () => {
  it('공급면적 질문을 답 앞에 붙이고 메모 숫자는 넣지 않는다', () => {
    const pair = pickSoomgoAreaPair([
      { question: '청소할 면적을 알려주세요', answer: '거실만' },
      { question: '공급면적(평수)를 알려주세요', answer: '24평' },
      { question: '평일에 가능한가요', answer: '네' },
    ]);
    assert.equal(pair?.answer, '24평');
    assert.equal(buildSoomgoAreaResolveRaw(pair?.question, pair?.answer), '공급면적 24평');
  });

  it('답에 전용이라고 적혀 있으면 질문의 공급으로 덮지 않는다', () => {
    assert.equal(buildSoomgoAreaResolveRaw('공급면적(평수)', '전용 59㎡ (24평)'), '전용 59㎡ (24평)');
  });

  it('공급 84㎡는 25평, 앞에 적은 24평은 뒤의 59㎡를 쓰지 않는다', () => {
    assert.equal(parseSoomgoPyeongForCrm('공급면적 84㎡', '아파트'), '25');
    assert.equal(parseSoomgoPyeongForCrm('24평 (전용 59㎡)', '아파트'), '24');
    assert.equal(parseSoomgoPyeongForCrm('공급면적 20평대', '아파트'), '');
  });

  it('평일 질문·숫자 없는 답은 면적으로 고르지 않고, 집 크기·몇 평 질문은 고른다', () => {
    assert.equal(pickSoomgoAreaPair([{ question: '평일에 가능한가요', answer: '네 2일 가능' }]), null);
    assert.equal(pickSoomgoAreaPair([{ question: '청소할 면적', answer: '거실만' }]), null);
    assert.equal(pickSoomgoAreaPair([{ question: '집 크기는 어떻게 되나요?', answer: '34평' }])?.answer, '34평');
    assert.equal(pickSoomgoAreaPair([{ question: '몇 평인가요?', answer: '25' }])?.answer, '25');
    assert.equal(parseSoomgoPyeongForCrm('거실만', '아파트'), '');
    assert.equal(parseSoomgoPyeongForCrm('24.5평', '아파트'), '24.5');
  });
});
