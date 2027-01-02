import { useCallback, useEffect, useState } from 'react';
import { SOOMGO_QUOTE_SET_TRIGGER_LABEL } from '@shared/soomgoMessagePresets';
import { getToken } from '../../../stores/auth';
import { fetchTelecrmSoomgoQuoteSet, updateTelecrmSoomgoQuoteSet, uploadTelecrmSoomgoPresetImage } from '../../../api/telecrmSoomgoMessagePresets';
import { normalizeSoomgoPresetSteps, SoomgoMessagePresetEditor, type SoomgoPresetDraft } from './SoomgoMessagePresetEditor';
import { OnOffSwitch } from '../../ui/OnOffSwitch';

/**
 * 숨고 프리셋 — 「견적 세트」 뒤 문구 (브랜드별).
 * 견적보내기 서식(금액 채움) 뒤에 이 문구들을 이어 보낸다. 켜 둔 브랜드에만 상담방·CRM에 「견적 세트」 단추가 보인다.
 * 예: SK클린텍 — ① 2가지 약속 ② 7가지 서비스 (문구 하나가 메시지 하나)
 */
export function TelecrmSoomgoQuoteSetSection({ brandId }: { brandId: string }) {
  const token = getToken();
  const [draft, setDraft] = useState<SoomgoPresetDraft | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!token || !brandId || brandId === 'default') return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetchTelecrmSoomgoQuoteSet(token, brandId);
      setDraft({ id: res.item.id ?? '', label: res.item.label, steps: res.item.steps, isActive: res.item.isActive, sortOrder: 0 });
    } catch (e) {
      setError(e instanceof Error ? e.message : '불러오기 실패');
    } finally {
      setLoading(false);
    }
  }, [token, brandId]);

  useEffect(() => {
    void load();
  }, [load]);

  const onImagePick = async (stepIndex: number, file: File) => {
    if (!token || !draft) return;
    setBusy(true);
    try {
      const url = await uploadTelecrmSoomgoPresetImage(token, file);
      setDraft((prev) => {
        if (!prev) return prev;
        const step = prev.steps[stepIndex];
        if (step?.type !== 'images') return prev;
        const steps = [...prev.steps];
        steps[stepIndex] = { ...step, urls: [...step.urls, url] };
        return { ...prev, steps };
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : '이미지 업로드 실패');
    } finally {
      setBusy(false);
    }
  };

  const save = async () => {
    if (!token || !draft) return;
    const steps = normalizeSoomgoPresetSteps(draft.steps);
    if (draft.isActive && !steps.length) {
      setError('켜려면 문구를 1개 이상 넣어 주세요.');
      return;
    }
    setBusy(true);
    setError(null);
    setMsg(null);
    try {
      const updated = await updateTelecrmSoomgoQuoteSet(token, { steps, isActive: draft.isActive, operatingCompanyId: brandId });
      setDraft((prev) => (prev ? { ...prev, id: updated.id ?? '', steps: updated.steps, isActive: updated.isActive } : prev));
      setMsg(`${SOOMGO_QUOTE_SET_TRIGGER_LABEL} 문구를 저장했습니다.`);
      window.setTimeout(() => setMsg(null), 3500);
    } catch (e) {
      setError(e instanceof Error ? e.message : '저장 실패');
    } finally {
      setBusy(false);
    }
  };

  if (!brandId || loading) return <p className="text-fluid-sm text-slate-500">불러오는 중…</p>;
  if (!draft) return <p className="text-fluid-sm text-red-600">견적 세트 설정을 불러오지 못했습니다.</p>;

  const stepCount = draft.steps.length;
  return (
    <div className="space-y-3 border-t border-slate-200 pt-4">
      <div>
        <p className="text-fluid-sm font-semibold text-slate-900">{SOOMGO_QUOTE_SET_TRIGGER_LABEL}</p>
        <p className="mt-1 text-fluid-2xs leading-snug text-slate-600">
          「견적보내기」 서식 뒤에 <strong>이어서</strong> 보낼 문구입니다(문구 하나가 메시지 하나). 예: ① 2가지 약속 ② 7가지 서비스. 이 브랜드에 켜 두면 상담방과 CRM 숨고 창의 「견적보내기」 옆에 <strong>「견적 세트」</strong> 단추가 생겨요.
        </p>
      </div>
      {msg ? <p className="rounded-lg border border-green-200 bg-green-50 px-2.5 py-1.5 text-fluid-2xs text-green-800">{msg}</p> : null}
      {error ? <p className="rounded-lg border border-red-200 bg-red-50 px-2.5 py-1.5 text-fluid-2xs text-red-700">{error}</p> : null}
      <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
        <div className="flex min-w-0 items-center gap-2 px-2.5 py-2">
          <OnOffSwitch checked={draft.isActive} onChange={(next) => setDraft((d) => (d ? { ...d, isActive: next } : d))} label="견적 세트" title="켜기/끄기 — 바꾼 뒤 「저장」을 눌러야 적용돼요" />
          <span className="min-w-0 flex-1 truncate text-fluid-2xs text-slate-500">견적 서식 뒤에 이어 보냄{stepCount > 0 ? ` · ${stepCount}개 문구` : ' · 미설정'}</span>
          <button type="button" onClick={() => setExpanded((v) => !v)} className="shrink-0 rounded-lg border border-slate-200 px-2 py-0.5 text-fluid-2xs text-slate-600 hover:bg-slate-50">
            {expanded ? '접기' : '편집'}
          </button>
          <button type="button" disabled={busy} onClick={() => void save()} className="shrink-0 rounded-lg bg-slate-900 px-2 py-0.5 text-fluid-2xs text-white disabled:opacity-50">
            저장
          </button>
        </div>
        {expanded ? (
          <div className="border-t border-slate-100 bg-slate-50/80 px-2 pb-2 pt-1">
            <SoomgoMessagePresetEditor
              draft={draft}
              index={0}
              busy={busy}
              hideLabel
              fixedTitle={SOOMGO_QUOTE_SET_TRIGGER_LABEL}
              activeCheckboxLabel="견적 세트 사용"
              textPlaceholder="예: 🙆‍♂️ SK클린텍 2가지 안심 약속 …"
              hint="견적보내기 서식 뒤에 이어서 전송"
              compact
              fieldsMenu="soomgo-quote"
              onChange={(patch) => setDraft((d) => (d ? { ...d, ...patch } : d))}
              onSave={() => void save()}
              onImagePick={(stepIndex, file) => void onImagePick(stepIndex, file)}
            />
          </div>
        ) : null}
      </div>
    </div>
  );
}
