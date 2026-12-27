async function settings(data) {
 const response=await fetch('/api/settings',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});
 const result=await response.json();
 if(!response.ok)throw Error(result.error || '設定の読み込みに失敗しました。');
 return result;
}

function applyTheme(doc,v){
 const {style}=doc.documentElement,hex=v.color;
 const pairs={'#315EAC':'#B86A19','#08796F':'#AD4739','#AE610C':'#315EAC','#B34C38':'#087069','#7055A7':'#69721A','#363636':'#565656'};
 const [r,g,b]=hex.slice(1).match(/../g).map(x=>parseInt(x,16));
 const max=Math.max(r,g,b),min=Math.min(r,g,b),range=max-min;
 const hue=range===0?0:60*(max===r?(g-b)/range:max===g?2+(b-r)/range:4+(r-g)/range);
 const point=pairs[hex.toUpperCase()]||(range<10?'#555':'hsl('+((hue+180)%360)+' 62% 32%)');
 style.setProperty('--note-point',point);
 style.setProperty('--note-warm',hex.toUpperCase()==='#315EAC'?'#FFF8ED':'color-mix(in srgb,'+point+' 7%,white)');

 style.setProperty('--note-accent',hex);

 const light=(r*299+g*587+b*114)/1000>152;
 style.setProperty('--note-contrast',light?'#191919':'white');
 style.setProperty('--note-text',light?'color-mix(in srgb,'+hex+' 52%,black)':hex);
 style.setProperty('--note-face','"'+v.face+'",Meiryo,system-ui,sans-serif');
 style.setProperty('--note-size',v.size+'px');
 style.setProperty('--note-max',v.width);
 doc.documentElement.dataset.noteLevel=v.level;
}

export async function previewTheme(doc){
 const {theme}=await settings({action:'load'});
 applyTheme(doc,theme);
}

export async function installSettings(gear){
 const host=document.createElement('div');
 host.id='note-preferences';
 const root=host.attachShadow({mode:'open'});
 root.innerHTML=`<link rel="stylesheet" href="/assets/css/settings.css">
<dialog id="prefs" aria-label="設定">
<div class="head"><strong>設定</strong><div class="grow"></div><button id="dismiss" aria-label="閉じる">✕</button></div>
<div class="body"><div class="menu"><button id="appearance" class="on">◐　外観</button><button id="keyboard">⌨　キー設定</button></div>
<section id="looks"><h4>ノートの外観</h4>
<div class="field"><span>アクセントカラー</span><span id="colorName"></span></div>
<div class="field"><div id="themes"></div><label class="picker"><input type="color" id="custom" title="色を選択"><output id="hex"></output></label></div>
<div class="field"><span>色の強さ</span><div class="modes" id="amount"></div></div>
<hr>
<div class="field"><label for="face">フォント</label><select id="face"><option value="BIZ UDPGothic">BIZ UDPゴシック</option><option value="Yu Gothic Medium">游ゴシック Medium</option><option value="Meiryo">メイリオ</option></select></div>
<div class="field"><label for="size">文字サイズ</label><div class="row"><input type="range" id="size" min="13" max="22"><output id="px"></output></div></div>
<div class="field"><label for="width">ノート最大幅</label><select id="width"><option>846px</option><option>980px</option><option>1080px</option><option>1150px</option><option value="none">全幅</option></select></div>
<div class="sample"><strong><span>01</span>　測定結果</strong>回転速度と効率の関係を確認する。<div><b>POINT</b>　最大効率は 94.5% です。</div></div>
</section>
<section id="keys" hidden><h4>キーボードショートカット</h4><div class="quiet">キー表示をクリックしてから、Ctrl または Alt と英数字を押します。Shift も追加できます。Esc で入力を中止します。</div><div id="notice" role="alert"></div><div id="bindings"></div><div class="quiet">編集画面で使用するキーを設定します。Ctrl+P は印刷用に固定です。</div></section></div>
<footer><button id="reset">初期設定に戻す</button><div class="grow"></div><button id="cancel">キャンセル</button><button id="save" class="primary">保存</button></footer>
</dialog>`;
 document.body.append(host);
 const $=id=>root.getElementById(id);
 const fields=['save','math','table','formatTable','bold','italic','strike','underline','red','yellow','clear'];
 const unpack=data=>({...data.theme,keys:fields.map(field=>data.keys[field])});
 let saved,defaults,keys,listening=-1,level;
 function values(){
  return {color:$('custom').value.toUpperCase(),level,face:$('face').value,size:Number($('size').value),width:$('width').value};
 }
 function applyText(){
  $('px').textContent=$('size').value+'px';
  applyTheme(document,values());
 }
function mode(id,items,choose){$(id).innerHTML=items.map((item,i)=>'<button>'+item+'</button>').join('');[...$(id).children].forEach((b,i)=>b.onclick=()=>{[...$(id).children].forEach(x=>x.classList.toggle('on',x===b));choose(i)})}
const colors=[['青緑','#08796F'],['藍色','#315EAC'],['琥珀','#AE610C'],['赤茶','#B34C38'],['すみれ','#7055A7'],['無彩色','#363636']];

function paint(hex){
 applyTheme(document,{...values(),color:hex});
 $('custom').value=hex;
 $('hex').textContent=hex.toUpperCase();
 [...$('themes').children].forEach((b,i)=>b.classList.toggle('on',colors[i][1]===hex.toUpperCase()));
 $('colorName').textContent=colors.find(c=>c[1]===hex.toUpperCase())?.[0]||'カスタム';
}
mode('themes',colors.map(()=>''),i=>paint(colors[i][1]));
[...$('themes').children].forEach((b,i)=>{b.style.setProperty('--dot',colors[i][1]);b.title=colors[i][0];b.setAttribute('aria-label',b.title)});
mode('amount',['控えめ','標準','強め'],i=>{level=i;paint($('custom').value)});
$('custom').oninput=e=>paint(e.target.value);
const names=['保存','数式入力','表の挿入','表の整形','太字','斜体','取り消し線','下線','赤文字','黄色マーカー','装飾解除'];
function loadPrefs(v){
 keys=v.keys.slice();listening=-1;
 for(const k of ['size','face','width'])$(k).value=v[k];
 $('custom').value=v.color;$('amount').children[v.level].click();applyText();drawKeys();
}
for(let k of ['size','face','width'])$(k).oninput=applyText;
function drawKeys(msg=''){
 $('notice').textContent=msg;
 $('bindings').replaceChildren();
 names.forEach((name,i)=>{
  let row=document.createElement('div');row.className='keyrow';
  row.innerHTML='<span class="grow">'+name+'</span><button class="bind"></button><button>解除</button>';
  const b=row.querySelector('button');
  b.textContent=listening===i?'キーを入力…':keys[i]||'未設定';
  b.classList.toggle('listening',listening===i);
  b.onclick=()=>{listening=i;drawKeys()};
  row.lastChild.onclick=()=>{keys[i]='';listening=-1;drawKeys()};
  $('bindings').append(row);
 });
}
function tab(k){
 listening=-1;drawKeys();
 $('looks').hidden=k;$('keys').hidden=!k;
 $('appearance').classList.toggle('on',!k);$('keyboard').classList.toggle('on',k);
}
$('keyboard').onclick=()=>tab(true);$('appearance').onclick=()=>tab(false);

function cancel(){if(!busy){loadPrefs(saved);$('prefs').close()}}
$('dismiss').onclick=$('cancel').onclick=cancel;
$('prefs').oncancel=e=>{e.preventDefault();cancel()};
$('reset').onclick=()=>loadPrefs(defaults);
window.addEventListener('keydown',e=>{
 if(!$('prefs').open||listening<0)return;
 e.preventDefault();e.stopImmediatePropagation();
 if(e.key==='Escape'){listening=-1;drawKeys();return}
 if(['Alt','Control','Shift'].includes(e.key))return;
 if(!(e.ctrlKey||e.altKey)||!/^([a-z0-9])$/i.test(e.key))return drawKeys('Ctrl または Alt と英数字を組み合わせてください。');
 const v=[e.ctrlKey&&'Ctrl',e.altKey&&'Alt',e.shiftKey&&'Shift',e.key.toUpperCase()].filter(Boolean).join('+');
 const other=keys.indexOf(v);
 if(v==='Ctrl+P')return drawKeys('Ctrl+P は印刷用です。');
 if(other>=0&&other!==listening)return drawKeys(v+' は「'+names[other]+'」に設定済みです。');
 keys[listening]=v;listening=-1;drawKeys();
},true);

 let busy=false;
 async function reload(){
  const data=await settings({action:'load'});
  saved=unpack(data);defaults=unpack(data.defaults);
  applyTheme(document,saved);
 }
 gear.onclick=async()=>{
  try{await reload();loadPrefs(saved);tab(false);$('prefs').showModal()}
  catch(error){alert(error.message)}
 };
 $('save').onclick=async()=>{
  if(listening>=0)return drawKeys('キーを入力するか、Esc で入力を中止してください。');
  if(busy)return;
  busy=true;
  $('prefs').inert=true;
  try{
   const data=await settings({action:'save',theme:values(),keys:Object.fromEntries(fields.map((field,i)=>[field,keys[i]]))});
   saved=unpack(data);
   applyTheme(document,saved);
   $('prefs').close();
  }catch(error){alert(error.message)}
  finally{busy=false;$('prefs').inert=false}
 };
 window.addEventListener('pageshow',e=>{if(e.persisted)reload()});
 await reload();
}
