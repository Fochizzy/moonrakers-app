import { analyzeGameSteps, type CoachInput, type CoachReport } from "@/utils/gameCoach";

// Working out a game takes seconds on a phone, so it runs in short slices with
// the screen free to draw and scroll in between. Finished reports are kept for
// the session, one per game, and redone only when the game itself changes.

const SLICE_MS = 12;
/** Lets the screen draw first. */
const FIRST_SLICE_DELAY_MS = 60;

const reports = new Map<string, { key: string; report: CoachReport }>();

export function getCachedCoachReport(gameId: string, input: CoachInput): CoachReport | null {
  const saved = reports.get(gameId);
  return saved && saved.key === JSON.stringify(input) ? saved.report : null;
}

/** Calls `onDone` once unless cancelled first. A failure reports null. */
export function runCoach(
  gameId: string,
  input: CoachInput,
  onDone: (report: CoachReport | null) => void,
): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let work: ReturnType<typeof analyzeGameSteps> | undefined;

  const finish = (): { report: CoachReport | null } | null => {
    try {
      if (!work) {
        const cached = getCachedCoachReport(gameId, input);
        if (cached) return { report: cached };
        work = analyzeGameSteps(input);
      }
      const until = Date.now() + SLICE_MS;
      do {
        const next = work.next();
        if (next.done) {
          reports.set(gameId, { key: JSON.stringify(input), report: next.value });
          return { report: next.value };
        }
      } while (Date.now() < until);
      return null;
    } catch (error) {
      console.error("Game coach failed:", error);
      return { report: null };
    }
  };

  const slice = () => {
    const done = finish();
    if (done) onDone(done.report);
    else timer = setTimeout(slice, 0);
  };

  timer = setTimeout(slice, FIRST_SLICE_DELAY_MS);
  return () => clearTimeout(timer);
}
