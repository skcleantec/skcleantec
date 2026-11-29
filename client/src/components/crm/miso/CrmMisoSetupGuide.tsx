import { useEffect, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import type { MisoBridgeStatus } from '@shared/misoBridge';
import { autoSetupItems, MISO_SETUP_STEPS, type MisoSetupStep } from './misoSetupSteps';

const IMG = '/images/miso-setup';

type Mark = { left: number; top: number; width: number; height: number; label: string; tone?: 'red' | 'amber'; labelSide?: 'right' | 'left' | 'below' };

/** 그림 위에 「누를 곳」을 빨간 네모로 표시한다(위치는 그림 크기 기준 %) */
function Shot({ src, alt, marks = [], caption, phone }: { src: string; alt: string; marks?: Mark[]; caption?: string; phone?: boolean }) {
  return (
    <figure className="min-w-0">
      <div className={`relative overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm ${phone ? 'mx-auto max-w-[190px]' : ''}`}>
        <img src={src} alt={alt} className="block h-auto w-full" loading="lazy" />
        {marks.map((m) => {
          const color = m.tone === 'amber' ? 'border-amber-500' : 'border-red-500';
          const bg = m.tone === 'amber' ? 'bg-amber-500' : 'bg-red-500';
          const side =
            m.labelSide === 'left'
              ? 'right-full mr-1.5 top-1/2 -translate-y-1/2'
              : m.labelSide === 'below'
                ? 'top-full mt-1 left-1/2 -translate-x-1/2'
                : 'left-full ml-1.5 top-1/2 -translate-y-1/2';
          return (
            <span
              key={m.label}
              className={`pointer-events-none absolute rounded-lg border-[3px] ${color}`}
              style={{ left: `${m.left}%`, top: `${m.top}%`, width: `${m.width}%`, height: `${m.height}%` }}
            >
              <span className={`absolute whitespace-nowrap rounded-full px-1.5 py-0.5 text-[10.5px] font-extrabold text-white ${bg} ${side}`}>
                {m.label}
              </span>
            </span>
          );
        })}
      </div>
      {caption ? <figcaption className="mt-1 text-center text-[11px] text-slate-500">{caption}</figcaption> : null}
    </figure>
  );
}

const SHOT = {
  smartscreen: (
    <Shot
      src={`${IMG}/smartscreen.webp`}
      alt="Windows의 PC 보호 창 예시"
      caption="그림 예시 · 「추가 정보」 → 「실행」"
      marks={[
        { left: 7, top: 39, width: 15, height: 9.5, label: '① 추가 정보', labelSide: 'right' },
        { left: 59.5, top: 72.5, width: 13, height: 15.5, label: '② 실행', labelSide: 'left' },
      ]}
    />
  ),
  ldInstaller: (
    <Shot
      src={`${IMG}/ld-installer.webp`}
      alt="LD플레이어 설치 창 예시"
      caption="그림 예시 · 체크를 풀고 「설치」"
      marks={[
        { left: 30.5, top: 61, width: 39, height: 18, label: '② 설치', labelSide: 'right' },
        { left: 5.5, top: 84.5, width: 28.5, height: 8.5, label: '① 체크 풀기', tone: 'amber', labelSide: 'right' },
      ]}
    />
  ),
  google: (
    <Shot
      phone
      src={`${IMG}/google.webp`}
      alt="구글 로그인 화면 예시"
      caption="① 개인 Gmail로 로그인"
      marks={[{ left: 28, top: 37.5, width: 44, height: 8.5, label: 'Gmail', labelSide: 'below' }]}
    />
  ),
  store: (
    <Shot
      phone
      src={`${IMG}/store.webp`}
      alt="앱 스토어 미소 화면 예시"
      caption="② 미소 「설치」"
      marks={[{ left: 27, top: 35, width: 46, height: 9, label: '설치', labelSide: 'below' }]}
    />
  ),
  login: (
    <Shot
      phone
      src={`${IMG}/login.webp`}
      alt="미소 파트너 로그인 화면 예시"
      caption="③ 파트너 계정으로 로그인"
      marks={[{ left: 22, top: 41.5, width: 56, height: 37, label: '본인 인증', labelSide: 'below' }]}
    />
  ),
};

function WhoChip({ who, label }: { who: 'me' | 'auto'; label: string }) {
  return (
    <span
      className={`inline-flex rounded-full px-1.5 py-px text-[10.5px] font-bold ${
        who === 'me' ? 'bg-amber-100 text-amber-800' : 'bg-sky-100 text-sky-800'
      }`}
    >
      {label}
    </span>
  );
}

function Stepper({ current }: { current: MisoSetupStep }) {
  return (
    <ol className="grid grid-cols-5 gap-0 px-4 pb-1 pt-3">
      {MISO_SETUP_STEPS.map((s, i) => {
        const done = s.step < current;
        const now = s.step === current;
        return (
          <li key={s.step} className="relative min-w-0 pr-2">
            {i < MISO_SETUP_STEPS.length - 1 ? (
              <span className={`absolute left-7 right-1 top-[12px] h-0.5 ${done ? 'bg-violet-600' : 'bg-slate-200'}`} aria-hidden />
            ) : null}
            <span
              className={`relative z-[1] flex h-[26px] w-[26px] items-center justify-center rounded-full border-2 text-[12px] font-extrabold ${
                done
                  ? 'border-violet-600 bg-violet-600 text-white'
                  : now
                    ? 'border-violet-600 bg-white text-violet-700 ring-4 ring-violet-100'
                    : 'border-slate-300 bg-white text-slate-400'
              }`}
              aria-current={now ? 'step' : undefined}
            >
              {done ? '✓' : s.step}
            </span>
            <b className={`mt-1.5 block truncate text-[12.5px] ${now ? 'text-violet-800' : done ? 'text-slate-800' : 'text-slate-500'}`}>
              {s.title}
            </b>
            <span className="mt-0.5 inline-block">
              <WhoChip who={s.who} label={s.whoLabel} />
            </span>
          </li>
        );
      })}
    </ol>
  );
}

const primaryBtn =
  'inline-flex h-9 items-center rounded-lg bg-violet-600 px-4 text-[13px] font-bold text-white hover:bg-violet-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400 focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50';
const lineBtn =
  'inline-flex h-9 items-center rounded-lg border border-violet-200 bg-white px-3 text-[13px] font-semibold text-violet-800 hover:bg-violet-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400 focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50';

function Hint({ children }: { children: ReactNode }) {
  return <div className="mt-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[12px] leading-relaxed text-amber-900">{children}</div>;
}

export type MisoSetupActions = {
  downloadUrl?: string | null;
  onRefresh: () => void;
  onInstallLd?: () => void;
  onRunSetup?: () => void;
  onStartPhone?: () => void;
  onOpenInstall?: () => void;
  onOpenMisoApp?: () => void;
  onShowPhone?: () => void;
};

function StepBody({ step, status, a }: { step: MisoSetupStep; status: MisoBridgeStatus | null; a: MisoSetupActions }) {
  if (step === 1) {
    return (
      <>
        <div>
          <h3 className="text-[16px] font-extrabold text-slate-900">1. 연동 프로그램 설치</h3>
          <p className="mt-1 text-[13px] text-slate-600">이 PC와 텔레CRM을 이어 주는 프로그램입니다. 한 번만 설치하면 됩니다.</p>
          <ol className="mt-2.5 list-decimal space-y-1 pl-5 text-[13px] leading-relaxed text-slate-800">
            <li>
              <b>「설치 파일 받기」</b>를 누르고, 받은 파일을 엽니다.
            </li>
            <li>
              「Windows의 PC 보호」가 뜨면 <b>「추가 정보」 → 「실행」</b>을 누릅니다.
            </li>
            <li>
              설치가 끝나면 작업 표시줄 오른쪽 아래에 <b>청소비서 미소 연동</b> 아이콘이 생기고, 이 화면이 2단계로 넘어갑니다.
            </li>
          </ol>
          <div className="mt-3.5 flex flex-wrap items-center gap-2">
            {a.downloadUrl ? (
              <a href={a.downloadUrl} target="_blank" rel="noopener noreferrer" className={primaryBtn}>
                설치 파일 받기
              </a>
            ) : null}
            <button type="button" className={lineBtn} onClick={() => a.onRefresh()}>
              다시 확인
            </button>
          </div>
        </div>
        {SHOT.smartscreen}
      </>
    );
  }

  if (step === 2) {
    const ins = status?.install;
    const phase = ins?.phase ?? 'idle';
    const pct = typeof ins?.percent === 'number' ? Math.max(0, Math.min(100, Math.round(ins.percent))) : null;
    const working = phase === 'downloading' || phase === 'installer_open';
    return (
      <>
        <div>
          <h3 className="text-[16px] font-extrabold text-slate-900">2. LD플레이어 설치</h3>
          <p className="mt-1 text-[13px] text-slate-600">미소 앱을 띄울 PC용 휴대폰 프로그램입니다. 무료이고, 설치 파일은 공식 사이트에서 받습니다.</p>
          <ol className="mt-2.5 list-decimal space-y-1 pl-5 text-[13px] leading-relaxed text-slate-800">
            <li>
              <b>「LD플레이어 설치 시작」</b>을 누릅니다. 설치 파일을 자동으로 받아 설치 창을 엽니다.
            </li>
            <li>
              설치 창에서 <b>「설치」</b>를 누릅니다. (2~5분)
            </li>
            <li>끝나면 이 화면이 저절로 3단계로 넘어갑니다.</li>
          </ol>
          <Hint>
            설치 창 아래에 <b>다른 프로그램을 함께 설치</b>하는 체크가 있으면 체크를 풀고 진행하세요.
            <br />
            「이 앱이 디바이스를 변경할 수 있도록 허용하시겠어요?」가 뜨면 <b>「예」</b>를 누릅니다.
          </Hint>
          <div className="mt-3.5 flex flex-wrap items-center gap-2">
            <button type="button" className={primaryBtn} onClick={() => a.onInstallLd?.()} disabled={working || !a.onInstallLd}>
              {phase === 'downloading' ? '설치 파일 받는 중…' : phase === 'installer_open' ? '설치 창이 열려 있어요' : 'LD플레이어 설치 시작'}
            </button>
            <button type="button" className={lineBtn} onClick={() => a.onRefresh()}>
              다시 확인
            </button>
            <span className="text-[12px] text-slate-500">이미 깔려 있으면 「다시 확인」</span>
          </div>
          {phase === 'downloading' ? (
            <div className="mt-3 max-w-[360px]">
              <div className="flex justify-between text-[11.5px] text-slate-600">
                <span>설치 파일 받는 중…</span>
                {pct != null ? <span className="tabular-nums">{pct}%</span> : null}
              </div>
              <div className="mt-1 h-2 overflow-hidden rounded-full bg-slate-200">
                <i className="block h-full bg-violet-600 transition-[width]" style={{ width: `${pct ?? 15}%` }} />
              </div>
            </div>
          ) : phase === 'installer_open' ? (
            <p className="mt-3 text-[12.5px] font-semibold text-violet-800">설치 창에서 「설치」를 눌러 주세요. 끝나면 저절로 넘어갑니다.</p>
          ) : phase === 'failed' ? (
            <p className="mt-3 text-[12.5px] font-semibold text-red-600" role="alert">
              {ins?.message || 'LD플레이어 설치를 끝내지 못했습니다. 「LD플레이어 설치 시작」을 다시 눌러 주세요.'}
            </p>
          ) : null}
        </div>
        {SHOT.ldInstaller}
      </>
    );
  }

  if (step === 3) {
    const items = autoSetupItems(status);
    const off = status?.setupStage === 'ldplayer_off' || status?.setupStage === 'emulator_off';
    const failed = items.some((x) => x.state === 'failed');
    return (
      <div className="md:col-span-2">
        <h3 className="flex items-center gap-2 text-[16px] font-extrabold text-slate-900">
          3. 자동 설정 <WhoChip who="auto" label="자동" />
        </h3>
        <p className="mt-1 text-[13px] text-slate-600">
          {off ? 'LD플레이어가 꺼져 있습니다. 「LD플레이어 켜기」를 누르면 나머지는 프로그램이 합니다.' : '마케터는 기다리기만 하면 됩니다. 하나씩 ✓가 켜집니다.'}
        </p>
        <ul className="mt-2.5 space-y-1.5 text-[13px]">
          {items.map((x) => (
            <li key={x.key} className={`flex items-center gap-2 ${x.state === 'todo' ? 'text-slate-400' : 'text-slate-800'}`}>
              {x.state === 'done' ? (
                <b className="w-4 text-violet-600">✓</b>
              ) : x.state === 'doing' ? (
                <span className="inline-block h-3.5 w-3.5 animate-spin rounded-full border-2 border-violet-600 border-t-transparent" aria-hidden />
              ) : x.state === 'failed' ? (
                <b className="w-4 text-red-600">!</b>
              ) : (
                <span className="inline-block h-3.5 w-3.5 rounded-full border-2 border-slate-300" aria-hidden />
              )}
              {x.label}
            </li>
          ))}
        </ul>
        {!off ? <p className="mt-2 text-[12px] text-slate-500">LD플레이어 창이 뜨면 건드리지 말고 기다려 주세요.</p> : null}
        <div className="mt-3.5 flex flex-wrap items-center gap-2">
          {off && a.onStartPhone ? (
            <button type="button" className={primaryBtn} onClick={() => a.onStartPhone?.()}>
              LD플레이어 켜기
            </button>
          ) : null}
          {failed && a.onRunSetup ? (
            <button type="button" className={primaryBtn} onClick={() => a.onRunSetup?.()}>
              자동 설정 다시 하기
            </button>
          ) : null}
          <button type="button" className={lineBtn} onClick={() => a.onRefresh()}>
            다시 확인
          </button>
        </div>
      </div>
    );
  }

  // 4단계
  const loggedOut = status?.setupStage === 'miso_logged_out';
  return (
    <>
      <div>
        <h3 className="text-[16px] font-extrabold text-slate-900">4. 미소 설치·로그인</h3>
        <ol className="mt-2.5 list-decimal space-y-1 pl-5 text-[13px] leading-relaxed text-slate-800">
          <li className={loggedOut ? 'text-slate-400 line-through' : ''}>
            <b>「미소 설치 화면 열기」</b>를 누르면 LD플레이어에 Play 스토어가 열립니다.
          </li>
          <li className={loggedOut ? 'text-slate-400 line-through' : ''}>
            처음이면 <b>본인 개인 Gmail</b>로 로그인합니다.
          </li>
          <li className={loggedOut ? 'text-slate-400 line-through' : ''}>
            미소 화면에서 <b>「설치」</b>를 누릅니다.
          </li>
          <li>
            미소를 열고 <b>파트너 계정으로 로그인</b>합니다(휴대폰 본인 인증).
          </li>
        </ol>
        <Hint>회사(관리) 구글 계정은 「화면 잠금을 설정하세요」 제한이 걸릴 수 있습니다. 본인 개인 Gmail을 쓰세요.</Hint>
        <div className="mt-3.5 flex flex-wrap items-center gap-2">
          {loggedOut ? (
            <button type="button" className={primaryBtn} onClick={() => a.onOpenMisoApp?.()} disabled={!a.onOpenMisoApp}>
              미소 앱 열기
            </button>
          ) : (
            <button type="button" className={primaryBtn} onClick={() => a.onOpenInstall?.()} disabled={!a.onOpenInstall}>
              미소 설치 화면 열기
            </button>
          )}
          {a.onShowPhone ? (
            <button type="button" className={lineBtn} onClick={() => a.onShowPhone?.()}>
              LD플레이어 화면
            </button>
          ) : null}
          <button type="button" className={lineBtn} onClick={() => a.onRefresh()}>
            다시 확인
          </button>
        </div>
      </div>
      <div className="grid grid-cols-3 items-start gap-2">
        {SHOT.google}
        {SHOT.store}
        {SHOT.login}
      </div>
    </>
  );
}

/** 미소 바 아래에 펼쳐지는 처음 설정 안내(1~4단계) */
export function CrmMisoSetupPanel({ step, status, actions }: { step: MisoSetupStep; status: MisoBridgeStatus | null; actions: MisoSetupActions }) {
  if (step >= 5) return null;
  return (
    <div className="border-t border-violet-100 bg-white">
      <Stepper current={step} />
      <div className="mx-4 mb-4 mt-2 grid gap-5 rounded-xl border border-violet-100 bg-violet-50/40 px-4 py-4 md:grid-cols-[1fr_420px]">
        <StepBody step={step} status={status} a={actions} />
      </div>
    </div>
  );
}

/** 「전체 안내 보기」 — 5단계를 한 번에(신입 교육용) */
export function CrmMisoSetupGuideModal({ onClose, current }: { onClose: () => void; current: MisoSetupStep }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const rows: { step: MisoSetupStep; text: ReactNode; shot?: ReactNode }[] = [
    { step: 1, text: <>「설치 파일 받기」 → 받은 파일 열기 → 「Windows의 PC 보호」가 뜨면 「추가 정보」 → 「실행」</>, shot: SHOT.smartscreen },
    { step: 2, text: <>미소 바 「LD플레이어 설치 시작」 → 설치 창에서 함께 설치 체크를 풀고 「설치」</>, shot: SHOT.ldInstaller },
    { step: 3, text: <>창 크기(900×1600)·연동 연결·켜기·한국어 확인을 프로그램이 합니다. LD플레이어 창을 건드리지 말고 기다립니다.</> },
    {
      step: 4,
      text: <>「미소 설치 화면 열기」 → 개인 Gmail 로그인 → 미소 「설치」 → 미소를 열고 파트너 계정 로그인(본인 인증)</>,
      shot: (
        <div className="grid grid-cols-3 gap-2">
          {SHOT.google}
          {SHOT.store}
          {SHOT.login}
        </div>
      ),
    },
    { step: 5, text: <>텔레CRM 미소 바 「채팅 목록 열기」 → 대화를 누르면 접수 칸에 정보가 들어옵니다. 저장은 평소처럼.</> },
  ];

  return createPortal(
    <div
      className="fixed inset-0 z-[1200] flex items-center justify-center bg-slate-900/50 p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div role="dialog" aria-modal="true" aria-labelledby="miso-setup-guide-title" className="flex max-h-[90vh] w-full max-w-[860px] flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
        <div className="flex items-center gap-3 border-b border-slate-100 px-5 py-3.5">
          <h2 id="miso-setup-guide-title" className="text-[16px] font-extrabold text-slate-900">
            미소 연동 처음 설정 순서
          </h2>
          <span className="text-[12px] text-slate-500">약 15분 · 노란 표시는 직접 하실 일</span>
          <button
            type="button"
            onClick={onClose}
            className="ml-auto rounded-lg border border-slate-200 px-2.5 py-1 text-[12px] text-slate-600 hover:bg-slate-50"
          >
            닫기
          </button>
        </div>
        <ol className="overflow-y-auto">
          {rows.map((r) => {
            const meta = MISO_SETUP_STEPS[r.step - 1];
            const done = r.step < current;
            return (
              <li key={r.step} className="grid gap-4 border-b border-slate-100 px-5 py-4 md:grid-cols-[1fr_380px]">
                <div className="flex gap-3">
                  <span
                    className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[12.5px] font-extrabold ${
                      done ? 'bg-violet-600 text-white' : r.step === current ? 'border-2 border-violet-600 text-violet-700' : 'bg-slate-100 text-slate-500'
                    }`}
                  >
                    {done ? '✓' : r.step}
                  </span>
                  <div className="min-w-0">
                    <p className="flex flex-wrap items-center gap-1.5 text-[14px] font-bold text-slate-900">
                      {meta.title} <WhoChip who={meta.who} label={meta.whoLabel} />
                      {r.step === current ? <span className="text-[11.5px] font-semibold text-violet-700">← 지금 단계</span> : null}
                    </p>
                    <p className="mt-1 break-keep text-[13px] leading-relaxed text-slate-700">{r.text}</p>
                  </div>
                </div>
                {r.shot ? <div className="min-w-0">{r.shot}</div> : <div className="hidden md:block" />}
              </li>
            );
          })}
        </ol>
      </div>
    </div>,
    document.body,
  );
}
