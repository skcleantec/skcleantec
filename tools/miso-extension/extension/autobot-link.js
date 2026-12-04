// 청소비서 미소 연동 — 오토봇 화면과 확장 사이 다리
// /miso-alimtalk: 연결 키를 받아 저장한다. 키 글자는 어디에도 찍지 않는다.
// /miso-alimtalk·/inbox: 「미소 웹 켜기」(빈 고객번호)와 「미소 채팅방 열기」를
// 오토봇 전용 미소 창으로 넘긴다.
(() => {
  if (window.__cbAutobotLink) return;
  if (location.origin !== 'https://auto.skcleantec.com') return;
  const alimtalk = location.pathname.startsWith('/miso-alimtalk');
  const inbox = location.pathname.startsWith('/inbox');
  if (!alimtalk && !inbox) return;
  window.__cbAutobotLink = true;

  if (alimtalk) {
    document.addEventListener('autobot-miso-ext-key', () => {
      const el = document.getElementById('ma-x-val');
      const key = el && typeof el.value === 'string' ? el.value.trim() : '';
      if (!/^mx_[A-Za-z0-9_-]{17,200}$/.test(key)) return;
      try {
        chrome.runtime.sendMessage({ kind: 'marks-autolink', key }, (res) => {
          void chrome.runtime.lastError;
          if (res && res.ok) document.dispatchEvent(new CustomEvent('autobot-miso-ext-saved', { detail: { linked: Boolean(res.linked) } }));
        });
      } catch {
        /* 확장이 다시 깔렸으면 화면을 새로고침하면 된다 */
      }
    });
  }

  if (alimtalk || inbox) {
    document.addEventListener('autobot-miso-room', (e) => {
      const raw = e && e.detail ? e.detail.cid : '';
      const cid = String(raw ?? '').trim();
      if (cid !== '' && !/^\d{5,10}$/.test(cid)) return;
      try {
        chrome.runtime.sendMessage({ kind: 'autobot-open-room', cid }, (res) => {
          void chrome.runtime.lastError;
          if (res && res.ok) document.dispatchEvent(new CustomEvent('autobot-miso-room-opened'));
        });
      } catch {
        /* 확장이 없으면 오토봇이 빈 창을 직접 띄운다 */
      }
    });
  }
})();
