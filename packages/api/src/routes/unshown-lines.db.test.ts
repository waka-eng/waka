/** A LINE HOME DOES NOT SHOW BEHIND THE FIRST IS QUOTED NOWHERE ELSE (founder, 2026-12-30;
 * `lib/unshown-lines.ts`).
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): `authMiddleware`, which supplies owned sessions.
 * The routes and every reader are real, on disposable SQL. All words are invented. */
import { randomUUID } from 'node:crypto';
import { Hono } from 'hono';
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';

import { createTestDatabase, type TestDatabase } from '../../test/helpers/index.js';
import { liveLinesHome } from '../lib/chat-openings.js';
import { readConversationReadings } from '../lib/conversation-readings.js';
import { earlierStatements } from '../lib/earlier-statement.js';
import { setLineReaction } from '../lib/line-reactions.js';
import { pastThoughts } from '../lib/past-thoughts.js';
import { readFinding } from '../lib/people-found.js';
import { createFeedbackForProfile } from './feedback.js';
import { createPublicProfileRoutes } from './public-profiles.js';
import { getLiveTopOfMind } from './top-of-mind.js';

let t: TestDatabase;
beforeAll(async () => { t = await createTestDatabase(); });
beforeEach(async () => { await t.truncateAll(); });
afterAll(async () => { await t?.cleanup(); });

const FLAT = 'A kettle that clicks twice still makes the tea.', OLD = 'Maybe the garden is where the day begins, because water has no clock.', ASK = 'What would you water first?';
async function person() {
  const [account] = await t.sql`INSERT INTO accounts(email) VALUES(${randomUUID() + '@example.test'}) RETURNING id`;
  const handle = `h${randomUUID().slice(0, 8)}`;
  const [profile] = await t.sql`INSERT INTO profiles(account_id,type,name,public_handle,public_profile_enabled,public_top_of_mind_enabled) VALUES(${account.id},'human','Fixture',${handle},true,true) RETURNING id`;
  const profileId = profile.id as string, signalIds: string[] = [];
  for (const text of ['The kettle clicks twice before it works.', 'Watered the garden before breakfast again.']) {
    /* Judged: nothing in it is one WAKA leaves alone, so its line may be held out for others. */
    const [save] = await t.sql`INSERT INTO inspirations(profile_id,text,kind,tender,created_at) VALUES(${profileId},${text},'note',false,now()-interval '3 days') RETURNING id`;
    const [signal] = await t.sql`INSERT INTO signals(profile_id,statement) VALUES(${profileId},${`Attention to: ${text}`}) RETURNING id`;
    await t.sql`INSERT INTO signal_evidence(profile_id,owner_profile_id,signal_id,inspiration_id,statement_revision,material_revision)
      SELECT ${profileId},${profileId},${signal.id},${save.id},1,personal_revision FROM inspiration_revisions WHERE inspiration_id=${save.id}`;
    signalIds.push(signal.id as string);
  }
  return { accountId: account.id as string, profileId, handle, signalIds };
}
type Person = Awaited<ReturnType<typeof person>>;
async function reading(who: Person, lines: readonly string[]) {
  await t.sql`UPDATE top_of_minds SET status='superseded', replaced_at=now() WHERE profile_id=${who.profileId}`;
  const [version] = await t.sql`INSERT INTO top_of_minds(profile_id,version,status,reason) SELECT ${who.profileId}, coalesce(max(version),0)+1, 'live', 'regenerated' FROM top_of_minds WHERE profile_id=${who.profileId} RETURNING id`;
  const ids: string[] = [];
  for (const [at, body] of lines.entries()) {
    const [entry] = await t.sql`INSERT INTO top_of_mind_entries(top_of_mind_id,type,body,sort_order) VALUES(${version.id},'pattern',${body},${at}) RETURNING id`;
    for (const id of who.signalIds) await t.sql`INSERT INTO top_of_mind_entry_signals(entry_id,signal_id,statement_revision,entry_body_revision) VALUES(${entry.id},${id},1,1)`;
    ids.push(entry.id as string);
  }
  return ids;
}
/** Who says the line, of everybody that says one of the live reading. */
async function said(who: Person, line = OLD) {
  const db = t.db as never, page = await new Hono().route('/p', createPublicProfileRoutes({ getDatabase: () => db })).request(`/p/${who.handle}`);
  const own = (await getLiveTopOfMind(db, { profileId: who.profileId }))!.entries.find(row => row.body === line);
  return { home: Boolean(own) && !own!.notBehind, page: JSON.stringify(await page.json()).includes(line),
    agent: (await getLiveTopOfMind(db, { profileId: who.profileId, forOthers: true }))!.entries.some(row => row.body === line),
    chat: (await readConversationReadings(db, who.profileId, 'A choice.')).some(row => row.text === line),
    ahead: (await liveLinesHome(db, who.profileId, 3)).some(row => row.text === line),
    others: (await readFinding(db, who.profileId, 'en')).thoughts.some(row => row.line === line) };
}
const ALL = { home: true, page: true, agent: true, chat: true, ahead: true, others: true };
const NONE = { home: false, page: false, agent: false, chat: false, ahead: false, others: false };

it('nobody says one behind the first, and it stays stored and among past thoughts', async () => {
  const who = await person(), [, old] = await reading(who, [FLAT, OLD, ASK]);
  expect(await said(who)).toEqual(NONE);
  expect(await said(who, FLAT)).toEqual(ALL);
  expect(await said(who, ASK)).toEqual(ALL);
  expect(await t.sql`SELECT body FROM top_of_mind_entries WHERE id=${old!}`).toEqual([{ body: OLD }]);
  expect((await pastThoughts(t.db as never, who.profileId)).thoughts.map(row => row.text)).toContain(OLD);
  /* A chat already begun on it still finds its words. */
  expect((await readConversationReadings(t.db as never, who.profileId, '', [old!]))[0]?.text).toBe(OLD);
});
it('the reading\'s own first line is said by everybody, whatever its form', async () => {
  const who = await person(); await reading(who, [ASK, OLD]);
  /* `home` reads the mark; home itself keeps the first line that states (`home-lines.ts`). */
  expect(await said(who)).toEqual({ ...ALL, home: false });
});
it.each(['pinned_at', 'locked_at'])('one that is theirs is left alone (%s)', async column => {
  const who = await person(), [, old] = await reading(who, [FLAT, OLD]);
  await t.sql`UPDATE top_of_mind_entries SET ${t.sql(column)}=now() WHERE id=${old!}`;
  expect(await said(who)).toEqual(ALL);
});
it('nor one they said yes to, or felt something at; a no is not a yes', async () => {
  const yes = await person(), [, agreed] = await reading(yes, [FLAT, OLD]);
  await createFeedbackForProfile(t.db as never, { profileId: yes.profileId, targetType: 'top_of_mind_entry', targetId: agreed!, value: 'true' } as never);
  expect(await said(yes)).toEqual(ALL);
  const felt = await person(), [, moved] = await reading(felt, [FLAT, OLD]);
  await setLineReaction(t.db as never, { accountId: felt.accountId, profileId: felt.profileId, entryId: moved!, line: OLD, kind: 'moved' });
  expect(await said(felt)).toEqual(ALL);
});
it('one that stood second in an earlier reading is not offered as a first line; one that stood first still is, and not behind', async () => {
  const who = await person(), offered = async () => (await earlierStatements(t.db as never, who.profileId, ['The bus was early.'], [])).map(row => [row.body, row.notBehind]);
  await reading(who, [FLAT, OLD]); await reading(who, ['The bus was early.']);
  expect(await offered()).toEqual([[FLAT, false]]);
  const FIRST = 'Perhaps a bench is the best room in town.'; await reading(who, [FIRST]); await reading(who, ['The bus was early.']);
  expect(await offered()).toEqual([[FIRST, true], [FLAT, false]]);
});
