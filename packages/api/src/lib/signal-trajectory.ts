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
 *   HEAT (y): every save counts 1 and halves every two weeks or so (the
 *   person's own clock, `personalHalfLifeDays`), with a slow season-long
 *   clock beside it to tell building from fading. It
 *   answers "is this on your mind now?" A burst SHOULD read hot: it is what is
 *   on your mind. Heat leads top of mind.
 *
 *   ENDURANCE (x): how many separate EPISODES the pattern has come back in
 *   (saves closer than EPISODE_GAP_DAYS are one episode, so one night down a
 *   rabbit hole is one), across how many days, and how many times it RETURNED
 *   after going quiet for RETURN_DORMANT_DAYS while the person kept saving
 *   other things (`RETURN_GUARD`). It answers "is this you, or this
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

/** Heat halves this often by default: two weeks, so a month-old save is a
    quarter. A person's own clock is `personalHalfLifeDays`. */
export const HEAT_HALF_LIFE_DAYS = 14;
/** The slow clock beside it: what has been building over a season. */
export const SLOW_HALF_LIFE_DAYS = 75;
/** Saves closer together than this are one episode. */
export const EPISODE_GAP_DAYS = 3;
/** A gap this long, then a save, may be a return (and see `RETURN_GUARD`). */
export const RETURN_DORMANT_DAYS = 21;
/** Asleep only after this long, or three of its own usual gaps if longer. */
export const DORMANT_MIN_DAYS = 60;

/**
 * A RETURN IS A FORGETTING, NOT A HOLIDAY (research review, 2026-12-06:
 * docs/craft/wow-moments-research.md, "the time-axis module"). A month away
 * from the app would otherwise mint a return on every pattern touched after
 * it, and returns gate principles. So a gap counts only when it is long for
 * THIS pattern (a few of its own usual gaps between episodes) and the person
 * kept saving other things through it.
 */
export const RETURN_GUARD = { ownGapMultiple: 3, otherSavesDuringGap: 3, otherEpisodesDuringGap: 2 } as const;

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
  /** Several episodes, and the fast clock is well above what the slow one
      expects: it is building now. */
  | "rising"
  /** Fed at about its usual rate. */
  | "steady"
  /** The fast clock has fallen well below the slow one's expectation. */
  | "cooling"
  /** Quiet for several of its own usual gaps while the person kept saving
      other things: asleep, not gone. */
  | "dormant";

export interface Trajectory {
  /** Σ 2^(−age/halfLife) over saves dated at or before now (the fast clock). */
  heat: number;
  /** The same on the slow clock (SLOW_HALF_LIFE_DAYS). */
  slowHeat: number;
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

export interface TrajectoryContext {
  /** Every save the person made (any pattern), for "kept saving other things".
      Without it a return needs only the gap, and nothing is called asleep
      for want of knowing whether the person was away. */
  allSavesAt?: readonly Date[];
  /** The fast clock's half-life; HEAT_HALF_LIFE_DAYS by default. */
  halfLifeDays?: number;
}

function heatAt(times: readonly number[], at: number, halfLifeDays: number): number {
  let heat = 0;
  for (const time of times) {
    if (time > at) continue;
    heat += Math.pow(2, -(at - time) / MS_PER_DAY / halfLifeDays);
  }
  return heat;
}

function median(values: readonly number[]): number | null {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

/** Start times of the episodes among sorted save times. */
function episodeStarts(times: readonly number[]): number[] {
  const starts: number[] = [];
  for (let index = 0; index < times.length; index += 1) {
    if (index === 0 || (times[index]! - times[index - 1]!) / MS_PER_DAY >= EPISODE_GAP_DAYS) starts.push(times[index]!);
  }
  return starts;
}

/** Whether the person kept saving other things strictly inside (from, to). */
function activeBetween(all: readonly number[], own: ReadonlySet<number>, from: number, to: number): boolean {
  const others = all.filter(time => time > from && time < to && !own.has(time));
  return others.length >= RETURN_GUARD.otherSavesDuringGap && episodeStarts(others).length >= RETURN_GUARD.otherEpisodesDuringGap;
}

/**
 * THE PERSON'S OWN CLOCK. Someone who saves once a month would see nearly
 * every pattern near zero on a two-week clock, so heat runs at six of their
 * usual gaps between saves, between one week and one month.
 */
export function personalHalfLifeDays(allSavesAt: readonly Date[]): number {
  const times = allSavesAt.map(date => date.getTime()).filter(Number.isFinite).sort((a, b) => a - b);
  const gaps: number[] = [];
  for (let index = 1; index < times.length; index += 1) gaps.push((times[index]! - times[index - 1]!) / MS_PER_DAY);
  const usual = median(gaps);
  if (usual === null || times.length < 5) return HEAT_HALF_LIFE_DAYS;
  return Math.min(30, Math.max(7, 6 * usual));
}

/** The two readings of one pattern, from the dates its evidence was saved. */
export function readTrajectory(evidenceAt: readonly Date[], now: Date, context: TrajectoryContext = {}): Trajectory {
  const at = now.getTime();
  const halfLife = context.halfLifeDays ?? HEAT_HALF_LIFE_DAYS;
  const times = evidenceAt.map((date) => date.getTime()).filter((time) => Number.isFinite(time) && time <= at).sort((a, b) => a - b);
  if (times.length === 0) {
    return { heat: 0, slowHeat: 0, episodes: 0, returns: 0, spanDays: 0, quietDays: Number.POSITIVE_INFINITY, phase: "dormant", enduring: false };
  }
  const all = context.allSavesAt?.map(date => date.getTime()).filter(time => Number.isFinite(time) && time <= at).sort((a, b) => a - b);
  const own = new Set(times);

  const starts = episodeStarts(times);
  const episodes = starts.length;
  /* The gap before each episode, against the usual gaps before it. */
  let returns = 0;
  const gapsSoFar: number[] = [];
  for (let index = 1; index < starts.length; index += 1) {
    const previousEnd = times.filter(time => time < starts[index]!).at(-1)!;
    const gapDays = (starts[index]! - previousEnd) / MS_PER_DAY;
    const usual = median(gapsSoFar);
    const longForIt = gapDays >= RETURN_DORMANT_DAYS && (usual === null || gapDays >= RETURN_GUARD.ownGapMultiple * usual);
    if (longForIt && (!all || activeBetween(all, own, previousEnd, starts[index]!))) returns += 1;
    gapsSoFar.push(gapDays);
  }
  const spanDays = (times[times.length - 1]! - times[0]!) / MS_PER_DAY;
  const quietDays = (at - times[times.length - 1]!) / MS_PER_DAY;
  const heat = heatAt(times, at, halfLife);
  const slowHeat = heatAt(times, at, SLOW_HALF_LIFE_DAYS);

  /* Fast against what the slow clock expects: read a steady daily rate off
     the slow clock since the first save, then ask what heat that rate would
     give on the fast clock. About 1 when fed steadily, above when building,
     below when fading, and fair to a pattern younger than a season. */
  const ageDays = Math.max(1, (at - times[0]!) / MS_PER_DAY);
  const steadyHeat = (halfLifeDays: number) => halfLifeDays / Math.LN2 * (1 - Math.pow(2, -ageDays / halfLifeDays));
  const rate = slowHeat / steadyHeat(SLOW_HALF_LIFE_DAYS);
  const ratio = rate > 0 ? heat / (rate * steadyHeat(halfLife)) : 0;
  const usualGap = median(gapsSoFar);
  const asleepAfter = Math.max(DORMANT_MIN_DAYS, RETURN_GUARD.ownGapMultiple * (usualGap ?? 0));
  const asleep = quietDays >= asleepAfter && (!all ? true : activeBetween(all, own, times[times.length - 1]!, at + 1));
  const phase: TrajectoryPhase =
    asleep ? "dormant"
      : episodes === 1 ? "new"
        : ratio >= 1.5 ? "rising"
          : ratio < 0.5 ? "cooling"
            : "steady";

  const enduring = episodes >= ENDURING.minEpisodes && spanDays >= ENDURING.minSpanDays && returns >= ENDURING.minReturns;
  return { heat, slowHeat, episodes, returns, spanDays, quietDays, phase, enduring };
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
  context: TrajectoryContext = {},
): Trajectory {
  const bySave = new Map<string, Date>();
  for (const row of evidenceBySignal.flat()) if (!bySave.has(row.inspirationId)) bySave.set(row.inspirationId, row.at);
  return readTrajectory([...bySave.values()], now, context);
}
