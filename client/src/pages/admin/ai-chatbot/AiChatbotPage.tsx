import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useSearchParams } from 'react-router-dom';
import { getToken } from '../../../stores/auth';
import { toast, confirmDialog } from '../../../components/ui/Toast';
import { PageTitleWithFavorite } from '../../../components/layout/NavFavoritePageTitle';
import { fetchMyOperatingCompanies, type MyOperatingCompanyItem } from '../../../api/operatingCompanies';
import {
  deleteAiChatbotDoc,
  fetchAiChatbotDoc,
  fetchAiChatbotDocs,
  fetchAiChatbotSettings,
  patchAiChatbotDoc,
  saveAiChatbotSettings,
  uploadAiChatbotDocs,
  type AiChatbotDoc,
  type AiChatbotDocSummary,
  type AiChatbotDocUpload,
} from '../../../api/aiChatbot';
import { SoomgoTranscriptImport } from './SoomgoTranscriptImport';
import {
  AI_CHATBOT_DEFAULT_DISCLOSURE,
  AI_CHATBOT_DOC_KINDS,
  AI_CHATBOT_DOC_KIND_LABEL,
  AI_CHATBOT_STAGES,
  AI_CHATBOT_STAGE_LABEL,
  DEFAULT_AI_CHATBOT_BRAND,
  guessAiChatbotDocKind,
  type AiChatbotBrandSettings,
  type AiChatbotDocKind,
  type AiChatbotSettings,
} from '@shared/aiChatbot';

type Tab = 'status' | 'knowledge' | 'settings';
const TABS: [Tab, string][] = [
  ['status', '현황'],
  ['knowledge', '학습 자료'],
  ['settings', '설정'],
];

/** 만드는 순서 — 지금 어디까지 됐는지 그대로 보여 준다 */
const ROADMAP: { key: string; title: string; desc: string; done: boolean }[] = [
  { key: 'A', title: '모듈·학습 자료', desc: '이 화면, 교본·견적기준·대응카드·통화기록 넣기', done: true },
  { key: 'B', title: '숨고 지난 대화 가져오기', desc: '학습 자료 → 「숨고 대화 가져오기」로 읽어 와 사례집으로', done: true },
  { key: 'C', title: 'AI 모델 비교', desc: '대화 40개로 이름을 가리고 투표', done: false },
  { key: 'D', title: '상담 엔진·초안함', desc: 'AI가 답을 쓰고 상담사가 눌러서 보냄 (1단계)', done: false },
  { key: 'E', title: '봇 전용 숨고 창·쉬운 답 자동', desc: '광이pc에서 사람 속도로 자동 전송 (2단계)', done: false },
  { key: 'F', title: '24시간 자동', desc: '텔레그램에는 알림만 (3단계)', done: false },
];

const KIND_TONE: Record<AiChatbotDocKind, string> = {
  MANUAL: 'bg-sky-50 text-sky-900 border-sky-200',
  PRICE: 'bg-emerald-50 text-emerald-900 border-emerald-200',
  CARD: 'bg-violet-50 text-violet-900 border-violet-200',
  PRINCIPLE: 'bg-amber-50 text-amber-900 border-amber-200',
  CALL_LOG: 'bg-slate-100 text-slate-700 border-slate-200',
  CHAT_LOG: 'bg-teal-50 text-teal-900 border-teal-200',
  ETC: 'bg-white text-slate-600 border-slate-200',
};

function fmtChars(n: number): string {
  if (n >= 10000) return `${(n / 10000).toFixed(1)}만 자`;
  return `${n.toLocaleString('ko-KR')}자`;
}

const FIELD =
  'w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-fluid-sm text-slate-900 focus:border-slate-500 focus:outline-none focus:ring-2 focus:ring-slate-200';
const BTN_PRIMARY =
  'inline-flex min-h-9 items-center justify-center rounded-lg bg-slate-900 px-3.5 text-fluid-xs font-semibold text-white hover:bg-slate-800 disabled:bg-slate-200 disabled:text-slate-500';
const BTN_QUIET =
  'inline-flex min-h-9 items-center justify-center rounded-lg border border-slate-300 bg-white px-3 text-fluid-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40';

/**
 * AI 상담봇 「청소비서」 모듈 — 숨고·미소 채팅을 AI가 응대하는 기능의 관리 화면.
 * 지금은 학습 자료와 설정까지(상담 엔진은 다음 단계). 설정·자료는 관리자만 바꾼다.
 */
export function AiChatbotPage() {
  const [params, setParams] = useSearchParams();
  const tab = (TABS.find(([k]) => k === params.get('tab'))?.[0] ?? 'status') as Tab;
  const setTab = (t: Tab) => setParams({ tab: t }, { replace: true });

  const [docs, setDocs] = useState<AiChatbotDocSummary[]>([]);
  const [totalChars, setTotalChars] = useState(0);
  const [canEdit, setCanEdit] = useState(false);
  const [settings, setSettings] = useState<AiChatbotSettings>({ brands: {} });
  const [brands, setBrands] = useState<MyOperatingCompanyItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  const reloadDocs = useCallback(async () => {
    const t = getToken();
    if (!t) return;
    const r = await fetchAiChatbotDocs(t);
    setDocs(r.items);
    setTotalChars(r.totalChars);
    setCanEdit(r.canEdit);
  }, []);

  useEffect(() => {
    const t = getToken();
    if (!t) return;
    let alive = true;
    Promise.all([fetchAiChatbotDocs(t), fetchAiChatbotSettings(t), fetchMyOperatingCompanies(t).catch(() => ({ items: [] }))])
      .then(([d, s, b]) => {
        if (!alive) return;
        setDocs(d.items);
        setTotalChars(d.totalChars);
        setCanEdit(d.canEdit && s.canEdit);
        setSettings(s.settings);
        setBrands((b.items as MyOperatingCompanyItem[]).filter((x) => x.isActive));
      })
      .catch((e) => alive && setLoadError(e instanceof Error ? e.message : '불러오지 못했어요.'))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, []);

  return (
    <div className="min-w-0 w-full max-w-5xl space-y-4">
      <div>
        <PageTitleWithFavorite label="AI 상담봇">
          <h1 className="text-xl font-semibold text-slate-800">AI 상담봇</h1>
        </PageTitleWithFavorite>
        <p className="mt-1 text-fluid-sm text-slate-500">
          숨고·미소 채팅을 AI 상담도우미 「청소비서」가 응대해요. 여기서 가르치고, 켜고 끄고, 결과를 봐요.
        </p>
      </div>

      <div role="tablist" aria-label="AI 상담봇 메뉴" className="flex gap-1 overflow-x-auto border-b border-slate-200">
        {TABS.map(([k, label]) => (
          <button
            key={k}
            type="button"
            role="tab"
            aria-selected={tab === k}
            onClick={() => setTab(k)}
            className={`-mb-px shrink-0 border-b-2 px-3.5 py-2 text-fluid-sm font-semibold ${
              tab === k ? 'border-slate-900 text-slate-900' : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            {label}
            {k === 'knowledge' && docs.length ? <span className="ml-1 font-normal tabular-nums text-slate-400">{docs.length}</span> : null}
          </button>
        ))}
      </div>

      {loadError ? (
        <p className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-fluid-sm text-rose-700" role="alert">
          {loadError}
        </p>
      ) : loading ? (
        <p className="py-10 text-center text-fluid-sm text-slate-400">불러오는 중…</p>
      ) : tab === 'status' ? (
        <StatusTab docs={docs} totalChars={totalChars} settings={settings} brands={brands} onGo={setTab} />
      ) : tab === 'knowledge' ? (
        <KnowledgeTab docs={docs} totalChars={totalChars} canEdit={canEdit} onChanged={reloadDocs} />
      ) : (
        <SettingsTab settings={settings} brands={brands} canEdit={canEdit} onSaved={setSettings} />
      )}
    </div>
  );
}

function StatusTab({
  docs,
  totalChars,
  settings,
  brands,
  onGo,
}: {
  docs: AiChatbotDocSummary[];
  totalChars: number;
  settings: AiChatbotSettings;
  brands: MyOperatingCompanyItem[];
  onGo: (t: Tab) => void;
}) {
  const byKind = useMemo(() => {
    const m = new Map<AiChatbotDocKind, number>();
    for (const d of docs) if (d.isActive) m.set(d.kind, (m.get(d.kind) ?? 0) + 1);
    return m;
  }, [docs]);
  return (
    <div className="space-y-4">
      <p className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-fluid-sm leading-relaxed text-amber-950">
        아직 고객에게 아무것도 보내지 않아요. 지금은 <b>가르칠 자료를 모으는 단계</b>예요. 상담 엔진이 붙으면 이 화면에 오늘 대화·초안·예약 숫자가 나와요.
      </p>

      <section className="rounded-xl border border-slate-200 bg-white p-4">
        <div className="flex items-baseline justify-between gap-2">
          <h2 className="text-fluid-sm font-semibold text-slate-900">학습 자료</h2>
          <button type="button" className="text-fluid-xs font-medium text-blue-700 hover:underline" onClick={() => onGo('knowledge')}>
            자료 보기
          </button>
        </div>
        {docs.length === 0 ? (
          <p className="mt-2 text-fluid-sm text-slate-500">아직 올린 자료가 없어요. 「학습 자료」에서 교본·견적기준 파일을 올려 주세요.</p>
        ) : (
          <>
            <p className="mt-1 text-fluid-xs text-slate-500">
              쓰는 자료 {docs.filter((d) => d.isActive).length}개 · 모두 {fmtChars(totalChars)}
            </p>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {AI_CHATBOT_DOC_KINDS.filter((k) => byKind.get(k)).map((k) => (
                <span key={k} className={`rounded-full border px-2.5 py-1 text-fluid-xs font-medium ${KIND_TONE[k]}`}>
                  {AI_CHATBOT_DOC_KIND_LABEL[k]} {byKind.get(k)}
                </span>
              ))}
            </div>
          </>
        )}
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-4">
        <div className="flex items-baseline justify-between gap-2">
          <h2 className="text-fluid-sm font-semibold text-slate-900">브랜드별 상태</h2>
          <button type="button" className="text-fluid-xs font-medium text-blue-700 hover:underline" onClick={() => onGo('settings')}>
            설정
          </button>
        </div>
        <ul className="mt-2 divide-y divide-slate-100">
          {brands.length === 0 ? <li className="py-2 text-fluid-sm text-slate-500">브랜드가 없어요.</li> : null}
          {brands.map((b) => {
            const st = settings.brands[b.operatingCompanyId]?.stage ?? 'off';
            return (
              <li key={b.operatingCompanyId} className="flex items-center justify-between gap-3 py-2">
                <span className="min-w-0 truncate text-fluid-sm font-medium text-slate-800">{b.displayName || b.name}</span>
                <span
                  className={`shrink-0 rounded-full px-2.5 py-0.5 text-fluid-xs font-semibold ${
                    st === 'off' ? 'bg-slate-100 text-slate-500' : 'bg-emerald-100 text-emerald-800'
                  }`}
                >
                  {AI_CHATBOT_STAGE_LABEL[st]}
                </span>
              </li>
            );
          })}
        </ul>
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-4">
        <h2 className="text-fluid-sm font-semibold text-slate-900">만드는 순서</h2>
        <ol className="mt-2 space-y-1.5">
          {ROADMAP.map((r) => (
            <li key={r.key} className="flex items-start gap-2.5">
              <span
                className={`mt-0.5 inline-flex size-5 shrink-0 items-center justify-center rounded-full text-[11px] font-bold ${
                  r.done ? 'bg-emerald-600 text-white' : 'border border-slate-300 bg-white text-slate-400'
                }`}
                aria-hidden
              >
                {r.done ? '✓' : r.key}
              </span>
              <span className="min-w-0">
                <span className={`block text-fluid-sm font-medium ${r.done ? 'text-slate-900' : 'text-slate-600'}`}>
                  {r.title}
                  {r.done ? <span className="ml-1.5 text-fluid-xs font-normal text-emerald-700">됨</span> : null}
                </span>
                <span className="block text-fluid-xs text-slate-500">{r.desc}</span>
              </span>
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}

function KnowledgeTab({
  docs,
  totalChars,
  canEdit,
  onChanged,
}: {
  docs: AiChatbotDocSummary[];
  totalChars: number;
  canEdit: boolean;
  onChanged: () => Promise<void>;
}) {
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [filter, setFilter] = useState<AiChatbotDocKind | ''>('');
  const [q, setQ] = useState('');
  const [pending, setPending] = useState<AiChatbotDocUpload[] | null>(null);
  const [busy, setBusy] = useState('');
  const [openId, setOpenId] = useState<string | null>(null);
  const [importOpen, setImportOpen] = useState(false);

  const shown = useMemo(() => {
    const kw = q.trim().toLowerCase();
    return docs.filter((d) => (!filter || d.kind === filter) && (!kw || d.title.toLowerCase().includes(kw)));
  }, [docs, filter, q]);
  const counts = useMemo(() => {
    const m = new Map<string, number>();
    for (const d of docs) m.set(d.kind, (m.get(d.kind) ?? 0) + 1);
    return m;
  }, [docs]);

  const pickFiles = async (files: FileList | null) => {
    if (!files?.length) return;
    const list: AiChatbotDocUpload[] = [];
    let skipped = 0;
    for (const f of Array.from(files)) {
      if (!/\.(md|txt|json|csv)$/i.test(f.name) || f.size > 2_000_000) {
        skipped += 1;
        continue;
      }
      const body = (await f.text()).trim();
      if (!body) {
        skipped += 1;
        continue;
      }
      const name = f.name.normalize('NFC');
      list.push({ kind: guessAiChatbotDocKind(name), title: name.replace(/\.[^.]+$/, '').slice(0, 200), body, sourceName: name });
    }
    if (skipped) toast.error(`${skipped}개는 올릴 수 없는 파일이라 뺐어요 (글 파일 .md .txt .json .csv, 2MB까지)`);
    if (list.length) setPending(list);
  };

  const upload = async () => {
    const t = getToken();
    if (!t || !pending) return;
    setBusy(`0 / ${pending.length}`);
    try {
      const r = await uploadAiChatbotDocs(t, pending, (done, total) => setBusy(`${done} / ${total}`));
      toast.success(`새로 ${r.created}개, 덮어쓰기 ${r.updated}개 올렸어요${r.skipped ? ` (건너뜀 ${r.skipped})` : ''}`);
      setPending(null);
      await onChanged();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : '올리지 못했어요.');
    } finally {
      setBusy('');
    }
  };

  const toggle = async (d: AiChatbotDocSummary) => {
    const t = getToken();
    if (!t) return;
    try {
      await patchAiChatbotDoc(t, d.id, { isActive: !d.isActive });
      await onChanged();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : '바꾸지 못했어요.');
    }
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <p className="min-w-0 flex-1 text-fluid-sm text-slate-600">
          봇이 답을 쓸 때 참고하는 자료예요. 모두 {docs.length}개 · 쓰는 자료 {fmtChars(totalChars)}
        </p>
        {canEdit ? (
          <>
            <input
              ref={fileRef}
              type="file"
              multiple
              accept=".md,.txt,.json,.csv,text/plain,text/markdown,application/json"
              className="hidden"
              onChange={(e) => {
                void pickFiles(e.target.files);
                e.target.value = '';
              }}
            />
            <button type="button" className={BTN_QUIET} onClick={() => setImportOpen(true)}>
              숨고 대화 가져오기
            </button>
            <button type="button" className={BTN_PRIMARY} onClick={() => fileRef.current?.click()}>
              파일 올리기
            </button>
          </>
        ) : (
          <span className="text-fluid-xs text-slate-500">관리자만 올리고 고칠 수 있어요</span>
        )}
      </div>
      <p className="text-fluid-xs leading-relaxed text-slate-500">
        교본·견적기준·대응카드·통화기록 글 파일(.md .txt .json)을 한꺼번에 골라 올리면 돼요. 같은 이름의 파일을 다시 올리면 새 내용으로 덮어써요. 통화·채팅 기록은 저장할 때 전화번호를 가려요.
      </p>

      <div className="flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          onClick={() => setFilter('')}
          className={`rounded-full border px-2.5 py-1 text-fluid-xs font-medium ${filter === '' ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-300 bg-white text-slate-700'}`}
        >
          전체 {docs.length}
        </button>
        {AI_CHATBOT_DOC_KINDS.filter((k) => counts.get(k)).map((k) => (
          <button
            key={k}
            type="button"
            onClick={() => setFilter(k)}
            className={`rounded-full border px-2.5 py-1 text-fluid-xs font-medium ${filter === k ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-300 bg-white text-slate-700'}`}
          >
            {AI_CHATBOT_DOC_KIND_LABEL[k]} {counts.get(k)}
          </button>
        ))}
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="제목 찾기"
          aria-label="자료 제목 찾기"
          className="ml-auto min-h-8 w-40 rounded-lg border border-slate-300 px-2.5 text-fluid-xs focus:border-slate-500 focus:outline-none"
        />
      </div>

      {shown.length === 0 ? (
        <p className="rounded-xl border border-dashed border-slate-300 bg-slate-50 px-4 py-10 text-center text-fluid-sm text-slate-500">
          {docs.length === 0 ? '아직 자료가 없어요. 「파일 올리기」로 교본부터 넣어 주세요.' : '찾는 자료가 없어요.'}
        </p>
      ) : (
        <ul className="divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200 bg-white">
          {shown.map((d) => (
            <li key={d.id} className={`flex items-center gap-2.5 px-3 py-2 ${d.isActive ? '' : 'bg-slate-50'}`}>
              <span className={`shrink-0 rounded-md border px-1.5 py-0.5 text-[11px] font-semibold ${KIND_TONE[d.kind]}`}>
                {AI_CHATBOT_DOC_KIND_LABEL[d.kind]}
              </span>
              <button
                type="button"
                onClick={() => setOpenId(d.id)}
                className={`min-w-0 flex-1 truncate text-left text-fluid-sm font-medium hover:underline ${d.isActive ? 'text-slate-900' : 'text-slate-400 line-through'}`}
                title={d.title}
              >
                {d.title}
              </button>
              <span className="shrink-0 text-fluid-xs tabular-nums text-slate-400">{fmtChars(d.charCount)}</span>
              {canEdit ? (
                <button
                  type="button"
                  role="switch"
                  aria-checked={d.isActive}
                  onClick={() => void toggle(d)}
                  className={`shrink-0 rounded-full border px-2 py-0.5 text-[11px] font-semibold ${
                    d.isActive ? 'border-emerald-300 bg-emerald-50 text-emerald-800' : 'border-slate-300 bg-white text-slate-500'
                  }`}
                  title={d.isActive ? '봇이 이 자료를 참고해요. 누르면 뺍니다.' : '봇이 참고하지 않아요. 누르면 다시 써요.'}
                >
                  {d.isActive ? '쓰는 중' : '안 씀'}
                </button>
              ) : null}
            </li>
          ))}
        </ul>
      )}

      {pending ? (
        <UploadConfirm pending={pending} busy={busy} onChange={setPending} onCancel={() => setPending(null)} onUpload={() => void upload()} />
      ) : null}
      {importOpen ? (
        <Modal title="숨고 지난 대화 가져오기" onClose={() => setImportOpen(false)}>
          <SoomgoTranscriptImport onClose={() => setImportOpen(false)} onDone={onChanged} />
        </Modal>
      ) : null}
      {openId ? <DocModal id={openId} canEdit={canEdit} onClose={() => setOpenId(null)} onChanged={onChanged} /> : null}
    </div>
  );
}

function Modal({ title, onClose, children, footer }: { title: string; onClose: () => void; children: React.ReactNode; footer?: React.ReactNode }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return createPortal(
    <div
      className="modal-mobile-safe-overlay fixed inset-0 z-[900] flex items-end justify-center bg-slate-900/45 sm:items-center sm:p-4"
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <div role="dialog" aria-modal="true" aria-label={title} className="flex max-h-[92dvh] w-full max-w-3xl flex-col overflow-hidden rounded-t-2xl bg-white shadow-xl sm:rounded-2xl">
        <div className="flex shrink-0 items-center justify-between gap-2 border-b border-slate-200 px-4 py-3">
          <p className="min-w-0 truncate text-fluid-sm font-semibold text-slate-900">{title}</p>
          <button type="button" onClick={onClose} aria-label="닫기" className="inline-flex size-9 shrink-0 items-center justify-center rounded-full text-slate-500 hover:bg-slate-100">
            <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
              <path strokeLinecap="round" d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-3">{children}</div>
        {footer ? <div className="flex shrink-0 gap-2 border-t border-slate-200 px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">{footer}</div> : null}
      </div>
    </div>,
    document.body,
  );
}

function UploadConfirm({
  pending,
  busy,
  onChange,
  onCancel,
  onUpload,
}: {
  pending: AiChatbotDocUpload[];
  busy: string;
  onChange: (next: AiChatbotDocUpload[]) => void;
  onCancel: () => void;
  onUpload: () => void;
}) {
  const total = pending.reduce((a, d) => a + d.body.length, 0);
  return (
    <Modal
      title={`파일 ${pending.length}개 올리기`}
      onClose={busy ? () => undefined : onCancel}
      footer={
        <>
          <button type="button" className={`${BTN_QUIET} flex-1`} disabled={Boolean(busy)} onClick={onCancel}>
            취소
          </button>
          <button type="button" className={`${BTN_PRIMARY} flex-[2]`} disabled={Boolean(busy)} onClick={onUpload}>
            {busy ? `올리는 중 ${busy}` : `${pending.length}개 올리기 (${fmtChars(total)})`}
          </button>
        </>
      }
    >
      <p className="mb-2 text-fluid-xs text-slate-500">종류가 맞는지 보고 올려 주세요. 종류는 나중에도 바꿀 수 있어요.</p>
      <ul className="divide-y divide-slate-100">
        {pending.map((d, i) => (
          <li key={`${d.sourceName}-${i}`} className="flex items-center gap-2 py-1.5">
            <select
              value={d.kind}
              aria-label={`${d.title} 종류`}
              onChange={(e) => onChange(pending.map((x, j) => (j === i ? { ...x, kind: e.target.value as AiChatbotDocKind } : x)))}
              className="shrink-0 rounded-lg border border-slate-300 bg-white px-1.5 py-1 text-fluid-xs"
            >
              {AI_CHATBOT_DOC_KINDS.map((k) => (
                <option key={k} value={k}>
                  {AI_CHATBOT_DOC_KIND_LABEL[k]}
                </option>
              ))}
            </select>
            <span className="min-w-0 flex-1 truncate text-fluid-sm text-slate-800" title={d.title}>
              {d.title}
            </span>
            <span className="shrink-0 text-fluid-xs tabular-nums text-slate-400">{fmtChars(d.body.length)}</span>
          </li>
        ))}
      </ul>
    </Modal>
  );
}

function DocModal({ id, canEdit, onClose, onChanged }: { id: string; canEdit: boolean; onClose: () => void; onChanged: () => Promise<void> }) {
  const [doc, setDoc] = useState<AiChatbotDoc | null>(null);
  const [title, setTitle] = useState('');
  const [kind, setKind] = useState<AiChatbotDocKind>('ETC');
  const [body, setBody] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const t = getToken();
    if (!t) return;
    let alive = true;
    fetchAiChatbotDoc(t, id)
      .then((d) => {
        if (!alive) return;
        setDoc(d);
        setTitle(d.title);
        setKind(d.kind);
        setBody(d.body);
      })
      .catch((e) => alive && setError(e instanceof Error ? e.message : '불러오지 못했어요.'));
    return () => {
      alive = false;
    };
  }, [id]);

  const dirty = doc != null && (title !== doc.title || kind !== doc.kind || body !== doc.body);
  const save = async () => {
    const t = getToken();
    if (!t || !doc) return;
    setSaving(true);
    try {
      await patchAiChatbotDoc(t, doc.id, { title, kind, body });
      toast.success('자료를 저장했어요.');
      await onChanged();
      onClose();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : '저장하지 못했어요.');
    } finally {
      setSaving(false);
    }
  };
  const remove = async () => {
    const t = getToken();
    if (!t || !doc) return;
    const ok = await confirmDialog({ title: '이 자료를 지울까요?', body: `「${doc.title}」 — 지우면 되돌릴 수 없어요.`, confirmLabel: '지우기', danger: true });
    if (!ok) return;
    try {
      await deleteAiChatbotDoc(t, doc.id);
      toast.success('자료를 지웠어요.');
      await onChanged();
      onClose();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : '지우지 못했어요.');
    }
  };

  return (
    <Modal
      title={doc?.title ?? '자료'}
      onClose={onClose}
      footer={
        canEdit && doc ? (
          <>
            <button type="button" className="min-h-9 rounded-lg px-3 text-fluid-xs font-medium text-rose-600 hover:bg-rose-50" onClick={() => void remove()}>
              지우기
            </button>
            <span className="flex-1" />
            <button type="button" className={BTN_QUIET} onClick={onClose}>
              닫기
            </button>
            <button type="button" className={BTN_PRIMARY} disabled={!dirty || saving || !title.trim() || !body.trim()} onClick={() => void save()}>
              {saving ? '저장 중…' : '저장'}
            </button>
          </>
        ) : undefined
      }
    >
      {error ? (
        <p className="text-fluid-sm text-rose-700">{error}</p>
      ) : !doc ? (
        <p className="py-8 text-center text-fluid-sm text-slate-400">불러오는 중…</p>
      ) : (
        <div className="space-y-2.5">
          <div className="grid gap-2 sm:grid-cols-[9rem_1fr]">
            <select value={kind} disabled={!canEdit} onChange={(e) => setKind(e.target.value as AiChatbotDocKind)} aria-label="종류" className={FIELD}>
              {AI_CHATBOT_DOC_KINDS.map((k) => (
                <option key={k} value={k}>
                  {AI_CHATBOT_DOC_KIND_LABEL[k]}
                </option>
              ))}
            </select>
            <input value={title} disabled={!canEdit} onChange={(e) => setTitle(e.target.value)} aria-label="제목" className={FIELD} />
          </div>
          <textarea
            value={body}
            readOnly={!canEdit}
            onChange={(e) => setBody(e.target.value)}
            aria-label="내용"
            className={`${FIELD} h-[52dvh] resize-y font-mono text-fluid-xs leading-relaxed`}
          />
          <p className="text-fluid-xs text-slate-400">
            {fmtChars(body.length)}
            {doc.sourceName ? ` · 올린 파일 ${doc.sourceName}` : ''}
          </p>
        </div>
      )}
    </Modal>
  );
}

function SettingsTab({
  settings,
  brands,
  canEdit,
  onSaved,
}: {
  settings: AiChatbotSettings;
  brands: MyOperatingCompanyItem[];
  canEdit: boolean;
  onSaved: (s: AiChatbotSettings) => void;
}) {
  const [draft, setDraft] = useState<AiChatbotSettings>(settings);
  const [saving, setSaving] = useState(false);
  useEffect(() => setDraft(settings), [settings]);
  const dirty = JSON.stringify(draft) !== JSON.stringify(settings);

  const brandOf = (id: string): AiChatbotBrandSettings => draft.brands[id] ?? DEFAULT_AI_CHATBOT_BRAND;
  const patch = (id: string, p: Partial<AiChatbotBrandSettings>) =>
    setDraft((d) => ({ brands: { ...d.brands, [id]: { ...(d.brands[id] ?? DEFAULT_AI_CHATBOT_BRAND), ...p } } }));

  const save = async () => {
    const t = getToken();
    if (!t) return;
    setSaving(true);
    try {
      const saved = await saveAiChatbotSettings(t, draft);
      onSaved(saved);
      toast.success('AI 상담봇 설정을 저장했어요.');
    } catch (e) {
      toast.error(e instanceof Error ? e.message : '저장하지 못했어요.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <fieldset disabled={!canEdit} className="m-0 min-w-0 space-y-3 border-0 p-0">
      <p className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-fluid-sm leading-relaxed text-amber-950">
        상담 엔진을 아직 만들고 있어서, 지금은 단계를 켜 두어도 <b>고객에게 아무것도 나가지 않아요.</b> 안내 문구와 속도는 미리 정해 둘 수 있어요.
        {canEdit ? '' : ' 설정은 관리자만 바꿀 수 있어요.'}
      </p>
      {brands.length === 0 ? <p className="text-fluid-sm text-slate-500">브랜드가 없어요.</p> : null}
      {brands.map((b) => {
        const s = brandOf(b.operatingCompanyId);
        return (
          <section key={b.operatingCompanyId} className="space-y-3 rounded-xl border border-slate-200 bg-white p-4">
            <h2 className="text-fluid-sm font-semibold text-slate-900">{b.displayName || b.name}</h2>
            <div>
              <p className="mb-1.5 text-fluid-xs font-semibold text-slate-600">단계</p>
              <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label={`${b.name} 단계`}>
                {AI_CHATBOT_STAGES.map((st) => (
                  <button
                    key={st}
                    type="button"
                    role="radio"
                    aria-checked={s.stage === st}
                    onClick={() => patch(b.operatingCompanyId, { stage: st })}
                    className={`rounded-lg border px-2.5 py-1.5 text-fluid-xs font-medium ${
                      s.stage === st ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    {AI_CHATBOT_STAGE_LABEL[st]}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <label htmlFor={`disc-${b.operatingCompanyId}`} className="mb-1.5 block text-fluid-xs font-semibold text-slate-600">
                첫 인사 안내 <span className="font-normal text-slate-400">· 고객 방마다 봇이 처음 답할 때 한 번</span>
              </label>
              <textarea
                id={`disc-${b.operatingCompanyId}`}
                value={s.disclosure}
                onChange={(e) => patch(b.operatingCompanyId, { disclosure: e.target.value })}
                rows={2}
                maxLength={300}
                className={FIELD}
              />
              <button type="button" className="mt-1 text-fluid-xs text-blue-700 hover:underline" onClick={() => patch(b.operatingCompanyId, { disclosure: AI_CHATBOT_DEFAULT_DISCLOSURE })}>
                기본 문구로
              </button>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <p className="mb-1.5 text-fluid-xs font-semibold text-slate-600">답하기 전 기다리는 시간(초)</p>
                <div className="flex items-center gap-1.5 text-fluid-sm text-slate-600">
                  <input
                    type="number"
                    min={1}
                    max={120}
                    value={s.replyDelayMinSec}
                    onChange={(e) => patch(b.operatingCompanyId, { replyDelayMinSec: Number(e.target.value) || 1 })}
                    aria-label="가장 짧게"
                    className={`${FIELD.replace('w-full ', '')} w-20 text-center tabular-nums`}
                  />
                  ~
                  <input
                    type="number"
                    min={1}
                    max={300}
                    value={s.replyDelayMaxSec}
                    onChange={(e) => patch(b.operatingCompanyId, { replyDelayMaxSec: Number(e.target.value) || 1 })}
                    aria-label="가장 길게"
                    className={`${FIELD.replace('w-full ', '')} w-20 text-center tabular-nums`}
                  />
                  초
                </div>
                <p className="mt-1 text-fluid-xs text-slate-400">사람이 읽고 치는 속도처럼 보이게 해요.</p>
              </div>
              <div>
                <p className="mb-1.5 text-fluid-xs font-semibold text-slate-600">견적 금액 말하기</p>
                <button
                  type="button"
                  role="switch"
                  aria-checked={s.quoteAllowed}
                  onClick={() => patch(b.operatingCompanyId, { quoteAllowed: !s.quoteAllowed })}
                  className={`rounded-lg border px-3 py-1.5 text-fluid-xs font-semibold ${
                    s.quoteAllowed ? 'border-emerald-300 bg-emerald-50 text-emerald-800' : 'border-slate-300 bg-white text-slate-600'
                  }`}
                >
                  {s.quoteAllowed ? '말해도 됨' : '금액은 상담사만'}
                </button>
                <p className="mt-1 text-fluid-xs text-slate-400">켜도, 공급면적(공급평수)을 다시 확인한 뒤에만 금액을 말해요.</p>
              </div>
            </div>
          </section>
        );
      })}
      {canEdit ? (
        <div className="sticky bottom-0 flex justify-end border-t border-slate-200 bg-white/95 py-2.5 backdrop-blur">
          <button type="button" className={BTN_PRIMARY} disabled={!dirty || saving} onClick={() => void save()}>
            {saving ? '저장 중…' : dirty ? '설정 저장' : '저장됨'}
          </button>
        </div>
      ) : null}
    </fieldset>
  );
}
