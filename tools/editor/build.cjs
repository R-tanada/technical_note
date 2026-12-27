// Build the editor runtime alongside the app, outside the HTTP document tree.
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '../..');
const modules = path.resolve(process.argv[2] || path.join(__dirname,'node_modules'));
const runtime = path.join(root, 'app/runtime');
const out = path.join(runtime, 'public');
const esbuild = require(path.join(modules, 'esbuild'));
fs.mkdirSync(out, {recursive:true});
const options = {nodePaths:[modules], bundle:true, platform:'browser', format:'iife',
  minify:true, legalComments:'inline', loader:{'.ttf':'dataurl'}};
esbuild.buildSync({...options,stdin:{resolveDir:__dirname,contents:[
 'import * as monaco from "monaco-editor/esm/vs/editor/editor.api.js";',
 'import "monaco-editor/esm/vs/basic-languages/markdown/markdown.contribution.js";',
 'import "monaco-editor/esm/vs/editor/contrib/find/browser/findController.js";',
 ...['snippet/browser/snippetController2','suggest/browser/suggestController',
     'bracketMatching/browser/bracketMatching','wordOperations/browser/wordOperations'].map(id=>'import "monaco-editor/esm/vs/editor/contrib/'+id+'.js";'),
 'import purify from "dompurify";',
 'import { change } from "../image-width/decoration.js";',
 'window.MonacoEnvironment={getWorker:()=>new Worker("/__editor/worker.js")};',
 'import {patch as resizeImage} from "../image-width/width.js";',
 'import {patch as caption} from "../image-width/caption.js";',
 'Object.assign(window,{monaco,purify,change,resizeImage,caption});'
].join('\n')},outfile:path.join(out,'vendor.js')});
esbuild.buildSync({...options,entryPoints:['monaco-editor/esm/vs/editor/editor.worker.js'],
  absWorkingDir:__dirname,outfile:path.join(out,'worker.js')});
// Derive standalone commands from the same pinned KaTeX distribution as Crossnote.
const katex = require(path.join(modules,'katex'));
const dist = fs.readFileSync(path.join(modules,'katex/dist/katex.js'),'utf8');
const commands = {};
for(const [,name] of dist.matchAll(/["']\\\\([a-zA-Z]{2,})["']/g)){
  if(Object.hasOwn(commands,name)||/^(show|def|let|gdef|renewcommand|newcommand|providecommand|html.*|includegraphics)$/.test(name))continue;
  try{
    const rendered = katex.renderToString('\\'+name,{throwOnError:true,strict:'error',output:'mathml'});
    const glyph = rendered.split('<annotation')[0].replace(/<[^>]*>/g,'').trim();
    if(glyph)commands[name]=glyph;
  }catch{ /* Commands needing arguments have explicit templates in the editor. */ }
}
if(!commands.alpha || !commands.sum)throw Error('KaTeX command extraction failed');
fs.appendFileSync(path.join(out,'vendor.js'),'\nwindow.noteMath='+JSON.stringify(commands)+';\n');
console.log(Object.keys(commands).length+' KaTeX commands');
if(process.argv.includes('--ui-only'))process.exit(0);
const deps = require('./package-lock.json').packages;
for(const [key,entry] of Object.entries(deps)){
  if(!key || entry.dev) continue;
  const source = path.join(path.dirname(modules),key);
  if(entry.optional && !fs.existsSync(source)) continue;
  if(JSON.parse(fs.readFileSync(path.join(source,'package.json'))).version!==entry.version)
    throw Error('Run npm ci for '+key);
  fs.cpSync(source,path.join(runtime,key),{recursive:true,filter:p=>
    path.basename(p)!=='node_modules' && p!==path.join(source,'test') &&
    p!==path.join(source,'tests') && !/\.(map|d\.ts|d\.mts|tsbuildinfo)$/.test(p)});
}
fs.copyFileSync(process.execPath,path.join(runtime,'node.exe'));
fs.copyFileSync(path.join(__dirname,'render.cjs'),path.join(runtime,'render.cjs'));
fs.writeFileSync(path.join(runtime,'editor-licenses.txt'),['monaco-editor','dompurify'].map(name=>
  name+'\n'+fs.readFileSync(path.join(modules,name,'LICENSE'),'utf8')).join('\n'));
