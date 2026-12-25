// Dumb self-test engine: softmax of prestige. Not a candidate.
import {turnsOf,replay} from './calib.mjs';
export function analyzeGame(inp){const ids=inp.players.map(p=>p.id),t=turnsOf(inp),E=s=>({status:s,steps:[],turningPoints:{},gameTurningPoints:[],rivalAssists:[]});
 if(ids.length<2)return E('unsupported');if(!t.length)return E('no_turns');if(inp.rounds.every(r=>!r.prestige))return E('no_turn_prestige');
 const P=replay(inp),T=inp.targetPrestige??15,steps=P.map((v,j)=>{const w=ids.map(i=>Math.exp(v[i]*6/T)),z=w.reduce((a,b)=>a+b),fin=j===P.length-1&&!!inp.winnerId,c=Object.fromEntries(ids.map((i,k)=>[i,fin?+(i===inp.winnerId):w[k]/z]));return{step:j,turnId:j?t[j-1][0].id:null,actorId:j?t[j-1][0].playerId:null,prestige:v,chances:c,low:c,high:c,final:fin};});
 const d=t.map((x,j)=>({step:j+1,turnId:x[0].id,actorId:x[0].playerId,cost:Math.max(0,100*(steps[j].chances[x[0].playerId]-steps[j+1].chances[x[0].playerId])),kind:'x'})).sort((a,b)=>b.cost-a.cost);
 return{status:'ready',steps,turningPoints:Object.fromEntries(ids.map(i=>[i,d.filter(x=>x.actorId===i).slice(0,3)])),gameTurningPoints:d.slice(0,3),rivalAssists:[]};}
