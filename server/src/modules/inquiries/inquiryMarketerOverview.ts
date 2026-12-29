import type { Prisma } from '@prisma/client';
import { prisma } from '../../lib/prisma.js';
import { isTeamPreviewAdminEmail } from '../auth/teamPreview.helpers.js';
import { clampKstYmdRange, kstDayRangeYmd, kstMonthRangeYm, kstTodayYmd } from './inquiryListDateRange.js';
import { inquiryActiveOnlyWhere } from './inquiryTrash.helpers.js';
import { employmentOverlapsMonthKst, isUserEmployedOnYmd } from '../users/userEmployment.js';

export type MarketerOverviewTodayTotals = {
  /** 당일 예약완료(RECEIVED) — 접수일 KST */
  received: number;
  /** 당일 부재현황(ABSENT) — 등록일 KST */
  absent: number;
  /** 당일 부재현황(ON_HOLD) — 등록일 KST */
  hold: number;
  /** 당일 부재현황(REQUESTED) — 등록일 KST */
  requested: number;
};

export type MarketerOverviewRow = {
  marketerId: string;
  name: string;
  /** 로그인 아이디 — 동명이인(팀장 vs 관리자) 구분용 */
  loginId: string;
  role: 'MARKETER' | 'ADMIN';
  monthCount: number;
  /** 당일 예약완료(RECEIVED) */
  todayCount: number;
  /** 이번 달 협업(RECEIVED·collaborationMarketerId) */
  monthCollaborationCount: number;
  /** 당일 협업(RECEIVED·collaborationMarketerId) */
  todayCollaborationCount: number;
  /** 당일 부재현황 ABSENT */
  todayAbsentCount: number;
  /** 당일 부재현황 ON_HOLD */
  todayHoldCount: number;
  /** 당일 부재현황 REQUESTED */
  todayRequestedCount: number;
  /** 기간 전체(취소 포함) — 접수일 기준 (2026-12-29 표마왕) */
  periodTotalCount: number;
  /** 기간 중 지금 취소 상태인 건 */
  periodCancelCount: number;
  /** 기간 실제 = 전체 − 취소 */
  periodActualCount: number;
  /** 어제 접수한 건의 실제·취소 */
  yesterdayActualCount: number;
  yesterdayCancelCount: number;
  /** 오늘 접수한 건의 실제·취소 */
  todayActualCount: number;
  todayCancelCount: number;
};

export type MarketerOverviewResult = {
  /** 현재 집계 기준 연월 YYYY-MM (KST). 기간 검색이면 시작일이 속한 달 */
  monthKey: string;
  /** month = 한 달, range = 날짜부터 날짜까지 */
  periodKind: 'month' | 'range';
  /** 집계 구간 시작 YYYY-MM-DD (KST, 포함) */
  periodFrom: string;
  /** 집계 구간 끝 YYYY-MM-DD (KST, 포함) */
  periodTo: string;
  /** 오늘 날짜 YYYY-MM-DD (KST) */
  todayYmd: string;
  /** 어제 날짜 YYYY-MM-DD (KST) */
  yesterdayYmd: string;
  /** 당일 전체 합계(마케터별 합) */
  todayTotals: MarketerOverviewTodayTotals;
  marketers: MarketerOverviewRow[];
};

export type MarketerOverviewPeriod =
  | { kind: 'month'; monthKey: string }
  | { kind: 'range'; fromYmd: string; toYmd: string };

/** KST yyyy-mm-dd — 접수 등록일(createdAt) */
function inquiryCreatedAtYmdKst(d: Date): string {
  return d.toLocaleString('sv-SE', { timeZone: 'Asia/Seoul' }).slice(0, 10);
}

/** 접수 등록자(createdById) 기준. 과거 데이터는 orderForm.createdById로 보조. 미제출(링크만 발급)은 발주서 작성자도 동일 건으로 본다 */
export function whereInquiryAttributedToMarketer(marketerId: string): Prisma.InquiryWhereInput {
  return {
    OR: [
      { createdById: marketerId },
      {
        createdById: null,
        orderForm: { is: { createdById: marketerId } },
      },
      {
        status: 'ORDER_FORM_PENDING',
        orderForm: {
          is: {
            createdById: marketerId,
            submittedAt: null,
          },
        },
      },
    ],
  };
}

/** 서비스접수 목록과 동일: 상태 예약완료(RECEIVED) + 접수일(createdAt KST) + 접수자 */
function whereReceivedInquiryAttributedToMarketers(
  marketerIds: string[],
): Prisma.InquiryWhereInput | null {
  if (marketerIds.length === 0) return null;
  return {
    status: 'RECEIVED',
    OR: [
      { createdById: { in: marketerIds } },
      {
        createdById: null,
        orderForm: { is: { createdById: { in: marketerIds } } },
      },
    ],
  };
}

function resolveMarketerIdForReceivedRow(row: {
  createdById: string | null;
  orderForm: { createdById: string } | null;
}): string | null {
  return row.createdById ?? row.orderForm?.createdById ?? null;
}

type ReceivedMarketerCountMaps = {
  month: Map<string, number>;
  today: Map<string, number>;
};

/** 이번 달·오늘 마케터별 RECEIVED 건수 — DB 1회 조회(월간 범위만) */
async function countReceivedInquiriesByMarketerMonthAndToday(
  tenantId: string,
  monthGte: Date,
  monthLte: Date,
  todayGte: Date,
  todayLte: Date,
  marketerIds: string[],
): Promise<ReceivedMarketerCountMaps> {
  const empty = (): ReceivedMarketerCountMaps => ({
    month: new Map(marketerIds.map((id) => [id, 0])),
    today: new Map(marketerIds.map((id) => [id, 0])),
  });
  const attr = whereReceivedInquiryAttributedToMarketers(marketerIds);
  if (!attr) return empty();

  const rows = await prisma.inquiry.findMany({
    where: {
      tenantId,
      createdAt: { gte: monthGte, lte: monthLte },
      ...inquiryActiveOnlyWhere(),
      ...attr,
    },
    select: {
      createdAt: true,
      createdById: true,
      orderForm: { select: { createdById: true } },
    },
  });

  const month = new Map<string, number>();
  const today = new Map<string, number>();
  for (const id of marketerIds) {
    month.set(id, 0);
    today.set(id, 0);
  }
  for (const row of rows) {
    const uid = resolveMarketerIdForReceivedRow(row);
    if (!uid || !month.has(uid)) continue;
    month.set(uid, (month.get(uid) ?? 0) + 1);
    const t = row.createdAt.getTime();
    if (t >= todayGte.getTime() && t <= todayLte.getTime()) {
      today.set(uid, (today.get(uid) ?? 0) + 1);
    }
  }
  return { month, today };
}

/** 협업 마케터 — RECEIVED + 접수일 + collaborationMarketerId */
function whereReceivedInquiryCollaboratedByMarketers(
  marketerIds: string[],
): Prisma.InquiryWhereInput | null {
  if (marketerIds.length === 0) return null;
  return {
    status: 'RECEIVED',
    collaborationMarketerId: { in: marketerIds },
  };
}

/** 이번 달·오늘 마케터별 협업 RECEIVED 건수 */
async function countCollaborationReceivedByMarketerMonthAndToday(
  tenantId: string,
  monthGte: Date,
  monthLte: Date,
  todayGte: Date,
  todayLte: Date,
  marketerIds: string[],
): Promise<ReceivedMarketerCountMaps> {
  const empty = (): ReceivedMarketerCountMaps => ({
    month: new Map(marketerIds.map((id) => [id, 0])),
    today: new Map(marketerIds.map((id) => [id, 0])),
  });
  const collab = whereReceivedInquiryCollaboratedByMarketers(marketerIds);
  if (!collab) return empty();

  const rows = await prisma.inquiry.findMany({
    where: {
      tenantId,
      createdAt: { gte: monthGte, lte: monthLte },
      ...inquiryActiveOnlyWhere(),
      ...collab,
    },
    select: {
      createdAt: true,
      collaborationMarketerId: true,
    },
  });

  const month = new Map<string, number>();
  const today = new Map<string, number>();
  for (const id of marketerIds) {
    month.set(id, 0);
    today.set(id, 0);
  }
  for (const row of rows) {
    const uid = row.collaborationMarketerId;
    if (!uid || !month.has(uid)) continue;
    month.set(uid, (month.get(uid) ?? 0) + 1);
    const t = row.createdAt.getTime();
    if (t >= todayGte.getTime() && t <= todayLte.getTime()) {
      today.set(uid, (today.get(uid) ?? 0) + 1);
    }
  }
  return { month, today };
}

type FollowupMarketerCountMaps = {
  absent: Map<string, number>;
  hold: Map<string, number>;
  requested: Map<string, number>;
};

/** 당일 부재·보류·요청 — 부재현황 목록과 동일(등록일 createdAt KST · 등록자 createdById · 현재 상태) */
async function countFollowupsByMarketerToday(
  tenantId: string,
  todayGte: Date,
  todayLte: Date,
  marketerIds: string[],
): Promise<FollowupMarketerCountMaps> {
  const emptyMaps = (): FollowupMarketerCountMaps => ({
    absent: new Map(marketerIds.map((id) => [id, 0])),
    hold: new Map(marketerIds.map((id) => [id, 0])),
    requested: new Map(marketerIds.map((id) => [id, 0])),
  });
  if (marketerIds.length === 0) return emptyMaps();

  const rows = await prisma.orderFollowup.groupBy({
    by: ['createdById', 'status'],
    where: {
      tenantId,
      createdAt: { gte: todayGte, lte: todayLte },
      createdById: { in: marketerIds },
      status: { in: ['ABSENT', 'ON_HOLD', 'REQUESTED', 'CHAT'] },
    },
    _count: { _all: true },
  });

  const absent = new Map<string, number>();
  const hold = new Map<string, number>();
  const requested = new Map<string, number>();
  for (const id of marketerIds) {
    absent.set(id, 0);
    hold.set(id, 0);
    requested.set(id, 0);
  }
  for (const row of rows) {
    const uid = row.createdById;
    if (!absent.has(uid)) continue;
    const n = row._count._all;
    if (row.status === 'ABSENT') absent.set(uid, (absent.get(uid) ?? 0) + n);
    else if (row.status === 'ON_HOLD') hold.set(uid, (hold.get(uid) ?? 0) + n);
    else if (row.status === 'REQUESTED' || row.status === 'CHAT') requested.set(uid, (requested.get(uid) ?? 0) + n);
  }
  return { absent, hold, requested };
}

/** 집계 구분 — 전체(취소 포함)·취소·실제(전체 − 취소). 비우면 예전 방식(예약완료만) */
export type MarketerStatsKind = 'all' | 'cancel' | 'actual';

/** 「실제」로 세는 상태 — 예약이 살아 있는 접수. 발주서 미제출·입금 대기·대기·보류는 제외 */
export const MARKETER_STATS_ACTUAL_STATUSES = [
  'RECEIVED',
  'ASSIGNED',
  'IN_PROGRESS',
  'COMPLETED',
  'CS_PROCESSING',
] as const;

export function parseMarketerStatsKind(raw: unknown): MarketerStatsKind | null {
  return raw === 'all' || raw === 'cancel' || raw === 'actual' ? raw : null;
}

function marketerStatsStatusWhere(kind?: MarketerStatsKind | null): Prisma.InquiryWhereInput {
  if (kind === 'cancel') return { status: 'CANCELLED' };
  if (kind === 'actual') return { status: { in: [...MARKETER_STATS_ACTUAL_STATUSES] } };
  if (kind === 'all') return { status: { in: [...MARKETER_STATS_ACTUAL_STATUSES, 'CANCELLED'] } };
  return { status: 'RECEIVED' };
}

type BookingCountMaps = { total: Map<string, number>; cancel: Map<string, number> };

/** 마케터별 전체(취소 포함)·취소 건수 — 접수일(createdAt) 구간. 여러 구간을 한 번 읽어 나눠 센다 */
async function countBookingsByMarketerInRanges(
  tenantId: string,
  marketerIds: string[],
  ranges: Array<{ gte: Date; lte: Date }>,
): Promise<BookingCountMaps[]> {
  const out: BookingCountMaps[] = ranges.map(() => ({
    total: new Map(marketerIds.map((id) => [id, 0])),
    cancel: new Map(marketerIds.map((id) => [id, 0])),
  }));
  if (marketerIds.length === 0 || ranges.length === 0) return out;
  const minGte = new Date(Math.min(...ranges.map((r) => r.gte.getTime())));
  const maxLte = new Date(Math.max(...ranges.map((r) => r.lte.getTime())));
  const rows = await prisma.inquiry.findMany({
    where: {
      tenantId,
      createdAt: { gte: minGte, lte: maxLte },
      ...inquiryActiveOnlyWhere(),
      ...marketerStatsStatusWhere('all'),
      OR: [
        { createdById: { in: marketerIds } },
        { createdById: null, orderForm: { is: { createdById: { in: marketerIds } } } },
      ],
    },
    select: {
      createdAt: true,
      status: true,
      createdById: true,
      orderForm: { select: { createdById: true } },
    },
  });
  for (const row of rows) {
    const uid = resolveMarketerIdForReceivedRow(row);
    if (!uid) continue;
    const t = row.createdAt.getTime();
    ranges.forEach((r, i) => {
      if (t < r.gte.getTime() || t > r.lte.getTime()) return;
      const maps = out[i]!;
      if (!maps.total.has(uid)) return;
      maps.total.set(uid, (maps.total.get(uid) ?? 0) + 1);
      if (row.status === 'CANCELLED') maps.cancel.set(uid, (maps.cancel.get(uid) ?? 0) + 1);
    });
  }
  return out;
}

/** KST 기준 하루 전 날짜 */
function kstYesterdayYmd(todayYmd: string): string {
  const d = new Date(`${todayYmd}T12:00:00+09:00`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toLocaleString('sv-SE', { timeZone: 'Asia/Seoul' }).slice(0, 10);
}

/**
 * 마케터 일별·오늘 집계와 동일한 접수 목록 필터 (KST 하루).
 * 서비스접수: 상태 RECEIVED + 접수일(createdAt) + 접수자
 */
export function whereMarketerStatsInquiriesOnDay(
  marketerId: string,
  dayYmd: string,
  kind?: MarketerStatsKind | null,
): Prisma.InquiryWhereInput | null {
  const dayRange = kstDayRangeYmd(dayYmd);
  if (!dayRange) return null;
  return {
    AND: [
      inquiryActiveOnlyWhere(),
      marketerStatsStatusWhere(kind),
      { createdAt: { gte: dayRange.gte, lte: dayRange.lte } },
      whereInquiryAttributedToMarketer(marketerId),
    ],
  };
}

/** 마케터 집계와 동일한 접수 목록 필터 (KST 시작~끝 포함). */
export function whereMarketerStatsInquiriesInRange(
  marketerId: string,
  fromYmd: string,
  toYmd: string,
  kind?: MarketerStatsKind | null,
): Prisma.InquiryWhereInput | null {
  const span = clampKstYmdRange(fromYmd, toYmd);
  if (!span) return null;
  const gte = new Date(`${span.from}T00:00:00+09:00`);
  const lte = new Date(`${span.to}T23:59:59.999+09:00`);
  if (Number.isNaN(gte.getTime()) || Number.isNaN(lte.getTime())) return null;
  return {
    AND: [
      inquiryActiveOnlyWhere(),
      marketerStatsStatusWhere(kind),
      { createdAt: { gte, lte } },
      whereInquiryAttributedToMarketer(marketerId),
    ],
  };
}

/** 협업 마케터 집계 drill-down — RECEIVED + 접수일 + collaborationMarketerId */
export function whereCollaborationMarketerStatsInquiriesOnDay(
  collaborationMarketerId: string,
  dayYmd: string,
): Prisma.InquiryWhereInput | null {
  const dayRange = kstDayRangeYmd(dayYmd);
  if (!dayRange) return null;
  return {
    AND: [
      inquiryActiveOnlyWhere(),
      { status: 'RECEIVED' },
      { createdAt: { gte: dayRange.gte, lte: dayRange.lte } },
      { collaborationMarketerId },
    ],
  };
}

/** 협업 집계 drill-down — RECEIVED + 접수일 구간 + collaborationMarketerId */
export function whereCollaborationMarketerStatsInquiriesInRange(
  collaborationMarketerId: string,
  fromYmd: string,
  toYmd: string,
): Prisma.InquiryWhereInput | null {
  const span = clampKstYmdRange(fromYmd, toYmd);
  if (!span) return null;
  const gte = new Date(`${span.from}T00:00:00+09:00`);
  const lte = new Date(`${span.to}T23:59:59.999+09:00`);
  if (Number.isNaN(gte.getTime()) || Number.isNaN(lte.getTime())) return null;
  return {
    AND: [
      inquiryActiveOnlyWhere(),
      { status: 'RECEIVED' },
      { createdAt: { gte, lte } },
      { collaborationMarketerId },
    ],
  };
}

function monthBoundsYmd(monthKey: string): { from: string; to: string } | null {
  const range = kstMonthRangeYm(monthKey);
  if (!range) return null;
  const y = Number(monthKey.slice(0, 4));
  const mo = Number(monthKey.slice(5, 7));
  const lastDay = new Date(y, mo, 0).getDate();
  return {
    from: `${monthKey}-01`,
    to: `${monthKey}-${String(lastDay).padStart(2, '0')}`,
  };
}

function rangeContains(outerGte: Date, outerLte: Date, innerGte: Date, innerLte: Date) {
  return innerGte.getTime() >= outerGte.getTime() && innerLte.getTime() <= outerLte.getTime();
}

/** 마케터별 기간·오늘 예약완료 — 서비스접수와 동일(접수일·RECEIVED·접수자). 기간을 생략하면 이번 달. */
export async function buildMarketerOverview(
  tenantId: string,
  period?: MarketerOverviewPeriod,
): Promise<MarketerOverviewResult> {
  const todayYmd = kstTodayYmd();
  const currentMonthKey = todayYmd.slice(0, 7);
  const requestedMonth = period?.kind === 'month' ? period.monthKey : '';
  const monthKey = requestedMonth || (period?.kind === 'range' ? period.fromYmd.slice(0, 7) : currentMonthKey);
  const bounds =
    period?.kind === 'range'
      ? clampKstYmdRange(period.fromYmd, period.toYmd)
      : monthBoundsYmd(monthKey);
  const periodKind: 'month' | 'range' = period?.kind === 'range' ? 'range' : 'month';
  const monthRange = bounds
    ? {
        gte: new Date(`${bounds.from}T00:00:00+09:00`),
        lte: new Date(`${bounds.to}T23:59:59.999+09:00`),
      }
    : null;
  const todayRange = kstDayRangeYmd(todayYmd);
  const emptyTotals = (): MarketerOverviewTodayTotals => ({
    received: 0,
    absent: 0,
    hold: 0,
    requested: 0,
  });
  if (!monthRange || !todayRange || !bounds) {
    return {
      monthKey,
      periodKind,
      periodFrom: bounds?.from ?? `${monthKey}-01`,
      periodTo: bounds?.to ?? todayYmd,
      todayYmd,
      yesterdayYmd: kstYesterdayYmd(todayYmd),
      todayTotals: emptyTotals(),
      marketers: [],
    };
  }

  const staff = await prisma.user.findMany({
    where: { tenantId, role: { in: ['MARKETER', 'ADMIN'] }, isActive: true },
    select: { id: true, name: true, email: true, role: true, hireDate: true, resignationDate: true },
    orderBy: { name: 'asc' },
  });
  /** 개발용 team-preview 관리자 계정은 집계·필터 대상에서 제외, 그리고 퇴사자는 제외 */
  const marketers = staff.filter(
    (u) =>
      !isTeamPreviewAdminEmail(u.email) &&
      (period
        ? employmentOverlapsMonthKst(u.hireDate, u.resignationDate, bounds.from, bounds.to)
        : isUserEmployedOnYmd(u.hireDate, u.resignationDate, todayYmd)),
  );
  const marketerIds = marketers.map((m) => m.id);

  const todayInsidePeriod = rangeContains(monthRange.gte, monthRange.lte, todayRange.gte, todayRange.lte);
  const [periodReceived, periodCollab, todayReceived, todayCollab, followupToday] = await Promise.all([
    countReceivedInquiriesByMarketerMonthAndToday(
      tenantId,
      monthRange.gte,
      monthRange.lte,
      todayInsidePeriod ? todayRange.gte : monthRange.gte,
      todayInsidePeriod ? todayRange.lte : monthRange.gte,
      marketerIds,
    ),
    countCollaborationReceivedByMarketerMonthAndToday(
      tenantId,
      monthRange.gte,
      monthRange.lte,
      todayInsidePeriod ? todayRange.gte : monthRange.gte,
      todayInsidePeriod ? todayRange.lte : monthRange.gte,
      marketerIds,
    ),
    todayInsidePeriod
      ? Promise.resolve(null)
      : countReceivedInquiriesByMarketerMonthAndToday(
          tenantId,
          todayRange.gte,
          todayRange.lte,
          todayRange.gte,
          todayRange.lte,
          marketerIds,
        ),
    todayInsidePeriod
      ? Promise.resolve(null)
      : countCollaborationReceivedByMarketerMonthAndToday(
          tenantId,
          todayRange.gte,
          todayRange.lte,
          todayRange.gte,
          todayRange.lte,
          marketerIds,
        ),
    countFollowupsByMarketerToday(
      tenantId,
      todayRange.gte,
      todayRange.lte,
      marketerIds,
    ),
  ]);
  const yesterdayYmd = kstYesterdayYmd(todayYmd);
  const yesterdayRange = kstDayRangeYmd(yesterdayYmd) ?? todayRange;
  const [periodBookings, yesterdayBookings, todayBookings] = await countBookingsByMarketerInRanges(
    tenantId,
    marketerIds,
    [monthRange, yesterdayRange, todayRange],
  );
  const actualOf = (maps: BookingCountMaps | undefined, id: string) =>
    (maps?.total.get(id) ?? 0) - (maps?.cancel.get(id) ?? 0);
  const monthCounts = periodReceived.month;
  const todayCounts = todayInsidePeriod ? periodReceived.today : (todayReceived?.today ?? periodReceived.today);
  const monthCollabCounts = periodCollab.month;
  const todayCollabCounts = todayInsidePeriod ? periodCollab.today : (todayCollab?.today ?? periodCollab.today);

  const rows: MarketerOverviewRow[] = marketers.map((m) => ({
    marketerId: m.id,
    name: m.name,
    loginId: m.email,
    role: m.role as 'MARKETER' | 'ADMIN',
    monthCount: monthCounts.get(m.id) ?? 0,
    todayCount: todayCounts.get(m.id) ?? 0,
    monthCollaborationCount: monthCollabCounts.get(m.id) ?? 0,
    todayCollaborationCount: todayCollabCounts.get(m.id) ?? 0,
    todayAbsentCount: followupToday.absent.get(m.id) ?? 0,
    todayHoldCount: followupToday.hold.get(m.id) ?? 0,
    todayRequestedCount: followupToday.requested.get(m.id) ?? 0,
    periodTotalCount: periodBookings?.total.get(m.id) ?? 0,
    periodCancelCount: periodBookings?.cancel.get(m.id) ?? 0,
    periodActualCount: actualOf(periodBookings, m.id),
    yesterdayActualCount: actualOf(yesterdayBookings, m.id),
    yesterdayCancelCount: yesterdayBookings?.cancel.get(m.id) ?? 0,
    todayActualCount: actualOf(todayBookings, m.id),
    todayCancelCount: todayBookings?.cancel.get(m.id) ?? 0,
  }));

  const todayTotals: MarketerOverviewTodayTotals = rows.reduce(
    (acc, r) => ({
      received: acc.received + r.todayCount,
      absent: acc.absent + r.todayAbsentCount,
      hold: acc.hold + r.todayHoldCount,
      requested: acc.requested + r.todayRequestedCount,
    }),
    emptyTotals(),
  );

  return {
    monthKey,
    periodKind,
    periodFrom: bounds.from,
    periodTo: bounds.to,
    todayYmd,
    yesterdayYmd,
    todayTotals,
    marketers: rows,
  };
}

export type MarketerDailyOverviewResult = {
  marketerId: string;
  marketerName: string;
  monthKey: string;
  daysInMonth: number;
  /** index 0 = 1일 — 예약완료(RECEIVED) 접수일(KST) */
  dailyCounts: number[];
  monthTotal: number;
};

/** 마케터별 월간 일별 예약완료 — 서비스접수와 동일(접수일·RECEIVED) */
export async function buildMarketerDailyOverview(
  tenantId: string,
  marketerId: string,
  monthKey: string,
): Promise<MarketerDailyOverviewResult | null> {
  const monthRange = kstMonthRangeYm(monthKey);
  if (!monthRange) return null;

  const user = await prisma.user.findFirst({
    where: { id: marketerId, tenantId, role: { in: ['MARKETER', 'ADMIN'] }, isActive: true },
    select: { id: true, name: true, email: true, hireDate: true, resignationDate: true },
  });
  if (!user || isTeamPreviewAdminEmail(user.email) || !isUserEmployedOnYmd(user.hireDate, user.resignationDate, kstTodayYmd())) return null;

  const y = Number(monthKey.slice(0, 4));
  const mo = Number(monthKey.slice(5, 7));
  const daysInMonth = new Date(y, mo, 0).getDate();

  const rows = await prisma.inquiry.findMany({
    where: {
      tenantId,
      status: 'RECEIVED',
      createdAt: { gte: monthRange.gte, lte: monthRange.lte },
      ...inquiryActiveOnlyWhere(),
      ...whereInquiryAttributedToMarketer(marketerId),
    },
    select: { createdAt: true },
  });

  const dailyCounts = Array.from({ length: daysInMonth }, () => 0);
  let monthTotal = 0;

  for (const row of rows) {
    const ymd = inquiryCreatedAtYmdKst(row.createdAt);
    if (!ymd.startsWith(monthKey)) continue;
    const dom = Number(ymd.slice(8, 10));
    if (dom < 1 || dom > daysInMonth) continue;
    dailyCounts[dom - 1]! += 1;
    monthTotal += 1;
  }

  return {
    marketerId: user.id,
    marketerName: user.name,
    monthKey,
    daysInMonth,
    dailyCounts,
    monthTotal,
  };
}
