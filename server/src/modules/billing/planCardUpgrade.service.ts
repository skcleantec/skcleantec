import type { Prisma } from '@prisma/client';
import { prisma } from '../../lib/prisma.js';
import { getPublicAppBaseUrl } from '../../lib/publicAppBaseUrl.js';
import { requestPaysisPaymentWindow } from '../card-payment/paysisWindow.adapter.js';
import { paidSourceFromScreen } from '../card-payment/cardInstrument.js';
import { loadServiceBridgeMerchants } from '../card-payment/serviceBridgeWspay.js';
import { buildWspayOrderId } from '../card-payment/wspayOrderId.js';
import { getActiveSignupTrialEvent } from '../platform/signupTrialEvent.service.js';
import { notifyPlatformOps } from '../platform/platformInboxNotify.service.js';
import { resetTenantFeaturesFromPlan } from '../platform/tenantProvisioning.service.js';
import { TENANT_SELF_SIGNUP_UPGRADE_PLAN_IDS } from '../platform/tenantSignup.constants.js';
import { normalizePlanId, TENANT_PLANS, type TenantPlanId } from '../tenants/tenantFeatureCatalog.js';
import { calculateBillingAmountKrw } from './tenantBilling.constants.js';
import { billingPeriodForStart, dueDateForPeriodStart, kstYmdFromDate } from './tenantBilling.dates.js';
import { ensureTenantBillingProfile } from './tenantBilling.profile.service.js';
import { confirmInvoicePayment, ensurePlatformBillingSettings } from './tenantBilling.service.js';

/** 무료 업체가 카드로 요금제를 바꾼다. 결제창을 열고, 승인 통보가 오면 요금제와 첫 달 청구를 한 번에 바꾼다. */

const UPGRADE_PLANS = TENANT_SELF_SIGNUP_UPGRADE_PLAN_IDS as readonly string[];
const vatOf = (supply: number) => Math.round(supply * 0.1);

async function upgradeState(tenantId: string) {
  const [tenant, profile, trial] = await Promise.all([
    prisma.tenant.findUnique({ where: { id: tenantId }, select: { id: true, name: true, plan: true } }),
    ensureTenantBillingProfile(tenantId),
    getActiveSignupTrialEvent(),
  ]);
  if (!tenant) return null;
  const free = normalizePlanId(tenant.plan) === 'free';
  /** 따로 약정한 업체(면제·약정 금액·연 납부)는 금액을 자동으로 정할 수 없어 신청만 받는다 */
  const contract = profile.feeExempt || profile.pricingMode === 'CUSTOM' || profile.billingCycle !== 'MONTHLY';
  const trialDays = free && trial?.applySelfServe ? Math.max(1, trial.trialDays) : null;
  return { tenant, free, contract, trialDays, cardOk: free && !contract && trialDays == null };
}

export async function getPlanChangeInfo(tenantId: string) {
  const [state, settings, pending, merchants] = await Promise.all([
    upgradeState(tenantId),
    ensurePlatformBillingSettings(),
    prisma.tenantPlanUpgradeRequest.findFirst({
      where: { tenantId, status: 'PENDING' },
      orderBy: { createdAt: 'desc' },
      select: { id: true, requestedPlan: true, createdAt: true },
    }),
    loadServiceBridgeMerchants(),
  ]);
  if (!state) return null;
  const current = normalizePlanId(state.tenant.plan);
  return {
    plan: current,
    planLabel: TENANT_PLANS[current].label,
    canChange: state.free,
    /** 카드로 바로 바꿀 수 있는지 */
    cardAvailable: state.cardOk && merchants.appCard != null,
    /** 가입 체험 행사가 켜져 있으면 결제 대신 체험을 신청한다 */
    trialDays: state.trialDays,
    plans: TENANT_SELF_SIGNUP_UPGRADE_PLAN_IDS.map((id) => {
      const supply = calculateBillingAmountKrw(id, 'MONTHLY');
      return { id, label: TENANT_PLANS[id].label, monthlyKrw: supply, chargeKrw: supply + vatOf(supply) };
    }),
    bank: {
      bankName: settings.bankName,
      accountNumber: settings.accountNumber,
      accountHolder: settings.accountHolder,
    },
    pending: pending
      ? { id: pending.id, plan: normalizePlanId(pending.requestedPlan), createdAt: pending.createdAt.toISOString() }
      : null,
  };
}

export async function openPlanUpgradeWindow(
  tenantId: string,
  planRaw: string,
): Promise<{ error: string } | { redirectUrl: string; chargeKrw: number }> {
  if (!UPGRADE_PLANS.includes(planRaw)) return { error: '요금제를 골라 주세요.' };
  const plan = planRaw as TenantPlanId;
  const state = await upgradeState(tenantId);
  if (!state) return { error: '업체를 찾을 수 없어요.' };
  if (!state.free) return { error: '이미 유료 요금제를 쓰고 있어요.' };
  if (!state.cardOk) return { error: '지금은 카드로 바로 바꿀 수 없어요. 신청해 주시면 확인하고 열어 드려요.' };
  const app = (await loadServiceBridgeMerchants()).appCard;
  if (!app) return { error: '지금은 카드 결제를 열 수 없어요. 계좌 입금을 골라 주세요.' };
  const orderNo = buildWspayOrderId(app.oid, `up${Date.now().toString(36)}`)?.slice(0, 30);
  if (!orderNo) return { error: '결제창을 열지 못했어요. 다시 눌러 주세요.' };

  const supply = calculateBillingAmountKrw(plan, 'MONTHLY');
  const charge = supply + vatOf(supply);
  const label = TENANT_PLANS[plan].label;
  const pending = await prisma.usageFeeCardPayment.create({
    data: {
      purpose: 'INVOICE',
      payMethod: 'PAY_WINDOW',
      status: 'PENDING',
      tenantId,
      upgradePlan: plan,
      goodsName: `요금제 변경 ${label}`,
      supplyAmountKrw: supply,
      vatAmountKrw: charge - supply,
      amountKrw: charge,
      pgOrderId: orderNo,
      pgMid: app.mid,
      payScreen: 'P',
      paidSource: paidSourceFromScreen('P'),
      buyerName: state.tenant.name.slice(0, 40),
      invoiceApplied: false,
      paidAt: new Date(),
    },
  });
  const base = getPublicAppBaseUrl();
  const opened = await requestPaysisPaymentWindow({
    mid: app.mid,
    mKey: app.apiKey,
    type: 'P',
    amount: String(charge),
    productName: `요금제${label.replace('+', '플러스')}`.slice(0, 20),
    userId: tenantId.replace(/-/g, '').slice(0, 20),
    userName: state.tenant.name.slice(0, 20) || '업체',
    orderNo,
    returnUrl: `${base}/api/public/card-payment/paysis-noti`,
    successUrl: `${base}/pay/paysis/ok`,
    failUrl: `${base}/pay/paysis/fail`,
    closeUrl: `${base}/pay/paysis/close`,
  });
  if (!opened.ok) {
    await prisma.usageFeeCardPayment.deleteMany({ where: { id: pending.id, tenantId } });
    return { error: opened.message };
  }
  return { redirectUrl: opened.redirectUrl, chargeKrw: charge };
}

type UpgradePayment = { id: string; tenantId: string | null; upgradePlan: string | null; invoiceId: string | null; supplyAmountKrw: number };

/**
 * 승인된 결제를 요금제에 반영한다. 같은 결제로 여러 번 불려도 한 번만 바뀐다.
 * 이미 유료인데 또 결제된 경우는 요금제를 건드리지 않고 운영팀에 알린다.
 */
export async function applyPaidPlanUpgrade(row: UpgradePayment): Promise<{ invoiceId: string | null; invoiceApplied: boolean }> {
  const tenantId = row.tenantId;
  if (!tenantId || !row.upgradePlan) throw new Error('요금제 결제 정보가 없습니다.');
  const plan = normalizePlanId(row.upgradePlan);
  // 부르는 쪽이 읽은 뒤에 앞선 통보가 끝났을 수 있어 다시 읽는다
  const linkedInvoice = async () =>
    (await prisma.usageFeeCardPayment.findFirst({ where: { id: row.id, tenantId }, select: { invoiceId: true } }))?.invoiceId ?? null;
  let invoiceId = await linkedInvoice();

  if (!invoiceId) {
    await ensureTenantBillingProfile(tenantId);
    const now = new Date();
    const start = new Date(`${kstYmdFromDate(now)}T00:00:00.000Z`);
    invoiceId = await prisma.$transaction(async (tx) => {
      const before = await tx.tenant.findUniqueOrThrow({ where: { id: tenantId }, select: { plan: true, config: true } });
      if (normalizePlanId(before.plan) !== 'free') return null;
      const prev = before.config && typeof before.config === 'object' ? (before.config as Record<string, unknown>) : {};
      const signup = prev.signup && typeof prev.signup === 'object' ? (prev.signup as Record<string, unknown>) : {};
      const claimed = await tx.tenant.updateMany({
        where: { id: tenantId, plan: before.plan },
        data: {
          plan,
          status: 'ACTIVE',
          trialEndsAt: null,
          prepaidConfirmedAt: now,
          serviceStartedAt: start,
          suspendedAt: null,
          suspendReason: null,
          billingAccessBlockedAt: null,
          config: {
            ...prev,
            signup: { ...signup, selectedPlan: plan, upgradePaidAt: now.toISOString() },
          } as Prisma.InputJsonValue,
        },
      });
      if (claimed.count !== 1) return null;
      await tx.tenantBillingProfile.update({
        where: { tenantId },
        data: { billingStartDate: start, billingDueDay: Math.min(28, Number(kstYmdFromDate(start).slice(8, 10))) },
      });
      const { periodStart, periodEnd } = billingPeriodForStart(start, 'MONTHLY');
      const invoice = await tx.tenantInvoice.create({
        data: {
          tenantId,
          periodStart,
          periodEnd,
          billingCycle: 'MONTHLY',
          plan,
          amountKrw: row.supplyAmountKrw,
          catalogAmountKrw: calculateBillingAmountKrw(plan, 'MONTHLY'),
          dueDate: dueDateForPeriodStart(periodStart),
          status: 'ISSUED',
          source: 'AUTO',
          memo: '카드로 요금제 변경',
        },
      });
      await tx.usageFeeCardPayment.update({ where: { id: row.id }, data: { invoiceId: invoice.id, periodStart } });
      await tx.tenantPlanUpgradeRequest.updateMany({
        where: { tenantId, status: 'PENDING' },
        data: { status: 'APPROVED', reviewedAt: now, adminNote: '카드 결제로 자동 변경' },
      });
      return invoice.id;
    });
    // 같은 결제의 통보가 겹쳐 왔으면 먼저 끝난 쪽의 청구를 쓴다
    invoiceId ??= await linkedInvoice();
    if (!invoiceId) {
      await prisma.usageFeeCardPayment.update({ where: { id: row.id }, data: { memo: '이미 유료 — 환불 확인 필요' } });
      await notifyPlatformOps({
        event: 'payment_confirm',
        tenantId,
        title: '요금제 결제 확인 필요',
        body: '이미 유료인 업체가 요금제를 한 번 더 결제했습니다. 취소할지 확인해 주세요.',
      }).catch((err) => console.error('[plan-upgrade] notify', err));
      return { invoiceId: null, invoiceApplied: false };
    }
  }

  try {
    await confirmInvoicePayment(invoiceId, '', tenantId);
  } catch (err) {
    if (!(err instanceof Error) || !err.message.includes('이미')) throw err;
  }
  await resetTenantFeaturesFromPlan(tenantId);
  void notifyPlatformOps({
    event: 'plan_upgrade',
    tenantId,
    title: '카드로 요금제 변경',
    body: `${TENANT_PLANS[plan].label} 결제 완료. 자동으로 열렸습니다.`,
  }).catch((err) => console.error('[plan-upgrade] notify', err));
  return { invoiceId, invoiceApplied: true };
}

/** 요금제 결제를 당일 취소하면 무료로 되돌리고 청구도 없앤다. 그사이 요금제가 또 바뀌었으면 청구만 없앤다. */
export async function revertPlanUpgradeAfterCancel(row: UpgradePayment): Promise<void> {
  const { tenantId, upgradePlan, invoiceId } = row;
  if (!tenantId || !upgradePlan || !invoiceId) return;
  const plan = normalizePlanId(upgradePlan);
  const reverted = await prisma.$transaction(async (tx) => {
    await tx.tenantInvoice.updateMany({ where: { id: invoiceId, tenantId, status: { not: 'VOID' } }, data: { status: 'VOID' } });
    const back = await tx.tenant.updateMany({
      where: { id: tenantId, plan },
      data: { plan: 'free', status: 'ACTIVE', prepaidConfirmedAt: null, serviceStartedAt: null, trialEndsAt: null },
    });
    if (back.count === 1) {
      await tx.tenantBillingProfile.updateMany({ where: { tenantId }, data: { billingStartDate: null } });
    }
    return back.count === 1;
  });
  if (reverted) await resetTenantFeaturesFromPlan(tenantId);
}
