(() => {
  'use strict';
  if(window.WIKI_STATIC_BUILD)return;
  const key='nsp-scroll-motion-v1',reduced=matchMedia('(prefers-reduced-motion: reduce)');
  let enabled=true,active=null,raf=0,button,sectionGesture=null;
  try{enabled=localStorage.getItem(key)!=='off';}catch{}
  function cancel(){if(raf)cancelAnimationFrame(raf);raf=0;active=null;sectionGesture=null;}
  function draw(){document.documentElement.toggleAttribute('data-motion-off',!enabled);if(button){button.textContent='柔和滚动：'+(enabled?'开':'关');button.setAttribute('aria-pressed',String(enabled));}}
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
  function setup(){const footer=document.querySelector('footer');if(!footer)return;button=document.createElement('button');button.type='button';button.className='secondary-button scroll-motion-toggle';button.title='控制阅读减速、首页景深与分区切换；触控与小滚动区保留原生';button.onclick=()=>setEnabled(!enabled);footer.append(button);draw();}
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
  function drift(card, id, wide = false) {
    let seed = 2166136261;
    for (const c of id) seed = Math.imul(seed ^ c.charCodeAt(0), 16777619);
    const random = () => ((seed = Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
    const n = wide ? 76 : 38;
    const count = (wide ? 5 : 2) + Math.floor(random() * 3);
    const peaks = Array.from({length:count}, (_, i) => ({
      center:(i + .15 + random() * .7) / count,
      width:(.17 + .35 * random()) / count,
      height:3 + random() * (wide ? 11 : 6),
      initial:.28 + .56 * random()
    }));
    const first = [], last = [], underside = [];
    // Sample overlapping Gaussian drifts and quantize to pixel steps.
    for (let i = 0; i < n; i++) {
      const x = (i + .5) / n;
      let early = 0, full = 0;
      for (const p of peaks) {
        const h = p.height * Math.exp(-.5 * ((x - p.center) / p.width) ** 2);
        full += h;
        early += h * p.initial;
      }
      const taper = Math.min(1, x * 10, (1 - x) * 10);
      const grain = random() * 1.3 - .65;
      const level = h => 16 - Math.max(0, Math.min(16, 2 * Math.round((h + grain) * taper / 2)));
      const left = (100 * i / n).toFixed(2) + '% ', right = (100 * (i + 1) / n).toFixed(2) + '% ';
      first.push(left + level(early) + 'px', right + level(early) + 'px');
      last.push(left + level(full) + 'px', right + level(full) + 'px');
      const lip = 17 + (full > 4 && random() < .18 ? 1 + Math.floor(random() * 4) : 0);
      underside.push(left + lip + 'px', right + lip + 'px');
    }
    underside.reverse();
    const polygon = points => 'polygon(' + points.concat(underside).join(',') + ')';
    const width = 48 + Math.floor(random() * 46);
    card.style.setProperty('--bank-width', width + '%');
    card.style.setProperty('--bank-left', Math.floor(random() * (99 - width)) + '%');
    card.style.setProperty('--bank-first', polygon(first));
    card.style.setProperty('--bank-last', polygon(last));
    card.style.setProperty('--settle-time', (28 + Math.floor(random() * 35)) + 's');
    card.classList.add('snowbank');
  }
  window.WikiWinter.drift = drift;
  function start() {
    const motion = matchMedia('(prefers-reduced-motion: reduce)');
    const key = 'nsp-winter-snow';

    let enabled = true;
    try { enabled = localStorage.getItem(key) !== 'off'; } catch {}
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
    const buttons = new Set();
    function sync() {
      snow.hidden = !enabled || motion.matches || document.hidden;
      document.documentElement.classList.toggle("winter-falling", !snow.hidden);
      for (const button of buttons) {
        if (!button.isConnected) { buttons.delete(button); continue; }
        button.textContent = motion.matches ? '飘雪已暂停' : enabled ? '关闭飘雪' : '开启飘雪';
        button.disabled = motion.matches;
        button.title = motion.matches ? '跟随系统减少动态效果设置' : '全站飘雪';
      }
    }
    function addButtons() {
      for (const card of document.querySelectorAll('.home-lead,.home-quick a,.home-articles-banner')) {
        if (!card.classList.contains('snowbank')) drift(card, card.getAttribute('href') || card.className, !card.matches('a'));
      }
      for (const host of document.querySelectorAll('body > footer, .home-lead')) {
        if (host.querySelector('.winter-toggle')) continue;
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'winter-toggle secondary-button';
        button.onclick = () => {
          enabled = !enabled;
          try { localStorage.setItem(key, enabled ? 'on' : 'off'); } catch {}
          sync();
        };
        host.append(button);
        buttons.add(button);
      }
      sync();
    }
    motion.addEventListener('change', sync);
    document.addEventListener('visibilitychange', sync);
    window.WikiWinter.mount = addButtons;
    addButtons();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, {once:true});
  else start();
})();
