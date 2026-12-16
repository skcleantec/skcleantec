/** 텔레CRM AI 견적 — 학습 기록(가르칠 때마다 무엇이 어떻게 바뀌었는지). 지침은 lines에 {part:'guideline', key:id, text:요약}. 기록을 못 남겨도 본 작업은 된 것으로 본다 */
import type { Prisma } from '@prisma/client';
import { prisma } from '../../lib/prisma.js';
import type { TelecrmAiQuoteLearnLine, TelecrmAiQuoteLearnLogDto } from '../../lib/telecrmQuoteCrewLearning.js';

export async function writeTelecrmAiQuoteLearnLog(args: {
  tenantId: string;
  operatingCompanyId?: string | null;
  userId?: string | null;
  source: string;
  instruction?: string | null;
  lines: TelecrmAiQuoteLearnLine[];
}): Promise<void> {
  if (!args.lines.length) return;
  try {
    const me = args.userId ? await prisma.user.findUnique({ where: { id: args.userId }, select: { name: true } }).catch(() => null) : null;
    await prisma.telecrmAiQuoteLearnLog.create({
      data: {
        tenantId: args.tenantId,
        operatingCompanyId: args.operatingCompanyId ?? null,
        userId: args.userId ?? null,
        userName: me?.name?.trim().slice(0, 120) || null,
        source: args.source.slice(0, 30),
        instruction: args.instruction?.trim().slice(0, 2000) || null,
        lines: args.lines.slice(0, 40) as unknown as Prisma.InputJsonValue,
      },
    });
  } catch (e) {
    console.error('[telecrm-ai-quote] learn log failed', e instanceof Error ? e.message : e);
  }
}

export async function listTelecrmAiQuoteLearnLogs(tenantId: string): Promise<TelecrmAiQuoteLearnLogDto[]> {
  try {
    const rows = await prisma.telecrmAiQuoteLearnLog.findMany({
      where: { tenantId },
      orderBy: { createdAt: 'desc' },
      take: 150,
      select: { id: true, userName: true, source: true, instruction: true, lines: true, createdAt: true },
    });
    return rows.map((r) => ({
      id: r.id,
      userName: r.userName,
      source: r.source,
      instruction: r.instruction,
      lines: Array.isArray(r.lines) ? (r.lines as unknown as TelecrmAiQuoteLearnLine[]) : [],
      createdAt: r.createdAt.toISOString(),
    }));
  } catch (e) {
    console.error('[telecrm-ai-quote] learn log list failed', e instanceof Error ? e.message : e);
    return [];
  }
}
