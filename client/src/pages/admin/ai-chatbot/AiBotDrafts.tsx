import { useCallback, useEffect, useRef, useState } from 'react';
import { getToken } from '../../../stores/auth';
import { toast, confirmDialog } from '../../../components/ui/Toast';
import { Button } from '../../../components/ui/Button';
import { SegmentedControl } from '../../../components/ui/SegmentedControl';
import { OnOffSwitch } from '../../../components/ui/OnOffSwitch';
import { soomgoExtRequest, soomgoExtensionVersion } from '../../../api/soomgoExtension';
import { createAiBotDraft, decideAiBotDraft, fetchAiBotDrafts, fetchAiBotOutbox, reportAiBotDraftResult, type AiBotDraft, type AiBotTurn } from '../../../api/aiChatbot';
import { aiChatbotActiveStage } from '@shared/aiChatbot';
import { Modal } from './AiChatbotKnowledge';
import { CARD, Chip, type AiBotCtx } from './aiBotShared';

type Tab = 'pending' | 'done' | 'dismissed';
const sleep = (ms: number) => new Promise((r) => window.setTimeout(r, ms));
const TICK_MS = 20_000;

type InboxRow = { chatId?: string; customerName?: string | null; unreadCount?: number; previewKind?: string; messagePreview?: string | null; previewText?: string; capturedAt?: number };

/**
 * 초안함 — 봇이 쓴 답을 확인하고 보낸다.
 * 「이 PC에서 봇 돌리기」를 켜 둔 PC 가 숨고 창에서 새 고객 말을 읽어 초안을 만들고, 보내기로 한 글을 대신 보낸다.
 */
export function AiBotDrafts({ ctx, onPending }: { ctx: AiBotCtx; onPending?: (n: number) => void }) {
  const { brandId, brandName, settings, brand, canEdit } = ctx;
  const [tab, setTab] = useState<Tab>('pending');
  const [items, setItems] = useState<AiBotDraft[]>([]);
  const [loading, setLoading] = useState(true);
  const [edit, setEdit] = useState<AiBotDraft | null>(null);
  const [busyId, setBusyId] = useState('');
  const [running, setRunning] = useState(false);
  const [runLog, setRunLog] = useState('');
  const seenRef = useRef<Set<string>>(new Set());
  const startedRef = useRef(0);
  const tickingRef = useRef(false);

  const reload = useCallback(async () => {
    const t = getToken();
    if (!t) return;
    try {
      const r = await fetchAiBotDrafts(t, tab);
      setItems(r.items);
      onPending?.(r.pending);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : '초안을 불러오지 못했어요.');
    } finally {
      setLoading(false);
    }
  }, [tab, onPending]);

  useEffect(() => {
    setLoading(true);
    void reload();
    const id = window.setInterval(() => void reload(), 15_000);
    return () => window.clearInterval(id);
  }, [reload]);

  const decide = async (d: AiBotDraft, action: 'send' | 'dismiss', text?: string) => {
    const t = getToken();
    if (!t) return;
    if (action === 'dismiss') {
      const ok = await confirmDialog({ title: '이 초안을 버릴까요?', body: '고객에게는 아무것도 나가지 않아요.', confirmLabel: '버리기', danger: true });
      if (!ok) return;
    }
    setBusyId(d.id);
    try {
      await decideAiBotDraft(t, d.id, action, text);
      toast.success(action === 'send' ? '보내기로 했어요. 봇을 돌리는 PC 가 곧 보내요.' : '버렸어요.');
      setEdit(null);
      await reload();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : '처리하지 못했어요.');
      await reload();
    } finally {
      setBusyId('');
    }
  };

  /** 한 바퀴 — 보낼 글 하나 보내고, 새 고객 말 하나에 초안을 쓴다 */
  const tick = useCallback(async () => {
    const t = getToken();
    if (!t || tickingRef.current) return;
    tickingRef.current = true;
    try {
      const st = (await soomgoExtRequest('status', null, 15000)) as { ok?: boolean; window?: boolean; loggedIn?: boolean; brand?: { key?: string; name?: string | null }; chatInbox?: InboxRow[] };
      if (!st.window) return setRunLog('숨고 창이 없어요. 「숨고 창 열기」를 눌러 주세요.');
      if (!st.loggedIn) return setRunLog('숨고 창에 로그인되어 있지 않아요.');
      if (st.brand?.key !== brandId) return setRunLog(`숨고 창이 ${st.brand?.name ?? '다른 브랜드'} 계정이에요. ${brandName} 계정으로 바꿔 주세요.`);

      // 1) 보내기로 한 글
      const out = await fetchAiBotOutbox(t, brandId);
      const job = out.items[0];
      if (job && (job.finalText || job.forms?.length)) {
        setRunLog('보내기로 한 글을 보내는 중…');
        try {
          const opened = await soomgoExtRequest('openRoom', { chatId: job.chatId }, 40000);
          if (!opened.ok) throw new Error(opened.error || '채팅방을 열지 못했어요.');
          await sleep((brand.replyDelayMinSec + Math.random() * Math.max(0, brand.replyDelayMaxSec - brand.replyDelayMinSec)) * 1000);
          if (job.disclosure) {
            const d = await soomgoExtRequest('sendText', { chatId: job.chatId, text: job.disclosure }, 40000);
            if (!d.ok) throw new Error(d.error || '안내를 보내지 못했어요.');
            await sleep(1800);
          }
          if (job.finalText) {
            const s = await soomgoExtRequest('sendText', { chatId: job.chatId, text: job.finalText }, 40000);
            if (!s.ok) throw new Error(s.error || '보내지 못했어요.');
          }
          // 정해진 서식은 글 그대로, 메시지 하나씩
          for (const f of job.forms ?? []) {
            for (const m of f.messages) {
              await sleep(1500 + Math.random() * 1500);
              const fs = await soomgoExtRequest('sendText', { chatId: job.chatId, text: m }, 40000);
              if (!fs.ok) throw new Error(fs.error || `서식 「${f.name}」을 보내지 못했어요.`);
            }
          }
          await reportAiBotDraftResult(t, job.id, true);
        } catch (e) {
          await reportAiBotDraftResult(t, job.id, false, e instanceof Error ? e.message : '보내지 못했어요.').catch(() => undefined);
        }
        await soomgoExtRequest('backToList', null, 30000);
        await reload();
        return setRunLog('한 건 처리했어요.');
      }

      // 2) 새 고객 말 → 초안
      if (!aiChatbotActiveStage(settings, brandId)) return setRunLog('지금은 근무 시간이 아니거나 봇이 꺼져 있어요. 새 초안은 쓰지 않아요.');
      const fresh = (st.chatInbox ?? []).filter((r) => {
        if (!r.chatId || !(Number(r.unreadCount) > 0)) return false;
        if (r.previewKind === 'quote_read' || r.previewKind === 'smart_quote') return false;
        if ((r.capturedAt ?? 0) < startedRef.current - 60_000) return false; // 켜기 전에 쌓인 것은 건드리지 않는다
        return !seenRef.current.has(`${r.chatId}|${r.messagePreview ?? r.previewText ?? ''}`);
      });
      const row = fresh[0];
      if (!row?.chatId) return setRunLog('새 고객 말을 기다리는 중…');
      seenRef.current.add(`${row.chatId}|${row.messagePreview ?? row.previewText ?? ''}`);
      setRunLog('새 고객 말을 읽고 초안을 쓰는 중…');
      const tr = await soomgoExtRequest('learnReadTranscript', { chatId: row.chatId }, 60000);
      await soomgoExtRequest('backToList', null, 30000);
      if (!tr.ok) return setRunLog(tr.error || '대화를 읽지 못했어요.');
      const data = tr as unknown as { customerName: string | null; messages: (AiBotTurn & { from: string })[] };
      const messages = (data.messages ?? []).filter((m) => m.from === 'c' || m.from === 'p' || m.from === 's') as AiBotTurn[];
      const r = await createAiBotDraft(t, { operatingCompanyId: brandId, chatId: row.chatId, customerName: data.customerName ?? row.customerName ?? null, messages });
      await reload();
      setRunLog(r.item ? '초안 하나를 썼어요.' : '초안을 쓸 내용이 없었어요.');
    } catch (e) {
      setRunLog(e instanceof Error ? e.message : '잠깐 문제가 있었어요. 다음 바퀴에 다시 해요.');
    } finally {
      tickingRef.current = false;
    }
  }, [brandId, brandName, brand.replyDelayMinSec, brand.replyDelayMaxSec, settings, reload]);

  useEffect(() => {
    if (!running) return;
    startedRef.current = Date.now();
    void tick();
    const id = window.setInterval(() => void tick(), TICK_MS);
    return () => window.clearInterval(id);
  }, [running, tick]);

  const ext = soomgoExtensionVersion();
  const openSoomgo = async () => {
    const st = (await soomgoExtRequest('status', null, 10000)) as { window?: boolean };
    const r = await soomgoExtRequest('place', st.window ? { focus: true } : { bounds: { left: 0, top: 0, width: 560, height: 920 }, focus: true }, 25000);
    if (!r.ok) toast.error(r.error || '숨고 창을 열지 못했어요.');
  };

  return (
    <div className="flex flex-col gap-4">
      {canEdit ? (
        <section className={`${CARD} flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-4`}>
          <div className="flex min-w-[260px] flex-1 flex-col gap-1">
            <span className="text-fluid-base font-bold text-slate-900">이 PC에서 봇 돌리기</span>
            <span className="text-fluid-xs leading-relaxed text-slate-500">
              켜 두면 이 PC의 숨고 창({brandName})에서 새 고객 말을 읽어 초안을 쓰고, 「보내기」로 정한 글을 대신 보내요. 이 화면을 닫으면 멈춰요. 한 PC에서만 켜 주세요.
            </span>
            {running ? (
              <span className="text-fluid-xs text-blue-800" aria-live="polite">
                {runLog || '시작하는 중…'}
              </span>
            ) : null}
          </div>
          {ext ? (
            <>
              <Button onClick={() => void openSoomgo()}>숨고 창 열기</Button>
              <OnOffSwitch checked={running} onChange={setRunning} />
            </>
          ) : (
            <Chip tone="warn">이 크롬에 숨고 연동 확장이 없어요</Chip>
          )}
        </section>
      ) : null}

      <section className={`${CARD} flex flex-col gap-3 px-5 py-4`}>
        <SegmentedControl<Tab>
          ariaLabel="초안 종류"
          value={tab}
          onChange={setTab}
          options={[
            { value: 'pending', label: '확인 기다림' },
            { value: 'done', label: '보낸 것' },
            { value: 'dismissed', label: '버린 것' },
          ]}
        />
        {loading ? (
          <p className="py-8 text-center text-fluid-sm text-slate-400">불러오는 중…</p>
        ) : items.length === 0 ? (
          <p className="py-8 text-center text-fluid-sm text-slate-500">
            {tab === 'pending' ? '확인을 기다리는 초안이 없어요. 봇을 돌리는 PC 가 새 고객 말을 읽으면 여기에 생겨요.' : '아직 없어요.'}
          </p>
        ) : (
          <ul className="flex flex-col gap-3">
            {items.map((d) => (
              <li key={d.id} className="flex flex-col gap-2 rounded-xl bg-slate-50 p-4">
                <div className="flex flex-wrap items-center gap-2 text-fluid-xs">
                  <span className="font-bold text-slate-900">{d.customerLabel}</span>
                  <span className="text-slate-500">숨고 · {new Date(d.createdAt).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })}</span>
                  {d.handoffReason ? <Chip tone="warn">사람이 답해야 해요 — {d.handoffReason}</Chip> : null}
                  {d.status === 'SENT' ? <Chip tone="on">보냄</Chip> : d.status === 'APPROVED' ? <Chip tone="info">보내는 중</Chip> : d.status === 'FAILED' ? <Chip tone="warn">보내지 못함</Chip> : null}
                </div>
                <p className="whitespace-pre-wrap text-fluid-xs leading-relaxed text-slate-600">고객: {d.customerMessage}</p>
                {d.disclosure && d.status === 'PENDING' ? <p className="text-fluid-2xs text-slate-500">이 방에서는 처음이라 「AI 가 상담해요」 안내를 먼저 보내요.</p> : null}
                {(d.finalText ?? d.draftText) ? <p className="whitespace-pre-wrap rounded-xl bg-white px-3 py-2.5 text-fluid-sm leading-relaxed text-slate-900">{d.finalText ?? d.draftText}</p> : null}
                {(d.forms ?? []).map((f) => (
                  <div key={f.name} className="flex flex-col gap-1 rounded-xl bg-blue-50 px-3 py-2.5">
                    <span className="text-fluid-2xs font-bold text-blue-900">이어서 보낼 서식 「{f.name}」</span>
                    <p className="line-clamp-3 whitespace-pre-wrap text-fluid-xs leading-relaxed text-slate-800">{f.messages.join('\n')}</p>
                  </div>
                ))}
                {d.error ? <p className="text-fluid-xs text-rose-700">{d.error}</p> : null}
                {canEdit && d.status === 'PENDING' ? (
                  <div className="flex flex-wrap gap-2">
                    <Button variant="primary" disabled={busyId === d.id} onClick={() => void decide(d, 'send')}>
                      그대로 보내기
                    </Button>
                    <Button disabled={busyId === d.id} onClick={() => setEdit(d)}>
                      고쳐서 보내기
                    </Button>
                    <span className="flex-1" />
                    <Button variant="quiet" disabled={busyId === d.id} onClick={() => void decide(d, 'dismiss')}>
                      버리기
                    </Button>
                  </div>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </section>

      {edit ? <EditModal draft={edit} busy={busyId === edit.id} onClose={() => setEdit(null)} onSend={(text) => void decide(edit, 'send', text)} /> : null}
    </div>
  );
}

function EditModal({ draft, busy, onClose, onSend }: { draft: AiBotDraft; busy: boolean; onClose: () => void; onSend: (text: string) => void }) {
  const [text, setText] = useState(draft.draftText);
  return (
    <Modal
      narrow
      title={`${draft.customerLabel} 님께 보낼 답`}
      onClose={onClose}
      footer={
        <>
          <span className="flex-1" />
          <Button size="lg" onClick={onClose}>
            닫기
          </Button>
          <Button variant="primary" size="lg" disabled={busy || (!text.trim() && !(draft.forms ?? []).length)} onClick={() => onSend(text)}>
            보내기
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3 py-1">
        <div className="flex max-h-[200px] flex-col gap-1.5 overflow-y-auto rounded-xl bg-canvas p-3">
          {draft.context.slice(-6).map((t, i) => (
            <p key={i} className={`max-w-[88%] whitespace-pre-wrap rounded-xl px-3 py-1.5 text-fluid-xs leading-relaxed ${t.from === 'p' ? 'self-end bg-slate-900 text-white' : 'self-start bg-white text-slate-900'}`}>
              {t.text.length > 300 ? `${t.text.slice(0, 300)}…` : t.text}
            </p>
          ))}
          <p className="max-w-[88%] self-start whitespace-pre-wrap rounded-xl bg-white px-3 py-1.5 text-fluid-xs leading-relaxed text-slate-900 ring-2 ring-inset ring-blue-700">{draft.customerMessage}</p>
        </div>
        <label htmlFor="aibot-draft-edit" className="text-fluid-xs text-slate-500">
          보낼 글
        </label>
        <textarea id="aibot-draft-edit" rows={5} maxLength={2000} value={text} onChange={(e) => setText(e.target.value)} className="w-full resize-none rounded-lg bg-field px-3 py-2.5 text-fluid-sm leading-relaxed text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-300" />
      </div>
    </Modal>
  );
}
