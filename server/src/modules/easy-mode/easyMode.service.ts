import type { InquiryStatus, Prisma } from '@prisma/client';
import { prisma } from '../../lib/prisma.js';
import { addDaysToKstYmd, kstDayRangeYmd, kstMonthRangeYm, kstTodayYmd } from '../inquiries/inquiryListDateRange.js';
import { inquiryActiveOnlyWhere } from '../inquiries/inquiryTrash.helpers.js';
import {
  operatingCompanySummarySelect,
  toOperatingCompanyPublicSummary,
} from '../operating-companies/operatingCompanyPublicSummary.js';
import { dateToYmdKst } from '../users/userEmployment.js';

/** 간편 화면 — 1인 사업자가 보는 오늘·일정·고객·돈. 접수 자료를 그대로 읽고, 새로 쌓는 것은 「잔금 받음」뿐이다. */
export type EasyUiMode = 'ask' | 'simple' | 'full';

/** 이 업체에 간편 화면을 쓰는 관리자가 있는지 */
export async function isSimpleModeTenant(tenantId: string): Promise<boolean> {
  const row = await prisma.tenant.findUnique({
    where: { id: tenantId },
    select: { uiMode: true, _count: { select: { users: { where: { role: 'ADMIN', uiMode: 'simple' } } } } },
  });
  return row != null && (row.uiMode === 'simple' || row._count.users > 0);
}

/** 고른 계정에만 저장한다. 가입 첫 질문이면 업체 기본값도 같이 정한다. 간편 화면 시작 시각은 처음 것을 지킨다. */
export async function setUiMode(tenantId: string, userId: string, mode: 'simple' | 'full'): Promise<void> {
  await prisma.$transaction([
    prisma.user.updateMany({ where: { id: userId, tenantId }, data: { uiMode: mode } }),
    prisma.tenant.updateMany({ where: { id: tenantId, uiMode: 'ask' }, data: { uiMode: mode } }),
    ...(mode === 'simple'
      ? [prisma.tenant.updateMany({ where: { id: tenantId, simpleModeSince: null }, data: { simpleModeSince: new Date() } })]
      : []),
  ]);
}

const HIDDEN_STATUSES: InquiryStatus[] = ['CANCELLED', 'ON_HOLD'];
const WAITING_FORM_STATUSES: readonly InquiryStatus[] = ['ORDER_FORM_PENDING', 'PENDING', 'DEPOSIT_COMPLETED', 'DEPOSIT_PENDING'];
const PLACEHOLDER_ADDRESSES = new Set(['', '(발주서 링크 발급)', '주소 미입력']);

const easySelect = {
  id: true,
  customerName: true,
  customerPhone: true,
  address: true,
  addressDetail: true,
  areaPyeong: true,
  roomCount: true,
  bathroomCount: true,
  preferredDate: true,
  preferredTime: true,
  preferredTimeDetail: true,
  status: true,
  serviceTotalAmount: true,
  serviceDepositAmount: true,
  serviceBalanceAmount: true,
  balanceReceivedAt: true,
  propertyType: true,
  createdAt: true,
  orderForm: {
    select: {
      id: true,
      token: true,
      submittedAt: true,
      reviewPaybackToken: true,
      customerSpecialNotes: true,
      totalAmount: true,
      depositAmount: true,
      balanceAmount: true,
      optionNote: true,
      extraWorks: true,
      preferredDate: true,
      preferredTime: true,
      preferredTimeDetail: true,
      operatingCompanyId: true,
      operatingCompany: { select: operatingCompanySummarySelect },
    },
  },
  _count: { select: { assignments: true } },
} satisfies Prisma.InquirySelect;

type EasyRow = Prisma.InquiryGetPayload<{ select: typeof easySelect }>;

export type EasyJob = {
  id: string;
  name: string;
  phone: string | null;
  /** 아직 모르면 null */
  address: string | null;
  areaPyeong: number | null;
  roomCount: number | null;
  bathroomCount: number | null;
  propertyType: string | null;
  date: string | null;
  slot: string | null;
  timeDetail: string | null;
  total: number;
  deposit: number;
  balance: number;
  done: boolean;
  received: boolean;
  /** 고객이 발주서를 아직 안 냈다 */
  waitingForm: boolean;
  assigned: boolean;
  note: string | null;
  form: {
    id: string;
    token: string;
    submitted: boolean;
    reviewPaybackToken: string | null;
    totalAmount: number;
    depositAmount: number;
    balanceAmount: number;
    optionNote: string | null;
    preferredDate: string | null;
    preferredTime: string | null;
    preferredTimeDetail: string | null;
    operatingCompanyId: string | null;
    brandSlug: string | null;
    brandName: string | null;
    /** 추가 시공 금액이 따로 있는 발주서 — 금액은 전체 화면에서만 바꾼다 */
    hasExtraWorks: boolean;
  } | null;
};

function balanceOf(row: Pick<EasyRow, 'serviceTotalAmount' | 'serviceDepositAmount' | 'serviceBalanceAmount'>): number {
  if (row.serviceBalanceAmount != null) return Math.max(0, row.serviceBalanceAmount);
  return Math.max(0, (row.serviceTotalAmount ?? 0) - (row.serviceDepositAmount ?? 0));
}

/** 간편 화면을 켜기 전에 끝난 일은 이미 정산한 것으로 본다. */
function settledBeforeSimple(date: string | null, sinceYmd: string, today: string): boolean {
  return date != null && date < sinceYmd && date < today;
}

function toJob(row: EasyRow, sinceYmd: string, today: string): EasyJob {
  const date = row.preferredDate ? dateToYmdKst(row.preferredDate) : null;
  const address = PLACEHOLDER_ADDRESSES.has(row.address.trim())
    ? null
    : [row.address.trim(), row.addressDetail?.trim()].filter(Boolean).join(' ');
  const form = row.orderForm;
  return {
    id: row.id,
    name: row.customerName,
    phone: row.customerPhone.trim() || null,
    address,
    areaPyeong: row.areaPyeong,
    roomCount: row.roomCount,
    bathroomCount: row.bathroomCount,
    propertyType: row.propertyType,
    date,
    slot: row.preferredTime?.trim() || null,
    timeDetail: row.preferredTimeDetail?.trim() || null,
    total: row.serviceTotalAmount ?? 0,
    deposit: row.serviceDepositAmount ?? 0,
    balance: balanceOf(row),
    done: row.status === 'COMPLETED',
    received: row.balanceReceivedAt != null || settledBeforeSimple(date, sinceYmd, today),
    waitingForm: WAITING_FORM_STATUSES.includes(row.status) && form != null && form.submittedAt == null,
    assigned: row._count.assignments > 0,
    note: form?.customerSpecialNotes?.trim() || null,
    form: form
      ? {
          id: form.id,
          token: form.token,
          submitted: form.submittedAt != null,
          reviewPaybackToken: form.reviewPaybackToken,
          totalAmount: form.totalAmount,
          depositAmount: form.depositAmount,
          balanceAmount: form.balanceAmount,
          optionNote: form.optionNote,
          preferredDate: form.preferredDate,
          preferredTime: form.preferredTime,
          preferredTimeDetail: form.preferredTimeDetail,
          operatingCompanyId: form.operatingCompanyId,
          brandSlug: form.operatingCompany?.slug ?? null,
          brandName: form.operatingCompany ? toOperatingCompanyPublicSummary(form.operatingCompany).displayName : null,
          hasExtraWorks: Array.isArray(form.extraWorks) && form.extraWorks.length > 0,
        }
      : null,
  };
}

async function sinceYmdOf(tenantId: string): Promise<string> {
  const row = await prisma.tenant.findUnique({ where: { id: tenantId }, select: { simpleModeSince: true } });
  return dateToYmdKst(row?.simpleModeSince ?? new Date());
}

const SLOT_ORDER: Record<string, number> = { 종일: 0, 오전: 1, 사이청소: 2, 오후: 3 };
function byTime(a: EasyJob, b: EasyJob): number {
  if (a.date !== b.date) return (a.date ?? '9') < (b.date ?? '9') ? -1 : 1;
  return (SLOT_ORDER[a.slot ?? ''] ?? 4) - (SLOT_ORDER[b.slot ?? ''] ?? 4);
}

function activeWhere(tenantId: string): Prisma.InquiryWhereInput {
  return { tenantId, ...inquiryActiveOnlyWhere(), status: { notIn: HIDDEN_STATUSES } };
}

async function jobsBetween(tenantId: string, fromYmd: string, toYmd: string, sinceYmd: string): Promise<EasyJob[]> {
  const today = kstTodayYmd();
  const rows = await prisma.inquiry.findMany({
    where: {
      ...activeWhere(tenantId),
      preferredDate: { gte: kstDayRangeYmd(fromYmd)!.gte, lte: kstDayRangeYmd(toYmd)!.lte },
    },
    select: easySelect,
  });
  return rows.map((r) => toJob(r, sinceYmd, today)).sort(byTime);
}

/** 지난 일 중 잔금을 안 받은 것 (오늘은 제외 — 오늘 카드에서 바로 누른다) */
async function unpaidJobs(tenantId: string, sinceYmd: string, untilYmd: string): Promise<EasyJob[]> {
  if (sinceYmd > untilYmd) return [];
  const jobs = await jobsBetween(tenantId, sinceYmd, untilYmd, sinceYmd);
  return jobs.filter((j) => !j.received && j.balance > 0);
}

export async function loadEasyHome(tenantId: string) {
  const today = kstTodayYmd();
  const since = await sinceYmdOf(tenantId);
  const [upcoming, unpaid] = await Promise.all([
    jobsBetween(tenantId, today, addDaysToKstYmd(today, 14), since),
    unpaidJobs(tenantId, since, addDaysToKstYmd(today, -1)),
  ]);
  const todayJobs = upcoming.filter((j) => j.date === today);
  const later = upcoming.filter((j) => j.date !== today);
  const nextDate = later[0]?.date ?? null;
  return {
    today,
    jobs: todayJobs,
    nextDate,
    nextJobs: nextDate ? later.filter((j) => j.date === nextDate) : [],
    waiting: later.filter((j) => j.waitingForm),
    unpaid: unpaid.reverse(),
  };
}

export async function loadEasyMonth(tenantId: string, ym: string) {
  const range = kstMonthRangeYm(ym);
  if (!range) return null;
  const since = await sinceYmdOf(tenantId);
  const jobs = await jobsBetween(tenantId, dateToYmdKst(range.gte), dateToYmdKst(range.lte), since);
  return { ym, today: kstTodayYmd(), jobs };
}

export async function searchEasyCustomers(tenantId: string, qRaw: string): Promise<EasyJob[]> {
  const q = qRaw.trim().slice(0, 40);
  const digits = q.replace(/\D/g, '');
  const since = await sinceYmdOf(tenantId);
  const today = kstTodayYmd();
  const or: Prisma.InquiryWhereInput[] = [];
  if (q) or.push({ customerName: { contains: q, mode: 'insensitive' } });
  if (digits.length >= 3) {
    or.push({ customerPhone: { contains: digits } });
    // 저장된 번호에 줄표가 있어도 찾게 뒤 네 자리로도 본다
    or.push({ customerPhone: { endsWith: digits.slice(-4) } });
  }
  const rows = await prisma.inquiry.findMany({
    where: { ...activeWhere(tenantId), ...(or.length ? { OR: or } : {}) },
    select: easySelect,
    orderBy: [{ preferredDate: { sort: 'desc', nulls: 'last' } }, { createdAt: 'desc' }],
    take: 50,
  });
  return rows.map((r) => toJob(r, since, today));
}

export async function loadEasyJob(tenantId: string, id: string): Promise<EasyJob | null> {
  const row = await prisma.inquiry.findFirst({
    where: { id, tenantId, ...inquiryActiveOnlyWhere() },
    select: easySelect,
  });
  return row ? toJob(row, await sinceYmdOf(tenantId), kstTodayYmd()) : null;
}

function shiftYm(ym: string, delta: number): string {
  const [y, m] = ym.split('-').map(Number);
  const d = new Date(Date.UTC(y!, m! - 1 + delta, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

/**
 * 달마다 받은 돈 = 그달에 받은 잔금 + 그달에 잡은 예약의 예약금.
 * 간편 화면을 켜기 전 일은 청소한 달에 받은 것으로 센다.
 */
export async function loadEasyMoney(tenantId: string) {
  const today = kstTodayYmd();
  const since = await sinceYmdOf(tenantId);
  const thisYm = today.slice(0, 7);
  const yms = [shiftYm(thisYm, -2), shiftYm(thisYm, -1), thisYm];
  const from = kstMonthRangeYm(yms[0]!)!.gte;
  const [rows, unpaid] = await Promise.all([
    prisma.inquiry.findMany({
      where: {
        ...activeWhere(tenantId),
        OR: [{ balanceReceivedAt: { gte: from } }, { preferredDate: { gte: from } }, { createdAt: { gte: from } }],
      },
      select: {
        preferredDate: true,
        createdAt: true,
        balanceReceivedAt: true,
        serviceTotalAmount: true,
        serviceDepositAmount: true,
        serviceBalanceAmount: true,
      },
    }),
    unpaidJobs(tenantId, since, today),
  ]);
  const sums = new Map(yms.map((m) => [m, 0]));
  const add = (m: string, won: number) => {
    if (sums.has(m)) sums.set(m, sums.get(m)! + won);
  };
  let todayReceived = 0;
  for (const r of rows) {
    const date = r.preferredDate ? dateToYmdKst(r.preferredDate) : null;
    add(dateToYmdKst(r.createdAt).slice(0, 7), Math.max(0, r.serviceDepositAmount ?? 0));
    const paidYmd = r.balanceReceivedAt
      ? dateToYmdKst(r.balanceReceivedAt)
      : settledBeforeSimple(date, since, today)
        ? date
        : null;
    if (!paidYmd) continue;
    add(paidYmd.slice(0, 7), balanceOf(r));
    if (r.balanceReceivedAt && paidYmd === today) todayReceived += balanceOf(r);
  }
  return {
    today,
    months: yms.map((ym) => ({ ym, received: sums.get(ym)! })),
    todayReceived,
    unpaid: unpaid.reverse(),
    unpaidTotal: unpaid.reduce((s, j) => s + j.balance, 0),
  };
}

/** 「잔금 받았어요」 — 접수 금액은 바꾸지 않고 받은 시각만 남긴다. 되돌리면 비운다. */
export async function setBalanceReceived(opts: {
  tenantId: string;
  inquiryId: string;
  actorId: string;
  received: boolean;
}): Promise<boolean> {
  return prisma.$transaction(async (tx) => {
    const changed = await tx.inquiry.updateMany({
      where: {
        id: opts.inquiryId,
        tenantId: opts.tenantId,
        ...inquiryActiveOnlyWhere(),
        balanceReceivedAt: opts.received ? null : { not: null },
      },
      data: { balanceReceivedAt: opts.received ? new Date() : null },
    });
    const row = await tx.inquiry.findFirst({
      where: { id: opts.inquiryId, tenantId: opts.tenantId },
      select: { customerName: true },
    });
    if (!row) return false;
    // 두 번 눌러도 이력은 한 번만
    if (changed.count > 0) {
      await tx.inquiryChangeLog.create({
        data: {
          inquiryId: opts.inquiryId,
          customerName: row.customerName,
          actorId: opts.actorId,
          lines: [opts.received ? '잔금: 받음' : '잔금: 받음 표시 취소'],
        },
      });
    }
    return true;
  });
}

/**
 * 고객이 아직 안 낸 발주서에 접수의 날짜·시간·금액을 옮긴다.
 * 안 옮기면 고객은 옛 금액을 보고, 제출하는 순간 접수도 옛 값으로 돌아간다. 이미 낸 발주서는 건드리지 않는다.
 */
export async function syncWaitingForm(tenantId: string, inquiryId: string): Promise<boolean> {
  const row = await prisma.inquiry.findFirst({
    where: { id: inquiryId, tenantId, ...inquiryActiveOnlyWhere() },
    select: {
      orderFormId: true,
      preferredDate: true,
      preferredTime: true,
      preferredTimeDetail: true,
      serviceTotalAmount: true,
      serviceDepositAmount: true,
      serviceBalanceAmount: true,
      orderForm: { select: { token: true, submittedAt: true, extraWorks: true } },
    },
  });
  if (!row) return false;
  if (!row.orderFormId || !row.orderForm || row.orderForm.submittedAt) return true;
  const hasExtra = Array.isArray(row.orderForm.extraWorks) && row.orderForm.extraWorks.length > 0;
  await prisma.orderForm.updateMany({
    where: { id: row.orderFormId, tenantId, submittedAt: null },
    data: {
      preferredDate: row.preferredDate ? dateToYmdKst(row.preferredDate) : null,
      preferredTime: row.preferredTime,
      preferredTimeDetail: row.preferredTimeDetail,
      ...(!hasExtra && row.serviceTotalAmount != null
        ? {
            totalAmount: row.serviceTotalAmount,
            depositAmount: row.serviceDepositAmount ?? 0,
            balanceAmount: balanceOf(row),
          }
        : {}),
    },
  });
  return true;
}

/** 새 예약에 넣을 유입 경로 — 업체 목록에 있는 것만 쓴다. */
export async function defaultLeadSource(tenantId: string): Promise<string | null> {
  const rows = await prisma.inquiryLeadSourceOption.findMany({
    where: { tenantId, isActive: true },
    select: { label: true },
    orderBy: { sortOrder: 'asc' },
  });
  return rows.find((r) => r.label === '전화')?.label ?? rows[0]?.label ?? null;
}

export type EasyAlert = { id: string; kind: 'form' | 'call'; at: string; jobId: string; name: string; date: string | null; slot: string | null };

/** 알림 = 고객이 낸 발주서(최근 7일) + 내일 청소할 고객에게 전화하기 */
export async function loadEasyAlerts(tenantId: string): Promise<{ today: string; items: EasyAlert[] }> {
  const today = kstTodayYmd();
  const tomorrow = kstDayRangeYmd(addDaysToKstYmd(today, 1))!;
  const select = { id: true, customerName: true, preferredDate: true, preferredTime: true } satisfies Prisma.InquirySelect;
  const [forms, calls] = await Promise.all([
    prisma.inquiry.findMany({
      where: {
        ...activeWhere(tenantId),
        orderForm: { submittedAt: { gte: kstDayRangeYmd(addDaysToKstYmd(today, -7))!.gte } },
      },
      select: { ...select, orderForm: { select: { submittedAt: true } } },
      orderBy: { orderForm: { submittedAt: 'desc' } },
      take: 30,
    }),
    prisma.inquiry.findMany({
      where: { ...activeWhere(tenantId), preferredDate: { gte: tomorrow.gte, lte: tomorrow.lte } },
      select,
      take: 10,
    }),
  ]);
  const view = (r: { id: string; customerName: string; preferredDate: Date | null; preferredTime: string | null }) => ({
    jobId: r.id,
    name: r.customerName,
    date: r.preferredDate ? dateToYmdKst(r.preferredDate) : null,
    slot: r.preferredTime,
  });
  const items: EasyAlert[] = [
    ...calls.map((r) => ({ id: `call:${r.id}:${today}`, kind: 'call' as const, at: kstDayRangeYmd(today)!.gte.toISOString(), ...view(r) })),
    ...forms.map((r) => ({ id: `form:${r.id}`, kind: 'form' as const, at: r.orderForm!.submittedAt!.toISOString(), ...view(r) })),
  ];
  return { today, items: items.sort((a, b) => (a.at < b.at ? 1 : -1)) };
}
