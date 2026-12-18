/**
 * 숨고 연동 — 크롬 확장 「청소비서 숨고 연동」 방식.
 *
 * 업체 설정 「숨고 연동 방식」이 extension 이면, 숨고 연동 프로그램(127.0.0.1 브릿지)에 보내던 요청을
 * 확장으로 돌린다(soomgoBridge.ts 의 bridgeFetch 가 여기로 넘긴다). 돌려주는 모양은 브릿지와 같게 맞춰서
 * CRM 화면·훅은 그대로 쓴다.
 * 확장이 CRM 화면에 다리(relay)를 심어 두고, window.postMessage({ __cbSoomgo: 'req' }) 로 이야기한다.
 */
import type { SoomgoBridgeStatus } from '@shared/soomgoBridge';
import { getToken } from '../stores/auth';
import { logSoomgoSentByMe } from './aiChatbot';

export const SOOMGO_EXT_MIN_VERSION = '0.2.0';
/** 설치 묶음 — install.bat 이 확장 폴더를 받고 새 버전을 저절로 받게 해 둔다 */
export const SOOMGO_EXT_SETUP_URL =
  'https://github.com/skcleantec/skcleantec/raw/staging/tools/soomgo-extension/dist/SoomgoExtension-Install.zip';

export const SOOMGO_EXT_NOT_INSTALLED_MESSAGE =
  '크롬 확장 「청소비서 숨고 연동」이 없습니다. 설치 묶음을 받아 install.bat 을 실행한 뒤 크롬에 넣어 주세요.';

/** 확장 방식에서 아직 안 되는 기능 */
export const SOOMGO_EXT_UNSUPPORTED_MESSAGE = '숨고 연동 확장에서는 아직 이 기능을 쓸 수 없습니다.';

/** 확장이 다룰 수 있는 것처럼 보이게 하는 브릿지 판 — 닉네임으로 방 열기(2.2.45)까지, AI 대화·오래된 채팅 정리는 아직 */
const EMULATED_APP_VERSION = '2.2.45';

export function soomgoExtensionVersion(): string | null {
  if (typeof document === 'undefined') return null;
  const v = document.documentElement.dataset.cbSoomgoExt;
  return v && v.trim() ? v.trim() : null;
}

function versionAtLeast(v: string, min: string): boolean {
  const a = v.split('.').map((n) => parseInt(n, 10) || 0);
  const b = min.split('.').map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const x = a[i] ?? 0;
    const y = b[i] ?? 0;
    if (x !== y) return x > y;
  }
  return true;
}

export function isSoomgoExtensionReady(): boolean {
  const v = soomgoExtensionVersion();
  return Boolean(v && versionAtLeast(v, SOOMGO_EXT_MIN_VERSION));
}

type ExtResponse = { ok: boolean; code?: string; error?: string } & Record<string, unknown>;

let seq = 0;
export function soomgoExtRequest(cmd: string, args?: unknown, timeoutMs = 30000): Promise<ExtResponse> {
  if (typeof window === 'undefined' || !soomgoExtensionVersion()) {
    return Promise.resolve({ ok: false, code: 'NO_EXTENSION', error: SOOMGO_EXT_NOT_INSTALLED_MESSAGE });
  }
  const id = `cbs-${Date.now()}-${++seq}`;
  return new Promise((resolve) => {
    const timer = window.setTimeout(() => {
      window.removeEventListener('message', onMessage);
      resolve({ ok: false, code: 'TIMEOUT', error: '숨고 창이 대답하지 않습니다. 숨고 창을 확인해 주세요.' });
    }, timeoutMs);
    function onMessage(e: MessageEvent) {
      if (e.source !== window || e.origin !== window.location.origin) return;
      const d = e.data as { __cbSoomgo?: string; id?: string } | null;
      if (!d || d.__cbSoomgo !== 'res' || d.id !== id) return;
      window.clearTimeout(timer);
      window.removeEventListener('message', onMessage);
      const { __cbSoomgo: _tag, id: _id, ...rest } = d as Record<string, unknown>;
      void _tag;
      void _id;
      resolve(rest as ExtResponse);
    }
    window.addEventListener('message', onMessage);
    window.postMessage({ __cbSoomgo: 'req', id, cmd, args: args ?? null }, window.location.origin);
  });
}

/** 지금 CRM 작업 브랜드 — 확장이 브랜드별 숨고 로그인을 고를 때 쓴다 */
let currentBrand: { key: string; name: string | null } | null = null;
export function setSoomgoExtensionBrand(key: string | null | undefined, name?: string | null) {
  currentBrand = key ? { key, name: name ?? null } : null;
}
export function getSoomgoExtensionBrand() {
  return currentBrand;
}

type ExtStatus = {
  ok: boolean;
  window?: boolean;
  loggedIn?: boolean;
  page?: string | null;
  chatId?: string | null;
  inChatRoom?: boolean;
  account?: string | null;
  wrongAccount?: boolean;
  error?: string;
  chatWatchActive?: boolean;
  callWatchActive?: boolean;
  chatAlerts?: SoomgoBridgeStatus['chatAlerts'];
  chatAlertCount?: number;
  chatInbox?: SoomgoBridgeStatus['chatInbox'];
  chatListSnapshot?: SoomgoBridgeStatus['chatListSnapshot'];
  watchedChatIds?: string[];
  pendingCallPhone?: string | null;
  pendingCallAt?: number | null;
};

function toBridgeStatus(st: ExtResponse | ExtStatus, extra?: Partial<SoomgoBridgeStatus>): SoomgoBridgeStatus {
  const s = st as ExtStatus;
  if (!s.ok) {
    return {
      ok: false,
      viaExtension: true,
      bridgeRunning: false,
      browserRunning: false,
      loggedIn: false,
      lastError: s.error || SOOMGO_EXT_NOT_INSTALLED_MESSAGE,
    };
  }
  const page = s.page ?? null;
  const pageMode: SoomgoBridgeStatus['pageMode'] =
    page === 'chat_room' ? 'chat_room' : page === 'chat_list' ? 'chat_list' : page === 'other_pro' ? 'requests' : 'other';
  return {
    ok: true,
    viaExtension: true,
    bridgeRunning: true,
    browserRunning: Boolean(s.window),
    loggedIn: Boolean(s.loggedIn),
    inChatRoom: Boolean(s.inChatRoom),
    onChatList: page === 'chat_list',
    onRequestsPage: page === 'other_pro',
    pageMode,
    chatId: s.chatId ?? null,
    nickname: null,
    appVersion: EMULATED_APP_VERSION,
    chatWatchActive: Boolean(s.chatWatchActive),
    callWatchActive: Boolean(s.callWatchActive),
    chatAlerts: s.chatAlerts ?? [],
    chatAlertCount: s.chatAlertCount ?? 0,
    chatInbox: s.chatInbox ?? [],
    chatListSnapshot: s.chatListSnapshot ?? [],
    watchedChatIds: s.watchedChatIds ?? [],
    pendingCallPhone: s.pendingCallPhone ?? null,
    pendingCallAt: s.pendingCallAt ?? null,
    lastError: s.window
      ? s.wrongAccount
        ? `숨고 창이 다른 브랜드 계정(${s.account ?? ''})으로 로그인돼 있습니다. 「채팅 열기 / 로그인」을 다시 누르거나 숨고 창에서 로그아웃 후 작업 브랜드 계정으로 로그인해 주세요.`
        : s.loggedIn
          ? null
          : '숨고 창에서 로그인해 주세요.'
      : null,
    soomgoAccount: s.account ?? null,
    ...extra,
  };
}

async function extStatus(extra?: Partial<SoomgoBridgeStatus>): Promise<SoomgoBridgeStatus> {
  return toBridgeStatus(await soomgoExtRequest('status', null, 10000), extra);
}

function placeArgs(body: Record<string, unknown> | null): { bounds: Record<string, number> } | null {
  const screen = (body?.screen ?? null) as Record<string, number> | null;
  if (!screen) return null;
  const left = screen.soomgoLeft ?? (screen.availLeft ?? 0) + (screen.crmWidth ?? 0);
  return {
    bounds: {
      left,
      top: screen.soomgoTop ?? screen.availTop ?? 0,
      width: screen.soomgoWidth ?? 480,
      height: screen.soomgoHeight ?? screen.availHeight ?? 900,
    },
  };
}

function fail(res: ExtResponse, fallback: string): never {
  throw new Error(res.error || fallback);
}

/**
 * 숨고 연동 프로그램 주소(path) → 확장 요청. 브릿지가 돌려주던 모양으로 돌려준다.
 */
export async function soomgoExtensionFetch<T>(
  path: string,
  init?: RequestInit,
  options?: { allow404?: boolean },
): Promise<T> {
  if (!soomgoExtensionVersion()) throw new Error(SOOMGO_EXT_NOT_INSTALLED_MESSAGE);
  const body = (() => {
    try {
      return typeof init?.body === 'string' && init.body ? (JSON.parse(init.body) as Record<string, unknown>) : null;
    } catch {
      return null;
    }
  })();
  const route = path.split('?')[0];
  const as = <R>(v: R) => v as unknown as T;

  switch (route) {
    case '/status':
    case '/health':
      return as(await extStatus());
    case '/start':
    case '/arrange-layout': {
      const pa = placeArgs(body);
      const r = await soomgoExtRequest('place', pa ?? {}, 20000);
      if (!r.ok) fail(r, '숨고 창을 열지 못했습니다.');
      return as(await extStatus());
    }
    case '/login': {
      // 비밀번호는 확장에 넘기지 않는다 — 브랜드별로 보관한 숨고 로그인으로 바꿔 끼운다
      const brand = currentBrand;
      if (!brand) throw new Error('작업 브랜드를 확인하지 못했습니다. CRM 위쪽에서 브랜드를 골라 주세요.');
      // 숨고 계정(브랜드 설정에 저장된 것)은 로그인 칸을 채우는 데만 쓰고 확장에 보관하지 않는다
      const login =
        body && typeof body.email === 'string' && body.email.trim()
          ? { email: String(body.email), password: String(body.password ?? ''), mode: body.mode === 'kakao' ? 'kakao' : 'email' }
          : body?.mode === 'kakao'
            ? { email: '', password: '', mode: 'kakao' }
            : null;
      const r = await soomgoExtRequest('useBrand', { key: brand.key, name: brand.name, login }, 90000);
      if (!r.ok) fail(r, '숨고 계정을 바꾸지 못했습니다.');
      const loggedIn = Boolean(r.loggedIn);
      return as(
        toBridgeStatus(r, {
          loggedIn,
          switchedAccount: Boolean(r.switched),
          reusedSession: !r.switched,
          lastError: loggedIn
            ? null
            : r.via === 'auto_login_failed'
              ? `${brand.name ?? '이 브랜드'} 숨고 자동 로그인이 되지 않았습니다. 숨고 창에서 직접 로그인해 주세요(보안 확인이 떴을 수 있습니다). 설정 → 숨고에서 이 브랜드 숨고 계정을 확인해 주세요.`
              : r.via === 'kakao_manual'
                ? `숨고 창에서 「카카오로 시작하기」를 눌러 ${brand.name ?? '이 브랜드'} 숨고 계정으로 로그인해 주세요. 로그인하면 저절로 보관됩니다.`
                : `숨고 창에서 ${brand.name ?? '이 브랜드'} 숨고 계정으로 로그인해 주세요. 로그인하면 저절로 보관됩니다.`,
          soomgoNeedLogin: !loggedIn,
          soomgoAccountMismatch: Boolean(r.accountMismatch),
          soomgoExpectedAccount: (r.expectedAccount as string | null) ?? null,
        }),
      );
    }
    case '/open-chats': {
      const st = await soomgoExtRequest('status', null, 10000);
      if (!(body?.preserveRoom && st.inChatRoom)) {
        const r = await soomgoExtRequest('backToList', null, 30000);
        if (!r.ok) fail(r, '숨고 채팅 목록을 열지 못했습니다.');
      }
      return as(await extStatus());
    }
    case '/extract': {
      const r = await soomgoExtRequest('extract', body ?? {}, 120000);
      if (!r.ok) fail(r, '숨고 정보 가져오기에 실패했습니다.');
      const { ok: _ok, ...data } = r;
      void _ok;
      return as({ ok: true, data });
    }
    case '/send-message': {
      const st = await soomgoExtRequest('status', null, 10000);
      const r = await soomgoExtRequest('sendText', { text: String(body?.message ?? ''), chatId: st.chatId }, 30000);
      if (!r.ok) fail(r, '숨고로 보내지 못했습니다.');
      logSoomgoSentByMe(getToken(), st.chatId as string | null, [String(body?.message ?? '')]);
      return as({ ok: true });
    }
    case '/send-sequence': {
      const st = await soomgoExtRequest('status', null, 10000);
      const r = await soomgoExtRequest('sendSteps', { steps: body?.steps ?? [], chatId: st.chatId }, 120000);
      if (!r.ok) fail(r, '숨고로 보내지 못했습니다.');
      logSoomgoSentByMe(
        getToken(),
        st.chatId as string | null,
        (Array.isArray(body?.steps) ? (body.steps as { type?: string; text?: string; urls?: string[] }[]) : []).map((s) => (s.type === 'text' ? String(s.text ?? '') : `(사진 ${s.urls?.length ?? 0}장)`)),
      );
      return as({ ok: true });
    }
    case '/open-chat-room': {
      const r = await soomgoExtRequest('openRoom', { chatId: String(body?.chatId ?? '') }, 45000);
      if (!r.ok) fail(r, '숨고 채팅방을 열지 못했습니다.');
      return as(await extStatus());
    }
    case '/open-chat-by-nickname': {
      const r = await soomgoExtRequest('openByNickname', body ?? {}, 90000);
      if (!r.ok) return as({ ok: false, error: r.error || '숨고 채팅방을 찾지 못했습니다.' });
      return as({ ok: true, data: { chatId: r.chatId, nickname: r.nickname ?? null, match: r.match } });
    }
    case '/extract-call-number': {
      const r = await soomgoExtRequest('safePhone', null, 30000);
      if (!r.ok) fail(r, '안심번호를 가져오지 못했습니다.');
      if (!r.phone) throw new Error('안심번호를 찾지 못했습니다.');
      return as({ ok: true, phone: r.phone });
    }
    // 새 채팅 알림·안심번호 통화 감지는 확장이 상태를 물을 때마다 모아 준다
    case '/watch-chat-list':
    case '/watch-call-button':
    case '/open-call-modal':
      return as(await extStatus());
    case '/watch-chat-ids': {
      await soomgoExtRequest('setWatchIds', { ids: Array.isArray(body?.chatIds) ? body?.chatIds : [] }, 10000);
      return as(await extStatus());
    }
    case '/ack-chat-alerts': {
      await soomgoExtRequest('ackAlerts', { ids: Array.isArray(body?.ids) ? body?.ids : [] }, 10000);
      return as({ ok: true });
    }
    case '/ack-pending-call': {
      await soomgoExtRequest('ackCall', { at: Number(body?.pendingCallAt) || 0 }, 10000);
      return as({ ok: true });
    }
    case '/request-update':
      return as({ ok: true });
    case '/restart-bridge': {
      await soomgoExtRequest('selfReload', null, 5000);
      return as({ ok: true });
    }
    case '/stop':
      return as({ ok: true });
    default:
      if (route.startsWith('/chat-transcript/') && options?.allow404) throw new Error('404');
      throw new Error(SOOMGO_EXT_UNSUPPORTED_MESSAGE);
  }
}
