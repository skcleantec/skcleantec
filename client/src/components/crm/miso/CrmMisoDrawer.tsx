import { useEffect, useMemo, useState } from 'react';
import type { MisoBridgeStatus, MisoSendStep } from '@shared/misoBridge';
import {
  fetchMisoMessagePresets,
  markMisoPresetUsed,
  misoPresetToSendSteps,
  type MisoMessagePresetDto,
} from '../../../api/telecrmMisoMessagePresets';
import { getToken } from '../../../stores/auth';
import { CrmSlideDrawer } from '../layout/CrmSlideDrawer';

/** 미소 저장 문구(숨고와 따로)를 보내기 순서로 바꾼다 — 사진 묶음은 한 장씩 */
function presetToMisoSteps(p: MisoMessagePresetDto): MisoSendStep[] {
  return misoPresetToSendSteps(p.steps);
}

function presetSummary(steps: MisoSendStep[]): string {
  const t = steps.filter((s) => s.type === 'text').length;
  const i = steps.length - t;
  return [t ? `글 ${t}` : '', i ? `사진 ${i}` : ''].filter(Boolean).join(' · ');
}

export function CrmMisoDrawer({
  open,
  onClose,
  busy,
  bridgeStatus,
  onSend,
  onSendSteps,
  operatingCompanyId,
  onOpenSettings,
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
  /** 「미소 문구 관리」 설정 열기 */
  onOpenSettings?: () => void;
}) {
  const [message, setMessage] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [presets, setPresets] = useState<MisoMessagePresetDto[]>([]);
  const [picked, setPicked] = useState<MisoMessagePresetDto | null>(null);
  const [presetError, setPresetError] = useState<string | null>(null);

  useEffect(() => {
    if (!open || !onSendSteps || !operatingCompanyId) return;
    const token = getToken();
    if (!token) return;
    let alive = true;
    setPresetError(null);
    fetchMisoMessagePresets(token, operatingCompanyId, { scope: 'work' })
      .then((list) => {
        if (alive) setPresets(list.filter((p) => p.isActive));
      })
      .catch((e) => {
        if (alive) setPresetError(e instanceof Error ? e.message : '저장 문구를 불러오지 못했어요.');
      });
    return () => {
      alive = false;
    };
  }, [open, onSendSteps, operatingCompanyId]);

  const room = bridgeStatus?.room ?? null;
  const roomKnown = Boolean(room);
  const inRoom = room?.pageMode === 'chat_room';
  const target = inRoom
    ? `보낼 방: ${room?.title || '이름 확인 중'}${room?.serviceSummary ? ` · ${room.serviceSummary}` : ''}`
    : roomKnown
      ? 'LD플레이어에서 보낼 미소 채팅방을 먼저 여세요.'
      : bridgeStatus?.currentChatTitle?.trim() || '채팅방을 연 뒤 전송하세요';
  const pickedSteps = useMemo(() => (picked ? presetToMisoSteps(picked) : []), [picked]);

  const sendDisabled = busy || sending || (roomKnown && !inRoom);

  const handleSend = async () => {
    setError(null);
    if (picked && onSendSteps) {
      if (pickedSteps.length === 0) {
        setError('이 문구에는 보낼 내용이 없습니다.');
        return;
      }
      setSending(true);
      try {
        const ok = await onSendSteps(pickedSteps);
        if (ok) {
          const token = getToken();
          if (token && operatingCompanyId) void markMisoPresetUsed(token, operatingCompanyId, picked.id).catch(() => undefined);
          setPicked(null);
          onClose();
        }
      } finally {
        setSending(false);
      }
      return;
    }
    const body = message.trim();
    if (!body) {
      setError('보낼 메시지를 입력하거나 저장 문구를 고르세요.');
      return;
    }
    setSending(true);
    try {
      const ok = await onSend(body);
      if (ok) {
        setMessage('');
        onClose();
      }
    } finally {
      setSending(false);
    }
  };

  return (
    <CrmSlideDrawer open={open} onClose={onClose} title="미소 메시지" subtitle="LD플레이어에 열린 미소 채팅방으로 보냅니다">
      <div className="flex min-h-0 flex-1 flex-col gap-2 p-3">
        <p
          className={`rounded-lg border px-2.5 py-1.5 text-fluid-2xs ${
            roomKnown && !inRoom ? 'border-amber-200 bg-amber-50 text-amber-900' : 'border-violet-100 bg-violet-50/80 text-violet-900'
          }`}
        >
          {target}
        </p>

        {onSendSteps ? (
          <div className="min-h-0">
            <div className="mb-1 flex items-center justify-between gap-2">
              <p className="text-fluid-2xs font-semibold text-slate-700">미소 저장 문구</p>
              {onOpenSettings ? (
                <button type="button" onClick={onOpenSettings} className="text-fluid-2xs font-medium text-violet-700 hover:underline">
                  문구 관리
                </button>
              ) : null}
            </div>
            {presetError ? <p className="text-fluid-2xs text-rose-600">{presetError}</p> : null}
            <ul className="max-h-44 space-y-1 overflow-y-auto">
              {presets.map((p) => {
                const steps = presetToMisoSteps(p);
                const on = picked?.id === p.id;
                return (
                  <li key={p.id}>
                    <button
                      type="button"
                      disabled={sending}
                      onClick={() => {
                        setPicked(on ? null : p);
                        setError(null);
                      }}
                      className={`flex w-full items-center gap-2 rounded-lg border px-2.5 py-1.5 text-left text-fluid-2xs ${
                        on ? 'border-violet-500 bg-violet-50 text-violet-900' : 'border-slate-200 bg-white text-slate-800 hover:bg-slate-50'
                      }`}
                    >
                      <span className="min-w-0 flex-1 truncate font-semibold">{p.label}</span>
                      <span className="shrink-0 text-slate-500">{presetSummary(steps)}</span>
                    </button>
                  </li>
                );
              })}
              {presets.length === 0 && !presetError ? (
                <li className="text-fluid-2xs text-slate-500">미소 저장 문구가 없습니다. 「문구 관리」에서 만들어 주세요.</li>
              ) : null}
            </ul>
          </div>
        ) : null}

        {picked ? (
          <div className="rounded-lg border border-violet-200 bg-white p-2 text-fluid-2xs text-slate-700">
            <p className="font-semibold text-violet-900">「{picked.label}」을 차례로 보냅니다 ({presetSummary(pickedSteps)})</p>
            <ul className="mt-1 max-h-32 space-y-0.5 overflow-y-auto">
              {pickedSteps.map((s, i) => (
                <li key={i} className="truncate">
                  {i + 1}. {s.type === 'text' ? s.text : '[사진]'}
                </li>
              ))}
            </ul>
          </div>
        ) : (
          <textarea
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            rows={5}
            placeholder="보낼 메시지를 직접 쓰거나, 위에서 저장 문구를 고르세요"
            disabled={busy || sending}
            className="min-h-[110px] w-full resize-y rounded-xl border border-slate-200 px-3 py-2 text-fluid-xs text-slate-900 outline-none focus:border-violet-400 focus:ring-2 focus:ring-violet-100 disabled:opacity-50"
          />
        )}
        {error ? <p className="text-fluid-2xs text-rose-600">{error}</p> : null}
        <div className="mt-auto flex gap-2 pt-1">
          <button
            type="button"
            onClick={picked ? () => setPicked(null) : onClose}
            disabled={sending}
            className="inline-flex h-9 flex-1 items-center justify-center rounded-lg border border-slate-200 bg-white px-3 text-fluid-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            {picked ? '문구 선택 취소' : '닫기'}
          </button>
          <button
            type="button"
            disabled={sendDisabled}
            onClick={() => void handleSend()}
            className="inline-flex h-9 flex-1 items-center justify-center rounded-lg bg-violet-600 px-3 text-fluid-xs font-semibold text-white hover:bg-violet-700 disabled:opacity-50"
          >
            {sending ? '전송 중…' : '미소 채팅 보내기'}
          </button>
        </div>
      </div>
    </CrmSlideDrawer>
  );
}
