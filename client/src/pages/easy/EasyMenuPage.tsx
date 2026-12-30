import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import type { AdminSideNavItem } from '../../components/layout/AdminSectionSideNav';
import { ADMIN_INQUIRIES_NAV_ITEMS } from '../../constants/adminInquiriesNav';
import { ADMIN_TEAM_LEADERS_NAV_ITEMS } from '../../constants/adminTeamLeadersNav';
import { isSoloOperatorTenant } from '@shared/soloOperator';
import { useEasyLock } from './easyLock';
import { useEasySession } from './easySession';
import { EasyIcon } from './easyUi';

type Item = { to: string; label: string };
type Group = { title: string; items: Item[] };

/** 묶음이 없는 메뉴는 첫 묶음으로 모은다 */
function toGroups(items: AdminSideNavItem[], looseTitle: string): Group[] {
  const loose: Item[] = [];
  const groups: Group[] = [];
  for (const it of items) {
    if (it.type === 'link') loose.push({ to: it.to, label: it.label });
    else groups.push({ title: it.label, items: it.children.map((c) => ({ to: c.to, label: c.label })) });
  }
  return loose.length ? [{ title: looseTitle, items: loose }, ...groups] : groups;
}

const TABS = [
  { title: '서비스접수', groups: toGroups(ADMIN_INQUIRIES_NAV_ITEMS, '접수') },
  { title: '관리자 전용', groups: toGroups(ADMIN_TEAM_LEADERS_NAV_ITEMS, '관리') },
];
const LEDGER = '/admin/team-leaders/household-ledger';

export function EasyMenuPage() {
  const navigate = useNavigate();
  const { features } = useEasySession();
  const [tab, setTab] = useState(0);
  const lock = useEasyLock();
  // 혼자 일하는 업체에는 팀장 가계부 대신 본인 가계부가 있다
  const solo = features != null && isSoloOperatorTenant(features);
  const own = (it: Item): Item => (solo && it.to === LEDGER ? { to: '/admin/my-ledger', label: '내 가계부' } : it);
  const tile = 'easy-tap flex h-14 min-w-0 items-center gap-1.5 rounded-xl px-3 text-left text-fluid-xs font-bold leading-tight';
  return (
    <>
      <header className="easy-band easy-band-line easy-stick px-1 pb-3.5 pt-3">
        <div className="flex items-center justify-between pr-1">
          <h1 className="easy-display easy-sign easy-sign-menu">전체 메뉴</h1>
          <button type="button" aria-label="메뉴 닫기" onClick={() => navigate('/admin/easy')} className="easy-tap easy-block-sm flex h-12 w-12 items-center justify-center rounded-xl border-2 border-easy-navy bg-white">
            <EasyIcon name="close" className="h-6 w-6" bold />
          </button>
        </div>
        <div className="flex gap-2.5 pr-1 pt-3.5 lg:max-w-[400px]">
          {TABS.map((t, i) => (
            <button
              key={t.title}
              type="button"
              aria-pressed={tab === i}
              onClick={() => setTab(i)}
              className={`easy-tap h-12 min-w-0 flex-1 rounded-xl border-2 border-easy-navy text-fluid-xs font-bold ${tab === i ? 'easy-block-sm bg-easy-pick' : 'bg-white'}`}
            >
              {t.title} {t.groups.reduce((n, g) => n + g.items.length, 0)}
            </button>
          ))}
        </div>
      </header>
      <div className="easy-tail space-y-5 pt-4">
        <Link to="/admin/easy/settings" className="easy-tap flex h-[52px] items-center gap-2.5 rounded-xl bg-easy-pick2 px-3.5 text-fluid-sm font-bold lg:max-w-[400px]">
          <EasyIcon name="gear" className="h-[22px] w-[22px]" bold />
          <span className="flex-1">간편 화면 설정</span>
          <EasyIcon name="next" className="h-5 w-5" />
        </Link>
        {TABS[tab]!.groups.map((g) => (
          <section key={g.title}>
            <h2 className="px-0.5 pb-2 text-fluid-sm font-bold">{g.title}</h2>
            <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
              {g.items.map(own).map((it) => {
                const vis = lock.stateOf(it.to);
                if (vis.state === 'enabled')
                  return (
                    <Link key={it.to} to={it.to} className={`${tile} border-2 border-easy-navy bg-white`}>
                      {it.label}
                    </Link>
                  );
                const from = vis.requiredPlanLabel ? `${vis.requiredPlanLabel}부터` : '따로 신청';
                return (
                  <button key={it.to} type="button" aria-label={`${it.label}, ${from}`} onClick={() => lock.open(it.to, it.label)} className={`${tile} bg-easy-off text-easy-sub`}>
                    <span className="min-w-0 flex-1">
                      {it.label}
                      <span className="easy-tile-text block font-medium">{from}</span>
                    </span>
                    <EasyIcon name="lock" className="h-[18px] w-[18px]" />
                  </button>
                );
              })}
            </div>
          </section>
        ))}
      </div>
      {lock.dialog}
    </>
  );
}
