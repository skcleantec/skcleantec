import { useNavigate } from 'react-router-dom';
import { getEasyMoney } from '../../api/easy';
import { useEasyJobActions } from './easyJobActions';
import { Card, EasyButton, Line, LoadFailed, Loading, PageHead, relativeDay, won } from './easyUi';
import { useEasyLock } from './easyLock';
import { useEasyData } from './useEasyData';

const man = (n: number) => (n >= 10_000 ? `${Math.round(n / 10_000).toLocaleString('ko-KR')}만` : n.toLocaleString('ko-KR'));

const EXTRAS = [
  { title: '카드로 결제받기', sub: '고객이 휴대폰으로 카드 결제', name: '카드 결제', needs: '/admin/team-leaders/pg-onboarding', to: '/admin/team-leaders/card-payment' },
  { title: '현금영수증 끊기', sub: '전화번호만 넣으면 발행', name: '현금영수증', needs: '/admin/inquiries/receipts/cashbill', to: '/admin/inquiries/receipts/cashbill' },
];

export function EasyMoneyPage() {
  const navigate = useNavigate();
  const { data, error, reload } = useEasyData(getEasyMoney, 'money');
  const act = useEasyJobActions(() => void reload());
  const lock = useEasyLock();
  if (!data) return error ? <LoadFailed message={error} onRetry={() => void reload()} /> : <Loading />;
  const now = data.months[data.months.length - 1]!;
  const max = Math.max(1, ...data.months.map((m) => m.received));
  return (
    <>
      <PageHead title={won(now.received)} sub={`${Number(now.ym.slice(5))}월에 받은 돈 (예약금 포함)`} />
      <div className="space-y-3 lg:max-w-[560px]">
        <Card className="flex h-[138px] gap-2 p-4">
          {data.months.map((m) => {
            const on = m.ym === now.ym;
            return (
              <div key={m.ym} className={`flex flex-1 flex-col items-center justify-end gap-1 text-fluid-2xs tabular-nums ${on ? 'font-bold text-easy-navy' : 'text-easy-sub'}`}>
                {man(m.received)}
                <span className={`w-8 rounded-t-lg ${on ? 'border-2 border-b-0 border-easy-navy bg-easy-blue' : 'bg-easy-pick'}`} style={{ height: Math.max(3, Math.round((m.received / max) * 60)) }} />
                {Number(m.ym.slice(5))}월
              </div>
            );
          })}
        </Card>
        <Card className="px-4 pb-1 pt-3.5">
          <div className="flex items-center justify-between">
            <h2 className="text-fluid-xs font-bold">아직 못 받은 돈</h2>
            <span className={`text-fluid-base font-bold tabular-nums ${data.unpaidTotal ? 'text-easy-warn' : 'text-easy-sub'}`}>{won(data.unpaidTotal)}</span>
          </div>
          {data.unpaid.map((j) => (
            <Line
              key={j.id}
              to={`/admin/easy/job/${j.id}`}
              title={`${j.name} 고객님`}
              sub={`${relativeDay(j.date, data.today)}, ${won(j.balance)}`}
              warn
              right={
                <EasyButton tone="soft" size="sm" disabled={act.busyId === j.id} onClick={() => void act.setReceived(j, true)}>
                  받았어요
                </EasyButton>
              }
            />
          ))}
          {data.unpaid.length === 0 ? <p className="py-2.5 text-fluid-xs text-easy-sub">다 받았어요.</p> : null}
        </Card>
        <Card className="px-4 pb-1 pt-3.5">
          <h2 className="text-fluid-xs font-bold">필요할 때 켜세요</h2>
          {EXTRAS.map((x) => (
            <Line
              key={x.title}
              title={x.title}
              sub={x.sub}
              right={
                <EasyButton tone="soft" size="sm" onClick={() => (lock.stateOf(x.needs).state === 'enabled' ? navigate(x.to) : lock.open(x.needs, x.name))}>
                  알아보기
                </EasyButton>
              }
            />
          ))}
        </Card>
      </div>
      {act.dialog}
      {lock.dialog}
    </>
  );
}
