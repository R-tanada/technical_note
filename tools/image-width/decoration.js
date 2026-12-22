'use strict';

const styles = {
  red: ['<span class="red">', '</span>'],
  yellow: ['<mark>', '</mark>'],
  underline: ['<u>', '</u>']
};

// Keep offsets in UTF-16, including CRLF, just like TextDocument.offsetAt.
function protectedRanges(text) {
  const ranges = [];
  let block, offset = 0;
  for (const line of text.split('\n')) {
    const end = offset + line.length;
    const body = line.replace(/^(?: {0,3}> ?)+/, '').trimEnd();
    if (block) {
      if (block.test(body)) block = null;
      ranges.push([offset,end]);
    } else {
      const fence = body.match(/^ {0,3}(`{3,}|~{3,})/);
      if (fence) block = new RegExp('^ {0,3}' + fence[1][0] + '{' + fence[1].length + ',}\\s*$');
      else if (!offset && body === '---') block = /^(?:---|\.\.\.)$/;
      else if (/^\s*\$\$/.test(body) && !body.trimStart().slice(2).includes('$$')) block = /\$\$/;
      else if (/^\s*\\\[/.test(body) && !body.includes('\\]')) block = /\\\]/;
      if (block || /^(?:    |\t|(?:図|表)[:：])/.test(line)) ranges.push([offset,end]);
    }
    offset = end + 1;
  }
  const opaque = /<!--[\s\S]*?(?:-->|$)|(?<!\\)(`+)[^\n]*?\1|(?<!\\)(\${1,2})(?!\s)(?:\\.|[^$\n\\])+?\2|\\\([^\n]*?\\\)|\\\[[^\n]*?\\\]|!\[[^\]\n]*\]\([^\n]*?\)(?:\{[^}\n]*\})?|\]\([^\n]*?\)/g;
  for (const m of text.matchAll(opaque)) ranges.push([m.index,m.index+m[0].length]);
  return ranges.sort((a,b)=>a[0]-b[0]);
}

function analyze(text) {
  const blocked = protectedRanges(text);
  const pairs = [], stack = [], otherTags = [];
  let i = 0;
  const tokens = /\n|<[^<>\n]+>|(?<!\\)(?:\*{1,3}|~~|(?<![\w])_{1,3}|_{1,3}(?![\w]))/g;
  for (const m of text.matchAll(tokens)) {
    const at = m.index, token = m[0];
    if (token === '\n') { stack.length = 0; continue; }
    while (i < blocked.length && blocked[i][1] <= at) i++;
    if (blocked[i]?.[0] <= at) continue;
    const top = stack[stack.length-1];
    const html = token.startsWith('<');
    if (top?.close === token && (html || !/\s/.test(text[at-1]))) {
      stack.pop();
      pairs.push({...top, right:at, end:at+token.length});
    } else if (html) {
      const kind = Object.keys(styles).find(k=>styles[k][0]===token);
      if (kind || !token.startsWith('</')) {
        const name = /^<([a-z0-9-]+)/i.exec(token)?.[1];
        if (name && !/^(br|img|hr|input)$/i.test(name) && !token.endsWith('/>')) {
          stack.push({kind,start:at,left:at+token.length,close:'</'+name+'>'});
        }
      }
      if (!kind) otherTags.push([at,at+token.length]);
    } else if (text[at+token.length] && !/\s/.test(text[at+token.length])) {
      stack.push({kind:'markdown',start:at,left:at+token.length,close:token});
    }
  }
  return {blocked:blocked.concat(otherTags),pairs:pairs.filter(p=>p.kind)};
}

function change(text, from, to, action, model = analyze(text)) {
  if (from >= to || !text.slice(from,to).trim()) return;
  if (/[\r\n|]/.test(text.slice(from,to)) ||
      model.blocked.some(([a,b])=>a<to && b>from)) return;
  let start = from, end = to;
  // Include all layers wrapped tightly around the selection, in either order.
  for (const p of model.pairs) {
    if (start === p.left && end === p.right) { start = p.start; end = p.end; }
  }
  const inside = [], outer = [];
  for (const p of model.pairs) {
    if (p.end <= start || p.start >= end) continue;
    if (p.start >= start && p.end <= end) inside.push(p);
    else if (p.left <= start && p.right >= end) outer.push(p);
    else return; // Never split one end of a tag.
  }
  const remove = p => action === 'clear' || p.kind === action;
  const strip = inside.filter(remove);
  const split = outer.map(remove).lastIndexOf(true);
  let value = text.slice(start,end);
  let left = 0, right = 0;
  if (action !== 'clear' && split < 0 && !strip.length) {
    const [open,close] = styles[action];
    value = open + value + close;
    left = open.length;
    right = close.length;
  } else {
    if (!strip.length && split < 0) return;
    const cuts = strip.flatMap(p=>[[p.start,p.left],[p.right,p.end]]);
    for (const [a,b] of cuts.sort((a,b)=>b[0]-a[0])) {
      value = value.slice(0,a-start) + value.slice(b-start);
    }
    // For part of a styled phrase, keep the surrounding words styled.
    let prefix = '', suffix = '';
    for (const p of outer.slice(0,split+1)) {
      const open = text.slice(p.start,p.left);
      if (!remove(p)) value = open + value + p.close;
      if (start === p.left) start = p.start;
      else prefix += p.close;
      if (end === p.right) end = p.end;
      else suffix = open + suffix;
    }
    left = prefix.length;
    right = suffix.length;
    value = prefix + value + suffix;
  }
  // Leave the words selected for the next shortcut.
  const inner = value.slice(left,value.length-right);
  const wrapped = analyze(inner).pairs.reverse();
  let a = 0, b = inner.length;
  for (const p of wrapped) {
    if (p.start === a && p.end === b) { a = p.left; b = p.right; }
  }
  return {start,end,value,anchor:start+left+a,active:start+left+b};
}

function register(vscode,context) {
  const {window,workspace,commands,Range,Selection} = vscode;
  const types = {
    red: {light:{color:'#c62828'},dark:{color:'#ff8585'}},
    yellow: {light:{backgroundColor:'#ffeb80'},dark:{backgroundColor:'#d3a60062'}},
    underline: {textDecoration:'underline'},
    tag: {opacity:'0.55'}
  };
  for (const key in types) {
    types[key] = window.createTextEditorDecorationType(types[key]);
    context.subscriptions.push(types[key]);
  }
  const cache = new WeakMap();
  function read(doc) {
    if (cache.get(doc)?.version !== doc.version) {
      const text = doc.getText();
      cache.set(doc,{version:doc.version,text,model:analyze(text)});
    }
    return cache.get(doc);
  }
  function draw(editor) {
    const doc = editor.document;
    if (doc.languageId !== 'markdown') return;
    const ranges = {red:[],yellow:[],underline:[],tag:[]};
    const range = (start,end)=>new Range(doc.positionAt(start),doc.positionAt(end));
    for (const p of read(doc).model.pairs) {
      if (p.kind === 'markdown') continue;
      ranges[p.kind].push(range(p.left,p.right));
      ranges.tag.push(range(p.start,p.left),range(p.right,p.end));
    }
    for (const key in types) editor.setDecorations(types[key], ranges[key]);
  }
  let timer;
  const refresh = () => window.visibleTextEditors.forEach(draw);
  context.subscriptions.push(
    window.onDidChangeVisibleTextEditors(refresh),
    workspace.onDidChangeTextDocument(({document})=>{
      if (document.languageId !== 'markdown') return;
      clearTimeout(timer);
      timer = setTimeout(refresh,100);
    }),
    {dispose:()=>clearTimeout(timer)}
  );
  refresh();
  for (const action of [...Object.keys(styles),'clear']) {
    context.subscriptions.push(commands.registerCommand('technicalNote.'+action,async ()=>{
      const editor = window.activeTextEditor;
      if (!editor || editor.document.languageId !== 'markdown') return;
      const doc = editor.document;
      const {text,model} = read(doc);
      const edits = [];
      for (const sel of editor.selections) {
        const edit = change(text,doc.offsetAt(sel.start),doc.offsetAt(sel.end),action,model);
        if (!edit) return;
        edits.push({...edit,reversed:sel.isReversed});
      }
      const ordered = [...edits].sort((a,b)=>a.start-b.start);
      let delta = 0, last = 0;
      for (const edit of ordered) {
        if (edit.start < last) return;
        edit.anchor += delta;
        edit.active += delta;
        delta += edit.value.length - (edit.end-edit.start);
        last = edit.end;
      }
      const applied = await editor.edit(builder=>{
        for (const e of edits) builder.replace(new Range(doc.positionAt(e.start),doc.positionAt(e.end)),e.value);
      });
      if (applied) editor.selections = edits.map(e=>{
        const a = doc.positionAt(e.anchor), b = doc.positionAt(e.active);
        return e.reversed ? new Selection(b,a) : new Selection(a,b);
      });
    }));
  }
}

module.exports = {register,analyze,change};
