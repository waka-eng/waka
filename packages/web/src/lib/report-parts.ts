/**
 * WHAT A REPORT IS MADE OF: the pages as data, the same on both sides. The API
 * settles them (`api/src/lib/report-pages.ts`), and whatever is made to be seen,
 * still or moving, is made of these. Nothing here says how it looks, and
 * nothing of the browser is here, so both can read it.
 */
/** `lately` where no season may be named: the tropics, and until their device has said which way seasons run. */
export type ReportSeason = "winter" | "spring" | "summer" | "autumn" | "lately";
export type ReportPage =
  | { kind: "poster"; title: string; name: string; season: ReportSeason; /** Up to three things of theirs, in their words. */ things: readonly string[] }
  | { kind: "work"; name: string; line?: string }
  | { kind: "turn"; then: string; now: string }
  | { kind: "want"; thing: string }
  | { kind: "pair"; one: string; other: string };

/** The two that disagree are the private side: shown to the person, never offered for posting. */
export const MAY_BE_POSTED: Record<ReportPage["kind"], boolean> = { poster: true, work: true, turn: true, want: true, pair: false };

/** Where a page's words sit, by the name of the field that holds them (`things0`…). */
export type ReportSlot = "title" | "things0" | "things1" | "things2" | "name" | "line" | "then" | "now" | "thing" | "one" | "other";
/** The words that make the page what it is: without one of them there is no page. */
export const HOLDS_UP: Record<ReportPage["kind"], readonly ReportSlot[]> = { poster: ["title"], work: ["name"], turn: ["then", "now"], want: ["thing"], pair: ["one", "other"] };

/** Somebody other than the person may be on it: named in its words, or whoever posted it. Asked about before it is shared, and never decided for them. */
export type ReportAsk = "someone" | "post";
/** A page as the app is given it. */
export interface ReportPageShown {
  place: number;
  page: ReportPage;
  /** The words as they were saved, by slot, where the person has put something else on the page. */
  asSaved: Partial<Record<ReportSlot, string>>;
  photo: string | null;
  ask: ReportAsk | null;
  /** Taken out by them. It stays here, so it can be put back. */
  out: boolean;
}
/** A line of theirs that goes by. `kind` is null where the rules are not sure, and then nothing is said over it. */
export interface FilmCredit { words: string; kind: "place" | "said" | null; /** Its own photo, where it may be shown unasked. */ photo: string | null }
/** The film of their season, as words. */
export interface ReportFilm {
  season: ReportSeason;
  /** Up to six, in the order they go by: those with no kind, then places, then what was said, each short to long. */
  credits: FilmCredit[];
  /** The last scene: a want of theirs that has not happened, word for word. Null: they are asked for one, and nothing stands in for it. */
  scene: string | null;
}
export interface ReportShown {
  /** `none`: never made. `making`: the writer is at it, and `pages` are what stands meanwhile. */
  state: "none" | "making" | "ready";
  pages: ReportPageShown[];
  /** What else the title can be, theirs every one. */
  titles: Array<{ words: string; ask: ReportAsk | null }>;
  /** The one thing that would give them more pages. */
  missing: "words" | "photo" | null;
  /** They have saved something since. */
  more: boolean;
  /** A hard stretch of late: what is made of it waits to be asked for, and is never offered. */
  quiet: boolean;
  film: ReportFilm;
}
export interface ReportPhotoChoice { id: string; ask: ReportAsk | null }
