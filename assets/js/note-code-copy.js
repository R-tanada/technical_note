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

  function start() {
    installButtons();
    new MutationObserver(installButtons).observe(document.body, { childList: true, subtree: true });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
