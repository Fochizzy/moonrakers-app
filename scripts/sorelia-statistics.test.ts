import test from "node:test";
import assert from "node:assert/strict";
import {soreliaBenchmark,soreliaTable} from "../packages/analytics-contract/src/soreliaBenchmarks.ts";
import {flightSections,comparisonMethod} from "../packages/analytics-contract/src/tableFlightStatistics.ts";
test("Sorelia benchmarks use the selected Nomad sample and reconcile across table sizes",()=>{
  const [all,...sizes]=soreliaTable;
  assert.ok(all);
  for (const metric of ["games","opened","attempts","prestige","later","parts","bonus"] as const)
    assert.equal(all[metric],sizes.reduce((n,s)=>n+s[metric],0));
  assert.equal(all.games,5000);
  assert.match(soreliaBenchmark("soreliaUnlocks",2)!.description,/608 of 1,250/);
  assert.match(soreliaBenchmark("soreliaTiming","All")!.description,/round 5/);
  assert.equal(soreliaBenchmark("crew",null),null);
  assert.equal(soreliaBenchmark("soreliaRewards","6"),null);
  for(const section of flightSections.filter(s=>s.id.startsWith("sorelia"))) {
    assert.equal(section.group,"Expansions");
    assert.match(comparisonMethod(section),/where you played/);
  }
});
