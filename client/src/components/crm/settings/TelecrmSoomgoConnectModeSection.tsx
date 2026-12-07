import { useState } from 'react';
import { getToken } from '../../../stores/auth';
import { useTenantCapabilities } from '../../../hooks/useTenantCapabilities';
import { updateTelecrmSoomgoConnectMode, type SoomgoConnectMode } from '../../../api/telecrmSoomgo';
import { soomgoExtensionVersion } from '../../../api/soomgoExtension';
import { CrmSoomgoExtInstallSteps } from '../soomgo/CrmSoomgoExtInstallSteps';
import { SettingsCard } from './DeletePasswordModal';

const OPTIONS: { mode: SoomgoConnectMode; title: string; desc: string }[] = [
  {
    mode: 'extension',
    title: '크롬 확장 (권장)',
    desc: '크롬 확장 「청소비서 숨고 연동」으로 일합니다. 프로그램 설치가 필요 없고, 작업 브랜드를 바꾸면 그 브랜드 숨고 계정으로 저절로 바뀝니다.',
  },
  {
    mode: 'bridge',
    title: '숨고 연동 프로그램',
    desc: '지금까지 쓰던 PC 프로그램 「청소비서 숨고 연동」으로 일합니다.',
  },
];

/** 업체 공통 「숨고 연동 방식」 — 프로그램(bridge) / 크롬 확장(extension) */
export function TelecrmSoomgoConnectModeSection() {
  const { telecrm } = useTenantCapabilities();
  const current: SoomgoConnectMode = telecrm?.soomgoConnectMode === 'bridge' ? 'bridge' : 'extension';
  const [saving, setSaving] = useState<SoomgoConnectMode | null>(null);
  const [error, setError] = useState<string | null>(null);
  const extVersion = soomgoExtensionVersion();

  const choose = async (mode: SoomgoConnectMode) => {
    if (mode === current || saving) return;
    const token = getToken();
    if (!token) return;
    setSaving(mode);
    setError(null);
    try {
      await updateTelecrmSoomgoConnectMode(token, mode);
      // 업체 권한 정보를 새로 받아야 CRM 이 바뀐 방식으로 일한다
      window.location.reload();
    } catch (e) {
      setError(e instanceof Error ? e.message : '저장하지 못했습니다.');
      setSaving(null);
    }
  };

  return (
    <SettingsCard title="숨고 연동 방식">
      <div className="space-y-2">
        {OPTIONS.map((o) => {
          const on = o.mode === current;
          return (
            <button
              key={o.mode}
              type="button"
              onClick={() => void choose(o.mode)}
              disabled={saving != null}
              className={`w-full rounded-xl border px-3 py-2.5 text-left transition ${
                on ? 'border-cyan-500 bg-cyan-50 ring-1 ring-cyan-500' : 'border-slate-200 bg-white hover:border-slate-300'
              } disabled:opacity-60`}
            >
              <span className="flex items-center gap-2 text-fluid-sm font-semibold text-slate-800">
                <span
                  className={`inline-block h-3.5 w-3.5 rounded-full border-2 ${on ? 'border-cyan-600 bg-cyan-600' : 'border-slate-300'}`}
                  aria-hidden
                />
                {o.title}
                {on ? <span className="text-fluid-xs font-medium text-cyan-700">사용 중</span> : null}
                {saving === o.mode ? <span className="text-fluid-xs text-slate-500">바꾸는 중…</span> : null}
              </span>
              <span className="mt-1 block pl-5 text-fluid-xs leading-relaxed text-slate-600">{o.desc}</span>
            </button>
          );
        })}
        {current === 'extension' ? (
          extVersion ? (
            <p className="text-fluid-xs leading-relaxed text-slate-600">
              이 PC에 크롬 확장이 설치돼 있습니다 (v{extVersion}). 새 버전은 저절로 받아집니다.
            </p>
          ) : (
            <div className="rounded-xl border border-cyan-200 bg-cyan-50/60 px-3 py-2.5">
              <p className="mb-2 text-fluid-xs font-semibold text-cyan-950">이 PC에는 아직 크롬 확장이 없습니다. 처음 한 번만 이렇게 설치하세요.</p>
              <CrmSoomgoExtInstallSteps />
            </div>
          )
        ) : null}
        {error ? <p className="text-fluid-xs text-red-600">{error}</p> : null}
      </div>
    </SettingsCard>
  );
}
