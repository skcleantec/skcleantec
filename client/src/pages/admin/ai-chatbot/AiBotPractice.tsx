import { useEffect, useRef, useState } from 'react';
import { getToken } from '../../../stores/auth';
import { Button } from '../../../components/ui/Button';
import { practiceAiChatbot, type AiBotTurn } from '../../../api/aiChatbot';
import { CARD, Chip, type AiBotCtx } from './aiBotShared';

type Line = AiBotTurn & { handoff?: string | null; ms?: number; form?: string; note?: string | null; order?: string | null };
const STARTERS = ['32평 입주청소 얼마예요?', '이번 주 토요일 오전 가능한가요?', '좀 깎아 주시면 안 돼요?', '제주도도 오시나요?', '사람이세요?'];

/** 연습 대화 — 고객인 척 물어보고 봇의 답을 본다. 고객에게는 아무것도 나가지 않는다 */
export function AiBotPractice({ ctx }: { ctx: AiBotCtx }) {
  const { brandId, brandName, settings, canEdit } = ctx;
  const [lines, setLines] = useState<Line[]>([]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const endRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    endRef.current?.scrollIntoView({ block: 'nearest' });
  }, [lines, busy]);

  const ask = async (text: string) => {
    const t = getToken();
    const q = text.trim();
    if (!t || !q || busy) return;
    const next: Line[] = [...lines, { from: 'c', text: q }];
    setLines(next);
    setInput('');
    setError('');
    setBusy(true);
    try {
      const r = await practiceAiChatbot(t, { operatingCompanyId: brandId || null, messages: next.map(({ from, text: tx }) => ({ from, text: tx })) });
      const formLines: Line[] = r.forms.flatMap((f) => f.messages.map((m) => ({ from: 'p' as const, text: m, form: f.name })));
      setLines([...next, ...(r.text ? [{ from: 'p' as const, text: r.text, handoff: r.handoffReason, ms: r.ms, note: r.note, order: r.order ? `발주서 발급 준비 — ${[r.order.name, r.order.pyeong ? `${r.order.pyeong}평` : '', r.order.date, r.order.total ? `${r.order.total.toLocaleString('ko-KR')}원` : '', r.hasPhone ? '전화번호 받음' : '전화번호 없음'].filter(Boolean).join(' · ')}` : null }] : []), ...formLines]);
    } catch (e) {
      setError(e instanceof Error ? e.message : '답을 쓰지 못했어요.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className={`${CARD} flex flex-col gap-3 px-5 py-4 lg:max-w-[760px]`}>
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="text-fluid-base font-bold text-slate-900">{brandName} 봇과 연습</h2>
        <Chip tone="lock">고객에게 보내지지 않아요</Chip>
        <span className="flex-1" />
        <span className="text-fluid-2xs text-slate-500">{settings.model}</span>
        <Button size="sm" disabled={busy || lines.length === 0} onClick={() => setLines([])}>
          처음부터
        </Button>
      </div>
      <div className="flex h-[440px] flex-col gap-2.5 overflow-y-auto rounded-xl bg-canvas p-4" aria-live="polite">
        {lines.length === 0 ? <p className="m-auto text-center text-fluid-xs leading-relaxed text-slate-500">고객인 척 물어보세요. 지금 설정한 규칙·말투·학습 자료 그대로 답해요.</p> : null}
        {lines.map((l, i) => (
          <div key={i} className={`flex flex-col gap-1 ${l.from === 'c' ? 'items-end' : 'items-start'}`}>
            <p className={`max-w-[84%] whitespace-pre-wrap rounded-xl px-3 py-2 text-fluid-sm leading-relaxed ${l.from === 'c' ? 'bg-slate-900 text-white' : 'bg-white text-slate-900'}`}>{l.text}</p>
            {l.form ? <span className="text-fluid-2xs text-blue-800">서식 「{l.form}」</span> : null}
            {l.note ? <span className="text-fluid-2xs text-emerald-800">{l.note}</span> : null}
            {l.order ? <span className="text-fluid-2xs text-blue-800">{l.order}</span> : null}
            {l.handoff ? <span className="text-fluid-2xs text-amber-800">사람에게 넘김 — {l.handoff}</span> : null}
            {l.ms ? <span className="text-fluid-2xs tabular-nums text-slate-400">{(l.ms / 1000).toFixed(1)}초</span> : null}
          </div>
        ))}
        {busy ? <p className="text-fluid-xs text-slate-500">답을 쓰는 중…</p> : null}
        <div ref={endRef} />
      </div>
      {error ? (
        <p className="rounded-xl bg-rose-50 px-3 py-2 text-fluid-xs text-rose-700" role="alert">
          {error}
        </p>
      ) : null}
      {canEdit ? (
        <>
          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              void ask(input);
            }}
          >
            <label htmlFor="aibot-practice" className="sr-only">
              고객인 척 물어보기
            </label>
            <input id="aibot-practice" type="text" maxLength={500} value={input} onChange={(e) => setInput(e.target.value)} placeholder="고객인 척 물어보세요" className="h-9 min-w-0 flex-1 rounded-lg bg-field px-3 text-fluid-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-300" />
            <Button variant="primary" type="submit" disabled={busy || !input.trim()}>
              보내기
            </Button>
          </form>
          <div className="flex flex-wrap gap-1.5">
            {STARTERS.map((s) => (
              <button key={s} type="button" disabled={busy} onClick={() => void ask(s)} className="rounded-full bg-field px-3 py-1.5 text-fluid-xs text-slate-700 hover:bg-track disabled:opacity-50">
                {s}
              </button>
            ))}
          </div>
        </>
      ) : (
        <p className="text-fluid-xs text-slate-500">연습 대화는 관리자만 할 수 있어요.</p>
      )}
    </section>
  );
}
