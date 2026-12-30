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
import { loadHunchInput, offerWhatWasSaid, readCurrentHunch, writeHunchForProfile } from './hunches.js';
import { setLineReaction } from './line-reactions.js';
import { enqueueAnotherHunch, enqueueProfileHunch } from './queue.js';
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
    expect(await writeHunchForProfile(t.db as never, provider, { profileId: p.profileId })).toBe('written');
    expect(await readCurrentHunch(t.db as never, p.profileId)).toMatchObject({ body: expect.stringContaining('Am I close?'), status: 'pending' });
  });

  /* Which save's turn it is, and when, is the profile's one debounced job's
     business (`hunch-burst.db.test.ts`); a write always reads the newest saves. */
  it('replaces the pending hunch, reading the newest saves each time', async () => {
    const p = await person();
    await save(p.profileId, 'One thing.', null, new Date(Date.now() - 1000));
    await writeHunchForProfile(t.db as never, writer('About the one thing you saved. Am I close?'), { profileId: p.profileId });
    const second = await save(p.profileId, 'Another thing.');
    const provider = writer('Two things now, both about leaving. Am I close?');
    expect(await writeHunchForProfile(t.db as never, provider, { profileId: p.profileId })).toBe('written');
    expect(provider.writeHunch.mock.calls[0]![0].saves[0]!.id).toBe(second);
    const rows = await t.sql`SELECT body, status FROM hunches WHERE profile_id=${p.profileId} ORDER BY created_at`;
    expect(rows.map(row => row.status)).toEqual(['replaced', 'pending']);
  });

  /* Answered while the run was thinking: a Yes asked for the reading, a Not
     quite asked for its own run, which reads the correction. */
  it('writes nothing over a hunch answered after the run loaded its saves', async () => {
    const p = await person();
    await save(p.profileId, 'A thing worth a guess.');
    await writeHunchForProfile(t.db as never, writer('The first guess. Am I close?'), { profileId: p.profileId });
    const thinking = { writeHunch: vi.fn(async (input: HunchInput) => {
      await t.sql`UPDATE hunches SET status='declined', correction='It is about the river.', updated_at=now() WHERE profile_id=${p.profileId} AND status='pending'`;
      return { hunch: 'A guess that never heard the correction. Am I close?', inspirationIds: [input.saves[0]!.id] };
    }) };
    expect(await writeHunchForProfile(t.db as never, thinking, { profileId: p.profileId })).toBe('skipped');
    expect(await t.sql`SELECT id FROM hunches WHERE profile_id=${p.profileId} AND status='pending'`).toHaveLength(0);
    expect(await writeHunchForProfile(t.db as never, writer('About the river. Am I close?'), { profileId: p.profileId })).toBe('written');
  });

  /* Only an answer stops the write: a hunch the forget trigger deletes with
     its save while the run is thinking is no answer. */
  it('still writes when an answered hunch is forgotten while the run thinks', async () => {
    const p = await person();
    const old = await save(p.profileId, 'An old thing.', null, new Date(Date.now() - 60_000));
    await save(p.profileId, 'A newer thing.');
    await writeHunchForProfile(t.db as never, writer('About the old thing. Am I close?', i => [i.saves[1]!.id]), { profileId: p.profileId });
    await t.sql`UPDATE hunches SET status='declined', correction='It is about the newer thing.' WHERE profile_id=${p.profileId}`;
    const forgetting = { writeHunch: vi.fn(async (input: HunchInput) => {
      await t.sql`DELETE FROM inspirations WHERE id=${old}`;
      return { hunch: 'About the newer thing. Am I close?', inspirationIds: [input.saves[0]!.id] };
    }) };
    expect(await t.sql`SELECT id FROM hunches WHERE profile_id=${p.profileId} AND status='declined'`).toHaveLength(1);
    expect(await writeHunchForProfile(t.db as never, forgetting, { profileId: p.profileId })).toBe('written');
    expect(await t.sql`SELECT id FROM hunches WHERE profile_id=${p.profileId} AND status='declined'`, 'forgotten with its save').toHaveLength(0);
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
    await save(p.profileId, 'A thing.');
    const [reading] = await t.sql`INSERT INTO top_of_minds(profile_id,version,status,reason) VALUES (${p.profileId},1,'live','initial') RETURNING id`;
    await t.sql`INSERT INTO top_of_mind_entries(top_of_mind_id,type,body) VALUES (${reading!.id},'pattern','A reading that says something.')`;
    const provider = writer('Never. Am I close?');
    expect(await writeHunchForProfile(t.db as never, provider, { profileId: p.profileId })).toBe('skipped');
    expect(provider.writeHunch).not.toHaveBeenCalled();
    expect(await readCurrentHunch(t.db as never, p.profileId)).toBeNull();
  });

  /* An empty live reading said nothing and switched the hunch off for good
     (2026-11-28). A reading counts only while it shows an entry. */
  it('keeps writing while the live reading shows nothing: no entries, or only dismissed ones', async () => {
    const p = await person();
    await save(p.profileId, 'A thing.');
    const [reading] = await t.sql`INSERT INTO top_of_minds(profile_id,version,status,reason) VALUES (${p.profileId},1,'live','initial') RETURNING id`;
    expect(await writeHunchForProfile(t.db as never, writer('About a thing. Am I close?'), { profileId: p.profileId })).toBe('written');
    await t.sql`INSERT INTO top_of_mind_entries(top_of_mind_id,type,body,dismissed_at) VALUES (${reading!.id},'pattern','Dismissed words.',now())`;
    expect(await readCurrentHunch(t.db as never, p.profileId)).toMatchObject({ body: 'About a thing. Am I close?' });
  });

  /* Founder, 2026-12-22, of hunches that joined unrelated saves: "stupid".
     Which saves belong together is the signals' finding, never the writer's. */
  it('offers as kin only saves one standing signal holds together', async () => {
    const p = await person();
    const river = await save(p.profileId, 'Walked home the long way to hear the river.');
    const stairs = await save(p.profileId, 'Took the stairs so I could think.');
    const market = await save(p.profileId, 'A loud market at noon.');
    const [walking] = await t.sql`INSERT INTO signals(profile_id,statement) VALUES (${p.profileId},'Thinking while walking') RETURNING id`;
    const [alone] = await t.sql`INSERT INTO signals(profile_id,statement) VALUES (${p.profileId},'Noise') RETURNING id`;
    const [gone] = await t.sql`INSERT INTO signals(profile_id,statement,status,dismissed_at) VALUES (${p.profileId},'Dismissed',${'retired'},now()) RETURNING id`;
    for (const [signal, save] of [[walking, river], [walking, stairs], [alone, market], [gone, market], [gone, river]] as const)
      await t.sql`INSERT INTO signal_evidence(profile_id,owner_profile_id,signal_id,inspiration_id) VALUES (${p.profileId},${p.profileId},${signal!.id},${save})`;
    const input = await loadHunchInput(t.db as never, p.profileId);
    expect(input?.kin).toEqual([{ statement: 'Thinking while walking', saveIds: expect.arrayContaining([river, stairs]) }]);
    expect(input?.kin?.[0]?.saveIds).toHaveLength(2);
  });
  it("carries each save's domain-free why as a hint toward far pairs", async () => {
    const p = await person();
    const cabin = await save(p.profileId, 'A cabin someone built by hand.');
    const bakery = await save(p.profileId, 'A baker who mills her own flour.');
    await t.sql`INSERT INTO save_reactions(profile_id,inspiration_id,line,why) VALUES (${p.profileId},${cabin},'A cabin.','living inside the thing you made')`;
    const input = await loadHunchInput(t.db as never, p.profileId);
    expect(input?.saves.find(row => row.id === cabin)?.why).toBe('living inside the thing you made');
    expect(input?.saves.find(row => row.id === bakery)?.why).toBeUndefined();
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
    // The profile's one hunch job, run now: the person is waiting for the new guess.
    expect(await t.sql`SELECT idempotency_key, run_after <= now() AS due FROM background_jobs WHERE type='generate_hunch' AND profile_id=${p.profileId}`)
      .toEqual([{ idempotency_key: `generate_hunch:${p.profileId}`, due: true }]);
    expect((await loadHunchInput(t.db as never, p.profileId))?.declined).toEqual([{ body: 'About leaving. Am I close?', correction: 'It is about room to grow.' }]);
  });

  /* An answer commits under the hunch lock, so a run thinking meanwhile
     sees it at its own commit and writes nothing over it. */
  it('keeps a run that was thinking from writing over a Yes given meanwhile', async () => {
    const p = await person(); const r = await routed(p);
    await save(p.profileId, 'A thing.');
    await writeHunchForProfile(t.db as never, writer('About a thing. Am I close?'), { profileId: p.profileId });
    const open = (await r.current())!;
    const answering = { writeHunch: vi.fn(async (input: HunchInput) => {
      expect((await r.answer(open.id, { answer: 'yes' })).status).toBe(200);
      return { hunch: 'A guess that missed the Yes. Am I close?', inspirationIds: [input.saves[0]!.id] };
    }) };
    expect(await writeHunchForProfile(t.db as never, answering, { profileId: p.profileId })).toBe('skipped');
    expect(await t.sql`SELECT id FROM hunches WHERE profile_id=${p.profileId} AND status='pending'`).toHaveLength(0);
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

/* Found by walking twelve quiet days (2026-12-30): 🤔 said "a few days", and the guess stood there the next morning. */
describe('a guess they are thinking over', () => {
  it('gives its place at once to another that still holds, and comes back when its days are over', async () => {
    const p = await person(), db = t.db as never;
    const one = await save(p.profileId, 'A call I ask about twice.', null, new Date(Date.now() - 60_000)), two = await save(p.profileId, 'Her voice on the machine.');
    await writeHunchForProfile(db, writer('A call you ask about twice is one to write down.', () => [one]), { profileId: p.profileId });
    await writeHunchForProfile(db, writer('A voice goes first, so you hurry to keep it.', () => [two]), { profileId: p.profileId });
    const said = await readCurrentHunch(db, p.profileId);
    expect(said).toMatchObject({ body: 'A voice goes first, so you hurry to keep it.', newest: said!.id, others: [{ body: 'A call you ask about twice is one to write down.', inspirationIds: [one] }] });
    await setLineReaction(db, { accountId: p.accountId, profileId: p.profileId, entryId: said!.id, line: said!.body, kind: 'think' });
    expect(await readCurrentHunch(db, p.profileId), 'it stands there again').toMatchObject({ body: 'A call you ask about twice is one to write down.', newest: said!.id });
    await t.sql`UPDATE line_reactions SET created_at = now() - interval '8 days'`; await t.sql`UPDATE hunches SET created_at = created_at - interval '8 days'`;
    expect(await readCurrentHunch(db, p.profileId)).toMatchObject({ body: 'A voice goes first, so you hurry to keep it.' });
  });
});

/* The same walk: four things saved in one sitting are no reading, and one guess stood on every day after it. */
describe('home has said all its guesses', () => {
  const LINES = { slot: 'Maybe the radio slot is a reason to pick one song and mean it.', driver: 'Maybe the bus driver is keeping a promise nobody asked for.' };
  async function fourthDay() {
    const p = await person(), db = t.db as never, old = new Date(Date.now() - 4 * 86_400_000);
    const slot = await save(p.profileId, 'Booked the campus radio slot', null, old), driver = await save(p.profileId, 'Bus driver waves at every other bus', null, old);
    for (const [id, line] of [[slot, LINES.slot], [driver, LINES.driver]]) await t.sql`INSERT INTO save_reactions(profile_id,inspiration_id,line,does,created_at) VALUES (${p.profileId},${id!},${line!},'idea',${old.toISOString()}::timestamptz)`;
    await writeHunchForProfile(db, writer('The song and the wave are both for whoever is there.', input => input.saves.map(row => row.id)), { profileId: p.profileId });
    await t.sql`UPDATE hunches SET created_at = ${old.toISOString()}::timestamptz`;
    return { ...p, db, slot, driver };
  }
  it('what WAKA said of each save takes its turn as a guess, once, for no call', async () => {
    const p = await fourthDay();
    expect(await offerWhatWasSaid(p.db, p.profileId)).toBe('offered');
    const heard = (await readCurrentHunch(p.db, p.profileId))!;
    expect(heard.body, 'the guess across them is not the newest any more').toContain('whoever is there');
    expect(heard.others.map(row => [row.body, row.inspirationIds]).sort()).toEqual([[LINES.driver, [p.driver]], [LINES.slot, [p.slot]]].sort());
    expect(heard.others.every(row => row.said !== undefined) && heard.said === undefined, 'which of them was a reply is not told').toBe(true);
    expect(heard.others.map(row => row.does), 'the same sentence lost what it does, and so its faces').toEqual(['idea', 'idea']);
    /* One lifted before the word was kept with it has it from the reply it is. */
    await t.sql`UPDATE hunches SET does = NULL WHERE profile_id = ${p.profileId}`;
    expect((await readCurrentHunch(p.db, p.profileId))!.others.map(row => row.does)).toEqual(['idea', 'idea']);
    expect(await offerWhatWasSaid(p.db, p.profileId), 'the same two again').toBe('none');
  });
  it('offers nothing they refused, nothing while a save is new, and nothing over a reading', async () => {
    const p = await fourthDay();
    await offerWhatWasSaid(p.db, p.profileId);
    const slot = (await readCurrentHunch(p.db, p.profileId))!.others.find(row => row.body === LINES.slot)!;
    await setLineReaction(p.db, { accountId: p.accountId, profileId: p.profileId, entryId: slot.id, line: slot.body, kind: 'no' });
    expect(JSON.stringify(await readCurrentHunch(p.db, p.profileId))).not.toContain('radio slot');
    await save(p.profileId, 'A new thing.');
    expect(await offerWhatWasSaid(p.db, p.profileId)).toBe('not_now');
  });
  it('one they said has gone quiet is not lifted by a guess: not offered, not standing, not read for another; until something new touches it', async () => {
    const p = await fourthDay();
    const goesQuiet = () => t.sql`INSERT INTO brought_back(profile_id, group_id, inspiration_id, kind, answer, answered_at) VALUES (${p.profileId}, NULL, ${p.slot!}, 'alone', 'gone_quiet', now())`;
    await offerWhatWasSaid(p.db, p.profileId);
    const bodies = async () => { const heard = await readCurrentHunch(p.db, p.profileId); return [heard, ...heard?.others ?? []].flatMap(row => row?.body ?? []); };
    expect(await bodies(), 'it stood before they said so').toContain(LINES.slot);
    await goesQuiet();
    expect(await bodies()).toEqual([LINES.driver]);
    expect((await loadHunchInput(p.db, p.profileId, true))!.saves.map(row => row.id)).toEqual([p.driver]);
    expect((await loadHunchInput(p.db, p.profileId))!.saves.map(row => row.id), 'a guess about something new reads what it did').toContain(p.slot);
    await t.sql`DELETE FROM hunches WHERE body = ${LINES.slot} OR body = ${LINES.driver}`;
    await offerWhatWasSaid(p.db, p.profileId);
    expect((await t.sql`SELECT body FROM hunches WHERE profile_id = ${p.profileId}`).map(row => row.body)).not.toContain(LINES.slot);
    const newer = await save(p.profileId, 'The radio people asked again', null, new Date(Date.now() + 60_000));
    await t.sql`INSERT INTO save_reactions(profile_id, inspiration_id, line, connects_to) VALUES (${p.profileId}, ${newer!}, 'They asked twice now.', ARRAY[${p.slot!}]::uuid[])`;
    expect((await loadHunchInput(p.db, p.profileId, true))!.saves.map(row => row.id)).toContain(p.slot);
  });
  it.each(['pending', 'running'])('an ask for something new that joins another one that is %s makes it an ordinary guess', async status => {
    const p = await fourthDay(), job = async () => (await t.sql`SELECT payload, rerun_requested FROM background_jobs WHERE type='generate_hunch' AND profile_id=${p.profileId}`)[0]!;
    expect(await enqueueAnotherHunch(p.profileId, p.db)).not.toBeNull();
    await t.sql`UPDATE background_jobs SET status = ${status}::background_job_status, locked_at = now()`;
    await save(p.profileId, 'A new thing.'); await enqueueProfileHunch(p.profileId, p.db);
    const row = await job();
    expect(row.payload.another).toBeUndefined(); expect(row.payload.burst).toBe(true); expect(row.rerun_requested).toBe(status === 'running');
  });
  it('then one more is asked for, once a week and no more, and it is never one it said before', async () => {
    const p = await fourthDay(), jobs = () => t.sql`SELECT payload, status FROM background_jobs WHERE type='generate_hunch' AND profile_id=${p.profileId}`;
    await offerWhatWasSaid(p.db, p.profileId);
    expect(await enqueueAnotherHunch(p.profileId, p.db)).not.toBeNull();
    expect(await jobs()).toMatchObject([{ payload: { burst: true, another: true }, status: 'pending' }]);
    expect(await enqueueAnotherHunch(p.profileId, p.db), 'asked twice').toBeNull();
    const again = writer(LINES.driver);
    expect(await writeHunchForProfile(p.db, again, { profileId: p.profileId, another: true })).toBe('skipped');
    expect(again.writeHunch.mock.calls[0]![0].said).toEqual(expect.arrayContaining(['The song and the wave are both for whoever is there.', LINES.slot]));
    await t.sql`UPDATE background_jobs SET status='succeeded', updated_at = now() - interval '6 days'`;
    expect(await enqueueAnotherHunch(p.profileId, p.db), 'a second in one week').toBeNull();
    await t.sql`UPDATE background_jobs SET updated_at = now() - interval '8 days'`;
    expect(await enqueueAnotherHunch(p.profileId, p.db)).not.toBeNull();
  });
});
