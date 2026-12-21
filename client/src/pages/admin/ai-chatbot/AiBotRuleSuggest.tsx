import { useState } from 'react';
import { getToken } from '../../../stores/auth';
import { toast } from '../../../components/ui/Toast';
import { Button } from '../../../components/ui/Button';
import { describeAiChatbotChange } from '@shared/aiChatbot';
import { suggestAiBotRules, teachAiBot, type AiBotRuleSuggestion } from '../../../api/aiChatbot';
import { Modal } from './AiChatbotKnowledge';
import { CARD, type AiBotCtx } from './aiBotShared';

type Row = AiBotRuleSuggestion & { state: 'idle' | 'busy' | 'done' | 'skip'; editing?: boolean; extra?: string; edited?: boolean };

/**
 * 상담사 답에서 규칙 후보 찾기 — 봇 초안 대신 상담사가 다르게 보낸 답을 견줘, 되풀이되는 차이를 규칙 후보로 보여 준다.
 * 「적용」을 누른 것만 말로 가르치기처럼 규칙에 들어간다(학습 기록에도 남는다).
 */
export function AiBotRuleSuggest({ ctx }: { ctx: AiBotCtx }) {
  const { brandId, brandName, brand, canEdit, applyChanges } = ctx;
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [rows, setRows] = useState<Row[]>([]);
  const [meta, setMeta] = useState<{ pairs: number; note?: string } | null>(null);
  const [waited, setWaited] = useState(0);

  const find = async () => {
    const t = getToken();
    if (!t) return;
    setOpen(true);
    setLoading(true);
    setRows([]);
    setMeta(null);
    try {
      setWaited(0);
      const r = await suggestAiBotRules(t, brandId, setWaited);
      setRows(r.items.map((x) => ({ ...x, state: 'idle' })));
      setMeta({ pairs: r.pairs, note: r.note });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : '규칙 후보를 찾지 못했어요.');
      setOpen(false);
    } finally {
      setLoading(false);
    }
  };

  const setState = (i: number, state: Row['state']) => setRows((cur) => cur.map((r, j) => (j === i ? { ...r, state } : r)));
  const patch = (i: number, p: Partial<Row>) => setRows((cur) => cur.map((r, j) => (j === i ? { ...r, ...p } : r)));
  const apply = async (i: number) => {
    const t = getToken();
    const r = rows[i];
    if (!t || !r) return;
    setState(i, 'busy');
    try {
      const extra = (r.extra ?? '').trim();
      const instruction = [
        `응대 규칙으로 넣어 줘(상담사 답 분석에서 찾은 것${r.edited || extra ? ', 관리자가 고치고 덧붙인 내용이 우선' : ''}). 같은 내용의 규칙이 있으면 그 규칙을 고쳐 줘.`,
        `[제목] ${r.title.trim()}`,
        `[내용] ${r.body.trim()}`,
        ...(extra ? [`[관리자가 덧붙인 말 — 꼭 반영] ${extra}`] : []),
      ].join('\n');
      const out = await teachAiBot(t, brandId, [{ role: 'user', text: instruction }]);
      if (!out.changes.length) {
        toast.info(out.reply || '바꿀 것이 없다고 해요.');
        setState(i, 'idle');
        return;
      }
      const desc = out.changes.map((c) => describeAiChatbotChange(c, brand)).join(' / ');
      const ok = await applyChanges(out.changes, `규칙을 넣었어요 — ${desc.slice(0, 80)}`, { source: r.edited || extra ? '상담사 답 분석(고쳐서)' : '상담사 답 분석', instruction: `${r.title} — ${r.body}${extra ? ` / 덧붙임: ${extra}` : ''}` });
      if (ok) patch(i, { editing: false });
      setState(i, ok ? 'done' : 'idle');
    } catch (e) {
      toast.error(e instanceof Error ? e.message : '넣지 못했어요.');
      setState(i, 'idle');
    }
  };

  if (!canEdit) return null;
  return (
    <section className={`${CARD} flex flex-wrap items-center gap-3 p-5`}>
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <h2 className="text-fluid-base font-bold text-slate-900">상담사 답에서 규칙 후보 찾기</h2>
        <p className="text-fluid-xs leading-relaxed text-slate-600">최근 45일 동안 봇 초안 대신 상담사가 다르게 보낸 답을 견줘, 되풀이되는 차이를 규칙 후보로 보여 줘요. 고른 것만 규칙에 들어가요.</p>
      </div>
      <Button variant="primary" onClick={() => void find()} disabled={loading}>
        {loading ? '찾는 중…' : '규칙 후보 찾기'}
      </Button>
      {open ? (
        <Modal title={`${brandName} 규칙 후보`} onClose={() => setOpen(false)}>
          <div className="flex flex-col gap-3 py-1">
            {loading ? (
              <p className="py-10 text-center text-fluid-sm text-slate-500">상담사 답을 견주는 중이에요… 1~2분 걸려요{waited ? ` (${waited}초)` : ''}</p>
            ) : rows.length === 0 ? (
              <p className="py-8 text-center text-fluid-sm text-slate-500">{meta?.note ?? '되풀이되는 차이를 찾지 못했어요.'}</p>
            ) : (
              <>
                <p className="text-fluid-xs text-slate-500">견준 건: {meta?.pairs ?? 0}건 · 「규칙에 넣기」를 누른 것만 들어가요.</p>
                {rows.map((r, i) => (
                  <article key={i} className={`flex flex-col gap-2 rounded-xl p-3.5 ring-1 ring-inset ${r.state === 'done' ? 'bg-emerald-50 ring-emerald-200' : r.state === 'skip' ? 'bg-slate-50 opacity-60 ring-slate-200' : 'ring-slate-200'}`}>
                    <div className="flex flex-wrap items-center gap-2">
                      {r.editing ? (
                        <input
                          value={r.title}
                          onChange={(e) => patch(i, { title: e.target.value, edited: true })}
                          aria-label="규칙 제목"
                          className="h-8 min-w-0 flex-1 rounded-lg border border-slate-300 px-2 text-fluid-sm font-bold text-slate-900 focus:border-blue-500 focus:outline-none"
                        />
                      ) : (
                        <h3 className="text-fluid-sm font-bold text-slate-900">{r.title}</h3>
                      )}
                      <span className="rounded bg-slate-100 px-1.5 text-fluid-2xs font-bold leading-5 text-slate-700">근거 {r.count}건</span>
                      <span className="flex-1" />
                      {r.state === 'done' ? (
                        <span className="text-fluid-xs font-bold text-emerald-800">넣었어요</span>
                      ) : r.state === 'skip' ? (
                        <Button size="sm" variant="quiet" onClick={() => setState(i, 'idle')}>
                          되돌리기
                        </Button>
                      ) : (
                        <>
                          <Button size="sm" variant="quiet" disabled={r.state === 'busy'} onClick={() => setState(i, 'skip')}>
                            빼기
                          </Button>
                          <Button size="sm" variant="secondary" disabled={r.state === 'busy'} onClick={() => patch(i, { editing: !r.editing })}>
                            {r.editing ? '고치기 닫기' : '고치기·더하기'}
                          </Button>
                          <Button size="sm" variant="primary" disabled={r.state === 'busy'} onClick={() => void apply(i)}>
                            {r.state === 'busy' ? '넣는 중…' : '규칙에 넣기'}
                          </Button>
                        </>
                      )}
                    </div>
                    {r.editing && r.state !== 'done' ? (
                      <div className="flex flex-col gap-2">
                        <label className="flex flex-col gap-1 text-fluid-xs font-bold text-slate-600">
                          규칙 내용 (고칠 수 있어요)
                          <textarea
                            value={r.body}
                            onChange={(e) => patch(i, { body: e.target.value, edited: true })}
                            rows={Math.min(10, Math.max(3, r.body.split('\n').length + 1))}
                            className="rounded-lg border border-slate-300 px-2.5 py-2 text-fluid-sm font-normal leading-relaxed text-slate-900 focus:border-blue-500 focus:outline-none"
                          />
                        </label>
                        <label className="flex flex-col gap-1 text-fluid-xs font-bold text-slate-600">
                          더 가르칠 말 (선택)
                          <textarea
                            value={r.extra ?? ''}
                            onChange={(e) => patch(i, { extra: e.target.value })}
                            rows={2}
                            placeholder="예: 단, 입주 청소는 예외로 해 줘 / 이런 말투로 답해 줘"
                            className="rounded-lg border border-slate-300 px-2.5 py-2 text-fluid-sm font-normal leading-relaxed text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none"
                          />
                        </label>
                        <p className="text-fluid-2xs text-slate-500">고친 뒤 「규칙에 넣기」를 누르면 고친 내용으로 들어가요.</p>
                      </div>
                    ) : (
                      <>
                        <p className="whitespace-pre-wrap text-fluid-sm leading-relaxed text-slate-800">{r.body}</p>
                        {r.extra?.trim() ? <p className="whitespace-pre-wrap text-fluid-xs text-violet-900">덧붙임: {r.extra.trim()}</p> : null}
                      </>
                    )}
                    {r.why ? <p className="text-fluid-xs text-slate-500">찾은 까닭: {r.why}</p> : null}
                    {r.examples.length ? (
                      <details className="text-fluid-xs text-slate-700">
                        <summary className="cursor-pointer font-bold text-slate-600">예시 {r.examples.length}건 보기</summary>
                        <div className="mt-2 flex flex-col gap-2">
                          {r.examples.map((ex, k) => (
                            <div key={k} className="flex flex-col gap-1 rounded-lg bg-canvas p-2.5">
                              <p>
                                <b>고객</b> {ex.customer}
                              </p>
                              <p className="text-slate-500">
                                <b>봇 초안</b> {ex.bot}
                              </p>
                              <p className="text-violet-900">
                                <b>상담사 답</b> {ex.human}
                              </p>
                            </div>
                          ))}
                        </div>
                      </details>
                    ) : null}
                  </article>
                ))}
              </>
            )}
          </div>
        </Modal>
      ) : null}
    </section>
  );
}
