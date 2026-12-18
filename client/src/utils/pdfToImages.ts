/**
 * PDF 를 쪽마다 그림(PNG)으로 바꾼다.
 * 휴대폰·업무 앱 화면은 PDF 를 화면 안에 바로 못 띄워서(하얀 화면) 그림으로 보여 준다.
 * 라이브러리는 실제로 쓸 때만 내려받는다.
 */
export type PdfPageImage = { url: string; blob: Blob; width: number; height: number };

/** 이 기기가 화면 안에 PDF 를 바로 띄울 수 있는가 (PC 브라우저는 대부분 가능, 휴대폰·앱은 불가) */
export function canShowPdfInline(): boolean {
  if (typeof navigator === 'undefined') return false;
  return (navigator as Navigator & { pdfViewerEnabled?: boolean }).pdfViewerEnabled === true;
}

function canvasToPngBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('그림으로 바꾸지 못했습니다.'))), 'image/png');
  });
}

export async function renderPdfToImages(
  pdf: Blob,
  opts?: { targetWidth?: number; maxPages?: number },
): Promise<PdfPageImage[]> {
  const targetWidth = opts?.targetWidth ?? 1240;
  const maxPages = opts?.maxPages ?? 20;
  const [pdfjs, worker] = await Promise.all([
    import('pdfjs-dist/legacy/build/pdf.mjs'),
    import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url'),
  ]);
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
  const data = new Uint8Array(await pdf.arrayBuffer());
  const task = pdfjs.getDocument({ data });
  const doc = await task.promise;
  const out: PdfPageImage[] = [];
  try {
    const count = Math.min(doc.numPages, maxPages);
    for (let n = 1; n <= count; n += 1) {
      const page = await doc.getPage(n);
      const base = page.getViewport({ scale: 1 });
      const viewport = page.getViewport({ scale: targetWidth / base.width });
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(viewport.width);
      canvas.height = Math.round(viewport.height);
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('그림으로 바꾸지 못했습니다.');
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({ canvasContext: ctx, viewport }).promise;
      const blob = await canvasToPngBlob(canvas);
      out.push({ url: URL.createObjectURL(blob), blob, width: canvas.width, height: canvas.height });
      canvas.width = 0;
      canvas.height = 0;
    }
  } finally {
    void task.destroy();
  }
  return out;
}

export function revokePdfPageImages(pages: PdfPageImage[]) {
  for (const p of pages) URL.revokeObjectURL(p.url);
}
