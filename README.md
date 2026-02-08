# SD Prompt Explorer

Stable Diffusion WebUI Forge で生成した画像のプロンプトを収集・整理し、使用頻度と画像一覧をブラウザで確認できるツール。

## 必要環境

- Python 3.10+
- Pillow（通常 SD WebUI 環境にインストール済み）
- Flask

## セットアップ

```bat
install.bat
```

または手動で:

```
pip install -r requirements.txt
```

## 使い方

### 1. データ収集

```bat
collect.bat
```

`.env` の `SD_IMAGE_DIR` で指定したディレクトリ配下の PNG 画像をスキャンし、プロンプトメタデータを `data/prompts.json` に出力する。再実行すると前回のデータを削除して完全に再生成する。

初回は `.env.example` をコピーして `.env` を作成し、画像ディレクトリのパスを設定する:

```
copy .env.example .env
```

### 2. Webアプリ起動

```bat
server.bat
```

ブラウザで http://localhost:4643 を開く。

### 画面の使い方

- **検索**: 上部の検索ボックスにキーワードを入力するとプロンプトを絞り込める
- **プロンプト選択**: 左パネルのチェックボックスで複数プロンプトを選択可能
- **画像表示**: 選択したプロンプトの画像が右パネルにグリッド表示される
- **画像詳細**: 画像をクリックするとモーダルが開き、以下を確認できる:
  - フルサイズ画像
  - ポジティブプロンプト全文
  - ネガティブプロンプト全文
  - 生成設定（Steps, Sampler, CFG scale 等）
  - ファイルパス

## ファイル構成

```
├── collect.py          # データ収集スクリプト
├── collect.bat         # 収集用バッチ
├── app.py              # Flask Webアプリ
├── server.bat           # Webアプリ起動用バッチ
├── requirements.txt    # pip依存
├── install.bat         # 依存インストール用バッチ
├── doc/
│   └── PLAN.md         # 実装計画
├── data/
│   └── prompts.json    # 収集データ（自動生成、git管理外）
└── static/
    ├── index.html      # SPA画面
    ├── style.css       # ダークテーマCSS
    └── app.js          # フロントエンドJS
```
