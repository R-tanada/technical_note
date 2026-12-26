'use strict';
const {locateImage} = require('./width');
const {tables} = require('../../assets/js/table-model');

function patch(text, source, req) {
  const {kind, title, previous, index} = req;
  if (!['image','table'].includes(kind) || typeof title !== 'string' ||
      /[\r\n\0]/.test(title) || !Number.isInteger(index) || index < 0) {
    throw Error('タイトルの指定が不正です。');
  }
  const stale = () => { throw Error('対象が変わりました。プレビューを更新してください。'); };
  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  const gap = eol + eol;
  const image = kind === 'image';
  let at, match;
  if (image) {
    const m = locateImage(text, source, req);
    at = m.index + m[0].length;
    if (!/^ {0,3}$/.test(text.slice(text.lastIndexOf('\n',m.index)+1,m.index)) ||
        !/^[ \t]*(?:\r?\n|$)/.test(text.slice(at))) {
      throw Error('画像は独立した行に置いてください。');
    }
    at += text.slice(at).match(/^[ \t]*/)[0].length;
    match = text.slice(at).match(/^(?:\r?\n[ \t]*){2,}(図[:：][ \t]*([^\r\n]+))(?=\r?\n[ \t]*(?:\r?\n|$)|$)/);
  } else {
    const list = tables(text);
    const table = list[index];
    if (!table || list.length !== req.count || table.raw.replace(/\r\n/g,'\n') !== req.original) stale();
    at = table.start;
    match = text.slice(0,at).match(/(?:^|(?<=\n\n)|(?<=\r\n\r\n))(表[:：][ \t]*([^\r\n]+))(?:\r?\n[ \t]*){2,}$/);
  }
  const old = match ? match[2].trim().replace(/\\([\\*_`~\[\]<>$|&!])/g,'$1') : '';
  if (previous !== old) stale();
  const clean = title.trim();
  const line = (image ? '図: ' : '表: ') + clean.replace(/[\\*_`~\[\]<>$|&!]/g,'\\$&');
  if (match) {
    const start = image ? at : at - match[0].length;
    if (!clean) return {start,end:start+match[0].length,value:''};
    const pos = start + match[0].indexOf(match[1]);
    return {start:pos,end:pos+match[1].length,value:line};
  }
  const before = text.slice(0,at);
  const after = text.slice(at);
  const separate = image ? (after && !/^\r?\n[ \t]*(?:\r?\n|$)/.test(after) ? eol : '')
    : (before && !/\n[ \t]*\r?\n$/.test(before) ? eol : '');
  const value = image ? gap + line + separate : separate + line + gap;
  return {start:at,end:at,value:clean ? value : ''};
}
module.exports = {patch};
