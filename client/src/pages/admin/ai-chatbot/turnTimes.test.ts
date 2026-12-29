import { test } from 'node:test';
import assert from 'node:assert/strict';
import { attachTurnTimes, parseClock, parseDateLine } from './turnTimes';

const now = new Date('2026-12-29T04:00:00Z'); // 한국 12/29 13:00

test('날짜 줄 읽기 — 여러 모양', () => {
  assert.deepEqual(parseDateLine('2026년 12월 28일 일요일', now), { y: 2026, mo: 12, d: 28 });
  assert.deepEqual(parseDateLine('2026.12.28', now), { y: 2026, mo: 12, d: 28 });
  assert.deepEqual(parseDateLine('12월 28일', now), { y: 2026, mo: 12, d: 28 });
  assert.deepEqual(parseDateLine('1월 3일', now), { y: 2026, mo: 1, d: 3 });
  assert.deepEqual(parseDateLine('12월 30일', now), { y: 2025, mo: 12, d: 30 });
  assert.deepEqual(parseDateLine('오늘', now), { y: 2026, mo: 12, d: 29 });
  assert.deepEqual(parseDateLine('어제', now), { y: 2026, mo: 12, d: 28 });
  assert.equal(parseDateLine('안녕하세요', now), null);
});

test('시각 읽기 — 오전·오후', () => {
  assert.deepEqual(parseClock('오전 10:12'), { h: 10, mi: 12 });
  assert.deepEqual(parseClock('오후 3:05'), { h: 15, mi: 5 });
  assert.deepEqual(parseClock('오후 12:30'), { h: 12, mi: 30 });
  assert.deepEqual(parseClock('오전 12:10'), { h: 0, mi: 10 });
  assert.equal(parseClock(undefined), null);
});

test('대화에 시각 붙이기 — 날짜 줄은 빼고, 날짜 줄 전 메시지엔 안 붙인다', () => {
  const rows = [
    { from: 'c', text: '날짜 줄 전', time: '오전 9:00' },
    { from: 'd', text: '2026년 12월 28일 일요일' },
    { from: 'c', text: '안녕하세요', time: '오전 10:12' },
    { from: 'p', text: '네', time: '오후 1:03' },
    { from: 'd', text: '12월 29일' },
    { from: 'c', text: '내일요', time: '오전 8:00' },
    { from: 's', text: '[사진 1장]' },
  ];
  const out = attachTurnTimes(rows, now);
  assert.equal(out.length, 5);
  assert.equal(out[0].ts, undefined);
  assert.equal(new Date(out[1].ts!).toISOString(), '2026-12-28T01:12:00.000Z');
  assert.equal(new Date(out[2].ts!).toISOString(), '2026-12-28T04:03:00.000Z');
  assert.equal(new Date(out[3].ts!).toISOString(), '2026-12-28T23:00:00.000Z');
  assert.equal(out[4].ts, undefined);
});
