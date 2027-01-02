import test from 'node:test';
import assert from 'node:assert/strict';
import { readLostToOther } from './aiChatbotLostRead.ts';

test('다른 업체로 정한 말은 잡는다', () => {
  for (const s of [
    '다른 업체 고용했어요',
    '죄송한데 다른 곳이랑 진행하기로 했어요',
    '이미 다른데서 예약했습니다',
    '업체 정했어요 감사합니다',
    '타업체로 계약했습니다',
    '다른 고수님으로 결정했어요~',
    '이미 계약했어요',
    '딴데서 하기로 했어요',
    '다른 업체랑 했어요',
  ]) assert.equal(readLostToOther(s), true, s);
});

test('우리 고용·고민 중·일반 말은 안 잡는다', () => {
  for (const s of [
    '고용했어요',
    '여기로 하기로 했어요',
    '아직 다른 업체랑 비교 중이에요',
    '다른 업체는 얼마인가요?',
    '다른 곳도 알아보는 중이에요',
    '예약 가능할까요?',
    '네 감사합니다',
    '다른 날짜로 예약할게요',
    '',
  ]) assert.equal(readLostToOther(s), false, s);
});
