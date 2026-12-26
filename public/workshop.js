import {createEngine} from './workshop-engine.js';
import {composeWeapon} from './workshop-assembly.js';
import {readPlans, savePlans, currentWorkshopRules} from './workshop-model.js';
import {createReportModel} from './workshop-report.js';
import {statDifference,createComparisons,createTrialRecovery,applyPostedTrial,comparisonReason} from './workshop-state.js';
import {renderWorkshopImage,copyWorkshopImage,downloadWorkshopImage} from './workshop-image.js';

let dataPromise, assemblyPromise, previousPromise;
const editions={beforeparts:{drafts:new Map(),currentId:''},beforeammobox:{drafts:new Map(),currentId:''},beforerevolver:{drafts:new Map(),currentId:''},beforeaudit:{drafts:new Map(),currentId:''},beforewinter:{drafts:new Map(),currentId:''},current:{drafts:new Map(),currentId:''},legacy:{drafts:new Map(),currentId:''},previous:{drafts:new Map(),currentId:''},historical:{drafts:new Map(),currentId:''}};
const storage = {getItem:key=>localStorage.getItem(key), setItem:(key,value)=>localStorage.setItem(key,value)};

function currentNativeEffects(part,useCatalogEffects){
  if(!useCatalogEffects)return part.nativeEffects;
  const effects=window.Wiki.getItem(part.itemId)?.specialEffects?.filter(effect=>effect.kind==='innate');
  return effects?.length?effects.map(effect=>effect.name+' · '+effect.description):part.nativeEffects;
}
function additionalEffects(report){
  return report.conditionalEffects.filter(effect=>!report.parts.some(part=>part.path.length===effect.path?.length&&part.path.every((slot,i)=>slot===effect.path[i])&&part.nativeEffects.some(text=>text===effect.text||text.endsWith(' · '+effect.text))));
}

function renderWorkshopReport(report,{el,art,useCatalogEffects,displayCopy}){
  const root=el('div');root.append(el('h2','','整套配装与词条'));
  const state=report.validation.complete?'装配完整':'未完成配装 · 待补齐必需件';root.append(el('p','guide-note',state+(report.validation.kind!=='melee'&&!report.validation.fireable?' · 当前不能开火':'')));
  for(const missing of report.validation.missingRequired)root.append(el('p','guide-note','待补齐 · '+missing.label));
  for(const part of report.parts){
    const block=el('section','workshop-overview-part');block.dataset.partPath=part.path.join('.');block.style.setProperty('--part-depth',String(Math.min(part.path.length,4)));
    const title=el('h3','',part.name);if(part.icon)title.prepend(art(part.icon,'tiny-art'));block.append(title);
    if(part.ammoCount!==null)block.append(el('p','','装填数量 · '+part.ammoCount));
    for(const affix of part.affixes){const row=el('p','workshop-overview-affix');row.dataset.affixId=affix.id;row.append(el('strong','workshop-affix-label',affix.name),el('span','',displayCopy[affix.id]||affix.description));block.append(row);}
    for(const text of currentNativeEffects(part,useCatalogEffects))block.append(el('p','workshop-native-effect',text));root.append(block);
  }
  root.append(el('p','guide-note','变化量对照：'+report.statBaseline.label));
  const stats=el('dl','workshop-overview-stats');for(const stat of report.stats){const row=el('div'),value=el('dd','',stat.formatted);value.append(differenceLabel(stat.difference,el));row.append(el('dt','',stat.label),value);stats.append(row);}root.append(stats);
  if(report.validation.kind!=='melee' && report.capacities.assembly.status==='known')root.append(el('p','guide-note','整枪弹容 · '+report.capacities.assembly.value));
  for(const ammo of report.capacities.ammo)root.append(el('p','guide-note',ammo.name+' · '+(ammo.count===null?'—':'装填数量 '+ammo.count)));
  for(const effect of additionalEffects(report))if(effect.text)root.append(el('p','guide-note',effect.text));
  return root;
}
function differenceLabel(difference,el,inline=false){const marker=difference.tone==='better'?'↑ ':difference.tone==='worse'?'↓ ':'';const label=el('span','workshop-difference '+difference.tone+(inline?' native-difference':''),inline?' ('+marker+difference.text+')':' '+difference.text);label.setAttribute('aria-label',difference.text+(difference.tone==='better'?' 改善':difference.tone==='worse'?' 下降':' 中性'));return label;}

export function mountWorkshop(root, mode='current') {
  const legacy=mode==='legacy', edition=editions[mode];
  const drafts=edition.drafts;
  let currentId=edition.currentId;
  let disposed = false, diagramObserver=null, diagramFrame=0, imageOperation=null, postsMount=null;
  const ready = start();
  return {ready, dispose(){edition.currentId=currentId;disposed=true;postsMount?.dispose();imageOperation?.abort();diagramObserver?.disconnect();cancelAnimationFrame(diagramFrame);}};

  async function start() {
    const oldRules = await (dataPromise ||= fetch('/data/workshop.json',{cache:'no-cache'}).then(response=>{
      if (!response.ok) throw Error('工坊资料暂时无法读取');
      return response.json();
    }).then(value=>{if(!value.meta?.latestReview?.notice||!value.meta?.latestReview?.announcementUrl)throw Error('工坊版本说明不完整');return value;}).catch(error=>{dataPromise=null;throw error;}));
    const previous=mode==='previous'||mode==='historical';
    const corruption=legacy?null:previous?await (previousPromise ||= fetch('/workshop/history-26889039.json',{cache:'no-cache'}).then(response=>{
      if(!response.ok)throw Error('0.7.2-3 工坊资料暂时无法读取');
      return response.json();
    }).catch(error=>{previousPromise=null;throw error;})):await window.Corruption.load();
    const beforeRevolver=mode==='beforerevolver';
    const beforeAmmoBox=mode==='beforeammobox',beforeParts=mode==='beforeparts';
    const useCatalogEffects=mode==='current'||beforeParts||beforeAmmoBox;
    const projection=corruption?.workshopProjection, base=projection?.baseEquipment;
    const historical=mode==='historical';
    const data=legacy?oldRules:currentWorkshopRules(oldRules,corruption,{historical,beforeRevolver,beforeAmmoBox,beforeParts,beforeAudit:mode==='beforeaudit',beforeWinter:mode==='beforewinter'});
    const recoverySuffix=data.meta.auditedAffixes?'-rules-'+data.meta.rulesIdentity:historical?'-current':previous?'-equipment':'-build-'+data.meta.buildId;
    const recoveryStorage=legacy?storage:{getItem:key=>storage.getItem(key+recoverySuffix),setItem:(key,value)=>storage.setItem(key+recoverySuffix,value)};
    const oldAssembly=await (assemblyPromise ||= fetch('/data/assembly-ui.json',{cache:'no-cache'}).then(response=>{if(!response.ok)throw Error('原生装配图暂时无法读取');return response.json();}).catch(error=>{assemblyPromise=null;throw error;}));
    const winter=beforeParts||beforeAmmoBox||beforeRevolver||mode==='current'||mode==='beforeaudit'?oldRules.winterEquipment:null;
    const assemblyData=base&&!historical?{...oldAssembly,items:{...oldAssembly.items},sprites:{...oldAssembly.sprites,...winter?.sprites}}:oldAssembly;
    for(const patch of [historical?null:base?.assemblyItems,winter?.assemblyItems]){
      for(const [id,part] of Object.entries(patch||{}))assemblyData.items[id]={...assemblyData.items[id],...part};
    }
    if (disposed) return;
    const engine = createEngine(data), {el,art,getItem,nativeStat} = window.Wiki;
    function statRow(stat){
      if(!stat.supplemental)return nativeStat(stat);
      const row=el('div','native-stat');row.dataset.stat=stat.key;
      row.append(el('dt','native-stat-label',stat.label),el('span',''),el('dd','native-stat-value',stat.formatted));
      return row;
    }
    const reportModel=createReportModel({rules:data,items:window.Wiki.data.items});let liveReport=null;
    const comparisons=createComparisons(reportModel),recovery=createTrialRecovery(recoveryStorage,reportModel);
    const rulesIdentity = data.meta.rulesIdentity;
    const legacyIdentities=new Set([oldRules.meta.rulesIdentity,oldRules.meta.previousRulesIdentity].filter(Boolean));
    const compatiblePlan=plan=>(mode==='current'||beforeParts||beforeAmmoBox)&&[oldRules.equipmentReview?.previousIdentity,oldRules.equipmentReview?.rulesIdentity,mode==='current'?oldRules.ammoBoxReview.rulesIdentity:''].includes(plan.rulesIdentity)&&data.mainWeaponIds.includes(plan.build?.itemId);
    const supportsIdentity=id=>id===rulesIdentity||(legacy&&legacyIdentities.has(id));
    const itemName = id => getItem(id)?.name || '物品';
    const affixes = data.affixes;
    // Explanatory copy can evolve without changing the stored report or its share digest.
    const displayCopy = useCatalogEffects ? Object.fromEntries(corruption.affixes.filter(a=>a.snapshotDescription).map(a=>[a.id,a.description])) : {};
    let build = currentId && drafts.get(currentId), selectedPath = [], selectedSlot = null, paletteSlot=null, partQuery = '';
    let diagramView={zoom:null,left:0,top:0},inspectorRoot=null;
    let plans = readPlans(storage), busy = false;
    const section=el('div','workshop-page'), heading=el('div','workshop-heading reference-heading');
    const basis=el('p','workshop-basis');for(const text of ['EA','腐化进度 100%','效果倍率 1'])basis.append(el('span','',text));heading.append(el('h1','','武器工坊'),basis);
    const versionNotice=el('aside','guide-note workshop-version-note');
    versionNotice.append(el('p','',data.meta.latestReview.notice));
    const versionLinks=el('div','related-links');
    const editionLink=el('a','inline-link',legacy?'切到现行试装':'查看旧版试装');
    editionLink.href=legacy?'#workshop':'#workshop/legacy';
    versionLinks.append(editionLink);
    for(const [editionMode,label,route] of [
      ['current','切到现行试装','#workshop'],
      ['beforeparts','历史试装 · 配件核对前','#workshop/beforeparts'],
      ['beforeammobox','历史试装 · 弹链箱修正前','#workshop/beforeammobox'],
      ['beforerevolver','历史试装 · 含红左轮','#workshop/beforerevolver'],
      ['beforeaudit','查看 0.7.3 弹容修正前试装','#workshop/beforeaudit'],
      ['beforewinter','查看 0.7.2-4 试装','#workshop/beforewinter'],
      ['previous','查看 0.7.2-3 热修试装','#workshop/previous'],
      ['historical','查看 0.7.2-3 初版试装','#workshop/historical']
    ]){
      if(editionMode===mode||(legacy&&editionMode==='current'))continue;
      const link=el('a','inline-link',label);link.href=route;versionLinks.append(link);
    }
    section.dataset.workshopRules=mode;
    const corruptionLink=el('a','inline-link','查看现行词条与候选部件');
    corruptionLink.href='#corruption';
    const mechanicsLink=el('a','inline-link','查看数值变化说明');
    mechanicsLink.href='#mechanic/corruption';
    versionLinks.append(corruptionLink,mechanicsLink);
    const announcementLink=el('a','inline-link','查看 Steam '+data.meta.latestReview.gameVersion+' 公告');
    announcementLink.href=data.meta.latestReview.announcementUrl;announcementLink.target='_blank';announcementLink.rel='noopener noreferrer';
    versionLinks.append(announcementLink);
    versionNotice.append(versionLinks);
    const reviewedItems=window.Wiki.data.items.filter(item=>item.equipmentReview);
    function reviewLink(item){
      const link=el('a','inline-link',item.name+' · '+item.equipmentReview.title);
      link.href='#item/'+item.id;
      return link;
    }
    if(mode==='current'&&reviewedItems.length){
      const reasons=el('details','workshop-conditions equipment-review');
      reasons.append(el('summary','', '为什么找不到这些装备？'));
      const list=el('ul','guide-lines');
      for(const item of reviewedItems){
        const row=el('li');row.append(reviewLink(item));list.append(row);
      }
      reasons.append(list);versionNotice.append(reasons);
    }
    const controls=el('div','workshop-controls'),primaryControls=el('div','workshop-controls-primary'),secondaryControls=el('div','workshop-controls-secondary'),outputActions=el('div','workshop-output-actions'),trialActions=el('div','workshop-trial-actions');
    primaryControls.setAttribute('aria-label','当前试装与本地方案');secondaryControls.setAttribute('aria-label','比较、导出与分享');controls.append(primaryControls,secondaryControls);secondaryControls.append(trialActions,outputActions);
    const weaponLabel=el('label','','主武器'), weaponSelect=el('select');
    weaponSelect.setAttribute('aria-label','选择主武器');
    const placeholder=el('option','','先选择主武器');placeholder.value='';weaponSelect.append(placeholder);
    for(const [kind,label,subtype] of [['firearm','远程武器'],['melee','单手近战','单手近战'],['melee','双手近战','双手近战'],['melee','其他近战','other']]){
      const group=el('optgroup');group.label=label;
      for(const id of data.mainWeaponIds.filter(id=>data.items[id].kind===kind&&(!subtype||(subtype==='other'?!['单手近战','双手近战'].includes(data.items[id].subcategory):data.items[id].subcategory===subtype))).sort((a,b)=>itemName(a).localeCompare(itemName(b),'zh-CN'))){const option=el('option','',itemName(id));option.value=id;group.append(option);}if(group.children.length)weaponSelect.append(group);
    }
    weaponSelect.value=currentId;weaponLabel.append(weaponSelect);
    const nameLabel=el('label','','方案名称'), nameInput=el('input');nameInput.placeholder='为这次装配起个名字';nameInput.maxLength=80;nameInput.setAttribute('aria-label','方案名称');nameLabel.append(nameInput);
    const save=button('保存方案',saveCurrent), records=el('details','workshop-records');records.append(el('summary','','本地装配记录'));
    const recordList=el('div','workshop-record-list');records.append(recordList);
    primaryControls.append(weaponLabel,nameLabel,save,records);
    const copyImage=button('复制配装图片',()=>exportCurrent(true)),downloadImage=button('下载 PNG',()=>exportCurrent(false));outputActions.append(copyImage,downloadImage);
    const status=el('p','workshop-status');status.setAttribute('role','status');
    const downloadFrozen=button('下载本次 PNG',()=>{});downloadFrozen.hidden=true;
    const workspace=el('div','workshop-workspace');
    const overview=el('section','workshop-overview');
    const comparison=el('section','workshop-comparison');
    const compare=button('加入对比',()=>addComparison(currentInput()));
    const restore=button('恢复上次试装',restoreTrial);trialActions.append(compare,restore);
    const intro=el('p','workshop-intro','编辑当前试装；保存为本地方案，或加入独立快照对比。');
    section.append(heading,versionNotice,intro,controls,status,downloadFrozen,workspace,overview,comparison);root.replaceChildren(section);
    postsMount=window.TierPosts.mount(section,{kind:'workshop',captureCurrentShare,applyPostedBuild,comparePostedBuild});
    outputActions.append(button('发布配装',()=>postsMount.openComposer()));
    if (plans.message) status.textContent=plans.message;
    weaponSelect.onchange=()=>{
      if(build)drafts.set(build.itemId,build);
      currentId=weaponSelect.value;build=currentId?(drafts.get(currentId)||engine.createBuild(currentId)):null;
      selectedPath=[];selectedSlot=null;paletteSlot=null;partQuery='';nameInput.value='';draw(true);
    };
    drawRecords();draw();drawComparison();

    function button(text,click,className='secondary-button') {const b=el('button',className,text);b.type='button';b.onclick=click;return b;}
    function itemProperties(itemId){const item=getItem(itemId),control=button('查看属性',()=>window.Wiki.showItem(item),'workshop-properties');control.disabled=!item;control.setAttribute('aria-label','查看'+itemName(itemId)+'属性');return control;}
    function active(){return !disposed&&section.isConnected;}
    function currentInput(){if(!build)throw Error('请先选择主武器');const report=reportModel.capture({name:nameInput.value,build});return {schemaVersion:1,name:report.name,rulesIdentity:report.rulesIdentity,basis:report.basis,build:report.build};}
    function switchTrial(input){
      if(build)drafts.set(build.itemId,build);
      build=input?structuredClone(input.build):null;currentId=build?.itemId||'';
      if(build)drafts.set(currentId,build);weaponSelect.value=currentId;nameInput.value=input?.name||'';
      selectedPath=[];selectedSlot=null;paletteSlot=null;partQuery='';draw(true);
    }
    function checkPostEdition(stored){
      if(supportsIdentity(stored.rulesIdentity)||compatiblePlan(stored))return;
      if(stored.rulesIdentity===oldRules.equipmentReview?.previousIdentity)throw Error('红左轮已停用，请切换到含红左轮的历史试装。');
      if(stored.rulesIdentity===oldRules.winterEquipment?.rulesIdentity)throw Error('请切到 0.7.3 弹容修正前试装，再应用这份方案。');
      if(stored.rulesIdentity===oldRules.winterEquipment?.priorRulesIdentity)throw Error('请切到 0.7.2-4 试装，再应用这份方案。');
      if(!legacy&&legacyIdentities.has(stored.rulesIdentity))throw Error('请切到旧版试装，再应用这份方案。');
      throw Error('请选择这份方案对应的试装版本，再应用配装。');
    }
    async function applyPostedBuild(stored){
      checkPostEdition(stored);
      if(!active())throw Error('已离开工坊，未替换试装或恢复快照。');
      if(busy)throw Error('请等待当前操作完成');
      if(plans.blocked)throw Error(plans.message);
      busy=true;section.inert=true;
      try{const checked=await applyPostedTrial(reportModel,recovery,stored,build?currentInput():null,switchTrial,active);if(!active())return;status.textContent='已应用帖子配装；当前试装已保存，可恢复上次试装。'+(checked.recalculated?' 已按当前规则重新计算。':'');workspace.scrollIntoView({block:'start'});}
      finally{busy=false;section.inert=false;if(active())draw();}
    }
    async function restoreTrial(){
      try{if(busy)return;const saved=recovery.read();if(!saved)throw Error('尚无恢复快照');switchTrial(saved.input);status.textContent='已恢复上次试装，已保存方案保留。';}
      catch(error){status.textContent=error.message;}
    }
    function addComparison(input){try{comparisons.add(input);drawComparison();status.textContent='已加入完整配装快照，后续编辑不会改变此列。';}catch(error){status.textContent=error.message;}}
    function comparePostedBuild(stored){checkPostEdition(stored);if(!active())throw Error('已离开工坊');const checked=reportModel.postedInput(stored);comparisons.add({...checked.input,rulesIdentity:stored.rulesIdentity});drawComparison();comparison.scrollIntoView({block:'start'});}
    function drawComparison(){
      comparison.replaceChildren();comparison.append(el('h2','','配装对比看板'));
      const entries=comparisons.entries;if(!entries.length){comparison.append(el('p','guide-note','从当前试装、本地方案或配装帖子加入完整快照。首列默认为基准，可切换。'));return;}
      const base=entries.find(e=>e.id===comparisons.baselineId),scroll=el('div','workshop-comparison-scroll');scroll.tabIndex=0;scroll.setAttribute('aria-label','配装对比，可横向滚动');
      const keys=[...new Set(entries.flatMap(e=>e.report.stats.map(s=>s.key)))];
      for(const entry of entries){
        const report=entry.report,card=el('article','workshop-comparison-card'),heading=el('h3','',report.name),tools=el('div','workshop-comparison-actions');heading.id='workshop-comparison-'+entry.id;card.setAttribute('aria-labelledby',heading.id);
        const baseline=button(entry.id===base.id?'当前基准':'设为基准',()=>{comparisons.baseline(entry.id);drawComparison();});baseline.setAttribute('aria-pressed',String(entry.id===base.id));
        tools.append(baseline,button('移除',()=>{const wasBase=entry.id===comparisons.baselineId;comparisons.remove(entry.id);drawComparison();if(wasBase)status.textContent='已移除基准，剩余最左列为新基准。';}));card.append(heading,tools);
        const reason=entry.id===base.id?'':comparisonReason(report,base.report,data),stats=el('dl','native-stats workshop-comparison-native');
        for(const key of keys){
          const stat=report.stats.find(s=>s.key===key),spec=stat||entries.flatMap(e=>e.report.stats).find(s=>s.key===key),baselineStat=base.report.stats.find(s=>s.key===key);
          let row;
          if(stat?.status==='known'&&Number.isFinite(stat.value)){
            row=statRow(stat);const difference=statDifference(stat,baselineStat,reason),label=differenceLabel(difference,el,true);
            if(difference.value===null){label.textContent=' (—)';label.title=difference.text;}
            label.classList.toggle('is-changed',difference.value!==null&&Math.abs(difference.value)>.0000001);row.querySelector('dd').append(label);
          }else{row=el('div','native-stat workshop-comparison-unknown');row.dataset.stat=key;const gap=el('span','workshop-comparison-no-track','—');gap.setAttribute('aria-hidden','true');row.append(el('dt','native-stat-label',spec.label),gap,el('dd','native-stat-value',stat?'—':'不适用'));}
          stats.append(row);
        }
        card.append(stats);if(reason)card.append(el('p','guide-note workshop-comparison-reason',reason));
        const c=report.capacities,summary=[report.validation.complete?'装配完整':'待补齐必需件',report.validation.kind==='melee'?'近战':report.validation.fireable?'可开火':'当前不能开火'];
        if(report.validation.kind!=='melee')summary.push('弹容 '+(c.assembly.status==='known'?c.assembly.value:'—'),c.ammo.map(a=>a.name+' × '+(a.count??'—')).join('；')||'未装弹');
        card.append(el('p','workshop-comparison-summary',summary.join(' · ')));
        const detail=el('details','workshop-comparison-details');detail.append(el('summary','','完整装配与计算条件 · '+report.parts.length+' 件'));
        for(const missing of report.validation.missingRequired)detail.append(el('p','guide-note','待补齐 · '+missing.label));
        for(const container of c.containers)detail.append(el('p','',container.name+' · 容量 '+(container.capacity.status==='known'?container.capacity.value:'—')));
        for(const part of report.parts){detail.append(el('p','',part.name+(part.ammoCount!==null?' × '+part.ammoCount:'')));for(const affix of part.affixes)detail.append(el('p','workshop-affix-label',affix.name+' · '+(displayCopy[affix.id]||affix.description)));for(const text of currentNativeEffects(part,useCatalogEffects))detail.append(el('p','workshop-native-effect',text));}
        detail.append(el('p','','腐化100% · 效果倍率1 · 重量倍率1'));
        for(const effect of additionalEffects(report))detail.append(el('p','guide-note',effect.text||'—'));card.append(detail);scroll.append(card);
      }
      comparison.append(scroll);
    }
    async function captureCurrentShare(){
      if(!build)throw Error('请先选择主武器');
      imageOperation?.abort();imageOperation=new AbortController();
      const report=reportModel.capture({name:nameInput.value,build}),input={schemaVersion:1,name:report.name,rulesIdentity:report.rulesIdentity,basis:report.basis,build:report.build};
      const image=await renderWorkshopImage(report,assemblyData,{signal:imageOperation.signal,displayCopy,statStyles:window.Wiki.data.meta.nativeStatStyles,nativeEffects:Object.fromEntries(report.parts.map(part=>[part.itemId,currentNativeEffects(part,useCatalogEffects)]))});
      return {report,input,reportDigest:image.reportDigest,image};
    }
    async function exportCurrent(copy){
      copyImage.disabled=downloadImage.disabled=true;downloadFrozen.hidden=true;status.textContent='正在生成完整配装图片…';
      try{const frozen=await captureCurrentShare();if(!active())return;
        if(copy){const result=await copyWorkshopImage(frozen.image);if(active())status.textContent=result.copied?'已复制完整配装图片':result.reason;
          if(!result.copied&&active()){downloadFrozen.onclick=()=>downloadWorkshopImage(frozen.image);downloadFrozen.hidden=false;}
        }else{downloadWorkshopImage(frozen.image);status.textContent='已生成完整PNG并发起下载';}
      }catch(error){if(active()&&error.name!=='AbortError')status.textContent=error.message;}
      finally{if(active()){copyImage.disabled=downloadImage.disabled=!build;}}
    }
    function validatePlan(value){
      const validation=engine.validateBuild(value);
      if(validation.shapeValid){
        const pending=[value];let unsupported=false;
        while(pending.length){const current=pending.pop();if(current.contagionProgress!==1)unsupported=true;pending.push(...current.children.map(child=>child.node));}
        if(unsupported)return {...validation,valid:false,errors:[...validation.errors,{code:'BASELINE',path:[],message:'此工坊仅支持腐化进度100%的静态方案，原记录已保留'}]};
      }
      return validation;
    }
    function mutate(change,focus,changedAffixPath){
      let next=structuredClone(build);change(next);
      if(changedAffixPath!==undefined){
        const repaired=engine.detachIncompatible(next,changedAffixPath);next=repaired.build;
        if(repaired.removed.length){
          status.textContent='已自动卸下不兼容部件：'+repaired.removed.map(part=>itemName(part.itemId)).join('、')+'（含其下属部件）。';
          selectedPath=[];selectedSlot=null;paletteSlot=null;
        }
      }
      build=next;drafts.set(build.itemId,build);draw();
      if(focus)(workspace.querySelector(`[data-focus="${CSS.escape(focus)}"]`)||workspace.querySelector('.workshop-core'))?.focus({preventScroll:true});
    }
    function node(path=selectedPath){return engine.nodeAt(build,path);}
    function pathKey(path){return path.length?path.join('.'):'main';}
    function chooseSlot(slot,event){
      selectedPath=slot.path;selectedSlot=slot.index;paletteSlot={path:slot.path,index:slot.index};partQuery='';draw();
      if(matchMedia('(max-width:900px)').matches)workspace.querySelector('.workshop-parts')?.scrollIntoView({block:'nearest',behavior:'instant'});
      if(event?.detail===0)workspace.querySelector('.workshop-parts input')?.focus({preventScroll:true});
    }
    function equip(itemId,affixIds=[],parentPath=paletteSlot?.path,index=paletteSlot?.index){
      if(index==null)return;
      if(!Array.isArray(affixIds)||affixIds.some(id=>typeof id!=='string')||!engine.candidates(build,parentPath,index,{includeAffixPresets:true}).some(candidate=>candidate.itemId===itemId&&JSON.stringify(candidate.affixes||[])===JSON.stringify(affixIds))){status.textContent='当前槽位或口径不兼容，请重新选择配件。';return;}
      selectedPath=parentPath;selectedSlot=index;paletteSlot={path:parentPath,index};
      mutate(next=>{const parent=engine.nodeAt(next,parentPath),entry=parent.children.find(child=>child.slotIndex===index),replacement=engine.createNode(itemId);replacement.affixes=[...affixIds];if(entry)entry.node=replacement;else parent.children.push({slotIndex:index,node:replacement});},'slot-'+pathKey([...parentPath,index]));
    }
    function visibleSlots(){return engine.slots(build).filter(slot=>assemblyData.items[engine.nodeAt(build,slot.path).itemId]?.slots[slot.index]?.cardVisible);}
    function slotLabel(slot){
      const label=value=>value.label&&value.label!=='无'?value.label:'配件槽',matches=visibleSlots().filter(value=>label(value)===label(slot));
      return label(slot)+(matches.length>1?' '+(matches.findIndex(value=>value.index===slot.index&&pathKey(value.path)===pathKey(slot.path))+1):'');
    }
    function partArt(itemId,className){const meta=assemblyData.items[itemId],sprite=assemblyData.sprites[meta?.sprite];return art(sprite?.url||getItem(itemId)?.icon,className);}
    function dropTarget(tile,slot){
      tile.addEventListener('dragover',event=>{if(event.dataTransfer.types.includes('application/x-nsp-workshop')){event.preventDefault();event.dataTransfer.dropEffect='copy';tile.classList.add('drop-target');}});
      tile.addEventListener('dragleave',()=>tile.classList.remove('drop-target'));
      tile.addEventListener('drop',event=>{event.preventDefault();tile.classList.remove('drop-target');try{const dragged=JSON.parse(event.dataTransfer.getData('application/x-nsp-workshop'));if(dragged.rulesIdentity===rulesIdentity)equip(dragged.itemId,dragged.affixes,slot.path,slot.index);}catch{status.textContent='无法识别这次拖动，请点击配件装配。';}});
    }
    function svgNode(tag,attributes={}){const value=document.createElementNS('http://www.w3.org/2000/svg',tag);for(const [key,text] of Object.entries(attributes))value.setAttribute(key,text);return value;}
    function previewGun(){
      const preview=el('div','workshop-gun-preview'),composition=composeWeapon(build,assemblyData),bounds=composition.bounds;
      if(composition.layers.length&&bounds.width>0&&bounds.height>0){
        const svg=svgNode('svg',{viewBox:`${bounds.x-3} ${-bounds.y-bounds.height-3} ${bounds.width+6} ${bounds.height+6}`,role:'img','aria-label':itemName(build.itemId)+' · 当前部件组合'});
        for(const layer of composition.layers){const image=svgNode('image',{href:layer.url,x:layer.x,y:-layer.y-layer.height,width:layer.width,height:layer.height});image.dataset.nativeLayer=layer.spriteId;svg.append(image);}preview.append(svg);
      }else preview.append(art(getItem(build.itemId)?.icon,'workshop-preview-fallback'));
      preview.append(el('span','workshop-preview-label',itemName(build.itemId)));
      if(composition.unknowns.length)preview.append(el('small','workshop-preview-pending','部分部件暂无图像'));
      return preview;
    }
    function cardSize(mask,host){
      const tags=data.enums.AccsTag;
      if(mask===tags.Reciver)return [(assemblyData.items[host?.itemId]?.baseSize?.[0]||0)>=4?3:2,1];
      return [[tags.Barral,tags.Guide,tags.Slide,tags.Guide|tags.Scope,tags.Muzzle].includes(mask)?2:1,1];
    }
    function drawTree(validation){
      const viewport=el('div','workshop-diagram'),stage=el('div','workshop-diagram-stage'),tree=el('div','gunsmith-tree'),cards=[];
      viewport.tabIndex=0;viewport.setAttribute('aria-label','原生方向槽位图，可滚动查看');stage.append(tree);viewport.append(stage);
      const all=visibleSlots(),byParent=new Map();for(const slot of all){const key=pathKey(slot.path);if(!byParent.has(key))byParent.set(key,[]);byParent.get(key).push(slot);}
      function branch(host,path,slot=null,extraBottom=[]){
        const meta=host?assemblyData.items[host.itemId]:null,mask=host?meta.accsMask:slot.accsMask,size=cardSize(mask,host),wrapper=el('div','gunsmith-node');
        wrapper.style.setProperty('--card-w',`${size[0]*96+(size[0]-1)*4}px`);
        const main=!slot,selected=main?selectedSlot===null:selectedSlot===slot.index&&pathKey(selectedPath)===pathKey(slot.path);
        const card=button('',main?()=>{selectedPath=[];selectedSlot=null;draw();}:event=>chooseSlot(slot,event),main?'workshop-core gunsmith-card':'workshop-slot gunsmith-card');
        card.dataset.focus=main?'main':'slot-'+pathKey(path);card.dataset.path=pathKey(path);card.setAttribute('aria-pressed',String(selected));
        card.append(el('span','gunsmith-card-label',main?'机匣 / 主武器':slotLabel(slot)));
        if(host)card.append(partArt(host.itemId,'gunsmith-card-art'),el('span','gunsmith-card-name',itemName(host.itemId)));
        else card.append(el('span','gunsmith-card-plus','＋'),el('span','gunsmith-card-name','待装配'));
        if(slot?.required){const required=el('span','gunsmith-required','◆');required.title='必需部件';card.append(required);}
        card.title=main?itemName(build.itemId):slotLabel(slot)+' · '+(host?itemName(host.itemId):'空槽');
        if(host?.affixes.length){const labels=el('span','gunsmith-card-affixes');for(const id of host.affixes){const label=el('span','workshop-affix-label',affixes[id]?.name||'词条');label.dataset.affixId=id;labels.append(label);}card.append(labels);}
        if(slot){dropTarget(card,slot);if(validation.errors.some(error=>pathKey(error.path)===pathKey(path)))card.classList.add('conflict');}
        wrapper.append(card);cards.push({card,path,parent:slot?.path,direction:slot?assemblyData.items[engine.nodeAt(build,slot.path).itemId].slots[slot.index].direction:null});
        const children=host?(byParent.get(pathKey(path))||[]):[],groups={top:[],bottom:[...extraBottom],left:[],right:[]};
        const bottom=children.filter(child=>assemblyData.items[host.itemId].slots[child.index].direction==='bottom');
        const spread=mask===data.enums.AccsTag.Reciver&&bottom.length>size[0]&&children.some(child=>[data.enums.AccsTag.Barral,data.enums.AccsTag.Muzzle].includes(child.accsMask));
        const hanging=spread?children.filter(child=>child.accsMask===data.enums.AccsTag.Hanging):[];
        const holder=spread?(children.find(child=>child.accsMask===data.enums.AccsTag.Barral)||children.find(child=>child.accsMask===data.enums.AccsTag.Muzzle)):null;
        for(const child of children){if(hanging.includes(child))continue;const direction=assemblyData.items[host.itemId].slots[child.index].direction||'bottom';groups[direction].push({slot:child,prefix:child===holder?hanging.map(slot=>({slot})):[]});}
        if([3,4,5].includes(groups.bottom.length)){const magazine=groups.bottom.findIndex(child=>child.slot.accsMask===data.enums.AccsTag.Magazine);if(magazine>=0){const [value]=groups.bottom.splice(magazine,1);groups.bottom.splice(groups.bottom.length===2?1:3,0,value);}}
        for(const direction of ['top','left','right','bottom'])if(groups[direction].length){const group=el('div','gunsmith-branch gunsmith-'+direction);for(const entry of groups[direction])group.append(branch(entry.slot.installed,[...entry.slot.path,entry.slot.index],entry.slot,entry.prefix));wrapper.append(group);}
        return wrapper;
      }
      tree.append(branch(build,[]));
      const tools=el('div','workshop-diagram-tools'),label=el('span','','槽位图'),minus=button('−',()=>resize(.8)),fit=button('全览',()=>{diagramView.zoom=null;measure(true);}),plus=button('＋',()=>resize(1.25));
      minus.setAttribute('aria-label','缩小槽位图');plus.setAttribute('aria-label','放大槽位图');tools.append(label,minus,fit,plus);
      function resize(factor){diagramView.zoom=Math.max(.1,Math.min(2,(diagramView.zoom||1)*factor));measure();}
      function measure(center=false){
        if(disposed||!tree.isConnected||!viewport.clientWidth||!viewport.clientHeight)return;
        const width=tree.offsetWidth,height=tree.offsetHeight,fit=Math.min(1,(viewport.clientWidth-20)/width,(viewport.clientHeight-20)/height),zoom=Math.max(.1,Math.min(2,diagramView.zoom??fit));
        diagramView.zoom=zoom;tree.style.transform=`scale(${zoom})`;stage.style.width=`${Math.max(viewport.clientWidth,width*zoom+20)}px`;stage.style.height=`${Math.max(viewport.clientHeight,height*zoom+20)}px`;
        label.textContent='槽位图 · '+Math.round(zoom*100)+'%';
        tree.style.left=`${Math.max(10,(viewport.clientWidth-width*zoom)/2)}px`;tree.style.top=`${Math.max(10,(viewport.clientHeight-height*zoom)/2)}px`;
        tree.querySelector('svg.gunsmith-links')?.remove();const links=svgNode('svg',{width,height,'aria-hidden':'true'});links.classList.add('gunsmith-links');const base=tree.getBoundingClientRect(),ratio=base.width/width,map=new Map(cards.map(value=>[pathKey(value.path),value.card]));
        for(const entry of cards){if(!entry.parent)continue;const parent=map.get(pathKey(entry.parent));if(!parent)continue;const p=parent.getBoundingClientRect(),c=entry.card.getBoundingClientRect();let from,to;
          if(entry.direction==='top'){from=[p.x+p.width/2,p.y];to=[c.x+c.width/2,c.y+c.height];}
          else if(entry.direction==='bottom'){from=[p.x+p.width/2,p.bottom];to=[c.x+c.width/2,c.y];}
          else if(entry.direction==='left'){from=[p.x,p.y+p.height/2];to=[c.right,c.y+c.height/2];}
          else{from=[p.right,p.y+p.height/2];to=[c.x,c.y+c.height/2];}
          from=[(from[0]-base.x)/ratio,(from[1]-base.y)/ratio];to=[(to[0]-base.x)/ratio,(to[1]-base.y)/ratio];const vertical=['top','bottom'].includes(entry.direction),mid=(from[vertical?1:0]+to[vertical?1:0])/2;
          links.append(svgNode('polyline',{points:vertical?`${from} ${from[0]},${mid} ${to[0]},${mid} ${to}`:`${from} ${mid},${from[1]} ${mid},${to[1]} ${to}`,fill:'none'}));
        }tree.prepend(links);
        viewport.scrollLeft=center?0:diagramView.left;viewport.scrollTop=center?0:diagramView.top;
      }
      diagramFrame=requestAnimationFrame(()=>{measure();diagramObserver=new ResizeObserver(()=>measure());diagramObserver.observe(viewport);});
      viewport.onscroll=()=>{diagramView.left=viewport.scrollLeft;diagramView.top=viewport.scrollTop;};
      return {viewport,tools};
    }
    function draw(resetView=false){
      const previousDiagram=workspace.querySelector('.workshop-diagram');if(previousDiagram){diagramView.left=previousDiagram.scrollLeft;diagramView.top=previousDiagram.scrollTop;}
      diagramObserver?.disconnect();diagramObserver=null;cancelAnimationFrame(diagramFrame);if(resetView)diagramView={zoom:null,left:0,top:0};
      inspectorRoot=null;workspace.replaceChildren();overview.replaceChildren();overview.hidden=!build;copyImage.disabled=downloadImage.disabled=compare.disabled=!build;downloadImage.onclick=()=>exportCurrent(false);save.disabled=!build||busy||plans.blocked;
      if(!build){workspace.classList.remove('is-melee');const empty=el('div','workshop-empty','选择主武器，开始装配。');empty.append(el('p','guide-note','步骤：1 选主武器 → 2 加配件 → 3 保存方案或加入对比'));workspace.append(empty);return;}
      const validation=validatePlan(build),result=engine.calculate(build),stats=engine.displayStats(build),isMelee=data.items[build.itemId].kind==='melee';
      try{liveReport=reportModel.capture({name:nameInput.value,build});overview.append(renderWorkshopReport(liveReport,{el,art,useCatalogEffects,displayCopy}));}catch(error){liveReport=null;overview.append(el('p','guide-note',error.message));}
      workspace.classList.toggle('is-melee',isMelee);save.disabled=save.disabled||!validation.valid;save.textContent=validation.complete?'保存方案':'保存未完成草稿';
      const available=visibleSlots();if(!paletteSlot||!available.some(slot=>slot.index===paletteSlot.index&&pathKey(slot.path)===pathKey(paletteSlot.path))){const first=available.find(slot=>slot.required&&!slot.installed)||available[0];paletteSlot=first?{path:first.path,index:first.index}:null;}
      const assembly=el('section','workshop-assembly'),title=el('div','workshop-section-head');title.append(el('h2','','装配台'),el('span','',validation.complete?'装配完整':'待补齐必需件'));assembly.append(title,previewGun());
      if(!isMelee){const diagram=drawTree(validation);assembly.append(diagram.tools,diagram.viewport);}else assembly.append(button('编辑主武器词条',()=>{selectedPath=[];selectedSlot=null;draw();},'workshop-core workshop-melee-edit'));
      if(validation.errors.length||validation.unknowns.length){const issues=el('ul','workshop-issues');for(const issue of [...validation.errors,...validation.unknowns])issues.append(el('li','',issue.message||issue));assembly.append(issues);}
      const panel=el('section','workshop-stats'),statsHeading=el('h2','','武器数据');statsHeading.append(el('small','',`${stats.bars.length} 项${isMelee?'':' · 区域内滚动查看'}`));panel.append(statsHeading);
      if(build.itemId==='reciver_CookieCrumbs_RedRevolver')panel.append(el('p','guide-note','历史参数 · 红左轮装备配置已停用，以下数值仅供查看旧方案。'));
      if(mode!=='current'){
        const ids=new Set(engine.slots(build).map(slot=>slot.installed?.itemId));
        for(const item of reviewedItems)if(ids.has(item.id)){
          const warning=el('p','guide-note','仅供回看 · 当前版本缺少装备参数。');
          warning.append(reviewLink(item));panel.append(warning);
        }
      }
      if(!isMelee){
        const installed=engine.slots(build).map(slot=>slot.installed).filter(Boolean),ammo=installed.filter(child=>data.items[child.itemId].typeMask===data.enums.EquipType.Bullet);
        panel.append(el('p','workshop-ammo','弹药 · '+(ammo.length?ammo.map(child=>itemName(child.itemId)).join('、'):'未装填')));
        const boxes=installed.filter(child=>data.items[child.itemId].slotData?.accsMask===data.enums.AccsTag.AmmoBox);
        // Historical reports preserve the separate belt capacity without inferring a loading limit.
        if(boxes.length){
          for(const box of boxes){const capacity=engine.directCapacity(box);panel.append(el('p','workshop-ammo','弹链箱容量 · '+(capacity.status==='known'?capacity.value:'—')));}
        }
        if((!boxes.length||data.meta.ammoBoxCapacity)&&result.assemblyCapacity?.status==='known')panel.append(el('p','workshop-ammo',`整枪弹容 · ${result.assemblyCapacity.value}`));
      }
      panel.append(el('p','guide-note','变化量对照：裸机基础参数（非完整配装）'));
      const bars=el('dl','native-stats');bars.tabIndex=0;bars.setAttribute('aria-label',isMelee?'武器属性':'武器属性，可在此区域滚动查看');for(const bar of stats.bars){if(bar.status==='known'&&Number.isFinite(bar.value)){const row=statRow({...bar,formatted:bar.value.toFixed(2)}),difference=liveReport?.stats.find(s=>s.key===bar.key)?.difference;if(difference)row.querySelector('dd')?.append(differenceLabel(difference,el,true));bars.append(row);}else{const row=el('div','workshop-stat-unknown');row.append(el('dt','',bar.label||'属性'),el('dd','','—'));bars.append(row);}}panel.append(bars);
      const attacks=window.Wiki.itemEffects(getItem(build.itemId),true);
      if(attacks)panel.append(attacks);
      const conditions=liveReport?additionalEffects(liveReport):result.conditionalEffects;
      if(conditions?.length){const effects=el('details','workshop-conditions');effects.append(el('summary','',`触发与其他效果 · ${conditions.length}`));const list=el('div');for(const effect of conditions)list.append(el('p','',effect.text||effect.description||effect));effects.append(list);panel.append(effects);}
      const inspector=el('aside','workshop-inspector');inspector.append(panel);workspace.append(assembly,inspector);inspectorRoot=isMelee?null:inspector;
      const editNode=selectedSlot===null?node():node()?.children.find(child=>child.slotIndex===selectedSlot)?.node,editPath=selectedSlot===null?selectedPath:[...selectedPath,selectedSlot];
      if(editNode)drawAffixes(editNode,editPath);else{const empty=el('section','workshop-affixes');empty.append(el('h2','','部件设置'),el('p','guide-note','装入部件后，可设置其腐化词条。'));(inspectorRoot||workspace).append(empty);}
      if(!isMelee){drawParts();workspace.append(inspector);}
    }

    function currentAffixCandidates(host){
      const details=el('details','loot-pool workshop-current-affixes'),content=el('div');
      details.append(el('summary','','查当前词条候选'),content);
      let loading=false,loaded=false;
      async function load(){
        if(loading||loaded)return;
        loading=true;content.replaceChildren(el('p','guide-note','正在读取当前词条候选…'));
        try{
          const current=await window.Corruption.load();
          if(!active()||!content.isConnected)return;
          const binding=current.itemApplicability[host.itemId];
          content.replaceChildren(el('p','guide-note',current.meta.latestReview.gameVersion + ' 装备池候选。新生成受抽取组限制，触发条件见词条详情。旧版试装使用独立规则。'));
          if(binding?.status==='missing-equip'&&getItem(host.itemId)?.equipmentReview){
            content.append(reviewLink(getItem(host.itemId)));
          }else if(!binding||!['bound','no-pool','not-equipment'].includes(binding.status)){
            content.append(el('p','guide-note','此部件的当前候选尚未核实。'));
          }else{
            const list=el('ul','guide-lines workshop-current-affix-list');
            for(const id of binding.affixIds||[]){
              const affix=current.affixes.find(value=>value.id===id);
              if(!affix)continue;
              const row=el('li'),link=el('a','inline-link',affix.name);
              link.href='#affix/'+encodeURIComponent(id);row.dataset.affixId=id;row.append(link);
              if(!data.items[host.itemId].affixIds.includes(id))row.append(el('span','guide-note',' · 旧版工坊未收录'));
              if(affix.description)row.append(el('p','',affix.description));
              const exclusion=affix.activationExclusions?.[host.itemId];
              if(exclusion)row.append(el('p','guide-note',exclusion));
              list.append(row);
            }
            content.append(list.childElementCount?list:el('p','guide-note','当前配置未绑定可抽取的腐化词条。'));
            const currentIds = new Set(binding.affixIds);
            const legacyOnly = data.items[host.itemId].affixIds.filter(id => !currentIds.has(id));
            if (legacyOnly.length) content.append(el('p','guide-note','仅旧版试装可选：'+legacyOnly.map(id => affixes[id].name).join('、')));
          }
          loaded=true;
        }catch{
          if(active()&&content.isConnected){
            content.replaceChildren(el('p','guide-note','当前词条候选暂时无法读取。'));
            content.append(button('重试读取当前候选',load));
          }
        }finally{loading=false;}
      }
      details.addEventListener('toggle',()=>{if(details.open)load();});
      return details;
    }
    function drawAffixes(host,path){
      const editor=el('section','workshop-affixes'), item=data.items[host.itemId];
      const head=el('div','workshop-section-head');head.append(el('h2','',itemName(host.itemId)),el('span','',item.affixIds.length?(legacy?'旧版试装 · 腐化词条':'现行试装 · 腐化词条'):'部件设置'));editor.append(head);
      editor.append(itemProperties(host.itemId));
      if(item.typeMask===data.enums.EquipType.Bullet&&path.length){
        const capacity=engine.directCapacity(engine.nodeAt(build,path.slice(0,-1)));
        const label=el('label','workshop-ammo-count','装填数量'),count=el('input');count.type='number';count.min='1';count.step='1';count.value=host.ammoCount??1;count.setAttribute('aria-label','装填数量');
        if(capacity.status==='known')count.max=String(capacity.value);
        count.onchange=()=>{if(!count.checkValidity()){count.reportValidity();return;}mutate(next=>{engine.nodeAt(next,path).ammoCount=Number(count.value);});};
        label.append(count,el('span','guide-note',capacity.status==='known'?`当前部件上限 ${capacity.value}`:'弹容 —'));editor.append(label);
      }
      const list=el('ol','workshop-affix-list');
      host.affixes.forEach((id,index)=>{
        const affix=affixes[id],row=el('li'),copy=el('div');copy.append(el('strong','',affix?.name||'词条'),el('p','',displayCopy[id]||affix?.description||''));
        const exclusion=affix?.activationExclusions?.[host.itemId];
        if(exclusion)copy.append(el('p','guide-note',exclusion));
        const actions=el('div','workshop-affix-actions');
        const up=button('↑',()=>mutate(next=>{const values=engine.nodeAt(next,path).affixes;[values[index-1],values[index]]=[values[index],values[index-1]];},'affix-select-'+pathKey(path)));up.disabled=index===0;up.setAttribute('aria-label','上移第'+(index+1)+'个词条');
        const remove=button('移除',()=>mutate(next=>engine.nodeAt(next,path).affixes.splice(index,1),'affix-select-'+pathKey(path),path));remove.setAttribute('aria-label','移除第'+(index+1)+'个词条');actions.append(up,remove);row.append(copy,actions);list.append(row);
      });editor.append(list);
      if(item.initialConflicts?.some(group=>group.filter(id=>host.affixes.includes(id)).length>1))editor.append(el('p','guide-note','同组词条不会在一次生成时同时抽中。单槽重洗后的并存情况待实测。'));
      if(item.affixIds.length){
      if(legacy)editor.append(el('p','guide-note','旧版试装的候选与数值基于 EA Build '+data.meta.buildId+(data.meta.partialUpdate?'，部件含 Build '+data.meta.partialUpdate.buildId+' 局部补充。':'。')));
      const options=el('select');options.dataset.focus='affix-select-'+pathKey(path);options.setAttribute('aria-label','选择适用腐化词条');options.append(el('option','',legacy?'旧版试装 · 选择适用词条':'选择现行词条'));
      for(const id of item.affixIds){const option=el('option','',affixes[id].name);option.value=id;options.append(option);}options.firstChild.value='';
      const add=button('增加词条',()=>{if(options.value)mutate(next=>engine.nodeAt(next,path).affixes.push(options.value),'affix-select-'+pathKey(path));});
      add.disabled=!item.affixIds.length||host.affixes.length>=item.affixLimit;
      const tools=el('div','workshop-affix-tools');tools.append(options,add,el('span','guide-note',`${host.affixes.length} / ${item.affixLimit} 个词条`));editor.append(tools);
      }
      if(legacy)editor.append(currentAffixCandidates(host));
      if(path.length){const parentPath=path.slice(0,-1), index=path.at(-1);editor.append(button('卸下此部件及其下属部件',()=>{selectedPath=[];selectedSlot=null;mutate(next=>{const parent=engine.nodeAt(next,parentPath);parent.children=parent.children.filter(child=>child.slotIndex!==index);},'main');},'workshop-remove'));}
      (inspectorRoot||workspace).append(editor);
    }
    function drawParts(){
      const parts=el('section','workshop-parts');parts.append(el('h2','','配件库'));
      if(!paletteSlot){workspace.append(parts);return;}
      const parent=engine.nodeAt(build,paletteSlot.path),slot=visibleSlots().find(slot=>pathKey(slot.path)===pathKey(paletteSlot.path)&&slot.index===paletteSlot.index);
      if(!parent||!slot){paletteSlot=null;return;}
      const context=el('p','workshop-parts-context');context.append(el('strong','',slotLabel(slot)),el('span','',slot.installed?'已装：'+itemName(slot.installed.itemId):'待装配'));parts.append(context);
      const search=el('input');search.type='search';search.placeholder='搜索当前槽位的兼容配件';search.setAttribute('aria-label',search.placeholder);search.value=partQuery;
      const count=el('p','guide-note'),grid=el('div','workshop-part-grid');
      count.setAttribute('role','status');grid.tabIndex=0;grid.setAttribute('aria-label',slotLabel(slot)+'的兼容配件，可滚动查看');
      function drawCandidates(){
        grid.replaceChildren();const candidates=engine.candidates(build,paletteSlot.path,paletteSlot.index,{includeAffixPresets:true}).filter(candidate=>itemName(candidate.itemId).toLocaleLowerCase().includes(partQuery.trim().toLocaleLowerCase()));
        count.textContent=`${slot.label||'配件槽'} · ${candidates.length} 件兼容部件`;
        for(const candidate of candidates){const item=getItem(candidate.itemId),preset=candidate.affixes||[],card=button('',()=>equip(candidate.itemId,preset),'workshop-part');card.draggable=true;card.dataset.itemId=candidate.itemId;card.dataset.presetAffixes=JSON.stringify(preset);
          card.append(art(item?.icon,'workshop-part-art'),el('span','workshop-part-name',itemName(candidate.itemId)));
          if(preset.length)card.append(el('span','workshop-preset','预设：'+preset.map(id=>affixes[id].name).join('、')+` · ${preset.length}/${data.items[candidate.itemId].affixLimit}`));
          card.title=itemName(candidate.itemId)+(preset.length?' · 预设：'+preset.map(id=>affixes[id].name).join('、'):'')+(slot.installed?' · 更换（含下属部件）':' · 点击或拖动装配');card.setAttribute('aria-label',card.title);
          card.querySelectorAll('img').forEach(image=>{image.draggable=false;});
          const installed=slot.installed?.itemId===candidate.itemId&&JSON.stringify(slot.installed.affixes||[])===JSON.stringify(preset);card.setAttribute('aria-pressed',String(installed));
          if(installed)card.append(el('span','workshop-part-state','已装配'));
          card.addEventListener('dragstart',event=>{event.dataTransfer.setData('application/x-nsp-workshop',JSON.stringify({itemId:candidate.itemId,affixes:preset,rulesIdentity:rulesIdentity}));event.dataTransfer.effectAllowed='copy';});const entry=el('div','workshop-part-entry');entry.classList.toggle('is-equipped',installed);entry.append(card,itemProperties(candidate.itemId));grid.append(entry);
        }
        if(!candidates.length){
          const query=partQuery.trim().toLocaleLowerCase();
          const matches=mode==='current'&&query?reviewedItems.filter(item=>item.name.toLocaleLowerCase().includes(query)):[];
          if(matches.length)grid.append(...matches.map(reviewLink));
          else grid.append(el('p','guide-note','没有兼容配件，可检查主件口径及词条。'));
        }
      }
      const tabs=el('div','workshop-slot-tabs');tabs.setAttribute('aria-label','选择装配槽位');for(const target of visibleSlots()){const tab=button(slotLabel(target),event=>chooseSlot(target,event));tab.setAttribute('aria-pressed',String(pathKey(target.path)===pathKey(paletteSlot.path)&&target.index===paletteSlot.index));tab.title=itemName(engine.nodeAt(build,target.path).itemId)+' · '+slotLabel(target);tabs.append(tab);}
      search.oninput=()=>{partQuery=search.value;drawCandidates();};const tools=el('div','workshop-parts-tools');tools.append(search,count);parts.append(tabs,tools,grid);workspace.append(parts);drawCandidates();
    }
    async function saveCurrent(){
      if(!build||busy||plans.blocked)return;
      const validation=validatePlan(build);if(!validation.valid){status.textContent='请先处理装配冲突，再保存方案。';return;}
      const name=nameInput.value.trim()||itemName(build.itemId);
      const record={id:crypto.randomUUID(),name,rulesIdentity:rulesIdentity,savedAt:Date.now(),build:structuredClone(build)};
      busy=true;save.disabled=true;
      try{plans=await savePlans(storage,plans,[...plans.records,record]);if(active()){status.textContent=plans.message||'已保存到当前浏览器。';drawRecords();}}
      catch{if(active())status.textContent='本次未能保存，原记录已保留。';}
      finally{busy=false;if(active()){drawRecords();draw();}}
    }
    async function deletePlan(record){
      if(busy||plans.blocked||!confirm(`删除本地方案“${record.name}”？删除后无法恢复。`))return;
      busy=true;save.disabled=true;drawRecords();
      try{plans=await savePlans(storage,plans,plans.records.filter(value=>value.id!==record.id));if(active())status.textContent=plans.message||'已删除本地方案；当前试装保留。';}
      catch{if(active())status.textContent='本次未能删除，原记录已保留。';}
      finally{busy=false;if(active()){drawRecords();draw();records.querySelector('summary').focus();}}
    }
    function drawRecords(){
      const editionRecords=plans.records.filter(record=>supportsIdentity(record.rulesIdentity)||compatiblePlan(record));
      recordList.replaceChildren();records.querySelector('summary').textContent=`本地方案 · ${editionRecords.length}`;
      if(!editionRecords.length)recordList.append(el('p','guide-note','保存的方案保留在当前浏览器。'));
      if(mode==='current'){
        if(plans.records.some(record=>record.rulesIdentity===oldRules.ammoBoxReview.rulesIdentity)){
          const link=el('a','inline-link','查看配件核对前的原始方案');
          link.href='#workshop/beforeparts';recordList.append(link);
        }
        const oldCapacity=plans.records.filter(record=>record.rulesIdentity===oldRules.equipmentReview?.rulesIdentity);
        if(oldCapacity.length){
          const a=el('a','inline-link','查看弹链箱修正前的原始结果（'+oldCapacity.length+'）');
          a.href='#workshop/beforeammobox';
          recordList.append(a);
        }
        const archived=plans.records.filter(record=>record.rulesIdentity===oldRules.equipmentReview?.previousIdentity&&!compatiblePlan(record));
        if(archived.length){
          const a=el('a','inline-link','查看红左轮旧方案（'+archived.length+'）');
          a.href='#workshop/beforerevolver';
          recordList.append(a);
        }
        const winterPlans=plans.records.filter(record=>record.rulesIdentity===oldRules.winterEquipment?.rulesIdentity);
        if(winterPlans.length){
          const link=el('a','inline-link','查看弹容修正前保存的方案（'+winterPlans.length+'）');
          link.href='#workshop/beforeaudit';
          recordList.append(link);
        }
        const older=plans.records.filter(record=>record.rulesIdentity===oldRules.winterEquipment?.priorRulesIdentity);
        if(older.length){
          const historyLink=el('a','inline-link','查看 0.7.2-4 保存的方案（'+older.length+'）');
          historyLink.href='#workshop/beforewinter';
          recordList.append(historyLink);
        }
      }
      for(const record of [...editionRecords].reverse()){
        const row=el('div','workshop-record'),name=el('strong');name.textContent=record.name;
        const load=button('载入',()=>{
          const validation=validatePlan(record.build);
          if(!validation.valid){status.textContent='此记录需要核对：'+[...validation.errors,...validation.unknowns].map(error=>error.message||error).join('；')+'。原记录已保留。';return;}
          if(build)drafts.set(build.itemId,build);build=structuredClone(record.build);currentId=build.itemId;drafts.set(currentId,build);weaponSelect.value=currentId;nameInput.value=record.name;selectedPath=[];selectedSlot=null;paletteSlot=null;partQuery='';records.open=false;
          status.textContent=record.rulesIdentity===rulesIdentity?'已载入，并按当前规则重新检查。':'原记录来自其他规则版本，已按当前规则重新检查；原记录保留。';draw();
        });
        const remove=button('删除',()=>deletePlan(record));remove.setAttribute('aria-label','删除本地方案“'+record.name+'”');remove.disabled=busy||plans.blocked;
        const compareRecord=button('加入对比',()=>addComparison({schemaVersion:1,name:record.name,rulesIdentity:record.rulesIdentity,basis:data.meta.basis,build:record.build}));
        row.append(name,el('small','',new Date(record.savedAt).toLocaleDateString('zh-CN')),load,compareRecord,remove);recordList.append(row);
      }
    }
  }
}
