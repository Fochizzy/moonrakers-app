// Table release used for the published sample: Fochizzy/moonrakers-table@3ad6be9d3d3318ed82323a6f2b8571fa634d1403.
// node scripts/simulate-card-rankings.cjs <Table checkout> <output.ts> [games] [workers]
const fs=require("node:fs");
const path=require("node:path");
const {Worker,isMainThread,parentPort,workerData}=require("node:worker_threads");

function simulateGame(engine,bots,index,seed) {
  const seats=2+index%4,round=Math.floor(index/4);
  const allowed=engine.expansionsFor(seats);
  const variant=round%(allowed.length+2);
  const expansions=variant<allowed.length?[allowed[variant]]:variant===allowed.length?[]:allowed;
  const skill=["normal","hard","easy"][Math.floor(round/(allowed.length+2))%3];
  const players=Array.from({length:seats},(_,i)=>({name:"Seat "+(i+1),bot:skill}));
  let game=engine.newGame({players,deck:"printed",target:10,upgraded:round%2===0,expansions,seed});
  const snapshots=[],acquisitions=[],seen=new Set();
  let moves=0;
  while(game.phase!=="over") {
    if(!snapshots[game.turn]) snapshots[game.turn]=game.players.map(p=>({prestige:p.prestige,owns:new Set([...p.parts,...p.crewOwned])}));
    if(++moves>15000) throw Error("move limit");
    let moved=false;
    for(const seat of engine.toAct(game)) {
      const move=bots.choose(engine.view(game,seat),seat,skill,engine.legal(game,seat));
      if(!move) continue;
      if(move.type==="buy" && (move.kind==="crew" || move.kind==="part") && !seen.has(seat+"/"+move.id)
          && game.players.every(p=>p.prestige<game.target)) {
        seen.add(seat+"/"+move.id);
        const prestige=game.players[seat].prestige;
        const peers=game.players.flatMap((p,i)=>i!==seat && Math.abs(p.prestige-prestige)<=1 &&
          !p.parts.includes(move.id) && !p.crewOwned.includes(move.id)?[i]:[]);
        if(peers.length)acquisitions.push({turn:game.turn,id:move.id,seat,peers});
      }
      game=engine.apply(game,seat,move);
      moved=true;
      break;
    }
    if(!moved) throw Error("unresolved move");
  }
  if(!Number.isInteger(game.winner)) throw Error("no winner");
  const checkpoint=Math.max(1,Math.floor((snapshots.length-1)/2));
  const mid=snapshots[checkpoint];
  const results={};
  for(const id of new Set(mid.flatMap(p=>[...p.owns]))) {
    const counts=[0,0,0,0];
    mid.forEach((p,seat)=>{
      if(!p.owns.has(id))return;
      const peers=mid.map((other,i)=>({other,i})).filter(({other})=>!other.owns.has(id) && Math.abs(other.prestige-p.prestige)<=1);
      if(!peers.length)return;
      counts[0]++;
      counts[2]+=Number(game.winner===seat);
      counts[3]+=peers.filter(x=>x.i===game.winner).length/peers.length;
    });
    if(counts[0]) {counts[1]=1;results[id]=counts;}
  }
  const stages={};
  for(const purchase of acquisitions) {
    const stage=Math.min(2,Math.floor((purchase.turn-1)*3/(snapshots.length-1)));
    const key=purchase.id+"/"+stage;
    const row=stages[key]??(stages[key]=[0,1,0,0]);
    row[0]++;row[2]+=Number(game.winner===purchase.seat);
    row[3]+=purchase.peers.includes(game.winner)?1/purchase.peers.length:0;
  }
  return {results,stages,seats,moves};
}
function combine(target,rows){
  for(const [id,counts] of Object.entries(rows)) {
    const total=target[id]??(target[id]=[0,0,0,0]);
    counts.forEach((n,i)=>{total[i]+=n;});
  }
}
if(!isMainThread) {
  const {table,count,start,step}=workerData;
  const engine=require(path.join(table,"src/engine.js")),bots=require(path.join(table,"src/bots.js"));
  let moves=0,finished=0,skipped=0;
  const counts={},stageCounts={},sizes=[0,0,0,0];
  for(let i=start;i<count;i+=step) {
    let game;
    for(let attempt=0;attempt<5;attempt++) {
      try {game=simulateGame(engine,bots,i,"card-values-v1-"+(i+count*attempt));break;}
      catch(error){skipped++;if(attempt===4)throw error;}
    }
    combine(counts,game.results);combine(stageCounts,game.stages);sizes[game.seats-2]++;moves+=game.moves;
    if(++finished%25===0)parentPort.postMessage({progress:25});
  }
  parentPort.postMessage({counts,stageCounts,sizes,moves,finished,skipped,progress:finished%25});
} else {
  const [tableArg,output,countArg="2000",workersArg="4"]=process.argv.slice(2);
  if(!tableArg || !output)throw Error("Provide the Table checkout and an output TypeScript file.");
  const count=Number(countArg),workers=Number(workersArg);
  if(!Number.isInteger(count)||count<1||!Number.isInteger(workers)||workers<1||workers>16)throw Error("Invalid game or worker count.");
  const table=path.resolve(tableArg),totals={},stageTotals={},sizes=[0,0,0,0];
  let finished=0,skipped=0,moves=0,progress=0;
  const runs=Array.from({length:Math.min(workers,count)},(_,start)=>new Promise((resolve,reject)=>{
    const worker=new Worker(__filename,{workerData:{table,count,start,step:Math.min(workers,count)}});
    worker.on("error",reject);
    worker.on("message",msg=>{
      progress+=msg.progress;
      if(msg.progress && (progress%100===0 || progress===count))console.log("Completed "+progress+"/"+count+" games");
      if(!msg.counts)return;
      combine(totals,msg.counts);combine(stageTotals,msg.stageCounts);msg.sizes.forEach((n,i)=>{sizes[i]+=n;});
      finished+=msg.finished;skipped+=msg.skipped;moves+=msg.moves;
    });
    worker.on("exit",code=>code?reject(Error("Worker exited "+code)):resolve());
  }));
  Promise.all(runs).then(()=>{
    if(finished!==count)throw Error("Incomplete simulation");
    const records=Object.keys(totals).sort().map(id=>"  "+JSON.stringify(id)+": ["+totals[id].map(n=>Number(n.toFixed(7))).join(", ")+"],");
    const stages=Object.keys(stageTotals).sort().map(key=>"  "+JSON.stringify(key)+": ["+stageTotals[key].map(n=>Number(n.toFixed(7))).join(", ")+"],");
    const outputText=["// Generated by scripts/simulate-card-rankings.cjs using the Moonrakers Table engine.",
      "export const simulatedGames = "+finished+";","export const simulatedTableSizes = "+JSON.stringify(sizes)+" as const;",
      "// Matched owners, independent games, owner wins, and the sum of the same-table peer win rates.",
      "export const simulatedCardResults: Record<string, [number,number,number,number]> = {",...records,"};",
      "// First paid purchases by card and third of the game (0/1/2), matched at the time of purchase.",
      "export const simulatedPurchaseStages: Record<string,[number,number,number,number]> = {",...stages,"};",""].join("\n");
    fs.writeFileSync(output,outputText);
    console.log(JSON.stringify({finished,skipped,moves,sizes,cardsWithMatches:records.length}));
  }).catch(error=>{console.error(error);process.exitCode=1;});
}
