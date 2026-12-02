/* Edge 实际 DOM、Canvas、v4 冷启动验证：node tests/edge-mega.cjs [Edge 可执行文件路径] */
const fs=require('node:fs');
const path=require('node:path');
const {execFileSync}=require('node:child_process');
const root=path.resolve(__dirname,'..'),shots=path.join(root,'.shots');
fs.mkdirSync(shots,{recursive:true});
const seed=String.raw`
<script>
window.requestAnimationFrame=()=>0;
window.__errors=[];window.addEventListener('error',e=>window.__errors.push(e.message));
if(location.search.includes('narrow'))document.write('<style>#app{width:360px}</style>');
if(!location.search.includes('reload')){
 for(const key of ['stargazer_epoch_save_v4','stargazer_epoch_save_v4_backup'])localStorage.removeItem(key);
 for(const suffix of ['', '_backup','_pre_tech_v2'])localStorage.setItem('stargazer_epoch_save_v3'+suffix,JSON.stringify({v:3,dust:1e20}));
 localStorage.setItem('unrelated_project_test','keep');
}
</script>`;
const probe=String.raw`
<script>
window.addEventListener('DOMContentLoaded',()=>{
 const out=document.createElement('pre');out.id='mega-verify';out.hidden=true;document.body.appendChild(out);
 const checks=[];function ok(name,condition){checks.push({name,pass:!!condition});if(!condition)throw Error(name);}
 try{
 const E=G.Econ,R=G.Renderer,C=G.CFG,S=G.S.data;
 G.UI.openIntro=()=>{};S.settings.sound=false;S.settings.music=false;S.settings.reduceFx=true;
 for(const suffix of ['', '_backup','_pre_tech_v2'])ok('old save removed '+suffix,!localStorage.getItem('stargazer_epoch_save_v3'+suffix));
 ok('unrelated storage preserved',localStorage.getItem('unrelated_project_test')==='keep');
 if(location.search.includes('reload')){
  ok('v4 survives cold boot',S.v===4 && S.dust===12345);
  ok('six structures and anchors survive',C.MEGAS.every(m=>S.megas[m.id]===1) && S.anchors.length===6);
  ok('multiplier survives without legacy effects',E.megaMult()===70 && E.d.techMult===1.25 && !S.legacyTech);
 }else{
  ok('old progress cleared',S.dust===0 && S.cores===0 && S.vision===1);
  G.UI.buildTab('mega');ok('six construction cards',document.querySelectorAll('.mega-card').length===6);
  ok('locked card states missing research',document.querySelector('.mega-req').textContent.includes('巨构工程'));
  S.tech=Object.fromEntries(C.TECH.map(t=>[t.id,true]));S.vision=6;S.dust=C.MEGAS[0].cost-1;
  E.recalc();G.UI.buildTab('mega');ok('unaffordable construction disabled',document.querySelector('.mega-purchase').disabled);
  const p=G.World.clusterPos(0,306);G.Universe.record(p.x,p.y,2000);E.cameraX=p.x;E.cameraY=p.y;
  S.dust=1e15;S.buildings.b5=10;E.recalc();G.UI.buildTab('mega');
  const buttons=[...document.querySelectorAll('.mega-purchase')];
  const before=E.d.dustPerSec,click=E.d.clickStars;
  for(let i=0;i<C.MEGAS.length;i++){
    ok('build enabled '+C.MEGAS[i].id,!buttons[i].disabled);buttons[i].click();
    const dust=S.dust;buttons[i].click();ok('repeat click does not spend '+C.MEGAS[i].id,S.dust===dust && S.megas[C.MEGAS[i].id]===1);
  }
  ok('six marked structures',S.anchors.length===6 && S.anchors.every(a=>a.galaxy===1));
  ok('facilities x70; click base unchanged',Math.abs(E.d.dustPerSec/before-70)<1e-8 && E.d.clickStars===click);
  ok('built cards show status',buttons.every(b=>b.disabled && b.textContent==='已建成'));
  const a=S.anchors[0];document.querySelector('.mega-locate').click();
  ok('locate centers real anchor',R.cam.x===a.x && R.cam.y===a.y);
  ok('locate reveals the map',!G.UI.dom.sheet.classList.contains('expanded'));
  const cv=document.createElement('canvas');cv.width=R.w;cv.height=R.h;const ctx=cv.getContext('2d');
  const anchors=S.anchors,hashes=[],account=JSON.stringify({observed:S.observed,prodTotal:S.prodTotal});
  for(const anchor of anchors){
    S.anchors=[anchor];R.flyTo(anchor.x,anchor.y,R.fitZoom());ctx.clearRect(0,0,cv.width,cv.height);R.drawMegas(ctx);
    const bytes=ctx.getImageData(Math.round(R.cx)-16,Math.round(R.cy)-14,32,28).data;
    let hash=2166136261,alpha=0;for(let i=3;i<bytes.length;i+=4){alpha+=bytes[i];hash=Math.imul(hash^bytes[i],16777619)>>>0;}
    ok('visible structure pixels '+anchor.m,alpha>0);hashes.push(hash);
  }
  S.anchors=anchors;ok('six distinct structure shapes',new Set(hashes).size===6);
  ok('drawing preserves ledger',JSON.stringify({observed:S.observed,prodTotal:S.prodTotal})===account);
  S.dust=12345;ok('v4 save succeeds',G.S.save());
 }
 G.UI.closeModal();G.UI.buildTab('mega');G.UI.dom.sheet.classList.add('expanded');
 G.UI.dom.tabs.querySelectorAll('.tab').forEach(b=>b.classList.toggle('active',b.dataset.tab==='mega'));
 G.UI.tab='mega';G.UI.update();
 if(location.search.includes('map'))G.UI.dom.sheet.classList.remove('expanded');
 G.UI.update();document.getElementById('toasts').replaceChildren();
 const anchor=S.anchors[0];if(anchor)R.flyTo(anchor.x,anchor.y,R.fitZoom()*1.5);R.frame(1/60);
 ok('no page horizontal overflow',document.documentElement.scrollWidth<=innerWidth);
 ok('cards fit available width',[...document.querySelectorAll('.mega-card')].every(c=>c.scrollWidth<=c.clientWidth+1));
 ok('no browser runtime errors',window.__errors.length===0);
 }catch(error){checks.push({name:error.stack,pass:false});}
 if(location.search.includes('reload')){
  checks.unshift(...JSON.parse(sessionStorage.getItem('mega-v4-checks')||'[]'));
 }else if(checks.every(c=>c.pass)){
  sessionStorage.setItem('mega-v4-checks',JSON.stringify(checks));
  location.replace(location.pathname+'?reload'+(location.search.includes('map')?'&map':'')+(location.search.includes('narrow')?'&narrow':''));return;
 }
 out.textContent=JSON.stringify(checks);
 document.getElementById('cinema').classList.remove('on');
});
</script>`;
let html=fs.readFileSync(path.join(root,'index.html'),'utf8');
html=html.replace('<head>','<head><base href="../">'+seed).replace('</body>',probe+'</body>');
const fixture=path.join(shots,'mega-browser.html');fs.writeFileSync(fixture,html);
const edge=process.argv[2]||'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const file='file:///'+fixture.replaceAll('\\','/');
const results=[],profile=path.join(shots,'edge-mega-v4-profile-'+process.pid);
for(const [label,width,height,suffix] of [['portrait',500,900,''],['desktop',1280,900,''],['narrow',500,900,'?narrow']]){
 const args=['--headless=new','--disable-gpu','--no-first-run','--force-device-scale-factor=1',
   '--user-data-dir='+profile+'-'+label,'--window-size='+width+','+height,
   '--virtual-time-budget=3000','--dump-dom',file+suffix];
 let dom;
 try{
   dom=execFileSync(edge,args,{encoding:'utf8',timeout:10000,maxBuffer:5*1024*1024,stdio:['ignore','pipe','ignore']});
 }catch(error){
   // Windows 下 Edge 子进程可能持有输出管道，仅接受已完整输出的页面检查结果。
   if(error.code==='ETIMEDOUT' && error.stdout?.includes('<pre id="mega-verify"'))dom=error.stdout;
   else{
     fs.writeFileSync(path.join(shots,'edge-'+label+'-failure.txt'),JSON.stringify({code:error.code,status:error.status,signal:error.signal,stdout:error.stdout},null,2));
     throw Error('Edge '+label+': '+error.code+' status '+error.status);
   }
 }
 const match=dom.match(/<pre id="mega-verify"[^>]*>([\s\S]*?)<\/pre>/);
 if(!match)throw Error('No browser results: '+label);
 const checks=JSON.parse(match[1].replaceAll('&quot;','"').replaceAll('&gt;','>').replaceAll('&lt;','<').replaceAll('&amp;','&'));
 results.push({label,width,height,checks});
 console.log(label+': '+checks.filter(c=>c.pass).length+'/'+checks.length+' passed');
 if(checks.some(c=>!c.pass)){console.error(JSON.stringify(checks.filter(c=>!c.pass),null,2));process.exitCode=1;break;}
}
fs.writeFileSync(path.join(__dirname,'results','edge-mega-v4.json'),JSON.stringify({version:'20261114-17',results},null,2)+'\n');
