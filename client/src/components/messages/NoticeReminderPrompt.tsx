import { useCallback, useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { getNoticePrompt, type NoticePrompt } from '../../api/messages';
import { useInboxRealtime } from '../../hooks/useInboxRealtime';
import { attachmentSummary } from './messageAttachments';
import { BellIcon } from './NoticeActionDialogs';
import { NOTICE_REMIND_BODY, NOTICE_REMIND_TITLE, noticeShortTime } from './noticeUi';
import { NoticeCenterDialog } from './NoticeSheet';

const LATER_KEY = 'cbiseo.noticePrompt.later';
/** 「나중에」를 누른 뒤 앱을 다시 켜거나 돌아왔을 때 다시 띄우기까지 */
const LATER_MS = 10 * 60 * 1000;

type Later = { batchId: string; promptedAt: string; at: number };

function readLater(): Later | null {
  try {
    const raw = sessionStorage.getItem(LATER_KEY);
    if (!raw) return null;
    const v = JSON.parse(raw) as Later;
    return typeof v?.batchId === 'string' && typeof v?.at === 'number' ? v : null;
  } catch {
    return null;
  }
}

function writeLater(p: NoticePrompt) {
  try {
    sessionStorage.setItem(LATER_KEY, JSON.stringify({ batchId: p.batchId, promptedAt: p.promptedAt, at: Date.now() }));
  } catch {
    /* 저장이 막혀 있으면 이번 화면에서만 닫는다 */
  }
}

type Reason = 'enter' | 'return' | 'live';

/** 같은 알림에 「나중에」를 눌렀으면 잠깐 쉬고, 새 알림이 오면 바로 다시 띄운다 */
function shouldShow(p: NoticePrompt, reason: Reason): boolean {
  const later = readLater();
  if (!later) return true;
  const same = later.batchId === p.batchId && later.promptedAt === p.promptedAt;
  if (!same) return true;
  if (reason === 'live') return false;
  return Date.now() - later.at >= LATER_MS;
}

/**
 * 받는 쪽(팀장·외부업체·마케터·팀원 그룹): 관리자가 「알림 보내기」·「다시 보내기」를 한 공지를
 * 아직 안 읽었으면, 앱에 들어올 때 화면 가운데에 안내 창을 띄운다.
 * 「확인」은 그 공지로 이동, 「나중에」는 잠깐 닫는다(읽을 때까지 다시 뜬다).
 */
export function NoticeReminderPrompt({
  token,
  scope,
  enabled,
  targetFor,
  hideOnPath,
}: {
  token: string | null;
  scope: 'staff' | 'crew';
  enabled: boolean;
  /** 「확인」을 누르면 갈 주소 */
  targetFor: (p: NoticePrompt) => string;
  /** 이 주소(메시지 화면)에 있을 때는 띄우지 않는다 */
  hideOnPath?: string;
}) {
  const [prompt, setPrompt] = useState<NoticePrompt | null>(null);
  const location = useLocation();
  const navigate = useNavigate();
  const onHiddenPath = Boolean(hideOnPath && location.pathname.startsWith(hideOnPath));
  const hiddenPathRef = useRef(onHiddenPath);
  useEffect(() => {
    hiddenPathRef.current = onHiddenPath;
  }, [onHiddenPath]);
  const liveTimer = useRef<number | undefined>(undefined);

  const check = useCallback(
    async (reason: Reason) => {
      if (!enabled || !token) return;
      const p = await getNoticePrompt(token, scope);
      if (!p) {
        setPrompt(null);
        return;
      }
      if (hiddenPathRef.current) return;
      if (shouldShow(p, reason)) setPrompt(p);
    },
    [enabled, token, scope],
  );

  // 앱에 들어오면 화면이 먼저 뜬 뒤 확인한다
  useEffect(() => {
    const t = window.setTimeout(() => void check('enter'), 600);
    return () => window.clearTimeout(t);
  }, [check]);

  useEffect(() => {
    if (!enabled) return;
    let hiddenAt = 0;
    const onVis = () => {
      if (document.visibilityState === 'hidden') {
        hiddenAt = Date.now();
        return;
      }
      if (hiddenAt && Date.now() - hiddenAt > 30_000) void check('return');
    };
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, [enabled, check]);

  const onLive = useCallback(() => {
    window.clearTimeout(liveTimer.current);
    liveTimer.current = window.setTimeout(() => void check('live'), 800);
  }, [check]);
  useEffect(() => () => window.clearTimeout(liveTimer.current), []);
  useInboxRealtime(token, onLive, enabled && Boolean(token));

  // 메시지 화면에서는 띄우지 않는다(거기서 읽으면 된다)
  if (!prompt || onHiddenPath) return null;

  const later = () => {
    writeLater(prompt);
    setPrompt(null);
  };
  const open = () => {
    writeLater(prompt);
    setPrompt(null);
    navigate(targetFor(prompt));
  };
  const attach = attachmentSummary(prompt.imageCount ?? 0, prompt.fileCount ?? 0);
  const firstLine = prompt.content.trim();
  const ack = prompt.ackRequired === true;

  return (
    <NoticeCenterDialog onClose={later} labelledBy="notice-reminder-prompt-title" zIndex={1300}>
      <div className="text-center">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-violet-100 text-violet-700" aria-hidden>
          <BellIcon className="h-6 w-6" />
        </div>
        <h3 id="notice-reminder-prompt-title" className="mt-2.5 text-[18px] font-extrabold text-slate-900">
          {ack ? '공지를 확인해 주세요' : NOTICE_REMIND_TITLE}
        </h3>
        {ack ? null : <p className="mt-1.5 text-[13.5px] leading-relaxed text-slate-700">{NOTICE_REMIND_BODY}</p>}
      </div>
      <div className="mt-3.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-left">
        <p className="text-[12px] text-slate-500">
          {prompt.senderName}
          {prompt.createdAt ? ` · ${noticeShortTime(prompt.createdAt)}` : ''}
        </p>
        {firstLine ? (
          <p className="mt-0.5 line-clamp-2 break-words text-[13.5px] font-bold leading-snug text-slate-900">{firstLine}</p>
        ) : null}
        {attach ? <p className="mt-0.5 text-[12px] text-slate-500">{attach}</p> : null}
      </div>
      {ack ? (
        <>
          <p className="mt-3 rounded-xl border border-orange-200 bg-orange-50 px-3 py-2.5 text-left text-[14px] leading-relaxed text-orange-900">
            공지 아래 <b>「확인했습니다」</b>를 눌러야 알림이 멈춥니다. 누르지 않으면 <b>10분마다</b> 다시 알려 드려요.
          </p>
          <button
            type="button"
            onClick={open}
            autoFocus
            className="mt-4 inline-flex h-12 w-full items-center justify-center rounded-xl bg-violet-700 text-[16px] font-extrabold text-white hover:bg-violet-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500 focus-visible:ring-offset-2"
          >
            확인하러 가기
          </button>
        </>
      ) : (
      <div className="mt-4 grid grid-cols-[1fr_1.6fr] gap-2">
        <button
          type="button"
          onClick={later}
          className="inline-flex h-11 items-center justify-center rounded-xl border border-slate-300 bg-white text-[14px] font-bold text-slate-700 hover:bg-slate-50"
        >
          나중에
        </button>
        <button
          type="button"
          onClick={open}
          autoFocus
          className="inline-flex h-11 items-center justify-center rounded-xl bg-violet-700 text-[14px] font-bold text-white hover:bg-violet-800"
        >
          확인
        </button>
      </div>
      )}
    </NoticeCenterDialog>
  );
}
