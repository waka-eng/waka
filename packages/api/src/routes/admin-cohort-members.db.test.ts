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
import { createCohort, ADMIN_BULK_ADD_MAX_EMAILS, joinCohort, listCohortsFor } from '../lib/cohorts.js';
import type { AuthEnv } from '../lib/middleware.js';
import type { AuthenticatedSession } from '../lib/session.js';
import { createAdminCohortRoutes } from './admin-cohorts.js';
import { createCohortRoutes } from './cohorts.js';
import { COHORT_NOTICE_VERSION } from '../lib/cohort-notice.js';
import { programInvitedTo } from '../lib/program-invite.js';
import { createAdminUsersRoutes } from './admin-users.js';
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
    '/api/admin/users',
    createAdminUsersRoutes({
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
  it('enforces 401, 403 (including unseated admin), 404 (rooms, pods, flags off), and 400 gates', async () => {
    process.env.WAKA_ADMIN_EMAILS = 'admin@waka.im,other-admin@waka.im';
    const admin = await seedPerson('Admin', { email: 'admin@waka.im' });
    const unseatedAdmin = await seedPerson('Other Admin', { email: 'other-admin@waka.im' });
    const regular = await seedPerson('Student', { email: 'student@snu.ac.kr' });
    const guest = await seedPerson('Guest', { email: 'guest-caller@snu.ac.kr', guest: true });
    const agent = await seedPerson('Agent', { email: 'agent-caller@snu.ac.kr', agent: true });

    const created = await appFor(admin).request('/api/admin/cohorts', json({ name: 'SNU 2027', timezone: 'Asia/Seoul' }));
    expect(created.status).toBe(201);
    const { cohort } = (await created.json()) as { cohort: { id: string } };

    // Seed a non-cohort group and a child pod to prove non-cohort group IDs return 404 on every route
    const [plainGroup] = await t.sql`
      INSERT INTO groups (name, join_code, created_by_profile_id, kind)
      VALUES ('Plain Group', 'GRP001', ${admin.profileId}, 'room')
      RETURNING id`;
    const [pod] = await t.sql`
      INSERT INTO groups (name, join_code, created_by_profile_id, kind, parent_group_id)
      VALUES ('Pod', 'POD001', ${admin.profileId}, 'pod', ${cohort.id})
      RETURNING id`;

    expect((await appFor(null).request(`/api/admin/cohorts/${cohort.id}/members`)).status).toBe(401);
    expect((await appFor(regular).request(`/api/admin/cohorts/${cohort.id}/members`)).status).toBe(403);
    expect(
      (await appFor(regular).request(`/api/admin/cohorts/${cohort.id}/members`, json({ emails: ['student@snu.ac.kr'] }))).status,
    ).toBe(403);
    expect((await appFor(guest).request(`/api/admin/cohorts/${cohort.id}/members`)).status).toBe(403);
    expect((await appFor(agent).request(`/api/admin/cohorts/${cohort.id}/members`)).status).toBe(403);

    // Unseated verified admin is refused with 403 seat_required so no unrecorded read can occur
    const unseatedGet = await appFor(unseatedAdmin).request(`/api/admin/cohorts/${cohort.id}/members`);
    expect(unseatedGet.status).toBe(403);
    expect((await unseatedGet.json()) as { code: string }).toMatchObject({ code: 'seat_required' });
    const unseatedPost = await appFor(unseatedAdmin).request(
      `/api/admin/cohorts/${cohort.id}/members`,
      json({ emails: ['student@snu.ac.kr'] }),
    );
    expect(unseatedPost.status).toBe(403);
    const unseatedDel = await appFor(unseatedAdmin).request(
      `/api/admin/cohorts/${cohort.id}/members/${regular.profileId}`,
      { method: 'DELETE' },
    );
    expect(unseatedDel.status).toBe(403);
    expect(await t.sql`SELECT * FROM group_read_ledger`).toHaveLength(0);

    // Flags off refuse GET, POST, and DELETE with 404
    for (const opts of [{ hubOn: false }, { cohortsOn: false }]) {
      expect((await appFor(admin, opts).request(`/api/admin/cohorts/${cohort.id}/members`)).status).toBe(404);
      expect(
        (await appFor(admin, opts).request(`/api/admin/cohorts/${cohort.id}/members`, json({ emails: ['student@snu.ac.kr'] }))).status,
      ).toBe(404);
      expect(
        (await appFor(admin, opts).request(`/api/admin/cohorts/${cohort.id}/members/${regular.profileId}`, { method: 'DELETE' })).status,
      ).toBe(404);
    }

    // Unknown, non-cohort group, and pod IDs all return 404 on GET, POST, and DELETE
    for (const badId of ['00000000-0000-4000-8000-000000000000', plainGroup!.id as string, pod!.id as string]) {
      expect((await appFor(admin).request(`/api/admin/cohorts/${badId}/members`)).status).toBe(404);
      expect(
        (await appFor(admin).request(`/api/admin/cohorts/${badId}/members`, json({ emails: ['student@snu.ac.kr'] }))).status,
      ).toBe(404);
      expect(
        (await appFor(admin).request(`/api/admin/cohorts/${badId}/members/${regular.profileId}`, { method: 'DELETE' })).status,
      ).toBe(404);
    }

    // Empty, all-invalid, and >200 batches return 400 (with invalid list echoed)
    expect((await appFor(admin).request(`/api/admin/cohorts/${cohort.id}/members`, json({ emails: [] }))).status).toBe(400);
    const allBad = await appFor(admin).request(`/api/admin/cohorts/${cohort.id}/members`, json({ emails: ['not-an-email', 'a..b@snu.ac.kr'] }));
    expect(allBad.status).toBe(400);
    expect(await allBad.json()).toMatchObject({ code: 'invalid', invalid: ['not-an-email', 'a..b@snu.ac.kr'] });
    const tooMany = Array.from({ length: ADMIN_BULK_ADD_MAX_EMAILS + 1 }, (_, i) => `u${i}@snu.ac.kr`);
    expect((await appFor(admin).request(`/api/admin/cohorts/${cohort.id}/members`, json({ emails: tooMany }))).status).toBe(400);
  });

  it('bulk adds existing human accounts, writes read ledger, preserves partial batches, lets placed members consent later, and removes atomically with kind=removed', async () => {
    process.env.WAKA_ADMIN_EMAILS = 'admin@waka.im,co-admin@waka.im';
    const admin = await seedPerson('Admin', { email: 'admin@waka.im' });
    const coAdmin = await seedPerson('CoAdmin', { email: 'co-admin@waka.im' });
    const alice = await seedPerson('Alice', { email: 'alice@snu.ac.kr', verified: true });
    const bob = await seedPerson('', { email: 'Bob@SNU.ac.kr', verified: false });
    const guest = await seedPerson('Guest', { email: 'guest@snu.ac.kr', guest: true });
    const agent = await seedPerson('Agent', { email: 'agent@snu.ac.kr', agent: true });

    const created = await appFor(admin).request('/api/admin/cohorts', json({ name: 'SNU January', timezone: 'Asia/Seoul' }));
    expect(created.status).toBe(201);
    const { cohort } = (await created.json()) as { cohort: { id: string; joinCode: string } };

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

    // Partial malformed entries NEVER reject the valid entries in a bulk batch
    const addRes = await appFor(admin).request(
      `/api/admin/cohorts/${cohort.id}/members`,
      json({
        emails: [
          'ALICE@snu.ac.kr',
          'alice@snu.ac.kr',
          'bob@snu.ac.kr\u200B',
          'admin@waka.im',
          'co-admin@waka.im',
          guest.email,
          agent.email,
          'nobody@snu.ac.kr',
          'bad..email@snu.ac.kr',
        ],
      }),
    );
    expect(addRes.status).toBe(200);
    const addBody = (await addRes.json()) as {
      added: Array<{ profileId: string; email: string; name: string; verified: boolean }>;
      alreadyIn: Array<{ profileId: string; email: string; name: string; verified: boolean }>;
      notFound: string[];
      invalid: string[];
      people: number;
    };
    expect(addBody.added).toEqual([
      { profileId: alice.profileId, email: 'alice@snu.ac.kr', name: 'Alice', verified: true },
      { profileId: bob.profileId, email: 'Bob@SNU.ac.kr', name: '', verified: false },
      { profileId: coAdmin.profileId, email: 'co-admin@waka.im', name: 'CoAdmin', verified: true },
    ]);
    expect(addBody.alreadyIn.map((p) => p.profileId)).toEqual([admin.profileId]);
    expect(addBody.notFound).toEqual([guest.email, agent.email, 'nobody@snu.ac.kr']);
    expect(addBody.invalid).toEqual(['bad..email@snu.ac.kr']);
    expect(addBody.people).toBe(3);

    // Read ledger MUST have recorded admin's read of alice, bob, and coAdmin (never self!)
    const ledgerAfterPost = await t.sql`
      SELECT read_profile_id, reader_profile_id, reader_seat, door
      FROM group_read_ledger
      WHERE group_id = ${cohort.id}
      ORDER BY read_profile_id`;
    expect(ledgerAfterPost).toHaveLength(3);
    expect(ledgerAfterPost.every((r) => r.reader_profile_id === admin.profileId && r.reader_seat === 'organizer' && r.door === 'admin_members')).toBe(true);
    expect(ledgerAfterPost.map((r) => r.read_profile_id).sort()).toEqual([alice.profileId, bob.profileId, coAdmin.profileId].sort());

    // Seated co-admin reading GET /:groupId/members writes reader_seat = 'member'
    const coAdminList = await appFor(coAdmin).request(`/api/admin/cohorts/${cohort.id}/members`);
    expect(coAdminList.status).toBe(200);
    const coAdminLedger = await t.sql`
      SELECT read_profile_id, reader_seat, door
      FROM group_read_ledger
      WHERE group_id = ${cohort.id} AND reader_profile_id = ${coAdmin.profileId}`;
    expect(coAdminLedger).toHaveLength(3);
    expect(coAdminLedger.every((r) => r.reader_seat === 'member' && r.door === 'admin_members')).toBe(true);

    // No fake group_consents were created
    expect(await t.sql`SELECT * FROM group_consents WHERE group_id = ${cohort.id}`).toHaveLength(0);

    // Placed student shows consented=false in listCohortsFor and CAN accept the notice later via joinCohort
    const aliceCohortsBefore = await listCohortsFor(t.db as never, alice.profileId, cohort.joinCode);
    expect(aliceCohortsBefore).toHaveLength(1);
    expect(aliceCohortsBefore[0]!.consented).toBe(false);
    const lateConsent = await joinCohort(t.db as never, {
      code: cohort.joinCode,
      profileId: alice.profileId,
      noticeVersion: COHORT_NOTICE_VERSION,
      locale: 'en-US',
    });
    expect(lateConsent).toMatchObject({ ok: true, groupId: cohort.id, alreadyMember: false });
    const aliceCohortsAfter = await listCohortsFor(t.db as never, alice.profileId, cohort.joinCode);
    expect(aliceCohortsAfter[0]!.consented).toBe(true);
    // Re-joining after consenting says alreadyMember: true and doesn't duplicate consent
    const repeatConsent = await joinCohort(t.db as never, {
      code: cohort.joinCode,
      profileId: alice.profileId,
      noticeVersion: COHORT_NOTICE_VERSION,
      locale: 'en-US',
    });
    expect(repeatConsent).toMatchObject({ ok: true, alreadyMember: true });
    expect(await t.sql`SELECT * FROM group_consents WHERE group_id = ${cohort.id} AND profile_id = ${alice.profileId}`).toHaveLength(1);

    // Overlapping concurrent bulk adds cannot deadlock or create duplicate seats/events
    const carol = await seedPerson('Carol', { email: 'carol@snu.ac.kr' });
    const dana = await seedPerson('Dana', { email: 'dana@snu.ac.kr' });
    const [r1, r2] = await Promise.all([
      appFor(admin).request(`/api/admin/cohorts/${cohort.id}/members`, json({ emails: ['carol@snu.ac.kr', 'dana@snu.ac.kr'] })),
      appFor(admin).request(`/api/admin/cohorts/${cohort.id}/members`, json({ emails: ['dana@snu.ac.kr', 'carol@snu.ac.kr'] })),
    ]);
    expect(r1.status).toBe(200);
    expect(r2.status).toBe(200);
    const joinEventsForCarolDana = await t.sql`
      SELECT profile_id FROM group_membership_events
      WHERE group_id = ${cohort.id} AND kind = 'joined' AND profile_id IN (${carol.profileId}, ${dana.profileId})`;
    expect(joinEventsForCarolDana).toHaveLength(2);

    // Manually added student immediately sees broadcasts
    const feedAfter = await appFor(alice).request('/api/lists/items');
    expect(feedAfter.status).toBe(200);
    const feedAfterJson = (await feedAfter.json()) as { shared: Array<{ body: string; groupName: string }> };
    expect(feedAfterJson.shared).toHaveLength(1);
    expect(feedAfterJson.shared[0]).toMatchObject({ body: 'Make ambition portable.', groupName: 'SNU January' });

    // GET roster returns ISO timestamps, verified flags, consented flags, owner first
    const listRes = await appFor(admin).request(`/api/admin/cohorts/${cohort.id}/members`);
    expect(listRes.status).toBe(200);
    const listJson = (await listRes.json()) as {
      cohort: { id: string; people: number };
      members: Array<{ profileId: string; role: string; email: string; consented: boolean; verified: boolean; joinedAt: string }>;
    };
    expect(listJson.cohort.people).toBe(5);
    expect(listJson.members[0]!.role).toBe('owner');
    expect(listJson.members.every((m) => /^\d{4}-\d{2}-\d{2}T.*Z$/.test(m.joinedAt))).toBe(true);
    expect(listJson.members.find((m) => m.profileId === alice.profileId)).toMatchObject({ consented: true, verified: true });
    expect(listJson.members.find((m) => m.profileId === bob.profileId)).toMatchObject({ consented: false, verified: false });

    // Owner cannot be removed (409)
    expect(
      (await appFor(admin).request(`/api/admin/cohorts/${cohort.id}/members/${admin.profileId}`, { method: 'DELETE' })).status,
    ).toBe(409);

    // Give Alice a shared save and a child pod seat, then remove her concurrently twice ->
    // exactly one 200 and one 404, exactly one kind='removed' event, consent withdrawn, pod & save cleared!
    const [insp] = await t.sql`
      INSERT INTO inspirations (profile_id, text) VALUES (${alice.profileId}, 'Shared note') RETURNING id`;
    await t.sql`
      INSERT INTO group_inspirations (group_id, inspiration_id, profile_id)
      VALUES (${cohort.id}, ${insp!.id}, ${alice.profileId})`;
    const [pod] = await t.sql`
      INSERT INTO groups (name, join_code, created_by_profile_id, kind, parent_group_id)
      VALUES ('SNU Pod 1', 'SNUPOD', ${admin.profileId}, 'pod', ${cohort.id}) RETURNING id`;
    await t.sql`
      INSERT INTO group_members (group_id, profile_id, role) VALUES (${pod!.id}, ${alice.profileId}, 'member')`;

    const [del1, del2] = await Promise.all([
      appFor(admin).request(`/api/admin/cohorts/${cohort.id}/members/${alice.profileId}`, { method: 'DELETE' }),
      appFor(admin).request(`/api/admin/cohorts/${cohort.id}/members/${alice.profileId}`, { method: 'DELETE' }),
    ]);
    expect([del1.status, del2.status].sort()).toEqual([200, 404]);

    const removedEvents = await t.sql`
      SELECT kind FROM group_membership_events WHERE group_id = ${cohort.id} AND profile_id = ${alice.profileId} AND kind <> 'joined'`;
    expect(removedEvents.map((r) => r.kind)).toEqual(['removed']);
    expect(await t.sql`SELECT * FROM group_inspirations WHERE group_id = ${cohort.id} AND profile_id = ${alice.profileId}`).toHaveLength(0);
    expect(await t.sql`SELECT * FROM group_members WHERE group_id = ${pod!.id} AND profile_id = ${alice.profileId}`).toHaveLength(0);
    const withdrawn = await t.sql`
      SELECT withdrawn_at FROM group_consents WHERE group_id = ${cohort.id} AND profile_id = ${alice.profileId}`;
    expect(withdrawn[0]!.withdrawn_at).not.toBeNull();

    // Removed student no longer sees broadcasts, and can be cleanly re-added
    const feedRemoved = await appFor(alice).request('/api/lists/items');
    expect(((await feedRemoved.json()) as { shared: unknown[] }).shared).toHaveLength(0);

    const reAdd = await appFor(admin).request(`/api/admin/cohorts/${cohort.id}/members`, json({ emails: ['alice@snu.ac.kr'] }));
    expect(reAdd.status).toBe(200);
    expect(((await reAdd.json()) as typeof addBody).added.map((p) => p.profileId)).toEqual([alice.profileId]);
  });

  it('supports GET /api/admin/users directory search/filters/pagination without polluting group_read_ledger and POST profileIds placement', async () => {
    const admin = await seedPerson('Admin', { email: 'admin@waka.im' });
    const regular = await seedPerson('Regular', { email: 'regular@snu.ac.kr' });
    const alice = await seedPerson('Alice Kim', { email: 'alice_100%@snu.ac.kr' });
    const bob = await seedPerson('Bob Park', { email: 'bob@snu.ac.kr', verified: false });
    const carol = await seedPerson('Carol Lee', { email: 'carol@snu.ac.kr' });
    const guest = await seedPerson('Guest User', { email: 'guest@snu.ac.kr', guest: true });
    const agent = await seedPerson('Agent Profile', { email: 'agent@snu.ac.kr', agent: true });

    // Backdate Carol so `recent` filter (last 7d) excludes her cleanly
    await t.sql`UPDATE accounts SET created_at = now() - interval '15 days' WHERE id = ${carol.accountId}`;
    // Give Alice private memory to ensure directory never exposes it
    await t.sql`INSERT INTO inspirations (profile_id, text) VALUES (${alice.profileId}, 'Private thought never exposed')`;

    const c1Res = await appFor(admin).request('/api/admin/cohorts', json({ name: 'SNU January', timezone: 'Asia/Seoul' }));
    const { cohort: c1 } = (await c1Res.json()) as { cohort: { id: string } };
    const c2Res = await appFor(admin).request('/api/admin/cohorts', json({ name: 'Founders Winter', timezone: 'Asia/Seoul' }));
    const { cohort: c2 } = (await c2Res.json()) as { cohort: { id: string } };

    // Auth / flag gates on GET /api/admin/users
    expect((await appFor(null).request('/api/admin/users')).status).toBe(401);
    expect((await appFor(regular).request('/api/admin/users')).status).toBe(403);
    expect((await appFor(guest).request('/api/admin/users')).status).toBe(403);
    expect((await appFor(agent).request('/api/admin/users')).status).toBe(403);
    expect((await appFor(admin, { hubOn: false }).request('/api/admin/users')).status).toBe(404);
    expect((await appFor(admin, { cohortsOn: false }).request('/api/admin/users')).status).toBe(404);
    expect((await appFor(admin).request('/api/admin/users?filter=bogus')).status).toBe(400);
    expect((await appFor(admin).request('/api/admin/users?cursor=not-valid')).status).toBe(400);

    // Seat Alice in c2 only so cohort badges & filters are exercised
    await appFor(admin).request(`/api/admin/cohorts/${c2.id}/members`, json({ profileIds: [alice.profileId] }));
    // Clear ledger to assert GET /api/admin/users writes ZERO ledger lines for unrelated accounts
    const ledgerBefore = await t.sql`SELECT count(*)::int AS c FROM group_read_ledger`;

    // All human non-guest users (excludes guest & agent)
    const allRes = await appFor(admin).request('/api/admin/users?filter=all');
    expect(allRes.status).toBe(200);
    const allBody = (await allRes.json()) as {
      users: Array<{ profileId: string; email: string; name: string; verified: boolean; cohorts: Array<{ id: string; name: string }> }>;
      nextCursor: string | null;
      totalMatching: number;
    };
    expect(allBody.totalMatching).toBe(5);
    expect(allBody.users.map((u) => u.profileId)).not.toContain(guest.profileId);
    expect(allBody.users.map((u) => u.profileId)).not.toContain(agent.profileId);
    // Minimal payload check — no private text leaks
    expect(JSON.stringify(allBody)).not.toContain('Private thought never exposed');
    expect(allBody.users.find((u) => u.profileId === alice.profileId)?.cohorts).toEqual([
      { id: c2.id, name: 'Founders Winter', role: 'member' },
    ]);

    // Ledger count unchanged after browsing global directory!
    const ledgerAfter = await t.sql`SELECT count(*)::int AS c FROM group_read_ledger`;
    expect(ledgerAfter[0]!.c).toBe(ledgerBefore[0]!.c);

    // Escaped wildcard search (`100%`) matches Alice only
    const searchRes = await appFor(admin).request('/api/admin/users?q=100%25');
    const searchBody = (await searchRes.json()) as typeof allBody;
    expect(searchBody.users.map((u) => u.profileId)).toEqual([alice.profileId]);

    // Unverified filter matches Bob only
    const unverifiedRes = await appFor(admin).request('/api/admin/users?filter=unverified');
    expect(((await unverifiedRes.json()) as typeof allBody).users.map((u) => u.profileId)).toEqual([bob.profileId]);

    // Recent filter excludes 15-day-old Carol
    const recentRes = await appFor(admin).request('/api/admin/users?filter=recent');
    expect(((await recentRes.json()) as typeof allBody).users.map((u) => u.profileId)).not.toContain(carol.profileId);

    // Unassigned filter excludes admin (owner of c1/c2) and alice (member of c2)
    const unassignedRes = await appFor(admin).request('/api/admin/users?filter=unassigned');
    const unassignedIds = ((await unassignedRes.json()) as typeof allBody).users.map((u) => u.profileId).sort();
    expect(unassignedIds).toEqual([regular.profileId, bob.profileId, carol.profileId].sort());

    // not_in_cohort excludes admin (owner of c1) but includes alice (only in c2)
    const notInC1Res = await appFor(admin).request(`/api/admin/users?filter=not_in_cohort&cohortId=${c1.id}`);
    const notInC1Ids = ((await notInC1Res.json()) as typeof allBody).users.map((u) => u.profileId).sort();
    expect(notInC1Ids).toEqual([regular.profileId, alice.profileId, bob.profileId, carol.profileId].sort());

    // Cursor pagination (limit=2) returns all 5 users with zero duplicates or gaps
    // Nobody is passed over where two accounts were made within one thousandth of a second (2026-12-31)
    const made = new Date(Date.now() - 60_000).toISOString().slice(0, -1);
    for (const [n, one] of [admin, regular, alice, bob].entries()) await t.sql`UPDATE accounts SET created_at = ${`${made}${900 - n * 200}Z`}::timestamptz WHERE id = ${one.accountId}`;
    const seenIds: string[] = [];
    let cursor: string | null = null;
    for (let guard = 0; guard < 10; guard += 1) {
      const url = cursor ? `/api/admin/users?limit=2&cursor=${encodeURIComponent(cursor)}` : '/api/admin/users?limit=2';
      const pageRes = await appFor(admin).request(url);
      expect(pageRes.status).toBe(200);
      const page = (await pageRes.json()) as typeof allBody;
      seenIds.push(...page.users.map((u) => u.profileId));
      cursor = page.nextCursor;
      if (!cursor) break;
    }
    expect(new Set(seenIds).size).toBe(5);
    expect(seenIds).toHaveLength(5);

    // POST profileIds placement into c1: adds Alice + Bob, preserves admin owner in alreadyIn,
    // puts guest/unknown UUID in notFound, puts malformed string in invalid, records read ledger
    const missingUuid = '00000000-0000-4000-8000-000000000099';
    const placeRes = await appFor(admin).request(
      `/api/admin/cohorts/${c1.id}/members`,
      json({
        profileIds: [
          alice.profileId,
          alice.profileId,
          bob.profileId,
          admin.profileId,
          guest.profileId,
          agent.profileId,
          missingUuid,
          'not-a-uuid',
        ],
      }),
    );
    expect(placeRes.status).toBe(200);
    const placeBody = (await placeRes.json()) as {
      added: Array<{ profileId: string }>;
      alreadyIn: Array<{ profileId: string }>;
      notFound: string[];
      invalid: string[];
      people: number;
    };
    expect(placeBody.added.map((p) => p.profileId).sort()).toEqual([alice.profileId, bob.profileId].sort());
    expect(placeBody.alreadyIn.map((p) => p.profileId)).toEqual([admin.profileId]);
    expect(placeBody.notFound.sort()).toEqual([guest.profileId, agent.profileId, missingUuid].sort());
    expect(placeBody.invalid).toEqual(['not-a-uuid']);
    expect(placeBody.people).toBe(2);

    // No fake group_consents created, and read ledger recorded for Alice & Bob in c1
    expect(await t.sql`SELECT * FROM group_consents WHERE group_id = ${c1.id}`).toHaveLength(0);
    const c1Ledger = await t.sql`
      SELECT read_profile_id FROM group_read_ledger
      WHERE group_id = ${c1.id} AND reader_profile_id = ${admin.profileId} AND door = 'admin_members'`;
    expect(c1Ledger.map((r) => r.read_profile_id).sort()).toEqual([alice.profileId, bob.profileId].sort());

    // Admin directory reads MUST have been audit-logged in admin_directory_reads
    const auditRows = await t.sql`
      SELECT actor_profile_id, filter, had_query, result_count
      FROM admin_directory_reads
      WHERE actor_profile_id = ${admin.profileId}`;
    expect(auditRows.length).toBeGreaterThanOrEqual(5);
    expect(auditRows.some((r) => r.filter === 'not_in_cohort')).toBe(true);
    expect(auditRows.some((r) => r.had_query === true)).toBe(true);
  });
});

describe('PUT /api/admin/cohorts/:groupId/join-link', () => {
  const link = (person: Person | null, id: string, open: unknown) => appFor(person).request(`/api/admin/cohorts/${id}/join-link`,
    { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ open }) });
  const student = (person: Person | null) => {
    const app = new Hono<AuthEnv>();
    app.route('/api/groups', createCohortRoutes({ getDatabase: () => t.db as never, available: () => true,
      authMiddleware: async (c, next) => { if (!person) return c.json({ error: 'Authentication required' }, 401); c.set('session', person.session); await next(); } }));
    return app;
  };
  const join = (person: Person, code: string) => student(person).request('/api/groups/join', json({ code, noticeVersion: COHORT_NOTICE_VERSION, locale: 'ko-KR' }));

  it('stops new people and nobody else, and opens the same link again', async () => {
    process.env.WAKA_ADMIN_EMAILS = 'admin@waka.im';
    process.env.WAKA_COHORTS = '1';
    const admin = await seedPerson('Admin', { email: 'admin@waka.im' });
    const inside = await seedPerson('지원', { email: 'in@snu.ac.kr' }), placed = await seedPerson('Placed', { email: 'placed@snu.ac.kr' }), late = await seedPerson('Late', { email: 'late@snu.ac.kr' });
    const program = await createCohort(t.db as never, { name: 'SNU', timezone: 'Asia/Seoul', ownerProfileId: admin.profileId });
    const other = await createCohort(t.db as never, { name: 'Other', timezone: 'Asia/Seoul', ownerProfileId: admin.profileId });
    expect((await join(inside, program.joinCode)).status).toBe(200);
    expect((await appFor(admin).request(`/api/admin/cohorts/${program.id}/members`, json({ profileIds: [placed.profileId] }))).status).toBe(200);

    expect((await link(late, program.id, false)).status).toBe(403);
    expect((await link(admin, program.id, 'no')).status).toBe(400);
    expect((await link(admin, '00000000-0000-4000-8000-000000000099', false)).status).toBe(404);
    expect(await (await link(admin, program.id, false)).json()).toEqual({ joinOpen: false });
    const [first] = await t.sql`SELECT join_closed_at FROM groups WHERE id = ${program.id}`;
    expect((await link(admin, program.id, false)).status).toBe(200);
    expect((await t.sql`SELECT join_closed_at FROM groups WHERE id = ${program.id}`)[0]).toEqual(first);
    const { cohorts } = await (await appFor(admin).request('/api/admin/cohorts')).json() as { cohorts: Array<{ id: string; joinOpen: boolean }> };
    expect(Object.fromEntries(cohorts.map((one) => [one.id, one.joinOpen]))).toEqual({ [program.id]: false, [other.id]: true });

    /* a stranger with the link reads nothing, joins nothing, and is not let past the hour's sign-ups by it */
    expect((await student(null).request(`/api/groups/join/${program.joinCode}`)).status).toBe(404);
    expect((await join(late, program.joinCode)).status).toBe(404);
    expect(await t.sql`SELECT id FROM group_members WHERE profile_id = ${late.profileId}`).toHaveLength(0);
    expect(await programInvitedTo(t.db as never, program.joinCode)).toBeNull();
    expect(await programInvitedTo(t.db as never, other.joinCode)).toBe(other.id);
    expect(await (await student(late).request(`/api/groups?code=${program.joinCode}`)).json()).toEqual({ cohorts: [] });

    /* whoever is in is in; one an admin seated can still read the notice and say yes to it */
    expect(await (await join(inside, program.joinCode)).json()).toMatchObject({ alreadyMember: true });
    const mine = await (await student(placed).request(`/api/groups?code=${program.joinCode}&locale=ko-KR`)).json() as { cohorts: Array<{ consented: boolean }>; notice: { version: string; locale: string } };
    expect(mine).toMatchObject({ cohorts: [{ id: program.id, consented: false }], notice: { version: COHORT_NOTICE_VERSION, locale: 'ko-KR' } });
    expect((await join(placed, program.joinCode)).status).toBe(200);
    expect(await t.sql`SELECT id FROM group_consents WHERE profile_id = ${placed.profileId}`).toHaveLength(1);

    expect(await (await link(admin, program.id, true)).json()).toEqual({ joinOpen: true });
    expect((await join(late, program.joinCode)).status).toBe(200);
  });

  it('the console is told the link can be closed only where this door would do it', async () => {
    const owner = await seedPerson('Owner', { email: 'owner@waka.im' }), unproven = await seedPerson('Unproven', { email: 'unproven@waka.im', verified: false });
    try {
      for (const hub of ['1', '']) for (const admins of ['owner@waka.im,unproven@waka.im', 'admin@waka.im']) for (const person of [owner, unproven]) {
        process.env.WAKA_ADMIN_HUB = hub;
        process.env.WAKA_ADMIN_EMAILS = admins;
        const program = await createCohort(t.db as never, { name: 'SNU', timezone: 'Asia/Seoul', ownerProfileId: person.profileId });
        const roster = await student(person).request(`/api/groups/${program.id}/roster`);
        const shut = await appFor(person, { hubOn: hub === '1' }).request(`/api/admin/cohorts/${program.id}/join-link`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ open: false }) });
        expect(roster.status).toBe(200);
        expect((await roster.json() as { linkCloses: boolean }).linkCloses, `${hub || 'off'} ${admins} ${person.email}`).toBe(shut.status === 200);
        expect(shut.status === 200).toBe(hub === '1' && admins !== 'admin@waka.im' && person === owner);
      }
    } finally {
      delete process.env.WAKA_ADMIN_HUB;
    }
  });
});
