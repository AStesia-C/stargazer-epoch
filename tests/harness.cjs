const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
module.exports = function createGame({game=false,render=false}={}){
  let clock=1000000, seed=731;
  const math=Object.create(Math);
  math.random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
  const noop=()=>{};
  const context2d=new Proxy({measureText:()=>({width:20}),createLinearGradient:()=>({addColorStop:noop}),createRadialGradient:()=>({addColorStop:noop})},{get:(t,k)=>t[k] || noop,set:(t,k,v)=>(t[k]=v,true)});
  const element=()=>({style:{},dataset:{},width:430,height:860,clientWidth:430,clientHeight:860,getContext:()=>context2d,
    getBoundingClientRect:()=>({left:0,top:0,width:430,height:860}),appendChild:noop,addEventListener:noop,setAttribute:noop,
    querySelectorAll:()=>[],querySelector:()=>null,
    classList:{add:noop,remove:noop,toggle:noop,contains:()=>false}});
  class ClockDate extends Date{constructor(...args){super(...(args.length?args:[1700000000000+clock]));}static now(){return 1700000000000+clock;}}
  const box={console,Math:math,Date:ClockDate,performance:{now:()=>clock},devicePixelRatio:1,
    localStorage:{data:{},get length(){return Object.keys(this.data).length;},key(i){return Object.keys(this.data)[i] ?? null;},getItem(k){return this.data[k] || null;},setItem(k,v){this.data[k]=String(v);},removeItem(k){delete this.data[k];}},
    document:{hidden:false,createElement:element,createElementNS:element,getElementById:element,addEventListener:noop},
    addEventListener:noop,setTimeout:()=>0,clearTimeout:noop,setInterval:()=>0,clearInterval:noop,requestAnimationFrame:()=>0};
  box.window=box;vm.createContext(box);
  const load=f=>vm.runInContext(fs.readFileSync(path.join(__dirname,'..','js',f+'.js'),'utf8'),box,{filename:f+'.js'});
  ['util','config','state','world','sky','universe','economy','observatory'].forEach(load);
  const G=box.G;
  G.S.init();G.Econ.init();
  const l=G.World.locate(0,0);G.Sky.observer={x:l.cx,y:l.cy};
  if(render){load('render');G.Renderer.init(element());}
  if(game){
    G.UI={toast:noop,flash:noop,flashRed:noop,updateChapter:noop,cinema:noop,updateMode:noop};
    G.Audio=new Proxy({},{get:()=>noop});
    if(!render) G.Renderer=new Proxy({boot:noop,cam:{x:l.cx,y:l.cy}},{get:(t,k)=>k in t?t[k]:noop});
    load('game');G.Game.bindBus();G.Game.started=true;
  }
  return {G,box,home:l,advance(ms){clock+=ms;},load};
};
