import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  TelecrmAiQuote,
  TelecrmAiQuoteChatReply,
  TelecrmAiQuoteCheckFieldDto,
  TelecrmAiQuoteModelStatus,
  TelecrmAiQuoteRuleDto,
  TelecrmAiQuoteRuleExample,
} from '@shared/telecrmQuoteCrewLearning';
import { telecrmAiQuoteCheckTag } from '@shared/telecrmQuoteCrewLearning';
import { getToken } from '../../../stores/auth';
import type { TelecrmAreaRuleDto } from '@shared/telecrmAreaResolve';
import {
  TELECRM_AI_QUOTE_CHANGED_EVENT,
  notifyTelecrmAiQuoteChanged,
  addTelecrmAiQuoteCheckField,
  applyTelecrmAiQuoteEdits,
  fetchTelecrmAiQuoteCheckFields,
  removeTelecrmAiQuoteCheckField,
  chatTelecrmAiQuoteRule,
  deleteTelecrmAiQuoteRule,
  deleteTelecrmAreaRule,
  fetchTelecrmAiQuoteLoft,
  fetchTelecrmAiQuoteRules,
  fetchTelecrmAiQuoteStatus,
  fetchTelecrmAreaRules,
  previewTelecrmAiQuote,
  saveTelecrmAiQuoteLoft,
  saveTelecrmAiQuoteRule,
  saveTelecrmAreaRule,
  updateTelecrmAiQuoteRule,
  updateTelecrmAreaRule,
} from '../../../api/telecrmQuoteCrewLearning';
import { useCrmWorkBrand } from '../../../hooks/useCrmWorkBrand';
import { useCrmPropertyChoiceOptions } from '../intake/useCrmPropertyChoiceOptions';
import { Button } from '../../ui/Button';
import { OnOffSwitch } from '../../ui/OnOffSwitch';
import { confirmDialog, toast } from '../../ui/Toast';
import { DeletePasswordModal, SettingsCard } from './DeletePasswordModal';
import { formatWon } from './telecrmSettingsUi';
import { crmFieldClass } from '../crmUi';

/** 저장에 성공하면 알리고, 같은 화면의 「학습 내용」 카드도 다시 읽게 한다 */
function toastOk(message: string) {
  toast.success(message);
  notifyTelecrmAiQuoteChanged();
}

function fmtWhen(iso: string | null | undefined): string {
  if (!iso) return '—';
  return new Date(iso).toLocaleString('ko-KR', {
    timeZone: 'Asia/Seoul',
    month: 'numeric',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}

type ChatTurn = {
  role: 'user' | 'ai';
  text: string;
  reply?: TelecrmAiQuoteChatReply;
  /** 이 답의 규칙을 배웠는지 */
  saved?: boolean;
  /** 배운 뒤 바뀐 금액 */
  learned?: TelecrmAiQuoteRuleExample[];
};

const GREETING: ChatTurn = {
  role: 'ai',
  text: '가격 기준이나 면적 기준을 편하게 말해 주세요. 애매하면 되물어볼게요.\n예) 방 3개 화장실 2개 집은 최소 25만원\n예) 확장형 베란다 체크하면 2만원 더 (접수란에 체크 칸이 생겨요)\n예) 요청서에 곰팡이나 시트지가 있으면 3만원 추가\n예) 아까 넣은 오피스텔 규칙 꺼 줘 · 복층 추가금 5만원으로 바꿔 줘',
};

function ExampleList({ examples, afterOnly = false }: { examples: TelecrmAiQuoteRuleExample[]; afterOnly?: boolean }) {
  if (examples.length === 0) return null;
  return (
    <ul className="mt-1 space-y-0.5">
      {examples.map((ex) => {
        const changed = ex.beforeWon !== ex.afterWon;
        return (
          <li key={ex.label} className="flex items-center gap-2 tabular-nums">
            <span className="min-w-0 flex-1 truncate text-slate-600">{ex.label}</span>
            {!afterOnly ? (
              <span className={changed ? 'text-slate-400 line-through' : 'text-slate-500'}>
                {ex.beforeWon != null ? formatWon(ex.beforeWon) : '—'}
              </span>
            ) : null}
            {!afterOnly ? <span className="text-slate-400">→</span> : null}
            <span className={`font-semibold ${changed ? 'text-emerald-700' : 'text-slate-700'}`}>
              {ex.afterWon != null ? formatWon(ex.afterWon) : '—'}
            </span>
            {!changed && !afterOnly ? <span className="text-fluid-2xs text-slate-400">(그대로)</span> : null}
          </li>
        );
      })}
    </ul>
  );
}

/** 설정 → AI 견적 학습 — 말로 가르치기 · 학습 상태 · 직접 물어보기 */
export function CrmAiQuoteRulesSection() {
  const token = getToken();
  const { activeOperatingCompanyId } = useCrmWorkBrand();
  const [loftWon, setLoftWon] = useState('30000');
  const propertyOptions = useCrmPropertyChoiceOptions();
  const [status, setStatus] = useState<TelecrmAiQuoteModelStatus | null>(null);
  const [rules, setRules] = useState<TelecrmAiQuoteRuleDto[]>([]);
  const [areaRules, setAreaRules] = useState<TelecrmAreaRuleDto[]>([]);
  const [areaCaseCount, setAreaCaseCount] = useState(0);
  const [areaDelete, setAreaDelete] = useState<TelecrmAreaRuleDto | null>(null);
  const [areaPassword, setAreaPassword] = useState('');
  const [areaPasswordError, setAreaPasswordError] = useState<string | null>(null);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  /** 대화 — 사람 말·AI 답 (AI 답에는 되묻기 선택지·규칙 초안·배운 결과가 붙음) */
  const [thread, setThread] = useState<ChatTurn[]>([GREETING]);
  const threadEndRef = useRef<HTMLDivElement | null>(null);
  const [ask, setAsk] = useState({ pyeong: '', rooms: '', baths: '', balc: '', type: '', oneRoom: false, memo: '', checks: [] as string[] });
  const [checkFields, setCheckFields] = useState<TelecrmAiQuoteCheckFieldDto[]>([]);
  const [newField, setNewField] = useState('');
  const [answer, setAnswer] = useState<TelecrmAiQuote | null | undefined>(undefined);

  const load = useCallback(async () => {
    if (!token) return;
    try {
      const [s, r, area, loft, fields] = await Promise.all([
        fetchTelecrmAiQuoteStatus(token, activeOperatingCompanyId),
        fetchTelecrmAiQuoteRules(token),
        fetchTelecrmAreaRules(token, activeOperatingCompanyId),
        fetchTelecrmAiQuoteLoft(token, activeOperatingCompanyId),
        fetchTelecrmAiQuoteCheckFields(token),
      ]);
      setCheckFields(fields.items);
      setStatus(s);
      setRules(r.items);
      setAreaRules(area.items);
      setAreaCaseCount(area.caseCount);
      setLoftWon(String(loft.amountWon));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'AI 견적 정보를 불러오지 못했어요.');
    }
  }, [token, activeOperatingCompanyId]);

  useEffect(() => {
    void load();
  }, [load]);
  // 「학습 내용」 카드에서 고치면 여기 목록도 다시 읽는다
  useEffect(() => {
    const on = () => void load();
    window.addEventListener(TELECRM_AI_QUOTE_CHANGED_EVENT, on);
    return () => window.removeEventListener(TELECRM_AI_QUOTE_CHANGED_EVENT, on);
  }, [load]);

  useEffect(() => {
    threadEndRef.current?.scrollIntoView({ block: 'nearest' });
  }, [thread]);

  const send = async (raw: string) => {
    const msg = raw.trim();
    if (!token || !msg || busy) return;
    const next: ChatTurn[] = [...thread, { role: 'user', text: msg }];
    setThread(next);
    setText('');
    setBusy(true);
    try {
      const history = next
        .filter((t) => t !== GREETING)
        .map((t) => ({ role: t.role, text: t.text }));
      const res = await chatTelecrmAiQuoteRule(token, history, activeOperatingCompanyId);
      setThread([...next, { role: 'ai', text: res.reply, reply: res }]);
    } catch (e) {
      setThread([...next, { role: 'ai', text: e instanceof Error ? e.message : 'AI가 답하지 못했어요. 다시 보내 주세요.' }]);
    } finally {
      setBusy(false);
    }
  };

  /** 대화에서 정한 바꾸기(고치기·끄기·지우기·금액·체크 칸)를 적용하고, 같이 온 새 규칙도 배운다 */
  const applyEdits = async (turnIndex: number) => {
    const turn = thread[turnIndex];
    if (!token || !turn?.reply || turn.reply.type !== 'edits' || turn.saved) return;
    const reply = turn.reply;
    const sourceText = thread.filter((t) => t.role === 'user').map((t) => t.text).join(' / ').slice(0, 1800);
    setBusy(true);
    try {
      const res = reply.edits.length ? await applyTelecrmAiQuoteEdits(token, reply.edits, activeOperatingCompanyId, { instruction: sourceText }) : { applied: [], failed: [] };
      const done = [...res.applied];
      const failed = [...res.failed];
      for (const draft of reply.rules) {
        try {
          const saved = await saveTelecrmAiQuoteRule(token, { text: sourceText, spec: draft.spec, operatingCompanyId: activeOperatingCompanyId });
          done.push(`새 규칙: 「${saved.rule.summary}」`);
        } catch (e) {
          failed.push(`새 규칙 「${draft.spec.summary}」 — ${e instanceof Error ? e.message : '저장하지 못했어요'}`);
        }
      }
      await load();
      setThread((prev) => [
        ...prev.map((t, i) => (i === turnIndex ? { ...t, saved: true } : t)),
        {
          role: 'ai',
          text: [done.length ? `✓ 바꿨어요 — 다음 견적부터 적용돼요.\n${done.map((d) => `· ${d}`).join('\n')}` : '', failed.length ? `바꾸지 못한 것:\n${failed.map((d) => `· ${d}`).join('\n')}` : ''].filter(Boolean).join('\n\n') || '바꾼 것이 없어요.',
        },
      ]);
      if (done.length) toastOk('바꿨어요! 다음 견적부터 바로 적용돼요.');
      else toast.error('바꾸지 못했어요.');
    } catch (e) {
      toast.error(e instanceof Error ? e.message : '바꾸지 못했어요.');
    } finally {
      setBusy(false);
    }
  };

  /** 규칙으로 못 만드는 말 — 지침(자유 글)으로 저장 */
  const applyGuidelines = async (turnIndex: number) => {
    const turn = thread[turnIndex];
    if (!token || !turn?.reply || turn.reply.type !== 'guideline' || turn.saved) return;
    const reply = turn.reply;
    const sourceText = thread.filter((t) => t.role === 'user').map((t) => t.text).join(' / ').slice(0, 1800);
    setBusy(true);
    try {
      const res = await applyTelecrmAiQuoteEdits(token, [], activeOperatingCompanyId, { instruction: sourceText }, reply.guidelines);
      await load();
      setThread((prev) => [
        ...prev.map((t, i) => (i === turnIndex ? { ...t, saved: true } : t)),
        {
          role: 'ai',
          text: [
            res.applied.length ? `✓ 지침으로 기억했어요 — 다음 견적부터 참고해요.\n${res.applied.map((d) => `· ${d}`).join('\n')}` : '',
            res.failed.length ? `기억하지 못한 것:\n${res.failed.map((d) => `· ${d}`).join('\n')}` : '',
          ].filter(Boolean).join('\n\n') || '기억한 것이 없어요.',
        },
      ]);
      if (res.applied.length) toastOk('지침으로 기억했어요! 다음 견적부터 참고해요.');
      else toast.error('기억하지 못했어요.');
    } catch (e) {
      toast.error(e instanceof Error ? e.message : '기억하지 못했어요.');
    } finally {
      setBusy(false);
    }
  };

  const addField = async () => {
    const label = newField.trim();
    if (!token || !label) return;
    try {
      const res = await addTelecrmAiQuoteCheckField(token, label);
      setCheckFields((prev) => (prev.some((f) => f.id === res.item.id) ? prev : [...prev, res.item]));
      setNewField('');
      toastOk(`접수란에 「${res.item.label}」 체크 칸을 만들었어요.`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : '체크 칸을 만들지 못했어요.');
    }
  };

  const removeField = async (field: TelecrmAiQuoteCheckFieldDto) => {
    if (!token) return;
    const used = rules.filter((r) => (r.spec.condition.checks ?? []).some((l) => l.replace(/\s+/g, '') === field.label.replace(/\s+/g, '')));
    const ok = await confirmDialog({
      title: `「${field.label}」 체크 칸을 없앨까요?`,
      body: used.length ? `이 칸을 보는 규칙이 ${used.length}개 있어요. 칸을 없애면 그 규칙은 더 이상 적용되지 않아요.` : '접수란에서 이 체크 칸이 사라져요.',
      confirmLabel: '없애기',
    });
    if (!ok) return;
    try {
      await removeTelecrmAiQuoteCheckField(token, field.id);
      setCheckFields((prev) => prev.filter((f) => f.id !== field.id));
      toastOk('체크 칸을 없앴어요.');
    } catch (e) {
      toast.error(e instanceof Error ? e.message : '없애지 못했어요.');
    }
  };

  const learn = async (turnIndex: number) => {
    const turn = thread[turnIndex];
    if (!token || !turn?.reply || turn.reply.type !== 'rules' || turn.saved) return;
    const userWords = thread.filter((t) => t.role === 'user').map((t) => t.text);
    const sourceText = userWords.join(' / ').slice(0, 1800);
    setBusy(true);
    try {
      const after: TelecrmAiQuoteRuleExample[] = [];
      const savedRules: TelecrmAiQuoteRuleDto[] = [];
      let lastStatus: TelecrmAiQuoteModelStatus | null = null;
      for (const draft of turn.reply.rules) {
        const res = await saveTelecrmAiQuoteRule(token, {
          text: sourceText,
          spec: draft.spec,
          operatingCompanyId: activeOperatingCompanyId,
        });
        savedRules.push(res.rule);
        after.push(...res.examples);
        lastStatus = res.status;
      }
      if (lastStatus) setStatus(lastStatus);
      setRules((prev) => [...prev, ...savedRules]);
      // 규칙과 함께 접수란 체크 칸이 새로 생겼을 수 있다
      void fetchTelecrmAiQuoteCheckFields(token)
        .then((r) => setCheckFields(r.items))
        .catch(() => undefined);
      setThread((prev) => [
        ...prev.map((t, i) => (i === turnIndex ? { ...t, saved: true } : t)),
        {
          role: 'ai',
          text: `✓ 배웠어요! 「${savedRules.map((r) => r.summary).join('」, 「')}」 — 다음 견적부터 이렇게 계산해요.`,
          learned: after,
        },
      ]);
      toastOk('배웠어요! 다음 견적부터 바로 적용돼요.');
    } catch (e) {
      toast.error(e instanceof Error ? e.message : '저장하지 못했어요.');
    } finally {
      setBusy(false);
    }
  };

  const learnArea = async (turnIndex: number) => {
    const turn = thread[turnIndex];
    if (!token || !turn?.reply || turn.reply.type !== 'areaRules' || turn.saved) return;
    setBusy(true);
    try {
      const saved: TelecrmAreaRuleDto[] = [];
      for (const draft of turn.reply.rules) {
        const res = await saveTelecrmAreaRule(token, { spec: draft.spec, operatingCompanyId: activeOperatingCompanyId });
        saved.push(res.rule);
      }
      setAreaRules((prev) => [...prev, ...saved]);
      setThread((prev) => [
        ...prev.map((t, i) => (i === turnIndex ? { ...t, saved: true } : t)),
        { role: 'ai', text: `✓ 면적 기준을 배웠어요. 「${saved.map((row) => row.summary).join('」, 「')}」 — 다음 상담부터 바로 적용돼요.` },
      ]);
      toastOk('면적 기준을 배웠어요.');
    } catch (e) {
      toast.error(e instanceof Error ? e.message : '저장하지 못했어요.');
    } finally {
      setBusy(false);
    }
  };

  const toggleArea = async (rule: TelecrmAreaRuleDto, next: boolean) => {
    if (!token) return;
    setAreaRules((prev) => prev.map((row) => (row.id === rule.id ? { ...row, isActive: next } : row)));
    try {
      await updateTelecrmAreaRule(token, rule.id, { isActive: next }, activeOperatingCompanyId);
      toastOk(next ? '면적 기준을 켰어요.' : '면적 기준을 껐어요.');
    } catch (e) {
      setAreaRules((prev) => prev.map((row) => (row.id === rule.id ? { ...row, isActive: !next } : row)));
      toast.error(e instanceof Error ? e.message : '바꾸지 못했어요.');
    }
  };

  const removeArea = async () => {
    if (!token || !areaDelete) return;
    setBusy(true);
    setAreaPasswordError(null);
    try {
      await deleteTelecrmAreaRule(token, areaDelete.id, areaPassword);
      setAreaRules((prev) => prev.filter((row) => row.id !== areaDelete.id));
      setAreaDelete(null);
      setAreaPassword('');
      toastOk('면적 기준을 지웠어요.');
    } catch (e) {
      setAreaPasswordError(e instanceof Error ? e.message : '지우지 못했어요.');
    } finally {
      setBusy(false);
    }
  };

  const restart = () => {
    setThread([GREETING]);
    setText('');
  };

  const toggle = async (rule: TelecrmAiQuoteRuleDto, next: boolean) => {
    if (!token) return;
    setRules((prev) => prev.map((r) => (r.id === rule.id ? { ...r, isActive: next } : r)));
    try {
      const res = await updateTelecrmAiQuoteRule(token, rule.id, { isActive: next });
      setStatus(res.status);
      toastOk(next ? '규칙을 켰어요 — 다음 견적부터 적용돼요.' : '규칙을 껐어요 — 다음 견적부터 빠져요.');
    } catch (e) {
      setRules((prev) => prev.map((r) => (r.id === rule.id ? { ...r, isActive: !next } : r)));
      toast.error(e instanceof Error ? e.message : '바꾸지 못했어요.');
    }
  };

  const remove = async (rule: TelecrmAiQuoteRuleDto) => {
    if (!token) return;
    const ok = await confirmDialog({
      title: '이 규칙을 지울까요?',
      body: `「${rule.text}」\n지우면 AI 견적이 이 규칙 없이 계산돼요.`,
      confirmLabel: '지우기',
    });
    if (!ok) return;
    try {
      const res = await deleteTelecrmAiQuoteRule(token, rule.id);
      setStatus(res.status);
      setRules((prev) => prev.filter((r) => r.id !== rule.id));
      toastOk('규칙을 지웠어요.');
    } catch (e) {
      toast.error(e instanceof Error ? e.message : '지우지 못했어요.');
    }
  };

  const askQuote = async () => {
    if (!token) return;
    const pyeong = Number(ask.pyeong);
    if (!Number.isFinite(pyeong) || pyeong <= 0) {
      toast.error('평수를 넣어 주세요.');
      return;
    }
    const n = (v: string) => (v.trim() === '' ? null : Number(v));
    try {
      const res = await previewTelecrmAiQuote(token, {
        pyeong,
        roomCount: n(ask.rooms),
        bathroomCount: n(ask.baths),
        balconyCount: n(ask.balc),
        isOneRoom: ask.oneRoom,
        memoText: [ask.memo.trim(), ...ask.checks.map((l) => telecrmAiQuoteCheckTag(l))].filter(Boolean).join('\n') || null,
        propertyType: ask.type || null,
        operatingCompanyId: activeOperatingCompanyId,
      });
      setAnswer(res.quote);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : '계산하지 못했어요.');
    }
  };

  const smallField = `${crmFieldClass} h-8 !py-1 tabular-nums`;

  return (
    <SettingsCard title="AI 견적 가르치기">
      <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-fluid-xs text-slate-700">
        <span className="font-semibold text-slate-900">지금 AI 견적</span>
        <span className="ml-2">
          마지막 학습 {fmtWhen(status?.trainedAt)} · 예약 {(status?.sampleCount ?? 0).toLocaleString('ko-KR')}건으로 배움 ·
          말로 넣은 규칙 {status?.activeRuleCount ?? 0}개 켜짐
          {status && status.ruleCount > status.activeRuleCount ? ` (꺼짐 ${status.ruleCount - status.activeRuleCount}개)` : ''}
        </span>
      </div>

      <div className="flex flex-wrap items-center gap-2 text-fluid-xs text-slate-700">
        <span className="font-semibold text-slate-900">복층 추가금</span>
        <input
          value={loftWon}
          onChange={(e) => setLoftWon(e.target.value.replace(/[^\d]/g, ''))}
          inputMode="numeric"
          className="h-8 w-28 rounded-lg border border-slate-300 px-2 tabular-nums"
        />
        <span>원</span>
        <button
          type="button"
          className="h-8 rounded-lg border border-slate-300 bg-white px-2 text-slate-700 hover:bg-slate-50"
          onClick={() => {
            if (!token || !activeOperatingCompanyId) {
              toast.error('작업 브랜드를 선택해 주세요.');
              return;
            }
            const amountWon = Math.round(Number(loftWon));
            if (!Number.isFinite(amountWon) || amountWon < 0) return;
            void saveTelecrmAiQuoteLoft(token, amountWon, activeOperatingCompanyId)
              .then((saved) => {
                setLoftWon(String(saved.amountWon));
                toastOk(saved.amountWon === 0 ? '복층 추가금을 껐어요.' : '복층 추가금을 저장했어요.');
              })
              .catch((e) => toast.error(e instanceof Error ? e.message : '저장하지 못했어요.'));
          }}
        >
          저장
        </button>
        <span className="text-slate-500">0이면 더하지 않아요. 이 브랜드 견적에만 적용돼요.</span>
      </div>

      <div className="rounded-xl border border-slate-200">
        <div className="h-[min(62vh,640px)] min-h-[360px] space-y-2 overflow-y-auto p-3">
          {thread.map((turn, i) =>
            turn.role === 'user' ? (
              <div key={i} className="flex justify-end">
                <p className="max-w-[80%] whitespace-pre-wrap rounded-2xl rounded-tr-md bg-slate-900 px-3 py-1.5 text-fluid-xs text-white">
                  {turn.text}
                </p>
              </div>
            ) : (
              <div key={i} className="flex justify-start">
                <div className="max-w-[90%] rounded-2xl rounded-tl-md bg-slate-100 px-3 py-1.5 text-fluid-xs text-slate-800">
                  <p className="whitespace-pre-wrap">
                    <span className="mr-1">🤖</span>
                    {turn.text}
                  </p>
                  {turn.reply?.type === 'ask' && turn.reply.choices.length > 0 && i === thread.length - 1 ? (
                    <div className="mt-1.5 flex flex-wrap gap-1">
                      {turn.reply.choices.map((c) => (
                        <Button key={c} size="sm" className="!h-7" disabled={busy} onClick={() => void send(c)}>
                          {c}
                        </Button>
                      ))}
                    </div>
                  ) : null}
                  {turn.reply?.type === 'areaRules' ? (
                    <div className="mt-1.5 space-y-1.5">
                      {turn.reply.rules.map((draft) => (
                        <div key={draft.spec.summary} className="rounded-lg border border-sky-200 bg-white px-2.5 py-1.5">
                          <p className="font-semibold text-sky-900">{draft.preview}</p>
                          {draft.examples.map((line) => (
                            <p key={line} className="text-slate-600">
                              {line}
                            </p>
                          ))}
                        </div>
                      ))}
                      {turn.saved ? (
                        <p className="text-fluid-2xs font-semibold text-sky-800">배운 면적 기준이에요</p>
                      ) : (
                        <Button size="sm" variant="primary" disabled={busy} onClick={() => void learnArea(i)}>
                          이대로 배우기
                        </Button>
                      )}
                    </div>
                  ) : null}
                  {turn.reply?.type === 'rules' ? (
                    <div className="mt-1.5 space-y-1.5">
                      {turn.reply.rules.map((draft, k) => (
                        <div key={k} className="rounded-lg border border-emerald-200 bg-white px-2.5 py-1.5">
                          <p className="font-semibold text-emerald-800">규칙 {k + 1} · {draft.spec.summary}</p>
                          {draft.understood.map((line) => (
                            <p key={line} className="text-slate-600">
                              {line}
                            </p>
                          ))}
                          {draft.examples.length > 0 ? (
                            <>
                              <p className="mt-1 text-fluid-2xs font-semibold text-slate-500">넣으면 이렇게 바뀌어요</p>
                              <ExampleList examples={draft.examples} />
                            </>
                          ) : null}
                        </div>
                      ))}
                      {turn.reply.newFields?.length ? (
                        <p className="rounded-lg bg-amber-50 px-2.5 py-1.5 text-amber-900">
                          배우면 접수란에 체크 칸 「{turn.reply.newFields.join('」, 「')}」이(가) 새로 생겨요. 상담사가 체크하면 이 규칙이 적용돼요.
                        </p>
                      ) : null}
                      {turn.saved ? (
                        <p className="text-fluid-2xs font-semibold text-emerald-700">✓ 배운 규칙이에요</p>
                      ) : (
                        <div className="flex flex-wrap gap-1.5">
                          <Button size="sm" variant="primary" disabled={busy} onClick={() => void learn(i)}>
                            {turn.reply.rules.length > 1 ? `${turn.reply.rules.length}개 다 배우기` : '이대로 배우기'}
                          </Button>
                          <span className="self-center text-fluid-2xs text-slate-500">다르면 아래에 고칠 점을 말해 주세요</span>
                        </div>
                      )}
                    </div>
                  ) : null}
                  {turn.reply?.type === 'edits' ? (
                    <div className="mt-1.5 space-y-1.5">
                      <ul className="space-y-1 rounded-lg border border-amber-200 bg-white px-2.5 py-1.5">
                        {turn.reply.edits.map((e, k) => (
                          <li key={k} className="text-slate-800">
                            · {e.describe}
                          </li>
                        ))}
                        {turn.reply.rules.map((draft, k) => (
                          <li key={`r${k}`} className="text-slate-800">
                            · 새 규칙: 「{draft.spec.summary}」
                            {draft.examples.length > 0 ? <ExampleList examples={draft.examples} /> : null}
                          </li>
                        ))}
                      </ul>
                      {turn.reply.newFields?.length ? (
                        <p className="rounded-lg bg-amber-50 px-2.5 py-1.5 text-amber-900">접수란에 체크 칸 「{turn.reply.newFields.join('」, 「')}」이(가) 새로 생겨요.</p>
                      ) : null}
                      {turn.saved ? (
                        <p className="text-fluid-2xs font-semibold text-emerald-700">✓ 바꾼 내용이에요</p>
                      ) : (
                        <div className="flex flex-wrap gap-1.5">
                          <Button size="sm" variant="primary" disabled={busy} onClick={() => void applyEdits(i)}>
                            이대로 바꾸기
                          </Button>
                          <span className="self-center text-fluid-2xs text-slate-500">다르면 아래에 고칠 점을 말해 주세요</span>
                        </div>
                      )}
                    </div>
                  ) : null}
                  {turn.reply?.type === 'guideline' ? (
                    <div className="mt-1.5 space-y-1.5">
                      <ul className="space-y-1 rounded-lg border border-violet-200 bg-white px-2.5 py-1.5">
                        {turn.reply.guidelines.map((g, k) => (
                          <li key={k} className="text-slate-800">
                            <span className="mr-1 rounded bg-violet-50 px-1 text-fluid-3xs font-semibold text-violet-700">지침</span>
                            {g.summary}
                            <span className="ml-1 text-fluid-2xs text-slate-500">
                              — {g.text}
                              {g.operatingCompanyId ? '' : ' · 모든 브랜드'}
                            </span>
                          </li>
                        ))}
                      </ul>
                      {turn.saved ? (
                        <p className="text-fluid-2xs font-semibold text-emerald-700">✓ 기억한 내용이에요</p>
                      ) : (
                        <div className="flex flex-wrap gap-1.5">
                          <Button size="sm" variant="primary" disabled={busy} onClick={() => void applyGuidelines(i)}>
                            {turn.reply.guidelines.length > 1 ? `${turn.reply.guidelines.length}개 다 기억하기` : '이대로 기억하기'}
                          </Button>
                          <span className="self-center text-fluid-2xs text-slate-500">견적 낼 때 AI가 이 지침을 참고해 금액을 정해요</span>
                        </div>
                      )}
                    </div>
                  ) : null}
                  {turn.learned && turn.learned.length > 0 ? <ExampleList examples={turn.learned} afterOnly /> : null}
                </div>
              </div>
            ),
          )}
          {busy ? <p className="text-fluid-2xs text-slate-400">🤖 생각하는 중…</p> : null}
          <div ref={threadEndRef} />
        </div>
        <div className="flex items-end gap-1.5 border-t border-slate-200 p-2">
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                void send(text);
              }
            }}
            rows={3}
            placeholder="가격 기준을 편하게 말해 주세요 (Enter 보내기, Shift+Enter 줄바꿈)"
            className={`${crmFieldClass} min-w-0 flex-1 resize-none`}
          />
          <div className="flex shrink-0 flex-col gap-1">
            <Button size="sm" variant="primary" disabled={busy || !text.trim()} onClick={() => void send(text)}>
              보내기
            </Button>
            {thread.length > 1 ? (
              <Button size="sm" variant="quiet" className="!h-6" onClick={restart}>
                새로 시작
              </Button>
            ) : null}
          </div>
        </div>
      </div>

      <div>
        <p className="mb-1 text-fluid-xs font-semibold text-slate-800">배운 규칙 (위에서부터 적용)</p>
        {rules.length === 0 ? (
          <p className="text-fluid-2xs text-slate-500">아직 말로 넣은 규칙이 없어요. 지금은 예약 데이터로만 계산해요.</p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {rules.map((rule) => (
              <li key={rule.id} className="flex items-start gap-2 py-2">
                <OnOffSwitch checked={rule.isActive} onChange={(next) => void toggle(rule, next)} showState={false} />
                <div className={`min-w-0 flex-1 text-fluid-xs ${rule.isActive ? 'text-slate-800' : 'text-slate-400'}`}>
                  <p className="font-medium">{rule.summary}</p>
                  <p className="truncate text-fluid-2xs text-slate-500" title={rule.text}>
                    「{rule.text}」 · {rule.createdByName ?? '—'} · {fmtWhen(rule.createdAt)}
                  </p>
                </div>
                <Button size="sm" variant="quiet" className="!h-6 shrink-0 text-rose-600" onClick={() => void remove(rule)}>
                  지우기
                </Button>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div>
        <p className="mb-1 text-fluid-xs font-semibold text-slate-800">접수란 견적 체크 칸</p>
        <p className="mb-1.5 text-fluid-2xs text-slate-500">
          여기 있는 이름이 CRM 접수란에 체크 칸으로 보여요. 상담사가 체크하면 그 칸을 보는 규칙의 금액이 더해져요. 위 대화에서 「○○ 체크하면 얼마 더」라고 말해도 만들어져요.
        </p>
        <div className="flex flex-wrap items-center gap-1.5">
          {checkFields.map((f) => {
            const amounts = rules.filter((r) => r.isActive && (r.spec.condition.checks ?? []).some((l) => l.replace(/\s+/g, '') === f.label.replace(/\s+/g, '')));
            return (
              <span key={f.id} className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-50 py-0.5 pl-2.5 pr-1 text-fluid-xs text-slate-800">
                {f.label}
                <span className="text-fluid-2xs text-slate-500">{amounts.length ? `규칙 ${amounts.length}개` : '규칙 없음'}</span>
                <button type="button" aria-label={`${f.label} 없애기`} className="h-5 w-5 rounded-full text-slate-400 hover:bg-slate-200 hover:text-rose-600" onClick={() => void removeField(f)}>
                  ×
                </button>
              </span>
            );
          })}
          <input
            value={newField}
            onChange={(e) => setNewField(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.nativeEvent.isComposing) void addField();
            }}
            maxLength={30}
            placeholder="새 체크 칸 이름"
            className="h-8 w-36 rounded-lg border border-slate-300 px-2 text-fluid-xs"
          />
          <Button size="sm" disabled={!newField.trim()} onClick={() => void addField()}>
            칸 만들기
          </Button>
        </div>
      </div>

      <div>
        <p className="mb-1 text-fluid-xs font-semibold text-slate-800">면적 기준 · 쌓인 사례 {areaCaseCount}건</p>
        {areaRules.length === 0 ? (
          <p className="text-fluid-2xs text-slate-500">아직 배운 면적 기준이 없어요. 아파트는 공급, 그 외는 전용으로 봅니다.</p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {areaRules.map((rule) => (
              <li key={rule.id} className="flex items-start gap-2 py-2">
                <OnOffSwitch checked={rule.isActive} onChange={(next) => void toggleArea(rule, next)} showState={false} />
                <p className={`min-w-0 flex-1 text-fluid-xs ${rule.isActive ? 'text-slate-800' : 'text-slate-400'}`}>{rule.summary}</p>
                <Button size="sm" variant="quiet" className="!h-6 shrink-0 text-rose-600" onClick={() => setAreaDelete(rule)}>
                  지우기
                </Button>
              </li>
            ))}
          </ul>
        )}
      </div>

      <DeletePasswordModal
        open={areaDelete != null}
        title="이 면적 기준을 지울까요?"
        description={areaDelete ? `「${areaDelete.summary}」` : undefined}
        busy={busy}
        password={areaPassword}
        error={areaPasswordError}
        onPasswordChange={setAreaPassword}
        onConfirm={() => void removeArea()}
        onClose={() => {
          setAreaDelete(null);
          setAreaPassword('');
          setAreaPasswordError(null);
        }}
      />

      <div className="rounded-xl border border-slate-200 p-3">
        <p className="mb-1.5 text-fluid-xs font-semibold text-slate-800">직접 물어보기 — 이 집이면 AI 견적은?</p>
        <div className="flex flex-wrap items-end gap-1.5 text-fluid-2xs text-slate-600">
          <label className="w-16">
            평수
            <input className={smallField} inputMode="numeric" value={ask.pyeong} onChange={(e) => setAsk({ ...ask, pyeong: e.target.value })} />
          </label>
          <label className="w-14">
            방
            <input className={smallField} inputMode="numeric" value={ask.rooms} onChange={(e) => setAsk({ ...ask, rooms: e.target.value })} />
          </label>
          <label className="w-14">
            화장실
            <input className={smallField} inputMode="numeric" value={ask.baths} onChange={(e) => setAsk({ ...ask, baths: e.target.value })} />
          </label>
          <label className="w-14">
            베란다
            <input className={smallField} inputMode="numeric" value={ask.balc} onChange={(e) => setAsk({ ...ask, balc: e.target.value })} />
          </label>
          <label className="w-28">
            건물 유형
            <select className={smallField} value={ask.type} onChange={(e) => setAsk({ ...ask, type: e.target.value })}>
              <option value="">상관없음</option>
              {propertyOptions.propertyTypes.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </label>
          <OnOffSwitch checked={ask.oneRoom} onChange={(next) => setAsk({ ...ask, oneRoom: next })} label="원룸" showState={false} />
          <label className="w-40">
            메모에 적힌 말
            <input className={`${crmFieldClass} h-8 !py-1`} placeholder="예) 곰팡이 심함" value={ask.memo} onChange={(e) => setAsk({ ...ask, memo: e.target.value })} />
          </label>
          {checkFields
            .filter((f) => f.isActive)
            .map((f) => (
              <label key={f.id} className="inline-flex h-8 items-center gap-1 text-slate-700">
                <input
                  type="checkbox"
                  className="border-slate-300"
                  checked={ask.checks.includes(f.label)}
                  onChange={(e) => setAsk({ ...ask, checks: e.target.checked ? [...ask.checks, f.label] : ask.checks.filter((l) => l !== f.label) })}
                />
                {f.label}
              </label>
            ))}
          <Button size="sm" variant="primary" onClick={() => void askQuote()}>
            계산
          </Button>
        </div>
        {answer !== undefined ? (
          answer ? (
            <div className="mt-2 rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-2 text-fluid-xs">
              <p>
                <span className="font-semibold">AI 견적</span>{' '}
                <span className="text-fluid-base font-bold tabular-nums text-slate-900">{formatWon(answer.amountWon)}</span>
              </p>
              <ul className="mt-1 space-y-0.5">
                {answer.parts.map((part, i) => (
                  <li key={`${part.label}-${i}`} className="flex gap-2 tabular-nums text-slate-700">
                    <span className="min-w-0 flex-1 truncate">
                      {part.rule ? '📌 ' : ''}
                      {part.label}
                    </span>
                    <span className="font-semibold">
                      {i === 0 ? formatWon(part.amountWon) : `${part.amountWon > 0 ? '+' : '−'}${formatWon(Math.abs(part.amountWon))}`}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            <p className="mt-2 text-fluid-2xs text-slate-500">배울 예약이 없어 계산할 수 없어요.</p>
          )
        ) : null}
      </div>
    </SettingsCard>
  );
}
