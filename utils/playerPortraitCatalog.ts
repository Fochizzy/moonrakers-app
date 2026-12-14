import { getAllArtIndicesForColor, SHEET_COLUMNS, SHEET_ROWS } from "./cardAssignment";
import { PLAYER_COLOR_NAMES, recognizePlayerColor, type PlayerColorName } from "./playerColor";

export type PlayerIconIdentity = {
  id?: string;
  name?: string;
  color?: string | null;
  assignedCardArtIndex?: number | null;
  artIndex?: number | null;
};

const CREW_PORTRAITS = {
  purple: [
    ["crew-icons/purple/meg-gallak.png", 2],
    ["crew-icons/purple/metaxis.png"],
    ["crew-icons/purple/moro-mada.png", 17],
    ["crew-icons/purple/sella-pelleon.png", 7],
    ["expansion/crew-icons/io-mirage.webp"],
    ["expansion/crew-icons/ma-kun.webp"],
    ["dark-matter/crew-icons/vanta-sae.webp"],
    ["additional-crew/crew-icons/jes-ofra.png"],
  ],
  yellow: [
    ["crew-icons/yellow/kal-damar.png", 29],
    ["crew-icons/yellow/nella-van-daval.png", 9],
    ["crew-icons/yellow/myla-dystra.png", 19],
    ["crew-icons/yellow/zek-zarag.png", 24],
    ["crew-icons/yellow/b3-ar.png", 4],
    ["crew-icons/yellow/col-dervok.png"],
    ["additional-crew/crew-icons/sol-forst.png"],
  ],
  orange: [
    ["crew-icons/orange/kary-powalk.png", 28],
    ["crew-icons/orange/zardon-the-enforcer.png"],
    ["crew-icons/orange/ryan-rogal.png", 3],
    ["crew-icons/orange/tantin-al-vale.png", 23],
    ["crew-icons/orange/crusse-parke.png", 25],
    ["crew-icons/orange/dana-powalki.png", 18],
    ["expansion/crew-icons/grinar-flok.webp"],
    ["expansion/crew-icons/crusse-parke.webp"],
    ["dark-matter/crew-icons/dr-umbrage.webp"],
    ["additional-crew/crew-icons/baz.png"],
  ],
  blue: [
    ["crew-icons/blue/lila-al-bindar.png", 20],
    ["crew-icons/blue/ada-massa.png", 0],
    ["crew-icons/blue/karma-kesa.png"],
    ["crew-icons/blue/lee-van-cribb.png", 10],
    ["expansion/crew-icons/kurt-bilar.webp"],
    ["expansion/crew-icons/io-mk8.webp"],
    ["dark-matter/crew-icons/vila-noir.webp"],
    ["additional-crew/crew-icons/rez-uondu.png"],
  ],
  green: [
    ["crew-icons/green/bill-bendo.png", 26],
    ["crew-icons/green/redacted.png", 16],
    ["crew-icons/green/strada-rysh.png"],
    ["crew-icons/green/at-0k.png", 11],
    ["crew-icons/green/ryle-al-wren.png", 21],
    ["expansion/crew-icons/armitage.webp"],
    ["dark-matter/crew-icons/imdar-shade.webp"],
    ["additional-crew/crew-icons/lok-tekt.png"],
  ],
} as const satisfies Record<PlayerColorName, readonly (readonly [string, number?])[]>;

export type PlayerPortraitAssetKey = (typeof CREW_PORTRAITS)[PlayerColorName][number][0];

type CrewPortrait = readonly [PlayerPortraitAssetKey, number?];

const legacyCrewByArtIndex = new Map<number, { color: PlayerColorName; portrait: CrewPortrait }>();
const presetPortraitByColor = new Map<PlayerColorName, ReadonlyMap<number, CrewPortrait>>();

for (const color of PLAYER_COLOR_NAMES) {
  const portraits: readonly CrewPortrait[] = CREW_PORTRAITS[color];
  const presetIndices = getAllArtIndicesForColor(color);
  const availablePortraits = portraits.filter((portrait) =>
    portrait[1] === undefined || !presetIndices.includes(portrait[1]),
  );
  const presets = new Map<number, CrewPortrait>();

  for (const portrait of portraits) {
    if (portrait[1] !== undefined) {
      legacyCrewByArtIndex.set(portrait[1], { color, portrait });
      if (presetIndices.includes(portrait[1])) {
        presets.set(portrait[1], portrait);
      }
    }
  }

  // Keep old picker slots usable with distinct portraits instead of equipment art.
  for (const artIndex of presetIndices) {
    if (!presets.has(artIndex)) {
      const replacement = availablePortraits.shift();
      if (replacement) presets.set(artIndex, replacement);
    }
  }
  presetPortraitByColor.set(color, presets);
}

function getStablePortraitIndex(identity: string, count: number): number {
  let hash = 0;
  for (let i = 0; i < identity.length; i++) {
    hash = (Math.imul(hash, 31) + identity.charCodeAt(i)) >>> 0;
  }
  return hash % count;
}

function isPortraitIndex(index: unknown): index is number {
  return typeof index === "number" && Number.isInteger(index) &&
    index >= 0 && index < SHEET_COLUMNS * SHEET_ROWS;
}

type PortraitAppearance = Pick<PlayerIconIdentity, "color" | "assignedCardArtIndex">;

export function resolveCurrentPortraitAppearance(
  snapshot?: PortraitAppearance | null,
  saved?: PortraitAppearance | null,
) {
  const savedColor = typeof saved?.color === "string" ? saved.color.trim() : "";
  const snapshotColor = typeof snapshot?.color === "string" ? snapshot.color.trim() : "";
  return {
    color: savedColor || snapshotColor || undefined,
    assignedCardArtIndex: [saved?.assignedCardArtIndex, snapshot?.assignedCardArtIndex]
      .find(isPortraitIndex) ?? null,
  };
}

export function resolvePlayerPortraitChoice(player?: PlayerIconIdentity | null) {
  const artIndex = [player?.assignedCardArtIndex, player?.artIndex].find(isPortraitIndex);
  const legacyCrew = artIndex === undefined ? undefined : legacyCrewByArtIndex.get(artIndex);
  const color = recognizePlayerColor(player?.color) ?? legacyCrew?.color;

  if (!color) {
    return { color, assetKey: undefined };
  }

  const portraits = CREW_PORTRAITS[color];
  const identity = player?.id?.trim() || player?.name?.trim().toLowerCase() || "";
  const preset = artIndex === undefined ? undefined : presetPortraitByColor.get(color)?.get(artIndex);
  const portrait = legacyCrew?.color === color
    ? legacyCrew.portrait
    : preset ?? portraits[getStablePortraitIndex(identity, portraits.length)];

  return { color, assetKey: portrait?.[0] };
}
