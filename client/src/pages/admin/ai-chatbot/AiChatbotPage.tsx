import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { getToken } from '../../../stores/auth';
import { toast, confirmDialog } from '../../../components/ui/Toast';
import { Button } from '../../../components/ui/Button';
import { SegmentedControl } from '../../../components/ui/SegmentedControl';
import { PageTitleWithFavorite } from '../../../components/layout/NavFavoritePageTitle';
import { fetchMyOperatingCompanies, type MyOperatingCompanyItem } from '../../../api/operatingCompanies';
import { applyAiBotChanges, fetchAiBotStaffView, fetchAiChatbotDocs, fetchAiChatbotSettings, saveAiChatbotSettings, type AiChatbotDocSummary } from '../../../api/aiChatbot';
import { AiBotStaffViewModal } from './AiBotStaffView';
import { AiBotWorkLog } from './AiBotEvents';
import { AiBotRuleSuggest } from './AiBotRuleSuggest';
import { AI_CHATBOT_DEFAULT_MODEL, aiChatbotActiveStage, aiChatbotBrandFor, aiChatbotPlanForDate, aiChatbotSaveBrandFollowing, type AiChatbotBrandSettings, type AiChatbotChange, type AiChatbotSettings } from '@shared/aiChatbot';
import { KnowledgeTab } from './AiChatbotKnowledge';
import { AiBotDashboard } from './AiBotDashboard';
import { AiBotSchedule } from './AiBotSchedule';
import { AiBotRules } from './AiBotRules';
import { AiBotCompare } from './AiBotCompare';
import { AiBotControl } from './AiBotControl';
import { AiBotCollect } from './AiBotCollect';
import { useAiBotRunner } from './useAiBotRunner';
import { useAiBotMisoRunner } from './useAiBotMisoRunner';
import { useAiBotPassiveSync } from './useAiBotPassiveSync';
import { AiBotTeach } from './AiBotTeach';
import { AiBotLearned } from './AiBotLearned';
import { AiBotHistory } from './AiBotHistory';
import { AiBotPractice } from './AiBotPractice';
import { CARD, todayYmdKst, type AiBotCtx } from './aiBotShared';
import { AiBotFollowBar } from './AiBotFollow';

type View = 'dashboard' | 'control' | 'collect' | 'schedule' | 'knowledge' | 'rules' | 'learned' | 'compare' | 'practice' | 'logs' | 'worklog' | 'results';
const NAV: { group: string; items: { view: View; label: string; soon?: string }[] }[] = [
  {
    group: '운영',
    items: [
      { view: 'dashboard', label: '대시보드' },
      { view: 'control', label: '관제' },
      { view: 'collect', label: '수집 설정' },
      { view: 'schedule', label: '근무 일정' },
    ],
  },
  {
    group: '배우기',
    items: [
      { view: 'knowledge', label: '학습 자료' },
      { view: 'rules', label: '응대 규칙' },
      { view: 'learned', label: '학습 내용' },
    ],
  },
  {
    group: '시험',
    items: [
      { view: 'compare', label: '모델 비교' },
      { view: 'practice', label: '연습 대화' },
    ],
  },
  {
    group: '분석',
    items: [
      { view: 'logs', label: '대화 기록' },
      { view: 'worklog', label: '작업 기록' },
      { view: 'results', label: '성과', soon: '문의 수·예약으로 이어진 비율을 봐요. 봇이 일하기 시작하면 쌓여요.' },
    ],
  },
];
const VIEWS = NAV.flatMap((g) => g.items);
const BRAND_KEY = 'cb_aibot_brand';

/**
 * AI 상담봇 「청소비서」 — 관리자 전용 모듈.
 * 왼쪽 메뉴(운영·배우기·시험·분석) + 화면. 복잡한 설정은 카드의 「설정」 버튼 → 팝업.
 */
export function AiChatbotPage() {
  const [params, setParams] = useSearchParams();
  const legacy = params.get('tab');
  const view = (VIEWS.find((v) => v.view === ((params.get('view') === 'drafts' ? 'control' : params.get('view')) ?? (legacy === 'knowledge' ? 'knowledge' : legacy === 'settings' ? 'rules' : '')))?.view ?? 'dashboard') as View;
  const go = useCallback((v: View) => setParams({ view: v }, { replace: true }), [setParams]);

  const [docs, setDocs] = useState<AiChatbotDocSummary[]>([]);
  const [totalChars, setTotalChars] = useState(0);
  const [canEdit, setCanEdit] = useState(false);
  const [canWork, setCanWork] = useState(false);
  // 마케터에게 숨길 화면 · CRM 알림(관리자가 정한다)
  const [staffView, setStaffView] = useState<{ hide: string[]; crm: boolean }>({ hide: [], crm: true });
  const [staffViewOpen, setStaffViewOpen] = useState(false);
  const [settings, setSettings] = useState<AiChatbotSettings>({ brands: {}, paused: false, model: AI_CHATBOT_DEFAULT_MODEL });
  const [brands, setBrands] = useState<MyOperatingCompanyItem[]>([]);
  const [brandId, setBrandId] = useState('');
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [pendingDrafts, setPendingDrafts] = useState(0);

  const reloadDocs = useCallback(async () => {
    const t = getToken();
    if (!t) return;
    const r = await fetchAiChatbotDocs(t);
    setDocs(r.items);
    setTotalChars(r.totalChars);
  }, []);

  useEffect(() => {
    const t = getToken();
    if (!t) return;
    let alive = true;
    Promise.all([fetchAiChatbotDocs(t), fetchAiChatbotSettings(t), fetchMyOperatingCompanies(t).catch(() => ({ items: [] }))])
      .then(([d, s, b]) => {
        if (!alive) return;
        const active = (b.items as MyOperatingCompanyItem[]).filter((x) => x.isActive);
        setDocs(d.items);
        setTotalChars(d.totalChars);
        setCanEdit(d.canEdit && s.canEdit);
        setCanWork(s.canWork);
        setSettings(s.settings);
        setBrands(active);
        // 마지막에 보던 브랜드를 다시 연다(이 PC에서만 기억)
        let remembered = '';
        try {
          remembered = window.localStorage.getItem(BRAND_KEY) ?? '';
        } catch {
          /* 저장소를 못 쓰면 첫 브랜드로 */
        }
        setBrandId((cur) => cur || (active.some((x) => x.operatingCompanyId === remembered) ? remembered : active[0]?.operatingCompanyId) || '');
      })
      .catch((e) => alive && setLoadError(e instanceof Error ? e.message : '불러오지 못했어요.'))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, []);

  const save = useCallback(async (next: AiChatbotSettings, doneMessage?: string, learn?: { source: string; instruction?: string }): Promise<boolean> => {
    const t = getToken();
    if (!t) return false;
    try {
      const saved = await saveAiChatbotSettings(t, next, learn);
      setSettings(saved);
      toast.success(doneMessage ?? '저장했어요.');
      return true;
    } catch (e) {
      toast.error(e instanceof Error ? e.message : '저장하지 못했어요.');
      return false;
    }
  }, []);

  // 다른 컴퓨터·다른 창에서 설정을 바꾸면 바로 다시 읽는다 — 옛 설정을 들고 있다가 덮어쓰지 않게
  useEffect(() => {
    const readStaff = () => {
      const t = getToken();
      if (!t) return;
      void fetchAiBotStaffView(t)
        .then((v) => setStaffView({ hide: v.hide, crm: v.crm }))
        .catch(() => undefined);
    };
    readStaff();
    const onChanged = () => {
      const t = getToken();
      if (!t) return;
      void fetchAiChatbotSettings(t)
        .then((s) => setSettings(s.settings))
        .catch(() => undefined);
      readStaff();
    };
    window.addEventListener('cb-aibot-settings', onChanged);
    return () => window.removeEventListener('cb-aibot-settings', onChanged);
  }, []);

  // 다른 브랜드 설정을 따라가면 그 설정이 보이고, 고치면 공통 설정에 저장된다
  const brand = aiChatbotBrandFor(settings, brandId);
  // 봇 돌리기는 메뉴 전체에서 살아 있다 — 다른 화면(근무 일정·응대 규칙 등)을 봐도 멈추지 않는다
  const soomgoRunner = useAiBotRunner(brandId, settings, brands.find((b) => b.operatingCompanyId === brandId)?.displayName ?? null);
  // 봇이 사람을 부르면(로그인 풀림 등) 관제를 보고 있는 화면에 바로 띄운다
  useEffect(() => {
    let last = '';
    let lastAt = 0;
    const onAlert = (e: Event) => {
      const d = (e as CustomEvent<{ title?: string; body?: string }>).detail ?? {};
      const text = [d.title, d.body].filter(Boolean).join(' — ');
      if (!text || (text === last && Date.now() - lastAt < 10_000)) return;
      last = text;
      lastAt = Date.now();
      toast.error(text);
    };
    window.addEventListener('cb-aibot-alert', onAlert);
    return () => window.removeEventListener('cb-aibot-alert', onAlert);
  }, []);
  // 미소 채널을 켠 브랜드면 미소 창도 같이 본다(같은 켜짐/꺼짐)
  const { misoLog } = useAiBotMisoRunner(brandId, settings, soomgoRunner.running);
  const runner = useMemo(() => ({ ...soomgoRunner, misoLog }), [soomgoRunner, misoLog]);
  // 상담사가 숨고 창에서 열어 둔 방의 대화도 관제로 올린다(읽기만)
  useAiBotPassiveSync();
  const brandName = brands.find((b) => b.operatingCompanyId === brandId)?.displayName ?? '브랜드';
  const ctx: AiBotCtx = useMemo(
    () => ({
      settings,
      brandId,
      brandName,
      brand,
      canEdit,
      canWork: canWork || canEdit,
      brandNames: Object.fromEntries(brands.map((b) => [b.operatingCompanyId, b.displayName || b.name])),
      applyChanges: async (changes: AiChatbotChange[], doneMessage?: string, learn?: { source: string; instruction?: string }, moreBrandIds?: string[]) => {
        const t = getToken();
        if (!t) return false;
        try {
          setSettings(await applyAiBotChanges(t, brandId, changes, learn, moreBrandIds));
          toast.success(doneMessage ?? '적용했어요.');
          return true;
        } catch (e) {
          toast.error(e instanceof Error ? e.message : '적용하지 못했어요.');
          return false;
        }
      },
      saveBrand: (next: AiChatbotBrandSettings, doneMessage?: string, learn?: { source: string; instruction?: string }) => save(aiChatbotSaveBrandFollowing(settings, brandId, next), doneMessage, learn),
      saveForms: (byBrand: Record<string, AiChatbotBrandSettings['forms']>, doneMessage?: string) => {
        // 서식은 브랜드마다 따로(따라가기를 켜도 각자) — 고른 브랜드들의 서식만 바꿔 저장
        const nextBrands = { ...settings.brands };
        for (const [id, forms] of Object.entries(byBrand)) nextBrands[id] = { ...(settings.brands[id] ?? aiChatbotBrandFor(settings, id)), forms };
        return save({ ...settings, brands: nextBrands }, doneMessage);
      },
      saveModel: (model: string) => save({ ...settings, model }, `이제 ${model} 이(가) 답을 써요.`),
    }),
    [settings, brandId, brandName, brand, canEdit, canWork, save, brands],
  );

  const togglePause = async () => {
    if (!settings.paused) {
      const ok = await confirmDialog({
        title: '봇을 모두 멈출까요?',
        body: '모든 브랜드에서 봇이 답을 쓰지 않아요. 다시 켤 때까지 그대로예요.',
        confirmLabel: '모두 멈추기',
        danger: true,
      });
      if (!ok) return;
    }
    await save({ ...settings, paused: !settings.paused }, settings.paused ? '다시 켰어요.' : '봇을 모두 멈췄어요.');
  };

  const active = brandId ? aiChatbotActiveStage(settings, brandId) : null;
  const todayPlan = aiChatbotPlanForDate(brand, todayYmdKst()).plan;
  const status = settings.paused
    ? { dot: 'bg-rose-500', text: '모두 멈춤', cls: 'text-rose-700' }
    : brand.stage === 'off'
      ? { dot: 'bg-slate-400', text: '꺼져 있어요', cls: 'text-slate-600' }
      : active
        ? { dot: 'bg-emerald-500', text: `지금 근무 시간 · ${todayPlan.to} 까지`, cls: 'text-emerald-700' }
        : { dot: 'bg-slate-400', text: '지금은 쉬는 시간', cls: 'text-slate-600' };
  // 마케터에게는 관리자가 켠 화면만 보인다(관리자는 모두)
  const nav = canEdit ? NAV : NAV.map((g) => ({ ...g, items: g.items.filter((it) => !staffView.hide.includes(it.view)) })).filter((g) => g.items.length);
  const shownViews = nav.flatMap((g) => g.items);
  const blocked = !loading && !canEdit && !shownViews.some((v) => v.view === view);
  const current = VIEWS.find((v) => v.view === view)!;
  useEffect(() => {
    if (blocked && shownViews[0]) go(shownViews[0].view);
  }, [blocked, shownViews, go]);

  return (
    <div className="flex min-w-0 w-full flex-col gap-4 lg:flex-row lg:items-start">
      <nav aria-label="AI 상담봇 메뉴" className={`${CARD} shrink-0 p-3 lg:sticky lg:top-4 lg:w-[208px]`}>
        <div className="flex items-center gap-2.5 px-2 pb-3">
          <span aria-hidden className="inline-flex size-8 items-center justify-center rounded-xl bg-slate-900 text-fluid-xs font-bold text-white">
            AI
          </span>
          <span className="flex min-w-0 flex-col">
            <span className="text-fluid-sm font-bold text-slate-900">AI 상담봇</span>
            <span className="text-fluid-2xs text-slate-500">고객 채팅 응대</span>
          </span>
        </div>
        <div className="flex gap-4 overflow-x-auto lg:flex-col lg:gap-4">
          {nav.map((g) => (
            <div key={g.group} className="flex shrink-0 flex-col gap-0.5">
              <span className="px-2.5 pb-1 text-fluid-2xs text-slate-500">{g.group}</span>
              {g.items.map((it) => (
                <button
                  key={it.view}
                  type="button"
                  aria-current={view === it.view ? 'page' : undefined}
                  onClick={() => go(it.view)}
                  className={`flex items-center justify-between gap-2 whitespace-nowrap rounded-lg px-2.5 py-2 text-left text-fluid-sm ${
                    view === it.view ? 'bg-track font-bold text-slate-900' : 'text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  {it.label}
                  {it.soon ? <span className="text-fluid-2xs font-normal text-slate-400">준비 중</span> : null}
                  {it.view === 'control' && pendingDrafts > 0 ? <span className="rounded-full bg-amber-100 px-1.5 text-fluid-2xs font-bold tabular-nums text-amber-900">{pendingDrafts}</span> : null}
                </button>
              ))}
            </div>
          ))}
        </div>
        {canEdit ? (
          <div className="mt-3 border-t border-slate-200 pt-3">
            <button type="button" onClick={() => setStaffViewOpen(true)} className="w-full rounded-lg px-2.5 py-2 text-left text-fluid-xs text-slate-600 hover:bg-slate-50">
              마케터 화면 설정
              <span className="block text-fluid-2xs text-slate-400">{staffView.hide.length ? `${VIEWS.length - staffView.hide.length}개 화면 보임` : '모든 화면 보임'} · CRM 알림 {staffView.crm ? '켜짐' : '꺼짐'}</span>
            </button>
          </div>
        ) : null}
      </nav>

      <div className="flex min-w-0 flex-1 flex-col gap-4 lg:max-w-[1120px]">
        <header className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <PageTitleWithFavorite label="AI 상담봇">
            <h1 className="text-fluid-xl font-bold text-slate-900">{current.label}</h1>
          </PageTitleWithFavorite>
          {!loading && !loadError ? (
            <span className={`inline-flex items-center gap-1.5 text-fluid-xs ${status.cls}`}>
              <span aria-hidden className={`size-2 rounded-full ${status.dot}`} />
              {status.text}
            </span>
          ) : null}
          <span className="flex-1" />
          {brands.length > 1 ? (
            <SegmentedControl ariaLabel="브랜드" value={brandId}
              onChange={(id) => {
                setBrandId(id);
                try {
                  window.localStorage.setItem(BRAND_KEY, id);
                } catch {
                  /* 기억 못 해도 그대로 쓴다 */
                }
              }} options={brands.map((b) => ({ value: b.operatingCompanyId, label: b.displayName || b.name }))} />
          ) : null}
          {canEdit ? (
            <Button variant={settings.paused ? 'primary' : 'danger'} onClick={togglePause}>
              {settings.paused ? '다시 켜기' : '봇 모두 멈추기'}
            </Button>
          ) : null}
        </header>

        {!loading && !loadError && brandId && brands.length > 1 && ['dashboard', 'schedule', 'rules', 'learned'].includes(view) ? (
          <AiBotFollowBar
            settings={settings}
            brandId={brandId}
            brandName={brandName}
            brands={brands.map((b) => ({ id: b.operatingCompanyId, name: b.displayName || b.name }))}
            canEdit={canEdit}
            onSave={(next, msg) => save(next, msg)}
          />
        ) : null}

        {loadError ? (
          <p className="rounded-xl bg-rose-50 px-3 py-2 text-fluid-sm text-rose-700" role="alert">
            {loadError}
          </p>
        ) : loading ? (
          <p className="py-10 text-center text-fluid-sm text-slate-400">불러오는 중…</p>
        ) : !brandId ? (
          <p className={`${CARD} p-6 text-fluid-sm text-slate-600`}>영업 브랜드가 없어요. 관리자 전용 → 영업브랜드에서 먼저 만들어 주세요.</p>
        ) : blocked ? (
          <p className={`${CARD} p-6 text-fluid-sm text-slate-600`}>{shownViews.length ? '불러오는 중…' : '관리자가 마케터에게 보일 화면을 아직 켜지 않았어요.'}</p>
        ) : view === 'dashboard' ? (
          <AiBotDashboard ctx={ctx} docs={docs} totalChars={totalChars} onGo={(v) => go(v)} />
        ) : view === 'schedule' ? (
          <AiBotSchedule ctx={ctx} />
        ) : view === 'rules' ? (
          <AiBotRules ctx={ctx} />
        ) : view === 'learned' ? (
          <div className="flex flex-col gap-4">
            <AiBotRuleSuggest ctx={ctx} />
            <AiBotLearned ctx={ctx} />
          </div>
        ) : view === 'control' ? (
          <AiBotControl ctx={ctx} runner={runner} brands={brands.map((b) => ({ id: b.operatingCompanyId, name: b.displayName || b.name }))} onPending={setPendingDrafts} />
        ) : view === 'collect' ? (
          <AiBotCollect ctx={ctx} runner={runner} brands={brands.map((b) => ({ id: b.operatingCompanyId, name: b.displayName || b.name }))} />
        ) : view === 'logs' ? (
          <AiBotHistory ctx={ctx} />
        ) : view === 'worklog' ? (
          <AiBotWorkLog />
        ) : view === 'practice' ? (
          <AiBotPractice ctx={ctx} />
        ) : view === 'compare' ? (
          <AiBotCompare ctx={ctx} />
        ) : view === 'knowledge' ? (
          <div className={`${CARD} p-5`}>
            <KnowledgeTab docs={docs} totalChars={totalChars} canEdit={canEdit} onChanged={reloadDocs} />
          </div>
        ) : (
          <div className={`${CARD} flex flex-col gap-2 p-6`}>
            <p className="text-fluid-base font-bold text-slate-900">아직 준비 중이에요</p>
            <p className="text-fluid-sm leading-relaxed text-slate-600">{current.soon}</p>
          </div>
        )}
      </div>
      {canEdit && brandId && !loading && !loadError ? <AiBotTeach ctx={ctx} /> : null}
      {staffViewOpen ? <AiBotStaffViewModal groups={NAV} hide={staffView.hide} crm={staffView.crm} onClose={() => setStaffViewOpen(false)} onSaved={setStaffView} /> : null}
    </div>
  );
}
