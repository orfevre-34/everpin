// 絵文字や画像から64pxのアイコンを作る処理。パネルと background.js の両方で使う。
const ICON_SIZE = 64;
const ICON_LIMIT = 7000; // 1項目あたりの文字数の上限。同期機能の上限（1項目8,192バイト）に収める。

function drawIcon(paint, size = ICON_SIZE) {
  const canvas = new OffscreenCanvas(size, size);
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

async function dataUrl(canvas, type, quality) {
  const bytes = new Uint8Array(await (await canvas.convertToBlob({ type, quality })).arrayBuffer());
  return `data:${type};base64,${btoa(Array.from(bytes, (b) => String.fromCharCode(b)).join(''))}`;
}
// 上限に収まるまで、画質、大きさの順に落とす。
async function encode(canvas) {
  const png = await dataUrl(canvas, 'image/png');
  if (png.length <= ICON_LIMIT) return png;
  for (const size of [ICON_SIZE, 48, 32]) {
    const c = size === ICON_SIZE ? canvas : drawIcon((x) => x.drawImage(canvas, 0, 0, size, size), size);
    for (const quality of [0.9, 0.75, 0.6]) {
      const webp = await dataUrl(c, 'image/webp', quality);
      if (webp.length <= ICON_LIMIT) return webp;
    }
  }
  return null;
}

const emojiIcon = async (emoji) => ({ emoji, data: await encode(drawEmoji(emoji)) });
