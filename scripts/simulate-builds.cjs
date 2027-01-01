// Plays computer games with the Moonrakers Table engine and keeps every player's build halfway and at the end.
// node scripts/simulate-builds.cjs <Table checkout> <games.jsonl> [games] [workers]
// Then: node scripts/fit-build-grades.mjs <games.jsonl> packages/analytics-contract/src/buildBenchmarks.ts
const fs=require("node:fs"),path=require("node:path");
const {Worker,isMainThread,parentPort,workerData}=require("node:worker_threads");

function actionCards(player) {
  const deck={};
  for(const pile of ["draw","hand","discard","played"]) for(const card of player[pile] ?? [])
    if(card.kind!=="crew") deck[card.kind]=(deck[card.kind] ?? 0)+1;
  return deck;
}
function playGame(engine,bots,index,seed) {
  const seats=2+index%4,round=Math.floor(index/4),allowed=engine.expansionsFor(seats);
  const variant=Math.floor(round/2)%(allowed.length+2);
  let expansions=variant<allowed.length?[allowed[variant]]:variant===allowed.length?[]:allowed;
  // Half the games use Nomad, so builds for Soreila are well covered.
  if(round%2 && allowed.includes("nomad") && !expansions.includes("nomad")) expansions=["nomad",...expansions];
  const skill=round%3?"hard":"normal",players=Array.from({length:seats},(_,i)=>({name:"Seat "+(i+1),bot:skill}));
  let game=engine.newGame({players,deck:"printed",target:10,upgraded:Math.floor(round/2)%2===0,expansions,seed}),moves=0;
  const snapshots=[],snapshot=()=>({p:game.players.map(p=>({pr:p.prestige,d:actionCards(p),c:[...p.crewOwned],s:[...p.parts]}))});
  while(game.phase!=="over") {
    if(!snapshots[game.turn]) snapshots[game.turn]=snapshot();
    if(++moves>15000) throw Error("move limit");
    let moved=false;
    for(const seat of engine.toAct(game)) {
      const move=bots.choose(engine.view(game,seat),seat,skill,engine.legal(game,seat));
      if(!move) continue;
      game=engine.apply(game,seat,move);moved=true;break;
    }
    if(!moved) throw Error("unresolved move");
  }
  const turns=snapshots.length-1;
  return {i:index,n:seats,exp:expansions,skill,turns,w:game.winner,mid:snapshots[Math.max(1,Math.floor(turns/2))],end:snapshot()};
}
if(!isMainThread) {
  const {table,start,step,count}=workerData;
  const engine=require(path.join(table,"src/engine.js")),bots=require(path.join(table,"src/bots.js"));
  for(let i=start;i<count;i+=step) for(let attempt=0;attempt<4;attempt++) {
    try {parentPort.postMessage(JSON.stringify(playGame(engine,bots,i,"build-grades-v1-"+(i+count*attempt))));break;}
    catch(error) {if(attempt===3) throw error;}
  }
} else {
  const [tableArg,output,count="5000",workers="3"]=process.argv.slice(2);
  if(!tableArg || !output) throw Error("Provide the Table checkout and an output file.");
  const file=fs.createWriteStream(output),table=path.resolve(tableArg);
  for(let start=0;start<Number(workers);start++) {
    new Worker(__filename,{workerData:{table,start,step:Number(workers),count:Number(count)}})
      .on("message",line=>file.write(line+"\n")).on("error",error=>{console.error(error);process.exitCode=1;});
  }
}
