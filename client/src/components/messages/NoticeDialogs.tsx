import { useCallback, useEffect, useState } from 'react';
import { getNoticeReaders, stopNoticeAck, type NoticeAckState, type NoticeReaders } from '../../api/messages';
import { ghost, primary, roleLabel } from './noticeUi';
import { NoticeSheet as Sheet } from './NoticeSheet';
import { NoticeRemindFlow } from './NoticeActionDialogs';

export function NoticeSendConfirm({
  targetsText,
  attachText,
  ackRequired = false,
  onCancel,
  onConfirm,
}: {
  targetsText: string;
  attachText: string;
  ackRequired?: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  return (
    <Sheet title="공지를 보낼까요?" onClose={onCancel} labelledBy="notice-send-confirm-title">
      <dl className="mt-3 grid grid-cols-[72px_1fr] gap-x-3 gap-y-1.5 text-[13.5px] text-slate-700">
        <dt className="text-slate-500">받는 사람</dt>
        <dd className="font-bold text-slate-900">{targetsText}</dd>
        {attachText ? (
          <>
            <dt className="text-slate-500">붙인 것</dt>
            <dd className="font-bold text-slate-900">{attachText}</dd>
          </>
        ) : null}
        {ackRequired ? (
          <>
            <dt className="text-slate-500">확인 요청</dt>
            <dd className="font-bold text-violet-800">켬 · 팀장·외부업체가 「확인했습니다」를 누를 때까지 10분마다 다시 알림</dd>
          </>
        ) : null}
      </dl>
      <p className="mt-2 text-[12.5px] text-slate-500">
        받는 사람마다 따로 갑니다. 보낸 뒤에는 누가 읽었는지 볼 수 있습니다.
      </p>
      <div className="mt-4 grid grid-cols-[1fr_1.4fr] gap-2 md:flex md:justify-end">
        <button type="button" className={ghost} onClick={onCancel}>
          돌아가기
        </button>
        <button type="button" className={primary} onClick={onConfirm} autoFocus>
          보내기
        </button>
      </div>
    </Sheet>
  );
}

function shortTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: 'numeric', minute: '2-digit' });
}

function ackStatus(p: NoticeAckState & { readAt?: string }): { text: string; tone: string } {
  if (p.ackAt) return { text: `확인함 · ${shortTime(p.ackAt)}`, tone: 'font-bold text-emerald-700' };
  const reminded = p.ackRemindCount ? ` · 다시 알림 ${p.ackRemindCount}회` : '';
  if (p.ackStopped) return { text: `확인 안 함 · 알림 멈춤`, tone: 'font-semibold text-slate-500' };
  if (p.readAt) return { text: `읽음 · 확인 안 함${reminded}`, tone: 'font-bold text-orange-700' };
  return { text: `안 읽음${reminded}`, tone: 'font-semibold text-amber-700' };
}

export function NoticeReadersDialog({
  token,
  batchId,
  title,
  onClose,
}: {
  token: string;
  batchId: string;
  title?: string;
  onClose: () => void;
}) {
  const [data, setData] = useState<NoticeReaders | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<'ack' | 'unread' | 'read' | 'crew'>('unread');
  const [remindOpen, setRemindOpen] = useState(false);
  const [stopping, setStopping] = useState(false);
  const [stopAsk, setStopAsk] = useState(false);

  const load = useCallback(() => {
    let alive = true;
    getNoticeReaders(token, batchId)
      .then((d) => {
        if (alive) setData(d);
      })
      .catch((e) => {
        if (alive) setError(e instanceof Error ? e.message : '읽음 현황을 불러오지 못했습니다.');
      });
    return () => {
      alive = false;
    };
  }, [token, batchId]);

  useEffect(() => load(), [load]);

  const ackPeople = data
    ? [
        ...data.read.filter((p) => p.ackRequired),
        ...data.unread.filter((p) => p.ackRequired).map((p) => ({ ...p, readAt: undefined as string | undefined })),
      ].sort((a, b) => Number(Boolean(a.ackAt)) - Number(Boolean(b.ackAt)) || a.name.localeCompare(b.name, 'ko'))
    : [];
  const ackDone = ackPeople.filter((p) => p.ackAt).length;
  const ackWaiting = ackPeople.filter((p) => !p.ackAt && !p.ackStopped).length;
  const hasAck = ackPeople.length > 0;
  useEffect(() => {
    if (hasAck) setTab((t) => (t === 'unread' ? 'ack' : t));
  }, [hasAck]);

  const doStop = async () => {
    setStopping(true);
    try {
      await stopNoticeAck(token, batchId);
      setStopAsk(false);
      load();
    } catch (e) {
      setError(e instanceof Error ? e.message : '다시 알림을 멈추지 못했습니다.');
    } finally {
      setStopping(false);
    }
  };

  const total = data ? data.read.length + data.unread.length : 0;
  const pct = total > 0 && data ? Math.round((data.read.length / total) * 100) : 0;
  const unreadCount = data ? data.unread.length + data.crew.filter((g) => !g.readAt).length : 0;

  const chip = (key: typeof tab, label: string) => (
    <button
      type="button"
      onClick={() => setTab(key)}
      aria-pressed={tab === key}
      className={`rounded-full px-3 py-1 text-[12.5px] font-bold ${
        tab === key ? 'bg-violet-700 text-white' : 'bg-slate-100 text-slate-600'
      }`}
    >
      {label}
    </button>
  );

  return (
    <Sheet title="누가 읽었나요" onClose={onClose} labelledBy="notice-readers-title">
      {title ? <p className="mt-0.5 truncate text-[12.5px] text-slate-500">{title}</p> : null}
      {error ? (
        <p className="mt-3 text-[13px] font-semibold text-red-600" role="alert">
          {error}
        </p>
      ) : !data ? (
        <p className="mt-4 text-[13px] text-slate-500">불러오는 중…</p>
      ) : (
        <>
          <p className="mt-2 text-[13px] text-slate-700">
            {total}명 중 <b className="text-violet-700">{data.read.length}명</b> 읽음
          </p>
          <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-slate-200">
            <div className="h-full bg-violet-700" style={{ width: `${pct}%` }} />
          </div>
          {hasAck ? (
            <p className="mt-2 text-[13px] text-slate-700">
              확인 요청 {ackPeople.length}명 중 <b className="text-emerald-700">{ackDone}명</b> 확인
              {ackWaiting > 0 ? <span className="text-orange-700"> · {ackWaiting}명에게 10분마다 다시 알림 중</span> : null}
            </p>
          ) : null}
          <div className="mt-3 flex flex-wrap gap-1.5">
            {hasAck ? chip('ack', `확인 ${ackDone}/${ackPeople.length}`) : null}
            {chip('unread', `안 읽음 ${data.unread.length}`)}
            {chip('read', `읽음 ${data.read.length}`)}
            {data.crew.length > 0 ? chip('crew', `팀원 그룹 ${data.crew.length}`) : null}
          </div>
          <ul className="mt-2 max-h-[38vh] divide-y divide-slate-100 overflow-y-auto">
            {tab === 'ack' &&
              ackPeople.map((u) => {
                const st = ackStatus(u);
                return (
                  <li key={u.userId} className="flex items-center gap-2 py-2 text-[13.5px]">
                    <span className="font-semibold text-slate-900">{u.name}</span>
                    <span className="text-[12px] text-slate-500">{roleLabel(u.role)}</span>
                    <span className={`ml-auto text-right text-[12px] tabular-nums ${st.tone}`}>{st.text}</span>
                  </li>
                );
              })}
            {tab === 'unread' &&
              (data.unread.length === 0 ? (
                <li className="py-4 text-center text-[13px] text-slate-500">모두 읽었습니다.</li>
              ) : (
                data.unread.map((u) => (
                  <li key={u.userId} className="flex items-center gap-2 py-2 text-[13.5px]">
                    <span className="font-semibold text-slate-900">{u.name}</span>
                    <span className="text-[12px] text-slate-500">{roleLabel(u.role)}</span>
                    <span className="ml-auto text-[12px] font-semibold text-amber-700">아직 안 봄</span>
                  </li>
                ))
              ))}
            {tab === 'read' &&
              (data.read.length === 0 ? (
                <li className="py-4 text-center text-[13px] text-slate-500">아직 읽은 사람이 없습니다.</li>
              ) : (
                data.read.map((u) => (
                  <li key={u.userId} className="flex items-center gap-2 py-2 text-[13.5px]">
                    <span className="font-semibold text-slate-900">{u.name}</span>
                    <span className="text-[12px] text-slate-500">{roleLabel(u.role)}</span>
                    <span className="ml-auto text-[12px] tabular-nums text-slate-500">{shortTime(u.readAt)}</span>
                  </li>
                ))
              ))}
            {tab === 'crew' &&
              data.crew.map((g) => (
                <li key={g.crewGroupId} className="flex items-center gap-2 py-2 text-[13.5px]">
                  <span className="font-semibold text-slate-900">{g.name}</span>
                  <span
                    className={`ml-auto text-[12px] ${g.readAt ? 'tabular-nums text-slate-500' : 'font-semibold text-amber-700'}`}
                  >
                    {g.readAt ? shortTime(g.readAt) : '아직 안 봄'}
                  </span>
                </li>
              ))}
          </ul>
          {tab === 'crew' ? (
            <p className="mt-1 text-[12px] text-slate-500">팀원은 그룹이 같은 계정을 써서 그룹별로 보입니다.</p>
          ) : null}
          <div className="mt-4 grid grid-cols-1 gap-2 md:flex md:justify-end">
            <button type="button" className={`${ghost} max-md:order-2`} onClick={onClose}>
              닫기
            </button>
            {ackWaiting > 0 ? (
              stopAsk ? (
                <button type="button" className={ghost} disabled={stopping} onClick={() => void doStop()}>
                  {stopping ? '멈추는 중…' : `${ackWaiting}명 다시 알림 멈추기 — 한 번 더 눌러 확정`}
                </button>
              ) : (
                <button type="button" className={ghost} onClick={() => setStopAsk(true)}>
                  다시 알림 멈추기
                </button>
              )
            ) : null}
            {unreadCount > 0 ? (
              <button type="button" className={primary} onClick={() => setRemindOpen(true)}>
                안 읽은 {unreadCount}명에게 알림 보내기
              </button>
            ) : null}
          </div>
        </>
      )}
      {remindOpen ? (
        <NoticeRemindFlow
          token={token}
          batchId={batchId}
          onClose={() => setRemindOpen(false)}
          onDone={() => load()}
        />
      ) : null}
    </Sheet>
  );
}
