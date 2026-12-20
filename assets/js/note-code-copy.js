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

  function start() {
    installNoteActions();
    installButtons();
    new MutationObserver(installButtons).observe(document.body, { childList: true, subtree: true });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
