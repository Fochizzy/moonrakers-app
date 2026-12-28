import {fireEvent,render,screen,waitFor,within} from "@testing-library/react";
import {beforeEach,describe,expect,it,vi} from "vitest";
import {strategyData,type FlightReport,type FlightRow,type GraphTurn,type PayoffData} from "@moonrakers/analytics-contract";
import {StrategyCharts} from "../StrategyCharts";
import {GraphTurnList} from "./GraphTurnList";
import {PayoffChart} from "./PayoffChart";

const {rpc}=vi.hoisted(()=>({rpc:vi.fn()}));
vi.mock("@/lib/supabase/browser",()=>({createBrowserSupabaseClient:()=>({rpc})}));
vi.mock("next/navigation",()=>({useRouter:()=>({refresh:vi.fn(),replace:vi.fn()})}));

function row(section:string,name:string,n:number,values:FlightRow["values"],card:string|null=null,relatedCard:string|null=null,cardName:string|null=null):FlightRow {
  return {section,name,n,values,card,relatedCard,cardName};
}
function report(rows:FlightRow[]):FlightReport { return {games:1,complete:1,archived:0,verified:0,rows}; }
const sixOfSeven=row("net","Solo leader",7,[11/7,6/7,6/7,6,1,12/7,1/7],"c-graph",null,"Graph contract");
const turns:GraphTurn[]=Array.from({length:7},(_,i)=>({gameId:"game-1",playedAt:"2026-12-28T10:00:00Z",size:3,turn:i+1,card:"c-graph",name:"Graph contract",outcome:i?"success":"fail",note:"Solo leader",paid:i?2:0,lost:0,chartTurn:i+1}));
beforeEach(()=>{rpc.mockReset();rpc.mockResolvedValue({data:turns,error:null});});

describe("strategy insights",()=>{
  it("shows six of seven missions in one game as 85.7%, 6 of 7 attempts and 1 distinct game",async()=>{
    render(<StrategyCharts data={strategyData({yours:report([sixOfSeven]),global:report([])})} initialView="returns" initialScope="yours" size={3} gameId="game-1"/>);
    expect(screen.getByText("85.7% success · +1.57 net prestige")).toBeInTheDocument();
    expect(screen.getByText("6 of 7 attempts · 1 distinct game")).toBeInTheDocument();
    expect(await screen.findByText("85.7% · 6 of 7 attempts · 1 distinct game")).toBeInTheDocument();
    expect(rpc).toHaveBeenCalledWith("get_my_graph_turns",{p_size:3,p_key:"contract/c-graph/Solo leader",p_game:"game-1"});
    const link=screen.getAllByRole("link",{name:/Turn 1 · Graph contract/})[0]!;
    expect(link).toHaveAttribute("href","/app/game-coach?view=strategy&gameId=game-1&size=3&flightTurn=1&chartStep=1");
    fireEvent.click(screen.getByRole("button",{name:"Helper"}));
    expect(screen.getByText("No contracts have been flown in this role for this selection.")).toBeInTheDocument();
  });
  it("opens the turns behind a heatmap cell and keeps filters on related links",async()=>{
    render(<StrategyCharts data={strategyData({yours:report([]),global:report([row("strategyShortContract","shield",1,[2],"c-x"),row("strategyShortParty","2",4,[2,1])])})} initialView="shortfalls" size={4} initialScope="global"/>);
    await waitFor(()=>expect(rpc).toHaveBeenLastCalledWith("get_my_graph_turns",{p_size:4,p_key:"gap/2/shield",p_game:null}));
    fireEvent.click(screen.getByRole("button",{name:/3-player party, one Damage short/}));
    await waitFor(()=>expect(rpc).toHaveBeenLastCalledWith("get_my_graph_turns",{p_size:4,p_key:"gap/3/damage",p_game:null}));
    const related=within(screen.getByRole("navigation",{name:"Related reports"}));
    expect(related.getByRole("link",{name:"Card Rankings"})).toHaveAttribute("href","/card-rankings?size=4&scope=global");
    expect(related.getByRole("link",{name:"Combos"})).toHaveAttribute("href","/app/combos?view=steps&size=4&scope=global");
  });
  it("compares deck shares when an association is opened",()=>{
    render(<StrategyCharts data={strategyData({yours:report([]),global:report([row("advancedWins","Reactor +",14,[0.4,0.12,0.02,1,1,0,7,7,7,7]),row("missionLinks","2-player party / Reactor +",30,[-0.2,0.1,0.2,1,0.5,0.5,10,10,6,6])])})} initialView="associations"/>);
    const reactor=screen.getByRole("button",{name:/^Reactor \+\. Game wins \+0\.4, 14 player finishes · 7 distinct games\. Mission success −0\.2/});
    fireEvent.click(reactor);
    expect(screen.getByText("Winners · 12% of deck")).toBeInTheDocument();expect(screen.getByText("Failed missions · 20% of deck")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Players on the mission"),{target:{value:"1"}});
    expect(screen.getByRole("button",{name:/^Reactor \+.*Mission success No observations/})).toBeInTheDocument();
  });
  it("follows an Armory replacement to its own row",()=>{
    render(<StrategyCharts data={strategyData({yours:report([]),global:report([row("crewMarket","",4,[1,3,0.75,2,1,2,3,1,0.33,2,0.66,2],"w-b-ada-massa"),
      row("crewMarket","",1,[1,0,0,0,0,0,1,1,1,0,0,1],"w-b-sella-pelleon"),row("armoryRefills","x",2,[1,0,0,1,0,1,2],"w-b-ada-massa","w-b-sella-pelleon")])})} initialView="armory"/>);
    fireEvent.click(screen.getByRole("button",{name:/Bought 1 · Traded out 3 · Taken free 2 · 2 distinct games/}));
    expect(screen.getByText("1 · Claimed by the trader")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button",{name:/^Follow /}));
    expect(screen.getByText("This card has not been traded out.")).toBeInTheDocument();
  });
  it("widens a list from the selected game and recovers from an error",async()=>{
    rpc.mockResolvedValueOnce({data:null,error:{message:"down"}});
    render(<GraphTurnList graphKey="radar/hand" size={null} gameId="game-1"/>);
    fireEvent.click(await screen.findByRole("button",{name:"Retry matching turns"}));
    expect(await screen.findByText("85.7% · 6 of 7 attempts · 1 distinct game")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button",{name:"Show all my games"}));
    await waitFor(()=>expect(rpc).toHaveBeenLastCalledWith("get_my_graph_turns",{p_size:null,p_key:"radar/hand",p_game:null}));
  });
  it("keeps unused purchases and missing follow-up visible",()=>{
    const data:PayoffData={games:1,measured:0,rows:[{scope:"global",card:"w-b-sella-pelleon",stage:2,passive:false,values:[1,1,1,0,0,0,0,0,1,0,null,null]}]};
    render(<PayoffChart data={data} scope="global" cardId="w-b-sella-pelleon"/>);
    expect(screen.getByText("Late · 1 purchase · 1 distinct game")).toBeInTheDocument();
    expect(screen.getByText("0% · 0 of 1")).toBeInTheDocument();expect(screen.getAllByText("No follow-up")).toHaveLength(2);
    expect(screen.getByText("1 unused at game end")).toBeInTheDocument();expect(screen.getByText("Cards drawn were not recorded in these games.")).toBeInTheDocument();
  });
});
