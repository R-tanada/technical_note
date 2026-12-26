'use strict';
// Keep stdout reserved for one JSON reply per input line, even if a dependency logs.
const {createInterface} = require('node:readline');
const path = require('node:path');
console.log = console.info = console.warn = console.error;
const {Notebook} = require('crossnote');
const root = path.resolve(process.argv[2]);
const book = Notebook.init({notebookPath:root, trusted:false, config:{
  frontMatterRenderingOption:'none', mathRenderingOption:'KaTeX', codeBlockTheme:'github.css',
  enableScriptExecution:false
}});
async function convert({file, text, action, theme}) {
  const engine = (await book).getNoteMarkdownEngine(path.join(root,file));
  const preview = action==='preview';
  const result = await engine.parseMD(text || '\n', {isForPreview:preview, useRelativeFilePath:true,
    hideFrontMatter:true, triggeredBySave:false, runAllCodeChunks:false});
  const response = {html:result.html};
  if(!preview || theme){
    const page = await engine.generateHTMLTemplateForExport(preview?'':result.html,result.yamlConfig,
      {offline:true,embedOfflineAssets:true,embedLocalImages:false,embedSVG:false,isForPrint:false,isForPrince:false});
    if(preview) response.css = Array.from(page.split('</head>')[0].matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/gi),m=>m[1]).join('\n');
    else response.html = page;
  }
  return response;
}
(async()=>{
  for await (const line of createInterface({input:process.stdin,crlfDelay:Infinity})){
    try { process.stdout.write(JSON.stringify(await convert(JSON.parse(line)))+'\n'); }
    catch(e){ process.stdout.write(JSON.stringify({error:String(e.message).slice(0,500)})+'\n'); }
  }
  process.exit(0);
})();
