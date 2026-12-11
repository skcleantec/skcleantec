/**
 * 큰 사진(휴대폰 원본 등)을 올리기 전에 줄인다 — 서버 한도(장당 수 MB)를 넘지 않게.
 * 작은 사진·GIF(움직이는 그림)는 그대로 둔다. 줄이기에 실패하면 원본을 돌려준다.
 */
export async function shrinkImageForUpload(
  file: File,
  opts: { maxBytes?: number; maxSide?: number; quality?: number } = {},
): Promise<File> {
  const maxBytes = opts.maxBytes ?? 3 * 1024 * 1024;
  const maxSide = opts.maxSide ?? 2560;
  const quality = opts.quality ?? 0.85;
  if (!file.type.startsWith('image/') || file.type === 'image/gif' || file.type === 'image/svg+xml') return file;
  try {
    const bitmap = await createImageBitmap(file);
    const { width, height } = bitmap;
    const scale = Math.min(1, maxSide / Math.max(width, height));
    if (file.size <= maxBytes && scale === 1) {
      bitmap.close();
      return file;
    }
    let w = Math.max(1, Math.round(width * scale));
    let h = Math.max(1, Math.round(height * scale));
    let q = quality;
    for (let i = 0; i < 4; i++) {
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) break;
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, w, h);
      ctx.drawImage(bitmap, 0, 0, w, h);
      const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/jpeg', q));
      if (blob && (blob.size <= maxBytes || i === 3)) {
        bitmap.close();
        const name = file.name.replace(/\.[^.]+$/, '') + '.jpg';
        return new File([blob], name, { type: 'image/jpeg', lastModified: Date.now() });
      }
      w = Math.round(w * 0.8);
      h = Math.round(h * 0.8);
      q = Math.max(0.6, q - 0.1);
    }
    bitmap.close();
  } catch {
    /* HEIC 등 브라우저가 못 여는 형식 — 원본 그대로 */
  }
  return file;
}
