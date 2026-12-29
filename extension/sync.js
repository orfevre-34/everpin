// Chromeの同期機能（chrome.storage.sync）で、登録内容を同じアカウントの端末間でそろえる。background.js から読み込む。
// 同期が使えない、または切ってあるブラウザでは、端末内の保存だけで動く。
//
// storage.sync   i:<id>  { url, title, tone }      登録した項目
//                c:<id>  { emoji } または { data }  変えたアイコン
//                o       [id]                      並び順
// storage.local  synced: 最後にそろえた時点の内容（上と同じ形）
//                unsent: 容量の都合で送れなかった画像
//
// 「最後にそろえた時点」と比べ、この端末で変えたものは送り、ほかの端末で変わったものは受け取る。
// 両方で変えていたら、同期側にあるほうを採る。片方が消し、もう片方が書き換えていたら、残す。
// タブは勝手に開閉しない。届いた項目はパネルに出し、押したときか次の起動時に開く。外された項目は固定だけを外す。

const remote = chrome.storage.sync;
const getWaiting = async () => (await session.get('waiting')).waiting ?? [];
const setWaiting = (waiting) => session.set({ waiting });

// ファイルやほかの拡張機能のページは端末ごとに違うため、送らない。
const canSync = (item) => /^(https?|chrome):/.test(item.url);

// 比べるときに使う形。題名はページの都合で頻繁に変わるため比べず、項目を送るときに添えるだけにする。
const mark = (key, value) =>
  value === undefined ? undefined : JSON.stringify(key.startsWith('i:') ? [value.url, value.tone] : value);

async function localState() {
  const icons = await getIcons();
  const items = (await getItems()).filter(canSync);
  const state = { o: items.map((i) => i.id) };
  for (const { id, url, title, tone } of items) {
    state[`i:${id}`] = { url, title, tone };
    if (icons[id]) state[`c:${id}`] = icons[id].emoji ? { emoji: icons[id].emoji } : { data: icons[id].data };
  }
  return state;
}

// 同じページが別々の端末で登録されると、idの違う項目が2つできる。届いた側と手元の項目を1つにまとめる。
// どの端末でも同じ結果になるよう、まだ送っていない手元のidは捨て、両方とも送ってあれば小さいidを残す。
async function mergeTwins(there, base) {
  const dropped = new Set();
  const mine = await getItems();
  const incoming = Object.keys(there)
    .filter((k) => k.startsWith('i:') && !base[k] && !mine.some((i) => i.id === k.slice(2)))
    .sort();
  for (const { id, url } of mine) {
    const at = incoming.findIndex((k) => pageKey(there[k].url) === pageKey(url));
    if (at < 0) continue;
    const twin = incoming.splice(at, 1)[0].slice(2);
    const sent = !!there[`i:${id}`];
    if (sent) dropped.add(twin < id ? id : twin);
    if (!sent || twin < id) await changeId(id, twin);
  }
  return dropped;
}
async function changeId(from, to) {
  await setItems((await getItems()).map((i) => (i.id === from ? { ...i, id: to } : i)));
  const bind = await getBind();
  for (const key of Object.keys(bind)) if (bind[key] === from) bind[key] = to;
  await setBind(bind);
  const { [from]: icon, ...rest } = await getIcons();
  if (icon) await local.set({ icons: { ...rest, [to]: icon } });
}

async function receiveItem(id, value) {
  const items = await getItems();
  const item = items.find((i) => i.id === id);
  if (!value) {
    const tabIds = Object.entries(await getBind()).filter(([, i]) => i === id).map(([key]) => Number(key));
    await unregister(id);
    for (const tabId of tabIds) await retry(() => chrome.tabs.update(tabId, { pinned: false })).catch(() => {});
  } else if (item) {
    const patch = { tone: value.tone };
    if (value.url !== item.url) Object.assign(patch, { url: value.url, title: value.title, landed: undefined });
    await patchItem(id, patch);
  } else {
    const { url, title, tone } = value;
    await setWaiting([...(await getWaiting()), id]);
    await setItems([...items, { id, url, title, tone, lastUrl: url }]);
  }
}
async function receiveIcon(id, value) {
  if (!(await getItems()).some((i) => i.id === id)) return;
  const tabIds = Object.entries(await getBind()).filter(([, i]) => i === id).map(([key]) => Number(key));
  if (!value) return clearIcon(id, tabIds);
  await saveIcon(id, value.emoji ? await emojiIcon(value.emoji) : { data: value.data });
  for (const tabId of tabIds) await paintTab(tabId);
}
async function receiveOrder(ids) {
  const items = await getItems();
  const next = rearrange(items, ids.map((id) => items.find((i) => i.id === id)).filter(Boolean));
  if (!next.some((i, n) => i !== items[n])) return;
  await setItems(next);
  await moveTabs();
}

const isValid = (key, value) =>
  key === 'o' ? Array.isArray(value)
  : key.startsWith('i:') ? typeof value?.url === 'string' && canRegister(value.url)
  : key.startsWith('c:') ? typeof value?.emoji === 'string' || /^data:image\//.test(value?.data ?? '')
  : false;

async function syncNow() {
  const there = Object.fromEntries(Object.entries(await remote.get(null)).filter(([k, v]) => isValid(k, v)));
  // 並び順だけが先に届くことがあるため、項目がまだないidは数えない。
  if (there.o) there.o = there.o.filter((id) => there[`i:${id}`]);
  let { synced: base = {}, unsent = {} } = await local.get(['synced', 'unsent']);
  // 並び順は、項目をすべて外しても残る。それもないなら、外されたのではなく、同期の内容が丸ごと失われている。
  if (!there.o) base = {};

  const dropped = await mergeTwins(there, base);
  const here = await localState();
  const changed = [];
  const keys = new Set([...Object.keys(base), ...Object.keys(here), ...Object.keys(there)]);
  keys.delete('o');
  // 項目を先に、そのアイコンを後に扱う。
  for (const key of [...keys].sort().reverse()) {
    const id = key.slice(2);
    if (dropped.has(id)) continue;
    const [b, h, t] = [base, here, there].map((s) => mark(key, s[key]));
    if (h === t || (t === undefined && h === unsent[key] && h !== undefined)) continue;
    if (h === b || (t !== b && t !== undefined)) {
      await (key.startsWith('i:') ? receiveItem(id, there[key]) : receiveIcon(id, there[key]));
    } else changed.push(key);
  }
  // 並び順。両方で変えていたら同期側の順にし、この端末だけにある項目は元の位置に残す。
  const [b, h, t] = [base, here, there].map((s) => mark('o', s.o));
  if (there.o && (t !== b || h === b)) await receiveOrder(there.o);

  // 受け取った後の内容を基準に、送るものを決める。
  const now = await localState();
  if (mark('o', now.o) !== t) changed.push('o');
  const send = Object.fromEntries(changed.filter((k) => now[k]).map((k) => [k, now[k]]));
  const erase = [...changed.filter((k) => !now[k]), ...[...dropped].flatMap((id) => [`i:${id}`, `c:${id}`])].filter((k) => there[k]);
  if (erase.length) await remote.remove(erase);
  const failed = {};
  if (Object.keys(send).length) {
    await remote.set(send).catch(async (e) => {
      // 合計の上限（約100KB）を超えたら、場所を取る画像を後に回して1つずつ送る。
      // 入りきらない画像はこの端末に留め、変えるまで送り直さない。
      const images = Object.entries(send).filter(([, v]) => v.data);
      if (!/quota_?bytes/i.test(e.message) || !images.length) throw e;
      for (const [k] of images) delete send[k];
      await remote.set(send);
      for (const [k, v] of images) {
        await remote.set({ [k]: v }).then(() => { send[k] = v; }, () => { failed[k] = mark(k, v); });
      }
    });
  }
  const kept = Object.fromEntries(Object.entries({ ...unsent, ...failed }).filter(([k, m]) => mark(k, now[k]) === m && !send[k]));
  const synced = Object.fromEntries(Object.entries(now).filter(([k]) => !kept[k]));
  await local.set({ synced, unsent: kept });
}

// 続けて届いた変更は、まとめて1回で扱う。
let syncTimer;
function syncSoon() {
  if (!remote) return;
  clearTimeout(syncTimer);
  syncTimer = setTimeout(() => init().then(() => enqueue(syncNow)).catch(() => {}), 1000);
}
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'sync' || (area === 'local' && (changes.items || changes.icons))) syncSoon();
});
