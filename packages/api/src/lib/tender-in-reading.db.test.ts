/** WHAT WAS SAVED BEFORE IS JUDGED BY THE READING (`tender-in-reading.ts`).
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): the model provider, with recorded
 * replies, so which numbers the first draft gives back is known. Nothing here
 * shows how well a live reader judges. The snapshot, the gates, the versioned
 * write, the judgement and what it takes with it run on real disposable SQL. */
import { afterAll, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { approveReadingReview } from '../../test/helpers/top-of-mind-review.js';
import { createTestDatabase, type TestDatabase } from '../../test/helpers/index.js';
import type { ModelProvider, TopOfMindJudgeInput, TopOfMindJudgeResult, TopOfMindSynthesisInput, TopOfMindSynthesisResult } from './model-provider.js';
import { refreshTopOfMindForProfile } from './top-of-mind-synthesis.js';

let t: TestDatabase, sequence = 0;
const now = new Date('2026-12-01T09:00:00Z');
beforeAll(async () => { process.env.WAKA_BACKGROUND_JOB_AUTODRAIN = '0'; t = await createTestDatabase(); });
afterAll(async () => { await t?.cleanup(); });
beforeEach(async () => { vi.spyOn(console, 'info').mockImplementation(() => {}); vi.spyOn(console, 'warn').mockImplementation(() => {}); await t.truncateAll(); });

const LONG = `Notes on the whole term, week by week. ${'The class reads aloud and nobody hurries them. '.repeat(14)}`;
const TEXTS: Record<string, [string, string]> = {
  rubric: ['2026-07-01', "Wrote show, don't tell on every rubric again tonight. Twenty-eight essays."], class1: ['2026-07-02', 'Graded essays until midnight. The thesis statements are getting sharper.'],
  term: ['2026-07-03', LONG], chair: ['2026-08-14', "Dad's chair by the window. We left it where it was."], home: ['2026-11-02', 'Dad refills my glass and nobody says anything out loud.'],
  run1: ['2026-08-20', 'Ran ten kilometres before school. Legs heavy, head clear.'], run2: ['2026-09-01', 'Long run along the river, new shoes.'],
  sunday: ['2026-10-04', 'Sunday lunch, dishes passed hand to hand.'], run3: ['2026-09-15', 'Rain run. Nobody else on the trail.'],
};
const FROM_CHAIR = "The rubric asks every essay for what dad's chair already says by the window.", FROM_RUN = 'The rubric wants on paper what ten kilometres before school leave clear.';

async function teacher() {
  const [account] = await t.sql`INSERT INTO accounts(email) VALUES (${`before-${sequence++}@example.test`}) RETURNING id`;
  const [profile] = await t.sql`INSERT INTO profiles(account_id,type,name,preferred_locale) VALUES (${account!.id},'human','Teacher','en-US') RETURNING id`;
  const profileId = profile!.id as string, saves: Record<string, string> = {}, signals: Record<string, string> = {};
  for (const [key, [date, text]] of Object.entries(TEXTS)) saves[key] = (await t.sql`INSERT INTO inspirations(profile_id,text,kind,created_at) VALUES (${profileId},${text},'note',${`${date}T09:00:00Z`}) RETURNING id`)[0]!.id as string;
  for (const [key, statement, keys] of [['teach', 'Attention to how essays are graded.', ['rubric', 'class1', 'term']], ['family', 'Attention to how a family shows care.', ['chair', 'home', 'sunday']], ['run', 'Running as the clear part of the day.', ['run1', 'run2', 'run3']]] as const) {
    signals[key] = (await t.sql`INSERT INTO signals(profile_id,statement,confidence) VALUES (${profileId},${statement},80) RETURNING id`)[0]!.id as string;
    for (const save of keys) await t.sql`INSERT INTO signal_evidence(profile_id,owner_profile_id,signal_id,inspiration_id) VALUES (${profileId},${profileId},${signals[key]!},${saves[save]!})`;
    await t.sql`UPDATE signals SET status='active' WHERE id=${signals[key]!}`;
  }
  await t.sql`UPDATE signal_evidence e SET material_revision=v.personal_revision FROM inspiration_revisions v WHERE v.profile_id=e.owner_profile_id AND v.inspiration_id=e.inspiration_id AND e.profile_id=${profileId}`;
  const judged = async () => Object.fromEntries((await t.sql`SELECT id, tender FROM inspirations WHERE profile_id=${profileId}`).map(row => [Object.keys(saves).find(key => saves[key] === row.id)!, row.tender as boolean | null]));
  const lines = async () => (await t.sql`SELECT e.body FROM top_of_mind_entries e JOIN top_of_minds a ON a.id=e.top_of_mind_id WHERE a.profile_id=${profileId} AND a.status='live' ORDER BY e.sort_order`).map(row => row.body as string);
  return { profileId, saves, signals, judged, lines };
}
type Person = Awaited<ReturnType<typeof teacher>>;
const ALL_NULL = Object.fromEntries(Object.keys(TEXTS).map(key => [key, null]));

/** Two drafts: one written from the chair, one from the run. `leave` answers the numbers it was given. */
function provider(who: Person, leave: (asked: string[]) => number[] | undefined, during?: () => Promise<unknown>) {
  const synthesizeTopOfMind = vi.fn(async (input: TopOfMindSynthesisInput): Promise<TopOfMindSynthesisResult> => {
    await during?.();
    const [body, other] = input.angle === 'cross_context' ? [FROM_CHAIR, 'family'] : [FROM_RUN, 'run'], numbers = input.toJudge && leave(input.toJudge);
    return { entries: [{ type: 'pattern', body: body!, citedSignalIds: [who.signals.teach!, who.signals[other!]!] }], ...(numbers ? { leaveAlone: numbers } : {}) };
  });
  return { synthesizeTopOfMind, reviewTopOfMind: vi.fn((input: Parameters<ModelProvider['reviewTopOfMind']>[0]) => approveReadingReview(input)),
    judgeTopOfMindCandidates: vi.fn(async (input: TopOfMindJudgeInput): Promise<TopOfMindJudgeResult> => ({ candidates: input.candidates.map((_, index) => ({ index, scores: { next: 4, stance: 4, new: 4, matters: 4, evidenced: 4, clear: 4 }, inventsFacts: false, reasons: [] })) })) };
}
const refresh = (who: Person, model: ReturnType<typeof provider>, when = now) => refreshTopOfMindForProfile({ profileId: who.profileId, reason: 'manual' },
  { db: t.db as never, modelProvider: model as unknown as ModelProvider, now: when, distantGroups: false, collision: false });
const asked = (model: ReturnType<typeof provider>) => model.synthesizeTopOfMind.mock.calls.flatMap(([input]) => input.toJudge ? [input.toJudge] : []);

it('asks its first draft alone about what nobody has judged and it shows in full, and keeps only what it named', async () => {
  const who = await teacher(), model = provider(who, ids => [ids.indexOf(who.saves.chair!) + 1]);
  await refresh(who, model);
  expect(asked(model)).toHaveLength(1);
  expect(model.synthesizeTopOfMind.mock.calls.length).toBeGreaterThan(1);
  expect(new Set(asked(model)[0])).toEqual(new Set(Object.entries(who.saves).filter(([key]) => key !== 'term').map(([, id]) => id)));
  /* One it did not name may be one it missed, and a no would let it be a card: the rest stay not judged. */
  expect(await who.judged()).toEqual({ ...ALL_NULL, chair: true });
  /* The draft written from the chair is not what home says, and nothing WAKA concluded rests on it. */
  expect(await who.lines()).toEqual([FROM_RUN]);
  expect(await t.sql`SELECT 1 FROM signal_evidence WHERE inspiration_id=${who.saves.chair!}`).toHaveLength(0);

  const next = provider(who, () => []);
  await refresh(who, next, new Date(now.getTime() + 3 * 86_400_000));
  expect(asked(next)).toHaveLength(1);
  expect(asked(next)[0]).not.toContain(who.saves.chair);
});

it('takes nothing from an answer that was not given, or that names one it was not shown', async () => {
  for (const answer of [undefined, [99], [0], [1.5]]) {
    const who = await teacher();
    await refresh(who, provider(who, () => answer));
    expect(await who.judged(), JSON.stringify(answer)).toEqual(ALL_NULL);
    expect(await who.lines()).toContain(FROM_CHAIR);
  }
});

it('keeps nothing of words that changed while it read them', async () => {
  const who = await teacher();
  const model = provider(who, ids => [ids.indexOf(who.saves.chair!) + 1], () => t.sql`UPDATE inspirations SET text=text||' again' WHERE id=${who.saves.home!} AND text NOT LIKE '%again'`);
  await expect(refresh(who, model)).rejects.toThrow();
  expect(await who.judged()).toEqual(ALL_NULL);
});
