# Everpin（試作版 0.2.2）

Chromeの固定タブに登録URLを持たせる拡張機能です。

- 登録: タブを固定した時点のURLを登録。固定を解除すると登録も外れる
- 閉じる: 中クリックやCtrl+Wで閉じると、同じ位置に登録URLで開き直す（ego liteでは、休止状態になったタブを登録URLに戻す）
- 起動時: 登録URLへ戻し、足りない固定タブを補い、重複を片付ける
- 手動で戻す: ツールバーのパネル、または Alt+Shift+H
- パネル: 今見ているページのカードにピンを刺すと登録、抜くと解除。クリックだけでも操作できる

## 権限

- `tabs`: 固定タブのURLの読み取り
- `storage`: 登録内容の保存（端末内のみ。外部への送信なし）
- `favicon`: パネルでのサイトアイコン表示

## 差し替え

- 名前: `manifest.json` の `name` と `default_title`、`popup.html` の `title`
- アイコン: `icons/` の同名PNG
- アクセント色: `popup.css` 冒頭の `--accent`
- タイルの色: `popup.css` の `data-tone`（数は `shared.js` の `TONES`）
