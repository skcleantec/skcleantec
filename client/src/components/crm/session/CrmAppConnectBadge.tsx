import { useCallback, useEffect, useRef, useState } from 'react';
import { getToken } from '../../../stores/auth';
import { appSeenLabel, fetchTelecrmAppStatus, type TelecrmAppStatus } from '../../../api/telecrmAppPresence';

const SNOOZE_KEY = 'cbiseo.crm.appConnectSnooze.v1';

function kstToday(): string {
  return new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 10);
}

function snoozedToday(): boolean {
  try {
    return localStorage.getItem(SNOOZE_KEY) === kstToday();
  } catch {
    return false;
  }
}

/**
 * PC CRM 맨 위 — 휴대폰 「청소비서 마케터」 앱이 이 계정으로 로그인·연결돼 있는지.
 * 연결 안 됐으면 노란 칩 → 눌러서 연결 방법. 관리자가 끈 직원(안드로이드 폰이 아닌 직원 등)은 아무것도 안 보인다.
 * 서버에 기능이 없거나 불러오지 못하면 조용히 숨는다(CRM 사용에 방해 없음).
 */
export function CrmAppConnectBadge({ hidden = false }: { hidden?: boolean }) {
  const [status, setStatus] = useState<TelecrmAppStatus | null>(null);
  const [open, setOpen] = useState(false);
  const [snoozed, setSnoozed] = useState(snoozedToday);
  const [now, setNow] = useState(() => Date.now());
  const wrapRef = useRef<HTMLDivElement>(null);

  const refresh = useCallback(async () => {
    const token = getToken();
    if (!token) return;
    try {
      const s = await fetchTelecrmAppStatus(token);
      setStatus(s);
      setNow(Date.now());
    } catch {
      /* 잠깐 못 불러와도 전 상태를 그대로 둔다 */
    }
  }, []);

  useEffect(() => {
    if (hidden) return;
    const first = window.setTimeout(() => void refresh(), 0);
    const timer = window.setInterval(() => void refresh(), 60_000);
    const onVisible = () => {
      if (document.visibilityState === 'visible') void refresh();
    };
    // 휴대폰 앱이 이어지거나 끊기면 서버가 바로 알려 준다
    const onPresence = () => void refresh();
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('cbiseo:telecrm-app-presence', onPresence);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('cbiseo:telecrm-app-presence', onPresence);
    };
  }, [hidden, refresh]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  if (hidden || !status || status.noticeOff) return null;

  if (status.connected) {
    return (
      <span
        className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-xl bg-emerald-400/15 px-2.5 text-fluid-2xs font-semibold whitespace-nowrap text-emerald-100 ring-1 ring-inset ring-emerald-300/30"
        title="휴대폰 청소비서 마케터 앱이 이 계정으로 연결돼 있어요. CRM에서 누른 전화·문자가 휴대폰으로 가요."
      >
        <span className="h-1.5 w-1.5 rounded-full bg-emerald-300" aria-hidden />
        앱 연결됨
      </span>
    );
  }

  if (snoozed) return null;

  return (
    <div ref={wrapRef} className="relative shrink-0">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="inline-flex h-8 items-center gap-1.5 rounded-xl bg-amber-400/20 px-2.5 text-fluid-2xs font-semibold whitespace-nowrap text-amber-100 ring-1 ring-inset ring-amber-300/40 hover:bg-amber-400/30"
      >
        <span className="h-1.5 w-1.5 rounded-full bg-amber-300" aria-hidden />
        앱 연결 안 됨
      </button>
      {open ? (
        <div
          role="dialog"
          aria-label="휴대폰 앱 연결 방법"
          className="absolute right-0 top-10 z-50 w-[300px] max-w-[calc(100vw-24px)] rounded-xl border border-slate-200 bg-white p-3.5 text-left text-slate-800 shadow-xl"
        >
          <p className="text-fluid-sm font-bold text-slate-900">휴대폰 앱을 연결해 주세요</p>
          <p className="mt-1 text-fluid-xs text-slate-600">
            연결돼 있어야 CRM에서 누른 전화·문자가 휴대폰으로 가고, 받은 전화의 고객 정보가 CRM에 떠요.
          </p>
          <ol className="mt-2.5 space-y-1.5 text-fluid-xs text-slate-800">
            <li>1. 안드로이드 휴대폰에 「청소비서 마케터」 앱을 설치해요.</li>
            <li>2. 지금 CRM과 같은 아이디로 앱에 로그인해요.</li>
            <li>3. 앱 맨 위가 「● 연결됨」이면 끝이에요. 잠시 뒤 여기도 「앱 연결됨」으로 바뀌어요.</li>
          </ol>
          <p className="mt-2 text-fluid-2xs text-slate-500">마지막 연결: {appSeenLabel(status.lastSeenAt, now)}</p>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <a
              href="/telecrm-app"
              target="_blank"
              rel="noreferrer"
              className="inline-flex h-8 items-center rounded-lg bg-slate-900 px-3 text-fluid-xs font-semibold text-white"
            >
              앱 설치 안내
            </a>
            <button
              type="button"
              className="inline-flex h-8 items-center rounded-lg border border-slate-200 px-3 text-fluid-xs text-slate-700"
              onClick={() => void refresh()}
            >
              다시 확인
            </button>
            <button
              type="button"
              className="ml-auto text-fluid-2xs text-slate-500 underline"
              onClick={() => {
                try {
                  localStorage.setItem(SNOOZE_KEY, kstToday());
                } catch {
                  /* 기억 못 해도 지금은 닫는다 */
                }
                setSnoozed(true);
                setOpen(false);
              }}
            >
              오늘은 그만 보기
            </button>
          </div>
          <p className="mt-2 border-t border-slate-100 pt-2 text-fluid-2xs text-slate-500">
            아이폰을 쓰거나 앱이 필요 없는 직원은 관리자가 「CRM 설정 › 기본」에서 이 안내를 끌 수 있어요.
          </p>
        </div>
      ) : null}
    </div>
  );
}
