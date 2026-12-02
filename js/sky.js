/*  Sky —— 尺度与账本核心
 *  ────────────────────────────────────────────────────────────
 *  恒星 1 → 星团 2,000 → 星海 1e6 → 星系 2e8 → 宇宙 2e11
 *
 *  三块可记录屏 + 一块只读屏：
 *    cluster 屏：站在星团里，画 2,000 颗星（1 点 = 1 颗）
 *    sea     屏：站在星海里，画 500 个星团字形
 *    galaxy  屏：站在星系里，画 200 个星海字形
 *    universe屏：站在宇宙里，画 1,000 个星系字形（只读）
 *
 *  账本：稀疏树。每个被触碰的节点存一个整数，父级由子级求和。
 *    seas[s]      = 在「星海层」直接记录的星数（未拆分）
 *    nodes[s:c]   = 星团里精确记录的星数
 *    galaxyOwn    = 在「星系层」直接记录的星数
 *    galaxyTotal  = galaxyOwn + Σ seas + Σ nodes
 *  ──────────────────────────────────────────────────────────── */
(function(){
const G = window.G, CFG = G.CFG, U = G.U;

const RAD        = 1000;
const STARS      = CFG.STARS_PER_CLUSTER;
const CLUSTERS   = CFG.CLUSTERS_PER_SEA;
const SEAS       = CFG.SEAS_PER_GALAXY;
const GALAXIES   = CFG.GALAXIES_PER_UNIVERSE;
const TAU        = Math.PI * 2;

/* ── 每一屏的「子单元」数量与形状 ───────────────────────────── */
const SCREENS = {
  universe:{ n:GALAXIES, shape:'filament' },
  galaxy:  { n:SEAS,     shape:'spiral'   },
  sea:     { n:CLUSTERS, shape:'cloud'    },
  cluster: { n:STARS,    shape:'stars'    }
};

const Sky = {
  RAD, STARS, CLUSTERS, SEAS, GALAXIES,

  /* 当前所处的位置。layer = 你站在哪个容器里 */
  view:{ layer:'cluster', galaxy:1, sea:0, cluster:0 },
  /* 观测点（世界里相机所在的位置）。视野半径以它为圆心，不再以容器中心。 */
  observer:{ x:0, y:0 },
  ver:0,
  _tot:null, _totVer:-1,

  /* ── 基础 ───────────────────────────────────────────────── */
  alive(x,y){ return (x|0) + ',' + (y|0); },

  layerDef(id){
    for(let i=0;i<CFG.LAYERS.length;i++) if(CFG.LAYERS[i].id === (id || this.view.layer)) return CFG.LAYERS[i];
    return CFG.LAYERS[CFG.LAYERS.length-1];
  },
  layerIndex(id){
    const L = CFG.LAYERS;
    for(let i=0;i<L.length;i++) if(L[i].id === id) return i;
    return L.length-1;
  },
  deeper(id){                       // 更细一层（depth+1）
    const i = this.layerIndex(id || this.view.layer);
    return i >= CFG.LAYERS.length-1 ? null : CFG.LAYERS[i+1].id;
  },
  shallower(id){                    // 更粗一层（depth-1）
    const i = this.layerIndex(id || this.view.layer);
    return i <= 0 ? null : CFG.LAYERS[i-1].id;
  },

  /* ── 视野：当前容器里能记录到的半径（0..1） ──────────────── */
  visionFrac(){
    const v = G.S.data.vision | 0 || 1;
    const d = CFG.VISIONS[U.clamp(v,1,CFG.VISIONS.length)-1];
    return d.frac == null ? 1 : d.frac;
  },

  /* 视野半径：现在用「星团格数」来量，而不是容器半径。
     一张画布上没有"圈里圈外"的容器了，视野变成「你的望远镜能伸到多远」：
     视野 I 约 1.6 个星团格，视野 VI 约 5 格（一个星团格 = CELL_C ≈ 2222 单位）。
     所以低视野的时候你只能顾得上脚下这一个星团，高视野才够得着隔壁一片。 */
  reachRadius(){
    const cell = G.World ? G.World.CELL_C : RAD;
    return cell * (1 + 4 * this.visionFrac());
  },
  inReach(c){
    if(!c) return false;
    const o = this.observer || {x:0, y:0};
    const dx = c.x - o.x, dy = c.y - o.y;
    const r = this.reachRadius();
    return (dx*dx + dy*dy) <= r * r;
  },

  /* ── 确定性布局 ─────────────────────────────────────────── */
  _layout:new Map(),

  layout(layerId, containerKey){
    const id = layerId || this.view.layer;
    const key = id + '|' + (containerKey == null ? this.containerKey() : containerKey);
    const hit = this._layout.get(key);
    if(hit) return hit;
    const sc = SCREENS[id];
    const rng = U.mulberry32(hashStr(key));
    const out = new Array(sc.n);
    if(sc.shape === 'filament'){
      // 4 条弯曲纤维 + 3 个空洞
      const nf = 4;
      const fil = [];
      for(let f=0; f<nf; f++){
        fil.push({a: f*TAU/nf + rng()*.5, bend: (rng()-.5)*1.1, r0:.10+rng()*.14, r1:.86+rng()*.12});
      }
      for(let i=0;i<sc.n;i++){
        const f = fil[i % nf];
        const t = Math.pow(rng(), .82);
        const a = f.a + Math.sin(t*2.6 + f.bend*2)*.30 + (rng()-.5)*.22;
        const r = (f.r0 + (f.r1 - f.r0)*t) * (.94 + rng()*.12);
        out[i] = { x:Math.cos(a)*r*RAD, y:Math.sin(a)*r*RAD, r:U.clamp(r,0,1), a };
      }
    } else if(sc.shape === 'spiral'){
      const arms = 3;
      for(let i=0;i<sc.n;i++){
        const arm = i % arms;
        const t = Math.pow(rng(), .66);
        const a = arm*TAU/arms + t*3.5 + (rng()-.5)*.42;
        const r = (.10 + t*.86) * (.93 + rng()*.14);
        out[i] = { x:Math.cos(a)*r*RAD, y:Math.sin(a)*r*RAD, r:U.clamp(r,0,1), a };
      }
    } else if(sc.shape === 'cloud'){
      // 7 团星云，每团里若干星团
      const blobs = [];
      for(let b=0;b<7;b++){
        const a = rng()*TAU, r = Math.pow(rng(), .7)*.72;
        blobs.push({x:Math.cos(a)*r, y:Math.sin(a)*r, s:.10+rng()*.20});
      }
      for(let i=0;i<sc.n;i++){
        const b = blobs[i % blobs.length];
        const a = rng()*TAU;
        const rr = Math.pow(rng(), 1.5) * b.s * 2.1;
        let x = b.x + Math.cos(a)*rr, y = b.y + Math.sin(a)*rr;
        const len = Math.hypot(x,y);
        if(len > .95){ x *= .95/len; y *= .95/len; }
        out[i] = { x:x*RAD, y:y*RAD, r:Math.min(1, Math.hypot(x,y)), a:Math.atan2(y,x) };
      }
    } else {
      // 星团内部的 2,000 颗星：核心密、边缘疏
      for(let i=0;i<sc.n;i++){
        const r = Math.pow(rng(), 1.55) * .95;
        const a = rng()*TAU + r*.9;                 // 轻微旋涡感
        out[i] = { x:Math.cos(a)*r*RAD, y:Math.sin(a)*r*RAD, r, a };
      }
    }
    this._layout.set(key, out);
    if(this._layout.size > 24){
      const first = this._layout.keys().next().value;
      this._layout.delete(first);
    }
    return out;
  },

  containerKey(){
    const v = this.view;
    if(v.layer === 'universe') return 'u';
    if(v.layer === 'galaxy')   return 'g' + v.galaxy;
    if(v.layer === 'sea')      return 'g' + v.galaxy + 's' + v.sea;
    return 'g' + v.galaxy + 's' + v.sea + 'c' + v.cluster;
  },

  children(layerId){
    const id = layerId || this.view.layer;
    // 星团屏的子单元就是那 2,000 颗星本身：必须和绘制用的是同一批坐标
    if(id === 'cluster') return this.stars();
    return this.layout(layerId, null);
  },

  /* ── 逐星身份：哪一颗被登记了 ──────────────────────────────
     账本用 S.nodes[sea:cluster] 记「count」，位图只负责「是哪几颗」。
     两者必须同步：每个翻转位的地方都要同时改 count。
     没有位图的星团按老语义（前 count 颗）处理，所以旧存档照常读。 */
  BITS: Math.ceil(STARS / 8),

  bitsOf(sea, c){
    const S = this._dat();
    S.bits = S.bits || {};
    const key = sea + ':' + c;
    let b = S.bits[key];
    if(b) return b;
    b = new Array(this.BITS).fill(0);
    // 已经按 count 记过的那些星，先按"前缀"补上位
    const n = Math.min(STARS, S.nodes[key] | 0);
    for(let i=0;i<n;i++) b[i >> 3] |= 1 << (i & 7);
    S.bits[key] = b;
    return b;
  },
  bitsAt(sea, c){
    const S = this._dat();
    return (S.bits && S.bits[sea + ':' + c]) || null;
  },
  starLit(sea, c, i){
    const b = this.bitsAt(sea, c);
    if(b) return !!(b[i >> 3] & (1 << (i & 7)));
    return i < this.litStars(sea, c);      // 兜底：前缀语义
  },
  popBits(b){
    let n = 0;
    for(let k=0;k<b.length;k++){ let v = b[k]; while(v){ v &= v - 1; n++; } }
    return n;
  },
  /* 点亮一颗：位图 + 账本一起动 */
  markStar(sea, c, i){
    const S = this._dat();
    S.nodes = S.nodes || {};
    const key = sea + ':' + c;
    const b = this.bitsOf(sea, c);
    const at = i >> 3, m = 1 << (i & 7);
    if(b[at] & m) return false;
    b[at] |= m;
    S.nodes[key] = (S.nodes[key] | 0) + 1;
    if((S.nodes[key] | 0) >= STARS){
      // 满了就用不着位图了，省存档
      if(S.bits) delete S.bits[key];
    }
    this.touch();
    return true;
  },
  /* 熄灭一颗（暗科技用）：位图 + 账本一起减 */
  unmarkStar(sea, c, i){
    const S = this._dat();
    const key = sea + ':' + c;
    const b = this.bitsOf(sea, c);
    const at = i >> 3, m = 1 << (i & 7);
    if(!(b[at] & m)) return false;
    b[at] &= ~m;
    const cur = S.nodes[key] | 0;
    if(cur <= 0) return false;
    S.nodes[key] = cur - 1;
    this.touch();
    if(b && this.popBits(b) === 0 && S.bits) delete S.bits[key];
    return true;
  },

  /* 一颗星真正值多少：星表里的 value 是"天文价值"（黑洞 1,000×），
     直接拿来结算太重尾——中位点击会掉到均值的 3%，点起来像没反应。
     指数压一下：黑洞约 44.7× 红矮，普通星也有稳定回报。 */
  worth(type){ return Math.pow(Math.max(1, type.value), .55); },

  /* 星型计价：一颗星值多少由它自己的 type 决定。
     用全局标定值做缩放，保证"平均下来每颗还是 AVG_VALUE"，节奏不变、方差变大 */
  meanValue(){
    if(this._mv != null) return this._mv;
    let sum = 0, n = 0;
    const ta = CFG.STAR_TYPES;
    for(let c=0;c<8;c++){
      const arr = this.stars(0, c);
      for(let i=0;i<arr.length;i+=37){ sum += this.worth(ta[arr[i].type]); n++; }
    }
    this._mv = Math.max(.01, sum / Math.max(1, n));
    return this._mv;
  },
  valueScale(){
    const avg = (G.AVG_VALUE == null ? 2.6 : G.AVG_VALUE);
    return avg / this.meanValue();
  },

  /* 在星团里挑离 (ox,oy) 最近的 n 颗没登记的星，登记它们 */
  regNear(sea, c, n, ox, oy){
    if(n <= 0 || this.clusterRemain(sea, c) <= 0) return { idx:[], value:0 };
    // 先把"派生份额"固化成显式记录，否则位图会以为这簇是空的
    this.materialize(sea, c);
    const arr = this.stars(sea, c);
    const b = this.bitsOf(sea, c);
    const cand = [];
    for(let i=0;i<STARS;i++){
      if(b[i >> 3] & (1 << (i & 7))) continue;
      const dx = arr[i].x - ox, dy = arr[i].y - oy;
      cand.push([i, dx*dx + dy*dy]);
    }
    if(!cand.length) return { idx:[], value:0, empty:true };
    cand.sort((p,q)=>p[1]-q[1]);
    const take = Math.min(Math.round(n), cand.length);
    const idx = new Array(take);
    let value = 0;
    const ta = CFG.STAR_TYPES;
    for(let k=0;k<take;k++){
      const i = cand[k][0];
      idx[k] = i;
      value += this.worth(ta[arr[i].type]);
      this.markStar(sea, c, i);
    }
    return { idx, value };
  },

  /* ── 账本 ───────────────────────────────────────────────── */
  _dat(){ return G.S.data; },

  galaxyIndex(){ return U.clamp(this._dat().galaxy|0 || 1, 1, GALAXIES); },
  archivedCount(){
    const a = this._dat().archived || [];
    let n = 0;
    for(let i=0;i<a.length;i++) if(a[i]) n++;
    return n;
  },

  _seaAgg:null, _seaAggVer:-1,
  seaAgg(){
    if(this._seaAggVer === this.ver && this._seaAgg) return this._seaAgg;
    const S = this._dat(), nodes = S.nodes || {};
    const sum = new Map(), cnt = new Map(), indices = new Map();
    for(const k in nodes){
      const v = Math.round(nodes[k] || 0);
      const ci = k.indexOf(':');
      const s = +k.slice(0, ci);
      sum.set(s, (sum.get(s) || 0) + v);
      cnt.set(s, (cnt.get(s) || 0) + 1);
      if(!indices.has(s)) indices.set(s,new Set());
      indices.get(s).add(+k.slice(ci+1));
    }
    this._seaAgg = { sum, cnt, indices };
    this._seaAggVer = this.ver;
    return this._seaAgg;
  },

  totals(){
    if(this._totVer === this.ver && this._tot) return this._tot;
    const S = this._dat();
    const agg = this.seaAgg();
    let nodeSum = 0, seaSum = 0;
    for(const v of agg.sum.values()) nodeSum += v;
    const seas = S.seas || {};
    for(const k in seas) seaSum += Math.round(seas[k] || 0);
    const own = Math.round(S.galaxyOwn || 0);
    const galaxy = own + seaSum + nodeSum;
    const t = {
      galaxy, nodeSum, seaSum, own,
      universe: this.archivedCount() * CFG.GALAXY_STARS + galaxy
    };
    this._tot = t; this._totVer = this.ver;
    return t;
  },
  touch(){ this.ver++; },

  seaExplicitSum(sea){ return this.seaAgg().sum.get(sea) || 0; },
  seaExplicitCount(sea){ return this.seaAgg().cnt.get(sea) || 0; },
  seaTotal(sea){
    return Math.round(this._dat().seas[sea] || 0) + this.seaExplicitSum(sea);
  },
  galaxyTotal(){ return this.totals().galaxy; },

  /* 星团里已记录的直接星数 */
  clusterOwn(sea, c){
    return Math.round(this._dat().nodes[sea + ':' + c] || 0);
  },
  /* 未拆分的星海份额在每个未显式星团上的派生值 */
  clusterDerived(sea){
    const S = this._dat();
    const avail = Math.round(S.seas[sea] || 0);
    if(avail <= 0) return 0;
    const k = CLUSTERS - this.seaExplicitCount(sea);
    if(k <= 0) return 0;
    return Math.min(STARS, avail / k);
  },
  clusterStars(sea, c){
    if(Object.prototype.hasOwnProperty.call(this._dat().nodes,sea + ':' + c))
      return Math.min(STARS, this.clusterOwn(sea,c));
    const base = Math.floor(this.clusterDerived(sea));
    const explicit = this.seaAgg().indices.get(sea) || new Set();
    const remainder = (this._dat().seas[sea] || 0) - base * (CLUSTERS - explicit.size);
    if(remainder <= 0) return base;
    let rank = c;
    for(const i of explicit) if(i < c) rank--;
    return base + (rank < remainder ? 1 : 0);
  },
  clusterProgress(sea, c){
    sea = sea == null ? this.view.sea : sea;
    c = c == null ? this.view.cluster : c;
    return U.clamp(this.clusterStars(sea, c) / STARS, 0, 1);
  },
  seaProgress(sea){
    return U.clamp(this.seaTotal(sea) / CFG.SEA_STARS, 0, 1);
  },
  galaxyProgress(){ return U.clamp(this.galaxyTotal() / CFG.GALAXY_STARS, 0, 1); },
  galaxyProgressAt(g){
    if((this._dat().archived||[])[g-1]) return 1;
    return g === this.galaxyIndex() ? this.galaxyProgress() : 0;
  },

  /* 当前屏第 i 个子单元的进度 0..1 */
  childProgress(i){
    const L = this.layerDef();
    const v = this.view;
    if(L.id === 'sea')     return this.clusterProgress(v.sea, i);
    if(L.id === 'galaxy')  return this.seaProgress(i);
    if(L.id === 'universe')return this.galaxyProgressAt(i+1);
    // cluster 屏：星星本身的点亮比例就是星团进度
    return this.clusterProgress(v.sea, v.cluster);
  },

  /* ── 记录 ───────────────────────────────────────────────── */

  /* 星团剩余容量 */
  clusterRemain(sea, c){
    return Math.max(0, STARS - this.clusterStars(sea, c));
  },
  seaRemain(sea){
    return Math.max(0, CFG.SEA_STARS - this.seaTotal(sea));
  },
  galaxyRemain(){
    if((this._dat().archived || [])[this.galaxyIndex()-1]) return 0;
    return Math.max(0, CFG.GALAXY_STARS - this.galaxyTotal());
  },

  /* 把某个星团的“派生份额”固化成显式记录，守恒不变 */
  materialize(sea, c){
    const S = this._dat();
    const key = sea + ':' + c;
    if(Object.prototype.hasOwnProperty.call(S.nodes,key)) return Math.round(S.nodes[key]);
    const derived = this.clusterStars(sea,c);
    if(derived <= 0) return 0;
    const avail = Math.round(S.seas[sea] || 0);
    const take = Math.min(derived, avail, STARS);
    if(take <= 0) return 0;
    S.seas[sea] = avail - take;
    if(S.seas[sea] <= 0) delete S.seas[sea];
    S.nodes[key] = take;
    const b = this.bitsAt(sea, c);
    if(b){
      let need = take;
      for(let i=0;i<STARS && need>0;i++){
        const at = i >> 3, m = 1 << (i & 7);
        if(b[at] & m) continue;
        b[at] |= m; need--;
      }
    }
    this.touch();
    return take;
  },

  addCluster(sea, c, n){
    if(n <= 0) return 0;
    this.materialize(sea, c);
    const S = this._dat();
    const key = sea + ':' + c;
    const cur = Math.round(S.nodes[key] || 0);
    const add = Math.min(Math.max(0, STARS - cur), Math.round(n));
    if(add <= 0) return 0;
    S.nodes[key] = cur + add;
    // 有位图（玩家点过这个星团）就得同步标位，否则画面上的光点会比账本少
    const b = this.bitsAt(sea, c);
    if(b){
      let need = add;
      for(let i=0;i<STARS && need>0;i++){
        const at = i >> 3, m = 1 << (i & 7);
        if(b[at] & m) continue;
        b[at] |= m; need--;
      }
      if((S.nodes[key] | 0) >= STARS && S.bits) delete S.bits[key];
    }
    this.touch();
    return add;
  },
  addSea(sea, n){
    if(n <= 0) return 0;
    const S = this._dat();
    const add = Math.min(this.seaRemain(sea), Math.round(n));
    if(add <= 0) return 0;
    let left = add;
    for(const key in S.nodes){
      if(+key.split(':')[0] !== sea || S.nodes[key] >= STARS) continue;
      left -= this.addCluster(sea,+key.split(':')[1],left);
      if(left <= 0) break;
    }
    if(left > 0) S.seas[sea] = Math.round(S.seas[sea] || 0) + left;
    this.touch();
    return add;
  },
  addGalaxyOwn(n){
    if(n <= 0) return 0;
    const S = this._dat();
    const add = Math.min(this.galaxyRemain(), Math.round(n));
    if(add <= 0) return 0;
    S.galaxyOwn = Math.round(S.galaxyOwn || 0) + add;
    this.touch();
    return add;
  },

  /* 往第 i 个子单元记录，返回真正加进去的星数 */
  addChild(i, n){
    const v = this.view, id = v.layer;
    if(id === 'cluster') return this.addCluster(v.sea, v.cluster, n);
    if(id === 'sea')     return this.addCluster(v.sea, i, n);
    if(id === 'galaxy')  return this.addSea(i, n);
    return 0;
  },
  childRemain(i){
    const v = this.view, id = v.layer;
    if(id === 'cluster') return this.clusterRemain(v.sea, v.cluster);
    if(id === 'sea')     return this.clusterRemain(v.sea, i);
    if(id === 'galaxy')  return this.seaRemain(i);
    return 0;
  },

  progressOf(id, i){
    const v = this.view;
    if(id === 'sea')     return this.clusterProgress(v.sea, i);
    if(id === 'galaxy')  return this.seaProgress(i);
    if(id === 'universe')return this.galaxyProgressAt(i+1);
    return this.clusterProgress(v.sea, v.cluster);
  },

  /* 从 (wx,wy) 附近开始记录，按剩余容量依次吃掉预算 */
  /* 你现在指得准的最小单元（由缩放决定，渲染层写进来） */
  unitCap(){ return this.UNIT_CAP[this.unitLevel] || CFG.STARS_PER_CLUSTER; },

  recordNear(wx, wy, amount, opts){
    opts = opts || {};
    const requested = Math.max(0,Math.floor(amount));
    amount = Math.min(this.galaxyRemain(), requested);
    if(amount <= 0) return { added:0, hits:[] };

    // 目标星团由「你点在哪」决定，不再由「你现在站在哪个容器」决定
    const W = G.World;
    if(!W) return { added:0, hits:[], miss:true };
    const loc = W.locate(wx, wy);
    if(!loc.liveGalaxy || loc.si < 0) return { added:0, hits:[], miss:true };

    const level = this.unitLevel || 'cluster';
    const whole = !opts.child && requested >= this.unitCap();
    // 要把整个单元铺满时不用凑近：你都点得亮一整个了，不需要看清它
    if(!whole && !opts.passive && !this.inReach({ x:loc.cx, y:loc.cy }))
      return { added:0, hits:[], locked:true, level, cap:this.unitCap() };

    const hits = [], blocks = [], samples = [];
    let left = amount, value = 0;
    const meanV = this.meanValue();
    const fillSea = (sea, n)=>{ const g = this.addSea(sea, n); value += g * meanV; return g; };

    /* 登记落点附近的一批星：点亮时刻 = 光束飞行时间 + 离落点的距离。
       「光到 → 星亮」这一句语法没变，只是现在它作用在你真点中的那些星上 */
    const regAndLight = (sea, ci, n, ox, oy) => {
      if(opts.passive){
        const got = this.addCluster(sea, ci, n);
        value += got * meanV;
        return got;
      }
      const rn = this.regNear(sea, ci, n, ox, oy);
      const got = rn.idx.length;
      if(!got) return 0;
      value += rn.value;
      const types = new Array(CFG.STAR_TYPES.length).fill(0);
      const source = this.stars(sea, ci);
      for(const i of rn.idx) types[source[i].type]++;
      samples.push({sea, cluster:ci, types, count:got});
      const timing = new Map();
      if(blocks.length < 6){
        const at = new Float32Array(got);
        const arr = this.stars(sea, ci);
        const inv = 1 / Math.max(1, RAD * .98);
        for(let k=0;k<got;k++){
          const st = arr[rn.idx[k]];
          const d = Math.hypot(st.x - ox, st.y - oy) * inv;
          at[k] = this.BOLT_LAG + Math.min(1.2, d) * this.SWEEP_MS;
          timing.set(rn.idx[k], at[k]);
        }
        blocks.push({ sea, cluster:ci, idx:new Uint16Array(rn.idx), at });
      }
      // 光束：一颗星一束（超过上限就等距取样，但落点仍然是真星）
      const base = G.World.clusterPos(sea, ci);
      const arr2 = this.stars(sea, ci);
      const beamN = Math.min(got, this.MAX_BEAMS);
      const stepK = got / beamN;
      for(let k=0;k<beamN && hits.length < this.MAX_BEAMS;k++){
        const i = rn.idx[Math.min(got - 1, Math.round(k * stepK))];
        const st = arr2[i];
        hits.push({ sea, cluster:ci, i, type:st.type,
                    delay:Math.max(0, (timing.get(i) || this.BOLT_LAG) - this.BOLT_LAG),
                    x: base.x + st.x, y: base.y + st.y, added: got / beamN });
      }
      return got;
    };

    if(!whole){
      /* ── 子单元级：登记你点中的那一圈星 ── */
      const sea = loc.si, ci = loc.ci;
      const base = W.clusterPos(sea, ci);
      const got = regAndLight(sea, ci, amount, wx - base.x, wy - base.y);
      left = amount - got;

      // 溢出到同一星海里离点击最近的其它星团
      if(left > 0 && opts.spill !== false){
        const list = this.orderedClusters(sea, loc.sx, loc.sy, wx - loc.sx, wy - loc.sy, ci);
        for(const i of list){
          if(left <= 0) break;
          if(this.clusterRemain(sea, i) <= 0) continue;
          const c0 = W.clusterPos(sea, i);
          const g = regAndLight(sea, i, left, wx - c0.x, wy - c0.y);
          left -= g;
        }
      }
      // 视野只够得着这一小圈星团；剩下的先摊给整片海（稀疏账本一次 addSea 就够），
      // 否则"一片星海"这个单位永远填不满，玩家会看到星系已完成而脚下这片海还是暗的
      if(left > 0) left -= fillSea(sea, left);
      if(left > 0){
        for(let s2=0; s2<SEAS && left>0; s2++){
          if(s2 === sea) continue;
          if(this.seaRemain(s2) <= 0) continue;
          const p = W.clusterPos(s2, 0);
          const g = this.addSea(s2, left);
          if(g > 0){
            value += g * meanV;
            hits.push({ sea:s2, cluster:0, i:-1, x:p.x, y:p.y, added:g });
          }
          left -= g;
        }
      }
      if(left > 0){
        const g = this.addGalaxyOwn(left);
        value += g * meanV; left -= g;
      }
      return { added: amount - left, hits, blocks, samples, value, whole:false,
               level, cap:this.unitCap(), overflow:left + requested - amount };
    }

    /* ── 单元级：一击铺满你点中的那个单元 ────────────────────
       星海/星系的账本是稀疏的（S.seas 一块总数 + 派生到各星团），
       所以「铺满一片海」是一次 addSea，500 个星团的进度自动派生出来 */
    /* 同一片星海里、离落点由近到远的其余星团 */
    const spillSea = (sea) => {
      if(left <= 0) return;
      for(const i of this.orderedClusters(sea, loc.sx, loc.sy, wx - loc.sx, wy - loc.sy, -1)){
        if(left <= 0) break;
        if(this.clusterRemain(sea, i) <= 0) continue;
        const c0 = G.World.clusterPos(sea, i);
        left -= regAndLight(sea, i, left, wx - c0.x, wy - c0.y);
      }
    };
    /* 本星系其它星海 */
    const spillSeas = () => {
      if(left <= 0) return;
      for(const s of this.seasByDistance(loc.gi, loc.gx, loc.gy, wx, wy)){
        if(left <= 0) break;
        if(s === loc.si) continue;
        if(this.seaRemain(s) <= 0) continue;
        const g = this.addSea(s, left);
        value += g * meanV;
        left -= g;
      }
    };

    const base0 = G.World.clusterPos(loc.si, loc.ci);
    if(level === 'cluster'){
      left -= regAndLight(loc.si, loc.ci, left, wx - base0.x, wy - base0.y);
      spillSea(loc.si);
      if(left > 0) left -= fillSea(loc.si, left);
    } else if(level === 'sea'){
      // 你指的那一簇先吃满（逐星登记），剩下的摊给整片海：指哪儿哪儿更亮
      left -= regAndLight(loc.si, loc.ci, Math.min(left, STARS), wx - base0.x, wy - base0.y);
      const g = this.addSea(loc.si, left);
      value += g * meanV;
      left -= g;
    } else {
      // 星系级：按离落点由近到远，一片一片地铺
      for(const s of this.seasByDistance(loc.gi, loc.gx, loc.gy, wx, wy)){
        if(left <= 0) break;
        if(this.seaRemain(s) <= 0) continue;
        const g = this.addSea(s, left);
        value += g * meanV;
        left -= g;
      }
    }

    // 单元填满后往上传：本星系其它星海 → 星系自己的账
    spillSeas();
    if(left > 0){
      const g = this.addGalaxyOwn(left);
      value += g * meanV;
      left -= g;
    }

    const added = amount - left;
    return { added, hits, blocks, samples, value, whole:true, level,
             cap:this.unitCap(), overflow:left + requested - amount };
  },

  /* 本星系里按离落点由近到远排好的星海顺序 */
  seasByDistance(gi, gx, gy, wx, wy){
    const sl = G.World.seaLattice(gi);
    const arr = [];
    for(let i=0;i<sl.length/2;i++){
      const dx = gx + sl[i*2] - wx, dy = gy + sl[i*2+1] - wy;
      arr.push([i, dx*dx + dy*dy]);
    }
    arr.sort((a,b)=>a[1]-b[1]);
    return arr.map(a=>a[0]);
  },

  orderedClusters(sea, sx, sy, lx, ly, skip){
    const W = G.World;
    const cl = W.clusterLattice(W.liveGalaxyIdx(), sea);
    const ox = sx + lx, oy = sy + ly;   // 点击点的世界坐标
    const list = [];
    for(let i=0;i<cl.length/2;i++){
      if(i === skip) continue;
      const x = sx + cl[i*2], y = sy + cl[i*2+1];
      // 观测半径内的优先
      if(!this.inReach({ x, y })) continue;
      list.push({ i, d: Math.hypot(x - ox, y - oy) });
    }
    list.sort((a,b)=>a.d-b.d);
    return list.map(o=>o.i);
  },

  /* 按距离排序、并遵守视野半径的子单元索引 */
  ordered(id, wx, wy){
    const arr = this.children(id);
    const list = [];
    for(let i=0;i<arr.length;i++){
      const c = arr[i];
      if(!this.inReach(c)) continue;
      const d = Math.hypot(c.x - (wx||0), c.y - (wy||0));
      list.push({ i, d });
    }
    if(!list.length){
      for(let i=0;i<arr.length;i++) list.push({ i, d:Math.hypot(arr[i].x - (wx||0), arr[i].y - (wy||0)) });
    }
    list.sort((a,b)=>a.d-b.d);
    const out = new Array(list.length);
    for(let k=0;k<list.length;k++) out[k] = list[k].i;
    return out;
  },

  /* 最近的可记录子单元 */
  nearest(wx, wy, maxDist){
    const arr = this.children();
    let best = -1, bd = maxDist == null ? 1e9 : maxDist;
    for(let i=0;i<arr.length;i++){
      const c = arr[i];
      if(!this.inReach(c)) continue;
      const d = Math.hypot(c.x - wx, c.y - wy);
      if(d < bd){ bd = d; best = i; }
    }
    return best;
  },

  /* ── 星团内部的 2,000 颗星 ───────────────────────────────── */
  _stars:new Map(),
  stars(sea, cluster){
    sea = sea == null ? this.view.sea : sea;
    cluster = cluster == null ? this.view.cluster : cluster;
    const key = sea + ':' + cluster;
    const hit = this._stars.get(key);
    if(hit) return hit;
    const rng = U.mulberry32(hashStr('st' + key));
    const types = CFG.STAR_TYPES;
    const cum = [];
    let acc = 0;
    for(let t=0;t<types.length;t++){ acc += types[t].w; cum.push(acc); }
    /* 星型：用较多的小斑块划分，再混一点逐星随机。
       以前只给了每个星型很少的几个种子（黑洞只有 1 个），
       导致 Voronoi 单元格巨大，整片区域都是同一种星。
       现在斑块半径大约只有整个星团的 4%，且稀有星型也会分散在多个位置。 */
    const seeds = [];
    for(let t=0;t<types.length;t++){
      const F = CFG.STAR_FIELD;
      const n = Math.max(F.minSeeds, Math.round(types[t].w * F.seeds));
      for(let k=0;k<n;k++){
        const sr = Math.pow(rng(), .72) * .92, sa = rng() * TAU;
        seeds.push({ x:Math.cos(sa)*sr, y:Math.sin(sa)*sr, t, w:.85 + rng()*.3 });
      }
    }
    const typeAt = (nx, ny)=>{
      let best = 0, bd = Infinity;
      for(let s2=0;s2<seeds.length;s2++){
        const sd = seeds[s2];
        const dx = nx - sd.x, dy = ny - sd.y;
        const d = (dx*dx + dy*dy) / sd.w;
        if(d < bd){ bd = d; best = sd.t; }
      }
      return types[best] ? best : 0;
    };
    const pickType = ()=>{ const u = rng()*acc; for(let t=0;t<types.length;t++) if(u <= cum[t]) return t; return 0; };
    const out = new Array(STARS);
    for(let i=0;i<STARS;i++){
      // 1.52 会把 27% 的星塞进 14% 半径，核心糊成一团；1.16 保留核心感但星点分得开
      const r = Math.pow(rng(), 1.16) * .95;
      const a = rng()*TAU + r*.8;
      // 九成跟斑块，一成独立抽取：边缘不再是笔直的 Voronoi 缝
      const ti = rng() < CFG.STAR_FIELD.jitter ? pickType() : typeAt(Math.cos(a)*r, Math.sin(a)*r);
      // t 决定点亮顺序：空间上均匀随机（不是从核心往外）。
      // 从核心向外亮会让「新点亮的那几颗星」永远贴在容器中心，
      // 于是所有弹射都会射向屏幕正中——这是必须避开的。
      const t = (i + rng()*.85) / STARS;
      out[i] = {
        x: Math.cos(a)*r*RAD,
        y: Math.sin(a)*r*RAD,
        r, a, t, type: ti,
        ph: rng()*TAU,
        sz: .8 + rng()*.45,
        fx: 0
      };
    }
    out.sort((p,q)=>p.t-q.t);
    this._stars.set(key, out);
    /* 缓存要装得下「一屏能看到的星团数」。
       以前只留 24 个：缩到星海尺度时一屏有二十多个星团，
       缓存每帧都在挤出下一帧要用的那一个，于是每帧重新生成几千颗星，
       帧时间爆掉、画质自动降到 .6，星点变稀又不发光，看着就像没点亮。 */
    if(this._stars.size > 96){
      const first = this._stars.keys().next().value;
      this._stars.delete(first);
    }
    return out;
  },
  /* 一次点击的「点亮时间表」：第 r 颗新星在 lag + r*sp 毫秒后亮起。
     光束飞过去要 ~260ms，所以 lag 必须 >= 这个数，星星才会在光束抵达之后才亮。 */
  BOLT_LAG: 260,
  /* 一击凡是能点亮一整个单元，就跳过"够不够得着"，直接把那个单元铺满。
     容量和账本结构一一对应：星团 2,000 / 星海 100 万 / 星系 2 亿 */
  UNIT_CAP:{ cluster:CFG.STARS_PER_CLUSTER, sea:CFG.SEA_STARS, galaxy:CFG.GALAXY_STARS },
  unitLevel:'cluster',        // 渲染层每帧按缩放写入：你现在指得准哪一档
  SWEEP_MS: 460,
  MAX_BEAMS: 120,         // 一次点击最多飞这么多束光：常规点击是「一颗星一束」
  /* 邻近星团的位置（星团坐标系）。B 阶段（把兄弟单元按填满空间的晶格铺开）会用到。
     换算系数 = 层间线性倍率 = sqrt(CLUSTERS)。
     注意：现在不要直接拿它来画「邻居的雾团」——按真实间距铺，61 个半径 1R 的雾团
     会把整屏糊成白色（实测亮像素 2,479 → 67,065）。原因是星团帧相对星海帧是个 22 倍
     放大镜，兄弟星团的真实半径和你一样大、中心只隔 1.77R。所以 B 必须重排布局，
     不能只是「把邻居画出来」。 */
  neighborClusters(maxR, maxN){
    const v = this.view;
    const arr = this.layout('sea', 'g' + v.galaxy + 's' + v.sea);
    const cur = arr[v.cluster];
    const out = [];
    if(!cur) return out;
    const K = Math.sqrt(CLUSTERS);
    const o = this.observer || {x:0, y:0};
    const cap = (maxR == null ? 8 : maxR) * RAD;
    for(let i=0;i<arr.length;i++){
      if(i === v.cluster) continue;
      const x = (arr[i].x - cur.x) * K;
      const y = (arr[i].y - cur.y) * K;
      const d = Math.hypot(x - o.x, y - o.y);
      if(d > cap) continue;
      out.push({ i, x, y, d, p:this.clusterProgress(v.sea, i) });
    }
    out.sort((a,b)=>a.d-b.d);
    return out.slice(0, maxN || 70);
  },

  /* 星团里已经点亮的星数 */
  litStars(sea, cluster){
    sea = sea == null ? this.view.sea : sea;
    cluster = cluster == null ? this.view.cluster : cluster;
    const p = this.clusterProgress(sea, cluster);
    return Math.min(STARS, Math.round(p * STARS));
  },

  /* ── 字形贴图 ───────────────────────────────────────────── */
  GLYPH_LEVELS: 10,
  /* 每种字形做 16 个变体：三个标记的相对角度、距离、粗细都不一样，
     否则所有星海／星团都长成同一个〝三个点排成三角〞。 */
  GLYPH_VARIANTS: 16,
  glyphs:{},

  buildGlyphs(){
    const PX = 56;
    /* 字形要读成「一个单元」，不是「几个并排的点」。
       所以主体永远在正中，其余是 0~3 颗贴得很近的小伴点，
       最远不超过 0.30 PX；进度用主体的亮度和尺寸表示。 */
    const SATS = [0,1,2,3,1,2,0,3,2,1,3,0,1,2,3,1];
    const MARK_LIMIT = PX * .30;
    const layout = (variant, vr)=>{
      const n = SATS[variant % SATS.length];
      const spin = vr() * TAU;
      const marks = [{ ox:(vr()-.5)*PX*.08, oy:(vr()-.5)*PX*.08, ang:variant*.7, scale:.94 + vr()*.16, body:true }];
      for(let i=0;i<n;i++){
        const ang = spin + i*TAU/Math.max(1,n) + (vr()-.5)*.6;
        const dist = PX*(.13 + vr()*.06);
        marks.push({ ox:Math.cos(ang)*dist, oy:Math.sin(ang)*dist, ang, scale:.40 + vr()*.20 });
      }
      return marks;
    };
    const mk = (type, variant) => {
      const vr = U.mulberry32(0x9e3779b9 ^ (variant*2654435761));
      const marks = layout(variant, vr);
      const arr = new Array(this.GLYPH_LEVELS);
      for(let l=0;l<this.GLYPH_LEVELS;l++){
        const p = l/(this.GLYPH_LEVELS-1);
        const c = document.createElement('canvas');
        c.width = c.height = PX;
        const x = c.getContext('2d');
        const cx = PX/2, cy = PX/2;
        for(let m=0;m<marks.length;m++){
          const mk0 = marks[m];
          // 主体很早就亮，伴点晚一点、一颗接一颗
          const lit = mk0.body
            ? U.clamp(p*1.3, 0, 1)
            : U.clamp((p - .34 - (m-1)*.16) / .22, 0, 1);
          const sc = mk0.scale;
          const col = lit > .02
            ? (lit < .5 ? U.mixHex('#6b88c4', '#8fd4ff', lit*2) : U.mixHex('#8fd4ff', '#ffe49e', (lit-.5)*2))
            : '#5c729e';
          x.globalAlpha = lit > .02 ? (.66 + .34*lit) : .60;
          x.strokeStyle = col;
          x.fillStyle = col;
          if(type === 'dot'){
            const r = (mk0.body ? 3.4 + lit*3.4 : 1.35 + lit*1.5) * sc;
            x.beginPath();
            x.arc(cx + mk0.ox, cy + mk0.oy, r, 0, TAU);
            x.fill();
            if(mk0.body && lit > .35){
              x.globalAlpha = .15*lit;
              x.beginPath();
              x.arc(cx, cy, (7.4 + lit*2.8)*sc, 0, TAU);
              x.fill();
              x.globalAlpha = .75*lit;
              x.fillStyle = '#ffffff';
              x.beginPath();
              x.arc(cx + mk0.ox, cy + mk0.oy, Math.max(1.1, r*.42), 0, TAU);
              x.fill();
            }
          } else if(type === 'dash'){
            const tx = -Math.sin(mk0.ang), ty = Math.cos(mk0.ang);
            const len = (mk0.body ? 5.2 + lit*3.4 : 2.2 + lit*1.6) * sc;
            x.lineWidth = (mk0.body ? 2.4 + lit*1.6 : 1.5 + lit*1.0) * sc;
            x.lineCap = 'round';
            x.beginPath();
            x.moveTo(cx + mk0.ox + tx*len, cy + mk0.oy + ty*len);
            x.lineTo(cx + mk0.ox - tx*len, cy + mk0.oy - ty*len);
            x.stroke();
            if(mk0.body && lit > .35){
              x.globalAlpha = .7*lit;
              x.fillStyle = '#ffffff';
              x.beginPath();
              x.arc(cx + mk0.ox, cy + mk0.oy, 1.5*sc, 0, TAU);
              x.fill();
            }
          } else {
            const r = mk0.body ? PX*(.16 + lit*.10) : PX*(.26 + lit*.05);
            x.lineWidth = (mk0.body ? 2.2 + lit*1.6 : 1.3 + lit*.9) * sc;
            x.lineCap = 'round';
            x.beginPath();
            x.arc(cx, cy, r, mk0.ang - .5, mk0.ang + .5);
            x.stroke();
          }
        }
        x.globalAlpha = 1;
        arr[l] = c;
      }
      return arr;
    };
    const types = ['dot','dash','arc'];
    for(const t of types){
      const set = new Array(this.GLYPH_VARIANTS);
      for(let v=0;v<this.GLYPH_VARIANTS;v++) set[v] = mk(t, v);
      this.glyphs[t] = set;
    }
  },

  glyphFor(layerId, variant){
    const L = this.layerDef(layerId);
    const set = this.glyphs[L.glyph === 'star' ? 'dot' : L.glyph] || this.glyphs.dot;
    const v = Math.abs(variant | 0) % this.GLYPH_VARIANTS;
    return (set[v] || set[0]);
  },
  glyphLevel(p){
    return U.clamp(Math.round(U.clamp(p,0,1) * (this.GLYPH_LEVELS-1)), 0, this.GLYPH_LEVELS-1);
  },

  /* ── 视口/统计 ──────────────────────────────────────────── */
  visibleCap(){ return this.visionFrac() * this.visionFrac(); },
  resetGalaxy(){
    const S = this._dat();
    S.seas = {};
    S.nodes = {};
    S.bits = {};
    S.dead = {};
    S.completion = {clusters:{}, seas:{}};
    S.galaxyOwn = 0;
    this.touch();
    this._stars.clear();
  },
  archiveGalaxy(){
    const S = this._dat();
    if(this.galaxyRemain() > 0 || (S.archived || [])[this.galaxyIndex()-1]) return S.galaxy;
    S.archived = S.archived || [];
    S.archived[this.galaxyIndex()-1] = true;
    S.galaxy = Math.min(GALAXIES, this.galaxyIndex() + 1);
    this.enterGalaxy();
    return S.galaxy;
  },
  enterGalaxy(){
    const S = this._dat();
    this._mv = null;
    this.view.layer = 'sea';
    this.view.galaxy = this.galaxyIndex();
    this.view.sea = 0;
    this.view.cluster = 0;
    this.resetGalaxy();
    this._layout.clear();
  }
};

function hashStr(s){
  let h = 2166136261;
  for(let i=0;i<s.length;i++){ h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h | 0;
}

G.Sky = Sky;
})();
