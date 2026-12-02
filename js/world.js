/*  World —— 一张画布上的统一坐标系
 *  ────────────────────────────────────────────────────────────
 *  以前每一层是"一屏一个容器"，层与层之间硬切。现在所有尺度共用一套世界坐标，
 *  相机只有一个 (x, y, zoom)，拖动/缩放都是连续的，屏幕上有多少个单元就画多少个。
 *
 *  长度的基本单位 = 星团内容半径 RAD（2,000 颗星铺在这个圆里）。
 *  每一层的子单元在父层坐标系里占据一个晶格格点（带确定性抖动）：
 *
 *      星团内容半径 RAD      = 1000
 *      星团晶格间距 CELL_C   = RAD / FILL
 *      星海内容半径 SEA_R    = sqrt(500/π) · CELL_C
 *      星海晶格间距 CELL_S   = SEA_R / FILL
 *      星系内容半径 GAL_R    = sqrt(200/π) · CELL_S
 *      星系晶格间距 CELL_G   = GAL_R / FILL
 *      宇宙半径     UNI_R    = sqrt(1000/π) · CELL_G
 *
 *  FILL = 内容半径 / 格间距。0.45 意味着相邻单元之间留了一半空隙——
 *  这正是"能同时看见好几个单元"的来源：一个星团占屏幕 1/4 时，四周还有 8 个。
 *
 *  任何一点都能一路问下去：哪个星系 → 哪个星海 → 哪个星团。
 *  账本（Sky）仍然只记 (sea, cluster) 索引，跟坐标完全解耦。
 *  ──────────────────────────────────────────────────────────── */
(function(){
const G = window.G, CFG = G.CFG;

const RAD = 1000;
const FILL = 0.45;

const CELL_C = RAD / FILL;
const SEA_R  = Math.sqrt(CFG.CLUSTERS_PER_SEA / Math.PI) * CELL_C;
const CELL_S = SEA_R / FILL;
const GAL_R  = Math.sqrt(CFG.SEAS_PER_GALAXY / Math.PI) * CELL_S;
const CELL_G = GAL_R / FILL;
const UNI_R  = Math.sqrt(CFG.GALAXIES_PER_UNIVERSE / Math.PI) * CELL_G;

const LEVELS = {
  galaxy:  { n:CFG.GALAXIES_PER_UNIVERSE, cell:CELL_G, content:GAL_R },
  sea:     { n:CFG.SEAS_PER_GALAXY,       cell:CELL_S, content:SEA_R },
  cluster: { n:CFG.CLUSTERS_PER_SEA,      cell:CELL_C, content:RAD   }
};

function hash2(a, b, c){
  let h = (a|0) * 374761393 + (b|0) * 668265263 + (c|0) * 2246822519;
  h = (h ^ (h >>> 13)) * 1274126177;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
function keyHash(key){
  let h = 0;
  for(let i=0;i<key.length;i++) h = (h * 131 + key.charCodeAt(i)) | 0;
  return h;
}

const World = {
  RAD, FILL, CELL_C, SEA_R, CELL_S, GAL_R, CELL_G, UNI_R, LEVELS,

  /* ── 晶格：取距离原点最近的 n 个格点 + 确定性抖动 ─────────── */
  _lat:new Map(),
  lattice(level, key){
    const lv = LEVELS[level];
    const id = level + '|' + key;
    const hit = this._lat.get(id);
    if(hit) return hit;
    const n = lv.n, cell = lv.cell;
    const span = Math.ceil(Math.sqrt(n)) + 2;
    const cells = [];
    for(let v=-span; v<=span; v++){
      for(let u=-span; u<=span; u++) cells.push({ u, v, w:u*u + v*v });
    }
    cells.sort((a,b)=> a.w - b.w || a.u - b.u || a.v - b.v);
    const out = new Float64Array(n * 2);
    const h = keyHash(key);
    for(let i=0;i<n;i++){
      const c = cells[i];
      out[i*2]   = c.u * cell + (hash2(c.u, c.v, h) - .5) * .62 * cell;
      out[i*2+1] = c.v * cell + (hash2(c.u, c.v, h + 977) - .5) * .62 * cell;
    }
    /* 每帧要用到：1 个星系晶格 + 视野里每个星海的晶格 + 当前星团的晶格。
       只留 10 份的话，缩到星海尺度时每帧都要重建几十份（每份上千个格点还要排序），
       帧时间直接翻几倍，画质跟着自动降级。 */
    if(this._lat.size > 96) this._lat.delete(this._lat.keys().next().value);
    this._lat.set(id, out);
    return out;
  },

  /* 本星系永远落在离宇宙原点最近的那个格点上：相机一开始就站在自己星系里 */
  _galLive:-1, _galArr:null,
  galaxyLattice(){
    const live = Math.max(1, (G.S.data && G.S.data.galaxy) | 0 || 1) - 1;
    if(this._galLive === live && this._galArr) return this._galArr;
    const arr = new Float64Array(this.lattice('galaxy', 'u'));
    let near = 0, bd = Infinity;
    for(let i=0;i<arr.length/2;i++){
      const d = arr[i*2]*arr[i*2] + arr[i*2+1]*arr[i*2+1];
      if(d < bd){ bd = d; near = i; }
    }
    if(near !== live && live < arr.length/2){
      const ax = arr[live*2], ay = arr[live*2+1];
      arr[live*2] = arr[near*2]; arr[live*2+1] = arr[near*2+1];
      arr[near*2] = ax; arr[near*2+1] = ay;
    }
    // 本星系精确落在宇宙原点：相机开局 (0,0) 就站在自己星系中央
    arr[live*2] = 0; arr[live*2+1] = 0;
    this._galArr = arr; this._galLive = live;
    return arr;
  },
  liveGalaxy(){ return Math.max(1, (G.S.data && G.S.data.galaxy) | 0 || 1); },
  liveGalaxyIdx(){ return this.liveGalaxy() - 1; },

  seaKey(g){ return 'g' + g; },
  clusterKey(g, s){ return 'g' + g + 's' + s; },
  seaLattice(g){ return this.lattice('sea', this.seaKey(g)); },
  clusterLattice(g, s){ return this.lattice('cluster', this.clusterKey(g, s)); },

  /* 父层坐标系里找最近的子单元 */
  nearestArr(arr, lx, ly){
    let best = -1, bd = Infinity, bx = 0, by = 0;
    for(let i=0;i<arr.length/2;i++){
      const dx = arr[i*2] - lx, dy = arr[i*2+1] - ly;
      const d = dx*dx + dy*dy;
      if(d < bd){ bd = d; best = i; bx = arr[i*2]; by = arr[i*2+1]; }
    }
    return { i:best, x:bx, y:by, d:best < 0 ? Infinity : Math.sqrt(bd) };
  },

  /* 给定世界坐标 → (galaxy, sea, cluster) 及各级的绝对位置 */
  locate(x, y){
    const gl = this.galaxyLattice();
    const g = this.nearestArr(gl, x, y);
    const gi = g.i;
    const gx = g.x, gy = g.y;
    const sl = this.seaLattice(gi);
    const s = this.nearestArr(sl, x - gx, y - gy);
    const sx = gx + s.x, sy = gy + s.y;
    const cl = this.clusterLattice(gi, s.i);
    const c = this.nearestArr(cl, x - sx, y - sy);
    const cx = sx + c.x, cy = sy + c.y;
    return {
      gi, si:s.i, ci:c.i,
      galaxy: gi + 1, sea: s.i, cluster: c.i,
      liveGalaxy: gi === this.liveGalaxyIdx(),
      gx, gy, sx, sy, cx, cy,
      d: Math.hypot(x - cx, y - cy)
    };
  },

  /* 一个星团在世界里的绝对位置 */
  clusterPos(sea, cluster){
    const gi = this.liveGalaxyIdx();
    const gl = this.galaxyLattice();
    const gx = gl[gi*2], gy = gl[gi*2+1];
    const sl = this.seaLattice(gi);
    const sx = gx + (sl[sea*2] || 0), sy = gy + (sl[sea*2+1] || 0);
    const cl = this.clusterLattice(gi, sea);
    return { x:sx + (cl[cluster*2] || 0), y:sy + (cl[cluster*2+1] || 0), gx, gy, sx, sy };
  },

  screenR(level, z){ return LEVELS[level].content * z; },
  cellPx(level, z){ return LEVELS[level].cell * z; },

  /* 清缓存（换星系时星海/星团的格点整体换掉） */
  clear(){ this._galArr = null; this._galLive = -1; }
};

G.World = World;
})();
