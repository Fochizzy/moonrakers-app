import {render, screen, within} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {describe, expect, it} from "vitest";
import {flightSections, type FlightRow} from "@moonrakers/analytics-contract";
import {FlightDecisionRadar} from "../charts/renderers/FlightDecisionRadar";
import {DecisionReport} from "./DecisionReport";

describe("game review evidence", () => {
  it("shows both Armory pictures and the player's recorded turn", async () => {
    const base:FlightRow={section:"armoryRefills",card:"p-b-the-clone-bay",cardName:"The Clone Bay",relatedCard:"p-b-flash",
      name:"Revealed Flash",n:1,values:[0,1,0,0,0,1,1]};
    const section=flightSections.find(s=>s.id===base.section)!;
    const yours:FlightRow={...base,cohort:"yours",turns:[{gameId:"test-game",turn:8,chartTurn:5,card:base.card,note:"Another player bought Flash."}]};
    const user=userEvent.setup();
    render(<DecisionReport rows={[yours,{...base,cohort:"global"}]} section={section} comparing/>);
    expect(screen.getByRole("img",{name:"The Clone Bay"})).toBeInTheDocument();
    expect(screen.getByRole("img",{name:"Revealed Flash"})).toBeInTheDocument();
    await user.click(screen.getByText("Figures and recorded turns"));
    const table=screen.getByRole("table");
    expect(within(table).getByRole("columnheader",{name:"Yours"})).toBeInTheDocument();
    expect(within(table).getByRole("columnheader",{name:"Global"})).toBeInTheDocument();
    expect(screen.getByRole("link",{name:"View this turn"})).toHaveAttribute("href","/app/game-coach?gameId=test-game&flightTurn=8&stat=armoryRefills&chartStep=5");
  });
  it("overlays only measured spokes and can hide the game while keeping both histories",async()=>{
    const user=userEvent.setup(),id="reviewed-game";
    const game={selectedId:id,games:[{id,size:3,playedAt:"2026-12-28T13:00:00Z"}],samples:{hand:[0,2,1] as [number,number,number]}};
    const {container}=render(<FlightDecisionRadar size={3} data={{yours:{hand:[1,4,2]},global:{drawn:[3,4,2]}}} game={game}/>);
    expect(screen.getByRole("combobox",{name:"Game to overlay"})).toHaveValue(id);
    expect(container.querySelectorAll('[data-layer="game"] polygon')).toHaveLength(1);
    expect(screen.getByRole("button",{name:/Hand-limited stops Yours 25% Global No sample This game 0%/})).toBeInTheDocument();
    expect(screen.getByText(/0 of 2 stops/)).toBeInTheDocument();
    await user.click(screen.getByRole("button",{name:/Drawn cards played/}));
    expect(screen.getByRole("button",{name:/Drawn cards played Yours No sample Global 75% This game No sample/})).toBeInTheDocument();
    await user.click(screen.getByRole("checkbox",{name:"Show this game"}));
    expect(container.querySelector('[data-layer="game"]')).toBeNull();
    expect(screen.getByRole("button",{name:"Drawn cards played Yours No sample Global 75%"})).toBeInTheDocument();
    expect(screen.getByRole("link",{name:"Review this game"})).toHaveAttribute("href","/app/game-coach?view=strategy&gameId="+id+"&size=3");
  });
  it("distinguishes 0%, an absent personal sample and the selected spoke's denominator", async () => {
    const user=userEvent.setup();
    render(<FlightDecisionRadar size={3} data={{yours:{hand:[0,2,1]},global:{hand:[1,4,2],drawn:[1,2,1]}}}/>);
    expect(screen.getByRole("button",{name:/Hand-limited stops Yours 0% Global 25%/})).toHaveAttribute("aria-pressed","true");
    expect(screen.getByText(/0 of 2 stops/)).toBeInTheDocument();
    const drawn=screen.getByRole("button",{name:/Drawn cards played Yours No sample Global 50%/});
    await user.click(drawn);
    expect(drawn).toHaveAttribute("aria-pressed","true");
    expect(screen.getByText(/1 of 2 draws/)).toBeInTheDocument();
    expect(screen.getByRole("link",{name:"Open supporting report"})).toHaveAttribute("href","/flight-statistics?stat=cardEffects&size=3");
  });
});
