export function inquiryHasApprovedCardPayment(item: {
  cardPayments?: { id: string }[] | null;
}): boolean {
  return Boolean(item.cardPayments && item.cardPayments.length > 0);
}

/** 카드결제가 승인된 접수에 붙는 작은 「카드」 표시. */
export function CardPaymentDoneMark({ paid }: { paid: boolean }) {
  if (!paid) return null;
  return (
    <span
      title="카드결제 완료"
      aria-label="카드결제 완료"
      className="inline-flex shrink-0 items-center rounded-full bg-[#15803D] px-1.5 py-0.5 text-fluid-2xs font-bold leading-none text-white"
    >
      카드
    </span>
  );
}
