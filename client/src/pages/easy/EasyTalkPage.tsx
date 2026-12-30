import { useState } from 'react';
import { Link } from 'react-router-dom';
import type { AlimtalkTemplateCode } from '@shared/alimtalkPolicy';
import { getEasyJob } from '../../api/easy';
import { getTenantAlimtalkSendLogs, patchTenantAlimtalkSettings, type AlimtalkSendLogListItem } from '../../api/alimtalk';
import { toast } from '../../components/ui/Toast';
import { getToken } from '../../stores/auth';
import { useEasyJobActions } from './easyJobActions';
import { BackHead, Card, dayLabel, EasyButton, easyBtn, Line, LoadFailed, Loading, todayKst, won } from './easyUi';
import { useEasyData } from './useEasyData';
import { useEasyWallet } from './easyWallet';

const AUTO: { code: AlimtalkTemplateCode; title: string; sub: string }[] = [
  { code: 'CBISEO_CUST_ORDER_DONE', title: '발주서를 받았을 때', sub: '고객에게 접수됐다고 알려요' },
  { code: 'CBISEO_CUST_SCHEDULE_D2', title: '취소 마감일이 다가올 때', sub: '예약 날짜를 한 번 더 알려요' },
];
const SENT: Record<string, string> = {
  CBISEO_CUST_ORDER_LINK: '발주서 보내기',
  CBISEO_CUST_ORDER_DONE: '발주서 받았어요',
  CBISEO_CUST_SCHEDULE_D2: '예약 날짜 알림',
  CBISEO_CUST_PAY_LINK: '카드 결제 안내',
  CBISEO_CUST_CHANGE: '바뀐 예약 안내',
};
function whenOf(iso: string): string {
  const t = new Date(iso).toLocaleString('sv-SE', { timeZone: 'Asia/Seoul' });
  const day = t.slice(0, 10);
  return day === todayKst() ? `오늘 ${Number(t.slice(11, 13))}시` : dayLabel(day).replace(/ .요일$/, '');
}

export function EasyTalkPage() {
  const money = useEasyWallet('/admin/easy/talk');
  const logs = useEasyData((t) => getTenantAlimtalkSendLogs(t, { templateCode: 'all', limit: 20 }), 'talk-logs');
  const act = useEasyJobActions(() => undefined);
  const [saving, setSaving] = useState(false);
  const w = money.wallet;
  if (!w) {
    return (
      <>
        <BackHead title="알림톡" />
        {money.error ? <LoadFailed message={money.error} onRetry={() => void money.reload()} /> : <Loading />}
      </>
    );
  }
  const flip = async (code: AlimtalkTemplateCode, enabled: boolean) => {
    const token = getToken();
    if (!token || saving) return;
    setSaving(true);
    try {
      await patchTenantAlimtalkSettings(token, { templates: [{ code, enabled }] });
      await money.reload();
    } catch (e) {
      toast.error({ title: '바꾸지 못했어요', body: e instanceof Error ? e.message : undefined });
    }
    setSaving(false);
  };
  /** 못 간 발주서 안내는 내 휴대폰 문자로 다시 보낸다 */
  const byText = async (l: AlimtalkSendLogListItem) => {
    const token = getToken();
    if (!token || !l.inquiryId) return;
    try {
      const job = await getEasyJob(token, l.inquiryId);
      if (!job.form || !job.phone) toast.info({ title: '보낼 발주서나 전화번호가 없어요' });
      else await act.textForm(job);
    } catch (e) {
      toast.error({ title: '열지 못했어요', body: e instanceof Error ? e.message : undefined });
    }
  };
  const failed = (l: AlimtalkSendLogListItem) => l.status === 'failed';
  return (
    <div className="easy-tail space-y-3.5 lg:max-w-[560px]">
      <BackHead title="알림톡" />
      <Card block className="flex items-center gap-3 px-4 py-3.5">
        <div className="min-w-0 flex-1">
          <p className="text-fluid-xs text-easy-sub">남은 충전금</p>
          <p className="text-fluid-xl font-bold tabular-nums">{won(w.prepaidBalanceKrw)}</p>
          <p className="text-fluid-2xs text-easy-sub">
            {w.monthlyFreeUnlimited ? '이번 달은 모두 무료예요' : w.monthlyFreeEnabled ? `이번 달 무료 ${w.monthlyFreeRemaining}건 남음` : `한 건에 ${w.unitPriceAtaKrw}원`}
          </p>
        </div>
        <EasyButton onClick={() => money.openCharge()}>충전</EasyButton>
      </Card>
      <Link to="/admin/easy/talk/history" className={easyBtn('line', 'md', 'w-full')}>
        충전 내역 보기
      </Link>
      <Card className="px-4 pb-1.5 pt-3">
        <h2 className="text-fluid-xs font-bold">저절로 보내기</h2>
        {AUTO.map((a) => {
          const on = w.templates.find((t) => t.code === a.code)?.enabled ?? false;
          return <Line key={a.code} title={a.title} sub={a.sub} right={<Switch label={a.title} on={on} disabled={saving} onClick={() => void flip(a.code, !on)} />} />;
        })}
      </Card>
      <Card className="px-4 pb-1.5 pt-3">
        <div className="flex items-center justify-between">
          <h2 className="text-fluid-xs font-bold">보낸 알림톡</h2>
          <Link to="/admin/team-leaders/alimtalk" className="-my-2 flex h-11 items-center text-fluid-xs font-bold text-easy-link">
            모두 보기
          </Link>
        </div>
        {!logs.data ? (
          <p className="py-3 text-fluid-xs text-easy-sub">{logs.error ?? '불러오고 있어요'}</p>
        ) : logs.data.items.length === 0 ? (
          <p className="py-3 text-fluid-xs text-easy-sub">아직 보낸 알림톡이 없어요.</p>
        ) : (
          logs.data.items.map((l) => (
            <Line
              key={l.id}
              to={l.inquiryId ? `/admin/easy/job/${l.inquiryId}` : undefined}
              title={l.customerName ? `${l.customerName} 고객님` : l.toPhone}
              sub={failed(l) ? l.errorMessage ?? '보내지 못했어요' : `${SENT[l.templateCode] ?? '알림톡'}, ${whenOf(l.createdAt)}`}
              warn={failed(l)}
              right={
                failed(l) && l.templateCode === 'CBISEO_CUST_ORDER_LINK' && l.inquiryId ? (
                  <EasyButton tone="soft" size="sm" className="shrink-0 lg:!hidden" disabled={act.busyId !== null} onClick={() => void byText(l)}>
                    문자로
                  </EasyButton>
                ) : (
                  <span className={`shrink-0 text-fluid-xs font-bold ${failed(l) ? 'text-easy-warn' : 'text-easy-link'}`}>{failed(l) ? '못 보냄' : l.status === 'success' ? (l.deliveredChannel && l.deliveredChannel !== 'ATA' ? '문자로 감' : '보냄') : '보내는 중'}</span>
                )
              }
            />
          ))
        )}
      </Card>
      {money.dialog}
    </div>
  );
}

function Switch({ label, on, disabled, onClick }: { label: string; on: boolean; disabled: boolean; onClick: () => void }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} disabled={disabled} onClick={onClick} className="easy-tap -mr-1 flex h-11 w-16 shrink-0 items-center justify-center">
      <span className={`flex h-8 w-[58px] items-center rounded-full border-2 border-easy-navy px-[3px] ${on ? 'justify-end bg-easy-blue' : 'justify-start bg-easy-off'}`}>
        <span className="h-[22px] w-[22px] rounded-full border-2 border-easy-navy bg-white" />
      </span>
    </button>
  );
}
