/**
 * AN ANSWER GOES OUT PACKED (a slow phone, 2026-12-28). Every file of the app
 * is packed on its way to a phone, by the edge; an API answer was not, because
 * the edge packs only what it may keep and it may keep none of these. So home's
 * list, patterns and principles crossed a crowded hall's network four times
 * larger than they are.
 *
 * Only whole JSON and text answers, and only ones big enough to be worth it. An
 * answer about signing in is never packed: it can hold a session's own token, and
 * the length of a packed answer says something of what is in it.
 */
import { gzip } from 'node:zlib';
import { promisify } from 'node:util';
import type { MiddlewareHandler } from 'hono';

const pack = promisify(gzip);
/** Under this the packed answer saves no packet. */
export const WORTH_PACKING = 1_000;

const takesGzip = (header: string | undefined) => (header ?? '').split(',').some((one) => {
  const [name, ...rest] = one.trim().toLowerCase().split(/\s*;\s*/);
  return name === 'gzip' && !rest.some((part) => /^q=0(?:\.0*)?$/.test(part));
});

export const smallerAnswers: MiddlewareHandler = async (c, next) => {
  await next();
  const res = c.res;
  if (!res.body || c.req.method === 'HEAD' || c.req.path.startsWith('/api/auth')) return;
  if (res.headers.has('Content-Encoding') || !/^(?:application\/json|text\/(?:plain|markdown))\b/i.test(res.headers.get('Content-Type') ?? '')) return;
  if (!takesGzip(c.req.header('Accept-Encoding'))) return;
  const whole = new Uint8Array(await res.arrayBuffer());
  const { status } = res, headers = new Headers(res.headers), packs = whole.byteLength >= WORTH_PACKING;
  if (packs) { headers.set('Content-Encoding', 'gzip'); headers.delete('Content-Length'); }
  c.res = undefined;
  c.res = new Response(packs ? new Uint8Array(await pack(whole, { level: 6 })) : whole, { status, headers });
};
