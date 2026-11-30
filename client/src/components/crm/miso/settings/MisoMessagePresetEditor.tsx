/** 미소 저장 문구 한 개 편집 — 숨고 편집기와 따로 둔다. 미소는 사진을 한 장씩 보낸다. */
import type { MisoMessageStep } from '@shared/misoMessagePresets';
import { SettingsCard } from '../../settings/DeletePasswordModal';
import { crmFieldClass } from '../../crmUi';
import { OnOffSwitch } from '../../../ui/OnOffSwitch';
import type { MisoPresetDraft } from './misoPresetDraft';

function stepTitle(step: MisoMessageStep, n: number): string {
  return step.type === 'text' ? `${n}. 글` : `${n}. 사진 ${step.urls.length}장`;
}

export function MisoMessagePresetEditor({
  draft,
  busy,
  onChange,
  onSave,
  onDelete,
  onImagePick,
}: {
  draft: MisoPresetDraft;
  busy: boolean;
  onChange: (patch: Partial<MisoPresetDraft>) => void;
  onSave: () => void;
  onDelete?: () => void;
  onImagePick: (stepIndex: number, file: File) => void;
}) {
  const patchStep = (i: number, step: MisoMessageStep) => {
    const steps = [...draft.steps];
    steps[i] = step;
    onChange({ steps });
  };
  const moveStep = (i: number, dir: -1 | 1) => {
    const t = i + dir;
    if (t < 0 || t >= draft.steps.length) return;
    const steps = [...draft.steps];
    [steps[i], steps[t]] = [steps[t], steps[i]];
    onChange({ steps });
  };

  return (
    <SettingsCard
      title={draft.id ? draft.label || '이름 없는 문구' : '새 문구'}
      actions={
        <div className="flex flex-wrap items-center gap-2">
          {draft.id && onDelete ? (
            <button type="button" className="text-fluid-xs text-rose-600" onClick={onDelete}>
              삭제
            </button>
          ) : null}
          <button
            type="button"
            disabled={busy}
            onClick={onSave}
            className="rounded-lg bg-slate-900 px-3 py-1.5 text-fluid-xs text-white disabled:opacity-50"
          >
            저장
          </button>
        </div>
      }
    >
      <div className="space-y-3">
        <input
          type="text"
          value={draft.label}
          onChange={(e) => onChange({ label: e.target.value })}
          placeholder="문구 이름 (예: 첫 인사·견적 안내)"
          className={crmFieldClass}
        />
        <OnOffSwitch checked={draft.isActive} onChange={(next) => onChange({ isActive: next })} label="상담 화면에 보이기" />
        <ol className="space-y-2">
          {draft.steps.map((step, i) => (
            <li key={`${draft.id ?? 'new'}-${i}`} className="rounded-lg border border-slate-200 bg-slate-50 p-3">
              <div className="mb-2 flex items-center justify-between gap-2">
                <span className="text-fluid-xs font-medium text-slate-700">{stepTitle(step, i + 1)}</span>
                <div className="flex gap-2 text-fluid-xs">
                  <button type="button" className="text-slate-500" aria-label="위로" onClick={() => moveStep(i, -1)}>
                    ↑
                  </button>
                  <button type="button" className="text-slate-500" aria-label="아래로" onClick={() => moveStep(i, 1)}>
                    ↓
                  </button>
                  <button
                    type="button"
                    className="text-rose-600"
                    onClick={() => onChange({ steps: draft.steps.filter((_, k) => k !== i) })}
                  >
                    빼기
                  </button>
                </div>
              </div>
              {step.type === 'text' ? (
                <textarea
                  value={step.text}
                  onChange={(e) => patchStep(i, { type: 'text', text: e.target.value })}
                  rows={3}
                  placeholder="고객에게 보낼 글"
                  className={crmFieldClass}
                />
              ) : (
                <div className="flex flex-wrap items-center gap-2">
                  {step.urls.map((url, k) => (
                    <div key={url} className="relative">
                      <img src={url} alt="" className="h-14 w-14 rounded-lg border object-cover" />
                      <button
                        type="button"
                        aria-label="사진 빼기"
                        className="absolute -right-1 -top-1 rounded-full bg-rose-600 px-1 text-fluid-2xs text-white"
                        onClick={() => patchStep(i, { ...step, urls: step.urls.filter((_, j) => j !== k) })}
                      >
                        ×
                      </button>
                    </div>
                  ))}
                  <label className="cursor-pointer rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-fluid-xs">
                    사진 추가
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) onImagePick(i, file);
                        e.target.value = '';
                      }}
                    />
                  </label>
                </div>
              )}
            </li>
          ))}
        </ol>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={() => onChange({ steps: [...draft.steps, { type: 'text', text: '' }] })}
            className="rounded-lg border border-slate-200 px-3 py-1.5 text-fluid-xs hover:bg-slate-50"
          >
            + 글
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => onChange({ steps: [...draft.steps, { type: 'images', urls: [], mode: 'single' }] })}
            className="rounded-lg border border-slate-200 px-3 py-1.5 text-fluid-xs hover:bg-slate-50"
          >
            + 사진
          </button>
        </div>
        <p className="text-fluid-2xs text-slate-500">위에서부터 차례로 보냅니다. 사진은 한 장씩 보냅니다.</p>
      </div>
    </SettingsCard>
  );
}
