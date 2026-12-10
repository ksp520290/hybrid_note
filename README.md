# ハイブリッドノート (Hybrid Note)

PDF・手書き・タイピングを自由に重ねられる、本物のノートのようなWebノートアプリです。
React + Vite + TypeScript + Tailwind CSS / IndexedDB (Dexie) / PWA 対応 / GitHub Pages 自動公開。

## 実装済み機能 (Phase 1〜3)
- 本棚(ホーム): 立体的なノート表示(厚み = `4 + 2.4 × √ページ数`、上限40px)、新規作成/削除/複製/名前変更/表紙変更、並び替え・検索、JSONバックアップ(個別/全体)・インポート
- ノート編集: 3層レイヤー(背景 / テキスト / ベクター手書き)、ペン・マーカー・消しゴム(ストローク/部分)・投げ縄/矩形選択、Undo/Redo、自動保存(IndexedDB)、単ページ/見開き、ページ一覧(D&D並び替え・追加・複製・削除)、クイックページ移動スライダー、ズーム/パン
- 入力識別: ペン=描画(筆圧対応) / 指=スクロール・ピンチ・ダブルタップでテキスト作成 / マウス=ツールに従う
- テキストボックス: ダブルクリック/ダブルタップ作成、フォント・サイズ・色・太字/斜体/下線・配置、ドラッグ移動・リサイズ
- PDF・画像の一括読み込み(サムネイルで選択 → 新規ノート化 or 現在のノートへ追加)、背景調整モード
- 手書きOCR: Gemini API(無料枠・自分のAPIキー)。設定画面に図解ガイド・接続テスト付き

## GitHub Pages で公開する手順
1. GitHub で新しいリポジトリを作成します(公開/非公開どちらでも可。Freeプランで非公開の場合Pagesが使えないことがあります)。
2. この ZIP を解凍し、中身(`package.json` や `.github` フォルダを含む全て)をリポジトリのルートにアップロードします。
   - ブラウザの「Add file → Upload files」でも可。ただし **`.github` フォルダが含まれているか確認**してください(隠しフォルダなのでドラッグ&ドロップ時に漏れやすいです)。
   - `git` を使う場合: `git init && git add . && git commit -m "init" && git branch -M main && git remote add origin <URL> && git push -u origin main`
3. リポジトリの **Settings → Pages → Build and deployment → Source** を **「GitHub Actions」** に変更します。
4. `main` にプッシュされるたびに Actions が自動でビルド・公開します(初回は **Actions** タブで完了を確認)。
5. 公開URL: `https://<ユーザー名>.github.io/<リポジトリ名>/`

> `vite.config.ts` の `base` は相対パス `./` なので、リポジトリ名に関係なく動作します(ハッシュルーティング使用)。

## ローカル開発
```bash
npm install
npm run dev      # 開発サーバー
npm run build    # 本番ビルド (dist/)
npm run preview  # ビルド結果の確認
```
Node.js 18 以上(20 推奨)。

## OCR(手書き文字起こし)の準備
アプリ内「設定・ヘルプ」→「手書き文字起こし(OCR)の設定ガイド」に従い、Google AI Studio で無料のAPIキーを発行して貼り付けます。APIキーはブラウザ内(IndexedDB)にのみ保存されます。

## ディレクトリ構成
```
src/
  types.ts            データ型(拡張用 extra / settings を予約)
  db.ts               Dexie スキーマ・CRUD・エクスポート/インポート
  store/editor.ts     編集状態・Undo/Redo・自動保存 (zustand)
  lib/                ink(描画/消しゴム) pdf gemini ocrRender util assets
  components/         PageView / InkCanvas / TextLayer / Viewer / サイドバー / 各モーダル
  screens/            Home(本棚) Editor(編集)
```

## 今後の拡張ポイント
- 目次: 左サイドバーに「目次」タブ枠あり。`Page.extra` に見出しマーク等を保存可能
- ページめくり: `Viewer` の `PageView` 切替部にアニメーションを追加
- 合成PDF出力: `lib/ocrRender.ts` の `renderRegionPng` と同様に、背景+テキスト+ストロークを合成
- デザイン設定: `Notebook.settings` を予約済み
