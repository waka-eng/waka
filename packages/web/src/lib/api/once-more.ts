/**
 * A HALL OPENS THE APP TOGETHER, AND SOME OF THEM ARE TURNED AWAY AT THE GATE
 * (2026-12-30).
 *
 * The host lets a set number of requests be answered at one moment. One over it
 * is turned away with a 429 before any of our code has run, and home alone has
 * six or seven open at once. The place is free again a second or two later, and
 * the page said "Can't reach WAKA right now", or left a part of itself out for
 * the whole visit. So a read turned away there waits a moment and is asked ONCE
 * more. Turned away again, the page is told, and does what it always did.
 *
 * THREE THINGS MAKE THAT SAFE.
 *  - Only the addresses below. Each was looked at: its answer writes no line and
 *    asks no model (`once-more.db.test.ts` in the API holds them to it). What is
 *    not named here is never asked twice, and a new read is not named by itself.
 *    TWO READS LEAVE A LINE that they were read, and home is not home without
 *    them. They are asked again after a 429 alone: there our code never ran, so
 *    the line is still one. A 503 may have reached it, and ends there. So it does
 *    for a search of their inspirations: with few words found, it asks a model.
 *  - Only the host's refusal. What our own server refuses comes with its reason
 *    in `error`, and that was an answer.
 *    A press is never asked again by itself: signing up, its human check and a
 *    yes to an invitation say what happened, and the next press is theirs.
 *  - Once. A full house asked again and again only stays full.
 *
 * The wait is as long as a function takes to start: shorter, and the same crowd
 * is still standing there. It is uneven, so they do not come back together.
 */
const ID = '[0-9a-f-]{36}';
/** After `/api`. The API's own test reads this list. */
export const ONCE_MORE_READS: readonly string[] = [
  '/auth/me', '/auth/apple/config',
  '/inspirations', '/inspirations/still', '/inspirations/pair-to-find', '/inspirations/reactions/unsaid',
  `/inspirations/${ID}`, `/inspirations/${ID}/reaction`, `/inspirations/${ID}/processing`, `/inspirations/${ID}/close`,
  '/top-of-mind/past', '/principles/status', '/hunch', '/introductions', '/brought-back', '/lists/items', '/conversations/last',
  '/groups', '/groups/join/[^/]+', `/groups/${ID}/moments`, `/groups/${ID}/tonight`, `/groups/${ID}/groupings`,
];
/** After `/api`: reads that leave a line, and only where nothing of ours heard the first. */
export const ONCE_MORE_IF_UNHEARD: readonly string[] = ['/top-of-mind', '/signals'];
const at = (paths: readonly string[]) => paths.map((path) => new RegExp(`/api${path}$`));
const READS = at(ONCE_MORE_READS), LEAVE_A_LINE = at(ONCE_MORE_IF_UNHEARD);

/** At least this long, and at most half as long again and a little. */
export const ONCE_MORE_MS = 1_500, ONCE_MORE_UNEVEN_MS = 1_000;

export function mayAskOnceMore(url: string, method = 'GET', status = 429): boolean {
  if (method.toUpperCase() !== 'GET' || status !== 429 && status !== 503) return false;
  const path = url.replace(/^https?:\/\/[^/]+/, '').replace(/[?#].*$/, '');
  if (status === 503 && /[?&]q=[^&#]/.test(url)) return false;
  return [...READS, ...status === 429 ? LEAVE_A_LINE : []].some((read) => read.test(path));
}

/** Nobody of ours answered: our own refusals say why, in `error`. */
async function turnedAway(response: Response): Promise<boolean> {
  const said = await response.clone().json().catch(() => null) as { error?: unknown } | null;
  return typeof said?.error !== 'string';
}

const pause = (signal?: AbortSignal | null) => new Promise<void>((resolve, reject) => {
  const left = () => { clearTimeout(timer); reject(signal!.reason); };
  const timer = setTimeout(() => { signal?.removeEventListener('abort', left); resolve(); }, ONCE_MORE_MS + Math.random() * ONCE_MORE_UNEVEN_MS);
  if (signal?.aborted) left(); else signal?.addEventListener('abort', left, { once: true });
});

/** The answer, or the second one where the host had no place for the first. */
export async function onceMore(response: Response, url: string, init: RequestInit, ask: () => Promise<Response>): Promise<Response> {
  if (!mayAskOnceMore(url, init.method, response.status) || !await turnedAway(response)) return response;
  await pause(init.signal);
  return ask();
}
