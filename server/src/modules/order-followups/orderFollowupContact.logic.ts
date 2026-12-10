import { normalizeKrPhoneDigits } from '../cs/matchInquiryForCs.js';

export const CONTACT_HISTORY_LIMIT = 50;

export type FollowupContactKind = 'NO_ANSWER' | 'CONNECTED' | 'DIAL_ATTEMPT' | 'DEFER';

export type FollowupContactSummary = {
  deferCount: number;
  callCount: number;
  connectedCount: number;
  noAnswerCount: number;
  lastContactAt: string | null;
  lastContactKind: FollowupContactKind | null;
};

export type FollowupHistoryKind = FollowupContactKind | 'STATUS' | 'MEMO';

export type FollowupContactHistoryItem = {
  at: string;
  kind: FollowupHistoryKind;
  label: string;
  actorName: string;
  durationSec?: number;
  note?: string;
};

export type FollowupContactCall = {
  phone: string;
  status: string;
  at: Date;
  durationSec: number | null;
  actorName: string;
  memo: string | null;
};

export type FollowupContactLog = {
  action: string;
  at: Date;
  actorName: string;
  detail: string | null;
};

const CALL_STATUSES = ['NO_ANSWER', 'CONNECTED', 'DIAL_ATTEMPT'] as const;

const STATUS_SHORT: Record<string, string> = {
  REQUESTED: '요청',
  ABSENT: '부재',
  DEPOSIT_PENDING: '예약금 대기',
  ON_HOLD: '보류',
  RESERVED: '입금 완료',
  FULFILLED: '처리 완료',
  OTHER_COMPANY_HIRED: '다른업체고용',
  CHAT: '채팅',
  CONSULT_DONE: '상담완료',
};

export function contactPhoneDigits(raw: string | null | undefined): string {
  const digits = normalizeKrPhoneDigits(raw ?? '');
  return digits.length >= 8 ? digits : '';
}

export function contactPhoneKeys(raw: string | null | undefined): string[] {
  const compact = (raw ?? '').replace(/\D/g, '');
  const normalized = contactPhoneDigits(raw);
  return [...new Set([compact, normalized].filter((value) => value.length >= 8))];
}

function callStatus(raw: string): FollowupContactKind | null {
  const status = raw.trim().toUpperCase();
  return (CALL_STATUSES as readonly string[]).includes(status) ? (status as FollowupContactKind) : null;
}

function phonesEqual(a: string, b: string): boolean {
  const left = contactPhoneDigits(a);
  const right = contactPhoneDigits(b);
  return left.length >= 8 && left === right;
}

export function emptyContactSummary(deferCount: number): FollowupContactSummary {
  return {
    deferCount: Math.max(0, deferCount),
    callCount: 0,
    connectedCount: 0,
    noAnswerCount: 0,
    lastContactAt: null,
    lastContactKind: null,
  };
}

function later(at: Date, current: Date | null): boolean {
  return current == null || at.getTime() > current.getTime();
}

/** 한 부재 건의 통화·부재 요약. 통화는 만든 시각 이후, 번호는 숫자만 같아야 한다. */
export function summarizeFollowupContact(input: {
  deferCount: number;
  createdAt: Date;
  phones: Array<string | null | undefined>;
  calls: readonly FollowupContactCall[];
  lastDeferAt: Date | null;
}): FollowupContactSummary {
  const summary = emptyContactSummary(input.deferCount);
  const last: { at: Date | null; kind: FollowupContactKind | null } = { at: null, kind: null };
  const remember = (at: Date, kind: FollowupContactKind) => {
    if (!later(at, last.at)) return;
    last.at = at;
    last.kind = kind;
  };
  for (const call of input.calls) {
    const kind = callStatus(call.status);
    if (!kind) continue;
    if (call.at.getTime() < input.createdAt.getTime()) continue;
    if (!input.phones.some((phone) => phonesEqual(phone ?? '', call.phone))) continue;
    summary.callCount += 1;
    if (kind === 'CONNECTED') summary.connectedCount += 1;
    if (kind === 'NO_ANSWER') summary.noAnswerCount += 1;
    remember(call.at, kind);
  }
  if (input.lastDeferAt) remember(input.lastDeferAt, 'DEFER');
  return {
    ...summary,
    lastContactAt: last.at ? last.at.toISOString() : null,
    lastContactKind: last.kind,
  };
}

function statusShort(code: unknown): string {
  if (typeof code !== 'string' || !code.trim()) return '';
  const key = code.trim().toUpperCase();
  return STATUS_SHORT[key] ?? key;
}

function detailObject(detail: string | null): Record<string, unknown> | null {
  if (!detail?.trim()) return null;
  try {
    const parsed = JSON.parse(detail) as unknown;
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

function noteText(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const text = raw.trim();
  if (!text) return undefined;
  return text.length > 200 ? `${text.slice(0, 200)}…` : text;
}

export function connectedCallLabel(durationSec: number | null | undefined): string {
  if (durationSec == null || durationSec <= 0) return '통화됨';
  const minutes = Math.floor(durationSec / 60);
  const seconds = durationSec % 60;
  if (minutes <= 0) return `통화됨 ${durationSec}초`;
  if (seconds === 0) return `통화됨 ${minutes}분`;
  return `통화됨 ${minutes}분 ${seconds}초`;
}

function historyFromCall(call: FollowupContactCall): FollowupContactHistoryItem | null {
  const kind = callStatus(call.status);
  if (!kind) return null;
  const label =
    kind === 'CONNECTED' ? connectedCallLabel(call.durationSec) : kind === 'NO_ANSWER' ? '안 받음' : '전화 걺';
  const note = noteText(call.memo);
  return {
    at: call.at.toISOString(),
    kind,
    label,
    actorName: call.actorName.trim(),
    ...(call.durationSec != null && call.durationSec > 0 ? { durationSec: call.durationSec } : {}),
    ...(note ? { note } : {}),
  };
}

function historyFromLog(log: FollowupContactLog): FollowupContactHistoryItem | null {
  const action = log.action.trim().toUpperCase();
  const detail = detailObject(log.detail);
  const actorName = log.actorName.trim();
  if (action === 'DEFER') {
    const note = noteText(detail?.note);
    return {
      at: log.at.toISOString(),
      kind: 'DEFER',
      label: '부재+1',
      actorName,
      ...(note ? { note } : {}),
    };
  }
  if (action === 'STATUS') {
    const to = statusShort(detail?.to);
    const note = noteText(detail?.note);
    return {
      at: log.at.toISOString(),
      kind: 'STATUS',
      label: to ? `상태 → ${to}` : '상태 변경',
      actorName,
      ...(note ? { note } : {}),
    };
  }
  if (action === 'MEMO') {
    const note = noteText(detail?.note) ?? noteText(log.detail);
    return {
      at: log.at.toISOString(),
      kind: 'MEMO',
      label: '메모',
      actorName,
      ...(note ? { note } : {}),
    };
  }
  return null;
}

/** 통화와 부재·상태·메모를 최신순으로 최대 50건. */
export function buildFollowupContactHistory(input: {
  createdAt: Date;
  phones: Array<string | null | undefined>;
  calls: readonly FollowupContactCall[];
  logs: readonly FollowupContactLog[];
}): FollowupContactHistoryItem[] {
  const items: FollowupContactHistoryItem[] = [];
  for (const call of input.calls) {
    if (call.at.getTime() < input.createdAt.getTime()) continue;
    if (!input.phones.some((phone) => phonesEqual(phone ?? '', call.phone))) continue;
    const item = historyFromCall(call);
    if (item) items.push(item);
  }
  for (const log of input.logs) {
    const item = historyFromLog(log);
    if (item) items.push(item);
  }
  items.sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0));
  return items.slice(0, CONTACT_HISTORY_LIMIT);
}
