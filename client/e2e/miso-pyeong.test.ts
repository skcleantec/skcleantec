import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseMisoPyeong } from '../src/utils/crmMisoImport';
test('미소 평수: 숫자만, ㎡는 평으로, 버튼 글자는 빈칸', () => {
  assert.equal(parseMisoPyeong('전화하기'), '');
  assert.equal(parseMisoPyeong('24 (전용)'), '24');
  assert.equal(parseMisoPyeong('33평'), '33');
  assert.equal(parseMisoPyeong('84㎡'), '25.4');
  assert.equal(parseMisoPyeong(''), '');
  assert.equal(parseMisoPyeong('25.5'), '25.5');
});
