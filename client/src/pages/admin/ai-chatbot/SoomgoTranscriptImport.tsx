import { useEffect, useRef, useState } from 'react';
import { getToken } from '../../../stores/auth';
import { soomgoExtRequest, soomgoExtensionVersion } from '../../../api/soomgoExtension';
import { uploadAiChatbotDocs, type AiChatbotDocUpload } from '../../../api/aiChatbot';

type Row = { chatId: string; customerName: string | null; unreadCount: number; hiredMe: boolean; hiredOther: boolean; region: string | null };
type Msg = { from: 'c' | 'p' | 's' | 'd'; text: string; time?: string };

const MIN_EXT = '0.3.18';
function verAtLeast(v: string | null, min: string): boolean {
  if (!v) return false;
  const a = v.split('.').map((n) => parseInt(n, 10) || 0);
  const b = min.split('.').map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < 3; i++) {
    if ((a[i] ?? 0) !== (b[i] ?? 0)) return (a[i] ?? 0) > (b[i] ?? 0);
  }
  return true;
}
const sleep = (ms: number) => new Promise((r) => window.setTimeout(r, ms));
function maskName(name: string | null): string {
  const n = (name ?? '').trim();
  return n ? `${n.slice(0, 1)}*` : '고객';
}
/** 상세 주소(동·호, 도로명 번호, 번지)를 가린다 — 동네 이름까지만 남긴다 */
export function maskAddressDetail(t: string): string {
  return t
    .replace(/\d{1,4}\s?동\s?\d{1,4}\s?호/g, '○동 ○호')
    .replace(/\d{1,4}\s?호(?![가-힣])/g, '○호')
    .replace(/([가-힣0-9]+(?:로|길))\s?\d+(?:-\d+)?(?:번길\s?\d+(?:-\d+)?)?/g, '$1 ○')
    .replace(/\d{1,4}(?:-\d{1,4})?\s?번지/g, '○번지');
}
const WHO: Record<Msg['from'], string> = { c: '고객', p: '우리', s: '숨고 안내', d: '' };

/** 대화를 학습 자료 글로 바꾼다 — 고객 이름은 가린다(전화번호는 서버가 가림) */
export function transcriptToDoc(args: { brandId: string; row: Row; name: string | null; hiredOther: boolean; messages: Msg[] }): AiChatbotDocUpload | null {
  const { row, messages } = args;
  const customerCount = messages.filter((m) => m.from === 'c').length;
  if (customerCount === 0) return null; // 고객이 한마디도 안 한 방은 배울 게 없다
  const result = row.hiredMe ? '고용됨(예약 성사)' : args.hiredOther || row.hiredOther ? '다른 고수 고용' : '상담 중·미정';
  const names = [args.name, row.customerName].map((n) => (n ?? '').trim()).filter((n) => n.length >= 2);
  const hide = (t: string) => maskAddressDetail(names.reduce((acc, n) => acc.split(n).join('○○'), t));
  const lines = messages.map((m) => (m.from === 'd' ? `\n— ${m.text} —` : `${WHO[m.from]}${m.time ? ` (${m.time})` : ''}: ${hide(m.text)}`));
  const body = [`[채널] 숨고`, `[결과] ${result}`, row.region ? `[지역] ${row.region}` : '', `[고객 메시지] ${customerCount}개`, '', ...lines]
    .filter((x) => x !== '')
    .join('\n');
  return {
    kind: 'CHAT_LOG',
    title: `숨고 · ${maskName(args.name ?? row.customerName)} · ${result} · 고객 말 ${customerCount}개`,
    body,
    sourceName: `soomgo:${args.brandId}:${row.chatId}`,
    // 브랜드 키가 운영 업체 번호 모양일 때만 브랜드 자료로 묶는다
    operatingCompanyId: /^[0-9a-f]{8}-[0-9a-f-]{27}$/i.test(args.brandId) ? args.brandId : null,
  };
}

/**
 * 숨고 지난 대화 가져오기 — 숨고 연동 확장이 연 숨고 창에서 방을 하나씩 열어 읽기만 한다(아무것도 보내지 않음).
 * 안 읽은 메시지가 있는 방은 건드리지 않는다(읽음 표시가 사라지지 않게).
 */
export function SoomgoTranscriptImport({ onClose, onDone }: { onClose: () => void; onDone: () => Promise<void> }) {
  const [limit, setLimit] = useState(200);
  const [filter, setFilter] = useState<'hired' | 'consulting' | 'all'>('hired');
  const [phase, setPhase] = useState<'idle' | 'running' | 'done'>('idle');
  const [log, setLog] = useState('');
  const [error, setError] = useState('');
  const [stat, setStat] = useState({ rooms: 0, visited: 0, saved: 0, skippedUnread: 0, noCustomer: 0, failed: 0 });
  const stopRef = useRef(false);
  const [brand, setBrand] = useState<{ key: string; name: string | null } | null>(null);
  const ver = soomgoExtensionVersion();
  const extOk = verAtLeast(ver, MIN_EXT);

  useEffect(() => {
    if (!extOk) return;
    void soomgoExtRequest('status', null, 10000).then((r) => {
      const b = (r as { brand?: { key?: string; name?: string | null } }).brand;
      if (b?.key) setBrand({ key: b.key, name: b.name ?? null });
    });
  }, [extOk]);

  const run = async () => {
    const token = getToken();
    if (!token || !brand) return;
    stopRef.current = false;
    setError('');
    setPhase('running');
    const s = { rooms: 0, visited: 0, saved: 0, skippedUnread: 0, noCustomer: 0, failed: 0 };
    try {
      // 숨고 창이 없으면 여기서 따로 띄운다(텔레CRM 을 열 필요 없음). 이미 있으면 그 창을 앞으로.
      setLog('숨고 창을 여는 중…');
      const st0 = (await soomgoExtRequest('status', null, 10000)) as { window?: boolean };
      const placed = await soomgoExtRequest('place', st0.window ? { focus: true } : { bounds: { left: 0, top: 0, width: 560, height: 920 }, focus: true }, 25000);
      if (!placed.ok) throw new Error(placed.error || '숨고 창을 열지 못했어요.');
      let loggedIn = false;
      for (let i = 0; i < 12 && !loggedIn; i++) {
        const st = (await soomgoExtRequest('status', null, 10000)) as { loggedIn?: boolean };
        loggedIn = Boolean(st.loggedIn);
        if (!loggedIn) await sleep(1000);
      }
      if (!loggedIn) throw new Error(`숨고 창에서 ${brand.name ?? '가져올 브랜드'} 계정으로 로그인한 뒤 다시 눌러 주세요.`);
      setLog('숨고 채팅 목록을 불러오는 중… (방 20개마다 2초쯤 걸려요)');
      const list = await soomgoExtRequest('learnListRooms', { limit, filter }, 420000);
      if (!list.ok) throw new Error(list.error || '숨고 채팅 목록을 읽지 못했어요.');
      const rows = ((list as { rows?: Row[] }).rows ?? []).slice(0, limit);
      if (!rows.length) throw new Error('숨고 채팅 목록에서 방을 하나도 찾지 못했어요. 숨고 창이 채팅 목록 화면인지 확인한 뒤 다시 눌러 주세요.');
      s.rooms = rows.length;
      setStat({ ...s });
      let batch: AiChatbotDocUpload[] = [];
      const flush = async () => {
        if (!batch.length) return;
        const r = await uploadAiChatbotDocs(token, batch);
        s.saved += r.created + r.updated;
        batch = [];
        setStat({ ...s });
      };
      for (const row of rows) {
        if (stopRef.current) break;
        if (row.unreadCount > 0) {
          s.skippedUnread += 1;
          setStat({ ...s });
          continue;
        }
        setLog(`${s.visited + s.skippedUnread + 1} / ${rows.length} 번째 방 읽는 중…`);
        const r = await soomgoExtRequest('learnReadTranscript', { chatId: row.chatId }, 40000);
        s.visited += 1;
        if (!r.ok) {
          s.failed += 1;
          setStat({ ...s });
          // 숨고가 막거나 창이 없으면 더 하지 않는다
          if (r.code === 'NO_WINDOW' || r.code === 'WRONG_ACCOUNT' || s.failed >= 5) throw new Error(r.error || '숨고 창에서 읽지 못했어요.');
          await sleep(3000);
          continue;
        }
        const data = r as unknown as { customerName: string | null; hiredOther: boolean; messages: Msg[] };
        const doc = transcriptToDoc({ brandId: brand.key, row, name: data.customerName, hiredOther: data.hiredOther, messages: data.messages ?? [] });
        if (doc) batch.push(doc);
        else s.noCustomer += 1;
        setStat({ ...s });
        if (batch.length >= 10) await flush();
        // 사람이 넘겨 보는 속도로 (숨고에 무리 주지 않게)
        await sleep(1400 + Math.random() * 900);
      }
      await flush();
      await soomgoExtRequest('backToList', null, 30000);
      setLog(stopRef.current ? '멈췄어요.' : '다 읽었어요.');
      await onDone();
    } catch (e) {
      setError(e instanceof Error ? e.message : '가져오지 못했어요.');
    } finally {
      setStat({ ...s });
      setPhase('done');
    }
  };

  return (
    <div className="space-y-3">
      {!ver ? (
        <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-fluid-sm text-amber-950">
          이 크롬에 숨고 연동 확장이 없어요. 텔레CRM 에서 「숨고 연동」을 쓰는 PC에서 해 주세요.
        </p>
      ) : !extOk ? (
        <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-fluid-sm text-amber-950">
          숨고 연동 확장이 아직 예전 버전(v{ver})이에요. v{MIN_EXT} 로 바뀐 뒤(몇 분 안에 저절로) 이 화면을 새로고침해 주세요.
        </p>
      ) : !brand ? (
        <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-fluid-sm text-amber-950">
          이 크롬에서 숨고 연동을 아직 한 번도 쓰지 않았어요. 텔레CRM 에서 가져올 브랜드로 「숨고 연동」을 한 번 켠 뒤 다시 열어 주세요.
        </p>
      ) : (
        <>
          <p className="text-fluid-sm leading-relaxed text-slate-700">
            시작하면 숨고 창(<b>{brand.name ?? '작업 브랜드'}</b>)이 따로 열리고, 거기서 채팅방을 위에서부터 하나씩 열어 <b>읽기만</b> 해요. 고객에게는 아무것도 보내지 않아요.
          </p>
          <ul className="list-disc space-y-0.5 pl-5 text-fluid-xs leading-relaxed text-slate-500">
            <li>안 읽은 메시지가 있는 방은 열지 않아요(읽음으로 바뀌지 않게).</li>
            <li>고객이 한마디도 안 한 방은 저장하지 않아요.</li>
            <li>고객 이름·전화번호·상세 주소(동·호, 번지)는 가려서 저장해요.</li>
            <li>가져오는 동안 숨고 창을 닫거나 다른 창으로 완전히 가리지 말아 주세요. 방 하나에 2~3초 걸려요.</li>
            <li>「전체」는 견적만 보내고 답이 없는 방이 대부분이에요. 「내 고용」·「상담 중」이 실제 대화가 많아요.</li>
          </ul>
          <div className="flex flex-wrap items-center gap-1.5" role="radiogroup" aria-label="가져올 방 종류">
            <span className="text-fluid-xs font-semibold text-slate-600">가져올 방</span>
            {(
              [
                ['hired', '내 고용 (예약된 대화)'],
                ['consulting', '상담 중'],
                ['all', '전체'],
              ] as const
            ).map(([k, label]) => (
              <button
                key={k}
                type="button"
                role="radio"
                aria-checked={filter === k}
                disabled={phase === 'running'}
                onClick={() => setFilter(k)}
                className={`rounded-lg border px-2.5 py-1 text-fluid-xs font-medium ${filter === k ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-300 bg-white text-slate-700'}`}
              >
                {label}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-1.5" role="radiogroup" aria-label="훑을 방 수">
            <span className="text-fluid-xs font-semibold text-slate-600">훑을 방 수</span>
            {[20, 100, 300, 600, 1000].map((n) => (
              <button
                key={n}
                type="button"
                role="radio"
                aria-checked={limit === n}
                disabled={phase === 'running'}
                onClick={() => setLimit(n)}
                className={`rounded-lg border px-2.5 py-1 text-fluid-xs font-medium ${limit === n ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-300 bg-white text-slate-700'}`}
              >
                {n}개
              </button>
            ))}
          </div>
        </>
      )}

      {phase !== 'idle' ? (
        <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5" aria-live="polite">
          <p className="text-fluid-sm font-medium text-slate-800">{log}</p>
          <p className="mt-1 text-fluid-xs tabular-nums text-slate-600">
            목록 {stat.rooms}개 · 읽은 방 {stat.visited} · <b className="text-emerald-700">저장 {stat.saved}</b> · 고객 말 없음 {stat.noCustomer} · 안 읽음이라 건너뜀{' '}
            {stat.skippedUnread}
            {stat.failed ? ` · 실패 ${stat.failed}` : ''}
          </p>
        </div>
      ) : null}
      {error ? (
        <p className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-fluid-sm text-rose-700" role="alert">
          {error}
        </p>
      ) : null}

      <div className="flex gap-2 pt-1">
        <button
          type="button"
          onClick={onClose}
          disabled={phase === 'running'}
          className="inline-flex min-h-9 flex-1 items-center justify-center rounded-lg border border-slate-300 bg-white px-3 text-fluid-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40"
        >
          닫기
        </button>
        {phase === 'running' ? (
          <button
            type="button"
            onClick={() => {
              stopRef.current = true;
              setLog('이 방까지만 읽고 멈출게요…');
            }}
            className="inline-flex min-h-9 flex-[2] items-center justify-center rounded-lg border border-rose-300 bg-rose-50 px-3 text-fluid-xs font-semibold text-rose-700"
          >
            멈추기
          </button>
        ) : (
          <button
            type="button"
            disabled={!extOk || !brand}
            onClick={() => void run()}
            className="inline-flex min-h-9 flex-[2] items-center justify-center rounded-lg bg-slate-900 px-3 text-fluid-xs font-semibold text-white hover:bg-slate-800 disabled:bg-slate-200 disabled:text-slate-500"
          >
            {phase === 'done' ? '다시 가져오기' : `위에서부터 ${limit}개 방 읽기`}
          </button>
        )}
      </div>
    </div>
  );
}
