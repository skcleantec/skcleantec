import { useState } from 'react';
import { Link } from 'react-router-dom';
import { moduleUpsellDescription } from '@shared/tenantFeatureModules';
import type { ModuleVisibility } from '@shared/tenantModuleVisibility';
import { moduleIdForTenantNavPath, tenantNavPathVisibility } from '@shared/tenantNavFeatureCatalog';
import { TENANT_PLAN_MONTHLY_PRICE_KRW } from '@shared/tenantPlanCatalog';
import { openHelpCenterWindow } from '../../utils/openHelpCenterWindow';
import { EasyDialog } from './easyJobActions';
import { useEasySession } from './easySession';
import { EasyButton, easyBtn, EasyIcon, won } from './easyUi';

/** 메뉴 하나하나가 무엇인지 한 줄. 여기 없으면 기능 설명을 그대로 쓴다. */
const WHAT: Record<string, string> = {
  '/admin/inquiries/receipts/cashbill': '전화번호만 넣으면 현금영수증을 바로 끊어요.',
  '/admin/inquiries/receipts/taxinvoice': '사업자번호와 금액만 넣으면 세금계산서를 보내요.',
  '/admin/team-leaders/cashbill': '영수증을 끊으려면 처음 한 번 연결해요.',
  '/admin/team-leaders/alimtalk': '발주서와 예약 안내를 고객 카톡으로 보내요.',
  '/admin/team-leaders/pg-onboarding': '고객에게 카드로 결제받을 수 있어요.',
  '/admin/inquiries/cs': '고객 불만과 재방문을 모아서 관리해요.',
  '/admin/inquiries/leads': '홈페이지로 들어온 문의를 모아 봐요.',
  '/admin/inquiries/deposits': '통장에 들어온 돈을 예약과 맞춰 줘요.',
  '/admin/team-leaders/external-companies': '일을 넘기거나 받는 업체를 등록해요.',
  '/admin/team-leaders/external-settlement': '다른 업체와 주고받을 돈을 계산해요.',
  '/admin/team-leaders/tenant-partners': '다른 업체와 예약을 주고받아요.',
  '/admin/team-leaders/tenant-partner-settlement': '예약을 주고받은 업체와 정산해요.',
  '/admin/team-leaders/e-contracts': '휴대폰으로 계약서에 서명받아요.',
  '/admin/team-leaders/payroll': '직원 급여를 한 달씩 계산해요.',
  '/admin/team-leaders/leader-stats': '팀장별로 일한 집과 매출을 봐요.',
  '/admin/team-leaders/inspection-template': '청소 뒤 확인할 목록을 만들어요.',
};

/** 잠긴 메뉴 판정과 안내 팝업. 판정은 전체 화면 메뉴와 같은 규칙 하나만 쓴다. */
export function useEasyLock() {
  const { plan, features } = useEasySession();
  const [opened, setOpened] = useState<{ path: string; label: string } | null>(null);
  const stateOf = (path: string): ModuleVisibility => tenantNavPathVisibility(path.split('?')[0]!, plan, features);
  const close = () => setOpened(null);

  let dialog = null;
  if (opened) {
    const vis = stateOf(opened.path);
    const mod = moduleIdForTenantNavPath(opened.path);
    const what = WHAT[opened.path] ?? (mod ? moduleUpsellDescription(mod) : '');
    const price = vis.requiredPlanId ? TENANT_PLAN_MONTHLY_PRICE_KRW[vis.requiredPlanId] : null;
    dialog = (
      <EasyDialog title={opened.label} onClose={close}>
        <div className="flex items-center gap-3.5">
          <span className="flex h-[54px] w-[54px] shrink-0 items-center justify-center rounded-2xl border-2 border-easy-navy bg-easy-pick2">
            <EasyIcon name="lock" className="h-7 w-7" bold />
          </span>
          <p className="text-fluid-base font-bold">
            {vis.requiredPlanLabel ? (
              <>
                {vis.requiredPlanLabel}부터
                <br />쓸 수 있어요
              </>
            ) : (
              '따로 신청하는 기능이에요'
            )}
          </p>
        </div>
        <p className="pt-3.5 text-fluid-sm">{what}</p>
        {price ? <p className="pt-0.5 text-fluid-xs text-easy-sub">월 {won(price)}, 부가세 별도</p> : null}
        {vis.requiredPlanId ? (
          <Link to={`/admin/easy/plan?pick=${vis.requiredPlanId}`} className={easyBtn('primary', 'lg', 'mt-4 w-full')} onClick={close}>
            요금제 바꾸기
          </Link>
        ) : (
          <EasyButton size="lg" className="mt-4 w-full" onClick={() => openHelpCenterWindow()}>
            고객센터에 문의하기
          </EasyButton>
        )}
        <button type="button" className="-mb-2 mt-2.5 h-11 w-full text-fluid-sm font-bold text-easy-sub" onClick={close}>
          나중에 할게요
        </button>
      </EasyDialog>
    );
  }
  return { stateOf, open: (path: string, label: string) => setOpened({ path, label }), dialog };
}
