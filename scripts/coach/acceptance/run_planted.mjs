/* eslint-disable */
import {simulate,toInput,KINDS,TARGETS} from './sim.mjs';import {analyzeGame as naive} from './stub.mjs';import {load,validate,wilson,q} from './calib.mjs';
import {Worker,isMainThread,parentPort,workerData} from 'worker_threads';
const analyze=isMainThread?null:(await import(workerData.url)).analyzeGame,PER=200,SEED=770000,R=[],bad=new Map();let time=0,calls=0,maxMs=0;
const run=i=>{const a=performance.now(),r=analyze(i),d=performance.now()-a;time+=d;calls++;maxMs=Math.max(maxMs,d);for(const e of validate(i,r))bad.set(e.replace(/step \d+/,'step'),(bad.get(e.replace(/step \d+/,'step'))||0)+1);return r;};
if(!isMainThread){let jobNo=0;
KINDS.forEach((kind,ki)=>{let c=0;for(let s=1;c<PER;s++){const plant={kind,fromK:1+s%6},seed=SEED+ki*50000+s,g=simulate(seed,plant);
 // must not be the turn that ends the game, and the player must have at least 4 own turns so "top three" means something
 if(!g.planted||g.planted.i===g.turns.length-1||g.ownTurns[g.seat]<4)continue;c++;if(jobNo++%workerData.N!==workerData.id)continue;
 const me='p'+g.seat,tid='r'+g.planted.i,nv=naive(toInput(g)).turningPoints[me].some(t=>t.turnId===tid),rep=run(toInput(g)),own=rep.turningPoints?.[me]??[],rank=own.findIndex(t=>t.turnId===tid);
 const row={kind,naive:nv,T:g.T,n:g.n,phase:['early','middle','late'][Math.min(2,Math.floor(3*g.planted.i/g.turns.length))],hit:rep.status==='ready'&&rank>=0&&rank<3&&own[rank].cost>0,first:rank===0,game:(rep.gameTurningPoints??[]).slice(0,3).some(t=>t.turnId===tid),chance:3/g.ownTurns[g.seat],gameChance:3/g.turns.length,cost:rank>=0?own[rank].cost:null,status:rep.status};
 if(c<=75){const t=simulate(seed),r=run(toInput(t)),o=r.turningPoints?.[me]??[];row.twin={n:o.length,top:o[0]?.cost??0,same:o.some(x=>x.turnId===tid),top10:(o[0]?.cost??0)>=10};row.top=own[0]?.cost??0;}
 R.push({job:jobNo-1,...row});}});
parentPort.postMessage({R,bad:[...bad],time,calls,maxMs});
}else{
await load(); // fail early on a bad path
const {pathToFileURL}=await import('url'),{resolve}=await import('path'),{availableParallelism}=await import('os');
const N=Math.max(1,Math.min(3,availableParallelism())),url=pathToFileURL(resolve(process.argv[2])).href;
const parts=await Promise.all(Array.from({length:N},(_,id)=>new Promise((ok,no)=>{const w=new Worker(new URL(import.meta.url),{argv:process.argv.slice(2),workerData:{id,N,url}});let got;w.on('message',m=>got=m);w.on('error',no);w.on('exit',()=>got?ok(got):no(new Error('worker '+id+' stopped early')));})));
for(const p of parts){R.push(...p.R);time+=p.time;calls+=p.calls;maxMs=Math.max(maxMs,p.maxMs);for(const [k,v]of p.bad)bad.set(k,(bad.get(k)||0)+v);}
R.sort((a,b)=>a.job-b.job);if(R.length!==PER*KINDS.length)throw new Error('expected '+PER*KINDS.length+' games, got '+R.length);
const pc=x=>(100*x).toFixed(1)+'%',m=(a,f)=>a.reduce((s,x)=>s+Number(f(x)),0)/a.length;
const line=(name,a)=>{if(!a.length)return;const [l,h]=wilson(a.filter(x=>x.hit).length,a.length);console.log(name.padEnd(16),String(a.length).padStart(4),pc(m(a,x=>x.hit)).padStart(7),`[${pc(l)}-${pc(h)}]`.padEnd(16),'chance',pc(m(a,x=>x.chance)),' naive rule',pc(m(a,x=>x.naive)),' ranked first',pc(m(a,x=>x.first)),' in game top3',pc(m(a,x=>x.game)),`(chance ${pc(m(a,x=>x.gameChance))})`);};
console.log('group              n   PASS   95% interval');line('ALL (PRIMARY)',R);for(const k of KINDS)line(k,R.filter(x=>x.kind===k));for(const k of['early','middle','late'])line(k,R.filter(x=>x.phase===k));for(const k of TARGETS)line('target '+k,R.filter(x=>x.T===k));for(const k of[3,4])line(k+' players',R.filter(x=>x.n===k));
const tw=R.filter(x=>x.twin);console.log(`\nFalse alarms, ${tw.length} same-seed games with no plant: turns listed per player ${m(tw,x=>x.twin.n).toFixed(2)}; top listed cost median ${q(tw.map(x=>x.twin.top),.5).toFixed(1)} vs ${q(tw.map(x=>x.top),.5).toFixed(1)} planted; top cost >=10 points in ${pc(m(tw,x=>x.twin.top10))} vs ${pc(m(tw,x=>x.top>=10))} planted; same turn listed anyway ${pc(m(tw,x=>x.twin.same))}`);
console.log(`Engine time mean ${(time/calls).toFixed(1)} ms, max ${maxMs.toFixed(0)} ms. Not-ready reports: ${R.filter(x=>x.status!=='ready').length}`);console.log('Contract violations:',bad.size?[...bad]:'none');
const rate=m(R,x=>x.hit),worst=KINDS.map(k=>[k,m(R.filter(x=>x.kind===k),x=>x.hit)]).sort((a,b)=>a[1]-b[1])[0];
console.log(`Naive rule (softmax of prestige, no model) scores ${pc(m(R,x=>x.naive))} on the same games. Weakest kind: ${worst[0]} ${pc(worst[1])}; harder bar "every kind at 80%": ${worst[1]>=.8?'met':'not met'}`);console.log(`\nVERDICT planted: ${rate>=.8?'PASS':'FAIL'} ${pc(rate)} vs 80% required`);process.exitCode=rate>=.8&&!bad.size?0:1;
}
