import { useCallback, useEffect, useRef, useState } from 'react';
import { devDirectWsOrigin } from '../api/apiPrefix';
import { fetchCelebrationFeedHead, fetchCelebrationsSince } from '../api/celebrationFeed';
import { notifyAuthRejected } from '../api/sessionGate';
import { useVisibilityInterval } from './useVisibilityInterval';

/**
 * 서버 WS가 인증을 거부했을 때 닫는 코드들.
 * - 4001: 토큰 없음
 * - 4002: 토큰이 만료됐거나 서명이 다름
 * 1006·1008 처럼 연결만 끊긴 경우는 여기서 로그아웃하지 않고 다시 붙는다.
 */
const AUTH_REJECT_CLOSE_CODES = new Set<number>([4001, 4002]);

function buildWsUrl(token: string): string {
  const base = import.meta.env.VITE_WS_URL as string | undefined;
  if (base?.trim()) {
    const u = base.replace(/\/$/, '');
    return `${u}/ws?token=${encodeURIComponent(token)}`;
  }
  const direct = devDirectWsOrigin();
  if (direct) {
    return `${direct}/ws?token=${encodeURIComponent(token)}`;
  }
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${proto}//${window.location.host}/ws?token=${encodeURIComponent(token)}`;
}

export type InquiryCelebratePayload = {
  type: 'inquiry:celebrate';
  /** Dedup + poll cursor (server assigns). */
  eventId?: number;
  /** 멀티테넌트 격리 — 폴링·구버전 WS 호환 */
  tenantId?: string;
  /** 접수 상세 딥링크 — 구 이벤트·테스트에는 없을 수 있음 */
  inquiryId?: string;
  registrarName: string;
  customerName: string;
  inquiryNumber: string | null;
  source: string | null;
};

function isCelebratePayload(d: unknown): d is InquiryCelebratePayload {
  if (!d || typeof d !== 'object') return false;
  const o = d as Record<string, unknown>;
  return (
    o.type === 'inquiry:celebrate' &&
    typeof o.registrarName === 'string' &&
    typeof o.customerName === 'string'
  );
}

export type RosterAckPayload = {
  type: 'inquiry:rosterAck';
  messageKo: string;
  messageTh: string;
};

/** 호환용 — 예전 이름 */
export type CrewRosterAckPayload = RosterAckPayload;

/** 구버전 서버 `crew:rosterAck` 도 수신 후 정규화 */
function parseRosterAckPayload(d: unknown): RosterAckPayload | null {
  if (!d || typeof d !== 'object') return null;
  const o = d as Record<string, unknown>;
  const t = o.type;
  if (t !== 'inquiry:rosterAck' && t !== 'crew:rosterAck') return null;
  if (typeof o.messageKo !== 'string' || typeof o.messageTh !== 'string') return null;
  return { type: 'inquiry:rosterAck', messageKo: o.messageKo, messageTh: o.messageTh };
}

export type ChangeLogCategory = 'date' | 'cost' | 'extra' | 'team' | 'status' | 'etc';

export type ChangeLogRtPayload = {
  type: 'changelog:new';
  customerName: string;
  inquiryId: string | null;
  summary: string;
  categories: ChangeLogCategory[];
};

export type ScheduleAlertRtPayload = {
  type: 'schedule-alert:new';
  changeLogId: string;
  inquiryId: string | null;
  customerName: string;
  kind: 'date' | 'cancel' | 'cost';
  summary: string;
};

function parseScheduleAlertPayload(d: unknown): ScheduleAlertRtPayload | null {
  if (!d || typeof d !== 'object') return null;
  const o = d as Record<string, unknown>;
  if (o.type !== 'schedule-alert:new') return null;
  const kind =
    o.kind === 'date' || o.kind === 'cancel' || o.kind === 'cost' ? o.kind : null;
  if (!kind || typeof o.changeLogId !== 'string') return null;
  return {
    type: 'schedule-alert:new',
    changeLogId: o.changeLogId,
    inquiryId: typeof o.inquiryId === 'string' ? o.inquiryId : null,
    customerName: typeof o.customerName === 'string' ? o.customerName : '',
    kind,
    summary: typeof o.summary === 'string' ? o.summary : '',
  };
}

function parseChangeLogPayload(d: unknown): ChangeLogRtPayload | null {
  if (!d || typeof d !== 'object') return null;
  const o = d as Record<string, unknown>;
  if (o.type !== 'changelog:new') return null;
  return {
    type: 'changelog:new',
    customerName: typeof o.customerName === 'string' ? o.customerName : '',
    inquiryId: typeof o.inquiryId === 'string' ? o.inquiryId : null,
    summary: typeof o.summary === 'string' ? o.summary : '',
    categories: Array.isArray(o.categories) ? (o.categories as ChangeLogCategory[]) : [],
  };
}

export type ReviewPaybackRtPayload = {
  type: 'review-payback:new';
  requestId: string;
  customerName: string;
  orderFormId: string;
  inquiryId: string | null;
  summary: string;
};

function parseReviewPaybackPayload(d: unknown): ReviewPaybackRtPayload | null {
  if (!d || typeof d !== 'object') return null;
  const o = d as Record<string, unknown>;
  if (o.type !== 'review-payback:new') return null;
  return {
    type: 'review-payback:new',
    requestId: typeof o.requestId === 'string' ? o.requestId : '',
    customerName: typeof o.customerName === 'string' ? o.customerName : '',
    orderFormId: typeof o.orderFormId === 'string' ? o.orderFormId : '',
    inquiryId: typeof o.inquiryId === 'string' ? o.inquiryId : null,
    summary: typeof o.summary === 'string' ? o.summary : '',
  };
}

export type LandingContactRtPayload = {
  type: 'landing-contact:new';
  landingContactId: string;
  customerName: string;
  brandName: string | null;
  summary: string;
};

function parseLandingContactPayload(d: unknown): LandingContactRtPayload | null {
  if (!d || typeof d !== 'object') return null;
  const o = d as Record<string, unknown>;
  if (o.type !== 'landing-contact:new') return null;
  return {
    type: 'landing-contact:new',
    landingContactId: typeof o.landingContactId === 'string' ? o.landingContactId : '',
    customerName: typeof o.customerName === 'string' ? o.customerName : '',
    brandName: typeof o.brandName === 'string' ? o.brandName : null,
    summary: typeof o.summary === 'string' ? o.summary : '',
  };
}

export type DbMarketplaceHandoffConfirmedRtPayload = {
  type: 'db-marketplace:handoff-confirmed';
  listingId: string;
  targetInquiryId: string | null;
  customerName: string;
  sellerTenantName: string;
  buyerKind: 'PARTNER_TENANT' | 'EXTERNAL_COMPANY';
};

function parseDbMarketplaceHandoffConfirmedPayload(
  d: unknown,
): DbMarketplaceHandoffConfirmedRtPayload | null {
  if (!d || typeof d !== 'object') return null;
  const o = d as Record<string, unknown>;
  if (o.type !== 'db-marketplace:handoff-confirmed') return null;
  const buyerKind = o.buyerKind;
  if (buyerKind !== 'PARTNER_TENANT' && buyerKind !== 'EXTERNAL_COMPANY') return null;
  return {
    type: 'db-marketplace:handoff-confirmed',
    listingId: typeof o.listingId === 'string' ? o.listingId : '',
    targetInquiryId: typeof o.targetInquiryId === 'string' ? o.targetInquiryId : null,
    customerName: typeof o.customerName === 'string' ? o.customerName : '',
    sellerTenantName: typeof o.sellerTenantName === 'string' ? o.sellerTenantName : '',
    buyerKind,
  };
}

export type ScheduleDayMemoRtPayload = {
  type: 'schedule-day-memo:refresh';
  date: string;
};

function parseScheduleDayMemoPayload(d: unknown): ScheduleDayMemoRtPayload | null {
  if (!d || typeof d !== 'object') return null;
  const o = d as Record<string, unknown>;
  if (o.type !== 'schedule-day-memo:refresh') return null;
  if (typeof o.date !== 'string') return null;
  return { type: 'schedule-day-memo:refresh', date: o.date };
}

export type ScheduleNoticeBoardRtPayload = {
  type: 'schedule-notice-board:refresh';
};

function parseScheduleNoticeBoardPayload(d: unknown): ScheduleNoticeBoardRtPayload | null {
  if (!d || typeof d !== 'object') return null;
  const o = d as Record<string, unknown>;
  if (o.type !== 'schedule-notice-board:refresh') return null;
  return { type: 'schedule-notice-board:refresh' };
}

export type OrderFormCustomerLinkConfigRtPayload = {
  type: 'orderform:customerLinkConfigRefresh';
  operatingCompanyId?: string | null;
};

export type TelecrmIncomingRingRtPayload = {
  type: 'telecrm:incoming-ring';
  phone: string;
  match?: string;
  customerName?: string | null;
  inquiryId?: string | null;
  inquiryStatus?: string | null;
  address?: string | null;
  /**
   * 마케터 앱 업무에서 이 고객에게 전화를 걸었음(`telecrm:mobile-open`) — PC CRM 은 이 부재·보류(접수)를 불러오고
   * 숨고·미소 채팅방까지 연다. 없으면 일반 휴대폰 수신 벨.
   */
  mobileOpen?: {
    followupId: string | null;
    inquiryId: string | null;
    operatingCompanyId: string | null;
  } | null;
};

function parseTelecrmIncomingRingPayload(d: unknown): TelecrmIncomingRingRtPayload | null {
  if (!d || typeof d !== 'object') return null;
  const o = d as Record<string, unknown>;
  if (o.type !== 'telecrm:incoming-ring' && o.type !== 'telecrm:mobile-open') return null;
  const phone = typeof o.phone === 'string' ? o.phone.replace(/\D/g, '') : '';
  if (phone.length < 4) return null;
  const str = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : null);
  const mobileOpen =
    o.type === 'telecrm:mobile-open'
      ? { followupId: str(o.followupId), inquiryId: str(o.inquiryId), operatingCompanyId: str(o.operatingCompanyId) }
      : null;
  return {
    mobileOpen,
    type: 'telecrm:incoming-ring',
    phone,
    match: typeof o.match === 'string' ? o.match : undefined,
    customerName: typeof o.customerName === 'string' ? o.customerName : o.customerName == null ? null : undefined,
    inquiryId: typeof o.inquiryId === 'string' ? o.inquiryId : o.inquiryId == null ? null : undefined,
    inquiryStatus: typeof o.inquiryStatus === 'string' ? o.inquiryStatus : o.inquiryStatus == null ? null : undefined,
    address: typeof o.address === 'string' ? o.address : o.address == null ? null : undefined,
  };
}

export type CardPaymentApprovedPayload = {
  type: 'card-payment:approved';
  inquiryId: string;
  customerName: string;
  inquiryNumber: string | null;
  amountWon: number;
  pgReceiptUrl?: string | null;
};

function parseCardPaymentApprovedPayload(d: unknown): CardPaymentApprovedPayload | null {
  if (!d || typeof d !== 'object') return null;
  const o = d as Record<string, unknown>;
  if (o.type !== 'card-payment:approved') return null;
  if (typeof o.inquiryId !== 'string' || typeof o.customerName !== 'string') return null;
  const amountWon = Number(o.amountWon);
  if (!Number.isFinite(amountWon)) return null;
  return {
    type: 'card-payment:approved',
    inquiryId: o.inquiryId,
    customerName: o.customerName,
    inquiryNumber: typeof o.inquiryNumber === 'string' ? o.inquiryNumber : null,
    amountWon,
    pgReceiptUrl: typeof o.pgReceiptUrl === 'string' ? o.pgReceiptUrl : null,
  };
}

function parseOrderFormCustomerLinkConfigPayload(
  d: unknown,
): OrderFormCustomerLinkConfigRtPayload | null {
  if (!d || typeof d !== 'object') return null;
  const o = d as Record<string, unknown>;
  if (o.type !== 'orderform:customerLinkConfigRefresh') return null;
  return {
    type: 'orderform:customerLinkConfigRefresh',
    operatingCompanyId:
      typeof o.operatingCompanyId === 'string'
        ? o.operatingCompanyId
        : o.operatingCompanyId == null
          ? null
          : undefined,
  };
}

type Bucket = {
  token: string;
  ws: WebSocket | null;
  reconnectTimer: ReturnType<typeof setTimeout> | undefined;
  tearDown: boolean;
  refreshListeners: Set<() => void>;
  connectionListeners: Set<(connected: boolean) => void>;
  celebrationListeners: Set<(p: InquiryCelebratePayload) => void>;
  cardPaymentListeners: Set<(p: CardPaymentApprovedPayload) => void>;
  rosterAckListeners: Set<(p: RosterAckPayload) => void>;
  changeLogListeners: Set<(p: ChangeLogRtPayload) => void>;
  scheduleAlertListeners: Set<(p: ScheduleAlertRtPayload) => void>;
  reviewPaybackListeners: Set<(p: ReviewPaybackRtPayload) => void>;
  landingContactListeners: Set<(p: LandingContactRtPayload) => void>;
  scheduleDayMemoListeners: Set<(p: ScheduleDayMemoRtPayload) => void>;
  scheduleNoticeBoardListeners: Set<(p: ScheduleNoticeBoardRtPayload) => void>;
  marketplaceHandoffConfirmedListeners: Set<(p: DbMarketplaceHandoffConfirmedRtPayload) => void>;
  customerLinkConfigListeners: Set<(p: OrderFormCustomerLinkConfigRtPayload) => void>;
  telecrmIncomingRingListeners: Set<(p: TelecrmIncomingRingRtPayload) => void>;
};

const buckets = new Map<string, Bucket>();

function bucketHasSubscribers(bucket: Bucket): boolean {
  return (
    bucket.refreshListeners.size > 0 ||
    bucket.celebrationListeners.size > 0 ||
    bucket.cardPaymentListeners.size > 0 ||
    bucket.rosterAckListeners.size > 0 ||
    bucket.changeLogListeners.size > 0 ||
    bucket.scheduleAlertListeners.size > 0 ||
    bucket.reviewPaybackListeners.size > 0 ||
    bucket.landingContactListeners.size > 0 ||
    bucket.scheduleDayMemoListeners.size > 0 ||
    bucket.scheduleNoticeBoardListeners.size > 0 ||
    bucket.marketplaceHandoffConfirmedListeners.size > 0 ||
    bucket.customerLinkConfigListeners.size > 0 ||
    bucket.telecrmIncomingRingListeners.size > 0
  );
}

function notifyConnection(bucket: Bucket, connected: boolean) {
  for (const fn of bucket.connectionListeners) {
    try {
      fn(connected);
    } catch {
      /* ignore */
    }
  }
}

function connectBucket(bucket: Bucket) {
  if (bucket.tearDown) return;
  if (bucket.ws && (bucket.ws.readyState === WebSocket.OPEN || bucket.ws.readyState === WebSocket.CONNECTING)) {
    return;
  }
  try {
    bucket.ws = new WebSocket(buildWsUrl(bucket.token));
  } catch {
    bucket.reconnectTimer = setTimeout(() => {
      bucket.reconnectTimer = undefined;
      if (!bucket.tearDown && bucketHasSubscribers(bucket)) connectBucket(bucket);
    }, 3000);
    return;
  }

  const ws = bucket.ws;
  ws.onopen = () => notifyConnection(bucket, true);
  ws.onmessage = (ev) => {
    try {
      const data = JSON.parse(String(ev.data)) as { type?: string };
      if (data?.type === 'tenant:capabilities') {
        window.dispatchEvent(new Event('cbiseo:tenant-capabilities'));
      }
      if (data?.type === 'bank_deposit:team') {
        window.dispatchEvent(new CustomEvent('cbiseo:bank-deposit-team', { detail: data }));
      }
      if (data?.type === 'telecrm:app-presence') {
        window.dispatchEvent(new CustomEvent('cbiseo:telecrm-app-presence', { detail: data }));
      }
      if (data?.type === 'bank_deposit') {
        window.dispatchEvent(new CustomEvent('cbiseo:bank-deposit', { detail: data }));
      }
      if (data?.type === 'inbox:refresh') {
        for (const fn of bucket.refreshListeners) {
          try {
            fn();
          } catch {
            /* ignore */
          }
        }
      }
      if (isCelebratePayload(data)) {
        for (const fn of bucket.celebrationListeners) {
          try {
            fn(data);
          } catch {
            /* ignore */
          }
        }
      }
      const cardPaid = parseCardPaymentApprovedPayload(data);
      if (cardPaid) {
        for (const fn of bucket.cardPaymentListeners) {
          try {
            fn(cardPaid);
          } catch {
            /* ignore */
          }
        }
      }
      const rosterAck = parseRosterAckPayload(data);
      if (rosterAck) {
        for (const fn of bucket.rosterAckListeners) {
          try {
            fn(rosterAck);
          } catch {
            /* ignore */
          }
        }
      }
      const changeLog = parseChangeLogPayload(data);
      if (changeLog) {
        for (const fn of bucket.changeLogListeners) {
          try {
            fn(changeLog);
          } catch {
            /* ignore */
          }
        }
      }
      const scheduleAlert = parseScheduleAlertPayload(data);
      if (scheduleAlert) {
        for (const fn of bucket.scheduleAlertListeners) {
          try {
            fn(scheduleAlert);
          } catch {
            /* ignore */
          }
        }
      }
      const reviewPayback = parseReviewPaybackPayload(data);
      if (reviewPayback) {
        for (const fn of bucket.reviewPaybackListeners) {
          try {
            fn(reviewPayback);
          } catch {
            /* ignore */
          }
        }
      }
      const landingContact = parseLandingContactPayload(data);
      if (landingContact) {
        for (const fn of bucket.landingContactListeners) {
          try {
            fn(landingContact);
          } catch {
            /* ignore */
          }
        }
      }
      const handoffConfirmed = parseDbMarketplaceHandoffConfirmedPayload(data);
      if (handoffConfirmed) {
        for (const fn of bucket.marketplaceHandoffConfirmedListeners) {
          try {
            fn(handoffConfirmed);
          } catch {
            /* ignore */
          }
        }
      }
      const scheduleDayMemo = parseScheduleDayMemoPayload(data);
      if (scheduleDayMemo) {
        for (const fn of bucket.scheduleDayMemoListeners) {
          try {
            fn(scheduleDayMemo);
          } catch {
            /* ignore */
          }
        }
      }
      const scheduleNoticeBoard = parseScheduleNoticeBoardPayload(data);
      if (scheduleNoticeBoard) {
        for (const fn of bucket.scheduleNoticeBoardListeners) {
          try {
            fn(scheduleNoticeBoard);
          } catch {
            /* ignore */
          }
        }
      }
      const customerLinkConfig = parseOrderFormCustomerLinkConfigPayload(data);
      if (customerLinkConfig) {
        for (const fn of bucket.customerLinkConfigListeners) {
          try {
            fn(customerLinkConfig);
          } catch {
            /* ignore */
          }
        }
      }
      const telecrmIncomingRing = parseTelecrmIncomingRingPayload(data);
      if (telecrmIncomingRing) {
        for (const fn of bucket.telecrmIncomingRingListeners) {
          try {
            fn(telecrmIncomingRing);
          } catch {
            /* ignore */
          }
        }
      }
    } catch {
      /* ignore */
    }
  };
  ws.onclose = (ev) => {
    notifyConnection(bucket, false);
    bucket.ws = null;
    /**
     * 토큰 만료·거부 코드면 같은 토큰으로 재연결 시도하지 않는다.
     * 클라이언트 store에 알려 토큰을 비우고 로그인 화면으로 이동시키도록 한다.
     */
    if (AUTH_REJECT_CLOSE_CODES.has(ev.code)) {
      bucket.tearDown = true;
      if (bucket.reconnectTimer) {
        clearTimeout(bucket.reconnectTimer);
        bucket.reconnectTimer = undefined;
      }
      try {
        notifyAuthRejected('ws_close', ev.code);
      } catch {
        /* ignore */
      }
      return;
    }
    if (bucket.tearDown || !bucketHasSubscribers(bucket)) return;
    bucket.reconnectTimer = setTimeout(() => {
      bucket.reconnectTimer = undefined;
      if (!bucket.tearDown && bucketHasSubscribers(bucket)) connectBucket(bucket);
    }, 3000);
  };
  ws.onerror = () => {
    try {
      ws.close();
    } catch {
      /* ignore */
    }
  };
}

function destroyBucketIfIdle(token: string) {
  const bucket = buckets.get(token);
  if (!bucket) return;
  if (
    bucket.refreshListeners.size > 0 ||
    bucket.connectionListeners.size > 0 ||
    bucket.celebrationListeners.size > 0 ||
    bucket.cardPaymentListeners.size > 0 ||
    bucket.rosterAckListeners.size > 0 ||
    bucket.changeLogListeners.size > 0 ||
    bucket.scheduleAlertListeners.size > 0 ||
    bucket.reviewPaybackListeners.size > 0 ||
    bucket.landingContactListeners.size > 0 ||
    bucket.scheduleDayMemoListeners.size > 0 ||
    bucket.scheduleNoticeBoardListeners.size > 0 ||
    bucket.marketplaceHandoffConfirmedListeners.size > 0 ||
    bucket.customerLinkConfigListeners.size > 0
  )
    return;
  bucket.tearDown = true;
  if (bucket.reconnectTimer) {
    clearTimeout(bucket.reconnectTimer);
    bucket.reconnectTimer = undefined;
  }
  try {
    bucket.ws?.close();
  } catch {
    /* ignore */
  }
  bucket.ws = null;
  buckets.delete(token);
}

/**
 * Subscribe to inbox:refresh over /ws (refetch messages, nav badges). One socket per JWT.
 */
export function useInboxRealtime(
  token: string | null,
  onRefresh: () => void,
  enabled: boolean
): { connected: boolean } {
  const onRefreshRef = useRef(onRefresh);
  useEffect(() => {
    onRefreshRef.current = onRefresh;
  });
  const [connected, setConnected] = useState(false);

  useEffect(() => {
    if (!enabled || !token) {
      setConnected(false);
      return;
    }

    let b = buckets.get(token);
    if (!b) {
      b = {
        token,
        ws: null,
        reconnectTimer: undefined,
        tearDown: false,
        refreshListeners: new Set(),
        connectionListeners: new Set(),
        celebrationListeners: new Set(),
        cardPaymentListeners: new Set(),
        rosterAckListeners: new Set(),
        changeLogListeners: new Set(),
        scheduleAlertListeners: new Set(),
        reviewPaybackListeners: new Set(),
        landingContactListeners: new Set(),
        scheduleDayMemoListeners: new Set(),
        scheduleNoticeBoardListeners: new Set(),
        marketplaceHandoffConfirmedListeners: new Set(),
        customerLinkConfigListeners: new Set(),
        telecrmIncomingRingListeners: new Set(),
      };
      buckets.set(token, b);
    } else {
      b.tearDown = false;
    }

    const refresh = () => onRefreshRef.current();
    const onConn = (c: boolean) => setConnected(c);

    b.refreshListeners.add(refresh);
    b.connectionListeners.add(onConn);

    const onStaffAppFcm = () => onRefreshRef.current();
    window.addEventListener('cbiseo:inbox-refresh', onStaffAppFcm);

    connectBucket(b);
    if (b.ws?.readyState === WebSocket.OPEN) {
      setConnected(true);
    }

    return () => {
      window.removeEventListener('cbiseo:inbox-refresh', onStaffAppFcm);
      const bucket = buckets.get(token);
      if (bucket) {
        bucket.refreshListeners.delete(refresh);
        bucket.connectionListeners.delete(onConn);
      }
      setConnected(false);
      destroyBucketIfIdle(token);
    };
  }, [token, enabled]);

  return { connected };
}

function celebratePayloadMatchesSession(
  p: InquiryCelebratePayload,
  sessionTenantId: string | null | undefined,
): boolean {
  if (!sessionTenantId) return true;
  const payloadTenant = typeof p.tenantId === 'string' ? p.tenantId.trim() : '';
  if (!payloadTenant) return true;
  return payloadTenant === sessionTenantId;
}

/**
 * Staff-only inquiry:celebrate toast; uses WebSocket when available, otherwise HTTP poll
 * (proxies like Cloudflare may block /ws).
 * `sessionTenantId` — JWT 테넌트와 payload.tenantId 불일치 시 무시 (멀티테넌트 이중 안전망).
 */
export function useInquiryCelebrateRealtime(
  token: string | null,
  onCelebrate: (p: InquiryCelebratePayload) => void,
  enabled: boolean,
  sessionTenantId?: string | null,
): void {
  const onCelebrateRef = useRef(onCelebrate);
  useEffect(() => {
    onCelebrateRef.current = onCelebrate;
  });
  const sessionTenantIdRef = useRef(sessionTenantId);
  useEffect(() => {
    sessionTenantIdRef.current = sessionTenantId;
  }, [sessionTenantId]);
  const lastEventIdRef = useRef(0);
  const bootstrappedRef = useRef(false);
  const seenIdsRef = useRef(new Set<number>());
  const [wsConnected, setWsConnected] = useState(false);

  const emitCelebrate = useCallback((p: InquiryCelebratePayload) => {
    if (!celebratePayloadMatchesSession(p, sessionTenantIdRef.current)) return;
    if (typeof p.eventId === 'number') {
      if (seenIdsRef.current.has(p.eventId)) return;
      seenIdsRef.current.add(p.eventId);
      while (seenIdsRef.current.size > 64) {
        const first = seenIdsRef.current.values().next().value;
        if (first !== undefined) seenIdsRef.current.delete(first);
      }
      lastEventIdRef.current = Math.max(lastEventIdRef.current, p.eventId);
    }
    onCelebrateRef.current(p);
  }, []);

  useEffect(() => {
    if (!enabled || !token) {
      setWsConnected(false);
      return;
    }
    lastEventIdRef.current = 0;
    bootstrappedRef.current = false;
    seenIdsRef.current.clear();

    let b = buckets.get(token);
    if (!b) {
      b = {
        token,
        ws: null,
        reconnectTimer: undefined,
        tearDown: false,
        refreshListeners: new Set(),
        connectionListeners: new Set(),
        celebrationListeners: new Set(),
        cardPaymentListeners: new Set(),
        rosterAckListeners: new Set(),
        changeLogListeners: new Set(),
        scheduleAlertListeners: new Set(),
        reviewPaybackListeners: new Set(),
        landingContactListeners: new Set(),
        scheduleDayMemoListeners: new Set(),
        scheduleNoticeBoardListeners: new Set(),
        marketplaceHandoffConfirmedListeners: new Set(),
        customerLinkConfigListeners: new Set(),
        telecrmIncomingRingListeners: new Set(),
      };
      buckets.set(token, b);
    } else {
      b.tearDown = false;
    }

    const listener = (p: InquiryCelebratePayload) => emitCelebrate(p);
    b.celebrationListeners.add(listener);
    const onConn = (c: boolean) => setWsConnected(c);
    b.connectionListeners.add(onConn);
    connectBucket(b);
    if (b.ws?.readyState === WebSocket.OPEN) setWsConnected(true);

    return () => {
      const bucket = buckets.get(token);
      if (bucket) {
        bucket.celebrationListeners.delete(listener);
        bucket.connectionListeners.delete(onConn);
      }
      setWsConnected(false);
      destroyBucketIfIdle(token);
    };
  }, [token, enabled, emitCelebrate]);

  const pollCelebrations = useCallback(() => {
    if (!enabled || !token) return;
    if (wsConnected) return;
    void (async () => {
      try {
        if (!bootstrappedRef.current) {
          const head = await fetchCelebrationFeedHead(token);
          bootstrappedRef.current = true;
          lastEventIdRef.current = Math.max(lastEventIdRef.current, head.lastId);
          return;
        }
        const r = await fetchCelebrationsSince(token, lastEventIdRef.current);
        lastEventIdRef.current = Math.max(lastEventIdRef.current, r.lastId);
        for (const item of r.items) {
          emitCelebrate(item as InquiryCelebratePayload);
        }
      } catch {
        /* ignore */
      }
    })();
  }, [enabled, token, wsConnected, emitCelebrate]);

  /** Same cadence as AdminLayout nav badge fallback (15s) when WebSocket is down. */
  useVisibilityInterval(pollCelebrations, enabled && token && !wsConnected ? 15000 : 0);
}

/** 크루·팀장 공통: 현장 팀원 구성 변경 시 상단 확인 배너 (한·태 동시 표시). */
export function useRosterAckRealtime(
  token: string | null,
  onRosterAck: (p: RosterAckPayload) => void,
  enabled: boolean
): void {
  const onRosterAckRef = useRef(onRosterAck);
  useEffect(() => {
    onRosterAckRef.current = onRosterAck;
  });

  useEffect(() => {
    if (!enabled || !token) return;

    let b = buckets.get(token);
    if (!b) {
      b = {
        token,
        ws: null,
        reconnectTimer: undefined,
        tearDown: false,
        refreshListeners: new Set(),
        connectionListeners: new Set(),
        celebrationListeners: new Set(),
        cardPaymentListeners: new Set(),
        rosterAckListeners: new Set(),
        changeLogListeners: new Set(),
        scheduleAlertListeners: new Set(),
        reviewPaybackListeners: new Set(),
        landingContactListeners: new Set(),
        scheduleDayMemoListeners: new Set(),
        scheduleNoticeBoardListeners: new Set(),
        marketplaceHandoffConfirmedListeners: new Set(),
        customerLinkConfigListeners: new Set(),
        telecrmIncomingRingListeners: new Set(),
      };
      buckets.set(token, b);
    } else {
      b.tearDown = false;
    }

    const listener = (p: RosterAckPayload) => onRosterAckRef.current(p);
    b.rosterAckListeners.add(listener);
    const noopConn = () => {};
    b.connectionListeners.add(noopConn);
    connectBucket(b);

    return () => {
      const bucket = buckets.get(token);
      if (bucket) {
        bucket.rosterAckListeners.delete(listener);
        bucket.connectionListeners.delete(noopConn);
      }
      destroyBucketIfIdle(token);
    };
  }, [token, enabled]);
}

/** @deprecated `useRosterAckRealtime` 사용 */
export const useCrewRosterAckRealtime = useRosterAckRealtime;

/** 인증결제 승인 — 팀장·관리자 화면에 바로 알린다. */
export function useCardPaymentApprovedRealtime(
  token: string | null,
  onApproved: (p: CardPaymentApprovedPayload) => void,
  enabled: boolean,
): void {
  const onApprovedRef = useRef(onApproved);
  useEffect(() => {
    onApprovedRef.current = onApproved;
  });

  useEffect(() => {
    if (!enabled || !token) return;

    let b = buckets.get(token);
    if (!b) {
      b = {
        token,
        ws: null,
        reconnectTimer: undefined,
        tearDown: false,
        refreshListeners: new Set(),
        connectionListeners: new Set(),
        celebrationListeners: new Set(),
        cardPaymentListeners: new Set(),
        rosterAckListeners: new Set(),
        changeLogListeners: new Set(),
        scheduleAlertListeners: new Set(),
        reviewPaybackListeners: new Set(),
        landingContactListeners: new Set(),
        scheduleDayMemoListeners: new Set(),
        scheduleNoticeBoardListeners: new Set(),
        marketplaceHandoffConfirmedListeners: new Set(),
        customerLinkConfigListeners: new Set(),
        telecrmIncomingRingListeners: new Set(),
      };
      buckets.set(token, b);
    } else {
      b.tearDown = false;
    }

    const listener = (p: CardPaymentApprovedPayload) => onApprovedRef.current(p);
    b.cardPaymentListeners.add(listener);
    const noopConn = () => {};
    b.connectionListeners.add(noopConn);
    connectBucket(b);

    return () => {
      const bucket = buckets.get(token);
      if (bucket) {
        bucket.cardPaymentListeners.delete(listener);
        bucket.connectionListeners.delete(noopConn);
      }
      destroyBucketIfIdle(token);
    };
  }, [token, enabled]);
}

/**
 * 스태프(관리자·마케터) 전용: 접수 변경 이력이 생기면 알림.
 * 종 아이콘 미확인 수 재조회 + (중요 변경) 토스트에 사용. 단일 소켓 공유.
 */
export function useChangeLogRealtime(
  token: string | null,
  onChangeLog: (p: ChangeLogRtPayload) => void,
  enabled: boolean
): void {
  const onChangeLogRef = useRef(onChangeLog);
  useEffect(() => {
    onChangeLogRef.current = onChangeLog;
  });

  useEffect(() => {
    if (!enabled || !token) return;

    let b = buckets.get(token);
    if (!b) {
      b = {
        token,
        ws: null,
        reconnectTimer: undefined,
        tearDown: false,
        refreshListeners: new Set(),
        connectionListeners: new Set(),
        celebrationListeners: new Set(),
        cardPaymentListeners: new Set(),
        rosterAckListeners: new Set(),
        changeLogListeners: new Set(),
        scheduleAlertListeners: new Set(),
        reviewPaybackListeners: new Set(),
        landingContactListeners: new Set(),
        scheduleDayMemoListeners: new Set(),
        scheduleNoticeBoardListeners: new Set(),
        marketplaceHandoffConfirmedListeners: new Set(),
        customerLinkConfigListeners: new Set(),
        telecrmIncomingRingListeners: new Set(),
      };
      buckets.set(token, b);
    } else {
      b.tearDown = false;
    }

    const listener = (p: ChangeLogRtPayload) => onChangeLogRef.current(p);
    b.changeLogListeners.add(listener);
    const noopConn = () => {};
    b.connectionListeners.add(noopConn);
    connectBucket(b);

    return () => {
      const bucket = buckets.get(token);
      if (bucket) {
        bucket.changeLogListeners.delete(listener);
        bucket.connectionListeners.delete(noopConn);
      }
      destroyBucketIfIdle(token);
    };
  }, [token, enabled]);
}

/** 일정 긴급 알림(사이렌) — 취소·날짜 변경 WS */
export function useScheduleAlertRealtime(
  token: string | null,
  onAlert: (p: ScheduleAlertRtPayload) => void,
  enabled: boolean,
): void {
  const onRef = useRef(onAlert);
  useEffect(() => {
    onRef.current = onAlert;
  });

  useEffect(() => {
    if (!enabled || !token) return;

    let b = buckets.get(token);
    if (!b) {
      b = {
        token,
        ws: null,
        reconnectTimer: undefined,
        tearDown: false,
        refreshListeners: new Set(),
        connectionListeners: new Set(),
        celebrationListeners: new Set(),
        cardPaymentListeners: new Set(),
        rosterAckListeners: new Set(),
        changeLogListeners: new Set(),
        scheduleAlertListeners: new Set(),
        reviewPaybackListeners: new Set(),
        landingContactListeners: new Set(),
        scheduleDayMemoListeners: new Set(),
        scheduleNoticeBoardListeners: new Set(),
        marketplaceHandoffConfirmedListeners: new Set(),
        customerLinkConfigListeners: new Set(),
        telecrmIncomingRingListeners: new Set(),
      };
      buckets.set(token, b);
    } else {
      b.tearDown = false;
    }

    const listener = (p: ScheduleAlertRtPayload) => onRef.current(p);
    b.scheduleAlertListeners.add(listener);
    const noopConn = () => {};
    b.connectionListeners.add(noopConn);
    connectBucket(b);

    return () => {
      const bucket = buckets.get(token);
      if (bucket) {
        bucket.scheduleAlertListeners.delete(listener);
        bucket.connectionListeners.delete(noopConn);
      }
      destroyBucketIfIdle(token);
    };
  }, [token, enabled]);
}

/** 스태프: 페이백/리뷰 신규 신청 WS 토스트·배지 갱신 */
export function useReviewPaybackRealtime(
  token: string | null,
  onReviewPayback: (p: ReviewPaybackRtPayload) => void,
  enabled: boolean,
): void {
  const onRef = useRef(onReviewPayback);
  useEffect(() => {
    onRef.current = onReviewPayback;
  });

  useEffect(() => {
    if (!enabled || !token) return;

    let b = buckets.get(token);
    if (!b) {
      b = {
        token,
        ws: null,
        reconnectTimer: undefined,
        tearDown: false,
        refreshListeners: new Set(),
        connectionListeners: new Set(),
        celebrationListeners: new Set(),
        cardPaymentListeners: new Set(),
        rosterAckListeners: new Set(),
        changeLogListeners: new Set(),
        scheduleAlertListeners: new Set(),
        reviewPaybackListeners: new Set(),
        landingContactListeners: new Set(),
        scheduleDayMemoListeners: new Set(),
        scheduleNoticeBoardListeners: new Set(),
        marketplaceHandoffConfirmedListeners: new Set(),
        customerLinkConfigListeners: new Set(),
        telecrmIncomingRingListeners: new Set(),
      };
      buckets.set(token, b);
    } else {
      b.tearDown = false;
    }

    const listener = (p: ReviewPaybackRtPayload) => onRef.current(p);
    b.reviewPaybackListeners.add(listener);
    const noopConn = () => {};
    b.connectionListeners.add(noopConn);
    connectBucket(b);

    return () => {
      const bucket = buckets.get(token);
      if (bucket) {
        bucket.reviewPaybackListeners.delete(listener);
        bucket.connectionListeners.delete(noopConn);
      }
      destroyBucketIfIdle(token);
    };
  }, [token, enabled]);
}

/** 스태프: 랜딩 문의 신규 접수 — 상단 알림 바·배지 갱신 */
export function useLandingContactRealtime(
  token: string | null,
  onLandingContact: (p: LandingContactRtPayload) => void,
  enabled: boolean,
): void {
  const onRef = useRef(onLandingContact);
  useEffect(() => {
    onRef.current = onLandingContact;
  });

  useEffect(() => {
    if (!enabled || !token) return;

    let b = buckets.get(token);
    if (!b) {
      b = {
        token,
        ws: null,
        reconnectTimer: undefined,
        tearDown: false,
        refreshListeners: new Set(),
        connectionListeners: new Set(),
        celebrationListeners: new Set(),
        cardPaymentListeners: new Set(),
        rosterAckListeners: new Set(),
        changeLogListeners: new Set(),
        scheduleAlertListeners: new Set(),
        reviewPaybackListeners: new Set(),
        landingContactListeners: new Set(),
        scheduleDayMemoListeners: new Set(),
        scheduleNoticeBoardListeners: new Set(),
        marketplaceHandoffConfirmedListeners: new Set(),
        customerLinkConfigListeners: new Set(),
        telecrmIncomingRingListeners: new Set(),
      };
      buckets.set(token, b);
    } else {
      b.tearDown = false;
    }

    const listener = (p: LandingContactRtPayload) => onRef.current(p);
    b.landingContactListeners.add(listener);
    const noopConn = () => {};
    b.connectionListeners.add(noopConn);
    connectBucket(b);

    return () => {
      const bucket = buckets.get(token);
      if (bucket) {
        bucket.landingContactListeners.delete(listener);
        bucket.connectionListeners.delete(noopConn);
      }
      destroyBucketIfIdle(token);
    };
  }, [token, enabled]);
}

/** 정보공유: 판매자 인계 확정 — 구매 업체 상단 배너 */
export function useDbMarketplaceHandoffConfirmedRealtime(
  token: string | null,
  onHandoffConfirmed: (p: DbMarketplaceHandoffConfirmedRtPayload) => void,
  enabled: boolean,
): void {
  const onRef = useRef(onHandoffConfirmed);
  useEffect(() => {
    onRef.current = onHandoffConfirmed;
  });

  useEffect(() => {
    if (!enabled || !token) return;

    let b = buckets.get(token);
    if (!b) {
      b = {
        token,
        ws: null,
        reconnectTimer: undefined,
        tearDown: false,
        refreshListeners: new Set(),
        connectionListeners: new Set(),
        celebrationListeners: new Set(),
        cardPaymentListeners: new Set(),
        rosterAckListeners: new Set(),
        changeLogListeners: new Set(),
        scheduleAlertListeners: new Set(),
        reviewPaybackListeners: new Set(),
        landingContactListeners: new Set(),
        scheduleDayMemoListeners: new Set(),
        scheduleNoticeBoardListeners: new Set(),
        marketplaceHandoffConfirmedListeners: new Set(),
        customerLinkConfigListeners: new Set(),
        telecrmIncomingRingListeners: new Set(),
      };
      buckets.set(token, b);
    } else {
      b.tearDown = false;
    }

    const listener = (p: DbMarketplaceHandoffConfirmedRtPayload) => onRef.current(p);
    b.marketplaceHandoffConfirmedListeners.add(listener);
    const noopConn = () => {};
    b.connectionListeners.add(noopConn);
    connectBucket(b);

    return () => {
      const bucket = buckets.get(token);
      if (bucket) {
        bucket.marketplaceHandoffConfirmedListeners.delete(listener);
        bucket.connectionListeners.delete(noopConn);
      }
      destroyBucketIfIdle(token);
    };
  }, [token, enabled]);
}

/** 스태프: 스케줄 당일 공유 메모 갱신 */
export function useScheduleDayStaffMemoRealtime(
  token: string | null,
  onRefresh: (p: ScheduleDayMemoRtPayload) => void,
  enabled: boolean,
): void {
  const onRef = useRef(onRefresh);
  useEffect(() => {
    onRef.current = onRefresh;
  });

  useEffect(() => {
    if (!enabled || !token) return;

    let b = buckets.get(token);
    if (!b) {
      b = {
        token,
        ws: null,
        reconnectTimer: undefined,
        tearDown: false,
        refreshListeners: new Set(),
        connectionListeners: new Set(),
        celebrationListeners: new Set(),
        cardPaymentListeners: new Set(),
        rosterAckListeners: new Set(),
        changeLogListeners: new Set(),
        scheduleAlertListeners: new Set(),
        reviewPaybackListeners: new Set(),
        landingContactListeners: new Set(),
        scheduleDayMemoListeners: new Set(),
        scheduleNoticeBoardListeners: new Set(),
        marketplaceHandoffConfirmedListeners: new Set(),
        customerLinkConfigListeners: new Set(),
        telecrmIncomingRingListeners: new Set(),
      };
      buckets.set(token, b);
    } else {
      b.tearDown = false;
    }

    const listener = (p: ScheduleDayMemoRtPayload) => onRef.current(p);
    b.scheduleDayMemoListeners.add(listener);
    const noopConn = () => {};
    b.connectionListeners.add(noopConn);
    connectBucket(b);

    return () => {
      const bucket = buckets.get(token);
      if (bucket) {
        bucket.scheduleDayMemoListeners.delete(listener);
        bucket.connectionListeners.delete(noopConn);
      }
      destroyBucketIfIdle(token);
    };
  }, [token, enabled]);
}

/** 스태프: 스케줄 공유 메모판 갱신 */
export function useScheduleStaffNoticeBoardRealtime(
  token: string | null,
  onRefresh: (p: ScheduleNoticeBoardRtPayload) => void,
  enabled: boolean,
): void {
  const onRef = useRef(onRefresh);
  useEffect(() => {
    onRef.current = onRefresh;
  });

  useEffect(() => {
    if (!enabled || !token) return;

    let b = buckets.get(token);
    if (!b) {
      b = {
        token,
        ws: null,
        reconnectTimer: undefined,
        tearDown: false,
        refreshListeners: new Set(),
        connectionListeners: new Set(),
        celebrationListeners: new Set(),
        cardPaymentListeners: new Set(),
        rosterAckListeners: new Set(),
        changeLogListeners: new Set(),
        scheduleAlertListeners: new Set(),
        reviewPaybackListeners: new Set(),
        landingContactListeners: new Set(),
        scheduleDayMemoListeners: new Set(),
        scheduleNoticeBoardListeners: new Set(),
        marketplaceHandoffConfirmedListeners: new Set(),
        customerLinkConfigListeners: new Set(),
        telecrmIncomingRingListeners: new Set(),
      };
      buckets.set(token, b);
    } else {
      b.tearDown = false;
    }

    const listener = (_p: ScheduleNoticeBoardRtPayload) => onRef.current(_p);
    b.scheduleNoticeBoardListeners.add(listener);
    const noopConn = () => {};
    b.connectionListeners.add(noopConn);
    connectBucket(b);

    return () => {
      const bucket = buckets.get(token);
      if (bucket) {
        bucket.scheduleNoticeBoardListeners.delete(listener);
        bucket.connectionListeners.delete(noopConn);
      }
      destroyBucketIfIdle(token);
    };
  }, [token, enabled]);
}

/** 스태ff: 고객 링크 설정 저장 시 캐시 무효화·재조회 */
export function useOrderFormCustomerLinkConfigRealtime(
  token: string | null,
  onRefresh: (p: OrderFormCustomerLinkConfigRtPayload) => void,
  enabled: boolean,
): void {
  const onRef = useRef(onRefresh);
  useEffect(() => {
    onRef.current = onRefresh;
  });

  useEffect(() => {
    if (!enabled || !token) return;

    let b = buckets.get(token);
    if (!b) {
      b = {
        token,
        ws: null,
        reconnectTimer: undefined,
        tearDown: false,
        refreshListeners: new Set(),
        connectionListeners: new Set(),
        celebrationListeners: new Set(),
        cardPaymentListeners: new Set(),
        rosterAckListeners: new Set(),
        changeLogListeners: new Set(),
        scheduleAlertListeners: new Set(),
        reviewPaybackListeners: new Set(),
        landingContactListeners: new Set(),
        scheduleDayMemoListeners: new Set(),
        scheduleNoticeBoardListeners: new Set(),
        marketplaceHandoffConfirmedListeners: new Set(),
        customerLinkConfigListeners: new Set(),
        telecrmIncomingRingListeners: new Set(),
      };
      buckets.set(token, b);
    } else {
      b.tearDown = false;
    }

    const listener = (p: OrderFormCustomerLinkConfigRtPayload) => onRef.current(p);
    b.customerLinkConfigListeners.add(listener);
    const noopConn = () => {};
    b.connectionListeners.add(noopConn);
    connectBucket(b);

    return () => {
      const bucket = buckets.get(token);
      if (bucket) {
        bucket.customerLinkConfigListeners.delete(listener);
        bucket.connectionListeners.delete(noopConn);
      }
      destroyBucketIfIdle(token);
    };
  }, [token, enabled]);
}

/** 휴대폰 SIM 수신 → PC CRM 고객 lookup 자동 반영 */
export function useTelecrmIncomingRingRealtime(
  token: string | null,
  onIncomingRing: (p: TelecrmIncomingRingRtPayload) => void,
  enabled: boolean,
): void {
  const onRef = useRef(onIncomingRing);
  useEffect(() => {
    onRef.current = onIncomingRing;
  });

  useEffect(() => {
    if (!enabled || !token) return;

    let b = buckets.get(token);
    if (!b) {
      b = {
        token,
        ws: null,
        reconnectTimer: undefined,
        tearDown: false,
        refreshListeners: new Set(),
        connectionListeners: new Set(),
        celebrationListeners: new Set(),
        cardPaymentListeners: new Set(),
        rosterAckListeners: new Set(),
        changeLogListeners: new Set(),
        scheduleAlertListeners: new Set(),
        reviewPaybackListeners: new Set(),
        landingContactListeners: new Set(),
        scheduleDayMemoListeners: new Set(),
        scheduleNoticeBoardListeners: new Set(),
        marketplaceHandoffConfirmedListeners: new Set(),
        customerLinkConfigListeners: new Set(),
        telecrmIncomingRingListeners: new Set(),
      };
      buckets.set(token, b);
    } else {
      b.tearDown = false;
    }

    const listener = (p: TelecrmIncomingRingRtPayload) => onRef.current(p);
    b.telecrmIncomingRingListeners.add(listener);
    const noopConn = () => {};
    b.connectionListeners.add(noopConn);
    connectBucket(b);

    return () => {
      const bucket = buckets.get(token);
      if (bucket) {
        bucket.telecrmIncomingRingListeners.delete(listener);
        bucket.connectionListeners.delete(noopConn);
      }
      destroyBucketIfIdle(token);
    };
  }, [token, enabled]);
}
