import {fireEvent,render,screen} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {expect,it,vi} from "vitest";
import {RankHistory} from "./RankHistory";

const start={rank:8,games:57000,updated:0};
const first={rank:4,games:57096,updated:Date.UTC(2026,11,30,8,45)};
const second={rank:6,games:57112,updated:first.updated+300_000};
const third={rank:7,games:57128,updated:second.updated+300_000};
const chart=(...series:typeof start[])=><RankHistory name="Bill Bendo" series={series}/>;

it("follows the latest result, keeps a selected game across refreshes and handles expired results",async()=>{
  const user=userEvent.setup();
  const view=render(chart(start,first));
  const slider=screen.getByRole("slider",{name:"Rank history for Bill Bendo"});
  const earlier=screen.getByRole("button",{name:"Earlier result for Bill Bendo"});
  const later=screen.getByRole("button",{name:"Later result for Bill Bendo"});
  expect(slider).toHaveAttribute("aria-valuenow","2");
  expect(later).toBeDisabled();
  view.rerender(chart(start,first,second));
  expect(slider).toHaveAttribute("aria-valuenow","3");
  expect(screen.getByText("#8 → #6")).toBeVisible();
  await user.click(earlier);
  expect(screen.getByText(/#4 .*08:45 UTC .*57,096 games/)).toBeVisible();
  view.rerender(chart(start,first,second,third));
  expect(slider).toHaveAttribute("aria-valuetext",expect.stringContaining("57,096 games"));
  await user.click(later);
  expect(slider).toHaveAttribute("aria-valuetext",expect.stringContaining("57,112 games"));
  view.rerender(chart(start,first,third));
  expect(slider).toHaveAttribute("aria-valuetext",expect.stringContaining("57,128 games"));
  expect(later).toBeDisabled();
});

it("supports keyboard navigation and selecting the nearest result on a scaled plot",async()=>{
  const user=userEvent.setup();
  render(chart(start,first,second));
  const slider=screen.getByRole("slider");
  slider.focus();
  await user.keyboard("{Home}");
  expect(screen.getByRole("button",{name:"Earlier result for Bill Bendo"})).toBeDisabled();
  expect(slider).toHaveAttribute("aria-valuetext",expect.stringContaining("57,000 games"));
  await user.keyboard("{ArrowRight}");
  expect(slider).toHaveAttribute("aria-valuenow","2");
  await user.keyboard("{End}");
  expect(slider).toHaveAttribute("aria-valuenow","3");
  vi.spyOn(slider,"getBoundingClientRect").mockReturnValue(new DOMRect(100,100,640,196));
  Object.assign(slider,{setPointerCapture:vi.fn(),hasPointerCapture:()=>true});
  fireEvent.pointerDown(slider,{button:0,pointerId:1,pointerType:"touch",clientX:100+2*172});
  expect(slider).toHaveAttribute("aria-valuenow","2");
  fireEvent.pointerMove(slider,{pointerId:1,pointerType:"touch",clientX:105});
  expect(slider).toHaveAttribute("aria-valuenow","1");
});
