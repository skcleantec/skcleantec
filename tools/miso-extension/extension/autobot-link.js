// 청소비서 미소 연동 — 오토봇 「이 PC의 미소 확장 연결하기」 받기
// 오토봇 화면이 키를 #ma-x-val 에 넣고 'autobot-miso-ext-key' 를 쏘면, 키를 확장에 저장하고 'autobot-miso-ext-saved' 로 알린다.
// 키 글자는 어디에도 찍지 않는다.
(() => {
  if (window.__cbAutobotLink) return;
  if (location.origin !== 'https://auto.skcleantec.com' || !location.pathname.startsWith('/miso-alimtalk')) return;
  window.__cbAutobotLink = true;
  document.addEventListener('autobot-miso-ext-key', () => {
    const el = document.getElementById('ma-x-val');
    const key = el && typeof el.value === 'string' ? el.value.trim() : '';
    if (!/^mx_[A-Za-z0-9_-]{17,200}$/.test(key)) return;
    try {
      chrome.runtime.sendMessage({ kind: 'marks-autolink', key }, (res) => {
        void chrome.runtime.lastError;
        if (res && res.ok) document.dispatchEvent(new CustomEvent('autobot-miso-ext-saved', { detail: { linked: Boolean(res.linked) } }));
      });
    } catch (e) {
      /* 확장이 다시 깔렸으면 화면을 새로고침하면 된다 */
    }
  });
})();
