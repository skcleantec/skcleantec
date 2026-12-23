import {
  barobillKakaoChannelId,
  describeBarobillKakaoConfigGap,
  getTemplates,
  sendAT,
  type BarobillKakaoTemplate,
} from '../../lib/barobill/kakaotalk.js';
import { ALIMTALK_ALREADY_SENT_CHARGE_STATUSES, ALIMTALK_PLATFORM_PAID_CHARGE_STATUS } from '../../lib/alimtalkPolicy.js';
import { prisma } from '../../lib/prisma.js';
import { notifyAlimtalkOpsOnceToday } from './alimtalkBarobillOpsMail.js';
import { commitBarobillSendLog } from './alimtalkBarobillSend.js';
import { assertAlimtalkRecipientAllowed } from './alimtalkStagingPhoneGuard.js';
import {
  isSignupWelcomeEnabled,
  pickApprovedSignupWelcomeTemplate,
  runSignupWelcome,
  SIGNUP_WELCOME_TEMPLATE_CODE,
  type SignupWelcomeDeps,
  type SignupWelcomeOutcome,
  type SignupWelcomeSendInput,
  type SignupWelcomeTenant,
} from './alimtalkSignupWelcome.js';

/**
 * 가입 완료 안내 알림톡 — 운영사 부담 발송.
 * 업체 지갑(preflight·applyAlimtalkCharge)·요금제·mod_alimtalk·업체 서식 설정을 거치지 않는다.
 * 기록은 alimtalk_send_logs 에 남기되 상태를 PLATFORM_PAID 로 두어 결과 확인·차감 대상에서 뺀다.
 */

const LOG_TAG = '[alimtalk-signup-welcome]';
/** 승인된 원문은 1시간, 아직 승인 전이면 10분 동안 다시 묻지 않는다. */
const APPROVED_CACHE_MS = 60 * 60 * 1000;
const WAITING_CACHE_MS = 10 * 60 * 1000;

/** 이미 나간 것으로 보는 상태. 실패(FAILED)만 다시 보낼 수 있다. */
const SENT_STATUSES: string[] = [...ALIMTALK_ALREADY_SENT_CHARGE_STATUSES, ALIMTALK_PLATFORM_PAID_CHARGE_STATUS];

let templateCache: { until: number; templates: BarobillKakaoTemplate[] } | null = null;

async function loadTemplatesCached(): Promise<BarobillKakaoTemplate[]> {
  const now = Date.now();
  if (templateCache && now < templateCache.until) return templateCache.templates;
  const templates = await getTemplates(barobillKakaoChannelId());
  const approved = pickApprovedSignupWelcomeTemplate(templates).ok;
  templateCache = { until: now + (approved ? APPROVED_CACHE_MS : WAITING_CACHE_MS), templates };
  return templates;
}

function readSignupContactPhone(config: unknown): string | null {
  if (!config || typeof config !== 'object') return null;
  const signup = (config as Record<string, unknown>).signup;
  if (!signup || typeof signup !== 'object') return null;
  const phone = (signup as Record<string, unknown>).contactPhone;
  return typeof phone === 'string' && phone.trim() ? phone.trim() : null;
}

async function loadTenant(tenantId: string): Promise<SignupWelcomeTenant | null> {
  const tenant = await prisma.tenant.findUnique({
    where: { id: tenantId },
    select: { id: true, name: true, slug: true, status: true, createdAt: true, config: true },
  });
  if (!tenant) return null;
  let contactPhone = readSignupContactPhone(tenant.config);
  if (!contactPhone) {
    const owner = await prisma.user.findFirst({
      where: { tenantId: tenant.id, isTenantOwner: true },
      orderBy: { createdAt: 'asc' },
      select: { phone: true },
    });
    contactPhone = owner?.phone?.trim() || null;
  }
  return {
    id: tenant.id,
    name: tenant.name,
    slug: tenant.slug,
    suspended: tenant.status === 'SUSPENDED',
    createdAt: tenant.createdAt,
    contactPhone,
  };
}

async function alreadySent(tenantId: string): Promise<boolean> {
  const row = await prisma.alimtalkSendLog.findFirst({
    where: {
      tenantId,
      templateCode: SIGNUP_WELCOME_TEMPLATE_CODE,
      chargeStatus: { in: SENT_STATUSES },
    },
    select: { id: true },
  });
  return Boolean(row);
}

function safeChannelId(): string | null {
  try {
    return barobillKakaoChannelId();
  } catch {
    return null;
  }
}

async function createPendingLog(input: { tenantId: string; toPhone: string }): Promise<{ id: string }> {
  return prisma.alimtalkSendLog.create({
    data: {
      tenantId: input.tenantId,
      templateCode: SIGNUP_WELCOME_TEMPLATE_CODE,
      toPhone: input.toPhone,
      provider: 'barobill',
      chargeStatus: 'PENDING',
      sentChannelId: safeChannelId(),
      customerFacingTenantId: input.tenantId,
    },
    select: { id: true },
  });
}

async function send(input: SignupWelcomeSendInput): Promise<boolean> {
  const result = await commitBarobillSendLog({
    pendingId: input.logId,
    smsBytes: 0,
    update: async (data) => {
      const accepted = data.chargeStatus === 'AWAITING_RESULT';
      await prisma.alimtalkSendLog.updateMany({
        where: { id: input.logId, tenantId: input.tenantId, templateCode: SIGNUP_WELCOME_TEMPLATE_CODE },
        data: accepted
          ? {
              provider: data.provider,
              barobillSendKey: data.barobillSendKey,
              // 업체 차감 대상(AWAITING_RESULT)으로 두지 않는다.
              chargeStatus: ALIMTALK_PLATFORM_PAID_CHARGE_STATUS,
              resultMessage: null,
              finalizedAt: new Date(),
            }
          : data,
      });
    },
    send: () =>
      sendAT({
        templateName: input.templateName,
        smsReply: 'N',
        message: {
          ReceiverNum: input.toPhone,
          ReceiverName: input.receiverName,
          Title: input.message.title,
          Message: input.message.message,
          SmsSubject: '',
          SmsMessage: '',
          Buttons: input.message.buttons,
        },
      }),
    // 대체문자를 처음부터 붙이지 않으므로 「대체문자 없이 발송 중」 메일은 보내지 않는다.
    notifyOmitted: async () => {},
    notifyBalance: (message) =>
      notifyAlimtalkOpsOnceToday(
        'barobill-balance',
        '[청소비서] 바로빌 잔액 부족',
        `바로빌 알림톡 잔액이 부족합니다.\n${message}`,
      ),
  });
  return result.ok;
}

const deps: SignupWelcomeDeps = {
  enabled: () => isSignupWelcomeEnabled(),
  now: () => Date.now(),
  loadTenant,
  recipientBlocked: (toPhone) => assertAlimtalkRecipientAllowed(toPhone) !== null,
  configMissing: () => describeBarobillKakaoConfigGap() !== null,
  loadTemplates: loadTemplatesCached,
  alreadySent,
  createPendingLog,
  send,
};

/**
 * 가입 완료 직후 한 줄로 부른다: `void triggerSignupWelcomeAlimtalk({ tenantId })`.
 * 던지지 않는다. 가입 응답을 기다리게 하지 않는다. 전화번호·업체명은 로그에 남기지 않는다.
 */
export async function triggerSignupWelcomeAlimtalk(input: { tenantId: string }): Promise<SignupWelcomeOutcome | null> {
  try {
    const outcome = await runSignupWelcome(String(input?.tenantId ?? ''), deps);
    if (outcome.status === 'sent') {
      console.info(`${LOG_TAG} accepted log=${outcome.logId}`);
      if (!outcome.bodyMatchesSubmitted) {
        console.warn(`${LOG_TAG} approved body differs from submitted text`);
      }
    } else if (outcome.status === 'failed') {
      console.warn(`${LOG_TAG} failed log=${outcome.logId}`);
    } else {
      console.info(`${LOG_TAG} skipped reason=${outcome.reason}`);
    }
    return outcome;
  } catch (err) {
    console.error(`${LOG_TAG} error`, err instanceof Error ? err.name : 'error');
    return null;
  }
}
