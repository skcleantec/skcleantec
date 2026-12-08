import { useState, useEffect, useRef, useCallback } from 'react';
import { useLocation, useSearchParams } from 'react-router-dom';
import {
  ackNoticeMessage,
  getTeamOfficeMessages,
  markMessageAttachmentsViewed,
  sendTeamToManagement,
  type MessageAttachment,
} from '../../api/messages';
import { MessageAttachmentBundle } from '../../components/messages/MessageAttachmentBundle';
import { MessagePhotoViewer } from '../../components/messages/MessagePhotoViewer';
import { TeamNoticeArchive } from '../../components/messages/TeamNoticeArchive';
import { getTeamMe } from '../../api/team';
import { getTeamToken } from '../../stores/teamAuth';
import { teamPreviewDepsKey, useTeamPreviewStaleGuard } from '../../utils/teamPreviewQuery';
import { formatDateTimeCompactWithWeekday } from '../../utils/dateFormat';
import { useMessageThreadPoll } from '../../hooks/useMessageThreadPoll';
import { useInboxRealtime } from '../../hooks/useInboxRealtime';
import { TeamBiLine, TeamBiInline, teamBiPlain } from '../../i18n/team/teamI18n';
import { PageTitleWithFavorite } from '../../components/layout/NavFavoritePageTitle';
import { StaffChatComposer } from '../../components/messages/StaffChatComposer';

interface Message {
  id: string;
  content: string;
  createdAt: string;
  readAt: string | null;
  senderId: string;
  receiverId: string;
  batchId?: string | null;
  sender: { id: string; name: string };
  attachments?: MessageAttachment[];
  isNotice?: boolean;
  /** 확인 요청 공지 — 「확인했습니다」를 눌러야 다시 알림이 멈춘다 */
  ackRequired?: boolean;
  ackAt?: string | null;
}

function scrollToEnd(ref: React.RefObject<HTMLDivElement | null>, behavior: ScrollBehavior = 'smooth') {
  requestAnimationFrame(() => ref.current?.scrollIntoView({ behavior }));
}

export function TeamMessagesPage() {
  const token = getTeamToken();
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();
  const openMessageFromUrl = searchParams.get('openMessage');
  const previewKey = teamPreviewDepsKey(location.search);
  const { capturePreviewKey, isPreviewFetchStale } = useTeamPreviewStaleGuard(previewKey);
  const [myId, setMyId] = useState<string | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [sendError, setSendError] = useState<string | null>(null);
  const [viewer, setViewer] = useState<{ images: MessageAttachment[]; index: number; caption: string } | null>(null);
  const [archiveOpen, setArchiveOpen] = useState(false);
  /** 「확인하러 가기」로 들어온 공지 — 노란 테두리로 표시 */
  const [focusId, setFocusId] = useState<string | null>(null);
  const [ackBusyId, setAckBusyId] = useState<string | null>(null);
  const [ackError, setAckError] = useState<string | null>(null);
  const [ackDoneNotice, setAckDoneNotice] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const openMessageRef = useRef<string | null>(openMessageFromUrl);
  const chatScrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!token) return;
    const startedKey = capturePreviewKey();
    getTeamMe(token)
      .then((u: { id?: string }) => {
        if (isPreviewFetchStale(startedKey)) return;
        setMyId(typeof u.id === 'string' ? u.id : null);
      })
      .catch(() => {
        if (isPreviewFetchStale(startedKey)) return;
        setMyId(null);
      });
  }, [token, previewKey, capturePreviewKey, isPreviewFetchStale]);

  const loadMessages = useCallback(
    (opts?: { silent?: boolean }) => {
      if (!token) return;
      if (!opts?.silent) setLoadError(null);
      const startedKey = capturePreviewKey();
      getTeamOfficeMessages(token)
        .then((list) => {
          if (isPreviewFetchStale(startedKey)) return;
          setMessages(Array.isArray(list) ? list : []);
          (window as { __refreshUnreadCount?: () => void }).__refreshUnreadCount?.();
          // 「확인하러 가기」로 들어왔으면 맨 아래로 내리지 않고 그 공지로 간다(아래 효과)
          if (!opts?.silent && !openMessageRef.current) scrollToEnd(messagesEndRef, 'auto');
        })
        .catch(() => {
          if (isPreviewFetchStale(startedKey)) return;
          setMessages([]);
          setLoadError(teamBiPlain('team.messages.loadFail'));
        })
        .finally(() => {
          if (!opts?.silent && !isPreviewFetchStale(startedKey)) setLoading(false);
        });
    },
    [token, previewKey, capturePreviewKey, isPreviewFetchStale]
  );

  useEffect(() => {
    setLoading(true);
    loadMessages();
  }, [loadMessages]);

  useEffect(() => {
    if (!openMessageFromUrl || messages.length === 0) return;
    setFocusId(openMessageFromUrl);
    openMessageRef.current = null;
    requestAnimationFrame(() => {
      const el = document.getElementById(`team-msg-${openMessageFromUrl}`);
      el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    });
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.delete('openMessage');
        return next;
      },
      { replace: true },
    );
  }, [openMessageFromUrl, messages, setSearchParams]);

  const pollMessages = useCallback(() => {
    if (!token) return;
    const startedKey = capturePreviewKey();
    const el = chatScrollRef.current;
    const nearBottom = !el || el.scrollHeight - el.scrollTop - el.clientHeight < 120;
    getTeamOfficeMessages(token)
      .then((list) => {
        if (isPreviewFetchStale(startedKey)) return;
        setMessages(Array.isArray(list) ? list : []);
        (window as { __refreshUnreadCount?: () => void }).__refreshUnreadCount?.();
        if (nearBottom) scrollToEnd(messagesEndRef, 'smooth');
      })
      .catch(() => {});
  }, [token, previewKey, capturePreviewKey, isPreviewFetchStale]);

  const { connected: wsConnected } = useInboxRealtime(token, pollMessages, Boolean(token));
  useMessageThreadPoll(Boolean(token) && !wsConnected, pollMessages, 10000);

  const pendingAcks = messages.filter((m) => m.ackRequired && !m.ackAt && m.senderId !== myId);

  const goToPendingAck = () => {
    const first = pendingAcks[0];
    if (!first) return;
    setFocusId(first.id);
    document.getElementById(`team-msg-${first.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };

  const handleAck = async (messageId: string) => {
    if (!token || ackBusyId) return;
    setAckBusyId(messageId);
    setAckError(null);
    try {
      const { ackAt } = await ackNoticeMessage(token, messageId);
      setMessages((prev) => prev.map((m) => (m.id === messageId ? { ...m, ackAt, readAt: m.readAt ?? ackAt } : m)));
      setFocusId((cur) => (cur === messageId ? null : cur));
      setAckDoneNotice(true);
      window.setTimeout(() => setAckDoneNotice(false), 4000);
      (window as { __refreshUnreadCount?: () => void }).__refreshUnreadCount?.();
    } catch (err) {
      setAckError(err instanceof Error ? err.message : '확인을 저장하지 못했습니다. 다시 눌러 주세요.');
    } finally {
      setAckBusyId(null);
    }
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token || !input.trim() || sending) return;
    setSending(true);
    setSendError(null);
    try {
      await sendTeamToManagement(token, input.trim());
      setInput('');
      const list = await getTeamOfficeMessages(token);
      setMessages(Array.isArray(list) ? list : []);
      (window as { __refreshUnreadCount?: () => void }).__refreshUnreadCount?.();
      scrollToEnd(messagesEndRef, 'smooth');
    } catch (err) {
      setSendError(err instanceof Error ? err.message : teamBiPlain('team.messages.sendFail'));
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="flex h-full min-h-0 min-w-0 flex-1 flex-col gap-2 overflow-hidden sm:gap-3">
      <div className="shrink-0">
        <PageTitleWithFavorite label="메시지">
          <h1>
            <TeamBiLine id="team.messages.title" />
          </h1>
        </PageTitleWithFavorite>
      </div>

      {loadError && (
        <p className="text-sm text-red-600 bg-red-50 border border-red-100 rounded px-3 py-2 shrink-0">{loadError}</p>
      )}

      <div className="bg-white border border-gray-200 rounded-lg overflow-hidden flex flex-col flex-1 min-h-0 min-w-0">
        <div className="flex shrink-0 items-center justify-between gap-2 border-b border-gray-200 bg-gray-50 p-2 sm:p-4">
          <h2 className="font-medium text-gray-900">
            <TeamBiLine id="team.messages.opsTeam" koClassName="font-medium text-gray-900" />
          </h2>
          <button
            type="button"
            onClick={() => setArchiveOpen(true)}
            className="inline-flex min-h-[36px] items-center rounded-lg border border-violet-200 bg-white px-3 text-[13px] font-bold text-violet-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500"
          >
            공지 모아보기
          </button>
        </div>
        {pendingAcks.length > 0 ? (
          <button
            type="button"
            onClick={goToPendingAck}
            className="shrink-0 border-b border-orange-200 bg-orange-50 px-3 py-2.5 text-left text-[13.5px] font-bold text-orange-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-orange-400 sm:px-4"
          >
            확인 안 한 공지 {pendingAcks.length}건 · 「확인했습니다」를 눌러 주세요
          </button>
        ) : null}
        <div
          ref={chatScrollRef}
          className="flex-1 min-h-0 overflow-y-auto overscroll-y-contain p-2 space-y-2 sm:p-4 sm:space-y-3"
          style={{ WebkitOverflowScrolling: 'touch' }}
        >
          {loading && messages.length === 0 ? (
            <div className="py-12 text-center text-gray-500 text-sm">
              <TeamBiLine id="team.common.loading" koClassName="text-sm text-gray-500" />
            </div>
          ) : messages.length === 0 ? (
            <div className="text-center text-sm text-gray-500 py-8">
              <TeamBiLine id="team.messages.empty" koClassName="text-sm text-gray-500" />
            </div>
          ) : (
            messages.map((m) => {
              const isMine = myId != null && m.senderId === myId;
              const hasText = Boolean(m.content?.trim());
              const hasAttach = (m.attachments?.length ?? 0) > 0;
              const openImage = (index: number, images: MessageAttachment[]) => {
                if (!isMine && token) void markMessageAttachmentsViewed(token, m.id);
                setViewer({
                  images,
                  index,
                  caption: `${m.sender.name} · ${formatDateTimeCompactWithWeekday(m.createdAt)}`,
                });
              };
              return (
                <div key={m.id} id={`team-msg-${m.id}`} className={`flex ${isMine ? 'justify-end' : 'justify-start'}`}>
                  <div
                    className={`flex max-w-[80%] min-w-0 flex-col gap-1.5 ${isMine ? 'items-end' : 'items-start'} ${
                      focusId === m.id && m.ackRequired && !m.ackAt ? 'rounded-xl p-1.5 ring-4 ring-amber-400' : ''
                    }`}
                  >
                    {!hasText && hasAttach ? (
                      <div className="px-0.5 text-xs font-medium text-gray-600">
                        {m.isNotice && !isMine ? (
                          <span className="mr-1 rounded bg-violet-100 px-1.5 py-0.5 text-[11px] font-extrabold text-violet-700">공지</span>
                        ) : null}
                        {m.sender.name}
                      </div>
                    ) : null}
                    {hasText ? (
                      <div
                        className={`rounded-lg px-3 py-2 text-sm ${
                          isMine ? 'bg-blue-600 text-white' : 'bg-gray-200 text-gray-900'
                        }`}
                      >
                        <div className="font-medium text-xs opacity-80 mb-0.5">
                          {m.isNotice && !isMine ? (
                            <span className="mr-1 rounded bg-violet-100 px-1.5 py-0.5 text-[11px] font-extrabold text-violet-700">공지</span>
                          ) : null}
                          {m.sender.name}
                        </div>
                        <div className="whitespace-pre-wrap break-words">{m.content}</div>
                        {!hasAttach ? (
                          <div className="text-[12px] opacity-70 mt-1 flex items-center gap-2 tabular-nums">
                            <span>{formatDateTimeCompactWithWeekday(m.createdAt)}</span>
                            {isMine ? (
                              <span className={m.readAt ? 'text-blue-200' : 'text-amber-200'}>
                                {m.readAt ? teamBiPlain('team.messages.read') : teamBiPlain('team.messages.unread')}
                              </span>
                            ) : null}
                          </div>
                        ) : null}
                      </div>
                    ) : null}
                    {hasAttach ? (
                      <>
                        <MessageAttachmentBundle
                          attachments={m.attachments}
                          align={isMine ? 'right' : 'left'}
                          onOpenImage={openImage}
                          onOpenFile={() => {
                            if (!isMine && token) void markMessageAttachmentsViewed(token, m.id);
                          }}
                        />
                        <div className="px-0.5 text-[12px] tabular-nums text-gray-500">
                          {formatDateTimeCompactWithWeekday(m.createdAt)}
                        </div>
                      </>
                    ) : null}
                    {!isMine && m.ackRequired ? (
                      m.ackAt ? (
                        <div className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-emerald-50 px-3 text-[13px] font-extrabold text-emerald-700">
                          <svg aria-hidden="true" className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
                          확인함 · {formatDateTimeCompactWithWeekday(m.ackAt)}
                        </div>
                      ) : (
                        <div className="flex w-full min-w-[220px] flex-col gap-1">
                          <button
                            type="button"
                            disabled={ackBusyId === m.id}
                            onClick={() => void handleAck(m.id)}
                            className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-violet-700 text-[16px] font-extrabold text-white hover:bg-violet-800 disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500 focus-visible:ring-offset-2"
                          >
                            <svg aria-hidden="true" className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
                            {ackBusyId === m.id ? '저장하는 중…' : '확인했습니다'}
                          </button>
                          <span className="px-0.5 text-[12px] font-medium text-orange-800">누르기 전까지 10분마다 다시 알림이 와요</span>
                        </div>
                      )
                    ) : null}
                  </div>
                </div>
              );
            })
          )}
          <div ref={messagesEndRef} />
        </div>
        {ackError ? (
          <p className="shrink-0 border-t border-red-100 bg-red-50 px-3 py-2 text-[13px] font-semibold text-red-700" role="alert">
            {ackError}
          </p>
        ) : null}
        {ackDoneNotice ? (
          <p className="shrink-0 border-t border-emerald-100 bg-emerald-50 px-3 py-2 text-[13.5px] font-bold text-emerald-800" role="status">
            확인했어요. 이 공지 알림은 더 이상 오지 않아요.
          </p>
        ) : null}
        <StaffChatComposer
          variant="team"
          value={input}
          onChange={setInput}
          onSubmit={handleSend}
          sending={sending}
          placeholder={teamBiPlain('team.messages.placeholder')}
          sendLabel={<TeamBiInline id="team.messages.send" />}
          error={sendError}
        />
      </div>
      {viewer ? (
        <MessagePhotoViewer
          images={viewer.images}
          startIndex={viewer.index}
          caption={viewer.caption}
          onClose={() => setViewer(null)}
        />
      ) : null}
      {archiveOpen && token ? <TeamNoticeArchive token={token} onClose={() => setArchiveOpen(false)} /> : null}
    </div>
  );
}
