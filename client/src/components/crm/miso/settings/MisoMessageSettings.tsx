/**
 * 텔레CRM 설정 › 미소 메시지 — 브랜드별 미소 저장 문구와 「새 방 자동 메시지」.
 * 숨고 메시지 설정과 따로 저장·따로 화면을 쓴다.
 */
import { useCallback, useEffect, useState } from 'react';
import { MISO_MESSAGE_PRESET_MAX } from '@shared/misoMessagePresets';
import { getToken } from '../../../../stores/auth';
import {
  createMisoMessagePreset,
  deleteMisoMessagePreset,
  fetchMisoMessagePresets,
  fetchMisoNewRoomAutoMessage,
  updateMisoMessagePreset,
  updateMisoNewRoomAutoMessage,
  uploadMisoPresetImage,
  type MisoNewRoomAutoMessageSetting,
} from '../../../../api/telecrmMisoMessagePresets';
import { DeletePasswordModal } from '../../settings/DeletePasswordModal';
import { OnOffSwitch } from '../../../ui/OnOffSwitch';
import { MisoMessagePresetEditor } from './MisoMessagePresetEditor';
import { emptyMisoPresetDraft, normalizeMisoPresetSteps, type MisoPresetDraft } from './misoPresetDraft';

export function MisoMessageSettings({
  operatingCompanyId,
  brandName,
  catalogScope,
  canEditAuto,
}: {
  operatingCompanyId: string | null;
  brandName?: string | null;
  catalogScope: 'shared' | 'personal';
  /** 새 방 자동 메시지는 업체 설정 권한이 있어야 바꾼다 */
  canEditAuto: boolean;
}) {
  const token = getToken();
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<MisoPresetDraft[]>([]);
  const [newDraft, setNewDraft] = useState<MisoPresetDraft | null>(null);
  const [auto, setAuto] = useState<MisoNewRoomAutoMessageSetting | null>(null);
  const [workPresets, setWorkPresets] = useState<{ id: string; label: string }[]>([]);
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [deletePassword, setDeletePassword] = useState('');
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const flash = (text: string) => {
    setMsg(text);
    window.setTimeout(() => setMsg(null), 3000);
  };

  const load = useCallback(async () => {
    if (!token || !operatingCompanyId) return;
    setLoading(true);
    setError(null);
    try {
      const [mine, work, setting] = await Promise.all([
        fetchMisoMessagePresets(token, operatingCompanyId, { scope: catalogScope, includeInactive: true }),
        fetchMisoMessagePresets(token, operatingCompanyId, { scope: 'work' }),
        fetchMisoNewRoomAutoMessage(token, operatingCompanyId),
      ]);
      setDrafts(
        mine
          .map((p) => ({ id: p.id, label: p.label, steps: p.steps, isActive: p.isActive, sortOrder: p.sortOrder }))
          .sort((a, b) => a.sortOrder - b.sortOrder || a.label.localeCompare(b.label, 'ko')),
      );
      setWorkPresets(work.filter((p) => p.isActive).map((p) => ({ id: p.id, label: p.label })));
      setAuto(setting);
    } catch (e) {
      setError(e instanceof Error ? e.message : '불러오지 못했습니다.');
    } finally {
      setLoading(false);
    }
  }, [token, operatingCompanyId, catalogScope]);

  useEffect(() => {
    void load();
  }, [load]);

  if (!operatingCompanyId) {
    return <p className="text-fluid-sm text-slate-600">텔레CRM 위쪽에서 작업 브랜드를 고른 뒤 다시 열어 주세요.</p>;
  }

  const updateDraft = (id: string | null, patch: Partial<MisoPresetDraft>) => {
    if (id == null) {
      setNewDraft((prev) => (prev ? { ...prev, ...patch } : prev));
      return;
    }
    setDrafts((prev) => prev.map((d) => (d.id === id ? { ...d, ...patch } : d)));
  };

  const onImagePick = async (draftId: string | null, stepIndex: number, file: File) => {
    if (!token) return;
    setBusy(true);
    setError(null);
    try {
      const url = await uploadMisoPresetImage(token, operatingCompanyId, file);
      const source = draftId == null ? newDraft : drafts.find((d) => d.id === draftId);
      const step = source?.steps[stepIndex];
      if (!source || step?.type !== 'images') return;
      const steps = [...source.steps];
      steps[stepIndex] = { ...step, urls: [...step.urls, url] };
      updateDraft(draftId, { steps });
    } catch (e) {
      setError(e instanceof Error ? e.message : '사진을 올리지 못했습니다.');
    } finally {
      setBusy(false);
    }
  };

  const saveDraft = async (draft: MisoPresetDraft) => {
    if (!token) return;
    const label = draft.label.trim();
    const steps = normalizeMisoPresetSteps(draft.steps);
    if (!label) return setError('문구 이름을 적어 주세요.');
    if (!steps.length) return setError('보낼 글이나 사진을 하나 이상 넣어 주세요.');
    setBusy(true);
    setError(null);
    try {
      if (draft.id) {
        await updateMisoMessagePreset(token, operatingCompanyId, draft.id, { label, steps, isActive: draft.isActive });
      } else {
        await createMisoMessagePreset(token, operatingCompanyId, {
          label,
          steps,
          ownerScope: catalogScope,
          sortOrder: drafts.length,
        });
        setNewDraft(null);
      }
      flash('문구를 저장했습니다.');
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : '저장하지 못했습니다.');
    } finally {
      setBusy(false);
    }
  };

  const saveAuto = async (next: { enabled: boolean; presetId: string | null }) => {
    if (!token) return;
    if (next.enabled && !next.presetId) {
      setError('자동으로 보낼 문구를 먼저 골라 주세요.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      setAuto(await updateMisoNewRoomAutoMessage(token, operatingCompanyId, next));
      flash(next.enabled ? '새 방 자동 메시지를 켰습니다.' : '새 방 자동 메시지를 저장했습니다.');
    } catch (e) {
      setError(e instanceof Error ? e.message : '저장하지 못했습니다.');
    } finally {
      setBusy(false);
    }
  };

  const canAddMore = drafts.length + (newDraft ? 1 : 0) < MISO_MESSAGE_PRESET_MAX;

  return (
    <div className="space-y-4">
      <p className="text-fluid-xs text-slate-600">
        {brandName ? <strong>{brandName}</strong> : '이 브랜드'}의 미소 메시지입니다. 숨고 메시지와 따로 저장됩니다.
      </p>
      {msg ? <p className="rounded-lg border border-green-200 bg-green-50 px-3 py-2 text-fluid-sm text-green-800">{msg}</p> : null}
      {error ? <p className="text-fluid-sm text-rose-600">{error}</p> : null}
      {loading ? <p className="text-fluid-sm text-slate-500">불러오는 중…</p> : null}

      {!loading && canEditAuto && catalogScope === 'shared' && auto ? (
        <section className="space-y-2 rounded-xl border border-violet-200 bg-violet-50/60 p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-fluid-sm font-semibold text-violet-950">새 방 자동 메시지</h3>
            <OnOffSwitch
              checked={auto.enabled}
              disabled={busy}
              label="켜기"
              onChange={(enabled) => void saveAuto({ enabled, presetId: auto.presetId })}
            />
          </div>
          <p className="text-fluid-2xs text-slate-600">
            미소 목록에 새 고객의 견적 문의가 올라오면, PC CRM 에 미소 연동이 켜져 있고 상담원이 미소 목록에 있을 때(접수란이 빈 상태) 이 문구를 그 방에 한 번 보냅니다.
            상담원이 채팅방 안에 있거나 접수란에 고객 내용이 있으면 끝날 때까지 기다렸다가 보냅니다. 여러 PC가 켜져 있어도 한 번만 갑니다.
          </p>
          <label className="flex flex-wrap items-center gap-2 text-fluid-xs text-slate-700">
            보낼 문구
            <select
              value={auto.presetId ?? ''}
              disabled={busy}
              onChange={(e) => void saveAuto({ enabled: auto.enabled, presetId: e.target.value || null })}
              className="min-w-[12rem] rounded-lg border border-slate-200 bg-white px-2 py-1 text-fluid-xs"
            >
              <option value="">문구 고르기</option>
              {workPresets.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.label}
                </option>
              ))}
            </select>
          </label>
          {workPresets.length === 0 ? (
            <p className="text-fluid-2xs text-amber-800">아래에서 공용 문구를 먼저 만들어 주세요.</p>
          ) : null}
        </section>
      ) : null}

      <section className="space-y-3">
        <h3 className="text-fluid-sm font-semibold text-slate-800">
          {catalogScope === 'shared' ? '공용 미소 문구' : '내 미소 문구'}
        </h3>
        {drafts.map((draft) => (
          <MisoMessagePresetEditor
            key={draft.id}
            draft={draft}
            busy={busy}
            onChange={(patch) => updateDraft(draft.id, patch)}
            onSave={() => void saveDraft(draft)}
            onDelete={() => {
              setDeleteId(draft.id);
              setDeletePassword('');
              setDeleteError(null);
            }}
            onImagePick={(i, f) => void onImagePick(draft.id, i, f)}
          />
        ))}
        {newDraft ? (
          <MisoMessagePresetEditor
            draft={newDraft}
            busy={busy}
            onChange={(patch) => updateDraft(null, patch)}
            onSave={() => void saveDraft(newDraft)}
            onImagePick={(i, f) => void onImagePick(null, i, f)}
          />
        ) : null}
        {canAddMore ? (
          <button
            type="button"
            disabled={busy || newDraft != null}
            onClick={() => setNewDraft(emptyMisoPresetDraft(drafts.length))}
            className="w-full rounded-xl border border-dashed border-slate-300 px-4 py-3 text-fluid-sm text-slate-600 hover:border-slate-400 hover:bg-slate-50 disabled:opacity-50"
          >
            + 문구 추가
          </button>
        ) : (
          <p className="text-fluid-xs text-slate-500">문구는 {MISO_MESSAGE_PRESET_MAX}개까지 만들 수 있습니다.</p>
        )}
      </section>

      <DeletePasswordModal
        open={deleteId != null}
        title="미소 문구 삭제"
        password={deletePassword}
        error={deleteError}
        onPasswordChange={setDeletePassword}
        onClose={() => setDeleteId(null)}
        onConfirm={async () => {
          if (!token || !deleteId) return;
          try {
            await deleteMisoMessagePreset(token, operatingCompanyId, deleteId, deletePassword);
            setDeleteId(null);
            await load();
          } catch (e) {
            setDeleteError(e instanceof Error ? e.message : '지우지 못했습니다.');
          }
        }}
      />
    </div>
  );
}
