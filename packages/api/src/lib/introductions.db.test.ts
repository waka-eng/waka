/** INTRODUCTIONS ON THE FOUNDER'S PRIVACY RULE (2026-11-29).
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): the route's `authMiddleware` (a fixture
 * session, so agent and key-scoped sessions can be stood up directly), the
 * flag (`available`), the enqueue (`requestMatch`, recorded), the theme
 * embedder (a fake: no model key exists in tests) and, in one case, the line
 * writer (a fake that leaks, to prove the leak check refuses it). Consent,
 * matching on vectors, k-anonymity, the leak check against real rows,
 * preview, double opt in, the chat, ending, cascades and the database
 * triggers all run on real disposable SQL. Time is moved by rewriting a
 * row's own timestamps. */
import { randomUUID } from "node:crypto";
import { Hono, type MiddlewareHandler } from "hono";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

import { createTestDatabase, type TestDatabase } from "../../test/helpers/index.js";
import { enableFixtureEmbedding2 } from "../../test/helpers/embedding2.js";
import { createIntroductionRoutes } from "../routes/introductions.js";
import { EMBEDDING_2_SPACE, hashEmbedding2Input } from "./embedding-2-space.js";
import { INTRODUCTION_THEMES, writeIntroductionLine } from "./introduction-themes.js";
import { INTRODUCTION_WINDOW_DAYS, matchIntroductionsForProfile, MESSAGES_PER_MINUTE, readIntroductionState, type FollowUp, type MatchOptions } from "./introductions.js";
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

beforeEach(() => { logs.length = 0; fakeEmbedder.embed.mockClear(); });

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
    const others = [row!.profile_a_id, row!.profile_b_id];
    expect(others.sort()).toEqual([a.profileId, b.profileId].sort());
    expect(others).not.toContain(far.profileId);
    expect(others, "a person who never consented is never read").not.toContain(quiet.profileId);
  });

  it("never matches someone not enrolled in Embedding2", async () => {
    const a = await person("A"), b = await person("B");
    await meaning(a, THEMES); await consent(a);
    await consent(b); /* consenting, but no meaning */
    expect(await match(b)).toBe("not_ready");
    expect(await match(a)).toBe("none");
  });

  it("one at a time, and at most two a week", async () => {
    const { a } = await pair();
    expect(await match(a)).toBe("matched");
    expect(await match(a)).toBe("busy");
    await t.sql`UPDATE introductions SET ended_at = now(), ended_by = 'a'`;
    await crowd(1);
    expect(await match(a)).toBe("matched");
    await t.sql`UPDATE introductions SET ended_at = now(), ended_by = 'a' WHERE ended_at IS NULL`;
    await crowd(1);
    expect(await match(a), "a third this week is refused").toBe("limited");
  });
});

describe("the shared line: WAKA's theme, k-anonymous, leak checked", () => {
  it("names a theme both hold and at least K people hold, in WAKA's own words", async () => {
    const { a } = await pair();
    expect(await match(a)).toBe("matched");
    expect((await rowFor(a))!.line).toBe(EXPECTED_LINE);
    expect(fakeEmbedder.embed.mock.calls.map(([input]) => input).every((input) => INTRODUCTION_THEMES.some((theme) => theme.en === input)),
      "only WAKA's theme phrases are ever embedded").toBe(true);
  });

  it("says nothing (light only) when fewer than K people hold any shared theme", async () => {
    const { a } = await pair();
    expect(await match(a, { k: 20 })).toBe("matched");
    expect((await rowFor(a))!.line).toBeNull();
    expect(logs.at(-1)).toMatchObject({ result: "matched", theme: false, line: false });
  });

  it("refuses the line when it shares three words with either person's saves", async () => {
    const a = await person("A"), b = await person("B");
    await meaning(a, THEMES, ["I keep small daily rituals before work."]); await meaning(b, THEMES);
    await consent(a); await consent(b); await crowd(2);
    expect(await match(a)).toBe("matched");
    expect((await rowFor(a))!.line).toBeNull();
    expect(logs.at(-1)).toMatchObject({ refused: "ngram", line: false });
  });

  it("refuses a written line that carries a name, a place, a rare word or a number from the material", async () => {
    for (const [leak, reason] of [["You both love Okja.", "name"], ["You both think about Mangwon.", "name"],
      ["You're both drawn to barley.", "rare"], ["You're both drawn to 3 things.", "number"]] as const) {
      await t.truncateAll();
      const { a } = await pair();
      expect(await match(a, { writeLine: () => leak })).toBe("matched");
      expect((await rowFor(a))!.line, leak).toBeNull();
      expect(logs.at(-1)).toMatchObject({ refused: reason });
    }
  });

  it("writes Korean only for two Korean readers", async () => {
    const a = await person("가", { locale: "ko-KR" }), b = await person("나", { locale: "ko-KR" });
    await meaning(a, THEMES); await meaning(b, THEMES); await consent(a); await consent(b); await crowd(2);
    expect(await match(a)).toBe("matched");
    expect((await rowFor(a))!.line).toBe(writeIntroductionLine("daily-rituals", "ko"));
  });

  it("a line is never rewritten once stored", async () => {
    const { a } = await pair();
    await match(a);
    await expect(t.sql`UPDATE introductions SET line = 'You both like something else.'`).rejects.toThrow(/never rewritten/);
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

describe("preview, double opt in, and nothing of anyone's raw material", () => {
  it("shows a visit with no words; the preview is exactly the line; nothing more appears on one side's yes alone", async () => {
    const { a, b } = await pair();
    await match(a);
    const ra = routed(a), rb = routed(b);
    const visitA = (await ra.state()).introduction!, visitB = (await rb.state()).introduction!;
    expect(visitA).toEqual({ id: expect.any(String), stage: "visit" });
    expect(visitB.stage).toBe("visit");
    expect(visitA.id).not.toBe(visitB.id);
    expect(JSON.stringify(await ra.state())).not.toContain("drawn");

    const preview = await ra.get(`/${visitA.id}/preview`);
    expect(preview.json).toEqual({ line: EXPECTED_LINE });
    expect((await rb.get(`/${visitA.id}/preview`)).status, "another person's handle is a missing row").toBe(404);

    expect((await ra.post(`/${visitA.id}/answer`, { answer: "yes", line: "You're both drawn to music." })).status, "approval is of the exact text").toBe(409);
    expect((await ra.post(`/${visitA.id}/answer`, { answer: "yes", line: EXPECTED_LINE })).json).toEqual({ id: visitA.id, stage: "sent" });
    expect((await ra.state()).introduction).toEqual({ id: visitA.id, stage: "sent" });
    expect((await rb.state()).introduction, "one yes changes nothing on the other side").toEqual({ id: visitB.id, stage: "visit" });
    expect((await ra.get(`/${visitA.id}/messages`)).status, "no chat on one yes").toBe(404);

    expect((await rb.post(`/${visitB.id}/answer`, { answer: "yes", line: EXPECTED_LINE })).json).toEqual({ id: visitB.id, stage: "shared", line: EXPECTED_LINE });
    expect((await ra.state()).introduction).toEqual({ id: visitA.id, stage: "shared", line: EXPECTED_LINE });
  });

  it("no response to either person ever carries the other's saves, principles, signals, name or ids", async () => {
    const { a, b } = await pair();
    await match(a);
    const ra = routed(a), rb = routed(b);
    const ha = (await ra.state()).introduction!.id as string, hb = (await rb.state()).introduction!.id as string;
    /* Everything A is ever served, across the whole flow. */
    const seen: string[] = [];
    const keep = async (r: Promise<{ text: string }>) => { seen.push((await r).text); };
    await keep(ra.get("/")); await keep(ra.get(`/${ha}/preview`));
    await keep(ra.post(`/${ha}/answer`, { answer: "yes", line: EXPECTED_LINE }));
    await rb.post(`/${hb}/answer`, { answer: "yes", line: EXPECTED_LINE });
    await rb.post(`/${hb}/messages`, { body: "Hello there" });
    await keep(ra.get(`/${ha}/messages`)); await keep(ra.get("/")); await keep(ra.post(`/${ha}/end`, {}));
    const all = seen.join("\n");
    for (const forbidden of [SECRET_B, "Zephyrine", "lighthouse", "Jun Park", b.profileId, b.accountId, hb, "Signal 0", "barley kettle"]) {
      expect(all, forbidden).not.toContain(forbidden);
    }
  });

  it("Not now ends it for both: the other side reads only that it ended, and nothing is kept", async () => {
    const { a, b } = await pair();
    await match(a);
    const ra = routed(a), rb = routed(b);
    const ha = (await ra.state()).introduction!.id as string, hb = (await rb.state()).introduction!.id as string;
    expect((await ra.post(`/${ha}/answer`, { answer: "no" })).json).toEqual({ id: ha, stage: "ended", by: "you", off: false });
    expect((await rb.state()).introduction).toEqual({ id: hb, stage: "ended", by: "them", off: false });
    expect((await rowFor(a))!.line).toBeNull();
    expect((await rb.post(`/${hb}/answer`, { answer: "yes", line: EXPECTED_LINE })).status).toBe(409);
    expect((await rb.post(`/${hb}/dismiss`)).status).toBe(200);
    expect((await rb.state()).introduction).toBeNull();
  });

  it("an open visit lapses quietly after the window", async () => {
    const { a } = await pair();
    await match(a);
    await t.sql`UPDATE introductions SET created_at = now() - ${`${INTRODUCTION_WINDOW_DAYS + 1} days`}::interval`;
    expect((await routed(a).state()).introduction).toBeNull();
  });
});

describe("the anonymous chat and ending it", () => {
  async function shared() {
    const { a, b } = await pair();
    await match(a);
    const ra = routed(a), rb = routed(b);
    const ha = (await ra.state()).introduction!.id as string, hb = (await rb.state()).introduction!.id as string;
    await ra.post(`/${ha}/answer`, { answer: "yes", line: EXPECTED_LINE });
    await rb.post(`/${hb}/answer`, { answer: "yes", line: EXPECTED_LINE });
    return { a, b, ra, rb, ha, hb };
  }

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
    const { a } = await pair();
    await match(a);
    const row = await rowFor(a);
    await expect(t.sql`INSERT INTO introduction_messages(introduction_id,side,body) VALUES (${row!.id},'a','hi')`).rejects.toThrow(/both people said yes/);
  });

  it("End and turn off introductions: one press ends it, erases the line and chat, and turns introductions off", async () => {
    const { a, ra, rb, ha, hb } = await shared();
    await ra.post(`/${ha}/messages`, { body: "Tea on the balcony." });
    expect((await ra.post(`/${ha}/end`, { off: true })).json).toEqual({ id: ha, stage: "ended", by: "you", off: true });
    const row = await rowFor(a);
    expect(row!.line).toBeNull();
    expect(await t.sql`SELECT 1 FROM introduction_messages`).toHaveLength(0);
    expect((await t.sql`SELECT enabled FROM introduction_consents WHERE profile_id = ${a.profileId}`)[0]!.enabled).toBe(false);
    expect((await rb.state()).introduction).toEqual({ id: hb, stage: "ended", by: "them", off: false });
    expect((await rb.post(`/${hb}/messages`, { body: "still there?" })).status).toBe(404);
    expect((await ra.state()).introduction).toEqual({ id: ha, stage: "ended", by: "you", off: true });
    expect(await match(a), "off removes the person from matching").toBe("not_consenting");
  });

  it("turning introductions off in Settings ends whatever is open", async () => {
    const { a, ra, rb, hb } = await shared();
    await ra.post(`/${(await ra.state()).introduction!.id}/messages`, { body: "hello" });
    await ra.post("/consent", { enabled: false });
    expect((await rb.state()).introduction).toEqual({ id: hb, stage: "ended", by: "them", off: false });
    expect(await t.sql`SELECT 1 FROM introduction_messages`).toHaveLength(0);
    expect((await rowFor(a))!.line).toBeNull();
  });

  it("deleting a profile deletes its introductions and their chat", async () => {
    const { a, ra, ha } = await shared();
    await ra.post(`/${ha}/messages`, { body: "hello" });
    await t.sql`DELETE FROM profiles WHERE id = ${a.profileId}`;
    expect(await t.sql`SELECT 1 FROM introductions`).toHaveLength(0);
    expect(await t.sql`SELECT 1 FROM introduction_messages`).toHaveLength(0);
  });

  it("stores only the pair, answers, the line and the chat", async () => {
    await shared();
    const columns = (await t.sql`SELECT column_name FROM information_schema.columns WHERE table_name = 'introductions' AND table_schema = current_schema()`)
      .map((row) => row.column_name as string).sort();
    expect(columns).toEqual(["answer_a", "answer_b", "answered_a_at", "answered_b_at", "created_at", "dismissed_a_at", "dismissed_b_at",
      "ended_at", "ended_by", "ended_off", "handle_a", "handle_b", "id", "line", "line_locale", "profile_a_id", "profile_b_id", "updated_at"]);
  });
});

describe("reading state directly", () => {
  it("while off, nothing open is shown", async () => {
    const { a } = await pair();
    await match(a);
    await consent(a, false);
    expect((await readIntroductionState(t.db as never, a.profileId, true)).introduction).toBeNull();
  });
});
