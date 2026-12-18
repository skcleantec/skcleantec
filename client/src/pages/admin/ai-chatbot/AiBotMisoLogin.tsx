import { useCallback, useEffect, useState } from 'react';
import { getToken } from '../../../stores/auth';
import { fetchAiBotMisoLogin, type AiBotMisoLogin } from '../../../api/aiChatbot';

/**
 * 미소 로그인이 풀렸을 때만 보이는 띠.
 * 미소는 본인 인증(통신사·주민번호 앞자리·이름 → 문자)이라 사람이 봇 컴퓨터의 미소 창에서 직접 로그인한다.
 * 로그인되면 봇이 알아서 이어 가고 띠도 내려간다.
 */
export function MisoLoginBar({ brandName, className = '' }: { brandName?: (id: string) => string; className?: string }) {
  const [s, setS] = useState<AiBotMisoLogin | null>(null);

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
    }, 10_000);
    return () => window.clearInterval(id);
  }, [load]);

  if (!s || s.stage !== 'out') return null;
  const brand = s.brandId && brandName ? brandName(s.brandId) : '';
  const since = s.at ? new Date(s.at).toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' }) : '';

  return (
    <section aria-label="미소 로그인" className={`flex shrink-0 flex-wrap items-center gap-x-2 gap-y-1 rounded-xl border border-amber-300 bg-amber-50 px-4 py-2.5 ${className}`}>
      <span className="text-fluid-sm font-bold text-amber-900">미소{brand ? `(${brand})` : ''} 로그인이 풀렸어요</span>
      <span className="text-fluid-xs text-amber-800">
        {since ? `${since}부터 · ` : ''}봇 컴퓨터의 미소 창에서 로그인해 주세요. 로그인되면 봇이 바로 이어서 해요.
      </span>
    </section>
  );
}
