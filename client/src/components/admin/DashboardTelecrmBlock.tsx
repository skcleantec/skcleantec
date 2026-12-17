import { useCallback, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAdminStaffSession } from '../../hooks/useAdminStaffSession';
import { getToken } from '../../stores/auth';
import { openTelecrmWindow } from '../../utils/openTelecrmWindow';
import { DashboardTopCard } from './dashboard/DashboardTopCard';
import { TELECRM_APP_INSTALL_PATH } from '../../api/telecrmAppManifest';
import type { DashboardAuxBlockVariant } from './dashboard/DashboardPageSections';
import { useTenantCapabilities } from '../../hooks/useTenantCapabilities';
import { canAccessTelecrm } from '../../utils/telecrmDashboardAccess';
import { TelecrmAccessModal } from './TelecrmAccessModal';
import type { TelecrmAccessDenyReason } from '@shared/telecrmTenantPolicy';

const CRM_SETTINGS_PATH = '/admin/crm/settings/quote-learning';

function TelecrmPhoneIcon({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d="M22 16.92v3a2 2 0 01-2.18 2 19.79 19.79 0 01-8.63-3.07 19.5 19.5 0 01-6-6 19.79 19.79 0 01-3.07-8.67A2 2 0 014.11 2h3a2 2 0 012 1.72 12.84 12.84 0 00.7 2.81 2 2 0 01-.45 2.11L8.09 9.91a16 16 0 006 6l1.27-1.27a2 2 0 012.11-.45 12.84 12.84 0 002.81.7A2 2 0 0122 16.92z" />
    </svg>
  );
}

export function DashboardTelecrmBlock({ variant = 'card' }: { variant?: DashboardAuxBlockVariant }) {
  const token = getToken();
  const { telecrm } = useTenantCapabilities();
  const [openError, setOpenError] = useState<string | null>(null);
  const [accessModal, setAccessModal] = useState<TelecrmAccessDenyReason | null>(null);
  const { canCrmSettings } = useAdminStaffSession();
  /** 상단 메뉴에 있던 「CRM 설정」 — 텔레CRM 을 쓰는 업체에서 설정 권한이 있는 사람에게만 */
  const showCrmSettings = canCrmSettings && canAccessTelecrm(telecrm);

  const handleOpenTelecrm = useCallback(() => {
    setOpenError(null);
    if (!canAccessTelecrm(telecrm)) {
      setAccessModal(telecrm?.denyReason ?? 'not_licensed');
      return;
    }
    const ok = openTelecrmWindow();
    if (!ok) {
      setOpenError('팝업이 차단되었습니다. 브라우저에서 팝업을 허용한 뒤 다시 시도해 주세요.');
    }
  }, [telecrm]);

  if (!token) return null;

  const compactBtn =
    'shrink-0 rounded-lg px-2.5 py-1 text-[12px] font-semibold touch-manipulation whitespace-nowrap';

  const accessModalEl = (
    <TelecrmAccessModal
      open={accessModal != null}
      reason={accessModal ?? 'not_licensed'}
      onClose={() => setAccessModal(null)}
    />
  );

  if (variant === 'row') {
    return (
      <>
        <div className="flex min-w-0 items-center gap-2.5 px-3 py-2.5">
          <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-violet-500 to-indigo-600 text-white shadow-sm">
            <TelecrmPhoneIcon className="h-3.5 w-3.5" />
          </span>
          <div className="min-w-0 flex-1">
            <h2 className="truncate text-fluid-2xs font-semibold text-violet-950">텔레CRM</h2>
            {openError ? (
              <p className="truncate text-[12px] text-rose-700" role="alert">
                {openError}
              </p>
            ) : (
              <p className="truncate text-[12px] text-slate-500">숨고·미소 연동 · 한 창 상담·마케팅</p>
            )}
          </div>
          <button
            type="button"
            onClick={handleOpenTelecrm}
            className={`${compactBtn} bg-gradient-to-r from-violet-600 to-indigo-600 text-white hover:from-violet-700 hover:to-indigo-700`}
          >
            열기
          </button>
          <a
            href={TELECRM_APP_INSTALL_PATH}
            target="_blank"
            rel="noopener noreferrer"
            className={`${compactBtn} border border-violet-300 bg-white text-violet-800 hover:bg-violet-50`}
          >
            App
          </a>
          {showCrmSettings ? (
            <Link
              to={CRM_SETTINGS_PATH}
              className={`${compactBtn} border border-slate-300 bg-white text-slate-700 hover:bg-slate-50`}
            >
              설정
            </Link>
          ) : null}
        </div>
        {accessModalEl}
      </>
    );
  }

  return (
    <>
      <DashboardTopCard accent="violet">
        <div className="flex items-start gap-3">
          <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-violet-500 to-indigo-600 text-white shadow-md shadow-violet-200/80">
            <TelecrmPhoneIcon className="h-5 w-5" />
          </span>
          <div className="min-w-0 flex-1">
            <h2 className="text-base font-semibold text-violet-950">텔레CRM</h2>
            <p className="mt-1.5 flex-1 text-fluid-xs leading-relaxed text-slate-600">
              <span className="font-semibold text-violet-900">숨고·미소 연동</span>
              으로 문의가 한 창에 모입니다. 전화 상담·접수·스크립트·문자까지 —
              <span className="font-medium text-slate-800"> 초보 마케터도 쉽게 고객 마케팅</span>
              을 이어갈 수 있는 똑똑한 프로그램입니다.
            </p>
          </div>
        </div>

        <div className="mt-auto flex flex-wrap gap-2 pt-4">
          <button
            type="button"
            onClick={handleOpenTelecrm}
            className="rounded-xl bg-gradient-to-r from-violet-600 to-indigo-600 px-4 py-2 text-fluid-xs font-semibold text-white shadow-sm shadow-violet-200/60 hover:from-violet-700 hover:to-indigo-700"
          >
            텔레CRM 열기
          </button>
          {openError ? (
            <p className="w-full text-fluid-xs text-rose-700" role="alert">
              {openError}
            </p>
          ) : null}
          <a
            href={TELECRM_APP_INSTALL_PATH}
            target="_blank"
            rel="noopener noreferrer"
            className="rounded-xl border border-violet-300 bg-white/80 px-4 py-2 text-fluid-xs font-semibold text-violet-800 hover:bg-violet-50"
          >
            App 설치
          </a>
          {showCrmSettings ? (
            <Link
              to={CRM_SETTINGS_PATH}
              className="rounded-xl border border-slate-300 bg-white/80 px-4 py-2 text-fluid-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              CRM 설정
            </Link>
          ) : null}
        </div>
      </DashboardTopCard>
      {accessModalEl}
    </>
  );
}
