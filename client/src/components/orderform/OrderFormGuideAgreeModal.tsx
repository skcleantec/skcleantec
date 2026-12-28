import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { OrderFormSubmissionConsents } from '@shared/orderFormConsents';
import { getPublicOrderGuide } from '../../api/orderform';
import { ORDER_GUIDE_DEFAULT_SECTIONS, type GuideSection } from '../../constants/orderInfoDefaultSections';
import { useModalScrollKeyboardAvoidance } from '../../hooks/useMobileInputVisibility';
import { ModalCloseButton } from '../admin/ModalCloseButton';
import { OrderFormGuideSectionCheck } from './OrderFormGuideSectionCheck';
import { OrderFormGuideSections } from './OrderFormGuideSections';
import { OrderFormPartnerConsentBlock } from './OrderFormPartnerConsentBlock';
import { resolvePublicBrandSlug } from '../../utils/publicTenantQuery';
import { OrderFormGuideSignConfirmDialog } from './OrderFormGuideSignConfirmDialog';
import { OrderFormGuideSignatureBlock } from './OrderFormGuideSignatureBlock';

export function OrderFormGuideAgreeModal(props: {
  open: boolean;
  onClose: () => void;
  /** agree: 제출 전 동의(스크롤·서명) · view: 제출 확인서 등 재열람 */
  mode?: 'agree' | 'view';
  onAgree?: (payload: { at: string; signaturePng: string; typedName: string }) => void;
  /** view 모드 — 제출 스냅샷 동의 이력 */
  consents?: OrderFormSubmissionConsents | null;
  /** 브랜드 slug — 미전달 시 URL ?brand= */
  brandSlug?: string | null;
  /** 이 발주서 양식 안내 */
  templateId?: string | null;
}) {
  const {
    open,
    onClose,
    mode = 'agree',
    onAgree,
    consents = null,
    brandSlug,
    templateId,
  } = props;
  const isViewMode = mode === 'view';
  const scrollRef = useRef<HTMLDivElement>(null);
  const { onFieldFocus } = useModalScrollKeyboardAvoidance(scrollRef, open);
  const typedName = consents?.guideTerms?.typedName;
  const [sections, setSections] = useState<GuideSection[]>(ORDER_GUIDE_DEFAULT_SECTIONS);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [scrolledToEnd, setScrolledToEnd] = useState(false);
  const [sectionChecked, setSectionChecked] = useState<boolean[]>([]);
  const [partnerChecked, setPartnerChecked] = useState(false);
  const [accuracyChecked, setAccuracyChecked] = useState(false);
  const [pendingSign, setPendingSign] = useState<{ signaturePng: string; typedName: string } | null>(
    null,
  );

  const reviewGuideAgain = useCallback(() => {
    setPendingSign(null);
    scrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const confirmPendingSign = useCallback(() => {
    if (!pendingSign) return;
    onAgree?.({
      at: new Date().toISOString(),
      signaturePng: pendingSign.signaturePng,
      typedName: pendingSign.typedName,
    });
    setPendingSign(null);
    onClose();
  }, [onAgree, onClose, pendingSign]);

  const checkScrollEnd = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    const leftover = el.scrollHeight - el.scrollTop - el.clientHeight;
    // 내용이 뷰보다 짧거나, 모바일 바운스로 끝 근처면 동의 가능.
    // 한 번 끝까지 읽었으면 다시 잠그지 않는다 — 성함을 적을 때 휴대폰 자판이 올라오며
    // 화면이 밀리면 「맨 아래까지 내려 주세요」로 서명칸이 다시 잠기던 문제.
    if (el.scrollHeight <= el.clientHeight + 48 || leftover <= 48) setScrolledToEnd(true);
  }, []);

  useEffect(() => {
    if (!open) {
      // 창을 닫았다 다시 열어도 이미 한 체크·끝까지 읽음은 그대로 둔다(고객이 처음부터 다시 체크하지 않게).
      setPendingSign(null);
      return;
    }
    setLoading(true);
    setLoadError(false);
    void getPublicOrderGuide({
      brandSlug: brandSlug ?? (resolvePublicBrandSlug() || undefined),
      templateId,
    })
      .then((data) => {
        if (data.sections?.length) setSections(data.sections);
        else setSections(ORDER_GUIDE_DEFAULT_SECTIONS);
        setLoadError(false);
      })
      .catch(() => {
        setLoadError(true);
        setSections(ORDER_GUIDE_DEFAULT_SECTIONS);
      })
      .finally(() => setLoading(false));
  }, [open, brandSlug, templateId]);

  /** 안내 내용이 실제로 바뀔 때만 체크를 비운다(다시 열어 같은 내용을 받아 와도 유지) */
  const sectionsKey = sections.map((sec) => `${sec.title}::${sec.items.join('\n')}`).join('|');
  useEffect(() => {
    setSectionChecked(sections.map(() => false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sectionsKey]);

  const allSectionsChecked =
    sections.length > 0 &&
    sectionChecked.length === sections.length &&
    sectionChecked.every(Boolean);
  const canSign =
    !loading && scrolledToEnd && allSectionsChecked && partnerChecked && accuracyChecked;

  /** 아직 체크하지 않은 필수 항목(위에서부터) */
  const missingIds = [
    ...(partnerChecked ? [] : ['order-guide-partner']),
    ...sections.map((_, i) => (sectionChecked[i] ? null : `order-guide-section-${i}`)).filter((x): x is string => x != null),
    ...(accuracyChecked ? [] : ['order-guide-accuracy']),
  ];
  const firstMissingId = missingIds[0] ?? null;
  /** 잠긴 서명칸을 누르면 — 빠진 첫 항목으로 데려가 눈에 띄게 한다 */
  const goToMissing = useCallback(() => {
    // 서명칸까지 내려왔으면 끝까지 읽은 것으로 본다
    setScrolledToEnd(true);
    if (!firstMissingId) return;
    const box = document.getElementById(firstMissingId)?.closest('label');
    if (!box) return;
    box.scrollIntoView({ block: 'center', behavior: 'smooth' });
    box.classList.add('ring-2', 'ring-red-500', 'bg-red-50');
    window.setTimeout(() => box.classList.remove('ring-2', 'ring-red-500', 'bg-red-50'), 2500);
  }, [firstMissingId]);

  useEffect(() => {
    if (!open || loading) return;
    setScrolledToEnd(false);
    const id = window.requestAnimationFrame(() => checkScrollEnd());
    const t1 = window.setTimeout(checkScrollEnd, 120);
    const t2 = window.setTimeout(checkScrollEnd, 400);
    return () => {
      window.cancelAnimationFrame(id);
      window.clearTimeout(t1);
      window.clearTimeout(t2);
    };
  }, [open, loading, sections, checkScrollEnd]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (pendingSign) {
        reviewGuideAgain();
        return;
      }
      onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose, pendingSign, reviewGuideAgain]);

  if (!open || typeof document === 'undefined') return null;

  return createPortal(
    <div
      className="modal-mobile-safe-overlay fixed inset-0 z-[1003] flex items-stretch justify-center bg-black/50 backdrop-blur-[2px] p-0 sm:items-center sm:p-4"
      role="presentation"
      onClick={onClose}
    >
      <div
        className="modal-mobile-fullscreen-panel relative flex h-[100dvh] w-full max-w-lg flex-col overflow-hidden bg-white shadow-2xl ring-1 ring-black/5 sm:h-auto sm:max-h-[min(92vh,44rem)] sm:rounded-2xl"
        role="dialog"
        aria-modal="true"
        aria-labelledby="order-guide-agree-title"
        onClick={(e) => e.stopPropagation()}
      >
        <ModalCloseButton onClick={onClose} />
        <div className="shrink-0 border-b border-gray-100 bg-gray-800 px-4 pb-4 pt-5 pr-14 text-white">
          <h2 id="order-guide-agree-title" className="text-base font-semibold tracking-tight">
            서비스 안내사항
          </h2>
          <p className="mt-1 text-fluid-xs text-gray-300">
            {isViewMode
              ? '제출 후에도 아래 안내사항을 다시 확인하실 수 있습니다.'
              : '각 항목을 읽고 체크한 뒤, 맨 아래까지 내려 서명해 주세요.'}
          </p>
        </div>

        <div
          ref={scrollRef}
          className="modal-form-scroll-surface min-h-0 flex-1 overflow-y-auto overscroll-y-contain px-5 py-5 sm:px-6"
          onScroll={checkScrollEnd}
          onFocusCapture={onFieldFocus}
        >
          {loadError ? (
            <p className="mb-4 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-fluid-xs text-amber-800">
              최신 안내를 불러오지 못해 기본 안내를 표시합니다.
            </p>
          ) : null}
          {loading ? (
            <p className="text-center text-fluid-sm text-gray-500">불러오는 중…</p>
          ) : (
            <>
              <OrderFormPartnerConsentBlock
                agreeMode={!isViewMode}
                checked={partnerChecked}
                onToggle={setPartnerChecked}
              />
              <div className="mt-8">
                {isViewMode ? (
                  <div className="space-y-8">
                    {sections.map((section, i) => (
                      <section key={i}>
                        <h2 className="mb-3 border-b border-gray-200 pb-2 text-sm font-semibold whitespace-pre-line text-gray-900">
                          {section.title}
                        </h2>
                        <ul className="space-y-3">
                          {section.items.map((item, j) => (
                            <li key={j} className="flex gap-2.5 text-sm leading-relaxed text-gray-600">
                              <span className="shrink-0 text-gray-400">•</span>
                              <span>{item}</span>
                            </li>
                          ))}
                        </ul>
                      </section>
                    ))}
                  </div>
                ) : (
                  <OrderFormGuideSections
                    sections={sections}
                    agreeMode
                    checkedByIndex={sectionChecked}
                    onToggle={(index, next) => {
                      setSectionChecked((prev) => {
                        const copy = prev.length === sections.length ? [...prev] : sections.map(() => false);
                        copy[index] = next;
                        return copy;
                      });
                    }}
                  />
                )}
              </div>
              <div className="mt-8 rounded-lg border-2 border-amber-300 bg-amber-50 px-4 py-3.5 text-fluid-sm leading-relaxed shadow-sm">
                <p className="font-bold text-amber-950">
                  <span className="text-red-700">전화번호·주소·청소날짜·시작시간</span>
                  이 정확히 기재되셨나요?
                </p>
                <p className="mt-2.5 font-medium text-amber-950">
                  상담사와의 통화 내용에{' '}
                  <span className="font-bold text-red-700">특이사항</span>이 있는 경우 꼭 적어주세요.
                </p>
                <p className="mt-2 font-bold text-red-800">기재 누락 시 본사에서 책임지지 않습니다.</p>
                {!isViewMode ? (
                  <OrderFormGuideSectionCheck
                    id="order-guide-accuracy"
                    title="연락처·주소·일정·특이사항 확인"
                    checked={accuracyChecked}
                    onChange={setAccuracyChecked}
                  />
                ) : null}
              </div>
              <p className="mt-6 text-center text-fluid-xs text-gray-500">
                문의사항은 예약 번호로 연락 부탁드립니다.
              </p>
              {isViewMode ? (
                <OrderFormGuideSignatureBlock
                  viewOnly
                  disabled
                  typedName={typedName}
                  agreedAt={consents?.guideTerms?.agreedAt}
                  existingUrl={consents?.guideTerms?.signatureUrl}
                  onSigned={() => undefined}
                />
              ) : (
                <OrderFormGuideSignatureBlock
                  disabled={!canSign}
                  missingCount={missingIds.length}
                  onLockedPress={goToMissing}
                  onSigned={({ signaturePng, typedName: signedName }) => {
                    setPendingSign({ signaturePng, typedName: signedName });
                  }}
                />
              )}
              <div className="h-px w-full" aria-hidden />
            </>
          )}
        </div>

        <div className="shrink-0 space-y-2 border-t border-gray-100 bg-gray-50/90 px-4 py-3 sm:px-6">
          {isViewMode ? (
            <button
              type="button"
              onClick={onClose}
              className="w-full rounded-lg border border-gray-300 bg-white px-4 py-2.5 text-fluid-sm font-medium text-gray-800 shadow-sm transition hover:bg-gray-50"
            >
              닫기
            </button>
          ) : (
            <p className="text-center text-fluid-2xs leading-snug text-gray-500">
              {canSign
                ? '성함을 직접 적은 뒤 아래에 서명하고 「서명으로 동의」를 눌러 주세요.'
                : missingIds.length > 0
                  ? `필수 항목 ${missingIds.length}개를 더 체크하면 서명할 수 있습니다.`
                  : '맨 아래까지 내려 성함과 서명을 남겨 주세요.'}
            </p>
          )}
        </div>
      </div>
      <OrderFormGuideSignConfirmDialog
        open={pendingSign != null}
        onConfirm={confirmPendingSign}
        onReview={reviewGuideAgain}
      />
    </div>,
    document.body
  );
}
