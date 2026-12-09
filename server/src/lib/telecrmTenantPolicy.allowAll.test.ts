import test from 'node:test';
import assert from 'node:assert/strict';
import { parseTelecrmPolicyMeta, resolveTelecrmUserAccess, validateTelecrmPolicyMeta } from './telecrmTenantPolicy.js';

test('항상 허용: 목록에 없어도 이 업체 활성 마케터·관리자면 들어간다', () => {
  const meta = parseTelecrmPolicyMeta({ allowedUserIds: ['a'], allowAllUsers: true, platforms: ['soomgo'] });
  assert.equal(meta.allowAllUsers, true);
  assert.equal(resolveTelecrmUserAccess(true, meta, 'new', true).canAccess, true);
  assert.equal(resolveTelecrmUserAccess(true, meta, 'new', false).canAccess, false); // 팀장 등
  assert.equal(resolveTelecrmUserAccess(false, meta, 'new', true).canAccess, false); // 라이선스 없음
});

test('항상 허용이 꺼져 있으면 예전처럼 목록만', () => {
  const meta = parseTelecrmPolicyMeta({ allowedUserIds: ['a'] });
  assert.equal(meta.allowAllUsers, undefined);
  assert.equal(resolveTelecrmUserAccess(true, meta, 'a').canAccess, true);
  assert.equal(resolveTelecrmUserAccess(true, meta, 'new', true).canAccess, false);
});

test('항상 허용이면 허용 계정 0명·좌석 초과도 저장된다', () => {
  assert.equal(validateTelecrmPolicyMeta({ allowedUserIds: [], allowAllUsers: true }, { licensed: true }).ok, true);
  assert.equal(validateTelecrmPolicyMeta({ allowedUserIds: [] }, { licensed: true }).ok, false);
  const many = validateTelecrmPolicyMeta({ allowedUserIds: ['1', '2', '3', '4', '5'], allowAllUsers: true }, { licensed: true });
  assert.equal(many.ok, true);
});
