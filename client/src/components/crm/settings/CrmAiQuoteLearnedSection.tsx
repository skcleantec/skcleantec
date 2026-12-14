import { useCallback, useEffect, useMemo, useState } from 'react';
import type {
  TelecrmAiQuoteChatReply,
  TelecrmAiQuoteCheckFieldDto,
  TelecrmAiQuoteLearnLine,
  TelecrmAiQuoteLearnLogDto,
  TelecrmAiQuoteRuleDto,
} from '@shared/telecrmQuoteCrewLearning';
import { telecrmAiQuoteRulePart } from '@shared/telecrmQuoteCrewLearning';
import type { TelecrmAreaRuleDto } from '@shared/telecrmAreaResolve';
import { getToken } from '../../../stores/auth';
import {
  TELECRM_AI_QUOTE_CHANGED_EVENT,
  applyTelecrmAiQuoteEdits,
  chatTelecrmAiQuoteRule,
  fetchTelecrmAiQuoteBaseRows,
  fetchTelecrmAiQuoteCheckFields,
  fetchTelecrmAiQuoteLearnLog,
  fetchTelecrmAiQuoteLoft,
  fetchTelecrmAiQuoteRules,
  fetchTelecrmAreaRules,
  notifyTelecrmAiQuoteChanged,
  saveTelecrmAiQuoteRule,
  type TelecrmAiQuoteBaseRowDto,
} from '../../../api/telecrmQuoteCrewLearning';
import { useCrmWorkBrand } from '../../../hooks/useCrmWorkBrand';
import { Button } from '../../ui/Button';
import { toast } from '../../ui/Toast';
import { SettingsCard } from './DeletePasswordModal';
import { formatWon } from './telecrmSettingsUi';
import { crmFieldClass } from '../crmUi';

type Part = 'price' | 'extra' | 'explain';
type Item = { key: string; part: Part; title: string; detail?: string; off?: boolean; /** 여기서 말로 고칠 수 없는 줄(기록만 본다) */ readOnly?: string };

const PART_LABEL: Record<Part, string> = { price: '가격', extra: '추가', explain: '설명' };
const PART_HELP: Record<Part, string> = {
  price: '기준표 금액과 최소·최대·정한 금액 규칙이에요.',
  extra: '더하거나 빼는 규칙, 복층 추가금, 접수란 체크 칸이에요.',
  explain: '평수를 어떻게 읽을지 정한 면적 기준이에요.',
};

function fmtWhen(iso: string): string {
  return new Date(iso).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false });
}

/**
 * 설정 → AI 견적 학습 — 지금 배운 내용을 가격·추가·설명으로 나눠 보여 주고, 줄마다 「이렇게 바꿔」로 고친다.
 * 아래에는 가르칠 때마다 무엇이 어떻게 바뀌었는지가 쌓인다.
 */
export function CrmAiQuoteLearnedSection() {
  const token = getToken();
  const { activeOperatingCompanyId } = useCrmWorkBrand();
  const [rules, setRules] = useState<TelecrmAiQuoteRuleDto[]>([]);
  const [baseRows, setBaseRows] = useState<TelecrmAiQuoteBaseRowDto[]>([]);
  const [fields, setFields] = useState<TelecrmAiQuoteCheckFieldDto[]>([]);
  const [areaRules, setAreaRules] = useState<TelecrmAreaRuleDto[]>([]);
  const [loftWon, setLoftWon] = useState(30000);
  const [logs, setLogs] = useState<TelecrmAiQuoteLearnLogDto[]>([]);
  const [openKey, setOpenKey] = useState<string | null>(null);
  const [showAllLogs, setShowAllLogs] = useState(false);

  const load = useCallback(async () => {
    if (!token) return;
    try {
      const [r, b, f, a, loft, log] = await Promise.all([
        fetchTelecrmAiQuoteRules(token),
        fetchTelecrmAiQuoteBaseRows(token),
        fetchTelecrmAiQuoteCheckFields(token),
        fetchTelecrmAreaRules(token, activeOperatingCompanyId),
        fetchTelecrmAiQuoteLoft(token, activeOperatingCompanyId),
        fetchTelecrmAiQuoteLearnLog(token),
      ]);
      setRules(r.items);
      setBaseRows(b.items);
      setFields(f.items);
      setAreaRules(a.items);
      setLoftWon(loft.amountWon);
      setLogs(log.items);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : '학습 내용을 불러오지 못했어요.');
    }
  }, [token, activeOperatingCompanyId]);

  useEffect(() => {
    void load();
  }, [load]);
  useEffect(() => {
    const on = () => void load();
    window.addEventListener(TELECRM_AI_QUOTE_CHANGED_EVENT, on);
    return () => window.removeEventListener(TELECRM_AI_QUOTE_CHANGED_EVENT, on);
  }, [load]);

  const items = useMemo<Item[]>(() => {
    const out: Item[] = [];
    for (const row of baseRows) {
      out.push({ key: `base:${row.id}`, part: 'price', title: `기준표 · ${row.label} — ${row.kind === 'perPyeong' ? '평당 ' : ''}${formatWon(row.amountWon)}`, detail: row.condition, off: !row.isActive });
    }
    for (const rule of rules) {
      out.push({ key: `rule:${rule.id}`, part: telecrmAiQuoteRulePart(rule.spec), title: rule.summary, detail: `말로 넣은 규칙 · 「${rule.text}」`, off: !rule.isActive });
    }
    out.push({ key: 'loft', part: 'extra', title: `복층 추가금 — ${loftWon === 0 ? '더하지 않음' : formatWon(loftWon)}`, detail: '접수란 「복층」 체크 또는 메모에 복층이 있을 때' });
    for (const f of fields) {
      const n = rules.filter((r) => r.isActive && (r.spec.condition.checks ?? []).some((l) => l.replace(/\s+/g, '') === f.label.replace(/\s+/g, ''))).length;
      out.push({ key: `field:${f.label.replace(/\s+/g, '')}`, part: 'extra', title: `접수란 체크 칸 「${f.label}」`, detail: n ? `이 칸을 보는 규칙 ${n}개` : '아직 이 칸을 보는 규칙이 없어요' });
    }
    for (const a of areaRules) {
      out.push({ key: `area:${a.id}`, part: 'explain', title: a.summary, detail: '면적 기준', off: !a.isActive, readOnly: '면적 기준은 아래 「AI 견적 가르치기」에서 새로 말해 주거나 끄고 지울 수 있어요.' });
    }
    return out;
  }, [baseRows, rules, fields, areaRules, loftWon]);

  const historyOf = useMemo(() => {
    const map = new Map<string, { log: TelecrmAiQuoteLearnLogDto; line: TelecrmAiQuoteLearnLine }[]>();
    for (const log of logs) for (const line of log.lines) map.set(line.key, [...(map.get(line.key) ?? []), { log, line }]);
    return map;
  }, [logs]);

  const shownLogs = showAllLogs ? logs : logs.slice(0, 8);

  return (
    <SettingsCard title="AI 견적이 지금 배운 내용">
      <p className="text-fluid-xs leading-relaxed text-slate-600">
        아래 목록이 지금 AI 견적이 따르는 결론이에요. 틀린 줄이 있으면 그 줄의 「이렇게 바꿔」에 고칠 말을 적어 주세요. 무엇이 바뀌는지 먼저 보여 드리고, 「적용」을 눌러야 저장돼요.
      </p>

      {(['price', 'extra', 'explain'] as Part[]).map((part) => {
        const list = items.filter((it) => it.part === part);
        return (
          <div key={part}>
            <p className="mb-1.5 text-fluid-xs font-semibold text-slate-800">
              {PART_LABEL[part]} <span className="tabular-nums text-slate-500">{list.length}</span>
              <span className="ml-2 font-normal text-slate-500">{PART_HELP[part]}</span>
            </p>
            {list.length === 0 ? (
              <p className="rounded-lg bg-slate-50 px-3 py-2 text-fluid-2xs text-slate-500">아직 배운 것이 없어요.</p>
            ) : (
              <ul className="space-y-1.5">
                {list.map((it) => (
                  <LearnedRow
                    key={it.key}
                    item={it}
                    history={historyOf.get(it.key) ?? []}
                    open={openKey === it.key}
                    onToggle={() => setOpenKey((k) => (k === it.key ? null : it.key))}
                    onPropose={(instruction) => {
                      if (!token) return Promise.resolve(null);
                      const ask = `학습 내용 목록에서 아래 한 항목을 고쳐 달라는 말이에요. 다른 항목은 건드리지 말고, 이미 있는 것은 새로 만들지 말고 고쳐 주세요.\n[항목] ${PART_LABEL[it.part]} · ${it.title}${it.detail ? ` (${it.detail})` : ''}\n[이렇게 바꿔] ${instruction}`;
                      return chatTelecrmAiQuoteRule(token, [{ role: 'user', text: ask }], activeOperatingCompanyId);
                    }}
                    onApply={async (reply, instruction) => {
                      if (!token) return false;
                      const said = `${it.title} → ${instruction}`;
                      const done: string[] = [];
                      const failed: string[] = [];
                      try {
                        if (reply.type === 'edits' && reply.edits.length) {
                          const res = await applyTelecrmAiQuoteEdits(token, reply.edits, activeOperatingCompanyId, { learnSource: '학습 내용', instruction: said });
                          done.push(...res.applied);
                          failed.push(...res.failed);
                        }
                        for (const draft of reply.type === 'edits' || reply.type === 'rules' ? reply.rules : []) {
                          const saved = await saveTelecrmAiQuoteRule(token, { text: said, spec: draft.spec, operatingCompanyId: activeOperatingCompanyId, learnSource: '학습 내용' });
                          done.push(`새 규칙: 「${saved.rule.summary}」`);
                        }
                      } catch (e) {
                        failed.push(e instanceof Error ? e.message : '저장하지 못했어요');
                      }
                      if (failed.length) toast.error(`바꾸지 못한 것이 있어요: ${failed[0]}`);
                      if (done.length) {
                        toast.success('고친 내용을 적용했어요. 다음 견적부터 바로 적용돼요.');
                        setOpenKey(null);
                        notifyTelecrmAiQuoteChanged();
                      }
                      return done.length > 0;
                    }}
                  />
                ))}
              </ul>
            )}
          </div>
        );
      })}

      <div>
        <p className="mb-1.5 text-fluid-xs font-semibold text-slate-800">
          학습 기록 <span className="tabular-nums text-slate-500">{logs.length}</span>
          <span className="ml-2 font-normal text-slate-500">가르칠 때마다 무엇이 어떻게 바뀌었는지 새것부터 쌓여요.</span>
        </p>
        {logs.length === 0 ? (
          <p className="rounded-lg bg-slate-50 px-3 py-2 text-fluid-2xs text-slate-500">아직 기록이 없어요. 지금부터 가르치거나 고치면 여기에 남아요.</p>
        ) : (
          <>
            <ol className="space-y-1.5">
              {shownLogs.map((log) => (
                <li key={log.id} className="rounded-lg bg-slate-50 px-3 py-2 text-fluid-xs">
                  <p className="text-fluid-2xs text-slate-500">
                    <span className="font-semibold tabular-nums text-slate-700">{fmtWhen(log.createdAt)}</span> · {log.userName ?? '—'} · {log.source}
                  </p>
                  {log.instruction ? <p className="mt-0.5 whitespace-pre-wrap break-words text-slate-600">시킨 말: {log.instruction}</p> : null}
                  <ul className="mt-1 space-y-0.5">
                    {log.lines.map((line, i) => (
                      <li key={i} className="flex items-start gap-1.5 text-slate-900">
                        <span className="mt-0.5 shrink-0 rounded-full bg-white px-1.5 py-0.5 text-fluid-2xs font-semibold text-slate-600">{PART_LABEL[line.part] ?? '설명'}</span>
                        <span className="min-w-0 break-words">{line.text}</span>
                      </li>
                    ))}
                  </ul>
                </li>
              ))}
            </ol>
            {logs.length > 8 ? (
              <Button size="sm" variant="quiet" className="mt-1.5" onClick={() => setShowAllLogs((v) => !v)}>
                {showAllLogs ? '최근 것만 보기' : `이전 기록 ${logs.length - 8}개 더 보기`}
              </Button>
            ) : null}
          </>
        )}
      </div>
    </SettingsCard>
  );
}

function LearnedRow({
  item,
  history,
  open,
  onToggle,
  onPropose,
  onApply,
}: {
  item: Item;
  history: { log: TelecrmAiQuoteLearnLogDto; line: TelecrmAiQuoteLearnLine }[];
  open: boolean;
  onToggle: () => void;
  onPropose: (instruction: string) => Promise<TelecrmAiQuoteChatReply | null>;
  onApply: (reply: TelecrmAiQuoteChatReply, instruction: string) => Promise<boolean>;
}) {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [reply, setReply] = useState<TelecrmAiQuoteChatReply | null>(null);
  useEffect(() => {
    if (!open) {
      setText('');
      setReply(null);
    }
  }, [open]);

  const propose = async (override?: string) => {
    const body = (override ?? text).trim();
    if (!body || busy) return;
    if (override) setText(override);
    setBusy(true);
    try {
      setReply(await onPropose(body));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'AI가 답하지 못했어요. 다시 눌러 주세요.');
    } finally {
      setBusy(false);
    }
  };
  const changes = reply?.type === 'edits' ? [...reply.edits.map((e) => e.describe), ...reply.rules.map((d) => `새 규칙: 「${d.spec.summary}」`)] : reply?.type === 'rules' ? reply.rules.map((d) => `새 규칙: 「${d.spec.summary}」`) : [];
  const canApply = changes.length > 0;

  return (
    <li className="rounded-lg bg-slate-50 px-3 py-2">
      <div className="flex flex-wrap items-start gap-x-3 gap-y-1.5">
        <div className="min-w-0 flex-1">
          <p className={`break-words text-fluid-xs font-semibold ${item.off ? 'text-slate-400' : 'text-slate-900'}`}>
            {item.title}
            {item.off ? <span className="ml-1.5 rounded-full bg-slate-200 px-1.5 py-0.5 text-fluid-2xs font-semibold text-slate-600">꺼짐</span> : null}
          </p>
          {item.detail ? (
            <p className={`break-words text-fluid-2xs text-slate-500 ${open ? '' : 'line-clamp-2'}`} title={item.detail}>
              {item.detail}
            </p>
          ) : null}
          {history[0] ? (
            <p className="text-fluid-2xs text-slate-500">
              마지막으로 바뀜 {fmtWhen(history[0].log.createdAt)} · {history[0].log.userName ?? '—'} · 바뀐 기록 {history.length}번
            </p>
          ) : null}
        </div>
        <Button size="sm" className="!h-7 shrink-0" aria-expanded={open} onClick={onToggle}>
          {open ? '닫기' : item.readOnly ? '바뀐 기록' : '이렇게 바꿔'}
        </Button>
      </div>
      {open ? (
        <div className="mt-2 space-y-2 rounded-lg bg-white p-2.5">
          {history.length ? (
            <ol className="space-y-1">
              {history.map(({ log, line }, i) => (
                <li key={i} className="text-fluid-xs text-slate-800">
                  <span className="font-semibold tabular-nums text-slate-600">{fmtWhen(log.createdAt)}</span> · {log.userName ?? '—'} · {log.source}
                  <br />
                  {line.text}
                  {log.instruction ? <span className="block text-fluid-2xs text-slate-500">시킨 말: {log.instruction}</span> : null}
                </li>
              ))}
            </ol>
          ) : (
            <p className="text-fluid-2xs text-slate-500">아직 바뀐 기록이 없어요.</p>
          )}
          {item.readOnly ? (
            <p className="text-fluid-2xs text-slate-500">{item.readOnly}</p>
          ) : (
            <>
              <textarea
                aria-label="이렇게 바꿔"
                rows={2}
                maxLength={800}
                value={text}
                onChange={(e) => {
                  setText(e.target.value);
                  setReply(null);
                }}
                placeholder="예: 금액을 3만원으로 바꿔 / 이 규칙은 꺼 줘 / 25평 이상일 때만 적용해"
                className={`${crmFieldClass} w-full resize-y`}
              />
              {reply ? (
                <div className="rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-2 text-fluid-xs">
                  {reply.reply ? <p className="whitespace-pre-wrap text-slate-800">🤖 {reply.reply}</p> : null}
                  {canApply ? (
                    <>
                      <p className="mt-1 text-fluid-2xs font-semibold text-amber-900">이렇게 바뀌어요</p>
                      <ul className="space-y-0.5">
                        {changes.map((c, i) => (
                          <li key={i} className="text-slate-900">
                            · {c}
                          </li>
                        ))}
                      </ul>
                    </>
                  ) : null}
                  {reply.type === 'ask' && reply.choices.length ? (
                    <div className="mt-1.5 flex flex-wrap gap-1">
                      {reply.choices.map((c) => (
                        <Button key={c} size="sm" className="!h-7" disabled={busy} onClick={() => void propose(`${text.trim()} — ${c}`)}>
                          {c}
                        </Button>
                      ))}
                    </div>
                  ) : null}
                  {reply.type === 'areaRules' ? <p className="mt-1 text-fluid-2xs text-slate-600">면적 이야기는 아래 「AI 견적 가르치기」 대화에서 말해 주세요.</p> : null}
                </div>
              ) : null}
              <div className="flex flex-wrap gap-1.5">
                {canApply && reply ? (
                  <Button
                    size="sm"
                    variant="primary"
                    disabled={busy}
                    onClick={() => {
                      setBusy(true);
                      void onApply(reply, text.trim()).finally(() => setBusy(false));
                    }}
                  >
                    적용
                  </Button>
                ) : (
                  <Button size="sm" variant="primary" disabled={busy || !text.trim()} onClick={() => void propose()}>
                    {busy ? '생각하는 중…' : '바뀔 내용 보기'}
                  </Button>
                )}
              </div>
            </>
          )}
        </div>
      ) : null}
    </li>
  );
}
