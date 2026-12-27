'use strict';

// Numbered fields use Monaco's snippet navigation.
const noteTemplates = [
 ['table','表を挿入','table'],
 ['link','リンク','[${1:表示名}](${2:https://})$0'],
 ['linkHtml','HTMLリンク','<a href="${1:https://}">${2:表示名}</a>$0'],
 ['image','画像','![${1:代替テキスト}]($2)$0'],
 ['code','インラインコード','\x60${1:code}\x60$0'],
 ['codeblock','コードブロック','\x60\x60\x60${1:python}\n$2\n\x60\x60\x60\n$0'],
 ['math','インライン数式','\\$$1\\$$0'],
 ['equation','ブロック数式','\\$\\$\n$1\n\\$\\$\n$0'],
 ['note','メモ','> $1'],['quote','引用','> $1'],
 ['task','チェックリスト','- [ ] $1'],['list','箇条書き','- $1'],['numbered','番号付きリスト','1. $1'],
 ['bold','太字','**${1:文字}**$0'],['italic','斜体','*${1:文字}*$0'],
 ['strikethrough','取り消し線','~~${1:文字}~~$0'],
 ...[1,2,3,4,5,6].map(n=>['heading'+n,'見出し '+n,'#'.repeat(n)+' ${1:見出し}$0'])
];
const formulas={
 frac:'{$1}{$2}',dfrac:'{$1}{$2}',tfrac:'{$1}{$2}',sqrt:'{$1}',binom:'{$1}{$2}',
 sum:'_{${1:i=1}}^{${2:n}} $3',prod:'_{$1}^{$2} $3',int:'_{$1}^{$2} $3\\,d${4:x}',
 lim:'_{${1:x} \\to $2} $3',tag:'{${1:1}}',text:'{$1}',overbrace:'{$1}^{$2}',
 underbrace:'{$1}_{$2}',overset:'{$1}{$2}',underset:'{$1}{$2}',
 left:'($1\\right)',begin:'{${1:aligned}}\n$2\n\\end{$1}',
 ...Object.fromEntries('vec bar hat dot ddot tilde widehat widetilde overline underline boxed cancel mathrm mathbf mathit mathbb mathcal boldsymbol operatorname'.split(' ').map(k=>[k,'{$1}']))
};
const mathHelp={frac:'分数',sqrt:'平方根',sum:'総和',int:'積分',tag:'式番号',lim:'極限',vec:'ベクトル',text:'テキスト'};
for(const env of ['matrix','pmatrix','bmatrix','vmatrix','Bmatrix','aligned','cases']){
 formulas[env]='\n'+(env==='aligned'?'$1 &= $2':'$1 & $2')+' \\\\\n'+(env==='aligned'?'$3 &= $4':'$3 & $4')+'\n\\end{'+env+'}';
 mathHelp[env]=env==='aligned'?'複数行の数式':env==='cases'?'場合分け':'行列';
}
function mathItems(symbols){
 return [...new Set([...Object.keys(formulas),...Object.keys(symbols)])].map(name=>{
   const start=formulas[name]?.startsWith('\n')?'begin{'+name+'}':name;
   const body=('\\'+start+(formulas[name]||'')).replaceAll('\\','\\\\');
   return ['\\'+name,mathHelp[name]||symbols[name]||'数式',body+'$0'];
 });
}
// Cache only the state at the end of each completed line. Edits invalidate the suffix.
function scanLine(line,state,number){
 if(number===1&&line==='---')return 'yaml';
 if(state==='yaml')return /^(---|\.\.\.)\s*$/.test(line)?'':'yaml';
 const marker=line.match(/^ {0,3}(\x60{3,}|~{3,})/);
 if(state&&state!=='$$')return marker?.[1].startsWith(state)?'':state;
 if(marker)return marker[1];
 let math=state,code='';
 for(const [token] of line.matchAll(/\\[\\$\x60]|\x60+|\${1,2}/g)){
   if(token[0]==='\\')continue;
   if(token[0]==='\x60'){
     if(!math&&(!code||code===token))code=code?'':token;
   }else if(!code&&(!math||token===math))math=math?'':token;
 }
 return code?'inline':math;
}
function contextReader(model){
 const states=[''];
 model.onDidChangeContent(event=>{
   if(event.isFlush)states.length=1;
   else for(const change of event.changes)states.length=Math.min(states.length,change.range.startLineNumber);
 });
 return pos=>{
   while(states.length<pos.lineNumber){
     const line=states.length;
     const end=scanLine(model.getLineContent(line),states[line-1],line);
     states.push(end==='inline'||end==='$'?'':end);
   }
   const line=model.getLineContent(pos.lineNumber).slice(0,pos.column-1);
   const state=scanLine(line,states[pos.lineNumber-1],pos.lineNumber);
   return !state?'text':state.startsWith('$')?'math':'code';
 };
}
function mathEdit(text,a,b){
 const selected=text.slice(a,b);
 if(a===b&&text.slice(a-1,a+1)==='$$'&&text[a-2]!=='$'&&text[a+1]!=='$'){
   return {start:a-1,end:b+1,value:'$$\n\n$$',left:3,right:3};
 }
 for(const m of text.matchAll(/(?<!\\)\$\$([\s\S]*?)(?<!\\)\$\$|(?<!\\)\$((?:\\.|[^$\n])*)\$/g)){
   const start=m.index,end=start+m[0].length;
   if(start>a||b>end)continue;
   if(m[1]!==undefined){
     const value=m[1].replace(/^\n|\n$/g,'');
     return {start,end,value,left:0,right:value.length};
   }
   const inner=m[2],at=Math.max(0,Math.min(inner.length,a-start-1));
   const before=start&&text[start-1]!=='\n'?'\n':'';
   const after=end<text.length&&text[end]!=='\n'?'\n':'';
   const left=before.length+3+at;
   return {start,end,value:before+'$$\n'+inner+'\n$$'+after,left,right:left+Math.min(inner.length-at,b-a)};
 }
 const wrap=selected.includes('\n')?'$$\n':'$';
 return {start:a,end:b,value:wrap+selected+(wrap==='$'?'$':'\n$$'),left:wrap.length,right:wrap.length+selected.length};
}
function tableText(cols,rows){
 const row=fn=>'| '+Array.from({length:cols},(_,i)=>fn(i)).join(' | ')+' |';
 return [row(i=>'項目'+(i+1)),row(()=>'---'),...Array(rows-1).fill(row(()=>''))].join('\n');
}
function nextList(line){
 const m=line.match(/^([ \t]*(?:>[ \t]*)*)([-+*]|\d+[.)])([ \t]+)(\[[ xX]\]\s+)?(.*)$/);
 if(!m)return null;
 if(!m[5].trim())return '';
 const marker=m[2].replace(/^\d+/,n=>String(Number(n)+1).padStart(n.length,'0'));
 return m[1]+marker+m[3]+(m[4]?'[ ] ':'');
}
function tableCells(line){
 if(!/^\s*\|.*\|\s*$/.test(line))return [];
 const cells=[];
 for(const m of line.matchAll(/(?<!\\)\|((?:\\.|[^|\\])*)(?=\|)/g)){
   const content=m[1].trim(), start=m.index+2+(content?m[1].indexOf(content):Math.min(1,m[1].length));
   cells.push([start,start+content.length]);
 }
 return cells;
}
function formatTable(lines){
 const rows=lines.map(line=>tableCells(line).map(([a,b])=>line.slice(a-1,b-1)));
 if(rows.length<2||!rows[0].length||rows.some(r=>r.length!==rows[0].length)||!rows[1].every(x=>/^:?-+:?$/.test(x)))return;
 const size=s=>Array.from(s).reduce((w,c)=>w+(/[^\x00-\xff]/.test(c)?2:1),0);
 const widths=rows[0].map((_,i)=>rows.reduce((w,row)=>Math.max(w,size(row[i])),5));
 return rows.map((row,y)=>'| '+row.map((v,i)=>{
   if(y!==1)return v+' '.repeat(widths[i]-size(v));
   const a=v.startsWith(':')?':':'',b=v.endsWith(':')?':':'';
   return a+'-'.repeat(widths[i]-a.length-b.length)+b;
 }).join(' | ')+' |').join('\n');
}
if(typeof module==='object')module.exports={mathEdit,contextReader,tableText,nextList,tableCells,formatTable,mathItems};

function installNoteAssist(ed,api){
 const model=ed.getModel(),M=monaco,L=M.languages,K=M.KeyCode;
 const contextAt=contextReader(model);
 let math;
 const offset=p=>model.getOffsetAt(p);
 const range=(a,b)=>M.Range.fromPositions(model.getPositionAt(a),model.getPositionAt(b));
 function change({start,end,value,left=value.length,right=left}){
   ed.pushUndoStop();
   ed.executeEdits('input',[{range:range(start,end),text:value}]);
   ed.setSelection(range(start+left,start+right));
   ed.pushUndoStop();
   ed.revealPositionInCenterIfOutsideViewport(ed.getPosition());
 }
 const dialog=document.querySelector('#insert-table'),form=dialog.querySelector('form');
 const grid=form.querySelector('.cells'),cols=form.elements.cols,rows=form.elements.rows;
 let anchor;
 function paint(){
   const x=cols.valueAsNumber,y=rows.valueAsNumber;
   form.querySelector('output').value=form.checkValidity()?x+'列 × '+y+'行':'';
   [...grid.children].forEach((el,i)=>el.classList.toggle('chosen',i%10<x&&Math.floor(i/10)<y));
 }
 for(let i=0;i<80;i++){
   const cell=document.createElement('button');
   cell.type='button';cell.tabIndex=-1;
   const x=i%10+1,y=Math.floor(i/10)+1;
   cell.ariaLabel=x+'列 '+y+'行';
   cell.onpointermove=()=>{if(+cols.value!==x||+rows.value!==y){cols.value=x;rows.value=y;paint()}};
   cell.onclick=()=>{cell.onpointermove();form.requestSubmit()};
   grid.append(cell);
 }
 grid.onkeydown=e=>{
   if(e.key==='Enter'){e.preventDefault();form.requestSubmit();return}
   const d={ArrowLeft:-1,ArrowRight:1,ArrowDown:1,ArrowUp:-1}[e.key];
   if(!d)return;
   e.preventDefault();
   const field=/Left|Right/.test(e.key)?cols:rows;
   field.value=Math.max(1,Math.min(+field.max,+field.value+d));paint();
 };
 form.oninput=paint;
 form.querySelector('section button').onclick=()=>dialog.close();
 dialog.onclose=()=>ed.focus();
 function picker(prefix=''){
   if(dialog.open)return;
   const sel=ed.getSelection();
   let start=offset(sel.getStartPosition()),end=offset(sel.getEndPosition());
   if(prefix)start-=prefix.length;
   else if(sel.isEmpty()&&/\btable$/i.test(model.getLineContent(sel.startLineNumber).slice(0,sel.startColumn-1)))start-=5;
   anchor={start,end};
   cols.value=rows.value=3;paint();dialog.showModal();grid.focus();
 }
 form.onsubmit=e=>{
   e.preventDefault();
   const {start,end}=anchor, text=model.getValue();
   const before=text.slice(0,start), after=text.slice(end);
   const gap=s=>!s||s.endsWith('\n\n')?'':s.endsWith('\n')?'\n':'\n\n';
   const prefix=gap(before),suffix=!after||after.startsWith('\n\n')?'':after.startsWith('\n')?'\n':'\n\n';
   const left=prefix.length+2;
   dialog.close();
   change({start,end,value:prefix+tableText(+cols.value,+rows.value)+suffix,left,right:left+3});
 };
 ed.addAction({id:'note.insertTable',label:'表を挿入',run:()=>picker()});
 ed.addAction({id:'note.math',label:'数式の切り替え',run:()=>{
   const sel=ed.getSelection();
   change(mathEdit(model.getValue(),offset(sel.getStartPosition()),offset(sel.getEndPosition())));
 }});
 const tableCommand='note.tableFromSuggestion';
 M.editor.registerCommand(tableCommand,(_,prefix)=>picker(prefix));
 const kind=L.CompletionItemKind;
 L.registerCompletionItemProvider('markdown',{
   triggerCharacters:['\\','(','/','#'],
   async provideCompletionItems(doc,pos,ctx,token){
     const current=doc.getLineContent(pos.lineNumber).slice(0,pos.column-1);
     const context=contextAt(pos);
     if(context==='code')return;
     const span=n=>new M.Range(pos.lineNumber,pos.column-n,pos.lineNumber,pos.column);
     const path=current.match(/(!?)\[[^\]]*\]\(([^()\s]*)$/);
     if(path&&context==='text'){
       const raw=path[2];
       if(raw.includes(':')||raw.startsWith('/'))return;
       if(raw.startsWith('#')){
         const headings=document.querySelector('.output iframe').contentDocument.querySelectorAll('article :is(h1,h2,h3,h4,h5,h6)[id]');
         return {suggestions:Array.from(headings,h=>({label:'#'+h.id,detail:h.textContent,insertText:'#'+h.id,range:span(raw.length),kind:kind.Reference}))};
       }
       const directory=raw.slice(0,raw.lastIndexOf('/')+1);
       const {entries}=await api('paths',{directory}).catch(()=>({entries:[]}));
       if(token.isCancellationRequested)return;
       const suggestions=entries.filter(s=>!path[1]||/\/$|\.(png|gif|webp|svg|jpe?g)$/i.test(s)).map(label=>{
         const folder=label.endsWith('/');
         return {label,range:span(raw.length-directory.length),kind:folder?kind.Folder:kind.File,
           insertText:label.replace(/[%#?()\s]/g,c=>c==='('?'%28':c===')'?'%29':encodeURIComponent(c)),
           command:folder?{id:'editor.action.triggerSuggest',title:'フォルダを開く'}:undefined};
       });
       return {suggestions};
     }
     const formula=context==='math',prefix=current.match(formula?/\\[A-Za-z]*$/:/[A-Za-z][A-Za-z0-9]*$/)?.[0]||'';
     if(!prefix&&current.trim()&&!formula&&!/\s$/.test(current))return;
     if(!prefix&&ctx.triggerKind!==L.CompletionTriggerKind.Invoke)return;
     if(!formula&&prefix&&/[A-Za-z0-9_\\]/.test(current.at(-prefix.length-1)||'')&&current.length>prefix.length)return;
     if(formula&&!prefix&&current.trim()&&!current.endsWith('$'))return;
     if(formula)math??=mathItems(window.noteMath||{});
     if(formula&&current.endsWith('\\\\'))return;
     const suggestions=(formula?math:noteTemplates).map(([label,detail,insertText],i)=>({
       label,detail,insertText:label==='table'?prefix:insertText,range:span(prefix.length),sortText:String(i).padStart(4,'0'),
       kind:formula?kind.Function:kind.Snippet,
       insertTextRules:L.CompletionItemInsertTextRule.InsertAsSnippet,
       command:label==='table'?{id:tableCommand,title:'表の挿入',arguments:[prefix]}:undefined
     }));
     return {suggestions};
   }
 });
 const active='editorTextFocus && !suggestWidgetVisible && !inSnippetMode && !editorHasMultipleSelections && !isComposing';
 const list=ed.createContextKey('noteList',false),table=ed.createContextKey('noteTable',false);
 function update(){
   const p=ed.getPosition(),s=model.getLineContent(p.lineNumber);
   const isList=nextList(s)!==null,isTable=tableCells(s).length>0;
   const valid=(isList||isTable)&&contextAt(p)==='text';
   list.set(valid&&isList&&ed.getSelection().isEmpty());
   table.set(valid&&isTable&&ed.getSelection().isSingleLine());
 }
 ed.onDidChangeCursorSelection(update);ed.onDidChangeModelContent(update);update();
 ed.addCommand(K.Enter,()=>{
   const p=ed.getPosition(),n=offset(p),s=model.getLineContent(p.lineNumber),next=nextList(s);
   if(next===''||next===null||p.column===1){
     if(next==='')change({start:n-p.column+1,end:n+s.length-p.column+1,value:''});
     else change({start:n,end:n,value:'\n'});
   }else change({start:n,end:n,value:'\n'+next});
 },active+' && noteList');
 function bounds(){
   let first=ed.getPosition().lineNumber,last=first;
   while(first>1&&tableCells(model.getLineContent(first-1)).length)first--;
   while(last<model.getLineCount()&&tableCells(model.getLineContent(last+1)).length)last++;
   return {first,last};
 }
 function moveCell(direction){
   const {first,last}=bounds(),p=ed.getPosition();
   let y=p.lineNumber,cells=tableCells(model.getLineContent(y));
   const cell=cells.findIndex(([,end])=>end>=p.column);
   let x=(cell<0?cells.length-1:cell)+direction;
   if(x<0||x>=cells.length){
     y+=direction;
     if(y===first+1)y+=direction;
     if(y<first)return;
     if(y>last){
       const at=offset({lineNumber:last,column:model.getLineMaxColumn(last)});
       change({start:at,end:at,value:'\n|'+'  |'.repeat(cells.length)});
       y=last+1;
     }
     cells=tableCells(model.getLineContent(y));x=direction<0?cells.length-1:0;
   }
   if(cells[x])ed.setSelection(new M.Range(y,cells[x][0],y,cells[x][1]));
 }
 ed.addCommand(K.Tab,()=>moveCell(1),active+' && noteTable');
 ed.addCommand(M.KeyMod.Shift|K.Tab,()=>moveCell(-1),active+' && noteTable');
 ed.addAction({id:'note.formatTable',label:'表を整形',precondition:'noteTable',run:()=>{
   const {first,last}=bounds(),start=offset({lineNumber:first,column:1}),end=offset({lineNumber:last,column:model.getLineMaxColumn(last)});
   const value=formatTable(model.getValue().slice(start,end).split('\n'));
   if(value)change({start,end,value,left:2});
 }});
}

