/** @see tools/miso-bridge/version_info.py — 설치 프로그램 버전과 맞춘다 */

const MISO_BRIDGE_MIN_VERSION = 1;
const MISO_BRIDGE_APP_VERSION = '0.7.7';

/** Release Setup.exe sha256 — Railway 변수 누락일 때 폴백. 빌드 후 채운다. */
const SETUP_SHA256_BY_VERSION: Record<string, string> = {
  '0.3.0': '2024bea750c2b6a0decd9160bce5225e0d156f1d2c2df826c9f38de4c0bf4089',
  '0.3.1': 'dc85bd8d9045ec35677a3730d78c82995f5c8ca371630ee1c3b7b10d88c467b7',
  '0.3.2': 'e0996d156a000026eba57ade0df8c0b4a3d38338f942cad8e1cc77f413ae730e',
  '0.3.3': '24261ddfabc9b589520db21e269dae1b32a37bdbbe3448b4e603c02e0ce91358',
  '0.3.4': '98ffa7e220053f8c890fe07008c5664cb4d3e2953f73a5b29d2479893290268f',
  '0.3.5': '89a93d1dc0a6da366e2ef529ec1a4dedbdb9c57ac7ac3f5e04589a16993cb8a9',
  '0.3.6': '704d7eafe06b7eae0e07427f8e9b338cf0b8e7547fe4de9e599aad645b3e4a72',
  '0.3.7': 'd2abbdc107e4282c635122ec55956ad09f9df4085e1de08b586f9e15aa7e7c07',
  '0.3.8': '998dc725929599db32e9340e58fdc668b17dbc4d4af5fa240ca66505e2d48869',
  '0.3.9': '9f35d0cf614c26ee7ce0559392de372f9dfd9622acec469d5eb4d7ec586f1f8b',
  '0.5.1': 'f6205c16f0a15f67625eaeaf6b706aaf03ff423a76125d01e7f8d810d8aa03af',
  '0.5.2': 'dc6bcac1c2b3d76ed19c00243b8e7de7d92d1c1e0f58561a1a0f1cc5bda33145',
  '0.7.7': '30e3719a3cc05c8309eb9c21a4291af725c99a99e22579e54b3d369962ca9a21',
};

export type MisoBridgeManifest = {
  requiredVersion: number;
  latestVersion: string;
  downloadUrl: string;
  releaseNotes?: string;
  sha256?: string;
};

function setupDownloadUrl(version: string): string {
  return `https://github.com/skcleantec/skcleantec/releases/download/miso-bridge-v${version}/MisoBridge-Setup-${version}.exe`;
}

function versionFromSetupUrl(url: string): string | null {
  const match = url.match(/MisoBridge-Setup-(\d+\.\d+\.\d+)\.exe/i);
  return match?.[1] ?? null;
}

function parseSemver(version: string): number[] {
  return version
    .trim()
    .replace(/^v/i, '')
    .split('.')
    .map((piece) => {
      const n = parseInt(piece, 10);
      return Number.isFinite(n) ? n : 0;
    });
}

function compareSemver(a: string, b: string): number {
  const aa = parseSemver(a);
  const bb = parseSemver(b);
  const len = Math.max(aa.length, bb.length);
  for (let i = 0; i < len; i += 1) {
    const diff = (aa[i] ?? 0) - (bb[i] ?? 0);
    if (diff !== 0) return diff;
  }
  return 0;
}

/** 미소 연동 설치 파일 매니페스트 (공개·CRM 공용) */
export function getMisoBridgeManifest(): MisoBridgeManifest {
  const requiredVersion = parseInt(
    process.env.MISO_BRIDGE_REQUIRED_VERSION ?? String(MISO_BRIDGE_MIN_VERSION),
    10,
  );
  const envLatest = process.env.MISO_BRIDGE_LATEST_VERSION?.trim() || MISO_BRIDGE_APP_VERSION;
  const latestVersion =
    compareSemver(envLatest, MISO_BRIDGE_APP_VERSION) < 0 ? MISO_BRIDGE_APP_VERSION : envLatest;
  const envDownloadUrl = process.env.MISO_BRIDGE_DOWNLOAD_URL?.trim() || '';
  const releaseNotes =
    process.env.MISO_BRIDGE_RELEASE_NOTES?.trim() ||
    (latestVersion === MISO_BRIDGE_APP_VERSION ? '미소 모드: 열린 방 정보 갖고오기·미소 전용 문구(글·사진) 보내기. 글은 PC 클립보드를 쓰지 않고, 화면의 글과 같을 때만 보냅니다.' : '');
  const urlVersion = envDownloadUrl ? versionFromSetupUrl(envDownloadUrl) : null;
  const downloadUrl =
    envDownloadUrl && urlVersion === latestVersion
      ? envDownloadUrl
      : setupDownloadUrl(latestVersion);
  const knownSha = SETUP_SHA256_BY_VERSION[latestVersion];
  const sha256 = knownSha || process.env.MISO_BRIDGE_SHA256?.trim() || '';

  return {
    requiredVersion: Number.isFinite(requiredVersion) ? requiredVersion : MISO_BRIDGE_MIN_VERSION,
    latestVersion,
    downloadUrl,
    releaseNotes: releaseNotes || undefined,
    sha256: sha256 || undefined,
  };
}
