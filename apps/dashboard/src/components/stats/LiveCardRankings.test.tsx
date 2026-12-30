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

const prior:CardSimulations={
  version:1,games:5992,selfPlay:1992,testing:4000,updated:1_800_000_000_000,
  midgameOwners:{"w-b-bill-bendo":[5000,4900,0,3000.5]},
  firstPurchases:{"p-b-cloaking-device/0":[1200,1200,1200,0]},
};
// The most recent eight games added no observations for these cards.
const changes:CardSimulations={...prior,games:6000,selfPlay:2000,updated:prior.updated+300_000,previous:prior};

it("keeps full-list ranks through search and distinguishes all testing from the latest batch",async()=>{
  const user=userEvent.setup();
  const view=render(<CardRankings evidence={null} live={changes}/>);
  await user.type(screen.getByRole("searchbox",{name:"Find a card"}),"Bill Bendo");
  const card=within(screen.getByRole("article",{name:"Bill Bendo"}));
  expect(card.getByText("#27")).toBeInTheDocument();
  const history=card.getByRole("slider",{name:"Rank history for Bill Bendo"});
  expect(card.getByText("#8 → #27")).toBeVisible();
  expect(history).toHaveAttribute("aria-valuetext",expect.stringContaining("63,000 games"));
  const drop=card.getByText("↓ 19");
  expect(drop).toHaveAccessibleName(/#8.*#27/);
  await user.click(card.getByText("Grade and play evidence"));
  expect(card.getByText(drop.title)).toBeVisible();
  await user.click(screen.getByRole("button",{name:"Latest batch"}));
  expect(card.getByText("– 0")).toBeInTheDocument();
  expect(card.getByText("#8 → #27")).toBeVisible();
  const filter=screen.getByRole("checkbox",{name:"Moved only"});
  await user.click(filter);
  expect(screen.getByText(/No cards matching these filters changed rank/)).toBeVisible();
  await user.click(screen.getByRole("button",{name:"Since testing began"}));
  expect(screen.getByText("↓ 19")).toBeInTheDocument();

  view.rerender(<CardRankings evidence={null}/>);
  expect(filter).toBeDisabled();
  expect(screen.queryByRole("slider")).not.toBeInTheDocument();
  expect(filter).not.toBeChecked();
  expect(screen.getByRole("article",{name:"Bill Bendo"})).toBeVisible();
  expect(screen.queryByText("– 0")).not.toBeInTheDocument();
});

it("shows a ship part's rise only at the stage with new purchase evidence",async()=>{
  const user=userEvent.setup();
  render(<CardRankings evidence={null} live={changes}/>);
  await user.click(screen.getByRole("button",{name:"Ship parts"}));
  await user.type(screen.getByRole("searchbox",{name:"Find a card"}),"Cloaking Device");
  const card=within(screen.getByRole("article",{name:"Cloaking Device"}));
  expect(card.getByText("– 0")).toBeInTheDocument();
  await user.selectOptions(screen.getByRole("combobox",{name:"Game stage"}),"Early");
  expect(card.getByText("↑ 3")).toHaveAccessibleName(/#11.*#8/);
  expect(card.getByText("#11 → #8")).toBeVisible();
  expect(card.getByRole("slider",{name:"Rank history for Cloaking Device"})).toHaveAttribute("aria-valuetext",expect.stringContaining("63,000 games"));
  await user.click(screen.getByRole("checkbox",{name:"Moved only"}));
  expect(card.getByText("#8")).toBeVisible();
});
