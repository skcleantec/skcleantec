import { Button } from '../../ui/Button';
import { useIsLgUp } from '../../../hooks/useMediaQuery';
import type { TenantStartProgress } from '../../../hooks/useTenantStartProgress';
import { openHelpStartGuide } from '../../../utils/helpStartGuide';

type Props = {
  progress: TenantStartProgress;
  onDismiss: () => void;
};

/** 대시보드 제목 바로 아래 — 새 업체에게 「첫 접수 한 건」 따라 하기를 알린다 */
export function StartGuideCard({ progress, onDismiss }: Props) {
  const isLgUp = useIsLgUp();
  const size = isLgUp ? 'md' : 'lg';
  const steps = [
    { label: '가입', done: true },
    { label: '발주서 문구 확인', done: progress.sawOrderFormSettings },
    { label: '첫 접수 등록', done: progress.hasInquiry },
    { label: '발주서 보내기', done: progress.hasOrderForm },
  ];

  return (
    <section
      aria-label="시작 안내"
      className="mb-3 rounded-2xl bg-white p-3 shadow-card lg:mb-4 lg:flex lg:items-center lg:gap-6 lg:px-6 lg:py-5"
    >
      <div className="min-w-0 lg:flex-1">
        <p className="text-fluid-sm font-semibold text-slate-900">처음이세요? 첫 접수 한 건을 따라 해 보세요</p>
        <p className="mt-1 text-fluid-xs text-slate-500">실제 화면 그대로, 10분쯤 걸립니다.</p>
        <ul className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-fluid-2xs">
          {steps.map((step) => (
            <li
              key={step.label}
              className={`inline-flex items-center gap-1.5 ${step.done ? 'text-emerald-700' : 'text-slate-500'}`}
            >
              <span
                aria-hidden="true"
                className={`size-1.5 shrink-0 rounded-full ${step.done ? 'bg-[#10b981]' : 'bg-slate-300'}`}
              />
              {step.label}
            </li>
          ))}
          <li className="text-slate-400">{progress.doneCount}/4 완료</li>
        </ul>
      </div>
      <div className="mt-3 flex items-center gap-2 lg:mt-0 lg:shrink-0">
        <Button variant="primary" size={size} className="flex-1 lg:flex-none" onClick={openHelpStartGuide}>
          시작 가이드 보기
        </Button>
        <Button variant="quiet" size={size} onClick={onDismiss}>
          닫기
        </Button>
      </div>
    </section>
  );
}
