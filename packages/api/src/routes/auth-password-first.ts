/**
 * `/api/auth/password-first`: Google or Apple proved an address whose account
 * was made with a password, and that browser (or the installed app) waits
 * (`lib/password-first.ts` says why, and what holds the state).
 *
 *   GET   what the page needs: which provider, the address just proven, and
 *         whether there is a seat in a program to lose by going on without.
 *   POST  `{ password }` finishes with everything kept; `{ without: true }`
 *         finishes as an unproven password always has.
 *
 * Whoever holds no waiting state is told one thing, `begin_again`, whatever
 * accounts exist. No session is read, so none is taken for proof.
 */
import { Hono, type Context } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { getCookie } from 'hono/cookie';
import { z } from 'zod';

import { verifyPassword, wantsSecureCookie } from '../lib/auth.js';
import { getDb } from '../lib/db.js';
import { issueBrowserSession } from '../lib/first-visit.js';
import { buildLoginDeviceCookie, judgeLoginThrottle, LOGIN_DEVICE_COOKIE_NAME, mintLoginDeviceCredential, readLoginDeviceCredential, readLoginThrottle,
  readRequestOrigin, recordLoginFailure, resolveLoginSource } from '../lib/login-throttle.js';
import { expectedMobileAppId, issueMobileCode, mobileCallback } from '../lib/mobile-handoff.js';
import { appWaiting, browserWaiting, dropWaiting, finishWaiting, hasASeat, passwordToCheck, type Checked } from '../lib/password-first.js';
import { wakeCommittedBackgroundJobs } from '../lib/queue.js';
import { providerLanding } from '../lib/return-to.js';
import { mintMobileSession } from './auth-mobile.js';
import { passwordRequestRefusal } from './auth-password.js';

const webOrigin = () => process.env.PUBLIC_WEB_URL ?? process.env.WEB_URL ?? process.env.VITE_WEB_URL ?? 'http://localhost:5173';
/* the password's own bound is bcrypt's and the sign-in door's; this only keeps a body small */
const answerSchema = z.union([
  z.object({ password: z.string().min(1).max(1_024), waiting: z.string().max(4_096).optional() }).strict(),
  z.object({ without: z.literal(true), waiting: z.string().max(4_096).optional() }).strict(),
]);

export const passwordFirstRoutes = new Hono();
passwordFirstRoutes.use('*', async (c, next) => {
  c.header('Cache-Control', 'no-store, private');
  await next();
});

function beginAgain(c: Context): Response {
  dropWaiting(c);
  return c.json({ error: 'That sign-in is no longer waiting. Begin again.', code: 'begin_again' }, 410);
}

passwordFirstRoutes.get('/', async (c) => {
  const waiting = await browserWaiting(c);
  if (!waiting || !await passwordToCheck(getDb(), waiting)) return beginAgain(c);
  return c.json({ provider: waiting.provider, email: waiting.email, inProgram: await hasASeat(getDb(), waiting) });
});

passwordFirstRoutes.post('/', bodyLimit({ maxSize: 8_192, onError: (c) => c.json({ error: 'Request is too large' }, 413) }), async (c) => {
  const refused = passwordRequestRefusal(c);
  if (refused) return refused;
  const parsed = answerSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json({ error: 'Invalid sign-in request' }, 400);
  const answer = parsed.data;
  const waiting = answer.waiting !== undefined ? await appWaiting(answer.waiting, expectedMobileAppId()) : await browserWaiting(c);
  if (!waiting) return beginAgain(c);
  const db = getDb();

  let checked: Checked | null = null;
  if ('password' in answer) {
    const passwordHash = await passwordToCheck(db, waiting);
    if (!passwordHash) return beginAgain(c);
    /* THE SIGN-IN DOOR'S OWN LIMITS: a wrong answer here is a failed sign in
       at this address, and tries used up there are used up here. */
    const reading = await readLoginThrottle(db, { identifier: waiting.email, source: resolveLoginSource(readRequestOrigin(c)),
      deviceId: readLoginDeviceCredential(getCookie(c, LOGIN_DEVICE_COOKIE_NAME), waiting.email) });
    const verdict = judgeLoginThrottle(reading);
    if (verdict.refused) {
      c.header('Retry-After', String(verdict.retryAfterSeconds));
      return c.json({ error: 'Too many sign-in attempts. Wait a few minutes and try again.' }, 429);
    }
    if (!await verifyPassword(answer.password, passwordHash)) {
      await recordLoginFailure(db, reading);
      return c.json({ error: 'That is not the password', code: 'incorrect_password' }, 401);
    }
    checked = { passwordHash, reading };
  }

  if (waiting.app) {
    const app = waiting.app;
    const session = await finishWaiting(db, waiting, checked, (tx, profileId) => mintMobileSession(tx, profileId, waiting.email, app));
    if (!session) return beginAgain(c);
    if (!checked) await wakeCommittedBackgroundJobs();
    return c.json(session);
  }

  const profileId = await finishWaiting(db, waiting, checked, async (tx, id) => {
    if (!waiting.binding) await issueBrowserSession(c, { profileId: id, email: waiting.email }, tx);
    return id;
  });
  if (!profileId) return beginAgain(c);
  /* introductions this ended hand their partners a match pass, as turning them off does */
  if (!checked) await wakeCommittedBackgroundJobs();
  dropWaiting(c);
  if (waiting.binding) return c.json({ next: mobileCallback(waiting.binding, { code: await issueMobileCode(profileId, waiting.binding) }) });
  if (checked) c.header('Set-Cookie', buildLoginDeviceCookie(mintLoginDeviceCredential(waiting.email), { secure: wantsSecureCookie() }), { append: true });
  return c.json({ next: providerLanding(waiting.returnTo, webOrigin()) });
});
