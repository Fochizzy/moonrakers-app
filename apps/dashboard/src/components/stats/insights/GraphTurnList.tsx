"use client";

import {useEffect,useState} from "react";
import {getGraphTurns,graphTurnDetail,graphTurnParams,graphTurnSummary,graphTurnTitle,type GraphTurn} from "@moonrakers/analytics-contract";
import {createAnalyticsRpcClient} from "@/lib/data/rpcClient";
import {createBrowserSupabaseClient} from "@/lib/supabase/browser";
import styles from "./Insights.module.css";

const page=6;
type Result = {key:string;items:GraphTurn[]|null};
/** The signed-in player's own turns behind one chart value. A selected game stays selected until they widen the list. */
export function GraphTurnList({graphKey,size,gameId}:{graphKey:string;size:number|null;gameId?:string|null}) {
  const [wide,setWide]=useState(false),[limit,setLimit]=useState(page),[attempt,setAttempt]=useState(0),[result,setResult]=useState<Result|null>(null);
  const game=gameId && !wide ? gameId : null,key=[graphKey,size,game,attempt].join("|");
  useEffect(()=>{
    let current=true;
    getGraphTurns(createAnalyticsRpcClient(createBrowserSupabaseClient()),size,graphKey,game)
      .then(items=>{if(current) setResult({key,items});},()=>{if(current) setResult({key,items:null});});
    return ()=>{current=false;};
  },[key,graphKey,size,game]);
  const ready=result?.key===key,items=ready?result.items:null;
  return <section className={styles.turns} aria-label="Your matching turns"><h4>Your matching turns{gameId ? game ? " · This game" : " · All your games" : ""}</h4>
    <p role="status">{!ready ? "Loading your matching turns." : items ? graphTurnSummary(items) : "Your matching turns could not be loaded."}</p>
    {ready && !items && <button type="button" className="btn" onClick={()=>setAttempt(n=>n+1)}>Retry matching turns</button>}
    {!!items?.length && <ul>{items.slice(0,limit).map((item,i)=><li key={i}><a href={"/app/game-coach?"+new URLSearchParams(graphTurnParams(item,size))}>
      <strong>{graphTurnTitle(item)}</strong><span>{graphTurnDetail(item)}</span></a></li>)}</ul>}
    {(items?.length ?? 0)>limit && <button type="button" className="btn" onClick={()=>setLimit(n=>n+page)}>Show more turns</button>}
    {!!gameId && <button type="button" className="btn" onClick={()=>{setWide(!wide);setLimit(page);}}>{wide?"Show only this game":"Show all my games"}</button>}</section>;
}
