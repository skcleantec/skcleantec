/**
 * 미소 메시지 서랍 — 숨고 메시지 서랍과 같은 사용법(문구 단추 한 번 = 글·사진 차례로 전송, 아래 직접 보내기).
 * 미소 전용 저장 문구(브랜드별)를 쓰고, 숨고 서랍 코드와는 따로 둔다.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { MisoBridgeStatus, MisoSendStep } from '@shared/misoBridge';
import type { MisoMessageStep } from '@shared/misoMessagePresets';
import {
  fetchMisoMessagePresets,
  markMisoPresetUsed,
  misoPresetToSendSteps,
  type MisoMessagePresetDto,
} from '../../../api/telecrmMisoMessagePresets';
import { getToken } from '../../../stores/auth';
import { CrmSlideDrawer } from '../layout/CrmSlideDrawer';

type PresetView = 'personal' | 'shared' | 'work';

const VIEW_KEY = 'crm.misoDrawer.presetView';

function readView(): PresetView {
  try {
    const raw = localStorage.getItem(VIEW_KEY);
    if (raw === 'personal' || raw === 'shared' || raw === 'work') return raw;
  } catch {
    /* 저장소를 못 쓰면 기본값 */
  }
  return 'work';
}

function sortForWork(rows: MisoMessagePresetDto[]): MisoMessagePresetDto[] {
  return [...rows].sort((a, b) => {
    const ap = a.ownerScope === 'personal' ? 0 : 1;
    const bp = b.ownerScope === 'personal' ? 0 : 1;
    if (ap !== bp) return ap - bp;
    if (a.sortOrder !== b.sortOrder) return a.sortOrder - b.sortOrder;
    return a.label.localeCompare(b.label, 'ko');
  });
}

function PresetPreview({ steps }: { steps: MisoMessageStep[] }) {
  if (steps.length === 0) return <span className="text-fluid-2xs text-slate-400">내용 없음</span>;
  const firstText = steps.find((s) => s.type === 'text');
  const urls = steps.flatMap((s) => (s.type === 'images' ? s.urls : []));
  const texts = steps.filter((s) => s.type === 'text').length;
  return (
    <div className="min-w-0 space-y-1">
      {firstText ? (
        <p className="line-clamp-2 text-fluid-2xs leading-snug text-slate-600" title={firstText.text}>
          {firstText.text}
        </p>
      ) : (
        <p className="text-fluid-2xs text-slate-400">글 없음</p>
      )}
      <div className="flex flex-wrap items-center gap-1.5">
        {urls.length > 0 ? (
          <div className="flex items-center gap-0.5">
            {urls.slice(0, 3).map((url) => (
              <img key={url} src={url} alt="" className="h-6 w-6 shrink-0 rounded-lg border border-slate-200 object-cover" />
            ))}
            {urls.length > 3 ? <span className="text-[9px] tabular-nums text-slate-400">+{urls.length - 3}</span> : null}
          </div>
        ) : null}
        <span className="text-[9px] tabular-nums text-slate-400">
          {[texts ? `글 ${texts}` : '', urls.length ? `사진 ${urls.length}` : ''].filter(Boolean).join(' · ')}
          {steps.length > 1 ? ` · ${steps.length}단계` : ''}
        </span>
      </div>
    </div>
  );
}

const VIEW_LABELS: { id: PresetView; label: string }[] = [
  { id: 'personal', label: '내 문구' },
  { id: 'shared', label: '업체 공통' },
  { id: 'work', label: '모두 보기' },
];

export function CrmMisoDrawer({
  open,
  onClose,
  busy,
  bridgeStatus,
  onSend,
  onSendSteps,
  operatingCompanyId,
  onOpenSettings,
  viaWeb = false,
}: {
  open: boolean;
  onClose: () => void;
  busy?: boolean;
  bridgeStatus?: MisoBridgeStatus | null;
  onSend: (message: string) => Promise<boolean>;
  /** 0.7.0~: 저장 문구(글·사진 여러 개)를 차례로 보내기 */
  onSendSteps?: (steps: MisoSendStep[]) => Promise<boolean>;
  /** 지금 작업 브랜드 — 미소 저장 문구는 브랜드별이다 */
  operatingCompanyId?: string | null;
  /** 설정 › 미소 메시지 열기(문구 만들기·고치기) */
  onOpenSettings?: () => void;
  /** 미소 웹(크롬 확장) 모드 — 안내 문구만 바뀐다 */
  viaWeb?: boolean;
}) {
  const [message, setMessage] = useState('');
  const [sending, setSending] = useState(false);
  const [presetBusyId, setPresetBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [presets, setPresets] = useState<MisoMessagePresetDto[]>([]);
  const [loading, setLoading] = useState(false);
  const [view, setView] = useState<PresetView>(() => readView());

  const room = bridgeStatus?.room ?? null;
  const roomKnown = Boolean(room);
  const inRoom = room?.pageMode === 'chat_room';
  const target = inRoom
    ? `보낼 방: ${room?.title || '이름 확인 중'}${room?.serviceSummary ? ` · ${room.serviceSummary}` : ''}`
    : roomKnown
      ? viaWeb
        ? '오른쪽 미소 창에서 보낼 고객의 채팅방을 먼저 여세요.'
        : 'LD플레이어에서 보낼 미소 채팅방을 먼저 여세요.'
      : bridgeStatus?.currentChatTitle?.trim() || '채팅방을 연 뒤 보내세요.';
  const sendDisabled = Boolean(busy) || sending || presetBusyId != null || (roomKnown && !inRoom);

  const shown = useMemo(() => {
    const rows = presets.filter((p) => p.isActive && p.steps.length > 0);
    if (view === 'work') return sortForWork(rows);
    return [...rows].sort((a, b) => a.sortOrder - b.sortOrder || a.label.localeCompare(b.label, 'ko'));
  }, [presets, view]);

  const changeView = (next: PresetView) => {
    setView(next);
    try {
      localStorage.setItem(VIEW_KEY, next);
    } catch {
      /* 저장 못 해도 화면은 바뀐다 */
    }
  };

  const load = useCallback(async () => {
    const token = getToken();
    if (!open || !token || !operatingCompanyId) return;
    setLoading(true);
    try {
      setPresets(await fetchMisoMessagePresets(token, operatingCompanyId, { scope: view }));
    } catch (e) {
      setPresets([]);
      setError(e instanceof Error ? e.message : '미소 문구를 불러오지 못했습니다.');
    } finally {
      setLoading(false);
    }
  }, [open, operatingCompanyId, view]);

  useEffect(() => {
    void load();
  }, [load]);

  const sendPreset = async (preset: MisoMessagePresetDto) => {
    if (!onSendSteps) return;
    const steps = misoPresetToSendSteps(preset.steps);
    if (steps.length === 0) {
      setError('이 문구에는 보낼 내용이 없습니다.');
      return;
    }
    setPresetBusyId(preset.id);
    setError(null);
    try {
      const ok = await onSendSteps(steps);
      if (ok) {
        const token = getToken();
        if (token && operatingCompanyId) void markMisoPresetUsed(token, operatingCompanyId, preset.id).catch(() => undefined);
        onClose();
      }
    } finally {
      setPresetBusyId(null);
    }
  };

  const sendDirect = async () => {
    const body = message.trim();
    if (!body) return;
    setSending(true);
    setError(null);
    try {
      if (await onSend(body)) {
        setMessage('');
        onClose();
      }
    } finally {
      setSending(false);
    }
  };

  return (
    <CrmSlideDrawer
      open={open}
      onClose={onClose}
      title="미소 메시지"
      subtitle={viaWeb ? '미소 창(크롬)에 열린 채팅방으로 보냅니다.' : 'LD플레이어에 열린 미소 채팅방으로 보냅니다.'}
      widthClass="w-[min(500px,calc(94vw-3rem))]"
      bodyLayout="split"
      dockAfterToolNav
    >
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
        <p
          className={`mb-2 shrink-0 rounded-lg border px-2.5 py-1.5 text-fluid-2xs ${
            roomKnown && !inRoom ? 'border-amber-200 bg-amber-50 text-amber-900' : 'border-violet-100 bg-violet-50/80 text-violet-900'
          }`}
        >
          {target}
        </p>
        {error ? (
          <p className="mb-2 shrink-0 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-fluid-2xs text-rose-700">{error}</p>
        ) : null}

        {onSendSteps ? (
          <section className="min-h-0 flex-1 space-y-2 overflow-y-auto overscroll-contain pr-0.5">
            <div className="space-y-2 border-b border-slate-100 pb-2">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <p className="text-fluid-2xs font-semibold text-slate-800">미소 문구</p>
                  <p className="text-fluid-2xs text-slate-500">단추를 누르면 글·사진을 차례로 보냅니다.</p>
                </div>
                {onOpenSettings ? (
                  <button
                    type="button"
                    onClick={onOpenSettings}
                    className="shrink-0 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-fluid-2xs font-medium text-slate-600 hover:bg-slate-50"
                  >
                    편집
                  </button>
                ) : null}
              </div>
              <div className="flex w-full flex-wrap gap-1 rounded-lg bg-slate-100 p-0.5" role="tablist">
                {VIEW_LABELS.map((v) => (
                  <button
                    key={v.id}
                    type="button"
                    role="tab"
                    aria-selected={view === v.id}
                    onClick={() => changeView(v.id)}
                    className={`flex-1 rounded-md px-2 py-1 text-fluid-2xs font-semibold transition ${
                      view === v.id ? 'bg-white text-violet-800 shadow-sm' : 'text-slate-500 hover:text-slate-700'
                    }`}
                  >
                    {v.label}
                  </button>
                ))}
              </div>
            </div>

            {loading ? (
              <p className="py-4 text-center text-fluid-2xs text-slate-400">문구 불러오는 중…</p>
            ) : shown.length > 0 ? (
              <ul className="space-y-2">
                {shown.map((preset) => {
                  const isBusy = presetBusyId === preset.id;
                  return (
                    <li
                      key={preset.id}
                      className={`flex items-stretch gap-1.5 rounded-xl border p-1.5 transition-colors ${
                        isBusy ? 'border-violet-300 bg-violet-50/60 shadow-sm' : 'border-slate-200/90 bg-slate-50/40 hover:border-slate-300 hover:bg-white'
                      }`}
                    >
                      <button
                        type="button"
                        disabled={sendDisabled}
                        onClick={() => void sendPreset(preset)}
                        title={preset.label}
                        className={`flex w-[72px] shrink-0 flex-col items-center justify-center rounded-lg border border-violet-200/90 bg-white px-1 py-2 text-center text-fluid-2xs font-semibold leading-tight text-violet-900 transition hover:border-violet-400 hover:bg-violet-50 disabled:opacity-40 ${
                          isBusy ? 'animate-pulse border-violet-400 bg-violet-100' : ''
                        }`}
                      >
                        {preset.ownerScope === 'shared' ? (
                          <span className="mb-0.5 rounded-lg bg-slate-200/80 px-1 text-[8px] font-medium text-slate-600">공통</span>
                        ) : null}
                        <span className="line-clamp-3 break-all">{isBusy ? '전송…' : preset.label}</span>
                      </button>
                      <div className="min-w-0 flex-1 rounded-lg border border-slate-100 bg-white px-2 py-1.5">
                        <PresetPreview steps={preset.steps} />
                      </div>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/80 px-3 py-4 text-center">
                <p className="text-fluid-2xs text-slate-600">
                  {!operatingCompanyId
                    ? '위쪽에서 작업 브랜드를 고르면 그 브랜드의 미소 문구가 보입니다.'
                    : view === 'personal'
                      ? '내 미소 문구가 없습니다.'
                      : view === 'shared'
                        ? '업체 공통 미소 문구가 없습니다.'
                        : '미소 문구가 없습니다.'}
                </p>
                {onOpenSettings ? (
                  <button
                    type="button"
                    onClick={onOpenSettings}
                    className="mt-2 rounded-lg bg-slate-800 px-3 py-1.5 text-fluid-2xs font-semibold text-white hover:bg-slate-700"
                  >
                    문구 추가 (글·사진)
                  </button>
                ) : null}
              </div>
            )}
          </section>
        ) : (
          <div className="flex-1" />
        )}

        <section className="z-10 mt-2 shrink-0 rounded-2xl border border-violet-200/90 bg-gradient-to-b from-violet-50/80 to-white p-3 shadow-sm ring-1 ring-white/80">
          <div className="mb-2 flex items-center justify-between gap-2">
            <p className="text-fluid-2xs font-semibold text-violet-950">직접 보내기</p>
            <span className="text-fluid-2xs text-violet-700/80">열린 채팅방으로</span>
          </div>
          <textarea
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            rows={3}
            placeholder="채팅방에 보낼 내용을 입력하세요"
            disabled={Boolean(busy) || sending}
            className="min-h-[72px] w-full resize-y rounded-xl border border-violet-200/80 bg-white px-3 py-2 text-fluid-sm text-slate-800 shadow-inner placeholder:text-slate-400 focus:border-violet-400 focus:outline-none focus:ring-2 focus:ring-violet-200/60 disabled:opacity-50"
            onKeyDown={(e) => {
              if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && message.trim()) {
                e.preventDefault();
                void sendDirect();
              }
            }}
          />
          <div className="mt-2 flex items-center justify-between gap-2">
            <span className="text-fluid-2xs text-slate-400">Ctrl+Enter로 전송</span>
            <button
              type="button"
              disabled={sendDisabled || !message.trim()}
              onClick={() => void sendDirect()}
              className="rounded-lg bg-violet-600 px-4 py-1.5 text-fluid-2xs font-semibold text-white shadow-sm transition hover:bg-violet-700 disabled:opacity-40"
            >
              {sending ? '전송 중…' : '메시지 보내기'}
            </button>
          </div>
        </section>
      </div>
    </CrmSlideDrawer>
  );
}
