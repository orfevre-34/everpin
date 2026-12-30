// Chromeウェブストアの状態を見る、または新しいバージョンを審査に出す。
// 実行: node scripts/store.mjs status | submit
// .github/workflows/store.yml から動かす。環境変数は STORE_TOKEN、PUBLISHER_ID、ITEM_ID。
import fs from 'node:fs';
import path from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';

const { STORE_TOKEN, PUBLISHER_ID, ITEM_ID } = process.env;
if (!STORE_TOKEN || !PUBLISHER_ID || !ITEM_ID) throw Error('STORE_TOKEN、PUBLISHER_ID、ITEM_ID が必要です。');
const mode = process.argv[2];
if (mode !== 'status' && mode !== 'submit') throw Error('status か submit を指定してください。');

const HOST = 'https://chromewebstore.googleapis.com';
const item = `v2/publishers/${PUBLISHER_ID}/items/${ITEM_ID}`;

async function call(method, url, body) {
  const res = await fetch(`${HOST}/${url}`, { method, body, headers: { Authorization: `Bearer ${STORE_TOKEN}` } });
  const text = await res.text();
  if (!res.ok) throw Error(`${method} ${url.split(':').pop()} が ${res.status} で失敗しました。\n${text}`);
  return JSON.parse(text);
}
const fetchStatus = () => call('GET', `${item}:fetchStatus`);
const versionOf = (revision) => revision?.distributionChannels?.map((c) => c.crxVersion).join(', ') || '不明';
const show = (label, revision) => console.log(`${label}: ${revision ? `${versionOf(revision)} (${revision.state})` : 'なし'}`);

const status = await fetchStatus();
show('公開中', status.publishedItemRevisionStatus);
show('提出済み', status.submittedItemRevisionStatus);
if (status.warned) console.log('ポリシー違反の警告があります。管理画面を確認してください。');
if (status.takenDown) console.log('ポリシー違反で公開が止まっています。管理画面を確認してください。');

if (mode === 'submit') {
  const root = path.resolve(import.meta.dirname, '..');
  const { version } = JSON.parse(fs.readFileSync(path.join(root, 'extension/manifest.json'), 'utf8'));
  const waiting = status.submittedItemRevisionStatus;
  if (waiting?.state === 'PENDING_REVIEW' || waiting?.state === 'STAGED') {
    throw Error(`${versionOf(waiting)} が ${waiting.state} です。公開されるか取り下げるまで、次は出しません。`);
  }
  if (status.takenDown) throw Error('公開が止まっているため、提出しません。');
  if (versionOf(status.publishedItemRevisionStatus) === version) {
    throw Error(`${version} は公開済みです。manifest.json の version を上げてください。`);
  }

  const zip = fs.readFileSync(path.join(root, 'dist', `everpin-${version}.zip`));
  let { uploadState, crxVersion } = await call('POST', `upload/${item}:upload`, zip);
  for (let i = 0; uploadState?.endsWith('IN_PROGRESS') && i < 30; i++) {
    await wait(10_000);
    uploadState = (await fetchStatus()).lastAsyncUploadState;
  }
  if (uploadState !== 'SUCCEEDED') throw Error(`アップロードが完了しませんでした (${uploadState})。審査には出していません。`);
  if (crxVersion && crxVersion !== version) throw Error(`アップロードされたのは ${crxVersion} です。審査には出していません。`);

  const result = await call('POST', `${item}:publish`);
  for (const w of result.warningInfo?.warnings ?? []) console.log(`警告: ${w.reason} ${w.description}`);
  console.log(`${version} を提出しました (${result.state})。`);
}
