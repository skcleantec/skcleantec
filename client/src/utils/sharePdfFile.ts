import { isCbiseoStaffNativeApp, shareTextInStaffApp } from './cbiseoNativeApp';

/**
 * shared: 공유 창을 띄웠다 · cancelled: 공유 창에서 취소 ·
 * downloaded: 공유 창이 없는 기기(PC)라 파일로 저장 ·
 * shared_link: 업무 앱이 구버전이라 파일 대신 「PDF 여는 주소」를 공유 창으로 보냈다 ·
 * need_app_update: 업무 앱이 구버전이고 주소도 만들 수 없어 공유를 못 한다
 */
export type SharePdfResult = 'shared' | 'shared_link' | 'cancelled' | 'downloaded' | 'need_app_update';

/** 앱으로 넘길 때 한 번에 보내는 크기(바이트) — 3의 배수여야 base64 조각을 그대로 이어 붙일 수 있다 */
const CHUNK_BYTES = 180 * 1024;

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const step = 0x8000;
  for (let i = 0; i < bytes.length; i += step) {
    binary += String.fromCharCode(...bytes.subarray(i, i + step));
  }
  return btoa(binary);
}

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

/** 업무 앱(파일 공유를 아는 버전)으로 파일을 조각내어 넘기고 공유 창을 띄운다. 못 하면 false. */
async function shareInStaffApp(blob: Blob, filename: string, title: string): Promise<boolean> {
  const app = window.CbiseoApp;
  if (
    typeof app?.shareFileStart !== 'function' ||
    typeof app.shareFileChunk !== 'function' ||
    typeof app.shareFileFinish !== 'function'
  ) {
    return false;
  }
  try {
    const bytes = new Uint8Array(await blob.arrayBuffer());
    app.shareFileStart(filename, blob.type || 'application/pdf');
    for (let i = 0; i < bytes.length; i += CHUNK_BYTES) {
      app.shareFileChunk(bytesToBase64(bytes.subarray(i, i + CHUNK_BYTES)));
    }
    app.shareFileFinish(title);
    return true;
  } catch {
    return false;
  }
}

/** PDF 한 개를 카카오톡 등으로 바로 보낼 수 있게 공유 창을 띄운다. */
export async function sharePdfBlob(params: {
  blob: Blob;
  filename: string;
  title: string;
  /** 구버전 업무 앱용 — 누구나 열 수 있는 PDF 주소를 만들어 돌려준다(못 만들면 null) */
  getShareLink?: () => Promise<string | null>;
}): Promise<SharePdfResult> {
  const { filename, title } = params;
  const blob = params.blob.type === 'application/pdf' ? params.blob : new Blob([params.blob], { type: 'application/pdf' });

  if (await shareInStaffApp(blob, filename, title)) return 'shared';
  // 업무 앱 화면은 휴대폰 공유 창을 직접 못 띄운다 — 파일 공유를 모르는 구버전이면 업데이트 안내
  if (isCbiseoStaffNativeApp()) {
    if (params.getShareLink) {
      try {
        const link = await params.getShareLink();
        if (link && shareTextInStaffApp(title, `${title}\n${link}`)) return 'shared_link';
      } catch {
        /* 주소를 못 만들면 업데이트 안내로 */
      }
    }
    return 'need_app_update';
  }

  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    const file = new File([blob], filename, { type: 'application/pdf' });
    const payload = { files: [file], title };
    if (!navigator.canShare || navigator.canShare(payload)) {
      try {
        await navigator.share(payload);
        return 'shared';
      } catch (e) {
        if (e instanceof DOMException && e.name === 'AbortError') return 'cancelled';
      }
    }
  }

  downloadBlob(blob, filename);
  return 'downloaded';
}
