(() => {
  'use strict';
  let indexRequest;
  const make=(tag,cls='',text='')=>{const n=document.createElement(tag);n.className=cls;n.textContent=text;return n;};
  const channels=()=>[...document.querySelectorAll('.channel-navigation .nav-channel')];
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  let pageAnimation;
  let detailAnimation;
  function clearGuideVideos(root){for(const fold of root.querySelectorAll('details[data-bilibili-bvid]')){fold.open=false;fold.querySelector('.enemy-video-player iframe')?.remove();}}
  document.addEventListener('toggle',event=>{
    const fold=event.target;if(!fold.matches?.('details[data-bilibili-bvid]'))return;
    const host=fold.querySelector('.enemy-video-player');if(!host)return;
    if(!fold.open){host.replaceChildren();return;}
    if(window.WIKI_STATIC_BUILD||host.childElementCount||!/^BV[A-Za-z0-9]{10}$/.test(fold.dataset.bilibiliBvid))return;
    const frame=make('iframe');frame.src='https://player.bilibili.com/player.html?bvid='+encodeURIComponent(fold.dataset.bilibiliBvid)+'&p=1&poster=1&autoplay=0';frame.title=fold.querySelector('summary a')?.textContent||'B站视频攻略';frame.allow='fullscreen; picture-in-picture';frame.allowFullscreen=true;frame.loading='lazy';frame.referrerPolicy='strict-origin-when-cross-origin';host.append(frame);
  },true);
  function cancelDetailTransition(){detailAnimation?.cancel();detailAnimation=null;}
  function replaceDetail(key,nodes,restoring=false){
    const content=document.getElementById('detail-content'),dialog=document.getElementById('detail');
    const changed=content.dataset.motionKey!==key,show=dialog.open||restoring;
    cancelDialogClose(dialog);cancelDetailTransition();window.WikiScrollMotion?.cancel();clearGuideVideos(content);content.replaceChildren(...nodes);content.dataset.motionKey=key;
    if(changed&&show&&!reduced.matches&&!document.hidden&&content.animate)detailAnimation=content.animate([{opacity:.65},{opacity:1}],{duration:motionTime('--motion-normal',180),easing:getComputedStyle(document.documentElement).getPropertyValue('--motion-easing').trim()||'ease-out'});
  }
  const closingDialogs=new Map();
  let finishDisclosure=()=>{};
  function motionTime(token,fallback){
    const value=getComputedStyle(document.documentElement).getPropertyValue(token).trim().match(/^(\d*\.?\d+)(ms|s)$/);
    return value?Number(value[1])*(value[2]==='s'?1000:1):fallback;
  }
  function cancelDialogClose(dialog){
    const pending=closingDialogs.get(dialog);if(!pending)return;
    closingDialogs.delete(dialog);dialog.removeAttribute('data-motion-closing');dialog.style.removeProperty('--dialog-exit-backdrop-opacity');pending.animation.cancel();
  }
  function closeDialog(dialog,finish=()=>dialog.close()){
    clearGuideVideos(dialog);
    if(closingDialogs.has(dialog))return;
    if(reduced.matches||document.hidden||!dialog.open||!dialog.isConnected||!dialog.animate){finish();return;}
    const opacity=getComputedStyle(dialog).opacity;
    let animation;
    const complete=()=>{
      if(closingDialogs.get(dialog)?.animation!==animation)return;
      cancelDialogClose(dialog);if(dialog.open&&dialog.isConnected)finish();
    };
    try{
      animation=dialog.animate([{opacity},{opacity:0}],{duration:motionTime('--motion-fast',120),easing:'ease-out',fill:'forwards'});
      dialog.style.setProperty('--dialog-exit-backdrop-opacity',getComputedStyle(dialog,'::backdrop').opacity);
      closingDialogs.set(dialog,{animation,complete});dialog.setAttribute('data-motion-closing','');
      animation.finished.then(complete,complete);
    }catch{if(animation)cancelDialogClose(dialog);finish();}
  }
  function settleMotion(){cancelPageTransition();cancelDetailTransition();finishDisclosure();for(const pending of [...closingDialogs.values()])pending.complete();}
  document.addEventListener('close',event=>{if(!event.target.open){clearGuideVideos(event.target);cancelDialogClose(event.target);if(event.target.id==='detail')cancelDetailTransition();}},true);
  window.addEventListener('hashchange',()=>{cancelDetailTransition();finishDisclosure();for(const dialog of [...closingDialogs.keys()])cancelDialogClose(dialog);});
  document.addEventListener('visibilitychange',()=>{if(document.hidden)settleMotion();});
  window.addEventListener('pagehide',()=>{clearGuideVideos(document);settleMotion();});
  function cancelPageTransition(){pageAnimation?.cancel();pageAnimation=null;}
  function enterPage(section,readingRoot){
    cancelPageTransition();
    if(reduced.matches||document.hidden||!['home','items','enemies','npcs','recipes','corruption','mirror','mechanics','updates','traffic','feedback','tiers','loot','workshop','reading'].includes(section))return;
    const root=readingRoot||document.getElementById(section==='items'?'item-page':'guide-root');if(!root||root.hidden||!root.animate)return;
    const style=getComputedStyle(document.documentElement);
    pageAnimation=root.animate([{opacity:.65},{opacity:1}],{duration:motionTime('--motion-page',200),easing:style.getPropertyValue('--motion-easing').trim()||'ease-out'});
  }
  reduced.addEventListener('change',()=>{if(reduced.matches)settleMotion();});
  function installDisclosure(details){
    if(!details)return;
    const summary=details.querySelector('summary');let animation,target=details.open;
    const finish=()=>{const current=animation;animation=null;current?.cancel();details.open=target;details.style.removeProperty('height');details.style.removeProperty('overflow');details.removeAttribute('data-motion-expanded');};
    finishDisclosure=()=>{if(animation)finish();};window.addEventListener('resize',finishDisclosure);
    summary.addEventListener('click',event=>{
      if(event.defaultPrevented)return;
      const height=details.getBoundingClientRect().height;
      target=animation?!target:!details.open;
      event.preventDefault();animation?.cancel();animation=null;details.style.removeProperty('height');details.style.removeProperty('overflow');
      details.open=false;const closed=details.getBoundingClientRect().height;
      details.open=true;const opened=details.getBoundingClientRect().height;
      // Only this short disclosure animates layout; long reading sections stay native.
      if(reduced.matches||document.hidden||!details.animate||opened-closed>Math.min(480,innerHeight*.65)){finish();return;}
      details.style.overflow='hidden';details.dataset.motionExpanded=String(target);
      try{
        const current=details.animate([{height:height+'px'},{height:(target?opened:closed)+'px'}],{duration:motionTime('--motion-normal',180),easing:getComputedStyle(document.documentElement).getPropertyValue('--motion-easing').trim()||'ease-out',fill:'forwards'});
        animation=current;current.finished.then(()=>{if(animation===current)finish();},()=>{if(animation===current)finish();});
      }catch{finish();}
    });
  }
  function sync(section){
    document.body.dataset.wikiPage=section;
    let current;
    for(const channel of channels()){
      const active=!!channel.querySelector(`[data-page="${CSS.escape(section)}"]:not([data-shortcut])`);
      channel.querySelector('summary').toggleAttribute('data-active',active);
      if(active){channel.querySelector('summary').setAttribute('aria-current','true');current=channel;}else channel.querySelector('summary').removeAttribute('aria-current');
      for(const a of channel.querySelectorAll('a')){if(a.dataset.page===section)a.setAttribute('aria-current','page');else a.removeAttribute('aria-current');}
    }
    document.body.dataset.wikiChannel=current?.dataset.channel||'';
    const local=document.querySelector('.channel-links');
    if(local){local.replaceChildren();if(current)for(const a of current.querySelectorAll('a'))local.append(a.cloneNode(true));local.hidden=!current;}
  }
  async function searchIndex(){
    if(!indexRequest)indexRequest=fetch('/data/search-index.json',{cache:'no-cache'}).then(r=>{if(!r.ok)throw Error('搜索资料暂时无法读取');return r.json();}).then(data=>{
      if(!Array.isArray(data)||data.length>5000||data.some(x=>typeof x.name!=='string'||typeof x.text!=='string'||x.route!=='/#articles'&&!/^\/#(?:item|quest|enemy|npc|recipe|affix|maps|mechanic|items|quests|enemies|npcs|recipes|mirror|corruption|workshop|mechanics|loot|tiers|feedback|updates|traffic)(?:\/[^\s?#]+)*$/.test(x.route)))throw Error('搜索资料格式不正确');return data;
    }).catch(error=>{indexRequest=null;throw error;});
    return indexRequest;
  }
  function installSearch(surface){
    const input=surface.querySelector('input'),status=surface.querySelector('[role="status"]'),results=surface.querySelector('.site-search-results');
    const scope=make('select','search-scope');scope.setAttribute('aria-label','搜索范围');
    const all=make('option','','全站');all.value='';scope.append(all);
    for(const c of channels()){const option=make('option','',c.querySelector('summary').textContent);option.value=c.dataset.channel;scope.append(option);}
    input.before(scope);let serial=0,timer;
    function setState(state){surface.dataset.searchState=state;results.setAttribute('aria-busy',String(state==='loading'));results.inert=state==='loading';}
    setState('idle');
    async function search(){
      const ticket=++serial,q=input.value.trim().toLocaleLowerCase();
      if(!q){results.replaceChildren();status.textContent='';setState('idle');return;}
      setState('loading');status.textContent='正在查找…';
      try{
        const index=await searchIndex();if(ticket!==serial||!surface.isConnected)return;
        const words=q.split(/\s+/),found=index.filter(x=>(!scope.value||x.channel===scope.value)&&words.every(w=>x.text.includes(w))).sort((a,b)=>Number(b.name.toLocaleLowerCase()===q)-Number(a.name.toLocaleLowerCase()===q)||Number(b.name.toLocaleLowerCase().startsWith(q))-Number(a.name.toLocaleLowerCase().startsWith(q))||a.name.localeCompare(b.name,'zh-CN'));
        const next=document.createDocumentFragment();for(const item of found.slice(0,24)){const a=make('a','site-search-result');a.href=item.route;a.append(make('strong','',item.name),make('small','',item.type));if(item.fresh && window.WikiWinter)a.firstChild.append(window.WikiWinter.badge(item.holiday));next.append(a);}results.replaceChildren(next);setState(found.length?'ready':'empty');
        status.textContent=found.length?`找到 ${found.length} 项${found.length>24?'，先显示前 24 项，可继续输入缩小范围':''}`:'没有找到，试试更短的名称或切换到全站。';
      }catch(error){if(ticket===serial&&surface.isConnected){results.replaceChildren();setState('error');status.textContent=error.message+'，请修改关键词或切换范围重试。';}}
    }
    input.addEventListener('input',()=>{clearTimeout(timer);serial++;if(!input.value.trim()){search();return;}setState('loading');status.textContent='正在查找…';timer=setTimeout(search,120);});scope.addEventListener('change',()=>{clearTimeout(timer);search();});
    // Keep native links, including open-in-new-tab and the normal Tab order.
    surface.addEventListener('keydown',event=>{
      if(event.isComposing||event.defaultPrevented||event.altKey||event.metaKey||event.ctrlKey||event.shiftKey||results.inert)return;
      const first=results.firstElementChild;
      if(!first)return;
      const row=event.target.closest('.site-search-result');
      if(event.target!==input&&!row)return;
      if(event.key==='Enter'&&!row){event.preventDefault();first.click();return;}
      if(!['ArrowDown','ArrowUp'].includes(event.key))return;
      event.preventDefault();
      if(event.key==='ArrowDown')(row?.nextElementSibling||first).focus();
      else (row?(row.previousElementSibling||input):results.lastElementChild).focus();
    });
    return {input,scope};
  }
  function renderHome(root){
    if(root.querySelector('.wiki-home'))return;
    const template=document.getElementById('home-template');
    root.replaceChildren(template?template.content.cloneNode(true):make('p','status error','首页暂时无法读取，请使用上方频道进入攻略。'));
    window.WikiWinter?.mount?.();
    const surface=root.querySelector('[data-search-surface]');if(surface)installSearch(surface);
    for(const img of root.querySelectorAll('.home-video-cover img[data-portrait]')){
      img.addEventListener('error',()=>{
        img.classList.add('cover-portrait');
        img.alt='';
        img.src=img.dataset.portrait;
      },{once:true});
    }
    const featured=root.querySelector('[data-home-featured]');
    if(featured){let tries=0;const mount=()=>{if(!featured.isConnected)return;if(window.WikiArticles?.renderHomeFeatured)return window.WikiArticles.renderHomeFeatured(featured);if(++tries<40)setTimeout(mount,50);};mount();}
  }
  function installReadingTools(header){
    if(!header||window.WIKI_STATIC_BUILD||!('IntersectionObserver' in window))return;
    const jump=make('button','reading-jump secondary-button','↑ 返回上方');
    jump.title='返回筛选栏或页首';jump.setAttribute('aria-label',jump.title);
    jump.type='button';jump.hidden=true;
    jump.onclick=()=>{
      const bar=[...document.querySelectorAll('main .handbook-tools:not(.handbook-tools-in-dialog)')].find(n=>n.getClientRects().length);
      const filter=bar&&bar.getBoundingClientRect().bottom<0?bar:null;
      const target=filter||header;
      if(filter)filter.tabIndex=-1;
      (filter||header.querySelector('a')||header).focus({preventScroll:true});
      target.scrollIntoView({block:'start',behavior:'instant'});
    };
    document.body.append(jump);
    new IntersectionObserver(([entry])=>{
      jump.hidden=entry.isIntersecting||entry.boundingClientRect.bottom>=0;
    },{rootMargin:'280px 0px 0px'}).observe(header);
  }
  function setup(){
    const header=document.querySelector('.site-header');
    installReadingTools(header);
    let closeMenu;
    if(header&&!header.querySelector('.mobile-menu-button')){
      const menu=make('button','mobile-menu-button secondary-button','菜单');menu.type='button';menu.setAttribute('aria-label','打开攻略菜单');menu.setAttribute('aria-expanded','false');
      const search=header.querySelector('.site-search-button');header.insertBefore(menu,search||null);
      const setMenu=open=>{
        document.body.classList.toggle('mobile-menu-open',open);
        menu.setAttribute('aria-expanded',String(open));
        menu.textContent=open?'收起':'菜单';
        menu.setAttribute('aria-label',open?'收起攻略菜单':'打开攻略菜单');
        if(!open)for(const c of channels())c.open=false;
      };
      menu.onclick=()=>setMenu(!document.body.classList.contains('mobile-menu-open'));
      closeMenu=()=>{if(document.body.classList.contains('mobile-menu-open'))setMenu(false);};
      document.addEventListener('click',e=>{
        if(!header.contains(e.target)||e.target.closest('a,[data-site-search]'))closeMenu();
      });
      window.addEventListener('hashchange',closeMenu);
      matchMedia('(max-width:700px)').addEventListener('change',closeMenu);
      document.addEventListener('keydown',e=>{
        if(e.key==='Escape'&&document.body.classList.contains('mobile-menu-open')&&!document.querySelector('dialog[open]')){
          closeMenu();menu.focus();
        }
      });
    }
    installDisclosure(document.getElementById('version-notes'));
    if(!window.WIKI_STATIC_BUILD&&document.body.classList.contains('seo-page'))enterPage('reading',document.querySelector('main>article'));
    for(const channel of channels())channel.addEventListener('toggle',()=>{if(channel.open)for(const other of channels())if(other!==channel)other.open=false;});
    document.addEventListener('click',event=>{if(event.target.closest('.channel-navigation a,.channel-links a')||!event.target.closest('.channel-navigation'))for(const c of channels())c.open=false;});
    document.addEventListener('keydown',event=>{if(event.key==='Escape')for(const c of channels())if(c.open){c.open=false;c.querySelector('summary').focus();event.preventDefault();}});
    const dialog=make('dialog','site-search-dialog');dialog.setAttribute('aria-labelledby','site-search-title');
    const heading=make('div','site-search-heading'),title=make('h2','','搜索攻略');title.id='site-search-title';
    const close=make('button','close-button','×');close.type='button';close.setAttribute('aria-label','关闭搜索');close.onclick=()=>closeDialog(dialog);heading.append(title,close);
    const surface=make('div','home-search');surface.dataset.searchSurface='';const label=make('label','','名称或关键词'),input=make('input');input.id='site-search-input';input.type='search';input.placeholder='例如：绷带、防御';label.htmlFor=input.id;
    const status=make('p','guide-note');status.setAttribute('role','status');const results=make('div','site-search-results');surface.append(label,input,status,results);dialog.append(heading,surface);document.body.append(dialog);
    const search=installSearch(surface);let trigger;
    const open=event=>{closeMenu?.();cancelDialogClose(dialog);trigger=event?.currentTarget||document.activeElement;search.scope.value=document.body.dataset.wikiChannel||'';search.scope.dispatchEvent(new Event('change'));if(!dialog.open)dialog.showModal();search.input.focus();};
    for(const b of document.querySelectorAll('[data-site-search]')){b.hidden=false;b.onclick=open;}
    dialog.addEventListener('close',()=>{if(!dialog.open&&trigger?.isConnected)trigger.focus({preventScroll:true});});
    dialog.addEventListener('cancel',event=>{event.preventDefault();closeDialog(dialog);});
    dialog.addEventListener('keydown',event=>{if(event.key==='Escape'){event.preventDefault();event.stopPropagation();closeDialog(dialog);}});
    dialog.addEventListener('click',event=>{if(event.target===dialog){const r=dialog.getBoundingClientRect();if(event.clientX<r.left||event.clientX>r.right||event.clientY<r.top||event.clientY>r.bottom)closeDialog(dialog);}});
    window.addEventListener('hashchange',()=>{if(dialog.open)dialog.close();});
    results.addEventListener('click',event=>{if(event.target.closest('a'))dialog.close();});
    document.addEventListener('keydown',event=>{if(event.key==='/'&&document.getElementById('item-page')?.hidden!==false&&!event.isComposing&&!document.activeElement.isContentEditable&&!event.defaultPrevented&&!event.ctrlKey&&!event.metaKey&&!event.altKey&&!['INPUT','TEXTAREA','SELECT'].includes(document.activeElement.tagName)&&!document.querySelector('dialog[open]')){event.preventDefault();open();}});
    const aliases={item:'items',quest:'quests',enemy:'enemies',npc:'npcs',recipe:'recipes',affix:'corruption',mechanic:'mechanics',history:'updates',article:'articles',write:'articles','article-preview':'articles'};
    const section=location.pathname==='/'?(location.hash.slice(1).split('/')[0]||'home'):location.pathname.split('/')[1];sync(aliases[section]||section);if(section==='home'&&document.getElementById('guide-root')){document.getElementById('guide-root').hidden=false;document.getElementById('item-page').hidden=true;renderHome(document.getElementById('guide-root'));}
  }
  window.WikiNavigation={sync,renderHome,cancelPageTransition,enterPage,closeDialog,cancelDialogClose,replaceDetail};
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',setup,{once:true});else setup();
})();
