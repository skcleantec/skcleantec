import { API } from './apiPrefix';
import {
  DEFAULT_INQUIRY_LIST_DISPLAY,
  sanitizeInquiryListDisplay,
  type InquiryListDisplaySettings,
} from '@shared/inquiryListDisplay';

/** 서비스접수 목록 보기 설정 — 업체 전체 공용(관리자만 저장) */
export async function fetchInquiryListDisplay(token: string): Promise<{ settings: InquiryListDisplaySettings; canEdit: boolean }> {
  const res = await fetch(`${API}/inquiries/list-display`, { headers: { Authorization: `Bearer ${token}` } });
  if (!res.ok) return { settings: DEFAULT_INQUIRY_LIST_DISPLAY, canEdit: false };
  const j = (await res.json().catch(() => ({}))) as { settings?: unknown; canEdit?: boolean };
  return { settings: sanitizeInquiryListDisplay(j.settings), canEdit: j.canEdit === true };
}

export async function saveInquiryListDisplay(token: string, settings: InquiryListDisplaySettings): Promise<InquiryListDisplaySettings> {
  const res = await fetch(`${API}/inquiries/list-display`, {
    method: 'PUT',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ settings }),
  });
  const j = (await res.json().catch(() => ({}))) as { settings?: unknown; error?: string };
  if (!res.ok) throw new Error(j.error ?? '설정을 저장하지 못했어요.');
  return sanitizeInquiryListDisplay(j.settings);
}

/** CRM 「팀장 전달 메모」를 접수 특이사항(관리자·팀장 공유)에 바로 저장 */
export async function saveInquiryTeamLeaderMemo(token: string, inquiryId: string, memo: string): Promise<void> {
  const res = await fetch(`${API}/inquiries/${encodeURIComponent(inquiryId)}/team-leader-memo`, {
    method: 'PUT',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ memo }),
  });
  if (!res.ok) {
    const j = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(j.error ?? '메모를 저장하지 못했어요.');
  }
}
