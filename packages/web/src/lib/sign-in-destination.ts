/**
 * WHERE A VISITOR LANDS AFTER SIGNING IN — and which answers we refuse.
 *
 * Three places on /login ask the same question: the login form, the signup
 * form, and the Google button (which has to hand the destination to the API
 * so it survives the trip through Google's consent screen). All three used to
 * ask it by calling a helper defined halfway up the page component, which
 * meant the one rule here that has security consequences lived where nothing
 * could execute it.
 *
 * That rule is `safeInAppPath`. A post-sign-in destination arrives from two
 * places a visitor can influence — `location.state.from`, set by the route
 * guard when it bounces an anonymous visitor, and a `?returnTo=` query param —
 * and a destination we accept becomes a navigation we perform on a session
 * that has just been authenticated. Accept `https://elsewhere.example` there
 * and sign-in becomes an open redirect: the visitor types their password on
 * our page and arrives on someone else's, at the moment they are most primed
 * to trust what they see.
 *
 * WHY A URL PARSE RATHER THAN A STRING TEST. The obvious check is
 * `value.startsWith("/")`, and it is not enough on its own: `//evil.example`
 * starts with "/" and is a protocol-relative URL that browsers happily treat
 * as another origin. So the value is resolved against a base origin that
 * cannot exist, and anything whose resolved origin is not that base is
 * rejected. The `startsWith` test is kept as a cheap first gate, not as the
 * decision. `/login` is refused separately for a different reason — it is not
 * unsafe, it is just a loop: signing in and landing back on the sign-in page.
 *
 * `docs/architecture.md`: "A rule nobody can execute is a rule nobody has
 * checked." This file is that rule made executable.
 */

import type { Location } from "react-router-dom";

export const DEFAULT_REDIRECT = "/";

/* THE SAME RULE AS THE API'S (`packages/api/src/lib/return-to.ts`), after the
   security review of e647fd8a: `/.//evil.com` parses to the PATHNAME
   `//evil.com`, which a router or a second resolve turns into another
   origin. So the normalized pathname (only: search and hash cannot move an
   origin) may hold no control character and no backslash, and may not
   begin with `//` or `/\`, raw or re-normalized, at every layer of
   percent-decoding. Only well formed %XX runs are decoded; a run that is
   not valid UTF-8 keeps its non-ASCII bytes encoded. A lone `%` is never decoded, so
   `/tags/50%25off` and `/s/100%` still land. Identical code to the API's, held so by
   `packages/api/test/return-to-identical.test.ts`. */
const LEADS_ELSEWHERE = /^[/\\]{2}/;
const CONTROL_OR_BACKSLASH = /[\\\u0000-\u001f\u007f]/;
const UTF8 = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });
/** One layer of percent-decoding, of well formed %XX runs only. A run that is
    not valid UTF-8 keeps its non-ASCII bytes encoded (its ASCII bytes, `%2F`
    among them, are always decoded); a lone `%` is left as it is. */
function decodeValidRuns(layer: string): string {
  return layer.replace(/(?:%[0-9a-f]{2})+/gi, (run) => {
    try { return UTF8.decode(new Uint8Array(run.slice(1).split('%').map((hex) => parseInt(hex, 16)))); }
    catch { return run.replace(/%([0-7][0-9a-f])/gi, (_, hex: string) => String.fromCharCode(parseInt(hex, 16))); }
  });
}
/** Whether a normalized pathname could take a redirect off this origin. Fails CLOSED. */
function pathnameLeadsElsewhere(pathname: string): boolean {
  let layer = pathname;
  for (let step = 0; step < 4; step++) {
    if (LEADS_ELSEWHERE.test(layer) || CONTROL_OR_BACKSLASH.test(layer)) return true;
    /* `?` and `#` a decoded layer holds are escaped first, so the dot
       segments after them are resolved and checked too */
    let normalized: string;
    try { normalized = new URL(layer.replace(/\?/g, '%3F').replace(/#/g, '%23'), 'https://x.invalid').pathname; } catch { return true; }
    if (LEADS_ELSEWHERE.test(normalized) || CONTROL_OR_BACKSLASH.test(normalized)) return true;
    const next = decodeValidRuns(layer);
    if (next === layer) return false;
    layer = next;
  }
  /* still decoding after four layers: nobody links like that */
  return true;
}

export function safeInAppPath(value: unknown): string | null {
  if (typeof value !== "string" || !value.startsWith("/") || value.length > 2_048 || LEADS_ELSEWHERE.test(value)) {
    return null;
  }
  try {
    const internalOrigin = "https://waka.invalid";
    const target = new URL(value, internalOrigin);
    if (target.origin !== internalOrigin || target.pathname === "/login" || pathnameLeadsElsewhere(target.pathname)) return null;
    return `${target.pathname}${target.search}${target.hash}`;
  } catch {
    return null;
  }
}

/** The code in `/join/CODE`, or null (the API reads it the same way, `lib/program-invite.ts`). */
export function inviteIn(path: string): string | null {
  return /^\/join\/([A-Za-z0-9]{4,64})\/?(?:[?#]|$)/.exec(path)?.[1]?.toUpperCase() ?? null;
}

/**
 * Resolve the post-auth destination. Honours `location.state.from` if it
 * looks like an in-app path the route-guard set when bouncing the user to
 * /login; otherwise falls back to the home route. We refuse anything that
 * doesn't start with "/" so a malicious referrer cannot steer the user to
 * an external site after they sign in.
 *
 * A `from` that carries an `owner` is where a CONFIRMED session ended (see
 * RequireAuth): it is that account's place, so it applies only when the
 * account now signing in is that same account. `signedInAs` is null when
 * nobody is known yet (the Google button names its destination before the
 * trip), and an owned `from` is then never carried. A `from` with no owner
 * ("Switch account", an anonymous deep link) applies to whoever signs in.
 * See docs/plans/session-expiry.md.
 */
export function resolveRedirect(location: Location, signedInAs: string | null = null): string {
  const state = location.state as { from?: unknown; owner?: unknown } | null;
  const owner = typeof state?.owner === "string" ? state.owner : null;
  const from = owner === null || owner === signedInAs ? safeInAppPath(state?.from) : null;
  if (from) return from;
  const queryReturnTo = new URLSearchParams(location.search).get("returnTo");
  const returnTo = safeInAppPath(queryReturnTo);
  if (returnTo) return returnTo;
  return DEFAULT_REDIRECT;
}
