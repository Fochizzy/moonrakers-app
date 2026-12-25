/* eslint-disable */
// Independent simulator of Moonrakers score logs. Shares no code with the engine under test.
export const mix=(a,b)=>{let h=(a*0x9E3779B1^b*0x85EBCA6B)>>>0;h=Math.imul(h^h>>>15,0x2C1B3C6D);h=Math.imul(h^h>>>12,0x297A2D39);return (h^h>>>15)>>>0;};
export const rng=s=>{let a=s>>>0;return()=>{a=a+0x6D2B79F5|0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296;};};
export const TARGETS=[8,10,12,15];
// one natural turn. k = this player's own turn number (0-based); q = skill (about -0.35..0.35)
export function drawTurn(r,k,q,pace){
  const g=Math.min(1,k/6), t={prestige:0,contracts:0,failures:0,obj:0,assist:-1,gift:0};
  const blank=.28-.18*g, fail=.13-.05*q; const u=r();
  if(u<blank){}
  else if(u<blank+fail){t.failures=1; if(k>=2&&r()<.30){const v=r();t.prestige=v<.68?-1:v<.82?-2:v<.95?-3:-4;}}
  else {t.contracts=1; const m=(.55+1.45*g)*(1+q)*pace; // mean size of a completed contract
    // binomial-like 0..5
    const p=Math.min(.8,m/5); let s=0; for(let i=0;i<5;i++) if(r()<p) s++; t.prestige=s;}
  if(r()<(.03+.27*g)*(1+q)) t.obj=r()<.15?2:1;
  if(r()<.36-.18*g && (t.contracts||t.failures)){ t.assist=r(); const v=r(); t.gift=v<.42?0:v<.80?1:v<.95?2:3; }
  return t;
}
export function applyTurn(tot,a,t){ // t.assistSeat resolved; floors like the app: loss floored, then objectives
  tot[a]+=t.prestige; if(t.assistSeat>=0) tot[t.assistSeat]+=t.gift;
  if(tot[a]<0) tot[a]=0; tot[a]+=t.obj;
}
const resolve=(t,a,n)=>{t.assistSeat=t.assist<0?-1:(a+1+Math.min(n-2,Math.floor(t.assist*(n-1))))%n;return t;};
export const winnerOf=(tot,T,a)=>{let m=Math.max(...tot); if(m<T) return -1; if(tot[a]===m) return a; return tot.indexOf(m);};
const strongest=(tot,a)=>{let b=-1;tot.forEach((v,i)=>{if(i!==a&&(b<0||v>tot[b]))b=i;});return b;};
export const KINDS=['big_loss','gift_to_rival','loss_and_gift','choke','failed_in_reach','scored_but_gave'];
// plant spec -> turn, or null when this turn is not eligible
export function blunder(kind,tot,a,T,r,k){
  const v=strongest(tot,a), base={prestige:0,contracts:0,failures:0,obj:0,assistSeat:-1,gift:0};
  if(kind==='big_loss'){const s=r()<.6?3:4; return tot[a]>=s?{...base,prestige:-s,failures:1}:null;}
  if(kind==='gift_to_rival'){const s=r()<.5?2:3; return tot[v]+s<T?{...base,contracts:1,assistSeat:v,gift:s}:null;}
  if(kind==='loss_and_gift'){const s=r()<.5?1:2; return tot[a]>=s&&tot[v]+2<T?{...base,prestige:-s,failures:1,assistSeat:v,gift:2}:null;}
  // the two subtle kinds: no prestige is lost, so a plain 'biggest drop in prestige' rule has little to see
  if(kind==='failed_in_reach') return tot[a]>=T-3&&tot[a]<T&&tot[v]>=T-5?{...base,failures:1}:null;
  if(kind==='scored_but_gave') return tot[v]+3<T&&tot[v]+3>=T-4&&tot[a]+1<T?{...base,prestige:1,contracts:1,assistSeat:v,gift:3}:null;
  if(kind==='choke'){const s=r()<.7?1:2; return tot[a]>=T-3?{...base,prestige:-s,failures:1}:null;}
}
export function simulate(seed,plant){ // plant={kind,fromK}: planted on the chosen seat's first eligible turn from own turn fromK
  const h=rng(mix(seed,1)), n=h()<.45?3:4, T=TARGETS[Math.floor(h()*4)], pace=(T/15)**.55;
  const skill=Array.from({length:n},()=>(h()+h()+h()-1.5)*.3), seat=Math.floor(h()*n);
  const tot=Array(n).fill(0),k=Array(n).fill(0),turns=[],before=[]; let planted=null,w=-1,i=0;
  for(;i<n*30;i++){ const a=i%n; before.push(tot.slice());
    let t=resolve(drawTurn(rng(mix(seed,1000+i)),k[a],skill[a],pace),a,n);
    if(plant&&!planted&&a===seat&&k[a]>=plant.fromK){const b=blunder(plant.kind,tot,a,T,rng(mix(seed,5000+i)),k[a]); if(b){t=b;planted={i,seat,k:k[a],kind:plant.kind};}}
    applyTurn(tot,a,t);k[a]++;turns.push({a,...t}); w=winnerOf(tot,T,a); if(w>=0){i++;break;} }
  return {seed,n,T,pace,skill,seat,turns,before,tot,winner:w,planted,ownTurns:k};
}
export function toInput(g){ const id=i=>'p'+i;
  return {players:g.skill.map((_,i)=>({id:id(i),startOrder:i})),targetPrestige:g.T,winnerId:id(g.winner),endReason:'played_out',concessions:[],
   rounds:g.turns.map((t,i)=>({id:'r'+i,playerId:id(t.a),prestige:t.prestige,contracts:t.contracts,failures:t.failures,objectiveCount:t.obj,objectivePrestige:t.obj,
    assistRecipients:t.assistSeat>=0?{[id(t.assistSeat)]:1}:{},assistPrestigeRecipients:t.assistSeat>=0?{[id(t.assistSeat)]:t.gift}:{},createdAt:1.7e12+i*120000}))};
}
// Perfect forecaster for THIS simulator: Monte Carlo from the true state and true skills.
export function oracle(g,sims=500){ const steps=[]; const N=g.n;
  for(let i=0;i<=g.turns.length;i++){ const st=i<g.turns.length?g.before[i]:g.tot, c=Array(N).fill(0);
    if(i===g.turns.length){c[g.winner]=1;steps.push(c);break;}
    const r=rng(mix(g.seed^0x5bd1,9000+i));
    for(let s=0;s<sims;s++){const tot=st.slice();let j=i,w=-1; for(;j<i+N*40;j++){const a=j%N;applyTurn(tot,a,resolve(drawTurn(r,Math.floor(j/N),g.skill[a],g.pace),a,N)); w=winnerOf(tot,g.T,a); if(w>=0)break;} if(w>=0)c[w]++; else tot.forEach((_, x)=>c[x]+=1/N);}
    steps.push(c.map(x=>x/sims)); }
  return steps;
}
