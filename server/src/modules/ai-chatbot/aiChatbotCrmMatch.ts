import { prisma } from '../../lib/prisma.js';

/**
 * 상담봇 채팅방 ↔ 서비스접수·부재보류 맞추기.
 * 채팅방 고객 이름(숨고 닉네임)과 같은 브랜드의 접수·부재보류 닉네임(또는 고객명)이 같으면 같은 고객으로 본다.
 * 채팅방 지역(meta)과 접수 주소가 둘 다 있는데 시·구가 하나도 겹치지 않으면 「비슷한 고객」(weak)으로만 본다.
 * 시기도 맞아야 한다 — 채팅 시작 2주 전 이후의 기록이거나 청소일이 아직 안 지난 기록만(흔한 이름의 옛 고객과 섞이지 않게).
 * 채팅방은 전화번호를 가려 저장하므로 전화번호로는 맞추지 않는다.
 */
export type RoomCrmMatch = {
  kind: 'inquiry' | 'followup';
  id: string;
  /** 원래 상태 값 */
  status: string;
  /** 화면에 보일 이름표 — 「예약완료」 「부재」 */
  label: string;
  /** 관제 진행 단계(0 견적 · 1 예약 · 2 입금 · 3 발주서) — null 이면 단계를 올리지 않는다 */
  step: number | null;
  /** 청소 날짜(있으면) YYYY-MM-DD */
  date: string | null;
  /** 지역이 맞지 않거나 동명이인이 있어 「비슷한 고객」으로만 보는 것 */
  weak: boolean;
  /** 이름이 같은 다른 고객(전화번호가 다른 사람)이 여럿 — 그 사람 수. 이때는 봇이 이 기록을 쓰지 않는다 */
  ambiguous?: number;
  /** 봇이 알아야 할 한 줄(이름·연락처 없이) */
  botNote: string;
};

const INQUIRY: Record<string, { label: string; step: number | null; booked: boolean }> = {
  PENDING: { label: '접수 대기', step: 1, booked: false },
  RECEIVED: { label: '접수됨', step: 1, booked: false },
  DEPOSIT_PENDING: { label: '입금 대기', step: 1, booked: false },
  DEPOSIT_COMPLETED: { label: '입금완료', step: 2, booked: true },
  ORDER_FORM_PENDING: { label: '발주서 미제출', step: 2, booked: true },
  ASSIGNED: { label: '예약완료', step: 3, booked: true },
  IN_PROGRESS: { label: '예약완료(진행중)', step: 3, booked: true },
  COMPLETED: { label: '청소 완료', step: null, booked: true },
  CANCELLED: { label: '취소', step: null, booked: false },
  CS_PROCESSING: { label: 'C/S 처리중', step: null, booked: true },
  ON_HOLD: { label: '접수 보류', step: 1, booked: false },
};
const FOLLOWUP: Record<string, { label: string; step: number | null }> = {
  REQUESTED: { label: '부재보류 · 요청', step: 0 },
  ABSENT: { label: '부재', step: 0 },
  DEPOSIT_PENDING: { label: '부재보류 · 입금 대기', step: 1 },
  ON_HOLD: { label: '보류', step: 0 },
  RESERVED: { label: '부재보류 · 예약', step: 1 },
  FULFILLED: { label: '부재보류 · 처리 완료', step: null },
  CHAT: { label: '채팅 상담', step: 0 },
  CONSULT_DONE: { label: '상담완료', step: null },
  OTHER_COMPANY_HIRED: { label: '타업체 고용', step: null },
};

const norm = (v: string | null | undefined) => (v ?? '').replace(/\s+/g, '').toLowerCase();
/** 「수원시 팔달구 매교동」 → [수원, 팔달] — 시·군·구 이름만(동은 주소마다 적는 법이 달라 빼고) */
function places(text: string | null | undefined): string[] {
  return (text ?? '')
    .split(/[\s,()]+/)
    .filter((w) => /(시|군|구)$/.test(w) && w.length >= 2)
    .map((w) => w.replace(/(특별시|광역시|특별자치시|시|군|구)$/, ''))
    .filter((w) => w.length >= 1);
}
function placeOk(meta: string | null, address: string | null): boolean {
  const a = places(meta);
  const b = places(address);
  if (!a.length || !b.length) return true; // 둘 중 하나라도 모르면 막지 않는다
  return a.some((x) => b.includes(x));
}
const ymd = (d: Date | null | undefined) => (d ? new Date(d.getTime() + 9 * 3600_000).toISOString().slice(0, 10) : null);

const LOOKBACK_MS = 120 * 24 * 3600_000;

/** 동명이인 세기 — 전화번호(끝 8자리)가 다르면 다른 사람. 번호가 없는 기록은 따로 세지 않는다(같은 사람일 수도 있어서) */
function peopleCount(rows: { customerPhone: string | null }[]): number {
  const keys = new Set<string>();
  for (const r of rows) {
    const d = (r.customerPhone ?? '').replace(/\D/g, '');
    if (d.length >= 8) keys.add(d.slice(-8));
  }
  return keys.size;
}

/** 여러 방을 한 번에 맞춘다 — 키: 방 id */
export async function matchRoomsToCrm(
  tenantId: string,
  rooms: { id: string; operatingCompanyId: string | null; customerLabel: string; meta: string | null; createdAt?: Date | null }[],
): Promise<Map<string, RoomCrmMatch>> {
  const out = new Map<string, RoomCrmMatch>();
  const named = rooms.filter((r) => r.operatingCompanyId && norm(r.customerLabel).length >= 2 && r.customerLabel !== '고객');
  if (!named.length) return out;
  const names = [...new Set(named.map((r) => r.customerLabel.trim()))];
  const since = new Date(Date.now() - LOOKBACK_MS);
  const [inqs, fus] = await Promise.all([
    prisma.inquiry.findMany({
      where: { tenantId, deletedAt: null, createdAt: { gte: since }, OR: [{ nickname: { in: names } }, { customerName: { in: names } }] },
      select: { id: true, operatingCompanyId: true, nickname: true, customerName: true, customerPhone: true, status: true, address: true, preferredDate: true, createdAt: true },
      orderBy: { createdAt: 'desc' },
      take: 600,
    }),
    prisma.orderFollowup.findMany({
      where: { tenantId, updatedAt: { gte: since }, OR: [{ nickname: { in: names } }, { customerName: { in: names } }] },
      select: { id: true, operatingCompanyId: true, nickname: true, customerName: true, customerPhone: true, status: true, address: true, preferredMoveInCleaningDate: true, updatedAt: true },
      orderBy: { updatedAt: 'desc' },
      take: 600,
    }),
  ]);
  const today = ymd(new Date()) ?? '';
  for (const r of named) {
    const key = norm(r.customerLabel);
    const same = (n: string | null, c: string | null) => norm(n) === key || norm(c) === key;
    // 같은 이름이라도 시기가 맞아야 같은 고객 — 이 채팅이 시작되기 2주 전 이후에 만든 접수, 또는 청소일이 아직 안 지난 접수만
    const since = (r.createdAt ?? new Date()).getTime() - 14 * 24 * 3600_000;
    const inqFresh = (i: { createdAt: Date; preferredDate: Date | null }) => i.createdAt.getTime() >= since || (ymd(i.preferredDate) ?? '') >= today;
    const fuFresh = (f: { updatedAt: Date; preferredMoveInCleaningDate: string | null }) => f.updatedAt.getTime() >= since || (f.preferredMoveInCleaningDate ?? '') >= today;
    // 접수가 있으면 접수가 먼저(더 나아간 단계), 없으면 부재보류
    const inq = inqs.filter((i) => i.operatingCompanyId === r.operatingCompanyId && same(i.nickname, i.customerName) && inqFresh(i));
    const strongInq = inq.find((i) => placeOk(r.meta, i.address));
    const pickInq = strongInq ?? inq[0];
    if (pickInq) {
      const m = INQUIRY[pickInq.status] ?? { label: pickInq.status, step: null, booked: false };
      const date = ymd(pickInq.preferredDate);
      // 동명이인 — 지역까지 맞는 후보가 서로 다른 사람(전화번호)이면 누구인지 모른다
      const people = peopleCount(inq.filter((i) => placeOk(r.meta, i.address)));
      const ambiguous = people >= 2 ? people : undefined;
      const weak = !strongInq || Boolean(ambiguous);
      out.set(r.id, {
        kind: 'inquiry',
        id: pickInq.id,
        status: pickInq.status,
        ambiguous,
        label: ambiguous ? `동명이인 ${ambiguous}명` : m.label,
        step: weak ? null : m.step,
        date,
        weak,
        botNote: `서비스접수에 「${m.label}」${date ? ` (청소일 ${date})` : ''}${m.booked ? ' — 이미 예약된 고객이다. 견적·예약을 처음부터 다시 안내하지 말고, 예약 내용 확인·변경·문의에 맞춰 답한다.' : pickInq.status === 'CANCELLED' ? ' — 예약을 취소한 고객이다.' : ' — 접수는 했지만 아직 예약이 끝나지 않았다.'}`,
      });
      continue;
    }
    const fu = fus.filter((f) => f.operatingCompanyId === r.operatingCompanyId && same(f.nickname, f.customerName) && fuFresh(f));
    const strongFu = fu.find((f) => placeOk(r.meta, f.address));
    const pickFu = strongFu ?? fu[0];
    if (pickFu) {
      const m = FOLLOWUP[pickFu.status] ?? { label: pickFu.status, step: null };
      const people = peopleCount(fu.filter((f) => placeOk(r.meta, f.address)));
      const ambiguous = people >= 2 ? people : undefined;
      const weak = !strongFu || Boolean(ambiguous);
      out.set(r.id, {
        kind: 'followup',
        id: pickFu.id,
        status: pickFu.status,
        ambiguous,
        label: ambiguous ? `동명이인 ${ambiguous}명` : m.label,
        step: weak ? null : m.step,
        date: pickFu.preferredMoveInCleaningDate ?? null,
        weak,
        botNote: `부재·보류 목록에 「${m.label}」로 저장된 고객이다${pickFu.preferredMoveInCleaningDate ? ` (희망 청소일 ${pickFu.preferredMoveInCleaningDate})` : ''}. 이미 상담한 적이 있으니 처음 인사부터 다시 하지 않는다.`,
      });
    }
  }
  return out;
}

/** 예약이 끝난(또는 청소까지 끝난) 고객 — 「답이 없으세요?」 재촉을 하지 않는다 */
export function crmMatchIsBooked(m: RoomCrmMatch | undefined): boolean {
  if (!m || m.weak || m.kind !== 'inquiry') return false;
  return INQUIRY[m.status]?.booked === true || m.status === 'CANCELLED';
}
