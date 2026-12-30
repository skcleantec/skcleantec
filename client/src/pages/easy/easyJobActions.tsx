import { useState } from 'react';
import { createPortal } from 'react-dom';
import { setEasyBalanceReceived, type EasyJob } from '../../api/easy';
import { updateInquiry } from '../../api/inquiries';
import { getFormConfig, listBrandCustomerLinkConfigs } from '../../api/orderform';
import { AddressSearch } from '../../components/forms/AddressSearch';
import { toast } from '../../components/ui/Toast';
import { getToken } from '../../stores/auth';
import { copyTextToClipboard } from '../../utils/clipboard';
import {
  brandCustomerLinkConfigMapFromItems,
  buildOrderFormCustomerMessage,
  customerLinkMsgConfigForBrand,
  normalizeMsgConfigForEditor,
} from '../../utils/orderFormCustomerCopy';
import { EasyButton, EasyIcon, won } from './easyUi';
import { useEasySession } from './easySession';

export type NextStep = 'send' | 'done' | 'balance' | 'finished';
export function nextStepOf(job: EasyJob): NextStep {
  if (!job.done) return job.waitingForm && !job.address ? 'send' : 'done';
  return !job.received && job.balance > 0 ? 'balance' : 'finished';
}
export function nextStepLabel(job: EasyJob): string {
  const step = nextStepOf(job);
  if (step === 'send') return '발주서 다시 보내기';
  if (step === 'done') return '청소 끝났어요';
  return `잔금 ${won(job.balance)} 받았어요`;
}

/** 고객에게 보낼 발주서 안내글 — 전체 화면에서 설정한 문구를 그대로 쓴다. */
async function buildMessage(token: string, job: Pick<EasyJob, 'name' | 'form'>, tenantSlug: string | null): Promise<string> {
  const form = job.form;
  if (!form) throw new Error('보낼 발주서가 없어요.');
  const [config, brands] = await Promise.all([
    getFormConfig(token),
    listBrandCustomerLinkConfigs(token).catch(() => ({ items: [] })),
  ]);
  const msgConfig = customerLinkMsgConfigForBrand(
    brandCustomerLinkConfigMapFromItems(brands.items),
    form.operatingCompanyId,
    normalizeMsgConfigForEditor(config),
  );
  return buildOrderFormCustomerMessage(
    msgConfig,
    { ...form, customerName: job.name },
    undefined,
    tenantSlug,
    form.brandSlug,
    form.brandName,
  );
}

export function useEasyJobActions(onChanged: () => void) {
  const { tenantSlug } = useEasySession();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [addressJob, setAddressJob] = useState<EasyJob | null>(null);

  const run = async (id: string, fn: (token: string) => Promise<unknown>) => {
    const token = getToken();
    if (!token || busyId) return false;
    setBusyId(id);
    try {
      await fn(token);
      onChanged();
      return true;
    } catch (e) {
      toast.error({ title: '저장하지 못했어요', body: e instanceof Error ? e.message : undefined });
      return false;
    } finally {
      setBusyId(null);
    }
  };

  const copyForm = (job: Pick<EasyJob, 'id' | 'name' | 'form'>) =>
    run(job.id, async (token) => {
      const ok = await copyTextToClipboard(await buildMessage(token, job, tenantSlug));
      if (!ok) throw new Error('복사가 막혀 있어요. 다시 눌러 주세요.');
      toast.success({ title: '복사했어요', body: '숨고나 카톡 대화창에 붙여 넣으세요.' });
    });
  const textForm = (job: Pick<EasyJob, 'id' | 'name' | 'phone' | 'form'>) =>
    run(job.id, async (token) => {
      const body = await buildMessage(token, job, tenantSlug);
      window.location.href = `sms:${(job.phone ?? '').replace(/[^\d+]/g, '')}?&body=${encodeURIComponent(body)}`;
    });

  const setDone = (job: EasyJob, done: boolean) => {
    // 접수는 주소가 있어야 완료로 넘어간다 — 없으면 주소부터 묻는다
    if (done && !job.address) {
      setAddressJob(job);
      return Promise.resolve(false);
    }
    // 되돌릴 때는 원래 자리로: 배정됨 → 분배완료, 발주서 안 냄 → 미제출, 그 밖 → 접수
    const before = job.assigned ? 'ASSIGNED' : job.form && !job.form.submitted ? 'ORDER_FORM_PENDING' : 'RECEIVED';
    return run(job.id, (t) => updateInquiry(t, job.id, { status: done ? 'COMPLETED' : before }));
  };
  const setReceived = (job: EasyJob, received: boolean) =>
    run(job.id, (t) => setEasyBalanceReceived(t, job.id, received));

  const next = (job: EasyJob) => {
    const step = nextStepOf(job);
    if (step === 'send') return copyForm(job);
    if (step === 'done') return setDone(job, true);
    if (step === 'balance') return setReceived(job, true);
    return Promise.resolve(false);
  };
  /** 마지막에 누른 것 하나만 되돌린다. 잔금 → 청소 순서. */
  const undo = (job: EasyJob) => (job.received && job.balance > 0 ? setReceived(job, false) : setDone(job, false));

  const dialog = addressJob ? (
    <AddressDialog
      job={addressJob}
      onClose={() => setAddressJob(null)}
      onSave={(address, addressDetail) =>
        run(addressJob.id, (t) => updateInquiry(t, addressJob.id, { address, addressDetail })).then((ok) => {
          if (ok) setAddressJob(null);
        })
      }
    />
  ) : null;

  return { busyId, next, undo, setReceived, copyForm, textForm, askAddress: setAddressJob, run, dialog };
}

export function EasyDialog({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  return createPortal(
    <div className="easy-app easy-overlay fixed inset-0 z-[500] flex items-center justify-center bg-easy-navy/60" role="dialog" aria-modal="true" aria-label={title} onClick={onClose}>
      <div className="easy-pop easy-dialog easy-block w-full max-w-[400px]" onClick={(e) => e.stopPropagation()}>
        <div className="flex shrink-0 items-center gap-2 border-b-2 border-easy-navy bg-easy-blue py-3 pl-4 pr-1.5">
          <h2 className="easy-display easy-sign easy-dialog-title min-w-0 flex-1">{title}</h2>
          <button type="button" aria-label="닫기" onClick={onClose} className="easy-tap flex h-11 w-11 shrink-0 items-center justify-center text-easy-navy">
            <EasyIcon name="close" className="h-6 w-6" bold />
          </button>
        </div>
        <div className="min-h-0 overflow-y-auto overscroll-contain p-4 pb-5 pr-5">{children}</div>
      </div>
    </div>,
    document.body,
  );
}

function AddressDialog({ job, onClose, onSave }: { job: EasyJob; onClose: () => void; onSave: (a: string, d: string) => void }) {
  const [address, setAddress] = useState('');
  const [detail, setDetail] = useState('');
  return (
    <EasyDialog title={`${job.name} 고객님 주소를 넣어 주세요`} onClose={onClose}>
      <AddressSearch className="easy-address" value={address} onChange={setAddress} mobilePreferred placeholder="아래 「주소 검색」을 누르세요" />
      <label className="mt-3 block text-fluid-xs font-bold text-easy-navy">
        동·호수
        <input
          value={detail}
          onChange={(e) => setDetail(e.target.value)}
          placeholder="101동 502호"
          className="mt-1.5 h-12 w-full rounded-xl border-2 border-easy-navy px-3.5 text-fluid-sm font-medium outline-none focus:ring-2 focus:ring-easy-blue"
        />
      </label>
      <div className="mt-4 flex gap-2">
        <EasyButton tone="line" className="flex-1" onClick={onClose}>
          닫기
        </EasyButton>
        <EasyButton className="flex-1" disabled={!address.trim()} onClick={() => onSave(address.trim(), detail.trim())}>
          주소 저장
        </EasyButton>
      </div>
    </EasyDialog>
  );
}
