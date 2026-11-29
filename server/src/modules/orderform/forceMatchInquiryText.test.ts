import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { mergeForceMatchText } from './forceMatchInquiryText.js';

describe('강제 매칭 특이사항·메모 합치기', () => {
  it('대상만 있으면 대상 값을 그대로 둔다', () => {
    assert.equal(mergeForceMatchText('엘리베이터 협소', null), '엘리베이터 협소');
    assert.equal(mergeForceMatchText('엘리베이터 협소', ''), '엘리베이터 협소');
    assert.equal(mergeForceMatchText('엘리베이터 협소', '  \n  '), '엘리베이터 협소');
  });

  it('원본만 있으면 원본 값을 넣는다', () => {
    assert.equal(mergeForceMatchText(null, '주차 협소'), '주차 협소');
    assert.equal(mergeForceMatchText('   ', '주차 협소'), '주차 협소');
  });

  it('둘 다 있고 다르면 대상 값, 빈 줄, 원본 값 순으로 합친다', () => {
    assert.equal(
      mergeForceMatchText('팀장 메모', '발주서 메모'),
      '팀장 메모\n\n발주서 메모',
    );
  });

  it('둘 다 같고 공백만 다르면 한 번만 남긴다', () => {
    assert.equal(mergeForceMatchText('같은 메모', '같은 메모'), '같은 메모');
    assert.equal(mergeForceMatchText('  같은 메모  ', '같은 메모'), '같은 메모');
  });
});

describe('강제 매칭 라우트', () => {
  it('특이사항과 메모는 합치기 함수로만 넣고 원본을 그대로 덮어쓰지 않는다', () => {
    const src = readFileSync(new URL('./orderform.routes.ts', import.meta.url), 'utf8');
    const start = src.indexOf("router.post('/:id/force-match-inquiry'");
    const end = src.indexOf("router.post('/:id/delete'");
    assert.ok(start >= 0 && end > start);
    const fn = src.slice(start, end);
    assert.equal(fn.includes('data.specialNotes = source.specialNotes'), false);
    assert.equal(fn.includes('data.memo = source.memo'), false);
    assert.match(fn, /mergeForceMatchText\(\s*targetInquiry\.specialNotes,\s*source\.specialNotes\s*\)/);
    assert.match(fn, /mergeForceMatchText\(\s*targetInquiry\.memo,\s*source\.memo\s*\)/);
  });
});
