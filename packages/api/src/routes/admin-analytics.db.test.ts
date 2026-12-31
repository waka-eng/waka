/**
 * DB contract tests for `GET /api/admin/analytics` and `GET /api/admin/analytics/status`
 * (goal `admin-console`, Phase 2).
 *
 * Proves:
 * - Strict 401/403/404 auth matrix + `Cache-Control: private, no-store`
 * - Works when `WAKA_COHORTS` is OFF (200 with `sharedLists/programs = { state: 'off' }`)
 * - Per-section fault isolation (each section failing alone leaves the other 4 `ok`)
 * - Role exclusions (guests, agents, allowlisted admins, cohort owners) & Seoul midnight cutoff
 * - Zero PII and strict allow-listed response keys across every section
 * - Passes cleanly over a `max: 1` single-connection Postgres pool (`WAKA_DB_POOL_MAX=1`)
 */
import { sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/postgres-js';
import { Hono, type MiddlewareHandler } from 'hono';
import postgres from 'postgres';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { createTestDatabase, type TestDatabase } from '../../test/helpers/index.js';
import * as schema from '../db/index.js';
import { ADMIN_ADDRESS, analyticsQueryIds } from '../lib/analytics-queries.js';
import { readAdminAnalytics, type AdminAnalyticsReaders } from '../lib/admin-analytics.js';
import { listSaveRequestId } from '../lib/broadcast-lists.js';
import { COHORT_NOTICE_VERSION } from '../lib/cohort-notice.js';
import type { AuthEnv } from '../lib/middleware.js';
import type { AuthenticatedSession } from '../lib/session.js';
import type { SignupConfig } from '../lib/signup-admission.js';
import { createAdminAnalyticsRoutes } from './admin-analytics.js';
import { createAdminCohortRoutes } from './admin-cohorts.js';
import { createCohortRoutes } from './cohorts.js';
import { createInspirationsRoutes } from './inspirations.js';

let t: TestDatabase;
let seq = 0;
let hubOn = true;
let cohortsOn = true;
// Fixed clock: 2027-01-20 12:00:00+09:00 === 2027-01-20T03:00:00.000Z
// Finished 7 Seoul days: 2027-01-13 .. 2027-01-19 (`todayStart` = 2027-01-19T15:00:00.000Z)
const NOW = new Date('2027-01-20T03:00:00.000Z');
const ADMIN_EMAIL = 'admin@analytics.test';
const OWNER_EMAIL = 'owner@analytics.test';
let signupCfg: SignupConfig = { mode: 'off', creation: { stage: 'production', limits: { createHour: 50 } } };

interface Person {
  accountId: string;
  profileId: string;
  email: string;
  name: string;
  session: AuthenticatedSession;
}

beforeAll(async () => { t = await createTestDatabase(); });
afterAll(async () => { await t?.cleanup(); });
beforeEach(async () => {
  await t.truncateAll();
  hubOn = true;
  cohortsOn = true;
  signupCfg = { mode: 'off', creation: { stage: 'production', limits: { createHour: 50 } } };
  process.env.WAKA_ADMIN_EMAILS = `${ADMIN_EMAIL},unverified@analytics.test,agent@analytics.test,key@analytics.test`;
  process.env.WAKA_COHORTS = '1';
  process.env.WAKA_FIRST_VISIT = '1';
});

async function seedPerson(
  name: string,
  opts: {
    email?: string;
    type?: 'human' | 'agent';
    verified?: boolean;
    keyScoped?: true;
    guest?: true;
    createdAt?: Date;
  } = {},
): Promise<Person> {
  seq += 1;
  const email = opts.email ?? `person-${seq}@analytics.test`;
  const type = opts.type ?? 'human';
  const verifiedAt = opts.verified ? NOW.toISOString() : null;
  const createdAt = (opts.createdAt ?? new Date('2027-01-01T00:00:00.000Z')).toISOString();
  const [account] = await t.sql`
    INSERT INTO accounts (email, email_verified_at, guest_expires_at, created_at)
    VALUES (${email}, ${verifiedAt}, ${opts.guest ? new Date(NOW.getTime() + 86_400_000).toISOString() : null}, ${createdAt})
    RETURNING id`;
  const [profile] = await t.sql`
    INSERT INTO profiles (account_id, type, name)
    VALUES (${account!.id}, ${type}, ${name})
    RETURNING id`;
  const [sessionRow] = await t.sql`
    INSERT INTO sessions (profile_id, token_hash, expires_at)
    VALUES (${profile!.id}, ${`aa-hash-${seq}`}, now() + interval '1 hour')
    RETURNING id`;
  return {
    accountId: account!.id as string,
    profileId: profile!.id as string,
    email,
    name,
    session: {
      sessionId: sessionRow!.id as string,
      account: { id: account!.id as string, email, emailVerified: Boolean(opts.verified) },
      profile: { id: profile!.id as string, accountId: account!.id as string, type, name, preferredLocale: 'en-US' },
      ...(opts.keyScoped ? { keyScoped: true as const, keeperAccess: 'read_capture' as const } : {}),
      ...(opts.guest ? { guest: true as const } : {}),
    },
  };
}

function appFor(person: Person | null, readers?: AdminAnalyticsReaders): Hono<AuthEnv> {
  const auth: MiddlewareHandler<AuthEnv> = async (c, next) => {
    if (!person) return c.json({ error: 'Authentication required' }, 401);
    c.set('session', person.session);
    await next();
  };
  const dbDep = () => t.db as never;
  const app = new Hono<AuthEnv>();
  app.route(
    '/api/admin/analytics',
    createAdminAnalyticsRoutes({
      getDatabase: dbDep,
      authMiddleware: auth,
      hubAvailable: () => hubOn,
      cohortsOn: () => cohortsOn,
      now: () => NOW,
      signupConfig: () => signupCfg,
      readers,
    }),
  );
  app.route(
    '/api/admin/cohorts',
    createAdminCohortRoutes({
      getDatabase: dbDep,
      authMiddleware: auth,
      hubAvailable: () => hubOn,
      cohortsOn: () => cohortsOn,
    }),
  );
  app.route(
    '/api/groups',
    createCohortRoutes({
      getDatabase: dbDep,
      authMiddleware: auth,
      available: () => cohortsOn,
      mayOrganize: (email) => email === OWNER_EMAIL || email === ADMIN_EMAIL,
    }),
  );
  app.route('/api/inspirations', createInspirationsRoutes({ getDatabase: dbDep, authMiddleware: auth }));
  return app;
}

const json = (body: unknown, extraHeaders: Record<string, string> = {}) => ({
  method: 'POST',
  headers: { 'Content-Type': 'application/json', ...extraHeaders },
  body: JSON.stringify(body),
});

/** A section's numbers, without when they were counted and what was asked. */
const numbersOf = (section: object) => {
  const { countedAt: _at, queries: _queries, ...numbers } = section as { countedAt?: string; queries?: unknown };
  return numbers;
};

describe('/api/admin/analytics auth, cohorts-off, and fault isolation', () => {
  it('enforces 401/403/404 matrix and serves 200 with cohorts off', async () => {
    hubOn = false;
    expect((await appFor(null).request('/api/admin/analytics')).status).toBe(401);
    expect((await appFor(null).request('/api/admin/analytics/status')).status).toBe(401);

    const admin = await seedPerson('Admin', { email: ADMIN_EMAIL, verified: true });
    expect((await appFor(admin).request('/api/admin/analytics')).status).toBe(404);
    expect((await appFor(admin).request('/api/admin/analytics/status')).status).toBe(404);

    hubOn = true;
    const unverified = await seedPerson('Unverified', { email: 'unverified@analytics.test', verified: false });
    const regular = await seedPerson('Regular', { verified: true });
    const agent = await seedPerson('Agent', { email: 'agent@analytics.test', verified: true, type: 'agent' });
    const keyUser = await seedPerson('KeyUser', { email: 'key@analytics.test', verified: true, keyScoped: true });
    const guest = await seedPerson('Guest', { guest: true });
    for (const caller of [unverified, regular, agent, keyUser, guest]) {
      expect((await appFor(caller).request('/api/admin/analytics')).status).toBe(403);
      expect((await appFor(caller).request('/api/admin/analytics/status')).status).toBe(403);
    }

    // Cohorts OFF -> still 200 with cohort sections `off` and empty spend
    cohortsOn = false;
    const statusRes = await appFor(admin).request('/api/admin/analytics/status');
    expect(statusRes.status).toBe(200);
    expect(statusRes.headers.get('cache-control')).toBe('private, no-store');
    expect(await statusRes.json()).toMatchObject({
      cohorts: false,
      running: { state: 'ok', needsLook: [], spend: [] },
    });

    const fullRes = await appFor(admin).request('/api/admin/analytics');
    expect(fullRes.status).toBe(200);
    expect(fullRes.headers.get('cache-control')).toBe('private, no-store');
    const body = await fullRes.json() as Record<string, { state: string }>;
    expect(body.running!.state).toBe('ok');
    expect(body.journey!.state).toBe('ok');
    expect(body.totals!.state).toBe('ok');
    expect(body.sharedLists).toEqual({ state: 'off' });
    expect(body.programs).toEqual({ state: 'off' });
  });

  it('isolates each failing section so the remaining four stay ok', async () => {
    const admin = await seedPerson('Admin', { email: ADMIN_EMAIL, verified: true });
    const sections = ['running', 'journey', 'totals', 'sharedLists', 'programs'] as const;
    for (const failing of sections) {
      const res = await appFor(admin, {
        [failing]: async () => { throw new Error('boom'); },
      }).request('/api/admin/analytics');
      expect(res.status).toBe(200);
      const body = await res.json() as Record<string, { state: string }>;
      for (const name of sections) {
        expect(body[name]!.state, `${name} when ${failing} fails`).toBe(name === failing ? 'failed' : 'ok');
      }
    }
  });
});

describe('/api/admin/analytics seeded metrics, privacy allow-list, Seoul boundaries, and pool max 1', () => {
  it('computes accurate suppressed metrics, excludes non-eligible accounts & today Seoul rows, leaks zero PII, and passes with pool max 1', async () => {
    const admin = await seedPerson('TopSecretAdminName', { email: ADMIN_EMAIL, verified: true, createdAt: new Date('2027-01-19T05:00:00.000Z') });
    const owner = await seedPerson('TopSecretOwnerName', { email: OWNER_EMAIL, verified: true, createdAt: new Date('2027-01-19T05:00:00.000Z') });
    const guest = await seedPerson('TopSecretGuestName', { guest: true, createdAt: new Date('2027-01-19T05:00:00.000Z') });
    const agent = await seedPerson('TopSecretAgentName', { type: 'agent', createdAt: new Date('2027-01-19T05:00:00.000Z') });

    // Create two cohorts: one owned by admin (10 students), one owned by owner (3 students, below floor)
    const bigRes = await appFor(admin).request('/api/admin/cohorts', json({ name: 'SNU Winter', timezone: 'Asia/Seoul' }));
    const { cohort: bigCohort } = await bigRes.json() as { cohort: { id: string; joinCode: string } };
    const smallRes = await appFor(owner).request('/api/groups', json({ name: 'Tiny Pilot', timezone: 'Asia/Seoul' }));
    const { cohort: smallCohort } = await smallRes.json() as { cohort: { id: string; joinCode: string } };

    // Publish one broadcast list in SNU Winter
    const listRes = await appFor(admin).request(`/api/admin/cohorts/${bigCohort.id}/lists`, json({
      title: 'Day One Quotes',
      items: [{ kind: 'text', body: 'Keep small sharp tools.' }],
    }));
    const { list: draft } = await listRes.json() as { list: { id: string; revision: number; items: Array<{ id: string; revision: number }> } };
    await appFor(admin).request(`/api/admin/cohorts/${bigCohort.id}/lists/${draft.id}/publish`, json({ expectedRevision: draft.revision }));
    const listItem = draft.items[0]!;

    // Seed 10 eligible students:
    // - 5 created in `earlier` window (2027-01-15T03:00:00Z = Jan 15 12:00 KST)
    // - 5 created in `yesterday` window (2027-01-19T03:00:00Z = Jan 19 12:00 KST)
    // Plus 2 created AFTER Seoul midnight today (2027-01-19T16:00:00Z = Jan 20 01:00 KST) -> must NOT count in finished days!
    const earlierStudents: Person[] = [];
    const yesterdayStudents: Person[] = [];
    const secretWords = 'ZEBRA_PRIVATE_CAPTURE_PHRASE_991';

    for (let i = 0; i < 5; i += 1) {
      const p = await seedPerson(`EarlierStudent_${i}`, { createdAt: new Date('2027-01-15T03:00:00.000Z') });
      earlierStudents.push(p);
      await appFor(p).request('/api/groups/join', json({ code: bigCohort.joinCode, noticeVersion: COHORT_NOTICE_VERSION, locale: 'en-US' }));
      // Activity yesterday + week
      await t.sql`INSERT INTO account_activity_days (account_id, day) VALUES (${p.accountId}, '2027-01-15'), (${p.accountId}, '2027-01-19')`;
      // First-day own save (1h after signup) + reaction (10s after save)
      const [insp] = await t.sql`
        INSERT INTO inspirations (profile_id, text, source, created_at)
        VALUES (${p.profileId}, ${`${secretWords} own ${i}`}, 'app', '2027-01-15T04:00:00.000Z')
        RETURNING id`;
      await t.sql`
        INSERT INTO save_reactions (profile_id, inspiration_id, line, created_at)
        VALUES (${p.profileId}, ${insp!.id}, ${`${secretWords} reaction`}, '2027-01-15T04:00:10.000Z')`;
      // Recent 24h save + reaction for answerTime latency (5s each)
      const [latInsp] = await t.sql`
        INSERT INTO inspirations (profile_id, text, source, created_at)
        VALUES (${p.profileId}, ${`> quoted ai chat ${secretWords}`}, 'app', '2027-01-20T01:00:00.000Z')
        RETURNING id`;
      await t.sql`
        INSERT INTO save_reactions (profile_id, inspiration_id, line, created_at)
        VALUES (${p.profileId}, ${latInsp!.id}, 'Short line', '2027-01-20T01:00:05.000Z')`;
      // Feedback verdict + correction in window
      await t.sql`
        INSERT INTO feedback (profile_id, target_type, target_id, value, correction_text, created_at)
        VALUES (${p.profileId}, 'signal', ${insp!.id}, 'true', ${`${secretWords} fix`}, '2027-01-18T03:00:00.000Z')`;
      // Week reading given & answered in window
      await t.sql`
        INSERT INTO week_readings (group_id, profile_id, body, inspiration_ids, saves_read, written_at, verdict, answered_at)
        VALUES (${bigCohort.id}, ${p.profileId}, ${`${secretWords} week`}, ARRAY[${insp!.id}]::uuid[], 1, '2027-01-18T03:00:00.000Z', 'partly', '2027-01-18T05:00:00.000Z')`;
      // Settled list save (10 days ago: Jan 10) + reflection + own save 5 days later (Jan 15 above!)
      const [listInsp] = await t.sql`
        INSERT INTO inspirations (profile_id, text, source, arrived_via, created_at)
        VALUES (${p.profileId}, 'Keep small sharp tools.', 'app', 'list', '2027-01-10T03:00:00.000Z')
        RETURNING id`;
      await t.sql`
        INSERT INTO broadcast_item_saves (profile_id, item_id, inspiration_id, item_revision, times, saved_at)
        VALUES (${p.profileId}, ${listItem.id}, ${listInsp!.id}, 1, 1, '2027-01-10T03:00:00.000Z')`;
      await t.sql`
        INSERT INTO reflections (profile_id, inspiration_id, question, answer, skipped, created_at)
        VALUES (${p.profileId}, ${listInsp!.id}, 'Why?', ${`${secretWords} reflection`}, false, '2027-01-10T04:00:00.000Z')`;
      // Older non-window own save (Jan 9) so each earlierStudent has 3 own non-list inspirations for signal promotion
      const [olderInsp] = await t.sql`
        INSERT INTO inspirations (profile_id, text, source, created_at)
        VALUES (${p.profileId}, ${`${secretWords} older ${i}`}, 'app', '2027-01-09T03:00:00.000Z')
        RETURNING id`;
      // Layer 2 (2 active signals promoted legitimately via 3 evidence rows + 1 retired signal that must NOT count)
      for (const label of ['A', 'B'] as const) {
        const [sig] = await t.sql`
          INSERT INTO signals (profile_id, statement, status, created_at)
          VALUES (${p.profileId}, ${`${secretWords} active signal ${label} ${i}`}, 'emerging', '2027-01-16T03:00:00.000Z')
          RETURNING id`;
        for (const evidenceInspId of [insp!.id, latInsp!.id, olderInsp!.id]) {
          await t.sql`
            INSERT INTO signal_evidence (profile_id, owner_profile_id, signal_id, inspiration_id)
            VALUES (${p.profileId}, ${p.profileId}, ${sig!.id}, ${evidenceInspId})`;
        }
        await t.sql`UPDATE signals SET status = 'active' WHERE id = ${sig!.id}`;
      }
      await t.sql`
        INSERT INTO signals (profile_id, statement, status, created_at)
        VALUES (${p.profileId}, ${`${secretWords} retired signal ${i}`}, 'retired', '2027-01-17T04:00:00.000Z')`;
      // Layer 3: earlierStudents[0] refreshed today (v1 superseded Jan 17 + v2 live Jan 20 post-midnight) -> MUST still count!
      if (i === 0) {
        await t.sql`
          INSERT INTO top_of_minds (profile_id, version, status, reason, created_at)
          VALUES
            (${p.profileId}, 1, 'superseded', 'initial', '2027-01-17T05:00:00.000Z'),
            (${p.profileId}, 2, 'live', 'regenerated', '2027-01-19T16:30:00.000Z')`;
      } else {
        await t.sql`
          INSERT INTO top_of_minds (profile_id, version, status, reason, created_at)
          VALUES (${p.profileId}, 1, 'live', 'initial', '2027-01-17T05:00:00.000Z')`;
      }
      await t.sql`
        INSERT INTO top_of_mind_entries (top_of_mind_id, type, body, sort_order)
        SELECT id, 'pattern', ${`${secretWords} on their mind`}, 0 FROM top_of_minds WHERE profile_id = ${p.profileId} AND version = 1`;
      // Layer 4 (1 confirmed held principle + 1 unconfirmed minted proposal after PRINCIPLE_ASK_SINCE that must NOT count)
      await t.sql`
        INSERT INTO principles (profile_id, statement, rank, state, origin, held_since, created_at)
        VALUES
          (${p.profileId}, ${`${secretWords} held principle ${i}`}, 1, 'held', 'minted', '2027-01-18T03:00:00.000Z', '2027-01-18T03:00:00.000Z'),
          (${p.profileId}, ${`${secretWords} unconfirmed proposal ${i}`}, 2, 'held', 'minted', NULL, '2027-01-18T04:00:00.000Z')`;
      // Chats (1 active conversation with 2 user messages + 1 assistant reply; 1 soft-deleted conversation that must NOT count)
      const [conv] = await t.sql`
        INSERT INTO conversations (id, profile_id, created_at)
        VALUES (gen_random_uuid(), ${p.profileId}, '2027-01-18T02:00:00.000Z')
        RETURNING id`;
      await t.sql`
        INSERT INTO conversation_messages (id, profile_id, conversation_id, position, role, content, created_at)
        VALUES
          (gen_random_uuid(), ${p.profileId}, ${conv!.id}, 1, 'user', ${`${secretWords} chat 1`}, '2027-01-18T02:01:00.000Z'),
          (gen_random_uuid(), ${p.profileId}, ${conv!.id}, 2, 'assistant', ${`${secretWords} reply`}, '2027-01-18T02:02:00.000Z'),
          (gen_random_uuid(), ${p.profileId}, ${conv!.id}, 3, 'user', ${`${secretWords} chat 2`}, '2027-01-18T02:03:00.000Z')`;
      const [deletedConv] = await t.sql`
        INSERT INTO conversations (id, profile_id, created_at, deleted_at)
        VALUES (gen_random_uuid(), ${p.profileId}, '2027-01-18T02:00:00.000Z', '2027-01-18T06:00:00.000Z')
        RETURNING id`;
      await t.sql`
        INSERT INTO conversation_messages (id, profile_id, conversation_id, position, role, content, created_at)
        VALUES (gen_random_uuid(), ${p.profileId}, ${deletedConv!.id}, 1, 'user', ${`${secretWords} deleted chat`}, '2027-01-18T02:05:00.000Z')`;
      // MCP reads (3 reads in 28-day window)
      await t.sql`
        INSERT INTO mcp_reads (profile_id, key_kind, key_id, tool, read_at)
        VALUES
          (${p.profileId}, 'keeper', gen_random_uuid(), 'principles', '2027-01-12T03:00:00.000Z'),
          (${p.profileId}, 'keeper', gen_random_uuid(), 'recall', '2027-01-12T04:00:00.000Z'),
          (${p.profileId}, 'keeper', gen_random_uuid(), 'signals', '2027-01-12T05:00:00.000Z')`;
    }

    for (let i = 0; i < 5; i += 1) {
      const p = await seedPerson(`YesterdayStudent_${i}`, { createdAt: new Date('2027-01-19T03:00:00.000Z') });
      yesterdayStudents.push(p);
      await appFor(p).request('/api/groups/join', json({ code: bigCohort.joinCode, noticeVersion: COHORT_NOTICE_VERSION, locale: 'en-US' }));
      await t.sql`INSERT INTO account_activity_days (account_id, day) VALUES (${p.accountId}, '2027-01-19')`;
      // A reading that had nothing to say is kept too: nothing was on their mind, so it must NOT count as layer 3
      await t.sql`
        INSERT INTO top_of_minds (profile_id, version, status, reason, created_at)
        VALUES (${p.profileId}, 1, 'live', 'initial', '2027-01-19T07:00:00.000Z')`;
      // Own save with audio attachment (voice)
      const [voiceInsp] = await t.sql`
        INSERT INTO inspirations (profile_id, text, source, created_at)
        VALUES (${p.profileId}, '', 'app', '2027-01-19T05:00:00.000Z')
        RETURNING id`;
      await t.sql`
        INSERT INTO attachments (profile_id, inspiration_id, type, url, s3_key)
        VALUES (${p.profileId}, ${voiceInsp!.id}, 'audio', 'https://example.test/v.m4a', ${`k/${i}`})`;
      // Saved from shared list in window WITHOUT calling PUT /opened (counts as opened via opened∪saved!)
      const key = listSaveRequestId(listItem.id, listItem.revision, 1);
      const savedListRes = await appFor(p).request('/api/inspirations', json(
        { text: 'Keep small sharp tools.', fromList: { itemId: listItem.id, revision: listItem.revision, times: 1 } },
        { 'Idempotency-Key': key },
      ));
      expect(savedListRes.status).toBe(201);
      await t.sql`UPDATE inspirations SET created_at = '2027-01-19T06:00:00.000Z' WHERE profile_id = ${p.profileId} AND arrived_via = 'list'`;
      await t.sql`UPDATE broadcast_item_saves SET saved_at = '2027-01-19T06:00:00.000Z' WHERE profile_id = ${p.profileId}`;
    }

    // 2 post-midnight (Jan 20 Seoul) accounts + activity + cohort join -> must NOT appear in finished-day People/Active/Programs!
    for (let i = 0; i < 2; i += 1) {
      const todayPerson = await seedPerson(`TodayStudent_${i}`, { createdAt: new Date('2027-01-19T16:00:00.000Z') });
      await t.sql`INSERT INTO account_activity_days (account_id, day) VALUES (${todayPerson.accountId}, '2027-01-20')`;
      await t.sql`
        INSERT INTO group_members (group_id, profile_id, role, created_at)
        VALUES (${bigCohort.id}, ${todayPerson.profileId}, 'member', '2027-01-19T16:05:00.000Z')`;
      await t.sql`
        INSERT INTO group_consents (group_id, profile_id, notice_version, locale, accepted_at)
        VALUES (${bigCohort.id}, ${todayPerson.profileId}, ${COHORT_NOTICE_VERSION}, 'en-US', '2027-01-19T16:05:00.000Z')`;
    }

    // 4 real students + 1 allowlisted admin seated as a regular member in Tiny Pilot (= 5 rows, ONLY 4 eligible students!)
    for (let i = 0; i < 4; i += 1) {
      const p = await seedPerson(`SmallStudent_${i}`, { createdAt: new Date('2027-01-01T00:00:00.000Z') });
      await appFor(p).request('/api/groups/join', json({ code: smallCohort.joinCode, noticeVersion: COHORT_NOTICE_VERSION, locale: 'en-US' }));
    }
    await appFor(admin).request('/api/groups/join', json({ code: smallCohort.joinCode, noticeVersion: COHORT_NOTICE_VERSION, locale: 'en-US' }));

    // 6 older non-cohort users (created Jan 1 -> totalAccounts = 20 so complement suppression stays clean):
    // 5 of them active both in the prior 21 days (Jan 5) and this week (Jan 15) -> returningWeek = 5, activeMonth = 15, activeWeek = 15
    for (let i = 0; i < 6; i += 1) {
      const p = await seedPerson(`VeteranUser_${i}`, { createdAt: new Date('2027-01-01T00:00:00.000Z') });
      if (i < 5) {
        await t.sql`INSERT INTO account_activity_days (account_id, day) VALUES (${p.accountId}, '2027-01-05'), (${p.accountId}, '2027-01-15')`;
      }
    }

    // Signed-out first-visit guests (total 10 live guests including `guest` above: 5 with saves totaling 11 saves, 5 without saves;
    // plus 1 expired guest and 1 post-midnight guest that must NOT count; 6 guest_starts yesterday + 1 post-midnight excluded)
    for (let i = 0; i < 9; i += 1) {
      const g = await seedPerson(`LiveGuest_${i}`, { guest: true, createdAt: new Date('2027-01-18T05:00:00.000Z') });
      if (i < 4) {
        await t.sql`
          INSERT INTO inspirations (profile_id, text, source, created_at)
          VALUES
            (${g.profileId}, ${`${secretWords} guest save A ${i}`}, 'app', '2027-01-18T05:10:00.000Z'),
            (${g.profileId}, ${`${secretWords} guest save B ${i}`}, 'app', '2027-01-18T05:20:00.000Z')`;
      }
    }
    const expiredGuest = await seedPerson('ExpiredGuest', { guest: true, createdAt: new Date('2027-01-10T05:00:00.000Z') });
    await t.sql`UPDATE accounts SET guest_expires_at = '2027-01-19T14:00:00.000Z' WHERE id = ${expiredGuest.accountId}`;
    await seedPerson('TodayGuest', { guest: true, createdAt: new Date('2027-01-19T16:00:00.000Z') });
    for (let i = 0; i < 5; i += 1) {
      await t.sql`INSERT INTO guest_starts (stage, created_at) VALUES ('production', '2027-01-19T04:00:00.000Z')`;
    }
    await t.sql`INSERT INTO guest_starts (stage, created_at) VALUES ('production', '2027-01-19T16:00:00.000Z')`;

    // Post-midnight (Jan 20 Seoul) chat message and MCP read must NOT count in finished-day totals
    const [todayConv] = await t.sql`
      INSERT INTO conversations (id, profile_id, created_at)
      VALUES (gen_random_uuid(), ${yesterdayStudents[0]!.profileId}, '2027-01-19T16:00:00.000Z')
      RETURNING id`;
    await t.sql`
      INSERT INTO conversation_messages (id, profile_id, conversation_id, position, role, content, created_at)
      VALUES (gen_random_uuid(), ${yesterdayStudents[0]!.profileId}, ${todayConv!.id}, 1, 'user', 'Post-midnight message', '2027-01-19T16:05:00.000Z')`;
    await t.sql`
      INSERT INTO mcp_reads (profile_id, key_kind, key_id, tool, read_at)
      VALUES (${yesterdayStudents[0]!.profileId}, 'keeper', gen_random_uuid(), 'principles', '2027-01-19T16:10:00.000Z')`;

    // Excluded accounts also get activity, saves, signals, principles, chats, MCP reads, and verdicts -> must NOT pollute any counts!
    for (const ex of [admin, owner, guest, agent]) {
      await t.sql`INSERT INTO account_activity_days (account_id, day) VALUES (${ex.accountId}, '2027-01-19')`;
      const exInsps: string[] = [];
      for (let k = 0; k < 3; k += 1) {
        const [exInsp] = await t.sql`
          INSERT INTO inspirations (profile_id, text, source, created_at)
          VALUES (${ex.profileId}, ${`${secretWords} excluded own ${k}`}, 'app', '2027-01-19T04:00:00.000Z')
          RETURNING id`;
        exInsps.push(exInsp!.id as string);
      }
      const [exSig] = await t.sql`
        INSERT INTO signals (profile_id, statement, status, created_at)
        VALUES (${ex.profileId}, 'excluded signal', 'emerging', '2027-01-18T04:00:00.000Z') RETURNING id`;
      for (const exInspId of exInsps) {
        await t.sql`
          INSERT INTO signal_evidence (profile_id, owner_profile_id, signal_id, inspiration_id)
          VALUES (${ex.profileId}, ${ex.profileId}, ${exSig!.id}, ${exInspId})`;
      }
      await t.sql`UPDATE signals SET status = 'active' WHERE id = ${exSig!.id}`;
      await t.sql`
        INSERT INTO principles (profile_id, statement, rank, state, origin, held_since, created_at)
        VALUES (${ex.profileId}, 'excluded principle', 1, 'held', 'minted', '2027-01-18T04:00:00.000Z', '2027-01-18T04:00:00.000Z')`;
      const [exConv] = await t.sql`
        INSERT INTO conversations (id, profile_id, created_at)
        VALUES (gen_random_uuid(), ${ex.profileId}, '2027-01-18T04:00:00.000Z') RETURNING id`;
      await t.sql`
        INSERT INTO conversation_messages (id, profile_id, conversation_id, position, role, content, created_at)
        VALUES (gen_random_uuid(), ${ex.profileId}, ${exConv!.id}, 1, 'user', 'excluded chat', '2027-01-18T04:05:00.000Z')`;
      await t.sql`
        INSERT INTO mcp_reads (profile_id, key_kind, key_id, tool, read_at)
        VALUES (${ex.profileId}, 'keeper', gen_random_uuid(), 'principles', '2027-01-18T04:10:00.000Z')`;
      await t.sql`
        INSERT INTO feedback (profile_id, target_type, target_id, value, correction_text, created_at)
        VALUES (${ex.profileId}, 'signal', ${exSig!.id}, 'not_true', 'excluded fix', '2027-01-19T05:00:00.000Z')`;
    }

    // Bulk imports must NOT inflate own-save median or day-one counts
    for (let k = 0; k < 10; k += 1) {
      await t.sql`
        INSERT INTO inspirations (profile_id, text, source, arrived_via, created_at)
        VALUES (${earlierStudents[0]!.profileId}, ${`imported note ${k}`}, 'app', 'import', '2027-01-15T06:00:00.000Z')`;
    }

    // Post-midnight (Jan 20 Seoul) week reading answer must NOT leak into finished-day answered count
    await t.sql`
      INSERT INTO week_readings (group_id, profile_id, body, inspiration_ids, saves_read, written_at, verdict, answered_at)
      VALUES (${bigCohort.id}, ${yesterdayStudents[0]!.profileId}, 'Late answered reading', ARRAY[]::uuid[], 1, '2027-01-19T06:00:00.000Z', 'true', '2027-01-19T16:00:00.000Z')`;

    // Clear jobs auto-enqueued at wall-clock `now()` by POST /api/inspirations so the
    // 2027-01-20 synthetic clock measures only the explicitly seeded failed job below.
    await t.sql`DELETE FROM background_jobs`;

    // Ops rows: 1 failed reading job + 5 signup admissions + spend on both cohorts
    await t.sql`
      INSERT INTO background_jobs (profile_id, type, payload, status, updated_at)
      VALUES (${earlierStudents[0]!.profileId}, 'derive_signals', '{}'::jsonb, 'failed', '2027-01-20T02:00:00.000Z')`;
    for (let i = 0; i < 5; i += 1) {
      const h = `${i}`.padStart(64, 'a');
      const tok = `${i}`.padStart(64, 'b');
      await t.sql`
        INSERT INTO signup_admissions (nonce_hash, token_hash, stage, flow, state, created_at, expires_at, creation_started_at, consumed_at)
        VALUES (${h}, ${tok}, 'production', 'password', 'consumed', '2027-01-20T01:00:00.000Z', '2027-01-20T02:00:00.000Z', '2027-01-20T01:10:00.000Z', '2027-01-20T01:10:05.000Z')`;
    }
    await t.sql`
      INSERT INTO cohort_model_spend (group_id, account_id, month, micros)
      VALUES
        (${bigCohort.id}, ${earlierStudents[0]!.accountId}, '2027-01-01', 15000000),
        (${smallCohort.id}, ${owner.accountId}, '2027-01-01', 2000000)`;

    const res = await appFor(admin).request('/api/admin/analytics');
    expect(res.status).toBe(200);
    const rawText = await res.text();

    // ZERO PII check: no names, emails, profile IDs, or private words anywhere!
    for (const secret of [
      secretWords,
      admin.name, admin.email, admin.profileId,
      owner.name, owner.email, owner.profileId,
      guest.name, agent.name,
      earlierStudents[0]!.name, earlierStudents[0]!.email, earlierStudents[0]!.profileId,
      yesterdayStudents[0]!.name, yesterdayStudents[0]!.email, yesterdayStudents[0]!.profileId,
    ]) {
      expect(rawText, `leaked ${secret}`).not.toContain(secret);
    }

    const data = JSON.parse(rawText) as Awaited<ReturnType<typeof readAdminAnalytics>>;

    // Allow-listed top-level & section keys
    expect(Object.keys(data).sort()).toEqual(['asOf', 'days', 'journey', 'programs', 'running', 'sharedLists', 'totals']);
    expect(data.days).toEqual({ from: '2027-01-13', to: '2027-01-19' });

    // Running
    expect(data.running).toMatchObject({
      state: 'ok',
      needsLook: ['failed'],
      failed: [{ kind: 'reading', jobs: 1 }],
      answerTime: { line: { medianMs: 5000, p90Ms: 5000 }, reply: { medianMs: null, p90Ms: null } },
      atHourlyLimit: 0,
      signups: { mode: 'limited', busiestHour: 5, limit: 50 },
    });
    if (data.running.state === 'ok') {
      const bigSpend = data.running.spend.find((s) => s.groupId === bigCohort.id)!;
      const smallSpend = data.running.spend.find((s) => s.groupId === smallCohort.id)!;
      expect(bigSpend.usd).toBe(15);
      expect(bigSpend.paceUsd).toBeGreaterThan(20);
      expect(smallSpend.usd).toBe(2); // Exact spend shown even for < 5 students
      expect(smallSpend.paceUsd).toBeGreaterThan(2);
    }

    // How people move (`admin-journey.db.test.ts` holds each count to known people): 5 joined on Jan 15 and
    // 5 on Jan 19, in a program; the veterans only opened WAKA, which is no taking part
    expect(data.journey.state).toBe('ok');
    if (data.journey.state === 'ok') {
      expect(data.journey.weeks[0]).toEqual({ from: '2027-01-13', to: '2027-01-19' });
      const { program, other } = data.journey.groups;
      expect(program.weeks[0]).toMatchObject({ took: 10, stayed: 5, fresh: 5, back: 0, quiet: 0 });
      expect(program.joiners[0]).toEqual({ joined: 10, kept: [], stops: null });
      expect(other.weeks[0]).toMatchObject({ took: 0, quiet: 0 });
      expect(program.weeks[0]!.ways).toEqual({ words: 5, photo: 0, link: 0, voice: 5, file: 0, chat: 0, share: 0, list: 5 });
      // 5 yes on a line of home and 5 partly on the week's reading; nobody said no
      expect(program.weeks[0]!.answers).toMatchObject({ home: { me: 5, partly: 0, no: 0 }, week: { me: 0, partly: 5 }, save: { me: 0 } });
    }

    // Totals (20 eligible: 5 earlier + 5 yesterday + 4 small + 6 veterans; 2 post-midnight & 4 non-eligible excluded;
    // 25 inspirations without bulk imports; 10 live guests, 5 of them with 11 saves; 6 week readings given, 5 answered in time)
    const { weekly, ...totals } = numbersOf(data.totals) as { weekly: Array<Record<string, unknown>> };
    // Twelve whole weeks; the last is the cards' own week, and nothing was written down before Jan 5
    expect(weekly).toHaveLength(12);
    expect(weekly[11]).toEqual({ from: '2027-01-13', to: '2027-01-19', opened: 15, tookPart: 10, joined: 10, saved: 15 });
    expect(weekly[10]).toMatchObject({ from: '2027-01-06', to: '2027-01-12', opened: 0, tookPart: 5 });
    expect(weekly[9]).toMatchObject({ from: '2026-12-30', to: '2027-01-05', opened: 5, joined: 10 });
    expect(weekly[8]).toMatchObject({ to: '2026-12-29', opened: null, joined: 0 });
    expect(totals).toEqual({
      state: 'ok',
      accounts: 20,
      newAccounts: { yesterday: 5, week: 10 },
      firstDay: { joined: 5, saved: 5, gotLine: 5 },
      // 5 earlier (saves, a chat, verdicts) + 5 yesterday; the 5 veterans only opened WAKA
      tookPart: 10,
      returning: 5,
      daily: ([['13', 0, 0, 0, 0], ['14', 0, 0, 0, 0], ['15', 10, 5, 5, 5], ['16', 0, 0, 0, 0], ['17', 0, 0, 0, 0], ['18', 0, 5, 0, 0], ['19', 10, 5, 5, 10]] as const)
        .map(([day, opened, tookPart, joined, saved]) => ({ from: `2027-01-${day}`, to: `2027-01-${day}`, opened, tookPart, joined, saved })),
      savers: { people: 10, middle: 1 },
      layers: { inspirations: 10, signals: 5, activeSignals: 10, topOfMind: 5, principles: 5, heldPrinciples: 5 },
      opened: { yesterday: 10, week: 15, month: 15 },
      openedSince: '2027-01-05',
      guests: { live: 10, withSaves: 5, saves: 11, startedYesterday: 5 },
      inspirations: { total: 25, week: 15, yesterday: 10, ownWeek: 10, fromListsWeek: 5 },
      chats: { peopleWeek: 5, messagesWeek: 10, medianPerPerson: 2, totalMessages: 10 },
      mcp: { peopleMonth: 5, readsMonth: 15 },
      weekReadings: { given: 6, answered: 5 },
      putRight: 5,
      work: {
        lineMedianMs: 10_000,
        lineP90Ms: 10_000,
        days: ['13', '14', '15', '16', '17', '18', '19'].map((day) => ({
          day: `2027-01-${day}`, lineMedianMs: day === '15' ? 10_000 : null, saves: 0, noLine: 0, replies: 0, failedReplies: 0, failedWork: 0,
        })),
      },
    });

    // Shared lists (10 eligible students in SNU Winter, all 10 saved -> 10 opened via opened∪saved, 10 saved; afterSaving: 10 savers, 5 withThought, 5 settled, 5 ownSaveWithin7Days)
    expect(data.sharedLists).toMatchObject({
      state: 'ok',
      afterSaving: { savers: 10, withThought: 5, settled: 5, ownSaveWithin7Days: 5 },
    });
    if (data.sharedLists.state === 'ok') {
      expect(data.sharedLists.lists).toHaveLength(1);
      expect(data.sharedLists.lists[0]).toMatchObject({
        groupId: bigCohort.id,
        programName: 'SNU Winter',
        title: 'Day One Quotes',
        couldOpen: 10,
        opened: 10,
        saved: 10,
        lines: [{ position: 0, savers: 10 }],
      });
    }

    // Programs (SNU Winter runs=true, students=10; Tiny Pilot runs=false, exact students=4 excluding seated admin)
    expect(data.programs.state).toBe('ok');
    if (data.programs.state === 'ok') {
      const bigRow = data.programs.rows.find((r) => r.id === bigCohort.id)!;
      const smallRow = data.programs.rows.find((r) => r.id === smallCohort.id)!;
      expect(bigRow.runs).toBe(true);
      expect(bigRow.belowFloor).toBe(false);
      expect(bigRow.students).toBe(10);
      expect(smallRow.runs).toBe(false);
      expect(smallRow.belowFloor).toBe(false);
      expect(smallRow.students).toBe(4);
    }

    // THE QUERY SHOWN IS THE QUERY THAT RAN: each can be pasted and run as it stands, and says nobody's address
    const shown = [data.running, data.journey, data.totals, data.sharedLists, data.programs]
      .flatMap((section) => (section.state === 'ok' ? section.queries ?? [] : []));
    expect(shown.map((query) => query.id).sort()).toEqual([...analyticsQueryIds].sort());
    for (const query of shown) {
      expect(query.sql, query.id).not.toMatch(/\$\d/);
      await expect(t.sql.unsafe(query.sql), query.id).resolves.toBeDefined();
    }
    const byId = new Map(shown.map((query) => [query.id, query.sql]));
    expect(byId.get('opened')).toContain(ADMIN_ADDRESS);
    const [pasted] = await t.sql.unsafe(byId.get('accounts')!);
    expect(pasted!.total_accounts).toBe(20);
    expect(data.journey.state === 'ok' && data.journey.countedAt).toBe(NOW.toISOString());

    // Frozen daily snapshot check: converting a guest, deleting an account, and removing a cohort student
    // MUST NOT change the already-frozen Seoul day snapshot on reload!
    const snapRows = await t.sql`SELECT day, cohorts_on FROM admin_analytics_snapshots`;
    expect(snapRows).toHaveLength(1);
    expect(snapRows[0]!.cohorts_on).toBe(true);

    await t.sql`UPDATE accounts SET guest_expires_at = NULL WHERE id = ${guest.accountId}`;
    await t.sql`DELETE FROM group_members WHERE group_id = ${bigCohort.id} AND profile_id = ${earlierStudents[0]!.profileId}`;
    const reloadRes = await appFor(admin).request('/api/admin/analytics');
    expect(reloadRes.status).toBe(200);
    const reloaded = await reloadRes.json() as Awaited<ReturnType<typeof readAdminAnalytics>>;
    expect(reloaded.journey).toEqual(data.journey);
    expect(reloaded.totals).toEqual(data.totals);
    expect(reloaded.sharedLists).toEqual(data.sharedLists);
    expect(reloaded.programs).toEqual(data.programs);

    // Per-section partial snapshot immutability: if only `journey` was frozen before a timeout,
    // a retry MUST preserve frozen `journey` while atomically merging the remaining sections!
    await t.sql`
      UPDATE admin_analytics_snapshots
      SET payload = jsonb_build_object('version', payload->'version', 'journey', payload->'journey')
      WHERE cohorts_on = true`;
    const partialRetryRes = await appFor(admin).request('/api/admin/analytics');
    expect(partialRetryRes.status).toBe(200);
    const partialRetry = await partialRetryRes.json() as Awaited<ReturnType<typeof readAdminAnalytics>>;
    expect(partialRetry.journey).toEqual(data.journey); // frozen pre-mutation journey preserved!
    expect(partialRetry.totals.state).toBe('ok');
    expect(partialRetry.sharedLists.state).toBe('ok');
    expect(partialRetry.programs.state).toBe('ok');
    const [mergedSnap] = await t.sql`SELECT payload FROM admin_analytics_snapshots WHERE cohorts_on = true`;
    expect((mergedSnap!.payload as Record<string, unknown>).journey).toEqual(data.journey);
    expect((mergedSnap!.payload as Record<string, unknown>).totals).toBeTruthy();

    // A day kept while a number meant something else is read again, whole, and kept under the new meaning
    await t.sql`
      UPDATE admin_analytics_snapshots
      SET payload = jsonb_build_object('version', 1, 'journey', jsonb_build_object('state', 'ok', 'weeks', 999))
      WHERE cohorts_on = true`;
    const newMeaning = await (await appFor(admin).request('/api/admin/analytics')).json() as Awaited<ReturnType<typeof readAdminAnalytics>>;
    expect(newMeaning.journey.state === 'ok' && newMeaning.journey.weeks).not.toBe(999);
    const [keptAnew] = await t.sql`SELECT payload FROM admin_analytics_snapshots WHERE cohorts_on = true`;
    expect(keptAnew!.payload).toMatchObject({ journey: newMeaning.journey, totals: { state: 'ok' } });
    expect((keptAnew!.payload as { version: number }).version).not.toBe(1);

    // Verify clean sequential execution over a `max: 1` single-connection Postgres pool (`WAKA_DB_POOL_MAX=1`),
    // both on the cached snapshot path and with `bypassSnapshot: true` (full live computation)
    const singleClient = postgres(process.env.DB_CONNECTION_URL!, {
      max: 1,
      connection: { search_path: `${t.schemaName}, public` },
    });
    try {
      const singleDb = drizzle(singleClient, { schema });
      const singleResult = await readAdminAnalytics(singleDb as never, {
        now: NOW,
        cohortsOn: true,
        adminProfileId: admin.profileId,
        signupConfig: signupCfg,
      });
      expect(singleResult.running.state).toBe('ok');
      expect(singleResult.journey.state).toBe('ok');
      expect(singleResult.totals.state).toBe('ok');
      expect(singleResult.sharedLists.state).toBe('ok');
      expect(singleResult.programs.state).toBe('ok');

      const liveSingle = await readAdminAnalytics(singleDb as never, {
        now: NOW,
        cohortsOn: true,
        adminProfileId: admin.profileId,
        signupConfig: signupCfg,
        bypassSnapshot: true,
      });
      expect(liveSingle.running.state).toBe('ok');
      expect(liveSingle.journey.state).toBe('ok');
      expect(liveSingle.totals.state).toBe('ok');
      expect(liveSingle.sharedLists.state).toBe('ok');
      expect(liveSingle.programs.state).toBe('ok');

      // Real Postgres statement_timeout isolates only the slow section and surfaces 57014
      const timedOut = await readAdminAnalytics(singleDb as never, {
        now: NOW,
        cohortsOn: true,
        adminProfileId: admin.profileId,
        signupConfig: signupCfg,
        readers: {
          totals: async (tx) => {
            await tx.execute(sql`SET LOCAL statement_timeout = '50'`);
            await tx.execute(sql`SELECT pg_sleep(0.2)`);
            throw new Error('should have timed out');
          },
        },
      });
      expect(timedOut.running.state).toBe('ok');
      expect(timedOut.journey.state).toBe('ok');
      expect(timedOut.totals).toEqual({ state: 'failed' });
      expect(timedOut.sharedLists.state).toBe('ok');
      expect(timedOut.programs.state).toBe('ok');

      // Overall page deadline short-circuits remaining sections cleanly
      const expired = await readAdminAnalytics(singleDb as never, {
        now: NOW,
        cohortsOn: true,
        adminProfileId: admin.profileId,
        signupConfig: signupCfg,
        deadlineMs: 0,
      });
      expect(expired.running).toEqual({ state: 'failed' });
      expect(expired.journey).toEqual({ state: 'failed' });
      expect(expired.totals).toEqual({ state: 'failed' });
      expect(expired.sharedLists).toEqual({ state: 'failed' });
      expect(expired.programs).toEqual({ state: 'failed' });
      // Unlimited signup mode falls back to eligible accounts created in the last 24h instead of returning 0
      for (let i = 0; i < 5; i += 1) {
        await seedPerson(`UnlimitedSignup_${i}`, { createdAt: new Date('2027-01-20T02:10:00.000Z') });
      }
      const unlimitedResult = await readAdminAnalytics(singleDb as never, {
        now: NOW,
        cohortsOn: false,
        adminProfileId: admin.profileId,
        signupConfig: { mode: 'off' },
        bypassSnapshot: true,
      });
      expect(unlimitedResult.running.state).toBe('ok');
      if (unlimitedResult.running.state === 'ok') {
        expect(unlimitedResult.running.signups).toEqual({ mode: 'unlimited', busiestHour: 5, limit: null });
      }
    } finally {
      await singleClient.end({ timeout: 5 });
    }
  });
});
