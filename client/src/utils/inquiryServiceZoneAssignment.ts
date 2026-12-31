import type { ServiceZoneItem, UserServiceZoneSummary } from '../api/serviceZones';
import type { UserCustomCalendarItem } from '../api/userCustomCalendars';
import { movedCalendarOfInquiry } from './customCalendarMatch';
import { addressMatchesRegions } from './regionMatch';

export type TeamLeaderAssignmentSurface = 'global-schedule' | 'regional-schedule' | 'inquiry-list';

export function matchingServiceZonesForAddress(
  address: string | null | undefined,
  zones: readonly Pick<ServiceZoneItem, 'id' | 'name' | 'regions' | 'isActive'>[],
): Array<{ id: string; name: string }> {
  return zones
    .filter((z) => z.isActive !== false && addressMatchesRegions(address, z.regions))
    .map((z) => ({ id: z.id, name: z.name }));
}

export function pinnedServiceZoneIdForInquiry(
  inquiryId: string | undefined,
  calendars: readonly UserCustomCalendarItem[],
): string | null {
  if (!inquiryId?.trim()) return null;
  // 「옮기기」 한 접수는 옮긴 캘린더의 그룹만 기준으로 본다
  const moved = movedCalendarOfInquiry(inquiryId, calendars);
  if (moved) return moved.serviceZoneId?.trim() || null;
  for (const cal of calendars) {
    const zid = cal.serviceZoneId?.trim();
    if (!zid) continue;
    if (Array.isArray(cal.pinnedInquiryIds) && cal.pinnedInquiryIds.includes(inquiryId)) {
      return zid;
    }
  }
  return null;
}

export function resolveEffectiveAssignmentServiceZoneId(params: {
  activeServiceZoneId?: string | null;
  manualAssignmentZoneId?: string | null;
  pinnedServiceZoneId?: string | null;
}): string {
  return (
    params.activeServiceZoneId?.trim() ||
    params.pinnedServiceZoneId?.trim() ||
    params.manualAssignmentZoneId?.trim() ||
    ''
  );
}

/** 캘린더 pin 권역이 주소 자동 매칭 권역과 다른 근접·수동 배정 */
export function isNearbyAssignmentViaPin(params: {
  pinnedServiceZoneId: string | null;
  matchingZones: Array<{ id: string; name: string }>;
}): boolean {
  const pin = params.pinnedServiceZoneId?.trim();
  if (!pin) return false;
  if (params.matchingZones.length === 0) return true;
  return !params.matchingZones.some((z) => z.id === pin);
}

/**
 * 2026-12-29 표마왕: 그룹(권역) 팀장도 다른 지역 일을 할 수 있다 — 배정을 막지 않는다.
 * (권역이 맞지 않는 팀장을 고르면 상세 화면에서 노란 경고만 보여 준다)
 */
export function teamLeaderAssignmentBlocked(_params: {
  surface: TeamLeaderAssignmentSurface;
  matchingZones: Array<{ id: string; name: string }>;
  pinnedServiceZoneId: string | null;
  effectiveAssignmentZoneId: string;
}): { blocked: boolean; message?: string } {
  return { blocked: false };
}

export function formatUserServiceZoneLabel(zones: UserServiceZoneSummary[] | undefined): string {
  if (!zones?.length) return '—';
  return zones.map((z) => z.name).join(', ');
}
