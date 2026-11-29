/**
 * 발주서 강제 매칭 때 특이사항·메모.
 * 발주서로 생긴 접수는 이 칸이 비어 있는 경우가 많아, 대상 접수에 적어 둔 글을 빈 값으로 덮지 않는다.
 */
export function mergeForceMatchText(
  target: string | null | undefined,
  source: string | null | undefined,
): string | null {
  const targetText = normalizeForceMatchText(target);
  const sourceText = normalizeForceMatchText(source);
  if (!targetText) return sourceText;
  if (!sourceText) return targetText;
  if (targetText === sourceText) return targetText;
  return `${targetText}\n\n${sourceText}`;
}

function normalizeForceMatchText(value: string | null | undefined): string | null {
  if (value == null) return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}
