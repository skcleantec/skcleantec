import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { BarobillKakaoTemplate } from '../../lib/barobill/kakaotalk.js';
import {
  buildSignupWelcomeVariables,
  isSignupWelcomeEnabled,
  normalizeSignupWelcomePhone,
  pickApprovedSignupWelcomeTemplate,
  prepareSignupWelcomeMessage,
  runSignupWelcome,
  SIGNUP_WELCOME_BAROBILL_TEMPLATE_NAME,
  SIGNUP_WELCOME_MAX_TENANT_AGE_MS,
  SIGNUP_WELCOME_SUBMITTED_BODY,
  SIGNUP_WELCOME_SUBMITTED_BUTTONS,
  SIGNUP_WELCOME_SUBMITTED_TITLE,
  signupWelcomeBodyMatchesSubmitted,
  type SignupWelcomeDeps,
  type SignupWelcomeSendInput,
  type SignupWelcomeTenant,
} from './alimtalkSignupWelcome.js';

const NOW = Date.parse('2026-12-23T03:00:00.000Z');

function template(status: number, content = SIGNUP_WELCOME_SUBMITTED_BODY): BarobillKakaoTemplate {
  return {
    ChannelId: '@cbiseo',
    TemplateName: SIGNUP_WELCOME_BAROBILL_TEMPLATE_NAME,
    TemplateMessageType: 0,
    TemplateEmphasizeType: 1,
    TemplateContent: content,
    TemplateExtra: '',
    TemplateTitle: SIGNUP_WELCOME_SUBMITTED_TITLE,
    TemplateSubtitle: '고객관리 솔루션 - 청소비서',
    Status: status,
    SecurityFlag: false,
    Buttons: SIGNUP_WELCOME_SUBMITTED_BUTTONS.map((button) => ({
      ButtonType: 'WL',
      Name: button.name,
      Url1: button.url,
      Url2: button.url,
    })),
  };
}

function tenant(patch: Partial<SignupWelcomeTenant> = {}): SignupWelcomeTenant {
  return {
    id: 'tenant-1',
    name: '청소비서 시범업체',
    slug: 'cbiseo',
    suspended: false,
    createdAt: new Date(NOW - 5_000),
    contactPhone: '010-1234-5678',
    ...patch,
  };
}

type Recorded = { logs: number; sends: SignupWelcomeSendInput[]; templateCalls: number };

function harness(patch: Partial<SignupWelcomeDeps> = {}, templates: BarobillKakaoTemplate[] = [template(3)]) {
  const recorded: Recorded = { logs: 0, sends: [], templateCalls: 0 };
  const deps: SignupWelcomeDeps = {
    enabled: () => true,
    now: () => NOW,
    loadTenant: async () => tenant(),
    recipientBlocked: () => false,
    configMissing: () => false,
    loadTemplates: async () => {
      recorded.templateCalls += 1;
      return templates;
    },
    alreadySent: async () => false,
    createPendingLog: async () => {
      recorded.logs += 1;
      return { id: `log-${recorded.logs}` };
    },
    send: async (input) => {
      recorded.sends.push(input);
      return true;
    },
    ...patch,
  };
  return { deps, recorded };
}

describe('가입 완료 안내 — 변수·본문', () => {
  it('업체명과 업체 코드 두 변수만 만든다', () => {
    assert.deepEqual(buildSignupWelcomeVariables({ name: '  청소비서\n시범업체 ', slug: 'cbiseo' }), {
      '#{업체명}': '청소비서 시범업체',
      '#{업체코드}': 'cbiseo',
    });
    assert.equal(buildSignupWelcomeVariables({ name: ' ', slug: 'cbiseo' }), null);
    assert.equal(buildSignupWelcomeVariables({ name: '청소비서', slug: '' }), null);
  });

  it('신청 본문은 두 변수로 빈칸 없이 채워진다', () => {
    const variables = buildSignupWelcomeVariables({ name: '청소비서 시범업체', slug: 'cbiseo' });
    assert.ok(variables);
    const prepared = prepareSignupWelcomeMessage(template(3), variables);
    assert.equal(prepared.ok, true);
    if (!prepared.ok) return;
    assert.equal(prepared.message.message.includes('#{'), false);
    assert.ok(prepared.message.message.startsWith('청소비서 시범업체 가입이 완료되었습니다.'));
    assert.ok(prepared.message.message.includes('- 업체 코드: cbiseo'));
    assert.equal(prepared.message.title, SIGNUP_WELCOME_SUBMITTED_TITLE);
    assert.equal(prepared.message.smsSubject, '');
    assert.equal(prepared.message.smsMessage, '');
    assert.deepEqual(
      prepared.message.buttons.map((button) => [button.Name, button.Url1]),
      [
        ['시작 가이드 보기', 'https://www.cbiseo.com/help?guide=start'],
        ['문의 남기기', 'https://www.cbiseo.com/help?category=inquiry'],
      ],
    );
  });

  it('승인 원문에 우리가 모르는 변수가 있으면 준비에 실패한다', () => {
    const variables = buildSignupWelcomeVariables({ name: '청소비서', slug: 'cbiseo' });
    assert.ok(variables);
    const prepared = prepareSignupWelcomeMessage(template(3, '#{업체명} #{담당자명} 가입 완료'), variables);
    assert.equal(prepared.ok, false);
  });

  it('줄바꿈 방식만 다른 본문은 같은 본문으로 본다', () => {
    assert.equal(signupWelcomeBodyMatchesSubmitted(SIGNUP_WELCOME_SUBMITTED_BODY.replace(/\n/g, '\r\n')), true);
    assert.equal(signupWelcomeBodyMatchesSubmitted(`${SIGNUP_WELCOME_SUBMITTED_BODY} `), true);
    assert.equal(signupWelcomeBodyMatchesSubmitted(SIGNUP_WELCOME_SUBMITTED_BODY.replace('첫 접수', '접수')), false);
  });

  it('휴대폰 번호만 받는다', () => {
    assert.equal(normalizeSignupWelcomePhone('010-1234-5678'), '01012345678');
    assert.equal(normalizeSignupWelcomePhone('02-123-4567'), null);
    assert.equal(normalizeSignupWelcomePhone(''), null);
    assert.equal(normalizeSignupWelcomePhone(null), null);
  });

  it('환경변수가 off 일 때만 꺼진다', () => {
    assert.equal(isSignupWelcomeEnabled({}), true);
    assert.equal(isSignupWelcomeEnabled({ ALIMTALK_SIGNUP_WELCOME: 'on' }), true);
    assert.equal(isSignupWelcomeEnabled({ ALIMTALK_SIGNUP_WELCOME: ' OFF ' }), false);
  });
});

describe('가입 완료 안내 — 승인 확인', () => {
  it('승인(3)된 서식만 고른다', () => {
    assert.equal(pickApprovedSignupWelcomeTemplate([template(3)]).ok, true);
    assert.deepEqual(pickApprovedSignupWelcomeTemplate([template(1)]), { ok: false, reason: 'template-not-approved' });
    assert.deepEqual(pickApprovedSignupWelcomeTemplate([]), { ok: false, reason: 'template-missing' });
    const other = { ...template(3), TemplateName: '[고객] 발주서 작성·예약 안내' };
    assert.deepEqual(pickApprovedSignupWelcomeTemplate([other]), { ok: false, reason: 'template-missing' });
  });

  it('승인 전이면 기록도 발송도 하지 않는다', async () => {
    const { deps, recorded } = harness({}, [template(1)]);
    const outcome = await runSignupWelcome('tenant-1', deps);
    assert.deepEqual(outcome, { status: 'skipped', reason: 'template-not-approved' });
    assert.equal(recorded.logs, 0);
    assert.equal(recorded.sends.length, 0);
  });

  it('바로빌에 서식이 없으면 기록도 발송도 하지 않는다', async () => {
    const { deps, recorded } = harness({}, []);
    const outcome = await runSignupWelcome('tenant-1', deps);
    assert.deepEqual(outcome, { status: 'skipped', reason: 'template-missing' });
    assert.equal(recorded.logs, 0);
    assert.equal(recorded.sends.length, 0);
  });
});

describe('가입 완료 안내 — 발송 조건', () => {
  it('승인됐으면 한 건을 기록하고 보낸다', async () => {
    const { deps, recorded } = harness();
    const outcome = await runSignupWelcome('tenant-1', deps);
    assert.deepEqual(outcome, { status: 'sent', logId: 'log-1', bodyMatchesSubmitted: true });
    assert.equal(recorded.logs, 1);
    assert.equal(recorded.sends.length, 1);
    assert.equal(recorded.sends[0].toPhone, '01012345678');
    assert.equal(recorded.sends[0].tenantId, 'tenant-1');
    assert.equal(recorded.sends[0].templateName, SIGNUP_WELCOME_BAROBILL_TEMPLATE_NAME);
  });

  it('이미 보낸 업체에는 다시 보내지 않는다', async () => {
    const { deps, recorded } = harness({ alreadySent: async () => true });
    const outcome = await runSignupWelcome('tenant-1', deps);
    assert.deepEqual(outcome, { status: 'skipped', reason: 'already-sent' });
    assert.equal(recorded.logs, 0);
    assert.equal(recorded.sends.length, 0);
  });

  it('같은 업체를 동시에 두 번 부르면 한 번만 보낸다', async () => {
    let sent = false;
    const { deps, recorded } = harness({
      alreadySent: async () => sent,
    });
    const slowSend = deps.send;
    deps.send = async (input) => {
      await new Promise((resolve) => setTimeout(resolve, 10));
      sent = true;
      return slowSend(input);
    };
    const [first, second] = await Promise.all([runSignupWelcome('tenant-1', deps), runSignupWelcome('tenant-1', deps)]);
    assert.equal(first.status, 'sent');
    assert.deepEqual(second, { status: 'skipped', reason: 'in-flight' });
    assert.equal(recorded.sends.length, 1);
    const third = await runSignupWelcome('tenant-1', deps);
    assert.deepEqual(third, { status: 'skipped', reason: 'already-sent' });
  });

  it('꺼 두면 업체도 바로빌도 조회하지 않는다', async () => {
    let loaded = 0;
    const { deps, recorded } = harness({
      enabled: () => false,
      loadTenant: async () => {
        loaded += 1;
        return tenant();
      },
    });
    assert.deepEqual(await runSignupWelcome('tenant-1', deps), { status: 'skipped', reason: 'off' });
    assert.equal(loaded, 0);
    assert.equal(recorded.templateCalls, 0);
  });

  it('스테이징에서 막힌 번호면 바로빌을 부르지 않는다', async () => {
    const { deps, recorded } = harness({ recipientBlocked: () => true });
    assert.deepEqual(await runSignupWelcome('tenant-1', deps), { status: 'skipped', reason: 'staging-guard' });
    assert.equal(recorded.templateCalls, 0);
    assert.equal(recorded.logs, 0);
  });

  it('번호가 없거나, 정지됐거나, 가입한 지 오래됐으면 보내지 않는다', async () => {
    const cases: [Partial<SignupWelcomeTenant>, string][] = [
      [{ contactPhone: null }, 'no-phone'],
      [{ contactPhone: '02-123-4567' }, 'no-phone'],
      [{ suspended: true }, 'suspended'],
      [{ createdAt: new Date(NOW - SIGNUP_WELCOME_MAX_TENANT_AGE_MS - 1) }, 'not-new'],
      [{ name: ' ' }, 'no-variables'],
    ];
    for (const [patch, reason] of cases) {
      const { deps, recorded } = harness({ loadTenant: async () => tenant(patch) });
      assert.deepEqual(await runSignupWelcome('tenant-1', deps), { status: 'skipped', reason });
      assert.equal(recorded.logs, 0);
      assert.equal(recorded.sends.length, 0);
    }
    const missing = harness({ loadTenant: async () => null });
    assert.deepEqual(await runSignupWelcome('tenant-1', missing.deps), { status: 'skipped', reason: 'no-tenant' });
  });

  it('발송 서비스가 거절하면 실패로 돌려준다', async () => {
    const { deps, recorded } = harness({ send: async () => false });
    assert.deepEqual(await runSignupWelcome('tenant-1', deps), { status: 'failed', logId: 'log-1' });
    assert.equal(recorded.logs, 1);
  });
});
