/** WHAT A LINE THAT ASKS RESTS ON, SAID AS A STATEMENT (founder, 2026-12-29: "I feel
 * like the first one should always say top of mind and then show the top of mind").
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): nothing. Real rows in a disposable local
 * database (saves, patterns, evidence, a live reading whose lines ask), read through
 * the same `getLiveTopOfMind` the route serves. */
import { afterAll, beforeAll, expect, it } from 'vitest';
import { createTestDatabase, type TestDatabase } from '../../test/helpers/index.js';
import { getLiveTopOfMind } from '../routes/top-of-mind.js';

let t: TestDatabase;
beforeAll(async () => { t = await createTestDatabase(); });
afterAll(async () => { await t?.cleanup(); });

const ASK = 'What if you sang to four people first?', PATTERN = 'I feel most at home in a room with few people.', SECOND = 'I keep dinners short.';
/** One person whose live reading is these lines, all resting on the same patterns, each with one save of its own. */
async function person(label: string, patterns: string[], lines: Array<{ body: string; belief?: string }> = [{ body: ASK }]) {
  const [account] = await t.sql`INSERT INTO accounts(email) VALUES (${`states-${label}@example.test`}) RETURNING id`;
  const [profile] = await t.sql`INSERT INTO profiles(account_id,type,name) VALUES (${account.id},'human',${label}) RETURNING id`;
  const [reading] = await t.sql`INSERT INTO top_of_minds(profile_id,version,status,reason) VALUES (${profile.id},1,'live','initial') RETURNING id`;
  const signals: string[] = [], saves: string[] = [], entries: string[] = [];
  for (const [index, statement] of patterns.entries()) {
    const [signal] = await t.sql`INSERT INTO signals(profile_id,statement) VALUES (${profile.id},${statement}) RETURNING id`;
    const [save] = await t.sql`INSERT INTO inspirations(profile_id,text,created_at) VALUES (${profile.id},${`Save ${index} of ${label}.`},${new Date(Date.UTC(2026, 11, 20 - index * 5)).toISOString()}) RETURNING id`;
    await t.sql`INSERT INTO signal_evidence(profile_id,owner_profile_id,signal_id,inspiration_id) VALUES (${profile.id},${profile.id},${signal.id},${save.id})`;
    signals.push(signal.id as string); saves.push(save.id as string);
  }
  for (const [index, line] of lines.entries()) {
    const [entry] = await t.sql`INSERT INTO top_of_mind_entries(top_of_mind_id,type,body,belief,sort_order) VALUES (${reading.id},'question',${line.body},${line.belief ?? null},${index}) RETURNING id`;
    for (const id of signals) await t.sql`INSERT INTO top_of_mind_entry_signals(entry_id,signal_id,owner_profile_id) VALUES (${entry.id},${id},${profile.id})`;
    entries.push(entry.id as string);
  }
  return { profileId: profile.id as string, signals, saves, entries };
}
const read = async (profileId: string) => (await getLiveTopOfMind(t.db as never, { profileId }))!.entries;
const says = async (profileId: string) => (await read(profileId))[0]!.states?.text ?? null;
const answer = (who: { profileId: string }, signal: string, value: string) => t.sql`INSERT INTO feedback(profile_id,target_type,target_id,value) VALUES (${who.profileId},'signal',${signal},${value})`;

it('sends, with a line that asks, the pattern it rests on and that pattern\'s own save; a line that states has none', async () => {
  const who = await person('one', [SECOND, PATTERN], [{ body: ASK, belief: PATTERN }, { body: 'You are after rooms small enough to hear one person.' }]);
  const [ask, line] = await read(who.profileId);
  expect(ask!.states).toMatchObject({ signalId: who.signals[1], text: PATTERN });
  expect(ask!.states!.groundSaves.map(save => save.inspirationId), 'it stands on the saves of another pattern').toEqual([who.saves[1]]);
  expect(ask!.groundSaves, 'the line itself lost its own two').toHaveLength(2);
  expect(line).not.toHaveProperty('states');
});

it('never says one they turned down, one two saves disagree on, or one that is not said to a person', async () => {
  const who = await person('turned-down', [PATTERN, SECOND]);
  expect(await says(who.profileId)).toBe(PATTERN);
  await answer(who, who.signals[0]!, 'partly'); expect(await says(who.profileId)).toBe(SECOND);
  const [a, b] = [...who.signals].sort(); await t.sql`INSERT INTO signal_contradictions(profile_id,a_signal_id,b_signal_id) VALUES (${who.profileId},${a!},${b!})`; expect(await says(who.profileId)).toBeNull();
  expect((await read(who.profileId))[0]!.states, 'an older server is what says nothing at all').toBeNull();
  for (const [label, words] of [['about', 'Prefers small rooms'], ['asks', 'Who do I sing for?'], ['other', '작은 방이 제일 편해요.']] as const) expect(await says((await person(label, [words])).profileId), words).toBeNull();
});

it('does not bring back the words of a line they took away', async () => {
  const who = await person('taken', [PATTERN], [{ body: ASK }, { body: PATTERN }]);
  await t.sql`UPDATE top_of_mind_entries SET dismissed_at=now() WHERE id=${who.entries[1]}`;
  expect((await read(who.profileId)).map(row => [row.body, row.states ?? null])).toEqual([[ASK, null]]);
});

it('says it in Korean, on their own save only', async () => {
  const words = '사람이 적은 방이 제일 편하다고 생각해요.', who = await person('korean', [words], [{ body: '네 명 앞에서 먼저 불러 보면 어때요?' }]);
  await person('stranger', [words], [{ body: '네 명 앞에서 먼저 불러 보면 어때요?' }]);
  const [ask] = await read(who.profileId);
  expect([ask!.states?.text, ask!.states?.groundSaves.map(save => save.inspirationId)]).toEqual([words, who.saves]);
});
