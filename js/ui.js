(function(){
const G = window.G, CFG = G.CFG, U = G.U;
const fmt = U.fmt, qs = U.qs, el = U.el;

const UI = {
  tab:'buildings',
  qty:1,
  updaters:[],
  modal:null,
  toasts:[],
  lastHud:0,
  lastBadge:0,
  dragging:false,

  init(){
    this.dom = {
      app:qs('#app'), count:qs('#count'), rate:qs('#rate'), bar:qs('#barfill'),
      progress:qs('#progress-label'), vision:qs('#vision'), chapter:qs('#chapter'),
      layerName:qs('#layer-name'), layerUnit:qs('#layer-unit'), grain:qs('#grain'), combo:qs('#combo-chip'),
      layerLine:qs('#layer-line'),
      chapterSub:qs('#chapter-sub'), tabs:qs('#tabs'), body:qs('#tab-body'),
      sheet:qs('#sheet'), toast:qs('#toasts'), modal:qs('#modal-root'),
      buffs:qs('#buffbar'), cinema:qs('#cinema'), flash:qs('#flash'),
      sound:qs('#btn-sound'), menu:qs('#btn-menu'),
      handle:qs('#sheet-handle'), minimap:qs('#minimap'),
      mvLine:qs('#mv-line'), mvCount:qs('#mv-count'), mvMod:qs('#mv-mod'),
      observation:qs('#observation'), observationTitle:qs('#observation-title'), observationDetail:qs('#observation-detail'),
      wallet:qs('#wallet'), dust:qs('#dust'), dustRate:qs('#dust-rate'), research:qs('#research'),
      zoomIn:qs('#btn-zoom-in'), zoomHome:qs('#btn-zoom-home'), zoomOut:qs('#btn-zoom-out')
    };
    this.bindChrome();
    this.bindLayerLine();
    this.buildTab(this.tab);
    this.updateChapter(true);
    this.buildModePill();
    this.updateMode();
  },

  /* 层名 = 返回上一层的手柄（触屏比滚轮可靠） */
  bindLayerLine(){
    const line = this.dom.layerLine;
    if(!line) return;
    line.addEventListener('pointerdown', (e)=>{ e.stopPropagation(); });
    line.addEventListener('click', (e)=>{
      e.stopPropagation();
      // 层名 = 缩小一档（点击比滚轮可靠，尤其是触屏）
      G.Renderer.zoomBy(1 / 22.4);
    });
  },

  buildModePill(){
    const p = el('div','modepill');
    p.innerHTML = '<i></i><span></span>';
    p.onclick = ()=>{ G.Econ.toggleMode(); };
    this.dom.app.appendChild(p);
    this.modePill = p;
  },

  updateMode(){
    if(!this.modePill) return;
    const S = G.S.data;
    const on = !!S.dark.d1;
    this.modePill.style.display = on ? 'flex' : 'none';
    if(!on) return;
    const dark = S.mode === 'extinguish';
    this.modePill.classList.toggle('on', dark);
    this.modePill.querySelector('span').textContent = dark
      ? ('熄灭模式 · ' + fmt(S.darkMatter) + ' 暗物质')
      : '观测模式';
    this.dom.app.classList.toggle('dark-mode', dark);
  },

  layerIntro(l){
    const line = this.dom.layerLine || document.querySelector('#layer-line');
    if(!line) return;
    line.classList.remove('intro');
    void line.offsetWidth;
    line.classList.add('intro');
    clearTimeout(this._introT);
    this._introT = setTimeout(()=>line.classList.remove('intro'), 2800);
  },

  flashRed(){
    if(G.S.data.settings.reduceFx) return;
    const f = this.dom.flash;
    f.style.transition = 'none';
    f.style.background = 'radial-gradient(circle at 50% 42%,rgba(224,62,82,.42) 0%,rgba(140,18,34,.18) 48%,transparent 80%)';
    f.style.opacity = '.45';
    requestAnimationFrame(()=>{
      f.style.transition = 'opacity .7s ease';
      f.style.opacity = '0';
      setTimeout(()=>{ f.style.background = ''; }, 700);
    });
  },

  bindChrome(){
    this.dom.tabs.addEventListener('click', (e)=>{
      const b = e.target.closest('.tab');
      if(!b) return;
      const t = b.dataset.tab;
      if(t === this.tab) { this.dom.sheet.classList.toggle('expanded'); return; }
      this.switchTab(t);
    });
    this.dom.menu.addEventListener('click', ()=>this.openMenu());
    this.dom.observation.addEventListener('click', ()=>this.openObservation());
    if(this.dom.wallet){
      this.dom.wallet.addEventListener('click', (e)=>{
        const c = e.target.closest('.w');
        if(!c) return;
        this.switchTab(c.dataset.tab);
        this.dom.sheet.classList.add('expanded');
      });
    }
    if(this.dom.mvLine){
      this.dom.mvLine.addEventListener('click', ()=>{
        if(G.Econ.sealReady()) this.openSeal();
        else this.switchTab('archive');
      });
    }
    this.dom.modal.addEventListener('pointerdown', (e)=>{
      if(e.target === this.dom.modal) this.closeModal();
    });
    document.addEventListener('keydown', (e)=>{
      if(e.key === 'Escape' && this.modal) this.closeModal();
    });
    this.dom.sound.addEventListener('click', ()=>{
      const s = G.S.data.settings;
      s.music = !s.music;
      s.sound = s.music;
      G.Audio.setSfx(s.sound);
      G.Audio.setMusic(s.music);
      this.dom.sound.textContent = s.music ? '♪' : '♪̸';
      this.dom.sound.style.color = s.music ? 'var(--gold)' : '';
      this.toast(s.music ? '声音已开启' : '声音已关闭');
    });
    this.dom.sound.style.color = G.S.data.settings.music ? 'var(--gold)' : '';

    if(this.dom.zoomIn){
      this.dom.zoomIn.addEventListener('click', (e)=>{ e.stopPropagation(); G.Renderer.zoomBy(1.85); });
    }
    if(this.dom.zoomOut){
      this.dom.zoomOut.addEventListener('click', (e)=>{ e.stopPropagation(); G.Renderer.zoomBy(1 / 1.85); });
    }
    if(this.dom.zoomHome){
      this.dom.zoomHome.addEventListener('click', (e)=>{ e.stopPropagation(); G.Renderer.setView(); });
    }

    let startY = 0, startH = 0, dragId = null, movedY = 0;
    const onMove = (e)=>{
      if(dragId === null || e.pointerId !== dragId) return;
      const dy = startY - e.clientY;
      movedY = Math.max(movedY, Math.abs(dy));
      const nh = U.clamp(startH + dy, this.dom.app.clientHeight*.2, this.dom.app.clientHeight*.9);
      this.dom.sheet.style.transition = 'none';
      this.dom.sheet.style.height = nh + 'px';
    };
    const onUp = (e)=>{
      if(dragId === null) return;
      if(e.type !== 'blur' && e.pointerId !== dragId) return;
      dragId = null;
      this.dragging = false;
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      window.removeEventListener('blur', onUp);
      const h = this.dom.sheet.getBoundingClientRect().height;
      this.dom.sheet.style.transition = '';
      this.dom.sheet.style.height = '';
      if(movedY < 6){
        this.dom.sheet.classList.toggle('expanded');
      } else {
        this.dom.sheet.classList.toggle('expanded', h > this.dom.app.clientHeight*.62);
      }
    };
    const onDown = (e)=>{
      if(dragId !== null || (e.pointerType === 'mouse' && e.button !== 0)) return;
      dragId = e.pointerId;
      startY = e.clientY;
      movedY = 0;
      startH = this.dom.sheet.getBoundingClientRect().height;
      this.dragging = true;
      this.dom.sheet.style.transition = 'none';
      try { this.dom.handle.setPointerCapture(e.pointerId); } catch(_){}
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
      window.addEventListener('pointercancel', onUp);
      window.addEventListener('blur', onUp);
    };
    this.dom.handle.addEventListener('pointerdown', onDown);
  },

  switchTab(t){
    this.tab = t;
    [...this.dom.tabs.children].forEach(b=>b.classList.toggle('active', b.dataset.tab === t));
    if(t === 'tech') this.dom.sheet.classList.add('expanded');
    else this.dom.sheet.classList.remove('expanded');
    this.buildTab(t);
  },

  buildTab(t){
    this.updaters = [];
    this.dom.body.scrollTop = 0;
    this.dom.body.innerHTML = '';
    if(t === 'buildings') this.buildBuildings();
    else if(t === 'upgrades') this.buildUpgrades();
    else if(t === 'tech') this.buildTech();
    else if(t === 'mega') this.buildMega();
    else if(t === 'archive') this.buildArchive();
  },

  sectionHead(title, sub){
    const d = el('div','section-head');
    d.innerHTML = '<h3>' + title + '</h3><span class="sub">' + (sub||'') + '</span>';
    this.dom.body.appendChild(d);
    return d;
  },

  buildBuildings(){
    const head = this.sectionHead('观测设施', '');
    const qtyWrap = el('div','qty');
    [1,10,100,'max'].forEach(q=>{
      const b = el('button', q === this.qty ? 'on' : '', q === 'max' ? '最大' : '×'+q);
      b.onclick = ()=>{
        this.qty = q;
        [...qtyWrap.children].forEach(c=>c.classList.remove('on'));
        b.classList.add('on');
        this.refreshRows();
      };
      qtyWrap.appendChild(b);
    });
    this.dom.body.appendChild(qtyWrap);
    const rows = [];
    for(const def of CFG.BUILDINGS){
      const row = el('div','row');
      row.innerHTML =
        '<div class="r-ico">' + def.icon + '</div>' +
        '<div class="r-main">' +
          '<div class="r-title"><span class="r-name">' + def.name + '</span><span class="r-count"></span></div>' +
          '<div class="r-desc">' + def.desc + '</div>' +
          '<div class="r-meta"></div>' +
          '<div class="r-tier-bar"><i class="r-tier-fill"></i></div>' +
        '</div>' +
        '<button class="buy"><span class="p"></span><em>购买</em></button>';
      const buy = row.querySelector('.buy');
      buy.onclick = (e)=>{
        e.stopPropagation();
        const ok = G.Econ.buyBuilding(def, this.qty);
        if(ok){
          G.Audio.buy();
          row.classList.add('flash');
          setTimeout(()=>row.classList.remove('flash'), 260);
        }
      };
      this.dom.body.appendChild(row);
      rows.push({def, row, count:row.querySelector('.r-count'), meta:row.querySelector('.r-meta'),
        tierBar:row.querySelector('.r-tier-bar'), tierFill:row.querySelector('.r-tier-fill'),
        buy, price:row.querySelector('.p')});
    }
    const upd = ()=>{
      const S = G.S.data, d = G.Econ.d;
      head.querySelector('.sub').textContent = fmt(d.dustPerSec) + ' 星尘/秒';
      for(const r of rows){
        const owned = S.buildings[r.def.id] || 0;
        const unlocked = G.Econ.buildingUnlocked(r.def);
        const qty = this.qty === 'max' ? Math.max(1, G.Econ.maxAffordable(r.def)) : this.qty;
        const cost = G.Econ.price(r.def, owned, qty);
        r.count.textContent = owned ? '×' + owned : '';
        r.row.classList.toggle('locked', !unlocked);
        if(!unlocked){
          let need = '未解锁';
          if(r.def.tech && !S.tech[r.def.tech]){
            const t = CFG.TECH.find(x=>x.id===r.def.tech);
            need = '需要科技：' + (t ? t.name : r.def.tech);
          } else if(r.def.vision && S.vision < r.def.vision){
            need = '需要视野 ' + ['I','II','III','IV','V','VI'][r.def.vision-1];
          } else if(r.def.need && S.observed < r.def.need){
            need = '需观测 ' + fmt(r.def.need) + ' 颗';
          }
          r.meta.textContent = need;
          if(r.tierBar) r.tierBar.style.display = 'none';
          r.buy.disabled = true;
          r.buy.classList.remove('can');
          r.price.textContent = '—';
          continue;
        }
        r.buy.disabled = false;
        const perD = (d.perBuildingDust[r.def.id] || 0);
        const unitD = r.def.out * d.global * d.dustMul;
        const payback = unitD > 0 ? G.Econ.price(r.def, owned, 1) / unitD : 0;
        const nextUp = G.Econ.facilityNextUp(r.def.id);
        let hint = '';
        if(nextUp){
          hint = owned >= nextUp.need
            ? ' · <i class="hint ready">可解锁「' + nextUp.name + '」</i>'
            : ' · <i class="hint">再买 <b>' + (nextUp.need - owned) + '</b> 台 → ' + nextUp.name + '</i>';
          if(r.tierBar && r.tierFill){
            r.tierBar.style.display = '';
            r.tierFill.style.width = Math.min(100, Math.round((owned / Math.max(1, nextUp.need)) * 100)) + '%';
          }
        } else if(r.tierBar && r.tierFill){
          r.tierBar.style.display = owned > 0 ? '' : 'none';
          r.tierFill.style.width = '100%';
        }
        r.meta.innerHTML = (owned ? ('<b>' + fmt(perD) + '</b> 星尘/秒 · 单个 ' + fmt(unitD) + '/秒')
                                  : ('<b>' + fmt(unitD) + '</b> 星尘/秒 · 回本 ' + fmtTimeShort(payback))) + hint;
        r.price.textContent = fmt(cost);
        const can = S.dust >= cost;
        r.buy.classList.toggle('can', can);
        r.row.classList.toggle('affordable', can);
      }
    };
    this.updaters.push(upd);
    upd();
  },

  buildUpgrades(){
    this.sectionHead('点击强化', '跃迁后重置');
    const sum = el('div','tech-summary');
    this.dom.body.appendChild(sum);
    const rows = [];
    for(const def of CFG.CLICK_UPGRADES){
      const row = el('div','row');
      row.innerHTML =
        '<div class="r-ico">' + def.icon + '</div>' +
        '<div class="r-main"><div class="r-title"><span class="r-name">' + def.name + '</span>' +
          '<span class="r-count"></span></div><div class="r-desc">' + def.desc + '</div></div>' +
        '<button class="buy"><span class="p"></span><em>购买</em></button>';
      const buy = row.querySelector('.buy');
      buy.onclick = ()=>{
        if(G.Econ.buyUpgrade(def)){
          G.Audio.tech();
          G.Bus.emit('upgradeBought', def);
          upd();
        }
      };
      this.dom.body.appendChild(row);
      rows.push({def, row, price:row.querySelector('.p'), buy, count:row.querySelector('.r-count')});
    }

    this.sectionHead('设施升级', '达标后解锁');
    const fsum = el('div','tech-summary');
    this.dom.body.appendChild(fsum);
    const frows = [];
    for(const b of CFG.BUILDINGS){
      for(const up of (CFG.FACILITY_UP_BY[b.id] || [])){
        const row = el('div','row');
        row.innerHTML =
          '<div class="r-ico">' + up.icon + '</div>' +
          '<div class="r-main"><div class="r-title"><span class="r-name">' + up.name + '</span>' +
            '<span class="r-count"></span></div><div class="r-desc">' + up.desc + '</div>' +
            '<div class="r-meta"></div></div>' +
          '<button class="buy"><span class="p"></span><em>购买</em></button>';
        const buy = row.querySelector('.buy');
        buy.onclick = ()=>{
          if(G.Econ.buyUpgrade(up)){
            G.Audio.tech();
            G.Bus.emit('upgradeBought', up);
            upd();
          }
        };
        this.dom.body.appendChild(row);
        frows.push({def:up, row, price:row.querySelector('.p'), buy,
          count:row.querySelector('.r-count'), meta:row.querySelector('.r-meta')});
      }
    }

    const upd = ()=>{
      const S = G.S.data, d = G.Econ.d;
      sum.innerHTML = '<span>单次点击 <b>' + fmt(d.clickStars) + '</b></span>' +
        '<span>范围 ' + d.areaStars + ' 颗 · 弹射 ' + (d.bounceTimes ? (d.bounceTimes + ' × ' + d.bounceStars) : '未解锁') +
        ' · 点击倍率 ×' + d.chainMult.toFixed(2) + '</span>';
      for(const r of rows){
        const have = !!S.upgrades[r.def.id];
        r.row.style.opacity = have ? .5 : 1;
        r.count.textContent = have ? '已掌握' : '';
        r.count.style.color = have ? 'var(--green)' : '';
        r.buy.style.display = have ? 'none' : 'flex';
        const cost = G.Econ.upgradeCost(r.def);
        r.price.textContent = fmt(cost);
        const can = !have && S.dust >= cost;
        r.buy.classList.toggle('can', can);
        r.buy.disabled = have;
      }

      let owned = 0, total = 0;
      for(const r of frows){
        const have = !!S.upgrades[r.def.id];
        if(have) owned++;
        total++;
      }
      fsum.innerHTML = '<span>已购 <b>' + owned + '</b> / ' + total + '</span>' +
        '<span>对应设施 ×2</span>';
      // 每类设施只展开「下一个可买」和已买下的最近一项，控制列表长度
      const open = {};
      for(const b of CFG.BUILDINGS){
        const n = S.buildings[b.id] || 0;
        const nextUp = G.Econ.facilityNextUp(b.id);
        if(n > 0 && nextUp) open[nextUp.id] = true;
      }
      for(const r of frows){
        const have = !!S.upgrades[r.def.id];
        const n = S.buildings[r.def.building] || 0;
        const show = have ? false : !!open[r.def.id];
        r.row.style.display = show ? '' : 'none';
        if(!show) continue;
        const need = r.def.need;
        r.count.textContent = n >= need ? '可购买' : ('需求 ' + need + ' 台');
        r.count.style.color = n >= need ? 'var(--gold)' : 'var(--ink-faint)';
        r.meta.textContent = '当前 ' + n + ' / ' + need + ' 台';
        const cost = G.Econ.upgradeCost(r.def);
        r.price.textContent = fmt(cost);
        const can = n >= need && S.dust >= cost;
        r.buy.classList.toggle('can', can);
        r.buy.disabled = n < need;
        r.buy.querySelector('em').textContent = n >= need ? '购买' : '未解锁';
      }
    };
    this.updaters.push(upd);
    upd();
  },

  buildTech(){
    const S = G.S.data;
    const head = this.sectionHead('观测科技树', '研究点 ' + fmt(S.research));
    const summary = el('div','tech-summary');
    summary.innerHTML = '<span>已掌握 <b>' + Object.keys(S.tech).length + '</b> / ' + CFG.TECH.length + '</span><span>视野 ' + ROMAN[S.vision-1] + '</span>';
    this.dom.body.appendChild(summary);

    const wrap = el('div','tech-tree');
    wrap.style.height = '568px';
    wrap.style.width = '100%';
    const inner = el('div');
    const treeWidth = 6 + Math.max(...CFG.TECH.map(t=>t.col)) * 132 + 126;
    inner.style.cssText = 'position:relative;width:' + treeWidth + 'px;height:568px;transform-origin:0 0';
    const svg = document.createElementNS('http://www.w3.org/2000/svg','svg');
    svg.setAttribute('viewBox','0 0 ' + treeWidth + ' 568');
    inner.appendChild(svg);
    const NODE_W = 108, NODE_H = 66, COL = 132, ROW = 92, OX = 6, OY = 8;
    const pos = (n)=>({x: OX + n.col*COL, y: OY + (5 - n.row)*ROW});
    for(const t of CFG.TECH){
      if(!t.req) continue;
      for(const rq of t.req){
        const a = CFG.TECH.find(x=>x.id===rq);
        if(!a) continue;
        const pa = pos(a), pb = pos(t);
        const path = document.createElementNS('http://www.w3.org/2000/svg','path');
        const x1 = pa.x + NODE_W, y1 = pa.y + NODE_H/2;
        const x2 = pb.x, y2 = pb.y + NODE_H/2;
        const mx = (x1+x2)/2;
        path.setAttribute('d', 'M' + x1 + ' ' + y1 + ' C' + mx + ' ' + y1 + ', ' + mx + ' ' + y2 + ', ' + x2 + ' ' + y2);
        path.setAttribute('fill','none');
        path.setAttribute('stroke','rgba(126,176,255,.16)');
        path.setAttribute('stroke-width','1.2');
        path.dataset.from = a.id; path.dataset.to = t.id;
        svg.appendChild(path);
      }
    }
    const nodes = [];
    for(const t of CFG.TECH){
      const p = pos(t);
      const n = el('div','node');
      n.style.left = p.x + 'px'; n.style.top = p.y + 'px';
      n.style.width = NODE_W + 'px';
      n.innerHTML = '<div class="n-name">' + t.name + '</div><div class="n-cost">研究 ' + t.cost + '</div>' +
        '<div class="n-brief">' + (t.desc || '') + '</div>';
      n.onclick = ()=>{ if(dragged){ dragged = 0; return; } this.openTech(t); };
      inner.appendChild(n);
      nodes.push({t, n});
    }
    const scrollWrap = el('div','tech-scroll');
    scrollWrap.appendChild(inner);
    wrap.appendChild(scrollWrap);
    this.dom.body.appendChild(wrap);

    let dragged = 0, panX = 0, panFrom = 0, vel = 0, lastX = 0, lastT = 0, raf = 0, panning = false;
    const stopPan = ()=>{ if(raf){ cancelAnimationFrame(raf); raf = 0; } };
    scrollWrap.addEventListener('pointerdown', e=>{
      if(e.button > 0) return;
      stopPan(); dragged = 0; panning = true;
      panX = e.clientX; panFrom = scrollWrap.scrollLeft;
      lastX = e.clientX; lastT = performance.now(); vel = 0;
    });
    scrollWrap.addEventListener('pointermove', e=>{
      if(!panning) return;
      const dx = e.clientX - panX;
      if(Math.abs(dx) > 4 && !dragged){
        dragged = 1;
        scrollWrap.classList.add('panning');
      }
      if(dragged) scrollWrap.scrollLeft = panFrom - dx;
      const now = performance.now(), dt = now - lastT;
      if(dt > 0){ vel = (e.clientX - lastX) / dt; lastX = e.clientX; lastT = now; }
    });
    const endPan = ()=>{
      if(!panning) return;
      panning = false;
      scrollWrap.classList.remove('panning');
      let v = -vel * 16;
      if(Math.abs(v) > 1.2){
        const glide = ()=>{
          if(Math.abs(v) < .4){ raf = 0; return; }
          scrollWrap.scrollLeft += v; v *= .9;
          raf = requestAnimationFrame(glide);
        };
        raf = requestAnimationFrame(glide);
      }
    };
    scrollWrap.addEventListener('pointerup', endPan);
    scrollWrap.addEventListener('pointercancel', ()=>{ panning = false; scrollWrap.classList.remove('panning'); });
    scrollWrap.addEventListener('pointerleave', endPan);

    const availCols = CFG.TECH.filter(t=>!G.S.data.tech[t.id] && G.Econ.techAvailable(t)).map(t=>t.col);
    const ownedCols = CFG.TECH.filter(t=>G.S.data.tech[t.id]).map(t=>t.col);
    const focusCol = availCols.length ? Math.max.apply(null, availCols) : (ownedCols.length ? Math.max.apply(null, ownedCols) : 0);
    requestAnimationFrame(()=>{
      const w = scrollWrap.clientWidth;
      const target = OX + focusCol*COL + NODE_W/2 - w/2;
      scrollWrap.scrollLeft = Math.max(0, Math.min(inner.clientWidth - w, target));
    });

    const upd = ()=>{
      const S2 = G.S.data;
      head.querySelector('.sub').textContent = '研究点 ' + fmt(S2.research);
      summary.innerHTML = '<span>已掌握 <b>' + Object.keys(S2.tech).length + '</b> / ' + CFG.TECH.length + '</span><span>视野 ' + ROMAN[S2.vision-1] + '</span>';
      for(const {t,n} of nodes){
        const have = !!S2.tech[t.id];
        const avail = G.Econ.techAvailable(t);
        const afford = avail && S2.research >= G.Econ.techCost(t);
        n.classList.toggle('have', have);
        n.classList.toggle('avail', afford && !have);
        n.classList.toggle('locked', !have && !avail);
        n.querySelector('.n-cost').textContent = have ? '已掌握' : ('研究 ' + G.Econ.techCost(t));
      }
      svg.querySelectorAll('path').forEach(p=>{
        const on = S2.tech[p.dataset.to];
        const fromOn = S2.tech[p.dataset.from];
        p.setAttribute('stroke', on ? 'rgba(87,224,176,.52)' : (fromOn ? 'rgba(255,211,107,.34)' : 'rgba(126,178,255,.15)'));
        p.setAttribute('stroke-width', on ? '1.8' : (fromOn ? '1.5' : '1.2'));
      });
    };
    this.updaters.push(upd);
    upd();

    if(G.S.data.darkUnlocked) this.buildDark();
  },

  buildDark(){
    const head = this.sectionHead('暗科技', '');
    const modeRow = el('div','row');
    modeRow.innerHTML = '<div class="r-ico" style="color:#ff8a9a">☄</div>' +
      '<div class="r-main"><div class="r-title"><span class="r-name">熄灭模式</span></div>' +
      '<div class="r-desc">开启后，点击改为熄灭恒星，获得暗物质（数值 ×5）</div></div>' +
      '<button class="buy"><span class="p"></span><em>切换</em></button>';
    const modeBtn = modeRow.querySelector('.buy');
    modeBtn.onclick = ()=>{ G.Econ.toggleMode(); updDark(); };
    this.dom.body.appendChild(modeRow);

    const cards = [];
    for(const def of CFG.DARK_TECH){
      const c = el('div','row');
      c.innerHTML = '<div class="r-ico" style="color:#ff8a9a">' + (def.icon || '✦') + '</div>' +
        '<div class="r-main"><div class="r-title"><span class="r-name">' + def.name + '</span></div>' +
        '<div class="r-desc">' + def.desc + '</div><div class="r-meta"></div></div>' +
        '<button class="buy"><span class="p"></span><em>研究</em></button>';
      const btn = c.querySelector('.buy');
      btn.onclick = ()=>{
        if(G.Econ.buyDarkTech(def)){
          G.Audio.tech();
          this.toast('暗科技掌握：' + def.name, 'red');
          if(def.id === 'd9') this.toast('熄灭的恒星已全部重燃', 'gold');
          updDark();
        } else this.toast('资源不足');
      };
      this.dom.body.appendChild(c);
      cards.push({def, c, btn, price:c.querySelector('.p'), meta:c.querySelector('.r-meta')});
    }
    const vac = el('div','row');
    vac.innerHTML = '<div class="r-ico" style="color:#ff8a9a">✹</div>' +
      '<div class="r-main"><div class="r-title"><span class="r-name">真空衰变</span></div>' +
      '<div class="r-desc">瞬间熄灭视野内 5% 的恒星（冷却 5 分钟）</div><div class="r-meta"></div></div>' +
      '<button class="buy"><span class="p">发动</span><em>技能</em></button>';
    const vacBtn = vac.querySelector('.buy');
    vacBtn.onclick = ()=>{ G.Econ.vacuum(); };
    this.dom.body.appendChild(vac);
    const vacMeta = vac.querySelector('.r-meta');

    const updDark = ()=>{
      const S2 = G.S.data;
      head.querySelector('.sub').textContent = '暗物质 ' + fmt(S2.darkMatter) + ' · 研究残片 ' + S2.fragments;
      modeBtn.querySelector('.p').textContent = S2.mode === 'extinguish' ? '熄灭中' : '观测中';
      modeBtn.classList.toggle('can', S2.mode !== 'extinguish');
      for(const r of cards){
        const have = !!S2.dark[r.def.id];
        const cost = r.def.cost;
        const afford = (cost.dm||0) <= S2.darkMatter && (cost.frag||0) <= S2.fragments;
        r.c.style.opacity = have ? .5 : 1;
        r.btn.style.display = have ? 'none' : 'flex';
        r.btn.classList.toggle('can', afford && !have);
        r.price.textContent = (cost.dm ? fmt(cost.dm) : '') + (cost.frag ? (cost.dm ? ' + ' : '') + cost.frag + ' 研究残片' : '');
        r.meta.textContent = have ? '已掌握' : (afford ? '可以研究' : '资源不足');
        r.meta.style.color = have ? 'var(--green)' : (afford ? 'var(--gold)' : '');
      }
      const left = Math.max(0, (S2.vacuumAt||0) - Date.now());
      vacBtn.style.opacity = S2.dark.d8 ? 1 : .4;
      vacMeta.textContent = !S2.dark.d8 ? '需要「真空衰变」' : (left > 0 ? '冷却 ' + Math.ceil(left/1000) + ' 秒' : '可以发动');
      this.updateMode();
    };
    updDark();
    this.updaters.push(updDark);
  },

  buildMega(){
    const head = this.sectionHead('巨构工程','每种每轮一座');
    const cards = [];
    for(const def of CFG.MEGAS){
      const c = el('div','mega-card');
      c.style.cssText = '--mc:' + (def.color || '#ffd36b');
      c.innerHTML = '<h4><span>' + def.icon + '</span>' + def.name + '</h4>' +
        '<p class="mega-lead">' + def.desc + ' · 每轮限一座</p><p class="mega-req"></p><p class="mega-preview"></p>' +
        '<div class="mega-foot"><span class="mega-cost"></span><button class="mega-locate mega-build">定位</button>' +
        '<button class="mega-build mega-purchase">建造</button></div>';
      c.querySelector('.mega-purchase').onclick = ()=>{
        if(G.Econ.buyMega(def)){
          G.Bus.emit('megaBought',def);
          upd();
        }
      };
      c.querySelector('.mega-locate').onclick = ()=>{
        const anchor = G.S.data.anchors.find(a=>a.m===def.id);
        if(anchor){
          this.dom.sheet.classList.remove('expanded');
          this.dom.sheet.style.height = '';
          G.Renderer.focusWorld(anchor.x,anchor.y,G.Renderer.fitZoom()*1.5);
        }
      };
      this.dom.body.appendChild(c);
      cards.push({def,c,cost:c.querySelector('.mega-cost'),btn:c.querySelector('.mega-purchase'),
        locate:c.querySelector('.mega-locate'),req:c.querySelector('.mega-req'),preview:c.querySelector('.mega-preview')});
    }
    const upd = ()=>{
      const S = G.S.data, E = G.Econ;
      head.querySelector('.sub').textContent = '每种每轮一座 · 已建 '+CFG.MEGAS.filter(m=>S.megas[m.id]).length+
        '/'+CFG.MEGAS.length+' · 设施 ×'+E.megaMult();
      for(const {def,c,cost,btn,locate,req,preview} of cards){
        const have = !!S.megas[def.id], unlocked = E.megaUnlocked(def);
        const anchor = S.anchors.find(a=>a.m===def.id);
        c.classList.toggle('locked',!have && !unlocked);
        c.classList.toggle('built',have);
        cost.textContent = have
          ? (anchor && anchor.gift ? '蓝图赠送 · 设施 ×' + def.mult : '设施 ×' + def.mult + ' · 已计入收入')
          : fmt(def.cost) + ' 星尘';
        req.textContent = have ? ''
          : (E.megaRequirements(def) ? '需' + E.megaRequirements(def) : '科技条件已满足');
        preview.textContent = have ? '跃迁后重置本轮名额' :
          '设施收入 ' + fmt(E.d.dustPerSec) + ' → ' + fmt(E.d.dustPerSec*def.mult) + ' 星尘/秒';
        btn.textContent = have ? '已建成' : '建造';
        btn.disabled = have || !unlocked || S.dust<def.cost;
        btn.classList.toggle('can',!btn.disabled);
        locate.style.display = have && anchor ? '' : 'none';
      }
    };
    this.updaters.push(upd);
    upd();
  },

  buildArchive(){
    const S = G.S.data;
    const head = this.sectionHead('档案馆', '收集加成 ×' + G.Econ.collectionBonus().toFixed(2));
    const grid = el('div','archive-grid');
    this.dom.body.appendChild(grid);
    const stats = el('div');
    this.dom.body.appendChild(stats);
    const updStats = ()=>{
      const S2 = G.S.data, d = G.Econ.d;
      const totalSectors = Uni.countUnlocked();
      const done = totalSectors - Uni.ensureIncomplete().length;
      grid.innerHTML =
        stat('历史总观测', fmt(S2.stats.totalObserved)) +
        stat('累计观测', fmt(S2.observed)) +
        stat('本星系', fmt(Uni.currentObserved()) + ' / ' + fmt(CFG.GALAXY_STARS)) +
        stat('星核', fmt(S2.cores), true) +
        stat('研究点', fmt(S2.research)) +
        stat('视野', ROMAN[S2.vision-1] + ' · ' + G.Econ.visionInfo().name) +
        stat('观察距离', '推近 ' + CFG.ZOOM_IN_MAX.toFixed(1) + '× · ' +
          (G.Renderer.vision().out == null ? '全部星图' : G.Renderer.vision().out + ' 片星海')) +
        stat('本屏完成', done + ' / ' + totalSectors) +
        stat('收集加成', '×' + G.Econ.collectionBonus().toFixed(2), true) +
        stat('跃迁次数', String(S2.stats.prestiges)) +
        stat('历史星核', fmt(S2.coresTotal || 0), true) +
        stat('累计产值', fmt(S2.prodTotal || 0), true) +
        stat('最高单轮登记', fmt(S2.bestObserved || 0)) +
        (S2.mv && S2.mv.on ? stat('待领取星核', fmt(G.Econ.coresPending()), true) : '') +
        (S2.mv && S2.mv.on ? stat('已归档星系', Uni.archivedCount() + ' / ' + G.Econ.mvRequirement(), true) : '') +
        (S2.mv && S2.mv.on ? stat('已封存总表', String(S2.mv.life||0), true) : '') +
        (S2.mv && S2.mv.on ? stat('巡天加成', '×' + (S2.mv.mult||1).toFixed(2), true) : '') +
        stat('宇宙总量', '2,000亿 · 观测 ' + (G.Econ.mvCoverage()*100).toFixed(3) + '%') +
        (S2.darkUnlocked ? stat('暗物质', fmt(S2.darkMatter)) : '') +
        (S2.darkUnlocked ? stat('研究残片', String(S2.fragments)) : '') +
        (S2.darkUnlocked ? stat('已记录对象熄灭比例', (Uni.destroyedRatio()*100).toFixed(2) + '%', true) : '');
      if(head){ const sub = head.querySelector && head.querySelector('.sub'); if(sub) sub.textContent = '收集加成 ×' + G.Econ.collectionBonus().toFixed(2); }
    };
    updStats();
    this.updaters.push(updStats);

    const prestige = el('div','mega-card');
    prestige.style.borderColor = 'rgba(169,139,255,.35)';
    prestige.innerHTML = '<h4 id="pres-title">✦ 跃迁</h4><p id="pres-desc">重置星尘、设施与本轮升级，换取星核；科技、视野与档案保留。</p>' +
      '<div class="mega-foot"><span class="mega-cost" id="prestige-preview"></span><button class="mega-build" id="prestige-btn">跃迁</button></div>';
    this.dom.body.appendChild(prestige);
    const pv = prestige.querySelector('#prestige-preview');
    const pb = prestige.querySelector('#prestige-btn');
    const pTitle = prestige.querySelector('#pres-title');
    const pDesc = prestige.querySelector('#pres-desc');
    const updP = ()=>{
      const S2 = G.S.data, mv = S2.mv || {};
      const pending = G.Econ.coresPending();
      const ready = pending >= 1;
      const seal = G.Econ.sealReady();
      pTitle.textContent = '✦ 跃迁';
      pDesc.textContent = '重置星尘、设施与本轮升级，换取星核；科技、视野与档案保留。';
      pv.textContent = ready
        ? ('可领 ' + fmt(pending) + ' 星核 · 累计 ' + fmt(S2.prodTotal || 0))
        : ('距下枚星核还差 ' + fmt(Math.max(0, G.Econ.nextCoreAt() - (S2.prodTotal || 0))) + '产值');
      pb.textContent = ready ? '跃迁' : (seal ? '封存总表' : '继续观测');
      pb.style.opacity = (ready || seal) ? 1 : .35;
      pb.onclick = ()=>{ if(ready) this.openPrestige(); else if(seal) this.openSeal(); };
    };
    updP();
    this.updaters.push(updP);

    const coreHead = this.sectionHead('星核商店', '星核 ' + fmt(S.cores));
    const coreRows = [];
    for(const def of CFG.CORE_UPGRADES){
      const row = el('div','row');
      row.innerHTML = '<div class="r-ico">' + (def.icon || '✦') + '</div><div class="r-main"><div class="r-title"><span class="r-name">' +
        def.name + '</span></div><div class="r-desc">' + def.desc + '</div></div>' +
        '<button class="buy"><span class="p"></span><em>星核</em></button>';
      const btn = row.querySelector('.buy');
      btn.onclick = ()=>{
        if(G.Econ.buyCore(def.id)){ G.Audio.tech(); updCore(); this.toast('永久升级：' + def.name); }
      };
      this.dom.body.appendChild(row);
      coreRows.push({def, row, btn, price:row.querySelector('.p')});
    }
    const updCore = ()=>{
      const S2 = G.S.data;
      coreHead.querySelector('.sub').textContent = '星核 ' + fmt(S2.cores);
      for(const r of coreRows){
        const have = !!S2.coreUpgrades[r.def.id];
        r.row.style.opacity = have ? .5 : 1;
        r.price.textContent = have ? '已拥有' : String(r.def.cost);
        r.btn.disabled = have;
        r.btn.classList.toggle('can', !have && S2.cores >= r.def.cost);
      }
    };
    updCore();
    this.updaters.push(updCore);

    this.sectionHead('成就', Object.keys(S.achievements).length + ' / ' + CFG.ACHIEVEMENTS.length);
    const ag = el('div','ach-grid');
    this.dom.body.appendChild(ag);
    let achSig = '';
    const buildAch = ()=>{
      const sig = Object.keys(G.S.data.achievements).length + ':' + CFG.ACHIEVEMENTS.length;
      if(sig === achSig) return;
      achSig = sig;
      ag.innerHTML = '';
      for(const a of CFG.ACHIEVEMENTS){
        const got = !!G.S.data.achievements[a.id];
        const d = el('div','ach' + (got ? ' got' : ''));
        d.innerHTML = '<span class="ach-ico">' + (got ? '✦' : '◇') + '</span>' +
          '<span class="ach-lbl">' + (got ? a.name : '???') + '</span>';
        d.title = got ? a.name + '：' + a.desc : '???';
        d.onclick = ()=>this.toast(got ? a.name + ' · ' + a.desc : '隐藏成就');
        ag.appendChild(d);
      }
    };
    buildAch();
    this.updaters.push(buildAch);

    this.sectionHead('观测日志', S.logs.length + ' / ' + CFG.LOGS.length);
    const logs = el('div');
    this.dom.body.appendChild(logs);
    let logSig = -1;
    const buildLogs = ()=>{
      if(logSig === G.S.data.logs.length) return;
      logSig = G.S.data.logs.length;
      const ids = [...G.S.data.logs].sort((a,b)=>b-a);
      logs.innerHTML = ids.length ? '' : '<div class="log-item">暂无日志</div>';
      for(const id of ids){
        const L = CFG.LOGS.find(l=>l.id===id);
        if(!L) continue;
        const d = el('div','log-item');
        d.innerHTML = '<span class="no">LOG ' + String(L.id).padStart(3,'0') + '</span>' + L.text;
        logs.appendChild(d);
      }
    };
    buildLogs();
    this.updaters.push(buildLogs);
  },

  openTech(t){
    const S = G.S.data;
    const have = !!S.tech[t.id];
    const avail = G.Econ.techAvailable(t);
    const cost = G.Econ.techCost(t);
    const body = el('div');
    body.innerHTML = '<div class="stat-line"><span>效果</span><b>' + t.desc + '</b></div>' +
      '<div class="stat-line"><span>消耗</span><b>' + cost + ' 研究点</b></div>' +
      '<div class="stat-line"><span>前置</span><b>' + (t.req ? t.req.map(r=>CFG.TECH.find(x=>x.id===r).name).join(' / ') : '无') + '</b></div>' +
      (t.need ? '<div class="stat-line"><span>登记要求</span><b>' + fmt(t.need) + ' 颗</b></div>' : '') +
      (t.pres ? '<div class="stat-line"><span>跃迁要求</span><b>' + t.pres + ' 次（当前 ' + S.stats.prestiges + ' 次）</b></div>' : '');
    const actions = [];
    if(have) actions.push({label:'已掌握', cls:'', close:true});
    else if(t.pres && S.stats.prestiges < t.pres) actions.push({label:'需要先跃迁', cls:'', close:true});
    else if(!avail) actions.push({label:'尚未解锁', cls:'', close:true});
    else actions.push({label:'研究 · ' + cost, cls:'primary', onClick:()=>{
      if(G.Econ.buyTech(t)){
        G.Audio.tech();
        this.closeModal();
        this.buildTab(this.tab);
        this.toast('科技掌握：' + t.name);
        if(t.vision) G.Bus.emit('visionUp', G.S.data.vision);
      } else this.toast('研究点不足');
    }});
    actions.push({label:'关闭', close:true});
    this.openModal({title:t.name, sub:'', body, actions});
  },

  openSeal(){
    const S = G.S.data;
    const body = el('div');
    body.innerHTML =
      '<div class="stat-line"><span>已归档星系</span><b>' + Uni.archivedCount() + ' / ' + CFG.HIERARCHY.galaxiesPerUniverse + '</b></div>' +
      '<div class="stat-line"><span>本轮登记</span><b>' + fmt(S.observed) + '</b></div>' +
      '<div class="stat-line"><span>已封存总表</span><b>' + (S.mv.lit || 0) + ' 份</b></div>' +
      '<p style="margin-top:12px">封存只写入总表记录，<b>不重置设施、不发星核</b>。</p>';
    this.openModal({title:'封存总表', sub:'', body, actions:[
      {label:'取消', close:true},
      {label:'封存', cls:'primary', onClick:()=>{
        const res = G.Econ.recordSeal();
        this.closeModal();
        this.buildTab(this.tab);
        if(res){
          this.cinema({big:'总 表 已 封 存', small:'第 ' + res.lit + ' 份 · ' + fmt(res.total) + ' 星系', dur:3200});
        }
        G.Audio.prestige();
      }}
    ]});
  },

  openGalaxyInfo(n){
    const total = n * CFG.GALAXY_STARS;
    const body = el('div');
    body.innerHTML =
      '<div class="stat-line"><span>星系</span><b>' + n + ' / ' + CFG.HIERARCHY.galaxiesPerUniverse + '</b></div>' +
      '<div class="stat-line"><span>本星系</span><b>' + fmt(CFG.GALAXY_STARS) + ' 颗</b></div>' +
      '<div class="stat-line"><span>累计</span><b>' + fmt(total) + ' 颗</b></div>' +
      '<div class="stat-line"><span>占宇宙</span><b>' + (total / CFG.UNIVERSE_STARS * 100).toFixed(1) + '%</b></div>';
    this.openModal({title:'星系 ' + n, sub:'已归档', body, actions:[{label:'关闭', close:true}]});
  },

  openPrestige(){
    const S = G.S.data;
    const cores = G.Econ.coresPending();
    const body = el('div');
    const facs = CFG.FACTIONS.filter(f=>!f.hidden);
    body.innerHTML =
      '<div class="stat-line"><span>本次可领</span><b>' + fmt(cores) + ' 星核</b></div>' +
      '<div class="stat-line"><span>可用余额</span><b>' + fmt(S.cores) + '</b></div>' +
      '<div class="stat-line"><span>历史星核</span><b>' + fmt(S.coresTotal || 0) +
        ' · +' + Math.round((S.coresTotal || 0) * (S.coreUpgrades.u4?.08:.05) * 100) + '%</b></div>' +
      '<div class="stat-line"><span>累计产值</span><b>' + fmt(S.prodTotal || 0) + '</b></div>' +
      '<p style="margin-top:10px;font-size:11px;color:var(--ink-faint);line-height:1.7">' +
        '保留：星核、永久升级、研究、科技、视野、档案、待处理发现。<br>' +
        '重置：星尘、设施、本轮升级、巨构、星图、临时增益。</p>' +
      '<p style="margin-top:12px">选择流派：</p>' +
      '<div id="fac-list" style="display:flex;flex-direction:column;gap:6px"></div>';
    let chosen = S.faction || 'f1';
    const list = body.querySelector('#fac-list');
    const renderF = ()=>{
      list.innerHTML = '';
      for(const f of facs){
        const d = el('div','row');
        d.style.margin = '0';
        d.style.cursor = 'pointer';
        d.style.borderColor = chosen === f.id ? 'rgba(255,211,107,.45)' : '';
        d.innerHTML = '<div class="r-ico">' + f.icon + '</div><div class="r-main"><div class="r-title"><span class="r-name">' +
          f.name + '</span><span class="r-count" style="color:var(--ink-faint);font-size:9px">' + f.desc + '</span></div>' +
          '<div class="r-desc">' + f.bonus + ' · ' + f.cost + '</div></div>';
        d.onclick = ()=>{ chosen = f.id; renderF(); };
        list.appendChild(d);
      }
    };
    renderF();
    this.openModal({title:'跃迁', sub:'', body, actions:[
      {label:'取消', close:true},
      {label:'确认跃迁', cls:'primary', onClick:()=>{
        const res = G.Econ.doPrestige(chosen);
        if(!res) return;
        this.closeModal();
        this.buildTab(this.tab);
        this.updateChapter(true);
        G.Renderer.setVision();
        this.cinema({big:'跃 迁', small:'+' + fmt(res.cores) + ' 星核', dur:3600});
        G.Audio.prestige();
      }}
    ]});
  },

  openIntro(){
    const body = el('div');
    body.innerHTML =
      '<p style="font-size:12px;line-height:1.9;color:#cfdcf6">观测站已通电。点击星图记录恒星、获取星尘，用星尘添置观测设施。</p>' +
      '<div class="stat-line"><span>目标</span><b>全天星表 2,000 亿颗恒星</b></div>';
    this.openModal({title:'观星者纪元', sub:'', body, actions:[
      {label:'开始观测', cls:'primary', close:true, onClick:()=>{
        G.Audio.resume();
        const S = G.S.data;
        if(S.settings.music) G.Audio.startMusic();
      }}
    ]});
  },

  openMenu(){
    const S = G.S.data;
    const body = el('div');
    body.innerHTML =
      '<div class="settings-row"><span>音效</span><div class="switch' + (S.settings.sound?' on':'') + '" id="sw-sfx"><i></i></div></div>' +
      '<div class="settings-row"><span>背景音乐</span><div class="switch' + (S.settings.music?' on':'') + '" id="sw-mus"><i></i></div></div>' +
      '<div class="settings-row"><span>减少动态效果</span><div class="switch' + (S.settings.reduceFx?' on':'') + '" id="sw-fx"><i></i></div></div>' +
      '<div class="settings-row"><span>自动采购设施</span><div class="switch' + (S.settings.autoBuy?' on':'') + '" id="sw-auto"><i></i></div></div>' +
      '<p style="margin-top:14px;font-size:10.5px;color:var(--ink-faint)">进度自动保存在本机 · 构建 <b id="build-stamp" style="color:var(--ink-dim);font-family:var(--mono)">' + (G.BUILD || '?') + '</b></p>';
    const toggle = (id, key, after)=>{
      body.querySelector('#'+id).onclick = ()=>{
        S.settings[key] = !S.settings[key];
        body.querySelector('#'+id).classList.toggle('on', S.settings[key]);
        if(after) after();
      };
    };
    toggle('sw-sfx','sound',()=>G.Audio.setSfx(S.settings.sound));
    toggle('sw-mus','music',()=>G.Audio.setMusic(S.settings.music));
    toggle('sw-fx','reduceFx');
    toggle('sw-auto','autoBuy');
    this.openModal({title:'设置', sub:'', body, actions:[
      {label:'玩法说明', onClick:()=>{ this.closeModal(); this.openHelp(); }},
      {label:'关闭', cls:'primary', close:true}
    ]});
  },

  openObservation(){
    const O=G.Observatory, s=O.state, offer=s.offer;
    const body=el('div','observation-body'), actions=[];
    if(offer){
      const def=O.definition(offer.kind);
      const repeat=O.seen(offer.kind);
      if(repeat){
        body.appendChild(el('p','','再次出现，可直接领取。'));
      }else{
        body.appendChild(el('p','',def.story));
      }
      body.appendChild(el('p','observation-progress','可获 '+O.rewardLabel(offer)));
      actions.push({label:(repeat?'领取':'')+(repeat?' · +':def.action+' · +')+O.rewardLabel(offer),cls:'primary',wide:true,close:false,onClick:()=>{
        const result=O.resolve(offer.serial);
        if(!result){this.closeModal();return;}
        body.innerHTML='';
        body.appendChild(el('p','',result.text));
        body.appendChild(el('p','observation-progress','+'+result.reward));
        this.openModal({title:result.name,sub:'发现记录',body,actions:[{label:'关闭',cls:'primary',close:true}]});
      }});
      if(O.availableLocate()){
        actions.push({label:'定位',onClick:()=>{
          const mk=O.state.offer && O.state.offer.marker;
          if(!mk || !G.Renderer || !G.Renderer.focusWorld) return;
          this.closeModal();
          if(this.dom.sheet) this.dom.sheet.classList.add('collapsed');
          G.Renderer.focusWorld(mk.x,mk.y,G.Renderer.fitZoom()*1.5);
        },close:false});
      }
      actions.push({label:'略过',onClick:()=>O.dismiss(offer.serial),close:true});
    } else {
      body.appendChild(el('p','',s.completed?'近期记录：':'暂无发现记录。'));
      for(const item of s.history){
        body.appendChild(el('strong','',O.definition(item.kind).name));
        body.appendChild(el('p','',item.text));
      }
    }
    actions.push({label:offer?'稍后查看':'关闭',close:true});
    this.openModal({title:offer?O.definition(offer.kind).name:'观测发现',sub:'',body,actions});
  },

  openHelp(){
    const body = el('div');
    body.innerHTML = '<p>点击星图或建造设施，持续产出星尘；首次点亮的恒星计入星表。</p>' +
      '<p>设施满 10、25、50、100、200 台解锁对应升级（产出 ×2）。单轮最高登记数达到里程碑时发放研究点，科技永久保留。</p>' +
      '<p>累计产值达标后可跃迁，重置本轮进度换取星核与永久加成。</p>' +
      '<p>顶部发现是额外记录，可稍后处理或略过，不影响主线成长。重复发现可直接领取。</p>' +
      '<p>单指拖动，滚轮或双指缩放。</p>';
    this.openModal({title:'玩法说明', sub:'', body, actions:[{label:'关闭', cls:'primary', close:true}]});
  },

  openModal({title, sub, body, actions}){
    const root = this.dom.modal;
    root.innerHTML = '';
    const m = el('div','modal');
    m.appendChild(el('h3', '', title));
    if(sub) m.appendChild(el('div','m-sub', sub));
    m.appendChild(body);
    const acts = el('div','m-actions');
    (actions||[]).forEach(a=>{
      const b = el('button', a.cls||'', a.label);
      if(a.wide) b.style.flex = '1 1 100%';
      b.onclick = ()=>{
        if(a.onClick) a.onClick();
        if(a.close !== false && a.close) this.closeModal();
        else if(!a.onClick) this.closeModal();
      };
      acts.appendChild(b);
    });
    m.appendChild(acts);
    root.appendChild(m);
    root.classList.add('on');
    this.modal = m;
  },
  closeModal(){
    this.dom.modal.classList.remove('on');
    this.dom.modal.innerHTML = '';
    this.modal = null;
  },

  toast(text, kind){
    this._q = this._q || [];
    this._q.push({text, kind});
    if(this._q.length > 6) this._q.shift();
    if(!this._ticking) this.drainToast();
  },
  drainToast(){
    this._q = this._q || [];
    if(!this._q.length){ this._ticking = false; return; }
    this._ticking = true;
    const {text, kind} = this._q.shift();
    const t = el('div','toast ' + (kind||''), text);
    this.dom.toast.appendChild(t);
    setTimeout(()=>{ if(t.parentNode) t.parentNode.removeChild(t); }, 2800);
    setTimeout(()=>this.drainToast(), 950);
  },

  flagToast(text, kind){
    const t = el('div','toast ' + (kind||''), text);
    this.dom.toast.appendChild(t);
    setTimeout(()=>{ if(t.parentNode) t.parentNode.removeChild(t); }, 3400);
  },

  cinema({big, small, dur}){
    const c = this.dom.cinema;
    c.innerHTML = '<div class="line"></div><div class="big fade-cycle">' + big + '</div>' +
      (small ? '<div class="small fade-cycle">' + small + '</div>' : '') + '<div class="line"></div>';
    c.classList.add('on');
    c.style.background = 'radial-gradient(circle at 50% 45%,rgba(20,32,66,.5),rgba(2,4,12,.86))';
    clearTimeout(this._cinemaT);
    this._cinemaT = setTimeout(()=>{
      c.style.transition = 'opacity .8s';
      c.style.opacity = '0';
      setTimeout(()=>{ c.classList.remove('on'); c.style.opacity=''; c.style.transition=''; }, 800);
    }, dur || 3200);
  },

  flash(){
    if(G.S.data.settings.reduceFx) return;
    const f = this.dom.flash;
    f.style.transition = 'none';
    f.style.opacity = '.55';
    requestAnimationFrame(()=>{
      f.style.transition = 'opacity .55s ease';
      f.style.opacity = '0';
    });
  },

  updateChapter(force){
    const S = G.S.data;
    const ci = G.Econ.chapterIndex();
    if(force || this._chapter !== ci){
      this._chapter = ci;
      const ch = CFG.CHAPTERS[ci];
      this.dom.chapter.textContent = ch.sub + ' · ' + ch.name;
      this.dom.chapter.classList.add('glow');
      setTimeout(()=>this.dom.chapter.classList.remove('glow'), 2600);
    }
    const ch = CFG.CHAPTERS[ci];
    this.dom.chapterSub.textContent = S.vision > 1 ? '全天星表计划 · 视野 ' + ROMAN[S.vision-1] : '全天星表计划';
  },

  update(dt){
    const S = G.S.data;
    if(!this.dom) return;
    const exp = this.dom.sheet.classList.contains('expanded');
    if(exp !== this._exp){
      this._exp = exp;
      this.dom.app.classList.toggle('sheet-open', exp);
    }
    const d = G.Econ.d;
    const now = performance.now();
    if(now - this.lastHud > 70){
      this.lastHud = now;
      if(this.dom.observation && G.Observatory){
        const summary=G.Observatory.summary();
        this.dom.observationTitle.textContent=summary.title;
        this.dom.observationDetail.textContent=summary.detail;
        this.dom.observation.classList.toggle('ready',!!G.Observatory.state.offer);
        if(G.S.saveFailed) this.dom.observationDetail.textContent='保存失败，请留在此页并释放本机存储空间';
      }
      this.dom.count.textContent = fmt(S.observed);
      this.dom.rate.textContent = fmt(d.dps);
      if(this.dom.dust){
        this.dom.dust.textContent = fmt(S.dust);
        this.dom.dustRate.textContent = '+' + fmt(d.dustPerSec || 0) + '/秒';
        this.dom.research.textContent = fmt(S.research);
        const canResearch = CFG.TECH.some(t=>!S.tech[t.id] && G.Econ.techAvailable(t) && S.research >= G.Econ.techCost(t));
        this.dom.research.parentElement.classList.toggle('ready', canResearch);
      }
      const loc=G.World.locate(G.Renderer.cam.x,G.Renderer.cam.y);
      const local=loc.liveGalaxy && SkyProgress(loc)<1;
      const capv=local ? CFG.STARS_PER_CLUSTER : CFG.SEA_STARS;
      const amount=loc.liveGalaxy ? (local ? G.Sky.clusterStars(loc.si,loc.ci) : G.Sky.seaTotal(loc.si)) : Uni.currentObserved();
      const pct=U.clamp(amount / (loc.liveGalaxy ? capv : CFG.GALAXY_STARS),0,1);
      const saturated=pct>=1;
      this.dom.bar.style.width = (saturated ? 100 : Math.max(.4, pct * 100)).toFixed(2) + '%';
      this.dom.bar.style.background = saturated
        ? 'linear-gradient(90deg,#ffb64d,#ffd36b)'
        : '';
      const ppt = pct * 100;
      this.dom.progress.textContent = (local?'本星团 ':loc.liveGalaxy?'本星海 ':'本星系 ') + (saturated ? '满'
        : (ppt <= 0 ? '0%' : ppt < 0.01 ? '<0.01%' : ppt < 1 ? ppt.toFixed(2) + '%' : Math.floor(ppt) + '%'));
      this.dom.progress.title = fmt(amount) + ' / ' + fmt(loc.liveGalaxy ? capv : CFG.GALAXY_STARS);
      this.dom.vision.textContent = '视野 ' + ROMAN[S.vision-1] + ' · ' + G.Econ.visionInfo().name;
      const li = G.Renderer.layerInfo();
      this.dom.layerName.textContent = li.layer.name;
      this.dom.layerUnit.textContent = li.unit;
      const line = this.dom.layerLine;
      if(line) line.classList.add('can-up');
      /* 一击的颗粒度：够得着整簇时，远处也能点 */
      if(this.dom.grain){
        const clk = G.Econ.d.clickStars | 0;
        const cap = G.Sky.unitCap();
        const cl = CFG.STARS_PER_CLUSTER, se = CFG.SEA_STARS, ga = CFG.GALAXY_STARS;
        let harm = '';
        if(clk >= ga) harm = (clk / ga).toFixed(clk / ga < 10 ? 1 : 0) + ' 个星系';
        else if(clk >= se) harm = (clk / se).toFixed(clk / se < 10 ? 1 : 0) + ' 片星海';
        else if(clk >= cl * .02) harm = (clk / cl).toFixed(clk / cl < 10 ? 1 : 0) + ' 个星团';
        const test = G.Econ.clickOverride != null;
        this.dom.grain.textContent = (test ? '⚗ 测试 · ' : '') +
          '一击 ' + fmt(clk) + ' 颗' + (harm ? ' ≈ ' + harm : '');
        this.dom.grain.classList.toggle('full', clk >= cap);
        this.dom.grain.classList.toggle('test', test);
      }
      const cv = S.comboVal || 1;
      if(this.dom.combo){
        if(cv > 1.05){
          const cps = (S.clickTimes || []).filter(x => U.now() - x < 1000).length;
          this.dom.combo.style.display = '';
          this.dom.combo.textContent = '连击 ×' + cv.toFixed(1) + (cps > 0 ? ' · ' + cps + '/秒' : '');
        } else {
          this.dom.combo.style.display = 'none';
        }
      }

      const mv = S.mv || {};
      if(mv.on){
        this.dom.mvLine.style.display = '';
        const req = CFG.HIERARCHY.galaxiesPerUniverse;
        const lit = Uni.archivedCount();
        const ready = G.Econ.sealReady();
        this.dom.mvCount.textContent = '星系 ' + lit + ' / ' + req;
        this.dom.mvLine.classList.toggle('ready', ready);
        this.dom.mvMod.textContent = ready ? '可封存 · 点此' : (mv.mod ? (mv.mod.icon + ' ' + mv.mod.name) : '巡天加成 ×' + (mv.mult||1).toFixed(2));
      } else {
        this.dom.mvLine.style.display = 'none';
      }

      const buffs = S.buffs.filter(b=>b.until > Date.now());
      this.dom.buffs.innerHTML = '';
      for(const b of buffs){
        const left = Math.max(0, Math.ceil((b.until - Date.now())/1000));
        this.dom.buffs.appendChild(el('span','buff', b.label + ' ' + left + 's'));
      }
      this.updateChapter(false);
      if(this.dom.minimap) this.dom.minimap.style.display = 'none';
    }
    if(now - this.lastBadge > 600){
      this.lastBadge = now;
      for(const t of this.updaters) t();
      this.checkBadges();
    }
  },

  checkBadges(){
    const S = G.S.data;
    const canUp = CFG.CLICK_UPGRADES.some(u=>!S.upgrades[u.id] && S.dust >= G.Econ.upgradeCost(u)) ||
      CFG.FACILITY_UPGRADES.some(u=>!S.upgrades[u.id] && (S.buildings[u.building]||0) >= u.need && S.dust >= G.Econ.upgradeCost(u));
    const canTech = CFG.TECH.some(t=>G.Econ.techAvailable(t) && S.research >= G.Econ.techCost(t));
    const canBuild = CFG.BUILDINGS.some(b=>G.Econ.buildingUnlocked(b) && S.dust >= G.Econ.price(b, S.buildings[b.id]||0, 1));
    const canMega = CFG.MEGAS.some(m=>G.Econ.megaUnlocked(m) && (S.megas[m.id]||0) < m.max && S.dust >= G.Econ.megaCost(m, S.megas[m.id]||0));
    const canArch = G.Econ.prestigeReady() || G.Econ.sealReady() ||
      CFG.CORE_UPGRADES.some(u=>!S.coreUpgrades[u.id] && S.cores >= u.cost);
    this.badge('buildings', canBuild);
    this.badge('upgrades', canUp);
    this.badge('tech', canTech);
    this.badge('mega', canMega);
    this.badge('archive', canArch);
  },
  badge(tab, on){
    const b = this.dom.tabs.querySelector('.tab[data-tab="' + tab + '"] .badge');
    if(b) b.classList.toggle('on', !!on);
  },

};

const ROMAN = ['I','II','III','IV','V','VI','VII','VIII'];
function stat(k, v, gold){
  const plain = String(v).replace(/<[^>]*>/g, '');
  const cls = 'v' + (gold ? ' gold' : '') + (plain.length > 11 ? ' long' : '');
  return '<div class="a-stat"><div class="k">' + k + '</div><div class="' + cls + '">' + v + '</div></div>';
}
function fmtTimeShort(sec){
  if(sec < 1) return '—';
  return U.fmtTime(sec);
}
const Uni = G.Universe;
function SkyProgress(loc){return G.Sky.clusterProgress(loc.si,loc.ci);}

G.UI = UI;
G.ROMAN = ROMAN;
})();
