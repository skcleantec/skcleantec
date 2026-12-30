import { invalidateAuthMeCache } from '../api/auth';
import { clearAuthMeSnapshot } from '../api/authMeSnapshot';
import { setEasyUiMode } from '../api/easy';
import { confirmDialog, toast } from '../components/ui/Toast';
import { getToken } from '../stores/auth';

/** 모드를 바꾸면 로그인 정보가 달라지므로 화면을 새로 연다. */
export async function changeEasyMode(mode: 'simple' | 'full'): Promise<boolean> {
  const token = getToken();
  if (!token) return false;
  try {
    await setEasyUiMode(token, mode);
    invalidateAuthMeCache();
    clearAuthMeSnapshot();
    window.location.replace(mode === 'simple' ? '/admin/easy' : '/admin/dashboard');
    return true;
  } catch (e) {
    toast.error({ title: '바꾸지 못했어요', body: e instanceof Error ? e.message : undefined });
    return false;
  }
}

let asked = false;
/** 팀장이 없는 사장에게 한 번만 묻는다. 닫기도 「지금 화면 그대로」로 저장해 다시 뜨지 않는다. */
export async function askEasyModeOnce(): Promise<void> {
  if (asked) return;
  asked = true;
  const token = getToken();
  if (!token) return;
  const yes = await confirmDialog({
    title: '혼자 일하세요?',
    body: '꼭 필요한 것만 크게 보여 주는 간편 화면이 있어요. 예약과 고객은 그대로예요. 나중에 오른쪽 위 이름을 누르면 언제든 바꿀 수 있어요.',
    confirmLabel: '간편 화면 써 보기',
    cancelLabel: '지금 화면 그대로',
  });
  if (yes) {
    await changeEasyMode('simple');
    return;
  }
  try {
    await setEasyUiMode(token, 'full');
    invalidateAuthMeCache();
    clearAuthMeSnapshot();
  } catch {
    /* 저장하지 못하면 다음에 한 번 더 묻는다 */
  }
}
