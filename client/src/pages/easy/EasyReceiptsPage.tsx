import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { cashbillStatusView, listCashbillIssues, type CashbillIssueRow } from '../../api/cashbillIssues';
import { listTaxInvoices, taxStatusView, type TaxInvoiceRow } from '../../api/taxInvoices';
import { EasyDialog } from './easyJobActions';
import { Pick } from './EasyNewBookingPage';
import { feeNote, RECEIPT_NAME, ReceiptActions, receiptError, type ReceiptKind, type ReceiptRef } from './easyReceipt';
import { BackHead, Card, dayLabel, EasyButton, easyBtn, EasyIcon, LoadFailed, Loading, todayKst, won } from './easyUi';
import { useEasyData } from './useEasyData';
import { useEasyWallet } from './easyWallet';

type Row = ReceiptRef & { sub: string; warn: boolean; ok: boolean; why: string | null };
const whenOf = (iso: string) => {
  const ymd = new Date(iso).toLocaleString('sv-SE', { timeZone: 'Asia/Seoul' }).slice(0, 10);
  return ymd === todayKst() ? '오늘' : dayLabel(ymd).replace(/ .요일$/, '');
};

/** 화면 말투로 바꾼 상태 한 마디 */
function plain(label: string, detail?: string): string {
  if (/취소/.test(label)) return '취소했어요';
  if (/실패/.test(label)) return '못 보냈어요';
  if (/전송완료/.test(label)) return '국세청에 갔어요';
  if (/수정/.test(label)) return '고쳐서 다시 보냈어요';
  return detail || /발급완료/.test(label) ? '끊었어요' : '확인하고 있어요';
}
function cashRow(r: CashbillIssueRow): Row {
  const v = cashbillStatusView(r);
  const s = plain(v.label, v.detail);
  const bad = s === '못 보냈어요' || s === '취소했어요';
  return { kind: 'cash', id: r.id, name: r.customerName?.trim() || '이름 없음', total: r.totalWon, brandName: r.brandName ?? '', canCancel: !!r.canCancel, sub: s === '취소했어요' ? s : `${whenOf(r.createdAt)}, ${s}`, warn: bad, ok: !bad && s !== '확인하고 있어요', why: r.lastError };
}
function taxRow(r: TaxInvoiceRow): Row {
  const v = taxStatusView(r);
  const s = plain(v.label, v.detail).replace('끊었어요', '보냈어요');
  const bad = s === '못 보냈어요' || s === '취소했어요';
  return { kind: 'tax', id: r.id, name: r.buyerCorpName || r.customerName, total: r.totalAmount, brandName: r.brandName, canCancel: r.canCancel, sub: s === '취소했어요' ? s : `${whenOf(r.createdAt)}, ${s}`, warn: bad, ok: !bad && s !== '확인하고 있어요', why: r.lastError };
}

export function EasyReceiptsPage() {
  const [params, setParams] = useSearchParams();
  const tab: ReceiptKind = params.get('tab') === 'tax' ? 'tax' : 'cash';
  const here = `/admin/easy/receipts${tab === 'tax' ? '?tab=tax' : ''}`;
  const money = useEasyWallet(here);
  const [open, setOpen] = useState<Row | null>(null);
  const { data, error, reload } = useEasyData(async () => {
    const qs = new URLSearchParams({ datePreset: 'all', limit: '50' });
    // 취소하면서 생긴 짝 전표는 원래 줄에 「취소했어요」로 보이므로 뺀다
    return tab === 'tax'
      ? { tab, rows: (await listTaxInvoices(qs)).items.map(taxRow) }
      : { tab, rows: (await listCashbillIssues(qs)).items.filter((r) => r.kind !== 'CANCEL').map(cashRow) };
  }, tab);
  const rows = data?.tab === tab ? data.rows : null;
  const go = (t: ReceiptKind) => setParams(t === 'tax' ? { tab: 'tax' } : {}, { replace: true });
  return (
    <div className="easy-tail space-y-3.5 lg:max-w-[560px]">
      <BackHead title="영수증" />
      <div className="flex gap-2">
        <Pick on={tab === 'cash'} onClick={() => go('cash')}>현금영수증</Pick>
        <Pick on={tab === 'tax'} onClick={() => go('tax')}>세금계산서</Pick>
      </div>
      <Link to={`/admin/easy/receipts/${tab}`} className={easyBtn('primary', 'lg', 'w-full')}>
        {tab === 'tax' ? '세금계산서 보내기' : '현금영수증 끊기'}
      </Link>
      {!rows ? (
        error ? <LoadFailed message={receiptError(new Error(error))} onRetry={() => void reload()} /> : <Loading />
      ) : rows.length === 0 ? (
        <Card className="p-5 text-fluid-xs text-easy-sub">아직 {tab === 'tax' ? '보낸 세금계산서가' : '끊은 현금영수증이'} 없어요.</Card>
      ) : (
        <Card className="px-4 py-1">
          {rows.map((r) => (
            <button key={r.id} type="button" onClick={() => setOpen(r)} className="easy-tap flex min-h-[58px] w-full items-center gap-2.5 border-t border-easy-line py-2 text-left first:border-t-0">
              <span className="min-w-0 flex-1">
                <span className="block truncate text-fluid-xs font-bold">{r.name}{r.kind === 'cash' && r.name !== '이름 없음' ? ' 고객님' : ''}</span>
                <span className={`block text-fluid-2xs ${r.warn ? 'text-easy-warn' : 'text-easy-sub'}`}>{r.sub}</span>
              </span>
              <span className="shrink-0 text-fluid-xs font-bold tabular-nums">{won(r.total)}</span>
              <EasyIcon name="next" className="h-5 w-5 text-easy-sub" />
            </button>
          ))}
        </Card>
      )}
      <div className="flex items-center justify-between gap-3 px-0.5">
        <p className="min-w-0 text-fluid-2xs text-easy-sub">
          {feeNote(tab, money.wallet?.prepaidBalanceKrw)}
          <Link to="/admin/easy/talk/history" className="flex h-11 items-center text-fluid-xs font-bold text-easy-link">
            충전 내역 보기
          </Link>
        </p>
        <EasyButton tone="soft" size="sm" className="shrink-0" onClick={() => money.openCharge()}>
          충전
        </EasyButton>
      </div>
      {open ? (
        <EasyDialog title={RECEIPT_NAME[open.kind]} onClose={() => setOpen(null)}>
          <p className="text-fluid-base font-bold">{open.name}</p>
          <p className="text-fluid-xl font-bold tabular-nums">{won(open.total)}</p>
          <p className={`pb-4 text-fluid-xs ${open.warn ? 'text-easy-warn' : 'text-easy-sub'}`}>{open.sub}</p>
          {open.ok ? (
            <ReceiptActions
              receipt={open}
              onCancelled={() => {
                setOpen(null);
                void reload();
                void money.reload();
              }}
            />
          ) : (
            <p className="text-fluid-xs">{open.why ? receiptError(new Error(open.why)) : open.warn ? '이미 취소한 영수증이에요.' : '잠시 뒤 다시 열어 주세요.'}</p>
          )}
        </EasyDialog>
      ) : null}
      {money.dialog}
    </div>
  );
}
