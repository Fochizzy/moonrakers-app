import {
  CartesianGrid,
  Label,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import { DashboardPanel } from "@/components/ui/DashboardPanel";
import { EmptyStatePanel } from "@/components/ui/EmptyStatePanel";
import { formatShortDate } from "@/lib/formatDateTime";

import { asArray, asRecord, toNumber, toText } from "../chartUtils";
import { ChartLabelStrip } from "./ChartLabels";

function buildReplayRows(data: Record<string, unknown>) {
  return asArray(data.replay).map((entry, index) => {
    const row = asRecord(entry);

    return {
      label: toText(row.label ?? row.round ?? row.turn ?? row.step, `Step ${index + 1}`),
      value: toNumber(row.value ?? row.metricValue ?? row.total ?? row.delta),
    };
  });
}

export function ReplayPanel({
  payload,
}: {
  payload: {
    data: Record<string, unknown>;
    subtitle?: string;
    title?: string;
  };
}) {
  const rows = buildReplayRows(payload.data).filter((entry) => entry.value !== null);
  const isTurnReplay = payload.data.replayMode === "turns";
  const xLabel = isTurnReplay ? "Round" : "Game";
  const selectedGameId =
    payload.data.selectedGameId ?? asRecord(payload.data.meta).selectedGameId;
  const selectedGame =
    isTurnReplay && typeof selectedGameId === "string"
      ? asArray(payload.data.sourceGames).find((game) => game.id === selectedGameId)
      : undefined;
  const createdAt = selectedGame?.createdAt;
  const gameDate =
    typeof createdAt === "number" || typeof createdAt === "string"
      ? formatShortDate(createdAt)
      : null;
  const gameDetails = [toText(selectedGame?.groupName).trim(), gameDate]
    .filter(Boolean)
    .join(" · ");

  return (
    <div className="view-stack">
      {rows.length > 0 ? (
        <DashboardPanel style={{ display: "grid", gap: "0.9rem" }} tone="blue">
          {gameDetails ? (
            <p className="panel-copy" suppressHydrationWarning>{gameDetails}</p>
          ) : null}
          <ChartLabelStrip
            family={isTurnReplay ? "Turn-by-turn replay" : "Per-game sample"}
            series={[{ color: "var(--blue)", label: "Replay Value" }]}
            xLabel={xLabel}
            yLabel="Value"
          />
          <div style={{ width: "100%", height: 390 }}>
            <ResponsiveContainer>
              <LineChart data={rows} margin={{ bottom: 34, left: 10, right: 18, top: 16 }}>
                <CartesianGrid stroke="var(--grid)" vertical={false} />
                <XAxis dataKey="label" height={54} stroke="var(--sub)">
                  <Label
                    fill="var(--sub)"
                    fontSize={12}
                    fontWeight={800}
                    offset={-8}
                    position="insideBottom"
                    value={xLabel}
                  />
                </XAxis>
                <YAxis stroke="var(--sub)" width={62}>
                  <Label
                    angle={-90}
                    fill="var(--sub)"
                    fontSize={12}
                    fontWeight={800}
                    position="insideLeft"
                    value="Value"
                  />
                </YAxis>
                <Tooltip
                  contentStyle={{
                    borderRadius: "1rem",
                    border: "1px solid rgba(59, 130, 246, 0.24)",
                    background: "rgba(7, 12, 28, 0.94)",
                    color: "#fff",
                  }}
                />
                <Line
                  dataKey="value"
                  name="Replay Value"
                  stroke="var(--blue)"
                  strokeWidth={3}
                  dot={{ r: 4, fill: "var(--signal)" }}
                  type="monotone"
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </DashboardPanel>
      ) : (
        <EmptyStatePanel
          eyebrow="Replay Family"
          title="No replay timeline returned"
          copy="No turn-by-turn replay or finished-game sample is available."
        />
      )}
    </div>
  );
}
