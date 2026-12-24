import { useSearchParams } from 'react-router-dom';
import { TeamHouseholdLedgerPage } from './TeamHouseholdLedgerPage';
import { TeamCardPaymentHistory } from '../../components/team/card-payment/TeamCardPaymentHistory';
import { getTeamToken } from '../../stores/teamAuth';

type LedgerTab = 'ledger' | 'card';

/** 팀장 가계부 — 「가계부」·「카드결제」 하위 탭 */
export function TeamHouseholdLedgerTabsPage() {
  const token = getTeamToken();
  const [sp, setSp] = useSearchParams();
  const tab: LedgerTab = sp.get('tab') === 'card' ? 'card' : 'ledger';

  const setTab = (next: LedgerTab) =>
    setSp(
      (prev) => {
        const n = new URLSearchParams(prev);
        if (next === 'card') n.set('tab', 'card');
        else n.delete('tab');
        return n;
      },
      { replace: true },
    );

  const tabCls = (active: boolean) =>
    `min-h-9 flex-1 rounded-md px-3 text-fluid-xs font-semibold transition-colors sm:flex-none sm:px-5 ${
      active ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-50'
    }`;

  return (
    <div className="flex min-w-0 w-full flex-col gap-2 sm:gap-3">
      <div
        className="flex w-full gap-1 rounded-lg border border-slate-200 bg-white p-1 sm:w-auto sm:self-start"
        role="tablist"
        aria-label="가계부 보기"
      >
        <button type="button" role="tab" aria-selected={tab === 'ledger'} className={tabCls(tab === 'ledger')} onClick={() => setTab('ledger')}>
          가계부
        </button>
        <button type="button" role="tab" aria-selected={tab === 'card'} className={tabCls(tab === 'card')} onClick={() => setTab('card')}>
          카드결제
        </button>
      </div>
      {tab === 'card' ? token ? <TeamCardPaymentHistory token={token} /> : null : <TeamHouseholdLedgerPage />}
    </div>
  );
}
