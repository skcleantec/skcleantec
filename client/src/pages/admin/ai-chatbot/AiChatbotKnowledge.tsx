import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { getToken } from '../../../stores/auth';
import { toast, confirmDialog } from '../../../components/ui/Toast';
import {
  deleteAiChatbotDoc,
  fetchAiChatbotDoc,
  patchAiChatbotDoc,
  uploadAiChatbotDocs,
  type AiChatbotDoc,
  type AiChatbotDocSummary,
  type AiChatbotDocUpload,
} from '../../../api/aiChatbot';
import { SoomgoTranscriptImport } from './SoomgoTranscriptImport';
import { useOperatingCompanies } from '../../../hooks/useOperatingCompanies';
import {
  AI_CHATBOT_DOC_KINDS,
  AI_CHATBOT_DOC_KIND_LABEL,
  guessAiChatbotDocKind,
  type AiChatbotDocKind,
} from '@shared/aiChatbot';

const KIND_TONE: Record<AiChatbotDocKind, string> = {
  MANUAL: 'bg-sky-50 text-sky-900 border-sky-200',
  PRICE: 'bg-emerald-50 text-emerald-900 border-emerald-200',
  CARD: 'bg-violet-50 text-violet-900 border-violet-200',
  PRINCIPLE: 'bg-amber-50 text-amber-900 border-amber-200',
  CALL_LOG: 'bg-slate-100 text-slate-700 border-slate-200',
  CHAT_LOG: 'bg-teal-50 text-teal-900 border-teal-200',
  ETC: 'bg-white text-slate-600 border-slate-200',
};

type BrandOpt = { id: string; name: string };
/** 자료 브랜드 — 공통(모든 브랜드 봇이 씀) 또는 한 브랜드 전용 */
function BrandSelect({ value, brands, onChange, label, disabled }: { value: string | null; brands: BrandOpt[]; onChange: (v: string | null) => void; label: string; disabled?: boolean }) {
  return (
    <select
      value={value ?? ''}
      aria-label={label}
      disabled={disabled}
      onChange={(e) => onChange(e.target.value || null)}
      className={`shrink-0 rounded-lg border px-1.5 py-0.5 text-[11px] font-semibold ${value ? 'border-indigo-200 bg-indigo-50 text-indigo-900' : 'border-slate-200 bg-white text-slate-600'}`}
      title="공통은 모든 브랜드 봇이, 브랜드를 고르면 그 브랜드 봇만 이 자료를 써요"
    >
      <option value="">공통</option>
      {brands.map((b) => (
        <option key={b.id} value={b.id}>
          {b.name} 전용
        </option>
      ))}
    </select>
  );
}
/** 파일 이름에 브랜드 이름이 들어 있으면 그 브랜드 전용으로 미리 골라 둔다 */
function guessBrand(title: string, brands: BrandOpt[]): string | null {
  const t = title.replace(/\s/g, '').toLowerCase();
  const hit = brands.filter((b) => b.name && t.includes(b.name.replace(/\s/g, '').toLowerCase()));
  return hit.length === 1 ? hit[0].id : null;
}

export function fmtChars(n: number): string {
  if (n >= 10000) return `${(n / 10000).toFixed(1)}만 자`;
  return `${n.toLocaleString('ko-KR')}자`;
}

const FIELD =
  'w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-fluid-sm text-slate-900 focus:border-slate-500 focus:outline-none focus:ring-2 focus:ring-slate-200';
const BTN_PRIMARY =
  'inline-flex min-h-9 items-center justify-center rounded-lg bg-slate-900 px-3.5 text-fluid-xs font-semibold text-white hover:bg-slate-800 disabled:bg-slate-200 disabled:text-slate-500';
const BTN_QUIET =
  'inline-flex min-h-9 items-center justify-center rounded-lg border border-slate-300 bg-white px-3 text-fluid-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40';

export function KnowledgeTab({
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
  const brands: BrandOpt[] = useOperatingCompanies(getToken()).map((b) => ({ id: b.id, name: b.name }));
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
      const title = name.replace(/\.[^.]+$/, '').slice(0, 200);
      list.push({ kind: guessAiChatbotDocKind(name), title, body, sourceName: name, operatingCompanyId: guessBrand(title, brands) });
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
  const setBrand = async (d: AiChatbotDocSummary, operatingCompanyId: string | null) => {
    const t = getToken();
    if (!t) return;
    try {
      await patchAiChatbotDoc(t, d.id, { operatingCompanyId });
      await onChanged();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : '브랜드를 바꾸지 못했어요.');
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
              {canEdit && brands.length > 1 ? (
                <BrandSelect value={d.operatingCompanyId} brands={brands} label={`${d.title} 브랜드`} onChange={(v) => void setBrand(d, v)} />
              ) : d.operatingCompanyId ? (
                <span className="shrink-0 rounded-lg border border-indigo-200 bg-indigo-50 px-1.5 py-0.5 text-[11px] font-semibold text-indigo-900">
                  {brands.find((b) => b.id === d.operatingCompanyId)?.name ?? '브랜드'} 전용
                </span>
              ) : null}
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
        <UploadConfirm brands={brands} pending={pending} busy={busy} onChange={setPending} onCancel={() => setPending(null)} onUpload={() => void upload()} />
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

export function Modal({
  title,
  onClose,
  children,
  footer,
  narrow,
  wide,
  brand,
  head,
}: {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
  footer?: React.ReactNode;
  narrow?: boolean;
  /** 대화방처럼 넓게(1232px) */
  wide?: boolean;
  /** 청소비서 v4 — 남색 테두리 + 연파랑 머리 + 간판 글씨 제목 */
  brand?: boolean;
  /** 머리줄에 제목 옆으로 더 보일 것(칩·단추) */
  head?: React.ReactNode;
}) {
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
      <div role="dialog" aria-modal="true" aria-label={title} className={`flex max-h-[92dvh] w-full ${narrow ? 'max-w-xl' : wide ? 'max-w-[1232px]' : 'max-w-3xl'} flex-col overflow-hidden rounded-t-2xl bg-white shadow-xl sm:rounded-2xl ${brand ? 'brand-sheet' : ''}`}>
        <div className={`flex shrink-0 items-center gap-2 border-b border-slate-200 px-4 ${brand ? 'brand-sheet-head py-2' : 'justify-between py-3'}`}>
          <p className={brand ? 'brand-page-title shrink-0 !text-[1.25rem] leading-none' : 'min-w-0 truncate text-fluid-sm font-semibold text-slate-900'}>{title}</p>
          {head ? <div className="flex min-w-0 flex-1 items-center gap-1.5 overflow-hidden">{head}</div> : brand ? <span className="flex-1" /> : null}
          <button type="button" onClick={onClose} aria-label="닫기" className={`inline-flex shrink-0 items-center justify-center ${brand ? 'size-7 rounded-md border-[1.5px] border-slate-900 bg-white text-slate-900 hover:bg-white/60' : 'size-9 rounded-full text-slate-500 hover:bg-slate-100'}`}>
            <svg viewBox="0 0 24 24" className={brand ? 'size-4' : 'size-5'} fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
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
  brands,
  pending,
  busy,
  onChange,
  onCancel,
  onUpload,
}: {
  brands: BrandOpt[];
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
      <p className="mb-2 text-fluid-xs text-slate-500">종류와 브랜드가 맞는지 보고 올려 주세요. 공통은 모든 브랜드 봇이 써요. 둘 다 나중에도 바꿀 수 있어요.</p>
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
            {brands.length > 1 ? (
              <BrandSelect
                value={d.operatingCompanyId ?? null}
                brands={brands}
                label={`${d.title} 브랜드`}
                onChange={(v) => onChange(pending.map((x, j) => (j === i ? { ...x, operatingCompanyId: v } : x)))}
              />
            ) : null}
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
