import type { FlightRow } from "./tableFlightStatistics.ts";

// Image IDs from Fochizzy/moonrakers-table at 3cbdea894ceb9680b1656c55231de831b06d7a3e.
// The dashboard release prepares both image sizes from the published Table artwork.
const source = "https://www.moonrakersapp.org/card-art/full";
export const cardIdsByFolder: Record<string, string[]> = {
  crew: [
    "w-b-ada-massa", "w-b-at-0k", "w-b-b3-ar", "w-b-bill-bendo", "w-b-crusse-parke",
    "w-b-dana-powalki", "w-b-kal-damar", "w-b-kary-powalk", "w-b-lee-van-cribb", "w-b-lila-al-bindar",
    "w-b-meg-gallak", "w-b-moro-mada", "w-b-myla-dystra", "w-b-nella-van-daval", "w-b-redacted",
    "w-b-ryan-rogal", "w-b-ryle-al-wren", "w-b-sella-pelleon", "w-b-tantin-al-vale", "w-b-zek-zarag",
    "w-bt-ark-tii", "w-bt-detra-lar", "w-bt-finneal-lee", "w-bt-gadra-ga", "w-bt-kinta-lar",
    "w-bt-kyas-iv", "w-bt-linus-farno", "w-bt-lynna-tragel", "w-bt-taygar-tak", "w-bt-the-warden",
    "w-dm-dr-umbrage", "w-dm-haz3", "w-dm-imdar-shade", "w-dm-vanta-sae", "w-dm-vila-noir",
    "w-fe-col-dervok", "w-fe-karma-kesa", "w-fe-metaxis", "w-fe-strada-rysh", "w-fe-zardon-the-enforcer",
    "w-ov-anka-kramer", "w-ov-armitage", "w-ov-dae-arum", "w-ov-domi", "w-ov-ft-1000",
    "w-ov-grinar-flok", "w-ov-ha-kun", "w-ov-io-l1-on", "w-ov-io-mg21", "w-ov-io-mirage",
    "w-ov-io-mk8", "w-ov-io-wraith-3000", "w-ov-ivan-guyril", "w-ov-kin-tobor", "w-ov-kurt-bilar",
    "w-ov-letyba", "w-ov-lyntoba-ga", "w-ov-miska-rose", "w-ov-oleg-ali", "w-ov-pat-nungar",
    "w-sh-baz", "w-sh-jes-ofra", "w-sh-lok-tekt", "w-sh-rez-vondu", "w-sh-sol-forst",
    "w-st-agamar", "w-st-amper", "w-st-aponi", "w-st-avari", "w-st-belan",
    "w-st-cranio-i", "w-st-dibla", "w-st-estus-vii", "w-st-hadria", "w-st-ikaar",
    "w-st-isabel", "w-st-klar", "w-st-morsov-iii", "w-st-naka", "w-st-namari",
    "w-st-nox-vi", "w-st-pentha", "w-st-prophet", "w-st-remus-x", "w-st-saghari",
    "w-st-salatar", "w-st-steward", "w-st-thegor", "w-st-yarcon",
  ],
  parts: [
    "p-b-absorption-k2", "p-b-accelerator-mk3", "p-b-barrier-a3", "p-b-cloaking-device", "p-b-daburu-mk1",
    "p-b-dark-matter-mk3", "p-b-defender-5000", "p-b-duo-1000", "p-b-emulator-mk2", "p-b-escape-jets-e1",
    "p-b-flash", "p-b-jump-jets-e2", "p-b-mg-charge-core", "p-b-mg-phase-core", "p-b-mg-support-core",
    "p-b-mg-warp", "p-b-mg1-kinetic", "p-b-mg1-rail-gun", "p-b-mg2-laser-turrets", "p-b-mg2-quad-laser",
    "p-b-multi-stage-m1", "p-b-predator-mk1", "p-b-projector-s2", "p-b-pulsor-mk1", "p-b-replicator-mk1",
    "p-b-sapphire-mk2", "p-b-swarm-mk1", "p-b-symbiote-9000", "p-b-the-clone-bay", "p-b-the-dauntless",
    "p-b-the-gatling-laser", "p-b-the-leech", "p-b-the-pursuer", "p-b-the-quantum-driver", "p-b-titan-3000",
    "p-b-twin-jets-e4", "p-b-vector-jets-e3", "p-bt-artifact-205-a", "p-bt-artifact-205-b", "p-bt-comms-array-c5",
    "p-bt-envoy-shuttle", "p-bt-flak-mine", "p-bt-lr-targeting-core", "p-bt-proto-warning-system", "p-bt-pulse-exchange",
    "p-bt-pulse-recycler", "p-bt-radar-repeater", "p-dm-bulwark-5040", "p-dm-fragmentor-mk3", "p-dm-injector-t9",
    "p-dm-lr-42-auto", "p-dm-photon-cannon", "p-dm-pod-coils", "p-dm-prism-canister", "p-dm-security-buffer",
    "p-dm-the-lattice", "p-dm-the-transponder", "p-fe-doom", "p-fe-fission", "p-fe-ghost",
    "p-fe-siphon", "p-fe-sos", "p-in-mg-impact-warheads", "p-in-octingency-8050", "p-in-tertiary-drive-mk1",
    "p-in-the-hexahedron", "p-in-trajectory-array-k4", "p-ov-aclimator-6050", "p-ov-augmentor-2050", "p-ov-catalyzer-mk2",
    "p-ov-contributor-mk2", "p-ov-devotion-3050", "p-ov-inverter-mk2", "p-ov-io-buffer-2050", "p-ov-io-cache-3050",
    "p-ov-io-exhaust-e1", "p-ov-io-gen-mk1", "p-ov-io-hotshot-1050", "p-ov-io-hub-mk2", "p-ov-io-pivot-h2",
    "p-ov-io-spark-mk1", "p-ov-io-surge-e2", "p-ov-magnetite-m1", "p-ov-mg-io-charge", "p-ov-mg-io-core",
    "p-ov-mg-io-overkill", "p-ov-mg-overcharger", "p-ov-mg-raid", "p-ov-mg-reformer", "p-ov-mg-tractor-beam",
    "p-ov-mg-upgrade-core", "p-ov-modulator-t3", "p-ov-phase-drive-mk3", "p-ov-precari-4050", "p-ov-staged-burst-e3",
    "p-ov-tesselator-mk1", "p-ov-the-arbiter", "p-ov-the-eternal", "p-ov-the-mill", "p-ov-the-reclaimer",
    "p-ov-the-tributor", "p-ov-thrust-tuner-e2", "p-ov-twin-probe-e2", "p-ov-underwriter-1050", "p-sh-em-tr4",
    "p-sh-flare-shard", "p-sh-hypershift", "p-sh-refractor", "p-sh-shard-spear", "p-st-blast-converter",
    "p-st-crank-lattice", "p-st-drivetrain-f1", "p-st-ignition-canister", "p-st-pandorum-box", "p-st-panic-drones",
    "p-st-spark-root", "p-st-stf-proto-field", "p-st-the-clutch", "p-st-the-oracle",
  ],
  sorelia: [
    "c-no-anomaly-detected", "p-no-the-automaton", "p-no-the-conductor", "p-no-the-decoder", "p-no-the-icarus",
    "p-no-the-initiator", "p-no-the-intrepid", "p-no-the-providence", "p-no-the-resolute", "p-no-the-seer",
    "p-no-the-spectre",
  ],
  contracts: [
    "c-b-abandoned-vessel", "c-b-admiral-s-flagship", "c-b-ancient-ruins", "c-b-assault-on-vilonia", "c-b-asteroid-field",
    "c-b-black-hole", "c-b-blockade-run", "c-b-bomber-screen", "c-b-bounty-hunters", "c-b-claim-bounty",
    "c-b-core-world-ace", "c-b-cryogenic-pods", "c-b-derelict-planet", "c-b-distress-beacon", "c-b-elite-squadron",
    "c-b-emergency-meds", "c-b-envoy-in-distress", "c-b-escape-pods", "c-b-escort-duty", "c-b-fuel-shortage",
    "c-b-icarus-run", "c-b-kill-slavers", "c-b-martial-law", "c-b-munitions-stockpile", "c-b-negotiation-insurance",
    "c-b-nova-bloom", "c-b-pirate-treasure", "c-b-prison-moon", "c-b-probe-recovery", "c-b-proof-of-life",
    "c-b-reactor-failure", "c-b-refugee-crisis", "c-b-resistance-leader", "c-b-rival-pirate-gang", "c-b-royal-cargo",
    "c-b-scout-cruiser", "c-b-space-anomaly", "c-b-stim-run", "c-b-supernova-escape", "c-b-transport-rescue",
    "c-bt-emergency-council", "c-bt-infiltration-plan", "c-bt-minil-horde", "c-bt-mythic-monstrosity", "c-bt-precious-cargo",
    "c-bt-solar-flares", "c-bt-solar-shield", "c-bt-starfall-anomaly", "c-bt-the-veil", "c-bt-traders-peril",
    "c-fe-boarding-action", "c-fe-decoy-target", "c-fe-first-contact", "c-fe-focused-fire", "c-fe-gauntlet-run",
    "c-in-helix-guardian", "c-in-rift-watcher", "c-no-aggressive-negotiation", "c-no-avoid-entrapment", "c-no-border-skirmish",
    "c-no-bounty-drones", "c-no-broadside-cover", "c-no-dignitary-escort", "c-no-emergency-orders", "c-no-fatal-extraction",
    "c-no-feint-attack", "c-no-hostile-arbitration", "c-no-moon-defense", "c-no-nova-scout", "c-no-orbital-loop",
    "c-no-path-to-absolution", "c-no-patrol-survey", "c-no-readiness-drills", "c-no-sector-infiltration", "c-no-sector-scan",
    "c-no-supply-raid", "c-no-the-academy", "c-ov-battle-simulation", "c-ov-brawlers-cup", "c-ov-concealed-core",
    "c-ov-concealed-parcel", "c-ov-cryptic-shadow", "c-ov-energy-transfer", "c-ov-guerilla-ambush", "c-ov-last-ship-standing",
    "c-ov-nameless-ruins", "c-ov-nebula-sprint", "c-ov-payload-delivery", "c-ov-protect-the-target", "c-ov-readiness-inspection",
    "c-ov-the-alpha-nebula", "c-ov-the-beta-nebula", "c-ov-the-omega-nebula", "c-ov-uncharted-nebula", "c-ov-undisclosed-refuge",
    "c-ov-war-games", "c-ov-weapons-testing", "c-sh-decoy-convoy", "c-sh-deep-space-scan", "c-sh-hostage-extraction",
    "c-sh-hunt-the-hunter", "c-sh-illegal-munitions", "c-st-angel-s-belt", "c-st-celestial-probe", "c-st-celestial-sprint",
    "c-st-defense-of-sorelia", "c-st-destructive-expedition", "c-st-divine-sprint", "c-st-energy-pilgrimage", "c-st-henko-energy-transfer",
    "c-st-hostile-intent", "c-st-impending-impact", "c-st-irradiated-flatlands", "c-st-kaos-station", "c-st-komek-contacts",
    "c-st-left-behind", "c-st-leppik-station", "c-st-mandival-moon", "c-st-protection-of-ermis", "c-st-protection-of-ventus",
    "c-st-queen-s-port", "c-st-reiner-station", "c-st-requisite-offering", "c-st-sartok-belt", "c-st-silver-station",
    "c-st-taakeesh-moon", "c-st-the-forked-dome", "c-st-the-great-sweep", "c-st-the-lone-conflict", "c-st-the-verdant-region",
    "c-st-treacherous-pursuit", "c-st-utopian-alliance", "c-st-vekyra-moon", "c-st-venture-to-kalia-i", "c-st-venture-to-magnomi",
  ],
  objectives: [
    "o-b-ace", "o-b-barrage", "o-b-chain-reaction", "o-b-daredevil", "o-b-efficiency",
    "o-b-fire-support", "o-b-generalist", "o-b-gun-for-hire", "o-b-megaton", "o-b-money-bags",
    "o-b-natural-leader", "o-b-over-9000", "o-b-quick-run", "o-b-quick-strike", "o-b-saboteur",
    "o-b-santa-maria", "o-b-shield-wall", "o-b-specialist", "o-b-speed-demon", "o-b-tank",
    "o-b-tinker", "o-b-utopia", "o-b-you-re-my-hero", "o-bt-alliance", "o-bt-backup",
    "o-bt-brute", "o-bt-call-in-favors", "o-bt-for-hire", "o-bt-freeloader", "o-bt-hoarder",
    "o-bt-invest", "o-bt-manifold", "o-bt-responsive", "o-no-advantageous", "o-no-clandestine",
    "o-no-harmony", "o-no-opulence", "o-ov-arsenal", "o-ov-io-adopter", "o-ov-io-hoard",
    "o-ov-io-power", "o-ov-junker", "o-ov-parasite", "o-ov-tactical", "o-ov-technologic",
    "o-ov-untouchable", "o-ov-weird-flex", "o-st-benefactor", "o-st-blessing", "o-st-glare-of-space",
    "o-st-ms-fortune", "o-st-royale",
  ],
  events: [
    "e-after-market", "e-border-raids", "e-bravado-mandate", "e-champion-sponsor", "e-communal-rings",
    "e-council-decree", "e-council-election", "e-debris-recovery", "e-defense-force", "e-dextral-gala",
    "e-flak-mandate", "e-grand-rally", "e-lidar-control", "e-market-influx", "e-merchant-s-panel",
    "e-nebulae-storm", "e-nitro-boost", "e-overcharge", "e-overclock", "e-overstock",
    "e-passing-traders", "e-plasma-reserves", "e-prison-break", "e-prophet-s-comet", "e-ritual-lavation",
    "e-salvage-bot", "e-scorched-earth", "e-scrap-auction", "e-shifted-devotion", "e-side-hustle",
    "e-sinistral-gala", "e-special-training", "e-system-cycle", "e-time-dilation", "e-touring-merchant",
  ],
  actions: [
    "damage1", "damage2", "damage3", "damagePlus", "darkMatter",
    "miss", "reactor", "reactorPlus", "reactorX", "shield",
    "shieldPlus", "shieldX", "thruster", "thrusterPlus", "thrusterX",
  ],
};

const exact = new Map<string, string>();
const legacy = new Map<string, string | null>();
for (const [folder, ids] of Object.entries(cardIdsByFolder)) {
  for (const id of ids) {
    const url = source + "/" + folder + "/" + id + ".webp";
    exact.set(id, url);
    const alias = id.replace(/^([wpco])-([a-z]{1,2})-/, "$1-");
    if (alias !== id) legacy.set(alias, legacy.has(alias) ? null : url);
  }
}

const advancedLabels: Record<string, string> = {
  "Reactor +": "reactorPlus", "Reactor x": "reactorX", "Thruster +": "thrusterPlus",
  "Thruster x": "thrusterX", "Shield +": "shieldPlus", "Shield x": "shieldX", "Damage +": "damagePlus",
};

export function flightCardThumbnail(art: string) {
  return art.replace("/card-art/full/", "/card-art/thumb/");
}

export function flightCardArtForId(id: string): string | null {
  return exact.get(id) ?? legacy.get(id) ?? null;
}

export function flightCardArt(row: Pick<FlightRow, "section" | "card" | "name">): string | null {
  if (row.card) return flightCardArtForId(row.card);
  if (row.section === "advancedWins" || row.section === "missionLinks") {
    const label = row.name.split(" / ").pop() ?? "";
    return exact.get(advancedLabels[label] ?? "") ?? null;
  }
  return null;
}
