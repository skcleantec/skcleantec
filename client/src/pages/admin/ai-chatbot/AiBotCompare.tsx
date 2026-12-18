import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { getToken } from '../../../stores/auth';
import { toast, confirmDialog } from '../../../components/ui/Toast';
import { Button } from '../../../components/ui/Button';
import {
  fetchAiCompare,
  fetchAiCompareModels,
  generateAiCompareItem,
  startAiCompare,
  voteAiCompareItem,
  type AiCompareItem,
  type AiCompareRun,
} from '../../../api/aiChatbot';
import { Modal } from './AiChatbotKnowledge';
import { CARD, Chip, type AiBotCtx } from './aiBotShared';

const SELECT = 'h-9 w-[280px] max-w-full rounded-lg bg-field px-3 text-fluid-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-300';
type Pick = 'first' | 'second' | 'tie' | 'none';

/**
 * 모델 비교 — 실제 숨고 대화의 한 장면에 두 AI 가 답하게 하고, 이름을 가린 채 더 나은 답을 고른다.
 * 어느 쪽이 어느 AI 인지는 모두 고른 뒤에만 알려 준다.
 */
export function AiBotCompare({ ctx }: { ctx: AiBotCtx }) {
  const { brandId, brandName, canEdit } = ctx;
  const [run, setRun] = useState<AiCompareRun | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [setupOpen, setSetupOpen] = useState(false);
  const [writing, setWriting] = useState(false);
  const [writeErrors, setWriteErrors] = useState(0);
  const [index, setIndex] = useState(0);
  const [saving, setSaving] = useState(false);
  const stopRef = useRef(false);

  const reload = useCallback(async () => {
    const t = getToken();
    if (!t) return null;
    const r = await fetchAiCompare(t);
    setRun(r.run);
    return r.run;
  }, []);

  useEffect(() => {
    let alive = true;
    reload()
      .then((r) => {
        if (!alive || !r) return;
        const firstOpen = r.items.findIndex((i) => i.ready && !i.vote);
        setIndex(firstOpen >= 0 ? firstOpen : 0);
      })
      .catch((e) => alive && setError(e instanceof Error ? e.message : '불러오지 못했어요.'))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
      stopRef.current = true;
    };
  }, [reload]);

  /** 아직 답이 없는 장면을 하나씩 쓰게 한다 */
  const writeAll = useCallback(
    async (target: AiCompareRun) => {
      const t = getToken();
      if (!t) return;
      stopRef.current = false;
      setWriting(true);
      let failed = 0;
      for (const it of target.items) {
        if (stopRef.current) break;
        if (it.ready && !it.first?.error && !it.second?.error) continue;
        try {
          const r = await generateAiCompareItem(t, it.id);
          if (!r.ok) failed += 1;
        } catch {
          failed += 1;
        }
        setWriteErrors(failed);
        await reload().catch(() => null);
        if (failed >= 4) break; // 키·모델 문제면 계속 해도 같다
      }
      setWriting(false);
      if (failed >= 4) toast.error('답을 쓰지 못한 장면이 많아요. 아래 오류 내용을 확인해 주세요.');
    },
    [reload],
  );

  const onStarted = async () => {
    setSetupOpen(false);
    setWriteErrors(0);
    const r = await reload();
    setIndex(0);
    if (r) void writeAll(r);
  };

  const vote = async (it: AiCompareItem, pick: Pick) => {
    const t = getToken();
    if (!t || saving) return;
    setSaving(true);
    try {
      await voteAiCompareItem(t, it.id, pick);
      await reload();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : '저장하지 못했어요.');
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <p className="py-10 text-center text-fluid-sm text-slate-400">불러오는 중…</p>;
  if (error)
    return (
      <p className="rounded-xl bg-rose-50 px-3 py-2 text-fluid-sm text-rose-700" role="alert">
        {error}
      </p>
    );

  const item = run?.items[index] ?? null;
  const pending = run ? run.total - run.ready : 0;
  const firstError = run?.items.map((i) => i.first?.error || i.second?.error).find(Boolean) ?? null;

  return (
    <div className="flex flex-col gap-4">
      <section className={`${CARD} flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-4`}>
        <div className="flex min-w-[240px] flex-1 flex-col gap-1">
          <span className="text-fluid-base font-bold text-slate-900">
            {run ? (run.result ? '비교가 끝났어요' : `${run.voted} / ${run.total} 골랐어요`) : '아직 비교 시험이 없어요'}
          </span>
          <span className="text-fluid-xs leading-relaxed text-slate-500">
            실제 숨고 대화의 한 장면에 두 AI 가 답해요. 어느 쪽이 어느 AI 인지는 모두 고른 뒤에 알려 드려요.
          </span>
        </div>
        {run && pending > 0 ? (
          writing ? (
            <>
              <span className="text-fluid-xs tabular-nums text-slate-600" aria-live="polite">
                답 쓰는 중… {run.ready} / {run.total}
              </span>
              <Button onClick={() => (stopRef.current = true)}>멈추기</Button>
            </>
          ) : canEdit ? (
            <Button onClick={() => void writeAll(run)}>남은 {pending}개 답 쓰기</Button>
          ) : null
        ) : null}
        {canEdit ? (
          <Button
            variant={run ? 'secondary' : 'primary'}
            disabled={writing}
            onClick={async () => {
              if (run && !run.result && run.voted > 0) {
                const ok = await confirmDialog({ title: '새 시험을 만들까요?', body: '지금 고르던 시험은 결과를 내지 않고 넘어가요.', confirmLabel: '새로 만들기' });
                if (!ok) return;
              }
              setSetupOpen(true);
            }}
          >
            {run ? '새 시험 만들기' : '시험 만들기'}
          </Button>
        ) : null}
      </section>

      {firstError && !writing ? (
        <p className="rounded-xl bg-amber-50 px-4 py-3 text-fluid-xs leading-relaxed text-amber-900" role="alert">
          답을 쓰지 못한 장면이 있어요{writeErrors ? ` (${writeErrors}개)` : ''}. 모델이 알려 준 내용: {firstError}
        </p>
      ) : null}

      {run?.result ? <ResultCard run={run} current={ctx.settings.model} canEdit={canEdit} onUse={(m) => void ctx.saveModel(m)} /> : null}

      {run && item ? (
        <section className={`${CARD} flex flex-col gap-4 px-5 py-4`}>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-fluid-base font-bold tabular-nums text-slate-900">
              장면 {index + 1} / {run.total}
            </h2>
            {item.vote ? <Chip tone="on">골랐어요</Chip> : !item.ready ? <Chip tone="lock">답 준비 중</Chip> : null}
            <span className="flex-1" />
            <Button icon aria-label="이전 장면" disabled={index === 0} onClick={() => setIndex((i) => Math.max(0, i - 1))}>
              ‹
            </Button>
            <Button icon aria-label="다음 장면" disabled={index >= run.total - 1} onClick={() => setIndex((i) => Math.min(run.total - 1, i + 1))}>
              ›
            </Button>
          </div>

          <div className="flex max-h-[240px] flex-col gap-2 overflow-y-auto rounded-xl bg-canvas p-3">
            {item.context.length === 0 ? <span className="text-fluid-2xs text-slate-500">대화의 첫 장면이에요.</span> : null}
            {item.context.map((t, i) => (
              <Bubble key={i} mine={t.from === 'p'} text={t.text} dim />
            ))}
            <Bubble mine={false} text={item.customerMessage} />
          </div>
          <p className="text-fluid-xs text-slate-500">위의 마지막 고객 말에 어떻게 답하면 좋을까요? 더 사람 같고 정확한 쪽을 골라 주세요.</p>

          <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
            {(
              [
                ['first', '가', item.first],
                ['second', '나', item.second],
              ] as const
            ).map(([key, label, ans]) => (
              <div key={key} className={`flex flex-col gap-2 rounded-xl p-4 ${item.vote === key ? 'bg-blue-50 ring-2 ring-inset ring-blue-700' : 'bg-slate-50'}`}>
                <span className="text-fluid-sm font-bold text-slate-900">{label}</span>
                <p className="min-h-[72px] whitespace-pre-wrap text-fluid-sm leading-relaxed text-slate-800">{ans ? ans.text || (ans.error ? `답을 쓰지 못했어요 — ${ans.error}` : '(빈 답)') : '답 준비 중…'}</p>
                {canEdit ? (
                  <Button variant={item.vote === key ? 'primary' : 'secondary'} disabled={!item.ready || saving} onClick={() => void vote(item, key)}>
                    {label}가 낫다
                  </Button>
                ) : null}
              </div>
            ))}
          </div>
          {canEdit ? (
            <div className="flex flex-wrap items-center gap-2">
              <Button variant={item.vote === 'tie' ? 'primary' : 'secondary'} disabled={!item.ready || saving} onClick={() => void vote(item, 'tie')}>
                비슷하다
              </Button>
              <Button variant={item.vote === 'none' ? 'primary' : 'secondary'} disabled={!item.ready || saving} onClick={() => void vote(item, 'none')}>
                둘 다 별로
              </Button>
              <span className="flex-1" />
              {item.vote && index < run.total - 1 ? (
                <Button variant="primary" onClick={() => setIndex((i) => Math.min(run.total - 1, i + 1))}>
                  다음 장면
                </Button>
              ) : null}
            </div>
          ) : null}
          {item.humanReply ? (
            <div className="flex flex-col gap-1 rounded-xl bg-emerald-50 p-4">
              <span className="text-fluid-xs font-bold text-emerald-900">그때 실제 상담사가 한 답</span>
              <p className="whitespace-pre-wrap text-fluid-sm leading-relaxed text-emerald-950">{item.humanReply}</p>
            </div>
          ) : null}
        </section>
      ) : null}

      {setupOpen ? <SetupModal brandId={brandId} brandName={brandName} onClose={() => setSetupOpen(false)} onStarted={onStarted} /> : null}
    </div>
  );
}

function Bubble({ mine, text, dim }: { mine: boolean; text: string; dim?: boolean }) {
  return (
    <div className={`flex ${mine ? 'justify-end' : 'justify-start'}`}>
      <p className={`max-w-[84%] whitespace-pre-wrap rounded-xl px-3 py-2 text-fluid-xs leading-relaxed ${mine ? 'bg-slate-900 text-white' : 'bg-white text-slate-900'} ${dim ? 'opacity-70' : ''}`}>
        {text.length > 400 ? `${text.slice(0, 400)}…` : text}
      </p>
    </div>
  );
}

function ResultCard({ run, current, canEdit, onUse }: { run: AiCompareRun; current: string; canEdit: boolean; onUse: (model: string) => void }) {
  const r = run.result!;
  const rows = [
    { name: r.modelA, wins: r.winsA, side: r.a },
    { name: r.modelB, wins: r.winsB, side: r.b },
  ];
  const top = r.winsA === r.winsB ? null : r.winsA > r.winsB ? r.modelA : r.modelB;
  return (
    <section className={`${CARD} flex flex-col gap-3 px-5 py-4`}>
      <h2 className="text-fluid-base font-bold text-slate-900">{top ? `${top} 쪽을 더 많이 고르셨어요` : '두 모델이 같은 수로 뽑혔어요'}</h2>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[520px] text-left text-fluid-xs">
          <thead className="text-slate-500">
            <tr>
              <th className="py-1.5 font-normal">모델</th>
              <th className="py-1.5 text-right font-normal">더 낫다고 고름</th>
              <th className="py-1.5 text-right font-normal">답 하나에 걸린 시간</th>
              <th className="py-1.5 text-right font-normal">읽은 양</th>
              <th className="py-1.5 text-right font-normal">쓴 양</th>
              <th className="py-1.5 text-right font-normal">봇에 쓰기</th>
            </tr>
          </thead>
          <tbody className="tabular-nums text-slate-900">
            {rows.map((x) => (
              <tr key={x.name}>
                <td className="py-1.5 font-bold">{x.name}</td>
                <td className="py-1.5 text-right">{x.wins}번</td>
                <td className="py-1.5 text-right">{(x.side.avgMs / 1000).toFixed(1)}초</td>
                <td className="py-1.5 text-right">{x.side.inTok.toLocaleString('ko-KR')}</td>
                <td className="py-1.5 text-right">{x.side.outTok.toLocaleString('ko-KR')}</td>
                <td className="py-1.5 text-right">
                  {x.name === current ? (
                    <Chip tone="on">지금 쓰는 중</Chip>
                  ) : canEdit ? (
                    <Button size="sm" onClick={() => onUse(x.name)}>
                      이 모델로 쓰기
                    </Button>
                  ) : null}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-fluid-2xs leading-relaxed text-slate-500">
        비슷하다 {r.tie}번 · 둘 다 별로 {r.none}번. 읽은 양·쓴 양은 요금을 매기는 단위(토큰)예요. 실제 요금은 각 회사 사용량 화면에서 확인해 주세요.
      </p>
    </section>
  );
}

function SetupModal({ brandId, brandName, onClose, onStarted }: { brandId: string; brandName: string; onClose: () => void; onStarted: () => Promise<void> }) {
  const [models, setModels] = useState<{ anthropic: string[]; openai: string[]; hasAnthropicKey: boolean; hasOpenAiKey: boolean } | null>(null);
  const [a, setA] = useState('');
  const [b, setB] = useState('');
  const [count, setCount] = useState(40);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  useEffect(() => {
    const t = getToken();
    if (!t) return;
    fetchAiCompareModels(t)
      .then((m) => {
        setModels(m);
        setA(m.anthropic.find((x) => /sonnet/i.test(x)) ?? m.anthropic[0] ?? '');
        setB(m.openai.find((x) => !/(mini|nano)/.test(x)) ?? m.openai[0] ?? '');
      })
      .catch((e) => setErr(e instanceof Error ? e.message : '모델 목록을 불러오지 못했어요.'));
  }, []);

  const all = useMemo(() => (models ? [...models.anthropic, ...models.openai] : []), [models]);
  const start = async () => {
    const t = getToken();
    if (!t) return;
    setBusy(true);
    setErr('');
    try {
      await startAiCompare(t, { modelA: a, modelB: b, count, operatingCompanyId: brandId || null });
      await onStarted();
    } catch (e) {
      setErr(e instanceof Error ? e.message : '만들지 못했어요.');
      setBusy(false);
    }
  };

  return (
    <Modal
      narrow
      title="모델 비교 시험 만들기"
      onClose={onClose}
      footer={
        <>
          <span className="flex-1" />
          <Button size="lg" onClick={onClose}>
            닫기
          </Button>
          <Button variant="primary" size="lg" disabled={busy || !a || !b || a === b} onClick={start}>
            {busy ? '만드는 중…' : '시험 만들기'}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4 py-1">
        {!models && !err ? <p className="text-fluid-sm text-slate-500">쓸 수 있는 모델을 확인하는 중…</p> : null}
        {models ? (
          <>
            {!models.hasAnthropicKey || !models.hasOpenAiKey ? (
              <p className="rounded-xl bg-amber-50 px-3 py-2 text-fluid-xs text-amber-900">
                {!models.hasAnthropicKey ? 'Claude 키가 서버에 없어요. ' : ''}
                {!models.hasOpenAiKey ? 'GPT 키가 서버에 없어요. ' : ''}키가 있는 회사의 모델끼리만 비교할 수 있어요.
              </p>
            ) : null}
            <div className="grid grid-cols-[72px_minmax(0,1fr)] items-center gap-x-3 gap-y-4">
              <label htmlFor="aibot-ma" className="text-fluid-xs text-slate-500">
                첫째 모델
              </label>
              <select id="aibot-ma" value={a} onChange={(e) => setA(e.target.value)} className={SELECT}>
                {all.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
              <label htmlFor="aibot-mb" className="text-fluid-xs text-slate-500">
                둘째 모델
              </label>
              <select id="aibot-mb" value={b} onChange={(e) => setB(e.target.value)} className={SELECT}>
                {all.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
              <label htmlFor="aibot-mc" className="text-fluid-xs text-slate-500">
                장면 수
              </label>
              <select id="aibot-mc" value={count} onChange={(e) => setCount(Number(e.target.value))} className={`${SELECT} w-[120px]`}>
                {[10, 20, 40, 60].map((n) => (
                  <option key={n} value={n}>
                    {n}개
                  </option>
                ))}
              </select>
            </div>
            {a && a === b ? <p className="text-fluid-xs text-rose-700">서로 다른 모델을 골라 주세요.</p> : null}
            <p className="text-fluid-2xs leading-relaxed text-slate-500">
              {brandName} 숨고 채팅 기록에서 장면을 무작위로 골라요. 두 모델에게 같은 규칙·같은 자료(견적 기준·상담 원칙·대응 카드·교본)를 주고, 이름·전화번호·상세 주소는 가린 채로 보내요. 장면 하나에 10~30초쯤 걸려요.
            </p>
          </>
        ) : null}
        {err ? (
          <p className="rounded-xl bg-rose-50 px-3 py-2 text-fluid-xs text-rose-700" role="alert">
            {err}
          </p>
        ) : null}
      </div>
    </Modal>
  );
}
