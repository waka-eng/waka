/**
 * EVERY ADMIN ADDRESS, ASKED BY EVERYBODY WHO MAY NOT.
 *
 * The addresses are read off the routers themselves, so one added tomorrow is
 * asked too. Nobody here gets an answer, and nothing is read or written for
 * them: the database handed to the routes fails the test if it is touched.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): the session, which is made by hand, and the
 * database, which must not be reached. Every gate after them is the real one.
 */
import { Hono, type MiddlewareHandler } from 'hono';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import type { getDb } from '../lib/db.js';
import type { AuthEnv } from '../lib/middleware.js';
import type { AuthenticatedSession } from '../lib/session.js';
import { createAdminAnalyticsRoutes } from './admin-analytics.js';
import { createAdminBackgroundJobsRoutes } from './admin-background-jobs.js';
import { createAdminCohortRoutes } from './admin-cohorts.js';
import { createAdminPushRoutes } from './admin-push.js';
import { createPeopleReportRoutes } from './admin-people-reports.js';
import { createAdminUsersRoutes } from './admin-users.js';

const ID = '7f0c4b9e-1f7a-4f0e-9d3c-2a6b8c1d0e5f';
const ADMIN = 'admin@example.test';

type Over = { email?: string; emailVerified?: boolean; type?: 'human' | 'agent' } & Partial<AuthenticatedSession>;
const session = ({ email = ADMIN, emailVerified = true, type = 'human', ...rest }: Over = {}): AuthenticatedSession => ({
  sessionId: ID,
  account: { id: ID, email, emailVerified },
  profile: { id: ID, accountId: ID, type, name: 'Somebody', preferredLocale: 'en-US' },
  ...rest,
});

const touched = vi.fn();
const getDatabase = (() => { touched(); throw new Error('the database was reached'); }) as unknown as typeof getDb;

/** All five admin routers, for one visitor. */
function admin(who: AuthenticatedSession): Hono<AuthEnv> {
  const authMiddleware: MiddlewareHandler<AuthEnv> = async (c, next) => { c.set('session', who); await next(); };
  const deps = { getDatabase, authMiddleware };
  const app = new Hono<AuthEnv>();
  app.onError((error, c) => c.json({ error: error.message }, 500));
  app.route('/analytics', createAdminAnalyticsRoutes(deps));
  app.route('/cohorts', createAdminCohortRoutes(deps));
  app.route('/push', createAdminPushRoutes(deps));
  app.route('/users', createAdminUsersRoutes(deps));
  app.route('/people-reports', createPeopleReportRoutes(deps));
  app.route('/background-jobs', createAdminBackgroundJobsRoutes(deps));
  return app;
}

async function ask(who: AuthenticatedSession): Promise<Record<string, number>> {
  const app = admin(who);
  const answers: Record<string, number> = {};
  for (const route of app.routes) {
    if (route.method === 'ALL' || route.path.includes('*')) continue;
    const response = await app.request(route.path.replace(/:[A-Za-z]+/g, ID), {
      method: route.method, headers: { 'Content-Type': 'application/json' }, ...(route.method === 'GET' ? {} : { body: '{}' }),
    });
    answers[`${route.method} ${route.path}`] = response.status;
  }
  return answers;
}
const others = (answers: Record<string, number>, but: number) =>
  Object.entries(answers).filter(([name, status]) => status !== (name.includes('/people-reports') ? 404 : but));

beforeAll(() => {
  vi.stubEnv('WAKA_ADMIN_EMAILS', ADMIN);
  vi.stubEnv('WAKA_ADMIN_HUB', '1');
  vi.stubEnv('WAKA_COHORTS', '1');
  vi.stubEnv('WAKA_ENABLE_ADMIN_ROUTES', 'true');
});
afterAll(() => { vi.unstubAllEnvs(); });

describe('who may not', () => {
  it.each<[string, Over]>([
    ['somebody signed in who is not on the list', { email: 'student@example.test' }],
    ['an address on the list that nobody proved is theirs', { emailVerified: false }],
    ["an admin's own agent", { type: 'agent' }],
    ["an admin's keeper key", { keyScoped: true }],
    ['a first visit not yet kept', { guest: true }],
  ])('%s: refused at every admin address, with nothing read', async (_who, over) => {
    touched.mockClear();
    const answers = await ask(session(over));
    expect(Object.keys(answers).length).toBeGreaterThan(20);
    expect(others(answers, 403)).toEqual([]);
    expect(touched).not.toHaveBeenCalled();
  });

  it('with the admin console switched off, an admin is told there is no such address', async () => {
    vi.stubEnv('WAKA_ADMIN_HUB', '0');
    vi.stubEnv('WAKA_ENABLE_ADMIN_ROUTES', 'false');
    touched.mockClear();
    expect(others(await ask(session()), 404)).toEqual([]);
    expect(touched).not.toHaveBeenCalled();
    vi.stubEnv('WAKA_ADMIN_HUB', '1');
    vi.stubEnv('WAKA_ENABLE_ADMIN_ROUTES', 'true');
  });

  it('an admin does get past every gate but the reports, so the refusals above mean something', async () => {
    touched.mockClear();
    const answers = await ask(session());
    expect(Object.entries(answers).filter(([name, status]) => !name.includes('/people-reports') && [401, 403].includes(status))).toEqual([]);
    expect(touched).toHaveBeenCalled();
  });
});
