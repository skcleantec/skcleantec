/** 미소 고객번호 — 닉네임에 그대로 저장되는 5~10자리 숫자 */
export const MISO_CUSTOMER_ID_RE = /^\d{5,10}$/;
export const MISO_CUSTOMER_LOOKUP_LIMIT = 50;

/** 미소 「다른 업체 고용」 안내로 바꿀 수 있는, 아직 끝나지 않은 부재·보류 */
export const MISO_OPEN_FOLLOWUP_STATUSES = ['REQUESTED', 'ABSENT', 'ON_HOLD', 'DEPOSIT_PENDING', 'CHAT'] as const;

/** 자동으로 바꾸지 않고 마케터에게 알릴 끝난·예약 상태 */
export const MISO_CONFLICT_FOLLOWUP_STATUSES = ['RESERVED', 'FULFILLED'] as const;

export const MISO_OTHER_COMPANY_HIRED_LOG = '미소 안내로 자동 변경: 다른업체고용';

const FOLLOWUP_STATUS_LABEL: Record<string, string> = {
  REQUESTED: '요청',
  ABSENT: '부재',
  DEPOSIT_PENDING: '예약금 대기',
  ON_HOLD: '보류·고민',
  RESERVED: '입금 완료',
  FULFILLED: '처리 완료',
  OTHER_COMPANY_HIRED: '다른업체고용',
  CHAT: '채팅',
  CONSULT_DONE: '상담완료',
};

const INQUIRY_STATUS_LABEL: Record<string, string> = {
  PENDING: '대기',
  RECEIVED: '예약완료',
  DEPOSIT_PENDING: '입금대기',
  DEPOSIT_COMPLETED: '입금완료',
  ORDER_FORM_PENDING: '미제출',
  ASSIGNED: '분배완료',
  IN_PROGRESS: '진행중',
  COMPLETED: '완료',
  ON_HOLD: '보류',
  CANCELLED: '취소',
  CS_PROCESSING: 'C/S 처리중',
};

export type MisoCustomerKind = 'followup' | 'inquiry';

export type MisoCustomerRecord = {
  customerId: string;
  kind: MisoCustomerKind;
  id: string;
  status: string;
  statusLabel: string;
  customerName: string;
  customerPhone?: string;
  updatedAt: string;
};

export type MisoStoredRow = {
  id: string;
  status: string;
  customerName: string;
  customerPhone: string | null;
  nickname: string | null;
  updatedAt: Date;
  operatingCompanyId: string;
};

export type MisoPlatformStatus = 'OTHER_COMPANY_HIRED' | 'CONTRACT_CONFIRMED';

export function misoStatusLabel(kind: MisoCustomerKind, status: string): string {
  const map = kind === 'inquiry' ? INQUIRY_STATUS_LABEL : FOLLOWUP_STATUS_LABEL;
  return map[status] ?? status;
}

export function parseMisoCustomerIds(raw: unknown): { ids: string[] } | { error: string } {
  if (!Array.isArray(raw)) return { error: 'customerIds 배열이 필요합니다.' };
  if (raw.length === 0) return { error: '고객번호를 하나 이상 넣어 주세요.' };
  if (raw.length > MISO_CUSTOMER_LOOKUP_LIMIT) {
    return { error: '고객번호는 한 번에 50개까지 조회할 수 있습니다.' };
  }
  const ids: string[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    const id = typeof item === 'string' ? item.trim() : '';
    if (!MISO_CUSTOMER_ID_RE.test(id)) {
      return { error: '고객번호는 5~10자리 숫자만 받을 수 있습니다.' };
    }
    if (seen.has(id)) continue;
    seen.add(id);
    ids.push(id);
  }
  return { ids };
}

export function parseMisoCustomerId(raw: string): string | null {
  const id = raw.trim();
  return MISO_CUSTOMER_ID_RE.test(id) ? id : null;
}

export function parseMisoPlatformStatus(raw: unknown): MisoPlatformStatus | null {
  if (raw === 'OTHER_COMPANY_HIRED' || raw === 'CONTRACT_CONFIRMED') return raw;
  return null;
}

export function parseMisoNoticeText(raw: unknown): { text: string | null } | { error: string } {
  if (raw == null || raw === '') return { text: null };
  if (typeof raw !== 'string') return { error: '안내 문구는 200자까지 넣을 수 있습니다.' };
  const text = raw.trim();
  if (text.length > 200) return { error: '안내 문구는 200자까지 넣을 수 있습니다.' };
  return { text: text || null };
}

function phoneField(raw: string | null | undefined): string | undefined {
  const phone = raw?.trim() ?? '';
  return phone ? phone : undefined;
}

export function toMisoCustomerRecord(customerId: string, kind: MisoCustomerKind, row: MisoStoredRow): MisoCustomerRecord {
  const phone = phoneField(row.customerPhone);
  return {
    customerId,
    kind,
    id: row.id,
    status: row.status,
    statusLabel: misoStatusLabel(kind, row.status),
    customerName: row.customerName,
    ...(phone ? { customerPhone: phone } : {}),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function newer(a: MisoStoredRow, b: MisoStoredRow): boolean {
  const at = a.updatedAt.getTime();
  const bt = b.updatedAt.getTime();
  if (at !== bt) return at > bt;
  return a.id > b.id;
}

/** 이 브랜드·이 번호만. 번호마다 가장 최근 1건. */
export function newestForBrand(
  rows: MisoStoredRow[],
  customerIds: readonly string[],
  operatingCompanyId: string,
): Map<string, MisoStoredRow> {
  const wanted = new Set(customerIds);
  const best = new Map<string, MisoStoredRow>();
  for (const row of rows) {
    if (row.operatingCompanyId !== operatingCompanyId) continue;
    const nick = (row.nickname ?? '').trim();
    if (!wanted.has(nick)) continue;
    const prev = best.get(nick);
    if (!prev || newer(row, prev)) best.set(nick, row);
  }
  return best;
}

function byNewest(a: MisoStoredRow, b: MisoStoredRow): number {
  return newer(a, b) ? -1 : newer(b, a) ? 1 : 0;
}

function rowsForCustomer(rows: MisoStoredRow[], customerId: string, operatingCompanyId: string): MisoStoredRow[] {
  return rows
    .filter(
      (row) => row.operatingCompanyId === operatingCompanyId && (row.nickname ?? '').trim() === customerId,
    )
    .sort(byNewest);
}

/** 플랫폼 상태 응답 — 그 번호의 접수·부재·보류를 모두. 다른 브랜드는 빼기. */
export function listMisoCustomerRecords(input: {
  customerId: string;
  operatingCompanyId: string;
  inquiries: MisoStoredRow[];
  followups: MisoStoredRow[];
}): MisoCustomerRecord[] {
  return [
    ...rowsForCustomer(input.inquiries, input.customerId, input.operatingCompanyId).map((row) =>
      toMisoCustomerRecord(input.customerId, 'inquiry', row),
    ),
    ...rowsForCustomer(input.followups, input.customerId, input.operatingCompanyId).map((row) =>
      toMisoCustomerRecord(input.customerId, 'followup', row),
    ),
  ];
}

/** 접수가 있으면 접수, 없으면 부재·보류. 없는 번호는 빼기. */
export function lookupMisoCustomersFromRows(input: {
  customerIds: readonly string[];
  operatingCompanyId: string;
  inquiries: MisoStoredRow[];
  followups: MisoStoredRow[];
}): MisoCustomerRecord[] {
  const inquiries = newestForBrand(input.inquiries, input.customerIds, input.operatingCompanyId);
  const followups = newestForBrand(input.followups, input.customerIds, input.operatingCompanyId);
  const out: MisoCustomerRecord[] = [];
  for (const customerId of input.customerIds) {
    const inquiry = inquiries.get(customerId);
    if (inquiry) {
      out.push(toMisoCustomerRecord(customerId, 'inquiry', inquiry));
      continue;
    }
    const followup = followups.get(customerId);
    if (followup) out.push(toMisoCustomerRecord(customerId, 'followup', followup));
  }
  return out;
}

export type MisoPlatformPlan = {
  changedIds: string[];
  conflict: boolean;
  records: MisoCustomerRecord[];
  logs: Array<{ followupId: string; from: string; detail: string }>;
};

function rowRecord(customerId: string, kind: MisoCustomerKind, row: MisoStoredRow, status = row.status): MisoCustomerRecord {
  return toMisoCustomerRecord(customerId, kind, { ...row, status });
}

/**
 * 안내 반영 계획. 이미 다른업체고용이면 로그를 다시 만들지 않는다.
 * 입금 완료·처리 완료·접수는 바꾸지 않고 conflict.
 */
export function planMisoPlatformStatus(input: {
  customerId: string;
  operatingCompanyId: string;
  status: MisoPlatformStatus;
  noticeText: string | null;
  inquiries: MisoStoredRow[];
  followups: MisoStoredRow[];
}): MisoPlatformPlan {
  const inquiries = input.inquiries.filter(
    (row) =>
      row.operatingCompanyId === input.operatingCompanyId && (row.nickname ?? '').trim() === input.customerId,
  );
  const followups = input.followups.filter(
    (row) =>
      row.operatingCompanyId === input.operatingCompanyId && (row.nickname ?? '').trim() === input.customerId,
  );
  const open = (MISO_OPEN_FOLLOWUP_STATUSES as readonly string[]);
  const blocked = (MISO_CONFLICT_FOLLOWUP_STATUSES as readonly string[]);

  if (input.status === 'CONTRACT_CONFIRMED') {
    return {
      changedIds: [],
      conflict: false,
      logs: [],
      records: [
        ...inquiries.map((row) => rowRecord(input.customerId, 'inquiry', row)),
        ...followups.map((row) => rowRecord(input.customerId, 'followup', row)),
      ],
    };
  }

  const toChange = followups.filter((row) => open.includes(row.status));
  const conflict =
    inquiries.length > 0 || followups.some((row) => blocked.includes(row.status));
  const notice = input.noticeText ? { noticeText: input.noticeText } : {};
  return {
    changedIds: toChange.map((row) => row.id),
    conflict,
    logs: toChange.map((row) => ({
      followupId: row.id,
      from: row.status,
      detail: JSON.stringify({
        from: row.status,
        to: 'OTHER_COMPANY_HIRED',
        note: MISO_OTHER_COMPANY_HIRED_LOG,
        ...notice,
      }),
    })),
    records: [
      ...inquiries.map((row) => rowRecord(input.customerId, 'inquiry', row)),
      ...followups.map((row) =>
        rowRecord(
          input.customerId,
          'followup',
          row,
          open.includes(row.status) ? 'OTHER_COMPANY_HIRED' : row.status,
        ),
      ),
    ],
  };
}
