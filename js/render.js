(function(){
const G = window.G, CFG = G.CFG, U = G.U, Uni = G.Universe, Sky = G.Sky, World = G.World;

const RAD = Sky.RAD;
const TAU = Math.PI * 2;

function mkSprite(color, core, size, soft){
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const x = c.getContext('2d');
  const g = x.createRadialGradient(size/2, size/2, 0, size/2, size/2, size/2);
  g.addColorStop(0, core);
  g.addColorStop(.11, core);
  g.addColorStop(.22, color);
  g.addColorStop(.46, U.rgba(color, soft == null ? .28 : soft));
  g.addColorStop(1, U.rgba(color, 0));
  x.fillStyle = g;
  x.fillRect(0,0,size,size);
  return c;
}

const Renderer = {
  canvas:null, ctx:null, w:0, h:0, dpr:1, cx:0, cy:0,
  cam:{x:0, y:0, zoom:.2},
  target:{x:0, y:0, zoom:.2},
  layer:'sea',
  ready:false,
  quality:1,
  time:0,
  chapter:-1,
  bg:null,
  sprites:{},
  starSprite:null,
  dimStar:null,
  haze:null,
  effects:{ripples:[], sparks:[], floats:[], waves:[], dust:[], rings:[], bolts:[]},
  meteors:[],
  drag:null,
  pointers:new Map(),
  pinch:null,
  hover:null,
  onTap:null,
  anim:null,
  trans:null,
  burst:null,
  waveFx:null,
  lastTap:null,
  initialized:false,
  glyphWorldCache:{},

  /* ── 初始化 ─────────────────────────────────────────────── */
  init(canvas){
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', {alpha:false});
    /* 地址后面加 ?diag=1 会在画面左下角显示实时渲染参数，
       用来排查「某个方向上不亮」这类只能在现场看到的问题。 */
    this.diagOn = typeof location !== 'undefined' && /[?&]diag=1/.test(location.search || '');
    this.syncLayer();
    this.buildSprites();
    if(!Sky.glyphs.dot) Sky.buildGlyphs();
    this.resize();
    this.bind();
    this.boot();
    this.initialized = true;
  },

  /* 开局站在某个星团中央，标准视角 */
  boot(){
    const loc = World.locate(0, 0);
    const p = World.clusterPos(Math.max(0, loc.si), Math.max(0, loc.ci));
    this.cam.x = this.target.x = p.x;
    this.cam.y = this.target.y = p.y;
    this.cam.zoom = this.target.zoom = this.fitZoom();
    this.clampCam();
    this.syncView();
  },

  syncLayer(){
    this.layer = Sky.view.layer || 'cluster';
  },

  buildSprites(){
    CFG.STAR_TYPES.forEach(t=>{
      this.sprites[t.id] = mkSprite(t.color, t.core, 64, t.id === 'black' ? .52 : .32);
    });
    this.sprites.dead = mkSprite('#e03e52', '#4a0a12', 64, .45);
    this.starSprite = mkSprite('#ffffff', '#ffffff', 32, .55);
    this.haze = mkSprite('#4e82d8', '#dfeaff', 128, .20);
    this.ringSprite = mkSprite('#ffd36b', '#fff4cf', 128, .20);
    /* 高层单元的色调变体：不同星海／星系拥有丰富深空色盘 */
    const tints = ['#4e86e4', '#3ec6cc', '#8f70e6', '#e09052', '#d46288'];
    this.hazeTint = tints.map(c=>mkSprite(c, '#eaf4ff', 128, .21));
    this.ringTint = tints.map(c=>mkSprite(c, '#fff4cf', 128, .20));
  },

  resize(){
    if(!this.canvas) return;
    const app = document.getElementById('app');
    /* 记下改尺寸之前的"标准视角"，改完按同一个相对倍率还原：
       不然窗口一拖动/手机一旋转，玩家已经推近的镜头就被打回 fitZoom。 */
    const prevFit = this.initialized ? this.fitZoom() : 0;
    const prevRatio = prevFit ? this.cam.zoom / prevFit : 1;
    this.w = app.clientWidth;
    this.h = app.clientHeight;
    this.dpr = Math.min(window.devicePixelRatio || 1, 1.75);
    this.canvas.width = Math.floor(this.w * this.dpr);
    this.canvas.height = Math.floor(this.h * this.dpr);
    this.canvas.style.width = this.w + 'px';
    this.canvas.style.height = this.h + 'px';
    this.cx = this.w / 2;
    this.cy = this.h * .50;
    this.buildBackground();
    if(this.initialized){
      const z = U.clamp(this.fitZoom() * prevRatio, this.zMin(), this.zMax());
      this.cam.zoom = this.target.zoom = z;
      this.clampCam();
    }
  },

  /* ── 相机 ───────────────────────────────────────────────── */
  /* 一个星团占屏幕 42% 时的缩放。这是"标准视角"，也是各 LOD 的基准 */
  fitZoom(){
    return (Math.min(this.w, this.h) * .42) / World.RAD;
  },
  /* 视野等级（1..6）：决定能推多近、能拉多远 */
  vision(){ return CFG.VISIONS[U.clamp(G.S.data.vision|0 || 1, 1, CFG.VISIONS.length) - 1]; },
  zMin(){
    const v = this.vision();
    const span = v.out == null ? World.UNI_R : World.SEA_R * v.out;
    return (Math.min(this.w, this.h) * .30) / span;
  },
  /* 推近上限固定 3×：靠近看清细节不需要科技，也不该弹出解锁提示 */
  zMax(){ return this.fitZoom() * CFG.ZOOM_IN_MAX; },
  /* 屏幕上 1 个世界单位 = 多少像素（就是 zoom），保留这个名字便于阅读 */
  scale(){ return this.cam.zoom; },

  /* 世界 → 屏幕。先减相机再乘缩放：坐标到 1e7 量级时这一步决定精度 */
  scr(wx, wy){
    const z = this.cam.zoom;
    return { x: (wx - this.cam.x) * z + this.cx,
             y: (wy - this.cam.y) * z + this.cy };
  },
  world(sx, sy){
    const z = this.cam.zoom;
    return { x: (sx - this.cx) / z + this.cam.x,
             y: (sy - this.cy) / z + this.cam.y };
  },
  /* 屏幕上一段世界长度对应多少像素 */
  px(worldLen){ return worldLen * this.cam.zoom; },

  /* 相机能待的地方。
     每一层的单元只铺在父层的一张有限圆盘里（见 world.js 的晶格），圆盘外面一个单元都没有。
     以前相机只夹缩放、不夹位置，可以拖到圆盘外 —— 屏幕上就会出现一条
     「星点到此为止」的直边，看上去就是半边星空没点亮。

     选圆盘的方式：从细到粗，取第一张装得下整个画面的圆盘（半对角线）。
     夹的半径再减去半个画面，圆盘的边就永远落在屏幕外（或只剩一小条），
     而镜头拉近时半对角线变小、可活动范围自然变大，边缘单元仍然够得着。 */
  camDisc(){
    const z = this.cam.zoom;
    const half = Math.hypot(this.w, this.h) * .5 / z;
    const loc = World.locate(this.cam.x, this.cam.y);
    let d;
    if(World.SEA_R > half * 1.15)      d = { x:loc.sx, y:loc.sy, r:World.SEA_R };
    else if(World.GAL_R > half * 1.15) d = { x:loc.gx, y:loc.gy, r:World.GAL_R };
    else                              d = { x:0, y:0, r:World.UNI_R };
    d.half = half;
    d.lim = Math.max(d.r * .3, d.r - half * .9);
    return d;
  },
  clampCam(){
    this.cam.zoom = U.clamp(this.cam.zoom, this.zMin(), this.zMax());
    const d = this.camDisc(), lim = d.lim;
    const pull = (o)=>{
      const dx = o.x - d.x, dy = o.y - d.y, m = Math.hypot(dx, dy);
      if(m > lim){ o.x = d.x + dx / m * lim; o.y = d.y + dy / m * lim; }
    };
    pull(this.cam);
    if(this.target) pull(this.target);
    // 观测点 = 相机；视野半径以它为圆心
    Sky.observer = { x:this.cam.x, y:this.cam.y };
  },

  tickCamera(dt){
    if(!this.drag && !this.pinch){
      const k = 1 - Math.exp(-dt * 10);
      this.cam.x = U.lerp(this.cam.x, this.target.x, k);
      this.cam.y = U.lerp(this.cam.y, this.target.y, k);
      this.cam.zoom = Math.exp(U.lerp(Math.log(this.cam.zoom), Math.log(this.target.zoom), k));
    }
    this.clampCam();
    this.syncView();
  },

  /* 相机位置 → Sky.view（账本层用得到"我现在在哪个星海/星团"） */
  _locAt:null,
  syncView(){
    const loc = World.locate(this.cam.x, this.cam.y);
    this._locAt = loc;
    Sky.view.galaxy = loc.galaxy > 0 ? loc.galaxy : 1;
    Sky.view.sea = Math.max(0, loc.sea);
    Sky.view.cluster = Math.max(0, loc.ci);
    Sky.view.layer = this.bandId();
    Sky.unitLevel = this.unitLevel();
    this.layer = Sky.view.layer;
  },

  /* 你现在指得准的最小单元。决定"一击铺满整个单元"的那一档门槛 */
  unitLevel(){
    const z = this.cam.zoom;
    if(World.RAD * z > 3.4) return 'cluster';
    if(World.SEA_R * z > 3.4) return 'sea';
    return 'galaxy';
  },

  /* 当前处在哪个尺度带（只影响 HUD 文案与账本默认目标） */
  /* 某个缩放值落在哪个尺度带 */
  bandIdAt(z){
    if(World.RAD * z > 240) return 'star';
    if(World.RAD * z > 26) return 'cluster';
    if(World.SEA_R * z > 26) return 'sea';
    if(World.GAL_R * z > 26) return 'galaxy';
    return 'universe';
  },
  bandId(){
    const z = this.cam.zoom;
    if(World.RAD * z > 240) return 'star';
    if(World.RAD * z > 26) return 'cluster';
    if(World.SEA_R * z > 26) return 'sea';
    if(World.GAL_R * z > 26) return 'galaxy';
    return 'universe';
  },

  zoomBy(f){ this.zoomAt(this.cx, this.cy, this.cam.zoom * f); },

  flyTo(x, y, zoom, dur){
    this.target.x = x; this.target.y = y;
    this.target.zoom = U.clamp(zoom, this.zMin(), this.zMax());
    this.cam.x = x; this.cam.y = y;
    this.cam.zoom = this.target.zoom;
  },
  followVision(){ this.flyTo(0, 0, this.fitZoom()); },

  /* ── 层切换 ─────────────────────────────────────────────── */
  /* 把某个星团对准屏幕中央并推到标准视角 */
  focusCluster(sea, cluster, dur){
    const p = World.clusterPos(sea, cluster);
    this.cam.x = this.target.x = p.x;
    this.cam.y = this.target.y = p.y;
    this.trans = null;
    this.clampCam();
    this.syncView();
  },
  focusWorld(x, y, zoom){
    this.cam.x = this.target.x = x;
    this.cam.y = this.target.y = y;
    if(zoom) this.cam.zoom = this.target.zoom = U.clamp(zoom, this.zMin(), this.zMax());
    this.clampCam();
    this.syncView();
  },
  /* 兼容旧调用：把视角拉回「本星系里你现在应该待的地方」 */
  setView(){
    const loc = World.locate(this.cam.x, this.cam.y);
    if(!loc.liveGalaxy || !isFinite(loc.si)) this.focusWorld(0, 0, this.fitZoom());
    else this.focusCluster(Math.max(0, loc.si), Math.max(0, loc.ci));
  },

  setVision(){
    this.cam.zoom = this.target.zoom = this.fitZoom();
    this.buildBackground();
  },

  /* ── 输入 ───────────────────────────────────────────────── */
  bind(){
    const cv = this.canvas;
    const pos = (e)=>{
      const r = cv.getBoundingClientRect();
      return {x:e.clientX - r.left, y:e.clientY - r.top};
    };
    cv.addEventListener('pointerdown', (e)=>{
      if(e.button !== undefined && e.button !== 0) return;
      try{ cv.setPointerCapture(e.pointerId); }catch(err){}
      const p = pos(e);
      this.pointers.set(e.pointerId, p);
      G.Audio && G.Audio.resume && G.Audio.resume();
      if(this.pointers.size === 1){
        this.drag = {sx:p.x, sy:p.y, moved:0, t:U.now(), camx:this.cam.x, camy:this.cam.y};
        this.target.x = this.cam.x; this.target.y = this.cam.y; this.target.zoom = this.cam.zoom;
      } else if(this.pointers.size === 2){
        const pts = [...this.pointers.values()];
        this.pinch = {d:Math.hypot(pts[0].x-pts[1].x, pts[0].y-pts[1].y), z:this.cam.zoom};
        this.drag = null;
      }
    });
    cv.addEventListener('pointermove', (e)=>{
      const p = pos(e);
      this.hover = p;
      if(this.pointers.has(e.pointerId)) this.pointers.set(e.pointerId, p);
      if(this.pointers.size === 2 && this.pinch){
        const pts = [...this.pointers.values()];
        const d = Math.hypot(pts[0].x-pts[1].x, pts[0].y-pts[1].y);
        this.zoomAt((pts[0].x+pts[1].x)/2, (pts[0].y+pts[1].y)/2, this.pinch.z * (d/Math.max(1,this.pinch.d)));
        return;
      }
      if(this.drag){
        const dx = p.x - this.drag.sx, dy = p.y - this.drag.sy;
        this.drag.moved = Math.max(this.drag.moved, Math.hypot(dx, dy));
        if(this.drag.moved > 6){
          this.cam.x = this.drag.camx - dx / this.cam.zoom;
          this.cam.y = this.drag.camy - dy / this.cam.zoom;
          this.target.x = this.cam.x; this.target.y = this.cam.y;
          this.clampCam();
        }
      }
    });
    const up = (e)=>{
      const p = pos(e);
      this.pointers.delete(e.pointerId);
      if(this.pointers.size < 2) this.pinch = null;
      if(this.drag){
        const d = this.drag;
        this.drag = null;
        if(d.moved < 9 && U.now() - d.t < 420) this.handleTap(p.x, p.y);
      }
    };
    cv.addEventListener('pointerup', up);
    cv.addEventListener('pointercancel', (e)=>{
      this.pointers.delete(e.pointerId);
      this.pinch = null; this.drag = null;
    });
    cv.addEventListener('wheel', (e)=>{
      e.preventDefault();
      const p = pos(e);
      this.zoomAt(p.x, p.y, this.cam.zoom * Math.exp(-e.deltaY * .0018));
    }, {passive:false});
    cv.addEventListener('dblclick', (e)=>e.preventDefault());
  },

  transActive(){ return false; },

  zoomAt(sx, sy, zoom){
    /* 撞天花板：已经在上限还继续往外推，或者一步就想冲出边界 */
    const lo = this.zMin(), hi = this.zMax();
    const atHi = this.cam.zoom >= hi * (1 - 1e-6);
    const atLo = this.cam.zoom <= lo * (1 + 1e-6);
    if(this.onZoomCap){
      if(zoom > hi * 1.6 || (zoom > hi * 1.02 && atHi)) this.onZoomCap('in');
      else if(zoom < lo * .62 || (zoom < lo * .98 && atLo)) this.onZoomCap('out');
    }
    const before = this.world(sx, sy);
    this.cam.zoom = U.clamp(zoom, this.zMin(), this.zMax());
    const after = this.world(sx, sy);
    this.cam.x += before.x - after.x;
    this.cam.y += before.y - after.y;
    this.target.x = this.cam.x; this.target.y = this.cam.y;
    this.target.zoom = this.cam.zoom;
    this.clampCam();
  },

  handleTap(sx, sy){
    // 双击不再用来"进入"：连续点击是核心操作（8 cps），任何手势都不能吃掉它。
    // 推近靠滚轮/双指；缩小靠层名按钮。
    const wp = this.world(sx, sy);
    const loc = World.locate(wp.x, wp.y);
    if(this.onTap) this.onTap(wp.x, wp.y, sx, sy, loc);
  },

  flashRecord(hits, sx, sy, color){
    if(!hits || !hits.length) return;
    const layer = this.layer;
    this.waveFx = {t0:U.now(), ox:0, oy:0, hits};
    const sparkN = hits.length > 12 ? 1 : 3;
    for(const h of hits){
      const s = layer === 'cluster' ? {x:sx, y:sy} : this.scr(h.x || 0, h.y || 0);
      this.addSpark(s, color || '#9fd0ff', sparkN);
    }
  },

  addRipple(sx, sy, color){
    this.effects.ripples.push({x:sx, y:sy, r:2, max:52 + Math.random()*26, life:0, maxLife:.55, color});
  },
  addShock(sx, sy, color, power){
    this.effects.waves.push({x:sx, y:sy, r:6, max:110 * (power||1), life:0, maxLife:.7, color});
  },
  addSpark(s, color, n){
    n = n || 4;
    if(G.S.data.settings.reduceFx) n = Math.max(1, Math.ceil(n*.5));
    for(let i=0;i<n;i++){
      const a = Math.random()*TAU, sp = 20 + Math.random()*90;
      this.effects.sparks.push({x:s.x, y:s.y, vx:Math.cos(a)*sp, vy:Math.sin(a)*sp - 20,
        life:0, maxLife:.45 + Math.random()*.5, color, size:1 + Math.random()*2});
    }
  },
  addFloat(sx, sy, text, color, size){
    if(this.effects.floats.length > 18) this.effects.floats.shift();
    this.effects.floats.push({x:sx + (Math.random()-.5)*10, y:sy, text, color:color||'#eaf2ff', size:size||14,
      life:0, maxLife:1.05, vy:-46 - Math.random()*18});
  },
  addRing(wx, wy, color, max){
    this.effects.rings.push({wx, wy, r:6, max:max||46, life:0, maxLife:.9, color:color||'#ffd36b'});
  },
  addBolt(wx1, wy1, wx2, wy2, delay, typeIdx, head, dead){
    if(this.effects.bolts.length >= 1200) this.effects.bolts.splice(0, this.effects.bolts.length - 1199);
    const a = this.scr(wx1, wy1), b = this.scr(wx2, wy2);
    const type = CFG.STAR_TYPES[typeIdx || 0];
    this.effects.bolts.push({x1:a.x, y1:a.y, x2:b.x, y2:b.y, t0:U.now() + (delay||0),
      dur: head ? 360 : 260, color: dead ? '#d9364a' : type.color,
      sprite: dead ? 'dead' : type.id, rippled:false, head:!!head, dead:!!dead});
  },
  addSectorBurst(wx, wy, color){
    const s = this.scr(wx, wy);
    if(s.x < -80 || s.x > this.w + 80 || s.y < -80 || s.y > this.h + 80) return;
    this.addShock(s.x, s.y, color, .8);
    for(let i=0;i<10;i++){
      const a = Math.random()*TAU, sp = 30 + Math.random()*120;
      this.effects.sparks.push({x:s.x, y:s.y, vx:Math.cos(a)*sp, vy:Math.sin(a)*sp,
        life:0, maxLife:.5 + Math.random()*.6, color, size:1.4 + Math.random()*2});
    }
  },

  spawnMeteor(){
    const fromLeft = Math.random() < .55;
    const y0 = this.h * .30 + Math.random() * this.h * .42;
    const speed = 300 + Math.random()*170;
    const ang = (fromLeft ? .12 : Math.PI - .12) + (Math.random()-.5)*.16;
    const gold = Math.random() < .22;
    const dark = !gold && Math.random() < .06;
    this.meteors.push({
      x: fromLeft ? -40 : this.w + 40, y: y0,
      vx: Math.cos(ang)*speed, vy: Math.sin(ang)*speed*.32,
      life:0, maxLife: 4.4, gold, dark
    });
    G.Audio && G.Audio.meteor && G.Audio.meteor();
  },
  hitMeteor(sx, sy){
    for(let i=this.meteors.length-1;i>=0;i--){
      const m = this.meteors[i];
      if(Math.hypot(m.x-sx, m.y-sy) < 48){
        this.meteors.splice(i,1);
        this.addShock(sx, sy, m.gold ? '#ffd36b' : '#9fd0ff', 1.3);
        for(let k=0;k<18;k++){
          const a = Math.random()*TAU, sp = 40+Math.random()*160;
          this.effects.sparks.push({x:sx,y:sy,vx:Math.cos(a)*sp,vy:Math.sin(a)*sp,life:0,
            maxLife:.6+Math.random()*.6,color:m.gold?'#ffd36b':'#9fd0ff',size:1.5+Math.random()*2});
        }
        return m;
      }
    }
    return null;
  },

  universeAt(wx, wy){
    const loc = World.locate(wx, wy);
    if(loc.galaxy <= 0) return null;
    return { i:loc.gi, galaxy:loc.galaxy };
  },

  /* HUD 上的尺度名：现在是"你正处在哪个尺度带"，不是"哪一层容器" */
  BANDS:{
    star:    { name:'恒星', unit:'1 光点 = 1 颗', sub:'星团内部' },
    cluster: { name:'星团', unit:'一簇 = 2,000 颗', sub:'星海里' },
    sea:     { name:'星海', unit:'一片 = 100 万颗', sub:'星系里' },
    galaxy:  { name:'星系', unit:'一旋 = 2 亿颗', sub:'宇宙里' },
    universe:{ name:'宇宙', unit:'全部 2,000 亿颗', sub:'视野极限' }
  },
  layerInfo(){
    const id = this.bandId();
    const b = this.BANDS[id] || this.BANDS.cluster;
    return { layer:{ id, name:b.name, sub:b.sub }, unit:b.unit };
  },

  bursts:null,
  burstFor(sea, cluster){
    const b = this.bursts;
    if(!b) return null;
    for(let i=0;i<b.length;i++) if(b[i].sea === sea && b[i].cluster === cluster) return b[i];
    return null;
  },
  /* 登记了哪几颗星、各自什么时候亮：一张按星索引的表，0 = 不排队 */
  setBursts(res, sx, sy){
    const t0 = U.now();
    const list = (this.bursts || []).filter(b=>t0 < b.until);
    for(const b of (res.blocks || [])){
      const n = b.idx.length;
      if(!n) continue;
      let entry = list.find(w=>w.sea === b.sea && w.cluster === b.cluster);
      if(!entry){
        entry = {sea:b.sea, cluster:b.cluster, at:new Float64Array(CFG.STARS_PER_CLUSTER), t0, until:t0};
        list.push(entry);
      }
      for(let k=0;k<n;k++){
        entry.at[b.idx[k]] = t0 + b.at[k] - entry.t0;
        entry.until = Math.max(entry.until,t0 + b.at[k] + 620);
      }
    }
    this.bursts = list.length ? list : null;
  },

  /* ── 更新 ───────────────────────────────────────────────── */
  update(dt){
    this.tickCamera(dt);
    this.time += dt;
    const E = this.effects;
    if(this.bursts){
      this.bursts = this.bursts.filter(b=>U.now() < b.until);
      if(!this.bursts.length) this.bursts = null;
    }
    if(this.waveFx && U.now() - this.waveFx.t0 > 900) this.waveFx = null;
    for(let i=E.ripples.length-1;i>=0;i--){
      const r=E.ripples[i]; r.life+=dt; r.r=U.lerp(2,r.max,U.easeOutCubic(r.life/r.maxLife));
      if(r.life>=r.maxLife) E.ripples.splice(i,1);
    }
    for(let i=E.waves.length-1;i>=0;i--){
      const r=E.waves[i]; r.life+=dt; r.r=U.lerp(6,r.max,U.easeOutCubic(r.life/r.maxLife));
      if(r.life>=r.maxLife) E.waves.splice(i,1);
    }
    for(let i=E.rings.length-1;i>=0;i--){
      const r=E.rings[i]; r.life+=dt; if(r.life>=r.maxLife) E.rings.splice(i,1);
    }
    for(let i=E.sparks.length-1;i>=0;i--){
      const p=E.sparks[i]; p.life+=dt; p.x+=p.vx*dt; p.y+=p.vy*dt; p.vy+=90*dt; p.vx*=.985;
      if(p.life>=p.maxLife) E.sparks.splice(i,1);
    }
    for(let i=E.floats.length-1;i>=0;i--){
      const f=E.floats[i]; f.life+=dt; f.y+=f.vy*dt; f.vy*=.96;
      if(f.life>=f.maxLife) E.floats.splice(i,1);
    }
    for(let i=E.dust.length-1;i>=0;i--){
      const d=E.dust[i]; d.life+=dt; d.x+=d.vx*dt; d.y+=d.vy*dt;
      if(d.life>=d.maxLife) E.dust.splice(i,1);
    }
    for(let i=this.meteors.length-1;i>=0;i--){
      const m=this.meteors[i]; m.life+=dt; m.x+=m.vx*dt; m.y+=m.vy*dt;
      if(m.life>m.maxLife || m.x<-90 || m.x>this.w+90 || m.y>this.h+90) this.meteors.splice(i,1);
    }
    if(!G.S.data.settings.reduceFx && this.quality > .75 && Math.random() < .35 * Math.min(1, dt*60)){
      this.effects.dust.push({
        x: Math.random()*this.w, y: -6, vx:(Math.random()-.5)*8,
        vy: 12 + Math.random()*22, life:0, maxLife: 6+Math.random()*4,
        size: .6 + Math.random()*1.4, a: .10 + Math.random()*.22
      });
    }
  },

  /* ── 每帧 ───────────────────────────────────────────────── */
  frame(dt){
    if(!this.ctx) return;
    const ctx = this.ctx;
    const ms = Math.min(80, dt*1000);
    this.ftAvg = (this.ftAvg || 16)*.92 + ms*.08;
    if(U.now() - (this.qAt||0) > 1200){
      if(this.ftAvg > 30 && this.quality > .6){ this.quality = .6; this.qAt = U.now(); }
      else if(this.ftAvg > 22 && this.quality > .82){ this.quality = .82; this.qAt = U.now(); }
      else if(this.ftAvg < 15 && this.quality < 1){ this.quality = Math.min(1, this.quality + .1); this.qAt = U.now(); }
    }
    ctx.setTransform(this.dpr,0,0,this.dpr,0,0);
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
    ctx.fillStyle = '#03040c';
    ctx.fillRect(0,0,this.w,this.h);

    if(this.bg) ctx.drawImage(this.bg, 0, 0, this.w, this.h);
    if(this.chapter !== (G.Econ ? G.Econ.chapterIndex() : 0)) this.buildBackground();

    this.locked = false;
    this.layerDim = 1;
    this.drawWorld(ctx);
    this.drawMegas(ctx);
    this.drawDiscovery(ctx);
    this.drawChrome(ctx);
    this.drawMeteors(ctx);
    this.drawEffects(ctx);
    this.drawDust(ctx);
    if(this.diagOn) this.drawDiag(ctx);
  },

  /* ── 现场参数（?diag=1） ─────────────────────────────────── */
  drawDiag(ctx){
    const l = this.lod || {};
    const v = Sky.view || {};
    const lines = [
      'w×h ' + this.w + '×' + this.h + '   dpr ' + this.dpr + '   css ' + (typeof devicePixelRatio !== 'undefined' ? devicePixelRatio : '?'),
      'zoom ' + this.cam.zoom.toFixed(4) + '   fit ' + this.fitZoom().toFixed(4) + '   ds ' + this.dotScale().toFixed(2),
      'quality ' + (this.quality || 0).toFixed(2) + '   ft ' + (this.ftAvg || 0).toFixed(1) + 'ms',
      'clusters ' + (l.stars || 0) + '   drawn ' + (l.drawn || 0) + '   pending ' + (l.pending || 0),
      'haze ' + (l.haze || 0) + '   glyph ' + (l.glyph || 0) + '   dot ' + (l.dot || 0),
      'band ' + this.bandId() + '   sea ' + (v.sea != null ? v.sea : '-') + '   c ' + (v.cluster != null ? v.cluster : '-')
    ];
    const y0 = Math.min(352, this.h * .45);
    ctx.save();
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = .82;
    ctx.fillStyle = '#04060f';
    ctx.fillRect(6, y0, 330, 14 * lines.length + 10);
    ctx.globalAlpha = 1;
    ctx.fillStyle = '#8fe3b0';
    ctx.font = '10px Consolas,monospace';
    ctx.textAlign = 'left';
    for(let i=0;i<lines.length;i++) ctx.fillText(lines[i], 12, y0 + 14 + i*14);
    ctx.restore();
  },

  /* ── 背景（深空星云与多色微星，屏幕尺寸缓存） ─────────────── */
  buildBackground(){
    const w = Math.max(2, this.w), h = Math.max(2, this.h);
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const x = c.getContext('2d');
    const ci = G.Econ ? G.Econ.chapterIndex() : 0;
    this.chapter = ci;
    const ch = CFG.CHAPTERS[ci];
    const g = x.createLinearGradient(0, 0, w*.35, h);
    g.addColorStop(0, '#05091a');
    g.addColorStop(.38, ch.bg || '#060b1e');
    g.addColorStop(.75, '#030510');
    g.addColorStop(1, '#010207');
    x.fillStyle = g; x.fillRect(0,0,w,h);

    const rng = U.mulberry32(1337 + ci*97);
    for(let i=0;i<7 + ci;i++){
      const bx = rng()*w, by = rng()*h, br = (0.24 + rng()*.52) * Math.max(w,h);
      const col = i === 0 && ch.tint ? ch.tint : ch.neb[i % ch.neb.length];
      const gr = x.createRadialGradient(bx, by, 0, bx, by, br);
      gr.addColorStop(0, U.rgba(col, .11 + rng()*.08));
      gr.addColorStop(.42, U.rgba(col, .035));
      gr.addColorStop(1, U.rgba(col, 0));
      x.fillStyle = gr;
      x.beginPath(); x.arc(bx, by, br, 0, TAU); x.fill();
    }
    /* 银河暗尘埃裂隙：提升深空对比度，避免背景发灰 */
    const rift = x.createLinearGradient(0, h*.15, w, h*.85);
    rift.addColorStop(0, 'rgba(1,2,8,0)');
    rift.addColorStop(.48, 'rgba(1,2,8,.32)');
    rift.addColorStop(1, 'rgba(1,2,8,0)');
    x.fillStyle = rift; x.fillRect(0,0,w,h);

    const rng2 = U.mulberry32(4242 + ci*13);
    const bgCols = ['215,232,255', '255,242,214', '182,216,255', '224,210,255'];
    for(let i=0;i<760;i++){
      const bx = rng2()*w, by = rng2()*h;
      const p = rng2();
      const a = .03 + Math.pow(p, 2.7)*.38;
      const col = bgCols[i % bgCols.length];
      const sz = p > .96 ? 1.35 : p > .82 ? 1.05 : .8;
      x.fillStyle = 'rgba(' + col + ',' + a.toFixed(3) + ')';
      x.fillRect(bx, by, sz, sz);
      if(p > .986){
        x.fillStyle = 'rgba(' + col + ',' + (a*.45).toFixed(3) + ')';
        x.fillRect(bx - 1.8, by + .3, 4.4, .5);
        x.fillRect(bx + .3, by - 1.8, .5, 4.4);
      }
    }
    const vg = x.createRadialGradient(w*.5, h*.45, Math.min(w,h)*.22, w*.5, h*.5, Math.max(w,h)*.84);
    vg.addColorStop(0, 'rgba(0,0,0,0)');
    vg.addColorStop(1, 'rgba(0,0,0,.56)');
    x.fillStyle = vg; x.fillRect(0,0,w,h);
    this.bg = c;
  },

  /* 星点尺寸系数：随推近线性放大，推到底（fit × 3）就是 3 倍。
     远景时压到 1 以下，避免 2,000 颗糊成一团。 */
  dotScale(){
    const k = this.cam.zoom / Math.max(1e-9, this.fitZoom());
    return U.clamp(k, .78, CFG.ZOOM_IN_MAX);
  },

  inView(s, pad){ pad = pad || 60; return s.x > -pad && s.x < this.w + pad && s.y > -pad && s.y < this.h + pad; },

  /* ══ 一张画布 ══════════════════════════════════════════════
     四个尺度同一套坐标，谁的屏幕半径落在哪一档就用哪种画法：
       星团 R>70px  → 画出 2,000 颗真星
       R>26px       → 雾团（进度越高越亮）
       R>3.4px      → 字形（点 / 短划 / 弧）
       更小          → 一个像素
     缩小的时候星团先变成点，再并入星海的雾，再变成星系的弧，
     中间没有硬切，屏幕上也永远同时有好几个单元。 */
  drawWorld(ctx){
    const z = this.cam.zoom;
    const loc = this._locAt || World.locate(this.cam.x, this.cam.y);
    const gi = Math.max(0, loc.gi);
    const gl = World.galaxyLattice();
    const gx = gl[gi*2] || 0, gy = gl[gi*2+1] || 0;
    const now = U.now();
    const liveGal = World.liveGalaxy();
    const lod = this.lod || (this.lod = {});
    lod.stars = 0; lod.haze = 0; lod.glyph = 0; lod.dot = 0; lod.drawn = 0; lod.pending = 0;

    ctx.globalCompositeOperation = 'lighter';

    /* ── 星系 ── */
    const galR = World.GAL_R * z;
    if(galR > 1.1){
      for(let i=0;i<gl.length/2;i++){
        const s = this.scr(gl[i*2], gl[i*2+1]);
        if(!this.inView(s, Math.max(6, galR))) continue;
        const p = Sky.galaxyProgressAt(i+1);
        this.drawBody(ctx, s, galR, p, Sky.glyphFor('universe', i), (i+1) === liveGal, now, 31 + i*7);
      }
    }

    /* ── 星海（只画本星系里的） ── */
    const seaR = World.SEA_R * z;
    if(seaR > 1.1){
      const sl = World.seaLattice(gi);
      for(let i=0;i<sl.length/2;i++){
        const s = this.scr(gx + sl[i*2], gy + sl[i*2+1]);
        if(!this.inView(s, Math.max(6, seaR))) continue;
        this.drawBody(ctx, s, seaR, Sky.seaProgress(i), Sky.glyphFor('galaxy', i), i === loc.si, now, 101 + gi*37 + i*11);
      }
    }

    /* ── 星团 ── */
    const cluR = World.RAD * z;
    const cellPx = World.CELL_C * z;
    if(cellPx > 6.0){
      const sl = World.seaLattice(gi);
      const starLOD = cluR > 26;
      for(let si=0; si<sl.length/2; si++){
        const sxW = gx + sl[si*2], syW = gy + sl[si*2+1];
        if(!this.inView(this.scr(sxW, syW), World.SEA_R * z * 1.05)) continue;
        const cl = World.clusterLattice(gi, si);
        // 星团小到只有几像素时，隔一个画一个：密度看不出来，绘制量减半
        const cStep = cellPx > 14 ? 1 : 2;
        for(let c=0;c<cl.length/2;c+=cStep){
          const s = this.scr(sxW + cl[c*2], syW + cl[c*2+1]);
          if(!this.inView(s, Math.max(8, cluR * 1.25))) continue;
          const p = Sky.clusterProgress(si, c);
          const isFocus = si === loc.si && c === loc.ci;
          if(starLOD && cluR > 70) this.drawClusterStars(ctx, si, c, s, cluR, p, now, isFocus);
          else this.drawBody(ctx, s, cluR, p, Sky.glyphFor('sea', c * 3 + si), isFocus, now, 977 + gi*131 + si*29 + c*13);
        }
      }
    }

    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
  },

  /* 一个单元的通用画法：按屏幕半径挑 LOD。
     v 是这个单元的哈希种子：雾团的数量、偏移、色调、光环大小都跟着变，
     否则所有星海／星系都画成同一颗模糊的蓝球。 */
  drawBody(ctx, s, R, p, spr, isFocus, now, v){
    const q = this.quality < .8 ? .8 : 1;
    const seek = (v|0) >>> 0;
    if(this.lod) this.lod[R > 26 ? 'haze' : R > 3.4 ? 'glyph' : 'dot']++;
    if(R > 26){
      const rnd = n => {
        let x = (seek ^ Math.imul(n, 0x9e3779b9)) >>> 0;
        x = Math.imul(x ^ (x>>>15), 2246822519) >>> 0;
        x = Math.imul(x ^ (x>>>13), 3266489917) >>> 0;
        return ((x ^ (x>>>16)) >>> 0) / 4294967296;
      };
      /* 每个单元 2~4 团雾，大小和摆位都不同：
         光靠一个圆加一个环，所有星海看起来还是同一颗球。
         当父单元已经放大到超出半屏（R > 150）时，压低宏观雾团亮度，避免整屏泛白。 */
      const macroFade = R > 150 ? U.clamp(150 / R, .05, 1) : 1;
      const lobes = 2 + (seek % 3);
      const baseA = (.075 + .30 * p) * q * macroFade;
      for(let i=0;i<lobes;i++){
        const big = i === 0;
        const ang = rnd(i*7 + 1) * TAU;
        const dist = big ? 0 : R * (.10 + rnd(i*7 + 2) * .40);
        const size = R * (big ? (2.3 + rnd(i*7 + 3) * .9) : (.9 + rnd(i*7 + 3) * 1.3));
        const hz = this.hazeTint[((seek >>> (3 + i)) + i) % this.hazeTint.length];
        ctx.globalAlpha = baseA * (big ? 1 : .58);
        ctx.drawImage(hz, s.x + Math.cos(ang)*dist - size/2, s.y + Math.sin(ang)*dist - size/2, size, size);
      }
      // 光环只有约三分之二的单元有，否则一眼看过去又是一个模子。
      // 空单元（p=0）在大半径下不画光环：邻近星团的环会在屏幕上连成一串鬼影圈。
      if(seek % 3 !== 0 && !(p < .02 && R > 80)){
        ctx.globalAlpha = (.05 + .34 * p) * q * macroFade;
        const gs = R * 1.1 * (.82 + rnd(41)*.5);
        ctx.drawImage(this.ringTint[(seek >>> 11) % this.ringTint.length], s.x - gs/2, s.y - gs/2, gs, gs);
      }
      /* 内部旋臂弧线与亮核：随观测进度浮现天体结构感 */
      if(p > .01 && R < 240){
        const a0 = rnd(19) * TAU;
        const arcR = R * (.38 + rnd(23) * .28);
        ctx.globalAlpha = (.10 + .32 * p) * q * macroFade;
        ctx.strokeStyle = p >= 1 ? '#ffd36b' : '#9ed2ff';
        ctx.lineWidth = Math.max(.8, R * .024);
        ctx.beginPath();
        ctx.arc(s.x, s.y, arcR, a0, a0 + 1.4 + p * 1.2);
        ctx.stroke();
        ctx.globalAlpha = (.22 + .58 * p) * q * macroFade;
        ctx.fillStyle = p >= 1 ? '#fff2c6' : '#dff0ff';
        ctx.beginPath();
        ctx.arc(s.x, s.y, Math.max(1.2, Math.min(3.6, R * .055 * (.6 + p*.6))), 0, TAU);
        ctx.fill();
      }
      if(p >= 1 && R < 240 && !isFocus){
        ctx.globalAlpha = .28 * q * macroFade;
        ctx.strokeStyle = '#ffd36b';
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.arc(s.x, s.y, R * .92, 0, TAU);
        ctx.stroke();
      }
    } else if(R > 3.4){
      const lvl = Sky.glyphLevel(p);
      const size = Math.max(5, R * 2.75);
      ctx.globalAlpha = (.36 + .64 * p) * q;
      ctx.drawImage(spr[lvl], s.x - size/2, s.y - size/2, size, size);
    } else {
      ctx.globalAlpha = (.32 + .56 * p) * q;
      ctx.fillStyle = p >= 1 ? '#ffd36b' : '#9fd0ff';
      const cs = R > 1.6 ? 2.2 : R > .8 ? 1.7 : 1.3;
      ctx.fillRect(s.x - cs/2, s.y - cs/2, cs, cs);
    }
    if(isFocus){
      const fr = Math.max(7, R * 1.04);
      ctx.globalAlpha = .36;
      ctx.strokeStyle = p >= 1 ? '#ffd36b' : '#8fd0ff';
      ctx.lineWidth = 1.1;
      for(let qk=0;qk<4;qk++){
        const a = qk * Math.PI * .5 + .22;
        ctx.beginPath();
        ctx.arc(s.x, s.y, fr, a, a + Math.PI * .5 - .44);
        ctx.stroke();
      }
      if(fr > 14){
        ctx.globalAlpha = .45;
        for(let qk=0;qk<4;qk++){
          const a = qk * Math.PI * .5;
          const ca = Math.cos(a), sa = Math.sin(a);
          ctx.beginPath();
          ctx.moveTo(s.x + ca*(fr - 3), s.y + sa*(fr - 3));
          ctx.lineTo(s.x + ca*(fr + 3), s.y + sa*(fr + 3));
          ctx.stroke();
        }
      }
    }
    ctx.globalAlpha = 1;
  },

  /* 一个星团里的 2,000 颗真星 */
  drawClusterStars(ctx, sea, cluster, s0, R, p, now, isFocus){
    if(this.lod) this.lod.stars++;
    const arr = Sky.stars(sea, cluster);
    const lit = Sky.litStars(sea, cluster);
    const bits = Sky.bitsAt(sea, cluster);
    const z = this.cam.zoom;
    const burst = this.burstFor(sea, cluster);
    const stride = isFocus ? 1 : (R > 500 ? 12 : R > 280 ? 8 : R > 160 ? 5 : R > 110 ? 4 : 3);
    const qualityStride = this.quality < .65 ? 2 : this.quality < .82 ? 1.5 : 1;
    const sampleStride = isFocus ? 1 : Math.ceil(stride * qualityStride);
    const dimQ = this.quality < .8;

    /* 星团底色只用冷色两种：以前五个色调全部混用，
       青色/橙色一旦落在恒星密集区就会读成一层脏光。 */
    const tintSpr = this.hazeTint[((sea * 7 + cluster * 13) & 1) ? 0 : 2] || this.haze;
    const hz = R * 2.85;
    ctx.globalAlpha = (.045 + .16 * p) * this.layerDim;
    ctx.drawImage(tintSpr, s0.x - hz/2, s0.y - hz/2, hz, hz);

    /* 气体：星团的骨架一直在，星星只有被记录过才有。
       取星表里等距的 22 个位置当气团，压得很暗，只是让空位不像"没加载" */
    ctx.globalCompositeOperation = 'lighter';
    const dz = R * 1.52;
    for(let i=17;i<arr.length;i+=160){
      const st = arr[i];
      const spr = (i & 1) ? tintSpr : this.haze;
      ctx.globalAlpha = (.016 + .030 * p) * this.layerDim;
      ctx.drawImage(spr,
        s0.x + (st.x - dz/2) * z, s0.y + (st.y - dz/2) * z, dz * z, dz * z);
    }

    /* 当前对准的星团：四角取景括号（不再是又一个同心圆，
       否则和视野圈、聚焦环叠在一起就成了一堆圈） */
    if(isFocus && R > 70){
      const br = R * .96, arm = Math.min(26, br * .16);
      ctx.globalAlpha = .22;
      ctx.strokeStyle = p >= 1 ? '#ffd36b' : '#7ec4ff';
      ctx.lineWidth = 1.2;
      for(let k=0;k<4;k++){
        const sx = (k & 1) ? 1 : -1, sy = (k & 2) ? 1 : -1;
        const cxp = s0.x + sx * br, cyp = s0.y + sy * br;
        ctx.beginPath();
        ctx.moveTo(cxp, cyp - sy * arm);
        ctx.lineTo(cxp, cyp);
        ctx.lineTo(cxp - sx * arm, cyp);
        ctx.stroke();
      }
      if(R > 230){
        ctx.globalAlpha = .16;
        for(let k=0;k<8;k++){
          const a = k * TAU / 8;
          const ca = Math.cos(a), sa = Math.sin(a);
          ctx.beginPath();
          ctx.moveTo(s0.x + ca*(br - 5), s0.y + sa*(br - 5));
          ctx.lineTo(s0.x + ca*(br + 1), s0.y + sa*(br + 1));
          ctx.stroke();
        }
      }
    }

    for(let i=0;i<arr.length;i+=sampleStride){
      const st = arr[i];
      const x = s0.x + st.x * z, y = s0.y + st.y * z;
      if(x < -4 || x > this.w+4 || y < -4 || y > this.h+4) continue;
      // 是否已登记：有位图就查位图，没有就按前缀语义
      let isLit = bits ? !!(bits[i >> 3] & (1 << (i & 7))) : (i < lit);
      let extra = 0, pending = false, appear = 0;
      if(isLit && burst){
        const off = burst.at[i];
        appear = off ? burst.t0 + off : 0;
        if(appear){
          if(now < appear){ isLit = false; pending = true; }
          else { const t = (now - appear) / 620; if(t < 1) extra = 1 - t; }
        }
      }
      const type = CFG.STAR_TYPES[st.type];
      if(isLit){
        this.lod.drawn++;
        const tw = .91 + .09 * Math.sin(this.time * 2.5 + (st.ph || 0));
        /* 星团核心的星数密度是边缘的十几倍，所有星都用同一个亮度叠加，
           中心很快就会叠成一片白色。靠近核心的星按半径降亮度，
           用完整体积而不是"白斑"来表达密度。 */
        const coreFade = st.r < .32 ? .40 + st.r * 1.7 : 1;
        const size = Math.min(3.0, 1.05 + type.size*0.86) * (1 + extra*0.95) * this.dotScale() * tw;
        if(size > 1.30 && !dimQ && (type.id !== 'red' || size > 2.15)){
          const gs = size * 4.8;
          ctx.globalAlpha = Math.min(.72, type.glow*.40 + extra*.45) * coreFade;
          ctx.drawImage(this.sprites[type.id], x-gs/2, y-gs/2, gs, gs);
        }
        if(type.id === 'black' && size > 2.2){
          /* 黑洞：吸积盘椭圆与暗事件视界 */
          ctx.globalAlpha = .5 * coreFade;
          ctx.strokeStyle = '#ff6b98';
          ctx.lineWidth = Math.max(.7, size * .28);
          ctx.beginPath();
          ctx.ellipse(x, y, size*1.35, size*.52, (st.ph || .4), 0, TAU);
          ctx.stroke();
          ctx.globalAlpha = .96;
          ctx.fillStyle = '#090308';
          ctx.beginPath();
          ctx.arc(x, y, Math.max(1.1, size*.5), 0, TAU);
          ctx.fill();
        } else {
          ctx.globalAlpha = (.72 + .28 * coreFade);
          const cs = Math.max(1, size*.64);
          /* 小星用本色而不是冷白的高光色，否则整个星团会被叠成一片香槟白 */
          ctx.fillStyle = extra > .05 ? '#ffffff' : (cs > 1.9 ? type.core : type.color);
          if(cs > 1.65){
            ctx.beginPath();
            ctx.arc(x, y, cs * .55, 0, TAU);
            ctx.fill();
          } else {
            ctx.fillRect(x-cs/2, y-cs/2, cs, cs);
          }
        }
        if(type.id === 'pulsar'){
          const jetAng = (st.ph || 0) * .25 + this.time * 1.4;
          const rl = size * 3.9;
          const c1 = Math.cos(jetAng), s1 = Math.sin(jetAng);
          ctx.globalAlpha = .46 * coreFade;
          ctx.strokeStyle = type.color;
          ctx.lineWidth = .9;
          ctx.beginPath();
          ctx.moveTo(x - c1*rl, y - s1*rl); ctx.lineTo(x + c1*rl, y + s1*rl);
          ctx.moveTo(x + s1*rl*.55, y - c1*rl*.55); ctx.lineTo(x - s1*rl*.55, y + c1*rl*.55);
          ctx.stroke();
        } else if((type.id === 'blue' || type.id === 'white') && size > 1.85 && !dimQ){
          /* 亮星衍射十字星芒 */
          const sp = size * 2.5;
          ctx.globalAlpha = .26 * coreFade;
          ctx.strokeStyle = type.core;
          ctx.lineWidth = .65;
          ctx.beginPath();
          ctx.moveTo(x - sp, y); ctx.lineTo(x + sp, y);
          ctx.moveTo(x, y - sp); ctx.lineTo(x, y + sp);
          ctx.stroke();
        }
        if(extra > .25){
          ctx.globalAlpha = .42*extra;
          ctx.strokeStyle = type.color;
          ctx.lineWidth = .85;
          ctx.beginPath();
          ctx.arc(x, y, size*(2.3 + (1-extra)*3.2), 0, TAU);
          ctx.stroke();
        }
      } else if(pending){
        this.lod.pending++;
        /* 光还在路上：用这颗星自己的颜色先留一个更小、更暗的点，
           亮度随「还有多久到」上升。
           以前它按「这一批开始多久」统一变暗，连着点几下时会有一大片星
           同时停在 22% 亮度上，看上去就是半边星团没点亮。 */
        const wait = Math.max(0, appear - now);
        const k = U.clamp(1 - wait / 820, 0, 1);
        const sz = Math.min(2.6, .70 + type.size*1.15) * this.dotScale();
        const cs = Math.max(1, sz*.62 * (.72 + .28*k));
        ctx.globalAlpha = .30 + .40 * k;
        ctx.fillStyle = type.color;
        if(cs > 1.6){ ctx.beginPath(); ctx.arc(x, y, cs*.5, 0, TAU); ctx.fill(); }
        else ctx.fillRect(x-cs/2, y-cs/2, cs, cs);
      }
      // 没观测过的星：什么都不画。没被记录就不存在。
    }
    ctx.globalAlpha = 1;
  },

  /* 已建工程的固定位置。远景按星系合并，避免六个图标挤在同一点。 */
  drawMegas(ctx){
    const S = G.S.data, anchors = S.anchors || [];
    if(!anchors.length) return;
    ctx.save();
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
    ctx.lineWidth = 1.4;
    if(World.RAD*this.cam.zoom < 3){
      const groups = new Map(), gl = World.galaxyLattice();
      for(const a of anchors) if(S.megas[a.m]) groups.set(a.galaxy,(groups.get(a.galaxy)||0)+1);
      for(const [galaxy,count] of groups){
        const i = (galaxy-1)*2, s = this.scr(gl[i],gl[i+1]);
        if(!this.inView(s,30)) continue;
        ctx.strokeStyle = '#ffd36b';ctx.fillStyle = '#ffd36b';
        ctx.globalAlpha = .25;
        ctx.beginPath();ctx.arc(s.x,s.y,10,0,TAU);ctx.fill();
        ctx.globalAlpha = 1;
        ctx.beginPath();ctx.moveTo(s.x,s.y-7);ctx.lineTo(s.x+6,s.y);ctx.lineTo(s.x,s.y+7);ctx.lineTo(s.x-6,s.y);ctx.closePath();ctx.stroke();
        ctx.font = '10px "Microsoft YaHei",system-ui,sans-serif';ctx.textAlign = 'left';
        ctx.fillText('巨构 '+count,s.x+9,s.y+4);
      }
      ctx.restore();return;
    }
    for(const a of anchors){
      if(!S.megas[a.m]) continue;
      const def = CFG.MEGAS.find(m=>m.id===a.m);
      if(!def) continue;
      const s = this.scr(a.x,a.y);
      if(!this.inView(s,40)) continue;
      ctx.save();ctx.translate(s.x,s.y);
      ctx.strokeStyle = def.color;ctx.fillStyle = def.color;
      /* 结构微光底座 */
      ctx.globalAlpha = .16;
      ctx.beginPath();ctx.arc(0,0,13,0,TAU);ctx.fill();
      ctx.globalAlpha = 1;
      ctx.beginPath();
      if(a.m==='m1'){
        ctx.ellipse(0,0,12,5,-.45,0,TAU);ctx.stroke();
        ctx.beginPath();ctx.ellipse(0,0,9,3.5,-.45,0,TAU);ctx.stroke();
        ctx.beginPath();ctx.arc(0,0,2.4,0,TAU);ctx.fill();
      }else if(a.m==='m2'){
        ctx.arc(0,0,9.5,0,TAU);ctx.stroke();
        ctx.beginPath();ctx.ellipse(0,0,4.2,9.5,0,0,TAU);
        ctx.ellipse(0,0,9.5,3.8,0,0,TAU);
        ctx.moveTo(-9.5,0);ctx.lineTo(9.5,0);ctx.stroke();
        ctx.beginPath();ctx.arc(0,0,2,0,TAU);ctx.fill();
      }else if(a.m==='m3'){
        ctx.ellipse(0,0,12,6,.35,0,TAU);ctx.ellipse(0,0,8.5,3.2,.35,0,TAU);ctx.stroke();
        ctx.fillRect(-2.2,-2.2,4.4,4.4);
      }else if(a.m==='m4'){
        for(let i=0;i<6;i++){const t=TAU*i/6;const x=Math.cos(t)*10.5,y=Math.sin(t)*10.5;if(i)ctx.lineTo(x,y);else ctx.moveTo(x,y);}
        ctx.closePath();ctx.stroke();
        ctx.strokeRect(-3.5,-3.5,7,7);
        ctx.fillRect(-1.5,-1.5,3,3);
      }else if(a.m==='m5'){
        for(let i=0;i<6;i++){const t=TAU*i/6,x=Math.cos(t)*11,y=Math.sin(t)*11;ctx.moveTo(0,0);ctx.lineTo(x,y);ctx.fillRect(x-1.6,y-1.6,3.2,3.2);}
        ctx.stroke();
        ctx.beginPath();ctx.arc(0,0,5.5,0,TAU);ctx.stroke();
        ctx.beginPath();ctx.arc(0,0,2.8,0,TAU);ctx.fill();
      }else{
        ctx.moveTo(-12,6);ctx.lineTo(12,-6);
        ctx.moveTo(-10,8);ctx.lineTo(14,-4);ctx.stroke();
        for(let i=-1;i<=1;i++){ctx.beginPath();ctx.arc(i*10,-i*5,3.2,0,TAU);ctx.stroke();}
      }
      const age = (Date.now()-a.born)/1000;
      if(!S.settings.reduceFx && age>=0 && age<2){
        ctx.globalAlpha = (1-age/2)*.6;ctx.beginPath();ctx.arc(0,0,12+age*15,0,TAU);ctx.stroke();ctx.globalAlpha=1;
      }
      if(World.RAD*this.cam.zoom > 28){
        ctx.font = '600 10px "Microsoft YaHei",system-ui,sans-serif';ctx.textAlign = 'center';
        const w = ctx.measureText(def.name).width+12;
        ctx.fillStyle = 'rgba(4,7,18,.88)';
        ctx.fillRect(-w/2,14,w,16);
        ctx.globalAlpha = .45;
        ctx.strokeRect(-w/2,14,w,16);
        ctx.globalAlpha = 1;
        ctx.fillStyle = def.color;ctx.fillText(def.name,0,26);
      }
      ctx.restore();
    }
    ctx.restore();
  },

  discoveryOffer(){
    const s = G.S.data && G.S.data.observatory;
    return (s && s.offer && s.offer.marker) ? s.offer : null;
  },
  discoveryScreen(){
    const offer = this.discoveryOffer();
    if(!offer) return null;
    return this.scr(offer.marker.x, offer.marker.y);
  },
  inPlay(s){
    return s.x > 18 && s.x < this.w - 18 && s.y > 140 && s.y < this.h * 0.74;
  },
  edgePoint(s){
    return {
      x: U.clamp(s.x, 22, this.w - 22),
      y: U.clamp(s.y, 150, this.h * 0.74)
    };
  },
  hitDiscovery(sx, sy){
    const offer = this.discoveryOffer();
    if(!offer) return null;
    const s = this.scr(offer.marker.x, offer.marker.y);
    if(this.inPlay(s)){
      return Math.hypot(s.x - sx, s.y - sy) < 30 ? {kind:'mark', offer} : null;
    }
    const edge = this.edgePoint(s);
    return Math.hypot(edge.x - sx, edge.y - sy) < 30 ? {kind:'edge', offer} : null;
  },
  /* 与顶部发现卡共用同一份 offer。移出镜头时改画边缘指示，不删除标记。 */
  drawDiscovery(ctx){
    const offer = this.discoveryOffer();
    if(!offer || !G.Observatory) return;
    const def = G.Observatory.definition(offer.kind);
    if(!def) return;
    const s = this.scr(offer.marker.x, offer.marker.y);
    ctx.save();
    ctx.globalCompositeOperation = 'source-over';
    if(this.inPlay(s)){
      const pulse = 0.65 + 0.35 * Math.sin(U.now() / 240);
      ctx.translate(s.x, s.y);
      ctx.fillStyle = 'rgba(255,211,107,' + (0.14 * pulse) + ')';
      ctx.beginPath(); ctx.arc(0, 0, 14, 0, TAU); ctx.fill();
      ctx.strokeStyle = '#ffd36b'; ctx.lineWidth = 1.5; ctx.globalAlpha = pulse;
      ctx.beginPath(); ctx.moveTo(0, -8); ctx.lineTo(7, 0); ctx.lineTo(0, 8); ctx.lineTo(-7, 0); ctx.closePath(); ctx.stroke();
      ctx.globalAlpha = 1;
      ctx.font = '600 10px "Microsoft YaHei",system-ui,sans-serif';
      ctx.textAlign = 'center';
      const label = def.name;
      const w = ctx.measureText(label).width + 12;
      ctx.fillStyle = 'rgba(4,7,18,.88)';
      ctx.fillRect(-w/2, 12, w, 16);
      ctx.fillStyle = '#ffd36b';
      ctx.fillText(label, 0, 24);
    } else {
      const edge = this.edgePoint(s);
      const ang = Math.atan2(s.y - edge.y, s.x - edge.x);
      ctx.translate(edge.x, edge.y);
      ctx.rotate(ang);
      ctx.fillStyle = 'rgba(255,211,107,.9)';
      ctx.beginPath(); ctx.moveTo(10, 0); ctx.lineTo(-7, 7); ctx.lineTo(-7, -7); ctx.closePath(); ctx.fill();
      ctx.rotate(-ang);
      ctx.font = '600 10px "Microsoft YaHei",system-ui,sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#ffd36b';
      ctx.fillText(def.name, 0, 18);
    }
    ctx.restore();
  },

  /* 视野圈 / 当前星团 / 尺度名 */
  drawChrome(ctx){
    const z = this.cam.zoom;
    ctx.globalCompositeOperation = 'lighter';

    const vr = Sky.reachRadius() * z;
    if(vr > 6 && vr < Math.max(this.w, this.h) * 2.2){
      ctx.globalAlpha = .045;
      ctx.strokeStyle = '#5fb4ff';
      ctx.lineWidth = 10;
      ctx.beginPath(); ctx.arc(this.cx, this.cy, vr, 0, TAU); ctx.stroke();

      ctx.globalAlpha = .17;
      ctx.strokeStyle = '#9fd0ff';
      ctx.lineWidth = 1.1;
      ctx.setLineDash([4, 8]);
      ctx.beginPath(); ctx.arc(this.cx, this.cy, vr, 0, TAU); ctx.stroke();
      ctx.setLineDash([]);

      if(vr > 45){
        ctx.globalAlpha = .24;
        for(let i=0;i<24;i++){
          const a = i * TAU / 24;
          const ca = Math.cos(a), sa = Math.sin(a);
          const len = (i % 6 === 0) ? 7 : 3.5;
          ctx.beginPath();
          ctx.moveTo(this.cx + ca*(vr - len), this.cy + sa*(vr - len));
          ctx.lineTo(this.cx + ca*(vr + 2), this.cy + sa*(vr + 2));
          ctx.stroke();
        }
      }
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';

    if(!this.bandShown){ this.bandShown = this.layer; this.bandShownAt = U.now(); }
    if(this.bandShown !== this.layer){
      this.bandShown = this.layer; this.bandShownAt = U.now();
    }
    const k = U.clamp((U.now() - this.bandShownAt)/1800, 0, 1);
    if(k < 1){
      const a = k < .12 ? k/.12 : (1-k)/.22;
      const b = this.BANDS[this.layer] || this.BANDS.cluster;
      const label = b.name + ' · ' + b.unit;
      /* 尺度提示要贴在 HUD 下面，不能压到星团中心。
         HUD 高度随窄屏换行变化，所以只在提示出现时量一次。 */
      if(this._bandYAt !== this.bandShownAt){
        this._bandYAt = this.bandShownAt;
        const hud = document.getElementById && document.getElementById('hud');
        if(hud && hud.getBoundingClientRect){
          const r2 = hud.getBoundingClientRect();
          this._bandY = r2.bottom > 0 ? r2.bottom + 20 : null;
        }
      }
      const py = this._bandY != null && isFinite(this._bandY)
        ? this._bandY
        : this.cy - Math.min(this.h*.30, 220);
      ctx.save();
      ctx.globalAlpha = Math.max(0, Math.min(1, a)) * .92;
      ctx.font = '600 11px "PingFang SC","Microsoft YaHei",system-ui,sans-serif';
      ctx.textAlign = 'center';
      const tw = ctx.measureText(label).width + 26;
      ctx.fillStyle = 'rgba(7,12,26,.82)';
      ctx.fillRect(this.w/2 - tw/2, py - 14, tw, 22);
      ctx.strokeStyle = 'rgba(135,188,255,.32)';
      ctx.lineWidth = 1;
      ctx.strokeRect(this.w/2 - tw/2, py - 14, tw, 22);
      ctx.fillStyle = '#e4efff';
      ctx.fillText(label, this.w/2, py + 1);
      ctx.restore();
    }
  },

  drawEffects(ctx){
    const E = this.effects;
    ctx.globalCompositeOperation = 'lighter';
    for(const r of E.rings){
      const s = this.scr(r.wx, r.wy);
      if(!this.inView(s, 100)) continue;
      const t = r.life / r.maxLife;
      const rad = U.lerp(6, r.max, U.easeOutCubic(t)) * Math.max(.4, Math.sqrt(this.cam.zoom));
      ctx.globalAlpha = (1-t)*.72;
      ctx.strokeStyle = r.color;
      ctx.lineWidth = 1.6*(1-t)+.4;
      ctx.beginPath(); ctx.arc(s.x, s.y, rad, 0, TAU); ctx.stroke();
    }
    for(const r of E.waves){
      const t = r.life / r.maxLife;
      ctx.globalAlpha = (1-t)*.5;
      ctx.strokeStyle = r.color;
      ctx.lineWidth = 2.4*(1-t)+.35;
      ctx.beginPath(); ctx.arc(r.x, r.y, r.r, 0, TAU); ctx.stroke();
      if(r.r > 18){
        ctx.globalAlpha = (1-t)*.24;
        ctx.lineWidth = 1;
        ctx.beginPath(); ctx.arc(r.x, r.y, r.r * .68, 0, TAU); ctx.stroke();
      }
    }
    for(const r of E.ripples){
      const t = r.life / r.maxLife;
      ctx.globalAlpha = (1-t)*.55;
      ctx.strokeStyle = r.color;
      ctx.lineWidth = 1.5*(1-t)+.3;
      ctx.beginPath(); ctx.arc(r.x, r.y, r.r, 0, TAU); ctx.stroke();
      if(t < .65){
        ctx.globalAlpha = (1 - t/.65)*.28;
        ctx.lineWidth = .9;
        ctx.beginPath(); ctx.arc(r.x, r.y, r.r * .55, 0, TAU); ctx.stroke();
      }
    }
    const nowT = U.now();
    const bolts = this.effects.bolts;
    for(let i=bolts.length-1;i>=0;i--) this.drawBolt(ctx, bolts, i, nowT);
    for(const p of E.sparks){
      const t = p.life/p.maxLife;
      ctx.globalAlpha = (1-t)*.92;
      ctx.fillStyle = p.color;
      ctx.beginPath(); ctx.arc(p.x,p.y,Math.max(.4,p.size*(1-t*.7)),0,TAU); ctx.fill();
    }
    ctx.globalCompositeOperation = 'source-over';
    for(const f of E.floats){
      const t = f.life/f.maxLife;
      ctx.globalAlpha = t < .14 ? t/.14 : (1 - Math.pow(Math.max(0,(t-.52))/.48, 2));
      const pop = t < .16 ? (.82 + .24 * (t/.16)) : 1;
      const fsz = Math.round(f.size * pop);
      ctx.font = '700 ' + fsz + 'px "JetBrains Mono","SF Mono",ui-monospace,Consolas,monospace';
      ctx.textAlign = 'center';
      ctx.lineJoin = 'round';
      /* 先上一层深色描边：飘字经常会落在恒星密集的亮区，
         只靠同色外发光会糊在星团核心上 */
      ctx.strokeStyle = 'rgba(2,4,12,.72)';
      ctx.lineWidth = 3;
      ctx.strokeText(f.text, f.x, f.y);
      ctx.shadowColor = U.rgba(f.color,.85);
      ctx.shadowBlur = 10;
      ctx.fillStyle = f.color;
      ctx.fillText(f.text, f.x, f.y);
      ctx.shadowBlur = 0;
      ctx.textAlign = 'left';
    }
    ctx.globalAlpha = 1;
  },

  drawBolt(ctx, bolts, i, nowT){
    const b = bolts[i];
    const tt = (nowT - b.t0)/b.dur;
    if(tt < 0) return;
    const fade = 1 - U.clamp((tt-1)/.5, 0, 1);
    if(fade <= 0){ bolts.splice(i,1); return; }
    const e = U.easeOutCubic(U.clamp(tt,0,1));
    const hx = U.lerp(b.x1,b.x2,e), hy = U.lerp(b.y1,b.y2,e);
    if(bolts.length > 36){
      ctx.strokeStyle = U.rgba(b.color, .75*fade);
      ctx.lineWidth = 1.7*fade + .3;
      ctx.beginPath(); ctx.moveTo(b.x1,b.y1); ctx.lineTo(hx,hy); ctx.stroke();
    } else {
      const g = ctx.createLinearGradient(b.x1,b.y1,hx,hy);
      g.addColorStop(0, U.rgba(b.color,0));
      g.addColorStop(.4, U.rgba(b.color,.38*fade));
      g.addColorStop(1, U.rgba(b.color,1*fade));
      ctx.strokeStyle = g;
      ctx.lineWidth = 2.6*fade + .4;
      ctx.beginPath(); ctx.moveTo(b.x1,b.y1); ctx.lineTo(hx,hy); ctx.stroke();
      /* 高亮激光内芯 */
      ctx.strokeStyle = U.rgba('#ffffff', .65*fade);
      ctx.lineWidth = .9*fade + .2;
      ctx.beginPath(); ctx.moveTo(U.lerp(b.x1,hx,.35),U.lerp(b.y1,hy,.35)); ctx.lineTo(hx,hy); ctx.stroke();
    }
    if(b.head && tt>.10 && tt<1.15){
      ctx.globalAlpha = fade;
      const gs = 18;
      ctx.drawImage(this.sprites[b.sprite] || this.sprites.red, hx-gs/2, hy-gs/2, gs, gs);
      ctx.globalAlpha = 1;
    }
  },

  drawDust(ctx){
    ctx.globalCompositeOperation = 'lighter';
    for(const d of this.effects.dust){
      const t = d.life/d.maxLife;
      ctx.globalAlpha = d.a * (t<.2?t/.2:1) * (1-t*.6);
      ctx.fillStyle = '#cfe3ff';
      ctx.fillRect(d.x, d.y, d.size, d.size*2.2);
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
  },

  drawMeteors(ctx){
    for(const m of this.meteors){
      const tail = 105;
      const norm = Math.hypot(m.vx, m.vy) || 1;
      const tx = m.x - m.vx/norm*tail, ty = m.y - m.vy/norm*tail;
      const g = ctx.createLinearGradient(tx,ty,m.x,m.y);
      const col = m.dark ? '#e03e52' : (m.gold ? '#ffd36b' : '#8ed0ff');
      g.addColorStop(0, U.rgba(col,0));
      g.addColorStop(.65, U.rgba(col,.38));
      g.addColorStop(1, U.rgba(col,.98));
      ctx.strokeStyle = g;
      ctx.lineWidth = m.gold ? 3.2 : 2.1;
      ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(tx,ty); ctx.lineTo(m.x,m.y); ctx.stroke();

      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = .75;
      const gs = m.dark ? 42 : (m.gold ? 56 : 40);
      ctx.drawImage(this.sprites[m.dark ? 'dead' : (m.gold ? 'yellow' : 'blue')], m.x-gs/2, m.y-gs/2, gs, gs);

      /* 可捕捉目标锁定准星环 */
      const pulseR = 17 + Math.sin(this.time*7)*1.8;
      ctx.globalAlpha = .45 + Math.sin(this.time*6)*.22;
      ctx.strokeStyle = col;
      ctx.lineWidth = 1.2;
      for(let k=0;k<4;k++){
        const a = this.time * 1.4 + k * Math.PI * .5 + .2;
        ctx.beginPath();
        ctx.arc(m.x, m.y, pulseR, a, a + Math.PI * .5 - .4);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'source-over';
    }
    ctx.lineCap = 'butt';
  }
};

G.Renderer = Renderer;
})();
