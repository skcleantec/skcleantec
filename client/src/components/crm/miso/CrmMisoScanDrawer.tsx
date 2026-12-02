import { useCallback, useMemo, useRef, useState } from 'react';
import type { MisoExtractPayload } from '@shared/misoBridge';
import {
  misoWebBackToList,
  misoWebCollectList,
  misoWebExtract,
  misoWebOpenRoom,
} from '../../../api/misoWeb';
import { CrmSlideDrawer } from '../layout/CrmSlideDrawer';
import { parseMisoKoreanDate, regionFromAddress } from './misoScanParse';

/**
 * 미소 스캔 — 미소 목록 위에서부터 N명의 방을 차례로 열어
 * 고객명·ID·전화 가능 여부(번호)·견적 요청일·지역을 한 표로 모은다.
 * 방을 열면 미소의 안 읽음 표시가 사라지므로, 기본으로 안 읽은 고객은 건너뛴다.
 */

export type MisoScanRow = {
  customerId: string;
  name: string;
  phone: string | null;
  phoneNote: string | null;
  requestedAtText: string | null;
  requestedAtMs: number | null;
  region: string | null;
  address: string | null;
  skipped?: 'unread' | 'error';
  error?: string;
};

const STORE_KEY = 'cb.misoScan.v1';

function loadSaved(): { at: number; rows: MisoScanRow[] } | null {
  try {
    const raw = window.localStorage.getItem(STORE_KEY);
    return raw ? (JSON.parse(raw) as { at: number; rows: MisoScanRow[] }) : null;
  } catch {
    return null;
  }
}

function rowFromExtract(data: MisoExtractPayload, fallbackName: string): MisoScanRow {
  const od = (data as { orderDetail?: { quoteSubmittedAt?: string | null; serviceAddress?: string | null } }).orderDetail;
  const requestedAtText = od?.quoteSubmittedAt ?? null;
  const address = od?.serviceAddress ?? data.serviceAddress ?? null;
  return {
    customerId: data.chatId ?? '',
    name: data.customerName?.trim() || fallbackName,
    phone: data.phoneAvailable && data.phone ? data.phone : null,
    phoneNote: data.phoneNote ?? null,
    requestedAtText,
    requestedAtMs: parseMisoKoreanDate(requestedAtText),
    region: regionFromAddress(address),
    address,
  };
}

const btn =
  'inline-flex h-9 items-center justify-center rounded-lg px-3 text-fluid-xs font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400 disabled:opacity-50';

export function CrmMisoScanDrawer({
  open,
  onClose,
  onScanStart,
  onScanEnd,
  onOpenRoom,
}: {
  open: boolean;
  onClose: () => void;
  /** 스캔 중에는 CRM이 방 바뀜으로 자동 정보 갖고오기·저장 질문을 하지 않게 */
  onScanStart: () => void;
  onScanEnd: () => void;
  /** 표에서 고객을 누르면 그 방을 연다 */
  onOpenRoom: (customerId: string) => void;
}) {
  const saved = useMemo(loadSaved, []);
  const [count, setCount] = useState(20);
  const [skipUnread, setSkipUnread] = useState(true);
  const [rows, setRows] = useState<MisoScanRow[]>(saved?.rows ?? []);
  const [scannedAt, setScannedAt] = useState<number | null>(saved?.at ?? null);
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const stopRef = useRef(false);

  const sorted = useMemo(
    () =>
      [...rows].sort((a, b) => {
        if (a.skipped && !b.skipped) return 1;
        if (!a.skipped && b.skipped) return -1;
        return (b.requestedAtMs ?? -1) - (a.requestedAtMs ?? -1);
      }),
    [rows],
  );
  const phoneCount = rows.filter((r) => r.phone).length;

  const persist = (list: MisoScanRow[], at: number) => {
    try {
      window.localStorage.setItem(STORE_KEY, JSON.stringify({ at, rows: list }));
    } catch {
      /* 저장 못 해도 화면엔 보인다 */
    }
  };

  const run = useCallback(async () => {
    const n = Math.max(1, Math.min(200, Math.round(count) || 20));
    stopRef.current = false;
    setRunning(true);
    setMessage(null);
    setRows([]);
    setProgress({ done: 0, total: n });
    onScanStart();
    const out: MisoScanRow[] = [];
    try {
      const list = await misoWebCollectList(n);
      if (!list.ok) {
        setMessage(list.error ?? '미소 목록을 읽지 못했습니다.');
        return;
      }
      const targets = list.rows.slice(0, n);
      setProgress({ done: 0, total: targets.length });
      for (let i = 0; i < targets.length; i++) {
        if (stopRef.current) break;
        const t = targets[i];
        const fallbackName = t.title.replace(/\s*고객님\s*$/, '').trim();
        if (skipUnread && t.unread > 0) {
          out.push({ customerId: t.customerId, name: fallbackName, phone: null, phoneNote: null, requestedAtText: null, requestedAtMs: null, region: null, address: null, skipped: 'unread' });
        } else {
          const opened = await misoWebOpenRoom(t.customerId);
          const data = opened.ok ? await misoWebExtract() : null;
          // 한 명 읽을 때마다 미소 창을 목록으로 되돌린다
          await misoWebBackToList();
          if (data && data.ok && data.chatId === t.customerId) {
            out.push(rowFromExtract(data, fallbackName));
          } else {
            out.push({
              customerId: t.customerId,
              name: fallbackName,
              phone: null,
              phoneNote: null,
              requestedAtText: null,
              requestedAtMs: null,
              region: null,
              address: null,
              skipped: 'error',
              error: (opened.ok ? data?.error : opened.error) ?? '읽지 못했습니다.',
            });
          }
        }
        setRows([...out]);
        setProgress({ done: i + 1, total: targets.length });
      }
      const at = Date.now();
      setScannedAt(at);
      persist(out, at);
      setMessage(stopRef.current ? `멈췄습니다. ${out.length}명까지 읽었습니다.` : `${out.length}명을 읽었습니다.`);
    } finally {
      await misoWebBackToList();
      setRunning(false);
      onScanEnd();
    }
  }, [count, skipUnread, onScanStart, onScanEnd]);

  const copyTable = async () => {
    const lines = [
      ['고객명', 'ID', '전화', '견적 요청일', '지역'].join('\t'),
      ...sorted.map((r) => [r.name, r.customerId, r.phone ?? (r.skipped ? '' : '불가'), r.requestedAtText ?? '', r.region ?? ''].join('\t')),
    ];
    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      setMessage('표를 복사했습니다. 엑셀에 붙여 넣을 수 있습니다.');
    } catch {
      setMessage('복사하지 못했습니다.');
    }
  };

  return (
    <CrmSlideDrawer
      open={open}
      onClose={onClose}
      title="스캔"
      subtitle="미소 목록 위에서부터 고객 정보를 모읍니다"
      widthClass="w-[min(640px,94vw)]"
      dockAfterToolNav
    >
      <div className="space-y-3">
        <div className="flex flex-wrap items-end gap-2 rounded-xl border border-violet-200 bg-violet-50/60 p-3">
          <label className="flex flex-col gap-1 text-fluid-2xs font-semibold text-violet-900">
            스캔할 고객 수
            <input
              type="number"
              min={1}
              max={200}
              value={count}
              disabled={running}
              onChange={(e) => setCount(Number(e.target.value))}
              className="h-9 w-24 rounded-lg border border-violet-200 bg-white px-2 text-fluid-xs tabular-nums"
            />
          </label>
          <label className="flex h-9 items-center gap-1.5 text-fluid-2xs text-slate-700">
            <input type="checkbox" checked={skipUnread} disabled={running} onChange={(e) => setSkipUnread(e.target.checked)} />
            안 읽은 고객은 건너뛰기
          </label>
          <div className="ml-auto flex gap-1.5">
            {running ? (
              <button type="button" onClick={() => (stopRef.current = true)} className={`${btn} border border-rose-200 bg-white text-rose-700 hover:bg-rose-50`}>
                멈추기
              </button>
            ) : (
              <button type="button" onClick={() => void run()} className={`${btn} bg-violet-600 text-white hover:bg-violet-700`}>
                스캔 시작
              </button>
            )}
            <button type="button" disabled={running || !rows.length} onClick={() => void copyTable()} className={`${btn} border border-slate-200 bg-white text-slate-700 hover:bg-slate-50`}>
              표 복사
            </button>
          </div>
        </div>

        <p className="text-fluid-2xs leading-relaxed text-slate-500">
          스캔하는 동안 미소 창에서 고객 방이 차례로 열립니다. 끝나면 목록으로 돌아갑니다. 방을 열면 미소의 안 읽음 표시가
          사라지므로, 「안 읽은 고객은 건너뛰기」를 켜 두는 것을 권합니다.
        </p>

        {progress ? (
          <div>
            <div className="flex justify-between text-fluid-2xs text-slate-600">
              <span>{running ? '읽는 중…' : '완료'}</span>
              <span className="tabular-nums">
                {progress.done} / {progress.total}
              </span>
            </div>
            <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-slate-100">
              <div
                className="h-full rounded-full bg-violet-500 transition-[width]"
                style={{ width: `${progress.total ? (progress.done / progress.total) * 100 : 0}%` }}
              />
            </div>
          </div>
        ) : null}
        {message ? <p className="text-fluid-2xs font-semibold text-violet-800">{message}</p> : null}

        {rows.length ? (
          <>
            <div className="flex flex-wrap items-center gap-2 text-fluid-2xs text-slate-500">
              <span>
                {rows.length}명 · 전화 가능 <b className="text-blue-700">{phoneCount}</b>명
              </span>
              {scannedAt ? <span>· {new Date(scannedAt).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })} 스캔</span> : null}
              <span>· 최신 견적 요청일 순</span>
            </div>
            <div className="overflow-x-auto rounded-xl border border-slate-200">
              <table className="w-full min-w-[540px] text-left text-fluid-2xs">
                <thead className="bg-slate-50 text-slate-500">
                  <tr>
                    <th className="px-2.5 py-2 font-semibold">고객명</th>
                    <th className="px-2.5 py-2 font-semibold">ID</th>
                    <th className="px-2.5 py-2 font-semibold">전화</th>
                    <th className="px-2.5 py-2 font-semibold">견적 요청일</th>
                    <th className="px-2.5 py-2 font-semibold">지역</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {sorted.map((r) => (
                    <tr
                      key={r.customerId}
                      className={`cursor-pointer hover:bg-violet-50/60 ${r.skipped ? 'text-slate-400' : 'text-slate-800'}`}
                      onClick={() => !running && onOpenRoom(r.customerId)}
                      title={running ? undefined : '누르면 미소 창에서 이 고객 방을 엽니다'}
                    >
                      <td className="px-2.5 py-2 font-semibold">{r.name}</td>
                      <td className="px-2.5 py-2 tabular-nums">{r.customerId}</td>
                      <td className="px-2.5 py-2">
                        {r.skipped === 'unread' ? (
                          <span className="rounded bg-rose-50 px-1.5 py-0.5 text-[10px] font-bold text-rose-700">안 읽음 · 건너뜀</span>
                        ) : r.skipped === 'error' ? (
                          <span className="text-amber-700" title={r.error}>
                            읽기 실패
                          </span>
                        ) : r.phone ? (
                          <span className="whitespace-nowrap font-semibold tabular-nums text-blue-700">📞 {r.phone}</span>
                        ) : (
                          <span className="text-slate-400" title={r.phoneNote ?? undefined}>
                            불가
                          </span>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-2.5 py-2">{r.requestedAtText ?? '—'}</td>
                      <td className="px-2.5 py-2">{r.region ?? '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        ) : !running ? (
          <p className="rounded-xl border border-dashed border-slate-200 p-6 text-center text-fluid-xs text-slate-500">
            스캔할 고객 수를 정하고 「스캔 시작」을 누르세요.
          </p>
        ) : null}
      </div>
    </CrmSlideDrawer>
  );
}
