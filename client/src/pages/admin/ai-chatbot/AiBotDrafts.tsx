import { useCallback, useEffect, useRef, useState } from 'react';
import { getToken } from '../../../stores/auth';
import { toast, confirmDialog } from '../../../components/ui/Toast';
import { Button } from '../../../components/ui/Button';
import { SegmentedControl } from '../../../components/ui/SegmentedControl';
import { OnOffSwitch } from '../../../components/ui/OnOffSwitch';
import { soomgoExtRequest, soomgoExtensionVersion } from '../../../api/soomgoExtension';
import { createAiBotDraft, decideAiBotDraft, fetchAiBotDrafts, fetchAiBotOutbox, reportAiBotDraftResult, type AiBotDraft, type AiBotOrderFields, type AiBotTurn } from '../../../api/aiChatbot';
import { createOrderForm, sendOrderFormOrderLinkAlimtalk } from '../../../api/orderform';
import { FIELD_INPUT } from './aiBotShared';
import { aiChatbotActiveStage } from '@shared/aiChatbot';
import { ORDER_FORM_CLEANING_KIND_OPTIONS, type OrderFormCleaningKind } from '@shared/orderFormCleaningKind';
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
  const [orderFor, setOrderFor] = useState<AiBotDraft | null>(null);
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
                {d.note ? <p className="text-fluid-xs text-emerald-800">{d.note}</p> : null}
                {d.disclosure && d.status === 'PENDING' ? <p className="text-fluid-2xs text-slate-500">이 방에서는 처음이라 「AI 가 상담해요」 안내를 먼저 보내요.</p> : null}
                {(d.finalText ?? d.draftText) ? <p className="whitespace-pre-wrap rounded-xl bg-white px-3 py-2.5 text-fluid-sm leading-relaxed text-slate-900">{d.finalText ?? d.draftText}</p> : null}
                {(d.forms ?? []).map((f) => (
                  <div key={f.name} className="flex flex-col gap-1 rounded-xl bg-blue-50 px-3 py-2.5">
                    <span className="text-fluid-2xs font-bold text-blue-900">이어서 보낼 서식 「{f.name}」</span>
                    <p className="line-clamp-3 whitespace-pre-wrap text-fluid-xs leading-relaxed text-slate-800">{f.messages.join('\n')}</p>
                  </div>
                ))}
                {d.error ? <p className="text-fluid-xs text-rose-700">{d.error}</p> : null}
                {d.action?.type === 'orderform' ? (
                  <div className="flex flex-col gap-1 rounded-xl bg-blue-50 px-3 py-2.5">
                    <span className="text-fluid-2xs font-bold text-blue-900">발주서 발급 준비 (알림톡으로 링크 보내기)</span>
                    <p className="text-fluid-xs leading-relaxed text-slate-800">
                      {[d.action.fields.name || '이름 없음', d.action.fields.pyeong ? `${d.action.fields.pyeong}평` : '', d.action.fields.date, d.action.fields.time, d.action.fields.total ? `총 ${d.action.fields.total.toLocaleString('ko-KR')}원` : '총액 없음', d.action.fields.phone ? '전화번호 받음' : '전화번호 없음'].filter(Boolean).join(' · ')}
                    </p>
                  </div>
                ) : null}
                {canEdit && d.status === 'PENDING' ? (
                  <div className="flex flex-wrap gap-2">
                    {d.action?.type === 'orderform' ? (
                      <Button variant="primary" disabled={busyId === d.id} onClick={() => setOrderFor(d)}>
                        발주서 확인하고 보내기
                      </Button>
                    ) : null}
                    <Button variant={d.action ? 'secondary' : 'primary'} disabled={busyId === d.id} onClick={() => void decide(d, 'send')}>
                      {d.action ? '발주서 없이 글만 보내기' : '그대로 보내기'}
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

      {orderFor ? (
        <OrderModal
          draft={orderFor}
          brandId={brandId}
          onClose={() => setOrderFor(null)}
          onIssued={async () => {
            const d = orderFor;
            setOrderFor(null);
            await decide(d, 'send');
          }}
        />
      ) : null}
      {edit ? <EditModal draft={edit} busy={busyId === edit.id} onClose={() => setEdit(null)} onSend={(text) => void decide(edit, 'send', text)} /> : null}
    </div>
  );
}

export function EditModal({ draft, busy, onClose, onSend }: { draft: AiBotDraft; busy: boolean; onClose: () => void; onSend: (text: string) => void }) {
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

/** 발주서 발급 — 봇이 모은 내용을 사람이 확인·고친 뒤 발급하고, 링크를 알림톡으로 보낸다 */
export function OrderModal({ draft, brandId, onClose, onIssued }: { draft: AiBotDraft; brandId: string; onClose: () => void; onIssued: () => Promise<void> }) {
  const f0 = draft.action!.fields;
  const [f, setF] = useState<AiBotOrderFields>({ ...f0, phone: f0.phone ?? '', extras: (f0.extras ?? []).slice(0, 5) });
  const [kind, setKind] = useState<OrderFormCleaningKind>('MOVE_IN');
  const extras = (f.extras ?? []).filter((x) => x.name.trim() && x.amount > 0);
  const extraSum = extras.reduce((a, x) => a + x.amount, 0);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const phone = (f.phone ?? '').replace(/\D/g, '');
  const ready = f.name.trim().length >= 2 && /^01\d{8,9}$/.test(phone) && (f.total ?? 0) > 0 && (f.total ?? 0) >= extraSum;
  const num = (v: string) => {
    const n = Number(v.replace(/[^0-9]/g, ''));
    return n > 0 ? n : null;
  };
  const issue = async () => {
    const t = getToken();
    if (!t || !ready) return;
    setBusy(true);
    setErr('');
    try {
      const of = await createOrderForm(t, {
        customerName: f.name.trim(),
        customerPhone: phone,
        totalAmount: f.total ?? 0,
        // 추가 요금이 있으면 기본 금액과 「추가 시공」 줄로 나눠 넣는다(총액은 서버가 다시 더한다)
        ...(extras.length ? { extraWorks: extras.map((x) => ({ name: x.name.trim().slice(0, 30), amountWon: x.amount })), baseAmount: (f.total ?? 0) - extraSum, cleaningKind: kind } : {}),
        ...(f.deposit ? { depositAmount: f.deposit } : {}),
        ...(f.date ? { preferredDate: f.date } : {}),
        optionNote: [f.pyeong ? `공급 ${f.pyeong}평(고객 말씀 기준)` : '', f.time ? `희망 시간: ${f.time}` : '', 'AI 상담봇이 숨고 대화에서 모은 내용'].filter(Boolean).join(' / '),
        leadSource: '숨고',
        operatingCompanyId: brandId,
      });
      try {
        await sendOrderFormOrderLinkAlimtalk(t, of.id, { toPhone: phone });
      } catch (e) {
        // 발주서는 이미 만들어졌다 — 알림톡만 실패한 것
        setErr(`발주서는 발급됐는데 알림톡을 보내지 못했어요. 서비스접수 → 발주서 목록에서 다시 보내 주세요. (${e instanceof Error ? e.message : '오류'})`);
        setBusy(false);
        return;
      }
      toast.success('발주서를 발급하고 알림톡으로 링크를 보냈어요.');
      await onIssued();
    } catch (e) {
      setErr(e instanceof Error ? e.message : '발주서를 발급하지 못했어요.');
      setBusy(false);
    }
  };
  const row = 'grid grid-cols-[72px_minmax(0,1fr)] items-center gap-x-3';
  return (
    <Modal
      narrow
      title="발주서 확인하고 보내기"
      onClose={onClose}
      footer={
        <>
          <span className="flex-1" />
          <Button size="lg" onClick={onClose}>
            닫기
          </Button>
          <Button variant="primary" size="lg" disabled={busy || !ready} onClick={() => void issue()}>
            {busy ? '발급하는 중…' : '발급하고 알림톡 보내기'}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3 py-1">
        <p className="text-fluid-xs leading-relaxed text-slate-500">봇이 대화에서 모은 내용이에요. 틀린 곳을 고친 뒤 발급해 주세요. 발급하면 고객 휴대폰으로 발주서 링크 알림톡이 나가고, 이어서 아래 답이 숨고로 나가요.</p>
        {draft.note ? <p className="text-fluid-xs text-emerald-800">{draft.note}</p> : null}
        <div className={row}>
          <label htmlFor="aibot-of-name" className="text-fluid-xs text-slate-500">
            고객 이름
          </label>
          <input id="aibot-of-name" type="text" maxLength={40} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} className={`${FIELD_INPUT} w-[200px]`} />
        </div>
        <div className={row}>
          <label htmlFor="aibot-of-phone" className="text-fluid-xs text-slate-500">
            휴대폰
          </label>
          <input id="aibot-of-phone" type="tel" maxLength={13} value={f.phone ?? ''} onChange={(e) => setF({ ...f, phone: e.target.value })} placeholder="01012345678" className={`${FIELD_INPUT} w-[200px]`} />
        </div>
        <div className={row}>
          <label htmlFor="aibot-of-total" className="text-fluid-xs text-slate-500">
            총 금액
          </label>
          <span className="flex flex-wrap items-center gap-2 text-fluid-sm text-slate-700">
            <input id="aibot-of-total" type="text" inputMode="numeric" value={f.total ? f.total.toLocaleString('ko-KR') : ''} onChange={(e) => setF({ ...f, total: num(e.target.value) })} className={`${FIELD_INPUT} w-[140px] text-right`} />원 · 예약금
            <input type="text" inputMode="numeric" aria-label="예약금" value={f.deposit ? f.deposit.toLocaleString('ko-KR') : ''} onChange={(e) => setF({ ...f, deposit: num(e.target.value) })} placeholder="기본값" className={`${FIELD_INPUT} w-[110px] text-right`} />원
          </span>
        </div>
        <div className={row}>
          <label htmlFor="aibot-of-date" className="text-fluid-xs text-slate-500">
            청소 날짜
          </label>
          <span className="flex flex-wrap items-center gap-2 text-fluid-sm text-slate-700">
            <input id="aibot-of-date" type="date" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} className={`${FIELD_INPUT} w-[160px]`} />
            <input type="text" aria-label="희망 시간" maxLength={20} value={f.time} onChange={(e) => setF({ ...f, time: e.target.value })} placeholder="오전 / 오후" className={`${FIELD_INPUT} w-[120px]`} />
          </span>
        </div>
        <div className={row}>
          <label htmlFor="aibot-of-py" className="text-fluid-xs text-slate-500">
            공급 평수
          </label>
          <span className="flex items-center gap-2 text-fluid-sm text-slate-700">
            <input id="aibot-of-py" type="text" inputMode="numeric" value={f.pyeong ?? ''} onChange={(e) => setF({ ...f, pyeong: num(e.target.value) })} className={`${FIELD_INPUT} w-[80px] text-right`} />평
          </span>
        </div>
        {(f.extras ?? []).length ? (
          <div className="flex flex-col gap-1.5 rounded-xl bg-slate-50 px-3 py-2.5">
            <p className="text-fluid-xs font-bold text-slate-900">
              추가 요금 <span className="font-normal text-slate-500">— 발주서 「추가 시공」 칸으로 들어가요. 기본 금액 {Math.max(0, (f.total ?? 0) - extraSum).toLocaleString('ko-KR')}원 + 추가 {extraSum.toLocaleString('ko-KR')}원</span>
            </p>
            {(f.extras ?? []).map((x, i) => (
              <div key={i} className="flex items-center gap-2">
                <input type="text" aria-label={`추가 요금 ${i + 1} 이름`} maxLength={30} value={x.name} onChange={(e) => setF({ ...f, extras: (f.extras ?? []).map((y, j) => (j === i ? { ...y, name: e.target.value } : y)) })} className={`${FIELD_INPUT} min-w-0 flex-1`} />
                <input type="text" inputMode="numeric" aria-label={`추가 요금 ${i + 1} 금액`} value={x.amount ? x.amount.toLocaleString('ko-KR') : ''} onChange={(e) => setF({ ...f, extras: (f.extras ?? []).map((y, j) => (j === i ? { ...y, amount: num(e.target.value) ?? 0 } : y)) })} className={`${FIELD_INPUT} w-[120px] text-right`} />
                <span className="text-fluid-xs text-slate-500">원</span>
                <Button size="sm" variant="quiet" aria-label={`${x.name} 빼기`} onClick={() => setF({ ...f, extras: (f.extras ?? []).filter((_, j) => j !== i) })}>
                  빼기
                </Button>
              </div>
            ))}
            {extras.length ? (
              <label className="flex items-center gap-2 text-fluid-xs text-slate-500">
                청소 종류
                <select value={kind} onChange={(e) => setKind(e.target.value as OrderFormCleaningKind)} className={`${FIELD_INPUT} w-[140px]`}>
                  {ORDER_FORM_CLEANING_KIND_OPTIONS.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </select>
              </label>
            ) : null}
            {(f.total ?? 0) < extraSum ? <p className="text-fluid-xs text-rose-700">추가 요금 합계가 총 금액보다 커요.</p> : null}
          </div>
        ) : null}
        {!ready ? <p className="text-fluid-xs text-amber-800">고객 이름, 휴대폰 번호, 총 금액이 있어야 발급할 수 있어요.</p> : null}
        <p className="whitespace-pre-wrap rounded-xl bg-slate-50 px-3 py-2.5 text-fluid-xs leading-relaxed text-slate-700">{draft.draftText}</p>
        {err ? (
          <p className="rounded-xl bg-rose-50 px-3 py-2 text-fluid-xs text-rose-700" role="alert">
            {err}
          </p>
        ) : null}
      </div>
    </Modal>
  );
}
