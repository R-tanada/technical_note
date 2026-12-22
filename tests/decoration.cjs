const assert = require('node:assert/strict');
const {change,analyze} = require('../tools/image-width/decoration');
function edit(text,word,action) {
  const at = text.indexOf(word);
  const e = change(text,at,at+word.length,action);
  assert.ok(e, text + ' ' + action);
  const result = text.slice(0,e.start)+e.value+text.slice(e.end);
  return [result,result.slice(e.anchor,e.active)];
}
const red = word => '<span class="red">'+word+'</span>';
const word = '定格電流';
for (const [action,format] of [['red',red],['yellow',s=>'<mark>'+s+'</mark>'],['underline',s=>'<u>'+s+'</u>']]) {
  const input = '⚙️ 設計\r\n| **'+word+'** | 4 A |';
  const [styled,selection] = edit(input,word,action);
  assert.equal(styled,input.replace('**'+word+'**',format('**'+word+'**')));
  assert.equal(selection,word);
  assert.deepEqual(edit(styled,word,action),[input,word]);
  assert.deepEqual(edit(styled,word,'clear'),[input.replaceAll('**',''),word]);
}
let text = '注意：~~*重要*~~';
for (const action of ['red','underline','yellow']) {
  const [next,sel] = edit(text,'重要',action);
  assert.equal(sel,'重要');
  text = next;
}
assert.equal(edit(text,'重要','red')[0],'注意：<mark><u>~~*重要*~~</u></mark>');
assert.deepEqual(edit(text,'重要','clear'),['注意：重要','重要']);
assert.deepEqual(edit(red('前中後'),'中','red'),[red('前')+'中'+red('後'),'中']);
assert.equal(edit('a <u>下線</u> '+red('赤'),'a <u>下線</u> '+red('赤'),'clear')[0],'a 下線 赤');
assert.equal(edit(red('前<u>中</u>後'),'中','red')[0],red('前')+'<u>中</u>'+red('後'));
for (const sample of ['`test`','```js\ntest\n```','~~~\ntest\n~~~','$$\ntest\n$$','$test$','\\(test\\)','\\[\ntest\n\\]','<!-- test -->','![test](abc.png)','---\ntitle: test\n---']) {
  const i = sample.indexOf('test');
  assert.equal(change(sample,i,i+4,'red'),undefined,sample);
}
assert.equal(analyze('`<mark>code</mark>` '+red('赤')+'<u>下線</u>').pairs.length,2);
assert.equal(change('a|b',0,3,'yellow'),undefined);
assert.equal(change('空',0,0,'red'),undefined);
console.log('Decoration tests passed');
