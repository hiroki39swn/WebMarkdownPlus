# WebMarkdownPlus

Markdown編集を支援する Chrome 拡張（MVP）です。

## 使い方

1. Chrome で `chrome://extensions` を開く
2. デベロッパーモードをON
3. 「パッケージ化されていない拡張機能を読み込む」でこのフォルダを選択

## 機能

- 対象: `textarea`, `[contenteditable="true"]`
- IME 変換中はショートカット無効
- オプション画面で有効/無効を切り替え可能

### Markdownショートカット

- `Ctrl+B` / `Cmd+B`: 太字
- `Ctrl+I` / `Cmd+I`: 斜体
- `Ctrl+Shift+C` / `Cmd+Shift+C`: インラインコード
- `Ctrl+Shift+K` / `Cmd+Shift+K`: コードブロック
- `Ctrl+Shift+1` / `2` / `3`: 見出し挿入

### リスト編集

- `Enter`: 箇条書き行を自動継続、空行で終了
- `Tab`: 箇条書き行をインデント（先頭にスペース2つ）
- `Shift+Tab`: アウトデント（先頭スペース最大2つ削除）
- 複数行選択時の Tab / Shift+Tab に対応

## ファイル構成

- `manifest.json`
- `background.js`
- `content-script.js`
- `options.html`
