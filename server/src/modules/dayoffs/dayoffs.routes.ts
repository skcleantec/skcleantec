import { Router } from 'express';
import { kstText } from '../../lib/kstText.js';
import { prisma } from '../../lib/prisma.js';
import { ShortTtlCache } from '../../lib/shortTtlCache.js';
import { authMiddleware, adminOnly, type AuthPayload } from '../auth/auth.middleware.js';
import { requireStaffPermission } from '../auth/marketerPermission.middleware.js';
import { teamAuthMiddleware } from '../auth/auth.middleware.team.js';
import { getTenantIdFromAuth, resolveTenantIdFromAuth, type TenantScopedRequest } from '../tenants/tenant.middleware.js';
import {
  kstDayRangeYmd,
  kstMonthRangeYm,
  kstTodayYmd,
  kstYmdKeysInRange,
} from '../inquiries/inquiryListDateRange.js';
import { dateToYmdKst, employmentOverlapsMonthKst, isUserEmployedOnYmd } from '../users/userEmployment.js';
import {
  consumesAfternoonSlot,
  consumesMorningSlot,
  countsForCoordinationCalendarBadge,
  countsForSideCleaningCalendarBadge,
  inquiryCountsForInternalToSlot,
} from '../schedule/scheduleSlot.helpers.js';
import { attachDbListingMetaToInquiries } from '../db-marketplace/dbMarketplaceInquiryMeta.js';
import { loadShareMetaMapForInquiries } from '../tenant-partners/tenantInquiryShare.service.js';
import {
  listAvailableFieldStaffByDateRange,
  crewUnitsForInquiry,
  tenantActiveTeamMemberWhere,
} from '../inquiries/crewMemberCapacity.helpers.js';
import { parseCrewMemberNoteToNames } from '../inquiries/inquiryCrewMemberMeetingTime.service.js';
import { DEFAULT_CREW_UNITS_PER_INQUIRY } from '../schedule/crewCapacity.constants.js';
import { resolveLeaderMorningAfternoon } from '../schedule/scheduleDayAvailability.helpers.js';
import { notifyInboxRefresh } from '../realtime/inboxNotify.js';
import { inquiryActiveOnlyWhere } from '../inquiries/inquiryTrash.helpers.js';

const router = Router();

type ScheduleStatsPayload = {
  byDate: Record<string, unknown>;
  asCsByDate: Record<
    string,
    Array<{
      id: string;
      customerName: string;
      customerPhone: string;
      content: string;
      status: string;
      inquiryId: string | null;
      inquiryNumber: string | null;
    }>
  >;
};

/** 스케줄 통계는 쿼리 9건 병렬 — 원격 DB 시 체감이 커서 짧게 캐시 */
const scheduleStatsCache = new ShortTtlCache<ScheduleStatsPayload>(25_000);

const YMD = /^\d{4}-\d{2}-\d{2}$/;

function kstNowCalendar(): { y: number; m: number } {
  const s = kstText(new Date());
  const [ymd] = s.split(' ');
  const [y, m] = ymd.split('-').map((x) => parseInt(x, 10));
  return { y, m };
}

function ymdFromDateKst(d: Date): string {
  return kstText(d).slice(0, 10);
}

/** 팀장: 내 휴무일 목록 */
router.get('/me', teamAuthMiddleware, async (req, res) => {
  const { userId } = (req as unknown as { user: AuthPayload }).user;
  const { start, end } = req.query as { start?: string; end?: string };
  const k = kstNowCalendar();
  const startDate =
    start && YMD.test(start)
      ? new Date(`${start}T00:00:00+09:00`)
      : new Date(`${k.y}-${String(k.m).padStart(2, '0')}-01T00:00:00+09:00`);
  const lastDayOfMonth = new Date(k.y, k.m, 0).getDate();
  const endDate =
    end && YMD.test(end)
      ? new Date(`${end}T23:59:59.999+09:00`)
      : new Date(
          `${k.y}-${String(k.m).padStart(2, '0')}-${String(lastDayOfMonth).padStart(2, '0')}T23:59:59.999+09:00`
        );

  const list = await prisma.userDayOff.findMany({
    where: {
      teamLeaderId: userId,
      selfRegistered: true,
      date: { gte: startDate, lte: endDate },
    },
    orderBy: { date: 'asc' },
  });
  res.json({ items: list.map((d) => ymdFromDateKst(d.date)) });
});

/** 팀장: 휴무일 추가 */
router.post('/me', teamAuthMiddleware, async (req, res) => {
  const { userId } = (req as unknown as { user: AuthPayload }).user;
  const actor = await prisma.user.findUnique({
    where: { id: userId },
    select: { role: true, allowSelfDayOffEdit: true },
  });
  if (actor?.role === 'TEAM_LEADER' && !actor.allowSelfDayOffEdit) {
    res.status(403).json({ error: '관리자에 의해 본인 휴무일 등록이 비활성화되어 있습니다.' });
    return;
  }
  const { date } = req.body as { date?: string };
  if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    res.status(400).json({ error: '유효한 날짜(yyyy-mm-dd)를 입력해주세요.' });
    return;
  }
  const d = new Date(`${date}T12:00:00+09:00`);
  await prisma.userDayOff.upsert({
    where: {
      teamLeaderId_date: { teamLeaderId: userId, date: d },
    },
    create: { teamLeaderId: userId, date: d, adminSlotAdjust: false, selfRegistered: true },
    update: { selfRegistered: true },
  });
  res.json({ ok: true });
});

/** 팀장: 휴무일 삭제 */
router.delete('/me', teamAuthMiddleware, async (req, res) => {
  const { userId } = (req as unknown as { user: AuthPayload }).user;
  const actor = await prisma.user.findUnique({
    where: { id: userId },
    select: { role: true, allowSelfDayOffEdit: true },
  });
  if (actor?.role === 'TEAM_LEADER' && !actor.allowSelfDayOffEdit) {
    res.status(403).json({ error: '관리자에 의해 본인 휴무일 등록이 비활성화되어 있습니다.' });
    return;
  }
  const { date } = req.query as { date?: string };
  if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    res.status(400).json({ error: '유효한 날짜(yyyy-mm-dd)를 입력해주세요.' });
    return;
  }
  const d = new Date(`${date}T12:00:00+09:00`);
  await prisma.userDayOff.deleteMany({
    where: { teamLeaderId: userId, date: d, selfRegistered: true },
  });
  res.json({ ok: true });
});

function sortPersonNames(names: string[]): string[] {
  return [...names].sort((a, b) => a.localeCompare(b, 'ko'));
}

function firstTeamMemberIdByName(members: Array<{ id: string; name: string }>): Map<string, string> {
  const idByName = new Map<string, string>();
  for (const m of members) {
    if (!idByName.has(m.name)) idByName.set(m.name, m.id);
  }
  return idByName;
}

function kstDateKey(d: Date): string {
  return dateToYmdKst(d);
}

function resolveScheduleRangeYmd(start?: string, end?: string): { startYmd: string; endYmd: string; startDate: Date; endDate: Date } {
  if (start && YMD.test(start) && end && YMD.test(end)) {
    const startBounds = kstDayRangeYmd(start)!;
    const endBounds = kstDayRangeYmd(end)!;
    return { startYmd: start, endYmd: end, startDate: startBounds.gte, endDate: endBounds.lte };
  }
  const monthRange = kstMonthRangeYm(kstTodayYmd().slice(0, 7))!;
  return {
    startYmd: dateToYmdKst(monthRange.gte),
    endYmd: dateToYmdKst(monthRange.lte),
    startDate: monthRange.gte,
    endDate: monthRange.lte,
  };
}

/** 관리자: 팀장·팀원 휴무를 월 캘린더에 표시하기 위한 집계 */
router.get('/team-calendar', authMiddleware, adminOnly, async (req, res) => {
  const tenantId = getTenantIdFromAuth((req as unknown as { user: AuthPayload }).user);
  if (!tenantId) {
    res.status(403).json({ error: '테넌트 업무 세션이 필요합니다.' });
    return;
  }
  const { start, end } = req.query as { start?: string; end?: string };
  const { startYmd, endYmd, startDate, endDate } = resolveScheduleRangeYmd(start, end);

  const [userDayOffRows, memberDayOffRows, activeTeamLeaders, marketerDayOffRows] = await Promise.all([
    prisma.userDayOff.findMany({
      where: {
        date: { gte: startDate, lte: endDate },
        teamLeader: { tenantId, isActive: true, role: 'TEAM_LEADER' },
      },
      select: {
        date: true,
        createdAt: true,
        teamLeader: { select: { id: true, name: true, hireDate: true, resignationDate: true } },
      },
    }),
    prisma.teamMemberDayOff.findMany({
      where: {
        date: { gte: startDate, lte: endDate },
        teamMember: { isActive: true, OR: [{ team: { tenantId } }, { crewGroupMembers: { some: { group: { tenantId } } } }] },
      },
      select: {
        date: true,
        teamMember: { select: { id: true, name: true, hireDate: true, resignationDate: true } },
      },
    }),
    prisma.user.findMany({
      where: { tenantId, isActive: true, role: 'TEAM_LEADER' },
      select: { id: true, name: true, hireDate: true, resignationDate: true },
      orderBy: { name: 'asc' },
    }),
    prisma.userDayOff.findMany({
      where: {
        date: { gte: startDate, lte: endDate },
        teamLeader: { tenantId, isActive: true, role: 'MARKETER' },
      },
      select: { date: true, teamLeader: { select: { id: true, name: true } } },
    }),
  ]);

  const byDate: Record<
    string,
    {
      teamLeaderOffs: { id: string; name: string }[];
      teamMemberOffs: { id: string; name: string }[];
      marketerOffs: { id: string; name: string }[];
    }
  > = {};

  for (const key of kstYmdKeysInRange(startYmd, endYmd)) {
    byDate[key] = { teamLeaderOffs: [], teamMemberOffs: [], marketerOffs: [] };
  }
  for (const row of marketerDayOffRows) {
    const key = kstDateKey(row.date);
    if (!byDate[key]) continue;
    byDate[key].marketerOffs.push({ id: row.teamLeader.id, name: row.teamLeader.name });
  }
  for (const k of Object.keys(byDate)) {
    byDate[k].marketerOffs.sort((a, b) => a.name.localeCompare(b.name, 'ko'));
  }

  const leaderByDay = new Map<string, Map<string, { id: string; name: string }>>();
  for (const row of userDayOffRows) {
    const key = kstDateKey(row.date);
    if (!byDate[key]) continue;
    if (
      !isUserEmployedOnYmd(row.teamLeader.hireDate, row.teamLeader.resignationDate, key)
    ) {
      continue;
    }
    if (!leaderByDay.has(key)) leaderByDay.set(key, new Map());
    leaderByDay.get(key)!.set(row.teamLeader.id, {
      id: row.teamLeader.id,
      name: row.teamLeader.name,
    });
  }
  for (const [k, map] of leaderByDay) {
    if (!byDate[k]) continue;
    byDate[k].teamLeaderOffs = [...map.values()].sort((a, b) => a.name.localeCompare(b.name, 'ko'));
  }

  const memberByDay = new Map<string, Map<string, { id: string; name: string }>>();
  for (const row of memberDayOffRows) {
    const key = kstDateKey(row.date);
    if (!byDate[key]) continue;
    if (
      !isUserEmployedOnYmd(row.teamMember.hireDate, row.teamMember.resignationDate, key)
    ) {
      continue;
    }
    if (!memberByDay.has(key)) memberByDay.set(key, new Map());
    memberByDay.get(key)!.set(row.teamMember.id, {
      id: row.teamMember.id,
      name: row.teamMember.name,
    });
  }
  for (const [k, map] of memberByDay) {
    if (!byDate[k]) continue;
    byDate[k].teamMemberOffs = [...map.values()].sort((a, b) => a.name.localeCompare(b.name, 'ko'));
  }

  const leaderMonthMap = new Map<
    string,
    { id: string; name: string; entries: Array<{ date: string; registeredAt: string }> }
  >();
  for (const row of userDayOffRows) {
    const entryDate = kstDateKey(row.date);
    if (
      !isUserEmployedOnYmd(row.teamLeader.hireDate, row.teamLeader.resignationDate, entryDate)
    ) {
      continue;
    }
    const id = row.teamLeader.id;
    if (!leaderMonthMap.has(id)) {
      leaderMonthMap.set(id, { id, name: row.teamLeader.name, entries: [] });
    }
    leaderMonthMap.get(id)!.entries.push({
      date: entryDate,
      registeredAt: row.createdAt.toISOString(),
    });
  }
  for (const v of leaderMonthMap.values()) {
    v.entries.sort((a, b) => a.date.localeCompare(b.date));
  }
  const withOffs = [...leaderMonthMap.values()]
    .map((x) => ({
      id: x.id,
      name: x.name,
      totalDays: x.entries.length,
      entries: x.entries,
    }))
    .sort((a, b) => a.name.localeCompare(b.name, 'ko'));
  const withOffIds = new Set(withOffs.map((x) => x.id));
  const noOffThisMonth = activeTeamLeaders
    .filter((l) =>
      employmentOverlapsMonthKst(l.hireDate, l.resignationDate, startYmd, endYmd)
    )
    .filter((l) => !withOffIds.has(l.id))
    .map((l) => ({ id: l.id, name: l.name }));

  res.json({
    byDate,
    teamLeaderMonth: { withOffs, noOffThisMonth },
  });
});

/** 관리자: 날짜별 휴무/근무 현황 */
// CRM 접수란 희망일 아래 「그날 배정 가능 팀장 수」도 이 숫자를 읽는다(읽기 전용) — crm.view 도 허용
router.get('/schedule-stats', authMiddleware, requireStaffPermission('schedule.edit.inquiry', 'crm.view'), async (req, res) => {
  const tenantId = await resolveTenantIdFromAuth((req as unknown as { user: AuthPayload }).user);
  if (!tenantId) {
    res.status(403).json({ error: '테넌트 업무 세션이 필요합니다.' });
    return;
  }
  const { start, end } = req.query as { start?: string; end?: string };
  const { startYmd, endYmd, startDate, endDate } = resolveScheduleRangeYmd(start, end);

  const statsCacheKey = `ss:${tenantId}:${startYmd}:${endYmd}`;
  const statsCached = scheduleStatsCache.get(statsCacheKey);
  if (statsCached) {
    res.json(statsCached);
    return;
  }
  const payload = await buildScheduleStats(tenantId, { startYmd, endYmd, startDate, endDate });
  scheduleStatsCache.set(statsCacheKey, payload);
  res.json(payload);
});

/** 날짜별 자리(TO)·팀원 가용 통계 — 스케줄 화면과 AI 상담봇이 같은 숫자를 쓴다 */
export async function buildScheduleStats(tenantId: string, range: { startYmd: string; endYmd: string; startDate: Date; endDate: Date }): Promise<ScheduleStatsPayload> {
  const { startYmd, endYmd, startDate, endDate } = range;
  const [
    teamLeaders,
    dayOffs,
    inquiries,
    activeTeamMembers,
    leaderSlots,
    crewAvailableRowsByDate,
    closureRows,
    slotToAdjustmentRows,
    asCsRows,
  ] = await Promise.all([
    prisma.user.findMany({
      where: { tenantId, role: 'TEAM_LEADER', isActive: true },
      select: { id: true, name: true, hireDate: true, resignationDate: true },
    }),
    prisma.userDayOff.findMany({
      where: {
        date: { gte: startDate, lte: endDate },
        teamLeader: { tenantId, isActive: true, role: 'TEAM_LEADER' },
      },
      include: { teamLeader: { select: { id: true, name: true } } },
    }),
    prisma.inquiry.findMany({
      where: {
        tenantId,
        ...inquiryActiveOnlyWhere(),
        preferredDate: { gte: startDate, lte: endDate },
        /** 취소·보류는 슬롯·팀원 수요 집계에서 제외(스케줄 목록에는 포함) */
        status: { notIn: ['CANCELLED', 'ON_HOLD'] },
      },
      select: {
        id: true,
        preferredDate: true,
        preferredTime: true,
        betweenScheduleSlot: true,
        crewMemberCount: true,
        crewMemberNote: true,
        assignments: {
          select: {
            teamLeaderId: true,
            teamLeader: { select: { role: true } },
          },
        },
      },
    }),
    prisma.teamMember.findMany({
      where: tenantActiveTeamMemberWhere(tenantId),
      select: { id: true, name: true, hireDate: true, resignationDate: true, sortOrder: true, createdAt: true },
      orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
    }),
    prisma.scheduleDayLeaderSlot.findMany({
      where: { tenantId, date: { gte: startDate, lte: endDate } },
    }),
    listAvailableFieldStaffByDateRange(prisma, startDate, endDate, tenantId),
    prisma.scheduleDayClosure.findMany({
      where: { tenantId, date: { gte: startDate, lte: endDate } },
      select: { date: true, scope: true },
    }),
    prisma.scheduleDaySlotToAdjustment.findMany({
      where: { tenantId, date: { gte: startDate, lte: endDate } },
      select: { date: true, morningDelta: true, afternoonDelta: true },
    }),
    prisma.csReport.findMany({
      where: {
        tenantId,
        asServiceDate: { gte: startDate, lte: endDate },
      },
      select: {
        id: true,
        customerName: true,
        customerPhone: true,
        content: true,
        status: true,
        inquiryId: true,
        asServiceDate: true,
        inquiry: { select: { inquiryNumber: true } },
      },
    }),
  ]);

  const [shareMetaByInquiryId, dbListingRows] = await Promise.all([
    loadShareMetaMapForInquiries(
      tenantId,
      inquiries.map((inv) => inv.id),
    ),
    attachDbListingMetaToInquiries(tenantId, inquiries.map((inv) => ({ id: inv.id }))),
  ]);
  const dbListingByInquiryId = new Map(dbListingRows.map((row) => [row.id, row.dbListing] as const));
  const inquiryCountsForTo = (inv: (typeof inquiries)[number]) =>
    inquiryCountsForInternalToSlot({
      assignments: inv.assignments,
      tenantShare: shareMetaByInquiryId.get(inv.id) ?? null,
      dbListing: dbListingByInquiryId.get(inv.id) ?? null,
    });

  const toDateKey = kstDateKey;
  const memberIdByName = firstTeamMemberIdByName(activeTeamMembers);

  const byDate: Record<
    string,
    {
      offCount: number;
      offNames: string[];
      workingCount: number;
      totalTeamLeaders: number;
      assignedCount: number;
      availableNames: string[];
      availableMorningNames: string[];
      availableAfternoonNames: string[];
      /** 오전·오후 슬롯 근무 가능 팀장 이름(표시용) */
      morningWorkingNames: string[];
      afternoonWorkingNames: string[];
      /** 당일 근무 가능 팀원 이름(표시용). TO 건수와 별개 */
      workingMemberNames: string[];
      availableMorningMemberNames: string[];
      availableAfternoonMemberNames: string[];
      availableMorningLeaderIds: string[];
      availableAfternoonLeaderIds: string[];
      /** 휴무·근무 팀장 id — 추가 캘린더에서 담당 팀장만 골라 보여 줄 때 사용 */
      offLeaderIds: string[];
      morningWorkingLeaderIds: string[];
      afternoonWorkingLeaderIds: string[];
      /** 오전 슬롯 소진 건수(일반 오전 + 사이청소→오전 확정) */
      morningOccupied: number;
      /** 오후 슬롯 소진 건수 */
      afternoonOccupied: number;
      /** 사이청소 중 팀장·타업체 미배정 건수(캘린더 ⚡ 사이) */
      sideCleaningOrderCount: number;
      /** 위 미배정 사이청소 중 오전/오후 미확정 건수 */
      sideCleaningUnconfirmedCount: number;
      /** 조율 중 팀장·타업체 미배정 건수(캘린더 조율 배지) */
      coordinationOrderCount: number;
      /** 위 미배정 조율 중 오전/오후 미확정 건수 */
      coordinationUnconfirmedCount: number;
      unassignedTotal: number;
      assignableMorning: number;
      assignableAfternoonSlot: number;
      manualClosed?: boolean;
      /** 당일 휴무 제외 활성 팀원 수 */
      crewAvailable?: number;
      /** 당일 휴무인 활성 팀원 수 */
      crewDayOffCount?: number;
      /** 해당일 접수 팀원 투입 단위 합(취소 제외, 미입력 접수는 0단위) */
      crewDemand?: number;
      /** 팀원 투입 잔여(명) */
      crewRemaining?: number;
      /** 팀원 잔여로 받을 수 있는 표준(팀원 2명) 접수 건수 상한(참고) */
      additionalStandardJobsByCrew?: number;
      /** 휴무일 기준 + 수동 슬롯 반영 오전·오후 근무 가능 팀장 수 */
      morningWorkingCount?: number;
      afternoonWorkingCount?: number;
      /** 관리자 일정 마감 범위 */
      closureScope?: 'FULL' | 'MORNING' | 'AFTERNOON';
      /** 표시 보정 적용 전(시스템 계산·마감 반영) 오전 잔여 슬롯 */
      computedAssignableMorning?: number;
      /** 표시 보정 적용 전 오후 잔여 슬롯 */
      computedAssignableAfternoonSlot?: number;
      /** 오전 TO 표시에 가산한 보정치 */
      slotToMorningAdjustment?: number;
      /** 오후 TO 표시에 가산한 보정치 */
      slotToAfternoonAdjustment?: number;
    }
  > = {};

  const leaderSlotByKey = new Map<string, Map<string, { morning: boolean; afternoon: boolean }>>();
  for (const row of leaderSlots) {
    const k = toDateKey(row.date);
    if (!leaderSlotByKey.has(k)) leaderSlotByKey.set(k, new Map());
    leaderSlotByKey.get(k)!.set(row.teamLeaderId, {
      morning: row.morningAvailable,
      afternoon: row.afternoonAvailable,
    });
  }

  for (const key of kstYmdKeysInRange(startYmd, endYmd)) {
    const dayLeaders = teamLeaders.filter((t) =>
      isUserEmployedOnYmd(t.hireDate, t.resignationDate, key)
    );
    const dayLeaderIds = new Set(dayLeaders.map((t) => t.id));
    const dayOffList = dayOffs.filter(
      (o) => toDateKey(o.date) === key && dayLeaderIds.has(o.teamLeaderId)
    );
    const offNames = dayOffList.map((o) => o.teamLeader.name);
    const offIds = new Set(dayOffList.map((o) => o.teamLeaderId));

    const slotMap = leaderSlotByKey.get(key);
    const leaderSlotsFor = (tid: string) => {
      const o = slotMap?.get(tid);
      return resolveLeaderMorningAfternoon(
        offIds.has(tid),
        o ? { morningAvailable: o.morning, afternoonAvailable: o.afternoon } : null
      );
    };

    const morningWorkingCount = dayLeaders.filter((t) => leaderSlotsFor(t.id).morning).length;
    const afternoonWorkingCount = dayLeaders.filter((t) => leaderSlotsFor(t.id).afternoon).length;
    const workingCount = dayLeaders.filter((t) => {
      const s = leaderSlotsFor(t.id);
      return s.morning || s.afternoon;
    }).length;

    const dayInquiries = inquiries.filter(
      (inv) => inv.preferredDate && toDateKey(inv.preferredDate) === key
    );

    const assignedIds = new Set<string>();
    for (const inv of dayInquiries) {
      for (const a of inv.assignments) {
        assignedIds.add(a.teamLeaderId);
      }
    }
    const availableLeaders = dayLeaders.filter((t) => {
      const s = leaderSlotsFor(t.id);
      return (s.morning || s.afternoon) && !assignedIds.has(t.id);
    });

    let morningOccupied = 0;
    let afternoonOccupied = 0;
    let sideCleaningOrderCount = 0;
    let sideCleaningUnconfirmedCount = 0;
    let coordinationOrderCount = 0;
    let coordinationUnconfirmedCount = 0;
    for (const inv of dayInquiries) {
      if (countsForSideCleaningCalendarBadge(inv) && inquiryCountsForTo(inv)) {
        sideCleaningOrderCount += 1;
        if (inv.betweenScheduleSlot == null || inv.betweenScheduleSlot === '') {
          sideCleaningUnconfirmedCount += 1;
        }
      }
      if (countsForCoordinationCalendarBadge(inv) && inquiryCountsForTo(inv)) {
        coordinationOrderCount += 1;
        if (inv.betweenScheduleSlot == null || inv.betweenScheduleSlot === '') {
          coordinationUnconfirmedCount += 1;
        }
      }
      if (!inquiryCountsForTo(inv)) continue;
      const internalLeaderCount = inv.assignments.filter((a) => a.teamLeader.role === 'TEAM_LEADER').length;
      const slotWeight = internalLeaderCount > 0 ? internalLeaderCount : 1;
      if (consumesMorningSlot(inv)) morningOccupied += slotWeight;
      if (consumesAfternoonSlot(inv)) afternoonOccupied += slotWeight;
    }

    const morningAssignedIds = new Set<string>();
    for (const inv of dayInquiries) {
      if (!consumesMorningSlot(inv)) continue;
      if (!inquiryCountsForTo(inv)) continue;
      for (const a of inv.assignments) {
        if (a.teamLeader.role !== 'TEAM_LEADER' && a.teamLeader.role !== 'ADMIN') continue;
        morningAssignedIds.add(a.teamLeaderId);
      }
    }
    const afternoonAssignedIds = new Set<string>();
    for (const inv of dayInquiries) {
      if (!consumesAfternoonSlot(inv)) continue;
      if (!inquiryCountsForTo(inv)) continue;
      for (const a of inv.assignments) {
        if (a.teamLeader.role !== 'TEAM_LEADER' && a.teamLeader.role !== 'ADMIN') continue;
        afternoonAssignedIds.add(a.teamLeaderId);
      }
    }

    const morningWorkingLeaders = dayLeaders.filter((t) => leaderSlotsFor(t.id).morning);
    const afternoonWorkingLeaders = dayLeaders.filter((t) => leaderSlotsFor(t.id).afternoon);

    const availableMembers = crewAvailableRowsByDate.get(key) ?? [];
    const morningAssignedMemberIds = new Set<string>();
    const afternoonAssignedMemberIds = new Set<string>();
    for (const inv of dayInquiries) {
      if (!inquiryCountsForTo(inv)) continue;
      const assignedMemberIds = parseCrewMemberNoteToNames(inv.crewMemberNote)
        .map((n) => memberIdByName.get(n))
        .filter((id): id is string => Boolean(id));
      if (consumesMorningSlot(inv)) {
        for (const id of assignedMemberIds) morningAssignedMemberIds.add(id);
      }
      if (consumesAfternoonSlot(inv)) {
        for (const id of assignedMemberIds) afternoonAssignedMemberIds.add(id);
      }
    }

    const workingMemberNames = sortPersonNames(availableMembers.map((m) => m.name));
    const availableMorningMemberNames = sortPersonNames(
      availableMembers.filter((m) => !morningAssignedMemberIds.has(m.id)).map((m) => m.name)
    );
    const availableAfternoonMemberNames = sortPersonNames(
      availableMembers.filter((m) => !afternoonAssignedMemberIds.has(m.id)).map((m) => m.name)
    );

    const morningWorkingNames = sortPersonNames(morningWorkingLeaders.map((t) => t.name));
    const afternoonWorkingNames = sortPersonNames(afternoonWorkingLeaders.map((t) => t.name));

    const availableMorningLeaders = dayLeaders.filter(
      (t) => leaderSlotsFor(t.id).morning && !morningAssignedIds.has(t.id)
    );
    const availableAfternoonLeaders = dayLeaders.filter(
      (t) => leaderSlotsFor(t.id).afternoon && !afternoonAssignedIds.has(t.id)
    );

    const assignableMorning = morningWorkingCount - morningOccupied;
    const assignableAfternoonSlot = afternoonWorkingCount - afternoonOccupied;
    const unassignedTotal = assignableMorning + assignableAfternoonSlot;

    const crewAvailable = availableMembers.length;
    const crewDemand = dayInquiries
      .filter((inv) => inquiryCountsForTo(inv))
      .reduce((sum, inv) => sum + crewUnitsForInquiry(inv.crewMemberCount), 0);
    const crewRemaining = Math.max(0, crewAvailable - crewDemand);
    const additionalStandardJobsByCrew = Math.floor(crewRemaining / DEFAULT_CREW_UNITS_PER_INQUIRY);
    const employedMembersTotal = activeTeamMembers.filter((m) =>
      isUserEmployedOnYmd(m.hireDate, m.resignationDate, key)
    ).length;
    const crewDayOffCount = Math.max(0, employedMembersTotal - crewAvailable);

    byDate[key] = {
      offCount: offNames.length,
      offNames,
      workingCount,
      totalTeamLeaders: dayLeaders.length,
      assignedCount: assignedIds.size,
      availableNames: availableLeaders.map((t) => t.name),
      availableMorningNames: availableMorningLeaders.map((t) => t.name),
      availableAfternoonNames: availableAfternoonLeaders.map((t) => t.name),
      morningWorkingNames,
      afternoonWorkingNames,
      workingMemberNames,
      availableMorningMemberNames,
      availableAfternoonMemberNames,
      availableMorningLeaderIds: availableMorningLeaders.map((t) => t.id),
      availableAfternoonLeaderIds: availableAfternoonLeaders.map((t) => t.id),
      offLeaderIds: dayOffList.map((o) => o.teamLeaderId),
      morningWorkingLeaderIds: morningWorkingLeaders.map((t) => t.id),
      afternoonWorkingLeaderIds: afternoonWorkingLeaders.map((t) => t.id),
      morningOccupied,
      afternoonOccupied,
      sideCleaningOrderCount,
      sideCleaningUnconfirmedCount,
      coordinationOrderCount,
      coordinationUnconfirmedCount,
      unassignedTotal,
      assignableMorning,
      assignableAfternoonSlot,
      crewAvailable,
      crewDayOffCount,
      crewDemand,
      crewRemaining,
      additionalStandardJobsByCrew,
      morningWorkingCount,
      afternoonWorkingCount,
    };
  }

  /** closureRows는 위 Promise.all에서 함께 조회 완료 */
  const closureByKey = new Map<string, 'FULL' | 'MORNING' | 'AFTERNOON'>();
  for (const row of closureRows) {
    closureByKey.set(toDateKey(row.date), row.scope);
  }
  for (const key of Object.keys(byDate)) {
    const scope = closureByKey.get(key);
    if (!scope) continue;
    const cur = byDate[key];
    if (scope === 'FULL') {
      byDate[key] = {
        ...cur,
        assignableMorning: 0,
        assignableAfternoonSlot: 0,
        unassignedTotal: 0,
        availableMorningNames: [],
        availableAfternoonNames: [],
        availableMorningMemberNames: [],
        availableAfternoonMemberNames: [],
        availableMorningLeaderIds: [],
        availableAfternoonLeaderIds: [],
        availableNames: [],
        crewAvailable: 0,
        crewDemand: cur.crewDemand ?? 0,
        crewRemaining: 0,
        additionalStandardJobsByCrew: 0,
        manualClosed: true,
        closureScope: 'FULL',
      };
    } else if (scope === 'MORNING') {
      byDate[key] = {
        ...cur,
        assignableMorning: 0,
        unassignedTotal: cur.assignableAfternoonSlot ?? 0,
        availableMorningNames: [],
        availableMorningMemberNames: [],
        availableMorningLeaderIds: [],
        manualClosed: false,
        closureScope: 'MORNING',
      };
    } else if (scope === 'AFTERNOON') {
      byDate[key] = {
        ...cur,
        assignableAfternoonSlot: 0,
        unassignedTotal: cur.assignableMorning ?? 0,
        availableAfternoonNames: [],
        availableAfternoonMemberNames: [],
        availableAfternoonLeaderIds: [],
        manualClosed: false,
        closureScope: 'AFTERNOON',
      };
    }
  }

  const slotAdjByKey = new Map<string, { morningDelta: number; afternoonDelta: number }>();
  for (const row of slotToAdjustmentRows) {
    slotAdjByKey.set(toDateKey(row.date), {
      morningDelta: row.morningDelta,
      afternoonDelta: row.afternoonDelta,
    });
  }
  for (const key of Object.keys(byDate)) {
    const cur = byDate[key];
    const adj = slotAdjByKey.get(key) ?? { morningDelta: 0, afternoonDelta: 0 };
    const baseAm = cur.assignableMorning;
    const basePm = cur.assignableAfternoonSlot;
    const am = baseAm + adj.morningDelta;
    const pm = basePm + adj.afternoonDelta;
    byDate[key] = {
      ...cur,
      computedAssignableMorning: baseAm,
      computedAssignableAfternoonSlot: basePm,
      slotToMorningAdjustment: adj.morningDelta,
      slotToAfternoonAdjustment: adj.afternoonDelta,
      assignableMorning: am,
      assignableAfternoonSlot: pm,
      unassignedTotal: am + pm,
    };
  }

  const asCsByDate: Record<
    string,
    Array<{
      id: string;
      customerName: string;
      customerPhone: string;
      content: string;
      status: string;
      inquiryId: string | null;
      inquiryNumber: string | null;
    }>
  > = {};
  for (const row of asCsRows) {
    if (!row.asServiceDate) continue;
    const key = kstText(row.asServiceDate).slice(0, 10);
    if (!asCsByDate[key]) asCsByDate[key] = [];
    const preview =
      row.content.length > 120 ? `${row.content.slice(0, 118)}…` : row.content;
    asCsByDate[key].push({
      id: row.id,
      customerName: row.customerName,
      customerPhone: row.customerPhone,
      content: preview,
      status: row.status,
      inquiryId: row.inquiryId,
      inquiryNumber: row.inquiry?.inquiryNumber ?? null,
    });
  }

  const payload: ScheduleStatsPayload = { byDate, asCsByDate };
  return payload;
}

/** 하루 자리(TO) — 상담봇이 「그날 오전·오후 자리」를 볼 때 */
export type ScheduleDayTo = {
  assignableMorning: number;
  assignableAfternoonSlot: number;
  morningWorkingCount: number;
  afternoonWorkingCount: number;
  morningOccupied: number;
  afternoonOccupied: number;
  closureScope?: 'FULL' | 'MORNING' | 'AFTERNOON' | null;
};
export async function scheduleDayTo(tenantId: string, ymd: string): Promise<ScheduleDayTo | null> {
  if (!YMD.test(ymd)) return null;
  const bounds = kstDayRangeYmd(ymd);
  if (!bounds) return null;
  const key = `ss:${tenantId}:${ymd}:${ymd}`;
  const payload = scheduleStatsCache.get(key) ?? (await buildScheduleStats(tenantId, { startYmd: ymd, endYmd: ymd, startDate: bounds.gte, endDate: bounds.lte }));
  scheduleStatsCache.set(key, payload);
  const row = payload.byDate[ymd] as ScheduleDayTo | undefined;
  return row ?? null;
}

const SLOT_ADJ_LIMIT = 300;

router.put('/schedule-slot-to-adjustment', authMiddleware, requireStaffPermission('schedule.dayAvailability'), async (req, res) => {
  const tenantId = getTenantIdFromAuth((req as unknown as { user: AuthPayload }).user);
  if (!tenantId) {
    res.status(403).json({ error: '테넌트 업무 세션이 필요합니다.' });
    return;
  }
  const body = req.body as { date?: string; morningDelta?: unknown; afternoonDelta?: unknown };
  const { date } = body;
  if (!date || !YMD.test(date)) {
    res.status(400).json({ error: '유효한 날짜(yyyy-mm-dd)를 입력해주세요.' });
    return;
  }
  const nm = Math.trunc(Number(body.morningDelta));
  const np = Math.trunc(Number(body.afternoonDelta));
  if (!Number.isFinite(nm) || !Number.isFinite(np)) {
    res.status(400).json({ error: '보정값은 정수여야 합니다.' });
    return;
  }
  if (Math.abs(nm) > SLOT_ADJ_LIMIT || Math.abs(np) > SLOT_ADJ_LIMIT) {
    res.status(400).json({ error: `표시 보정은 -${SLOT_ADJ_LIMIT} ~ +${SLOT_ADJ_LIMIT} 범위입니다.` });
    return;
  }

  const d = new Date(`${date}T12:00:00+09:00`);
  if (nm === 0 && np === 0) {
    await prisma.scheduleDaySlotToAdjustment.deleteMany({ where: { tenantId, date: d } });
  } else {
    await prisma.scheduleDaySlotToAdjustment.upsert({
      where: { tenantId_date: { tenantId, date: d } },
      create: { tenantId, date: d, morningDelta: nm, afternoonDelta: np },
      update: { morningDelta: nm, afternoonDelta: np },
    });
  }

  scheduleStatsCache.deleteByPrefix(`ss:${tenantId}:`);
  res.json({ ok: true });
});

/** 관리·마케터: 해당일 팀장 휴무(강제·해제) 편집용 목록 */
router.get('/team-leader-day-offs', authMiddleware, requireStaffPermission('schedule.dayAvailability'), async (req, res) => {
  const tenantId = getTenantIdFromAuth((req as unknown as { user: AuthPayload }).user);
  if (!tenantId) {
    res.status(403).json({ error: '테넌트 업무 세션이 필요합니다.' });
    return;
  }
  const { date } = req.query as { date?: string };
  if (!date || !YMD.test(date)) {
    res.status(400).json({ error: '유효한 날짜(yyyy-mm-dd)를 입력해주세요.' });
    return;
  }
  const d = new Date(`${date}T12:00:00+09:00`);
  const [teamLeadersRaw, dayOffRows] = await Promise.all([
    prisma.user.findMany({
      where: { tenantId, role: 'TEAM_LEADER', isActive: true },
      select: { id: true, name: true, hireDate: true, resignationDate: true },
      orderBy: { name: 'asc' },
    }),
    prisma.userDayOff.findMany({
      where: { date: d, teamLeader: { tenantId, isActive: true, role: 'TEAM_LEADER' } },
      select: { teamLeaderId: true },
    }),
  ]);
  const offIds = new Set(dayOffRows.map((r) => r.teamLeaderId));
  const leaders = teamLeadersRaw
    .filter((u) => isUserEmployedOnYmd(u.hireDate, u.resignationDate, date))
    .map((u) => ({ id: u.id, name: u.name, dayOff: offIds.has(u.id) }));
  res.json({ date, leaders });
});

/** 관리·마케터: 해당일 팀장 휴무 일괄 저장 — 슬롯 계산(userDayOff)에 즉시 반영 */
router.put('/team-leader-day-offs', authMiddleware, requireStaffPermission('schedule.dayAvailability'), async (req, res) => {
  const tenantId = getTenantIdFromAuth((req as unknown as { user: AuthPayload }).user);
  if (!tenantId) {
    res.status(403).json({ error: '테넌트 업무 세션이 필요합니다.' });
    return;
  }
  const body = req.body as {
    date?: string;
    leaders?: Array<{ teamLeaderId?: string; dayOff?: boolean }>;
  };
  if (!body.date || !YMD.test(body.date)) {
    res.status(400).json({ error: '유효한 날짜(yyyy-mm-dd)를 입력해주세요.' });
    return;
  }
  const items = Array.isArray(body.leaders) ? body.leaders : [];
  const d = new Date(`${body.date}T12:00:00+09:00`);
  const ymd = body.date;

  const leaderIds = [...new Set(items.map((x) => x.teamLeaderId?.trim()).filter(Boolean))] as string[];
  if (leaderIds.length > 0) {
    const valid = await prisma.user.findMany({
      where: {
        tenantId,
        id: { in: leaderIds },
        role: 'TEAM_LEADER',
        isActive: true,
      },
      select: { id: true, hireDate: true, resignationDate: true },
    });
    const validSet = new Set(
      valid.filter((u) => isUserEmployedOnYmd(u.hireDate, u.resignationDate, ymd)).map((u) => u.id),
    );
    for (const id of leaderIds) {
      if (!validSet.has(id)) {
        res.status(400).json({ error: '유효하지 않은 팀장입니다.' });
        return;
      }
    }
  }

  await prisma.$transaction(async (tx) => {
    for (const row of items) {
      const teamLeaderId = row.teamLeaderId?.trim();
      if (!teamLeaderId) continue;
      if (row.dayOff) {
        await tx.userDayOff.upsert({
          where: { teamLeaderId_date: { teamLeaderId, date: d } },
          create: { teamLeaderId, date: d, adminSlotAdjust: true, selfRegistered: false },
          update: { adminSlotAdjust: true },
        });
        await tx.scheduleDayLeaderSlot.deleteMany({
          where: { tenantId, date: d, teamLeaderId },
        });
      } else {
        await tx.userDayOff.deleteMany({
          where: { teamLeaderId, date: d, adminSlotAdjust: true, selfRegistered: false },
        });
        await tx.userDayOff.updateMany({
          where: { teamLeaderId, date: d, adminSlotAdjust: true, selfRegistered: true },
          data: { adminSlotAdjust: false },
        });
      }
    }
  });

  scheduleStatsCache.deleteByPrefix(`ss:${tenantId}:`);
  const notifyIds = leaderIds.filter((id) => items.some((row) => row.teamLeaderId?.trim() === id));
  if (notifyIds.length > 0) notifyInboxRefresh(notifyIds);
  res.json({ ok: true });
});

/** 관리자: 팀장·마케터 휴무 직접 설정 — 사람 목록과 월 휴무일 */
const STAFF_DAY_OFF_ROLES = ['TEAM_LEADER', 'MARKETER'] as const;
type StaffDayOffRole = (typeof STAFF_DAY_OFF_ROLES)[number];

function parseStaffDayOffRole(v: unknown): StaffDayOffRole | null {
  return typeof v === 'string' && (STAFF_DAY_OFF_ROLES as readonly string[]).includes(v) ? (v as StaffDayOffRole) : null;
}

router.get('/staff-day-offs', authMiddleware, adminOnly, async (req, res) => {
  const tenantId = getTenantIdFromAuth((req as unknown as { user: AuthPayload }).user);
  if (!tenantId) {
    res.status(403).json({ error: '테넌트 업무 세션이 필요합니다.' });
    return;
  }
  const role = parseStaffDayOffRole(req.query.role);
  if (!role) {
    res.status(400).json({ error: '팀장 또는 마케터를 선택해 주세요.' });
    return;
  }
  const { start, end } = req.query as { start?: string; end?: string };
  const { startYmd, endYmd, startDate, endDate } = resolveScheduleRangeYmd(start, end);
  const [people, rows] = await Promise.all([
    prisma.user.findMany({
      where: { tenantId, role, isActive: true },
      select: { id: true, name: true, hireDate: true, resignationDate: true },
      orderBy: { name: 'asc' },
    }),
    prisma.userDayOff.findMany({
      where: {
        date: { gte: startDate, lte: endDate },
        teamLeader: { tenantId, role, isActive: true },
        ...(role === 'TEAM_LEADER' ? { selfRegistered: true } : {}),
      },
      select: { teamLeaderId: true, date: true },
    }),
  ]);
  const offsByUser: Record<string, string[]> = {};
  for (const r of rows) {
    (offsByUser[r.teamLeaderId] ??= []).push(kstDateKey(r.date));
  }
  for (const k of Object.keys(offsByUser)) offsByUser[k].sort();
  res.json({
    role,
    start: startYmd,
    end: endYmd,
    people: people
      .filter((u) => employmentOverlapsMonthKst(u.hireDate, u.resignationDate, startYmd, endYmd))
      .map((u) => ({ id: u.id, name: u.name })),
    offsByUser,
  });
});

/** 관리자: 팀장·마케터 휴무 직접 추가·해제 (팀장은 본인 등록 휴무와 같은 휴무로 저장) */
router.put('/staff-day-offs', authMiddleware, adminOnly, async (req, res) => {
  const tenantId = getTenantIdFromAuth((req as unknown as { user: AuthPayload }).user);
  if (!tenantId) {
    res.status(403).json({ error: '테넌트 업무 세션이 필요합니다.' });
    return;
  }
  const body = req.body as { userId?: string; add?: unknown; remove?: unknown };
  const userId = typeof body.userId === 'string' ? body.userId.trim() : '';
  const toList = (v: unknown) =>
    [...new Set((Array.isArray(v) ? v : []).filter((x): x is string => typeof x === 'string' && YMD.test(x)))];
  const add = toList(body.add);
  const remove = toList(body.remove).filter((d) => !add.includes(d));
  if (!userId || add.length + remove.length === 0) {
    res.status(400).json({ error: '사람과 날짜를 선택해 주세요.' });
    return;
  }
  if (add.length + remove.length > 120) {
    res.status(400).json({ error: '한 번에 120일까지 바꿀 수 있습니다.' });
    return;
  }
  const user = await prisma.user.findFirst({
    where: { id: userId, tenantId, isActive: true, role: { in: [...STAFF_DAY_OFF_ROLES] } },
    select: { id: true, role: true },
  });
  if (!user) {
    res.status(400).json({ error: '팀장 또는 마케터를 찾을 수 없습니다.' });
    return;
  }
  const toDate = (ymd: string) => new Date(`${ymd}T12:00:00+09:00`);
  await prisma.$transaction(async (tx) => {
    for (const ymd of add) {
      const d = toDate(ymd);
      await tx.userDayOff.upsert({
        where: { teamLeaderId_date: { teamLeaderId: userId, date: d } },
        create: { teamLeaderId: userId, date: d, adminSlotAdjust: false, selfRegistered: true },
        update: { selfRegistered: true },
      });
    }
    for (const ymd of remove) {
      const d = toDate(ymd);
      // 스케줄 「팀장조정」으로 뺀 날은 그대로 두고 휴무 표시만 끈다.
      await tx.userDayOff.updateMany({
        where: { teamLeaderId: userId, date: d, adminSlotAdjust: true },
        data: { selfRegistered: false },
      });
      await tx.userDayOff.deleteMany({
        where: { teamLeaderId: userId, date: d, adminSlotAdjust: false },
      });
    }
  });
  if (user.role === 'TEAM_LEADER') {
    scheduleStatsCache.deleteByPrefix(`ss:${tenantId}:`);
    notifyInboxRefresh([userId]);
  }
  res.json({ ok: true, added: add.length, removed: remove.length });
});

export default router;
