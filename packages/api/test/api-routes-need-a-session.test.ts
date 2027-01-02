/**
 * NO API ROUTE ANSWERS WITHOUT A SESSION UNLESS IT IS LISTED HERE (security
 * review, 2026-12-27).
 *
 * Everything a person saved, said or was told sits behind `/api`. The claim
 * "a route serves a session its own profile" starts with there being a
 * session at all, and until this gate nothing enumerated the routes: a new
 * router mounted without `requireAuth` would have answered anyone.
 *
 * The gate asks the real app for every route it serves, calls each with no
 * credential, and requires 401. The routes that answer anything else are
 * listed below with why: the doors a person signs in through, the health
 * check, a public profile its owner switched on, a cohort's join page, and
 * doors that are switched off in this configuration. A new route that does
 * not ask for a session fails until somebody reads it and lists it.
 *
 * NOT SHOWN HERE: that a route with a session serves only that session's
 * profile. That is held route by route in the database suites
 * (`agent-boundary.db.test.ts`, `attachment-read.db.test.ts`,
 * `conversations.db.test.ts`, `export.db.test.ts` and the like), and for
 * what an organizer may read in `src/routes/organizer-reads.test.ts`.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): nothing. Requests go to the real app
 * in-process; a request with no credential is refused before any database
 * read, so no database is needed.
 */
import { afterAll, describe, expect, it, vi } from 'vitest';

import { app } from '../src/index.js';

/** Every route that does not answer 401 to a request with no credential. */
const OPEN: Record<string, string> = {
  'GET /api/health': 'liveness; says nothing about anyone',
  'POST /api/auth/logout': 'ends whatever session there is; with none, nothing',
  'POST /api/auth/signup': 'a sign-in door',
  'POST /api/auth/login': 'a sign-in door',
  'GET /api/auth/google/login': 'a sign-in door',
  'GET /api/auth/google/callback': 'a sign-in door',
  'GET /api/auth/callback/google': 'a sign-in door (older address)',
  'GET /api/auth/mobile/google': 'a sign-in door',
  'POST /api/auth/mobile/exchange': 'a sign-in door: trades a one-time code',
  'POST /api/auth/cli/exchange': 'a sign-in door: trades a one-time code',
  'POST /api/oauth/register': 'OAuth 2.1 Dynamic Client Registration (rate-limited, validated redirect URIs)',
  'OPTIONS /api/oauth/register': 'OAuth 2.1 CORS preflight for browser/public MCP clients',
  'GET /api/oauth/authorize': 'OAuth 2.1 authorization entry: validates client and redirects to /connect/authorize',
  'POST /api/oauth/token': 'OAuth 2.1 code + PKCE / rotating refresh token exchange (rate-limited)',
  'OPTIONS /api/oauth/token': 'OAuth 2.1 CORS preflight for browser/public MCP clients',
  'POST /api/oauth/revoke': 'OAuth 2.1 RFC 7009 token revocation (returns 200 without revealing token existence)',
  'OPTIONS /api/oauth/revoke': 'OAuth 2.1 CORS preflight for browser/public MCP clients',
  'POST /api/auth/passkey/sign-in/options': 'a sign-in door',
  'POST /api/auth/passkey/sign-in/verify': 'a sign-in door',
  'GET /api/auth/signup-admission': 'the human check before sign-up',
  'POST /api/auth/signup-admission/nonce': 'the human check before sign-up',
  'POST /api/auth/signup-admission': 'the human check before sign-up',
  'GET /api/auth/apple/config': 'a sign-in door (off unless configured)',
  'GET /api/auth/apple/login': 'a sign-in door (off unless configured)',
  'POST /api/auth/apple/callback': 'a sign-in door (off unless configured)',
  'POST /api/auth/apple/notifications': 'Apple itself, by its signature (off unless configured)',
  'POST /api/auth/apple/finish': 'a sign-in door (off unless configured)',
  'POST /api/auth/apple/nonce': 'a sign-in door (off unless configured)',
  'POST /api/auth/apple/native': 'a sign-in door (off unless configured)',
  'GET /api/auth/password-first': 'a sign-in door: answers only the browser that just proved the address, by its signed cookie',
  'POST /api/auth/password-first': 'a sign-in door: the same',
  'GET /api/auth/first-visit': 'whether a first visit is offered here; a flag',
  'POST /api/auth/guest': 'begins a first visit (off unless configured)',
  'GET /api/public/profiles/:handle': 'a profile its owner made public',
  'GET /api/groups/join/:code': 'a cohort\'s join page: its name and notice, for whoever holds the code',
  'POST /api/people/links/open': 'what a group\'s link is about and who asks, for whoever holds the link; switched off here (`WAKA_PEOPLE`)',
  'GET /api/admin/background-jobs': 'switched off here; behind a session and the operator allow-list when on',
  'GET /api/admin/background-jobs/:id': 'switched off here; behind a session and the operator allow-list when on',
  'POST /api/admin/background-jobs/:id/retry': 'switched off here; behind a session and the operator allow-list when on',
};

/* Asked for on, so what it answers is what it asks for: off, it says 404 to everybody (`reports-off.test.ts`). */
vi.stubEnv('WAKA_REPORT', '1');
afterAll(() => { vi.unstubAllEnvs(); });

const ID = '7f0c4b9e-1f7a-4f0e-9d3c-2a6b8c1d0e5f';

async function answersWithoutASession(): Promise<{ routes: number; open: string[] }> {
  const seen = new Map<string, number>();
  for (const route of app.routes) {
    if (route.method === 'ALL' || !route.path.startsWith('/api/') || route.path.includes('*')) continue;
    const name = `${route.method} ${route.path}`;
    if (seen.has(name)) continue;
    const path = route.path.replace(/:[A-Za-z]+(\{[^}]*\})?\??/g, ID);
    const response = await app.request(path, {
      method: route.method,
      headers: { 'Content-Type': 'application/json', Origin: 'http://localhost' },
      ...(route.method === 'GET' || route.method === 'HEAD' ? {} : { body: '{}' }),
    });
    seen.set(name, response.status);
  }
  return { routes: seen.size, open: [...seen].filter(([, status]) => status !== 401).map(([name]) => name).sort() };
}

describe('the API without a session', () => {
  it('answers 401 on every route that is not a listed open door', async () => {
    const { routes, open } = await answersWithoutASession();
    /* the walk saw the API, not an empty app */
    expect(routes).toBeGreaterThan(200);
    expect(open).toEqual(Object.keys(OPEN).sort());
  }, 60_000);

  it('still refuses the operator routes without a session when they are switched on', async () => {
    const { createAdminBackgroundJobsRoutes } = await import('../src/routes/admin-background-jobs.js');
    const on = createAdminBackgroundJobsRoutes({ adminGate: async (_c, next) => { await next(); } });
    expect((await on.request('/')).status).toBe(401);
  });
});
