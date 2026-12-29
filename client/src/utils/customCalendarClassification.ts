import type { UserCustomCalendarItem } from '../api/userCustomCalendars';
import type { ScheduleItem } from '../api/schedule';
import { isInquiryManuallyPinnedToCalendar, matchesCustomCalendarFilter } from './customCalendarMatch';
import { allKoreanSidoRegionValues, isAllKoreanRegionsSelected } from '../constants/koreanCities';
import { inquiryBelongsOnRegionalCalendar } from './scheduleSlotOccupancy';

export type CustomCalendarTabRow = 'region' | 'company' | 'partner';

type CalendarShape = Pick<
  UserCustomCalendarItem,
  'regions' | 'externalCompanyIds' | 'partnerTenantIds' | 'serviceZoneId'
>;

/** 순수 지역(타업체·파트너 없음) — 지역 탭 줄 */
export function isPureRegionCalendar(cal: CalendarShape): boolean {
  const hasRegion = cal.regions.length > 0 || Boolean(cal.serviceZoneId);
  return hasRegion && cal.externalCompanyIds.length === 0 && cal.partnerTenantIds.length === 0;
}

/** 타업체 전용 — 업체 탭 줄 */
export function isCompanyTabCalendar(cal: CalendarShape): boolean {
  return cal.externalCompanyIds.length > 0 && cal.partnerTenantIds.length === 0;
}

/** 파트너 전용 — 파트너 탭 줄 */
export function isPartnerTabCalendar(cal: CalendarShape): boolean {
  return cal.partnerTenantIds.length > 0 && cal.externalCompanyIds.length === 0;
}

/** URL·레거시 마이그레이션용 — 업체 > 파트너 > 지역 우선 */
export function customCalendarTabRow(cal: CalendarShape): CustomCalendarTabRow | null {
  if (isCompanyTabCalendar(cal)) return 'company';
  if (isPartnerTabCalendar(cal)) return 'partner';
  if (isPureRegionCalendar(cal)) return 'region';
  return null;
}

export function splitCustomCalendarsByTabRow(calendars: readonly UserCustomCalendarItem[]) {
  const regionCalendars: UserCustomCalendarItem[] = [];
  const companyCalendars: UserCustomCalendarItem[] = [];
  const partnerCalendars: UserCustomCalendarItem[] = [];
  for (const cal of calendars) {
    if (isPureRegionCalendar(cal)) regionCalendars.push(cal);
    if (isCompanyTabCalendar(cal)) companyCalendars.push(cal);
    if (isPartnerTabCalendar(cal)) partnerCalendars.push(cal);
  }
  return { regionCalendars, companyCalendars, partnerCalendars };
}

export function hasActiveCustomCalendarFilter(
  regionCal: UserCustomCalendarItem | null,
  companyCal: UserCustomCalendarItem | null,
  partnerCal: UserCustomCalendarItem | null = null,
): boolean {
  return Boolean(regionCal || companyCal || partnerCal);
}

/** 지역·업체·파트너 캘린더 AND 필터; 모두 없으면 isolateFromGlobal 처리 */
export function filterItemsByCustomCalendars(
  items: ScheduleItem[],
  regionCal: UserCustomCalendarItem | null,
  companyCal: UserCustomCalendarItem | null,
  allCalendars: readonly UserCustomCalendarItem[],
  partnerCal: UserCustomCalendarItem | null = null,
): ScheduleItem[] {
  if (regionCal || companyCal || partnerCal) {
    return items.filter((it) => {
      if (regionCal && !matchesCustomCalendarFilter(it, regionCal)) return false;
      // 지역별 = 자사 처리 대상만 (파트너·타업체 인계·정보공유 인계 제외)
      // 단, 직접 넣은(수동 포함) 접수는 그대로 보여 준다 — 체크해 놓고 안 보이면 안 됨 (2026-12-29)
      if (
        regionCal &&
        !inquiryBelongsOnRegionalCalendar(it) &&
        !isInquiryManuallyPinnedToCalendar(it.id, regionCal)
      ) {
        return false;
      }
      if (companyCal && !matchesCustomCalendarFilter(it, companyCal)) return false;
      if (partnerCal && !matchesCustomCalendarFilter(it, partnerCal)) return false;
      return true;
    });
  }
  if (allCalendars.length === 0) return items;
  const hiddenByIsolated = new Set<string>();
  for (const cal of allCalendars) {
    if (!cal.isolateFromGlobal) continue;
    for (const it of items) {
      if (matchesCustomCalendarFilter(it, cal)) hiddenByIsolated.add(it.id);
    }
  }
  if (hiddenByIsolated.size === 0) return items;
  return items.filter((it) => !hiddenByIsolated.has(it.id));
}

/** 탭 tooltip — 지역 */
export function formatRegionTabHint(regions: readonly string[]): string {
  if (regions.length === 0) return '지역 미설정';
  if (isAllKoreanRegionsSelected(regions)) return '전국 시·도';
  if (regions.length === 1) return regions[0]!;
  return `${regions[0]} 외 ${regions.length - 1}곳`;
}

/** 탭 tooltip — 타업체 */
export function formatCompanyTabHint(
  externalCompanyIds: readonly string[],
  externalCompanyNames: ReadonlyMap<string, string>,
): string {
  if (externalCompanyIds.length === 0) return '타업체 미설정';
  const names = externalCompanyIds.map((id) => externalCompanyNames.get(id) ?? id);
  if (names.length === 1) return names[0]!;
  return `${names[0]} 외 ${names.length - 1}곳`;
}

/** 탭 tooltip — 파트너 */
export function formatPartnerTabHint(
  partnerTenantIds: readonly string[],
  partnerTenantNames: ReadonlyMap<string, string>,
): string {
  if (partnerTenantIds.length === 0) return '파트너 미설정';
  const names = partnerTenantIds.map((id) => partnerTenantNames.get(id) ?? id);
  if (names.length === 1) return names[0]!;
  return `${names[0]} 외 ${names.length - 1}곳`;
}

/** 모달 등 상세 표시용 (스케줄 본문에는 쓰지 않음) */
export function formatCustomCalendarFilterSummary(
  cal: UserCustomCalendarItem,
  externalCompanyNames: ReadonlyMap<string, string>,
  partnerTenantNames: ReadonlyMap<string, string> = new Map(),
): string {
  const parts: string[] = [];
  if (cal.regions.length > 0) {
    parts.push(
      isAllKoreanRegionsSelected(cal.regions)
        ? '전국 시·도'
        : cal.regions.join(' · '),
    );
  }
  if (cal.externalCompanyIds.length > 0) {
    parts.push(
      ...cal.externalCompanyIds
        .map((id) => externalCompanyNames.get(id) ?? id)
        .map((name) => `타-${name}`),
    );
  }
  if (cal.partnerTenantIds.length > 0) {
    parts.push(
      ...cal.partnerTenantIds
        .map((id) => partnerTenantNames.get(id) ?? id)
        .map((name) => `파·${name}`),
    );
  }
  return parts.join(' · ') || '필터 없음';
}

/** 전국 선택 여부 (hint 보조) */
export { allKoreanSidoRegionValues };
