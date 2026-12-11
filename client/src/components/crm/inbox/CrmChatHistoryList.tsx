import { useMemo, useState } from 'react';
import { formatHistoryTime, type ChatHistoryEntry } from '../../../utils/crmChatMessageHistory';

/**
 * 「받은 메시지 기록」 — 고객이 보낸 채팅만 최신순으로. 고객 이름을 누르면 그 고객 글만 모아 본다.
 * 우리가 보낸 글·시스템 글은 처음부터 기록에 넣지 않는다.
 */
export function CrmChatHistoryList({
  entries,
  openLabel,
  busy,
  onOpen,
  onClear,
}: {
  entries: ChatHistoryEntry[];
  openLabel: string;
  busy?: boolean;
  onOpen: (chatId: string) => void;
  onClear?: () => void;
}) {
  const [onlyChat, setOnlyChat] = useState<string | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const rows = useMemo(() => {
    const list = onlyChat ? entries.filter((e) => e.chatId === onlyChat) : entries;
    return [...list].sort((a, b) => b.at - a.at);
  }, [entries, onlyChat]);
  const onlyName = onlyChat ? entries.find((e) => e.chatId === onlyChat)?.name ?? '' : '';

  if (entries.length === 0) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center rounded-xl border border-dashed border-slate-200 bg-slate-50/80 px-4 py-10 text-center">
        <p className="text-fluid-2xs font-medium text-slate-700">아직 받은 메시지 기록이 없어요</p>
        <p className="mt-1 text-fluid-2xs leading-relaxed text-slate-500">
          고객이 보낸 채팅이 들어오면 여기에 차례로 남아요. 우리가 보낸 글·안내 글은 남기지 않아요. 7일 동안 보관합니다.
        </p>
      </div>
    );
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-1.5">
      <div className="flex shrink-0 items-center gap-1.5 text-fluid-2xs text-slate-600">
        {onlyChat ? (
          <>
            <span className="truncate">
              <strong className="text-slate-900">{onlyName}</strong> 님이 보낸 글 {rows.length}개
            </span>
            <button
              type="button"
              onClick={() => setOnlyChat(null)}
              className="shrink-0 rounded-lg border border-slate-300 bg-white px-1.5 py-0.5 text-[10px] font-medium text-slate-700 hover:bg-slate-50"
            >
              전체 보기
            </button>
          </>
        ) : (
          <span>고객이 보낸 글 {entries.length}개 · 이름을 누르면 그 고객 글만 봐요</span>
        )}
        {onClear ? (
          confirmClear ? (
            <span className="ml-auto flex shrink-0 items-center gap-1">
              <span className="text-rose-700">기록을 모두 지울까요?</span>
              <button
                type="button"
                onClick={() => {
                  setConfirmClear(false);
                  setOnlyChat(null);
                  onClear();
                }}
                className="rounded-lg bg-rose-600 px-1.5 py-0.5 text-[10px] font-semibold text-white hover:bg-rose-700"
              >
                지우기
              </button>
              <button
                type="button"
                onClick={() => setConfirmClear(false)}
                className="rounded-lg border border-slate-300 bg-white px-1.5 py-0.5 text-[10px] text-slate-700"
              >
                취소
              </button>
            </span>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmClear(true)}
              className="ml-auto shrink-0 rounded-lg border border-slate-200 bg-white px-1.5 py-0.5 text-[10px] text-slate-500 hover:bg-slate-50"
            >
              기록 지우기
            </button>
          )
        ) : null}
      </div>
      <ul className="min-h-0 flex-1 divide-y divide-slate-100 overflow-y-auto overscroll-contain rounded-lg border border-slate-200 bg-white">
        {rows.map((e, i) => (
          <li key={`${e.chatId}-${e.at}-${i}`} className="flex items-start gap-2 px-2 py-1.5 hover:bg-slate-50/80">
            <span className="w-14 shrink-0 pt-0.5 text-[10px] tabular-nums text-slate-400">{formatHistoryTime(e.at)}</span>
            <div className="min-w-0 flex-1">
              <button
                type="button"
                onClick={() => setOnlyChat(onlyChat ? null : e.chatId)}
                className="max-w-full truncate text-left text-fluid-2xs font-semibold text-slate-900 hover:underline"
                title="이 고객이 보낸 글만 보기"
              >
                {e.name}
              </button>
              <p className="whitespace-pre-wrap break-words text-fluid-2xs leading-snug text-slate-700">{e.text}</p>
            </div>
            <button
              type="button"
              disabled={busy}
              onClick={() => onOpen(e.chatId)}
              className="shrink-0 rounded-lg border border-sky-400 bg-sky-600 px-1.5 py-0.5 text-[9px] font-semibold leading-none text-white hover:bg-sky-700 disabled:opacity-40"
            >
              {openLabel}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
