import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pickRequestGapRoom, REQ_RETRY_GAP_MS } from './requestGap';

test('요청서 못 읽은 방 고르기 — 처음 것 먼저, 3시간 안 지난 것·5번 넘은 것은 건너뛴다', () => {
  const now = 1_000_000_000_000;
  assert.equal(pickRequestGapRoom(['a', 'b'], {}, now), 'a');
  assert.equal(pickRequestGapRoom(['a', 'b'], { a: { n: 1, at: now - 1000 } }, now), 'b');
  assert.equal(pickRequestGapRoom(['a'], { a: { n: 1, at: now - REQ_RETRY_GAP_MS - 1 } }, now), 'a');
  assert.equal(pickRequestGapRoom(['a'], { a: { n: 5, at: now - 10 * REQ_RETRY_GAP_MS } }, now), null);
  assert.equal(pickRequestGapRoom([], {}, now), null);
});
