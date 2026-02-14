# SD Prompt Explorer - 仕様書

## 概要

Stable Diffusion WebUI (Forge 等) で生成した PNG 画像群から、ポジティブプロンプトをタグ単位で収集・整理し、ブラウザ上で検索・閲覧できるローカル Web アプリ。

## アーキテクチャ

```
[collect.py] ---> data/prompts.json ---> [app.py (Flask)] ---> [Browser SPA]
  PNG読取          中間データ              API + 配信          app.js + style.css
```

- **collect.py**: データ収集（オフライン処理）
- **app.py**: Web サーバー（API + 静的ファイル配信）
- **static/**: フロントエンド SPA（vanilla JS, 依存ライブラリなし）

## ファイル構成

```
sd_prompt_explorer/
├── .env.example        # 環境変数テンプレート（git管理対象）
├── .env                # 環境変数（git管理外）
├── .gitignore
├── collect.py          # データ収集スクリプト
├── collect.bat         # 収集用バッチ
├── app.py              # Flask Web アプリ
├── server.bat          # サーバー起動用バッチ
├── requirements.txt    # pip 依存 (flask, pillow)
├── install.bat         # 依存インストール用バッチ
├── data/
│   └── prompts.json    # 収集データ（自動生成、git管理外）
├── static/
│   ├── index.html      # SPA 画面
│   ├── style.css       # ダークテーマ CSS
│   └── app.js          # フロントエンド JS
└── doc/
    └── SPEC.md         # 本ファイル
```

---

## collect.py（データ収集）

### 設定

- 画像ディレクトリは `.env` の `SD_IMAGE_DIR` から読み込み
- `.env` が無い場合はエラーメッセージで作成を案内

### 処理フロー

1. `data/prompts.json` を削除（毎回完全再生成）
2. `SD_IMAGE_DIR` を再帰スキャン、`*.png` を収集
3. 各 PNG の `parameters` メタデータを読み取り、3分割:
   - ポジティブプロンプト（`Negative prompt:` の手前）
   - ネガティブプロンプト（`Negative prompt:` 〜 `Steps:` の手前）
   - 設定パラメータ（`Steps:` 以降）
4. ポジティブプロンプトをカンマ/改行で個別タグに分割（括弧内は分割しない）
5. タグから強度値を除去（例: `masterpiece:1.2` → `masterpiece`）
6. 空白正規化してグルーピング、ヒット数降順で JSON 出力

### タグ ID

正規化タグ文字列の SHA256 先頭8文字。決定的で同一タグは常に同一 ID。

### 出力スキーマ（data/prompts.json）

```json
{
  "version": 3,
  "generated_at": "ISO8601",
  "base_dir": "SD_IMAGE_DIR の値",
  "total_files": 3271,
  "total_prompts": 2244,
  "prompts": [
    {
      "id": "8桁hex",
      "prompt": "表示用テキスト",
      "prompt_normalized": "検索用正規化テキスト",
      "files": [
        {
          "path": "2026-01-22/00000-145002429.png",
          "mtime": 1737500000.0,
          "negative_prompt": "...",
          "settings": "Steps: 40, ...",
          "full_prompt": "完全なポジティブプロンプト"
        }
      ]
    }
  ]
}
```

---

## app.py（Web サーバー）

Flask ベース、localhost のみ。デフォルトポートは 4643。ポートが使用中の場合は 4644, 4645... と最大10ポート分自動インクリメントする。起動時にブラウザを自動で開く。

### API エンドポイント

| ルート | 機能 |
|---|---|
| `GET /` | SPA (index.html) を返す |
| `GET /api/prompts?q=検索語` | タグ一覧 JSON（部分一致、大文字小文字無視）。files は含まない（軽量化） |
| `GET /api/prompt/<id>` | 個別タグの詳細 JSON（files 含む） |
| `GET /api/image/<path>` | 画像ファイル配信（パストラバーサル防御付き） |

### セキュリティ

- 画像配信は `base_dir` 配下に限定（`..` チェック + `resolve().relative_to()` で二重防御）

---

## フロントエンド（static/）

### レイアウト

2カラム構成:
- **左パネル**: タグ一覧（検索 + スクロール）
- **右パネル**: 画像ギャラリー（グリッド表示）

### タグ検索

- ヘッダーの検索ボックスでタグを部分一致フィルタ
- 300ms デバウンス付き

### タグ選択（AND / NOT）

各タグ行のレイアウト: `[AND checkbox] テキスト [NOT checkbox] 件数バッジ`

| 操作 | 効果 |
|---|---|
| AND チェック (赤) | そのタグを含む画像に絞り込み |
| NOT チェック (青) | そのタグを含む画像を除外 |
| 行クリック | AND トグル |

- AND と NOT は排他（一方を ON にすると他方が OFF）
- 複数タグの AND 選択 → 全タグに共通する画像のみ表示（積集合）
- NOT は AND 結果からさらに除外
- NOT のみ（AND=0）ではギャラリーは表示されない
- タグ一覧のソート順: AND選択 → NOT選択 → 未選択

### ギャラリー

- マッチ件数を表示
- ソートボタン: Default / Newest / Oldest（ファイルの mtime 基準）
- 画像は lazy loading
- ホバーで赤枠 + 拡大アニメーション

### 画像詳細モーダル

画像クリックで開く。表示内容:

- フルサイズ画像
- ポジティブプロンプト（クリッカブルなタグ表示）
- ネガティブプロンプト
- 生成設定（Steps, Sampler 等）
- ファイルパス
- ポジティブ/ネガティブの **Copy** ボタン（クリップボードコピー）

#### モーダル内タグ操作

| タグ状態 | 見た目 | 左クリック | 右クリック |
|---|---|---|---|
| 未選択 | デフォルト | AND に追加 | NOT に追加 |
| AND 選択中 | 赤背景 | - | NOT に切替 |
| NOT 選択中 | 青背景 | NOT 解除 | - |
| 解決不能 | グレー | - | - |

モーダル閉じ: 背景クリック / x ボタン / Escape キー

### URL ステート同期

選択状態が URL ハッシュに自動反映される:

```
#and=id1,id2&not=id3&img=path/to/image.png
```

- `and`: AND 選択中のタグ ID（カンマ区切り）
- `not`: NOT 選択中のタグ ID（カンマ区切り）
- `img`: モーダル表示中の画像パス

URL をコピーして共有すれば同じ画面状態を再現できる。ページ読み込み時に自動復元。

### テーマ

ダークテーマ（黒ベース）。CSS 変数で管理:
- アクセントカラー（赤）: `--accent: #e94560`
- NOT カラー（青）: `--accent-not: #4a90d9`

---

## 依存関係

- Python 3.10+
- Flask
- Pillow
- フロントエンド: 外部ライブラリなし（vanilla JS）
