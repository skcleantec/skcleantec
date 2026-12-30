import { useEffect, useMemo } from 'react';
import { getEasyAlerts, type EasyAlert } from '../../api/easy';
import { useEasySession } from './easySession';
import { BackHead, Card, dayLabel, Line, LoadFailed, Loading, EasyIcon } from './easyUi';
import { useEasyData } from './useEasyData';

const seenKey = (slug: string | null) => `easy-alerts-seen:${slug ?? ''}`;
function readSeen(slug: string | null): string {
  try {
    return localStorage.getItem(seenKey(slug)) ?? '';
  } catch {
    return '';
  }
}

/** 빨간 숫자 = 마지막으로 알림을 열어 본 뒤에 생긴 것 */
export function useEasyAlerts() {
  const { tenantSlug } = useEasySession();
  const { data } = useEasyData(getEasyAlerts, 'alerts');
  const items = data?.items ?? [];
  const seen = readSeen(tenantSlug);
  return { items, unseen: items.filter((a) => a.at > seen).length };
}

function ago(iso: string): string {
  const min = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 60_000));
  if (min < 1) return '방금';
  if (min < 60) return `${min}분 전`;
  if (min < 60 * 24) return `${Math.floor(min / 60)}시간 전`;
  return `${Math.floor(min / 60 / 24)}일 전`;
}

export function AlertLine({ alert }: { alert: EasyAlert }) {
  const when = [alert.date ? dayLabel(alert.date) : null, alert.slot].filter(Boolean).join(' ');
  return (
    <Line
      to={`/admin/easy/job/${alert.jobId}`}
      title={<span className="block whitespace-normal">{alert.kind === 'form' ? `${alert.name} 고객님이 발주서를 냈어요` : `내일 ${alert.name} 고객님 청소예요`}</span>}
      sub={alert.kind === 'form' ? [ago(alert.at), when ? `청소는 ${when}` : ''].filter(Boolean).join(', ') : `오늘 전화로 시간을 확인하세요${alert.slot ? `, ${alert.slot}` : ''}`}
      right={<EasyIcon name="next" className="h-5 w-5 text-easy-sub" />}
    />
  );
}

export function EasyAlertsPage() {
  const { tenantSlug } = useEasySession();
  const { data, error, reload } = useEasyData(getEasyAlerts, 'alerts-all');
  const latest = useMemo(() => data?.items[0]?.at ?? null, [data]);
  useEffect(() => {
    if (!latest) return;
    try {
      localStorage.setItem(seenKey(tenantSlug), latest);
    } catch {
      /* 저장이 막힌 브라우저에서는 숫자만 남는다 */
    }
  }, [latest, tenantSlug]);
  return (
    <div className="easy-tail lg:max-w-[560px]">
      <BackHead title="알림" />
      {!data ? (
        error ? <LoadFailed message={error} onRetry={() => void reload()} /> : <Loading />
      ) : data.items.length === 0 ? (
        <Card className="p-5 text-fluid-xs text-easy-sub">새 알림이 없어요. 고객이 발주서를 내면 여기에 나와요.</Card>
      ) : (
        <Card className="px-4 py-1">
          {data.items.map((a) => (
            <AlertLine key={a.id} alert={a} />
          ))}
        </Card>
      )}
    </div>
  );
}
