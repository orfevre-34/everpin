// アイコンの選択肢（絵文字）と、選んだ絵文字や画像から64pxのアイコンを作る処理。
const ICON_SIZE = 64;
const ICON_LIMIT = 7000; // 1項目あたりの文字数の上限。ブラウザの同期機能の上限（8,192バイト）に収める。

// よく使いそうなものを先頭に置き、残りは種類ごとに並べる。
const FAVORITES = ['✉️', '📅', '💬', '📝', '🎵', '🎬', '📷', '🛒', '💰', '📊', '⚙️', '❤️', '⭐', '☀️', '☁️', '✏️', '✈️', '☎️', '▶️', '🏠', '📚'];
const RANGES = [
  [0x1f4a1, 0x1f5ff], [0x1f300, 0x1f393], [0x1f3a0, 0x1f3ff], [0x1f680, 0x1f6ff], [0x1f400, 0x1f4a0],
  [0x1f600, 0x1f64f], [0x1f90c, 0x1f9ff], [0x1fa70, 0x1faff], [0x231a, 0x2b55], [0x1f7e0, 0x1f7f0],
];

function drawIcon(paint, size = ICON_SIZE) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  paint(canvas.getContext('2d', { willReadFrequently: true }), size);
  return canvas;
}
function drawEmoji(emoji, size) {
  return drawIcon((c, s) => {
    c.font = `${s}px "Segoe UI Emoji", "Apple Color Emoji", "Noto Color Emoji", sans-serif`;
    const m = c.measureText(emoji);
    const w = m.actualBoundingBoxLeft + m.actualBoundingBoxRight;
    const h = m.actualBoundingBoxAscent + m.actualBoundingBoxDescent;
    const k = s / Math.max(w, h, 1);
    c.setTransform(k, 0, 0, k, s / 2, s / 2);
    c.fillText(emoji, (m.actualBoundingBoxLeft - m.actualBoundingBoxRight) / 2, (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2);
  }, size);
}
// 端末に字形のない絵文字は、色のない四角になる。色が付いていれば表示できるとみなす。
function hasGlyph(emoji) {
  const { data } = drawEmoji(emoji, 16).getContext('2d').getImageData(0, 0, 16, 16);
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] > 40 && Math.max(data[i], data[i + 1], data[i + 2]) - Math.min(data[i], data[i + 1], data[i + 2]) > 24) return true;
  }
  return false;
}

// 上限に収まるまで、画質、大きさの順に落とす。
function encode(canvas) {
  const png = canvas.toDataURL('image/png');
  if (png.length <= ICON_LIMIT) return png;
  for (const size of [ICON_SIZE, 48, 32]) {
    const c = size === ICON_SIZE ? canvas : drawIcon((x) => x.drawImage(canvas, 0, 0, size, size), size);
    for (const quality of [0.9, 0.75, 0.6]) {
      const webp = c.toDataURL('image/webp', quality);
      if (webp.length <= ICON_LIMIT) return webp;
    }
  }
  return null;
}

const emojiIcon = (emoji) => ({ emoji, data: encode(drawEmoji(emoji)) });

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
    const data = encode(canvas);
    return data && { data };
  } catch {
    return null;
  } finally {
    URL.revokeObjectURL(url);
  }
}

// 一覧は、初めて開いたときにだけ作る。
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
    el.addEventListener('click', () => onPick(emojiIcon(emoji)));
    return el;
  }));
}
