import Image from "next/image";

import { playerAccent } from "@/lib/playerColor";
import { getPlayerInitials } from "@/utils/cardAssignment";
import { resolvePlayerPortraitChoice } from "@/utils/playerPortraitCatalog";

import { PLAYER_PORTRAIT_IMAGES } from "./playerPortraitImages";

type PlayerAvatarProps = {
  eager?: boolean;
  player: NonNullable<Parameters<typeof resolvePlayerPortraitChoice>[0]>;
  size?: number;
};

export function PlayerAvatar({ eager = false, player, size = 42 }: PlayerAvatarProps) {
  const { assetKey, color } = resolvePlayerPortraitChoice(player);
  const src = assetKey ? PLAYER_PORTRAIT_IMAGES[assetKey] : undefined;
  const accent = playerAccent(color, player.color?.trim() || "var(--accent)");

  return (
    <span
      aria-hidden="true"
      className="player-avatar"
      style={{ borderColor: accent, color: accent, height: size, width: size }}
    >
      {src ? (
        <Image
          alt=""
          height={size}
          loading={eager ? "eager" : "lazy"}
          src={src}
          unoptimized
          width={size}
        />
      ) : (
        getPlayerInitials(player.name)
      )}
    </span>
  );
}
