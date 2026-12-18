import { useCallback, useEffect, useMemo, useState } from 'react';
import { getToken } from '../../../stores/auth';
import { Button } from '../../../components/ui/Button';
import { SegmentedControl } from '../../../components/ui/SegmentedControl';
import { toast } from '../../../components/ui/Toast';
import { fetchAiBotHistoryRoom, fetchAiBotHistoryRooms, reviewAiBotDraft, type AiBotDraft, type AiBotHistoryRoom, type AiBotHistoryRow } from '../../../api/aiChatbot';
import { CARD, TurnBubble, type AiBotCtx } from './aiBotShared';
import { Tag } from './AiBotControl';
import { useAiBotLive } from './useAiBotLive';

const CHANNEL: Record<string, { label: string; cls: string }> = {
  soomgo: { label: '숨고', cls: 'bg-violet-600 text-white' },
  miso: { label: '미소', cls: 'bg-teal-600 text-white' },
  kakao: { label: '카카오', cls: 'bg-yellow-300 text-slate-900' },
};

const STATUS: Record<AiBotDraft['status'], string> = {
  PENDING: '확인 기다리는 중',
  APPROVED: '보내는 중',
  SENDING: '보내는 중',
  SENT: '고객에게 보냄',
  DISMISSED: '버림',
  FAILED: '보내기 실패',
  PASSED: '보내지 않음 · 사람이 직접 답함',
};

function senderLabel(m: { by?: string | null; how?: string }, channel?: string): string {
  const who = m.by?.trim() || '직원';
  if (m.how === 'bot') return `봇 초안 · ${who} 확인`;
  if (m.how === 'botEdit') return `봇 초안을 ${who} 님이 고침`;
  if (m.how === 'manual') return `${who} · 직접 씀`;
  if (m.how === 'form') return `서식 · ${who} 확인`;
  if (m.how === 'phrase') return `${who} · 내 문구`;
  if (m.how === 'photo') return `${who} · 사진`;
  if (m.how === 'crm') return `${who} · CRM에서`;
  if (m.how === 'action') return who;
  return channel === 'miso' ? '미소에서 직접' : '숨고에서 직접';
}

/**
 * 대화 기록 — 실제 대화 사이사이에 「봇이라면 이렇게 답했을 초안」을 끼워 보여 준다.
 * 초안이 좋으면 「좋아요」, 틀렸으면 고쳐 주면 봇이 그 답을 본보기로 배운다.
 */
export function AiBotHistory({ ctx }: { ctx: AiBotCtx }) {
  const { brandId, brandName, canEdit } = ctx;
  const [rooms, setRooms] = useState<AiBotHistoryRoom[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<'todo' | 'all'>('todo');
  const [openId, setOpenId] = useState<string | null>(null);
  const [timeline, setTimeline] = useState<AiBotHistoryRow[] | null>(null);
  const [loadingRoom, setLoadingRoom] = useState(false);

  const reload = useCallback(async () => {
    const t = getToken();
    if (!t || !brandId) return;
    try {
      setRooms((await fetchAiBotHistoryRooms(t, brandId)).items);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : '대화 기록을 불러오지 못했어요.');
    } finally {
      setLoading(false);
    }
  }, [brandId]);
  useEffect(() => {
    setLoading(true);
    setOpenId(null);
    void reload();
  }, [reload]);

  const loadRoom = useCallback(async (id: string, quiet = false) => {
    const t = getToken();
    if (!t) return;
    if (!quiet) setLoadingRoom(true);
    try {
      setTimeline((await fetchAiBotHistoryRoom(t, id)).timeline);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : '대화를 불러오지 못했어요.');
    } finally {
      setLoadingRoom(false);
    }
  }, []);
  useEffect(() => {
    setTimeline(null);
    if (openId) void loadRoom(openId);
  }, [openId, loadRoom]);

  // 새 초안이 생기면 목록·열어 둔 대화를 바로 새로 읽는다
  useAiBotLive((what) => {
    if (what !== 'rooms') return;
    void reload();
    if (openId) void loadRoom(openId, true);
  });

  const shown = useMemo(() => (filter === 'todo' ? rooms.filter((r) => r.reviewed < r.drafts) : rooms), [rooms, filter]);
  const todoCount = rooms.reduce((n, r) => n + Math.max(0, r.drafts - r.reviewed), 0);
  const open = rooms.find((r) => r.id === openId) ?? null;

  // 처음 들어오면 맨 위 대화를 열어 둔다
  useEffect(() => {
    if (!openId && shown.length) setOpenId(shown[0].id);
  }, [openId, shown]);

  return (
    <div className="flex min-h-0 flex-col gap-3">
      <div className="flex flex-wrap items-center gap-3">
        <SegmentedControl
          ariaLabel="보기"
          value={filter}
          onChange={(v) => setFilter(v as 'todo' | 'all')}
          options={[
            { value: 'todo', label: `안 본 초안 ${todoCount}` },
            { value: 'all', label: `전체 대화 ${rooms.length}` },
          ]}
        />
        <p className="min-w-0 flex-1 text-fluid-xs leading-relaxed text-slate-500">{brandName} 봇이 쓴 초안을 실제 대화 옆에서 봐요. 좋으면 「좋아요」, 틀렸으면 고쳐 주세요. 평가한 답은 봇이 본보기로 배워요.</p>
      </div>

      <div className="grid min-h-0 gap-3 lg:grid-cols-[minmax(240px,320px)_minmax(0,1fr)]">
        <div className={`${CARD} flex max-h-[70dvh] min-h-0 flex-col gap-1.5 overflow-y-auto p-2`}>
          {loading ? (
            <p className="py-8 text-center text-fluid-sm text-slate-400">불러오는 중…</p>
          ) : shown.length === 0 ? (
            <p className="px-3 py-8 text-center text-fluid-xs leading-relaxed text-slate-500">{rooms.length === 0 ? '아직 봇이 쓴 초안이 없어요. 관제에서 「이 PC에서 봇 돌리기」를 켜 두면 고객 말이 올 때마다 초안이 쌓여요.' : '안 본 초안이 없어요.'}</p>
          ) : (
            shown.map((r) => {
              const ch = CHANNEL[r.channel] ?? CHANNEL.soomgo;
              const left = Math.max(0, r.drafts - r.reviewed);
              return (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => setOpenId(r.id)}
                  aria-pressed={openId === r.id}
                  className={`flex flex-col gap-1 rounded-xl px-3 py-2.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400 ${openId === r.id ? 'bg-slate-900 text-white' : 'hover:bg-slate-100'}`}
                >
                  <span className="flex items-center gap-1.5">
                    <Tag cls={ch.cls}>{ch.label}</Tag>
                    <span className="min-w-0 flex-1 truncate text-fluid-sm font-bold">{r.customerLabel}</span>
                    {left > 0 ? <span className="shrink-0 rounded-full bg-amber-100 px-1.5 text-fluid-2xs font-bold tabular-nums text-amber-900">{left}</span> : <span className={`shrink-0 text-fluid-2xs ${openId === r.id ? 'text-slate-300' : 'text-emerald-700'}`}>다 봄</span>}
                  </span>
                  <span className={`truncate text-fluid-2xs ${openId === r.id ? 'text-slate-300' : 'text-slate-500'}`}>{r.lastText || r.meta || ''}</span>
                </button>
              );
            })
          )}
        </div>

        <div className={`${CARD} flex max-h-[70dvh] min-h-[320px] min-w-0 flex-col`}>
          {!open ? (
            <p className="m-auto px-4 text-center text-fluid-sm text-slate-400">왼쪽에서 대화를 골라 주세요.</p>
          ) : (
            <>
              <div className="flex flex-wrap items-center gap-2 px-4 py-3">
                <span className="text-fluid-base font-bold text-slate-900">{open.customerLabel}</span>
                <span className="text-fluid-xs text-slate-500">{open.meta ?? ''}</span>
                <span className="flex-1" />
                <span className="text-fluid-2xs text-slate-500">
                  초안 {open.drafts}개 · 평가 {open.reviewed}개{open.ended ? ' · 끝난 대화' : ''}
                </span>
              </div>
              <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto bg-canvas px-4 py-3">
                {loadingRoom || !timeline ? (
                  <p className="py-8 text-center text-fluid-sm text-slate-400">불러오는 중…</p>
                ) : (
                  timeline.map((row, i) =>
                    row.kind === 'draft' ? (
                      <DraftCard key={row.draft.id} draft={row.draft} canEdit={canEdit} onChanged={() => void Promise.all([loadRoom(open.id, true), reload()])} />
                    ) : (
                      <div key={i} className={`flex max-w-[80%] flex-col gap-0.5 ${row.kind === 'p' ? 'items-end self-end' : 'items-start self-start'}`}>
                        {row.kind === 'p' ? <span className={`text-fluid-2xs ${row.how ? 'font-bold text-slate-600' : 'text-slate-400'}`}>실제로 보낸 답 · {senderLabel(row, open?.channel)}</span> : null}
                        <TurnBubble text={row.text} images={row.images} mine={row.kind === 'p'} />
                      </div>
                    ),
                  )
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

/** 봇 초안 한 건 — 실제 대화와 구분되게 노란 테두리. 좋아요 / 고쳐 주기 */
function DraftCard({ draft, canEdit, onChanged }: { draft: AiBotDraft; canEdit: boolean; onChanged: () => void }) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const formNames = (draft.forms ?? []).map((f) => f.name).filter(Boolean);

  // 상담사가 실제로 보낸 답(봇 초안 대신 직접 답함 / 초안을 고쳐서 보냄)은 평가하지 않아도 봇이 자동으로 배운다
  const humanAnswer = draft.status === 'PASSED' ? (draft.humanReply ?? '') : draft.status === 'SENT' && draft.finalText && draft.finalText.trim() !== draft.draftText.trim() ? draft.finalText : '';
  const autoLearned = !draft.review && humanAnswer.replace(/\[(사진|견적서)[^\]]*\]/g, '').trim().length >= 15;
  const send = async (verdict: 'good' | 'fixed' | 'clear' | 'skip') => {
    const t = getToken();
    if (!t || busy) return;
    setBusy(true);
    try {
      await reviewAiBotDraft(t, draft.id, verdict, verdict === 'fixed' ? text.trim() : undefined, verdict === 'fixed' ? note.trim() : undefined);
      toast.success(verdict === 'good' ? '좋은 답으로 배웠어요.' : verdict === 'fixed' ? '고친 답으로 배웠어요.' : verdict === 'skip' ? '이 답은 배우지 않아요.' : '평가를 지웠어요.');
      setEditing(false);
      onChanged();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : '평가를 남기지 못했어요.');
    } finally {
      setBusy(false);
    }
  };
  const startEdit = () => {
    setText(draft.reviewText ?? draft.draftText);
    setNote(draft.reviewNote ?? '');
    setEditing(true);
  };

  return (
    <div className="flex w-full max-w-[88%] flex-col gap-2 self-end rounded-xl bg-amber-50 px-3 py-2.5 ring-1 ring-inset ring-amber-300">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <span className="text-fluid-2xs font-bold text-amber-900">봇 초안</span>
        <span className="text-fluid-2xs text-amber-900/80">{STATUS[draft.status] ?? draft.status}</span>
        {draft.handoffReason ? <span className="text-fluid-2xs text-rose-700">사람에게 넘김: {draft.handoffReason}</span> : null}
        <span className="flex-1" />
        {draft.review === 'good' ? <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-fluid-2xs font-bold text-emerald-800">좋아요로 배움</span> : null}
        {draft.review === 'fixed' ? <span className="rounded-full bg-blue-100 px-2 py-0.5 text-fluid-2xs font-bold text-blue-800">고쳐서 배움</span> : null}
        {draft.review === 'skip' ? <span className="rounded-full bg-slate-200 px-2 py-0.5 text-fluid-2xs font-bold text-slate-700">배우지 않음</span> : null}
        {autoLearned ? <span className="rounded-full bg-violet-100 px-2 py-0.5 text-fluid-2xs font-bold text-violet-800">상담사 답으로 자동 배움</span> : null}
      </div>
      <p className={`whitespace-pre-wrap text-fluid-xs leading-relaxed ${draft.review === 'fixed' ? 'text-slate-500 line-through decoration-slate-300' : 'text-slate-900'}`}>{draft.draftText || '(글 없이 서식만 보냄)'}</p>
      {formNames.length ? <p className="text-fluid-2xs text-slate-600">같이 보낼 서식: {formNames.join(', ')}</p> : null}
      {draft.note ? <p className="text-fluid-2xs text-slate-600">{draft.note}</p> : null}
      {draft.status === 'SENT' && draft.finalText && draft.finalText.trim() !== draft.draftText.trim() ? (
        <div className="rounded-lg bg-white px-2.5 py-2">
          <span className="text-fluid-2xs font-bold text-slate-600">고쳐서 실제로 보낸 답</span>
          <p className="mt-0.5 whitespace-pre-wrap text-fluid-xs leading-relaxed text-slate-900">{draft.finalText}</p>
        </div>
      ) : null}
      {draft.review === 'fixed' && draft.reviewText ? (
        <div className="rounded-lg bg-white px-2.5 py-2">
          <span className="text-fluid-2xs font-bold text-blue-800">이렇게 답하라고 가르친 것</span>
          <p className="mt-0.5 whitespace-pre-wrap text-fluid-xs leading-relaxed text-slate-900">{draft.reviewText}</p>
          {draft.reviewNote ? <p className="mt-1 text-fluid-2xs text-slate-500">고친 이유: {draft.reviewNote}</p> : null}
        </div>
      ) : null}
      {editing ? (
        <div className="flex flex-col gap-2 rounded-lg bg-white p-2.5">
          <label className="text-fluid-2xs font-bold text-slate-700" htmlFor={`fix-${draft.id}`}>
            이렇게 답해야 해요
          </label>
          <textarea id={`fix-${draft.id}`} rows={5} maxLength={4000} value={text} onChange={(e) => setText(e.target.value)} className="w-full resize-y rounded-lg bg-field px-3 py-2 text-fluid-sm leading-relaxed text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-300" />
          <input type="text" aria-label="고친 이유" maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} placeholder="왜 고쳤는지 한 줄 (안 적어도 돼요)" className="h-9 w-full rounded-lg bg-field px-3 text-fluid-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-300" />
          <div className="flex flex-wrap gap-2">
            <Button variant="primary" size="sm" disabled={busy || !text.trim()} onClick={() => void send('fixed')}>
              이 답으로 가르치기
            </Button>
            {draft.humanReply ? (
              <Button size="sm" disabled={busy} onClick={() => setText(draft.humanReply ?? '')}>
                실제로 보낸 답 넣기
              </Button>
            ) : null}
            <Button size="sm" disabled={busy} onClick={() => setEditing(false)}>
              닫기
            </Button>
          </div>
        </div>
      ) : canEdit ? (
        <div className="flex flex-wrap gap-2">
          {draft.review !== 'good' ? (
            <Button size="sm" disabled={busy || !draft.draftText.trim()} onClick={() => void send('good')}>
              좋아요
            </Button>
          ) : null}
          <Button size="sm" disabled={busy} onClick={startEdit}>
            {draft.review === 'fixed' ? '다시 고치기' : '고쳐 주기'}
          </Button>
          {autoLearned ? (
            <Button size="sm" disabled={busy} onClick={() => void send('skip')}>
              이 답은 배우지 않기
            </Button>
          ) : null}
          {draft.review ? (
            <Button size="sm" disabled={busy} onClick={() => void send('clear')}>
              {draft.review === 'skip' ? '다시 배우게 하기' : '평가 지우기'}
            </Button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
