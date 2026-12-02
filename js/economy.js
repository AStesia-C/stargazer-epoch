(function(){
const G = window.G, CFG = G.CFG, U = G.U, Uni = G.Universe, Sky = G.Sky, Bus = G.Bus;

const AVG_VALUE = 2.6;
const PRESTIGE_AT = 4e9;
/* 跃迁资格常数由 CFG.PRESTIGE_K 统一提供 */
const PRESTIGE_K = CFG.PRESTIGE_K || 3.2e6;

const Econ = {
  buyQty: 1,
  derived:null,
  lastMilestoneCheck:0,
  autoTimer:0,

  init(){
    const S = G.S.data;
    if(!S.milestones) S.milestones = {};
    if(!S.coreUpgrades) S.coreUpgrades = {};
    if(!S.anchors) S.anchors = [];
    this.recalc();
    Uni.syncObserved();
    Uni.computeVisibleCap();
    Uni.rebuildIncomplete();
  },

  buffMult(){
    const now = Date.now();
    const S = G.S.data;
    S.buffs = (S.buffs || []).filter(b=>b && b.until > now);
    const best = {};
    for(const b of S.buffs){
      const cur = best[b.kind];
      if(!cur || b.value > cur.value) best[b.kind] = b;
    }
    return {mult: best.mult ? best.mult.value : 1, click: best.click ? best.click.value : 1};
  },

  /* 同类只保留较高倍率，剩余时长取较大值，不乘法叠加。 */
  addBuff({kind, value, duration, label}){
    const S = G.S.data;
    const now = Date.now();
    S.buffs = (S.buffs || []).filter(b=>b && b.until > now);
    const same = S.buffs.find(b=>b.kind === kind);
    if(same){
      if(value >= same.value){ same.value = value; if(label) same.label = label; }
      same.until = Math.max(same.until, now + duration);
      return same;
    }
    const b = {kind, value, until:now + duration, label};
    S.buffs.push(b);
    return b;
  },

  /* 指定时刻仍有效的设施增益。until 是真实截止时间，切后台不暂停。 */
  facilityBuffAt(time){
    const t = Number.isFinite(time) ? time : Date.now();
    let value = 1;
    for(const b of (G.S.data.buffs || [])){
      if(b && b.kind === 'mult' && b.until > t && b.value > value) value = b.value;
    }
    return value;
  },

  collectionBonus(){
    const S = G.S.data;
    const achs = Object.keys(S.achievements||{}).length;
    const logs = (S.logs||[]).length;
    return 1 + achs * 0.01 + logs * 0.004;
  },

  megaMult(){
    const S = G.S.data;
    let m = 1;
    for(const def of CFG.MEGAS){
      if(S.megas[def.id] > 0) m *= def.mult;
    }
    return m;
  },

  faction(){
    return CFG.FACTIONS.find(f=>f.id === G.S.data.faction) || null;
  },

  visionInfo(){
    return CFG.VISIONS[G.S.data.vision - 1];
  },
  chapterIndex(){
    return CFG.VISIONS[G.S.data.vision - 1].chapter;
  },
  chapterName(){
    return CFG.CHAPTERS[this.chapterIndex()].name;
  },

  facilityUpMult(id){
    const S = G.S.data;
    let m = 1;
    for(const up of (CFG.FACILITY_UP_BY[id] || [])) if(S.upgrades[up.id]) m *= up.mul;
    return m;
  },
  facilityNextUp(id){
    const S = G.S.data;
    for(const up of (CFG.FACILITY_UP_BY[id] || [])) if(!S.upgrades[up.id]) return up;
    return null;
  },

  techEffects(){
    const S = G.S.data;
    const fx = {global:1, value:1, click:1, offline:.5, hours:2, area:1, times:0, stars:0, combo:0};
    for(const t of CFG.TECH){
      if(!S.tech[t.id]) continue;
      fx.global *= t.g || 1;
      fx.value *= t.value || 1;
      fx.click *= t.click || 1;
      fx.offline = Math.max(fx.offline,t.offline || 0);
      fx.hours = Math.max(fx.hours,t.hours || 0);
      fx.area = Math.max(fx.area,t.area || 1);
      fx.combo = Math.max(fx.combo,t.combo || 0);
      if(t.bounce){ fx.times = Math.max(fx.times,t.bounce.times); fx.stars = Math.max(fx.stars,t.bounce.stars); }
    }
    return fx;
  },

  recalc(){
    const S = G.S.data, fx = this.techEffects();
    const techMult = fx.global;
    const fac = this.faction();
    let facMult = 1, clickFaction = 1, valueMult = 1, critBonus = 0, offlineEff = .5, offlineHours = 2;
    if(fac){
      if(fac.id === 'f1') facMult *= 1.5;
      if(fac.id === 'f2'){ clickFaction *= 5; critBonus += .10; facMult *= .7; }
      if(fac.id === 'f3'){ offlineEff = 1; offlineHours = 24; clickFaction *= .5; }
    }
    valueMult *= fx.value;
    offlineEff = Math.max(offlineEff,fx.offline);
    offlineHours = Math.max(offlineHours,fx.hours);
    if(S.coreUpgrades.u9) offlineEff += .15;
    const buffs = this.buffMult();
    const facilityBuff = buffs.mult;
    const coreRate = S.coreUpgrades.u4 ? .08 : .05;
    const coreMult = 1 + (S.coresTotal || 0) * coreRate;
    const dark = S.dark || {};
    const ratio = Uni.destroyedRatio();
    const backlashRed = dark.d2 ? .3 : 0;
    const penalty = U.clamp(ratio * .8 * (1 - backlashRed), 0, .9);
    const darkGlobal = dark.d7 ? 2 : 1;
    const mv = S.mv || {};
    const mvMod = (mv.mod && typeof mv.mod === 'object') ? mv.mod : {};
    const mvMult = mv.mult || 1;
    /* 临时设施增益不进入常驻全局，点击继承只读取未加速的 P。 */
    const global = techMult * facMult * coreMult * this.collectionBonus() * this.megaMult()
      * (1 - penalty) * darkGlobal * mvMult * (mvMod.global || 1)
      * (S.coreUpgrades.u6 ? 1.1 : 1);

    let baseDps = 0;
    const perBuilding = {};
    for(const def of CFG.BUILDINGS){
      const c = S.buildings[def.id] || 0;
      if(!c){ perBuilding[def.id] = 0; continue; }
      const out = def.out * c * this.facilityUpMult(def.id) * global * facilityBuff;
      perBuilding[def.id] = out;
      baseDps += def.out * c * this.facilityUpMult(def.id) * global;
    }
    baseDps *= (mvMod.build || 1);
    const dps = baseDps * facilityBuff;

    // 基础点击 1 颗：没有升级时一次只点亮一颗星
    let clickMul = 1;
    let clickPct = 0;
    for(const up of CFG.CLICK_UPGRADES){
      if(!S.upgrades[up.id]) continue;
      if(up.mul) clickMul *= up.mul;
      if(up.pct) clickPct += up.pct;
      if(up.crit) critBonus += up.crit;
    }
    clickMul *= fx.click;
    if(S.coreUpgrades.u1) clickMul *= 10;
    clickMul *= clickFaction * buffs.click * (mvMod.click || 1);
    critBonus += (mvMod.crit || 0);

    // 测试菜单的覆盖值：只为验手感，不进存档
    const auto = clickMul + clickPct * baseDps;
    const clickStars = this.clickOverride != null ? this.clickOverride : auto;
    const critChance = U.clamp(.02 + critBonus, 0, .85);

    const areaStars = fx.area;
    let bounceTimes = fx.times, bounceStars = fx.stars;
    if(dark.d5){ bounceTimes += 1; bounceStars += 3; }
    let chainMult = 1 + 0.06 * Math.max(0, areaStars - 1);
    if(bounceTimes > 0) chainMult *= 1 + 0.18 * bounceStars * bounceTimes;

    const facCut = (fac && fac.id === 'f4') ? .5 : 1;
    const dustMul = AVG_VALUE * valueMult * facCut;
    const perBuildingDust = {};
    for(const id in perBuilding) perBuildingDust[id] = perBuilding[id] * dustMul;
    this.derived = {
      dps, baseDps, facilityBuff,
      dustPerSec: dps * dustMul, baseDustPerSec: baseDps * dustMul, dustMul,
      global, techMult, coreMult, collection: this.collectionBonus(), mega: this.megaMult(),
      visionScale: 1, clickMul, clickPct, clickStars, clickAuto: auto, critChance,
      valueMult, offlineEff, offlineHours, perBuilding, perBuildingDust, coreRate,
      areaStars, bounceTimes, bounceStars, chainMult, comboTier:fx.combo,
      penalty, ratio, darkMatterMult: 5 * (dark.d7 ? 2 : 1) * (mvMod.dm || 1),
      dmEff: (dark.d3 ? 5 : 1) * (dark.d7 ? 3 : 1),
      darkGlobal, backlashRed,
      researchMul: (fac && fac.id === 'f1' ? 1.3 : 1) * (mvMod.research || 1)
    };
    return this.derived;
  },

  get d(){ return this.derived || this.recalc(); },

  price(def, owned, qty){
    let total = 0;
    for(let i=0;i<qty;i++) total += def.base * Math.pow(1.175, owned + i);
    return total;
  },
  maxAffordable(def){
    const S = G.S.data;
    let n = 0, total = 0;
    while(n < 1000){
      const p = def.base * Math.pow(1.175, S.buildings[def.id] + n);
      if(total + p > S.dust) break;
      total += p; n++;
    }
    return n;
  },
  buildingUnlocked(def){
    const S = G.S.data;
    if(def.tech && !S.tech[def.tech]) return false;
    if(def.vision && S.vision < def.vision) return false;
    if(def.need && S.observed < def.need && !(S.buildings[def.id] > 0)) return false;
    return true;
  },
  buyBuilding(def, qty){
    const S = G.S.data, owned = S.buildings[def.id] || 0;
    if(!this.buildingUnlocked(def)) return false;
    if(qty === 'max') qty = Math.max(1, this.maxAffordable(def));
    const cost = this.price(def, owned, qty);
    if(cost > S.dust) return false;
    S.dust -= cost;
    S.buildings[def.id] = owned + qty;
    S.stats.buildingsBuilt += qty;
    this.recalc();
    Bus.emit('buy', {type:'building', id:def.id, qty});
    return true;
  },

  buyUpgrade(def){
    const S = G.S.data;
    if(S.upgrades[def.id]) return false;
    const cost = this.upgradeCost(def);
    if(S.dust < cost) return false;
    S.dust -= cost;
    S.upgrades[def.id] = true;
    this.recalc();
    Bus.emit('buy', {type:'upgrade', id:def.id});
    return true;
  },
  isFacilityUp(def){ return !!(def && def.building); },
  upgradeCost(def){
    const S = G.S.data;
    if(this.isFacilityUp(def)) return Math.ceil(def.cost * (S.coreUpgrades.u3 ? .85 : 1));
    return def.cost;
  },

  techAvailable(t){
    const S = G.S.data;
    if(S.tech[t.id]) return false;
    if(t.need && Math.max(S.bestObserved || 0, S.observed || 0) < t.need) return false;
    if(t.req && t.req.some(r=>!S.tech[r])) return false;
    if(t.pres && S.stats.prestiges < t.pres) return false;
    return true;
  },
  techCost(t){
    const S = G.S.data;
    return Math.ceil(t.cost * (this.faction() && this.faction().id === 'f1' ? .7 : 1));
  },
  buyTech(t){
    const S = G.S.data;
    if(!this.techAvailable(t)) return false;
    const cost = this.techCost(t);
    if(S.research < cost) return false;
    S.research -= cost;
    S.tech[t.id] = true;
    if(t.vision){
      S.vision = Math.min(CFG.VISIONS.length, Math.max(S.vision,t.vision));
      Uni.computeVisibleCap();
      Uni.incomplete = null;
      Bus.emit('visionUp', S.vision);
    }
    this.recalc();
    Bus.emit('buy', {type:'tech', id:t.id});
    return true;
  },

  megaUnlocked(def){
    const S = G.S.data;
    if(def.tech && !S.tech[def.tech]) return false;
    if(def.req && !(S.megas[def.req] > 0)) return false;
    return true;
  },
  megaCost(def){ return def.cost; },
  megaRequirements(def){
    const S = G.S.data, missing = [];
    if(def.tech && !S.tech[def.tech]) missing.push('科技「'+CFG.TECH.find(t=>t.id===def.tech).name+'」');
    if(def.req && !S.megas[def.req]) missing.push('前置「'+CFG.MEGAS.find(m=>m.id===def.req).name+'」');
    return missing.join('，');
  },
  installMega(def, gift=false){
    const S = G.S.data;
    if(S.megas[def.id]) return null;
    const home = G.World.clusterPos(0,306);
    const pos = gift ? home : (Uni.randomLitStar(this.cameraX ?? home.x,this.cameraY ?? home.y,2) || home);
    const anchor = {m:def.id, x:pos.x, y:pos.y, galaxy:S.galaxy, born:Date.now(), gift};
    S.megas[def.id] = 1;
    S.stats.megasBuilt++;
    S.anchors.push(anchor);
    return anchor;
  },
  buyMega(def){
    def = CFG.MEGAS.find(m=>m.id===def.id);
    if(!def) return false;
    const S = G.S.data;
    if(S.megas[def.id] || !this.megaUnlocked(def) || S.dust < def.cost) return false;
    const before = this.d.dustPerSec;
    S.dust -= def.cost;
    const anchor = this.installMega(def);
    this.recalc();
    Bus.emit('megaBuilt', {def, x:anchor.x, y:anchor.y, before, after:this.d.dustPerSec});
    return true;
  },

  comboTier(){ return this.d.comboTier; },
  comboUpdate(){
    const S = G.S.data, C = CFG.COMBO, tier = this.comboTier();
    const now = U.now();
    const gap = S.comboT ? Math.max(1, now - S.comboT) : 0;
    const win = C.window[tier];
    const maxStreak = 999;
    S.clickTimes = (S.clickTimes || []).filter(x => now - x < 1000);
    S.clickTimes.push(now);
    if(S.clickTimes.length > 48) S.clickTimes.shift();
    const cps = S.clickTimes.length;
    if(gap > 0 && gap < win){
      S.combo = Math.min(maxStreak, (S.combo || 1) + 1);
      S.comboGap = S.comboGap ? S.comboGap * .7 + gap * .3 : gap;
      S.comboSpan = Math.min(C.durSec, (S.comboSpan || 0) + Math.min(gap, 600) / 1000);
    } else {
      S.combo = 1;
      S.comboGap = 0;
      S.comboSpan = 0;
    }
    S.comboT = now;
    if(S.combo > (S.stats.bestCombo || 0)) S.stats.bestCombo = S.combo;
    let top = C.cpsTop[tier];
    if((S.comboSpan || 0) >= C.durSec) top = Math.max(6, Math.round(top * .8));
    let target;
    if(cps <= 5){
      target = 1 + U.clamp((cps - 1) / 4, 0, 1);
    } else {
      target = 2 + U.clamp((cps - 5) / Math.max(1, top - 5), 0, 1) * (C.cap - 2);
    }
    S.comboVal = Math.max(S.comboVal || 1, target);
    return S.comboVal;
  },
  tickCombo(dt){
    const S = G.S.data, C = CFG.COMBO, tier = this.comboTier();
    if(!S.comboVal || S.comboVal <= 1.0001) return;
    const idle = U.now() - (S.comboT || 0) - C.window[tier];
    if(idle <= 0) return;
    S.comboVal = Math.max(1, S.comboVal - C.decay[tier] * dt);
    S.comboSpan = Math.max(0, (S.comboSpan || 0) - dt * 2);
    if(idle > 2200){ S.combo = 0; S.comboGap = 0; S.comboSpan = 0; }
  },

  click(wx, wy){
    const S = G.S.data, d = this.d;
    S.stats.clicks++;
    const comboMult = this.comboUpdate();

    const crit = Math.random() < d.critChance;
    const stars = d.clickStars * comboMult * (crit ? 10 : 1) * d.chainMult;
    if(crit) S.stats.crits++;

    const layer = Uni.view.layer;
    const res = Uni.record(wx, wy, stars);
    if(res.miss || res.locked){
      this.recalc();
      return {gain:0, crit, locked:!!res.locked, miss:!!res.miss, layer,
        combo:S.combo, comboMult, stars:0, dust:0, chain:[], chainMult:1, x:wx, y:wy};
    }
    // 空白天区不产星尘；已登记区域可以反复观测。
    if(res.added <= 0 && !G.World.locate(wx, wy).liveGalaxy){
      this.recalc();
      return {gain:0, crit, miss:true, layer, combo:S.combo, comboMult, stars:0,
        dust:0, chain:[], chainMult:1, x:wx, y:wy};
    }

    // 收入与本击的观测量挂钩，与“新增登记多少颗”无关：
    // 星表满了仍能继续测星，只是不会再多出新的已记录恒星。
    const dustGain = stars * AVG_VALUE * d.valueMult
      * (this.faction() && this.faction().id === 'f4' ? .5 : 1);
    S.dust += dustGain;
    S.prodTotal += dustGain;
    const capped = res.added <= 0;
    if(capped){
      this.recalc();
      return {gain:0, crit, capped:true, layer, combo:S.combo, comboMult, stars:0,
        dust:dustGain, chain:[], chainMult:1, x:wx, y:wy, hits:[]};
    }
    this.noteObserved();

    const chain = [];
    const hits = res.hits || [];
    if(res.whole && res.level !== 'cluster'){
      // 星海/星系级：一束光砸在落点，铺开交给泛光
      for(const h of hits){
        if(h.x == null) continue;
        chain.push({fx:wx, fy:wy, x:h.x, y:h.y, type:0, delay:0, hop:0});
      }
      this.recalc();
      return {gain:res.added, crit, locked:false, combo:S.combo, comboMult, stars:res.added,
        dust:dustGain, x:wx, y:wy, layer, target:hits.length?{sea:hits[0].sea, cluster:hits[0].cluster}:null,
        overflow:res.overflow||0, chain, chainMult:d.chainMult, hits,
        whole:true, level:res.level, blocks:res.blocks||[]};
    }
    // 每束光都射向它要登记的那颗星；时间表由 blocks 里的逐星时刻负责
    for(let i=0;i<hits.length && i<Sky.MAX_BEAMS;i++){
      const h = hits[i];
      if(h.x == null) continue;
      const delay = h.delay || 0;
      chain.push({fx:wx, fy:wy, x:h.x, y:h.y, type:h.type == null ? 0 : h.type, delay, hop:0});
    }
    const target = hits.length ? { sea:hits[0].sea, cluster:hits[0].cluster } : null;
    // 弹射：纯视觉，从刚点亮的星点继续跳到附近的星点上
    if(d.bounceTimes > 0 && hits.length && target){
      const arr = Sky.stars(target.sea, target.cluster);
      const base = G.World.clusterPos(target.sea, target.cluster);
      const litIndices = arr.map((_,i)=>i).filter(i=>Sky.starLit(target.sea,target.cluster,i));
      let wave = hits.slice(0, 3).map(h => h.i);
      for(let h=1; h<=d.bounceTimes; h++){
        if(!wave.length) break;
        const next = [];
        for(const oi of wave){
          const a0 = arr[oi];
          if(!a0) continue;
          let n = 0;
          for(let tries=0; tries<14 && n < Math.max(1, Math.ceil(d.bounceStars/3)); tries++){
            const j = litIndices[(Math.random() * litIndices.length) | 0];
            if(j === oi || !arr[j]) continue;
            const b0 = arr[j];
            chain.push({fx:base.x + a0.x, fy:base.y + a0.y,
                        x:base.x + b0.x, y:base.y + b0.y,
                        type:(j + h) % CFG.STAR_TYPES.length, delay:110*h + n*18, hop:h});
            next.push(j);
            n++;
          }
        }
        wave = next;
      }
    }

    this.recalc();
    return {gain:res.added, crit, locked:false, combo:S.combo, comboMult, stars:res.added, dust:dustGain,
      x:wx, y:wy, layer, target,
      overflow:res.overflow||0, chain, chainMult:d.chainMult, hits,
      whole:res.whole, level:res.level, blocks:res.blocks||[], value:res.value||0};
  },

  toggleMode(){
    const S = G.S.data;
    if(!S.dark.d1) return false;
    S.mode = S.mode === 'extinguish' ? 'observe' : 'extinguish';
    this.recalc();
    Bus.emit('modeChange', S.mode);
    return true;
  },

  extinguishClick(wx, wy){
    const S = G.S.data, d = this.d;
    if(!S.dark.d1) return {locked:true};
    S.stats.clicks++;
    const t = U.now();
    if(t - S.comboT < 420) S.combo = Math.min(300, (S.combo||0) + 1);
    else S.combo = 1;
    S.comboT = t;
    if(S.combo > S.stats.bestCombo) S.stats.bestCombo = S.combo;
    const comboBonus = 1 + Math.min(1, Math.floor(S.combo/10) * .05);

    const amount = d.clickStars * comboBonus * d.chainMult * d.dmEff;
    const hits = Uni.extinguishNear(wx, wy, amount);
    let applied = 0;
    for(const h of hits) applied += h.d;
    if(applied <= 0){
      this.recalc();
      return {gain:0, full:true, combo:S.combo, stars:0, chain:[]};
    }
    S.stats.extinguished = (S.stats.extinguished||0) + applied;
    const dm = applied * AVG_VALUE * d.darkMatterMult;
    S.darkMatter += dm;
    let dustGain = 0;
    if(S.dark.d4){
      dustGain = applied * AVG_VALUE * d.valueMult;
      S.dust += dustGain;
      S.prodTotal = (S.prodTotal || 0) + dustGain;
    }
    const chain = hits.map((h,i)=>({fx:wx, fy:wy, x:h.x, y:h.y, type:h.type, delay:i*22, hop:0, dead:true}));
    if(S.dark.d6) this.noteObserved();
    this.checkMilestones();
    this.checkEndings();
    this.recalc();
    return {gain:applied, dm, dust:dustGain, combo:S.combo, stars:amount, chain,
      chainMult:d.chainMult, x:wx, y:wy, extinguish:true, hits};
  },

  darkAvailable(def){
    const S = G.S.data;
    if(!S.darkUnlocked) return false;
    if(S.dark[def.id]) return false;
    return true;
  },
  darkCost(def){
    return {dm:def.cost.dm||0, frag:def.cost.frag||0};
  },
  buyDarkTech(def){
    const S = G.S.data;
    if(!this.darkAvailable(def)) return false;
    const c = def.cost;
    if((c.dm||0) > S.darkMatter) return false;
    if((c.frag||0) > S.fragments) return false;
    S.darkMatter -= c.dm||0;
    S.fragments -= c.frag||0;
    S.dark[def.id] = true;
    if(def.id === 'd9') Uni.reviveAll();
    if(def.id === 'd6' || def.id === 'd9'){ Uni.syncObserved(); this.noteObserved(); }
    this.recalc();
    Bus.emit('buy', {type:'dark', id:def.id});
    return true;
  },

  checkEndings(){
    const S = G.S.data;
    const ratio = Uni.destroyedRatio();
    for(let i=0;i<CFG.WARN_STAGES.length;i++){
      const st = CFG.WARN_STAGES[i];
      if(ratio >= st.ratio && (S.warnStage|0) < i+1){
        S.warnStage = i+1;
        if(!S.logs.includes(st.log)) S.logs.push(st.log);
        Bus.emit('warnStage', {stage:i+1, info:st, ratio});
      }
    }
    if(S.observed >= CFG.UNIVERSE_STARS && ratio < .1 && !S.endings.door){
      S.endings.door = true;
      Bus.emit('ending', {kind:'door'});
    }
    if(S.dark.d10 && ratio >= .995 && !S.endings.zero && !S.endings.last && !S.finalPending){
      S.finalPending = true;
      Bus.emit('finalChoice');
    }
    if(S.endings.door && S.endings.zero && !S.endings.echo){
      S.endings.echo = true;
      if(!S.logs.includes(50)) S.logs.push(50);
      Bus.emit('trueEnding');
    }
    this.collectLogs();
  },

  resolveFinal(extinguish){
    const S = G.S.data;
    S.finalPending = false;
    if(extinguish){
      S.endings.zero = true;
      if(!S.logs.includes(48)) S.logs.push(48);
      Bus.emit('ending', {kind:'zero'});
    } else {
      S.endings.last = true;
      S.mode = 'observe';
      Bus.emit('modeChange',S.mode);
      if(!S.logs.includes(49)) S.logs.push(49);
      Bus.emit('ending', {kind:'last'});
    }
    this.recalc();
  },

  vacuum(){
    const S = G.S.data, d = this.d;
    if(!S.dark.d8) return false;
    const now = Date.now();
    if(now < (S.vacuumAt || 0)) return false;
    S.vacuumAt = now + 300000;
    const loc = G.World.locate(this.cameraX || 0, this.cameraY || 0);
    if(!loc.liveGalaxy) return 0;
    const pool = [];
    for(let i=0;i<CFG.CLUSTERS_PER_SEA;i++){
      if(Sky.clusterRemain(loc.si, i) < 0.5) pool.push(i);
    }
    if(!pool.length) return 0;
    let hit = 0;
    const take = Math.ceil(pool.length * .05);
    for(let k=0;k<take;k++){
      const i = pool[(Math.random()*pool.length)|0];
      const per = Sky.clusterStars(loc.si, i);
      hit += Uni.extinguishAt(loc.si, i, per);
    }
    S.stats.extinguished = (S.stats.extinguished||0) + hit;
    S.darkMatter += hit * AVG_VALUE * d.darkMatterMult;
    Bus.emit('vacuum', {amount:hit});
    this.checkEndings();
    this.recalc();
    return hit;
  },

  tick(dt, camX, camY){
    const S = G.S.data;
    this.cameraX = camX || 0; this.cameraY = camY || 0;
    this.tickCombo(dt);
    this.recalcT = (this.recalcT || 0) + dt;
    if(this.recalcT > .5){ this.recalcT = 0; this.recalc(); }
    const d = this.d;
    const dps = d.dps;
    let added = 0, overflow = 0;
    if(dps > 0){
      const res = Uni.allocate(dps, dt, camX, camY);
      added = res.added;
      overflow = res.overflow;
      for(const c of res.completions){
        Bus.emit('sectorComplete', {x:c.x, y:c.y, research:0, quiet:true});
      }
    }
    // 星尘按生产结算，不受周围星区是否已满、全表是否完成影响
    const earned = d.dustPerSec * dt;
    S.dust += earned;
    S.prodTotal += earned;
    this.noteObserved();
    S.stats.playTime += dt;
    if(U.now() - this.lastMilestoneCheck > 400){
      this.lastMilestoneCheck = U.now();
      this.checkMilestones();
      this.checkEndings();
      if(S.settings.autoBuy && S.coreUpgrades.u5) this.autoBuy(dt);
    }
    return {added, overflow};
  },

  autoBuy(dt){
    this.autoTimer += dt;
    if(this.autoTimer < 1.4) return;
    this.autoTimer = 0;
    const S = G.S.data;
    // 优先买已达标的设施升级（×2 性价比极高）
    for(const b of CFG.BUILDINGS){
      const up = this.facilityNextUp(b.id);
      if(!up || (S.buildings[b.id] || 0) < up.need) continue;
      if(S.dust >= this.upgradeCost(up)){ this.buyUpgrade(up); return; }
    }
    let best = null, bestScore = 0;
    for(const def of CFG.BUILDINGS){
      if(!this.buildingUnlocked(def)) continue;
      const owned = S.buildings[def.id] || 0;
      const price = this.price(def, owned, 1);
      if(S.dust < price) continue;
      const score = def.out * this.facilityUpMult(def.id) / price;
      if(score > bestScore){ bestScore = score; best = def; }
    }
    if(best) this.buyBuilding(best, 1);
  },

  checkMilestones(){
    const S = G.S.data;
    S.milestones = S.milestones || {};
    const cov = Uni.galaxyProgress();
    const cur = Uni.currentObserved();
    for(const m of CFG.MILESTONES){
      if(S.milestones[m.id]) continue;
      const hit = m.pct != null ? cov >= m.pct - 1e-9 : cur >= (m.n || 0);
      if(!hit) continue;
      S.milestones[m.id] = true;
      if(m.log && !S.logs.includes(m.log)) S.logs.push(m.log);
      Bus.emit('milestone', m);
      if(m.prestige) Bus.emit('prestigeUnlock', m);
    }
    this.collectLogs();
  },

  collectLogs(){
    const S=G.S.data;
    for(const log of CFG.LOGS){
      if(log.unlock && !S.logs.includes(log.id) && log.unlock(S)) S.logs.push(log.id);
    }
  },

  /* 研究只在历史最高单轮登记首次突破时发放，跃迁不能重领 */
  noteObserved(){
    const S = G.S.data;
    const cur = Uni.observedTotal();
    if(cur > (S.bestObserved || 0)) S.bestObserved = cur;
    this.checkObsMilestones();
  },
  checkObsMilestones(){
    const S = G.S.data;
    const best = S.bestObserved || 0;
    S.obsMilestones = S.obsMilestones || {};
    for(const m of CFG.OBS_MILESTONES){
      if(S.obsMilestones[m.id] || best < m.n) continue;
      S.obsMilestones[m.id] = true;
      const mul = (this.derived ? this.derived.researchMul : 1) || 1;
      S.researchCarry = (S.researchCarry || 0) + m.r * mul;
      const gain = Math.floor(S.researchCarry + 1e-9);
      S.researchCarry -= gain;
      S.research += gain;
      S.stats.researchEarned += gain;
      Bus.emit('obsMilestone', {info:m, research:gain});
    }
  },

  /* 跃迁：按历史累计生产计算尚未结算的星核 */
  coresTotalFrom(prodTotal){
    return Math.floor(Math.sqrt(Math.max(0, prodTotal || 0) / PRESTIGE_K));
  },
  coresPending(){
    const S = G.S.data;
    return Math.max(0, this.coresTotalFrom(S.prodTotal || 0) - (S.coresTotal || 0));
  },
  nextCoreAt(){
    const S = G.S.data;
    const n = (S.coresTotal || 0) + 1;
    return n * n * PRESTIGE_K;
  },

  coresFor(n){
    return this.coresTotalFrom(n);
  },
  galaxiesArchived(){ return Uni.archivedCount(); },
  mvTarget(){
    return CFG.HIERARCHY.galaxiesPerUniverse;
  },
  mvRequirement(){
    return CFG.HIERARCHY.galaxiesPerUniverse;
  },
  sealReady(){
    return Uni.archivedCount() >= CFG.HIERARCHY.galaxiesPerUniverse;
  },
  mvCoverage(){
    return U.clamp(G.S.data.observed / (CFG.UNIVERSE_STARS || 2e11), 0, 1);
  },
  prestigeReady(){
    return this.coresPending() >= 1;
  },
  rollMvMod(exclude){
    const mods = CFG.MV_MODS.filter(m=>!exclude || m.id !== exclude);
    return mods[Math.floor(Math.random()*mods.length)] || CFG.MV_MODS[0];
  },
  softReset(keepBuildings, advanceGalaxy){
    const S = G.S.data;
    const keepTech = S.tech || {}, keepVision = S.vision || 1;
    if(advanceGalaxy !== false && Uni.galaxyFull()) Uni.archiveGalaxy();
    Uni.resetRun();
    S.tech = keepTech;
    S.vision = keepVision;
    S.dust = 0;
    S.research = 0;
    S.milestones = {};
    S.upgrades = {};
    S.buffs = [];
    S.anchors = [];
    S.combo = 0; S.comboT = 0; S.comboVal = 1; S.comboSpan = 0; S.clickTimes = [];
    S.passiveCarry = 0;
    S.observatory.cooldown = Math.max(25,S.observatory.cooldown);
    if(S.observatory.offer) delete S.observatory.offer.marker;
    S.dark = {};
    S.mode = 'observe';
    S.finalPending = false;
    S.buildings = {};
    CFG.BUILDINGS.forEach(b=>S.buildings[b.id]=0);
    S.megas = {};
    CFG.MEGAS.forEach(m=>S.megas[m.id]=0);
    if(keepBuildings){ S.buildings.b1 = 10; S.buildings.b2 = 5; }
    S.runStart = Date.now();
    Uni.computeVisibleCap();
    Uni.rebuildIncomplete();
    Uni.syncObserved();
    this.recalc();
  },
  /* 封存总表：只登记完成纪录，不再清空设施、不再单独发星核 */
  recordSeal(){
    const S = G.S.data;
    if(!this.sealReady()) return null;
    S.mv.lit = (S.mv.lit || 0) + 1;
    S.mv.life = S.mv.lit;
    S.stats.tablesCompleted = (S.stats.tablesCompleted || 0) + 1;
    S.endings.door = true;
    this.collectLogs();
    Bus.emit('universeSeal', {lit:S.mv.lit});
    return {lit:S.mv.lit, total:CFG.HIERARCHY.galaxiesPerUniverse};
  },
  sealUniverse(){ return this.recordSeal(); },

  doPrestige(factionId){
    const S = G.S.data;
    const cores = this.coresPending();
    if(cores < 1) return false;
    S.cores += cores;
    S.coresTotal = (S.coresTotal || 0) + cores;
    S.stats.prestiges++;
    S.stats.runs++;
    if(factionId){ S.faction = factionId; S.stats.factionsUsed = S.stats.factionsUsed || {}; S.stats.factionsUsed[factionId] = true; }
    const keepLogs = S.logs, keepAch = S.achievements, keepStats = S.stats;
    const keepUpgrades = S.coreUpgrades, keepSettings = S.settings, keepFaction = S.faction;
    const keepTech = S.tech || {}, keepVision = S.vision || 1;
    const keepResearch = S.research;
    const keepBest = S.bestObserved || 0, keepObsMs = S.obsMilestones || {};
    const keepMv = S.mv || {};
    // 本轮未完成的星系不伪造归档
    this.softReset(false, false);
    S.logs = keepLogs;
    S.achievements = keepAch;
    S.stats = keepStats;
    S.coreUpgrades = keepUpgrades;
    S.settings = keepSettings;
    S.faction = keepFaction;
    S.tech = keepTech;
    S.vision = keepVision;
    S.research = keepResearch;
    S.bestObserved = keepBest;
    S.obsMilestones = keepObsMs;
    S.mv = keepMv;
    S.mv.on = true;
    S.mv.mod = this.rollMvMod(S.mv.mod && S.mv.mod.id);
    if(keepUpgrades.u2){ S.buildings.b1 = 10; S.buildings.b2 = 5; }
    if(keepUpgrades.u8) this.installMega(CFG.MEGAS[0],true);
    if(keepUpgrades.u10) S.buildings.b4 = 1;
    Uni.computeVisibleCap();
    Uni.rebuildIncomplete();
    Uni.syncObserved();
    this.recalc();
    Bus.emit('prestige', {cores});
    return {cores};
  },

  buyCore(id){
    const S = G.S.data;
    const def = CFG.CORE_UPGRADES.find(u=>u.id===id);
    if(!def || S.coreUpgrades[id]) return false;
    if(S.cores < def.cost) return false;
    S.cores -= def.cost;
    S.coreUpgrades[id] = true;
    this.recalc();
    return true;
  },

  offlineEarnings(seconds, now){
    this.recalc();
    const d = this.d;
    const cap = d.offlineHours * 3600;
    const raw = Math.max(0, Number.isFinite(seconds) ? seconds : 0);
    const sec = Math.min(raw, cap);
    const tNow = Number.isFinite(now) ? now : Date.now();
    /* 从离开时刻起只结算前 cap 秒，用离开时的设施配置；增益按真实截止时刻分段。 */
    const start = tNow - raw * 1000;
    const end = start + sec * 1000;
    const points = [start, end];
    for(const b of (G.S.data.buffs || [])){
      if(b && b.kind === 'mult' && b.until > start && b.until < end) points.push(b.until);
    }
    points.sort((a,c)=>a-c);
    let stars = 0, dust = 0;
    for(let i=0;i<points.length-1;i++){
      const t0 = points[i], t1 = points[i+1];
      const dt = (t1 - t0) / 1000;
      if(dt <= 0) continue;
      const mul = this.facilityBuffAt(t0);
      stars += d.baseDps * mul * d.offlineEff * dt;
      dust += d.baseDustPerSec * mul * d.offlineEff * dt;
    }
    return {seconds:sec, stars, dust, capped: raw > cap, baseDustPerSec:d.baseDustPerSec, offlineEff:d.offlineEff};
  },
  applyOffline(seconds){
    const S = G.S.data;
    const e = this.offlineEarnings(seconds);
    if(e.stars <= 0 && e.dust <= 0) return null;
    const planned = e.stars;
    const budget = planned + (S.passiveCarry || 0);
    let left = Math.floor(budget + 1e-9), added = 0;
    S.passiveCarry = Math.max(0,budget-left);
    for(let i=0;i<CFG.GALAXIES_PER_UNIVERSE && left>0;i++){
      if(Uni.archivedCount() >= CFG.GALAXIES_PER_UNIVERSE) break;
      const p = G.World.clusterPos(0,0);
      const res = Uni.record(p.x,p.y,Math.min(left,Uni.galaxyRemain()),{child:true,passive:true});
      added += res.added; left -= res.added;
      this.checkMilestones();
      if(Uni.galaxyFull()){
        if(G.Game && G.Game.started) G.Game.archiveGalaxy();
        else { Uni.archiveGalaxy(); G.World.clear(); }
      } else if(!res.added) break;
    }
    // 收入不被星表容量截断；登记不到新星也照常到账。星尘沿用离开时分段结果，不用登录瞬间倍率重算。
    e.stars = added;
    S.dust += e.dust;
    S.prodTotal = (S.prodTotal || 0) + e.dust;
    S.lastSeen = Date.now();
    this.noteObserved();
    this.checkMilestones();
    this.recalc();
    return e;
  }
};

G.Econ = Econ;
G.AVG_VALUE = AVG_VALUE;
G.PRESTIGE_AT = PRESTIGE_AT;
})();
