import { flightRowTitle, flightValue, type FlightRow, type FlightSection } from "./tableFlightStatistics.ts";
import { flightCardArt } from "./flightCardArt.ts";

export type FlightChartChoice = { id: string; label: string; columns: number[]; stacked?: boolean };
export type FlightChartOrder = "report" | "value" | "sample";
export type FlightChartBar = { label: string; text: string; value: number | null; left: number; width: number };
export type FlightChartItem = { row: FlightRow; title: string; key: string; art: string | null; bars: FlightChartBar[] };

const comparisons: Record<string, [string, number, number, boolean?]> = {
  crewMarket: ["Purchases and trade-outs", 0, 1, true],
  partMarket: ["Purchases and trade-outs", 0, 1, true],
  drawBalanceWins: ["Draw and action shares", 3, 4],
  drawBalanceMissions: ["Draw and action shares", 3, 4],
  winningMix: ["Wins and other finishes", 0, 1, true],
  missionMix: ["Successful and failed missions", 0, 1, true],
  deckOutcomes: ["Crew and advanced-action shares", 2, 4],
  missionOutcomes: ["Crew and advanced-action shares", 2, 4],
  partners: ["Helper and comparable helpers", 0, 1],
  hazards: ["First-roll and final hazards", 1, 2],
  cash: ["Earned and spent", 0, 1],
  reputation: ["Gained and spent", 0, 1],
};

export function flightChartChoices(section: FlightSection): FlightChartChoice[] {
  const options = section.columns.map((column, index) => ({
    id: String(index), label: column.label, columns: [index],
  }));
  const pair = section.columns[0]?.format === "correlation"
    ? ["Deck shares by outcome", 1, 2, false] as const
    : comparisons[section.id];
  if (!pair) return options;
  return [{ id: "compare", label: pair[0], columns: [pair[1], pair[2]], stacked: pair[3] }, ...options];
}

export const flightChartOrders: { key: FlightChartOrder; label: string }[] = [
  { key: "report", label: "Report order" }, { key: "value", label: "Largest magnitude" }, { key: "sample", label: "Most observations" },
];

export function buildFlightChart(section: FlightSection, rows: FlightRow[], choice: FlightChartChoice) {
  const format = section.columns[choice.columns[0]!]!.format;
  const signed = format === "correlation" || format === "signed" || format === "rating";
  const zero = signed ? 50 : 0;
  const numeric = (row: FlightRow, index: number) => {
    const value = row.values[index];
    return typeof value === "number" && Number.isFinite(value) ? value : null;
  };
  const magnitude = (values: number[]) => choice.stacked
    ? values.reduce((sum, value) => sum + value, 0)
    : Math.max(0, ...values.map(Math.abs));
  const observed = rows.reduce((max, row) => {
    const values = choice.columns.map(index => numeric(row, index)).filter(value => value !== null);
    return Math.max(max, magnitude(values));
  }, 0);
  const bound = format === "percent" || format === "correlation" ? 1 : observed || 1;
  const extent = (format === "percent" ? 100 : bound).toLocaleString("en-US", { maximumFractionDigits: 2 }) + (format === "percent" ? "%" : "");
  const items: FlightChartItem[] = rows.map((row, rowIndex) => {
    let offset = 0;
    const bars = choice.columns.map(index => {
      const column = section.columns[index]!;
      const value = numeric(row, index);
      const width = Math.min(1, Math.abs(value ?? 0) / bound) * (signed ? 50 : 100);
      const left = choice.stacked ? offset : value !== null && value < 0 ? zero - width : zero;
      if (choice.stacked) offset += width;
      return { label: column.label, text: flightValue(row, column, index), value, left, width };
    });
    return { row, title: flightRowTitle(row), art: flightCardArt(row), key: JSON.stringify([row.card, row.name, rowIndex]), bars };
  });
  return { items, zero, low: signed ? "−" + extent : "0", high: (signed ? "+" : "") + extent,
    legends: choice.columns.map(index => section.columns[index]!.label),
    rankedValue(item: FlightChartItem) {
      const values = item.bars.map(bar => bar.value).filter(value => value !== null);
      return values.length ? magnitude(values) : -1;
    },
  };
}

export function visibleFlightChartItems(chart: ReturnType<typeof buildFlightChart>, search: string, order: FlightChartOrder) {
  const query = search.trim().toLocaleLowerCase();
  const visible = chart.items.filter(item => item.title.toLocaleLowerCase().includes(query));
  if (order === "sample") visible.sort((a, b) => b.row.n - a.row.n);
  if (order === "value") visible.sort((a, b) => chart.rankedValue(b) - chart.rankedValue(a));
  return visible;
}

export function flightChartNote(section: FlightSection, choice: FlightChartChoice, items: FlightChartItem[]) {
  if (!items.length) return null;
  if (choice.id === "compare" && (section.id === "crewMarket" || section.id === "partMarket")) {
    if (items.some(item => item.row.cohort)) {
      return (["yours", "global"] as const).flatMap(scope => {
        const scoped = items.filter(item => item.row.cohort === scope);
        if (!scoped.length) return [];
        const bought = scoped.reduce((sum, item) => sum + (item.row.values[0] ?? 0), 0);
        const traded = scoped.reduce((sum, item) => sum + (item.row.values[1] ?? 0), 0);
        return (scope === "yours" ? "Yours" : "Global") + " · " + bought + " bought, " + traded + " traded out.";
      }).join(" ");
    }
    const bought = items.reduce((total, item) => total + (item.row.values[0] ?? 0), 0);
    const traded = items.reduce((total, item) => total + (item.row.values[1] ?? 0), 0);
    const decisions = bought + traded;
    if (!decisions) return "There were no buy or trade-out decisions for these cards.";
    const rate = (traded / decisions).toLocaleString("en-US", { style: "percent", maximumFractionDigits: 1 });
    return "Across these cards, " + bought.toLocaleString("en-US") + " bought and " + traded.toLocaleString("en-US") +
      " traded out. Trade-outs account for " + rate + " of those decisions.";
  }
  if (choice.id === "0" && section.columns[0]?.format === "rating") {
    const published = items.filter(item => item.bars[0]?.value != null).length;
    return published + " of " + items.length + " cards have a published rating. A card needs eight matched flights across three games.";
  }
  if (choice.id === "compare" && section.columns[0]?.format === "correlation") {
    return section.id === "missionLinks" || section.id.endsWith("Missions")
      ? "Compare how much of the party’s deck each row represents on successful and failed missions."
      : "Compare how much of the midgame deck each row represents for winners and other finishers.";
  }
  return null;
}
