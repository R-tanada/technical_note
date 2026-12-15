---
title: 技術ノートの使い方
category: このノートについて
date: 2026-12-15
description: Markdownでノートを作成し、HTMLに変換して一覧に追加する手順。
tags: [使い方, Markdown, HTML]
---

ノート本文はCommonMarkを土台にGFMの一般的な拡張を加えたMarkdownで書き、変換スクリプトでHTMLページを作ります。変換後のHTMLは共通CSSを読み込むため、デザインを記事ごとに設定する必要はありません。

記法を調べたいときは [Markdown文法リファレンス](../markdown-guide/markdown-guide.html) を見てください。

## ノートを追加する

1. `notes/` の中にノート名のフォルダを作ります（例: `notes/bearing/`）。
2. `templates/note-template.md` をそのフォルダにコピーし、フォルダ名と同じMarkdown名にします（例: `notes/bearing/bearing.md`）。
3. 先頭のタイトル、カテゴリ、日付、説明、タグを編集し、本文をMarkdownで書きます。画像やGIFもそのノートのフォルダに置きます。
4. PowerShellでこの技術ノートのフォルダから変換コマンドを実行します。変換器とMarkdownパーサーはこのフォルダ内に含まれています。

```powershell
py tools\markdown_to_html.py
```

`notes/` 内の各ノートフォルダにあるMarkdownから、同じフォルダへHTML記事を生成し、トップページの一覧データも更新します。生成されたHTMLは直接編集せず、Markdown原稿を編集して再変換してください。

## 書ける内容

- `# 見出し`、段落、箇条書き、番号付きリスト、引用、表
- `**太字**`、`*斜体*`、`` `コード` ``、リンク、画像
- バッククォート3つで囲むコードブロック（`python` を付けるとPython色分けとコピー操作が付きます）
- 文中の数式は `$...$`、独立した数式は `$$...$$`

Markdownの一般的な記法に加え、数式は `\frac{x+1}{y-2}`、`\alpha`、`\theta`、`\sqrt{x}`、`x^2`、`x_i`、`bmatrix` など基本的なTeX記法に対応します。

画像はMarkdown原稿と同じノートフォルダに置き、`![説明](画像ファイル名.png)` のように指定します。

新しいノートの土台には [Markdownひな形](../../templates/note-template.md) を使えます。変換には同梱のMistune 3.3.4を使うため、追加インストールなしでローカル実行できます。

## 検索と絞り込み

トップページの検索はタイトル、説明、カテゴリ、タグが対象です。カテゴリボタンで絞り込めます。
