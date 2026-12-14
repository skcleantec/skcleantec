import { useCallback, useEffect, useMemo, useState } from 'react';
import type { TelecrmAiQuoteChatReply, TelecrmAiQuoteCheckFieldDto, TelecrmAiQuoteLearnLogDto, TelecrmAiQuoteRuleDto } from '@shared/telecrmQuoteCrewLearning';
import { telecrmAiQuoteRulePart } from '@shared/telecrmQuoteCrewLearning';
import type { TelecrmAreaRuleDto } from '@shared/telecrmAreaResolve';
import { getToken } from '../../../stores/auth';
import {
  TELECRM_AI_QUOTE_CHANGED_EVENT,
  applyTelecrmAiQuoteEdits,
  chatTelecrmAiQuoteRule,
  fetchTelecrmAiQuoteBaseRows,
  fetchTelecrmAiQuoteCheckFields,
  fetchTelecrmAiQuoteLearnLog,
  fetchTelecrmAiQuoteLoft,
  fetchTelecrmAiQuoteRules,
  fetchTelecrmAreaRules,
  notifyTelecrmAiQuoteChanged,
  saveTelecrmAiQuoteRule,
  type TelecrmAiQuoteBaseRowDto,
} from '../../../api/telecrmQuoteCrewLearning';
import { useCrmWorkBrand } from '../../../hooks/useCrmWorkBrand';
import { LearnedBoard, type LearnedProposal, type LearnedRow } from '../../learned/LearnedBoard';
import { toast } from '../../ui/Toast';
import { SettingsCard } from './DeletePasswordModal';
import { formatWon } from './telecrmSettingsUi';

function sameLabel(a: string, b: string): boolean {
  return a.replace(/\s+/g, '') === b.replace(/\s+/g, '');
}
function ruleAmount(rule: TelecrmAiQuoteRuleDto): string {
  const a = rule.spec.action;
  const won = formatWon(Math.abs(a.amountWon));
  return a.kind === 'min' ? `최소 ${won}` : a.kind === 'max' ? `최대 ${won}` : a.kind === 'add' ? `${a.amountWon >= 0 ? '+' : '−'}${won}` : a.kind === 'perPyeong' ? `평당 ${won}` : won;
}
/** 규칙 이름에서 금액 부분을 뺀 조건 글 (예: 「✔확장형 베란다 +2만원」 → 「✔확장형 베란다」) */
function ruleCond(rule: TelecrmAiQuoteRuleDto): string {
  return rule.summary.replace(/\s*(최소|최대|평당)?\s*[+−-]?[\d,.]+만?원$/, '').trim() || rule.summary;
}

/**
 * 설정 → AI 견적 학습 — 지금 배운 내용을 한눈에 보는 정리표(가격·추가·설명)와 히스토리.
 * 표의 줄을 누르면 팝업에서 「이렇게 바꿔 줘」로 고치고, 그 항목이 바뀌어 온 기록을 본다.
 */
export function CrmAiQuoteLearnedSection() {
  const token = getToken();
  const { activeOperatingCompanyId } = useCrmWorkBrand();
  const [rules, setRules] = useState<TelecrmAiQuoteRuleDto[]>([]);
  const [baseRows, setBaseRows] = useState<TelecrmAiQuoteBaseRowDto[]>([]);
  const [fields, setFields] = useState<TelecrmAiQuoteCheckFieldDto[]>([]);
  const [areaRules, setAreaRules] = useState<TelecrmAreaRuleDto[]>([]);
  const [loftWon, setLoftWon] = useState(30000);
  const [logs, setLogs] = useState<TelecrmAiQuoteLearnLogDto[]>([]);

  const load = useCallback(async () => {
    if (!token) return;
    try {
      const [r, b, f, a, loft, log] = await Promise.all([
        fetchTelecrmAiQuoteRules(token),
        fetchTelecrmAiQuoteBaseRows(token),
        fetchTelecrmAiQuoteCheckFields(token),
        fetchTelecrmAreaRules(token, activeOperatingCompanyId),
        fetchTelecrmAiQuoteLoft(token, activeOperatingCompanyId),
        fetchTelecrmAiQuoteLearnLog(token),
      ]);
      setRules(r.items);
      setBaseRows(b.items);
      setFields(f.items);
      setAreaRules(a.items);
      setLoftWon(loft.amountWon);
      setLogs(log.items);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : '학습 내용을 불러오지 못했어요.');
    }
  }, [token, activeOperatingCompanyId]);

  useEffect(() => {
    void load();
  }, [load]);
  useEffect(() => {
    const on = () => void load();
    window.addEventListener(TELECRM_AI_QUOTE_CHANGED_EVENT, on);
    return () => window.removeEventListener(TELECRM_AI_QUOTE_CHANGED_EVENT, on);
  }, [load]);

  const rows = useMemo<LearnedRow[]>(() => {
    const out: LearnedRow[] = [];
    for (const row of baseRows) {
      out.push({ key: `base:${row.id}`, part: 'price', name: `기준표 · ${row.label}`, cond: row.condition, amount: `${row.kind === 'perPyeong' ? '평당 ' : ''}${formatWon(row.amountWon)}`, off: !row.isActive });
    }
    for (const rule of rules) {
      out.push({ key: `rule:${rule.id}`, part: telecrmAiQuoteRulePart(rule.spec), name: `말로 넣은 규칙 · ${ruleCond(rule)}`, cond: `시킨 말: ${rule.text}`, amount: ruleAmount(rule), off: !rule.isActive });
    }
    out.push({ key: 'loft', part: 'extra', name: '복층 추가금', cond: '접수란 「복층」 체크 또는 메모에 복층이 있을 때', amount: loftWon === 0 ? '더하지 않음' : `+${formatWon(loftWon)}` });
    for (const f of fields) {
      const using = rules.filter((r) => r.isActive && (r.spec.condition.checks ?? []).some((l) => sameLabel(l, f.label)));
      out.push({ key: `field:${f.label.replace(/\s+/g, '')}`, part: 'extra', name: `접수란 체크 칸 「${f.label}」`, cond: using.length ? `이 칸을 보는 규칙 ${using.length}개` : '아직 이 칸을 보는 규칙이 없어요', amount: using.length === 1 ? ruleAmount(using[0]) : undefined });
    }
    for (const a of areaRules) {
      out.push({ key: `area:${a.id}`, part: 'explain', name: a.summary, cond: '면적 기준', off: !a.isActive, readOnly: '면적 기준은 아래 「AI 견적 가르치기」에서 새로 말해 주거나 끄고 지울 수 있어요.' });
    }
    return out;
  }, [baseRows, rules, fields, areaRules, loftWon]);

  return (
    <SettingsCard title="AI 견적이 지금 배운 내용">
      <LearnedBoard<TelecrmAiQuoteChatReply>
        rows={rows}
        logs={logs}
        canEdit
        partHelp={{ explain: '평수를 어떻게 읽을지 정한 면적 기준' }}
        propose={async (row, instruction): Promise<LearnedProposal<TelecrmAiQuoteChatReply> | null> => {
          if (!token) return null;
          const ask = `학습 내용 목록에서 아래 한 항목을 고쳐 달라는 말이에요. 다른 항목은 건드리지 말고, 이미 있는 것은 새로 만들지 말고 고쳐 주세요.\n[항목] ${row.name}${row.amount ? ` ${row.amount}` : ''}${row.cond ? ` (${row.cond.slice(0, 300)})` : ''}\n[이렇게 바꿔] ${instruction}`;
          const reply = await chatTelecrmAiQuoteRule(token, [{ role: 'user', text: ask }], activeOperatingCompanyId);
          const changes =
            reply.type === 'edits'
              ? [...reply.edits.map((e) => e.describe), ...reply.rules.map((d) => `새 규칙: 「${d.spec.summary}」`)]
              : reply.type === 'rules'
                ? reply.rules.map((d) => `새 규칙: 「${d.spec.summary}」`)
                : [];
          return {
            reply: reply.type === 'areaRules' ? '면적 이야기는 아래 「AI 견적 가르치기」 대화에서 말해 주세요.' : reply.reply,
            changes,
            choices: reply.type === 'ask' ? reply.choices : undefined,
            payload: reply,
          };
        }}
        apply={async (row, reply, instruction) => {
          if (!token) return false;
          const said = `${row.name}${row.amount ? ` ${row.amount}` : ''} → ${instruction}`;
          const done: string[] = [];
          const failed: string[] = [];
          try {
            if (reply.type === 'edits' && reply.edits.length) {
              const res = await applyTelecrmAiQuoteEdits(token, reply.edits, activeOperatingCompanyId, { learnSource: '학습 내용', instruction: said });
              done.push(...res.applied);
              failed.push(...res.failed);
            }
            for (const draft of reply.type === 'edits' || reply.type === 'rules' ? reply.rules : []) {
              const saved = await saveTelecrmAiQuoteRule(token, { text: said, spec: draft.spec, operatingCompanyId: activeOperatingCompanyId, learnSource: '학습 내용' });
              done.push(`새 규칙: 「${saved.rule.summary}」`);
            }
          } catch (e) {
            failed.push(e instanceof Error ? e.message : '저장하지 못했어요');
          }
          if (failed.length) toast.error(`바꾸지 못한 것이 있어요: ${failed[0]}`);
          if (done.length) {
            toast.success('고친 내용을 적용했어요. 다음 견적부터 바로 적용돼요.');
            notifyTelecrmAiQuoteChanged();
          }
          return done.length > 0;
        }}
      />
    </SettingsCard>
  );
}
