import { useEffect, useMemo, useState } from "react";

import { loadCloudGameById } from "@/lib/cloud/loadCloudGameById";
import { useGames } from "@/store/useStore";

export type ResolvedGameStatus = "idle" | "ready" | "loading" | "missing";

export type ResolvedGame<T = unknown> = {
  game: T | undefined;
  status: ResolvedGameStatus;
  /** True once the game came from the cloud rather than the local store. */
  fromCloud: boolean;
};

function normalizeId(value: unknown) {
  return String(value ?? "").trim();
}

/**
 * Resolves a saved game by id for the screens that open one.
 *
 * The store can still be empty while the shared cloud bootstrap runs. Some
 * games are also outside its snapshot. When the store misses, this fetches
 * the single game.
 */
export function useResolvedGame<T = unknown>(gameId: unknown): ResolvedGame<T> {
  const games = useGames();
  const normalizedGameId = normalizeId(gameId);

  const [cloudResult, setCloudResult] = useState<{
    gameId: string;
    game: T | null;
  } | null>(null);

  const storeGame = useMemo(() => {
    if (!normalizedGameId) return undefined;
    const list = (Array.isArray(games) ? games : []) as Array<{ id?: unknown }>;
    return list.find((entry) => normalizeId(entry?.id) === normalizedGameId);
  }, [games, normalizedGameId]);

  const shouldLoadFromCloud = Boolean(normalizedGameId) && !storeGame;

  useEffect(() => {
    setCloudResult(null);
    if (!shouldLoadFromCloud) {
      return undefined;
    }

    let active = true;

    void loadCloudGameById(normalizedGameId)
      .catch(() => null)
      .then((game) => {
        if (active) {
          setCloudResult({ gameId: normalizedGameId, game: game as T | null });
        }
      });

    return () => {
      active = false;
    };
  }, [normalizedGameId, shouldLoadFromCloud]);

  if (!normalizedGameId) {
    return { game: undefined, status: "idle", fromCloud: false };
  }

  if (storeGame) {
    return { game: storeGame as T, status: "ready", fromCloud: false };
  }

  if (cloudResult?.gameId !== normalizedGameId) {
    return { game: undefined, status: "loading", fromCloud: false };
  }

  if (cloudResult.game) {
    return { game: cloudResult.game, status: "ready", fromCloud: true };
  }

  return { game: undefined, status: "missing", fromCloud: false };
}

export default useResolvedGame;
