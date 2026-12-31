/** WHAT ONE PRESS AT A THOUGHT CHANGES, AND THAT THE SAME PRESS TAKES ALL OF IT BACK
 * (founder, 2026-12-29: "user should be able to react to these top of minds").
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): only the wake of the background worker, which
 * would call out of the process. Real rows in a disposable local database, two people in
 * it, through the routes a page calls. "Two devices" are two clients of one person, one
 * of which says what stands first on it. */
import { randomUUID } from 'node:crypto';
import { Hono } from 'hono';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import { createTestDatabase, type TestDatabase } from '../../test/helpers/index.js';
import { placeFor, type LineReactionKind } from '../../../web/src/lib/line-reactions.js';
import { createTopOfMindRoutes, getLiveTopOfMind, updateLiveEntry } from '../routes/top-of-mind.js';
import { createFeedbackForProfile } from '../routes/feedback.js';
import { eraseAccount } from './account-erasure.js';
import type { AuthEnv } from './middleware.js';
import { pastThoughts } from './past-thoughts.js';
import { loadPersonAnswers } from './person-answers.js';
import { saidNo } from './said-no.js';
import { TRY_ASKS } from '../../../web/src/lib/tried-today.js';
import { openingSubjectHash } from './chat-openings.js';
import { prepareConversationOpening, resolveConversationOpening } from './conversation-opening.js';
import { loadHunchInput, readCurrentHunch } from './hunches.js';

vi.mock('./queue.js', async original => ({ ...await original<typeof import('./queue.js')>(), wakeCommittedBackgroundJobs: vi.fn() }));

let t: TestDatabase;
beforeAll(async () => { t = await createTestDatabase(); });
afterAll(async () => { await t?.cleanup(); });

const OLD = '한 사람 목소리가 들릴 만큼 작은 자리를 찾고 있어요.', NEW = '저녁은 셋이 먹을 때 제일 길어요.', ALSO = '걸어서 갈 수 있는 곳만 자꾸 고르네요.';
const ago = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString();
const dayOf = (days: number) => ago(days).slice(0, 10);

/** One person: each reading's lines, oldest first; the last one stands. */
async function person(readings: string[][]) {
  const [account] = await t.sql`INSERT INTO accounts(email) VALUES (${`${randomUUID()}@example.test`}) RETURNING id`;
  const [profile] = await t.sql`INSERT INTO profiles(account_id,type,name) VALUES (${account!.id},'human','Someone') RETURNING id`;
  const lines: string[][] = [];
  const [signal] = await t.sql`INSERT INTO signals(profile_id,statement) VALUES (${profile!.id},'작은 방을 선호한다.') RETURNING id`;
  const [save] = await t.sql`INSERT INTO inspirations(profile_id,text,created_at) VALUES (${profile!.id},'Dinner for three.',${ago(40)}) RETURNING id`;
  await t.sql`INSERT INTO signal_evidence(profile_id,owner_profile_id,signal_id,inspiration_id) VALUES (${profile!.id},${profile!.id},${signal!.id},${save!.id})`;
  await t.sql`UPDATE inspiration_revisions SET updated_at=${ago(40)} WHERE profile_id=${profile!.id}`;
  for (const [index, bodies] of readings.entries()) {
    const live = index === readings.length - 1, written = ago((readings.length - index) / 100);
    const [reading] = await t.sql`INSERT INTO top_of_minds(profile_id,version,status,reason,created_at,replaced_at) VALUES (${profile!.id},${index + 1},${live ? 'live' : 'superseded'},'initial',${written},${live ? null : ago((readings.length - index - 1) / 100)}) RETURNING id`;
    lines.push([]);
    for (const [order, body] of bodies.entries()) {
      const [line] = await t.sql`INSERT INTO top_of_mind_entries(top_of_mind_id,type,body,sort_order,created_at,ground_save_ids) VALUES (${reading!.id},'pattern',${body},${order},${written},${JSON.stringify([save!.id])}::text::jsonb) RETURNING id`;
      await t.sql`INSERT INTO top_of_mind_entry_signals(entry_id,signal_id,owner_profile_id) VALUES (${line!.id},${signal!.id},${profile!.id})`;
      lines.at(-1)!.push(line!.id as string);
    }
  }
  const who = { accountId: account!.id as string, profileId: profile!.id as string, lines };
  return { ...who, ...client(who) };
}
function client(who: { accountId: string; profileId: string }, session: Record<string, unknown> = {}, type = 'human') {
  const app = new Hono<AuthEnv>();
  app.route('/', createTopOfMindRoutes({ getDatabase: () => t.db as never, authMiddleware: async (c, next) => {
    c.set('session', { sessionId: randomUUID(), account: { id: who.accountId, email: 'fixture@example.test' }, profile: { id: who.profileId, accountId: who.accountId, type, name: 'Someone', preferredLocale: 'ko-KR' }, ...session } as never);
    await next();
  } }));
  const send = (method: string, id: string, body: unknown, more = '') => app.request(`/entries/${id}/reaction${more}`, { method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  return { give: (id: string, line: string, kind: string, days?: string[], to?: string, late = '') => send('PUT', id, { kind, line, ...(days ? { days } : {}), ...(to ? { to } : {}) }, late), take: (id: string, line: string) => send('DELETE', id, { line }),
    stood: (id: string, day: string) => send('POST', id, { day }, '/day') };
}
/** What home is sent, on a device that says what stands first on it, or on one that has nothing standing. */
async function home(profileId: string, stands?: string) {
  const rows = (await getLiveTopOfMind(t.db as never, { profileId, ...(stands ? { stands } : {}) }))!.entries;
  return { says: rows.map(row => row.body), also: rows.flatMap(row => row.also ?? []), felt: Object.fromEntries([...rows.map(row => [row.body, row.reaction] as const), ...rows.flatMap(row => row.also ?? []).map(row => [row.text, row.reaction] as const)]
    .flatMap(([text, one]) => one ? [[text, one.kind]] : [])) as Record<string, LineReactionKind> };
}
const answers = (profileId: string) => t.sql`SELECT value FROM feedback WHERE profile_id=${profileId} ORDER BY created_at, id`;
const rows = (profileId: string) => t.sql`SELECT kind, days, feedback_id FROM line_reactions WHERE profile_id=${profileId}`;

describe('one press', () => {
  it('is kept as a name, one a line, changed by another and gone when taken back', async () => {
    const me = await person([[NEW]]), id = me.lines[0]![0]!;
    const given = await me.give(id, NEW, 'moved');
    expect(given.status).toBe(200);
    expect((await given.json() as { reaction: unknown }).reaction).toMatchObject({ kind: 'moved', days: [] });
    expect((await home(me.profileId)).felt).toEqual({ [NEW]: 'moved' });
    await me.give(id, NEW, 'try');
    expect(await rows(me.profileId)).toMatchObject([{ kind: 'try', days: [] }]);
    expect(await (await me.take(id, NEW)).json()).toEqual({ reaction: null });
    expect(await rows(me.profileId)).toHaveLength(0);
    expect((await me.take(id, NEW)).status, 'taking back what is gone').toBe(200);
  });
  it('is one on a line said again in a later reading, whichever of the two is pressed', async () => {
    const me = await person([[NEW], [NEW]]), [[first], [second]] = me.lines as [[string], [string]];
    await me.give(first, NEW, 'moved');
    expect((await home(me.profileId)).felt).toEqual({ [NEW]: 'moved' });
    await me.give(second, NEW, 'think');
    expect(await rows(me.profileId)).toMatchObject([{ kind: 'think' }]);
    await me.take(first, NEW);
    expect(await rows(me.profileId)).toHaveLength(0);
  });
  it('pressed on two devices at once leaves one, and one answer', async () => {
    const me = await person([[NEW]]), id = me.lines[0]![0]!, other = client(me);
    const both = await Promise.all([me.give(id, NEW, 'me'), other.give(id, NEW, 'me')]);
    expect(both.map(row => row.status)).toEqual([200, 200]);
    expect(await rows(me.profileId)).toHaveLength(1);
    expect(await answers(me.profileId)).toHaveLength(1);
  });
  it('is of the words they read: rewritten since, it is not given to the new ones', async () => {
    const me = await person([[NEW]]), id = me.lines[0]![0]!;
    await me.give(id, NEW, 'moved');
    await updateLiveEntry(t.db as never, { profileId: me.profileId, entryId: id, patch: { body: ALSO, lockedAt: new Date() } });
    expect((await home(me.profileId)).felt).toEqual({});
    expect((await me.give(id, NEW, 'me')).status).toBe(409);
    expect((await me.give(id, ALSO, 'me')).status).toBe(200);
    expect(await rows(me.profileId)).toMatchObject([{ kind: 'me' }]);
  });
});

describe('which sentence it answered (2026-12-30)', () => {
  it('is kept beside it and told again; one from before has none', async () => {
    const me = await person([[NEW, ALSO]]), [id, other] = me.lines[0] as [string, string];
    expect((await (await me.give(id, NEW, 'moved', undefined, 'idea')).json() as { reaction: unknown }).reaction).toMatchObject({ kind: 'moved', to: 'idea' });
    await me.give(other, ALSO, 'moved');
    const rows = (await getLiveTopOfMind(t.db as never, { profileId: me.profileId }))!.entries;
    expect(rows.map(row => row.reaction?.to)).toEqual(['idea', undefined]);
  });
  it('agreeing with an idea never reaches what is known of the person', async () => {
    const me = await person([[NEW]]), id = me.lines[0]![0]!;
    for (const to of ['idea', 'any', 'todo', 'memory']) expect((await me.give(id, NEW, 'me', undefined, to)).status, to).toBe(400);
    for (const to of ['idea', 'any']) {
      expect((await me.give(id, NEW, 'moved', undefined, to)).status).toBe(200);
      expect(await answers(me.profileId), 'filed as a yes').toHaveLength(0);
      const known = await loadPersonAnswers(t.db as never, me.profileId, new Date(Date.now() + 1_000));
      expect(JSON.stringify(known), 'read as "that is me"').not.toContain(NEW);
      await me.take(id, NEW);
    }
  });
  it('the name a writer gave goes with the line, and is gone once they rewrite it', async () => {
    const me = await person([[NEW]]), id = me.lines[0]![0]!, does = async () => (await getLiveTopOfMind(t.db as never, { profileId: me.profileId }))!.entries[0]!.does;
    await t.sql`UPDATE top_of_mind_entries SET does='idea', common='둘 다 늦게 끝났어요.' WHERE id=${id}`;
    expect(await does()).toBe('idea');
    await updateLiveEntry(t.db as never, { profileId: me.profileId, entryId: id, patch: { body: ALSO, lockedAt: new Date() } });
    expect(await does()).toBeUndefined();
    expect((await t.sql`SELECT does, common FROM top_of_mind_entries WHERE id=${id}`)[0]).toEqual({ does: null, common: null });
  });
});

describe('what each one does, and undoes', () => {
  it('😳 is the yes there is: it is read as one, and only that answer goes', async () => {
    const me = await person([[NEW]]), id = me.lines[0]![0]!;
    const yes = async () => (await loadPersonAnswers(t.db as never, me.profileId, new Date(Date.now() + 1_000))).affirmed.map(row => row.body);
    await me.give(id, NEW, 'me');
    expect(await yes()).toEqual([NEW]);
    expect((await t.sql`SELECT payload->>'reason' AS reason FROM background_jobs WHERE profile_id=${me.profileId} AND type='refresh_top_of_mind'`)[0]!.reason, 'a yes rewrites the line it was said to').toBe('signals_changed');
    await me.take(id, NEW);
    expect(await yes()).toEqual([]);
    expect(await answers(me.profileId)).toHaveLength(0);
  });
  it('one kept on a closed phone does not turn over what was answered elsewhere since, and is dated when it was pressed', async () => {
    const one = await person([[OLD, NEW]]), [old] = one.lines[0]!, hour = 3_600_000;
    const late = (kind: string, query: string) => one.give(old!, OLD, kind, undefined, undefined, query);
    await one.give(old!, OLD, 'no');
    expect(await (await late('moved', `?ago=${hour}`)).json()).toMatchObject({ reaction: { kind: 'no' } });
    expect((await rows(one.profileId)).map(row => row.kind)).toEqual(['no']); expect((await answers(one.profileId)).map(row => row.value)).toEqual(['not_true']);
    /* the press before it, on its way when it was pressed, is no answer given since */
    expect(await (await late('think', `?ago=${hour}&over=no`)).json()).toMatchObject({ reaction: { kind: 'think' } });
    const [kept] = await t.sql`SELECT created_at FROM line_reactions WHERE profile_id=${one.profileId}`;
    expect(Math.abs(Date.now() - hour - Date.parse(kept!.created_at as string))).toBeLessThan(60_000);
    await one.give(old!, OLD, 'me'); expect(await (await late('moved', '?ago=0')).json(), 'pressed after it').toMatchObject({ reaction: { kind: 'moved' } });
  });
  it('🙅 is the no there is: refused everywhere at once, and said again once it is taken back', async () => {
    const me = await person([[NEW, ALSO]]), id = me.lines[0]![0]!;
    await me.give(id, NEW, 'no');
    expect((await home(me.profileId)).says, 'the other device').toEqual([ALSO]);
    expect((await home(me.profileId, id)).says, 'the device it stood first on').toEqual([ALSO]);
    expect((await saidNo(t.db as never, me.profileId)).map(row => row.words)).toEqual([NEW]);
    await me.take(id, NEW);
    expect((await home(me.profileId)).says).toEqual([NEW, ALSO]);
    expect(await saidNo(t.db as never, me.profileId)).toEqual([]);
  });
  it('🙅 taken back after another reading was written: the line can be said again on both', async () => {
    const me = await person([[OLD], [NEW]]), id = me.lines[0]![0]!;
    await me.give(id, OLD, 'no');
    expect((await home(me.profileId, id)).also.map(row => row.text)).toEqual([]);
    await me.take(id, OLD);
    expect((await home(me.profileId, id)).also.map(row => row.text)).toEqual([OLD]);
    expect((await home(me.profileId)).also.map(row => row.text)).toEqual([OLD]);
  });
  it('a no changed for a heart is no longer a no', async () => {
    const me = await person([[NEW, ALSO]]), id = me.lines[0]![0]!;
    await me.give(id, NEW, 'no'); await me.give(id, NEW, 'moved');
    expect((await home(me.profileId)).says).toEqual([NEW, ALSO]);
    expect(await answers(me.profileId)).toHaveLength(0);
  });
  it('what they said of the line before the press stands when the press is taken back', async () => {
    const me = await person([[NEW]]), id = me.lines[0]![0]!;
    await createFeedbackForProfile(t.db as never, { profileId: me.profileId, targetType: 'top_of_mind_entry', targetId: id, value: 'true' });
    await me.give(id, NEW, 'no'); await me.take(id, NEW);
    expect(await answers(me.profileId)).toMatchObject([{ value: 'true' }]);
  });
  it('💓 stands on every device though a newer reading does not hold it, for six days counted once each', async () => {
    const me = await person([[OLD], [NEW]]), id = me.lines[0]![0]!, other = client(me);
    await me.give(id, OLD, 'moved', [dayOf(1)]);
    const there = await home(me.profileId);
    expect(there.also[0], 'a device where it never stood').toMatchObject({ entryId: id, text: OLD, reaction: { kind: 'moved', days: [dayOf(1)] } });
    await me.stood(id, dayOf(0)); await other.stood(id, dayOf(0));
    expect((await rows(me.profileId))[0]!.days).toEqual([dayOf(1), dayOf(0)]);
    const full = Array.from({ length: 6 }, (_, at) => dayOf(at + 4));
    await t.sql`UPDATE line_reactions SET days=${full} WHERE profile_id=${me.profileId}`;
    const kept = (await home(me.profileId)).also.find(row => row.text === OLD);
    expect(placeFor(kept?.reaction, dayOf(0))).toBeNull();
    await me.take(id, OLD);
    expect((await home(me.profileId)).felt).toEqual({});
  });
  it('🤔 gives its place, comes back once after a week, and asks nothing of a writer', async () => {
    const me = await person([[OLD], [NEW]]), id = me.lines[0]![0]!;
    await me.give(id, OLD, 'think');
    const reaction = async () => (await home(me.profileId)).also.find(row => row.text === OLD)?.reaction;
    expect(placeFor(await reaction(), dayOf(0))).toBe('rests');
    expect(await answers(me.profileId)).toHaveLength(0);
    expect(await t.sql`SELECT 1 FROM background_jobs WHERE profile_id=${me.profileId}`).toHaveLength(0);
    await t.sql`UPDATE line_reactions SET created_at=${ago(8)} WHERE profile_id=${me.profileId}`;
    expect(placeFor(await reaction(), dayOf(0))).toBe('back');
    await me.stood(id, dayOf(1));
    expect(placeFor(await reaction(), dayOf(0)), 'once').toBeNull();
    await me.take(id, OLD);
    expect(placeFor(await reaction(), dayOf(0))).toBeNull();
  });
  it('stands beside its thought on the page of past thoughts, and a refused one is not there', async () => {
    const me = await person([[OLD], [NEW], [ALSO]]), [[old], [next]] = me.lines as [[string], [string]];
    await me.give(old, OLD, 'try');
    expect((await pastThoughts(t.db as never, me.profileId)).thoughts.map(row => [row.text, row.reaction])).toEqual([[ALSO, undefined], [NEW, undefined], [OLD, 'try']]);
    await me.give(next, NEW, 'no');
    expect((await pastThoughts(t.db as never, me.profileId)).thoughts.map(row => row.text)).toEqual([ALSO, OLD]);
    await me.take(old, OLD); await me.take(next, NEW);
    expect((await pastThoughts(t.db as never, me.profileId)).thoughts.map(row => row.reaction)).toEqual([undefined, undefined, undefined]);
  });
});

describe('a guess and a pattern are thoughts too (2026-12-30)', () => {
  const GUESS = '작은 자리일수록 오래 머무르네요.', SIGNAL = '작은 방을 선호한다.';
  /** Nothing read yet, two inspirations and a guess over them. */
  async function early(guesses = [GUESS]) {
    const me = await person([]), saves: string[] = [];
    for (const text of ['작은 상 하나.', '셋이 앉는 저녁.']) saves.push((await t.sql`INSERT INTO inspirations(profile_id,text) VALUES (${me.profileId},${text}) RETURNING id`)[0]!.id as string);
    const [signal] = await t.sql`SELECT id FROM signals WHERE profile_id=${me.profileId}`;
    await t.sql`INSERT INTO signal_evidence(profile_id,owner_profile_id,signal_id,inspiration_id) VALUES (${me.profileId},${me.profileId},${signal!.id},${saves[0]!})`;
    const ids: string[] = [];
    for (const [at, body] of guesses.entries()) ids.push((await t.sql`INSERT INTO hunches(profile_id,body,inspiration_ids,status,created_at) VALUES (${me.profileId},${body},${saves}::uuid[],${at === guesses.length - 1 ? 'pending' : 'replaced'},${ago(guesses.length - at)}) RETURNING id`)[0]!.id as string);
    return { ...me, saves, ids, signal: signal!.id as string, now: () => readCurrentHunch(t.db as never, me.profileId) };
  }
  it('💓 on a guess stays over a newer guess, and into the first reading, on every phone', async () => {
    const me = await early([GUESS, OLD]);
    expect((await me.now())!.body).toBe(OLD);
    expect((await me.give(me.ids[0]!, GUESS, 'moved')).status).toBe(200);
    expect(await me.now()).toMatchObject({ id: me.ids[0], body: GUESS, reaction: { kind: 'moved' } });
    const [reading] = await t.sql`INSERT INTO top_of_minds(profile_id,version,status,reason) VALUES (${me.profileId},1,'live','initial') RETURNING id`;
    const [line] = await t.sql`INSERT INTO top_of_mind_entries(top_of_mind_id,type,body,sort_order) VALUES (${reading!.id},'pattern',${NEW},0) RETURNING id`;
    await t.sql`INSERT INTO top_of_mind_entry_signals(entry_id,signal_id,owner_profile_id) VALUES (${line!.id},${me.signal},${me.profileId})`;
    expect(await me.now()).toBeNull();
    expect((await home(me.profileId)).also[0]).toMatchObject({ guessId: me.ids[0], text: GUESS, saveIds: me.saves, reaction: { kind: 'moved' } });
    expect(await (await me.stood(me.ids[0]!, dayOf(0))).json()).toEqual({ kept: true });
    await me.take(me.ids[0]!, GUESS);
    expect((await home(me.profileId)).also.map(row => row.text)).not.toContain(GUESS);
  });
  it('🔥 on a guess holds its place for a day over a newer one, or what they chose would go with it', async () => {
    const me = await early([GUESS, OLD]);
    await me.give(me.ids[0]!, GUESS, 'try');
    expect(await me.now()).toMatchObject({ id: me.ids[0], reaction: { kind: 'try' } });
    await t.sql`UPDATE line_reactions SET created_at = created_at - make_interval(hours => 25) WHERE profile_id=${me.profileId}`;
    expect((await me.now())!.body).toBe(OLD);
  });
  it('🙅 on a guess: not said, not written again, another is asked for; taken back, said', async () => {
    const me = await early(), on = (await t.sql`SELECT inspiration_ids AS ids FROM hunches WHERE id=${me.ids[0]!}`)[0]!.ids as string[];
    const opens = () => prepareConversationOpening(t.db as never, me.profileId, { locale: 'ko-KR', text: GUESS, source: { kind: 'inspiration', id: on[0]!, hunch: me.ids[0]! } } as never);
    expect(await opens()).not.toBeNull();
    await me.give(me.ids[0]!, GUESS, 'no');
    expect(await me.now()).toBeNull(); expect(await opens(), 'a new chat opened on what they had just said no to').toBeNull();
    expect((await saidNo(t.db as never, me.profileId)).map(row => row.words)).toEqual([GUESS]);
    expect(await t.sql`SELECT 1 FROM background_jobs WHERE profile_id=${me.profileId} AND type::text LIKE '%hunch%'`).toHaveLength(1);
    await me.take(me.ids[0]!, GUESS);
    expect((await me.now())!.body).toBe(GUESS); expect(await opens()).not.toBeNull();
    expect(await saidNo(t.db as never, me.profileId)).toEqual([]);
  });
  it('😳 on a guess is a yes to the pattern under it, and only that yes goes', async () => {
    const me = await early();
    await me.give(me.ids[0]!, GUESS, 'me');
    expect(await t.sql`SELECT target_type, target_id, value FROM feedback WHERE profile_id=${me.profileId}`).toMatchObject([{ target_type: 'signal', target_id: me.signal, value: 'true' }]);
    expect((await me.now())!.reaction).toMatchObject({ kind: 'me' });
    expect((await loadHunchInput(t.db as never, me.profileId))!.kin).toContainEqual({ statement: GUESS, saveIds: expect.arrayContaining(me.saves) });
    await me.take(me.ids[0]!, GUESS);
    expect(await answers(me.profileId)).toHaveLength(0);
  });
  it('a signal takes the yes and the no it always took, and 💓 keeps it on a phone where it never stood', async () => {
    const me = await person([[NEW]]), [signal] = await t.sql`SELECT id FROM signals WHERE profile_id=${me.profileId}`, id = signal!.id as string;
    expect((await me.give(id, SIGNAL, 'moved')).status).toBe(200);
    expect(await rows(me.profileId)).toMatchObject([{ kind: 'moved' }]);
    /* 🔥 on it leads somewhere: a chat opens on its own words, and still does once more is under it. */
    const save = (await t.sql`SELECT inspiration_id AS id FROM signal_evidence WHERE signal_id=${id}`)[0]!.id as string;
    const binding = await prepareConversationOpening(t.db as never, me.profileId, { locale: 'ko-KR', text: SIGNAL, source: { kind: 'inspiration', id: save, hunch: id } } as never);
    expect(await resolveConversationOpening(t.db as never, me.profileId, binding)).toMatchObject({ available: true, ask: SIGNAL });
    const [more] = await t.sql`INSERT INTO inspirations(profile_id,text) VALUES (${me.profileId},'작은 방이 좋다.') RETURNING id`;
    await t.sql`INSERT INTO signal_evidence(profile_id,owner_profile_id,signal_id,inspiration_id) VALUES (${me.profileId},${me.profileId},${id},${more!.id})`;
    expect(await resolveConversationOpening(t.db as never, me.profileId, binding)).toMatchObject({ available: true, ask: SIGNAL });
    await me.give(id, SIGNAL, 'no');
    expect(await t.sql`SELECT target_type, value FROM feedback WHERE profile_id=${me.profileId}`).toMatchObject([{ target_type: 'signal', value: 'not_true' }]);
    expect((await saidNo(t.db as never, me.profileId)).map(row => row.words)).toEqual([SIGNAL]);
    await me.take(id, SIGNAL);
    expect(await answers(me.profileId)).toHaveLength(0);
  });
  it('nobody else’s, and one they put right is no guess any more', async () => {
    const me = await early(), other = await early(['다른 사람의 추측이에요.']);
    expect((await other.give(me.ids[0]!, GUESS, 'me')).status).toBe(404);
    expect((await other.give(me.signal, SIGNAL, 'me')).status).toBe(404);
    await t.sql`UPDATE hunches SET status='declined', correction='넓은 자리도 좋아요' WHERE id=${me.ids[0]!}`;
    expect((await me.give(me.ids[0]!, GUESS, 'me')).status).toBe(404);
    await expect(t.sql`INSERT INTO line_reactions(profile_id,hunch_id,body_revision,kind) VALUES (${other.profileId},${me.ids[0]!},1,'me')`).rejects.toThrow(/line_reactions_hunch_fk/);
    await expect(t.sql`INSERT INTO line_reactions(profile_id,hunch_id,signal_id,body_revision,kind) VALUES (${me.profileId},${me.ids[0]!},${me.signal},1,'me')`).rejects.toThrow(/line_reactions_of_one_check/);
  });
});

describe('🔥 and the talk it began (2026-12-30)', () => {
  const talk = async (profileId: string, body: string, said: string[], begun = new Date().toISOString()) => {
    const id = randomUUID();
    await t.sql`INSERT INTO conversations(id,profile_id,subject_hash,created_at,revision) VALUES (${id},${profileId},${openingSubjectHash('top_of_mind_entry', '', body)},${begun},${said.length})`;
    for (const [at, content] of said.entries()) await t.sql`INSERT INTO conversation_messages(id,profile_id,conversation_id,position,role,content) VALUES (${randomUUID()},${profileId},${id},${at + 1},'user',${content})`;
    return id;
  };
  const tried = async (profileId: string) => (await getLiveTopOfMind(t.db as never, { profileId }))!.entries[0]!.reaction?.tried;
  it('is told with the reaction, in the words they chose it in; another chat on the line is not it', async () => {
    const me = await person([[NEW]]), id = me.lines[0]![0]!;
    await talk(me.profileId, NEW, [TRY_ASKS[0]!, '어제 고른 것'], ago(1));
    await me.give(id, NEW, 'try');
    expect(await tried(me.profileId), 'of an earlier press').toBeUndefined();
    await talk(me.profileId, NEW, ['이건 왜 그럴까']);
    expect(await tried(me.profileId)).toBeUndefined();
    const chosen = await talk(me.profileId, NEW, [TRY_ASKS[0]!, '좋아', '화분에 물 주기']);
    expect(await tried(me.profileId)).toEqual({ id: chosen, said: '화분에 물 주기' });
    await t.sql`UPDATE conversations SET deleted_at=now() WHERE id=${chosen}`;
    expect(await tried(me.profileId)).toBeUndefined();
  });
});

describe('whose it is', () => {
  it('is theirs alone: no other person, no agent, no key and no guest', async () => {
    const me = await person([[NEW]]), id = me.lines[0]![0]!, other = await person([[ALSO]]);
    expect((await other.give(id, NEW, 'no')).status).toBe(404);
    expect((await other.take(id, NEW)).status).toBe(404);
    expect(await (await other.stood(id, dayOf(0))).json()).toEqual({ kept: false });
    for (const door of [client(me, { keyScoped: true }), client(me, { guest: true }), client(me, {}, 'agent')]) expect((await door.give(id, NEW, 'me')).status).toBe(404);
    expect(await rows(me.profileId)).toHaveLength(0);
    await expect(t.sql`INSERT INTO line_reactions(profile_id,top_of_mind_id,entry_id,body_revision,kind) SELECT ${other.profileId}, top_of_mind_id, id, 1, 'me' FROM top_of_mind_entries WHERE id=${id}`, 'the database').rejects.toThrow(/line_reactions_reading_fk/);
  });
  it('refuses what is not one of the five, and a day that is not theirs', async () => {
    const me = await person([[NEW]]), id = me.lines[0]![0]!;
    for (const kind of ['💓', 'love', '']) expect((await me.give(id, NEW, kind)).status).toBe(400);
    expect((await me.stood(id, dayOf(9))).status).toBe(400);
  });
  it('is limited by account, and taking back is a press too; one refused changes nothing', async () => {
    const me = await person([[NEW]]), id = me.lines[0]![0]!;
    await me.give(id, NEW, 'moved');
    await t.sql`UPDATE account_reaction_limits SET minute_count=30 WHERE account_id=${me.accountId}`;
    const refused = await me.take(id, NEW);
    expect(refused.status).toBe(429);
    expect(Number(refused.headers.get('retry-after'))).toBeGreaterThan(0);
    expect(await rows(me.profileId)).toMatchObject([{ kind: 'moved' }]);
    expect(await t.sql`SELECT 1 FROM account_chat_limits WHERE account_id=${me.accountId}`, 'it used up a chat').toHaveLength(0);
  });
  it('is not shown over an answer they gave the line since', async () => {
    const me = await person([[NEW]]), id = me.lines[0]![0]!;
    await me.give(id, NEW, 'no');
    await createFeedbackForProfile(t.db as never, { profileId: me.profileId, targetType: 'top_of_mind_entry', targetId: id, value: 'true' });
    expect(await home(me.profileId)).toMatchObject({ says: [NEW], felt: {} });
  });
  it('goes with the person', async () => {
    const me = await person([[NEW]]);
    await me.give(me.lines[0]![0]!, NEW, 'me');
    await eraseAccount(me.accountId, { db: t.db as never, deleteAttachmentObjects: async () => undefined });
    expect(await rows(me.profileId)).toHaveLength(0);
    expect(await t.sql`SELECT 1 FROM account_reaction_limits WHERE account_id=${me.accountId}`).toHaveLength(0);
  });
});
