/* 科技预算、路线、实际效果与当前存档检查：node techcheck.js */
const assert=require('node:assert/strict');
const create=require('./tests/harness.cjs');
let passed=0;
function test(name,fn){fn();passed++;console.log('✓ '+name);}
test('16 项科技，研究余量超过收入的 15%，所有引用有效且依赖无环',()=>{
  const {G}=create(),C=G.CFG,ids=new Set(C.TECH.map(t=>t.id));
  assert.equal(ids.size,16);
  assert.ok(C.TECH.reduce((s,t)=>s+t.cost,0)<=C.OBS_MILESTONES.reduce((s,m)=>s+m.r,0)*.85);
  const done=new Set(),visiting=new Set();
  function visit(t){
    assert.ok(!visiting.has(t.id),'科技依赖成环');if(done.has(t.id))return;
    visiting.add(t.id);
    for(const id of t.req||[]){assert.ok(ids.has(id));visit(C.TECH.find(t=>t.id===id));}
    visiting.delete(t.id);done.add(t.id);
  }
  C.TECH.forEach(visit);
  for(const item of [...C.BUILDINGS,...C.MEGAS,...C.DISCOVERIES]) if(item.tech)assert.ok(ids.has(item.tech));
  assert.equal(new Set(C.TECH.map(t=>t.col+':'+t.row)).size,16,'节点不重叠');
});
test('第一颗星不解锁科技；登记 100 颗后只强化点击，不翻倍设施',()=>{
  const {G,home:h}=create(),E=G.Econ,S=G.S.data,t=G.CFG.TECH[0];
  S.buildings.b1=1;E.recalc();const rate=E.d.dustPerSec;
  G.Universe.record(h.cx,h.cy,1);E.noteObserved();
  assert.equal(E.buyTech(t),false);assert.equal(S.research,1);
  G.Universe.record(h.cx,h.cy,99);E.noteObserved();
  assert.equal(S.research,4);assert.ok(E.buyTech(t));
  assert.equal(E.d.clickStars,1.25);assert.equal(E.d.dustPerSec,rate);
});
test('不领取发现、不启用暗科技，确定性研究能买完全部科技',()=>{
  const {G}=create(),E=G.Econ,S=G.S.data,C=G.CFG;
  S.bestObserved=C.UNIVERSE_STARS;E.checkObsMilestones();
  let progress=true;
  while(progress){progress=false;for(const t of C.TECH)if(E.techAvailable(t)&&E.buyTech(t))progress=true;}
  assert.equal(C.TECH.filter(t=>S.tech[t.id]).length,16);
  assert.equal(S.research,1356);assert.equal(S.vision,6);
  G.Sky.addGalaxyOwn(C.GALAXY_STARS);G.Universe.syncObserved();E.checkMilestones();
  assert.equal(S.research,1356,'章节里程碑不额外发研究');
  assert.equal(E.d.techMult,1.25);assert.equal(E.d.valueMult,1.25);
  assert.equal(E.d.chainMult,1.24*3.16);
  assert.equal(E.d.bounceTimes,2);assert.equal(E.d.bounceStars,6);assert.equal(E.comboTier(),3);
});
test('跨星系研究按本轮总登记结算，重复核对不重领',()=>{
  const {G}=create(),S=G.S.data;
  S.archived=Array(5).fill(true);S.galaxy=6;G.Sky.touch();G.Universe.syncObserved();G.Econ.noteObserved();
  assert.equal(S.bestObserved,1e9);assert.equal(S.obsMilestones.o9,true);
  const r=S.research;G.Econ.noteObserved();assert.equal(S.research,r);
});
test('视野使用目标等级，已拥有高视野时补买低阶科技不额外跳级',()=>{
  const {G}=create(),S=G.S.data,E=G.Econ;
  S.vision=4;S.tech.r1=true;S.bestObserved=100;S.research=100;
  assert.ok(E.buyTech(G.CFG.TECH.find(t=>t.id==='r2')));assert.equal(S.vision,4);
});
test('科技、研究、视野保存并跨跃迁保留，不再使用旧科技倍率',()=>{
  const {G}=create(),S=G.S.data,E=G.Econ;
  S.tech=Object.fromEntries(G.CFG.TECH.map(t=>[t.id,true]));S.vision=6;S.research=42;
  E.recalc();assert.equal(E.d.techMult,1.25);assert.equal(E.d.clickMul,1.875);
  S.prodTotal=G.CFG.PRESTIGE_K;assert.ok(E.doPrestige(null));
  G.S.save();G.S.init();E.recalc();
  assert.equal(Object.keys(G.S.data.tech).length,16);assert.equal(G.S.data.research,42);assert.equal(G.S.data.vision,6);
  assert.equal(E.d.techMult,1.25);assert.equal(E.d.chainMult,1.24*3.16);
  assert.equal(G.S.data.legacyTech,undefined);assert.equal(G.CFG.LEGACY_TECH_MAP,undefined);
});
test('新规则高频连点也受连击 ×4 上限约束',()=>{
  const e=create(),{G}=e;G.S.data.tech.r16=true;G.Econ.recalc();
  for(let i=0;i<1200;i++){e.advance(30);G.Econ.comboUpdate();}
  assert.equal(G.S.data.combo,999);assert.equal(G.S.data.comboVal,4);
});
console.log('\n科技回归通过：'+passed+' 项');
