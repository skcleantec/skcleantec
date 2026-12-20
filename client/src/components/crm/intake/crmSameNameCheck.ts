import { getInquiries } from '../../../api/inquiries';
import { INQUIRY_STATUS_LABELS } from '../../inquiries/inquiriesUiParts';

/** 동명이인 확인 — 최근 120일 안에 같은 브랜드에서 이름(또는 닉네임)이 같고 전화번호가 다른 접수 */
export type SameNameInquiry = { id: string; line: string };

const LOOKBACK_MS = 120 * 24 * 3600_000;
const digits = (v: string | null | undefined) => (v ?? '').replace(/\D/g, '');
const norm = (v: string | null | undefined) => (v ?? '').replace(/\s+/g, '').toLowerCase();
const mmdd = (iso: string | null | undefined) => {
  if (!iso) return '';
  const d = new Date(new Date(iso).getTime() + 9 * 3600_000);
  return `${d.getUTCMonth() + 1}/${d.getUTCDate()}`;
};

type Row = {
  id: string;
  customerName?: string | null;
  nickname?: string | null;
  customerPhone?: string | null;
  customerPhone2?: string | null;
  status?: string | null;
  createdAt?: string | null;
  preferredDate?: string | null;
  address?: string | null;
  deletedAt?: string | null;
};

export async function findSameNameOtherInquiries(
  token: string,
  input: { name: string; nickname: string; phones: string[]; operatingCompanyId: string },
): Promise<SameNameInquiry[]> {
  const mine = input.phones.map(digits).filter((d) => d.length >= 8).map((d) => d.slice(-8));
  const names = [norm(input.name), norm(input.nickname)].filter((v) => v.length >= 2);
  if (!names.length) return [];
  const res = (await getInquiries(token, { search: input.name.trim(), datePreset: 'all', operatingCompanyId: input.operatingCompanyId, limit: 50 })) as { items?: Row[] };
  const since = Date.now() - LOOKBACK_MS;
  const out: SameNameInquiry[] = [];
  for (const r of res.items ?? []) {
    if (r.deletedAt || r.status === 'CANCELLED') continue;
    if (!names.includes(norm(r.customerName)) && !names.includes(norm(r.nickname))) continue;
    if (r.createdAt && new Date(r.createdAt).getTime() < since) continue;
    const theirs = [digits(r.customerPhone), digits(r.customerPhone2)].filter((d) => d.length >= 8).map((d) => d.slice(-8));
    // 번호가 하나라도 같으면 같은 사람 — 번호를 모르는 쪽이 있으면 다른 사람이라고 단정하지 않는다
    if (!theirs.length || !mine.length || theirs.some((d) => mine.includes(d))) continue;
    const last4 = digits(r.customerPhone).slice(-4);
    const place = (r.address ?? '').split(/\s+/).slice(0, 2).join(' ');
    const status = (INQUIRY_STATUS_LABELS as Record<string, string>)[r.status ?? ''] ?? r.status ?? '';
    out.push({
      id: r.id,
      line: [status, r.createdAt ? `등록 ${mmdd(r.createdAt)}` : '', r.preferredDate ? `청소일 ${mmdd(r.preferredDate)}` : '', last4 ? `전화 끝 ${last4}` : '', place].filter(Boolean).join(' · '),
    });
  }
  return out;
}
