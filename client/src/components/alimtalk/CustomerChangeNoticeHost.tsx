import { useCallback, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { getToken } from '../../stores/auth';
import { toast } from '../ui/Toast';
import {
  CUSTOMER_CHANGE_NOTICE_EVENT,
  sendCustomerChangeAlimtalk,
  type CustomerChangeNotice,
} from '../../api/customerChangeNotice';

/**
 * 접수 내용을 저장한 뒤 — 고객에게 알릴 변경이면 「변경 알림톡 보내기」 확인창.
 * 어느 수정 화면에서 저장해도 이 창 하나가 뜬다(App 에 한 번만 둔다).
 */
export function CustomerChangeNoticeHost() {
  const [queue, setQueue] = useState<CustomerChangeNotice[]>([]);
  const [sending, setSending] = useState(false);
  const notice = queue[0] ?? null;

  useEffect(() => {
    const onNotice = (e: Event) => {
      const n = (e as CustomEvent<CustomerChangeNotice>).detail;
      if (!n?.changeLogId) return;
      setQueue((q) => (q.some((x) => x.changeLogId === n.changeLogId) ? q : [...q, n]));
    };
    window.addEventListener(CUSTOMER_CHANGE_NOTICE_EVENT, onNotice);
    return () => window.removeEventListener(CUSTOMER_CHANGE_NOTICE_EVENT, onNotice);
  }, []);

  const close = useCallback(() => setQueue((q) => q.slice(1)), []);

  const send = useCallback(async () => {
    const token = getToken();
    if (!notice || !token || sending) return;
    setSending(true);
    try {
      const res = await sendCustomerChangeAlimtalk(token, notice.inquiryId, notice.changeLogId);
      toast.success(res.message || `${notice.customerName} 고객에게 변경 알림톡을 보냈습니다.`);
      close();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : '알림톡을 보내지 못했습니다.');
    } finally {
      setSending(false);
    }
  }, [notice, sending, close]);

  useEffect(() => {
    if (!notice) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !sending) close();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [notice, sending, close]);

  if (!notice || typeof document === 'undefined') return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[1900] flex items-center justify-center bg-slate-900/50 px-4 pt-[max(16px,env(safe-area-inset-top))] pb-[max(16px,env(safe-area-inset-bottom))]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="ccn-title"
    >
      <div className="flex max-h-full w-full max-w-[440px] flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
        <div className="flex flex-col gap-0.5 px-5 pb-3 pt-5">
          <h2 id="ccn-title" className="text-[16px] font-extrabold text-slate-900">
            고객에게 변경 알림톡을 보낼까요?
          </h2>
          <p className="text-[12.5px] text-slate-500">
            {notice.customerName} 고객 · {notice.brandName} · {notice.phoneMasked}
          </p>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-5">
          <div className="overflow-hidden rounded-xl border border-slate-200">
            <div className="bg-slate-50 px-3 py-2 text-[12px] font-bold text-slate-600">바뀐 내용</div>
            <p className="whitespace-pre-line px-3 py-2.5 text-[13.5px] leading-relaxed text-slate-900">
              {notice.changeText}
            </p>
          </div>

          <div className="mt-3 rounded-xl bg-slate-100 px-3 py-2.5">
            <div className="mb-1 text-[12px] font-bold text-slate-600">고객이 받는 내용 ({notice.channelLabel})</div>
            <p className="whitespace-pre-line text-[12.5px] leading-relaxed text-slate-800">{notice.previewText}</p>
          </div>
          <p className="mt-2 text-[12px] leading-relaxed text-slate-500">
            오타 수정처럼 고객이 알 필요 없는 변경이면 「보내지 않기」를 누르세요. 팀장·팀원 배정은 알림톡에 들어가지 않습니다.
          </p>
        </div>

        <div className="flex gap-2 px-5 pb-5 pt-4">
          <button
            type="button"
            disabled={sending}
            onClick={close}
            className="h-11 flex-1 rounded-xl border border-slate-300 bg-white text-[14px] font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            보내지 않기
          </button>
          <button
            type="button"
            disabled={sending}
            onClick={() => void send()}
            className="h-11 flex-[1.4] rounded-xl bg-orange-600 text-[14px] font-extrabold text-white hover:bg-orange-700 disabled:opacity-60"
          >
            {sending ? '보내는 중…' : '알림톡 보내기'}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
