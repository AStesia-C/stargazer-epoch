(function(){
const G = window.G, CFG = G.CFG, U = G.U, Sky = G.Sky;

const Bus = {
  map:{},
  on(ev, fn){ (this.map[ev] = this.map[ev] || []).push(fn); return fn; },
  emit(ev, data){ const a = this.map[ev]; if(a) for(let i=0;i<a.length;i++) a[i](data); }
};
G.Bus = Bus;

/* Universe = Sky 的适配层。
 * 对外保留旧 API 的名字，内部全部走新的「稀疏树账本」。 */
const Universe = {
  sector: Sky.RAD,
  grid: 0,
  maxR: 1,
  visibleCap: 0,
  incomplete: null,
  incompleteAt: 0,

  get view(){ return Sky.view; },
  get data(){ return G.S.data; },

  /* ── 层 ─────────────────────────────────────────────────── */
  layer(id){ return Sky.layerDef(id); },
  layerOf(){ return Sky.layerDef(); },
  layerIndex(id){ return Sky.layerIndex(id || Sky.view.layer); },
  deeper(id){ return Sky.deeper(id); },
  shallower(id){ return Sky.shallower(id); },
  children(id){ return Sky.children(id); },

  /* 观测深度随科技解锁：层 → 需要的视野等级 */
  LAYER_VISION:{ cluster:1, sea:2, galaxy:4, universe:6 },
  layerUnlocked(id){
    return true;
  },
  viewLocked(){ return false; },   // 一张画布上没有「未解锁的层」了
  nextLayerLock(){
    const L = CFG.LAYERS;
    for(let i=L.length-1;i>=0;i--){
      if(!this.layerUnlocked(L[i].id)) return { id:L[i].id, see:L[i].see, need:this.LAYER_VISION[L[i].id] };
    }
    return null;
  },

  layerName(id){
    const L = Sky.layerDef(id);
    return L.see;
  },
  layerWho(id){
    const L = Sky.layerDef(id);
    return L.inWho;
  },
  layerUnitLabel(layer){
    const id = (layer && layer.id) || Sky.view.layer;
    const f = G.U.fmt;
    if(id === 'universe') return '1 星系 = ' + f(CFG.GALAXY_STARS) + ' 颗';
    if(id === 'galaxy')   return '1 星海 = ' + f(CFG.SEA_STARS) + ' 颗';
    if(id === 'sea')      return '1 星团 = ' + f(CFG.STARS_PER_CLUSTER) + ' 颗';
    return '1 光点 = 1 颗';
  },

  /* ── 账本 ───────────────────────────────────────────────── */
  observedTotal(){
    const S = G.S.data;
    const bonus = (S && S.dark && S.dark.d6) ? this.destroyedTotal() : 0;
    return Math.min(CFG.UNIVERSE_STARS, Sky.totals().universe + bonus);
  },
  currentObserved(){
    const S = G.S.data;
    const bonus = (S && S.dark && S.dark.d6) ? this.destroyedTotal() : 0;
    return Math.min(CFG.GALAXY_STARS, Sky.galaxyTotal() + bonus);
  },
  syncObserved(){
    const S = G.S.data;
    const t = this.observedTotal();
    const prev = S._obs || 0;
    if(t > prev) S.stats.totalObserved += t - prev;
    S._obs = t;
    S.observed = t;
    return t;
  },
  archivedCount(){ return Sky.archivedCount(); },
  galaxyIndex(){ return Sky.galaxyIndex(); },
  galaxyProgress(){ return Sky.galaxyProgress(); },
  galaxyProgressAt(g){ return Sky.galaxyProgressAt(g); },
  galaxyFull(){ return Sky.galaxyRemain() <= 0; },
  galaxyRemain(){ return Sky.galaxyRemain(); },
  seaRemain(s){ return Sky.seaRemain(s); },
  starsLeft(){ return CFG.GALAXY_STARS - Sky.galaxyTotal(); },

  visionFrac(){ return Sky.visionFrac(); },
  progress(i){ return Sky.childProgress(i); },
  childProgress(i){ return Sky.childProgress(i); },
  clusterProgress(s,c){ return Sky.clusterProgress(s,c); },
  seaProgress(s){ return Sky.seaProgress(s); },
  childRemain(i){ return Sky.childRemain(i); },
  stars(sea, cluster){ return Sky.stars(sea, cluster); },
  litStars(sea, cluster){ return Sky.litStars(sea, cluster); },

  countUnlocked(){ return CFG.CLUSTERS_PER_SEA; },

  /* 视野里一次最多能看见多少颗（决定 clickPct 这类"按可见量"的系数） */
  computeVisibleCap(){
    const reach = Sky.reachRadius();
    const cells = Math.max(1, Math.PI * (reach / (G.World ? G.World.CELL_C : 2222)) ** 2);
    this.visibleCap = Math.min(CFG.CLUSTERS_PER_SEA, cells) * CFG.STARS_PER_CLUSTER;
    return this.visibleCap;
  },

  /* 离点击点最近的一颗星（"红矮星 ×5"这种浮动提示用） */
  nearestStar(wx, wy, maxDist){
    const loc = G.World.locate(wx, wy);
    if(!loc.liveGalaxy) return null;
    const arr = Sky.stars(loc.si, loc.ci);
    let best = -1, bd = (maxDist == null ? 1e9 : maxDist) ** 2;
    for(let i=0;i<arr.length;i++){
      const dx = loc.cx + arr[i].x - wx, dy = loc.cy + arr[i].y - wy;
      const d = dx*dx + dy*dy;
      if(d < bd){ bd = d; best = i; }
    }
    if(best < 0) return null;
    const st = arr[best];
    return { i:best, star:{ wx:loc.cx + st.x, wy:loc.cy + st.y, type:st.type }, dist:Math.sqrt(bd) };
  },

  /* 观测点附近一颗已经点亮的星（用于"看哪儿"的视觉锚点） */
  randomLitStar(cx, cy, spread){
    const loc = G.World.locate(cx || 0, cy || 0);
    if(!loc.liveGalaxy) return null;
    const arr = Sky.stars(loc.si, loc.ci);
    const indices = arr.map((_,i)=>i).filter(i=>Sky.starLit(loc.si,loc.ci,i));
    if(!indices.length) return null;
    const st = arr[indices[(Math.random() * indices.length) | 0]];
    return { x:loc.cx + st.x, y:loc.cy + st.y };
  },

  /* 本星海里还没满的星团。用来判"这一片星海是不是都记录完了" */
  ensureIncomplete(){
    if(!this.incomplete || U.now() - this.incompleteAt > 500){
      const sea = Sky.view.sea | 0;
      const out = [];
      for(let i=0;i<CFG.CLUSTERS_PER_SEA;i++){
        if(Sky.clusterProgress(sea, i) < 1 - 1e-9) out.push(i);
      }
      this.incomplete = out;
      this.incompleteAt = U.now();
    }
    return this.incomplete;
  },
  rebuildIncomplete(){ this.incomplete = null; return this.ensureIncomplete(); },

  /* 记录：唯一入口。返回 hits，供视觉层使用 */
  record(wx, wy, amount, opts){
    const before = this.observedTotal();
    const res = Sky.recordNear(wx, wy, amount, opts);
    if(res.added > 0){
      this.syncObserved();
      if(G.Econ) G.Econ.noteObserved();
      res.completions = this.afterRecord();
      if(Sky.galaxyRemain() <= 0) Bus.emit('galaxyFull');
    }
    res.before = before;
    return res;
  },

  /* 完成度只用于纪录与反馈；研究改由历史登记里程碑发放 */
  afterRecord(){
    const S = this.data;
    const paid = S.completion || (S.completion = {clusters:{}, seas:{}});
    const before = paid.count || 0;
    let clusters = 0, seas = 0, last = null;
    for(const key in S.nodes){
      const [sea, cluster] = key.split(':').map(Number);
      if(paid.seas[sea] || paid.clusters[key] || S.nodes[key] < CFG.STARS_PER_CLUSTER) continue;
      paid.clusters[key] = true; clusters++;
      last = {sea, cluster};
    }
    for(let sea=0;sea<CFG.SEAS_PER_GALAXY;sea++){
      if(paid.seas[sea] || Sky.seaRemain(sea) > 0) continue;
      let credited = 0;
      for(const key in paid.clusters){
        if(+key.split(':')[0] !== sea) continue;
        credited++; delete paid.clusters[key];
      }
      clusters += CFG.CLUSTERS_PER_SEA - credited;
      paid.seas[sea] = true; seas++;
    }
    paid.count = before + clusters;
    if(clusters){
      const p = last ? G.World.clusterPos(last.sea, last.cluster) : Sky.observer;
      Bus.emit(seas ? 'seaComplete' : 'clusterComplete', {count:clusters, seas, x:p.x, y:p.y});
    }
    return {clusters, seas, research:0};
  },

  /* 兼容旧调用：observeAt 等 */
  observeAt(x, y, amount){ return this.record(x, y, amount); },
  observeConstellation(x, y, amount){ return this.record(x, y, amount); },
  observeArea(x, y, amount){ return this.record(x, y, amount); },
  lightNear(){ return []; },

  /* 被动产出：往镜头附近的子单元落 */
  allocate(dps, dt, cx, cy){
    if(dps <= 0 || dt <= 0) return { added:0, overflow:0, completions:[] };
    const S = this.data;
    const budget = dps * dt + (S.passiveCarry || 0);
    const amount = Math.floor(budget + 1e-9);
    S.passiveCarry = Math.max(0, budget - amount);
    if(!amount) return {added:0, overflow:0, completions:[]};
    let p = {x:cx || 0, y:cy || 0};
    if(!G.World.locate(p.x,p.y).liveGalaxy) p = G.World.clusterPos(0,0);
    const res = this.record(p.x, p.y, amount, {child:true, passive:true});
    return {added:res.added, overflow:res.overflow || 0, completions:[], hits:res.hits};
  },
  deepestUnlocked(){
    const L = CFG.LAYERS;
    for(let i=L.length-1;i>=0;i--) if(this.layerUnlocked(L[i].id)) return L[i].id;
    return 'cluster';
  },

  /* ── 熄灭（暗科技） ─────────────────────────────────────── */
  destroyedTotal(){
    const d = G.S.data.dead || {};
    let t = 0;
    for(const k in d) t += d[k] | 0;
    return t;
  },
  destroyedRatio(){
    const alive = this.currentObserved();
    const dead = this.destroyedTotal();
    return U.clamp(dead / Math.max(1e-9, alive + dead), 0, 1);
  },
  deadRatio(i){
    const S = G.S.data;
    const v = Sky.view, L = Sky.layerDef();
    if(L.id === 'sea') return U.clamp(((S.dead||{})[v.sea + ':' + i] | 0) / CFG.STARS_PER_CLUSTER, 0, 1);
    if(L.id === 'galaxy'){
      let t = 0;
      const d = S.dead || {};
      const pre = i + ':';
      for(const k in d) if(k.slice(0, k.indexOf(':')) === String(i)) t += d[k] | 0;
      return U.clamp(t / CFG.SEA_STARS, 0, 1);
    }
    if(L.id === 'cluster') return U.clamp(((S.dead||{})[v.sea + ':' + v.cluster] | 0) / CFG.STARS_PER_CLUSTER, 0, 1);
    return 0;
  },
  extinguishAt(sea, cluster, amount){
    const S = G.S.data;
    if(amount <= 0) return 0;
    Sky.materialize(sea, cluster);
    const take = Math.min(Math.floor(amount), Sky.clusterOwn(sea, cluster));
    if(take <= 0) return 0;
    const key = sea + ':' + cluster;
    S.dead = S.dead || {};
    S.dead[key] = (S.dead[key] | 0) + take;
    let left = take;
    for(let i=CFG.STARS_PER_CLUSTER-1;i>=0 && left>0;i--){
      if(Sky.starLit(sea,cluster,i) && Sky.unmarkStar(sea,cluster,i)) left--;
    }
    this.syncObserved();
    return take;
  },
  extinguishNear(wx, wy, amount){
    const W = G.World;
    const loc = W.locate(wx, wy);
    if(!loc.liveGalaxy) return [];
    const hits = [];
    let left = amount;
    const list = Sky.orderedClusters(loc.si, loc.sx, loc.sy, wx - loc.sx, wy - loc.sy, -1);
    for(const i of list){
      if(left <= 0) break;
      if(Sky.clusterStars(loc.si, i) <= 0) continue;
      const got = this.extinguishAt(loc.si, i, left);
      if(got > 0){
        const p = W.clusterPos(loc.si, i);
        hits.push({ i, x:p.x, y:p.y, d:got, type:i % CFG.STAR_TYPES.length });
        left -= got;
      }
    }
    return hits;
  },
  reviveAll(){ return this.reviveSome(this.destroyedTotal()); },
  reviveSome(amount){
    const S = G.S.data, d = S.dead || {};
    let left = Math.max(0,Math.floor(amount)), back = 0;
    for(const k in d){
      if(left <= 0) break;
      const [sea, cluster] = k.split(':').map(Number);
      const take = Sky.addCluster(sea,cluster,Math.min(d[k],left));
      d[k] -= take;
      if(d[k] <= 0) delete d[k];
      back += take; left -= take;
    }
    if(back > 0) this.syncObserved();
    return back;
  },

  /* ── 星系 / 存档 ────────────────────────────────────────── */
  visionRing(){ return Sky.visionFrac(); },
  ring(x, y){ return 0; },
  cap(){ return CFG.STARS_PER_CLUSTER; },
  get(i){ return Sky.childProgress(i) * CFG.STARS_PER_CLUSTER; },
  key(x, y){ return x + ',' + y; },
  sectorAtWorld(wx, wy){ return { x: Sky.nearest(wx, wy, 1e9), y:0 }; },

  archiveGalaxy(){
    Sky.archiveGalaxy();
    this.incomplete = null;
    this.computeVisibleCap();
    this.syncObserved();
    return G.S.data.galaxy;
  },
  resetRun(){
    const S = G.S.data;
    S.dust = 0;
    S.research = 0;
    S.dead = {};
    S.darkMatter = 0;
    S.warnStage = 0;
    S.vision = 1;
    CFG.BUILDINGS.forEach(b=>S.buildings[b.id]=0);
    CFG.MEGAS.forEach(m=>S.megas[m.id]=0);
    S.upgrades = {};
    S.tech = {};
    S.anchors = [];
    S.buffs = [];
    S.combo = 0;
    S.comboT = 0;
    S.dead = {};
    Sky.resetGalaxy();
    Sky.view.sea = 0;
    Sky.view.cluster = 0;
    Sky._layout.clear();
    this.computeVisibleCap();
    this.syncObserved();
  },
  enterGalaxy(){ Sky.enterGalaxy(); this.incomplete = null; }
};

G.Universe = Universe;
})();
