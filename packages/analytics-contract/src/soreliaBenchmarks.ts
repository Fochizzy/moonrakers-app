// Completed games from the table-nomad-prototypes-v1 simulation. Each table size had 1,250 games.
// Counts are ordered as games, unlocks, attempts, median, quartiles, prestige, later prestige, installed, bonus cards.
const results: Record<string, readonly [number,number,number,number,number,number,number,number,number,number]> = {
  "2": [1250, 608, 940, 7, 6, 9, 2987, 1827, 1105, 1105],
  "3": [1250, 893, 1797, 5, 4, 7, 4447, 2612, 1599, 1599],
  "4": [1250, 993, 2062, 4, 3, 6, 5626, 3611, 1963, 1963],
  "5": [1250, 1102, 2407, 4, 3, 5, 7199, 4965, 2470, 2470],
  "all": [5000, 3596, 7206, 5, 3, 7, 20259, 13015, 7137, 7137],
};

export function soreliaBenchmark(section: string, size: string | number | null) {
  const sample = results[String(size ?? "all").toLowerCase()];
  if (!sample || !["soreliaUnlocks","soreliaTiming","soreliaRewards"].includes(section)) return null;
  const [games, opened, attempts, median, q1, q3, prestige, later, parts, bonus] = sample;
  const fmt = (n: number) => n.toLocaleString("en-US");
  const rate = (n: number, d: number) => (n/d).toLocaleString("en-US",{style:"percent",maximumFractionDigits:1});
  const description = section === "soreliaUnlocks"
    ? fmt(opened)+" of "+fmt(games)+" games opened Sorelia ("+rate(opened,games)+"). "+fmt(attempts)+" Anomaly attempts succeeded "+rate(opened,attempts)+" of the time."
    : section === "soreliaTiming" ? "Median unlock in round "+median+". The middle half opened between rounds "+q1+" and "+q3+", across "+fmt(opened)+" unlocks."
    : fmt(prestige)+" prestige from Sorelia contracts, including "+fmt(later)+" after Anomaly Detected. Players installed "+fmt(parts)+" prototypes and took "+fmt(bonus)+" bonus cards.";
  return {title:"AI self-play · "+fmt(games)+" Nomad games",description};
}

export const soreliaTable = ["all","2","3","4","5"].map(size => {
  const [games,opened,attempts,median,q1,q3,prestige,later,parts,bonus] = results[size]!;
  return {size,games,opened,attempts,median,q1,q3,prestige,later,parts,bonus};
});
