import { useEffect, useState } from 'react';
import { searchEasyCustomers } from '../../api/easy';
import { Card, EasyIcon, LoadFailed, Loading, PageHead, relativeDay, telUrl, timeLabel, todayKst, won } from './easyUi';
import { Link } from 'react-router-dom';
import { useEasyData } from './useEasyData';

export function EasyCustomersPage() {
  const [text, setText] = useState('');
  const [q, setQ] = useState('');
  useEffect(() => {
    const t = window.setTimeout(() => setQ(text.trim()), 300);
    return () => window.clearTimeout(t);
  }, [text]);
  const { data, error, reload } = useEasyData((t) => searchEasyCustomers(t, q), q);
  const today = todayKst();
  return (
    <>
      <PageHead title="고객" />
      <div className="relative space-y-4 lg:max-w-[560px]">
        <label className="easy-block flex h-[52px] items-center gap-2.5 rounded-xl border-2 border-easy-navy bg-white px-3.5 text-easy-sub focus-within:ring-2 focus-within:ring-easy-blue">
          <EasyIcon name="search" className="h-[21px] w-[21px]" />
          <input
            type="search"
            value={text}
            onChange={(e) => setText(e.target.value)}
            aria-label="이름이나 전화번호 뒷자리"
            placeholder="이름이나 전화번호 뒷자리"
            className="h-full min-w-0 flex-1 bg-transparent text-fluid-sm font-medium text-easy-navy outline-none placeholder:text-easy-sub"
          />
        </label>
        {!data ? (
          error ? <LoadFailed message={error} onRetry={() => void reload()} /> : <Loading />
        ) : (
          <Card className="px-4 py-0.5">
            {data.items.map((j) => (
              <div key={j.id} className="flex items-center gap-2.5 border-t border-easy-line py-2.5 first:border-t-0">
                <Link to={`/admin/easy/job/${j.id}`} className="easy-tap min-w-0 flex-1">
                  <span className="block truncate text-fluid-sm font-bold">{j.name} 고객님</span>
                  <span className="block truncate text-fluid-2xs text-easy-sub">
                    {relativeDay(j.date, today)}
                    {j.date ? ` ${timeLabel(j)}` : ''}
                  </span>
                  {!j.received && j.balance > 0 && j.date && j.date <= today ? (
                    <span className="block text-fluid-2xs font-bold text-easy-warn">못 받은 돈 {won(j.balance)}</span>
                  ) : null}
                </Link>
                {j.phone ? (
                  <a href={telUrl(j.phone)} aria-label={`${j.name} 고객님에게 전화`} className="easy-tap flex h-12 w-12 items-center justify-center rounded-full bg-easy-tint text-easy-navy">
                    <EasyIcon name="phone" className="h-[21px] w-[21px]" />
                  </a>
                ) : null}
              </div>
            ))}
            {data.items.length === 0 ? (
              <p className="py-6 text-center text-fluid-xs text-easy-sub">
                {q ? '찾는 고객이 없어요. 이름 한 글자만 적어 보세요.' : '예약을 넣으면 고객이 여기에 모여요.'}
              </p>
            ) : null}
          </Card>
        )}
      </div>
    </>
  );
}
