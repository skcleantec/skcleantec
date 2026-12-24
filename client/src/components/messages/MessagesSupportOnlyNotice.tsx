import { Link } from 'react-router-dom';
import { getModuleVisibility } from '@shared/tenantModuleVisibility';
import { useTenantCapabilities } from '../../hooks/useTenantCapabilities';

/** 메시지가 잠긴 플랜 — 대화 목록에서 「청소비서 운영팀」 아래에 두는 안내 */
export function MessagesSupportOnlyNotice() {
  const { features, plan } = useTenantCapabilities();
  const planLabel =
    (features && plan ? getModuleVisibility('core_messages', plan, features).requiredPlanLabel : null) ?? 'Standard';

  return (
    <div className="m-3 rounded-xl bg-field p-3">
      <p className="text-fluid-xs font-semibold text-slate-700">팀장·직원과의 메시지</p>
      <p className="mt-1 text-fluid-2xs text-slate-500">{planLabel}부터 사용할 수 있습니다.</p>
      <Link
        to="/admin/subscription"
        className="mt-2 inline-block rounded-lg text-fluid-2xs font-semibold text-blue-600 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-300"
      >
        업그레이드 보기
      </Link>
    </div>
  );
}
