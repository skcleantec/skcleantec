/** 솔라피 알림톡 발송용 휴대폰 정규화 (국내 010…) */

export function normalizeAlimtalkPhone(raw: string | null | undefined): string | null {
  const digits = String(raw ?? '').replace(/\D/g, '');
  if (!digits) return null;
  if (digits.startsWith('82') && digits.length >= 11) {
    const rest = digits.slice(2);
    if (rest.startsWith('10')) return `0${rest}`;
    return rest.startsWith('0') ? rest : `0${rest}`;
  }
  if (digits.startsWith('010') && digits.length >= 10) return digits.slice(0, 11);
  if (digits.startsWith('10') && digits.length >= 10) return `0${digits.slice(0, 10)}`;
  if (digits.startsWith('0') && digits.length >= 10) return digits;
  return null;
}

/** 알림톡은 휴대폰(01x)에만 간다. 0504·0507 안심번호와 일반 전화는 발송 서비스가 모두 거절한다. */
export function isAlimtalkDeliverablePhone(normalized: string): boolean {
  return /^01[016789]\d{7,8}$/.test(normalized);
}

export function undeliverablePhoneMessage(normalized: string): string {
  return `${normalized.startsWith('050') ? '안심번호라' : '휴대폰 번호가 아니라'} 알림톡을 보낼 수 없어요. 문자나 전화로 알려 주세요.`;
}

export function formatWonAmount(n: number): string {
  return Number(n).toLocaleString('ko-KR');
}

/** 목록 표시용 — 010-****-5678 */
export function maskAlimtalkPhone(raw: string | null | undefined): string {
  const normalized = normalizeAlimtalkPhone(raw) ?? String(raw ?? '').replace(/\D/g, '');
  if (normalized.length < 8) return '—';
  const head = normalized.slice(0, 3);
  const tail = normalized.slice(-4);
  return `${head}-****-${tail}`;
}
