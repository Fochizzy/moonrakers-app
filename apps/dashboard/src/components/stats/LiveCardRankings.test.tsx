import {render,screen,within} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {expect,it,vi} from "vitest";
import {simulationEvidence,type CardSimulations} from "@moonrakers/analytics-contract";
import {CardRankings} from "./CardRankings";
import {StrategyCharts} from "./StrategyCharts";

const router=vi.hoisted(()=>({refresh:vi.fn()}));
vi.mock("next/navigation",()=>({useRouter:()=>router}));
const live:CardSimulations={
  version:1,games:24,selfPlay:16,testing:8,updated:1_800_000_000_000,
  midgameOwners:{"w-b-bill-bendo":[7,7,3,1.5]},
  firstPurchases:{"p-b-daburu-mk1/0":[4,4,1,2]},
};

it("refreshes simulation evidence without a human sample and preserves the selected card",async()=>{
  const user=userEvent.setup();
  const view=render(<CardRankings evidence={null}/>);
  await user.type(screen.getByRole("searchbox",{name:"Find a card"}),"Bill Bendo");
  expect(screen.getByText(/57,000 simulated games included/)).toBeInTheDocument();
  await user.click(screen.getByRole("button",{name:"Refresh play data"}));
  expect(router.refresh).toHaveBeenCalled();
  view.rerender(<CardRankings evidence={null} live={live}/>);
  expect(screen.getByText(/57,024 simulated games.*16 self-play.*8 AI comparison/)).toBeInTheDocument();
  const card=within(screen.getByRole("article",{name:"Bill Bendo"}));
  expect(card.getByText(new RegExp((simulationEvidence("w-b-bill-bendo")!.games+7)+" simulated games"))).toBeInTheDocument();
});

it("keeps simulated buyers separate from paid buys as the chart refreshes",()=>{
  const view=render(<StrategyCharts data={null} initialCard="p-b-daburu-mk1"/>);
  view.rerender(<StrategyCharts data={null} initialCard="p-b-daburu-mk1" live={live}/>);
  const card=within(screen.getByRole("article",{name:/Daburu/}));
  expect(card.getByText((simulationEvidence("p-b-daburu-mk1","Early")!.holders+4)+" bot buyers")).toBeInTheDocument();
  expect(card.getAllByText("No buy sample")).toHaveLength(3);
  expect(screen.getByText(/57,024 simulated games/)).toBeInTheDocument();
});
