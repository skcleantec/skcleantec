import { useState } from 'react';
import { WALLET_USAGE_LABEL, type WalletUsageType } from '@shared/walletPolicy';
import { fetchReceiptWalletLedger, openTenantWalletTaxInvoiceView, type ReceiptWalletLedgerItem } from '../../api/receiptWallet';
import { toast } from '../../components/ui/Toast';
import { Pick } from './EasyNewBookingPage';
import { receiptError } from './easyReceipt';
import { BackHead, Card, dayLabel, EasyButton, Line, LoadFailed, Loading, won } from './easyUi';
import { useEasyData } from './useEasyData';
import { useEasyWallet } from './easyWallet';

const PAGE = 30;
const CHARGE: Record<string, string> = { card: '카드로 충전', paid: '계좌로 충전', grant: '청소비서가 드린 충전금', clawback: '충전금 회수' };

function titleOf(r: ReceiptWalletLedgerItem): string {
  if (r.kind === 'CHARGE') return CHARGE[r.chargeKind ?? ''] ?? '충전';
  return WALLET_USAGE_LABEL[r.type as WalletUsageType] ?? '사용';
}
function whenOf(iso: string): string {
  const t = new Date(iso).toLocaleString('sv-SE', { timeZone: 'Asia/Seoul' });
  return `${dayLabel(t.slice(0, 10)).replace(/ .요일$/, '')} ${t.slice(11, 16)}`;
}
const signed = (n: number) => `${n > 0 ? '+' : ''}${won(n)}`;

export function EasyWalletHistoryPage() {
  const [tab, setTab] = useState<'charge' | 'all'>('charge');
  const [count, setCount] = useState(PAGE);
  const [busy, setBusy] = useState(false);
  const money = useEasyWallet('/admin/easy/talk/history');
  const { data, error, reload } = useEasyData(
    async () => ({ tab, ...(await fetchReceiptWalletLedger(tab, count, 0, 'alimtalk')) }),
    `${tab}-${count}`,
  );
  const shown = data?.tab === tab ? data : null;
  const openBill = async (r: ReceiptWalletLedgerItem) => {
    if (busy) return;
    setBusy(true);
    try {
      await openTenantWalletTaxInvoiceView({ walletInvoiceId: r.taxInvoice?.walletInvoiceId, paymentId: r.taxInvoice?.paymentId });
    } catch (e) {
      toast.error({ title: '열지 못했어요', body: receiptError(e) });
    }
    setBusy(false);
  };
  return (
    <div className="easy-tail space-y-3.5 lg:max-w-[560px]">
      <BackHead title="충전 내역" to="/admin/easy/talk" />
      <Card block className="flex items-center gap-3 px-4 py-3.5">
        <div className="min-w-0 flex-1">
          <p className="text-fluid-xs text-easy-sub">남은 충전금</p>
          <p className="text-fluid-xl font-bold tabular-nums">{money.wallet ? won(money.wallet.prepaidBalanceKrw) : '…'}</p>
        </div>
        <EasyButton onClick={() => money.openCharge()}>충전</EasyButton>
      </Card>
      <div className="flex gap-2">
        <Pick on={tab === 'charge'} onClick={() => { setTab('charge'); setCount(PAGE); }}>충전한 돈</Pick>
        <Pick on={tab === 'all'} onClick={() => { setTab('all'); setCount(PAGE); }}>쓴 돈까지 모두</Pick>
      </div>
      {!shown ? (
        error ? <LoadFailed message={error} onRetry={() => void reload()} /> : <Loading />
      ) : shown.items.length + shown.pendingChargeRequests.length === 0 ? (
        <Card className="p-5 text-fluid-xs text-easy-sub">아직 내역이 없어요.</Card>
      ) : (
        <Card className="px-4 py-1">
          {shown.pendingChargeRequests.map((p) => (
            <Line key={p.id} title="계좌로 충전 신청" sub={`${whenOf(p.createdAt)}, 입금을 기다려요`} warn right={<span className="shrink-0 text-fluid-xs font-bold tabular-nums">{won(p.amountKrw)}</span>} />
          ))}
          {shown.items.map((r) => (
            <Line
              key={`${r.kind}-${r.id}`}
              title={titleOf(r)}
              sub={`${whenOf(r.createdAt)}, 남은 돈 ${won(r.balanceAfterKrw)}`}
              right={
                <span className="flex shrink-0 flex-col items-end">
                  <span className={`text-fluid-xs font-bold tabular-nums ${r.amountKrw > 0 ? 'text-easy-link' : ''}`}>{signed(r.amountKrw)}</span>
                  {r.taxInvoice?.canView ? (
                    <button type="button" disabled={busy} onClick={() => void openBill(r)} className="-mb-2 flex h-11 items-center text-fluid-2xs font-bold text-easy-link underline">
                      세금계산서 보기
                    </button>
                  ) : null}
                </span>
              }
            />
          ))}
        </Card>
      )}
      {shown && shown.total > shown.items.length && count < 90 ? (
        <EasyButton tone="line" className="w-full" onClick={() => setCount((n) => n + PAGE)}>
          더 보기
        </EasyButton>
      ) : null}
      <p className="px-0.5 text-fluid-2xs text-easy-sub">무료로 보낸 알림톡은 돈이 나가지 않아 여기에 없어요.</p>
      {money.dialog}
    </div>
  );
}
