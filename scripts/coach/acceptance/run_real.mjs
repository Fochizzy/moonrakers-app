/* eslint-disable */
// Sealed real-game test. Appends to looks.log on every use. --games <file> scores other data (not logged).
import fs from 'fs';import {createHash} from 'crypto';import {dirname,join} from 'path';import {fileURLToPath} from 'url';
import * as C from './calib.mjs';
const here=dirname(fileURLToPath(import.meta.url)),gi=process.argv.indexOf('--games'),sealed=gi<0,file=sealed?join(here,'sealed_games.json'):process.argv[gi+1];
const eng=process.argv[2],hash=eng&&fs.existsSync(eng)?createHash('sha256').update(fs.readFileSync(eng)).digest('hex').slice(0,16):'?';
const log=s=>sealed&&fs.appendFileSync(join(here,'looks.log'),`${new Date().toISOString()} engine=${hash} ${s}\n`);
if(sealed){log('OPENED');console.log('Look number',fs.readFileSync(join(here,'looks.log'),'utf8').split('\n').filter(l=>l.includes('OPENED')).length,'at the sealed games, engine',hash);}
const analyze=await C.load(),raw=JSON.parse(fs.readFileSync(file)),all=[],viol=new Map(),refused=[];
for(const g of raw){let r;try{r=analyze(structuredClone(g.input));}catch(e){refused.push('threw');continue;}
 for(const e of C.validate(g.input,r)){const k=e.replace(/step \d+/,'step');viol.set(k,(viol.get(k)||0)+1);}if(r.status!=='ready'){refused.push(r.status);continue;}
 const G=C.toGame(g.input,r),A=analyze({...structuredClone(g.input),winnerId:null,endReason:null});if(G.F.some((f,j)=>g.input.players.some((p,i)=>Math.abs(A.steps[G.idx[j]].chances[p.id]-f[i])>1e-9)))viol.set('LEAK: forecasts change with the winner',1);
 const end=C.replay(g.input).at(-1);G.ok=end[g.input.winnerId]===Math.max(...Object.values(end));G.lead=C.leaderF(g.input,G.idx);all.push(G);}
const x=v=>v==null?'  -  ':v.toFixed(1),pc=v=>(100*v).toFixed(0)+'%';
function report(name,S){console.log(`\n=== ${name}: ${S.length} games, ${S.reduce((s,g)=>s+g.F.length,0)} forecasts ===`);
 const main=C.gap(S);console.log(`Gap between stated and happened: ${main.toFixed(1)} points`);
 for(const b of C.bands(S))console.log(`  stated ${b.band.padEnd(8)} weight ${pc(b.share).padStart(4)}  mean stated ${x(b.stated&&100*b.stated)}  happened ${x(b.happened==null?null:100*b.happened)}  from ${b.points} values in ${b.games} games`);
 const r=C.mulberry(5),boot=[];for(let i=0;i<4000;i++)boot.push(C.gap(Array.from({length:S.length},()=>S[Math.floor(r()*S.length)])));const bd=C.dist(boot);console.log(`  game bootstrap 90% ${x(bd.p5)}-${x(bd.p95)} (biased upward, as any resampled gap is)`);
 const fl={'forecast before the last turn':g=>g.F.at(-1),'forecast at halfway':g=>C.at(g,.5)};for(const k in fl){const d=C.dist(C.floorFromForecasts(S,fl[k]));console.log(`  same forecasts, winner drawn from the ${k}: median ${x(d.median)}, 90% ${x(d.p5)}-${x(d.p95)}, within 5 points ${pc(d.within5)}`);}
 let O=null;const op=join(here,'oracle_pool.json');if(fs.existsSync(op)){O=C.resample(JSON.parse(fs.readFileSync(op)),S.length);const d=C.dist(O);console.log(`  NOISE FLOOR, a perfect forecaster on ${S.length} games: median ${x(d.median)}, 90% ${x(d.p5)}-${x(d.p95)}, within 5 points ${pc(d.within5)}; share of perfect-forecaster samples at least this far off: ${pc(O.filter(v=>v>=main).length/O.length)}`);}
 const uni=S.map(g=>({F:g.F.map(f=>f.map(()=>1/f.length)),w:g.w})),led=S.map(g=>({F:g.lead,w:g.w}));
 console.log('  method          Brier  log loss   favorite wins: start  half  3/4');for(const [n,s]of[['engine',S],['current leader',led],['1/n',uni]]){const q=C.scores(s);console.log('  '+n.padEnd(15),q.brier.toFixed(3),' ',q.logloss.toFixed(3),'                   ',[0,.5,.75].map(f=>pc(C.favAcc(s,f)).padStart(4)).join('  '));}
 return {main,p:O?O.filter(v=>v>=main).length/O.length:null};}
if(refused.length)console.log('NOT SCORED (engine refused or threw):',refused.join(', '));console.log('Contract violations:',viol.size?[...viol]:'none');
if(!all.length){log('RESULT none scored');console.log('VERDICT real: FAIL, nothing scored');process.exit(1);}
const E=all.filter(g=>g.ok),res=report('PRIMARY (games whose rows support the recorded winner)',E);let sens=res;if(E.length!==all.length)sens=report('ALL GAMES (must be quoted next to the primary)',all);
const met=res.main<=5&&!refused.length&&!viol.size;
const v=met?'MET: within 5 points':res.main<=5?'NOT MET: refused games or contract violations':'NOT MET: '+(res.p>=.1?'but this sample cannot tell the engine from a perfect forecaster':'and worse than a perfect forecaster would usually do');
console.log(`\nVERDICT real: ${res.main.toFixed(1)} points (all games ${sens.main.toFixed(1)}) - ${v}`);log(`RESULT primary=${res.main.toFixed(2)} all=${sens.main.toFixed(2)} met=${met}`);process.exitCode=met?0:1;
