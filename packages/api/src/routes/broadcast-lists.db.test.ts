/**
 * End-to-end DB contract tests for cohort-only broadcast lists, `/api/admin/cohorts`
 * authoring across any cohort, `fromList` saves, revisions, heldBack counts (excluding
 * authors and owners), replaceMoments, and affinity exclusion (goal `broadcast-lists`).
 */
import { randomUUID } from 'node:crypto';
import { Hono, type MiddlewareHandler } from 'hono';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { createTestDatabase, type TestDatabase } from '../../test/helpers/index.js';
import { countListReach, listSaveRequestId } from '../lib/broadcast-lists.js';
import { readCohortAffinity } from '../lib/cohort-affinity.js';
import { COHORT_NOTICE_VERSION } from '../lib/cohort-notice.js';
import type { AuthEnv } from '../lib/middleware.js';
import { COHORT_MODEL_CEILING_USD } from '../lib/model-budget.js';
import type { AuthenticatedSession } from '../lib/session.js';
import { createAdminCohortRoutes } from './admin-cohorts.js';
import { createCohortPlacementRoutes, createCohortRoutes } from './cohorts.js';
import { createInspirationsRoutes } from './inspirations.js';
import { createListRoutes } from './lists.js';

let t: TestDatabase;
let seq = 0;
let cohortsOn = true;
let hubOn = true;
const ADMIN_EMAIL = 'admin@example.test';
const ORGANIZER_EMAIL = 'org@example.test';

interface Person {
  accountId: string;
  profileId: string;
  session: AuthenticatedSession;
}

beforeAll(async () => { t = await createTestDatabase(); });
afterAll(async () => { await t?.cleanup(); });
beforeEach(async () => {
  await t.truncateAll();
  cohortsOn = true;
  hubOn = true;
  process.env.WAKA_ADMIN_EMAILS = `${ADMIN_EMAIL},unverified@example.test,agent@example.test,key@example.test`;
  process.env.WAKA_COHORTS = '1';
});

async function seedPerson(
  name: string,
  opts: {
    email?: string;
    type?: 'human' | 'agent';
    verified?: boolean;
    keyScoped?: true;
    guest?: true;
    accountCreatedAt?: Date;
  } = {},
): Promise<Person> {
  seq += 1;
  const email = opts.email ?? `user-${seq}@example.test`;
  const type = opts.type ?? 'human';
  const verifiedAt = opts.verified ? new Date().toISOString() : null;
  const createdAt = (opts.accountCreatedAt ?? new Date()).toISOString();
  const [account] = await t.sql`
    INSERT INTO accounts (email, email_verified_at, guest_expires_at, created_at)
    VALUES (${email}, ${verifiedAt}, ${opts.guest ? new Date(Date.now() + 86_400_000).toISOString() : null}, ${createdAt})
    RETURNING id`;
  const [profile] = await t.sql`
    INSERT INTO profiles (account_id, type, name)
    VALUES (${account!.id}, ${type}, ${name})
    RETURNING id`;
  const [sessionRow] = await t.sql`
    INSERT INTO sessions (profile_id, token_hash, expires_at)
    VALUES (${profile!.id}, ${`bl-hash-${seq}`}, now() + interval '1 hour')
    RETURNING id`;
  return {
    accountId: account!.id as string,
    profileId: profile!.id as string,
    session: {
      sessionId: sessionRow!.id as string,
      account: { id: account!.id as string, email, emailVerified: Boolean(opts.verified) },
      profile: { id: profile!.id as string, accountId: account!.id as string, type, name, preferredLocale: 'en-US' },
      ...(opts.keyScoped ? { keyScoped: true as const, keeperAccess: 'read_capture' as const } : {}),
      ...(opts.guest ? { guest: true as const } : {}),
    },
  };
}

function appFor(person: Person | null): Hono<AuthEnv> {
  const auth: MiddlewareHandler<AuthEnv> = async (c, next) => {
    if (!person) return c.json({ error: 'Authentication required' }, 401);
    c.set('session', person.session);
    await next();
  };
  const dbDep = () => t.db as never;
  const app = new Hono<AuthEnv>();
  app.route('/api/lists', createListRoutes({ getDatabase: dbDep, authMiddleware: auth, cohortsOn: () => cohortsOn }));
  app.route(
    '/api/admin/cohorts',
    createAdminCohortRoutes({
      getDatabase: dbDep,
      authMiddleware: auth,
      hubAvailable: () => hubOn,
      cohortsOn: () => cohortsOn,
    }),
  );
  app.route('/api/groups', createCohortRoutes({
    getDatabase: dbDep,
    authMiddleware: auth,
    available: () => cohortsOn,
    mayOrganize: (email) => email === ORGANIZER_EMAIL,
  }));
  app.route('/api/inspirations', createCohortPlacementRoutes({ getDatabase: dbDep, authMiddleware: auth, available: () => cohortsOn }));
  app.route('/api/inspirations', createInspirationsRoutes({ getDatabase: dbDep, authMiddleware: auth }));
  return app;
}

const json = (body: unknown, extraHeaders: Record<string, string> = {}) => ({
  method: 'POST',
  headers: { 'Content-Type': 'application/json', ...extraHeaders },
  body: JSON.stringify(body),
});
const put = (body: unknown) => ({ ...json(body), method: 'PUT' });

async function setupCohort(name = 'SNUTI 2027', existingOrg?: Person) {
  const org = existingOrg ?? await seedPerson('Org', { email: ORGANIZER_EMAIL, verified: true, accountCreatedAt: new Date(Date.now() - 60_000) });
  const created = await appFor(org).request('/api/groups', json({ name, timezone: 'Asia/Seoul' }));
  expect(created.status).toBe(201);
  const { cohort } = await created.json() as { cohort: { id: string; joinCode: string } };
  const sched = await appFor(org).request(`/api/groups/${cohort.id}/moments`, put({
    moments: [{ title: 'OpenAI Visit', speaker: 'Host', startsAt: '2027-01-24T10:00:00+09:00', endsAt: '2027-01-24T11:00:00+09:00' }],
  }));
  expect(sched.status).toBe(200);
  const { moments } = await sched.json() as { moments: Array<{ id: string }> };
  return { org, groupId: cohort.id, joinCode: cohort.joinCode, momentId: moments[0]!.id };
}

async function joinMember(name: string, joinCode: string, joinedEarlierMs = 30_000) {
  const member = await seedPerson(name, { accountCreatedAt: new Date(Date.now() - joinedEarlierMs) });
  const joined = await appFor(member).request('/api/groups/join', json({ code: joinCode, noticeVersion: COHORT_NOTICE_VERSION, locale: 'en-US' }));
  expect(joined.status).toBe(200);
  await t.sql`UPDATE group_members SET created_at = ${new Date(Date.now() - joinedEarlierMs).toISOString()} WHERE profile_id = ${member.profileId}`;
  return member;
}

describe('broadcast lists authorization, cohort-only reading & /api/admin/cohorts', () => {
  it('enforces 401 before gates, 404 when hub or cohorts off, 403 for non-admin/unverified/agent/key/guest', async () => {
    hubOn = false;
    expect((await appFor(null).request('/api/admin/cohorts')).status).toBe(401);
    expect((await appFor(null).request('/api/lists')).status).toBe(401);

    const admin = await seedPerson('Admin', { email: ADMIN_EMAIL, verified: true });
    expect((await appFor(admin).request('/api/admin/cohorts')).status).toBe(404);

    hubOn = true;
    cohortsOn = false;
    expect((await appFor(admin).request('/api/admin/cohorts')).status).toBe(404);
    cohortsOn = true;

    const unverifiedAdmin = await seedPerson('Unverified', { email: 'unverified@example.test', verified: false });
    expect((await appFor(unverifiedAdmin).request('/api/admin/cohorts')).status).toBe(403);

    const regular = await seedPerson('Regular', { verified: true });
    expect((await appFor(regular).request('/api/admin/cohorts')).status).toBe(403);

    const agent = await seedPerson('Agent', { email: 'agent@example.test', verified: true, type: 'agent' });
    expect((await appFor(agent).request('/api/admin/cohorts')).status).toBe(403);
    expect((await appFor(agent).request('/api/lists')).status).toBe(403);

    const keyUser = await seedPerson('KeyUser', { email: 'key@example.test', verified: true, keyScoped: true });
    expect((await appFor(keyUser).request('/api/admin/cohorts')).status).toBe(403);
    expect((await appFor(keyUser).request('/api/lists')).status).toBe(403);

    const guest = await seedPerson('Guest', { guest: true });
    expect((await appFor(guest).request('/api/lists')).status).toBe(403);

    expect((await appFor(admin).request('/api/admin/cohorts')).status).toBe(200);
  });

  it('says how far the month is for a program the admin runs and for no other, naming nobody and writing no line that anybody was read', async () => {
    const admin = await seedPerson('Admin', { email: ADMIN_EMAIL, verified: true });
    const other = await setupCohort('Founders Winter');
    const { cohort: mine } = await (await appFor(admin).request('/api/admin/cohorts', json({ name: 'SNUTI 2027', timezone: 'Asia/Seoul' }))).json() as { cohort: { id: string; joinCode: string } };
    const member = await joinMember('Member', mine.joinCode);
    const [seat] = await t.sql`SELECT account_id FROM profiles WHERE id = ${member.profileId}`;
    const spend = (groupId: string, usd: number) => t.sql`INSERT INTO cohort_model_spend (group_id, account_id, month, micros) VALUES (${groupId}, ${seat!.account_id}, date_trunc('month', now() AT TIME ZONE 'UTC')::date, ${usd * 1_000_000})
      ON CONFLICT (group_id, account_id, month) DO UPDATE SET micros = EXCLUDED.micros`;
    const steps = async () => { const text = await (await appFor(admin).request('/api/admin/cohorts')).text(); expect(text).not.toContain(member.profileId);
      return Object.fromEntries((JSON.parse(text) as { cohorts: Array<{ id: string; spent: string | null }> }).cohorts.map((one) => [one.id, one.spent])); };
    expect(await steps()).toEqual({ [mine.id]: null, [other.groupId]: null });
    await spend(other.groupId, COHORT_MODEL_CEILING_USD.cohort);
    for (const [share, step] of [[0.5, 'half'], [0.8, 'most'], [1, 'all']] as const) {
      await spend(mine.id, COHORT_MODEL_CEILING_USD.cohort * share);
      expect(await steps()).toEqual({ [mine.id]: step, [other.groupId]: null });
    }
    expect(await t.sql`SELECT 1 FROM group_read_ledger WHERE reader_profile_id = ${admin.profileId}`).toHaveLength(0);
  });

  it('lets an unseated admin list cohorts (zero PII), publish to any cohort, rejects wrong cohort/room/pod, and hides global everyone rows with 404', async () => {
    const admin = await seedPerson('Admin', { email: ADMIN_EMAIL, verified: true });
    const { org, groupId, joinCode, momentId } = await setupCohort('SNUTI 2027');
    const other = await setupCohort('Founders Winter', org);
    const outsider = await seedPerson('Outsider');
    const member = await joinMember('Member', joinCode);

    // Seed a non-cohort group and pod to prove admin cannot target them
    const [nonCohortGroup] = await t.sql`
      INSERT INTO groups (name, join_code, created_by_profile_id, kind)
      VALUES ('Private Space', 'PRIV1234', ${org.profileId}, 'room')
      RETURNING id`;
    const [pod] = await t.sql`
      INSERT INTO groups (name, join_code, created_by_profile_id, kind)
      VALUES ('Pod 1', 'POD12345', ${org.profileId}, 'pod')
      RETURNING id`;

    // Seed a legacy global ('everyone') row directly via SQL — must stay completely unreachable
    const [globalRow] = await t.sql`
      INSERT INTO broadcast_lists (audience, group_id, created_by_profile_id, title, status, published_at)
      VALUES ('everyone', NULL, ${admin.profileId}, 'Legacy Global', 'published', now())
      RETURNING id`;
    const globalId = globalRow!.id as string;
    expect((await appFor(member).request(`/api/lists/${globalId}`)).status).toBe(404);
    expect((await appFor(member).request(`/api/lists/${globalId}/opened`, { method: 'PUT' })).status).toBe(404);
    expect((await appFor(member).request(`/api/lists/${globalId}/cue-dismissed`, { method: 'PUT' })).status).toBe(404);

    // Admin lists cohorts: sees both cohorts + join codes, NEVER room/pod, NEVER any profileId/email/name
    const listCohortsRes = await appFor(admin).request('/api/admin/cohorts');
    expect(listCohortsRes.status).toBe(200);
    const listCohortsText = await listCohortsRes.text();
    expect(listCohortsText).not.toContain(org.profileId);
    expect(listCohortsText).not.toContain(member.profileId);
    expect(listCohortsText).not.toContain('Private Space');
    expect(listCohortsText).not.toContain('Pod 1');
    const { cohorts } = JSON.parse(listCohortsText) as {
      cohorts: Array<{ id: string; name: string; joinCode: string; people: number; seated: boolean; runs: boolean; talks: Array<{ id: string }> }>;
    };
    expect(cohorts).toHaveLength(2);
    const snuti = cohorts.find((c) => c.id === groupId)!;
    expect(snuti.joinCode).toBe(joinCode);
    expect(snuti.people).toBe(1); // excludes owner
    expect(snuti.seated).toBe(false); // admin is not in the cohort
    expect(snuti.runs).toBe(false);
    expect(snuti.talks).toHaveLength(1);

    // Admin can also create a new cohort directly from /api/admin/cohorts and gets its join code
    expect((await appFor(admin).request('/api/admin/cohorts', json({ name: '', timezone: 'Asia/Seoul' }))).status).toBe(400);
    expect((await appFor(admin).request('/api/admin/cohorts', json({ name: 'Bad TZ', timezone: 'Mars/Olympus' }))).status).toBe(400);
    const createdAdminCohort = await appFor(admin).request('/api/admin/cohorts', json({ name: 'Spring Fellows', timezone: 'America/Los_Angeles' }));
    expect(createdAdminCohort.status).toBe(201);
    const { cohort: springCohort } = await createdAdminCohort.json() as {
      cohort: { id: string; name: string; timezone: string; joinCode: string; people: number; seated: boolean; runs: boolean; talks: unknown[] };
    };
    expect(springCohort.name).toBe('Spring Fellows');
    expect(springCohort.timezone).toBe('America/Los_Angeles');
    expect(springCohort.joinCode).toMatch(/^[A-Z2-9]{8}$/);
    expect(springCohort.people).toBe(0);
    expect(springCohort.seated).toBe(true);
    expect(springCohort.runs).toBe(true);
    expect(springCohort.talks).toEqual([]);
    const adminGroups = await (await appFor(admin).request('/api/groups')).json() as { cohorts: Array<{ id: string; role: string }> };
    expect(adminGroups.cohorts).toContainEqual(expect.objectContaining({ id: springCohort.id, role: 'owner' }));

    // Non-cohort group and pod return 404 under /api/admin/cohorts/:groupId/lists
    expect((await appFor(admin).request(`/api/admin/cohorts/${nonCohortGroup!.id}/lists`)).status).toBe(404);
    expect((await appFor(admin).request(`/api/admin/cohorts/${pod!.id}/lists`)).status).toBe(404);

    // Unseated admin creates & publishes a list into SNUTI 2027
    const aCreate = await appFor(admin).request(`/api/admin/cohorts/${groupId}/lists`, json({
      title: 'Admin Picks',
      groupMomentId: momentId,
      items: [{ kind: 'text', body: 'Ship in 48 hours.' }],
    }));
    expect(aCreate.status).toBe(201);
    const { list: aDraft } = await aCreate.json() as { list: { id: string; revision: number } };
    expect((await appFor(member).request(`/api/lists/${aDraft.id}`)).status).toBe(404);

    // Trying to publish or update under the WRONG cohort returns 404
    expect((await appFor(admin).request(`/api/admin/cohorts/${other.groupId}/lists/${aDraft.id}/publish`, json({ expectedRevision: aDraft.revision }))).status).toBe(404);

    const aPub = await appFor(admin).request(`/api/admin/cohorts/${groupId}/lists/${aDraft.id}/publish`, json({ expectedRevision: aDraft.revision }));
    expect(aPub.status).toBe(200);

    // Organizer of SNUTI 2027 also sees the admin-published list in /api/groups/:groupId/lists
    const orgConsoleLists = await (await appFor(org).request(`/api/groups/${groupId}/lists`)).json() as { lists: Array<{ id: string }> };
    expect(orgConsoleLists.lists.map((l) => l.id)).toEqual([aDraft.id]);

    // Outsider cannot read it; member reads ONLY the cohort list (not the legacy global row)
    expect((await appFor(outsider).request(`/api/lists/${aDraft.id}`)).status).toBe(404);
    const memRes = await appFor(member).request('/api/lists');
    const memBody = await memRes.json() as { lists: Array<{ id: string; isNew: boolean; cueEligible: boolean }> };
    expect(memBody.lists.map((l) => l.id)).toEqual([aDraft.id]);
    expect(JSON.stringify(memBody)).not.toContain(admin.profileId);
    expect(memBody.lists[0]!.isNew).toBe(true);
    expect(memBody.lists[0]!.cueEligible).toBe(true);

    // Turning cohorts off returns empty list & 404 for everything
    cohortsOn = false;
    const offLists = await (await appFor(member).request('/api/lists')).json() as { lists: unknown[] };
    expect(offLists.lists).toEqual([]);
    expect((await appFor(member).request(`/api/lists/${aDraft.id}`)).status).toBe(404);
  });
});

describe('broadcast lists authoring, revisions, heldBack counts (excluding owners), and replaceMoments', () => {
  it('enforces revision conflicts, stable item ids, soft-remove after publish, empty publish refusal, owner-excluded heldBack floor, Put back, and replaceMoments', async () => {
    const admin = await seedPerson('Admin', { email: ADMIN_EMAIL, verified: true });
    const { org, groupId, joinCode, momentId } = await setupCohort();

    // Empty draft refuses publish
    const emptyRes = await appFor(org).request(`/api/groups/${groupId}/lists`, json({ title: 'Empty', groupMomentId: momentId }));
    const { list: empty } = await emptyRes.json() as { list: { id: string; revision: number } };
    expect((await appFor(org).request(`/api/groups/${groupId}/lists/${empty.id}/publish`, json({ expectedRevision: empty.revision }))).status).toBe(400);

    // Add 2 items
    const upd1 = await appFor(org).request(`/api/groups/${groupId}/lists/${empty.id}`, put({
      expectedRevision: empty.revision,
      title: 'Talk Highlights',
      groupMomentId: momentId,
      items: [
        { kind: 'text', body: 'Line one' },
        { kind: 'link', body: 'Read this', url: 'https://example.com/read' },
      ],
    }));
    expect(upd1.status).toBe(200);
    const { list: l1 } = await upd1.json() as { list: { id: string; revision: number; items: Array<{ id: string; revision: number; body: string }> } };
    expect(l1.items).toHaveLength(2);
    const itemA = l1.items[0]!;
    const itemB = l1.items[1]!;

    // Stale revision -> 409
    expect((await appFor(org).request(`/api/groups/${groupId}/lists/${empty.id}`, put({
      expectedRevision: empty.revision,
      title: 'Stale',
      items: [{ id: itemA.id, kind: 'text', body: 'Line one' }],
    }))).status).toBe(409);

    // Publish
    const pub = await appFor(org).request(`/api/groups/${groupId}/lists/${empty.id}/publish`, json({ expectedRevision: l1.revision }));
    expect(pub.status).toBe(200);
    const { list: pubList } = await pub.json() as { list: { revision: number; publishedAt: string } };
    expect(pubList.publishedAt).toBeTruthy();

    // Post-publish edit: keep itemA unchanged, remove itemB (soft-removed), add itemC
    const upd2 = await appFor(org).request(`/api/groups/${groupId}/lists/${empty.id}`, put({
      expectedRevision: pubList.revision,
      title: 'Talk Highlights Updated',
      groupMomentId: momentId,
      items: [
        { id: itemA.id, kind: 'text', body: 'Line one' },
        { kind: 'text', body: 'Line three' },
      ],
    }));
    expect(upd2.status).toBe(200);
    const { list: l2 } = await upd2.json() as { list: { revision: number; items: Array<{ id: string; revision: number; body: string }> } };
    expect(l2.items[0]!.id).toBe(itemA.id);
    expect(l2.items[0]!.revision).toBe(1);
    const [softRemoved] = await t.sql`SELECT removed_at FROM broadcast_items WHERE id = ${itemB.id}`;
    expect(softRemoved!.removed_at).not.toBeNull();

    // replaceMoments deletes a talk that ONLY a broadcast list points to (no 500, list stays cohort!)
    const repl = await appFor(org).request(`/api/groups/${groupId}/moments`, put({ moments: [] }));
    expect(repl.status).toBe(200);
    const [listAfterMomentDrop] = await t.sql`SELECT audience, group_id, group_moment_id FROM broadcast_lists WHERE id = ${empty.id}`;
    expect(listAfterMomentDrop).toEqual({ audience: 'cohort', group_id: groupId, group_moment_id: null });

    // Admin creates & publishes a second list to prove program owner opening it is excluded from counts too!
    const admRes = await appFor(admin).request(`/api/admin/cohorts/${groupId}/lists`, json({
      title: 'Admin List',
      items: [{ kind: 'text', body: 'Keep going.' }],
    }));
    const { list: admDraft } = await admRes.json() as { list: { id: string; revision: number } };
    await appFor(admin).request(`/api/admin/cohorts/${groupId}/lists/${admDraft.id}/publish`, json({ expectedRevision: admDraft.revision }));

    // Program owner opens the admin-authored list -> openers stays 0 (owner excluded)
    await appFor(org).request(`/api/lists/${admDraft.id}/opened`, { method: 'PUT' });
    const adm0 = await (await appFor(admin).request(`/api/admin/cohorts/${groupId}/lists`)).json() as {
      lists: Array<{ id: string; counts: { openers: number | null } }>;
    };
    expect(adm0.lists.find((l) => l.id === admDraft.id)!.counts.openers).toBe(0);

    // 4 members open -> heldBack null; 5th member -> 5 (even though owner also opened!)
    for (let i = 0; i < 4; i += 1) {
      const m = await joinMember(`M${i}`, joinCode);
      expect((await appFor(m).request(`/api/lists/${admDraft.id}/opened`, { method: 'PUT' })).status).toBe(204);
    }
    const adm4 = await (await appFor(admin).request(`/api/admin/cohorts/${groupId}/lists`)).json() as {
      lists: Array<{ id: string; counts: { openers: number | null } }>;
    };
    expect(adm4.lists.find((l) => l.id === admDraft.id)!.counts.openers).toBeNull();

    const m5 = await joinMember('M5', joinCode);
    await appFor(m5).request(`/api/lists/${admDraft.id}/opened`, { method: 'PUT' });
    const adm5 = await (await appFor(admin).request(`/api/admin/cohorts/${groupId}/lists`)).json() as {
      lists: Array<{ id: string; counts: { openers: number | null } }>;
    };
    expect(adm5.lists.find((l) => l.id === admDraft.id)!.counts.openers).toBe(5);

    // Archive -> 404 for readers, 409 on further edits; Put back (publish from archived) restores it cleanly
    const arch = await appFor(org).request(`/api/groups/${groupId}/lists/${empty.id}/archive`, json({ expectedRevision: l2.revision }));
    expect(arch.status).toBe(200);
    expect((await appFor(m5).request(`/api/lists/${empty.id}`)).status).toBe(404);
    expect((await appFor(org).request(`/api/groups/${groupId}/lists/${empty.id}`, put({
      expectedRevision: l2.revision + 1,
      title: 'After archive',
      items: [{ id: itemA.id, kind: 'text', body: 'Line one' }],
    }))).status).toBe(409);

    const putBack = await appFor(org).request(`/api/groups/${groupId}/lists/${empty.id}/publish`, json({ expectedRevision: l2.revision + 1 }));
    expect(putBack.status).toBe(200);
    const putBackBody = await putBack.json() as { list: { status: string; archivedAt: string | null } };
    expect(putBackBody.list.status).toBe('published');
    expect(putBackBody.list.archivedAt).toBeNull();
    expect((await appFor(m5).request(`/api/lists/${empty.id}`)).status).toBe(200);
  });

  it('shows unread dot/cue to late cohort joiners, excludes authors, dismisses all cues together, and hydrates placement & reflection in list detail', async () => {
    const { org, groupId, joinCode, momentId } = await setupCohort();
    const c1 = await appFor(org).request(`/api/groups/${groupId}/lists`, json({
      title: 'Pre-published list 1',
      groupMomentId: momentId,
      items: [{ kind: 'text', body: 'Build small first.' }],
    }));
    const { list: d1 } = await c1.json() as { list: { id: string; revision: number; items: Array<{ id: string; revision: number }> } };
    await appFor(org).request(`/api/groups/${groupId}/lists/${d1.id}/publish`, json({ expectedRevision: d1.revision }));

    const c2 = await appFor(org).request(`/api/groups/${groupId}/lists`, json({
      title: 'Pre-published list 2',
      items: [{ kind: 'text', body: 'Second note.' }],
    }));
    const { list: d2 } = await c2.json() as { list: { id: string; revision: number } };
    await appFor(org).request(`/api/groups/${groupId}/lists/${d2.id}/publish`, json({ expectedRevision: d2.revision }));

    // Author is NOT told about their own list
    const orgLists = await (await appFor(org).request('/api/lists')).json() as { lists: Array<{ id: string; isNew: boolean; cueEligible: boolean }> };
    expect(orgLists.lists.every((row) => !row.isNew && !row.cueEligible)).toBe(true);

    // Late joiner joins AFTER publish -> still sees both cohort lists as new & cueEligible
    const late = await seedPerson('LateStudent', { accountCreatedAt: new Date(Date.now() + 5_000) });
    expect((await appFor(late).request('/api/groups/join', json({ code: joinCode, noticeVersion: COHORT_NOTICE_VERSION, locale: 'en-US' }))).status).toBe(200);
    const lateLists = await (await appFor(late).request('/api/lists')).json() as { lists: Array<{ id: string; isNew: boolean; cueEligible: boolean }> };
    expect(lateLists.lists).toHaveLength(2);
    expect(lateLists.lists.every((row) => row.isNew && row.cueEligible)).toBe(true);

    // Dismissing one cue dismisses all current cues together
    expect((await appFor(late).request(`/api/lists/${d1.id}/cue-dismissed`, { method: 'PUT' })).status).toBe(204);
    const afterDismiss = await (await appFor(late).request('/api/lists')).json() as { lists: Array<{ id: string; isNew: boolean; cueEligible: boolean }> };
    expect(afterDismiss.lists.every((row) => row.isNew && !row.cueEligible)).toBe(true);

    // Save item, place in cohort, add a reflection -> GET /api/lists/:id hydrates inCohort + reflection in one call
    const item = d1.items[0]!;
    const key = listSaveRequestId(item.id, item.revision, 1);
    const saveRes = await appFor(late).request('/api/inspirations', json(
      { text: 'Build small first.', fromList: { itemId: item.id, revision: item.revision, times: 1 } },
      { 'Idempotency-Key': key },
    ));
    const { inspiration } = await saveRes.json() as { inspiration: { id: string } };
    expect((await appFor(late).request(`/api/inspirations/${inspiration.id}/groups/${groupId}`, put({ momentId }))).status).toBe(200);
    expect((await appFor(late).request(`/api/inspirations/${inspiration.id}/reflections`, json({
      question: 'What stood out to you?',
      answer: 'This reminded me of our first prototype.',
    }))).status).toBe(201);

    const detail = await (await appFor(late).request(`/api/lists/${d1.id}`)).json() as {
      list: { items: Array<{ saved: { inspirationId: string; inCohort: boolean; whoElse: unknown[]; reflection: string | null } | null }> };
    };
    expect(detail.list.items[0]!.saved?.inCohort).toBe(true);
    expect(detail.list.items[0]!.saved?.reflection).toBe('This reminded me of our first prototype.');
    expect(Array.isArray(detail.list.items[0]!.saved?.whoElse)).toBe(true);
  });
});

describe('fromList saving, replay, edit-then-save, delete-then-resave, lost access, and affinity exclusion', () => {
  it('handles full save lifecycle deterministically and excludes list-to-list pairs from affinity', async () => {
    const admin = await seedPerson('Admin', { email: ADMIN_EMAIL, verified: true });
    const { groupId, joinCode } = await setupCohort();
    const user = await joinMember('Reader', joinCode);

    const created = await appFor(admin).request(`/api/admin/cohorts/${groupId}/lists`, json({
      title: 'Foundations',
      items: [{ kind: 'text', body: 'Original quote.' }],
    }));
    const { list: draft } = await created.json() as { list: { id: string; revision: number; items: Array<{ id: string; revision: number }> } };
    const pub = await appFor(admin).request(`/api/admin/cohorts/${groupId}/lists/${draft.id}/publish`, json({ expectedRevision: draft.revision }));
    const { list: live } = await pub.json() as { list: { revision: number; items: Array<{ id: string; revision: number }> } };
    const item = live.items[0]!;

    // Wrong or missing Idempotency-Key -> 400
    expect((await appFor(user).request('/api/inspirations', json({
      text: 'Original quote.',
      fromList: { itemId: item.id, revision: item.revision, times: 1 },
    }))).status).toBe(400);

    // Save #1 -> 201, sets arrived_via='list', creates broadcast_item_saves
    const key1 = listSaveRequestId(item.id, item.revision, 1);
    const save1 = await appFor(user).request('/api/inspirations', json(
      { text: 'Original quote.', fromList: { itemId: item.id, revision: item.revision, times: 1 } },
      { 'Idempotency-Key': key1 },
    ));
    expect(save1.status).toBe(201);
    const body1 = await save1.json() as { inspiration: { id: string } };
    const [inspRow1] = await t.sql`SELECT arrived_via, text FROM inspirations WHERE id = ${body1.inspiration.id}`;
    expect(inspRow1).toEqual({ arrived_via: 'list', text: 'Original quote.' });

    // Replay -> 200, same inspiration id, times stays 1
    const replay1 = await appFor(user).request('/api/inspirations', json(
      { text: 'Original quote.', fromList: { itemId: item.id, revision: item.revision, times: 1 } },
      { 'Idempotency-Key': key1 },
    ));
    expect(replay1.status).toBe(200);
    const [saveLink1] = await t.sql`SELECT times, inspiration_id FROM broadcast_item_saves WHERE profile_id = ${user.profileId} AND item_id = ${item.id}`;
    expect(saveLink1).toEqual({ times: 1, inspiration_id: body1.inspiration.id });

    // Admin edits the item -> user's existing inspiration is untouched!
    const edited = await appFor(admin).request(`/api/admin/cohorts/${groupId}/lists/${draft.id}`, put({
      expectedRevision: live.revision,
      title: 'Foundations',
      items: [{ id: item.id, kind: 'text', body: 'Edited quote.' }],
    }));
    expect(edited.status).toBe(200);
    const { list: live2 } = await edited.json() as { list: { revision: number; items: Array<{ id: string; revision: number }> } };
    expect(live2.items[0]!.revision).toBe(2);
    const [untouched] = await t.sql`SELECT text FROM inspirations WHERE id = ${body1.inspiration.id}`;
    expect(untouched!.text).toBe('Original quote.');

    // Delete inspiration then re-save the edited item (times=2, revision=2) -> 201, no 409/410!
    const del = await appFor(user).request(`/api/inspirations/${body1.inspiration.id}`, { method: 'DELETE' });
    expect(del.status).toBe(200);
    const detailAfterDel = await (await appFor(user).request(`/api/lists/${draft.id}`)).json() as { list: { items: Array<{ saved: unknown; saveTimes: number; revision: number }> } };
    expect(detailAfterDel.list.items[0]!.saved).toBeNull();
    expect(detailAfterDel.list.items[0]!.saveTimes).toBe(1);
    expect(detailAfterDel.list.items[0]!.revision).toBe(2);

    const key2 = listSaveRequestId(item.id, 2, 2);
    const save2 = await appFor(user).request('/api/inspirations', json(
      { text: 'Edited quote.', fromList: { itemId: item.id, revision: 2, times: 2 } },
      { 'Idempotency-Key': key2 },
    ));
    expect(save2.status).toBe(201);
    const body2 = await save2.json() as { inspiration: { id: string } };
    const [saveLink2] = await t.sql`SELECT times, inspiration_id, item_revision FROM broadcast_item_saves WHERE profile_id = ${user.profileId} AND item_id = ${item.id}`;
    expect(saveLink2).toEqual({ times: 2, inspiration_id: body2.inspiration.id, item_revision: 2 });

    // Archive list (lost access) -> offline save still succeeds with 201, without linking
    await appFor(admin).request(`/api/admin/cohorts/${groupId}/lists/${draft.id}/archive`, json({ expectedRevision: live2.revision }));
    const user2 = await joinMember('OfflineReader', joinCode);
    const keyLost = listSaveRequestId(item.id, 2, 1);
    const lostRes = await appFor(user2).request('/api/inspirations', json(
      { text: 'Edited quote.', fromList: { itemId: item.id, revision: 2, times: 1 } },
      { 'Idempotency-Key': keyLost },
    ));
    expect(lostRes.status).toBe(201);
    const linkLost = await t.sql`SELECT * FROM broadcast_item_saves WHERE profile_id = ${user2.profileId}`;
    expect(linkLost).toHaveLength(0);

    // Person-to-person affinity excludes pairs where BOTH saves are arrived_via='list'
    const sA = await joinMember('Alpha', joinCode);
    const sB = await joinMember('Beta', joinCode);
    const sC = await joinMember('Gamma', joinCode);
    const sD = await joinMember('Delta', joinCode);
    const sE = await joinMember('Epsilon', joinCode);
    const [iA] = await t.sql`INSERT INTO inspirations (profile_id, text, arrived_via) VALUES (${sA.profileId}, 'xylophone quantum origami', 'list') RETURNING id`;
    const [iB] = await t.sql`INSERT INTO inspirations (profile_id, text, arrived_via) VALUES (${sB.profileId}, 'xylophone quantum origami', 'list') RETURNING id`;
    const [iC] = await t.sql`INSERT INTO inspirations (profile_id, text, arrived_via) VALUES (${sC.profileId}, 'xylophone quantum origami', NULL) RETURNING id`;
    const [iD] = await t.sql`INSERT INTO inspirations (profile_id, text, arrived_via) VALUES (${sD.profileId}, 'botanical orchard', NULL) RETURNING id`;
    const [iE] = await t.sql`INSERT INTO inspirations (profile_id, text, arrived_via) VALUES (${sE.profileId}, 'ceramic kiln', NULL) RETURNING id`;
    await t.sql`INSERT INTO group_inspirations (group_id, inspiration_id, profile_id) VALUES
      (${groupId}, ${iA!.id}, ${sA.profileId}),
      (${groupId}, ${iB!.id}, ${sB.profileId}),
      (${groupId}, ${iC!.id}, ${sC.profileId}),
      (${groupId}, ${iD!.id}, ${sD.profileId}),
      (${groupId}, ${iE!.id}, ${sE.profileId})`;
    const affinity = await readCohortAffinity(t.db as never, groupId, [sA.profileId, sB.profileId, sC.profileId, sD.profileId, sE.profileId]);
    // Both list -> 0; list vs own-written -> > 0
    expect(affinity.between(sA.profileId, sB.profileId)).toBe(0);
    expect(affinity.between(sA.profileId, sC.profileId)).toBeGreaterThan(0);
  });

  it('supports shared/archived feed, item dismiss/undismiss, and promoting an archived item on save', async () => {
    type ListJson = { list: { id: string; revision: number; items: Array<{ id: string; body: string; revision: number }> } };
    type FeedJson = { shared: Array<{ id: string; body: string; groupName: string }>; archived: Array<{ id: string; body: string; groupName: string }> };

    const admin = await seedPerson('Admin', { email: ADMIN_EMAIL, verified: true });
    const { groupId, joinCode } = await setupCohort('SNUTI 2027');
    const member = await joinMember('FeedMember', joinCode);
    const outsider = await seedPerson('Outsider');

    const draft = ((await (await appFor(admin).request(`/api/admin/cohorts/${groupId}/lists`, json({
      title: 'Opening talk',
      items: [
        { kind: 'text', body: 'First broadcasted thought.' },
        { kind: 'text', body: 'Second broadcasted thought.' },
      ],
    }))).json()) as ListJson).list;
    const live = ((await (await appFor(admin).request(
      `/api/admin/cohorts/${groupId}/lists/${draft.id}/publish`,
      json({ expectedRevision: draft.revision }),
    )).json()) as ListJson).list;
    const first = live.items[0]!;
    const second = live.items[1]!;

    // Initial feed: both items appear in shared with cohort name, archived empty
    const f1 = (await (await appFor(member).request('/api/lists/items')).json()) as FeedJson;
    expect(f1.shared.map((i) => [i.groupName, i.body])).toEqual([
      ['SNUTI 2027', 'First broadcasted thought.'],
      ['SNUTI 2027', 'Second broadcasted thought.'],
    ]);
    expect(f1.archived).toEqual([]);

    // Outsider gets empty feed and 404 on dismiss
    const fOut = (await (await appFor(outsider).request('/api/lists/items')).json()) as FeedJson;
    expect(fOut).toEqual({ shared: [], archived: [] });
    const dOut = await appFor(outsider).request(`/api/lists/items/${first.id}/dismiss`, { method: 'PUT' });
    expect(dOut.status).toBe(404);

    // Passing item 1 moves it from shared -> archived
    const d1 = await appFor(member).request(`/api/lists/items/${first.id}/dismiss`, { method: 'PUT' });
    expect(d1.status).toBe(204);
    const f2 = (await (await appFor(member).request('/api/lists/items')).json()) as FeedJson;
    expect(f2.shared.map((i) => i.id)).toEqual([second.id]);
    expect(f2.archived.map((i) => i.id)).toEqual([first.id]);

    // Saving item 1 from archived promotes it to Saved and clears its archived state
    const saveKey = listSaveRequestId(first.id, first.revision, 1);
    const saveRes = await appFor(member).request('/api/inspirations', json(
      { text: first.body, fromList: { itemId: first.id, revision: first.revision, times: 1 } },
      { 'Idempotency-Key': saveKey },
    ));
    expect(saveRes.status).toBe(201);
    const f3 = (await (await appFor(member).request('/api/lists/items')).json()) as FeedJson;
    expect(f3.shared.map((i) => i.id)).toEqual([second.id]);
    expect(f3.archived).toEqual([]);

    // Pass item 2, then restore it back to shared via DELETE
    expect((await appFor(member).request(`/api/lists/items/${second.id}/dismiss`, { method: 'PUT' })).status).toBe(204);
    expect((await appFor(member).request(`/api/lists/items/${second.id}/dismiss`, { method: 'DELETE' })).status).toBe(204);
    const f4 = (await (await appFor(member).request('/api/lists/items')).json()) as FeedJson;
    expect(f4.shared.map((i) => i.id)).toEqual([second.id]);
    expect(f4.archived).toEqual([]);
  });
});

describe('countListReach complement suppression, opened∪saved, exclusions, runs, and POST /api/admin/cohorts/broadcast', () => {
  it('applies complement suppression, counts savers who never opened as openers, and excludes former members, owners, authors, and admins', async () => {
    const admin = await seedPerson('Admin', { email: ADMIN_EMAIL, verified: true });
    const { org, groupId, joinCode } = await setupCohort('Reach Cohort');

    // Admin joins as an ordinary member -> seated: true, runs: false, and excluded from student reach
    expect((await appFor(admin).request('/api/groups/join', json({ code: joinCode, noticeVersion: COHORT_NOTICE_VERSION, locale: 'en-US' }))).status).toBe(200);
    const { cohorts } = await (await appFor(admin).request('/api/admin/cohorts')).json() as {
      cohorts: Array<{ id: string; seated: boolean; runs: boolean }>;
    };
    expect(cohorts.find((c) => c.id === groupId)).toMatchObject({ seated: true, runs: false });

    const created = await appFor(admin).request(`/api/admin/cohorts/${groupId}/lists`, json({
      title: 'Reach test',
      items: [{ kind: 'text', body: 'Stay close to reality.' }],
    }));
    const { list: draft } = await created.json() as { list: { id: string; revision: number; items: Array<{ id: string; revision: number }> } };
    const pub = await appFor(admin).request(`/api/admin/cohorts/${groupId}/lists/${draft.id}/publish`, json({ expectedRevision: draft.revision }));
    const { list: live } = await pub.json() as { list: { id: string; items: Array<{ id: string; revision: number }> } };
    const item = live.items[0]!;

    // Owner, author/admin, and a former member open & save -> must NEVER count
    await appFor(org).request(`/api/lists/${live.id}/opened`, { method: 'PUT' });
    await appFor(admin).request(`/api/lists/${live.id}/opened`, { method: 'PUT' });
    const leaver = await joinMember('Leaver', joinCode);
    await appFor(leaver).request(`/api/lists/${live.id}/opened`, { method: 'PUT' });
    await appFor(leaver).request('/api/inspirations', json(
      { text: 'Stay close to reality.', fromList: { itemId: item.id, revision: item.revision, times: 1 } },
      { 'Idempotency-Key': listSaveRequestId(item.id, item.revision, 1) },
    ));
    expect((await appFor(leaver).request(`/api/groups/${groupId}/leave`, { method: 'POST' })).status).toBe(200);

    // 5 students join: 4 open via PUT /opened, 5th saves directly without calling PUT /opened
    const students = [];
    for (let i = 0; i < 5; i += 1) {
      students.push(await joinMember(`ReachStudent${i}`, joinCode));
    }
    for (let i = 0; i < 4; i += 1) {
      expect((await appFor(students[i]!).request(`/api/lists/${live.id}/opened`, { method: 'PUT' })).status).toBe(204);
    }
    // 5th student saves directly (e.g. from Shared tab) without opening
    const directSave = await appFor(students[4]!).request('/api/inspirations', json(
      { text: 'Stay close to reality.', fromList: { itemId: item.id, revision: item.revision, times: 1 } },
      { 'Idempotency-Key': listSaveRequestId(item.id, item.revision, 1) },
    ));
    expect(directSave.status).toBe(201);

    // 5 of 5 opened (4 opened + 1 saved-without-opening), 1 of 5 saved -> opened = 5, saved = null, item savers = null
    const reach5 = (await countListReach(t.db as never, [live.id])).get(live.id)!;
    expect(reach5.couldOpen).toBe(5);
    expect(reach5.opened).toBe(5);
    expect(reach5.saved).toBeNull();
    expect(reach5.itemSavers.get(item.id)).toBeNull();

    const authored5 = await (await appFor(admin).request(`/api/admin/cohorts/${groupId}/lists`)).json() as {
      lists: Array<{ id: string; counts: { openers: number | null; savers: number | null }; items: Array<{ savers: number | null }> }>;
    };
    expect(authored5.lists[0]!.counts).toEqual({ openers: 5, savers: null });
    expect(authored5.lists[0]!.items[0]!.savers).toBeNull();

    // 6th student joins and does NOT open -> 5 of 6 opened -> complement suppression holds back openers (null)!
    await joinMember('ReachStudent6', joinCode);
    const reach6 = (await countListReach(t.db as never, [live.id])).get(live.id)!;
    expect(reach6.couldOpen).toBe(6);
    expect(reach6.openedRaw).toBe(5);
    expect(reach6.opened).toBeNull();

    const authored6 = await (await appFor(admin).request(`/api/admin/cohorts/${groupId}/lists`)).json() as {
      lists: Array<{ id: string; counts: { openers: number | null; savers: number | null } }>;
    };
    expect(authored6.lists[0]!.counts.openers).toBeNull();
  });

  it('atomically broadcasts to multiple cohorts with deterministic idempotent replay, 409 on conflict, 404 on bad cohort, 400 on talk+multi, and zero global rows', async () => {
    const admin = await seedPerson('Admin', { email: ADMIN_EMAIL, verified: true });
    const c1 = await setupCohort('Alpha Program');
    const c2 = await setupCohort('Beta Program', c1.org);
    const c3 = await setupCohort('Gamma Program', c1.org);

    // Seed a non-cohort group to ensure it is refused
    const [nonCohort] = await t.sql`
      INSERT INTO groups (name, join_code, created_by_profile_id, kind)
      VALUES ('Old Space', 'SPAC9999', ${c1.org.profileId}, 'room')
      RETURNING id`;

    // Shared member across c1 and c2 + solo member in c3
    const shared = await joinMember('SharedMember', c1.joinCode);
    expect((await appFor(shared).request('/api/groups/join', json({ code: c2.joinCode, noticeVersion: COHORT_NOTICE_VERSION, locale: 'en-US' }))).status).toBe(200);
    await joinMember('GammaMember', c3.joinCode);

    // 1. One bad id (non-cohort or missing uuid) -> 404 with missing list, ZERO rows written
    const reqBad = '11111111-1111-4111-8111-111111111111';
    const badRes = await appFor(admin).request('/api/admin/cohorts/broadcast', json({
      requestId: reqBad,
      groupIds: [c1.groupId, nonCohort!.id],
      title: 'Should not write',
      items: [{ kind: 'text', body: 'Nothing written.' }],
      publish: true,
    }));
    expect(badRes.status).toBe(404);
    expect(await badRes.json()).toMatchObject({ code: 'missing_cohorts', missing: [nonCohort!.id] });
    expect(await t.sql`SELECT id FROM broadcast_lists`).toHaveLength(0);

    // 2. Talk with 2 programs -> 400
    const badTalk = await appFor(admin).request('/api/admin/cohorts/broadcast', json({
      requestId: '22222222-2222-4222-8222-222222222222',
      groupIds: [c1.groupId, c2.groupId],
      groupMomentId: c1.momentId,
      title: 'Talk on two',
      items: [{ kind: 'text', body: 'Invalid.' }],
      publish: true,
    }));
    expect(badTalk.status).toBe(400);

    // 3. Two identical concurrent requests across 3 programs -> ONE set of 3 lists, distinct people = 2 (shared counted once)
    const reqGood = '33333333-3333-4333-8333-333333333333';
    const payload = {
      requestId: reqGood,
      groupIds: [c1.groupId, c2.groupId, c3.groupId],
      title: 'Three programs',
      intro: 'From opening night',
      items: [
        { kind: 'text', body: 'Build small first.' },
        { kind: 'link', body: 'Read the essay', url: 'https://example.com/essay' },
      ],
      publish: true,
    };
    const [rA, rB] = await Promise.all([
      appFor(admin).request('/api/admin/cohorts/broadcast', json(payload)),
      appFor(admin).request('/api/admin/cohorts/broadcast', json(payload)),
    ]);
    const statuses = [rA.status, rB.status].sort((a, b) => a - b);
    expect(statuses).toEqual([200, 201]);
    const bodyA = await rA.json() as {
      requestId: string; replayed: boolean; people: number;
      results: Array<{ groupId: string; groupName: string; listId: string; status: string; people: number }>;
    };
    const bodyB = await rB.json() as typeof bodyA;
    expect([bodyA.replayed, bodyB.replayed].sort()).toEqual([false, true]);
    expect(bodyA.people).toBe(2);
    expect(bodyA.results.map((r) => r.listId)).toEqual(bodyB.results.map((r) => r.listId));
    expect(bodyA.results.map((r) => [r.groupName, r.status, r.people])).toEqual([
      ['Alpha Program', 'published', 1],
      ['Beta Program', 'published', 1],
      ['Gamma Program', 'published', 1],
    ]);

    const allRows = await t.sql`SELECT id, audience, group_id FROM broadcast_lists`;
    expect(allRows).toHaveLength(3);
    expect(allRows.every((row) => row.audience === 'cohort' && row.group_id !== null)).toBe(true);

    // 4. Changed content with same requestId -> 409 already_sent, no extra rows
    const changed = await appFor(admin).request('/api/admin/cohorts/broadcast', json({
      ...payload,
      title: 'Changed title',
    }));
    expect(changed.status).toBe(409);
    expect(await changed.json()).toMatchObject({ code: 'already_sent' });

    // Partial overlap (same requestId with 1 old + 1 new cohort) -> 409 and rolls back new cohort!
    const c4 = await setupCohort('Delta Program', c1.org);
    const partial = await appFor(admin).request('/api/admin/cohorts/broadcast', json({
      ...payload,
      groupIds: [c1.groupId, c4.groupId],
    }));
    expect(partial.status).toBe(409);
    expect(await t.sql`SELECT id FROM broadcast_lists WHERE group_id = ${c4.groupId}`).toHaveLength(0);

    // 5. Single program with valid talk + draft mode -> 201 draft
    const singleDraft = await appFor(admin).request('/api/admin/cohorts/broadcast', json({
      requestId: '44444444-4444-4444-8444-444444444444',
      groupIds: [c1.groupId],
      groupMomentId: c1.momentId,
      title: 'Talk draft',
      items: [{ kind: 'text', body: 'Draft line.' }],
      publish: false,
    }));
    expect(singleDraft.status).toBe(201);
    const singleBody = await singleDraft.json() as { results: Array<{ status: string }> };
    expect(singleBody.results[0]!.status).toBe('draft');
    expect(await t.sql`SELECT id FROM broadcast_lists WHERE audience = 'everyone'`).toHaveLength(0);
  });

  it('orders equal-timestamp lists without interleaving, collapses cross-cohort twins, flags own, archives deleted saves, counts passes as opened, and scopes take-down', async () => {
    type FeedRow = {
      id: string;
      listId: string;
      groupId: string;
      groupName: string;
      body: string;
      own: boolean;
      dismissedAt: string | null;
      revision: number;
    };
    type Feed = { shared: FeedRow[]; archived: FeedRow[] };

    const admin = await seedPerson('Admin', { email: ADMIN_EMAIL, verified: true });
    const c1 = await setupCohort('Cohort One');
    const c2 = await setupCohort('Cohort Two', c1.org);
    const dual = await joinMember('Dual Student', c1.joinCode);
    expect((await appFor(dual).request('/api/groups/join', json({ code: c2.joinCode, noticeVersion: COHORT_NOTICE_VERSION, locale: 'en-US' }))).status).toBe(200);
    // Also seat admin in c1 so we can verify `own: true` on their own broadcast
    expect((await appFor(admin).request('/api/groups/join', json({ code: c1.joinCode, noticeVersion: COHORT_NOTICE_VERSION, locale: 'en-US' }))).status).toBe(200);

    // 1. Multi-cohort send creates twin lists with identical publishedAt across c1 & c2
    const twinSend = await appFor(admin).request('/api/admin/cohorts/broadcast', json({
      requestId: '55555555-5555-4555-8555-555555555555',
      groupIds: [c1.groupId, c2.groupId],
      title: 'Shared Keynote',
      items: [
        { kind: 'text', body: 'Twin line A' },
        { kind: 'text', body: 'Twin line B' },
      ],
      publish: true,
    }));
    expect(twinSend.status).toBe(201);
    const twinMeta = (await twinSend.json()) as { results: Array<{ listId: string; groupId: string }> };
    const twinListC1 = twinMeta.results.find((r) => r.groupId === c1.groupId)!.listId;

    // 2. Two distinct lists with the EXACT same publishedAt -> NEVER interleave!
    const sameTime = '2026-12-29T06:00:00.000Z';
    const mk = async (groupId: string, title: string, bodies: string[]) => {
      const res = await appFor(admin).request(`/api/admin/cohorts/${groupId}/lists`, json({
        title,
        items: bodies.map((body) => ({ kind: 'text', body })),
      }));
      const { list } = (await res.json()) as { list: { id: string; revision: number } };
      await appFor(admin).request(`/api/admin/cohorts/${groupId}/lists/${list.id}/publish`, json({ expectedRevision: list.revision }));
      await t.sql`UPDATE broadcast_lists SET published_at = ${sameTime} WHERE id = ${list.id}`;
      return list.id;
    };
    const eqA = await mk(c1.groupId, 'Equal A', ['A-1', 'A-2']);
    const eqB = await mk(c2.groupId, 'Equal B', ['B-1', 'B-2']);

    // Check dual student feed:
    // - Equal-timestamp distinct lists grouped cleanly by listId (never interleaved A-1, B-1, A-2, B-2)
    // - Cross-cohort twins shown ONCE (2 items, not 4)
    // - own === false for student; own === true for admin author (without leaking profileId)
    const dualFeedRes = await appFor(dual).request('/api/lists/items');
    const dualFeedRaw = await dualFeedRes.text();
    expect(dualFeedRaw).not.toContain(admin.profileId);
    const dualFeed = JSON.parse(dualFeedRaw) as Feed;
    expect(dualFeed.shared.every((i) => i.own === false)).toBe(true);
    const eqItems = dualFeed.shared.filter((i) => i.listId === eqA || i.listId === eqB);
    expect(eqItems.map((i) => i.body)).toEqual(
      eqA < eqB ? ['A-1', 'A-2', 'B-1', 'B-2'] : ['B-1', 'B-2', 'A-1', 'A-2'],
    );
    const twinItems = dualFeed.shared.filter((i) => i.body.startsWith('Twin line'));
    expect(twinItems.map((i) => i.body)).toEqual(['Twin line A', 'Twin line B']);

    const adminFeed = (await (await appFor(admin).request('/api/lists/items')).json()) as Feed;
    expect(adminFeed.shared.length).toBeGreaterThan(0);
    expect(adminFeed.shared.every((i) => i.own === true)).toBe(true);

    // 3. Passing Twin line A moves BOTH cohort copies out of shared into ONE archived entry
    const twinA = twinItems[0]!;
    const twinB = twinItems[1]!;
    expect((await appFor(dual).request(`/api/lists/items/${twinA.id}/dismiss`, { method: 'PUT' })).status).toBe(204);
    const afterPass = (await (await appFor(dual).request('/api/lists/items')).json()) as Feed;
    expect(afterPass.shared.filter((i) => i.body === 'Twin line A')).toHaveLength(0);
    expect(afterPass.archived.filter((i) => i.body === 'Twin line A')).toHaveLength(1);

    // 4. Saving Twin line B then DELETING the saved inspiration puts it into Archived (NEVER back in shared!)
    const saveBKey = listSaveRequestId(twinB.id, twinB.revision, 1);
    const savedB = await appFor(dual).request('/api/inspirations', json(
      { text: twinB.body, fromList: { itemId: twinB.id, revision: twinB.revision, times: 1 } },
      { 'Idempotency-Key': saveBKey },
    ));
    expect(savedB.status).toBe(201);
    const { inspiration: savedBInsp } = (await savedB.json()) as { inspiration: { id: string } };
    const afterSave = (await (await appFor(dual).request('/api/lists/items')).json()) as Feed;
    expect(afterSave.shared.filter((i) => i.body === 'Twin line B')).toHaveLength(0);
    expect(afterSave.archived.filter((i) => i.body === 'Twin line B')).toHaveLength(0);

    expect((await appFor(dual).request(`/api/inspirations/${savedBInsp.id}`, { method: 'DELETE' })).status).toBe(200);
    const afterDel = (await (await appFor(dual).request('/api/lists/items')).json()) as Feed;
    expect(afterDel.shared.filter((i) => i.body === 'Twin line B')).toHaveLength(0);
    expect(afterDel.archived.filter((i) => i.body === 'Twin line B')).toHaveLength(1);
    const listDetailAfterDel = (await (await appFor(dual).request(`/api/lists/${twinB.listId}`)).json()) as {
      list: { items: Array<{ id: string; dismissedAt: string | null }> };
    };
    expect(listDetailAfterDel.list.items.find((i) => i.id === twinB.id)?.dismissedAt).not.toBeNull();

    // 5. Passing an item from Shared (without calling /opened) counts as opened in countListReach
    const passOnlyStudent = await joinMember('Pass Only', c1.joinCode);
    const passOnlyFeed = (await (await appFor(passOnlyStudent).request('/api/lists/items')).json()) as Feed;
    const eqAItem = passOnlyFeed.shared.find((i) => i.listId === eqA)!;
    expect((await appFor(passOnlyStudent).request(`/api/lists/items/${eqAItem.id}/dismiss`, { method: 'PUT' })).status).toBe(204);
    const reach = await countListReach(t.db as never, [eqA]);
    expect(reach.get(eqA)!.openedRaw).toBe(1);
    expect(reach.get(eqA)!.savedRaw).toBe(0);

    // 6. Taking down eqA removes only eqA's items while eqB and twin lists stay untouched
    const [eqARow] = await t.sql`SELECT revision FROM broadcast_lists WHERE id = ${eqA}`;
    expect((await appFor(admin).request(`/api/admin/cohorts/${c1.groupId}/lists/${eqA}/archive`, json({ expectedRevision: eqARow!.revision }))).status).toBe(200);
    const afterArchive = (await (await appFor(dual).request('/api/lists/items')).json()) as Feed;
    expect(afterArchive.shared.some((i) => i.listId === eqA)).toBe(false);
    expect(afterArchive.shared.filter((i) => i.listId === eqB)).toHaveLength(2);
    expect(afterArchive.archived.some((i) => i.listId === twinListC1 || i.body === 'Twin line A')).toBe(true);
  });
});

describe('every line of the programs somebody is in (GET /api/lists/lines)', () => {
  it('gives a member every standing line with its session and their own save alone, and anybody else nothing', async () => {
    const { org, groupId, joinCode, momentId } = await setupCohort('Winter school');
    const member = await joinMember('Member', joinCode), mate = await joinMember('Mate', joinCode);
    const outsider = await seedPerson('Outsider');
    const made = await appFor(org).request(`/api/groups/${groupId}/lists`, json({ title: 'Said there', groupMomentId: momentId,
      items: [{ kind: 'text', body: 'Start with one shop.' }, { kind: 'text', body: 'Close on time.' }] }));
    const { list } = await made.json() as { list: { id: string; revision: number } };
    type Lines = { lines: Array<{ id: string; listId: string; momentId: string | null; body: string; revision: number; inspirationId: string | null }> };
    const read = async (who: Person) => (await (await appFor(who).request('/api/lists/lines')).json() as Lines).lines;
    expect(await read(member), 'a draft was shown').toEqual([]);
    expect((await appFor(org).request(`/api/groups/${groupId}/lists/${list.id}/publish`, json({ expectedRevision: list.revision }))).status).toBe(200);

    const [first, second] = await read(member);
    expect([first!.body, second!.body]).toEqual(['Start with one shop.', 'Close on time.']);
    expect(first).toMatchObject({ listId: list.id, momentId, inspirationId: null });
    expect(await read(outsider)).toEqual([]);

    /* Passed over is still there: there is no third place for it. */
    expect((await appFor(member).request(`/api/lists/items/${second!.id}/dismiss`, { method: 'PUT' })).status).toBe(204);
    const saved = await appFor(member).request('/api/inspirations', json({ text: first!.body, fromList: { itemId: first!.id, revision: first!.revision, times: 1 } },
      { 'Idempotency-Key': listSaveRequestId(first!.id, first!.revision, 1) }));
    const { inspiration } = await saved.json() as { inspiration: { id: string } };
    expect((await read(member)).map((line) => line.inspirationId)).toEqual([inspiration.id, null]);
    /* Who else added it is nobody's to see: not a classmate's, not the organizer's. */
    for (const other of [mate, org]) expect(JSON.stringify(await read(other))).not.toContain(inspiration.id);

    /* Their own list says which session it came from, and says it to them alone. */
    const from = async (who: Person) => ((await (await appFor(who).request('/api/inspirations')).json()) as { inspirations: Array<{ id: string; fromProgram?: { key: string; title: string } }> }).inspirations;
    expect(await from(member)).toMatchObject([{ id: inspiration.id, fromProgram: { key: momentId, title: 'OpenAI Visit' } }]);
    /* A key on their own machine reads their saves, never which program's session one is from. */
    const keyed = { ...member, session: { ...member.session, keyScoped: true as const, keeperAccess: 'read_capture' as const } };
    expect((await from(keyed)).map((row) => [row.id, row.fromProgram])).toEqual([[inspiration.id, undefined]]);
    /* Rewritten in their own words it is still from there; thrown away and brought back, too. */
    expect((await appFor(member).request(`/api/inspirations/${inspiration.id}`, { ...put({ text: 'One shop, then.' }), method: 'PATCH' })).status).toBe(200);
    expect((await from(member))[0]!.fromProgram).toEqual({ key: momentId, title: 'OpenAI Visit' });
    expect((await appFor(member).request(`/api/inspirations/${inspiration.id}`, { method: 'DELETE' })).status).toBeLessThan(300);
    expect((await read(member))[0]!.inspirationId, 'thrown away, and still said to be theirs').toBeNull();
    expect((await appFor(member).request(`/api/inspirations/deleted/${inspiration.id}/restore`, { method: 'POST' })).status).toBe(200);
    expect((await read(member))[0]!.inspirationId).toBe(inspiration.id);
    expect((await from(member))[0]!.fromProgram).toEqual({ key: momentId, title: 'OpenAI Visit' });

    await t.sql`UPDATE group_moments SET removed_at = now() WHERE id = ${momentId}`;
    expect((await from(member))[0]!.fromProgram).toEqual({ key: list.id, title: 'Said there' });
    expect((await read(member)).map((line) => line.momentId)).toEqual([null, null]);

    cohortsOn = false;
    try {
      const off = await appFor(member).request('/api/lists/lines');
      expect(off.status === 404 || ((await off.json()) as Lines).lines.length === 0).toBe(true);
    } finally { cohortsOn = true; }
    await t.sql`DELETE FROM group_members WHERE profile_id = ${member.profileId}`;
    expect(await read(member), 'somebody who left still reads it').toEqual([]);
    expect((await from(member)).map((row) => [row.id, row.fromProgram]), 'the save went with the seat, or kept its name').toEqual([[inspiration.id, undefined]]);
  });

  /* 2026-12-31: a line taken down while it was read left its session saying that nothing had come yet. */
  it('names the sessions whose every line was taken down, and only those', async () => {
    const { org, groupId, joinCode, momentId } = await setupCohort('Taken down');
    const member = await joinMember('Member', joinCode), outsider = await seedPerson('Outside');
    const read = async (who: Person) => (await (await appFor(who).request('/api/lists/lines')).json()) as { lines: Array<{ id: string }>; emptied: string[] };
    expect((await read(member)).emptied, 'nothing ever came').toEqual([]);
    const made = await appFor(org).request(`/api/groups/${groupId}/lists`, json({ title: 'Said there', groupMomentId: momentId,
      items: [{ kind: 'text', body: 'Start with one shop.' }, { kind: 'text', body: 'Close on time.' }] }));
    const { list } = await made.json() as { list: { id: string; revision: number } };
    expect((await read(member)).emptied, 'a draft is nothing that came').toEqual([]);
    expect((await appFor(org).request(`/api/groups/${groupId}/lists/${list.id}/publish`, json({ expectedRevision: list.revision }))).status).toBe(200);
    const { lines, emptied } = await read(member);
    expect([lines.length, emptied]).toEqual([2, []]);
    await t.sql`UPDATE broadcast_items SET removed_at = now() WHERE id = ${lines[0]!.id}`;
    expect((await read(member)).emptied).toEqual([]);
    await t.sql`UPDATE broadcast_items SET removed_at = now() WHERE id = ${lines[1]!.id}`;
    expect(await read(member)).toEqual({ lines: [], emptied: [momentId] });
    expect(await read(outsider)).toEqual({ lines: [], emptied: [] });
  });

  /* Which line it was, and who had pressed it, is in nobody's answer: only a person's own screen, which pressed it, knows. */
  it('says a session was emptied in the same words to whoever pressed a line and whoever did not', async () => {
    const { org, groupId, joinCode, momentId } = await setupCohort('Pressed and gone');
    const member = await joinMember('Member', joinCode), mate = await joinMember('Mate', joinCode);
    const { list } = await (await appFor(org).request(`/api/groups/${groupId}/lists`, json({ title: 'Said there', groupMomentId: momentId,
      items: [{ kind: 'text', body: 'Start with one shop.' }] }))).json() as { list: { id: string; revision: number } };
    expect((await appFor(org).request(`/api/groups/${groupId}/lists/${list.id}/publish`, json({ expectedRevision: list.revision }))).status).toBe(200);
    const read = async (who: Person) => (await appFor(who).request('/api/lists/lines')).text();
    const line = (JSON.parse(await read(member)) as { lines: Array<{ id: string; revision: number; body: string }> }).lines[0]!;
    const [mates, orgs] = [await read(mate), await read(org)];
    expect((await appFor(member).request('/api/inspirations', json({ text: line.body, fromList: { itemId: line.id, revision: line.revision, times: 1 } },
      { 'Idempotency-Key': listSaveRequestId(line.id, line.revision, 1) }))).status).toBe(201);
    expect([await read(mate), await read(org)], 'a press was told').toEqual([mates, orgs]);
    await t.sql`UPDATE broadcast_items SET removed_at = now() WHERE id = ${line.id}`;
    const only = JSON.stringify({ lines: [], emptied: [momentId] });
    expect([await read(member), await read(mate), await read(org)]).toEqual([only, only, only]);
  });

  it('one line sent to two programs is one add for somebody in both', async () => {
    const first = await setupCohort('First'), second = await setupCohort('Second', first.org);
    const member = await joinMember('Both', first.joinCode), admin = await seedPerson('Admin', { email: ADMIN_EMAIL, verified: true });
    expect((await appFor(member).request('/api/groups/join', json({ code: second.joinCode, noticeVersion: COHORT_NOTICE_VERSION, locale: 'en-US' }))).status).toBe(200);
    const sent = await appFor(admin).request('/api/admin/cohorts/broadcast', json({ requestId: randomUUID(), groupIds: [first.groupId, second.groupId], title: 'For both', items: [{ kind: 'text', body: 'Said to both.' }, { kind: 'text', body: 'Another.' }], publish: true }));
    expect(sent.status).toBe(201);
    type Line = { id: string; groupId: string; body: string; revision: number; inspirationId: string | null };
    const read = async () => ((await (await appFor(member).request('/api/lists/lines')).json()) as { lines: Line[] }).lines;
    const mine = (await read()).find((line) => line.groupId === first.groupId && line.body === 'Said to both.')!;
    const saved = await appFor(member).request('/api/inspirations', json({ text: mine.body, fromList: { itemId: mine.id, revision: mine.revision, times: 1 } }, { 'Idempotency-Key': listSaveRequestId(mine.id, mine.revision, 1) }));
    const { inspiration } = await saved.json() as { inspiration: { id: string } };
    expect((await read()).map((line) => [line.body, line.inspirationId]).sort()).toEqual([['Another.', null], ['Another.', null], ['Said to both.', inspiration.id], ['Said to both.', inspiration.id]]);
  });
});
