# 技術ノート

MarkdownをVS Codeで編集し、Markdown Preview Enhanced（MPE）でプレビューとHTML出力を行う技術ノートです。トップページは検索・カテゴリ絞り込みに対応しています。

## Windows でトップを起動する

1. Python と VS Code が利用できることを確認します。Python は `python --version` または `py -3 --version` で確認できます。
2. エクスプローラでプロジェクト直下の `Open Technical Notes.bat` をダブルクリックします。
3. ローカルサーバーが起動し、既定のブラウザで `http://127.0.0.1:8765/` を開きます。起動済みなら同じサーバーを再利用します。
4. 「新規ノート」から作成すると、VS Code でプロジェクトと Markdown を開きます。MPE の保存時出力と目次更新には、VS Code の監視タスクが必要です。

サーバーを停止するには、起動したターミナルで `Ctrl + C` を押すか、そのウィンドウを閉じます。お気に入りには上記の URL を登録できます。停止中はバッチを再実行してください。

手動起動も可能です。

```powershell
python tools/note_server.py --open
```

### タスクバーから起動する

1. `Open Technical Notes.bat` を右クリックし、「その他のオプションを表示」→「送る」→「デスクトップ（ショートカットを作成）」などからショートカットを作ります。
2. ショートカットの「プロパティ」を開きます。「リンク先」を次の形式に変更します。プロジェクトの場所は実際のパスに置き換えてください。

   ```text
   C:\Windows\System32\cmd.exe /c ""C:\実際の場所\technical_note\Open Technical Notes.bat""
   ```

3. 同じプロパティの「アイコンの変更」→「参照」で、プロジェクト内の `assets/icons/technical-note.ico` を選びます。「OK」→「適用」で保存します。
4. ショートカットを右クリックし、「その他のオプションを表示」からタスクバーへのピン留めを試します。Windows の設定によっては項目が表示されない場合があります。

アイコンはタイトル左の書類を元にしたものです。ショートカットは ICO ファイルを参照するため、移動した場合はアイコンを再指定してください。元の SVG は `assets/icons/technical-note.svg` です。

## 別のPCで使い始める

1. リポジトリ全体を取得します。`assets/`、`notes/`、`templates/`、`tools/`、`.crossnote/`、`.vscode/` を含めてください。
2. VS Codeと [Markdown Preview Enhanced](https://marketplace.visualstudio.com/items?itemName=shd101wyy.markdown-preview-enhanced) をインストールします。
3. Python 3.10以降をインストールし、ターミナルで `python --version` が動くことを確認します。追加のPythonパッケージは不要です。
4. VS Codeで `technical_note` フォルダを開きます。信頼できるプロジェクトであることを確認して、ワークスペースを信頼します。
5. 自動タスクを許可します。必要ならコマンドパレットの `Tasks: Manage Automatic Tasks` → `Allow Automatic Tasks` を選びます。
6. MPEのプレビューでコピー機能を使う場合は、以下のユーザー設定を行います。

### MPE のプレビュー設定

1. VS Codeで `Ctrl + Shift + P` を押します。
2. `Preferences: Open User Settings (JSON)`（ユーザー設定を開く）を選びます。
3. 既存の JSON オブジェクト内に次の項目を追加して保存します。

```json
"markdown-preview-enhanced.enablePreviewScripts": true
```

既存の項目との間にはカンマを入れてください。この設定は VS Code のユーザー全体に適用されます。ローカルスクリプトを許可するため、信頼できる Markdown のみをプレビューしてください。

プロジェクト側の `.vscode/settings.json` には `markdown-preview-enhanced.enableScriptExecution` が設定されています。これはコード実行用の別設定です。不要なら `false` にできます。プレビューを開き直してコピーを確認してください。

### 自動監視を許可する

1. `Ctrl + Shift + P` を押し、`Tasks: Manage Automatic Tasks` を選びます。
2. `Allow Automatic Tasks` を選びます。
3. プロジェクトのフォルダを開き直します。ターミナルに `Watching MPE HTML exports and note metadata in ...` と表示されれば起動しています。
4. 起動しない場合は `Ctrl + Shift + P` → `Tasks: Run Task` → `MPE: HTMLコピー機能の監視` を選びます。停止はそのターミナルで `Ctrl + C` です。

自動タスクは信頼済みワークスペースで許可してください。手動で監視する場合はプロジェクト直下で `python -u tools/link_note_copy.py --watch` を実行しても同じです。二重起動は避けてください。

macOS/Linuxなどで `python` が見つからず `python3` を使う場合は、`.vscode/tasks.json` の `command` を2か所とも `python3` に変更してください。
### ひな形の読み込み行を確認する

```text
@import "../../assets/css/note-shared-demo.css"
@import "../../assets/js/note-code-copy.js"
```

この2行はMPEのファイル読み込み構文です。通常のCSSの `@import` でJavaScriptを読み込む構文ではありません。ひな形をそのままコピーすれば追加記入は不要です。

- CSSはプレビューと出力HTMLの共通デザインに使います。
- JSはプレビューのコードコピーボタンを追加します。HTML出力後は監視処理が別途 `<script>` 参照を追加します。
- `notes/ノート名/ノート名.md` からルートの `assets/` を参照する相対パスです。階層を変えたら2行と一覧リンクのパスを調整します。

MPEのコードチャンク実行とJSインポートはプロジェクト設定の `markdown-preview-enhanced.enableScriptExecution`、プレビューのユーザースクリプト許可はユーザー設定の `markdown-preview-enhanced.enablePreviewScripts` を確認してください。拡張機能のバージョンによって許可条件が異なる場合があります。信頼できるプロジェクトでのみ有効にしてください。

### 別 PC での動作確認

1. VS Codeのターミナルで `python --version` を実行します。MPEがなければ `code --install-extension shd101wyy.markdown-preview-enhanced` でもインストールできます。CLIが使えない場合は拡張機能画面で検索してください。
2. `Ctrl + Shift + P` → `Preferences: Open Workspace Settings (JSON)` で `.vscode/settings.json` を確認します。ひな形に含まれる `enableScriptExecution` とコードテーマ設定を確認してください。
3. 同じく `Preferences: Open User Settings (JSON)` で `enablePreviewScripts` を設定します。設定名は前節の完全な名前を使ってください。
4. 自動タスクを許可し、監視ターミナルの起動メッセージを確認します。起動しなければ `Tasks: Run Task` から監視タスクを実行します。
5. ひな形からノートを作り、MPEのプレビューを開きます。Pythonなどのコードブロックにコピーが出るか確認します。
6. `Ctrl + S` で保存し、同じフォルダのHTMLをブラウザで開きます。コピーが出ない場合は監視ログを確認し、HTML内に `technical-note-copy` があるか検索します。トップ一覧は再読み込みして確認します。

### 手動コマンドとトラブル時の確認

プロジェクト直下で実行します。

```powershell
python --version
python -u tools/link_note_copy.py --watch
```

監視を停止してから個別に実行する場合の例です。パスは実際のノート名に置き換えてください。

```powershell
python tools/link_note_copy.py "notes/ノート名/ノート名.html"
python tools/update_catalog.py
```

`python` が見つからない場合は Windows の `py --version` または macOS/Linux の `python3 --version` を確認します。使えるコマンドに合わせて `.vscode/tasks.json` の2か所の `command` と手動コマンドを変更します。監視が二重起動していないことも確認してください。

プレビューだけ反映されない場合は、MPEを使っているか、ユーザー設定、ワークスペースの信頼状態、相対パスを確認します。HTMLだけ反映されない場合は、MPEの出力先と監視ログ、共通CSSへの参照を確認します。ローカルファイルでコピーが失敗する場合はブラウザのクリップボード権限も確認してください。
## 日常の使い方

1. `templates/note-template.md` を `notes/ノート名/ノート名.md` にコピーします。
2. `title`、`category`、`date` を記入します。日付は `YYYY-MM-DD` 形式です。`description` と `tags` は任意です。タグは `[タグ1, タグ2]` のように1行で記入します。
3. 本文を書きます。画像はノートのフォルダに置き、相対パスで参照します。
4. コマンドパレットから `Markdown Preview Enhanced: Open Preview to the Side` を選びます。
5. `Ctrl + S` で保存します。ひな形の `export_on_save` と `html.offline` により、同じフォルダにHTMLが出力されます。
6. 新規作成には `Open Technical Notes.bat` からトップを開きます。閲覧だけなら `index.html` を直接開くこともできます。一覧が変わったら再読み込みしてください。

ひな形のCSS・JS・一覧へのリンクは、上記のノートフォルダ構成を前提にしています。階層を変えた場合は相対パスを調整してください。

## 自動監視

`.vscode/tasks.json` の `MPE: HTMLコピー機能の監視` が、プロジェクトを開いたときに起動します。自動タスクは信頼済みワークスペースで許可されている必要があります。

ターミナルに次の表示が出れば監視中です。

```text
Watching MPE HTML exports and note metadata in ...
Press Ctrl+C to stop.
```

起動しない場合は `Tasks: Run Task` から上記タスクを手動実行できます。監視スクリプトを編集した後は、実行中のタスクを停止して再起動してください。

監視の内部処理は次のとおりです。

- `tools/link_note_copy.py` が `notes/` と `examples/` のHTMLを確認します。共通CSSを参照するHTMLに、コピー用の共通JSリンクを追加します。MPEが再出力してリンクが消えた場合も追加します。
- `notes/` のMarkdownの追加・変更・削除・名前変更を検知すると、`tools/update_catalog.py` を実行します。
- 一覧生成はYAMLの `title`、`category`、`date` を必須とします。空欄や形式不備のノートは警告を出して一時的に一覧から除外します。
- `assets/js/notes-data.js` が更新され、`index.html` の検索・絞り込みに使われます。

監視が止まっている場合、一覧だけなら `python tools/update_catalog.py` で更新できます。HTMLのコピー用リンクだけなら `python tools/link_note_copy.py notes/ノート名/ノート名.html` で追加できます。

## ファイルの役割

| ファイル・フォルダ | 役割 |
|---|---|
| `index.html` | トップページ |
| `assets/css/top.css` | トップのデザイン |
| `assets/css/note-shared-demo.css` | 個別ノートの共通デザイン |
| `assets/js/app.js` | トップの一覧表示・検索・絞り込み |
| `assets/js/notes-data.js` | 自動生成する一覧データ |
| `assets/js/note-code-copy.js` | コードのコピー機能 |
| `templates/note-template.md` | 新規ノートのひな形 |
| `.crossnote/` | MPEのワークスペース設定 |
| `.vscode/` | VS Codeの設定とタスク |
| `tools/` | 一覧更新とHTMLリンク追加の処理 |

MPEのoffline HTMLにはMPE自身のスタイルなどが埋め込まれます。ノートの共通CSSとコピー用JSは外部ファイルを参照するため、別PCへ移す際はフォルダ構成を維持してください。
