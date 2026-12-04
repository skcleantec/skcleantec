import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  BRAND_CHANNEL_MISS_GAP_MS,
  brandChannelBackMail,
  brandChannelGoneMail,
  planBrandChannelSync,
  type BrandChannelSyncLocal,
} from './alimtalkBrandChannel.syncLogic.js';

const platform = '@cbiseo';

function local(overrides: Partial<BrandChannelSyncLocal> = {}): BrandChannelSyncLocal {
  return {
    id: 'sk-1',
    tenantId: 'tenant-sk',
    status: 'ACTIVE',
    searchId: '@skcleantec',
    providerChannelId: '@skcleantec',
    approvedTemplateCount: 1,
    label: 'SK클린텍 · SK클린텍 · @skcleantec',
    ...overrides,
  };
}

describe('카카오 채널 점검 판단', () => {
  it('빈 목록이면 아무것도 끊지 않는다', () => {
    const plan = planBrandChannelSync({
      remoteChannelIds: [],
      locals: [local()],
      platformChannelId: platform,
      misses: { 'sk-1': { at: 0 } },
      now: BRAND_CHANNEL_MISS_GAP_MS,
    });
    assert.equal(plan.trusted, false);
    assert.deepEqual(plan.disconnects, []);
    assert.deepEqual(plan.restores, []);
    assert.deepEqual(plan.misses, { 'sk-1': { at: 0 } });
  });

  it('기본 채널이 없으면 아무것도 끊지 않는다', () => {
    const plan = planBrandChannelSync({
      remoteChannelIds: ['@other'],
      locals: [local()],
      platformChannelId: platform,
      misses: {},
      now: 0,
    });
    assert.equal(plan.trusted, false);
    assert.deepEqual(plan.disconnects, []);
    assert.deepEqual(plan.restores, []);
  });

  it('한 번 없으면 기록만 하고 끊지 않는다', () => {
    const plan = planBrandChannelSync({
      remoteChannelIds: [platform],
      locals: [local()],
      platformChannelId: platform,
      misses: {},
      now: 1_000,
    });
    assert.equal(plan.trusted, true);
    assert.deepEqual(plan.disconnects, []);
    assert.deepEqual(plan.misses, { 'sk-1': { at: 1_000 } });
  });

  it('한 시간 안쪽의 두 번째는 아직 끊지 않는다', () => {
    const plan = planBrandChannelSync({
      remoteChannelIds: [platform],
      locals: [local()],
      platformChannelId: platform,
      misses: { 'sk-1': { at: 1_000 } },
      now: 1_000 + BRAND_CHANNEL_MISS_GAP_MS - 1,
    });
    assert.deepEqual(plan.disconnects, []);
    assert.deepEqual(plan.misses, { 'sk-1': { at: 1_000 } });
  });

  it('두 번 연속 없으면 끊고 메일을 만든다', () => {
    const plan = planBrandChannelSync({
      remoteChannelIds: [platform],
      locals: [local()],
      platformChannelId: platform,
      misses: { 'sk-1': { at: 1_000 } },
      now: 1_000 + BRAND_CHANNEL_MISS_GAP_MS,
    });
    assert.equal(plan.disconnects.length, 1);
    assert.equal(plan.disconnects[0]?.tenantId, 'tenant-sk');
    assert.equal('sk-1' in plan.misses, false);
    const mail = brandChannelGoneMail(plan.disconnects.map((row) => row.line));
    assert.equal(mail.subject, '[청소비서] 카카오 채널 연결이 끊어졌습니다');
    assert.match(mail.text, /발송 서비스 채널 목록에 없습니다/);
    assert.equal(mail.text.includes('바로빌'), false);
  });

  it('끊긴 채널이 다시 보이면 승인 서식이 있을 때 ACTIVE 로 되돌리고 메일을 만든다', () => {
    const plan = planBrandChannelSync({
      remoteChannelIds: [platform, '@skcleantec'],
      locals: [local({ status: 'DISCONNECTED' })],
      platformChannelId: platform,
      misses: { 'sk-1': { at: 1_000 } },
      now: 9_000,
    });
    assert.equal(plan.restores.length, 1);
    assert.equal(plan.restores[0]?.status, 'ACTIVE');
    assert.equal(plan.restores[0]?.providerChannelId, '@skcleantec');
    assert.equal('sk-1' in plan.misses, false);
    const mail = brandChannelBackMail(plan.restores.map((row) => row.line));
    assert.equal(mail.subject, '[청소비서] 카카오 채널이 다시 연결되었습니다');
    assert.match(mail.text, /다시 연결됨/);
    assert.equal(mail.text.includes('바로빌'), false);
  });

  it('끊긴 채널이 다시 보이면 승인 서식이 없으면 LINKED 로 되돌린다', () => {
    const plan = planBrandChannelSync({
      remoteChannelIds: [platform, '@skcleantec'],
      locals: [local({ status: 'DISCONNECTED', approvedTemplateCount: 0 })],
      platformChannelId: platform,
      misses: {},
      now: 0,
    });
    assert.equal(plan.restores[0]?.status, 'LINKED');
    assert.deepEqual(plan.disconnects, []);
  });
});
