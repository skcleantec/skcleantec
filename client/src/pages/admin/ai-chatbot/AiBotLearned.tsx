import { useCallback, useEffect, useMemo, useState } from 'react';
import { getToken } from '../../../stores/auth';
import { Button } from '../../../components/ui/Button';
import { toast } from '../../../components/ui/Toast';
import { AI_CHATBOT_RULE_KIND_LABEL, applyAiChatbotChanges, describeAiChatbotChange, type AiChatbotChange } from '@shared/aiChatbot';
import { fetchAiBotLearnLog, teachAiBot, type AiBotLearnLine, type AiBotLearnLog } from '../../../api/aiChatbot';
import { CARD, Chip, type AiBotCtx } from './aiBotShared';

type Part = 'price' | 'extra' | 'explain';
type Item = { key: string; part: Part; title: string; detail?: string; off?: boolean; locked?: boolean };

const PART_LABEL: Record<Part, string> = { price: '가격', extra: '추가', explain: '설명' };
const PART_HELP: Record<Part, string> = {
  price: '평수별 견적 금액과 리뷰 페이백이에요.',
  extra: '이런 때는 얼마를 더하거나 뺀다는 내용이에요.',
  explain: '어떻게 안내하고 무엇을 하면 안 되는지, 말로 가르친 것이에요.',
};

function won(n: number): string {
  return `${n.toLocaleString('ko-KR')}원`;
}
function fmtWhen(iso: string): string {
  return new Date(iso).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false });
}

/**
 * 학습 내용 — 지금 봇이 배운 것을 가격·추가·설명으로 나눠 보여 주고, 항목마다 「이렇게 바꿔」로 고친다.
 * 아래에는 가르칠 때마다 무엇이 어떻게 바뀌었는지가 쌓인다.
 */
export function AiBotLearned({ ctx }: { ctx: AiBotCtx }) {
  const { brand, brandId, brandName, canEdit, saveBrand } = ctx;
  const [logs, setLogs] = useState<AiBotLearnLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [openKey, setOpenKey] = useState<string | null>(null);

  const reload = useCallback(async () => {
    const t = getToken();
    if (!t || !brandId) return;
    try {
      setLogs((await fetchAiBotLearnLog(t, brandId)).items);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : '학습 기록을 불러오지 못했어요.');
    } finally {
      setLoading(false);
    }
  }, [brandId]);
  useEffect(() => {
    setLoading(true);
    setOpenKey(null);
    void reload();
  }, [reload]);
  // 설정이 바뀌면(말로 가르치기·다른 화면에서 저장) 기록도 다시 읽는다
  useEffect(() => {
    void reload();
  }, [brand, reload]);

  const items = useMemo<Item[]>(() => {
    const out: Item[] = [];
    const p = brand.pricing;
    out.push({ key: 'payback', part: 'price', title: `리뷰 페이백 ${p.payback > 0 ? won(p.payback) : '안내하지 않음'}`, detail: p.payback > 0 && p.paybackWhen ? p.paybackWhen : undefined });
    for (const r of p.rows) out.push({ key: `row:${r.label.replace(/\s+/g, '')}`, part: 'price', title: `${r.label} — ${won(r.price)}` });
    for (const x of p.extras) out.push({ key: `extra:${x.id}`, part: 'extra', title: `${x.when} — ${x.amount >= 0 ? '+' : '−'}${won(Math.abs(x.amount))}`, off: !x.on });
    for (const r of brand.rules) out.push({ key: `rule:${r.id}`, part: 'explain', title: r.title, detail: `${AI_CHATBOT_RULE_KIND_LABEL[r.kind]} · ${r.body}`, off: !r.on, locked: r.locked });
    for (const n of brand.notes) out.push({ key: `note:${n.id}`, part: 'explain', title: n.text, detail: '말로 가르친 것' });
    if (p.memo.trim()) out.push({ key: 'memo', part: 'explain', title: p.memo, detail: '금액 계산할 때 지킬 것' });
    return out;
  }, [brand]);

  // 항목마다 바뀐 기록 (새것부터)
  const historyOf = useMemo(() => {
    const map = new Map<string, { log: AiBotLearnLog; line: AiBotLearnLine }[]>();
    for (const log of logs) for (const line of log.lines) map.set(line.key, [...(map.get(line.key) ?? []), { log, line }]);
    return map;
  }, [logs]);

  return (
    <div className="flex flex-col gap-4">
      <section className={`${CARD} flex flex-col gap-1 p-5`}>
        <h2 className="text-fluid-base font-bold text-slate-900">{brandName} 봇이 지금 배운 내용</h2>
        <p className="text-fluid-xs leading-relaxed text-slate-600">
          아래 목록이 지금 봇이 따르는 결론이에요. 틀린 줄이 있으면 그 줄의 「이렇게 바꿔」에 고칠 말을 적어 주세요. 무엇이 바뀌는지 먼저 보여 드리고, 「적용」을 눌러야 저장돼요.
        </p>
      </section>

      {(['price', 'extra', 'explain'] as Part[]).map((part) => {
        const list = items.filter((it) => it.part === part);
        return (
          <section key={part} className={`${CARD} flex flex-col gap-3 p-5`}>
            <div className="flex flex-wrap items-baseline gap-x-2">
              <h3 className="text-fluid-sm font-bold text-slate-900">
                {PART_LABEL[part]} <span className="tabular-nums text-slate-500">{list.length}</span>
              </h3>
              <span className="text-fluid-2xs text-slate-500">{PART_HELP[part]}</span>
            </div>
            {list.length === 0 ? (
              <p className="rounded-xl bg-canvas px-3 py-3 text-fluid-xs text-slate-500">아직 배운 것이 없어요. 화면 아래 「말로 가르치기」로 알려 주세요.</p>
            ) : (
              <ul className="flex flex-col gap-2">
                {list.map((it) => (
                  <LearnedRow
                    key={it.key}
                    item={it}
                    history={historyOf.get(it.key) ?? []}
                    open={openKey === it.key}
                    onToggle={() => setOpenKey((k) => (k === it.key ? null : it.key))}
                    canEdit={canEdit}
                    onPropose={async (instruction) => {
                      const t = getToken();
                      if (!t) return null;
                      const ask = `학습 내용 목록에서 아래 한 항목을 고쳐 달라는 말이야. 다른 항목은 건드리지 마.\n[항목] ${PART_LABEL[it.part]} · ${it.title}${it.detail ? ` (${it.detail})` : ''}\n[이렇게 바꿔] ${instruction}`;
                      return teachAiBot(t, brandId, [{ role: 'user', text: ask }]);
                    }}
                    describe={(c) => describeAiChatbotChange(c, brand)}
                    onApply={async (changes, instruction) => {
                      const ok = await saveBrand(applyAiChatbotChanges(brand, changes), '고친 내용을 적용했어요.', { source: '학습 내용', instruction: `${it.title} → ${instruction}` });
                      if (ok) setOpenKey(null);
                      return ok;
                    }}
                  />
                ))}
              </ul>
            )}
          </section>
        );
      })}

      <section className={`${CARD} flex flex-col gap-3 p-5`}>
        <div className="flex flex-wrap items-baseline gap-x-2">
          <h3 className="text-fluid-sm font-bold text-slate-900">
            학습 기록 <span className="tabular-nums text-slate-500">{logs.length}</span>
          </h3>
          <span className="text-fluid-2xs text-slate-500">가르칠 때마다 무엇이 어떻게 바뀌었는지 새것부터 쌓여요.</span>
        </div>
        {loading ? (
          <p className="py-6 text-center text-fluid-sm text-slate-400">불러오는 중…</p>
        ) : logs.length === 0 ? (
          <p className="rounded-xl bg-canvas px-3 py-3 text-fluid-xs text-slate-500">아직 기록이 없어요. 지금부터 가르치거나 고치면 여기에 남아요.</p>
        ) : (
          <ol className="flex flex-col gap-2">
            {logs.map((log) => (
              <li key={log.id} className="flex flex-col gap-1.5 rounded-xl bg-canvas px-3 py-2.5">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-fluid-2xs text-slate-500">
                  <span className="font-bold tabular-nums text-slate-700">{fmtWhen(log.createdAt)}</span>
                  <span>{log.userName ?? '—'}</span>
                  <Chip tone="info">{log.source}</Chip>
                </div>
                {log.instruction ? <p className="whitespace-pre-wrap text-fluid-xs leading-relaxed text-slate-700">시킨 말: {log.instruction}</p> : null}
                <ul className="flex flex-col gap-1">
                  {log.lines.map((line, i) => (
                    <li key={i} className="flex items-start gap-2 text-fluid-xs leading-relaxed text-slate-900">
                      <span className="mt-0.5 shrink-0 rounded-full bg-white px-2 py-0.5 text-fluid-2xs font-bold text-slate-600">{PART_LABEL[line.part] ?? '설명'}</span>
                      <span className="min-w-0 break-words">{line.text}</span>
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ol>
        )}
      </section>
    </div>
  );
}

function LearnedRow({
  item,
  history,
  open,
  onToggle,
  canEdit,
  onPropose,
  describe,
  onApply,
}: {
  item: Item;
  history: { log: AiBotLearnLog; line: AiBotLearnLine }[];
  open: boolean;
  onToggle: () => void;
  canEdit: boolean;
  onPropose: (instruction: string) => Promise<{ reply: string; changes: AiChatbotChange[] } | null>;
  describe: (c: AiChatbotChange) => string;
  onApply: (changes: AiChatbotChange[], instruction: string) => Promise<boolean>;
}) {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [proposal, setProposal] = useState<{ reply: string; changes: AiChatbotChange[] } | null>(null);
  useEffect(() => {
    if (!open) {
      setText('');
      setProposal(null);
    }
  }, [open]);

  const propose = async () => {
    const body = text.trim();
    if (!body || busy) return;
    setBusy(true);
    try {
      const r = await onPropose(body);
      if (r) setProposal(r);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : '답을 받지 못했어요.');
    } finally {
      setBusy(false);
    }
  };
  const apply = async () => {
    if (!proposal?.changes.length || busy) return;
    setBusy(true);
    await onApply(proposal.changes, text.trim());
    setBusy(false);
  };

  return (
    <li className="flex flex-col gap-2 rounded-xl bg-canvas px-3 py-2.5">
      <div className="flex flex-wrap items-start gap-x-3 gap-y-2">
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <p className={`break-words text-fluid-sm font-bold leading-relaxed ${item.off ? 'text-slate-400' : 'text-slate-900'}`}>
            {item.title} {item.off ? <Chip tone="lock">꺼짐</Chip> : null} {item.locked ? <Chip tone="lock">끌 수 없음</Chip> : null}
          </p>
          {item.detail ? <p className="break-words text-fluid-xs leading-relaxed text-slate-600">{item.detail}</p> : null}
          {history[0] ? (
            <p className="text-fluid-2xs text-slate-500">
              마지막으로 바뀜 {fmtWhen(history[0].log.createdAt)} · {history[0].log.userName ?? '—'} · 바뀐 기록 {history.length}번
            </p>
          ) : null}
        </div>
        <Button size="sm" aria-expanded={open} onClick={onToggle}>
          {open ? '닫기' : item.locked || !canEdit ? '바뀐 기록' : '이렇게 바꿔'}
        </Button>
      </div>
      {open ? (
        <div className="flex flex-col gap-2 rounded-lg bg-white p-2.5">
          {history.length ? (
            <ol className="flex flex-col gap-1.5">
              {history.map(({ log, line }, i) => (
                <li key={i} className="text-fluid-xs leading-relaxed text-slate-800">
                  <span className="font-bold tabular-nums text-slate-600">{fmtWhen(log.createdAt)}</span> · {log.userName ?? '—'} · {log.source}
                  <br />
                  {line.text}
                  {log.instruction ? <span className="block text-fluid-2xs text-slate-500">시킨 말: {log.instruction}</span> : null}
                </li>
              ))}
            </ol>
          ) : (
            <p className="text-fluid-2xs text-slate-500">아직 바뀐 기록이 없어요.</p>
          )}
          {canEdit && !item.locked ? (
            <>
              <label className="text-fluid-2xs font-bold text-slate-700" htmlFor={`fix-${item.key}`}>
                이렇게 바꿔
              </label>
              <textarea
                id={`fix-${item.key}`}
                rows={2}
                maxLength={1000}
                value={text}
                onChange={(e) => {
                  setText(e.target.value);
                  setProposal(null);
                }}
                placeholder="예: 금액을 38만 원으로 바꿔 / 이 줄은 빼 줘 / 준공 청소 여부도 같이 물어보게 해"
                className="w-full resize-y rounded-lg bg-field px-3 py-2 text-fluid-sm leading-relaxed text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-300"
              />
              {proposal ? (
                <div className="flex flex-col gap-1.5 rounded-lg bg-amber-50 px-3 py-2.5 ring-1 ring-inset ring-amber-300">
                  {proposal.reply ? <p className="whitespace-pre-wrap text-fluid-xs leading-relaxed text-slate-800">{proposal.reply}</p> : null}
                  {proposal.changes.length ? (
                    <>
                      <span className="text-fluid-2xs font-bold text-amber-900">이렇게 바뀌어요</span>
                      <ul className="flex flex-col gap-1">
                        {proposal.changes.map((c, i) => (
                          <li key={i} className="text-fluid-xs leading-relaxed text-slate-900">
                            · {describe(c)}
                          </li>
                        ))}
                      </ul>
                    </>
                  ) : (
                    <span className="text-fluid-2xs text-slate-600">바꿀 내용을 정하지 못했어요. 조금 더 자세히 적어 주세요.</span>
                  )}
                </div>
              ) : null}
              <div className="flex flex-wrap gap-2">
                {proposal?.changes.length ? (
                  <Button variant="primary" size="sm" disabled={busy} onClick={() => void apply()}>
                    적용
                  </Button>
                ) : (
                  <Button variant="primary" size="sm" disabled={busy || !text.trim()} onClick={() => void propose()}>
                    {busy ? '생각하는 중…' : '바뀔 내용 보기'}
                  </Button>
                )}
              </div>
            </>
          ) : null}
        </div>
      ) : null}
    </li>
  );
}
