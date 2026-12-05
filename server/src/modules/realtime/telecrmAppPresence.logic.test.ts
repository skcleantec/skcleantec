import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  TELECRM_APP_LAST_SEEN_WRITE_MIN_MS,
  TELECRM_APP_PRESENCE_GRACE_MS,
  isTelecrmAppPresenceConnected,
  shouldWriteTelecrmAppLastSeen,
} from './telecrmAppPresence.logic.js';

const now = new Date('2026-12-05T03:00:00.000Z');

describe('휴대폰 앱 연결 3분 판정', () => {
  it('소켓이 열려 있으면 마지막 시각이 없어도 연결됨', () => {
    assert.equal(isTelecrmAppPresenceConnected(true, null, now), true);
  });

  it('소켓이 열려 있으면 마지막 연결이 3분을 넘어도 연결됨', () => {
    const seen = new Date(now.getTime() - TELECRM_APP_PRESENCE_GRACE_MS - 60_000);
    assert.equal(isTelecrmAppPresenceConnected(true, seen, now), true);
  });

  it('소켓이 끊겨도 마지막 연결이 3분 정각이면 연결됨', () => {
    const seen = new Date(now.getTime() - TELECRM_APP_PRESENCE_GRACE_MS);
    assert.equal(isTelecrmAppPresenceConnected(false, seen, now), true);
  });

  it('소켓이 끊기고 마지막 연결이 3분을 1ms라도 넘으면 연결 아님', () => {
    const seen = new Date(now.getTime() - TELECRM_APP_PRESENCE_GRACE_MS - 1);
    assert.equal(isTelecrmAppPresenceConnected(false, seen, now), false);
  });

  it('한 번도 연결된 적이 없고 소켓도 없으면 연결 아님', () => {
    assert.equal(isTelecrmAppPresenceConnected(false, null, now), false);
  });
});

describe('마지막 연결 시각 DB 쓰기 간격', () => {
  it('같은 사람은 1분이 지나야 다시 쓴다', () => {
    const prev = now.getTime();
    assert.equal(shouldWriteTelecrmAppLastSeen(prev, prev + TELECRM_APP_LAST_SEEN_WRITE_MIN_MS - 1), false);
    assert.equal(shouldWriteTelecrmAppLastSeen(prev, prev + TELECRM_APP_LAST_SEEN_WRITE_MIN_MS), true);
  });
});
