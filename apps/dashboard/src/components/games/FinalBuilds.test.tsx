import {fireEvent,render,screen} from "@testing-library/react";
import {describe,expect,it} from "vitest";
import type {FinalBuilds as Data} from "@moonrakers/analytics-contract";
import {FinalBuilds} from "./FinalBuilds";

const data:Data={gameId:"g",you:0,nomad:true,seats:[
  {seat:0,name:"Ana",won:false,cards:{reactor:3,thruster:2,shield:2,damage1:2,miss:5},parts:[]},
  {seat:1,name:"Bo",won:true,cards:{reactor:4,thruster:3,shield:2,damage2:2,"w-b-sella-pelleon":1},parts:["p-no-the-seer"]}]};
describe("FinalBuilds",()=>{
  it("opens on the viewer's build and explains its balance, then shows another player's",()=>{
    render(<FinalBuilds data={data}/>);
    expect(screen.getByText("5 Misses with no use")).toBeTruthy();
    fireEvent.click(screen.getByRole("button",{name:/Bo/}));
    expect(screen.queryByText("5 Misses with no use")).toBeNull();
    expect(screen.getByText("The Seer")).toBeTruthy();
    expect(screen.getByText(/Soreila ship parts: The Seer/)).toBeTruthy();
  });
  it("says when a game recorded no cards, and when loading failed",()=>{
    const {rerender}=render(<FinalBuilds data={null}/>);
    expect(screen.getByText(/did not record/)).toBeTruthy();
    rerender(<FinalBuilds data={null} failed/>);
    expect(screen.getByText(/could not be loaded/)).toBeTruthy();
  });
});
