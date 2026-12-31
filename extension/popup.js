const $ = (id) => document.getElementById(id);
const stage = $('stage');
const pin = $('pin');
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const wait = (ms) => new Promise((r) => setTimeout(r, calm.matches ? 0 : ms));
const favicon = (url) => chrome.runtime.getURL(`/_favicon/?pageUrl=${encodeURIComponent(url)}&size=32`);
const shortUrl = (url) => url.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '');

// ---- 状態 ----
let view = { items: [], icons: {}, locked: new Set(), tabs: new Map(), now: null, nowItem: null, twin: null };
let sheet = null; // null | 登録項目のid
let held = null; // つかんでいるタイル: { id, el, order, start, grabX, grabY, clientX, clientY }（reorder.js）
let busy = false; // ピンやタイルの動きの途中は、描き直しを終わりまで待つ

async function load() {
  const [{ items = [], icons = {} }, { bind = {} }, pinned, [now]] = await Promise.all([
    chrome.storage.local.get(['items', 'icons']),
    chrome.storage.session.get('bind'),
    chrome.tabs.query({ pinned: true }),
    chrome.tabs.query({ active: true, currentWindow: true }),
  ]);
  const tabs = new Map(pinned.filter((t) => bind[t.id]).map((t) => [bind[t.id], t]));
  const nowItem = items.find((i) => i.id === bind[now?.id]) ?? null;
  // 今のタブとは別の固定タブで、同じページが登録済みなら、その項目。タブがまだない項目は、ピンを刺すとそのタブになる。
  const twin = (now && !nowItem && findRegistered(items.filter((i) => tabs.has(i.id)), tabUrl(now))) || null;
  // アイコンを変えてあるのに、サイトへの許可がなくタブに反映できていない項目。
  const locked = new Set();
  await Promise.all(items.map(async ({ id }, n) => {
    const origins = iconSites(items[n]);
    if (icons[id] && origins.length && !(await chrome.permissions.contains({ origins }))) locked.add(id);
  }));
  view = { items, icons, locked, tabs, now, nowItem, twin };
}
const iconOf = (item) => view.icons[item.id]?.data ?? favicon(item.url);
const isAway = (item) => {
  const tab = view.tabs.get(item.id);
  return !!tab && !isHome(item, tabUrl(tab));
};

async function send(msg) {
  const res = await chrome.runtime.sendMessage(msg);
  if (!res?.ok) {
    console.warn('[Everpin]', msg.type, res?.error);
    fail();
  }
  return !!res?.ok;
}

// ---- 描画 ----
// タイルは項目ごとに同じ要素を使い回す。作り直すと、押している途中のクリックが失われる。
const tiles = new Map();
let firstRender = true;

function makeTile(id) {
  const el = $('tileTemplate').content.firstElementChild.cloneNode(true);
  el.querySelector('.open').addEventListener('click', () => openTab(id));
  el.querySelector('.menu').addEventListener('click', () => openSheet(id));
  el.querySelector('.allow').addEventListener('click', () => openSheet(id));
  el.querySelector('.back').addEventListener('click', () => reset(id));
  el.addEventListener('contextmenu', (e) => { e.preventDefault(); openSheet(id); });
  if (!firstRender) el.classList.add('fresh');
  return el;
}

const set = (node, key, value) => { if (node[key] !== value) node[key] = value; };
const attr = (node, key, value) => { if (node.getAttribute(key) !== value) node.setAttribute(key, value); };

const box = (el) => ({ x: el.offsetLeft, y: el.offsetTop, w: el.offsetWidth, h: el.offsetHeight });
const ease = 'cubic-bezier(.2, 0, 0, 1)';

// 今見えている位置。滑っている途中なら、その分も含む。
const seen = () => new Map([...tiles].map(([id, el]) => {
  const { x, y } = box(el);
  const { m41, m42 } = new DOMMatrix(getComputedStyle(el).transform);
  return [id, { x: x + m41, y: y + m42 }];
}));
function slide(before) {
  for (const [id, el] of tiles) {
    const from = before.get(id);
    if (!from || calm.matches || el === held?.el) continue;
    const to = box(el);
    if (Math.abs(from.x - to.x) < 0.5 && Math.abs(from.y - to.y) < 0.5) continue;
    el.sliding?.cancel();
    el.sliding = el.animate({ transform: [`translate(${from.x - to.x}px, ${from.y - to.y}px)`, 'none'] }, { duration: 220, easing: ease });
  }
}

// 外したタイルはその場で小さく消し、並びからは先に抜く。
function leave(el) {
  const { x, y, w, h } = box(el);
  Object.assign(el.style, { left: `${x}px`, top: `${y}px`, width: `${w}px`, height: `${h}px` });
  el.classList.add('leaving');
  $('tiles').append(el);
  el.animate({ opacity: 0, transform: calm.matches ? 'none' : 'scale(.85)' }, { duration: 160, easing: 'ease-in', fill: 'forwards' })
    .finished.then(() => el.remove());
}

function renderTiles() {
  const { items } = view;
  const before = seen();
  for (const [id, el] of tiles) if (!items.some((i) => i.id === id)) { leave(el); tiles.delete(id); }
  items.forEach((item, n) => {
    if (!tiles.has(item.id)) tiles.set(item.id, makeTile(item.id));
    const el = tiles.get(item.id);
    if ($('tiles').children[n] !== el) $('tiles').insertBefore(el, $('tiles').children[n] ?? null);
    attr(el, 'data-tone', String(item.tone ?? n % TONES));
    el.classList.toggle('away', isAway(item));
    el.classList.toggle('waiting', !view.tabs.has(item.id));
    el.classList.toggle('locked', view.locked.has(item.id));
    el.classList.toggle('twin', item.id === view.twin?.id);
    set(el.querySelector('b'), 'textContent', item.title);
    attr(el.querySelector('img'), 'src', iconOf(item));
    attr(el.querySelector('.open'), 'title', item.url);
    attr(el.querySelector('.open'), 'aria-label', `${item.title}のタブを表示`);
    attr(el.querySelector('.menu'), 'aria-label', `${item.title}の操作`);
    attr(el.querySelector('.allow'), 'aria-label', `${item.title}のアイコンに必要な許可を見る`);
    attr(el.querySelector('.back'), 'aria-label', `${item.title}を登録URLに戻す`);
  });
  $('empty').hidden = items.length > 0;

  // 位置が変わったタイルは、元の場所から滑らせる。
  slide(before);
}

function setPhase(phase) {
  stage.dataset.phase = phase;
  const duplicate = phase === 'in' && !view.nowItem && !!view.twin;
  const blocked = phase === 'out' && !canRegister(view.now ? tabUrl(view.now) : '');
  stage.classList.toggle('duplicate', duplicate);
  stage.classList.toggle('blocked', blocked);
  pin.disabled = duplicate || blocked;
  attr(pin, 'aria-label', duplicate ? 'すでに留めてあります' : phase === 'out' ? 'ピンを刺して登録する' : 'ピンを抜いて登録を外す');
  attr(pin, 'aria-pressed', String(phase !== 'out'));
  attr($('card'), 'aria-label', duplicate ? '留めてあるタブへ移動' : view.now?.title || '今見ているページ');
  $('card').tabIndex = duplicate ? 0 : -1;
}

function renderNow() {
  const { now, nowItem } = view;
  const url = now ? tabUrl(now) : '';
  set($('nowTitle'), 'textContent', now?.title || url || 'ページがありません');
  set($('nowUrl'), 'textContent', shortUrl(url));
  attr($('nowUrl'), 'title', url);
  attr($('nowIcon'), 'src', nowItem ? view.icons[nowItem.id]?.data ?? favicon(url) : favicon(url));
  if (!drag) setPhase(nowItem || view.twin ? 'in' : 'out');
}

function renderSheet() {
  const item = view.items.find((i) => i.id === sheet);
  if (sheet && !item) return closeSheet();
  $('sheet').hidden = !sheet;
  $('app').inert = !!sheet;
  if (item) {
    set($('sheetTitle'), 'textContent', item.title);
    attr($('iconButton').querySelector('img'), 'src', iconOf(item));
    attr($('iconButton'), 'aria-expanded', String(picking));
    $('iconButton').disabled = !iconSites(item).length;
    $('iconAccess').hidden = !picking && !view.locked.has(item.id);
    set($('accessNote'), 'textContent', accessNote(item));
    $('iconAllow').hidden = !view.locked.has(item.id);
    $('iconReset').hidden = !view.icons[item.id];
    $('iconPicker').hidden = !picking;
    for (const [tabId, listId] of PICKER_TABS) {
      const on = listId === pickerList;
      attr($(tabId), 'aria-selected', String(on));
      $(tabId).tabIndex = on ? 0 : -1;
      $(listId).hidden = !on;
    }
    showColor();
    $('urlForm').hidden = picking;
    // 入力の途中で描き直しが来ても、書きかけの文字は残す。
    const input = $('urlInput');
    if (input.dataset.saved !== `${item.id} ${item.url}`) {
      input.dataset.saved = `${item.id} ${item.url}`;
      input.value = item.url;
      showUrlError('');
    }
    $('urlSave').disabled = input.value.trim() === item.url;
    // 登録URLから離れているときは、今のURLを入力の候補として出す。
    const url = isAway(item) ? tabUrl(view.tabs.get(item.id)) : '';
    $('useCurrent').hidden = picking || !canRegister(url) || input.value === url;
    if (url) {
      attr($('useCurrent').querySelector('img'), 'src', favicon(url));
      set($('useCurrent').querySelector('span'), 'textContent', shortUrl(url));
      attr($('useCurrent'), 'aria-label', `今のURLを入力: ${url}`);
    }
  }
}

// 同意するまでは、開いているページも調べない。
async function askConsent() {
  const { consent } = await chrome.storage.local.get('consent');
  $('consent').hidden = !!consent;
  $('app').hidden = !consent;
  return !consent;
}

async function render() {
  if (await askConsent()) return;
  await load();
  if (busy) return;
  renderTiles();
  renderNow();
  renderSheet();
  firstRender = false;
}
// 続けて届いた変更は1回の描画にまとめる。
let timer = null;
const refresh = () => { timer ??= setTimeout(() => { timer = null; render(); }, 30); };

// ---- 取り消しと失敗 ----
let toastTimer;
function show(el, ms) {
  clearTimeout(toastTimer);
  $('toastArea').replaceChildren(el);
  toastTimer = setTimeout(() => $('toastArea').replaceChildren(), ms);
}
function fail() {
  const el = document.createElement('div');
  el.className = 'toast';
  el.textContent = '失敗しました';
  show(el, 2600);
}
// 直前の操作を取り消すボタン。何が戻るかは、そのページのアイコンで示す。
function offerUndo(item, icon, label, undo) {
  const el = $('undoTemplate').content.firstElementChild.cloneNode(true);
  el.querySelector('img').src = icon?.data ?? favicon(item.url);
  el.setAttribute('aria-label', label);
  el.addEventListener('click', () => { $('toastArea').replaceChildren(); undo(); });
  show(el, 6000);
}

// ---- 操作 ----
async function openTab(itemId) {
  const { id: windowId } = await chrome.windows.getCurrent();
  if (await send({ type: 'open', itemId, windowId })) window.close();
}
async function reset(itemId) {
  closeSheet();
  await send({ type: 'reset', itemId });
}
async function setHome(itemId, url) {
  const before = view.items.find((i) => i.id === itemId);
  const allowed = !view.locked.has(itemId);
  const icon = view.icons[itemId];
  closeSheet();
  if (!(await send({ type: 'setHome', itemId, url })) || before?.url === url) return;
  offerUndo(before, icon, '登録URLの変更を取り消す', () => {
    if (icon && allowed) allowIcon(before); // 一度許可したサイトなので、通常は確認の画面なしで許可が戻る
    send({ type: 'setHome', itemId, url: before.url, title: before.title });
  });
}
async function remove(itemId) {
  if (busy) return;
  const position = view.items.findIndex((i) => i.id === itemId);
  const item = view.items[position];
  if (!item) return;
  const tab = view.tabs.get(itemId);
  const icon = view.icons[itemId];
  const allowed = !view.locked.has(itemId);
  closeSheet();
  // 応答を待たずにピンを抜く。待つと、手を離したピンが一度カードへ戻ってしまう。
  if (view.nowItem?.id === itemId) {
    busy = true;
    setPhase('out');
  }
  const ok = await send({ type: 'remove', itemId });
  busy = false;
  await render();
  if (!ok) return;
  const { id: windowId } = await chrome.windows.getCurrent();
  offerUndo(item, icon, '登録を元に戻す', () => {
    if (icon && allowed) allowIcon(item);
    send({ type: 'restore', item, icon, position, tabId: tab?.id, windowId });
  });
}

// ---- アイコン ----
let picking = false;
const PICKER_TABS = [['glyphTab', 'glyphs'], ['lineTab', 'lines'], ['emojiTab', 'emoji']]; // [タブ, 一覧]
let pickerList = 'glyphs';
let lineColor = LINE_COLORS[0][0]; // 線のアイコンの一覧で選んでいる色
// アイコンを変えるサイトへの許可を求める。許可が得られると、background.js がタブに反映する。
const allowIcon = (item) => {
  const origins = iconSites(item);
  if (origins.length) chrome.permissions.request({ origins }).catch((e) => console.warn('[Everpin]', e)).then(refresh);
};
function pickIcon(icon) {
  const item = view.items.find((i) => i.id === sheet);
  if (!item) return;
  // 許可の画面が出るとパネルが閉じることがあるため、先に保存を頼む。
  send({ type: 'setIcon', itemId: item.id, icon });
  allowIcon(item);
  setPicking(false);
  $('iconButton').classList.add('changed');
}
function setPicking(on) {
  picking = on;
  if (!on) return renderSheet();
  // 開くときは、今のアイコンがある一覧を見せる。線のアイコンなら、色もその色にする。
  const icon = view.icons[sheet];
  lineColor = icon?.line ? icon.color : LINE_COLORS[0][0];
  showList(icon?.emoji ? 'emoji' : icon?.line ? 'lines' : 'glyphs');
}
function showList(listId) {
  pickerList = listId;
  if (listId === 'emoji') fillEmoji($(listId), pickIcon);
  else if (listId === 'lines') fillLines($(listId), pickIcon, pickColor);
  else fillGlyphs($(listId), pickIcon);
  renderSheet();
}
function showColor() {
  $('lines').dataset.color = lineColor;
  $('lineList').style.color = lineColor;
  const radios = [...$('lineColors').children];
  const checked = radios.find((el) => el.value.toLowerCase() === lineColor.toLowerCase());
  for (const el of radios) {
    attr(el, 'aria-checked', String(el === checked));
    el.tabIndex = el === (checked ?? radios[0]) ? 0 : -1; // 一覧にない色でも、キーボードで色の行に移れるようにする
  }
}
// 今のアイコンが線画なら、色を選んだ時点で塗り直す。形は変えず、選ぶ画面は開いたままにする。
async function pickColor(color) {
  lineColor = color;
  renderSheet();
  const item = view.items.find((i) => i.id === sheet);
  const line = view.icons[sheet]?.line;
  if (!item || !line) return;
  const icon = await lineIcon(line, color);
  if (color !== lineColor) return; // 描いている間に、別の色が選ばれた
  // pickIcon と同じく、先に保存を頼む。
  send({ type: 'setIcon', itemId: item.id, icon });
  allowIcon(item);
}
for (const [tabId, listId] of PICKER_TABS) $(tabId).addEventListener('click', () => showList(listId));
$('pickerTabs').addEventListener('keydown', (e) => {
  if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
  e.preventDefault();
  // 端では反対側へ回る。
  const n = PICKER_TABS.findIndex(([, id]) => id === pickerList);
  const [tabId, listId] = PICKER_TABS.at((n + (e.key === 'ArrowRight' ? 1 : -1)) % PICKER_TABS.length);
  showList(listId);
  $(tabId).focus();
});

// 刺す: 持ち上げて運ぶ → 降ろす → 刺さった瞬間にカードが沈み、一覧に加わる
async function stick() {
  if (busy || !view.now) return;
  busy = true;
  setPhase('lift');
  const done = send({ type: 'pin', tabId: view.now.id });
  await wait(200);
  const ok = await done;
  if (ok) {
    setPhase('in');
    stage.classList.add('struck');
    await wait(160);
  }
  busy = false;
  await render();
}
stage.addEventListener('animationend', (e) => { if (e.animationName === 'wave') stage.classList.remove('struck'); });

const toggle = () => (view.nowItem ? remove(view.nowItem.id) : stick());

// ---- ピンをつまむ ----
let drag = null;
let moved = false;
function overCard(e) {
  const b = $('target').getBoundingClientRect();
  return e.clientX > b.left - 12 && e.clientX < b.right + 12 && e.clientY > b.top - 12 && e.clientY < b.bottom + 12;
}
function endDrag() {
  drag = null;
  stage.classList.remove('dragging', 'over');
  pin.style.removeProperty('--dx');
  pin.style.removeProperty('--dy');
}
pin.addEventListener('pointerdown', (e) => {
  if (e.button || busy) return;
  moved = false;
  drag = { x: e.clientX, y: e.clientY };
  pin.setPointerCapture(e.pointerId);
});
pin.addEventListener('pointermove', (e) => {
  if (!drag) return;
  const dx = e.clientX - drag.x;
  const dy = e.clientY - drag.y;
  if (!moved && Math.hypot(dx, dy) < 5) return;
  moved = true;
  stage.classList.add('dragging');
  stage.classList.toggle('over', overCard(e));
  pin.style.setProperty('--dx', `${dx}px`);
  pin.style.setProperty('--dy', `${dy}px`);
});
pin.addEventListener('pointerup', (e) => {
  if (!drag) return;
  const over = overCard(e);
  drag = null;
  // 行き先を決めてから手を離す。順序が逆だと、元の位置へ戻りかける動きが挟まる。
  if (moved && over !== !!view.nowItem) toggle();
  endDrag();
});
pin.addEventListener('pointercancel', endDrag);
// つまんで動かした後に届くclickは無視する。キーボード操作（detailが0）は常に受け付ける。
pin.addEventListener('click', (e) => { if (!moved || !e.detail) toggle(); });

// ---- 下から出る操作 ----
let returnFocus = null;
function openSheet(which) {
  returnFocus = document.activeElement;
  sheet = which;
  picking = false;
  delete $('urlInput').dataset.saved;
  $('toastArea').replaceChildren();
  renderSheet();
  $('sheet').querySelector('.panel').focus({ preventScroll: true });
}
function closeSheet() {
  if (!sheet) return;
  sheet = null;
  $('sheet').hidden = true;
  $('app').inert = false;
  if (returnFocus?.isConnected) returnFocus.focus({ preventScroll: true });
}
function showUrlError(text) {
  set($('urlError'), 'textContent', text);
  attr($('urlInput'), 'aria-invalid', String(!!text));
  if (text) $('urlForm').classList.add('wrong');
}
$('urlForm').addEventListener('animationend', () => $('urlForm').classList.remove('wrong'));
$('urlInput').addEventListener('input', () => {
  showUrlError('');
  renderSheet();
});
$('urlForm').addEventListener('submit', (e) => {
  e.preventDefault();
  const url = parseUrl($('urlInput').value);
  if (!url) return showUrlError('URLが正しくありません');
  const twin = findRegistered(view.items, url, sheet);
  if (twin) return showUrlError('登録済みのURLです');
  setHome(sheet, url);
});
$('card').addEventListener('click', () => stage.classList.contains('duplicate') && openTab(view.twin.id));
$('sheetClose').addEventListener('click', closeSheet);
$('useCurrent').addEventListener('click', () => {
  $('urlInput').value = tabUrl(view.tabs.get(sheet));
  showUrlError('');
  renderSheet();
  $('urlInput').focus({ preventScroll: true });
});
$('iconButton').addEventListener('click', () => setPicking(!picking));
$('iconButton').addEventListener('animationend', () => $('iconButton').classList.remove('changed'));
$('iconAllow').addEventListener('click', () => allowIcon(view.items.find((i) => i.id === sheet)));
$('iconReset').addEventListener('click', () => {
  send({ type: 'setIcon', itemId: sheet });
  setPicking(false);
});
$('iconImage').addEventListener('click', () => {
  const item = view.items.find((i) => i.id === sheet);
  // 画像を選んだ後では許可を求められないため、先に求める。許可の画面でパネルが閉じても、続きはbackground.jsが引き継ぐ。
  chrome.storage.session.set({ wantImage: { itemId: item.id, windowId: view.now.windowId, at: Date.now() } });
  chrome.permissions.request({ origins: iconSites(item) }).then(
    async (ok) => { if (ok && (await send({ type: 'chooseImage' }))) window.close(); },
    fail
  );
});
$('doRemove').addEventListener('click', () => remove(sheet));
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && held) {
    e.preventDefault();
    return release(false);
  }
  if (e.key !== 'Escape' || !sheet) return;
  e.preventDefault();
  if (picking) setPicking(false);
  else closeSheet();
});

// ---- 初回だけの同意 ----
$('privacy').href = PRIVACY_URL;
$('privacy').hidden = !PRIVACY_URL;
$('agree').addEventListener('click', () => send({ type: 'agree' }));

// ---- 起動 ----
chrome.storage.onChanged.addListener(refresh);
chrome.permissions.onAdded.addListener(refresh);
chrome.permissions.onRemoved.addListener(refresh);
chrome.tabs.onUpdated.addListener(refresh);
chrome.tabs.onActivated.addListener(refresh);
// 開いた瞬間は、登録済みのピンが動いて見えないようにする。
stage.classList.add('instant');
render().then(() => requestAnimationFrame(() => stage.classList.remove('instant')));
