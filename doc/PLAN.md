# SD Prompt Explorer — 実装計画

Stable Diffusion WebUI Forge で生成した画像（約3,236枚）のポジティブプロンプトを収集・整理し、プロンプトごとの使用頻度と画像一覧を確認できるWebアプリ。

---

## 進捗状況

- [x] `requirements.txt` + `install.bat` を作成
- [x] `collect.py` + `collect.bat` を実装 → 実行して `data/prompts.json` 生成
- [x] `app.py` を実装（APIルート + 画像配信）
- [x] `static/index.html` + `style.css` + `app.js` を実装
- [x] `server.bat` を作成
- [ ] エンドツーエンド動作確認

---

## Context

- 対象ディレクトリ: `E:\llm\stable-diffusion-webui-forge\outputs\txt2img-images`（日付別サブフォルダ）
- PNG枚数: 約3,236枚（14個の日付フォルダに分散）
- メタデータ: `parameters` キーに `{ポジティブプロンプト}\nNegative prompt: {ネガティブ}\n{設定}` の形式で格納
- 空白正規化すると約1,598個のユニークプロンプト（最大16画像/プロンプト）
- 環境: Python 3.10.11 + Pillow済、Node.jsなし

---

## ファイル構成

```
C:\Users\かせいさん\work\01\
├── collect.py          # ① データ収集スクリプト
├── collect.bat         # ① 収集用バッチ
├── app.py              # ② Flask Webアプリ
├── server.bat          # ② Webアプリ起動用バッチ
├── requirements.txt    # pip依存 (flask, pillow)
├── install.bat         # 依存インストール用バッチ
├── doc/
│   ├── PLAN.md         # 実装計画（本ファイル）
│   └── README.md       # 使い方ガイド
├── data/
│   └── prompts.json    # collect.pyの出力（毎回完全再生成）
└── static/
    ├── index.html      # SPA画面
    ├── style.css       # ダークテーマCSS
    └── app.js          # フロントエンドJS
```

---

## Part 1: collect.py（データ収集）

### 処理フロー
1. 既存の `data/prompts.json` を削除（完全クリア＆再生成）
2. `E:\llm\...\txt2img-images` を再帰スキャン → `*.png` を収集
3. 各PNGのメタデータ `parameters` を読み取り、分割:
   - ポジティブプロンプト（`Negative prompt:` の手前）
   - ネガティブプロンプト（`Negative prompt:` 〜 設定行の手前）
   - 設定パラメータ（`Steps:` 以降の行）
4. ポジティブプロンプトを空白正規化してグルーピング
5. JSON出力（ヒット数降順ソート）

### 出力スキーマ（data/prompts.json）
```json
{
  "version": 1,
  "generated_at": "2026-02-08T...",
  "base_dir": "E:\\llm\\...\\txt2img-images",
  "total_files": 3236,
  "total_prompts": 1598,
  "prompts": [
    {
      "id": "sha256先頭8文字",
      "prompt": "生テキスト（表示用）",
      "prompt_normalized": "正規化テキスト（検索用）",
      "files": [
        {
          "path": "2026-02-08/00033-3927458567.png",
          "negative_prompt": "ネガティブプロンプト",
          "settings": "Steps: 40, Sampler: DPM++ 2M, ..."
        }
      ]
    }
  ]
}
```

---

## Part 2: Webアプリ（Flask, ポート4643）

### バックエンド（app.py）

| ルート | 機能 |
|---|---|
| `GET /` | SPA（index.html）を返す |
| `GET /api/prompts?q=検索語` | プロンプト一覧JSON（case-insensitive部分一致） |
| `GET /api/image/<path>` | 画像配信（パストラバーサル防御付き） |

### フロントエンド（static/）

2カラムレイアウト:
- **左パネル**: プロンプト一覧（先頭100文字+省略、ホバーで全文）、件数バッジ、チェックボックスで複数選択可
- **右パネル**: 選択プロンプトの画像をグリッド表示（lazy loading）
- **画像クリック → 詳細モーダル**: フルサイズ画像、ポジティブ/ネガティブプロンプト全文、設定パラメータ、フルパス
- **検索**: デバウンス付きテキスト入力
- **テーマ**: ダークテーマ
