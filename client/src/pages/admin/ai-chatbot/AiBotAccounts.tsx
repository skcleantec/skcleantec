import { useCallback, useEffect, useState } from 'react';
import { getToken } from '../../../stores/auth';
import { toast } from '../../../components/ui/Toast';
import { Button } from '../../../components/ui/Button';
import { fetchTelecrmSoomgoBrandConfigs, fetchTelecrmSoomgoConfig, updateTelecrmSoomgoBrandConfig, type SoomgoLoginMode, type TelecrmSoomgoBrandConfigDto, type TelecrmSoomgoConfigDto } from '../../../api/telecrmSoomgo';
import { fetchAiBotMisoAccounts, saveAiBotMisoAccount, type AiBotMisoAccount } from '../../../api/aiChatbot';
import { Modal } from './AiChatbotKnowledge';
import { CARD, Chip, FIELD_INPUT } from './aiBotShared';

type Edit = { brandId: string; brandName: string; kind: 'soomgo' | 'miso'; loginId: string; loginMode: SoomgoLoginMode; hasPassword: boolean; enabled: boolean };

/**
 * 브랜드별 계정 — 숨고 아이디와 비밀번호를 여기서 저장한다(미소는 본인 인증이라 저장하지 않는다).
 * 숨고 계정은 CRM 숨고 연동과 같은 곳에 저장된다(봇 창이 로그인이 풀리면 이 계정으로 다시 로그인).
 * 비밀번호는 암호화해 두고 화면에는 「저장됨」만 보인다. 바꿀 때는 내 청소비서 비밀번호로 한 번 더 확인한다.
 */
export function AiBotAccounts({ brands, canEdit }: { brands: { id: string; name: string }[]; canEdit: boolean }) {
  const [soomgo, setSoomgo] = useState<TelecrmSoomgoBrandConfigDto[]>([]);
  // 기본 브랜드는 따로 넣지 않았으면 업체 기본 숨고 계정을 쓴다
  const [tenantSg, setTenantSg] = useState<TelecrmSoomgoConfigDto | null>(null);
  const [edit, setEdit] = useState<Edit | null>(null);
  const [pw, setPw] = useState('');
  const [mine, setMine] = useState('');
  const [busy, setBusy] = useState(false);
  // 예전 판에서 저장한 미소 정보(이제 안 씀) — 남아 있으면 지울 수 있게
  const [oldMiso, setOldMiso] = useState<AiBotMisoAccount[]>([]);
  const [wipe, setWipe] = useState(false);

  const load = useCallback(() => {
    const t = getToken();
    if (!t || !canEdit) return;
    void fetchTelecrmSoomgoBrandConfigs(t)
      .then(setSoomgo)
      .catch(() => undefined);
    void fetchAiBotMisoAccounts(t)
      .then((r) => setOldMiso(r.items))
      .catch(() => undefined);
    void fetchTelecrmSoomgoConfig(t)
      .then(setTenantSg)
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
            </li>
          );
        })}
      </ul>
      <p className="text-fluid-2xs text-slate-500">미소는 본인 인증(통신사·주민번호 앞자리·이름 → 문자)으로 로그인해서 저장하지 않아요. 로그인이 풀리면 관제 위에 알림 띠가 뜨니, 봇 컴퓨터의 미소 창에서 직접 로그인해 주세요. 로그인되면 봇이 바로 이어서 해요.</p>

      {oldMiso.length ? (
        <div className="flex flex-wrap items-center gap-2 rounded-lg bg-amber-50 px-3 py-2 text-fluid-xs text-amber-900">
          <span className="min-w-0 flex-1">예전에 저장한 미소 로그인 정보가 남아 있어요({oldMiso.length}개 브랜드). 이제 쓰지 않으니 지워 주세요.</span>
          <Button
            size="sm"
            variant="danger"
            onClick={() => {
              setMine('');
              setWipe(true);
            }}
          >
            지우기
          </Button>
        </div>
      ) : null}

      {wipe ? (
        <Modal
          narrow
          title="남은 미소 정보 지우기"
          onClose={() => setWipe(false)}
          footer={
            <>
              <Button onClick={() => setWipe(false)}>닫기</Button>
              <Button
                variant="danger"
                disabled={busy || !mine}
                onClick={async () => {
                  const t = getToken();
                  if (!t) return;
                  setBusy(true);
                  try {
                    for (const m of oldMiso) await saveAiBotMisoAccount(t, m.brandId, { loginId: '', clear: true, actorPassword: mine });
                    toast.success('남은 미소 정보를 지웠어요.');
                    setWipe(false);
                    load();
                  } catch (e) {
                    toast.error(e instanceof Error ? e.message : '지우지 못했어요.');
                  } finally {
                    setBusy(false);
                    setMine('');
                  }
                }}
              >
                {busy ? '지우는 중…' : '지우기'}
              </Button>
            </>
          }
        >
          <form className="flex flex-col gap-3 py-1" autoComplete="off" onSubmit={(e) => e.preventDefault()}>
            <p className="text-fluid-xs text-slate-600">저장돼 있던 미소 전화번호·이름·생년월일을 모두 지워요. 되돌릴 수 없어요.</p>
            <label className="flex flex-col gap-1 text-fluid-xs font-bold text-slate-700">
              내 청소비서 비밀번호 (확인용)
              <input type="password" value={mine} onChange={(e) => setMine(e.target.value)} autoComplete="current-password" className={FIELD_INPUT} />
            </label>
          </form>
        </Modal>
      ) : null}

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
              {edit.kind === 'soomgo' ? '숨고 이메일' : '미소 아이디'}
              <input value={edit.loginId} onChange={(e) => setEdit({ ...edit, loginId: e.target.value })} autoComplete="off" className={FIELD_INPUT} />
            </label>
            <label className="flex flex-col gap-1 text-fluid-xs font-bold text-slate-700">
              {edit.kind === 'soomgo' ? '숨고' : '미소'} 비밀번호 {edit.hasPassword ? <span className="font-normal text-slate-500">(저장돼 있어요 — 바꿀 때만 넣어 주세요)</span> : null}
              <input type="password" value={pw} onChange={(e) => setPw(e.target.value)} autoComplete="new-password" className={FIELD_INPUT} />
            </label>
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
