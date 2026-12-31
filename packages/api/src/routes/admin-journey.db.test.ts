/**
 * EVERY COUNT OF THE CONSOLE'S OVERVIEW, HELD TO PEOPLE WHOSE STORY IS KNOWN
 * (goal `admin-console`, `lib/admin-journey.ts`).
 *
 * The console once said WAKA was truer than people said it was, because a no
 * to a thought was filed nowhere it looked. So each test here writes down what
 * a few people did, in rows as the app leaves them, and says what the page
 * must then say.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { createTestDatabase, type TestDatabase } from '../../test/helpers/index.js';
import { readAdminAnalytics, type AdminTotalsSection } from '../lib/admin-analytics.js';
import type { AdminJourneySection, JourneyGroup } from '../lib/admin-journey.js';

let t: TestDatabase;
let seq = 0;
/** Noon in Seoul on Wednesday 20 January 2027: the last finished day is Tuesday the 19th. */
const NOW = new Date('2027-01-20T03:00:00.000Z');
/** Noon in Seoul, so many days before the last finished one. */
const ago = (days: number, hour = 12) => new Date(Date.UTC(2027, 0, 19 - days, hour - 9)).toISOString();

beforeAll(async () => { t = await createTestDatabase(); });
afterAll(async () => { await t?.cleanup(); });
beforeEach(async () => {
  await t.truncateAll();
  process.env.WAKA_ADMIN_EMAILS = 'admin@journey.test';
  delete process.env.WAKA_FIRST_VISIT;
});

async function person(joinedAgo: number, opts: { program?: string; email?: string; guest?: true } = {}): Promise<string> {
  seq += 1;
  const [account] = await t.sql`
    INSERT INTO accounts (email, guest_expires_at, created_at)
    VALUES (${opts.email ?? `p${seq}@journey.test`}, ${opts.guest ? '2027-02-01T00:00:00Z' : null}, ${ago(joinedAgo)}) RETURNING id`;
  const [profile] = await t.sql`INSERT INTO profiles (account_id, type, name) VALUES (${account!.id}, 'human', 'Somebody') RETURNING id`;
  if (opts.program) await t.sql`INSERT INTO group_members (group_id, profile_id, role) VALUES (${opts.program}, ${profile!.id}, 'member')`;
  return profile!.id as string;
}
async function program(): Promise<string> {
  const [row] = await t.sql`INSERT INTO groups (name, kind, join_code) VALUES ('Winter', 'cohort', 'WNTR23') RETURNING id`;
  return row!.id as string;
}
async function saved(profileId: string, daysAgo: number, opts: { via?: string; text?: string; with?: string; hour?: number; line?: 'seen' | 'unseen' } = {}): Promise<string> {
  const [row] = await t.sql`
    INSERT INTO inspirations (profile_id, text, source, arrived_via, created_at)
    VALUES (${profileId}, ${opts.text ?? 'a small sharp tool'}, 'app', ${opts.via ?? null}, ${ago(daysAgo, opts.hour)}) RETURNING id`;
  if (opts.with) await t.sql`INSERT INTO attachments (profile_id, inspiration_id, type, url, s3_key) VALUES (${profileId}, ${row!.id}, ${opts.with}, 'https://example.test/a', ${`k/${row!.id}`})`;
  if (opts.line) await t.sql`
    INSERT INTO save_reactions (profile_id, inspiration_id, line, created_at, shown_at)
    VALUES (${profileId}, ${row!.id}, 'You keep small things.', ${ago(daysAgo, opts.hour)}, ${opts.line === 'seen' ? ago(daysAgo, opts.hour) : null})`;
  return row!.id as string;
}
const face = (profileId: string, about: 'thought_id' | 'hunch_id' | 'signal_id' | 'save_id', id: string, kind: string, daysAgo: number, feedbackId: string | null = null) => t.sql`
  INSERT INTO line_reactions ${t.sql({ profile_id: profileId, [about]: id, kind, body_revision: 1, feedback_id: feedbackId, created_at: ago(daysAgo) })}`;
async function guess(profileId: string, status: string, daysAgo: number, save: string): Promise<string> {
  const [row] = await t.sql`
    INSERT INTO hunches (profile_id, body, inspiration_ids, status, correction, created_at, updated_at)
    VALUES (${profileId}, 'You like things that last.', ARRAY[${save}]::uuid[], ${status}, ${status === 'declined' ? 'no, small ones' : null}, ${ago(daysAgo)}, ${ago(daysAgo)}) RETURNING id`;
  return row!.id as string;
}
async function signal(profileId: string): Promise<string> {
  const [row] = await t.sql`INSERT INTO signals (profile_id, statement, status) VALUES (${profileId}, 'Keeps small things', 'emerging') RETURNING id`;
  return row!.id as string;
}
async function verdict(profileId: string, value: string, daysAgo: number, target: string): Promise<string> {
  const [row] = await t.sql`
    INSERT INTO feedback (profile_id, target_type, target_id, value, created_at) VALUES (${profileId}, 'signal', ${target}, ${value}, ${ago(daysAgo)}) RETURNING id`;
  return row!.id as string;
}
async function wrote(profileId: string, daysAgo: number, messages = 1): Promise<void> {
  const [chat] = await t.sql`INSERT INTO conversations (id, profile_id, created_at) VALUES (gen_random_uuid(), ${profileId}, ${ago(daysAgo)}) RETURNING id`;
  for (let at = 1; at <= messages; at += 1) await t.sql`
    INSERT INTO conversation_messages (id, profile_id, conversation_id, position, role, content, created_at)
    VALUES (gen_random_uuid(), ${profileId}, ${chat!.id}, ${at}, 'user', 'hello', ${ago(daysAgo)})`;
}

async function read(): Promise<{ journey: AdminJourneySection; totals: AdminTotalsSection; other: JourneyGroup; program: JourneyGroup }> {
  const data = await readAdminAnalytics(t.db as never, { now: NOW, cohortsOn: true, adminProfileId: '00000000-0000-4000-8000-000000000000', bypassSnapshot: true });
  if (data.journey.state !== 'ok' || data.totals.state !== 'ok') throw new Error('a section failed');
  return { journey: data.journey, totals: data.totals, ...data.journey.groups };
}

describe('weeks', () => {
  it('sorts everybody who took part into stayed, new and came back, and says who went quiet', async () => {
    const stays = await person(40), leaves = await person(40), returns = await person(40);
    const joins = await person(3);
    await person(40); // never did anything
    await saved(stays, 1); await saved(stays, 2); await saved(stays, 8);
    await saved(leaves, 9);
    await saved(returns, 1); await saved(returns, 20);
    await saved(joins, 2);
    const { other, journey } = await read();
    expect(journey.weeks[0]).toEqual({ from: '2027-01-13', to: '2027-01-19' });
    expect(journey.weeks[1]).toEqual({ from: '2027-01-06', to: '2027-01-12' });
    expect(other.weeks[0]).toMatchObject({ took: 3, stayed: 1, fresh: 1, back: 1, quiet: 1 });
    expect(other.weeks[1]).toMatchObject({ took: 2, stayed: 0, back: 2, quiet: 1 });
    // one did something on two days, two on one
    expect(other.weeks[0]!.days).toEqual([2, 1, 0, 0, 0, 0, 0]);
    expect(other.joiners[0]!.joined).toBe(1);
  });

  it('counts every way of taking part, and not opening WAKA or bringing in old notes', async () => {
    const old = await person(40);
    const save = await saved(old, 30, { line: 'seen' });
    const memo = await saved(old, 30);
    const ways: Array<(id: string) => Promise<unknown>> = [
      (id) => saved(id, 1), (id) => wrote(id, 1),
      async (id) => face(id, 'thought_id', await saved(id, 30, { line: 'seen' }), 'no', 1),
      async (id) => face(id, 'save_id', await saved(id, 30), 'moved', 1),
      async (id) => guess(id, 'affirmed', 1, await saved(id, 30)),
      async (id) => guess(id, 'declined', 1, await saved(id, 30)),
      async (id) => t.sql`UPDATE save_reactions SET question = 'Which?', options = ARRAY['a','b'], answered_at = ${ago(1)} WHERE inspiration_id = ${await saved(id, 30, { line: 'seen' })}`,
      async (id) => t.sql`INSERT INTO brought_back (profile_id, inspiration_id, kind, answer, shown_at, answered_at) VALUES (${id}, ${await saved(id, 30)}, 'alone', 'still', ${ago(1)}, ${ago(1)})`,
    ];
    for (const way of ways) await way(await person(40));
    // none of these is taking part
    await t.sql`INSERT INTO account_activity_days (account_id, day) SELECT account_id, '2027-01-18' FROM profiles WHERE id = ${old}`;
    await saved(old, 1, { via: 'import' });
    await guess(old, 'pending', 1, save);
    await t.sql`INSERT INTO brought_back (profile_id, inspiration_id, kind, shown_at) VALUES (${old}, ${memo}, 'alone', ${ago(1)})`;
    expect((await read()).other.weeks[0]!.took).toBe(ways.length);
  });

  it('leaves out guests, admins, people who run a program, and today', async () => {
    const cohort = await program();
    const guest = await person(3, { guest: true }), admin = await person(3, { email: 'admin@journey.test' }), runs = await person(3);
    await t.sql`INSERT INTO group_members (group_id, profile_id, role) VALUES (${cohort}, ${runs}, 'owner')`;
    for (const id of [guest, admin, runs]) await saved(id, 1);
    await saved(await person(3), -1); // today is not over
    const { other, program: group } = await read();
    expect(other.weeks[0]!.took + group.weeks[0]!.took).toBe(0);
    expect(other.joiners[0]!.joined).toBe(1);
  });

  it('keeps people in a program apart from the rest, so the two add up to everybody', async () => {
    const cohort = await program();
    await saved(await person(3, { program: cohort }), 1);
    await saved(await person(3), 1); await saved(await person(3), 1);
    const { other, program: group } = await read();
    expect([group.weeks[0]!.took, other.weeks[0]!.took]).toEqual([1, 2]);
  });

  it('gives each save one way, and says when it was, in Seoul', async () => {
    const id = await person(40);
    await saved(id, 1, { with: 'image' });
    await saved(id, 1, { with: 'image', via: 'share' }); // the phone's share, whatever it holds
    await saved(id, 1, { text: '> said in another chat' });
    await saved(id, 1, { via: 'list' });
    await saved(id, 1, { hour: 1 });
    await saved(id, 1, { hour: 23 });
    const { other } = await read();
    expect(other.weeks[0]!.ways).toEqual({ words: 1, photo: 1, link: 0, voice: 0, file: 0, chat: 1, share: 1, list: 1 });
    const monday = other.weeks[0]!.times.slice(0, 8);
    expect(monday).toEqual([1, 0, 0, 0, 4, 0, 0, 1]);
    expect(other.weeks[0]!.times.reduce((sum, n) => sum + n)).toBe(6);
  });
});

describe('the first two weeks of somebody new', () => {
  it('counts their own days, not the calendar week they fell into', async () => {
    // joined on the last day of a week: their first week runs six days into the next
    const id = await person(14);
    await saved(id, 8); // day 7 of theirs: still their first week
    const late = await person(14);
    await saved(late, 7); // day 8: their second
    const { other } = await read();
    expect(other.joiners[2]).toMatchObject({ joined: 2, kept: [1, 1] });
  });

  it('says nothing of a week that is not over', async () => {
    await saved(await person(3), 2);
    await saved(await person(8), 8);
    const { other } = await read();
    expect(other.joiners[0]).toEqual({ joined: 1, kept: [], stops: null });
    expect(other.joiners[1]).toMatchObject({ joined: 1, kept: [1] });
    expect(other.joiners[1]!.stops!.map((stop) => stop.cameBack)).toEqual([null, null, null, null]);
  });

  it('follows each person to where they stopped: a line written is not a line seen', async () => {
    const back = (id: string) => wrote(id, 5);
    const none = await person(15); await back(none);
    const unseen = await person(15); await saved(unseen, 14, { line: 'unseen', with: 'image' });
    const silent = await person(15); await saved(silent, 14, { line: 'seen' }); await saved(silent, 13); await saved(silent, 13);
    const answers = await person(15); await face(answers, 'thought_id', await saved(answers, 14, { line: 'seen' }), 'no', 14); await back(answers);
    // answered only in the third week: that is neither the first week's answer nor coming back in the second
    const later = await person(15); await face(later, 'thought_id', await saved(later, 14, { line: 'unseen' }), 'me', 1);
    const [save, line, answer, answered] = (await read()).other.joiners[2]!.stops!;
    expect(save).toMatchObject({ people: 1, saves: 0, cameBack: 1 });
    expect(line).toMatchObject({ people: 2, saves: 2, cameBack: 0, did: { photo: 1 } });
    expect(answer).toMatchObject({ people: 1, saves: 3, cameBack: 0, did: { savedThree: 1, answered: 0 } });
    expect(answered).toMatchObject({ people: 1, cameBack: 1, did: { answered: 1, chatted: 0 }, didAndCameBack: { answered: 1 } });
  });
});

describe('what they say of a line', () => {
  it('counts a no as it counts a yes, and one press once', async () => {
    const id = await person(40), under = await signal(id), also = await signal(id);
    const thought = () => saved(id, 1, { line: 'seen' });
    // "That is me" also files a verdict on what is under it; "no" to a thought files none
    await face(id, 'thought_id', await thought(), 'me', 1, await verdict(id, 'true', 1, under));
    await face(id, 'thought_id', await thought(), 'no', 1);
    await face(id, 'thought_id', await thought(), 'try', 1);
    // a yes to a guess is filed on each thing under it
    await guess(id, 'affirmed', 1, await thought());
    await verdict(id, 'true', 1, under); await verdict(id, 'true', 1, also);
    await guess(id, 'declined', 2, await thought());
    await guess(id, 'replaced', 1, await thought());
    // said on its own, days from any guess
    await verdict(id, 'partly', 4, under); await verdict(id, 'not_true', 4, also);
    // a memo of their own is not WAKA's line
    await face(id, 'save_id', await thought(), 'no', 1);
    const none = { me: 0, moved: 0, think: 0, try: 0, partly: 0, no: 0 };
    expect((await read()).other.weeks[0]!.answers).toEqual({
      save: { ...none, me: 1, no: 1, try: 1 },
      guess: { ...none, me: 1, no: 1 },
      home: { ...none, partly: 1, no: 1 },
      week: none,
    });
  });

  it('counts what they put right once, though it is kept on the thought and on the guess', async () => {
    const id = await person(40), save = await saved(id, 2, { line: 'seen' });
    await t.sql`UPDATE save_reactions SET closer = 'smaller', closer_to = line, closer_at = ${ago(1)} WHERE inspiration_id = ${save}`;
    await guess(id, 'declined', 1, save);
    const { other, totals } = await read();
    expect(other.weeks[0]!.answers.save.no + other.weeks[0]!.answers.guess.no).toBe(1);
    expect(totals.putRight).toBe(1);
  });
});

describe('totals', () => {
  it('says how WAKA answered on each day, the saves with no line among them', async () => {
    const id = await person(40);
    const job = (save: string, type: string, status: string, daysAgo: number) => t.sql`
      INSERT INTO background_jobs (profile_id, type, payload, status, updated_at) VALUES (${id}, ${type}, ${JSON.stringify({ inspirationId: save })}::text::jsonb, ${status}, ${ago(daysAgo)})`;
    const lined = await saved(id, 1, { line: 'seen' }), silent = await saved(id, 1);
    await saved(id, 1); // owed nothing: no job was made for it
    await job(lined, 'react_to_save', 'succeeded', 1); await job(silent, 'react_to_save', 'failed', 1);
    await job(silent, 'derive_signals', 'failed', 0);
    await t.sql`UPDATE save_reactions SET created_at = created_at + interval '18 seconds'`;
    const { work } = (await read()).totals;
    expect(work.lineMedianMs).toBe(18_000);
    expect(work.days).toHaveLength(7);
    expect(work.days[5]).toEqual({ day: '2027-01-18', lineMedianMs: 18_000, saves: 2, noLine: 1, replies: 0, failedReplies: 0, failedWork: 1 });
    expect(work.days[6]).toMatchObject({ day: '2027-01-19', lineMedianMs: null, saves: 0, failedWork: 1 });
  });

  it('gives the person in the middle, whom one long talker does not move, and no guests while there can be none', async () => {
    for (const messages of [1, 2, 30]) await wrote(await person(40), 1, messages);
    const { totals } = await read();
    expect(totals.chats).toEqual({ peopleWeek: 3, messagesWeek: 33, medianPerPerson: 2, totalMessages: 33 });
    expect(totals.guests).toBeNull();
  });

  it('counts the first 24 hours of those who have had them: their own save, and the line it got', async () => {
    const lined = await person(3), kept = await person(3), late = await person(3);
    await person(3); await person(0); await person(9);
    await saved(lined, 3, { hour: 13, line: 'unseen' });
    await saved(kept, 3, { hour: 13 });
    await saved(kept, 2, { hour: 20, line: 'seen' }); // its line came on the second day
    await saved(late, 1, { line: 'seen' });
    const { totals } = await read();
    expect(totals.firstDay).toEqual({ joined: 4, saved: 2, gotLine: 1 });
    expect(totals.newAccounts).toEqual({ yesterday: 1, week: 5 });
  });

  it('counts each day and each whole week the same way, and knows no openings from before they were written down', async () => {
    const opened = (profileId: string, daysAgo: number) => t.sql`
      INSERT INTO account_activity_days (account_id, day) SELECT account_id, ${ago(daysAgo).slice(0, 10)}::date FROM profiles WHERE id = ${profileId}`;
    const [often, once, back] = [await person(40), await person(40), await person(2)];
    await saved(often!, 0); await saved(often!, 0); await wrote(often!, 1); await saved(often!, 8); await saved(once!, 1);
    await opened(often!, 0); await opened(often!, 1); await opened(once!, 1); await opened(back!, 4);
    const { totals } = await read();
    expect(totals.daily).toHaveLength(7);
    expect(totals.daily.at(-1)).toEqual({ from: '2027-01-19', to: '2027-01-19', opened: 1, tookPart: 1, joined: 0, saved: 2 });
    expect(totals.daily.at(-2)).toEqual({ from: '2027-01-18', to: '2027-01-18', opened: 2, tookPart: 2, joined: 0, saved: 1 });
    expect(totals.daily.map((one) => one.opened)).toEqual([null, null, 1, 0, 0, 2, 1]);
    expect(totals.weekly).toHaveLength(12);
    expect(totals.weekly.at(-1)).toEqual({ from: '2027-01-13', to: '2027-01-19', opened: 3, tookPart: 2, joined: 1, saved: 3 });
    expect(totals.weekly.at(-2)).toEqual({ from: '2027-01-06', to: '2027-01-12', opened: null, tookPart: 1, joined: 0, saved: 1 });
    expect(totals.tookPart).toBe(2);
    expect(totals.returning).toBeNull(); // nobody's earlier openings are known
    await opened(often!, 9); await opened(back!, 8);
    await t.sql`DELETE FROM admin_analytics_snapshots`;
    expect((await read()).totals.returning).toBe(2);
  });

  it('counts the layers people have now, and leaves out a thought or a principle that is gone', async () => {
    const [deep, faded] = [await person(20), await person(20)];
    await saved(deep!, 5); await saved(faded!, 5); await signal(faded!); await person(20); // a signal still emerging is not one yet
    const thought = async (profileId: string, daysAgo: number, says: boolean) => {
      const [reading] = await t.sql`INSERT INTO top_of_minds (profile_id, status, created_at) VALUES (${profileId}, 'superseded', ${ago(daysAgo)}) RETURNING id`;
      if (says) await t.sql`INSERT INTO top_of_mind_entries (top_of_mind_id, type, body, sort_order) VALUES (${reading!.id}, 'pattern', 'Small things.', 0)`;
    };
    await thought(deep!, 4, false); await thought(deep!, 2, true);
    await thought(faded!, 4, true); await thought(faded!, 2, false);
    const { totals } = await read();
    expect(totals.layers).toEqual({ inspirations: 2, signals: 0, activeSignals: 0, topOfMind: 1, principles: 0, heldPrinciples: 0 });
  });

  it('tells their own saves from the ones a shared list gave them', async () => {
    const [much, little] = [await person(20), await person(20)];
    for (let at = 0; at < 4; at += 1) await saved(much!, 1);
    await saved(little!, 0); await saved(little!, 0); await saved(little!, 3, { via: 'list' }); await saved(little!, 9); await saved(little!, 1, { via: 'import' });
    const { totals } = await read();
    expect(totals.inspirations).toEqual({ total: 8, week: 7, yesterday: 2, ownWeek: 6, fromListsWeek: 1 });
    expect(totals.savers).toEqual({ people: 2, middle: 3 });
  });
});
