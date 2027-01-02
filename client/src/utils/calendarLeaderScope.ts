import type { ScheduleStatsByDate } from '../api/dayoffs';
import type { ScheduleItem } from '../api/schedule';
import type { UserCustomCalendarItem } from '../api/userCustomCalendars';
import { isPureRegionCalendar, matchesCustomCalendarFilter, movedCalendarOfInquiry } from './customCalendarMatch';
import type { RegionalDaySlotStats } from './regionalSlotStats';

type LeaderWithZones = { id: string; serviceZones?: Array<{ id: string }> | null };

function leadersInZones(zoneIds: ReadonlySet<string>, leaders: readonly LeaderWithZones[]): string[] {
  if (zoneIds.size === 0) return [];
  return leaders.filter((t) => t.serviceZones?.some((z) => zoneIds.has(z.id))).map((t) => t.id);
}

/** 캘린더에 직접 고른 담당 팀장 + 담당 그룹 팀장(그룹 인원이 바뀌면 따라감) */
export function leaderIdsOfCalendar(
  cal: Pick<UserCustomCalendarItem, 'leaderIds' | 'leaderZoneIds'> | null | undefined,
  leaders: readonly LeaderWithZones[],
): Set<string> {
  return new Set([...(cal?.leaderIds ?? []), ...leadersInZones(new Set(cal?.leaderZoneIds ?? []), leaders)]);
}

/** 담당 팀장·그룹 > 연결된 권역 */
function leaderIdsOfCalendarOrZone(cal: UserCustomCalendarItem, leaders: readonly LeaderWithZones[]): Set<string> {
  const own = leaderIdsOfCalendar(cal, leaders);
  if (own.size > 0) return own;
  const zid = cal.serviceZoneId?.trim();
  return new Set(leadersInZones(new Set(zid ? [zid] : []), leaders));
}

/**
 * 접수 수정 「담당 팀장」 목록에 먼저 보여 줄 팀장. null = 지역 기준이 없어 전원 표시.
 * 순서: 열어 둔 캘린더 담당 팀장 → 옮겨 둔 캘린더 → 열어 둔 권역 → 직접 고른 권역
 *      → 이 접수가 들어가는 내 지역 캘린더들 → 주소에 맞는 권역
 */
export function resolveAssignableLeaderScope(p: {
  calendarLeaderIds: readonly string[] | null;
  activeServiceZoneId: string | null;
  manualZoneId: string;
  /** 주소에 맞는 권역이 여러 개라 사람이 직접 고른 것인지 */
  manualZonePicked: boolean;
  pinnedZoneId: string | null;
  matchingZoneIds: readonly string[];
  item: ScheduleItem | null;
  address: string;
  calendars: readonly UserCustomCalendarItem[];
  leaders: readonly LeaderWithZones[];
}): Set<string> | null {
  const orNull = (s: Set<string>) => (s.size > 0 ? s : null);
  const byZones = (ids: readonly string[]) => orNull(new Set(leadersInZones(new Set(ids.filter(Boolean)), p.leaders)));

  if (p.calendarLeaderIds && p.calendarLeaderIds.length > 0) return new Set(p.calendarLeaderIds);
  const moved = movedCalendarOfInquiry(p.item?.id, p.calendars);
  if (moved) return orNull(leaderIdsOfCalendarOrZone(moved, p.leaders));
  if (p.activeServiceZoneId) return byZones([p.activeServiceZoneId]);
  if (p.manualZonePicked && p.manualZoneId) return byZones([p.manualZoneId]);

  if (p.item) {
    const target = { ...p.item, address: p.address } as ScheduleItem;
    const fromCalendars = new Set<string>();
    for (const cal of p.calendars) {
      if (!isPureRegionCalendar(cal) || !matchesCustomCalendarFilter(target, cal)) continue;
      for (const id of leaderIdsOfCalendarOrZone(cal, p.leaders)) fromCalendars.add(id);
    }
    if (fromCalendars.size > 0) return fromCalendars;
  }
  return byZones(p.pinnedZoneId ? [p.pinnedZoneId] : p.matchingZoneIds);
}

/**
 * 추가 캘린더 날짜 상세 — 그날 통계에서 이 캘린더 담당 팀장 것만 남긴다.
 * 서버가 팀장 id 를 내려 주지 않은 예전 응답이면 그대로 돌려준다. 팀원 정보는 지역 구분이 없어 그대로.
 */
export function scopeDayStatsToLeaders(
  stats: ScheduleStatsByDate,
  leaderIds: ReadonlySet<string>,
  leaderNameById: ReadonlyMap<string, string>,
  regional: RegionalDaySlotStats | null | undefined,
): ScheduleStatsByDate {
  if (!stats.offLeaderIds || !stats.morningWorkingLeaderIds || !stats.afternoonWorkingLeaderIds) return stats;
  const keep = (ids: readonly string[] | undefined) => (ids ?? []).filter((id) => leaderIds.has(id));
  const names = (ids: readonly string[]) =>
    ids.map((id) => leaderNameById.get(id) ?? '').filter(Boolean).sort((a, b) => a.localeCompare(b, 'ko'));
  const off = keep(stats.offLeaderIds);
  const am = keep(stats.morningWorkingLeaderIds);
  const pm = keep(stats.afternoonWorkingLeaderIds);
  const freeAm = keep(stats.availableMorningLeaderIds);
  const freePm = keep(stats.availableAfternoonLeaderIds);
  return {
    ...stats,
    offCount: off.length,
    offNames: names(off),
    offLeaderIds: off,
    morningWorkingLeaderIds: am,
    afternoonWorkingLeaderIds: pm,
    morningWorkingNames: names(am),
    afternoonWorkingNames: names(pm),
    morningWorkingCount: am.length,
    afternoonWorkingCount: pm.length,
    workingCount: new Set([...am, ...pm]).size,
    availableMorningLeaderIds: freeAm,
    availableAfternoonLeaderIds: freePm,
    availableMorningNames: names(freeAm),
    availableAfternoonNames: names(freePm),
    morningOccupied: regional?.morningOccupied ?? stats.morningOccupied,
    afternoonOccupied: regional?.afternoonOccupied ?? stats.afternoonOccupied,
    assignableMorning: regional?.assignableMorning ?? stats.assignableMorning,
    assignableAfternoonSlot: regional?.assignableAfternoonSlot ?? stats.assignableAfternoonSlot,
  };
}
