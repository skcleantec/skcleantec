/** 공지 「확인 요청」 — 받는 사람이 「확인했습니다」를 누를 때까지 10분마다 다시 알린다. */

export const NOTICE_ACK_REMIND_MS = 10 * 60 * 1000;
/** 너무 오래된 공지는 더 알리지 않는다(관리자가 멈추는 것을 잊어도 끝이 있게) */
export const NOTICE_ACK_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;
export const NOTICE_ACK_PUSH_TITLE = '공지를 확인해 주세요';
export const NOTICE_ACK_PUSH_BODY = '공지 아래 「확인했습니다」를 눌러야 알림이 멈춥니다.';

/** 확인 요청은 현장(팀장·외부업체)에게만 건다 — 마케터·크루 그룹은 보통 공지로 받는다 */
export const NOTICE_ACK_ROLES = ['TEAM_LEADER', 'EXTERNAL_PARTNER'] as const;

export function canAckRole(role: string | null | undefined): boolean {
  return (NOTICE_ACK_ROLES as readonly string[]).includes(role ?? '');
}

export type AckRow = {
  ackRequired: boolean;
  ackAt: Date | null;
  ackStoppedAt: Date | null;
  ackRemindedAt: Date | null;
  createdAt: Date;
};

/** 아직 확인을 기다리는지(눌렀거나 멈췄으면 아님) */
export function ackPending(row: Pick<AckRow, 'ackRequired' | 'ackAt' | 'ackStoppedAt'>): boolean {
  return row.ackRequired && row.ackAt == null && row.ackStoppedAt == null;
}

/** 지금 다시 알릴 차례인지 */
export function ackRemindDue(row: AckRow, now: Date): boolean {
  if (!ackPending(row)) return false;
  if (now.getTime() - row.createdAt.getTime() > NOTICE_ACK_MAX_AGE_MS) return false;
  const last = row.ackRemindedAt ?? row.createdAt;
  return now.getTime() - last.getTime() >= NOTICE_ACK_REMIND_MS;
}

/** 다시 알릴 대상을 고르는 기준 시각(이 시각 이전에 마지막으로 알린 것만) */
export function ackRemindCutoff(now: Date): Date {
  return new Date(now.getTime() - NOTICE_ACK_REMIND_MS);
}

export function ackOldestCreatedAt(now: Date): Date {
  return new Date(now.getTime() - NOTICE_ACK_MAX_AGE_MS);
}

/** 관리자 화면 아이디 — 이메일 형식이면 @ 앞만 */
export function shortLoginId(email: string | null | undefined): string | null {
  const v = (email ?? '').trim();
  if (!v) return null;
  const at = v.indexOf('@');
  return (at > 0 ? v.slice(0, at) : v).slice(0, 32);
}

export function countAcks(
  rows: Array<{ personId: string; createdAt: Date; ackRequired: boolean; ackAt: Date | null }>,
): { ackRequired: boolean; ackCount: number; ackTotal: number } {
  const latest = new Map<string, { createdAt: Date; ackRequired: boolean; ackAt: Date | null }>();
  for (const row of rows) {
    if (!row.ackRequired) continue;
    const prev = latest.get(row.personId);
    if (!prev || row.createdAt.getTime() > prev.createdAt.getTime()) latest.set(row.personId, row);
  }
  const list = [...latest.values()];
  return {
    ackRequired: list.length > 0,
    ackTotal: list.length,
    ackCount: list.filter((row) => row.ackAt != null).length,
  };
}
