import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Button } from '../ui/Button';
import { SegmentedControl } from '../ui/SegmentedControl';
import { toast } from '../ui/Toast';

export type LearnedPart = 'price' | 'extra' | 'explain' | 'guideline';
/** 정리표 한 줄 */
export type LearnedRow = {
  key: string;
  part: LearnedPart;
  name: string;
  cond?: string;
  amount?: string;
  off?: boolean;
  /** 여기서 말로 고칠 수 없는 줄 — 이유(기록만 본다) */
  readOnly?: string;
};
export type LearnedLogLine = { part: LearnedPart; key: string; text: string };
export type LearnedLog = { id: string; userName: string | null; source: string; instruction: string | null; lines: LearnedLogLine[]; createdAt: string };
/** 「이렇게 바꿔 줘」에 대한 답 — changes 가 있으면 적용할 수 있다 */
export type LearnedProposal<P> = { reply: string; changes: string[]; choices?: string[]; payload: P };

const PART_LABEL: Record<LearnedPart, string> = { price: '가격', extra: '추가', explain: '설명', guideline: '지침' };
const PART_TONE: Record<LearnedPart, string> = { price: 'bg-blue-50 text-blue-900', extra: 'bg-amber-50 text-amber-900', explain: 'bg-slate-100 text-slate-700', guideline: 'bg-violet-50 text-violet-900' };

function fmtWhen(iso: string): string {
  return new Date(iso).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false });
}

/**
 * 배운 내용 — 한눈에 보는 정리표(가격·추가·설명)와 히스토리.
 * 표의 줄을 누르면 팝업이 뜨고, 맨 위 칸에 「이렇게 바꿔 줘」를 적어 바로 고친다. 그 아래에 그 항목이 바뀌어 온 기록이 나온다.
 */
export function LearnedBoard<P>({
  rows,
  logs,
  canEdit,
  partHelp,
  propose,
  apply,
  footer,
}: {
  rows: LearnedRow[];
  logs: LearnedLog[];
  canEdit: boolean;
  partHelp?: Partial<Record<LearnedPart, string>>;
  propose: (row: LearnedRow, instruction: string) => Promise<LearnedProposal<P> | null>;
  apply: (row: LearnedRow, payload: P, instruction: string) => Promise<boolean>;
  footer?: ReactNode;
}) {
  const [tab, setTab] = useState<'table' | 'history'>('table');
  const [openKey, setOpenKey] = useState<string | null>(null);
  const historyOf = useMemo(() => {
    const map = new Map<string, { log: LearnedLog; line: LearnedLogLine }[]>();
    for (const log of logs) for (const line of log.lines) map.set(line.key, [...(map.get(line.key) ?? []), { log, line }]);
    return map;
  }, [logs]);
  const openRow = rows.find((r) => r.key === openKey) ?? null;

  return (
    <div className="flex flex-col gap-3">
      <SegmentedControl
        ariaLabel="배운 내용 보기"
        value={tab}
        onChange={(v) => setTab(v as 'table' | 'history')}
        options={[
          { value: 'table', label: `정리표 ${rows.length}` },
          { value: 'history', label: `히스토리 ${logs.length}` },
        ]}
      />

      {tab === 'table' ? (
        <>
          <p className="text-fluid-2xs leading-relaxed text-slate-500">지금 따르는 결론이에요. 줄을 누르면 그 항목이 바뀌어 온 기록이 뜨고, 맨 위 칸에 고칠 말을 적어 바로 바꿀 수 있어요.</p>
          <div className="overflow-x-auto rounded-xl border border-slate-200">
            <table className="w-full min-w-[30rem] border-collapse text-left text-fluid-xs">
              <thead>
                <tr className="bg-slate-50 text-fluid-2xs text-slate-500">
                  <th scope="col" className="w-16 whitespace-nowrap px-2.5 py-2 font-semibold">
                    구분
                  </th>
                  <th scope="col" className="px-2.5 py-2 font-semibold">
                    항목
                  </th>
                  <th scope="col" className="px-2.5 py-2 font-semibold">
                    조건
                  </th>
                  <th scope="col" className="w-28 px-2.5 py-2 text-right font-semibold">
                    금액
                  </th>
                  <th scope="col" className="hidden w-32 px-2.5 py-2 font-semibold md:table-cell">
                    마지막으로 바뀜
                  </th>
                </tr>
              </thead>
              <tbody>
                {(['price', 'extra', 'explain'] as LearnedPart[]).map((part) => {
                  const list = rows.filter((r) => r.part === part);
                  if (list.length === 0) {
                    return (
                      <tr key={part} className="border-t border-slate-100">
                        <td className="px-2.5 py-2 align-top">
                          <span className={`whitespace-nowrap rounded-full px-2 py-0.5 text-fluid-2xs font-semibold ${PART_TONE[part]}`}>{PART_LABEL[part]}</span>
                        </td>
                        <td colSpan={4} className="px-2.5 py-2 text-slate-400">
                          아직 배운 것이 없어요.{partHelp?.[part] ? ` (${partHelp[part]})` : ''}
                        </td>
                      </tr>
                    );
                  }
                  return list.map((row, i) => {
                    const last = historyOf.get(row.key)?.[0];
                    return (
                      <tr
                        key={row.key}
                        onClick={() => setOpenKey(row.key)}
                        className={`cursor-pointer border-t border-slate-100 hover:bg-blue-50 ${row.off ? 'text-slate-400' : 'text-slate-900'}`}
                      >
                        <td className="px-2.5 py-2 align-top">
                          {i === 0 ? <span className={`whitespace-nowrap rounded-full px-2 py-0.5 text-fluid-2xs font-semibold ${PART_TONE[part]}`}>{PART_LABEL[part]}</span> : null}
                        </td>
                        <td className="max-w-[18rem] px-2.5 py-2 align-top">
                          <button type="button" className="line-clamp-2 break-words text-left font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400" title={row.name}>
                            {row.name}
                          </button>
                          {row.off ? <span className="ml-1 rounded-full bg-slate-200 px-1.5 py-0.5 text-fluid-2xs font-semibold text-slate-600">꺼짐</span> : null}
                        </td>
                        <td className="max-w-[18rem] px-2.5 py-2 align-top">
                          <span className="line-clamp-2 break-words text-slate-600" title={row.cond}>
                            {row.cond || '—'}
                          </span>
                        </td>
                        <td className="whitespace-nowrap px-2.5 py-2 text-right align-top font-semibold tabular-nums">{row.amount || '—'}</td>
                        <td className="hidden whitespace-nowrap px-2.5 py-2 align-top text-fluid-2xs text-slate-500 md:table-cell">{last ? `${fmtWhen(last.log.createdAt)} · ${last.log.userName ?? '—'}` : '—'}</td>
                      </tr>
                    );
                  });
                })}
              </tbody>
            </table>
          </div>
        </>
      ) : logs.length === 0 ? (
        <p className="rounded-xl bg-slate-50 px-3 py-3 text-fluid-xs text-slate-500">아직 기록이 없어요. 지금부터 가르치거나 고치면 여기에 남아요.</p>
      ) : (
        <ol className="flex flex-col gap-1.5">
          {logs.map((log) => (
            <li key={log.id} className="rounded-xl bg-slate-50 px-3 py-2 text-fluid-xs">
              <p className="text-fluid-2xs text-slate-500">
                <span className="font-semibold tabular-nums text-slate-700">{fmtWhen(log.createdAt)}</span> · {log.userName ?? '—'} · {log.source}
              </p>
              {log.instruction ? <p className="mt-0.5 whitespace-pre-wrap break-words text-slate-600">시킨 말: {log.instruction}</p> : null}
              <ul className="mt-1 flex flex-col gap-0.5">
                {log.lines.map((line, i) => (
                  <li key={i} className="flex items-start gap-1.5 text-slate-900">
                    <span className={`mt-0.5 shrink-0 rounded-full px-1.5 py-0.5 text-fluid-2xs font-semibold ${PART_TONE[line.part] ?? PART_TONE.explain}`}>{PART_LABEL[line.part] ?? '설명'}</span>
                    <span className="min-w-0 break-words">{line.text}</span>
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ol>
      )}
      {footer}

      {openRow ? (
        <RowModal
          key={openRow.key}
          row={openRow}
          history={historyOf.get(openRow.key) ?? []}
          canEdit={canEdit}
          onClose={() => setOpenKey(null)}
          propose={(text) => propose(openRow, text)}
          apply={(payload, text) => apply(openRow, payload, text)}
        />
      ) : null}
    </div>
  );
}

function RowModal<P>({
  row,
  history,
  canEdit,
  onClose,
  propose,
  apply,
}: {
  row: LearnedRow;
  history: { log: LearnedLog; line: LearnedLogLine }[];
  canEdit: boolean;
  onClose: () => void;
  propose: (instruction: string) => Promise<LearnedProposal<P> | null>;
  apply: (payload: P, instruction: string) => Promise<boolean>;
}) {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [proposal, setProposal] = useState<LearnedProposal<P> | null>(null);
  const [applied, setApplied] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const ask = async (override?: string) => {
    const body = (override ?? text).trim();
    if (!body || busy) return;
    if (override) setText(override);
    setBusy(true);
    try {
      setProposal(await propose(body));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : '답을 받지 못했어요. 다시 눌러 주세요.');
    } finally {
      setBusy(false);
    }
  };
  const doApply = async () => {
    if (!proposal?.changes.length || busy) return;
    setBusy(true);
    const ok = await apply(proposal.payload, text.trim());
    setBusy(false);
    if (ok) {
      setApplied(true);
      setProposal(null);
      setText('');
    }
  };
  const editable = canEdit && !row.readOnly;

  return (
    <div
      className="fixed inset-0 z-[900] flex items-end justify-center bg-black/40 sm:items-center"
      style={{ padding: 'max(12px, env(safe-area-inset-top, 0px)) max(12px, env(safe-area-inset-right, 0px)) max(12px, env(safe-area-inset-bottom, 0px)) max(12px, env(safe-area-inset-left, 0px))' }}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div role="dialog" aria-modal="true" aria-label={row.name} className="flex max-h-full w-full max-w-lg flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
        <header className="flex items-start gap-3 border-b border-slate-100 px-4 py-3">
          <div className="min-w-0 flex-1">
            <p className="text-fluid-2xs font-semibold text-slate-500">
              {PART_LABEL[row.part]}
              {row.off ? ' · 꺼짐' : ''}
            </p>
            <h3 className="break-words text-fluid-sm font-bold text-slate-900">
              {row.name}
              {row.amount ? <span className="ml-2 tabular-nums text-blue-800">{row.amount}</span> : null}
            </h3>
            {row.cond ? <p className="mt-0.5 break-words text-fluid-2xs text-slate-500">{row.cond}</p> : null}
          </div>
          <Button size="sm" onClick={onClose}>
            닫기
          </Button>
        </header>
        <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-4 py-3">
          {editable ? (
            <div className="flex flex-col gap-2">
              <label className="text-fluid-2xs font-bold text-slate-700" htmlFor="learned-fix">
                이렇게 바꿔 줘
              </label>
              <textarea
                id="learned-fix"
                autoFocus
                rows={2}
                maxLength={1000}
                value={text}
                onChange={(e) => {
                  setText(e.target.value);
                  setProposal(null);
                  setApplied(false);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                    e.preventDefault();
                    if (proposal?.changes.length) void doApply();
                    else void ask();
                  }
                }}
                placeholder="예: 금액을 3만원으로 바꿔 / 이 줄은 꺼 줘 / 25평 이상일 때만 적용해"
                className="w-full resize-y rounded-lg bg-slate-100 px-3 py-2 text-fluid-sm leading-relaxed text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-300"
              />
              {proposal ? (
                <div className="rounded-lg bg-amber-50 px-3 py-2.5 text-fluid-xs ring-1 ring-inset ring-amber-300">
                  {proposal.reply ? <p className="whitespace-pre-wrap leading-relaxed text-slate-800">{proposal.reply}</p> : null}
                  {proposal.changes.length ? (
                    <>
                      <p className="mt-1 text-fluid-2xs font-bold text-amber-900">이렇게 바뀌어요</p>
                      <ul className="flex flex-col gap-0.5">
                        {proposal.changes.map((c, i) => (
                          <li key={i} className="break-words text-slate-900">
                            · {c}
                          </li>
                        ))}
                      </ul>
                    </>
                  ) : !proposal.choices?.length ? (
                    <p className="mt-1 text-fluid-2xs text-slate-600">바꿀 내용을 정하지 못했어요. 조금 더 자세히 적어 주세요.</p>
                  ) : null}
                  {proposal.choices?.length ? (
                    <div className="mt-1.5 flex flex-wrap gap-1">
                      {proposal.choices.map((c) => (
                        <Button key={c} size="sm" disabled={busy} onClick={() => void ask(`${text.trim()} — ${c}`)}>
                          {c}
                        </Button>
                      ))}
                    </div>
                  ) : null}
                </div>
              ) : null}
              {applied ? <p className="text-fluid-2xs font-bold text-emerald-700">적용했어요. 아래 기록에 남았어요.</p> : null}
              <div className="flex flex-wrap gap-2">
                {proposal?.changes.length ? (
                  <Button variant="primary" size="sm" disabled={busy} onClick={() => void doApply()}>
                    {busy ? '적용하는 중…' : '적용'}
                  </Button>
                ) : (
                  <Button variant="primary" size="sm" disabled={busy || !text.trim()} onClick={() => void ask()}>
                    {busy ? '생각하는 중…' : '바뀔 내용 보기'}
                  </Button>
                )}
              </div>
            </div>
          ) : (
            <p className="rounded-lg bg-slate-50 px-3 py-2 text-fluid-2xs text-slate-600">{row.readOnly ?? '이 줄은 관리자만 고칠 수 있어요.'}</p>
          )}
          <div>
            <p className="mb-1 text-fluid-2xs font-bold text-slate-700">이 항목이 바뀌어 온 기록 {history.length}</p>
            {history.length ? (
              <ol className="flex flex-col gap-1.5">
                {history.map(({ log, line }, i) => (
                  <li key={i} className="rounded-lg bg-slate-50 px-3 py-2 text-fluid-xs text-slate-800">
                    <span className="text-fluid-2xs text-slate-500">
                      <span className="font-semibold tabular-nums text-slate-700">{fmtWhen(log.createdAt)}</span> · {log.userName ?? '—'} · {log.source}
                    </span>
                    <span className="block break-words">{line.text}</span>
                    {log.instruction ? <span className="block break-words text-fluid-2xs text-slate-500">시킨 말: {log.instruction}</span> : null}
                  </li>
                ))}
              </ol>
            ) : (
              <p className="rounded-lg bg-slate-50 px-3 py-2 text-fluid-2xs text-slate-500">아직 바뀐 기록이 없어요. 기록은 오늘부터 쌓여요.</p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
