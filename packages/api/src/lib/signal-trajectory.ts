/**
 * ═══ THE TIME AXIS: HOW HOT A PATTERN IS, AND HOW LONG IT HAS LASTED ═══
 *
 * Founder, 2026-12-06: "x axis should be time and y axis should be magnitude
 * and each topic as it reaches certain x and y it becomes top of mind or
 * principle … time axis is sooo important and we're not leveraging it well
 * enough."
 *
 * Until now time entered as three terms blended into one confidence number
 * (support 55, spread 30, recency 15; `docs/generation.md`). Blending is what
 * lost it:
 *
 *   - A BURST READ AS ENDURANCE. Five saves one night and five saves over two
 *     months land close, because "spread" is newest minus oldest: two saves a
 *     month apart are "fully spread".
 *   - LASTING STOPPED COUNTING AT 30 DAYS. Spread saturates there, so a year
 *     of returning to something reads like one month of it.
 *   - PRINCIPLES HAD NO TIME GATE. A principle needed three cited signals; time
 *     only ordered what the writer saw.
 *
 * So each pattern gets two readings off its own evidence dates, and they are
 * never added together:
 *
 *   HEAT (y): every save counts 1 and halves every HEAT_HALF_LIFE_DAYS. It
 *   answers "is this on your mind now?" A burst SHOULD read hot: it is what is
 *   on your mind. Heat leads top of mind.
 *
 *   ENDURANCE (x): how many separate EPISODES the pattern has come back in
 *   (saves closer than EPISODE_GAP_DAYS are one episode, so one night down a
 *   rabbit hole is one), across how many days, and how many times it RETURNED
 *   after going quiet for RETURN_DORMANT_DAYS. It answers "is this you, or this
 *   month?" Endurance gates principles: surviving a forgetting is the evidence
 *   that something is a disposition rather than a mood (the spacing effect;
 *   long-term vs short-term interest in recommender research).
 *
 * Pure: dates in, readings out, the same answer for the same rows and clock.
 * A quiet pattern cools with no write and no job: the reading is taken at
 * read time, as confidence already is. Fading never deletes: endurance never
 * goes down, only heat does.
 */

const MS_PER_DAY = 24 * 60 * 60 * 1000;

/** Heat halves this often: two weeks, so a month-old save is a quarter. */
export const HEAT_HALF_LIFE_DAYS = 14;
/** Saves closer together than this are one episode. */
export const EPISODE_GAP_DAYS = 3;
/** A gap this long, then a save, is a return. */
export const RETURN_DORMANT_DAYS = 21;
/** How far back "before" is, for whether heat is rising or falling. */
const TREND_LOOKBACK_DAYS = 14;

/**
 * ENDURING: the shape that can carry a principle. Three separate episodes,
 * at least four weeks from first to last, and at least one return after going
 * quiet. Each threshold is a starting point to calibrate against the weekly
 * "that's me" verdicts, not a measured truth.
 */
export const ENDURING = { minEpisodes: 3, minSpanDays: 28, minReturns: 1 } as const;

export type TrajectoryPhase =
  /** One episode so far. */
  | "new"
  /** Heat now is well above heat a fortnight ago. */
  | "rising"
  /** Fed recently, neither climbing nor cooling much. */
  | "steady"
  /** Heat now is below four fifths of heat a fortnight ago (left alone, a
      fortnight halves it, so steady takes new saves). */
  | "cooling"
  /** Nothing for RETURN_DORMANT_DAYS: asleep, not gone. */
  | "dormant";

export interface Trajectory {
  /** Σ 2^(−age/HEAT_HALF_LIFE_DAYS) over saves dated at or before now. */
  heat: number;
  /** Heat as it read TREND_LOOKBACK_DAYS ago, from the saves that existed then. */
  heatBefore: number;
  episodes: number;
  returns: number;
  /** First save to last, in days; 0 with one save. */
  spanDays: number;
  /** Days since the newest save; Infinity with none. */
  quietDays: number;
  phase: TrajectoryPhase;
  /** Meets ENDURING: may carry a principle. */
  enduring: boolean;
}

function heatAt(times: number[], at: number): number {
  let heat = 0;
  for (const time of times) {
    if (time > at) continue;
    heat += Math.pow(2, -(at - time) / MS_PER_DAY / HEAT_HALF_LIFE_DAYS);
  }
  return heat;
}

/** The two readings of one pattern, from the dates its evidence was saved. */
export function readTrajectory(evidenceAt: readonly Date[], now: Date): Trajectory {
  const at = now.getTime();
  const times = evidenceAt.map((date) => date.getTime()).filter((time) => Number.isFinite(time) && time <= at).sort((a, b) => a - b);
  if (times.length === 0) {
    return { heat: 0, heatBefore: 0, episodes: 0, returns: 0, spanDays: 0, quietDays: Number.POSITIVE_INFINITY, phase: "dormant", enduring: false };
  }

  let episodes = 1;
  let returns = 0;
  for (let index = 1; index < times.length; index += 1) {
    const gapDays = (times[index]! - times[index - 1]!) / MS_PER_DAY;
    if (gapDays >= EPISODE_GAP_DAYS) episodes += 1;
    if (gapDays >= RETURN_DORMANT_DAYS) returns += 1;
  }
  const spanDays = (times[times.length - 1]! - times[0]!) / MS_PER_DAY;
  const quietDays = (at - times[times.length - 1]!) / MS_PER_DAY;
  const heat = heatAt(times, at);
  const heatBefore = heatAt(times, at - TREND_LOOKBACK_DAYS * MS_PER_DAY);

  const phase: TrajectoryPhase =
    quietDays >= RETURN_DORMANT_DAYS ? "dormant"
      : episodes === 1 ? "new"
        : heat >= heatBefore * 1.25 + 0.25 ? "rising"
          : heat < heatBefore * 0.8 ? "cooling"
            : "steady";

  const enduring = episodes >= ENDURING.minEpisodes && spanDays >= ENDURING.minSpanDays && returns >= ENDURING.minReturns;
  return { heat, heatBefore, episodes, returns, spanDays, quietDays, phase, enduring };
}

/**
 * Heat as 0..1 for a score: one fresh save is about a third, three fresh
 * saves are about two thirds, and it never quite reaches 1.
 */
export function heatShare(heat: number): number {
  return 1 - Math.pow(2, -Math.max(0, heat) / 1.75);
}

/**
 * THE ENDURANCE OF A THEME, NOT OF ONE PATTERN. A principle cites several
 * patterns; what must have lasted is the theme they make together, so their
 * evidence is read as one trajectory. One save can feed up to three patterns,
 * so evidence is keyed by save and each save counts once: a save cited by two
 * of a theme's patterns is one save, not two (research review, 2026-12-06).
 */
export function readThemeTrajectory(
  evidenceBySignal: readonly (readonly { inspirationId: string; at: Date }[])[],
  now: Date,
): Trajectory {
  const bySave = new Map<string, Date>();
  for (const row of evidenceBySignal.flat()) if (!bySave.has(row.inspirationId)) bySave.set(row.inspirationId, row.at);
  return readTrajectory([...bySave.values()], now);
}
