import { useCallback, useEffect, useState } from 'react';
import { getToken } from '../../../stores/auth';
import { toast, confirmDialog } from '../../../components/ui/Toast';
import { Button } from '../../../components/ui/Button';
import { OnOffSwitch } from '../../../components/ui/OnOffSwitch';
import { callAiBotHuman, type AiBotRunnerView } from '../../../api/aiChatbot';
import { botDeviceName, powerBotRunner, readBotRunner, setBotDeviceName, takeBotRunner } from './botSeat';
import type { AiBotRunner } from './useAiBotRunner';
import { AiBotAccounts } from './AiBotAccounts';
import { MisoLoginBar } from './AiBotMisoLogin';
import { CARD, Chip, FIELD_INPUT, type AiBotCtx } from './aiBotShared';
import { AiBotTelegram } from './AiBotTelegram';

const quietText = (sec: number | null) => (sec == null ? '아직 소식이 없어요' : sec < 90 ? '방금 전' : `${Math.round(sec / 60)}분 전`);

/** 수집 설정 — 어느 컴퓨터가 숨고·미소 창을 움직여 고객 글을 모을지, 봇을 켤지 끌지 */
export function AiBotCollect({ ctx, runner, brands }: { ctx: AiBotCtx; runner: AiBotRunner; brands: { id: string; name: string }[] }) {
  const { canEdit, brandName } = ctx;
  const [view, setView] = useState<AiBotRunnerView | null>(null);
  const [busy, setBusy] = useState(false);
  const [name, setName] = useState(botDeviceName());
  const savedName = botDeviceName();

  const load = useCallback(() => {
    const t = getToken();
    if (!t) return;
    void readBotRunner(t, ctx.brandId)
      .then(setView)
      .catch(() => undefined);
  }, [ctx.brandId]);
  useEffect(() => {
    load();
    const id = window.setInterval(load, 10_000);
    window.addEventListener('cb-aibot-runner', load);
    return () => {
      window.clearInterval(id);
      window.removeEventListener('cb-aibot-runner', load);
    };
  }, [load]);

  const act = async (fn: (t: string) => Promise<AiBotRunnerView>, done: string) => {
    const t = getToken();
    if (!t) return;
    setBusy(true);
    try {
      setView(await fn(t));
      toast.success(done);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : '바꾸지 못했어요.');
    } finally {
      setBusy(false);
    }
  };
  const take = async () => {
    const from = view?.runner?.name;
    if (from && !(await confirmDialog({ title: '이 컴퓨터에서 수집할까요?', body: `지금은 「${from}」에서 수집하고 있어요. 바꾸면 그 컴퓨터는 보기만 하고, 이 컴퓨터(${savedName})가 숨고·미소 창을 움직여 고객 글을 모아요.`, confirmLabel: '이 컴퓨터로 바꾸기' }))) return;
    await act(takeBotRunner, '이제 이 컴퓨터에서 수집해요.');
  };
  const saveName = async () => {
    const v = name.trim();
    if (!v) return;
    setBotDeviceName(v);
    // 이 컴퓨터가 수집하는 컴퓨터면 서버에 적힌 이름도 같이 바꾼다
    if (view?.mine) await act(takeBotRunner, '이 컴퓨터 이름을 바꿨어요.');
    else toast.success('이 컴퓨터 이름을 바꿨어요.');
  };

  const r = view?.runner ?? null;
  const on = Boolean(r?.on);
  const quiet = r && !view?.mine && on && (r.quietSec == null || r.quietSec > 180);
  return (
    <div className="flex max-w-[760px] flex-col gap-4">
      <MisoLoginBar brandName={(id) => brands.find((b) => b.id === id)?.name ?? ''} />
      <p className="text-fluid-xs text-slate-500">숨고·미소 창을 움직여 고객 글을 모으는 일은 컴퓨터 한 대만 해요. 어느 컴퓨터가 할지와 봇을 켤지 끌지를 여기서 정해요. 다른 컴퓨터는 관제를 열어도 보기만 해요.</p>

      <section aria-label="봇 켜기" className={`${CARD} flex flex-col gap-3 px-5 py-4`}>
        <div className="flex items-center gap-2">
          <h2 className="text-fluid-sm font-bold text-slate-900">봇 켜기</h2>
          <Chip tone={on ? 'on' : 'lock'}>{on ? '켜짐' : '꺼짐'}</Chip>
          <span className="flex-1" />
          <OnOffSwitch checked={on} disabled={!canEdit || busy || !r} onChange={(v) => void act((t) => powerBotRunner(t, v), v ? '봇을 켰어요.' : '봇을 껐어요.')} />
        </div>
        <p className="text-fluid-xs leading-relaxed text-slate-700">
          {on ? '수집하는 컴퓨터가 고객 글을 모으고, 보내기로 한 글을 보내요.' : '꺼 두면 수집하는 컴퓨터도 쉬어요. 고객 글이 관제로 올라오지 않고, 보내기로 한 글도 나가지 않아요.'} 어느 컴퓨터에서 눌러도 수집하는 컴퓨터가 20초 안에 따라요.
        </p>
        {!r ? <p className="text-fluid-xs text-amber-800">아직 수집하는 컴퓨터를 정하지 않았어요. 아래에서 먼저 정해 주세요.</p> : null}
      </section>

      <section aria-label="수집하는 컴퓨터" className={`${CARD} flex flex-col gap-3 px-5 py-4`}>
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-fluid-sm font-bold text-slate-900">수집하는 컴퓨터</h2>
          {r ? <Chip tone={view?.mine ? 'on' : 'info'}>{view?.mine ? '이 컴퓨터' : '다른 컴퓨터'}</Chip> : <Chip tone="warn">정해지지 않음</Chip>}
        </div>
        {r ? (
          <dl className="grid grid-cols-[96px_minmax(0,1fr)] gap-x-3 gap-y-1.5 text-fluid-sm">
            <dt className="text-fluid-xs text-slate-500">컴퓨터</dt>
            <dd className="font-bold text-slate-900">{r.name}</dd>
            <dt className="text-fluid-xs text-slate-500">마지막 소식</dt>
            <dd className={quiet ? 'text-rose-700' : 'text-slate-900'}>
              {view?.mine ? '지금 이 컴퓨터예요' : quietText(r.quietSec)}
              {quiet ? ' — 그 컴퓨터의 청소비서 화면(AI 상담봇)이 열려 있는지 확인해 주세요' : ''}
            </dd>
            {view?.mine ? (
              <>
                <dt className="text-fluid-xs text-slate-500">맡은 브랜드</dt>
                <dd className="text-slate-900">{brandName} <span className="text-fluid-xs text-slate-500">— 위쪽에서 고른 브랜드를 모아요</span></dd>
                <dt className="text-fluid-xs text-slate-500">지금 하는 일</dt>
                <dd className="text-slate-700">
                  {on ? runner.runLog || '시작하는 중…' : '쉬는 중'}
                  {on && runner.misoLog ? <span className="block">{runner.misoLog}</span> : null}
                </dd>
              </>
            ) : null}
          </dl>
        ) : null}
        {!view?.mine ? (
          <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3">
            <span className="text-fluid-xs text-slate-700">이 컴퓨터({savedName})로 바꾸려면</span>
            <span className="flex-1" />
            <Button variant="primary" disabled={!canEdit || busy} onClick={() => void take()}>
              이 컴퓨터에서 수집하기
            </Button>
          </div>
        ) : (
          <p className="border-t border-slate-100 pt-3 text-fluid-xs leading-relaxed text-slate-500">이 화면(청소비서 AI 상담봇)을 닫으면 수집이 멈춰요. 다른 컴퓨터로 옮기려면 그 컴퓨터에서 이 메뉴를 열고 「이 컴퓨터에서 수집하기」를 눌러요.</p>
        )}
      </section>

      <section aria-label="브랜드별 숨고 수집" className={`${CARD} flex flex-col gap-3 px-5 py-4`}>
        <h2 className="text-fluid-sm font-bold text-slate-900">브랜드별 숨고 수집</h2>
        <p className="text-fluid-xs leading-relaxed text-slate-600">
          숨고 창 하나에는 숨고 계정이 하나만 로그인돼요. 브랜드마다 숨고 계정이 다르면, 같은 맥에 크롬 프로필을 하나 더 만들어 그 브랜드를 맡겨요. 그 프로필에서 이 메뉴를 열고 위쪽에서 그 브랜드를 고른 뒤 「이 프로필로」를 누르면 돼요. 따로 맡기지 않은 브랜드와 미소는 위의 수집하는 컴퓨터({view?.base?.name ?? r?.name ?? '—'})가 모아요.
        </p>
        <ul className="flex flex-col divide-y divide-slate-100">
          {brands.map((b) => {
            const own = view?.brands?.find((x) => x.brandId === b.id) ?? null;
            const here = ctx.brandId === b.id;
            const mineHere = own ? own.mine : Boolean(view?.base?.mine);
            const q = own ? own.quietSec : (view?.base?.quietSec ?? null);
            const stale = !mineHere && on && (q == null || q > 180);
            return (
              <li key={b.id} className="flex flex-wrap items-center gap-x-3 gap-y-1.5 py-2.5">
                <span className="w-24 shrink-0 text-fluid-sm font-bold text-slate-900">{b.name}</span>
                <span className="min-w-0 flex-1 text-fluid-xs text-slate-700">
                  {own ? <b className="text-slate-900">{own.name}</b> : <span>기본 컴퓨터({view?.base?.name ?? '—'})</span>}
                  {mineHere ? <span className="ml-1.5 font-bold text-emerald-700">· 이 컴퓨터(프로필)</span> : <span className={`ml-1.5 ${stale ? 'text-rose-700' : 'text-slate-500'}`}>· {quietText(q)}</span>}
                </span>
                {canEdit && here && !mineHere ? (
                  <Button
                    size="sm"
                    variant="primary"
                    disabled={busy}
                    onClick={() =>
                      void (async () => {
                        if (!(await confirmDialog({ title: `${b.name} 숨고를 이 프로필에서 모을까요?`, body: `이 크롬 프로필(${savedName})의 숨고 창에서 ${b.name} 계정으로 로그인해 고객 글을 모아요. 다른 브랜드와 미소는 지금처럼 다른 컴퓨터가 모아요.`, confirmLabel: '이 프로필로' }))) return;
                        await act((t) => takeBotRunner(t, b.id), `이제 이 프로필에서 ${b.name} 숨고를 모아요.`);
                      })()
                    }
                  >
                    이 프로필로
                  </Button>
                ) : null}
                {canEdit && own ? (
                  <Button size="sm" variant="quiet" disabled={busy} onClick={() => void act((t) => takeBotRunner(t, b.id, true), `${b.name} 숨고는 다시 기본 컴퓨터가 모아요.`)}>
                    기본으로 되돌리기
                  </Button>
                ) : null}
                {!here && canEdit && !own ? <span className="text-fluid-2xs text-slate-400">위쪽에서 이 브랜드를 고르면 맡길 수 있어요</span> : null}
              </li>
            );
          })}
        </ul>
      </section>

      <AiBotAccounts brands={brands} canEdit={canEdit} />

      <AiBotTelegram brands={brands} canEdit={canEdit} />

      <section aria-label="호출 시험" className={`${CARD} flex flex-wrap items-center gap-3 px-5 py-4`}>
        <div className="min-w-0 flex-1">
          <h2 className="text-fluid-sm font-bold text-slate-900">호출 시험</h2>
          <p className="text-fluid-xs text-slate-500">봇이 멈췄을 때(로그인 풀림 등) 오는 알림이 잘 오는지 나에게만 한 번 보내 봐요.</p>
        </div>
        <Button
          disabled={busy}
          onClick={() => {
            const t = getToken();
            if (!t) return;
            void callAiBotHuman(t, { channel: 'soomgo', reason: 'login', brandName, test: true })
              .then((r) => toast.success(r.sent ? '시험 호출을 보냈어요.' : '보낼 곳이 없어요.'))
              .catch((e) => toast.error(e instanceof Error ? e.message : '호출을 보내지 못했어요.'));
          }}
        >
          시험 호출 보내기
        </Button>
      </section>

      <section aria-label="이 컴퓨터 이름" className={`${CARD} flex flex-col gap-2 px-5 py-4`}>
        <h2 className="text-fluid-sm font-bold text-slate-900">이 컴퓨터 이름</h2>
        <p className="text-fluid-xs text-slate-500">다른 컴퓨터에서 볼 때 헷갈리지 않게 알아보기 쉬운 이름을 붙여요.</p>
        <div className="flex flex-wrap items-center gap-2">
          <input type="text" aria-label="이 컴퓨터 이름" maxLength={30} value={name} onChange={(e) => setName(e.target.value)} placeholder="예: 맥미니 (봇 전용)" className={`${FIELD_INPUT} min-w-0 flex-1`} />
          <Button disabled={busy || !name.trim() || name.trim() === savedName} onClick={() => void saveName()}>
            이름 저장
          </Button>
        </div>
      </section>
    </div>
  );
}
