import { useEffect, useMemo, useState } from 'react';
import { getToken } from '../../../stores/auth';
import { Button } from '../../../components/ui/Button';
import { SegmentedControl } from '../../../components/ui/SegmentedControl';
import type { SoomgoMessagePresetDto, SoomgoMessageStep } from '@shared/soomgoMessagePresets';
import { applyPlaceholdersToSoomgoSteps } from '@shared/telecrmSoomgoFollowupAuto';
import { fetchTelecrmSoomgoMessagePresets } from '../../../api/telecrmSoomgoMessagePresets';
import { Modal } from './AiChatbotKnowledge';

/**
 * 내 문구 — CRM 숨고 문구(글·사진 묶음)를 골라 이 고객에게 쓴다.
 * 글만 있는 문구는 입력칸에 넣어 고쳐 보낼 수 있고, 「바로 보내기」는 글·사진을 순서대로 숨고로 보낸다.
 */
export function PhraseModal({
  customerName,
  busy,
  onClose,
  onFill,
  onSend,
}: {
  customerName: string;
  busy: boolean;
  onClose: () => void;
  onFill: (text: string) => void;
  onSend: (steps: SoomgoMessageStep[], label: string) => Promise<void>;
}) {
  const [scope, setScope] = useState<'personal' | 'shared'>('personal');
  const [items, setItems] = useState<SoomgoMessagePresetDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [q, setQ] = useState('');

  useEffect(() => {
    const t = getToken();
    if (!t) return;
    let alive = true;
    setLoading(true);
    setError('');
    fetchTelecrmSoomgoMessagePresets(t, { scope })
      .then((r) => {
        if (alive) setItems(r.presets.filter((p) => p.isActive && p.steps.length > 0 && !p.triggerKind));
      })
      .catch((e: unknown) => {
        if (alive) setError(e instanceof Error ? e.message : '문구를 불러오지 못했어요.');
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [scope]);

  const name = customerName && customerName !== '고객' ? customerName : '';
  const shown = useMemo(() => {
    const k = q.trim();
    const rows = [...items].sort((a, b) => a.sortOrder - b.sortOrder);
    return k ? rows.filter((p) => p.label.includes(k) || p.steps.some((s) => s.type === 'text' && s.text.includes(k))) : rows;
  }, [items, q]);

  return (
    <Modal title="내 문구" onClose={onClose}>
      <div className="flex flex-col gap-3 py-1">
        <div className="flex flex-wrap items-center gap-2">
          <SegmentedControl
            ariaLabel="문구 종류"
            value={scope}
            onChange={(v) => setScope(v as 'personal' | 'shared')}
            options={[
              { value: 'personal', label: '내 문구' },
              { value: 'shared', label: '함께 쓰는 문구' },
            ]}
          />
          <input type="search" aria-label="문구 찾기" value={q} onChange={(e) => setQ(e.target.value)} placeholder="문구 찾기" className="h-9 min-w-0 flex-1 rounded-lg bg-field px-3 text-fluid-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-300" />
        </div>
        <p className="text-fluid-2xs text-slate-500">문구는 CRM 설정의 숨고 문구에서 만들고 고쳐요. 「바로 보내기」는 글과 사진을 순서대로 이 고객 숨고 채팅방에 보내요.</p>
        {error ? (
          <p role="alert" className="rounded-xl bg-rose-50 px-3 py-2 text-fluid-xs text-rose-700">
            {error}
          </p>
        ) : loading ? (
          <p className="py-8 text-center text-fluid-sm text-slate-400">불러오는 중…</p>
        ) : shown.length === 0 ? (
          <p className="rounded-xl bg-slate-50 px-4 py-8 text-center text-fluid-xs text-slate-500">{q.trim() ? '찾는 문구가 없어요.' : '아직 문구가 없어요.'}</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {shown.map((p) => {
              const steps = applyPlaceholdersToSoomgoSteps(p.steps, { customerName: name, nickname: name });
              const texts = steps.filter((s): s is Extract<SoomgoMessageStep, { type: 'text' }> => s.type === 'text');
              const urls = steps.flatMap((s) => (s.type === 'images' ? s.urls : []));
              return (
                <li key={p.id} className="flex flex-col gap-2 rounded-xl bg-slate-50 px-4 py-3 sm:flex-row sm:items-start">
                  <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                    <span className="text-fluid-sm font-bold text-slate-900">{p.label}</span>
                    {texts[0] ? <span className="line-clamp-3 whitespace-pre-wrap text-fluid-xs leading-relaxed text-slate-700">{texts[0].text}</span> : null}
                    <div className="flex flex-wrap items-center gap-1.5">
                      {urls.slice(0, 4).map((u) => (
                        <img key={u} src={u} alt="" className="size-10 shrink-0 rounded-lg object-cover" />
                      ))}
                      <span className="text-fluid-2xs tabular-nums text-slate-500">{[texts.length ? `글 ${texts.length}개` : '', urls.length ? `사진 ${urls.length}장` : ''].filter(Boolean).join(' · ')}</span>
                    </div>
                  </div>
                  <div className="flex shrink-0 gap-2">
                    {texts.length === 1 && urls.length === 0 ? (
                      <Button size="sm" disabled={busy} onClick={() => onFill(texts[0].text)}>
                        입력칸에 넣기
                      </Button>
                    ) : null}
                    <Button variant="primary" size="sm" disabled={busy} onClick={() => void onSend(steps, p.label)}>
                      바로 보내기
                    </Button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </Modal>
  );
}
