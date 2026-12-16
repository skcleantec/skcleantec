// 숨고 채팅방 입력칸 위에 「내 문구」 줄 — 누르면 입력칸에 글만 넣는다(보내지 않음). 상담사가 보고 직접 보낸다.
// 문구는 CRM(청소비서)이 확장에 넘겨 준 것만 쓴다. 숨고 연동 확장이 띄운 숨고 창에서만 보인다.
(() => {
  if (window.__cbSoomgoPhraseBar) return;
  window.__cbSoomgoPhraseBar = true;
  const BAR_ID = 'cb-soomgo-phrase-bar';
  let phrases = [];
  let enabled = false;
  /** 보내는 중인 단추 — 확장이 몇 번째까지 보냈는지 알려 주면 단추 글자로 보여 준다 */
  const progressTargets = {};
  chrome.runtime.onMessage.addListener((m) => {
    if (m && m.kind === 'phraseProgress' && progressTargets[m.id]) progressTargets[m.id](m.done, m.total);
  });

  const style = document.createElement('style');
  style.textContent = `
#${BAR_ID}{box-sizing:border-box;width:100%;flex:0 0 100%;display:flex;gap:6px;overflow-x:auto;padding:6px 8px;background:#f0fbfd;border-top:1px solid #bfe9f1;scrollbar-width:thin;align-items:center}
#${BAR_ID} .cbl{flex:none;font:600 11px/1 system-ui,sans-serif;color:#0e7490;margin-right:2px}
#${BAR_ID} button{flex:none;max-width:180px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;border:1px solid #a5e3ee;background:#fff;color:#0f172a;border-radius:999px;padding:5px 10px;font:500 12px/1.1 system-ui,sans-serif;cursor:pointer}
#${BAR_ID} button:hover{background:#e0f7fb}
#${BAR_ID} button .pic{color:#0891b2;margin-left:3px;font-size:11px}
textarea[name="message-input"],textarea.message-input{min-height:64px!important}`;
  (document.head || document.documentElement).appendChild(style);

  function composer() {
    return document.querySelector('textarea[name="message-input"], textarea.message-input');
  }
  function putText(text) {
    const el = composer();
    if (!el) return;
    const desc = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value');
    el.focus();
    desc.set.call(el, text);
    el.dispatchEvent(new InputEvent('input', { bubbles: true, data: text, inputType: 'insertText' }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
  }
  function render() {
    const old = document.getElementById(BAR_ID);
    const el = composer();
    if (!enabled || !phrases.length || !el || !/\/pro\/chats\/\d+/.test(location.pathname)) {
      if (old) old.remove();
      return;
    }
    // 입력칸·보내기 단추가 가로로 놓인 줄 전체의 바로 위에 넣는다(입력칸 옆에 끼어 좁아지지 않게)
    let anchor = el.closest('form') || el.parentElement;
    for (let i = 0; i < 6 && anchor && anchor.parentElement && anchor.parentElement !== document.body; i++) {
      const ps = getComputedStyle(anchor.parentElement);
      const rowFlex = ps.display.includes('flex') && !ps.flexDirection.startsWith('column');
      const grid = ps.display.includes('grid');
      if (!rowFlex && !grid) break;
      if (anchor.parentElement.querySelectorAll('li').length > 3) break; // 대화 목록까지 올라가지 않게
      anchor = anchor.parentElement;
    }
    if (!anchor || !anchor.parentElement) return;
    if (old && old.nextElementSibling === anchor && old.dataset.sig === sig()) return;
    if (old) old.remove();
    const bar = document.createElement('div');
    bar.id = BAR_ID;
    bar.dataset.sig = sig();
    const lab = document.createElement('span');
    lab.className = 'cbl';
    lab.textContent = '내 문구';
    bar.appendChild(lab);
    for (const p of phrases) {
      const b = document.createElement('button');
      b.type = 'button';
      b.title = p.text || p.label;
      b.textContent = p.label;
      if (p.imageCount) {
        const s = document.createElement('span');
        s.className = 'pic';
        s.textContent = `📷${p.imageCount}`;
        b.appendChild(s);
      }
      b.addEventListener('click', async (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (b.disabled) return;
        // 누르면 바로 채팅방으로 보낸다(글·사진). 확장이 응답하지 않으면 입력칸에만 넣는다
        b.disabled = true;
        const prev = b.style.opacity;
        const prevText = b.textContent;
        b.style.opacity = '0.5';
        b.textContent = `${p.label} · 보내는 중…`;
        progressTargets[p.id] = (done, total) => { b.textContent = `${p.label} · ${done}/${total}`; };
        try {
          const r = await chrome.runtime.sendMessage({ kind: 'phraseSend', id: p.id });
          if (!r || !r.ok) {
            if (r && r.needEdit && r.text) putText(r.text);
            else if (p.text) putText(p.text);
            if (r && r.error) b.title = r.error;
          }
        } catch {
          if (p.text) putText(p.text);
        } finally {
          delete progressTargets[p.id];
          b.disabled = false;
          b.style.opacity = prev;
          b.textContent = prevText;
          if (p.imageCount) {
            const s2 = document.createElement('span');
            s2.className = 'pic';
            s2.textContent = `📷${p.imageCount}`;
            b.appendChild(s2);
          }
        }
      });
      bar.appendChild(b);
    }
    anchor.parentElement.insertBefore(bar, anchor);
  }
  function sig() {
    // 글을 고치면 단추도 새로 만든다(번호만 보면 고친 문구가 반영되지 않았다)
    return JSON.stringify(phrases.map((p) => [p.id, p.label, p.text, p.imageCount || 0]));
  }
  async function load() {
    try {
      const v = await chrome.storage.local.get(['soomgoPhrases']);
      const me = await chrome.runtime.sendMessage({ kind: 'whoami' }).catch(() => null);
      enabled = Boolean(me && me.mine);
      phrases = Array.isArray(v.soomgoPhrases) ? v.soomgoPhrases : [];
    } catch {
      enabled = false;
    }
    render();
  }
  chrome.storage.onChanged.addListener((ch) => {
    if (ch.soomgoPhrases) void load();
  });
  let t = null;
  new MutationObserver(() => {
    if (t) return;
    t = setTimeout(() => {
      t = null;
      render();
    }, 400);
  }).observe(document.documentElement, { childList: true, subtree: true });
  void load();
})();
