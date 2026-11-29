import { useEffect, useMemo, useState } from 'react';
import {
  getNoticeReaders,
  getNoticeResendCandidates,
  remindNotice,
  resendNotice,
  type NoticeResendCandidates,
} from '../../api/messages';
import {
  ghost,
  minutesUntil,
  namesLine,
  NOTICE_REMIND_BODY,
  NOTICE_REMIND_TITLE,
  noticeShortTime,
  primary,
  roleLabel,
} from './noticeUi';
import { NoticeCenterDialog, NoticeSheet } from './NoticeSheet';

export function BellIcon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" />
      <path d="M13.73 21a2 2 0 0 1-3.46 0" />
    </svg>
  );
}

type ResultState = { ok: boolean; title: string; body?: string; note?: string };

function ResultDialog({ result, onClose }: { result: ResultState; onClose: () => void }) {
  return (
    <NoticeCenterDialog onClose={onClose} labelledBy="notice-action-result-title" zIndex={1200}>
      <div className="text-center">
        <div
          className={`mx-auto flex h-11 w-11 items-center justify-center rounded-full text-[20px] font-black ${
            result.ok ? 'bg-violet-100 text-violet-700' : 'bg-red-100 text-red-600'
          }`}
          aria-hidden
        >
          {result.ok ? '✓' : '!'}
        </div>
        <h3 id="notice-action-result-title" className="mt-2.5 text-[16px] font-extrabold text-slate-900">
          {result.title}
        </h3>
        {result.body ? <p className="mt-1.5 break-keep text-[13px] leading-relaxed text-slate-700">{result.body}</p> : null}
        {result.note ? <p className="mt-1 text-[12px] text-slate-500">{result.note}</p> : null}
        <button type="button" className={`${primary} mt-4 w-32`} onClick={onClose} autoFocus>
          확인
        </button>
      </div>
    </NoticeCenterDialog>
  );
}

function clock(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

/** 「안 읽은 사람에게 알림 보내기」 — 확인 창 → 결과 창 */
export function NoticeRemindFlow({
  token,
  batchId,
  onClose,
  onDone,
}: {
  token: string;
  batchId: string;
  onClose: () => void;
  /** 보낸 뒤(성공·실패 모두) 목록을 다시 읽을 때 */
  onDone?: () => void;
}) {
  const [names, setNames] = useState<string[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [result, setResult] = useState<ResultState | null>(null);

  useEffect(() => {
    let alive = true;
    getNoticeReaders(token, batchId)
      .then((d) => {
        if (!alive) return;
        setNames([...d.unread.map((u) => u.name), ...d.crew.filter((g) => !g.readAt).map((g) => `${g.name}(팀원)`)]);
      })
      .catch((e) => {
        if (alive) setLoadError(e instanceof Error ? e.message : '안 읽은 사람을 불러오지 못했습니다.');
      });
    return () => {
      alive = false;
    };
  }, [token, batchId]);

  const send = async () => {
    setSending(true);
    try {
      const r = await remindNotice(token, batchId);
      if (r.remindedCount === 0) {
        setResult({ ok: true, title: '알릴 사람이 없어요', body: '모두 공지를 읽었습니다.' });
      } else {
        const next = clock(r.nextRemindAt);
        setResult({
          ok: true,
          title: `${r.remindedCount}명에게 알림을 보냈어요`,
          body: '읽으면 읽음 숫자가 올라갑니다.',
          note: next ? `다음 알림은 ${next}부터 보낼 수 있어요.` : '같은 공지는 1시간 뒤에 다시 알릴 수 있어요.',
        });
      }
    } catch (e) {
      setResult({ ok: false, title: '알림을 보내지 못했어요', body: e instanceof Error ? e.message : undefined });
    } finally {
      setSending(false);
      onDone?.();
    }
  };

  if (result) return <ResultDialog result={result} onClose={onClose} />;

  const count = names?.length ?? 0;
  return (
    <NoticeCenterDialog onClose={sending ? () => {} : onClose} labelledBy="notice-remind-title">
      <h3 id="notice-remind-title" className="text-[16px] font-extrabold text-slate-900">
        {names ? `안 읽은 ${count}명에게 알림을 보낼까요?` : '안 읽은 사람에게 알림 보내기'}
      </h3>
      {loadError ? (
        <p className="mt-2 text-[13px] font-semibold text-red-600" role="alert">
          {loadError}
        </p>
      ) : names ? (
        <p className="mt-1.5 break-keep text-[13px] leading-relaxed text-slate-700">
          {count > 0 ? namesLine(names, 10) : '모두 공지를 읽었습니다.'}
        </p>
      ) : (
        <p className="mt-1.5 text-[13px] text-slate-500">불러오는 중…</p>
      )}
      <p className="mt-3 text-[12px] text-slate-500">폰으로 가는 알림</p>
      <div className="mt-1 rounded-xl border border-violet-200 bg-violet-50 px-3 py-2.5 text-[13px] leading-relaxed text-slate-900">
        <b className="font-bold">{NOTICE_REMIND_TITLE}</b>
        <br />
        {NOTICE_REMIND_BODY}
      </div>
      <ul className="mt-2.5 space-y-0.5 text-[12px] leading-relaxed text-slate-500">
        <li>· 폰 알림이 가고, 청소비서 앱을 열면 안내 창이 뜹니다. 읽을 때까지 앱을 열 때마다 뜹니다.</li>
        <li>· 같은 공지는 1시간에 한 번만 알릴 수 있습니다.</li>
      </ul>
      <div className="mt-4 grid grid-cols-[1fr_1.4fr] gap-2 md:flex md:justify-end">
        <button type="button" className={ghost} onClick={onClose} disabled={sending}>
          돌아가기
        </button>
        <button type="button" className={primary} onClick={send} disabled={sending || !names || count === 0}>
          {sending ? '보내는 중…' : '알림 보내기'}
        </button>
      </div>
    </NoticeCenterDialog>
  );
}

type Row = {
  key: string;
  kind: 'user' | 'crew';
  id: string;
  name: string;
  role: string;
  received: boolean;
  readAt: string | null;
};

type RoleTab = 'ALL' | 'TEAM_LEADER' | 'EXTERNAL_PARTNER' | 'MARKETER' | 'CREW';

const ROLE_TABS: { key: RoleTab; label: string }[] = [
  { key: 'ALL', label: '전체' },
  { key: 'TEAM_LEADER', label: '팀장' },
  { key: 'EXTERNAL_PARTNER', label: '외부업체' },
  { key: 'MARKETER', label: '마케터' },
  { key: 'CREW', label: '팀원 그룹' },
];

function rowsOf(c: NoticeResendCandidates): Row[] {
  const rows: Row[] = [
    ...c.people.map((p) => ({
      key: `u:${p.userId}`,
      kind: 'user' as const,
      id: p.userId,
      name: p.name,
      role: p.role,
      received: p.received,
      readAt: p.readAt,
    })),
    ...c.crewGroups.map((g) => ({
      key: `c:${g.crewGroupId}`,
      kind: 'crew' as const,
      id: g.crewGroupId,
      name: g.name,
      role: 'CREW',
      received: g.received,
      readAt: g.readAt,
    })),
  ];
  const rank = (r: Row) => (r.received ? (r.readAt ? 1 : 0) : 2);
  return rows.sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name, 'ko'));
}

/** 「다시 보내기」 — 받을 사람 고르기 → 결과 창 */
export function NoticeResendFlow({
  token,
  batchId,
  title,
  onClose,
  onDone,
}: {
  token: string;
  batchId: string;
  /** 공지 첫 줄·붙인 것 요약 */
  title?: string;
  onClose: () => void;
  onDone?: () => void;
}) {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [tab, setTab] = useState<RoleTab>('ALL');
  const [q, setQ] = useState('');
  const [picked, setPicked] = useState<Set<string>>(() => new Set());
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const [result, setResult] = useState<ResultState | null>(null);

  useEffect(() => {
    let alive = true;
    getNoticeResendCandidates(token, batchId)
      .then((c) => {
        if (alive) setRows(rowsOf(c));
      })
      .catch((e) => {
        if (alive) setLoadError(e instanceof Error ? e.message : '받을 사람 목록을 불러오지 못했습니다.');
      });
    return () => {
      alive = false;
    };
  }, [token, batchId]);

  const counts = useMemo(() => {
    const m = new Map<RoleTab, number>();
    for (const r of rows ?? []) m.set(r.role as RoleTab, (m.get(r.role as RoleTab) ?? 0) + 1);
    m.set('ALL', rows?.length ?? 0);
    return m;
  }, [rows]);

  const visible = useMemo(() => {
    const needle = q.trim();
    return (rows ?? []).filter((r) => (tab === 'ALL' || r.role === tab) && (!needle || r.name.includes(needle)));
  }, [rows, tab, q]);

  const allVisiblePicked = visible.length > 0 && visible.every((r) => picked.has(r.key));
  const unreadVisible = visible.filter((r) => r.received && !r.readAt);

  const toggle = (key: string) =>
    setPicked((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });

  const toggleAll = () =>
    setPicked((prev) => {
      const next = new Set(prev);
      if (allVisiblePicked) visible.forEach((r) => next.delete(r.key));
      else visible.forEach((r) => next.add(r.key));
      return next;
    });

  const pickUnread = () =>
    setPicked((prev) => {
      const next = new Set(prev);
      visible.forEach((r) => next.delete(r.key));
      unreadVisible.forEach((r) => next.add(r.key));
      return next;
    });

  const send = async () => {
    if (!rows || picked.size === 0) return;
    const chosen = rows.filter((r) => picked.has(r.key));
    setSending(true);
    setSendError(null);
    try {
      const r = await resendNotice(token, batchId, {
        userIds: chosen.filter((x) => x.kind === 'user').map((x) => x.id),
        crewGroupIds: chosen.filter((x) => x.kind === 'crew').map((x) => x.id),
      });
      const names = r.names.length > 0 ? r.names : chosen.map((x) => x.name);
      setResult({ ok: true, title: `${r.sentCount || chosen.length}명에게 다시 보냈어요`, body: namesLine(names, 10) });
      onDone?.();
    } catch (e) {
      setSendError(e instanceof Error ? e.message : '공지를 다시 보내지 못했습니다.');
    } finally {
      setSending(false);
    }
  };

  if (result) return <ResultDialog result={result} onClose={onClose} />;

  const status = (r: Row) => {
    if (!r.received) return <span className="shrink-0 rounded-full bg-sky-50 px-1.5 py-0.5 text-[11px] font-semibold text-sky-700">받은 적 없음</span>;
    if (!r.readAt) return <span className="shrink-0 text-[12px] font-bold text-amber-700">아직 안 봄</span>;
    return <span className="shrink-0 whitespace-nowrap text-[12px] tabular-nums text-slate-500">{noticeShortTime(r.readAt)} 읽음</span>;
  };

  return (
    <NoticeSheet
      title="이 공지를 다시 보내기"
      onClose={sending ? () => {} : onClose}
      labelledBy="notice-resend-title"
      widthClass="md:w-[460px]"
      zIndex={1150}
    >
      {title ? <p className="mt-0.5 truncate text-[12.5px] text-slate-500">{title}</p> : null}
      {loadError ? (
        <p className="mt-3 text-[13px] font-semibold text-red-600" role="alert">
          {loadError}
        </p>
      ) : !rows ? (
        <p className="mt-4 text-[13px] text-slate-500">불러오는 중…</p>
      ) : (
        <>
          <div className="mt-3 flex flex-wrap items-center gap-1.5">
            {ROLE_TABS.filter((t) => t.key === 'ALL' || (counts.get(t.key) ?? 0) > 0).map((t) => (
              <button
                key={t.key}
                type="button"
                onClick={() => setTab(t.key)}
                aria-pressed={tab === t.key}
                className={`rounded-full px-2.5 py-0.5 text-[12px] font-semibold ${
                  tab === t.key ? 'bg-violet-700 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                {t.label} {counts.get(t.key) ?? 0}
              </button>
            ))}
            <input
              type="search"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="이름 찾기"
              aria-label="이름 찾기"
              className="order-first h-9 w-full min-w-0 basis-full rounded-lg border border-slate-300 bg-white px-2.5 text-[13px] outline-none focus-visible:ring-2 focus-visible:ring-violet-500 md:order-none md:ml-auto md:h-7 md:w-[150px] md:basis-auto md:text-[12.5px]"
            />
          </div>
          <div className="mt-2 flex items-center gap-2 border-b border-slate-200 py-2">
            <label className="flex min-h-[28px] cursor-pointer items-center gap-2 text-[13.5px] font-bold text-slate-900">
              <input type="checkbox" className="h-4 w-4 accent-violet-700" checked={allVisiblePicked} onChange={toggleAll} disabled={visible.length === 0} />
              전체 선택
            </label>
            {unreadVisible.length > 0 ? (
              <button
                type="button"
                onClick={pickUnread}
                className="ml-auto inline-flex h-7 items-center rounded-lg border border-slate-300 bg-white px-2.5 text-[12px] font-semibold text-slate-700 hover:bg-slate-50"
              >
                안 읽은 사람만 고르기
              </button>
            ) : null}
          </div>
          <ul className="max-h-[42vh] overflow-y-auto overscroll-y-contain">
            {visible.length === 0 ? (
              <li className="py-6 text-center text-[13px] text-slate-500">{q ? '찾는 이름이 없습니다.' : '고를 사람이 없습니다.'}</li>
            ) : (
              visible.map((r) => (
                <li key={r.key} className="border-b border-slate-100">
                  <label className="flex min-h-[40px] cursor-pointer items-center gap-2.5 py-1.5 text-[13.5px]">
                    <input
                      type="checkbox"
                      className="h-4 w-4 shrink-0 accent-violet-700"
                      checked={picked.has(r.key)}
                      onChange={() => toggle(r.key)}
                    />
                    <span className="min-w-0 truncate font-semibold text-slate-900">{r.name}</span>
                    <span className="shrink-0 text-[12px] text-slate-500">{roleLabel(r.role)}</span>
                    <span className="ml-auto" />
                    {status(r)}
                  </label>
                </li>
              ))
            )}
          </ul>
          <p className="mt-2 text-[12px] leading-relaxed text-slate-500">
            고른 사람에게 같은 공지(글·사진·파일)가 새 메시지로 한 번 더 가고, 폰 알림도 갑니다.
          </p>
          {sendError ? (
            <p className="mt-2 text-[12.5px] font-semibold text-red-600" role="alert">
              {sendError}
            </p>
          ) : null}
          <div className="mt-3 flex items-center gap-2">
            <b className="hidden text-[13px] text-violet-700 md:inline">{picked.size}명 선택</b>
            <div className="grid flex-1 grid-cols-[1fr_1.5fr] gap-2 md:flex md:flex-none md:justify-end md:[margin-left:auto]">
              <button type="button" className={ghost} onClick={onClose} disabled={sending}>
                돌아가기
              </button>
              <button type="button" className={primary} onClick={send} disabled={sending || picked.size === 0}>
                {sending ? '보내는 중…' : picked.size > 0 ? `${picked.size}명에게 보내기` : '받을 사람을 고르세요'}
              </button>
            </div>
          </div>
        </>
      )}
    </NoticeSheet>
  );
}

/** 공지 펼침 안의 「알림 보내기」 버튼 — 1시간 간격이면 남은 시간을 보여 준다 */
export function NoticeRemindButton({
  unreadCount,
  nextRemindAt,
  onClick,
  block,
}: {
  unreadCount: number;
  nextRemindAt?: string | null;
  onClick: () => void;
  /** 폰: 줄 전체 너비 */
  block?: boolean;
}) {
  const [now, setNow] = useState(() => Date.now());
  const wait = minutesUntil(nextRemindAt, now);
  useEffect(() => {
    if (wait <= 0) return;
    const t = window.setInterval(() => setNow(Date.now()), 30000);
    return () => window.clearInterval(t);
  }, [wait]);
  if (unreadCount <= 0) return null;
  const base = block
    ? 'flex h-10 w-full items-center justify-center gap-1.5 rounded-lg text-[13px] font-bold'
    : 'inline-flex h-7 items-center gap-1 rounded-lg px-2.5 text-[12px] font-semibold';
  if (wait > 0) {
    return (
      <span className={`${base} border border-slate-200 bg-slate-50 text-slate-400`} title="같은 공지는 1시간에 한 번만 알릴 수 있어요">
        <BellIcon className="h-3.5 w-3.5" />
        알림 보냄 · {wait}분 뒤 다시 가능
      </span>
    );
  }
  return (
    <button type="button" onClick={onClick} className={`${base} border border-orange-300 bg-orange-50 text-orange-800 hover:bg-orange-100`}>
      <BellIcon className="h-3.5 w-3.5" />
      안 읽은 {unreadCount}명에게 알림 보내기
    </button>
  );
}
