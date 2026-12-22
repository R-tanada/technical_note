(function () {
  'use strict';
  const imagePath = window.noteCaptionImagePath;
  const editable = !!imagePath && (location.protocol === 'vscode-webview:' ||
    location.hostname.endsWith('.vscode-webview.net'));
  const pairs = new Map();
  const resize = new ResizeObserver(layout);
  function layout() {
    for (const [target, p] of pairs) {
      const rect = target.getBoundingClientRect();
      if (!rect.width) continue;
      const scale = rect.width / target.offsetWidth || 1;
      const width = target.offsetWidth + 'px';
      if (p.style.width !== width) p.style.width = width;
      const box = p.getBoundingClientRect();
      const delta = (rect.left + rect.width/2 - box.left - box.width/2) / scale;
      if (Math.abs(delta) > .25) p.style.left = (parseFloat(p.style.left || 0) + delta) + 'px';
    }
  }
  function scan() {
    const found = new Map();
    for (const p of document.querySelectorAll('.markdown-preview p')) {
      if (p.children.length || p.closest('pre,table,.note-sheet')) continue;
      const match = p.textContent.trim().match(/^(図|表)[:：]\s*(.+)$/);
      if (!match) continue;
      const image = match[1] === '図';
      const block = image ? p.previousElementSibling : p.nextElementSibling;
      const target = image ? block?.lastElementChild : block;
      if (!target?.matches(image ? 'img' : 'table')) continue;
      if (image && target.nextSibling?.textContent.trim()) continue;
      found.set(target, p);
      const title = match[2].trim();
      if (p.dataset.noteCaption !== title) p.dataset.noteCaption = title;
      p.classList.add('note-caption', image ? 'note-figure-title' : 'note-table-title');
      if (editable) p.title = 'ダブルクリックでタイトルを変更';
    }
    for (const [target,p] of pairs) {
      if (found.get(target) === p) continue;
      resize.unobserve(target);
      pairs.delete(target);
      p.classList.remove('note-caption','note-figure-title','note-table-title');
      delete p.dataset.noteCaption;
      p.style.removeProperty('width');
      p.style.removeProperty('left');
      if (editable) p.removeAttribute('title');
    }
    for (const [target,p] of found) {
      if (!pairs.has(target)) resize.observe(target);
      pairs.set(target,p);
    }
    layout();
  }
  scan();
  let frame;
  new MutationObserver(() => {
    if (!frame) frame = requestAnimationFrame(() => { frame = 0; scan(); });
  }).observe(document.body,{childList:true,subtree:true,characterData:true});
  window.addEventListener('resize',layout);
  if (!editable) return;

  let source = JSON.parse(document.getElementById('crossnote-data').dataset.config).sourceUri;
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'note-caption-action';
  const dialog = document.createElement('dialog');
  dialog.className = 'note-caption-dialog';
  // Native implicit submission gives Enter the same trusted link click as a
  // pointer. VS Code ignores synthetic clicks, including link.click().
  dialog.innerHTML = '<form method="dialog"><label>タイトル<input type="text" placeholder="空欄で削除"></label>' +
    '<div><button type="button">キャンセル</button><a role="button"><span>反映</span>' +
    '<button type="submit" hidden tabindex="-1"></button></a></div></form>';
  document.body.append(button,dialog);
  const input = dialog.querySelector('input');
  const apply = dialog.querySelector('a');
  dialog.querySelector('button').onclick = () => dialog.close();
  dialog.addEventListener('keydown', event => {
    if (event.key !== 'Escape' && event.key !== 'Enter') return;
    event.stopPropagation();
    if (event.isComposing || event.keyCode === 229) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      dialog.close();
    }
  });
  let active;
  function hide() { button.hidden = true; }
  hide();
  window.addEventListener('message',({data}) => {
    if (data?.command !== 'updateHtml') return;
    source = data.sourceUri || source;
    hide();
    if (dialog.open) dialog.close();
  });
  document.addEventListener('scroll',hide,true);
  window.addEventListener('resize',hide);
  document.addEventListener('pointerover',event => {
    const el = event.target;
    if (el === button) return;
    hide();
    if (dialog.open || el.closest('.note-sheet,pre,code,.katex,.mathjax')) return;
    const target = el.closest('.markdown-preview img[src], .markdown-preview table');
    if (!target || (target.matches('img') ? !imagePath(target) || target.closest('table') :
        !target.tHead || target.classList.contains('note-editing'))) return;
    active = target;
    const rect = target.getBoundingClientRect();
    if (pairs.has(target)) return;
    const image = target.matches('img');
    const compact = image && (rect.width < 250 || rect.height < 38);
    button.classList.toggle('compact',compact);
    button.textContent = compact ? '＋' : '＋ タイトル追加';
    button.title = 'タイトル追加';
    const left = Math.max(0,rect.left + (image ? 5 : 3));
    let top = Math.max(0,rect.top + (image ? 5 : -26));
    // On narrow thumbnails the existing PNG editor can span the entire top row.
    const edit = compact && document.querySelector('a[data-path][href*="image-editor.html"]');
    if (edit?.offsetWidth) {
      const box = edit.getBoundingClientRect();
      if (box.left < left + 32 && box.bottom + 32 <= rect.bottom) top = box.bottom + 4;
    }
    button.style.left = left + 'px';
    button.style.top = top + 'px';
    button.style.maxWidth = image ? Math.max(0,rect.right - left - 5) + 'px' : '';
    button.style.maxHeight = image ? Math.max(0,rect.bottom - top - 5) + 'px' : '';
    button.hidden = false;
  });
  button.onclick = () => open(active);
  document.addEventListener('dblclick',event => {
    for (const [target,p] of pairs) {
      if (event.target !== p) continue;
      event.preventDefault();
      event.stopImmediatePropagation();
      open(target);
      return;
    }
  },true);

  async function open(target) {
    hide();
    if (!target?.isConnected || dialog.open) return;
    const root = target.closest('.markdown-preview');
    const previous = pairs.get(target)?.dataset.noteCaption || '';
    const request = {source,previous};
    try {
      if (target.matches('img')) {
        const file = imagePath(target);
        if (!file) throw Error('ノート内の画像が対象です。');
        const copies = [...root.querySelectorAll('img[src]')].filter(img => imagePath(img) === file);
        Object.assign(request,{kind:'image',file,index:copies.indexOf(target),count:copies.length});
      } else {
        Object.assign(request,{kind:'table'},await window.noteCaptionTable(target));
      }
      if (!target.isConnected || request.source !== source) return;
      input.value = previous;
      function update() {
        const bytes = new TextEncoder().encode(JSON.stringify({...request,title:input.value}));
        let data = '';
        for (const byte of bytes) data += String.fromCharCode(byte);
        apply.href = 'vscode://technical-note.image-width/caption?' +
          btoa(data).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
        apply.querySelector('span').textContent = previous && !input.value.trim() ? '削除' : '反映';
      }
      input.oninput = update;
      update();
      apply.onclick = () => setTimeout(() => dialog.close(),0);
      dialog.showModal();
      input.select();
    } catch (error) {
      button.textContent = error.message;
      button.hidden = false;
    }
  }
})();
