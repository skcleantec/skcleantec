import { useCallback, useEffect, useRef, useState } from 'react';
import { misoWebRequest } from '../api/misoWeb';
import { appendChatHistory, clearChatHistory, loadChatHistory, type ChatHistoryEntry } from '../utils/crmChatMessageHistory';

/**
 * 미소 웹 채팅 목록 알림 — 크롬 확장(0.4.0~)이 미소 창의 목록이 바뀔 때마다 보내 주는 목록을 보고
 * 「새 문의」(처음 보는 고객이 목록에 나타남)와 「새 메시지」(안 읽음 숫자)를 고른다.
 * 미소 방은 열지 않는다. 상담사가 「바로 열기」를 눌렀을 때만 연다.
 */

export type MisoWebListRow = {
  index: number;
  customerId: string;
  title: string;
  timeLabel: string;
  preview: string;
  unread: number;
};

export type MisoWebAlert = {
  kind: 'new_inquiry' | 'new_message';
  customerId: string;
  title: string;
  preview: string;
  timeLabel: string;
  unread: number;
  at: number;
};

const KNOWN_KEY = 'cb.misoWeb.knownIds.v1';
const ACK_KEY = 'cb.misoWeb.ackUnread.v1';
const KNOWN_MAX = 800;

/** 고객이 남기는 첫 문의 글 — 「안녕하세요. 이사청소 견적 문의드립니다.」 등 */
export const MISO_INQUIRY_RE = /청소\s*견적\s*문의\s*드립니다|견적\s*문의\s*드립니다/;

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function writeJson(key: string, value: unknown) {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* 저장 못 하면 이번 화면에서만 기억 */
  }
}

function beep() {
  try {
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    const tone = (freq: number, start: number) => {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.frequency.value = freq;
      o.type = 'sine';
      g.gain.setValueAtTime(0.0001, ctx.currentTime + start);
      g.gain.exponentialRampToValueAtTime(0.25, ctx.currentTime + start + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + start + 0.25);
      o.connect(g).connect(ctx.destination);
      o.start(ctx.currentTime + start);
      o.stop(ctx.currentTime + start + 0.3);
    };
    tone(880, 0);
    tone(1175, 0.18);
    window.setTimeout(() => void ctx.close(), 800);
  } catch {
    /* 소리를 못 내도 화면 알림은 보인다 */
  }
}

export function useMisoWebAlerts(enabled: boolean) {
  const [alerts, setAlerts] = useState<MisoWebAlert[]>([]);
  const [rows, setRows] = useState<MisoWebListRow[]>([]);
  const [listAt, setListAt] = useState<number | null>(null);
  const knownRef = useRef<string[] | null>(null);
  const ackRef = useRef<Record<string, number>>({});
  const alertsRef = useRef<MisoWebAlert[]>([]);
  /** 받은 메시지 기록 — 안 읽음이 있는 줄의 미리보기 = 고객이 마지막에 보낸 글 */
  const [history, setHistory] = useState<ChatHistoryEntry[]>(() => loadChatHistory('miso', 'miso'));

  const handleRows = useCallback((next: MisoWebListRow[]) => {
    if (!next.length) return;
    setRows(next);
    setListAt(Date.now());

    // 고객이 보낸 글만 기록 — 안 읽음 숫자가 있는 줄(마지막 글이 고객 글). 우리가 보낸 글·미소 안내([…])는 빼요
    {
      const nowAt = Date.now();
      const got = appendChatHistory(
        'miso',
        'miso',
        next
          .filter((r) => r.unread > 0 && r.preview.trim() && !/^\s*\[/.test(r.preview))
          .map((r) => ({ chatId: r.customerId, name: r.title.replace(/\s*\(\d{5,10}\)\s*$/, ''), text: r.preview, at: nowAt })),
      );
      if (got) setHistory(got);
    }

    // 처음 보는 PC·브라우저: 지금 목록은 모두 「아는 고객」으로 적고 시작 (예전 고객이 한꺼번에 뜨지 않게)
    if (knownRef.current == null) {
      const stored = readJson<string[] | null>(KNOWN_KEY, null);
      if (stored == null) {
        knownRef.current = next.map((r) => r.customerId);
        writeJson(KNOWN_KEY, knownRef.current);
        ackRef.current = readJson<Record<string, number>>(ACK_KEY, {});
        return;
      }
      knownRef.current = stored;
      ackRef.current = readJson<Record<string, number>>(ACK_KEY, {});
    }

    const known = new Set(knownRef.current);
    const fresh: MisoWebAlert[] = [];
    const now = Date.now();
    for (const r of next) {
      if (!known.has(r.customerId)) {
        known.add(r.customerId);
        // 처음 보는 고객이라도 마지막 글이 고객의 견적 문의일 때만 「새 문의」.
        // 우리가 보낸 글(재접촉 등)로 목록 위에 올라온 예전 고객은 기억만 하고 알리지 않는다.
        if (!MISO_INQUIRY_RE.test(r.preview)) continue;
        fresh.push({
          kind: 'new_inquiry',
          customerId: r.customerId,
          title: r.title,
          preview: r.preview,
          timeLabel: r.timeLabel,
          unread: r.unread,
          at: now,
        });
      }
    }
    if (fresh.length) {
      knownRef.current = [...known].slice(-KNOWN_MAX);
      writeJson(KNOWN_KEY, knownRef.current);
    }

    // 안 읽음 숫자: 상담사가 「확인」한 숫자보다 커졌을 때만
    const acks = ackRef.current;
    let ackChanged = false;
    const unreadMap = new Map(next.map((r) => [r.customerId, r] as const));
    for (const [id, n] of Object.entries(acks)) {
      const r = unreadMap.get(id);
      if (r && r.unread === 0 && n !== 0) {
        delete acks[id];
        ackChanged = true;
      }
    }
    if (ackChanged) writeJson(ACK_KEY, acks);

    {
      const prev = alertsRef.current;
      const byId = new Map(prev.map((a) => [a.customerId, a] as const));
      let added = false;
      for (const a of fresh) {
        if (!byId.has(a.customerId)) added = true;
        byId.set(a.customerId, a);
      }
      for (const r of next) {
        const cur = byId.get(r.customerId);
        if (r.unread > 0 && r.unread > (acks[r.customerId] ?? 0)) {
          if (!cur) {
            added = true;
            byId.set(r.customerId, {
              kind: 'new_message',
              customerId: r.customerId,
              title: r.title,
              preview: r.preview,
              timeLabel: r.timeLabel,
              unread: r.unread,
              at: now,
            });
          } else if (cur.unread !== r.unread || cur.preview !== r.preview) {
            if (r.unread > cur.unread) added = true;
            byId.set(r.customerId, { ...cur, unread: r.unread, preview: r.preview, timeLabel: r.timeLabel });
          }
        } else if (cur && cur.kind === 'new_message' && r.unread === 0) {
          // 미소 창에서 이미 읽음 → 알림 내림
          byId.delete(r.customerId);
        }
      }
      const list = [...byId.values()].sort((a, b) => b.at - a.at).slice(0, 20);
      alertsRef.current = list;
      setAlerts(list);
      if (added) beep();
    }
  }, []);

  useEffect(() => {
    if (!enabled) return;
    const onMessage = (e: MessageEvent) => {
      if (e.source !== window || e.origin !== window.location.origin) return;
      const d = e.data as { __cbMiso?: string; event?: { type?: string; rows?: MisoWebListRow[] } } | null;
      if (!d || d.__cbMiso !== 'event' || d.event?.type !== 'list' || !Array.isArray(d.event.rows)) return;
      handleRows(d.event.rows);
    };
    window.addEventListener('message', onMessage);
    // 처음 한 번은 직접 물어본다(목록이 안 바뀌면 30초 뒤에야 오므로)
    const first = window.setTimeout(() => {
      void misoWebRequest<{ active?: boolean; rows?: MisoWebListRow[] }>('listSnapshot', null, 5000).then((res) => {
        if (res.ok && res.active && Array.isArray(res.rows)) handleRows(res.rows);
      });
    }, 500);
    return () => {
      window.removeEventListener('message', onMessage);
      window.clearTimeout(first);
    };
  }, [enabled, handleRows]);

  /** 알림 내리기 — 새 메시지는 지금 숫자를 「확인함」으로 적는다 */
  const dismiss = useCallback((customerIds?: string[]) => {
    const prev = alertsRef.current;
    const ids = new Set(customerIds ?? prev.map((a) => a.customerId));
    const acks = ackRef.current;
    for (const a of prev) if (ids.has(a.customerId) && a.unread > 0) acks[a.customerId] = a.unread;
    writeJson(ACK_KEY, acks);
    const list = prev.filter((a) => !ids.has(a.customerId));
    alertsRef.current = list;
    setAlerts(list);
  }, []);

  const clearHistory = useCallback(() => {
    clearChatHistory('miso', 'miso');
    setHistory([]);
  }, []);

  return { alerts, rows, listAt, dismiss, history, clearHistory };
}
