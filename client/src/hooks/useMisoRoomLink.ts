import { useCallback, useEffect, useRef, useState } from 'react';
import { misoWebExtensionVersion, misoWebOpenRoom } from '../api/misoWeb';

/**
 * 주소로 미소 채팅방 바로 열기 — `/crm?miso=고객번호` (오토봇 텔레그램 「CRM에서 채팅방 열기」 버튼).
 *
 * 1) 이미 열려 있는 CRM 창이 있으면 그 창에 넘기고, 이 새 탭은 닫는다(못 닫으면 안내만).
 * 2) 없으면 이 창에서 미소 바를 열고, 미소 웹(확장)이 준비되면 그 방을 한 번 연다.
 *    방이 바뀌면 기존 흐름(저장 여부 묻기·자동 정보 갖고오기)이 그대로 돈다.
 * 3) 처리한 뒤 주소에서 miso 를 지운다(새로고침 때 또 열리지 않게).
 * 미소에 메시지를 보내지 않는다. 방만 연다.
 */

const CHANNEL = 'cb-crm-miso-link';
const ACTIVE_KEY = 'cb.crm.activeWindow.v1';
const ID_RE = /^\d{5,10}$/;
/** 이 버전부터는 확장이 새 탭을 닫고 기존 CRM 창에서 방을 연다 */
const EXT_LINK_VERSION = [0, 8, 2];

function extHandlesLinks(): boolean {
  const v = misoWebExtensionVersion();
  if (!v) return false;
  const p = v.split('.').map((x) => Number(x) || 0);
  for (let i = 0; i < 3; i += 1) {
    if ((p[i] ?? 0) !== EXT_LINK_VERSION[i]) return (p[i] ?? 0) > EXT_LINK_VERSION[i];
  }
  return true;
}

type LinkMsg =
  | { type: 'open'; id: string; nonce: string; target: string }
  | { type: 'ack'; nonce: string };

function windowId(): string {
  const w = window as unknown as { __cbCrmWindowId?: string };
  if (!w.__cbCrmWindowId) w.__cbCrmWindowId = `w${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
  return w.__cbCrmWindowId;
}

function readActive(): string | null {
  try {
    const raw = window.localStorage.getItem(ACTIVE_KEY);
    if (!raw) return null;
    const v = JSON.parse(raw) as { id?: string; at?: number };
    // 10분 넘게 손대지 않은 창은 「지금 쓰는 창」으로 보지 않는다
    if (!v.id || !v.at || Date.now() - v.at > 10 * 60 * 1000) return null;
    return v.id;
  } catch {
    return null;
  }
}

function markActive() {
  try {
    window.localStorage.setItem(ACTIVE_KEY, JSON.stringify({ id: windowId(), at: Date.now() }));
  } catch {
    /* 저장 못 하면 새 탭에서 직접 연다 */
  }
}

function stripMisoParam() {
  try {
    const url = new URL(window.location.href);
    if (!url.searchParams.has('miso')) return;
    url.searchParams.delete('miso');
    window.history.replaceState(window.history.state, '', url.toString());
  } catch {
    /* ignore */
  }
}

export function useMisoRoomLink(opts: {
  /** 미소 플랫폼을 쓰는 업체이고, 휴대폰 앱 화면이 아님 */
  enabled: boolean;
  misoWebMode: boolean;
  /** 미소 연동 확장이 이 크롬에 있는지 (처음 몇 초는 확인 중이라 false 일 수 있음) */
  extensionAvailable: boolean;
  openMisoBar: () => void;
  notify: (message: string) => void;
}) {
  const { enabled, misoWebMode, extensionAvailable, openMisoBar, notify } = opts;
  const [pendingId, setPendingId] = useState<string | null>(null);
  const runRef = useRef(0);
  const handledRef = useRef(false);
  const notifyRef = useRef(notify);
  const openBarRef = useRef(openMisoBar);
  useEffect(() => {
    notifyRef.current = notify;
    openBarRef.current = openMisoBar;
  });

  // 이 창을 「지금 쓰는 CRM 창」으로 표시 (손댈 때마다)
  useEffect(() => {
    if (!enabled) return;
    markActive();
    const onAct = () => markActive();
    window.addEventListener('focus', onAct);
    window.addEventListener('pointerdown', onAct, true);
    const t = window.setInterval(() => {
      if (document.visibilityState === 'visible' && document.hasFocus()) markActive();
    }, 60 * 1000);
    return () => {
      window.removeEventListener('focus', onAct);
      window.removeEventListener('pointerdown', onAct, true);
      window.clearInterval(t);
    };
  }, [enabled]);

  // effect 안에서 바로 상태를 바꾸지 않도록 한 박자 뒤에 연다
  const startLocal = useCallback((id: string) => {
    window.setTimeout(() => {
      openBarRef.current();
      setPendingId(id);
    }, 0);
  }, []);

  // 다른 탭에서 온 「이 방 열어 줘」 — 지금 쓰는 창만 받는다
  useEffect(() => {
    if (!enabled || typeof BroadcastChannel === 'undefined') return;
    const ch = new BroadcastChannel(CHANNEL);
    ch.onmessage = (e: MessageEvent<LinkMsg>) => {
      const m = e.data;
      if (!m || m.type !== 'open' || !ID_RE.test(m.id) || m.target !== windowId()) return;
      ch.postMessage({ type: 'ack', nonce: m.nonce } satisfies LinkMsg);
      try {
        window.focus();
      } catch {
        /* ignore */
      }
      startLocal(m.id);
    };
    return () => ch.close();
  }, [enabled, startLocal]);

  // 확장이 기존 창에서 방 열기를 하다 실패하면 알려 준다
  useEffect(() => {
    if (!enabled) return;
    const onMsg = (e: MessageEvent) => {
      if (e.source !== window || e.origin !== window.location.origin) return;
      const d = e.data as { __cbMiso?: string; event?: { type?: string; error?: string } } | null;
      if (d?.__cbMiso !== 'event' || d.event?.type !== 'link-open-failed') return;
      notifyRef.current(d.event.error || '미소 창에서 방을 열지 못했습니다.');
    };
    window.addEventListener('message', onMsg);
    return () => window.removeEventListener('message', onMsg);
  }, [enabled]);

  // 이 창 주소에 miso= 가 있으면 처리
  useEffect(() => {
    if (!enabled || handledRef.current) return;
    const raw = new URLSearchParams(window.location.search).get('miso') ?? '';
    const id = raw.replace(/\D/g, '');
    if (!raw) return;
    handledRef.current = true;
    stripMisoParam();
    if (!ID_RE.test(id)) {
      notifyRef.current('미소 고객번호가 올바르지 않은 링크입니다.');
      return;
    }
    // 새 확장은 기존 CRM 창이 있으면 이 탭을 바로 닫고 그 창에서 연다 → 잠깐 기다렸다가 아직 살아 있으면(기존 창 없음) 여기서 연다
    if (extHandlesLinks()) {
      window.setTimeout(() => startLocal(id), 1500);
      return;
    }
    const target = readActive();
    if (!target || target === windowId() || typeof BroadcastChannel === 'undefined') {
      startLocal(id);
      return;
    }
    const ch = new BroadcastChannel(CHANNEL);
    const nonce = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    let acked = false;
    ch.onmessage = (e: MessageEvent<LinkMsg>) => {
      if (e.data?.type === 'ack' && e.data.nonce === nonce) acked = true;
    };
    ch.postMessage({ type: 'open', id, nonce, target } satisfies LinkMsg);
    window.setTimeout(() => {
      ch.close();
      if (!acked) {
        startLocal(id);
        return;
      }
      // 기존 CRM 창이 받았다 → 이 탭은 닫는다(브라우저가 막으면 안내만)
      window.close();
      window.setTimeout(() => {
        notifyRef.current('이미 열려 있는 CRM 창에서 미소 방을 열었습니다. 이 탭은 닫아도 됩니다.');
      }, 300);
    }, 900);
  }, [enabled, startLocal]);

  // 미소 웹이 준비되면 그 방을 한 번 연다 (확장 확인·미소 창 배치에 몇 초 걸릴 수 있어 기다렸다가, 실패하면 몇 번 더)
  useEffect(() => {
    if (!pendingId) return;
    if (!misoWebMode) {
      // 확장은 켜진 뒤 몇 초 안에 표시를 남긴다 — 7초 지나도 없으면 PC 크롬(확장)이 아닌 것
      const t = window.setTimeout(() => {
        if (extensionAvailable) return;
        setPendingId(null);
        notifyRef.current('미소 채팅방 열기는 PC 크롬(미소 연동 확장)에서만 됩니다.');
      }, 7000);
      return () => window.clearTimeout(t);
    }
    const id = pendingId;
    // 다시 열기 요청이 오면 앞의 시도는 멈춘다(같은 방을 두 번 열지 않게)
    const run = (runRef.current += 1);
    void (async () => {
      await Promise.resolve();
      if (run !== runRef.current) return;
      setPendingId(null);
      for (let attempt = 0; attempt < 4 && run === runRef.current; attempt += 1) {
        const res = await misoWebOpenRoom(id);
        if (res.ok) return;
        if (res.code === 'LOGGED_OUT' || res.code === 'BAD_ID' || attempt === 3) {
          if (run === runRef.current) notifyRef.current(res.error ?? '미소 창에서 방을 열지 못했습니다.');
          return;
        }
        await new Promise((r) => window.setTimeout(r, 2000));
      }
    })();
  }, [pendingId, misoWebMode, extensionAvailable]);

  /** CRM 안에서 그 고객 미소 방으로 이동(미소 바를 열고, 미소 창이 준비되면 연다) */
  return { openRoom: startLocal };
}
