const $ = (s, root = document) => root.querySelector(s);
const wait = ms => new Promise(r => setTimeout(r, ms));
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

/* 色と絵柄: 拡張機能の紹介画像と同じ */
const SITES = {
  mail: ['メール', '#3b78c9', '<path d="M4 6h16v12H4zM4 7l8 6l8-6"/>'],
  calendar: ['カレンダー', '#c2643a', '<path d="M4 6h16v14H4zM4 11h16M8 3v5M16 3v5"/>'],
  notes: ['メモ', '#7a5cb8', '<path d="M6 3h8l4 4v14H6zM9 12h6M9 16h6"/>'],
  music: ['音楽', '#b8476b', '<path d="M9 18V6l10-2v12"/><circle cx="7" cy="18" r="2"/><circle cx="17" cy="16" r="2"/>'],
  chat: ['チャット', '#23808e', '<path d="M4 5h16v11h-9l-5 4v-4H4z"/>'],
  recipe: ['レシピ', '#2f8560', '<path d="M4 11h16a8 8 0 0 1-16 0zM8 7V4M12 7V4M16 7V4"/>'],
};
const icon = id => `<svg class="i" viewBox="0 0 24 24" aria-hidden="true">${SITES[id][2]}</svg>`;
const fav = (id, more = '') => `<span class="fav" style="--k:${SITES[id][1]}${more}">${icon(id)}</span>`;
for (const el of document.querySelectorAll('[data-fav]')) el.innerHTML = fav(el.dataset.fav);
for (const el of document.querySelectorAll('[data-icon]')) el.innerHTML = icon(el.dataset.icon);

/* 画面に入ったとき、一度だけ動きを見せる。先に触られたら、何もしない。 */
const touched = new WeakSet();
addEventListener('pointerdown', e => { const s = e.target.closest('.scene'); if (s) touched.add(s); }, true);
addEventListener('keydown', e => { const s = e.target.closest?.('.scene'); if (s) touched.add(s); }, true);
function preview(scene, play) {
  if (calm) return;
  const watch = new IntersectionObserver(async ([entry]) => {
    if (!entry.isIntersecting) return;
    watch.disconnect();
    await wait(700);
    if (!touched.has(scene)) play();
  }, { threshold: .7 });
  watch.observe(scene);
}

/* 冒頭: 引っぱっても、元の場所へ戻る */
{
  const board = $('.board'), card = $('.card');
  const strike = () => { board.classList.remove('lift', 'struck'); void board.offsetWidth; board.classList.add('struck'); };
  for (const el of document.querySelectorAll('.pull')) {
    let from = null;
    el.addEventListener('pointerdown', e => {
      if (e.button) return;
      from = [e.clientX, e.clientY];
      el.setPointerCapture(e.pointerId);
      el.classList.add('held');
      if (el === card) { board.classList.remove('struck'); board.classList.add('lift'); }
    });
    el.addEventListener('pointermove', e => {
      if (!from) return;
      el.style.setProperty('--x', e.clientX - from[0] + 'px');
      el.style.setProperty('--y', e.clientY - from[1] + 'px');
    });
    el.addEventListener('lostpointercapture', async () => {
      if (!from) return;
      from = null;
      el.classList.remove('held');
      el.style.removeProperty('--x');
      el.style.removeProperty('--y');
      if (el !== card) return;
      await wait(calm ? 0 : 340);
      if (!from) strike();
    });
  }
  if (!calm) {
    board.classList.add('lift');
    card.classList.add('held');
    card.style.setProperty('--y', '70vh');
    setTimeout(() => {
      card.classList.remove('held');
      card.style.removeProperty('--y');
      setTimeout(strike, 340);
    }, 250);
  }
}

/* 閉じても消えない */
{
  const scene = $('#close'), strip = $('.strip', scene), page = $('.page', scene), ids = ['mail', 'calendar', 'notes', 'music', 'chat'];
  strip.innerHTML = ids.map(id => `<button class="tab" data-id="${id}" aria-label="${SITES[id][0]}">${fav(id)}</button>`).join('');
  const tabs = [...strip.children];
  let busy = false, now;
  const show = id => {
    now = id;
    for (const t of tabs) t.setAttribute('aria-pressed', t.dataset.id === id);
    page.style.setProperty('--k', SITES[id][1]);
    page.innerHTML = fav(id) + '<div class="bars"><i></i><i></i><i></i></div>';
    page.classList.remove('swap'); void page.offsetWidth; page.classList.add('swap');
  };
  const close = async (id = now) => {
    if (busy) return;
    busy = true;
    const at = ids.indexOf(id), tab = tabs[at], front = id === now;
    tab.classList.add('gone');
    if (front) show(ids[at + 1] ?? ids[at - 1]);
    await wait(650);
    tab.classList.remove('gone');
    if (front) show(id);
    await wait(240);
    busy = false;
  };
  strip.addEventListener('click', e => { const t = e.target.closest('.tab'); if (t && !busy) show(t.dataset.id); });
  strip.addEventListener('mousedown', e => { if (e.button === 1) e.preventDefault(); });
  strip.addEventListener('auxclick', e => { const t = e.target.closest('.tab'); if (e.button === 1 && t) { e.preventDefault(); close(t.dataset.id); } });
  for (const key of scene.querySelectorAll('.key')) key.addEventListener('click', () => close());
  show('notes');
  preview(scene, async () => { const key = $('.key', scene); key.classList.add('down'); await wait(160); key.classList.remove('down'); close(); });
}

/* ワンクリックで元のページへ */
{
  const scene = $('#home');
  const set = home => {
    scene.classList.toggle('home', home);
    $('.go', scene).disabled = home;
  };
  $('.go', scene).addEventListener('click', () => set(true));
  for (const b of scene.querySelectorAll('.view button')) b.addEventListener('click', () => set(false));
  preview(scene, () => set(true));
}

/* 起動時にタブを復元 */
{
  const scene = $('#start'), strip = $('.strip', scene), power = $('.power', scene);
  strip.innerHTML = ['mail', 'calendar', 'notes', 'music', 'chat'].map((id, i) => `<span class="tab${i ? '' : ' on'}">${fav(id)}</span>`).join('');
  const run = async () => {
    if (power.disabled) return;
    power.disabled = true;
    const tabs = [...strip.children];
    scene.classList.add('off');
    for (const t of tabs) t.classList.add('gone');
    await wait(750);
    scene.classList.remove('off');
    await wait(200);
    for (const t of tabs) { t.classList.remove('gone'); await wait(110); }
    power.disabled = false;
  };
  power.addEventListener('click', run);
  preview(scene, run);
}

/* 並べ替え。boxesのどれを動かしても、ほかのboxesとstripが少し遅れてそろう。 */
function sortable(boxes, strip) {
  const ids = Object.keys(SITES);
  let order = ids;
  for (const box of boxes) box.innerHTML = ids.map((id, i) => `<button class="tile" data-id="${id}" style="--tone:var(--t${i})" aria-label="${SITES[id][0]}" aria-keyshortcuts="ArrowLeft ArrowRight">${fav(id)}</button>`).join('');
  if (strip) strip.innerHTML = ids.map(id => fav(id)).join('');
  const place = box => order.forEach((id, i) => {
    const tile = box.children[ids.indexOf(id)];
    tile.style.setProperty('--col', i % 3);
    tile.style.setProperty('--row', Math.floor(i / 3));
  });
  const move = (id, to, box = boxes[0]) => {
    if (order[to] === undefined || order[to] === id) return;
    order = order.filter(o => o !== id);
    order.splice(to, 0, id);
    place(box);
    for (const other of boxes) if (other !== box) setTimeout(place, calm ? 0 : 260, other);
    if (strip) order.forEach((o, i) => strip.children[ids.indexOf(o)].style.setProperty('--n', i));
  };
  boxes.forEach(place);
  if (strip) [...strip.children].forEach((mark, i) => mark.style.setProperty('--n', i));
  for (const box of boxes) for (const tile of box.children) {
    const id = tile.dataset.id;
    let grab = null;
    tile.addEventListener('pointerdown', e => {
      if (e.button) return;
      const t = tile.getBoundingClientRect(), b = box.getBoundingClientRect(), gap = (b.width - t.width * 3) / 2;
      grab = [e.clientX - (t.x - b.x), e.clientY - (t.y - b.y), t.width + gap, t.height + gap];
      tile.style.setProperty('--x', t.x - b.x + 'px');
      tile.style.setProperty('--y', t.y - b.y + 'px');
      tile.setPointerCapture(e.pointerId);
      tile.classList.add('held');
    });
    tile.addEventListener('pointermove', e => {
      if (!grab) return;
      const x = e.clientX - grab[0], y = e.clientY - grab[1];
      tile.style.setProperty('--x', x + 'px');
      tile.style.setProperty('--y', y + 'px');
      const col = Math.min(2, Math.max(0, Math.round(x / grab[2]))), row = Math.min(1, Math.max(0, Math.round(y / grab[3])));
      move(id, row * 3 + col, box);
    });
    tile.addEventListener('lostpointercapture', () => { grab = null; tile.classList.remove('held'); });
    tile.addEventListener('keydown', e => {
      const step = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
      if (step) { e.preventDefault(); move(id, order.indexOf(id) + step, box); }
    });
  }
  return move;
}

/* 好きな順に並べ替え */
{
  const scene = $('#order'), move = sortable([$('.tiles', scene)], $('.strip', scene));
  preview(scene, () => move('recipe', 0));
}

/* どの端末でも同じ並び */
{
  const scene = $('#sync'), move = sortable([...scene.querySelectorAll('.tiles')]);
  preview(scene, () => move('recipe', 0));
}

/* 絵文字も画像もアイコンに */
{
  const scene = $('#icon'), face = $('.face', scene), picks = $('.picks', scene);
  const set = b => {
    for (const o of picks.children) o.setAttribute('aria-pressed', o === b);
    face.innerHTML = b.dataset.fav ? fav('recipe') : `<span>${b.textContent}</span>`;
  };
  picks.addEventListener('click', e => { const b = e.target.closest('button'); if (b) set(b); });
  set(picks.children[0]);
  preview(scene, () => set(picks.children[1]));
}
