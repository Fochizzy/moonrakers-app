import React from "react";

import PlayerCardIcon, { type PlayerCardIconPlayer } from "@/components/player/PlayerCardIcon";

type Props = {
  player?: PlayerCardIconPlayer | null;
  width?: number;
  height?: number;
  borderRadius?: number;
  showInitialBadge?: boolean;
};

export default function ColorCardIcon({
  player,
  width = 64,
  height = 88,
  borderRadius = 12,
  showInitialBadge = true,
}: Props) {
  return (
    <PlayerCardIcon
      player={player}
      size={width}
      height={height}
      borderRadius={borderRadius}
      showInitial={showInitialBadge}
      showInitialBadge={showInitialBadge}
    />
  );
}
