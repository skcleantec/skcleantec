import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mergeTeamLeaderMemoIntoNotes } from './inquiryTeamLeaderMemo.js';

test('빈 특이사항에 메모', () => {
  assert.equal(mergeTeamLeaderMemoIntoNotes('', '주차 어려움'), '[팀장 전달]\n주차 어려움');
});
test('기존 특이사항 뒤에 붙임', () => {
  assert.equal(mergeTeamLeaderMemoIntoNotes('현관 비번 1234', 'A'), '현관 비번 1234\n\n[팀장 전달]\nA');
});
test('다시 저장하면 바꿔 넣음(중복 없음)', () => {
  const once = mergeTeamLeaderMemoIntoNotes('현관 비번', 'A\nB');
  const twice = mergeTeamLeaderMemoIntoNotes(once, 'C');
  assert.equal(twice, '현관 비번\n\n[팀장 전달]\nC');
});
test('뒤에 다른 머리말 묶음이 있으면 보존', () => {
  const prev = '[팀장 전달]\nA\n\n[관리자]\nX';
  assert.equal(mergeTeamLeaderMemoIntoNotes(prev, 'B'), '[팀장 전달]\nB\n\n[관리자]\nX');
});
test('비우면 묶음만 지움', () => {
  assert.equal(mergeTeamLeaderMemoIntoNotes('메모\n\n[팀장 전달]\nA', ''), '메모');
});
