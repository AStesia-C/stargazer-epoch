(function(){
const G = window.G, CFG = G.CFG, U = G.U, Uni = G.Universe, Sky = G.Sky, Econ = G.Econ, R = G.Renderer, UI = G.UI;

const Game = {
  last:0, acc:0, speed:1, meteorT:0, nextMeteor:70, eventT:0, nextEvent:180,
  achT:0, saveT:0, started:false, awayAt:0,

  boot(){
    const S = G.S.init();
    Uni.computeVisibleCap();
    Econ.init();
    R.init(document.getElementById('map'));
    UI.init();

    R.onTap = (wx, wy, sx, sy, near)=>this.tap(wx, wy, sx, sy, near);
    /* 撞到缩放极限：告诉玩家是"视野不够"，不是"卡住了" */
    R.onZoomCap = (dir)=>{
      /* 推近是固定 3×，不需要科技，也不弹提示 */
      if(dir === 'in') return;
      const t = U.now();
      if(t - (this._capT || -1e9) < 3600) return;
      this._capT = t;
      const S = G.S.data;
      const next = (G.CFG.TECH || []).find(x => x.vision > S.vision && !(S.tech||{})[x.id]);
      if(!next){ UI.toast('已显示全部星图'); return; }
      UI.toast('望不远了 · 研究「' + next.name + '」');
    };
    this.bindBus();
    this.offlineCheck();
    this.bindLifecycle();

    if(!S.intro){
      S.intro = true;
      setTimeout(()=>UI.openIntro(), 650);
    }

    if(G.S.data.vision) R.setVision();
    this.last = performance.now();
    requestAnimationFrame(t=>this.loop(t));
    this.debugSetup();
    this.started = true;
  },

  bindBus(){
    G.Bus.on('observationOffer', e=>UI.toast('新发现 · '+e.name));
    G.Bus.on('darkDiscovery', ()=>{ UI.updateMode(); if(UI.tab==='tech') UI.buildTab('tech'); });
    G.Bus.on('observationResult', e=>{UI.toast(e.text,e.success?'gold':'');if(e.success) G.Audio.tech();});
    G.Bus.on('warnStage', (w)=>{
      UI.toast('警告 · ' + w.info.text, 'red');
      UI.flashRed();
      G.Audio.warn(w.stage);
    });
    G.Bus.on('modeChange', (mode)=>{
      UI.toast(mode === 'extinguish' ? '熄灭模式' : '观测模式', mode === 'extinguish' ? 'red' : '');
      UI.updateMode();
    });
    G.Bus.on('vacuum', (v)=>{
      UI.toast('真空衰变 · 熄灭 ' + U.fmt(v.amount) + ' 颗恒星', 'red');
      UI.flashRed();
    });
    G.Bus.on('finalChoice', ()=>this.finalChoice());
    G.Bus.on('ending', (e)=>this.ending(e.kind));
    G.Bus.on('trueEnding', ()=>{
      UI.cinema({big:'对 照 档 案', small:'全天星表与试验报告已并列保存', dur:4500});
    });
    G.Bus.on('milestone', (m)=>{
      const label = m.name;
      UI.toast(label + (m.r ? '  +' + m.r + ' 研究' : ''), 'gold');
      G.Audio.milestone();
      UI.flash();
      if(m.big) UI.cinema({big:m.name, small:'本星系 ' + fmtNum(CFG.GALAXY_STARS) + ' 颗恒星已记录', dur:3200});
      if(m.prestige) UI.toast('本星系已记录完毕 · 可归档', 'gold');
    });
    G.Bus.on('clusterComplete', (c)=>{
      const now = U.now();
      if(now - (this._lastSectorFx || 0) < 200) return;
      this._lastSectorFx = now;
      R.addSectorBurst(c.x || 0, c.y || 0, '#ffd36b');
      /* 居中飘字：几簇同时完成时不能全叠在同一个 y 上 */
      this._slot = ((this._slot || 0) + 1) % 3;
      R.addFloat(R.w/2, R.h*.54 + this._slot * 26, (c.seas ? '星海已记录完毕' : '星团已记录完毕'), '#ffd36b', 12);
      G.Audio.sector();
    });
    G.Bus.on('seaComplete', (c)=>{
      R.addSectorBurst(c.x || 0, c.y || 0, '#ffd36b');
      this._slot = ((this._slot || 0) + 1) % 3;
      R.addFloat(R.w/2, R.h*.50 + this._slot * 26, '星海完成 · ' + U.fmt(c.count || 0) + ' 个星团', '#ffd36b', 13);
      G.Audio.milestone();
    });
    G.Bus.on('obsMilestone', (e)=>{
      UI.toast(e.info.name + ' · +' + U.fmt(e.research) + ' 研究', 'gold');
      G.Audio.tech();
    });
    G.Bus.on('galaxyFull', ()=>{ this.archivePending = true; });
    G.Bus.on('visionUp', ()=>{
      const S = G.S.data;
      UI.updateChapter(true);
      R.setVision();
      UI.flash();
      G.Audio.milestone();
      UI.cinema({big:'视野 ' + G.ROMAN[S.vision-1], small:Econ.visionInfo().name, dur:2400});
    });
    G.Bus.on('megaBuilt', (m)=>{
      const def = m.def;
      UI.cinema({big:def.name, small:'已建成 · 设施产出 ×'+def.mult, dur:2400});
      UI.flash();
      G.Audio.prestige();
      UI.toast('设施收入 '+U.fmt(m.before)+' → '+U.fmt(m.after)+' 星尘/秒', 'gold');
    });
    G.Bus.on('buy', (b)=>{ if(b.type === 'building') G.Audio.buy(); });
    G.Bus.on('universeSeal', (r)=>{
      UI.toast('总表记录已保存 · 第 ' + r.lit + ' 份', 'gold');
    });
  },

  tap(wx, wy, sx, sy, near){
    const S = G.S.data;
    if(!this.firstTouch){
      this.firstTouch = true;
      G.Audio.resume();
      if(S.settings.music) G.Audio.startMusic();
    }
    const met = R.hitMeteor(sx, sy);
    if(met){
      this.collectMeteor(met, sx, sy);
      return;
    }
    if(R.hitDiscovery && G.Observatory){
      const mark = R.hitDiscovery(sx, sy);
      if(mark && G.Observatory.markerTapPolicy(mark.kind) === 'open'){
        if(G.UI && G.UI.openObservation) G.UI.openObservation();
        return;
      }
    }
    if(S.mode === 'extinguish' && S.dark.d1){
      this.extinguishTap(wx, wy, sx, sy);
      return;
    }
    const res = Econ.click(wx, wy);
    if(res.locked){
      R.addRipple(sx, sy, '#2f3a52');
      return;
    }
    if(res.readonly){
      R.addRipple(sx, sy, '#5b6b8c');
      return;
    }
    if(res.miss){
      R.addRipple(sx, sy, '#2f3a52');
      return;
    }
    if(res.capped){
      // 星表已满：照常测得星尘，只是不会再多出新的已记录恒星
      R.addRipple(sx, sy, '#5b6b8c');
      R.addFloat(sx, sy - 4, '+' + U.fmt(res.dust || 0), '#9fd0ff', 12);
      G.Audio.click(res.combo || 1);
      return;
    }
    const combo = res.combo || 1;
    const color = res.crit ? '#ffd36b' : (combo >= 50 ? '#d6b4ff' : combo >= 20 ? '#9fd0ff' : '#eaf2ff');
    R.addRipple(sx, sy, res.crit ? '#ffd36b' : '#9fd0ff');
    R.setBursts(res, sx, sy);
    R.flashRecord(res.hits, sx, sy, color);
    if(res.whole){
      const nm = res.level === 'galaxy' ? '一个星系' : res.level === 'sea' ? '一片星海' : '一个星团';
      const capName = res.level === 'galaxy' ? CFG.GALAXY_STARS : res.level === 'sea' ? CFG.SEA_STARS : CFG.STARS_PER_CLUSTER;
      R.addFloat(sx, sy + 26, '铺满' + nm, '#ffd36b', 13);
      R.addShock(sx, sy, '#ffd36b', res.level === 'cluster' ? 1.2 : 2.2);
      if(this.lastWholeTier !== res.level){
        this.lastWholeTier = res.level;
        UI.toast('单次点击已覆盖' + nm + '（' + U.fmt(capName) + ' 颗）', 'gold');
      }
    }
    if(res.chain && res.chain.length){
      for(const c of res.chain){
        R.addBolt(c.fx, c.fy, c.x, c.y, c.delay, c.type, c.hop > 0);
        if(c.hop > 0) G.Audio.bounce(c.hop, c.delay);
      }
      if(res.chainMult > 1.02 && (res.crit || this.lastChain !== res.chainMult)){
        this.lastChain = res.chainMult;
        R.addFloat(sx, sy + (res.crit ? 56 : 30), '弹射 ×' + res.chainMult.toFixed(2), '#c8a6ff', 11);
      } else if(res.chainMult <= 1.02){
        this.lastChain = 0;
      }
    }
    if(res.crit){
      R.addShock(sx, sy, '#ffd36b', 1.5);
      R.addFloat(sx, sy - 6, '暴击 +' + U.fmt(res.stars), '#ffd36b', 20);
      G.Audio.crit();
      UI.flash();
    } else {
      R.addFloat(sx, sy - 4, '+' + U.fmt(res.stars), color, combo > 30 ? 15 : 13);
      G.Audio.click(combo);
    }
    if(combo > 0 && combo % 25 === 0){
      R.addFloat(sx, sy + (res.crit ? 34 : 18), combo + ' 连击', '#c8a6ff', 11);
    }
    const cm = res.comboMult || 1;
    if(cm > 1.35 && (res.crit || this.lastComboText !== Math.round(cm*10))){
      this.lastComboText = Math.round(cm*10);
      R.addFloat(sx + 34, sy + (res.crit ? 58 : 26), '连击 ×' + cm.toFixed(1), '#d6b4ff', 11);
    }
    if(near && near.star){
      const t = CFG.STAR_TYPES[near.star.type % CFG.STAR_TYPES.length];
      if(t && t.value >= 1000 && Math.random() < .5){
        R.addFloat(sx + 10, sy + (res.crit ? 82 : 46), t.name + ' ×' + U.fmt(t.value), t.color, 10);
      }
    }
  },

  /* 当前星系填满 → 归档，进入下一个 */
  archiveGalaxy(){
    const S = G.S.data;
    const g = Uni.galaxyIndex();
    if(Uni.galaxyRemain() > 0 || S.archived[g-1]) return;
    this.archivePending = false;
    Econ.checkMilestones();
    Econ.noteObserved();
    Uni.archiveGalaxy();
    G.World.clear();
    R.bursts = null;
    R.boot();
    R.layerNameAt = U.now();
    if(!S.archived[g-1]) S.archived[g-1] = true;
    if(g % 10 === 0){
      UI.toast('第 ' + g + ' 个星系已完整记录', 'gold');
      G.Audio.milestone();
    }
    Econ.checkMilestones();
    Econ.noteObserved();
    UI.updateChapter();
  },

  extinguishTap(wx, wy, sx, sy){
    const res = Econ.extinguishClick(wx, wy);
    if(res.locked){
      R.addRipple(sx, sy, '#2f3a52');
      return;
    }
    if(res.full){
      R.addRipple(sx, sy, '#5b6b8c');
      return;
    }
    R.addRipple(sx, sy, '#d9364a');
    R.addFloat(sx, sy - 4, '-' + U.fmt(res.gain) + ' 颗', '#ff8a9a', 13);
    R.addFloat(sx, sy + 24, '+' + U.fmt(res.dm) + ' 暗物质', '#d9364a', 12);
    if(res.chain && res.chain.length){
      for(const c of res.chain){
        R.addBolt(c.fx, c.fy, c.x, c.y, c.delay, c.type, c.hop > 0, true);
        if(c.hop > 0) G.Audio.bounce(c.hop, c.delay);
      }
    }
    G.Audio.extinguish();
  },

  collectMeteor(met, sx, sy){
    const S = G.S.data;
    S.stats.meteors++;
    G.Audio.meteor();
    if(met.dark){
      S.darkMatter += 5e5;
      if(S.darkUnlocked && Math.random() < .5){
        S.fragments++;
        UI.toast('暗红流星：获得 1 块研究残片', 'red');
      } else {
        UI.toast('暗红流星：获得 50万 暗物质', 'red');
      }
      R.addFloat(sx, sy, '暗物质 +50万', '#d9364a', 14);
      G.Audio.extinguish();
    } else if(met.gold){
      Econ.addBuff({kind:'mult', value:7, duration:77000, label:'金色流星 ×7'});
      R.addFloat(sx, sy, '设施 ×7 · 77 秒', '#ffd36b', 15);
      UI.toast('金色流星：设施产出 ×7，持续 77 秒', 'gold');
    } else {
      Econ.addBuff({kind:'mult', value:2, duration:60000, label:'流星 ×2'});
      R.addFloat(sx, sy, '设施 ×2 · 60 秒', '#9fd0ff', 14);
      UI.toast('流星：设施产出 ×2，持续 60 秒');
    }
    Econ.recalc();
  },

  offlineCheck(){
    const S = G.S.data;
    const away = (Date.now() - (S.lastSeen || Date.now())) / 1000;
    if(away < 90) return;
    const d = Econ.d;
    if(d.dps <= 0) { return; }
    const e = Econ.applyOffline(away);
    if(!e) return;
    UI.openModal({
      title:'离线结算',
      sub:'',
      body: (()=>{
        const b = document.createElement('div');
        b.innerHTML = '<div class="stat-line"><span>离开时长</span><b>' + U.fmtTime(away) + '</b></div>' +
          '<div class="stat-line"><span>记录恒星</span><b>' + U.fmt(e.stars) + '</b></div>' +
          '<div class="stat-line"><span>获得星尘</span><b>' + U.fmt(e.dust) + '</b></div>' +
          '<div class="stat-line"><span>效率</span><b>' + Math.round((e.offlineEff != null ? e.offlineEff : (e.stars / Math.max(1, (d.baseDps||d.dps) * e.seconds))) * 100) + '%</b></div>' +
          (e.capped ? '<p style="margin-top:10px">已达离线时长上限（可通过「远程值守」提升）。</p>' : '') +
          (e.dust && d.baseDustPerSec && Math.abs(e.dust - d.baseDustPerSec * e.seconds * d.offlineEff) > 1e-6
            ? '<p style="margin-top:10px">短时设施增益只计算到截止时刻。</p>' : '');
        return b;
      })(),
      actions:[{label:'关闭', cls:'primary', close:true}]
    });
  },

  bindLifecycle(){
    document.addEventListener('visibilitychange', ()=>{
      if(document.hidden) G.S.save();
      else this.resumeFromAway();
    });
    window.addEventListener('pagehide', ()=>G.S.save());
    window.addEventListener('beforeunload', ()=>G.S.save());
    window.addEventListener('resize', ()=>{ R.resize(); });
    document.addEventListener('keydown', (e)=>{
      if(e.key === '`' || e.key === '~'){
        const d = document.getElementById('debug');
        if(d){
          d.classList.toggle('on');
          if(d.classList.contains('on')) this.dbgTick();
        }
      }
    });
  },

  resumeFromAway(){
    const S = G.S.data;
    const away = (Date.now() - (S.lastSeen || Date.now())) / 1000;
    if(away > 90){
      const e = Econ.applyOffline(away);
      if(e) UI.toast('离线 ' + U.fmtTime(away) + ' · +' + U.fmt(e.dust) + ' 星尘', 'gold');
    }
    S.lastSeen = Date.now();
  },

  loop(now){
    if(document.hidden){ this.last = now; requestAnimationFrame(t=>this.loop(t)); return; }
    if(this.archivePending) this.archiveGalaxy();
    let dt = (now - this.last) / 1000;
    this.last = now;
    if(!isFinite(dt)) dt = 0;
    dt = Math.min(.1, dt) * this.speed;

    this.acc += dt;
    let ticks = 0;
    while(this.acc >= .1 && ticks < 6){
      this.acc -= .1;
      this.tick(.1);
      ticks++;
    }
    R.update(dt);
    R.frame(dt);
    UI.update(dt);

    this.saveT += dt;
    if(this.saveT > 10){ this.saveT = 0; G.S.save(); }

    this.achT += dt;
    if(this.achT > 1){ this.achT = 0; this.checkAchievements(); }

    this.meteorT += dt;
    if(this.meteorT > this.nextMeteor){
      this.meteorT = 0;
      const metMult = (G.S.data.coreUpgrades.u7 ? 2 : 1) *
        (G.S.data.mv && G.S.data.mv.mod && G.S.data.mv.mod.meteor ? G.S.data.mv.mod.meteor : 1);
      this.nextMeteor = (55 + Math.random()*70) / metMult;
      if(G.S.data.stats.clicks > 4) R.spawnMeteor();
    }
    requestAnimationFrame(t=>this.loop(t));
  },

  tick(dt){
    const S = G.S.data;
    Econ.tick(dt, R.cam.x, R.cam.y);
    if(G.Observatory) G.Observatory.tick(dt);
    S.lastSeen = Date.now();
    this.darkT = (this.darkT || 0) + dt;
    if(this.darkT > 3){
      this.darkT = 0;
      this.checkDarkUnlock();
      Econ.checkEndings();
    }
    this.satT = (this.satT || 0) + dt;
    if(this.satT > 6){
      this.satT = 0;
      const full = Uni.ensureIncomplete().length === 0;
      if(full && !this._sat){
        this._sat = true;
        if(Econ.sealReady()) UI.toast('总表已完成，可以封存', 'gold');
        else if(Econ.prestigeReady()) UI.toast('星核已齐', 'gold');
        else UI.toast('视野已饱和', 'gold');
      } else if(!full){
        this._sat = false;
      }
    }
  },

  checkAchievements(){
    const S = G.S.data;
    for(const a of CFG.ACHIEVEMENTS){
      if(S.achievements[a.id]) continue;
      let ok = false;
      try{ ok = !!a.cond(S); }catch(e){}
      if(ok){
        S.achievements[a.id] = Date.now();
        G.Audio.tech();
        UI.toast('成就 · ' + a.name + '  (+1% 全局)', 'gold');
        Econ.recalc();
      }
    }
  },

  randomEvent(){
    return G.Observatory.offer();
  },

  statsBody(){
    const S = G.S.data;
    const b = document.createElement('div');
    b.innerHTML = '<div class="stat-line"><span>游戏时长</span><b>' + U.fmtTime(S.stats.playTime) + '</b></div>' +
      '<div class="stat-line"><span>总点击</span><b>' + U.fmt(S.stats.clicks) + '</b></div>' +
      '<div class="stat-line"><span>跃迁次数</span><b>' + S.stats.prestiges + '</b></div>' +
      '<div class="stat-line"><span>熄灭恒星</span><b>' + U.fmt(S.stats.extinguished||0) + '</b></div>';
    return b;
  },

  finalChoice(){
    UI.closeModal();
    const body = document.createElement('div');
    body.innerHTML = '<p style="line-height:1.9">本星系已登记恒星的熄灭比例达到 99.5%。</p>' +
      '<p style="color:var(--ink-faint);font-size:11px">选择继续试验，或暂停并切回观测模式（不重置星图）。</p>';
    UI.openModal({
      title:'试验报告', sub:'',
      body,
      actions:[
        {label:'暂停试验', cls:'primary', close:true, onClick:()=>Econ.resolveFinal(false)},
        {label:'保留方案', cls:'danger', close:true, onClick:()=>Econ.resolveFinal(true)}
      ]
    });
  },

  ending(kind){
    UI.closeModal();
    const S = G.S.data;
    if(kind === 'door'){
      UI.cinema({big:'全 天 星 表', small:'2,000 亿条记录 · 校验通过', dur:6000});
      G.Audio.prestige();
      setTimeout(()=>{
        UI.openModal({
          title:'全天星表完成', sub:'',
          body: (()=>{
            const b = this.statsBody();
            b.innerHTML = '<p style="line-height:1.9">2,000 亿颗恒星全部校验入库，总表已归档移交。</p>' + b.innerHTML;
            return b;
          })(),
          actions:[{label:'返回星图', cls:'primary', close:true}]
        });
      }, 4200);
    } else if(kind === 'zero'){
      UI.cinema({big:'保 留 方 案', small:'试验报告已存档', dur:4500});
      G.Audio.extinguish();
      setTimeout(()=>{
        UI.openModal({
          title:'保留方案', sub:'',
          body: (()=>{
            const b = this.statsBody();
            b.innerHTML = '<p style="line-height:1.9">试验参数与损耗清单已归档，原始星表保留副本。</p>' + b.innerHTML;
            return b;
          })(),
          actions:[{label:'返回星图', cls:'primary', close:true}]
        });
      }, 3200);
    } else {
      UI.cinema({big:'暂 停 试 验', small:'已切回观测模式', dur:4500});
      setTimeout(()=>{
        UI.openModal({
          title:'暂停试验', sub:'',
          body: (()=>{
            const b = this.statsBody();
            b.innerHTML = '<p style="line-height:1.9">已停止抽能试验，切回常规观测模式。</p>' + b.innerHTML;
            return b;
          })(),
          actions:[{label:'继续观测', cls:'primary', close:true}]
        });
      }, 3000);
    }
  },

  checkDarkUnlock(){
    const S = G.S.data;
    if(S.darkUnlocked || S.observed<2e9 || G.Observatory.state.cooldown>0) return;
    G.Observatory.offer('experiment');
  },

  /* ── 测试菜单（` 打开） ─────────────────────────────────────
     这个游戏的手感全压在「尺度」和「一击颗粒度」两件事上，
     所以菜单按这两件事排，外加一栏实时诊断（报告问题时直接念数） */
  debugSetup(){
    const d = document.createElement('div');
    d.id = 'debug';
    d.innerHTML =
      '<div class="dbg-hd">测试菜单 <span class="dbg-key">`</span></div>' +
      '<div class="dbg-sec">尺度</div>' +
      '<div class="dbg-grid" id="dbg-bands"></div>' +
      '<div class="dbg-sec">一击的颗粒度</div>' +
      '<div class="dbg-grid" id="dbg-grains"></div>' +
      '<div class="dbg-sec">状态</div>' +
      '<div class="dbg-grid" id="dbg-state"></div>' +
      '<div class="dbg-sec">诊断</div>' +
      '<pre id="dbg-read">—</pre>';
    document.getElementById('app').appendChild(d);

    const bands = [
      {n:'恒星',  z:()=>R.fitZoom() * 2.6},
      {n:'星团',  z:()=>R.fitZoom()},
      {n:'星海',  z:()=>R.fitZoom() / 14},
      {n:'星系',  z:()=>R.fitZoom() / 160},
      {n:'宇宙',  z:()=>R.zMin()}
    ];
    const bw = d.querySelector('#dbg-bands');
    this.dbgBands = [];
    for(const b of bands){
      const btn = document.createElement('button');
      btn.textContent = b.n;
      btn.onclick = ()=>{
        R.focusWorld(R.cam.x, R.cam.y, b.z());
        this.dbgTick();
      };
      bw.appendChild(btn);
      this.dbgBands.push({ btn, band:b });
    }

    // 颗粒度：直接盖掉 clickStars，recalc 也不会冲掉
    const grains = [
      {n:'1',     v:1},
      {n:'2 千',  v:CFG.STARS_PER_CLUSTER},
      {n:'100 万', v:CFG.SEA_STARS},
      {n:'2 亿',  v:CFG.GALAXY_STARS},
      {n:'实际',  v:null}
    ];
    const gw = d.querySelector('#dbg-grains');
    for(const g of grains){
      const btn = document.createElement('button');
      btn.textContent = g.n;
      btn.dataset.v = g.v == null ? '' : String(g.v);
      btn.onclick = ()=>{
        Econ.clickOverride = g.v;
        Econ.recalc();
        UI.lastHud = 0;
        this.dbgTick();
      };
      gw.appendChild(btn);
    }

    const states = [
      {n:'+1e9 星尘', fn:()=>{ G.S.data.dust += 1e9; Econ.recalc(); UI.lastHud = 0; }},
      {n:'+500 研究', fn:()=>{ G.S.data.research += 500; UI.lastHud = 0; if(UI.tab === 'tech') UI.buildTab('tech'); }},
      {n:'视野拉满', fn:()=>{
        const S = G.S.data;
        S.vision = CFG.VISIONS.length;
        Uni.computeVisibleCap(); Uni.incomplete = null;
        G.Bus.emit('visionUp', S.vision);
        UI.buildTab(UI.tab);
        UI.lastHud = 0;
      }},
      {n:'视野 +1',   fn:()=>{
        const S = G.S.data;
        if(S.vision < CFG.VISIONS.length){
          S.vision++;
          Uni.computeVisibleCap(); Uni.incomplete = null;
          G.Bus.emit('visionUp', S.vision);
          UI.buildTab(UI.tab);
        }
      }},
      {n:'观测 ×100', fn:()=>{ Uni.record(R.cam.x, R.cam.y, 1e9); Uni.incomplete = null; Econ.checkMilestones(); }},
      {n:'速度 ×1',   fn:(e)=>{
        this.speed = this.speed === 1 ? 10 : this.speed === 10 ? 100 : 1;
        e.target.textContent = '速度 ×' + this.speed;
      }},
      {n:'清档',      fn:()=>{ if(confirm('确定清空存档？')){ G.S.wipe(); location.reload(); } }}
    ];
    const sw = d.querySelector('#dbg-state');
    for(const st of states){
      const btn = document.createElement('button');
      btn.textContent = st.n;
      btn.onclick = (e)=>st.fn(e);
      sw.appendChild(btn);
    }

    this.dbgEl = d;
    this.dbgRead = d.querySelector('#dbg-read');
    clearInterval(this.dbgTimer);
    this.dbgTimer = setInterval(()=>{
      if(d.classList.contains('on')) this.dbgTick();
    }, 220);
  },

  /* 实时诊断：报告"感觉不对"的时候直接念这一块 */
  dbgTick(){
    const p = this.dbgRead;
    if(!p) return;
    const R2 = R, z = R2.cam.zoom, fit = R2.fitZoom();
    const clk = Econ.d.clickStars | 0;
    const cap = Sky.unitCap();
    const loc = G.World.locate(R2.cam.x, R2.cam.y);
    const rows = [
      ['zoom',   z.toExponential(2) + '  (' + (z / fit).toFixed(2) + '× 标准)'],
      ['尺度',   R2.layer + ' / 指得准 ' + Sky.unitLevel],
      ['可达',   '视野 ' + G.S.data.vision + ' 半径 ' + Math.round(Sky.reachRadius())],
      ['位置',   '星系 ' + loc.galaxy + ' · 星海 ' + loc.si + ' · 星团 ' + loc.ci],
      ['星团进度', Sky.clusterProgress(loc.si, loc.ci).toFixed(3) + '  (本片 ' + (Sky.seaProgress(loc.si) * 100).toFixed(2) + '%)'],
      ['一击',   U.fmt(clk) + ' 颗  门槛 ' + U.fmt(cap) + (clk >= cap ? '  ✓ 整单元' : '  ✗ 只到子单元')],
      ['LOD',    '星' + R2.lod.stars + ' 雾' + R2.lod.haze + ' 字' + R2.lod.glyph + ' 点' + R2.lod.dot],
      ['点亮/排队', R2.lod.drawn + ' / ' + R2.lod.pending],
      ['帧耗时',  (R2.ftAvg || 0).toFixed(1) + 'ms  质量 ' + R2.quality.toFixed(2)],
      ['账本',   U.fmt(Uni.observedTotal()) + ' / ' + U.fmt(CFG.UNIVERSE_STARS)]
    ];
    p.textContent = rows.map(r => r[0] + '  ' + r[1]).join('\n');
    /* 尺度按钮：视野不够就走不到那一档，直接标灰并说明会停在哪 */
    if(this.dbgBands){
      const zmin = R2.zMin();
      for(const {btn, band} of this.dbgBands){
        const want = band.z();
        const capped = want < zmin * 1.02;
        btn.classList.toggle('cap', capped);
        btn.title = capped ? ('视野不够：最多缩到 ' + R2.bandIdAt(zmin) + ' 尺度') : ('跳到' + band.n);
      }
    }
    const g = this.dbgEl && this.dbgEl.querySelectorAll('#dbg-grains button');
    if(g) for(const b of g){
      const isAuto = b.dataset.v === '';
      b.classList.toggle('on', isAuto ? Econ.clickOverride == null : String(Econ.clickOverride) === b.dataset.v);
    }
  }

};

function fmtNum(n){ return U.fmt(n); }

G.Game = Game;
window.addEventListener('DOMContentLoaded', ()=>Game.boot());
})();
