import { useState, useEffect, useRef, useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  broadcastToField,
  getConversations,
  getMessages,
  sendMessage,
  type MessageAttachment,
  type MessageNoticeRead,
} from '../../api/messages';
import { AttachmentDraftStrip } from '../../components/messages/AttachmentDraftStrip';
import { MessageAttachmentBundle } from '../../components/messages/MessageAttachmentBundle';
import { MessagePhotoViewer } from '../../components/messages/MessagePhotoViewer';
import { NoticeArchivePanel } from '../../components/messages/NoticeArchivePanel';
import { NoticeReadersDialog, NoticeSendConfirm } from '../../components/messages/NoticeDialogs';
import { attachmentSummary } from '../../components/messages/messageAttachments';
import { filesFromDataTransfer, useAttachmentDraft } from '../../components/messages/useAttachmentDraft';
import {
  PLATFORM_SUPPORT_THREAD_KEY,
  getTenantSupportSummary,
  getTenantSupportThread,
  sendTenantSupportMessage,
  type PlatformSupportMessageDto,
  type PlatformSupportSummary,
} from '../../api/platformSupportMessages';
import { bootstrapAuthMeFromLocal } from '../../api/authMeSnapshot';
import { getToken } from '../../stores/auth';
import { useMessageThreadPoll } from '../../hooks/useMessageThreadPoll';
import { useInboxRealtime } from '../../hooks/useInboxRealtime';
import { PageTitleWithFavorite, StaffPageTitle } from '../../components/layout/NavFavoritePageTitle';
import { StaffChatComposer } from '../../components/messages/StaffChatComposer';
import { MessagesSupportOnlyNotice } from '../../components/messages/MessagesSupportOnlyNotice';
import { flattenStaffChatPreview } from '../../utils/staffChatComposer';

interface Conversation {
  id: string;
  name: string;
  role: string;
  staffIdCardUrl?: string | null;
  lastMessage: { content: string; createdAt: string; senderId: string; imageCount?: number; fileCount?: number } | null;
  unreadCount: number;
}

interface Message {
  id: string;
  content: string;
  createdAt: string;
  readAt: string | null;
  senderId: string;
  receiverId: string;
  batchId?: string | null;
  sender: { id: string; name: string; staffIdCardUrl?: string | null };
  attachments?: MessageAttachment[];
  isNotice?: boolean;
  notice?: MessageNoticeRead | null;
  /** 보낸 사람 아이디 — 같은 대화창을 여럿이 쓰므로 누가 보냈는지 */
  senderLoginId?: string;
  ackRequired?: boolean;
  ackAt?: string | null;
}

/** 대화 목록 미리보기: 글이 없으면 「사진 7장 · 파일 1개」 */
function listPreview(m: NonNullable<Conversation['lastMessage']>): string {
  const text = flattenStaffChatPreview(m.content);
  const extra = attachmentSummary(m.imageCount ?? 0, m.fileCount ?? 0);
  if (text && extra) return `${text} · ${extra}`;
  return text || extra;
}

function scrollToEnd(ref: React.RefObject<HTMLDivElement | null>, behavior: ScrollBehavior = 'smooth') {
  requestAnimationFrame(() => ref.current?.scrollIntoView({ behavior }));
}

function fieldPartnerRoleLabel(role: string): string {
  if (role === 'EXTERNAL_PARTNER') return '외부업체';
  if (role === 'TEAM_LEADER') return '팀장';
  if (role === 'MARKETER') return '마케터';
  if (role === 'ADMIN') return '관리자';
  return role;
}

const AVATAR_PALETTE = [
  { bg: '#f59e0b', text: '#ffffff' },
  { bg: '#3b82f6', text: '#ffffff' },
  { bg: '#10b981', text: '#ffffff' },
  { bg: '#6366f1', text: '#ffffff' },
  { bg: '#f43f5e', text: '#ffffff' },
  { bg: '#8b5cf6', text: '#ffffff' },
  { bg: '#14b8a6', text: '#ffffff' },
] as const;

function avatarPaletteIndex(name: string): number {
  let sum = 0;
  for (let i = 0; i < name.length; i++) {
    sum += name.charCodeAt(i);
  }
  return sum % AVATAR_PALETTE.length;
}

function getAvatarColors(name: string): { bg: string; text: string } {
  const entry = AVATAR_PALETTE[avatarPaletteIndex(name)]!;
  return { bg: entry.bg, text: entry.text };
}

function formatTimeForList(dateStr: string): string {
  try {
    const d = new Date(dateStr);
    if (Number.isNaN(d.getTime())) return '';
    return d.toLocaleTimeString('ko-KR', {
      timeZone: 'Asia/Seoul',
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
    });
  } catch {
    return '';
  }
}

function ChevronLeftIcon({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d="M15 6l-6 6 6 6" />
    </svg>
  );
}

function ChevronDownIcon({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d="M6 9l6 6 6-6" />
    </svg>
  );
}

function AvatarCircle({
  name,
  photoUrl,
  size = 40,
}: {
  name: string;
  photoUrl?: string | null;
  size?: number;
}) {
  const [photoFailed, setPhotoFailed] = useState(false);
  const trimmedPhoto = photoUrl?.trim() || '';
  const showPhoto = Boolean(trimmedPhoto) && !photoFailed;

  useEffect(() => {
    setPhotoFailed(false);
  }, [trimmedPhoto]);

  const { bg, text } = getAvatarColors(name);
  const initial = name.trim().charAt(0) || '?';
  const fontSize = size <= 36 ? 14 : 16;
  const shellStyle = {
    width: size,
    height: size,
    minWidth: size,
    borderRadius: '50%' as const,
    boxShadow: '0 1px 3px rgba(0,0,0,0.15)',
    flexShrink: 0,
    overflow: 'hidden' as const,
  };

  if (showPhoto) {
    return (
      <div style={shellStyle} aria-hidden>
        <img
          src={trimmedPhoto}
          alt=""
          width={size}
          height={size}
          style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
          onError={() => setPhotoFailed(true)}
        />
      </div>
    );
  }

  return (
    <div
      style={{
        ...shellStyle,
        background: bg,
        color: text,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        fontWeight: 700,
        fontSize,
        userSelect: 'none',
      }}
      aria-hidden
    >
      {initial}
    </div>
  );
}

function MineMessageMeta({ message, onOpenReaders }: { message: Message; onOpenReaders?: (m: Message) => void }) {
  const notice = message.notice;
  return (
    <div className="flex flex-col items-end gap-0.5 flex-shrink-0 pb-0.5">
      {message.senderLoginId ? (
        <span className="max-w-[96px] truncate text-[11px] font-semibold text-slate-500" title={`보낸 사람 ${message.senderLoginId}`}>
          {message.senderLoginId}
        </span>
      ) : null}
      {notice?.ackRequired && onOpenReaders ? (
        <button
          type="button"
          onClick={() => onOpenReaders(message)}
          className="rounded px-0.5 text-[12px] font-extrabold tabular-nums text-orange-700 underline decoration-dotted underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500"
          style={{ background: 'none', border: 'none', cursor: 'pointer' }}
          title="누가 확인했는지 보기"
        >
          확인 {notice.ackCount ?? 0}/{notice.ackTotal ?? 0}
        </button>
      ) : !notice && message.ackRequired ? (
        <span className={`text-[12px] font-extrabold ${message.ackAt ? 'text-emerald-700' : 'text-orange-700'}`}>
          {message.ackAt ? '확인함' : '확인 전'}
        </span>
      ) : null}
      {notice && onOpenReaders ? (
        <button
          type="button"
          onClick={() => onOpenReaders(message)}
          className="kakaotalk-unread-indicator rounded px-0.5 underline decoration-dotted underline-offset-2 tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500"
          style={{ background: 'none', border: 'none', cursor: 'pointer' }}
          title="누가 읽었는지 보기"
        >
          읽음 {notice.readCount}/{notice.totalCount}
        </button>
      ) : message.readAt ? (
        <span className="kakaotalk-read-indicator">읽음</span>
      ) : (
        <span className="kakaotalk-unread-indicator">안 읽음</span>
      )}
      <span className="kakaotalk-time-indicator">{formatTimeForList(message.createdAt)}</span>
    </div>
  );
}

type AdminMessagesPageProps = {
  /** 메시지가 잠긴 플랜 — 「청소비서 운영팀」 대화만 연다 (사내 대화·공지는 부르지 않음) */
  supportOnly?: boolean;
};

export function AdminMessagesPage({ supportOnly = false }: AdminMessagesPageProps = {}) {
  const token = getToken();
  const [searchParams, setSearchParams] = useSearchParams();
  const openUserFromUrl = searchParams.get('openUser');
  const openMessageFromUrl = searchParams.get('openMessage');
  const openSupportFromUrl = searchParams.get('with') === 'support';
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [supportSummary, setSupportSummary] = useState<PlatformSupportSummary | null>(null);
  const [supportMessages, setSupportMessages] = useState<PlatformSupportMessageDto[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const supportSelected = selectedId === PLATFORM_SUPPORT_THREAD_KEY;
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const [conversationsLoading, setConversationsLoading] = useState(true);
  const [broadcastText, setBroadcastText] = useState('');
  const [broadcasting, setBroadcasting] = useState(false);
  const [broadcastError, setBroadcastError] = useState<string | null>(null);
  const [broadcastOpen, setBroadcastOpen] = useState(false);
  const [view, setView] = useState<'chat' | 'archive'>('chat');
  const broadcastDraft = useAttachmentDraft();
  const chatDraft = useAttachmentDraft();
  const [confirmBroadcast, setConfirmBroadcast] = useState(false);
  const [archivePick, setArchivePick] = useState(false);
  const [dropOver, setDropOver] = useState<null | 'broadcast' | 'chat'>(null);
  const [viewer, setViewer] = useState<{ images: MessageAttachment[]; index: number; caption: string } | null>(null);
  const [readersFor, setReadersFor] = useState<Message | null>(null);
  const [toTeamLeaders, setToTeamLeaders] = useState(true);
  const [toExternalPartners, setToExternalPartners] = useState(false);
  const [toCrew, setToCrew] = useState(false);
  const [toMarketers, setToMarketers] = useState(false);
  /** 「확인 요청」 — 팀장·외부업체가 「확인했습니다」를 누를 때까지 10분마다 다시 알림 */
  const [ackRequired, setAckRequired] = useState(false);
  const canBroadcastToMarketers = bootstrapAuthMeFromLocal(token ?? '')?.role === 'ADMIN';
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const chatScrollRef = useRef<HTMLDivElement>(null);
  const selectedIdRef = useRef<string | null>(null);
  selectedIdRef.current = selectedId;

  const loadConversations = useCallback((opts?: { refreshBadges?: boolean }) => {
    if (!token) return Promise.resolve();
    const refreshBadges = opts?.refreshBadges !== false;
    return Promise.all([
      supportOnly ? Promise.resolve<Conversation[]>([]) : getConversations(token),
      getTenantSupportSummary(token).catch(() => null),
    ])
      .then(([list, support]) => {
        setConversations(list);
        if (support) setSupportSummary(support);
        if (refreshBadges) {
          (window as { __refreshUnreadCount?: () => void }).__refreshUnreadCount?.();
        }
      })
      .catch(() => {
        setConversations([]);
        if (refreshBadges) {
          (window as { __refreshUnreadCount?: () => void }).__refreshUnreadCount?.();
        }
      });
  }, [token, supportOnly]);

  useEffect(() => {
    if (!token) return;
    setConversationsLoading(true);
    void loadConversations({ refreshBadges: false }).finally(() => setConversationsLoading(false));
  }, [token, loadConversations]);

  useEffect(() => {
    if (openSupportFromUrl) {
      setSelectedId(PLATFORM_SUPPORT_THREAD_KEY);
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          next.set('with', 'support');
          return next;
        },
        { replace: true },
      );
    }
  }, [openSupportFromUrl, setSearchParams]);

  useEffect(() => {
    if (!openUserFromUrl || supportOnly) return;
    setSelectedId(openUserFromUrl);
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.delete('openUser');
        return next;
      },
      { replace: true },
    );
  }, [openUserFromUrl, supportOnly, setSearchParams]);

  useEffect(() => {
    if (!openMessageFromUrl || messages.length === 0) return;
    const el = document.getElementById(`admin-msg-${openMessageFromUrl}`);
    el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.delete('openMessage');
        return next;
      },
      { replace: true },
    );
  }, [openMessageFromUrl, messages, setSearchParams]);

  useEffect(() => {
    if (!token || !selectedId) {
      setMessages([]);
      setSupportMessages([]);
      setSendError(null);
      return;
    }
    setSendError(null);
    if (selectedId === PLATFORM_SUPPORT_THREAD_KEY) {
      getTenantSupportThread(token)
        .then((thread) => {
          setSupportMessages(thread.messages);
          setSupportSummary({
            id: thread.id,
            lastMessageAt: thread.lastMessageAt,
            lastMessagePreview: thread.lastMessagePreview,
            unreadCount: 0,
          });
          (window as { __refreshUnreadCount?: () => void }).__refreshUnreadCount?.();
          scrollToEnd(messagesEndRef, 'auto');
        })
        .catch(() => setSupportMessages([]));
      return;
    }
    getMessages(token, selectedId)
      .then((msgs) => {
        setMessages(msgs);
        (window as { __refreshUnreadCount?: () => void }).__refreshUnreadCount?.();
        scrollToEnd(messagesEndRef, 'auto');
      })
      .catch(() => setMessages([]));
  }, [token, selectedId]);

  const pollInbox = useCallback(() => {
    if (!token) return;
    void loadConversations({ refreshBadges: false }).then(() => {
      const sid = selectedIdRef.current;
      if (!sid) return;
      const el = chatScrollRef.current;
      const nearBottom = !el || el.scrollHeight - el.scrollTop - el.clientHeight < 120;
      if (sid === PLATFORM_SUPPORT_THREAD_KEY) {
        getTenantSupportThread(token)
          .then((thread) => {
            setSupportMessages(thread.messages);
            setSupportSummary({
              id: thread.id,
              lastMessageAt: thread.lastMessageAt,
              lastMessagePreview: thread.lastMessagePreview,
              unreadCount: 0,
            });
            (window as { __refreshUnreadCount?: () => void }).__refreshUnreadCount?.();
            if (nearBottom) scrollToEnd(messagesEndRef, 'smooth');
          })
          .catch(() => {});
        return;
      }
      getMessages(token, sid)
        .then((msgs) => {
          setMessages(msgs);
          (window as { __refreshUnreadCount?: () => void }).__refreshUnreadCount?.();
          if (nearBottom) scrollToEnd(messagesEndRef, 'smooth');
        })
        .catch(() => {});
    });
  }, [token, loadConversations]);

  const { connected: wsConnected } = useInboxRealtime(token, pollInbox, Boolean(token));
  useMessageThreadPoll(Boolean(token) && !wsConnected, pollInbox, 10000);

  const hasBroadcastTarget =
    toTeamLeaders || toExternalPartners || toCrew || (canBroadcastToMarketers && toMarketers);
  const canBroadcast =
    !broadcasting && hasBroadcastTarget && (Boolean(broadcastText.trim()) || broadcastDraft.items.length > 0);

  const broadcastTargetsText = (() => {
    const countRole = (role: string) => conversations.filter((c) => c.role === role).length;
    const parts: string[] = [];
    if (toTeamLeaders) parts.push(`팀장 ${countRole('TEAM_LEADER')}명`);
    if (toExternalPartners) parts.push(`외부업체 ${countRole('EXTERNAL_PARTNER')}명`);
    if (canBroadcastToMarketers && toMarketers) parts.push(`마케터 ${countRole('MARKETER')}명`);
    if (toCrew) parts.push('팀원(크루) 그룹');
    return parts.join(' · ');
  })();

  /** 「공지 발송」을 누르면 먼저 확인 창을 띄운다. */
  const handleBroadcast = (e: React.FormEvent) => {
    e.preventDefault();
    if (!token || !canBroadcast) return;
    setBroadcastError(null);
    setConfirmBroadcast(true);
  };

  const doBroadcast = async () => {
    setConfirmBroadcast(false);
    if (!token || !canBroadcast) return;
    setBroadcasting(true);
    setBroadcastError(null);
    try {
      const attachmentIds = await broadcastDraft.uploadAll(token);
      if (attachmentIds === null) {
        setBroadcastError('올리지 못한 사진·파일이 있어 공지를 보내지 않았습니다.');
        return;
      }
      await broadcastToField(
        token,
        broadcastText.trim(),
        {
          toTeamLeaders,
          toExternalPartners,
          toCrew,
          toMarketers: canBroadcastToMarketers && toMarketers,
          ackRequired: ackRequired && (toTeamLeaders || toExternalPartners),
        },
        attachmentIds,
      );
      setBroadcastText('');
      setAckRequired(false);
      broadcastDraft.clear();
      loadConversations();
      if (selectedId && selectedId !== PLATFORM_SUPPORT_THREAD_KEY) {
        const msgs = await getMessages(token, selectedId);
        setMessages(msgs);
        scrollToEnd(messagesEndRef, 'auto');
      }
      (window as { __refreshUnreadCount?: () => void }).__refreshUnreadCount?.();
    } catch (err) {
      setBroadcastError(err instanceof Error ? err.message : '전송에 실패했습니다.');
    } finally {
      setBroadcasting(false);
    }
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    const withFiles = selectedId !== PLATFORM_SUPPORT_THREAD_KEY && chatDraft.items.length > 0;
    if (!token || !selectedId || (!input.trim() && !withFiles) || sending) return;
    setSending(true);
    setSendError(null);
    try {
      if (selectedId === PLATFORM_SUPPORT_THREAD_KEY) {
        const msg = await sendTenantSupportMessage(token, input.trim());
        setSupportMessages((prev) => [...prev, msg]);
        setInput('');
        loadConversations();
        scrollToEnd(messagesEndRef, 'smooth');
        return;
      }
      let attachmentIds: string[] | undefined;
      if (withFiles) {
        const ids = await chatDraft.uploadAll(token);
        if (ids === null) {
          setSendError('올리지 못한 사진·파일이 있어 보내지 않았습니다.');
          return;
        }
        attachmentIds = ids;
      }
      const msg = await sendMessage(token, selectedId, input.trim(), attachmentIds);
      setMessages((prev) => [...prev, { ...msg, readAt: null }]);
      setInput('');
      chatDraft.clear();
      loadConversations();
      scrollToEnd(messagesEndRef, 'smooth');
    } catch (err) {
      setSendError(err instanceof Error ? err.message : '메시지 전송에 실패했습니다.');
    } finally {
      setSending(false);
    }
  };

  const selectConversation = (id: string) => {
    setSelectedId(id || null);
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (id === PLATFORM_SUPPORT_THREAD_KEY) next.set('with', 'support');
        else next.delete('with');
        return next;
      },
      { replace: true },
    );
  };

  const selected = conversations.find((c) => c.id === selectedId);
  const showChat = Boolean(selected) || supportSelected;
  // 모바일에서 채팅방이 선택됐을 때
  const mobileChatActive = Boolean(selectedId || supportSelected);

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        flex: 1,
        minHeight: 0,
        minWidth: 0,
        gap: 12,
        height: '100%',
        overflow: 'hidden',
      }}
    >
      {/* 페이지 제목 - 모바일에서 채팅중일 때 숨김 */}
      <PageTitleWithFavorite label="메시지">
        <StaffPageTitle
          className={`text-slate-900 tracking-tight${mobileChatActive ? ' max-md:hidden' : ''}`}
        >
          메시지
        </StaffPageTitle>
      </PageTitleWithFavorite>

      {supportOnly ? null : (
      <div
        role="tablist"
        aria-label="메시지 보기"
        className={`inline-flex shrink-0 gap-1 self-start rounded-[10px] bg-slate-200 p-[3px]${mobileChatActive ? ' max-md:hidden' : ''}`}
      >
        {(
          [
            ['chat', '대화'],
            ['archive', '공지 모아보기'],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={view === key}
            onClick={() => setView(key)}
            className={`rounded-[7px] px-3 py-1 text-[12.5px] font-bold ${
              view === key ? 'bg-white text-violet-700 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {label}
          </button>
        ))}
      </div>
      )}

      {/* 일괄 공지 패널 - 모바일에서 채팅중일 때 숨김 */}
      <div
        style={{
          flexShrink: 0,
          borderRadius: 12,
          border: '1px solid #e2e8f0',
          background: '#ffffff',
          boxShadow: '0 1px 4px rgba(0,0,0,0.06)',
          overflow: 'hidden',
        }}
        className={supportOnly || view === 'archive' ? 'hidden' : mobileChatActive ? 'max-md:hidden' : undefined}
      >
        <button
          type="button"
          id="admin-broadcast-toggle"
          aria-expanded={broadcastOpen}
          aria-controls="admin-broadcast-panel"
          onClick={() => setBroadcastOpen((o) => !o)}
          style={{
            display: 'flex',
            width: '100%',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
            padding: '8px 14px',
            textAlign: 'left',
            background: 'none',
            border: 'none',
            cursor: 'pointer',
          }}
        >
          <span style={{ fontSize: 13.5, fontWeight: 700, color: '#1e293b', display: 'flex', alignItems: 'center', gap: 6 }}>
            <span>📢</span>
            현장 공지(일괄 발송)
          </span>
          <ChevronDownIcon
            className={`h-4 w-4 text-slate-400 transition-transform duration-200 ${broadcastOpen ? 'rotate-180' : ''}`}
          />
        </button>

        {broadcastOpen && (
          <div
            id="admin-broadcast-panel"
            role="region"
            aria-labelledby="admin-broadcast-toggle"
            style={{ borderTop: '1px solid #f1f5f9', padding: '10px 14px 12px', background: '#f8fafc' }}
          >
            <form onSubmit={handleBroadcast} style={{ display: 'flex', flexDirection: 'column', gap: 8, maxWidth: 1040 }}>
              <fieldset style={{ border: 'none', padding: 0, margin: 0, display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap' }}>
                <legend className="sr-only">공지 수신 대상</legend>
                <span style={{ fontSize: 12.5, color: '#64748b', fontWeight: 600 }}>받는 사람</span>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px 16px' }}>
                  {[
                    { label: '팀장', value: toTeamLeaders, set: setToTeamLeaders },
                    { label: '외부업체', value: toExternalPartners, set: setToExternalPartners },
                    { label: '팀원(크루)', value: toCrew, set: setToCrew },
                    ...(canBroadcastToMarketers
                      ? [{ label: '마케터', value: toMarketers, set: setToMarketers }]
                      : []),
                  ].map(({ label, value, set }) => (
                    <label key={label} style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13, fontWeight: 600, color: '#334155', cursor: 'pointer' }}>
                      <input
                        type="checkbox"
                        checked={value}
                        onChange={(e) => set(e.target.checked)}
                        disabled={broadcasting}
                        className="h-3.5 w-3.5 rounded border-slate-300 text-violet-600 focus:ring-violet-500"
                      />
                      {label}
                    </label>
                  ))}
                </div>
              </fieldset>

              <label
                htmlFor="admin-broadcast-ack"
                className={`flex cursor-pointer items-start gap-2.5 rounded-lg border px-3 py-2.5 ${
                  ackRequired ? 'border-violet-600 bg-violet-50' : 'border-slate-200 bg-white'
                } ${toTeamLeaders || toExternalPartners ? '' : 'opacity-50'}`}
              >
                <input
                  id="admin-broadcast-ack"
                  type="checkbox"
                  checked={ackRequired}
                  onChange={(e) => setAckRequired(e.target.checked)}
                  disabled={broadcasting || !(toTeamLeaders || toExternalPartners)}
                  className="mt-0.5 h-4 w-4 rounded border-slate-300 text-violet-600 focus:ring-violet-500"
                />
                <span className="flex flex-col gap-0.5">
                  <span className="text-[13.5px] font-extrabold text-violet-900">확인 요청</span>
                  <span className="text-[12.5px] leading-snug text-slate-600">
                    팀장·외부업체에게 「확인했습니다」 단추가 함께 나갑니다. 누를 때까지 <b className="text-violet-900">10분마다</b> 다시
                    알림을 보내고, 앱을 열면 「공지를 확인해 주세요」 창이 뜹니다.
                  </span>
                </span>
              </label>

              <div
                onDragOver={(e) => {
                  if (!e.dataTransfer?.types?.includes('Files')) return;
                  e.preventDefault();
                  setDropOver('broadcast');
                }}
                onDragLeave={() => setDropOver(null)}
                onDrop={(e) => {
                  const files = filesFromDataTransfer(e.dataTransfer);
                  setDropOver(null);
                  if (files.length === 0) return;
                  e.preventDefault();
                  broadcastDraft.addFiles(files);
                }}
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 8,
                  borderRadius: 12,
                  outline: dropOver === 'broadcast' ? '2px dashed #7c3aed' : 'none',
                  outlineOffset: 4,
                }}
              >
                <textarea
                  value={broadcastText}
                  onChange={(e) => setBroadcastText(e.target.value)}
                  onPaste={(e) => {
                    const files = filesFromDataTransfer(e.clipboardData);
                    if (files.length === 0) return;
                    e.preventDefault();
                    broadcastDraft.addFiles(files);
                  }}
                  rows={2}
                  placeholder="현장으로 공지할 내용을 입력하세요. 받는 사람마다 따로 대화창에 남습니다."
                  style={{
                    width: '100%',
                    maxHeight: 160,
                    resize: 'vertical',
                    borderRadius: 8,
                    border: '1px solid #cbd5e1',
                    padding: '7px 11px',
                    fontSize: 13.5,
                    lineHeight: 1.5,
                    outline: 'none',
                  }}
                  disabled={broadcasting}
                />
                <AttachmentDraftStrip
                  draft={broadcastDraft}
                  disabled={broadcasting}
                  onPickFromArchive={() => setArchivePick(true)}
                  trailing={
                    <>
                  {broadcastText || broadcastDraft.items.length > 0 ? (
                    <button
                      type="button"
                      disabled={broadcasting}
                      onClick={() => {
                        setBroadcastText('');
                        broadcastDraft.clear();
                        setBroadcastError(null);
                      }}
                      style={{
                        height: 28,
                        padding: '0 10px',
                        borderRadius: 8,
                        background: '#fff',
                        color: '#334155',
                        fontWeight: 600,
                        fontSize: 12,
                        border: '1px solid #cbd5e1',
                        cursor: 'pointer',
                      }}
                    >
                      비우기
                    </button>
                  ) : null}
                  <button
                    type="submit"
                    disabled={!canBroadcast}
                    style={{
                      height: 28,
                      padding: '0 12px',
                      borderRadius: 8,
                      background: '#6d28d9',
                      color: '#fff',
                      fontWeight: 700,
                      fontSize: 12.5,
                      border: 'none',
                      cursor: canBroadcast ? 'pointer' : 'default',
                      opacity: canBroadcast ? 1 : 0.5,
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {broadcasting ? '보내는 중…' : '공지 발송'}
                  </button>
                    </>
                  }
                />
              </div>
            </form>
            {broadcastError && (
              <p style={{ marginTop: 8, fontSize: 13, color: '#dc2626', fontWeight: 600 }} role="alert">
                {broadcastError}
              </p>
            )}
          </div>
        )}
      </div>

      {view === 'archive' && token ? (
        <div
          style={{
            flex: 1,
            minHeight: 0,
            display: 'flex',
            flexDirection: 'column',
            borderRadius: 12,
          }}
        >
          <NoticeArchivePanel
            token={token}
            onReuse={(list) => {
              broadcastDraft.addExisting(list);
              setBroadcastOpen(true);
              setView('chat');
            }}
          />
        </div>
      ) : null}

      {/* 메인 채팅 레이아웃: 대화목록(좌) + 채팅방(우) */}
      <div
        style={{
          flex: 1,
          minHeight: 0,
          minWidth: 0,
          display: 'flex',
          flexDirection: 'row',
          borderRadius: 12,
          border: '1px solid #e2e8f0',
          background: '#fff',
          boxShadow: '0 1px 6px rgba(0,0,0,0.07)',
          overflow: 'hidden',
          position: 'relative',
          ...(view === 'archive' ? { display: 'none' } : {}),
        }}
      >
        {/* 좌측: 대화 목록 사이드바 */}
        {/* PC: 항상 260px 고정 / 모바일: 채팅 선택 전 = 전체폭, 선택 후 = 숨김 */}
        <div
          style={{
            flexDirection: 'column',
            borderRight: '1px solid #e8edf3',
            background: '#ffffff',
            flexShrink: 0,
          }}
          className={
            mobileChatActive
              ? 'hidden md:flex md:w-[260px] md:min-w-[260px] md:max-w-[260px]'
              : 'flex w-full md:w-[260px] md:min-w-[260px] md:max-w-[260px]'
          }
        >
          {/* 사이드바 헤더 */}
          <div
            style={{
              padding: '14px 16px 10px',
              borderBottom: '1px solid #f1f5f9',
              flexShrink: 0,
            }}
          >
            <span style={{ fontSize: 16, fontWeight: 700, color: '#1e293b' }}>대화 목록</span>
          </div>

          {/* 대화 목록 */}
          <div
            style={{
              flex: 1,
              minHeight: 0,
              overflowY: 'auto',
              WebkitOverflowScrolling: 'touch',
              overscrollBehavior: 'contain',
            }}
          >
            {conversationsLoading && conversations.length === 0 && !supportSummary ? (
              <div style={{ padding: 24, textAlign: 'center', fontSize: 14, color: '#94a3b8' }}>
                대화 목록 불러오는 중…
              </div>
            ) : (
              <>
              <button
                type="button"
                onClick={() => selectConversation(PLATFORM_SUPPORT_THREAD_KEY)}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 10,
                  width: '100%',
                  padding: '12px 14px',
                  textAlign: 'left',
                  border: 'none',
                  borderBottom: '1px solid #e2e8f0',
                  background: supportSelected ? '#eef4ff' : '#f8fafc',
                  cursor: 'pointer',
                  minWidth: 0,
                }}
              >
                <AvatarCircle name="청소비서 운영팀" size={42} />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 4, marginBottom: 2 }}>
                    <span style={{ fontWeight: 700, fontSize: 14, color: '#1e293b', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', flex: 1 }}>
                      청소비서 운영팀
                    </span>
                    {supportSummary?.lastMessageAt ? (
                      <span style={{ fontSize: 11, color: '#94a3b8', flexShrink: 0 }}>
                        {formatTimeForList(supportSummary.lastMessageAt)}
                      </span>
                    ) : null}
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 4 }}>
                    <span style={{ fontSize: 13, color: '#64748b', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', flex: 1 }}>
                      {supportSummary?.lastMessagePreview || '이용·기능 문의'}
                    </span>
                    {(supportSummary?.unreadCount ?? 0) > 0 && (
                      <span
                        style={{
                          minWidth: 18,
                          height: 18,
                          borderRadius: 9,
                          background: '#ef4444',
                          color: '#fff',
                          fontSize: 11,
                          fontWeight: 700,
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          padding: '0 5px',
                          flexShrink: 0,
                        }}
                      >
                        {(supportSummary?.unreadCount ?? 0) > 99 ? '99+' : supportSummary?.unreadCount}
                      </span>
                    )}
                  </div>
                </div>
              </button>
              {supportOnly ? (
                <MessagesSupportOnlyNotice />
              ) : conversations.length === 0 && !conversationsLoading ? (
                <div style={{ padding: 16, textAlign: 'center', fontSize: 13, color: '#94a3b8' }}>
                  사내 대화 상대가 없습니다.
                </div>
              ) : (
              conversations.map((c) => {
                const isActive = selectedId === c.id;
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => selectConversation(c.id)}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 10,
                      width: '100%',
                      padding: '12px 14px',
                      textAlign: 'left',
                      border: 'none',
                      borderBottom: '1px solid #f8fafc',
                      background: isActive ? '#eef4ff' : 'transparent',
                      cursor: 'pointer',
                      transition: 'background 0.15s',
                      minWidth: 0,
                    }}
                    onMouseEnter={(e) => {
                      if (!isActive) e.currentTarget.style.background = '#f8fafc';
                    }}
                    onMouseLeave={(e) => {
                      if (!isActive) e.currentTarget.style.background = 'transparent';
                    }}
                  >
                    <AvatarCircle name={c.name} photoUrl={c.staffIdCardUrl} size={42} />
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 4, marginBottom: 2 }}>
                        <span style={{ fontWeight: 700, fontSize: 14, color: '#1e293b', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', flex: 1 }}>
                          {c.name}
                        </span>
                        {c.lastMessage && (
                          <span style={{ fontSize: 11, color: '#94a3b8', flexShrink: 0 }}>
                            {formatTimeForList(c.lastMessage.createdAt)}
                          </span>
                        )}
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 4 }}>
                        <span style={{ fontSize: 13, color: '#64748b', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', flex: 1 }}>
                          {c.lastMessage ? listPreview(c.lastMessage) : '대화 시작하기'}
                        </span>
                        {c.unreadCount > 0 && (
                          <span
                            style={{
                              minWidth: 18,
                              height: 18,
                              borderRadius: 9,
                              background: '#ef4444',
                              color: '#fff',
                              fontSize: 11,
                              fontWeight: 700,
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              padding: '0 5px',
                              flexShrink: 0,
                            }}
                          >
                            {c.unreadCount > 99 ? '99+' : c.unreadCount}
                          </span>
                        )}
                      </div>
                    </div>
                  </button>
                );
              })
              )}
              </>
            )}
          </div>
        </div>

        {/* 우측: 채팅 스레드 */}
        {/* PC: flex-1 항상 표시 / 모바일: 채팅 선택 시만 표시 */}
        <div
          className={`kakaotalk-chat-bg flex-1 min-w-0 min-h-0 flex-col ${!mobileChatActive ? 'hidden md:flex' : 'flex'}`}
        >
          {showChat ? (
            <>
              {/* 채팅방 헤더 */}
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  padding: '10px 14px',
                  background: 'rgba(255,255,255,0.97)',
                  borderBottom: '1px solid #dde5ef',
                  flexShrink: 0,
                  backdropFilter: 'blur(8px)',
                  zIndex: 5,
                }}
              >
                {/* 모바일: 뒤로가기 버튼 */}
                <button
                  type="button"
                  aria-label="채팅 목록으로"
                  onClick={() => selectConversation('')}
                  className="md:hidden"
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    width: 36,
                    height: 36,
                    borderRadius: 8,
                    border: 'none',
                    background: 'none',
                    cursor: 'pointer',
                    color: '#475569',
                    marginLeft: -4,
                    flexShrink: 0,
                  }}
                >
                  <ChevronLeftIcon className="h-5 w-5" />
                </button>
                <AvatarCircle
                  name={supportSelected ? '청소비서 운영팀' : selected?.name ?? ''}
                  photoUrl={supportSelected ? null : selected?.staffIdCardUrl}
                  size={34}
                />
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div style={{ fontWeight: 700, fontSize: 15, color: '#1e293b', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {supportSelected ? '청소비서 운영팀' : selected?.name}
                  </div>
                  <div style={{ fontSize: 12, color: '#64748b', fontWeight: 500 }}>
                    {supportSelected ? '이용·기능 문의' : selected ? fieldPartnerRoleLabel(selected.role) : ''}
                  </div>
                </div>
              </div>

              <div ref={chatScrollRef} className="kakaotalk-chat-scroll">
                {supportSelected
                  ? supportMessages.map((m) => {
                      const isMine = m.senderKind === 'TENANT';
                      if (!isMine) {
                        return (
                          <div key={m.id} className="kakaotalk-message-row-other">
                            <AvatarCircle name={m.senderName} size={34} />
                            <div className="flex min-w-0 max-w-[calc(100%-50px)] flex-col gap-0.5">
                              <span className="ml-0.5 text-[12px] font-bold text-slate-700">{m.senderName}</span>
                              <div className="flex min-w-0 items-end gap-1.5">
                                <div className="kakaotalk-bubble kakaotalk-bubble-other whitespace-pre-wrap">{m.body}</div>
                                <span className="kakaotalk-time-indicator pb-0.5">{formatTimeForList(m.createdAt)}</span>
                              </div>
                            </div>
                          </div>
                        );
                      }
                      return (
                        <div key={m.id} className="kakaotalk-message-row-mine">
                          <div className="flex min-w-0 items-end justify-end gap-1.5">
                            <span className="kakaotalk-time-indicator pb-0.5">{formatTimeForList(m.createdAt)}</span>
                            <div className="kakaotalk-bubble kakaotalk-bubble-mine whitespace-pre-wrap">{m.body}</div>
                          </div>
                        </div>
                      );
                    })
                  : messages.map((m) => {
                  const isMine = m.senderId !== selectedId;
                  if (!isMine) {
                    return (
                      <div key={m.id} id={`admin-msg-${m.id}`} className="kakaotalk-message-row-other">
                        <AvatarCircle name={m.sender.name} photoUrl={m.sender.staffIdCardUrl} size={34} />
                        <div className="flex min-w-0 max-w-[calc(100%-50px)] flex-col gap-0.5">
                          <span className="ml-0.5 text-[12px] font-bold text-slate-700">{m.sender.name}</span>
                          <div className="flex min-w-0 items-end gap-1.5">
                            <div className="flex min-w-0 flex-col items-start gap-1.5">
                              {m.content?.trim() ? (
                                <div className="kakaotalk-bubble kakaotalk-bubble-other">{m.content}</div>
                              ) : null}
                              <MessageAttachmentBundle
                                attachments={m.attachments}
                                onOpenImage={(index, images) =>
                                  setViewer({ images, index, caption: `${m.sender.name} · ${formatTimeForList(m.createdAt)}` })
                                }
                              />
                            </div>
                            <span className="kakaotalk-time-indicator pb-0.5">
                              {formatTimeForList(m.createdAt)}
                            </span>
                          </div>
                        </div>
                      </div>
                    );
                  }

                  return (
                    <div key={m.id} id={`admin-msg-${m.id}`} className="kakaotalk-message-row-mine">
                      <div className="flex min-w-0 items-end justify-end gap-1.5">
                        <MineMessageMeta message={m} onOpenReaders={setReadersFor} />
                        <div className="flex min-w-0 flex-col items-end gap-1.5">
                          {m.content?.trim() ? (
                            <div className="kakaotalk-bubble kakaotalk-bubble-mine">
                              {m.isNotice ? (
                                <span className="mb-1 mr-1 inline-block rounded bg-slate-900/10 px-1.5 text-[11px] font-extrabold align-middle">
                                  공지
                                </span>
                              ) : null}
                              {m.content}
                            </div>
                          ) : null}
                          <MessageAttachmentBundle
                            attachments={m.attachments}
                            align="right"
                            onOpenImage={(index, images) =>
                              setViewer({ images, index, caption: `${m.sender.name} · ${formatTimeForList(m.createdAt)}` })
                            }
                          />
                        </div>
                      </div>
                    </div>
                  );
                })}
                <div ref={messagesEndRef} />
              </div>

              {!supportSelected && chatDraft.items.length > 0 ? (
                <div style={{ padding: '8px 12px 0', background: '#fff', borderTop: '1px solid #e2e8f0' }}>
                  <AttachmentDraftStrip draft={chatDraft} disabled={sending} compact />
                </div>
              ) : null}
              <StaffChatComposer
                variant="admin"
                value={input}
                onChange={setInput}
                onSubmit={handleSend}
                sending={sending}
                placeholder={supportSelected ? '청소비서 운영팀에 문의하세요...' : '메시지를 입력하세요...'}
                sendLabel="전송"
                allowEmpty={!supportSelected && chatDraft.items.length > 0}
                onAttachFiles={supportSelected ? undefined : (files) => chatDraft.addFiles(files)}
                error={sendError}
                onInputActivity={() => {
                  if (sendError) setSendError(null);
                }}
              />
            </>
          ) : (
            <div
              style={{
                flex: 1,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: '#4b5b6e',
                fontSize: 15,
                fontWeight: 500,
                flexDirection: 'column',
                gap: 8,
              }}
            >
              <span style={{ fontSize: 36 }}>💬</span>
              <span>대화방을 선택하여 채팅을 시작해 보세요.</span>
            </div>
          )}
        </div>
      </div>

      {confirmBroadcast ? (
        <NoticeSendConfirm
          targetsText={broadcastTargetsText}
          attachText={attachmentSummary(broadcastDraft.imageCount, broadcastDraft.fileCount)}
          ackRequired={ackRequired && (toTeamLeaders || toExternalPartners)}
          onCancel={() => setConfirmBroadcast(false)}
          onConfirm={() => void doBroadcast()}
        />
      ) : null}
      {viewer ? (
        <MessagePhotoViewer
          images={viewer.images}
          startIndex={viewer.index}
          caption={viewer.caption}
          onClose={() => setViewer(null)}
        />
      ) : null}
      {readersFor?.notice && token ? (
        <NoticeReadersDialog
          token={token}
          batchId={readersFor.notice.batchId}
          title={readersFor.content?.trim() || undefined}
          onClose={() => setReadersFor(null)}
        />
      ) : null}
      {archivePick && token ? (
        <div
          className="fixed inset-0 z-[1050] flex items-end justify-center bg-slate-900/50 md:items-center"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setArchivePick(false);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="지난 공지에서 다시 붙이기"
            className="flex h-[82vh] w-full flex-col rounded-t-2xl bg-slate-50 p-4 shadow-2xl md:h-[640px] md:w-[720px] md:rounded-2xl"
          >
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-[16px] font-extrabold text-slate-900">지난 공지에서 다시 붙이기</h3>
              <button
                type="button"
                onClick={() => setArchivePick(false)}
                className="inline-flex h-8 items-center rounded-lg border border-slate-300 bg-white px-3 text-[12.5px] font-bold text-slate-700"
              >
                닫기
              </button>
            </div>
            <NoticeArchivePanel
              token={token}
              pickMode
              onReuse={(list) => {
                broadcastDraft.addExisting(list);
                setArchivePick(false);
              }}
            />
          </div>
        </div>
      ) : null}
    </div>
  );
}
