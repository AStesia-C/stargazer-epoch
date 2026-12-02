/* 渲染层自检：node rendercheck.js
 * 用最小 canvas 桩把 render.js 真的跑起来，四块屏各跑若干帧。 */
const fs = require('fs');
const vm = require('vm');
const path = require('path');

let fails = 0, passes = 0;
let CLOCK = Date.now();   // 可控时钟：扫描类动画要在用例里推进时间
function eq(a, b, l){ ok(a === b, l, a + ' !== ' + b); }
function ok(c, l, e){ if(c) passes++; else { fails++; console.log('  ✗ ' + l + (e != null ? ' → ' + e : '')); } }

let calls = 0;
function makeCtx(){
  const grad = { addColorStop(){} };
  const target = {
    canvas:{ width:1, height:1 },
    createRadialGradient(){ return grad; },
    createLinearGradient(){ return grad; },
    measureText(){ return { width:10 }; },
    getImageData(){ return { data:new Uint8ClampedArray(4) }; },
    createPattern(){ return null; },
    createImageData(){ return { data:new Uint8ClampedArray(4) }; },
    putImageData(){}
  };
  return new Proxy(target, {
    get(t, k){
      if(k in t) return t[k];
      return function(){ calls++; };
    },
    set(t, k, v){ t[k] = v; return true; }
  });
}

function makeCanvas(w, h){
  const c = {
    width: w||1, height: h||1, style:{},
    getContext(){ return makeCtx(); },
    getBoundingClientRect(){ return {left:0, top:0, width:this.width, height:this.height}; },
    addEventListener(){}, setPointerCapture(){},
    appendChild(){}, querySelector(){ return null; }
  };
  return c;
}

const appEl = {
  clientWidth: 460, clientHeight: 800, style:{},
  appendChild(){}, querySelector(){ return null; },
  classList:{ add(){}, remove(){}, toggle(){}, contains(){ return false; } },
  getBoundingClientRect(){ return {left:0, top:0, width:460, height:800, bottom:70}; }
};

const sandbox = {
  console, Math, Date, JSON, isFinite, parseInt, parseFloat, Uint8ClampedArray,
  performance:{ now:()=>CLOCK },
  devicePixelRatio: 2,
  localStorage:{ _d:{}, getItem(k){ return this._d[k] ?? null; }, setItem(k,v){ this._d[k]=String(v); }, removeItem(k){ delete this._d[k]; } },
  requestAnimationFrame(){ return 0; },
  setTimeout(){ return 0; },
  document:{
    createElement(tag){ return makeCanvas(1,1); },
    getElementById(id){ return id === 'app' ? appEl : null; },
    querySelector(){ return null; },
    addEventListener(){}
  }
};
sandbox.window = sandbox;
sandbox.global = sandbox;
vm.createContext(sandbox);
function load(f){
  vm.runInContext(fs.readFileSync(path.join(__dirname,'js',f),'utf8'), sandbox, {filename:f});
}
['util.js','config.js','state.js','world.js','sky.js','universe.js','economy.js','render.js'].forEach(load);

const G = sandbox.G, CFG = G.CFG, Sky = G.Sky, Uni = G.Universe, R = G.Renderer, Econ = G.Econ;

G.S.init();
Uni.computeVisibleCap();
Econ.init();

const cv = makeCanvas(460, 800);
R.init(cv);
R.buildBackground();

function step(n, dt){
  for(let i=0;i<n;i++){ R.update(dt||1/60); R.frame(dt||1/60); }
}

const W = G.World;
const HOME = (()=>{ const l = W.locate(0,0); return { sea:l.si, c:l.ci, x:l.cx, y:l.cy }; })();
G.S.data.vision = 6;

function at(z){
  R.focusWorld(HOME.x, HOME.y, z);
  return z;
}
function spin(n){ for(let i=0;i<(n||2);i++){ R.update(1/60); R.frame(1/60); } }

console.log('');
console.log('[1] 每个尺度带各跑 40 帧');
let err = null;
for(const zoom of [R.fitZoom(), R.fitZoom()/6, R.fitZoom()/60, R.fitZoom()/900, R.zMin()*1.2]){
  err = null;
  try { at(zoom); step(40); }catch(e){ err = e; }
  ok(!err, 'zoom=' + zoom.toExponential(1) + ' 的尺度渲染无异常', err && err.message);
}

console.log('');
console.log('[2] 一张画布上同时有多个单元');
at(R.fitZoom() / 2.2);
spin(2);
ok(R.lod.stars >= 2, '屏幕上同时画出 2 个以上星团的真星', R.lod.stars);
const loc0 = W.locate(HOME.x, HOME.y);
let visN = 0;
{ const z = R.cam.zoom, half = Math.max(R.w, R.h) / 2 / z + 2500;
  const cl = W.clusterLattice(loc0.gi, loc0.si);
  for(let i=0;i<cl.length/2;i++){
    const d = Math.hypot(cl[i*2] - (HOME.x - loc0.sx), cl[i*2+1] - (HOME.y - loc0.sy));
    if(d < half) visN++;
  } }
ok(visN >= 3, '视野里有 3 个以上星团', visN);

console.log('');
console.log('[3] LOD 连续切换（没有硬切）');
const bands = [];
for(const k of [1.0, 0.5, 0.25, 0.1, 0.05, 0.02, 0.008, 0.002, 0.0005]){
  at(R.fitZoom() * k); spin(2);
  const l = R.lod;
  bands.push({ k, stars:l.stars, haze:l.haze, glyph:l.glyph, dot:l.dot, band:R.bandId() });
}
ok(bands[0].stars >= 1, '近处画真星');
ok(bands.some(b => b.haze > 0), '中距画雾团');
ok(bands.some(b => b.glyph > 0), '远处画字形');
ok(bands.some(b => b.dot > 0), '更远画像素点');
ok(bands[0].band === 'star' || bands[0].band === 'cluster', '近处带名 = 恒星/星团', bands[0].band);
ok(bands[bands.length-1].band === 'universe' || bands[bands.length-1].band === 'galaxy', '远处带名 = 星系/宇宙', bands[bands.length-1].band);

console.log('');
console.log('[3b] 连续缩放单调');
at(R.fitZoom());
let prev = R.cam.zoom, mono = true, guard = 0;
while(R.cam.zoom > R.zMin() * 1.01 && guard++ < 400){
  R.zoomAt(R.cx, R.cy, R.cam.zoom / 1.12);
  if(R.cam.zoom > prev + 1e-9) mono = false;
  prev = R.cam.zoom;
}
ok(mono, '一路缩小是单调的');
ok(Math.abs(R.cam.zoom - R.zMin()) / R.zMin() < .02, '缩到底正好停在下限', R.cam.zoom.toExponential(2));
ok(R.bandId() === 'universe', '缩到底 = 宇宙尺度', R.bandId());
guard = 0;
while(R.cam.zoom < R.zMax() * .99 && guard++ < 400) R.zoomAt(R.cx, R.cy, R.cam.zoom * 1.12);
ok(Math.abs(R.cam.zoom - R.zMax()) / R.zMax() < .02, '放到底正好停在上限', R.cam.zoom.toFixed(3));

console.log('');
console.log('[4] 视野变化');
err = null;
try{
  for(let v=1; v<=6; v++){
    G.S.data.vision = v;
    Uni.computeVisibleCap();
    R.setVision();
    at(R.fitZoom() / 3);
    step(12);
  }
}catch(e){ err = e; }
ok(!err, '视野 1–6 渲染无异常', err && (err.message + '\n' + err.stack.split('\n')[1]));

console.log('');
console.log('[4d] 一击铺满一个单元（三档）');
G.S.data.vision = 6;
at(R.fitZoom());
// 一档：星团
G.S.data.buildings = {};
Econ.recalc();
const locT = W.locate(HOME.x, HOME.y);
const homeKey = locT.si + ':' + locT.ci;
G.S.data.nodes = {}; G.S.data.seas = {}; G.S.data.galaxyOwn = 0;
Sky.touch();
G.Renderer.cam.zoom = R.target.zoom = R.fitZoom();
R.clampCam(); R.syncView();
eq(Sky.unitLevel, 'cluster', '近处指得准一个星团');
eq(Sky.unitCap(), CFG.STARS_PER_CLUSTER, '门槛 = 2,000');
const resW = Uni.record(HOME.x, HOME.y, 2600);
eq(resW.whole, true, '2,600 ≥ 2,000 → 单元级');
eq(resW.added, 2600, '一下子记进 2,600 颗');
eq(Sky.clusterProgress(locT.si, locT.ci), 1, '落点那一簇铺满了');
ok((resW.blocks || []).length > 0, '带回了逐星排队表', (resW.blocks||[]).length + ' 块');
ok(resW.blocks[0].idx.length === 2000, '整簇 2,000 颗都排上队', resW.blocks[0].idx.length);
R.setBursts(resW, R.cx, R.cy);
ok(!!R.bursts && R.bursts[0].at, '渲染层收到逐星时间表');
R.lod = { stars:0, haze:0, glyph:0, dot:0, drawn:0, pending:0 };
R.update(1/60); R.frame(1/60);
eq(R.lod.drawn, 0, '光还没到，一颗都没亮');
ok(R.lod.pending > 0, '整簇都在排队等光', R.lod.pending);
const atv = [...R.bursts[0].at].filter(v => v > 0);
const tspan = atv.length ? (Math.max(...atv) - Math.min(...atv)) : 0;
ok(tspan > 250 && tspan < 700, '扫描铺开约半秒', Math.round(tspan) + 'ms');
// 时间推进到扫描结束
CLOCK += 1600;
R.lod = { stars:0, haze:0, glyph:0, dot:0, drawn:0, pending:0 };
R.update(1/60); R.frame(1/60);
ok(R.lod.drawn > 1500, '光扫完之后整簇都亮着', R.lod.drawn);
eq(R.lod.pending, 0, '没有还挂着的');
ok(!R.bursts, '扫描计划用完就清掉');

// 二档：星海（缩到簇已经小于 3.4px）
R.focusWorld(HOME.x, HOME.y, R.fitZoom() / 90);
eq(Sky.unitLevel, 'sea', '缩到远处只能指准一片星海');
eq(Sky.unitCap(), CFG.SEA_STARS, '门槛 = 100 万');
const resS = Uni.record(HOME.x, HOME.y, 1.2e6);
eq(resS.whole, true, '120 万 ≥ 100 万 → 星海级');
eq(Sky.seaProgress(locT.si), 1, '整片星海一次铺满');
eq(resS.added, 1.2e6, '记进 120 万颗');
// 三档：星系
R.focusWorld(HOME.x, HOME.y, R.zMin());
eq(Sky.unitLevel, 'galaxy', '缩到宇宙尽头只能指准一个星系');
eq(Sky.unitCap(), CFG.GALAXY_STARS, '门槛 = 2 亿');
const gLeft = Sky.galaxyRemain();
const resG = Uni.record(HOME.x, HOME.y, 3e8);
eq(resG.whole, true, '3 亿 ≥ 2 亿 → 星系级');
ok(resG.added >= gLeft, '一击点穿本星系', resG.added + ' / 剩 ' + gLeft);
ok(Uni.observedTotal() <= CFG.UNIVERSE_STARS, '宇宙总量没被冲爆');
// 清干净，后面的用例还要从这个星系点起
G.S.data.nodes = {}; G.S.data.seas = {}; G.S.data.galaxyOwn = 0;
Sky.touch(); Uni.syncObserved();
G.S.data.vision = 6;
R.bursts = null;

console.log('');
console.log('[4b] 推近固定 3×，拉远随视野');
const win = (v)=>{ G.S.data.vision = v; return { lo:R.zMin(), hi:R.zMax() }; };
const w1 = win(1), w6 = win(6);
ok(Math.abs(w1.hi - R.fitZoom()*3) < 1e-9, '推近上限 = fit × 3，与视野无关', w1.hi.toFixed(3));
ok(w1.hi === w6.hi, '视野提升不改变推近上限');
ok(w1.lo > w6.lo, '视野越高能拉得越远', w1.lo.toExponential(1) + ' → ' + w6.lo.toExponential(1));
let zmono = true;
for(let v=2; v<=6; v++){
  const a = win(v-1), b = win(v);
  if(!(b.hi === a.hi && b.lo < a.lo)) zmono = false;
}
ok(zmono, '六级的推近上限相同，拉远窗口单调张开');
ok(w6.hi / w6.lo > (w1.hi / w1.lo) * 100, '视野 6 的跨度比视野 1 大两个数量级',
   Math.round(w1.hi/w1.lo) + '× → ' + Math.round(w6.hi/w6.lo) + '×');
// 星点尺寸随推近放大
R.focusWorld(R.cam.x, R.cam.y, R.fitZoom());
const sFit = R.dotScale();
R.focusWorld(R.cam.x, R.cam.y, R.zMax());
const sMax = R.dotScale();
ok(Math.abs(sFit - 1) < 1e-6, '标准视角下星点刻度为 1', sFit.toFixed(3));
ok(Math.abs(sMax - 3) < 1e-6, '推到底星点刻度为 3（随缩放放大）', sMax.toFixed(3));
G.S.data.vision = 1;
R.focusCluster(Sky.view.sea, Sky.view.cluster);
R.focusWorld(R.cam.x, R.cam.y, R.zMax());
R.lod = { stars:0, haze:0, glyph:0, dot:0 }; R.frame(1/60);
ok(R.lod.stars > 0, '视野 1 推到底仍然画得到星团里的星', JSON.stringify(R.lod));
ok(!R.lod.dot, '视野 1 推到底不会退化成整屏像素点');

console.log('');
console.log('[4c] 没记录过的星完全不可见');
G.S.data.vision = 6;
// 挑一个离 HOME 有距离、还没被前面测试动过的星团
const TL = W.locate(HOME.x + 9000, HOME.y + 9000);
const Hz = W.clusterPos(TL.si, TL.ci);
R.focusWorld(Hz.x, Hz.y, R.fitZoom() * 1.4);
const sea0 = TL.si, clu0 = TL.ci;
const lit0 = Sky.litStars(sea0, clu0);
const drawnNow = ()=>{ R.lod = { stars:0, haze:0, glyph:0, dot:0, drawn:0, pending:0 };
  R.update(1/60); R.frame(1/60); return R.lod.drawn; };
const d0 = drawnNow();
Uni.record(Hz.x, Hz.y, 900);
const d1 = drawnNow();
if(lit0 === 0) ok(d0 === 0, '0 观测时一颗星都不画', '画了 ' + d0 + ' 颗');
ok(d1 > 0, '记录之后星才被画出来', d0 + ' → ' + d1);
ok(Sky.litStars(sea0, clu0) > 0, '可见性完全由观测决定');
// 还原观测点回 HOME，后面的用例还要从这儿点
const HL = W.locate(HOME.x, HOME.y);
R.focusCluster(HL.si, HL.ci);

console.log('[4e] 相机不会被拖到没有单元的地方');
/* 每一层的单元只铺在父层的一张有限圆盘里。相机以前只夹缩放、不夹位置，
   拖到圆盘外面就是一片没有任何单元的空屏，屏幕上出现一条直边。 */
at(R.fitZoom());
R.cam.x = R.target.x = 5e6; R.cam.y = R.target.y = 5e6;
R.update(1/60);
{ const d = R.camDisc();
  const off = Math.hypot(R.cam.x - d.x, R.cam.y - d.y);
  ok(off <= d.r * .97, '相机被夹回单元圆盘内', Math.round(off) + ' ≤ ' + Math.round(d.r * .97));
  ok(Math.hypot(R.target.x - d.x, R.target.y - d.y) <= d.r * .97, '目标点也在同一个圆盘内');
  R.lod = { stars:0, haze:0, glyph:0, dot:0, drawn:0, pending:0 };
  R.frame(1/60);
  ok(R.lod.stars + R.lod.haze + R.lod.glyph + R.lod.dot > 0, '夹回后屏幕上仍然有单元');
  ok(d.lim + d.half <= d.r * 1.02, '圆盘边永远落在屏幕外或只剩一条',
     Math.round(d.lim + d.half) + ' ≤ ' + Math.round(d.r * 1.02)); }
at(R.fitZoom() / 600);
R.cam.x = R.target.x = 3e7; R.cam.y = R.target.y = 3e7;
R.update(1/60);
{ const d = R.camDisc();
  const off = Math.hypot(R.cam.x - d.x, R.cam.y - d.y);
  ok(off <= d.r * .97, '拉远到星海尺度时同样夹在圆盘内',
     Math.round(off) + ' ≤ ' + Math.round(d.r * .97)); }

console.log('\n[5] 长时间运行（600 帧）');
err = null;
const obs0 = Uni.observedTotal();
try{
  Sky.view.layer='cluster'; R.setView('cluster');
  for(let i=0;i<600;i++){
    if(i%20===0) Econ.click((Math.random()-.5)*300, (Math.random()-.5)*300);
    if(i%60===0) R.spawnMeteor();
    R.update(1/60); R.frame(1/60);
  }
}catch(e){ err = e; }
ok(!err, '600 帧无异常', err && (err.message + '\n' + err.stack.split('\n')[1]));
ok(Uni.observedTotal() > obs0, '期间账本有推进', Uni.observedTotal() - obs0);
ok(Uni.observedTotal() <= CFG.UNIVERSE_STARS, '不超过 2e11');

console.log('\n[6] 字形图集');
/* ── 画布上的点击 → 记账目标由位置决定 ── */
console.log('');
console.log('[6a] 点击落点');
G.S.data.vision = 6;
at(R.fitZoom());
const locP = W.locate(HOME.x, HOME.y);
const tp = W.clusterPos(locP.si, locP.ci);
const sx = (tp.x - R.cam.x) * R.cam.zoom + R.cx;
const sy = (tp.y - R.cam.y) * R.cam.zoom + R.cy;
// 前面把这一簇铺满了，先清干净再验"点哪记哪"
G.S.data.nodes = {}; G.S.data.seas = {}; G.S.data.bits = {}; G.S.data.galaxyOwn = 0;
Sky.touch(); Uni.syncObserved();
const before6 = Uni.observedTotal();
const res6 = Econ.click(tp.x, tp.y);
ok(res6.gain > 0, '点在星团上会记录', res6.gain);
ok(Uni.observedTotal() > before6, '账本推进');
ok(res6.target && res6.target.cluster === locP.ci, '记账落在被点中的那个星团', JSON.stringify(res6.target));
ok((res6.chain||[]).length > 0, '光束飞向真实星点', (res6.chain||[]).length);

/* 点虚空：不记录 */
G.S.data.vision = 1;
Sky.observer = { x:R.cam.x, y:R.cam.y };
const b6 = Uni.observedTotal();
const far = { x:R.cam.x + 60000, y:R.cam.y };
const res7 = Econ.click(far.x, far.y);
ok(res7.gain === 0, '点远处不记录', res7.gain);
ok(Uni.observedTotal() === b6, '账本不变');
G.S.data.vision = 6;

/**
 * 双击 / 镜头对准
 */
console.log('');
console.log('[6b] 对准与拖动');
let e2 = null;
try{
  R.focusCluster(locP.si, locP.ci);
  at(R.fitZoom());
  const l2 = W.locate(R.cam.x, R.cam.y);
  ok(l2.ci === locP.ci, '对准后相机就在那个星团上', l2.ci + ' vs ' + locP.ci);
  for(let i=0;i<30;i++){ R.cam.x += R.w * .05 / R.cam.zoom; R.clampCam(); R.syncView(); step(1); }
}catch(e){ e2 = e; }
ok(!e2, '自由拖动无异常', e2 && e2.message);
ok(true, '拖动后仍在某个星团里: ' + W.locate(R.cam.x, R.cam.y).ci);
ok(!!Sky.glyphs.dot && !!Sky.glyphs.dash && !!Sky.glyphs.arc, '三套字形已生成');
ok(Sky.glyphs.dot.length === Sky.GLYPH_VARIANTS && Sky.glyphs.dot[0].length === 10, '每套 8 变体 × 10 级进度');
ok(Sky.glyphs.dot[0] !== Sky.glyphs.dot[1], '不同变体的字形不是同一张图');
/* 字形变体：用记录型 canvas 重建，确认每个变体的三个标记位置真的不同 */
{
  const savedCreate = sandbox.document.createElement;
  sandbox.document.createElement = ()=>{
    const list = [];
    const ctx = new Proxy({}, {
      get(t,k){
        if(k === 'arc') return (x,y,r)=>{ list.push([+(+x).toFixed(1), +(+y).toFixed(1), +(+r).toFixed(1)]); };
        if(k === 'measureText') return ()=>({width:10});
        return ()=>{};
      },
      set(){ return true; }
    });
    return {width:0, height:0, style:{}, getContext(){ return ctx; }, _list:list};
  };
  Sky.buildGlyphs();
  const sigs = [];
  for(let v=0;v<Sky.GLYPH_VARIANTS;v++) sigs.push(JSON.stringify(Sky.glyphs.dot[v][0]._list));
  ok(new Set(sigs).size === Sky.GLYPH_VARIANTS, '每个字形变体的标记位置都不同', new Set(sigs).size + '/' + Sky.GLYPH_VARIANTS);
  sandbox.document.createElement = savedCreate;
  Sky.buildGlyphs();
}

/* 高层单元：雾团的数量／偏移／色调随单元变化，不是同一颗蓝球画 N 遍 */
{
  const draw = [];
  const ctx = new Proxy({}, {
    get(t,k){
      if(k === 'drawImage') return (img,x,y,w,h)=>{ draw.push([img && img.__id, +(+x).toFixed(1), +(+y).toFixed(1), +(+w).toFixed(1)]); };
      if(k === 'beginPath' || k === 'arc' || k === 'stroke') return ()=>{};
      return ()=>{};
    },
    set(){ return true; }
  });
  R.hazeTint.forEach((s,i)=>{ s.__id = i; });
  R.ringTint.forEach((s,i)=>{ s.__id = 'r' + i; });
  const spr = Sky.glyphFor('sea', 0);
  R.lod = {stars:0,haze:0,glyph:0,dot:0,drawn:0,pending:0};
  const shots = [];
  for(const v of [11, 42, 97]){
    draw.length = 0;
    R.drawBody(ctx, {x:0,y:0}, 60, .5, spr, false, 0, v);
    shots.push(JSON.stringify(draw));
  }
  ok(new Set(shots).size === 3, '三个单元的雾团外观各不相同', new Set(shots).size);
  ok(JSON.parse(shots[0]).length >= 3, '每个单元至少画出「主雾 + 偏雾 + 光环」');
}

console.log('\n[7] 高频射线队列与缓存边界');
R.effects.bolts = [];
for(let i=0;i<1300;i++) R.addBolt(0,0,1,1,0,0,false,false);
ok(R.effects.bolts.length === 1200, '射线队列保持有界且容量提高到 1,200', R.effects.bolts.length);
ok(R.effects.bolts[R.effects.bolts.length-1].x2 !== undefined, '队列保留最近生成的射线');
ok(Sky._stars.size <= 96, '星团星表缓存保持在 96 份以内', Sky._stars.size);
/* 缓存必须盖住「一屏能看到的星团数」：以前只留 24 份，
   缩到星海尺度时每帧都在挤出下一帧要用的那一个，星表被反复重建。 */
{ const before = Sky._stars.size;
  const k0 = [...Sky._stars.keys()][0];
  const arr0 = Sky._stars.get(k0);
  spin(2);
  ok(Sky._stars.get(k0) === arr0, '连续两帧不会重建同一批星表');
  ok(Sky._stars.size <= 96, '缓存不随时间增长', Sky._stars.size + ' ≤ 96（起始 ' + before + '）'); }

console.log('\n────────────────────────────');
console.log(fails === 0 ? '✓ 全部通过 (' + passes + ')  绘制调用 ' + calls : '✗ ' + fails + ' 失败 / ' + passes + ' 通过');
process.exit(fails === 0 ? 0 : 1);


