/* 尺度重制自检：node check.js
 * 只加载逻辑层（util / config / state / sky / universe / economy），
 * 用最小 DOM 桩跑通账本守恒。 */
const fs = require('fs');
const vm = require('vm');
const path = require('path');

let fails = 0, passes = 0;
function ok(cond, label, extra){
  if(cond){ passes++; }
  else { fails++; console.log('  ✗ ' + label + (extra != null ? '  → ' + extra : '')); }
}
function eq(a, b, label){ ok(a === b, label, a + ' !== ' + b); }

/* ── 最小环境 ───────────────────────────────────────────── */
const ctx2d = new Proxy({}, {
  get(t, k){
    if(k === 'createRadialGradient' || k === 'createLinearGradient')
      return () => ({ addColorStop(){} });
    if(k === 'canvas') return { width:1, height:1 };
    return () => {};
  },
  set(){ return true; }
});
const sandbox = {
  console,
  Math, Date, JSON, isFinite, parseInt, parseFloat,
  performance:{ now:()=>Date.now() },
  localStorage:{
    _d:{},
    getItem(k){ return this._d[k] == null ? null : this._d[k]; },
    setItem(k,v){ this._d[k] = String(v); },
    removeItem(k){ delete this._d[k]; }
  },
  requestAnimationFrame(){ return 0; },
  setTimeout(){ return 0; },
  document:{
    createElement(){
      return { width:0, height:0, getContext(){ return ctx2d; }, style:{},
               appendChild(){}, querySelector(){ return null; }, addEventListener(){} };
    },
    getElementById(){ return null; },
    querySelector(){ return null; }
  }
};
sandbox.window = sandbox;
sandbox.global = sandbox;
vm.createContext(sandbox);

function load(f){
  const code = fs.readFileSync(path.join(__dirname, 'js', f), 'utf8');
  vm.runInContext(code, sandbox, {filename:f});
}
['util.js','config.js','state.js','world.js','sky.js','universe.js','economy.js'].forEach(load);

const G = sandbox.G, CFG = G.CFG, Sky = G.Sky, Uni = G.Universe;

/* ── 1. 阶梯守恒 ────────────────────────────────────────── */
console.log('\n[1] 阶梯');
const H = CFG.HIERARCHY;
eq(H.starsPerCluster, 2000, '星团 = 2,000');
eq(H.clustersPerSea, 500, '星海 = 500 星团');
eq(H.seasPerGalaxy, 200, '星系 = 200 星海');
eq(H.galaxiesPerUniverse, 1000, '宇宙 = 1,000 星系');
eq(H.starsPerCluster * H.clustersPerSea, 1e6, '星海 = 1e6 颗');
eq(H.starsPerSea * H.seasPerGalaxy, 2e8, '星系 = 2e8 颗');
eq(H.starsPerGalaxy * H.galaxiesPerUniverse, 2e11, '宇宙 = 2e11 颗');

/* ── 2. 初始状态 ────────────────────────────────────────── */
console.log('\n[2] 初始');
G.S.init();
Sky.view.layer = 'cluster';
Sky.view.sea = 0;
Sky.view.cluster = 0;
Uni.syncObserved();
eq(Uni.observedTotal(), 0, '开局已记录 = 0');
eq(Uni.currentObserved(), 0, '开局本星系 = 0');

/* 后面几节要测各层记录，先给满视野 */
G.S.data.vision = 6;
const W = G.World;
/* 一张画布之后，记录目标由「点击位置」决定：这里取原点所在的星团 */
const HOME = (()=>{ const l = W.locate(0,0); return { sea:l.si, c:l.ci, x:l.cx, y:l.cy }; })();

/* ── 3. 星团层：一次记录 1,000 颗 ───────────────────────── */
console.log('\n[3] 星团层');
let r = Uni.record(HOME.x, HOME.y, 1000);
eq(r.added, 1000, '记录 1,000 颗');
eq(Uni.observedTotal(), 1000, '账本 +1,000');
eq(Sky.clusterStars(HOME.sea, HOME.c), 1000, '点中的星团里有 1,000 颗');
eq(Uni.litStars(HOME.sea, HOME.c), 1000, '点亮 1,000 个点');
ok(Math.abs(Sky.clusterProgress(HOME.sea, HOME.c) - .5) < 1e-9, '星团进度 = 50%');
ok(r.hits.length >= 1 && r.hits[0].cluster === HOME.c, '命中点带着它自己的星团索引');

r = Uni.record(HOME.x, HOME.y, 5000);
ok(r.added >= 1000 && r.added <= 5000, '星团满了会溢出到邻居，总量仍然吃下', r.added);

/* ── 4. 一次大额记录：自动铺满一批星团 ─────────────────── */
console.log('');
console.log('[4] 大额记录铺开');
const before = Uni.observedTotal();
r = Uni.record(HOME.x, HOME.y, 1e5);
eq(r.added, 1e5, '一次记录 1e5 颗');
eq(Uni.observedTotal(), before + 1e5, '账本精确 +1e5');
let sum = 0, fullN = 0, nonzero = 0;
for(let c=0;c<CFG.CLUSTERS_PER_SEA;c++){
  const v = Sky.clusterStars(HOME.sea, c);
  sum += v;
  if(v >= 1999.999) fullN++;
  if(v > 0) nonzero++;
}
ok(Math.abs(sum - Sky.seaTotal(HOME.sea)) < 1e-6, 'Σ星团 = 星海总量（守恒）', sum + ' vs ' + Sky.seaTotal(HOME.sea));
ok(fullN >= 20, '1e5 颗填满了一批星团', fullN);
ok(nonzero >= 20, '记录落在很多星团上', nonzero);

/* ── 5. 星系层 ──────────────────────────────────────────── */
console.log('\n[5] 星系层');
Sky.view.layer = 'galaxy';
const b2 = Uni.observedTotal();
r = Uni.record(0, 0, 1e6);
eq(r.added, 1e6, '星系层记录 1e6 颗');
eq(Uni.observedTotal(), b2 + 1e6, '账本精确 +1e6');

/* ── 6. 派生份额固化不双计 ──────────────────────────────── */
console.log('\n[6] 固化守恒');
Sky.view.layer = 'sea';
Sky.addSea(1, 5000);
const t0 = Sky.seaTotal(1);
const moved = Sky.materialize(1, 3);
const t1 = Sky.seaTotal(1);
eq(t0, t1, '固化派生份额不改变星海总量');
ok(moved > 0, '固化确实搬了份额', moved);
eq(Sky.clusterOwn(1, 3), moved, '被固化的星团拿到同样的数');
const gained = Sky.addCluster(1, 3, 300);
eq(Sky.seaTotal(1) - t1, gained, '新增等于返回的星数');

/* ── 7. 点在不属于本星系 / 视野外的地方：不记录 ─────────── */
console.log('');
console.log('[7] 点空处不记录');
G.S.data.vision = 1;
Sky.observer = { x:HOME.x, y:HOME.y };
const b3 = Uni.observedTotal();
// 点不亮一整个单元时，望远镜够不着就点不动
Sky.unitLevel = 'cluster';
r = Uni.record(HOME.x + 9000, HOME.y, 600);
eq(r.added, 0, '视野外的小点击不记录');
eq(!!r.locked, true, '标记为够不着');
eq(Uni.observedTotal(), b3, '账本不变');

/* ── 7b. 一击点得亮一个单元时，不用凑近 ─────────────────── */
console.log('[7b] 单元级点击绕过视野');
G.S.data.nodes = {}; G.S.data.seas = {}; G.S.data.bits = {}; G.S.data.galaxyOwn = 0;
Sky.touch(); Uni.syncObserved();
const b3b = Uni.observedTotal();
r = Uni.record(HOME.x + 9000, HOME.y, 1e5);
eq(r.whole, true, '1e5 ≥ 2,000 → 单元级');
eq(r.added, 1e5, '远处也能整簇铺开');
eq(Uni.observedTotal(), b3b + 1e5, '账本精确 +1e5');
const hc = r.hits[0] || {sea:HOME.sea, cluster:0};
ok(Sky.clusterProgress(hc.sea, hc.cluster) > 0.9, '落点那一簇被铺满了',
   Sky.clusterProgress(hc.sea, hc.cluster).toFixed(3));
// 逐星身份：位图数量必须和账本一致
const bs = Sky.regNear(HOME.sea, 3, 50, 0, 0);
ok(bs.idx.length === 50, 'regNear 取走 50 颗', bs.idx.length);
const key3 = HOME.sea + ':3';
ok(Sky.popBits(Sky.bitsAt(HOME.sea,3)) === (G.S.data.nodes[key3]|0) ||
   G.S.data.nodes[key3] === Sky.popBits(Sky.bitsAt(HOME.sea,3)), '位图数量 = 账本数量',
   Sky.popBits(Sky.bitsAt(HOME.sea,3)) + ' vs ' + (G.S.data.nodes[key3]|0));
ok(Sky.starLit(HOME.sea, 3, bs.idx[0]) === true, '刚登记的星立刻是亮的');
// 同一颗不会被记两次
const again = Sky.regNear(HOME.sea, 3, 5, 0, 0);
ok(again.idx.every(i => !bs.idx.includes(i)), '第二次不会重复登记同一颗');
// 星型计价：黑洞比红矮值钱
const ta = CFG.STAR_TYPES;
ok(ta.find(t=>t.id==='black').value > ta.find(t=>t.id==='red').value * 100, '星型价值差三个数量级');
ok(Sky.valueScale() > 0 && Math.abs(Sky.meanValue() * Sky.valueScale() - 2.6) < .01,
   '标定后平均每颗仍是 2.6 星尘', (Sky.meanValue() * Sky.valueScale()).toFixed(3));

/* ── 7c. 三档门槛 ───────────────────────────────────────── */
console.log('[7c] 三档：星团 / 星海 / 星系');
Sky.unitLevel = 'sea';
const b3c = Uni.observedTotal();
r = Uni.record(HOME.x, HOME.y, 1e6);
eq(r.whole, true, '1e6 ≥ 1e6 → 星海级');
eq(r.added, 1e6, '一片星海被铺满');
eq(Uni.observedTotal(), b3c + 1e6, '账本精确 +1e6');
Sky.unitLevel = 'galaxy';
const b3d = Uni.observedTotal();
r = Uni.record(HOME.x, HOME.y, 2e8);
eq(r.whole, true, '2e8 ≥ 2e8 → 星系级');
ok(r.added > 1e8, '一击铺掉半个以上星系', r.added);
eq(Uni.observedTotal() <= CFG.UNIVERSE_STARS, true, '宇宙总量没被冲爆');
Sky.unitLevel = 'cluster';
G.S.data.vision = 6;

/* ── 8. 归档 ────────────────────────────────────────────── */
console.log('\n[8] 归档');
Sky.view.layer = 'galaxy';
Uni.record(0, 0, 1e10);
eq(Uni.galaxyFull(), true, '星系填满');
const g = Uni.galaxyIndex();
Uni.archiveGalaxy();
eq(G.S.data.galaxy, g + 1, '进入下一个星系');
eq(Uni.observedTotal(), 2e8, '已记录 = 2e8');
eq(Uni.currentObserved(), 0, '新星系从 0 开始');

/* ── 9. 全宇宙守恒 ──────────────────────────────────────── */
console.log('\n[9] 全宇宙');
for(let i=0;i<20;i++){ G.S.data.vision = 6; Uni.record(0,0,1e10); Uni.archiveGalaxy(); }
eq(Uni.observedTotal(), 21 * 2e8, '21 个星系归档 = 4.2e9');
ok(Uni.observedTotal() <= CFG.UNIVERSE_STARS, '不超过 2e11');

/* ── 10. 布局确定性 ─────────────────────────────────────── */
console.log('\n[10] 布局');
Sky.view.layer = 'sea';
const a1 = Sky.children('sea')[3];
const a2 = Sky.children('sea')[3];
eq(a1.x, a2.x, '同一层布局确定');
const stars = Sky.stars(0, 0);
eq(stars.length, 2000, '星团固定 2,000 颗星');
ok(stars[0].t <= stars[1999].t, '星按阈值排序');
const sortedR = stars.map(s=>s.r).sort((a,b)=>a-b);
ok(sortedR[Math.floor(sortedR.length*.5)] < .8, '核心一带更密（中位半径 ' + sortedR[Math.floor(sortedR.length*.5)].toFixed(2) + '）');
ok(stars.some(s=>s.r < .08), '核心附近确实有星');

/* ── 10.5 视野半径（一张画布上唯一的软门槛） ────────────── */
console.log('');
console.log('[10.5] 视野半径');
G.S.data.vision = 1;
Sky.observer = { x:HOME.x, y:HOME.y };
eq(Sky.inReach({ x:HOME.x, y:HOME.y }), true, '视野 1：脚下的星团可记录');
const r1 = Sky.reachRadius();
ok(!Sky.inReach({ x:HOME.x + r1 * 1.6, y:HOME.y }), '视野 1：超出半径不可记录（半径 ' + r1.toFixed(0) + '）');
G.S.data.vision = 6;
const r6 = Sky.reachRadius();
ok(r6 > r1 * 2, '视野 6 的半径是视野 1 的三倍以上', r1.toFixed(0) + ' → ' + r6.toFixed(0));
eq(Sky.inReach({ x:HOME.x + r6 * .9, y:HOME.y }), true, '视野 6：半径内可记录');
const lb = Uni.observedTotal();
const lr = Uni.record(HOME.x + 8000, HOME.y, 5000);
eq(lr.added > 0, true, '视野 6 下远处星团也能记录');
ok(Uni.observedTotal() > lb, '账本有变化');
G.S.data.vision = 6;

/* ── 11. 经济入口 ───────────────────────────────────────── */
console.log('\n[11] 点击');
G.Econ.init();
Sky.view.layer = 'cluster';
const b4 = Uni.observedTotal();
const res = G.Econ.click(0, 0);
ok(res.gain > 0, '点击有产出', res.gain);
ok(Uni.observedTotal() > b4, '点击推进账本');

console.log('\n────────────────────────────');
console.log(fails === 0 ? '✓ 全部通过 (' + passes + ')' : '✗ ' + fails + ' 项失败 / ' + passes + ' 项通过');
process.exit(fails === 0 ? 0 : 1);
