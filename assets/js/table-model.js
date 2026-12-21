(function () {
  'use strict';

  function cells(line) {
    const row = line.trim();
    if (!row.includes('|')) return [];
    return row.replace(/^\|/, '').replace(/(?<!\\)\|$/, '')
      .split(/(?<!\\)\|/).map(cell => cell.trim().replace(/\\\|/g, '|'));
  }

  function config(value) {
    const numbers = a => Array.isArray(a) ? a.map(n =>
      Number.isInteger(n) && n > 0 && n <= 10000 ? n : null) : [];
    const styles = {};
    for (const [cell, css] of Object.entries(value?.styles || {})) {
      if (!/^[A-Z]+[1-9]\d*$/.test(cell) || typeof css !== 'string') continue;
      const safe = css.split(';').map(s => s.trim()).filter(s =>
        /^(?:(?:background-color|color):\s*(?:#[\da-f]{3,8}|rgb\([\d, ]+\))|font-weight:\s*bold|font-style:\s*italic|text-align:\s*(?:left|center|right))$/i.test(s));
      if (safe.length) styles[cell] = safe.join(';') + ';';
    }
    return {widths:numbers(value?.widths), heights:numbers(value?.heights), styles};
  }

  function tables(text) {
    const lines = text.split('\n');
    const result = [];
    let offset = 0, fence = '', comment = false;
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i], start = offset;
      offset += line.length + 1;
      if (fence) {
        if (line.trim().startsWith(fence)) fence = '';
        continue;
      }
      if (comment) {
        comment = !line.includes('-->');
        continue;
      }
      if (line.trimStart().startsWith('<!--')) {
        comment = !line.includes('-->');
        continue;
      }
      const marker = line.match(/^ {0,3}(\x60{3,}|~{3,})/);
      if (marker) { fence = marker[1]; continue; }
      if (!line.includes('|') || /^(?:    |\t)/.test(line)) continue;
      const align = cells(lines[i + 1] || '');
      const header = cells(line);
      if (!align.length || align.length !== header.length || !align.every(a => /^:?-+:?$/.test(a))) continue;
      let j = i + 2;
      const rows = [header];
      while (j < lines.length && lines[j].includes('|') && !/^\s*(?:<!--|~~~|\x60\x60\x60)/.test(lines[j])) {
        const row = cells(lines[j]);
        if (row.length > header.length) break;
        while (row.length < header.length) row.push('');
        rows.push(row);
        j++;
      }
      const meta = (lines[i-1] || '').match(/^\s*<!--\s*table-config:\s*(\{.*\})\s*-->\s*$/);
      const from = meta ? start - lines[i-1].length - 1 : start;
      const end = start + lines.slice(i,j).join('\n').replace(/\r$/, '').length;
      result.push({start:from, end, line:i, raw:text.slice(from,end), rows, align,
        settings:config(meta ? JSON.parse(meta[1]) : {})});
      while (++i < j) offset += lines[i].length + 1;
      i--;
    }
    return result;
  }

  function patch(text, req) {
    const t = tables(text)[req.index];
    if (!t || t.raw.replace(/\r\n/g,'\n') !== req.original || !Number.isInteger(req.index)) {
      throw Error('表が変更されました。プレビューから開き直してください。');
    }
    const {rows, align} = req;
    if (!Array.isArray(align) || !align.length || !align.every(a => typeof a === 'string' && /^:?-+:?$/.test(a))
        || !Array.isArray(rows) || !rows.length || !rows.every(row => Array.isArray(row) &&
          row.length === align.length && row.every(cell => typeof cell === 'string' && !/[\r\n\0]/.test(cell)))) {
      throw Error('表の形式を確認してください。セル内改行には <br> を使用してください。');
    }
    const lines = rows.map(row => '| ' + row.map(x => x.trim().replace(/\|/g,'\\|')).join(' | ') + ' |');
    lines.splice(1, 0, '| ' + align.join(' | ') + ' |');
    const settings = config(req.settings);
    if (settings.widths.some(Boolean) || settings.heights.some(Boolean) || Object.keys(settings.styles).length) {
      lines.unshift('<!-- table-config: ' + JSON.stringify(settings) + ' -->');
    }
    return {start:t.start, end:t.end, value:lines.join(text.includes('\r\n') ? '\r\n' : '\n')};
  }
  const model = {tables, patch, config};
  if (typeof module === 'object' && module.exports) module.exports = model;
  else window.noteTableModel = model;
})();
