const assert=require('node:assert/strict');
const create=require('./tests/harness.cjs');
let passed=0;
function test(name,fn){try{fn();passed++;console.log('✓ '+name);}catch(e){console.error('✗ '+name);throw e;}}
function record(env,n=6){const {G,home:h}=env;return G.Universe.record(h.cx,h.cy,n);}
function invariant(G){for(const k in G.S.data.bits)assert.equal(G.Sky.popBits(G.S.data.bits[k]),G.S.data.nodes[k] || 0,k);}

test('完成奖励只发一次，熄灭再点亮不能刷研究',()=>{
 const e=create(),{G,home:h}=e;let events=0;G.Bus.on('clusterComplete',()=>events++);
 record(e,2000);assert.equal(G.S.data.research,16);assert.equal(events,1);
 G.Universe.extinguishAt(h.si,h.ci,100);record(e,100);
 assert.equal(G.S.data.research,16);invariant(G);
});
test('整片星海计入全部完成，奖励与手动分批一致',()=>{
 const a=create(),b=create();a.G.Sky.unitLevel='sea';record(a,1e6);
 for(let c=0;c<500;c++){b.G.Sky.addCluster(b.home.si,c,2000);b.G.Universe.afterRecord();}
 b.G.Universe.syncObserved();b.G.Econ.noteObserved();
 assert.equal(a.G.S.data.research,b.G.S.data.research);assert.equal(a.G.S.data.completion.count,500);
});
test('没有光束的大额记录仍触发归档，最终宇宙不超量',()=>{
 const e=create({game:true}),{G}=e;G.Sky.unitLevel='galaxy';record(e,2e8);
 assert.equal(G.Game.archivePending,true);G.Game.archiveGalaxy();assert.equal(G.S.data.galaxy,2);assert.equal(G.Universe.observedTotal(),2e8);
 G.S.data.galaxy=1000;G.S.data.archived=new Array(999).fill(true);G.Sky.touch();G.World.clear();
 const p=G.World.clusterPos(0,0);G.Sky.unitLevel='galaxy';G.Universe.record(p.x,p.y,2e8);G.Game.archiveGalaxy();
 assert.equal(G.Universe.observedTotal(),2e11);assert.equal(G.Universe.record(p.x,p.y,100).added,0);
});
test('归档与跃迁清位图，部分星系不会被跃迁伪造为归档',()=>{
 const e=create(),{G}=e;record(e,6);G.Sky.resetGalaxy();record(e,6);invariant(G);
 G.S.data.prodTotal=G.CFG.PRESTIGE_K*4;
 assert.ok(G.Econ.doPrestige('f1'));assert.equal(G.Universe.archivedCount(),0);assert.equal(Object.keys(G.S.data.bits).length,0);
});
test('熄灭、复活和重登记保持逐星数量一致',()=>{
 const e=create(),{G,home:h}=e;record(e,100);
 assert.equal(G.Universe.extinguishAt(h.si,h.ci,30),30);invariant(G);
 assert.equal(G.Universe.reviveAll(),30);invariant(G);assert.equal(G.Sky.clusterStars(h.si,h.ci),100);
});
test('全灭后星海池不能把空星团重新派生亮起',()=>{
 const e=create(),{G,home:h}=e;record(e,100);G.Sky.addSea(h.si,5000);
 const n=G.Sky.clusterStars(h.si,h.ci);G.Universe.extinguishAt(h.si,h.ci,n);
 assert.equal(G.Sky.clusterStars(h.si,h.ci),0);invariant(G);
});
test('低速挂机累计小数，切分时间不损失星数',()=>{
 const a=create(),b=create();for(let i=0;i<100;i++)a.G.Universe.allocate(1,.1,a.home.cx,a.home.cy);
 b.G.Universe.allocate(1,10,b.home.cx,b.home.cy);
 assert.equal(a.G.Universe.observedTotal(),10);assert.equal(a.G.Universe.observedTotal(),b.G.Universe.observedTotal());
});
test('本片星海溢出正常计价，不跳过未满单元',()=>{
 const e=create(),{G,home:h}=e;
 for(const ci of G.Sky.orderedClusters(h.si,h.sx,h.sy,h.cx-h.sx,h.cy-h.sy,-1)) G.Sky.addCluster(h.si,ci,2000);
 const r=record(e,60);assert.equal(r.added,60);assert.ok(r.value>0);assert.equal(G.Sky.seaTotal(1),0);
});
test('混合显式记录和星海池总量守恒，每簇为整数',()=>{
 const e=create(),{G,home:h}=e;record(e,123);G.Sky.addSea(h.si,123456);
 let total=0;for(let c=0;c<500;c++){const n=G.Sky.clusterStars(h.si,c);assert.ok(Number.isInteger(n));total+=n;}
 assert.equal(total,G.Sky.seaTotal(h.si));G.Sky.materialize(h.si,9);assert.equal(G.Sky.seaTotal(h.si),total);invariant(G);
});
test('离线在远处或另一星系仍能到账，报表使用实际值',()=>{
 const e=create(),{G}=e;G.S.data.galaxy=2;G.Sky.touch();G.World.clear();G.S.data.buildings.b1=1;G.Econ.recalc();
 G.Sky.observer={x:50000,y:0};const res=G.Econ.applyOffline(3600);
 assert.equal(res.stars,180);assert.equal(G.Universe.currentObserved(),res.stars);assert.equal(G.S.data.dust,res.dust);
});
test('真空衰变可运行且位图同步',()=>{
 const e=create(),{G,home:h}=e;record(e,2000);G.S.data.dark.d8=true;
 G.Econ.cameraX=h.cx;G.Econ.cameraY=h.cy;
 assert.ok(G.Econ.vacuum()>0);invariant(G);
});
test('8 cps 连点保留前击时序，光束与点亮使用同一延迟',()=>{
 const e=create({render:true}),{G}=e;const first=record(e,6);G.Renderer.setBursts(first);
 const block=first.blocks[0],i=block.idx[0],before=G.Renderer.burstFor(block.sea,block.cluster).at[i];
 e.advance(125);G.Renderer.setBursts(record(e,6));
 assert.equal(G.Renderer.burstFor(block.sea,block.cluster).at[i],before);
 assert.ok(Math.abs(first.hits[0].delay+260-block.at[0])<.001);
});
test('损坏新版主档恢复备份，校验拒绝不一致位图',()=>{
 const e=create(),{G,box}=e;record(e,6);G.S.save();record(e,6);G.S.save();
 box.localStorage.data.stargazer_epoch_save_v4='{bad';const saved=G.S.load();assert.equal(saved.nodes[e.home.si+':'+e.home.ci],6);
 saved.bits[e.home.si+':'+e.home.ci]=[255];G.S.normalize(saved);assert.equal(Object.keys(saved.bits).length,0);
});
test('发现只通知，不弹窗；报价固定，连点不能重复领取',()=>{
 const e=create(),{G}=e,O=G.Observatory;let notices=0;G.Bus.on('observationOffer',()=>notices++);
 assert.ok(O.offer('probe'));const card={...O.state.offer};assert.equal(notices,1);
 G.S.data.buildings.b1=100;G.Econ.recalc();assert.equal(O.state.offer.amount,card.amount);
 assert.ok(O.resolve(card.serial));assert.equal(G.S.data.dust,card.amount);assert.equal(O.state.completed,1);
 assert.equal(O.resolve(card.serial),false);assert.equal(G.S.data.dust,card.amount);
});
test('高级发现受科技约束，略过不扣资源，旧按钮不能领取下一张卡',()=>{
 const {G}=create(),O=G.Observatory;assert.equal(O.offer('lens'),false);G.S.data.tech.r8=true;assert.ok(O.offer('lens'));
 const old=O.state.offer.serial;G.S.data.dust=55;assert.ok(O.dismiss(old));assert.equal(G.S.data.dust,55);
 O.offer('probe');assert.equal(O.resolve(old),false);assert.ok(O.state.offer);assert.equal(O.state.completed,0);
});
test('发现不会超时，跨星系和读档保留，报价不重掷',()=>{
 const {G}=create(),O=G.Observatory;O.offer('plate');const before=JSON.stringify(O.state.offer);
 G.S.data.galaxy++;O.tick(86400);G.S.save();G.S.data=G.S.load();assert.equal(JSON.stringify(O.state.offer),before);
 assert.ok(O.resolve(O.state.offer.serial));assert.equal(G.S.data.research,2);assert.ok(G.S.data.logs.includes(7));
});
test('后台不推进发现，不堆积多个事件，挂机也可发现',()=>{
 const {G,box}=create(),O=G.Observatory;G.S.data.observed=100;
 box.document.hidden=true;O.tick(30);assert.equal(O.state.offer,null);
 box.document.hidden=false;O.tick(30);assert.ok(O.state.offer);const id=O.state.offer.serial;
 O.tick(3600);assert.equal(O.state.offer.serial,id);assert.equal(O.offer('probe'),false);
});
test('新版发现读档后报价不变，资源和已处理次数保留',()=>{
 const {G}=create();
 G.S.data.dust=123;G.S.data.buildings.b1=1;G.Econ.recalc();
 assert.ok(G.Observatory.offer('plate'));const card=JSON.stringify(G.Observatory.state.offer);
 G.S.save();G.S.init();assert.equal(JSON.stringify(G.Observatory.state.offer),card);
 assert.equal(G.S.data.dust,123);assert.equal(G.S.data.buildings.b1,1);
 assert.ok(G.Observatory.resolve(G.Observatory.state.offer.serial));assert.equal(G.Observatory.state.completed,1);
 G.S.save();G.S.init();assert.equal(G.Observatory.state.completed,1);assert.equal(G.Observatory.state.offer,null);
});
test('发现面板显示结果，保留稍后查看入口，旧回调不能重复领奖',()=>{
 const e=create({render:true}),{G}=e;e.load('ui');let panel=null;
 G.UI.openModal=opts=>panel=opts;G.UI.closeModal=()=>{};G.UI.toast=()=>{};
 G.Observatory.offer('probe');G.UI.openObservation();assert.ok(panel.actions.find(a=>a.label==='稍后查看'));
 const claim=panel.actions.find(a=>a.cls==='primary'),amount=G.Observatory.state.offer.amount;
 claim.onClick();assert.equal(G.S.data.dust,amount);assert.equal(panel.sub,'发现记录');
 claim.onClick();assert.equal(G.S.data.dust,amount);
});
test('暗线资料通过发现领取，当前卡片不被覆盖，不提前写入警告日志',()=>{
 const {G}=create({game:true}),O=G.Observatory;G.S.data.observed=2e9;O.state.cooldown=0;
 O.offer('probe');G.Game.checkDarkUnlock();assert.equal(O.state.offer.kind,'probe');
 O.dismiss(O.state.offer.serial);G.Game.checkDarkUnlock();assert.equal(O.state.offer,null);
 O.tick(90);assert.equal(O.state.offer.kind,'experiment');assert.equal(G.S.data.darkUnlocked,false);
 O.resolve(O.state.offer.serial);assert.equal(G.S.data.darkUnlocked,true);assert.equal(G.S.data.fragments,1);
 assert.equal(G.S.data.logs.includes(44),false);assert.equal(O.offer('experiment'),false);
});
test('日志解锁跟随实际设施和工程，完整星表结局保留原有判断',()=>{
 const {G}=create();G.Econ.collectLogs();assert.equal(G.S.data.logs.includes(26),false);
 G.S.data.megas.m1=1;G.Econ.collectLogs();G.Econ.collectLogs();assert.equal(G.S.data.logs.filter(id=>id===26).length,1);
 G.S.data.observed=2e11;G.Econ.checkEndings();assert.equal(G.S.data.endings.door,true);assert.ok(G.S.data.logs.includes(34));
});
test('暂停试验切回观测，剧情决定不会伪造恒星归零',()=>{
 const e=create(),{G}=e;record(e,100);const n=G.Universe.currentObserved();G.S.data.mode='extinguish';
 G.Econ.resolveFinal(false);assert.equal(G.S.data.mode,'observe');assert.equal(G.S.data.endings.last,true);
 assert.equal(G.Universe.currentObserved(),n);G.Econ.resolveFinal(true);assert.equal(G.Universe.currentObserved(),n);
});
test('损坏发现不崩溃，旧档清除，保存失败可见',()=>{
 const e=create(),{G,box}=e;box.localStorage.data.stargazer_epoch_save_v2='legacy';
 const s=G.defaultState();s.observatory={version:2,offer:{kind:'invalid'},history:3,cooldown:-1};s.buffs={};
 G.S.normalize(s);G.S.data=s;assert.equal(G.Observatory.state.offer,null);G.Observatory.summary();
 G.S.init();assert.equal(box.localStorage.getItem('stargazer_epoch_save_v2'),null);
 box.localStorage.setItem=()=>{throw new Error('quota');};assert.equal(G.S.save(),false);assert.equal(G.S.saveFailed,true);
});
test('完整星表的封存入口优先于跃迁，首轮也能打开',()=>{
 for(const prestiges of [0,1]){
  const e=create({render:true}),{G,box}=e;const make=box.document.createElement,nodes=[];
  box.document.createElement=()=>{const n=make();n.queries={};n.querySelector=q=>n.queries[q] || (n.queries[q]=make());nodes.push(n);return n;};
  e.load('ui');G.UI.dom={body:make()};G.UI.sectionHead=()=>box.document.createElement('div');G.UI.updaters=[];
  G.S.data.stats.prestiges=prestiges;G.S.data.archived=new Array(1000).fill(true);G.S.data.galaxy=1000;G.Sky.touch();
  let opened='';G.UI.openSeal=()=>opened='seal';G.UI.openPrestige=()=>opened='prestige';
  G.UI.buildArchive();const button=nodes.find(n=>n.queries['#prestige-btn']).queries['#prestige-btn'];
  assert.equal(button.textContent,'封存总表');button.onclick();assert.equal(opened,'seal');
 }
});
test('星图填满后收入不中断，与登记结果无关',()=>{
 const a=create(),b=create();
 for(const e of [a,b]){e.G.S.data.buildings.b1=10;e.G.Econ.recalc();}
 b.G.Sky.unitLevel='galaxy';b.G.Universe.record(b.home.cx,b.home.cy,2e8);
 assert.equal(b.G.Universe.galaxyRemain(),0);
 const rate=b.G.Econ.d.dustPerSec;const before=b.G.S.data.dust;
 for(let i=0;i<4;i++)b.G.Econ.tick(.1,b.home.cx,b.home.cy);
 assert.ok(rate>0);
 assert.ok(Math.abs((b.G.S.data.dust-before)-rate*.4)<1e-6);
 assert.equal(b.G.Universe.galaxyRemain(),0);
});
test('星表满后点击照常获得星尘，只是不再登记',()=>{
 const e=create(),{G,home:h}=e;G.Sky.unitLevel='galaxy';G.Universe.record(h.cx,h.cy,2e8);
 const before=G.S.data.dust,prod=G.S.data.prodTotal;const r=G.Econ.click(h.cx,h.cy);
 assert.ok(r.capped);assert.ok(r.dust>0);assert.ok(G.S.data.dust>before);
 assert.ok(G.S.data.prodTotal>prod);assert.equal(G.Universe.galaxyRemain(),0);
});
test('跃迁按累计生产结算，花星核不降低永久加成',()=>{
 const {G}=create(),S=G.S.data,K=G.CFG.PRESTIGE_K;
 assert.equal(G.Econ.coresPending(),0);assert.equal(G.Econ.prestigeReady(),false);
 S.prodTotal=K*9;assert.equal(G.Econ.coresPending(),3);assert.ok(G.Econ.prestigeReady());
 const res=G.Econ.doPrestige('f1');assert.equal(res.cores,3);
 assert.equal(S.cores,3);assert.equal(S.coresTotal,3);
 assert.equal(G.Econ.coresPending(),0);assert.equal(G.Econ.prestigeReady(),false);
 assert.equal(G.Econ.doPrestige('f1'),false);
 const before=G.Econ.d.coreMult;
 assert.ok(G.Econ.buyCore('u1'));assert.equal(S.cores,1);
 assert.equal(G.Econ.d.coreMult,before);
});
test('研究里程碑只发一次，跃迁后不重领',()=>{
 const e=create(),{G,home:h}=e;G.Universe.record(h.cx,h.cy,2000);
 const r1=G.S.data.research;assert.equal(r1,16);
 G.S.data.prodTotal=G.CFG.PRESTIGE_K;assert.ok(G.Econ.doPrestige(null));
 assert.equal(G.S.data.research,r1);assert.equal(G.S.data.bestObserved,2000);
 G.Universe.record(h.cx,h.cy,2000);
 assert.equal(G.S.data.research,r1);
});
test('设施升级替代隐式数量奖励，只作用于对应设施',()=>{
 const {G}=create(),S=G.S.data;
 S.buildings.b1=10;S.buildings.b2=10;G.Econ.recalc();
 const b1=G.Econ.d.perBuilding.b1,b2=G.Econ.d.perBuilding.b2;
 const up=G.CFG.FACILITY_UP_BY.b1[0];assert.equal(up.need,10);
 S.dust=1e12;assert.ok(G.Econ.buyUpgrade(up));
 assert.ok(Math.abs(G.Econ.d.perBuilding.b1-b1*2)<1e-9);
 assert.equal(G.Econ.d.perBuilding.b2,b2);
 assert.equal(G.Econ.facilityNextUp('b1').need,25);
 assert.equal(G.Econ.buyUpgrade(up),false);
});
test('设备图纸降低设施升级费用，点击升级不受影响',()=>{
 const {G}=create(),S=G.S.data;
 const up=G.CFG.FACILITY_UP_BY.b1[0],click=G.CFG.CLICK_UPGRADES[0];
 assert.equal(G.Econ.upgradeCost(up),up.cost);
 S.coreUpgrades.u3=true;G.Econ.recalc();
 assert.ok(G.Econ.upgradeCost(up)<up.cost);
 assert.equal(G.Econ.upgradeCost(click),click.cost);
});
test('离线收入不被星表容量截断，登记不超量',()=>{
 const e=create(),{G,home:h}=e;G.S.data.buildings.b1=1;G.Econ.recalc();
 G.S.data.archived=new Array(1000).fill(true);G.S.data.galaxy=1000;G.Sky.touch();G.World.clear();
 assert.equal(G.Universe.galaxyRemain(),0);
 const before=G.S.data.dust;const r=G.Econ.applyOffline(3600);
 assert.ok(r.dust>0);assert.equal(r.stars,0);assert.ok(G.S.data.dust>=before+r.dust-1e-6);
});
test('新版读档不赠送未购买的设施升级',()=>{
 const {G}=create();G.S.data.buildings.b1=12;G.S.save();G.S.init();
 assert.equal(G.S.data.upgrades['f_b1_1'],undefined);
 assert.equal(G.S.data.buildings.b1,12);assert.equal(G.S.data.prodTotal,0);
});
test('跃迁后继续生产能累积下一个星核，已结算量不重复',()=>{
 const {G}=create(),S=G.S.data,K=G.CFG.PRESTIGE_K;
 S.prodTotal=K;assert.equal(G.Econ.coresPending(),1);
 assert.ok(G.Econ.doPrestige(null));assert.equal(S.coresTotal,1);
 S.prodTotal=K*3.9;assert.equal(G.Econ.coresPending(),0);
 S.prodTotal=K*4;assert.equal(G.Econ.coresPending(),1);
 assert.ok(G.Econ.doPrestige(null));assert.equal(S.coresTotal,2);assert.equal(S.cores,2);
});
test('封存总表只记录成果，不清空设施、不发星核',()=>{
 const {G}=create(),S=G.S.data;
 S.archived=new Array(1000).fill(true);S.galaxy=1000;G.Sky.touch();
 S.dust=1234;S.buildings.b1=5;S.prodTotal=G.CFG.PRESTIGE_K;const cores=S.cores;
 const r=G.Econ.recordSeal();assert.ok(r);assert.equal(S.mv.lit,1);
 assert.equal(S.dust,1234);assert.equal(S.buildings.b1,5);assert.equal(S.cores,cores);
 assert.equal(S.endings.door,true);assert.equal(S.stats.tablesCompleted,1);
});
test('五个页签能构建并刷新（UI 接线冒烟）',()=>{
 const e=create({render:true}),{G,box}=e;e.load('ui');
 const make=box.document.createElement;
 const mk=()=>{const n=make();n.queries={};n.appendChild=()=>{};n.querySelector=q=>n.queries[q]||(n.queries[q]=mk());return n;};
 box.document.createElement=()=>mk();
 box.document.createElementNS=()=>mk();
 G.UI.dom={body:mk(),tabs:{querySelector:()=>mk()}};
 G.UI.sectionHead=()=>mk();G.UI.toast=()=>{};
 G.S.data.buildings.b1=12;G.S.data.buildings.b2=10;G.S.data.dust=1e9;G.S.data.research=500;
 G.Econ.recalc();
 for(const tab of ['buildings','upgrades','tech','mega','archive']){
   G.UI.updaters=[];
   G.UI['build'+tab[0].toUpperCase()+tab.slice(1)]();
   assert.ok(G.UI.updaters.length>=1,tab);
   for(const u of G.UI.updaters) u();
 }
});
test('星型分布接近权重，不再出现大片同型',()=>{
 const {G}=create();const Sky=G.Sky,T=G.CFG.STAR_TYPES;
 const arr=Sky.stars(0,3);
 const cnt=new Array(T.length).fill(0);arr.forEach(s=>cnt[s.type]++);
 const share=cnt.map(n=>n/arr.length);
 for(let i=0;i<2;i++) assert.ok(Math.abs(share[i]-T[i].w)<0.08,'占比偏差 '+T[i].name+' '+share[i].toFixed(3));
 assert.ok(share[4]<0.02,'黑洞不应过量 '+share[4].toFixed(3));
 let same=0,N=0;
 for(let i=0;i<arr.length;i+=5){
   let bd=1e18,bt=-1;
   for(let j=0;j<arr.length;j++){
     if(i===j)continue;
     const dx=arr[i].x-arr[j].x,dy=arr[i].y-arr[j].y,d=dx*dx+dy*dy;
     if(d<bd){bd=d;bt=arr[j].type;}
   }
   if(bt===arr[i].type)same++;N++;
 }
 const rate=same/N;
 assert.ok(rate<0.55,'最近邻同型率过高（成片）：'+rate.toFixed(3));
});
test('没有升级时一次点击只点亮一颗星',()=>{
 const {G}=create();
 G.S.data.buildings={};G.S.data.upgrades={};G.S.data.tech={};
 G.Econ.recalc();
 assert.equal(G.Econ.d.clickStars,1,'基础点击量');
 const b=G.Universe.observedTotal();
 const r=G.Econ.click(0,0);
 assert.equal(G.Universe.observedTotal()-b,1,'一次点击登记 1 颗');
 assert.ok(r.hits&&r.hits.length<=1,'亮起的星不超过 1 颗');
});
test('全部科技买完后，研究类发现自动转为星尘报价',()=>{
 const {G}=create(),O=G.Observatory;
 for(const t of G.CFG.TECH) G.S.data.tech[t.id]=true;
 assert.equal(O.allTechOwned(),true);
 assert.ok(O.offer('plate'));
 assert.equal(O.state.offer.reward,'dust');
 assert.ok(O.state.offer.amount>=40);
});
test('同类短时增益保留较高倍率与较长剩余时间，不指数乘法叠加',()=>{
 const {G,box,advance}=create(),E=G.Econ;
 E.addBuff({kind:'mult',value:2,duration:60000,label:'流星 ×2'});
 advance(10000);
 E.addBuff({kind:'mult',value:2,duration:60000,label:'流星 ×2'});
 assert.equal(G.S.data.buffs.length,1);
 const left=G.S.data.buffs[0].until-box.Date.now();
 assert.ok(left>59000 && left<=60000,'重复施加时剩余时长取较大值，不把两段相加');
 assert.equal(E.buffMult().mult,2);
 E.addBuff({kind:'mult',value:7,duration:20000,label:'金色流星 ×7'});
 assert.equal(G.S.data.buffs.length,1);
 assert.equal(G.S.data.buffs[0].value,7);
 assert.equal(E.buffMult().mult,7);
 const left2=G.S.data.buffs[0].until-box.Date.now();
 assert.ok(left2>59000 && left2<=60000,'较高倍率沿用更长的剩余时间');
});
test('暗科技 d4 计入累计产值，d6 计入观测数，d9 重燃不双计',()=>{
 const e=create(),{G,home:h}=e;
 record(e,100);
 G.S.data.darkUnlocked=true;G.S.data.dark={d1:true,d4:true,d6:true};
 G.S.data.mode='extinguish';G.Econ.recalc();
 const prod0=G.S.data.prodTotal;
 const r=G.Econ.extinguishClick(h.cx,h.cy);
 assert.ok(r.gain>0);
 assert.ok(G.S.data.prodTotal>prod0,'d4 产出星尘计入 prodTotal');
 assert.equal(G.Universe.currentObserved(),100,'d6 开启时熄灭不掉已观测数');
 G.S.data.darkMatter=1e9;G.S.data.fragments=10;
 assert.ok(G.Econ.buyDarkTech(G.CFG.DARK_TECH.find(x=>x.id==='d9')));
 assert.equal(G.Universe.destroyedTotal(),0);
 assert.equal(G.Universe.currentObserved(),100,'d9 重燃后总数仍为 100，不双计');
});
test('每次跃迁保留全部研究点并轮换巡天词缀',()=>{
 const {G}=create(),S=G.S.data,K=G.CFG.PRESTIGE_K;
 S.research=120;S.coreUpgrades.u6=true;S.prodTotal=K;
 assert.ok(G.Econ.doPrestige('f1'));
 assert.equal(S.research,120,'u6 开启也不扣减研究点');
 const m1=S.mv.mod.id;
 S.prodTotal=K*4;
 assert.ok(G.Econ.doPrestige('f1'));
 assert.notEqual(S.mv.mod.id,m1,'再次跃迁应切换到不同词缀');
});
test('发现短时设施增益不计入跃迁产值，点击继承不读取该增益',()=>{
 const {G}=create(),O=G.Observatory,E=G.Econ,S=G.S.data;
 S.buildings.b1=20;S.upgrades.c4=true;E.recalc();
 const prod0=S.prodTotal,dust0=S.dust;
 assert.ok(O.offer('seeing'));
 assert.equal(O.state.offer.reward,'boost');
 assert.ok(O.state.offer.marker);
 assert.ok(O.resolve(O.state.offer.serial));
 assert.equal(S.prodTotal,prod0,'直接赠送的增益不写入 prodTotal');
 assert.equal(S.dust,dust0);
 E.recalc();
 assert.equal(E.d.facilityBuff,2);
 assert.ok(Math.abs(E.d.dustPerSec-E.d.baseDustPerSec*2)<1e-9);
 const clickBuffed=E.d.clickAuto, baseDust=E.d.baseDustPerSec;
 S.buffs[0].until=0;E.recalc();
 assert.equal(E.d.facilityBuff,1);
 assert.ok(Math.abs(E.d.dustPerSec-baseDust)<1e-9);
 assert.equal(E.d.clickAuto,clickBuffed,'点击继承使用未加速的设施产出');
});
test('离线按增益截止时刻分段，不用登录瞬间倍率覆盖全程',()=>{
 const {G,box}=create(),E=G.Econ,S=G.S.data;
 S.buildings.b1=50;E.recalc();
 const base=E.d.baseDustPerSec,eff=E.d.offlineEff;
 assert.ok(base>0);
 E.addBuff({kind:'mult',value:2,duration:60000,label:'视宁度窗口 ×2'});
 const now=box.Date.now();
 const e=E.offlineEarnings(180,now+180000);
 const expect=base*eff*(60*2+120);
 assert.ok(Math.abs(e.dust-expect)<1e-4,'分段结果 '+e.dust+' 期望 '+expect);
 assert.equal(e.seconds,180);
 assert.equal(e.capped,false);
 const fullBuff=base*eff*180*2;
 assert.ok(Math.abs(e.dust-fullBuff)>1,'不得把短增益扩展到整段离线');
});
test('远站类发现不伪造本地坐标，可定位发现与卡片共享标记并随存档保留',()=>{
 const {G}=create(),O=G.Observatory;
 G.S.data.observed=2e9;
 assert.ok(O.offer('experiment'));
 assert.equal(O.state.offer.marker,undefined);
 O.dismiss(O.state.offer.serial);
 assert.ok(O.offer('probe'));
 assert.ok(O.state.offer.marker);
 const before=JSON.stringify(O.state.offer.marker);
 G.S.save();G.S.init();
 assert.equal(JSON.stringify(G.Observatory.state.offer.marker),before);
});
test('跃迁保留待处理发现卡，清空本轮已失效的本地标记',()=>{
 const {G}=create(),O=G.Observatory,S=G.S.data;
 assert.ok(O.offer('probe'));
 const serial=O.state.offer.serial;
 S.prodTotal=G.CFG.PRESTIGE_K;
 assert.ok(G.Econ.doPrestige('f1'));
 assert.ok(O.state.offer);
 assert.equal(O.state.offer.serial,serial);
 assert.equal(O.state.offer.marker,undefined);
});
test('星空标记在连续点击过程中不抢占观测，边缘指示仍可打开',()=>{
 const {G}=create(),O=G.Observatory,S=G.S.data;
 S.comboVal=1;S.clickTimes=[];
 assert.equal(O.markerTapPolicy('mark'),'open');
 assert.equal(O.markerTapPolicy('edge'),'open');
 S.comboVal=2;assert.equal(O.markerTapPolicy('mark'),'defer');
 assert.equal(O.markerTapPolicy('edge'),'open');
 S.comboVal=1;S.clickTimes=[1,2];assert.equal(O.markerTapPolicy('mark'),'defer');
});
test('重复发现可快速领取，首次仍保留稍后查看',()=>{
 const e=create({render:true}),{G}=e;e.load('ui');let panel=null;
 G.UI.openModal=opts=>panel=opts;G.UI.closeModal=()=>{};G.UI.toast=()=>{};
 G.Observatory.offer('probe');G.UI.openObservation();
 assert.ok(panel.actions.find(a=>a.label==='稍后查看'));
 assert.ok(panel.actions.find(a=>a.label.indexOf('读取')===0));
 panel.actions.find(a=>a.cls==='primary').onClick();
 G.Observatory.offer('probe');
 G.UI.openObservation();
 assert.ok(panel.actions.find(a=>a.label.indexOf('领取')===0));
});
test('旧版 v4 无标记发现卡读档后仍有效，赠送星尘不计入产值',()=>{
 const {G,box}=create();
 const s=G.defaultState();
 s.observatory.offer={kind:'probe',reward:'dust',amount:40,serial:3};
 s.observatory.serial=3;
 box.localStorage.setItem('stargazer_epoch_save_v4',JSON.stringify(s));
 G.S.init();
 assert.equal(G.Observatory.state.offer.kind,'probe');
 assert.equal(G.Observatory.state.offer.amount,40);
 assert.ok(G.Observatory.resolve(3));
 assert.equal(G.S.data.dust,40);
 assert.equal(G.S.data.prodTotal,0);
});
console.log('\n游戏流程回归通过：'+passed+' 项');
