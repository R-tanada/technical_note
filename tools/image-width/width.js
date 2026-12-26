'use strict';

// Note paths use forward slashes in Markdown.
function resolveImage(source, target) {
  if (/^[\\/]|:/.test(target)) return;
  const parts = source.split('/').slice(0,-1);
  for (const part of target.split(/[\\/]/)) {
    if (!part || part === '.') continue;
    if (part === '..') {
      if (!parts.length) return;
      parts.pop();
    } else parts.push(part);
  }
  return parts.join('/');
}

// Capture the attribute list only. Leave alt text, titles and surrounding lines intact.
const image = /(?<!\\)!\[(?:\\.|[^\]\\\n])*\]\([ \t]*(?:<([^>\n]+)>|((?:[^()\s]|\([^()\n]*\))+))(?:[ \t]+(?:"[^"\n]*"|'[^'\n]*'))?[ \t]*\)([ \t]*\{[^{}\n]*\})?/g;
const opaque = /^(?: {0,3})(\x60{3,}|~{3,})[^\n]*\n[\s\S]*?(?:^ {0,3}\1[\x60~]*[ \t]*\r?$|(?![\s\S]))|<!--[\s\S]*?-->|(\x60+)[^\n]*?\2/gm;
const widthAttr = /(^|\s)width\s*=\s*(?:"[^"]*"|'[^']*'|[^\s}]+)/i;

function locateImage(text, source, request) {
  const {file, index, count} = request;
  if (typeof file !== 'string' || !/^notes\/.+\.(png|jpe?g|gif|webp|svg)$/i.test(file)
      || !Number.isInteger(index) || index < 0 || !Number.isInteger(count)) {
    throw Error('画像の指定が不正です。');
  }
  const masked = text.replace(opaque, value => ' '.repeat(value.length));
  const matches = [];
  for (const m of masked.matchAll(image)) {
    const raw = (m[1] || m[2]).split(/[?#]/)[0];
    let target;
    try { target = decodeURIComponent(raw); } catch { continue; }
    if (resolveImage(source, target) === file) matches.push(m);
  }
  const match = matches[index];
  if (!match || matches.length !== count) throw Error('画像の参照が変わりました。プレビューを開き直してください。');
  return match;
}

function patch(text, source, request) {
  const {width} = request;
  if (!(width === null || (Number.isInteger(width) && width >= 1 && width <= 16384))) {
    throw Error('画像の指定が不正です。');
  }
  const match = locateImage(text, source, request);
  const end = match.index + match[0].length;
  const start = end - (match[3] || '').length;
  const attrs = text.slice(start, end);
  const value = 'width=' + width + 'px';
  if (!attrs) return {start, end, value:width === null ? '' : '{' + value + '}'};
  const prefix = attrs.slice(0, attrs.indexOf('{') + 1);
  const body = attrs.slice(prefix.length, -1);
  // Quoted attribute values can themselves contain the word "width".
  const tokens = /(?:[^\s"']+|"[^"]*"|'[^']*')+/g;
  const found = [...body.matchAll(tokens)].find(t => /^width=/i.test(t[0]));
  if (found) {
    let next = body.slice(0, found.index) + (width === null ? '' : value) + body.slice(found.index + found[0].length);
    if (width === null) next = next.trim();
    return {start, end, value:next ? prefix + next + '}' : ''};
  }
  if (widthAttr.test(body)) throw Error('幅の指定を width=400px の形式にしてください。');
  return {start, end, value:width === null ? attrs : prefix + body.trimEnd() + (body.trim() ? ' ' : '') + value + '}'};
}

module.exports = {patch, locateImage};
