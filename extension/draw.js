// 絵文字、画像、用意したアイコンから64pxのアイコンを作る処理。パネルと background.js の両方で使う。
const ICON_SIZE = 64;
const ICON_LIMIT = 7000; // 1項目あたりの文字数の上限。同期機能の上限（1項目8,192バイト）に収める。

// 用意したアイコン。glyphs/<名前>.png と、読み上げと吹き出しに使う名前。
// 名前は同期データに入るため、公開した後は変えたり消したりしない。
const GLYPHS = [
  ['home', '家'], ['mail', 'メール'], ['chat', 'チャット'], ['calendar', 'カレンダー'], ['check', 'チェックリスト'], ['note', 'メモ'],
  ['folder', 'フォルダ'], ['chart', 'グラフ'], ['code', 'コード'], ['search', '検索'], ['book', '本'], ['play', '動画'], ['music', '音楽'],
  ['photo', 'カメラ'], ['game', 'ゲーム'], ['cart', 'カート'], ['coin', 'お金'], ['map', '地図'], ['star', '星'], ['heart', 'ハート'],
  ['sparkle', 'きらめき'], ['cup', 'カップ'], ['gear', '歯車'], ['cloud', '天気'], ['people', '人'], ['work', '仕事'],
];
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

async function blobUrl(blob) {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  return `data:${blob.type};base64,${btoa(Array.from(bytes, (b) => String.fromCharCode(b)).join(''))}`;
}
const dataUrl = async (canvas, type, quality) => blobUrl(await canvas.convertToBlob({ type, quality }));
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
// service workerはSVGを画像として読めないため、同梱のPNGを使う。
async function glyphIcon(name) {
  const res = await fetch(chrome.runtime.getURL(`glyphs/${name}.png`));
  return { glyph: name, data: await blobUrl(await res.blob()) };
}
