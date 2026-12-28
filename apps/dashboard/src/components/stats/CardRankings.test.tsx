import {render,screen,within} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {describe,it,expect,vi} from "vitest";
import {CardRankings} from "./CardRankings";
const {refresh}=vi.hoisted(()=>({refresh:vi.fn()}));
vi.mock("next/navigation",()=>({useRouter:()=>({refresh})}));
describe("Card Rankings",()=>{
  it("keeps the explanation and enlargeable art visible and exposes the source of a grade",async()=>{
    const user=userEvent.setup();render(<CardRankings evidence={{global:{},yours:{}}}/>);
    await user.type(screen.getByRole("searchbox",{name:"Find a card"}),"Zek Zarag");
    const card=screen.getByRole("article",{name:"Zek Zarag"});
    expect(within(card).getByText(/Searching the draw pile/)).toBeInTheDocument();
    expect(within(card).getByRole("link",{name:"Enlarge Zek Zarag card art"})).toHaveAttribute("href",expect.stringMatching(/full\/crew\/w-b-zek-zarag.webp/));
    await user.click(within(card).getByText("Grade and play evidence"));
    expect(within(card).getByText(/matched human-play adjustment/)).toBeInTheDocument();
    expect(within(card).getByText(/simulated game/)).toBeInTheDocument();
    await user.click(screen.getByRole("button",{name:"Ship parts"}));
    await user.clear(screen.getByRole("searchbox",{name:"Find a card"}));
    await user.type(screen.getByRole("searchbox",{name:"Find a card"}),"Fission");
    expect(screen.getByRole("article",{name:"Fission"})).toBeInTheDocument();
    await user.click(screen.getByRole("button",{name:"Yours"}));expect(screen.getByText(/of 129 ship parts · Yours/)).toBeInTheDocument();
  });
});
