import { test } from 'node:test';
import assert from 'node:assert/strict';
import { keepUnsavedEditFields } from '../src/utils/keepUnsavedEditFields';

test('다시 읽어도 적고 있던 특이사항은 남는다', () => {
  const base = { specialNotes: '', memo: '', status: 'ORDER_FORM_PENDING', ids: ['a'] };
  const prev = { ...base, specialNotes: '팀장님 오전 9시 도착 부탁' };
  const next = { ...base, status: 'RECEIVED', memo: '발주서 요약' };
  assert.deepEqual(keepUnsavedEditFields(prev, base, next), {
    specialNotes: '팀장님 오전 9시 도착 부탁',
    memo: '발주서 요약',
    status: 'RECEIVED',
    ids: ['a'],
  });
});

test('처음 열 때는 서버 값', () => {
  const next = { specialNotes: 'x' };
  assert.deepEqual(keepUnsavedEditFields({ specialNotes: 'old' }, null, next), next);
});

test('배열도 내용으로 비교', () => {
  const base = { ids: ['a'] };
  assert.deepEqual(keepUnsavedEditFields({ ids: ['a'] }, base, { ids: ['b'] }), { ids: ['b'] });
  assert.deepEqual(keepUnsavedEditFields({ ids: ['c'] }, base, { ids: ['b'] }), { ids: ['c'] });
});
