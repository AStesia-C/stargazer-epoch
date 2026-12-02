/* 随机发现：只保留一张卡片，无任务目标、接取或限时领取。 */
(function(){
const G = window.G, C = G.CFG;
const O = {
  definitions:C.DISCOVERIES,
  get state(){ return G.S.data.observatory; },
  definition(id){ return this.definitions.find(d=>d.id===id); },
  available(){
    const S=G.S.data;
    return this.definitions.filter(d=>(!d.tech || S.tech[d.tech]) &&
      (!d.dark || (S.observed>=2e9 && !S.darkUnlocked)));
  },
  allTechOwned(){
    const S=G.S.data;
    return C.TECH.every(t=>!!S.tech[t.id]);
  },
  seen(kind){
    return (this.state.history || []).some(h=>h && h.kind===kind);
  },
  availableLocate(){
    const def=this.state.offer && this.definition(this.state.offer.kind);
    return !!(def && def.locate && this.state.offer.marker);
  },
  attachMarker(offer){
    const def=this.definition(offer.kind);
    if(!def || !def.locate){ delete offer.marker; return offer; }
    const S=G.S.data;
    const home=(G.World && G.World.clusterPos) ? G.World.clusterPos(0,0) : {x:0,y:0};
    let pos=null;
    if(G.Universe && G.Universe.randomLitStar){
      const cx=(G.Econ && G.Econ.cameraX != null) ? G.Econ.cameraX : home.x;
      const cy=(G.Econ && G.Econ.cameraY != null) ? G.Econ.cameraY : home.y;
      pos=G.Universe.randomLitStar(cx,cy,2);
    }
    offer.marker={x:(pos||home).x, y:(pos||home).y, galaxy:S.galaxy||1};
    return offer;
  },
  clearMarker(){
    const offer=this.state.offer;
    if(offer) delete offer.marker;
  },
  /* 星空标记不得打断已经开始的连续观测点击；画面外指示和主动定位不受此限。 */
  markerTapPolicy(kind){
    const S=G.S.data;
    const mid=(S.comboVal||1)>1.05 || ((S.clickTimes||[]).length>=2);
    if(kind==='mark' && mid) return 'defer';
    return 'open';
  },
  offer(id){
    const s=this.state;
    if(s.offer) return false;
    const available=this.available();
    const options=available.filter(d=>d.id!==s.lastKind);
    const special=available.find(d=>d.dark);
    const def=id ? available.find(d=>d.id===id) : special || options[Math.floor(Math.random()*options.length)] || available[0];
    if(!def) return false;
    const d=G.Econ.d;
    const reward=(def.reward==='research' && this.allTechOwned()) ? 'dust' : def.reward;
    let amount, duration;
    if(reward==='boost'){
      amount=def.amount || 2;
      duration=def.duration || 180000;
    }else{
      amount=reward==='fragments' ? 1 : reward==='research' ? Math.min(8,1+G.S.data.vision) :
        Math.floor(Math.max(40,d.dustPerSec*15,d.clickAuto*2.6*5));
    }
    s.serial=(s.serial || 0)+1;
    s.offer={kind:def.id,reward,amount,serial:s.serial};
    if(duration) s.offer.duration=duration;
    this.attachMarker(s.offer);
    G.S.save();
    G.Bus.emit('observationOffer',{name:def.name});
    return true;
  },
  rewardLabel(offer){
    if(offer.reward==='boost'){
      const sec=Math.max(1,Math.round((offer.duration||0)/1000));
      return '设施产出 ×'+offer.amount+' · '+sec+' 秒';
    }
    return G.U.fmt(offer.amount)+' '+({dust:'星尘',research:'研究',fragments:'研究残片'}[offer.reward]);
  },
  resolve(serial){
    const s=this.state,offer=s.offer;
    if(!offer || offer.serial!==serial) return false;
    const def=this.definition(offer.kind);
    if(!def) return false;
    // 先消费卡片。连点和旧面板回调不能再次领取，也不能领取下一张卡片。
    s.offer=null;s.lastKind=def.id;s.cooldown=90+Math.floor(Math.random()*61);s.completed++;
    const S=G.S.data;
    if(offer.reward==='boost'){
      G.Econ.addBuff({kind:'mult',value:offer.amount,duration:offer.duration,label:def.name+' ×'+offer.amount});
    }else{
      // 直接赠送不计入跃迁产值。
      S[offer.reward]+=offer.amount;
      if(offer.reward==='research') S.stats.researchEarned+=offer.amount;
    }
    if(def.dark){S.darkUnlocked=true;S.darkEventShown=true;}
    if(def.log && !S.logs.includes(def.log)) S.logs.push(def.log);
    s.history.unshift({kind:def.id,text:def.result});s.history=s.history.slice(0,12);
    G.Econ.recalc();G.S.save();
    G.Bus.emit('observationResult',{text:def.name+' · +'+this.rewardLabel(offer),success:true});
    if(def.dark) G.Bus.emit('darkDiscovery');
    return {name:def.name,text:def.result,reward:this.rewardLabel(offer)};
  },
  dismiss(serial){
    const s=this.state;
    if(!s.offer || s.offer.serial!==serial) return false;
    s.lastKind=s.offer.kind;s.offer=null;s.cooldown=90;G.S.save();return true;
  },
  tick(dt){
    if(!Number.isFinite(dt) || dt<=0 || document.hidden) return;
    const s=this.state;
    if(s.offer) return;
    s.cooldown=Math.max(0,s.cooldown-dt);
    if(!s.cooldown && (G.S.data.stats.clicks>=5 || G.S.data.observed>=100)) this.offer();
  },
  summary(){
    const s=this.state;
    if(s.offer) return {title:'发现 · '+this.definition(s.offer.kind).name,detail:this.seen(s.offer.kind)?'再次出现 · 可快速领取':'点击处理'};
    return {title:'观测发现',detail:s.completed ? '已处理 '+s.completed+' 份' : '暂无新记录'};
  }
};
G.Observatory=O;
})();
