# AI Redline Demo（Apryse DOCX Editor）

このデモでは、AI が提案した契約書の修正を「適用する」ボタンで DOCX Editor に反映します。反映した内容は **トラックチェンジ（赤線）** として記録され、提案ごとに承認・却下できます。
AI の提案は `suggestions.js` の固定データです。LLM は呼び出しません。

- プレーンな HTML + CSS + JavaScript（フレームワークなし）
- 開発サーバー・ビルドツールに [Vite](https://vite.dev/) を使用（環境変数の読み込みのため）
- Apryse WebViewer 12.x（12.3.0 で動作確認済み）

## ファイル構成

```
ai-redline-demo/
├─ index.html
├─ app.js                    // アプリ本体（冒頭で環境変数 VITE_DEMO_KEY を読み込む）
├─ style.css
├─ suggestions.js            // 固定の AI 提案データ
├─ public/                   // ビルドせずそのまま配信する静的ファイル
│   ├─ files/
│   │   └─ legal-contract.docx   // 「legal-contract (9).docx」をリネームしたもの
│   └─ lib/webviewer/        // npm install 時に自動コピー（node_modules/@pdftron/webviewer/public）
├─ scripts/copy-webviewer.js // public/lib/webviewer へのコピースクリプト（postinstall で実行）
├─ vite.config.mjs           // Vite の設定（ポート 8080）
├─ .env.sample               // 環境変数のサンプル
├─ package.json
└─ README.md
```

## セットアップ

```bash
cd ai-redline-demo
npm install          # postinstall で public/lib/webviewer にコピーされる
```

コピーだけをやり直す場合は `npm run copy-webviewer` を実行します。

### ライセンスキー

トライアルキーは環境変数 `VITE_DEMO_KEY` で設定します。`app.js` 冒頭の `LICENSE_KEY` は、この環境変数から値を読み込みます。

```js
const LICENSE_KEY = import.meta.env.VITE_DEMO_KEY;
```

`.env.sample` をコピーして `.env` を作成し、`YOUR_LICENSE_KEY` をトライアルキーに書き換えてください。

```bash
cp .env.sample .env
```

```bash
# .env
VITE_DEMO_KEY=YOUR_LICENSE_KEY
```

- `.env` は `.gitignore` に含まれているため、コミットされません。
- Vite がクライアントに公開するのは `VITE_` で始まる環境変数だけです。
- `.env` を変更したら、開発サーバーを再起動してください。

### 変更者名

トラックチェンジの変更者名は、`app.js` 冒頭の定数 `AI_AUTHOR` で設定します（既定値は `'AI Assistant'`）。製品名などに合わせて自由に変更できます。

```js
const AI_AUTHOR = 'AI Assistant';
```

### ライセンスキーの補足

プレースホルダーの `YOUR_LICENSE_KEY` をそのまま WebViewer に渡すと、`Invalid license key` エラーになって起動しません。そのため、`VITE_DEMO_KEY` が未設定のときやプレースホルダーのままのときはキーを渡さず、透かし付きのデモモードで起動するようにしています。

なお、ライセンスキーはビルド後の JavaScript に埋め込まれ、ブラウザから見える状態になります。WebViewer のライセンスキーはクライアント側で使う前提のものですが、公開サイトにデプロイするときは、ドメイン制限付きのキーを使ってください。

## 起動

```bash
npm start            # = vite（開発サーバー。npm run dev でも可）
```

http://localhost:8080/ がブラウザで自動的に開きます。`file://` では動作しないため、必ずサーバー経由で開いてください。

本番用にビルドする場合は次のとおりです。`dist/` に出力されます。

```bash
npm run build        # dist/ にビルド
npm run preview      # ビルド結果を http://localhost:8080/ で確認
```

ビルド時に `<script src="lib/webviewer/webviewer.min.js"> ... can't be bundled without type="module"` という警告が出ますが、問題ありません。WebViewer 本体はバンドルせず、`public/` からそのまま配信しています。

## 画面構成

| 場所 | 内容 |
|---|---|
| 左ペイン上部 | 「すべて適用」「すべて承認」「すべて却下」「DOCX をダウンロード」 |
| 左ペイン | 提案カード（タイトル、理由、変更前 → 変更後、状態バッジ、操作ボタン） |
| 右ペイン | WebViewer（DOCX Editor、校閲モード） |

状態バッジ: 未適用 / 適用済み（レビュー待ち）/ 承認済み / 却下済み / 適用失敗。ほかに、WebViewer 標準の UI で承認・却下された場合に表示する「解決済み」があります。

## デモの台本

1. **起動**: `npm start` を実行します。契約書が開き、右上のモード表示が「Reviewing」になっていることを見せます。
2. **適用前に確認**: s5 の「該当箇所を表示」を押すと、2 ページ目の「Bank shall have」がハイライトされ、その位置までスクロールします（まだ文書は変更されません）。
3. **1 件だけ適用**: s2「代名詞を法人向けに修正（his → its）」の「適用する」を押します。
   - 本文の「his」に取り消し線、「its」に下線が付きます。
   - 右側のレビューパネルに、変更者「AI Assistant」の DELETED と INSERTED が 1 件ずつ追加されます。
4. **該当箇所へ移動**: 文書をスクロールしたあと、s2 の「該当箇所へ移動」を押すと、変更箇所にジャンプして選択されます。
5. **すべて適用**: 「すべて適用」を押すと、残りの提案が 1 件ずつ順番に（直列で）適用されます。
6. **承認と却下**: s6「文言の明確化」の「却下」を押すと、元の文言に戻ります。続けて「すべて承認」を押すと、残りの変更が確定します。
7. **標準 UI との同期**（任意）: 提案を適用し、WebViewer のレビューパネルにある ✓ / ✕ で承認・却下します。該当するカードは「解決済み」になります。
8. **ダウンロード**: 「DOCX をダウンロード」を押すと、`legal-contract-redlined.docx` が保存されます。

### Word での確認手順

- **適用だけしてダウンロードした場合**
  1. `legal-contract-redlined.docx` を Microsoft Word で開きます。
  2. ［校閲］タブ →［変更内容の表示］を「すべての変更履歴/コメント」にします。
  3. 6 か所に赤線（削除と挿入）が残り、変更者が「AI Assistant」になっていることを確認します。
- **すべて適用して承認したあとにダウンロードした場合**
  1. Word で開き、変更履歴が 0 件であることを確認します。
  2. 本文が修正後の文言（hereinafter / its / it has / the Bank may set off / the Bank shall have / free from any defects）になっていることを確認します。

## 実装メモ

### 提案とトラックチェンジの紐付け

`documentViewer.replace()` の前後で `getTrackedChanges()` を取得し、増えた `id` を提案の `changeIds` として保持します。承認・却下はこの `changeIds` に対して `acceptTrackedChanges` / `rejectTrackedChanges` を呼びます。

### 対象の 1 件への絞り込み（仕様からの変更点）

仕様では `ambientStr.includes(context)` で絞り込む想定でした。しかし、実測で次の 2 点が分かったため、絞り込み方法を変えています（`app.js` の `matchesContext`）。

1. `ambientStr` は、ヒット位置の前後 10 語程度を切り出した文字列です。`context` が窓の端で切れることがあります（例: s2 の `"transfer all his legal"` では、`ambientStr` が `"all his legal and beneficial title to the Bank absolutely, free"` となり、`transfer` が含まれません）。
2. `Search.Mode.e_case_sensitive` と `e_whole_word` を指定しても、大文字小文字や単語境界を区別しません。`"his"` で検索すると、`"THIS"` や `"this"` を含む 12 件がヒットします。

そこで、次の条件をすべて満たすものだけを対象にしています。

- `resultStr` が `target` と完全に一致する（大文字小文字を区別）
- `ambientStr` の `resultStrStart` を基準に `context` を重ね、窓の内側にある文字がすべて一致する（窓の外にはみ出した部分は比較しない）
- `target` の直前と直後が単語の構成文字ではない
- `pageNum`、`resultStrStart`、`ambientStr` が同じものは重複として除く

一致が 0 件または複数件のときは置換せず、「適用失敗（一致件数: n）」にします。検索結果は `console.table` に出力します。

### 適用前の「該当箇所を表示」

未適用・適用失敗のカードには「該当箇所を表示」ボタンがあります。適用前はトラックチェンジがまだ無いため `navigateToTrackedChange` は使えません。代わりに「適用する」と同じ `findHits` で対象を 1 件に絞り、`documentViewer.displaySearchResult(hit)` でハイライトとスクロールを行います。

- DOCX Editor では、`setActiveSearchResult(hit)` を単体で呼んでもスクロールしませんでした（12.3.0 で確認）。
- 一致が 1 件でない場合はトーストで通知するだけで、提案の状態は変えません。
- 「適用する」の直前に `clearSearchResults()` でハイライトを消しています。

### 二重実行の防止

処理中はすべてのボタンを無効にしています。「すべて適用」「すべて承認」「すべて却下」は 1 件ずつ順番に処理します。

### 表示の同期

`doc.addEventListener('trackedChangesUpdated', ...)` でトラックチェンジを取り直します（100ms のデバウンス付き）。「適用済み」の提案の `changeIds` がすべて文書から消えていた場合は、WebViewer 標準の UI で処理されたと判断し、「解決済み」にします。承認と却下のどちらだったかは、SDK のイベントからは判別できません。

## 実装時の確認結果（WebViewer 12.3.0、Chrome、2026-12-10）

| 確認項目 | 結果 |
|---|---|
| `setCurrentUser(AI_AUTHOR)` で変更者名が変わるか | **変わる**。作られたトラックチェンジの `author` は `AI Assistant` で、ダウンロードした DOCX の `w:author` も `AI Assistant` だった。反映されなかった場合は、コンソールに警告を出す |
| `ambientStr` が返す前後テキストの範囲 | ヒット位置の前後 **10 語程度**（同じ行や段落にとどまらない）。例: `"that he has legal and beneficial title to the Goods, free from"`。`resultStrStart` は `ambientStr` 内の 0 始まりの位置 |
| 置換 1 回で作られるトラックチェンジの件数 | **2 件**（DELETED 1 件と INSERTED 1 件）。6 件すべてで同じだった。ただし DOCX に保存すると、s1（`here in after`）の削除は run 単位に分かれ、複数の `<w:del>` 要素になる（Word 上では 1 か所の削除として表示される） |
| 校閲モードでの起動 | `officeEditorOptions.initialEditMode: 'reviewing'` で、最初から Reviewing モードになる。`setEditMode()` は呼んでいない |
| トラックチェンジの本文プロパティ名 | 型定義（`types.d.ts`）では `plainText` ではなく **`plaintext`**。コンソール出力ではこちらを使っている |
| Search.Mode の効果 | `e_case_sensitive` / `e_whole_word` は効かなかった（上の「対象の 1 件への絞り込み」を参照） |

## 既知の制約・注意点

- **WebViewer 12.0 以降が前提です。** トラックチェンジの API は `Core.Document.OfficeEditor.TrackedChangeManager` に移動しています（`doc.getOfficeEditor().getTrackedChangeManager()`）。
- 置換したときに、空白だけのトラックチェンジが残って見えることがあります（仕様どおりの動作と回答されています）。今回の文書では発生しませんでした。
- DOCX Editor の置換 API（`documentViewer.replace`）に渡せるのは文字列だけです。書式付きのテキストは渡せません。
- 12.1.0 で、コメント境界付近を校閲モードで置換・承認したときの不具合（SVR-12654）が報告されています。そのため、デモ用の文書にはコメントを含めていません（`legal-contract.docx` にコメントがないことは確認済みです）。
- DOCX Editor は、モバイルブラウザでの編集に対応していません。
- 読み込みの直前や直後に `setEditMode()` でモードを切り替えると、トラックチェンジが 0 件になる事例があります（Freshdesk #208123）。そのため、`initialEditMode` だけで校閲モードにしています。
- `setCurrentUser` は、12.3.0 では変更者名に反映されました。反映されないバージョンでは、コンソールに `setCurrentUser(AI_AUTHOR) が変更者名に反映されていません` という警告が出ます。
- 承認と却下の区別は、このアプリのボタンで操作した場合だけカードの状態に残ります。WebViewer 標準の UI で処理された場合は「解決済み」と表示します。
- 環境変数 `VITE_DEMO_KEY` を設定していない場合は、透かし付きのデモモードで動作します。

## 参考資料

- [Track changes with Apryse DOCX Editor](https://docs.apryse.com/web/docx-editor/docx-editor-tracked-changes)
- [Set initial edit mode in Apryse DOCX Editor](https://docs.apryse.com/web/docx-editor/docx-editor-initial-edit-mode)
- [Search and Replace Text within WebViewer, DOCX Editor, and Spreadsheet Editor](https://docs.apryse.com/web/search/search-replace)
- [Migrate to WebViewer 12.0](https://docs.apryse.com/web/migration-guides/migrating-to-v12)
