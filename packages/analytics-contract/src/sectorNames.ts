// Earlier Table records used navigation-board labels for the same five sectors.
const aliasesBySector = {
  Komek: ["Kionk"],
  Henko: ["Venka", "Hull"],
  Ventus: [],
  Magnomi: ["Magnus"],
  Soreila: ["Sorelia", "Survella"],
};

const namesByLabel = new Map(Object.entries(aliasesBySector).flatMap(([name, aliases]) =>
  [name, ...aliases].map(label => [label.toLowerCase(), name] as const),
));

export function sectorName(place: string | null) {
  return place ? namesByLabel.get(place.trim().toLowerCase()) : undefined;
}

export function visitedSectorNames(rows: readonly { section: string; name: string; n: number }[]) {
  const visited = new Set(rows.filter(row => row.section === "sectors" && row.n > 0)
    .map(row => sectorName(row.name)));
  return Object.keys(aliasesBySector).filter(name => visited.has(name));
}
