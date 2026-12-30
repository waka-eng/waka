/** A STORED LINE THAT GIVES AN INSPIRATION A FEELING NOTHING IN IT SHOWS IS NOT
 * SAID (2026-12-30; `lib/untrue-lines.ts`): on home, among the earlier thoughts,
 * as the early guess, and at the head of a new talk. It stays stored, and one
 * they said yes to or felt something at stays said.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): `authMiddleware`, which supplies an owned
 * session. The routes, the readers and the SQL are real, on disposable tables.
 * No model is called. Every word is invented. */
import { randomUUID } from 'node:crypto';
import { Hono } from 'hono';
import { afterAll, beforeAll, beforeEach, expect, it, vi } from 'vitest';

import { createTestDatabase, type TestDatabase } from '../../test/helpers/index.js';
import { prepareConversationOpening, projectConversationOpening } from '../lib/conversation-opening.js';
import { getDb } from '../lib/db.js';
import { readCurrentHunch } from '../lib/hunches.js';
import { setLineReaction } from '../lib/line-reactions.js';
import type { AuthEnv } from '../lib/middleware.js';
import { pastThoughts } from '../lib/past-thoughts.js';
import { createFeedbackForProfile } from './feedback.js';
import { createTopOfMindRoutes } from './top-of-mind.js';

let t: TestDatabase;
const connection = process.env.DB_CONNECTION_URL!;
const SOUP = 'The ferry cook makes one soup a day and sells out by noon. Brilliant!', LAUNCH = 'Scared to launch with only one feature.';
const UNTRUE = 'The soup and the launch carry the same fear.', FIRST = 'One soup may be enough for the launch.', SECOND = 'Ask the first ten people what they would miss.';

beforeAll(async () => {
  t = await createTestDatabase();
  const url = new URL(connection); url.searchParams.set('options', `-c search_path=${t.schemaName}`);
  process.env.DB_CONNECTION_URL = url.toString(); vi.stubEnv('WAKA_BACKGROUND_JOB_AUTODRAIN', '0');
});
beforeEach(async () => { await t.truncateAll(); });
afterAll(async () => { await getDb().$client.end(); vi.unstubAllEnvs(); await t?.cleanup(); process.env.DB_CONNECTION_URL = connection; });

async function person(texts: readonly string[] = [SOUP, LAUNCH], more?: (profileId: string, saveId: string) => Promise<unknown>) {
  const [account] = await t.sql`INSERT INTO accounts(email) VALUES(${randomUUID() + '@example.test'}) RETURNING id`;
  const [profile] = await t.sql`INSERT INTO profiles(account_id,type,name) VALUES(${account!.id},'human','Fixture') RETURNING id`;
  const profileId = profile!.id as string, saveIds: string[] = [], signalIds: string[] = [];
  for (const [n, text] of texts.entries()) {
    const [save] = await t.sql`INSERT INTO inspirations(profile_id,text,kind,created_at) VALUES(${profileId},${text},'note',now()-${`${9 - n} days`}::interval) RETURNING id`;
    if (!n) await more?.(profileId, save!.id as string);
    const [signal] = await t.sql`INSERT INTO signals(profile_id,statement) VALUES(${profileId},${`Attention ${n}`}) RETURNING id`;
    await t.sql`INSERT INTO signal_evidence(profile_id,owner_profile_id,signal_id,inspiration_id,statement_revision,material_revision)
      SELECT ${profileId},${profileId},${signal!.id},${save!.id},1,personal_revision FROM inspiration_revisions WHERE inspiration_id=${save!.id}`;
    saveIds.push(save!.id as string); signalIds.push(signal!.id as string);
  }
  const session = { sessionId: `fixture:${randomUUID()}`, account: { id: account!.id, email: 'fixture@example.test' },
    profile: { id: profileId, accountId: account!.id, type: 'human', name: 'Fixture', preferredLocale: 'en-US' } } as AuthEnv['Variables']['session'];
  return { accountId: account!.id as string, profileId, saveIds, signalIds, session };
}
type Person = Awaited<ReturnType<typeof person>>;
/** One more reading of one line. Without `named` what it rests on is only what its patterns hold, as with older rows. */
async function reading(who: Person, body: string, named = true) {
  await t.sql`UPDATE top_of_minds SET status='superseded' WHERE profile_id=${who.profileId}`;
  const [version] = await t.sql`INSERT INTO top_of_minds(profile_id,version,status,reason) SELECT ${who.profileId}, coalesce(max(version),0)+1, 'live', 'regenerated' FROM top_of_minds WHERE profile_id=${who.profileId} RETURNING id`;
  const [entry] = await t.sql`INSERT INTO top_of_mind_entries(top_of_mind_id,type,body,ground_save_ids) VALUES(${version!.id},'pattern',${body},${named ? JSON.stringify(who.saveIds) : null}::text::jsonb) RETURNING id`;
  for (const id of who.signalIds) await t.sql`INSERT INTO top_of_mind_entry_signals(entry_id,signal_id,statement_revision,entry_body_revision) VALUES(${entry!.id},${id},1,1)`;
  return entry!.id as string;
}
async function said(who: Person, id: string, line = UNTRUE) {
  const app = new Hono<AuthEnv>().route('/top-of-mind', createTopOfMindRoutes({ getDatabase: () => t.db as never, authMiddleware: async (c, next) => { c.set('session', who.session); await next(); } }));
  const home = await (await app.request('/top-of-mind')).json() as { topOfMind: { entries: Array<{ body: string }> } | null };
  return { home: home.topOfMind?.entries.some(row => row.body === line) ?? false,
    earlier: (await pastThoughts(t.db as never, who.profileId)).thoughts.some(row => row.text === line),
    talk: await prepareConversationOpening(t.db as never, who.profileId, { locale: 'en-US', text: line, source: { kind: 'top_of_mind_entry', id } }) !== null };
}
const EVERYWHERE = { home: true, earlier: true, talk: true }, NOWHERE = { home: false, earlier: false, talk: false };
async function withPast(who: Person, line = UNTRUE, named = true) { await reading(who, FIRST); await reading(who, SECOND); return reading(who, line, named); }

it.each([true, false])('is said nowhere, whether or not it names what it was written from (%s), and stays stored', async named => {
  const who = await person(), id = await withPast(who, UNTRUE, named);
  expect(await said(who, id)).toEqual(NOWHERE);
  expect(await t.sql`SELECT body FROM top_of_mind_entries WHERE id=${id}`).toEqual([{ body: UNTRUE }]);
  expect((await pastThoughts(t.db as never, who.profileId)).thoughts.map(row => row.text)).toEqual([SECOND, FIRST]);
});

it('is said where both do show the feeling: in their words, in an answer, or in what was read off a picture', async () => {
  const typed = await person(['Afraid the soup will not sell.', LAUNCH]);
  expect(await said(typed, await withPast(typed))).toEqual(EVERYWHERE);
  const answered = await person(undefined, (profileId, id) => t.sql`INSERT INTO reflections(profile_id,inspiration_id,question,answer) VALUES(${profileId},${id},'What stayed?','I am scared it would be empty by one.')`);
  expect(await said(answered, await withPast(answered))).toEqual(EVERYWHERE);
  const pictured = await person(undefined, (profileId, id) => t.sql`INSERT INTO attachments(profile_id,inspiration_id,type,url,s3_key,enrichment_status,enrichment_text) VALUES(${profileId},${id},'image','synthetic','synthetic/one','ready','Words: She was afraid nobody would come.')`);
  expect(await said(pictured, await withPast(pictured))).toEqual(EVERYWHERE);
});

it('an honest line about the same two is said', async () => {
  const who = await person(), LINE = 'Scared of a small launch? The soup and the launch both leave people wanting more.';
  expect(await said(who, await withPast(who, LINE), LINE)).toEqual(EVERYWHERE);
});

it('is said where neither names the feeling: that is a reading of what is shown', async () => {
  const who = await person(['One soup a day, and the ferry leaves at noon.', 'A launch with only one feature.']);
  expect(await said(who, await withPast(who))).toEqual(EVERYWHERE);
});

it('stays theirs once they said yes, also as a new row', async () => {
  const who = await person(), id = await withPast(who);
  await createFeedbackForProfile(t.db as never, { profileId: who.profileId, targetType: 'top_of_mind_entry', targetId: id, value: 'true' });
  expect(await said(who, id)).toEqual(EVERYWHERE);
  expect(await said(who, await reading(who, UNTRUE))).toEqual(EVERYWHERE);
});

it.each(['moved', 'me', 'try', 'think'] as const)('stays theirs while they feel something at it (%s), and only theirs', async kind => {
  const who = await person(), id = await withPast(who), other = await person(), theirs = await withPast(other);
  const press = (what: typeof kind | null) => setLineReaction(t.db as never, { accountId: who.accountId, profileId: who.profileId, entryId: id, line: UNTRUE, kind: what });
  expect((await press(kind)).status).toBe('kept');
  expect(await said(who, id)).toEqual(EVERYWHERE);
  expect(await said(other, theirs)).toEqual(NOWHERE);
  expect((await press(null)).status).toBe('kept');
  expect(await said(who, id)).toEqual(NOWHERE);
});

it('a line they kept as their own words is not judged', async () => {
  const who = await person(), id = await withPast(who);
  await t.sql`UPDATE top_of_mind_entries SET locked_at=now() WHERE id=${id}`;
  /* The lines before it rest on the same two, so theirs is the only one left to tell, and one alone is no change. */
  expect(await said(who, id)).toEqual({ ...EVERYWHERE, earlier: false });
});

it('one of what it rests on is gone: it is not called untrue on half its words', async () => {
  const who = await person(), id = await withPast(who);
  await t.sql`UPDATE top_of_mind_entries SET ground_save_ids=${JSON.stringify([who.saveIds[0], randomUUID()])}::text::jsonb WHERE id=${id}`;
  expect((await prepareConversationOpening(t.db as never, who.profileId, { locale: 'en-US', text: UNTRUE, source: { kind: 'top_of_mind_entry', id } }))).not.toBeNull();
});

it('a talk already begun on it opens as it did', async () => {
  const who = await person(), id = await withPast(who), press = (kind: 'think' | null) => setLineReaction(t.db as never, { accountId: who.accountId, profileId: who.profileId, entryId: id, line: UNTRUE, kind });
  await press('think');
  const begun = await prepareConversationOpening(t.db as never, who.profileId, { locale: 'en-US', text: UNTRUE, source: { kind: 'top_of_mind_entry', id } });
  await press(null);
  expect(await said(who, id)).toMatchObject({ talk: false });
  const opened = await projectConversationOpening(t.db as never, who.profileId, begun);
  expect(opened).toMatchObject({ available: true }); expect(JSON.stringify(opened)).toContain(UNTRUE);
});

it('the early guess is held to it too, until they feel something at it', async () => {
  const who = await person(), now = async () => (await readCurrentHunch(t.db as never, who.profileId))?.body ?? null;
  const guess = async (body: string) => { await t.sql`UPDATE hunches SET status='replaced' WHERE profile_id=${who.profileId}`;
    return (await t.sql`INSERT INTO hunches(profile_id,body,inspiration_ids) VALUES(${who.profileId},${body},${who.saveIds}) RETURNING id`)[0]!.id as string; };
  await guess(FIRST); expect(await now()).toBe(FIRST);
  const id = await guess(UNTRUE), another = async () => (await readCurrentHunch(t.db as never, who.profileId))?.others.map(row => row.body);
  /* The one before it is said instead, and the untrue one does not come back as another. */
  expect(await now()).toBe(FIRST); expect(await another()).toEqual([]);
  await guess(SECOND); expect(await now()).toBe(SECOND); expect(await another()).toEqual([FIRST]);
  await setLineReaction(t.db as never, { accountId: who.accountId, profileId: who.profileId, entryId: id, line: UNTRUE, kind: 'moved' });
  expect(await now()).toBe(UNTRUE);
});

it('a new talk about an inspiration does not begin on an untrue thought about it, only on the inspiration', async () => {
  const who = await person(), id = who.saveIds[0]!;
  const opens = async (line: string) => {
    await t.sql`DELETE FROM save_reactions WHERE inspiration_id=${id}`;
    await t.sql`INSERT INTO save_reactions(profile_id,inspiration_id,line,connects_to) VALUES(${who.profileId},${id},${line},${[who.saveIds[1]!]})`;
    const opening = await prepareConversationOpening(t.db as never, who.profileId, { locale: 'en-US', text: SOUP, source: { kind: 'inspiration', id, reaction: true } });
    return JSON.stringify(await projectConversationOpening(t.db as never, who.profileId, opening));
  };
  expect(await opens(FIRST)).toContain(FIRST);
  const untrue = await opens(UNTRUE);
  expect(untrue).toContain(SOUP); expect(untrue).not.toContain(UNTRUE); expect(untrue).toContain('"available":true');
});
