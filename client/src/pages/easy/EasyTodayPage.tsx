import { Link } from 'react-router-dom';
import { getEasyHome, getEasyMonth, type EasyJob } from '../../api/easy';
import { PlatformPromoCarousel, PlatformPromoDashboardCard } from '../../components/platformPromo/PlatformPromoDisplay';
import { filterPromosForDesktop, filterPromosForMobile, usePlatformPromos } from '../../hooks/usePlatformPromos';
import { AlertLine, useEasyAlerts } from './EasyAlertsPage';
import { nextStepLabel, nextStepOf, useEasyJobActions } from './easyJobActions';
import { EasyCalendarBox } from './EasyCalendarPage';
import { useEasyLock } from './easyLock';
import {
  Card, dayLabel, EasyButton, Star, easyBtn, EasyIcon, type EasyIconName, FabLink, houses, Line, LoadFailed, Loading, mapUrl, PageHead, relativeDay, telUrl, timeLabel, todayKst, won,
} from './easyUi';
import { useEasyData } from './useEasyData';

const jobPath = (id: string) => `/admin/easy/job/${id}`;

export function EasyTodayPage() {
  const { data, error, reload } = useEasyData(getEasyHome, 'home');
  const month = useEasyData((t) => getEasyMonth(t, todayKst().slice(0, 7)), 'home-month');
  const promos = usePlatformPromos('admin').items;
  const alerts = useEasyAlerts();
  const lock = useEasyLock();
  const act = useEasyJobActions(() => {
    void reload();
    void month.reload();
  });
  if (!data) return error ? <LoadFailed message={error} onRetry={() => void reload()} /> : <Loading />;

  const left = data.jobs.filter((j) => nextStepOf(j) !== 'finished');
  const finished = data.jobs.filter((j) => nextStepOf(j) === 'finished');
  const mobilePromos = filterPromosForMobile(promos);
  const pcPromos = filterPromosForDesktop(promos);
  const allDone = data.jobs.length > 0 && left.length === 0;
  const current = left[0] ?? null;
  const title = data.jobs.length === 0 ? '오늘은 쉬는 날이에요' : allDone ? '오늘 일 끝!' : `오늘 ${houses(data.jobs.length)} 가요`;

  return (
    <>
      <PageHead
        title={title}
        sub={dayLabel(data.today)}
        right={
          <div className="flex shrink-0 items-center gap-3.5 pr-1">
            <Link to="/admin/easy/new" className={easyBtn('line', 'sm', 'max-lg:!hidden')}>
              <EasyIcon name="plus" className="h-5 w-5" bold />새 예약
            </Link>
            <FabLink to="/admin/easy/alerts" icon="bell" label="알림" count={alerts.unseen} />
            <FabLink to="/admin/easy/menu" icon="menu" label="전체 메뉴" />
          </div>
        }
      />
      <div className="lg:flex lg:items-start lg:gap-5">
        <div className="min-w-0 flex-1 space-y-3">
          {allDone ? (
            <section className="easy-pop relative overflow-hidden rounded-2xl bg-easy-navy px-[18px] pb-6 pt-[22px] text-white">
              <Star className="easy-star-on absolute right-[22px] top-5 h-16 w-16 text-easy-blue" />
              <Star className="easy-star-on absolute right-4 top-[86px] h-7 w-7 text-white" />
              <p className="text-fluid-base font-bold text-easy-pick">오늘 받은 돈</p>
              <p className="easy-display easy-big easy-big-blue tabular-nums">{won(data.todayReceived)}</p>
              <p className="pt-1 text-fluid-xs text-easy-pick2">{houses(data.jobs.length)} 모두 끝냈어요. 고생하셨어요.</p>
            </section>
          ) : null}
          {current ? <CurrentJob job={current} act={act} /> : null}
          {left.length > 1 || (finished.length > 0 && !allDone) || allDone ? (
            <Card className="px-4 py-1">
              {[...left.slice(1), ...finished].map((j) => (
                <JobLine key={j.id} job={j} right={nextStepOf(j) === 'finished' ? <span className="flex items-center gap-1 text-fluid-2xs font-bold text-easy-link"><Star className="h-4 w-4 text-easy-blue" />끝</span> : undefined} />
              ))}
            </Card>
          ) : null}
          {data.jobs.length === 0 ? (
            <Card className="p-5">
              <p className="pb-3 text-fluid-xs text-easy-sub">{data.nextDate ? '다음 일은 아래에 있어요.' : '잡힌 예약이 없어요. 예약을 넣으면 여기에 나와요.'}</p>
              <Link to="/admin/easy/new" className={easyBtn(data.nextDate ? 'soft' : 'primary', 'md', 'w-full')}>
                새 예약 넣기
              </Link>
            </Card>
          ) : null}
          {mobilePromos.length > 0 ? (
            <div className="overflow-hidden rounded-2xl border-2 border-easy-navy bg-white lg:hidden">
              <PlatformPromoCarousel items={mobilePromos} />
            </div>
          ) : null}
          <Card className="flex px-1.5 pb-3 pt-4">
            {QUICK.map((q) => (
              <QuickTile key={q.path} {...q} locked={lock.stateOf(q.path).state !== 'enabled'} onOpen={() => lock.open(q.path, q.label)} />
            ))}
          </Card>
          {alerts.items.length > 0 ? (
            <Card className="px-4 pb-1 pt-3.5">
              <div className="flex items-center justify-between">
                <h2 className="text-fluid-xs font-bold">알림</h2>
                <Link to="/admin/easy/alerts" className="easy-tap -my-3 flex h-11 items-center pl-3 text-fluid-xs font-bold text-easy-link">
                  모두 보기
                </Link>
              </div>
              {alerts.items.slice(0, 2).map((a) => (
                <AlertLine key={a.id} alert={a} />
              ))}
            </Card>
          ) : null}
          {(allDone || data.jobs.length === 0) && data.nextDate ? (
            <Card className="px-4 pb-1 pt-3.5">
              <h2 className="text-fluid-xs font-bold">
                {relativeDay(data.nextDate, data.today)} {houses(data.nextJobs.length)}
              </h2>
              {data.nextJobs.map((j) => (
                <JobLine key={j.id} job={j} />
              ))}
            </Card>
          ) : null}
          {data.unpaid.length + data.waiting.length > 0 ? (
            <Card className="px-4 pb-1 pt-3.5">
              <h2 className="text-fluid-xs font-bold">챙겨 주세요</h2>
              {data.unpaid.slice(0, 5).map((j) => (
                <Line
                  key={j.id}
                  to={jobPath(j.id)}
                  title={`${j.name} 고객님`}
                  sub={`${relativeDay(j.date, data.today)}, 잔금 ${won(j.balance)} 못 받았어요`}
                  warn
                  right={
                    <EasyButton tone="soft" size="sm" disabled={act.busyId === j.id} onClick={() => void act.setReceived(j, true)}>
                      받았어요
                    </EasyButton>
                  }
                />
              ))}
              {data.waiting.slice(0, 5).map((j) => (
                <Line
                  key={j.id}
                  to={jobPath(j.id)}
                  title={`${j.name} 고객님`}
                  sub={`${relativeDay(j.date, data.today)}, 아직 발주서를 안 썼어요`}
                  warn
                  right={<SendAgain job={j} act={act} />}
                />
              ))}
            </Card>
          ) : null}
        </div>
        <div className="hidden w-[336px] shrink-0 space-y-4 lg:block">
          {pcPromos.length > 0 ? (
            <div className="overflow-hidden rounded-2xl border-2 border-easy-navy bg-white">
              <PlatformPromoDashboardCard items={pcPromos} />
            </div>
          ) : null}
          {month.data ? <EasyCalendarBox month={month.data} compact /> : null}
        </div>
      </div>
      {act.dialog}
      {lock.dialog}
    </>
  );
}

const QUICK: { label: string; path: string; to: string; icon: EasyIconName }[] = [
  { label: '현금영수증', path: '/admin/inquiries/receipts/cashbill', to: '/admin/easy/receipts', icon: 'cash' },
  { label: '세금계산서', path: '/admin/inquiries/receipts/taxinvoice', to: '/admin/easy/receipts?tab=tax', icon: 'tax' },
  { label: '알림톡', path: '/admin/team-leaders/alimtalk', to: '/admin/easy/talk', icon: 'talk' },
  { label: '견적서', path: '/admin/inquiries/quotations', to: '/admin/easy/quotes', icon: 'quote' },
];

function QuickTile({ label, to, icon, locked, onOpen }: (typeof QUICK)[number] & { locked: boolean; onOpen: () => void }) {
  const cls = `easy-tap flex min-w-0 flex-1 flex-col items-center gap-2 text-fluid-2xs font-bold ${locked ? 'text-easy-sub' : 'text-easy-navy'}`;
  const body = (
    <>
      <span className={`relative flex h-[50px] w-[50px] items-center justify-center rounded-2xl border-2 border-easy-navy ${locked ? 'bg-easy-off text-easy-sub' : 'bg-easy-blue text-white'}`}>
        <EasyIcon name={icon} className="h-[26px] w-[26px]" bold />
        {locked ? (
          <span className="absolute -bottom-2 -right-2 flex h-6 w-6 items-center justify-center rounded-full bg-easy-navy text-white">
            <EasyIcon name="lock" className="h-3.5 w-3.5" bold />
          </span>
        ) : null}
      </span>
      <span className="easy-tile-text">{label}</span>
    </>
  );
  return locked ? (
    <button type="button" aria-label={`${label}, 잠김`} className={cls} onClick={onOpen}>
      {body}
    </button>
  ) : (
    <Link to={to} className={cls}>
      {body}
    </Link>
  );
}

type Act = ReturnType<typeof useEasyJobActions>;

function SendAgain({ job, act }: { job: EasyJob; act: Act }) {
  return (
    <EasyButton tone="soft" size="sm" disabled={act.busyId === job.id} onClick={() => void act.copyForm(job)}>
      다시 보내기
    </EasyButton>
  );
}

export function JobLine({ job, right }: { job: EasyJob; right?: React.ReactNode }) {
  const place = job.address ?? (job.waitingForm ? '아직 발주서를 안 썼어요' : '주소 없음');
  return (
    <Link to={jobPath(job.id)} className="easy-tap flex min-h-[56px] items-center gap-2.5 border-t border-easy-line py-2 first:border-t-0">
      <span className="shrink-0 text-fluid-xs font-bold">{timeLabel(job)}</span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-fluid-xs font-bold">{job.name} 고객님</span>
        <span className={`block truncate text-fluid-2xs ${job.address ? 'text-easy-sub' : 'text-easy-warn'}`}>
          {place}
          {job.areaPyeong ? `, ${job.areaPyeong}평` : ''}
        </span>
      </span>
      {right ?? <EasyIcon name="next" className="h-5 w-5 text-easy-sub" />}
    </Link>
  );
}

function CurrentJob({ job, act }: { job: EasyJob; act: Act }) {
  const bars = [
    { label: '예약', on: !job.waitingForm || Boolean(job.address) },
    { label: '청소', on: job.done },
    { label: '잔금', on: job.received },
  ];
  return (
    <Card block className="p-4">
      <Link to={jobPath(job.id)} className="easy-tap block">
        <span className="flex items-baseline justify-between gap-3">
          <span className="text-fluid-base font-bold">{timeLabel(job)}</span>
          <span className="text-fluid-xs font-bold tabular-nums">잔금 {won(job.balance)}</span>
        </span>
        <span className="block truncate pt-1.5 text-fluid-base font-bold">{job.name} 고객님</span>
        <span className={`block text-fluid-xs ${job.address ? 'text-easy-sub' : 'text-easy-warn'}`}>
          {job.address ?? '고객이 아직 발주서를 안 썼어요'}
        </span>
      </Link>
      <div className="flex gap-2 py-3">
        {job.address ? (
          <a href={mapUrl(job.address)} target="_blank" rel="noreferrer" className={easyBtn('soft', 'sm', 'flex-1')}>
            <EasyIcon name="pin" className="h-5 w-5" />길찾기
          </a>
        ) : (
          <EasyButton tone="soft" size="sm" className="flex-1" onClick={() => act.askAddress(job)}>
            <EasyIcon name="pin" className="h-5 w-5" />주소 넣기
          </EasyButton>
        )}
        {job.phone ? (
          <a href={telUrl(job.phone)} className={easyBtn('soft', 'sm', 'flex-1')}>
            <EasyIcon name="phone" className="h-5 w-5" />전화
          </a>
        ) : null}
      </div>
      <div className="flex gap-1.5 pb-3.5">
        {bars.map((b) => (
          <span key={b.label} className={`easy-step flex h-[38px] flex-1 items-center justify-center gap-1.5 rounded-lg text-fluid-xs font-bold ${b.on ? 'bg-easy-pick2' : 'bg-easy-tint/60 text-easy-sub'}`}>
            <Star key={String(b.on)} className={`h-[17px] w-[17px] ${b.on ? 'easy-star-on text-easy-blue' : 'text-slate-300'}`} />
            {b.label}
            {b.on ? <span className="sr-only"> 끝남</span> : null}
          </span>
        ))}
      </div>
      <EasyButton size="lg" className="w-full" disabled={act.busyId === job.id} onClick={() => void act.next(job)}>
        {nextStepLabel(job)}
      </EasyButton>
      {job.done ? (
        <button type="button" disabled={act.busyId === job.id} onClick={() => void act.undo(job)} className="-mb-2 mt-1.5 h-11 w-full text-fluid-xs font-bold text-easy-sub">
          방금 누른 것 되돌리기
        </button>
      ) : null}
    </Card>
  );
}
