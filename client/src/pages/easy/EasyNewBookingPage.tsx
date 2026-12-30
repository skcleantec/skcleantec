import { useState, type ReactNode } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { getEasyBookingDefaults, getEasyJob, type EasyJob } from '../../api/easy';
import { createOrderForm } from '../../api/orderform';
import { confirmDialog, toast } from '../../components/ui/Toast';
import { getToken } from '../../stores/auth';
import { useEasyJobActions } from './easyJobActions';
import { BackHead, Card, dayLabel, EasyButton, EasyIcon, shiftYmd, Star, timeLabel, todayKst } from './easyUi';

const FIELD =
  'h-[50px] w-full rounded-xl border-2 border-easy-navy bg-white px-3.5 text-fluid-base font-medium text-easy-navy outline-none placeholder:text-easy-sub focus:ring-2 focus:ring-easy-blue';
const digitsOf = (s: string) => Number(s.replace(/\D/g, '').slice(0, 9)) || 0;

export function EasyNewBookingPage() {
  const [params] = useSearchParams();
  const today = todayKst();
  const fromCalendar = params.get('date');
  const firstDate = fromCalendar && /^\d{4}-\d{2}-\d{2}$/.test(fromCalendar) ? fromCalendar : '';
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [date, setDate] = useState(firstDate);
  const [slot, setSlot] = useState('');
  const [area, setArea] = useState('');
  const [total, setTotal] = useState(0);
  const [depositOpen, setDepositOpen] = useState(false);
  const [deposit, setDeposit] = useState(0);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState<EasyJob | null>(null);

  const quick = [
    { v: today, label: '오늘' },
    { v: shiftYmd(today, 1), label: '내일' },
    { v: shiftYmd(today, 2), label: '모레' },
  ];
  const otherDate = date !== '' && !quick.some((d) => d.v === date);
  const [pickOther, setPickOther] = useState(false);
  const dirty = Boolean(name || phone || total || area);
  const navigate = useNavigate();

  const leave = async () => {
    if (!dirty || (await confirmDialog({ title: '적은 내용을 버릴까요?', confirmLabel: '버리기', cancelLabel: '계속 적기' }))) {
      navigate('/admin/easy');
    }
  };

  const save = async () => {
    const token = getToken();
    if (!token || saving) return;
    const missing = [
      !name.trim() && '고객 이름',
      !date && '청소하는 날',
      !slot && '시간',
      !total && '총 금액',
    ].filter(Boolean);
    if (missing.length) {
      toast.error({ title: '이것만 더 적어 주세요', body: missing.join(', ') });
      return;
    }
    if (deposit > total) {
      toast.error({ title: '예약금이 총 금액보다 커요', body: '금액을 다시 봐 주세요.' });
      return;
    }
    setSaving(true);
    try {
      const { leadSource } = await getEasyBookingDefaults(token);
      const pyeong = Number(area);
      const form = await createOrderForm(token, {
        customerName: name.trim(),
        customerPhone: phone.trim() || null,
        totalAmount: total,
        depositAmount: deposit,
        balanceAmount: total - deposit,
        preferredDate: date,
        preferredTime: slot,
        ...(pyeong > 0 ? { areaPyeong: pyeong, areaBasis: '공급' } : {}),
        leadSource: leadSource ?? undefined,
        simpleBooking: true,
      });
      const inquiryId = (form as { inquiries?: { id: string }[] }).inquiries?.[0]?.id;
      if (inquiryId) setSaved(await getEasyJob(token, inquiryId));
      else navigate('/admin/easy');
    } catch (e) {
      toast.error({ title: '저장하지 못했어요', body: e instanceof Error ? e.message : undefined });
    } finally {
      setSaving(false);
    }
  };

  if (saved) return <Saved job={saved} />;

  return (
    <div className="lg:max-w-[560px]">
      <div onClickCapture={(e) => { if ((e.target as HTMLElement).closest('a')) { e.preventDefault(); e.stopPropagation(); void leave(); } }}>
        <BackHead title="새 예약" />
      </div>
      <form
        className="space-y-[18px] px-1 pt-1"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <Field label="고객 이름">
          <input className={FIELD} value={name} onChange={(e) => setName(e.target.value)} autoComplete="off" placeholder="김하늘" />
        </Field>
        <Field label="전화번호" hint="몰라도 돼요">
          <input className={FIELD} type="tel" inputMode="tel" value={phone} onChange={(e) => setPhone(formatPhone(e.target.value))} autoComplete="off" placeholder="010-0000-0000" />
        </Field>
        <Group label="청소하는 날">
          <div className="flex gap-2">
            {quick.map((d) => (
              <Pick key={d.v} on={date === d.v && !pickOther} onClick={() => { setDate(d.v); setPickOther(false); }}>
                {d.label}
              </Pick>
            ))}
            <Pick on={otherDate || pickOther} onClick={() => setPickOther(true)}>
              다른 날
            </Pick>
          </div>
          {otherDate || pickOther ? (
            <input type="date" aria-label="청소하는 날 고르기" className={`${FIELD} mt-2`} min={today} value={date} onChange={(e) => setDate(e.target.value)} />
          ) : null}
          {date ? <p className="pt-1.5 text-fluid-2xs text-easy-sub">{dayLabel(date)}</p> : null}
        </Group>
        <Group label="시간">
          <div className="flex gap-2">
            {[['오전', '오전'], ['오후', '오후'], ['조율', '아직 몰라요']].map(([v, label]) => (
              <Pick key={v} on={slot === v} onClick={() => setSlot(v!)}>
                {label}
              </Pick>
            ))}
          </div>
        </Group>
        <Field label="평수" hint="몰라도 돼요. 고객이 적어요">
          <span className="relative block">
            <input className={`${FIELD} pr-12`} inputMode="decimal" value={area} onChange={(e) => setArea(e.target.value.replace(/[^\d.]/g, '').slice(0, 5))} placeholder="24" />
            <span className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-fluid-xs text-easy-sub">평</span>
          </span>
        </Field>
        <Group label="총 금액">
          <Money label="총 금액" value={total} onChange={setTotal} />
          <div className="mt-2 flex gap-2">
            {[10_000, 50_000, 100_000].map((n) => (
              <Pick key={n} on={false} onClick={() => setTotal((v) => v + n)}>
                +{n / 10_000}만
              </Pick>
            ))}
            <Pick on={false} onClick={() => setTotal(0)}>
              지우기
            </Pick>
          </div>
        </Group>
        {depositOpen ? (
          <Group label="받은 예약금">
            <Money label="받은 예약금" value={deposit} onChange={setDeposit} />
          </Group>
        ) : (
          <button type="button" className="-mt-2 h-11 text-fluid-xs font-bold text-easy-link" onClick={() => setDepositOpen(true)}>
            예약금을 받았으면 적기
          </button>
        )}
        <div className="easy-tail pt-1">
          <EasyButton type="submit" size="lg" className="w-full" disabled={saving}>
            {saving ? '저장하고 있어요' : '예약 저장'}
          </EasyButton>
        </div>
      </form>
    </div>
  );
}

function Saved({ job }: { job: EasyJob }) {
  const navigate = useNavigate();
  const act = useEasyJobActions(() => undefined);
  return (
    <div className="easy-tail flex flex-col lg:max-w-[480px]">
      <header className="easy-band -mb-7 px-1.5 pb-14 pt-14 lg:pt-8">
        <Star className="easy-star-on absolute right-7 top-10 h-14 w-14 text-white" />
        <Star className="easy-star-on absolute right-3 top-24 h-[26px] w-[26px] text-white" />
        <h1 className="easy-display easy-sign easy-sign-lg">예약했어요</h1>
        <p className="pt-2 text-fluid-xs font-bold text-easy-navy">
          {job.date ? `${dayLabel(job.date)} ${timeLabel(job)}, ` : ''}
          {job.name} 고객님
        </p>
      </header>
      <Card block className="relative px-4 py-[18px]">
        <h2 className="text-fluid-base font-bold">이제 고객에게 발주서를 보내세요</h2>
        <p className="pb-4 pt-1 text-fluid-xs text-easy-sub">주소와 방 개수는 고객이 직접 적어요.</p>
        <div className="space-y-3">
          {job.phone ? (
            <EasyButton size="lg" className="w-full lg:hidden" disabled={act.busyId !== null} onClick={() => void act.textForm(job)}>
              <EasyIcon name="msg" className="h-[21px] w-[21px]" />
              문자로 보내기
            </EasyButton>
          ) : null}
          <EasyButton tone={job.phone ? 'line' : 'primary'} size="lg" className="w-full" disabled={act.busyId !== null} onClick={() => void act.copyForm(job)}>
            <EasyIcon name="copy" className="h-5 w-5" />
            복사해서 숨고·카톡에 붙이기
          </EasyButton>
        </div>
      </Card>
      <button type="button" className="mt-6 h-12 text-fluid-sm font-bold text-easy-sub" onClick={() => navigate('/admin/easy')}>
        오늘 화면으로
      </button>
    </div>
  );
}

function formatPhone(raw: string): string {
  const d = raw.replace(/\D/g, '').slice(0, 12);
  if (!/^01\d/.test(d)) return raw.replace(/[^\d-]/g, '').slice(0, 14);
  if (d.length < 4) return d;
  if (d.length < 8) return `${d.slice(0, 3)}-${d.slice(3)}`;
  return `${d.slice(0, 3)}-${d.slice(3, d.length - 4)}-${d.slice(-4)}`;
}
function Label({ text, hint }: { text: string; hint?: string }) {
  return (
    <span className="mb-1.5 block text-fluid-xs font-bold text-easy-navy">
      {text}
      {hint ? <span className="font-medium text-easy-sub"> {hint}</span> : null}
    </span>
  );
}
function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="block">
      <Label text={label} hint={hint} />
      {children}
    </label>
  );
}
export function Group({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div role="group" aria-label={label}>
      <Label text={label} />
      {children}
    </div>
  );
}
export function Pick({ on, onClick, children }: { on: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={`easy-tap easy-pick h-12 min-w-0 flex-1 whitespace-nowrap rounded-xl border-2 border-easy-navy px-1 font-bold text-easy-navy ${
        on ? 'bg-easy-pick ring-2 ring-inset ring-easy-blue' : 'bg-white'
      }`}
    >
      {children}
    </button>
  );
}
export function Money({ label, value, onChange }: { label: string; value: number; onChange: (n: number) => void }) {
  return (
    <span className="relative block">
      <input
        aria-label={label}
        className={`${FIELD} pr-12 font-bold tabular-nums`}
        inputMode="numeric"
        value={value ? value.toLocaleString('ko-KR') : ''}
        onChange={(e) => onChange(digitsOf(e.target.value))}
        placeholder="0"
      />
      <span className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-fluid-xs text-easy-sub">원</span>
    </span>
  );
}
