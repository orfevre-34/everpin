// Chromeウェブストアへ提出するzipを作る。実行: node scripts/pack.mjs
// extension/ の中身を、manifest.json がzipの直下に来る形で dist/everpin-<バージョン>.zip に入れる。
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const root = path.resolve(import.meta.dirname, '..');
const source = path.join(root, 'extension');
const SHIP = /\.(js|html|css|json|png)$/; // 動作に必要な種類だけを入れる

const manifest = JSON.parse(fs.readFileSync(path.join(source, 'manifest.json'), 'utf8'));
if (manifest.key) throw Error('manifest.json に key があります。ストアに初めて提出するzipには入れられません。');
const files = fs.readdirSync(source, { recursive: true })
  .map((f) => f.replaceAll('\\', '/'))
  .filter((f) => SHIP.test(f) && fs.statSync(path.join(source, f)).isFile())
  .sort();

const DATE = ((2026 - 1980) << 9) | (1 << 5) | 1; // 日時を固定し、同じ内容なら同じzipになるようにする
const local = [];
const central = [];
let offset = 0;
for (const name of files) {
  const data = fs.readFileSync(path.join(source, name));
  const body = zlib.deflateRawSync(data, { level: 9 });
  const file = Buffer.from(name);
  const common = Buffer.alloc(26);
  common.writeUInt16LE(20, 0); // 展開に必要なバージョン
  common.writeUInt16LE(0x800, 2); // 名前はUTF-8
  common.writeUInt16LE(8, 4); // deflate
  common.writeUInt16LE(DATE, 8);
  common.writeUInt32LE(zlib.crc32(data), 10);
  common.writeUInt32LE(body.length, 14);
  common.writeUInt32LE(data.length, 18);
  common.writeUInt16LE(file.length, 22);
  local.push(Buffer.from('PK\x03\x04', 'latin1'), common, file, body);
  const tail = Buffer.alloc(14);
  tail.writeUInt32LE(offset, 10);
  central.push(Buffer.from('PK\x01\x02\x14\x00', 'latin1'), common, tail, file);
  offset += 30 + file.length + body.length;
}
const directory = Buffer.concat(central);
const end = Buffer.alloc(22);
end.write('PK\x05\x06', 0, 'latin1');
end.writeUInt16LE(files.length, 8);
end.writeUInt16LE(files.length, 10);
end.writeUInt32LE(directory.length, 12);
end.writeUInt32LE(offset, 16);

const out = path.join(root, 'dist', `everpin-${manifest.version}.zip`);
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, Buffer.concat([...local, directory, end]));
console.log(`${path.relative(root, out)}\n${files.map((f) => `  ${f}`).join('\n')}`);
