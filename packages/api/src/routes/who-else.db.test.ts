/**
 * Who else kept this (task D2), proved on what the door RETURNS and on the
 * one statement it runs. Two students keep the same moment and each reads the
 * other's name; a third who kept the same link, a fourth whose save is close
 * in meaning and a fifth who kept the same thing PRIVATELY: the fifth is
 * never named, by moment, link or meaning. A private save asks nobody.
 * What the whole hall kept names no one; what few kept names them, and which
 * few are shown is a draw fixed per pair, never the alphabet.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): `requireAuth` only, by injecting the
 * session, as in `cohorts.db.test.ts`. The database is real (every
 * migration, the real composite keys); it is wrapped only to RECORD each
 * statement `readWhoElse` runs, so the test can hold the SQL to its shape:
 * each starts from `group_inspirations` and none reads `inspirations`, the
 * table a private save lives in. Saves and names mix Korean and English.
 */
import { Hono, type MiddlewareHandler } from 'hono';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { PgDialect } from 'drizzle-orm/pg-core';

import { createTestDatabase, type TestDatabase } from '../../test/helpers/index.js';
import { COHORT_NOTICE_VERSION } from '../lib/cohort-notice.js';
import type { AuthEnv } from '../lib/middleware.js';
import type { AuthenticatedSession } from '../lib/session.js';
import { readWhoElse, readWhoElseEach, WHO_ELSE_LIMIT } from '../lib/who-else.js';
import { createCohortPlacementRoutes, createCohortRoutes } from './cohorts.js';

const statements: string[] = [];
const dialect = new PgDialect();
let recording: unknown;

let t: TestDatabase;
let seq = 0;
let flagOn = true;
const ORGANIZER = 'organizer@example.test';
const MIXED = '서울 talk에서: 작은 팀이 big company보다 빨리 배운다 🌱';
const PRIVATE = '비공개 private: 아무도 보면 안 돼요';

interface Person { profileId: string; accountId: string; session: AuthenticatedSession }

async function seedPerson(name: string, opts: { email?: string; type?: 'human' | 'agent'; locale?: 'en-US' | 'ko-KR'; verified?: boolean } = {}): Promise<Person> {
  seq += 1;
  const email = opts.email ?? `cohort-${seq}@example.test`;
  const type = opts.type ?? 'human';
  const [account] = await t.sql`INSERT INTO accounts (email, email_verified_at) VALUES (${email}, ${opts.verified ? new Date().toISOString() : null}) RETURNING id`;
  const [profile] = await t.sql`INSERT INTO profiles (account_id, type, name) VALUES (${account!.id}, ${type}, ${name}) RETURNING id`;
  const [sessionRow] = await t.sql`INSERT INTO sessions (profile_id, token_hash, expires_at)
    VALUES (${profile!.id}, ${`cohort-hash-${seq}`}, now() + interval '1 hour') RETURNING id`;
  return {
    profileId: profile!.id as string,
    accountId: account!.id as string,
    session: {
      sessionId: sessionRow!.id as string,
      account: { id: account!.id as string, email },
      profile: { id: profile!.id as string, accountId: account!.id as string, type, name, preferredLocale: opts.locale ?? 'ko-KR' },
    },
  };
}

function appFor(person: Person | null): Hono<AuthEnv> {
  const auth: MiddlewareHandler<AuthEnv> = async (c, next) => {
    if (!person) return c.json({ error: 'Authentication required' }, 401);
    c.set('session', person.session);
    await next();
  };
  const deps = { getDatabase: () => recording as never, authMiddleware: auth, available: () => flagOn, mayOrganize: (email: string) => email === ORGANIZER };
  const app = new Hono<AuthEnv>();
  app.route('/api/inspirations', createCohortPlacementRoutes(deps));
  app.route('/api/groups', createCohortRoutes(deps));
  return app;
}

const json = (body: unknown) => ({ method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
const put = (body: unknown) => ({ ...json(body), method: 'PUT' });

async function save(person: Person, text: string) {
  const [row] = await t.sql`INSERT INTO inspirations (profile_id, text) VALUES (${person.profileId}, ${text}) RETURNING id`;
  return row!.id as string;
}

/** Organizer makes a cohort with one moment; returns its id, code and moment. */
async function setUp() {
  const organizer = await seedPerson('Organizer', { email: ORGANIZER, verified: true });
  const made = await appFor(organizer).request('/api/groups', json({ name: 'SNUTI 2027 서울', timezone: 'Asia/Seoul' }));
  expect(made.status).toBe(201);
  const { cohort } = await made.json() as { cohort: { id: string; joinCode: string } };
  const scheduled = await appFor(organizer).request(`/api/groups/${cohort.id}/moments`, put({ moments: [
    { title: '첫 talk: Founders', speaker: 'Host', startsAt: '2027-01-24T10:00:00+09:00', endsAt: '2027-01-24T11:00:00+09:00' },
  ] }));
  expect(scheduled.status).toBe(200);
  const { moments } = await scheduled.json() as { moments: { id: string }[] };
  return { organizer, cohort, momentId: moments[0]!.id };
}

async function join(person: Person, code: string) {
  return appFor(person).request('/api/groups/join', json({ code, noticeVersion: COHORT_NOTICE_VERSION }));
}

async function link(person: Person, inspirationId: string, url: string) {
  await t.sql`INSERT INTO attachments (profile_id, inspiration_id, type, url) VALUES (${person.profileId}, ${inspirationId}, 'link', ${url})`;
}
async function vector(person: Person, inspirationId: string, embedding: number[]) {
  await t.sql`INSERT INTO inspiration_embeddings (profile_id, inspiration_id, model, input_scope, dimensions, input_hash, embedding)
    VALUES (${person.profileId}, ${inspirationId}, 'test-embed', 'personal', ${embedding.length}, ${`h-${Math.random()}`}, ${JSON.stringify(embedding)}::jsonb)`;
}
const keep = (person: Person, inspirationId: string, groupId: string, momentId?: string) =>
  appFor(person).request(`/api/inspirations/${inspirationId}/groups/${groupId}`, put(momentId ? { momentId } : {}));
async function whoElse(person: Person, inspirationId: string) {
  const res = await appFor(person).request(`/api/inspirations/${inspirationId}/who-else`);
  return { status: res.status, body: await res.json() as { people: { profileId: string; name: string; hue: number }[] } };
}

beforeAll(async () => {
  t = await createTestDatabase();
  /* What is said inside a transaction is recorded as well. */
  const record = (db: object): object => new Proxy(db, {
    get(target, key, receiver) {
      if (key === 'transaction') return (body: (tx: object) => unknown, ...how: unknown[]) => (target as { transaction: (...all: unknown[]) => unknown }).transaction((tx: object) => body(record(tx)), ...how);
      if (key !== 'execute') return Reflect.get(target, key, receiver);
      return (query: Parameters<PgDialect['sqlToQuery']>[0]) => {
        statements.push(dialect.sqlToQuery(query).sql);
        return (target as { execute: (q: unknown) => unknown }).execute(query);
      };
    },
  });
  recording = record(t.db as object);
});
afterAll(async () => { await t?.cleanup(); });
beforeEach(async () => { await t.truncateAll(); flagOn = true; statements.length = 0; });

/** One cohort, one moment, five students; who kept what. */
async function week() {
  const { cohort, momentId } = await setUp();
  const a = await seedPerson('지민 Jimin'); const b = await seedPerson('Ben 벤'); const c = await seedPerson('Chloe');
  const d = await seedPerson('도윤'); const e = await seedPerson('Eve 이브');
  for (const p of [a, b, c, d, e]) expect((await join(p, cohort.joinCode)).status).toBe(200);
  const URL = 'https://Example.com/talks/founders?utm_source=kakao';
  const aSave = await save(a, `${MIXED} (A)`); await link(a, aSave, URL); await vector(a, aSave, [1, 0, 0]);
  const bSave = await save(b, `${MIXED} (B)`);
  const cSave = await save(c, 'Chloe: same talk, 링크만'); await link(c, cSave, 'https://example.com/talks/founders');
  const dSave = await save(d, '도윤: 같은 생각 close in meaning'); await vector(d, dSave, [0.95, 0.31, 0]);
  /* E kept the same moment's link and meaning, and kept it PRIVATE */
  const eSave = await save(e, PRIVATE); await link(e, eSave, URL); await vector(e, eSave, [1, 0, 0]);
  /* a classmate far in meaning, in the cohort with no moment and no link */
  const far = await seedPerson('Far 멀리'); expect((await join(far, cohort.joinCode)).status).toBe(200);
  const farSave = await save(far, 'unrelated 다른 이야기'); await vector(far, farSave, [0, 0, 1]);
  expect((await keep(a, aSave, cohort.id, momentId)).status).toBe(200);
  expect((await keep(b, bSave, cohort.id, momentId)).status).toBe(200);
  expect((await keep(c, cSave, cohort.id)).status).toBe(200);
  expect((await keep(d, dSave, cohort.id)).status).toBe(200);
  expect((await keep(far, farSave, cohort.id)).status).toBe(200);
  return { cohort, momentId, a, b, c, d, e, far, aSave, bSave, eSave };
}

describe('who else kept this', () => {
  /* Gate D asks for three runs; each run is a fresh database and a fresh week. */
  for (const run of [1, 2, 3]) {
    it(`run ${run}: the same moment names each other; link and meaning name the rest; the private keeper never`, async () => {
      const w = await week();
      const fromA = await whoElse(w.a, w.aSave);
      expect(fromA.status).toBe(200);
      const namesFromA = fromA.body.people.map((p) => p.name);
      expect(new Set(namesFromA)).toEqual(new Set(['Ben 벤', 'Chloe', '도윤']));
      const fromB = await whoElse(w.b, w.bSave);
      expect(fromB.body.people.map((p) => p.name)).toContain('지민 Jimin');

      const everything = JSON.stringify([fromA.body, fromB.body]);
      expect(everything).not.toContain('Eve 이브');
      expect(everything).not.toContain(w.e.profileId);
      expect(everything).not.toContain(w.eSave);
      expect(everything).not.toContain('Far 멀리');
      /* names and hues, never a count */
      for (const person of fromA.body.people) expect(Object.keys(person).sort()).toEqual(['hue', 'name', 'profileId']);
      expect(fromA.body).not.toHaveProperty('count');
      const hueOfB = fromA.body.people.find((p) => p.name === 'Ben 벤')!.hue;
      expect(hueOfB).toBeGreaterThanOrEqual(0); expect(hueOfB).toBeLessThan(360);
    });
  }

  /* One WAKA leaves alone (`tender.ts`): two who each placed such a save are not pointed out to each other for it. */
  it('two who placed a save judged tender are not named to each other for it, by talk, link, words or meaning, and both stay placed', async () => {
    const { cohort, momentId } = await setUp();
    const people = [await seedPerson('Ari'), await seedPerson('Bo')], bystanders = [await seedPerson('Cam'), await seedPerson('Dee'), await seedPerson('Fay')];
    for (const p of [...people, ...bystanders]) expect((await join(p, cohort.joinCode)).status).toBe(200);
    const theirs: string[] = [];
    for (const p of people) {
      const id = await save(p, 'The cardigan on the hallway hook'); await link(p, id, 'https://example.com/hook'); await vector(p, id, [1, 0, 0]);
      expect((await keep(p, id, cohort.id, momentId)).status).toBe(200);
      theirs.push(id);
    }
    for (const p of bystanders) { const id = await save(p, `a bicycle bell for ${p.profileId.slice(0, 4)}`); await vector(p, id, [0, 1, 0]); expect((await keep(p, id, cohort.id)).status).toBe(200); }
    const names = async (at: 0 | 1) => (await whoElse(people[at]!, theirs[at]!)).body.people.map((p) => p.name);
    expect([await names(0), await names(1)]).toEqual([['Bo'], ['Ari']]);
    /* One of the two is enough. */
    await t.sql`UPDATE inspirations SET tender=true, tender_revision=1 WHERE id=${theirs[1]!}`;
    expect([await names(0), await names(1)]).toEqual([[], []]);
    await t.sql`UPDATE inspirations SET tender=true, tender_revision=1 WHERE id=${theirs[0]!}`;
    expect([await names(0), await names(1)]).toEqual([[], []]);
    /* What they placed stays placed, and is seen as they chose. */
    const field = await appFor(bystanders[0]!).request(`/api/groups/${cohort.id}/field`);
    expect(field.status).toBe(200);
    const seen = JSON.stringify(await field.json());
    for (const id of theirs) expect(seen).toContain(id);
    await t.sql`UPDATE inspirations SET tender=false WHERE id = ANY(${theirs})`;
    expect([await names(0), await names(1)]).toEqual([['Bo'], ['Ari']]);
  });

  it('a private save asks nobody, even its owner; another person\'s save asks nobody', async () => {
    const w = await week();
    const mine = await whoElse(w.e, w.eSave);
    expect(mine.status).toBe(200);
    expect(mine.body.people).toEqual([]);
    expect((await whoElse(w.b, w.aSave)).body.people).toEqual([]);
  });

  it('every statement starts from group_inspirations, and reads a save\'s words only through its placement row', async () => {
    const w = await week();
    statements.length = 0;
    await whoElse(w.a, w.aSave);
    await whoElse(w.e, w.eSave);
    expect(statements.length).toBeGreaterThanOrEqual(2);
    /* One statement is not a read: once A has been answered with a name, the
       door keeps that A was shown who else for the first time ("what has to
       be true", 2; 2026-12-26). It is held to its own shape: it writes A's
       own row, finds the cohort through A's own placement, and never reaches
       `inspirations`. E, whose save is private, was answered with nobody, so
       there is exactly one. */
    const kept = statements.filter((statement) => /^\s*INSERT INTO who_else_first_shown\b/.test(statement));
    expect(kept).toHaveLength(1);
    expect(kept[0]!.replace(/\s+/g, ' ')).toMatch(/^ ?INSERT INTO who_else_first_shown \(group_id, profile_id\) SELECT DISTINCT gi\.group_id, gi\.profile_id FROM group_inspirations gi JOIN groups g ON g\.id = gi\.group_id AND g\.kind = 'cohort' WHERE gi\.profile_id = \$1::uuid AND gi\.inspiration_id IN \(\$2::uuid\) ON CONFLICT DO NOTHING$/);
    /* Nor is the read ledger's ("what has to be true", 4; 2026-12-26): A was
       answered with a classmate, so the door wrote that A read them. It is
       held to its own shape too: it names seats and the ledger, and no table
       a save lives in. */
    const ledger = statements.filter((statement) => /\bINSERT INTO group_read_ledger\b/.test(statement));
    expect(ledger).toHaveLength(1);
    expect(ledger[0]!.match(/\b(?:FROM|JOIN|INTO)\s+([a-z_]+)/g)!.map((part) => part.split(/\s+/)[1]).filter((table) => !['wrote', 'stood'].includes(table!)).sort())
      .toEqual(['group_members', 'group_members', 'group_read_ledger', 'group_read_ledger', 'groups']);
    expect(ledger[0]).not.toMatch(/inspirations|attachments|notes/);
    /* Nobody had asked yet, so A's asking worked it out for the cohort: one
       takes the lock and puts down one row, held to its own shape, which
       names the cohort and no table a save lives in. */
    const locks = statements.filter((statement) => /^SELECT pg_try_advisory_xact_lock\(hashtextextended\(\$1, 0\)\) AS got$/.test(statement));
    expect(locks).toHaveLength(1);
    const worked = statements.filter((statement) => /\bINSERT INTO group_alike\b/.test(statement));
    expect(worked).toHaveLength(1);
    expect(worked[0]!.replace(/\s+/g, ' ')).toMatch(/^INSERT INTO group_alike \(group_id, without, made_from, read_at, said\) SELECT g\.id, [^A-Z]*FROM groups g WHERE g\.id = \$5::uuid ON CONFLICT \(group_id, without\) DO UPDATE SET made_from = excluded\.made_from, read_at = excluded\.read_at, said = excluded\.said$/);
    /* and looks once whether anybody in that row has left since: ids and seats only. */
    const gone = statements.filter((statement) => /^DELETE FROM group_alike\b/.test(statement));
    expect(gone).toHaveLength(1);
    expect([...gone[0]!.matchAll(/\b(?:FROM|JOIN) ([a-z_]+)/g)].map((m) => m[1])).toEqual(['group_alike', 'jsonb_array_elements_text', 'group_members']);
    const reads = statements.filter((statement) => ![kept, ledger, locks, worked, gone].some((others) => others.includes(statement)));
    expect(reads.length).toBeGreaterThanOrEqual(3);
    for (const statement of reads) {
      const s = statement.replace(/\s+/g, ' ').trim();
      expect(s).toMatch(/^WITH mine AS \( SELECT [^)]* FROM group_inspirations gi/);
      /* inspirations is never a FROM, and every JOIN of it is pinned to a
         placement row of this cohort (gi), by id AND owner. A save with no
         placement row has nothing to join to. */
      expect(s).not.toMatch(/\bFROM inspirations\b/);
      const joins = [...s.matchAll(/\bJOIN inspirations (\w+) ON ([^)]*?)(?= JOIN | WHERE | UNION | ORDER | GROUP | LIMIT | SELECT |\)|$)/g)];
      expect(joins.length).toBe((s.match(/\bJOIN inspirations\b/g) ?? []).length);
      for (const [, alias, on] of joins) expect(on).toMatch(new RegExp(`^${alias}\\.id = gi\\.inspiration_id AND ${alias}\\.profile_id = gi\\.profile_id$`));
      /* so is every read of what was attached: a link, or what was read off a photo */
      const attached = [...s.matchAll(/\bFROM attachments(?: (a))? WHERE (\w+)\.inspiration_id = gi\.inspiration_id AND \2\.profile_id = gi\.profile_id\b/g)];
      expect(attached.length).toBe((s.match(/\b(?:FROM|JOIN) attachments\b/g) ?? []).length);
      /* and every vector: of a placement row, or of a row of `facts`, which is read from one */
      const vectors = [...s.matchAll(/\b(?:FROM|JOIN) inspiration_embeddings e (?:ON|WHERE) e\.inspiration_id = (gi|f)\.inspiration_id AND e\.profile_id = \1\.profile_id\b/g)];
      expect(vectors.length).toBe((s.match(/\binspiration_embeddings\b/g) ?? []).length);
      /* An answer given under a save is private: the one thing asked of it is
         whether there is one, to leave that placement's vector out (2026-12-29). */
      expect((s.match(/\breflections\b/g) ?? []).length).toBe((s.match(/ NOT EXISTS \(SELECT 1 FROM reflections r WHERE r\.inspiration_id = gi\.inspiration_id AND r\.profile_id = gi\.profile_id AND NOT r\.skipped AND coalesce\(btrim\(r\.answer\), ''\) <> ''\)/g) ?? []).length);
      const tables = new Set([...s.matchAll(/\b(?:FROM|JOIN) ([a-z_]+)/g)].map((m) => m[1]).filter((table) => table !== 'reflections'));
      const allowed = new Set(['group_inspirations', 'groups', 'group_members', 'group_consents', 'group_alike', 'profiles', 'attachments', 'inspiration_embeddings', 'inspirations',
        'mine', 'people', 'facts', 'made', 'newest', 'jsonb_array_elements_text']);
      for (const table of tables) expect(allowed.has(table!), `reads ${table}`).toBe(true);
    }
  });

  it('a private save\'s words name no one: a rare word shared only with a private save is not a match', async () => {
    const { cohort } = await setUp();
    const a = await seedPerson('아라 Ara'); const b = await seedPerson('Bo 보');
    for (const p of [a, b]) expect((await join(p, cohort.joinCode)).status).toBe(200);
    const aSave = await save(a, '당도계 sensor 수확량 forecast');
    expect((await keep(a, aSave, cohort.id)).status).toBe(200);
    /* B keeps the very same rare words, privately, and an unrelated save in the cohort */
    await save(b, '당도계 sensor 수확량 forecast');
    const bPlaced = await save(b, 'unrelated 다른 이야기');
    expect((await keep(b, bPlaced, cohort.id)).status).toBe(200);
    expect((await whoElse(a, aSave)).body.people).toEqual([]);
  });

  it('two photos of one slide find each other by the words on it; the words go nowhere, and a private photo names no one', async () => {
    const { cohort, momentId } = await setUp();
    const a = await seedPerson('하린 Harin'); const b = await seedPerson('Ben 벤'); const c = await seedPerson('Private 비공개'); const d = await seedPerson('Dana');
    for (const p of [a, b, c, d]) expect((await join(p, cohort.joinCode)).status).toBe(200);
    const photo = async (person: Person, words: string) => {
      const id = await save(person, '');
      await t.sql`INSERT INTO attachments (profile_id, inspiration_id, type, url, name, content_type, enrichment_status, enrichment_kind, enrichment_text, enrichment_updated_at)
        VALUES (${person.profileId}, ${id}, 'image', 'https://attachments.invalid/slide.png', 'slide.png', 'image/png', 'ready', 'image_description', ${`Words: ${words}\nImage: A slide in a hall.`}, now())`;
      return id;
    };
    const aSave = await photo(a, '당도계 brix 수확량 forecast'); expect((await keep(a, aSave, cohort.id)).status).toBe(200);
    expect((await keep(b, await photo(b, 'brix 당도계로 수확량'), cohort.id, momentId)).status).toBe(200);
    await photo(c, '당도계 brix 수확량 forecast');
    /* only WAKA's own description in common: nothing in common */
    expect((await keep(d, await photo(d, '환율 hedge'), cohort.id)).status).toBe(200);
    const said = await whoElse(a, aSave);
    expect(said.body.people.map((p) => p.name)).toEqual(['Ben 벤']);
    expect(JSON.stringify(said.body)).not.toMatch(/brix|당도계|slide/i);
    const field = await (await appFor(a).request(`/api/groups/${cohort.id}/field?moment=${momentId}`)).text();
    expect(JSON.parse(field).saves).toMatchObject([{ text: '', kind: 'image' }]);
    expect(field).not.toMatch(/brix|당도계|slide/i);
  });

  it('a classmate who left, a pod, another cohort and the asker\'s own other profile are never named', async () => {
    const w = await week();
    /* B leaves: B's placed saves go, and B is named nowhere */
    expect((await appFor(w.b).request(`/api/groups/${w.cohort.id}/leave`, json({}))).status).toBe(200);
    /* another profile of A's own account (an agent), in the cohort, same moment */
    const [twin] = await t.sql`INSERT INTO profiles (account_id, type, name) VALUES (${w.a.accountId}, 'agent', '지민의 agent') RETURNING id`;
    await t.sql`INSERT INTO group_members (group_id, profile_id, role) VALUES (${w.cohort.id}, ${twin!.id}, 'member')`;
    const [twinSave] = await t.sql`INSERT INTO inspirations (profile_id, text) VALUES (${twin!.id}, ${MIXED}) RETURNING id`;
    await t.sql`INSERT INTO group_inspirations (group_id, inspiration_id, profile_id, group_moment_id) VALUES (${w.cohort.id}, ${twinSave!.id}, ${twin!.id}, ${w.momentId})`;
    /* a pod under the cohort where E put the same link in: a pod is not the cohort */
    const [pod] = await t.sql`INSERT INTO groups (name, join_code, kind, parent_group_id) VALUES ('팟', ${`pod-${Math.random()}`}, 'pod', ${w.cohort.id}) RETURNING id`;
    await t.sql`INSERT INTO group_members (group_id, profile_id, role) VALUES (${pod!.id}, ${w.e.profileId}, 'member')`;
    await t.sql`INSERT INTO group_inspirations (group_id, inspiration_id, profile_id) VALUES (${pod!.id}, ${w.eSave}, ${w.e.profileId})`;
    const names = (await whoElse(w.a, w.aSave)).body.people.map((p) => p.name);
    expect(new Set(names)).toEqual(new Set(['Chloe', '도윤']));
    /* and a save placed only in the pod asks nobody */
    expect((await whoElse(w.e, w.eSave)).body.people).toEqual([]);
  });

  it('an agent at the door is refused', async () => {
    const w = await week();
    const agent = await seedPerson('Agent 에이전트', { type: 'agent' });
    expect((await appFor(agent).request(`/api/inspirations/${w.aSave}/who-else`)).status).toBe(403);
  });

  it('what everyone kept names no one; what few kept names them, chosen by a draw, never the alphabet', async () => {
    const made = await setUp();
    const organizer = made.organizer;
    const scheduled = await appFor(organizer).request(`/api/groups/${made.cohort.id}/moments`, put({ moments: [
      { title: '첫 talk: Founders', speaker: 'Host', startsAt: '2027-01-24T10:00:00+09:00', endsAt: '2027-01-24T11:00:00+09:00' },
      { title: 'Small room 작은 방', speaker: 'Guest', startsAt: '2027-01-24T13:00:00+09:00', endsAt: '2027-01-24T14:00:00+09:00' },
    ] }));
    const { moments } = await scheduled.json() as { moments: { id: string }[] };
    const [hall, small] = [moments[0]!.id, moments[1]!.id];
    /* Hangul names sort first in Korean order; cutting after that sort named
       the same first eight to everyone (audit 2026-12-23, finding 1). */
    const few = ['가람', '나래', '다온', '라온', '마루', '바다', '사랑', '아라', 'Yuna', 'Zoe', 'Will', 'Xavi'];
    const people: Person[] = [];
    const smallSaves = new Map<string, string>();
    let hallSave = '';
    for (let i = 0; i < 30; i += 1) {
      const name = i < few.length ? few[i]! : `반 친구 ${i} classmate`;
      const person = await seedPerson(name);
      expect((await join(person, made.cohort.joinCode)).status).toBe(200);
      const id = await save(person, `${name}: 모두 같은 talk, the whole hall`);
      expect((await keep(person, id, made.cohort.id, hall)).status).toBe(200);
      if (i === 0) hallSave = id;
      if (i < few.length) {
        const mineSmall = await save(person, `${name}: 작은 방 small room`);
        expect((await keep(person, mineSmall, made.cohort.id, small)).status).toBe(200);
        smallSaves.set(person.profileId, mineSmall);
      }
      people.push(person);
    }
    /* the whole hall kept the first talk: it names no one */
    expect((await whoElse(people[0]!, hallSave)).body.people).toEqual([]);
    /* twelve kept the small room: each sees a few of the other eleven */
    const named = new Map<string, number>();
    for (const person of people.slice(0, few.length)) {
      const { body } = await whoElse(person, smallSaves.get(person.profileId)!);
      expect(body.people).toHaveLength(WHO_ELSE_LIMIT);
      expect(body.people.every((p) => few.includes(p.name))).toBe(true);
      expect(body.people.map((p) => p.name)).toEqual([...body.people.map((p) => p.name)].sort((x, y) => x.localeCompare(y, 'ko')));
      for (const other of body.people) named.set(other.name, (named.get(other.name) ?? 0) + 1);
    }
    /* cut by the alphabet, the same four would be named to everyone; drawn,
       nearly all twelve are (each missed about three times in a hundred) */
    expect(few.filter((name) => named.has(name)).length).toBeGreaterThan(WHO_ELSE_LIMIT * 2);
  });

  it('a week alike is not this save: a classmate close to me is named only under what they kept too', async () => {
    const { cohort } = await setUp();
    const a = await seedPerson('서연 Seoyeon'); const b = await seedPerson('Ben 벤'); const c = await seedPerson('Chloe');
    for (const p of [a, b, c]) expect((await join(p, cohort.joinCode)).status).toBe(200);
    const shared = await save(a, '당도계 brix 수확량 forecast'); await vector(a, shared, [1, 0, 0]);
    const alone = await save(a, 'typeface 활자 specimen'); await vector(a, alone, [0, 1, 0]);
    const theirs = await save(b, '당도계 brix 수확량'); await vector(b, theirs, [1, 0, 0]);
    const other = await save(c, '환율 hedge'); await vector(c, other, [0, 0, 1]);
    for (const [who, id] of [[a, shared], [a, alone], [b, theirs], [c, other]] as const) expect((await keep(who, id, cohort.id)).status).toBe(200);
    expect((await whoElse(a, shared)).body.people.map((p) => p.name)).toEqual(['Ben 벤']);
    expect((await whoElse(a, alone)).body.people).toEqual([]);
  });

  it('the very same rare link names its keeper, though others share more of my week', async () => {
    const { cohort } = await setUp();
    const a = await seedPerson('민서 Minseo'); const linked = await seedPerson('Lin 린');
    const closer = [await seedPerson('Ann'), await seedPerson('Bo 보'), await seedPerson('Cho 초'), await seedPerson('Dan')];
    for (const p of [a, linked, ...closer]) expect((await join(p, cohort.joinCode)).status).toBe(200);
    const URL = 'https://example.org/one-essay';
    const mine = await save(a, '읽을 essay'); await link(a, mine, URL);
    const week = await save(a, '당도계 brix 수확량 forecast');
    const theirs = await save(linked, 'later 나중에'); await link(linked, theirs, `${URL}?utm_source=kakao`);
    for (const [who, id] of [[a, mine], [a, week], [linked, theirs]] as const) expect((await keep(who, id, cohort.id)).status).toBe(200);
    for (const p of closer) expect((await keep(p, await save(p, '당도계 brix 수확량 forecast'), cohort.id)).status).toBe(200);
    expect((await whoElse(a, mine)).body.people.map((p) => p.name)).toEqual(['Lin 린']);
  });

  it('many saves asked about at once: the same names as one by one, and the cohort read once', async () => {
    const w = await week();
    const second = await save(w.a, 'unrelated 다른 이야기'); const alone = await save(w.a, '혼자만 mine only');
    for (const id of [second, alone]) expect((await keep(w.a, id, w.cohort.id)).status).toBe(200);
    const unplaced = await save(w.a, 'never placed 비공개');
    const asked = [w.aSave, second, alone, unplaced];
    statements.length = 0;
    const each = await readWhoElseEach(recording as never, { inspirationIds: asked, profileId: w.a.profileId, groupId: w.cohort.id });
    /* the one large read, however many are asked about */
    expect(statements.filter((statement) => /AS vectors/.test(statement))).toHaveLength(1);
    statements.length = 0;
    expect(await readWhoElseEach(recording as never, { inspirationIds: asked, profileId: w.a.profileId, groupId: w.cohort.id })).toEqual(each);
    expect(statements).toHaveLength(1);
    for (const id of asked) expect(each.get(id) ?? []).toEqual(await readWhoElse(t.db as never, { inspirationId: id, profileId: w.a.profileId }));
    expect(each.get(w.aSave)!.length).toBeGreaterThan(0);
    expect(each.has(unplaced)).toBe(false);
  });

  it('asked within one cohort, someone from another cohort I am in is not named', async () => {
    const one = await setUp();
    const made = await appFor(one.organizer).request('/api/groups', json({ name: 'Another 다른 기수', timezone: 'Asia/Seoul' }));
    const two = await made.json() as { cohort: { id: string; joinCode: string } };
    const a = await seedPerson('유나 Yuna'); const b = await seedPerson('Ben 벤');
    for (const code of [one.cohort.joinCode, two.cohort.joinCode]) expect((await join(a, code)).status).toBe(200);
    expect((await join(b, two.cohort.joinCode)).status).toBe(200);
    const mine = await save(a, '당도계 brix 수확량');
    for (const { cohort } of [one, two]) expect((await keep(a, mine, cohort.id)).status).toBe(200);
    expect((await keep(b, await save(b, '당도계 brix 수확량'), two.cohort.id)).status).toBe(200);
    const within = async (groupId: string) => (await readWhoElseEach(t.db as never, { inspirationIds: [mine], profileId: a.profileId, groupId })).get(mine)?.map((p) => p.name) ?? [];
    expect(await within(one.cohort.id)).toEqual([]);
    expect(await within(two.cohort.id)).toEqual(['Ben 벤']);
  });

  it('names at most a few, and 404s with the flag off or a bad id', async () => {
    const w = await week();
    expect(WHO_ELSE_LIMIT).toBe(3);
    flagOn = false;
    expect((await whoElse(w.a, w.aSave)).status).toBe(404);
    flagOn = true;
    expect((await appFor(w.a).request('/api/inspirations/not-a-uuid/who-else')).status).toBe(404);
  });
});
