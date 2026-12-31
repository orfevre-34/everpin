// Windows用の動作確認。画面を出さない(headless)Chrome(なければEdge)を、毎回新しい一時プロファイルで起動する。
// 普段使うブラウザーのプロファイルには触れない。実行: node test/windows.mjs
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const SOURCE = process.env.EVERPIN_DIR ?? path.resolve(import.meta.dirname, '../extension'); // 確かめる拡張機能
const FROM = process.env.EVERPIN_FROM ?? SOURCE; // 更新前の拡張機能。別のバージョンからの更新を確かめるときに指定する
const CHROME = [process.env.CHROME_PATH, 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find((p) => p && fs.existsSync(p));
let failed = 0;
const eq = (name, got, want) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) failed++;
  console.log(`${Math.round(performance.now() / 1000)}s ${ok ? 'PASS' : 'FAIL'} ${name}${ok ? '' : `\n  got  ${JSON.stringify(got)}\n  want ${JSON.stringify(want)}`}`);
};

const web = http.createServer((q, r) => {
  if (q.url === '/r') return void r.writeHead(302, { location: '/landed' }).end();
  r.setHeader('content-type', 'text/html');
  r.end(`<title>P ${q.url}</title>${q.url}`);
});
await new Promise((r) => web.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${web.address().port}/`;
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'everpin-test-'));
const EXT = `${dir}/everpin`;
fs.cpSync(FROM, EXT, { recursive: true });
fs.mkdirSync(`${dir}/Default`);
fs.writeFileSync(`${dir}/Default/Preferences`, JSON.stringify({
  session: { restore_on_startup: 1 },
}));

let proc, ws, send, extId, asking;
setTimeout(() => {
  console.error('時間切れ');
  spawnSync('taskkill', ['/pid', String(proc?.pid), '/t', '/f']);
  process.exit(1);
}, 170000).unref();
async function launch() {
  fs.rmSync(`${dir}/DevToolsActivePort`, { force: true });
  proc = spawn(CHROME, ['--headless=new', `--user-data-dir=${dir}`, '--remote-debugging-port=0',
    '--enable-unsafe-extension-debugging', '--no-first-run', '--no-default-browser-check',
    // このPCで登録済みのほかの拡張機能が自動で入り、案内のタブを前面に開くと結果が変わるため、外部への通信を止める。
    '--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE 127.0.0.1'], { stdio: 'ignore' });
  let info;
  for (let i = 0; i < 60 && !info; i++) {
    await sleep(250);
    try { info = fs.readFileSync(`${dir}/DevToolsActivePort`, 'utf8').trim().split('\n'); } catch {}
  }
  ws = new WebSocket(`ws://127.0.0.1:${info[0]}${info[1]}`);
  await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
  let n = 0;
  const waiting = new Map();
  ws.onmessage = ({ data }) => {
    const m = JSON.parse(data);
    const w = waiting.get(m.id);
    if (!w) return;
    waiting.delete(m.id);
    m.error ? w[1](Error(m.error.message)) : w[0](m.result);
  };
  send = (method, params = {}, sessionId, limit = 15000) => new Promise((r, j) => {
    waiting.set(++n, [r, j]);
    ws.send(JSON.stringify({ id: n, method, params, sessionId }));
    setTimeout(() => j(Error(`timeout ${method}`)), limit).unref();
  });
  await sleep(1500);
  if (!extId) {
    extId = (await send('Extensions.loadUnpacked', { path: EXT })).id;
    // 開発者モードがオフだと、読み込み直しや再起動のときに拡張機能が無効にされる。一時プロファイルでだけオンにする。
    const { targetId } = await send('Target.createTarget', { url: 'about:blank', background: true });
    const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
    await send('Page.navigate', { url: 'chrome://extensions/' }, sessionId);
    for (let i = 0, on = false; i < 20 && !on; i++) {
      await sleep(250);
      const r = await send('Runtime.evaluate', { expression: 'chrome.developerPrivate.updateProfileConfiguration({ inDeveloperMode: true }).then(() => true)', awaitPromise: true, returnByValue: true }, sessionId);
      on = r.result.value === true;
    }
    await send('Target.closeTarget', { targetId });
  }
  await ready();
}
async function ready() {
  // 起動途中のワーカーに接続すると応答しなくなることがあるため、準備ができたかどうかは拡張機能のページから確かめる。
  await sleep(3000);
  const check = () => inPage(async () => {
    if (!chrome.storage) return 'まだ'; // 拡張機能の読み込みが終わる前に開いた
    for (let i = 0; i < 80; i++) {
      if (document.getElementById('consent')?.hidden === false) return '同意待ち';
      if ((await chrome.storage.session.get('ready')).ready) return true;
      await new Promise((r) => setTimeout(r, 250));
    }
  });
  let ok = 'まだ';
  for (let i = 0; i < 10 && ok === 'まだ'; i++) {
    if (i) await sleep(500);
    ok = await check();
  }
  if (ok !== true && ok !== '同意待ち') throw Error('Everpin did not become ready');
  asking = ok === '同意待ち';
}
// パネルの同意のボタンを押す。
async function agree() {
  asking = !(await inPage(async () => {
    document.getElementById('agree').click();
    for (let i = 0; i < 80; i++) {
      await new Promise((r) => setTimeout(r, 250));
      if ((await chrome.storage.session.get('ready')).ready && !document.getElementById('app').hidden) return true;
    }
  }));
  if (asking) throw Error('同意しても始まらない');
}
async function inPage(fn, page = 'popup.html') {
  const { targetId } = await send('Target.createTarget', { url: `chrome-extension://${extId}/${page}`, background: page === 'popup.html' });
  await sleep(500);
  const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
  const r = await send('Runtime.evaluate', {
    expression: `(async () => { while (document.readyState !== 'complete') await new Promise((r) => setTimeout(r, 50)); return (${fn})(); })()`, awaitPromise: true, returnByValue: true }, sessionId, 25000);
  await send('Target.closeTarget', { targetId }).catch(() => {}); // 自分で閉じるページもある
  if (r.exceptionDetails && fn !== WAKE) throw Error(r.exceptionDetails.exception?.description);
  return r.result.value;
}
// 休止中のワーカーは、拡張機能のページからメッセージを送って起こす。
const WAKE = () => chrome.runtime.sendMessage({ type: 'reset' });
const wake = () => inPage(WAKE);
async function ev(fn, arg, tries = 10) {
  const worker = async () => (await send('Target.getTargets')).targetInfos
    .find((t) => t.type === 'service_worker' && t.url.includes(extId));
  let sw = await worker();
  for (let i = 0; i < 5 && !sw; i++) {
    await wake();
    await sleep(300);
    sw = await worker();
  }
  if (!sw) throw Error('no service worker');
  const { sessionId } = await send('Target.attachToTarget', { targetId: sw.targetId, flatten: true });
  const r = await send('Runtime.evaluate', { expression: `(${fn})(${JSON.stringify(arg)})`, awaitPromise: true, returnByValue: true }, sessionId);
  const error = r.exceptionDetails?.exception?.description;
  if (tries && /chrome is not defined/.test(error)) { // 起動途中のワーカーに接続した。まだ何も実行されていない
    await sleep(300);
    return ev(fn, arg, tries - 1);
  }
  if (r.exceptionDetails) throw Error(error);
  return r.result.value;
}
async function quit() {
  const exited = new Promise((r) => proc.on('exit', r));
  await send('Browser.close').catch(() => {});
  await Promise.race([exited, sleep(8000)]);
  await sleep(500);
}
const pins = async () => (await ev(() => chrome.tabs.query({ pinned: true }))).map((t) => (t.pendingUrl || t.url).replace(base, '')).join();
const items = async () => (await ev(() => getItems())).map((i) => i.url.replace(base, '')).join();
const pin = async (p) => {
  const id = await ev(async (url) => (await chrome.tabs.create({ url })).id, base + p);
  await sleep(600);
  await ev((i) => chrome.tabs.update(i, { pinned: true }).then(() => 0), id);
  await sleep(500);
  return id;
};
const nav = async (id, p) => { await ev(([i, url]) => chrome.tabs.update(i, { url }).then(() => 0), [id, base + p]); await sleep(700); };

try {
  const badge = () => ev(() => chrome.action.getBadgeText({}));
  await launch();
  if (asking) {
    const id = await pin('early');
    await sleep(500);
    eq('同意するまでは登録せず、アイコンに印を付ける', [await items(), await badge()], ['', '!']);
    await ev((i) => chrome.tabs.remove(i), id);
    await sleep(1000);
    eq('同意するまでは、閉じた固定タブを戻さない', await pins(), '');
    await agree();
    eq('同意すると印が消える', await badge(), '');
  }
  const a = await pin('a');
  const b = await pin('b');
  eq('固定すると登録される', await items(), 'a,b');
  await nav(b, 'b/deep');
  await ev((i) => chrome.tabs.remove(i), b);
  await sleep(1500);
  const shown = async () => (await ev(() => chrome.tabs.query({ pinned: true }))).findIndex((t) => t.active);
  eq('閉じると同じ位置に登録URLで開き直し、表示を続ける', [await pins(), await shown()], ['a,b', 1]);
  // 0.2.8までの設定をどちらもオフにした状態から更新する。拡張機能の画面の更新ボタンと同じく、読み込み直す。
  await ev(() => chrome.storage.local.set({ settings: { resetOnStartup: false, activateOnClose: false } }));
  let saved = await ev(() => getItems());
  const consent = () => ev(async () => (await chrome.storage.local.get('consent')).consent ?? null);
  const agreedAt = await consent();
  fs.cpSync(SOURCE, EXT, { recursive: true });
  await ev(() => { setTimeout(() => chrome.runtime.reload(), 100); });
  await ready();
  if (agreedAt) eq('同意済みなら、更新しても再び求めない', [asking, await consent(), await badge()], [false, agreedAt, '']);
  if (asking) {
    // 同意の仕組みがない0.5.1以前からの更新。同意するまでの間に、別のページへ移ったり、タブを閉じたりする。
    eq('更新の直後は同意待ちになり、登録と固定タブは残る', [await ev(() => getItems()), await pins(), await badge()], [saved, 'a,b', '!']);
    await nav(a, 'a/deep');
    await ev(async () => { const [, t] = await chrome.tabs.query({ pinned: true }); await chrome.tabs.remove(t.id); });
    await sleep(1500);
    eq('同意するまでは、登録も固定タブも変えない', [await ev(() => getItems()), await pins()], [saved, 'a/deep']);
    await agree();
    await sleep(1500);
    const lasting = (list) => list.map(({ lastUrl, prevUrl, ...rest }) => rest);
    eq('同意すると、登録がそのまま使え、閉じたタブが戻る', [lasting(await ev(() => getItems())), await pins(), await badge()], [lasting(saved), 'a/deep,b', '']);
    await ev(async () => { const [i] = await getItems(); await actions.reset({ itemId: i.id }); });
    await sleep(800);
    saved = await ev(() => getItems());
  }
  eq('更新しても登録と固定タブが残る',
    [await ev(() => getItems()), await pins(), await ev(() => chrome.runtime.getManifest().version)],
    [saved, 'a,b', JSON.parse(fs.readFileSync(`${SOURCE}/manifest.json`, 'utf8')).version]);
  // 同期。一時プロファイルはアカウントに接続していないため、同期データを直接書き換えて、ほかの端末からの変更を再現する。
  await sleep(2500);
  const cloud = () => ev(async () => { const s = await chrome.storage.sync.get(null); return s.o?.map((id) => s[`i:${id}`]?.url).join(); });
  const inCloud = async () => (await cloud())?.replaceAll(base, '');
  eq('更新前からの登録が同期データに入り、手元は変わらない', [await inCloud(), await ev(() => getItems()), await pins()], ['a,b', saved, 'a,b']);
  await ev(() => chrome.storage.sync.clear());
  await sleep(2500);
  eq('同期データが丸ごと消えても、手元の登録は残り、送り直す', [await inCloud(), await items(), await pins()], ['a,b', 'a,b', 'a,b']);
  await ev(async (url) => {
    const { o } = await chrome.storage.sync.get('o');
    await chrome.storage.sync.set({ 'i:other': { url, title: 'C', tone: 2 }, o: [...o, 'other'] });
  }, `${base}c`);
  await sleep(2500);
  eq('ほかの端末から届いた項目は、登録だけしてタブは開かない', [await items(), await pins()], ['a,b,c', 'a,b']);
  await ev(async () => { const [, t] = await chrome.tabs.query({ pinned: true }); await chrome.tabs.remove(t.id); });
  await sleep(1500);
  eq('届いた項目が未表示でも、閉じたタブは登録URLで戻る', [await items(), await pins()], ['a,b,c', 'a,b']);
  await ev(async () => {
    const { o } = await chrome.storage.sync.get('o');
    await chrome.storage.sync.set({ 'i:other': { gone: Date.now() }, o: o.filter((id) => id !== 'other') });
  });
  await sleep(2500);
  eq('ほかの端末で外した項目は、手元からも外れる', [await items(), await pins(), await inCloud()], ['a,b', 'a,b', 'a,b']);
  // 並び順だけが先に届き、項目がまだ届いていない状態
  await ev(async () => {
    const all = await chrome.storage.sync.get(null);
    await chrome.storage.sync.remove(Object.keys(all).filter((k) => k !== 'o'));
  });
  await sleep(2500);
  eq('並び順だけが届いていても、登録は外れない', [await items(), await pins()], ['a,b', 'a,b']);
  // 届いた項目と同じページを手動で固定した後に閉じる
  await ev(async (url) => {
    const { o } = await chrome.storage.sync.get('o');
    await chrome.storage.sync.set({ 'i:mine': { url, title: 'D', tone: 3 }, o: [...o, 'mine'] });
  }, `${base}d`);
  await sleep(2500);
  const d = await pin('d');
  await ev((i) => chrome.tabs.remove(i), d);
  await sleep(1500);
  eq('届いた項目を手動で固定すると、その項目のタブになり、閉じても戻る', [await items(), await pins(), await ev(async () => (await chrome.storage.session.get('waiting')).waiting.includes('mine'))], ['a,b,d', 'a,b,d', false]);
  await ev(async () => { const [, , t] = await chrome.tabs.query({ pinned: true }); await chrome.tabs.update(t.id, { pinned: false }); });
  await sleep(2500);
  eq('固定を解除すると、同期データに消した印が付く', [await items(), await ev(async () => typeof (await chrome.storage.sync.get('i:mine'))['i:mine']?.gone)], ['a,b', 'number']);
  await nav(a, 'a/deep');
  await ev(async () => { const [i] = await getItems(); await actions.reset({ itemId: i.id }); });
  await sleep(800);
  eq('手動で登録URLに戻す', await pins(), 'a,b');
  // 登録済みのページを別のタブで固定しても、二重に登録しない（? 以降と # 以降の違いは無視する）。
  for (const p of ['b', 'b?x=1#y']) {
    const id = await pin(p);
    const pinned = await ev(async (i) => (await chrome.tabs.get(i)).pinned, id);
    eq(`登録済みのページは二重に固定できない(${p})`, [pinned, await pins(), await items()], [false, 'a,b', 'a,b']);
  }
  const viaPanel = await ev(async (url) => {
    const t = (await chrome.tabs.query({ pinned: false })).find((x) => x.url === url);
    return actions.pin({ tabId: t.id }).then(() => '登録', () => '拒否');
  }, `${base}b`);
  eq('操作パネルからも二重に登録できない', [viaPanel, await items()], ['拒否', 'a,b']);
  const sub = await pin('b/sub');
  eq('サブパスは別のページとして登録できる', await items(), 'a,b,b/sub');
  await ev((i) => chrome.tabs.update(i, { pinned: false }).then(() => 0), sub);
  await sleep(500);
  const ids = () => ev(async () => (await getItems()).map((i) => i.id));
  const before = await ids();
  // ego liteで表示中の固定タブを閉じたときの動き: 隣のタブへ移り、直後に固定タブが休止中のタブに差し替わる。
  // この動きを一度見たブラウザーでは、裏の固定タブの休止も登録URLに戻す。見ていなければ、開いていたページのまま残す。
  const sleepy = () => ev(async () => (await chrome.storage.local.get('sleepy')).sleepy ?? null);
  for (const [wasActive, known] of [[false, false], [true, false], [false, true]]) {
    if (!known) await ev(() => chrome.storage.local.remove('sleepy').then(() => 0));
    let t = (await ev(() => chrome.tabs.query({ pinned: true })))[1];
    await nav(t.id, 'b/deep');
    await ev(async ([i, on]) => {
      const [other] = await chrome.tabs.query({ pinned: false });
      await chrome.tabs.update(on ? i : other.id, { active: true });
    }, [t.id, wasActive]);
    await sleep(500);
    const kind = await ev(async ([i, active]) => {
      let replaced = false;
      const f = () => { replaced = true; };
      chrome.tabs.onReplaced.addListener(f);
      if (active) {
        const [other] = await chrome.tabs.query({ pinned: false });
        await chrome.tabs.update(other.id, { active: true });
      }
      const d = await chrome.tabs.discard(i);
      await new Promise((r) => setTimeout(r, 50));
      chrome.tabs.onReplaced.removeListener(f);
      return { replaced, sameId: d?.id === i };
    }, [t.id, wasActive]);
    await sleep(2000);
    t = (await ev(() => chrome.tabs.query({ pinned: true })))[1];
    console.log('  ', JSON.stringify(kind));
    const left = await ev(async () => (await chrome.tabs.query({})).filter((x) => x.discarded || x.url.endsWith('/deep')).length);
    if (wasActive) eq('egoでの中クリック(表示中のタブ)', [await pins(), await items(), t.active, left, await sleepy()], ['a,b', 'a,b', true, 0, true]);
    else if (known) eq('egoでの中クリック(裏のタブ)', [await pins(), await items(), t.active, left], ['a,b', 'a,b', false, 0]);
    else eq('離れて0.5秒後に休止したタブは、開いていたページのまま残る', [await pins(), await items(), t.active, t.discarded], ['a,b/deep', 'a,b', false, true]);
  }
  eq('重複するページを開いていても、中クリックで登録が外れない', await ids(), before);
  await ev(async () => {
    const [, t] = await chrome.tabs.query({ pinned: true });
    await chrome.tabs.update(t.id, { active: true });
    await new Promise((r) => setTimeout(r, 400));
    await chrome.tabs.remove(t.id);
  });
  await sleep(1500);
  eq('表示中の固定タブが実際に消えるブラウザーでは、休止の扱いを元に戻す', [await pins(), await items(), await sleepy()], ['a,b', 'a,b', null]);
  // 登録URLの編集と、別のURLへ転送される登録URL
  const second = async () => {
    const [, t] = await ev(() => chrome.tabs.query({ pinned: true }));
    const [, i] = await ev(() => getItems());
    const n = await ev(async () => (await chrome.tabs.query({ pinned: true })).length);
    return { id: t.id, item: i.id, state: [i.url, i.landed ?? '', t.url].map((u) => u.replace(base, '')), pinned: n };
  };
  const edit = (item, p) => ev(([itemId, url]) => actions.setHome({ itemId, url }), [item, base + p]);
  let s = await second();
  await edit(s.item, 'r');
  await nav(s.id, 'b/deep');
  await ev(async (i) => {
    await chrome.tabs.update(i, { active: true });
    await new Promise((r) => setTimeout(r, 400));
    const [other] = await chrome.tabs.query({ pinned: false });
    await chrome.tabs.update(other.id, { active: true });
    await chrome.tabs.discard(i);
  }, s.id);
  await sleep(2500);
  s = await second();
  eq('編集した登録URLに戻り、転送先も覚える', [s.state, s.pinned], [['r', 'landed', 'landed'], 2]);
  await ev(async () => {
    const [other] = await chrome.tabs.query({ pinned: false });
    await chrome.tabs.update(other.id, { active: true });
  });
  await sleep(1800);
  await ev((i) => chrome.tabs.discard(i).then(() => 0), s.id);
  await sleep(1500);
  const asleep = await ev(async () => (await chrome.tabs.query({ pinned: true }))[1].discarded);
  eq('転送先で休止した裏のタブはそのままにする', [asleep, await items()], [true, 'a,r']);
  await edit(s.item, 'b');
  // 同期で届いた項目は、次の起動時に開く
  await ev(async (url) => {
    const { o } = await chrome.storage.sync.get('o');
    await chrome.storage.sync.set({ 'i:later': { url, title: 'C', tone: 2 }, o: [...o, 'later'] });
  }, `${base}c`);
  await sleep(2500);
  eq('届いた項目は、起動するまで開かない', [await items(), (await pins()).split(',').length], ['a,b,c', 2]);
  await nav(a, 'a/deep');
  await sleep(2500);
  await quit();
  // 許可の画面は自動では操作できない。ここから先は、一時的な写しの側だけ、サイトへの許可を与えた状態にする。
  const manifest = JSON.parse(fs.readFileSync(`${EXT}/manifest.json`, 'utf8'));
  fs.writeFileSync(`${EXT}/manifest.json`, JSON.stringify({ ...manifest, host_permissions: ['http://127.0.0.1/*'] }));
  await launch();
  for (let i = 0; i < 20 && (await pins()) !== 'a,b,c'; i++) await sleep(500); // 照合は、起動からしばらく後に行われる
  eq('再起動後も固定タブと登録が残り、届いた項目も開く', [await pins(), await items()], ['a,b,c', 'a,b,c']);
  await ev(async () => { const [, , t] = await chrome.tabs.query({ pinned: true }); await chrome.tabs.update(t.id, { pinned: false }); });
  await sleep(700);
  // 全ウィンドウを閉じて開き直したときと同じ照合
  await nav((await ev(() => chrome.tabs.query({ pinned: true })))[0].id, 'a/deep');
  await ev(() => enqueue(() => reconcile({ startup: true, reset: true })));
  await sleep(800);
  eq('起動時の照合で登録URLに戻す', [await pins(), await items()], ['a,b', 'a,b']);
  // 並べ替え
  await ev(async () => { const ids = (await getItems()).map((i) => i.id); await enqueue(() => actions.reorder({ ids: ids.reverse() })); });
  await sleep(500);
  eq('並べ替えると固定タブも同じ順に並ぶ', [await pins(), await items()], ['b,a', 'b,a']);
  await ev(async () => {
    const [t] = await chrome.tabs.query({ pinned: true });
    await chrome.tabs.update(t.id, { active: true });
    await new Promise((r) => setTimeout(r, 400));
    const [other] = await chrome.tabs.query({ pinned: false });
    await chrome.tabs.update(other.id, { active: true });
    await chrome.tabs.discard(t.id);
  });
  await sleep(2000);
  eq('並べ替えた後の中クリックでも並び順が変わらない', [await pins(), await items()], ['b,a', 'b,a']);
  {
    const { targetId } = await send('Target.createTarget', { url: `chrome-extension://${extId}/popup.html` });
    await sleep(1000);
    const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
    const r = await send('Runtime.evaluate', { returnByValue: true, expression: "[...document.querySelectorAll('#tiles .open')].map((e) => { const b = e.getBoundingClientRect(); return [b.x + b.width / 2, b.y + b.height / 2]; })" }, sessionId);
    const [[x1, y1], [x2, y2]] = r.result.value;
    const mouse = (type, x, y) => send('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons: type === 'mouseReleased' ? 0 : 1, clickCount: 1 }, sessionId);
    await mouse('mousePressed', x1, y1);
    for (let i = 1; i <= 8; i++) { await mouse('mouseMoved', x1 + ((x2 - x1) * i) / 8, y1 + ((y2 - y1) * i) / 8); await sleep(20); }
    await mouse('mouseReleased', x2, y2);
    await sleep(800);
    await send('Target.closeTarget', { targetId });
  }
  eq('パネルのタイルをドラッグして並べ替えられる', [await pins(), await items()], ['a,b', 'a,b']);
  // アイコンの差し替え
  const shownIcon = () => ev(async () => {
    const t = (await chrome.tabs.query({ pinned: true }))[1];
    if (t.discarded) return '休止中';
    const [{ result }] = await chrome.scripting.executeScript({ target: { tabId: t.id }, func: () => [...document.querySelectorAll('link[rel="icon"]')].map((l) => l.href) });
    const saved = Object.values(await getIcons()).map((i) => i.data);
    return result.length === 1 && saved.length === 1 && result[0] === saved[0] ? '変更後' : result.length || saved.length ? JSON.stringify([result, saved]).slice(0, 200) : 'なし';
  });
  const bId = await ev(async () => (await getItems())[1].id);
  await ev((id) => chrome.storage.session.set({ testItem: id }), bId);
  await inPage(async () => {
    const { testItem } = await chrome.storage.session.get('testItem');
    await chrome.runtime.sendMessage({ type: 'setIcon', itemId: testItem, icon: await emojiIcon('📅') });
  });
  await sleep(500);
  eq('絵文字のアイコンに変わる', await shownIcon(), '変更後');
  // アイコンを選ぶ画面を、パネルと同じ手順で開く。最初の項目はアイコンを変えていない。
  eq('用意したアイコン、線のアイコン、絵文字をタブで切り替えられる', await inPage(async () => {
    await render();
    const $ = (id) => document.getElementById(id);
    const shown = () => ['glyphs', 'lines', 'emoji'].filter((id) => $(id).checkVisibility()).join();
    openSheet(view.items[0].id);
    $('iconButton').click();
    const got = [shown(), $('emoji').children.length, $('lineList').children.length];
    $('lineTab').click();
    renderSheet();
    got.push(shown());
    $('emojiTab').click();
    renderSheet();
    got.push(shown(), $('emoji').children.length > 100);
    for (const key of ['ArrowRight', 'ArrowRight', 'ArrowRight', 'ArrowLeft', 'ArrowLeft', 'ArrowLeft']) {
      document.activeElement.blur();
      $('pickerTabs').querySelector('[aria-selected="true"]').dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
      got.push(`${shown()} ${document.activeElement.id}`);
    }
    closeSheet();
    openSheet((await chrome.storage.session.get('testItem')).testItem);
    $('iconButton').click();
    got.push(shown());
    return got;
  }), ['glyphs', 0, 0, 'lines', 'emoji', true, 'glyphs glyphTab', 'lines lineTab', 'emoji emojiTab', 'lines lineTab', 'glyphs glyphTab', 'emoji emojiTab', 'emoji']);
  eq('線画が26個、色が10個並び、色を選ぶと線画の色が変わる', await inPage(async () => {
    await render();
    const $ = (id) => document.getElementById(id);
    openSheet(view.items[0].id);
    $('iconButton').click();
    $('lineTab').click();
    const radios = [...$('lineColors').children];
    const shapes = [...$('lineList').children];
    const stroke = () => [...new Set(shapes.map((b) => getComputedStyle(b.querySelector('path')).stroke))].join();
    const checked = () => radios.filter((r) => r.getAttribute('aria-checked') === 'true').map((r) => r.getAttribute('aria-label')).join();
    const tabbable = () => radios.filter((r) => r.tabIndex === 0).map((r) => r.getAttribute('aria-label')).join();
    const got = [shapes.length, radios.length, checked(), stroke()];
    radios[7].click();
    got.push(checked(), tabbable(), stroke());
    radios[7].focus();
    for (const key of ['ArrowRight', 'ArrowRight', 'ArrowRight', 'ArrowLeft']) {
      document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
      got.push(`${checked()} ${document.activeElement.getAttribute('aria-label')}`);
    }
    await render();
    got.push($('lines').checkVisibility(), checked(), stroke());
    // 3つの一覧は同じ高さで、線のアイコンはスクロールせずに収まる。
    const height = (id) => $(id).getBoundingClientRect().height;
    got.push(height('lines'), $('lineList').scrollHeight <= $('lineList').clientHeight);
    for (const id of ['glyphTab', 'emojiTab']) {
      $(id).click();
      got.push(height($(id).getAttribute('aria-controls')));
    }
    return got;
  }), [26, 10, '灰', 'rgb(125, 133, 144)', '青', '青', 'rgb(59, 134, 219)', '紫 紫', '桃 桃', '灰 灰', '桃 桃', true, '桃', 'rgb(217, 86, 143)', 220, true, 220, 220]);
  eq('線のアイコンは26個とも、上限内のPNGで絵がある', await inPage(async () => {
    const names = GLYPHS.map(([name]) => name);
    const icons = await Promise.all(names.map((name) => lineIcon(name, LINE_COLORS[0][0])));
    const painted = await Promise.all(icons.map(async ({ data }) => {
      const image = await createImageBitmap(await (await fetch(data)).blob());
      const c = new OffscreenCanvas(image.width, image.height).getContext('2d');
      c.drawImage(image, 0, 0);
      return image.width === 64 && c.getImageData(0, 0, 64, 64).data.some((v, i) => i % 4 === 3 && v > 0);
    }));
    return [Object.keys(LINES).join() === names.join(),
      icons.filter((i, n) => i.line === names[n] && i.data.startsWith('data:image/png;') && i.data.length <= ICON_LIMIT).length,
      painted.filter(Boolean).length];
  }), [true, 26, 26]);
  eq('用意したアイコンが26個並び、どれもアイコンにできる', await inPage(async () => {
    await render();
    openSheet(view.items[0].id);
    document.getElementById('iconButton').click();
    const imgs = [...document.querySelectorAll('#glyphs button img')];
    // このページは裏のタブで開くため、decode()ではなく読み込みの完了を待つ。
    await Promise.all(imgs.map((i) => i.complete || new Promise((r) => { i.onload = i.onerror = r; })));
    const icons = await Promise.all(GLYPHS.map(([name]) => glyphIcon(name)));
    return [imgs.length, imgs.filter((i) => i.naturalWidth > 0).length,
      icons.filter((i, n) => i?.glyph === GLYPHS[n][0] && i.data.startsWith('data:image/png;') && i.data.length <= ICON_LIMIT).length];
  }), [26, 26, 26]);
  await inPage(async () => {
    await render();
    openSheet((await chrome.storage.session.get('testItem')).testItem);
    document.getElementById('iconButton').click();
    document.getElementById('glyphTab').click();
    document.querySelector('#glyphs [aria-label="メール"]').click();
    await new Promise((r) => setTimeout(r, 500));
  });
  await sleep(500);
  const icon = () => ev(async (id) => (await getIcons())[id], bId);
  eq('用意したアイコンを押すと、そのアイコンに変わる', [(await icon())?.glyph, await shownIcon()], ['mail', '変更後']);
  // 用意したアイコンは名前で同期する。
  const sentIcon = () => ev(async (id) => (await chrome.storage.sync.get(`c:${id}`))[`c:${id}`], bId);
  const receive = (glyph) => ev(([id, g]) => chrome.storage.sync.set({ [`c:${id}`]: { glyph: g } }), [bId, glyph]);
  await sleep(2500);
  eq('用意したアイコンは、名前だけが同期データに入る', await sentIcon(), { glyph: 'mail' });
  await receive('calendar');
  await sleep(2500);
  const calendar = await ev(async () => (await glyphIcon('calendar')).data);
  const got = await icon();
  eq('届いた名前から絵を用意して、タブのアイコンを変える', [got?.glyph, got?.data === calendar, calendar.startsWith('data:image/png;'), await shownIcon()], ['calendar', true, true, '変更後']);
  await receive('unknown-x');
  await sleep(2500);
  eq('知らない名前が届いても、手元のアイコンも同期データも変えない', [(await icon())?.glyph, await shownIcon(), await sentIcon()], ['calendar', '変更後', { glyph: 'unknown-x' }]);
  // 線のアイコン。形の名前と色を同期する。
  const drawn = (line, color) => ev(async ([l, c]) => (await lineIcon(l, c)).data, [line, color]);
  const lineState = async (line, color) => {
    const i = await icon();
    return [i?.line, i?.color, i?.data === (await drawn(line, color)), await shownIcon()];
  };
  const sentLine = async () => Object.entries((await sentIcon()) ?? {}).sort().join(' ');
  await inPage(async () => {
    await render();
    openSheet((await chrome.storage.session.get('testItem')).testItem);
    document.getElementById('iconButton').click();
    document.getElementById('lineTab').click();
    document.querySelector('#lineColors [aria-label="緑"]').click();
    document.querySelector('#lineList [aria-label="家"]').click();
    await new Promise((r) => setTimeout(r, 500));
  });
  eq('色を選んで線画を押すと、そのアイコンに変わる', await lineState('home', '#2E9E6B'), ['home', '#2E9E6B', true, '変更後']);
  // 送った直後、その内容の確認が済む前に色を変える。同期側の古い色に戻されないことを確かめる。
  for (let i = 0; i < 40 && (await sentLine()) !== 'color,#2E9E6B line,home'; i++) await sleep(100);
  eq('線のアイコンは、名前と色だけが同期データに入る', await sentLine(), 'color,#2E9E6B line,home');
  // 色の行は実際のマウスとキーで操作し、許可のあるサイトでは確認の画面を待たずに許可が返ることも確かめる。
  {
    const { targetId } = await send('Target.createTarget', { url: `chrome-extension://${extId}/popup.html` });
    await sleep(1000);
    const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
    const run = async (expression) => (await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }, sessionId)).result.value;
    const at = await run(`(async () => {
      const real = chrome.permissions.request.bind(chrome.permissions);
      globalThis.asked = [];
      chrome.permissions.request = (p) => { const r = real(p); r.then((ok) => asked.push(ok), (e) => asked.push(e.message)); return r; };
      openSheet((await chrome.storage.session.get('testItem')).testItem);
      document.getElementById('iconButton').click();
      await new Promise((r) => setTimeout(r, 400)); // 下から出る動きが終わるまで待つ
      const b = document.querySelector('#lineColors [aria-label="青"]').getBoundingClientRect();
      return [b.x + b.width / 2, b.y + b.height / 2];
    })()`);
    const state = `[document.getElementById('lines').checkVisibility(), document.querySelector('#lineColors [aria-checked="true"]').getAttribute('aria-label'), asked.join()]`;
    for (const type of ['mousePressed', 'mouseReleased']) await send('Input.dispatchMouseEvent', { type, x: at[0], y: at[1], button: 'left', clickCount: 1 }, sessionId);
    await sleep(500);
    const clicked = await run(state);
    for (const type of ['keyDown', 'keyUp']) await send('Input.dispatchKeyEvent', { type, key: 'ArrowRight', code: 'ArrowRight', windowsVirtualKeyCode: 39 }, sessionId);
    await sleep(500);
    eq('線画の項目は線のアイコンが開き、色を選んでも画面は閉じず、許可の確認も出ない', [clicked, await run(state)], [[true, '青', 'true'], [true, '紫', 'true,true']]);
    await run(`(() => {
      globalThis.picked = [];
      new MutationObserver((list) => list.forEach(({ target }) => target.getAttribute('aria-checked') === 'true' && picked.push(target.getAttribute('aria-label'))))
        .observe(document.getElementById('lineColors'), { subtree: true, attributeFilter: ['aria-checked'] });
    })()`);
    for (const [key, code] of [['ArrowRight', 39], ['ArrowRight', 39], ['ArrowLeft', 37], ['ArrowLeft', 37]]) {
      for (const type of ['keyDown', 'keyUp']) await send('Input.dispatchKeyEvent', { type, key, code: key, windowsVirtualKeyCode: code }, sessionId);
    }
    await sleep(500);
    eq('色を続けて移っても、選択の表示は前の色に戻らない', await run(`picked.join()`), '桃,灰,桃,紫');
    await send('Target.closeTarget', { targetId });
  }
  await sleep(2500);
  eq('色だけを変えると、形は同じで色が変わり、同期データにも入る', [await lineState('home', '#9166DB'), await sentLine()], [['home', '#9166DB', true, '変更後'], 'color,#9166DB line,home']);
  // 押した直後にパネルが閉じても、選んだ内容は失われない。押すのと同じ処理の中で閉じる。
  const pickAndClose = async (tab, choices) => {
    await ev((testPick) => chrome.storage.session.set({ testPick }).then(() => 0), [tab, choices]);
    await inPage(async () => {
      await render();
      const { testItem, testPick: [tabId, selectors] } = await chrome.storage.session.get(['testItem', 'testPick']);
      openSheet(testItem);
      document.getElementById('iconButton').click();
      document.getElementById(tabId).click();
      for (const selector of selectors) document.querySelector(selector).click();
      window.close();
    });
  };
  // background.js が絵を作ってタブに反映するまで、少しの間は待つ。
  const settled = async (read, want) => {
    let got = await read();
    for (let i = 0; i < 20 && JSON.stringify(got) !== JSON.stringify(want); i++) {
      await sleep(100);
      got = await read();
    }
    return got;
  };
  const namedState = (key, make) => async () => {
    const i = await icon();
    return [i?.[key], i?.data === (await ev(make)), await shownIcon()];
  };
  await pickAndClose('lineTab', ['#lineColors [aria-label="赤"]', '#lineColors [aria-label="橙"]']);
  const orange = ['home', '#DD7323', true, '変更後'];
  eq('色を続けて押した直後に閉じても、最後の色に変わる', await settled(() => lineState('home', '#DD7323'), orange), orange);
  await pickAndClose('glyphTab', ['#glyphs [aria-label="メール"]']);
  const mail = ['mail', true, '変更後'];
  eq('用意したアイコンを押した直後に閉じても、そのアイコンに変わる', await settled(namedState('glyph', async () => (await glyphIcon('mail')).data), mail), mail);
  await pickAndClose('emojiTab', ['#emoji button[value="📅"]']);
  const emoji = ['📅', true, '変更後'];
  eq('絵文字を押した直後に閉じても、その絵文字に変わる', await settled(namedState('emoji', async () => (await emojiIcon('📅')).data), emoji), emoji);
  await sleep(2500);
  const receiveLine = (line, color) => ev(([id, l, c]) => chrome.storage.sync.set({ [`c:${id}`]: { line: l, color: c } }), [bId, line, color]);
  await receiveLine('mail', '#D9568F');
  await sleep(2500);
  eq('届いた名前と色から絵を用意して、タブのアイコンを変える', await lineState('mail', '#D9568F'), ['mail', '#D9568F', true, '変更後']);
  for (const [line, color] of [['unknown-x', '#3B86DB'], ['toString', '#3B86DB'], ['home', 'red']]) {
    await receiveLine(line, color);
    await sleep(2500);
    eq(`知らない名前や不正な色が届いても、手元も同期データも変えない(${line} ${color})`,
      [await lineState('mail', '#D9568F'), await sentLine()], [['mail', '#D9568F', true, '変更後'], `color,${color} line,${line}`]);
  }
  // 後の「選んだ画像をアイコンにできる」は絵文字でないことを確かめるため、絵文字に戻しておく。
  await inPage(async () => {
    const { testItem } = await chrome.storage.session.get('testItem');
    await chrome.runtime.sendMessage({ type: 'setIcon', itemId: testItem, icon: await emojiIcon('📅') });
  });
  await sleep(500);
  const bTab = async () => (await ev(() => chrome.tabs.query({ pinned: true })))[1];
  await nav((await bTab()).id, 'b/deep');
  eq('ページを移動してもアイコンが残る', await shownIcon(), '変更後');
  await ev(async (i) => {
    await chrome.tabs.update(i, { active: true });
    await new Promise((r) => setTimeout(r, 400));
    const [other] = await chrome.tabs.query({ pinned: false });
    await chrome.tabs.update(other.id, { active: true });
    await chrome.tabs.discard(i);
  }, (await bTab()).id);
  await sleep(2500);
  eq('egoでの中クリックの後もアイコンが残る', [await pins(), await items(), await shownIcon()], ['a,b', 'a,b', '変更後']);
  await ev(async () => {
    const [other] = await chrome.tabs.query({ pinned: false });
    await chrome.tabs.update(other.id, { active: true });
  });
  await sleep(1800);
  await ev((i) => chrome.tabs.discard(i).then(() => 0), (await bTab()).id);
  await sleep(1500);
  eq('アイコンを変えたタブも、裏で休止したままにできる', await shownIcon(), '休止中');
  await ev((i) => chrome.tabs.reload(i).then(() => 0), (await bTab()).id);
  await sleep(1000);
  await inPage(async () => {
    const c = Object.assign(document.createElement('canvas'), { width: 300, height: 200 });
    const x = c.getContext('2d');
    for (let i = 0; i < 300; i++) { x.fillStyle = `hsl(${i * 7} 80% 50%)`; x.fillRect(i, (i * 37) % 200, 40, 40); }
    history.replaceState(null, '', `#${itemId}`);
    await take(new File([await new Promise((r) => c.toBlob(r))], 'x.png', { type: 'image/png' }));
    await new Promise((r) => setTimeout(r, 200));
  }, `image.html#${bId}`);
  await sleep(700);
  const picked = await ev(async () => { const [i] = Object.values(await getIcons()); return [!!i && !i.emoji, i?.data.length <= 7000]; });
  eq('選んだ画像をアイコンにできる', [await shownIcon(), picked], ['変更後', [true, true]]);
  await ev((id) => actions.setIcon({ itemId: id }), bId);
  await sleep(400);
  eq('アイコンを元に戻せる', await ev(async () => {
    const t = (await chrome.tabs.query({ pinned: true }))[1];
    const [{ result }] = await chrome.scripting.executeScript({ target: { tabId: t.id }, func: () => document.querySelectorAll('[data-everpin-icon], [data-everpin-rel]').length });
    return [result, Object.keys(await getIcons()).length];
  }), [0, 0]);
  await ev(async () => { const [t] = await chrome.tabs.query({ pinned: true }); await chrome.tabs.update(t.id, { pinned: false }); });
  await sleep(700);
  eq('固定を外すと登録も外れる', await items(), 'b');
} catch (e) {
  failed++;
  console.error(e);
} finally {
  await quit().catch(() => {});
  if (proc?.exitCode === null) proc.kill();
  web.close();
  ws?.close();
  try { fs.rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 }); } catch (e) { console.warn(e.message); }
}
console.log(failed ? `${failed} failed` : 'all passed');
process.exit(failed ? 1 : 0);
