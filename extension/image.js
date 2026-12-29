// 画像を選ぶ小さなウィンドウ。パネルはファイル選択の画面を閉じると一緒に消えることがあり、選んだ画像を受け取れないため、別に開く。
const $ = (id) => document.getElementById(id);
const itemId = location.hash.slice(1);
let item;
let chosen = false;

async function allow() {
  const origins = iconSites(item);
  // 許可はパネルで得てある。途中で取り消されていたら、錠前を押すと求め直せる。
  const ok = (await chrome.permissions.contains({ origins })) || (await chrome.permissions.request({ origins }).catch(() => false));
  if (ok) return setTimeout(() => window.close(), 500);
  $('lock').hidden = false;
  $('accessNote').textContent = accessNote(item);
  $('accessNote').hidden = false;
  $('drop').setAttribute('aria-label', 'このサイトでアイコンを変えることを許可する');
}
async function take(file) {
  const icon = file && (await imageIcon(file));
  if (!icon) return file && $('drop').classList.add('wrong');
  chosen = true;
  $('picture').style.display = 'none';
  $('preview').src = icon.data;
  $('preview').hidden = false;
  chrome.runtime.sendMessage({ type: 'setIcon', itemId, icon });
  allow();
}

$('drop').addEventListener('click', () => (chosen ? allow() : $('file').click()));
$('drop').addEventListener('animationend', () => $('drop').classList.remove('wrong'));
$('file').addEventListener('change', (e) => {
  const [file] = e.target.files;
  take(file);
  e.target.value = '';
});
for (const type of ['dragover', 'dragleave', 'drop']) {
  addEventListener(type, (e) => {
    e.preventDefault();
    $('drop').classList.toggle('over', type === 'dragover');
    if (type === 'drop') take(e.dataTransfer.files[0]);
  });
}
// 選ばずに閉じたら、使わなかった許可を手放す。
addEventListener('pagehide', () => { if (!chosen) chrome.runtime.sendMessage({ type: 'releaseSites' }); });
addEventListener('keydown', (e) => { if (e.key === 'Escape') window.close(); });

chrome.storage.local.get('items').then(({ items = [] }) => {
  item = items.find((i) => i.id === itemId);
  if (item) document.title = item.title;
  else window.close();
});
