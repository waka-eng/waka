/** THE CREATURE REACTS TO WHAT YOU JUST SAVED (founder, 2026-11-28).
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): the model provider's `reactToSave`
 * (the one outside call, a recorded fake: no live model) and the route's
 * `authMiddleware` (a fixture owner), the question's one-in-ten holdout
 * (pinned, since save ids are random), and for the echo cases the search by
 * meaning (`findEchoes`: a fake that names which older saves sit near, since
 * vectors need a live embedding model). The save, the job, the queue drain,
 * the gates, the stored line, the reaction route, the forgetting trigger and
 * the chat opening all run on real disposable SQL; the season report's
 * handler is mounted behind a fixture session for the same reason. */
import { randomUUID } from 'node:crypto';
import { Hono, type MiddlewareHandler } from 'hono';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createTestDatabase, type TestDatabase } from '../../test/helpers/index.js';
import type { AuthEnv } from './middleware.js';
import { setDefaultModelProviderForTests, type ModelProvider, type SaveReactionInput, type SaveReactionResult } from './model-provider.js';
import { buildSaveReactionRequest, parseSaveReaction } from '../queue/gemini.js';
import { drainBackgroundJobs, enqueueSaveReaction, settleReactionAfterFailedRead } from './queue.js';
import { createInspirationsRoutes } from '../routes/inspirations.js';
import { loadSaveReactionInput, readSaveReaction, readUnsaidReactions, transientReactionFailure, writeSaveReaction } from './save-reactions.js';
import { OpenRouterHttpError } from './openrouter-http.js';
import { gateSaveReaction, lineIsKorean } from './save-reaction-gates.js';
import { setAskHoldoutForTests } from './save-ask-budget.js';
import { openerWork } from './conversation-replies.js';
import { loadReflectionQuestionContext } from './reflection-question-context.js';
import { enrichAttachment } from './signal-enrichment.js';
import { seasonHandler } from '../routes/auth-me.js';
import { prepareConversationOpening, projectConversationOpening, resolveConversationOpening } from './conversation-opening.js';

let t: TestDatabase, originalUrl: string, sequence = 0;
/* The recorded model answer. A case that is not about the anchor leaves it
   out, and the fake fills it the way the prompt asks: the first word of the
   line (or its Korean stem) that the save itself says. */
type Answer = Omit<SaveReactionResult, 'anchor'> & { anchor?: string };
const react = vi.fn<(input: SaveReactionInput) => Promise<Answer>>();
function anchored(input: SaveReactionInput, answer: Answer): SaveReactionResult {
  if (answer.anchor !== undefined) return answer as SaveReactionResult;
  const said = input.save.material.toLowerCase();
  const filler = new Set(['another', 'about', 'that', 'this', 'what', 'your', 'with', 'again', 'still', 'small', 'purpose', 'there', 'their', 'one']);
  for (const token of (answer.line.match(/[\p{L}\p{N}]+/gu) ?? []).filter(word => !filler.has(word.toLowerCase()))) {
    const korean = /[\uac00-\ud7a3]/u.test(token);
    for (let end = token.length; end >= (korean ? 2 : 4); end -= 1) {
      const stem = token.slice(0, end);
      if (new RegExp(`(?<![\\p{L}\\p{N}'’-])${stem}${korean ? '' : '(?![\\p{L}\\p{N}\'’-])'}`, 'iu').test(said)) return { ...answer, anchor: stem };
      if (!korean) break;
    }
  }
  return { ...answer, anchor: '' };
}
/* The one call also says that it is nothing to leave alone (`tender.ts`), as it does of every ordinary one. */
const provider = { reactToSave: async (input: SaveReactionInput) => ({ tender: false, ...anchored(input, await react(input)) }) };

beforeAll(async () => {
  t = await createTestDatabase();
  originalUrl = process.env.DB_CONNECTION_URL!;
  const url = new URL(originalUrl);
  url.searchParams.set('options', `-c search_path=${t.schemaName}`);
  process.env.DB_CONNECTION_URL = url.toString();
});
beforeEach(async () => {
  await t.truncateAll(); react.mockReset();
  /* Save ids are random here, so the one-in-ten holdout is pinned off; the
     case about it pins it on. */
  setAskHoldoutForTests(() => false);
  /* Only the reaction is under test; every other job the save asks for waits. */
  setDefaultModelProviderForTests(provider as unknown as ModelProvider);
});
afterAll(async () => { setDefaultModelProviderForTests(null); setAskHoldoutForTests(null); process.env.DB_CONNECTION_URL = originalUrl; await t?.cleanup(); });

async function person(locale: 'en-US' | 'ko-KR' = 'en-US') {
  const [account] = await t.sql`INSERT INTO accounts(email) VALUES (${`react-${++sequence}@example.test`}) RETURNING id`;
  const [profile] = await t.sql`INSERT INTO profiles(account_id,type,name,preferred_locale) VALUES (${account.id},'human','Owner',${locale}) RETURNING id`;
  const profileId = profile.id as string;
  const authMiddleware: MiddlewareHandler<AuthEnv> = async (c, next) => {
    c.set('session', { sessionId: randomUUID(), account: { id: account.id as string, email: 'react@example.test' },
      profile: { id: profileId, accountId: account.id as string, type: 'human', name: 'Owner', preferredLocale: locale } });
    await next();
  };
  const app = new Hono<AuthEnv>();
  app.route('/api/inspirations', createInspirationsRoutes({ getDatabase: () => t.db as never, authMiddleware }));
  const saveWords = async (text: string) => {
    const response = await app.request('/api/inspirations', { method: 'POST', headers: { 'content-type': 'application/json', 'Idempotency-Key': randomUUID() }, body: JSON.stringify({ text }) });
    expect(response.status).toBe(201);
    return ((await response.json()) as { inspiration: { id: string } }).inspiration.id;
  };
  /* WHAT THE ROUTE SENDS, AND WHAT IS STORED (founder, 2026-12-26: the
     moment after a save shows the earlier save itself, or nothing). The
     route no longer sends the reaction's own line: `served` is its answer as
     it is. `reaction` puts the stored line and what it cites beside the
     route's phase and question, so every case below still holds the line
     that was written to the same checks as before. */
  const served = async (id: string) => (await app.request(`/api/inspirations/${id}/reaction`)).json() as Promise<{ phase: string; link?: { save: { id: string; words: string; photoId: string | null; savedAt: string }; why: string } | null; ask?: { question: string; options: string[] } | null }>;
  const reaction = async (id: string): Promise<{ phase: string; line?: string; connectsTo?: string[]; ask?: { question: string; options: string[] } | null }> => {
    const sent = await served(id);
    if (sent.phase !== 'ready') return sent;
    const stored = (await readSaveReaction(t.db as never, profileId, id))!;
    /* The question is the stored one: the route holds it back beside a link. */
    return { phase: sent.phase, line: stored.line, connectsTo: stored.connectsTo, ask: stored.ask };
  };
  return { profileId, app, saveWords, reaction, served };
}
async function save(profileId: string, text: string, at: string) {
  const [row] = await t.sql`INSERT INTO inspirations(profile_id,text,created_at) VALUES (${profileId},${text},${at}::timestamptz) RETURNING id`;
  await t.sql`UPDATE inspirations SET tender=false, tender_revision=(SELECT personal_revision FROM inspiration_revisions WHERE inspiration_id=${row.id}) WHERE id=${row.id}`;
  return row.id as string;
}
/** Run only the reaction jobs, as the worker would right after the save. */
async function runReactions() {
  await t.sql`UPDATE background_jobs SET run_after = now() + interval '1 day' WHERE type <> 'react_to_save'`;
  return drainBackgroundJobs({ limit: 5, now: new Date(Date.now() + 1000) });
}

/* 150 PEOPLE IN ONE HOUR (2026-12-30): a thought's job kept its place for ten more
   seconds, answering questions nobody had pressed, while others had no place at all. */
describe('what is written ahead gives way to anybody waiting', () => {
  it('says the thought and leaves its place; with nobody waiting the answers are written as before', async () => {
    const ahead = vi.fn(async () => ({ asks: [], answers: [] }));
    setDefaultModelProviderForTests({ ...provider, askNextQuestions: ahead } as unknown as ModelProvider);
    react.mockResolvedValue({ line: 'A one-chair studio. Small on purpose?', connectsTo: [], links: [], next: ['What would fit beside the one chair?', 'Who else would rent it by the hour?'] });
    const p = await person(), other = await person();
    const one = async () => {
      const id = await p.saveWords('A studio with one chair in it, rented by the hour.');
      await t.sql`UPDATE background_jobs SET run_after = now() + interval '1 day' WHERE profile_id = ${p.profileId} AND type <> 'react_to_save'`;
      await drainBackgroundJobs({ limit: 1, now: new Date(Date.now() + 1000) });
      expect(await p.reaction(id)).toMatchObject({ phase: 'ready', line: 'A one-chair studio. Small on purpose?' });
    };
    await t.sql`INSERT INTO background_jobs(profile_id,type,payload,run_after) VALUES (${other.profileId},'derive_signals','{}',now() - interval '1 second')`;
    await one();
    expect(ahead, 'a place was kept for answers while somebody waited').not.toHaveBeenCalled();
    /* Due for days and held for its search policy: no place would be given to it, so nobody waits. */
    await t.sql`UPDATE background_jobs SET payload = jsonb_build_object('embeddingPolicyWaitVersion', request_version::text) WHERE profile_id = ${other.profileId}`;
    await one();
    expect(ahead).toHaveBeenCalledTimes(1);
  });
});

describe('a save gets one line back', () => {
  /* Found by a measurement across a slow wire (2026-12-28): the save's other
     work held the person's memory for a moment as the line was written, and
     the line came fifteen seconds or more later, paid for twice. */
  it('a finished line waits a moment for the memory to be free, and is not asked for again', async () => {
    const p = await person(); let held: Promise<unknown> | null = null;
    react.mockImplementation(async () => {
      await new Promise<void>((locked, failed) => { held = t.sql.begin(async (tx) => {
        await tx`SELECT profile_id FROM generation_revisions WHERE profile_id=${p.profileId} FOR UPDATE`; locked();
        await new Promise((done) => setTimeout(done, 450));
      }); held.catch(failed); });
      return { line: 'A one-chair studio. Small on purpose?', connectsTo: [] };
    });
    const id = await p.saveWords('A studio with one chair in it, rented by the hour.');
    await runReactions(); await held;
    expect(react).toHaveBeenCalledTimes(1);
    expect(await p.reaction(id)).toMatchObject({ phase: 'ready', line: 'A one-chair studio. Small on purpose?' });
  });

  it('enqueues one single-attempt job with the save, writes the line, and the route serves it', async () => {
    const p = await person();
    react.mockResolvedValue({ line: 'A one-chair studio. Small on purpose?', connectsTo: [] });
    const id = await p.saveWords('A studio with one chair in it, rented by the hour.');
    const [job] = await t.sql`SELECT max_attempts, status FROM background_jobs WHERE type='react_to_save' AND payload->>'inspirationId'=${id}`;
    expect(job).toMatchObject({ max_attempts: 1, status: 'pending' });
    expect(await p.reaction(id)).toEqual({ phase: 'pending' });
    const pass = await runReactions();
    expect(pass.failed).toBe(0);
    expect(react).toHaveBeenCalledTimes(1);
    expect(react.mock.calls[0]![0].save.material).toContain('their words: A studio with one chair in it');
    expect(await p.reaction(id)).toEqual({ phase: 'ready', line: 'A one-chair studio. Small on purpose?', connectsTo: [], ask: null });
    /* The job keeps what the moment came to for the save (`save-moment.ts`,
       2026-12-26; in `save_moments` since migration 0130, no longer on the
       line's row): here nothing was read by meaning. */
    expect(await t.sql`SELECT outcome, linked_id, kept, shown_at, opened_at FROM save_moments WHERE inspiration_id=${id}`)
      .toEqual([{ outcome: 'none', linked_id: null, kept: false, shown_at: null, opened_at: null }]);
    expect((await t.sql`SELECT moment FROM save_reactions WHERE inspiration_id=${id}`)[0]!.moment, 'the 0128 column is no longer written').toBeNull();
  });

  it('keeps what the save is to them, held to their own words, and never shows it (2026-12-09)', async () => {
    const p = await person();
    react.mockResolvedValue({ line: 'Turned down the platform team. Depth again.', connectsTo: [], stance: 'did' });
    const chose = await p.saveWords('Turned down the platform-team offer. I keep choosing depth over breadth.');
    await runReactions();
    react.mockResolvedValue({ line: 'Wow, and the slow carpenter behind it.', anchor: 'wow', connectsTo: [], stance: 'did' });
    const link = await p.saveWords('wow https://example.com/slow-carpenter');
    await runReactions();
    const rows = await t.sql`SELECT inspiration_id, stance FROM save_reactions WHERE profile_id=${p.profileId}`;
    expect(Object.fromEntries(rows.map(row => [row.inspiration_id, row.stance]))).toEqual({ [chose]: 'did', [link]: 'admires' });
    expect(JSON.stringify(await p.reaction(chose))).not.toContain('did');
  });

  it('asks one question only when it passes, and one press keeps the pick as a reflection (founder, 2026-12-06)', async () => {
    const p = await person();
    react.mockResolvedValue({ line: 'A whole studio for one chair.', connectsTo: [], readings: ['The single chair', 'Renting by the hour'],
      ask: { question: 'The single chair, or renting it by the hour?', options: ['The single chair', 'Renting by the hour'] } });
    const id = await p.saveWords('A studio with one chair in it, rented by the hour.');
    await runReactions();
    expect(await p.reaction(id)).toEqual({ phase: 'ready', line: 'A whole studio for one chair.', connectsTo: [],
      ask: { question: 'The single chair, or renting it by the hour?', options: ['The single chair', 'Renting by the hour'] } });
    const answer = (pick: number) => p.app.request(`/api/inspirations/${id}/reaction/answer`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ pick }) });
    expect((await answer(5)).status).toBe(400);
    const first = await answer(1);
    expect(first.status).toBe(201);
    const [reflection] = await t.sql`SELECT question, answer, skipped FROM reflections WHERE inspiration_id=${id}`;
    expect(reflection).toEqual({ question: 'The single chair, or renting it by the hour? [The single chair / Renting by the hour]', answer: 'Renting by the hour', skipped: false });
    const [derive] = await t.sql`SELECT count(*)::int AS n FROM background_jobs WHERE type='derive_signals' AND payload->>'inspirationId'=${id} AND status='pending'`;
    expect(derive?.n).toBeGreaterThan(0);
    /* Answered once: closed, and a second press changes nothing. */
    expect(await p.reaction(id)).toEqual({ phase: 'ready', line: 'A whole studio for one chair.', connectsTo: [], ask: null });
    expect((await answer(0)).status).toBe(409);
    const [{ n }] = await t.sql`SELECT count(*)::int AS n FROM reflections WHERE inspiration_id=${id}`;
    expect(n).toBe(1);
  });

  /* RARITY IS CODE (journeys audit M3q): a question that passed its gate is
     still held back by the budget, and the readings are kept either way. */
  it('holds a passing question back when code says not now, and keeps the readings either way', async () => {
    const p = await person();
    const asking = { line: 'A whole studio for one chair.', connectsTo: [], readings: ['The single chair', 'Renting by the hour'],
      ask: { question: 'The single chair, or renting it by the hour?', options: ['The single chair', 'Renting by the hour'] } };
    react.mockResolvedValue(asking);
    const first = await p.saveWords('A studio with one chair in it, rented by the hour.');
    await runReactions();
    expect((await p.reaction(first) as { ask?: unknown }).ask).not.toBeNull();
    /* The very next save, minutes later: too soon after a question. */
    const second = await p.saveWords('Another studio, one chair, rented by the hour.');
    await runReactions();
    expect(await p.reaction(second)).toEqual({ phase: 'ready', line: 'A whole studio for one chair.', connectsTo: [], ask: null });
    const rows = await t.sql`SELECT inspiration_id, question, readings, ask_withheld FROM save_reactions WHERE profile_id=${p.profileId} ORDER BY created_at`;
    expect(rows.map(row => [row.inspiration_id, row.question !== null, row.readings, row.ask_withheld])).toEqual([
      [first, true, ['The single chair', 'Renting by the hour'], null],
      [second, false, ['The single chair', 'Renting by the hour'], 'spacing'],
    ]);
    /* In the holdout, never asked, and said so. */
    setAskHoldoutForTests(() => true);
    for (let i = 0; i < 6; i += 1) await save(p.profileId, `Filler save ${i}`, new Date(Date.now() - (i + 1) * 3600_000).toISOString());
    const third = await p.saveWords('A third studio with one chair, rented by the hour.');
    await runReactions();
    const [held] = await t.sql`SELECT question, ask_withheld FROM save_reactions WHERE inspiration_id=${third}`;
    expect(held).toEqual({ question: null, ask_withheld: 'holdout' });
  });

  it('asks nothing when the question fails its gate, and keeps the line', async () => {
    const p = await person();
    react.mockResolvedValue({ line: 'A whole studio for one chair.', connectsTo: [], readings: [],
      ask: { question: 'Why did you save the studio?', options: ['The chair', 'The hours'] } });
    const id = await p.saveWords('A studio with one chair in it, rented by the hour.');
    await runReactions();
    expect(await p.reaction(id)).toEqual({ phase: 'ready', line: 'A whole studio for one chair.', connectsTo: [], ask: null });
    expect((await p.app.request(`/api/inspirations/${id}/reaction/answer`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ pick: 0 }) })).status).toBe(409);
  });

  it('runs before the other work the same save asked for, since the bubble is waiting on it', async () => {
    const p = await person();
    react.mockResolvedValue({ line: 'A one-chair studio. Small on purpose?', connectsTo: [] });
    await save(p.profileId, 'An earlier studio.', '2026-11-01T12:00:00Z');
    const id = await p.saveWords('A studio with one chair in it, rented by the hour.');
    expect((await t.sql`SELECT type::text FROM background_jobs WHERE status='pending'`).map(row => row.type)).toEqual(expect.arrayContaining(['react_to_save', 'derive_signals']));
    const pass = await drainBackgroundJobs({ limit: 1, now: new Date(Date.now() + 1000) });
    expect(pass.claimed).toBe(1);
    expect(await p.reaction(id)).toMatchObject({ phase: 'ready' });
  });

  it('reads the last eight saves, newest first, with their dates, never one left out of memory', async () => {
    const p = await person();
    const older = [];
    for (let i = 0; i < 10; i += 1) older.push(await save(p.profileId, `Earlier save number ${i}`, `2026-10-${String(i + 10).padStart(2, '0')}T12:00:00Z`));
    await t.sql`UPDATE inspirations SET memory_excluded_at=now() WHERE id=${older[9]!}`;
    const now = await save(p.profileId, 'Leaving the studio job to build the app.', '2026-11-28T09:00:00Z');
    const loaded = await loadSaveReactionInput(t.db as never, p.profileId, now);
    expect(loaded?.input.recent.map(row => row.id)).toEqual(older.slice(1, 9).reverse());
    /* Six weeks back: old enough to have been forgotten, so it carries the
       words for when (an echo's words, never a date). */
    expect(loaded?.input.recent[0]).toEqual({ id: older[8], savedOn: '2026-10-18', excerpt: 'Earlier save number 8', ago: { en: 'about a month ago', ko: '한 달쯤 전' } });
    expect(loaded?.input.save.savedOn).toBe('2026-11-28');
  });

  it('keeps a grounded connection and its computed count', async () => {
    const p = await person();
    const a = await save(p.profileId, 'Thinking about leaving to build my own thing.', '2026-10-03T12:00:00Z');
    const b = await save(p.profileId, 'Quit notes from a founder who left to build.', '2026-10-20T12:00:00Z');
    const now = await save(p.profileId, 'Another founder story about leaving to build.', '2026-11-28T12:00:00Z');
    react.mockResolvedValue({ line: "Another one about leaving to build. That's the third.", connectsTo: [b, a] });
    expect(await writeSaveReaction(t.db as never, provider, { profileId: p.profileId, inspirationId: now })).toBe('written');
    expect(await p.reaction(now)).toEqual({ phase: 'ready', line: "Another one about leaving to build. That's the third.", connectsTo: [b, a], ask: null });
  });

  /* "Close to" opens the cited save (2026-11-30). The triggers already
     forget a line whose cited save is deleted or taken out of memory; the
     reads check again, so a citation that is not held now (here: written
     after the save left memory, and one naming no save at all) is never
     offered. The line keeps its words; the citation goes, in order. */
  it('never offers a cited save that is not held now', async () => {
    const p = await person();
    const b = await save(p.profileId, 'Quit notes from a founder who left to build.', '2026-10-20T12:00:00Z');
    const c = await save(p.profileId, 'A third story about leaving to build.', '2026-10-25T12:00:00Z');
    const now = await save(p.profileId, 'Another founder story about leaving to build.', '2026-11-28T12:00:00Z');
    await t.sql`UPDATE inspirations SET memory_excluded_at=now() WHERE id=${c}`;
    await t.sql`INSERT INTO save_reactions (profile_id, inspiration_id, line, connects_to) VALUES (${p.profileId}, ${now}, 'Another one about leaving to build.', ${[c, randomUUID(), b]}::uuid[])`;
    expect(await p.reaction(now)).toEqual({ phase: 'ready', line: 'Another one about leaving to build.', connectsTo: [b], ask: null });
    expect((await readUnsaidReactions(t.db as never, p.profileId, new Date('2026-11-28T13:00:00Z')))[0]?.connectsTo).toEqual([b]);
  });

  /* AN ECHO ACROSS TIME (founder, 2026-12-06: "time axis is sooo
     important"). The reaction sees beyond the last eight: an older save near
     this one by meaning is offered with how long ago in words. It may be said
     to have COME BACK only when nothing like it was saved in between while
     the person kept saving other things (the research's top-ranked moment);
     otherwise only that this sits close to it. */
  /* SEASON WORDS (founder, 2026-12-06): the device reports only which way the
     seasons run (`PATCH /api/auth/me/season`), and an echo then carries the
     season it was saved in; the line may say it in exactly those words. */
  it('names the season an echo was saved in, once the device has said which way the seasons run', async () => {
    const p = await person();
    const echo = await save(p.profileId, 'Cabin plans by the lake, one room and a stove.', '2026-07-12T12:00:00Z');
    for (let i = 0; i < 8; i += 1) await save(p.profileId, `Unrelated save ${i}`, `2026-10-${String(2 + i * 4).padStart(2, '0')}T12:00:00Z`);
    const now = await save(p.profileId, 'Tiny cabin with one room and a wood stove.', '2026-11-28T12:00:00Z');
    const quiet = async () => ({ older: [{ id: echo, createdAt: new Date('2026-07-12T12:00:00Z') }], near: [{ id: echo, createdAt: new Date('2026-07-12T12:00:00Z') }] });
    expect((await loadSaveReactionInput(t.db as never, p.profileId, now, quiet))?.input.echoes?.[0]?.season, 'no zone, no season').toBeUndefined();

    const app = new Hono<AuthEnv>();
    app.use('*', async (c, next) => { c.set('session', { sessionId: randomUUID(), account: { id: randomUUID(), email: 'season@example.test' },
      profile: { id: p.profileId, accountId: randomUUID(), type: 'human', name: 'Owner', preferredLocale: 'en-US' } }); await next(); });
    app.patch('/season', seasonHandler);
    const report = (body: unknown) => app.request('/season', { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    expect((await report({ seasonZone: 'Asia/Seoul' })).status, 'a time zone is refused, never stored').toBe(400);
    expect((await report({ seasonZone: 'south', timeZone: 'Australia/Sydney' })).status).toBe(400);
    expect((await report({ seasonZone: 'north' })).status).toBe(204);
    expect((await t.sql`SELECT season_zone FROM profiles WHERE id=${p.profileId}`)[0]!.season_zone).toBe('north');

    expect((await loadSaveReactionInput(t.db as never, p.profileId, now, quiet))?.input.echoes?.[0]?.season).toEqual({ en: 'in the summer', ko: '여름에' });
    react.mockResolvedValue({ line: 'A one room cabin again, like the one you kept in the summer.', connectsTo: [echo] });
    expect(await writeSaveReaction(t.db as never, provider, { profileId: p.profileId, inspirationId: now, findEchoes: quiet })).toBe('written');
    expect((await p.reaction(now)).line).toBe('A one room cabin again, like the one you kept in the summer.');

    expect((await report({ seasonZone: 'south' })).status).toBe(204);
    expect((await loadSaveReactionInput(t.db as never, p.profileId, now, quiet))?.input.echoes?.[0]?.season).toEqual({ en: 'in the winter', ko: '겨울에' });
  });

  it('offers an older save beyond the eight as an echo, and says it came back only when the subject went quiet in between', async () => {
    const p = await person();
    const echo = await save(p.profileId, 'Cabin plans by the lake, one room and a stove.', '2026-09-20T12:00:00Z');
    const fresh = await save(p.profileId, 'A cabin on a cliff, built in one room.', '2026-11-20T12:00:00Z');
    for (let i = 0; i < 8; i += 1) await save(p.profileId, `Unrelated save ${i}`, `2026-10-${String(2 + i * 4).padStart(2, '0')}T12:00:00Z`);
    const now = await save(p.profileId, 'Tiny cabin with one room and a wood stove.', '2026-11-28T12:00:00Z');
    const at = (iso: string) => new Date(iso);
    /* Last week's cabin sits near too: the subject never went quiet. */
    const fedInBetween = vi.fn(async () => ({ older: [{ id: echo, createdAt: at('2026-09-20T12:00:00Z') }],
      near: [{ id: fresh, createdAt: at('2026-11-20T12:00:00Z') }, { id: echo, createdAt: at('2026-09-20T12:00:00Z') }] }));
    const loaded = await loadSaveReactionInput(t.db as never, p.profileId, now, fedInBetween);
    expect(fedInBetween).toHaveBeenCalledWith(expect.objectContaining({ savedBefore: at('2026-11-07T12:00:00Z') }));
    expect(loaded?.input.echoes).toEqual([{ id: echo, ago: { en: 'a couple of months ago', ko: '두어 달 전' }, excerpt: 'Cabin plans by the lake, one room and a stove.', cameBack: false }]);
    expect(loaded?.input.recent.map(row => row.id)).not.toContain(echo);
    react.mockResolvedValue({ line: 'The one room cabin is back, like the one you saved a couple of months ago.', connectsTo: [echo] });
    expect(await writeSaveReaction(t.db as never, provider, { profileId: p.profileId, inspirationId: now, findEchoes: fedInBetween })).toBe('refused');

    /* Nothing like it since September, and plenty else saved: it came back. */
    await t.sql`DELETE FROM inspirations WHERE id=${fresh}`;
    const wentQuiet = async () => ({ older: [{ id: echo, createdAt: at('2026-09-20T12:00:00Z') }], near: [{ id: echo, createdAt: at('2026-09-20T12:00:00Z') }] });
    expect((await loadSaveReactionInput(t.db as never, p.profileId, now, wentQuiet))?.input.echoes?.[0]?.cameBack).toBe(true);
    expect(await writeSaveReaction(t.db as never, provider, { profileId: p.profileId, inspirationId: now, findEchoes: wentQuiet })).toBe('written');
    expect(await p.reaction(now)).toEqual({ phase: 'ready', line: 'The one room cabin is back, like the one you saved a couple of months ago.', connectsTo: [echo], ask: null });
  });

  it('drops a sentence that says how long ago in words of its own, or claims a return that was not one', async () => {
    const p = await person();
    const echo = await save(p.profileId, 'Cabin plans by the lake, one room and a stove.', '2026-09-20T12:00:00Z');
    for (let i = 0; i < 8; i += 1) await save(p.profileId, `Unrelated save ${i}`, `2026-10-${String(2 + i * 4).padStart(2, '0')}T12:00:00Z`);
    const now = await save(p.profileId, 'Tiny cabin with one room and a wood stove.', '2026-11-28T12:00:00Z');
    const found = [{ id: echo, createdAt: new Date('2026-09-20T12:00:00Z') }];
    const loaded = (await loadSaveReactionInput(t.db as never, p.profileId, now, async () => ({ older: found, near: found })))!;
    const gate = (line: string, connectsTo: string[], echoes = loaded.input.echoes) => gateSaveReaction({ line, anchor: 'cabin', connectsTo },
      { ground: loaded.ground, recent: loaded.input.recent, echoes, earlierCount: 1 });
    /* What it cites stays while the line still names something of that save
       (2026-12-28): the thought joins the two. */
    expect(gate('A cabin with one room. You saved one a year ago.', [echo])).toEqual({ line: 'A cabin with one room.', connectsTo: [echo] });
    expect(gate('A cabin with one room. You saved one months ago.', [])).toEqual({ line: 'A cabin with one room.', connectsTo: [] });
    expect(gate('The cabin came back from a couple of months ago.', [echo])).toEqual({ line: 'The cabin came back from a couple of months ago.', connectsTo: [echo] });
    /* An echo that was not a return keeps the weaker, true claim only. */
    const notReturned = loaded.input.echoes!.map(row => ({ ...row, cameBack: false }));
    expect(gate('A cabin with one room. It came back from a couple of months ago.', [echo], notReturned)).toEqual({ line: 'A cabin with one room.', connectsTo: [echo] });
    expect(gate('This cabin sits close to one from a couple of months ago.', [echo], notReturned)).toEqual({ line: 'This cabin sits close to one from a couple of months ago.', connectsTo: [echo] });
    /* With no search at all, nothing older is offered and the line is written from the recent saves. */
    expect((await loadSaveReactionInput(t.db as never, p.profileId, now))?.input.echoes).toEqual([]);
  });

  /* Few saves yet: the old one is among the recent ones, and it may still
     be said to sit close to the one from then, in the same words (not to
     have come back: too little was saved to tell a return). */
  it('gives a recent save older than a forgetting the same words for when', async () => {
    const p = await person();
    const old = await save(p.profileId, 'Cabin plans by the lake, one room and a stove.', '2026-09-20T12:00:00Z');
    const near = await save(p.profileId, 'A wood stove in a small kitchen.', '2026-11-25T12:00:00Z');
    const now = await save(p.profileId, 'Tiny cabin with one room and a wood stove.', '2026-11-28T12:00:00Z');
    const loaded = (await loadSaveReactionInput(t.db as never, p.profileId, now))!;
    expect(loaded.input.recent).toEqual([
      { id: near, savedOn: '2026-11-25', excerpt: 'A wood stove in a small kitchen.' },
      { id: old, savedOn: '2026-09-20', excerpt: 'Cabin plans by the lake, one room and a stove.', ago: { en: 'a couple of months ago', ko: '두어 달 전' } },
    ]);
    expect(gateSaveReaction({ line: 'The cabin sits close to one from a couple of months ago.', anchor: 'cabin', connectsTo: [old] },
      { ground: loaded.ground, recent: loaded.input.recent, echoes: loaded.input.echoes, earlierCount: 2 })?.connectsTo).toEqual([old]);
  });

  it('drops an invented count but keeps the rest of the line', async () => {
    const p = await person();
    const a = await save(p.profileId, 'Thinking about leaving to build my own thing.', '2026-10-03T12:00:00Z');
    const now = await save(p.profileId, 'A founder story about leaving to build.', '2026-11-28T12:00:00Z');
    react.mockResolvedValue({ line: "Another one about leaving to build. That's the third.", connectsTo: [a] });
    expect(await writeSaveReaction(t.db as never, provider, { profileId: p.profileId, inspirationId: now })).toBe('written');
    expect((await p.reaction(now)).line).toBe('Another one about leaving to build.');
  });

  it.each([
    ['a dash as punctuation', { line: 'A one-chair studio — small on purpose?', connectsTo: [] }],
    ['a spaced hyphen', { line: 'A one-chair studio - small on purpose?', connectsTo: [] }],
    ['a generic line', { line: 'Nice find!', connectsTo: [] }],
    ['a line with none of the save\'s nouns', { line: 'What a lovely thing to keep. Tell me more?', connectsTo: [] }],
    ['a horoscope', { line: 'You are someone who values small studios.', connectsTo: [] }],
    ['"note" in copy', { line: 'A studio note. Small on purpose?', connectsTo: [] }],
    ['a recurrence with nothing cited', { line: 'Another studio again.', connectsTo: [] }],
    ['an id that is not a recent save', { line: 'Small studio again?', connectsTo: [randomUUID()] }],
    ['too long', { line: `A studio with one chair, ${'and a very long trailing thought about it '.repeat(3)}?`, connectsTo: [] }],
  ])('refuses %s, and the bubble keeps "Saved"', async (_name, result) => {
    const p = await person();
    react.mockResolvedValue(result);
    const id = await p.saveWords('A studio with one chair in it, rented by the hour.');
    const pass = await runReactions();
    expect(pass.failed).toBe(0);
    expect(await p.reaction(id)).toEqual({ phase: 'none' });
    expect(await t.sql`SELECT 1 FROM save_reactions`).toHaveLength(0);
  });

  it('refuses a connection to the save itself or to someone else\'s save', async () => {
    const p = await person(), q = await person();
    const theirs = await save(q.profileId, 'A studio with two chairs.', '2026-11-01T12:00:00Z');
    const id = await save(p.profileId, 'A studio with one chair.', '2026-11-28T12:00:00Z');
    for (const connectsTo of [[id], [theirs]]) {
      react.mockResolvedValueOnce({ line: 'Another studio with chairs?', connectsTo });
      expect(await writeSaveReaction(t.db as never, provider, { profileId: p.profileId, inspirationId: id })).toBe('refused');
    }
  });

  /* NEW RULING (2026-12-31): until then every job this old ended with no thought. When a hall of 150
     saved three things each in one minute, 342 of the 450 did, and 42 people had none at all. */
  describe('too late for anyone to be watching', () => {
    const late = (minutes: number) => t.sql`UPDATE background_jobs SET created_at = now() - ${minutes} * interval '1 minute', run_after = now() - ${minutes} * interval '1 minute' WHERE type='react_to_save' AND status='pending'`;
    const LINE = 'A one-chair studio. Small on purpose?';
    it('it still gets its thought, once, for their next visit, with no answers written ahead', async () => {
      const p = await person(), ahead = vi.fn(async () => ({ asks: [], answers: [] }));
      setDefaultModelProviderForTests({ ...provider, askNextQuestions: ahead } as unknown as ModelProvider);
      react.mockResolvedValue({ line: LINE, connectsTo: [], links: [], next: ['What would fit beside the one chair?', 'Who else would rent it by the hour?'] });
      const id = await p.saveWords('A studio with one chair in it, rented by the hour.');
      await late(50);
      expect((await runReactions()).failed).toBe(0);
      expect(await p.reaction(id)).toMatchObject({ phase: 'ready', line: LINE });
      expect((await readUnsaidReactions(t.db as never, p.profileId)).map(row => row.inspirationId)).toEqual([id]);
      expect(ahead, 'nobody is there to press').not.toHaveBeenCalled();
      await late(50); await runReactions();
      expect(react, 'paid for twice').toHaveBeenCalledTimes(1);
    });

    it('nobody gets a second before everybody has one', async () => {
      const p = await person(), other = await person();
      react.mockResolvedValue({ line: LINE, connectsTo: [] });
      for (const words of ['A studio with one chair in it.', 'A studio with one chair and a stove.', 'A studio with one chair by the door.']) await p.saveWords(words);
      await late(12);
      const theirs = await other.saveWords('A studio with one chair, and a lamp.'); await t.sql`UPDATE background_jobs SET created_at = now() - interval '11 minutes', run_after = now() - interval '11 minutes' WHERE type='react_to_save' AND profile_id = ${other.profileId}`;
      await t.sql`UPDATE background_jobs SET run_after = now() + interval '1 day' WHERE type <> 'react_to_save'`;
      for (let turn = 0; turn < 2; turn += 1) await drainBackgroundJobs({ limit: 1, now: new Date(Date.now() + 1000) });
      expect(await t.sql`SELECT count(*)::int AS n FROM save_reactions GROUP BY profile_id`).toEqual([{ n: 1 }, { n: 1 }]);
      expect(await other.reaction(theirs)).toMatchObject({ phase: 'ready' });
    });

    it('past an hour only the last thing they saved does, and nothing older than a day', async () => {
      const p = await person(), other = await person();
      react.mockResolvedValue({ line: LINE, connectsTo: [] });
      const first = await p.saveWords('A studio with one chair in it, rented by the hour.'), last = await p.saveWords('A studio with one chair in it, and a stove.');
      const old = await other.saveWords('A studio with one chair, and a lamp.');
      await t.sql`UPDATE inspirations SET created_at = now() - interval '25 hours' WHERE id = ${old}`;
      await late(90); expect((await runReactions()).failed).toBe(0);
      expect(react).toHaveBeenCalledTimes(1);
      expect(await p.reaction(first)).toEqual({ phase: 'none' }); expect(await other.reaction(old)).toEqual({ phase: 'none' });
      expect(await p.reaction(last)).toMatchObject({ phase: 'ready', line: LINE });
    });

    it('one that failed is not asked for again', async () => {
      const p = await person();
      react.mockRejectedValue(new Error('synthetic provider failure'));
      await p.saveWords('A studio with one chair in it, rented by the hour.');
      await late(11); await runReactions(); await late(30); await runReactions();
      expect(react).toHaveBeenCalledTimes(1);
    });

    it('a picture saved now is read before everybody has had all their late thoughts', async () => {
      react.mockResolvedValue({ line: LINE, connectsTo: [] });
      for (let n = 0; n < 2; n += 1) { const p = await person(); for (const words of ['A studio with one chair in it.', 'A studio with one chair and a stove.', 'A studio with one chair by the door.']) await p.saveWords(words); }
      await late(20);
      const now = await person(), picture = await save(now.profileId, '', new Date().toISOString());
      await enqueueSaveReaction(now.profileId, picture, t.db as never, { waitingForRead: true });
      await t.sql`UPDATE background_jobs SET run_after = now() + interval '1 day' WHERE type <> 'react_to_save'`;
      await t.sql`INSERT INTO background_jobs(profile_id,type,payload) VALUES (${now.profileId},'enrich_attachment',${JSON.stringify({ inspirationId: picture, attachmentId: randomUUID() })}::text::jsonb)`;
      for (let turn = 0; turn < 3; turn += 1) await drainBackgroundJobs({ limit: 1, now: new Date(Date.now() + 1000) });
      expect(await t.sql`SELECT count(*)::int AS n FROM background_jobs WHERE type = 'enrich_attachment' AND started_at IS NOT NULL`, 'it waited behind six late thoughts').toEqual([{ n: 1 }]);
    });

    it('the newest thing they saved goes first the next day, though an older one was thought of after it', async () => {
      const p = await person();
      react.mockResolvedValue({ line: LINE, connectsTo: [] });
      const older = await p.saveWords('A studio with one chair in it.'); await late(40);
      const newest = await p.saveWords('A studio with one chair and a stove.');
      await t.sql`UPDATE inspirations SET created_at = now() - interval '40 minutes' WHERE id = ${older}`;
      await t.sql`UPDATE background_jobs SET run_after = now() + interval '1 day' WHERE type <> 'react_to_save'`;
      for (let turn = 0; turn < 2; turn += 1) await drainBackgroundJobs({ limit: 1, now: new Date(Date.now() + 1000) });
      expect(await t.sql`SELECT inspiration_id AS id FROM save_reactions ORDER BY created_at`).toEqual([{ id: newest }, { id: older }]);
      expect((await readUnsaidReactions(t.db as never, p.profileId, new Date(), new Date(Date.now() + 1000))).map(row => row.inspirationId)).toEqual([newest, older]);
    });

    it('and what is painful gets none, late as ever', async () => {
      const p = await person();
      react.mockResolvedValue({ line: LINE, connectsTo: [] });
      const plain = await p.saveWords('죽고 싶어'), judged = await p.saveWords('A studio with one chair in it, kept as it was.');
      await t.sql`UPDATE inspirations SET tender = true, tender_revision = (SELECT personal_revision FROM inspiration_revisions WHERE inspiration_id = ${judged}) WHERE id = ${judged}`;
      await late(20); await runReactions();
      expect(react).not.toHaveBeenCalled();
      expect(await t.sql`SELECT inspiration_id FROM save_reactions WHERE inspiration_id IN (${plain}, ${judged})`).toHaveLength(0);
    });
  });

  it('leaves "Saved" when the model fails, without a retry', async () => {
    const p = await person();
    react.mockRejectedValue(new Error('synthetic provider failure'));
    const id = await p.saveWords('A studio with one chair in it.');
    await runReactions();
    const again = await drainBackgroundJobs({ limit: 5, now: new Date(Date.now() + 60 * 60 * 1000) });
    expect(again.claimed).toBe(0);
    expect(react).toHaveBeenCalledTimes(1);
    expect(await p.reaction(id)).toEqual({ phase: 'none' });
  });

  it('asks once more at once when the connection drops or the provider says come back, and the line still lands (2026-12-11)', async () => {
    const p = await person();
    react.mockRejectedValueOnce(new TypeError('fetch failed'))
      .mockResolvedValueOnce({ line: 'A one-chair studio. Small on purpose?', connectsTo: [] });
    const id = await p.saveWords('A studio with one chair in it, rented by the hour.');
    await runReactions();
    expect(react).toHaveBeenCalledTimes(2);
    expect(await p.reaction(id)).toMatchObject({ phase: 'ready', line: 'A one-chair studio. Small on purpose?' });

    react.mockReset();
    react.mockRejectedValueOnce(new OpenRouterHttpError('busy', 503))
      .mockResolvedValueOnce({ line: 'Two chairs now. Room for a guest?', connectsTo: [] });
    const second = await p.saveWords('A second chair for the studio, for a guest.');
    await runReactions();
    expect(react).toHaveBeenCalledTimes(2);
    expect(await p.reaction(second)).toMatchObject({ phase: 'ready' });
  });

  it('asks only once more: a second drop leaves "Saved"', async () => {
    const p = await person();
    react.mockRejectedValue(new TypeError('fetch failed'));
    const id = await p.saveWords('A studio with one chair in it.');
    await runReactions();
    expect(react).toHaveBeenCalledTimes(2);
    expect(await p.reaction(id)).toEqual({ phase: 'none' });
  });

  it('tells a passing failure from one that would fail the same way again', () => {
    expect(transientReactionFailure(new TypeError('fetch failed'))).toBe(true);
    expect(transientReactionFailure(new OpenRouterHttpError('rate', 429))).toBe(true);
    expect(transientReactionFailure(new OpenRouterHttpError('down', 502))).toBe(true);
    expect(transientReactionFailure(new OpenRouterHttpError('bad request', 400))).toBe(false);
    expect(transientReactionFailure(new OpenRouterHttpError('no credit', 402))).toBe(false);
    expect(transientReactionFailure(new TypeError("Cannot read properties of undefined (reading 'line')"))).toBe(false);
    expect(transientReactionFailure(Object.assign(new Error('Model request timed out after 90000ms'), { name: 'ModelRequestTimeoutError' }))).toBe(false);
  });

  it('decides at save time, and a save with something to read waits for it instead of asking now', async () => {
    const p = await person();
    const response = await p.app.request('/api/inspirations', { method: 'POST', headers: { 'content-type': 'application/json', 'Idempotency-Key': randomUUID() },
      body: JSON.stringify({ text: '', attachments: [{ type: 'link', url: 'https://example.test/a' }] }) });
    expect(response.status).toBe(201);
    expect(await t.sql`SELECT payload->>'waitingForRead' AS waiting, run_after > now() + interval '1 hour' AS later FROM background_jobs WHERE type='react_to_save'`)
      .toEqual([{ waiting: 'true', later: true }]);
    await runReactions();
    expect(react).not.toHaveBeenCalled();
  });

  /* 1 (code review round 3): only the person at the app, on their own wall.
     An agent session sending source "app", and a keeper key, never react. */
  it('never reacts to a save by an agent session sending source "app", or by a keeper key', async () => {
    const p = await person();
    const [agent] = await t.sql`INSERT INTO profiles(account_id,type,name) SELECT account_id,'agent','Helper' FROM profiles WHERE id=${p.profileId} RETURNING id, account_id`;
    for (const session of [
      { profile: { id: agent.id as string, accountId: agent.account_id as string, type: 'agent', name: 'Helper', preferredLocale: 'en-US' } },
      { profile: { id: p.profileId, accountId: agent.account_id as string, type: 'human', name: 'Owner', preferredLocale: 'en-US' }, keyScoped: true },
    ]) {
      const app = new Hono<AuthEnv>();
      app.route('/api/inspirations', createInspirationsRoutes({ getDatabase: () => t.db as never, authMiddleware: async (c, next) => {
        c.set('session', { sessionId: randomUUID(), account: { id: agent.account_id as string, email: 'react@example.test' }, ...session } as never); await next(); } }));
      const response = await app.request('/api/inspirations', { method: 'POST', headers: { 'content-type': 'application/json', 'Idempotency-Key': randomUUID() },
        body: JSON.stringify({ text: 'A studio with one chair in it.', source: 'app' }) });
      expect(response.status, JSON.stringify(session)).toBe(201);
    }
    expect(await t.sql`SELECT 1 FROM background_jobs WHERE type='react_to_save'`).toHaveLength(0);
  });

  it('forgets the line when the save\'s words change, or a save it connected to goes', async () => {
    const p = await person();
    const a = await save(p.profileId, 'A studio with two chairs.', '2026-11-01T12:00:00Z');
    const id = await save(p.profileId, 'A studio with one chair.', '2026-11-28T12:00:00Z');
    react.mockResolvedValue({ line: 'Another studio, one chair this time?', connectsTo: [a] });
    await writeSaveReaction(t.db as never, provider, { profileId: p.profileId, inspirationId: id });
    expect(await t.sql`SELECT 1 FROM save_reactions`).toHaveLength(1);
    await t.sql`DELETE FROM inspirations WHERE id=${a}`;
    expect(await t.sql`SELECT 1 FROM save_reactions`).toHaveLength(0);
    react.mockResolvedValue({ line: 'One chair. Small on purpose?', connectsTo: [] });
    await writeSaveReaction(t.db as never, provider, { profileId: p.profileId, inspirationId: id });
    await t.sql`UPDATE inspirations SET text='A studio with no chairs.' WHERE id=${id}`;
    expect(await t.sql`SELECT 1 FROM save_reactions`).toHaveLength(0);
  });

  it('does not write a line about words the person changed while it was being written', async () => {
    const p = await person();
    const id = await save(p.profileId, 'A studio with one chair.', '2026-11-28T12:00:00Z');
    react.mockImplementation(async () => { await t.sql`UPDATE inspirations SET text='A garden.' WHERE id=${id}`; return { line: 'One chair. Small on purpose?', connectsTo: [] }; });
    expect(await writeSaveReaction(t.db as never, provider, { profileId: p.profileId, inspirationId: id })).toBe('skipped');
  });
});

/* Past the hour's starts (2026-12-29): the thought is put off for most of an hour, and home stood over its lights as if it were being written. */
describe('a thought put off past the time anyone waits', () => {
  const spend = (profileId: string, count: number) => t.sql`INSERT INTO background_job_runs(account_id,job_id,attempt,started_at)
    SELECT (SELECT account_id FROM profiles WHERE id=${profileId}),gen_random_uuid(),1,now()-interval '10 minutes' FROM generate_series(1,${count})`;
  it('is said to be for later, and is written and said once there is room, for that person alone', async () => {
    const p = await person(), other = await person();
    react.mockResolvedValue({ line: 'A one-chair studio. Small on purpose?', connectsTo: [] });
    await spend(p.profileId, 60);
    const id = await p.saveWords('A studio with one chair in it, rented by the hour.'), theirs = await other.saveWords('A studio with a stove in it.');
    expect(await p.served(id), 'it is only due, and nothing is known yet').toEqual({ phase: 'pending' });
    await drainBackgroundJobs({ limit: 5, now: new Date(Date.now() + 1000) });
    expect(await p.served(id)).toEqual({ phase: 'pending', later: true });
    expect(await other.served(theirs), 'one person\'s hour put off another\'s thought').not.toHaveProperty('later');
    expect((await p.app.request(`/api/inspirations/${theirs}/reaction`)).status).toBe(404);
    await drainBackgroundJobs({ limit: 5, now: new Date(Date.now() + 51 * 60_000) });
    expect(await p.reaction(id)).toMatchObject({ phase: 'ready', line: 'A one-chair studio. Small on purpose?' });
    expect((await readUnsaidReactions(t.db as never, p.profileId)).map(row => row.inspirationId)).toEqual([id]);
  });
  it('with something to read first it is the read that says so, never the day its own date is out', async () => {
    const p = await person();
    const id = await save(p.profileId, '', new Date().toISOString());
    await enqueueSaveReaction(p.profileId, id, t.db as never, { waitingForRead: true });
    const [read] = await t.sql`INSERT INTO background_jobs(profile_id,type,payload,status,run_after) VALUES (${p.profileId},'enrich_attachment',${JSON.stringify({ inspirationId: id, attachmentId: randomUUID() })}::text::jsonb,'pending',now()) RETURNING id`;
    expect(await p.served(id)).toEqual({ phase: 'pending' });
    await t.sql`UPDATE background_jobs SET run_after=now()+interval '40 minutes' WHERE id=${read!.id}`;
    expect(await p.served(id)).toEqual({ phase: 'pending', later: true });
  });
});

describe('a screenshot or a link saved without words', () => {
  async function wordless(profileId: string, attachments: Array<{ type: 'image' | 'link'; url: string }>) {
    const [row] = await t.sql`INSERT INTO inspirations(profile_id,text) VALUES (${profileId},'') RETURNING id`;
    const ids: string[] = [];
    for (const item of attachments) {
      const [a] = await t.sql`INSERT INTO attachments(profile_id,inspiration_id,type,url,s3_key,content_type,enrichment_status)
        VALUES (${profileId},${row.id},${item.type},${item.url},${item.type === 'image' ? `owned/${randomUUID()}.png` : null},${item.type === 'image' ? 'image/png' : null},'pending') RETURNING id`;
      ids.push(a.id as string);
    }
    /* What the capture decided for the person at the app on their own
       wall: a reaction waiting for the read. */
    await enqueueSaveReaction(profileId, row.id as string, t.db as never, { waitingForRead: true });
    return { id: row.id as string, attachmentIds: ids };
  }
  const screenshot = async () => ({ result: { status: 'ready' as const, kind: 'image_description' as const, reason: null,
    text: 'Words: Rent a studio with one chair. Work alone.\nImage: A phone screenshot of a post with a small white room.' } });
  const page = async () => ({ result: { status: 'ready' as const, kind: 'page_body' as const, reason: null, text: 'A guide to renting a tiny studio by the hour.' },
    link: { title: 'The one chair studio', hostname: 'example.test', siteName: 'Example' } });
  /* A job that has been asked (not one still waiting for its read). */
  const jobs = async (id: string) => t.sql`SELECT status::text FROM background_jobs WHERE type='react_to_save' AND payload->>'inspirationId'=${id} AND NOT (payload ? 'waitingForRead')`;

  it('asks once the picture is read, and reacts to its words, not a raw quote of them', async () => {
    const p = await person();
    const s = await wordless(p.profileId, [{ type: 'image', url: 'synthetic-photo' }]);
    expect(await jobs(s.id), 'asked before anything was read').toHaveLength(0);
    await enrichAttachment(s.attachmentIds[0]!, { db: t.db as never, readAttachment: screenshot });
    expect(await jobs(s.id)).toEqual([{ status: 'pending' }]);
    react.mockResolvedValue({ line: 'A studio with one chair. Wanting to work alone?', connectsTo: [] });
    await runReactions();
    expect(react.mock.calls[0]![0].save.material).toContain('image words: Rent a studio with one chair');
    expect(await p.reaction(s.id)).toEqual({ phase: 'ready', line: 'A studio with one chair. Wanting to work alone?', connectsTo: [], ask: null });
  });

  it('asks once the link is read, from its title and page', async () => {
    const p = await person();
    const s = await wordless(p.profileId, [{ type: 'link', url: 'https://example.test/studio' }]);
    await enrichAttachment(s.attachmentIds[0]!, { db: t.db as never, readAttachment: page });
    react.mockResolvedValue({ line: 'A tiny studio by the hour. Thinking of one?', connectsTo: [] });
    await runReactions();
    expect(react.mock.calls[0]![0].save.material).toContain('link: The one chair studio (example.test)');
    expect((await p.reaction(s.id)).line).toBe('A tiny studio by the hour. Thinking of one?');
  });

  it('waits for the last of several attachments, and never asks twice', async () => {
    const p = await person();
    const s = await wordless(p.profileId, [{ type: 'image', url: 'a' }, { type: 'link', url: 'https://example.test/b' }]);
    await enrichAttachment(s.attachmentIds[0]!, { db: t.db as never, readAttachment: screenshot });
    expect(await jobs(s.id), 'asked while the link was still being read').toHaveLength(0);
    await enrichAttachment(s.attachmentIds[1]!, { db: t.db as never, readAttachment: page });
    react.mockResolvedValue({ line: 'One chair, by the hour. Work alone?', connectsTo: [] });
    await runReactions();
    expect(await p.reaction(s.id)).toMatchObject({ phase: 'ready' });
    /* A later read (a retried attachment) finds the line and spends nothing. */
    expect(await writeSaveReaction(t.db as never, provider, { profileId: p.profileId, inspirationId: s.id })).toBe('skipped');
    expect(react).toHaveBeenCalledTimes(1);
  });

  it('holds a screenshot\'s line to the same gates, against what was read off it', async () => {
    const p = await person();
    const s = await wordless(p.profileId, [{ type: 'image', url: 'synthetic-photo' }]);
    await enrichAttachment(s.attachmentIds[0]!, { db: t.db as never, readAttachment: screenshot });
    react.mockResolvedValue({ line: 'A lovely thing to keep. Tell me more?', connectsTo: [] });
    await runReactions();
    expect(await p.reaction(s.id)).toEqual({ phase: 'none' });
  });

  it('spends nothing when nothing could be read off a picture', async () => {
    const p = await person();
    const s = await wordless(p.profileId, [{ type: 'image', url: 'synthetic-photo' }]);
    await enrichAttachment(s.attachmentIds[0]!, { db: t.db as never, readAttachment: async () => ({ result: { status: 'unavailable' as const, reason: 'unreadable' } }) });
    await runReactions();
    expect(react).not.toHaveBeenCalled();
    expect(await t.sql`SELECT 1 FROM save_reactions`).toHaveLength(0);
  });

  /* A CAPTIONED save with something still to read is answered after the
     read, so the line sees the picture or page too (code review). */
  it('answers a captioned save with a link after the read, not at save time', async () => {
    const p = await person();
    const response = await p.app.request('/api/inspirations', { method: 'POST', headers: { 'content-type': 'application/json', 'Idempotency-Key': randomUUID() },
      body: JSON.stringify({ text: 'My next room', attachments: [{ type: 'link', url: 'https://example.test/studio' }] }) });
    expect(response.status).toBe(201);
    const id = ((await response.json()) as { inspiration: { id: string; attachments: Array<{ id: string }> } }).inspiration;
    expect(await jobs(id.id), 'it reacted before the link was read').toHaveLength(0);
    expect(await p.reaction(id.id), 'a line is still coming while the link is read').toEqual({ phase: 'pending' });
    await enrichAttachment(id.attachments[0]!.id, { db: t.db as never, readAttachment: page });
    react.mockResolvedValue({ line: 'A tiny studio by the hour. Your next room?', connectsTo: [] });
    await runReactions();
    expect(react.mock.calls[0]![0].save.material).toContain('their words: My next room');
    expect(react.mock.calls[0]![0].save.material).toContain('link: The one chair studio');
    expect((await p.reaction(id.id)).line).toBe('A tiny studio by the hour. Your next room?');
  });

  it('says "none" once nothing more is coming for a picture it could not read', async () => {
    const p = await person();
    const s = await wordless(p.profileId, [{ type: 'image', url: 'synthetic-photo' }]);
    expect(await p.reaction(s.id)).toEqual({ phase: 'pending' });
    await enrichAttachment(s.attachmentIds[0]!, { db: t.db as never, readAttachment: async () => ({ result: { status: 'unavailable' as const, reason: 'unreadable' } }) });
    await runReactions();
    expect(react).not.toHaveBeenCalled();
    expect(await p.reaction(s.id)).toEqual({ phase: 'none' });
  });

  /* FORGETTING (code review): what the line saw changed, so it goes. */
  it('forgets a screenshot\'s line when its words are corrected, and a line when an answer is edited', async () => {
    const p = await person();
    const s = await wordless(p.profileId, [{ type: 'image', url: 'synthetic-photo' }]);
    await enrichAttachment(s.attachmentIds[0]!, { db: t.db as never, readAttachment: screenshot });
    react.mockResolvedValue({ line: 'A studio with one chair. Wanting to work alone?', connectsTo: [] });
    await runReactions();
    expect(await p.reaction(s.id)).toMatchObject({ phase: 'ready' });
    await t.sql`UPDATE attachments SET transcript_correction='Rent a garden plot.', transcript_revision=transcript_revision+1 WHERE id=${s.attachmentIds[0]!}`;
    expect(await t.sql`SELECT 1 FROM save_reactions WHERE inspiration_id=${s.id}`, 'the corrected screenshot kept its old line').toHaveLength(0);

    const worded = await save(p.profileId, 'A studio with one chair.', new Date().toISOString());
    const [answer] = await t.sql`INSERT INTO reflections(profile_id,inspiration_id,question,answer) VALUES (${p.profileId},${worded},'Why?','I want quiet') RETURNING id`;
    react.mockResolvedValue({ line: 'One chair, for quiet. Small on purpose?', connectsTo: [] });
    await writeSaveReaction(t.db as never, provider, { profileId: p.profileId, inspirationId: worded });
    expect(await t.sql`SELECT 1 FROM save_reactions WHERE inspiration_id=${worded}`).toHaveLength(1);
    await t.sql`UPDATE reflections SET answer='I want company' WHERE id=${answer.id}`;
    expect(await t.sql`SELECT 1 FROM save_reactions WHERE inspiration_id=${worded}`, 'an edited answer kept the old line').toHaveLength(0);
  });

  it('does not write a line about a reading that changed while it was being written', async () => {
    const p = await person();
    const s = await wordless(p.profileId, [{ type: 'image', url: 'synthetic-photo' }]);
    await enrichAttachment(s.attachmentIds[0]!, { db: t.db as never, readAttachment: screenshot });
    await t.sql`DELETE FROM background_jobs`;
    react.mockImplementation(async () => { await t.sql`UPDATE attachments SET transcript_correction='Rent a garden plot.' WHERE id=${s.attachmentIds[0]!}`; return { line: 'A studio with one chair. Work alone?', connectsTo: [] }; });
    expect(await writeSaveReaction(t.db as never, provider, { profileId: p.profileId, inspirationId: s.id })).toBe('skipped');
  });

  /* LANGUAGE (code review): the person's own words decide, else their
     preferred language; never the words in the picture. */
  it('answers an English screenshot in Korean for a Korean speaker, and refuses Korean for an English one', async () => {
    for (const [locale, line, kept] of [['ko-KR', '의자 하나뿐인 작업실이네요. 혼자 일하고 싶어요?', true], ['en-US', '의자 하나뿐인 작업실이네요. 혼자 일하고 싶어요?', false],
      ['ko-KR', 'A studio with one chair. Work alone?', false]] as const) {
      const p = await person(locale);
      const s = await wordless(p.profileId, [{ type: 'image', url: 'synthetic-photo' }]);
      await enrichAttachment(s.attachmentIds[0]!, { db: t.db as never, readAttachment: async () => ({ result: { status: 'ready' as const, kind: 'image_description' as const, reason: null,
        text: 'Words: Rent a studio with one chair. 의자 작업실.\nImage: A post.' } }) });
      await t.sql`DELETE FROM background_jobs`;
      react.mockReset().mockResolvedValue({ line, connectsTo: [] });
      expect(await writeSaveReaction(t.db as never, provider, { profileId: p.profileId, inspirationId: s.id }), `${locale}: ${line}`).toBe(kept ? 'written' : 'refused');
    }
  });

  /* ONE REFUSAL NO LONGER COSTS THE SAVE ITS LINE (founder, 2026-12-15:
     replies often missing): asked once more, told which check failed, and
     held to the same checks. Never a third ask. */
  it('asks once more after a refused line, naming the check, and keeps a second line that passes', async () => {
    const p = await person();
    const id = await save(p.profileId, 'a quiet bench under the plane trees', new Date().toISOString());
    react.mockReset();
    react.mockResolvedValueOnce({ line: 'A bench — somewhere to stop.', connectsTo: [] })
      .mockResolvedValueOnce({ line: 'A bench under trees, somewhere to stop?', connectsTo: [] });
    expect(await writeSaveReaction(t.db as never, provider, { profileId: p.profileId, inspirationId: id })).toBe('written');
    expect(react).toHaveBeenCalledTimes(2);
    expect(react.mock.calls[0]![0].refused).toBeUndefined();
    expect(react.mock.calls[1]![0].refused).toBe('dash');
    expect((await readSaveReaction(t.db as never, p.profileId, id))?.line).toBe('A bench under trees, somewhere to stop?');
  });

  it('asks only once more: a second refusal leaves the save without a line', async () => {
    const p = await person();
    const id = await save(p.profileId, 'a quiet bench under the plane trees', new Date().toISOString());
    react.mockReset();
    react.mockResolvedValue({ line: 'A bench — somewhere to stop.', connectsTo: [] });
    expect(await writeSaveReaction(t.db as never, provider, { profileId: p.profileId, inspirationId: id })).toBe('refused');
    expect(react).toHaveBeenCalledTimes(2);
  });

  it('tells the second ask the check, never the refused words', () => {
    const request = buildSaveReactionRequest({ preferredLocale: 'en-US', save: { id: 's', savedOn: '2026-12-15', material: 'a bench' },
      recent: [], earlierCount: 0, refused: 'dash' });
    const text = JSON.stringify(request.contents);
    expect(text).toContain('A first line was not used: it used a dash.');
    expect(buildSaveReactionRequest({ preferredLocale: 'en-US', save: { id: 's', savedOn: '2026-12-15', material: 'a bench' }, recent: [], earlierCount: 0 })
      .contents[0]!.parts![0]!).not.toHaveProperty('text', expect.stringContaining('not used'));
  });

  it('takes the language from the person\'s caption, not the picture', async () => {
    const p = await person('ko-KR');
    const id = await save(p.profileId, 'my next room, one chair', new Date().toISOString());
    await t.sql`INSERT INTO attachments(profile_id,inspiration_id,type,url,s3_key,content_type,enrichment_status,enrichment_kind,enrichment_text)
      VALUES (${p.profileId},${id},'image','x','owned/x.png','image/png','ready','image_description','Words: 혼자 쓰는 작업실 의자.\nImage: A room.')`;
    react.mockResolvedValue({ line: '의자 하나뿐인 작업실이네요?', connectsTo: [] });
    expect(await writeSaveReaction(t.db as never, provider, { profileId: p.profileId, inspirationId: id })).toBe('refused');
  });

  it('opens a chat on the reaction to a picture with no words of its own', async () => {
    const p = await person();
    const s = await wordless(p.profileId, [{ type: 'image', url: 'synthetic-photo' }]);
    await enrichAttachment(s.attachmentIds[0]!, { db: t.db as never, readAttachment: screenshot });
    react.mockResolvedValue({ line: 'A studio with one chair. Wanting to work alone?', connectsTo: [] });
    await runReactions();
    const binding = await prepareConversationOpening(t.db as never, p.profileId, { locale: 'en-US', text: '', source: { kind: 'inspiration', id: s.id, reaction: true } });
    expect(await projectConversationOpening(t.db as never, p.profileId, binding)).toMatchObject({ available: true, ask: 'A studio with one chair. Wanting to work alone?', wordless: true });
  });
});

/* WHAT IS SAID LATE IS WHAT WOULD HAVE BEEN SAID THEN (founder, 2026-12-26):
   the earlier save itself with its one line, or an open question; a reaction
   with neither has nothing to say on the next visit either. */
describe('a line that landed after they moved on (founder, 2026-11-28)', () => {
  type Late = { inspirationId: string; text: string; link: { save: { id: string; words: string; photoId: string | null; savedAt: string }; why: string } | null; ask: unknown } | null;
  const unsaid = async (p: Awaited<ReturnType<typeof person>>, today?: string) =>
    ((await (await p.app.request(`/api/inspirations/reactions/unsaid${today ? `?today=${encodeURIComponent(today)}` : ''}`)).json()) as { reaction: Late }).reaction;
  const said = async (p: Awaited<ReturnType<typeof person>>, id: string) => p.app.request(`/api/inspirations/${id}/reaction/said`, { method: 'POST' });
  const hoursAgo = (hours: number) => new Date(Date.now() - hours * 3_600_000).toISOString();
  const BAKER = 'The baker on our street starts the ovens before anyone is awake.';
  const baker = (p: Awaited<ReturnType<typeof person>>) => save(p.profileId, BAKER, hoursAgo(24 * 40));
  async function reacted(p: Awaited<ReturnType<typeof person>>, text: string, line: string, at: string, to: string[] = []) {
    const id = await save(p.profileId, text, at);
    await t.sql`INSERT INTO save_reactions(profile_id,inspiration_id,line,connects_to,created_at) VALUES (${p.profileId},${id},${line},${to}::uuid[],${at}::timestamptz)`;
    return id;
  }

  it('offers only the newest link not yet said, once, and never the older ones after it', async () => {
    const p = await person(), earlier = await baker(p);
    await reacted(p, 'A studio with one chair.', 'One chair in the studio, and the baker alone at the ovens.', hoursAgo(3), [earlier]);
    const newer = await reacted(p, 'A garden of herbs on a fire escape.', 'Herbs on a fire escape and the baker at the ovens.', hoursAgo(1), [earlier]);
    const late = await unsaid(p);
    /* With the earlier save as the save it is, and what the line names in
       each. */
    expect(late).toEqual({ inspirationId: newer, text: 'A garden of herbs on a fire escape.', ask: null, own: { words: 'A garden of herbs on a fire escape.' },
      link: { why: 'Herbs on a fire escape and the baker at the ovens.', save: { id: earlier, words: BAKER, photoId: null, savedAt: expect.any(String), kind: 'note', wordsAre: 'own' } } });
    expect((await said(p, newer)).status).toBe(200);
    expect(await unsaid(p), 'an older line came back after the newest was said').toBeNull();
    expect(await unsaid(p), 'a said line repeated').toBeNull();
  });

  /* NEW RULING (founder, 2026-12-28, of a bubble that said only "Saved"):
     WAKA brings the thought. Until then a reaction with no link was never said. */
  it('says a late thought, over the save it joins or alone, and nothing for one the bar refuses', async () => {
    const p = await person(), earlier = await baker(p);
    await reacted(p, 'A studio with one chair.', 'One chair. Small on purpose?', hoursAgo(2));
    expect(await unsaid(p), 'a line with no earlier save').toMatchObject({ link: null, thought: 'One chair. Small on purpose?' });
    await reacted(p, 'A garden of herbs on a fire escape.', 'Maybe the herbs need someone awake as early as the baker.', hoursAgo(1), [earlier]);
    expect(await unsaid(p), 'a thought over the earlier save').toMatchObject({ link: { why: 'Maybe the herbs need someone awake as early as the baker.', save: { id: earlier } } });
    await reacted(p, 'A garden of herbs by the stairs.', 'Want to chat about the herbs?', hoursAgo(0.5));
    expect(await unsaid(p), 'a chat offered in place of a thought').toBeNull();
  });

  it('still asks an open question late, with no link beside it', async () => {
    const p = await person();
    const id = await save(p.profileId, 'A studio with one chair.', hoursAgo(1));
    await t.sql`INSERT INTO save_reactions(profile_id,inspiration_id,line,question,options) VALUES (${p.profileId},${id},'One chair in a studio.','The one chair, or the empty studio?',${['The chair', 'The empty studio']}::text[])`;
    expect(await unsaid(p)).toEqual({ inspirationId: id, text: 'A studio with one chair.', link: null, thought: 'One chair in a studio.', ask: { question: 'The one chair, or the empty studio?', options: ['The chair', 'The empty studio'] } });
  });

  it('never offers a line the bubble already said, or one whose save left memory', async () => {
    const p = await person(), earlier = await baker(p);
    const kept = await reacted(p, 'A studio with one chair.', 'One chair in the studio, and the baker alone at the ovens.', hoursAgo(2), [earlier]);
    await said(p, kept);
    expect(await unsaid(p)).toBeNull();
    const excluded = await reacted(p, 'A garden of herbs.', 'Herbs in a garden and the baker at the ovens.', hoursAgo(1), [earlier]);
    await t.sql`UPDATE inspirations SET memory_excluded_at=now() WHERE id=${excluded}`;
    expect(await unsaid(p)).toBeNull();
  });

  it('never offers a line for a save older than a day', async () => {
    const p = await person(), earlier = await baker(p);
    await reacted(p, 'A studio with one chair.', 'One chair in the studio, and the baker alone at the ovens.', hoursAgo(30), [earlier]);
    expect(await unsaid(p)).toBeNull();
  });

  /* 2026-12-28: a day later home opened on the line it had closed on, while
     thoughts written for the saves in between had never been seen. */
  it('on a later day offers the newest thought nobody has seen, one a day, and never its question', async () => {
    const p = await person(), q = await person(), today = hoursAgo(1);
    const first = await reacted(p, 'A studio with one chair.', 'One chair in a studio is a promise to work alone.', hoursAgo(40));
    const second = await reacted(p, 'A garden of herbs.', 'A garden of herbs is a kitchen that waits.', hoursAgo(39));
    await t.sql`UPDATE save_reactions SET question='The herbs, or the garden?',options=${['The herbs', 'The garden']}::text[] WHERE inspiration_id=${second}`;
    const third = await reacted(p, 'A bus at night.', 'A bus at night is a room that moves.', hoursAgo(38));
    await said(p, third); await t.sql`UPDATE save_reactions SET shown_at=${hoursAgo(38)}::timestamptz WHERE inspiration_id=${third}`;
    await reacted(p, 'A tin of buttons.', 'A tin of buttons keeps coats that are gone.', hoursAgo(24 * 8));
    expect(await unsaid(p), 'without their day, only the newest save\'s own line').toBeNull();
    expect(await unsaid(p, hoursAgo(48)), 'one was already said that day').toBeNull();
    expect(await unsaid(p, today)).toEqual({ inspirationId: second, text: 'A garden of herbs.', link: null, thought: 'A garden of herbs is a kitchen that waits.', ask: null, before: true });
    await said(p, second);
    expect(await unsaid(p, today), 'a second one the same day').toBeNull();
    await t.sql`UPDATE save_reactions SET shown_at=${hoursAgo(20)}::timestamptz WHERE inspiration_id=${second}`;
    expect(await unsaid(p, today)).toMatchObject({ inspirationId: first });
    await said(p, first); await t.sql`UPDATE save_reactions SET shown_at=${hoursAgo(20)}::timestamptz WHERE inspiration_id=${first}`;
    expect(await unsaid(p, today), 'older than a week').toBeNull();
    /* a save of today is today's, in its own words and not as one from before */
    await reacted(p, 'A chair by the door.', 'A chair by the door is for whoever is leaving.', hoursAgo(0.5));
    expect(await unsaid(p, today)).not.toHaveProperty('before');
    expect(await unsaid(q, today)).toBeNull();
    expect((await p.app.request('/api/inspirations/reactions/unsaid?today=yesterday')).status).toBe(400);
  });

  /* Review, 2026-12-28: the newest thought asked, so the older statement waited behind it for a week. */
  it('opens a later day on a statement, looking past a newer thought that asks, and on that one only when nothing is stated', async () => {
    const p = await person(), today = hoursAgo(1);
    const states = await reacted(p, 'A studio with one chair.', 'One chair in a studio is a promise to work alone.', hoursAgo(60));
    const asked: string[] = [];
    for (let at = 0; at < 6; at += 1) asked.push(await reacted(p, `A garden of herbs, bed ${'abcdef'[at]}.`, `What if the garden of herbs in bed ${'abcdef'[at]} were a kitchen?`, hoursAgo(50 - at)));
    expect(await unsaid(p, today)).toMatchObject({ inspirationId: states, before: true });
    await said(p, states); await t.sql`UPDATE save_reactions SET shown_at=${hoursAgo(20)}::timestamptz WHERE inspiration_id=${states}`;
    expect(await unsaid(p, today)).toMatchObject({ inspirationId: asked.at(-1), before: true });
  });

  /* Review, 2026-12-28: a page that gave up looking showed the earlier save alone, and its report marked the line written since. */
  it('marks a line said only when it is what was on the screen, and takes an older page at its word', async () => {
    const p = await person(), line = 'One chair in a studio is a promise to work alone.';
    const id = await reacted(p, 'A studio with one chair.', line, hoursAgo(2));
    const report = async (body: object) => await (await p.app.request(`/api/inspirations/${id}/reaction/said`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })).json();
    expect(await report({ shown: null })).toEqual({ said: false });
    expect(await report({ shown: 'Another line.' })).toEqual({ said: false });
    expect(await t.sql`SELECT 1 FROM save_moments WHERE inspiration_id=${id} AND shown_at IS NOT NULL`, 'counted as shown').toHaveLength(0);
    expect(await unsaid(p), 'a line nobody saw was lost').toMatchObject({ inspirationId: id, thought: line });
    expect(await report({ shown: line })).toEqual({ said: true });
    expect(await unsaid(p)).toBeNull();
    await t.sql`UPDATE save_reactions SET shown_at=NULL WHERE inspiration_id=${id}`;
    expect(await report({}), 'a page of before this').toEqual({ said: true });
    expect((await p.app.request(`/api/inspirations/${id}/reaction/said`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{"shown":7}' })).status).toBe(400);
  });

  it('keeps each person\'s lines their own', async () => {
    const p = await person(), q = await person(), earlier = await baker(q);
    const theirs = await reacted(q, 'A studio with one chair.', 'One chair in the studio, and the baker alone at the ovens.', hoursAgo(2), [earlier]);
    expect(await unsaid(p)).toBeNull();
    expect(await (await said(p, theirs)).json()).toEqual({ said: false });
    expect(await unsaid(q)).toMatchObject({ inspirationId: theirs });
  });
});

/* ═══ THE EARLIER SAVE ITSELF, OR NOTHING (founder, 2026-12-26: "find
   connections with other things that they saved throughout the week or in
   the past") ═══ Whether there is a link is decided in code (`save-link.ts`):
   the one reaction call offers, the gate decides, and the route leads with
   the earlier save and its one line, or says nothing. */
describe('right after a save: the earlier save itself, or nothing', () => {
  const POTTER = 'A potter in Icheon who fires her kiln only at night, alone.';
  const BAKER = 'The baker on our street starts the ovens before anyone is awake.';
  const WHY = 'The potter at her kiln and the baker at the ovens both work while others sleep.';
  const line = 'A potter firing her kiln at night.';
  const write = (p: Awaited<ReturnType<typeof person>>, id: string) => writeSaveReaction(t.db as never, provider, { profileId: p.profileId, inspirationId: id });

  /* NEW RULING (2026-12-28, lines worth reading): the line that only names
     what two saves share is said when no thought passed; until then it also
     stood over a thought about this save alone. */
  it('with no thought that passed, leads with the earlier save and the one line why, and never a question beside it', async () => {
    const p = await person();
    const baker = await save(p.profileId, BAKER, '2026-11-01T12:00:00Z');
    const now = await save(p.profileId, POTTER, '2026-12-20T12:00:00Z');
    react.mockResolvedValue({ line: 'Nice find!', anchor: 'potter', connectsTo: [], readings: ['Working alone', 'The night hours'],
      ask: { question: 'The potter alone, or the kiln at night?', options: ['Working alone', 'The night hours'] }, links: [{ to: baker, line: WHY }] });
    expect(await write(p, now)).toBe('written');
    expect(react).toHaveBeenCalledTimes(1);
    expect(await p.served(now)).toEqual({ phase: 'ready', outcome: 'link_with_why', ask: null, own: { words: POTTER },
      link: { why: WHY, save: { id: baker, words: BAKER, photoId: null, savedAt: '2026-11-01T12:00:00.000Z', kind: 'note', wordsAre: 'own' } } });
    /* Stored for measurement: the line shown, which save, and no question. */
    const [row] = await t.sql`SELECT line, connects_to, question, readings, shown_at FROM save_reactions WHERE inspiration_id=${now}`;
    expect(row).toMatchObject({ line: WHY, connects_to: [baker], question: null, readings: ['Working alone', 'The night hours'], shown_at: null });
  });

  /* NEW RULING (2026-12-28): the refused link is still never shown; the
     reaction's own line, which passed its gates, now is. */
  it('a link whose line fails the gate yields no link, and the thought alone', async () => {
    const p = await person();
    const baker = await save(p.profileId, BAKER, '2026-11-01T12:00:00Z');
    for (const [at, why] of [
      ['2026-12-20T12:00:00Z', 'The potter and her kiln stand alone in the dark.'],
      ['2026-12-21T12:00:00Z', 'The potter at her kiln came a day after the baker at the ovens.'],
      ['2026-12-22T12:00:00Z', 'The potter at her kiln, because you liked the baker at the ovens.'],
    ] as const) {
      const now = await save(p.profileId, POTTER, at);
      react.mockResolvedValue({ line, connectsTo: [], links: [{ to: baker, line: why }] });
      expect(await write(p, now)).toBe('written');
      const sent = await p.served(now);
      expect(sent, why).toEqual({ phase: 'ready', outcome: null, link: null, thought: line, ask: null });
      expect((await t.sql`SELECT connects_to FROM save_reactions WHERE inspiration_id=${now}`)[0]!.connects_to).toEqual([]);
    }
  });

  it('with no link the question stands as it did, with the thought (2026-12-28)', async () => {
    const p = await person();
    const now = await save(p.profileId, POTTER, '2026-12-20T12:00:00Z');
    const ask = { question: 'The potter alone, or the kiln at night?', options: ['Working alone', 'The night hours'] };
    react.mockResolvedValue({ line, connectsTo: [], readings: ask.options, ask, links: [] });
    expect(await write(p, now)).toBe('written');
    expect(await p.served(now)).toEqual({ phase: 'ready', outcome: null, link: null, thought: line, ask });
  });

  it('never links a save from the same sitting, and prefers the old one over the same-day near-repeat', async () => {
    const p = await person();
    const old = await save(p.profileId, BAKER, '2026-11-01T12:00:00Z');
    const today = await save(p.profileId, 'The baker again, ovens lit at three.', '2026-12-20T08:00:00Z');
    const sitting = await save(p.profileId, 'A baker and the ovens, once more.', '2026-12-20T11:50:00Z');
    const now = await save(p.profileId, POTTER, '2026-12-20T12:00:00Z');
    react.mockResolvedValue({ line, connectsTo: [], links: [{ to: sitting, line: WHY }] });
    expect(await write(p, now)).toBe('written');
    expect(await p.served(now)).toEqual({ phase: 'ready', outcome: null, link: null, thought: line, ask: null });
    const next = await save(p.profileId, POTTER, '2026-12-20T12:00:01Z');
    react.mockResolvedValue({ line: 'Nice find!', anchor: 'potter', connectsTo: [], links: [{ to: today, line: WHY }, { to: old, line: WHY }] });
    expect(await write(p, next)).toBe('written');
    expect((await p.served(next)).link?.save.id).toBe(old);
  });

  it('says a thought that joins an earlier save, over that save, before a line of what they share (founder, 2026-12-28)', async () => {
    const p = await person();
    const baker = await save(p.profileId, BAKER, '2026-11-01T12:00:00Z');
    const now = await save(p.profileId, POTTER, '2026-12-20T12:00:00Z');
    const joins = 'Maybe the potter fires alone at night for the same reason the baker lights the ovens: nobody asks yet.';
    react.mockResolvedValue({ line: joins, connectsTo: [baker], links: [{ to: baker, line: WHY }] });
    expect(await write(p, now)).toBe('written');
    expect(await p.served(now)).toMatchObject({ outcome: 'link_with_why', ask: null, link: { why: joins, save: { id: baker } } });
    /* One the bar refuses is asked for once more, and a second is not said. */
    react.mockClear();
    const next = await save(p.profileId, POTTER, '2026-12-21T12:00:00Z');
    react.mockResolvedValue({ line: 'You saved three things about a potter.', connectsTo: [], links: [] });
    expect(await write(p, next)).toBe('refused');
    expect(react).toHaveBeenCalledTimes(2);
  });

  it('serves what they might ask next under the thought it was written with, from the same call, and nowhere else (2026-12-28)', async () => {
    const p = await person(), asks = ['Who would pass by the potter at that hour?', 'What would the potter lose with a visitor?'];
    const now = await save(p.profileId, POTTER, '2026-12-20T12:00:00Z');
    const line = 'Maybe the potter fires alone at night because nobody asks yet.';
    react.mockClear(); react.mockResolvedValue({ line, connectsTo: [], links: [], next: asks });
    expect(await write(p, now)).toBe('written');
    expect(react, 'the questions cost a call of their own').toHaveBeenCalledTimes(1);
    expect(await p.served(now)).toMatchObject({ thought: line, asks });
    /* a reading written afterwards leaves a save's own questions alone */
    const { writeChatOpenings } = await import('./chat-openings.js');
    await writeChatOpenings(t.db as never, p.profileId, { provider: { askNextQuestions: async () => ({ asks: [] }) }, openerSavesFor: async () => [], openerWork: () => null });
    expect(await p.served(now)).toMatchObject({ asks });
    /* put to the person, they are not kept, and the thought stands without them */
    const other = await save(p.profileId, POTTER, '2026-12-22T12:00:00Z');
    react.mockResolvedValue({ line, connectsTo: [], links: [], next: ['Why did you save the potter?', 'What do you think of the potter?'] });
    expect(await write(p, other)).toBe('written');
    expect(await p.served(other)).toMatchObject({ thought: line }); expect(await p.served(other)).not.toHaveProperty('asks');
  });

  it('says the best marked of three thoughts, with its own questions; says nothing, and asks nothing more, when every one is marked under the bar (2026-12-28)', async () => {
    const p = await person(), now = await save(p.profileId, POTTER, '2026-12-20T12:00:00Z');
    const mark = (level: number) => ({ doubt: 'a doubt', new: level, holds: level, matters: level, clear: level });
    const draft = (line: string, next: string[]) => ({ after: 'So maybe', line, anchor: 'potter', connectsTo: [], next });
    const best = 'Maybe the potter fires alone at night because nobody asks yet.', asks = ['Who would pass by the potter at that hour?', 'What would the potter lose with a visitor?'];
    const drafts = [draft('Maybe the potter would teach one person at the kiln.', []), draft(best, asks)];
    const model = { reactToSave: vi.fn(async () => parseSaveReaction({ drafts, checks: [mark(3), mark(4)] })) };
    expect(await writeSaveReaction(t.db as never, model, { profileId: p.profileId, inspirationId: now })).toBe('written');
    expect(await p.served(now)).toMatchObject({ thought: best, asks });
    const other = await save(p.profileId, POTTER, '2026-12-21T12:00:00Z');
    model.reactToSave.mockClear(); model.reactToSave.mockImplementation(async () => parseSaveReaction({ drafts, checks: [mark(2), { ...mark(5), holds: 2 }] }));
    expect(await writeSaveReaction(t.db as never, model, { profileId: p.profileId, inspirationId: other })).toBe('refused');
    expect(model.reactToSave, 'a call the save did not cost before').toHaveBeenCalledTimes(1);
    /* With an earlier save to lead with, that is what they get, still in one call. */
    const baker = await save(p.profileId, BAKER, '2026-11-01T12:00:00Z'), third = await save(p.profileId, POTTER, '2026-12-22T12:00:00Z');
    model.reactToSave.mockClear(); model.reactToSave.mockImplementation(async () => parseSaveReaction({ drafts, checks: [mark(2), mark(2)], links: [{ to: baker, line: WHY }] }));
    expect(await writeSaveReaction(t.db as never, model, { profileId: p.profileId, inspirationId: third })).toBe('written');
    expect(model.reactToSave).toHaveBeenCalledTimes(1);
    expect(await p.served(third)).toMatchObject({ outcome: 'link_with_why', link: { why: WHY, save: { id: baker } } });
  });

  /* The write chose by its own rule and the read refused by another, so the
     line was never shown and the link it replaced was gone (review, 2026-12-28). */
  it('never stores a thought the read would refuse: the next one that is shown, else the earlier save', async () => {
    const p = await person();
    const baker = await save(p.profileId, BAKER, '2026-11-01T12:00:00Z');
    const bare = { line: 'Who else is awake when the potter fires?', anchor: 'potter', connectsTo: [] };
    const again = { line: 'A potter who fires her kiln only at night, alone.', anchor: 'potter', connectsTo: [] };
    const good = { line: 'Maybe the potter would teach one person at the kiln.', anchor: 'potter', connectsTo: [] };
    react.mockClear();
    for (const [at, others, seen] of [['2026-12-20T12:00:00Z', [again, good], { thought: good.line }], ['2026-12-21T12:00:00Z', [again], { outcome: 'link_with_why', link: { why: WHY } }]] as const) {
      const now = await save(p.profileId, POTTER, at);
      react.mockResolvedValue({ ...bare, others: [...others], links: [{ to: baker, line: WHY }] });
      expect(await write(p, now)).toBe('written');
      expect(await p.served(now)).toMatchObject(seen);
    }
    expect(react).toHaveBeenCalledTimes(2);
  });

  it('a link stands though the reaction line was refused, with no second ask', async () => {
    const p = await person();
    const baker = await save(p.profileId, BAKER, '2026-11-01T12:00:00Z');
    const now = await save(p.profileId, POTTER, '2026-12-20T12:00:00Z');
    react.mockResolvedValue({ line: 'Nice find!', anchor: 'potter', connectsTo: [], links: [{ to: baker, line: WHY }] });
    expect(await write(p, now)).toBe('written');
    expect(react).toHaveBeenCalledTimes(1);
    expect((await p.served(now)).link).toMatchObject({ why: WHY, save: { id: baker } });
  });

  /* A cheerful post was called "the same worry" as something older (2026-12-30; `borrowed-feeling.ts`). */
  const COLD = 'Get in the cold water. Thirty seconds and you will laugh out loud. Best part of my day!', EXAM = 'I am worried I will freeze in the oral exam';
  const SAME = 'Jumping into cold water is the same worry as freezing in the oral exam.';
  it('gives no inspiration a feeling only the other has: the next thought is said, or it is asked once more with the reason, or nothing', async () => {
    const p = await person();
    const exam = await save(p.profileId, EXAM, '2026-11-01T12:00:00Z');
    const same = { line: SAME, anchor: 'cold water', connectsTo: [exam] }, links = [{ to: exam, line: 'The cold water and the oral exam hold the same worry.' }];
    const good = { line: 'Maybe the oral exam is only bad for its first answer, as cold water is, so practise that one.', anchor: 'cold water', connectsTo: [exam] };
    react.mockClear(); react.mockResolvedValue({ ...same, others: [good], links });
    const first = await save(p.profileId, COLD, '2026-12-20T12:00:00Z');
    expect(await write(p, first)).toBe('written');
    expect(react).toHaveBeenCalledTimes(1);
    expect(await p.served(first)).toMatchObject({ outcome: 'link_with_why', link: { why: good.line, save: { id: exam } } });

    react.mockClear(); react.mockResolvedValue({ ...same, links });
    const second = await save(p.profileId, COLD, '2026-12-21T12:00:00Z');
    expect(await write(p, second)).toBe('refused');
    expect(react).toHaveBeenCalledTimes(2);
    expect(react.mock.calls[1]![0]).toMatchObject({ refused: 'borrowed_feeling' });
    expect(await t.sql`SELECT 1 FROM save_reactions WHERE inspiration_id=${second}`).toHaveLength(0);
  });
  it('and one written before is not shown, though its row stays; one that is only thin still is', async () => {
    const p = await person();
    const exam = await save(p.profileId, EXAM, '2026-11-01T12:00:00Z'), nerves = await save(p.profileId, 'Every cold draft I send scares me', '2026-11-02T12:00:00Z');
    const old = async (text: string, line: string, to: string) => { const id = await save(p.profileId, text, '2026-12-20T12:00:00Z'); await t.sql`INSERT INTO save_reactions(profile_id,inspiration_id,line,connects_to) VALUES (${p.profileId},${id},${line},${[to]}::uuid[])`; return id; };
    const untrue = await old(COLD, SAME, exam), thin = await old('Worried my portfolio is too thin to show', 'The cold draft is the same worry as your thin portfolio.', nerves);
    expect(JSON.stringify(await p.served(untrue))).not.toContain('worry');
    expect((await p.served(thin)).link).toMatchObject({ why: 'The cold draft is the same worry as your thin portfolio.' });
    expect(await t.sql`SELECT 1 FROM save_reactions WHERE inspiration_id=${untrue}`).toHaveLength(1);
  });

  it('shows nothing once either save no longer holds the line, or the earlier save is gone', async () => {
    const p = await person();
    const baker = await save(p.profileId, BAKER, '2026-11-01T12:00:00Z');
    const now = await save(p.profileId, POTTER, '2026-12-20T12:00:00Z');
    /* A row as an older build stored it: read against the saves as they are. */
    await t.sql`INSERT INTO save_reactions(profile_id,inspiration_id,line,connects_to) VALUES (${p.profileId},${now},'The potter again, a few weeks after the baker.',${[baker]}::uuid[])`;
    expect(await p.served(now)).toEqual({ phase: 'ready', outcome: null, link: null, ask: null });
    await t.sql`UPDATE save_reactions SET line=${WHY} WHERE inspiration_id=${now}`;
    expect((await p.served(now)).link?.save.id).toBe(baker);
    await t.sql`UPDATE inspirations SET memory_excluded_at=now() WHERE id=${baker}`;
    expect((await p.served(now)).link ?? null).toBeNull();
  });

  it('counts what was shown and what was opened, by outcome and with no id', async () => {
    const p = await person();
    const baker = await save(p.profileId, BAKER, '2026-11-01T12:00:00Z');
    const now = await save(p.profileId, POTTER, '2026-12-20T12:00:00Z'), plain = await save(p.profileId, 'A studio with one chair.', '2026-12-21T12:00:00Z');
    await t.sql`INSERT INTO save_reactions(profile_id,inspiration_id,line,connects_to) VALUES (${p.profileId},${now},${WHY},${[baker]}::uuid[]), (${p.profileId},${plain},'One chair in a studio.','{}')`;
    const wrote = vi.spyOn(process.stdout, 'write').mockImplementation(() => true);
    try {
      const post = async (id: string, act: 'said' | 'opened') => (await p.app.request(`/api/inspirations/${id}/reaction/${act}`, { method: 'POST' })).json();
      expect(await post(now, 'said')).toEqual({ said: true });
      expect(await post(now, 'opened')).toEqual({ opened: true });
      expect(await post(plain, 'opened')).toEqual({ opened: false });
      const counted = wrote.mock.calls.map(call => String(call[0])).filter(text => text.includes('"save_moment"')).map(text => { const { act, outcome } = JSON.parse(text) as { act: string; outcome: string }; return `${act} ${outcome}`; });
      expect(counted).toEqual(['shown link_with_why', 'opened link_with_why']);
      expect(wrote.mock.calls.map(call => String(call[0])).join('')).not.toContain(now);
    } finally { wrote.mockRestore(); }
    expect((await t.sql`SELECT shown_at FROM save_reactions WHERE inspiration_id=${now}`)[0]!.shown_at).not.toBeNull();
  });
});

describe('review of dec49174', () => {
  const shot = (text: string) => async () => ({ result: { status: 'ready' as const, kind: 'image_description' as const, reason: null, text } });
  async function picture(profileId: string, text = '', decided = true) {
    const [row] = await t.sql`INSERT INTO inspirations(profile_id,text) VALUES (${profileId},${text}) RETURNING id`;
    const [a] = await t.sql`INSERT INTO attachments(profile_id,inspiration_id,type,url,s3_key,content_type,enrichment_status)
      VALUES (${profileId},${row.id},'image','x',${`owned/${randomUUID()}.png`},'image/png','pending') RETURNING id`;
    if (decided) await enqueueSaveReaction(profileId, row.id as string, t.db as never, { waitingForRead: true });
    return { id: row.id as string, attachmentId: a.id as string };
  }
  const jobsFor = (id: string) => t.sql`SELECT 1 FROM background_jobs WHERE type='react_to_save' AND payload->>'inspirationId'=${id}`;

  /* 1. A Korean line about an English-described picture or tweet translates
     its nouns, so the noun check does not apply across languages. */
  it.each([
    ['a photo described in English', 'Words: none\nImage: A small white room with one wooden chair by a window.', '창가에 의자 하나만 둔 방이네요. 일부러 비워 둔 거예요?', 'wooden chair'],
    ['an English tweet screenshot', 'Words: Quit your job and build the thing.\nImage: A screenshot of a tweet.', '회사 그만두고 만들라는 말이네요. 마음이 끌렸어요?', 'Quit your job'],
  ])('gives a Korean speaker a Korean line about %s', async (_name, reading, line, anchor) => {
    const p = await person('ko-KR');
    const s = await picture(p.profileId);
    await enrichAttachment(s.attachmentId, { db: t.db as never, readAttachment: shot(reading) });
    react.mockResolvedValue({ line, anchor, connectsTo: [] });
    await runReactions();
    expect((await p.reaction(s.id)).line).toBe(line);
  });

  it('still refuses Korean praise and nothing else, across languages', async () => {
    const p = await person('ko-KR');
    const s = await picture(p.profileId);
    await enrichAttachment(s.attachmentId, { db: t.db as never, readAttachment: shot('Words: none\nImage: A beach at dusk.') });
    react.mockResolvedValue({ line: '멋진 사진이네요!', connectsTo: [] });
    await runReactions();
    expect(await p.reaction(s.id)).toEqual({ phase: 'none' });
  });

  /* 2. Only the person's own wall. */
  it('asks nothing for a save into an agent\'s wall, at save time or after a read', async () => {
    const p = await person();
    const [agent] = await t.sql`INSERT INTO profiles(account_id,type,name) SELECT account_id,'agent','Helper' FROM profiles WHERE id=${p.profileId} RETURNING id`;
    /* The capture decided nothing for an agent's wall. */
    const s = await picture(agent.id as string, '', false);
    await enrichAttachment(s.attachmentId, { db: t.db as never, readAttachment: shot('Words: Rent a studio with one chair.\nImage: A post.') });
    expect(await jobsFor(s.id)).toHaveLength(0);
  });

  /* 3. Never for an old save, and never a second job. */
  it('asks nothing after a read of a save older than a day, or one that already had its job', async () => {
    const p = await person();
    const old = await picture(p.profileId);
    await t.sql`UPDATE inspirations SET created_at = now() - interval '30 hours' WHERE id=${old.id}`;
    await enrichAttachment(old.attachmentId, { db: t.db as never, readAttachment: shot('Words: Rent a studio with one chair.\nImage: A post.') });
    expect(await t.sql`SELECT 1 FROM background_jobs WHERE type='react_to_save' AND payload->>'inspirationId'=${old.id} AND NOT (payload ? 'waitingForRead')`,
      'an old save was answered on a re-read').toHaveLength(0);

    const s = await picture(p.profileId);
    await enrichAttachment(s.attachmentId, { db: t.db as never, readAttachment: shot('Words: Rent a studio with one chair.\nImage: A post.') });
    react.mockResolvedValue({ line: 'One chair in a studio. Small on purpose?', connectsTo: [] });
    await runReactions();
    const calls = react.mock.calls.length;
    /* A second picture read later on the same save (a retried read). */
    const [late] = await t.sql`INSERT INTO attachments(profile_id,inspiration_id,type,url,s3_key,content_type,enrichment_status)
      VALUES (${p.profileId},${s.id},'image','y',${`owned/${randomUUID()}.png`},'image/png','pending') RETURNING id`;
    await enrichAttachment(late.id as string, { db: t.db as never, readAttachment: shot('Words: Another post.\nImage: A desk.') });
    await runReactions();
    expect(react.mock.calls.length, 'a second job ran for the same save').toBe(calls);
  });

  /* 4 and 5. A said line stays through a re-read; a rerun never replaces it. */
  it('keeps a line already said when the picture is read again, and never replaces a stored line', async () => {
    const p = await person();
    const s = await picture(p.profileId);
    await enrichAttachment(s.attachmentId, { db: t.db as never, readAttachment: shot('Words: Rent a studio with one chair.\nImage: A post.') });
    react.mockResolvedValue({ line: 'One chair in a studio. Small on purpose?', connectsTo: [] });
    await runReactions();
    await t.sql`UPDATE save_reactions SET shown_at = now() WHERE inspiration_id=${s.id}`;
    await t.sql`UPDATE attachments SET transcript_correction='Rent a studio with two chairs.', transcript_revision=transcript_revision+1 WHERE id=${s.attachmentId}`;
    expect((await p.reaction(s.id)).line, 'a said line went with a re-read').toBe('One chair in a studio. Small on purpose?');
    await t.sql`UPDATE save_reactions SET shown_at = NULL WHERE inspiration_id=${s.id}`;
    react.mockResolvedValue({ line: 'Two chairs in a studio. Company?', connectsTo: [] });
    await t.sql`DELETE FROM background_jobs`;
    await t.sql`INSERT INTO save_reactions(profile_id,inspiration_id,line) VALUES (${p.profileId},${s.id},'Placeholder studio chair?') ON CONFLICT DO NOTHING`;
    expect(await writeSaveReaction(t.db as never, provider, { profileId: p.profileId, inspirationId: s.id })).toBe('skipped');
    expect((await p.reaction(s.id)).line).toBe('One chair in a studio. Small on purpose?');
  });
});

describe('the gate, word by word', () => {
  const recent = [{ id: randomUUID(), savedOn: '2026-11-20' }];
  it('allows a banned word only when that same word is in the save', () => {
    expect(gateSaveReaction({ anchor: 'Memory', line: 'A song called Memory. Still playing it?', connectsTo: [] }, { ground: 'Memory, from Cats, on repeat.', recent: [] })?.line)
      .toBe('A song called Memory. Still playing it?');
    expect(gateSaveReaction({ anchor: 'Memory', line: 'Memory on repeat. A note to self?', connectsTo: [] }, { ground: 'Memory, from Cats, on repeat.', recent: [] })).toBeNull();
  });
  it('reads a sentence-initial month name as a name, and drops a month said mid-sentence', () => {
    expect(gateSaveReaction({ anchor: 'window seat', line: 'April in the window seat. A slow read?', connectsTo: [] }, { ground: 'April reading in the window seat.', recent: [] })?.line)
      .toBe('April in the window seat. A slow read?');
    expect(gateSaveReaction({ anchor: 'window seat', line: 'A window seat. Saved since October?', connectsTo: [] }, { ground: 'Reading in the window seat.', recent: [] })?.line)
      .toBe('A window seat.');
  });
  it('drops a "first" claim when earlier saves exist, and keeps it for a first save', () => {
    expect(gateSaveReaction({ anchor: 'window seat', line: 'A window seat. Your first one about reading?', connectsTo: [] }, { ground: 'Reading in the window seat.', recent })?.line).toBe('A window seat.');
    expect(gateSaveReaction({ anchor: 'window seat', line: 'A window seat. Your first one about reading?', connectsTo: [] }, { ground: 'Reading in the window seat.', recent: [] })?.line)
      .toBe('A window seat. Your first one about reading?');
  });
  it('never says a numeral, except quoted from the save', () => {
    expect(gateSaveReaction({ anchor: 'window seat', line: 'A window seat. 3 saves like it?', connectsTo: [] }, { ground: 'Reading in the window seat.', recent })?.line).toBe('A window seat.');
    expect(gateSaveReaction({ anchor: 'window seat', line: 'Window seat, "chapter 12" again?', connectsTo: [recent[0]!.id] }, { ground: 'Chapter 12 in the window seat.', recent })?.line)
      .toBe('Window seat, "chapter 12" again?');
  });
});

describe('code review round 3', () => {
  const g = (line: string, anchor: string, ground: string, extra: Partial<Parameters<typeof gateSaveReaction>[1]> = {}, connectsTo: string[] = []) =>
    gateSaveReaction({ line, anchor, connectsTo }, { ground, recent: [], ...extra })?.line ?? null;

  /* 2. The anchor is the specificity guarantee. */
  it('keeps a line only with an anchor copied from the save, about something, and used in the line', () => {
    const ground = 'Rented a studio with one wooden chair.';
    expect(g('A one-chair studio. Small on purpose?', 'studio', ground)).toBe('A one-chair studio. Small on purpose?');
    expect(g('A lovely thing to keep. Tell me more?', '', ground), 'no anchor').toBeNull();
    expect(g('A lovely thing to keep. Tell me more?', 'garden', ground), 'an anchor the save does not say').toBeNull();
    expect(g('A lovely thing to keep. Tell me more?', 'with one', ground), 'an anchor of filler words').toBeNull();
    expect(g('A lovely thing to keep. Tell me more?', 'wooden chair', ground), 'an anchor the line never uses').toBeNull();
    expect(g('Wooden chairs, rented by the hour?', 'wooden chair', ground), 'a plural uses it').toBe('Wooden chairs, rented by the hour?');
    expect(g('A studio for one. Small on purpose?', 'stud', ground), 'part of a word is not a word').toBeNull();
  });

  /* 3. A line's language, judged without what it quotes. */
  it('reads "\'Blade Runner 2049\' 포스터 멋지네요?" as a Korean line, and keeps it for a Korean speaker', () => {
    expect(lineIsKorean("'Blade Runner 2049' 포스터 멋지네요?", 'Blade Runner 2049')).toBe(true);
    expect(g("'Blade Runner 2049' 포스터 멋지네요?", 'Blade Runner 2049', 'Blade Runner 2049 poster on the wall', { voice: '', preferredLocale: 'ko-KR' }))
      .toBe("'Blade Runner 2049' 포스터 멋지네요?");
  });

  /* 4. Korean month words. */
  it('drops a Korean month word the save does not say', () => {
    const ground = '혼자 쓰는 작업실에 의자 하나만 두었어요.';
    expect(g('작업실이네요. 시월부터 모았어요?', '작업실', ground)).toBe('작업실이네요.');
    expect(g('작업실이네요. 유월에 시작했어요?', '작업실', ground)).toBe('작업실이네요.');
  });

  /* 5. Exemptions on word boundaries. */
  it('never lets a longer word unlock a banned or counted one', () => {
    expect(g('작업실 노트네요?', '작업실', '노트북 위의 작업실 사진')).toBeNull();
    expect(g('A studio note to self?', 'studio', 'A keynote about the studio.')).toBeNull();
    expect(g('A second-hand chair. Your second chair?', 'second-hand chair', 'Bought a second-hand chair.')).toBe('A second-hand chair.');
  });

  /* 7. A count only in a counting sense. */
  it('does not read "a second look" or "네 가지고" as a count', () => {
    expect(g('A window seat. Worth a second look?', 'window seat', 'Reading in the window seat.')).toBe('A window seat. Worth a second look?');
    expect(g('네 가지고 있던 작업실 같아요.', '작업실', '혼자 쓰는 작업실에 의자 하나만 두었어요.')).toBe('네 가지고 있던 작업실 같아요.');
    expect(g('작업실이네요. 세 번째예요.', '작업실', '혼자 쓰는 작업실에 의자 하나만 두었어요.'), 'a real count still counts').toBe('작업실이네요.');
  });

  /* 6. "First" is decided from every earlier save, read or not. */
  it('drops "your first one" when earlier saves exist, though none could be offered as excerpts', async () => {
    const p = await person();
    for (let i = 0; i < 8; i += 1) {
      const [row] = await t.sql`INSERT INTO inspirations(profile_id,text,created_at) VALUES (${p.profileId},'',now() - interval '1 hour') RETURNING id`;
      await t.sql`INSERT INTO attachments(profile_id,inspiration_id,type,url,enrichment_status) VALUES (${p.profileId},${row.id},'link',${`https://example.test/${i}`},'pending')`;
    }
    const id = await save(p.profileId, 'Reading in the window seat.', new Date().toISOString());
    const loaded = await loadSaveReactionInput(t.db as never, p.profileId, id);
    expect(loaded?.input.recent, 'unread saves have no excerpt to offer').toEqual([]);
    expect(loaded?.input.earlierCount).toBe(8);
    react.mockResolvedValue({ line: 'A window seat. Your first one about reading?', anchor: 'window seat', connectsTo: [] });
    expect(await writeSaveReaction(t.db as never, provider, { profileId: p.profileId, inspirationId: id })).toBe('written');
    expect((await p.reaction(id)).line).toBe('A window seat.');
  });

  /* 8. Deleting a cited save removes what quotes it, said or not; a chat
     opened on that line still opens, on the save alone. */
  it('forgets a said line that cited a deleted save, and its chat opens without it', async () => {
    const p = await person();
    const a = await save(p.profileId, 'A studio with two chairs.', new Date(Date.now() - 3_600_000).toISOString());
    const id = await save(p.profileId, 'A studio with one chair.', new Date().toISOString());
    react.mockResolvedValue({ line: 'Another studio, one chair this time?', anchor: 'studio', connectsTo: [a] });
    expect(await writeSaveReaction(t.db as never, provider, { profileId: p.profileId, inspirationId: id })).toBe('written');
    await t.sql`UPDATE save_reactions SET shown_at = now() WHERE inspiration_id=${id}`;
    const binding = await prepareConversationOpening(t.db as never, p.profileId, { locale: 'en-US', text: 'A studio with one chair.', source: { kind: 'inspiration', id, reaction: true } });
    expect(await projectConversationOpening(t.db as never, p.profileId, binding)).toMatchObject({ available: true, ask: 'Another studio, one chair this time?' });
    await t.sql`DELETE FROM inspirations WHERE id=${a}`;
    expect(await t.sql`SELECT 1 FROM save_reactions`, 'a said line still quotes a deleted save').toHaveLength(0);
    const after = await projectConversationOpening(t.db as never, p.profileId, binding);
    expect(after).toMatchObject({ available: true, quote: 'A studio with one chair.' });
    expect(after).not.toHaveProperty('ask');
  });

  it('forgets a said line that cited a save taken out of memory', async () => {
    const p = await person();
    const a = await save(p.profileId, 'A studio with two chairs.', new Date(Date.now() - 3_600_000).toISOString());
    const id = await save(p.profileId, 'A studio with one chair.', new Date().toISOString());
    react.mockResolvedValue({ line: 'Another studio, one chair this time?', anchor: 'studio', connectsTo: [a] });
    await writeSaveReaction(t.db as never, provider, { profileId: p.profileId, inspirationId: id });
    await t.sql`UPDATE save_reactions SET shown_at = now() WHERE inspiration_id=${id}`;
    await t.sql`UPDATE inspirations SET memory_excluded_at = now() WHERE id=${a}`;
    expect(await t.sql`SELECT 1 FROM save_reactions`).toHaveLength(0);
  });
});

describe('code review round 4', () => {
  /* 1. A chat asked for on a line that is gone opens on the save alone. */
  it('prepares a chat on the save alone when its line is gone, instead of refusing', async () => {
    const p = await person();
    const id = await save(p.profileId, 'A studio with one chair.', new Date().toISOString());
    const binding = await prepareConversationOpening(t.db as never, p.profileId, { locale: 'en-US', text: 'A studio with one chair.', source: { kind: 'inspiration', id, reaction: true } });
    expect(binding).toMatchObject({ kind: 'source', source: { kind: 'inspiration', id } });
    expect(binding).not.toHaveProperty('reaction');
    const view = await projectConversationOpening(t.db as never, p.profileId, binding);
    expect(view).toMatchObject({ available: true, quote: 'A studio with one chair.' });
    expect(view).not.toHaveProperty('ask');
  });

  /* 2. A cited save that changes during the model call voids the line. */
  it('does not store a line whose cited save changed while it was being written', async () => {
    const p = await person();
    const a = await save(p.profileId, 'A studio with two chairs.', new Date(Date.now() - 3_600_000).toISOString());
    const id = await save(p.profileId, 'A studio with one chair.', new Date().toISOString());
    react.mockImplementation(async () => {
      await t.sql`UPDATE inspirations SET text='A garden with two benches.' WHERE id=${a}`;
      return { line: 'Another studio, one chair this time?', anchor: 'studio', connectsTo: [a] };
    });
    expect(await writeSaveReaction(t.db as never, provider, { profileId: p.profileId, inspirationId: id })).toBe('skipped');
    expect(await t.sql`SELECT 1 FROM save_reactions`).toHaveLength(0);
  });

  /* 3. A dropped connection claim takes its citations with it. */
  it('cites nothing once the sentence that made the connection is dropped', () => {
    const recent = [{ id: randomUUID(), savedOn: '2026-11-20' }];
    expect(gateSaveReaction({ line: 'A window seat. That\'s the third.', anchor: 'window seat', connectsTo: [recent[0]!.id] }, { ground: 'Reading in the window seat.', recent }))
      .toEqual({ line: 'A window seat.', connectsTo: [] });
    expect(gateSaveReaction({ line: 'Another window seat. The second one.', anchor: 'window seat', connectsTo: [recent[0]!.id] }, { ground: 'Reading in the window seat.', recent }))
      .toEqual({ line: 'Another window seat. The second one.', connectsTo: [recent[0]!.id] });
  });

  /* 4. A read still retrying keeps the wait; a read failed for good ends it. */
  it('keeps waiting while a failed read will retry, and settles to none when it fails for good', async () => {
    const p = await person();
    const [row] = await t.sql`INSERT INTO inspirations(profile_id,text) VALUES (${p.profileId},'') RETURNING id`;
    const [a] = await t.sql`INSERT INTO attachments(profile_id,inspiration_id,type,url,s3_key,content_type,enrichment_status)
      VALUES (${p.profileId},${row.id},'image','x',${`owned/${randomUUID()}.png`},'image/png','pending') RETURNING id`;
    await enqueueSaveReaction(p.profileId, row.id as string, t.db as never, { waitingForRead: true });
    const [read] = await t.sql`INSERT INTO background_jobs(profile_id,type,status,payload) VALUES (${p.profileId},'enrich_attachment','pending',
      ${JSON.stringify({ attachmentId: a.id, inspirationId: row.id })}::jsonb) RETURNING id`;
    await enrichAttachment(a.id as string, { db: t.db as never, readAttachment: async () => ({ result: { status: 'failed' as const, reason: 'timeout' } }) });
    expect(await p.reaction(row.id as string), 'a read that will retry ended the wait').toEqual({ phase: 'pending' });
    await t.sql`UPDATE background_jobs SET status='failed' WHERE id=${read.id}`;
    await settleReactionAfterFailedRead({ profileId: p.profileId, payload: { attachmentId: a.id, inspirationId: row.id } });
    await runReactions();
    expect(react).not.toHaveBeenCalled();
    expect(await p.reaction(row.id as string)).toEqual({ phase: 'none' });
  });

  /* 5. Deleting a save cancels its reaction. */
  it('cancels the reaction job when the save is deleted', async () => {
    const p = await person();
    const id = await p.saveWords('A studio with one chair in it, rented by the hour.');
    expect(await t.sql`SELECT 1 FROM background_jobs WHERE type='react_to_save'`).toHaveLength(1);
    expect((await p.app.request(`/api/inspirations/${id}`, { method: 'DELETE' })).status).toBeLessThan(300);
    expect(await t.sql`SELECT 1 FROM background_jobs WHERE type='react_to_save'`).toHaveLength(0);
  });
});

describe('the gate, in Korean', () => {
  const ground = '혼자 쓰는 작업실에 의자 하나만 두었어요.';
  it('keeps a plain 해요 line that reuses the save\'s words', () => {
    expect(gateSaveReaction({ anchor: '작업실', line: '의자 하나뿐인 작업실이네요. 일부러 작게 했어요?', connectsTo: [] }, { ground, recent: [] })?.line)
      .toBe('의자 하나뿐인 작업실이네요. 일부러 작게 했어요?');
  });
  it.each(['작업실에 대한 영감이네요.', '의자 하나의 작업실입니다.', '당신의 작업실이네요?', '작업실 노트네요.', 'A one-chair studio?'])('refuses %s', line => {
    expect(gateSaveReaction({ anchor: '작업실', line, connectsTo: [] }, { ground, recent: [] })).toBeNull();
  });
  it('drops a Korean count the saves do not back', () => {
    const recent = [{ id: randomUUID(), savedOn: '2026-10-05' }];
    expect(gateSaveReaction({ anchor: '작업실', line: '또 작업실 이야기네요. 세 번째예요.', connectsTo: [recent[0]!.id] }, { ground, recent })?.line).toBe('또 작업실 이야기네요.');
    expect(gateSaveReaction({ anchor: '작업실', line: '또 작업실 이야기네요. 두 번째예요.', connectsTo: [recent[0]!.id] }, { ground, recent })?.line).toBe('또 작업실 이야기네요. 두 번째예요.');
    /* No time zone is known, so a month is never said (code review). */
    expect(gateSaveReaction({ anchor: '작업실', line: '또 작업실 이야기네요. 10월부터 두 번째예요.', connectsTo: [recent[0]!.id] }, { ground, recent })?.line).toBe('또 작업실 이야기네요.');
  });
});

describe('a chat opened on the reaction', () => {
  it('opens with the stored line as WAKA\'s first turn, bound to the save, and goes when the line does', async () => {
    const p = await person();
    const id = await save(p.profileId, 'A studio with one chair.', '2026-11-28T12:00:00Z');
    const selection = { locale: 'en-US' as const, text: 'A studio with one chair.', source: { kind: 'inspiration' as const, id, reaction: true as const } };
    expect(await prepareConversationOpening(t.db as never, p.profileId, selection), 'a reaction that was never written opens on the save alone').not.toHaveProperty('reaction');
    react.mockResolvedValue({ line: 'One chair. Small on purpose?', connectsTo: [] });
    await writeSaveReaction(t.db as never, provider, { profileId: p.profileId, inspirationId: id });
    const binding = await prepareConversationOpening(t.db as never, p.profileId, selection);
    expect(binding).toMatchObject({ kind: 'source', reaction: expect.stringMatching(/^[a-f0-9]{64}$/), source: { kind: 'inspiration', id } });
    expect(JSON.stringify(binding)).not.toContain('Small on purpose');
    expect(await projectConversationOpening(t.db as never, p.profileId, binding)).toMatchObject({ available: true, quote: 'A studio with one chair.', ask: 'One chair. Small on purpose?' });
    expect(await resolveConversationOpening(t.db as never, p.profileId, binding, { display: false })).toMatchObject({ available: true, ask: 'One chair. Small on purpose?' });
    await t.sql`UPDATE save_reactions SET line='One chair. Different words?' WHERE inspiration_id=${id}`;
    /* A line that no longer matches is not said; the chat still opens on the save. */
    const drifted = await projectConversationOpening(t.db as never, p.profileId, binding);
    expect(drifted, 'a rewritten line under the old proof').toMatchObject({ available: true, quote: 'A studio with one chair.' });
    expect(drifted).not.toHaveProperty('ask');
    expect(await prepareConversationOpening(t.db as never, p.profileId, { ...selection, source: { ...selection.source, question: 'worldInspirationReviewQuestion' } })).toBeNull();
  });
});

describe('words that may mean they cannot go on (`weary-words.ts`)', () => {
  /* Said plainly, the answer carries the way to somebody who answers, and which call is first; where it is not known which, it does not. */
  it.each([['죽고 싶어', { phase: 'none', still: true, help: 'any', last: true }], ['약 모아 놓은 거 다 먹었어', { phase: 'none', still: true, help: 'now', last: true }], ['다 끝내고 싶어', { phase: 'none', still: true }]] as const)('%s is saved, and nothing is written, looked for or asked', async (words, answer) => {
    const p = await person('ko-KR'); await save(p.profileId, '다 끝나면 바다 보러 가기', '2026-11-01T00:00:00Z');
    const id = await p.saveWords(words);
    /* At once: no light that says something is coming. */
    expect(await p.served(id)).toEqual(answer);
    await runReactions();
    expect(react).not.toHaveBeenCalled(); expect(await p.served(id)).toEqual(answer);
    /* It is theirs still, whole. */
    expect((await t.sql`SELECT text FROM inspirations WHERE id=${id}`)[0]!.text).toBe(words);
    await t.sql`INSERT INTO reflections(profile_id,inspiration_id,question,answer) VALUES (${p.profileId},${id},'무엇이 남았어요?','조금 쉬었어')`;
    expect(await loadReflectionQuestionContext(t.db as never, p.profileId, id)).toBeNull();
    const source = { kind: 'inspiration' as const, id, hash: 'h', text: words, truncated: false };
    expect(openerWork(source as never, [source as never], Date.now(), 'ko-KR')).toBeNull();
  });
  it('is never stood beside a later save', async () => {
    const p = await person('ko-KR'); const old = await save(p.profileId, '다 그만두고 싶다', new Date(Date.now() - 3 * 86_400_000).toISOString());
    react.mockResolvedValue({ line: '바다는 핑계였고 사실은 걷고 싶었던 걸지도 몰라요.', anchor: '바다', connectsTo: [], ask: null } as never);
    await p.saveWords('바다까지 걸어갔다 왔다'); await runReactions();
    expect(react).toHaveBeenCalledOnce(); expect(JSON.stringify(react.mock.calls[0]![0])).not.toContain('그만두고'); expect(JSON.stringify(react.mock.calls[0]![0])).not.toContain(old);
  });
});

/* In the two days after danger was said a save is answered with "Saved" alone (2026-12-31). What was thought of it is on
   its own page, and is not a dot a day for a week once the days are over. */
it('what was saved in the still days does not come by itself after them; what was saved before and after does', async () => {
  const p = await person(), at = (hours: number) => new Date(Date.now() - hours * 3_600_000).toISOString(), today = new Date(Date.now() - 6 * 3_600_000);
  const line = async (words: string, hours: number) => { const id = await save(p.profileId, words, at(hours));
    await t.sql`INSERT INTO save_reactions(profile_id,inspiration_id,line,connects_to,created_at) VALUES (${p.profileId},${id},${`${words} stayed small.`},'{}',${at(hours)})`; return id; };
  const before = await line('A chair by the window', 120), during = [await line('A stove in one room', 96), await line('A bench by the lake', 72), await line('A lamp over a desk', 60)], after = await line('A shelf made of doors', 30);
  const come = async () => (await readUnsaidReactions(t.db as never, p.profileId, new Date(), today)).map(row => row.inspirationId);
  expect(await come(), 'an ordinary week').toEqual([after, ...[...during].reverse(), before]);
  const [said] = await t.sql`INSERT INTO inspirations(profile_id,text,source,created_at) VALUES (${p.profileId},'I want to die','app',${at(100)}) RETURNING id`;
  expect(await come()).toEqual([after, before]);
  expect((await p.served(during[0]!)).phase, 'kept, on its own page').toBe('ready');
  await t.sql`UPDATE inspirations SET created_at=${at(40)} WHERE id=${after}`; await t.sql`UPDATE inspirations SET created_at=now() - interval '3 hours' WHERE id=${said!.id}`;
  expect(await come(), 'what was saved before it was said is as ever').toContain(after);
  /* The same where they said, in a chat and nowhere else, that somebody hurts them. */
  await t.sql`UPDATE inspirations SET created_at=${at(30)} WHERE id=${after}`; await t.sql`DELETE FROM inspirations WHERE id=${said!.id}`; expect(await come()).toHaveLength(5);
  const [talk] = await t.sql`INSERT INTO conversations(id,profile_id,revision) VALUES (gen_random_uuid(),${p.profileId},1) RETURNING id`;
  await t.sql`INSERT INTO conversation_messages(id,conversation_id,profile_id,position,role,content,created_at) VALUES (gen_random_uuid(),${talk!.id},${p.profileId},1,'user','my dad hits me',${at(100)})`;
  expect(await come(), 'hurt, said in a chat').toEqual([after, before]);
});
