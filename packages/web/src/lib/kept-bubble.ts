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

/* ═══ HOW LONG "SAVED" WAITS FOR ITS REACTION (founder, 2026-11-28) ═══
   The save itself asked for one line back. The bubble looks for it every
   400ms for three seconds after the save lands: long enough for one fast
   model call, short enough that "Saved" never reads as a spinner. Past that
   it stays "Saved"; a late line is still kept for a chat opened on it. */
const REACTION_POLL_MS = 400;
const REACTION_WAIT_MS = 3_000;
/* A screenshot or a link with no words of its own is read by the server
   first (a few seconds), so its line comes later: up to fifteen seconds,
   looking less often as the wait grows. */
const MEDIA_REACTION_WAIT_MS = 15_000;

/** The pauses between looks for a save's reaction, in order. */
export function reactionLooks(media: boolean): number[] {
  if (!media) return Array.from({ length: Math.floor(REACTION_WAIT_MS / REACTION_POLL_MS) }, () => REACTION_POLL_MS);
  const waits: number[] = [];
  for (let wait = 600, total = 0; total + wait <= MEDIA_REACTION_WAIT_MS; total += wait, wait = Math.min(2_500, Math.round(wait * 1.35))) waits.push(wait);
  return waits;
}

/** Milliseconds left for the bubble, from when it began saying what it says. */
export function bubbleStayMs(input: { kept: boolean; waitingForWords: boolean; elapsedMs: number }): number {
  if (!input.kept) return LINE_STAY_MS;
  if (input.waitingForWords) return Math.max(0, KEPT_WORDS_CAP_MS - input.elapsedMs);
  return Math.max(LINE_STAY_MS, KEPT_STAY_MS - input.elapsedMs);
}
