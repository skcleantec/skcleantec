import type { BarobillKakaoTemplate } from '../../lib/barobill/kakaotalk.js';
import type { AlimtalkPlatformTemplateCode } from '../../lib/alimtalkPolicy.js';
import { prepareBarobillMessage, type BarobillPreparedMessage } from './alimtalkBarobillMessage.js';

/**
 * 가입 완료 안내 알림톡 — DB·바로빌 호출이 없는 판단 부분.
 * 운영사 부담. 업체 지갑·요금제·업체 알림톡 설정을 보지 않는다.
 * @see docs/알림톡/메시지/바로빌_템플릿_명세.md
 */

export const SIGNUP_WELCOME_TEMPLATE_CODE: AlimtalkPlatformTemplateCode = 'CBISEO_BIZ_SIGNUP_DONE';

/** 바로빌에 등록한 템플릿명. 발송은 이 이름으로 한다. */
export const SIGNUP_WELCOME_BAROBILL_TEMPLATE_NAME = '[업체] 가입 완료 안내';

/** 바로빌 템플릿 코드. 발송에는 쓰지 않고 기록용이다. */
export const SIGNUP_WELCOME_BAROBILL_TEMPLATE_CODE = 'BB0871251406207324';

/** 심사 정상 상태. 기존 서식과 같은 기준이다. */
export const BAROBILL_TEMPLATE_STATUS_APPROVED = 3;

/** 끄는 환경변수. 값이 off 일 때만 끈다. */
export const SIGNUP_WELCOME_ENV = 'ALIMTALK_SIGNUP_WELCOME';

/** 가입 직후에만 보낸다. 오래된 업체에 잘못 나가는 일을 막는다. */
export const SIGNUP_WELCOME_MAX_TENANT_AGE_MS = 24 * 60 * 60 * 1000;

export const SIGNUP_WELCOME_VARIABLES = ['#{업체명}', '#{업체코드}'] as const;

/**
 * 심사 신청 본문(2026-12-23). 실제 발송은 바로빌에서 받은 승인 원문을 쓴다.
 * 여기 문구는 승인 원문과 달라졌는지 알아보는 기준이다.
 */
export const SIGNUP_WELCOME_SUBMITTED_BODY = [
  '#{업체명} 가입이 완료되었습니다.',
  '',
  '■ 로그인 정보',
  '- 업체 코드: #{업체코드}',
  '- 로그인 주소: www.cbiseo.com',
  '',
  '■ 처음 하실 일',
  '1. 발주서 안내 문구 확인',
  '2. 첫 접수 등록',
  '3. 고객에게 발주서 링크 보내기',
  '',
  '아래 [시작 가이드 보기] 버튼에서 실제 화면으로 순서를 확인할 수 있습니다.',
  '',
  '[문의]',
  '이 대화방에서는 답변을 드릴 수 없습니다. 아래 [문의 남기기] 버튼이나 전화로 문의해 주세요.',
  '■ 전화번호: 010-6862-8692',
  '',
  '본 메시지는 청소비서에 가입하신 분께 발송되는 가입 완료 안내입니다.',
].join('\n');

export const SIGNUP_WELCOME_SUBMITTED_TITLE = '청소비서 가입 완료';

export const SIGNUP_WELCOME_SUBMITTED_BUTTONS = [
  { name: '시작 가이드 보기', url: 'https://www.cbiseo.com/help?guide=start' },
  { name: '문의 남기기', url: 'https://www.cbiseo.com/help?category=inquiry' },
] as const;

export function isSignupWelcomeEnabled(env: Record<string, string | undefined> = process.env): boolean {
  return (env[SIGNUP_WELCOME_ENV] ?? 'on').trim().toLowerCase() !== 'off';
}

/** 휴대폰만 받는다. 숫자만 남긴 010… 형식, 아니면 null. */
export function normalizeSignupWelcomePhone(raw: string | null | undefined): string | null {
  const digits = String(raw ?? '').replace(/\D/g, '');
  return /^01[016789]\d{7,8}$/.test(digits) ? digits : null;
}

function oneLine(value: string | null | undefined): string {
  return String(value ?? '').replace(/\s+/g, ' ').trim();
}

/** 변수 두 개. 하나라도 비면 null. */
export function buildSignupWelcomeVariables(tenant: {
  name: string | null | undefined;
  slug: string | null | undefined;
}): Record<string, string> | null {
  const name = oneLine(tenant.name);
  const slug = oneLine(tenant.slug);
  if (!name || !slug) return null;
  return { '#{업체명}': name, '#{업체코드}': slug };
}

function sameText(a: string, b: string): boolean {
  const clean = (text: string) => text.replace(/\r\n?/g, '\n').trim();
  return clean(a) === clean(b);
}

/** 승인 원문이 신청 본문과 같은지. 다르면 발송은 하되 기록에 남긴다. */
export function signupWelcomeBodyMatchesSubmitted(content: string): boolean {
  return sameText(content, SIGNUP_WELCOME_SUBMITTED_BODY);
}

export type SignupWelcomeTemplatePick =
  | { ok: true; template: BarobillKakaoTemplate }
  | { ok: false; reason: 'template-missing' | 'template-not-approved' };

/** 바로빌 템플릿 목록에서 승인된 가입 완료 안내만 고른다. */
export function pickApprovedSignupWelcomeTemplate(templates: readonly BarobillKakaoTemplate[]): SignupWelcomeTemplatePick {
  const found = templates.find((row) => row.TemplateName.trim() === SIGNUP_WELCOME_BAROBILL_TEMPLATE_NAME);
  if (!found) return { ok: false, reason: 'template-missing' };
  if (found.Status !== BAROBILL_TEMPLATE_STATUS_APPROVED) return { ok: false, reason: 'template-not-approved' };
  return { ok: true, template: found };
}

/** 승인 원문에 값을 채운다. 대체문자는 붙이지 않는다. 채우지 못한 변수가 있으면 실패. */
export function prepareSignupWelcomeMessage(
  template: Pick<BarobillKakaoTemplate, 'TemplateContent' | 'TemplateTitle' | 'Buttons'>,
  variables: Record<string, string>,
): { ok: true; message: BarobillPreparedMessage } | { ok: false; error: string } {
  return prepareBarobillMessage(
    {
      barobillContent: template.TemplateContent,
      barobillTitle: template.TemplateTitle,
      barobillButtonsJson: template.Buttons,
      barobillSmsSubject: null,
      barobillSmsMessage: null,
    },
    variables,
    { omitSmsFallback: true },
  );
}

export type SignupWelcomeTenant = {
  id: string;
  name: string;
  slug: string;
  suspended: boolean;
  createdAt: Date;
  /** 가입할 때 적은 담당자 휴대폰 */
  contactPhone: string | null;
};

export type SignupWelcomeSkipReason =
  | 'off'
  | 'in-flight'
  | 'no-tenant'
  | 'suspended'
  | 'not-new'
  | 'no-phone'
  | 'no-variables'
  | 'staging-guard'
  | 'config-gap'
  | 'template-missing'
  | 'template-not-approved'
  | 'template-unfillable'
  | 'already-sent';

export type SignupWelcomeOutcome =
  | { status: 'sent'; logId: string; bodyMatchesSubmitted: boolean }
  | { status: 'failed'; logId: string }
  | { status: 'skipped'; reason: SignupWelcomeSkipReason };

export type SignupWelcomeSendInput = {
  logId: string;
  tenantId: string;
  toPhone: string;
  receiverName: string;
  templateName: string;
  message: BarobillPreparedMessage;
};

export type SignupWelcomeDeps = {
  enabled: () => boolean;
  now: () => number;
  loadTenant: (tenantId: string) => Promise<SignupWelcomeTenant | null>;
  /** 스테이징 등에서 이 번호로 보내면 안 되면 true */
  recipientBlocked: (toPhone: string) => boolean;
  /** 바로빌 알림톡 설정이 빠졌으면 true */
  configMissing: () => boolean;
  loadTemplates: () => Promise<BarobillKakaoTemplate[]>;
  alreadySent: (tenantId: string) => Promise<boolean>;
  createPendingLog: (input: { tenantId: string; toPhone: string }) => Promise<{ id: string }>;
  /** 접수되면 true. 실패 기록은 안에서 남긴다. */
  send: (input: SignupWelcomeSendInput) => Promise<boolean>;
};

const inFlight = new Set<string>();

/**
 * 가입 완료 안내 1건. 보내지 않는 경우는 기록을 만들지 않고 이유만 돌려준다.
 * 지갑·요금제·업체 설정은 어디서도 읽지 않는다.
 */
export async function runSignupWelcome(tenantId: string, deps: SignupWelcomeDeps): Promise<SignupWelcomeOutcome> {
  if (!deps.enabled()) return { status: 'skipped', reason: 'off' };
  const id = tenantId.trim();
  if (!id) return { status: 'skipped', reason: 'no-tenant' };
  if (inFlight.has(id)) return { status: 'skipped', reason: 'in-flight' };
  inFlight.add(id);
  try {
    const tenant = await deps.loadTenant(id);
    if (!tenant) return { status: 'skipped', reason: 'no-tenant' };
    if (tenant.suspended) return { status: 'skipped', reason: 'suspended' };
    const age = deps.now() - tenant.createdAt.getTime();
    if (!(age >= 0 && age <= SIGNUP_WELCOME_MAX_TENANT_AGE_MS)) return { status: 'skipped', reason: 'not-new' };

    const toPhone = normalizeSignupWelcomePhone(tenant.contactPhone);
    if (!toPhone) return { status: 'skipped', reason: 'no-phone' };
    const variables = buildSignupWelcomeVariables(tenant);
    if (!variables) return { status: 'skipped', reason: 'no-variables' };
    if (deps.recipientBlocked(toPhone)) return { status: 'skipped', reason: 'staging-guard' };
    if (deps.configMissing()) return { status: 'skipped', reason: 'config-gap' };

    const picked = pickApprovedSignupWelcomeTemplate(await deps.loadTemplates());
    if (!picked.ok) return { status: 'skipped', reason: picked.reason };
    const prepared = prepareSignupWelcomeMessage(picked.template, variables);
    if (!prepared.ok) return { status: 'skipped', reason: 'template-unfillable' };

    if (await deps.alreadySent(tenant.id)) return { status: 'skipped', reason: 'already-sent' };
    const log = await deps.createPendingLog({ tenantId: tenant.id, toPhone });
    const accepted = await deps.send({
      logId: log.id,
      tenantId: tenant.id,
      toPhone,
      receiverName: variables['#{업체명}'].slice(0, 20),
      templateName: picked.template.TemplateName.trim(),
      message: prepared.message,
    });
    if (!accepted) return { status: 'failed', logId: log.id };
    return {
      status: 'sent',
      logId: log.id,
      bodyMatchesSubmitted: signupWelcomeBodyMatchesSubmitted(picked.template.TemplateContent),
    };
  } finally {
    inFlight.delete(id);
  }
}
