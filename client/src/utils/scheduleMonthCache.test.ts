import test from 'node:test';
import assert from 'node:assert/strict';

(globalThis as { window?: unknown }).window = { location: { hostname: 'x' } };
let calls = 0;
let fail = false;
globalThis.fetch = (async () => {
  calls += 1;
  const n = calls;
  if (fail) return { ok: false, status: 500, json: async () => ({}) };
  return { ok: true, json: async () => ({ items: [{ id: `i${n}` }] }) };
}) as unknown as typeof fetch;

const m = await import('./scheduleMonthCache');
const R = ['2027-01-01', '2027-01-31'] as const;

test('메뉴 누름으로 미리 읽은 것은 한 번만 이어받는다', async () => {
  calls = 0;
  m.preloadScheduleMonth('t1', ...R, true);
  m.preloadScheduleMonth('t1', ...R, true);
  assert.equal(calls, 1);
  assert.equal((await m.openScheduleMonth('t1', ...R)).items[0].id, 'i1');
  assert.equal((await m.openScheduleMonth('t1', ...R)).items[0].id, 'i2');
});

test('한가할 때 읽은 것은 최신으로 쓰지 않는다', async () => {
  calls = 0;
  m.preloadScheduleMonth('t2', ...R, false);
  assert.equal((await m.openScheduleMonth('t2', ...R)).items[0].id, 'i2');
});

test('한가할 때 읽는 중에 메뉴를 누르면 새로 읽는다', async () => {
  calls = 0;
  m.preloadScheduleMonth('t3', ...R, false);
  m.preloadScheduleMonth('t3', ...R, true);
  assert.equal(calls, 2);
  assert.equal((await m.openScheduleMonth('t3', ...R)).items[0].id, 'i2');
});

test('다른 로그인의 자료는 보이지 않고 지워진다', () => {
  m.writeScheduleMonthCache('a', ...R, [{ id: 'x' }] as never);
  assert.equal(m.readScheduleMonthCache('b', ...R), null);
  m.writeScheduleMonthCache('b', ...R, [{ id: 'y' }] as never);
  assert.equal(m.readScheduleMonthCache('a', ...R), null);
});

test('미리 읽기가 실패하면 화면이 다시 읽는다', async () => {
  fail = true;
  m.preloadScheduleMonth('t4', ...R, true);
  const p = m.openScheduleMonth('t4', ...R);
  fail = false;
  assert.equal((await p).items.length, 1);
});
