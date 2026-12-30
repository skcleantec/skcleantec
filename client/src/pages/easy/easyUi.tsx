import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { Link } from 'react-router-dom';
import type { EasyJob } from '../../api/easy';

const PATHS = {
  today: 'M4 11.5 12 5l8 6.5V19a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 19zM9.5 20.5V14h5v6.5',
  cal: 'M6 5.5h12a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-11a2 2 0 0 1 2-2zM8 3.5v4M16 3.5v4M4 10.5h16',
  user: 'M8.3 8a3.7 3.7 0 1 0 7.4 0 3.7 3.7 0 0 0-7.4 0M4.8 20.5a7.2 7.2 0 0 1 14.4 0',
  won: 'M5.5 6h13a2 2 0 0 1 2 2v8.5a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2zM8 10l1.6 5 2.4-5 2.4 5L16 10',
  plus: 'M12 5v14M5 12h14',
  pin: 'M12 21s6.5-6 6.5-11a6.5 6.5 0 0 0-13 0c0 5 6.5 11 6.5 11zM9.7 10a2.3 2.3 0 1 0 4.6 0 2.3 2.3 0 0 0-4.6 0',
  phone: 'M6 3.8h3l1.6 4.2-2 1.5a11.5 11.5 0 0 0 5.9 5.9l1.5-2 4.2 1.6v3a2 2 0 0 1-2.2 2A16.5 16.5 0 0 1 4 6a2 2 0 0 1 2-2.2z',
  check: 'M5 12.5l4.5 4.5L19 7.5',
  gear: 'M4 7h10M18 7h2M4 12h2M10 12h10M4 17h8M16 17h4M14 7a2 2 0 1 0 4 0 2 2 0 0 0-4 0M6 12a2 2 0 1 0 4 0 2 2 0 0 0-4 0M12 17a2 2 0 1 0 4 0 2 2 0 0 0-4 0',
  close: 'M6 6l12 12M18 6L6 18',
  back: 'M15 5l-7 7 7 7',
  next: 'M9 5l7 7-7 7',
  search: 'M5 11a6 6 0 1 0 12 0 6 6 0 0 0-12 0M20 20l-4.6-4.6',
  msg: 'M4 5.5h16v11H10l-4 3.5v-3.5H4z',
  copy: 'M10.5 8.5H18a2 2 0 0 1 2 2V18a2 2 0 0 1-2 2h-7.5a2 2 0 0 1-2-2v-7.5a2 2 0 0 1 2-2zM15.5 8.5V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v7.5a2 2 0 0 0 2 2h2.5',
  menu: 'M4 7h16M4 12h16M4 17h16',
  bell: 'M6.5 16.5V11a5.5 5.5 0 0 1 11 0v5.5l1.5 2H5zM10 21h4',
  lock: 'M7 11h10a2 2 0 0 1 2 2v5.5a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V13a2 2 0 0 1 2-2zM8 11V8a4 4 0 0 1 8 0v3',
  cash: 'M6 3.5h12v17l-3-2-3 2-3-2-3 2zM9 8.5h6M9 12.5h6',
  tax: 'M6.5 3.500h11a2 2 0 0 1 2 2v13a2 2 0 0 1-2 2h-11a2 2 0 0 1-2-2v-13a2 2 0 0 1 2-2zM4.500 9h15M9.500 9v11.500M12.500 13h4M12.500 16.500h4',
  talk: 'M12 4c-4.700 0-8.500 3-8.500 6.700 0 2.400 1.600 4.500 4 5.700L7 20l3.600-2.700c.5.1.9.1 1.400.1 4.700 0 8.500-3 8.500-6.700S16.700 4 12 4z',
  quote: 'M6 3.500h8.500L19 8v12.500H6zM14 3.500V8.500h5M9 12.500h7M9 16h4.500',
  team: 'M5.8 8.5a3.2 3.2 0 1 0 6.4 0 3.2 3.2 0 0 0-6.4 0M3 19.5a6 6 0 0 1 12 0M15.5 5.7a3.2 3.2 0 0 1 0 5.6M17.5 14.3a6 6 0 0 1 3.5 5.2',
} as const;
export type EasyIconName = keyof typeof PATHS;

export function EasyIcon({ name, className = 'h-[22px] w-[22px]', bold = false }: { name: EasyIconName; className?: string; bold?: boolean }) {
  return (
    <svg className={`shrink-0 ${className}`} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={bold ? 2.3 : 1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d={PATHS[name]} />
    </svg>
  );
}

export const won = (n: number) => `${n.toLocaleString('ko-KR')}원`;
const WEEK = '일월화수목금토';
export function dayLabel(ymd: string): string {
  const [y, m, d] = ymd.split('-').map(Number);
  return `${m}월 ${d}일 ${WEEK[new Date(y!, m! - 1, d!).getDay()]}요일`;
}
export function shiftYmd(ymd: string, days: number): string {
  const [y, m, d] = ymd.split('-').map(Number);
  const t = new Date(y!, m! - 1, d! + days);
  return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`;
}
export function todayKst(): string {
  return new Date().toLocaleString('sv-SE', { timeZone: 'Asia/Seoul' }).slice(0, 10);
}
export function relativeDay(ymd: string | null, today: string): string {
  if (!ymd) return '날짜 미정';
  if (ymd === today) return '오늘';
  if (ymd === shiftYmd(today, 1)) return '내일';
  return dayLabel(ymd).replace(/ .요일$/, '');
}
export function timeLabel(job: Pick<EasyJob, 'slot' | 'timeDetail'>): string {
  const slot = job.slot === '조율' || !job.slot ? '' : job.slot;
  // 「9」「9:30」처럼 숫자만 적힌 시각은 읽기 좋게
  const detail = (job.timeDetail ?? '').replace(/^(\d{1,2})$/, '$1시');
  if (detail && slot && detail.startsWith(slot)) return detail;
  return [slot, detail].filter(Boolean).join(' ') || '시간 미정';
}
const COUNT = ['', '한', '두', '세', '네', '다섯', '여섯', '일곱', '여덟', '아홉', '열'];
export const houses = (n: number) => (COUNT[n] ? `${COUNT[n]} 집` : `${n}집`);

const TONE = {
  primary: 'easy-primary',
  line: 'border-2 border-easy-navy bg-white text-easy-navy',
  soft: 'bg-easy-tint text-easy-navy',
  danger: 'border-2 border-easy-navy bg-white text-red-700',
} as const;
const SIZE = { lg: 'easy-size-lg h-[54px] text-fluid-base', md: 'easy-size-md h-12 text-fluid-sm', sm: 'easy-size-sm h-11 text-fluid-xs' } as const;
const BASE =
  'easy-tap inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-xl px-3.5 font-bold focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 disabled:opacity-45';
export function easyBtn(tone: keyof typeof TONE, size: keyof typeof SIZE, extra = ''): string {
  return `${BASE} ${TONE[tone]} ${SIZE[size]} ${extra}`;
}
export function EasyButton({
  tone = 'primary',
  size = 'md',
  className = '',
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { tone?: keyof typeof TONE; size?: keyof typeof SIZE }) {
  return <button type="button" className={easyBtn(tone, size, className)} {...rest} />;
}

/** block=튀어나온 카드. 한 화면에서 가장 중요한 하나에만 쓴다. */
export function Card({ children, className = '', block = false }: { children: ReactNode; className?: string; block?: boolean }) {
  return <section className={`rounded-2xl border-2 border-easy-navy bg-white ${block ? 'easy-block' : ''} ${className}`}>{children}</section>;
}
/** 앱 아이콘의 반짝이. 일이 하나 끝나면 켜진다. */
export function Star({ className = 'h-[17px] w-[17px] text-white' }: { className?: string }) {
  return (
    <svg className={`shrink-0 ${className}`} viewBox="0 0 24 24" fill="currentColor" aria-hidden>
      <path d="M12 0c1.3 7.2 4.8 10.7 12 12-7.2 1.3-10.7 4.8-12 12-1.3-7.2-4.8-10.7-12-12C7.2 10.7 10.7 7.2 12 0z" />
    </svg>
  );
}
export function PageHead({ title, sub, right }: { title: string; sub?: string; right?: ReactNode }) {
  return (
    <header className="easy-band -mb-8 flex items-center justify-between gap-3 px-1 pb-[46px] pt-3.5">
      <div className="min-w-0">
        {sub ? <p className="text-fluid-xs font-bold text-easy-navy">{sub}</p> : null}
        <h1 className="easy-display easy-sign flex gap-2">
          <span className="min-w-0">{title}</span>
          <span className="flex" aria-hidden>
            <Star />
            <Star className="-ml-0.5 mt-3 h-[9px] w-[9px] text-white" />
          </span>
        </h1>
      </div>
      {right}
    </header>
  );
}
/** 흰 바탕의 떠 있는 네모 단추 — 오른쪽 위 알림·메뉴 */
export function FabLink({ to, icon, label, count = 0 }: { to: string; icon: EasyIconName; label: string; count?: number }) {
  return (
    <Link to={to} aria-label={count ? `${label} ${count}개` : label} className="easy-tap easy-block-sm relative flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border-2 border-easy-navy bg-white text-easy-navy">
      <EasyIcon name={icon} className="h-6 w-6" bold />
      {count > 0 ? (
        <span className="absolute -right-2.5 -top-2.5 flex h-[22px] min-w-[22px] items-center justify-center rounded-full border-2 border-easy-navy bg-red-600 px-1 text-[13px] font-bold leading-none text-white">
          {count > 9 ? '9+' : count}
        </span>
      ) : null}
    </Link>
  );
}
export function BackHead({ title, to = '/admin/easy' }: { title: string; to?: string }) {
  return (
    <header className="easy-band easy-band-line mb-4 flex h-[62px] items-center">
      <Link to={to} aria-label="뒤로" className="easy-tap -ml-2 flex h-12 w-12 shrink-0 items-center justify-center text-easy-navy">
        <EasyIcon name="back" className="h-[26px] w-[26px]" bold />
      </Link>
      <h1 className="easy-display easy-sign easy-sign-sm min-w-0 truncate pb-1 pr-1">{title}</h1>
    </header>
  );
}
/** 한 줄: 왼쪽 이름·설명, 오른쪽 누를 것 */
export function Line({ title, sub, warn, right, to }: { title: ReactNode; sub?: string; warn?: boolean; right?: ReactNode; to?: string }) {
  const text = (
    <>
      <p className="truncate text-fluid-xs font-bold text-easy-navy">{title}</p>
      {sub ? <p className={`text-fluid-2xs ${warn ? 'text-easy-warn' : 'text-easy-sub'}`}>{sub}</p> : null}
    </>
  );
  return (
    <div className="flex items-center gap-2.5 border-t border-easy-line py-2 first:border-t-0">
      {to ? (
        <Link to={to} className="easy-tap min-w-0 flex-1 py-1">
          {text}
        </Link>
      ) : (
        <div className="min-w-0 flex-1">{text}</div>
      )}
      {right}
    </div>
  );
}
export function Loading() {
  return (
    <div className="space-y-3" role="status" aria-label="불러오는 중">
      {[180, 72, 120].map((h) => (
        <div key={h} style={{ height: h }} className="animate-pulse rounded-2xl bg-white/70 motion-reduce:animate-none" />
      ))}
    </div>
  );
}
export function LoadFailed({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <Card className="p-5 text-center">
      <p className="pb-3 text-fluid-xs text-easy-sub">{message}</p>
      <EasyButton tone="line" onClick={onRetry}>
        다시 불러오기
      </EasyButton>
    </Card>
  );
}
export const mapUrl = (address: string) => `https://map.kakao.com/link/search/${encodeURIComponent(address)}`;
export const telUrl = (phone: string) => `tel:${phone.replace(/[^\d+]/g, '')}`;
