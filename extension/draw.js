// 絵文字、画像、用意したアイコン、線のアイコンから64pxのアイコンを作る処理。パネルと background.js の両方で使う。
// 選んだ絵文字、用意したアイコン、線のアイコンの絵は、background.js が makeIcon で作る。パネルは名前を送るだけで、描き終わりを待たない。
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
// 線のアイコン。24×24の座標で描くpathのdで、線の幅は2、塗りはない。名前と読み上げの名前は GLYPHS と同じ。
// 名前は同期データに入るため、公開した後は変えたり消したりしない。
const LINES = {
  home: 'M3 11.5L12 4l9 7.5M5.5 9.5V18a2 2 0 0 0 2 2h9a2 2 0 0 0 2-2V9.5M12 20v-5',
  mail: 'M5 5h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2M3.5 7.5L12 13.5l8.5-6',
  chat: 'M6 4h12a3 3 0 0 1 3 3v7a3 3 0 0 1-3 3h-6l-5 4v-4H6a3 3 0 0 1-3-3V7a3 3 0 0 1 3-3M8 10.5h.01M12 10.5h.01M16 10.5h.01',
  calendar: 'M6 5h12a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2M4 10.5h16M8.5 3v4M15.5 3v4',
  check: 'M6 4h12a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2M8 12.5l3 3l5.5-6.5',
  note: 'M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8zM14 3v5h5M9 13h6M9 17h3.5',
  folder: 'M3 7a2 2 0 0 1 2-2h4.5l2.5 3h7a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z',
  chart: 'M5 20v-6M12 20V9M19 20V4',
  code: 'M7.5 7L2.5 12l5 5M16.5 7l5 5l-5 5M13.5 5l-3 14',
  search: 'M10.5 4a6.5 6.5 0 1 1 0 13a6.5 6.5 0 0 1 0-13M15.5 15.5L20.5 20.5',
  book: 'M12 7C9.5 5 6.5 4.5 3 4.5v13.5c3.5 0 6.5.5 9 2.5c2.5-2 5.5-2.5 9-2.5V4.5c-3.5 0-6.5.5-9 2.5M12 7v13.5',
  play: 'M5 4h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2M10 8.5v7l5.5-3.5z',
  music: 'M9 18V6l11-2v12M6 15a3 3 0 1 1 0 6a3 3 0 0 1 0-6M17 13a3 3 0 1 1 0 6a3 3 0 0 1 0-6',
  photo: 'M9 4.5h6l2 3h2a2 2 0 0 1 2 2V18a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V9.5a2 2 0 0 1 2-2h2zM12 10a3.5 3.5 0 1 1 0 7a3.5 3.5 0 0 1 0-7',
  game: 'M8 6h8a5 5 0 0 1 4.9 4l1 5.5a2.7 2.7 0 0 1-4.7 2.2L15 15H9l-2.2 2.7a2.7 2.7 0 0 1-4.7-2.2l1-5.5A5 5 0 0 1 8 6M8.5 8.8v3.4M6.8 10.5h3.4M15.5 10.5h.01',
  cart: 'M2 4h2.5l2.5 11h11.5L21 7.5H5.3M8.5 20h.01M17 20h.01',
  coin: 'M12 3a9 9 0 1 1 0 18a9 9 0 0 1 0-18M8.5 7.5L12 12l3.5-4.5M12 12v5M9 13.5h6',
  map: 'M12 21.5C8 17.5 5 14 5 10a7 7 0 0 1 14 0c0 4-3 7.5-7 11.5M12 7.5a2.5 2.5 0 1 1 0 5a2.5 2.5 0 0 1 0-5',
  star: 'M12 3l2.7 5.8l6.3.8l-4.6 4.4l1.2 6.3L12 17.2l-5.6 3.1l1.2-6.3L3 9.6l6.3-.8z',
  heart: 'M12 20.5C7 16.5 3 13 3 8.8A4.8 4.8 0 0 1 12 6.5A4.8 4.8 0 0 1 21 8.8C21 13 17 16.5 12 20.5',
  sparkle: 'M10 6c.8 4.5 2.5 6.2 7 7c-4.5.8-6.2 2.5-7 7c-.8-4.5-2.5-6.2-7-7c4.5-.8 6.2-2.5 7-7M18.5 3v5M16 5.5h5',
  cup: 'M4 9h13v6a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5zM17 10.5h1.5a2.5 2.5 0 0 1 0 5H17M8.5 3v2.5M12.5 3v2.5',
  gear: 'M18.7 10.3L21.2 10.4L21.2 13.6L18.7 13.7L17.9 15.6L19.6 17.3L17.3 19.6L15.6 17.9L13.7 18.7L13.6 21.2L10.4 21.2L10.3 18.7L8.4 17.9L6.7 19.6L4.4 17.3L6.1 15.6L5.3 13.7L2.8 13.6L2.8 10.4L5.3 10.3L6.1 8.4L4.4 6.7L6.7 4.4L8.4 6.1L10.3 5.3L10.4 2.8L13.6 2.8L13.7 5.3L15.6 6.1L17.3 4.4L19.6 6.7L17.9 8.4zM12 9a3 3 0 1 1 0 6a3 3 0 0 1 0-6',
  cloud: 'M7 19.5a4.5 4.5 0 0 1-.6-8.96a6 6 0 0 1 11.5 1.06A4 4 0 0 1 17.5 19.5zM14.5 4.2a4.5 4.5 0 0 1 6 5.5',
  people: 'M9 4.5a3.5 3.5 0 1 1 0 7a3.5 3.5 0 0 1 0-7M2.5 20a6.5 5 0 0 1 13 0M16 4.8a3.5 3.5 0 0 1 0 6.4M18.5 15.2a6 5 0 0 1 3 4.8',
  work: 'M5 7.5h14a2 2 0 0 1 2 2V18a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V9.5a2 2 0 0 1 2-2M8.5 7.5V6a2 2 0 0 1 2-2h3a2 2 0 0 1 2 2v1.5M3 13h18',
};
// 線のアイコンに塗れる色。[16進, 名前]。アイコンの色は16進のまま保存と同期をするため、色を増やしても古いバージョンで表示できる。
const LINE_COLORS = [['#7D8590', '灰'], ['#A5714F', '茶'], ['#E0524D', '赤'], ['#DD7323', '橙'], ['#BF8D0C', '黄'], ['#2E9E6B', '緑'], ['#1F9AA8', '青緑'], ['#3B86DB', '青'], ['#9166DB', '紫'], ['#D9568F', '桃']];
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
async function lineIcon(name, color) {
  const canvas = drawIcon((c, s) => {
    c.scale(s / 24, s / 24);
    c.strokeStyle = color;
    c.lineWidth = 2;
    c.lineCap = c.lineJoin = 'round';
    c.stroke(new Path2D(LINES[name]));
  });
  return { line: name, color, data: await encode(canvas) };
}
// { emoji }、{ glyph }、{ line, color } に絵（data）を付ける。画像のようにすでに data があるものは、そのまま返す。
async function makeIcon(icon) {
  const { data, emoji, glyph, line, color } = icon;
  if (data) return icon;
  return emoji ? emojiIcon(emoji) : glyph ? glyphIcon(glyph) : lineIcon(line, color);
}
