/** WHAT IS SAID FIRST WHEN EVERY LINE ASKS AND NO PATTERN CAN BE SAID (founder,
 * 2026-12-29: "the first one should always say top of mind and then show the top of
 * mind"): the newest line of an earlier reading that still holds, then a principle
 * they said yes to, then nothing.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): nothing. Real rows in a disposable local
 * database, two accounts in it, read through the `getLiveTopOfMind` the route serves
 * and answered through the feedback write it uses. */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestDatabase, type TestDatabase } from '../../test/helpers/index.js';
import { createFeedbackForProfile } from '../routes/feedback.js';
import { getLiveTopOfMind, getTopOfMindVersion } from '../routes/top-of-mind.js';

let t: TestDatabase;
beforeAll(async () => { t = await createTestDatabase(); });
afterAll(async () => { await t?.cleanup(); });

const ASK = '네 명 앞에서 먼저 불러 보면 어때요?', OLD = '한 사람 목소리가 들릴 만큼 작은 자리를 찾고 있어요.', NEWER = '저녁은 셋이 먹을 때 제일 길어요.', NOTE = '작은 방을 선호한다.';
const at = (daysAgo: number) => new Date(Date.now() - daysAgo * 86_400_000).toISOString();
interface Past { lines: string[]; /** Days since it was written, and since another took its place. */ written?: number; replaced?: number }
let made = 0, ranks = 0;
/** One person whose reading today only asks, over a pattern nobody would say aloud, with these readings before it, oldest first. */
async function person(past: Past[], today: string[] = [ASK]) {
  const [account] = await t.sql`INSERT INTO accounts(email) VALUES (${`earlier-${made += 1}@example.test`}) RETURNING id`;
  const [profile] = await t.sql`INSERT INTO profiles(account_id,type,name) VALUES (${account.id},'human','Someone') RETURNING id`;
  const [signal] = await t.sql`INSERT INTO signals(profile_id,statement) VALUES (${profile.id},${NOTE}) RETURNING id`;
  const saves: string[] = [];
  for (const [index, text] of ['Small choir.', 'Dinner for three.'].entries()) {
    const [save] = await t.sql`INSERT INTO inspirations(profile_id,text,created_at) VALUES (${profile.id},${text},${at(60 + index * 9)}) RETURNING id`;
    await t.sql`INSERT INTO signal_evidence(profile_id,owner_profile_id,signal_id,inspiration_id) VALUES (${profile.id},${profile.id},${signal.id},${save.id})`;
    saves.push(save.id as string);
  }
  await t.sql`UPDATE inspiration_revisions SET updated_at=${at(60)} WHERE profile_id=${profile.id}`;
  /* What today's line rests on is its own, so a save lost under an earlier line takes nothing from today's. */
  const [signalNow] = await t.sql`INSERT INTO signals(profile_id,statement) VALUES (${profile.id},'늦은 저녁을 선호한다.') RETURNING id`;
  const [saveNow] = await t.sql`INSERT INTO inspirations(profile_id,text,created_at) VALUES (${profile.id},'Late again.',${at(1)}) RETURNING id`;
  await t.sql`INSERT INTO signal_evidence(profile_id,owner_profile_id,signal_id,inspiration_id) VALUES (${profile.id},${profile.id},${signalNow.id},${saveNow.id})`;
  const lines: Record<string, string> = {}, readings: string[] = [];
  for (const [index, one] of [...past, { lines: today, written: 0 } as Past].entries()) {
    const live = index === past.length, written = at(one.written ?? 0.2);
    const [reading] = await t.sql`INSERT INTO top_of_minds(profile_id,version,status,reason,created_at,replaced_at) VALUES (${profile.id},${index + 1},${live ? 'live' : 'superseded'},'initial',${written},${live ? null : at(one.replaced ?? 0.1)}) RETURNING id`;
    readings.push(reading.id as string);
    for (const [order, body] of one.lines.entries()) {
      const [line] = await t.sql`INSERT INTO top_of_mind_entries(top_of_mind_id,type,body,sort_order,created_at,ground_save_ids) VALUES (${reading.id},'pattern',${body},${order},${written},${JSON.stringify(live ? [saveNow.id] : saves)}::text::jsonb) RETURNING id`;
      await t.sql`INSERT INTO top_of_mind_entry_signals(entry_id,signal_id,owner_profile_id) VALUES (${line.id},${live ? signalNow.id : signal.id},${profile.id})`;
      lines[body] = line.id as string;
    }
  }
  return { profileId: profile.id as string, signalId: signalNow.id as string, saves, lines, readings };
}
const first = async (profileId: string) => (await getLiveTopOfMind(t.db as never, { profileId }))!.entries[0]!.states ?? null;
const says = async (profileId: string) => (await first(profileId))?.text ?? null;
const principle = (profileId: string, statement: string, more: { origin?: string; held?: string | null; created?: string; state?: string; } = {}) =>
  t.sql`INSERT INTO principles(profile_id,statement,type,origin,rank,state,held_since,created_at) VALUES (${profileId},${statement},'maxim',${more.origin ?? 'declared'},${ranks += 1},${more.state ?? 'held'},${more.held ?? null},${more.created ?? '2026-12-27T00:00:00Z'}) RETURNING id`;

describe('the newest line of an earlier reading', () => {
  it('is sent with the first line that asks, named as the line it is, on the saves it was written from', async () => {
    const who = await person([{ lines: [OLD] }, { lines: [NEWER, '누구랑 먹고 싶어요?'] }], [ASK, '무엇을 부르고 싶어요?']);
    const said = await first(who.profileId);
    expect(said).toMatchObject({ entryId: who.lines[NEWER], text: NEWER });
    expect(said).not.toHaveProperty('signalId');
    expect(said!.groundSaves.map(save => save.inspirationId)).toEqual(who.saves);
    expect((await getLiveTopOfMind(t.db as never, { profileId: who.profileId }))!.entries[1]!.states, 'it is said for two of them').toBeNull();
    expect((await getTopOfMindVersion(t.db as never, { profileId: who.profileId, artifactId: who.readings[2]! }))!.entries[0]!.states, 'a page of history says what it did not').toBeNull();
  });
  it('is not looked for when the reading states, or a pattern of it can be said', async () => {
    const states = await person([{ lines: [OLD] }], [ASK, NEWER]);
    expect(await says(states.profileId)).toBeNull();
    const under = await person([{ lines: [OLD] }]);
    await t.sql`UPDATE signals SET statement='사람이 적은 방이 제일 편해요.' WHERE id=${under.signalId}`;
    await t.sql`UPDATE signal_evidence SET statement_revision=(SELECT statement_revision FROM signals WHERE id=${under.signalId}) WHERE signal_id=${under.signalId}`;
    await t.sql`UPDATE top_of_mind_entry_signals SET statement_revision=(SELECT statement_revision FROM signals WHERE id=${under.signalId}) WHERE signal_id=${under.signalId}`;
    expect(await first(under.profileId)).toMatchObject({ signalId: under.signalId });
    /* nor when only the second question rests on one: that is what home says, and nothing older before it */
    const second = '무엇을 부르고 싶어요?', two = await person([{ lines: [OLD] }], [ASK, second]);
    const [aloud] = await t.sql`INSERT INTO signals(profile_id,statement) VALUES (${two.profileId},'사람이 적은 방이 제일 편해요.') RETURNING id`;
    await t.sql`INSERT INTO signal_evidence(profile_id,owner_profile_id,signal_id,inspiration_id) VALUES (${two.profileId},${two.profileId},${aloud!.id},${two.saves[0]!})`;
    await t.sql`INSERT INTO top_of_mind_entry_signals(entry_id,signal_id,owner_profile_id) VALUES (${two.lines[second]!},${aloud!.id},${two.profileId})`;
    expect((await getLiveTopOfMind(t.db as never, { profileId: two.profileId }))!.entries.map(row => row.states?.signalId ?? row.states)).toEqual([null, aloud!.id]);
  });
  it('never says one that asks, is in another language, or repeats a line in front of them', async () => {
    expect(await says((await person([{ lines: ['누구랑 먹고 싶어요?', 'You are after small rooms.', '작은 방에서 rehearsal 하는 게 편해요.'] }])).profileId)).toBeNull();
    const both = await person([{ lines: [OLD] }], [ASK, OLD]);
    await t.sql`UPDATE top_of_mind_entries SET dismissed_at=now() WHERE id=${both.lines[OLD]}`;
    expect(await says(both.profileId), 'a line they took away came back').toBeNull();
  });
  it('never says one they answered no or "not quite", in whichever reading, and says it again after a yes', async () => {
    for (const value of ['not_true', 'partly'] as const) {
      const who = await person([{ lines: [OLD] }, { lines: [OLD] }]);
      expect(await says(who.profileId)).toBe(OLD);
      expect(await createFeedbackForProfile(t.db as never, { profileId: who.profileId, targetType: 'top_of_mind_entry', targetId: (await first(who.profileId))!.entryId!, value }), '"Not quite" on it was refused').not.toBeNull();
      expect(await says(who.profileId), value).toBeNull();
      await t.sql`INSERT INTO feedback(profile_id,target_type,target_id,value,created_at) VALUES (${who.profileId},'top_of_mind_entry',${who.lines[OLD]!},'true',now()+interval '1 minute')`;
      expect(await says(who.profileId)).toBe(OLD);
    }
    const gone = await person([{ lines: [OLD] }]);
    await t.sql`UPDATE top_of_mind_entries SET dismissed_at=now() WHERE id=${gone.lines[OLD]!}`;
    expect(await says(gone.profileId)).toBeNull();
  });
  it('never says one whose save is deleted, left out of memory or edited since', async () => {
    const change = [(id: string) => t.sql`DELETE FROM inspirations WHERE id=${id}`, (id: string) => t.sql`UPDATE inspirations SET memory_excluded_at=now() WHERE id=${id}`,
      /* read again for its new words, as the support pass does: it stands, and the line was still written from the old ones */
      async (id: string) => { await t.sql`UPDATE inspirations SET text='Something else entirely.' WHERE id=${id}`;
        await t.sql`UPDATE signal_evidence e SET material_revision=r.personal_revision FROM inspiration_revisions r WHERE e.inspiration_id=${id} AND r.inspiration_id=e.inspiration_id`; }];
    for (const [index, act] of change.entries()) {
      const who = await person([{ lines: [OLD] }]);
      expect(await says(who.profileId)).toBe(OLD);
      await act(who.saves[1]!);
      expect(await says(who.profileId), String(index)).toBeNull();
    }
  });
  it('never says one written under the old rule', async () => {
    const who = await person([{ lines: [OLD], written: 12, replaced: 2 }, { lines: [OLD] }]);
    await t.sql`UPDATE top_of_minds SET created_at='2026-12-20T00:00:00Z' WHERE id=${who.readings[0]!}`;
    expect(await says(who.profileId)).toBeNull();
  });
  it('is no older than a month since it was last said, however long it stood', async () => {
    /* A yes keeps a line of any date from the old rule, so what is left is its age. */
    const yes = (who: Awaited<ReturnType<typeof person>>) => t.sql`INSERT INTO feedback(profile_id,target_type,target_id,value) VALUES (${who.profileId},'top_of_mind_entry',${who.lines[OLD]!},'true')`;
    const stood = await person([{ lines: [OLD], written: 50, replaced: 29 }]); await yes(stood);
    expect(await says(stood.profileId)).toBe(OLD);
    const long = await person([{ lines: [OLD], written: 50, replaced: 31 }]); await yes(long);
    expect(await says(long.profileId)).toBeNull();
  });
  it('is only ever their own, whatever another account holds or has filed', async () => {
    const mine = await person([]), theirs = await person([{ lines: [NEWER] }]);
    await principle(theirs.profileId, '밥은 같이 먹어요.');
    expect(await says(mine.profileId)).toBeNull();
    /* a line of their reading filed on my pattern by mistake is still theirs */
    const [stray] = await t.sql`INSERT INTO top_of_mind_entries(top_of_mind_id,type,body,sort_order) VALUES (${theirs.readings[0]!},'pattern','작은 잔치는 늦게 끝나요.',5) RETURNING id`;
    await t.sql`INSERT INTO top_of_mind_entry_signals(entry_id,signal_id,owner_profile_id) VALUES (${stray!.id},${mine.signalId},${mine.profileId})`;
    expect(await says(mine.profileId)).toBeNull();
    /* their verdict on my words, and their save under my pattern, change nothing of mine and show nothing of theirs */
    const own = await person([{ lines: [OLD] }]);
    await t.sql`INSERT INTO feedback(profile_id,target_type,target_id,value) VALUES (${theirs.profileId},'top_of_mind_entry',${own.lines[OLD]!},'not_true')`;
    expect(await says(own.profileId)).toBe(OLD);
    expect(await says(theirs.profileId)).toBe(NEWER);
    expect(JSON.stringify(await getLiveTopOfMind(t.db as never, { profileId: mine.profileId }))).not.toContain(theirs.saves[0]);
  });
});

describe('a principle they said yes to', () => {
  it('comes after an earlier line, and before nothing at all', async () => {
    const who = await person([{ lines: [OLD] }]);
    const [held] = await principle(who.profileId, '밥은 같이 먹어요.');
    expect(await says(who.profileId)).toBe(OLD);
    await t.sql`UPDATE top_of_mind_entries SET dismissed_at=now() WHERE id=${who.lines[OLD]!}`;
    expect(await first(who.profileId)).toEqual({ principleId: held!.id, text: '밥은 같이 먹어요.', groundSaves: [] });
  });
  it('is never one that is only proposed, in doubt, from before WAKA asked, or in another language', async () => {
    const who = await person([]);
    await principle(who.profileId, '작은 자리가 좋아요.', { origin: 'minted' });
    await principle(who.profileId, '늦게까지 남아요.', { state: 'contested' });
    await principle(who.profileId, '노래는 넷이 불러요.', { origin: 'minted', created: '2026-11-01T00:00:00Z', held: '2026-11-01T00:00:00Z' });
    await principle(who.profileId, 'Eat together.');
    expect(await says(who.profileId)).toBeNull();
    /* one WAKA wrote, well supported: from before it asked it was never answered; answered, it is theirs */
    const [minted] = await principle(who.profileId, '작은 식탁이 좋아요.', { origin: 'minted', created: '2026-11-01T00:00:00Z', held: '2026-11-01T00:00:00Z' });
    for (const [index, statement] of ['작은 상을 고른다.', '셋이 먹는다.', '늦게 헤어진다.'].entries()) {
      const [signal] = await t.sql`INSERT INTO signals(profile_id,statement) VALUES (${who.profileId},${statement}) RETURNING id`;
      for (const time of [0, 1, 2]) {
        const [save] = await t.sql`INSERT INTO inspirations(profile_id,text,created_at) VALUES (${who.profileId},${`Table ${index}, evening ${time}.`},${at(20 + index * 5 + time * 20)}) RETURNING id`;
        await t.sql`INSERT INTO signal_evidence(profile_id,owner_profile_id,signal_id,inspiration_id) VALUES (${who.profileId},${who.profileId},${signal!.id},${save!.id})`;
      }
      await t.sql`UPDATE signals SET status='active' WHERE id=${signal!.id}`;
      await t.sql`INSERT INTO principle_signals(principle_id,signal_id,profile_id) VALUES (${minted!.id},${signal!.id},${who.profileId})`;
    }
    expect(await says(who.profileId)).toBeNull();
    await t.sql`UPDATE principles SET created_at='2026-12-27T00:00:00Z', held_since=now() WHERE id=${minted!.id}`;
    expect(await says(who.profileId)).toBe('작은 식탁이 좋아요.');
  });
});

describe('what else can be said first on a later day', () => {
  const also = async (profileId: string) => (await getLiveTopOfMind(t.db as never, { profileId }))!.entries.map(row => row.also?.map(one => one.text) ?? null);
  const HELD = '밥은 같이 먹어요.', THIRD = '산책은 비 온 뒤에 가는 걸 좋아해요.';
  it('is offered beside a reading that states, newest first, each with its own saves, no two the same thing', async () => {
    const who = await person([{ lines: [THIRD] }, { lines: [OLD, '한 사람 목소리가 들릴 만큼 작은 자리를 찾고 있어요!'] }], [NEWER, ASK]);
    await principle(who.profileId, HELD); await principle(who.profileId, '늦게까지 남아요.', { state: 'contested' });
    expect(await also(who.profileId)).toEqual([[OLD, THIRD, HELD], null]);
    const [first] = (await getLiveTopOfMind(t.db as never, { profileId: who.profileId }))!.entries;
    expect(first!.also![0]).toMatchObject({ entryId: who.lines[OLD] }); expect(first!.also![0]!.groundSaves.map(save => save.inspirationId)).toEqual(who.saves);
    expect((await getTopOfMindVersion(t.db as never, { profileId: who.profileId, artifactId: who.readings[2]! }))!.entries[0], 'a page of history offers it').not.toHaveProperty('also');
  });
  it('is only theirs, never one that no longer holds, and nothing beside one they pinned', async () => {
    const who = await person([{ lines: [OLD] }], [NEWER]), other = await person([{ lines: [THIRD] }], [NEWER]);
    await principle(other.profileId, HELD);
    expect(await also(who.profileId)).toEqual([[OLD]]); expect(await also(other.profileId)).toEqual([[THIRD, HELD]]);
    await t.sql`UPDATE top_of_mind_entries SET pinned_at=now() WHERE id=${other.lines[NEWER]!}`;
    expect(await also(other.profileId)).toEqual([null]);
    await t.sql`DELETE FROM inspirations WHERE id=${who.saves[1]!}`;
    expect(await also(who.profileId)).toEqual([null]);
  });
});
