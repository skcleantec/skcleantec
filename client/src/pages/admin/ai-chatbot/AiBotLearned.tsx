import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { getToken } from '../../../stores/auth';
import { toast } from '../../../components/ui/Toast';
import { LearnedBoard, type LearnedRow } from '../../../components/learned/LearnedBoard';
import { AI_CHATBOT_RULE_KIND_LABEL, aiChatbotExtraAmountText, describeAiChatbotChange, type AiChatbotChange } from '@shared/aiChatbot';
import { fetchAiBotExampleStats, fetchAiBotLearnLog, teachAiBot, type AiBotLearnLog } from '../../../api/aiChatbot';
import { CARD, type AiBotCtx } from './aiBotShared';

function won(n: number): string {
  return `${n.toLocaleString('ko-KR')}원`;
}

/**
 * 학습 내용 — 지금 봇이 배운 것을 한눈에 보는 정리표(가격·추가·설명)와 히스토리.
 * 표의 줄을 누르면 팝업에서 「이렇게 바꿔 줘」로 고치고, 그 항목이 바뀌어 온 기록을 본다.
 */
export function AiBotLearned({ ctx }: { ctx: AiBotCtx }) {
  const { brand, brandId, brandName, canEdit, applyChanges } = ctx;
  const [logs, setLogs] = useState<AiBotLearnLog[]>([]);

  const reload = useCallback(async () => {
    const t = getToken();
    if (!t || !brandId) return;
    try {
      setLogs((await fetchAiBotLearnLog(t, brandId)).items);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : '학습 기록을 불러오지 못했어요.');
    }
  }, [brandId]);
  // 설정이 바뀌면(말로 가르치기·다른 화면에서 저장) 기록도 다시 읽는다
  useEffect(() => {
    void reload();
  }, [brand, reload]);

  const rows = useMemo<LearnedRow[]>(() => {
    const out: LearnedRow[] = [];
    const p = brand.pricing;
    out.push({ key: 'payback', part: 'price', name: '리뷰 페이백', cond: p.payback > 0 ? p.paybackWhen || undefined : undefined, amount: p.payback > 0 ? won(p.payback) : '안내하지 않음' });
    for (const r of p.rows) out.push({ key: `row:${r.label.replace(/\s+/g, '')}`, part: 'price', name: r.label, amount: won(r.price) });
    for (const x of p.extras) out.push({ key: `extra:${x.id}`, part: 'extra', name: x.when, cond: x.note || undefined, amount: aiChatbotExtraAmountText(x), off: !x.on });
    for (const r of brand.rules) {
      out.push({ key: `rule:${r.id}`, part: 'explain', name: r.title, cond: `${AI_CHATBOT_RULE_KIND_LABEL[r.kind]} · ${r.body}`, off: !r.on, readOnly: r.locked ? '끌 수 없는 규칙이라 고칠 수 없어요.' : undefined });
    }
    for (const n of brand.notes) out.push({ key: `note:${n.id}`, part: 'explain', name: n.text, cond: '말로 가르친 것' });
    if (p.memo.trim()) out.push({ key: 'memo', part: 'explain', name: p.memo, cond: '금액 계산할 때 지킬 것' });
    return out;
  }, [brand]);

  // 상담사 답이 몇 건 쌓였는지
  const [human, setHuman] = useState<number | null>(null);
  useEffect(() => {
    const t = getToken();
    if (!t || !brandId) return;
    let alive = true;
    void fetchAiBotExampleStats(t, brandId)
      .then((r) => {
        if (alive) setHuman(r.human);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [brandId]);

  return (
    <section className={`${CARD} flex flex-col gap-3 p-5`}>
      <h2 className="text-fluid-base font-bold text-slate-900">{brandName} 봇이 지금 배운 내용</h2>
      {human != null ? (
        <p className="text-fluid-xs leading-relaxed text-slate-700">
          상담사가 직접 보낸 답 <b className="tabular-nums text-slate-900">{human.toLocaleString('ko-KR')}건</b>이 쌓여 있어요. 봇은 초안을 쓸 때마다 이 가운데 지금 고객 말과 가장 비슷한 답 30건을 골라 본보기로 참고해요. 답은 지워지지 않고 계속 쌓여요.
        </p>
      ) : null}
      <LearnedBoard<AiChatbotChange[]>
        rows={rows}
        logs={logs}
        canEdit={canEdit}
        partHelp={{ price: '평수별 금액은 「학습 자료」의 견적 기준 문서에 있으면 여기에는 나오지 않아요', extra: '화면 아래 「말로 가르치기」로 알려 주세요' }}
        propose={async (row, instruction) => {
          const t = getToken();
          if (!t) return null;
          const ask = `학습 내용 목록에서 아래 한 항목을 고쳐 달라는 말이야. 다른 항목은 건드리지 마.\n[항목] ${row.name}${row.amount ? ` ${row.amount}` : ''}${row.cond ? ` (${row.cond})` : ''}\n[이렇게 바꿔] ${instruction}`;
          const r = await teachAiBot(t, brandId, [{ role: 'user', text: ask }]);
          return { reply: r.reply, changes: r.changes.map((c) => describeAiChatbotChange(c, brand)), payload: r.changes };
        }}
        apply={(row, changes, instruction) => applyChanges(changes, '고친 내용을 적용했어요.', { source: '학습 내용', instruction: `${row.name}${row.amount ? ` ${row.amount}` : ''} → ${instruction}` })}
        footer={
          <p className="text-fluid-2xs text-slate-500">
            CRM 견적 봇(AI 견적)이 배운 내용은{' '}
            <Link to="/admin/crm/settings/quote-learning" className="font-semibold text-slate-700 underline hover:no-underline">
              텔레CRM 설정 › AI 견적 학습
            </Link>
            에서 같은 방식으로 볼 수 있어요.
          </p>
        }
      />
    </section>
  );
}
