// タイルの並べ替え。つかんだタイルは指す位置に付いて動き、ほかのタイルは空いた場所へ滑る。
// popup.js の tiles、view、busy、send などを使う。
const COLUMNS = 3;
const CELL_W = 112; // タイル104px + 隙間8px
const CELL_H = 96; // タイル88px + 隙間8px
let press = null; // 押しただけで、まだ動かしていない状態
let sending = 0;

// CSSの grid-auto-flow: dense と同じ規則で、並び順からそれぞれの置き場所を求める。
function slots(spans) {
  const filled = new Set();
  return spans.map((span) => {
    for (let row = 0; ; row++) {
      for (let col = 0; col + span <= COLUMNS; col++) {
        const cells = Array.from({ length: span }, (_, n) => `${row},${col + n}`);
        if (cells.some((c) => filled.has(c))) continue;
        cells.forEach((c) => filled.add(c));
        return { x: col * CELL_W, y: row * CELL_H };
      }
    }
  });
}
const spanOf = (id) => (tiles.get(id).classList.contains('away') ? 2 : 1);

// つかんだタイルをどこへ入れると、今の位置にいちばん近くなるか。僅差では動かさず、行き来するのを防ぐ。
function bestOrder({ id, order }, x, y) {
  const others = order.filter((i) => i !== id);
  const distance = (at) => {
    const next = others.toSpliced(at, 0, id);
    const s = slots(next.map(spanOf))[at];
    return Math.hypot(s.x - x, s.y - y);
  };
  let at = order.indexOf(id);
  let best = distance(at) - 16;
  for (let n = 0; n <= others.length; n++) {
    const d = distance(n);
    if (d < best) [at, best] = [n, d];
  }
  return others.toSpliced(at, 0, id);
}

function applyOrder(order) {
  const before = seen();
  const focused = document.activeElement;
  order.forEach((id, n) => {
    const el = tiles.get(id);
    if ($('tiles').children[n] !== el) $('tiles').insertBefore(el, $('tiles').children[n] ?? null);
  });
  if (document.activeElement !== focused) focused.focus({ preventScroll: true });
  slide(before);
}

function follow() {
  const { el, clientX, clientY, grabX, grabY } = held;
  const area = $('tiles').getBoundingClientRect();
  const view = $('scroll').getBoundingClientRect();
  const { w, h } = box(el);
  const clamp = (v, min, max) => Math.max(min, Math.min(v, Math.max(min, max)));
  // 一覧の外までは運ばない。はみ出すと、切り取られたり、スクロールできる範囲が伸びたりする。
  const x = clamp(clientX - area.left - grabX, -6, area.width - w + 6);
  const y = clamp(clientY - area.top - grabY, Math.max(0, view.top - area.top), Math.min(area.height, view.bottom - area.top) - h);
  const order = bestOrder(held, x, y);
  if (order.join() !== held.order.join()) {
    held.order = order;
    applyOrder(order);
  }
  const home = box(el);
  el.style.transform = `translate(${x - home.x}px, ${y - home.y}px)`;
}

// 端に近づけている間は、一覧を送る。端に近いほど速い。
function autoScroll() {
  if (!held) return;
  const { top, bottom } = $('scroll').getBoundingClientRect();
  const near = (d) => Math.max(0, Math.min(1, (44 - d) / 44));
  const speed = (near(bottom - held.clientY) - near(held.clientY - top)) * 10;
  if (speed) {
    const was = $('scroll').scrollTop;
    $('scroll').scrollTop += speed;
    if ($('scroll').scrollTop !== was) follow();
  }
  requestAnimationFrame(autoScroll);
}

function lift(e) {
  const { id, el, pointerId } = press;
  const now = seen().get(id);
  const area = $('tiles').getBoundingClientRect();
  held = {
    id, el, order: view.items.map((i) => i.id), start: view.items.map((i) => i.id),
    grabX: press.x - area.left - now.x, grabY: press.y - area.top - now.y, clientX: e.clientX, clientY: e.clientY,
  };
  busy = true;
  el.sliding?.cancel();
  el.classList.add('held');
  $('tiles').classList.add('sorting');
  // タイル自体は並べ替えで動かすため、動かない親で受ける。
  $('tiles').setPointerCapture(pointerId);
  requestAnimationFrame(autoScroll);
}

async function release(keep) {
  const { id, el, order, start } = held;
  const before = seen();
  held = null;
  press = null;
  el.style.transform = '';
  el.classList.remove('held');
  $('tiles').classList.remove('sorting');
  applyOrder(keep ? order : start);
  // applyOrderは動いた後の位置から測るため、手を離した位置からの動きはここで改めて付ける。
  slide(new Map([[id, before.get(id)]]));
  el.classList.add('settling');
  (el.sliding?.finished ?? Promise.resolve()).catch(() => {}).then(() => el.classList.remove('settling'));
  await commit(keep ? order : start, start);
}

async function commit(order, start) {
  busy = true;
  sending++;
  if (order.join() !== start.join()) await send({ type: 'reorder', ids: order });
  sending--;
  if (sending || held) return;
  busy = false;
  await render();
}

$('tiles').addEventListener('pointerdown', (e) => {
  press = null;
  const el = e.target.closest('.open')?.parentElement;
  if (!el || e.button || busy || e.pointerType === 'touch' || el.classList.contains('leaving')) return;
  const id = [...tiles].find(([, t]) => t === el)[0];
  press = { id, el, pointerId: e.pointerId, x: e.clientX, y: e.clientY };
});
document.addEventListener('pointermove', (e) => {
  if (!press && !held) return;
  if (!held) {
    if (Math.hypot(e.clientX - press.x, e.clientY - press.y) < 5) return;
    if (busy) return void (press = null);
    lift(e);
  }
  held.clientX = e.clientX;
  held.clientY = e.clientY;
  follow();
});
document.addEventListener('pointerup', () => {
  if (held) release(true);
  press = null;
});
document.addEventListener('pointercancel', () => {
  if (held) release(false);
  press = null;
});
$('scroll').addEventListener('scroll', () => held && follow());

// キーボードでは、タイルを選んで Ctrl（MacではCommandも可）+ 矢印。
$('tiles').addEventListener('keydown', (e) => {
  const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -COLUMNS, ArrowDown: COLUMNS }[e.key];
  const el = e.target.closest('.tile');
  if (!step || !el || held || !(e.ctrlKey || e.metaKey) || (busy && !sending)) return;
  e.preventDefault();
  const start = [...$('tiles').children].map((c) => [...tiles].find(([, t]) => t === c)?.[0]).filter(Boolean);
  const id = [...tiles].find(([, t]) => t === el)[0];
  const at = Math.max(0, Math.min(start.length - 1, start.indexOf(id) + step));
  const order = start.filter((i) => i !== id).toSpliced(at, 0, id);
  if (order.join() === start.join()) return;
  applyOrder(order);
  el.scrollIntoView({ block: 'nearest' });
  $('live').textContent = `${at + 1} / ${order.length}`;
  commit(order, start);
});
