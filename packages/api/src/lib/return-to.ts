/**
 * ═══ WHERE A PROVIDER SIGN IN LANDS: AN IN-APP PATH, NEVER ANOTHER SITE ═══
 *
 * Google's and Apple's round trips carry a destination (`returnTo`) through
 * a cookie and redirect to it once the person is signed in. Accept the
 * wrong value there and sign in becomes an open redirect, at the moment the
 * person most trusts what they see. One rule for both providers, here.
 *
 * WHAT GOT THROUGH BEFORE (security review of e647fd8a): `/.//evil.com/x`
 * parses against a base to the PATHNAME `//evil.com/x`, which passed an
 * origin check made against that base; resolved again against the web's
 * origin it became `https://evil.com/x`. So:
 *
 *   1. the raw value must begin with one `/`, and parse on a base origin;
 *   2. its normalized PATHNAME (search and hash cannot move an origin, so
 *      they are left alone) may hold no control character and no
 *      backslash, and may not begin with `//` or `/\`, raw or re-normalized,
 *      at every layer of percent-decoding (`/%2F%2Fevil.com`,
 *      `/%252e%252e//evil.com`). Only well formed %XX runs are decoded; a
 *      run that is not valid UTF-8 keeps its non-ASCII bytes encoded. A
 *      lone `%` is never decoded, so `/tags/50%25off` and `/s/100%` still land;
 *   3. the FINAL redirect (`providerLanding`) is built against the web
 *      origin and must still be on it, or the person lands on `/`.
 *
 * `packages/web/src/lib/sign-in-destination.ts` holds the same code, byte
 * for byte (`test/return-to-identical.test.ts` fails when they part).
 */
export const POST_LOGIN_PATH = '/';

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

/** An in-app path (pathname, search and hash) or `/`. Never `/login`. */
export function safeReturnTo(value: string | null | undefined): string {
  if (typeof value !== 'string' || !value || value.length > 2_048 || !value.startsWith('/') || LEADS_ELSEWHERE.test(value)) return POST_LOGIN_PATH;
  try {
    const internal = 'https://waka.invalid';
    const target = new URL(value, internal);
    if (target.origin !== internal || target.pathname === '/login' || pathnameLeadsElsewhere(target.pathname)) return POST_LOGIN_PATH;
    return `${target.pathname}${target.search}${target.hash}`;
  } catch { return POST_LOGIN_PATH; }
}

/** The absolute URL a provider callback redirects to: `returnTo` on the web
    origin, and only ever on it. */
export function providerLanding(returnTo: string, webOrigin: string): string {
  const origin = new URL(webOrigin).origin;
  try {
    const target = new URL(safeReturnTo(returnTo), origin);
    if (target.origin === origin) return target.toString();
  } catch { /* the fallback below */ }
  return new URL(POST_LOGIN_PATH, origin).toString();
}
