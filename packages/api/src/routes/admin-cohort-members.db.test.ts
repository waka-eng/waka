/**
 * DB contract tests for temporary SNU manual & bulk cohort member placement
 * under `/api/admin/cohorts/:groupId/members`.
 *
 * Proves:
 * - Strict 401/403/404 auth & flag gating
 * - Single & bulk add by email: deduplication, case-insensitivity, existing
 *   members & owner preserved, guest/agent/unknown emails returned in notFound,
 *   no fake `group_consents`, idempotent under repeat requests
 * - Manually added students immediately receive that cohort's broadcast feed
 * - Member listing & removal (owner protected with 409; removal revokes feed)
 */
import { Hono, type MiddlewareHandler } from 'hono';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { createTestDatabase, type TestDatabase } from '../../test/helpers/index.js';
import type { AuthEnv } from '../lib/middleware.js';
import type { AuthenticatedSession } from '../lib/session.js';
import { createAdminCohortRoutes } from './admin-cohorts.js';
import { createListRoutes } from './lists.js';

interface Person {
  accountId: string;
  profileId: string;
  email: string;
  name: string;
  session: AuthenticatedSession;
}

const json = (body: unknown) => ({
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body),
});

let t: TestDatabase;
let seq = 0;

beforeAll(async () => {
  t = await createTestDatabase();
});

afterAll(async () => {
  await t?.cleanup();
});

beforeEach(async () => {
  await t.truncateAll();
  seq = 0;
  process.env.WAKA_ADMIN_EMAILS = 'admin@waka.im';
  process.env.WAKA_COHORTS = '1';
});

async function seedPerson(
  name: string,
  opts: { email?: string; verified?: boolean; guest?: boolean; agent?: boolean } = {},
): Promise<Person> {
  seq += 1;
  const email = opts.email ?? `person-${seq}@example.test`;
  const type = opts.agent ? 'agent' : 'human';
  const verifiedAt = opts.verified === false ? null : new Date().toISOString();
  const guestExpires = opts.guest ? new Date(Date.now() + 86_400_000).toISOString() : null;
  const [account] = await t.sql`
    INSERT INTO accounts (email, email_verified_at, guest_expires_at)
    VALUES (${email}, ${verifiedAt}, ${guestExpires})
    RETURNING id`;
  const [profile] = await t.sql`
    INSERT INTO profiles (account_id, type, name)
    VALUES (${account!.id}, ${type}, ${name})
    RETURNING id`;
  const [sessionRow] = await t.sql`
    INSERT INTO sessions (profile_id, token_hash, expires_at)
    VALUES (${profile!.id}, ${`acm-hash-${seq}`}, now() + interval '1 hour')
    RETURNING id`;
  return {
    accountId: account!.id as string,
    profileId: profile!.id as string,
    email,
    name,
    session: {
      sessionId: sessionRow!.id as string,
      account: {
        id: account!.id as string,
        email,
        emailVerified: opts.verified !== false,
      },
      profile: {
        id: profile!.id as string,
        accountId: account!.id as string,
        type,
        name,
        preferredLocale: 'en-US',
      },
      ...(opts.guest ? { guest: true as const } : {}),
    },
  };
}

function appFor(
  person: Person | null,
  opts: { hubOn?: boolean; cohortsOn?: boolean } = {},
): Hono<AuthEnv> {
  const authMiddleware: MiddlewareHandler<AuthEnv> = async (c, next) => {
    if (!person) return c.json({ error: 'Authentication required' }, 401);
    c.set('session', person.session);
    await next();
  };

  const app = new Hono<AuthEnv>();
  app.route(
    '/api/admin/cohorts',
    createAdminCohortRoutes({
      getDatabase: () => t.db as never,
      authMiddleware,
      hubAvailable: () => opts.hubOn ?? true,
      cohortsOn: () => opts.cohortsOn ?? true,
    }),
  );
  app.route(
    '/api/lists',
    createListRoutes({
      getDatabase: () => t.db as never,
      authMiddleware,
      cohortsOn: () => opts.cohortsOn ?? true,
    }),
  );
  return app;
}

describe('/api/admin/cohorts/:groupId/members', () => {
  it('enforces 401, 403, and 404 auth and flag gates', async () => {
    const admin = await seedPerson('Admin', { email: 'admin@waka.im' });
    const regular = await seedPerson('Student', { email: 'student@snu.ac.kr' });
    const created = await appFor(admin).request('/api/admin/cohorts', json({ name: 'SNU 2027', timezone: 'Asia/Seoul' }));
    expect(created.status).toBe(201);
    const { cohort } = (await created.json()) as { cohort: { id: string } };

    expect((await appFor(null).request(`/api/admin/cohorts/${cohort.id}/members`)).status).toBe(401);
    expect((await appFor(regular).request(`/api/admin/cohorts/${cohort.id}/members`)).status).toBe(403);
    expect(
      (await appFor(regular).request(`/api/admin/cohorts/${cohort.id}/members`, json({ emails: ['student@snu.ac.kr'] }))).status,
    ).toBe(403);
    expect((await appFor(admin, { hubOn: false }).request(`/api/admin/cohorts/${cohort.id}/members`)).status).toBe(404);
    expect((await appFor(admin, { cohortsOn: false }).request(`/api/admin/cohorts/${cohort.id}/members`)).status).toBe(404);
    expect((await appFor(admin).request('/api/admin/cohorts/00000000-0000-4000-8000-000000000000/members')).status).toBe(404);
    expect((await appFor(admin).request(`/api/admin/cohorts/${cohort.id}/members`, json({ emails: [] }))).status).toBe(400);
    expect((await appFor(admin).request(`/api/admin/cohorts/${cohort.id}/members`, json({ emails: ['not-an-email'] }))).status).toBe(400);
  });

  it('bulk adds existing human accounts without user confirmation, exposes cohort broadcasts immediately, and supports removal while protecting owner', async () => {
    const admin = await seedPerson('Admin', { email: 'admin@waka.im' });
    const alice = await seedPerson('Alice', { email: 'alice@snu.ac.kr' });
    const bob = await seedPerson('Bob', { email: 'Bob@SNU.ac.kr' });
    const guest = await seedPerson('Guest', { email: 'guest@snu.ac.kr', guest: true });
    const agent = await seedPerson('Agent', { email: 'agent@snu.ac.kr', agent: true });

    const created = await appFor(admin).request('/api/admin/cohorts', json({ name: 'SNU January', timezone: 'Asia/Seoul' }));
    expect(created.status).toBe(201);
    const { cohort } = (await created.json()) as { cohort: { id: string } };

    const broadcastRes = await appFor(admin).request(
      '/api/admin/cohorts/broadcast',
      json({
        requestId: '11111111-2222-4333-8444-555555555555',
        groupIds: [cohort.id],
        title: 'Day 1 Highlights',
        items: [{ kind: 'text', body: 'Make ambition portable.' }],
        publish: true,
      }),
    );
    expect(broadcastRes.status).toBe(201);

    const feedBefore = await appFor(alice).request('/api/lists/items');
    expect(feedBefore.status).toBe(200);
    expect(((await feedBefore.json()) as { shared: unknown[] }).shared).toHaveLength(0);

    const addRes = await appFor(admin).request(
      `/api/admin/cohorts/${cohort.id}/members`,
      json({
        emails: [
          'ALICE@snu.ac.kr',
          'alice@snu.ac.kr',
          'bob@snu.ac.kr',
          'admin@waka.im',
          guest.email,
          agent.email,
          'nobody@snu.ac.kr',
        ],
      }),
    );
    expect(addRes.status).toBe(200);
    const addBody = (await addRes.json()) as {
      added: Array<{ profileId: string; email: string; name: string }>;
      alreadyIn: Array<{ profileId: string; email: string; name: string }>;
      notFound: string[];
      people: number;
    };
    expect(addBody.added.map((p) => p.profileId)).toEqual([alice.profileId, bob.profileId]);
    expect(addBody.alreadyIn.map((p) => p.profileId)).toEqual([admin.profileId]);
    expect(addBody.notFound).toEqual([guest.email, agent.email, 'nobody@snu.ac.kr']);
    expect(addBody.people).toBe(2);

    const consentRows = await t.sql`SELECT * FROM group_consents WHERE group_id = ${cohort.id}`;
    expect(consentRows).toHaveLength(0);
    const joinEvents = await t.sql`
      SELECT profile_id, kind FROM group_membership_events WHERE group_id = ${cohort.id} AND kind = 'joined'`;
    expect(joinEvents).toHaveLength(3);

    const repeatRes = await appFor(admin).request(
      `/api/admin/cohorts/${cohort.id}/members`,
      json({ emails: ['alice@snu.ac.kr', 'bob@snu.ac.kr'] }),
    );
    expect(repeatRes.status).toBe(200);
    const repeatBody = (await repeatRes.json()) as typeof addBody;
    expect(repeatBody.added).toHaveLength(0);
    expect(repeatBody.alreadyIn.map((p) => p.profileId)).toEqual([alice.profileId, bob.profileId]);
    const joinEventsAfter = await t.sql`
      SELECT profile_id FROM group_membership_events WHERE group_id = ${cohort.id} AND kind = 'joined'`;
    expect(joinEventsAfter).toHaveLength(3);

    const feedAfter = await appFor(alice).request('/api/lists/items');
    expect(feedAfter.status).toBe(200);
    const feedAfterJson = (await feedAfter.json()) as { shared: Array<{ body: string; groupName: string }> };
    expect(feedAfterJson.shared).toHaveLength(1);
    expect(feedAfterJson.shared[0]).toMatchObject({ body: 'Make ambition portable.', groupName: 'SNU January' });

    const listRes = await appFor(admin).request(`/api/admin/cohorts/${cohort.id}/members`);
    expect(listRes.status).toBe(200);
    const listJson = (await listRes.json()) as {
      cohort: { id: string; people: number };
      members: Array<{ profileId: string; role: string; email: string; consented: boolean }>;
    };
    expect(listJson.cohort.people).toBe(2);
    expect(listJson.members).toHaveLength(3);
    expect(listJson.members[0]!.role).toBe('owner');
    expect(listJson.members[0]!.profileId).toBe(admin.profileId);
    expect(listJson.members.filter((m) => m.role === 'member').every((m) => m.consented === false)).toBe(true);

    const delOwner = await appFor(admin).request(`/api/admin/cohorts/${cohort.id}/members/${admin.profileId}`, {
      method: 'DELETE',
    });
    expect(delOwner.status).toBe(409);

    const delAlice = await appFor(admin).request(`/api/admin/cohorts/${cohort.id}/members/${alice.profileId}`, {
      method: 'DELETE',
    });
    expect(delAlice.status).toBe(200);
    expect(await delAlice.json()).toEqual({ removed: true, people: 1 });

    const leftEvents = await t.sql`
      SELECT profile_id FROM group_membership_events WHERE group_id = ${cohort.id} AND kind = 'left'`;
    expect(leftEvents).toHaveLength(1);
    expect(leftEvents[0]!.profile_id).toBe(alice.profileId);

    const feedRemoved = await appFor(alice).request('/api/lists/items');
    expect(((await feedRemoved.json()) as { shared: unknown[] }).shared).toHaveLength(0);

    const delAgain = await appFor(admin).request(`/api/admin/cohorts/${cohort.id}/members/${alice.profileId}`, {
      method: 'DELETE',
    });
    expect(delAgain.status).toBe(404);
  });
});
