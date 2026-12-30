import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { getEasyPlan, openEasyPlanCard } from '../../api/easy';
import { invalidateAuthMeCache } from '../../api/auth';
import { clearAuthMeSnapshot } from '../../api/authMeSnapshot';
import { cancelTenantPlanUpgradeRequest, createTenantPlanUpgradeRequest } from '../../api/tenantPlanUpgrade';
import { confirmDialog, toast } from '../../components/ui/Toast';
import { getToken } from '../../stores/auth';
import { copyTextToClipboard } from '../../utils/clipboard';
import { markEasyPay } from '../../utils/easyPay';
import { BackHead, Card, EasyButton, easyBtn, EasyIcon, type EasyIconName, LoadFailed, Loading, Star, won } from './easyUi';
import { useEasyData } from './useEasyData';

const WHAT: Record<string, string> = {
  standard: '현금영수증, 세금계산서, 알림톡, 카드 결제받기',
  standard_plus: 'Standard에 전자계약, 직원 급여, 파트너 연결까지',
  premium: '사용량 제한 없이 전부 다. 브랜드 2개까지',
};
const pickCls = (on: boolean) => (on ? 'easy-block bg-easy-pick' : 'bg-white');

export function EasyPlanPage() {
  const [params] = useSearchParams();
  const { data, error, reload } = useEasyData(getEasyPlan, 'plan');
  const [picked, setPicked] = useState(params.get('pick') ?? 'standard');
  const [pay, setPay] = useState<'card' | 'bank'>('card');
  const [busy, setBusy] = useState(false);
  if (!data) return error ? <LoadFailed message={error} onRetry={() => void reload()} /> : <Loading />;

  if (!data.canChange) {
    return (
      <div className="easy-tail space-y-3 lg:max-w-[560px]">
        <BackHead title="요금제" />
        <Card block className="p-4">
          <p className="text-fluid-xs text-easy-sub">지금 쓰는 요금제</p>
          <p className="text-fluid-xl font-bold">{data.planLabel}</p>
          <p className="pt-1 text-fluid-xs text-easy-sub">다른 요금제로 바꾸려면 고객센터로 알려 주세요.</p>
        </Card>
        <Link to="/admin/team-leaders/company-profile/subscription" className={easyBtn('line', 'md', 'w-full')}>
          이용료와 결제 내역 보기
        </Link>
      </div>
    );
  }

  const plan = data.plans.find((p) => p.id === picked) ?? data.plans[0]!;
  const card = data.cardAvailable && pay === 'card';
  const run = async (fn: (token: string) => Promise<void>) => {
    const token = getToken();
    if (!token || busy) return;
    setBusy(true);
    try {
      await fn(token);
    } catch (e) {
      toast.error({ title: '진행하지 못했어요', body: e instanceof Error ? e.message : undefined });
      setBusy(false);
      return;
    }
    if (!card) setBusy(false);
  };
  const submit = () =>
    run(async (token) => {
      if (card) {
        const opened = await openEasyPlanCard(token, plan.id);
        markEasyPay({ ok: '/admin/easy/plan/done', fail: '/admin/easy/plan' });
        window.location.assign(opened.redirectUrl);
        return;
      }
      await createTenantPlanUpgradeRequest(token, { requestedPlan: plan.id, message: data.trialDays ? '간편 화면에서 체험 신청' : '간편 화면에서 신청, 계좌 입금' });
      await reload();
    });

  if (data.pending) {
    const wait = data.plans.find((p) => p.id === data.pending!.plan) ?? plan;
    const { bankName, accountNumber, accountHolder } = data.bank;
    const pending = data.pending;
    return (
      <div className="easy-tail space-y-3 lg:max-w-[560px]">
        <BackHead title="요금제 바꾸기" />
        <Card block className="p-4">
          <p className="text-fluid-base font-bold">{wait.label} 신청을 받았어요</p>
          <p className="pt-1 text-fluid-xs text-easy-sub">
            {data.trialDays ? '확인하고 무료 체험을 열어 드릴게요.' : '아래 계좌로 보내 주시면 확인하고 열어 드려요.'} 그동안 무료 기능은 계속 쓸 수 있어요.
          </p>
          {!data.trialDays && accountNumber ? (
            <div className="mt-3.5 rounded-xl bg-easy-tint p-3.5">
              <p className="text-fluid-xs text-easy-sub">부가세 포함 한 달</p>
              <p className="text-fluid-xl font-bold tabular-nums">{won(wait.chargeKrw)}</p>
              <p className="pt-2 text-fluid-sm font-bold">
                {bankName} {accountNumber}
              </p>
              <p className="text-fluid-xs text-easy-sub">{accountHolder}</p>
              <EasyButton
                tone="line"
                size="sm"
                className="mt-2.5 w-full"
                onClick={() => void copyTextToClipboard(accountNumber).then((ok) => (ok ? toast.success({ title: '계좌번호를 복사했어요' }) : toast.error({ title: '복사가 막혀 있어요' })))}
              >
                <EasyIcon name="copy" className="h-5 w-5" />
                계좌번호 복사
              </EasyButton>
            </div>
          ) : null}
        </Card>
        {data.cardAvailable ? (
          <EasyButton
            size="lg"
            className="w-full"
            disabled={busy}
            onClick={() =>
              void run(async (token) => {
                const opened = await openEasyPlanCard(token, wait.id);
                markEasyPay({ ok: '/admin/easy/plan/done', fail: '/admin/easy/plan' });
                window.location.assign(opened.redirectUrl);
              })
            }
          >
            카드로 바로 결제하기
          </EasyButton>
        ) : null}
        <button
          type="button"
          disabled={busy}
          className="h-11 w-full text-fluid-xs font-bold text-easy-sub"
          onClick={() =>
            void (async () => {
              if (!(await confirmDialog({ title: '신청을 취소할까요?', confirmLabel: '신청 취소' }))) return;
              const token = getToken();
              if (!token) return;
              try {
                await cancelTenantPlanUpgradeRequest(token, pending.id);
                await reload();
              } catch (e) {
                toast.error({ title: '취소하지 못했어요', body: e instanceof Error ? e.message : undefined });
              }
            })()
          }
        >
          신청 취소
        </button>
      </div>
    );
  }

  return (
    <div className="flex min-h-full flex-col lg:max-w-[560px]">
      <BackHead title="요금제 바꾸기" />
      <div className="flex-1 space-y-3 pr-1">
        <p className="text-fluid-xs">
          지금은 <b>무료</b>예요. 바꿔도 예약과 고객은 그대로 있어요.
        </p>
        {data.trialDays ? (
          <p className="rounded-xl bg-easy-navy px-4 py-3 text-fluid-xs font-bold text-white">지금 신청하면 {data.trialDays}일 동안 무료로 써 볼 수 있어요.</p>
        ) : null}
        {data.plans.map((p) => (
          <button key={p.id} type="button" aria-pressed={p.id === plan.id} onClick={() => setPicked(p.id)} className={`easy-tap block w-full rounded-2xl border-2 border-easy-navy px-4 py-3.5 text-left ${pickCls(p.id === plan.id)}`}>
            <span className="flex flex-wrap items-baseline justify-between gap-x-3">
              <span className="text-fluid-base font-bold">{p.label}</span>
              <span className="text-fluid-sm font-bold tabular-nums">월 {won(p.monthlyKrw)}</span>
            </span>
            <span className="block pt-1 text-fluid-xs">{WHAT[p.id]}</span>
          </button>
        ))}
        {data.cardAvailable ? (
          <>
            <h2 className="pt-1.5 text-fluid-sm font-bold">어떻게 내시겠어요?</h2>
            <div className="flex gap-2.5">
              {(['card', 'bank'] as const).map((k) => (
                <button key={k} type="button" aria-pressed={pay === k} onClick={() => setPay(k)} className={`easy-tap h-[52px] flex-1 rounded-xl border-2 border-easy-navy text-fluid-sm font-bold ${pickCls(pay === k)}`}>
                  {k === 'card' ? '카드' : '계좌 입금'}
                </button>
              ))}
            </div>
          </>
        ) : null}
        {data.trialDays ? null : (
          <p className="text-fluid-xs">
            {card ? '결제가 끝나면 기다리지 않고 바로 열려요. 다음 달부터는 매달 이용료를 내시면 돼요.' : '입금을 확인하면 열어 드려요. 그동안 무료 기능은 계속 쓸 수 있어요.'}
          </p>
        )}
      </div>
      <div className="easy-tail pt-5">
        {data.trialDays ? null : (
          <div className="flex flex-wrap items-baseline justify-between gap-x-3 pb-2.5 pr-1">
            <span className="text-fluid-xs text-easy-sub">부가세 포함, 한 달</span>
            <span className="text-fluid-xl font-bold tabular-nums">{won(plan.chargeKrw)}</span>
          </div>
        )}
        <EasyButton size="lg" className="w-full" disabled={busy} onClick={() => void submit()}>
          {data.trialDays ? '무료 체험 신청하기' : card ? (busy ? '결제창 여는 중' : '카드로 결제하기') : '계좌로 신청하기'}
        </EasyButton>
      </div>
    </div>
  );
}

/** 결제창에서 돌아온 화면. 승인 통보가 먼저 올 수도, 늦게 올 수도 있어 바뀔 때까지 본다. */
export function EasyPlanDonePage() {
  const [label, setLabel] = useState<string | null>(null);
  const [late, setLate] = useState(false);
  const [again, setAgain] = useState(0);
  const stop = useRef(false);
  useEffect(() => {
    stop.current = false;
    setLate(false);
    let tries = 0;
    const tick = async () => {
      const token = getToken();
      if (stop.current || !token) return;
      try {
        const info = await getEasyPlan(token);
        if (stop.current) return;
        if (!info.canChange) {
          invalidateAuthMeCache();
          clearAuthMeSnapshot();
          setLabel(info.planLabel);
          return;
        }
      } catch {
        /* 잠깐 끊긴 것이면 다음 번에 다시 본다 */
      }
      tries += 1;
      if (tries >= 20) setLate(true);
      else window.setTimeout(() => void tick(), 2000);
    };
    void tick();
    return () => {
      stop.current = true;
    };
  }, [again]);

  // 요금제가 바뀌면 메뉴도 달라지므로 화면을 새로 연다
  const go = (to: string) => window.location.replace(to);
  if (!label) {
    return (
      <div className="easy-tail space-y-3 lg:max-w-[560px]">
        <BackHead title="요금제 바꾸기" />
        <Card block className="p-5">
          <p className="text-fluid-base font-bold" role="status">{late ? '결제 확인이 늦어지고 있어요' : '결제를 확인하고 있어요'}</p>
          <p className="pt-1 text-fluid-xs text-easy-sub">
            {late ? '결제가 됐다면 곧 저절로 열려요. 다시 결제하지 마시고 잠시 뒤에 확인해 주세요.' : '잠시만 기다려 주세요. 다시 결제하지 않으셔도 돼요.'}
          </p>
          {late ? (
            <EasyButton className="mt-4 w-full" onClick={() => setAgain((n) => n + 1)}>
              다시 확인하기
            </EasyButton>
          ) : null}
        </Card>
        {late ? (
          <EasyButton tone="line" className="w-full" onClick={() => go('/admin/easy')}>
            홈으로 가기
          </EasyButton>
        ) : null}
      </div>
    );
  }
  const next: { icon: EasyIconName; title: string; sub: string; button: string; to: string }[] = [
    { icon: 'talk', title: '알림톡', sub: '충전하면 바로 보낼 수 있어요', button: '충전', to: '/admin/easy/talk?charge=1' },
    { icon: 'cash', title: '현금영수증, 세금계산서', sub: '처음 한 번만 가입과 연결을 해요', button: '시작', to: '/admin/easy/receipts' },
  ];
  return (
    <div className="easy-tail space-y-4 lg:max-w-[560px]">
      <header className="easy-band relative -mb-9 px-1.5 pb-[62px] pt-10">
        <Star className="easy-star-on absolute right-6 top-6 h-14 w-14 text-white" />
        <Star className="easy-star-on absolute right-3 top-[84px] h-6 w-6 text-white" />
        <h1 className="easy-display easy-sign easy-sign-lg">
          {label}
          <br />
          열렸어요
        </h1>
      </header>
      <Card block className="px-4 py-1.5">
        {next.map((n) => (
          <div key={n.title} className="flex items-center gap-3 border-t border-easy-line py-3 first:border-t-0">
            <span className="flex h-[42px] w-[42px] shrink-0 items-center justify-center rounded-xl border-2 border-easy-navy bg-easy-blue text-white">
              <EasyIcon name={n.icon} bold />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-fluid-sm font-bold">{n.title}</span>
              <span className="block text-fluid-2xs text-easy-sub">{n.sub}</span>
            </span>
            <EasyButton tone="soft" size="sm" onClick={() => go(n.to)}>
              {n.button}
            </EasyButton>
          </div>
        ))}
      </Card>
      <EasyButton size="lg" className="w-full" onClick={() => go('/admin/easy')}>
        홈으로 가기
      </EasyButton>
    </div>
  );
}
