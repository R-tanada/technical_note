const $=s=>document.querySelector(s), all=s=>[...document.querySelectorAll(s)];
const icons={
 help:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M9 9a3 3 0 1 1 5 2.3Q12 13 12 14M12 17v.2',
 file:'M5 2h9l5 5v15H5z M14 2v6h5M8 12h8m-8 4h6',
 save:'M4 3h13l4 4v14H3V3z M8 3v6h8V3 M7 21v-8h10v8',
 edit:'M3 5h18v14H3z M7 9h10m-10 3h7m-7 3h4',
 split:'M3 4h18v16H3zM12 4v16',stack:'M3 4h18v16H3zM3 12h18',
 preview:'M2 12Q12-3 22 12Q12 27 2 12z M15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
 sync:'M9 14l6-6M7 10l-3 3a5 5 0 0 0 7 7l3-3M10 7l3-3a5 5 0 0 1 7 7l-3 3',
 undo:'M8 5L3 10l5 5m-5-5h11a6 6 0 0 1 5 9',
 redo:'M16 5l5 5-5 5m5-5H10a6 6 0 0 0-5 9',
 clear:'M3 14L14 3l7 7-11 11H9zM7 10l7 7M10 21h11',
 find:'M16 10a6 6 0 1 1-12 0 6 6 0 1 1 12 0m-2 4l6 6'
};
function icon(k){return '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="'+icons[k]+'"/></svg>'}
for(const [key,id] of [['file','doc'],['save','save'],['sync','sync']]) $('#'+id).insertAdjacentHTML('afterbegin',icon(key));
for(const b of all('[data-view]')) {b.innerHTML=icon(b.dataset.view);b.ariaLabel=b.title}
$('#sync').ariaLabel='スクロール同期';

const storageKey='technical-notes-editor';
const source=new URLSearchParams(location.search).get('source');
async function api(action, fields={}, url='/api/editor'){
 const response=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},
   body:JSON.stringify({source,action,...fields})});
 const data=await response.json();
 if(!response.ok)throw Error(data.error||'通信に失敗しました。');
 return data;
}
async function start(){
 $('#back').onclick=()=>location.replace('/');
 let {text,revision,hasHtml,shortcuts,shortcutWarning}=await api('load');
 if(shortcutWarning) $('#hint').textContent='shortcuts.json の形式またはキーの重複を確認してください。既定値を使用中';
 const bindings=new Map(Object.entries(shortcuts).filter(([,key])=>key).map(([cmd,key])=>[key,cmd]));
 function command(e){
   const key=[e.ctrlKey&&'Ctrl',e.altKey&&'Alt',e.shiftKey&&'Shift',e.key.toUpperCase()].filter(Boolean).join('+');
   return !e.metaKey && bindings.get(key);
 }
 if(shortcuts.save) $('#save').title+=' ('+shortcuts.save+')';
 let saved=text.replace(/\r\n/g,'\n');
 const path='/'+source.split('/').map(encodeURIComponent).join('/');
 document.title=$('#file').textContent=source.split('/').pop();
const ed=monaco.editor.create($('#editor'),{
 value:saved,language:'markdown',theme:'vs',automaticLayout:true,
 minimap:{enabled:false},fontSize:15,lineHeight:26,fontFamily:'Consolas,"Yu Gothic Medium",Meiryo,monospace',
 padding:{top:18,bottom:25},lineNumbersMinChars:3,wordWrap:'on',scrollBeyondLastLine:false,
 renderLineHighlight:'line',glyphMargin:false,folding:false,contextmenu:true,autoClosingBrackets:'always',autoClosingQuotes:'languageDefined',
 quickSuggestions:{other:true,comments:false,strings:true},quickSuggestionsDelay:110,
 wordBasedSuggestions:'off',suggest:{preview:false,showWords:false},tabSize:2,insertSpaces:true,
 scrollbar:{verticalScrollbarSize:10},overviewRulerLanes:0,overviewRulerBorder:false,
 unicodeHighlight:{ambiguousCharacters:false,nonBasicASCII:false},stickyScroll:{enabled:false},
 ariaLabel:'Markdown'
});
const model=ed.getModel(), frame=$('iframe'), grip=$('#grip'), main=$('main');
model.setEOL(monaco.editor.EndOfLineSequence.LF);
const prefsKey=storageKey+'-layout';
let prefs={};
try{prefs=JSON.parse(localStorage.getItem(prefsKey))||{}}catch{}
let mode=['edit','split','preview'].includes(prefs.mode)?prefs.mode:'split', sync=prefs.sync!==false, renderTimer, article, preview, blocks=[],outline=[],moving='',unlock;
const tocKey=storageKey+'-toc';
let showToc=innerWidth>610;
try {showToc=(localStorage.getItem(tocKey)??String(showToc))==='true'}catch{}
function updateToc(){
 $('#toc-panel').hidden=!showToc;
 $('#toc').setAttribute('aria-expanded',String(showToc));
 $('#toc').title=showToc?'目次を隠す':'目次を表示';
 requestAnimationFrame(()=>{ed.layout();follow(true)});
}
$('#toc').onclick=()=>{
 showToc=!showToc;
 try{localStorage.setItem(tocKey,String(showToc))}catch{}
 updateToc();
};
$('#outline').addEventListener('click',()=>{if(innerWidth<=610){showToc=false;updateToc()}});
let ratio=Number.isFinite(prefs.ratio)?Math.max(24,Math.min(76,prefs.ratio)):48;
if(prefs.wrap===false)ed.updateOptions({wordWrap:'off'});
function remember(){
 try{localStorage.setItem(prefsKey,JSON.stringify({mode,sync,ratio,wrap:ed.getRawOptions().wordWrap!=='off'}))}catch{}
}
function updateState(){
 const text=ed.getValue(),dirty=text!==saved;
 $('#state').textContent=dirty?'● 未保存':'保存済み';
 $('#state').classList.toggle('dirty',dirty);
 $('#count').textContent=text.replace(/\s/g,'').length.toLocaleString()+' 文字';
}

const picture=$('#picture'), canvasFrame=picture.querySelector('iframe');
let renderedText, imageSaving=false, pasting=false;
function toggleImageBorder(text,request){
 // Use the resize patch's source range only, keeping the original width and other attributes.
 const {start,end}=resizeImage(text,source,{...request,width:null});
 const attrs=text.slice(start,end);
 const flag='data-note-border=1';
 if(!attrs)return {start,end,value:'{'+flag+'}'};
 const body=attrs.slice(attrs.indexOf('{')+1,-1);
 const tokens=body.matchAll(/(?:[^\s"']+|"[^"]*"|'[^']*')+/g);
 const found=[...tokens].find(t=>/^data-note-border=(?:1|"1"|'1')$/.test(t[0]));
 if(!found)return {start:end-1,end:end-1,value:(body.trim()?' ':'')+flag};
 const rest=(body.slice(0,found.index)+body.slice(found.index+found[0].length)).trim();
 return {start,end,value:rest?attrs.slice(0,attrs.indexOf('{')+1)+rest+'}':''};
}
function patchPreview(kind, request){
 const text=ed.getValue();
 if(renderedText!==text)throw Error('プレビューの更新を待ってから操作してください。');
 const patch=kind==='border'?toggleImageBorder(text,request):
   kind==='table'?frame.contentWindow.noteTableModel.patch(text,request):
   kind==='caption'?caption(text,source,request):resizeImage(text,source,request);
 const {start,end,value}=patch;
 if(text.slice(start,end)===value)return;
 ed.pushUndoStop();
 ed.executeEdits('preview',[{range:monaco.Range.fromPositions(model.getPositionAt(start),model.getPositionAt(end)),text:value}]);
 ed.pushUndoStop();
}
function closeImage(){
 picture.close();
 canvasFrame.src='about:blank';
}
function cancelImage(){
 if(!imageSaving&&confirm('画像の編集を保存せずに閉じますか？'))closeImage();
}
picture.oncancel=e=>{e.preventDefault();cancelImage()};
$('#close-image').onclick=cancelImage;
const bridge={
 sourceUri:source,
 text:()=>ed.getValue(),
 error:message=>{alert(message);render()},
 apply:patchPreview,
 async image(file){
   if(saving&&!await saving)return;
   if(picture.open||ed.getValue()!==renderedText||!flushPreview())return;
   canvasFrame.src='/assets/image-editor.html?path='+encodeURIComponent(file);
   picture.showModal();
 }
};
// Crossnote recreates every image when a width or other Markdown edit is rendered.
const imageVersions=new Map();
function refreshEditedImages(){
 if(!imageVersions.size)return;
 for(const img of article.querySelectorAll('img[src]')){
   let url,file;
   try{
     url=new URL(img.src);
     if(url.origin!==location.origin)continue;
     file=decodeURIComponent(url.pathname.slice(1));
   }catch{continue}
   const version=imageVersions.get(file);
   if(!version||url.searchParams.get('revision')===version)continue;
   url.searchParams.set('revision',version);
   img.src=url.href;
 }
}
window.noteImageEditor={
 cancel:closeImage,
 async save(fields){
   imageSaving=true;
   try{
     if(fields.name){
       const result=await api('rename',{fields,text:ed.getValue(),revision});
       imageVersions.delete(fields.path);
       imageVersions.set(result.path,result.version);
       const view=ed.saveViewState();
       revision=result.revision;
       saved=result.saved.replace(/\r\n/g,'\n');
       // A file rename cannot be undone with an ordinary Markdown undo.
       ed.setValue(result.text);
       ed.restoreViewState(view);
       clearTimeout(renderTimer);
       await render();
       updateState();
     }else{
       const result=await api('save',fields,'/api/annotation/save');
       imageVersions.set(fields.path,result.version);
       refreshEditedImages();
     }
     closeImage();
   }finally{imageSaving=false}
 }
};
window.addEventListener('paste',async event=>{
 if(!$('#editor').contains(event.target)||event.target.closest('.find-widget'))return;
 const image=Array.from(event.clipboardData?.files||[]).find(f=>f.type==='image/png');
 if(!image)return;
 event.preventDefault();event.stopImmediatePropagation();
 if(pasting)return;
 pasting=true;
 const selection=ed.getSelection();
 const mark=model.deltaDecorations([],[{range:selection,options:{stickiness:monaco.editor.TrackedRangeStickiness.NeverGrowsWhenTypingAtEdges}}]);
 try{
   const data=await new Promise((resolve,reject)=>{
     const reader=new FileReader();
     reader.onload=()=>resolve(reader.result);
     reader.onerror=()=>reject(reader.error);
     reader.readAsDataURL(image);
   });
   const {name}=await api('paste',{image:data});
   const range=model.getDecorationRange(mark[0]);
   if(!range)throw Error('画像を保存しました。挿入先を確認してください。 '+name);
   const prefix=model.getLineContent(range.startLineNumber).slice(0,range.startColumn-1).trim()?'\n\n':'';
   const suffix=model.getLineContent(range.endLineNumber).slice(range.endColumn-1).trim()?'\n\n':'';
   ed.pushUndoStop();
   ed.executeEdits('paste-image',[{range,text:prefix+'![]('+name+')'+suffix}]);
   ed.pushUndoStop();
 }catch(error){alert(error.message)}
 finally{model.deltaDecorations(mark,[]);pasting=false}
},true);
function flushPreview(){
 if(picture.open||pasting||preview?.querySelector('.note-caption-dialog[open]'))return false;
 return bridge.commitTable?.()??true;
}
const nonce=crypto.randomUUID().replaceAll('-','');
async function installTools(){
 const win=frame.contentWindow;
 win.notePreview=bridge;
 for(const name of ['note-code-copy','note-captions','table-editor']){
   await new Promise((resolve,reject)=>{
     const script=preview.createElement('script');
     script.nonce=nonce;
     script.src='/assets/js/'+name+'.js';
     script.onload=resolve;script.onerror=()=>reject(Error(name+' を読み込めません。'));
     preview.head.append(script);
   });
 }
}

let saving=null, leaving=false;
function save(){
 if(!flushPreview())return Promise.resolve(false);
 if(saving)return saving;
 const text=ed.getValue();
 $('#save').disabled=true;
 saving=api('save',{text,revision}).then(result=>{
   revision=result.revision;hasHtml=true;saved=text;updateState();
   return text===ed.getValue();
 }).catch(e=>{alert(e.message);return false}).finally(()=>{saving=null;$('#save').disabled=false});
 return saving;
}
$('#save').onclick=save;
async function confirmLeave(){
 if($('#insert-table').open){$('#insert-table').close();return false}
 if(!flushPreview()){
   alert('画像・表・タイトルの操作を完了してから閉じてください。');
   return false;
 }
 if(saving && !await saving)return false;
 if(ed.getValue()===saved)return true;
 const dialog=$('dialog');
 if(dialog.open)return false;
 dialog.returnValue='cancel';
 const choice=new Promise(resolve=>dialog.onclose=()=>resolve(dialog.returnValue));
 dialog.showModal();
 const result=await choice;
 return result==='discard'||(result==='save'&&await save());
}
window.prepareExit=()=>{
 window.exitDecision=null;
 let approvedVersion;
 window.finishExit=()=>{
   leaving=window.exitDecision===true&&approvedVersion===model.getVersionId()&&!picture.open&&!pasting&&!bridge.commitTable;
   return leaving;
 };
 confirmLeave().then(ok=>{
   approvedVersion=model.getVersionId();
   window.exitDecision=ok;
 }).catch(()=>window.exitDecision=false);
};
async function back(){
 if(!await confirmLeave())return;
 leaving=true;
 location.replace(hasHtml?path.slice(0,-3)+'.html':'/');
}
$('#back').onclick=back;
window.onbeforeunload=e=>{if(!leaving&&(ed.getValue()!==saved||picture.open||pasting||bridge.commitTable)){e.preventDefault();e.returnValue=''}};
function apply(key){
 ed.focus();
 if(key==='undo'||key==='redo'||key==='find')return ed.trigger('toolbar',key==='find'?'actions.find':key,null);
 const sel=ed.getSelection(),a=model.getOffsetAt(sel.getStartPosition()),b=model.getOffsetAt(sel.getEndPosition()),text=model.getValue();
 if(a===b){$('#state').textContent='文字を選択してください';setTimeout(updateState,1400);return}
 let e;
 if(key==='bold'||key==='italic'||key==='strike'){
  const wrap=key==='strike'?'~~':key==='bold'?'**':'*',n=wrap.length;
  const off=a>=n&&text.slice(a-n,a)===wrap&&text.slice(b,b+n)===wrap;
  e=off?{start:a-n,end:b+n,value:text.slice(a,b),anchor:a-n,active:b-n}:{start:a,end:b,value:wrap+text.slice(a,b)+wrap,anchor:a+n,active:b+n};
 }else e=change(text,a,b,key);
 if(!e)return;
 ed.pushUndoStop();ed.executeEdits('toolbar',[{range:monaco.Range.fromPositions(model.getPositionAt(e.start),model.getPositionAt(e.end)),text:e.value}]);ed.pushUndoStop();
 ed.setSelection(monaco.Range.fromPositions(model.getPositionAt(e.anchor),model.getPositionAt(e.active)));
}
for(const [cmd,title,html] of [
 ['undo','元に戻す Ctrl+Z'],['redo','やり直す Ctrl+Y'],['bold','太字 Ctrl+B','<b>B</b>'],['italic','斜体 Ctrl+I','<i>I</i>'],['underline','下線 Alt+U','<u>U</u>'],
 ['red','赤文字 Alt+R','<span style="border-bottom:3px solid #ef5050;line-height:17px">A</span>'],['yellow','マーカー Alt+Y','<span style="background:#ffe478;color:#352e12;padding:0 3px">A</span>'],['clear','装飾解除 Alt+Z'],['find','検索 Ctrl+F']
]){
 const b=document.createElement('button');b.title=Object.hasOwn(shortcuts,cmd)?(title.replace(/ (Ctrl|Alt)\+.$/,'')+' '+shortcuts[cmd]).trim():title;b.ariaLabel=b.title;b.innerHTML=html||icon(cmd);b.onmousedown=e=>e.preventDefault();b.onclick=()=>apply(cmd);$('#actions').append(b)
}
installNoteAssist(ed,api);
let printRequested=false;
function printPreview(e){
 if(!e.ctrlKey || e.altKey || e.shiftKey || e.code!=='KeyP')return false;
 e.preventDefault();e.stopImmediatePropagation();
 if(e.repeat || printRequested || !flushPreview())return true;
 if(renderedText===ed.getValue())frame.contentWindow.print();
 else{
   printRequested=true;
   clearTimeout(renderTimer);
   render();
 }
 return true;
}
document.addEventListener('keydown',e=>{
 if(e.isComposing||$('dialog[open]'))return;
 if(printPreview(e))return;
 if(ed.hasTextFocus() && e.ctrlKey && !e.altKey && !e.shiftKey && e.code==='Space'){
   e.preventDefault();e.stopImmediatePropagation();return;
 }
 const cmd=command(e);
 if(!cmd || (cmd!=='save' && !ed.hasTextFocus()))return;
 e.preventDefault();e.stopImmediatePropagation();
 if(cmd==='save'){save();return}
 if(cmd==='clear'&&ed.getSelection().isEmpty()){
   ed.updateOptions({wordWrap:ed.getRawOptions().wordWrap==='on'?'off':'on'});remember();return;
 }
 if(['table','math','formatTable'].includes(cmd)){
   const action=ed.getAction('note.'+(cmd==='table'?'insertTable':cmd));
   if(action?.isSupported())action.run();
 }else apply(cmd);
},true);


let busy=false, theme=true, pending=false;
async function render(){
 if(!article||!frame.contentWindow.formatNoteTables)return;
 if(busy){pending=true;return}
 busy=true;
 const text=ed.getValue(),status=$('.live');
 status.textContent='変換中…';
 try{
  const result=await api('preview',{text,theme});
  if(theme){preview.querySelector('#theme').textContent=result.css;theme=false}
  if(text!==ed.getValue())return;
  draw(result.html);
  status.textContent='リアルタイム';status.classList.remove('error');status.title='';
 }catch(e){status.textContent='変換失敗';status.title=e.message;status.classList.add('error')}
 finally{
   busy=false;
   if(pending){pending=false;render()}
   else if(printRequested){
     printRequested=false;
     if(renderedText===ed.getValue())frame.contentWindow.print();
     else alert('プレビューの更新後にもう一度印刷してください。');
   }
 }
}
function draw(html){
 const y=frame.contentWindow.scrollY;
 frame.contentWindow.dispatchEvent(new Event('resize'));
 article.innerHTML=purify.sanitize(html,{USE_PROFILES:{html:true,svg:true,mathMl:true},FORBID_TAGS:['script','style','iframe','form','video','audio','object','embed','link','base','meta']});
 refreshEditedImages();

 for(const node of article.querySelectorAll('[data-source-line]')){
   const n=Number(node.dataset.sourceLine);
   if(Number.isInteger(n)&&n>0&&n<=model.getLineCount())node.dataset.line=n;
 }
 renderedText=ed.getValue();
 frame.contentWindow.formatNoteTables(article);
 anchors=null;
 blocks=[...article.querySelectorAll('[data-line]')];
 outline=[...article.querySelectorAll('h1[data-line],h2[data-line],h3[data-line]')].map(h=>{
  const btn=document.createElement('button');btn.textContent=h.textContent;btn.title=h.textContent;btn.className=h.tagName==='H3'?'sub':'';
  btn.onclick=()=>{const line=Number(h.dataset.line);ed.setPosition({lineNumber:line,column:1});ed.revealLineNearTop(line);h.scrollIntoView({block:'start'});if(mode!=='preview')ed.focus()};
  return {btn,line:Number(h.dataset.line)}
 });
 $('#outline').replaceChildren(...outline.map(x=>x.btn));
 frame.contentWindow.scrollTo(0,y);position();if(ed.hasTextFocus())queueScroll(true);
}
function position(){
 const pos=ed.getPosition();
 $('#position').textContent=pos.lineNumber+' 行　'+pos.column+' 列';
 const active=outline.filter(x=>x.line<=pos.lineNumber).pop();
 for(const x of outline)x.btn.classList.toggle('active',x===active)
}
ed.onDidChangeCursorPosition(position);
ed.onDidChangeModelContent(()=>{updateState();clearTimeout(renderTimer);renderTimer=setTimeout(render,150)});
// Editor wrapping, image loads and preview redraws can all move a source line.
let anchors;
function scrollMap(win,maxA,maxB){
 const result=[[0,0]],count=model.getLineCount(),scrollY=win.scrollY;
 for(const el of blocks){
   const line=Number(el.dataset.line);
   if(!Number.isInteger(line)||line<1||line>count)continue;
   const a=ed.getTopForLineNumber(line),b=el.getBoundingClientRect().top+scrollY;
   if(a>=maxA||b>=maxB)break;
   const prev=result[result.length-1];
   if(a>prev[0]&&b>prev[1])result.push([a,b]);
 }
 result.push([maxA,maxB]);
 return result;
}
ed.onDidContentSizeChange(()=>{anchors=null});
ed.onDidLayoutChange(()=>{anchors=null});
ed.onDidChangeModelContent(()=>{anchors=null});
function follow(editorMoved){
 const win=frame.contentWindow;
 if(!sync||!article||mode!=='split'||grip.classList.contains('drag'))return;
 const direction=editorMoved?'source':'result';
 if(moving&&moving!==direction)return;
 const maxA=ed.getScrollHeight()-ed.getLayoutInfo().height,maxB=preview.documentElement.scrollHeight-win.innerHeight;
 if(maxA<=0||maxB<=0)return;
 const axis=editorMoved?0:1,offset=editorMoved?ed.getScrollTop():win.scrollY;
 if(!anchors||anchors.at(-1)[0]!==maxA||anchors.at(-1)[1]!==maxB)anchors=scrollMap(win,maxA,maxB);
 let lo=0,hi=anchors.length-1;
 while(hi-lo>1){
   const mid=(lo+hi)>>1;
   if(anchors[mid][axis]<=offset)lo=mid;
   else hi=mid;
 }
 const start=anchors[lo],end=anchors[hi];
 const fraction=(offset-start[axis])/(end[axis]-start[axis]);
 const target=start[1-axis]+fraction*(end[1-axis]-start[1-axis]);
 moving=direction;clearTimeout(unlock);unlock=setTimeout(()=>moving='',85);
 if(editorMoved)win.scrollTo(0,target);
 else ed.setScrollTop(target);
}
let scrollFrame;
function queueScroll(fromEditor){
 if(!sync||mode!=='split'||scrollFrame)return;
 scrollFrame=requestAnimationFrame(()=>{scrollFrame=0;follow(fromEditor)});
}
ed.onDidScrollChange(e=>{if(e.scrollTopChanged)queueScroll(true)});
frame.onload=async()=>{
 preview=frame.contentDocument;article=preview.querySelector('article');
 if(!article)return;
 import("/assets/js/settings.js").then(m=>m.previewTheme(preview)).catch(console.error);
 new ResizeObserver(()=>{anchors=null}).observe(article);
 try{await installTools()}catch(e){alert(e.message);return}
 preview.addEventListener('click',e=>{if(e.target.closest('a'))e.preventDefault()});
 preview.addEventListener('keydown',e=>{if(!e.isComposing&&!printPreview(e)&&command(e)==='save'){e.preventDefault();e.stopPropagation();save()}},true);
 frame.contentWindow.addEventListener('scroll',()=>queueScroll(false));
 render()
};
// Permit only Jspreadsheet's literal selection guard (return false) in handler attributes.
frame.srcdoc='<!doctype html><html lang="ja"><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src &#39;none&#39;; script-src-attr &#39;unsafe-hashes&#39; &#39;sha256-GZIcz60Uwd6wT3vaYke/atSr53TehbYAPepOa3d03Vw=&#39;; script-src &#39;nonce-'+nonce+'&#39;; style-src &#39;unsafe-inline&#39; &#39;self&#39;; font-src data: &#39;self&#39;; img-src data: &#39;self&#39;"><base href="'+path+'"><style id="theme"></style><link rel="stylesheet" href="/assets/css/note-shared-demo.css"><style>body{margin:0}html{background:#fff} img{max-width:100%;height:auto}pre{padding:15px;overflow:auto;background:#e9eef5}article{min-height:100vh}.markdown-preview.markdown-preview{--note-padding:12px clamp(18px,4vw,38px) 64px}.markdown-preview.markdown-preview h1{font-size:clamp(24px,4.3vw,36px)}.markdown-preview.markdown-preview table{line-height:1.5}.markdown-preview.markdown-preview p.note-caption{font-weight:400} blockquote p{line-height:1.8} [data-line]{scroll-margin-top:18px}</style><body for="html-export"><article class="markdown-preview crossnote"></article></body></html>';
function layout(){
 remember();
 document.body.dataset.mode=mode;
 for(const b of all('[data-view]'))b.setAttribute('aria-pressed',String(b.dataset.view===mode));
 $('[data-view=split]').innerHTML=icon('split');
 $('#sync').setAttribute('aria-pressed',String(sync));$('#sync').disabled=mode!=='split';
 grip.setAttribute('aria-orientation','vertical');
 main.style.setProperty('--ratio',ratio+'%');
 ed.updateOptions({lineNumbers:'off',lineHeight:29,lineDecorationsWidth:18});
 requestAnimationFrame(()=>{ed.layout();follow(true)})
}
for(const b of all('[data-view]'))b.onclick=()=>{if(!flushPreview())return;mode=b.dataset.view;layout()};
$('#sync').onclick=()=>{sync=!sync;layout()};
function resize(n){ratio=Math.min(76,Math.max(24,n));if(!grip.classList.contains('drag'))remember();main.style.setProperty('--ratio',ratio+'%');ed.layout()}
grip.onpointerdown=e=>{grip.setPointerCapture(e.pointerId);grip.classList.add('drag');document.body.classList.add('dragging')};
grip.onpointermove=e=>{if(!grip.hasPointerCapture(e.pointerId))return;const r=main.getBoundingClientRect();resize(100*((e.clientX-r.left)/r.width))};
grip.onlostpointercapture=()=>{remember();grip.classList.remove('drag');document.body.classList.remove('dragging');follow(true)};
grip.ondblclick=()=>resize(48);
grip.onkeydown=e=>{if(e.key.startsWith('Arrow')){e.preventDefault();resize(ratio+(['ArrowUp','ArrowRight'].includes(e.key)?3:-3))}};

layout();updateToc();updateState();position();if(mode!=='preview')ed.focus();
}
start().catch(e=>{$('#file').textContent='読み込み失敗';alert(e.message)});
