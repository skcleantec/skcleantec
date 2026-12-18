import { confirmDialog } from '../../../components/ui/Toast';
import { OnOffSwitch } from '../../../components/ui/OnOffSwitch';
import type { AiChatbotSettings } from '@shared/aiChatbot';

/**
 * 「○○ 설정 따라가기」 — 같은 회사가 운영하는 브랜드는 요금·규칙·근무·말투를 한 벌로 쓴다.
 * 켜면 봇이 따라가는 브랜드 설정을 쓰고, 이 화면에서 고쳐도 그 공통 설정이 바뀐다.
 * 단계·채널·텔레그램 알림·첫 안내·견적 문구만 이 브랜드 것으로 따로 둔다.
 */
export function AiBotFollowBar({
  settings,
  brandId,
  brandName,
  brands,
  canEdit,
  onSave,
}: {
  settings: AiChatbotSettings;
  brandId: string;
  brandName: string;
  brands: { id: string; name: string }[];
  canEdit: boolean;
  onSave: (next: AiChatbotSettings, doneMessage: string) => Promise<unknown> | void;
}) {
  const own = settings.brands[brandId];
  const following = own?.follow && own.follow !== brandId ? own.follow : '';
  // 다른 브랜드가 이 브랜드를 따라가고 있으면, 이 브랜드는 따라가기를 켤 수 없다(서로 따라가지 않게)
  const followers = brands.filter((b) => b.id !== brandId && settings.brands[b.id]?.follow === brandId);
  const others = brands.filter((b) => b.id !== brandId && !settings.brands[b.id]?.follow);
  if (!own || (!following && !others.length && !followers.length)) return null;

  const setFollow = async (target: string) => {
    const name = brands.find((b) => b.id === (target || following))?.name ?? '';
    if (target) {
      const ok = await confirmDialog({
        title: `${brandName}이(가) ${name} 설정을 따라가게 할까요?`,
        body: `요금·추가 요금·응대 규칙·말로 가르친 것·근무 시간·말투·지역·학습 자료를 ${name} 것으로 써요. 여기서 고쳐도 ${name} 설정이 같이 바뀌어요. 봇 단계·채널·텔레그램 알림·첫 안내·견적 문구는 ${brandName} 것 그대로예요.`,
        confirmLabel: '따라가기',
      });
      if (!ok) return;
    } else {
      const ok = await confirmDialog({
        title: `${name} 따라가기를 끌까요?`,
        body: `${brandName}이(가) 예전에 따로 저장해 둔 설정으로 돌아가요. 지금 ${name} 설정을 그대로 가져오려면 끄기 전에 알려 주세요.`,
        confirmLabel: '끄기',
      });
      if (!ok) return;
    }
    const next = { ...own };
    if (target) next.follow = target;
    else delete next.follow;
    await onSave({ ...settings, brands: { ...settings.brands, [brandId]: next } }, target ? `이제 ${name} 설정을 따라가요.` : '따라가기를 껐어요.');
  };

  if (followers.length && !following) {
    return (
      <p className="rounded-xl bg-sky-50 px-4 py-2.5 text-fluid-xs text-sky-900">
        {followers.map((f) => f.name).join('·')}이(가) {brandName} 설정을 따라가요 — 여기서 고친 요금·규칙·근무·말투가 같이 적용돼요.
      </p>
    );
  }

  return (
    <div className={`flex flex-wrap items-center gap-x-3 gap-y-1.5 rounded-xl px-4 py-2.5 ${following ? 'bg-sky-50' : 'bg-slate-50'}`}>
      {(following ? brands.filter((b) => b.id === following) : others).map((b) => (
        <label key={b.id} className="inline-flex items-center gap-2 text-fluid-sm font-bold text-slate-900">
          <OnOffSwitch checked={following === b.id} disabled={!canEdit} onChange={(v) => void setFollow(v ? b.id : '')} />
          {b.name} 설정 따라가기
        </label>
      ))}
      <span className="min-w-[14rem] flex-1 text-fluid-xs text-slate-600">
        {following
          ? `요금·규칙·근무·말투·학습 자료는 ${brands.find((b) => b.id === following)?.name ?? ''}과(와) 같아요(여기서 고쳐도 같이 바뀌어요). 봇 단계·채널·알림·첫 안내·견적 문구만 ${brandName} 것이에요.`
          : '켜면 요금·규칙·근무·말투를 그 브랜드와 한 벌로 써요. 첫 안내·견적 문구만 따로 둬요.'}
      </span>
    </div>
  );
}
