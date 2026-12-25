import { useCallback, useEffect, useRef, useState, type MutableRefObject } from 'react';

function fitCanvasDpi(canvas: HTMLCanvasElement): void {
  const dpr = Math.min(2, typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1);
  const w = canvas.clientWidth;
  const h = canvas.clientHeight;
  if (!w || !h) return;
  canvas.width = Math.floor(w * dpr);
  canvas.height = Math.floor(h * dpr);
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}

export type SignaturePadProps = {
  disabled?: boolean;
  busy?: boolean;
  /** move 이벤트 누적 최소치(기본 8) */
  minStrokePoints?: number;
  /** 저장하지 못한 이유를 바깥에도 알린다(알림 창으로 띄울 때) */
  onError?: (message: string) => void;
  onSave: (blob: Blob) => void | Promise<void>;
  onClear?: () => void;
  saveButtonLabel?: string;
  saveButtonClassName?: string;
  hint?: string;
  canvasHeightClass?: string;
  /** 저장 버튼을 숨기고 바깥(예: 「다음」 버튼)에서 actionRef.save() 로 저장한다 */
  hideSaveButton?: boolean;
  clearButtonLabel?: string;
  /** 바깥에서 저장을 부를 때 — 저장에 성공하면 true */
  actionRef?: MutableRefObject<SignaturePadActions | null>;
  /** 아직 서명할 수 없는 상태 — 칸은 그대로 보이고, 누르면 그리는 대신 onLockedPress 를 부른다 */
  locked?: boolean;
  onLockedPress?: () => void;
};

export type SignaturePadActions = {
  save: () => Promise<boolean>;
};

/** 마우스·펜·터치로 서명을 그려 PNG blob으로보내는 패드 */
export function SignaturePad({
  disabled = false,
  busy = false,
  minStrokePoints = 8,
  onError,
  onSave,
  onClear,
  saveButtonLabel = '서명을 이미지로 저장',
  saveButtonClassName,
  hint = '마우스·펜·손가락으로 박스 안에 서명을 그려 주세요.',
  canvasHeightClass = 'h-44',
  hideSaveButton = false,
  clearButtonLabel = '지우기',
  actionRef,
  locked = false,
  onLockedPress,
}: SignaturePadProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawingRef = useRef(false);
  const lastPtRef = useRef<{ x: number; y: number } | null>(null);
  const sketchEventsRef = useRef(0);
  const [padErr, setPadErr] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const setupCanvasSizing = useCallback(() => {
    const c = canvasRef.current;
    if (!c) return;
    fitCanvasDpi(c);
    const ctx = c.getContext('2d');
    if (!ctx) return;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, c.width, c.height);
    sketchEventsRef.current = 0;
    lastPtRef.current = null;
  }, []);

  /** 칸 크기가 바뀌어도(휴대폰을 돌림·화면 폭 변화) 그린 서명을 지우지 않고 새 크기에 맞춰 옮긴다 */
  const resizeKeepingInk = useCallback(() => {
    const c = canvasRef.current;
    if (!c) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.floor(c.clientWidth * dpr);
    const h = Math.floor(c.clientHeight * dpr);
    if (!w || !h || (c.width === w && c.height === h)) return;
    const drawn = sketchEventsRef.current;
    let copy: HTMLCanvasElement | null = null;
    if (drawn > 0 && c.width > 0 && c.height > 0) {
      copy = document.createElement('canvas');
      copy.width = c.width;
      copy.height = c.height;
      copy.getContext('2d')?.drawImage(c, 0, 0);
    }
    setupCanvasSizing();
    if (!copy) return;
    const ctx = c.getContext('2d');
    if (!ctx) return;
    // 비율을 지키며 가운데에 옮긴다
    const cw = c.clientWidth;
    const ch = c.clientHeight;
    const scale = Math.min(cw / copy.width, ch / copy.height);
    const dw = copy.width * scale;
    const dh = copy.height * scale;
    ctx.drawImage(copy, (cw - dw) / 2, (ch - dh) / 2, dw, dh);
    sketchEventsRef.current = drawn;
  }, [setupCanvasSizing]);

  useEffect(() => {
    const c = canvasRef.current;
    if (!c) return;
    const ro = new ResizeObserver(() => {
      resizeKeepingInk();
    });
    ro.observe(c);
    setupCanvasSizing();
    return () => ro.disconnect();
  }, [setupCanvasSizing, resizeKeepingInk]);

  const clearCanvas = () => {
    setupCanvasSizing();
    setPadErr(null);
    onClear?.();
  };

  const onPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (disabled || busy || saving) return;
    if (locked) {
      onLockedPress?.();
      return;
    }
    const c = canvasRef.current;
    const ctx = c?.getContext('2d');
    if (!c || !ctx) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    drawingRef.current = true;
    setPadErr(null);
    const rect = c.getBoundingClientRect();
    const x = Math.round(e.clientX - rect.left);
    const y = Math.round(e.clientY - rect.top);
    lastPtRef.current = { x, y };
    sketchEventsRef.current += 1;
    ctx.strokeStyle = '#111827';
    ctx.lineWidth = 2;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.fillStyle = '#111827';
    ctx.beginPath();
    ctx.arc(x, y, 1, 0, Math.PI * 2);
    ctx.fill();
  };

  const onPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current || disabled || busy || saving) return;
    const c = canvasRef.current;
    const ctx = c?.getContext('2d');
    if (!c || !ctx) return;
    const rect = c.getBoundingClientRect();
    const x = Math.round(e.clientX - rect.left);
    const y = Math.round(e.clientY - rect.top);
    const prev = lastPtRef.current;
    if (prev) {
      ctx.strokeStyle = '#111827';
      ctx.lineWidth = 2;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(prev.x, prev.y);
      ctx.lineTo(x, y);
      ctx.stroke();
      sketchEventsRef.current += 1;
    }
    lastPtRef.current = { x, y };
  };

  const endStroke = () => {
    drawingRef.current = false;
    lastPtRef.current = null;
  };

  const saveAsPng = async (): Promise<boolean> => {
    if (disabled || busy || saving) return false;
    if (locked) {
      onLockedPress?.();
      return false;
    }
    if (sketchEventsRef.current < minStrokePoints) {
      const shortMsg = hideSaveButton ? '칸 안에 서명을 그려 주세요.' : '서명을 충분히 그린 뒤 다시 저장해 주세요.';
      setPadErr(shortMsg);
      onError?.(shortMsg);
      return false;
    }
    const c = canvasRef.current;
    if (!c) return false;
    setSaving(true);
    setPadErr(null);
    try {
      await new Promise<void>((resolve, reject) => {
        c.toBlob(
          async (blob) => {
            if (!blob) {
              reject(new Error('서명 이미지를 만들지 못했습니다.'));
              return;
            }
            try {
              await onSave(blob);
              resolve();
            } catch (e) {
              reject(e);
            }
          },
          'image/png',
          1
        );
      });
      return true;
    } catch (e) {
      const failMsg = e instanceof Error ? e.message : '저장하지 못했습니다.';
      setPadErr(failMsg);
      onError?.(failMsg);
      return false;
    } finally {
      setSaving(false);
    }
  };

  const saveRef = useRef(saveAsPng);
  useEffect(() => {
    saveRef.current = saveAsPng;
  });
  useEffect(() => {
    if (!actionRef) return;
    actionRef.current = { save: () => saveRef.current() };
    return () => {
      actionRef.current = null;
    };
  }, [actionRef]);

  const controlsDisabled = disabled || busy || saving;

  return (
    <div className="mt-3">
      <p className="text-fluid-2xs text-gray-600">{hint}</p>
      <div
        className={`mt-2 rounded-md border border-gray-300 bg-white ${disabled ? 'pointer-events-none opacity-50' : ''}`}
      >
        <canvas
          ref={canvasRef}
          className={`w-full touch-none ${canvasHeightClass}`}
          aria-label="서명 패드"
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={() => endStroke()}
          onPointerLeave={() => endStroke()}
          onPointerCancel={() => endStroke()}
        />
      </div>
      {padErr ? <p className="mt-2 text-fluid-2xs text-red-700">{padErr}</p> : null}
      <div className="mt-3 flex flex-wrap gap-2">
        <button
          type="button"
          disabled={controlsDisabled}
          onClick={() => clearCanvas()}
          className="rounded border border-gray-300 bg-white px-4 py-2 text-fluid-xs text-gray-800 hover:bg-gray-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400 focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50"
        >
          {clearButtonLabel}
        </button>
        {hideSaveButton ? null : (
          <button
            type="button"
            disabled={controlsDisabled}
            onClick={() => void saveAsPng()}
            className={
              saveButtonClassName ??
              'rounded-lg bg-slate-900 px-4 py-2 text-fluid-xs font-medium text-white hover:bg-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400 focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50'
            }
          >
            {saving ? '저장 중…' : saveButtonLabel}
          </button>
        )}
      </div>
    </div>
  );
}
