import { Button } from '../../ui/Button';
import { useIsLgUp } from '../../../hooks/useMediaQuery';
import { useTenantStartProgress } from '../../../hooks/useTenantStartProgress';
import { openHelpStartGuide } from '../../../utils/helpStartGuide';

/** 접수 목록이 비었을 때 — 업체에 접수가 아직 한 건도 없을 때만 「일반 등록」 안내를 덧붙인다 */
export function InquiryEmptyStartHint() {
  const isLgUp = useIsLgUp();
  const { loading, error, hasInquiry } = useTenantStartProgress({ inquiryOnly: true });
  if (loading || error || hasInquiry) return null;

  return (
    <>
      <p className="mt-2 text-fluid-xs text-slate-500">
        {isLgUp
          ? '전화나 메시지로 문의가 오면 오른쪽 위 「일반 등록」으로 넣어 보세요.'
          : '전화나 메시지로 문의가 오면 「일반 등록」으로 넣어 보세요.'}
      </p>
      <div className="mt-4">
        <Button variant="secondary" size={isLgUp ? 'md' : 'lg'} onClick={openHelpStartGuide}>
          처음이세요? 따라 해 보기
        </Button>
      </div>
    </>
  );
}
