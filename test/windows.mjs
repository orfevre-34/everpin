// Windows用の動作確認。画面を出さない(headless)Chrome(なければEdge)を、毎回新しい一時プロファイルで起動する。
// 普段使うブラウザーのプロファイルには触れない。実行: node test/windows.mjs
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const SOURCE = process.env.EVERPIN_DIR ?? path.resolve(import.meta.dirname, '../extension'); // 確かめる版
const FROM = process.env.EVERPIN_FROM ?? SOURCE; // 更新前の版。別の版からの更新を確かめるときに指定する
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

let proc, ws, send, extId;
setTimeout(() => {
  console.error('時間切れ');
  spawnSync('taskkill', ['/pid', String(proc?.pid), '/t', '/f']);
  process.exit(1);
}, 90000).unref();
async function launch() {
  fs.rmSync(`${dir}/DevToolsActivePort`, { force: true });
  proc = spawn(CHROME, ['--headless=new', `--user-data-dir=${dir}`, '--remote-debugging-port=0',
    '--enable-unsafe-extension-debugging', '--no-first-run', '--no-default-browser-check'], { stdio: 'ignore' });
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
  await sleep(1500); // タブの復元が終わる前に読み込むと、復元と重なって結果が安定しない
  extId = (await send('Extensions.loadUnpacked', { path: EXT })).id;
  await ready();
}
async function ready() {
  // 起動途中のワーカーに接続すると応答しなくなることがあるため、準備ができたかどうかは拡張機能のページから確かめる。
  await sleep(3000);
  const ok = await inPage(async () => {
    for (let i = 0; i < 80; i++) {
      if ((await chrome.storage.session.get('ready')).ready) return true;
      await new Promise((r) => setTimeout(r, 250));
    }
  });
  if (!ok) throw Error('Everpin did not become ready');
}
async function inPage(fn) {
  const { targetId } = await send('Target.createTarget', { url: `chrome-extension://${extId}/popup.html`, background: true });
  await sleep(500);
  const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
  const r = await send('Runtime.evaluate', { expression: `(${fn})()`, awaitPromise: true, returnByValue: true }, sessionId, 25000);
  await send('Target.closeTarget', { targetId });
  return r.result.value;
}
// 休止中のワーカーは、拡張機能のページからメッセージを送って起こす。
const wake = () => inPage(() => chrome.runtime.sendMessage({ type: 'reset' }));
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
  await launch();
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
  const saved = await ev(() => getItems());
  fs.cpSync(SOURCE, EXT, { recursive: true });
  await ev(() => { setTimeout(() => chrome.runtime.reload(), 100); });
  await ready();
  eq('更新しても登録と固定タブが残り、以前の設定は消える',
    [await ev(() => getItems()), await pins(), await ev(() => chrome.storage.local.get('settings')), await ev(() => chrome.runtime.getManifest().version)],
    [saved, 'a,b', {}, JSON.parse(fs.readFileSync(`${SOURCE}/manifest.json`, 'utf8')).version]);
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
  // ego liteで固定タブを閉じたときの動き: 隣のタブへ移り、固定タブが休止中のタブに差し替わる。
  for (const wasActive of [true, false]) {
    let t = (await ev(() => chrome.tabs.query({ pinned: true })))[1];
    await nav(t.id, 'b/deep');
    await ev(async ([i, on]) => {
      const [other] = await chrome.tabs.query({ pinned: false });
      await chrome.tabs.update(on ? i : other.id, { active: true });
    }, [t.id, wasActive]);
    await sleep(wasActive ? 400 : 1800);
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
    eq(`egoでの中クリック(${wasActive ? '表示中' : '裏'}のタブ)`, [await pins(), await items(), t.active, left], ['a,b', 'a,b', wasActive, 0]);
  }
  eq('重複するページを開いていても、中クリックで登録が外れない', await ids(), before);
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
  await nav(a, 'a/deep');
  await sleep(2500);
  await quit();
  await launch();
  for (let i = 0; i < 20 && (await pins()) !== 'a,b'; i++) await sleep(500); // 照合は、起動からしばらく後に行われる
  eq('再起動後も固定タブと登録が残る', [await pins(), await items()], ['a,b', 'a,b']);
  // この環境では起動のたびに拡張機能を読み込み直し、onStartupは届かない。起動時の照合は直接呼んで確かめる。
  await nav((await ev(() => chrome.tabs.query({ pinned: true })))[0].id, 'a/deep');
  await ev(() => enqueue(() => reconcile({ startup: true, reset: true })));
  await sleep(800);
  eq('起動時の照合で登録URLに戻す', [await pins(), await items()], ['a,b', 'a,b']);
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
