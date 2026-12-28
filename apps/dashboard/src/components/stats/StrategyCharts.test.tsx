import {render,screen,within} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {describe,expect,it,vi} from "vitest";
import {strategyData,type FlightReport,type FlightRow} from "@moonrakers/analytics-contract";
import {StrategyCharts} from "./StrategyCharts";
vi.mock("next/navigation",()=>({useRouter:()=>({refresh:vi.fn()})}));
const report=(rows:FlightRow[]):FlightReport=>({games:1,complete:1,archived:0,verified:0,rows});
const row=(section:string,name:string,n:number,values:number[],card:string|null=null,cardName:string|null=null):FlightRow=>({section,name,n,values,card,cardName});
const data=strategyData({yours:report([]),global:report([
  row("strategyStageCoverage","0",1,[0]),row("strategyPaid","0",2,[0],"p-b-daburu-mk1"),
  row("strategyEngineGame","1/2",4,[1,2,1,1]),row("strategyEngineMission","1/2",2,[1,2,2,1]),
  row("strategyShortParty","2",4,[2,1]),row("strategyShortContract","shield",1,[2],"c-b-strike","Strike"),
])});
describe("strategy charts",()=>{
  it("opens an individual card and labels the purchase data on each stage",()=>{
    render(<StrategyCharts data={data} initialCard="p-b-daburu-mk1"/>);
    const card=screen.getByRole("article",{name:/Daburu/i});
    expect(within(card).getByText("2 paid buys")).toBeInTheDocument();
    expect(within(card).getByText("82 bot buyers")).toBeInTheDocument();
    expect(within(card).getAllByText("No buy sample")).toHaveLength(2);
  });
  it("switches outcomes and compares each selected cell with the other scope",async()=>{
    const user=userEvent.setup();render(<StrategyCharts data={data} initialView="engine"/>);
    expect(screen.getByText(/25% · 1 of 4 player finishes/)).toBeInTheDocument();
    await user.click(screen.getByRole("button",{name:"Mission success"}));
    expect(screen.getByText(/100% · 2 of 2 mission attempts/)).toBeInTheDocument();
    await user.click(screen.getByRole("button",{name:"Mission gaps"}));
    await user.click(screen.getByRole("button",{name:/2-player party, one Shield short/}));
    expect(screen.getByText("Strike")).toBeInTheDocument();
    await user.click(screen.getByRole("button",{name:"Yours"}));
    expect(screen.queryByText("Strike")).not.toBeInTheDocument();
    expect(screen.getByText("No measured failures at this party size.")).toBeInTheDocument();
    await user.click(screen.getByRole("button",{name:"Global"}));
    await user.click(screen.getByRole("button",{name:/2-player party, one Crew short/}));
    expect(screen.getByText(/0% · 0 of 4 measured failures/)).toBeInTheDocument();
    expect(screen.getByText("No contracts ended with this exact gap.")).toBeInTheDocument();
  });
});
