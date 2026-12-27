/**
 * A PRINCIPLE ITS OWNER PUT IN THEIR COHORT, proven on what the server
 * returns (goal `principles-find-people`, phase 5), on real Postgres and
 * through the real doors.
 *
 * THE "NEVER" THIS HOLDS. Nothing about a person reaches another person
 * unless they chose to share that exact thing: an unshared principle's
 * words and id are in no answer to anyone else, and neither are the saves,
 * signals or evidence behind a shared one. A shared principle crosses as its
 * sentence, what it is chosen over, its exception, and its owner's name and
 * hue (with the profile id every cohort payload carries beside a name) and
 * NOTHING else: the exact keys are asserted, so a new field fails here. A
 * one-sided share is shown to nobody. The organizer is shown none. No count,
 * no date. With either flag off every door is not there. Un-sharing,
 * rewriting, leaving and erasure each take it out at once.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): `requireAuth` only, by injecting the
 * session, and the two flags through the routes' own dependencies, because
 * they are environment. The database, the routes and the constraints are
 * real. One case reads the web client's source as text, to hold the two
 * copies of the consent version together. Names and sentences mix Korean
 * and English.
 */
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { Hono, type MiddlewareHandler } from 'hono';
import { afterAll, beforeAll, expect, it } from 'vitest';

import { createTestDatabase, type TestDatabase } from '../../test/helpers/index.js';
import { eraseAccount } from '../lib/account-erasure.js';
import { COHORT_NOTICE_VERSION } from '../lib/cohort-notice.js';
import { PRINCIPLE_SHARE_CONSENT_VERSION, sharedPrinciplesAvailable } from '../lib/cohort-principles.js';
import type { AuthEnv } from '../lib/middleware.js';
import { assembleProfileExport } from '../lib/profile-export.js';
import type { AuthenticatedSession } from '../lib/session.js';
import { createCohortPlacementRoutes, createCohortRoutes } from './cohorts.js';
import { createPrincipleRoutes } from './principles.js';

let t: TestDatabase;
let seq = 0;
const ORGANIZER = 'organizer-principles@example.test';
const flags = { cohorts: true, shared: true };

interface Person { profileId: string; accountId: string; name: string; session: AuthenticatedSession }

async function seedPerson(name: string, email?: string): Promise<Person> {
  seq += 1;
  const address = email ?? `shared-principle-${seq}@example.test`;
  const [account] = await t.sql`INSERT INTO accounts (email, email_verified_at) VALUES (${address}, now()) RETURNING id`;
  const [profile] = await t.sql`INSERT INTO profiles (account_id, type, name) VALUES (${account!.id}, 'human', ${name}) RETURNING id`;
  const [sessionRow] = await t.sql`INSERT INTO sessions (profile_id, token_hash, expires_at)
    VALUES (${profile!.id}, ${`shared-principle-hash-${seq}`}, now() + interval '1 hour') RETURNING id`;
  return { profileId: profile!.id as string, accountId: account!.id as string, name,
    session: { sessionId: sessionRow!.id as string, account: { id: account!.id as string, email: address },
      profile: { id: profile!.id as string, accountId: account!.id as string, type: 'human', name, preferredLocale: 'ko-KR' } } as unknown as AuthenticatedSession };
}

function appFor(person: Person): Hono<AuthEnv> {
  const auth: MiddlewareHandler<AuthEnv> = async (c, next) => { c.set('session', person.session); await next(); };
  const deps = { getDatabase: () => t.db as never, authMiddleware: auth, available: () => flags.cohorts, sharedPrinciples: () => flags.cohorts && flags.shared,
    mayOrganize: (email: string) => email === ORGANIZER, askWeekReading: async () => undefined, askPodSteps: async () => undefined, askMarkQuotes: async () => undefined };
  const app = new Hono<AuthEnv>();
  app.route('/api/inspirations', createCohortPlacementRoutes(deps as never));
  app.route('/api/groups', createCohortRoutes(deps as never));
  app.route('/api/principles', createPrincipleRoutes({ getDatabase: () => t.db as never, authMiddleware: auth }));
  return app;
}
const json = (body: unknown, method = 'POST') => ({ method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

/** A held principle with a save, a signal and a citation behind it, every one of them marked so a leak is found by its text. */
async function principle(who: Person, tag: string, extra: { proposed?: boolean; over?: boolean } = {}): Promise<{ id: string; revision: string }> {
  const [save] = await t.sql`INSERT INTO inspirations (profile_id, text) VALUES (${who.profileId}, ${`EVIDENCE-${tag} 내가 저장한 것`}) RETURNING id`;
  const [signal] = await t.sql`INSERT INTO signals (profile_id, statement) VALUES (${who.profileId}, ${`SIGNAL-${tag} 반복되는 것`}) RETURNING id`;
  await t.sql`INSERT INTO signal_evidence (signal_id, inspiration_id, profile_id, owner_profile_id) VALUES (${signal!.id}, ${save!.id}, ${who.profileId}, ${who.profileId})`;
  const [row] = await t.sql`INSERT INTO principles (profile_id, statement, origin, chosen_over, unless_when, rank, held_since, created_at)
    VALUES (${who.profileId}, ${`작은 팀을 골라요 STATEMENT-${tag}`}, 'minted', ${extra.over === false ? null : `큰 회사 OVER-${tag}`}, ${extra.over === false ? null : `UNLESS-${tag} 급할 때`},
      (SELECT count(*)::int + 1 FROM principles WHERE profile_id = ${who.profileId}), ${extra.proposed ? null : new Date().toISOString()}, now())
    RETURNING id, statement_revision::text AS revision`;
  await t.sql`INSERT INTO principle_signals (profile_id, principle_id, signal_id) VALUES (${who.profileId}, ${row!.id}, ${signal!.id})`;
  return { id: row!.id as string, revision: row!.revision as string };
}

const yes = (revision: string) => json({ statementRevision: revision, consentVersion: PRINCIPLE_SHARE_CONSENT_VERSION, locale: 'ko-KR' }, 'PUT');
const HIDDEN = /EVIDENCE-|SIGNAL-|PRIVATE|principle_?id|principleId|created_?at|createdAt|held_?since|heldSince|rank|revision|consent|count|total/i;

beforeAll(async () => { t = await createTestDatabase(); });
afterAll(async () => { await t?.cleanup(); });

it('the second flag counts only together with the first, and both are off unless set', () => {
  expect(sharedPrinciplesAvailable({})).toBe(false);
  expect(sharedPrinciplesAvailable({ WAKA_SHARED_PRINCIPLES: '1' })).toBe(false);
  expect(sharedPrinciplesAvailable({ WAKA_COHORTS: '1' })).toBe(false);
  expect(sharedPrinciplesAvailable({ WAKA_COHORTS: '1', WAKA_SHARED_PRINCIPLES: 'true' })).toBe(false);
  expect(sharedPrinciplesAvailable({ WAKA_COHORTS: '1', WAKA_SHARED_PRINCIPLES: '1' })).toBe(true);
});

it('the app sends the same consent version the server asks for', () => {
  const client = readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), '../../../web/src/lib/api/cohorts.ts'), 'utf8');
  expect(client).toContain(`PRINCIPLE_SHARE_CONSENT_VERSION = "${PRINCIPLE_SHARE_CONSENT_VERSION}"`);
});

it('a shared principle crosses as its sentence, its trade-off, a name and a hue, to classmates who shared one too, and nothing else crosses to anyone', async () => {
  const organizer = await seedPerson('Organizer 진행자', ORGANIZER);
  const made = await appFor(organizer).request('/api/groups', json({ name: 'SNUTI 2027 기수', timezone: 'Asia/Seoul' }));
  const { cohort } = await made.json() as { cohort: { id: string; joinCode: string } };
  const g = `/api/groups/${cohort.id}`;
  const jimin = await seedPerson('지민 Jimin'), ben = await seedPerson('Ben 벤'), chloe = await seedPerson('Chloe 클로이'), doyun = await seedPerson('도윤 Doyun');
  const outsider = await seedPerson('Outsider 밖');
  for (const student of [jimin!, ben!, chloe!, doyun!]) {
    expect((await appFor(student).request('/api/groups/join', json({ code: cohort.joinCode, noticeVersion: COHORT_NOTICE_VERSION }))).status).toBe(200);
  }
  const a = await principle(jimin!, 'A'), aPrivate = await principle(jimin!, 'PRIVATE-A');
  const b = await principle(ben!, 'B', { over: false }), c = await principle(chloe!, 'PRIVATE-C');
  const asked = await principle(doyun!, 'PRIVATE-ASKED', { proposed: true });
  await t.sql`UPDATE principles SET created_at = now() WHERE id = ${asked.id}`;
  const read = async (who: Person) => { const res = await appFor(who).request(`${g}/principles`); return { status: res.status, text: await res.text() }; };
  const shared = async (who: Person) => JSON.parse((await read(who)).text) as { mine: unknown[]; shared: Array<Record<string, unknown>> };
  const everyDoor = async (who: Person, paths: string[]) => {
    const parts: string[] = [];
    for (const path of paths) { const res = await appFor(who).request(`${g}/${path}`); expect(res.status, path).toBe(200); parts.push(await res.text()); }
    return parts.join('\n');
  };
  const memberDoors = ['principles', 'pod', 'meetings', 'people', 'field'], organizerDoors = ['principles', 'roster', 'pod-proposals', 'meeting-totals', 'reading-totals', 'outcomes'];

  /* WITH EITHER FLAG OFF, EVERY DOOR IS NOT THERE: reading, sharing and taking out. */
  for (const off of [{ cohorts: true, shared: false }, { cohorts: false, shared: true }, { cohorts: false, shared: false }]) {
    Object.assign(flags, off);
    expect((await read(jimin!)).status).toBe(404);
    expect((await appFor(jimin!).request(`${g}/principles/${a.id}`, yes(a.revision))).status).toBe(404);
    expect((await appFor(jimin!).request(`${g}/principles/${a.id}`, { method: 'DELETE' })).status).toBe(404);
  }
  Object.assign(flags, { cohorts: true, shared: true });
  expect(await t.sql`SELECT count(*)::int AS n FROM group_principles`).toEqual([{ n: 0 }]);

  /* WHAT CANNOT BE SHARED: without the yes, a sentence that changed, someone else's, one still asked, by an outsider, by the organizer. */
  expect((await appFor(jimin!).request(`${g}/principles/${a.id}`, json({ statementRevision: a.revision }, 'PUT'))).status).toBe(400);
  expect((await appFor(jimin!).request(`${g}/principles/${a.id}`, json({ statementRevision: a.revision, consentVersion: COHORT_NOTICE_VERSION, locale: 'ko-KR' }, 'PUT'))).status, 'the cohort notice is not this yes').toBe(400);
  expect((await appFor(jimin!).request(`${g}/principles/${a.id}`, yes('7'))).status).toBe(409);
  expect((await appFor(ben!).request(`${g}/principles/${a.id}`, yes(a.revision))).status).toBe(404);
  expect((await appFor(doyun!).request(`${g}/principles/${asked.id}`, yes(asked.revision))).status).toBe(404);
  expect((await appFor(outsider).request(`${g}/principles/${a.id}`, yes(a.revision))).status).toBe(404);
  const organizers = await principle(organizer, 'ORGANIZER');
  expect((await appFor(organizer).request(`${g}/principles/${organizers.id}`, yes(organizers.revision))).status).toBe(403);
  expect(await t.sql`SELECT count(*)::int AS n FROM group_principles`).toEqual([{ n: 0 }]);
  /* THE DATABASE REFUSES A ROW THAT IS NOT ITS OWNER'S, OR NOT A MEMBER'S. */
  await expect(t.sql`INSERT INTO group_principles (group_id, principle_id, profile_id, statement_revision, consent_version, consent_locale)
    VALUES (${cohort.id}, ${a.id}, ${ben!.profileId}, 1, 'x', 'ko-KR')`).rejects.toThrow(/group_principles_principle_fk/);
  const outsiders = await principle(outsider, 'OUTSIDER');
  await expect(t.sql`INSERT INTO group_principles (group_id, principle_id, profile_id, statement_revision, consent_version, consent_locale)
    VALUES (${cohort.id}, ${outsiders.id}, ${outsider.profileId}, 1, 'x', 'ko-KR')`).rejects.toThrow(/group_principles_member_fk/);

  /* ONE-SIDED: Jimin shares. Nobody is shown it, because nobody else has shared. */
  expect((await appFor(jimin!).request(`${g}/principles/${a.id}`, yes(a.revision))).status).toBe(200);
  expect(await shared(jimin!)).toEqual({ mine: [{ principleId: a.id, sameWay: [] }], shared: [] });
  for (const who of [ben!, chloe!, doyun!, organizer]) {
    const answer = await read(who);
    expect(JSON.parse(answer.text)).toEqual({ mine: [], shared: [] });
    expect(answer.text, 'a one-sided share was shown').not.toMatch(/STATEMENT-|OVER-|UNLESS-|지민/);
  }
  expect((await read(outsider)).status).toBe(404);

  /* BOTH SIDES: Ben shares too. Each is shown the other's, in exactly these fields. */
  expect((await appFor(ben!).request(`${g}/principles/${b.id}`, yes(b.revision))).status).toBe(200);
  expect(await shared(jimin!)).toEqual({ mine: [{ principleId: a.id, sameWay: [] }],
    shared: [{ profileId: ben!.profileId, name: 'Ben 벤', hue: expect.any(Number), statement: '작은 팀을 골라요 STATEMENT-B', chosenOver: null }] });
  expect(await shared(ben!)).toEqual({ mine: [{ principleId: b.id, sameWay: [] }],
    shared: [{ profileId: jimin!.profileId, name: '지민 Jimin', hue: expect.any(Number), statement: '작은 팀을 골라요 STATEMENT-A', chosenOver: '큰 회사 OVER-A' }] });
  /* nothing behind it, no other principle of theirs, no id of it, no date, no count: in any door, to anyone */
  for (const who of [jimin!, ben!]) {
    const text = (await read(who)).text;
    expect(text.replaceAll(`"principleId":"${who === jimin! ? a.id : b.id}"`, ''), 'something other than the five things crossed').not.toMatch(HIDDEN);
    expect(text).not.toContain(aPrivate.id); expect(text).not.toContain(c.id);
    expect(text).not.toMatch(/\d{4}-\d{2}-\d{2}T/);
  }
  /* THE EXCEPTION NEVER CROSSES: the yes names the sentence, what it wins
     over and a name. Jimin's principle has one; its text and any field for
     it are in no cohort answer, to a sharer, a non-sharer or the organizer. */
  expect((await t.sql`SELECT unless_when FROM principles WHERE id = ${a.id}`)[0]!.unless_when).toBe('UNLESS-A 급할 때');
  for (const who of [jimin!, ben!, chloe!, doyun!]) expect(await everyDoor(who, memberDoors), `the exception crossed to ${who.name}`).not.toMatch(/UNLESS-|급할 때|unless/i);
  expect(await everyDoor(organizer, organizerDoors), 'the exception crossed to the organizer').not.toMatch(/UNLESS-|급할 때|unless/i);
  /* people who shared nothing, and the organizer, are shown no principle anywhere */
  for (const who of [chloe!, doyun!]) expect(await everyDoor(who, memberDoors)).not.toMatch(/STATEMENT-|OVER-|UNLESS-|EVIDENCE-|SIGNAL-/);
  expect(await everyDoor(organizer, organizerDoors)).not.toMatch(/STATEMENT-|OVER-|UNLESS-|EVIDENCE-|SIGNAL-/);
  /* and the sharers' other doors carry no principle either */
  for (const who of [jimin!, ben!]) expect(await everyDoor(who, memberDoors.slice(1))).not.toMatch(/STATEMENT-|OVER-|UNLESS-|EVIDENCE-|SIGNAL-/);
  /* the read is written down: who was read, through this door */
  expect(await t.sql`SELECT read_profile_id, reader_profile_id FROM group_read_ledger WHERE door = 'principles' ORDER BY read_profile_id`)
    .toEqual([{ read_profile_id: jimin!.profileId, reader_profile_id: ben!.profileId }, { read_profile_id: ben!.profileId, reader_profile_id: jimin!.profileId }]
      .sort((x, y) => x.read_profile_id.localeCompare(y.read_profile_id)));
  /* their own export carries their own yes, and nobody else's */
  const exported = await assembleProfileExport(t.db as never, jimin!.profileId) as unknown as { cohortPrinciples: Array<Record<string, unknown>> };
  expect(exported.cohortPrinciples).toEqual([expect.objectContaining({ principleId: a.id, profileId: jimin!.profileId, consentVersion: PRINCIPLE_SHARE_CONSENT_VERSION, consentLocale: 'ko-KR' })]);

  /* A STALE ROW JOINS NOTHING: the read is bound to the revision, whatever a row says. */
  await t.sql`UPDATE group_principles SET statement_revision = 99 WHERE principle_id = ${a.id}`;
  expect((await shared(ben!)).shared).toEqual([]);
  expect((await shared(jimin!)).mine, 'a share of another sentence still counted as sharing').toEqual([]);
  await t.sql`UPDATE group_principles SET statement_revision = ${a.revision} WHERE principle_id = ${a.id}`;
  expect((await shared(ben!)).shared).toHaveLength(1);

  /* TAKING IT OUT IS ONE PRESS AND AT ONCE; and with none of their own left they are shown nothing. */
  expect(await (await appFor(jimin!).request(`${g}/principles/${a.id}`, { method: 'DELETE' })).json()).toEqual({ shared: false });
  expect(await shared(ben!)).toEqual({ mine: [{ principleId: b.id, sameWay: [] }], shared: [] });
  expect(await shared(jimin!)).toEqual({ mine: [], shared: [] });
  /* somebody else's press takes nothing out */
  expect((await appFor(jimin!).request(`${g}/principles/${b.id}`, { method: 'DELETE' })).status).toBe(200);
  expect(await t.sql`SELECT principle_id FROM group_principles`).toEqual([{ principle_id: b.id }]);

  /* A REWRITE UN-SHARES IT: the yes was for the old sentence. */
  expect((await appFor(jimin!).request(`${g}/principles/${a.id}`, yes(a.revision))).status).toBe(200);
  expect((await shared(ben!)).shared).toHaveLength(1);
  expect((await appFor(jimin!).request(`/api/principles/${a.id}`, json({ statement: '내 말로 다시 썼어요 REWRITTEN-A' }, 'PATCH'))).status).toBe(200);
  expect(await t.sql`SELECT count(*)::int AS n FROM group_principles WHERE principle_id = ${a.id}`).toEqual([{ n: 0 }]);
  expect((await read(ben!)).text).not.toMatch(/REWRITTEN-A|STATEMENT-A/);
  /* the old yes cannot be replayed onto the new words */
  expect((await appFor(jimin!).request(`${g}/principles/${a.id}`, yes(a.revision))).status).toBe(409);
  /* chosen again for the new sentence; then changing what it is chosen over un-shares it too */
  expect((await appFor(jimin!).request(`${g}/principles/${a.id}`, yes(String(Number(a.revision) + 1)))).status).toBe(200);
  expect((await shared(ben!)).shared[0]).toMatchObject({ statement: '내 말로 다시 썼어요 REWRITTEN-A', chosenOver: null });
  expect((await appFor(jimin!).request(`/api/principles/${a.id}`, json({ statement: '내 말로 다시 썼어요 REWRITTEN-A', chosenOver: 'OVER-NEW' }, 'PATCH'))).status).toBe(200);
  expect((await read(ben!)).text).not.toMatch(/REWRITTEN-A|OVER-NEW/);
  /* a disputed principle is not shown while the dispute stands */
  expect((await appFor(jimin!).request(`${g}/principles/${a.id}`, yes(String(Number(a.revision) + 1)))).status).toBe(200);
  await t.sql`UPDATE principles SET state = 'contested' WHERE id = ${a.id}`;
  expect((await shared(ben!)).shared).toEqual([]);
  await t.sql`UPDATE principles SET state = 'held' WHERE id = ${a.id}`;
  expect((await shared(ben!)).shared).toHaveLength(1);

  /* LEAVING TAKES IT OUT; ERASURE TAKES IT OUT. */
  expect((await appFor(ben!).request(`${g}/leave`, { method: 'POST' })).status).toBe(200);
  expect(await t.sql`SELECT principle_id FROM group_principles`).toEqual([{ principle_id: a.id }]);
  expect((await appFor(chloe!).request(`${g}/principles/${c.id}`, yes(c.revision))).status).toBe(200);
  expect((await shared(chloe!)).shared.map((row) => row.profileId)).toEqual([jimin!.profileId]);
  expect(await eraseAccount(jimin!.accountId, { db: t.db as never, deleteAttachmentObjects: async () => undefined })).toBe(true);
  expect(await t.sql`SELECT principle_id FROM group_principles`).toEqual([{ principle_id: c.id }]);
  expect(await shared(chloe!)).toEqual({ mine: [{ principleId: c.id, sameWay: [] }], shared: [] });
});

it('PHASE 6: under my own shared principle, at most three names of classmates who chose the same way; never the opposite choice, never a count, and a private principle changes no byte', async () => {
  await t.truncateAll();
  const organizer = await seedPerson('Organizer 진행자', ORGANIZER);
  const made = await appFor(organizer).request('/api/groups', json({ name: 'SNUTI 2027 기수', timezone: 'Asia/Seoul' }));
  const { cohort } = await made.json() as { cohort: { id: string; joinCode: string } };
  const names = ['지민 Jimin', 'Ben 벤', 'Chloe 클로이', '도윤 Doyun', 'Emma 엠마', '서아 Seoa', 'Gio 지오', '하린 Harin', 'Ivy 아이비'];
  const people: Person[] = [];
  for (const name of names) people.push((await seedPerson(name))!);
  for (const student of people) {
    expect((await appFor(student).request('/api/groups/join', json({ code: cohort.joinCode, noticeVersion: COHORT_NOTICE_VERSION }))).status).toBe(200);
  }
  const [jimin, ben, chloe, doyun, emma, seoa, gio, harin, ivy] = people as [Person, Person, Person, Person, Person, Person, Person, Person, Person];
  const hold = async (who: Person, statement: string, over: string | null, share = true) => {
    const [row] = await t.sql`INSERT INTO principles (profile_id, statement, origin, chosen_over, rank, held_since)
      VALUES (${who.profileId}, ${statement}, 'minted', ${over}, (SELECT count(*)::int + 1 FROM principles WHERE profile_id = ${who.profileId}), now())
      RETURNING id, statement_revision::text AS revision`;
    if (share) expect((await appFor(who).request(`/api/groups/${cohort.id}/principles/${row!.id}`, yes(row!.revision as string))).status).toBe(200);
    return row!.id as string;
  };
  const mine = await hold(jimin, 'Small tools over big platforms', 'big platforms');
  await hold(ben, 'I pick small tools before big platforms', 'big platforms');
  await hold(chloe, 'Big platforms over small tools', 'small tools');                  /* the opposite choice, in the same words */
  await hold(doyun, 'Small tools, always', null);                                        /* no passed-over side: compared with nobody */
  await hold(emma, '큰 platforms 대신 small tools 골라요', '큰 platforms');
  await hold(seoa, 'Small tools rather than big platforms', 'big platforms');
  await hold(gio, 'Small tools win over big platforms for me', 'big platforms');
  await hold(harin, '야간 근무 뒤의 잠을 골라요', '잔업 한 시간');                          /* another choice altogether */
  const read = async (who: Person) => (await appFor(who).request(`/api/groups/${cohort.id}/principles`)).text();
  const before = await read(jimin);
  const answer = JSON.parse(before) as { mine: Array<{ principleId: string; sameWay: Array<Record<string, unknown>> }>; shared: unknown[] };

  /* exactly these keys: an id of my own principle and the people; no count of anything */
  expect(answer.mine).toHaveLength(1);
  expect(Object.keys(answer.mine[0]!).sort()).toEqual(['principleId', 'sameWay']);
  expect(answer.mine[0]!.principleId).toBe(mine);
  const under = answer.mine[0]!.sameWay;
  expect(under).toHaveLength(3);
  for (const person of under) expect(Object.keys(person).sort()).toEqual(['hue', 'name', 'profileId']);
  const sameWayPeople = [ben, emma, seoa, gio].map((who) => who.profileId);
  for (const person of under) expect(sameWayPeople, `${String(person.name)} did not choose the same way`).toContain(person.profileId);
  expect(under.map((person) => person.profileId)).not.toContain(chloe.profileId);
  expect(under.map((person) => person.profileId)).not.toContain(doyun.profileId);
  expect(under.map((person) => person.profileId)).not.toContain(harin.profileId);
  /* early, with few sharers: three who share one choice are still named to each other (a word is weighed against the cohort, not the sharers) */
  await t.sql`DELETE FROM group_principles WHERE profile_id NOT IN (${jimin.profileId}, ${ben.profileId}, ${chloe.profileId})`;
  expect((JSON.parse(await read(jimin)) as typeof answer).mine[0]!.sameWay.map((person) => person.profileId)).toEqual([ben.profileId]);
  await t.sql`INSERT INTO group_principles (group_id, principle_id, profile_id, statement_revision, consent_version, consent_locale)
    SELECT ${cohort.id}, p.id, p.profile_id, p.statement_revision, 'x', 'ko-KR' FROM principles p WHERE p.profile_id IN (${doyun.profileId}, ${emma.profileId}, ${seoa.profileId}, ${gio.profileId}, ${harin.profileId})`;
  expect(await read(jimin)).toBe(before);
  /* the one who chose the opposite is shown nobody from this side either */
  const opposite = JSON.parse(await read(chloe)) as typeof answer;
  expect(opposite.mine[0]!.sameWay).toEqual([]);
  /* somebody who shared nothing, and the organizer, are shown no name at all */
  for (const who of [ivy, organizer]) expect(JSON.parse(await read(who))).toEqual({ mine: [], shared: [] });

  /* A PRIVATE PRINCIPLE CHANGES NO BYTE: Harin and Ivy each hold, unshared, my sentence word for word */
  await hold(harin, 'Small tools over big platforms', 'big platforms', false);
  await hold(ivy, 'Small tools over big platforms', 'big platforms', false);
  expect(await read(jimin)).toBe(before);
  /* and a sentence rewritten after its yes is no longer compared */
  const shownFirst = under[0]!.profileId as string;
  await t.sql`UPDATE principles SET statement = statement || ' now' WHERE profile_id = ${shownFirst}`;
  const after = JSON.parse(await read(jimin)) as typeof answer;
  expect(after.mine[0]!.sameWay.map((person) => person.profileId)).not.toContain(shownFirst);
  expect(after.mine[0]!.sameWay).toHaveLength(3);
  /* every name shown has its line in the read ledger */
  const lines = await t.sql`SELECT read_profile_id FROM group_read_ledger WHERE reader_profile_id = ${jimin.profileId} AND door = 'principles'`;
  for (const person of after.mine[0]!.sameWay) expect(lines.map((line) => line.read_profile_id)).toContain(person.profileId);
});
