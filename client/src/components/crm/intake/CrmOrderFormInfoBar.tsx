import { useCallback, useEffect, useMemo, useState } from 'react';
import type { ScheduleItem } from '../../../api/schedule';
import type { TelecrmInquiryBriefDto } from '../../../api/telecrm';
import { getInquiry } from '../../../api/inquiries';
import { getToken } from '../../../stores/auth';
import { useSkCleantecOpsUi } from '../../../hooks/useSkCleantecOpsUi';
import { useTenantCapabilities } from '../../../hooks/useTenantCapabilities';
import { getOrderFormPublicUrl } from '../../../utils/orderFormCustomerCopy';
import { CustomerOrderFormPreviewModal } from '../../orderform/CustomerOrderFormPreviewModal';
import { formatDateCompactWithWeekday, formatPreferredDateInputYmd } from '../../../utils/dateFormat';
import {
  buildInquiryCopySections,
  buildInquiryCopyText,
  inquiryCopyEditFormFromItem,
} from '../../../utils/inquiryCopyInfo';
import { InquiryCopyInfoSheet } from '../../admin/InquiryCopyInfoSheet';

/**
 * 텔레CRM — 찾은 기존 고객이 발주서까지 등록된 고객일 때 보이는 줄.
 * 발주서 기준 예약일·금액·특이사항을 요약해 보여 주고,
 * 접수 수정 화면과 같은 「정보 보기」「복사」를 쓸 수 있다.
 */
export function CrmOrderFormInfoBar({ inquiry }: { inquiry: TelecrmInquiryBriefDto }) {
  const { oneRoomLabel } = useSkCleantecOpsUi();
  const [item, setItem] = useState<ScheduleItem | null>(null);
  const [loading, setLoading] = useState(false);
  const [open, setOpen] = useState(false);
  const [orderFormOpen, setOrderFormOpen] = useState(false);
  const { tenantSlug } = useTenantCapabilities();
  const [hint, setHint] = useState<string | null>(null);

  // 다른 고객으로 바뀌면 받아 둔 접수를 버린다
  useEffect(() => {
    setItem(null);
    setOpen(false);
    setOrderFormOpen(false);
    setHint(null);
  }, [inquiry.id]);

  const load = useCallback(async (): Promise<ScheduleItem | null> => {
    if (item) return item;
    const token = getToken();
    if (!token) return null;
    setLoading(true);
    try {
      const full = (await getInquiry(token, inquiry.id)) as unknown as ScheduleItem;
      setItem(full);
      return full;
    } catch (e) {
      setHint(e instanceof Error ? e.message : '접수 정보를 불러오지 못했어요.');
      return null;
    } finally {
      setLoading(false);
    }
  }, [item, inquiry.id]);

  const sections = useMemo(
    () => (item ? buildInquiryCopySections(item, inquiryCopyEditFormFromItem(item), oneRoomLabel) : []),
    [item, oneRoomLabel],
  );
  const copyText = useMemo(
    () => (item ? buildInquiryCopyText(item, inquiryCopyEditFormFromItem(item), oneRoomLabel) : ''),
    [item, oneRoomLabel],
  );

  const flash = (text: string) => {
    setHint(text);
    window.setTimeout(() => setHint(null), 1800);
  };

  const handleView = async () => {
    const full = await load();
    if (full) setOpen(true);
  };

  /** 고객이 작성한 발주서 화면 그대로 보기(접수 수정의 「발주서」 단추와 같다) */
  const handleOrderForm = async () => {
    const full = await load();
    if (!full) return;
    if (!full.orderForm?.token) {
      flash('발주서를 열 수 없어요');
      return;
    }
    setOrderFormOpen(true);
  };

  const handleCopy = async () => {
    const full = await load();
    if (!full) return;
    const text = buildInquiryCopyText(full, inquiryCopyEditFormFromItem(full), oneRoomLabel);
    try {
      await navigator.clipboard.writeText(text);
      flash('복사됨');
    } catch {
      flash('복사하지 못했어요');
    }
  };

  const of = inquiry.orderForm;
  if (!of) return null;

  const ymd = formatPreferredDateInputYmd(inquiry.preferredDate);
  const summary = [
    ymd ? `${formatDateCompactWithWeekday(ymd)}${inquiry.preferredTime ? ` ${inquiry.preferredTime}` : ''}` : '',
    of.totalAmount > 0
      ? `총 ${of.totalAmount.toLocaleString('ko-KR')}원${
          of.extraWorks?.length
            ? ` (추가 ${of.extraWorks.length}건 ${of.extraWorks.reduce((sum, line) => sum + line.amountWon, 0).toLocaleString('ko-KR')}원)`
            : ''
        }`
      : '',
    of.depositAmount > 0 ? `예약금 ${of.depositAmount.toLocaleString('ko-KR')}원` : '',
  ]
    .filter(Boolean)
    .join(' · ');
  const notes = of.customerSpecialNotes?.trim() ?? '';
  const btnCls =
    'inline-flex h-7 shrink-0 items-center rounded-lg border border-sky-200 bg-white px-2.5 text-fluid-2xs font-semibold text-sky-800 hover:bg-sky-50 disabled:opacity-50';

  return (
    <div className="space-y-1.5 rounded-xl border border-sky-100 bg-sky-50/50 p-2.5">
      <div className="flex flex-wrap items-center gap-1.5">
        <p className="min-w-0 flex-1 text-fluid-2xs font-semibold text-sky-900">
          발주서 {of.submittedAt ? '제출 완료' : '발급(미제출)'}
        </p>
        {hint ? <span className="text-fluid-2xs font-medium text-emerald-700">{hint}</span> : null}
        <button
          type="button"
          disabled={loading}
          onClick={() => void handleOrderForm()}
          className={btnCls}
          title="고객이 작성한 발주서를 봅니다."
        >
          발주서 보기
        </button>
        <button type="button" disabled={loading} onClick={() => void handleView()} className={btnCls}>
          {loading ? '불러오는 중' : '정보 보기'}
        </button>
        <button type="button" disabled={loading} onClick={() => void handleCopy()} className={btnCls}>
          복사
        </button>
      </div>
      {summary ? <p className="text-fluid-xs text-slate-800 tabular-nums">{summary}</p> : null}
      <p className="whitespace-pre-wrap break-words text-fluid-2xs leading-snug text-slate-600">
        <span className="font-semibold text-slate-500">고객 특이사항 </span>
        {notes || '없음'}
      </p>
      <InquiryCopyInfoSheet
        open={open && Boolean(item)}
        onClose={() => setOpen(false)}
        inquiryNumber={item?.inquiryNumber}
        sections={sections}
        copyText={copyText}
      />
      {item?.orderForm?.token ? (
        <CustomerOrderFormPreviewModal
          open={orderFormOpen}
          onClose={() => setOrderFormOpen(false)}
          url={getOrderFormPublicUrl(item.orderForm.token, undefined, tenantSlug, item.operatingCompany?.slug ?? null)}
          customerName={item.customerName}
          submitted={Boolean(item.orderForm.submittedAt)}
        />
      ) : null}
    </div>
  );
}
