// background.js と popup.js の両方で使う定義。
const tabUrl = (tab) => tab.pendingUrl || tab.url || '';
const canRegister = (url) =>
  /^(https?|file|chrome|chrome-extension):/.test(url) && !/^chrome:\/\/(newtab|new-tab-page)/.test(url);
// 入力された文字をURLに整える。「example.com」のように先頭を省いた形も受け付ける。登録できなければnull。
function parseUrl(text) {
  const s = text.trim();
  if (!s || /\s/.test(s)) return null;
  const url = /^[a-z][a-z\d+.-]*:\/\//i.test(s) ? s : `https://${s}`;
  try {
    const { href, username, hostname } = new URL(url);
    if (!canRegister(href)) return null;
    // 「あああ」のような、サイト名とは考えにくい入力を弾く。
    if (url !== s && (username || (!/[.:]/.test(hostname) && hostname !== 'localhost'))) return null;
    return href;
  } catch {
    return null;
  }
}
// 登録URLが別のURLへ転送されるサイトでは、転送先（landed）も登録URLと同じに扱う。
const isHome = (item, url) => url === item.url || url === item.landed;
// 登録済みかどうかの判定に使う形。? 以降と # 以降は無視し、それより前は完全一致とする（サブパスは別のページ）。
const pageKey = (url) => url.replace(/[?#].*$/s, '');
// urlと同じページをすでに登録している項目。exceptIdの項目は除く。
const findRegistered = (items, url, exceptId) =>
  items.find((i) => i.id !== exceptId && pageKey(i.url) === pageKey(url));
// アイコンの差し替えに許可が必要なサイト。転送される場合は転送先も含む。http(s)以外のページは差し替えられない。
const iconSites = (item) => [
  ...new Set(
    [item.url, item.landed]
      .filter((u) => /^https?:/.test(u ?? ''))
      .map((u) => new URL(u))
      .map(({ protocol, hostname }) => `${protocol}//${hostname}/*`)
  ),
];
// 許可を求める前に見せる文。Chromeの許可の画面と同じ言い方で、対象のサイトと目的を伝える。
const accessNote = (item) => {
  const hosts = [...new Set(iconSites(item).map((site) => site.split('/')[2]))].join('、');
  return `アイコンを変えるには、${hosts} のデータの読み取りと変更の許可が必要です（このサイトのみ）。`;
};
const PRIVACY_URL = 'https://everpin.orfevre.xyz/privacy/'; // 同意の画面のリンク先
const TONES = 6; // popup.css の data-tone の数
