(() => {
  'use strict';
  const modules={items:'物品',quests:'任务',maps:'地图',enemies:'敌怪',workshop:'工坊',mechanics:'机制',loot:'搜刮',other:'其他',wiki:'站点'};
  let focusFilter=null;
  function selectRecords(data, {kind='all',module='all',version='all'}={}) {
    return data.records.filter(r=>(kind==='all'||r.kind===kind)&&(version==='all'||r.id===version)&&(module==='all'||r.changes.some(c=>c.module===module))).sort((a,b)=>b.date.localeCompare(a.date));
  }
  function parseRoute(hash) {let p;try{p=hash.slice(1).split('/').map(decodeURIComponent);}catch{return {version:'invalid',module:'all',kind:'all'};}return {version:p[1]||'all',module:p[2]||'all',kind:p[3]||'all'};}
  function route({version='all',module='all',kind='all'}={}) {return version=== 'all'&&module==='all'&&kind==='all'?'#updates':'#updates/'+[version,module,kind].map(encodeURIComponent).join('/');}
  function node(tag,cls,text) {const n=document.createElement(tag);if(cls)n.className=cls;if(text!=null)n.textContent=text;return n;}
  function anchor(text,href,cls='inline-link') {const a=node('a',cls,text);a.href=href;return a;}
  const kindName=r=>r.kind==='wiki'?'Wiki 更新':'游戏公告';
  const category=r=>r.kind==='wiki'?'Wiki 更新':r.publication.startsWith('开发')?r.publication:'游戏公告';
  function renderSummary(root,data) {
    const entries=['wiki','game'].map(kind=>selectRecords(data,{kind})[0]).filter(Boolean);
    root.replaceChildren(...entries.map(r=>anchor(kindName(r)+' · '+r.date+' · '+r.title,route({version:r.id}))));
    root.hidden=!entries.length;
  }
  function render(root,data,options={}) {
    const state={...parseRoute(location.hash),...options};
    const heading=node('div','guide-heading reference-heading');heading.append(node('p','kicker','生存手册 / 版本时间线'),node('h1','','更新档案'),node('p','intro-copy','按来源和栏目查阅变化。标为「开发计划」的内容尚未确认开放。'));
    const identity=node('p','guide-note updates-identity',`资料核对版本 · Build ${data.currentInstallation.buildId}　${data.currentInstallation.note}`);
    const tools=node('div','updates-tools reference-toolbar');
    function filter(label,values,value,key) {const wrap=node('label','',label),select=node('select');select.setAttribute('aria-label',label);for(const [id,title]of values){const o=node('option','',title);o.value=id;select.append(o);}select.value=value;select.onchange=()=>{focusFilter=label;location.hash=route({...state,version:'all',[key]:select.value});};wrap.append(select);tools.append(wrap);}
    const tabs=node('div','updates-tabs');tabs.setAttribute('role','group');tabs.setAttribute('aria-label','记录类型');
    for(const [kind,label] of [['all','全部'],['game','游戏公告'],['wiki','Wiki 更新']]){
      const button=node('button','',label+' '+selectRecords(data,{kind,module:state.module}).length);
      button.type='button';button.dataset.kind=kind;
      button.setAttribute('aria-pressed',String(state.kind===kind));
      button.onclick=()=>{
        const next=route({...state,kind,version:'all'});
        if(location.hash!==next){focusFilter=kind;location.hash=next;}
      };
      tabs.append(button);
    }
    tools.append(tabs);
    filter('资料模块',[['all','全部模块'],...Object.entries(modules)],state.module,'module');
    const layout=node('div','updates-layout'),versions=node('nav','updates-versions');versions.setAttribute('aria-label','更新版本节点');versions.append(node('h2','updates-versions-title','版本目录'));
    const matching=selectRecords(data,{kind:state.kind,module:state.module});
    filter('跳转记录',[['all','全部日期'],...matching.map(r=>[r.id,r.date+' · '+r.title])],state.version,'version');
    const all=anchor('查看全部版本',route({...state,version:'all'}),'updates-node');all.setAttribute('aria-current',state.version==='all'?'page':'false');versions.append(all);
    for(const r of matching){const a=anchor('',route({...state,version:r.id}),'updates-node');a.append(node('span','updates-node-meta',`${r.date} · ${category(r)}`),node('span','updates-node-title',r.title));a.dataset.kind=r.kind;a.setAttribute('aria-current',state.version===r.id?'page':'false');versions.append(a);}
    const content=node('div','updates-records');const records=selectRecords(data,state);const count=node('p','result-count reference-count',`${records.length} 条记录`);count.setAttribute('role','status');content.append(count);
    if(!records.length)content.append(node('p','empty','没有匹配记录。可切换模块或查看全部版本。'));
    for(const record of records){
      const card=node('article','updates-record');card.id='update-'+record.id;
      card.dataset.kind=record.kind;
      const status=node('p','updates-status'),date=node('time','',record.date);date.dateTime=record.date;
      status.append(node('span','updates-kind',kindName(record)),date);
      if(record.kind==='game'){
        if(category(record)!=='游戏公告')status.append(node('strong','updates-plan',category(record)));
        status.append(anchor('Steam 原文 ↗',record.source.url,'updates-source'));
      }
      card.append(status,node('h2','',record.title),node('p','updates-record-summary',record.summary));
      if(record.kind==='wiki')card.append(node('p','muted updates-record-meta',record.publication+(record.verifiedBuild?' · Build '+record.verifiedBuild:'')));
      const shortcuts=node('div','related-links updates-shortcuts'),seen=new Set();
      const changes=record.changes.filter(c=>state.module==='all'||c.module===state.module);
      for(const c of changes)for(const l of c.links||[]){
        if(!seen.has(l.route)&&seen.size<4){shortcuts.append(anchor(l.label,l.route));seen.add(l.route);}
      }
      if(seen.size)card.append(shortcuts);
      for(const change of changes){
        const details=node('details','updates-change'),summary=node('summary');summary.append(node('span','updates-module',modules[change.module]||change.module),document.createTextNode(change.title));details.append(summary);details.open=state.version!=='all';
        const diff=node('dl','updates-diff');for(const [label,text]of [...(Object.hasOwn(change,'before')?[['此前',change.before]]:[]),[change.before?'变化后':'说明',change.after]]){const row=node('div');row.append(node('dt','',label),node('dd','',text));diff.append(row);}details.append(diff);
        if(change.note)details.append(node('p','guide-note',change.note));const links=node('div','related-links');for(const l of change.links||[])if(!seen.has(l.route))links.append(anchor(l.label,l.route));if(links.childElementCount)details.append(links);card.append(details);
      }
      card.append(anchor('此版本链接',route({...state,version:record.id}),'updates-permalink'));content.append(card);
    }
    layout.append(versions,content);const page=node('section','updates-page');page.append(heading,identity,tools,layout);root.replaceChildren(page);
    const currentVersion=versions.querySelector('.updates-node[aria-current="page"]');if(state.version!=='all'&&currentVersion)versions.scrollTop=Math.max(0,versions.scrollTop+currentVersion.getBoundingClientRect().top-versions.getBoundingClientRect().top-versions.firstElementChild.getBoundingClientRect().height-8);
    if(focusFilter){[...tools.querySelectorAll('select,button')].find(n=>(n.dataset.kind||n.getAttribute('aria-label'))===focusFilter)?.focus({preventScroll:true});focusFilter=null;}
  }
  const api={selectRecords,parseRoute,route,render,renderSummary};
  if(typeof module!=='undefined'&&module.exports)module.exports=api;
  if(typeof window!=='undefined')window.WikiUpdates=api;
})();
