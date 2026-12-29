/** THE PERSON'S ANSWERS STEER WHAT IS WRITTEN NEXT, through real refreshes
 * (founder, 2026-12-26: "why are they still not wow-inducing?").
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): the model provider, with recorded
 * replies, so what the writer is shown and what it answers are known; and
 * the read of the saves' vectors, with plain unit vectors at chosen angles,
 * so which pairs are close is known without an embedding space. The
 * answers themselves are real rows written through the real doors (the
 * feedback writer, the entry's dismiss and restore), and selection, the
 * pair, the gates, the versioned write and the erasure cascade all run on
 * real disposable SQL. No live model is called. */
import { afterAll, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { approveReadingReview } from '../../test/helpers/top-of-mind-review.js';
import { createTestDatabase, type TestDatabase } from '../../test/helpers/index.js';
import { buildTopOfMindSynthesisRequest } from '../queue/gemini.js';
import { createFeedbackForProfile } from '../routes/feedback.js';
import { getLiveTopOfMind, updateLiveEntry } from '../routes/top-of-mind.js';
import { readConversationReadings } from './conversation-readings.js';
import { getDb } from './db.js';
import type { ModelProvider, TopOfMindJudgeInput, TopOfMindJudgeResult, TopOfMindSynthesisInput, TopOfMindSynthesisResult } from './model-provider.js';
import { loadPersonAnswers, ANSWER_WINDOW_DAYS } from './person-answers.js';
import { TOP_OF_MIND_MAX_MODEL_CALLS } from './top-of-mind-harness.js';
import { refreshTopOfMindForProfile } from './top-of-mind-synthesis.js';

let t: TestDatabase;
const DAY = 24 * 60 * 60 * 1000;
const now = new Date('2026-12-01T09:00:00Z');

beforeAll(async () => {
  t = await createTestDatabase();
  const url = new URL(process.env.DB_CONNECTION_URL!);
  url.searchParams.set('options', `-c search_path=${t.schemaName}`);
  process.env.DB_CONNECTION_URL = url.toString();
  process.env.WAKA_BACKGROUND_JOB_AUTODRAIN = '0';
});
afterAll(async () => { await getDb().$client.end(); await t?.cleanup(); });

interface Person { profileId: string; saves: Record<string, string>; signals: Record<string, string> }
let sequence = 0;
/** One person: a teacher with three threads of three saves each. */
async function teacher(locale = 'en-US', teach = 'Attention to how essays are graded.'): Promise<Person> {
  const [account] = await t.sql`INSERT INTO accounts(email) VALUES (${`answers-${sequence++}@example.test`}) RETURNING id`;
  const [profile] = await t.sql`INSERT INTO profiles(account_id,type,name,preferred_locale) VALUES (${account.id},'human','Teacher',${locale}) RETURNING id`;
  const who: Person = { profileId: profile.id as string, saves: {}, signals: {} };
  const addSave = async (key: string, date: string, text: string) => {
    const [row] = await t.sql`INSERT INTO inspirations(profile_id,text,kind,created_at) VALUES (${who.profileId},${text},'note',${`${date}T09:00:00Z`}) RETURNING id`;
    who.saves[key] = row.id as string;
  };
  const addSignal = async (key: string, statement: string, keys: string[]) => {
    const [row] = await t.sql`INSERT INTO signals(profile_id,statement,confidence) VALUES (${who.profileId},${statement},80) RETURNING id`;
    for (const save of keys) await t.sql`INSERT INTO signal_evidence(profile_id,owner_profile_id,signal_id,inspiration_id) VALUES (${who.profileId},${who.profileId},${row.id},${who.saves[save]})`;
    await t.sql`UPDATE signals SET status='active' WHERE id=${row.id}`;
    who.signals[key] = row.id as string;
  };
  await addSave('rubric', '2026-07-01', "Wrote show, don't tell on every rubric again tonight. Twenty-eight essays.");
  await addSave('class1', '2026-07-02', 'Graded essays until midnight. The thesis statements are getting sharper.');
  await addSave('class2', '2026-07-03', 'A student asked if grading is boring. Not when the thesis lands.');
  await addSave('home', '2026-11-02', "Dinner at my parents'. Nobody says anything out loud. Dad refills my glass.");
  await addSave('leftovers', '2026-08-14', 'Mom packed leftovers without asking whether I wanted them.');
  await addSave('sunday', '2026-10-04', 'Sunday lunch at the grandparents. Dishes passed hand to hand, not a word about the week.');
  await addSave('run1', '2026-08-20', 'Ran ten kilometres before school. Legs heavy, head clear.');
  await addSave('run2', '2026-09-01', 'Long run along the river, new shoes.');
  await addSave('run3', '2026-09-15', 'Rain run. Nobody else on the trail.');
  await addSignal('teach', teach, ['rubric', 'class1', 'class2']);
  await addSignal('family', 'Attention to how his family shows care.', ['home', 'leftovers', 'sunday']);
  await addSignal('run', 'Running as the clear part of the day.', ['run1', 'run2', 'run3']);
  await t.sql`UPDATE signal_evidence e SET material_revision=v.personal_revision FROM inspiration_revisions v
    WHERE v.profile_id=e.owner_profile_id AND v.inspiration_id=e.inspiration_id AND e.profile_id=${who.profileId}`;
  return who;
}

beforeEach(async () => { await t.truncateAll(); });

const at = (degrees: number) => [Math.cos(degrees * Math.PI / 180), Math.sin(degrees * Math.PI / 180)];
/** rubric meets home (43 degrees, mid band) and, a little less well, rubric meets run1 (-50 degrees). */
const ANGLES = { rubric: 0, home: 43, run1: -50, class1: 180, class2: 181, leftovers: 182, sunday: 183, run2: 120, run3: 121 };
/** Only rubric meets home: once that pair is said, no pair qualifies. */
const ONE_PAIR = { ...ANGLES, run1: 122 };
const vectorsFor = (who: Person, angles: Record<string, number> = ANGLES) => vi.fn(async (_db: unknown, _profile: string, _policy: unknown, ids: readonly string[]) =>
  new Map(Object.entries(angles).flatMap(([key, degrees]) => ids.includes(who.saves[key]!) ? [[who.saves[key]!, at(degrees)] as const] : [])));

const HOME_LEAD = 'The rubric asks every essay for what dad already does with a glass.';
const HOME_AGAIN = "Dad's glass already does what your rubric asks of every essay.";
const RUN_LEAD = 'The rubric wants on paper what ten kilometres before school leave clear.';
const scores = (n: number) => ({ next: n, stance: n, new: n, matters: n, evidenced: n, clear: n });
function recordedProvider(who: Person, lead: (input: TopOfMindSynthesisInput) => string) {
  const synthesizeTopOfMind = vi.fn(async (input: TopOfMindSynthesisInput): Promise<TopOfMindSynthesisResult> => ({ entries: [{ type: 'pattern' as const, body: lead(input),
    citedSignalIds: [who.signals.teach!, input.collision?.saves.some(row => row.id === who.saves.run1) ? who.signals.run! : who.signals.family!] }] }));
  const reviewTopOfMind = vi.fn((input: Parameters<ModelProvider['reviewTopOfMind']>[0]) => approveReadingReview(input));
  const judgeTopOfMindCandidates = vi.fn(async (input: TopOfMindJudgeInput): Promise<TopOfMindJudgeResult> => ({
    candidates: input.candidates.map((_, index) => ({ index, scores: scores(4), inventsFacts: false, reasons: [] })) }));
  return { synthesizeTopOfMind, reviewTopOfMind, judgeTopOfMindCandidates };
}
/** Writes the lead that fits whichever pair code chose. */
const fitting = (who: Person) => (input: TopOfMindSynthesisInput) => input.collision?.saves.some(row => row.id === who.saves.run1) ? RUN_LEAD : HOME_LEAD;
const refresh = (who: Person, provider: ReturnType<typeof recordedProvider>, when = now, angles: Record<string, number> = ANGLES) =>
  refreshTopOfMindForProfile({ profileId: who.profileId, reason: 'manual' }, { db: t.db as never, modelProvider: provider as unknown as ModelProvider, now: when,
    distantGroups: false, collisionVectors: vectorsFor(who, angles) as never });
const assessment = (info: ReturnType<typeof vi.spyOn>) => JSON.parse((info.mock.calls as unknown[][]).filter(call => call[0] === '[top-of-mind] publication assessment').at(-1)![1] as string);
const liveLead = async (who: Person) => (await t.sql`SELECT e.id, e.body, e.ground_save_ids FROM top_of_mind_entries e JOIN top_of_minds a ON a.id=e.top_of_mind_id
  WHERE a.profile_id=${who.profileId} AND a.status='live' AND e.dismissed_at IS NULL ORDER BY e.sort_order LIMIT 1`)[0];
const promptOf = (input: TopOfMindSynthesisInput) => buildTopOfMindSynthesisRequest(input).contents[0]!.parts[0]!.text!;
const lastWrite = (provider: ReturnType<typeof recordedProvider>) => provider.synthesizeTopOfMind.mock.calls.at(-1)![0];
/** The person's own answers, through the real doors. */
const dismiss = (who: Person, entryId: string, when: Date) => updateLiveEntry(t.db as never, { profileId: who.profileId, entryId, patch: { dismissedAt: when } });
const restore = (who: Person, entryId: string) => updateLiveEntry(t.db as never, { profileId: who.profileId, entryId, patch: { dismissedAt: null } });
const verdict = async (who: Person, entryId: string, value: 'true' | 'partly' | 'not_true', correctionText?: string, when = now) => {
  const row = await createFeedbackForProfile(t.db as never, { profileId: who.profileId, targetType: 'top_of_mind_entry', targetId: entryId, value, ...(correctionText ? { correctionText } : {}) });
  await t.sql`UPDATE feedback SET created_at=${when.toISOString()} WHERE id=${row!.id}`;
  return row!;
};
async function quiet<T>(run: (info: ReturnType<typeof vi.spyOn>) => Promise<T>): Promise<T> {
  const info = vi.spyOn(console, 'info').mockImplementation(() => {});
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  try { return await run(info); } finally { info.mockRestore(); warn.mockRestore(); }
}

it('1. a no to a line lowers the signals and the saves under it at the next choice, and removes none of them', async () => {
  const me = await teacher();
  const provider = recordedProvider(me, fitting(me));
  await quiet(async info => {
    await refresh(me, provider);
    // Before any answer: the best pair is rubric + home, and no answer weighs on the run.
    expect(assessment(info).leadPair).toMatchObject({ status: 'chosen', saveIds: [me.saves.rubric, me.saves.home] });
    expect(assessment(info).answers).toEqual({ corrections: 0, refused: 0, signals: 0, saves: 0 });
    const before = lastWrite(provider).signals.map(row => row.id);
    expect(before[0], 'the fixture must start with a refused-line signal ahead of running').not.toBe(me.signals.run);
    const lead = (await liveLead(me))!;
    expect(lead.body).toBe(HOME_LEAD);

    await dismiss(me, lead.id as string, new Date(now.getTime() + 60_000));
    const read = await loadPersonAnswers(t.db as never, me.profileId, new Date(now.getTime() + DAY));
    expect(read.refused).toEqual([HOME_LEAD]);
    expect([...read.refusedSignalIds].sort()).toEqual([me.signals.teach, me.signals.family].sort());
    expect([...read.refusedSaveIds].sort()).toEqual([me.saves.rubric, me.saves.home].sort());

    await refresh(me, provider, new Date(now.getTime() + DAY));
    const after = lastWrite(provider).signals.map(row => row.id);
    // SELECTION: running, never under the refused line, now leads; the other two are still there.
    expect(after[0]).toBe(me.signals.run);
    expect([...after].sort()).toEqual([...before].sort());
    // THE PAIR: rubric + run1 is written from now, though rubric stood under the refused line.
    const logged = assessment(info);
    expect(logged.leadPair).toMatchObject({ status: 'chosen', saveIds: [me.saves.rubric, me.saves.run1] });
    expect(logged.answers).toEqual({ corrections: 0, refused: 1, signals: 2, saves: 2 });
    expect((await liveLead(me))!.body).toBe(RUN_LEAD);
    // Ids, counts and labels only reach the log.
    expect(JSON.stringify(info.mock.calls)).not.toContain('rubric asks');
  });
});

it('1b. a line they corrected or accepted is not penalised, and taking a no back lifts it', async () => {
  const me = await teacher();
  const provider = recordedProvider(me, fitting(me));
  await quiet(async () => {
    await refresh(me, provider);
    const lead = (await liveLead(me))!;
    const later = new Date(now.getTime() + DAY);

    await verdict(me, lead.id as string, 'partly', 'closer: it is what nobody says, not the grading');
    let read = await loadPersonAnswers(t.db as never, me.profileId, later);
    expect(read.corrections).toEqual([{ before: HOME_LEAD, after: 'closer: it is what nobody says, not the grading' }]);
    expect(read.refused).toEqual([]);
    expect(read.refusedSignalIds.size + read.refusedSaveIds.size, 'a corrected line was penalised').toBe(0);

    // A no, then a yes: the latest answer on those words wins.
    await verdict(me, lead.id as string, 'not_true', undefined, new Date(now.getTime() + 2 * 60_000));
    read = await loadPersonAnswers(t.db as never, me.profileId, later);
    expect(read.refused).toEqual([HOME_LEAD]);
    expect(read.refusedSaveIds.size).toBe(2);
    await verdict(me, lead.id as string, 'true', undefined, new Date(now.getTime() + 3 * 60_000));
    read = await loadPersonAnswers(t.db as never, me.profileId, later);
    expect(read).toMatchObject({ refused: [], corrections: [] });
    expect(read.refusedSignalIds.size + read.refusedSaveIds.size).toBe(0);

    // Dismissed, then restored: the dismissal no longer weighs.
    await dismiss(me, lead.id as string, new Date(now.getTime() + 4 * 60_000));
    expect((await loadPersonAnswers(t.db as never, me.profileId, later)).refused).toEqual([HOME_LEAD]);
    await restore(me, lead.id as string);
    read = await loadPersonAnswers(t.db as never, me.profileId, later);
    expect(read.refused).toEqual([]);
    expect(read.refusedSaveIds.size).toBe(0);
  });
});

it('1c. an answer stops weighing after the window, and is still stored', async () => {
  const me = await teacher();
  const provider = recordedProvider(me, fitting(me));
  await quiet(async () => {
    await refresh(me, provider);
    const lead = (await liveLead(me))!;
    await verdict(me, lead.id as string, 'not_true');
    expect((await loadPersonAnswers(t.db as never, me.profileId, new Date(now.getTime() + (ANSWER_WINDOW_DAYS - 1) * DAY))).refused).toEqual([HOME_LEAD]);
    const past = await loadPersonAnswers(t.db as never, me.profileId, new Date(now.getTime() + (ANSWER_WINDOW_DAYS + 1) * DAY));
    expect(past.refused).toEqual([]);
    expect(past.refusedSignalIds.size).toBe(0);
    expect(await t.sql`SELECT 1 FROM feedback WHERE profile_id=${me.profileId}`).toHaveLength(1);
  });
});

it('2. the writer reads their correction as before and after, in the same number of calls', async () => {
  const me = await teacher();
  const provider = recordedProvider(me, fitting(me));
  await quiet(async info => {
    await refresh(me, provider);
    const first = assessment(info).modelCalls;
    expect(first).toMatchObject({ total: 4, limit: TOP_OF_MIND_MAX_MODEL_CALLS, candidate: 2, critique: 1, revise: 0, select: 0, review: 1, retry: 0 });
    const plain = promptOf(provider.synthesizeTopOfMind.mock.calls[0]![0]);
    expect(plain).not.toContain('<<<they corrected>>>');

    const lead = (await liveLead(me))!;
    await verdict(me, lead.id as string, 'partly', 'closer: it is what nobody says, not the grading');
    await refresh(me, provider, new Date(now.getTime() + DAY));
    const input = lastWrite(provider);
    expect(input.answers).toEqual({ corrections: [{ before: HOME_LEAD, after: 'closer: it is what nobody says, not the grading' }], refused: [] });
    const text = promptOf(input);
    expect(text).toContain(`<<<they corrected>>>\nyou wrote: ${HOME_LEAD}\nthey answered: closer: it is what nobody says, not the grading\n<<<end they corrected>>>`);
    // One mechanism: the corrected line is not also in the general verdicts, nor repeated as "already said".
    expect(input.recentFeedback.filter(item => item.target === 'entry')).toEqual([]);
    expect(text.split(HOME_LEAD).length - 1, 'the corrected line is shown once as an answer (and once as the reading as it stands)').toBeLessThanOrEqual(2);
    expect(text).not.toContain(`<<<already said>>>\n- ${HOME_LEAD}`);
    // SPEND: the same calls as a refresh with no answers.
    expect(assessment(info).modelCalls).toEqual(first);
    expect(assessment(info).answers).toEqual({ corrections: 1, refused: 0, signals: 0, saves: 0 });
    // TOKENS: what the answers added to the writer's prompt, measured on these rows.
    const without = promptOf({ ...input, answers: undefined });
    expect(text.length - without.length).toBeGreaterThan(0);
    expect(text.length - without.length).toBeLessThan(600);
  });
});

it('2b. a line they said no to is shown as never again, and the label follows the language they read', async () => {
  const me = await teacher('ko-KR');
  const provider = recordedProvider(me, fitting(me));
  await quiet(async () => {
    await t.sql`UPDATE profiles SET preferred_locale='en-US' WHERE id=${me.profileId}`;
    await refresh(me, provider);
    const lead = (await liveLead(me))!;
    await verdict(me, lead.id as string, 'not_true', '이건 채점 이야기가 아니에요');
    await t.sql`UPDATE profiles SET preferred_locale='ko-KR' WHERE id=${me.profileId}`;
    // The recorded lead is English; the Korean publication check would refuse it, which is not what this test is about.
    await refresh(me, provider, new Date(now.getTime() + DAY)).catch(() => undefined);
    const text = promptOf(lastWrite(provider));
    expect(text).toContain(`<<<they said no>>>\n- ${HOME_LEAD}\n<<<end they said no>>>`);
    expect(text).toContain(`전에 쓴 문장: ${HOME_LEAD}\n이 사람이 고쳐 준 말: 이건 채점 이야기가 아니에요`);
  });
});

it('2c. a lead they answered is never held as it is: with no new pair the writer is still called, and reads the answer', async () => {
  const me = await teacher();
  await quiet(async info => {
    await refresh(me, recordedProvider(me, fitting(me)), now, ONE_PAIR);
    const lead = (await liveLead(me))!;
    // Unanswered, a day on, with no new pair: the fresh reading is held and no writer is called.
    const held = recordedProvider(me, fitting(me));
    expect(await refresh(me, held, new Date(now.getTime() + DAY), ONE_PAIR)).toMatchObject({ reason: 'no_change' });
    expect(held.synthesizeTopOfMind).not.toHaveBeenCalled();
    expect(assessment(info).leadPair).toMatchObject({ status: 'none', held: true });

    await verdict(me, lead.id as string, 'partly', 'closer: it is what nobody says, not the grading', new Date(now.getTime() + DAY + 60_000));
    const answered = recordedProvider(me, () => 'Nobody says it out loud at dinner, and the rubric says it twenty-eight times.');
    await refresh(me, answered, new Date(now.getTime() + 2 * DAY), ONE_PAIR);
    expect(answered.synthesizeTopOfMind).toHaveBeenCalled();
    expect(promptOf(answered.synthesizeTopOfMind.mock.calls[0]![0])).toContain('they answered: closer: it is what nobody says, not the grading');
    expect(assessment(info).leadPair).toMatchObject({ status: 'none_answered_wrote_as_before', held: false });
    expect((await liveLead(me))!.body).toBe('Nobody says it out loud at dinner, and the rubric says it twenty-eight times.');
  });
});

const CLOSER = 'closer: it is what nobody says, not the grading';
const FROM_BOTH = 'Nobody says it out loud at dinner, and the rubric says it twenty-eight times.';
/** They read the line and said what is closer, after it was written. */
const corrected = async (me: Person) => {
  await refresh(me, recordedProvider(me, fitting(me)));
  // The version keeps when it read its material by the database's clock; the story's clock is `now`.
  await t.sql`UPDATE top_of_minds SET material_as_of=${now.toISOString()} WHERE profile_id=${me.profileId}`;
  const lead = (await liveLead(me))!;
  await verdict(me, lead.id as string, 'partly', CLOSER, new Date(now.getTime() + 60_000));
  return lead;
};
const naming = (me: Person, lead: (input: TopOfMindSynthesisInput) => string) => {
  const provider = recordedProvider(me, lead), write = provider.synthesizeTopOfMind.getMockImplementation()!;
  provider.synthesizeTopOfMind.mockImplementation(async input => ({ ...await write(input), leadSaveIds: [me.saves.rubric!, me.saves.home!] }));
  return provider;
};

it('6. what they put right is written again from the same saves, once, in the same number of calls', async () => {
  const me = await teacher();
  await quiet(async info => {
    await corrected(me);
    const calls = assessment(info).modelCalls;
    const again = naming(me, () => FROM_BOTH);
    await refresh(me, again, new Date(now.getTime() + 120_000));
    expect(assessment(info).leadPair).toMatchObject({ status: 'chosen', back: true, saveIds: [me.saves.rubric, me.saves.home] });
    const text = promptOf(again.synthesizeTopOfMind.mock.calls[0]![0]);
    expect(text).toContain('THE SAVES TO GO BACK TO');
    expect(text).not.toContain('ONE PAIR TO TRY');
    expect(text).toContain(`they answered: ${CLOSER}`);
    expect(assessment(info).modelCalls).toEqual(calls);
    expect(await liveLead(me)).toMatchObject({ body: FROM_BOTH, ground_save_ids: [me.saves.rubric, me.saves.home] });
    // ONCE: the next writing is about whatever is next.
    const next = recordedProvider(me, fitting(me));
    await refresh(me, next, new Date(now.getTime() + 2 * DAY));
    expect(promptOf(lastWrite(next))).not.toContain('THE SAVES TO GO BACK TO');
  });
});

it('7. a line about other saves, their own words handed back, and the line they put right are each refused, and none of it is run again', async () => {
  for (const [bad, why] of [[HOME_AGAIN, 'checks_refused_line'], [HOME_LEAD, 'checks_refused_line'], ['It is what nobody says, not the grading.', 'checks_their_words']] as const) {
    const me = await teacher();
    await quiet(async info => {
      await corrected(me);
      const provider = naming(me, () => bad);
      expect(await refresh(me, provider, new Date(now.getTime() + 120_000)), bad).toMatchObject({ reason: 'no_change' });
      expect(assessment(info).rejected[why], bad).toBeGreaterThan(0);
      expect(assessment(info).modelCalls.total).toBeLessThanOrEqual(TOP_OF_MIND_MAX_MODEL_CALLS);
      // Heard: home is given their words for the line, and nobody else is shown the line.
      const read = await getLiveTopOfMind(t.db as never, { profileId: me.profileId });
      expect(read!.entries[0]).toMatchObject({ body: HOME_LEAD, closer: CLOSER });
      expect((await readConversationReadings(t.db as never, me.profileId, 'what is on my mind')).map(row => row.text)).not.toContain(HOME_LEAD);
      // And the turn was spent: the next writing goes on to something else.
      const next = recordedProvider(me, fitting(me));
      await refresh(me, next, new Date(now.getTime() + 2 * DAY));
      expect(promptOf(lastWrite(next))).not.toContain('THE SAVES TO GO BACK TO');
    });
  }
  const me = await teacher();
  await quiet(async () => {
    await corrected(me);
    const elsewhere = recordedProvider(me, () => RUN_LEAD), write = elsewhere.synthesizeTopOfMind.getMockImplementation()!;
    elsewhere.synthesizeTopOfMind.mockImplementation(async input => ({ ...await write(input), leadSaveIds: [me.saves.rubric!, me.saves.run1!] }));
    expect(await refresh(me, elsewhere, new Date(now.getTime() + 120_000))).toMatchObject({ reason: 'no_change' });
  });
});

it('9. a thought that joined two saves, put right on its own page, is gone back to in the same way', async () => {
  const me = await teacher(), other = await teacher();
  await quiet(async info => {
    for (const who of [me, other]) { await refresh(who, recordedProvider(who, fitting(who))); await t.sql`UPDATE top_of_minds SET material_as_of=${now.toISOString()} WHERE profile_id=${who.profileId}`; }
    const calls = assessment(info).modelCalls, line = 'Both of them count what nobody asked for.', words = 'closer: neither of them counts anything';
    await t.sql`INSERT INTO save_reactions(profile_id,inspiration_id,line,connects_to,closer,closer_to,closer_at)
      VALUES (${me.profileId},${me.saves.run2!},${line},${[me.saves.leftovers!]},${words},${line},${new Date(now.getTime() + 60_000).toISOString()})`;
    const next = recordedProvider(me, () => 'Leftovers come without a question, and new shoes get a whole river.'), write = next.synthesizeTopOfMind.getMockImplementation()!;
    next.synthesizeTopOfMind.mockImplementation(async input => ({ ...await write(input), leadSaveIds: [me.saves.run2!, me.saves.leftovers!] }));
    await refresh(me, next, new Date(now.getTime() + 120_000));
    expect(assessment(info).leadPair).toMatchObject({ status: 'chosen', back: true, saveIds: [me.saves.run2, me.saves.leftovers] });
    expect(next.synthesizeTopOfMind.mock.calls[0]![0].answers!.corrections).toEqual([{ before: line, after: words }]);
    expect(assessment(info).modelCalls).toEqual(calls);
    const theirs = recordedProvider(other, fitting(other));
    await refresh(other, theirs, new Date(now.getTime() + 2 * DAY));
    expect(promptOf(lastWrite(theirs))).not.toContain(words);
  });
});

it('11. a pattern said in the first line\'s place and put right is a correction like any other: in the prompt once, and gone back to once', async () => {
  const STATED = 'I grade so the thesis lands.', ASKS = 'What if the next rubric had one line on it?', CLOSE = 'closer: I grade to find out who is listening';
  const me = await teacher('en-US', STATED), other = await teacher('en-US', STATED);
  const putRight = async (who: Person, value: 'partly' | 'true', words?: string, when = new Date(now.getTime() + 60_000)) => {
    const row = await createFeedbackForProfile(t.db as never, { profileId: who.profileId, targetType: 'signal', targetId: who.signals.teach!, value, ...(words ? { correctionText: words } : {}) });
    await t.sql`UPDATE feedback SET created_at=${when.toISOString()} WHERE id=${row!.id}`; };
  await quiet(async info => {
    for (const who of [me, other]) { await refresh(who, recordedProvider(who, fitting(who)));
      await t.sql`UPDATE top_of_minds SET material_as_of=${now.toISOString()} WHERE profile_id=${who.profileId}`;
      await t.sql`UPDATE top_of_mind_entries SET body=${ASKS} WHERE top_of_mind_id IN (SELECT id FROM top_of_minds WHERE profile_id=${who.profileId})`; }
    const calls = assessment(info).modelCalls;
    await putRight(me, 'partly', CLOSE);
    const read = await loadPersonAnswers(t.db as never, me.profileId, new Date(now.getTime() + DAY));
    expect(read.corrections).toEqual([{ before: STATED, after: CLOSE }]);
    expect(read.goBack).toMatchObject({ before: STATED, signalIds: [me.signals.teach] });
    expect(await loadPersonAnswers(t.db as never, other.profileId, new Date(now.getTime() + DAY)), 'the same pattern of somebody else').toMatchObject({ corrections: [], corrected: [], goBack: null });

    const next = recordedProvider(me, fitting(me));
    await refresh(me, next, new Date(now.getTime() + 120_000));
    const { leadPair } = assessment(info), input = next.synthesizeTopOfMind.mock.calls[0]![0];
    expect(leadPair).toMatchObject({ status: 'chosen', back: true });
    const under = [me.saves.rubric, me.saves.class1, me.saves.class2];
    expect(leadPair.saveIds.length).toBeGreaterThan(1);
    expect(leadPair.saveIds.filter((id: string) => !under.includes(id)), 'it went back to saves the pattern does not rest on').toEqual([]);
    expect(input.answers!.corrections).toEqual([{ before: STATED, after: CLOSE }]);
    expect(promptOf(input).split(CLOSE).length - 1, 'their words are told twice').toBe(1);
    expect(assessment(info).modelCalls.total).toBeLessThanOrEqual(TOP_OF_MIND_MAX_MODEL_CALLS);
    expect(calls.total).toBeLessThanOrEqual(TOP_OF_MIND_MAX_MODEL_CALLS);
    // ONCE, and a yes to it since is the last word.
    const later = recordedProvider(me, fitting(me));
    await refresh(me, later, new Date(now.getTime() + 2 * DAY));
    expect(promptOf(lastWrite(later))).not.toContain('THE SAVES TO GO BACK TO');
    await putRight(me, 'true', undefined, new Date(now.getTime() + 3 * DAY));
    expect(await loadPersonAnswers(t.db as never, me.profileId, new Date(now.getTime() + 4 * DAY))).toMatchObject({ corrections: [], goBack: null });
    const theirs = recordedProvider(other, fitting(other));
    await refresh(other, theirs, new Date(now.getTime() + 2 * DAY));
    expect(promptOf(lastWrite(theirs))).not.toContain(CLOSE);
  });
});

it('8. their words stand only while the correction is their last answer, and only on their own reading', async () => {
  const me = await teacher(), other = await teacher();
  await quiet(async () => {
    const lead = await corrected(me);
    await refresh(other, recordedProvider(other, fitting(other)));
    const closer = async (who: Person) => (await getLiveTopOfMind(t.db as never, { profileId: who.profileId }))!.entries[0]!.closer;
    expect(await closer(me)).toBe(CLOSER);
    expect(await closer(other), 'the same sentence on another reading').toBeUndefined();
    await verdict(me, lead.id as string, 'true', undefined, new Date(now.getTime() + 90_000));
    expect(await closer(me)).toBeUndefined();
  });
});

it('4. a new lead that says a refused line again is refused in code and repaired once', async () => {
  const me = await teacher();
  await quiet(async info => {
    await refresh(me, recordedProvider(me, fitting(me)));
    const lead = (await liveLead(me))!;
    await dismiss(me, lead.id as string, new Date(now.getTime() + 60_000));
    // The writer first says the refused line again in other words, then, told why, writes from the pair it was given.
    const provider = recordedProvider(me, input => input.revision ? RUN_LEAD : HOME_AGAIN);
    expect((await refresh(me, provider, new Date(now.getTime() + DAY))).entryCount).toBeGreaterThan(0);
    const repair = provider.synthesizeTopOfMind.mock.calls.find(([call]) => call.revision)![0];
    expect(repair.revision!.reasons.join(' ')).toContain('a line the person said no to');
    expect(provider.synthesizeTopOfMind.mock.calls.filter(([call]) => call.revision)).toHaveLength(1);
    const logged = assessment(info);
    expect(logged.modelCalls).toMatchObject({ candidate: 2, retry: 1 });
    expect(logged.modelCalls.total).toBeLessThanOrEqual(TOP_OF_MIND_MAX_MODEL_CALLS);
    expect(logged.rejected.checks_refused_line).toBeGreaterThan(0);
    expect((await liveLead(me))!.body).toBe(RUN_LEAD);
    expect(await t.sql`SELECT 1 FROM top_of_mind_entries e JOIN top_of_minds a ON a.id=e.top_of_mind_id
      WHERE a.profile_id=${me.profileId} AND e.body=${HOME_AGAIN}`, 'a paraphrase of a refused line was stored').toHaveLength(0);
  });
});

it('10. a pattern they said no to does not come back as a line, a different line from the same saves does, and a yes lifts it', async () => {
  const sentence = 'The rubric asks every essay what a filled glass says.', me = await teacher('en-US', sentence), other = await teacher('en-US', sentence), AGAIN = 'What a filled glass says is what your rubric asks every essay.';
  const answer = async (who: Person, value: 'true' | 'not_true') => createFeedbackForProfile(t.db as never, { profileId: who.profileId, targetType: 'signal', targetId: who.signals.teach!, value });
  const stored = async (who: Person) => (await t.sql`SELECT e.body FROM top_of_mind_entries e JOIN top_of_minds a ON a.id=e.top_of_mind_id WHERE a.profile_id=${who.profileId}`).map(row => row.body as string);
  const again = (who: Person) => recordedProvider(who, input => input.revision ? HOME_LEAD : AGAIN);
  await quiet(async info => {
    await answer(me, 'not_true');
    const mine = again(me);
    await refresh(me, mine);
    expect(mine.synthesizeTopOfMind.mock.calls.some(([call]) => call.revision?.reasons.join(' ').includes('said no to'))).toBe(true);
    expect(assessment(info).rejected.checks_refused_line).toBeGreaterThan(0);
    expect(assessment(info).modelCalls.total).toBeLessThanOrEqual(TOP_OF_MIND_MAX_MODEL_CALLS);
    expect(await stored(me)).not.toContain(AGAIN);
    const lead = (await liveLead(me))!;
    expect(lead.body, 'a different line was refused with it').toBe(HOME_LEAD);
    expect((lead.ground_save_ids as string[]).includes(me.saves.rubric!), 'it is not from a save under the refused pattern').toBe(true);
    /* Somebody else's no is not this person's. */
    await refresh(other, again(other));
    expect((await liveLead(other))!.body).toBe(AGAIN);
    /* They changed their mind. */
    await answer(me, 'true');
    await t.sql`DELETE FROM top_of_minds WHERE profile_id=${me.profileId}`;
    await refresh(me, again(me));
    expect((await liveLead(me))!.body).toBe(AGAIN);
    /* No again, with that very line standing: handed back unchanged, it is refused too. */
    await answer(me, 'not_true');
    await refresh(me, recordedProvider(me, input => input.revision ? RUN_LEAD : AGAIN), new Date(now.getTime() + DAY));
    expect((await liveLead(me))!.body).not.toBe(AGAIN);
    expect(assessment(info).rejected.checks_refused_line).toBeGreaterThan(0);
  });
});

it('5. only this person\'s answers: another profile\'s corrections and refusals reach neither the prompt nor the choice', async () => {
  const me = await teacher();
  const other = await teacher();
  const mine = recordedProvider(me, fitting(me));
  const theirs = recordedProvider(other, () => 'The rubric asks every essay for what dad pours into a glass, said the OTHER PERSON.');
  await quiet(async info => {
    await refresh(me, mine);
    await refresh(other, theirs);
    const myLead = (await liveLead(me))!;
    const theirLead = (await liveLead(other))!;
    const before = assessment(info);
    // The other person corrects, refuses and dismisses their own lines.
    await verdict(other, theirLead.id as string, 'not_true', 'OTHER PERSON CORRECTION about the grading');
    await dismiss(other, theirLead.id as string, new Date(now.getTime() + 60_000));
    /* And rows no door would write: their verdict filed against MY line, and
       a verdict under my profile against THEIR line. Neither may count. */
    await t.sql`INSERT INTO feedback(profile_id,target_type,target_id,target_revision,value,correction_text,created_at)
      VALUES (${other.profileId},'top_of_mind_entry',${myLead.id},1,'not_true','FOREIGN VERDICT ON MY LINE',${now.toISOString()})`;
    await t.sql`INSERT INTO feedback(profile_id,target_type,target_id,target_revision,value,correction_text,created_at)
      VALUES (${me.profileId},'top_of_mind_entry',${theirLead.id},1,'not_true','MY VERDICT ON THEIR LINE',${now.toISOString()})`;

    const later = new Date(now.getTime() + DAY);
    const read = await loadPersonAnswers(t.db as never, me.profileId, later);
    expect(read).toMatchObject({ corrections: [], refused: [] });
    expect(read.refusedSignalIds.size + read.refusedSaveIds.size).toBe(0);
    // Theirs are read for them, so the rows are really there to leak.
    expect((await loadPersonAnswers(t.db as never, other.profileId, later)).refused).toHaveLength(1);

    await refresh(me, mine, later);
    const input = lastWrite(mine);
    const text = promptOf(input);
    for (const foreign of ['OTHER PERSON', 'FOREIGN VERDICT', 'MY VERDICT ON THEIR LINE', '<<<they said no>>>', '<<<they corrected>>>']) expect(text).not.toContain(foreign);
    expect(input.answers).toBeUndefined();
    const after = assessment(info);
    expect(after.answers).toEqual({ corrections: 0, refused: 0, signals: 0, saves: 0 });
    // The choice is what it was before they answered anything. (My own lead is now "already said", so the pair moves on by that rule alone.)
    expect(input.signals.map(row => row.id).sort()).toEqual(Object.values(me.signals).sort());
    expect(before.answers).toEqual({ corrections: 0, refused: 0, signals: 0, saves: 0 });
  });
});

it('5b. erasure: the words stop leaving when a save behind the line goes, and everything read here goes with the profile', async () => {
  const me = await teacher();
  const provider = recordedProvider(me, fitting(me));
  await quiet(async () => {
    await refresh(me, provider);
    const lead = (await liveLead(me))!;
    await verdict(me, lead.id as string, 'not_true', 'no, not the grading');
    const later = new Date(now.getTime() + DAY);
    expect((await loadPersonAnswers(t.db as never, me.profileId, later)).refused).toEqual([HOME_LEAD]);

    // A save the line was written from is taken out of memory: the line's words are no longer sent or compared.
    await t.sql`UPDATE inspirations SET memory_excluded_at=now() WHERE id=${me.saves.home}`;
    const read = await loadPersonAnswers(t.db as never, me.profileId, later);
    expect(read).toMatchObject({ refused: [], corrections: [] });

    // Erasing the profile removes every row this module reads.
    const [{ account_id: accountId }] = await t.sql`SELECT account_id FROM profiles WHERE id=${me.profileId}`;
    await t.sql`DELETE FROM accounts WHERE id=${accountId}`;
    expect(await t.sql`SELECT 1 FROM feedback WHERE profile_id=${me.profileId}`).toHaveLength(0);
    expect(await t.sql`SELECT 1 FROM top_of_mind_entries e JOIN top_of_minds a ON a.id=e.top_of_mind_id WHERE a.profile_id=${me.profileId}`).toHaveLength(0);
    expect(await t.sql`SELECT 1 FROM top_of_mind_entries WHERE id=${lead.id}`).toHaveLength(0);
    expect(await loadPersonAnswers(t.db as never, me.profileId, later)).toMatchObject({ refused: [], corrections: [] });
  });
});

it('12. a line written from the saves they went back to, then dismissed: the no is the newest word on those saves, and a writer with nothing else to say fails nothing', async () => {
  const me = await teacher(), other = await teacher();
  await quiet(async info => {
    for (const who of [me, other]) { await corrected(who); await refresh(who, naming(who, () => FROM_BOTH), new Date(now.getTime() + 120_000)); }
    await dismiss(me, (await liveLead(me))!.id as string, new Date(now.getTime() + 180_000));
    const read = await loadPersonAnswers(t.db as never, me.profileId, new Date(now.getTime() + DAY));
    expect(read.refused).toEqual([FROM_BOTH]);
    expect([...read.refusedSaveIds].sort()).toEqual([me.saves.rubric, me.saves.home].sort());
    expect([...read.refusedSignalIds].sort()).toEqual([me.signals.teach, me.signals.family].sort());
    /* Put right and never refused, the other person's saves weigh what they did. */
    expect((await loadPersonAnswers(t.db as never, other.profileId, new Date(now.getTime() + DAY))).refusedSaveIds.size).toBe(0);
    expect(await refresh(me, recordedProvider(me, () => FROM_BOTH), new Date(now.getTime() + DAY))).toMatchObject({ reason: 'no_change' });
    expect(assessment(info).rejected.checks_human_choice, 'the very words they dismissed').toBeGreaterThan(0);
    expect(await liveLead(me)).toBeUndefined();
    expect((await liveLead(other))!.body).toBe(FROM_BOTH);
  });
});

it('13. an early guess they put right, and a thought about an inspiration put right long ago under many others, do not come back as a line', async () => {
  for (const kind of ['guess', 'thought'] as const) {
    const me = await teacher();
    if (kind === 'guess') await t.sql`INSERT INTO hunches(profile_id,body,inspiration_ids,status,correction) VALUES (${me.profileId},${HOME_LEAD},${[me.saves.rubric!, me.saves.home!]},'declined','It is what nobody says.')`;
    else for (const [index, id] of Object.values(me.saves).entries()) await t.sql`INSERT INTO save_reactions(profile_id,inspiration_id,line,connects_to,closer,closer_to,closer_at)
      VALUES (${me.profileId},${id},'A line about it.','{}','It is what nobody says.',${index ? `Another line altogether, number ${index}.` : HOME_LEAD},${new Date(now.getTime() - (index ? index * 60_000 : 60 * DAY)).toISOString()})`;
    /* Refused, asked for its one repair, and then another line altogether. */
    const provider = recordedProvider(me, input => input.revision ? 'Twenty-eight essays wait on a sentence dad would leave to the glass.' : HOME_AGAIN);
    await quiet(async info => {
      await refresh(me, provider);
      expect(assessment(info).rejected, kind).toHaveProperty('checks_refused_line');
    });
    expect((await liveLead(me))?.body ?? null, `${kind}: it came back in other words`).not.toBe(HOME_AGAIN);
  }
});
