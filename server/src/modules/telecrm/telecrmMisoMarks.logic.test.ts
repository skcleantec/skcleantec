import assert from 'node:assert/strict';
import { describe, it, afterEach } from 'node:test';
import {
  loadMisoMarks,
  forwardMisoMarks,
  resetMisoMarksCacheForTests,
  setMisoMarksClockForTests,
} from './telecrmMisoMarks.cache.js';
import { MISO_MARKS_CACHE_MS, parseMisoMarkItems } from './telecrmMisoMarks.logic.js';
import { rejectUnlessSkTenant } from './telecrmMisoMarks.routes.js';

const KEY = 'AUTOBOT_MISO_EXT_KEY';
const sample = { id: '3881068', name: '김*호', hired: false, contract: false, word: '취소' };

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

describe('telecrm miso marks', () => {
  const prev = process.env[KEY];

  afterEach(() => {
    resetMisoMarksCacheForTests();
    if (prev === undefined) delete process.env[KEY];
    else process.env[KEY] = prev;
  });

  it('다른 업체는 403', async () => {
    let status = 0;
    let body: unknown;
    const res = {
      status(code: number) {
        status = code;
        return { json(payload: unknown) { body = payload; } };
      },
    };
    const ok = await rejectUnlessSkTenant(res, 'other', async () => 'cbiseo');
    assert.equal(ok, false);
    assert.equal(status, 403);
    assert.equal((body as { error: string }).error.length > 0, true);
    const allowed = await rejectUnlessSkTenant(
      { status() { return { json() {} }; } },
      'sk-tenant',
      async () => 'sk',
    );
    assert.equal(allowed, true);
  });

  it('연결 키가 없으면 빈 딱지', async () => {
    delete process.env[KEY];
    let called = 0;
    const result = await loadMisoMarks(async () => {
      called += 1;
      return jsonResponse(200, { ok: true, marks: {} });
    });
    assert.equal(called, 0);
    assert.deepEqual(result, { ok: true, marks: {} });
  });

  it('오토봇 401 이면 마지막 캐시 또는 빈 딱지를 200 형태로 돌려준다', async () => {
    process.env[KEY] = 'unit-test-key';
    let now = 1_000_000;
    setMisoMarksClockForTests(() => now);
    const empty = await loadMisoMarks(async () => jsonResponse(401, { ok: false }));
    assert.deepEqual(empty, { ok: true, marks: {} });

    const filled = await loadMisoMarks(async () =>
      jsonResponse(200, { ok: true, marks: { '1000001': { word: '취소', kind: 'closed', at: 1 } } }),
    );
    assert.equal(Object.keys(filled.marks).length, 1);

    now += MISO_MARKS_CACHE_MS;
    const fallback = await loadMisoMarks(async () => jsonResponse(401, { ok: false }));
    assert.equal(Object.keys(fallback.marks).length, 1);
    assert.equal(fallback.ok, true);
  });

  it('잘못된 고객번호는 거절', () => {
    const bad = parseMisoMarkItems({ items: [{ ...sample, id: '12' }] });
    assert.equal('error' in bad, true);
    const good = parseMisoMarkItems({ items: [sample, { ...sample, id: '1000002' }] });
    assert.equal('items' in good && good.items.length, 2);
    const missingWord = parseMisoMarkItems({
      items: [{ id: '1000003', name: '이*름', hired: true, contract: false }],
    });
    assert.equal('items' in missingWord && !('word' in missingWord.items[0]), true);
  });

  it('phone 은 true 와 false 를 넘기고, 없거나 글자면 거절하거나 그대로 둔다', async () => {
    const withPhone = parseMisoMarkItems({ items: [{ ...sample, id: '1000004', phone: true }] });
    assert.equal('items' in withPhone && withPhone.items[0].phone, true);

    const withoutPhone = parseMisoMarkItems({ items: [{ ...sample, id: '1000005' }] });
    assert.equal('items' in withoutPhone && !('phone' in withoutPhone.items[0]), true);

    const phoneOff = parseMisoMarkItems({
      items: [{ id: '1000007', name: '', hired: false, contract: false, phone: false }],
    });
    assert.equal('items' in phoneOff && phoneOff.items.length, 1);
    assert.equal('items' in phoneOff && phoneOff.items[0].phone, false);

    const badPhone = parseMisoMarkItems({ items: [{ ...sample, id: '1000006', phone: 'yes' }] });
    assert.equal('error' in badPhone, true);

    process.env[KEY] = 'unit-test-key';
    let posted = '';
    const fetcher: typeof fetch = async (_url, init) => {
      if (init?.method === 'POST' && typeof init.body === 'string') posted = init.body;
      return jsonResponse(200, { ok: true });
    };
    if (!('items' in withPhone) || !('items' in withoutPhone) || !('items' in phoneOff)) {
      assert.fail('phone 파싱이 실패했습니다.');
    }
    await forwardMisoMarks([withPhone.items[0], withoutPhone.items[0], phoneOff.items[0]], fetcher);
    const body = JSON.parse(posted) as { items: Array<{ phone?: boolean }> };
    assert.equal(body.items[0].phone, true);
    assert.equal('phone' in body.items[1], false);
    assert.equal(body.items[2].phone, false);
  });

  it('캐시는 20초 동안 오토봇을 다시 부르지 않고, 저장이 되면 비운다', async () => {
    process.env[KEY] = 'unit-test-key';
    let now = 5_000_000;
    setMisoMarksClockForTests(() => now);
    let gets = 0;
    const fetcher: typeof fetch = async (_url, init) => {
      if (init?.method === 'POST') return jsonResponse(200, { ok: true });
      gets += 1;
      return jsonResponse(200, { ok: true, marks: { '1000001': { word: '취소', kind: 'closed', at: 1 } } });
    };
    await loadMisoMarks(fetcher);
    await loadMisoMarks(fetcher);
    assert.equal(gets, 1);
    now += MISO_MARKS_CACHE_MS - 1;
    await loadMisoMarks(fetcher);
    assert.equal(gets, 1);
    now += 1;
    await loadMisoMarks(fetcher);
    assert.equal(gets, 2);

    const sent = await forwardMisoMarks([sample], fetcher);
    assert.deepEqual(sent, { ok: true });
    await loadMisoMarks(fetcher);
    assert.equal(gets, 3);
  });
});
