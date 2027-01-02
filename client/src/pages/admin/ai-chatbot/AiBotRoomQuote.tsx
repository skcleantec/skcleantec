import { useEffect, useMemo, useState } from 'react';
import { getToken } from '../../../stores/auth';
import { toast, confirmDialog } from '../../../components/ui/Toast';
import { Button } from '../../../components/ui/Button';
import { CrmQuoteLearningHintBanner, type CrmQuoteLearningContext } from '../../../components/crm/pricing/CrmQuoteLearningHintBanner';
import { resolveTelecrmSoomgoQuoteAutoMessageForSend, resolveTelecrmSoomgoQuoteSetForSend } from '../../../api/telecrmSoomgoMessagePresets';
import { applySoomgoQuotePlaceholdersToSteps } from '@shared/telecrmSoomgoQuotePlaceholders';
import type { SoomgoMessageStep } from '@shared/soomgoMessagePresets';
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
  facts,
  busy,
  onSend,
  channelLabel = '숨고',
}: {
  /** 보낼 곳 — 숨고 · 미소 */
  channelLabel?: string;
  brandId: string | null;
  customerLabel: string;
  requestInfo: string | null;
  meta: string | null;
  /** 봇이 견적에 쓰는 집 정보(방·화장실·건물) — 있으면 AI 견적을 봇과 같은 조건으로 계산한다 */
  facts?: { pyeong: number | null; propertyType: string | null; isOneRoom: boolean; roomCount: number | null; bathroomCount: number | null; balconyCount: number | null; loft: boolean | null; region: string | null; areaReason?: string | null } | null;
  busy: boolean;
  onSend: (steps: SoomgoMessageStep[], done: string, label?: string) => Promise<void>;
}) {
  const [pyeong, setPyeong] = useState(() => (facts?.pyeong != null ? String(facts.pyeong) : '') || pyeongFromRequest(requestInfo) || pyeongFromRequest(meta));
  const [amount, setAmount] = useState('');
  const [preview, setPreview] = useState<SoomgoMessageStep[] | null>(null);
  const [previewBusy, setPreviewBusy] = useState(false);
  // 「견적 세트」 뒤 문구 — 이 브랜드에 켜 둔 것이 있을 때만 단추를 보인다(예: SK클린텍)
  const [setSteps, setSetSteps] = useState<SoomgoMessageStep[] | null>(null);
  useEffect(() => {
    const t = getToken();
    if (!t || !brandId) {
      setSetSteps(null);
      return;
    }
    let alive = true;
    resolveTelecrmSoomgoQuoteSetForSend(t, brandId)
      .then((r) => alive && setSetSteps(r.item?.steps.length ? r.item.steps : null))
      .catch(() => alive && setSetSteps(null));
    return () => {
      alive = false;
    };
  }, [brandId]);

  useEffect(() => {
    const p = (facts?.pyeong != null ? String(facts.pyeong) : '') || pyeongFromRequest(requestInfo) || pyeongFromRequest(meta);
    if (p) setPyeong((cur) => cur || p);
  }, [requestInfo, meta, facts?.pyeong]);

  // CRM 「AI 견적」 칸과 같은 조건 — 평수·요청서(메모)·지역·브랜드
  const context: CrmQuoteLearningContext = useMemo(
    () => ({
      pyeong,
      memoText: requestInfo ?? '',
      address: facts?.region ?? meta ?? '',
      operatingCompanyId: brandId ?? undefined,
      // 봇과 같은 조건 — 방·화장실·베란다·건물·원룸·복층
      ...(facts?.roomCount != null ? { roomCount: String(facts.roomCount) } : {}),
      ...(facts?.bathroomCount != null ? { bathroomCount: String(facts.bathroomCount) } : {}),
      ...(facts?.balconyCount != null ? { balconyCount: String(facts.balconyCount) } : {}),
      ...(facts?.propertyType ? { propertyType: facts.propertyType } : {}),
      ...(facts?.isOneRoom ? { isOneRoom: true } : {}),
      ...(facts?.loft != null ? { oneRoomLoft: facts.loft } : {}),
    }),
    [pyeong, requestInfo, meta, brandId, facts],
  );

  const total = Number(amount.replace(/[^\d]/g, ''));
  // 금액·평수가 바뀌면 미리보기는 다시 만들게 닫는다
  useEffect(() => setPreview(null), [total, pyeong]);

  /** CRM 견적보내기 서식에 이 고객·금액을 채운 글. withSet 이면 뒤에 「견적 세트」 문구를 이어 붙인다 */
  const build = async (withSet = false): Promise<SoomgoMessageStep[] | null> => {
    const t = getToken();
    if (!t || !(total > 0)) return null;
    const { item: preset } = await resolveTelecrmSoomgoQuoteAutoMessageForSend(t, brandId);
    if (!preset?.isActive || !preset.steps.length) {
      toast.error('견적보내기 서식이 꺼져 있거나 없어요. CRM 설정 → 숨고 프리셋 → 자동메시지에서 켜 주세요.');
      return null;
    }
    const name = customerLabel && customerLabel !== '고객' ? customerLabel : '';
    const vars = { customerName: name, nickname: name, quoteTotalWon: total, paybackWon: preset.paybackWon, pyeong };
    const head = applySoomgoQuotePlaceholdersToSteps(preset.steps, vars);
    return withSet && setSteps ? [...head, ...applySoomgoQuotePlaceholdersToSteps(setSteps, vars)] : head;
  };

  const showPreview = async () => {
    if (preview) return setPreview(null);
    setPreviewBusy(true);
    try {
      setPreview(await build());
    } catch (e) {
      toast.error(e instanceof Error ? e.message : '미리보기를 만들지 못했어요.');
    } finally {
      setPreviewBusy(false);
    }
  };

  const send = async (withSet = false) => {
    try {
      const steps = await build(withSet);
      if (!steps) return;
      const ok = await confirmDialog({
        title: withSet ? `${won(total)} 견적 세트를 보낼까요?` : `${won(total)} 견적을 보낼까요?`,
        body: withSet
          ? `${customerLabel} 님 ${channelLabel} 채팅방으로 견적 서식 뒤에 세트 문구 ${setSteps?.length ?? 0}개를 이어서 보내요(메시지 ${steps.length}개).`
          : `${customerLabel} 님 ${channelLabel} 채팅방으로 견적보내기 서식을 보내요. 보낼 글은 「미리보기」로 볼 수 있어요.`,
        confirmLabel: withSet ? '견적 세트 보내기' : '견적보내기',
      });
      if (!ok) return;
      await onSend(steps, withSet ? `${won(total)} 견적 세트를 보냈어요.` : `${won(total)} 견적을 보냈어요.`, `${withSet ? '세트 ' : ''}${won(total)}${pyeong ? ` · ${pyeong}평` : ''}`);
      setPreview(null);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : '견적을 보내지 못했어요.');
    }
  };

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="text-fluid-sm font-bold text-slate-900">견적</h3>
        <span className="flex-1" />
        <label className="flex items-center gap-1.5 text-fluid-xs text-slate-600">
          평수
          <input value={pyeong} onChange={(e) => setPyeong(e.target.value.replace(/[^\d.]/g, '').slice(0, 5))} inputMode="decimal" className={`${FIELD_INPUT} w-16`} aria-label="평수" />
        </label>
      </div>
      {/* 면적을 바꿔 읽었거나(84㎡→34평) 고객에게 공급·전용을 확인 중이면 그 근거 — 봇 초안과 같은 해석 */}
      {facts?.areaReason ? (
        <p className="text-fluid-2xs leading-snug text-amber-800" aria-label="면적 해석 근거">
          {facts.areaReason}
        </p>
      ) : null}
      {/* CRM 「AI 견적」 칸 그대로 — 「AI 견적 넣기」를 누르면 아래 금액칸에 들어간다 */}
      <div className="rounded-xl bg-amber-50/60 px-2 py-1.5 ring-1 ring-inset ring-amber-100">
        <CrmQuoteLearningHintBanner context={context} onApplyRecommended={({ amountWon }) => setAmount(String(amountWon))} fixedAmountWon={total > 0 ? total : null} />
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <input
          value={amount ? Number(amount.replace(/[^\d]/g, '') || 0).toLocaleString('ko-KR') : ''}
          onChange={(e) => setAmount(e.target.value.replace(/[^\d]/g, '').slice(0, 9))}
          inputMode="numeric"
          placeholder="보낼 견적 금액"
          aria-label="보낼 견적 금액"
          className={`${FIELD_INPUT} w-32 text-right`}
        />
        <span className="text-fluid-xs text-slate-500">원</span>
        <Button size="sm" disabled={!(total > 0) || previewBusy} onClick={() => void showPreview()} aria-expanded={Boolean(preview)}>
          {previewBusy ? '만드는 중…' : preview ? '미리보기 닫기' : '미리보기'}
        </Button>
        <Button size="sm" variant="primary" disabled={busy || !(total > 0)} onClick={() => void send()}>
          견적보내기
        </Button>
        {setSteps ? (
          <Button size="sm" variant="primary" disabled={busy || !(total > 0)} onClick={() => void send(true)} title={`견적 서식 + 세트 문구 ${setSteps.length}개를 이어서 보내요`}>
            견적 세트
          </Button>
        ) : null}
      </div>
      {preview ? (
        <div aria-label="보낼 견적 미리보기" className="flex max-h-72 flex-col gap-1.5 overflow-y-auto rounded-xl bg-canvas p-2.5">
          {preview.map((st, i) =>
            st.type === 'text' ? (
              <p key={i} className="max-w-[92%] self-end whitespace-pre-wrap rounded-xl bg-slate-900 px-2.5 py-1.5 text-fluid-xs leading-relaxed text-white">
                {st.text}
              </p>
            ) : (
              <div key={i} className="flex max-w-[92%] flex-wrap justify-end gap-1 self-end">
                {st.urls.map((u) => (
                  <img key={u} src={u} alt="" className="size-20 rounded-lg object-cover" />
                ))}
              </div>
            ),
          )}
          <p className="self-center text-fluid-2xs text-slate-500">이 글이 이 순서대로 {channelLabel} 채팅방에 가요.</p>
        </div>
      ) : null}
    </div>
  );
}
