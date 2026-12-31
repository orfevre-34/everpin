// Chromeの同期機能（chrome.storage.sync）で、登録内容を同じアカウントの端末間でそろえる。background.js から読み込む。
// 同期が使えない、または切ってあるブラウザでは、端末内の保存だけで動く。
//
// storage.sync   i:<id>  { url, title, tone }      登録した項目。外したものは { gone: 時刻 }
//                c:<id>  { emoji }、{ glyph }、{ line, color } または { data }  変えたアイコン。元に戻したものは { gone: 時刻 }
//                        絵文字と用意したアイコンは名前だけ、線のアイコンは名前と色だけを送り、受け取った端末が絵を用意する
//                o       [id]                      並び順
// storage.local  agreed: { [key]: mark }   最後にそろえた時点の内容を、比べる形（mark）にしたもの
//                unsent: { [key]: { mine, theirs } }   容量の都合で送れなかった画像
//
// 「最後にそろえた時点」と比べ、この端末で変えたものは送り、ほかの端末で変わったものは受け取る。
// 両方で変えていたら、同期側にあるほうを採る。片方が消し、もう片方が書き換えていたら、残す。
// 内容は一部だけ先に届くことがある。消した印（gone）がない限り、見当たらないだけのものを消されたとはみなさない。
// タブは勝手に開閉しない。届いた項目はパネルに出し、押したときか次の起動時に開く。外された項目は固定だけを外す。

const remote = chrome.storage.sync;
const getWaiting = async () => (await session.get('waiting')).waiting ?? [];
const setWaiting = (waiting) => session.set({ waiting });

// ファイルやほかの拡張機能のページは端末ごとに違うため、送らない。
const canSync = (item) => /^(https?|chrome):/.test(item.url);

const GONE = 'gone';
const GONE_DAYS = 90; // 消した印を残しておく日数
// 比べるときに使う形。題名はページの都合で頻繁に変わるため比べず、項目を送るときに添えるだけにする。
function mark(key, value) {
  if (value === undefined) return undefined;
  if (value.gone) return GONE;
  // 取り出した値のキーは、入れた順に並ぶとは限らないため、キーが2つ以上ある値は順を決めて比べる。
  return JSON.stringify(key.startsWith('i:') ? [value.url, value.tone] : value.line ? [value.line, value.color] : value);
}

async function localState() {
  const icons = await getIcons();
  const items = (await getItems()).filter(canSync);
  const state = { o: items.map((i) => i.id) };
  for (const { id, url, title, tone } of items) {
    state[`i:${id}`] = { url, title, tone };
    if (!icons[id]) continue;
    const { emoji, glyph, line, color, data } = icons[id];
    state[`c:${id}`] = emoji ? { emoji } : glyph ? { glyph } : line ? { line, color } : { data };
  }
  return state;
}

// 同じページが別々の端末で登録されると、idの違う項目が2つできる。届いた側と手元の項目を1つにまとめる。
// どの端末でも同じ結果になるよう、まだ送っていない手元のidは捨て、両方とも送ってあれば小さいidを残す。
async function mergeTwins(there, agreed) {
  const dropped = new Set();
  const mine = await getItems();
  const incoming = Object.keys(there)
    .filter((k) => k.startsWith('i:') && !there[k].gone && !agreed[k] && !mine.some((i) => i.id === k.slice(2)))
    .sort();
  for (const { id, url } of mine) {
    const at = incoming.findIndex((k) => pageKey(there[k].url) === pageKey(url));
    if (at < 0) continue;
    const twin = incoming.splice(at, 1)[0].slice(2);
    const sent = !!there[`i:${id}`]?.url;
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
  if (value.gone) {
    if (!item) return;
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
  if (value.gone) return clearIcon(id, tabIds);
  const { emoji, glyph, line, color, data } = value;
  await saveIcon(id, emoji ? await emojiIcon(emoji) : glyph ? await glyphIcon(glyph) : line ? await lineIcon(line, color) : { data });
  for (const tabId of tabIds) await paintTab(tabId);
}
async function receiveOrder(ids) {
  const items = await getItems();
  const next = rearrange(items, ids.map((id) => items.find((i) => i.id === id)).filter(Boolean));
  if (!next.some((i, n) => i !== items[n])) return;
  await setItems(next);
  await moveTabs();
}

// 手元の GLYPHS と LINES にない名前は、まだ届いていないものとして扱う。新しいバージョンで絵を増やしても壊れないようにする。
const isLine = (value) => Object.hasOwn(LINES, value?.line ?? '') && /^#[0-9a-f]{6}$/i.test(value.color);
const isValid = (key, value) =>
  key === 'o' ? Array.isArray(value)
  : /^[ic]:/.test(key) && value?.gone ? typeof value.gone === 'number'
  : key.startsWith('i:') ? typeof value?.url === 'string' && canRegister(value.url)
  : key.startsWith('c:') ? typeof value?.emoji === 'string' || GLYPHS.some(([name]) => name === value?.glyph) || isLine(value) || /^data:image\//.test(value?.data ?? '')
  : false;

async function syncNow() {
  const there = Object.fromEntries(Object.entries(await remote.get(null)).filter(([k, v]) => isValid(k, v)));
  const { agreed: old = {}, unsent = {} } = await local.get(['agreed', 'unsent']);
  const dropped = await mergeTwins(there, old);
  const here = await localState();
  const agreed = {};
  const changed = [];

  const keys = new Set([...Object.keys(old), ...Object.keys(here), ...Object.keys(there)]);
  keys.delete('o');
  // 項目を先に、そのアイコンを後に扱う。
  for (const key of [...keys].sort().reverse()) {
    const id = key.slice(2);
    const isItem = key.startsWith('i:');
    if (dropped.has(id) || (!isItem && !here[`i:${id}`] && !there[key])) continue;
    const b = old[key];
    const t = mark(key, there[key]);
    // 前はあって今はないなら、この端末で消したもの。
    const h = mark(key, here[key]) ?? (b && GONE);
    if (b) agreed[key] = b;
    if (h === t) {
      if (t) agreed[key] = t;
    } else if (unsent[key] && unsent[key].mine === h && unsent[key].theirs === t) {
      continue;
    } else if (t === undefined) {
      if (h === GONE && b === GONE) delete agreed[key]; // 古くなって片付けられた印
      // 同期側にないだけなら、まだ届いていないとみなして待つ。並び順にもないなら、失われたものなので送り直す。
      else if (h !== b || !there.o || (isItem && !there.o.includes(id))) changed.push(key);
    } else if (h === b || (t !== b && t !== GONE) || b === undefined) {
      await (isItem ? receiveItem : receiveIcon)(id, there[key]);
      agreed[key] = t;
    } else {
      changed.push(key);
    }
  }

  // 並び順。両方で変えていたら同期側の順にし、この端末だけにある項目は元の位置に残す。項目がまだ届いていないidは数えない。
  const order = there.o?.filter((id) => there[`i:${id}`]?.url || here[`i:${id}`]);
  const t = mark('o', order);
  if (order && (t !== old.o || mark('o', here.o) === old.o)) await receiveOrder(order);

  // 受け取った後の内容を基準に、送るものを決める。
  const now = await localState();
  const send = {};
  if (mark('o', now.o) !== t) send.o = now.o;
  for (const key of changed) send[key] = now[key] ?? { gone: Date.now() };
  for (const id of dropped) send[`i:${id}`] = { gone: Date.now() };
  const erase = Object.keys(there).filter((key) => {
    const id = key.slice(2);
    if (there[key].gone) return !send[key] && Date.now() - there[key].gone > GONE_DAYS * 86400000;
    return key.startsWith('c:') && (send[`i:${id}`] ?? there[`i:${id}`])?.gone;
  });
  for (const key of erase) delete send[key];

  if (erase.length) await remote.remove(erase);
  const images = Object.entries(send).filter(([, v]) => v.data);
  for (const [key] of images) delete send[key];
  if (Object.keys(send).length) await remote.set(send);
  // 場所を取る画像は1つずつ送る。合計の上限（約100KB）に入りきらないものはこの端末に留め、変えるまで送り直さない。
  const failed = {};
  for (const [key, value] of images) {
    await remote.set({ [key]: value }).then(
      () => { send[key] = value; },
      (e) => {
        if (!/quota_?bytes/i.test(e.message)) throw e;
        failed[key] = { mine: mark(key, value), theirs: mark(key, there[key]) };
      }
    );
  }
  for (const key of Object.keys(send)) agreed[key] = mark(key, send[key]);
  agreed.o = mark('o', now.o);
  const waiting = Object.entries({ ...unsent, ...failed }).filter(([k, u]) => mark(k, now[k]) === u.mine && !send[k]);
  await local.set({ agreed, unsent: Object.fromEntries(waiting) });
}

// 続けて届いた変更は、まとめて1回で扱う。
let syncTimer;
function syncSoon() {
  if (!remote) return;
  clearTimeout(syncTimer);
  syncTimer = setTimeout(async () => {
    if ((await init()) !== null) enqueue(syncNow).catch(() => {});
  }, 1000);
}
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'sync' || (area === 'local' && (changes.items || changes.icons))) syncSoon();
});
