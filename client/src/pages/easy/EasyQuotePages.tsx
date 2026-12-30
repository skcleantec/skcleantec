import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { getEasyJob, type EasyJob } from '../../api/easy';
import {
  createQuotation, downloadQuotationPdf, fetchQuotationEditorDefaults, getQuotation, listQuotations, updateQuotation,
  type QuotationDto, type QuotationVatMode,
} from '../../api/quotations';
import type { QuotationDocumentType } from '@shared/quotationDocument';
import { shareQuotationPdf } from '../../components/quotations/shareQuotationPdf';
import { toast } from '../../components/ui/Toast';
import { getToken } from '../../stores/auth';
import { renderPdfToImages, revokePdfPageImages, type PdfPageImage } from '../../utils/pdfToImages';
import { CustomerDialog, FIELD, WhoCard } from './easyCustomerPick';
import { DoneHead } from './easyDone';
import { EasyDialog } from './easyJobActions';
import { Group, Pick } from './EasyNewBookingPage';
import { BackHead, Card, dayLabel, EasyButton, easyBtn, EasyIcon, Line, LoadFailed, Loading, won } from './easyUi';
import { useEasyData } from './useEasyData';

const typeLabel = (q: HasType) => (q.documentType === 'RECEIPT' ? '영수증' : '견적서');
type HasType = { documentType: QuotationDocumentType };
const ymdKst = (iso: string) => new Date(iso).toLocaleString('sv-SE', { timeZone: 'Asia/Seoul' }).slice(0, 10);
const errText = (e: unknown) => (e instanceof Error ? e.message : undefined);

export function EasyQuotesPage() {
  const { data, error, reload } = useEasyData((t) => listQuotations(t, { limit: 50 }), 'quotes');
  return (
    <div className="easy-tail space-y-3.5 lg:max-w-[560px]">
      <BackHead title="견적서" />
      <Link to="/admin/easy/quotes/new" className={easyBtn('primary', 'lg', 'w-full')}>
        <EasyIcon name="plus" bold />
        새로 만들기
      </Link>
      {!data ? (
        error ? <LoadFailed message={error} onRetry={() => void reload()} /> : <Loading />
      ) : data.items.length === 0 ? (
        <Card className="p-5 text-fluid-xs text-easy-sub">아직 만든 견적서가 없어요.</Card>
      ) : (
        <Card className="px-4 py-1">
          {data.items.map((q) => (
            <Line
              key={q.id}
              to={`/admin/easy/quotes/${q.id}`}
              title={`${q.customerName} 고객님`}
              sub={`${typeLabel(q)}, ${dayLabel(ymdKst(q.createdAt)).replace(/ .요일$/, '')}${q.status === 'SENT' ? ' 보냄' : ', 아직 안 보냄'}`}
              warn={q.status !== 'SENT'}
              right={
                <span className="flex items-center gap-1 text-fluid-xs font-bold tabular-nums">
                  {won(q.grandTotal)}
                  <EasyIcon name="next" className="h-5 w-5 text-easy-sub" />
                </span>
              }
            />
          ))}
        </Card>
      )}
    </div>
  );
}

type EditLine = { key: number; label: string; amount: number; catalogItemId: string | null; custom: boolean; auto?: boolean };
/** 업체가 정해 둔 항목이 없을 때 보여 줄 이름. 금액은 비워 둔다 */
const STARTER = ['입주청소', '이사청소', '거주청소', '에어컨 청소'];
let seq = 1;

export function EasyQuoteEditPage() {
  const { id } = useParams();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const [kind, setKind] = useState<QuotationDocumentType>('QUOTATION');
  const [job, setJob] = useState<EasyJob | null>(null);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState<string | null>(null);
  const [lines, setLines] = useState<EditLine[]>([]);
  const [vat, setVat] = useState<QuotationVatMode>('TAX_FREE');
  const [memo, setMemo] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);
  const [saving, setSaving] = useState(false);
  const [ready, setReady] = useState(false);
  const jobId = params.get('job');
  const { data: defaults } = useEasyData(fetchQuotationEditorDefaults, 'quote-defaults');

  const useJob = (j: EasyJob) => {
    setJob(j);
    setName(j.name);
    setPhone(j.phone);
    // 처음 고른 예약이면 금액까지 채워 둔다
    setLines((v) => (v.length ? v : j.total ? [{ key: seq++, label: '청소 비용', amount: j.total, catalogItemId: null, custom: true, auto: true }] : []));
  };

  useEffect(() => {
    const token = getToken();
    if (!token) return;
    let off = false;
    const fail = (e: unknown) => !off && toast.error({ title: '불러오지 못했어요', body: errText(e) });
    void (async () => {
      try {
        if (id) {
          const q = await getQuotation(token, id);
          if (off) return;
          setKind(q.documentType);
          setName(q.customerName);
          setPhone(q.customerPhone);
          setVat(q.vatMode);
          setMemo(q.memo);
          setLines(q.lineItems.map((l) => ({ key: seq++, label: l.label, amount: l.unitPrice * l.quantity, catalogItemId: l.catalogItemId ?? null, custom: !l.catalogItemId })));
          if (q.discountAmount > 0) {
            toast.info({ title: '할인이 들어간 견적서예요', body: '자세한 화면에서 고쳐 주세요.' });
            navigate(`/admin/inquiries/quotations/${id}`, { replace: true });
            return;
          }
        } else if (jobId) {
          const j = await getEasyJob(token, jobId);
          if (!off) useJob(j);
        }
      } catch (e) {
        fail(e);
      }
      if (!off) setReady(true);
    })();
    return () => {
      off = true;
    };
    // 처음 한 번만 채운다. 적던 내용을 덮지 않는다
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, jobId]);

  const catalog = (defaults?.catalog ?? []).filter((c) => c.isActive).slice(0, 8);
  const add = (label: string, amount: number, catalogItemId: string | null, custom = false) =>
    setLines((v) => {
      // 예약 금액으로 넣어 둔 첫 줄은 처음 고른 항목이 이름만 가져간다. 두 번 더해지지 않게.
      const first = v[0];
      if (!custom && v.length === 1 && first?.auto) return [{ ...first, label, catalogItemId, custom: false, auto: false }];
      return [...v, { key: seq++, label, amount, catalogItemId, custom }];
    });
  const patch = (key: number, p: Partial<EditLine>) => setLines((v) => v.map((l) => (l.key === key ? { ...l, ...p, auto: false } : l)));
  const subtotal = lines.reduce((n, l) => n + l.amount, 0);
  const total = vat === 'VAT_SEPARATE' ? subtotal + Math.round(subtotal * 0.1) : subtotal;
  const word = kind === 'RECEIPT' ? '영수증' : '견적서';
  const brand = defaults?.operatingCompanies.find((c) => c.id === (job?.form?.operatingCompanyId ?? '')) ?? defaults?.operatingCompanies.find((c) => c.isDefault) ?? defaults?.operatingCompanies[0];
  const noCompany = defaults != null && !brand?.companyRegistration.companyName?.trim() && !defaults.tenantCompanyRegistration.companyName?.trim();

  const save = async () => {
    const token = getToken();
    if (!token || saving) return;
    const bad = [!name.trim() && '받는 사람', lines.length === 0 && '항목', lines.some((l) => !l.label.trim()) && '항목 이름', lines.some((l) => !l.amount) && '항목 금액'].filter(Boolean);
    if (bad.length) {
      toast.error({ title: '이것만 더 적어 주세요', body: bad.join(', ') });
      return;
    }
    setSaving(true);
    try {
      const body = {
        customerName: name.trim(),
        customerPhone: phone,
        documentType: kind,
        vatMode: vat,
        memo: memo?.trim() || null,
        lineItems: lines.map((l, i) => ({ catalogItemId: l.catalogItemId, label: l.label.trim(), unitPrice: l.amount, quantity: 1, sortOrder: i })),
      };
      const saved: QuotationDto = id
        ? await updateQuotation(token, id, { ...body, ...(job ? { inquiryId: job.id } : {}) })
        : await createQuotation(token, {
            ...body,
            customerAddress: job?.address ?? null,
            inquiryId: job?.id ?? null,
            operatingCompanyId: job?.form?.operatingCompanyId ?? brand?.id ?? null,
            validUntil: defaults?.validUntilDefault ?? null,
          });
      navigate(`/admin/easy/quotes/${saved.id}`, { replace: true });
    } catch (e) {
      toast.error({ title: '저장하지 못했어요', body: errText(e) });
      setSaving(false);
    }
  };

  if (!ready) {
    return (
      <>
        <BackHead title="견적서 만들기" to="/admin/easy/quotes" />
        <Loading />
      </>
    );
  }
  return (
    <div className="lg:max-w-[560px]">
      <BackHead title={id ? `${word} 고치기` : `${word} 만들기`} to={id ? `/admin/easy/quotes/${id}` : '/admin/easy/quotes'} />
      <div className="space-y-3.5">
        <div className="flex gap-2">
          <Pick on={kind === 'QUOTATION'} onClick={() => setKind('QUOTATION')}>견적서</Pick>
          <Pick on={kind === 'RECEIPT'} onClick={() => setKind('RECEIPT')}>영수증</Pick>
        </div>
        {noCompany ? (
          <Link to="/admin/team-leaders/company-profile/business" className="block rounded-xl bg-easy-navy px-4 py-3 text-fluid-xs font-bold text-white">
            업체 이름이 비어 있어요. 눌러서 먼저 적어 주세요.
          </Link>
        ) : null}
        <WhoCard job={job} name={name} empty="받는 사람" onClick={() => setPicking(true)} />
        <Group label="눌러서 넣기">
          <div className="flex flex-wrap gap-2">
            {(catalog.length ? catalog.map((c) => ({ id: c.id as string | null, name: c.name, price: c.unitPrice })) : STARTER.map((n) => ({ id: null, name: n, price: 0 }))).map((c) => (
              <button key={c.id ?? c.name} type="button" onClick={() => add(c.name, c.price, c.id)} className="easy-tap h-11 rounded-xl bg-easy-pick2 px-3.5 text-fluid-xs font-bold">
                {c.name}
              </button>
            ))}
            <button type="button" onClick={() => add('', 0, null, true)} className="easy-tap h-11 rounded-xl bg-easy-pick2 px-3.5 text-fluid-xs font-bold">
              직접 적기
            </button>
          </div>
        </Group>
        <Card className="px-4 py-1">
          {lines.map((l) => (
            <div key={l.key} className="flex items-center gap-2 border-t border-easy-line py-2 first:border-t-0">
              {l.custom ? (
                <input aria-label="항목 이름" value={l.label} onChange={(e) => patch(l.key, { label: e.target.value.slice(0, 60) })} placeholder="항목 이름" className="h-11 min-w-0 flex-1 rounded-lg border-2 border-easy-navy px-2.5 text-fluid-sm font-bold outline-none focus:ring-2 focus:ring-easy-blue" />
              ) : (
                <span className="min-w-0 flex-1 text-fluid-xs font-bold">{l.label}</span>
              )}
              <input
                aria-label={`${l.label || '항목'} 금액`}
                inputMode="numeric"
                value={l.amount ? l.amount.toLocaleString('ko-KR') : ''}
                onChange={(e) => patch(l.key, { amount: Number(e.target.value.replace(/\D/g, '').slice(0, 9)) || 0 })}
                placeholder="0"
                className="h-11 w-[7.25rem] shrink-0 rounded-lg border-2 border-easy-navy px-2 text-right text-fluid-sm font-bold tabular-nums outline-none focus:ring-2 focus:ring-easy-blue"
              />
              <button type="button" aria-label={`${l.label || '항목'} 빼기`} onClick={() => setLines((v) => v.filter((x) => x.key !== l.key))} className="easy-tap -mr-2.5 flex h-11 w-10 shrink-0 items-center justify-center text-easy-sub">
                <EasyIcon name="close" className="h-5 w-5" bold />
              </button>
            </div>
          ))}
          {lines.length === 0 ? <p className="py-3 text-fluid-xs text-easy-sub">위에서 항목을 눌러 넣어 주세요.</p> : null}
          <div className="border-t-2 border-easy-navy py-2.5">
            {vat === 'VAT_SEPARATE' ? <p className="text-right text-fluid-2xs text-easy-sub">부가세 {won(total - subtotal)} 포함</p> : null}
            <p className="flex items-baseline justify-between gap-3">
              <span className="text-fluid-xs font-bold">합계</span>
              <span className="text-fluid-xl font-bold tabular-nums">{won(total)}</span>
            </p>
          </div>
        </Card>
        <Group label="부가세">
          <div className="flex gap-2">
            <Pick on={vat === 'TAX_FREE'} onClick={() => setVat('TAX_FREE')}>안 붙여요</Pick>
            <Pick on={vat === 'VAT_SEPARATE'} onClick={() => setVat('VAT_SEPARATE')}>10% 더해요</Pick>
          </div>
        </Group>
        {memo == null ? (
          <button type="button" className="h-11 text-fluid-xs font-bold text-easy-link" onClick={() => setMemo('')}>
            메모 적기
          </button>
        ) : (
          <Group label="메모">
            <textarea aria-label="메모" rows={3} value={memo} onChange={(e) => setMemo(e.target.value.slice(0, 500))} className={`${FIELD} !h-auto py-2.5`} placeholder="견적서 아래에 함께 나와요" />
          </Group>
        )}
        <div className="easy-tail pt-1">
          <EasyButton size="lg" className="w-full" disabled={saving} onClick={() => void save()}>
            {saving ? '저장하고 있어요' : `${word} ${id ? '저장' : '만들기'}`}
          </EasyButton>
        </div>
      </div>
      {picking ? (
        <CustomerDialog
          onClose={() => setPicking(false)}
          onPick={(j) => {
            useJob(j);
            setPicking(false);
          }}
          onName={(n) => {
            setJob(null);
            setName(n);
            setPhone(null);
            setPicking(false);
          }}
        />
      ) : null}
    </div>
  );
}

export function EasyQuoteDonePage() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const { data: q, error, reload } = useEasyData((t) => getQuotation(t, id), id);
  const [busy, setBusy] = useState(false);
  const [pages, setPages] = useState<PdfPageImage[] | null>(null);
  useEffect(() => () => revokePdfPageImages(pages ?? []), [pages]);
  if (!q) return error ? <LoadFailed message={error} onRetry={() => void reload()} /> : <Loading />;
  const word = typeLabel(q);

  const run = async (title: string, fn: (t: string) => Promise<void>) => {
    const token = getToken();
    if (!token || busy) return;
    setBusy(true);
    try {
      await fn(token);
    } catch (e) {
      toast.error({ title, body: errText(e) });
    }
    setBusy(false);
  };
  const send = () =>
    run('보내지 못했어요', async (t) => {
      const { result, notice } = await shareQuotationPdf({ token: t, quotationId: q.id, quoteNumber: q.quoteNumber });
      if (notice) toast.info({ title: notice });
      if ((result === 'shared' || result === 'shared_link') && q.status !== 'SENT') {
        await updateQuotation(t, q.id, { status: 'SENT' });
        await reload();
      }
    });
  const preview = () =>
    run('열지 못했어요', async (t) => {
      const blob = await downloadQuotationPdf(t, q.id, { preview: true });
      setPages(await renderPdfToImages(new Blob([blob], { type: 'application/pdf' })));
    });

  return (
    <div className="easy-tail lg:max-w-[480px]">
      <DoneHead lines={q.status === 'SENT' ? [word, '보냈어요'] : [word, '만들었어요']} sub={`${q.customerName} 고객님, ${won(q.grandTotal)}`} />
      <Card block className="relative px-4 py-[18px]">
        <h2 className="text-fluid-base font-bold">{q.status === 'SENT' ? '한 번 더 보낼 수 있어요' : '고객에게 보내세요'}</h2>
        <p className="pb-4 pt-1 text-fluid-xs text-easy-sub">카톡이나 문자를 고르면 {word}가 함께 가요.</p>
        <EasyButton size="lg" className="w-full" disabled={busy} onClick={() => void send()}>
          <EasyIcon name="msg" className="h-[21px] w-[21px]" bold />
          고객에게 보내기
        </EasyButton>
        <div className="flex gap-2 pt-3.5">
          <EasyButton tone="line" className="min-w-0 flex-1" disabled={busy} onClick={() => void preview()}>
            미리 보기
          </EasyButton>
          <EasyButton tone="line" className="min-w-0 flex-1" onClick={() => navigate(`/admin/easy/quotes/${q.id}/edit`)}>
            고치기
          </EasyButton>
        </div>
      </Card>
      <Link to="/admin/easy/quotes" className="mt-5 flex h-12 items-center justify-center text-fluid-sm font-bold text-easy-sub">
        목록으로
      </Link>
      {pages ? (
        <EasyDialog title={`${word} 미리 보기`} onClose={() => setPages(null)}>
          <div className="-mx-2 max-h-[62vh] overflow-auto overscroll-contain">
            {pages.map(({ url: u }, i) => (
              <img key={u} src={u} alt={`${word} ${i + 1}쪽`} className="mb-2 w-full border border-easy-line" />
            ))}
          </div>
        </EasyDialog>
      ) : null}
    </div>
  );
}
