/**
 * ═══ HOME IS ASKED FOR WHILE THE DOOR IS STILL BEING CHECKED ═════════════
 *
 * Opening the app asked who the person is, waited for the answer, and only
 * then asked for home's own code and for the reading under its line, so each
 * trip there and back was waited for in turn. On a device where someone is
 * already known, home's code and that reading now leave with the first
 * question.
 *
 * NOTHING IS SHOWN SOONER THAN IT MAY BE. The guard still waits for the
 * server's answer about the session. The remembered profile is only a guess
 * at which reading to ask for: the server decides, by the session's own
 * cookie, whether that profile may be read. What comes back is held in
 * memory for the page that opens, handed over once, to that profile alone;
 * for anyone else, or a moment later, it is dropped and asked for again.
 */
import { fetchTopOfMind, type ApiTopOfMind } from './api/top-of-mind';

interface Ahead { profileId: string; at: number; reading: Promise<ApiTopOfMind | null> }
let held: Ahead | null = null;
/** The page follows within moments; anything older is another visit's. */
const FRESH_MS = 10_000;

export function readHomeAhead(profileId: string): void {
  const reading = fetchTopOfMind({ profile: profileId });
  /* Nobody may be listening yet; the page asks again when this failed. */
  reading.catch(() => undefined);
  held = { profileId, at: Date.now(), reading };
}

/** The page's side: what was already asked for, once, or the page's own ask. */
export async function takeHomeReading(profileId: string | undefined, ask: () => Promise<ApiTopOfMind | null>): Promise<ApiTopOfMind | null> {
  const found = held;
  held = null;
  if (!found || found.profileId !== profileId || Date.now() - found.at > FRESH_MS) return ask();
  return found.reading.catch(ask);
}
