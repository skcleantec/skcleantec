import { prisma } from './prisma.js';

/** CRM 「팀장 전달 메모」 — 접수 「특이사항(관리자·팀장 공유)」 안의 이 머리말 아래에 들어간다 */
export const TEAM_LEADER_MEMO_HEADER = '[팀장 전달]';

/**
 * 특이사항 글에서 기존 「[팀장 전달]」 묶음을 새 메모로 바꾼다(없으면 맨 아래에 붙인다).
 * 다른 특이사항 내용은 그대로 둔다. 메모가 비면 그 묶음만 지운다.
 */
export function mergeTeamLeaderMemoIntoNotes(prevNotes: string | null | undefined, memoRaw: string): string {
  const memo = memoRaw.trim().slice(0, 4000);
  const prev = (prevNotes ?? '').replace(/\r\n/g, '\n');
  const block = memo ? `${TEAM_LEADER_MEMO_HEADER}\n${memo}` : '';
  const re = /(^|\n)\[팀장 전달\]\n[\s\S]*?(?=\n\n\[[^\]\n]+\]\n|$)/;
  if (re.test(prev)) {
    const replaced = prev.replace(re, (_m, lead: string) => (block ? `${lead}${block}` : ''));
    return replaced.replace(/\n{3,}/g, '\n\n').trim();
  }
  if (!block) return prev.trim();
  return prev.trim() ? `${prev.trim()}\n\n${block}` : block;
}

/** 접수 특이사항에 팀장 전달 메모를 넣는다(실패해도 발급 등 본 작업은 막지 않음 — 호출하는 쪽에서 잡는다) */
export async function saveTeamLeaderMemoToInquiry(tenantId: string, inquiryId: string, memoRaw: unknown): Promise<boolean> {
  const memo = typeof memoRaw === 'string' ? memoRaw : '';
  const row = await prisma.inquiry.findFirst({ where: { id: inquiryId, tenantId }, select: { specialNotes: true } });
  if (!row) return false;
  const next = mergeTeamLeaderMemoIntoNotes(row.specialNotes, memo);
  if (next === (row.specialNotes ?? '').trim()) return true;
  await prisma.inquiry.update({ where: { id: inquiryId }, data: { specialNotes: next || null } });
  return true;
}
