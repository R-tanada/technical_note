(function () {
  if (window.__technicalNoteCopyInstalled) return;
  window.__technicalNoteCopyInstalled = true;

  function installButtons() {
    document.querySelectorAll('pre[data-role="codeBlock"]').forEach(function (pre) {
      if (!pre.querySelector('code') || pre.querySelector('.note-copy-button')) return;
      var language = (pre.getAttribute('data-info') || '').trim().split(/\s+/)[0];
      if (language && !pre.querySelector('.note-code-language')) {
        var label = document.createElement('span');
        label.className = 'note-code-language';
        label.textContent = language;
        pre.appendChild(label);
      }
      var button = document.createElement('button');
      button.type = 'button';
      button.className = 'note-copy-button';
      button.textContent = 'コピー';
      pre.appendChild(button);
    });
  }

  function showResult(button, message) {
    button.textContent = message;
    clearTimeout(button.noteResetTimer);
    button.noteResetTimer = setTimeout(function () {
      button.textContent = 'コピー';
    }, 2500);
  }

  function selectCode(code) {
    var selection = window.getSelection();
    var range = document.createRange();
    range.selectNodeContents(code);
    selection.removeAllRanges();
    selection.addRange(range);
  }

  function copyFromSelection(text) {
    var field = document.createElement('textarea');
    field.value = text;
    field.setAttribute('readonly', '');
    field.style.position = 'fixed';
    field.style.left = '-9999px';
    document.body.appendChild(field);
    field.focus();
    field.select();
    var copied = false;
    try { copied = document.execCommand('copy'); } catch (error) {}
    field.remove();
    return copied;
  }

  document.addEventListener('click', function (event) {
    var link = event.target.closest('a[href]');
    if (link && link.protocol === 'file:' && location.protocol === 'http:' &&
        ['127.0.0.1', 'localhost'].includes(location.hostname)) {
      event.preventDefault();
      if (!event.isTrusted) return;
      fetch('/api/open-file', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: link.href })
      }).then(function (response) {
        return response.json();
      }).then(function (result) {
        if (result.error) alert(result.error);
      }).catch(function () {
        alert('技術ノートのサーバーに接続できません。');
      });
      return;
    }
    var button = event.target.closest('.note-copy-button');
    if (!button) return;
    var code = button.closest('pre').querySelector('code');
    if (!code) return;
    event.preventDefault();
    event.stopPropagation();
    var text = code.textContent;
    if (copyFromSelection(text)) {
      button.focus();
      showResult(button, 'コピーしました');
      return;
    }
    function manualCopy() {
      selectCode(code);
      showResult(button, '選択済み Ctrl+C');
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () {
        showResult(button, 'コピーしました');
      }).catch(manualCopy);
    } else {
      manualCopy();
    }
  }, true);

  function installNoteActions() {
    if (location.protocol !== 'http:' || !['127.0.0.1', 'localhost'].includes(location.hostname)
        || !location.pathname.startsWith('/notes/') || !location.pathname.endsWith('.html')) return;
    const article = document.querySelector('.markdown-preview');
    if (!article) return;
    const back = document.createElement('p');
    back.className = 'note-back';
    const link = document.createElement('a');
    link.href = '/index.html';
    link.textContent = '← 技術ノート一覧へ';
    back.append(link);
    article.prepend(back);

    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'note-edit';
    button.title = 'VS Code で編集';
    button.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 16 17 3l4 4L8 20l-5 1zM14 6l4 4"/></svg>編集';
    button.onclick = async () => {
      button.disabled = true;
      try {
        const source = decodeURIComponent(location.pathname.slice(1, -5)) + '.md';
        const response = await fetch('/api/open-note', {
          method: 'POST', headers: {'Content-Type': 'application/json'},
          body: JSON.stringify({source})
        });
        if (!response.ok) throw Error((await response.json()).error);
      } catch (error) {
        alert('ノートを開けませんでした。 ' + error.message);
      } finally {
        button.disabled = false;
      }
    };
    const heading = article.querySelector('h1');
    if (heading) {
      const row = document.createElement('div');
      row.className = 'note-heading';
      heading.before(row);
      row.append(heading, button);
    } else back.after(button);
  }

  function installImageEditor() {
    const local = location.protocol === 'http:' && ['127.0.0.1', 'localhost'].includes(location.hostname);
    const preview = location.protocol === 'vscode-webview:' || location.hostname.endsWith('.vscode-webview.net');
    if (!local && !preview) return;
    const server = local ? location.origin : 'http://127.0.0.1:8765';
    const edit = document.createElement('a');
    edit.textContent = '✎ 画像編集';
    edit.title = '技術ノートサーバーで開く（Open Technical Notes.bat）';
    edit.style.cssText = 'position:fixed;z-index:2147483646;display:none;padding:5px 11px;' +
      'background:#15466b;color:white;border-radius:6px;font:14px/1.5 sans-serif;text-decoration:none';
    document.body.append(edit);

    function imagePath(img) {
      const url = new URL(img.src);
      if (local ? url.origin !== server : !url.hostname.endsWith('.vscode-resource.vscode-cdn.net')) return;
      let path;
      try { path = decodeURIComponent(url.pathname); } catch { return; }
      const index = path.lastIndexOf('/notes/');
      if (index >= 0 && /\.png$/i.test(path)) return path.slice(index + 1);
    }

    const hide = () => { edit.style.display = 'none'; };
    document.addEventListener('scroll', hide, true);
    window.addEventListener('resize', hide);
    document.addEventListener('pointerover', event => {
      if (event.target === edit) return;
      hide();
      const img = event.target.closest('.markdown-preview img[src]');
      if (!img) return;
      const path = imagePath(img);
      if (!path) return;
      const rect = img.getBoundingClientRect();
      edit.href = server + '/assets/image-editor.html?path=' + encodeURIComponent(path);
      edit.dataset.path = path;
      edit.style.top = Math.max(4, rect.top + 5) + 'px';
      edit.style.right = Math.max(4, innerWidth - rect.right + 5) + 'px';
      edit.style.display = 'block';
    });

    // A VS Code webview cannot receive postMessage from the external browser.
    // Read the local file again when the user returns to this preview.
    const pending = new Set();
    function refresh() {
      if (!pending.size) return;
      for (const img of document.querySelectorAll('.markdown-preview img[src]')) {
        if (!pending.has(imagePath(img))) continue;
        const url = new URL(img.src);
        url.searchParams.set('noteRevision', Date.now());
        img.src = url.href;
      }
    }
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh(); });
    document.addEventListener('pointerenter', refresh);
    window.addEventListener('message', event => {
      if (local && event.origin === server && pending.has(event.data?.savedImage)) {
        const {savedImage, newPath} = event.data;
        if (newPath && newPath !== savedImage) {
          for (const img of document.querySelectorAll('.markdown-preview img[src]')) {
            if (imagePath(img) !== savedImage) continue;
            const url = new URL(img.src);
            url.pathname = '/' + newPath.split('/').map(encodeURIComponent).join('/');
            img.src = url.href;
          }
        }
        refresh();
        pending.delete(event.data.savedImage);
      }
    });
    edit.addEventListener('click', event => {
      const path = edit.dataset.path;
      pending.add(path);
      setTimeout(() => pending.delete(path), 60 * 60 * 1000);
      hide();
      if (local && window.open(edit.href, '_blank', 'popup,width=1120,height=800')) event.preventDefault();
    });
  }

  function start() {
    installImageEditor();
    installNoteActions();
    installButtons();
    new MutationObserver(installButtons).observe(document.body, { childList: true, subtree: true });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
