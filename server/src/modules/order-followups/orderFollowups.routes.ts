import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { compareUserPasswordHash } from '../../lib/userPassword.js';
import { prisma } from '../../lib/prisma.js';
import { authMiddleware } from '../auth/auth.middleware.js';
import { requireStaffPermissionByMethod } from '../auth/marketerPermission.middleware.js';
import type { AuthPayload } from '../auth/auth.middleware.js';
import {
  createdAtRangeFromQuery,
  preferredMoveInYmdRangeFromQuery,
} from '../inquiries/inquiryListDateRange.js';
import {
  createdAtRangeFromListQuery,
  parseKstHourQuery,
} from '../ops-analytics/kstHourListFilter.js';
import { orderFollowupIdsMatchingKstHour } from '../ops-analytics/kstHourFilterQueries.js';
import {
  appendFollowupLog,
  findOpenFollowupForPhones,
  FINISHED_FOLLOWUP_STATUSES,
  followupExistingSaveSummary,
  FOLLOWUP_INCLUDE,
  isFinishedFollowupStatus,
  mergeFollowupMemo,
  OPEN_FOLLOWUP_MERGE_STATUSES,
  parseStatus,
  type FollowupWithRelations,
  serializeFollowup,
  serializeLog,
} from './orderFollowups.service.js';
import {
  followupIntakeExtrasToPrismaData,
  parseFollowupIntakeExtrasFromBody,
} from './orderFollowupIntakeExtras.js';
import {
  assertActiveLeadSourceLabel,
  mapLeadSourceValidationError,
} from '../inquiry-lead-sources/inquiryLeadSource.service.js';
import { appendOrderFollowupPlatformFilter } from './orderFollowupPlatformFilter.js';
import {
  appendFollowupListSearchFilter,
  buildFollowupListSearch,
  followupListLegacyTextFilters,
} from './orderFollowupListSearch.logic.js';
import { followupIdsMatchingListSearch } from './orderFollowupListSearch.service.js';
import { attachContactSummaries, contactHistoryForFollowup } from './orderFollowupContact.service.js';
import { canAdminOrMarketerViewInquiry } from '../inquiry-cleaning-photos/inquiryCleaningPhotos.access.js';
import { notifyInboxRefresh } from '../realtime/inboxNotify.js';
import { allocateNextInquiryNumber } from '../inquiries/inquiryNumber.js';
import { tenantIdForUserId } from '../tenants/tenant.service.js';
import { getTenantPlan } from '../tenants/tenantFeatures.service.js';
import {
  chargeInquiryStatusCoinInTx,
  mapTenantCoinError,
} from '../tenants/tenantCoin.service.js';
import { getTenantIdFromAuth } from '../tenants/tenant.middleware.js';
import {
  resolveInquiryOperatingCompanyId,
  mapOperatingCompanyResolveError,
} from '../operating-companies/operatingCompanyResolve.service.js';
import { userHasStaffAdminAccess } from '../auth/staffAdminAccess.service.js';
import {
  scheduleFollowupBookingSync,
  bookingsForFollowups,
  sortFollowupSuspectsFirst,
  visibleFollowupsInWindow,
  startBookingSweepJob,
  getBookingSweepJob,
  latestBookingSummary,
} from './orderFollowupBooking.service.js';
import type { FollowupMatchInput, FollowupBooking } from './orderFollowupBooking.logic.js';
import type { UserRole } from '@prisma/client';
import { mergeCustomerPhones, relinkSafeNumberRecords } from './customerPhoneRelink.service.js';
import {
  attachOtherBrands,
  listDuplicateFollowupGroups,
  listSimilarFollowups,
  mergeFollowupsForAdmin,
  replacePhonesForTargetSave,
  targetFollowupRejectReason,
} from './orderFollowupIdentity.service.js';
import { readCrmWorkBrandInput, resolveCrmWorkOperatingCompanyId } from '../telecrm/crmWorkBrandResolve.service.js';
import { soomgoRoomNameMatches } from '../telecrm/soomgoCustomerLookup.logic.js';
import {
  bookOpenHotMarksForCustomerPhones,
  hotMarkSummary,
  listHotFollowupPage,
  loadOpenHotMarksForFollowups,
  parseHotMarkReason,
  parseHotMarkResult,
  plusOneDaySameClock,
  serializeFollowupWithHotMark,
} from './orderFollowupHotMark.service.js';

const router = Router();

/** 부재현황 상태 순위 — 요청·부재·보류는 같은 단계(서로 이동 가능) */
/** 「상담완료」 고객 찾기 — 번호가 겹치거나, 번호가 없으면 닉네임이 같은 건 */
async function findConsultDoneFollowup(
  tenantId: string,
  input: { customerPhone: string; customerPhone2: string | null; nickname: string | null },
): Promise<{ id: string; customerName: string } | null> {
  const byPhone = await findOpenFollowupForPhones(prisma, {
    tenantId,
    customerPhone: input.customerPhone,
    customerPhone2: input.customerPhone2,
    statuses: ['CONSULT_DONE'],
  });
  if (byPhone) return { id: byPhone.id, customerName: byPhone.customerName };
  const hasPhone = `${input.customerPhone}${input.customerPhone2 ?? ''}`.replace(/\D/g, '').length >= 4;
  const nick = input.nickname?.trim() ?? '';
  if (hasPhone || nick.length < 2) return null;
  const row = await prisma.orderFollowup.findFirst({
    where: { tenantId, status: 'CONSULT_DONE', nickname: nick },
    select: { id: true, customerName: true },
    orderBy: { updatedAt: 'desc' },
  });
  return row;
}

function followupStatusRank(st: string): number {
  switch (st) {
    case 'DEPOSIT_PENDING':
      return 2;
    case 'RESERVED':
      return 3;
    case 'FULFILLED':
    case 'OTHER_COMPANY_HIRED':
    case 'CONSULT_DONE':
      return 4;
    default:
      return 1;
  }
}

/** 부재현황이 입금 완료(RESERVED)일 때, 연결 접수가 입금대기면 접수 목록용 입금완료(DEPOSIT_COMPLETED)로 맞춤 */
async function syncInquiryWhenFollowupDepositComplete(inquiryId: string, tenantId: string): Promise<void> {
  const updated = await prisma.inquiry.updateMany({
    where: { id: inquiryId, tenantId, status: 'DEPOSIT_PENDING' },
    data: { status: 'DEPOSIT_COMPLETED' },
  });
  if (updated.count === 0) return;
  scheduleFollowupBookingSync(prisma, { tenantId, inquiryId });
  const assigns = await prisma.assignment.findMany({
    where: { inquiryId, tenantId },
    select: { teamLeaderId: true },
  });
  if (assigns.length > 0) {
    notifyInboxRefresh([...new Set(assigns.map((a) => a.teamLeaderId))]);
  }
}

/** 부재현황이 예약금 대기(DEPOSIT_PENDING)일 때, 연결 접수를 접수 목록 입금대기로 맞춤(접수번호 없으면 발급) */
async function syncInquiryWhenFollowupDepositPending(inquiryId: string, tenantId: string): Promise<void> {
  const tenantPlan = await getTenantPlan(tenantId);
  const changed = await prisma.$transaction(async (tx) => {
    const inv = await tx.inquiry.findFirst({
      where: { id: inquiryId, tenantId },
      select: { status: true, inquiryNumber: true, tenantId: true, operatingCompanyId: true },
    });
    if (!inv || inv.status === 'CANCELLED') return false;
    if (inv.status === 'DEPOSIT_PENDING') return false;
    if (
      inv.status === 'DEPOSIT_COMPLETED' ||
      inv.status === 'ORDER_FORM_PENDING' ||
      inv.status === 'ASSIGNED' ||
      inv.status === 'IN_PROGRESS' ||
      inv.status === 'COMPLETED' ||
      inv.status === 'CS_PROCESSING'
    ) {
      return false;
    }
    const data: import('@prisma/client').Prisma.InquiryUpdateInput = {
      status: 'DEPOSIT_PENDING',
    };
    if (inv.inquiryNumber == null) {
      data.inquiryNumber = await allocateNextInquiryNumber(tx, inv.tenantId, inv.operatingCompanyId);
    }
    await tx.inquiry.update({ where: { id: inquiryId }, data });
    await chargeInquiryStatusCoinInTx(tx, {
      tenantId,
      plan: tenantPlan,
      inquiryId,
      status: 'DEPOSIT_PENDING',
    });
    return true;
  });
  if (!changed) return;
  scheduleFollowupBookingSync(prisma, { tenantId, inquiryId });
}
router.use(authMiddleware);
router.use(requireStaffPermissionByMethod(['followup.view'], ['followup.edit']));

function parseNextContact(raw: unknown): Date | null | undefined {
  if (raw === undefined) return undefined;
  if (raw === null || raw === '') return null;
  if (typeof raw !== 'string') return undefined;
  const d = new Date(raw);
  return Number.isNaN(d.getTime()) ? undefined : d;
}

/** 입주청소 희망일 YYYY-MM-DD — 잘못된 값이면 `INVALID` */
function parsePreferredMoveInCleaningDate(raw: unknown): string | null | 'INVALID' {
  if (raw === null || raw === undefined || raw === '') return null;
  if (typeof raw !== 'string') return 'INVALID';
  const s = raw.trim();
  if (!s) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return 'INVALID';
  const [ys, ms, ds] = s.split('-').map(Number);
  const dt = new Date(ys, ms - 1, ds);
  if (dt.getFullYear() !== ys || dt.getMonth() !== ms - 1 || dt.getDate() !== ds) return 'INVALID';
  return s;
}

type DepositFlowStatus = 'DEPOSIT_PENDING' | 'RESERVED';

/** 부재현황 입금 흐름 상태일 때 접수를 자동 생성해 연결용 inquiryId를 돌려준다. */
async function createInquiryForDepositFlow(params: {
  actorId: string;
  customerName: string;
  nickname: string | null;
  customerPhone: string;
  customerPhone2?: string | null;
  memo: string | null;
  followupStatus: DepositFlowStatus;
}): Promise<string> {
  const tenantId = await tenantIdForUserId(params.actorId);
  if (!tenantId) {
    throw new Error('접수 생성에 필요한 업체 정보를 찾을 수 없습니다.');
  }
  const tenantPlan = await getTenantPlan(tenantId);
  const inquiryId = await prisma.$transaction(async (tx) => {
    const actor = await tx.user.findFirst({
      where: { id: params.actorId, tenantId },
      select: { role: true },
    });
    const operatingCompanyId = await resolveInquiryOperatingCompanyId({
      tx,
      tenantId,
      userId: params.actorId,
      userRole: actor?.role,
    });
    const inquiryStatus =
      params.followupStatus === 'DEPOSIT_PENDING' ? 'DEPOSIT_PENDING' : 'DEPOSIT_COMPLETED';
    const inquiryNumber =
      inquiryStatus === 'DEPOSIT_PENDING'
        ? await allocateNextInquiryNumber(tx, tenantId, operatingCompanyId)
        : null;
    const created = await tx.inquiry.create({
      data: {
        tenantId,
        operatingCompanyId,
        inquiryNumber,
        createdById: params.actorId,
        customerName: params.customerName,
        nickname: params.nickname,
        customerPhone: params.customerPhone,
        customerPhone2: params.customerPhone2 ?? null,
        address: '',
        addressDetail: null,
        preferredDate: null,
        preferredTime: null,
        preferredTimeDetail: null,
        memo: params.memo,
        source: '전화',
        status: inquiryStatus,
      },
      select: { id: true },
    });
    if (inquiryStatus === 'DEPOSIT_PENDING') {
      await chargeInquiryStatusCoinInTx(tx, {
        tenantId,
        plan: tenantPlan,
        inquiryId: created.id,
        status: 'DEPOSIT_PENDING',
      });
    }
    await bookOpenHotMarksForCustomerPhones(tx, {
      tenantId,
      customerPhone: params.customerPhone,
      customerPhone2: params.customerPhone2,
    });
    return created.id;
  });
  scheduleFollowupBookingSync(prisma, { tenantId, inquiryId, actorUserId: params.actorId });
  return inquiryId;
}

function followupMatchInput(row: {
  inquiryId?: string | null;
  operatingCompanyId?: string | null;
  customerName?: string | null;
  nickname?: string | null;
  customerPhone?: string | null;
  customerPhone2?: string | null;
  address?: string | null;
  memo?: string | null;
  areaPyeong?: number | null;
  roomCount?: number | null;
  bathroomCount?: number | null;
  isOneRoom?: boolean | null;
  preferredMoveInCleaningDate?: string | null;
  status?: string | null;
  createdAt?: string | Date | null;
  leadSource?: string | null;
}): FollowupMatchInput {
  return {
    inquiryId: row.inquiryId,
    operatingCompanyId: row.operatingCompanyId,
    customerName: row.customerName,
    nickname: row.nickname,
    customerPhone: row.customerPhone,
    customerPhone2: row.customerPhone2,
    address: row.address,
    memo: row.memo,
    areaPyeong: row.areaPyeong,
    roomCount: row.roomCount,
    bathroomCount: row.bathroomCount,
    isOneRoom: row.isOneRoom,
    preferredMoveInCleaningDate: row.preferredMoveInCleaningDate,
    status: row.status,
    createdAt: row.createdAt,
    leadSource: row.leadSource,
  };
}

async function attachPageBookings<T>(tenantId: string, items: T[], rows: Parameters<typeof followupMatchInput>[0][]): Promise<(T & { booking: FollowupBooking | null })[]> {
  const found = await bookingsForFollowups(prisma, tenantId, rows.map(followupMatchInput));
  return items.map((item, index) => ({ ...item, booking: found.get(index) ?? null }));
}

function queryOn(value: unknown): boolean {
  return value === '1' || value === 'true';
}

/** 예약 판정에 필요한 칸만. 이번 페이지 창만 이 모양으로 읽는다. */
const FOLLOWUP_BOOKING_SCAN_SELECT = {
  id: true,
  inquiryId: true,
  operatingCompanyId: true,
  customerName: true,
  nickname: true,
  customerPhone: true,
  customerPhone2: true,
  address: true,
  memo: true,
  areaPyeong: true,
  roomCount: true,
  bathroomCount: true,
  isOneRoom: true,
  preferredMoveInCleaningDate: true,
  status: true,
  createdAt: true,
  leadSource: true,
} as const;

const FOLLOWUP_FILL_ROUNDS = 3;

/** offset 부터 읽는 창 크기. limit 의 두 배, 최대 100. */
function followupWindowTake(limit: number): number {
  return Math.min(100, Math.max(1, limit * 2));
}

type KeptFollowup<T extends { id: string }> = { row: T; booking: FollowupBooking | null };

/** 창에서 같은 브랜드 booked 를 빼고, limit 가 찰 때까지만 담는다. */
function appendVisibleFollowups<T extends { id: string }>(
  kept: KeptFollowup<T>[],
  rows: T[],
  bookings: Map<number, FollowupBooking | null>,
  opts: { includeBooked: boolean; take: number },
): number {
  const picked = visibleFollowupsInWindow(rows, bookings, { includeBooked: opts.includeBooked, take: opts.take - kept.length });
  kept.push(...picked.visible);
  return picked.hiddenBookedCount;
}

function pageFromKept<T extends { id: string }>(kept: KeptFollowup<T>[], suspectFirst: boolean) {
  if (suspectFirst) sortFollowupSuspectsFirst(kept);
  return {
    bookingsById: new Map(kept.map((item) => [item.row.id, item.booking])),
    rows: kept.map((item) => item.row),
  };
}

/**
 * offset 부터 limit×2(최대 100)만 얇게 읽고 판정한다.
 * 같은 브랜드 booked 를 뺀 뒤 limit 만큼 채우고, 모자라면 다음 창을 최대 3번까지 읽는다.
 */
async function fillFollowupPage(
  tenantId: string,
  where: import('@prisma/client').Prisma.OrderFollowupWhereInput,
  opts: { includeBooked: boolean; suspectFirst: boolean; skip: number; take: number },
) {
  const chunk = followupWindowTake(opts.take);
  const kept: KeptFollowup<{ id: string }>[] = [];
  let hiddenBookedCount = 0;
  let cursor = opts.skip;
  for (let round = 0; round < FOLLOWUP_FILL_ROUNDS && kept.length < opts.take; round += 1) {
    const thin = await prisma.orderFollowup.findMany({
      where,
      select: FOLLOWUP_BOOKING_SCAN_SELECT,
      orderBy: [{ createdAt: 'desc' }],
      skip: cursor,
      take: chunk,
    });
    if (thin.length === 0) break;
    const found = await bookingsForFollowups(prisma, tenantId, thin.map(followupMatchInput));
    hiddenBookedCount += appendVisibleFollowups(kept, thin, found, opts);
    cursor += thin.length;
    if (thin.length < chunk) break;
  }
  const page = pageFromKept(kept, opts.suspectFirst);
  if (page.rows.length === 0) return { ...page, rows: [] as FollowupWithRelations[], hiddenBookedCount };
  const loaded = await prisma.orderFollowup.findMany({
    where: { tenantId, id: { in: page.rows.map((row) => row.id) } },
    include: FOLLOWUP_INCLUDE,
  });
  const byId = new Map(loaded.map((row) => [row.id, row]));
  const rows = page.rows.map((row) => byId.get(row.id)).filter((row): row is FollowupWithRelations => Boolean(row));
  return { rows, bookingsById: page.bookingsById, hiddenBookedCount };
}

router.post('/booking-sweep', async (req, res) => {
  const user = (req as unknown as { user: AuthPayload }).user;
  const tenantId = getTenantIdFromAuth(user);
  if (!tenantId) {
    res.status(403).json({ error: '테넌트 업무 세션이 필요합니다.' });
    return;
  }
  if (!(await userHasStaffAdminAccess(user))) {
    res.status(403).json({ error: '부재·보류 정리는 관리자만 할 수 있습니다.' });
    return;
  }
  const dryRun = !(req.query.dryRun === '0' || req.query.dryRun === 'false');
  const started = startBookingSweepJob(prisma, tenantId, { dryRun, actorUserId: user.userId });
  if (started.alreadyRunning) {
    res.status(409).json({ error: '이미 부재·보류 정리가 진행 중입니다.', jobId: started.jobId, dryRun: started.dryRun });
    return;
  }
  res.status(202).json({ jobId: started.jobId, dryRun: started.dryRun });
});

router.get('/booking-sweep/:jobId', async (req, res) => {
  const user = (req as unknown as { user: AuthPayload }).user;
  const tenantId = getTenantIdFromAuth(user);
  if (!tenantId) {
    res.status(403).json({ error: '테넌트 업무 세션이 필요합니다.' });
    return;
  }
  if (!(await userHasStaffAdminAccess(user))) {
    res.status(403).json({ error: '부재·보류 정리는 관리자만 볼 수 있습니다.' });
    return;
  }
  const job = getBookingSweepJob(req.params.jobId);
  if (!job || job.tenantId !== tenantId) {
    res.status(404).json({ error: '정리 작업을 찾을 수 없습니다.' });
    return;
  }
  res.json({
    jobId: job.id,
    status: job.status,
    dryRun: job.dryRun,
    done: job.done,
    total: job.total,
    result: job.result,
    error: job.error,
  });
});

router.get('/', async (req, res) => {
  const user = (req as unknown as { user: AuthPayload }).user;
  const tenantId = getTenantIdFromAuth(user);
  if (!tenantId) {
    res.status(403).json({ error: '테넌트 업무 세션이 필요합니다.' });
    return;
  }
  const includeFulfilled = req.query.includeFulfilled === '1' || req.query.includeFulfilled === 'true';
  const statusFilter = parseStatus(req.query.status);
  const customerName =
    typeof req.query.customerName === 'string' ? req.query.customerName.trim() : '';
  const inquiryIdFilter =
    typeof req.query.inquiryId === 'string' ? req.query.inquiryId.trim() : '';
  const missingInquiryLink =
    req.query.missingInquiryLink === '1' || req.query.missingInquiryLink === 'true';
  const opsDrill = req.query.opsDrill === '1' || req.query.opsDrill === 'true';
  if (inquiryIdFilter && missingInquiryLink) {
    res.status(400).json({ error: 'inquiryId와 missingInquiryLink는 함께 사용할 수 없습니다.' });
    return;
  }
  if (missingInquiryLink && customerName.length < 2) {
    res.status(400).json({ error: '고객명을 두 글자 이상 입력해 주세요.' });
    return;
  }
  if (inquiryIdFilter) {
    const ok = await canAdminOrMarketerViewInquiry(user, inquiryIdFilter);
    if (!ok) {
      res.status(403).json({ error: '해당 접수의 부재현황을 조회할 권한이 없습니다.' });
      return;
    }
  }
  const where: import('@prisma/client').Prisma.OrderFollowupWhereInput = { tenantId };
  const operatingCompanyIdRaw =
    typeof req.query.operatingCompanyId === 'string' ? req.query.operatingCompanyId.trim() : '';
  if (operatingCompanyIdRaw) {
    where.operatingCompanyId = operatingCompanyIdRaw;
  }
  const listQuery = typeof req.query.q === 'string' ? req.query.q : '';
  const listSearch = buildFollowupListSearch(listQuery);
  const legacyText = followupListLegacyTextFilters({
    q: listQuery,
    customerName,
    phone: typeof req.query.phone === 'string' ? req.query.phone : '',
  });
  const phoneDigits = legacyText.phoneDigits;
  if (phoneDigits.length >= 4) {
    const last4 = phoneDigits.slice(-4);
    where.OR = [
      { customerPhone: { endsWith: last4 } },
      ...(phoneDigits.length >= 8
        ? [{ customerPhone2: { endsWith: last4 } }]
        : []),
    ];
  }
  /** 부재·보류 화면은 항상 부재/보류 상태만 조회한다. (대시보드 drill-down은 opsDrill로 예외) */
  const absHoldOnly: import('@prisma/client').Prisma.OrderFollowupWhereInput = {
    status: { in: ['REQUESTED', 'ABSENT', 'ON_HOLD', 'CHAT'] },
  };
  if (opsDrill && statusFilter) {
    where.status = statusFilter;
  } else if (statusFilter === 'CONSULT_DONE') {
    // 「상담완료」 필터 — 정리한 고객만 따로 본다
    where.status = statusFilter;
  } else {
    where.AND = [absHoldOnly];
  }
  if (inquiryIdFilter) {
    where.inquiryId = inquiryIdFilter;
  }
  if (missingInquiryLink) {
    where.inquiryId = null;
  }
  if (statusFilter && !opsDrill) {
    where.status = statusFilter;
  } else if (!opsDrill) {
    /** 부재·보류 화면 기본: 완료만 제외(부재/보류 안에서) */
    const listExtraAnd: import('@prisma/client').Prisma.OrderFollowupWhereInput[] = [];
    if (!includeFulfilled) {
      listExtraAnd.push({ status: { notIn: [...FINISHED_FOLLOWUP_STATUSES] } });
    }
    const prevAnd = where.AND
      ? Array.isArray(where.AND)
        ? where.AND
        : [where.AND]
      : [];
    where.AND = [...prevAnd, ...listExtraAnd];
  }
  const preferredYmdRange = missingInquiryLink
    ? null
    : preferredMoveInYmdRangeFromQuery({
        preferredDatePreset:
          typeof req.query.preferredDatePreset === 'string'
            ? req.query.preferredDatePreset
            : undefined,
        preferredMonth:
          typeof req.query.preferredMonth === 'string' ? req.query.preferredMonth : undefined,
        preferredDay: typeof req.query.preferredDay === 'string' ? req.query.preferredDay : undefined,
      });
  const dateRange =
    missingInquiryLink || preferredYmdRange
      ? null
      : createdAtRangeFromListQuery({
          datePreset: typeof req.query.datePreset === 'string' ? req.query.datePreset : undefined,
          month: typeof req.query.month === 'string' ? req.query.month : undefined,
          day: typeof req.query.day === 'string' ? req.query.day : undefined,
          fromYmd: typeof req.query.fromYmd === 'string' ? req.query.fromYmd : undefined,
          toYmd: typeof req.query.toYmd === 'string' ? req.query.toYmd : undefined,
        });
  const kstHour = parseKstHourQuery(req.query.kstHour);
  if (dateRange) {
    where.createdAt = { gte: dateRange.gte, lte: dateRange.lte };
  }
  if (kstHour !== undefined && dateRange && !missingInquiryLink) {
    const followupStatusForHour =
      statusFilter && typeof statusFilter === 'string' ? statusFilter : undefined;
    const matchedIds = await orderFollowupIdsMatchingKstHour({
      tenantId,
      gte: dateRange.gte,
      lte: dateRange.lte,
      kstHour,
      status: followupStatusForHour,
    });
    where.id = {
      in: matchedIds.length > 0 ? matchedIds : ['00000000-0000-0000-0000-000000000000'],
    };
  }
  if (preferredYmdRange) {
    where.preferredMoveInCleaningDate = { gte: preferredYmdRange.gte, lte: preferredYmdRange.lte };
  }
  if (legacyText.customerName) {
    where.customerName = { contains: legacyText.customerName, mode: 'insensitive' };
  }
  if (listSearch) {
    const matchedIds = await followupIdsMatchingListSearch(tenantId, listSearch);
    appendFollowupListSearchFilter(where, matchedIds);
  }
  const goldDbOnlyRaw = req.query.goldDbOnly;
  const goldDbOnly =
    goldDbOnlyRaw === '1' || goldDbOnlyRaw === 'true' || goldDbOnlyRaw === 'yes';
  if (goldDbOnly) {
    where.goldDb = true;
  }
  appendOrderFollowupPlatformFilter(where, req.query.platform);
  const hotOnlyRaw = req.query.hotOnly;
  const hotOnly = hotOnlyRaw === '1' || hotOnlyRaw === 'true' || hotOnlyRaw === 'yes';
  let hotListUserId = user.userId;
  if (hotOnly) {
    const requested = typeof req.query.hotUserId === 'string' ? req.query.hotUserId.trim() : '';
    if (requested && requested !== user.userId) {
      if (user.role !== 'ADMIN') {
        res.status(403).json({ error: '다른 사람의 가망 목록은 관리자만 볼 수 있습니다.' });
        return;
      }
      const target = await prisma.user.findFirst({
        where: { id: requested, tenantId, role: { in: ['ADMIN', 'MARKETER'] } },
        select: { id: true },
      });
      if (!target) {
        res.status(400).json({ error: '마케터를 찾을 수 없습니다.' });
        return;
      }
      hotListUserId = target.id;
    }
  }
  const bookingSummary = latestBookingSummary(tenantId);
  const includeBooked = queryOn(req.query.includeBooked);
  const suspectFirst = queryOn(req.query.suspectFirst);
  /** 기본은 같은 브랜드 예약 확정을 목록에서만 뺀다. includeBooked=1 이고 의심 정렬이 아니면 지금 조회 그대로. */
  const narrowList = !includeBooked || suspectFirst;
  if (missingInquiryLink) {
    if (narrowList) {
      const [total, scanned] = await Promise.all([
        prisma.orderFollowup.count({ where }),
        fillFollowupPage(tenantId, where, { includeBooked, suspectFirst, skip: 0, take: 40 }),
      ]);
      const items = await attachOtherBrands(
        prisma,
        tenantId,
        scanned.rows,
        scanned.rows.map((row) => serializeFollowup(row)),
      );
      const withBookings = items.map((item) => ({ ...item, booking: scanned.bookingsById.get(item.id) ?? null }));
      res.json({
        items: await attachContactSummaries(tenantId, scanned.rows, withBookings),
        total,
        hiddenBookedCount: scanned.hiddenBookedCount,
        bookingSummary,
      });
      return;
    }
    const rows = await prisma.orderFollowup.findMany({
      where,
      include: FOLLOWUP_INCLUDE,
      orderBy: [{ createdAt: 'desc' }],
      take: 40,
    });
    const items = await attachOtherBrands(
      prisma,
      tenantId,
      rows,
      rows.map((row) => serializeFollowup(row)),
    );
    const withBookings = await attachPageBookings(tenantId, items, rows);
    res.json({
      items: await attachContactSummaries(tenantId, rows, withBookings),
      total: rows.length,
      hiddenBookedCount: 0,
      bookingSummary,
    });
    return;
  }

  const parsedLimit = Number.parseInt(String(req.query.limit ?? '30'), 10);
  const parsedOffset = Number.parseInt(String(req.query.offset ?? '0'), 10);
  const take = Number.isFinite(parsedLimit) ? Math.min(100, Math.max(1, parsedLimit)) : 30;
  const skip = Number.isFinite(parsedOffset) ? Math.max(0, parsedOffset) : 0;

  const markOwnerId = hotOnly ? hotListUserId : user.userId;
  if (hotOnly) {
    if (narrowList) {
      const chunk = followupWindowTake(take);
      const kept: KeptFollowup<Awaited<ReturnType<typeof listHotFollowupPage>>['rows'][number]>[] = [];
      let hiddenBookedCount = 0;
      let hotTotal = 0;
      let cursor = skip;
      for (let round = 0; round < FOLLOWUP_FILL_ROUNDS && kept.length < take; round += 1) {
        const all = await listHotFollowupPage(prisma, {
          tenantId,
          userId: hotListUserId,
          followupWhere: where,
          skip: cursor,
          take: chunk,
        });
        hotTotal = all.total;
        if (all.rows.length === 0) break;
        const found = await bookingsForFollowups(prisma, tenantId, all.rows.map(followupMatchInput));
        hiddenBookedCount += appendVisibleFollowups(kept, all.rows, found, { includeBooked, take });
        cursor += chunk;
        if (cursor >= all.total || all.rows.length < chunk) break;
      }
      const page = pageFromKept(kept, suspectFirst);
      const rows = page.rows;
      const marks = await loadOpenHotMarksForFollowups(prisma, {
        tenantId,
        userId: markOwnerId,
        followupIds: rows.map((row) => row.id),
      });
      const items = await attachOtherBrands(
        prisma,
        tenantId,
        rows,
        rows.map((row) => serializeFollowupWithHotMark(row, marks.get(row.id) ?? null)),
      );
      const withBookings = items.map((item) => ({ ...item, booking: page.bookingsById.get(item.id) ?? null }));
      res.json({
        items: await attachContactSummaries(tenantId, rows, withBookings),
        total: hotTotal,
        hiddenBookedCount,
        bookingSummary,
      });
      return;
    }
    const page = await listHotFollowupPage(prisma, {
      tenantId,
      userId: hotListUserId,
      followupWhere: where,
      skip,
      take,
    });
    const marks = await loadOpenHotMarksForFollowups(prisma, {
      tenantId,
      userId: markOwnerId,
      followupIds: page.rows.map((row) => row.id),
    });
    const items = await attachOtherBrands(
      prisma,
      tenantId,
      page.rows,
      page.rows.map((row) => serializeFollowupWithHotMark(row, marks.get(row.id) ?? null)),
    );
    const withBookings = await attachPageBookings(tenantId, items, page.rows);
    res.json({
      items: await attachContactSummaries(tenantId, page.rows, withBookings),
      total: page.total,
      hiddenBookedCount: 0,
      bookingSummary,
    });
    return;
  }

  if (narrowList) {
    const [total, scanned] = await Promise.all([
      prisma.orderFollowup.count({ where }),
      fillFollowupPage(tenantId, where, { includeBooked, suspectFirst, skip, take }),
    ]);
    const marks = await loadOpenHotMarksForFollowups(prisma, {
      tenantId,
      userId: user.userId,
      followupIds: scanned.rows.map((row) => row.id),
    });
    const items = await attachOtherBrands(
      prisma,
      tenantId,
      scanned.rows,
      scanned.rows.map((row) => serializeFollowupWithHotMark(row, marks.get(row.id) ?? null)),
    );
    const withBookings = items.map((item) => ({ ...item, booking: scanned.bookingsById.get(item.id) ?? null }));
    res.json({
      items: await attachContactSummaries(tenantId, scanned.rows, withBookings),
      total,
      hiddenBookedCount: scanned.hiddenBookedCount,
      bookingSummary,
    });
    return;
  }

  const [total, rows] = await Promise.all([
    prisma.orderFollowup.count({ where }),
    prisma.orderFollowup.findMany({
      where,
      include: FOLLOWUP_INCLUDE,
      orderBy: [{ createdAt: 'desc' }],
      take,
      skip,
    }),
  ]);
  const marks = await loadOpenHotMarksForFollowups(prisma, {
    tenantId,
    userId: user.userId,
    followupIds: rows.map((row) => row.id),
  });
  const items = await attachOtherBrands(
    prisma,
    tenantId,
    rows,
    rows.map((row) => serializeFollowupWithHotMark(row, marks.get(row.id) ?? null)),
  );
  const withBookings = await attachPageBookings(tenantId, items, rows);
  res.json({
    items: await attachContactSummaries(tenantId, rows, withBookings),
    hiddenBookedCount: 0,
    total,
    bookingSummary,
  });
});

router.get('/hot-summary', async (req, res) => {
  const user = (req as unknown as { user: AuthPayload }).user;
  const tenantId = getTenantIdFromAuth(user);
  if (!tenantId) {
    res.status(403).json({ error: '테넌트 업무 세션이 필요합니다.' });
    return;
  }
  res.json(await hotMarkSummary(prisma, { tenantId, userId: user.userId }));
});

async function findFollowupForHotMark(tenantId: string, followupId: string) {
  return prisma.orderFollowup.findFirst({
    where: { id: followupId, tenantId },
    select: { id: true },
  });
}

router.put('/:id/hot-mark', async (req, res) => {
  const user = (req as unknown as { user: AuthPayload }).user;
  const tenantId = getTenantIdFromAuth(user);
  if (!tenantId) {
    res.status(403).json({ error: '테넌트 업무 세션이 필요합니다.' });
    return;
  }
  const followup = await findFollowupForHotMark(tenantId, req.params.id);
  if (!followup) {
    res.status(404).json({ error: '항목을 찾을 수 없습니다.' });
    return;
  }
  // 이유는 안 골라도 된다 — 비어 있으면 NONE 으로 둔다(알 수 없는 값만 막는다)
  const reasonRaw = typeof req.body?.reason === 'string' ? req.body.reason.trim() : '';
  const reason = reasonRaw ? parseHotMarkReason(reasonRaw) : 'NONE';
  if (!reason) {
    res.status(400).json({ error: '가망 이유를 다시 선택해 주세요.' });
    return;
  }
  const memoRaw = typeof req.body?.memo === 'string' ? req.body.memo.trim() : '';
  const memo = memoRaw ? memoRaw.slice(0, 2000) : null;
  const nextContactAt = parseNextContact(req.body?.nextContactAt);
  if (req.body?.nextContactAt != null && req.body.nextContactAt !== '' && nextContactAt === undefined) {
    res.status(400).json({ error: '다음 연락 시각이 올바르지 않습니다.' });
    return;
  }
  const mark = await prisma.orderFollowupHotMark.upsert({
    where: { followupId_userId: { followupId: followup.id, userId: user.userId } },
    create: {
      tenantId,
      followupId: followup.id,
      userId: user.userId,
      reason,
      memo,
      nextContactAt: nextContactAt ?? null,
    },
    update: {
      reason,
      memo,
      nextContactAt: nextContactAt === undefined ? undefined : nextContactAt,
      outcome: null,
      closedAt: null,
    },
  });
  res.json({ myHotMark: { reason: mark.reason, memo: mark.memo, nextContactAt: mark.nextContactAt?.toISOString() ?? null, contactTries: mark.contactTries } });
});

router.delete('/:id/hot-mark', async (req, res) => {
  const user = (req as unknown as { user: AuthPayload }).user;
  const tenantId = getTenantIdFromAuth(user);
  if (!tenantId) {
    res.status(403).json({ error: '테넌트 업무 세션이 필요합니다.' });
    return;
  }
  const followup = await findFollowupForHotMark(tenantId, req.params.id);
  if (!followup) {
    res.status(404).json({ error: '항목을 찾을 수 없습니다.' });
    return;
  }
  await prisma.orderFollowupHotMark.deleteMany({
    where: { tenantId, followupId: followup.id, userId: user.userId },
  });
  res.json({ ok: true });
});

router.post('/:id/hot-mark/result', async (req, res) => {
  const user = (req as unknown as { user: AuthPayload }).user;
  const tenantId = getTenantIdFromAuth(user);
  if (!tenantId) {
    res.status(403).json({ error: '테넌트 업무 세션이 필요합니다.' });
    return;
  }
  const result = parseHotMarkResult(req.body?.result);
  if (!result) {
    res.status(400).json({ error: '결과를 선택해 주세요.' });
    return;
  }
  const followup = await findFollowupForHotMark(tenantId, req.params.id);
  if (!followup) {
    res.status(404).json({ error: '항목을 찾을 수 없습니다.' });
    return;
  }
  const current = await prisma.orderFollowupHotMark.findFirst({
    where: { tenantId, followupId: followup.id, userId: user.userId },
  });
  if (!current || current.outcome) {
    res.status(404).json({ error: '진행 중인 내 가망 표시가 없습니다.' });
    return;
  }
  if (result === 'BOOKED' || result === 'DROPPED') {
    const mark = await prisma.orderFollowupHotMark.update({
      where: { id: current.id },
      data: { outcome: result, closedAt: new Date() },
    });
    res.json({ myHotMark: null, outcome: mark.outcome });
    return;
  }
  const given = parseNextContact(req.body?.nextContactAt);
  if (req.body?.nextContactAt != null && req.body.nextContactAt !== '' && given === undefined) {
    res.status(400).json({ error: '다음 연락 시각이 올바르지 않습니다.' });
    return;
  }
  const nextContactAt = given ?? plusOneDaySameClock(current.nextContactAt ?? new Date());
  const mark = await prisma.orderFollowupHotMark.update({
    where: { id: current.id },
    data: { contactTries: { increment: 1 }, nextContactAt },
  });
  res.json({
    myHotMark: {
      reason: mark.reason,
      memo: mark.memo,
      nextContactAt: mark.nextContactAt?.toISOString() ?? null,
      contactTries: mark.contactTries,
    },
  });
});

function normalizeFollowupCallNotePhone(raw: string): string {
  return raw.replace(/\D/g, '').slice(0, 20);
}

/** 부재·보류 — 연락처 기준 CRM 통화 메모 이력(테넌트 전체, 조회 전용) */
router.get('/call-notes', async (req, res) => {
  const user = (req as unknown as { user: AuthPayload }).user;
  const tenantId = getTenantIdFromAuth(user);
  if (!tenantId) {
    res.status(403).json({ error: '테넌트 업무 세션이 필요합니다.' });
    return;
  }
  const phone = normalizeFollowupCallNotePhone(typeof req.query.phone === 'string' ? req.query.phone : '');
  const phone2Raw = typeof req.query.phone2 === 'string' ? req.query.phone2 : '';
  const phone2 = phone2Raw.trim() ? normalizeFollowupCallNotePhone(phone2Raw) : '';
  const phones = [...new Set([phone, phone2].filter((p) => p.length >= 4))];
  if (phones.length === 0) {
    res.status(400).json({ error: '전화번호(4자 이상)가 필요합니다.' });
    return;
  }
  const limitRaw = typeof req.query.limit === 'string' ? Number(req.query.limit) : 50;
  const limit = Number.isFinite(limitRaw) ? Math.min(100, Math.max(1, Math.floor(limitRaw))) : 50;
  const rows = await prisma.telecrmCallNote.findMany({
    where: {
      tenantId,
      phone: phones.length === 1 ? phones[0]! : { in: phones },
    },
    orderBy: { createdAt: 'desc' },
    take: limit,
    select: {
      id: true,
      phone: true,
      body: true,
      inquiryId: true,
      createdAt: true,
      user: { select: { id: true, name: true, email: true, role: true } },
    },
  });
  res.json({
    items: rows.map((r) => ({
      id: r.id,
      phone: r.phone,
      body: r.body,
      inquiryId: r.inquiryId,
      createdAt: r.createdAt.toISOString(),
      author: r.user,
    })),
  });
});

router.post('/similar', async (req, res) => {
  const user = (req as unknown as { user: AuthPayload }).user;
  const tenantId = getTenantIdFromAuth(user);
  if (!tenantId) {
    res.status(403).json({ error: '테넌트 업무 세션이 필요합니다.' });
    return;
  }
  const body = (req.body ?? {}) as Record<string, unknown>;
  let operatingCompanyId: string;
  try {
    const isStaffAdmin = await userHasStaffAdminAccess(user);
    const brandInput = readCrmWorkBrandInput({}, body);
    operatingCompanyId = await resolveCrmWorkOperatingCompanyId({
      tenantId,
      userId: user.userId,
      userRole: user.role as UserRole,
      isStaffAdmin,
      ...brandInput,
    });
  } catch (e) {
    const mapped = mapOperatingCompanyResolveError(e);
    if (mapped) {
      res.status(mapped.status).json({ error: mapped.message });
      return;
    }
    throw e;
  }
  const items = await listSimilarFollowups(prisma, {
    tenantId,
    operatingCompanyId,
    customerName: typeof body.customerName === 'string' ? body.customerName : '',
    nickname: typeof body.nickname === 'string' ? body.nickname : null,
    leadSource: typeof body.leadSource === 'string' ? body.leadSource : null,
    customerPhone: typeof body.customerPhone === 'string' ? body.customerPhone : '',
    customerPhone2: typeof body.customerPhone2 === 'string' ? body.customerPhone2 : null,
  });
  res.json({ items });
});

/**
 * 부재·보류에 저장하기 전 — 이 고객이 이미 서비스 접수(발주서 작성·예약 등)에 있는지.
 * 부재·보류 자동 정리와 같은 맞추기 규칙(전화·이름·주소·건물·구조·희망일)을 쓴다. 저장은 하지 않는다.
 */
router.post('/booking-check', async (req, res) => {
  const user = (req as unknown as { user: AuthPayload }).user;
  const tenantId = getTenantIdFromAuth(user);
  if (!tenantId) {
    res.status(403).json({ error: '테넌트 업무 세션이 필요합니다.' });
    return;
  }
  const body = (req.body ?? {}) as Record<string, unknown>;
  let operatingCompanyId: string;
  try {
    const isStaffAdmin = await userHasStaffAdminAccess(user);
    const brandInput = readCrmWorkBrandInput({}, body);
    operatingCompanyId = await resolveCrmWorkOperatingCompanyId({
      tenantId,
      userId: user.userId,
      userRole: user.role as UserRole,
      isStaffAdmin,
      ...brandInput,
    });
  } catch (e) {
    const mapped = mapOperatingCompanyResolveError(e);
    if (mapped) {
      res.status(mapped.status).json({ error: mapped.message });
      return;
    }
    throw e;
  }
  const text = (key: string, max = 200): string | null => {
    const v = body[key];
    return typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null;
  };
  const count = (key: string): number | null => {
    const v = body[key];
    const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() ? Number(v) : NaN;
    return Number.isFinite(n) && n >= 0 && n <= 9999 ? n : null;
  };
  // 같은 숨고 채팅방 / 미소 고객으로 저장했던 건이 이미 접수에 묶여 있으면(발주서 발급 등) 그 접수를 근거로 삼는다
  const checkChatKey = typeof body.chatKey === 'string' ? body.chatKey.trim() : '';
  let chatLinkedInquiryId: string | null = null;
  if (/^(sg|miso):\d{3,20}$/.test(checkChatKey)) {
    const linkedRows = await prisma.orderFollowup.findMany({
      where: { tenantId, operatingCompanyId, chatKey: checkChatKey, inquiryId: { not: null } },
      orderBy: { updatedAt: 'desc' },
      select: { inquiryId: true, nickname: true, customerName: true },
      take: 10,
    });
    // 방 번호가 같아도 이름(닉네임·고객명)이 같은 기록만 같은 고객으로 본다(미소는 고객번호가 곧 고객)
    const askNames = [typeof body.nickname === 'string' ? body.nickname : '', typeof body.customerName === 'string' ? body.customerName : ''];
    const linked = checkChatKey.startsWith('miso:')
      ? linkedRows[0]
      : linkedRows.find((r) => askNames.some((n) => soomgoRoomNameMatches(n, [r.nickname, r.customerName])));
    chatLinkedInquiryId = linked?.inquiryId ?? null;
  }
  const input = followupMatchInput({
    inquiryId: chatLinkedInquiryId,
    operatingCompanyId,
    customerName: text('customerName', 100),
    nickname: text('nickname', 100),
    customerPhone: text('customerPhone', 40),
    customerPhone2: text('customerPhone2', 40),
    address: text('address', 300),
    memo: text('memo', 2000),
    areaPyeong: count('areaPyeong'),
    roomCount: count('roomCount'),
    bathroomCount: count('bathroomCount'),
    isOneRoom: typeof body.isOneRoom === 'boolean' ? body.isOneRoom : null,
    preferredMoveInCleaningDate: text('preferredMoveInCleaningDate', 10),
    status: 'ABSENT',
    createdAt: new Date(),
    leadSource: text('leadSource', 60),
  });
  if (!input.customerName && !input.nickname && !input.customerPhone && !input.customerPhone2) {
    res.json({ booking: null });
    return;
  }
  const found = await bookingsForFollowups(prisma, tenantId, [input]);
  res.json({ booking: found.get(0) ?? null });
});

router.get('/duplicates', async (req, res) => {
  const user = (req as unknown as { user: AuthPayload }).user;
  const tenantId = getTenantIdFromAuth(user);
  if (!tenantId) {
    res.status(403).json({ error: '테넌트 업무 세션이 필요합니다.' });
    return;
  }
  if (!(await userHasStaffAdminAccess(user))) {
    res.status(403).json({ error: '중복 목록은 관리자만 볼 수 있어요.' });
    return;
  }
  const operatingCompanyId = typeof req.query.operatingCompanyId === 'string' ? req.query.operatingCompanyId.trim() : '';
  if (!operatingCompanyId) {
    res.status(400).json({ error: '브랜드를 선택해 주세요.' });
    return;
  }
  const parsedLimit = Number.parseInt(String(req.query.limit ?? '20'), 10);
  const parsedOffset = Number.parseInt(String(req.query.offset ?? '0'), 10);
  const limit = Number.isFinite(parsedLimit) ? Math.min(50, Math.max(1, parsedLimit)) : 20;
  const offset = Number.isFinite(parsedOffset) ? Math.max(0, parsedOffset) : 0;
  const page = await listDuplicateFollowupGroups(prisma, { tenantId, operatingCompanyId, limit, offset });
  res.json(page);
});

router.post('/merge', async (req, res) => {
  const user = (req as unknown as { user: AuthPayload }).user;
  const tenantId = getTenantIdFromAuth(user);
  if (!tenantId) {
    res.status(403).json({ error: '테넌트 업무 세션이 필요합니다.' });
    return;
  }
  if (!(await userHasStaffAdminAccess(user))) {
    res.status(403).json({ error: '중복을 합치는 것은 관리자만 할 수 있어요.' });
    return;
  }
  const body = (req.body ?? {}) as { keepId?: unknown; mergeIds?: unknown };
  const keepId = typeof body.keepId === 'string' ? body.keepId.trim() : '';
  const mergeIds = Array.isArray(body.mergeIds)
    ? body.mergeIds.filter((id): id is string => typeof id === 'string' && id.trim() !== '' && id !== keepId)
    : [];
  if (!keepId || mergeIds.length === 0) {
    res.status(400).json({ error: '남길 건과 합칠 건을 모두 지정해 주세요.' });
    return;
  }
  try {
    const id = await mergeFollowupsForAdmin(prisma, { tenantId, actorId: user.userId, keepId, mergeIds });
    const full = await prisma.orderFollowup.findUniqueOrThrow({ where: { id }, include: FOLLOWUP_INCLUDE });
    res.json({ item: serializeFollowup(full), mergedIds: mergeIds });
  } catch (e) {
    res.status(400).json({ error: e instanceof Error ? e.message : '합치지 못했어요.' });
  }
});

router.get('/:id', async (req, res) => {
  const user = (req as unknown as { user: AuthPayload }).user;
  const tenantId = getTenantIdFromAuth(user);
  if (!tenantId) {
    res.status(403).json({ error: '테넌트 업무 세션이 필요합니다.' });
    return;
  }
  const { id } = req.params;
  const row = await prisma.orderFollowup.findFirst({
    where: { id, tenantId },
    include: FOLLOWUP_INCLUDE,
  });
  if (!row) {
    res.status(404).json({ error: '항목을 찾을 수 없습니다.' });
    return;
  }
  const marks = await loadOpenHotMarksForFollowups(prisma, {
    tenantId,
    userId: user.userId,
    followupIds: [row.id],
  });
  const [item] = await attachOtherBrands(
    prisma,
    tenantId,
    [row],
    [serializeFollowupWithHotMark(row, marks.get(row.id) ?? null)],
  );
  const bookings = await bookingsForFollowups(prisma, tenantId, [followupMatchInput(row)]);
  res.json({ item: { ...item, booking: bookings.get(0) ?? null } });
});

router.get('/:id/contact-history', async (req, res) => {
  const user = (req as unknown as { user: AuthPayload }).user;
  const tenantId = getTenantIdFromAuth(user);
  if (!tenantId) {
    res.status(403).json({ error: '테넌트 업무 세션이 필요합니다.' });
    return;
  }
  const { id } = req.params;
  const history = await contactHistoryForFollowup(tenantId, id);
  if (!history) {
    res.status(404).json({ error: '항목을 찾을 수 없습니다.' });
    return;
  }
  res.json(history);
});

router.get('/:id/logs', async (req, res) => {
  const user = (req as unknown as { user: AuthPayload }).user;
  const tenantId = getTenantIdFromAuth(user);
  if (!tenantId) {
    res.status(403).json({ error: '테넌트 업무 세션이 필요합니다.' });
    return;
  }
  const { id } = req.params;
  const exists = await prisma.orderFollowup.findFirst({ where: { id, tenantId }, select: { id: true } });
  if (!exists) {
    res.status(404).json({ error: '항목을 찾을 수 없습니다.' });
    return;
  }
  const logs = await prisma.orderFollowupLog.findMany({
    where: { followupId: id },
    include: { actor: { select: { id: true, name: true, email: true, role: true } } },
    orderBy: { createdAt: 'desc' },
    take: 200,
  });
  res.json({ items: logs.map(serializeLog) });
});

router.post('/', async (req, res) => {
  const user = (req as unknown as { user: AuthPayload }).user;
  const tenantId = getTenantIdFromAuth(user);
  if (!tenantId) {
    res.status(403).json({ error: '테넌트 업무 세션이 필요합니다.' });
    return;
  }
  const body = req.body as Record<string, unknown>;
  const customerName = typeof body.customerName === 'string' ? body.customerName.trim() : '';
  const nickname = typeof body.nickname === 'string' ? body.nickname.trim() || null : null;
  const customerPhone = typeof body.customerPhone === 'string' ? body.customerPhone.trim() : '';
  const customerPhone2 =
    typeof body.customerPhone2 === 'string'
      ? body.customerPhone2.trim() || null
      : body.customerPhone2 === null
        ? null
        : undefined;
  if (!customerName) {
    res.status(400).json({ error: '고객명은 필수입니다.' });
    return;
  }
  const requestedStatus = parseStatus(body.status) ?? 'ABSENT';
  /** 전화번호가 하나도 없으면 「요청」「부재」로 골라도 「채팅」으로 저장 — 목록에서 채팅 고객이 구분되게 */
  const createNoPhone = `${customerPhone}${customerPhone2 ?? ''}`.replace(/\D/g, '').length < 4;
  const status =
    createNoPhone && (requestedStatus === 'REQUESTED' || requestedStatus === 'ABSENT') ? 'CHAT' : requestedStatus;
  const memo = typeof body.memo === 'string' ? body.memo.trim() || null : null;
  const nextContactAt = parseNextContact(body.nextContactAt);
  const goldDb = typeof body.goldDb === 'boolean' ? body.goldDb : false;
  let resolvedLeadSource: string | null = null;
  const strictLeadSource =
    body.strictLeadSource === true || body.strictLeadSource === 'true';
  if (strictLeadSource || (typeof body.leadSource === 'string' && body.leadSource.trim())) {
    try {
      resolvedLeadSource = await assertActiveLeadSourceLabel(prisma, tenantId, body.leadSource);
    } catch (e) {
      const mapped = mapLeadSourceValidationError(e);
      if (mapped) {
        res.status(mapped.status).json({ error: mapped.message });
        return;
      }
      throw e;
    }
  } else if (strictLeadSource) {
    res.status(400).json({ error: '유입 경로를 선택해 주세요.' });
    return;
  }
  let preferredMoveInCleaningDate: string | null | undefined = undefined;
  if (Object.prototype.hasOwnProperty.call(body, 'preferredMoveInCleaningDate')) {
    const parsed = parsePreferredMoveInCleaningDate(body.preferredMoveInCleaningDate);
    if (parsed === 'INVALID') {
      res.status(400).json({ error: '입주청소 희망 날짜는 YYYY-MM-DD 형식의 유효한 날짜여야 합니다.' });
      return;
    }
    preferredMoveInCleaningDate = parsed;
  }
  const intakeExtras = parseFollowupIntakeExtrasFromBody(body);
  const intakeExtrasData = followupIntakeExtrasToPrismaData(intakeExtras);
  let connectInquiryId: string | undefined;
  if (typeof body.inquiryId === 'string' && body.inquiryId.trim()) {
    const iid = body.inquiryId.trim();
    const exists = await prisma.inquiry.findUnique({ where: { id: iid }, select: { id: true } });
    if (!exists) {
      res.status(400).json({ error: '접수를 찾을 수 없습니다.' });
      return;
    }
    const ok = await canAdminOrMarketerViewInquiry(user, iid);
    if (!ok) {
      res.status(403).json({ error: '해당 접수에 부재현황을 연결할 권한이 없습니다.' });
      return;
    }
    connectInquiryId = iid;
  }
  try {
  let operatingCompanyId: string;
  try {
    const isStaffAdmin = await userHasStaffAdminAccess(user);
    const brandInput = readCrmWorkBrandInput({}, body);
    operatingCompanyId = await resolveCrmWorkOperatingCompanyId({
      tenantId,
      userId: user.userId,
      userRole: user.role as UserRole,
      isStaffAdmin,
      ...brandInput,
    });
  } catch (e) {
    const mapped = mapOperatingCompanyResolveError(e);
    if (mapped) {
      res.status(mapped.status).json({ error: mapped.message });
      return;
    }
    throw e;
  }

  /**
   * targetFollowupId 가 있으면 그 행에 덮어쓴다.
   * 없으면 같은 접수, 또는 연락처가 겹치는 열린 부재현황에 합친다.
   */
  const targetFollowupId = typeof body.targetFollowupId === 'string' ? body.targetFollowupId.trim() : '';
  const chatKeyRaw = typeof body.chatKey === 'string' ? body.chatKey.trim() : '';
  const chatKey = /^(sg|miso):\d{3,20}$/.test(chatKeyRaw) ? chatKeyRaw : '';
  let targetReplace = false;
  let existing: FollowupWithRelations | null = null;
  if (targetFollowupId) {
    const target = await prisma.orderFollowup.findFirst({
      where: { id: targetFollowupId, tenantId },
      include: FOLLOWUP_INCLUDE,
    });
    const reject = targetFollowupRejectReason(target, operatingCompanyId);
    if (reject) {
      res.status(400).json({ error: reject });
      return;
    }
    existing = target;
    targetReplace = true;
  }
  if (!existing && connectInquiryId) {
    existing = await prisma.orderFollowup.findFirst({
      where: { tenantId, inquiryId: connectInquiryId },
      include: FOLLOWUP_INCLUDE,
      orderBy: { updatedAt: 'desc' },
    });
  }
  /** 같은 숨고 채팅방 / 미소 고객으로 저장해 둔 진행 중인 건이 있으면 그 건에 합친다(이름·번호가 바뀌었어도 같은 고객) */
  if (!existing && chatKey) {
    const sameChatRows = await prisma.orderFollowup.findMany({
      where: { tenantId, operatingCompanyId, chatKey, status: { in: [...OPEN_FOLLOWUP_MERGE_STATUSES] } },
      include: FOLLOWUP_INCLUDE,
      orderBy: { updatedAt: 'desc' },
      take: 10,
    });
    // 숨고는 「방 번호 + 이름」이 같아야 같은 고객 — 방 번호가 남의 기록에 잘못 붙어 있어도 그 기록에 합치지 않는다
    const sameChat = chatKey.startsWith('miso:')
      ? (sameChatRows[0] ?? null)
      : (sameChatRows.find((r) => [nickname, customerName].some((n) => soomgoRoomNameMatches(n, [r.nickname, r.customerName]))) ?? null);
    // 양쪽에 실제 번호(안심번호 제외)가 다 있는데 서로 다르면 다른 고객으로 본다
    const realTails = (phones: (string | null | undefined)[]) =>
      phones
        .map((p) => (p ?? '').replace(/\D/g, ''))
        .filter((d) => d.length >= 8 && !d.startsWith('0504'))
        .map((d) => d.slice(-8));
    if (sameChat) {
      const before = realTails([sameChat.customerPhone, sameChat.customerPhone2]);
      const now = realTails([customerPhone, customerPhone2 ?? null]);
      if (before.length === 0 || now.length === 0 || before.some((t) => now.includes(t))) existing = sameChat;
    }
  }
  if (!existing) {
    existing = await findOpenFollowupForPhones(prisma, {
      tenantId,
      operatingCompanyId,
      customerPhone,
      customerPhone2: customerPhone2 ?? null,
      statuses: OPEN_FOLLOWUP_MERGE_STATUSES,
    });
  }
  /** 「상담완료」로 정리한 고객은 다시 저장하지 않는다(번호가 같거나, 번호 없는 채팅 고객은 닉네임이 같으면) */
  if (!existing && status !== 'CONSULT_DONE') {
    const done = await findConsultDoneFollowup(tenantId, {
      customerPhone,
      customerPhone2: customerPhone2 ?? null,
      nickname: nickname ?? null,
    });
    if (done) {
      res.status(409).json({
        error: `「상담완료」로 정리한 고객이라 다시 저장하지 않았어요.${done.customerName ? ` (${done.customerName})` : ''} 다시 상담하려면 부재·보류에서 상태를 바꿔 주세요.`,
        code: 'CONSULT_DONE',
        followupId: done.id,
      });
      return;
    }
  }
  if (!connectInquiryId && existing?.inquiryId && (status === 'DEPOSIT_PENDING' || status === 'RESERVED')) {
    connectInquiryId = existing.inquiryId;
  }
  if (!connectInquiryId && (status === 'DEPOSIT_PENDING' || status === 'RESERVED')) {
    connectInquiryId = await createInquiryForDepositFlow({
      actorId: user.userId,
      customerName,
      nickname,
      customerPhone,
      customerPhone2: customerPhone2 ?? null,
      memo,
      followupStatus: status,
    });
  }

  {
    if (existing) {
      const mergedPhones = targetReplace
        ? replacePhonesForTargetSave({
            prevPhone: existing.customerPhone,
            prevPhone2: existing.customerPhone2,
            nextPhone: customerPhone,
            nextPhone2: customerPhone2 ?? null,
          })
        : mergeCustomerPhones({
            prevPhone: existing.customerPhone,
            prevPhone2: existing.customerPhone2,
            nextPhone: customerPhone,
            nextPhone2: customerPhone2 ?? null,
          });
      const mergedMemo = mergeFollowupMemo(existing.memo, memo);
      /** 합칠 때 상태는 내리지 않는다 (요청·부재·보류 < 예약금 대기 < 입금 완료 < 처리 완료) */
      const mergedStatus =
        followupStatusRank(status) < followupStatusRank(existing.status) ? existing.status : status;
      const updateData: import('@prisma/client').Prisma.OrderFollowupUpdateInput = {
        customerName,
        nickname,
        customerPhone: mergedPhones.customerPhone || customerPhone,
        customerPhone2: mergedPhones.customerPhone2,
        status: mergedStatus,
        goldDb: goldDb || existing.goldDb,
        memo: mergedMemo,
        ...(mergedStatus === 'RESERVED' && !existing.depositReceivedAt ? { depositReceivedAt: new Date() } : {}),
        nextContactAt: nextContactAt === undefined ? undefined : nextContactAt,
        handledBy: { connect: { id: user.userId } },
        ...(resolvedLeadSource != null ? { leadSource: resolvedLeadSource } : {}),
        ...(preferredMoveInCleaningDate !== undefined ? { preferredMoveInCleaningDate } : {}),
        ...intakeExtrasData,
        ...(chatKey && !existing.chatKey ? { chatKey } : {}),
        ...(connectInquiryId && !existing.inquiryId ? { inquiry: { connect: { id: connectInquiryId } } } : {}),
      };

      await prisma.orderFollowup.update({
        where: { id: existing.id },
        data: updateData,
      });

      if (existing.status !== mergedStatus) {
        await appendFollowupLog(prisma, {
          followupId: existing.id,
          actorId: user.userId,
          action: 'STATUS',
          detail: JSON.stringify({ from: existing.status, to: mergedStatus }),
        });
      }
      if ((existing.memo ?? null) !== (mergedMemo ?? null)) {
        await appendFollowupLog(prisma, {
          followupId: existing.id,
          actorId: user.userId,
          action: 'MEMO',
          detail: memo ?? mergedMemo ?? null,
        });
      }
      await appendFollowupLog(prisma, {
        followupId: existing.id,
        actorId: user.userId,
        action: 'UPSERT',
        detail: JSON.stringify({
          source: targetReplace ? 'create_target' : 'create_dedup',
          customerName,
          nickname,
          customerPhone: mergedPhones.customerPhone || customerPhone,
          customerPhone2: mergedPhones.customerPhone2,
          status: mergedStatus,
          ...(mergedStatus !== status ? { requestedStatus: status } : {}),
          goldDb,
          ...(connectInquiryId ? { inquiryId: connectInquiryId } : {}),
          ...(preferredMoveInCleaningDate !== undefined
            ? { preferredMoveInCleaningDate: preferredMoveInCleaningDate ?? null }
            : {}),
          ...intakeExtras,
        }),
      });

      const full = await prisma.orderFollowup.findUniqueOrThrow({
        where: { id: existing.id },
        include: FOLLOWUP_INCLUDE,
      });
      const linkedInquiryId = full.inquiryId;
      if (linkedInquiryId) {
        if (mergedStatus === 'DEPOSIT_PENDING') {
          await syncInquiryWhenFollowupDepositPending(linkedInquiryId, tenantId);
        } else if (mergedStatus === 'RESERVED') {
          await syncInquiryWhenFollowupDepositComplete(linkedInquiryId, tenantId);
        }
      }
      await relinkSafeNumberRecords(prisma, {
        tenantId,
        operatingCompanyId,
        customerPhone: full.customerPhone,
        customerPhone2: full.customerPhone2,
        actorUserId: user.userId,
        excludeFollowupId: full.id,
      });
      const prior = followupExistingSaveSummary(existing);
      const savedBookings = await bookingsForFollowups(prisma, tenantId, [followupMatchInput(full)]);
      res.json({
        item: serializeFollowup(full),
        booking: savedBookings.get(0) ?? null,
        deduped: true,
        registeredAt: prior.registeredAt,
        handlerName: prior.handlerName,
      });
      return;
    }
  }

  const row = await prisma.orderFollowup.create({
    data: {
      tenantId,
      operatingCompanyId,
      customerName,
      nickname,
      customerPhone,
      ...(customerPhone2 !== undefined ? { customerPhone2 } : {}),
      status,
      goldDb,
      memo,
      nextContactAt: nextContactAt === undefined ? null : nextContactAt,
      createdById: user.userId,
      handledById: user.userId,
      depositReceivedAt: status === 'RESERVED' ? new Date() : null,
      ...(resolvedLeadSource != null ? { leadSource: resolvedLeadSource } : {}),
      ...(preferredMoveInCleaningDate !== undefined
        ? { preferredMoveInCleaningDate }
        : {}),
      ...intakeExtrasData,
      ...(chatKey ? { chatKey } : {}),
      ...(connectInquiryId ? { inquiryId: connectInquiryId } : {}),
    },
    include: FOLLOWUP_INCLUDE,
  });
  await appendFollowupLog(prisma, {
    followupId: row.id,
    actorId: user.userId,
    action: 'CREATE',
    detail: JSON.stringify({
      status,
      customerName,
      nickname,
      customerPhone,
      ...(resolvedLeadSource ? { leadSource: resolvedLeadSource } : {}),
      ...(connectInquiryId ? { inquiryId: connectInquiryId } : {}),
      ...(preferredMoveInCleaningDate !== undefined
        ? { preferredMoveInCleaningDate: preferredMoveInCleaningDate ?? null }
        : {}),
      ...intakeExtras,
    }),
  });
  const full = await prisma.orderFollowup.findUniqueOrThrow({
    where: { id: row.id },
    include: FOLLOWUP_INCLUDE,
  });
  if (connectInquiryId) {
    if (status === 'DEPOSIT_PENDING') {
      await syncInquiryWhenFollowupDepositPending(connectInquiryId, tenantId);
    } else if (status === 'RESERVED') {
      await syncInquiryWhenFollowupDepositComplete(connectInquiryId, tenantId);
    }
  }
  await relinkSafeNumberRecords(prisma, {
    tenantId,
    operatingCompanyId,
    customerPhone: full.customerPhone,
    customerPhone2: full.customerPhone2,
    actorUserId: user.userId,
    excludeFollowupId: full.id,
  });
  const createdBookings = await bookingsForFollowups(prisma, tenantId, [followupMatchInput(full)]);
  res.status(201).json({ item: serializeFollowup(full), booking: createdBookings.get(0) ?? null });
  } catch (e) {
    const coinErr = mapTenantCoinError(e);
    if (coinErr) {
      res.status(coinErr.status).json({ error: coinErr.message });
      return;
    }
    throw e;
  }
});

router.patch('/:id', async (req, res) => {
  const user = (req as unknown as { user: AuthPayload }).user;
  const tenantId = getTenantIdFromAuth(user);
  if (!tenantId) {
    res.status(403).json({ error: '테넌트 업무 세션이 필요합니다.' });
    return;
  }
  const { id } = req.params;
  const body = req.body as Record<string, unknown>;
  const prev = await prisma.orderFollowup.findFirst({ where: { id, tenantId } });
  if (!prev) {
    res.status(404).json({ error: '항목을 찾을 수 없습니다.' });
    return;
  }

  try {

  const data: import('@prisma/client').Prisma.OrderFollowupUpdateInput = {
    handledBy: { connect: { id: user.userId } },
  };

  if (typeof body.customerPhone === 'string') {
    const next = body.customerPhone.trim();
    if (next !== prev.customerPhone) {
      data.customerPhone = next;
      await appendFollowupLog(prisma, {
        followupId: id,
        actorId: user.userId,
        action: 'CUSTOMER_PHONE',
        detail: JSON.stringify({ from: prev.customerPhone, to: next }),
      });
    }
  }

  if ('customerPhone2' in body) {
    const raw = body.customerPhone2;
    const next =
      raw === null || raw === ''
        ? null
        : typeof raw === 'string'
          ? raw.trim() || null
          : undefined;
    if (next !== undefined && next !== (prev.customerPhone2 ?? null)) {
      data.customerPhone2 = next;
    }
  }

  if ('inquiryId' in body) {
    const raw = body.inquiryId;
    if (raw === null || raw === '') {
      if (prev.inquiryId != null) {
        data.inquiry = { disconnect: true };
        await appendFollowupLog(prisma, {
          followupId: id,
          actorId: user.userId,
          action: 'INQUIRY_LINK',
          detail: JSON.stringify({ from: prev.inquiryId, to: null }),
        });
      }
    } else if (typeof raw === 'string') {
      const iid = raw.trim();
      if (!iid) {
        if (prev.inquiryId != null) {
          data.inquiry = { disconnect: true };
          await appendFollowupLog(prisma, {
            followupId: id,
            actorId: user.userId,
            action: 'INQUIRY_LINK',
            detail: JSON.stringify({ from: prev.inquiryId, to: null }),
          });
        }
      } else if (iid !== prev.inquiryId) {
        const exists = await prisma.inquiry.findUnique({ where: { id: iid }, select: { id: true } });
        if (!exists) {
          res.status(400).json({ error: '접수를 찾을 수 없습니다.' });
          return;
        }
        const ok = await canAdminOrMarketerViewInquiry(user, iid);
        if (!ok) {
          res.status(403).json({ error: '해당 접수에 부재현황을 연결할 권한이 없습니다.' });
          return;
        }
        data.inquiry = { connect: { id: iid } };
        await appendFollowupLog(prisma, {
          followupId: id,
          actorId: user.userId,
          action: 'INQUIRY_LINK',
          detail: JSON.stringify({ from: prev.inquiryId ?? null, to: iid }),
        });
      }
    }
  }

  if (typeof body.customerName === 'string') {
    const next = body.customerName.trim();
    if (!next) {
      res.status(400).json({ error: '고객명은 비워둘 수 없습니다.' });
      return;
    }
    if (next !== prev.customerName) {
      data.customerName = next;
      await appendFollowupLog(prisma, {
        followupId: id,
        actorId: user.userId,
        action: 'CUSTOMER_NAME',
        detail: JSON.stringify({ from: prev.customerName, to: next }),
      });
    }
  }

  if (body.nickname === null || typeof body.nickname === 'string') {
    const nextNickname =
      typeof body.nickname === 'string' ? body.nickname.trim() || null : null;
    const prevNickname = prev.nickname ?? null;
    if (nextNickname !== prevNickname) {
      data.nickname = nextNickname;
      await appendFollowupLog(prisma, {
        followupId: id,
        actorId: user.userId,
        action: 'NICKNAME',
        detail: JSON.stringify({ from: prevNickname, to: nextNickname }),
      });
    }
  }

  if (typeof body.memo === 'string') {
    const m = body.memo.trim();
    data.memo = m || null;
    await appendFollowupLog(prisma, {
      followupId: id,
      actorId: user.userId,
      action: 'MEMO',
      detail: m || null,
    });
  }

  const nc = parseNextContact(body.nextContactAt);
  if (nc !== undefined) {
    data.nextContactAt = nc;
    await appendFollowupLog(prisma, {
      followupId: id,
      actorId: user.userId,
      action: 'NEXT_CONTACT',
      detail: nc ? nc.toISOString() : null,
    });
  }

  if (Object.prototype.hasOwnProperty.call(body, 'preferredMoveInCleaningDate')) {
    const p = parsePreferredMoveInCleaningDate(body.preferredMoveInCleaningDate);
    if (p === 'INVALID') {
      res.status(400).json({ error: '입주청소 희망 날짜는 YYYY-MM-DD 형식의 유효한 날짜여야 합니다.' });
      return;
    }
    const prevP = prev.preferredMoveInCleaningDate ?? null;
    if (p !== prevP) {
      data.preferredMoveInCleaningDate = p;
      await appendFollowupLog(prisma, {
        followupId: id,
        actorId: user.userId,
        action: 'PREFERRED_MOVE_IN_CLEANING_DATE',
        detail: JSON.stringify({ from: prevP, to: p }),
      });
    }
  }

  const patchIntakeExtras = parseFollowupIntakeExtrasFromBody(body);
  const patchIntakeData = followupIntakeExtrasToPrismaData(patchIntakeExtras);
  for (const [key, val] of Object.entries(patchIntakeData)) {
    const prevVal = (prev as Record<string, unknown>)[key] ?? null;
    if (val !== prevVal) {
      (data as Record<string, unknown>)[key] = val;
    }
  }

  const st = parseStatus(body.status);
  if (st) {
    data.status = st;
    if (st === 'RESERVED' && !prev.depositReceivedAt) {
      data.depositReceivedAt = new Date();
    }
    await appendFollowupLog(prisma, {
      followupId: id,
      actorId: user.userId,
      action: 'STATUS',
      detail: JSON.stringify({ from: prev.status, to: st }),
    });
    if (
      prev.inquiryId == null &&
      !Object.prototype.hasOwnProperty.call(body, 'inquiryId') &&
      (st === 'DEPOSIT_PENDING' || st === 'RESERVED')
    ) {
      const autoInquiryId = await createInquiryForDepositFlow({
        actorId: user.userId,
        customerName:
          typeof body.customerName === 'string' && body.customerName.trim()
            ? body.customerName.trim()
            : prev.customerName,
        nickname:
          body.nickname === null || typeof body.nickname === 'string'
            ? typeof body.nickname === 'string'
              ? body.nickname.trim() || null
              : null
            : prev.nickname ?? null,
        customerPhone:
          typeof body.customerPhone === 'string' ? body.customerPhone.trim() : prev.customerPhone,
        customerPhone2:
          'customerPhone2' in body
            ? body.customerPhone2 === null || body.customerPhone2 === ''
              ? null
              : typeof body.customerPhone2 === 'string'
                ? body.customerPhone2.trim() || null
                : prev.customerPhone2 ?? null
            : prev.customerPhone2 ?? null,
        memo:
          typeof body.memo === 'string'
            ? body.memo.trim() || null
            : (data.memo as string | null | undefined) ?? prev.memo ?? null,
        followupStatus: st,
      });
      data.inquiry = { connect: { id: autoInquiryId } };
      await appendFollowupLog(prisma, {
        followupId: id,
        actorId: user.userId,
        action: 'INQUIRY_LINK',
        detail: JSON.stringify({ from: prev.inquiryId ?? null, to: autoInquiryId }),
      });
    }
  }

  if (typeof body.goldDb === 'boolean' && body.goldDb !== prev.goldDb) {
    data.goldDb = body.goldDb;
    await appendFollowupLog(prisma, {
      followupId: id,
      actorId: user.userId,
      action: 'GOLD_DB',
      detail: JSON.stringify({ goldDb: body.goldDb }),
    });
  }

  await prisma.orderFollowup.update({
    where: { id },
    data,
  });
  const full = await prisma.orderFollowup.findUniqueOrThrow({
    where: { id },
    include: FOLLOWUP_INCLUDE,
  });
  if (full.inquiryId) {
    if (full.status === 'DEPOSIT_PENDING') {
      await syncInquiryWhenFollowupDepositPending(full.inquiryId, tenantId);
    } else if (full.status === 'RESERVED') {
      await syncInquiryWhenFollowupDepositComplete(full.inquiryId, tenantId);
    }
  }
  if ((data.customerPhone !== undefined || data.customerPhone2 !== undefined) && prev.inquiryId) {
    const nextPhone1 = data.customerPhone !== undefined ? String(data.customerPhone).trim() : '';
    const inquiryPhone: { customerPhone?: string; customerPhone2?: string | null } = {};
    if (nextPhone1) inquiryPhone.customerPhone = nextPhone1;
    if (data.customerPhone2 !== undefined) {
      inquiryPhone.customerPhone2 = (data.customerPhone2 as string | null)?.trim() || null;
    }
    if (Object.keys(inquiryPhone).length > 0) {
      const updated = await prisma.inquiry.updateMany({
        where: { id: prev.inquiryId, tenantId },
        data: inquiryPhone,
      });
      if (updated.count > 0) {
        await prisma.inquiryChangeLog.create({
          data: {
            inquiryId: prev.inquiryId,
            customerName: prev.customerName,
            actorId: user.userId,
            lines: ['부재·보류에서 고친 연락처를 접수에도 반영'],
          },
        });
      }
    }
  }
  if (data.customerPhone !== undefined || data.customerPhone2 !== undefined) {
    await relinkSafeNumberRecords(prisma, {
      tenantId,
      operatingCompanyId: full.operatingCompanyId,
      customerPhone: full.customerPhone,
      customerPhone2: full.customerPhone2,
      actorUserId: user.userId,
      excludeFollowupId: full.id,
    });
  }
  const patchedBookings = await bookingsForFollowups(prisma, tenantId, [followupMatchInput(full)]);
  res.json({ item: serializeFollowup(full), booking: patchedBookings.get(0) ?? null });
  } catch (e) {
    const coinErr = mapTenantCoinError(e);
    if (coinErr) {
      res.status(coinErr.status).json({ error: coinErr.message });
      return;
    }
    throw e;
  }
});

/** 재연락 후에도 부재·보류 유지 시 보류 횟수 +1 */
router.post('/:id/defer', async (req, res) => {
  const user = (req as unknown as { user: AuthPayload }).user;
  const tenantId = getTenantIdFromAuth(user);
  if (!tenantId) {
    res.status(403).json({ error: '테넌트 업무 세션이 필요합니다.' });
    return;
  }
  const { id } = req.params;
  const body = req.body as { note?: string };
  const prev = await prisma.orderFollowup.findFirst({ where: { id, tenantId } });
  if (!prev) {
    res.status(404).json({ error: '항목을 찾을 수 없습니다.' });
    return;
  }
  if (isFinishedFollowupStatus(prev.status)) {
    res.status(400).json({ error: '처리 완료된 건에는 부재 누적을 할 수 없습니다.' });
    return;
  }
  /** 예약금 대기·입금 완료로 진행된 건은 부재 누적을 올리지 않고 그대로 돌려준다(접수 저장 후 자동 호출 대비) */
  if (prev.status === 'DEPOSIT_PENDING' || prev.status === 'RESERVED') {
    const unchanged = await prisma.orderFollowup.findUniqueOrThrow({
      where: { id },
      include: FOLLOWUP_INCLUDE,
    });
    res.json({ item: serializeFollowup(unchanged), deferSkipped: true });
    return;
  }
  const note = typeof body.note === 'string' ? body.note.trim() : '';
  await prisma.orderFollowup.update({
    where: { id },
    data: {
      deferCount: { increment: 1 },
      handledBy: { connect: { id: user.userId } },
    },
  });
  await appendFollowupLog(prisma, {
    followupId: id,
    actorId: user.userId,
    action: 'DEFER',
    detail: JSON.stringify({ deferCount: prev.deferCount + 1, note: note || undefined }),
  });
  const full = await prisma.orderFollowup.findUniqueOrThrow({
    where: { id },
    include: FOLLOWUP_INCLUDE,
  });
  res.json({ item: serializeFollowup(full) });
});

/** 부재현황 삭제 — 관리자/마케터 + 본인 비밀번호 확인 필수 */
router.delete('/:id', async (req, res) => {
  const user = (req as unknown as { user: AuthPayload }).user;
  const tenantId = getTenantIdFromAuth(user);
  if (!tenantId) {
    res.status(403).json({ error: '테넌트 업무 세션이 필요합니다.' });
    return;
  }
  const { id } = req.params;
  const body = req.body as { password?: string };
  const password = body.password != null ? String(body.password).trim() : '';
  if (!password) {
    res.status(400).json({ error: '비밀번호를 입력해주세요.' });
    return;
  }

  const dbUser = await prisma.user.findUnique({
    where: { id: user.userId },
    select: { id: true, passwordHash: true },
  });
  if (!dbUser) {
    res.status(401).json({ error: '사용자를 찾을 수 없습니다.' });
    return;
  }
  const valid = await compareUserPasswordHash(dbUser.passwordHash, password);
  if (!valid) {
    res.status(401).json({ error: '비밀번호가 일치하지 않습니다.' });
    return;
  }

  const exists = await prisma.orderFollowup.findFirst({
    where: { id, tenantId },
    select: { id: true },
  });
  if (!exists) {
    res.status(404).json({ error: '항목을 찾을 수 없습니다.' });
    return;
  }

  await prisma.orderFollowup.delete({ where: { id } });
  res.json({ ok: true as const });
});

export default router;
