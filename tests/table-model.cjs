const assert = require('node:assert/strict');
const {tables, patch, config} = require('../assets/js/table-model');

const input = '| 項目 | 値 |\r\n| :--- | ---: |\r\n| $P=VI$ | a\\|b |';
const before = '~~~\r\n' + input + '\r\n~~~\r\n\r\n' + input + '\r\n\r\n';
const text = before + input + '\r\n\r\n本文';
const parsed = tables(text);
assert.equal(parsed.length, 2);
assert.deepEqual(parsed[1].rows[1], ['$P=VI$', 'a|b']);
const req = {
  index:1, original:input.replace(/\r\n/g,'\n'),
  rows:[...parsed[1].rows, ['電力', '400']], align:parsed[1].align,
  settings:{widths:[120,210], heights:[null,45], styles:{B2:'font-weight: bold;'}}
};
const edit = patch(text, req);
assert.equal(text.slice(0,edit.start), before);
assert.equal(text.slice(edit.end), '\r\n\r\n本文');
const updated = tables(edit.value)[0];
assert.deepEqual(updated.rows, req.rows);
assert.deepEqual(updated.settings, req.settings);
assert.deepEqual(updated.align, req.align);
assert.equal(updated.raw,edit.value);
assert.throws(() => patch(text.replaceAll('電力', 'xx').replaceAll('P=VI','X'), req));
assert.throws(() => patch(text, {...req,rows:[['too few']]}));
assert.throws(() => patch(text, {...req,align:['---','<img>']}));
assert.deepEqual(config({styles:{A2:'background-image: url(foo);', B2:'color: #abcdef;'}}).styles,
  {B2:'color: #abcdef;'});
console.log('Table model tests passed');
