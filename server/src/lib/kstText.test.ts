import assert from 'node:assert/strict';
import test from 'node:test';
import { kstText } from './kstText.js';

test('한국 시각 글자 — 원래 방법과 늘 같다', () => {
  const old = (d: Date) => d.toLocaleString('sv-SE', { timeZone: 'Asia/Seoul' });
  const edges = ['1960-05-05T00:00:00Z', '1987-07-01T03:00:00Z', '1988-12-31T23:59:59Z', '1989-01-01T00:00:00Z', '2026-12-31T14:59:59.999Z', '2026-12-31T15:00:00Z', '2028-02-28T15:00:00Z', '1950-01-01T00:00:00Z'].map((x) => new Date(x));
  for (const d of [...edges, new Date(NaN)]) assert.equal(kstText(d), old(d));
  for (let i = 0; i < 5000; i += 1) {
    const d = new Date(Math.floor(Math.random() * 2.5e12) + 1e11);
    assert.equal(kstText(d), old(d), d.toISOString());
  }
});
