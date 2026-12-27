(function () {
  'use strict';
  const embedded = window !== window.parent && typeof window.notePreview?.apply === 'function'
    ? window.notePreview : null;
  if (window.__noteTables || !embedded) return;
  window.__noteTables = true;
  const base = document.currentScript.src;
  const nonce = document.currentScript.nonce;
  const source = embedded.sourceUri;
  let editor, loading;
  const modelReady = resource('table-model.js');
  const cssReady = resource('../css/table-editor.css');
  const known = new WeakSet();
  let opening = false;
  document.addEventListener('dblclick', event => {
    const cell = event.target.closest('td,th');
    const table = cell?.closest('table');
    if (!table || !known.has(table) || event.target.closest('a,button,input,textarea')) return;
    event.preventDefault();
    event.stopPropagation();
    openTable(table, cell, event);
  }, true);
  function attach() {
    for (const table of document.querySelectorAll('.markdown-preview table')) {
      if (!eligible(table) || known.has(table)) continue;
      known.add(table);
      table.classList.add('note-editable');
      if (!table.title) table.title = 'セルをダブルクリックして表を編集';
    }
    if (editor && !editor.panel.isConnected) {
      const replacement = noteTables(editor.root)[editor.index];
      if (replacement?.isConnected) mount(editor, replacement);
    }
  }
  function eligible(t) {
    return t.tHead && !t.closest('pre,code,.katex,.mathjax,.note-sheet');
  }
  function noteTables(root) {
    return [...root.querySelectorAll('table')].filter(eligible);
  }
  window.noteCaptionTable = async table => {
    const root = table.closest('.markdown-preview');
    const rendered = noteTables(root);
    const index = rendered.indexOf(table);
    const [,text] = await Promise.all([modelReady,currentText()]);
    const list = window.noteTableModel.tables(text);
    if (index < 0 || list.length !== rendered.length || !table.isConnected ||
        list[index].align.length !== table.rows[0].cells.length) {
      throw Error('表を確認できません。プレビューを更新してください。');
    }
    return {index,count:list.length,original:list[index].raw.replace(/\r\n/g,'\n')};
  };
  attach();
  new MutationObserver(attach).observe(document.body, {childList:true, subtree:true});

  function contentWidth(root) {
    const css = getComputedStyle(root);
    return Math.floor(root.clientWidth - parseFloat(css.paddingLeft) - parseFloat(css.paddingRight)) - 1;
  }
  function visibleWidths(table) {
    const cells = Array.from(table.rows[0].cells);
    return window.noteTableModel.distribute(cells.map(cell => cell.getBoundingClientRect().width),
      table.offsetWidth - 1);
  }

  // Hit zones sit over the right edges only. No controls are inserted into the table.
  let target, drag;
  const grips = [];
  function hideGrip() {
    if (drag) return;
    grips.forEach(el=>el.remove());
    grips.length = 0;
    target = null;
  }
  function positionGrips() {
    const rect = target.getBoundingClientRect();
    grips.forEach((grip,i) => {
      const edge = target.rows[0].cells[i].getBoundingClientRect().right;
      grip.style.left = edge - 5 + 'px';
      grip.style.top = rect.top + 'px';
      grip.style.height = rect.height + 'px';
    });
  }
  document.addEventListener('pointerover', event => {
    if (drag || grips.includes(event.target)) return;
    const table = event.target.closest('table');
    if (table && target === table) return;
    hideGrip();
    if (editor || !known.has(table) || !window.noteTableModel) return;
    target = table;
    Array.from(table.rows[0].cells).forEach((cell,index) => {
      const grip = document.createElement('div');
      grip.className = 'note-table-grip';
      grip.tabIndex = -1;
      grip.title = (index+1)+'列目の幅を変更';
      grip.onpointerdown = event => {
        if (event.button !== 0 || drag || !table.isConnected) return;
        event.preventDefault();
        grip.focus({preventScroll:true});
        grip.setPointerCapture(event.pointerId);
        grip.classList.add('active');
        const root = table.closest('.markdown-preview');
        drag = {grip, index, id:event.pointerId, x:event.clientX, widths:visibleWidths(table),
          limit:contentWidth(root), styles:[table,...table.rows[0].cells].map(el=>[el,el.style.cssText])};
      };
      grip.onpointermove = moveColumn;
      grip.onpointerup = grip.onpointercancel = grip.onlostpointercapture = finishResize;
      grips.push(grip);
      document.body.append(grip);
    });
    positionGrips();
  });
  document.addEventListener('scroll',hideGrip,true);
  window.addEventListener('resize',hideGrip);

  function moveColumn(event) {
    if (!drag || drag.id !== event.pointerId || !target.isConnected) return;
    const {widths,index,x,limit} = drag;
    const next = window.noteTableModel.resizeColumn(widths,index,event.clientX-x,limit);
    if (next[index] === (drag.next || widths)[index]) return;
    drag.next = next;
    window.setNoteTableWidths(target,next);
    positionGrips();
  }
  async function finishResize(event) {
    if (!drag || (event.pointerId != null && drag.id !== event.pointerId)) return;
    const {grip,id,next,widths,index,styles} = drag;
    const table = target;
    drag = null;
    if (grip.hasPointerCapture(id)) grip.releasePointerCapture(id);
    hideGrip();
    if (!next || !table.isConnected) return;
    if (event.type !== 'pointerup' || next[index] === widths[index]) {
      for (const [el,style] of styles) el.style.cssText = style;
      return;
    }
    try {
      const request = await window.noteCaptionTable(table);
      embedded.apply('table', {...request, resizeWidths:next});
    } catch (error) { embedded.error(error.message); }
  }
  window.addEventListener('keydown', event => {
    if (drag && event.key === 'Escape') finishResize(event);
  });

  function resource(file) {
    return new Promise((resolve, reject) => {
      const css = file.endsWith('.css');
      const el = document.createElement(css ? 'link' : 'script');
      el.onload = resolve;
      el.onerror = () => reject(Error('読み込めませんでした：' + file));
      if (css) { el.rel = 'stylesheet'; el.href = new URL(file, base); }
      else { if (nonce) el.nonce = nonce; el.src = new URL(file, base); }
      document.head.append(el);
    });
  }
  async function libraries() {
    const dir = '../vendor/jspreadsheet/';
    await Promise.all([modelReady, cssReady,
      resource(dir+'jsuites.css'), resource(dir+'jspreadsheet.css')]);
    await resource(dir+'jsuites.js');
    await resource(dir+'jspreadsheet.js');
  }
  async function currentText() {
    return embedded.text();
  }
  function close() {
    if (!editor) return;
    const previous = editor;
    editor = null;
    previous.fitObserver?.disconnect();
    if (embedded) delete embedded.commitTable;
    clearTimeout(previous.timer);
    previous.table.classList.remove('note-editing');
    previous.outside.remove();
    previous.panel.remove();
    window.jspreadsheet.destroy(previous.grid, true);
  }
  function mount(state, table) {
    hideGrip();
    state.table = table;
    table.classList.add('note-editing');
    table.before(state.outside, state.panel);
  }
  function show(table, text, cell, event) {
    const model = window.noteTableModel;
    const rendered = noteTables(table.closest('.markdown-preview'));
    const tables = model.tables(text);
    const index = rendered.indexOf(table);
    const current = tables[index];
    if (!current || rendered.length !== tables.length || current.rows.length !== table.rows.length ||
        current.align.length !== table.rows[0].cells.length) {
      throw Error('Markdown の表を特定できません。保存してプレビューを更新してください。');
    }
    const x = cell.cellIndex, y = cell.parentElement.rowIndex;
    const panel = document.createElement('section');
    const outside = document.createElement('a');
    outside.className = 'note-sheet-outside';
    outside.title = 'クリックで表の変更を反映';
    outside.tabIndex = -1;
    panel.className = 'note-sheet';
    panel.innerHTML = '<header><button data-do="row">＋ 行</button>' +
      '<button data-do="column">＋ 列</button><button data-do="undo">元に戻す</button>' +
      '<button data-do="redo">やり直す</button><button data-do="bold"><b>太字</b></button>' +
      '<label>背景色 <input type="color" value="#fff1b8"></label>' +
      '<button data-do="equal">列幅を均等に</button><button data-do="evenRows">行高を均等に</button>' +
      '<button data-do="fit">ノート幅に合わせる</button><button data-do="auto">自動調整</button>' +
      '<a class="apply" role="button" tabindex="0" title="変更を反映">✓ 反映</a>' +
      '<button data-do="cancel" title="変更を破棄">× キャンセル</button></header>' +
      '<div class="sheet-scroll"><div></div></div><output>表の外をクリックしても反映できます。</output>';
    const grid = panel.querySelector('.sheet-scroll > div');
    const out = panel.querySelector('output');
    const {widths, heights, styles} = current.settings;
    const displayed = visibleWidths(table);
    const rowHeights = Array.from(table.rows,row=>row.offsetHeight);
    const columns = current.align.map((a,i) => ({
      type:'text', width:displayed[i], align:a.endsWith(':') ? (a.startsWith(':') ? 'center' : 'right') : 'left',
      noteAlign:a
    }));
    const state = {panel, outside, grid, source, index, root:table.closest('.markdown-preview')};
    editor = state;
    mount(state, table);
    let initial, initialWidths, autoWidths, widthAction;
    const sheet = window.jspreadsheet(grid, {
      parseFormulas:false, parseHTML:false, tabs:false, toolbar:false, allowExport:false,
      onload:() => requestAnimationFrame(() => {
        if (state !== editor) return;
        const values = snapshot();
        initialWidths = values.settings.widths;
        if (!widths.length) autoWidths = initialWidths;
        initial = JSON.stringify(values);
        const worksheet = grid.querySelector('.jss_worksheet');
        if (worksheet) {
          state.fitObserver = new ResizeObserver(() => {
            const available = grid.parentElement.clientWidth - 14;
            if (available > 0) grid.style.zoom = Math.min(1,available/(worksheet.offsetWidth+4));
          });
          state.fitObserver.observe(worksheet);
          state.fitObserver.observe(panel);
        }
        const target = sheet.getCellFromCoords(x, y);
        sheet.updateSelectionFromCoords(x,y,x,y);
        sheet.openEditor(target, false, event);
        target.scrollIntoView({block:'nearest', inline:'nearest'});
      }),
      worksheets:[{data:current.rows, columns, style:styles, rowResize:true, columnResize:true,
        allowManualInsertRow:false, allowManualInsertColumn:false,
        allowRenameColumn:false, allowComments:false, columnSorting:false, columnDrag:true, rowDrag:true,
        rows:current.rows.map((_, i) => heights[i] ? {height:heights[i]} : {})}]
    })[0];
    const apply = panel.querySelector('.apply');
    let selection = [];
    panel.querySelector('header').addEventListener('pointerdown', () => {
      const cells = sheet.getSelected(true);
      if (cells?.length) selection = cells;
    });
    const paint = (prop, value) => {
      const active = sheet.getSelected(true);
      if (active?.length) selection = active;
      if (!selection.length) { out.textContent = 'セルを選択してください。'; return; }
      for (const key of selection) sheet.setStyle(key, prop, value);
    };
    panel.querySelector('input').onchange = event => paint('background-color', event.target.value);
    function finishCell() {
      const active = grid.querySelector('td.editor');
      if (active) sheet.closeEditor(active,true);
    }
    function measureAuto() {
      const sample = document.createElement('table');
      sample.style.cssText = 'position:absolute;visibility:hidden;max-width:'+contentWidth(state.root)+'px';
      sheet.getData().forEach((row,y) => {
        const tr = sample.insertRow();
        for (const value of row) {
          const cell = document.createElement(y ? 'td' : 'th');
          cell.textContent = value ?? '';
          tr.append(cell);
        }
      });
      state.root.append(sample);
      try { return visibleWidths(sample); }
      finally { sample.remove(); }
    }
    function sizeColumns(action) {
      finishCell();
      const sizes = sheet.getWidth().map(Number);
      const limit = contentWidth(state.root);
      const total = Math.min(limit,sizes.reduce((a,b)=>a+b,0));
      const next = action==='auto' ? measureAuto() :
        action==='equal' ? model.distribute(sizes.map(()=>1),total) : model.distribute(sizes,limit);
      next.forEach((w,i)=>sheet.setWidth(i,w));
      widthAction = action;
      autoWidths = action==='auto' ? sheet.getWidth().map(Number) : null;
    }
    function evenRows() {
      finishCell();
      const rows = grid.querySelectorAll('.jss_worksheet tbody tr');
      const height = Math.max(24,...rowHeights,...Array.from(rows,row=>row.offsetHeight));
      sheet.getData().forEach((_,i)=>sheet.setHeight(i,height));
    }
    const actions = {equal:()=>sizeColumns('equal'), fit:()=>sizeColumns('fit'),
      auto:()=>sizeColumns('auto'), evenRows,
      row:()=>sheet.insertRow(), column:()=>sheet.insertColumn(), undo:()=>sheet.undo(),
      redo:()=>sheet.redo(), bold:()=>paint('font-weight','bold'), cancel:close};
    panel.querySelectorAll('button[data-do]').forEach(el => {
      el.onmousedown = e => e.preventDefault();
      el.onclick = () => actions[el.dataset.do]();
    });
    function snapshot() {
      const rows = sheet.getData().map(row => row.map(v => String(v ?? '').replace(/\r?\n/g, '<br>')));
      const align = sheet.options.columns.map(col => col.noteAlign || '---');
      const styles = {};
      for (const [key, value] of Object.entries(sheet.getStyle() || {})) {
        const style = value.replace(/text-align:[^;]+;/g,'').trim();
        if (style) styles[key] = style;
      }
      const settings = model.config({
        widths:sheet.getWidth().map(v => parseInt(v,10)),
        heights:rows.map((_,i) => parseInt(sheet.getHeight(i) || sheet.options.rows?.[i]?.height,10)), styles
      });
      return {rows, align, settings};
    }
    // The outside area and the explicit apply button both receive real clicks.
    function prepare() {
      finishCell();
      const values = snapshot();
      if (!widthAction && JSON.stringify(values) === initial) return false;
      const sizes = values.settings.widths;
      if (autoWidths && sizes.every((w,i)=>w===autoWidths[i])) {
        values.settings.widths = [];
      } else if (!widthAction && sizes.length === initialWidths.length && sizes.every((w,i)=>w===initialWidths[i])) {
        values.settings.widths = widths;
      } else if (sizes.reduce((a,b)=>a+b,0)>contentWidth(state.root)) {
        values.settings.widths = model.distribute(sizes,contentWidth(state.root));
      }
      const request = {source, index, original:current.raw.replace(/\r\n/g,'\n'), ...values};
      // A width-only operation must not rewrite cells, styles or row heights.
      const before = JSON.parse(initial);
      before.settings.widths = values.settings.widths;
      if (JSON.stringify(before) === JSON.stringify(values)) {
        request.resizeWidths = values.settings.widths;
      }
      const change = model.patch(text, request);
      if (change.value === current.raw) return false;
      embedded.apply('table', request);
    }
    if (embedded) embedded.commitTable = () => {
      if (editor !== state) return true;
      if (!initial) return false;
      try { prepare(); close(); return true; }
      catch (error) { out.textContent = error.message; return false; }
    };
    outside.onclick = apply.onclick = event => {
      event.preventDefault();
      embedded.commitTable?.();
    };
  }
  async function openTable(table, cell, event) {
    if (editor || opening) return;
    opening = true;
    try {
      loading ||= libraries();
      const [text] = await Promise.all([currentText(), loading]);
      if (cell.isConnected) show(table, text, cell, event);
    } catch (error) {
      close();
      const msg = document.createElement('div');
      msg.textContent = error.message;
      msg.style.cssText = 'position:fixed;bottom:12px;right:12px;background:#842625;color:white;padding:12px;z-index:9999';
      document.body.append(msg);
      setTimeout(() => msg.remove(), 8000);
    } finally { opening = false; }
  };
})();
