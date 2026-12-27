// Navigation belongs to the local viewer. Exported notes remain standalone.
(() => {
  if (window !== top || location.protocol !== 'http:' ||
      !['127.0.0.1','localhost'].includes(location.hostname) || document.querySelector('#note-workspace')) return;
  const reading = location.pathname.startsWith('/notes/');
  const current = reading ? decodeURIComponent(location.pathname.slice(1)) : '';
  const key = 'technical-notes.tabs.v1';
  const root = document.createElement('div');
  root.id = 'note-workspace';
  const ui = root.attachShadow({mode:'open'});
  const icons = {
    panel:'M3 4h18v16H3zM10 4v16', home:'M2 11l10-8 10 8M5 9v11h5v-6h4v6h5V9',
    file:'M5 3h9l5 5v13H5zM14 3v6h5M8 13h8M8 17h6',
    edit:'M15 5l4 4M4 20l5-1L21 7l-4-4L5 15z', up:'M12 20V4M5 11l7-7 7 7',
    search:'M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0M15 15l6 6',
    close:'M6 6l12 12M18 6L6 18'
  };
  const icon = name => '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+icons[name]+'"/></svg>';
  ui.innerHTML = '<link rel="stylesheet" href="/assets/css/note-navigation.css">'+
    '<header><button id="toggle" title="ノート一覧を開閉" aria-label="ノート一覧を開閉">'+icon('panel')+'</button>'+
    '<a id="home" href="/index.html">'+icon('home')+'一覧</a><nav aria-label="開いているノート"></nav><button id="gear" aria-label="設定" title="設定"><svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="3.4"/><path stroke-linejoin="round" d="M10 2h4l.6 2.6 2.4 1.3 2.4-.8 2 3.5-1.9 1.8v3.2l1.9 1.8-2 3.5-2.4-.8-2.4 1.3L14 22h-4l-.6-2.6L7 18.1l-2.4.8-2-3.5 1.9-1.8v-3.2L2.6 8.6l2-3.5 2.4.8 2.4-1.3Z"/></svg></button></header>'+
    '<aside><div class="title">ノート一覧 <small></small></div><label>'+icon('search')+
    '<input type="search" aria-label="ノートを検索" placeholder="ノートを検索"></label><section></section></aside>'+
    '<div class="actions"><button class="note-edit" title="編集" aria-label="編集">'+icon('edit')+'</button>'+
    '<button id="up" aria-label="ページ先頭へ" title="ページ先頭へ">'+icon('up')+'</button></div>';
  const find = s => ui.querySelector(s);
  const style = document.createElement('style');
  style.textContent = `
    @media screen {
      html {scroll-padding-top:58px;scrollbar-gutter:stable}
      html body.note-viewer {box-sizing:border-box;margin:0;width:100%;padding-top:48px!important}
      html body.note-viewer.with-list {padding-left:var(--note-sidebar)!important}
      html body.note-viewer[for="html-export"] .markdown-preview.markdown-preview {
        max-width:var(--note-max,1080px)!important;
        padding-top:26px!important;
        padding-right:76px!important;
        padding-bottom:110px!important;
      }
    }
    @media screen and (max-width:850px) {
      html body.note-viewer[for="html-export"] .markdown-preview.markdown-preview {padding-right:24px!important}
    }
    @media print {#note-workspace{display:none!important}}
  `;
  document.head.append(style);
  document.body.classList.add('note-viewer');
  root.style.visibility='hidden';
  find('link').onload=()=>root.style.removeProperty('visibility');
  document.body.append(root);
  import('/assets/js/settings.js').then(m=>m.installSettings(find('#gear'))).catch(console.error);
  const narrow = matchMedia('(max-width: 850px)');
  const toggle = find('#toggle');
  toggle.disabled = !reading;
  find('.actions').hidden = !reading;
  if (!reading) find('#home').setAttribute('aria-current','page');
  function sidebar(show) {
    document.body.style.setProperty('--note-sidebar','clamp(205px, 18vw, 244px)');
    document.body.classList.toggle('with-list',show && !narrow.matches);
    find('aside').hidden = !show;
    toggle.setAttribute('aria-expanded',String(show));
  }
  function layout() { sidebar(reading && !narrow.matches && localStorage.getItem('note.sidebar') !== 'off'); }
  layout();
  narrow.addEventListener('change',layout);
  toggle.onclick = () => {
    const show = find('aside').hidden;
    if (!narrow.matches) localStorage.setItem('note.sidebar',show?'on':'off');
    sidebar(show);
  };
  document.addEventListener('pointerdown', e => {
    if (narrow.matches && !e.composedPath().includes(root)) sidebar(false);
  });
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && narrow.matches) sidebar(false);
  });
  find('#up').onclick = () => window.scrollTo({top:0,behavior:'smooth'});
  async function edit(source,button) {
    button.disabled = true;
    try {
      const response = await fetch('/api/open-note',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({source})});
      const data = await response.json();
      if (!response.ok || !data.editorUrl) throw Error(data.error || '編集画面を開けませんでした。');
      location.assign(data.editorUrl);
    } catch (error) { alert(error.message); }
    finally { button.disabled = false; }
  }
  find('.note-edit').onclick = e => edit(current.slice(0,-5)+'.md',e.currentTarget);
  const href = path => '/' + path.split('/').map(encodeURIComponent).join('/');
  let catalog = window.techNotes || [], tabs = [], moving = null;
  function save() { sessionStorage.setItem(key,JSON.stringify(tabs)); }
  function renderTabs() {
    const nav = find('nav');
    nav.replaceChildren();
    tabs.forEach((tab,i) => {
      const el = document.createElement('div');
      el.className = 'tab' + (tab.path===current?' active':'');
      el.draggable = true;
      const link = document.createElement('a');
      link.href = href(tab.path);
      link.textContent = link.title = tab.title;
      link.draggable = false;
      if (tab.path===current) {
        link.setAttribute('aria-current','page');
        link.onclick = e => e.preventDefault();
      }
      const close = document.createElement('button');
      close.innerHTML = icon('close');
      close.title = tab.title+' を閉じる';
      close.setAttribute('aria-label',close.title);
      function remove() {
        tabs.splice(i,1);
        save();
        if (tab.path===current) {
          const next = tabs[i] || tabs[i-1];
          location.replace(next ? href(next.path) : '/index.html');
        } else renderTabs();
      }
      close.onclick = remove;
      el.onmousedown = e => { if(e.button===1)e.preventDefault(); };
      el.onauxclick = e => { if(e.button===1){e.preventDefault();remove();} };
      el.ondragstart = e => {moving=tab;e.dataTransfer.setData('text/plain',tab.path);};
      el.ondragover = e => {if(moving)e.preventDefault();};
      el.ondragend = () => {moving=null;};
      el.ondrop = e => {
        e.preventDefault();
        if (!moving || !tabs.includes(moving)) return;
        tabs.splice(tabs.indexOf(moving),1);
        tabs.splice(i,0,moving);
        moving=null;
        save();renderTabs();
      };
      el.append(link,close);nav.append(el);
    });
    const selected = find('.tab.active');
    if (selected) nav.scrollLeft = selected.offsetLeft - (nav.clientWidth-selected.offsetWidth)/2;
  }
  const search = find('input');
  function renderList() {
    const list = find('section'), groups = new Map();
    list.replaceChildren();
    const query = search.value.trim().toLowerCase();
    const matches = catalog.filter(n => [n.title,n.category,...(n.tags||[])].join(' ').toLowerCase().includes(query));
    find('small').textContent = matches.length;
    for (const note of matches) {
      const name = note.category || '未分類';
      if (!groups.has(name)) groups.set(name,[]);
      groups.get(name).push(note);
    }
    for (const [category,items] of groups) {
      const heading = document.createElement('h3');
      heading.textContent=category;list.append(heading);
      for (const n of items) {
        const item = document.createElement(n.draft?'button':'a');
        item.innerHTML=icon('file')+'<span></span>';
        item.title = n.title;
        item.lastChild.textContent = n.title+(n.draft?'（下書き）':'');
        if (n.draft) item.onclick=()=>edit(n.source,item);
        else item.href=(n.htmlOnly?'/__reader':'')+href(n.path);
        if (n.path===current) {
          item.className='active';
          item.onclick=e=>{e.preventDefault();if(narrow.matches)sidebar(false);};
        }
        list.append(item);
      }
    }
    if (!matches.length) list.textContent='該当するノートがありません';
  }
  search.oninput=renderList;
  function refresh() {
    const saved = JSON.parse(sessionStorage.getItem(key)||'[]');
    const index = new Map(catalog.filter(n=>n.path && !n.draft).map(n=>[n.path,n.title]));
    tabs=saved.filter(t=>index.has(t.path)||t.path===current);
    for(const t of tabs)t.title=index.get(t.path)||t.title;
    if (current && !tabs.some(t=>t.path===current)) {
      tabs.push({path:current,title:index.get(current)||document.querySelector('h1')?.textContent||document.title,y:0});
    }
    save();renderTabs();
    if(reading) {
      renderList();
      const selected=find('section .active');
      if(selected) find('aside').scrollTop=Math.max(0,selected.offsetTop-200);
    }
  }
  window.addEventListener('pagehide',()=>{
    const tab=tabs.find(t=>t.path===current);
    if(tab){tab.y=window.scrollY;save();}
  });
  window.addEventListener('pageshow',e=>{if(e.persisted)refresh();});
  window.addEventListener('note-catalog-updated',refresh);
  async function init() {
    if (!window.techNotes) {
      try {
        const data=await (await fetch('/__catalog?tabs',{cache:'no-store'})).json();
        catalog=data.notes || [];
      } catch { catalog=JSON.parse(sessionStorage.getItem(key)||'[]'); }
    }
    refresh();
    const tab=tabs.find(t=>t.path===current);
    if(tab?.y && !location.hash) {
      const restore=()=>{if(!window.scrollY)window.scrollTo(0,tab.y);};
      if(document.readyState==='complete')restore();
      else window.addEventListener('load',restore,{once:true});
    }
  }
  init();
})();
