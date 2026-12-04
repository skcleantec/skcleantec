import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { useCrmSessionKeepAlive } from '../../hooks/useCrmSessionKeepAlive';
import { useSearchParams } from 'react-router-dom';
import { useCrmWorkBrand } from '../../hooks/useCrmWorkBrand';
import { useMarketerPermissions } from '../../hooks/useMarketerPermissions';
import {
  fetchQuickQuoteKinds,
  QuickQuoteForbiddenError,
  type QuickQuoteKind,
} from '../../api/quickQuote';
import { getToken } from '../../stores/auth';
import { Button } from '../../components/ui/Button';
import { QuoteInstallHint } from '../../components/quick-quote/QuoteInstallHint';
import { QuoteTextTab } from '../../components/quick-quote/QuoteTextTab';
import { QuoteAreaTab } from '../../components/quick-quote/QuoteAreaTab';
import { QuoteAiTab } from '../../components/quick-quote/QuoteAiTab';
import { QuoteAddressTab } from '../../components/quick-quote/QuoteAddressTab';
import { QuoteMyPhrasesTab } from '../../components/quick-quote/QuoteMyPhrasesTab';
import { QuoteQuickPhrases } from '../../components/quick-quote/QuoteQuickPhrases';
import { QuotePhraseManager } from '../../components/quick-quote/QuotePhraseManager';
import { useQuotePwaHead } from '../../components/quick-quote/useQuotePwaHead';
import { QuoteDock, type QuoteDockTab } from '../../components/quick-quote/QuoteDock';
import {
  QuoteCustomerSearchInput,
  QuoteCustomerSearchResults,
} from '../../components/quick-quote/QuoteCustomerSearch';

type QuoteTab = 'quote' | 'phrases' | 'ai' | 'area' | 'address';

function dockOf(tab: QuoteTab): QuoteDockTab {
  return tab === 'area' ? 'address' : tab;
}

function readTab(raw: string | null): QuoteTab {
  if (raw === 'phrases' || raw === 'ai' || raw === 'area' || raw === 'address' || raw === 'quote') return raw;
  return 'quote';
}

export function QuoteHelperPage() {
  useQuotePwaHead();
  const [searchParams, setSearchParams] = useSearchParams();
  const tab = readTab(searchParams.get('tab'));
  const brand = useCrmWorkBrand();
  const permissions = useMarketerPermissions();
  const [kinds, setKinds] = useState<QuickQuoteKind[]>([]);
  const [kindId, setKindId] = useState('');
  const [loading, setLoading] = useState(true);
  const [blocked, setBlocked] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [manwon, setManwon] = useState('');
  const [pyeong, setPyeong] = useState('');
  const [phrasesOpen, setPhrasesOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [customerQuery, setCustomerQuery] = useState('');
  /** 청소비서 앱·휴대폰 화면 위에 겹쳐 열린 경우 */
  const embedded = typeof window !== 'undefined' && window.parent !== window;
  /** 마케터 앱 안(통화 상세 「견적·문구」 창)에서 열림 — 앱이 제목·내 문구 줄을 따로 보여 주므로 겹치는 부분은 숨김 */
  const inApp = searchParams.get('app') === '1';
  useCrmSessionKeepAlive();
  const headRef = useRef<HTMLDivElement>(null);
  const [headH, setHeadH] = useState(96);

  useLayoutEffect(() => {
    const el = headRef.current;
    if (!el) return;
    const sync = () => setHeadH(el.getBoundingClientRect().height);
    sync();
    const ro = new ResizeObserver(sync);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const setTab = (next: QuoteTab) => {
    setSearchParams((prev) => {
      const params = new URLSearchParams(prev);
      params.set('tab', next);
      return params;
    }, { replace: true }); // 탭 이동은 뒤로가기 기록에 쌓지 않는다(겹쳐 열린 창에서 앱 뒤로가기를 먹지 않게)
  };

  const load = useCallback(async () => {
    const token = getToken();
    const operatingCompanyId = brand.activeOperatingCompanyId;
    if (!token || !operatingCompanyId) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await fetchQuickQuoteKinds(token, operatingCompanyId);
      setKinds(res.kinds);
      setKindId((prev) => (res.kinds.some((k) => k.id === prev) ? prev : (res.kinds[0]?.id ?? '')));
      setBlocked(false);
    } catch (e) {
      if (e instanceof QuickQuoteForbiddenError) {
        setBlocked(true);
        setKinds([]);
      } else {
        setError(e instanceof Error ? e.message : '견적 문구를 불러오지 못했어요.');
      }
    } finally {
      setLoading(false);
    }
  }, [brand.activeOperatingCompanyId]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 1500);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const role = permissions.me?.role;
  const canUseCrm = role === 'ADMIN' || permissions.has('crm.view');
  const canEdit = permissions.has('crm.settings');

  useEffect(() => {
    if (brand.loading || permissions.loading) return;
    if (role && role !== 'ADMIN' && role !== 'MARKETER') {
      setBlocked(true);
      setLoading(false);
      return;
    }
    if (permissions.me && !canUseCrm) {
      setBlocked(true);
      setLoading(false);
      return;
    }
    void load();
  }, [brand.loading, canUseCrm, load, permissions.loading, permissions.me, role]);

  return (
    <div
      className="mx-auto flex min-h-dvh w-full max-w-[480px] flex-col bg-canvas"
      style={inApp ? ({ '--quote-dock-space': '0px' } as CSSProperties) : undefined}
    >
      <div ref={headRef} className="sticky top-0 z-[36]">
        <header className="bg-[#121828] text-white" style={{ paddingTop: 'env(safe-area-inset-top)' }}>
          <div className="flex items-center gap-2 px-3 py-2">
            {embedded ? (
              <button
                type="button"
                onClick={() => window.parent.postMessage({ type: 'cbiseo-crm:close' }, window.location.origin)}
                className="-ml-1 flex shrink-0 items-center gap-0.5 rounded-lg px-1.5 py-1 text-fluid-xs font-semibold text-white/80 hover:bg-white/10 hover:text-white"
              >
                <span aria-hidden className="text-[15px] leading-none">‹</span>
                청소비서
              </button>
            ) : null}
            {inApp ? null : <h1 className="shrink-0 text-fluid-sm font-semibold text-white">모바일 CRM</h1>}
            <div className="ml-auto flex min-w-0 items-center gap-1">
              {brand.items.length > 0 ? (
                <label className="min-w-0">
                  <span className="sr-only">브랜드</span>
                  <select
                    className="max-w-[8.5rem] truncate rounded-lg bg-white/10 px-2 py-1 text-fluid-xs text-white outline-none"
                    value={brand.active?.slug ?? ''}
                    onChange={(e) => brand.switchBrand(e.target.value)}
                  >
                    {brand.items.map((item) => (
                      <option key={item.operatingCompanyId} value={item.slug} className="text-slate-900">
                        {item.displayName || item.name}
                      </option>
                    ))}
                  </select>
                </label>
              ) : null}
              <Button
                variant="quiet"
                size="sm"
                className="!text-white"
                disabled={blocked || !brand.activeOperatingCompanyId}
                onClick={() => setPhrasesOpen(true)}
              >
                문구 관리
              </Button>
            </div>
          </div>
          {!blocked && !inApp ? (
            <div className="px-3 pb-2.5">
              <QuoteCustomerSearchInput value={customerQuery} onChange={setCustomerQuery} />
            </div>
          ) : null}
          {embedded || inApp ? null : <QuoteInstallHint />}
        </header>
        {/* 견적 화면 위쪽 — 내 문구 번호 줄: 누르면 바로 복사 */}
        {!blocked && !inApp && tab === 'quote' && brand.activeOperatingCompanyId ? (
          <QuoteQuickPhrases onToast={setToast} onOpenAll={() => setTab('phrases')} />
        ) : null}
      </div>

      {blocked ? (
        <p className="px-4 py-10 text-center text-fluid-sm text-slate-700">CRM 사용이 켜진 계정만 쓸 수 있어요.</p>
      ) : brand.loadError ? (
        <p className="px-4 py-10 text-center text-fluid-sm text-red-600">{brand.loadError}</p>
      ) : !brand.loading && !brand.activeOperatingCompanyId ? (
        <p className="px-4 py-10 text-center text-fluid-sm text-slate-700">브랜드를 선택한 뒤 다시 열어 주세요.</p>
      ) : tab === 'phrases' ? (
        <QuoteMyPhrasesTab canEditShared={canEdit} onToast={setToast} />
      ) : brand.loading || loading ? (
        <p className="px-4 py-10 text-center text-fluid-xs text-slate-500">불러오는 중</p>
      ) : error ? (
        <p className="px-4 py-10 text-center text-fluid-sm text-red-600">{error}</p>
      ) : tab === 'quote' ? (
        <QuoteTextTab
          key={kindId}
          kinds={kinds}
          kindId={kindId}
          onKindId={setKindId}
          manwon={manwon}
          onManwon={setManwon}
          pyeong={pyeong}
          onPyeong={setPyeong}
          onToast={setToast}
        />
      ) : tab === 'area' ? (
        <>
        <AreaSwitch tab={tab} onTab={setTab} />
        <QuoteAreaTab
          onUsePyeong={(next) => {
            setPyeong(next);
            setTab('quote');
          }}
        />
        </>
      ) : tab === 'ai' ? (
        <QuoteAiTab
          operatingCompanyId={brand.activeOperatingCompanyId ?? ''}
          onUseQuote={(nextManwon, nextPyeong) => {
            setManwon(nextManwon);
            setPyeong(nextPyeong);
            setTab('quote');
          }}
        />
      ) : (
        <>
        <AreaSwitch tab={tab} onTab={setTab} />
        <QuoteAddressTab
          onUsePyeong={(next) => {
            setPyeong(next);
            setTab('quote');
          }}
          onOpenArea={() => setTab('area')}
        />
        </>
      )}

      {customerQuery.trim() && !blocked && brand.activeOperatingCompanyId ? (
        <QuoteCustomerSearchResults
          query={customerQuery}
          operatingCompanyId={brand.activeOperatingCompanyId}
          top={headH}
          onClose={() => setCustomerQuery('')}
          onMakeQuote={(nextPyeong) => {
            if (nextPyeong) setPyeong(nextPyeong);
            setCustomerQuery('');
            setTab('quote');
          }}
        />
      ) : null}

      {!blocked && !inApp ? (
        <QuoteDock
          active={dockOf(tab)}
          onChange={(next) => {
            setCustomerQuery('');
            setTab(next);
          }}
        />
      ) : null}

      {phrasesOpen && brand.activeOperatingCompanyId ? (
        <QuotePhraseManager
          open
          kinds={kinds}
          canEdit={canEdit}
          operatingCompanyId={brand.activeOperatingCompanyId}
          onClose={() => setPhrasesOpen(false)}
          onSaved={(next) => {
            setKinds(next);
            setKindId((prev) => (next.some((k) => k.id === prev) ? prev : (next[0]?.id ?? '')));
          }}
        />
      ) : null}

      {toast ? (
        <div className="pointer-events-none fixed inset-0 z-[120] flex items-center justify-center px-6">
          <p className="max-w-xs rounded-2xl bg-slate-900/92 px-4 py-3 text-center text-fluid-sm text-white shadow-bar">
            {toast}
          </p>
        </div>
      ) : null}
    </div>
  );
}

function AreaSwitch({ tab, onTab }: { tab: QuoteTab; onTab: (next: QuoteTab) => void }) {
  const items: { value: QuoteTab; label: string }[] = [
    { value: 'address', label: '주소로 찾기' },
    { value: 'area', label: '면적 계산' },
  ];
  return (
    <div className="px-3 pt-2.5">
      <div className="grid grid-cols-2 rounded-xl bg-slate-200/70 p-0.5" role="tablist" aria-label="평수">
        {items.map((it) => {
          const on = tab === it.value;
          return (
            <button
              key={it.value}
              type="button"
              role="tab"
              aria-selected={on}
              onClick={() => onTab(it.value)}
              className={`rounded-[10px] py-1.5 text-fluid-xs ${
                on ? 'bg-white font-semibold text-slate-900 shadow-sm' : 'font-medium text-slate-500'
              }`}
            >
              {it.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}
