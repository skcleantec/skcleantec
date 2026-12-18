import { useCallback, useEffect, useState } from 'react';
import { getToken } from '../../../stores/auth';
import { toast } from '../../../components/ui/Toast';
import { Button } from '../../../components/ui/Button';
import { fetchAiBotMisoLogin, postAiBotMisoLogin, type AiBotMisoLogin } from '../../../api/aiChatbot';
import { FIELD_INPUT } from './aiBotShared';

/**
 * 미소 로그인이 풀렸을 때만 보이는 띠.
 * 「인증번호 받기」 → 봇 컴퓨터가 저장한 전화번호를 미소 창에 넣고 「다음」 → 휴대폰 문자로 온 번호를 여기 넣으면 봇 컴퓨터가 미소 창에 넣는다.
 * 어느 컴퓨터·휴대폰에서 눌러도 된다(봇 컴퓨터에 가지 않아도 됨).
 */
export function MisoLoginBar({ brandName, className = '' }: { brandName?: (id: string) => string; className?: string }) {
  const [s, setS] = useState<AiBotMisoLogin | null>(null);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    const t = getToken();
    if (!t) return;
    void fetchAiBotMisoLogin(t)
      .then(setS)
      .catch(() => undefined);
  }, []);
  useEffect(() => {
    load();
    const id = window.setInterval(() => {
      if (document.visibilityState === 'visible') load();
    }, 4000);
    return () => window.clearInterval(id);
  }, [load]);

  if (!s || s.stage === 'ok') return null;

  const send = async (body: { action: 'want' } | { action: 'code'; code: string }) => {
    const t = getToken();
    if (!t) return;
    setBusy(true);
    try {
      await postAiBotMisoLogin(t, body);
      if (body.action === 'code') setCode('');
      load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : '보내지 못했어요.');
    } finally {
      setBusy(false);
    }
  };

  const waiting = s.stage === 'want' || s.stage === 'sending' || s.stage === 'code' || s.stage === 'checking';
  const askCode = s.stage === 'sent' || s.stage === 'code' || s.stage === 'checking' || (s.stage === 'fail' && /인증번호/.test(s.msg));
  const brand = s.brandId && brandName ? brandName(s.brandId) : '';

  return (
    <section aria-label="미소 로그인" className={`flex shrink-0 flex-col gap-2 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 ${className}`}>
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-fluid-sm font-bold text-amber-900">미소{brand ? `(${brand})` : ''} 로그인이 풀렸어요</span>
        <span className="text-fluid-xs text-amber-800">{s.msg}</span>
      </div>
      {!s.hasPhone ? (
        <p className="text-fluid-xs text-amber-900">미소 로그인 전화번호가 저장돼 있지 않아요. 수집 설정 → 브랜드별 계정 → 미소에서 넣어 주세요.</p>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" variant={askCode ? 'secondary' : 'primary'} disabled={busy || s.stage === 'want' || s.stage === 'sending'} onClick={() => void send({ action: 'want' })}>
            {askCode ? '인증번호 다시 받기' : '인증번호 받기'}
          </Button>
          <span className="text-fluid-2xs text-amber-800">{s.phone}로 문자가 가요</span>
          {askCode ? (
            <form
              className="flex items-center gap-2"
              autoComplete="off"
              onSubmit={(e) => {
                e.preventDefault();
                void send({ action: 'code', code });
              }}
            >
              <input
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 8))}
                inputMode="numeric"
                autoComplete="one-time-code"
                placeholder="문자로 온 인증번호"
                aria-label="인증번호"
                className={`${FIELD_INPUT} w-40`}
              />
              <Button size="sm" variant="primary" type="submit" disabled={busy || code.length < 4 || s.stage === 'checking'}>
                {s.stage === 'checking' || s.stage === 'code' ? '넣는 중…' : '로그인'}
              </Button>
            </form>
          ) : null}
          {waiting ? <span className="text-fluid-2xs text-amber-700">봇 컴퓨터가 처리하는 중이에요(몇 초 걸려요).</span> : null}
        </div>
      )}
    </section>
  );
}
