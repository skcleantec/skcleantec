import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { getTenantAlimtalkSettings, postTenantAlimtalkChargeRequest, type TenantAlimtalkSettings } from '../../api/alimtalk';
import { openTenantWalletWindow } from '../../api/tenantBilling';
import { toast } from '../../components/ui/Toast';
import { getToken } from '../../stores/auth';
import { copyTextToClipboard } from '../../utils/clipboard';
import { markEasyPay } from '../../utils/easyPay';
import { EasyDialog } from './easyJobActions';
import { Pick } from './EasyNewBookingPage';
import { EasyButton, EasyIcon, won } from './easyUi';
import { useEasyData } from './useEasyData';

const AMOUNTS = [50_000, 100_000, 200_000, 300_000];
const withVat = (n: number) => n + Math.round(n * 0.1);

/** 충전금 하나로 알림톡·현금영수증·세금계산서를 모두 쓴다. here=결제창에서 돌아올 간편 화면 주소 */
export function useEasyWallet(here: string) {
  const { data, reload, setData, error } = useEasyData(getTenantAlimtalkSettings, 'wallet');
  const [params, setParams] = useSearchParams();
  const [open, setOpen] = useState<{ why: string | null } | null>(null);
  const charged = params.get('charged');
  const ask = params.get('charge');

  useEffect(() => {
    if (!charged && !ask) return;
    if (charged) toast.success({ title: '충전을 마쳤어요', body: '잔액에 보이기까지 조금 걸릴 수 있어요.' });
    if (ask) setOpen({ why: null });
    const next = new URLSearchParams(params);
    next.delete('charged');
    next.delete('charge');
    setParams(next, { replace: true });
  }, [charged, ask, params, setParams]);

  return {
    wallet: data,
    error,
    reload,
    /** why=왜 필요한지 한 줄. 스스로 누른 충전이면 null */
    openCharge: (why: string | null = null) => setOpen({ why }),
    dialog: open ? <ChargeDialog wallet={data} why={open.why} here={here} onClose={() => setOpen(null)} onChanged={setData} /> : null,
  };
}

function ChargeDialog({ wallet, why, here, onClose, onChanged }: { wallet: TenantAlimtalkSettings | null; why: string | null; here: string; onClose: () => void; onChanged: (w: TenantAlimtalkSettings) => void }) {
  const [amount, setAmount] = useState(AMOUNTS[0]!);
  const [busy, setBusy] = useState(false);
  const run = async (fn: (t: string) => Promise<void>) => {
    const token = getToken();
    if (!token || busy) return;
    setBusy(true);
    try {
      await fn(token);
    } catch (e) {
      toast.error({ title: '충전하지 못했어요', body: e instanceof Error ? e.message : undefined });
    }
    setBusy(false);
  };
  const byCard = () =>
    run(async (t) => {
      const opened = await openTenantWalletWindow(t, amount);
      markEasyPay({ ok: `${here}${here.includes('?') ? '&' : '?'}charged=1`, fail: here });
      window.location.assign(opened.redirectUrl);
    });
  const pending = wallet?.pendingChargeRequest;
  const bank = wallet?.bank;

  if (pending) {
    return (
      <EasyDialog title="입금을 기다려요" onClose={onClose}>
        <p className="text-fluid-xs text-easy-sub">아래 계좌로 보내 주시면 확인하고 충전해 드려요.</p>
        <p className="pt-2 text-fluid-xl font-bold tabular-nums">{won(withVat(pending.amountKrw))}</p>
        <p className="text-fluid-sm font-bold">
          {bank?.bankName} {bank?.accountNumber}
        </p>
        <p className="text-fluid-xs text-easy-sub">{bank?.accountHolder}</p>
        {bank?.accountNumber ? (
          <EasyButton
            tone="line"
            className="mt-4 w-full"
            onClick={() => void copyTextToClipboard(bank.accountNumber!).then((ok) => (ok ? toast.success({ title: '계좌번호를 복사했어요' }) : toast.error({ title: '복사가 막혀 있어요' })))}
          >
            <EasyIcon name="copy" className="h-5 w-5" />
            계좌번호 복사
          </EasyButton>
        ) : null}
      </EasyDialog>
    );
  }
  return (
    <EasyDialog title={why ? '충전이 필요해요' : '충전하기'} onClose={onClose}>
      <p className="text-fluid-sm">
        지금 {won(wallet?.prepaidBalanceKrw ?? 0)} 남았어요.{why ? ` ${why}` : ''}
      </p>
      <div className="flex gap-2 py-3.5">
        {AMOUNTS.map((n) => (
          <Pick key={n} on={amount === n} onClick={() => setAmount(n)}>
            {n / 10_000}만
          </Pick>
        ))}
      </div>
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <span className="text-fluid-xs text-easy-sub">부가세 포함</span>
        <span className="text-fluid-xl font-bold tabular-nums">{won(withVat(amount))}</span>
      </div>
      <p className="pb-4 pt-0.5 text-fluid-2xs text-easy-sub">알림톡, 현금영수증, 세금계산서를 모두 이 충전금으로 써요.</p>
      <EasyButton size="lg" className="w-full" disabled={busy} onClick={() => void byCard()}>
        카드로 충전하기
      </EasyButton>
      <EasyButton
        tone="line"
        className="mt-3 w-full"
        disabled={busy}
        onClick={() => void run(async (t) => onChanged(await postTenantAlimtalkChargeRequest(t, { amountKrw: amount, memo: '간편 화면' })))}
      >
        계좌로 충전하기
      </EasyButton>
      <button type="button" className="-mb-2 mt-2 h-11 w-full text-fluid-sm font-bold text-easy-sub" onClick={onClose}>
        나중에 할게요
      </button>
    </EasyDialog>
  );
}
