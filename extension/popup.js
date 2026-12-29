const $ = (id) => document.getElementById(id);
const DEFAULTS = { resetOnStartup: true, activateOnClose: true };

async function send(msg) {
  const res = await chrome.runtime.sendMessage(msg);
  $('error').hidden = res.ok;
  if (!res.ok) $('error').textContent = `操作に失敗しました: ${res.error}`;
  await render();
  return res.ok;
}

function button(label, title, onClick, disabled = false) {
  const b = document.createElement('button');
  b.textContent = label;
  b.title = title;
  b.disabled = disabled;
  b.addEventListener('click', onClick);
  return b;
}

async function render() {
  const { items = [], settings } = await chrome.storage.local.get(['items', 'settings']);
  const { bind = {} } = await chrome.storage.session.get('bind');
  const tabs = new Map((await chrome.tabs.query({ pinned: true })).map((t) => [bind[t.id], t]));

  $('empty').hidden = items.length > 0;
  $('list').replaceChildren(...items.map((item) => {
    const tab = tabs.get(item.id);
    const away = !!tab && (tab.pendingUrl || tab.url) !== item.url;

    const icon = document.createElement('img');
    icon.alt = '';
    icon.src = chrome.runtime.getURL(`/_favicon/?pageUrl=${encodeURIComponent(item.url)}&size=32`);
    const text = document.createElement('span');
    const title = document.createElement('b');
    title.textContent = item.title;
    const url = document.createElement('small');
    url.textContent = item.url;
    text.append(title, url);

    const open = button('', `${item.url} のタブを表示`, async () => {
      const { id: windowId } = await chrome.windows.getCurrent();
      if (await send({ type: 'open', itemId: item.id, windowId })) window.close();
    });
    open.className = 'open';
    open.append(icon, text);

    const actions = document.createElement('div');
    actions.className = 'actions';
    actions.append(
      button('登録URLに戻す', '登録したURLを開き直します', () => send({ type: 'reset', itemId: item.id }), !away),
      button('今のURLを登録', 'このタブで開いているURLを新しい登録URLにします', () => send({ type: 'setHome', itemId: item.id }), !away),
      button('登録を外す', '固定を解除し、通常のタブに戻します', () => send({ type: 'remove', itemId: item.id })),
    );

    const li = document.createElement('li');
    li.append(open, actions);
    return li;
  }));

  const current = { ...DEFAULTS, ...settings };
  for (const key of Object.keys(DEFAULTS)) $(key).checked = current[key];
}

for (const key of Object.keys(DEFAULTS)) {
  $(key).addEventListener('change', (e) => send({ type: 'settings', patch: { [key]: e.target.checked } }));
}
chrome.storage.onChanged.addListener(render);
render();
