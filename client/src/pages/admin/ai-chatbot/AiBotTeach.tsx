import { useEffect, useRef, useState } from 'react';
import { getToken } from '../../../stores/auth';
import { Button } from '../../../components/ui/Button';
import { describeAiChatbotChange, type AiChatbotChange } from '@shared/aiChatbot';
import { teachAiBot } from '../../../api/aiChatbot';
import type { AiBotCtx } from './aiBotShared';
import fabIcon from '../../../assets/ai-teach-fab.webp';

type Msg = { role: 'user' | 'assistant'; text: string; changes?: AiChatbotChange[]; state?: 'applied' | 'skipped' };

const HINTS = ['공급 35평 아파트는 38만 원으로 해 줘', '이번 주 토요일은 예약 마감이야', '페이백은 2만 원, 별점 5점 리뷰 남기면', '베란다 확장형이면 3만 원 더 받아'];

/**
 * 말로 가르치기 — 화면 아래에 늘 떠 있는 단추. 열어서 말로 시키면 「이렇게 바꿀게요」를 보여 주고,
 * 「적용」을 눌러야 저장된다.
 */
const TALK_KEY = 'cb_aibot_teach_';
/** 「모든 브랜드에 함께 적용」 — 두 브랜드 설정은 멘트만 다르고 규칙은 같아서 기본으로 켜 둔다 */
const ALL_KEY = 'cb_aibot_teach_all';
function loadAll(): boolean {
  try {
    return localStorage.getItem(ALL_KEY) !== '0';
  } catch {
    return true;
  }
}
function loadTalk(brandId: string): Msg[] {
  try {
    const raw = JSON.parse(localStorage.getItem(TALK_KEY + brandId) || '[]');
    return Array.isArray(raw) ? (raw as Msg[]).filter((m) => m && (m.role === 'user' || m.role === 'assistant') && typeof m.text === 'string').slice(-40) : [];
  } catch {
    return [];
  }
}
/** 바뀐 것이 어느 화면에 들어갔는지 — 「응대 규칙」「견적 금액·페이백」… */
function placesOf(changes: AiChatbotChange[]): string {
  const where = (op: string) => (op.startsWith('rule') ? '응대 규칙 › 규칙' : op.startsWith('extra') ? '응대 규칙 › 추가 요금' : op.startsWith('note') ? '응대 규칙 › 가르친 것' : op.startsWith('form') ? '응대 규칙 › 정해진 서식' : op.startsWith('pric') || op.startsWith('payback') ? '응대 규칙 › 견적 금액·페이백' : op.startsWith('booking') ? '근무 일정' : '응대 규칙');
  return [...new Set(changes.map((c) => where(c.op)))].join(', ');
}
export function AiBotTeach({ ctx }: { ctx: AiBotCtx }) {
  const { brand, brandId, brandName, brandNames, applyChanges } = ctx;
  const [open, setOpen] = useState(false);
  // 다른 브랜드들 — 함께 적용할 곳
  const otherIds = Object.keys(brandNames ?? {}).filter((id) => id !== brandId);
  const [all, setAll] = useState(loadAll);
  const toggleAll = () => {
    setAll((v) => {
      try {
        localStorage.setItem(ALL_KEY, v ? '0' : '1');
      } catch {
        /* 못 남겨도 그대로 쓴다 */
      }
      return !v;
    });
  };
  const applyTo = all && otherIds.length ? otherIds : [];
  const applyNames = applyTo.length ? [brandName, ...applyTo.map((id) => brandNames?.[id] ?? '')].filter(Boolean).join('·') : brandName;
  const [msgs, setMsgs] = useState<Msg[]>(() => loadTalk(brandId));
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const endRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    if (open) endRef.current?.scrollIntoView({ block: 'nearest' });
  }, [open, msgs.length, busy]);
  useEffect(() => {
    if (open) inputRef.current?.focus();
  }, [open]);
  // 브랜드를 바꾸면 대화를 새로 시작한다(다른 브랜드 설정에 잘못 적용하지 않게)
  const brandRef = useRef(brandId);
  useEffect(() => {
    if (brandRef.current === brandId) return;
    brandRef.current = brandId;
    setMsgs(loadTalk(brandId));
    setError('');
  }, [brandId]);
  // 나눈 말을 이 컴퓨터에 남겨 둔다 — 화면이 새로 열려도(프로그램 업데이트 등) 아직 「적용」하지 않은 것이 사라지지 않게
  useEffect(() => {
    try {
      localStorage.setItem(TALK_KEY + brandRef.current, JSON.stringify(msgs.slice(-40)));
    } catch {
      /* 못 남겨도 그대로 쓴다 */
    }
  }, [msgs]);
  const waiting = msgs.filter((m) => m.changes && !m.state).length;

  const send = async (raw?: string) => {
    const body = (raw ?? text).trim();
    const t = getToken();
    if (!body || !t || busy) return;
    const next: Msg[] = [...msgs, { role: 'user', text: body }];
    setMsgs(next);
    setText('');
    setError('');
    setBusy(true);
    try {
      const r = await teachAiBot(
        t,
        brandId,
        next.map((m) => ({ role: m.role, text: m.state === 'applied' ? `${m.text}\n(적용함)` : m.state === 'skipped' ? `${m.text}\n(적용하지 않음)` : m.text })),
      );
      setMsgs([...next, { role: 'assistant', text: r.reply || (r.changes.length ? '이렇게 바꿀게요.' : '무엇을 바꿀지 알려 주세요.'), ...(r.changes.length ? { changes: r.changes } : {}) }]);
    } catch (e) {
      setError(e instanceof Error ? e.message : '답을 받지 못했어요.');
    } finally {
      setBusy(false);
    }
  };

  const decide = async (i: number, apply: boolean) => {
    const m = msgs[i];
    if (!m?.changes || m.state || busy) return;
    if (apply) {
      setBusy(true);
      // 이 변경을 시킨 말(바로 앞의 내 말)을 학습 기록에 같이 남긴다
      const said = [...msgs.slice(0, i)].reverse().find((x) => x.role === 'user')?.text;
      const ok = await applyChanges(m.changes, `${applyNames} 설정에 적용했어요.`, { source: '말로 가르치기', instruction: said }, applyTo);
      setBusy(false);
      if (!ok) return;
    }
    setMsgs((p) => p.map((x, j) => (j === i ? { ...x, state: apply ? 'applied' : 'skipped' } : x)));
  };

  return (
    <>
      {open ? (
        <section
          aria-label="말로 가르치기"
          data-cb-keep
          className="fixed z-[700] flex flex-col overflow-hidden rounded-2xl bg-white shadow-2xl ring-1 ring-slate-200"
          style={{
            right: 'max(16px, env(safe-area-inset-right, 0px))',
            bottom: 'calc(max(20px, env(safe-area-inset-bottom, 0px)) + 78px)',
            width: 'min(420px, calc(100vw - 32px))',
            height: 'min(620px, calc(100dvh - 170px))',
          }}
        >
          <header className="flex items-center gap-2 bg-slate-900 px-4 py-3 text-white">
            <div className="flex min-w-0 flex-1 flex-col">
              <span className="text-fluid-sm font-bold">말로 가르치기</span>
              <span className="truncate text-fluid-2xs text-slate-300">{applyNames} 봇 · 적용을 눌러야 저장돼요{waiting ? ` · 아직 적용 안 한 것 ${waiting}개` : ''}</span>
            </div>
            {otherIds.length ? (
              <label className="flex shrink-0 cursor-pointer items-center gap-1.5 rounded-lg px-2 py-1 text-fluid-2xs text-slate-200 hover:bg-slate-700" title="끄면 지금 고른 브랜드에만 저장돼요">
                <input type="checkbox" checked={all} onChange={toggleAll} className="h-3.5 w-3.5 accent-emerald-400" />
                모든 브랜드에
              </label>
            ) : null}
            <button type="button" aria-label="닫기" onClick={() => setOpen(false)} className="rounded-lg px-2 py-1 text-fluid-sm text-slate-200 hover:bg-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white">
              닫기
            </button>
          </header>
          <div className="flex min-h-0 flex-1 flex-col gap-2.5 overflow-y-auto bg-canvas p-3">
            {msgs.length === 0 ? (
              <div className="flex flex-col gap-2 py-2">
                <p className="text-fluid-xs leading-relaxed text-slate-600">가르칠 것, 뺄 것, 금액, 마감 날짜를 평소 말로 적어 주세요. 무엇을 바꿀지 보여 드리고, 「적용」을 누르면 저장돼요.</p>
                {otherIds.length ? <p className="text-fluid-2xs leading-relaxed text-slate-500">{all ? `「모든 브랜드에」가 켜져 있어 ${applyNames} 봇에 같이 들어가요. 한 브랜드만의 말투·장점은 위에서 끄고 가르치세요.` : `지금은 ${brandName} 봇에만 들어가요. 두 브랜드 공통 규칙이면 위 「모든 브랜드에」를 켜세요.`}</p> : null}
                {HINTS.map((h) => (
                  <button key={h} type="button" disabled={busy} onClick={() => void send(h)} className="rounded-xl bg-white px-3 py-2 text-left text-fluid-xs text-slate-800 shadow-card hover:bg-blue-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400">
                    {h}
                  </button>
                ))}
              </div>
            ) : null}
            {msgs.map((m, i) => (
              <div key={i} className={`flex max-w-[92%] flex-col gap-2 ${m.role === 'user' ? 'self-end' : 'self-start'}`}>
                <p className={`whitespace-pre-wrap rounded-xl px-3 py-2 text-fluid-xs leading-relaxed ${m.role === 'user' ? 'bg-slate-900 text-white' : 'bg-white text-slate-900'}`}>{m.text}</p>
                {m.changes ? (
                  <div className="flex flex-col gap-2 rounded-xl bg-amber-50 px-3 py-2.5 ring-1 ring-inset ring-amber-300">
                    <span className="text-fluid-2xs font-bold text-amber-900">이렇게 바꿀게요</span>
                    <ul className="flex flex-col gap-1">
                      {m.changes.map((c, j) => (
                        <li key={j} className="text-fluid-xs leading-relaxed text-slate-900">
                          · {describeAiChatbotChange(c, brand)}
                        </li>
                      ))}
                    </ul>
                    {m.state ? (
                      <span className={`text-fluid-2xs font-bold ${m.state === 'applied' ? 'text-emerald-800' : 'text-slate-500'}`}>{m.state === 'applied' ? `적용했어요 — ${placesOf(m.changes)}에 들어갔어요` : '적용하지 않았어요'}</span>
                    ) : (
                      <div className="flex gap-2">
                        <Button variant="primary" size="sm" disabled={busy} onClick={() => void decide(i, true)}>
                          적용{applyTo.length ? ' (모든 브랜드)' : ''}
                        </Button>
                        <Button size="sm" disabled={busy} onClick={() => void decide(i, false)}>
                          적용 안 함
                        </Button>
                      </div>
                    )}
                  </div>
                ) : null}
              </div>
            ))}
            {busy ? <p className="self-start rounded-xl bg-white px-3 py-2 text-fluid-xs text-slate-500">생각하는 중…</p> : null}
            {error ? (
              <p role="alert" className="rounded-xl bg-rose-50 px-3 py-2 text-fluid-xs text-rose-700">
                {error}
              </p>
            ) : null}
            <div ref={endRef} />
          </div>
          <div className="flex items-end gap-2 bg-white p-3">
            <textarea
              ref={inputRef}
              rows={2}
              maxLength={2000}
              aria-label="시킬 말"
              value={text}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  void send();
                }
              }}
              placeholder="예: 22평 미만은 주말에 안 받아"
              className="min-w-0 flex-1 resize-none rounded-lg bg-field px-3 py-2 text-fluid-sm leading-relaxed text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-300"
            />
            <Button variant="primary" disabled={busy || !text.trim()} onClick={() => void send()}>
              보내기
            </Button>
          </div>
        </section>
      ) : null}
      <button
        type="button"
        aria-expanded={open}
        aria-label={open ? '말로 가르치기 접기' : '말로 가르치기 열기'}
        onClick={() => setOpen((v) => !v)}
        className="ai-fab z-[700]"
        style={{ right: 'max(20px, env(safe-area-inset-right, 0px))', bottom: 'max(20px, env(safe-area-inset-bottom, 0px))' }}
      >
        <img src={fabIcon} alt="" />
      </button>
      <span
        aria-hidden
        className="ai-fab-tip z-[700] rounded-xl bg-white px-3 py-1.5 text-fluid-xs font-bold text-slate-900 shadow-card ring-1 ring-slate-200"
        style={{ right: 'calc(max(20px, env(safe-area-inset-right, 0px)) + 76px)', bottom: 'calc(max(20px, env(safe-area-inset-bottom, 0px)) + 16px)' }}
      >
        {open ? '접기' : '말로 가르치기'}
      </span>
    </>
  );
}
