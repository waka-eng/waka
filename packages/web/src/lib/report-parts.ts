/**
 * WHAT A REPORT IS MADE OF: the pages as data, the same on both sides. The API
 * settles them (`api/src/lib/report-pages.ts`) and the web draws them
 * (`report-page.ts`). Nothing of the browser is here, so both can read it.
 */
export type ReportSeason = "winter" | "spring" | "summer" | "autumn";
export type ReportPage =
  | { kind: "poster"; title: string; name: string; season: ReportSeason; /** Up to three things of theirs, in their words. */ things: readonly string[] }
  | { kind: "work"; name: string; line?: string }
  | { kind: "turn"; then: string; now: string }
  | { kind: "want"; thing: string }
  | { kind: "pair"; one: string; other: string };

/** The two that disagree are the private side: shown to the person, never offered for posting. */
export const MAY_BE_POSTED: Record<ReportPage["kind"], boolean> = { poster: true, work: true, turn: true, want: true, pair: false };
