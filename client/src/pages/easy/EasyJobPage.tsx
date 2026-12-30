import { useState, type ReactNode } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { getEasyJob, syncEasyForm, type EasyJob } from '../../api/easy';
import { updateInquiry } from '../../api/inquiries';
import { confirmDialog, toast } from '../../components/ui/Toast';
import { EasyDialog, nextStepLabel, nextStepOf, useEasyJobActions } from './easyJobActions';
import { useEasyLock } from './easyLock';
import { SendForm } from './easySendForm';
import { Group, Money, Pick } from './EasyNewBookingPage';
import { BackHead, Card, dayLabel, EasyButton, easyBtn, EasyIcon, LoadFailed, Loading, mapUrl, Star, telUrl, timeLabel, won } from './easyUi';
import { useEasyData } from './useEasyData';

const PAPERS = [
  { label: '견적서', path: '/admin/inquiries/quotations', to: '/admin/easy/quotes/new' },
  { label: '현금영수증', path: '/admin/inquiries/receipts/cashbill', to: '/admin/easy/receipts/cash' },
  { label: '세금계산서', path: '/admin/inquiries/receipts/taxinvoice', to: '/admin/easy/receipts/tax' },
];

export function EasyJobPage() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const { data: job, error, reload } = useEasyData((t) => getEasyJob(t, id), id);
  const act = useEasyJobActions(() => void reload());
  const lock = useEasyLock();
  const [edit, setEdit] = useState<'date' | 'money' | null>(null);
  if (!job) {
    return (
      <>
        <BackHead title="예약" />
        {error ? <LoadFailed message={error} onRetry={() => void reload()} /> : <Loading />}
      </>
    );
  }
  const step = nextStepOf(job);
  const home = [job.areaPyeong && `${job.areaPyeong}평`, job.roomCount && `방 ${job.roomCount}개`, job.bathroomCount && `화장실 ${job.bathroomCount}개`]
    .filter(Boolean)
    .join(', ');

  // 이미 보낸 안내글에는 옛 날짜·금액이 적혀 있다
  const afterEdit = () => {
    setEdit(null);
    if (job.waitingForm) toast.success({ title: '발주서도 함께 바꿨어요', body: '이미 보냈다면 안내글을 다시 보내 주세요.' });
  };
  const editMoney = () => {
    if (job.waitingForm && job.form?.hasExtraWorks) {
      toast.info({ title: '추가 시공이 있는 예약이에요', body: '이 예약의 금액은 전체 화면의 접수에서 바꿔 주세요.' });
      return;
    }
    setEdit('money');
  };
  const cancel = async () => {
    if (!(await confirmDialog({ title: `${job.name} 고객님 예약을 취소할까요?`, body: '일정에서 빠져요.', confirmLabel: '예약 취소', cancelLabel: '그냥 두기', danger: true }))) return;
    if (await act.run(job.id, (t) => updateInquiry(t, job.id, { status: 'CANCELLED' }))) navigate('/admin/easy');
  };

  return (
    <div className="lg:max-w-[560px]">
      <BackHead title={`${job.name} 고객님`} />
      <div className="space-y-3">
        <div className="flex gap-2">
          {job.address ? (
            <a href={mapUrl(job.address)} target="_blank" rel="noreferrer" className={easyBtn('line', 'sm', 'easy-pick min-w-0 flex-1 !px-1')}>
              <EasyIcon name="pin" className="h-5 w-5" />길찾기
            </a>
          ) : (
            <EasyButton tone="line" size="sm" className="easy-pick min-w-0 flex-1 !px-1" onClick={() => act.askAddress(job)}>
              <EasyIcon name="pin" className="h-5 w-5" />주소 넣기
            </EasyButton>
          )}
          {job.phone ? (
            <>
              <a href={telUrl(job.phone)} className={easyBtn('line', 'sm', 'easy-pick min-w-0 flex-1 !px-1')}>
                <EasyIcon name="phone" className="h-5 w-5" />전화
              </a>
              <a href={`sms:${job.phone.replace(/[^\d+]/g, '')}`} className={easyBtn('line', 'sm', 'easy-pick min-w-0 flex-1 !px-1 lg:hidden')}>
                <EasyIcon name="msg" className="h-5 w-5" />문자
              </a>
            </>
          ) : null}
        </div>
        <Card className="px-4 py-1.5">
          <Row k="날짜">{job.date ? `${dayLabel(job.date)}, ${timeLabel(job)}` : '아직 안 정했어요'}</Row>
          <Row k="주소" warn={!job.address}>
            {job.address ?? '고객이 아직 발주서를 안 썼어요'}
          </Row>
          {home ? <Row k="집">{home}</Row> : null}
          {job.phone ? <Row k="전화번호">{job.phone}</Row> : null}
          {job.note ? <Row k="고객 메모">{job.note}</Row> : null}
        </Card>
        <Card className="px-4 py-1.5">
          <Row k="총 금액">{won(job.total)}</Row>
          {job.deposit ? <Row k="예약금">{won(job.deposit)}</Row> : null}
          <Row k="잔금" warn={!job.received && job.balance > 0}>
            {won(job.balance)} {job.balance > 0 ? (job.received ? '받음' : '아직 안 받음') : ''}
          </Row>
        </Card>
        {step === 'send' && job.form ? (
          <Card block className="px-4 py-[18px]">
            <SendForm job={job} act={act} title="고객이 아직 발주서를 안 썼어요" />
          </Card>
        ) : job.waitingForm && job.form ? (
          <div className="flex gap-2">
            {job.phone ? (
              <EasyButton tone="line" size="sm" className="flex-1 lg:hidden" disabled={act.busyId !== null} onClick={() => void act.textForm(job)}>
                발주서 문자로
              </EasyButton>
            ) : null}
            <EasyButton tone="line" size="sm" className="flex-1" disabled={act.busyId !== null} onClick={() => void act.copyForm(job)}>
              발주서 복사
            </EasyButton>
          </div>
        ) : null}
        <div className="flex gap-2">
          <EasyButton tone="line" size="sm" className="easy-pick flex-1 !px-1" onClick={() => setEdit('date')}>
            날짜 바꾸기
          </EasyButton>
          <EasyButton tone="line" size="sm" className="easy-pick flex-1 !px-1" onClick={editMoney}>
            금액 바꾸기
          </EasyButton>
          <EasyButton tone="danger" size="sm" className="easy-pick flex-1 !px-1" onClick={() => void cancel()}>
            예약 취소
          </EasyButton>
        </div>
        <div className="flex gap-2">
          {PAPERS.map((p) =>
            lock.stateOf(p.path).state === 'enabled' ? (
              <Link key={p.path} to={`${p.to}?job=${job.id}`} className={easyBtn('line', 'sm', 'easy-pick min-w-0 flex-1 !px-1')}>
                {p.label}
              </Link>
            ) : (
              <EasyButton key={p.path} tone="line" size="sm" className="easy-pick min-w-0 flex-1 !bg-easy-off !px-1 !text-easy-sub" onClick={() => lock.open(p.path, p.label)}>
                <EasyIcon name="lock" className="-mr-1 h-4 w-4" bold />
                {p.label}
              </EasyButton>
            ),
          )}
        </div>
        <div className="easy-tail pt-3">
          {step === 'send' ? null : step === 'finished' ? (
            <p className="flex h-[54px] items-center justify-center gap-2 rounded-xl bg-easy-pick2 text-fluid-base font-bold text-easy-navy">
              <Star className="h-5 w-5 text-easy-blue" />이 집은 다 끝났어요
            </p>
          ) : (
            <EasyButton size="lg" className="w-full" disabled={act.busyId !== null} onClick={() => void act.next(job)}>
              {nextStepLabel(job)}
            </EasyButton>
          )}
          {job.done ? (
            <button type="button" disabled={act.busyId !== null} onClick={() => void act.undo(job)} className="h-11 w-full text-fluid-xs font-bold text-easy-sub">
              방금 누른 것 되돌리기
            </button>
          ) : null}
        </div>
      </div>
      {edit === 'date' ? (
        <DateDialog job={job} busy={act.busyId !== null} onClose={() => setEdit(null)} onSave={(date, slot) =>
          void act
            .run(job.id, async (t) => {
              await updateInquiry(t, job.id, {
                preferredDate: `${date}T12:00:00+09:00`,
                preferredTime: slot,
                // 오전에서 오후로 바뀌면 예전 시각은 맞지 않는다
                ...(slot !== job.slot ? { preferredTimeDetail: '' } : {}),
              });
              await syncEasyForm(t, job.id);
            })
            .then((ok) => ok && afterEdit())
        } />
      ) : null}
      {edit === 'money' ? (
        <MoneyDialog job={job} busy={act.busyId !== null} onClose={() => setEdit(null)} onSave={(total, deposit) =>
          void act
            .run(job.id, async (t) => {
              await updateInquiry(t, job.id, { serviceTotalAmount: total, serviceDepositAmount: deposit, serviceBalanceAmount: total - deposit });
              await syncEasyForm(t, job.id);
            })
            .then((ok) => ok && afterEdit())
        } />
      ) : null}
      {act.dialog}
      {lock.dialog}
    </div>
  );
}

function Row({ k, warn, children }: { k: string; warn?: boolean; children: ReactNode }) {
  return (
    <div className="flex gap-2.5 border-t border-easy-line py-2 text-fluid-xs first:border-t-0">
      <span className="w-[72px] shrink-0 text-easy-sub">{k}</span>
      <span className={`min-w-0 flex-1 whitespace-pre-line break-words font-bold ${warn ? 'text-easy-warn' : 'text-easy-navy'}`}>{children}</span>
    </div>
  );
}
function DialogButtons({ onClose, onSave, disabled }: { onClose: () => void; onSave: () => void; disabled: boolean }) {
  return (
    <div className="mt-5 flex gap-2">
      <EasyButton tone="line" className="flex-1" onClick={onClose}>
        닫기
      </EasyButton>
      <EasyButton className="flex-1" disabled={disabled} onClick={onSave}>
        저장
      </EasyButton>
    </div>
  );
}
function DateDialog({ job, busy, onClose, onSave }: { job: EasyJob; busy: boolean; onClose: () => void; onSave: (d: string, s: string) => void }) {
  const [date, setDate] = useState(job.date ?? '');
  const [slot, setSlot] = useState(job.slot ?? '');
  const known = ['오전', '오후', '조율'];
  const slots = job.slot && !known.includes(job.slot) ? [job.slot, ...known] : known;
  return (
    <EasyDialog title="언제로 바꿀까요?" onClose={onClose}>
      <input type="date" aria-label="청소하는 날" value={date} onChange={(e) => setDate(e.target.value)} className="h-[50px] w-full rounded-xl border-2 border-easy-navy px-3.5 text-fluid-base font-medium outline-none focus:ring-2 focus:ring-easy-blue" />
      <div className="mt-3 flex gap-2">
        {slots.map((s) => (
          <Pick key={s} on={slot === s} onClick={() => setSlot(s)}>
            {s === '조율' ? '아직 몰라요' : s}
          </Pick>
        ))}
      </div>
      <DialogButtons onClose={onClose} disabled={busy || !date || !slot} onSave={() => onSave(date, slot)} />
    </EasyDialog>
  );
}
function MoneyDialog({ job, busy, onClose, onSave }: { job: EasyJob; busy: boolean; onClose: () => void; onSave: (t: number, d: number) => void }) {
  const [total, setTotal] = useState(job.total);
  const [deposit, setDeposit] = useState(job.deposit);
  return (
    <EasyDialog title="금액을 바꿀까요?" onClose={onClose}>
      <div className="space-y-3">
        <Group label="총 금액">
          <Money label="총 금액" value={total} onChange={setTotal} />
        </Group>
        <Group label="받은 예약금">
          <Money label="받은 예약금" value={deposit} onChange={setDeposit} />
        </Group>
        <p className={`text-fluid-xs ${deposit > total ? 'text-easy-warn' : 'text-easy-sub'}`}>
          {deposit > total ? '예약금이 총 금액보다 커요.' : `잔금은 ${won(total - deposit)}이에요.`}
        </p>
      </div>
      <DialogButtons onClose={onClose} disabled={busy || !total || deposit > total} onSave={() => onSave(total, deposit)} />
    </EasyDialog>
  );
}
