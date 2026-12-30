import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import { isAuthSessionExpiredError, updateMyProfile } from '../../api/auth';
import { StaffAppProfileUpdateRow } from '../staff/StaffAppProfileUpdateRow';
import { AddressSearch } from '../forms/AddressSearch';
import { openHelpCenterWindow } from '../../utils/openHelpCenterWindow';

type TeamEContractDropdown = {
  listHref: string;
  pendingCount: number;
};

type TeamTrainingDropdown = {
  href: string;
};

type MeUser = {
  name?: string | null;
  phone?: string | null;
  vehicleNumber?: string | null;
  role?: string | null;
  /** 팀장 전용 로마자 이름 */
  nameEn?: string | null;
  homeAddress?: string | null;
  homeAddressDetail?: string | null;
};

export function UserProfileMenu({
  token,
  me,
  loading,
  tenantName,
  /** 팀장(/team) 영역: 역할 로드 전에도 차량번호 입력 표시·픽업 안내 */
  teamProfileVehicleField,
  /** 팀 화면 미리보기(개발자) — JWT 역할이 ADMIN이어도 차량번호 입력 표시 */
  showVehicleForPreviewAdmin,
  /** 팀장 본인 로그인 — 집 주소 수정. 미리보기에서는 끄기 */
  editHomeAddress,
  onSaved,
  onLogout,
  logoutLabel,
  compactTrigger = false,
  onSessionExpired,
  showStagingDbImport,
  onStagingDbImport,
  /** `/team/e-contracts`(프리뷰 쿼리 포함) — 팀장만 */
  teamEContractMenu,
  /** `/team/training` — SK 팀장·등록된 PDF 있을 때 */
  teamTrainingMenu,
  teamNotificationSettingsHref,
  adminKakaoLinkHref,
  easyModeHref = null,
}: {
  token: string | null;
  me: MeUser | null;
  loading?: boolean;
  /** 드롭다운 상단에 표시할 업체(테넌트)명 */
  tenantName?: string | null;
  teamProfileVehicleField?: boolean;
  showVehicleForPreviewAdmin?: boolean;
  editHomeAddress?: boolean;
  onSaved?: (next: {
    name: string;
    phone: string | null;
    vehicleNumber: string | null;
    nameEn?: string | null;
  }) => void;
  onLogout: () => void;
  /** 팀장 미리보기에서는 로그아웃 대신 솔루션 복귀 문구 */
  logoutLabel?: string;
  /** 미리보기 헤더 — 이름 버튼을 줄여 복귀 버튼과 겹치지 않게 */
  compactTrigger?: boolean;
  onSessionExpired?: () => void;
  /** 스테이징 등에서만 서버가 true로 내려줌 */
  showStagingDbImport?: boolean;
  onStagingDbImport?: () => void;
  teamEContractMenu?: TeamEContractDropdown | null;
  teamTrainingMenu?: TeamTrainingDropdown | null;
  teamNotificationSettingsHref?: string | null;
  /** ADMIN — 기존 계정 카카오 연결 */
  adminKakaoLinkHref?: string | null;
  /** 사장(관리자)만 — 간편 화면으로 바꾸는 곳 */
  easyModeHref?: string | null;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [vehicleNumber, setVehicleNumber] = useState('');
  const [nameEn, setNameEn] = useState('');
  const [homeAddress, setHomeAddress] = useState('');
  const [homeAddressDetail, setHomeAddressDetail] = useState('');
  const [password, setPassword] = useState('');
  const [saving, setSaving] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const onDocClick = (e: MouseEvent) => {
      if (!menuRef.current) return;
      if (!menuRef.current.contains(e.target as Node)) setMenuOpen(false);
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, [menuOpen]);

  const openProfileModal = () => {
    setMenuOpen(false);
    setName((me?.name ?? '').trim());
    setPhone((me?.phone ?? '').trim());
    setVehicleNumber((me?.vehicleNumber ?? '').trim());
    setNameEn((me?.nameEn ?? '').trim());
    setHomeAddress((me?.homeAddress ?? '').trim());
    setHomeAddressDetail((me?.homeAddressDetail ?? '').trim());
    setPassword('');
    setModalOpen(true);
  };

  const submit = async () => {
    if (!token) return;
    const trimmedName = name.trim();
    if (!trimmedName) {
      alert('이름을 입력해 주세요.');
      return;
    }
    setSaving(true);
    try {
      const payload: Parameters<typeof updateMyProfile>[1] = {
        name: trimmedName,
        phone: phone.trim() ? phone.trim() : null,
        vehicleNumber: vehicleNumber.trim() ? vehicleNumber.trim() : null,
        password: password.trim() ? password.trim() : undefined,
      };
      if (me?.role === 'TEAM_LEADER') {
        payload.nameEn = nameEn.trim() ? nameEn.trim() : null;
      }
      if (editHomeAddress) {
        if (!homeAddress.trim()) {
          alert('주소 검색으로 집 주소를 선택해 주세요.');
          setSaving(false);
          return;
        }
        payload.homeAddress = homeAddress.trim();
        payload.homeAddressDetail = homeAddressDetail.trim() ? homeAddressDetail.trim() : null;
      }
      const updated = await updateMyProfile(token, payload);
      onSaved?.({
        name: String(updated.name ?? trimmedName),
        phone: updated.phone == null ? null : String(updated.phone),
        vehicleNumber: updated.vehicleNumber == null ? null : String(updated.vehicleNumber),
        ...(me?.role === 'TEAM_LEADER'
          ? { nameEn: updated.nameEn == null ? null : String(updated.nameEn) }
          : {}),
      });
      setModalOpen(false);
    } catch (e) {
      if (isAuthSessionExpiredError(e)) {
        onSessionExpired?.();
        return;
      }
      alert(e instanceof Error ? e.message : '개인정보 수정에 실패했습니다.');
    } finally {
      setSaving(false);
    }
  };

  const displayName = (me?.name ?? '').trim() || '사용자';
  const showVehicleNumber =
    me?.role === 'TEAM_LEADER' ||
    me?.role === 'EXTERNAL_PARTNER' ||
    Boolean(teamProfileVehicleField && (me?.role == null || me?.role === '')) ||
    Boolean(showVehicleForPreviewAdmin);

  return (
    <>
      <div className="relative" ref={menuRef}>
        <button
          type="button"
          onClick={() => setMenuOpen((v) => !v)}
          className={`staff-profile-trigger inline-flex items-center gap-1 rounded-xl py-1.5 text-fluid-xs font-semibold text-slate-100 transition-all duration-200 hover:bg-white/10 hover:text-white ${
            compactTrigger ? 'px-1.5' : 'px-3'
          }`}
          aria-expanded={menuOpen}
          aria-haspopup="menu"
        >
          <span className={`truncate ${compactTrigger ? 'max-w-[3.5rem]' : 'max-w-[7rem]'}`}>
            {loading ? '계정 확인 중…' : displayName}
          </span>
          <span aria-hidden className="text-slate-300">
            ▾
          </span>
        </button>
        {menuOpen ? (
          <div
            data-staff-profile-dropdown
            role="menu"
            className="absolute right-0 z-[140] mt-1 min-w-[11rem] w-max max-w-[min(100vw-2rem,16rem)] overflow-hidden rounded-xl border border-slate-200/60 bg-white shadow-xl shadow-slate-100/40"
          >
            {tenantName ? (
              <div className="border-b border-slate-100 bg-slate-50/60 px-3 py-2">
                <p className="truncate text-fluid-2xs font-semibold text-slate-600" title={tenantName}>
                  {tenantName}
                </p>
              </div>
            ) : null}
            <button
              type="button"
              onClick={openProfileModal}
              className="block w-full px-3 py-2.5 text-left text-sm font-medium text-slate-800 hover:bg-slate-50 hover:text-slate-900"
            >
              개인정보 수정
            </button>
            <Link
              to="/help?category=inquiry"
              data-soft-nav="true"
              onClick={(e) => {
                e.preventDefault();
                setMenuOpen(false);
                openHelpCenterWindow('/help?category=inquiry');
              }}
              className="block w-full border-t border-slate-100 px-3 py-2.5 text-left text-sm font-medium text-slate-800 hover:bg-slate-50 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400 focus-visible:ring-offset-2"
            >
              고객센터 · 문의
            </Link>
            {teamEContractMenu ? (
              <div className="border-t border-slate-100 pt-2 mt-1">
                <p className="px-3 pb-1 text-fluid-2xs font-semibold uppercase tracking-wide text-slate-500">
                  전자 계약
                </p>
                <Link
                  to={teamEContractMenu.listHref}
                  onClick={() => setMenuOpen(false)}
                  className="flex w-full items-center justify-between gap-2 px-3 py-2.5 text-left text-sm font-medium text-slate-800 hover:bg-slate-50 hover:text-slate-900 min-w-0"
                >
                  <span className="min-w-0 truncate">계약서 목록 · 체결</span>
                  {teamEContractMenu.pendingCount > 0 ? (
                    <span
                      className="shrink-0 rounded-full bg-blue-600 px-1.5 py-0.5 text-xs font-medium text-white tabular-nums min-w-[1.25rem] text-center"
                      aria-hidden
                    >
                      {teamEContractMenu.pendingCount > 99 ? '99+' : teamEContractMenu.pendingCount}
                    </span>
                  ) : null}
                </Link>
              </div>
            ) : null}
            {teamTrainingMenu ? (
              <Link
                to={teamTrainingMenu.href}
                onClick={() => setMenuOpen(false)}
                className="block w-full border-t border-slate-100 px-3 py-2.5 text-left text-sm font-medium text-slate-800 hover:bg-slate-50 hover:text-slate-900"
              >
                현장팀장 교육자료
              </Link>
            ) : null}
            {teamNotificationSettingsHref ? (
              <Link
                to={teamNotificationSettingsHref}
                onClick={() => setMenuOpen(false)}
                className="block w-full border-t border-slate-100 px-3 py-2.5 text-left text-sm font-medium text-slate-800 hover:bg-slate-50 hover:text-slate-900"
              >
                알림 설정
              </Link>
            ) : null}
            {adminKakaoLinkHref ? (
              <Link
                to={adminKakaoLinkHref}
                onClick={() => setMenuOpen(false)}
                className="block w-full border-t border-slate-100 px-3 py-2.5 text-left text-sm font-medium text-slate-800 hover:bg-slate-50 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400 focus-visible:ring-offset-2"
              >
                카카오 계정 연결
              </Link>
            ) : null}
            {easyModeHref ? (
              <Link
                to={easyModeHref}
                onClick={() => setMenuOpen(false)}
                className="block w-full border-t border-slate-100 px-3 py-2.5 text-left text-sm font-medium text-slate-800 hover:bg-slate-50 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400 focus-visible:ring-offset-2"
              >
                간편 화면 (1인 사업자)
              </Link>
            ) : null}
            {showStagingDbImport && onStagingDbImport ? (
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  onStagingDbImport();
                }}
                className="block w-full px-3 py-2.5 text-left text-sm font-medium text-amber-900 hover:bg-amber-50"
              >
                운영 DB 가져오기
              </button>
            ) : null}
            <StaffAppProfileUpdateRow onMenuClose={() => setMenuOpen(false)} />
            <button
              type="button"
              onClick={onLogout}
              className="staff-profile-logout block w-full border-t border-slate-100 px-3 py-2.5 text-left text-sm text-slate-900 hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400 focus-visible:ring-offset-2"
            >
              {logoutLabel?.trim() || '로그아웃'}
            </button>
          </div>
        ) : null}
      </div>

      {modalOpen
        ? createPortal(
            <div
              className="fixed inset-0 z-[150] flex items-center justify-center bg-black/40 p-4"
              role="presentation"
              onClick={() => setModalOpen(false)}
            >
              <div
                role="dialog"
                aria-modal="true"
                aria-label="개인정보 수정"
                data-staff-profile-modal
                onClick={(e) => e.stopPropagation()}
                className="w-full max-w-md rounded-xl border border-gray-200 bg-white p-4 shadow-2xl"
              >
                <h2 className="text-base font-semibold text-gray-900">개인정보 수정</h2>
                <div className="mt-3 space-y-3">
                  <label className="block">
                    <span className="mb-1 block text-xs text-gray-600">이름</span>
                    <input
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      className="w-full rounded border border-gray-300 px-3 py-2 text-sm"
                      placeholder="이름"
                    />
                  </label>
                  {me?.role === 'TEAM_LEADER' ? (
                    <label className="block">
                      <span className="mb-1 block text-xs text-gray-600">영문 이름 (선택)</span>
                      <input
                        value={nameEn}
                        onChange={(e) => setNameEn(e.target.value)}
                        maxLength={128}
                        className="w-full rounded border border-gray-300 px-3 py-2 text-sm"
                        placeholder="예: Kim Cheolsu"
                        autoComplete="off"
                      />
                      <p className="mt-1 text-fluid-2xs text-gray-500 leading-snug">
                        크루 「현장 일정」 배정 팀장 옆에 함께 표시됩니다.
                      </p>
                    </label>
                  ) : null}
                  <label className="block">
                    <span className="mb-1 block text-xs text-gray-600">전화번호</span>
                    <input
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      className="w-full rounded border border-gray-300 px-3 py-2 text-sm"
                      placeholder="010-0000-0000"
                    />
                  </label>
                  {editHomeAddress ? (
                    <>
                      <div>
                        <span className="mb-1 block text-xs text-gray-600">집 주소</span>
                        <AddressSearch
                          value={homeAddress}
                          mobilePreferred
                          layerZClass="z-[820]"
                          onChange={(next) => setHomeAddress(next)}
                          placeholder="주소 검색"
                        />
                      </div>
                      <label className="block">
                        <span className="mb-1 block text-xs text-gray-600">상세 주소 (선택)</span>
                        <input
                          value={homeAddressDetail}
                          onChange={(e) => setHomeAddressDetail(e.target.value)}
                          maxLength={256}
                          className="w-full rounded border border-gray-300 px-3 py-2 text-sm"
                          placeholder="동·호수"
                        />
                      </label>
                    </>
                  ) : null}
                  {showVehicleNumber ? (
                    <label className="block">
                      <span className="mb-1 block text-xs text-gray-600">개인 차량번호</span>
                      <input
                        value={vehicleNumber}
                        onChange={(e) => setVehicleNumber(e.target.value)}
                        maxLength={64}
                        className="w-full rounded border border-gray-300 px-3 py-2 text-sm"
                        placeholder="예: 123가4567"
                        autoComplete="off"
                      />
                      {teamProfileVehicleField && showVehicleNumber ? (
                        <p className="mt-1.5 text-fluid-2xs text-gray-500 leading-snug">
                          팀원 픽업 등 안내 메시지에 자동으로 넣을 수 있도록 저장됩니다. (선택)
                          {showVehicleForPreviewAdmin ? (
                            <span className="mt-1 block text-gray-500">
                              팀 화면 미리보기(개발자) 계정에서도 동일하게 저장·확인할 수 있습니다.
                            </span>
                          ) : null}
                        </p>
                      ) : null}
                    </label>
                  ) : null}
                  <label className="block">
                    <span className="mb-1 block text-xs text-gray-600">새 비밀번호 (선택)</span>
                    <input
                      type="password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className="w-full rounded border border-gray-300 px-3 py-2 text-sm"
                      placeholder="변경할 때만 입력"
                    />
                  </label>
                </div>
                <div className="mt-4 flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setModalOpen(false)}
                    className="rounded border border-gray-300 px-3 py-2 text-sm text-gray-700"
                  >
                    취소
                  </button>
                  <button
                    type="button"
                    onClick={() => void submit()}
                    disabled={saving}
                    className="rounded bg-blue-600 px-3 py-2 text-sm font-medium text-white disabled:opacity-60"
                  >
                    {saving ? '저장 중…' : '저장'}
                  </button>
                </div>
              </div>
            </div>,
            document.body,
          )
        : null}
    </>
  );
}
