/** INTRODUCTIONS ON THE FOUNDER'S PRIVACY RULE (2026-11-29).
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): the route's `authMiddleware` (a fixture
 * session, so agent and key-scoped sessions can be stood up directly), the
 * flag (`available`), the enqueue (`requestMatch`, recorded), the theme
 * embedder (a fake: no model key exists in tests) and, in one case, the line
 * writer (a fake that leaks, to prove the leak check refuses it). Consent,
 * matching on vectors, k-anonymity, the leak check against real rows,
 * hello, preview, double opt in, silent declines, lapses, the chat, ending,
 * erasure and the database triggers all run on real disposable SQL. Time is moved by rewriting a
 * row's own timestamps. */
import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { Hono, type MiddlewareHandler } from "hono";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

import { createTestDatabase, type TestDatabase } from "../../test/helpers/index.js";
import { enableFixtureEmbedding2 } from "../../test/helpers/embedding2.js";
import { createIntroductionRoutes } from "../routes/introductions.js";
import { EMBEDDING_2_SPACE, hashEmbedding2Input } from "./embedding-2-space.js";
import { EMBEDDING_2_CANDIDATE_POLICY } from "./embedding-policy.js";
import { INTRODUCTION_THEMES, writeIntroductionLine } from "./introduction-themes.js";
import { readFileSync } from "node:fs";
import { MIN_SIGNALS } from "./introduction-meaning.js";
import { INTRODUCTION_WINDOW_DAYS, SWEEP_RETRY_HOURS, sweepIntroductionPasses, lapseIntroductions, matchIntroductionsForProfile, MESSAGES_PER_MINUTE, readIntroductionState, type FollowUp, type MatchOptions } from "./introductions.js";
import { keeperKeyMayPass, type AuthEnv } from "./middleware.js";

let t: TestDatabase, sequence = 0;
beforeEach(async () => { t ??= await createTestDatabase(); await t.truncateAll(); });
afterAll(async () => { await t?.cleanup(); });

const DIM = EMBEDDING_2_SPACE.dimensions;
const themeIndex = (key: string) => INTRODUCTION_THEMES.findIndex((theme) => theme.key === key);
/** A unit vector along dimension `i`, nudged so no two are identical. */
const along = (i: number, nudge = 0) => { const v = new Array<number>(DIM).fill(0); v[i] = 1; v[DIM - 1 - (sequence % 50)] = nudge; return v; };
const themeVector = (key: string) => along(themeIndex(key));
const fakeEmbedder = { model: EMBEDDING_2_SPACE.id, embed: vi.fn(async (input: string) => themeVector(INTRODUCTION_THEMES.find((theme) => theme.en === input)!.key)) };

type Person = { accountId: string; profileId: string; name: string };
async function person(name = "Jun Park", options: { type?: "human" | "agent"; locale?: string; accountId?: string } = {}): Promise<Person> {
  const account = options.accountId ?? ((await t.sql`INSERT INTO accounts(email) VALUES (${`intro-${++sequence}@example.test`}) RETURNING id`)[0]!.id as string);
  const [profile] = await t.sql`INSERT INTO profiles(account_id,type,name,preferred_locale) VALUES (${account},${options.type ?? "human"},${name},${options.locale ?? "en-US"}) RETURNING id`;
  return { accountId: account, profileId: profile!.id as string, name };
}

/** Enrol a person in Embedding2 with active signals whose vectors lie along the given themes. */
async function meaning(p: Person, themes: string[], saves: string[] = []) {
  await enableFixtureEmbedding2(t, p.profileId);
  for (const text of saves) await t.sql`INSERT INTO inspirations(profile_id,text) VALUES (${p.profileId},${text})`;
  for (const [n, key] of themes.entries()) {
    const statement = `Signal ${n} of ${p.profileId.slice(0, 8)}`;
    const [s] = await t.sql`INSERT INTO signals(profile_id,statement) VALUES (${p.profileId},${statement}) RETURNING id`;
    for (let i = 0; i < 3; i += 1) {
      const text = `Plain note ${n}.${i} kept by ${p.profileId.slice(0, 8)}`;
      const [ins] = await t.sql`INSERT INTO inspirations(profile_id,text) VALUES (${p.profileId},${text}) RETURNING id`;
      await t.sql`INSERT INTO signal_evidence(profile_id,owner_profile_id,signal_id,inspiration_id) VALUES (${p.profileId},${p.profileId},${s!.id},${ins!.id})`;
    }
    await t.sql`UPDATE signals SET status='active' WHERE id=${s!.id}`;
    await t.sql`INSERT INTO signal_embeddings(profile_id,signal_id,model,dimensions,input_hash,embedding)
      VALUES (${p.profileId},${s!.id},${EMBEDDING_2_SPACE.id},${DIM},${hashEmbedding2Input(statement, "RETRIEVAL_DOCUMENT")},${JSON.stringify(along(themeIndex(key), 0.05))}::jsonb)`;
  }
}
async function consent(p: Person, enabled = true) {
  await t.sql`INSERT INTO introduction_consents(profile_id,enabled) VALUES (${p.profileId},${enabled})
    ON CONFLICT (profile_id) DO UPDATE SET enabled = EXCLUDED.enabled`;
}
const THEMES = ["daily-rituals", "learning", "music"];
/* The crowd holds the pair's themes (so K can be met) and one more, so the
   pair are each other's closest match. */
async function crowd(n: number, themes = [...THEMES, "food"]) {
  for (let i = 0; i < n; i += 1) { const p = await person(`Crowd ${i}`); await meaning(p, themes); await consent(p); }
}

const logs: Array<Record<string, unknown>> = [];
const match = (p: Person, extra: MatchOptions = {}) => matchIntroductionsForProfile(t.db as never, p.profileId,
  { available: true, k: 3, themeEmbedder: fakeEmbedder, log: (entry) => logs.push(entry), ...extra });

function routed(p: Person, opts: { available?: boolean; type?: string; keyScoped?: boolean } = {}) {
  const requestMatch = vi.fn(async (_f: FollowUp) => null);
  const routes = new Hono<AuthEnv>();
  const auth: MiddlewareHandler<AuthEnv> = async (c, next) => {
    c.set("session", { sessionId: randomUUID(), account: { id: p.accountId, email: "x@example.test" }, keyScoped: opts.keyScoped ?? false,
      profile: { id: p.profileId, accountId: p.accountId, type: opts.type ?? "human", name: p.name, preferredLocale: "en-US" } } as never);
    await next();
  };
  routes.route("/", createIntroductionRoutes({ getDatabase: () => t.db as never, available: () => opts.available ?? true, requestMatch, authMiddleware: auth }));
  const send = (method: string) => async (path: string, body?: unknown) => {
    const res = await routes.request(path, { method, headers: { "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
    const text = await res.text();
    return { status: res.status, text, json: text ? JSON.parse(text) as Record<string, unknown> : null };
  };
  const state = async () => (await send("GET")("/")).json as { introduction: null | Record<string, unknown> } & Record<string, unknown>;
  return { requestMatch, get: send("GET"), post: send("POST"), state };
}

const SECRET_A = "Grandma Okja taught me barley tea at Mangwon market on 3 March";
const SECRET_B = "Zephyrine said \"the lighthouse keeper\" only listens at dawn";
/** Two people close in meaning, three more holding the same themes so K=3 is met. */
async function pair(names = ["Yunji Chung", "Jun Park"]) {
  const a = await person(names[0]), b = await person(names[1]);
  await meaning(a, THEMES, [SECRET_A]); await meaning(b, THEMES, [SECRET_B]);
  await t.sql`INSERT INTO principles(profile_id,statement,rank,state) VALUES (${a.profileId},'Tend the barley kettle before the inbox.',1,'held'::principle_state)`;
  await consent(a); await consent(b);
  await crowd(2);
  return { a, b };
}
const rowFor = async (a: Person) => (await t.sql`SELECT * FROM introductions WHERE profile_a_id = ${a.profileId} OR profile_b_id = ${a.profileId}`)[0];
const EXPECTED_LINE = writeIntroductionLine("daily-rituals", "en")!;

const MIGRATION = readFileSync(new URL("../../../../drizzle/migrations/0100_private_introductions.sql", import.meta.url), "utf8");
const WINDOW_PAST = `${INTRODUCTION_WINDOW_DAYS + 1} days`;

/* The helper's truncate list predates WAKA's theme vectors; they go too, so
   every case starts with nothing embedded. */
beforeEach(async () => { await t.sql`DELETE FROM introduction_theme_vectors`; });
beforeEach(() => { logs.length = 0; fakeEmbedder.embed.mockClear(); fakeEmbedder.embed.mockImplementation(async (input: string) => themeVector(INTRODUCTION_THEMES.find((theme) => theme.en === input)!.key)); });

/** A matched pair, each holding their own handle. */
async function matched() {
  const { a, b } = await pair();
  expect(await match(a)).toBe("matched");
  const ra = routed(a), rb = routed(b);
  const ha = (await ra.state()).introduction!.id as string, hb = (await rb.state()).introduction!.id as string;
  return { a, b, ra, rb, ha, hb };
}
/** Both said hello, both approved: shared. */
async function shared() {
  const m = await matched();
  await m.ra.post(`/${m.ha}/hello`); await m.rb.post(`/${m.hb}/hello`);
  await m.ra.post(`/${m.ha}/answer`, { answer: "yes", line: EXPECTED_LINE });
  await m.rb.post(`/${m.hb}/answer`, { answer: "yes", line: EXPECTED_LINE });
  return m;
}
/** What a side is shown, with its own handle taken out, for byte comparison. */
const shown = async (r: ReturnType<typeof routed>, handle: string) => (await r.get("/")).text.split(handle).join("<handle>");

describe("consent and the flag", () => {
  it("is off until the person turns it on; the ask is offered once, only to someone whose meaning can be matched", async () => {
    const ready = await person("Ready"), notYet = await person("Not yet");
    await meaning(ready, THEMES);
    expect((await routed(ready).state()).offerConsent).toBe(true);
    expect((await routed(notYet).state()).offerConsent, "no Embedding2 meaning yet").toBe(false);
    expect((await routed(ready, { available: false }).state()).offerConsent, "flag off").toBe(false);
    expect((await routed(ready).post("/consent", { enabled: false })).status).toBe(200);
    expect((await routed(ready).state()).offerConsent).toBe(false);
    expect(await match(ready)).toBe("not_consenting");
  });

  it("migration 0100 resets every consent, so everyone opts in again under the new copy", () => {
    expect(MIGRATION).toMatch(/DELETE FROM "introduction_consents";/);
    expect(MIGRATION).not.toMatch(/UPDATE "introduction_consents" SET "enabled"/);
    expect(MIGRATION).toMatch(/DELETE FROM "introductions";/);
  });

  it("with the flag off nothing matches and nothing new can be read, but turning off still works", async () => {
    const { a } = await pair();
    expect(await match(a, { available: false })).toBe("off");
    expect(await rowFor(a)).toBeUndefined();
    const off = routed(a, { available: false });
    expect((await off.post("/consent", { enabled: true })).status).toBe(404);
    expect((await off.post("/consent", { enabled: false })).status).toBe(200);
  });

  it("refuses agent, MCP and keeper key sessions at every route, and the keeper key allowlist never names it", async () => {
    const { a } = await pair();
    for (const session of [{ type: "agent" }, { keyScoped: true }]) {
      const r = routed(a, session);
      expect((await r.get("/")).status).toBe(403);
      expect((await r.post("/consent", { enabled: true })).status).toBe(403);
      expect((await r.post(`/${randomUUID()}/hello`)).status).toBe(403);
      expect((await r.get(`/${randomUUID()}/messages`)).status).toBe(403);
    }
    for (const path of ["/api/introductions", `/api/introductions/${randomUUID()}/messages`]) {
      expect(keeperKeyMayPass("GET", path)).toBe(false);
      expect(keeperKeyMayPass("POST", path)).toBe(false);
    }
  });

  it("introduces humans only, whatever writes the row", async () => {
    const human = await person("Human"), agent = await person("Agent", { type: "agent" });
    const [x, y] = [human.profileId, agent.profileId].sort();
    await expect(t.sql`INSERT INTO introductions(profile_a_id,profile_b_id) VALUES (${x},${y})`).rejects.toThrow(/human profiles only/);
  });
});

describe("matching on meaning only", () => {
  it("pairs two consenting, enrolled people whose signals point the same way, and nobody else", async () => {
    const { a, b } = await pair();
    const far = await person("Far"); await meaning(far, ["food", "rest", "seasons"]); await consent(far);
    const quiet = await person("Never asked"); await meaning(quiet, THEMES);
    expect(await match(a)).toBe("matched");
    const row = await rowFor(a);
    expect([row!.profile_a_id, row!.profile_b_id].sort()).toEqual([a.profileId, b.profileId].sort());
  });

  it("never matches someone not enrolled in Embedding2", async () => {
    const a = await person("A"), b = await person("B");
    await meaning(a, THEMES); await consent(a);
    await consent(b);
    expect(await match(b)).toBe("not_ready");
    expect(await match(a)).toBe("none");
  });

  it("one at a time, two a week, and a pass is queued for when the week frees up", async () => {
    const { a } = await pair();
    expect(await match(a)).toBe("matched");
    expect(await match(a)).toBe("busy");
    await t.sql`UPDATE introductions SET declined_a_at = now(), declined_b_at = now()`;
    await crowd(1);
    expect(await match(a)).toBe("matched");
    await t.sql`UPDATE introductions SET declined_a_at = now(), declined_b_at = now() WHERE declined_a_at IS NULL`;
    await crowd(1);
    const later = vi.fn(async (_f: FollowUp) => undefined);
    expect(await match(a, { onLater: later }), "a third this week is refused").toBe("limited");
    const [oldest] = await t.sql`SELECT min(created_at) AS at FROM introductions`;
    expect(later).toHaveBeenCalledWith({ profileId: a.profileId, key: "week", runAfter: new Date(new Date(oldest!.at as Date).getTime() + 7 * 86_400_000 + 60_000) });
  });

  it("the scheduled sweep queues a pass for each consenting person whose meaning is ready, once per window, looping batches", async () => {
    const ready = await person("Ready"); await meaning(ready, THEMES); await consent(ready);
    const thin = await person("Thin"); await meaning(thin, THEMES.slice(0, MIN_SIGNALS - 1)); await consent(thin);
    const stale = await person("Stale"); await meaning(stale, THEMES); await consent(stale);
    await t.sql`UPDATE signals SET statement = statement || ' changed' WHERE profile_id = ${stale.profileId}`;
    const quiet = await person("Never asked"); await meaning(quiet, THEMES);
    const off = await person("Off"); await meaning(off, THEMES); await consent(off, false);
    const queued: FollowUp[] = [];
    const enqueue = async (f: FollowUp) => { queued.push(f); };
    expect(await sweepIntroductionPasses(t.db as never, enqueue)).toEqual({ queued: 1, skipped: 0, failed: 0 });
    expect(queued).toEqual([{ profileId: ready.profileId, key: "sweep" }]);
    expect((await t.sql`SELECT last_pass_at FROM introduction_consents WHERE profile_id = ${ready.profileId}`)[0]!.last_pass_at).not.toBeNull();
    expect((await sweepIntroductionPasses(t.db as never, enqueue)).queued, "tried within the window: not again").toBe(0);
    await t.sql`UPDATE introduction_consents SET last_pass_at = now() - ${`${SWEEP_RETRY_HOURS + 1} hours`}::interval`;
    expect((await sweepIntroductionPasses(t.db as never, enqueue)).queued).toBe(1);
    expect(SWEEP_RETRY_HOURS, "slack for the daily run").toBe(20);
    for (let i = 0; i < 3; i += 1) { const p = await person(`More ${i}`); await meaning(p, THEMES); await consent(p); }
    queued.length = 0;
    expect((await sweepIntroductionPasses(t.db as never, enqueue, { batch: 1 })).queued, "batches loop until everyone is queued").toBe(3);
    await t.sql`UPDATE introduction_consents SET last_pass_at = NULL`;
    expect((await sweepIntroductionPasses(t.db as never, enqueue, { budgetMs: 0 })).queued, "the budget is checked for every person").toBe(0);
  });

  it("the sweep skips anyone with an introduction open or past this week's limit", async () => {
    const { a, b } = await pair();
    expect(await match(a)).toBe("matched");
    await t.sql`UPDATE introduction_consents SET last_pass_at = NULL`;
    const queued: FollowUp[] = [];
    await sweepIntroductionPasses(t.db as never, async (f) => { queued.push(f); });
    expect(queued.map((f) => f.profileId)).not.toContain(a.profileId);
    expect(queued.map((f) => f.profileId)).not.toContain(b.profileId);
  });

  it("claim and job commit together: a real foreign key failure is skipped, any other failure rolls the claim back, is counted, and the sweep goes on", async () => {
    const gone = await person("Gone"); await meaning(gone, THEMES); await consent(gone);
    const flaky = await person("Flaky"); await meaning(flaky, THEMES); await consent(flaky);
    const fine = await person("Fine"); await meaning(fine, THEMES); await consent(fine);
    const errors = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const result = await sweepIntroductionPasses(t.db as never, async (f, tx) => {
      if (f.profileId === gone.profileId) {
        /* The profile goes between the claim and the job, inside the same
           transaction, so the job's write meets the real foreign key. */
        await tx.execute(sql`DELETE FROM profiles WHERE id = ${gone.profileId}::uuid`);
        await tx.execute(sql`INSERT INTO background_jobs (profile_id, type, payload) VALUES (${gone.profileId}::uuid, 'match_introductions', '{}'::jsonb)`);
      }
      if (f.profileId === flaky.profileId) throw Object.assign(new Error("payload rejected"), { cause: { code: "22P02" } });
      await tx.execute(sql`SELECT 1`);
    });
    errors.mockRestore();
    expect(result).toEqual({ queued: 1, skipped: 1, failed: 1 });
    const stamps = await t.sql`SELECT profile_id, last_pass_at FROM introduction_consents`;
    const stamp = (p: Person) => stamps.find((row) => row.profile_id === p.profileId)?.last_pass_at;
    expect(stamp(flaky), "a failed write rolled its claim back").toBeNull();
    expect(stamp(fine)).not.toBeNull();
    expect(stamp(gone), "the deletion rolled back with it; the person stays due").toBeNull();
    /* A second sweep pages past nobody new: the flaky person is tried again once, and fails once. */
    const again = await sweepIntroductionPasses(t.db as never, async (f) => {
      if (f.profileId === flaky.profileId) throw Object.assign(new Error("payload rejected"), { cause: { code: "22P02" } });
    }, { batch: 1 });
    expect(again.failed, "a failing head row never stalls the pages").toBe(1);
  });

  it("an unreachable database stops the sweep and propagates; a failing person never holds back the rest", async () => {
    const people = [];
    for (let i = 0; i < 4; i += 1) { const p = await person(`P${i}`); await meaning(p, THEMES); await consent(p); people.push(p); }
    const first = (await t.sql`SELECT profile_id FROM introduction_consents ORDER BY profile_id LIMIT 1`)[0]!.profile_id as string;
    const errors = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const queued: string[] = [];
    const result = await sweepIntroductionPasses(t.db as never, async (f) => {
      if (f.profileId === first) throw Object.assign(new Error("bad"), { code: "XX000" });
      queued.push(f.profileId);
    }, { batch: 1 });
    expect(result).toEqual({ queued: 3, skipped: 0, failed: 1 });
    expect(JSON.stringify(errors.mock.calls)).toContain(first);
    errors.mockRestore();
    await t.sql`UPDATE introduction_consents SET last_pass_at = NULL`;
    await expect(sweepIntroductionPasses(t.db as never, async () => { throw Object.assign(new Error("reset"), { code: "ECONNRESET" }); })).rejects.toThrow("reset");
    await expect(sweepIntroductionPasses(t.db as never, async () => { throw Object.assign(new Error("admin shutdown"), { code: "57P01" }); }))
      .rejects.toThrow("admin shutdown");
    await expect(sweepIntroductionPasses(t.db as never, async () => { throw Object.assign(new Error("gone"), { cause: { code: "08006" } }); }))
      .rejects.toThrow("gone");
    /* A statement timeout and an error with no code at all are that person's. */
    const quiet = vi.spyOn(console, "error").mockImplementation(() => undefined);
    expect((await sweepIntroductionPasses(t.db as never, async (f) => {
      if (f.profileId === first) throw Object.assign(new Error("canceling statement"), { code: "57014" });
      throw new Error("no code");
    })).failed, "every due person failed on their own").toBe(people.length);
    quiet.mockRestore();
  });

  it("records last_pass_at only for a pass that evaluated matching, inside the job's ownership check", async () => {
    const lone = await person("Lone"); await meaning(lone, THEMES); await consent(lone);
    const passed = async () => (await t.sql`SELECT last_pass_at FROM introduction_consents WHERE profile_id = ${lone.profileId}`)[0]!.last_pass_at;
    const thin = await person("Thin"); await meaning(thin, THEMES.slice(0, 1)); await consent(thin);
    expect(await match(thin)).toBe("not_ready");
    expect((await t.sql`SELECT last_pass_at FROM introduction_consents WHERE profile_id = ${thin.profileId}`)[0]!.last_pass_at).toBeNull();
    await expect(match(lone, { beforeCommit: async () => { throw new Error("superseded"); } })).rejects.toThrow("superseded");
    expect(await passed(), "a stale job records nothing").toBeNull();
    expect(await match(lone)).toBe("none");
    expect(await passed()).not.toBeNull();
    await t.sql`UPDATE introduction_consents SET last_pass_at = now() - interval '3 hours' WHERE profile_id = ${lone.profileId}`;
    const claimed = await passed();
    expect(await match(lone)).toBe("none");
    expect(new Date(await passed()).getTime(), "the latest evaluation is recorded").toBeGreaterThan(new Date(claimed).getTime());
    await t.sql`UPDATE introduction_consents SET last_pass_at = now() + interval '1 minute' WHERE profile_id = ${lone.profileId}`;
    const later = await passed();
    expect(await match(lone)).toBe("none");
    expect(await passed(), "a later claim is never moved earlier").toEqual(later);
  });

  it("no trigger on saves, signals, vectors or enrolment takes part in introductions", async () => {
    const triggers = await t.sql`SELECT c.relname AS tbl, tg.tgname AS name FROM pg_trigger tg JOIN pg_class c ON c.oid = tg.tgrelid
      WHERE NOT tg.tgisinternal AND c.relnamespace = current_schema()::regnamespace
        AND c.relname IN ('signals', 'signal_embeddings', 'profile_embedding_indexes', 'inspirations', 'principles')
        AND tg.tgname ILIKE '%introduction%'`;
    expect(triggers).toEqual([]);
  });

  it("the space, policy, minimum, prefix and size live in one place, equal to the code's", async () => {
    const [row] = await t.sql`SELECT introduction_space() AS space, introduction_policy() AS policy, introduction_min_signals() AS min,
      introduction_document_prefix() AS prefix, introduction_dimensions() AS dims`;
    expect(row).toEqual({ space: EMBEDDING_2_SPACE.id, policy: EMBEDDING_2_CANDIDATE_POLICY, min: MIN_SIGNALS,
      prefix: EMBEDDING_2_SPACE.documentPrefix, dims: EMBEDDING_2_SPACE.dimensions });
    const [volatility] = await t.sql`SELECT provolatile AS v FROM pg_proc WHERE proname = 'introduction_vector_counts' AND pronamespace = current_schema()::regnamespace`;
    expect(volatility!.v, "STABLE").toBe("s");
  });

});

describe("the structural name guard on the production path", () => {
  for (const [name, theme] of [["김자연", "seasons"], ["김하루", "freedom"]] as const) {
    it(`never names ${theme} for ${name}: the pair is light only`, async () => {
      const a = await person(name), b = await person("Jun Park");
      await meaning(a, [theme, theme, theme]); await meaning(b, [theme, theme, theme]);
      await consent(a); await consent(b); await crowd(2, [theme, theme, theme, "food"]);
      expect(await match(a)).toBe("matched");
      expect((await rowFor(a))!.theme_key).toBeNull();
      expect(logs.at(-1)).toMatchObject({ result: "matched", theme: false, guarded: 1 });
    });
  }
});

describe("locks", () => {
  it("three people turning off at once, each closing two rows the others hold, never deadlock", async () => {
    for (let round = 0; round < 3; round += 1) {
      await t.truncateAll();
      const people = [await person("One"), await person("Two"), await person("Three")];
      for (const p of people) await consent(p);
      const ids = people.map((p) => p.profileId);
      for (const [x, y] of [[0, 1], [1, 2], [2, 0]] as const) {
        const [lo, hi] = [ids[x]!, ids[y]!].sort();
        await t.sql`INSERT INTO introductions(profile_a_id, profile_b_id, theme_key) VALUES (${lo}, ${hi}, 'music')`;
      }
      const offs = await Promise.allSettled(people.map((p) => routed(p).post("/consent", { enabled: false })));
      expect(offs.map((o) => o.status === "fulfilled" ? o.value.status : String(o.reason))).toEqual([200, 200, 200]);
      const rows = await t.sql`SELECT declined_a_at, declined_b_at, theme_key FROM introductions`;
      expect(rows.every((row) => row.declined_a_at && row.declined_b_at && row.theme_key === null)).toBe(true);
    }
  });
});

describe("theme vectors", () => {
  it("are embedded once, kept with their model, reused, and one failing theme never fails the pass", async () => {
    const { a } = await pair();
    fakeEmbedder.embed.mockImplementation(async (input: string) => {
      if (input === INTRODUCTION_THEMES.find((theme) => theme.key === "music")!.en) throw new Error("embedding unavailable");
      return themeVector(INTRODUCTION_THEMES.find((theme) => theme.en === input)!.key);
    });
    expect(await match(a)).toBe("matched");
    expect(logs).toContainEqual({ event: "themes", failed: 1 });
    const stored = await t.sql`SELECT theme_key, model FROM introduction_theme_vectors`;
    expect(stored).toHaveLength(INTRODUCTION_THEMES.length - 1);
    expect(new Set(stored.map((row) => row.model))).toEqual(new Set([EMBEDDING_2_SPACE.id]));
    fakeEmbedder.embed.mockClear();
    await t.sql`DELETE FROM introductions`;
    await match(a);
    expect(fakeEmbedder.embed.mock.calls.map(([input]) => input), "only the missing theme is asked for again")
      .toEqual([INTRODUCTION_THEMES.find((theme) => theme.key === "music")!.en]);
  });
});

describe("the shared line: WAKA's theme, k-anonymous, leak checked", () => {
  it("names a theme both hold and at least K people hold, in WAKA's own words", async () => {
    const { a } = await pair();
    expect(await match(a)).toBe("matched");
    expect((await rowFor(a))!.theme_key).toBe("daily-rituals");
    expect(fakeEmbedder.embed.mock.calls.map(([input]) => input).every((input) => INTRODUCTION_THEMES.some((theme) => theme.en === input)),
      "only WAKA's theme phrases are ever embedded").toBe(true);
  });

  it("says nothing (light only) when fewer than K people hold any shared theme", async () => {
    const { a } = await pair();
    expect(await match(a, { k: 20 })).toBe("matched");
    expect((await rowFor(a))!.theme_key).toBeNull();
    expect(logs.at(-1)).toMatchObject({ result: "matched", theme: false, line: false });
  });

  it("refuses the line when it shares a phrase with either person's saves, or their past signal statements", async () => {
    const a = await person("A"), b = await person("B");
    await meaning(a, THEMES, ["I keep small daily rituals before work."]); await meaning(b, THEMES);
    await consent(a); await consent(b); await crowd(2);
    expect(await match(a)).toBe("matched");
    expect((await rowFor(a))!.theme_key).toBeNull();
    expect(logs.at(-1)).toMatchObject({ refused: "ngram", line: false });
  });

  it("reads attachment addresses, categories, past statements, chat openings and corrections too", async () => {
    for (const plant of [
      (p: Person) => t.sql`UPDATE inspirations SET category = 'small daily rituals' WHERE id = (SELECT id FROM inspirations WHERE profile_id = ${p.profileId} LIMIT 1)`,
      (p: Person) => t.sql`INSERT INTO feedback(profile_id, target_type, target_id, value, correction_text)
        SELECT ${p.profileId}, target_type, ${randomUUID()}, value, 'more like small daily rituals' FROM (SELECT enum_range(NULL::feedback_target_type) AS tt, enum_range(NULL::feedback_value) AS vv) e,
        LATERAL (SELECT e.tt[1] AS target_type, e.vv[1] AS value) x`,
      (p: Person) => t.sql`INSERT INTO signal_statements(profile_id, signal_id, statement, reason)
        SELECT ${p.profileId}, id, 'Keeps small daily rituals', (enum_range(NULL::statement_reason))[1] FROM signals WHERE profile_id = ${p.profileId} LIMIT 1`,
    ]) {
      await t.truncateAll(); logs.length = 0;
      const { a } = await pair();
      try { await plant(a); } catch (error) { throw new Error(`fixture: ${String(error)}`); }
      expect(await match(a)).toBe("matched");
      expect((await rowFor(a))!.theme_key).toBeNull();
      expect(logs.at(-1)).toMatchObject({ refused: "ngram" });
    }
  });

  it("refuses a written line that carries a name, a place, a rare word or a number from the material", async () => {
    for (const [leak, reason] of [["You're both drawn to okja.", "name"], ["You're both drawn to mangwon.", "name"],
      ["You're both drawn to barley.", "rare"], ["You're both drawn to 3 things.", "number"]] as const) {
      await t.truncateAll(); logs.length = 0;
      const { a } = await pair();
      expect(await match(a, { writeLine: () => leak })).toBe("matched");
      expect((await rowFor(a))!.theme_key, leak).toBeNull();
      expect(logs.at(-1)).toMatchObject({ refused: reason });
    }
  });

  it("each side reads the line in their own language; A's language never depends on B's", async () => {
    const a = await person("가", { locale: "ko-KR" }), b = await person("B", { locale: "en-US" });
    await meaning(a, THEMES); await meaning(b, THEMES); await consent(a); await consent(b); await crowd(2);
    expect(await match(a)).toBe("matched");
    const ra = routed(a), rb = routed(b);
    const ha = (await ra.state()).introduction!.id as string, hb = (await rb.state()).introduction!.id as string;
    await ra.post(`/${ha}/hello`); await rb.post(`/${hb}/hello`);
    const ko = writeIntroductionLine("daily-rituals", "ko"), en = writeIntroductionLine("daily-rituals", "en");
    expect((await ra.get(`/${ha}/preview`)).json).toEqual({ line: ko });
    expect((await rb.get(`/${hb}/preview`)).json).toEqual({ line: en });
    await t.sql`UPDATE profiles SET preferred_locale = 'ko-KR' WHERE id = ${b.profileId}`;
    expect((await ra.get(`/${ha}/preview`)).json, "B's language changed nothing for A").toEqual({ line: ko });
    expect((await ra.post(`/${ha}/answer`, { answer: "yes", line: en })).status, "A approves A's own rendering only").toBe(409);
    await ra.post(`/${ha}/answer`, { answer: "yes", line: ko });
    await rb.post(`/${hb}/answer`, { answer: "yes", line: ko });
    expect((await ra.state()).introduction).toEqual({ id: ha, stage: "shared", line: ko });
    expect((await t.sql`SELECT theme_key FROM introductions`)[0]!.theme_key, "only the theme is stored").toBe("daily-rituals");
  });

  it("a line is never rewritten once stored", async () => {
    const { a } = await pair();
    await match(a);
    await expect(t.sql`UPDATE introductions SET theme_key = 'music'`).rejects.toThrow(/never rewritten/);
  });

  it("logs ids, counts and rule names only: never a line, a theme or anyone's words", async () => {
    const { a } = await pair();
    const info = vi.spyOn(console, "info").mockImplementation(() => undefined);
    await matchIntroductionsForProfile(t.db as never, a.profileId, { available: true, k: 3, themeEmbedder: fakeEmbedder });
    const written = info.mock.calls.flat().join(" ");
    info.mockRestore();
    expect(written).toContain(a.profileId);
    for (const forbidden of [EXPECTED_LINE, "daily", SECRET_A, SECRET_B, "Yunji", "Jun", "barley"]) expect(written).not.toContain(forbidden);
  });
});

describe("nothing one sided: light only until both say hello, the line only once both approve", () => {
  it("a visit has no words; one side's hello reveals nothing, and its preview is refused", async () => {
    const { ra, rb, ha, hb } = await matched();
    expect((await ra.state()).introduction).toEqual({ id: ha, stage: "visit" });
    expect((await ra.get(`/${ha}/preview`)).status, "no preview before hello").toBe(409);
    expect((await ra.post(`/${ha}/hello`)).json).toEqual({ id: ha, stage: "waiting" });
    const tried = [await ra.get(`/${ha}/preview`), await ra.post(`/${ha}/answer`, { answer: "yes", line: EXPECTED_LINE }), await ra.get("/")];
    expect(tried.map((r) => r.status)).toEqual([409, 409, 200]);
    for (const r of tried) for (const word of ["drawn", "rituals", "line\":\""]) expect(r.text).not.toContain(word);
    expect((await rb.state()).introduction, "the other side sees nothing of a hello").toEqual({ id: hb, stage: "visit" });
    expect((await rb.get(`/${ha}/preview`)).status, "another person's handle is a missing row").toBe(404);
  });

  it("once both said hello each previews exactly the line; it appears only when both approved", async () => {
    const { ra, rb, ha, hb } = await matched();
    await ra.post(`/${ha}/hello`);
    expect((await rb.post(`/${hb}/hello`)).json).toEqual({ id: hb, stage: "ready" });
    expect((await ra.state()).introduction).toEqual({ id: ha, stage: "ready" });
    expect((await ra.get(`/${ha}/preview`)).json).toEqual({ line: EXPECTED_LINE });
    expect((await ra.post(`/${ha}/answer`, { answer: "yes", line: "You're both drawn to music." })).status, "approval is of the exact text").toBe(409);
    expect((await ra.post(`/${ha}/answer`, { answer: "yes", line: EXPECTED_LINE })).json).toEqual({ id: ha, stage: "sent" });
    expect((await ra.get("/")).text, "approving alone shows no line").not.toContain("drawn");
    expect((await ra.get(`/${ha}/messages`)).status).toBe(404);
    expect((await rb.post(`/${hb}/answer`, { answer: "yes", line: EXPECTED_LINE })).json).toEqual({ id: hb, stage: "shared", line: EXPECTED_LINE });
    expect((await ra.state()).introduction).toEqual({ id: ha, stage: "shared", line: EXPECTED_LINE });
  });

  it("no response to either person ever carries the other's saves, principles, signals, name or ids", async () => {
    const { b, ra, rb, ha, hb } = await matched();
    const seen: string[] = [];
    const keep = async (r: Promise<{ text: string }>) => { seen.push((await r).text); };
    await keep(ra.get("/")); await keep(ra.post(`/${ha}/hello`));
    await rb.post(`/${hb}/hello`);
    await keep(ra.get(`/${ha}/preview`)); await keep(ra.post(`/${ha}/answer`, { answer: "yes", line: EXPECTED_LINE }));
    await rb.post(`/${hb}/answer`, { answer: "yes", line: EXPECTED_LINE });
    await rb.post(`/${hb}/messages`, { body: "Hello there" });
    await keep(ra.get(`/${ha}/messages`)); await keep(ra.get("/")); await keep(ra.post(`/${ha}/end`, {}));
    const all = seen.join("\n");
    for (const forbidden of [SECRET_B, "Zephyrine", "lighthouse", "Jun Park", b.profileId, b.accountId, hb, "Signal 0", "barley kettle"]) {
      expect(all, forbidden).not.toContain(forbidden);
    }
  });
});

describe("a decline looks exactly like silence", () => {
  /* The other side's view, step by step, for a decline and for silence. */
  async function partnerViews(decline: boolean, at: "visit" | "hello" | "ready" | "sent") {
    await t.truncateAll();
    const { ra, rb, ha, hb } = await matched();
    const views: string[] = [];
    if (at !== "visit") { await ra.post(`/${ha}/hello`); }
    if (at === "ready" || at === "sent") { await rb.post(`/${hb}/hello`); }
    if (at === "sent") await ra.post(`/${ha}/answer`, { answer: "yes", line: EXPECTED_LINE });
    if (decline) expect((await ra.post(`/${ha}/answer`, { answer: "no" })).json).toEqual({ id: ha, stage: "ended", by: "you", off: false, shared: false });
    views.push(await shown(rb, hb));
    if (at === "visit" || at === "hello") { await rb.post(`/${hb}/hello`); views.push(await shown(rb, hb)); }
    if (at === "ready" || at === "sent") {
      views.push((await rb.get(`/${hb}/preview`)).text);
      await rb.post(`/${hb}/answer`, { answer: "yes", line: EXPECTED_LINE }); views.push(await shown(rb, hb));
    }
    await t.sql`UPDATE introductions SET created_at = now() - ${WINDOW_PAST}::interval`;
    views.push(await shown(rb, hb));
    return views;
  }

  /* A long walk through every stage of two people's introduction; under a
     loaded full suite it has needed more than the default 20s. */
  it("before or after a hello, after both said hello, and after approving: the other side cannot tell Not now from silence", { timeout: 60_000 }, async () => {
    for (const at of ["visit", "hello", "ready", "sent"] as const) {
      const silent = await partnerViews(false, at);
      const declined = await partnerViews(true, at);
      if (at === "hello") {
        /* Said hello, then Not now: the other side stays where a person who
           never said hello would leave them. */
        expect(declined, at).toEqual(await partnerViews(false, "visit"));
      } else if (at === "sent") {
        /* Approved, then Not now: the other side stays where a person who
           said hello and never approved would leave them. */
        expect(declined, at).toEqual(await partnerViews(false, "ready"));
      } else {
        expect(declined, at).toEqual(silent);
      }
      expect(declined.at(-1)).toContain("\"introduction\":null");
    }
  });

  it("an erased account before approval is silence too; mid chat it is the same ended as any End, with nothing kept", async () => {
    const one = await matched();
    await one.ra.post(`/${one.ha}/hello`);
    const before = await shown(one.rb, one.hb);
    await t.sql`DELETE FROM profiles WHERE id = ${one.a.profileId}`;
    expect(await shown(one.rb, one.hb)).toBe(before);

    await t.truncateAll();
    const ended = await shared();
    await ended.ra.post(`/${ended.ha}/end`, {});
    const normal = (await ended.rb.state()).introduction;

    await t.truncateAll();
    const erased = await shared();
    await erased.ra.post(`/${erased.ha}/messages`, { body: "hello" });
    await t.sql`DELETE FROM profiles WHERE id = ${erased.a.profileId}`;
    expect((await erased.rb.state()).introduction).toEqual({ ...normal, id: erased.hb });
    const [row] = await t.sql`SELECT * FROM introductions`;
    expect([row!.profile_a_id, row!.profile_b_id]).toContain(null);
    expect(row!.theme_key).toBeNull();
    expect(await t.sql`SELECT 1 FROM introduction_messages`).toHaveLength(0);
  });
});

describe("lapse, the chat and ending", () => {
  it("the theme is erased the moment both sides are closed, not at the lapse", async () => {
    const { a, ra, rb, ha, hb } = await matched();
    await ra.post(`/${ha}/answer`, { answer: "no" });
    expect((await rowFor(a))!.theme_key, "one side closed: kept for the other").toBe("daily-rituals");
    await rb.post(`/${hb}/answer`, { answer: "no" });
    expect((await rowFor(a))!.theme_key).toBeNull();
  });

  it("a lapse ends the row for both and erases the line", async () => {
    const { a, ra } = await matched();
    await t.sql`UPDATE introductions SET created_at = now() - ${WINDOW_PAST}::interval`;
    expect((await ra.state()).introduction).toBeNull();
    expect(await lapseIntroductions(t.db as never)).toBe(1);
    const row = await rowFor(a);
    expect(row!.lapsed_at).not.toBeNull();
    expect(row!.theme_key).toBeNull();
  });

  it("carries messages as mine or theirs, never a profile; bounds length and pace", async () => {
    const { ra, rb, ha, hb } = await shared();
    expect((await ra.post(`/${ha}/messages`, { body: "Hi. That line made me smile." })).status).toBe(201);
    expect((await rb.post(`/${hb}/messages`, { body: "Same." })).status).toBe(201);
    const list = (await ra.get(`/${ha}/messages`)).json!.messages as Array<Record<string, unknown>>;
    expect(list.map((m) => [m.mine, m.body])).toEqual([[true, "Hi. That line made me smile."], [false, "Same."]]);
    expect(Object.keys(list[0]!).sort()).toEqual(["at", "body", "id", "mine"]);
    expect((await ra.post(`/${ha}/messages`, { body: "x".repeat(501) })).status).toBe(400);
    expect((await ra.post(`/${ha}/messages`, { body: "   " })).status).toBe(400);
    for (let i = 1; i < MESSAGES_PER_MINUTE; i += 1) await ra.post(`/${ha}/messages`, { body: `m${i}` });
    expect((await ra.post(`/${ha}/messages`, { body: "one too many" })).status).toBe(429);
  });

  it("the database refuses a message into an introduction not both approved", async () => {
    const { a } = await matched();
    const row = await rowFor(a);
    await expect(t.sql`INSERT INTO introduction_messages(introduction_id,side,body) VALUES (${row!.id},'a','hi')`).rejects.toThrow(/both people approved/);
  });

  it("End and turn off introductions: one press ends it, erases the line and chat, and turns introductions off", async () => {
    const { a, ra, rb, ha, hb } = await shared();
    await ra.post(`/${ha}/messages`, { body: "Tea on the balcony." });
    expect((await ra.post(`/${ha}/end`, { off: true })).json).toEqual({ id: ha, stage: "ended", by: "you", off: true, shared: true });
    expect((await rowFor(a))!.theme_key).toBeNull();
    expect(await t.sql`SELECT 1 FROM introduction_messages`).toHaveLength(0);
    expect((await t.sql`SELECT enabled FROM introduction_consents WHERE profile_id = ${a.profileId}`)[0]!.enabled).toBe(false);
    expect((await rb.state()).introduction).toEqual({ id: hb, stage: "ended", by: "them", off: false, shared: true });
    expect((await rb.post(`/${hb}/messages`, { body: "still there?" })).status).toBe(404);
    expect(await match(a), "off removes the person from matching").toBe("not_consenting");
    expect((await rb.post(`/${hb}/dismiss`)).status).toBe(200);
    expect((await rb.state()).introduction).toBeNull();
  });

  it("turning introductions off in Settings ends whatever is open", async () => {
    const { a, ra, rb, ha, hb } = await shared();
    await ra.post(`/${ha}/messages`, { body: "hello" });
    await ra.post("/consent", { enabled: false });
    expect((await rb.state()).introduction).toEqual({ id: hb, stage: "ended", by: "them", off: false, shared: true });
    expect(await t.sql`SELECT 1 FROM introduction_messages`).toHaveLength(0);
    expect((await rowFor(a))!.theme_key).toBeNull();
  });

  it("stores only the pair, hellos, answers, the line and the chat", async () => {
    await shared();
    const columns = (await t.sql`SELECT column_name FROM information_schema.columns WHERE table_name = 'introductions' AND table_schema = current_schema()`)
      .map((row) => row.column_name as string).sort();
    expect(columns).toEqual(["answer_a", "answer_b", "answered_a_at", "answered_b_at", "both_hello_at", "created_at", "declined_a_at", "declined_b_at",
      "dismissed_a_at", "dismissed_b_at", "ended_at", "ended_by", "handle_a", "handle_b", "hello_a_at", "hello_b_at", "id", "lapsed_at",
      "profile_a_id", "profile_b_id", "theme_key", "updated_at"]);
  });

  it("while off, nothing open is shown", async () => {
    const { a } = await matched();
    await consent(a, false);
    expect((await readIntroductionState(t.db as never, a.profileId, true)).introduction).toBeNull();
  });
});
