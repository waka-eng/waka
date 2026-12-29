/**
 * WHAT THE FILM OF A SEASON IS MADE OF, the same on both sides
 * (docs/goals/a-report-about-me.md): the lines of theirs the person picks from. The
 * API finds them (`api/src/lib/report-lines.ts`). Nothing here says how it looks,
 * and nothing of the browser is here, so both can read it.
 */
/** `lately` where no season may be named: the tropics, and until their device has said which way seasons run. */
export type ReportSeason = "winter" | "spring" | "summer" | "autumn" | "lately";
export interface FilmLine {
  /** The inspiration it is cut from, word for word. */
  from: string;
  words: string;
  /** Null where the rules are not sure, and then nothing is said over it. */
  kind: "place" | "said" | null;
  /** That inspiration's own photo, where it may be shown unasked. */
  photo: string | null;
  /** Somebody else is named in it: asked about before it is shared, never decided for them. */
  ask: "someone" | null;
  /** Plainly a want of theirs that has not happened. */
  want: boolean;
}
export interface FilmLines {
  season: ReportSeason;
  /** A hard stretch of late: the film waits to be asked for, and is never offered. */
  quiet: boolean;
  /** At most 24, what they want first and then best first. Nothing is chosen for them, and nothing is kept of the asking. */
  lines: FilmLine[];
}
