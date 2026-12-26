export const storageKey = 'nsp-weapon-workshop-v1';

const f32 = Math.fround;
export function evaluateModifiers(base, mods = [], ceil = false, combined = false) {
  let value = f32(base), min = -3.4028234663852886e38, max = 3.4028234663852886e38, global = 0;
  for (const mod of mods) {
    if (mod.enabled === false) continue;
    const amount = f32(mod.value);
    switch (mod.action) {
      case 'Expand': value = evaluateModifiers(value, mod.source.mods, !!mod.source.ceil, combined); if (ceil) value = Math.ceil(value); break;
      case 'Set': value = amount; break;
      case 'Add': value = f32(value + amount); break;
      case 'Mul':
        if (combined) global = f32(global + amount);
        else value = f32(value + f32(Math.abs(value) * amount));
        break;
      case 'Min': min = amount; break;
      case 'Max': max = amount; break;
      case 'GlobalMul': global = f32(global + amount); break;
      default: throw Error('未知原生修正类型');
    }
  }
  value = f32(value + f32(Math.abs(value) * (combined ? Math.max(-1, global) : global)));
  if (min > max) return NaN;
  value = Math.min(max, Math.max(min, value));
  return ceil ? Math.ceil(value) : value;
}

export function currentWorkshopRules(legacy, corruption, {historical=false,beforeWinter=false,beforeAudit=false,beforeRevolver=false,beforeAmmoBox=false,beforeParts=false}={}) {
  const projection=corruption.workshopProjection, review=corruption.meta.latestReview;
  if(projection?.schemaVersion!==1||projection.buildId!==corruption.meta.buildId||projection?.baseRulesIdentity!==legacy.meta.rulesIdentity||
    !/^[a-f0-9]{64}$/.test(projection?.rulesIdentity||''))throw Error('现行工坊资料版本不一致');
  const base=historical?null:projection.baseEquipment;
  if(base&&(base.schemaVersion!==1||base.buildId!==projection.buildId||base.priorRulesIdentity!==projection.rulesIdentity||
    !/^[a-f0-9]{64}$/.test(base.rulesIdentity||'')))throw Error('现行工坊部件资料版本不一致');
  const winter=!beforeWinter&&base&&legacy.winterEquipment?.priorRulesIdentity===base.rulesIdentity?legacy.winterEquipment:null;
  const audit=winter && !beforeAudit && legacy.affixAudit;
  if(audit && (audit.previousIdentity!==winter.rulesIdentity || !/^[a-f0-9]{64}$/.test(audit.rulesIdentity)))throw Error("工坊词条版本不一致");
  const records=new Map(corruption.affixes.map(record=>[record.id,record]));
  const affixes=Object.fromEntries(Object.entries(projection.affixes).map(([id,affix])=>{
    const record=records.get(id);
    if(!record||record.archived)throw Error('现行工坊词条定义缺失');
    return [id,{...affix,id,name:record.name,description:audit ? record.description : record.snapshotDescription || record.description,activationExclusions:record.activationExclusions}];
  }));
  const items=Object.fromEntries(Object.keys(legacy.items).concat(winter?.mainWeaponIds||[]).map(id=>{
    const item=legacy.items[id];
    const binding=corruption.itemApplicability[id];
    if(!binding||binding.affixIds.some(key=>!Object.hasOwn(affixes,key)))throw Error('现行工坊部件词条缺失');
    return [id,{...item,...base?.items[id],...winter?.items[id],affixIds:binding.affixIds,initialConflicts:binding.groupIds.flatMap(group=>winter?.poolConflicts[group]||projection.poolConflicts[group]||[])}];
  }));
  const rules={...legacy,items,affixes,nativeLogics:{...legacy.nativeLogics,...base?.nativeLogics},meta:{...legacy.meta,buildId:projection.buildId,rulesIdentity:base?.rulesIdentity||projection.rulesIdentity,
    assemblySha256:corruption.meta.assemblySha256,bundleSha256:corruption.meta.bundleSha256,configTableSha256:corruption.meta.configTableSha256,
    combinedModifiers:true,partialUpdate:base?{buildId:base.buildId,scope:base.scope || (base.affixLimitOnly?'已核对现行词条上限。装备基础与接口沿用既有资料。':'装备基础参数、原生动作、固有效果、接口与腐化规则已静态复核。原生贴图沿用既有资料。')}:{buildId:legacy.meta.partialUpdate.buildId,scope:'基础装备参数与槽位沿用既有核对版本，腐化候选、常驻词条参数及属性合并按现行规则'},
    latestReview:{...review,notice:`当前试装使用 ${beforeWinter ? '0.7.2-4' : review.gameVersion}（Build ${projection.buildId}）的腐化候选、词条参数和常驻属性合并规则。${base?(base.notice || (base.affixLimitOnly?'已核对词条数量上限。':'已复核装备基础参数、固有效果与接口。')):'装备基础与接口沿用既有资料。'}触发型效果单独列出。`}}};
  if(!winter)return rules;
  if(!/^[a-f0-9]{64}$/.test(winter.rulesIdentity)||!winter.buildId)throw Error('工坊更新资料不完整');
  rules.mainWeaponIds=[...legacy.mainWeaponIds,...winter.mainWeaponIds];
  const {buildId,rulesIdentity,assemblySha256,bundleSha256,configTableSha256,scope}=winter;
  rules.meta={...rules.meta,buildId,rulesIdentity,assemblySha256,bundleSha256,configTableSha256,partialUpdate:{buildId,scope},
    latestReview:{...legacy.meta.latestReview,status:'current-static-review',notice:'0.7.3 冬季礼物 · 可试装三款拐杖糖和尚方宝剑。沃尔夫 T1A1、T1A1C 改为战斗步枪，红星老兵 LM 改为机枪。旧方案请切到保存时的版本查看。'+scope}};
  if(audit){
    rules.nativeLogics={...rules.nativeLogics,...audit.nativeLogics};
    for(const [id,logics] of Object.entries(audit.bindings)) rules.items[id].initialNativeLogics=logics;
    for(const [id,corp] of Object.entries(audit.manufacturers)) rules.items[id].manufacturer=corp;
    const veteran=rules.items.reciver_RSM_veteran;
    veteran.params={...veteran.params,moveSpeed:f32(-0.3)};
    rules.meta.auditedAffixes=true;
    rules.meta.rulesIdentity=audit.rulesIdentity;
    rules.meta.latestReview.notice='已核对 119 个武器词条。弹容先加固定值，再合并百分比，最后向上取整。战斗触发效果单独列出，按满腐化进度、效果倍率 1 说明。';
    const review=legacy.equipmentReview;
    if(review && !beforeRevolver){
      if(review.previousIdentity!==audit.rulesIdentity || !/^[a-f0-9]{64}$/.test(review.rulesIdentity)) throw Error('工坊装备核对版本不一致');
      rules.mainWeaponIds=rules.mainWeaponIds.filter(id=>!review.disabled.includes(id));
      for(const id of review.disabled) delete rules.items[id];
      rules.meta.rulesIdentity=review.rulesIdentity;
      const capacity=legacy.ammoBoxReview;
      if(capacity && !beforeAmmoBox){
        const {buildId,rulesIdentity,assemblySha256,bundleSha256,configTableSha256,scope}=capacity;
        if(capacity.previousIdentity!==review.rulesIdentity || !/^[a-f0-9]{64}$/.test(rulesIdentity)) throw Error('工坊弹链箱版本不一致');
        rules.items.magazine_24_SVG_pistol.name='萨维奇 24发手枪扩容弹匣';
        rules.items.magazine_65_WOLF_Standard.name='沃尔夫 65发手枪弹鼓';
        rules.meta={...rules.meta,buildId,rulesIdentity,assemblySha256,bundleSha256,configTableSha256,ammoBoxCapacity:true,partialUpdate:{buildId,scope},
          latestReview:{...rules.meta.latestReview,gameVersion:'0.7.3-4',installedBuildId:buildId,comparisonBuildId:review.buildId||winter.buildId,assemblySha256,updatedAt:'2026-12-26',announcementUrl:'https://store.steampowered.com/news/app/3299050/view/430820323235989693?l=schinese',notice:'0.7.3-4 · '+scope+' 触发效果未作实战模拟。'}};
        const parts=legacy.partsReview;
        if(parts&&!beforeParts){
          if(parts.previousIdentity!==rulesIdentity||parts.buildId!==buildId||!/^[a-f0-9]{64}$/.test(parts.rulesIdentity))throw Error('工坊配件版本不一致');
          for(const id of parts.disabled){
            if(rules.items[id]?.equipId!=='fist')throw Error('配件配置已变化，请重新核对');
            rules.items[id]={...rules.items[id],selectable:false,missingEquipment:true};
          }
          rules.meta={...rules.meta,rulesIdentity:parts.rulesIdentity,partsReview:true,partialUpdate:{buildId,scope:parts.scope},
            latestReview:{...rules.meta.latestReview,notice:'0.7.3-4 · '+parts.scope+' 触发效果未作实战模拟。'}};
        }else if(beforeParts)rules.meta.latestReview.notice='历史试装 · 配件核对前。燃烧弹、红包和钢筋长刀缺少装备参数，旧装配结果仅供回看。';
      }else if(beforeAmmoBox)rules.meta.latestReview.notice='历史试装 · 保留弹链箱修正前的计算结果。查看现行弹容请切到现行试装。';
    }
  } else if(beforeAudit) rules.meta.latestReview.notice='0.7.3 历史试装，保留弹容修正前的结果和说明。';
  return rules;
}

export function resolveWorkshopRules(legacy, corruption, previous, identity) {
  if (identity === legacy.meta.rulesIdentity) return legacy;
  const projection = corruption.workshopProjection;
  const active = projection.baseEquipment?.rulesIdentity ?? projection.rulesIdentity;
  if (legacy.winterEquipment?.priorRulesIdentity === active) {
    if (identity === legacy.winterEquipment.rulesIdentity) return currentWorkshopRules(legacy, corruption,{beforeAudit:true});
    if (legacy.affixAudit && identity === legacy.affixAudit.rulesIdentity) return currentWorkshopRules(legacy, corruption,{beforeRevolver:true});
    if (legacy.equipmentReview && identity === legacy.equipmentReview.rulesIdentity) return currentWorkshopRules(legacy, corruption,{beforeAmmoBox:true});
    if (legacy.ammoBoxReview && identity === legacy.ammoBoxReview.rulesIdentity) return currentWorkshopRules(legacy, corruption,{beforeParts:true});
    if (legacy.partsReview && identity === legacy.partsReview.rulesIdentity) return currentWorkshopRules(legacy, corruption);
  }
  if (identity === active) return currentWorkshopRules(legacy, corruption,{beforeWinter:true});
  const frozen = previous.workshopProjection;
  if (identity === frozen.baseEquipment?.rulesIdentity) return currentWorkshopRules(legacy, previous);
  if (identity === frozen.rulesIdentity) return currentWorkshopRules(legacy, previous, {historical:true});
  return null;
}

export function tagMatch(left, right) {
  if (!left?.length || !right?.length) return true;
  const pair = (a,b) => a === b || (typeof a === 'string' && typeof b === 'string' && (a.includes('|') || b.includes('|')) &&
    a.split('|').map(x=>x.trim()).filter(Boolean).some(x=>b.split('|').map(y=>y.trim()).filter(Boolean).includes(x)));
  let count = 0;
  for (const a of left) for (const b of right) if (pair(a,b)) count++;
  return count === Math.min(left.length, right.length);
}

function checkRecords(records) {
  if (!Array.isArray(records)) throw Error();
  const ids = new Set();
  for (const record of records) {
    if (!record || typeof record.id !== 'string' || !record.id || ids.has(record.id) ||
        typeof record.name !== 'string' || !record.name.trim() || record.name.length > 80 ||
        typeof record.rulesIdentity !== 'string' || !record.rulesIdentity ||
        !Number.isSafeInteger(record.savedAt) || !record.build || typeof record.build !== 'object' || Array.isArray(record.build)) throw Error();
    ids.add(record.id);
  }
}

// Keep the exact stored bytes until a validated replacement is written successfully.
export function readPlans(storage) {
  let raw;
  try { raw = storage.getItem(storageKey); }
  catch { return {raw:null, records:[], blocked:true, message:'浏览器无法读取装配记录，本次可继续试装。'}; }
  if (raw === null) return {raw, records:[], blocked:false};
  try {
    const data = JSON.parse(raw);
    if (data.schemaVersion !== 1) throw Error();
    checkRecords(data.records);
    return {raw, records:data.records, blocked:false};
  } catch { return {raw, records:[], blocked:true, message:'装配记录格式暂不支持，原记录已保留；本次可继续试装。'}; }
}

export function writePlans(storage, previous, records) {
  if (previous.blocked) return {...previous, message:previous.message};
  let raw;
  try { checkRecords(records); raw = JSON.stringify({schemaVersion:1, records}); }
  catch { return {...previous, message:'装配记录未通过检查，原记录已保留。'}; }
  try {
    if (storage.getItem(storageKey) !== previous.raw) return {...previous, blocked:true, message:'其他页面已修改装配记录，请重新进入工坊后保存。'};
    storage.setItem(storageKey, raw);
    return {raw, records, blocked:false};
  } catch { return {...previous, message:'浏览器未能保存，原装配记录已保留。'}; }
}

export async function savePlans(storage, previous, records, locks = globalThis.navigator?.locks) {
  if (!locks) return {...previous, message:'当前浏览器不支持安全保存装配记录，本次可继续试装。'};
  return locks.request(storageKey, {mode:'exclusive'}, () => writePlans(storage, previous, records));
}
