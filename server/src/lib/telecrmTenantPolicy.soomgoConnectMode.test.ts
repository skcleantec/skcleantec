import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  canChangeSoomgoConnectMode,
  parseTelecrmPolicyMeta,
  resolveTelecrmUserAccess,
  soomgoConnectModeBackfillAction,
  validateTelecrmPolicyMeta,
} from './telecrmTenantPolicy.js';

describe('숨고 연동 방식', () => {
  it('platforms 에 soomgo 가 있고 값이 없으면 bridge 로 채운다', () => {
    const meta = { platforms: ['soomgo'], allowedUserIds: ['u1'] };
    assert.equal(soomgoConnectModeBackfillAction(meta), 'set-bridge');
    assert.equal(parseTelecrmPolicyMeta(meta).soomgoConnectMode, 'extension');
    assert.equal(
      parseTelecrmPolicyMeta({ ...meta, soomgoConnectMode: 'bridge' }).soomgoConnectMode,
      'bridge',
    );
  });

  it('soomgo 가 없는 업체와 새 업체는 extension 이고 채우지 않는다', () => {
    assert.equal(soomgoConnectModeBackfillAction({ platforms: ['miso'] }), 'skip');
    assert.equal(soomgoConnectModeBackfillAction({}), 'skip');
    assert.equal(soomgoConnectModeBackfillAction(null), 'skip');
    assert.equal(parseTelecrmPolicyMeta({}).soomgoConnectMode, 'extension');
    assert.equal(parseTelecrmPolicyMeta(null).soomgoConnectMode, 'extension');
    assert.equal(parseTelecrmPolicyMeta({ platforms: ['miso'] }).soomgoConnectMode, 'extension');
  });

  it('잘못된 값은 extension 으로 읽고, 이미 고른 값은 다시 채우지 않는다', () => {
    assert.equal(parseTelecrmPolicyMeta({ soomgoConnectMode: 'desktop' }).soomgoConnectMode, 'extension');
    assert.equal(parseTelecrmPolicyMeta({ soomgoConnectMode: 1 }).soomgoConnectMode, 'extension');
    assert.equal(parseTelecrmPolicyMeta({ soomgoConnectMode: null }).soomgoConnectMode, 'extension');
    assert.equal(
      soomgoConnectModeBackfillAction({ platforms: ['soomgo'], soomgoConnectMode: 'extension' }),
      'skip',
    );
    assert.equal(
      soomgoConnectModeBackfillAction({ platforms: ['soomgo'], soomgoConnectMode: 'bridge' }),
      'skip',
    );
  });

  it('플랫폼 저장은 값이 없을 때 키를 넣지 않고, 있는 값은 유지한다', () => {
    const created = validateTelecrmPolicyMeta(
      { includedSeats: 3, additionalSeats: 0, allowedUserIds: ['u1'], platforms: [] },
      { licensed: true },
    );
    assert.equal(created.ok, true);
    if (created.ok) assert.equal(created.meta.soomgoConnectMode, undefined);

    const kept = validateTelecrmPolicyMeta(
      {
        includedSeats: 3,
        additionalSeats: 0,
        allowedUserIds: ['u1'],
        platforms: ['soomgo'],
        soomgoConnectMode: 'bridge',
      },
      { licensed: true },
    );
    assert.equal(kept.ok, true);
    if (kept.ok) assert.equal(kept.meta.soomgoConnectMode, 'bridge');
  });

  it('권한 응답에 soomgoConnectMode 가 들어간다', () => {
    const missing = resolveTelecrmUserAccess(true, parseTelecrmPolicyMeta({ allowedUserIds: ['u1'] }), 'u1');
    assert.equal(missing.soomgoConnectMode, 'extension');
    const bridge = resolveTelecrmUserAccess(
      true,
      parseTelecrmPolicyMeta({ allowedUserIds: ['u1'], platforms: ['soomgo'], soomgoConnectMode: 'bridge' }),
      'u1',
    );
    assert.equal(bridge.soomgoConnectMode, 'bridge');
    assert.deepEqual(bridge.platforms, ['soomgo']);
  });

  it('CRM 설정 권한이 없는 마케터의 저장은 거절한다', () => {
    assert.equal(canChangeSoomgoConnectMode('MARKETER', false), false);
    assert.equal(canChangeSoomgoConnectMode('TEAM_LEADER', false), false);
    assert.equal(canChangeSoomgoConnectMode(undefined, false), false);
    assert.equal(canChangeSoomgoConnectMode('ADMIN', true), true);
    assert.equal(canChangeSoomgoConnectMode('MARKETER', true), true);
  });
});
