import { Prisma } from '@prisma/client';

export const CUSTOMER_CHANGE_ALREADY_SENT = '이미 보낸 변경 알림톡입니다.';

export function isCustomerChangeSendConflict(err: unknown): boolean {
  if (!(err instanceof Prisma.PrismaClientKnownRequestError) || err.code !== 'P2002') return false;
  const target = err.meta?.target;
  const blob = `${JSON.stringify(target ?? '')} ${err.message}`;
  return blob.includes('change_log');
}
