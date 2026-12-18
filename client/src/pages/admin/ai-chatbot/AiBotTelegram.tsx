import { useCallback, useEffect, useState } from 'react';
import { getToken } from '../../../stores/auth';
import { toast, confirmDialog } from '../../../components/ui/Toast';
import { Button } from '../../../components/ui/Button';
import { OnOffSwitch } from '../../../components/ui/OnOffSwitch';
import { fetchAiBotTelegram, getAiBotTelegramCode, setAiBotTelegramOn, testAiBotTelegram, unlinkAiBotTelegram, type AiBotTelegramStatus } from '../../../api/aiChatbot';
import { CARD, Chip } from './aiBotShared';

/**
 * 텔레그램 알림 — 브랜드마다 알림방을 연결한다.
 * 「연결 코드 받기」 → 나온 `/link 123456` 을 그 방에 보내면 끝(봇을 방에 먼저 초대).
 */
export function AiBotTelegram({ brands, canEdit }: { brands: { id: string; name: string }[]; canEdit: boolean }) {
  const [st, setSt] = useState<AiBotTelegramStatus | null>(null);
  const [codes, setCodes] = useState<Record<string, { code: string; until: number }>>({});
  const [busy, setBusy] = useState('');

  const load = useCallback(() => {
    const t = getToken();
    if (!t) return;
    void fetchAiBotTelegram(t)
      .then(setSt)
      .catch(() => undefined);
  }, []);
  useEffect(() => {
    load();
    // 방에서 /link 를 보내면 서버가 알려 준다 — 바로 「연결됨」으로 바뀐다
    window.addEventListener('cb-aibot-telegram', load);
    const id = window.setInterval(() => {
      if (Object.keys(codes).length) load();
    }, 5000);
    return () => {
      window.removeEventListener('cb-aibot-telegram', load);
      window.clearInterval(id);
    };
  }, [load, codes]);
  // 연결되면 그 브랜드 코드는 지운다
  useEffect(() => {
    if (!st) return;
    setCodes((p) => {
      const n = { ...p };
      let changed = false;
      for (const k of Object.keys(n))
        if (st.rooms[k] || n[k].until < Date.now()) {
          delete n[k];
          changed = true;
        }
      return changed ? n : p;
    });
  }, [st]);

  const run = async (key: string, fn: (t: string) => Promise<void>) => {
    const t = getToken();
    if (!t) return;
    setBusy(key);
    try {
      await fn(t);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : '하지 못했어요.');
    } finally {
      setBusy('');
    }
  };

  return (
    <section aria-label="텔레그램 알림" className={`${CARD} flex flex-col gap-3 px-5 py-4`}>
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="text-fluid-sm font-bold text-slate-900">텔레그램 알림</h2>
        {st?.bot ? <Chip tone="lock">@{st.bot}</Chip> : st && !st.token ? <Chip tone="warn">봇 열쇠 없음</Chip> : null}
        <span className="flex-1" />
        {st?.token ? (
          <OnOffSwitch
            checked={st.on}
            disabled={!canEdit || busy !== ''}
            label="텔레그램으로 보내기"
            onChange={(v) =>
              void run('power', async (t) => {
                setSt(await setAiBotTelegramOn(t, v));
                toast.success(v ? '텔레그램 알림을 켰어요.' : '텔레그램 알림을 껐어요. 연결한 방은 그대로예요.');
              })
            }
          />
        ) : null}
      </div>
      {st?.token && !st.on ? <p className="rounded-lg bg-amber-50 px-3 py-2 text-fluid-xs text-amber-900">지금은 텔레그램으로 알림을 보내지 않아요. 켜면 연결해 둔 방으로 다시 보내요. (이미 온 알림의 단추·답장은 그대로 쓸 수 있어요)</p> : null}
      <p className="text-fluid-xs leading-relaxed text-slate-500">
        봇이 답을 못 해 사람에게 넘긴 고객, 넘겼는데 15분 넘게 답이 안 나간 방, 봇이 멈춘 일(로그인 풀림 등)을 브랜드별 텔레그램 방으로 알려요. 알림 아래 단추로 초안을 보내거나 버리고, 알림에 답장으로 글을 쓰면 그 글이 고객에게 나가요.
      </p>
      {st && !st.token ? <p className="text-fluid-xs text-amber-800">서버에 텔레그램 봇 열쇠가 아직 없어요.</p> : null}
      <div className="flex flex-col gap-1.5">
        {brands.map((b) => {
          const room = st?.rooms[b.id];
          const code = codes[b.id];
          return (
            <div key={b.id} className="flex flex-col gap-2 rounded-xl bg-slate-50 px-3 py-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-fluid-sm font-bold text-slate-900">{b.name}</span>
                {room ? <Chip tone="on">연결됨{room.title ? ` · ${room.title}` : ''}</Chip> : <Chip tone="lock">연결 안 됨</Chip>}
                <span className="flex-1" />
                {canEdit && st?.token ? (
                  <>
                    {room ? (
                      <>
                        <Button
                          size="sm"
                          disabled={busy !== ''}
                          onClick={() =>
                            void run(`t${b.id}`, async (t) => {
                              const r = await testAiBotTelegram(t, b.id);
                              if (r.sent) toast.success('시험 알림을 보냈어요. 텔레그램 방을 확인해 주세요.');
                              else toast.error('보내지 못했어요. 봇이 그 방에서 나갔는지 확인해 주세요.');
                            })
                          }
                        >
                          시험 알림
                        </Button>
                        <Button
                          size="sm"
                          variant="quiet"
                          disabled={busy !== ''}
                          onClick={() =>
                            void (async () => {
                              if (!(await confirmDialog({ title: `${b.name} 알림방 연결을 끊을까요?`, body: '끊으면 이 브랜드 알림이 다른 연결된 방으로 가거나, 연결된 방이 없으면 가지 않아요.', confirmLabel: '끊기' }))) return;
                              await run(`u${b.id}`, async (t) => {
                                await unlinkAiBotTelegram(t, b.id);
                                load();
                              });
                            })()
                          }
                        >
                          끊기
                        </Button>
                      </>
                    ) : null}
                    <Button
                      size="sm"
                      variant={room ? 'quiet' : 'primary'}
                      disabled={busy !== ''}
                      onClick={() =>
                        void run(`c${b.id}`, async (t) => {
                          const r = await getAiBotTelegramCode(t, b.id);
                          setCodes((p) => ({ ...p, [b.id]: { code: r.code, until: Date.now() + r.expiresInSec * 1000 } }));
                        })
                      }
                    >
                      {room ? '다른 방으로 바꾸기' : '연결 코드 받기'}
                    </Button>
                  </>
                ) : null}
              </div>
              {code ? (
                <div className="flex flex-col gap-1 rounded-lg bg-white px-3 py-2 ring-1 ring-inset ring-slate-200">
                  <p className="text-fluid-xs text-slate-700">
                    {b.name} 알림을 받을 텔레그램 방에 {st?.bot ? `@${st.bot} 봇을 초대한 뒤 ` : '봇을 초대한 뒤 '}아래 글을 그대로 보내 주세요. 10분 안에 보내야 해요.
                  </p>
                  <div className="flex items-center gap-2">
                    <code className="select-all rounded-md bg-slate-100 px-2 py-1 font-mono text-fluid-sm font-bold text-slate-900">/link {code.code}</code>
                    <Button
                      size="sm"
                      onClick={() => {
                        void navigator.clipboard
                          ?.writeText(`/link ${code.code}`)
                          .then(() => toast.success('복사했어요.'))
                          .catch(() => toast.error('복사하지 못했어요. 글을 직접 골라 복사해 주세요.'));
                      }}
                    >
                      복사
                    </Button>
                    <span className="text-fluid-2xs text-slate-500">보내면 여기가 「연결됨」으로 바뀌어요.</span>
                  </div>
                </div>
              ) : null}
            </div>
          );
        })}
      </div>
    </section>
  );
}
