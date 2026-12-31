import type { UserCustomCalendarItem } from '../api/userCustomCalendars';
import type { ScheduleItem } from '../api/schedule';
import { addressMatchesRegions } from './regionMatch';
import { scheduleItemExternalCompanyIds } from './scheduleExternalCompany';

export function scheduleItemPartnerTenantIds(item: ScheduleItem): string[] {
  const share = item.tenantShare;
  if (!share || share.syncStatus !== 'ACTIVE') return [];
  const id = share.partnerTenantId?.trim();
  return id ? [id] : [];
}

export function matchesCustomCalendarRegion(
  item: Pick<ScheduleItem, 'address'>,
  cal: Pick<UserCustomCalendarItem, 'regions'>,
): boolean {
  return Array.isArray(cal.regions) && cal.regions.length > 0
    ? addressMatchesRegions(item.address, cal.regions)
    : false;
}

export function matchesCustomCalendarExternalCompany(
  item: ScheduleItem,
  cal: Pick<UserCustomCalendarItem, 'externalCompanyIds'>,
): boolean {
  return Array.isArray(cal.externalCompanyIds) && cal.externalCompanyIds.length > 0
    ? scheduleItemExternalCompanyIds(item).some((id) => cal.externalCompanyIds.includes(id))
    : false;
}

/** ACTIVE 파트너 연계(SOURCE·TARGET) — partnerTenantId 기준 */
export function matchesCustomCalendarPartnerTenant(
  item: ScheduleItem,
  cal: Pick<UserCustomCalendarItem, 'partnerTenantIds'>,
): boolean {
  return Array.isArray(cal.partnerTenantIds) && cal.partnerTenantIds.length > 0
    ? scheduleItemPartnerTenantIds(item).some((id) => cal.partnerTenantIds.includes(id))
    : false;
}

/** 지역·타업체·파트너 자동 매칭(수동 pin 제외) */
export function matchesCustomCalendarAutoFilter(
  item: ScheduleItem,
  cal: Pick<UserCustomCalendarItem, 'regions' | 'externalCompanyIds' | 'partnerTenantIds'>,
): boolean {
  return (
    matchesCustomCalendarRegion(item, cal) ||
    matchesCustomCalendarExternalCompany(item, cal) ||
    matchesCustomCalendarPartnerTenant(item, cal)
  );
}

type MovableCalendar = Pick<
  UserCustomCalendarItem,
  | 'id'
  | 'regions'
  | 'serviceZoneId'
  | 'externalCompanyIds'
  | 'partnerTenantIds'
  | 'pinnedInquiryIds'
  | 'movedInquiryIds'
  | 'movedAwayInquiryIds'
>;

/** 순수 지역(타업체·파트너 없음) — 지역별 캘린더. 서버 isRegionCalendar 와 같은 기준 */
export function isPureRegionCalendar(
  cal: Pick<UserCustomCalendarItem, 'regions' | 'externalCompanyIds' | 'partnerTenantIds' | 'serviceZoneId'>,
): boolean {
  const hasRegion = cal.regions.length > 0 || Boolean(cal.serviceZoneId);
  return hasRegion && cal.externalCompanyIds.length === 0 && cal.partnerTenantIds.length === 0;
}

/** 이 접수를 옮겨 놓은 지역별 캘린더(없으면 null) */
export function movedCalendarOfInquiry<
  T extends Pick<
    UserCustomCalendarItem,
    'regions' | 'externalCompanyIds' | 'partnerTenantIds' | 'serviceZoneId' | 'movedInquiryIds'
  >,
>(inquiryId: string | null | undefined, calendars: readonly T[]): T | null {
  if (!inquiryId) return null;
  return calendars.find((c) => isPureRegionCalendar(c) && c.movedInquiryIds.includes(inquiryId)) ?? null;
}

/**
 * 「옮기기」 — 한 지역별 캘린더로 옮긴 접수를 나머지 지역별 캘린더에서 숨기도록 표시해 둔다.
 * 캘린더 목록을 새로 받거나 일부를 바꿀 때마다 통과시킨다.
 */
export function linkMovedInquiries<T extends MovableCalendar>(calendars: readonly T[]): T[] {
  const regionCals = calendars.filter(isPureRegionCalendar);
  return calendars.map((cal) => {
    const away = isPureRegionCalendar(cal)
      ? regionCals.filter((c) => c.id !== cal.id).flatMap((c) => c.movedInquiryIds)
      : [];
    return { ...cal, movedAwayInquiryIds: away };
  });
}

export function matchesCustomCalendarFilter(
  item: ScheduleItem,
  cal: Pick<
    UserCustomCalendarItem,
    'regions' | 'externalCompanyIds' | 'partnerTenantIds' | 'pinnedInquiryIds'
  > & { movedAwayInquiryIds?: readonly string[] },
): boolean {
  if (Array.isArray(cal.pinnedInquiryIds) && cal.pinnedInquiryIds.includes(item.id)) {
    return true;
  }
  if (cal.movedAwayInquiryIds?.includes(item.id)) return false;
  return matchesCustomCalendarAutoFilter(item, cal);
}

export function isInquiryManuallyPinnedToCalendar(
  inquiryId: string,
  cal: Pick<UserCustomCalendarItem, 'pinnedInquiryIds'>,
): boolean {
  return Array.isArray(cal.pinnedInquiryIds) && cal.pinnedInquiryIds.includes(inquiryId);
}
