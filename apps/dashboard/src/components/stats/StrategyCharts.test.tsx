import {render,screen,within} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {describe,expect,it,vi} from "vitest";
import {shareBands,simulationEvidence,strategyData,type FlightReport,type FlightRow} from "@moonrakers/analytics-contract";
import {StrategyCharts} from "./StrategyCharts";
const router=vi.hoisted(()=>({refresh:vi.fn(),replace:vi.fn()}));
vi.mock("next/navigation",()=>({useRouter:()=>router}));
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
    expect(within(card).getByText(simulationEvidence("p-b-daburu-mk1","Early")!.holders+" bot buyers")).toBeInTheDocument();
    expect(within(card).getAllByText("No buy sample")).toHaveLength(2);
  });
  it("opens the coach's exact party mix and keeps the table size on the way back",async()=>{
    const user=userEvent.setup();
    render(<StrategyCharts data={data} initialView="engine" initialOutcome="mission" initialScope="yours" initialCell="1/2" size={3}/>);
    expect(screen.getByRole("button",{name:"Mission success"})).toHaveAttribute("aria-pressed","true");
    expect(screen.getByRole("button",{name:"Yours"})).toHaveAttribute("aria-pressed","true");
    expect(screen.getByRole("button",{name:new RegExp(shareBands[1]+" action crew, "+shareBands[2]+" draw crew")})).toHaveAttribute("aria-pressed","true");
    expect(screen.getByRole("link",{name:"Game Coach"})).toHaveAttribute("href","/app/game-coach?view=strategy&size=3");
    const size=screen.getByRole("combobox",{name:"Players at the table"});
    expect(size).toHaveValue("3");
    await user.selectOptions(size,"4");
    expect(router.replace).toHaveBeenCalledWith(expect.stringMatching(/[?&]size=4(?:&|$)/),{scroll:false});
  });
  it("switches from mission rates to distinct games without losing the cell or its denominator",async()=>{
    const user=userEvent.setup();
    const history=strategyData({yours:report([row("strategyEngineMission","1/2",2,[1,2,2,1])]),
      global:report([row("strategyEngineMission","1/2",20,[1,2,20,8])])});
    render(<StrategyCharts data={history} initialView="engine" initialOutcome="mission" initialCell="1/2"/>);
    const cell=()=>screen.getByRole("button",{name:new RegExp(shareBands[1]+" action crew, "+shareBands[2]+" draw crew")});
    expect(within(cell()).getByText("100%")).toBeInTheDocument();
    expect(within(cell()).getByText("8 games")).toBeInTheDocument();
    await user.click(screen.getByRole("button",{name:"Number of games"}));
    expect(cell()).toHaveTextContent(/^8$/);expect(cell()).toHaveAttribute("aria-pressed","true");
    expect(screen.getByText(/20 of 20 mission attempts/)).toBeInTheDocument();
    await user.click(screen.getByRole("button",{name:"Yours"}));
    expect(cell()).toHaveTextContent(/^1$/);
    expect(screen.getByRole("button",{name:"0% action crew, 0% draw crew, 0 games, No sample"})).toHaveTextContent(/^0$/);
    await user.click(screen.getByRole("button",{name:"Success rate"}));
    expect(within(cell()).getByText("1 game")).toBeInTheDocument();
  });
  it("opens a count link and distinguishes unavailable data from no recorded games",()=>{
    render(<StrategyCharts data={null} initialView="engine" initialOutcome="mission" initialMeasure="games"/>);
    expect(screen.getByRole("button",{name:"Number of games"})).toHaveAttribute("aria-pressed","true");
    expect(screen.getByRole("button",{name:"0% action crew, 0% draw crew, No sample"})).toHaveTextContent("–");
  });
  it("marks only the stage of the purchase being reviewed",async()=>{
    const user=userEvent.setup();
    render(<StrategyCharts data={data} initialCard="p-b-daburu-mk1" initialStage="Middle"/>);
    const marked=screen.getByText("Reviewed purchase").parentElement!;
    expect(within(marked).getByText("Middle")).toBeInTheDocument();
    await user.click(screen.getByRole("button",{name:"Crew"}));
    expect(screen.queryByText("Reviewed purchase")).not.toBeInTheDocument();
  });
  it("opens a specific party and requirement from the coach",()=>{
    render(<StrategyCharts data={data} initialView="shortfalls" initialCell="2/shield"/>);
    expect(screen.getByRole("button",{name:/2-player party, one Shield short/})).toHaveAttribute("aria-pressed","true");
    expect(screen.getByText("Strike")).toBeInTheDocument();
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
