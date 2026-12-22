'use strict';
const vscode = require('vscode');
const {patch} = require('./width');

exports.activate = context => {
  require('./decoration').register(vscode, context);
  context.subscriptions.push(vscode.window.registerUriHandler({
    async handleUri(uri) {
      if (!['/resize','/table','/caption'].includes(uri.path) || !vscode.workspace.isTrusted) return;
      const caption = uri.path === '/caption';
      const table = uri.path === '/table';
      try {
        const request = JSON.parse(Buffer.from(uri.query, 'base64url').toString('utf8'));
        const doc = vscode.workspace.textDocuments.find(d =>
          d.uri.scheme === 'file' && d.uri.toString() === request.source && d.languageId === 'markdown');
        if (!doc || !vscode.workspace.getWorkspaceFolder(doc.uri)) {
          throw Error('対象の Markdown を技術ノートの VS Code ウィンドウで開いてください。');
        }
        const source = vscode.workspace.asRelativePath(doc.uri, false).replace(/\\/g, '/');
        if (!/^notes\/.+\.md$/i.test(source)) throw Error('notes 内の Markdown が対象です。');
        const text = doc.getText();
        const {start, end, value} = caption ? require('./caption').patch(text, source, request) : table
          ? require('./table-model').patch(text, request)
          : patch(text, source, request);
        if (text.slice(start, end) === value) return;
        const edit = new vscode.WorkspaceEdit();
        edit.replace(doc.uri, new vscode.Range(doc.positionAt(start), doc.positionAt(end)), value);
        const save = !doc.isDirty;
        const version = doc.version;
        if (!await vscode.workspace.applyEdit(edit)) throw Error('変更を反映できませんでした。');
        if (save && doc.version === version + 1 && !await doc.save()) {
          throw Error('変更を反映しました。Markdown を手動で保存してください。');
        }
      } catch (error) {
        vscode.window.showWarningMessage((caption ? 'タイトル：' : table ? '表編集：' : '画像サイズ変更：') + error.message);
      }
    }
  }));
};
