(function () {
  const embedded = window !== window.parent && typeof window.notePreview?.apply === 'function'
    ? window.notePreview : null;
  if (embedded) window.formatNoteTables = formatTables;
  if (window.__technicalNoteCopyInstalled) return;
  window.__technicalNoteCopyInstalled = true;
  const noteScript = document.currentScript?.src;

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
    const navigation = document.createElement('script');
    navigation.src = '/assets/js/note-navigation.js';
    document.head.append(navigation);
    window.addEventListener('keydown', event => {
      if (document.getElementById('note-preferences')?.shadowRoot.querySelector('dialog[open]')) return;
      if (event.ctrlKey && !event.altKey && !event.shiftKey &&
          (event.code === 'KeyP' || event.key?.toLowerCase() === 'p')) {
        event.preventDefault();
        event.stopImmediatePropagation();
        if (!event.repeat) window.print();
      }
    }, true);
  }

  function installImageResize(imagePath, edit) {
    const source = embedded.sourceUri;
    const handle = document.createElement('a');
    handle.className = 'note-resize';
    handle.draggable = false;
    handle.title = 'ドラッグで幅を変更・Shiftで10px刻み・ダブルクリックで元に戻す';
    handle.textContent = '↘';
    handle.style.cssText = 'display:none;position:fixed;z-index:2147483647;cursor:nwse-resize;' +
      'touch-action:none;user-select:none;text-align:center;text-decoration:none;box-sizing:border-box;padding:0;width:22px;height:22px;border:2px solid white;' +
      'border-radius:6px;color:white;background:#176599;font:700 16px/17px sans-serif;box-shadow:0 1px 4px #0005';
    const label = document.createElement('span');
    label.className = 'note-resize';
    label.style.cssText = 'display:none;position:fixed;z-index:2147483647;pointer-events:none;' +
      'padding:3px 7px;border-radius:5px;color:white;background:#173c58;font:13px/18px sans-serif';
    const border = document.createElement('button');
    border.type = 'button';
    border.className = 'note-border-toggle';
    border.hidden = true;
    border.onclick = () => {
      if (!img?.isConnected) return hide();
      try { embedded.apply('border', destination()); }
      catch (error) { embedded.error(error.message); }
      hide();
    };
    document.body.append(handle, label, border);
    let img, drag, lastTap;
    function position() {
      const rect = img.getBoundingClientRect();
      const right = Math.min(innerWidth - 2, rect.right);
      handle.style.left = right - 22 + 'px';
      handle.style.top = rect.bottom - 22 + 'px';
      label.style.right = innerWidth - right + 26 + 'px';
      label.style.top = rect.bottom - 24 + 'px';
      handle.style.display = 'block';
      const on = img.dataset.noteBorder === '1';
      border.setAttribute('aria-pressed', String(on));
      border.title = on ? '枠線を外す' : '枠線を付ける';
      border.textContent = rect.width < 110 ? (on ? '☑' : '□') : (on ? '✓ 枠線' : '□ 枠線');
      border.style.left = Math.max(2,rect.left + 5) + 'px';
      border.style.top = Math.max(2,rect.bottom - 34) + 'px';
      border.hidden = !!drag;
    }
    function hide() {
      border.hidden = true;
      if (!drag) handle.style.display = 'none';
    }
    document.addEventListener('pointerover', event => {
      if (drag || event.target === handle || event.target === edit || event.target === border) return;
      hide();
      const target = event.target.closest('.markdown-preview img[src]');
      if (!target || !imagePath(target) || !target.naturalWidth) return;
      img = target;
      position();
    });
    document.addEventListener('scroll', hide, true);
    window.addEventListener('resize', hide);

    function destination(width) {
      const file = imagePath(img);
      const copies = [...img.closest('.markdown-preview').querySelectorAll('img[src]')]
        .filter(item => imagePath(item) === file);
      const message = {source, file, width, count:copies.length, index:copies.indexOf(img)};
      return message;
    }
    function commit(width) {
      if (!img.isConnected) return hide();
        try { embedded.apply('resize', destination(width)); }
        catch (error) { embedded.error(error.message); }
        hide();
    }
    handle.ondragstart = event => event.preventDefault();
    handle.onmousedown = event => event.preventDefault();
    handle.onpointerdown = event => {
      if (event.button !== 0 || drag) return;
      border.hidden = true;
      event.stopPropagation();
      handle.setPointerCapture(event.pointerId);
      const rect = img.getBoundingClientRect();
      drag = {x:event.clientX, scale:rect.width / img.offsetWidth, width:img.offsetWidth,
        style:img.getAttribute('style'), id:event.pointerId};
    };
    handle.onpointermove = event => {
      if (event.pointerId !== drag?.id) return;
      const step = event.shiftKey ? 10 : 1;
      const raw = drag.width + (event.clientX - drag.x) / drag.scale;
      const max = Math.min(16384, img.parentElement.clientWidth || 16384);
      drag.next = Math.max(1, Math.min(max, Math.round(raw / step) * step));
      img.style.width = drag.next + 'px';
      img.style.height = 'auto';
      label.textContent = drag.next + 'px';
      label.style.display = 'block';
      position();
    };
    function end(event) {
      if (!drag) return;
      const {style, next, width} = drag;
      drag = null;
      label.style.display = 'none';
      if (event.type !== 'pointerup' || !next || next === width) {
        if (style === null) img.removeAttribute('style');
        else img.setAttribute('style', style);
      }
      if (event.type === 'pointerup') {
        if (next && next !== width) {
          lastTap = null;
          commit(next);
        } else if (lastTap?.img === img && event.timeStamp - lastTap.time < 500) {
          lastTap = null;
          commit(null);
        } else {
          lastTap = {img, time:event.timeStamp};
        }
      }
      if (embedded && !img.isConnected) hide();
      else position();
    }
    handle.onpointerup = handle.onpointercancel = handle.onlostpointercapture = end;
  }

  function installImageEditor() {
    const server = parent.location.origin;
    const edit = document.createElement('a');
    edit.textContent = '✎ 画像編集';
    edit.title = '画像を編集';
    edit.style.cssText = 'position:fixed;z-index:2147483646;display:none;padding:5px 11px;' +
      'background:#15466b;color:white;border-radius:6px;font:14px/1.5 sans-serif;text-decoration:none';
    document.body.append(edit);

    function imagePath(img) {
      const url = new URL(img.src);
      if (url.origin !== parent.location.origin) return;
      let path;
      try { path = decodeURIComponent(url.pathname); } catch { return; }
      const index = path.lastIndexOf('/notes/');
      if (index >= 0 && /\.(png|jpe?g|gif|webp|svg)$/i.test(path)) return path.slice(index + 1);
    }

    installImageResize(imagePath, edit);
    window.noteCaptionImagePath = imagePath;
    const hide = () => { edit.style.display = 'none'; };
    document.addEventListener('scroll', hide, true);
    window.addEventListener('resize', hide);
    document.addEventListener('pointerover', event => {
      if (event.target === edit) return;
      hide();
      const img = event.target.closest('.markdown-preview img[src]');
      if (!img) return;
      const path = imagePath(img);
      if (!path || !/\.png$/i.test(path)) return;
      const rect = img.getBoundingClientRect();
      edit.href = server + '/assets/image-editor.html?path=' + encodeURIComponent(path);
      edit.dataset.path = path;
      edit.style.top = Math.max(4, rect.top + 5) + 'px';
      edit.style.right = Math.max(4, innerWidth - rect.right + 5) + 'px';
      edit.style.display = 'block';
    });

      edit.onclick = event => {
        event.preventDefault();
        hide();
        embedded.image(edit.dataset.path);
      };
  }
  function setTableWidths(table, widths) {
    const cells = table.rows[0]?.cells;
    if (!cells || cells.length !== widths.length) return;
    const sizes = widths.map(n => Number.isInteger(n) && n > 0 && n <= 10000 ? n : 52);
    const total = sizes.reduce((a,b) => a+b,0);
    // Keep the preferred pixel width, shrinking proportionally in a narrower viewport.
    table.style.tableLayout = 'fixed';
    table.style.width = 'min(100%, ' + (total + 1) + 'px)';
    sizes.forEach((size,i) => { cells[i].style.width = (100 * size / total) + '%'; });
  }
  if (embedded) window.setNoteTableWidths = setTableWidths;

  function formatTables(root = document) {
    for (const table of root.querySelectorAll('table[data-note-table]')) {
      if (table.dataset.noteSized === table.dataset.noteTable) continue;
      let settings;
      try { settings = JSON.parse(decodeURIComponent(table.dataset.noteTable)); } catch { continue; }
      if (!settings) continue;
      table.dataset.noteSized = table.dataset.noteTable;
      const px = n => Number.isInteger(n) && n > 0 && n <= 10000 ? n + 'px' : '';
      if (Array.isArray(settings.widths) && settings.widths.some(px)) setTableWidths(table, settings.widths);
      Array.from(table.rows).forEach((row, y) => {
        row.style.height = px(settings.heights?.[y]);
        Array.from(row.cells).forEach((cell, x) => {
          let key = '';
          for (let i = x + 1; i; i = Math.floor((i - 1) / 26)) key = String.fromCharCode(65 + (i-1)%26) + key;
          for (const rule of String(settings.styles?.[key + (y+1)] || '').split(';')) {
            const [property, value] = rule.trim().split(':');
            if (/^(color|background-color|font-weight|font-style|text-align)$/.test(property)
                && /^[\w #(),-]+$/.test(value || '')) cell.style.setProperty(property, value.trim());
          }
        });
      });
    }
  }

  function start() {
    if (embedded) {
      installImageEditor();
      return;
    }
    const captions = document.createElement('script');
    captions.src = new URL('note-captions.js', noteScript || new URL('../../assets/js/note-code-copy.js', document.baseURI));
    document.head.append(captions);
    window.addEventListener('note-table-format', () => formatTables());
    formatTables();
    installNoteActions();
    installButtons();
    new MutationObserver(installButtons).observe(document.body, { childList: true, subtree: true });
  }
  if (embedded) start();
  else if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
