import { emitCrmWorkAction } from '../../../hooks/useCrmWorkTracker';
import { applyPlaceholdersToSoomgoSteps, type TelecrmSoomgoMessageFieldCtx } from '@shared/telecrmSoomgoFollowupAuto';
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { SoomgoBridgeStatus } from '@shared/soomgoBridge';
import type { SoomgoMessagePresetDto, SoomgoMessageStep } from '@shared/soomgoMessagePresets';
import { CrmSlideDrawer } from '../layout/CrmSlideDrawer';
import { confirmDialog } from '../../ui/Toast';
import { matchSoomgoChatRoom, resolveSoomgoSendStatus, withSoomgoRoomNickname } from '../../../utils/soomgoBridgeSendGuard';
import { getToken } from '../../../stores/auth';
import {
  isSoomgoBridgeSequenceSupported,
  sendSoomgoBridgeMessage,
  sendSoomgoBridgeSequence,
  SOOMGO_BRIDGE_SEQUENCE_OUTDATED_MESSAGE,
} from '../../../api/soomgoBridge';
import { fetchTelecrmSoomgoMessagePresets } from '../../../api/telecrmSoomgoMessagePresets';
import { CrmSegment, CrmSegmentItem } from '../crmUi';
import {
  applyPresetSortOrder,
  persistPresetSortOrder,
  PresetDragReorderList,
  reorderPresetToSlot,
  SoomgoPresetDragHandle,
} from './soomgoPresetReorder';

export type SoomgoDrawerPresetView = 'personal' | 'shared' | 'work';

const SOOMGO_DRAWER_PRESET_VIEW_KEY = 'crm.soomgoDrawer.presetView';

function readSoomgoDrawerPresetView(): SoomgoDrawerPresetView {
  try {
    const raw = localStorage.getItem(SOOMGO_DRAWER_PRESET_VIEW_KEY);
    if (raw === 'personal' || raw === 'shared' || raw === 'work') return raw;
  } catch {
    /* ignore */
  }
  return 'work';
}

function sortPresetsForWork(presets: SoomgoMessagePresetDto[]): SoomgoMessagePresetDto[] {
  return [...presets].sort((a, b) => {
    const aPersonal = a.ownerScope === 'personal' ? 0 : 1;
    const bPersonal = b.ownerScope === 'personal' ? 0 : 1;
    if (aPersonal !== bPersonal) return aPersonal - bPersonal;
    if (a.sortOrder !== b.sortOrder) return a.sortOrder - b.sortOrder;
    return a.label.localeCompare(b.label, 'ko');
  });
}

function presetStepCount(steps: SoomgoMessageStep[]): { texts: number; images: number } {
  let texts = 0;
  let images = 0;
  for (const s of steps) {
    if (s.type === 'text') texts += 1;
    else images += s.urls.length;
  }
  return { texts, images };
}

function PresetPreview({ steps }: { steps: SoomgoMessageStep[] }) {
  if (steps.length === 0) {
    return <span className="text-fluid-2xs text-slate-400">내용 없음</span>;
  }

  const firstText = steps.find((s) => s.type === 'text');
  const imageSteps = steps.filter((s) => s.type === 'images');
  const thumbUrls = imageSteps.flatMap((s) => s.urls).slice(0, 3);
  const totalImages = imageSteps.reduce((n, s) => n + s.urls.length, 0);
  const { texts, images } = presetStepCount(steps);

  return (
    <div className="min-w-0 space-y-1">
      {firstText ? (
        <p className="line-clamp-2 text-fluid-2xs leading-snug text-slate-600" title={firstText.text}>
          {firstText.text}
        </p>
      ) : (
        <p className="text-fluid-2xs text-slate-400">텍스트 없음</p>
      )}
      <div className="flex flex-wrap items-center gap-1.5">
        {thumbUrls.length > 0 ? (
          <div className="flex items-center gap-0.5">
            {thumbUrls.map((url) => (
              <img
                key={url}
                src={url}
                alt=""
                className="h-6 w-6 shrink-0 rounded-lg border border-slate-200 object-cover"
              />
            ))}
            {totalImages > thumbUrls.length ? (
              <span className="text-[9px] tabular-nums text-slate-400">+{totalImages - thumbUrls.length}</span>
            ) : null}
          </div>
        ) : null}
        <span className="text-[9px] tabular-nums text-slate-400">
          {texts > 0 ? `문구 ${texts}` : null}
          {texts > 0 && images > 0 ? ' · ' : null}
          {images > 0 ? `이미지 ${images}` : null}
          {steps.length > 1 ? ` · ${steps.length}단계` : null}
        </span>
      </div>
    </div>
  );
}

export function CrmSoomgoDrawer({
  open,
  onClose,
  busy,
  bridgeStatus,
  onDispatchNotice,
  onOpenPresetSettings,
  messageFieldCtx,
  getExpectedChatId,
}: {
  open: boolean;
  onClose: () => void;
  busy?: boolean;
  bridgeStatus?: SoomgoBridgeStatus | null;
  onDispatchNotice?: (message: string) => void;
  onOpenPresetSettings?: () => void;
  /** 단추 문구의 {고객명}·{닉네임}·{마케터명}·{평수}·{예상가} 를 지금 고객 값으로 바꿈 */
  messageFieldCtx?: TelecrmSoomgoMessageFieldCtx;
  /** 접수란 고객을 숨고에서 불러온 채팅방 — 다른 고객 방에 이 고객 이름이 든 문구가 가지 않게 확인 */
  getExpectedChatId?: () => string | null;
}) {
  const token = getToken();
  const [message, setMessage] = useState('');
  const [sending, setSending] = useState(false);
  const [presetBusyId, setPresetBusyId] = useState<string | null>(null);
  const [hoverPresetId, setHoverPresetId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [presets, setPresets] = useState<SoomgoMessagePresetDto[]>([]);
  const [presetsLoading, setPresetsLoading] = useState(false);
  const [reorderBusy, setReorderBusy] = useState(false);
  const [presetView, setPresetView] = useState<SoomgoDrawerPresetView>(() => readSoomgoDrawerPresetView());

  const sequenceSupported = isSoomgoBridgeSequenceSupported(bridgeStatus);
  const sendDisabled = busy || sending || presetBusyId != null || reorderBusy;

  const activePresets = useMemo(() => {
    const rows = presets.filter((p) => p.isActive && p.steps.length > 0);
    if (presetView === 'work') return sortPresetsForWork(rows);
    return [...rows].sort((a, b) => a.sortOrder - b.sortOrder || a.label.localeCompare(b.label, 'ko'));
  }, [presets, presetView]);

  const notify = (msg: string) => onDispatchNotice?.(msg);

  const handlePresetViewChange = useCallback((next: SoomgoDrawerPresetView) => {
    setPresetView(next);
    try {
      localStorage.setItem(SOOMGO_DRAWER_PRESET_VIEW_KEY, next);
    } catch {
      /* ignore */
    }
  }, []);

  const loadPresets = useCallback(async () => {
    if (!token || !open) return;
    setPresetsLoading(true);
    try {
      const res = await fetchTelecrmSoomgoMessagePresets(token, { scope: presetView });
      setPresets(res.presets);
    } catch {
      setPresets([]);
    } finally {
      setPresetsLoading(false);
    }
  }, [token, open, presetView]);

  useEffect(() => {
    if (open) void loadPresets();
  }, [open, loadPresets]);

  const handleSend = async () => {
    const body = message.trim();
    if (!body) {
      notify('보낼 메시지를 입력해 주세요.');
      return;
    }
    setSending(true);
    setError(null);
    try {
      await sendSoomgoBridgeMessage(body);
      emitCrmWorkAction({ kind: 'soomgo' });
      setMessage('');
      notify('숨고 채팅방에 메시지를 보냈습니다.');
      onClose();
    } catch (e) {
      const msg = e instanceof Error ? e.message : '메시지 전송에 실패했습니다.';
      setError(msg);
      notify(msg);
    } finally {
      setSending(false);
    }
  };

  const handlePresetReorder = useCallback(
    async (dragId: string, slotIndex: number) => {
      if (!token) return;
      const dragged = activePresets.find((p) => p.id === dragId);
      if (!dragged || dragged.ownerScope !== 'personal') return;

      const next = reorderPresetToSlot(activePresets, dragId, slotIndex);
      const unchanged =
        next.length === activePresets.length && next.every((p, i) => p.id === activePresets[i]?.id);
      if (unchanged) return;

      const personalOrdered = next.filter((p) => p.ownerScope === 'personal');
      setPresets((prev) => applyPresetSortOrder(prev, personalOrdered));
      setReorderBusy(true);
      setError(null);
      try {
        await persistPresetSortOrder(token, personalOrdered);
        notify('내 프리셋 순서를 저장했습니다.');
      } catch (e) {
        const msg = e instanceof Error ? e.message : '순서 저장에 실패했습니다.';
        setError(msg);
        notify(msg);
        await loadPresets();
      } finally {
        setReorderBusy(false);
      }
    },
    [token, activePresets, notify, loadPresets],
  );

  const handlePreset = async (preset: SoomgoMessagePresetDto) => {
    if (!sequenceSupported) {
      const msg = SOOMGO_BRIDGE_SEQUENCE_OUTDATED_MESSAGE;
      setError(msg);
      notify(msg);
      return;
    }
    setPresetBusyId(preset.id);
    setError(null);
    try {
      // 접수란 고객과 숨고 창 방이 다르면 한 번 묻는다(문구 속 {고객명}이 다른 고객에게 가지 않게)
      const names = [messageFieldCtx?.nickname, messageFieldCtx?.customerName].filter((v) => v?.trim());
      const expectedChatId = getExpectedChatId?.() ?? null;
      if (names.length > 0 || expectedChatId) {
        const status = await withSoomgoRoomNickname(await resolveSoomgoSendStatus(bridgeStatus));
        const match = matchSoomgoChatRoom(status, { chatId: expectedChatId, names });
        if (match === 'different' || match === 'uncertain') {
          const ok = await confirmDialog({
            title: '숨고 창의 채팅방이 접수란 고객과 달라요',
            body: `지금 열린 채팅방: ${status.nickname?.trim() || '확인 못 함'} · 접수란 고객: ${names[0] ?? '—'}. 그래도 이 방에 보낼까요?`,
            confirmLabel: '그래도 보내기',
          });
          if (!ok) return;
        }
      }
      await sendSoomgoBridgeSequence(applyPlaceholdersToSoomgoSteps(preset.steps, messageFieldCtx ?? {}), bridgeStatus);
      emitCrmWorkAction({ kind: 'soomgo' });
      notify(`「${preset.label}」 프리셋을 전송했습니다.`);
      onClose();
    } catch (e) {
      const msg = e instanceof Error ? e.message : '프리셋 전송에 실패했습니다.';
      setError(msg);
      notify(msg);
    } finally {
      setPresetBusyId(null);
    }
  };

  return (
    <CrmSlideDrawer
      open={open}
      onClose={onClose}
      title="숨고 메시지"
      subtitle="Chrome 숨고 채팅방에 전송합니다."
      widthClass="w-[min(500px,calc(94vw-3rem))]"
      bodyLayout="split"
      dockAfterToolNav
    >
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
        {error ? (
          <p className="mb-2 shrink-0 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-fluid-2xs text-rose-700">
            {error}
          </p>
        ) : null}

        {/* 프리셋 — 이 영역만 스크롤 (하단 직접 보내기는 항상 노출) */}
        <section className="min-h-0 flex-1 space-y-2 overflow-y-auto overscroll-contain pr-0.5">
          <div className="space-y-2 border-b border-slate-100 pb-2">
            <div className="flex items-center justify-between gap-2">
              <div>
                <p className="text-fluid-2xs font-semibold text-slate-800">프리셋</p>
                <p className="text-fluid-2xs text-slate-500">⋮⋮ 드래그로 내 프리셋 순서 변경</p>
              </div>
              {onOpenPresetSettings ? (
                <button
                  type="button"
                  onClick={onOpenPresetSettings}
                  className="shrink-0 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-fluid-2xs font-medium text-slate-600 hover:bg-slate-50"
                >
                  편집
                </button>
              ) : null}
            </div>
            <CrmSegment className="w-full flex flex-wrap">
              <CrmSegmentItem
                accent="soomgo"
                compact
                active={presetView === 'personal'}
                onClick={() => handlePresetViewChange('personal')}
              >
                내 프리셋
              </CrmSegmentItem>
              <CrmSegmentItem
                accent="soomgo"
                compact
                active={presetView === 'shared'}
                onClick={() => handlePresetViewChange('shared')}
              >
                업체 공통
              </CrmSegmentItem>
              <CrmSegmentItem
                accent="soomgo"
                compact
                active={presetView === 'work'}
                onClick={() => handlePresetViewChange('work')}
              >
                모두 보기
              </CrmSegmentItem>
            </CrmSegment>
          </div>

          {presetsLoading ? (
            <p className="py-4 text-center text-fluid-2xs text-slate-400">프리셋 불러오는 중…</p>
          ) : activePresets.length > 0 ? (
            <PresetDragReorderList
              className="space-y-2"
              items={activePresets}
              disabled={sendDisabled || presetView === 'shared'}
              onReorder={(dragId, slotIndex) => void handlePresetReorder(dragId, slotIndex)}
              renderItem={(preset, _index, { dragHandleProps }) => {
                const isBusy = presetBusyId === preset.id;
                const isHover = hoverPresetId === preset.id;
                const isShared = preset.ownerScope === 'shared';
                return (
                  <div
                    className={[
                      'flex items-stretch gap-1.5 rounded-xl border p-1.5 transition-colors',
                      isHover || isBusy
                        ? 'border-sky-300 bg-sky-50/60 shadow-sm'
                        : 'border-slate-200/90 bg-slate-50/40 hover:border-slate-300 hover:bg-white',
                    ].join(' ')}
                    onMouseEnter={() => setHoverPresetId(preset.id)}
                    onMouseLeave={() => setHoverPresetId(null)}
                  >
                    <SoomgoPresetDragHandle
                      presetId={preset.id}
                      label={preset.label}
                      disabled={sendDisabled || isShared}
                      onDragStart={dragHandleProps.onDragStart}
                      onDragEnd={dragHandleProps.onDragEnd}
                    />
                    <button
                      type="button"
                      disabled={sendDisabled}
                      onClick={() => void handlePreset(preset)}
                      className={[
                        'flex w-[72px] shrink-0 flex-col items-center justify-center rounded-lg px-1 py-2 text-center transition',
                        'border border-sky-200/90 bg-white text-fluid-2xs font-semibold leading-tight text-sky-900',
                        'hover:border-sky-400 hover:bg-sky-50 disabled:opacity-40',
                        isBusy ? 'animate-pulse border-sky-400 bg-sky-100' : '',
                      ].join(' ')}
                      title={preset.label}
                    >
                      {isShared ? (
                        <span className="mb-0.5 rounded-lg bg-slate-200/80 px-1 text-[8px] font-medium text-slate-600">
                          공통
                        </span>
                      ) : null}
                      <span className="line-clamp-3 break-all">{isBusy ? '전송…' : preset.label}</span>
                    </button>
                    <div className="min-w-0 flex-1 rounded-lg border border-slate-100 bg-white px-2 py-1.5">
                      <PresetPreview steps={preset.steps} />
                    </div>
                  </div>
                );
              }}
            />
          ) : (
            <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/80 px-3 py-4 text-center">
              <p className="text-fluid-2xs text-slate-600">
                {presetView === 'personal'
                  ? '내 프리셋이 없습니다.'
                  : presetView === 'shared'
                    ? '업체 공통 프리셋이 없습니다.'
                    : '표시할 프리셋이 없습니다.'}
              </p>
              {onOpenPresetSettings ? (
                <button
                  type="button"
                  onClick={onOpenPresetSettings}
                  className="mt-2 rounded-lg bg-slate-800 px-3 py-1.5 text-fluid-2xs font-semibold text-white hover:bg-slate-700"
                >
                  프리셋 추가
                </button>
              ) : (
                <p className="mt-1 text-fluid-2xs text-slate-500">설정 → 숨고 프리셋에서 추가해 주세요.</p>
              )}
            </div>
          )}

          {!sequenceSupported && activePresets.length > 0 ? (
            <p className="rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-fluid-2xs text-amber-900">
              프리셋(이미지·순차 전송)은 숨고 연동 v2.1.0 이상이 필요합니다. 위 「직접 보내기」는 사용할 수 있습니다.
            </p>
          ) : null}
        </section>

        {/* 직접 입력 — 하단 고정 (프리셋 스크롤과 분리) */}
        <section className="z-10 mt-2 shrink-0 rounded-2xl border border-sky-200/90 bg-gradient-to-b from-sky-50/80 to-white p-3 shadow-sm ring-1 ring-white/80">
          <div className="mb-2 flex items-center justify-between gap-2">
            <p className="text-fluid-2xs font-semibold text-sky-950">직접 보내기</p>
            <span className="text-fluid-2xs text-sky-700/80">채팅방 연결 후 전송</span>
          </div>
          <textarea
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            rows={3}
            placeholder="채팅방에 보낼 내용을 입력하세요"
            className="min-h-[72px] w-full resize-y rounded-xl border border-sky-200/80 bg-white px-3 py-2 text-fluid-sm text-slate-800 shadow-inner placeholder:text-slate-400 focus:border-sky-400 focus:outline-none focus:ring-2 focus:ring-sky-200/60"
            onKeyDown={(e) => {
              if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && message.trim()) {
                e.preventDefault();
                void handleSend();
              }
            }}
          />
          <div className="mt-2 flex items-center justify-between gap-2">
            <span className="text-fluid-2xs text-slate-400">Ctrl+Enter로 전송</span>
            <button
              type="button"
              disabled={sendDisabled || !message.trim()}
              onClick={() => void handleSend()}
              className="rounded-lg bg-sky-600 px-4 py-1.5 text-fluid-2xs font-semibold text-white shadow-sm transition hover:bg-sky-700 disabled:opacity-40"
            >
              {sending ? '전송 중…' : '메시지 보내기'}
            </button>
          </div>
        </section>
      </div>
    </CrmSlideDrawer>
  );
}
