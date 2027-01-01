import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {placeCardPreview} from "../components/analytics/cardPreviewPlacement.ts";

const small=(left:number,top:number)=>({left,right:left+92,top,bottom:top+132});

test("the large card stays inside the window, keeps its shape and never covers the small one",()=>{
  for(const [width,height] of [[1440,900],[1024,700],[768,1000],[500,400]] as const)
    for(const ratio of [0.7,1,1.4])
      for(const anchor of [small(20,10),small(20,height-140),small(width-110,300),small(width/2,-60)]){
        const p=placeCardPreview(anchor,ratio,{width,height});
        assert.ok(p.left>=0 && p.left+p.width<=width && p.top>=0 && p.top+p.height<=height,JSON.stringify({width,height,ratio,anchor,p}));
        assert.ok(p.left>=anchor.right || p.left+p.width<=anchor.left);
        assert.ok(Math.abs(p.width/p.height-ratio)<1e-9 && p.height>92/ratio);
      }
});
test("both card types on Card Rankings open large on hover, and a press still opens the full picture",()=>{
  const page=readFileSync(new URL("../app/card-rankings.tsx",import.meta.url),"utf8");
  assert.match(page,/<CardHoverPreview art=\{row\.card\.art\}><Pressable[^]*?openURL\(row\.card\.art\)[^]*?<\/CardHoverPreview>/);
});
