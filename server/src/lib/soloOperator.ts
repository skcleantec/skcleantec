import { prisma } from './prisma.js';

/**
 * shared/soloOperator.ts 와 동일. 서버 tsc rootDir 때문에 복사본을 둔다.
 * 판별 규칙을 바꿀 때는 shared/soloOperator.ts 와 이 파일을 함께 고친다.
 */
export function isSoloOperatorTenant(enabledModules: readonly string[] | null | undefined): boolean {
  if (!enabledModules) return false;
  return !enabledModules.includes('core_assignments');
}

/**
 * 실제로 혼자 일하는 업체인지. 유료 요금제는 배정 기능이 켜지지만, 간편 화면을 쓰고 팀장이 없으면
 * 여전히 사장이 현장 담당이다 — 해피콜·일정 알림과 가계부가 요금제를 올렸다고 끊기면 안 된다.
 */
export async function isSoloOperation(
  tenantId: string,
  enabledModules: readonly string[] | null | undefined,
): Promise<boolean> {
  if (isSoloOperatorTenant(enabledModules)) return true;
  if (!enabledModules) return false;
  const row = await prisma.tenant.findUnique({
    where: { id: tenantId },
    select: { uiMode: true, users: { where: { isActive: true, role: { in: ['ADMIN', 'TEAM_LEADER'] } }, select: { role: true, uiMode: true } } },
  });
  if (!row || row.users.some((u) => u.role === 'TEAM_LEADER')) return false;
  return row.users.some((u) => (u.uiMode ?? row.uiMode) === 'simple');
}
