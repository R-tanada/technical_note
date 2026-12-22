const assert = require('node:assert/strict');
const {patch} = require('../tools/image-width/caption');
const image = {kind:'image',file:'notes/a/p.png',count:1,index:0,previous:''};
const tag = '![説明](p.png){width=347px}';
const raw = '<!-- table-config: {"widths":[123]} -->\n| A |\n| --- |\n| B |';
const table = {kind:'table',count:1,index:0,original:raw,previous:''};
function change(text, req, title, previous='') {
  const {start,end,value} = patch(text,'notes/a/n.md',{...req,title,previous});
  return text.slice(0,start)+value+text.slice(end);
}
for (const nl of ['\n','\r\n']) {
  const src = [tag,'',raw,'','本文'].join(nl);
  const first = change(src,image,'画像');
  const both = change(first,table,'一覧');
  assert.equal(both,[tag,'','図: 画像','','表: 一覧','',raw,'','本文'].join(nl));
  const renamed = change(both,table,'新規','一覧');
  assert.equal(change(change(renamed,image,'','画像'),table,'','新規'),src);
  assert.throws(()=>change(renamed,table,'古い','一覧'));
  const special = change(src,image,'x*y & <img>');
  assert.equal(change(special,image,'','x*y & <img>'),src);
}
assert.equal(change(tag+'\n'+tag,{...image,count:2,index:1},'後'),tag+'\n'+tag+'\n\n図: 後');
assert.equal(change(raw,table,'表題'),'表: 表題\n\n'+raw);
assert.throws(()=>change(tag,image,'a\nb'));
assert.throws(()=>change('本文'+tag,image,'図'));
assert.throws(()=>change(raw+'X',table,'古い'));
console.log('Caption tests passed');
