/**
 * THE COHORT PLACE (goal `the-week-comes-home`, task E4): its people, and a
 * talk's "after": my marks, each with the classmates who kept the same
 * talk, and the classmates' saves under it. A private mark names nobody; a
 * private save never appears; before the talk ends there is nothing; a
 * stranger, an agent, and everyone with the flag off are turned away.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): the session is injected through the
 * route's `authMiddleware` dependency and the flag through `available`,
 * because they are environment, not behaviour. The database, the routes,
 * the who-else statements and the field read are real. Names and words mix
 * Korean and English.
 */
import { randomUUID } from 'node:crypto';

import { Hono, type MiddlewareHandler } from 'hono';
import { afterAll, beforeAll, beforeEach, expect, it, vi } from 'vitest';

import { createTestDatabase, type TestDatabase } from '../../test/helpers/index.js';
import type { AuthEnv } from '../lib/middleware.js';
import type { AuthenticatedSession } from '../lib/session.js';
import { readNote, tieToTalk } from '../lib/moment-notes.js';
import { createCohortRoutes } from './cohorts.js';
import { createInspirationsRoutes } from './inspirations.js';

let t: TestDatabase;
let seq = 0;
let flagOn = true;

interface Person { profileId: string; session: AuthenticatedSession }

async function seedPerson(name: string, type: 'human' | 'agent' = 'human', accountId?: string): Promise<Person> {
  seq += 1;
  const account = accountId ?? (await t.sql`INSERT INTO accounts (email) VALUES (${`place-${seq}@example.test`}) RETURNING id`)[0]!.id as string;
  const [profile] = await t.sql`INSERT INTO profiles (account_id, type, name) VALUES (${account}, ${type}, ${name}) RETURNING id`;
  const [sessionRow] = await t.sql`INSERT INTO sessions (profile_id, token_hash, expires_at) VALUES (${profile!.id}, ${`place-hash-${seq}`}, now() + interval '1 hour') RETURNING id`;
  return {
    profileId: profile!.id as string,
    session: {
      sessionId: sessionRow!.id as string,
      account: { id: account, email: `place-${seq}@example.test` },
      profile: { id: profile!.id as string, accountId: account, type, name, preferredLocale: 'ko-KR' },
    } as unknown as AuthenticatedSession,
  };
}

function call(person: Person, path: string) {
  const auth: MiddlewareHandler<AuthEnv> = async (c, next) => { c.set('session', person.session); await next(); };
  const app = new Hono<AuthEnv>();
  app.route('/api/groups', createCohortRoutes({ getDatabase: () => t.db as never, authMiddleware: auth, available: () => flagOn }));
  return app.request(`/api/groups${path}`);
}

async function save(person: Person, text: string, place?: { groupId: string; momentId: string }): Promise<string> {
  const [row] = await t.sql`INSERT INTO inspirations (profile_id, text, kind, source) VALUES (${person.profileId}, ${text}, 'note', 'app') RETURNING id`;
  if (place) await t.sql`INSERT INTO group_inspirations (group_id, inspiration_id, profile_id, group_moment_id) VALUES (${place.groupId}, ${row!.id}, ${person.profileId}, ${place.momentId})`;
  return row!.id as string;
}

async function mark(person: Person, momentId: string, text: string, place?: { groupId: string; momentId: string }): Promise<string> {
  const [note] = await t.sql`INSERT INTO notes (profile_id, group_moment_id, text) VALUES (${person.profileId}, ${momentId}, ${`${text}\nunmarked 안 남긴 줄`})
    ON CONFLICT (profile_id, group_moment_id) DO UPDATE SET text = notes.text RETURNING id`;
  const id = await save(person, text, place);
  await t.sql`INSERT INTO inspiration_note_origins (profile_id, inspiration_id, note_id, line_start, line_end) VALUES (${person.profileId}, ${id}, ${note!.id}, 0, 0)`;
  return id;
}

async function seedPlace() {
  const jimin = await seedPerson('지민 Jimin');
  const b = await seedPerson('학생 B');
  const c = await seedPerson('Student C');
  const nameless = await seedPerson('  ');
  const stranger = await seedPerson('Stranger 낯선');
  const [group] = await t.sql`INSERT INTO groups (name, join_code, kind) VALUES ('SNUTI 기수', ${`PLACE${seq}${Math.random().toString(36).slice(2, 7)}`}, 'cohort') RETURNING id`;
  const groupId = group!.id as string;
  await t.sql`INSERT INTO group_members (group_id, profile_id, role) VALUES (${groupId}, ${jimin.profileId}, 'owner')`;
  for (const member of [b, c, nameless]) await t.sql`INSERT INTO group_members (group_id, profile_id, role) VALUES (${groupId}, ${member.profileId}, 'member')`;
  const [ended] = await t.sql`INSERT INTO group_moments (group_id, title, starts_at, ends_at) VALUES (${groupId}, '첫 talk', now() - interval '2 hours', now() - interval '1 hour') RETURNING id`;
  const [onNow] = await t.sql`INSERT INTO group_moments (group_id, title, starts_at, ends_at) VALUES (${groupId}, 'Second talk 지금', now() - interval '10 minutes', now() + interval '50 minutes') RETURNING id`;
  return { jimin, b, c, nameless, stranger, groupId, ended: ended!.id as string, onNow: onNow!.id as string };
}

beforeAll(async () => { t = await createTestDatabase(); });
afterAll(async () => { await t.cleanup(); });
beforeEach(() => { flagOn = true; });

it('the people: names and hues, the nameless left out, me and the organizer marked, no count', async () => {
  const w = await seedPlace();
  const res = await call(w.b, `/${w.groupId}/people`);
  expect(res.status).toBe(200);
  const body = await res.json() as { people: Array<{ name: string; hue: number; me: boolean; organizer: boolean }> };
  expect(Object.keys(body)).toEqual(['people']);
  expect(body.people.map((p) => [p.name, p.me, p.organizer])).toEqual([
    ['Student C', false, false], ['지민 Jimin', false, true], ['학생 B', true, false],
  ].sort((x, y) => new Intl.Collator('ko').compare(String(x[0]), String(y[0]))));
  expect(body.people.every((p) => Number.isInteger(p.hue))).toBe(true);
});

it('after a talk: my marks with who else kept it, the classmates\' visible saves, and nothing private', async () => {
  const w = await seedPlace();
  const at = { groupId: w.groupId, momentId: w.ended };
  const shared = await mark(w.jimin, w.ended, '작은 팀 small teams learn faster', at);
  const quiet = await mark(w.jimin, w.ended, '나만 아는 mark', undefined);
  const bSave = await save(w.b, '학생 B: small teams, 같은 생각', at);
  await save(w.c, 'C private, never shown 비공개');

  const res = await call(w.jimin, `/${w.groupId}/moments/${w.ended}/after`);
  expect(res.status).toBe(200);
  const after = await res.json() as { ended: boolean; mine: Array<{ inspirationId: string; text: string; alsoBy: Array<{ name: string }> }>; others: Array<{ inspirationId: string; text: string }> };
  expect(after.ended).toBe(true);
  expect(after.mine.map((m) => [m.inspirationId, m.alsoBy.map((p) => p.name)])).toEqual([[shared, ['학생 B']], [quiet, []]]);
  expect(after.others.map((o) => o.inspirationId)).toEqual([bSave]);
  const raw = JSON.stringify(after);
  expect(raw).not.toContain('비공개');
  expect(raw).not.toContain('안 남긴 줄');

  /* B sees only what Jimin put in, never the private mark */
  const fromB = await (await call(w.b, `/${w.groupId}/moments/${w.ended}/after`)).json() as { others: Array<{ text: string }> };
  expect(fromB.others.map((o) => o.text)).toEqual(['작은 팀 small teams learn faster']);
});

it('a photo and a voice note taken from a talk\'s page stand on that page for the one who took them, during it and after, and for nobody else (2026-12-30)', async () => {
  vi.stubEnv('WAKA_COHORTS', '1'); vi.stubEnv('WAKA_BACKGROUND_JOB_AUTODRAIN', '0');
  const w = await seedPlace();
  const post = (person: Person, body: object) => {
    const auth: MiddlewareHandler<AuthEnv> = async (c, next) => { c.set('session', person.session); await next(); };
    return new Hono<AuthEnv>().route('/saves', createInspirationsRoutes({ getDatabase: () => t.db as never, authMiddleware: auth }))
      .request('/saves', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  };
  const take = async (person: Person, text: string, fromMoment: string) => { const res = await post(person, { text, fromMoment }); expect(res.status).toBe(201); return (await res.json() as { inspiration: { id: string } }).inspiration.id; };
  const after = async (person: Person, momentId: string) => await (await call(person, `/${w.groupId}/moments/${momentId}/after`)).json() as { mine: Array<{ inspirationId: string; kind: string | null; photoId: string | null; quote: string | null }>; others: unknown[] };
  const voice = await take(w.b, '첫차 얘기를 말로 저장', w.onNow), shot = await take(w.b, 'photo words', w.onNow);
  await t.sql`UPDATE inspirations SET text = '' WHERE id = ${shot}`;
  const [picture] = await t.sql`INSERT INTO attachments (profile_id, inspiration_id, type, url, s3_key, content_type) VALUES (${w.b.profileId}, ${shot}, 'image', 'objects/one', 'objects/one', 'image/png') RETURNING id`;
  /* they wrote a line of the note too: during the talk it is lit there, and is not said twice */
  const line = await mark(w.b, w.onNow, '쓴 줄 typed');
  expect((await after(w.b, w.onNow)).mine.map((m) => [m.inspirationId, m.kind, m.photoId])).toEqual([[voice, null, null], [shot, 'image', picture!.id]]);
  expect((await after(w.b, w.ended)).mine, 'on another talk\'s page').toEqual([]);
  for (const other of [w.jimin, w.c]) expect(await after(other, w.onNow)).toEqual({ ended: false, mine: [], others: [] });
  expect(await t.sql`SELECT 1 FROM group_inspirations WHERE inspiration_id IN (${voice}, ${shot})`, 'it was made public').toHaveLength(0);
  /* the note itself holds one line saved, not three */
  expect((await readNote(t.db as never, w.b.profileId, w.onNow))!.marks.map((m) => m.inspirationId)).toEqual([line]);

  await t.sql`UPDATE group_moments SET ends_at = now() - interval '1 minute' WHERE id = ${w.onNow}`;
  expect((await after(w.b, w.onNow)).mine.map((m) => m.inspirationId)).toEqual([voice, shot, line]);
  for (const other of [w.jimin, w.c]) expect(await after(other, w.onNow)).toEqual({ ended: true, mine: [], others: [] });
  /* a talk that is not theirs ties nothing, and the save is kept */
  const theirs = await take(w.stranger, '낯선 사람의 저장', w.onNow);
  expect(await t.sql`SELECT 1 FROM inspiration_note_origins WHERE inspiration_id = ${theirs}`).toHaveLength(0);
  vi.unstubAllEnvs();
});

it('two people with a photo each from one talk: neither page holds the other\'s photo or its kind, unless it was put in the program (2026-12-30)', async () => {
  const w = await seedPlace(), at = new Date(Date.now() - 90 * 60_000);
  const taken = async (person: Person, text: string, momentId: string, type: 'image' | 'audio' = 'image') => {
    const id = await save(person, text);
    const [file] = await t.sql`INSERT INTO attachments (profile_id, inspiration_id, type, url, s3_key, content_type) VALUES (${person.profileId}, ${id}, ${type}, ${`objects/${id}`}, ${`objects/${id}`}, ${type === 'image' ? 'image/png' : 'audio/webm'}) RETURNING id`;
    await tieToTalk(t.db as never, { profileId: person.profileId, inspirationId: id, momentId, at });
    return { id, file: file!.id as string };
  };
  const page = async (person: Person, momentId: string) => {
    const res = await call(person, `/${w.groupId}/moments/${momentId}/after`); expect(res.status).toBe(200);
    const text = await res.text();
    return { text, ...JSON.parse(text) as { mine: Array<{ inspirationId: string; kind: string | null; photoId: string | null }>; others: Array<{ inspirationId: string; kind: string | null }> } };
  };
  for (const momentId of [w.onNow, w.ended]) {
    /* one has a voice note and the other a photo as well, so a kind that crossed over would show */
    const b = await taken(w.b, '학생 B의 사진', momentId), c = await taken(w.c, 'a photo by C', momentId), said = await taken(w.c, 'said by C', momentId, 'audio');
    const [mineB, mineC] = [await page(w.b, momentId), await page(w.c, momentId)];
    expect(mineB.mine.map((m) => [m.inspirationId, m.kind, m.photoId])).toEqual([[b.id, 'image', b.file]]);
    expect(mineC.mine.map((m) => [m.inspirationId, m.kind, m.photoId]).sort()).toEqual([[c.id, 'image', c.file], [said.id, 'audio', null]].sort());
    for (const hidden of [c.id, c.file, said.id, said.file, 'audio']) expect(mineB.text, hidden).not.toContain(hidden);
    for (const hidden of [b.id, b.file]) expect(mineC.text, hidden).not.toContain(hidden);
    expect([mineB.others, mineC.others]).toEqual([[], []]);
    if (momentId === w.onNow) continue;
    /* C puts the photo in the program: B sees that one, and still not the voice note; C sees no more of B than before */
    await t.sql`INSERT INTO group_inspirations (group_id, inspiration_id, profile_id, group_moment_id) VALUES (${w.groupId}, ${c.id}, ${w.c.profileId}, ${momentId})`;
    const now = await page(w.b, momentId);
    expect(now.others.map((o) => [o.inspirationId, o.kind])).toEqual([[c.id, 'image']]);
    /* that it is a photo, and not which one: the program's list never holds a photo's id */
    for (const hidden of [c.file, said.id, said.file, 'audio']) expect(now.text, hidden).not.toContain(hidden);
    expect((await page(w.c, momentId)).text).not.toContain(b.file);
  }
});

/* The same save sent again, by the page of a new release to the server of the one before and then to the new one (`older-server.ts`, `talk-owed.ts`). */
it('a save kept without its talk is put on the talk\'s page when the same save comes again with it, and is one save (2026-12-30)', async () => {
  vi.stubEnv('WAKA_COHORTS', '1'); vi.stubEnv('WAKA_BACKGROUND_JOB_AUTODRAIN', '0');
  const w = await seedPlace(), id = randomUUID();
  const send = async (person: Person, body: object, requestId = id) => {
    const auth: MiddlewareHandler<AuthEnv> = async (c, next) => { c.set('session', person.session); await next(); };
    const res = await new Hono<AuthEnv>().route('/saves', createInspirationsRoutes({ getDatabase: () => t.db as never, authMiddleware: auth }))
      .request('/saves', { method: 'POST', headers: { 'Content-Type': 'application/json', 'Idempotency-Key': requestId }, body: JSON.stringify(body) });
    return { status: res.status, body: await res.json() as { inspiration: { id: string }; knowsTalks?: true } };
  };
  const shown = async () => ((await (await call(w.b, `/${w.groupId}/moments/${w.onNow}/after`)).json()) as { mine: Array<{ inspirationId: string }> }).mine.map((m) => m.inspirationId);
  const text = '첫차 사진 first train';
  const first = await send(w.b, { text });
  expect(first.status).toBe(201); expect(first.body.knowsTalks).toBeUndefined(); expect(await shown()).toEqual([]);
  for (let again = 0; again < 2; again += 1) {
    const next = await send(w.b, { text, fromMoment: w.onNow });
    expect(next.status).toBe(200);
    expect(next.body).toMatchObject({ inspiration: { id: first.body.inspiration.id }, knowsTalks: true });
    expect(await shown()).toEqual([first.body.inspiration.id]);
  }
  /* and the other way: with it, then without */
  expect((await send(w.b, { text })).status).toBe(200);
  expect(await t.sql`SELECT 1 FROM inspirations WHERE profile_id = ${w.b.profileId} AND text = ${text}`).toHaveLength(1);
  /* other words are still another save */
  expect((await send(w.b, { text: '다른 말', fromMoment: w.onNow })).status).toBe(409);
  /* a talk that is not theirs ties nothing the second time either */
  const other = randomUUID(); await send(w.stranger, { text }, other);
  expect((await send(w.stranger, { text, fromMoment: w.onNow }, other)).status).toBe(200);
  expect(await t.sql`SELECT 1 FROM inspiration_note_origins WHERE profile_id = ${w.stranger.profileId}`).toHaveLength(0);
  vi.unstubAllEnvs();
});

it('forty lines pressed in a talk leave its page the photo that was taken after them (2026-12-30)', async () => {
  const w = await seedPlace();
  for (let i = 0; i < 41; i += 1) await mark(w.b, w.onNow, `줄 line ${i}`);
  const [shot] = await t.sql`INSERT INTO inspirations (profile_id, text, source) VALUES (${w.b.profileId}, 'taken last', 'app') RETURNING id`;
  await tieToTalk(t.db as never, { profileId: w.b.profileId, inspirationId: shot!.id as string, momentId: w.onNow, at: new Date(Date.now() + 1_000) });
  const { mine } = await (await call(w.b, `/${w.groupId}/moments/${w.onNow}/after`)).json() as { mine: Array<{ inspirationId: string }> };
  expect(mine.map((m) => m.inspirationId)).toEqual([shot!.id]);
}, 60_000);

it('before the talk ends there is nothing; strangers, agents and the flag off are turned away', async () => {
  const w = await seedPlace();
  await mark(w.jimin, w.onNow, '지금 talk mark', { groupId: w.groupId, momentId: w.onNow });
  expect(await (await call(w.jimin, `/${w.groupId}/moments/${w.onNow}/after`)).json()).toEqual({ ended: false, mine: [], others: [] });
  expect((await call(w.stranger, `/${w.groupId}/people`)).status).toBe(404);
  expect((await call(w.stranger, `/${w.groupId}/moments/${w.ended}/after`)).status).toBe(404);
  const agent = await seedPerson('agent 에이전트', 'agent', w.jimin.session.account.id);
  expect((await call(agent, `/${w.groupId}/people`)).status).toBe(403);
  flagOn = false;
  expect((await call(w.jimin, `/${w.groupId}/people`)).status).toBe(404);
  expect((await call(w.jimin, `/${w.groupId}/moments/${w.ended}/after`)).status).toBe(404);
});
