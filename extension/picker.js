// アイコンの選択肢（用意したアイコン、線のアイコン、絵文字）の一覧と、画像の読み込み。

// よく使いそうなものを先頭に置き、残りは種類ごとに並べる。
const FAVORITES = ['✉️', '📅', '💬', '📝', '🎵', '🎬', '📷', '🛒', '💰', '📊', '⚙️', '❤️', '⭐', '☀️', '☁️', '✏️', '✈️', '☎️', '▶️', '🏠', '📚'];
const RANGES = [
  [0x1f4a1, 0x1f5ff], [0x1f300, 0x1f393], [0x1f3a0, 0x1f3ff], [0x1f680, 0x1f6ff], [0x1f400, 0x1f4a0],
  [0x1f600, 0x1f64f], [0x1f90c, 0x1f9ff], [0x1fa70, 0x1faff], [0x231a, 0x2b55], [0x1f7e0, 0x1f7f0],
];

// 縦横比を保ち、余白は透明にする。読み込めない画像ならnull。
async function imageIcon(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    // 大きさの指定がないSVGは0になることがある。
    const w = img.naturalWidth || ICON_SIZE;
    const h = img.naturalHeight || ICON_SIZE;
    const canvas = drawIcon((c, s) => {
      const k = s / Math.max(w, h);
      c.imageSmoothingQuality = 'high';
      c.drawImage(img, (s - w * k) / 2, (s - h * k) / 2, w * k, h * k);
    });
    const data = await encode(canvas);
    return data && { data };
  } catch {
    return null;
  } finally {
    URL.revokeObjectURL(url);
  }
}

// 一覧は、初めて表示したときにだけ作る。onPick には選んだ内容だけを渡す（draw.js の makeIcon）。
function fillGlyphs(box, onPick) {
  if (box.dataset.filled) return;
  box.dataset.filled = 'true';
  box.append(...GLYPHS.map(([name, label]) => {
    const el = document.createElement('button');
    el.setAttribute('aria-label', label);
    el.title = label;
    el.append(Object.assign(document.createElement('img'), { src: `glyphs/${name}.png`, alt: '' }));
    el.addEventListener('click', () => onPick({ glyph: name }));
    return el;
  }));
}

// 色の行と、線画の一覧。選んでいる色は、パネルが box.dataset.color に入れる。
function fillLines(box, onPick, onColor) {
  if (box.dataset.filled) return;
  box.dataset.filled = 'true';
  const [colors, list] = box.children;
  colors.append(...LINE_COLORS.map(([color, label]) => {
    const el = document.createElement('button');
    el.setAttribute('role', 'radio');
    el.setAttribute('aria-label', label);
    el.title = label;
    el.value = color;
    el.style.color = color;
    el.addEventListener('click', () => onColor(color));
    return el;
  }));
  // ラジオボタンの操作にそろえ、矢印キーで移った先をそのまま選ぶ。端では反対側へ回る。
  colors.addEventListener('keydown', (e) => {
    const step = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[e.key];
    if (!step) return;
    e.preventDefault();
    const all = [...colors.children];
    const next = all[(all.indexOf(e.target) + step + all.length) % all.length];
    next.focus();
    next.click();
  });
  list.append(...GLYPHS.map(([name, label]) => {
    const el = document.createElement('button');
    el.setAttribute('aria-label', label);
    el.title = label;
    el.innerHTML = `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="${LINES[name]}"/></svg>`;
    el.addEventListener('click', () => onPick({ line: name, color: box.dataset.color }));
    return el;
  }));
}

function fillEmoji(box, onPick) {
  if (box.dataset.filled) return;
  box.dataset.filled = 'true';
  const list = new Set(FAVORITES);
  for (const [from, to] of RANGES) {
    for (let code = from; code <= to; code++) {
      const s = String.fromCodePoint(code);
      if (!/^\p{Emoji_Presentation}$/u.test(s) || /\p{Emoji_Modifier}/u.test(s)) continue;
      if (code >= 0x1f6d5 && !hasGlyph(s)) continue; // 比較的新しい絵文字は、端末に字形があるか確かめる
      list.add(s);
    }
  }
  box.append(...[...list].map((emoji) => {
    const el = document.createElement('button');
    el.textContent = el.value = emoji;
    el.addEventListener('click', () => onPick({ emoji }));
    return el;
  }));
}
