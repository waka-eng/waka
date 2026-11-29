/** A HUNCH FROM THE FIRST SAVES (insight goal, phase 3, 2026-11-26).
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): the model provider's `writeHunch` (the
 * one outside call) and the route's `authMiddleware` (a fixture owner) and
 * `affirm` (the feedback write, which has its own suite). Writing, replacing,
 * skipping, the answer endpoint, the queued follow-up and the trigger that
 * forgets a hunch with its save all run on real disposable SQL. */
import { randomUUID } from 'node:crypto';
import { Hono } from 'hono';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createTestDatabase, type TestDatabase } from '../../test/helpers/index.js';
import { HUNCH_RECHECK_MAX_MS, HUNCH_RECHECK_MIN_MS, loadHunchInput, readCurrentHunch, writeHunchForProfile } from './hunches.js';
import { createHunchRoutes } from '../routes/hunches.js';
import type { AuthEnv } from './middleware.js';
import type { HunchInput } from './model-provider.js';

let t: TestDatabase, sequence = 0;
beforeEach(async () => { t ??= await createTestDatabase(); await t.truncateAll(); });
afterAll(async () => { await t?.cleanup(); });

async function person(locale = 'en-US') {
  const [account] = await t.sql`INSERT INTO accounts(email) VALUES (${`hunch-${++sequence}@example.test`}) RETURNING id`;
  const [profile] = await t.sql`INSERT INTO profiles(account_id,type,name,preferred_locale) VALUES (${account.id},'human','Reader',${locale}) RETURNING id`;
  return { accountId: account.id as string, profileId: profile.id as string };
}
async function save(profileId: string, text: string, prompt: string | null = null, at = new Date()) {
  const [row] = await t.sql`INSERT INTO inspirations(profile_id,text,prompt,created_at) VALUES (${profileId},${text},${prompt},${at.toISOString()}::timestamptz) RETURNING id`;
  return row.id as string;
}
async function askedFor(profileId: string, inspirationId: string, status = 'pending', askedAt = new Date(), lockedAt: Date | null = null) {
  await t.sql`INSERT INTO background_jobs(profile_id,type,payload,status,created_at,locked_at)
    VALUES (${profileId},'generate_hunch',${JSON.stringify({ inspirationId })}::jsonb,${status}::background_job_status,
      ${askedAt.toISOString()}::timestamptz,${lockedAt?.toISOString() ?? null}::timestamptz)`;
}
const writer = (hunch: string, pick: (input: HunchInput) => string[] = input => [input.saves[0]!.id]) =>
  ({ writeHunch: vi.fn(async (input: HunchInput) => ({ hunch, inspirationIds: pick(input) })) });

describe('writing a hunch', () => {
  it('reads the newest saves with their questions, and writes one pending hunch citing them', async () => {
    const p = await person();
    const quit = await save(p.profileId, 'I want to quit my job.', 'Tell me about a conversation you keep thinking about', new Date(Date.now() - 1000));
    const walk = await save(p.profileId, 'Walked home the long way to hear the river.');
    const input = await loadHunchInput(t.db as never, p.profileId);
    expect(input?.saves.map(row => row.id)).toEqual([walk, quit]);
    expect(input?.saves[1]?.prompt).toBe('Tell me about a conversation you keep thinking about');
    const provider = writer('You keep choosing the slow way out of places that hold you. Am I close?', i => i.saves.map(s => s.id));
    expect(await writeHunchForProfile(t.db as never, provider, { profileId: p.profileId, newestId: walk })).toBe('written');
    expect(await readCurrentHunch(t.db as never, p.profileId)).toMatchObject({ body: expect.stringContaining('Am I close?'), status: 'pending' });
  });

  it('replaces the pending hunch, and drops a job a newer save has overtaken', async () => {
    const p = await person();
    const first = await save(p.profileId, 'One thing.', null, new Date(Date.now() - 1000));
    await writeHunchForProfile(t.db as never, writer('About the one thing you saved. Am I close?'), { profileId: p.profileId, newestId: first });
    const second = await save(p.profileId, 'Another thing.');
    // The newer save asked for its own hunch, which reads everything again.
    await askedFor(p.profileId, second);
    expect(await writeHunchForProfile(t.db as never, writer('Stale. Am I close?'), { profileId: p.profileId, newestId: first })).toBe('waiting');
    await writeHunchForProfile(t.db as never, writer('Two things now, both about leaving. Am I close?'), { profileId: p.profileId, newestId: second });
    const rows = await t.sql`SELECT body, status FROM hunches WHERE profile_id=${p.profileId} ORDER BY created_at`;
    expect(rows.map(row => row.status)).toEqual(['replaced', 'pending']);
  });

  /* A newer save that asks for nothing (an agent's save, one whose job
     failed for good, or one whose job ran before this save could be read)
     used to drop this job anyway, and the person heard no hunch until their
     next app save (2026-11-28). */
  it('yields only to a newer save that asked for a hunch, and only while its job can still write', async () => {
    const p = await person();
    const mine = await save(p.profileId, 'Walked home the long way to hear the river.', null, new Date(Date.now() - 60_000));
    const agents = await save(p.profileId, 'An agent noticed the river walk again.', null, new Date(Date.now() - 30_000));
    const write = () => writeHunchForProfile(t.db as never, writer('You take the long way for the river. Am I close?', i => [i.saves[1]!.id]),
      { profileId: p.profileId, newestId: mine, staleLockSeconds: 15 * 60 });
    expect(await write(), 'a newer save that asked for nothing').toBe('written');
    await askedFor(p.profileId, agents, 'failed');
    expect(await write(), 'its job failed for good').toBe('written');
    await t.sql`DELETE FROM background_jobs`;
    await askedFor(p.profileId, agents, 'succeeded');
    expect(await write(), 'its job ran: the newer save had its turn').toBe('skipped');
    await t.sql`DELETE FROM background_jobs`;
    await askedFor(p.profileId, agents, 'pending');
    expect(await write(), 'its job is pending').toBe('waiting');
    await t.sql`DELETE FROM background_jobs`;
    await askedFor(p.profileId, agents, 'running', new Date(), new Date());
    expect(await write(), 'its job is running on a live lease').toBe('waiting');
    await t.sql`DELETE FROM background_jobs`;
    await askedFor(p.profileId, agents, 'running', new Date(), new Date(Date.now() - 60 * 60 * 1000));
    expect(await write(), 'a dead lease never blocks').toBe('written');
    await t.sql`DELETE FROM background_jobs`;
    // An older save's job never holds a newer one back.
    await askedFor(p.profileId, mine, 'pending');
    expect(await writeHunchForProfile(t.db as never, writer('Newest first. Am I close?'), { profileId: p.profileId, newestId: agents })).toBe('written');
    expect((await t.sql`SELECT status FROM hunches WHERE profile_id=${p.profileId} ORDER BY created_at`).map(row => row.status))
      .toEqual(['replaced', 'replaced', 'replaced', 'pending']);
  });

  it("wakes at the newer job's due time, at most five minutes out, and gives up waiting after an hour", async () => {
    const p = await person();
    const mine = await save(p.profileId, 'Walked home the long way.', null, new Date(Date.now() - 60_000));
    const newer = await save(p.profileId, 'Walked to the river.', null, new Date(Date.now() - 30_000));
    await t.sql`INSERT INTO background_jobs(profile_id,type,payload,run_after)
      VALUES (${p.profileId},'generate_hunch',${JSON.stringify({ inspirationId: newer })}::jsonb,now() + interval '2 minutes')`;
    const provider = writer('Never written. Am I close?');
    let wakeAt: Date | null = null;
    expect(await writeHunchForProfile(t.db as never, provider, { profileId: p.profileId, newestId: mine, askedAt: new Date(), onWaiting: at => { wakeAt = at; } })).toBe('waiting');
    expect(wakeAt!.getTime() - Date.now()).toBeGreaterThan(100_000);
    expect(wakeAt!.getTime() - Date.now()).toBeLessThanOrEqual(HUNCH_RECHECK_MAX_MS);
    await t.sql`UPDATE background_jobs SET run_after = now() + interval '1 day'`;
    expect(await writeHunchForProfile(t.db as never, provider, { profileId: p.profileId, newestId: mine, askedAt: new Date(), onWaiting: at => { wakeAt = at; } })).toBe('waiting');
    expect(wakeAt!.getTime() - Date.now()).toBeLessThanOrEqual(HUNCH_RECHECK_MAX_MS);
    // Due now: never sooner than the floor.
    await t.sql`UPDATE background_jobs SET run_after = now()`;
    expect(await writeHunchForProfile(t.db as never, provider, { profileId: p.profileId, newestId: mine, askedAt: new Date(), onWaiting: at => { wakeAt = at; } })).toBe('waiting');
    expect(wakeAt!.getTime() - Date.now()).toBeGreaterThanOrEqual(HUNCH_RECHECK_MIN_MS - 1_000);
    expect(await writeHunchForProfile(t.db as never, provider, { profileId: p.profileId, newestId: mine, askedAt: new Date(Date.now() - 2 * 60 * 60 * 1000) }),
      'an hour of waiting settles it').toBe('skipped');
    expect(provider.writeHunch).not.toHaveBeenCalled();
  });

  it('settles without a model call when its own save is gone', async () => {
    const p = await person();
    const kept = await save(p.profileId, 'Another thing to guess from.', null, new Date(Date.now() - 60_000));
    const mine = await save(p.profileId, 'A thing.');
    await t.sql`UPDATE inspirations SET memory_excluded_at=now() WHERE id=${mine}`;
    const provider = writer('Never written. Am I close?');
    expect(await writeHunchForProfile(t.db as never, provider, { profileId: p.profileId, newestId: mine })).toBe('skipped');
    await t.sql`DELETE FROM inspirations WHERE id=${mine}`;
    expect(await writeHunchForProfile(t.db as never, provider, { profileId: p.profileId, newestId: mine })).toBe('skipped');
    expect(provider.writeHunch).not.toHaveBeenCalled();
    expect(kept).toBeTruthy();
  });

  /* THE HUNCH FOR A BURST BELONGS TO ITS NEWEST SAVE (round 3). The older
     save's model call started before the newer save arrived: its hunch from
     the older material never lands; the newer save's is the one written. */
  it("writes the newest save's hunch when an older job was already thinking", async () => {
    const p = await person();
    const older = await save(p.profileId, 'Took the stairs to think.', null, new Date(Date.now() - 60_000));
    let newer = '';
    const thinking = { writeHunch: vi.fn(async (input: HunchInput) => {
      newer = await save(p.profileId, 'Walked to the station in the quiet.');
      await askedFor(p.profileId, newer, 'pending');
      return { hunch: 'The older guess. Am I close?', inspirationIds: [input.saves[0]!.id] };
    }) };
    expect(await writeHunchForProfile(t.db as never, thinking, { profileId: p.profileId, newestId: older, askedAt: new Date(), staleLockSeconds: 900 })).toBe('skipped');
    expect(await writeHunchForProfile(t.db as never, writer('The newest guess. Am I close?'), { profileId: p.profileId, newestId: newer, staleLockSeconds: 900 })).toBe('written');
    expect((await t.sql`SELECT body FROM hunches WHERE profile_id=${p.profileId}`).map(row => row.body)).toEqual(['The newest guess. Am I close?']);
  });

  it('still gives the newest save its hunch after a backlog of more than an hour', async () => {
    const p = await person();
    const hoursAgo = new Date(Date.now() - 2 * 60 * 60 * 1000);
    const older = await save(p.profileId, 'Took the stairs to think.', null, new Date(hoursAgo.getTime() - 60_000));
    const newer = await save(p.profileId, 'Walked to the station in the quiet.', null, hoursAgo);
    await askedFor(p.profileId, older, 'pending', hoursAgo);
    await askedFor(p.profileId, newer, 'pending', hoursAgo);
    const stale = writer('The older guess. Am I close?');
    expect(await writeHunchForProfile(t.db as never, stale, { profileId: p.profileId, newestId: older, askedAt: hoursAgo, staleLockSeconds: 900 })).toBe('skipped');
    expect(stale.writeHunch).not.toHaveBeenCalled();
    expect(await writeHunchForProfile(t.db as never, writer('The newest guess. Am I close?'), { profileId: p.profileId, newestId: newer, askedAt: hoursAgo, staleLockSeconds: 900 })).toBe('written');
    expect((await t.sql`SELECT body FROM hunches WHERE profile_id=${p.profileId}`).map(row => row.body)).toEqual(['The newest guess. Am I close?']);
  });

  it('never leaves two pending hunches when two writers commit at once', async () => {
    const p = await person();
    await save(p.profileId, 'A thing worth a guess.');
    const both = await Promise.all([1, 2].map(n => writeHunchForProfile(t.db as never, writer(`Guess ${n} about a thing. Am I close?`), { profileId: p.profileId })));
    expect(both).toEqual(['written', 'written']);
    expect(await t.sql`SELECT id FROM hunches WHERE profile_id=${p.profileId} AND status='pending'`).toHaveLength(1);
  });

  it('writes nothing once a reading is live', async () => {
    const p = await person();
    const id = await save(p.profileId, 'A thing.');
    const [reading] = await t.sql`INSERT INTO top_of_minds(profile_id,version,status,reason) VALUES (${p.profileId},1,'live','initial') RETURNING id`;
    await t.sql`INSERT INTO top_of_mind_entries(top_of_mind_id,type,body) VALUES (${reading!.id},'pattern','A reading that says something.')`;
    const provider = writer('Never. Am I close?');
    expect(await writeHunchForProfile(t.db as never, provider, { profileId: p.profileId, newestId: id })).toBe('skipped');
    expect(provider.writeHunch).not.toHaveBeenCalled();
    expect(await readCurrentHunch(t.db as never, p.profileId)).toBeNull();
  });

  /* An empty live reading said nothing and switched the hunch off for good
     (2026-11-28). A reading counts only while it shows an entry. */
  it('keeps writing while the live reading shows nothing: no entries, or only dismissed ones', async () => {
    const p = await person();
    const id = await save(p.profileId, 'A thing.');
    const [reading] = await t.sql`INSERT INTO top_of_minds(profile_id,version,status,reason) VALUES (${p.profileId},1,'live','initial') RETURNING id`;
    expect(await writeHunchForProfile(t.db as never, writer('About a thing. Am I close?'), { profileId: p.profileId, newestId: id })).toBe('written');
    await t.sql`INSERT INTO top_of_mind_entries(top_of_mind_id,type,body,dismissed_at) VALUES (${reading!.id},'pattern','Dismissed words.',now())`;
    expect(await readCurrentHunch(t.db as never, p.profileId)).toMatchObject({ body: 'About a thing. Am I close?' });
  });

  it('reads an image, link or recording saved without typed words', async () => {
    const p = await person();
    const photo = await save(p.profileId, '');
    await t.sql`INSERT INTO attachments(profile_id,inspiration_id,type,url,enrichment_status,enrichment_kind,enrichment_text)
      VALUES (${p.profileId},${photo},'image','https://example.test/a.jpg','ready','image_description','Words: before they decide what they are\nImage: a city street at dawn')`;
    const pending = await save(p.profileId, '');
    await t.sql`INSERT INTO attachments(profile_id,inspiration_id,type,url,enrichment_status)
      VALUES (${p.profileId},${pending},'image','https://example.test/b.jpg','pending')`;
    const input = await loadHunchInput(t.db as never, p.profileId);
    // The photo still being read is skipped until its reading is ready.
    expect(input?.saves.map(row => row.id)).toEqual([photo]);
    expect(input?.saves[0]?.material).toContain('image words: before they decide what they are');
    expect(input?.saves[0]?.material).toContain('image shows: a city street at dawn');
  });

  it('forgets a hunch when a save it cites is deleted or its words change', async () => {
    const p = await person();
    const id = await save(p.profileId, 'A thing.');
    await writeHunchForProfile(t.db as never, writer('About a thing. Am I close?'), { profileId: p.profileId });
    await t.sql`UPDATE inspirations SET text='Other words' WHERE id=${id}`;
    expect(await t.sql`SELECT id FROM hunches`).toHaveLength(0);
    await writeHunchForProfile(t.db as never, writer('About other words. Am I close?'), { profileId: p.profileId });
    await t.sql`DELETE FROM inspirations WHERE id=${id}`;
    expect(await t.sql`SELECT id FROM hunches`).toHaveLength(0);
    /* And when a save it cites is excluded from memory (code review,
       2026-11-26): its words were the hunch's source. */
    const kept = await save(p.profileId, 'Another thing.');
    await writeHunchForProfile(t.db as never, writer('About another thing. Am I close?'), { profileId: p.profileId });
    expect(await t.sql`SELECT id FROM hunches WHERE status='pending'`).toHaveLength(1);
    await t.sql`UPDATE inspirations SET memory_excluded_at=now() WHERE id=${kept}`;
    expect(await t.sql`SELECT id FROM hunches`, 'a hunch outlived a save excluded from memory').toHaveLength(0);
  });
});

describe('answering a hunch', () => {
  async function routed(p: Awaited<ReturnType<typeof person>>) {
    const affirm = vi.fn(async () => null);
    const routes = new Hono<AuthEnv>();
    routes.route('/', createHunchRoutes({ getDatabase: () => t.db as never, affirm: affirm as never,
      authMiddleware: async (c, next) => { c.set('session', { sessionId: randomUUID(), account: { id: p.accountId, email: 'x@example.test' },
        profile: { id: p.profileId, accountId: p.accountId, type: 'human', name: 'Reader', preferredLocale: 'en-US' } } as never); await next(); } }));
    const current = async () => ((await (await routes.request('/')).json()) as { hunch: { id: string; body: string } | null }).hunch;
    return { routes, affirm, current, answer: (id: string, body: unknown) => routes.request(`/${id}/answer`, { method: 'POST',
      headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }) };
  }

  it('Yes affirms it, affirms the signals behind its saves, and asks for the reading at once', async () => {
    const p = await person(); const r = await routed(p);
    const id = await save(p.profileId, 'A thing.');
    const [signal] = await t.sql`INSERT INTO signals(profile_id,statement,status) VALUES (${p.profileId},'A pattern','emerging') RETURNING id`;
    await t.sql`INSERT INTO signal_evidence(profile_id,owner_profile_id,signal_id,inspiration_id) VALUES (${p.profileId},${p.profileId},${signal.id},${id})`;
    await writeHunchForProfile(t.db as never, writer('About a thing. Am I close?'), { profileId: p.profileId });
    const hunch = (await r.current())!;
    expect(hunch.body).toBe('About a thing. Am I close?');
    expect((await r.answer(hunch.id, { answer: 'yes' })).status).toBe(200);
    expect((await t.sql`SELECT status FROM hunches WHERE id=${hunch.id}`)[0]!.status).toBe('affirmed');
    expect(r.affirm).toHaveBeenCalledWith(expect.anything(), { profileId: p.profileId, targetType: 'signal', targetId: signal.id, value: 'true' });
    expect(await t.sql`SELECT id FROM background_jobs WHERE type='refresh_top_of_mind' AND profile_id=${p.profileId}`).toHaveLength(1);
    expect(await r.current(), 'an answered hunch is still said').toBeNull();
    expect((await r.answer(hunch.id, { answer: 'yes' })).status, 'a hunch answered twice').toBe(409);
  });

  it('Not quite keeps what was said instead, and asks for a new hunch that must honour it', async () => {
    const p = await person(); const r = await routed(p);
    await save(p.profileId, 'A thing.');
    await writeHunchForProfile(t.db as never, writer('About leaving. Am I close?'), { profileId: p.profileId });
    const hunch = (await r.current())!;
    expect((await r.answer(hunch.id, { answer: 'not_quite' })).status, 'Not quite without words').toBe(400);
    expect((await r.answer(hunch.id, { answer: 'not_quite', correction: 'It is about room to grow.' })).status).toBe(200);
    expect(await t.sql`SELECT status, correction FROM hunches WHERE id=${hunch.id}`).toEqual([{ status: 'declined', correction: 'It is about room to grow.' }]);
    expect(await t.sql`SELECT payload FROM background_jobs WHERE type='generate_hunch' AND profile_id=${p.profileId}`).toEqual([{ payload: { afterHunchId: hunch.id } }]);
    expect((await loadHunchInput(t.db as never, p.profileId))?.declined).toEqual([{ body: 'About leaving. Am I close?', correction: 'It is about room to grow.' }]);
  });

  it("refuses another person's hunch", async () => {
    const owner = await person(), stranger = await person();
    await save(owner.profileId, 'A thing.');
    await writeHunchForProfile(t.db as never, writer('About a thing. Am I close?'), { profileId: owner.profileId });
    const [row] = await t.sql`SELECT id FROM hunches`;
    expect((await (await routed(stranger)).answer(row!.id, { answer: 'yes' })).status).toBe(409);
    expect((await t.sql`SELECT status FROM hunches`)[0]!.status).toBe('pending');
  });
});
