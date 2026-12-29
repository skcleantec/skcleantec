import { useEffect, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { ModalCloseButton } from '../admin/ModalCloseButton';
import { Button } from '../ui/Button';
import {
  saveOrderFormPropertyTypeSettings,
  saveOrderFormTimeSlotSettings,
  type OrderFormChoiceSettings,
} from '../../api/orderform';
import { getPreferredTimeDetailSelectOptions } from '../../constants/orderFormPreferredTimeDetail';
import { PREFERRED_TIME_DETAIL_VARIANCE_NOTICE } from '../../constants/orderFormSchedule';

/**
 * 발급 화면 칸 제목 옆 톱니바퀴 → 바로 고치는 팝업.
 * 저장하면 모든 발주서 양식·고객 발주서·접수 수정·팀장 앱·스케줄이 같은 내용을 쓴다.
 */

const APPLIES_TO = '발급 · 고객 발주서 · 접수 수정 · 스케줄 · 팀장 앱 · 텔레CRM';

export function ChoiceSettingsGearButton(props: { label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={props.onClick}
      aria-label={`${props.label} 설정`}
      title={`${props.label} 설정 — 바꾸면 모든 화면에 함께 들어가요`}
      className="ml-auto inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-slate-300 bg-white text-slate-600 hover:bg-slate-100 hover:text-slate-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1f4fb8]"
    >
      <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={1.8} aria-hidden>
        <path d="M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z" />
        <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z" />
      </svg>
    </button>
  );
}

function ModalShell(props: {
  titleId: string;
  title: string;
  hint: string;
  onClose: () => void;
  footer: ReactNode;
  children: ReactNode;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') props.onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [props]);
  return createPortal(
    <div
      className="fixed inset-0 z-[300] flex items-end justify-center bg-black/40 p-0 sm:items-center sm:p-4"
      role="dialog"
      aria-modal
      aria-labelledby={props.titleId}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) props.onClose();
      }}
    >
      <div
        className="relative flex max-h-[calc(100dvh-env(safe-area-inset-top,0px)-8px)] w-full max-w-md flex-col overflow-hidden rounded-t-2xl border border-gray-200 bg-white shadow-xl sm:max-h-[min(92vh,720px)] sm:rounded-2xl"
        style={{ paddingBottom: 'env(safe-area-inset-bottom, 0px)' }}
      >
        <div className="shrink-0 border-b border-gray-200 py-3 pl-4 pr-14">
          <h2 id={props.titleId} className="text-[15px] font-semibold text-gray-900">
            {props.title}
          </h2>
          <p className="mt-0.5 text-xs text-gray-500">{props.hint}</p>
        </div>
        <ModalCloseButton onClick={props.onClose} />
        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-3">{props.children}</div>
        <div className="shrink-0 border-t border-gray-100 px-4 py-3">
          <p className="mb-2 text-[11px] leading-snug text-slate-500">함께 바뀌는 곳: {APPLIES_TO}</p>
          {props.footer}
        </div>
      </div>
    </div>,
    document.body,
  );
}

function Toggle(props: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={props.checked}
      aria-label={props.label}
      onClick={() => props.onChange(!props.checked)}
      className={`relative h-5 w-9 shrink-0 rounded-full transition-colors ${props.checked ? 'bg-violet-600' : 'bg-slate-300'}`}
    >
      <span
        className={`absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition-all ${props.checked ? 'left-[18px]' : 'left-0.5'}`}
      />
    </button>
  );
}

const SLOT_NAME: Record<string, string> = { 오전: '오전', 오후: '오후', 사이청소: '사이청소', 조율: '조율' };

export function TimeSlotSettingsModal(props: {
  token: string;
  initial: OrderFormChoiceSettings['timeSlots'];
  onClose: () => void;
  onSaved: (s: OrderFormChoiceSettings) => void;
}) {
  // 구체적 시각 — 양식에 정한 적 없으면 지금 고객에게 보이는 기본 시각으로 채워서 보여 준다
  const [rows, setRows] = useState(() =>
    props.initial.map((r) => ({
      ...r,
      details: r.details ?? getPreferredTimeDetailSelectOptions(r.value, null, null).map((o) => o.value),
    })),
  );
  const [detailDraft, setDetailDraft] = useState<Record<string, string>>({});
  const [openDetail, setOpenDetail] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState('');
  const addDetail = (i: number) => {
    const key = rows[i].value;
    const text = (detailDraft[key] ?? '').trim();
    if (!text) return;
    if (rows[i].details.includes(text)) {
      setErr('같은 시각이 이미 있어요.');
      return;
    }
    if (rows[i].details.length >= 24) {
      setErr('구체적 시각은 시간대마다 24개까지 넣을 수 있어요.');
      return;
    }
    setErr('');
    setRows((rs) => rs.map((x, j) => (j === i ? { ...x, details: [...x.details, text.slice(0, 80)] } : x)));
    setDetailDraft((d) => ({ ...d, [key]: '' }));
  };
  const save = async () => {
    setErr('');
    if (rows.some((r) => !r.label.trim())) {
      setErr('버튼 글자가 빈 시간대가 있어요.');
      return;
    }
    if (!rows.some((r) => r.enabled)) {
      setErr('시간대를 한 개 이상 켜 두세요.');
      return;
    }
    setSaving(true);
    try {
      const s = await saveOrderFormTimeSlotSettings(
        props.token,
        rows.map((r) => ({ ...r, label: r.label.trim() })),
      );
      props.onSaved(s);
    } catch (e) {
      setErr(e instanceof Error ? e.message : '저장하지 못했어요.');
    } finally {
      setSaving(false);
    }
  };
  return (
    <ModalShell
      titleId="timeslot-settings-title"
      title="시간대 설정"
      hint="켜기·끄기, 버튼 글자, 구체적 시각을 바꿔요. 예전 접수·스케줄은 그대로예요."
      onClose={props.onClose}
      footer={
        <div className="flex items-center justify-end gap-2">
          {err ? (
            <p className="mr-auto text-xs text-red-600" role="alert">
              {err}
            </p>
          ) : null}
          <Button variant="secondary" size="md" onClick={props.onClose} disabled={saving}>
            취소
          </Button>
          <Button variant="primary" size="md" onClick={() => void save()} disabled={saving}>
            {saving ? '저장 중…' : '저장'}
          </Button>
        </div>
      }
    >
      <ul className="divide-y divide-slate-100">
        {rows.map((r, i) => (
          <li key={r.value} className="py-2.5">
          <div className="flex items-center gap-3">
            <Toggle
              checked={r.enabled}
              label={`${SLOT_NAME[r.value]} 켜기`}
              onChange={(v) => setRows((rs) => rs.map((x, j) => (j === i ? { ...x, enabled: v } : x)))}
            />
            <span className={`w-16 shrink-0 text-sm font-semibold ${r.enabled ? 'text-slate-900' : 'text-slate-400'}`}>
              {SLOT_NAME[r.value]}
            </span>
            <input
              type="text"
              value={r.label}
              maxLength={40}
              aria-label={`${SLOT_NAME[r.value]} 버튼 글자`}
              onChange={(e) => setRows((rs) => rs.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))}
              className="min-w-0 flex-1 rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm text-slate-900 focus:border-slate-500 focus:outline-none disabled:bg-slate-50"
            />
          </div>
          {r.enabled ? (
            <div className="mt-1.5 pl-12">
              <button
                type="button"
                aria-expanded={openDetail === r.value}
                onClick={() => setOpenDetail((v) => (v === r.value ? null : r.value))}
                className="text-xs font-medium text-violet-700 hover:underline"
              >
                구체적 시각 {r.details.length}개 {openDetail === r.value ? '접기' : '고치기'}
              </button>
              {openDetail === r.value ? (
                <div className="mt-1.5 rounded-lg border border-slate-200 bg-slate-50 p-2">
                  {r.details.length === 0 ? (
                    <p className="text-xs text-slate-500">시각을 넣지 않으면 고객에게 시각을 묻지 않아요.</p>
                  ) : (
                    <div className="flex flex-wrap gap-1.5">
                      {r.details.map((d, k) => (
                        <span
                          key={`${d}-${k}`}
                          className="inline-flex items-center gap-1 rounded-full border border-slate-300 bg-white py-0.5 pl-2.5 pr-1 text-xs text-slate-800"
                        >
                          {d}
                          <button
                            type="button"
                            aria-label={`${d} 지우기`}
                            onClick={() =>
                              setRows((rs) =>
                                rs.map((x, j) => (j === i ? { ...x, details: x.details.filter((_, m) => m !== k) } : x)),
                              )
                            }
                            className="inline-flex h-4 w-4 items-center justify-center rounded-full text-slate-400 hover:bg-red-50 hover:text-red-600"
                          >
                            ×
                          </button>
                        </span>
                      ))}
                    </div>
                  )}
                  <div className="mt-2 flex items-center gap-1.5">
                    <input
                      type="text"
                      value={detailDraft[r.value] ?? ''}
                      maxLength={80}
                      placeholder="예: 오전 9:30"
                      aria-label={`${SLOT_NAME[r.value]} 구체적 시각 추가`}
                      onChange={(e) => setDetailDraft((d) => ({ ...d, [r.value]: e.target.value }))}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          addDetail(i);
                        }
                      }}
                      className="min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs text-slate-900 focus:border-slate-500 focus:outline-none"
                    />
                    <Button variant="secondary" size="sm" onClick={() => addDetail(i)}>
                      + 추가
                    </Button>
                  </div>
                </div>
              ) : null}
            </div>
          ) : null}
          </li>
        ))}
      </ul>
      <p className="mt-2 text-xs leading-snug text-slate-500">
        끈 시간대는 발급·고객 발주서에서 고를 수 없어요. 구체적 시각은 고객이 꼭 고르지 않아도 되며, 고객 화면에 아래 안내가 함께 보여요.
      </p>
      <p className="mt-1.5 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-xs leading-relaxed text-amber-900">
        {PREFERRED_TIME_DETAIL_VARIANCE_NOTICE}
      </p>
    </ModalShell>
  );
}

export function PropertyTypeSettingsModal(props: {
  token: string;
  initial: OrderFormChoiceSettings['propertyTypes'];
  onClose: () => void;
  onSaved: (s: OrderFormChoiceSettings) => void;
}) {
  const [rows, setRows] = useState(() => props.initial.map((r) => ({ ...r, renamed: r.label })));
  const [draft, setDraft] = useState('');
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState('');
  const move = (i: number, d: -1 | 1) =>
    setRows((rs) => {
      const j = i + d;
      if (j < 0 || j >= rs.length) return rs;
      const next = [...rs];
      [next[i], next[j]] = [next[j], next[i]];
      return next;
    });
  const add = () => {
    const label = draft.trim();
    if (!label) return;
    if (rows.some((r) => r.renamed.trim() === label)) {
      setErr('같은 이름이 이미 있어요.');
      return;
    }
    if (label === '원/투룸' || label === '원투룸') {
      setErr('「원/투룸」은 따로 고르는 칸이라 넣지 않아요.');
      return;
    }
    setErr('');
    setRows((rs) => [...rs, { value: label, label, renamed: label }]);
    setDraft('');
  };
  const save = async () => {
    setErr('');
    const names = rows.map((r) => r.renamed.trim());
    if (names.some((n) => !n)) {
      setErr('이름이 빈 유형이 있어요. 지우거나 이름을 적어 주세요.');
      return;
    }
    if (new Set(names).size !== names.length) {
      setErr('같은 이름의 유형이 두 개 있어요.');
      return;
    }
    if (rows.length === 0) {
      setErr('유형을 한 개 이상 남겨 주세요.');
      return;
    }
    setSaving(true);
    try {
      // 이름을 바꿔도 저장값(value)은 그대로 — 예전 접수가 같은 유형으로 이어지게
      const s = await saveOrderFormPropertyTypeSettings(
        props.token,
        rows.map((r) => ({ value: r.value, label: r.renamed.trim() })),
      );
      props.onSaved(s);
    } catch (e) {
      setErr(e instanceof Error ? e.message : '저장하지 못했어요.');
    } finally {
      setSaving(false);
    }
  };
  return (
    <ModalShell
      titleId="property-type-settings-title"
      title="건축물 유형 설정"
      hint="추가 · 이름 바꾸기 · 순서 · 삭제. 지운 유형도 이미 받은 접수에는 그대로 남아요."
      onClose={props.onClose}
      footer={
        <div className="flex items-center justify-end gap-2">
          {err ? (
            <p className="mr-auto text-xs text-red-600" role="alert">
              {err}
            </p>
          ) : null}
          <Button variant="secondary" size="md" onClick={props.onClose} disabled={saving}>
            취소
          </Button>
          <Button variant="primary" size="md" onClick={() => void save()} disabled={saving}>
            {saving ? '저장 중…' : '저장'}
          </Button>
        </div>
      }
    >
      <ul className="divide-y divide-slate-100">
        {rows.map((r, i) => (
          <li key={`${r.value}-${i}`} className="flex items-center gap-1.5 py-2">
            <div className="flex shrink-0 flex-col">
              <button
                type="button"
                aria-label={`${r.renamed} 위로`}
                disabled={i === 0}
                onClick={() => move(i, -1)}
                className="h-4 w-6 text-[10px] leading-none text-slate-500 hover:text-slate-900 disabled:opacity-30"
              >
                ▲
              </button>
              <button
                type="button"
                aria-label={`${r.renamed} 아래로`}
                disabled={i === rows.length - 1}
                onClick={() => move(i, 1)}
                className="h-4 w-6 text-[10px] leading-none text-slate-500 hover:text-slate-900 disabled:opacity-30"
              >
                ▼
              </button>
            </div>
            <input
              type="text"
              value={r.renamed}
              maxLength={20}
              aria-label="건축물 유형 이름"
              onChange={(e) => setRows((rs) => rs.map((x, j) => (j === i ? { ...x, renamed: e.target.value } : x)))}
              className="min-w-0 flex-1 rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm text-slate-900 focus:border-slate-500 focus:outline-none"
            />
            <button
              type="button"
              aria-label={`${r.renamed} 삭제`}
              onClick={() => setRows((rs) => rs.filter((_, j) => j !== i))}
              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-400 hover:bg-red-50 hover:text-red-600"
            >
              <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={1.8} aria-hidden>
                <path d="M4 7h16M10 11v6M14 11v6M5 7l1 12a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2l1-12M9 7V4h6v3" />
              </svg>
            </button>
          </li>
        ))}
      </ul>
      <div className="mt-2 flex items-center gap-2">
        <input
          type="text"
          value={draft}
          maxLength={20}
          placeholder="새 유형 이름 (예: 단독주택)"
          aria-label="새 건축물 유형 이름"
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              add();
            }
          }}
          className="min-w-0 flex-1 rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm text-slate-900 focus:border-slate-500 focus:outline-none"
        />
        <Button variant="secondary" size="md" onClick={add}>
          + 추가
        </Button>
      </div>
      <p className="mt-2 text-xs leading-snug text-slate-500">「원/투룸」은 목록과 따로 늘 보여요.</p>
    </ModalShell>
  );
}
