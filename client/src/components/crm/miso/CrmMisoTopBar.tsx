import { useEffect, useState } from 'react';
import type { MisoBridgeStatus, MisoChatAlert, MisoChatListItem } from '@shared/misoBridge';
import { josa, misoPhoneName } from '../../../api/misoBridge';
import { CrmIconMiso } from '../crmUi';
import { CrmMisoSetupGuideModal, CrmMisoSetupPanel } from './CrmMisoSetupGuide';
import { MISO_SETUP_STEPS, misoSetupStep } from './misoSetupSteps';
import type { MisoAutoSendState } from './useMisoNewRoomAutoSend';

/**
 * 연동 프로그램은 새 메시지를 보러 20초쯤마다 2~3초씩 「동작 중」이 된다.
 * 그때마다 안내를 띄우면 늘 떠 있는 것처럼 보이므로, 8초 넘게 이어질 때만 true.
 */
function useLongTrue(value: boolean, ms: number): boolean {
  const [long, setLong] = useState(false);
  useEffect(() => {
    const t = window.setTimeout(() => setLong(value), value ? ms : 0);
    return () => window.clearTimeout(t);
  }, [value, ms]);
  return value && long;
}

/** 「견적 제출 · 이사청소/입주청소 11월 30일(월)」 → 「이사청소/입주청소 11월 30일(월)」 */
function serviceOf(raw: string | null | undefined): string {
  if (!raw) return '';
  const i = raw.indexOf('·');
  return i >= 0 ? raw.slice(i + 1).trim() : '';
}

export function CrmMisoTopBar({
  open,
  onClose,
  status,
  bridgeUp,
  busy,
  busyLabel,
  error,
  onOpenMiso,
  onRefresh,
  onStartEmulator,
  onShowPhone,
  onFixResolution,
  onRestartBridge,
  onRebootPhone,
  onInstallLd,
  onRunSetup,
  onOpenInstall,
  onOpenMisoApp,
  downloadUrl,
  chatItems = [],
  onExtractChat,
  extractBusy = false,
  hasMore = false,
  onLoadMore,
  onExtractCurrent,
  onArrange,
  alerts = [],
  onOpenAlert,
  autoSend,
  onAckAlerts,
}: {
  open: boolean;
  onClose: () => void;
  status: MisoBridgeStatus | null;
  bridgeUp: boolean;
  busy: boolean;
  busyLabel?: string | null;
  error: string | null;
  onOpenMiso: () => void;
  onRefresh: () => void;
  onStartEmulator?: () => void;
  onShowPhone?: () => void;
  onFixResolution?: () => void;
  onRestartBridge?: () => void;
  onRebootPhone?: () => void;
  onInstallLd?: () => void;
  onRunSetup?: () => void;
  onOpenInstall?: () => void;
  onOpenMisoApp?: () => void;
  downloadUrl?: string | null;
  chatItems?: MisoChatListItem[];
  onExtractChat?: (chatId: string) => void;
  extractBusy?: boolean;
  hasMore?: boolean;
  onLoadMore?: () => void;
  /** 0.7.0~: LD플레이어에 열린 채팅방에서 정보 가져오기 */
  onExtractCurrent?: () => void;
  /** 0.7.0~: LD플레이어를 CRM 옆에 붙이기 */
  onArrange?: () => void;
  /** 새 채팅·새 메시지 (지금 연 방이 아닌 방) */
  alerts?: MisoChatAlert[];
  /** 0.7.4~: 그 방을 바로 열고 정보 갖고오기까지 */
  onOpenAlert?: (alert: MisoChatAlert) => void;
  /** 새 방 자동 메시지 상태 */
  autoSend?: MisoAutoSendState;
  onAckAlerts?: (chatIds?: string[]) => void;
}) {
  const [guideOpen, setGuideOpen] = useState(false);
  const [chatQuery, setChatQuery] = useState('');
  const automationLong = useLongTrue(Boolean(status?.automationActive), 8000);
  if (!open) return null;

  const listCount = chatItems.length;
  const stage = status?.setupStage;
  const automationActive = Boolean(status?.automationActive);
  const phone = misoPhoneName(status);
  const phoneI = `${phone}${josa(phone, '이', '가')}`;
  const sizeWrong = bridgeUp && status?.resolutionOk === false;
  const note = status?.notes?.find((n) => n.trim()) ?? null;
  const ready = bridgeUp && !sizeWrong && (stage === 'ready' || stage == null);
  const setupStep = misoSetupStep(status, bridgeUp);
  const room = status?.room ?? null;
  /** 새 방은 자동 메시지가 켜져 있으면 위 보라 줄이 맡고, 꺼져 있으면 「바로 열기」로 보인다 */
  const replyAlerts = alerts.filter((a) => a.kind !== 'new_room');
  const roomAlerts = autoSend?.active ? [] : alerts.filter((a) => a.kind === 'new_room');
  const shownAlerts = replyAlerts.length > 0 ? replyAlerts : roomAlerts;
  /** 켜져는 있는데 대답이 없음 · LD플레이어 멈춤 · 화면을 1분 넘게 못 읽음 — 처음 설정 안내보다 먼저 보인다 */
  const unresponsive = !bridgeUp && Boolean(status?.bridgeUnresponsive);
  const frozen = bridgeUp && stage === 'phone_frozen';
  /** 연동 프로그램이 일하는 중에는 방 감시가 쉬므로 못 읽은 것으로 보지 않는다 */
  const stale = bridgeUp && !frozen && !automationActive && Boolean(room?.stale);
  const trouble = unresponsive || frozen || stale;
  const frozenAt = frozen && status?.frozenSince ? shortTime(status.frozenSince) : '';
  const troubleText = unresponsive
    ? '미소 연동 프로그램이 켜져 있지만 대답하지 않습니다. 「연동 프로그램 다시 시작」을 눌러 주세요.'
    : frozen
      ? `${phoneI} 멈췄습니다${frozenAt ? `(${frozenAt}부터)` : ''}. 「${phone} 다시 켜기」를 눌러 주세요.`
      : `${phone} 화면을 1분 넘게 읽지 못했습니다. 잠시 뒤에도 그대로면 「연동 프로그램 다시 시작」을 눌러 주세요.`;
  const setupMode = !trouble && !sizeWrong && setupStep < 5;
  /** 0.7.0~: 목록 대신 LD플레이어에 열린 방 기준으로 쓴다(숨고 창처럼) */
  const roomMode = !trouble && ready && Boolean(room);
  const inRoom = room?.pageMode === 'chat_room';
  const roomText = !room
    ? ''
    : inRoom
      ? `열린 채팅방: ${room.title || '이름 확인 중'}${room.serviceSummary ? ` · ${room.serviceSummary}` : ''}`
      : room.pageMode === 'chat_list'
        ? `${phone}에서 상담할 미소 채팅방을 여세요.`
        : `${phone}에서 미소 「대화하기」를 열어 주세요.`;
  const stageText = trouble
    ? troubleText
    : setupMode
    ? `처음 설정 ${setupStep}/5 — ${MISO_SETUP_STEPS[setupStep - 1].short}`
    : roomMode && !sizeWrong
    ? roomText
    : sizeWrong
    ? (note ?? `${phone} 창 크기를 모바일(900×1600)로 바꿔야 합니다. 「크기 맞추고 다시 켜기」를 누르세요.`)
    : !bridgeUp
    ? 'PC에서 「청소비서 미소 연동」을 켠 뒤 「다시 확인」을 눌러 주세요.'
    : stage === 'no_emulator'
      ? `이 PC에서 ${phone}${josa(phone, '을', '를')} 찾지 못했습니다. ${phone}${josa(phone, '을', '를')} 준비한 뒤 「다시 확인」을 눌러 주세요.`
      : stage === 'emulator_off'
        ? `${phoneI} 꺼져 있습니다.`
        : stage === 'booting'
          ? `${phoneI} 켜지는 중입니다. 끝나면 다음 안내가 나옵니다.`
          : stage === 'locale_pending'
            ? `${phone}${josa(phone, '을', '를')} 한국어로 바꾸는 중`
            : stage === 'warming'
              ? `${phone} 준비 중`
              : stage === 'phone_busy'
                ? `${phoneI} 아직 바빠요, 잠시 뒤 다시 확인`
                : stage === 'adb_stuck'
                  ? `${phone} 연결을 다시 잡는 중입니다. 잠시 기다려 주세요.`
                : stage === 'no_miso'
            ? `${phone}에 미소 앱이 없습니다.`
            : stage === 'miso_logged_out'
              ? '미소 앱에서 로그인한 뒤 「다시 확인」을 눌러 주세요.'
              : listCount > 0
                ? '채팅 목록이 연결되었습니다. 행을 누르면 정보를 가져옵니다.'
                : `${phone}${josa(phone, '과', '와')} 미소가 준비되었습니다. 채팅 목록을 여세요.`;
  const nextLabel = sizeWrong
    ? '크기 맞추고 다시 켜기'
    : stage === 'emulator_off'
      ? `${phone} 켜기`
      : stage === 'no_miso'
        ? '미소 설치 화면 열기'
        : stage === 'miso_logged_out'
          ? '미소 앱 열기'
          : stage === 'no_emulator' ||
          stage === 'booting' ||
          stage === 'locale_pending' ||
          stage === 'warming' ||
          stage === 'phone_busy' ||
          stage === 'adb_stuck' ||
          !bridgeUp
            ? '다시 확인'
            : listCount > 0
              ? '목록 새로고침'
              : '채팅 목록 열기';
  const runNext = () => {
    if (sizeWrong) {
      void onFixResolution?.();
      return;
    }
    if (
      !bridgeUp ||
      stage === 'no_emulator' ||
      stage === 'booting' ||
      stage === 'locale_pending' ||
      stage === 'warming' ||
      stage === 'phone_busy' ||
      stage === 'adb_stuck'
    ) {
      void onRefresh();
      return;
    }
    if (stage === 'emulator_off') {
      void onStartEmulator?.();
      return;
    }
    if (stage === 'no_miso') {
      void onOpenInstall?.();
      return;
    }
    if (stage === 'miso_logged_out') {
      void onOpenMisoApp?.();
      return;
    }
    void onOpenMiso();
  };

  return (
    <div className="shrink-0 border-b border-violet-200/90 bg-gradient-to-r from-violet-50 via-fuchsia-50/40 to-violet-50 shadow-sm">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 px-3 py-2 sm:px-4">
        <div className="flex min-w-0 items-center gap-2">
          <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-violet-600 text-white">
            <CrmIconMiso className="h-4 w-4" />
          </span>
          <span className="text-fluid-xs font-bold text-violet-950">미소 연동</span>
        </div>

        <p className={`min-w-0 flex-1 truncate text-fluid-2xs ${trouble ? 'font-semibold text-rose-700' : 'text-slate-700'}`} title={stageText}>
          {stageText}
        </p>

        <div className="ml-auto flex shrink-0 flex-wrap items-center gap-1.5">
          {trouble ? (
            <button
              type="button"
              onClick={() => (frozen ? onRebootPhone?.() : onRestartBridge?.())}
              disabled={frozen ? !onRebootPhone : !onRestartBridge}
              className="rounded-lg bg-rose-600 px-3 py-1 text-fluid-2xs font-semibold text-white hover:bg-rose-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-400 focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50"
            >
              {frozen ? `${phone} 다시 켜기` : '연동 프로그램 다시 시작'}
            </button>
          ) : null}
          {roomMode && !sizeWrong ? (
            <>
              <button
                type="button"
                disabled={busy || !inRoom || !onExtractCurrent}
                onClick={() => onExtractCurrent?.()}
                title={inRoom ? undefined : '채팅방을 연 뒤 누르세요'}
                className="rounded-lg bg-violet-600 px-3 py-1 text-fluid-2xs font-semibold text-white hover:bg-violet-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400 focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50"
              >
                {busyLabel ? '처리 중…' : '정보 갖고오기'}
              </button>
              {onArrange ? (
                <button
                  type="button"
                  onClick={() => onArrange()}
                  className="rounded-lg border border-violet-200 bg-white px-2.5 py-1 text-fluid-2xs font-semibold text-violet-800 hover:bg-violet-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400 focus-visible:ring-offset-2"
                >
                  화면 나란히
                </button>
              ) : null}
            </>
          ) : null}
          {trouble || setupMode || (roomMode && !sizeWrong) ? null : (
            <>
          {!bridgeUp && downloadUrl ? (
            <a
              href={downloadUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="rounded-lg border border-amber-300 bg-white px-2.5 py-1 text-fluid-2xs font-semibold text-amber-950 hover:bg-amber-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 focus-visible:ring-offset-2"
            >
              설치 파일 받기
            </a>
          ) : null}
          {!bridgeUp ? (
            <button
              type="button"
              onClick={() => void onRefresh()}
              className="rounded-lg border border-amber-300 bg-white px-2.5 py-1 text-fluid-2xs font-semibold text-amber-950 hover:bg-amber-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50"
            >
              다시 확인
            </button>
          ) : (
            <button
              type="button"
              disabled={busy}
              onClick={runNext}
              className="rounded-lg bg-violet-600 px-3 py-1 text-fluid-2xs font-semibold text-white hover:bg-violet-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400 focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50"
            >
              {busy ? '연결 중…' : nextLabel}
            </button>
          )}
          {bridgeUp && onShowPhone && stage !== 'no_emulator' && stage !== 'emulator_off' ? (
            <button
              type="button"
              onClick={() => void onShowPhone()}
              className="rounded-lg border border-violet-200 bg-white px-2.5 py-1 text-fluid-2xs font-semibold text-violet-800 hover:bg-violet-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400 focus-visible:ring-offset-2"
            >
              {phone} 화면
            </button>
          ) : null}
            </>
          )}
          <button
            type="button"
            onClick={() => setGuideOpen(true)}
            className="rounded-lg border border-violet-200 bg-white px-2.5 py-1 text-fluid-2xs font-semibold text-slate-700 hover:bg-violet-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400 focus-visible:ring-offset-2"
          >
            {setupMode ? '전체 안내 보기' : '안내'}
          </button>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-violet-200 bg-white px-2.5 py-1 text-fluid-2xs text-slate-600 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400 focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50"
            aria-label="미소 연동 바 닫기"
          >
            닫기
          </button>
        </div>
      </div>

      {setupMode ? (
        <CrmMisoSetupPanel
          step={setupStep}
          status={status}
          actions={{
            downloadUrl,
            onRefresh,
            onInstallLd,
            onRunSetup,
            onStartPhone: onStartEmulator,
            onOpenInstall,
            onOpenMisoApp,
            onShowPhone,
          }}
        />
      ) : null}
      {guideOpen ? <CrmMisoSetupGuideModal current={setupStep} onClose={() => setGuideOpen(false)} /> : null}
      {bridgeUp && !sizeWrong && !setupMode && note && !automationActive && !busyLabel && !note.includes('동작 중') ? (
        <p className="border-t border-amber-200 bg-amber-50 px-4 py-1.5 text-fluid-2xs font-medium text-amber-900">{note}</p>
      ) : null}
      {roomMode && autoSend?.active && (autoSend.sendingTitle || autoSend.waiting.length > 0) ? (
        <p className="border-t border-violet-200 bg-violet-50 px-4 py-1.5 text-fluid-2xs text-violet-950" role="status">
          {autoSend.sendingTitle
            ? `새 고객 「${autoSend.sendingTitle}」에게 자동 메시지를 보내는 중입니다. ${phone}를 건드리지 마세요.`
            : `새 고객 ${autoSend.waiting.length}명 자동 메시지 대기 중 — ${autoSend.waiting
                .slice(0, 3)
                .map((w) => w.title)
                .join(', ')}${inRoom ? ' (상담을 마치고 목록으로 나오면 보냅니다)' : ''}`}
        </p>
      ) : null}
      {roomMode && shownAlerts.length > 0 ? (
        <div className="flex flex-wrap items-center gap-2 border-t border-rose-200 bg-rose-50 px-4 py-1.5 text-fluid-2xs text-rose-900" role="status">
          <b className="shrink-0">{replyAlerts.length > 0 ? `고객 반응 ${replyAlerts.length}건` : `새 고객 ${shownAlerts.length}명`}</b>
          <ul className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-1">
            {shownAlerts.slice(0, 3).map((a) => (
              <li key={a.alertId ?? a.chatId} className="flex min-w-0 items-center gap-1.5">
                <span className="min-w-0 max-w-[16rem] truncate">
                  {a.title}
                  {a.preview ? ` — ${a.preview}` : ''}
                </span>
                {onOpenAlert && a.alertId ? (
                  <button
                    type="button"
                    disabled={Boolean(busyLabel)}
                    onClick={() => onOpenAlert(a)}
                    className="shrink-0 rounded-md bg-rose-600 px-2 py-0.5 font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
                  >
                    바로 열기
                  </button>
                ) : null}
              </li>
            ))}
          </ul>
          {onAckAlerts ? (
            <button
              type="button"
              onClick={() => onAckAlerts(shownAlerts.map((a) => a.chatId))}
              className="shrink-0 rounded-lg border border-rose-200 bg-white px-2 py-0.5 font-semibold text-rose-800 hover:bg-rose-100"
            >
              확인
            </button>
          ) : null}
        </div>
      ) : null}
      {automationLong ? (
        <p className="border-t border-amber-200 bg-amber-50 px-4 py-1.5 text-fluid-2xs font-medium text-amber-900">
          연동 프로그램이 동작 중입니다. {phone} 화면을 건드리지 말고 끝날 때까지 기다려 주세요.
        </p>
      ) : null}
      {busyLabel ? (
        <p className="flex items-center gap-2 border-t border-amber-200 bg-amber-50 px-4 py-2 text-fluid-2xs font-medium text-amber-900">
          <span className="inline-block h-3 w-3 animate-spin rounded-full border-2 border-amber-600 border-t-transparent" aria-hidden />
          {busyLabel} {phone}·미소 앱을 건드리지 마세요.
        </p>
      ) : null}
      {ready && !roomMode && listCount > 0 ? (
        <div className="border-t border-violet-100/80 bg-white/80 px-4 py-2">
          <div className="mb-1.5 flex flex-wrap items-center gap-2">
            <p className="text-fluid-2xs font-semibold text-violet-900">
              미소 채팅 {listCount}건 — 행을 누르면 정보 가져오기
            </p>
            <input
              type="search"
              value={chatQuery}
              onChange={(e) => setChatQuery(e.target.value)}
              placeholder="이름·서비스·날짜 찾기"
              aria-label="미소 채팅 찾기"
              className="ml-auto h-7 w-56 rounded-lg border border-violet-200 bg-white px-2 text-fluid-2xs outline-none focus-visible:ring-2 focus-visible:ring-violet-400"
            />
          </div>
          {(() => {
            const q = chatQuery.trim();
            const shown = q
              ? chatItems.filter((it) => [it.title, it.preview, it.statusLabel, it.rawStatusText, it.updatedAtLabel].some((v) => v && v.includes(q)))
              : chatItems;
            return (
              <ul className="max-h-48 divide-y divide-violet-50 overflow-y-auto text-fluid-2xs text-slate-700">
                {shown.length === 0 ? (
                  <li className="py-2 text-slate-500">찾는 채팅이 없습니다. 「더 불러오기」로 아래 대화까지 읽어 보세요.</li>
                ) : (
                  shown.map((item) => (
                    <li key={item.chatId}>
                      <button
                        type="button"
                        disabled={extractBusy || !onExtractChat}
                        onClick={() => onExtractChat?.(item.chatId)}
                        className="flex w-full min-w-0 items-center gap-2 rounded-lg px-1 py-1 text-left hover:bg-violet-50 disabled:opacity-50"
                        title={item.preview ?? undefined}
                      >
                        <span className="shrink-0 font-semibold text-slate-900">{item.title}</span>
                        {item.statusLabel ? <span className="shrink-0 text-violet-700">{item.statusLabel}</span> : null}
                        {serviceOf(item.rawStatusText) ? (
                          <span className="shrink-0 text-slate-600">{serviceOf(item.rawStatusText)}</span>
                        ) : null}
                        {item.preview ? <span className="min-w-0 truncate text-slate-500">{item.preview}</span> : null}
                        {item.updatedAtLabel ? <span className="ml-auto shrink-0 tabular-nums text-slate-400">{item.updatedAtLabel}</span> : null}
                      </button>
                    </li>
                  ))
                )}
              </ul>
            );
          })()}
          {hasMore && onLoadMore ? (
            <div className="mt-1.5 flex items-center gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => onLoadMore()}
                className="rounded-lg border border-violet-200 bg-white px-2.5 py-1 text-fluid-2xs font-semibold text-violet-800 hover:bg-violet-50 disabled:pointer-events-none disabled:opacity-50"
              >
                {busy ? '불러오는 중…' : '더 불러오기 (30건 더)'}
              </button>
              <span className="text-fluid-2xs text-slate-500">미소 목록을 아래로 내려 가며 읽습니다. 건수가 많을수록 오래 걸립니다.</span>
            </div>
          ) : null}
        </div>
      ) : null}
      {error ? (
        <p className="border-t border-rose-100 bg-rose-50 px-4 py-1.5 text-fluid-2xs text-rose-700">{error}</p>
      ) : null}
    </div>
  );
}

function shortTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}
