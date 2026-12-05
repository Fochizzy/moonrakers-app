import { useId } from "react";

import { getPlayerChartColor } from "@/lib/playerColor";
import { EmptyStatePanel } from "@/components/ui/EmptyStatePanel";

import {
  asArray,
  asRecord,
  toNumber,
  toText,
} from "../chartUtils";
import styles from "../AnalyticsChart.module.css";
import { ChartFigure } from "./ChartLabels";

type NetworkPlayer = {
  color: string;
  id: string;
  name: string;
};

type NetworkEdge = {
  detail: string | null;
  from: string;
  id: string;
  label: string;
  to: string;
  weight: number;
};

const NODE_RADIUS = 28;
const SVG_WIDTH = 880;
const SVG_HEIGHT = 420;
/** How far an edge bows off the straight line between two nodes. */
const EDGE_BOW = 26;

function buildPlayerDirectory(data: Record<string, unknown>) {
  const directory = new Map<string, NetworkPlayer>();

  [...asArray(data.players), ...asArray(data.nodes)].forEach((entry) => {
    const player = asRecord(entry);
    const id = toText(player.id).trim();
    if (!id) {
      return;
    }

    directory.set(id, {
      id,
      name: toText(
        player.name ?? player.playerName ?? player.label ?? player.displayName,
        "Player",
      ),
      color: getPlayerChartColor(id, toText(player.color)),
    });
  });

  return directory;
}

function readEdge(
  entry: Record<string, unknown>,
  index: number,
  playerDirectory?: Map<string, NetworkPlayer>,
): NetworkEdge | null {
  // The published assist graph names its endpoints `fromId`/`toId`; reading
  // only `from`/`to` dropped every server edge and left the chart empty even
  // though the same rows render fine on Insights.
  const from = toText(
    entry.from ?? entry.fromId ?? entry.source ?? entry.sourceId,
  ).trim();
  const to = toText(
    entry.to ?? entry.toId ?? entry.target ?? entry.targetId,
  ).trim();
  const weight = toNumber(
    entry.weight ??
      entry.value ??
      entry.assists ??
      entry.count ??
      entry.assistCount ??
      entry.assistPrestige,
  );

  if (!from || !to || weight === null || weight <= 0) {
    return null;
  }

  const fromLabel = playerDirectory?.get(from)?.name ?? from;
  const toLabel = playerDirectory?.get(to)?.name ?? to;
  const assistCount = toNumber(entry.assistCount ?? entry.timesAssisted);
  const assistPrestige = toNumber(entry.assistPrestige ?? entry.totalPrestige);

  return {
    id: toText(entry.id, `${from}-${to}-${index}`),
    from,
    to,
    // `labelText` is deliberately not read: it arrives half-formatted
    // ("1.1##/game"). A written `label` still wins over the composed one.
    label: toText(entry.label) || `${fromLabel} → ${toLabel}`,
    detail:
      assistCount !== null && assistPrestige !== null
        ? `${assistCount} assists · ${assistPrestige} prestige`
        : null,
    weight,
  };
}

function buildEdges(data: Record<string, unknown>) {
  const playerDirectory = buildPlayerDirectory(data);
  const relationshipEntries = [
    ...asArray(data.relationships),
    ...asArray(data.edges),
    ...asArray(data.links),
  ]
    .map((entry, index) => readEdge(asRecord(entry), index, playerDirectory))
    .filter((edge): edge is NetworkEdge => edge !== null);

  if (relationshipEntries.length > 0) {
    // Published aliases can carry the same directed pair in several fields.
    const unique = new Map<string, NetworkEdge>();
    for (const edge of relationshipEntries) {
      const key = JSON.stringify([edge.from, edge.to]);
      if (!unique.has(key)) unique.set(key, edge);
    }
    return [...unique.values()];
  }

  const relationships = asRecord(data.relationships);
  return Object.entries(relationships).flatMap(([from, nested], fromIndex) =>
    Object.entries(asRecord(nested))
      .map(([to, rawWeight], toIndex) =>
        readEdge(
          {
            from,
            to,
            weight: rawWeight,
            id: `${from}-${to}`,
          },
          fromIndex + toIndex,
          playerDirectory,
        ),
      )
      .filter((edge): edge is NetworkEdge => edge !== null),
  );
}

/** Exposed so the endpoint-name contract can be covered by a test. */
export const buildEdgesForTest = buildEdges;

function buildPlayers(data: Record<string, unknown>, edges: NetworkEdge[]) {
  const directory = buildPlayerDirectory(data);

  edges.forEach((edge) => {
    [edge.from, edge.to].forEach((id) => {
      if (directory.has(id)) {
        return;
      }

      directory.set(id, {
        id,
        name: id,
        color: getPlayerChartColor(id),
      });
    });
  });

  return [...directory.values()].filter((player) =>
    edges.some((edge) => edge.from === player.id || edge.to === player.id),
  );
}

function getNodePositions(players: NetworkPlayer[], focusPlayerId: string | null) {
  const centerX = SVG_WIDTH / 2;
  const centerY = SVG_HEIGHT / 2;
  const radiusX = 300;
  const radiusY = 135;
  const orderedPlayers = focusPlayerId
    ? [
        ...players.filter((player) => player.id === focusPlayerId),
        ...players.filter((player) => player.id !== focusPlayerId),
      ]
    : players;

  return new Map(
    orderedPlayers.map((player, index) => {
      const angle = orderedPlayers.length === 1
        ? -Math.PI / 2
        : (index / orderedPlayers.length) * Math.PI * 2 - Math.PI / 2;

      return [
        player.id,
        {
          x: centerX + Math.cos(angle) * radiusX,
          y: centerY + Math.sin(angle) * radiusY,
        },
      ];
    }),
  );
}

function getEdgePath(
  from: { x: number; y: number },
  to: { x: number; y: number },
  offset: number,
) {
  const midX = (from.x + to.x) / 2;
  const midY = (from.y + to.y) / 2;
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const distance = Math.max(Math.hypot(dx, dy), 1);
  const curveX = midX + (-dy / distance) * offset;
  const curveY = midY + (dx / distance) * offset;

  const trimPoint = (point: { x: number; y: number }) => {
    const distanceToCurve = Math.max(1, Math.hypot(curveX - point.x, curveY - point.y));
    const ratio = (NODE_RADIUS + 4) / distanceToCurve;
    return {
      x: point.x + (curveX - point.x) * ratio,
      y: point.y + (curveY - point.y) * ratio,
    };
  };
  const start = trimPoint(from);
  const end = trimPoint(to);
  return `M ${start.x.toFixed(1)} ${start.y.toFixed(1)} Q ${curveX.toFixed(1)} ${curveY.toFixed(1)} ${end.x.toFixed(1)} ${end.y.toFixed(1)}`;
}
export function NetworkChartPanel({
  payload,
}: {
  payload: { data: Record<string, unknown>; subtitle?: string; title?: string };
}) {
  const markerId = useId();
  const edges = buildEdges(payload.data).sort((left, right) => right.weight - left.weight);
  const players = buildPlayers(payload.data, edges);
  const meta = asRecord(payload.data.meta);
  const requestedFocusPlayerId = toText(
    payload.data.focusPlayerId ?? payload.data.playerId ?? meta.focusPlayerId,
  ).trim();
  const focusedPlayer = players.find((player) => player.id === requestedFocusPlayerId) ?? null;
  const positions = getNodePositions(players, focusedPlayer?.id ?? null);
  const maxWeight = Math.max(1, ...edges.map((edge) => edge.weight));
  const playerNames = new Map(players.map((player) => [player.id, player.name]));

  if (edges.length === 0 || players.length === 0) {
    return (
      <EmptyStatePanel
        eyebrow="Assist Flow Network"
        title="No relationship edges returned"
        copy="No assists have been recorded between these players yet."
      />
    );
  }

  return (
    <ChartFigure
      data={{
        columns: ["From player", "To player", "Recorded weight", "Recorded totals"],
        rows: edges.map((edge) => [playerNames.get(edge.from), playerNames.get(edge.to), edge.weight, edge.detail]),
      }}
      description="Arrows point from the assisting player to the recipient. Thicker arrows carry more weight."
      family="Assist Flow Network"
      title="Who helped whom"
    >
      {focusedPlayer && (
        <p className={styles.focusStatus} role="status" key={focusedPlayer.id}>
          Focus: {focusedPlayer.name}
        </p>
      )}
      <svg
        aria-label="Assist network diagram"
        className={styles.network}
        data-focus-player-id={focusedPlayer?.id}
        role="img"
        viewBox={`0 0 ${SVG_WIDTH} ${SVG_HEIGHT}`}
      >
        <defs>
          <marker id={markerId} markerHeight="7" markerWidth="7" orient="auto" refX="7" refY="4" viewBox="0 0 8 8">
            <path d="M 0 0 L 8 4 L 0 8 z" fill="var(--sub)" />
          </marker>
        </defs>
        {edges.map((edge) => {
          const from = positions.get(edge.from);
          const to = positions.get(edge.to);
          if (!from || !to) return null;

          const fromPlayer = players.find((player) => player.id === edge.from);
          const isFocusEdge = !focusedPlayer || edge.from === focusedPlayer.id || edge.to === focusedPlayer.id;
          const strokeWidth = 2.5 + (edge.weight / maxWeight) * 3.25;

          return (
            <path
              key={edge.id}
              d={getEdgePath(from, to, EDGE_BOW)}
              fill="none"
              markerEnd={`url(#${markerId})`}
              opacity={isFocusEdge ? 1 : 0.36}
              stroke={fromPlayer?.color ?? "var(--sub)"}
              strokeLinecap="round"
              strokeWidth={strokeWidth}
            />
          );
        })}
        {players.map((player, index) => {
          const position = positions.get(player.id);
          if (!position) return null;

          const isFocused = player.id === focusedPlayer?.id;
          return (
            <g key={player.id}>
              <circle
                cx={position.x}
                cy={position.y}
                fill="var(--surface-alt)"
                r={NODE_RADIUS}
                stroke={player.color}
                strokeDasharray={isFocused ? "4 3" : undefined}
                strokeWidth={isFocused ? 7 : 4}
              />
              <text className={styles.networkNumber} fontSize="25" x={position.x} y={position.y}>
                {index + 1}
              </text>
            </g>
          );
        })}
      </svg>
      <ol aria-label="Numbered players in the assist network" className={styles.networkKey}>
        {players.map((player) => <li key={player.id}>{player.name}</li>)}
      </ol>
    </ChartFigure>
  );
}
