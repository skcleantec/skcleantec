import { useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { CASHBILL_UNIT_PRICE_KRW, TAXINVOICE_UNIT_PRICE_KRW } from '@shared/barobillPolicy';
import { isValidKoreanBizNumberChecksum } from '@shared/authSignup';
import { isBlankSupplierField, visibleSupplierField } from '@shared/supplierFieldText';
import { API, apiErrorMessage } from '../../api/apiPrefix';
import { fetchCashbillCertificateStatus, fetchCashbillSettings, registerCashbillMember, type CashbillSettings } from '../../api/cashbill';
import { cancelCashbillIssue } from '../../api/cashbillIssues';
import { cancelTaxInvoice } from '../../api/taxInvoices';
import { shareReceiptLink } from '../../api/teamCashbill';
import { patchTenantCompanyProfile } from '../../api/tenantCompanyProfile';
import { openReceiptWindow } from '../../components/receipts/receiptListDisplay';
import { defaultBrand, isBarobillJoined, isCertReady } from '../../components/receipts/receiptSetupState';
import { confirmDialog, toast } from '../../components/ui/Toast';
import { getToken } from '../../stores/auth';
import { copyTextToClipboard } from '../../utils/clipboard';
import { FIELD } from './easyCustomerPick';
import { BackHead, Card, EasyButton, easyBtn, EasyIcon, LoadFailed, Loading, Star, won } from './easyUi';
import { useEasyData } from './useEasyData';

export type ReceiptKind = 'cash' | 'tax';
export const RECEIPT_NAME: Record<ReceiptKind, string> = { cash: '현금영수증', tax: '세금계산서' };
export const RECEIPT_FEE: Record<ReceiptKind, number> = { cash: CASHBILL_UNIT_PRICE_KRW, tax: TAXINVOICE_UNIT_PRICE_KRW };

/** 발행 대행사 이름은 업체 화면에 보이지 않게 한다 */
export const receiptError = (e: unknown) => (e instanceof Error ? e.message.replace(/바로빌/g, '발행 서비스') : '잠시 뒤 다시 눌러 주세요.');

type Brand = CashbillSettings['brands'][number];
type Member = NonNullable<Brand['member']>;

/** 치는 중에도 000-00-00000 모양으로 */
export function bizText(raw: string): string {
  const d = raw.replace(/\D/g, '').slice(0, 10);
  return [d.slice(0, 3), d.slice(3, 5), d.slice(5)].filter(Boolean).join('-');
}

export function Labeled({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="block min-w-0">
      <span className="mb-1.5 block text-fluid-xs font-bold text-easy-navy">
        {label}
        {hint ? <span className="font-medium text-easy-sub"> {hint}</span> : null}
      </span>
      {children}
    </label>
  );
}

/** 준비가 끝나야 끊기 화면을 연다. 충전은 끊을 때 모자라면 묻는다. */
export function ReceiptReady({ kind, children }: { kind: ReceiptKind; children: (brand: Brand, member: Member, balance: number) => ReactNode }) {
  const { data, error, reload } = useEasyData(fetchCashbillSettings, 'receipt-ready');
  const back = `/admin/easy/receipts${kind === 'tax' ? '?tab=tax' : ''}`;
  if (!data) {
    return (
      <>
        <BackHead title={RECEIPT_NAME[kind]} to={back} />
        {error ? <LoadFailed message={error} onRetry={() => void reload()} /> : <Loading />}
      </>
    );
  }
  const brand = defaultBrand(data);
  const member = brand?.member ?? null;
  const joined = isBarobillJoined(member);
  if (brand && member && joined && member.taxType !== '2' && (kind === 'cash' || isCertReady(member))) {
    return <>{children(brand, member, data.walletBalanceKrw ?? 0)}</>;
  }
  return (
    <div className="easy-tail space-y-3.5 lg:max-w-[560px]">
      <BackHead title="처음 한 번만 연결해요" to={back} />
      {brand && joined && member?.taxType === '2' ? (
        <Card block className="px-4 py-[18px]">
          <h2 className="text-fluid-base font-bold">간이과세자는 아직 끊을 수 없어요</h2>
          <p className="pt-1 text-fluid-xs text-easy-sub">
            {kind === 'tax' ? '간이과세자로 등록된 사업자예요. 세금계산서는 일반과세자만 보낼 수 있어요.' : '간이과세자 현금영수증은 준비하고 있어요. 그동안은 홈택스에서 끊어 주세요.'}
          </p>
        </Card>
      ) : !brand || data.blockReason ? (
        <Card block className="px-4 py-[18px]">
          <h2 className="text-fluid-base font-bold">사업자 정보가 먼저 필요해요</h2>
          <p className="pb-4 pt-1 text-fluid-xs text-easy-sub">{receiptError(new Error(data.blockReason ?? '업체 정보를 먼저 적어 주세요.'))}</p>
          <Link to="/admin/team-leaders/company-profile/business" className={easyBtn('primary', 'lg', 'w-full')}>
            사업자 정보 적기
          </Link>
        </Card>
      ) : (
        <>
          <Card className="space-y-3.5 px-4 py-4">
            <Step n={1} on={!joined} done={joined} title="사업자 정보 확인" sub={joined ? '적어 둔 정보로 가입했어요' : '한 번만 적으면 돼요'} />
            <Step n={2} on={joined} done={isCertReady(member)} title="사업자 인증서 등록" sub="세금계산서를 보낼 때만 필요해요" />
            <Step n={3} on={false} done={(data.walletBalanceKrw ?? 0) >= RECEIPT_FEE[kind]} title="충전" sub={`50,000원부터. 한 건에 ${RECEIPT_FEE.cash}원, ${RECEIPT_FEE.tax}원`} />
          </Card>
          {joined ? <CertCard brandId={brand.operatingCompanyId} onDone={reload} /> : <JoinCard brand={brand} settings={data} onDone={reload} />}
        </>
      )}
    </div>
  );
}

function Step({ n, on, done, title, sub }: { n: number; on: boolean; done: boolean; title: string; sub: string }) {
  return (
    <div className="flex items-center gap-3">
      <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full font-bold ${done ? 'border-2 border-easy-navy bg-easy-blue text-white' : on ? 'border-2 border-easy-navy bg-white' : 'bg-easy-off text-easy-sub'}`}>
        {done ? <Star /> : n}
      </span>
      <span className="min-w-0">
        <span className="block text-fluid-sm font-bold">{title}</span>
        <span className="block text-fluid-2xs text-easy-sub">{sub}</span>
      </span>
    </div>
  );
}

function CertCard({ brandId, onDone }: { brandId: string; onDone: () => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  const url = `${window.location.origin}/admin/team-leaders/cashbill`;
  const check = async () => {
    setBusy(true);
    try {
      const r = await fetchCashbillCertificateStatus(brandId);
      if (r.valid) await onDone();
      else toast.info({ title: '아직 등록되지 않았어요', body: '컴퓨터에서 등록을 마친 뒤 다시 눌러 주세요.' });
    } catch (e) {
      toast.error({ title: '확인하지 못했어요', body: receiptError(e) });
    }
    setBusy(false);
  };
  return (
    <Card block className="px-4 py-[18px]">
      <h2 className="text-fluid-base font-bold">사업자 인증서가 있으세요?</h2>
      <p className="pb-4 pt-1 text-fluid-xs text-easy-sub">인증서는 보통 컴퓨터에 있어요. 컴퓨터로 청소비서에 들어가서 등록해 주세요. 은행용 개인 인증서는 안 돼요.</p>
      <EasyButton
        size="lg"
        className="w-full lg:hidden"
        onClick={() => void copyTextToClipboard(url).then((ok) => (ok ? toast.success({ title: '주소를 복사했어요', body: '컴퓨터에서 열어 주세요.' }) : toast.error({ title: '복사가 막혀 있어요' })))}
      >
        <EasyIcon name="copy" className="h-5 w-5" />
        컴퓨터에서 열 주소 복사
      </EasyButton>
      <Link to="/admin/team-leaders/cashbill" className={easyBtn('primary', 'lg', 'w-full max-lg:!hidden')}>
        인증서 등록하러 가기
      </Link>
      <EasyButton tone="line" className="mt-3 w-full" disabled={busy} onClick={() => void check()}>
        등록했어요
      </EasyButton>
      <Link to="/admin/easy/receipts/cash" className="-mb-2 mt-2 flex h-11 items-center justify-center text-fluid-sm font-bold text-easy-sub">
        현금영수증만 쓸게요
      </Link>
    </Card>
  );
}

const GAP_LABEL = { corpNum: '사업자 번호', corpName: '상호', ceoName: '대표자', addr1: '사업장 주소' } as const;
const REG_KEY = { corpNum: 'businessRegistrationNo', corpName: 'companyName', ceoName: 'representativeName', addr1: 'addressLine' } as const;

function JoinCard({ brand, settings, onDone }: { brand: Brand; settings: CashbillSettings; onDone: () => Promise<void> }) {
  const m = brand.member;
  const { prefill, missing } = settings;
  const [gap, setGap] = useState<Record<string, string>>({});
  const [bizType, setBizType] = useState(m?.bizType || '서비스업');
  const [bizClass, setBizClass] = useState(m?.bizClass || '청소업');
  const [tel, setTel] = useState(m?.contactTel || prefill.contactTel);
  const [email, setEmail] = useState(m?.contactEmail || prefill.contactEmail);
  const [agree, setAgree] = useState(false);
  const [busy, setBusy] = useState(false);

  if (m && (m.status === 'LINK_REQUIRED' || m.status === 'PENDING_REVIEW' || m.status === 'PROCESSING')) {
    const linking = m.status === 'LINK_REQUIRED';
    return (
      <Card block className="px-4 py-[18px]">
        <h2 className="text-fluid-base font-bold">{linking ? '전에 쓰던 계정이 있어요' : '확인하고 있어요'}</h2>
        <p className="pb-4 pt-1 text-fluid-xs text-easy-sub">{linking ? '이 사업자 번호로 만든 영수증 계정이 이미 있어요. 그 계정을 이어 써야 해요.' : '확인이 끝나면 바로 쓸 수 있어요.'}</p>
        {linking ? (
          <Link to="/admin/team-leaders/cashbill" className={easyBtn('primary', 'lg', 'w-full')}>
            이어 쓰기 신청하기
          </Link>
        ) : (
          <EasyButton tone="line" className="w-full" onClick={() => void onDone()}>
            다시 확인하기
          </EasyButton>
        )}
      </Card>
    );
  }

  const join = async () => {
    const token = getToken();
    if (!token || busy) return;
    const bad: string[] = missing.filter((k) => isBlankSupplierField(gap[k] ?? '')).map((k) => GAP_LABEL[k]);
    if (!bizType.trim()) bad.push('업태');
    if (!bizClass.trim()) bad.push('종목');
    if (!tel.trim()) bad.push('전화번호');
    if (!email.includes('@')) bad.push('이메일');
    if (bad.length) return void toast.error({ title: '이것만 더 적어 주세요', body: bad.join(', ') });
    if (missing.includes('corpNum') && !isValidKoreanBizNumberChecksum(gap.corpNum ?? '')) return void toast.error({ title: '사업자 번호를 다시 봐 주세요', body: '숫자 10자리가 맞지 않아요.' });
    if (!agree) return void toast.error({ title: '동의에 눌러 주세요' });
    setBusy(true);
    try {
      if (missing.length) {
        await patchTenantCompanyProfile(token, { companyRegistration: Object.fromEntries(missing.map((k) => [REG_KEY[k], (gap[k] ?? '').trim()])) });
      }
      const r = await registerCashbillMember({
        operatingCompanyId: brand.operatingCompanyId,
        bizType: bizType.trim(),
        bizClass: bizClass.trim(),
        contactTel: tel.trim(),
        contactEmail: email.trim(),
        contactName: m?.contactName || prefill.contactName,
        addr1: missing.includes('addr1') ? (gap.addr1 ?? '').trim() : visibleSupplierField(prefill.addr1),
      });
      if (r.lastError && r.status !== 'LINK_REQUIRED') toast.error({ title: '연결하지 못했어요', body: receiptError(new Error(r.lastError)) });
      await onDone();
    } catch (e) {
      toast.error({ title: '연결하지 못했어요', body: receiptError(e) });
    }
    setBusy(false);
  };
  const known = [prefill.corpName, prefill.ceoName, bizText(prefill.corpNum)].map((v) => visibleSupplierField(v)).filter(Boolean);
  return (
    <Card block className="space-y-3.5 px-4 py-[18px]">
      <div>
        <h2 className="text-fluid-base font-bold">사업자 정보를 확인해 주세요</h2>
        <p className="pt-1 text-fluid-xs text-easy-sub">{known.length ? known.join(', ') : '사업자등록증에 적힌 대로 적어 주세요.'}</p>
      </div>
      {missing.map((k) => (
        <Labeled key={k} label={GAP_LABEL[k]}>
          <input className={FIELD} inputMode={k === 'corpNum' ? 'numeric' : undefined} value={gap[k] ?? ''} onChange={(e) => setGap((g) => ({ ...g, [k]: e.target.value }))} />
        </Labeled>
      ))}
      <div className="flex gap-2.5">
        <div className="min-w-0 flex-1">
          <Labeled label="업태">
            <input className={FIELD} value={bizType} onChange={(e) => setBizType(e.target.value)} />
          </Labeled>
        </div>
        <div className="min-w-0 flex-1">
          <Labeled label="종목">
            <input className={FIELD} value={bizClass} onChange={(e) => setBizClass(e.target.value)} />
          </Labeled>
        </div>
      </div>
      <p className="!mt-1.5 text-fluid-2xs text-easy-sub">사업자등록증에 적힌 것과 다르면 고쳐 주세요.</p>
      <Labeled label="전화번호">
        <input className={FIELD} inputMode="tel" value={tel} onChange={(e) => setTel(e.target.value)} />
      </Labeled>
      <Labeled label="이메일">
        <input className={FIELD} inputMode="email" value={email} onChange={(e) => setEmail(e.target.value)} />
      </Labeled>
      <label className="flex min-h-11 items-center gap-3 text-fluid-xs font-bold">
        <input type="checkbox" className="h-6 w-6 shrink-0 accent-[#058cf9]" checked={agree} onChange={(e) => setAgree(e.target.checked)} />
        전자 영수증 서비스 가입과 한 건마다 나가는 요금에 동의해요
      </label>
      <EasyButton size="lg" className="w-full" disabled={busy} onClick={() => void join()}>
        {busy ? '연결하고 있어요' : '연결하기'}
      </EasyButton>
    </Card>
  );
}

export type ReceiptRef = { kind: ReceiptKind; id: string; name: string; total: number; brandName: string; canCancel: boolean };

async function receiptUrl(r: ReceiptRef): Promise<string> {
  const path = r.kind === 'cash' ? `cashbill/issues/${r.id}` : `tax-invoices/${r.id}`;
  const res = await fetch(`${API}/${path}/mail-url?kind=mail`, { headers: { Authorization: `Bearer ${getToken() ?? ''}` } });
  if (!res.ok) throw new Error(await apiErrorMessage(res, '영수증 주소를 받지 못했어요.'));
  const { url } = (await res.json()) as { url?: string };
  if (!url) throw new Error('영수증 주소를 받지 못했어요.');
  return url;
}

/** 끊은 뒤 할 일 셋: 보내기, 보기, 취소하기 */
export function ReceiptActions({ receipt: r, onCancelled }: { receipt: ReceiptRef; onCancelled: () => void }) {
  const [busy, setBusy] = useState(false);
  const [cancelId] = useState(() => crypto.randomUUID());
  const run = async (title: string, fn: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    try {
      await fn();
    } catch (e) {
      toast.error({ title, body: receiptError(e) });
    }
    setBusy(false);
  };
  const name = RECEIPT_NAME[r.kind];
  const send = () =>
    run('보내지 못했어요', async () => {
      const how = await shareReceiptLink({ brandName: r.brandName, label: name, totalWon: r.total, url: await receiptUrl(r) });
      if (how !== 'shared') toast.success({ title: '복사했어요', body: '카톡이나 문자에 붙여 넣으세요.' });
    });
  const cancel = async () => {
    const ok = await confirmDialog({
      title: `${name}를 취소할까요?`.replace('영수증를', '영수증을'),
      body: r.kind === 'cash' ? `국세청에도 취소로 신고돼요. 충전금에서 ${RECEIPT_FEE.cash}원이 나가요.` : '국세청에 가기 전이라 바로 취소돼요.',
      confirmLabel: '취소하기',
      cancelLabel: '그냥 두기',
      danger: true,
    });
    if (!ok) return;
    await run('취소하지 못했어요', async () => {
      if (r.kind === 'cash') await cancelCashbillIssue(r.id, cancelId);
      else await cancelTaxInvoice(r.id);
      toast.success({ title: '취소했어요' });
      onCancelled();
    });
  };
  return (
    <>
      <EasyButton size="lg" className="w-full" disabled={busy} onClick={() => void send()}>
        <EasyIcon name="msg" className="h-[21px] w-[21px]" bold />
        고객에게 보내기
      </EasyButton>
      <div className="flex gap-2 pt-3.5">
        <EasyButton tone="line" className="min-w-0 flex-1 !px-1" disabled={busy} onClick={() => void run('열지 못했어요', async () => openReceiptWindow(await receiptUrl(r)))}>
          {r.kind === 'cash' ? '영수증 보기' : '계산서 보기'}
        </EasyButton>
        {r.canCancel ? (
          <EasyButton tone="danger" className="min-w-0 flex-1 !px-1" disabled={busy} onClick={() => void cancel()}>
            취소하기
          </EasyButton>
        ) : null}
      </div>
    </>
  );
}

export const feeNote = (kind: ReceiptKind, balance: number | null | undefined) =>
  `한 건에 ${RECEIPT_FEE[kind]}원, 충전금에서 나가요.${balance == null ? '' : ` ${won(balance)} 남았어요.`}`;
