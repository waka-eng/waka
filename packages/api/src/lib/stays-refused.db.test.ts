/** WHAT THEY SAID NO OR "NOT QUITE" TO DOES NOT COME BACK AS A LINE (founder's
 * boundary; 2026-12-29). Every path that writes or says one, after each kind of answer.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): the model's `writeHunch`, `reactToSave` and
 * `distillPrinciples` (answers written by hand, so what comes back is known to be the
 * refused sentence; each is counted, because a refusal may never buy another call).
 * The answers are given through the routes' own writers, and every row, gate and read
 * is the real one on a disposable database with a second account in it. */
import { randomUUID } from 'node:crypto';
import { Hono, type MiddlewareHandler } from 'hono';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createTestDatabase, type TestDatabase } from '../../test/helpers/index.js';
import { acceptPrincipleGroundingForFixture } from '../../test/helpers/principle-grounding.js';
import { createFeedbackForProfile } from '../routes/feedback.js';
import { createHunchRoutes } from '../routes/hunches.js';
import { registerReactionRoutes } from '../routes/inspirations-reaction.js';
import { loadPrincipleViews } from '../routes/principles.js';
import { listClaimsAwaitingVerdict } from '../routes/signals.js';
import { getLiveTopOfMind } from '../routes/top-of-mind.js';
import { writeHunchForProfile } from './hunches.js';
import type { AuthEnv } from './middleware.js';
import type { DistillPrinciplesInput, HunchInput, HunchResult, ModelProvider, SaveReactionInput, SaveReactionResult } from './model-provider.js';
import { refreshPrinciplesForProfile } from './principle-generation.js';
import { saidNo } from './said-no.js';
import { writeSaveReaction } from './save-reactions.js';

let t: TestDatabase, made = 0;
beforeAll(async () => { t = await createTestDatabase(); process.env.WAKA_BACKGROUND_JOB_AUTODRAIN = '0'; });
beforeEach(async () => { await t.truncateAll(); });
afterAll(async () => { await t?.cleanup(); });
const db = () => t.db as never;

/* One sentence, the same nearly word for word, and another one. */
const NO = '발표 전날엔 늘 혼자 연습실에 남는 쪽을 골라요.', NEARLY = '발표 전날이면 혼자 연습실에 남는 걸 골라요.', OTHER = '할머니처럼 한 사람에게 알려 주듯 말하면 쉬울지도 몰라요.';
const CLOSER = '남는 건 집이 시끄러워서예요.';

async function person() {
  const [account] = await t.sql`INSERT INTO accounts(email) VALUES (${`stays-refused-${made += 1}@example.test`}) RETURNING id`;
  const [profile] = await t.sql`INSERT INTO profiles(account_id,type,name,preferred_locale) VALUES (${account!.id},'human','Someone','ko-KR') RETURNING id`;
  const profileId = profile!.id as string;
  const authMiddleware: MiddlewareHandler<AuthEnv> = async (c, next) => {
    c.set('session', { sessionId: randomUUID(), account: { id: account!.id as string, email: 'stays@example.test' },
      profile: { id: profileId, accountId: account!.id as string, type: 'human', name: 'Someone', preferredLocale: 'ko-KR' } });
    await next();
  };
  const app = new Hono<AuthEnv>(), saves = new Hono<AuthEnv>();
  app.route('/hunch', createHunchRoutes({ getDatabase: () => db(), authMiddleware }));
  saves.use('*', authMiddleware); registerReactionRoutes(saves, () => db()); app.route('/inspirations', saves);
  const post = async (path: string, body: unknown) => (await app.request(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })).status;
  const read = async (path: string) => await (await app.request(path)).json() as { reaction?: { thought?: string; link?: { why: string | null } | null } | null; thought?: string; link?: { why: string | null } | null; old?: string };
  const save = async (text: string, minutesAgo = 5) => (await t.sql`INSERT INTO inspirations(profile_id,text,created_at) VALUES (${profileId},${text},now() - ${minutesAgo} * interval '1 minute') RETURNING id`)[0]!.id as string;
  const mine = async (statement: string, ids: string[]) => {
    const [row] = await t.sql`INSERT INTO signals(profile_id,statement,last_evidence_at) VALUES (${profileId},${statement},now()) RETURNING id`;
    await t.sql`INSERT INTO signal_statements(profile_id,signal_id,statement,reason) VALUES (${profileId},${row!.id},${statement},'derived')`;
    for (const id of ids) await t.sql`INSERT INTO signal_evidence(profile_id,owner_profile_id,signal_id,inspiration_id) VALUES (${profileId},${profileId},${row!.id},${id})`;
    return row!.id as string;
  };
  /** The early guess, declined on home in their own words. */
  const declineGuess = async (body = NO) => {
    const ids = [await save('발표 전날 연습실에 혼자 남음', 9), await save('연습실 불 내가 끄고 나옴', 8)];
    const [row] = await t.sql`INSERT INTO hunches(profile_id,body,inspiration_ids) VALUES (${profileId},${body},${ids}) RETURNING id`;
    expect(await post(`/hunch/${row!.id}/answer`, { answer: 'not_quite', correction: CLOSER })).toBe(200);
    return ids;
  };
  const answer = (targetType: 'signal' | 'top_of_mind_entry' | 'principle', targetId: string, value: 'true' | 'partly' | 'not_true', correctionText?: string) =>
    createFeedbackForProfile(db(), { profileId, targetType, targetId, value, ...(correctionText ? { correctionText } : {}) });
  const reading = async (lines: string[], signalId: string, live = true, version = 1) => {
    const [row] = await t.sql`INSERT INTO top_of_minds(profile_id,version,status,reason,replaced_at) VALUES (${profileId},${version},${live ? 'live' : 'superseded'},'initial',${live ? null : new Date().toISOString()}) RETURNING id`;
    const ids: string[] = [];
    for (const [order, body] of lines.entries()) {
      const [line] = await t.sql`INSERT INTO top_of_mind_entries(top_of_mind_id,type,body,sort_order) VALUES (${row!.id},'pattern',${body},${order}) RETURNING id`;
      await t.sql`INSERT INTO top_of_mind_entry_signals(entry_id,signal_id,owner_profile_id) VALUES (${line!.id},${signalId},${profileId})`;
      ids.push(line!.id as string);
    }
    return ids;
  };
  return { profileId, post, read, save, mine, declineGuess, answer, reading };
}
type Person = Awaited<ReturnType<typeof person>>;
const pending = async (who: Person) => (await t.sql`SELECT body FROM hunches WHERE profile_id=${who.profileId} AND status='pending'`).map(row => row.body);
const guessing = (...said: string[]) => ({ writeHunch: vi.fn(async (input: HunchInput): Promise<HunchResult> => {
  const [first, ...others] = said.map(hunch => ({ hunch, inspirationIds: [input.saves[0]!.id] }));
  return { ...first!, ...(others.length ? { others } : {}) };
}) });
const reacting = (...said: Array<{ line: string; anchor: string }>) => ({ reactToSave: vi.fn(async (_input: SaveReactionInput): Promise<SaveReactionResult> => {
  const [first, ...others] = said.map(one => ({ ...one, connectsTo: [] }));
  return { ...first!, ...(others.length ? { others } : {}) } as SaveReactionResult;
}) });
const lineOf = async (id: string) => (await t.sql`SELECT line FROM save_reactions WHERE inspiration_id=${id}`)[0]?.line ?? null;

describe('the early guess', () => {
  it('is not the guess they put right, nor nearly it: nothing is said, for no second call', async () => {
    for (const again of [NO, NEARLY]) {
      const who = await person(); await who.declineGuess();
      const model = guessing(again);
      expect(await writeHunchForProfile(db(), model, { profileId: who.profileId })).toBe('skipped');
      expect(await pending(who), 'the guess they put right came back').toEqual([]);
      expect(model.writeHunch).toHaveBeenCalledTimes(1);
    }
  });
  it('is the next thought of the same call when the first is the refused one', async () => {
    const who = await person(); await who.declineGuess();
    expect(await writeHunchForProfile(db(), guessing(NEARLY, OTHER), { profileId: who.profileId })).toBe('written');
    expect(await pending(who)).toEqual([OTHER]);
  });
  it('is not a sentence they refused anywhere else, and one somebody else refused is still theirs to hear', async () => {
    const who = await person(), other = await person();
    const id = await who.save('발표 전날 연습실에 혼자 남음'), signal = await who.mine(NO, [id]);
    await who.save('연습실 불 내가 끄고 나옴', 3);
    await other.save('발표 전날 연습실에 혼자 남음'); await other.save('연습실 불 내가 끄고 나옴', 3);
    await who.answer('signal', signal, 'not_true');
    expect(await writeHunchForProfile(db(), guessing(NEARLY), { profileId: who.profileId })).toBe('skipped');
    expect(await writeHunchForProfile(db(), guessing(NEARLY), { profileId: other.profileId })).toBe('written');
  });
});

describe('the thought after a save', () => {
  it('is not the guess they put right: another of the same call, else "Saved", and never a second call for it', async () => {
    const who = await person(); await who.declineGuess();
    const id = await who.save('또 발표 전날, 혼자 연습실에 남음. 할머니가 전화함', 1);
    const alone = reacting({ line: NEARLY, anchor: '연습실' });
    expect(await writeSaveReaction(db(), alone, { profileId: who.profileId, inspirationId: id })).toBe('refused');
    expect(alone.reactToSave).toHaveBeenCalledTimes(1);
    expect(await lineOf(id)).toBeNull();
    const two = reacting({ line: NEARLY, anchor: '연습실' }, { line: OTHER, anchor: '할머니' });
    expect(await writeSaveReaction(db(), two, { profileId: who.profileId, inspirationId: id })).toBe('written');
    expect(await lineOf(id)).toBe(OTHER);
  });
  it('written before they refused it is not said after, and one they put right on its own page keeps their words', async () => {
    const who = await person();
    const id = await who.save('발표 전날 혼자 연습실에 남음', 1), right = await who.save('발표 전날 혼자 연습실에 남음, 불도 내가 끔', 2);
    await t.sql`INSERT INTO save_reactions(profile_id,inspiration_id,line,connects_to) VALUES (${who.profileId},${id},${NO},'{}'),(${who.profileId},${right},${OTHER},'{}')`;
    expect((await who.read(`/inspirations/${id}/reaction`)).thought).toBe(NO);
    await who.declineGuess();
    expect((await who.read(`/inspirations/${id}/reaction`)).thought).toBeUndefined();
    expect((await who.read('/inspirations/reactions/unsaid')).reaction?.thought ?? null, 'home said it the next time they were there').not.toBe(NO);
    expect(await who.post(`/inspirations/${right}/reaction/closer`, { line: OTHER, closer: CLOSER })).toBe(200);
    expect(await who.read(`/inspirations/${right}/reaction`)).toMatchObject({ thought: CLOSER, old: OTHER });
  });
});

describe('a principle asked about', () => {
  const RULE = '작은 실험을 먼저 해 봐요.';
  it('is not a sentence they put right, whether it comes after or was waiting', async () => {
    const who = await person(), ids: string[] = [];
    for (let at = 0; at < 4; at += 1) {
      const saves = [0, 1, 2].map(n => who.save(`${at}-${n} 작은 실험을 먼저 해 봄`, 60 * 24 * (at * 3 + n)));
      ids.push(await who.mine(`${at}번째로 실험을 고른다.`, await Promise.all(saves)));
      await t.sql`UPDATE signals SET status='active' WHERE id=${ids[at]!}`;
    }
    await who.reading(['지금은 실험이 먼저예요.'], ids[0]!);
    const [entry] = await t.sql`SELECT e.id FROM top_of_mind_entries e JOIN top_of_minds a ON a.id=e.top_of_mind_id WHERE a.profile_id=${who.profileId}`;
    for (const id of ids.slice(1)) await t.sql`INSERT INTO top_of_mind_entry_signals(entry_id,signal_id,owner_profile_id) VALUES (${entry!.id},${id},${who.profileId})`;
    const model = { assessPrincipleGrounding: acceptPrincipleGroundingForFixture, distillPrinciples: async (input: DistillPrinciplesInput) => ({ candidates: [{ statement: RULE, type: 'maxim', citedSignalIds: input.signals.map(row => row.id) }] }),
      judgePrincipleRelation: async (input: Parameters<ModelProvider['judgePrincipleRelation']>[0]) => ({ relations: input.existingPrinciples.map(row => ({ principleId: row.id, relation: 'independent' })) }) } as unknown as ModelProvider;
    const run = () => refreshPrinciplesForProfile({ profileId: who.profileId }, { db: db(), modelProvider: model });
    const asked = async () => (await loadPrincipleViews(db(), who.profileId, { proposed: true })).filter(row => row.proposed).map(row => row.statement);
    await who.declineGuess(RULE);
    expect((await run()).minted, 'the guess they put right was asked again as a principle').toBe(0);
    await t.sql`DELETE FROM hunches WHERE profile_id=${who.profileId}`;
    expect((await run()).minted).toBe(1);
    expect(await asked()).toEqual([RULE]);
    await who.declineGuess(RULE);
    expect(await asked()).toEqual([]);
  });
});

describe('what home already holds', () => {
  it('says none of it as an earlier line, as a line of the reading, or as "Is this you?"', async () => {
    const who = await person(), ids = [await who.save('발표 전날 연습실에 혼자 남음', 9000), await who.save('할머니가 발차기 알려 줌', 8000)];
    const under = await who.mine('연습을 선호한다.', ids);
    await who.reading([NO], under, false, 1);
    await who.reading(['누구 앞에서 먼저 불러 보면 어때요?', '저녁은 셋이 먹을 때 제일 길어요.'], under, true, 2);
    const waiting = await who.mine(NEARLY, [ids[0]!]);
    const lines = async () => { const home = (await getLiveTopOfMind(db(), { profileId: who.profileId }))!; return JSON.stringify(home.entries.map(row => [row.body, row.states, (row as { also?: unknown }).also])); };
    const asks = async () => (await listClaimsAwaitingVerdict(db(), { profileId: who.profileId, limit: 5 })).map(row => row.id);
    expect(await lines(), 'the fixture offers it before they answer').toContain(NO);
    expect(await asks()).toContain(waiting);
    await who.declineGuess();
    expect(await lines(), 'an earlier line').not.toContain(NO);
    expect(await asks(), 'the same thing asked again').not.toContain(waiting);
    expect(await asks()).toContain(under);
    await t.sql`UPDATE top_of_mind_entries SET body=${NO} WHERE body='저녁은 셋이 먹을 때 제일 길어요.'`;
    expect(await lines(), 'a line of the reading').not.toContain(NO);
  });
  it('still crosses out the line of the reading they put right, with their words', async () => {
    const who = await person(), under = await who.mine('연습을 선호한다.', [await who.save('발표 전날 연습실에 혼자 남음', 9000)]);
    const [line] = await who.reading([NO], under);
    await who.answer('top_of_mind_entry', line!, 'partly', CLOSER);
    expect((await getLiveTopOfMind(db(), { profileId: who.profileId }))!.entries).toMatchObject([{ body: NO, closer: CLOSER }]);
  });
});

it('the list: every kind of answer, however many and however long ago; a later yes lifts it; nobody else\'s', async () => {
  const who = await person(), other = await person();
  const ids = await who.declineGuess('첫 짐작 문장 하나예요');
  await t.sql`UPDATE hunches SET updated_at=now() - interval '200 days'`;
  for (let at = 0; at < 5; at += 1) {
    const id = await who.save(`저장 ${at}`);
    await t.sql`INSERT INTO save_reactions(profile_id,inspiration_id,line,connects_to) VALUES (${who.profileId},${id},${`저장 문장 ${at}번이에요`},'{}')`;
    expect(await who.post(`/inspirations/${id}/reaction/closer`, { line: `저장 문장 ${at}번이에요`, closer: CLOSER })).toBe(200);
  }
  const signal = await who.mine('아니라고 한 문장이다', ids), corrected = await who.mine('고쳐 준 문장이다', ids);
  await who.answer('signal', signal, 'not_true'); await who.answer('signal', corrected, 'partly', CLOSER);
  const [line, kept] = await who.reading(['뺀 줄이에요', '두고 싶은 줄이에요'], signal);
  await t.sql`UPDATE top_of_mind_entries SET dismissed_at=now() WHERE id=${line!}`;
  await who.answer('top_of_mind_entry', kept!, 'not_true');
  const words = async (id: string) => (await saidNo(db(), id)).map(row => row.words).sort();
  expect(await words(who.profileId)).toEqual(['고쳐 준 문장이다', '두고 싶은 줄이에요', '뺀 줄이에요', '아니라고 한 문장이다', '저장 문장 0번이에요', '저장 문장 1번이에요', '저장 문장 2번이에요', '저장 문장 3번이에요', '저장 문장 4번이에요', '첫 짐작 문장 하나예요'].sort());
  await who.answer('top_of_mind_entry', kept!, 'true'); await who.answer('signal', signal, 'true');
  await t.sql`UPDATE top_of_mind_entries SET dismissed_at=NULL WHERE id=${line!}`;
  expect(await words(who.profileId)).not.toEqual(expect.arrayContaining(['두고 싶은 줄이에요']));
  expect(await words(who.profileId)).not.toEqual(expect.arrayContaining(['아니라고 한 문장이다']));
  expect(await words(who.profileId)).not.toEqual(expect.arrayContaining(['뺀 줄이에요']));
  expect(await words(other.profileId)).toEqual([]);
});
