const assert = require("node:assert/strict");
require("./support/ts-require.cjs");

const { buildRelationshipGraphLayout } = require("../components/charts/relationshipGraph.utils.ts");
const { getPlayerChartColor } = require("../utils/colors.ts");
const players = [
  { id: "greg", name: "GregMTG", color: "sky" },
  { id: "corey", name: "Corey", color: "sky" },
  { id: "fochiz", name: "Fochiz", color: "#A855F7" },
];

const relationships = { greg: { corey: 2 }, fochiz: { greg: 1 } };
for (const mode of ["network", "flow"]) {
  const { nodes, edges } = buildRelationshipGraphLayout(players, relationships, 8, 4, mode);
  const { nodes: reordered } = buildRelationshipGraphLayout([...players].reverse(), relationships, 8, 4, mode);
  assert.equal(nodes.length, players.length);
  for (const node of nodes) {
    assert.equal(node.colorValue, getPlayerChartColor(node.id));
    assert.equal(reordered.find((row) => row.id === node.id)?.colorValue, node.colorValue);
  }
  for (const edge of edges) {
    assert.equal(edge.color, getPlayerChartColor(edge.fromId));
  }
}

console.log("relationship-graph-duplicate-color.test.cjs passed");
