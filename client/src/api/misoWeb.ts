/**
 * 미소 파트너 웹 연동 — 크롬 확장 「청소비서 미소 연동」과 이야기한다.
 *
 * 확장이 CRM 화면에 다리(relay)를 심어 두고, 우리는 window.postMessage 로 요청한다.
 * 확장이 미소 웹 창(좁은 화면)을 CRM 오른쪽에 띄우고, 그 안에서 방 열기·정보 읽기·보내기를 한다.
 * 확장이 없으면 아무것도 하지 않는다(LD플레이어 방식 그대로).
 */
import type { MisoExtractPayload, MisoSendStep } from '@shared/misoBridge';

export const MISO_WEB_MIN_VERSION = '0.2.0';

/**
 * 크롬 웹 스토어(목록에 안 보임) 확장 — 심사 통과 전에는 false.
 * true 로 바꾸면 확장이 없는 PC의 미소 모드에 「미소 웹 설치」 안내가 보인다.
 */
export const MISO_WEB_EXTENSION_PUBLISHED = true;
export const MISO_WEB_EXTENSION_ID = 'himajhgkdegfimljjcphkfdnihkknecc';
export const MISO_WEB_STORE_URL = `https://chromewebstore.google.com/detail/${MISO_WEB_EXTENSION_ID}`;
/**
 * 설치 묶음(웹 스토어 없이) — install.bat 이 확장 폴더를 받고 10분마다 새 버전을 받아 둔다.
 * 크롬에는 「압축해제된 확장 프로그램」으로 한 번 넣는다. (tools/miso-extension/updater, dist)
 * 기능이 굳으면 웹 스토어판(MISO_WEB_STORE_URL)으로 옮긴다.
 */
export const MISO_WEB_SETUP_URL =
  'https://github.com/skcleantec/skcleantec/raw/staging/tools/miso-extension/dist/MisoExtension-Install.zip';

export type MisoWebRoom = { customerId: string; title: string };

export type MisoWebStatus = {
  ok: boolean;
  loggedIn?: boolean;
  page?: string;
  room?: MisoWebRoom | null;
  /** 미소가 실시간으로 알려 준 새 글(0.8.18~) — 방에 들어가지 않고 받은 것 */
  chatEvents?: MisoWebChatEvent[];
  code?: string;
  error?: string;
};
export type MisoWebChatEvent = { id: string; customerId: string; from: 'c' | 'p'; name?: string | null; text: string; kind: 'TEXT' | 'FILE'; images?: string[]; at: number; capturedAt?: number };

type MisoWebResponse<T> = (T & { ok: true }) | { ok: false; code?: string; error?: string };

/** 확장이 CRM 화면에 남긴 표시 — 버전 문자열 */
export function misoWebExtensionVersion(): string | null {
  if (typeof document === 'undefined') return null;
  const v = document.documentElement.dataset.cbMisoExt;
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

export function isMisoWebExtensionReady(): boolean {
  const v = misoWebExtensionVersion();
  return Boolean(v && versionAtLeast(v, MISO_WEB_MIN_VERSION));
}

let seq = 0;

export function misoWebRequest<T extends object>(
  cmd: string,
  args?: unknown,
  timeoutMs = 20000,
): Promise<MisoWebResponse<T>> {
  if (typeof window === 'undefined' || !misoWebExtensionVersion()) {
    return Promise.resolve({ ok: false, code: 'NO_EXTENSION', error: '크롬 확장 「청소비서 미소 연동」이 없습니다.' });
  }
  const id = `cbm-${Date.now()}-${++seq}`;
  return new Promise((resolve) => {
    const timer = window.setTimeout(() => {
      window.removeEventListener('message', onMessage);
      resolve({ ok: false, code: 'TIMEOUT', error: '미소 창이 대답하지 않습니다. 미소 창을 확인해 주세요.' });
    }, timeoutMs);
    function onMessage(e: MessageEvent) {
      if (e.source !== window || e.origin !== window.location.origin) return;
      const d = e.data as { __cbMiso?: string; id?: string } | null;
      if (!d || d.__cbMiso !== 'res' || d.id !== id) return;
      window.clearTimeout(timer);
      window.removeEventListener('message', onMessage);
      const { __cbMiso: _tag, id: _id, ...rest } = d as Record<string, unknown>;
      void _tag;
      void _id;
      resolve(rest as MisoWebResponse<T>);
    }
    window.addEventListener('message', onMessage);
    window.postMessage({ __cbMiso: 'req', id, cmd, args: args ?? null }, window.location.origin);
  });
}

export type MisoWebWindowBounds = { left: number; top: number; width: number; height: number };

/** 미소 창 폭 — 확정한 좁은 화면 */
export const MISO_WEB_WINDOW_WIDTH = 480;

export function misoWebPing() {
  return misoWebRequest<{ version: string; misoOpen: boolean }>('ping', null, 4000);
}

export function misoWebPlace(bounds: MisoWebWindowBounds, focus = false) {
  return misoWebRequest<{ created: boolean }>('place', { bounds, focus }, 8000);
}

export function misoWebShow() {
  return misoWebRequest<object>('show', null, 8000);
}

export function misoWebStatus() {
  return misoWebRequest<Omit<MisoWebStatus, 'ok'>>('status', null, 4000);
}

export function misoWebOpenRoom(customerId: string) {
  return misoWebRequest<{ room: MisoWebRoom }>('openRoom', { customerId }, 25000);
}

export type MisoWebTranscript = {
  room: MisoWebRoom;
  visible: boolean;
  hiredOther: boolean;
  contract: boolean;
  /** 주문 상세 정보(0.8.16~) */
  order?: MisoWebOrder | null;
  messages: { id: string; at: number; from: 'c' | 'p' | 's'; text: string; images?: string[] }[];
};
export type MisoWebOrder = {
  service?: string | null;
  serviceDate?: string | null;
  serviceType?: string | null;
  pyeong?: string | null;
  rooms?: string | null;
  residence?: string | null;
  address?: string | null;
  quote?: string | null;
  deposit?: string | null;
};
/** 지금 열려 있는 방의 대화 읽기(방을 옮기지 않는다) — 확장 0.8.15~ */
export function misoWebTranscript(customerId?: string) {
  return misoWebRequest<MisoWebTranscript>('transcript', customerId ? { customerId } : null, 35000);
}
export function misoWebListSnapshot() {
  return misoWebRequest<{ rows: MisoWebListRowLite[] }>('listSnapshot', null, 8000);
}
export async function misoWebExtract(): Promise<MisoExtractPayload> {
  const res = await misoWebRequest<MisoExtractPayload>('extract', null, 15000);
  if (!res.ok) return { ok: false, code: res.code, error: res.error ?? '미소 정보 가져오기에 실패했습니다.' };
  return res as MisoExtractPayload;
}

function photoName(mime: string): string {
  const ext = mime.split('/')[1]?.split(';')[0]?.replace('jpeg', 'jpg') || 'jpg';
  return `photo.${ext}`;
}

/**
 * 사진 받아 오기 — 사진 저장소가 다른 주소라 화면에서 바로 못 받는 경우가 많아
 * 확장 프로그램(0.2.2~)에 맡기고, 안 되면 화면에서 직접 받아 본다.
 */
async function imageToBase64(url: string): Promise<{ base64: string; mime: string; name: string }> {
  const viaExt = await misoWebRequest<{ base64: string; mime: string }>('fetchImage', { url }, 30000);
  if (viaExt.ok && viaExt.base64) {
    const mime = viaExt.mime || 'image/jpeg';
    return { base64: viaExt.base64, mime, name: photoName(mime) };
  }
  let res: Response;
  try {
    res = await fetch(url, { mode: 'cors', credentials: 'omit' });
  } catch {
    throw new Error(
      viaExt.ok ? '사진을 불러오지 못했습니다.' : viaExt.error ?? '사진을 불러오지 못했습니다. 크롬 확장을 최신으로 업데이트해 주세요.',
    );
  }
  if (!res.ok) throw new Error(`사진을 불러오지 못했습니다. (${res.status})`);
  const blob = await res.blob();
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result ?? ''));
    r.onerror = () => reject(new Error('사진을 읽지 못했습니다.'));
    r.readAsDataURL(blob);
  });
  const base64 = dataUrl.slice(dataUrl.indexOf(',') + 1);
  const mime = blob.type || 'image/jpeg';
  return { base64, mime, name: photoName(mime) };
}

/**
 * 글·사진을 차례로 보낸다. 한 단계라도 실패하면 거기서 멈춘다.
 * 각 단계마다 확장이 「열린 방 = 이 고객」인지 다시 확인한다.
 */
export async function misoWebSendSteps(
  customerId: string,
  steps: MisoSendStep[],
): Promise<{ ok: boolean; sent: number; error?: string; code?: string }> {
  let sent = 0;
  for (const st of steps) {
    let payload: unknown;
    if (st.type === 'text') {
      if (!st.text.trim()) continue;
      payload = { type: 'text', text: st.text };
    } else {
      try {
        payload = { type: 'image', ...(await imageToBase64(st.url)) };
      } catch (e) {
        return { ok: false, sent, error: e instanceof Error ? e.message : '사진을 불러오지 못했습니다.' };
      }
    }
    const res = await misoWebRequest<object>('sendStep', { customerId, step: payload }, 30000);
    if (!res.ok) return { ok: false, sent, code: res.code, error: res.error ?? '보내지 못했습니다.' };
    sent += 1;
  }
  return { ok: true, sent };
}

/** CRM 창을 왼쪽에, 미소 창을 오른쪽에 — 화면 기준 좌표 */
export function misoWebSplitBounds(): { crmWidth: number; miso: MisoWebWindowBounds } | null {
  if (typeof window === 'undefined') return null;
  const s = window.screen as Screen & { availLeft?: number; availTop?: number };
  const availLeft = Number(s.availLeft ?? 0);
  const availTop = Number(s.availTop ?? 0);
  const availWidth = s.availWidth;
  const availHeight = s.availHeight;
  const misoWidth = Math.min(MISO_WEB_WINDOW_WIDTH, Math.max(360, Math.round(availWidth * 0.3)));
  const crmWidth = Math.max(900, availWidth - misoWidth);
  return {
    crmWidth,
    miso: { left: availLeft + crmWidth, top: availTop, width: availWidth - crmWidth, height: availHeight },
  };
}

export type MisoWebListRowLite = { index: number; customerId: string; title: string; timeLabel: string; preview: string; unread: number };

/** 스캔: 미소 목록을 내려 고객 줄을 count 개까지 모은다(방은 열지 않음) */
export function misoWebCollectList(count: number) {
  return misoWebRequest<{ rows: MisoWebListRowLite[]; total: number }>('collectList', { count }, 60000);
}

/** 미소 창을 목록 화면으로 */
export function misoWebBackToList() {
  return misoWebRequest<object>('backToList', null, 5000);
}
