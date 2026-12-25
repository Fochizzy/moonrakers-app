import { useEffect, useMemo, useState } from "react";

import { getCachedCoachReport, runCoach } from "@/lib/coach/coachRunner";
import type { CoachReport } from "@/utils/gameCoach";
import type { CoachGame } from "@/utils/gameCoachPresentation";

export type CoachReportState =
  | { status: "working"; report: null }
  | { status: "failed"; report: null }
  | { status: "done"; report: CoachReport };

/** The coach's report for one game, worked out after the screen has drawn. */
export function useCoachReport(game: CoachGame): CoachReportState {
  const cached = useMemo(
    () => (game.blocked ? null : getCachedCoachReport(game.id, game.input)),
    [game],
  );
  const [result, setResult] = useState<{ game: CoachGame; report: CoachReport | null } | null>(null);

  useEffect(() => {
    if (cached || game.blocked) return undefined;
    return runCoach(game.id, game.input, (report) => setResult({ game, report }));
  }, [cached, game]);

  const report = cached ?? (result?.game === game ? result.report : null);
  if (report) return { status: "done", report };
  if (result?.game === game) return { status: "failed", report: null };
  return { status: "working", report: null };
}
