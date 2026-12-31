// 固定タブのアイコンの差し替え。background.js から読み込む。
//
// storage.local  icons: { [itemId]: { data, emoji?, glyph?, line?, color? } }   data は 64px の画像（data: URL、7,000文字以内）
//                emoji は選んだ絵文字、glyph は用意したアイコンの名前（draw.js の GLYPHS）
//                line は線のアイコンの名前（draw.js の LINES）、color はその色（#rrggbb）
// storage.session wantImage: { itemId, windowId, at }   画像を選ぼうとしている項目、元のウィンドウ、押した時刻
//
// ページの <link rel="icon"> を差し替える。そのサイトへの許可がある間だけ動く。許可はパネルで求める。

const getIcons = async () => (await local.get('icons')).icons ?? {};

// ---- ページの中で動く処理（それぞれ単独でページへ送られるため、外の変数は使えない） ----
function paintIcon(data, trigger) {
  if (globalThis.everpinIcon === data) return; // すでに見張っている
  globalThis.everpinIcon = data;
  document.dispatchEvent(new Event('everpin-stop'));
  document.querySelectorAll('link[data-everpin-icon]').forEach((l) => l.remove());

  let own;
  let times = [];
  let timer;
  const observer = new MutationObserver(() => apply());
  const setAside = (link) => {
    link.setAttribute('data-everpin-rel', link.getAttribute('rel'));
    link.setAttribute('rel', 'x-icon');
  };
  function apply() {
    const { head } = document;
    // サイト側もアイコンを戻し続ける場合に、処理が回り続けないようにする。
    times = times.filter((t) => performance.now() - t < 1000);
    if (times.length >= 20) return void (timer ??= setTimeout(() => { timer = null; apply(); }, 1000));

    let changed = false;
    if (head) {
      for (const link of document.querySelectorAll('link[rel~="icon" i]')) {
        if (link !== own) { setAside(link); changed = true; }
      }
      // サイトがこちらの要素を書き換えたら、その内容は元に戻すときのために取っておく。
      if (own && own.getAttribute('href') !== data) {
        own.removeAttribute('data-everpin-icon');
        own.rel = 'icon';
        setAside(own);
        own = null;
      }
      if (!own?.isConnected || own.rel !== 'icon') {
        own?.remove();
        own = document.createElement('link');
        own.rel = 'icon';
        own.href = data;
        own.setAttribute('data-everpin-icon', '');
        head.append(own);
        changed = true;
      }
      if (changed) {
        times.push(performance.now());
        // ページのCSPがdata:の画像を禁じていると、上の追加だけではChromeがアイコンを読み直さない。
        // CSPの対象外である拡張機能のURLを一瞬だけ加え、読み直しのきっかけにする。
        const nudge = document.createElement('link');
        nudge.rel = 'icon';
        nudge.href = trigger;
        head.append(nudge);
        nudge.remove();
      }
      observer.observe(head, { childList: true, subtree: true, attributeFilter: ['rel', 'href'] });
    }
    observer.observe(document, { childList: true });
    if (document.documentElement) observer.observe(document.documentElement, { childList: true });
    observer.takeRecords();
  }
  document.addEventListener('DOMContentLoaded', apply);
  document.addEventListener('everpin-stop', () => {
    observer.disconnect();
    clearTimeout(timer);
    document.removeEventListener('DOMContentLoaded', apply);
  }, { once: true });
  apply();
}

function unpaintIcon(trigger) {
  globalThis.everpinIcon = undefined;
  document.dispatchEvent(new Event('everpin-stop'));
  document.querySelectorAll('link[data-everpin-icon]').forEach((l) => l.remove());
  for (const link of document.querySelectorAll('link[data-everpin-rel]')) {
    link.setAttribute('rel', link.getAttribute('data-everpin-rel'));
    link.removeAttribute('data-everpin-rel');
  }
  // アイコンの指定がないページでは、Chromeが既定の場所を読み直さないため、明示する。
  if (!document.querySelector('link[rel~="icon" i]')) {
    const link = document.createElement('link');
    link.rel = 'icon';
    link.href = '/favicon.ico';
    document.head?.append(link);
  }
  const nudge = document.createElement('link');
  nudge.rel = 'icon';
  nudge.href = trigger;
  document.head?.append(nudge);
  nudge.remove();
}

// ---- 差し替えと復元 ----
// 許可のないサイトや chrome:// などでは失敗する。その場合は元のアイコンのままにする。
const inject = (tabId, func, ...args) =>
  chrome.scripting
    .executeScript({ target: { tabId }, injectImmediately: true, func, args: [...args, chrome.runtime.getURL('icons/16.png')] })
    .catch(() => {});

async function paintTab(tabId) {
  const icon = (await getIcons())[(await getBind())[tabId]];
  if (icon) inject(tabId, paintIcon, icon.data); // 応答しないページで全体が止まらないよう、待たない
}
async function paintAll() {
  for (const tabId of Object.keys(await getBind())) await paintTab(Number(tabId));
}
const unpaintTabs = (tabIds) =>
  Promise.race([Promise.all(tabIds.map((id) => inject(id, unpaintIcon))), sleep(1000)]);

async function saveIcon(itemId, icon) {
  const { [itemId]: _, ...rest } = await getIcons();
  await local.set({ icons: icon ? { ...rest, [itemId]: icon } : rest });
}

// アイコンを変えている項目のサイトだけを残し、ほかの許可を手放す。
// 「すべてのサイト」の許可は、利用者がChromeの設定で与えたものなので触らない。
async function releaseSites() {
  const icons = await getIcons();
  const used = new Set((await getItems()).filter((i) => icons[i.id]).flatMap(iconSites));
  const { origins = [] } = await chrome.permissions.getAll();
  const unused = origins.filter((o) => !used.has(o) && !o.includes('//*/'));
  if (unused.length) await chrome.permissions.remove({ origins: unused }).catch((e) => console.warn('[Everpin]', e));
}

// 画像を選ぶウィンドウを開く。パネルで画像のボタンを押し、許可が得られた後に呼ぶ。
async function chooseImage() {
  const { wantImage } = await session.get('wantImage');
  await session.remove('wantImage');
  if (!wantImage || Date.now() - wantImage.at > 120000) return;
  const win = await chrome.windows.get(wantImage.windowId);
  const width = 320;
  await chrome.windows.create({
    url: `image.html#${wantImage.itemId}`, type: 'popup', width, height: 340,
    left: Math.max(0, win.left + win.width - width - 40), top: win.top + 80,
  });
}

async function clearIcon(itemId, tabIds) {
  if (!(await getIcons())[itemId]) return;
  await saveIcon(itemId, null);
  await unpaintTabs(tabIds);
  await releaseSites();
}
