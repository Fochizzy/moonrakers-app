import {applyTurnPrestige,groupRoundsByTurn} from './scoring.mjs';
export const BANDS=5;
export const turnsOf=input=>groupRoundsByTurn(input.rounds);
export function replay(input){const run=Object.fromEntries(input.players.map(p=>[p.id,0])),out=[{...run}];for(const t of turnsOf(input)){applyTurnPrestige(run,t);out.push({...run});}return out;}
export function mulberry(s){let a=s>>>0;return()=>{a=a+0x6D2B79F5|0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296;};}
// game = {F:[[chance per seat] per forecast step], w: winner seat}. Each game weighs 1, split evenly over its steps, then its players.
export function bands(games,k=BANDS){const B=Array.from({length:k},()=>({w:0,p:0,y:0,n:0,g:new Set()}));
 games.forEach((g,gi)=>{const n=g.F[0].length,u=1/games.length/g.F.length/n;for(const f of g.F)f.forEach((p,i)=>{const b=B[Math.min(k-1,Math.floor(p*k+1e-9))];b.w+=u;b.p+=u*p;b.y+=u*(i===g.w);b.n++;b.g.add(gi);});});
 return B.map((b,i)=>({band:`${100*i/k}-${100*(i+1)/k}%`,share:b.w,stated:b.w?b.p/b.w:null,happened:b.w?b.y/b.w:null,points:b.n,games:b.g.size}));}
export const gap=(games,k)=>100*bands(games,k).reduce((s,b)=>s+(b.share?b.share*Math.abs(b.stated-b.happened):0),0); // PRIMARY, in points
export const scores=games=>{let br=0,ll=0;for(const g of games)for(const f of g.F){const u=1/games.length/g.F.length;f.forEach((p,i)=>br+=u*(p-(i===g.w))**2);ll-=u*Math.log(Math.max(.01,Math.min(.99,f[g.w])));}return{brier:br,logloss:ll};};
export const at=(g,frac)=>g.F[Math.min(g.F.length-1,Math.floor(frac*g.F.length))];
export const favAcc=(games,frac)=>games.reduce((s,g)=>{const f=at(g,frac),m=Math.max(...f),top=f.filter(p=>m-p<1e-9).length;return s+(m-f[g.w]<1e-9?1/top:0);},0)/games.length;
export const q=(a,p)=>{const s=[...a].sort((x,y)=>x-y);return s[Math.min(s.length-1,Math.floor(p*s.length))];};
const draw=(f,r)=>{let u=r()*f.reduce((a,b)=>a+b,0);for(let i=0;i<f.length;i++)if((u-=f[i])<=0)return i;return f.length-1;};
export function floorFromForecasts(games,pick,N=4000,seed=11){const r=mulberry(seed),o=[];for(let i=0;i<N;i++)o.push(gap(games.map(g=>({F:g.F,w:draw(pick(g),r)}))));return o;}
export function resample(pool,size,N=4000,seed=12){const r=mulberry(seed),o=[];for(let i=0;i<N;i++)o.push(gap(Array.from({length:size},()=>pool[Math.floor(r()*pool.length)])));return o;}
export const dist=a=>({p5:q(a,.05),median:q(a,.5),p95:q(a,.95),within5:a.filter(x=>x<=5).length/a.length});
export function leaderF(input,steps){const P=replay(input);return steps.map(k=>{const v=input.players.map(p=>P[k][p.id]),m=Math.max(...v),c=v.filter(x=>x===m).length;return v.map(x=>x===m?1/c:0);});}
export function toGame(input,report){const ids=input.players.map(p=>p.id),st=report.steps.filter(s=>!s.final);return{F:st.map(s=>ids.map(i=>s.chances[i])),w:ids.indexOf(input.winnerId),idx:st.map(s=>report.steps.indexOf(s))};}
// Amendment 1: an early final step is allowed only when the game was already won there (target reached; with no
// target, winner on top), every later step is final too, and every later turn is a pure objective award row.
const award=t=>t.every(r=>!r.prestige&&!r.contracts&&!r.failures&&(r.objectiveCount??0)>0&&!Object.values(r.assistRecipients??{}).some(v=>v>0)&&!Object.values(r.assistPrestigeRecipients??{}).some(v=>v>0));
export function settledOk(input,T,P,S,i){const v=Object.values(P[i]??{}),top=Math.max(...v),w=input.winnerId?P[i]?.[input.winnerId]:top;
 return i>0&&(input.targetPrestige!=null?w>=input.targetPrestige:w===top)&&S.slice(i).every(s=>s.final)&&T.slice(i).every(award);}
export function validate(input,rep){const e=[],ids=input.players.map(p=>p.id);if(!rep||typeof rep!=='object')return['no report'];if(rep.status!=='ready')return e;
 const T=turnsOf(input),P=replay(input),S=rep.steps;if(S.length!==T.length+1)e.push(`steps ${S.length}, expected ${T.length+1}`);
 S.forEach((s,i)=>{const c=ids.map(p=>s.chances?.[p]);if(c.some(x=>!Number.isFinite(x)||x<-1e-9||x>1+1e-9))e.push(`step ${i} chance invalid`);if(Math.abs(c.reduce((a,b)=>a+b,0)-1)>1e-6)e.push(`step ${i} sum`);
  if(i===0?s.turnId!=null:(T[i-1]&&(s.turnId!==T[i-1][0].id||s.actorId!==T[i-1][0].playerId)))e.push(`step ${i} turn/actor`);if(P[i]&&ids.some(p=>s.prestige?.[p]!==P[i][p]))e.push(`step ${i} prestige differs from app rules`);
  if(s.final&&i!==S.length-1&&!settledOk(input,T,P,S,i))e.push(`step ${i} final before the end`);if(ids.some(p=>!(s.low?.[p]<=s.chances[p]+1e-9&&s.high?.[p]>=s.chances[p]-1e-9)))e.push(`step ${i} low/high`);});
 if(input.winnerId){if(!S.at(-1).final)e.push('last step not final');if(S.some(l=>l.final&&Math.abs(l.chances[input.winnerId]-1)>1e-6))e.push('final not settled on winner');}
 const own=(tp,p,name)=>{if(tp.length>3)e.push(name+' more than 3');tp.forEach((t,i)=>{const m=T[t.step-1]?.[0];if(!m||m.id!==t.turnId||m.playerId!==t.actorId||(p&&t.actorId!==p))e.push(name+' wrong turn');if(!(t.cost>=0&&t.cost<=100))e.push(name+' cost');if(i&&t.cost>tp[i-1].cost+1e-9)e.push(name+' order');});};
 for(const p of ids)own(rep.turningPoints?.[p]??[],p,'turningPoints');own(rep.gameTurningPoints??[],null,'gameTurningPoints');for(const a of rep.rivalAssists??[]){const m=T[a.step-1]?.[0];if(!m||m.playerId!==a.fromId||!(a.toId in (m.assistPrestigeRecipients??{})))e.push('rivalAssists wrong');}
 return [...new Set(e)];}
export async function load(){const p=process.argv[2];if(!p||p.startsWith('--')){console.error('usage: node <script> <engine bundle path>');process.exit(2);}const {pathToFileURL}=await import('url'),{resolve}=await import('path');const m=await import(pathToFileURL(resolve(p)));return m.analyzeGame;}
export const wilson=(h,n)=>{const z=1.96,p=h/n,d=1+z*z/n,c=(p+z*z/2/n)/d,m=z*Math.sqrt(p*(1-p)/n+z*z/4/n/n)/d;return[c-m,c+m];};
