/* 固定种子的巨构版本基线：node tests/balance-v4.cjs。并行两组，不领取随机奖励。 */
const {Worker,isMainThread,parentPort,workerData}=require('node:worker_threads');
const fs=require('node:fs');
const path=require('node:path');
if(!isMainThread){
  parentPort.postMessage(require('../balancecheck')(workerData));
}else{
  const cases=[
    {cps:0,minutes:480,rounds:3},
    {cps:3,minutes:480,rounds:3},
    {cps:8,minutes:480,rounds:3},
    {cps:3,minutes:480,rounds:3,faction:'f2'},
    {cps:3,minutes:480,rounds:3,faction:'f3'},
    {cps:3,minutes:480,full:true},
    {cps:3,minutes:480,rounds:3,policy:'mainline'}
  ];
  const results=Array(cases.length);let next=0;
  async function consume(){
    while(next<cases.length){
      const i=next++,options=cases[i];
      const result=await new Promise((resolve,reject)=>{
        const worker=new Worker(__filename,{workerData:options});let received=false;
        worker.on('message',value=>{received=true;resolve(value);});worker.on('error',reject);
        worker.on('exit',code=>{if(code!==0 || !received)reject(Error('Simulation exited '+code));});
      });
      results[i]=result;
      if(result.stop==='time')throw Error('Progress stalled: '+JSON.stringify(options));
      console.log(JSON.stringify({case:options,times:result.landmarksMinutes,runs:result.runs.map(r=>r.durationMinutes),research:result.research}));
    }
  }
  Promise.all([consume(),consume()]).then(()=>{
    const full=results.find(r=>r.full || r.stop==='full');
    if(full.observed!==2e11 || full.technologies.length!==16 || full.research!==1356)throw Error('Full-map research mismatch');
    const file=path.join(__dirname,'results','mega-v4.json');
    fs.writeFileSync(file,JSON.stringify({version:'20261114-17',saveVersion:4,command:'node tests/balance-v4.cjs',
      note:'Fixed policy and seed. No discoveries, meteors or achievements. First run has no faction; later runs use the specified faction. Not human play time.',results},null,2)+'\n');
    console.log('Saved '+file);
  }).catch(error=>{console.error(error);process.exitCode=1;});
}
