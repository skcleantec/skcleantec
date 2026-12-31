import { useCallback, useMemo, useState } from 'react';
import type { ScheduleItem } from '../../api/schedule';
import {
  moveInquiryToCustomCalendar,
  pinInquiryToCustomCalendar,
  undoMoveInquiry,
  unpinInquiryFromCustomCalendar,
  type UserCustomCalendarItem,
} from '../../api/userCustomCalendars';
import { customCalendarColorTokens } from '../../constants/customCalendarColors';
import {
  isInquiryManuallyPinnedToCalendar,
  isPureRegionCalendar,
  linkMovedInquiries,
  matchesCustomCalendarAutoFilter,
  matchesCustomCalendarFilter,
  movedCalendarOfInquiry,
} from '../../utils/customCalendarMatch';
import { inquiryBelongsOnRegionalCalendar } from '../../utils/scheduleSlotOccupancy';
import { Button } from '../ui/Button';
import { ChevronDownIcon, SelectWithChevron } from '../ui/SelectWithChevron';
import { toast } from '../ui/Toast';

export type ScheduleCustomCalendarPinSectionProps = {
  token: string;
  item: ScheduleItem;
  calendars: UserCustomCalendarItem[];
  onCalendarsChange: (next: UserCustomCalendarItem[]) => void;
};

export function ScheduleCustomCalendarPinSection({
  token,
  item,
  calendars,
  onCalendarsChange,
}: ScheduleCustomCalendarPinSectionProps) {
  const [busyCalendarId, setBusyCalendarId] = useState<string | null>(null);
  const [moveTargetId, setMoveTargetId] = useState('');

  const movedCalendar = useMemo(() => movedCalendarOfInquiry(item.id, calendars), [calendars, item.id]);

  const rows = useMemo(
    () =>
      calendars.filter((cal) => cal.id !== movedCalendar?.id).map((cal) => {
        const auto =
          matchesCustomCalendarAutoFilter(item, cal) && !cal.movedAwayInquiryIds.includes(item.id);
        const manual = isInquiryManuallyPinnedToCalendar(item.id, cal);
        const included = auto || manual;
        const zoneLinked = Boolean(cal.serviceZoneId?.trim());
        return { cal, auto, manual, included, zoneLinked };
      }),
    [calendars, item, movedCalendar],
  );

  const regionCalendars = useMemo(() => calendars.filter(isPureRegionCalendar), [calendars]);
  /** 주소로 원래 들어가는 지역별 캘린더 */
  const addressCalendars = useMemo(
    () => regionCalendars.filter((cal) => matchesCustomCalendarAutoFilter(item, cal)),
    [regionCalendars, item],
  );
  /** 지금 실제로 보이는 지역별 캘린더 */
  const currentCalendars = useMemo(
    () =>
      regionCalendars.filter(
        (cal) =>
          isInquiryManuallyPinnedToCalendar(item.id, cal) ||
          (matchesCustomCalendarFilter(item, cal) && inquiryBelongsOnRegionalCalendar(item)),
      ),
    [regionCalendars, item],
  );
  const moveOptions = regionCalendars.filter(
    (cal) => !(currentCalendars.length === 1 && currentCalendars[0]!.id === cal.id),
  );
  const moveTarget = moveOptions.find((cal) => cal.id === moveTargetId) ?? null;

  const runMove = async (target: UserCustomCalendarItem | null) => {
    if (busyCalendarId) return;
    setBusyCalendarId(target?.id ?? 'undo');
    try {
      // 주소로 원래 들어가는 유일한 캘린더로 옮기는 것은 되돌리기와 같다
      const backToAddress =
        movedCalendar != null &&
        (target == null || (addressCalendars.length === 1 && addressCalendars[0]!.id === target.id));
      onCalendarsChange(
        backToAddress || !target
          ? await undoMoveInquiry(token, item.id)
          : await moveInquiryToCustomCalendar(token, target.id, item.id),
      );
      setMoveTargetId('');
      toast.success(
        backToAddress || !target
          ? '원래 캘린더로 되돌렸습니다.'
          : `「${target.name}」 캘린더로 옮겼습니다.`,
      );
    } catch (e) {
      toast.error(e instanceof Error ? e.message : '캘린더를 옮기지 못했습니다.');
    } finally {
      setBusyCalendarId(null);
    }
  };

  const manualZonePinCalendarId = useMemo(() => {
    for (const { cal, manual, zoneLinked } of rows) {
      if (manual && zoneLinked) return cal.id;
    }
    return null;
  }, [rows]);

  const replaceCalendars = useCallback(
    (next: UserCustomCalendarItem[]) => {
      onCalendarsChange(linkMovedInquiries(next));
    },
    [onCalendarsChange],
  );

  const toggleManual = useCallback(
    async (cal: UserCustomCalendarItem, currentlyManual: boolean) => {
      if (busyCalendarId) return;
      setBusyCalendarId(cal.id);
      let working = calendars;
      try {
        if (currentlyManual) {
          const updated = await unpinInquiryFromCustomCalendar(token, cal.id, item.id);
          replaceCalendars(calendars.map((c) => (c.id === updated.id ? updated : c)));
          return;
        }

        const targetZoneId = cal.serviceZoneId?.trim();
        working = calendars;

        if (targetZoneId) {
          for (const other of working) {
            if (other.id === cal.id) continue;
            if (!other.serviceZoneId?.trim()) continue;
            if (other.movedInquiryIds.includes(item.id)) continue;
            if (!isInquiryManuallyPinnedToCalendar(item.id, other)) continue;
            const updated = await unpinInquiryFromCustomCalendar(token, other.id, item.id);
            working = working.map((c) => (c.id === updated.id ? updated : c));
          }
        }

        const updated = await pinInquiryToCustomCalendar(token, cal.id, item.id);
        replaceCalendars(working.map((c) => (c.id === updated.id ? updated : c)));
      } catch (e) {
        // 다른 권역 캘린더를 먼저 뺀 뒤 실패했으면 그 변화는 화면에 반영해 둔다
        if (working !== calendars) replaceCalendars(working);
        toast.error(e instanceof Error ? e.message : '캘린더 포함 설정에 실패했습니다.');
      } finally {
        setBusyCalendarId(null);
      }
    },
    [busyCalendarId, calendars, item.id, replaceCalendars, token],
  );

  if (calendars.length === 0) return null;

  return (
    <div className="space-y-3">
      {moveOptions.length > 0 ? (
        <div className="space-y-2">
          <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
            <span className="text-fluid-xs text-slate-500">지금</span>
            {currentCalendars.length === 0 ? (
              <span className="text-fluid-xs text-slate-700">지역별 캘린더에 없음</span>
            ) : (
              currentCalendars.map((cal) => (
                <span key={cal.id} className="inline-flex min-w-0 items-center gap-1.5 text-fluid-sm font-semibold text-slate-900">
                  <span
                    className={`h-2.5 w-2.5 shrink-0 rounded-full ${customCalendarColorTokens(cal.colorKey).dot}`}
                    aria-hidden
                  />
                  <span className="truncate">{cal.name}</span>
                </span>
              ))
            )}
            {movedCalendar ? (
              <>
                <span className="text-fluid-2xs text-slate-500">
                  {addressCalendars.filter((c) => c.id !== movedCalendar.id).length > 0
                    ? `${addressCalendars
                        .filter((c) => c.id !== movedCalendar.id)
                        .map((c) => c.name)
                        .join('·')}에서 옮김`
                    : '직접 옮김'}
                </span>
                <Button
                  size="md"
                  className="ml-auto max-lg:h-11"
                  disabled={busyCalendarId != null}
                  onClick={() => void runMove(null)}
                >
                  되돌리기
                </Button>
              </>
            ) : null}
          </div>
          <div className="flex min-w-0 items-center gap-2">
            <SelectWithChevron
              aria-label="옮길 캘린더"
              wrapperClassName="flex-1 lg:max-w-[280px]"
              className="h-11 rounded-lg bg-field pl-3 text-fluid-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-300 lg:h-9"
              value={moveTarget?.id ?? ''}
              disabled={busyCalendarId != null}
              onChange={(e) => setMoveTargetId(e.target.value)}
            >
              <option value="">{movedCalendar ? '다른 캘린더로 다시 옮기기' : '옮길 캘린더 고르기'}</option>
              {moveOptions.map((cal) => (
                <option key={cal.id} value={cal.id}>
                  {cal.name}
                </option>
              ))}
            </SelectWithChevron>
            <Button
              variant="primary"
              className="max-lg:h-11"
              disabled={!moveTarget || busyCalendarId != null}
              onClick={() => void runMove(moveTarget)}
            >
              옮기기
            </Button>
          </div>
          <p className="text-fluid-2xs leading-relaxed text-slate-500">
            옮기면 고른 캘린더에만 보이고 원래 캘린더에서는 빠져요. 전체 캘린더와 주소는 그대로이고, 내 화면에만 적용돼요.
          </p>
        </div>
      ) : null}
      <details className="group/pin" open={moveOptions.length === 0 || undefined}>
        <summary className="flex min-h-[36px] cursor-pointer list-none items-center gap-1.5 text-fluid-xs font-semibold text-slate-700 [&::-webkit-details-marker]:hidden">
          <ChevronDownIcon className="h-4 w-4 shrink-0 -rotate-90 text-slate-500 transition-transform group-open/pin:rotate-0" />
          다른 캘린더에도 함께 보이기
        </summary>
        <div className="space-y-2 pt-1">
      <p className="text-xs text-gray-600 leading-relaxed">
        지역·타업체 조건에 맞지 않는 접수도 체크하면 그 캘린더에 직접 넣을 수 있어요(파트너·타업체로 넘긴 건도 보여요).
        <strong className="font-medium text-gray-800"> 그룹(권역)이 연결된 캘린더</strong>는 한 번에 하나만 지정할
        수 있고, 지정한 그룹 기준으로 팀장 경고를 보여 줘요. 그룹 밖 팀장도 배정할 수 있어요.
        내가 만든 캘린더라 다른 사람 화면에는 들어가지 않아요.
      </p>
      <ul className="space-y-1.5">
        {rows.map(({ cal, auto, manual, included, zoneLinked }) => {
          const t = customCalendarColorTokens(cal.colorKey);
          const zonePinTakenByOther =
            zoneLinked &&
            !manual &&
            manualZonePinCalendarId != null &&
            manualZonePinCalendarId !== cal.id;
          // 자동으로 들어가 있어도 직접 넣은 기록(수동)이 있으면 뺄 수 있게 — 주소가 바뀐 뒤 남는 걸 막음
          const disabled = (auto && !manual) || busyCalendarId != null || zonePinTakenByOther;
          return (
            <li key={cal.id}>
              <label
                className={`flex items-start gap-2 rounded-lg border px-3 py-2 text-sm ${
                  included ? 'border-gray-300 bg-gray-50/80' : 'border-gray-200 bg-white'
                } ${disabled && !auto ? 'opacity-60' : ''}`}
              >
                <input
                  type="checkbox"
                  className="mt-0.5 h-4 w-4 shrink-0 rounded border-gray-300"
                  checked={auto ? true : included}
                  disabled={disabled}
                  title={auto && manual ? '눌러서 직접 넣은 기록만 뺍니다(주소가 맞아 자동으로는 계속 보여요)' : undefined}
                  onChange={() => {
                    if ((auto && !manual) || zonePinTakenByOther) return;
                    void toggleManual(cal, manual);
                  }}
                />
                <span className="min-w-0 flex-1">
                  <span className="inline-flex flex-wrap items-center gap-1.5">
                    <span className={`inline-block h-2.5 w-2.5 shrink-0 rounded-full ${t.dot}`} aria-hidden />
                    <span className="font-medium text-gray-900">{cal.name}</span>
                    {zoneLinked ? (
                      <span className="rounded bg-violet-100 px-1.5 py-0.5 text-[11px] font-medium text-violet-900">
                        권역
                      </span>
                    ) : null}
                    {auto ? (
                      <span className="rounded bg-blue-100 px-1.5 py-0.5 text-[11px] font-medium text-blue-800">
                        자동
                      </span>
                    ) : null}
                    {manual ? (
                      <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[11px] font-medium text-amber-900">
                        수동
                      </span>
                    ) : null}
                  </span>
                  {(cal.regions.length > 0 || cal.externalCompanyIds.length > 0) && (
                    <span className="mt-0.5 block truncate text-[12px] text-gray-500">
                      {[...cal.regions, ...(cal.externalCompanyIds.length ? ['타업체'] : [])].join(' · ')}
                    </span>
                  )}
                  {zonePinTakenByOther ? (
                    <span className="mt-0.5 block text-[12px] text-gray-500">
                      다른 권역 캘린더가 이미 지정되어 있습니다. 먼저 해제해 주세요.
                    </span>
                  ) : null}
                  {manual && zoneLinked ? (
                    <span className="mt-0.5 block text-[12px] font-medium text-violet-800">
                      이 그룹 기준으로 팀장 경고를 보여 줍니다.
                    </span>
                  ) : null}
                  {auto && manual ? (
                    <span className="mt-0.5 block text-[12px] text-gray-500">
                      주소가 맞아 자동으로도 들어가 있어요. 체크를 풀면 직접 넣은 기록만 빠져요.
                    </span>
                  ) : null}
                </span>
              </label>
            </li>
          );
        })}
      </ul>
        </div>
      </details>
    </div>
  );
}
