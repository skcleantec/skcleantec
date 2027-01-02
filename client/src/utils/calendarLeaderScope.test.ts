import test from 'node:test';
import assert from 'node:assert/strict';
import { leaderIdsOfCalendar, resolveAssignableLeaderScope, scopeDayStatsToLeaders } from './calendarLeaderScope';

const leaders = [
  { id: 'c1', serviceZones: [{ id: 'cc' }] },
  { id: 'c2', serviceZones: [{ id: 'cc' }] },
  { id: 's1', serviceZones: [{ id: 'sd' }] },
  { id: 'n1', serviceZones: null },
];
const cal = (o: object) => ({ id: 'k', name: '충청', regions: ['천안시'], serviceZoneId: null, externalCompanyIds: [], partnerTenantIds: [], pinnedInquiryIds: [], movedInquiryIds: [], movedAwayInquiryIds: [], leaderIds: [], leaderZoneIds: [], ...o }) as never;
const base = { calendarLeaderIds: null, activeServiceZoneId: null, manualZoneId: '', manualZonePicked: false, pinnedZoneId: null, matchingZoneIds: [] as string[], item: { id: 'i' } as never, address: '충청남도 천안시 서북구 1', calendars: [] as never[], leaders };
const ids = (s: Set<string> | null) => (s ? [...s].sort() : null);

test('캘린더 담당 = 직접 고른 팀장 + 그룹', () => {
  assert.deepEqual(ids(leaderIdsOfCalendar(cal({ leaderIds: ['n1'], leaderZoneIds: ['cc'] }), leaders)), ['c1', 'c2', 'n1']);
});
test('열어 둔 캘린더 담당이 최우선', () => {
  assert.deepEqual(ids(resolveAssignableLeaderScope({ ...base, calendarLeaderIds: ['c1'], matchingZoneIds: ['sd'] })), ['c1']);
});
test('전체 화면·접수 목록에서는 주소로 내 지역 캘린더를 찾는다', () => {
  assert.deepEqual(ids(resolveAssignableLeaderScope({ ...base, calendars: [cal({ leaderZoneIds: ['cc'] })] })), ['c1', 'c2']);
  assert.equal(resolveAssignableLeaderScope({ ...base, address: '서울특별시 강서구 1', calendars: [cal({ leaderZoneIds: ['cc'] })] }), null);
});
test('캘린더가 없으면 주소에 맞는 권역, 그것도 없으면 전원', () => {
  assert.deepEqual(ids(resolveAssignableLeaderScope({ ...base, matchingZoneIds: ['cc'] })), ['c1', 'c2']);
  assert.equal(resolveAssignableLeaderScope(base), null);
});
test('옮긴 접수는 옮긴 캘린더 기준', () => {
  const moved = cal({ id: 'm', regions: ['서울특별시'], leaderZoneIds: ['sd'], movedInquiryIds: ['i'], pinnedInquiryIds: ['i'] });
  assert.deepEqual(ids(resolveAssignableLeaderScope({ ...base, calendars: [cal({ leaderZoneIds: ['cc'] }), moved] })), ['s1']);
});
test('날짜 통계는 담당 팀장만', () => {
  const stats = { offCount: 2, offNames: ['가', '나'], workingCount: 2, offLeaderIds: ['c1', 's1'], morningWorkingLeaderIds: ['c2', 'n1'], afternoonWorkingLeaderIds: ['c2'], availableMorningLeaderIds: ['n1'], availableAfternoonLeaderIds: ['c2'], morningOccupied: 11, afternoonOccupied: 9 } as never;
  const r = scopeDayStatsToLeaders(stats, new Set(['c1', 'c2']), new Map([['c1', '가'], ['c2', '다']]), { assignableMorning: 0, assignableAfternoonSlot: 1, morningOccupied: 1, afternoonOccupied: 0 });
  assert.deepEqual([r.offCount, r.offNames, r.workingCount, r.morningOccupied, r.afternoonOccupied, r.morningWorkingNames, r.availableMorningNames], [1, ['가'], 1, 1, 0, ['다'], []]);
});
