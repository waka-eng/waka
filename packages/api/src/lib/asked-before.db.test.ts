/** ASKED IN JUNE (2026-12-29): a question WAKA asked months ago, and something
 * they saved since that answers it.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): the model provider's `answerAsked` and
 * `extractSignalCandidates` and the embedding endpoint (the outside calls:
 * recorded fakes, never a live model) and the route's `authMiddleware` (a
 * fixture session). Rows, triggers, the queue and its ledger, the vectors'
 * arithmetic, the gates, the routes, the export and the erasure run on real
 * disposable SQL, with a second account beside the first in every read. */
import { randomUUID } from 'node:crypto';
import { Hono, type MiddlewareHandler } from 'hono';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createTestDatabase, type TestDatabase } from '../../test/helpers/index.js';
import { createFeedbackForProfile } from '../routes/feedback.js';
import { createTopOfMindRoutes, getLiveTopOfMind } from '../routes/top-of-mind.js';
import { prepareConversationOpening, resolveConversationOpening } from './conversation-opening.js';
import { eraseAccount } from './account-erasure.js';
import { ASKED_MAX_DAYS, ASKED_STANDS_HOURS, askedBeforeAvailable, lookForAskedAnswer, oldQuestions, readAsked } from './asked-before.js';
import { openingSubjectHash } from './chat-openings.js';
import { getDb } from './db.js';
import { EMBEDDING_2_SPACE } from './embedding-2-space.js';
import { EMBEDDING_2_CANDIDATE_POLICY } from './embedding-policy.js';
import { embeddingInputHash } from './embedding-provider.js';
import type { AuthEnv } from './middleware.js';
import { setDefaultModelProviderForTests, type AskedAnswerInput, type AskedAnswerResult, type ModelProvider } from './model-provider.js';
import { NO_ANSWERS, withSaveCorrections } from './person-answers.js';
import { assembleProfileExport } from './profile-export.js';
import { drainBackgroundJobs, enqueueAskedAnswer, enqueueDeriveSignals } from './queue.js';

const Q = '지금 동네에서 사라지면 제일 먼저 알아챌 글씨는 뭐예요?', A = '간판 글씨가 하나 떨어진 채로 십 년째인 세탁소';
const SAID = '사라지면 제일 먼저 알아챌 글씨는, 글자 하나 떨어진 채 십 년째인 세탁소 간판이었네요.', NEXT = '그 글자를 다시 달면 못 알아볼 수도 있어요?';
const YES: AskedAnswerResult = { answer: { span: '글씨가 하나 떨어진 채로 십 년째인 세탁소', sentence: SAID, next: NEXT } };
let t: TestDatabase, originalUrl: string, made = 0;
const ask = vi.fn<(input: AskedAnswerInput) => Promise<AskedAnswerResult>>();
const near = (cosine: number) => [cosine, Math.sqrt(1 - cosine * cosine), ...Array<number>(766).fill(0)];
/** What the embedding endpoint gives a text; anything unnamed is far from everything. */
const places = new Map<string, number[]>();
beforeAll(async () => {
  t = await createTestDatabase(); originalUrl = process.env.DB_CONNECTION_URL!;
  const url = new URL(originalUrl); url.searchParams.set('options', `-c search_path=${t.schemaName}`); process.env.DB_CONNECTION_URL = url.toString();
});
beforeEach(async () => {
  await t.truncateAll(); ask.mockReset(); ask.mockResolvedValue(YES); places.clear(); vi.unstubAllEnvs(); vi.unstubAllGlobals();
  vi.stubEnv('WAKA_BACKGROUND_JOB_AUTODRAIN', '0'); vi.stubEnv('WAKA_ASKED_BEFORE', '1'); vi.stubEnv('OPENROUTER_API_KEY', 'SYNTHETIC_TEST_CREDENTIAL');
  vi.stubGlobal('fetch', vi.fn(async (url: unknown, init?: RequestInit) => {
    if (String(url) !== 'https://openrouter.ai/api/v1/embeddings') throw new Error('This test reaches no network');
    const text = String(JSON.parse(String(init?.body)).input), found = [...places].find(([words]) => text.includes(words));
    return Response.json({ model: EMBEDDING_2_SPACE.wireModel, data: [{ index: 0, embedding: found?.[1] ?? [0, 0, 1, ...Array<number>(765).fill(0)] }], usage: { prompt_tokens: 1, total_tokens: 1, cost: 0 } });
  }));
  setDefaultModelProviderForTests({ name: 'synthetic', answerAsked: ask, extractSignalCandidates: async () => ({ statements: [], category: null }) } as unknown as ModelProvider);
});
afterAll(async () => { setDefaultModelProviderForTests(null); await getDb().$client.end(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); process.env.DB_CONNECTION_URL = originalUrl; await t?.cleanup(); });

const ago = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString();
/** One person who was asked these questions, each really on screen `shown` days ago unless it is null. */
async function person(asked: Array<{ body: string; shown?: number | null }> = [{ body: Q }], type: 'human' | 'agent' = 'human') {
  const [account] = await t.sql`INSERT INTO accounts(email) VALUES (${`asked-${made += 1}@example.test`}) RETURNING id`;
  const [profile] = await t.sql`INSERT INTO profiles(account_id,type,name,preferred_locale) VALUES (${account!.id},${type},'Owner','ko-KR') RETURNING id`;
  const profileId = profile!.id as string, space = { model: EMBEDDING_2_SPACE.id, dimensions: 768 } as never;
  await t.sql`INSERT INTO profile_embedding_indexes(profile_id,active_space,active_epoch,active_threshold_policy) VALUES (${profileId},${EMBEDDING_2_SPACE.id},1,${EMBEDDING_2_CANDIDATE_POLICY})
    ON CONFLICT (profile_id) DO UPDATE SET active_space=EXCLUDED.active_space, active_epoch=1, active_threshold_policy=EXCLUDED.active_threshold_policy`;
  const [ground] = await t.sql`INSERT INTO inspirations(profile_id,text,created_at) VALUES (${profileId},'손으로 쓴 간판만 모아 걸었다',${ago(250)}) RETURNING id`;
  await t.sql`UPDATE inspiration_revisions SET updated_at=${ago(250)} WHERE profile_id=${profileId}`;
  const [signal] = await t.sql`INSERT INTO signals(profile_id,statement) VALUES (${profileId},'동네 간판 글씨를 오래 본다') RETURNING id`;
  await t.sql`INSERT INTO signal_evidence(profile_id,owner_profile_id,signal_id,inspiration_id) VALUES (${profileId},${profileId},${signal!.id},${ground!.id})`;
  await t.sql`INSERT INTO signal_embeddings(profile_id,signal_id,model,dimensions,input_hash,embedding) VALUES (${profileId},${signal!.id},${EMBEDDING_2_SPACE.id},768,${embeddingInputHash(space, '동네 간판 글씨를 오래 본다')},${JSON.stringify(near(1))}::text::jsonb)`;
  const lines: string[] = [], readings: string[] = [];
  for (const [index, one] of [...asked, { body: '요즘은 오래된 글씨 앞에 멈춰 서는 날이 많아요.', shown: null }].entries()) {
    const live = index === asked.length, at = ago(live ? 1 : (one.shown ?? 120) + 1);
    const [reading] = await t.sql`INSERT INTO top_of_minds(profile_id,version,status,reason,created_at,replaced_at) VALUES (${profileId},${index + 1},${live ? 'live' : 'superseded'},'initial',${at},${live ? null : ago(1)}) RETURNING id`;
    const [line] = await t.sql`INSERT INTO top_of_mind_entries(top_of_mind_id,type,body,sort_order,created_at,ground_save_ids) VALUES (${reading!.id},'question',${one.body},0,${at},${JSON.stringify([ground!.id])}::text::jsonb) RETURNING id`;
    await t.sql`INSERT INTO top_of_mind_entry_signals(entry_id,signal_id,owner_profile_id) VALUES (${line!.id},${signal!.id},${profileId})`;
    lines.push(line!.id as string); readings.push(reading!.id as string);
    if (!live && one.shown !== null) await t.sql`INSERT INTO asked_before(profile_id,entry_id,top_of_mind_id,body_revision,shown_at) VALUES (${profileId},${line!.id},${reading!.id},1,${ago(one.shown ?? 120)})`;
  }
  const save = async (text: string, cosine: number | null = 0.9, at = ago(2)) => {
    const id = (await t.sql`INSERT INTO inspirations(profile_id,text,created_at) VALUES (${profileId},${text},${at}) RETURNING id`)[0]!.id as string;
    if (cosine !== null) await t.sql`INSERT INTO inspiration_embeddings(profile_id,inspiration_id,model,input_scope,dimensions,input_hash,embedding) VALUES (${profileId},${id},${EMBEDDING_2_SPACE.id},'personal',768,'x',${JSON.stringify(near(cosine))}::text::jsonb)`;
    return id;
  };
  const [signedIn] = await t.sql`INSERT INTO sessions(profile_id,token_hash,expires_at) VALUES (${profileId},${randomUUID().replaceAll('-', '').padEnd(64, '0')},now()+interval '1 day') RETURNING id`;
  const as = (session: Record<string, unknown> = {}) => {
    const authMiddleware: MiddlewareHandler<AuthEnv> = async (c, next) => { c.set('session', { sessionId: signedIn!.id as string, account: { id: account!.id as string, email: 'asked@example.test' },
      profile: { id: profileId, accountId: account!.id as string, type, name: 'Owner', preferredLocale: 'ko-KR' }, ...session } as never); await next(); };
    const app = new Hono<AuthEnv>(); app.route('/api/top-of-mind', createTopOfMindRoutes({ getDatabase: () => t.db as never, authMiddleware }));
    return async (method: 'GET' | 'POST', path = '', body?: unknown) => { const answer = await app.request(`/api/top-of-mind${path}`, { method, ...(body ? { body: JSON.stringify(body), headers: { 'content-type': 'application/json' } } : {}) });
      return { status: answer.status, body: await answer.json() as { topOfMind?: { asked?: Record<string, unknown> | null; questionReports?: boolean }; kept?: boolean; said?: boolean } }; };
  };
  const look = (id: string) => lookForAskedAnswer(t.db as never, profileId, id, entryId => enqueueAskedAnswer(profileId, id, entryId, t.db as never));
  const home = async () => (await as()('GET')).body.topOfMind!.asked;
  return { accountId: account!.id as string, profileId, lines, readings, ground: ground!.id as string, signal: signal!.id as string, save, as, look, home };
}
type Person = Awaited<ReturnType<typeof person>>;
const drain = () => drainBackgroundJobs({ limit: 6, now: new Date(Date.now() + 1000) });
/** Asked, answered and waiting to be said. */
async function answered(more?: Parameters<typeof person>[0]) { const who = await person(more), id = await who.save(A); expect(await who.look(id)).toBe(true); await drain(); expect(await who.home()).toMatchObject({ sentence: SAID }); return { ...who, id }; }
const mayComeBack = async (who: Person) => (await oldQuestions(t.db as never, who.profileId)).map(row => row.body);

describe('one that is answered', () => {
  it('is said with the question, the month it was asked, the inspiration and the words in it, once', async () => {
    const other = await person(), who = await answered();
    expect(ask).toHaveBeenCalledTimes(1);
    expect(ask).toHaveBeenCalledWith({ preferredLocale: 'ko-KR', question: Q, saved: A });
    const told = await who.home() as { askedAt: string; save: { savedAt: string } };
    expect(told).toEqual({ id: who.lines[0], askedAt: told.askedAt, question: Q, sentence: SAID, save: { id: who.id, words: '간판 글씨가 하나 떨어진 채로 십 년째인 세탁소', photoId: null, savedAt: told.save.savedAt }, span: YES.answer!.span, next: NEXT });
    expect(new Date(told.askedAt).toISOString().slice(0, 10)).toBe(ago(120).slice(0, 10));
    expect(await other.home()).toBeNull();
    expect((await other.as()('POST', `/asked/${who.lines[0]}/said`)).body.said, 'another person ended it').toBe(false);
    expect((await who.as()('POST', `/asked/${who.lines[0]}/said`)).body.said).toBe(true);
    expect(await who.home(), 'it left while they were looking at it').toMatchObject({ sentence: SAID });
    await t.sql`UPDATE asked_before SET said_at=${new Date(Date.now() - (ASKED_STANDS_HOURS + 1) * 3_600_000).toISOString()} WHERE sentence IS NOT NULL`;
    expect(await who.home(), 'it was said on another day too').toBeNull();
    await t.sql`UPDATE background_job_runs SET started_at=now() - interval '3 days'`;
    expect(await who.look(await who.save('철물점 간판에서 글자가 빠졌다')), 'the same question came up twice').toBe(false);
  });
  it('opens a chat on the sentence itself, its own person only, and on the inspiration alone once it is gone', async () => {
    const who = await answered(), other = await person();
    const from = (text: string) => ({ locale: 'ko-KR' as const, text, source: { kind: 'inspiration' as const, id: who.id, asked: true as const } });
    const binding = await prepareConversationOpening(t.db as never, who.profileId, from(SAID));
    expect(await resolveConversationOpening(t.db as never, who.profileId, binding)).toMatchObject({ available: true, ask: SAID });
    expect(await prepareConversationOpening(t.db as never, who.profileId, from('다른 말이네요.'))).toBeNull();
    expect(await prepareConversationOpening(t.db as never, other.profileId, from(SAID))).toBeNull();
    await t.sql`UPDATE asked_before SET inspiration_id=NULL, span=NULL, sentence=NULL, next_question=NULL, answered_at=NULL`;
    const later = await resolveConversationOpening(t.db as never, who.profileId, binding); expect(later).toMatchObject({ available: true }); expect(later).not.toHaveProperty('ask');
  });
  it('is found by the job that reads a new inspiration, from the vector it stored', async () => {
    const who = await person(); places.set(A, near(0.9)); const id = await who.save(A, null);
    await enqueueDeriveSignals(who.profileId, id, 'created');
    await drain(); await drain();
    expect(ask).toHaveBeenCalledTimes(1);
    expect(await who.home()).toMatchObject({ save: { id } });
  });
  it('waits while a reader still has the inspiration, and is asked for once that is over', async () => {
    const who = await person(), id = await who.save(A); expect(await who.look(id)).toBe(true);
    await t.sql`INSERT INTO background_jobs(profile_id,type,payload,status,idempotency_key,run_after) VALUES (${who.profileId},'derive_signals',${JSON.stringify({ inspirationId: id })}::text::jsonb,'pending',${`derive_signals:${id}`},now() + interval '1 hour')`;
    await drain(); await drain();
    expect(ask).not.toHaveBeenCalled();
    await t.sql`UPDATE background_jobs SET status='succeeded' WHERE type='derive_signals'`; await t.sql`UPDATE background_jobs SET run_after=now() WHERE type='answer_asked'`;
    await drain();
    expect(ask).toHaveBeenCalledTimes(1); expect(await who.home()).toMatchObject({ sentence: SAID });
  });

  it('and does not wait for one that failed for good', async () => {
    const who = await person(), id = await who.save(A); expect(await who.look(id)).toBe(true);
    await t.sql`INSERT INTO background_jobs(profile_id,type,payload,status,idempotency_key) VALUES (${who.profileId},'derive_signals',${JSON.stringify({ inspirationId: id, failureDisposition: 'permanent' })}::text::jsonb,'failed',${`derive_signals:${id}`})`;
    await drain();
    expect(ask).not.toHaveBeenCalled();
    expect((await t.sql`SELECT status::text FROM background_jobs WHERE type='answer_asked'`)[0]!.status).toBe('succeeded');
  });

  it('is put right in their own words, which the next reading is told', async () => {
    const other = await person(), who = await answered(), closer = '간판보다 그 세탁소 아저씨 글씨예요.';
    expect((await other.as()('POST', `/asked/${who.lines[0]}/closer`, { line: SAID, closer })).status).toBe(404);
    expect((await who.as()('POST', `/asked/${who.lines[0]}/closer`, { line: '한 적 없는 말이에요.', closer })).status).toBe(404);
    expect((await who.as()('POST', `/asked/${who.lines[0]}/closer`, { line: SAID, closer })).status).toBe(200);
    expect(await who.home()).toMatchObject({ sentence: SAID, closer });
    expect((await withSaveCorrections(t.db as never, who.profileId, NO_ANSWERS, new Date())).corrections).toEqual([{ before: SAID, after: closer }]);
    expect((await withSaveCorrections(t.db as never, other.profileId, NO_ANSWERS, new Date())).corrections).toEqual([]);
  });
});

describe('what it rests on', () => {
  const goes: Array<[string, (who: Person & { id: string }) => Promise<unknown>]> = [
    ['the inspiration is edited', who => t.sql`UPDATE inspirations SET text='다른 말' WHERE id=${who.id}`],
    ['the inspiration is left out of memory', who => t.sql`UPDATE inspirations SET memory_excluded_at=now() WHERE id=${who.id}`],
    ['the inspiration is deleted', who => t.sql`DELETE FROM inspirations WHERE id=${who.id}`],
    ['an answer is added under it', who => t.sql`INSERT INTO reflections(profile_id,inspiration_id,question,answer) VALUES (${who.profileId},${who.id},'Q','A')`],
    ['the question is taken away', who => t.sql`UPDATE top_of_mind_entries SET dismissed_at=now() WHERE id=${who.lines[0]!}`],
    ['the question is answered no', who => createFeedbackForProfile(t.db as never, { profileId: who.profileId, targetType: 'top_of_mind_entry', targetId: who.lines[0]!, value: 'not_true' } as never)],
    ['what the question was written from is deleted', who => t.sql`DELETE FROM inspirations WHERE id=${who.ground}`],
    ['the question is talked about', who => talk(who, true)],
  ];
  it.each(goes)('takes it at once when %s', async (_, act) => {
    const who = await answered(), other = await answered();
    await act(who);
    expect(await who.home()).toBeNull();
    expect(await other.home(), 'another person lost theirs').toMatchObject({ sentence: SAID });
  });
  it('stands while a small picture of its photo is stored, and goes when the words read off it change', async () => {
    const who = await person(), id = await who.save(A);
    const [photo] = await t.sql`INSERT INTO attachments(profile_id,inspiration_id,type,url,s3_key,enrichment_status) VALUES (${who.profileId},${id},'image','s3://k','k','ready') RETURNING id`;
    await who.look(id); await drain(); expect(await who.home()).toMatchObject({ save: { id } });
    await t.sql`UPDATE attachments SET small_picture='data:image/webp;base64,AAAA', updated_at=now() WHERE id=${photo!.id}`; expect(await who.home()).toMatchObject({ save: { id } });
    await t.sql`UPDATE attachments SET enrichment_text='Words: 다른 말' WHERE id=${photo!.id}`; expect(await who.home()).toBeNull();
  });
  it('quotes their words without the address beside them', async () => {
    const who = await person(), id = await who.save(`${A} https://streets.example/sign`); await who.look(id); await drain();
    expect(ask).toHaveBeenCalledWith(expect.objectContaining({ saved: A })); expect(await who.home()).toMatchObject({ save: { id, words: A } });
  });
  it('leaves none of its words behind, and a touch that changes nothing takes nothing', async () => {
    const who = await answered();
    await t.sql`UPDATE inspirations SET text=text WHERE id=${who.id}`; expect(await who.home()).not.toBeNull();
    await t.sql`DELETE FROM inspirations WHERE id=${who.id}`;
    expect(await t.sql`SELECT span, sentence, next_question, inspiration_id, tried FROM asked_before WHERE profile_id=${who.profileId}`).toEqual([{ span: null, sentence: null, next_question: null, inspiration_id: null, tried: [] }]);
  });
  it('waits while their app is in another language', async () => {
    const who = await answered(); await t.sql`UPDATE profiles SET preferred_locale='en-US' WHERE id=${who.profileId}`; expect(await who.home()).toBeNull();
    await t.sql`UPDATE profiles SET preferred_locale='ko-KR' WHERE id=${who.profileId}`; expect(await who.home()).toBeTruthy();
  });
  it('is erased with the account, and with the question', async () => {
    const who = await answered(), other = await answered();
    await t.sql`DELETE FROM top_of_mind_entry_signals WHERE entry_id=${other.lines[0]!}`; await t.sql`DELETE FROM top_of_mind_entries WHERE id=${other.lines[0]!}`;
    await eraseAccount(who.accountId, { db: t.db as never, deleteAttachmentObjects: async () => undefined });
    expect(await t.sql`SELECT 1 FROM asked_before`).toHaveLength(0);
  });
  it('is not written when the inspiration or the question changes while it is being read', async () => {
    for (const change of [(_: Person, id: string) => t.sql`UPDATE inspirations SET text='다른 말을 여기 적었다' WHERE id=${id}`, (who: Person) => t.sql`UPDATE top_of_mind_entries SET dismissed_at=now() WHERE id=${who.lines[0]!}`]) {
      const who = await person(), id = await who.save(A); ask.mockImplementationOnce(async () => { await change(who, id); return YES; });
      await who.look(id); await drain();
      expect(await t.sql`SELECT 1 FROM asked_before WHERE sentence IS NOT NULL`).toHaveLength(0);
    }
  });
});

async function talk(who: Person, spoke: boolean, line = who.lines[0]!) {
  const [chat] = await t.sql`INSERT INTO conversations(id,profile_id,subject_hash) VALUES (${randomUUID()},${who.profileId},${openingSubjectHash('top_of_mind_entry', line, Q)}) RETURNING id`;
  if (spoke) await t.sql`INSERT INTO conversation_messages(id,profile_id,conversation_id,role,content,position) VALUES (gen_random_uuid(),${who.profileId},${chat!.id},'user','세탁소요',1)`;
}

describe('which question may come back', () => {
  it('only one that was really on their screen, in another month, and less than a year ago', async () => {
    expect(await mayComeBack(await person([{ body: Q, shown: null }])), 'nothing says they ever saw it').toEqual([]);
    expect(await mayComeBack(await person([{ body: Q, shown: 20 }]))).toEqual([]);
    expect(await mayComeBack(await person([{ body: Q, shown: ASKED_MAX_DAYS + 5 }]))).toEqual([]);
    expect(await mayComeBack(await person([{ body: Q, shown: 40 }]))).toEqual([Q]);
  });
  it('a yes they said to it, or the mark home keeps of its first line, also says they saw it', async () => {
    const yes = await person([{ body: Q, shown: null }]), marked = await person([{ body: Q, shown: null }]);
    await t.sql`INSERT INTO feedback(profile_id,target_type,target_id,value,created_at) VALUES (${yes.profileId},'top_of_mind_entry',${yes.lines[0]!},'true',${ago(60)})`;
    await t.sql`INSERT INTO home_line_choices(profile_id,top_of_mind_id,entry_id,candidates,shadow_pick,rule,reactions_read,seen_at) VALUES (${marked.profileId},${marked.readings[0]!},${marked.lines[0]!},'[{"type":"question","move":"question","ground":null,"score":null}]'::jsonb,0,'r',0,${ago(50)})`;
    expect(await mayComeBack(yes)).toEqual([Q]); expect(await mayComeBack(marked)).toEqual([Q]);
  });
  it('not a statement, an offer, one that is on home now, or one about loss or health', async () => {
    for (const body of ['손으로 쓴 글씨 앞에 오래 서 있어요.', '네 명 앞에서 먼저 불러 보면 어때요?', '할머니 장례 때 들은 노래가 뭐였어요?', '병원 가는 길에 제일 오래 보는 간판은 뭐예요?', 'What did you find hardest about her illness?'])
      expect(await mayComeBack(await person([{ body }])), body).toEqual([]);
    const who = await person(); await t.sql`UPDATE top_of_mind_entries SET body=${Q} WHERE id=${who.lines[1]!}`;
    expect(await mayComeBack(who)).toEqual([]);
  });
  it('not one they refused in any reading, talked about, or that says a refused pattern; one opened and left is still open', async () => {
    const taken = await person([{ body: Q }, { body: Q, shown: null }]); await t.sql`UPDATE top_of_mind_entries SET dismissed_at=now() WHERE id=${taken.lines[0]!}`;
    const put = await person(); await createFeedbackForProfile(t.db as never, { profileId: put.profileId, targetType: 'top_of_mind_entry', targetId: put.lines[0]!, value: 'partly', correctionText: '글씨는 아니에요' } as never);
    const talked = await person(); await talk(talked, true);
    /* Said again in the next version of the reading, and talked about under the earlier one. */
    const again = await person([{ body: Q, shown: 120 }, { body: Q, shown: 118 }]); expect(await oldQuestions(t.db as never, again.profileId)).toHaveLength(1); await talk(again, true, again.lines[0]!);
    expect(await oldQuestions(t.db as never, again.profileId)).toEqual([]);
    const opened = await person(); await talk(opened, false);
    const refused = await person(); await t.sql`INSERT INTO feedback(profile_id,target_type,target_id,value) VALUES (${refused.profileId},'signal',${refused.signal},'not_true')`; await t.sql`UPDATE signals SET statement=${Q} WHERE id=${refused.signal}`;
    for (const [who, why] of [[taken, 'taken away'], [put, 'put right'], [talked, 'talked about'], [refused, 'refused']] as const) expect(await mayComeBack(who), why).toEqual([]);
    expect(await mayComeBack(opened)).toEqual([Q]);
  });
});

describe('what is spent', () => {
  it('nothing on a pair that is only related, was saved before it was asked, or is the question\'s own ground', async () => {
    const who = await person();
    expect(await who.look(await who.save(A, 0.78))).toBe(false);
    expect(await who.look(await who.save(A, 0.95, ago(200)))).toBe(false);
    expect(await who.look(await who.save('ㅋㅋ', 0.95))).toBe(false);
    expect(await who.look(await who.save('병원 간판 글씨가 하나 떨어졌다', 0.95)), 'about health').toBe(false);
    expect(await t.sql`SELECT 1 FROM background_jobs WHERE type='answer_asked'`).toHaveLength(0);
  });
  it('one call a day, and never twice on the same two, whatever came of it', async () => {
    ask.mockResolvedValue({ answer: null });
    const who = await person(), other = await person(), id = await who.save(A);
    await who.look(id); await who.look(id); await drain();
    expect(await who.look(await who.save('철물점 간판에서 글자가 빠졌다')), 'a second in a day').toBe(false);
    expect(await other.look(await other.save(A)), 'one person\'s day stopped another\'s').toBe(true); await drain();
    expect(ask).toHaveBeenCalledTimes(2);
    await t.sql`UPDATE background_job_runs SET started_at=now() - interval '2 days'`;
    expect(await who.look(id), 'the same two again').toBe(false);
    expect(await who.home()).toBeNull();
  });
  it('one call even when two pairs were found before either ran', async () => {
    ask.mockResolvedValue({ answer: null });
    const who = await person(), [one, two] = [await who.save(A), await who.save('철물점 간판에서 글자가 빠졌다')];
    await who.look(one!); await who.look(two!); await drain(); await drain();
    expect(ask).toHaveBeenCalledTimes(1);
  });
  it('one call when the answer does not pass, or the model fails, and nothing is said', async () => {
    for (const bad of [async () => ({ answer: { ...YES.answer!, span: '없는 말' } }), async () => { throw new Error('down'); }]) {
      const who = await person(); ask.mockReset(); ask.mockImplementation(bad as never);
      await who.look(await who.save(A)); await drain(); await drain();
      expect(ask).toHaveBeenCalledTimes(1); expect(await who.home()).toBeNull();
    }
  });
});

describe('who it is for', () => {
  it('only their own session: not a key, a guest, an agent, or any other reader of the reading', async () => {
    const who = await answered();
    for (const session of [{ keyScoped: true }, { guest: true }]) {
      const read = await who.as(session)('GET'); expect(read.body.topOfMind).toBeTruthy(); expect(read.body.topOfMind).not.toHaveProperty('asked');
      expect((await who.as(session)('POST', `/asked/${who.lines[0]}/said`)).status).toBe(404);
      expect((await who.as(session)('POST', `/entries/${who.lines[0]}/met`, { act: 'seen' })).body.kept).toBe(false);
    }
    expect(JSON.stringify(await getLiveTopOfMind(t.db as never, { profileId: who.profileId }))).not.toContain('세탁소');
    const agent = await person([{ body: Q }], 'agent');
    expect(await agent.look(await agent.save(A))).toBe(false);
  });
  it('is in their own export', async () => {
    const who = await answered(); await answered();
    const file = await assembleProfileExport(t.db as never, who.profileId) as unknown as { askedBefore: Array<{ sentence: string; entryId: string }> };
    expect(file.askedBefore).toMatchObject([{ sentence: SAID, entryId: who.lines[0] }]); expect(() => JSON.stringify(file)).not.toThrow();
  });
});

describe('the mark that a question was on screen', () => {
  it('is kept once for its words, for their own question alone', async () => {
    const who = await person([{ body: Q, shown: null }, { body: Q, shown: null }]), other = await person([{ body: Q, shown: null }]);
    const seen = (as: Person, line: string) => as.as()('POST', `/entries/${line}/met`, { act: 'seen' }).then(answer => answer.body.kept);
    expect(await seen(other, who.lines[0]!)).toBe(false);
    expect(await seen(who, who.lines[0]!)).toBe(true);
    expect(await seen(who, who.lines[1]!), 'the same words in a later reading').toBe(false);
    expect(await seen(who, who.lines[2]!), 'a statement').toBe(false);
    expect(await t.sql`SELECT profile_id FROM asked_before`).toEqual([{ profile_id: who.profileId }]);
  });
});

it('is off unless it is turned on: nothing is marked, asked or served', async () => {
  const who = await answered();
  for (const off of [undefined, '0', 'true']) {
    vi.stubEnv('WAKA_ASKED_BEFORE', off); expect(askedBeforeAvailable()).toBe(false);
    const read = (await who.as()('GET')).body.topOfMind!; expect(read).not.toHaveProperty('asked'); expect(read).not.toHaveProperty('questionReports');
    expect((await who.as()('POST', `/entries/${who.lines[0]}/met`, { act: 'seen' })).status).toBe(404);
    expect((await who.as()('POST', `/asked/${who.lines[0]}/said`)).status).toBe(404);
    expect(await who.look(await who.save(A))).toBe(false);
  }
  expect(await readAsked(t.db as never, who.profileId)).not.toBeNull();
});
it('off, nothing home, a chat, a reading or a save asks for looks at it: its table can be gone', async () => {
  const who = await answered(), plain = await person(); await who.as()('POST', `/asked/${who.lines[0]}/closer`, { line: SAID, closer: '열쇠집이에요.' });
  const binding = await prepareConversationOpening(t.db as never, who.profileId, { locale: 'ko-KR', text: SAID, source: { kind: 'inspiration', id: who.id, asked: true } });
  vi.stubEnv('WAKA_ASKED_BEFORE', '0');
  expect(await assembleProfileExport(t.db as never, plain.profileId), 'marked for none of their questions').toHaveProperty('askedBefore');
  await t.sql`DELETE FROM asked_before WHERE profile_id=${plain.profileId}`; expect(await assembleProfileExport(t.db as never, plain.profileId)).not.toHaveProperty('askedBefore');
  await t.sql`ALTER TABLE asked_before RENAME TO asked_before_away`;
  try {
    const keys = Object.keys((await who.as()('GET')).body.topOfMind!); expect(keys).toContain('entries'); expect(keys).not.toContain('asked');
    expect(await withSaveCorrections(t.db as never, who.profileId, NO_ANSWERS, new Date())).toMatchObject({ corrections: [] });
    expect(await resolveConversationOpening(t.db as never, who.profileId, binding)).toMatchObject({ available: true });
    expect(await who.look(await who.save(A))).toBe(false);
  } finally { await t.sql`ALTER TABLE asked_before_away RENAME TO asked_before`; }
});
