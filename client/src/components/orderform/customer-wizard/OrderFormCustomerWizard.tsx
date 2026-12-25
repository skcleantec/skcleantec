import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { TenantBrandLogo } from '../../brand/TenantBrandLogo';
import { OrderFormCompanyTrustFooter } from '../OrderFormCompanyTrustFooter';
import { extraWorkNoticeCopy, resolveCustomerPages } from '@shared/orderFormCustomerPages';
import { OrderFormExtraWorkConsentModal } from '../OrderFormExtraWorkConsentModal';
import { OrderFormPlatformFooter } from '../OrderFormPlatformFooter';
import { useLoginScrollSurface } from '../../../hooks/useMobileInputVisibility';
import { validateCustomerStep } from './validateCustomerStep';
import { normalizeOrderFormYmd } from '@shared/orderFormMoveInTiming';
import { OrderFormFarDateWarning, isOrderFormFarDate } from '../OrderFormFarDateWarning';
import { OrderFormNoticePopup } from '../OrderFormNoticePopup';
import { WIZARD_CTA_CLS, WIZARD_SECONDARY_CLS } from './wizardUi';
import type { CustomerStepBodyProps, CustomerWizardShared } from './customerStepTypes';
import type { OrderFormCustomerStep } from './orderFormCustomerSteps';
import { WelcomeStep, NameStep, PhonesStep, EmailStep, NotesStep } from './steps/WelcomeAndInputSteps';
import {
  PropertyStep,
  HomeStructureStep,
  OneRoomLoftStep,
  OneRoomSlidingStep,
  BuildingStep,
  TimeStep,
  TimeDetailStep,
  DateStep,
  AreaStep,
  RoomsStep,
} from './steps/ChoiceAndAreaSteps';
import {
  AddressStep,
  MoveInStep,
  CustomFieldStep,
  PhotosStep,
  ProfessionalStep,
  ReviewStep,
  GuideStep,
} from './steps/CompoundSteps';
import type { PublicOperatingCompanyBranding, PublicOrderFormCompanyTrust } from '../../../api/orderform';

const PREVIEW_CTA_CLS =
  'w-full min-h-10 rounded-lg bg-slate-900 py-2 text-fluid-xs font-semibold text-white hover:bg-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400 focus-visible:ring-offset-2 disabled:opacity-45 disabled:pointer-events-none';

function StepBody(props: CustomerStepBodyProps) {
  switch (props.step.id) {
    case 'welcome':
      return null;
    case 'name':
      return <NameStep {...props} />;
    case 'address':
      return <AddressStep {...props} />;
    case 'phones':
      return <PhonesStep {...props} />;
    case 'email':
      return <EmailStep {...props} />;
    case 'property':
      return <PropertyStep {...props} />;
    case 'oneRoomLoft':
      return <OneRoomLoftStep {...props} />;
    case 'oneRoomSliding':
      return <OneRoomSlidingStep {...props} />;
    case 'homeStructure':
      return <HomeStructureStep {...props} />;
    case 'area':
      return <AreaStep {...props} />;
    case 'date':
      return <DateStep {...props} />;
    case 'time':
      return <TimeStep {...props} />;
    case 'timeDetail':
      return <TimeDetailStep {...props} />;
    case 'rooms':
      return <RoomsStep {...props} />;
    case 'building':
      return <BuildingStep {...props} />;
    case 'moveIn':
      return <MoveInStep {...props} />;
    case 'notes':
      return <NotesStep {...props} />;
    case 'photos':
      return <PhotosStep {...props} />;
    case 'professional':
      return <ProfessionalStep {...props} />;
    case 'review':
      return <ReviewStep {...props} />;
    case 'guide':
      return <GuideStep {...props} />;
    default:
      if (String(props.step.id).startsWith('custom:')) return <CustomFieldStep {...props} />;
      return null;
  }
}

export function OrderFormCustomerWizard({
  headingTitle,
  brandName,
  publicBranding,
  publicCompanyTrust,
  leaveHint,
  onLeave,
  progressRatio,
  progressLabel,
  currentStep,
  stepIndex,
  goNext,
  goPrev,
  canGoBack,
  timeSlotAckOpen,
  timeSlotConsentAt,
  shared,
  onSubmit,
  submitting,
  dialogs,
  previewWalk = false,
  viewOnly = false,
  extraWorkPhrase,
  onExtraWorkAgree,
}: {
  headingTitle: string;
  brandName?: string | null;
  publicBranding: PublicOperatingCompanyBranding | null;
  publicCompanyTrust: PublicOrderFormCompanyTrust | null;
  leaveHint: string | null;
  onLeave: () => void;
  progressRatio: number;
  progressLabel: string;
  currentStep: OrderFormCustomerStep;
  stepIndex: number;
  goNext: () => void;
  goPrev: () => void;
  canGoBack: boolean;
  timeSlotAckOpen: boolean;
  timeSlotConsentAt: string | null;
  shared: CustomerWizardShared;
  onSubmit: (e: FormEvent) => void;
  submitting: boolean;
  dialogs: ReactNode;
  /** 디자이너 미리보기 — 필수 없이 다음, 제출은 부모에서 차단 */
  previewWalk?: boolean;
  /** 접수 수정 모달 — 화면만 보고 제출하지 않음 */
  viewOnly?: boolean;
  extraWorkPhrase?: string | null;
  onExtraWorkAgree: (payload: { at: string; typedPhrase: string }) => void;
}) {
  const browse = previewWalk || viewOnly;
  const { scrollRef, onFieldFocus } = useLoginScrollSurface({
    // 고정 「다음」+ 집 구조 카드(해당 없음)가 가려지지 않게 — 짧은 폰에서도 마지막 카드 클릭 가능
    bottomReservePx: browse ? 96 : 168,
  });
  const [stepError, setStepError] = useState<string | null>(null);
  /** 희망일이 3개월 이상 먼 날짜 — 「다음」을 누를 때 한 번 더 확인받는다 */
  const [farDateAsk, setFarDateAsk] = useState<string | null>(null);
  const farDateConfirmedRef = useRef<string | null>(null);
  /** 빠진 내용 알림 창 — after: 확인을 누른 뒤 할 일(안내사항 창 열기 등) */
  const [notice, setNotice] = useState<{ message: string; after?: () => void } | null>(null);
  /** 빠진 내용을 화면 가운데 창으로 알린다(아래 빨간 글씨도 함께 남긴다) */
  const raiseStepError = (message: string, after?: () => void) => {
    setStepError(message);
    setNotice({ message, after });
  };
  const [extraWorkOpen, setExtraWorkOpen] = useState(false);
  const extraWorkCopy = extraWorkNoticeCopy(
    resolveCustomerPages(shared.order?.template?.customerPages ?? null).find((page) => page.id === 'review'),
  );
  const [dir, setDir] = useState<'forward' | 'back'>('forward');
  const prevIndexRef = useRef(stepIndex);
  const lastConsentAtRef = useRef(timeSlotConsentAt);

  useEffect(() => {
    setDir(stepIndex >= prevIndexRef.current ? 'forward' : 'back');
    prevIndexRef.current = stepIndex;
    setStepError(null);
  }, [stepIndex]);

  useEffect(() => {
    if (currentStep.id !== 'time' || timeSlotAckOpen) return;
    if (timeSlotConsentAt && timeSlotConsentAt !== lastConsentAtRef.current) {
      lastConsentAtRef.current = timeSlotConsentAt;
      goNext();
    }
  }, [currentStep.id, timeSlotAckOpen, timeSlotConsentAt, goNext]);

  const stepInvalid = validateCustomerStep({
    step: currentStep,
    form: shared.form,
    customAnswers: shared.customAnswers,
    order: shared.order,
    isEditor: false,
    addressConfirmedViaSearch: shared.addressConfirmedViaSearch,
    oneRoomLabel: shared.oneRoomLabel,
    guideTermsAt: shared.guideTermsAt,
    guideTermsSigned: shared.guideTermsSigned,
  });

  // 고객이 빠진 칸을 채우면 빨간 안내를 바로 지운다
  useEffect(() => {
    if (!stepInvalid) setStepError(null);
  }, [stepInvalid]);

  const tryNext = () => {
    if (browse) {
      setStepError(null);
      goNext();
      return;
    }
    if (currentStep.skippable && stepInvalid) {
      goNext();
      return;
    }
    if (stepInvalid) {
      raiseStepError(stepInvalid);
      return;
    }
    if (currentStep.id === 'time' && timeSlotAckOpen) {
      return;
    }
    if (currentStep.id === 'date') {
      const picked = normalizeOrderFormYmd(shared.form.preferredDate);
      // 상담사가 정해 둔 날짜(고객이 못 바꾸는 날짜)는 묻지 않는다
      const fixedByCounselor =
        shared.lockKey('preferredDate') || Boolean(normalizeOrderFormYmd(shared.order?.preferredDate));
      if (picked && !fixedByCounselor && isOrderFormFarDate(picked) && farDateConfirmedRef.current !== picked) {
        setFarDateAsk(picked);
        return;
      }
    }
    setStepError(null);
    goNext();
  };

  const showFooter =
    currentStep.kind !== 'welcome' && currentStep.kind !== 'choice';
  const showChoiceNext = currentStep.kind === 'choice' && (browse || !stepInvalid);

  const trySubmit = () => {
    if (submitting) return;
    if (viewOnly) {
      setStepError('접수 수정에서는 제출되지 않습니다. 손님에게 보낸 링크에서만 제출됩니다.');
      return;
    }
    if (previewWalk) {
      setStepError(null);
      onSubmit({ preventDefault() {} } as FormEvent);
      return;
    }
    if (!shared.guideTermsAt || !shared.guideTermsSigned) {
      // 서명 전에 「제출하기」를 누르면 — 이유를 알리고 바로 안내사항 창을 열어 준다
      raiseStepError('안내사항을 확인하고 서명해야 제출할 수 있어요.\n확인을 누르면 안내사항이 열립니다.', () =>
        shared.setGuideAgreeModalOpen(true),
      );
      return;
    }
    if (stepInvalid) {
      raiseStepError(stepInvalid);
      return;
    }
    setStepError(null);
    onSubmit({ preventDefault() {} } as FormEvent);
  };

  return (
    <div className="flex h-dvh max-h-dvh flex-col overflow-hidden bg-slate-100">
      {viewOnly ? (
        <div
          className="shrink-0 border-b border-slate-200 bg-slate-50 px-2.5 py-1 text-center text-fluid-2xs leading-snug text-slate-700"
          role="status"
        >
          보기 전용 · 제출되지 않습니다
        </div>
      ) : previewWalk ? (
        <div
          className="shrink-0 border-b border-amber-200 bg-amber-50 px-2.5 py-1 text-center text-fluid-2xs leading-snug text-amber-900"
          role="status"
        >
          미리보기 · 필수 없이 넘기기 · 제출 안 됨
        </div>
      ) : null}
      <header className="shrink-0 border-b border-slate-800 bg-slate-900 text-white">
        <div className={`mx-auto flex max-w-lg items-center gap-2 px-3 ${browse ? 'py-1.5' : 'py-2.5'}`}>
          <button
            type="button"
            onClick={canGoBack ? goPrev : onLeave}
            className="inline-flex min-h-10 min-w-10 items-center justify-center rounded-lg text-white hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70 focus-visible:ring-offset-2 focus-visible:ring-offset-slate-900 disabled:opacity-50"
            aria-label={canGoBack ? '이전 질문' : '닫기'}
          >
            <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
              <path d="M15 18l-6-6 6-6" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
          <div className="min-w-0 flex-1">
            <TenantBrandLogo height={26} />
            <p className="truncate text-fluid-2xs text-slate-300">{headingTitle}</p>
          </div>
          <button
            type="button"
            onClick={onLeave}
            className="rounded-lg px-2 py-1.5 text-fluid-2xs text-slate-300 hover:bg-white/10 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70"
          >
            닫기
          </button>
        </div>
        <div className="h-1 bg-slate-700" aria-hidden>
          <div
            className="h-full bg-white transition-[width] duration-300 ease-out"
            style={{ width: `${Math.round(progressRatio * 100)}%` }}
          />
        </div>
      </header>

      <div
        ref={scrollRef}
        className="login-surface min-h-0 flex-1 overflow-y-auto overscroll-y-contain"
        onFocusCapture={onFieldFocus}
        onKeyDown={(e) => {
          // PC — 한 줄 입력 칸에서 엔터를 치면 「다음」. 한글 조합 중 엔터·여러 줄 칸·창 안·마지막 단계는 제외
          if (e.key !== 'Enter' || e.nativeEvent.isComposing || e.shiftKey) return;
          const el = e.target as HTMLElement;
          if (!(el instanceof HTMLInputElement)) return;
          if (!['text', 'tel', 'email', 'number', 'search'].includes(el.type)) return;
          if (el.closest('[role="dialog"],[role="alertdialog"]')) return;
          if (currentStep.kind === 'guide' || currentStep.kind === 'review' || currentStep.kind === 'welcome') return;
          e.preventDefault();
          tryNext();
        }}
      >
        <div
          className={`login-scroll-content mx-auto flex min-h-full max-w-lg flex-col px-4 ${
            browse ? 'py-3 pb-8' : 'py-6 pb-10'
          }`}
        >
          {leaveHint ? (
            <div
              className="mb-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-fluid-xs text-amber-900"
              role="status"
            >
              {leaveHint}
            </div>
          ) : null}
          {publicBranding?.publicSubtitle ? (
            <p className="mb-3 text-fluid-2xs text-slate-500">{publicBranding.publicSubtitle}</p>
          ) : null}
          <p className="mb-4 text-fluid-2xs font-medium tabular-nums text-slate-400">{progressLabel}</p>

          <div
            key={currentStep.id}
            className={dir === 'back' ? 'order-wizard-pane-back' : 'order-wizard-pane'}
          >
            {currentStep.kind === 'welcome' ? (
              <WelcomeStep
                title={currentStep.title}
                hint={currentStep.hint}
                brandName={brandName}
                form={shared.form}
                setForm={shared.setForm}
                lockKey={shared.lockKey}
                choices={currentStep.choices}
                lines={currentStep.lines}
                order={shared.order}
              />
            ) : (
              <StepBody
                {...shared}
                step={currentStep}
                fieldErrorsActive={Boolean(stepError)}
                goNext={goNext}
                goTo={shared.goTo}
              />
            )}
          </div>

          {stepError ? (
            <p id="order-wizard-step-error" className="mt-4 rounded-lg bg-red-50 px-3 py-2 text-fluid-xs font-semibold text-red-700" role="alert">
              {stepError}
            </p>
          ) : null}

          {!browse ? (
            <div className="mt-8 space-y-2">
              <OrderFormCompanyTrustFooter
                trust={publicCompanyTrust}
                displayNameFallback={publicBranding?.displayName}
              />
              <OrderFormPlatformFooter />
            </div>
          ) : null}
        </div>
      </div>

      <footer className="shrink-0 border-t border-slate-200 bg-white/95 backdrop-blur-sm">
        <div
          className={`mx-auto max-w-lg px-4 ${
            browse
              ? 'py-1.5'
              : 'pb-[max(0.5rem,env(safe-area-inset-bottom))] pt-1.5'
          }`}
        >
          {currentStep.kind === 'welcome' ? (
            <button
              type="button"
              className={`${browse ? PREVIEW_CTA_CLS : WIZARD_CTA_CLS} data-[invalid=true]:opacity-45`}
              aria-disabled={!browse && Boolean(stepInvalid)}
              data-invalid={!browse && Boolean(stepInvalid) ? 'true' : undefined}
              onClick={tryNext}
            >
              {shared.order?.extraWorks?.length ? '맞아요, 계속할게요' : '확인'}
            </button>
          ) : showFooter || showChoiceNext ? (
            <div className="flex gap-2">
              {currentStep.skippable && stepInvalid ? (
                <button type="button" className={WIZARD_SECONDARY_CLS} onClick={goNext}>
                  건너뛰기
                </button>
              ) : null}
              {currentStep.kind === 'guide' ? (
                <div className="w-full space-y-2">
                  {!browse && !shared.guideTermsSigned ? (
                    <p className="text-center text-fluid-2xs font-medium leading-snug text-amber-800">
                      각 항목을 읽고 체크한 뒤, 맨 아래까지 내려 서명해야 제출할 수 있습니다.
                    </p>
                  ) : null}
                  <button
                    type="button"
                    className={`${browse ? PREVIEW_CTA_CLS : WIZARD_CTA_CLS} data-[invalid=true]:opacity-45`}
                    disabled={viewOnly || submitting}
                    aria-disabled={!browse && !shared.guideTermsSigned}
                    data-invalid={!browse && !viewOnly && !shared.guideTermsSigned ? 'true' : undefined}
                    onClick={trySubmit}
                  >
                    {viewOnly
                      ? '제출되지 않습니다'
                      : submitting
                        ? '제출 중...'
                        : previewWalk
                          ? '제출 미리보기'
                          : '제출하기'}
                  </button>
                </div>
              ) : currentStep.kind === 'review' ? (
                <button
                  type="button"
                  className={`${browse ? PREVIEW_CTA_CLS : WIZARD_CTA_CLS} data-[invalid=true]:opacity-45`}
                  onClick={() => {
                    if (!viewOnly && shared.order?.extraWorkNotice === true) setExtraWorkOpen(true);
                    else goNext();
                  }}
                >
                  {!viewOnly && shared.order?.extraWorkNotice === true ? '안내 확인하고 제출' : '다음'}
                </button>
              ) : (
                <button
                  type="button"
                  className={`${browse ? PREVIEW_CTA_CLS : WIZARD_CTA_CLS} data-[invalid=true]:opacity-45`}
                  aria-disabled={!browse && !currentStep.skippable && Boolean(stepInvalid)}
              data-invalid={!browse && !currentStep.skippable && Boolean(stepInvalid) ? 'true' : undefined}
                  onClick={tryNext}
                >
                  다음
                </button>
              )}
            </div>
          ) : currentStep.kind === 'choice' ? (
            <button
              type="button"
              className={`${browse ? PREVIEW_CTA_CLS : WIZARD_CTA_CLS} data-[invalid=true]:opacity-45`}
              aria-disabled={!browse && Boolean(stepInvalid)}
              data-invalid={!browse && Boolean(stepInvalid) ? 'true' : undefined}
              onClick={tryNext}
            >
              다음
            </button>
          ) : null}
        </div>
      </footer>

      {dialogs}
      <OrderFormNoticePopup
        message={notice?.message ?? null}
        onClose={() => {
          const after = notice?.after;
          setNotice(null);
          after?.();
        }}
      />
      <OrderFormFarDateWarning
        dateYmd={currentStep.id === 'date' ? farDateAsk : null}
        onRepick={() => setFarDateAsk(null)}
        onConfirm={() => {
          farDateConfirmedRef.current = farDateAsk;
          setFarDateAsk(null);
          setStepError(null);
          goNext();
        }}
      />
      <OrderFormExtraWorkConsentModal
        open={extraWorkOpen && currentStep.kind === 'review'}
        copy={extraWorkCopy}
        initialPhrase={extraWorkPhrase}
        onClose={() => setExtraWorkOpen(false)}
        onConfirm={(payload) => {
          onExtraWorkAgree(payload);
          setExtraWorkOpen(false);
          goNext();
        }}
      />
    </div>
  );
}
