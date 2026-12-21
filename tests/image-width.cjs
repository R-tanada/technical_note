const assert = require('node:assert/strict');
const {patch} = require('../tools/image-width/width');

const source = 'notes/テスト/a.md';
const base = {file:'notes/テスト/例 1.png', index:0, count:1, width:487};
const tag = '![画像](例%201.png)';
function change(text, extra = {}) {
  const {start, end, value} = patch(text, source, {...base, ...extra});
  return text.slice(0, start) + value + text.slice(end);
}
assert.equal(change(tag), tag + '{width=487px}');
assert.equal(change(tag + '{width="25%" .abc}'), tag + '{width=487px .abc}');
assert.equal(change(tag + '{width=487px}', {width:null}), tag);
assert.equal(change(tag + '{.abc width=487px}', {width:null}), tag + '{.abc}');
assert.equal(change(tag + '{#id}'), tag + '{#id width=487px}');
const examples = ['`' + tag + '`', '~~~', tag, '~~~', '<!-- ' + tag + ' -->', ''].join('\r\n');
assert.equal(change(examples + tag), examples + tag + '{width=487px}');
const second = '![別の説明](<例 1.png> "表題")';
assert.equal(change(tag + second, {count:2, index:1}), tag + second + '{width=487px}');
assert.throws(() => change(tag + tag));
assert.throws(() => change(tag, {width:-12}));
assert.throws(() => change(tag, {file:'notes/別/例 1.png'}));
console.log('Image width tests passed');
