// アイコンの選択肢（用意したアイコンと絵文字）の一覧と、画像の読み込み。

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

// 一覧は、初めて表示したときにだけ作る。
function fillGlyphs(box, onPick) {
  if (box.dataset.filled) return;
  box.dataset.filled = 'true';
  box.append(...GLYPHS.map(([name, label]) => {
    const el = document.createElement('button');
    el.setAttribute('aria-label', label);
    el.title = label;
    el.append(Object.assign(document.createElement('img'), { src: `glyphs/${name}.png`, alt: '' }));
    el.addEventListener('click', async () => onPick(await glyphIcon(name)));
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
    el.addEventListener('click', async () => onPick(await emojiIcon(emoji)));
    return el;
  }));
}
