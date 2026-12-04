// 연결 키 입력 — 키 글자는 저장만 하고 화면·콘솔에 다시 보여 주지 않는다
const $ = (id) => document.getElementById(id);
function show(r) {
  const m = $('msg');
  if (!r) { m.className = 'bad'; m.textContent = '확인하지 못했습니다. 잠시 뒤 다시 눌러 주세요.'; return; }
  if (!r.hasKey) { m.className = 'muted'; m.textContent = '연결 키가 없습니다. 이 PC에서 본 딱지만 보입니다.'; return; }
  if (r.ok) { m.className = 'ok'; m.textContent = `연결됨 · 오토봇 딱지 ${r.count}개를 받았습니다.`; return; }
  m.className = 'bad';
  m.textContent = r.reason === 'auth' ? '연결 키가 맞지 않습니다. 키를 다시 확인해 주세요.' : '오토봇 서버에 닿지 않습니다. 지금은 이 PC에서 본 딱지만 보입니다.';
}
function send(save) {
  $('msg').className = 'muted';
  $('msg').textContent = '확인 중…';
  chrome.runtime.sendMessage({ kind: 'marks-link', save }, (r) => { void chrome.runtime.lastError; show(r); });
}
$('save').addEventListener('click', () => {
  const v = $('key').value.trim();
  if (!v) { $('key').focus(); return; }
  $('key').value = '';
  send(v);
});
$('key').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('save').click(); });
$('check').addEventListener('click', () => send(undefined));
$('clear').addEventListener('click', () => send(''));
chrome.storage.local.get('cbMisoLinkKey', (v) => {
  if (v && v.cbMisoLinkKey) $('key').placeholder = '저장된 키가 있습니다 (바꾸려면 새 키 입력)';
  send(undefined);
});
