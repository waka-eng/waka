/**
 * End-to-end DB contract tests for broadcast lists, admin/cohort authoring,
 * `fromList` saves, revisions, heldBack counts, replaceMoments, and affinity
 * exclusion (goal `broadcast-lists`, Phase 2).
 */
import { Hono, type MiddlewareHandler } from 'hono';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { createTestDatabase, type TestDatabase } from '../../test/helpers/index.js';
import { listSaveRequestId } from '../lib/broadcast-lists.js';
import { readCohortAffinity } from '../lib/cohort-affinity.js';
import { COHORT_NOTICE_VERSION } from '../lib/cohort-notice.js';
import type { AuthEnv } from '../lib/middleware.js';
import type { AuthenticatedSession } from '../lib/session.js';
import { createAdminListRoutes } from './admin-lists.js';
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
  app.route('/api/admin/lists', createAdminListRoutes({ getDatabase: dbDep, authMiddleware: auth, hubAvailable: () => hubOn }));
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

async function setupCohort() {
  const org = await seedPerson('Org', { email: ORGANIZER_EMAIL, verified: true, accountCreatedAt: new Date(Date.now() - 60_000) });
  const created = await appFor(org).request('/api/groups', json({ name: 'SNUTI 2027', timezone: 'Asia/Seoul' }));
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

describe('broadcast lists authorization & tenancy', () => {
  it('enforces 401 before hub gate, 404 when hub off, 403 for non-admin/unverified/agent/key/guest', async () => {
    hubOn = false;
    expect((await appFor(null).request('/api/admin/lists')).status).toBe(401);
    expect((await appFor(null).request('/api/lists')).status).toBe(401);

    const admin = await seedPerson('Admin', { email: ADMIN_EMAIL, verified: true });
    expect((await appFor(admin).request('/api/admin/lists')).status).toBe(404);

    hubOn = true;
    const unverifiedAdmin = await seedPerson('Unverified', { email: 'unverified@example.test', verified: false });
    expect((await appFor(unverifiedAdmin).request('/api/admin/lists')).status).toBe(403);

    const regular = await seedPerson('Regular', { verified: true });
    expect((await appFor(regular).request('/api/admin/lists')).status).toBe(403);

    const agent = await seedPerson('Agent', { email: 'agent@example.test', verified: true, type: 'agent' });
    expect((await appFor(agent).request('/api/admin/lists')).status).toBe(403);
    expect((await appFor(agent).request('/api/lists')).status).toBe(403);

    const keyUser = await seedPerson('KeyUser', { email: 'key@example.test', verified: true, keyScoped: true });
    expect((await appFor(keyUser).request('/api/admin/lists')).status).toBe(403);
    expect((await appFor(keyUser).request('/api/lists')).status).toBe(403);

    const guest = await seedPerson('Guest', { guest: true });
    expect((await appFor(guest).request('/api/lists')).status).toBe(403);

    expect((await appFor(admin).request('/api/admin/lists')).status).toBe(200);
  });

  it('serves global lists even when WAKA_COHORTS is off, hides drafts/archived/unseated cohort lists with 404, and strips author id', async () => {
    const admin = await seedPerson('Admin', { email: ADMIN_EMAIL, verified: true, accountCreatedAt: new Date(Date.now() - 60_000) });
    const reader = await seedPerson('Reader', { accountCreatedAt: new Date(Date.now() - 60_000) });
    const { org, groupId, joinCode, momentId } = await setupCohort();
    const outsider = await seedPerson('Outsider', { accountCreatedAt: new Date(Date.now() - 60_000) });
    const member = await joinMember('Member', joinCode);

    // Global draft -> invisible to reader (404)
    const gCreate = await appFor(admin).request('/api/admin/lists', json({
      title: 'Global Sparks',
      items: [{ kind: 'text', body: 'Small sharp tools win.' }],
    }));
    expect(gCreate.status).toBe(201);
    const { list: gDraft } = await gCreate.json() as { list: { id: string; revision: number } };
    expect((await appFor(reader).request(`/api/lists/${gDraft.id}`)).status).toBe(404);

    // Publish global list
    const gPub = await appFor(admin).request(`/api/admin/lists/${gDraft.id}/publish`, json({ expectedRevision: gDraft.revision }));
    expect(gPub.status).toBe(200);

    // Cohort draft + publish
    const cCreate = await appFor(org).request(`/api/groups/${groupId}/lists`, json({
      title: 'OpenAI Takeaways',
      groupMomentId: momentId,
      items: [{ kind: 'text', body: 'Ship in 48 hours.' }],
    }));
    expect(cCreate.status).toBe(201);
    const { list: cDraft } = await cCreate.json() as { list: { id: string; revision: number } };
    expect((await appFor(member).request(`/api/lists/${cDraft.id}`)).status).toBe(404);
    const cPub = await appFor(org).request(`/api/groups/${groupId}/lists/${cDraft.id}/publish`, json({ expectedRevision: cDraft.revision }));
    expect(cPub.status).toBe(200);

    // Outsider cannot read cohort list
    expect((await appFor(outsider).request(`/api/lists/${cDraft.id}`)).status).toBe(404);
    // Member reads both global and cohort, and no author id is leaked
    const memRes = await appFor(member).request('/api/lists');
    const memBody = await memRes.json() as { lists: Array<{ id: string; isNew: boolean; cueEligible: boolean }> };
    expect(memBody.lists.map((l) => l.id).sort()).toEqual([cDraft.id, gDraft.id].sort());
    expect(JSON.stringify(memBody)).not.toContain(admin.profileId);
    expect(JSON.stringify(memBody)).not.toContain(org.profileId);
    expect(memBody.lists.every((l) => l.isNew && l.cueEligible)).toBe(true);

    // New user created AFTER publish does NOT see older list as new
    const newcomer = await seedPerson('Newcomer', { accountCreatedAt: new Date(Date.now() + 60_000) });
    const newRes = await appFor(newcomer).request('/api/lists');
    const newBody = await newRes.json() as { lists: Array<{ id: string; isNew: boolean; cueEligible: boolean }> };
    expect(newBody.lists).toHaveLength(1);
    expect(newBody.lists[0]!.isNew).toBe(false);
    expect(newBody.lists[0]!.cueEligible).toBe(false);

    // Turning cohorts off keeps global list readable and hides cohort list
    cohortsOn = false;
    expect((await appFor(member).request(`/api/lists/${gDraft.id}`)).status).toBe(200);
    expect((await appFor(member).request(`/api/lists/${cDraft.id}`)).status).toBe(404);
  });
});

describe('broadcast lists authoring, revisions, heldBack counts, and replaceMoments', () => {
  it('enforces revision conflicts, stable item ids, soft-remove after publish, empty publish refusal, heldBack floor, and replaceMoments', async () => {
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

    // heldBack floor: author opening does not count; 4 members -> null; 5th member -> 5
    await appFor(org).request(`/api/lists/${empty.id}/opened`, { method: 'PUT' });
    const members: Person[] = [];
    for (let i = 0; i < 4; i += 1) {
      const m = await joinMember(`M${i}`, joinCode);
      members.push(m);
      expect((await appFor(m).request(`/api/lists/${empty.id}/opened`, { method: 'PUT' })).status).toBe(204);
    }
    const c4 = await (await appFor(org).request(`/api/groups/${groupId}/lists`)).json() as { lists: Array<{ counts: { openers: number | null } }> };
    expect(c4.lists[0]!.counts.openers).toBeNull();

    const m5 = await joinMember('M5', joinCode);
    await appFor(m5).request(`/api/lists/${empty.id}/opened`, { method: 'PUT' });
    const c5 = await (await appFor(org).request(`/api/groups/${groupId}/lists`)).json() as { lists: Array<{ counts: { openers: number | null } }> };
    expect(c5.lists[0]!.counts.openers).toBe(5);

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
    const user = await seedPerson('Reader', { accountCreatedAt: new Date(Date.now() - 60_000) });

    const created = await appFor(admin).request('/api/admin/lists', json({
      title: 'Foundations',
      items: [{ kind: 'text', body: 'Original quote.' }],
    }));
    const { list: draft } = await created.json() as { list: { id: string; revision: number; items: Array<{ id: string; revision: number }> } };
    const pub = await appFor(admin).request(`/api/admin/lists/${draft.id}/publish`, json({ expectedRevision: draft.revision }));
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
    const edited = await appFor(admin).request(`/api/admin/lists/${draft.id}`, put({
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
    await appFor(admin).request(`/api/admin/lists/${draft.id}/archive`, json({ expectedRevision: live2.revision }));
    const user2 = await seedPerson('OfflineReader');
    const keyLost = listSaveRequestId(item.id, 2, 1);
    const lostRes = await appFor(user2).request('/api/inspirations', json(
      { text: 'Edited quote.', fromList: { itemId: item.id, revision: 2, times: 1 } },
      { 'Idempotency-Key': keyLost },
    ));
    expect(lostRes.status).toBe(201);
    const linkLost = await t.sql`SELECT * FROM broadcast_item_saves WHERE profile_id = ${user2.profileId}`;
    expect(linkLost).toHaveLength(0);

    // Person-to-person affinity excludes pairs where BOTH saves are arrived_via='list'
    const { groupId, joinCode } = await setupCohort();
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
});
