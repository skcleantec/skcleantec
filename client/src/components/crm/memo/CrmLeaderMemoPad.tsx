import { useEffect, useRef, useState } from 'react';

/**
 * 팀장 전달 메모 — 통화하며 팀장에게 넘길 내용을 적고 「저장」한다.
 * 이미 접수된 고객이면 그 접수의 「특이사항(관리자·팀장 공유)」에 바로 들어가고,
 * 새 고객이면 발주서를 발급할 때 접수 특이사항에 들어간다. 팀장 목록에는 「특이사항 확인」 표시가 붙는다.
 */
export function CrmLeaderMemoPad({
  value,
  onChange,
  onSave,
  hasInquiry,
}: {
  value: string;
  onChange: (next: string) => void;
  /** 저장 — 접수가 있으면 접수 특이사항에 바로 넣는다 */
  onSave: () => Promise<void>;
  /** 이 고객의 접수가 이미 있는지 */
  hasInquiry: boolean;
}) {
  const areaRef = useRef<HTMLTextAreaElement | null>(null);
  const [savedText, setSavedText] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  // 줄 수에 맞춰 칸이 늘어난다
  useEffect(() => {
    const el = areaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(Math.max(el.scrollHeight, 64), 240)}px`;
  }, [value]);

  const dirty = savedText == null ? value.trim().length > 0 : savedText !== value.trim();

  const save = async () => {
    setSaving(true);
    setError('');
    try {
      await onSave();
      setSavedText(value.trim());
    } catch (e) {
      setError(e instanceof Error ? e.message : '저장하지 못했어요.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <section aria-label="팀장 전달 메모" className="rounded-xl border border-slate-200 bg-white px-2.5 py-2">
      <label htmlFor="crm-leader-memo" className="text-fluid-xs font-semibold text-slate-900">
        팀장 전달 메모
      </label>
      <textarea
        id="crm-leader-memo"
        ref={areaRef}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        rows={3}
        placeholder="팀장님께 전달할 내용을 적어 주세요"
        className="mt-1.5 w-full resize-none rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-fluid-sm leading-relaxed focus:border-slate-500 focus:outline-none focus:ring-2 focus:ring-slate-200"
      />
      <div className="mt-1.5 flex items-center gap-2">
        <p className="min-w-0 flex-1 text-fluid-2xs leading-snug text-slate-500">
          {error ? (
            <span className="text-rose-600">{error}</span>
          ) : !dirty && savedText != null ? (
            hasInquiry ? '저장했어요 · 접수 특이사항에 들어갔어요' : '저장했어요 · 발주서 발급 때 접수 특이사항에 들어가요'
          ) : hasInquiry ? (
            '저장하면 이 고객 접수의 특이사항에 바로 들어가요'
          ) : (
            '저장해 두면 발주서 발급 때 접수 특이사항에 들어가요'
          )}
        </p>
        <button
          type="button"
          onClick={() => void save()}
          disabled={saving || !dirty}
          className="h-8 shrink-0 rounded-lg bg-slate-900 px-3.5 text-fluid-xs font-semibold text-white hover:bg-slate-800 disabled:bg-slate-200 disabled:text-slate-500"
        >
          {saving ? '저장 중…' : !dirty && savedText != null ? '저장됨' : '저장'}
        </button>
      </div>
    </section>
  );
}
