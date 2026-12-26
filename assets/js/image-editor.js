import { AnnotationEditor } from '../vendor/markerjs/markerjs-ui.js';

let host;
try { host = window.parent !== window && window.parent.noteImageEditor; } catch {}
const path = new URLSearchParams(location.search).get('path');
const status = document.querySelector('output');
const main = document.querySelector('main');
const filename = document.querySelector('input');

async function request(action, fields = {}) {
  const response = await fetch('/api/annotation/' + action, {
    method: 'POST', headers: {'Content-Type': 'application/json'},
    body: JSON.stringify({path, ...fields})
  });
  const data = await response.json();
  if (!response.ok) throw Error(data.error);
  return data;
}

function report(error) {
  status.className = 'error';
  status.textContent = error.message;
}

function finish(message) {
  main.replaceChildren();
  status.textContent = message + ' このタブを閉じてプレビューに戻れます。';
  if (host) host.cancel();
  else window.close();
}

async function openEditor() {
  const {image, version, state, references} = await request('load');
  document.title = path.split('/').pop();
  const stem = document.title.slice(0, -4);
  filename.value = stem;
  filename.oninput = () => {
    status.className = '';
    status.textContent = filename.value === stem ? '' : host ? '保存すると画像名と参照先を更新します。' : '参照元の Markdown に未保存の変更がある場合は、保存して画像を開き直してください。';
  };
  const target = new Image();
  target.src = image;
  await target.decode();
  const editor = new AnnotationEditor();
  editor.targetImage = target;
  editor.settings.renderOnSave = true;
  editor.settings.rendererSettings.naturalSize = true;
  let initial;
  editor.markerArea.addEventListener('areashow', () => {
    if (state) editor.restoreState(state);
    initial = JSON.stringify(editor.markerArea.getState());
    filename.disabled = false;
    status.textContent = '';
  }, {once:true});
  editor.addEventListener('editorclose', () => {
    if (confirm('保存せずに閉じますか？')) finish('キャンセルしました。');
  });
  editor.addEventListener('editorsave', async ({detail}) => {
    if (main.inert || filename.disabled || !filename.reportValidity()) return;
    main.inert = true;
    filename.disabled = true;
    status.className = '';
    status.textContent = '保存中…';
    try {
      const fields = {version};
      if (filename.value !== stem) {
        if (!references) throw Error('技術ノートサーバーを再起動してください。');
        fields.name = filename.value;
        fields.references = references;
      }
      if (!fields.name || initial !== JSON.stringify(detail.state)) {
        fields.state = detail.state;
        fields.image = detail.dataUrl;
      }
      if (host) return await host.save({path, ...fields});
      await request('save', fields);
      finish('保存しました。');
    } catch (error) {
      main.inert = false;
      filename.disabled = false;
      report(error);
    }
  });
  main.append(editor);
}

openEditor().catch(report);
