import { useCallback, useEffect, useState } from 'react';
import { getToken } from '../../../stores/auth';
import { toast } from '../../../components/ui/Toast';
import { Button } from '../../../components/ui/Button';
import { fetchTelecrmSoomgoBrandConfigs, fetchTelecrmSoomgoConfig, updateTelecrmSoomgoBrandConfig, type SoomgoLoginMode, type TelecrmSoomgoBrandConfigDto, type TelecrmSoomgoConfigDto } from '../../../api/telecrmSoomgo';
import { fetchAiBotMisoAccounts, saveAiBotMisoAccount, type AiBotMisoAccount } from '../../../api/aiChatbot';
import { Modal } from './AiChatbotKnowledge';
import { CARD, Chip, FIELD_INPUT } from './aiBotShared';

function phoneText(p: string): string {
  const d = p.replace(/\D/g, '');
  return d.length === 11 ? `${d.slice(0, 3)}-${d.slice(3, 7)}-${d.slice(7)}` : d;
}

type Edit = { brandId: string; brandName: string; kind: 'soomgo' | 'miso'; loginId: string; loginMode: SoomgoLoginMode; hasPassword: boolean; enabled: boolean; name?: string; birth?: string; nameSaved?: string; birthSaved?: boolean };

/**
 * 브랜드별 계정 — 숨고·미소 아이디와 비밀번호를 여기서 저장한다.
 * 숨고 계정은 CRM 숨고 연동과 같은 곳에 저장된다(봇 창이 로그인이 풀리면 이 계정으로 다시 로그인).
 * 비밀번호는 암호화해 두고 화면에는 「저장됨」만 보인다. 바꿀 때는 내 청소비서 비밀번호로 한 번 더 확인한다.
 */
export function AiBotAccounts({ brands, canEdit }: { brands: { id: string; name: string }[]; canEdit: boolean }) {
  const [soomgo, setSoomgo] = useState<TelecrmSoomgoBrandConfigDto[]>([]);
  const [miso, setMiso] = useState<AiBotMisoAccount[]>([]);
  // 기본 브랜드는 따로 넣지 않았으면 업체 기본 숨고 계정을 쓴다
  const [tenantSg, setTenantSg] = useState<TelecrmSoomgoConfigDto | null>(null);
  const [edit, setEdit] = useState<Edit | null>(null);
  const [pw, setPw] = useState('');
  const [mine, setMine] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    const t = getToken();
    if (!t || !canEdit) return;
    void fetchTelecrmSoomgoBrandConfigs(t)
      .then(setSoomgo)
      .catch(() => undefined);
    void fetchTelecrmSoomgoConfig(t)
      .then(setTenantSg)
      .catch(() => undefined);
    void fetchAiBotMisoAccounts(t)
      .then((r) => setMiso(r.items))
      .catch(() => undefined);
  }, [canEdit]);
  useEffect(load, [load]);

  if (!canEdit) return null;

  const open = (e: Edit) => {
    setEdit(e);
    setPw('');
    setMine('');
  };
  const save = async () => {
    const t = getToken();
    if (!t || !edit) return;
    if (pw && !mine) return void toast.error('비밀번호를 바꾸려면 내 청소비서 비밀번호를 넣어 주세요.');
    setBusy(true);
    try {
      if (edit.kind === 'soomgo') {
        await updateTelecrmSoomgoBrandConfig(t, edit.brandId, { email: edit.loginId.trim(), enabled: edit.enabled, loginMode: edit.loginMode, ...(pw ? { password: pw, actorPassword: mine } : {}) });
      } else {
        const phone = edit.loginId.replace(/\D/g, '');
        if (phone && phone.length < 9) throw new Error('전화번호를 다시 확인해 주세요.');
        const birth = (edit.birth ?? '').replace(/\D/g, '');
        if (birth && birth.length !== 6 && birth.length !== 8) throw new Error('생년월일은 6자리(860101) 또는 8자리(19860101)로 넣어 주세요.');
        if (phone && !(edit.name?.trim() || edit.nameSaved) ) throw new Error('이름을 넣어 주세요.');
        if (phone && !(birth || edit.birthSaved)) throw new Error('생년월일을 넣어 주세요.');
        await saveAiBotMisoAccount(t, edit.brandId, phone ? { loginId: phone, ...(edit.name?.trim() ? { name: edit.name.trim() } : {}), ...(birth ? { birth } : {}) } : { loginId: '', clear: true });
      }
      toast.success(`${edit.brandName} ${edit.kind === 'soomgo' ? '숨고' : '미소'} 계정을 저장했어요.`);
      setEdit(null);
      load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : '저장하지 못했어요.');
    } finally {
      setBusy(false);
      setPw('');
      setMine('');
    }
  };

  return (
    <section aria-label="브랜드별 계정" className={`${CARD} flex flex-col gap-3 px-5 py-4`}>
      <h2 className="text-fluid-sm font-bold text-slate-900">브랜드별 계정</h2>
      <p className="text-fluid-xs leading-relaxed text-slate-600">
        봇 창이 로그인이 풀리면 여기 저장한 숨고 계정으로 다시 로그인해요(CRM 숨고 연동과 같은 계정이에요). 비밀번호는 암호화해 두고, 화면에는 저장됐는지만 보여요.
      </p>
      <ul className="flex flex-col divide-y divide-slate-100">
        {brands.map((b) => {
          const row = soomgo.find((x) => x.id === b.id);
          const own = row?.soomgo;
          // 기본 브랜드인데 따로 넣은 계정이 없으면 업체 기본 숨고 계정이 쓰인다
          const useTenant = Boolean(row?.isDefault && !(own?.email || own?.hasPassword) && tenantSg && (tenantSg.email || tenantSg.hasPassword));
          const sg = useTenant && tenantSg ? { email: tenantSg.email, hasPassword: tenantSg.hasPassword, loginMode: tenantSg.loginMode, enabled: tenantSg.enabled, configured: true } : own;
          const ms = miso.find((x) => x.brandId === b.id);
          return (
            <li key={b.id} className="flex flex-col gap-2 py-2.5">
              <span className="text-fluid-sm font-bold text-slate-900">{b.name}</span>
              <div className="flex flex-wrap items-center gap-2 text-fluid-xs">
                <span className="w-10 shrink-0 font-bold text-violet-800">숨고</span>
                <span className="min-w-0 flex-1 truncate text-slate-700">
                  {sg?.loginMode === 'kakao' ? '카카오로 로그인' : sg?.email || '없음'}
                  {useTenant ? <span className="ml-1.5 text-slate-500">(업체 기본 숨고 계정 — 「바꾸기」로 넣으면 이 브랜드만 따로 써요)</span> : null}
                </span>
                {sg && (sg.email || sg.hasPassword || sg.loginMode === 'kakao') ? <Chip tone={sg.hasPassword || sg.loginMode === 'kakao' ? 'on' : 'warn'}>{sg.loginMode === 'kakao' ? '카카오' : sg.hasPassword ? '비밀번호 저장됨' : '비밀번호 없음'}</Chip> : <Chip tone="warn">없음</Chip>}
                <Button size="sm" onClick={() => open({ brandId: b.id, brandName: b.name, kind: 'soomgo', loginId: sg?.email ?? '', loginMode: sg?.loginMode ?? 'email', hasPassword: Boolean(sg?.hasPassword), enabled: sg?.enabled ?? true })}>
                  {sg?.email || sg?.hasPassword ? '바꾸기' : '넣기'}
                </Button>
              </div>
              <div className="flex flex-wrap items-center gap-2 text-fluid-xs">
                <span className="w-10 shrink-0 font-bold text-teal-800">미소</span>
                <span className="min-w-0 flex-1 truncate text-slate-700">{ms?.loginId ? `${ms.nameMasked || '이름 없음'} · ${phoneText(ms.loginId)} · ${ms.hasBirth ? '생년월일 저장됨' : '생년월일 없음'}` : '없음'}</span>
                {ms?.loginId ? <Chip tone={ms.nameMasked && ms.hasBirth ? 'on' : 'warn'}>{ms.nameMasked && ms.hasBirth ? '본인 인증 준비됨' : '정보 모자람'}</Chip> : <Chip tone="lock">없음</Chip>}
                <Button size="sm" onClick={() => open({ brandId: b.id, brandName: b.name, kind: 'miso', loginId: ms?.loginId ?? '', loginMode: 'email', hasPassword: false, enabled: true, name: '', birth: '', nameSaved: ms?.nameMasked ?? '', birthSaved: Boolean(ms?.hasBirth) })}>
                  {ms?.loginId ? '바꾸기' : '넣기'}
                </Button>
              </div>
            </li>
          );
        })}
      </ul>
      <p className="text-fluid-2xs text-slate-500">미소는 본인 인증(이름·생년월일·전화번호 → 문자 인증번호)으로 로그인해요. 로그인이 풀리면 관제 위에 「인증번호 받기」가 떠요 — 누르면 봇 컴퓨터가 저장한 정보를 미소 창에 넣고 인증번호를 요청해요. 문자로 온 인증번호만 관제에 넣으면 돼요. 이름·생년월일은 암호화해 두고 화면에는 가려서 보여요.</p>

      {edit ? (
        <Modal
          narrow
          title={`${edit.brandName} ${edit.kind === 'soomgo' ? '숨고' : '미소'} 계정`}
          onClose={() => setEdit(null)}
          footer={
            <>
              <Button onClick={() => setEdit(null)}>닫기</Button>
              <Button variant="primary" disabled={busy} onClick={() => void save()}>
                {busy ? '저장하는 중…' : '저장'}
              </Button>
            </>
          }
        >
          <form
            className="flex flex-col gap-3 py-1"
            autoComplete="off"
            onSubmit={(e) => {
              e.preventDefault();
              void save();
            }}
          >
            {edit.kind === 'soomgo' ? (
              <fieldset className="flex gap-1.5">
                <legend className="pb-1 text-fluid-xs font-bold text-slate-700">로그인 방식</legend>
                {(['email', 'kakao'] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    aria-pressed={edit.loginMode === m}
                    onClick={() => setEdit({ ...edit, loginMode: m })}
                    className={`rounded-lg px-3 py-1.5 text-fluid-xs ${edit.loginMode === m ? 'bg-slate-900 font-bold text-white' : 'bg-slate-100 text-slate-700'}`}
                  >
                    {m === 'email' ? '이메일' : '카카오'}
                  </button>
                ))}
              </fieldset>
            ) : null}
            <label className="flex flex-col gap-1 text-fluid-xs font-bold text-slate-700">
              {edit.kind === 'soomgo' ? '숨고 이메일' : '미소 로그인 전화번호'}
              <input
                value={edit.loginId}
                onChange={(e) => setEdit({ ...edit, loginId: e.target.value })}
                autoComplete="off"
                inputMode={edit.kind === 'miso' ? 'tel' : undefined}
                placeholder={edit.kind === 'miso' ? '010-0000-0000 (미소 파트너에 가입한 번호)' : undefined}
                className={FIELD_INPUT}
              />
            </label>
            {edit.kind === 'miso' ? (
              <>
                <label className="flex flex-col gap-1 text-fluid-xs font-bold text-slate-700">
                  이름 {edit.nameSaved ? <span className="font-normal text-slate-500">(저장됨: {edit.nameSaved} — 바꿀 때만 넣어 주세요)</span> : null}
                  <input value={edit.name ?? ''} onChange={(e) => setEdit({ ...edit, name: e.target.value })} autoComplete="off" placeholder="미소 파트너 가입자 이름" className={FIELD_INPUT} />
                </label>
                <label className="flex flex-col gap-1 text-fluid-xs font-bold text-slate-700">
                  생년월일 {edit.birthSaved ? <span className="font-normal text-slate-500">(저장돼 있어요 — 바꿀 때만 넣어 주세요)</span> : null}
                  <input value={edit.birth ?? ''} onChange={(e) => setEdit({ ...edit, birth: e.target.value.replace(/\D/g, '').slice(0, 8) })} inputMode="numeric" autoComplete="off" placeholder="예: 19860101" className={FIELD_INPUT} />
                </label>
              </>
            ) : null}
            {edit.kind === 'soomgo' ? (
            <label className="flex flex-col gap-1 text-fluid-xs font-bold text-slate-700">
              {edit.kind === 'soomgo' ? '숨고' : '미소'} 비밀번호 {edit.hasPassword ? <span className="font-normal text-slate-500">(저장돼 있어요 — 바꿀 때만 넣어 주세요)</span> : null}
              <input type="password" value={pw} onChange={(e) => setPw(e.target.value)} autoComplete="new-password" className={FIELD_INPUT} />
            </label>
            ) : null}
            {pw ? (
              <label className="flex flex-col gap-1 text-fluid-xs font-bold text-slate-700">
                내 청소비서 비밀번호 (확인용)
                <input type="password" value={mine} onChange={(e) => setMine(e.target.value)} autoComplete="current-password" className={FIELD_INPUT} />
              </label>
            ) : null}
          </form>
        </Modal>
      ) : null}
    </section>
  );
}
