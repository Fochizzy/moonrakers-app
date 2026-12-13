import type { StaticImageData } from "next/image";
import type { PlayerPortraitAssetKey } from "@/utils/playerPortraitCatalog";

import additionalCrewBazPhoto from "@/assets/card-art/additional-crew/crew-icons/baz.png";
import additionalCrewJesOfraPhoto from "@/assets/card-art/additional-crew/crew-icons/jes-ofra.png";
import additionalCrewLokTektPhoto from "@/assets/card-art/additional-crew/crew-icons/lok-tekt.png";
import additionalCrewRezUonduPhoto from "@/assets/card-art/additional-crew/crew-icons/rez-uondu.png";
import additionalCrewSolForstPhoto from "@/assets/card-art/additional-crew/crew-icons/sol-forst.png";
import adaMassaPhoto from "@/assets/card-art/crew-icons/blue/ada-massa.png";
import karmaKesaPhoto from "@/assets/card-art/crew-icons/blue/karma-kesa.png";
import leeVanCribbPhoto from "@/assets/card-art/crew-icons/blue/lee-van-cribb.png";
import lilaAlBindarPhoto from "@/assets/card-art/crew-icons/blue/lila-al-bindar.png";
import at0kPhoto from "@/assets/card-art/crew-icons/green/at-0k.png";
import billBendoPhoto from "@/assets/card-art/crew-icons/green/bill-bendo.png";
import redactedPhoto from "@/assets/card-art/crew-icons/green/redacted.png";
import ryleAlWrenPhoto from "@/assets/card-art/crew-icons/green/ryle-al-wren.png";
import stradaRyshPhoto from "@/assets/card-art/crew-icons/green/strada-rysh.png";
import crusseParkePhoto from "@/assets/card-art/crew-icons/orange/crusse-parke.png";
import danaPowalkiPhoto from "@/assets/card-art/crew-icons/orange/dana-powalki.png";
import karyPowalkPhoto from "@/assets/card-art/crew-icons/orange/kary-powalk.png";
import ryanRogalPhoto from "@/assets/card-art/crew-icons/orange/ryan-rogal.png";
import tantinAlValePhoto from "@/assets/card-art/crew-icons/orange/tantin-al-vale.png";
import zardonTheEnforcerPhoto from "@/assets/card-art/crew-icons/orange/zardon-the-enforcer.png";
import megGallakPhoto from "@/assets/card-art/crew-icons/purple/meg-gallak.png";
import metaxisPhoto from "@/assets/card-art/crew-icons/purple/metaxis.png";
import moroMadaPhoto from "@/assets/card-art/crew-icons/purple/moro-mada.png";
import sellaPelleonPhoto from "@/assets/card-art/crew-icons/purple/sella-pelleon.png";
import b3ArPhoto from "@/assets/card-art/crew-icons/yellow/b3-ar.png";
import colDervokPhoto from "@/assets/card-art/crew-icons/yellow/col-dervok.png";
import kalDamarPhoto from "@/assets/card-art/crew-icons/yellow/kal-damar.png";
import mylaDystraPhoto from "@/assets/card-art/crew-icons/yellow/myla-dystra.png";
import nellaVanDavalPhoto from "@/assets/card-art/crew-icons/yellow/nella-van-daval.png";
import zekZaragPhoto from "@/assets/card-art/crew-icons/yellow/zek-zarag.png";
import darkMatterDrUmbragePhoto from "@/assets/card-art/dark-matter/crew-icons/dr-umbrage.webp";
import darkMatterImdarShadePhoto from "@/assets/card-art/dark-matter/crew-icons/imdar-shade.webp";
import darkMatterVantaSaePhoto from "@/assets/card-art/dark-matter/crew-icons/vanta-sae.webp";
import darkMatterVilaNoirPhoto from "@/assets/card-art/dark-matter/crew-icons/vila-noir.webp";
import expansionArmitagePhoto from "@/assets/card-art/expansion/crew-icons/armitage.webp";
import expansionCrusseParkePhoto from "@/assets/card-art/expansion/crew-icons/crusse-parke.webp";
import expansionGrinarFlokPhoto from "@/assets/card-art/expansion/crew-icons/grinar-flok.webp";
import expansionIoMiragePhoto from "@/assets/card-art/expansion/crew-icons/io-mirage.webp";
import expansionIoMk8Photo from "@/assets/card-art/expansion/crew-icons/io-mk8.webp";
import expansionKurtBilarPhoto from "@/assets/card-art/expansion/crew-icons/kurt-bilar.webp";
import expansionMaKunPhoto from "@/assets/card-art/expansion/crew-icons/ma-kun.webp";

export const PLAYER_PORTRAIT_IMAGES: Record<PlayerPortraitAssetKey, StaticImageData> = {
  "additional-crew/crew-icons/baz.png": additionalCrewBazPhoto,
  "additional-crew/crew-icons/jes-ofra.png": additionalCrewJesOfraPhoto,
  "additional-crew/crew-icons/lok-tekt.png": additionalCrewLokTektPhoto,
  "additional-crew/crew-icons/rez-uondu.png": additionalCrewRezUonduPhoto,
  "additional-crew/crew-icons/sol-forst.png": additionalCrewSolForstPhoto,
  "crew-icons/blue/ada-massa.png": adaMassaPhoto,
  "crew-icons/blue/karma-kesa.png": karmaKesaPhoto,
  "crew-icons/blue/lee-van-cribb.png": leeVanCribbPhoto,
  "crew-icons/blue/lila-al-bindar.png": lilaAlBindarPhoto,
  "crew-icons/green/at-0k.png": at0kPhoto,
  "crew-icons/green/bill-bendo.png": billBendoPhoto,
  "crew-icons/green/redacted.png": redactedPhoto,
  "crew-icons/green/ryle-al-wren.png": ryleAlWrenPhoto,
  "crew-icons/green/strada-rysh.png": stradaRyshPhoto,
  "crew-icons/orange/crusse-parke.png": crusseParkePhoto,
  "crew-icons/orange/dana-powalki.png": danaPowalkiPhoto,
  "crew-icons/orange/kary-powalk.png": karyPowalkPhoto,
  "crew-icons/orange/ryan-rogal.png": ryanRogalPhoto,
  "crew-icons/orange/tantin-al-vale.png": tantinAlValePhoto,
  "crew-icons/orange/zardon-the-enforcer.png": zardonTheEnforcerPhoto,
  "crew-icons/purple/meg-gallak.png": megGallakPhoto,
  "crew-icons/purple/metaxis.png": metaxisPhoto,
  "crew-icons/purple/moro-mada.png": moroMadaPhoto,
  "crew-icons/purple/sella-pelleon.png": sellaPelleonPhoto,
  "crew-icons/yellow/b3-ar.png": b3ArPhoto,
  "crew-icons/yellow/col-dervok.png": colDervokPhoto,
  "crew-icons/yellow/kal-damar.png": kalDamarPhoto,
  "crew-icons/yellow/myla-dystra.png": mylaDystraPhoto,
  "crew-icons/yellow/nella-van-daval.png": nellaVanDavalPhoto,
  "crew-icons/yellow/zek-zarag.png": zekZaragPhoto,
  "dark-matter/crew-icons/dr-umbrage.webp": darkMatterDrUmbragePhoto,
  "dark-matter/crew-icons/imdar-shade.webp": darkMatterImdarShadePhoto,
  "dark-matter/crew-icons/vanta-sae.webp": darkMatterVantaSaePhoto,
  "dark-matter/crew-icons/vila-noir.webp": darkMatterVilaNoirPhoto,
  "expansion/crew-icons/armitage.webp": expansionArmitagePhoto,
  "expansion/crew-icons/crusse-parke.webp": expansionCrusseParkePhoto,
  "expansion/crew-icons/grinar-flok.webp": expansionGrinarFlokPhoto,
  "expansion/crew-icons/io-mirage.webp": expansionIoMiragePhoto,
  "expansion/crew-icons/io-mk8.webp": expansionIoMk8Photo,
  "expansion/crew-icons/kurt-bilar.webp": expansionKurtBilarPhoto,
  "expansion/crew-icons/ma-kun.webp": expansionMaKunPhoto,
};
