import { test } from 'node:test';
import assert from 'node:assert/strict';
import { paysisBuyerName, paysisProductName } from './paysisWindow.adapter.js';

test('구매자 이름에서 숫자·메모를 뗀다', () => {
  assert.equal(paysisBuyerName('이슬기/미소 10시시작'), '이슬기');
  assert.equal(paysisBuyerName('홍길동 10시 작업'), '홍길동');
  assert.equal(paysisBuyerName('김민지(타나+숨고)A'), '김민지 A');
  assert.equal(paysisBuyerName('김철수'), '김철수');
  assert.equal(paysisBuyerName('010-1234'), '고객');
  assert.equal(paysisBuyerName(null), '고객');
});

test('상품명은 특수문자만 뺀다', () => {
  assert.equal(paysisProductName('이슬기/미소 10시시작 청소비'), '이슬기 미소 10시시작 청소비');
  assert.equal(paysisProductName(''), '청소서비스');
});
