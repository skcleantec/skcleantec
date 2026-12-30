import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { isValidKoreanBizNumberChecksum } from '@shared/authSignup';
import { getEasyJob, type EasyJob } from '../../api/easy';
import { issueCashbill, searchCashbillInquiries, type CashbillUsage } from '../../api/cashbillIssues';
import { cashbillTaxKindLabel, fetchCashbillIssueSettings, fetchTaxInvoiceIssueSettings, taxInvoiceTaxKindLabel } from '../../api/receiptIssueSettings';
import { listTaxInvoiceBuyers, type TaxInvoiceBuyerRow } from '../../api/taxInvoiceBuyers';
import { issueTaxInvoice, listTaxInvoices, searchTaxInvoiceInquiries, taxNtsIssueNotice } from '../../api/taxInvoices';
import type { CashbillSettings } from '../../api/cashbill';
import { isWalletShortMessage } from '../../components/receipts/receiptToasts';
import { toast } from '../../components/ui/Toast';
import { getToken } from '../../stores/auth';
import { CustomerDialog, FIELD, WhoCard } from './easyCustomerPick';
import { DoneHead } from './easyDone';
import { EasyDialog } from './easyJobActions';
import { Group, Money, Pick } from './EasyNewBookingPage';
import { bizText, feeNote, Labeled, RECEIPT_FEE, RECEIPT_NAME, ReceiptActions, receiptError, ReceiptReady, type ReceiptKind, type ReceiptRef } from './easyReceipt';
import { BackHead, Card, EasyButton, todayKst, won } from './easyUi';
import { useEasyWallet } from './easyWallet';

type Brand = CashbillSettings['brands'][number];
type Member = NonNullable<Brand['member']>;
type FormProps = { brand: Brand; member: Member; balance: number };
const digits = (v: string) => v.replace(/\D/g, '');
const phoneText = (v: string) => {
  const d = digits(v).slice(0, 11);
  if (d.length < 4) return d;
  return d.length < 8 ? `${d.slice(0, 3)}-${d.slice(3)}` : `${d.slice(0, 3)}-${d.slice(3, d.length - 4)}-${d.slice(-4)}`;
};

export function EasyCashReceiptPage() {
  return <ReceiptReady kind="cash">{(brand, member, balance) => <CashForm brand={brand} member={member} balance={balance} />}</ReceiptReady>;
}
export function EasyTaxInvoicePage() {
  return <ReceiptReady kind="tax">{(brand, member, balance) => <TaxForm brand={brand} member={member} balance={balance} />}</ReceiptReady>;
}

/** 예약에서 열었으면(?job=) 그 고객을 바로 채운다 */
function useStartJob(onJob: (j: EasyJob) => void) {
  const [params] = useSearchParams();
  const id = params.get('job');
  const cb = useRef(onJob);
  cb.current = onJob;
  useEffect(() => {
    const token = getToken();
    if (!id || !token) return;
    let off = false;
    getEasyJob(token, id)
      .then((j) => !off && cb.current(j))
      .catch(() => undefined);
    return () => {
      off = true;
    };
  }, [id]);
}

/**
 * 한 번 누른 것은 번호 하나로만 보낸다. 답을 못 받았거나 처리 중이면 같은 번호를 다시 써서 두 번 끊기지 않게 하고,
 * 서버가 분명히 거절했을 때만 새 번호로 바꾼다.
 */
function useIssue(kind: ReceiptKind, onShort: (why: string) => void) {
  const requestId = useRef(crypto.randomUUID());
  const running = useRef(false);
  const [busy, setBusy] = useState(false);
  const run = async (send: (requestId: string) => Promise<ReceiptRef>): Promise<ReceiptRef | null> => {
    if (running.current) return null;
    running.current = true;
    setBusy(true);
    try {
      return await send(requestId.current);
    } catch (e) {
      const unclear = e instanceof TypeError || (e instanceof Error && e.message.includes('처리 중'));
      if (unclear) toast.info({ title: '아직 확인하고 있어요', body: '목록에 보이는지 먼저 봐 주세요. 없으면 다시 눌러도 한 번만 끊겨요.' });
      else {
        requestId.current = crypto.randomUUID();
        if (e instanceof Error && isWalletShortMessage(e.message)) onShort(shortWhy(kind));
        else toast.error({ title: kind === 'cash' ? '끊지 못했어요' : '보내지 못했어요', body: receiptError(e) });
      }
      return null;
    } finally {
      running.current = false;
      setBusy(false);
    }
  };
  /** 내용을 바꾸면 다른 영수증이다 */
  const renew = () => {
    requestId.current = crypto.randomUUID();
  };
  return { busy, run, renew };
}
/** 과세 구분·품목은 업체가 정해 둔 발행 기본설정을 그대로 쓴다. 못 읽으면 끊지 않는다(과세를 짐작하지 않는다). */
type Rule<K> = { brandId: string; taxKind: K; itemName: string };
function useRule<K>(brandId: string, load: (brandId: string) => Promise<{ values: { taxKind: K; itemName: string } }>) {
  const [rule, setRule] = useState<Rule<K> | null>(null);
  const loadRef = useRef(load);
  loadRef.current = load;
  const read = async (): Promise<Rule<K> | null> => {
    if (rule?.brandId === brandId) return rule;
    try {
      const { values } = await loadRef.current(brandId);
      const next = { brandId, taxKind: values.taxKind, itemName: values.itemName.trim() };
      setRule(next);
      return next;
    } catch (e) {
      toast.error({ title: '업체 설정을 못 불러왔어요', body: receiptError(e) });
      return null;
    }
  };
  useEffect(() => {
    void read();
  }, [brandId]); // eslint-disable-line react-hooks/exhaustive-deps
  return { rule: rule?.brandId === brandId ? rule : null, read };
}
const shortWhy = (kind: ReceiptKind) => `${RECEIPT_NAME[kind]}${kind === 'cash' ? '은' : '는'} 한 건에 ${RECEIPT_FEE[kind]}원이에요.`;

function OverReason({ remain, amount, value, onChange }: { remain: number | null; amount: number; value: string; onChange: (v: string) => void }) {
  if (remain == null || amount <= remain) return null;
  return (
    <div>
      <p className="pb-1.5 text-fluid-xs text-easy-warn">{remain > 0 ? `이 예약에서 끊을 수 있는 돈은 ${won(remain)}이에요.` : '이 예약은 이미 다 끊었어요.'} 더 끊는 이유를 적어 주세요.</p>
      <input aria-label="더 끊는 이유" className={FIELD} value={value} onChange={(e) => onChange(e.target.value.slice(0, 100))} placeholder="베란다 추가" />
    </div>
  );
}

function Confirm({ title, rows, note, yes, busy, onClose, onYes }: { title: string; rows: [string, string][]; note: string; yes: string; busy: boolean; onClose: () => void; onYes: () => void }) {
  return (
    <EasyDialog title={title} onClose={onClose}>
      {rows.map(([k, v]) => (
        <div key={k} className="flex gap-2.5 border-t border-easy-line py-2 text-fluid-xs first:border-t-0">
          <span className="w-[72px] shrink-0 text-easy-sub">{k}</span>
          <span className="min-w-0 flex-1 break-words font-bold">{v}</span>
        </div>
      ))}
      <p className="pb-4 pt-1.5 text-fluid-2xs text-easy-sub">{note}</p>
      <div className="flex gap-3">
        <EasyButton tone="line" className="min-w-0 flex-1 !px-1" disabled={busy} onClick={onClose}>
          다시 볼게요
        </EasyButton>
        <EasyButton className="min-w-0 flex-1 !px-1" disabled={busy} onClick={onYes}>
          {busy ? '보내는 중' : yes}
        </EasyButton>
      </div>
    </EasyDialog>
  );
}

function Done({ receipt }: { receipt: ReceiptRef }) {
  const [cancelled, setCancelled] = useState(false);
  const cash = receipt.kind === 'cash';
  const top = useRef<HTMLDivElement>(null);
  // 긴 입력 화면을 내려온 자리에 그대로 열리지 않게
  useEffect(() => top.current?.closest('main')?.scrollTo(0, 0), []);
  return (
    <div ref={top} className="easy-tail lg:max-w-[480px]">
      <DoneHead lines={[RECEIPT_NAME[receipt.kind], cancelled ? '취소했어요' : cash ? '끊었어요' : '보냈어요']} sub={`${receipt.name}${cash ? ' 고객님' : ''}, ${won(receipt.total)}`} />
      <Card block className="relative px-4 py-[18px]">
        {cancelled ? (
          <p className="text-fluid-sm">국세청에도 취소로 남아요.</p>
        ) : (
          <>
            <h2 className="text-fluid-base font-bold">{cash ? '고객에게 보여 주세요' : '이메일로 보냈어요'}</h2>
            <p className="pb-4 pt-1 text-fluid-xs text-easy-sub">카톡이나 문자로 {cash ? '영수증' : '계산서'} 링크를 보내요.</p>
            <ReceiptActions receipt={receipt} onCancelled={() => setCancelled(true)} />
          </>
        )}
      </Card>
      <Link to={`/admin/easy/receipts${cash ? '' : '?tab=tax'}`} className="mt-5 flex h-12 items-center justify-center text-fluid-sm font-bold text-easy-sub">
        목록으로
      </Link>
    </div>
  );
}

const USAGE: { id: CashbillUsage; label: string; note: string }[] = [
  { id: 'phone', label: '휴대폰', note: '고객이 소득공제를 받아요.' },
  { id: 'biz', label: '사업자', note: '고객 회사가 비용으로 처리해요.' },
  { id: 'voluntary', label: '번호 없음', note: '고객 번호를 모를 때 국세청에 매출로만 신고해요.' },
];

function CashForm({ brand, member, balance }: FormProps) {
  const [job, setJob] = useState<EasyJob | null>(null);
  const [name, setName] = useState('');
  const [amount, setAmount] = useState(0);
  const [remain, setRemain] = useState<number | null>(null);
  const [usage, setUsage] = useState<CashbillUsage>('phone');
  const [phone, setPhone] = useState('');
  const [biz, setBiz] = useState('');
  const [reason, setReason] = useState('');
  const [picking, setPicking] = useState(false);
  const [asking, setAsking] = useState(false);
  const [done, setDone] = useState<ReceiptRef | null>(null);
  const money = useEasyWallet('/admin/easy/receipts/cash');
  const issue = useIssue('cash', money.openCharge);
  const brandId = job?.form?.operatingCompanyId ?? brand.operatingCompanyId;
  const { rule, read } = useRule(brandId, fetchCashbillIssueSettings);
  const taxKind = member.taxType === '4' ? 'exempt' : rule?.taxKind;
  const pickSeq = useRef(0);
  const { renew } = issue;
  useEffect(() => renew(), [job, name, amount, usage, phone, biz, reason]); // eslint-disable-line react-hooks/exhaustive-deps

  const choose = (j: EasyJob) => {
    const mine = ++pickSeq.current;
    setJob(j);
    setName(j.name);
    setRemain(null);
    setReason('');
    setAmount(j.total);
    setPhone(/^01\d{8,9}$/.test(digits(j.phone ?? '')) ? phoneText(j.phone!) : '');
    // 카드로 받았거나 이미 끊은 돈은 뺀다
    searchCashbillInquiries('', j.id)
      .then((hits) => {
        const hit = hits.find((h) => h.id === j.id);
        if (!hit || mine !== pickSeq.current) return;
        setRemain(hit.remainingWon);
        setAmount(hit.remainingWon);
      })
      .catch(() => undefined);
  };
  useStartJob(choose);

  if (done) return <Done receipt={done} />;
  const number = usage === 'phone' ? phone : usage === 'biz' ? bizText(biz) : '번호 없음';
  const check = async () => {
    const bad = [!name.trim() && '고객', !amount && '받는 금액', usage === 'phone' && !/^01\d{8,9}$/.test(digits(phone)) && '휴대폰 번호', usage === 'biz' && !isValidKoreanBizNumberChecksum(biz) && '사업자 번호', remain != null && amount > remain && !reason.trim() && '더 끊는 이유'].filter(Boolean);
    if (bad.length) return void toast.error({ title: '이것을 다시 봐 주세요', body: bad.join(', ') });
    if ((money.wallet?.prepaidBalanceKrw ?? balance) < RECEIPT_FEE.cash) return money.openCharge(shortWhy('cash'));
    if (await read()) setAsking(true);
  };
  const send = async () => {
    const r = await issue.run(async (requestId) => {
      if (!rule || !taxKind) throw new Error('업체 설정을 불러온 뒤 다시 눌러 주세요.');
      const row = await issueCashbill({
        inquiryId: job?.id ?? null,
        operatingCompanyId: brandId,
        amount,
        usage,
        identity: usage === 'phone' ? digits(phone) : usage === 'biz' ? digits(biz) : undefined,
        itemName: rule.itemName || undefined,
        taxKind,
        customerName: name.trim(),
        ...(remain != null && amount > remain ? { extraReason: reason.trim() } : {}),
        requestId,
      });
      return { kind: 'cash', id: row.id, name: name.trim(), total: row.totalWon, brandName: row.brandName ?? brand.name, canCancel: row.canCancel !== false };
    });
    setAsking(false);
    if (r) setDone(r);
  };
  return (
    <div className="lg:max-w-[560px]">
      <BackHead title="현금영수증 끊기" to="/admin/easy/receipts" />
      <div className="space-y-4">
        <WhoCard job={job} name={name} empty="고객" onClick={() => setPicking(true)} />
        <Group label="받는 금액">
          <Money label="받는 금액" value={amount} onChange={setAmount} />
        </Group>
        <OverReason remain={remain} amount={amount} value={reason} onChange={setReason} />
        <Group label="어떤 번호로 끊을까요?">
          <div className="flex gap-2">
            {USAGE.map((u) => (
              <Pick key={u.id} on={usage === u.id} onClick={() => setUsage(u.id)}>
                {u.label}
              </Pick>
            ))}
          </div>
        </Group>
        {usage === 'phone' ? (
          <Labeled label="휴대폰 번호">
            <input className={FIELD} inputMode="tel" value={phone} onChange={(e) => setPhone(phoneText(e.target.value))} placeholder="010-0000-0000" />
          </Labeled>
        ) : usage === 'biz' ? (
          <Labeled label="사업자 번호">
            <input className={FIELD} inputMode="numeric" value={bizText(biz)} onChange={(e) => setBiz(digits(e.target.value).slice(0, 10))} placeholder="000-00-00000" />
          </Labeled>
        ) : null}
        <p className="!mt-2.5 text-fluid-xs text-easy-sub">{USAGE.find((u) => u.id === usage)!.note}</p>
        <div className="easy-tail space-y-2.5 pt-1">
          <p className="text-fluid-2xs text-easy-sub">{feeNote('cash', money.wallet?.prepaidBalanceKrw ?? balance)}</p>
          <EasyButton size="lg" className="w-full" disabled={issue.busy} onClick={() => void check()}>
            현금영수증 끊기
          </EasyButton>
        </div>
      </div>
      {picking ? <CustomerDialog onClose={() => setPicking(false)} onPick={(j) => { choose(j); setPicking(false); }} onName={(n) => { pickSeq.current += 1; setJob(null); setRemain(null); setName(n); setPicking(false); }} /> : null}
      {asking ? (
        <Confirm title="이대로 끊을까요?" yes="끊기" busy={issue.busy} rows={[['고객', `${name} 고객님`], ['금액', won(amount)], ['번호', number], ['세금', taxKind ? cashbillTaxKindLabel(taxKind) : '']]} note={`끊으면 국세청에 신고돼요. 충전금에서 ${RECEIPT_FEE.cash}원이 나가요.`} onClose={() => setAsking(false)} onYes={() => void send()} />
      ) : null}
      {money.dialog}
    </div>
  );
}

type Buyer = { corpNum: string; corpName: string; ceoName: string; addr: string; email: string; bizType: string; bizClass: string };
const NO_BUYER: Buyer = { corpNum: '', corpName: '', ceoName: '', addr: '', email: '', bizType: '', bizClass: '' };

function TaxForm({ brand, member, balance }: FormProps) {
  const [job, setJob] = useState<EasyJob | null>(null);
  const [buyers, setBuyers] = useState<TaxInvoiceBuyerRow[]>([]);
  const [buyer, setBuyer] = useState<Buyer>(NO_BUYER);
  const [amount, setAmount] = useState(0);
  const [paid, setPaid] = useState<boolean | null>(null);
  const [remain, setRemain] = useState<number | null>(null);
  const [reason, setReason] = useState('');
  const [notice, setNotice] = useState('');
  const [picking, setPicking] = useState(false);
  const [asking, setAsking] = useState(false);
  const [done, setDone] = useState<ReceiptRef | null>(null);
  const money = useEasyWallet('/admin/easy/receipts/tax');
  const issue = useIssue('tax', money.openCharge);
  const brandId = job?.form?.operatingCompanyId ?? brand.operatingCompanyId;
  const { rule, read } = useRule(brandId, fetchTaxInvoiceIssueSettings);
  const taxKind = member.taxType === '4' ? 'exempt' : rule?.taxKind;
  const { renew } = issue;
  const pickSeq = useRef(0);
  useEffect(() => renew(), [job, buyer, amount, paid, reason]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    listTaxInvoiceBuyers().then((b) => setBuyers(b.slice(0, 6))).catch(() => undefined);
    listTaxInvoices(new URLSearchParams({ limit: '1' }))
      .then((r) => setNotice(taxNtsIssueNotice(r.brands.find((b) => b.id === brand.operatingCompanyId))))
      .catch(() => undefined);
  }, [brand.operatingCompanyId]);
  const choose = (j: EasyJob) => {
    const mine = ++pickSeq.current;
    setJob(j);
    setRemain(null);
    setReason('');
    setAmount(j.total);
    searchTaxInvoiceInquiries('', j.id)
      .then((hits) => {
        const hit = hits.find((h) => h.id === j.id);
        if (!hit || mine !== pickSeq.current) return;
        if (hit.remainingWon != null) {
          setRemain(hit.remainingWon);
          setAmount(hit.remainingWon);
        }
      })
      .catch(() => undefined);
  };
  useStartJob(choose);

  if (done) return <Done receipt={done} />;
  const exempt = taxKind === 'exempt' || taxKind === 'zero';
  // 서버와 같은 나눔: 합계 ÷ 1.1
  const supply = exempt ? amount : Math.round(amount / 1.1);
  const put = (p: Partial<Buyer>) => setBuyer((b) => ({ ...b, ...p }));
  const check = async () => {
    const bad = [!isValidKoreanBizNumberChecksum(buyer.corpNum) && '사업자 번호', !buyer.corpName.trim() && '상호', !buyer.ceoName.trim() && '대표자', !buyer.addr.trim() && '주소', !/^\S+@\S+\.\S+$/.test(buyer.email.trim()) && '이메일', !amount && '받는 금액', paid == null && '돈을 받았는지', remain != null && amount > remain && !reason.trim() && '더 끊는 이유'].filter(Boolean);
    if (bad.length) return void toast.error({ title: '이것을 다시 봐 주세요', body: bad.join(', ') });
    if ((money.wallet?.prepaidBalanceKrw ?? balance) < RECEIPT_FEE.tax) return money.openCharge(shortWhy('tax'));
    if (await read()) setAsking(true);
  };
  const send = async () => {
    const r = await issue.run(async (requestId) => {
      if (!rule || !taxKind) throw new Error('업체 설정을 불러온 뒤 다시 눌러 주세요.');
      const sent = await issueTaxInvoice({
        inquiryId: job?.id ?? null,
        operatingCompanyId: brandId,
        requestId,
        purposeType: paid ? 1 : 2,
        writeDate: todayKst(),
        taxKind,
        buyer: { ...buyer, corpName: buyer.corpName.trim(), ceoName: buyer.ceoName.trim(), addr: buyer.addr.trim(), email: buyer.email.trim() },
        lines: [{ name: rule.itemName || '청소 서비스', total: amount, supply, tax: amount - supply }],
        ...(remain != null && amount > remain ? { extraReason: reason.trim() } : {}),
      });
      // 국세청에 바로 가는 설정이면 취소가 안 되므로 실제 줄에서 읽는다
      const row = await listTaxInvoices(new URLSearchParams({ limit: '20' })).then((l) => l.items.find((x) => x.id === sent.id)).catch(() => undefined);
      return { kind: 'tax', id: sent.id, name: buyer.corpName.trim(), total: amount, brandName: brand.name, canCancel: row?.canCancel ?? false };
    });
    setAsking(false);
    if (r) setDone(r);
  };
  return (
    <div className="lg:max-w-[560px]">
      <BackHead title="세금계산서 보내기" to="/admin/easy/receipts?tab=tax" />
      <div className="space-y-4">
        {buyers.length ? (
          <Group label="전에 보낸 곳">
            <div className="flex flex-wrap gap-2">
              {buyers.map((b) => (
                <button key={b.id} type="button" onClick={() => setBuyer({ corpNum: digits(b.bizNumber), corpName: b.corpName, ceoName: b.ceoName, addr: b.addr, email: b.email, bizType: b.bizType, bizClass: b.bizClass })} className="easy-tap h-11 max-w-full truncate rounded-xl bg-easy-pick2 px-3.5 text-fluid-xs font-bold">
                  {b.corpName}
                </button>
              ))}
            </div>
          </Group>
        ) : null}
        <Labeled label="받는 곳 사업자 번호">
          <input className={FIELD} inputMode="numeric" value={bizText(buyer.corpNum)} onChange={(e) => put({ corpNum: digits(e.target.value).slice(0, 10) })} placeholder="000-00-00000" />
        </Labeled>
        <div className="flex gap-2.5">
          <div className="min-w-0 flex-1">
            <Labeled label="상호">
              <input className={FIELD} value={buyer.corpName} onChange={(e) => put({ corpName: e.target.value })} placeholder="하늘부동산" />
            </Labeled>
          </div>
          <div className="min-w-0 flex-1">
            <Labeled label="대표자">
              <input className={FIELD} value={buyer.ceoName} onChange={(e) => put({ ceoName: e.target.value })} placeholder="김대표" />
            </Labeled>
          </div>
        </div>
        <Labeled label="주소">
          <input className={FIELD} value={buyer.addr} onChange={(e) => put({ addr: e.target.value })} placeholder="사업자등록증에 적힌 주소" />
        </Labeled>
        <Labeled label="이메일" hint="여기로 계산서가 가요">
          <input className={FIELD} type="email" value={buyer.email} onChange={(e) => put({ email: e.target.value })} placeholder="sky@example.com" />
        </Labeled>
        <Group label={exempt ? '받는 금액' : '받는 금액 (부가세 포함)'}>
          <Money label="받는 금액" value={amount} onChange={setAmount} />
        </Group>
        {amount && !exempt ? <p className="!mt-2 text-fluid-2xs text-easy-sub">청소비 {won(supply)} + 부가세 {won(amount - supply)}으로 나눠 적어요</p> : null}
        <OverReason remain={remain} amount={amount} value={reason} onChange={setReason} />
        <Group label="돈을 받았나요?">
          <div className="flex gap-2">
            <Pick on={paid === true} onClick={() => setPaid(true)}>받았어요</Pick>
            <Pick on={paid === false} onClick={() => setPaid(false)}>아직이요</Pick>
          </div>
        </Group>
        <div>
          <p className="pb-1.5 text-fluid-xs font-bold">어느 예약인가요? <span className="font-medium text-easy-sub">안 골라도 돼요</span></p>
          <WhoCard job={job} empty="예약 고르기" onClick={() => setPicking(true)} />
        </div>
        <div className="easy-tail space-y-2.5 pt-1">
          <p className="text-fluid-2xs text-easy-sub">{feeNote('tax', money.wallet?.prepaidBalanceKrw ?? balance)}</p>
          <EasyButton size="lg" className="w-full" disabled={issue.busy} onClick={() => void check()}>
            세금계산서 보내기
          </EasyButton>
        </div>
      </div>
      {picking ? <CustomerDialog bookingOnly onClose={() => setPicking(false)} onPick={(j) => { choose(j); setPicking(false); }} onName={() => undefined} /> : null}
      {asking ? (
        <Confirm title="이대로 보낼까요?" yes="보내기" busy={issue.busy} rows={[['받는 곳', buyer.corpName], ['번호', bizText(buyer.corpNum)], ['이메일', buyer.email], ['금액', won(amount)], ['세금', taxKind ? taxInvoiceTaxKindLabel(taxKind) : ''], ['돈', paid ? '받았어요' : '아직 안 받았어요']]} note={`${notice ? `${notice} ` : ''}충전금에서 ${RECEIPT_FEE.tax}원이 나가요.`} onClose={() => setAsking(false)} onYes={() => void send()} />
      ) : null}
      {money.dialog}
    </div>
  );
}
