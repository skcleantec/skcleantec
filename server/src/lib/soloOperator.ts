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

/**
 * 간편 화면을 한 번 권할 사장인지. 팀장을 한 번도 등록하지 않았고 아직 화면을 고른 적이 없을 때만.
 * 권유 팝업에서 무엇을 누르든 고른 화면이 계정에 저장되므로 다시 권하지 않는다.
 */
export async function shouldSuggestEasyMode(
  tenantId: string,
  user: { role: string; uiMode: string | null; platformSupportAccessId: string | null },
  tenantUiMode: string | null | undefined,
): Promise<boolean> {
  if (user.role !== 'ADMIN' || user.platformSupportAccessId || user.uiMode || tenantUiMode) return false;
  const leader = await prisma.user.findFirst({ where: { tenantId, role: 'TEAM_LEADER' }, select: { id: true } });
  return !leader;
}
