// Everpin: 固定タブに「登録URL」を持たせる。
//
// 保存データ
//   storage.local   items:    [{ id, url, title, tone, lastUrl, prevUrl, landed }]  並び順 = 固定タブの並び順
//                   consent:  保存する内容に同意した時刻。これがない間は、登録も同期も始めない
//                   sleepy:   表示中の固定タブを閉じると、消さずに休止させるブラウザ（ego lite）ならtrue。同期しない
//   storage.session bind:     { [tabId]: itemId }   タブIDは再起動で変わるためsessionに置く
//                   active:   { [windowId]: tabId }
//                   left:     { tabId, at }   直前まで表示していたタブと、離れた時刻（通知が届いた時刻）
//                   ready:    初期化が済んだか
//                   waiting:  [itemId]   ほかの端末から届き、まだタブを開いていない項目
//   icons.js と sync.js にも、それぞれの保存データの説明がある。
//
// イベントは必ず1件ずつ処理する（enqueue）。タブの状態はイベントの引数ではなく、
// 処理時点のブラウザに問い合わせるため、遅れて届いたイベントを処理しても結果は変わらない。

importScripts('shared.js', 'draw.js', 'icons.js', 'sync.js');

const { local, session } = chrome.storage;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let queue = Promise.resolve();
function enqueue(fn) {
  const run = queue.then(fn);
  queue = run.catch((e) => console.warn('[Everpin]', e));
  return run;
}

// ---- 保存データ ----
const getItems = async () => (await local.get('items')).items ?? [];
// 色が未定の項目には、いちばん使われていない色を割り当てる。一度決めた色は変えない。
function withTones(items) {
  const used = Array(TONES).fill(0);
  for (const i of items) if (i.tone !== undefined) used[i.tone]++;
  return items.map((i) => {
    if (i.tone !== undefined) return i;
    const tone = used.indexOf(Math.min(...used));
    used[tone]++;
    return { ...i, tone };
  });
}
const setItems = (items) => local.set({ items: withTones(items) });
const getBind = async () => (await session.get('bind')).bind ?? {};
// タブが決まった項目は、もう「まだ開いていない項目」ではない。
async function setBind(bind) {
  const bound = Object.values(bind);
  await session.set({ bind, waiting: (await getWaiting()).filter((id) => !bound.includes(id)) });
}

// ---- タブの補助 ----
const getTab = (id) => chrome.tabs.get(id).catch(() => null);
const pinnedTabs = async () =>
  (await chrome.tabs.query({ pinned: true, windowType: 'normal' })).filter((t) => !t.incognito);
const normalWindows = async () =>
  (await chrome.windows.getAll({ windowTypes: ['normal'] })).filter((w) => !w.incognito);

// ドラッグ中などは操作が一時的に拒否されるため、少し待って再試行する。
async function retry(fn) {
  for (let i = 0; ; i++) {
    try {
      return await fn();
    } catch (e) {
      if (i >= 20 || !/cannot be edited/i.test(e.message)) throw e;
      await sleep(250);
    }
  }
}

// ---- 登録・解除・並び順 ----
async function register(tab) {
  const url = tabUrl(tab);
  if (!canRegister(url)) return;
  const items = await getItems();
  const item = { id: crypto.randomUUID(), url, title: tab.title || url, lastUrl: url };
  await setItems([...items, item]);
  await setBind({ ...(await getBind()), [tab.id]: item.id });
  await syncOrder();
}

// 固定されたタブを登録する。同じページが登録済みなら二重に登録せず、固定を外して通常のタブに戻す。
async function adopt(tab) {
  const item = findRegistered(await getItems(), tabUrl(tab));
  if (!item) await register(tab);
  else if (!(await claim(item, tab))) await retry(() => chrome.tabs.update(tab.id, { pinned: false }));
}

// 登録済みでもタブがまだない項目（ほかの端末から届いたもの）なら、固定したタブをその項目のものにする。
async function claim(item, tab) {
  const bind = await getBind();
  if (Object.values(bind).includes(item.id)) return false;
  await setBind({ ...bind, [tab.id]: item.id });
  await patchItem(item.id, { lastUrl: tabUrl(tab) });
  await moveTabs();
  await paintTab(tab.id);
  return true;
}

async function unregister(itemId) {
  await setItems((await getItems()).filter((i) => i.id !== itemId));
  const bind = await getBind();
  const tabIds = Object.keys(bind).filter((key) => bind[key] === itemId);
  for (const key of tabIds) delete bind[key];
  await setBind(bind);
  await clearIcon(itemId, tabIds.map(Number));
}

async function patchItem(itemId, patch) {
  await setItems((await getItems()).map((i) => (i.id === itemId ? { ...i, ...patch } : i)));
}

// listのうちorderedに含まれるものだけを、その順に並べ直す。含まれないものは元の位置に残す。
function rearrange(list, ordered) {
  const present = new Set(ordered);
  const rest = [...ordered];
  return list.map((x) => (present.has(x) ? rest.shift() : x));
}
const byWindow = async () => Map.groupBy((await pinnedTabs()).sort((a, b) => a.index - b.index), (t) => t.windowId);

// タブの並びを登録リストに反映する。ウィンドウごとに見て、別のウィンドウの項目の位置は変えない。
async function syncOrder() {
  const bind = await getBind();
  const items = await getItems();
  let next = items;
  for (const tabs of (await byWindow()).values()) {
    next = rearrange(next, tabs.map((t) => items.find((i) => i.id === bind[t.id])).filter(Boolean));
  }
  if (next.some((i, n) => i !== items[n])) await setItems(next);
}

// 登録リストの並びをタブに反映する。
async function moveTabs() {
  const bind = await getBind();
  const items = await getItems();
  for (const tabs of (await byWindow()).values()) {
    const now = tabs.map((t) => t.id);
    const goal = rearrange(now, items.map((i) => now.find((id) => bind[id] === i.id)).filter(Boolean));
    for (const [index, id] of goal.entries()) {
      if (now[index] === id) continue;
      await retry(() => chrome.tabs.move(id, { index }));
      now.splice(index, 0, ...now.splice(now.indexOf(id), 1));
    }
  }
}

// ---- タブの作り直し ----
// 開いた直後に自分で閉じるページがあっても、無限に作り直さないための歯止め。
const recent = new Map();
function tooFrequent(itemId) {
  const now = Date.now();
  const times = (recent.get(itemId) ?? []).filter((t) => now - t < 10000);
  recent.set(itemId, [...times, now]);
  return times.length >= 8;
}

// 登録リストの並び順から、そのウィンドウ内でのタブの位置を求める。
async function indexFor(itemId, windowId) {
  const items = await getItems();
  const bind = await getBind();
  const before = new Set(items.slice(0, items.findIndex((i) => i.id === itemId)).map((i) => i.id));
  return (await pinnedTabs()).filter((t) => t.windowId === windowId && before.has(bind[t.id])).length;
}

// 登録URLを開いた後に呼び、別のURLへ転送されたら転送先を覚える。
// 転送中のpendingUrlは登録URLのままだが、利用者が別のページへ移ると移動先に変わる。その場合は何も覚えない。
// 移動先がすぐ開くページだと、pendingUrlが変わっている時間は短い。見逃さないよう、開くまでは10msごとに確かめる。
// 読み込みの完了を待つ間もほかの処理を止めないよう、enqueueの外で動かす。
async function recordLanding(tabId, item, from) {
  let landed;
  for (const end = Date.now() + 30000; Date.now() < end; await sleep(landed ? 50 : 10)) {
    const tab = await getTab(tabId);
    if (!tab || (tab.pendingUrl && tab.pendingUrl !== item.url)) return;
    if (tab.pendingUrl || !tab.url || tab.url === from) {
      if (tab.status === 'complete' && !tab.pendingUrl) return; // 中止やダウンロードなどで、移動しなかった
      continue;
    }
    const first = landed === undefined;
    if (first) landed = tab.url;
    else if (tab.url !== landed) return;
    if (first || tab.status === 'complete') {
      await enqueue(async () => {
        const now = (await getItems()).find((i) => i.id === item.id);
        if (!now || now.url !== item.url) return;
        const patch = { landed: landed !== item.url && canRegister(landed) ? landed : undefined };
        if (tab.status === 'complete' && tab.title) patch.title = tab.title;
        if (patch.landed !== now.landed || (patch.title ?? now.title) !== now.title) await patchItem(item.id, patch);
      });
    }
    if (tab.status === 'complete') return;
  }
}

async function openItem(item, windowId, active) {
  const index = await indexFor(item.id, windowId);
  const tab = await retry(() => chrome.tabs.create({ windowId, index, url: item.url, pinned: true, active }));
  await setBind({ ...(await getBind()), [tab.id]: item.id });
  await patchItem(item.id, { prevUrl: item.lastUrl, lastUrl: item.url });
  return tab;
}

async function resetTab(tabId, item) {
  const tab = await getTab(tabId);
  if (tab && tabUrl(tab) !== item.url) await retry(() => chrome.tabs.update(tabId, { url: item.url }));
}

// ---- 照合 ----
// 登録リストと実際の固定タブを突き合わせ、足りないタブを作り、余分なタブを片付ける。
async function reconcile({ startup = false, reset = false, loose = startup } = {}) {
  const tabs = await pinnedTabs();
  const items = await getItems();
  const old = await getBind();
  const bind = {};
  for (const t of tabs) if (items.some((i) => i.id === old[t.id])) bind[t.id] = old[t.id];

  const freeTabs = () => tabs.filter((t) => !bind[t.id]);
  const missing = () => {
    const used = new Set(Object.values(bind));
    return items.filter((i) => !used.has(i.id));
  };
  const origin = (u) => {
    try { return new URL(u).origin; } catch { return null; }
  };
  // 確実な手掛かりから順に対応付ける。
  const rules = [
    (t, i) => tabUrl(t) === i.lastUrl,
    (t, i) => tabUrl(t) === i.url,
    (t, i) => loose && origin(tabUrl(t)) !== 'null' && origin(tabUrl(t)) === origin(i.url),
  ];
  for (const rule of rules) {
    for (const item of missing()) {
      const hit = freeTabs().find((t) => rule(t, item));
      if (hit) bind[hit.id] = item.id;
    }
  }
  await setBind(bind);

  // 登録済みのタブの写し（起動時の重複、タブの複製、Ctrl+Shift+Tでの復元）か、新しい固定タブか。
  for (const tab of freeTabs()) {
    const url = tabUrl(tab);
    const copy = items.some((i) => [i.url, i.lastUrl, i.prevUrl].includes(url));
    if (!copy) await adopt(tab);
    else if (startup) await chrome.tabs.remove(tab.id).catch(() => {});
    else await retry(() => chrome.tabs.update(tab.id, { pinned: false }));
  }

  if (reset) {
    for (const [tabId, itemId] of Object.entries(bind)) {
      await resetTab(Number(tabId), items.find((i) => i.id === itemId));
    }
  }

  const windows = await normalWindows();
  if (!windows.length) return;
  const target = windows.find((w) => w.focused) ?? windows[0];
  const later = startup ? [] : await getWaiting();
  for (const item of missing()) {
    if (later.includes(item.id)) continue;
    if (tooFrequent(item.id)) continue;
    await openItem(item, target.id, false).catch((e) => console.warn('[Everpin]', item.url, e));
  }
  await syncOrder();
}

// 起動直後はタブが順次復元されるため、増減が1秒止まるまで待つ（最長8秒）。
async function settle() {
  let last = '';
  let stable = 0;
  for (let i = 0; i < 32 && stable < 4; i++) {
    const now = (await chrome.tabs.query({})).map((t) => t.id).join();
    stable = now === last ? stable + 1 : 0;
    last = now;
    await sleep(250);
  }
}

// ---- 初期化 ----
let browserStarted = false;
let initDone = false;
let initPromise;
let consented = false;
let justAgreed = false;
// 同意がまだならnullを返す。その間に届いたイベントは、どれも扱わずに捨てる。
async function init() {
  consented ||= !!(await local.get('consent')).consent;
  if (!consented) return null;
  return (initPromise ??= enqueue(async () => {
    const firstRun = !(await session.get('ready')).ready;
    if (firstRun) {
      await setItems(await getItems()); // 色が未定の項目に色を割り当てる
      if (!justAgreed) await settle();
      // 更新の後、同意するまでの間に固定タブで別のページへ移っていても、同じサイトなら元の項目に対応付ける。
      const startup = browserStarted && !justAgreed;
      await reconcile({ startup, reset: startup, loose: startup || justAgreed });
      const active = {};
      for (const t of await chrome.tabs.query({ active: true })) active[t.windowId] = t.id;
      await session.set({ ready: true, active });
    }
    initDone = true;
    return firstRun;
  }));
}

// パネルで同意のボタンが押されたときに呼ぶ。
async function agree() {
  if ((await init()) !== null) return;
  await marked; // 印を付ける処理が後から終わって、消した印が戻らないようにする
  justAgreed = true;
  await local.set({ consent: Date.now() });
  await chrome.action.setBadgeText({ text: '' });
  await init();
  syncSoon();
}
// 同意がまだなら、ツールバーのアイコンに印を付けて知らせる。
async function markIcon() {
  if ((await init()) !== null) return;
  await chrome.action.setBadgeBackgroundColor({ color: '#0f8060' });
  await chrome.action.setBadgeTextColor({ color: '#ffffff' });
  await chrome.action.setBadgeText({ text: '!' });
}

function on(event, handler) {
  event.addListener(async (...args) => {
    const at = Date.now(); // 処理は順番待ちで遅れることがあるため、届いた時刻を渡す
    const early = !initDone;
    const firstRun = await init();
    if (firstRun === null) return;
    const duringStartup = firstRun && early;
    enqueue(() => handler(...args, { duringStartup, at })).catch(() => {});
  });
}

chrome.runtime.onStartup.addListener(() => {
  browserStarted = true;
  init();
});
chrome.runtime.onInstalled.addListener(() => init());

// ---- イベント ----
// 別のウィンドウへ移すと固定が外れることがある。利用者による固定解除と区別し、固定し直す。
const moving = new Set();
chrome.tabs.onDetached.addListener((tabId) => {
  moving.add(tabId);
  setTimeout(() => moving.delete(tabId), 5000);
});
const repin = (tabId) => retry(() => chrome.tabs.update(tabId, { pinned: true }));

on(chrome.tabs.onUpdated, async (tabId, change) => {
  if (!('pinned' in change || change.url || change.title)) return;
  const tab = await getTab(tabId);
  if (!tab || tab.incognito) return;
  const itemId = (await getBind())[tabId];
  if (itemId && !tab.pinned) return moving.has(tabId) ? repin(tabId) : unregister(itemId);
  if (itemId) {
    const url = tabUrl(tab);
    const item = (await getItems()).find((i) => i.id === itemId);
    if (!item) return;
    const patch = {};
    if (url && url !== item.lastUrl) patch.lastUrl = url;
    if (isHome(item, url) && tab.title && tab.title !== item.title) patch.title = tab.title;
    if (Object.keys(patch).length) await patchItem(itemId, patch);
    return;
  }
  // 固定した瞬間、または空のタブを固定した後に最初のページを開いた時点で登録する。
  if (tab.pinned && ('pinned' in change || change.url)) await adopt(tab);
});

on(chrome.tabs.onCreated, async (created) => {
  if (!created.pinned || created.incognito) return;
  // 登録済みなら、Everpin自身が登録URLで開いたタブ。
  const itemId = (await getBind())[created.id];
  if (itemId) {
    const item = (await getItems()).find((i) => i.id === itemId);
    if (item) recordLanding(created.id, item).catch(() => {});
    return;
  }
  await sleep(300);
  await reconcile();
});

on(chrome.tabs.onRemoved, async (tabId, info) => {
  const { active = {} } = await session.get('active');
  const wasActive = active[info.windowId] === tabId;
  const bind = await getBind();
  const itemId = bind[tabId];
  if (!itemId) return;
  delete bind[tabId];
  await setBind(bind);
  // 表示中の固定タブが実際に消えたなら、休止させるブラウザではない。
  if (wasActive && !info.isWindowClosing) await local.remove('sleepy');

  if (info.isWindowClosing) {
    // Chrome自体の終了なら、この待ち時間のうちに終わる。別のウィンドウが残っていればそちらに開き直す。
    await sleep(1000);
    return reconcile();
  }
  const item = (await getItems()).find((i) => i.id === itemId);
  if (!item || tooFrequent(itemId)) return;
  try {
    await openItem(item, info.windowId, wasActive);
  } catch {
    // ウィンドウ最後のタブだった場合は、ウィンドウごと消えている。
    await sleep(1000);
    await reconcile();
  }
});

on(chrome.tabs.onActivated, async ({ tabId, windowId }, { at }) => {
  const { active = {} } = await session.get('active');
  if (active[windowId] === tabId) return;
  await session.set({ active: { ...active, [windowId]: tabId }, left: { tabId: active[windowId], at } });
});

on(chrome.tabs.onMoved, syncOrder);
on(chrome.tabs.onAttached, async (tabId) => {
  if ((await getBind())[tabId] && (await getTab(tabId))?.pinned === false) await repin(tabId);
  await syncOrder();
});

on(chrome.tabs.onReplaced, async (addedId, removedId, { at }) => {
  const bind = await getBind();
  if (!bind[removedId]) return;
  const itemId = bind[removedId];
  delete bind[removedId];
  bind[addedId] = itemId;
  await setBind(bind);

  const { active = {}, left } = await session.get(['active', 'left']);
  const windowId = Object.keys(active).find((key) => active[key] === removedId);
  if (windowId) await session.set({ active: { ...active, [windowId]: addedId } });

  // ego liteは固定タブを閉じる操作でタブを消さず、休止中のタブに差し替える。onRemovedは届かない。
  // 表示中のタブなら、隣のタブへ移った数ミリ秒後に差し替わるため、閉じたと分かる。
  // 裏のタブでは、メモリ不足やほかの拡張機能による休止と見分けられない。表示中のタブで一度この動きを見たブラウザでだけ、
  // 裏のタブの休止も閉じたものとして扱う。それ以外のブラウザでは、開いていたページを保つ。
  const justLeft = left?.tabId === removedId && at - left.at <= 200;
  if (!justLeft && !(await local.get('sleepy')).sleepy) return;
  await sleep(100);
  const tab = await getTab(addedId);
  const item = (await getItems()).find((i) => i.id === itemId);
  if (!item || !tab?.pinned || !tab.discarded) return;
  if (justLeft) await local.set({ sleepy: true });
  const wasActive = justLeft || !!windowId;
  if ((!wasActive && isHome(item, tabUrl(tab))) || tooFrequent(itemId)) return;

  // 差し替わったタブを使い続けると、再生中の印（ピクチャー イン ピクチャーなど）がegoのタブ欄に残り、
  // サイトのアイコンが表示されない。新しいタブを開き、残ったタブは固定を外してから閉じる。
  await openItem(item, tab.windowId, wasActive);
  const { [addedId]: _, ...rest } = await getBind();
  await setBind(rest);
  await retry(() => chrome.tabs.update(addedId, { pinned: false }));
  await chrome.tabs.remove(addedId);
});

// アイコンの差し替え。ページが変わるたびに、また許可が得られたときに当て直す。
on(chrome.tabs.onUpdated, (tabId, { status, url, favIconUrl }) => {
  if (status || url || (favIconUrl && !favIconUrl.startsWith('data:'))) return paintTab(tabId);
});
on(chrome.tabs.onReplaced, (addedId) => paintTab(addedId));
on(chrome.permissions.onAdded, async () => {
  await paintAll();
  await chooseImage();
});

// 全ウィンドウを閉じてもChromeが常駐している場合、開き直しても onStartup は発生しない。
on(chrome.windows.onCreated, async (win, { duringStartup }) => {
  if (duringStartup || win.type !== 'normal' || win.incognito) return;
  if ((await normalWindows()).length !== 1) return;
  await settle();
  await reconcile({ startup: true, reset: true });
});

on(chrome.commands.onCommand, async (command) => {
  if (command !== 'reset-current') return;
  const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
  if (tab) await actions.reset({ itemId: (await getBind())[tab.id] });
});

// ---- ポップアップからの操作 ----
async function find(itemId) {
  const item = (await getItems()).find((i) => i.id === itemId);
  const key = Object.entries(await getBind()).find(([, id]) => id === itemId)?.[0];
  return { item, tab: key ? await getTab(Number(key)) : null };
}

const actions = {
  async pin({ tabId }) {
    const tab = await getTab(tabId);
    if (!tab || tab.incognito || !canRegister(tabUrl(tab))) throw new Error('このページは登録できません');
    if ((await getBind())[tabId]) return;
    const same = findRegistered(await getItems(), tabUrl(tab));
    if (same && Object.values(await getBind()).includes(same.id)) throw new Error('このページは、すでに留めてあります');
    await retry(() => chrome.tabs.update(tabId, { pinned: true }));
    if (same) await claim(same, tab);
    else await register(tab);
  },
  // 「登録を外す」の取り消し。登録内容と並び順を元に戻す。
  async restore({ item, icon, position, tabId, windowId }) {
    const items = await getItems();
    if (items.some((i) => i.id === item.id)) return;
    await setItems(items.toSpliced(position, 0, item));
    if (icon) await saveIcon(item.id, icon);
    const tab = tabId ? await getTab(tabId) : null;
    if (!tab) return void (await openItem(item, windowId, false));
    await setBind({ ...(await getBind()), [tabId]: item.id });
    await retry(() => chrome.tabs.update(tabId, { pinned: true }));
    await retry(async () => chrome.tabs.move(tabId, { index: await indexFor(item.id, tab.windowId) }));
    await paintTab(tabId);
  },
  async open({ itemId, windowId }) {
    const { item, tab } = await find(itemId);
    if (!item) return;
    if (!tab) return void (await openItem(item, windowId, true));
    await chrome.tabs.update(tab.id, { active: true });
    await chrome.windows.update(tab.windowId, { focused: true });
  },
  async reset({ itemId }) {
    const { item, tab } = await find(itemId);
    if (!item || !tab || isHome(item, tabUrl(tab))) return;
    await resetTab(tab.id, item);
    recordLanding(tab.id, item, tab.url).catch(() => {});
  },
  // urlを省くと、そのタブで開いているURLを登録する。
  async setHome({ itemId, url, title: given }) {
    const { item, tab } = await find(itemId);
    if (!item) return;
    const current = tab ? tabUrl(tab) : '';
    const next = url ?? current;
    if (!canRegister(next)) throw new Error('このURLは登録できません');
    if (findRegistered(await getItems(), next, itemId)) throw new Error('このURLは、すでに留めてあります');
    // 開いていないページの題名は分からないため、別のサイトに変えたときはホスト名を仮に使う。
    const site = (u) => new URL(u).host;
    let { title } = item;
    if (given) title = given;
    else if (next === current) title = tab.title || next;
    else if (site(next) !== site(item.url)) title = site(next) || next;
    await patchItem(itemId, { url: next, title, landed: undefined });
    await releaseSites();
  },
  async reorder({ ids }) {
    const items = await getItems();
    await setItems(rearrange(items, ids.map((id) => items.find((i) => i.id === id)).filter(Boolean)));
    await moveTabs();
  },
  // iconは、絵を持つもの（{ data }）か、選んだ内容だけのもの（draw.js の makeIcon）。省くと、サイト本来のアイコンに戻す。
  async setIcon({ itemId, icon }) {
    const { item, tab } = await find(itemId);
    if (!item) return;
    if (!icon) return clearIcon(itemId, tab ? [tab.id] : []);
    await saveIcon(itemId, await makeIcon(icon));
    if (tab) await paintTab(tab.id);
  },
  chooseImage,
  releaseSites,
  async remove({ itemId }) {
    const { tab } = await find(itemId);
    await unregister(itemId);
    if (tab) await retry(() => chrome.tabs.update(tab.id, { pinned: false }));
  },
};

chrome.runtime.onMessage.addListener((msg, _sender, reply) => {
  if (msg?.type !== 'agree' && !Object.hasOwn(actions, msg?.type)) return;
  const done = msg.type === 'agree' ? agree() : init().then((firstRun) => {
    if (firstRun === null) throw new Error('同意がまだです');
    return enqueue(() => actions[msg.type](msg));
  });
  done.then(() => reply({ ok: true }), (e) => reply({ ok: false, error: String(e) }));
  return true;
});

const marked = markIcon();
syncSoon();
