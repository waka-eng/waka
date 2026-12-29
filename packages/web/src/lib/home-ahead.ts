/**
 * ═══ HOME IS ASKED FOR WHILE THE DOOR IS STILL BEING CHECKED ═════════════
 *
 * Opening the app asked who the person is, waited for the answer, and only
 * then asked for home's own code and for the reading under its line, so each
 * trip there and back was waited for in turn. On a device where someone is
 * already known, home's code and that reading now leave with the first
 * question. So do the first page of their inspirations and their patterns
 * (2026-12-28): home draws nothing until that page is in, and on a slow phone
 * it was one more trip, begun only after the session's answer.
 *
 * NOTHING IS SHOWN SOONER THAN IT MAY BE. The guard still waits for the
 * server's answer about the session. The remembered profile is only a guess
 * at which reading to ask for: the server decides, by the session's own
 * cookie, whether that profile may be read. What comes back is held in
 * memory for the page that opens, handed over once, to that profile alone;
 * for anyone else, or a moment later, it is dropped and asked for again.
 */
import { fetchInspirationPage, type ApiInspirationPage } from './api/inspirations';
import { fetchSignals, type ApiSignal } from './api/signals';
import { fetchTopOfMind, type ApiTopOfMind } from './api/top-of-mind';
import { standingId } from './lines-read';

/** How many home asks for first; the page and the early ask must be one question. */
export const HOME_FIRST_PAGE = 50;
export const HOME_PATTERNS = 200;

interface Parts { reading: ApiTopOfMind | null; inspirations: ApiInspirationPage; patterns: ApiSignal[] }
type Held = { [Part in keyof Parts]?: Promise<Parts[Part]> };
let held: { profileId: string; at: number; parts: Held } | null = null;
/** The page follows within moments; anything older is another visit's. */
const FRESH_MS = 10_000;

/** Each names the profile, so what comes back is that profile's or nothing. */
export function readHomeAhead(profileId: string): void {
  const parts: Held = {
    reading: fetchTopOfMind({ profile: profileId, stands: standingId(profileId) }),
    inspirations: fetchInspirationPage({ profile: profileId, limit: HOME_FIRST_PAGE, includeCategories: true }),
    patterns: fetchSignals({ profile: profileId, limit: HOME_PATTERNS, includeInspirationIds: true }),
  };
  /* Nobody may be listening yet; the page asks again when one failed. */
  for (const part of Object.values(parts)) part?.catch(() => undefined);
  held = { profileId, at: Date.now(), parts };
}

/** The page's side: what was already asked for, once, or the page's own ask.
    Another profile's page, or a late one, drops all of it. */
export async function takeAhead<Part extends keyof Parts>(part: Part, profileId: string | undefined, ask: () => Promise<Parts[Part]>): Promise<Parts[Part]> {
  if (held && (held.profileId !== profileId || Date.now() - held.at > FRESH_MS)) held = null;
  const found = held?.parts[part] as Promise<Parts[Part]> | undefined;
  if (!found) return ask();
  delete held!.parts[part];
  return found.catch(ask);
}
