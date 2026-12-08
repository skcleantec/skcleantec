import { API } from './apiPrefix';

/**
 * 예약 변경·취소 알림톡 — 접수 저장 응답에 서버가 붙여 주는 안내.
 * 고객에게 알릴 변경(청소일·시간·주소·금액·평수·구조·추가 청소·취소)이 있고,
 * 발주서를 제출한 고객이며, 그 채널 서식이 승인됐을 때만 온다. 팀장·팀원 배정은 들어가지 않는다.
 */
export type CustomerChangeNotice = {
  inquiryId: string;
  changeLogId: string;
  customerName: string;
  brandName: string;
  /** 「SK클린텍 채널」·「청소비서 채널」 */
  channelLabel: string;
  /** 서식의 #{변경내용} 그대로 */
  changeText: string;
  /** 고객이 받는 본문 전체 */
  previewText: string;
  /** 010-****-1234 */
  phoneMasked: string;
};

export const CUSTOMER_CHANGE_NOTICE_EVENT = 'cbiseo-customer-change-notice';

/** 저장 응답 JSON 에 안내가 있으면 화면 공통 확인창으로 넘긴다 */
export function relayCustomerChangeNotice(json: unknown): void {
  if (typeof window === 'undefined' || !json || typeof json !== 'object') return;
  const n = (json as { customerChangeNotice?: CustomerChangeNotice | null }).customerChangeNotice;
  if (!n || !n.changeLogId || !n.inquiryId) return;
  window.dispatchEvent(new CustomEvent<CustomerChangeNotice>(CUSTOMER_CHANGE_NOTICE_EVENT, { detail: n }));
}

export async function sendCustomerChangeAlimtalk(
  token: string,
  inquiryId: string,
  changeLogId: string,
): Promise<{ ok: true; message?: string }> {
  const res = await fetch(`${API}/inquiries/${encodeURIComponent(inquiryId)}/customer-change-alimtalk`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ changeLogId }),
  });
  const data = (await res.json().catch(() => ({}))) as { error?: string; message?: string };
  if (!res.ok) throw new Error(data.error || '알림톡을 보내지 못했습니다.');
  return { ok: true, message: data.message };
}
