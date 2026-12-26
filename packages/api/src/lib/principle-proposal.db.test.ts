/**
 * "Is this you?" — a sentence the system wrote is a question until answered
 * (founder, 2026-12-26; principle-proposal.ts).
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): only the model. Generation's three
 * model steps are scripted so no paid call is made and the candidate
 * sentence is known; the database, the routes, the feedback writer, the
 * rendering for other AIs and the chat context are the real ones, because
 * the claim under test is which of them can read an unanswered sentence.
 */
import { randomUUID } from "node:crypto";
import { Hono } from "hono";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { createTestDatabase, type TestDatabase } from "../../test/helpers/index.js";
import { acceptPrincipleGroundingForFixture } from "../../test/helpers/principle-grounding.js";
import { createFeedbackForProfile } from "../routes/feedback.js";
import { createPrincipleRoutes, loadPrincipleViews, renderPrinciplesMarkdown, type PrincipleView } from "../routes/principles.js";
import { readConversationContext } from "./conversation-context.js";
import { getDb } from "./db.js";
import type { AuthEnv } from "./middleware.js";
import type { DistillPrinciplesInput, ModelProvider } from "./model-provider.js";
import { renderPrincipleDistillContext } from "./principle-input.js";
import { reconcilePrinciplesAfterSignalLoss, refreshPrinciplesForProfile } from "./principle-generation.js";
import { PRINCIPLE_ASK_SINCE } from "./principle-proposal.js";
import { assembleProfileExport } from "./profile-export.js";

let t: TestDatabase;
let sequence = 0;
const SENTENCE = "Prefer small, reversible experiments.";

async function person(type: "human" | "agent" = "human") {
  const [a] = await t.sql`INSERT INTO accounts(email) VALUES (${`principle-ask-${sequence++}@example.test`}) RETURNING id`;
  const [p] = await t.sql`INSERT INTO profiles(account_id,type,name) VALUES (${a.id},${type},'Test') RETURNING id`;
  return { profileId: p.id as string, accountId: a.id as string };
}

/* Three active signals of three saves each, read into a live top of mind:
   the ordinary bar a principle is minted on. The saves say the words the
   scripted sentence uses. */
async function material(profileId: string, label = "Pattern") {
  const ids: string[] = [];
  for (let n = 0; n < 3; n++) {
    const [s] = await t.sql`INSERT INTO signals(profile_id,statement) VALUES (${profileId},${`${label} ${n}`}) RETURNING id`;
    for (let i = 0; i < 3; i++) {
      const [save] = await t.sql`INSERT INTO inspirations(profile_id,text)
        VALUES (${profileId},${`${label} ${n}/${i}: small experiments, reversible, and their trade-off with bold bets.`}) RETURNING id`;
      await t.sql`INSERT INTO signal_evidence(profile_id,owner_profile_id,signal_id,inspiration_id)
        VALUES (${profileId},${profileId},${s.id},${save.id})`;
    }
    await t.sql`UPDATE signals SET status='active' WHERE id=${s.id}`;
    ids.push(s.id as string);
  }
  const [tom] = (await t.sql`SELECT id FROM top_of_minds WHERE profile_id=${profileId}`).length
    ? await t.sql`SELECT id FROM top_of_minds WHERE profile_id=${profileId}`
    : await t.sql`INSERT INTO top_of_minds(profile_id) VALUES (${profileId}) RETURNING id`;
  const [entry] = await t.sql`INSERT INTO top_of_mind_entries(top_of_mind_id,type,body) VALUES (${tom!.id},'pattern',${`A present focus: ${label}`}) RETURNING id`;
  for (const id of ids) await t.sql`INSERT INTO top_of_mind_entry_signals(entry_id,signal_id) VALUES (${entry.id},${id})`;
  return ids;
}

type Relation = "same" | "independent" | "conflicting";
function model(statement = SENTENCE, relation: Relation = "same", cite?: string[]) {
  return {
    assessPrincipleGrounding: acceptPrincipleGroundingForFixture,
    distillPrinciples: async (input: { signals: Array<{ id: string }> }) => ({ candidates: [{
      statement, type: "maxim", citedSignalIds: cite ?? input.signals.map((s) => s.id),
    }] }),
    judgePrincipleRelation: async (input: Parameters<ModelProvider["judgePrincipleRelation"]>[0]) => ({
      relations: input.existingPrinciples.map((row) => ({ principleId: row.id, relation })) }),
  } as unknown as ModelProvider;
}
const generate = (profileId: string, provider = model()) =>
  refreshPrinciplesForProfile({ profileId }, { db: t.db as never, modelProvider: provider });

function app(who: { profileId: string; accountId: string }, session: Record<string, unknown> = {}) {
  const routes = new Hono<AuthEnv>();
  routes.route("/principles", createPrincipleRoutes({ getDatabase: () => t.db as never, authMiddleware: async (c, next) => {
    /* A test-only id in the shape of a key's, so the consultation mark records no `sessions` row. */
    c.set("session", { sessionId: `fixture:${randomUUID()}`, account: { id: who.accountId, email: "owner@example.test" },
      profile: { id: who.profileId, accountId: who.accountId, type: "human", name: "Owner", preferredLocale: "en-US" }, ...session } as never);
    await next();
  } }));
  return routes;
}
const list = async (routes: Hono<AuthEnv>, query = "") =>
  ((await (await routes.request(`/principles${query}`)).json()) as { principles: PrincipleView[] }).principles;
const held = (profileId: string) => loadPrincipleViews(t.db as never, profileId);
const shown = (profileId: string) => loadPrincipleViews(t.db as never, profileId, { proposed: true });
const forOtherAis = async (profileId: string) =>
  renderPrinciplesMarkdown({ name: "Test", type: "human" }, await held(profileId), new Date("2026-12-26T00:00:00Z"));
const inChat = async (profileId: string) => (await readConversationContext(t.db as never, profileId, "")).principles;
const answer = (profileId: string, targetId: string, value: "true" | "not_true") =>
  createFeedbackForProfile(t.db as never, { profileId, targetType: "principle", targetId, value });
const stored = (profileId: string) => t.sql`SELECT id, state, held_since, locked_at, conflicts_with_id FROM principles WHERE profile_id=${profileId} ORDER BY rank`;

beforeAll(async () => {
  t = await createTestDatabase();
  const url = new URL(process.env.DB_CONNECTION_URL!);
  url.searchParams.set("options", `-c search_path=${t.schemaName}`);
  process.env.DB_CONNECTION_URL = url.toString();
  process.env.WAKA_BACKGROUND_JOB_AUTODRAIN = "0";
});
afterAll(async () => { await getDb().$client.end(); await t?.cleanup(); });

describe("a principle asks before it counts", () => {
  it("writes a question: shown to the person at their app, read by nothing else, and counted against the next run", async () => {
    const me = await person();
    await material(me.profileId);
    expect((await generate(me.profileId)).minted).toBe(1);

    expect(await held(me.profileId), "an unanswered sentence was served as a principle").toEqual([]);
    expect(await forOtherAis(me.profileId)).toContain("No principles yet");
    expect(await forOtherAis(me.profileId)).not.toContain(SENTENCE);
    expect(await inChat(me.profileId), "chat was given an unanswered sentence").toEqual([]);

    expect(await list(app(me)), "the plain list is what every other client reads").toEqual([]);
    const asked = await list(app(me), "?proposed=1");
    expect(asked).toMatchObject([{ statement: SENTENCE, proposed: true, heldSince: null, origin: "minted", locked: false }]);
    expect(asked[0]!.citedSignals, "the question came without what it rests on").toHaveLength(3);
    /* An agent session and a key in a config file read what the person holds, whatever they send. */
    const agentSession = { profile: { id: me.profileId, accountId: me.accountId, type: "agent", name: "A", preferredLocale: "en-US" } };
    expect((await routesStatus(app(me, agentSession), "?proposed=1"))).toEqual([]);
    expect(await list(app(me, { keyScoped: true }), "?proposed=1")).toEqual([]);

    /* The whole-account export carries the row and says what it is. */
    const bundle = await assembleProfileExport(t.db as never, me.profileId) as unknown as { principles: Array<{ statement: string; proposed: boolean }> };
    expect(bundle.principles).toMatchObject([{ statement: SENTENCE, proposed: true }]);

    /* Counted: the same sentence is not written a second time while it waits. */
    expect((await generate(me.profileId)).minted).toBe(0);
    expect(await stored(me.profileId)).toHaveLength(1);
  });

  it("yes makes it a principle, held since the answer", async () => {
    const me = await person();
    await material(me.profileId);
    await generate(me.profileId);
    const [asked] = await shown(me.profileId);
    const before = Date.now();
    await answer(me.profileId, asked!.id, "true");

    const [mine] = await held(me.profileId);
    expect(mine).toMatchObject({ id: asked!.id, statement: SENTENCE, state: "held", locked: false });
    expect(mine!.proposed).toBeUndefined();
    expect(Date.parse(mine!.heldSince!)).toBeGreaterThanOrEqual(before - 1000);
    expect((await shown(me.profileId))[0]!.proposed, "an answered question was asked again").toBeUndefined();
    expect(await forOtherAis(me.profileId)).toContain(SENTENCE);
    expect(await inChat(me.profileId)).toMatchObject([{ id: asked!.id, text: SENTENCE }]);
    const bundle = await assembleProfileExport(t.db as never, me.profileId) as unknown as { principles: Array<{ proposed: boolean }> };
    expect(bundle.principles[0]!.proposed).toBe(false);
  });

  it("not quite: saving their own wording counts as yes", async () => {
    const me = await person();
    await material(me.profileId);
    await generate(me.profileId);
    const [asked] = await shown(me.profileId);
    const response = await app(me).request(`/principles/${asked!.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ statement: "I try the small version first.", expectedStatementRevision: asked!.statementRevision }) });
    expect(response.status).toBe(200);
    const body = (await response.json()) as { principle: PrincipleView };
    expect(body.principle).toMatchObject({ statement: "I try the small version first.", locked: true, state: "held" });
    expect(body.principle.heldSince).not.toBeNull();
    expect(body.principle.proposed).toBeUndefined();
    expect(await forOtherAis(me.profileId)).toContain("I try the small version first.");
    expect(await forOtherAis(me.profileId)).not.toContain(SENTENCE);
  });

  it("no takes it out of view and is remembered: the sentence is never proposed again", async () => {
    const me = await person();
    const signalIds = await material(me.profileId);
    await generate(me.profileId);
    const [asked] = await shown(me.profileId);
    await answer(me.profileId, asked!.id, "not_true");

    expect(await shown(me.profileId), "a refused sentence stayed on the person's screen").toEqual([]);
    expect(await held(me.profileId)).toEqual([]);
    expect(await list(app(me), "?proposed=1")).toEqual([]);
    expect(await forOtherAis(me.profileId)).not.toContain(SENTENCE);
    expect(await inChat(me.profileId)).toEqual([]);

    /* The same words, then different words the judge calls the same. */
    expect((await generate(me.profileId)).minted).toBe(0);
    expect((await generate(me.profileId, model("Start small so it can be undone, like the experiments."))).minted).toBe(0);
    expect(await stored(me.profileId)).toHaveLength(1);

    /* Losing its support does not forget the no. */
    await t.sql`UPDATE signals SET status='retired' WHERE id=${signalIds[0]!}`;
    expect(await reconcilePrinciplesAfterSignalLoss(t.db as never, { profileId: me.profileId, signalIds })).toEqual({ demoted: [], removed: [] });
    expect(await stored(me.profileId)).toHaveLength(1);
    expect(await shown(me.profileId)).toEqual([]);
  });

  it("an unanswered question whose support is lost is removed, like any unsupported machine claim", async () => {
    const me = await person();
    const signalIds = await material(me.profileId);
    await generate(me.profileId);
    await t.sql`UPDATE signals SET status='retired' WHERE id=${signalIds[0]!}`;
    expect((await reconcilePrinciplesAfterSignalLoss(t.db as never, { profileId: me.profileId, signalIds })).removed).toHaveLength(1);
    expect(await stored(me.profileId)).toHaveLength(0);
  });

  it("never asks about what the person already had, or what they declared themselves", async () => {
    const me = await person();
    await material(me.profileId);
    await generate(me.profileId);
    /* The same row as it would stand had it been written before asking began. */
    await t.sql`UPDATE principles SET created_at=${PRINCIPLE_ASK_SINCE}::timestamptz - interval '1 day' WHERE profile_id=${me.profileId}`;
    await t.sql`INSERT INTO principles(profile_id,statement,state,origin,rank,locked_at)
      VALUES (${me.profileId},'My own declared words.','aspirational','declared',9,now())`;
    const mine = await held(me.profileId);
    expect(mine.map((row) => row.statement)).toEqual([SENTENCE, "My own declared words."]);
    expect((await shown(me.profileId)).some((row) => row.proposed)).toBe(false);
    expect(await forOtherAis(me.profileId)).toContain(SENTENCE);
  });

  it("puts nothing the person holds under review until they answer", async () => {
    const me = await person();
    await material(me.profileId);
    await generate(me.profileId);
    const [first] = await shown(me.profileId);
    await answer(me.profileId, first!.id, "true");

    const later = await material(me.profileId, "Bold");
    const opposite = "Bet boldly on the experiments with no trade-off held back.";
    expect(await generate(me.profileId, model(opposite, "conflicting", later))).toMatchObject({ minted: 1, conflicts: 1 });
    expect((await held(me.profileId))[0], "a question put a held principle in dispute").toMatchObject({ id: first!.id, state: "held", conflictsWithId: null });
    expect(await forOtherAis(me.profileId)).toContain("(held) — " + SENTENCE);

    const asked = (await shown(me.profileId)).find((row) => row.proposed)!;
    expect(asked.statement).toBe(opposite);
    await answer(me.profileId, asked.id, "true");
    const both = await held(me.profileId);
    expect(both.map((row) => [row.state, row.conflictsWithId])).toEqual([["contested", asked.id], ["contested", first!.id]]);
  });

  it("the order names what the person holds; a question may be left out of it and a refusal always is", async () => {
    const me = await person();
    await material(me.profileId);
    await generate(me.profileId);
    const [asked] = await shown(me.profileId);
    const [mineRow] = await t.sql`INSERT INTO principles(profile_id,statement,state,origin,rank,locked_at)
      VALUES (${me.profileId},'Mine.','aspirational','declared',7,now()) RETURNING id`;
    const reorder = (order: string[], query = "") => app(me).request(`/principles/reorder${query}`, { method: "POST",
      headers: { "Content-Type": "application/json" }, body: JSON.stringify({ order }) });
    expect((await reorder([asked!.id])).status, "an order that leaves out a held principle was taken").toBe(400);
    const withQuestion = await reorder([mineRow!.id, asked!.id], "?proposed=1");
    expect(withQuestion.status).toBe(200);
    expect(((await withQuestion.json()) as { principles: PrincipleView[] }).principles.map((row) => row.id)).toEqual([mineRow!.id, asked!.id]);
    await answer(me.profileId, asked!.id, "not_true");
    const response = await reorder([mineRow!.id]);
    expect(response.status).toBe(200);
    expect(((await response.json()) as { principles: PrincipleView[] }).principles.map((row) => row.id)).toEqual([mineRow!.id]);
  });

  it("a retained agent profile has nobody to ask: what is minted there is held as before", async () => {
    const agent = await person("agent");
    await material(agent.profileId);
    expect((await generate(agent.profileId)).minted).toBe(1);
    expect(await held(agent.profileId)).toMatchObject([{ statement: SENTENCE, state: "held" }]);
    expect((await stored(agent.profileId))[0]!.held_since).not.toBeNull();
  });
});

/* THEIR ANSWERS STEER THE NEXT PROPOSAL (founder, 2026-12-26;
   person-answers.ts). The same scripted model; what is asserted is what the
   proposer is SHOWN, and what code decides without asking any model. */
describe("their answers steer the next proposal", () => {
  /** The scripted model, recording what the proposer and the judge were given. */
  function watched(statement: string, relation: Relation = "independent") {
    const seen: { distill: DistillPrinciplesInput[]; judged: number } = { distill: [], judged: 0 };
    const base = model(statement, relation);
    const provider = { ...base,
      distillPrinciples: async (input: DistillPrinciplesInput) => { seen.distill.push(input); return base.distillPrinciples(input); },
      judgePrincipleRelation: async (input: Parameters<ModelProvider["judgePrincipleRelation"]>[0]) => { seen.judged += 1; return base.judgePrincipleRelation(input); },
    } as unknown as ModelProvider;
    return { provider, seen };
  }

  it("their rewrite stays the wording everywhere, and the proposer reads it beside the sentence it replaced", async () => {
    const me = await person();
    await material(me.profileId);
    await generate(me.profileId);
    const [asked] = await shown(me.profileId);
    const MINE = "I try the small version first.";
    const response = await app(me).request(`/principles/${asked!.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ statement: MINE, expectedStatementRevision: asked!.statementRevision }) });
    expect(response.status).toBe(200);

    /* Canonical: the chat context and the document for other AIs carry their words, never the sentence they replaced. */
    expect((await inChat(me.profileId)).map((row) => row.text)).toEqual([MINE]);
    expect(await forOtherAis(me.profileId)).toContain(MINE);
    expect(await forOtherAis(me.profileId)).not.toContain(SENTENCE);

    /* The next run: the proposer is shown the pair, and generation never rewrites their words. */
    await material(me.profileId, "Rest");
    const { provider, seen } = watched("Guard the quiet hour before bold bets.");
    await generate(me.profileId, provider);
    const input = seen.distill.at(-1)!;
    expect(input.currentPrinciples.find((row) => row.id === asked!.id)).toMatchObject({ statement: MINE, was: SENTENCE });
    const context = renderPrincipleDistillContext(input);
    expect(context).toContain(`<<<they rewrote>>>\nyou wrote: ${SENTENCE}\nthey wrote: ${MINE}\n<<<end they rewrote>>>`);
    expect(context).toContain("in the register of their wording");
    const [row] = await t.sql`SELECT statement, locked_at FROM principles WHERE id=${asked!.id}`;
    expect(row).toMatchObject({ statement: MINE });
    expect(row!.locked_at).not.toBeNull();
    expect((await inChat(me.profileId)).map((entry) => entry.text)).toContain(MINE);
  });

  it("a top-of-mind line they said no to is not handed to the proposer as what is on their mind", async () => {
    const me = await person();
    await material(me.profileId, "Harbor");
    await material(me.profileId, "Orchard");
    /* Two lines on the one live version; they say no to the Orchard one. It stays stored (fading never deletes). */
    await t.sql`UPDATE top_of_mind_entries SET dismissed_at=now() WHERE body='A present focus: Orchard'
      AND top_of_mind_id IN (SELECT id FROM top_of_minds WHERE profile_id=${me.profileId})`;
    const { provider, seen } = watched(SENTENCE);
    await generate(me.profileId, provider);
    const input = seen.distill.at(-1)!;
    expect(input.currentEntries.map((row) => row.body)).toEqual(["A present focus: Harbor"]);
    expect(renderPrincipleDistillContext(input)).not.toContain("A present focus: Orchard");
    expect((await t.sql`SELECT body FROM top_of_mind_entries e JOIN top_of_minds m ON m.id=e.top_of_mind_id
      WHERE m.profile_id=${me.profileId} AND e.dismissed_at IS NOT NULL`).map((row) => row.body)).toEqual(["A present focus: Orchard"]);
  });

  it("a refused proposal is shown to the proposer as refused, and its paraphrase is caught in code with no judge call", async () => {
    const me = await person();
    await material(me.profileId);
    await generate(me.profileId);
    const [asked] = await shown(me.profileId);
    await answer(me.profileId, asked!.id, "not_true");

    const { provider, seen } = watched("Prefer experiments that are small and reversible.");
    expect((await generate(me.profileId, provider)).minted).toBe(0);
    expect(seen.judged, "a paraphrase of a refused sentence was sent to a model to decide").toBe(0);
    expect(await stored(me.profileId)).toHaveLength(1);
    expect(await shown(me.profileId)).toEqual([]);

    const input = seen.distill.at(-1)!;
    expect(input.currentPrinciples).toMatchObject([{ id: asked!.id, statement: SENTENCE, refused: true }]);
    const context = renderPrincipleDistillContext(input);
    expect(context).toContain(`<<<they said no>>>\n${SENTENCE}\n<<<end they said no>>>`);
    expect(context, "a refused proposal was called a principle they hold").not.toContain("Principles the person already holds");
  });

  it("another person's refusals and rewrites never reach this person's proposer", async () => {
    const me = await person();
    const rewrites = await person();
    const refuses = await person();
    await material(me.profileId);
    for (const who of [rewrites, refuses]) { await material(who.profileId); await generate(who.profileId); }
    const [theirs] = await shown(rewrites.profileId);
    const patched = await app(rewrites).request(`/principles/${theirs!.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ statement: "OTHER PERSON in their own words.", expectedStatementRevision: theirs!.statementRevision }) });
    expect(patched.status).toBe(200);
    const [asked] = await shown(refuses.profileId);
    await answer(refuses.profileId, asked!.id, "not_true");
    /* The rows are really there: each of them steers its own owner's proposer. */
    const own = watched(SENTENCE);
    await generate(refuses.profileId, own.provider);
    expect(own.seen.distill.at(-1)!.currentPrinciples).toMatchObject([{ refused: true }]);

    const { provider, seen } = watched(SENTENCE);
    await generate(me.profileId, provider);
    const input = seen.distill.at(-1)!;
    expect(input.currentPrinciples).toEqual([]);
    expect(renderPrincipleDistillContext(input)).not.toContain("OTHER PERSON");
  });
});

async function routesStatus(routes: Hono<AuthEnv>, query: string) {
  const response = await routes.request(`/principles${query}`);
  return response.status === 200 ? ((await response.json()) as { principles: PrincipleView[] }).principles : response.status;
}
