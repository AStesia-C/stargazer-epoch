/* 固定种子成长模拟。默认首次可跃迁停止；--rounds=3 连续三轮；--full 继续到全表。
 * node balancecheck.js 180 --rounds=3
 * --policy=mainline 仅购买主线科技；默认全部按成本购买。
 * 不处理发现、流星或成就；挂机预置一台望远镜。结果不是玩家耗时承诺。
 */
const create=require('./tests/harness.cjs');
function run({cps=3,minutes=120,rounds=1,full=false,complete=false,policy='all',faction='f1'}={}){
  if(complete)full=true;
  const e=create(),{G}=e,S=G.S.data,C=G.CFG,E=G.Econ,U=G.Universe,W=G.World;
  if(!cps) S.buildings.b1=1;
  E.recalc();
  const times={},events=[],runs=[];
  const techOrder=[...C.TECH].sort((a,b)=>a.cost-b.cost);
  const finish=(key,t)=>{if(times[key]==null)times[key]=+(t/60).toFixed(2);};
  const snap=()=>({observed:S.observed,bestObserved:S.bestObserved,prodTotal:Math.round(S.prodTotal),
    dust:Math.round(S.dust),coresPending:E.coresPending(),research:S.research,vision:S.vision,
    dustPerSec:Math.round(E.d.dustPerSec),megaMultiplier:E.megaMult(),megas:{...S.megas}});
  const event=(kind,id,t,before)=>events.push({minute:+(t/60).toFixed(2),run:runs.length+1,kind,id,
    costDust:Math.round(before.dust-S.dust),costResearch:before.research-S.research,
    dustPerSecBefore:before.dustPerSec,dustPerSecAfter:Math.round(E.d.dustPerSec)});
  let clickBudget=0,stop='time',runStart=0;
  const seen=new Set();
  for(let step=0;step<minutes*600;step++){
    const t=step/10;e.advance(100);
    const p=W.clusterPos(0,306);
    G.Sky.observer={x:p.x,y:p.y};
    E.tick(.1,p.x,p.y);
    clickBudget+=cps/10;
    while(clickBudget>=1){E.click(p.x,p.y);clickBudget--;}
    if(S.buildings.b1>0)finish('首设施',t);
    if((S.completion.count||0)>0)finish('首星团',t);
    if(S.vision>=2)finish('视野II',t);
    if(G.Sky.seaProgress(0)>=1)finish('首星海',t);
    if(U.galaxyFull()){
      E.checkMilestones();E.noteObserved();finish('首星系',t);
      U.archiveGalaxy();W.clear();E.noteObserved();
    }
    if(S.megas.m1>0)finish('首巨构',t);
    if(E.coresPending()>=1){
      finish('可跃迁',t);
      if(!full){
        runs.push({run:runs.length+1,minute:+(t/60).toFixed(2),durationMinutes:+((t-runStart)/60).toFixed(2),...snap()});
        if(runs.length>=rounds){stop='prestige';break;}
        E.doPrestige(faction);
        for(const up of C.CORE_UPGRADES) if(!S.coreUpgrades[up.id] && S.cores>=up.cost) E.buyCore(up.id);
        if(!cps && !S.buildings.b1) S.buildings.b1=1;
        E.recalc();runStart=t;continue;
      }
    }
    if(U.archivedCount()>=C.GALAXIES_PER_UNIVERSE){
      finish('全天星表',t);
      if(!complete){stop='full';break;}
      if(C.MEGAS.every(m=>S.megas[m.id]) && C.TECH.every(tech=>S.tech[tech.id])){
        finish('全部巨构',t);stop='complete';break;
      }
    }
    if(step%10!==0)continue;
    for(const tech of techOrder){
      if(policy==='mainline' && ['r13','r14','r15','r16'].includes(tech.id))continue;
      if(E.techAvailable(tech)&&S.research>=E.techCost(tech)){
        const b=snap();E.buyTech(tech);event('tech',tech.id,t,b);finish('首科技',t);
      }
    }
    if(cps) for(const up of C.CLICK_UPGRADES) if(!S.upgrades[up.id]&&S.dust>=E.upgradeCost(up)){
      const b=snap();E.buyUpgrade(up);event('click',up.id,t,b);
    }
    for(const b of C.BUILDINGS){
      const up=E.facilityNextUp(b.id);
      if(!up||(S.buildings[b.id]||0)<up.need||S.dust<E.upgradeCost(up))continue;
      const before=snap();E.buyUpgrade(up);event('facilityUpgrade',up.id,t,before);
      seen.add(up.id);finish('首设施升级',t);
    }
    for(const mega of C.MEGAS) if(E.megaUnlocked(mega) && (S.megas[mega.id]||0)<mega.max && S.dust>=E.megaCost(mega)){
      const b=snap();E.buyMega(mega);event('mega',mega.id,t,b);
    }
    let best=null,score=0;
    for(const def of C.BUILDINGS){
      if(!E.buildingUnlocked(def))continue;
      const count=S.buildings[def.id]||0,price=E.price(def,count,1);
      if(price>S.dust)continue;
      const gain=def.out*E.facilityUpMult(def.id)/price;
      if(gain>score){score=gain;best=def;}
    }
    if(best)E.buyBuilding(best,1);
  }
  return {cps,minutes,policy,faction,full,complete,stop,landmarksMinutes:times,runs,archived:U.archivedCount(),...snap(),
    researchBudget:{income:C.OBS_MILESTONES.reduce((s,m)=>s+m.r,0),cost:C.TECH.reduce((s,t)=>s+t.cost,0)},
    technologies:Object.keys(S.tech),facilityUpgrades:seen.size,buildings:S.buildings,events};
}
module.exports=run;
if(require.main===module){
  const args=process.argv.slice(2),opt=p=>args.find(x=>x.startsWith(p+'='))?.split('=')[1];
  const minutes=Math.max(1,Number(args.find(x=>/^\d+$/.test(x)))||120);
  for(const cps of [0,3,8])console.log(JSON.stringify(run({cps,minutes,rounds:Math.max(1,Number(opt('--rounds'))||1),
    full:args.includes('--full'),complete:args.includes('--complete'),policy:opt('--policy')||'all',faction:opt('--faction')||'f1'}),null,2));
}
