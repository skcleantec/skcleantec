import { useEffect, useState } from 'react';
import { getToken } from '../../../stores/auth';
import { toast, confirmDialog } from '../../../components/ui/Toast';
import { Button } from '../../../components/ui/Button';
import { fetchTelecrmQuoteCrewLearningHints } from '../../../api/telecrmQuoteCrewLearning';
import { resolveTelecrmSoomgoQuoteAutoMessageForSend } from '../../../api/telecrmSoomgoMessagePresets';
import { applySoomgoQuotePlaceholdersToSteps } from '@shared/telecrmSoomgoQuotePlaceholders';
import type { SoomgoMessageStep } from '@shared/soomgoMessagePresets';
import type { TelecrmAiQuote } from '@shared/telecrmQuoteCrewLearning';
import { FIELD_INPUT } from './aiBotShared';

/** 요청서·지역 한 줄에서 평수를 찾는다 — 「평수: 24평형」 「34평」 */
export function pyeongFromRequest(text: string | null | undefined): string {
  const m = (text ?? '').match(/(\d{1,3}(?:\.\d)?)\s*평/);
  return m ? m[1] : '';
}

const won = (n: number) => `${n.toLocaleString('ko-KR')}원`;

/**
 * 대화 창의 「견적」 칸 — CRM 과 같은 AI 견적가를 보여 주고, CRM 「견적보내기」 서식으로 이 고객 숨고 방에 보낸다.
 * 평수는 요청서에서 읽고, 고칠 수 있다.
 */
export function AiBotRoomQuote({
  brandId,
  customerLabel,
  requestInfo,
  meta,
  busy,
  onSend,
}: {
  brandId: string | null;
  customerLabel: string;
  requestInfo: string | null;
  meta: string | null;
  busy: boolean;
  onSend: (steps: SoomgoMessageStep[], done: string) => Promise<void>;
}) {
  const [pyeong, setPyeong] = useState(() => pyeongFromRequest(requestInfo) || pyeongFromRequest(meta));
  const [ai, setAi] = useState<TelecrmAiQuote | null>(null);
  const [aiState, setAiState] = useState<'idle' | 'loading' | 'none' | 'error'>('idle');
  const [amount, setAmount] = useState('');
  const [touched, setTouched] = useState(false);

  useEffect(() => {
    const p = pyeongFromRequest(requestInfo) || pyeongFromRequest(meta);
    if (p) setPyeong((cur) => cur || p);
  }, [requestInfo, meta]);

  // 평수가 정해지면 AI 견적가를 받아 온다(빠른 답 → 지침 반영 답)
  useEffect(() => {
    const t = getToken();
    const n = parseFloat(pyeong);
    if (!t || !Number.isFinite(n) || n <= 0) {
      setAi(null);
      setAiState('idle');
      return;
    }
    let alive = true;
    setAiState('loading');
    const query = { pyeong, memoText: requestInfo ?? '', address: meta ?? '', operatingCompanyId: brandId ?? undefined };
    const timer = window.setTimeout(() => {
      void fetchTelecrmQuoteCrewLearningHints(t, { ...query, judge: false })
        .then(async (h) => {
          if (!alive) return;
          setAi(h.quote ?? null);
          setAiState(h.quote ? 'idle' : 'none');
          if (h.quote?.judgePending) {
            const j = await fetchTelecrmQuoteCrewLearningHints(t, { ...query, judge: true }).catch(() => null);
            if (alive && j?.quote) setAi(j.quote);
          }
        })
        .catch(() => alive && setAiState('error'));
    }, 400);
    return () => {
      alive = false;
      window.clearTimeout(timer);
    };
  }, [pyeong, requestInfo, meta, brandId]);

  // 금액칸을 고치지 않았으면 AI 견적가로 채운다
  useEffect(() => {
    if (!touched && ai?.amountWon) setAmount(String(ai.amountWon));
  }, [ai?.amountWon, touched]);

  const total = Number(amount.replace(/[^\d]/g, ''));
  const send = async () => {
    const t = getToken();
    if (!t || !(total > 0)) return;
    try {
      const { item: preset } = await resolveTelecrmSoomgoQuoteAutoMessageForSend(t, brandId);
      if (!preset?.isActive || !preset.steps.length) {
        toast.error('견적보내기 서식이 꺼져 있거나 없어요. CRM 설정 → 숨고 프리셋 → 자동메시지에서 켜 주세요.');
        return;
      }
      const name = customerLabel && customerLabel !== '고객' ? customerLabel : '';
      const steps = applySoomgoQuotePlaceholdersToSteps(preset.steps, { customerName: name, nickname: name, quoteTotalWon: total, paybackWon: preset.paybackWon, pyeong });
      const preview = steps
        .map((s) => (s.type === 'text' ? s.text : `(사진 ${s.urls.length}장)`))
        .join('\n\n')
        .slice(0, 600);
      const ok = await confirmDialog({ title: `${won(total)} 견적을 보낼까요?`, body: preview, confirmLabel: '견적보내기' });
      if (!ok) return;
      await onSend(steps, `${won(total)} 견적을 보냈어요.`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : '견적을 보내지 못했어요.');
    }
  };

  return (
    <div className="flex flex-col gap-2">
      <h3 className="text-fluid-sm font-bold text-slate-900">견적</h3>
      <div className="flex flex-wrap items-center gap-2">
        <label className="flex items-center gap-1.5 text-fluid-xs text-slate-600">
          평수
          <input value={pyeong} onChange={(e) => setPyeong(e.target.value.replace(/[^\d.]/g, '').slice(0, 5))} inputMode="decimal" className={`${FIELD_INPUT} w-16`} aria-label="평수" />
        </label>
        <span className="text-fluid-xs text-slate-600">
          AI 견적가{' '}
          <b className="tabular-nums text-slate-900">
            {aiState === 'loading' && !ai ? '계산 중…' : ai ? won(ai.amountWon) : aiState === 'none' ? '배운 예약이 없어요' : aiState === 'error' ? '못 불러왔어요' : '평수를 넣어 주세요'}
          </b>
        </span>
      </div>
      {ai?.parts?.length ? (
        <p className="text-fluid-2xs leading-relaxed text-slate-500">{ai.parts.map((p) => `${p.label} ${p.amountWon > 0 && p !== ai.parts[0] ? '+' : ''}${won(p.amountWon)}`).join(' · ')}</p>
      ) : null}
      <div className="flex flex-wrap items-center gap-2">
        <input
          value={amount ? Number(amount.replace(/[^\d]/g, '') || 0).toLocaleString('ko-KR') : ''}
          onChange={(e) => {
            setAmount(e.target.value.replace(/[^\d]/g, '').slice(0, 9));
            setTouched(true);
          }}
          inputMode="numeric"
          placeholder="보낼 견적 금액"
          aria-label="보낼 견적 금액"
          className={`${FIELD_INPUT} w-32 text-right`}
        />
        <span className="text-fluid-xs text-slate-500">원</span>
        <Button size="sm" variant="primary" disabled={busy || !(total > 0)} onClick={() => void send()}>
          견적보내기
        </Button>
        {touched && ai ? (
          <Button
            size="sm"
            variant="quiet"
            onClick={() => {
              setAmount(String(ai.amountWon));
              setTouched(false);
            }}
          >
            AI 견적가로
          </Button>
        ) : null}
      </div>
    </div>
  );
}
