import { useCallback, useEffect, useRef, useState } from 'react';
import type { SoomgoMessagePresetDto } from '@shared/soomgoMessagePresets';
import {
  fetchTelecrmSoomgoMessagePresets,
  fetchTelecrmSoomgoPresetUseStates,
  markTelecrmSoomgoPresetUsed,
  type SoomgoPresetUseState,
} from '../../api/telecrmSoomgoMessagePresets';
import { getToken } from '../../stores/auth';
import { copyQuoteText, saveQuoteImages } from './quoteClipboard';

type Row = SoomgoMessagePresetDto & SoomgoPresetUseState;

/** 번호 줄에 올리는 최대 개수 (옆으로 넘겨 본다) */
const MAX_CHIPS = 12;

/**
 * 모바일 CRM 「견적」 화면 위쪽 — 내 문구 번호 줄.
 * 번호를 누르면 그 문구가 바로 복사된다. 여러 개로 이어진 문구는 다시 누르면 다음 글.
 * 순서: ⭐즐겨찾기 → 많이 쓴 순 → 최근 쓴 순 (내 문구 메뉴와 같은 기준).
 */
export function QuoteQuickPhrases({
  onToast,
  onOpenAll,
}: {
  onToast: (message: string) => void;
  onOpenAll: () => void;
}) {
  const [rows, setRows] = useState<Row[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [progress, setProgress] = useState<Record<string, number>>({});
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const timer = useRef<number | null>(null);

  const load = useCallback(async () => {
    const token = getToken();
    if (!token) return;
    try {
      const [presetRes, states] = await Promise.all([
        fetchTelecrmSoomgoMessagePresets(token, { scope: 'work' }),
        fetchTelecrmSoomgoPresetUseStates(token),
      ]);
      const byId = new Map(states.map((state) => [state.presetId, state]));
      const usedAt = (row: Row) => (row.lastUsedAt ? Date.parse(row.lastUsedAt) : 0);
      const list: Row[] = presetRes.presets
        .filter((preset) => !preset.triggerKind && preset.steps.length > 0)
        .map((preset) => ({
          ...preset,
          presetId: preset.id,
          favorite: byId.get(preset.id)?.favorite ?? false,
          useCount: byId.get(preset.id)?.useCount ?? 0,
          lastUsedAt: byId.get(preset.id)?.lastUsedAt ?? null,
        }))
        .sort((a, b) => {
          if (a.favorite !== b.favorite) return a.favorite ? -1 : 1;
          if (a.useCount !== b.useCount) return b.useCount - a.useCount;
          return usedAt(b) - usedAt(a);
        })
        .slice(0, MAX_CHIPS);
      setRows(list);
    } catch {
      setRows([]);
    } finally {
      setLoaded(true);
    }
  }, []);

  useEffect(() => {
    void load();
    return () => {
      if (timer.current != null) window.clearTimeout(timer.current);
    };
  }, [load]);

  const copy = async (row: Row) => {
    const index = progress[row.id] ?? 0;
    const step = row.steps[index] ?? row.steps[0];
    if (!step) return;
    let ok = false;
    if (step.type === 'text') ok = await copyQuoteText(step.text);
    else {
      const saved = await saveQuoteImages(step.urls);
      ok = saved === 'shared' || saved === 'opened';
    }
    if (!ok) {
      onToast('복사하지 못했어요. 내 문구에서 펼쳐 길게 눌러 주세요.');
      return;
    }
    if (index === 0) {
      const token = getToken();
      if (token) void markTelecrmSoomgoPresetUsed(token, row.id).catch(() => undefined);
    }
    const total = row.steps.length;
    setProgress((prev) => ({ ...prev, [row.id]: index + 1 >= total ? 0 : index + 1 }));
    setCopiedId(row.id);
    if (timer.current != null) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setCopiedId(null), 1600);
    const part = total > 1 ? ` (${index + 1}/${total})` : '';
    onToast(`「${row.label}」${part} ${step.type === 'text' ? '복사했어요' : '사진 저장했어요'}`);
  };

  if (loaded && rows.length === 0) {
    return (
      <div className="flex items-center gap-2 border-b border-[#e6ebf2] bg-white px-3 py-2">
        <span className="min-w-0 flex-1 text-fluid-2xs text-slate-500">
          내 문구를 만들면 여기서 번호로 바로 복사할 수 있어요.
        </span>
        <button type="button" onClick={onOpenAll} className="shrink-0 text-fluid-2xs font-semibold text-[#1f4fb8]">
          내 문구
        </button>
      </div>
    );
  }

  return (
    <div className="flex items-stretch border-b border-[#e6ebf2] bg-white px-1.5 pb-0.5 pt-1">
      <div className="flex min-w-0 flex-1 overflow-x-auto" aria-label="내 문구 바로 복사">
        {!loaded
          ? Array.from({ length: 6 }, (_, i) => (
              <span key={i} className="flex w-[50px] shrink-0 flex-col items-center justify-center gap-0.5 py-0.5">
                <span className="h-6 w-6 rounded-full bg-slate-100" />
                <span className="h-2 w-8 rounded bg-slate-100" />
              </span>
            ))
          : rows.map((row, i) => {
              const on = copiedId === row.id;
              const step = progress[row.id] ?? 0;
              const name = !on && step > 0 && row.steps.length > 1 ? `다음 ${step + 1}/${row.steps.length}` : row.label;
              const dot = on
                ? 'bg-emerald-700 text-white'
                : row.favorite
                  ? 'bg-[#121828] text-white'
                  : 'border border-[#d6deea] bg-[#eef2f8] text-[#1f4fb8]';
              return (
                <button
                  key={row.id}
                  type="button"
                  onClick={() => void copy(row)}
                  aria-label={`${i + 1}번 ${row.label} 복사`}
                  className="flex min-h-[46px] w-[50px] shrink-0 flex-col items-center justify-center gap-0.5 rounded-lg py-0.5 active:bg-sky-50"
                >
                  <span
                    className={`flex h-6 w-6 items-center justify-center rounded-full text-[12px] font-bold tabular-nums ${dot}`}
                  >
                    {on ? '✓' : i + 1}
                  </span>
                  <span className="max-w-[48px] truncate text-[10px] leading-tight text-slate-700">{name}</span>
                </button>
              );
            })}
      </div>
      <button
        type="button"
        onClick={onOpenAll}
        aria-label="내 문구 전체 보기"
        className="flex min-h-[44px] w-9 shrink-0 flex-col items-center justify-center gap-0.5 border-l border-[#e6ebf2] text-[#1f4fb8]"
      >
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
          <path d="M4 6h16M4 12h16M4 18h10" />
        </svg>
        <span className="text-[10px]">전체</span>
      </button>
    </div>
  );
}
