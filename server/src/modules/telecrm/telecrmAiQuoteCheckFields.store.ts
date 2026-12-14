/** 텔레CRM AI 견적 — 접수란 보조 체크 칸(예: 확장형 베란다) 저장·읽기 */
import { prisma } from '../../lib/prisma.js';
import { cleanTelecrmAiQuoteCheckLabel, type TelecrmAiQuoteCheckFieldDto } from '../../lib/telecrmQuoteCrewLearning.js';

const MAX_FIELDS = 20;

function same(a: string, b: string): boolean {
  return a.replace(/\s+/g, '') === b.replace(/\s+/g, '');
}

export async function listTelecrmAiQuoteCheckFields(tenantId: string): Promise<TelecrmAiQuoteCheckFieldDto[]> {
  try {
    const rows = await prisma.telecrmAiQuoteCheckField.findMany({
      where: { tenantId },
      orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
      select: { id: true, label: true, isActive: true, sortOrder: true },
    });
    return rows;
  } catch (e) {
    // 표가 아직 없어도(배포 중) 접수란·견적은 계속 돌게
    console.error('[telecrm-ai-quote] check fields load failed', e instanceof Error ? e.message : e);
    return [];
  }
}

/** 이미 있으면(띄어쓰기만 달라도) 그 칸을 켜서 돌려준다 */
export async function addTelecrmAiQuoteCheckField(tenantId: string, rawLabel: string): Promise<TelecrmAiQuoteCheckFieldDto | string> {
  const label = cleanTelecrmAiQuoteCheckLabel(rawLabel);
  if (label.length < 2) return '체크 칸 이름을 두 글자 이상으로 적어 주세요.';
  const all = await listTelecrmAiQuoteCheckFields(tenantId);
  const hit = all.find((f) => same(f.label, label));
  if (hit) {
    if (hit.isActive) return hit;
    return prisma.telecrmAiQuoteCheckField.update({ where: { id: hit.id }, data: { isActive: true }, select: { id: true, label: true, isActive: true, sortOrder: true } });
  }
  if (all.length >= MAX_FIELDS) return `체크 칸은 ${MAX_FIELDS}개까지 만들 수 있어요. 안 쓰는 칸을 먼저 지워 주세요.`;
  return prisma.telecrmAiQuoteCheckField.create({
    data: { tenantId, label, sortOrder: (all[all.length - 1]?.sortOrder ?? 0) + 10 },
    select: { id: true, label: true, isActive: true, sortOrder: true },
  });
}

export async function removeTelecrmAiQuoteCheckField(tenantId: string, idOrLabel: string): Promise<boolean> {
  const all = await listTelecrmAiQuoteCheckFields(tenantId);
  const hit = all.find((f) => f.id === idOrLabel || same(f.label, cleanTelecrmAiQuoteCheckLabel(idOrLabel)));
  if (!hit) return false;
  await prisma.telecrmAiQuoteCheckField.deleteMany({ where: { id: hit.id, tenantId } });
  return true;
}
