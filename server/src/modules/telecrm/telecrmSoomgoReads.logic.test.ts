import test from 'node:test';
import assert from 'node:assert/strict';
import {
  markAllSeen,
  maskCustomerName,
  parseSoomgoReadsBody,
  pickBrandReads,
  selectNewReads,
  soomgoReadPushText,
  SOOMGO_READ_MAX_AGE_MS,
  type SoomgoRead,
} from './telecrmSoomgoReads.logic.js';

const NOW = 1_800_000_000_000;
const read = (over: Partial<SoomgoRead> = {}): SoomgoRead => ({
  customer: '홍길동',
  region: '인천 연수구',
  date: '12/14',
  read_at: NOW - 60_000,
  updated_at: NOW - 60_000,
  second: '',
  handled: '',
  ...over,
});

test('parse: 잘못된 방 번호·read_at 없는 줄은 버린다', () => {
  const parsed = parseSoomgoReadsBody({
    ok: true,
    now: NOW,
    brands: { 타나클린: { '12345678': read(), abc: read(), '999': read(), '22223333': { customer: 'x' } } },
  });
  assert.ok(parsed);
  assert.deepEqual(Object.keys(parsed.brands['타나클린']), ['12345678']);
  assert.equal(parseSoomgoReadsBody({ ok: false }), null);
});

test('새 방만 고르고 같은 방은 한 번만', () => {
  const seen = new Set<string>();
  const brands = { 타나클린: { '11112222': read() }, SK클린텍: { '33334444': read() } };
  const first = selectNewReads(brands, seen, NOW);
  assert.equal(first.length, 2);
  const again = selectNewReads(brands, seen, NOW);
  assert.equal(again.length, 0);
});

test('handled(상담 잡음)는 알리지 않지만 본 것으로 남긴다', () => {
  const seen = new Set<string>();
  const brands = { 타나클린: { '11112222': read({ handled: '장유안' }) } };
  assert.equal(selectNewReads(brands, seen, NOW).length, 0);
  assert.equal(seen.size, 1);
});

test('첫 실행은 본 것으로만 — 이후 같은 방은 알리지 않음', () => {
  const seen = new Set<string>();
  markAllSeen({ 타나클린: { '11112222': read() } }, seen);
  assert.equal(selectNewReads({ 타나클린: { '11112222': read() } }, seen, NOW).length, 0);
  assert.equal(selectNewReads({ 타나클린: { '55556666': read() } }, seen, NOW).length, 1);
});

test('브랜드 필터·3일 지난 것 제외 (띄어쓰기·대소문자 무시)', () => {
  const brands = {
    'SK클린텍': { '11112222': read(), '33334444': read({ read_at: NOW - SOOMGO_READ_MAX_AGE_MS - 1 }) },
    타나클린: { '55556666': read() },
  };
  assert.deepEqual(Object.keys(pickBrandReads(brands, 'sk 클린텍', NOW)), ['11112222']);
  assert.deepEqual(Object.keys(pickBrandReads(brands, '타나클린', NOW)), ['55556666']);
  assert.deepEqual(pickBrandReads(brands, '', NOW), {});
});

test('이름 가리기·알림 문구', () => {
  assert.equal(maskCustomerName('홍길동'), '홍*동');
  assert.equal(maskCustomerName('남궁민수'), '남**수');
  assert.equal(maskCustomerName('홍길'), '홍*');
  const t = soomgoReadPushText('타나클린', read());
  assert.equal(t.title, '[타나클린] 👀 숨고 고객이 견적을 읽었습니다');
  assert.equal(t.body, '홍*동 고객 · 인천 연수구 · 12/14 — 지금 연락하면 가장 좋은 때입니다');
});
