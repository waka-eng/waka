/**
 * ═══ HOW LONG "KEPT" STAYS (design E4) ═══════════════════════════════════
 *
 * The creature's other lines are a whisper and go after four seconds. "Kept"
 * carries two acts worth reaching for (Talk about it, See all) and, for a
 * screenshot, the words the server reads AFTER the save — a read that takes
 * a few seconds to land. So it stays twenty seconds, and while the words are
 * still being read it waits for them, up to half a minute; once they land
 * it still gives them four seconds to be read. Past the cap the words are
 * not lost: they are on the saved note.
 */
export const LINE_STAY_MS = 4_000;
/* Twenty seconds since the save became a question (founder meeting,
   2026-11-20): an invitation to talk has to stay long enough to be taken. */
export const KEPT_STAY_MS = 20_000;
export const KEPT_WORDS_CAP_MS = 30_000;

/* ═══ HOW LONG "SAVED" WAITS FOR ITS REACTION (founder, 2026-11-28;
   lengthened 2026-12-06) ═══════════════════════════════════════════════
   The save itself asked for one line back. It used to be looked for for
   three seconds only, while "Saved" stood twenty: a model call that took
   four missed, and the person saw the generic "Saved" nearly every time
   (journeys audit, 2026-12-06). Now the bubble keeps looking for most of
   the time it stands: every 400ms at first, for the fast call, then
   gently less often, up to fifteen seconds. A screenshot or a link is read
   by the server first, so it starts slower over the same span. The server
   says "none" once no line will come, and the looking stops at once. */
const REACTION_POLL_MS = 400;
const REACTION_FAST_MS = 3_000;
const REACTION_WAIT_MS = 15_000;

/** The pauses between looks for a save's reaction, in order. */
export function reactionLooks(media: boolean): number[] {
  const waits: number[] = [];
  let total = 0;
  if (!media) for (; total + REACTION_POLL_MS <= REACTION_FAST_MS; total += REACTION_POLL_MS) waits.push(REACTION_POLL_MS);
  for (let wait = 600; total + wait <= REACTION_WAIT_MS; total += wait, wait = Math.min(2_500, Math.round(wait * 1.35))) waits.push(wait);
  return waits;
}

/** Milliseconds left for the bubble, from when it began saying what it says. */
export function bubbleStayMs(input: { kept: boolean; waitingForWords: boolean; elapsedMs: number }): number {
  if (!input.kept) return LINE_STAY_MS;
  if (input.waitingForWords) return Math.max(0, KEPT_WORDS_CAP_MS - input.elapsedMs);
  return Math.max(LINE_STAY_MS, KEPT_STAY_MS - input.elapsedMs);
}

/** How much of a save "Saved" shows when no line came: its opening, cut at a word. */
const KEPT_OPENING_CHARS = 90;

/** The save's own opening words, whitespace folded, cut at a word with "…". */
export function keptOpening(text: string): string {
  const folded = text.replace(/\s+/g, ' ').trim();
  if (folded.length <= KEPT_OPENING_CHARS) return folded;
  const cut = folded.slice(0, KEPT_OPENING_CHARS);
  const space = cut.lastIndexOf(' ');
  return `${(space > KEPT_OPENING_CHARS / 2 ? cut.slice(0, space) : cut).replace(/[\s,.;:!?]+$/u, '')}…`;
}
