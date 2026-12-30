import { useState } from 'react';
import type { EasyJob } from '../../api/easy';
import { getTenantAlimtalkSettings } from '../../api/alimtalk';
import { OrderLinkAlimtalkError, sendOrderFormOrderLinkAlimtalk } from '../../api/orderform';
import { toast } from '../../components/ui/Toast';
import { getToken } from '../../stores/auth';
import type { useEasyJobActions } from './easyJobActions';
import { useEasyLock } from './easyLock';
import { EasyButton, EasyIcon, Star } from './easyUi';
import { useEasyData } from './useEasyData';

const TALK_PATH = '/admin/team-leaders/alimtalk';

/** 발주서 보내기: 알림톡(쓸 수 있는 요금제) → 내 휴대폰 문자 → 복사 */
export function SendForm({ job, act, title = '이제 고객에게 발주서를 보내세요' }: { job: EasyJob; act: ReturnType<typeof useEasyJobActions>; title?: string }) {
  const lock = useEasyLock();
  const talkOn = lock.stateOf(TALK_PATH).state === 'enabled' && /^01\d{8,9}$/.test((job.phone ?? '').replace(/\D/g, '')) && !!job.form;
  return talkOn ? <WithTalk job={job} act={act} title={title} /> : <WithoutTalk job={job} act={act} title={title} />;
}

type Props = { job: EasyJob; act: ReturnType<typeof useEasyJobActions>; title: string };

function WithTalk({ job, act, title }: Props) {
  const { data: w } = useEasyData(getTenantAlimtalkSettings, 'send-wallet');
  const [state, setState] = useState<'idle' | 'busy' | 'sent'>('idle');
  const off = w?.templates.find((t) => t.code === 'CBISEO_CUST_ORDER_LINK')?.enabled === false;
  const free = !w ? '' : w.monthlyFreeUnlimited ? '이번 달은 모두 무료예요' : w.monthlyFreeRemaining > 0 ? `이번 달 무료 ${w.monthlyFreeQuota}건 중 ${w.monthlyFreeRemaining}건 남았어요` : w.canSend ? `한 건에 ${w.unitPriceAtaKrw}원이 충전금에서 나가요` : '충전금이 없어요. 문자나 복사로 보내 주세요';
  const send = async () => {
    const token = getToken();
    if (!token || !job.form || state === 'busy') return;
    setState('busy');
    try {
      await sendOrderFormOrderLinkAlimtalk(token, job.form.id);
      setState('sent');
    } catch (e) {
      setState('idle');
      toast.error({ title: '알림톡을 보내지 못했어요', body: `${e instanceof Error ? e.message : ''} ${e instanceof OrderLinkAlimtalkError && !e.smsAvailable ? '' : '문자로 보내 보세요.'}`.trim() });
    }
  };
  if (off) return <WithoutTalk job={job} act={act} title={title} />;
  const sent = state === 'sent';
  return (
    <>
      <h2 className="flex items-center gap-2 text-fluid-base font-bold">
        {sent ? <Star className="h-5 w-5 text-easy-blue" /> : null}
        {sent ? '알림톡을 보냈어요' : title}
      </h2>
      <p className="pb-4 pt-1 text-fluid-xs text-easy-sub">{sent ? '고객이 다 적으면 알림으로 알려 드려요.' : '주소와 방 개수는 고객이 직접 적어요.'}</p>
      {sent ? null : (
        <>
          <EasyButton size="lg" className="w-full" disabled={state === 'busy' || (w != null && !w.canSend)} onClick={() => void send()}>
            <EasyIcon name="talk" className="h-[21px] w-[21px]" bold />
            {state === 'busy' ? '보내고 있어요' : '알림톡으로 보내기'}
          </EasyButton>
          <p className="min-h-[34px] pb-2.5 pt-2.5 text-fluid-2xs text-easy-sub">{free}</p>
        </>
      )}
      <div className="flex gap-2">
        <EasyButton tone="line" className="min-w-0 flex-1 lg:hidden" disabled={act.busyId !== null} onClick={() => void act.textForm(job)}>
          문자로
        </EasyButton>
        <EasyButton tone="line" className="min-w-0 flex-1" disabled={act.busyId !== null} onClick={() => void act.copyForm(job)}>
          복사하기
        </EasyButton>
      </div>
    </>
  );
}

function WithoutTalk({ job, act, title }: Props) {
  return (
    <>
      <h2 className="text-fluid-base font-bold">{title}</h2>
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
    </>
  );
}
