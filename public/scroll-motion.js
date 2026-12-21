(() => {
  'use strict';
  if(window.WIKI_STATIC_BUILD)return;
  const key='nsp-scroll-motion-v1',reduced=matchMedia('(prefers-reduced-motion: reduce)');
  let enabled=true,active=null,raf=0,button,sectionGesture=null;
  try{enabled=localStorage.getItem(key)!=='off';}catch{}
  function cancel(){if(raf)cancelAnimationFrame(raf);raf=0;active=null;sectionGesture=null;}
  function draw(){document.documentElement.toggleAttribute('data-motion-off',!enabled);if(button){button.checked=enabled;button.disabled=reduced.matches;}}
  function setEnabled(value){enabled=!!value;cancel();try{localStorage.setItem(key,enabled?'on':'off');}catch{}draw();}
  function scroller(node){
    const modal=document.querySelector('dialog:modal');if(modal&&!modal.contains(node))return null;
    for(let el=node;el&&el!==document.body&&el!==document.documentElement;el=el.parentElement){
      if(el.closest('input,textarea,select,[contenteditable]:not([contenteditable=false]),canvas,.wm-viewer,.quest-page,.gunsmith-workspace'))return null;
      const style=getComputedStyle(el);
      if(/auto|scroll/.test(style.overflowY)&&el.scrollHeight>el.clientHeight+1)return el.id==='detail'?el:null;
      if(/contain|none/.test(style.overscrollBehaviorY))return null;
    }
    return modal?null:document.scrollingElement;
  }
  function frame(time){
    raf=0;const state=active;if(!state)return;
    const el=state.el;if(!el.isConnected||!el.clientHeight||document.hidden||reduced.matches||Math.abs(el.scrollTop-state.written)>2){cancel();return;}
    state.target=Math.max(0,Math.min(el.scrollHeight-el.clientHeight,state.target));
    state.position=Math.max(0,Math.min(el.scrollHeight-el.clientHeight,state.position));
    const position=el.scrollTop,remaining=state.target-state.position,dt=Math.min(40,state.time?time-state.time:16.67);state.time=time;
    // Retain fractional progress when scrollTop is rounded to device pixels.
    if(state.section&&state.started===undefined)state.started=time;
    const progress=state.section?Math.min(1,(time-state.started)/420):0;
    const next=state.section?state.from+(state.target-state.from)*(1-Math.pow(1-progress,3)):Math.abs(remaining)<=.5?state.target:state.position+remaining*(1-Math.exp(-dt/state.response));state.position=next;
    el.scrollTo({top:next,behavior:'instant'});state.written=el.scrollTop;
    if(state.section?progress===1:Math.abs(state.target-next)<=.5){el.scrollTo({top:state.target,behavior:'instant'});active=null;return;}
    if(state.written===position&&Math.abs(next-position)>2){cancel();return;}
    raf=requestAnimationFrame(frame);
  }
  function wheel(event){
    // Wheel events expose no reliable device type; preserve fine/ambiguous input natively.
    const amount=Math.abs(event.deltaY),coarse=event.deltaMode!==0||Number.isInteger(amount)&&amount>=60&&(amount%100===0||amount%120===0);
    if(!enabled||reduced.matches||event.defaultPrevented||!event.cancelable||event.ctrlKey||event.metaKey||event.shiftKey||event.altKey||event.deltaX||!amount){cancel();return;}
    const home=document.body.dataset.wikiPage==='home';if(!coarse&&!home){cancel();return;}
    const el=scroller(event.target instanceof Element?event.target:event.target.parentElement);if(!el){cancel();return;}
    const style=getComputedStyle(document.documentElement),time=style.getPropertyValue('--scroll-response').trim().match(/^(\d*\.?\d+)(ms|s)$/);
    const response=Math.max(30,Math.min(160,time?Number(time[1])*(time[2]==='s'?1000:1):70));
    const multiplier=Math.max(.2,Math.min(2,parseFloat(style.getPropertyValue('--scroll-distance-multiplier'))||1)),limit=Math.max(80,Math.min(800,parseFloat(style.getPropertyValue('--scroll-max-distance'))||480));
    const units=event.deltaMode===1?parseFloat(getComputedStyle(el).lineHeight)||20:event.deltaMode===2?el.clientHeight:1;
    const delta=event.deltaY*units*multiplier,position=el.scrollTop,max=el.scrollHeight-el.clientHeight;
    if(home&&el===document.scrollingElement){
      const now=performance.now(),direction=Math.sign(delta);
      if(sectionGesture&&Math.abs(position-(active?.section?active.written:sectionGesture.position))>2)cancel();
      const reversing=active?.section&&sectionGesture&&direction!==sectionGesture.direction;
      if(sectionGesture){
        if(direction===sectionGesture.direction&&(active?.section||now-sectionGesture.at<180)){event.preventDefault();sectionGesture.at=now;return;}
        cancel();
      }
      const section=document.querySelector('.home-videos');
      if(section&&!reversing){
        const stop=Math.min(max,section.getBoundingClientRect().top+position-24),reach=Math.min(240,innerHeight*.25),line=stop-reach;
        const down=delta>0&&position<=line+1&&position+delta>line&&stop-position<=innerHeight;
        const up=delta<0&&position>=stop-1&&position-stop<=reach&&position+delta<stop;
        if(down||up){
          event.preventDefault();cancel();const target=down?stop:Math.max(0,stop-innerHeight);
          // Keep one inertial gesture on one section, without extending the animation on each wheel event.
          sectionGesture={direction,at:now,position:target};active={el,target,position,from:position,written:position,section:true};
          raf=requestAnimationFrame(frame);return;
        }
      }
    }
    if(!coarse){cancel();return;}
    if(max<=0||delta>0&&max-position<Math.min(Math.abs(delta),limit)||delta<0&&position<Math.min(Math.abs(delta),limit)){cancel();return;}
    event.preventDefault();
    const continued=active?.el===el&&Math.sign(active.target-position)===Math.sign(delta);
    const target=Math.max(0,Math.min(max,position+Math.max(-limit,Math.min(limit,(continued?active.target-position:0)+delta))));
    active={el,target,position,written:position,time:active?.el===el?active.time:0,response};if(!raf)raf=requestAnimationFrame(frame);
  }
  document.addEventListener('wheel',wheel,{passive:false});
  for(const name of['pointerdown','touchstart','keydown','focusin','click'])document.addEventListener(name,cancel,{capture:true,passive:true});
  for(const name of['hashchange','popstate','pagehide','resize'])window.addEventListener(name,cancel);
  document.addEventListener('close',cancel,true);document.addEventListener('visibilitychange',()=>{if(document.hidden)cancel();});reduced.addEventListener('change',cancel);
  window.addEventListener('storage',event=>{if(event.key===key){enabled=event.newValue!=='off';cancel();draw();}});
  function setup(){
    const header=document.querySelector('.site-header') || document.body;
    const panel=document.createElement('section');
    panel.id='view-options';
    panel.popover='auto';
    panel.setAttribute('aria-label','显示设置');
    panel.innerHTML='<strong>显示设置</strong>';
    document.body.append(panel);
    function control(label,name,change){
      const row=document.createElement('label'),input=document.createElement('input');
      input.type='checkbox';
      input.setAttribute('role','switch');
      input.className=name;
      input.onchange=()=>change(input.checked);
      row.append(label,input);
      panel.append(row);
      return input;
    }
    function trigger(){
      const b=document.createElement('button');
      b.type='button';
      b.title='显示设置';
      b.setAttribute('aria-label',b.title);
      b.setAttribute('aria-controls',panel.id);
      b.setAttribute('aria-expanded','false');
      b.className='view-options-button';
      b.innerHTML='<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" aria-hidden="true"><path d="M3 7h4m6 0h8M3 17h9m6 0h3"/><circle cx="10" cy="7" r="3"/><circle cx="15" cy="17" r="3"/></svg><span>显示设置</span>';
      b.popoverTargetElement=panel;
      return b;
    }
    const main=trigger(),detail=trigger();
    header.append(main);
    document.querySelector('#detail .detail-top')?.insertBefore(detail,document.getElementById('close-detail'));
    const dialog=document.getElementById('detail');
    function position(b){
      const rect=b.getBoundingClientRect();
      panel.style.right=Math.max(8,innerWidth-rect.right)+'px';
      panel.style.top=Math.max(8,Math.min(rect.bottom+6,innerHeight-panel.offsetHeight-10))+'px';
    }
    panel.addEventListener('toggle',e=>{
      const open=e.newState==='open',b=dialog?.open?detail:main;
      for(const el of [main,detail])el.setAttribute('aria-expanded',String(open&&el===b));
      if(open){position(b);panel.querySelector('input:enabled')?.focus({preventScroll:true});}
    });
    function dismiss(){if(panel.matches(':popover-open'))panel.hidePopover();}
    window.addEventListener('hashchange',dismiss);
    window.addEventListener('resize',dismiss);
    if(dialog){
      new MutationObserver(()=>{
        dismiss();
        (dialog.open?dialog:document.body).append(panel);
      }).observe(dialog,{attributes:true,attributeFilter:['open']});
    }
    if(header!==document.body)new IntersectionObserver(([entry])=>{
      const floating=!entry.isIntersecting;
      if(floating===main.classList.contains('is-floating'))return;
      main.classList.toggle('is-floating',floating);
      (floating?document.body:header).append(main);
      if(panel.matches(':popover-open')&&!dialog?.open)position(main);
    }).observe(header);
    else main.classList.add('is-floating');
    button=control('柔和滚动','scroll-motion-toggle',setEnabled);
    reduced.addEventListener('change',draw);
    draw();
    window.WikiScrollMotion.control=control;
  }
  window.WikiScrollMotion={cancel,setEnabled,get enabled(){return enabled;},get active(){return !!active;}};
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',setup,{once:true});else setup();
})();

// The badge is also used while rendering static reading pages.
(() => {
  function badge(holiday) {
    const tag = document.createElement('span');
    tag.className = 'winter-tag';
    if (holiday) {
      const season = document.createElement('span');
      season.textContent = '❄ 圣诞';
      tag.append(season);
    }
    const fresh = document.createElement('span');
    fresh.className = 'item-new-badge';
    fresh.textContent = 'NEW';
    tag.append(fresh);
    return tag;
  }
  window.WikiWinter = {badge};
  if (window.WIKI_STATIC_BUILD || Date.now() >= Date.parse('2027-01-18T00:00:00+08:00')) return;
  // Seed the shape from the record so filtering and reordering don't move the snow.
  function shape(card, id, wide) {
    let seed = 2166136261;
    for (const c of id) seed = Math.imul(seed ^ c.charCodeAt(0), 16777619);
    const random = () => ((seed = Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
    const n = wide ? 76 : 38;
    const count = (wide ? 5 : 2) + Math.floor(random() * 3);
    const peaks = Array.from({length:count}, (_, i) => ({
      center:(i + .15 + random() * .7) / count,
      width:(.17 + .35 * random()) / count,
      height:3 + random() * (wide ? 11 : 6),
    }));
    const last = [], underside = [];
    // Sample overlapping Gaussian drifts and quantize to pixel steps.
    for (let i = 0; i < n; i++) {
      const x = (i + .5) / n;
      let full = 0;
      for (const p of peaks) {
        const h = p.height * Math.exp(-.5 * ((x - p.center) / p.width) ** 2);
        full += h;
      }
      const taper = Math.min(1, x * 10, (1 - x) * 10);
      const grain = random() * 1.3 - .65;
      const level = h => 16 - Math.max(0, Math.min(16, 2 * Math.round((h + grain) * taper / 2)));
      const left = (100 * i / n).toFixed(2) + '% ', right = (100 * (i + 1) / n).toFixed(2) + '% ';
      last.push(left + level(full) + 'px', right + level(full) + 'px');
      const lip = 17 + (full > 4 && random() < .18 ? 1 + Math.floor(random() * 4) : 0);
      underside.push(left + lip + 'px', right + lip + 'px');
    }
    underside.reverse();
    const polygon = points => 'polygon(' + points.concat(underside).join(',') + ')';
    const width = 32 + Math.floor(random() * 63);
    card.style.setProperty('--bank-width', width + '%');
    card.style.setProperty('--bank-left', Math.floor(random() * (99 - width)) + '%');
    card.style.setProperty('--bank-last', polygon(last));
    return {initial:3+Math.floor(random()*3),duration:18000+random()*36000, delay:random()<.68?0:random()*10000, start:performance.now()};
  }
  function start() {
    const motion=matchMedia('(prefers-reduced-motion: reduce)');
    const key='nsp-winter-snow',bankKey='nsp-winter-banks';
    let enabled=true,banks=true;
    try {enabled=localStorage.getItem(key)!=='off';banks=localStorage.getItem(bankKey)!=='off';} catch {}
    const snow = document.createElement('div');
    snow.className = 'winter-snow';
    snow.setAttribute('aria-hidden', 'true');
    for (let i = 0; i < 52; i++) {
      const flake = document.createElement('i');
      flake.style.left = (i * 61.8 % 100) + '%';
      flake.style.animationDuration = (13 + i * 7 % 16) + 's';
      flake.style.animationDelay = -(i * 3.79 % 29) + 's';
      if (i % 6 === 0) flake.textContent = '❄';
      snow.append(flake);
    }
    document.body.append(snow);
    const control=window.WikiScrollMotion.control;
    const falling=control('全站飘雪','winter-toggle',v=>save(key,v));
    const resting=control('卡片积雪','bank-toggle',v=>save(bankKey,v));
    const note=document.createElement('small');
    note.textContent='系统已减少动态效果，仅保留静态积雪';
    resting.closest('section').append(note);
    function save(name,value){
      if(name===key)enabled=value;else banks=value;
      try{localStorage.setItem(name,value?'on':'off');}catch{}
      sync();
    }
    window.addEventListener('storage',e=>{
      if(e.key===key||e.key===bankKey){
        if(e.key===key)enabled=e.newValue!=='off';else banks=e.newValue!=='off';
        sync();
      }
    });
    const selector='.reference-card,.home-lead,.home-quick a,.home-articles-banner,.home-video-card,.home-update';
    const states=new WeakMap(),visible=new Set();
    let timer=0,watching=false;
    function tick(){
      clearTimeout(timer);
      if(!banks||document.hidden)return;
      let growing=false;
      const now=performance.now();
      for(const card of visible){
        if(!card.isConnected){visible.delete(card);continue;}
        let state=states.get(card);
        if(!state){
          const id=card.dataset.item||card.dataset.recordId||card.getAttribute('href')||card.className;
          state=shape(card,String(id),card.matches('.home-lead,.home-articles-banner'));
          states.set(card,state);
        }
        const age=now-state.start-state.delay;
        const step=motion.matches?7:age<0?0:Math.min(12,state.initial+Math.floor((12-state.initial)*age/state.duration));
        if(step!==state.step){
          state.step=step;
          card.classList.toggle('snowbank',step>0);
          card.style.setProperty('--depth',String(step/12));
        }
        if(step<12&&!motion.matches)growing=true;
      }
      if(growing)timer=setTimeout(tick,950);
    }
    const view=new IntersectionObserver(entries=>{
      for(const e of entries){
        if(e.isIntersecting&&e.target.isConnected)visible.add(e.target);
        else visible.delete(e.target);
      }
      tick();
    });
    function track(root,add){
      if(root.nodeType!==1)return;
      const visit=card=>{
        if(add)view.observe(card);
        else {view.unobserve(card);visible.delete(card);}
      };
      if(root.matches(selector))visit(root);
      root.querySelectorAll(selector).forEach(visit);
    }
    const changes=new MutationObserver(records=>{
      for(const record of records){
        for(const el of record.removedNodes)track(el,false);
        for(const el of record.addedNodes)track(el,true);
      }
    });
    function sync(){
      snow.hidden=!enabled||motion.matches||document.hidden;
      falling.checked=enabled;falling.disabled=motion.matches;
      resting.checked=banks;note.hidden=!motion.matches;
      document.documentElement.classList.toggle('snow-enabled',banks);
      if(banks!==watching){
        watching=banks;
        if(banks){
          track(document.body,true);
          changes.observe(document.body,{childList:true,subtree:true});
        }else{
          changes.disconnect();view.disconnect();visible.clear();
        }
      }
      tick();
    }
    document.addEventListener('click',e=>{
      if(!banks||motion.matches||!(e.target instanceof Element))return;
      const card=e.target.closest('.snowbank'),state=states.get(card);
      if(!state?.step)return;
      const rect=card.getBoundingClientRect();
      state.start=performance.now();state.delay=2800;state.initial=1;
      tick();
      if(rect.top<0||document.querySelector('.snow-puff'))return;
      const puff=document.createElement('div');
      puff.className='snow-puff';puff.setAttribute('aria-hidden','true');
      puff.style.left=(rect.left+rect.width*parseFloat(card.style.getPropertyValue('--bank-left'))/100)+'px';
      puff.style.top=rect.top+'px';
      puff.style.width=rect.width*parseFloat(card.style.getPropertyValue('--bank-width'))/100+'px';
      for(let i=0;i<12;i++){
        const grain=document.createElement('i');
        grain.style.left=(i*8+2)+'%';
        grain.style.setProperty('--dx',(Math.random()-.5)*64+'px');
        grain.style.setProperty('--dy',-(8+Math.random()*24)+'px');
        puff.append(grain);
      }
      document.body.append(puff);
      setTimeout(()=>puff.remove(),560);
    },true);
    motion.addEventListener('change',sync);
    document.addEventListener('visibilitychange',sync);
    sync();
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',start,{once:true});
  else start();
})();
