/** THE CREATURE REACTS TO WHAT YOU JUST SAVED (founder, 2026-11-28).
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): the model provider's `reactToSave`
 * (the one outside call, a recorded fake: no live model) and the route's
 * `authMiddleware` (a fixture owner). The save, the job, the queue drain,
 * the gates, the stored line, the reaction route, the forgetting trigger and
 * the chat opening all run on real disposable SQL. */
import { randomUUID } from 'node:crypto';
import { Hono, type MiddlewareHandler } from 'hono';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createTestDatabase, type TestDatabase } from '../../test/helpers/index.js';
import type { AuthEnv } from './middleware.js';
import { setDefaultModelProviderForTests, type ModelProvider, type SaveReactionInput, type SaveReactionResult } from './model-provider.js';
import { drainBackgroundJobs } from './queue.js';
import { createInspirationsRoutes } from '../routes/inspirations.js';
import { loadSaveReactionInput, writeSaveReaction } from './save-reactions.js';
import { gateSaveReaction } from './save-reaction-gates.js';
import { enrichAttachment } from './signal-enrichment.js';
import { prepareConversationOpening, projectConversationOpening, resolveConversationOpening } from './conversation-opening.js';

let t: TestDatabase, originalUrl: string, sequence = 0;
const react = vi.fn<(input: SaveReactionInput) => Promise<SaveReactionResult>>();

beforeAll(async () => {
  t = await createTestDatabase();
  originalUrl = process.env.DB_CONNECTION_URL!;
  const url = new URL(originalUrl);
  url.searchParams.set('options', `-c search_path=${t.schemaName}`);
  process.env.DB_CONNECTION_URL = url.toString();
});
beforeEach(async () => {
  await t.truncateAll(); react.mockReset();
  /* Only the reaction is under test; every other job the save asks for waits. */
  setDefaultModelProviderForTests({ reactToSave: react } as unknown as ModelProvider);
});
afterAll(async () => { setDefaultModelProviderForTests(null); process.env.DB_CONNECTION_URL = originalUrl; await t?.cleanup(); });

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
  const reaction = async (id: string) => (await app.request(`/api/inspirations/${id}/reaction`)).json() as Promise<{ phase: string; line?: string; connectsTo?: string[] }>;
  return { profileId, app, saveWords, reaction };
}
async function save(profileId: string, text: string, at: string) {
  const [row] = await t.sql`INSERT INTO inspirations(profile_id,text,created_at) VALUES (${profileId},${text},${at}::timestamptz) RETURNING id`;
  return row.id as string;
}
/** Run only the reaction jobs, as the worker would right after the save. */
async function runReactions() {
  await t.sql`UPDATE background_jobs SET run_after = now() + interval '1 day' WHERE type <> 'react_to_save'`;
  return drainBackgroundJobs({ limit: 5, now: new Date(Date.now() + 1000) });
}

describe('a save gets one line back', () => {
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
    expect(await p.reaction(id)).toEqual({ phase: 'ready', line: 'A one-chair studio. Small on purpose?', connectsTo: [] });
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
    expect(loaded?.input.recent[0]).toEqual({ id: older[8], savedOn: '2026-10-18', excerpt: 'Earlier save number 8' });
    expect(loaded?.input.save.savedOn).toBe('2026-11-28');
  });

  it('keeps a grounded connection and its computed count', async () => {
    const p = await person();
    const a = await save(p.profileId, 'Thinking about leaving to build my own thing.', '2026-10-03T12:00:00Z');
    const b = await save(p.profileId, 'Quit notes from a founder who left to build.', '2026-10-20T12:00:00Z');
    const now = await save(p.profileId, 'Another founder story about leaving to build.', '2026-11-28T12:00:00Z');
    react.mockResolvedValue({ line: "Another one about leaving to build. That's the third.", connectsTo: [b, a] });
    expect(await writeSaveReaction(t.db as never, { reactToSave: react }, { profileId: p.profileId, inspirationId: now })).toBe('written');
    expect(await p.reaction(now)).toEqual({ phase: 'ready', line: "Another one about leaving to build. That's the third.", connectsTo: [b, a] });
  });

  it('drops an invented count but keeps the rest of the line', async () => {
    const p = await person();
    const a = await save(p.profileId, 'Thinking about leaving to build my own thing.', '2026-10-03T12:00:00Z');
    const now = await save(p.profileId, 'A founder story about leaving to build.', '2026-11-28T12:00:00Z');
    react.mockResolvedValue({ line: "Another one about leaving to build. That's the third.", connectsTo: [a] });
    expect(await writeSaveReaction(t.db as never, { reactToSave: react }, { profileId: p.profileId, inspirationId: now })).toBe('written');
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
      expect(await writeSaveReaction(t.db as never, { reactToSave: react }, { profileId: p.profileId, inspirationId: id })).toBe('refused');
    }
  });

  it('settles a reaction job too old for anyone to be waiting, without a model call', async () => {
    const p = await person();
    react.mockResolvedValue({ line: 'A one-chair studio. Small on purpose?', connectsTo: [] });
    const id = await p.saveWords('A studio with one chair in it, rented by the hour.');
    await t.sql`UPDATE background_jobs SET created_at = now() - interval '11 minutes' WHERE type='react_to_save'`;
    const pass = await runReactions();
    expect(pass.failed).toBe(0);
    expect(react).not.toHaveBeenCalled();
    expect(await p.reaction(id)).toEqual({ phase: 'none' });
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

  it('asks nothing for a save with no words', async () => {
    const p = await person();
    const response = await p.app.request('/api/inspirations', { method: 'POST', headers: { 'content-type': 'application/json', 'Idempotency-Key': randomUUID() },
      body: JSON.stringify({ text: '', attachments: [{ type: 'link', url: 'https://example.test/a' }] }) });
    expect(response.status).toBe(201);
    expect(await t.sql`SELECT 1 FROM background_jobs WHERE type='react_to_save'`).toHaveLength(0);
  });

  it('forgets the line when the save\'s words change, or a save it connected to goes', async () => {
    const p = await person();
    const a = await save(p.profileId, 'A studio with two chairs.', '2026-11-01T12:00:00Z');
    const id = await save(p.profileId, 'A studio with one chair.', '2026-11-28T12:00:00Z');
    react.mockResolvedValue({ line: 'Another studio, one chair this time?', connectsTo: [a] });
    await writeSaveReaction(t.db as never, { reactToSave: react }, { profileId: p.profileId, inspirationId: id });
    expect(await t.sql`SELECT 1 FROM save_reactions`).toHaveLength(1);
    await t.sql`DELETE FROM inspirations WHERE id=${a}`;
    expect(await t.sql`SELECT 1 FROM save_reactions`).toHaveLength(0);
    react.mockResolvedValue({ line: 'One chair. Small on purpose?', connectsTo: [] });
    await writeSaveReaction(t.db as never, { reactToSave: react }, { profileId: p.profileId, inspirationId: id });
    await t.sql`UPDATE inspirations SET text='A studio with no chairs.' WHERE id=${id}`;
    expect(await t.sql`SELECT 1 FROM save_reactions`).toHaveLength(0);
  });

  it('does not write a line about words the person changed while it was being written', async () => {
    const p = await person();
    const id = await save(p.profileId, 'A studio with one chair.', '2026-11-28T12:00:00Z');
    react.mockImplementation(async () => { await t.sql`UPDATE inspirations SET text='A garden.' WHERE id=${id}`; return { line: 'One chair. Small on purpose?', connectsTo: [] }; });
    expect(await writeSaveReaction(t.db as never, { reactToSave: react }, { profileId: p.profileId, inspirationId: id })).toBe('skipped');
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
    return { id: row.id as string, attachmentIds: ids };
  }
  const screenshot = async () => ({ result: { status: 'ready' as const, kind: 'image_description' as const, reason: null,
    text: 'Words: Rent a studio with one chair. Work alone.\nImage: A phone screenshot of a post with a small white room.' } });
  const page = async () => ({ result: { status: 'ready' as const, kind: 'page_body' as const, reason: null, text: 'A guide to renting a tiny studio by the hour.' },
    link: { title: 'The one chair studio', hostname: 'example.test', siteName: 'Example' } });
  const jobs = async (id: string) => t.sql`SELECT status::text FROM background_jobs WHERE type='react_to_save' AND payload->>'inspirationId'=${id}`;

  it('asks once the picture is read, and reacts to its words, not a raw quote of them', async () => {
    const p = await person();
    const s = await wordless(p.profileId, [{ type: 'image', url: 'synthetic-photo' }]);
    expect(await jobs(s.id), 'asked before anything was read').toHaveLength(0);
    await enrichAttachment(s.attachmentIds[0]!, { db: t.db as never, readAttachment: screenshot });
    expect(await jobs(s.id)).toEqual([{ status: 'pending' }]);
    react.mockResolvedValue({ line: 'A studio with one chair. Wanting to work alone?', connectsTo: [] });
    await runReactions();
    expect(react.mock.calls[0]![0].save.material).toContain('image words: Rent a studio with one chair');
    expect(await p.reaction(s.id)).toEqual({ phase: 'ready', line: 'A studio with one chair. Wanting to work alone?', connectsTo: [] });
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
    expect(await writeSaveReaction(t.db as never, { reactToSave: react }, { profileId: p.profileId, inspirationId: s.id })).toBe('skipped');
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

  it('asks nothing when nothing could be read, or for a save that had words', async () => {
    const p = await person();
    const s = await wordless(p.profileId, [{ type: 'image', url: 'synthetic-photo' }]);
    await enrichAttachment(s.attachmentIds[0]!, { db: t.db as never, readAttachment: async () => ({ result: { status: 'unavailable' as const, reason: 'unreadable' } }) });
    expect(await jobs(s.id)).toHaveLength(0);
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
    await writeSaveReaction(t.db as never, { reactToSave: react }, { profileId: p.profileId, inspirationId: worded });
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
    expect(await writeSaveReaction(t.db as never, { reactToSave: react }, { profileId: p.profileId, inspirationId: s.id })).toBe('skipped');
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
      expect(await writeSaveReaction(t.db as never, { reactToSave: react }, { profileId: p.profileId, inspirationId: s.id }), `${locale}: ${line}`).toBe(kept ? 'written' : 'refused');
    }
  });

  it('takes the language from the person\'s caption, not the picture', async () => {
    const p = await person('ko-KR');
    const id = await save(p.profileId, 'my next room, one chair', new Date().toISOString());
    await t.sql`INSERT INTO attachments(profile_id,inspiration_id,type,url,s3_key,content_type,enrichment_status,enrichment_kind,enrichment_text)
      VALUES (${p.profileId},${id},'image','x','owned/x.png','image/png','ready','image_description','Words: 혼자 쓰는 작업실 의자.\nImage: A room.')`;
    react.mockResolvedValue({ line: '의자 하나뿐인 작업실이네요?', connectsTo: [] });
    expect(await writeSaveReaction(t.db as never, { reactToSave: react }, { profileId: p.profileId, inspirationId: id })).toBe('refused');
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

describe('a line that landed after they moved on (founder, 2026-11-28)', () => {
  const unsaid = async (p: Awaited<ReturnType<typeof person>>) =>
    ((await (await p.app.request('/api/inspirations/reactions/unsaid')).json()) as { reaction: { inspirationId: string; line: string; text: string } | null }).reaction;
  const said = async (p: Awaited<ReturnType<typeof person>>, id: string) => p.app.request(`/api/inspirations/${id}/reaction/said`, { method: 'POST' });
  const hoursAgo = (hours: number) => new Date(Date.now() - hours * 3_600_000).toISOString();
  async function reacted(p: Awaited<ReturnType<typeof person>>, text: string, line: string, at: string) {
    const id = await save(p.profileId, text, at);
    await t.sql`INSERT INTO save_reactions(profile_id,inspiration_id,line,created_at) VALUES (${p.profileId},${id},${line},${at}::timestamptz)`;
    return id;
  }

  it('offers only the newest line not yet said, once, and never the older ones after it', async () => {
    const p = await person();
    await reacted(p, 'A studio with one chair.', 'One chair. Small on purpose?', hoursAgo(3));
    const newer = await reacted(p, 'A garden of herbs on a fire escape.', 'Herbs on a fire escape. Which ones?', hoursAgo(1));
    expect(await unsaid(p)).toEqual({ inspirationId: newer, line: 'Herbs on a fire escape. Which ones?', text: 'A garden of herbs on a fire escape.' });
    expect((await said(p, newer)).status).toBe(200);
    expect(await unsaid(p), 'an older line came back after the newest was said').toBeNull();
    expect(await unsaid(p), 'a said line repeated').toBeNull();
  });

  it('never offers a line the bubble already said, or one whose save left memory', async () => {
    const p = await person();
    const kept = await reacted(p, 'A studio with one chair.', 'One chair. Small on purpose?', hoursAgo(2));
    await said(p, kept);
    expect(await unsaid(p)).toBeNull();
    const excluded = await reacted(p, 'A garden of herbs.', 'Herbs. Which ones?', hoursAgo(1));
    await t.sql`UPDATE inspirations SET memory_excluded_at=now() WHERE id=${excluded}`;
    expect(await unsaid(p)).toBeNull();
  });

  it('never offers a line for a save older than a day', async () => {
    const p = await person();
    await reacted(p, 'A studio with one chair.', 'One chair. Small on purpose?', hoursAgo(30));
    expect(await unsaid(p)).toBeNull();
  });

  it('keeps each person\'s lines their own', async () => {
    const p = await person(), q = await person();
    const theirs = await reacted(q, 'A studio with one chair.', 'One chair. Small on purpose?', hoursAgo(2));
    expect(await unsaid(p)).toBeNull();
    expect(await (await said(p, theirs)).json()).toEqual({ said: false });
    expect(await unsaid(q)).toMatchObject({ inspirationId: theirs });
  });
});

describe('review of dec49174', () => {
  const shot = (text: string) => async () => ({ result: { status: 'ready' as const, kind: 'image_description' as const, reason: null, text } });
  async function picture(profileId: string, text = '') {
    const [row] = await t.sql`INSERT INTO inspirations(profile_id,text) VALUES (${profileId},${text}) RETURNING id`;
    const [a] = await t.sql`INSERT INTO attachments(profile_id,inspiration_id,type,url,s3_key,content_type,enrichment_status)
      VALUES (${profileId},${row.id},'image','x',${`owned/${randomUUID()}.png`},'image/png','pending') RETURNING id`;
    return { id: row.id as string, attachmentId: a.id as string };
  }
  const jobsFor = (id: string) => t.sql`SELECT 1 FROM background_jobs WHERE type='react_to_save' AND payload->>'inspirationId'=${id}`;

  /* 1. A Korean line about an English-described picture or tweet translates
     its nouns, so the noun check does not apply across languages. */
  it.each([
    ['a photo described in English', 'Words: none\nImage: A small white room with one wooden chair by a window.', '창가에 의자 하나만 둔 방이네요. 일부러 비워 둔 거예요?'],
    ['an English tweet screenshot', 'Words: Quit your job and build the thing.\nImage: A screenshot of a tweet.', '회사 그만두고 만들라는 말이네요. 마음이 끌렸어요?'],
  ])('gives a Korean speaker a Korean line about %s', async (_name, reading, line) => {
    const p = await person('ko-KR');
    const s = await picture(p.profileId);
    await enrichAttachment(s.attachmentId, { db: t.db as never, readAttachment: shot(reading) });
    react.mockResolvedValue({ line, connectsTo: [] });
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
    const s = await picture(agent.id as string);
    await enrichAttachment(s.attachmentId, { db: t.db as never, readAttachment: shot('Words: Rent a studio with one chair.\nImage: A post.') });
    expect(await jobsFor(s.id)).toHaveLength(0);
  });

  /* 3. Never for an old save, and never a second job. */
  it('asks nothing after a read of a save older than a day, or one that already had its job', async () => {
    const p = await person();
    const old = await picture(p.profileId);
    await t.sql`UPDATE inspirations SET created_at = now() - interval '30 hours' WHERE id=${old.id}`;
    await enrichAttachment(old.attachmentId, { db: t.db as never, readAttachment: shot('Words: Rent a studio with one chair.\nImage: A post.') });
    expect(await jobsFor(old.id), 'an old save was answered on a re-read').toHaveLength(0);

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
    expect(await writeSaveReaction(t.db as never, { reactToSave: react }, { profileId: p.profileId, inspirationId: s.id })).toBe('skipped');
    expect((await p.reaction(s.id)).line).toBe('One chair in a studio. Small on purpose?');
  });
});

describe('the gate, word by word', () => {
  const recent = [{ id: randomUUID(), savedOn: '2026-11-20' }];
  it('allows a banned word only when that same word is in the save', () => {
    expect(gateSaveReaction({ line: 'A song called Memory. Still playing it?', connectsTo: [] }, { ground: 'Memory, from Cats, on repeat.', recent: [] })?.line)
      .toBe('A song called Memory. Still playing it?');
    expect(gateSaveReaction({ line: 'Memory on repeat. A note to self?', connectsTo: [] }, { ground: 'Memory, from Cats, on repeat.', recent: [] })).toBeNull();
  });
  it('reads a sentence-initial month name as a name, and drops a month said mid-sentence', () => {
    expect(gateSaveReaction({ line: 'April in the window seat. A slow read?', connectsTo: [] }, { ground: 'April reading in the window seat.', recent: [] })?.line)
      .toBe('April in the window seat. A slow read?');
    expect(gateSaveReaction({ line: 'A window seat. Saved since October?', connectsTo: [] }, { ground: 'Reading in the window seat.', recent: [] })?.line)
      .toBe('A window seat.');
  });
  it('drops a "first" claim when earlier saves exist, and keeps it for a first save', () => {
    expect(gateSaveReaction({ line: 'A window seat. Your first one about reading?', connectsTo: [] }, { ground: 'Reading in the window seat.', recent })?.line).toBe('A window seat.');
    expect(gateSaveReaction({ line: 'A window seat. Your first one about reading?', connectsTo: [] }, { ground: 'Reading in the window seat.', recent: [] })?.line)
      .toBe('A window seat. Your first one about reading?');
  });
  it('never says a numeral, except quoted from the save', () => {
    expect(gateSaveReaction({ line: 'A window seat. 3 saves like it?', connectsTo: [] }, { ground: 'Reading in the window seat.', recent })?.line).toBe('A window seat.');
    expect(gateSaveReaction({ line: 'Window seat, "chapter 12" again?', connectsTo: [recent[0]!.id] }, { ground: 'Chapter 12 in the window seat.', recent })?.line)
      .toBe('Window seat, "chapter 12" again?');
  });
});

describe('the gate, in Korean', () => {
  const ground = '혼자 쓰는 작업실에 의자 하나만 두었어요.';
  it('keeps a plain 해요 line that reuses the save\'s words', () => {
    expect(gateSaveReaction({ line: '의자 하나뿐인 작업실이네요. 일부러 작게 했어요?', connectsTo: [] }, { ground, recent: [] })?.line)
      .toBe('의자 하나뿐인 작업실이네요. 일부러 작게 했어요?');
  });
  it.each(['작업실에 대한 영감이네요.', '의자 하나의 작업실입니다.', '당신의 작업실이네요?', '작업실 노트네요.', 'A one-chair studio?'])('refuses %s', line => {
    expect(gateSaveReaction({ line, connectsTo: [] }, { ground, recent: [] })).toBeNull();
  });
  it('drops a Korean count the saves do not back', () => {
    const recent = [{ id: randomUUID(), savedOn: '2026-10-05' }];
    expect(gateSaveReaction({ line: '또 작업실 이야기네요. 세 번째예요.', connectsTo: [recent[0]!.id] }, { ground, recent })?.line).toBe('또 작업실 이야기네요.');
    expect(gateSaveReaction({ line: '또 작업실 이야기네요. 두 번째예요.', connectsTo: [recent[0]!.id] }, { ground, recent })?.line).toBe('또 작업실 이야기네요. 두 번째예요.');
    /* No time zone is known, so a month is never said (code review). */
    expect(gateSaveReaction({ line: '또 작업실 이야기네요. 10월부터 두 번째예요.', connectsTo: [recent[0]!.id] }, { ground, recent })?.line).toBe('또 작업실 이야기네요.');
  });
});

describe('a chat opened on the reaction', () => {
  it('opens with the stored line as WAKA\'s first turn, bound to the save, and goes when the line does', async () => {
    const p = await person();
    const id = await save(p.profileId, 'A studio with one chair.', '2026-11-28T12:00:00Z');
    const selection = { locale: 'en-US' as const, text: 'A studio with one chair.', source: { kind: 'inspiration' as const, id, reaction: true as const } };
    expect(await prepareConversationOpening(t.db as never, p.profileId, selection), 'a reaction that was never written').toBeNull();
    react.mockResolvedValue({ line: 'One chair. Small on purpose?', connectsTo: [] });
    await writeSaveReaction(t.db as never, { reactToSave: react }, { profileId: p.profileId, inspirationId: id });
    const binding = await prepareConversationOpening(t.db as never, p.profileId, selection);
    expect(binding).toMatchObject({ kind: 'source', reaction: true, source: { kind: 'inspiration', id } });
    expect(JSON.stringify(binding)).not.toContain('Small on purpose');
    expect(await projectConversationOpening(t.db as never, p.profileId, binding)).toMatchObject({ available: true, quote: 'A studio with one chair.', ask: 'One chair. Small on purpose?' });
    expect(await resolveConversationOpening(t.db as never, p.profileId, binding, { display: false })).toMatchObject({ available: true, ask: 'One chair. Small on purpose?' });
    await t.sql`UPDATE save_reactions SET line='One chair. Different words?' WHERE inspiration_id=${id}`;
    expect(await projectConversationOpening(t.db as never, p.profileId, binding), 'a rewritten line under the old proof').toMatchObject({ available: false });
    expect(await prepareConversationOpening(t.db as never, p.profileId, { ...selection, source: { ...selection.source, question: 'worldInspirationReviewQuestion' } })).toBeNull();
  });
});
