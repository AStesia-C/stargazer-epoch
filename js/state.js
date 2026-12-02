(function(){
const G = window.G, CFG = G.CFG;
const SAVE_VERSION = 4;
const SAVE_KEY = 'stargazer_epoch_save_v4';

function defaultState(){
  const buildings = {}, megas = {};
  CFG.BUILDINGS.forEach(b=>buildings[b.id]=0);
  CFG.MEGAS.forEach(m=>megas[m.id]=0);
  return {
    v:SAVE_VERSION,
    dust:0, observed:0, research:0, cores:0,
    prodTotal:0, coresTotal:0, bestObserved:0, obsMilestones:{},
    buildings, upgrades:{}, coreUpgrades:{}, milestones:{}, tech:{},
    vision:1, galaxy:1, archived:[],
    // 稀疏星图账本，满团不保存位图。
    seas:{}, nodes:{}, bits:{}, completion:{clusters:{}, seas:{}, count:0},
    passiveCarry:0, researchCarry:0, galaxyOwn:0, dead:{}, seenLayers:{},
    observatory:{version:2, offer:null, cooldown:25, completed:0, serial:0, lastKind:null, history:[]},
    dark:{}, darkMatter:0, fragments:0, darkUnlocked:false, mode:'observe', warnStage:0, endings:{},
    megas, anchors:[], buffs:[], faction:null, factionUses:{},
    mv:{on:false, lit:0, life:0, req:10, mult:1, mod:null, cycles:0},
    combo:0, comboT:0, comboVal:1, comboGap:0, comboSpan:0, clickTimes:[],
    stats:{totalObserved:0, clicks:0, crits:0, meteors:0, bestCombo:0,
      buildingsBuilt:0, megasBuilt:0, prestiges:0, playTime:0, runs:1,
      factionsUsed:{}, researchEarned:0, tablesCompleted:0},
    logs:[], achievements:{},
    settings:{sound:true, music:true, reduceFx:false, autoBuy:false},
    lastSeen:Date.now(), lastSave:Date.now(), runStart:Date.now(), intro:false
  };
}

const S = {
  data:null,
  init(){
    this.clearObsoleteSaves();
    this.data = this.load() || defaultState();
    this.normalize(this.data);
    return this.data;
  },
  // 只校验本版数据；旧版进度不转换、不发放补偿。
  normalize(s){
    const d = defaultState();
    for(const k in d) if(!(k in s)) s[k] = d[k];
    for(const k of ['stats','settings','buildings','megas','tech','upgrades','coreUpgrades','milestones',
      'bits','nodes','seas','dead','achievements','obsMilestones','seenLayers','dark','endings','mv']){
      if(!s[k] || typeof s[k] !== 'object' || Array.isArray(s[k])) s[k] = d[k];
    }
    s.tech = Object.fromEntries(CFG.TECH.filter(t=>s.tech[t.id]).map(t=>[t.id,true]));
    for(const t of CFG.TECH) if(s.tech[t.id] && t.vision) s.vision = Math.max(s.vision || 1,t.vision);
    for(const k of ['dust','research','cores','coresTotal','prodTotal','bestObserved',
      'passiveCarry','researchCarry','darkMatter','fragments','lastSeen','lastSave','runStart']){
      if(!Number.isFinite(s[k]) || s[k] < 0) s[k] = d[k];
    }
    s.cores = Math.floor(s.cores);
    s.coresTotal = Math.max(s.cores,Math.floor(s.coresTotal));
    if(!s.completion || !s.completion.clusters || typeof s.completion.clusters !== 'object' ||
      !s.completion.seas || typeof s.completion.seas !== 'object') s.completion = d.completion;
    if(!s.observatory || typeof s.observatory !== 'object' || Array.isArray(s.observatory)) s.observatory = d.observatory;
    const o = s.observatory;
    for(const k in d.observatory) if(!(k in o)) o[k] = d.observatory[k];
    for(const k of ['cooldown','completed','serial'])
      if(!Number.isFinite(o[k]) || o[k] < 0) o[k] = d.observatory[k];
    o.completed = Math.floor(o.completed); o.serial = Math.floor(o.serial);
    const kinds = CFG.DISCOVERIES.map(d=>d.id);
    o.history = Array.isArray(o.history) ? o.history.filter(h=>h && kinds.includes(h.kind) && typeof h.text === 'string').slice(0,12) : [];
    const a = o.offer;
    const rewards = ['dust','research','fragments','boost'];
    if(a && (!kinds.includes(a.kind) || !rewards.includes(a.reward) ||
      !Number.isSafeInteger(a.serial) || a.serial < 1 || !Number.isFinite(a.amount) || a.amount < 0)) o.offer = null;
    if(o.offer && o.offer.reward === 'boost' && (!Number.isFinite(o.offer.duration) || o.offer.duration <= 0)) o.offer = null;
    if(o.offer){
      o.serial = Math.max(o.serial,o.offer.serial);
      const mk = o.offer.marker;
      if(mk){
        if(!Number.isFinite(mk.x) || !Number.isFinite(mk.y) ||
          !Number.isInteger(mk.galaxy) || mk.galaxy<1 || mk.galaxy>CFG.GALAXIES_PER_UNIVERSE) delete o.offer.marker;
      }
    }
    s.combo = 0; s.comboT = 0; s.comboVal = 1; s.comboSpan = 0; s.clickTimes = [];
    if(!Array.isArray(s.archived)) s.archived = [];
    s.galaxy = G.U.clamp(s.galaxy|0 || 1,1,CFG.GALAXIES_PER_UNIVERSE);
    for(const k in d.stats) if(!(k in s.stats)) s.stats[k] = d.stats[k];
    for(const k in d.settings) if(!(k in s.settings)) s.settings[k] = d.settings[k];
    CFG.BUILDINGS.forEach(b=>{s.buildings[b.id] = Number.isFinite(s.buildings[b.id]) ? Math.max(0,Math.floor(s.buildings[b.id])) : 0;});
    CFG.MEGAS.forEach(m=>{s.megas[m.id] = s.megas[m.id] > 0 ? 1 : 0;});
    if(!Number.isFinite(s.galaxyOwn)) s.galaxyOwn = 0;
    for(const k in s.seas){
      const v = s.seas[k];
      if(!Number.isFinite(v) || v <= 0) delete s.seas[k];
    }
    for(const k in s.nodes){
      const v = s.nodes[k];
      if(!Number.isFinite(v) || v < 0) delete s.nodes[k];
      else s.nodes[k] = Math.min(CFG.STARS_PER_CLUSTER,Math.floor(v));
    }
    for(const key in s.bits){
      const b = s.bits[key], n = s.nodes[key] || 0;
      let count = 0;
      if(Array.isArray(b)) for(const byte of b){let v=byte&255;while(v){v&=v-1;count++;}}
      if(!Array.isArray(b) || b.length !== Math.ceil(CFG.STARS_PER_CLUSTER/8) ||
        b.some(v=>!Number.isInteger(v) || v<0 || v>255) || count !== n || n === CFG.STARS_PER_CLUSTER) delete s.bits[key];
    }
    s.buffs = (Array.isArray(s.buffs) ? s.buffs : []).filter(b=>b && b.until > Date.now());
    if(!Array.isArray(s.logs)) s.logs = [];
    const seen = new Set();
    s.anchors = (Array.isArray(s.anchors) ? s.anchors : []).filter(a=>{
      if(!a || !s.megas[a.m] || seen.has(a.m) || !Number.isFinite(a.x) || !Number.isFinite(a.y) ||
        !Number.isInteger(a.galaxy) || a.galaxy<1 || a.galaxy>CFG.GALAXIES_PER_UNIVERSE) return false;
      seen.add(a.m);return true;
    });
    for(const k in d.mv) if(!(k in s.mv)) s.mv[k] = d.mv[k];
    for(const k of ['lit','life','req','mult','cycles']) if(!Number.isFinite(s.mv[k])) s.mv[k] = d.mv[k];
    if(s.stats.prestiges > 0) s.mv.on = true;
    if(s.mode !== 'extinguish') s.mode = 'observe';
    s.vision = G.U.clamp(s.vision|0,1,CFG.VISIONS.length);
    s.bestObserved = Math.max(s.bestObserved,Number.isFinite(s.observed) ? s.observed : 0);
  },
  clearObsoleteSaves(){
    const keys = new Set();
    for(const v of [1,2,3]) for(const suffix of ['', '_backup', '_pre_tech_v2']) keys.add('stargazer_epoch_save_v'+v+suffix);
    try{
      for(let i=0;i<localStorage.length;i++){
        const key = localStorage.key(i);
        if(/^stargazer_epoch_save_v[123](?:_|$)/.test(key)) keys.add(key);
      }
      for(const key of keys) localStorage.removeItem(key);
    }catch(_){}
  },
  save(){
    if(!this.data) return false;
    this.data.lastSeen = Date.now(); this.data.lastSave = Date.now();
    try{
      const raw = JSON.stringify(this.data), previous = localStorage.getItem(SAVE_KEY);
      if(previous){
        try{if(JSON.parse(previous).v === SAVE_VERSION) localStorage.setItem(SAVE_KEY+'_backup',previous);}catch(_){}
      }
      localStorage.setItem(SAVE_KEY,raw);
      this.saveFailed = false;return true;
    }catch(_){this.saveFailed = true;return false;}
  },
  load(){
    for(const key of [SAVE_KEY,SAVE_KEY+'_backup']){
      try{
        const s = JSON.parse(localStorage.getItem(key));
        if(!s || typeof s !== 'object' || Array.isArray(s) || s.v !== SAVE_VERSION) continue;
        this.normalize(s);return s;
      }catch(_){}
    }
    return null;
  },
  wipe(){
    this.clearObsoleteSaves();
    try{localStorage.removeItem(SAVE_KEY);localStorage.removeItem(SAVE_KEY+'_backup');}catch(_){}
    this.data = defaultState();
  }
};
G.S = S;
G.defaultState = defaultState;
})();
