const data=require('../public/data/navigation.json');
const videoModule={exports:{}};
require('node:vm').runInNewContext(require('node:fs').readFileSync(require('node:path').join(__dirname,'../public/enemy-guide-videos.js'),'utf8'),{module:videoModule});
const videos=videoModule.exports;
/* 首页视频按敌怪攻略顺序展示；长时速通不作为攻略视频推荐。 */
const durationText=seconds=>seconds>=3600?`${Math.floor(seconds/3600)}小时${Math.floor(seconds%3600/60)}分`:videos.durationText(seconds);
const esc=value=>String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const href=(id,reading)=>reading?(id==='articles'?'/#articles':`/${id}/`):`#${id}`;
function entries(channel,reading,active=''){
  return [...channel.sections,...(channel.shortcuts||[])].map(s=>`<a href="${href(s.id,reading)}" data-page="${s.id}"${channel.shortcuts?.includes(s)?' data-shortcut="true"':''}${s.id===active?' aria-current="page"':''}><span>${esc(s.name)}</span><small>${esc(s.description)}</small></a>`).join('');
}
function navigation(active='',reading=false){
  const current=data.channels.find(c=>c.sections.some(s=>s.id===active));
  return `<button type="button" class="welcome-header secondary-button" data-welcome-open hidden>关于本站</button><nav class="top-nav channel-navigation" aria-label="攻略频道">${data.channels.map(c=>`<details class="nav-channel" data-channel="${c.id}"><summary${c===current?' aria-current="true"':''}>${esc(c.name)}</summary><div class="channel-menu">${entries(c,reading,active)}</div></details>`).join('')}</nav><button type="button" class="site-search-button secondary-button" data-site-search hidden>搜索攻略</button><nav class="channel-links" aria-label="当前频道栏目"${current?'':' hidden'}>${current?entries(current,reading,active):''}</nav>`;
}
function directory(){return `<nav class="reading-directory channel-directory" aria-label="全部攻略栏目">${data.channels.map(c=>`<div><strong>${esc(c.name)}</strong>${entries(c,true)}</div>`).join('')}</nav>`;}
function videoGuides(){
  const portraits=new Map(require('../public/data/enemies.json').enemies.map(e=>[e.id,e.image]));
  return `<section class="home-videos" aria-labelledby="home-videos-title"><h2 id="home-videos-title">实战视频攻略</h2><p class="guide-note">第一次遇到这些敌怪？先看演示，再查资料。</p><div class="home-video-grid">${videos.entries.map(v=>`<article class="home-video-card"><a class="home-video-primary" href="#enemy/${esc(v.enemyIds[0])}"><div class="home-video-cover"><img src="${esc(v.cover)}" data-portrait="/${esc(portraits.get(v.enemyIds[0]))}" alt="${esc(v.topic)}视频封面" width="640" height="360" loading="lazy" decoding="async" referrerpolicy="no-referrer"><span>${esc(durationText(v.seconds))}</span></div><div class="home-video-copy"><p>${esc(v.topic)}</p><h3>${esc(v.title)}</h3></div></a><div class="home-video-meta"><span>${esc(videos.author.name)}</span><a href="https://www.bilibili.com/video/${esc(v.bvid)}/" target="_blank" rel="noopener noreferrer">B站观看 ↗</a></div></article>`).join('')}</div></section>`;
}
function home(){
  const {records}=require('../public/data/updates.json');
  const notices=['wiki','game'].map(kind=>{
    const r=records.find(row=>row.kind===kind);
    const label=kind==='wiki'?'Wiki 更新':'游戏公告';
    return `<a class="inline-link home-news" data-kind="${kind}" aria-label="最新 ${label}" href="#updates/${esc(r.id)}/all/all"><strong>${label}</strong><time>${esc(r.date)}</time><span>${esc(r.title)}</span></a>`;
  }).join('');
  const quick=[['items','找物品','属性与来源',data.channels[0].art],['quests','查任务','流程与物资',data.channels[1].art],['maps','看地图','地点与路线','maps/data/maps/Origin00_1961/native-minimap.png'],['workshop','研究配装','装配与对比',data.channels[2].art]];
  return `<section class="wiki-home"><div class="home-desk"><div class="home-lead"><div class="home-scene" aria-hidden="true"><img src="/welcome/game-promo.png" alt="" fetchpriority="high"></div><p class="kicker">查无此地 <a class="winter-entry" href="#updates/game-073/all/all">❄ 冬季礼物</a></p><h1>生存手册</h1><div class="home-search" data-search-surface><label for="home-search">搜索攻略与机制</label><input id="home-search" type="search" autocomplete="off" placeholder="输入关键词" aria-controls="home-search-results"><p role="status" class="guide-note"></p><div id="home-search-results" class="site-search-results"></div></div></div><nav class="home-quick" aria-label="常用入口">${quick.map(([id,name,description,art])=>`<a href="#${id}"><img src="/${esc(art)}" alt="" width="52" height="52">${name}<small>${description}</small></a>`).join('')}</nav></div><aside class="updates-summary home-update" aria-label="近期动态">${notices}<a class="inline-link" href="#updates">全部记录 →</a></aside><section class="home-articles-banner" aria-labelledby="home-articles-title"><div class="home-articles-symbol" aria-hidden="true"><img src="/ui/quest-mail.png" alt="" width="48" height="48"></div><div class="home-articles-copy"><p class="kicker">玩家社区 · 图文攻略</p><h2 id="home-articles-title">分享你的探索经验</h2><p>用图文、资料卡和视频记录探索路线。</p><a class="home-articles-recommendation" href="#article/162b73c0-6714-4d37-af28-9fa45870f90a">推荐阅读 · 图文攻略使用说明：从第一份草稿到完整攻略 <span aria-hidden="true">↗</span></a></div><div class="home-articles-actions"><a class="primary-button" href="#articles">浏览图文攻略 <span aria-hidden="true">→</span></a><a class="secondary-button" href="#write">写一篇攻略</a></div></section><section class="home-featured" aria-labelledby="home-featured-title" hidden><div class="section-heading"><div><p class="kicker">社区精选</p><h2 id="home-featured-title">攻略精选</h2></div><a class="inline-link" href="#articles">查看全部 →</a></div><div class="home-featured-grid" data-home-featured></div></section><div class="home-channels">${data.channels.map(c=>`<section class="home-channel"><img class="home-channel-art" src="/${esc(c.art)}" alt="" width="72" height="60"><h2>${esc(c.name)}</h2><p>${esc(c.description)}</p><div>${entries(c,false)}</div></section>`).join('')}</div>${videoGuides()}</section>`;
}
module.exports={data,navigation,directory,home};
