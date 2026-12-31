import test from 'node:test';
import assert from 'node:assert/strict';
import { rememberedScheduleMonth, scheduleMonthRange } from './scheduleMonthRange';

test('한 달 범위 — 말일·윤년', () => {
  assert.deepEqual(scheduleMonthRange(2027, 1), { start: '2027-01-01', end: '2027-01-31' });
  assert.deepEqual(scheduleMonthRange(2027, 2), { start: '2027-02-01', end: '2027-02-28' });
  assert.deepEqual(scheduleMonthRange(2028, 2), { start: '2028-02-01', end: '2028-02-29' });
  assert.deepEqual(scheduleMonthRange(2026, 12), { start: '2026-12-01', end: '2026-12-31' });
});

test('마지막에 보던 달 — 없거나 이상하면 이번 달', () => {
  const now = new Date(2026, 11, 31);
  assert.deepEqual(rememberedScheduleMonth(() => null, now), { year: 2026, month: 12 });
  const m: Record<string, string> = { 'cbiseo.remember.adminSchedule.year': '2027', 'cbiseo.remember.adminSchedule.month': '1' };
  assert.deepEqual(rememberedScheduleMonth((k) => m[k] ?? null, now), { year: 2027, month: 1 });
  assert.deepEqual(rememberedScheduleMonth(() => '99', now), { year: 2026, month: 12 });
});
