# Everpin

固定タブに登録URLを持たせるChrome拡張機能。仕様は [extension/README.md](extension/README.md)。

- `extension/`: 拡張機能本体。ブラウザーの拡張機能の管理画面で「パッケージ化されていない拡張機能を読み込む」から、このフォルダを選ぶ
- `test/windows.mjs`: Windows用の動作確認(`node test/windows.mjs`)。画面を出さず、一時プロファイルで実行する
- `test/linux/`: Linux用の動作確認。Xvfb・xdotool・Playwrightが必要
- `scripts/pack.mjs`: ストア提出用のzipを `dist/` に作る(`node scripts/pack.mjs`)
- `design/icon/`: アイコンの元データ(SVG)

読み込んだ後に `extension/` を移動すると、別の拡張機能として扱われ、登録内容は引き継がれない。
