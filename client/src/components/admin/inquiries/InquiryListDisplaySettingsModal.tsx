import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  INQUIRY_HIGHLIGHT_COLORS,
  INQUIRY_HIGHLIGHT_COLOR_LABEL,
  INQUIRY_LIST_COLUMN_KEYS,
  INQUIRY_LIST_COLUMN_LABEL,
  INQUIRY_LIST_DENSITY_LABEL,
  normalizeInquiryColumnOrder,
  type InquiryHighlightColor,
  type InquiryListDensity,
  type InquiryListColumnKey,
  type InquiryListDisplaySettings,
  type InquiryRegionRule,
} from '@shared/inquiryListDisplay';
import { LineMdIcon } from '../../ui/LineMdIcon';
import { SWATCH, regionTextClass } from '../../../utils/inquiryListHighlight';

type Tab = 'columns' | 'brands' | 'regions' | 'extra';

const BRAND_KEYS = ['indigo', 'orange', 'emerald', 'rose', 'sky', 'amber', 'violet', 'teal', 'fuchsia', 'cyan'] as const;
const BRAND_SWATCH: Record<(typeof BRAND_KEYS)[number], string> = {
  indigo: 'bg-indigo-600',
  orange: 'bg-orange-500',
  emerald: 'bg-emerald-600',
  rose: 'bg-rose-600',
  sky: 'bg-sky-600',
  amber: 'bg-amber-400',
  violet: 'bg-violet-600',
  teal: 'bg-teal-600',
  fuchsia: 'bg-fuchsia-600',
  cyan: 'bg-cyan-400',
};
const BRAND_LABEL: Record<(typeof BRAND_KEYS)[number], string> = {
  indigo: '남색',
  orange: '주황',
  emerald: '초록',
  rose: '빨강',
  sky: '하늘',
  amber: '노랑',
  violet: '보라',
  teal: '청록',
  fuchsia: '분홍',
  cyan: '민트',
};

function newRule(keyword: string): InquiryRegionRule {
  return {
    id: `r${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
    keyword,
    textColor: 'red',
    bgColor: null,
    bold: true,
    underline: false,
    scope: 'address',
  };
}

function ColorDots({
  value,
  onChange,
  allowNone,
  label,
}: {
  value: InquiryHighlightColor | null;
  onChange: (c: InquiryHighlightColor | null) => void;
  allowNone?: boolean;
  label: string;
}) {
  return (
    <div className="flex flex-wrap items-center gap-1" role="radiogroup" aria-label={label}>
      {allowNone ? (
        <button
          type="button"
          role="radio"
          aria-checked={value == null}
          onClick={() => onChange(null)}
          className={`h-6 rounded-full border px-2 text-[10px] ${value == null ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-300 bg-white text-slate-600'}`}
        >
          없음
        </button>
      ) : null}
      {INQUIRY_HIGHLIGHT_COLORS.map((c) => (
        <button
          key={c}
          type="button"
          role="radio"
          aria-checked={value === c}
          aria-label={INQUIRY_HIGHLIGHT_COLOR_LABEL[c]}
          title={INQUIRY_HIGHLIGHT_COLOR_LABEL[c]}
          onClick={() => onChange(c)}
          className={`size-6 rounded-full ${SWATCH[c]} ${value === c ? 'ring-2 ring-slate-900 ring-offset-2' : ''}`}
        />
      ))}
    </div>
  );
}

function Toggle({ on, onChange, children }: { on: boolean; onChange: (v: boolean) => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      onClick={() => onChange(!on)}
      className={`inline-flex min-h-8 items-center gap-1.5 rounded-lg border px-2.5 text-fluid-2xs font-medium ${
        on ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
      }`}
    >
      <span className={`inline-block size-2.5 rounded-full ${on ? 'bg-white' : 'bg-slate-300'}`} aria-hidden />
      {children}
    </button>
  );
}

/**
 * 서비스접수 목록 보기 설정 — 보이는 칸, 브랜드 색, 지역 강조, 추천 강조.
 * 업체 전체가 같이 쓰고, 관리자만 저장한다.
 */
export function InquiryListDisplaySettingsModal({
  open,
  initial,
  canEdit,
  brands,
  regionSuggestions,
  sourceOptions,
  hasInspectionModule,
  saving,
  onSave,
  onClose,
}: {
  open: boolean;
  initial: InquiryListDisplaySettings;
  canEdit: boolean;
  brands: { id: string; name: string; autoKey: string | null }[];
  /** 지금 목록 주소에서 뽑은 시·구 (예: 「인천 연수구」) */
  regionSuggestions: string[];
  /** 지금 목록에 보이는 유입경로 이름 */
  sourceOptions: string[];
  hasInspectionModule: boolean;
  saving?: boolean;
  onSave: (next: InquiryListDisplaySettings) => void;
  onClose: () => void;
}) {
  const [tab, setTab] = useState<Tab>('regions');
  const [draft, setDraft] = useState<InquiryListDisplaySettings>(initial);
  const [keyword, setKeyword] = useState('');
  const [amountText, setAmountText] = useState('');
  useEffect(() => {
    if (open) {
      setDraft(initial);
      setKeyword('');
      setAmountText(initial.amountRule.minWon ? String(initial.amountRule.minWon) : '');
    }
  }, [open, initial]);

  const columnKeys = useMemo(
    () => normalizeInquiryColumnOrder(draft.columnOrder).filter((k) => k !== 'inspection' || hasInspectionModule),
    [hasInspectionModule, draft.columnOrder],
  );
  const sourceList = useMemo(() => {
    const set = new Set<string>(sourceOptions);
    for (const k of Object.keys(draft.sourceColors)) set.add(k);
    return [...set].filter((x) => x && x !== '—');
  }, [sourceOptions, draft.sourceColors]);
  const suggestions = useMemo(() => {
    const used = new Set(draft.regionRules.map((r) => r.keyword.replace(/\s+/g, '')));
    return regionSuggestions.filter((s) => !used.has(s.replace(/\s+/g, ''))).slice(0, 24);
  }, [regionSuggestions, draft.regionRules]);

  if (!open) return null;

  const toggleColumn = (k: InquiryListColumnKey) =>
    setDraft((d) => ({
      ...d,
      hiddenColumns: d.hiddenColumns.includes(k) ? d.hiddenColumns.filter((x) => x !== k) : [...d.hiddenColumns, k],
    }));
  const moveColumn = (k: InquiryListColumnKey, dir: -1 | 1) =>
    setDraft((d) => {
      const order = normalizeInquiryColumnOrder(d.columnOrder);
      const visibleKeys = order.filter((x) => x !== 'inspection' || hasInspectionModule);
      const vi = visibleKeys.indexOf(k);
      const other = visibleKeys[vi + dir];
      if (vi < 0 || !other) return d;
      const a = order.indexOf(k);
      const b = order.indexOf(other);
      const next = [...order];
      next[a] = other;
      next[b] = k;
      return { ...d, columnOrder: next };
    });
  const setSourceColor = (label: string, c: InquiryHighlightColor | null) =>
    setDraft((d) => {
      const next = { ...d.sourceColors };
      if (c) next[label] = c;
      else delete next[label];
      return { ...d, sourceColors: next };
    });
  const patchRule = (id: string, patch: Partial<InquiryRegionRule>) =>
    setDraft((d) => ({ ...d, regionRules: d.regionRules.map((r) => (r.id === id ? { ...r, ...patch } : r)) }));
  const addRule = (kw: string) => {
    const k = kw.replace(/\s+/g, ' ').trim();
    if (!k) return;
    setDraft((d) => (d.regionRules.length >= 30 ? d : { ...d, regionRules: [...d.regionRules, newRule(k)] }));
    setKeyword('');
  };

  const tabs: [Tab, string][] = [
    ['regions', '지역 강조'],
    ['columns', '칸 보이기·순서'],
    ['brands', '브랜드·유입 색'],
    ['extra', '추천 강조·줄 간격'],
  ];

  return createPortal(
    <div
      className="modal-mobile-safe-overlay fixed inset-0 z-[80] flex items-end justify-center bg-slate-900/40 sm:items-center"
      role="presentation"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="inq-list-display-title"
        className="modal-mobile-fullscreen-panel flex h-[100dvh] w-full max-w-2xl flex-col overflow-hidden border border-slate-200 bg-white shadow-xl lg:h-auto lg:max-h-[90vh] lg:rounded-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <header className="flex shrink-0 items-center justify-between gap-2 border-b border-slate-200 px-3 py-2.5">
          <div className="min-w-0">
            <h2 id="inq-list-display-title" className="text-fluid-sm font-semibold text-slate-900">
              목록 보기 설정
            </h2>
            <p className="text-fluid-2xs text-slate-500">
              {canEdit ? '업체 직원 모두에게 똑같이 보여요.' : '관리자만 바꿀 수 있어요. 지금 설정을 볼 수만 있어요.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex size-10 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400"
            aria-label="닫기"
          >
            <LineMdIcon name="close" className="size-5" />
          </button>
        </header>
        <div role="tablist" aria-label="설정 종류" className="flex shrink-0 gap-1 overflow-x-auto border-b border-slate-100 px-3 py-2">
          {tabs.map(([k, label]) => (
            <button
              key={k}
              type="button"
              role="tab"
              aria-selected={tab === k}
              onClick={() => setTab(k)}
              className={`shrink-0 rounded-lg border px-3 py-1.5 text-fluid-2xs font-semibold ${
                tab === k ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              {label}
              {k === 'regions' && draft.regionRules.length ? ` ${draft.regionRules.length}` : ''}
              {k === 'columns' && draft.hiddenColumns.length ? ` · ${draft.hiddenColumns.length}개 숨김` : ''}
            </button>
          ))}
        </div>

        <div className="modal-form-scroll-surface min-h-0 flex-1 overflow-y-auto overscroll-contain">
        <fieldset disabled={!canEdit} className="m-0 min-w-0 space-y-3 border-0 px-3 py-3">
          {tab === 'regions' ? (
            <>
              <p className="text-fluid-2xs leading-snug text-slate-500">
                주소에 이 지역이 들어 있는 접수를 눈에 띄게 표시해요. 「강남구」처럼 구만 적어도 되고, 「인천 연수구」「송도」처럼 적어도 돼요.
              </p>
              <form
                className="flex gap-1.5"
                onSubmit={(e) => {
                  e.preventDefault();
                  addRule(keyword);
                }}
              >
                <input
                  value={keyword}
                  onChange={(e) => setKeyword(e.target.value)}
                  placeholder="지역 이름 (예: 강남구)"
                  aria-label="강조할 지역 이름"
                  className="min-h-9 min-w-0 flex-1 rounded-lg border border-slate-300 px-2.5 text-fluid-xs focus:border-slate-500 focus:outline-none focus:ring-2 focus:ring-slate-200"
                />
                <button
                  type="submit"
                  disabled={!keyword.trim()}
                  className="min-h-9 shrink-0 rounded-lg bg-slate-900 px-3 text-fluid-2xs font-semibold text-white hover:bg-slate-800 disabled:opacity-40"
                >
                  추가
                </button>
              </form>
              {suggestions.length ? (
                <div>
                  <p className="mb-1 text-[10px] font-semibold text-slate-500">지금 목록에 있는 지역에서 고르기</p>
                  <div className="flex flex-wrap gap-1">
                    {suggestions.map((s) => (
                      <button
                        key={s}
                        type="button"
                        onClick={() => addRule(s)}
                        className="rounded-full border border-slate-300 bg-white px-2 py-0.5 text-[11px] text-slate-700 hover:bg-slate-50"
                      >
                        + {s}
                      </button>
                    ))}
                  </div>
                </div>
              ) : null}
              {draft.regionRules.length === 0 ? (
                <p className="rounded-lg border border-dashed border-slate-200 bg-slate-50 px-3 py-6 text-center text-fluid-2xs text-slate-500">
                  아직 강조하는 지역이 없어요.
                </p>
              ) : (
                <ul className="space-y-2">
                  {draft.regionRules.map((r, i) => (
                    <li key={r.id} className="space-y-2 rounded-xl border border-slate-200 p-2.5">
                      <div className="flex items-center gap-2">
                        <span className="text-[10px] tabular-nums text-slate-400" title="위에 있는 규칙이 먼저 적용돼요">
                          {i + 1}
                        </span>
                        <input
                          value={r.keyword}
                          onChange={(e) => patchRule(r.id, { keyword: e.target.value })}
                          aria-label="지역 이름"
                          className="min-h-8 min-w-0 flex-1 rounded-lg border border-slate-300 px-2 text-fluid-xs font-semibold"
                        />
                        <span className={`shrink-0 text-fluid-xs ${regionTextClass(r)}`}>미리보기 {r.keyword}</span>
                        <button
                          type="button"
                          onClick={() => setDraft((d) => ({ ...d, regionRules: d.regionRules.filter((x) => x.id !== r.id) }))}
                          className="shrink-0 rounded-lg border border-slate-300 px-2 py-1 text-[10px] text-slate-600 hover:bg-slate-50"
                        >
                          빼기
                        </button>
                      </div>
                      <div className="grid gap-2 sm:grid-cols-[4.5rem_1fr] sm:items-center">
                        <span className="text-[10px] font-semibold text-slate-500">글자색</span>
                        <ColorDots label="글자색" value={r.textColor} allowNone onChange={(c) => patchRule(r.id, { textColor: c })} />
                        <span className="text-[10px] font-semibold text-slate-500">배경색</span>
                        <ColorDots label="배경색" value={r.bgColor} allowNone onChange={(c) => patchRule(r.id, { bgColor: c })} />
                        <span className="text-[10px] font-semibold text-slate-500">모양</span>
                        <div className="flex flex-wrap gap-1">
                          <Toggle on={r.bold} onChange={(v) => patchRule(r.id, { bold: v })}>
                            <b>두껍게</b>
                          </Toggle>
                          <Toggle on={r.underline} onChange={(v) => patchRule(r.id, { underline: v })}>
                            <span className="underline">밑줄</span>
                          </Toggle>
                        </div>
                        <span className="text-[10px] font-semibold text-slate-500">배경 범위</span>
                        <div className="flex flex-wrap gap-1">
                          <Toggle on={r.scope === 'address'} onChange={() => patchRule(r.id, { scope: 'address' })}>
                            주소 칸만
                          </Toggle>
                          <Toggle on={r.scope === 'row'} onChange={() => patchRule(r.id, { scope: 'row' })}>
                            줄 전체
                          </Toggle>
                        </div>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </>
          ) : null}

          {tab === 'columns' ? (
            <>
              <p className="text-fluid-2xs leading-snug text-slate-500">
                끄면 목록에서 그 칸이 빠지고 나머지 칸이 넓어져요. ▲▼로 순서를 바꿔요(위가 왼쪽). 「접수일」은 늘 맨 앞, 「작업」은 늘 맨 뒤예요.
              </p>
              <ol className="space-y-1">
                {columnKeys.map((k, i) => {
                  const on = !draft.hiddenColumns.includes(k);
                  return (
                    <li
                      key={k}
                      className={`flex items-center gap-2 rounded-lg border px-2 py-1 ${on ? 'border-slate-200 bg-white' : 'border-dashed border-slate-200 bg-slate-50'}`}
                    >
                      <span className="w-5 text-right text-[10px] tabular-nums text-slate-400">{i + 1}</span>
                      <span className={`min-w-0 flex-1 text-fluid-xs font-medium ${on ? 'text-slate-900' : 'text-slate-400 line-through'}`}>
                        {INQUIRY_LIST_COLUMN_LABEL[k]}
                      </span>
                      <Toggle on={on} onChange={() => toggleColumn(k)}>
                        {on ? '보임' : '숨김'}
                      </Toggle>
                      <button
                        type="button"
                        onClick={() => moveColumn(k, -1)}
                        disabled={i === 0}
                        aria-label={`${INQUIRY_LIST_COLUMN_LABEL[k]} 앞으로`}
                        className="inline-flex size-8 items-center justify-center rounded-lg border border-slate-300 text-[11px] text-slate-700 hover:bg-slate-50 disabled:opacity-30"
                      >
                        ▲
                      </button>
                      <button
                        type="button"
                        onClick={() => moveColumn(k, 1)}
                        disabled={i === columnKeys.length - 1}
                        aria-label={`${INQUIRY_LIST_COLUMN_LABEL[k]} 뒤로`}
                        className="inline-flex size-8 items-center justify-center rounded-lg border border-slate-300 text-[11px] text-slate-700 hover:bg-slate-50 disabled:opacity-30"
                      >
                        ▼
                      </button>
                    </li>
                  );
                })}
              </ol>
              <button
                type="button"
                onClick={() => setDraft((d) => ({ ...d, columnOrder: [...INQUIRY_LIST_COLUMN_KEYS], hiddenColumns: [] }))}
                className="rounded-lg border border-slate-300 px-2.5 py-1 text-[11px] text-slate-600 hover:bg-slate-50"
              >
                처음 순서로 되돌리기
              </button>
            </>
          ) : null}

          {tab === 'brands' ? (
            <>
              <p className="text-fluid-2xs leading-snug text-slate-500">
                접수일 아래 브랜드 표시 색이에요. 고르지 않으면 브랜드끼리 서로 다른 색이 자동으로 정해져요.
              </p>
              {brands.length === 0 ? (
                <p className="text-fluid-2xs text-slate-500">브랜드가 없어요.</p>
              ) : (
                <ul className="space-y-2">
                  {brands.map((b) => {
                    const cur = draft.brandColors[b.id] ?? null;
                    return (
                      <li key={b.id} className="space-y-1.5 rounded-xl border border-slate-200 p-2.5">
                        <p className="text-fluid-xs font-semibold text-slate-900">{b.name}</p>
                        <div className="flex flex-wrap items-center gap-1" role="radiogroup" aria-label={`${b.name} 색`}>
                          <button
                            type="button"
                            role="radio"
                            aria-checked={cur == null}
                            onClick={() =>
                              setDraft((d) => {
                                const next = { ...d.brandColors };
                                delete next[b.id];
                                return { ...d, brandColors: next };
                              })
                            }
                            className={`h-6 rounded-full border px-2 text-[10px] ${cur == null ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-300 bg-white text-slate-600'}`}
                          >
                            자동
                          </button>
                          {BRAND_KEYS.map((k) => (
                            <button
                              key={k}
                              type="button"
                              role="radio"
                              aria-checked={cur === k}
                              aria-label={BRAND_LABEL[k]}
                              title={BRAND_LABEL[k]}
                              onClick={() => setDraft((d) => ({ ...d, brandColors: { ...d.brandColors, [b.id]: k } }))}
                              className={`size-6 rounded-full ${BRAND_SWATCH[k]} ${cur === k ? 'ring-2 ring-slate-900 ring-offset-2' : ''}`}
                            />
                          ))}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
              <div className="space-y-2 border-t border-slate-100 pt-3">
                <p className="text-fluid-xs font-semibold text-slate-900">유입경로 색</p>
                <p className="text-[11px] text-slate-500">「유입」 칸 글자에 색을 칠해요. 숨고·미소·전화처럼 경로마다 구분할 때 써요.</p>
                {sourceList.length === 0 ? (
                  <p className="text-fluid-2xs text-slate-500">지금 목록에 유입경로가 없어요.</p>
                ) : (
                  <ul className="space-y-1.5">
                    {sourceList.map((label) => {
                      const cur = draft.sourceColors[label] ?? null;
                      return (
                        <li key={label} className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-200 px-2 py-1.5">
                          <span className="w-20 shrink-0 truncate text-fluid-xs font-semibold text-slate-900" title={label}>
                            {label}
                          </span>
                          <ColorDots label={`${label} 색`} value={cur} allowNone onChange={(c) => setSourceColor(label, c)} />
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            </>
          ) : null}

          {tab === 'extra' ? (
            <>
              <p className="text-fluid-2xs leading-snug text-slate-500">놓치기 쉬운 건을 목록에서 바로 보이게 해요.</p>
              <div className="space-y-2 rounded-xl border border-slate-200 p-2.5">
                <p className="text-fluid-xs font-semibold text-slate-900">예약일이 가까운 건</p>
                <p className="text-[11px] text-slate-500">예약일이 오늘부터 이 날수 안이면 예약일을 빨갛고 두껍게 표시해요.</p>
                <div className="flex flex-wrap gap-1">
                  {[0, 1, 2, 3, 5, 7].map((n) => (
                    <Toggle key={n} on={draft.soonDays === n} onChange={() => setDraft((d) => ({ ...d, soonDays: n }))}>
                      {n === 0 ? '끔' : n === 1 ? '오늘·내일' : `${n}일 안`}
                    </Toggle>
                  ))}
                </div>
              </div>
              <div className="space-y-2 rounded-xl border border-slate-200 p-2.5">
                <p className="text-fluid-xs font-semibold text-slate-900">팀장이 안 정해진 예약</p>
                <p className="text-[11px] text-slate-500">고객이 발주서를 내서 「접수」 상태가 됐는데 팀장이 비어 있으면 팀장 칸을 빨갛게 표시해요.</p>
                <Toggle on={draft.highlightUnassignedLeader} onChange={(v) => setDraft((d) => ({ ...d, highlightUnassignedLeader: v }))}>
                  {draft.highlightUnassignedLeader ? '켜짐' : '꺼짐'}
                </Toggle>
              </div>
              <div className="space-y-2 rounded-xl border border-slate-200 p-2.5">
                <p className="text-fluid-xs font-semibold text-slate-900">특이사항 있는 건</p>
                <p className="text-[11px] text-slate-500">고객이 발주서에 특이사항을 적은 건의 특이사항 칸을 노랗게 표시해요.</p>
                <Toggle on={draft.highlightNotes} onChange={(v) => setDraft((d) => ({ ...d, highlightNotes: v }))}>
                  {draft.highlightNotes ? '켜짐' : '꺼짐'}
                </Toggle>
              </div>
              <div className="space-y-2 rounded-xl border border-slate-200 p-2.5">
                <p className="text-fluid-xs font-semibold text-slate-900">큰 금액 건</p>
                <p className="text-[11px] text-slate-500">총 금액이 이 이상이면 고객 칸에 색과 💰 표시를 해요. 비워 두면 꺼져요.</p>
                <div className="flex flex-wrap items-center gap-1.5">
                  <input
                    inputMode="numeric"
                    value={amountText ? Number(amountText).toLocaleString('ko-KR') : ''}
                    onChange={(e) => {
                      const digits = e.target.value.replace(/[^0-9]/g, '').slice(0, 9);
                      setAmountText(digits);
                      setDraft((d) => ({ ...d, amountRule: { ...d.amountRule, minWon: digits ? Number(digits) : 0 } }));
                    }}
                    placeholder="예: 500,000"
                    aria-label="강조할 최소 금액(원)"
                    className="min-h-8 w-32 rounded-lg border border-slate-300 px-2 text-right text-fluid-xs tabular-nums"
                  />
                  <span className="text-fluid-2xs text-slate-600">원 이상</span>
                  {[300000, 500000, 1000000].map((n) => (
                    <button
                      key={n}
                      type="button"
                      onClick={() => {
                        setAmountText(String(n));
                        setDraft((d) => ({ ...d, amountRule: { ...d.amountRule, minWon: n } }));
                      }}
                      className="rounded-full border border-slate-300 px-2 py-0.5 text-[11px] text-slate-600 hover:bg-slate-50"
                    >
                      {n / 10000}만
                    </button>
                  ))}
                </div>
                <ColorDots
                  label="큰 금액 색"
                  value={draft.amountRule.color}
                  onChange={(c) => {
                    if (c) setDraft((d) => ({ ...d, amountRule: { ...d.amountRule, color: c } }));
                  }}
                />
                <Toggle on={draft.amountRule.bold} onChange={(v) => setDraft((d) => ({ ...d, amountRule: { ...d.amountRule, bold: v } }))}>
                  <b>두껍게</b>
                </Toggle>
              </div>
              <div className="space-y-2 rounded-xl border border-slate-200 p-2.5">
                <p className="text-fluid-xs font-semibold text-slate-900">줄 간격</p>
                <p className="text-[11px] text-slate-500">촘촘히 하면 한 화면에 더 많은 건이 보여요.</p>
                <div className="flex flex-wrap gap-1">
                  {(['compact', 'normal', 'relaxed'] as InquiryListDensity[]).map((k) => (
                    <Toggle key={k} on={draft.density === k} onChange={() => setDraft((d) => ({ ...d, density: k }))}>
                      {INQUIRY_LIST_DENSITY_LABEL[k]}
                    </Toggle>
                  ))}
                </div>
              </div>
            </>
          ) : null}
        </fieldset>
        </div>

        <label className="flex shrink-0 cursor-pointer items-start gap-2 border-t border-slate-200 bg-slate-50 px-3 py-2">
          <input
            type="checkbox"
            className="mt-0.5 size-4 shrink-0 accent-slate-900"
            checked={draft.applyToSchedule}
            disabled={!canEdit}
            onChange={(e) => setDraft((d) => ({ ...d, applyToSchedule: e.target.checked }))}
          />
          <span className="min-w-0">
            <span className="block text-fluid-xs font-semibold text-slate-900">스케쥴 목록에도 반영</span>
            <span className="block text-[11px] leading-snug text-slate-500">
              브랜드 색 · 지역 강조 · 큰 금액 표시를 스케쥴 메뉴의 날짜별 목록에도 똑같이 보여 줘요.
            </span>
          </span>
        </label>
        <footer className="flex shrink-0 gap-2 border-t border-slate-200 px-3 py-2.5">
          <button
            type="button"
            onClick={onClose}
            className="min-h-10 flex-1 rounded-lg border border-slate-300 bg-white px-3 text-fluid-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            닫기
          </button>
          {canEdit ? (
            <button
              type="button"
              disabled={saving}
              onClick={() => onSave(draft)}
              className="min-h-10 flex-[2] rounded-lg bg-slate-900 px-3 text-fluid-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
            >
              {saving ? '저장 중…' : '저장하고 목록에 적용'}
            </button>
          ) : null}
        </footer>
      </div>
    </div>,
    document.body,
  );
}
