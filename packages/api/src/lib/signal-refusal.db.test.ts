/**
 * A no to a pattern is not turned into a principle (first-week audit,
 * 2026-12-28; signal-refusal.ts).
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): only the model, scripted so no paid
 * call is made and the candidate is known. The database, the feedback writer,
 * generation, the routes and every reader are the real ones, because the
 * claim under test is which of them can still use a sentence that was refused.
 */
import { randomUUID } from 'node:crypto';
import { Hono, type MiddlewareHandler } from 'hono';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { createTestDatabase, type TestDatabase } from '../../test/helpers/index.js';
import { acceptPrincipleGroundingForFixture } from '../../test/helpers/principle-grounding.js';
import { createFeedbackForProfile } from '../routes/feedback.js';
import { createGraphRoutes } from '../routes/graph.js';
import { registerReactionRoutes } from '../routes/inspirations-reaction.js';
import { loadPrincipleViews } from '../routes/principles.js';
import { listProfileSignals, updateSignalStatement } from '../routes/signals.js';
import { getDb } from './db.js';
import { loadHunchInput, signalsBehind } from './hunches.js';
import type { AuthEnv } from './middleware.js';
import type { DistillPrinciplesInput, ModelProvider } from './model-provider.js';
import { loadPrincipleMaterial, reconcilePrinciplesAfterSignalLoss, refreshPrinciplesForProfile } from './principle-generation.js';

let t: TestDatabase;
let sequence = 0;
const RULE = 'Prefer small, reversible experiments.';

async function person() {
  const [a] = await t.sql`INSERT INTO accounts(email) VALUES (${`refusal-${sequence++}@example.test`}) RETURNING id`;
  const [p] = await t.sql`INSERT INTO profiles(account_id,type,name) VALUES (${a!.id},'human','Test') RETURNING id`;
  return { profileId: p!.id as string, accountId: a!.id as string };
}
async function mySignal(profileId: string, statement: string, saves: string[], status: 'active' | 'emerging' = 'active') {
  const [s] = await t.sql`INSERT INTO signals(profile_id,statement) VALUES (${profileId},${statement}) RETURNING id`;
  await t.sql`INSERT INTO signal_statements(profile_id,signal_id,statement,reason) VALUES (${profileId},${s!.id},${statement},'derived')`;
  const saveIds: string[] = [];
  for (const text of saves) {
    const [save] = await t.sql`INSERT INTO inspirations(profile_id,text) VALUES (${profileId},${text}) RETURNING id`;
    await t.sql`INSERT INTO signal_evidence(profile_id,owner_profile_id,signal_id,inspiration_id) VALUES (${profileId},${profileId},${s!.id},${save!.id})`;
    saveIds.push(save!.id as string);
  }
  if (status === 'active') await t.sql`UPDATE signals SET status='active' WHERE id=${s!.id}`;
  return { id: s!.id as string, saveIds };
}
const threeSaves = (n: number) => [0, 1, 2].map((i) => `${n}/${i}: small experiments, reversible, before a bold bet.`);
/** Four active patterns in a live reading: one can be refused and three still meet the bar. */
async function ordinary(profileId: string, count = 4) {
  const rows = [];
  for (let n = 0; n < count; n++) rows.push(await mySignal(profileId, `Pattern number ${n}`, threeSaves(n)));
  const [tom] = await t.sql`INSERT INTO top_of_minds(profile_id) VALUES (${profileId}) RETURNING id`;
  const [entry] = await t.sql`INSERT INTO top_of_mind_entries(top_of_mind_id,type,body) VALUES (${tom!.id},'pattern','A present focus') RETURNING id`;
  for (const row of rows) await t.sql`INSERT INTO top_of_mind_entry_signals(entry_id,signal_id) VALUES (${entry!.id},${row.id})`;
  return rows;
}
const say = (profileId: string, targetId: string, value: 'true' | 'partly' | 'not_true', targetType: 'signal' | 'principle' = 'signal') =>
  createFeedbackForProfile(t.db as never, { profileId, targetType, targetId, value });
function writer(statement = RULE) {
  const seen: DistillPrinciplesInput[] = [];
  const provider = {
    assessPrincipleGrounding: acceptPrincipleGroundingForFixture,
    distillPrinciples: async (input: DistillPrinciplesInput) => { seen.push(input); return { candidates: [{ statement, type: 'maxim', citedSignalIds: input.signals.map((s) => s.id) }] }; },
    judgePrincipleRelation: async (input: Parameters<ModelProvider['judgePrincipleRelation']>[0]) => ({
      relations: input.existingPrinciples.map((row) => ({ principleId: row.id, relation: 'independent' })) }),
  } as unknown as ModelProvider;
  return { seen, run: (profileId: string) => refreshPrinciplesForProfile({ profileId }, { db: t.db as never, modelProvider: provider }) };
}
const material = (profileId: string) => loadPrincipleMaterial(t.db as never, profileId);
const held = (profileId: string) => loadPrincipleViews(t.db as never, profileId);
const rows = (profileId: string) => t.sql`SELECT id,statement,state,held_since,unsupported_at FROM principles WHERE profile_id=${profileId}`;
async function get(who: { profileId: string; accountId: string }, path: string) {
  const routes = new Hono<AuthEnv>();
  const deps = { getDatabase: () => t.db as never, authMiddleware: async (c: { set: (k: string, v: unknown) => void }, next: () => Promise<void>) => {
    c.set('session', { sessionId: `fixture:${randomUUID()}`, account: { id: who.accountId, email: 'owner@example.test' },
      profile: { id: who.profileId, accountId: who.accountId, type: 'human', name: 'Owner', preferredLocale: 'en-US' } });
    await next();
  } } as never as { getDatabase: typeof getDb; authMiddleware: MiddlewareHandler<AuthEnv> };
  routes.route('/graph', createGraphRoutes(deps));
  const saves = new Hono<AuthEnv>();
  saves.use('*', deps.authMiddleware);
  registerReactionRoutes(saves, deps.getDatabase);
  routes.route('/inspirations', saves);
  const response = await routes.request(path);
  expect(response.status).toBe(200);
  return response.text();
}

beforeAll(async () => {
  t = await createTestDatabase();
  const url = new URL(process.env.DB_CONNECTION_URL!);
  url.searchParams.set('options', `-c search_path=${t.schemaName}`);
  process.env.DB_CONNECTION_URL = url.toString();
  process.env.WAKA_BACKGROUND_JOB_AUTODRAIN = '0';
});
afterAll(async () => { await getDb().$client.end(); await t?.cleanup(); });

describe('a pattern they said no to feeds no principle', () => {
  it('the ordinary path: neither offered to the writer nor cited', async () => {
    const me = await person(), [no, ...rest] = await ordinary(me.profileId);
    await say(me.profileId, no!.id, 'not_true');
    const w = writer();
    expect((await w.run(me.profileId)).minted).toBe(1);
    expect(w.seen.flatMap((input) => input.signals.map((s) => s.id)).sort()).toEqual(rest.map((r) => r.id).sort());
    expect(JSON.stringify(w.seen), 'its words reached the writer').not.toContain('Pattern number 0');
    expect((await t.sql`SELECT signal_id FROM principle_signals WHERE profile_id=${me.profileId}`).map((r) => r.signal_id)).not.toContain(no!.id);
  });
  it('the first, two-pattern path closes on a no and opens again on a yes', async () => {
    const me = await person();
    const a = await mySignal(me.profileId, 'I solve a wrong answer again', ['I solved the wrong one again tonight.'], 'emerging');
    await mySignal(me.profileId, 'I stay when talk stops', ['We sat without talking and I stayed.'], 'emerging');
    expect((await material(me.profileId)).mode).toBe('first');
    await say(me.profileId, a.id, 'not_true');
    expect((await material(me.profileId)).mode).toBeNull();
    await say(me.profileId, a.id, 'true');
    expect((await material(me.profileId)).mode).toBe('first');
  });
  it('is refused as a principle even when other patterns would carry the same sentence', async () => {
    const minted = async (answer: 'not_true' | 'partly') => {
      const me = await person();
      await ordinary(me.profileId);
      const { id } = await mySignal(me.profileId, 'Small experiments before every bold bet afterwards', threeSaves(9));
      await say(me.profileId, id, answer);
      return (await writer('Small experiments before every bold bet.').run(me.profileId)).minted;
    };
    expect(await minted('partly')).toBe(1);
    expect(await minted('not_true')).toBe(0);
  });
  it('the same sentence with a full stop is still refused; a really new one is not', async () => {
    const me = await person(), [no] = await ordinary(me.profileId);
    await say(me.profileId, no!.id, 'not_true');
    const offered = async () => (await material(me.profileId)).activeSignals.map((s) => s.id).includes(no!.id);
    const evidenceFollows = () => t.sql`UPDATE signal_evidence SET statement_revision=(SELECT statement_revision FROM signals WHERE id=${no!.id}) WHERE signal_id=${no!.id}`;
    await t.sql`UPDATE signals SET statement='pattern  number 0.' WHERE id=${no!.id}`;
    await evidenceFollows();
    expect(await offered()).toBe(false);
    await updateSignalStatement(t.db as never, { profileId: me.profileId, signalId: no!.id, statement: 'I try the small version first' } as never);
    await evidenceFollows();
    expect(await offered()).toBe(true);
  });
  it("another person's no changes nothing here, even naming this pattern", async () => {
    const me = await person(), other = await person(), [mine] = await ordinary(me.profileId);
    expect(await say(other.profileId, mine!.id, 'not_true')).toBeNull();
    await t.sql`INSERT INTO feedback(profile_id,target_type,target_id,value,target_revision) VALUES (${other.profileId},'signal',${mine!.id},'not_true',1)`;
    expect((await material(me.profileId)).activeSignals.map((s) => s.id)).toContain(mine!.id);
  });
});

describe('a principle already standing on it', () => {
  it("WAKA's sentence leaves view, is never deleted, and a yes brings it back as it was", async () => {
    const me = await person(), mySignals = await ordinary(me.profileId, 3);
    await writer().run(me.profileId);
    const [p] = await rows(me.profileId);
    await say(me.profileId, p!.id, 'true', 'principle');
    const [before] = await held(me.profileId);
    expect(before).toMatchObject({ statement: RULE });
    await say(me.profileId, mySignals[0]!.id, 'not_true');
    expect(await held(me.profileId)).toEqual([]);
    expect(await get(me, '/graph')).not.toContain(RULE);
    // The next loss check of any kind must not take it for lost evidence.
    expect((await reconcilePrinciplesAfterSignalLoss(t.db as never, { profileId: me.profileId, signalIds: [mySignals[1]!.id] })).removed).toEqual([]);
    expect(await rows(me.profileId)).toHaveLength(1);
    await say(me.profileId, mySignals[0]!.id, 'true');
    expect((await held(me.profileId))[0]).toMatchObject({ statement: RULE, heldSince: before!.heldSince });
  });
  it('an unanswered question about it is no longer asked', async () => {
    const me = await person(), mySignals = await ordinary(me.profileId, 3);
    await writer().run(me.profileId);
    const asked = () => loadPrincipleViews(t.db as never, me.profileId, { proposed: true });
    expect(await asked()).toHaveLength(1);
    await say(me.profileId, mySignals[2]!.id, 'not_true');
    expect(await asked()).toEqual([]);
    expect(await rows(me.profileId)).toMatchObject([{ held_since: null, unsupported_at: null }]);
    await say(me.profileId, mySignals[2]!.id, 'true');
    expect(await asked(), 'the yes was to the pattern, not to the principle').toMatchObject([{ proposed: true }]);
  });
  it('their own words stay, marked as any lost support is, and the refused sentence is no reason under them', async () => {
    const me = await person(), mySignals = await ordinary(me.profileId, 3);
    await writer().run(me.profileId);
    const [p] = await rows(me.profileId);
    await t.sql`UPDATE principles SET locked_at=now(),held_since=now() WHERE id=${p!.id}`;
    await say(me.profileId, mySignals[0]!.id, 'not_true');
    expect(await rows(me.profileId)).toMatchObject([{ statement: RULE, state: 'aspirational' }]);
    const [view] = await held(me.profileId);
    expect(view!.citedSignals.map((s) => s.id)).not.toContain(mySignals[0]!.id);
    await say(me.profileId, mySignals[0]!.id, 'true');
    expect(await rows(me.profileId)).toMatchObject([{ state: 'held', unsupported_at: null }]);
  });
});

describe('everything else that would say it back', () => {
  it('guesses, a save’s own page, the graph; and the list marks it', async () => {
    const me = await person(), [fine, , , no] = await ordinary(me.profileId);
    expect(JSON.stringify((await loadHunchInput(t.db as never, me.profileId))!.kin)).toContain('Pattern number 3');
    await say(me.profileId, no!.id, 'not_true');
    expect(JSON.stringify((await loadHunchInput(t.db as never, me.profileId))!.kin)).not.toContain('Pattern number 3');
    expect(await signalsBehind(t.db as never, me.profileId, no!.saveIds), 'a yes to a guess took the no back').toEqual([]);
    expect(await signalsBehind(t.db as never, me.profileId, fine!.saveIds)).toEqual([fine!.id]);
    expect(await get(me, `/inspirations/${no!.saveIds[0]}/themes`)).toBe('{"themes":[]}');
    expect(await get(me, '/graph')).not.toContain('Pattern number 3');
    const listed = await listProfileSignals(t.db as never, { profileId: me.profileId, limit: 20 });
    expect(listed.filter((s) => s.refused).map((s) => s.id)).toEqual([no!.id]);
  });
});
