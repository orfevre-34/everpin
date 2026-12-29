const $ = (id) => document.getElementById(id);
const stage = $('stage');
const pin = $('pin');
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const wait = (ms) => new Promise((r) => setTimeout(r, calm.matches ? 0 : ms));
const favicon = (url) => chrome.runtime.getURL(`/_favicon/?pageUrl=${encodeURIComponent(url)}&size=32`);
const shortUrl = (url) => url.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '');

// ---- 状態 ----
let view = { items: [], tabs: new Map(), now: null, nowItem: null, twin: null };
let sheet = null; // null | 'settings' | 登録項目のid
let busy = false; // ピンの動きの途中は、描き直しを終わりまで待つ

async function load() {
  const [{ items = [], settings }, { bind = {} }, pinned, [now]] = await Promise.all([
    chrome.storage.local.get(['items', 'settings']),
    chrome.storage.session.get('bind'),
    chrome.tabs.query({ pinned: true }),
    chrome.tabs.query({ active: true, currentWindow: true }),
  ]);
  const tabs = new Map(pinned.filter((t) => bind[t.id]).map((t) => [bind[t.id], t]));
  const nowItem = items.find((i) => i.id === bind[now?.id]) ?? null;
  // 今のタブとは別の固定タブで、同じページが登録済みなら、その項目。
  const twin = now && !nowItem ? findRegistered(items, tabUrl(now)) ?? null : null;
  view = { items, tabs, now, nowItem, twin, settings: { ...DEFAULTS, ...settings } };
}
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
  el.querySelector('.back').addEventListener('click', () => reset(id));
  el.addEventListener('contextmenu', (e) => { e.preventDefault(); openSheet(id); });
  if (!firstRender) el.classList.add('fresh');
  return el;
}

const set = (node, key, value) => { if (node[key] !== value) node[key] = value; };
const attr = (node, key, value) => { if (node.getAttribute(key) !== value) node.setAttribute(key, value); };

const box = (el) => ({ x: el.offsetLeft, y: el.offsetTop, w: el.offsetWidth, h: el.offsetHeight });
const ease = 'cubic-bezier(.2, 0, 0, 1)';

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
  const before = new Map([...tiles].map(([id, el]) => [id, box(el)]));
  for (const [id, el] of tiles) if (!items.some((i) => i.id === id)) { leave(el); tiles.delete(id); }
  items.forEach((item, n) => {
    if (!tiles.has(item.id)) tiles.set(item.id, makeTile(item.id));
    const el = tiles.get(item.id);
    if ($('tiles').children[n] !== el) $('tiles').insertBefore(el, $('tiles').children[n] ?? null);
    attr(el, 'data-tone', String(item.tone ?? n % TONES));
    el.classList.toggle('away', isAway(item));
    el.classList.toggle('twin', item.id === view.twin?.id);
    set(el.querySelector('b'), 'textContent', item.title);
    attr(el.querySelector('img'), 'src', favicon(item.url));
    attr(el.querySelector('.open'), 'title', item.url);
    attr(el.querySelector('.open'), 'aria-label', `${item.title}のタブを表示`);
    attr(el.querySelector('.menu'), 'aria-label', `${item.title}の操作`);
    attr(el.querySelector('.back'), 'aria-label', `${item.title}を登録URLに戻す`);
  });
  $('empty').hidden = items.length > 0;

  // 位置が変わったタイルは、元の場所から滑らせる。
  if (calm.matches) return;
  for (const [id, el] of tiles) {
    const from = before.get(id);
    if (!from) continue;
    const to = box(el);
    if (from.x === to.x && from.y === to.y) continue;
    el.animate({ transform: [`translate(${from.x - to.x}px, ${from.y - to.y}px)`, 'none'] }, { duration: 220, easing: ease });
  }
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
  attr($('nowIcon'), 'src', favicon(url));
  if (!drag) setPhase(nowItem || view.twin ? 'in' : 'out');
}

function renderSheet() {
  const item = view.items.find((i) => i.id === sheet);
  if (sheet && sheet !== 'settings' && !item) return closeSheet();
  $('sheet').hidden = !sheet;
  $('app').inert = !!sheet;
  $('itemSheet').hidden = !item;
  $('settingsSheet').hidden = sheet !== 'settings';
  attr($('sheet').querySelector('.panel'), 'aria-labelledby', item ? 'sheetTitle' : 'settingsTitle');
  if (item) {
    set($('sheetTitle'), 'textContent', item.title);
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
    $('useCurrent').hidden = !canRegister(url) || input.value === url;
    if (url) {
      attr($('useCurrent').querySelector('img'), 'src', favicon(url));
      set($('useCurrent').querySelector('span'), 'textContent', shortUrl(url));
      attr($('useCurrent'), 'aria-label', `今のURLを入力: ${url}`);
    }
  }
  for (const key of Object.keys(DEFAULTS)) $(key).checked = view.settings[key];
}

async function render() {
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
function offerUndo(item, label, undo) {
  const el = $('undoTemplate').content.firstElementChild.cloneNode(true);
  el.querySelector('img').src = favicon(item.url);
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
  closeSheet();
  if (!(await send({ type: 'setHome', itemId, url })) || before?.url === url) return;
  offerUndo(before, '登録URLの変更を取り消す', () => send({ type: 'setHome', itemId, url: before.url, title: before.title }));
}
async function remove(itemId) {
  if (busy) return;
  const position = view.items.findIndex((i) => i.id === itemId);
  const item = view.items[position];
  if (!item) return;
  const tab = view.tabs.get(itemId);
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
  offerUndo(item, '登録を元に戻す', () => send({ type: 'restore', item, position, tabId: tab?.id, windowId }));
}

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

// ---- 下から出る操作と設定 ----
let returnFocus = null;
function openSheet(which) {
  returnFocus = document.activeElement;
  sheet = which;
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
$('settingsButton').addEventListener('click', () => openSheet('settings'));
$('sheetClose').addEventListener('click', closeSheet);
$('useCurrent').addEventListener('click', () => {
  $('urlInput').value = tabUrl(view.tabs.get(sheet));
  showUrlError('');
  renderSheet();
  $('urlInput').focus({ preventScroll: true });
});
$('doRemove').addEventListener('click', () => remove(sheet));
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape' || !sheet) return;
  e.preventDefault();
  closeSheet();
});
for (const key of Object.keys(DEFAULTS)) {
  $(key).addEventListener('change', (e) => send({ type: 'settings', patch: { [key]: e.target.checked } }));
}

// ---- 起動 ----
chrome.storage.onChanged.addListener(refresh);
chrome.tabs.onUpdated.addListener(refresh);
chrome.tabs.onActivated.addListener(refresh);
// 開いた瞬間は、登録済みのピンが動いて見えないようにする。
stage.classList.add('instant');
render().then(() => requestAnimationFrame(() => stage.classList.remove('instant')));
