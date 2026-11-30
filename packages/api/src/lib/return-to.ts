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
 * origin it became `https://evil.com/x`. So the rule is now checked twice:
 *
 *   1. the raw value is refused when it holds a control character (a tab
 *      or newline a URL parser strips), a backslash (which parsers read as
 *      a slash), or does not begin with exactly one `/`;
 *   2. its normalized pathname, and that pathname percent-decoded, must not
 *      begin with `//` or `/\` (`/%2F%2Fevil.com` decodes to one);
 *   3. and the FINAL redirect (`providerLanding`) is built against the web
 *      origin and must still be on it, or the person lands on `/`.
 */
export const POST_LOGIN_PATH = '/';

function decodedFully(value: string): string | null {
  let current = value;
  for (let i = 0; i < 4; i++) {
    let next: string;
    try { next = decodeURIComponent(current); } catch { return null; }
    if (next === current) return current;
    current = next;
  }
  return null;
}
const leadsElsewhere = (path: string) => /^[/\\]{2}/.test(path) || /[\\\u0000-\u001f\u007f]/.test(path);

/** An in-app path (pathname, search and hash) or `/`. Never `/login`. */
export function safeReturnTo(value: string | null | undefined): string {
  if (typeof value !== 'string' || !value || value.length > 2_048) return POST_LOGIN_PATH;
  if (!value.startsWith('/') || leadsElsewhere(value)) return POST_LOGIN_PATH;
  try {
    const internal = 'https://waka.invalid';
    const target = new URL(value, internal);
    if (target.origin !== internal || target.pathname === '/login') return POST_LOGIN_PATH;
    const decoded = decodedFully(target.pathname);
    if (decoded === null || leadsElsewhere(target.pathname) || leadsElsewhere(decoded)) return POST_LOGIN_PATH;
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
