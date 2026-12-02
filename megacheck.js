/* 每轮限建、设施倍率、蓝图、工程标记与 v4 存档：node megacheck.js */
const assert=require('node:assert/strict');
const create=require('./tests/harness.cjs');
let passed=0;
function test(name,fn){fn();passed++;console.log('✓ '+name);}
function allTech(G){G.S.data.tech=Object.fromEntries(G.CFG.TECH.map(t=>[t.id,true]));G.S.data.vision=6;G.Econ.recalc();}
const key='stargazer_epoch_save_v4';
test('六种巨构每轮各一座，全部乘区为 ×70，科技和工程依赖无环',()=>{
  const {G}=create(),C=G.CFG,done=new Set(),visiting=new Set();
  const visit=m=>{assert.ok(!visiting.has(m.id));if(done.has(m.id))return;visiting.add(m.id);
    if(m.req){const prev=C.MEGAS.find(x=>x.id===m.req);assert.ok(prev);visit(prev);}
    assert.equal(m.max,1);assert.ok(m.cost>0);assert.ok(C.TECH.some(t=>t.id===m.tech));assert.ok(m.mult>1 && m.mult<=2.5);
    visiting.delete(m.id);done.add(m.id);};
  C.MEGAS.forEach(visit);assert.equal(C.MEGAS.reduce((a,m)=>a*m.mult,1),70);
});
test('科技、前置和余额不足时不扣钱，不增加工程、标记或事件',()=>{
  const {G}=create(),S=G.S.data,E=G.Econ,[ring,sphere]=G.CFG.MEGAS;let events=0;
  G.Bus.on('megaBuilt',()=>events++);S.dust=1e12;
  assert.equal(E.buyMega(ring),false);assert.ok(E.megaRequirements(ring).includes('巨构工程'));
  S.tech.r7=true;assert.equal(E.buyMega(sphere),false);assert.ok(E.megaRequirements(sphere).includes('戴森环'));
  S.dust=ring.cost-1;assert.equal(E.buyMega(ring),false);assert.equal(S.dust,ring.cost-1);
  assert.equal(S.stats.megasBuilt,0);assert.equal(S.anchors.length,0);assert.equal(events,0);
});
test('一次建成仅扣固定价格，重复点击无副作用，事件给出实际前后收入',()=>{
  const {G}=create(),S=G.S.data,E=G.Econ,m=G.CFG.MEGAS[0];let payload,events=0;
  S.tech.r7=true;S.dust=m.cost;S.buildings.b1=10;E.recalc();const before=E.d.dustPerSec;
  G.Bus.on('megaBuilt',e=>{payload=e;events++;});assert.ok(E.buyMega(m));
  assert.equal(S.dust,0);assert.equal(S.megas.m1,1);assert.equal(E.d.dustPerSec,before*m.mult);
  assert.equal(payload.before,before);assert.equal(payload.after,E.d.dustPerSec);assert.equal(events,1);
  const state=JSON.stringify(S);assert.equal(E.buyMega(m),false);assert.equal(JSON.stringify(S),state);assert.equal(events,1);
});
test('工程只强化设施；无百分比点击升级时，点击基础量和价值不变',()=>{
  const {G}=create(),S=G.S.data,E=G.Econ;allTech(G);S.dust=1e15;S.buildings.b5=2;E.recalc();
  const before=E.d.dustPerSec,click=E.d.clickStars,value=E.d.valueMult,observed=S.observed,prod=S.prodTotal;
  for(const m of G.CFG.MEGAS)assert.ok(E.buyMega(m));
  assert.ok(Math.abs(E.d.dustPerSec/before-70)<1e-8);assert.equal(E.d.clickStars,click);assert.equal(E.d.valueMult,value);
  assert.equal(S.observed,observed);assert.equal(S.prodTotal,prod);assert.equal(S.stats.megasBuilt,6);
});
test('百分比点击升级从实际设施产出得到增益，不另乘一层巨构倍率',()=>{
  const {G}=create(),S=G.S.data,E=G.Econ;S.tech.r7=true;S.buildings.b4=10;S.upgrades.c4=true;S.dust=1e8;E.recalc();
  const before=E.d.dps,base=E.d.clickMul;assert.ok(E.buyMega(G.CFG.MEGAS[0]));
  assert.equal(E.d.dps,before*2);assert.equal(E.d.clickStars,base+.01*before*2);
});
test('普通跃迁清除全部工程和标记，下一轮可以重新购买',()=>{
  const {G}=create(),S=G.S.data,E=G.Econ;allTech(G);S.dust=1e15;
  for(const m of G.CFG.MEGAS)E.buyMega(m);S.prodTotal=G.CFG.PRESTIGE_K;assert.ok(E.doPrestige(null));
  assert.equal(Object.values(S.megas).reduce((a,n)=>a+n,0),0);assert.equal(S.anchors.length,0);assert.equal(E.megaMult(),1);
  S.dust=G.CFG.MEGAS[0].cost;assert.ok(E.buyMega(G.CFG.MEGAS[0]));assert.equal(S.anchors.length,1);
});
test('蓝图下次跃迁赠送戴森环并占名额；读档和再次跃迁不重复叠加',()=>{
  const {G}=create();let S=G.S.data;const E=G.Econ;S.cores=110;S.coresTotal=110;
  assert.ok(E.buyCore('u8'));assert.equal(S.megas.m1,0,'本轮不回溯赠送');
  S.prodTotal=G.CFG.PRESTIGE_K*111*111;assert.ok(E.doPrestige(null));
  assert.equal(S.megas.m1,1);assert.equal(S.anchors.length,1);assert.equal(S.anchors[0].gift,true);assert.equal(E.megaMult(),2);
  S.tech.r7=true;S.dust=1e10;assert.equal(E.buyMega(G.CFG.MEGAS[0]),false);
  const count=S.stats.megasBuilt;G.S.save();G.S.init();S=G.S.data;E.recalc();
  assert.equal(S.anchors.length,1);assert.equal(E.megaMult(),2);assert.equal(S.stats.megasBuilt,count);
  S.prodTotal=G.CFG.PRESTIGE_K*112*112;assert.ok(E.doPrestige(null));
  assert.equal(S.megas.m1,1);assert.equal(S.anchors.length,1);assert.equal(E.megaMult(),2);assert.equal(S.stats.megasBuilt,count+1);
});
test('标记保存所属星系，归档后仍保留原坐标，读档不重定位',()=>{
  const {G}=create(),S=G.S.data,E=G.Econ;S.tech.r7=true;S.dust=1e8;E.buyMega(G.CFG.MEGAS[0]);
  const anchor=JSON.stringify(S.anchors[0]);assert.equal(S.anchors[0].galaxy,1);
  G.Sky.addGalaxyOwn(G.CFG.GALAXY_STARS);G.Universe.archiveGalaxy();G.World.clear();
  assert.equal(S.galaxy,2);G.S.save();G.S.init();assert.equal(JSON.stringify(G.S.data.anchors[0]),anchor);
});
test('三种工程成就可按新限建规则完成，戴森环不再要求三座',()=>{
  const {G}=create(),S=G.S.data;allTech(G);S.dust=1e15;
  const a=G.CFG.ACHIEVEMENTS.find(x=>x.id==='a10');assert.equal(a.cond(S),false);
  for(const m of G.CFG.MEGAS.slice(0,3))G.Econ.buyMega(m);assert.equal(a.cond(S),true);
});
test('旧主档、滚动备份与固定备份全部删除，只重置一次，不碰其他项目数据',()=>{
  const {G,box}=create(),ls=box.localStorage,old={...G.defaultState(),v:3,dust:1e20};
  const obsolete=[];
  for(const v of [1,2,3])for(const suffix of ['', '_backup', '_pre_tech_v2','_other']){
    const k='stargazer_epoch_save_v'+v+suffix;obsolete.push(k);ls.setItem(k,JSON.stringify(old));
  }
  ls.setItem('other_project_save','keep');G.S.init();
  for(const k of obsolete)assert.equal(ls.getItem(k),null,k);
  assert.equal(ls.getItem('other_project_save'),'keep');assert.equal(G.S.data.v,4);assert.equal(G.S.data.dust,0);
  G.S.data.dust=123;G.S.save();G.S.init();assert.equal(G.S.data.dust,123);assert.equal(G.S.data.legacyTech,undefined);
});
test('旧版数据放进新键也不会被读取；已有新档时清旧备份不影响进度',()=>{
  const {G,box}=create(),ls=box.localStorage;ls.setItem(key,JSON.stringify({...G.defaultState(),v:3,dust:1e20}));
  G.S.init();assert.equal(G.S.data.dust,0);G.S.data.dust=456;G.S.save();
  ls.setItem('stargazer_epoch_save_v3_backup',JSON.stringify({v:3,dust:1e20}));G.S.init();
  assert.equal(G.S.data.dust,456);assert.equal(ls.getItem('stargazer_epoch_save_v3_backup'),null);
});
test('清档删除新版主备份；存储不可用时仍能启动，保存失败可见',()=>{
  const {G,box}=create();G.S.save();G.S.save();assert.ok(box.localStorage.getItem(key+'_backup'));
  G.S.wipe();assert.equal(box.localStorage.getItem(key),null);assert.equal(box.localStorage.getItem(key+'_backup'),null);
  box.localStorage.getItem=()=>{throw Error('blocked');};box.localStorage.removeItem=()=>{throw Error('blocked');};
  assert.doesNotThrow(()=>G.S.init());box.localStorage.setItem=()=>{throw Error('blocked');};
  assert.equal(G.S.save(),false);assert.equal(G.S.saveFailed,true);
});
test('工程绘制有六种名称，远景合并成一处星系标记，绘制不改账本',()=>{
  const {G,home:h}=create({render:true}),S=G.S.data,R=G.Renderer;allTech(G);S.dust=1e15;
  for(const m of G.CFG.MEGAS)G.Econ.buyMega(m);
  const labels=[],ctx=R.ctx;ctx.fillText=(text)=>labels.push(text);
  R.cam.x=h.cx;R.cam.y=h.cy;R.cam.zoom=R.fitZoom();const before=JSON.stringify(S);
  R.drawMegas(ctx);for(const m of G.CFG.MEGAS)assert.ok(labels.includes(m.name),m.name);
  labels.length=0;R.cam.zoom=.001;const gl=G.World.galaxyLattice();R.cam.x=gl[0];R.cam.y=gl[1];
  R.drawMegas(ctx);assert.equal(labels.join(','),'巨构 6');assert.equal(JSON.stringify(S),before);
});
console.log('\n巨构与存档回归通过：'+passed+' 项');
