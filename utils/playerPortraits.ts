import type { ImageSourcePropType } from "react-native";

import {
  resolvePlayerPortraitChoice,
  type PlayerIconIdentity,
  type PlayerPortraitAssetKey,
} from "./playerPortraitCatalog";

const PORTRAIT_IMAGE_SOURCES: Record<PlayerPortraitAssetKey, ImageSourcePropType> = {
  "crew-icons/purple/meg-gallak.png": require("../assets/card-art/crew-icons/purple/meg-gallak.png"),
  "crew-icons/purple/metaxis.png": require("../assets/card-art/crew-icons/purple/metaxis.png"),
  "crew-icons/purple/moro-mada.png": require("../assets/card-art/crew-icons/purple/moro-mada.png"),
  "crew-icons/purple/sella-pelleon.png": require("../assets/card-art/crew-icons/purple/sella-pelleon.png"),
  "expansion/crew-icons/io-mirage.webp": require("../assets/card-art/expansion/crew-icons/io-mirage.webp"),
  "expansion/crew-icons/ma-kun.webp": require("../assets/card-art/expansion/crew-icons/ma-kun.webp"),
  "dark-matter/crew-icons/vanta-sae.webp": require("../assets/card-art/dark-matter/crew-icons/vanta-sae.webp"),
  "additional-crew/crew-icons/jes-ofra.png": require("../assets/card-art/additional-crew/crew-icons/jes-ofra.png"),
  "crew-icons/yellow/kal-damar.png": require("../assets/card-art/crew-icons/yellow/kal-damar.png"),
  "crew-icons/yellow/nella-van-daval.png": require("../assets/card-art/crew-icons/yellow/nella-van-daval.png"),
  "crew-icons/yellow/myla-dystra.png": require("../assets/card-art/crew-icons/yellow/myla-dystra.png"),
  "crew-icons/yellow/zek-zarag.png": require("../assets/card-art/crew-icons/yellow/zek-zarag.png"),
  "crew-icons/yellow/b3-ar.png": require("../assets/card-art/crew-icons/yellow/b3-ar.png"),
  "crew-icons/yellow/col-dervok.png": require("../assets/card-art/crew-icons/yellow/col-dervok.png"),
  "additional-crew/crew-icons/sol-forst.png": require("../assets/card-art/additional-crew/crew-icons/sol-forst.png"),
  "crew-icons/orange/kary-powalk.png": require("../assets/card-art/crew-icons/orange/kary-powalk.png"),
  "crew-icons/orange/zardon-the-enforcer.png": require("../assets/card-art/crew-icons/orange/zardon-the-enforcer.png"),
  "crew-icons/orange/ryan-rogal.png": require("../assets/card-art/crew-icons/orange/ryan-rogal.png"),
  "crew-icons/orange/tantin-al-vale.png": require("../assets/card-art/crew-icons/orange/tantin-al-vale.png"),
  "crew-icons/orange/crusse-parke.png": require("../assets/card-art/crew-icons/orange/crusse-parke.png"),
  "crew-icons/orange/dana-powalki.png": require("../assets/card-art/crew-icons/orange/dana-powalki.png"),
  "expansion/crew-icons/grinar-flok.webp": require("../assets/card-art/expansion/crew-icons/grinar-flok.webp"),
  "expansion/crew-icons/crusse-parke.webp": require("../assets/card-art/expansion/crew-icons/crusse-parke.webp"),
  "dark-matter/crew-icons/dr-umbrage.webp": require("../assets/card-art/dark-matter/crew-icons/dr-umbrage.webp"),
  "additional-crew/crew-icons/baz.png": require("../assets/card-art/additional-crew/crew-icons/baz.png"),
  "crew-icons/blue/lila-al-bindar.png": require("../assets/card-art/crew-icons/blue/lila-al-bindar.png"),
  "crew-icons/blue/ada-massa.png": require("../assets/card-art/crew-icons/blue/ada-massa.png"),
  "crew-icons/blue/karma-kesa.png": require("../assets/card-art/crew-icons/blue/karma-kesa.png"),
  "crew-icons/blue/lee-van-cribb.png": require("../assets/card-art/crew-icons/blue/lee-van-cribb.png"),
  "expansion/crew-icons/kurt-bilar.webp": require("../assets/card-art/expansion/crew-icons/kurt-bilar.webp"),
  "expansion/crew-icons/io-mk8.webp": require("../assets/card-art/expansion/crew-icons/io-mk8.webp"),
  "dark-matter/crew-icons/vila-noir.webp": require("../assets/card-art/dark-matter/crew-icons/vila-noir.webp"),
  "additional-crew/crew-icons/rez-uondu.png": require("../assets/card-art/additional-crew/crew-icons/rez-uondu.png"),
  "crew-icons/green/bill-bendo.png": require("../assets/card-art/crew-icons/green/bill-bendo.png"),
  "crew-icons/green/redacted.png": require("../assets/card-art/crew-icons/green/redacted.png"),
  "crew-icons/green/strada-rysh.png": require("../assets/card-art/crew-icons/green/strada-rysh.png"),
  "crew-icons/green/at-0k.png": require("../assets/card-art/crew-icons/green/at-0k.png"),
  "crew-icons/green/ryle-al-wren.png": require("../assets/card-art/crew-icons/green/ryle-al-wren.png"),
  "expansion/crew-icons/armitage.webp": require("../assets/card-art/expansion/crew-icons/armitage.webp"),
  "dark-matter/crew-icons/imdar-shade.webp": require("../assets/card-art/dark-matter/crew-icons/imdar-shade.webp"),
  "additional-crew/crew-icons/lok-tekt.png": require("../assets/card-art/additional-crew/crew-icons/lok-tekt.png"),
};

export function resolvePlayerIconArtwork(player?: PlayerIconIdentity | null) {
  const { color, assetKey } = resolvePlayerPortraitChoice(player);
  return {
    color,
    source: assetKey === undefined ? undefined : PORTRAIT_IMAGE_SOURCES[assetKey],
  };
}
