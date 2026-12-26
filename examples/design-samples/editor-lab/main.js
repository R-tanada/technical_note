import * as monaco from 'monaco-editor/esm/vs/editor/editor.api.js';
import 'monaco-editor/esm/vs/basic-languages/markdown/markdown.contribution.js';
import 'monaco-editor/esm/vs/editor/contrib/find/browser/findController.js';
import MarkdownIt from 'markdown-it';
import katex from 'katex';
import purify from 'dompurify';
import {change} from '../../../tools/image-width/decoration.js';
import initialText from './example.md';
import './design.css';

const $=s=>document.querySelector(s), all=s=>[...document.querySelectorAll(s)];
const worker=URL.createObjectURL(new Blob([WORKER_JS],{type:'text/javascript'}));
window.MonacoEnvironment={getWorker:()=>new Worker(worker)};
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
for(const [key,id] of [['file','doc'],['help','help'],['save','save'],['sync','sync']]) $('#'+id).insertAdjacentHTML('afterbegin',icon(key));
for(const b of all('[data-view]')) {b.innerHTML=icon(b.dataset.view);b.ariaLabel=b.title}
$('#sync').ariaLabel='スクロール同期';
const sample=initialText.replace(/\r\n/g,'\n');
const storageKey='technical-notes-editor-lab-v1';
let saved=sample;
try{saved=(localStorage.getItem(storageKey)??sample).replace(/\r\n/g,'\n')}catch{}
const ed=monaco.editor.create($('#editor'),{
 value:saved,language:'markdown',theme:'vs-dark',automaticLayout:true,
 minimap:{enabled:false},fontSize:15,lineHeight:26,fontFamily:'Consolas,"Yu Gothic Medium",Meiryo,monospace',
 padding:{top:18,bottom:25},lineNumbersMinChars:3,wordWrap:'on',scrollBeyondLastLine:false,
 renderLineHighlight:'line',glyphMargin:false,folding:false,contextmenu:false,
 scrollbar:{verticalScrollbarSize:10},overviewRulerLanes:0,overviewRulerBorder:false,
 unicodeHighlight:{ambiguousCharacters:false,nonBasicASCII:false},stickyScroll:{enabled:false},
 ariaLabel:'比較用Markdown'
});
const model=ed.getModel(), frame=$('iframe'), grip=$('#grip'), main=$('main');
model.setEOL(monaco.editor.EndOfLineSequence.LF);
let skin='B', mode='split', sync=true, renderTimer, article, preview, blocks=[],outline=[],moving='',unlock;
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
const ratios={A:49,B:48,C:41};
function updateState(){
 const text=ed.getValue(),dirty=text!==saved;
 $('#state').textContent=dirty?'● 未保存':saved===sample?'サンプル':'保存済み';
 $('#state').classList.toggle('dirty',dirty);
 $('#count').textContent=text.replace(/\s/g,'').length.toLocaleString()+' 文字';
}
function save(){
 const text=ed.getValue();
 try {localStorage.setItem(storageKey,text);saved=text;updateState();$('#state').textContent='保存しました'}
 catch {alert('このブラウザではローカル保存が無効です。')}
}
$('#save').onclick=save;
$('#reset').onclick=()=>{
 if(ed.getValue()!==sample&&!confirm('編集内容をサンプルに戻しますか？ Ctrl+Z で取り消せます。'))return;
 ed.pushUndoStop();ed.executeEdits('sample',[{range:model.getFullModelRange(),text:sample}]);ed.pushUndoStop();ed.setScrollTop(0);ed.setPosition({lineNumber:1,column:1});ed.focus()
};
$('#help').onclick=()=>$('dialog').showModal();
$('#ok').onclick=()=>$('dialog').close();
window.onbeforeunload=e=>{if(ed.getValue()!==saved){e.preventDefault();e.returnValue=''}};
function apply(key){
 ed.focus();
 if(key==='undo'||key==='redo'||key==='find')return ed.trigger('toolbar',key==='find'?'actions.find':key,null);
 const sel=ed.getSelection(),a=model.getOffsetAt(sel.getStartPosition()),b=model.getOffsetAt(sel.getEndPosition()),text=model.getValue();
 if(a===b){$('#state').textContent='文字を選択してください';setTimeout(updateState,1400);return}
 let e;
 if(key==='bold'||key==='italic'){
  const wrap=key==='bold'?'**':'*',n=wrap.length;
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
 const b=document.createElement('button');b.title=title;b.ariaLabel=title;b.innerHTML=html||icon(cmd);b.onmousedown=e=>e.preventDefault();b.onclick=()=>apply(cmd);$('#actions').append(b)
}
document.addEventListener('keydown',e=>{
 if(e.isComposing||$('dialog').open)return;
 const key=e.key.toLowerCase();
 if((e.ctrlKey||e.metaKey)&&key==='s'){e.preventDefault();save();return}
 if(!ed.hasTextFocus())return;
 const cmd=e.altKey?({r:'red',y:'yellow',u:'underline',z:'clear'})[key]:e.ctrlKey?({b:'bold',i:'italic'})[key]:null;
 if(cmd){e.preventDefault();e.stopPropagation();apply(cmd)}
},true);

const md=new MarkdownIt({html:true,breaks:true});
const math=(s,display)=>katex.renderToString(s,{displayMode:display,throwOnError:false,trust:false,output:'html',maxExpand:500,maxSize:20});
md.inline.ruler.before('escape','math',(state,silent)=>{
 const m=state.src.slice(state.pos).match(/^\$([^$\n]+)\$/);
 if(!m)return false;
 if(!silent){const t=state.push('html_inline','',0);t.content=math(m[1],false)}
 state.pos+=m[0].length;return true;
});
md.block.ruler.before('fence','formula',(state,start,end,silent)=>{
 const line=n=>state.src.slice(state.bMarks[n],state.eMarks[n]).trim();
 if(line(start)!=='$$')return false;
 let n=start+1;while(n<end&&line(n)!=='$$')n++;
 if(n===end)return false;
 if(!silent){const t=state.push('html_block','',0);t.content=math(state.getLines(start+1,n,0,false),true);t.map=[start,n+1]}
 state.line=n+1;return true;
});
md.core.ruler.push('locations',state=>{
 for(const t of state.tokens)if(t.map&&t.level===0&&t.nesting===1)t.attrSet('data-line',t.map[0]+1+'')
});
function plot(){
 const svg='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 480 215"><rect width="480" height="215" fill="white"/><g stroke="#dbe3ee"><path d="M50 30H450M50 78H450M50 126H450M50 174H450M50 30V174"/></g><g fill="#445b70" font-family="sans-serif" font-size="12"><text x="15" y="18">W</text><text x="409" y="207">rpm</text><text x="19" y="37">600</text><text x="19" y="82">400</text><text x="19" y="130">200</text><text x="30" y="178">0</text></g><path stroke="#1264ba" stroke-width="3" d="M50 174L440 23" fill="none"/>'+[1,2,3,4].map(i=>'<circle r="5" fill="#1264ba" cx="'+(50+i*97.5)+'" cy="'+(174-i*37.75)+'"/><text text-anchor="middle" font-size="12" fill="#445b70" font-family="sans-serif" x="'+(50+97.5*i)+'" y="190">'+i*750+'</text>').join('')+'</svg>';
 return 'data:image/svg+xml;charset=utf-8,'+encodeURIComponent(svg)
}
const chart=plot();
function render(){
 if(!article)return;
 const text=ed.getValue(), y=frame.contentWindow.scrollY;
 const html=md.render(text.replace(/^(.*!\[.*?\]\(output\.svg\))\{width=(\d+)px\}/gm,'$1'));
 article.innerHTML=purify.sanitize(html,{USE_PROFILES:{html:true,svg:true},FORBID_TAGS:['style','iframe','form','video','audio','object','embed','link','base','meta']});
 for(const img of article.querySelectorAll('img')){
  if(img.getAttribute('src')==='output.svg'){img.src=chart;img.width=Number(text.match(/output\.svg\)\{width=(\d+)/)?.[1]||480)}
 }
 for(const p of article.querySelectorAll('p')){
  const m=p.textContent.match(/^(図|表)[:：]\s*(.+)$/);
  if(!m)continue;
  const fig=m[1]==='図',target=fig?p.previousElementSibling?.querySelector('img'):p.nextElementSibling;
  if(!target||(!fig&&target.tagName!=='TABLE'))continue;
  p.className='note-caption '+(fig?'note-figure-title':'note-table-title');
  p.dataset.noteCaption=m[2];if(fig)p.style.width=target.width+'px'
 }
 blocks=[...article.querySelectorAll('[data-line]')];
 outline=[...article.querySelectorAll('h2,h3')].map(h=>{
  const btn=document.createElement('button');btn.textContent=h.textContent;btn.title=h.textContent;btn.className=h.tagName==='H3'?'sub':'';
  btn.onclick=()=>{const line=Number(h.dataset.line);ed.setPosition({lineNumber:line,column:1});ed.revealLineNearTop(line);h.scrollIntoView({block:'start'});if(mode!=='preview')ed.focus()};
  return {btn,line:Number(h.dataset.line)}
 });
 $('#outline').replaceChildren(...outline.map(x=>x.btn));
 frame.contentWindow.scrollTo(0,y);position();
}
function position(){
 const pos=ed.getPosition();
 $('#position').textContent=pos.lineNumber+' 行　'+pos.column+' 列';
 const active=outline.filter(x=>x.line<=pos.lineNumber).pop();
 for(const x of outline)x.btn.classList.toggle('active',x===active)
}
ed.onDidChangeCursorPosition(position);
ed.onDidChangeModelContent(()=>{updateState();clearTimeout(renderTimer);renderTimer=setTimeout(render,150)});
function follow(editorMoved){
 const win=frame.contentWindow;
 if(!sync||!article||mode!=='split'||grip.classList.contains('drag'))return;
 const direction=editorMoved?'source':'result';
 if(moving&&moving!==direction)return;
 const maxA=ed.getScrollHeight()-ed.getLayoutInfo().height,maxB=preview.documentElement.scrollHeight-win.innerHeight;
 if(maxA<=0||maxB<=0)return;
 let a=0,b=0;
 const offset=editorMoved?ed.getScrollTop():win.scrollY;
 const anchors=blocks.map(el=>[ed.getTopForLineNumber(Number(el.dataset.line)),el.getBoundingClientRect().top+win.scrollY]);
 anchors.push([maxA,maxB]);
 for(const pt of anchors){
  const endA=Math.min(maxA,pt[0]),endB=Math.min(maxB,pt[1]);
  if(endA<=a||endB<=b)continue;
  if(endA===maxA||endB===maxB){pt[0]=maxA;pt[1]=maxB}
  if(offset<=pt[editorMoved?0:1]+1||pt[0]===maxA){
   moving=direction;clearTimeout(unlock);unlock=setTimeout(()=>moving='',85);
   if(editorMoved)win.scrollTo(0,b+(offset-a)/(pt[0]-a)*(pt[1]-b));
   else ed.setScrollTop(a+(offset-b)/(pt[1]-b)*(pt[0]-a));
   break;
  }
  a=endA;b=endB;
 }
}
ed.onDidScrollChange(e=>{if(e.scrollTopChanged)follow(true)});
frame.onload=()=>{
 preview=frame.contentDocument;article=preview.querySelector('article');
 if(!article)return;
 preview.addEventListener('click',e=>{if(e.target.closest('a'))e.preventDefault()});
 preview.addEventListener('keydown',e=>{if(e.ctrlKey&&e.key==='s'){e.preventDefault();save()}});
 frame.contentWindow.addEventListener('scroll',()=>follow(false));
 render()
};
frame.srcdoc='<!doctype html><html lang="ja"><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src &#39;none&#39;; style-src &#39;unsafe-inline&#39;; font-src data:; img-src data:"><style>'+PREVIEW_STYLE+'body{margin:0}html{background:#f7f7f7} img{max-width:100%;height:auto}pre{padding:15px;overflow:auto;background:#e9eef5}article{min-height:100vh}.markdown-preview.markdown-preview{--note-padding:12px clamp(18px,4vw,38px) 64px}.markdown-preview.markdown-preview h1{font-size:clamp(24px,4.3vw,36px)}.markdown-preview.markdown-preview table{line-height:1.5}.markdown-preview.markdown-preview p.note-caption{font-weight:400} blockquote p{line-height:1.8} [data-line]{scroll-margin-top:18px}</style><body for="html-export"><article class="markdown-preview crossnote"></article></body></html>';
function layout(){
 document.body.dataset.skin=skin;document.body.dataset.mode=mode;
 for(const b of all('nav button'))b.setAttribute('aria-pressed',String(b.dataset.skin===skin));
 for(const b of all('[data-view]'))b.setAttribute('aria-pressed',String(b.dataset.view===mode));
 $('[data-view=split]').innerHTML=icon(skin==='C'?'stack':'split');
 $('#sync').setAttribute('aria-pressed',String(sync));$('#sync').disabled=mode!=='split';
 grip.setAttribute('aria-orientation',skin==='C'?'horizontal':'vertical');
 main.style.setProperty('--ratio',ratios[skin]+'%');
 ed.updateOptions({theme:skin==='B'?'vs':'vs-dark',lineNumbers:skin==='B'?'off':'on',lineHeight:skin==='B'?29:26,lineDecorationsWidth:skin==='B'?18:8});
 requestAnimationFrame(()=>{ed.layout();follow(true)})
}
for(const b of all('nav button'))b.onclick=()=>{skin=b.dataset.skin;mode='split';history.replaceState(null,'','#'+skin);layout()};
for(const b of all('[data-view]'))b.onclick=()=>{mode=b.dataset.view;layout()};
$('#sync').onclick=()=>{sync=!sync;layout()};
function resize(n){ratios[skin]=Math.min(76,Math.max(24,n));main.style.setProperty('--ratio',ratios[skin]+'%');ed.layout()}
grip.onpointerdown=e=>{grip.setPointerCapture(e.pointerId);grip.classList.add('drag');document.body.classList.add('dragging')};
grip.onpointermove=e=>{if(!grip.hasPointerCapture(e.pointerId))return;const r=main.getBoundingClientRect();resize(100*(skin==='C'?(r.bottom-e.clientY)/r.height:(e.clientX-r.left)/r.width))};
grip.onlostpointercapture=()=>{grip.classList.remove('drag');document.body.classList.remove('dragging');follow(true)};
grip.ondblclick=()=>resize(skin==='C'?41:49);
grip.onkeydown=e=>{if(e.key.startsWith('Arrow')){e.preventDefault();resize(ratios[skin]+(['ArrowUp','ArrowRight'].includes(e.key)?3:-3))}};
if(/^#[ABC]$/.test(location.hash))skin=location.hash.slice(1);
layout();updateToc();updateState();position();

