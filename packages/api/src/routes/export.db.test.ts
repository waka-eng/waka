/**
 * EVERYTHING VISIBLE, AND ONLY YOURS — the export gate, on real Postgres.
 *
 * goal: no-quiet-corners, Phase 3 (register item 6). Two claims, both of
 * which only a real database can prove:
 *
 *   1. **Everything.** A fixture account with rows in every exported table
 *      gets every one of them back — the tenancy read applied to egress is
 *      still EVERY row, not a summary. The per-table id sets are compared
 *      exactly.
 *   2. **Only yours.** A second profile's rows in the same tables appear
 *      zero times in the bundle.
 *
 * Plus the door itself: an agent-bound credential is refused outright —
 * leaving with the archive is the person's act, never delegated — and the
 * export writes its own consultation, because the largest serve there is
 * goes on the record like the smallest.
 */
import { Hono } from "hono";
import postgres from "postgres";
import { afterAll, beforeEach, describe, expect, it } from "vitest";

import { createTestDatabase, type TestDatabase } from "../../test/helpers/index.js";
import type { AuthEnv } from "../lib/middleware.js";
import type { AuthenticatedSession } from "../lib/session.js";
import { createExportRoute } from "./export.js";

let t: TestDatabase;
let seq = 0;

interface Person {
  profileId: string;
  session: AuthenticatedSession;
}

async function seedPerson(name: string, type: "human" | "agent" = "human"): Promise<Person> {
  seq += 1;
  const [account] = await t.sql`
    INSERT INTO accounts (email) VALUES (${`export-${seq}-${name}@example.test`}) RETURNING id`;
  const [profile] = await t.sql`
    INSERT INTO profiles (account_id, type, name)
    VALUES (${account.id}, ${type}, ${name}) RETURNING id`;
  const [sessionRow] = await t.sql`
    INSERT INTO sessions (profile_id, token_hash, expires_at)
    VALUES (${profile.id}, ${String(seq).padStart(64, "9")}, now() + interval '1 day') RETURNING id`;
  return {
    profileId: profile.id as string,
    session: {
      sessionId: sessionRow.id as string,
      account: { id: account.id as string, email: `export-${seq}@example.test` },
      profile: {
        id: profile.id as string,
        accountId: account.id as string,
        type,
        name,
        preferredLocale: "en-US",
      },
    },
  };
}

/** Rows in EVERY exported table for one profile; returns ids per table. */
async function seedStack(profileId: string): Promise<Record<string, string[]>> {
  const ids: Record<string, string[]> = {};
  const one = async (label: string, rows: Array<Record<string, unknown>>) => {
    ids[label] = rows.map((r) => r.id as string);
  };

  const [insp] = await t.sql`
    INSERT INTO inspirations (profile_id, text, kind, source)
    VALUES (${profileId}, ${"a kept thing"}, 'note', 'app') RETURNING id`;
  await one("inspirations", [insp]);
  await one(
    "attachments",
    await t.sql`
      INSERT INTO attachments (profile_id, inspiration_id, type, url)
      VALUES (${profileId}, ${insp.id}, 'link', ${"https://example.test/a"}) RETURNING id`,
  );
  await one(
    "reflections",
    await t.sql`
      INSERT INTO reflections (profile_id, inspiration_id, question, answer)
      VALUES (${profileId}, ${insp.id}, ${"why keep it?"}, ${"because it mattered"}) RETURNING id`,
  );

  const [sig] = await t.sql`
    INSERT INTO signals (profile_id, statement, status, confidence)
    VALUES (${profileId}, ${"You keep choosing depth."}, 'emerging', 0) RETURNING id`;
  await one("signals", [sig]);
  await one(
    "signalEvidence",
    await t.sql`
      INSERT INTO signal_evidence (profile_id, owner_profile_id, signal_id, inspiration_id)
      VALUES (${profileId}, ${profileId}, ${sig.id}, ${insp.id}) RETURNING id`,
  );
  await one(
    "signalStatements",
    await t.sql`
      INSERT INTO signal_statements (profile_id, signal_id, statement, reason)
      VALUES (${profileId}, ${sig.id}, ${"You keep choosing depth."}, 'derived') RETURNING id`,
  );
  const [group] = await t.sql`
    INSERT INTO groups (name, join_code, created_by_profile_id)
    VALUES (${"a room"}, ${`code-${profileId.slice(0, 8)}`}, ${profileId}) RETURNING id`;
  await one(
    "signalShares",
    await t.sql`
      INSERT INTO signal_shares (profile_id, signal_id, group_id)
      VALUES (${profileId}, ${sig.id}, ${group.id}) RETURNING id`,
  );

  const [tom] = await t.sql`
    INSERT INTO top_of_minds (profile_id, status, reason)
    VALUES (${profileId}, 'live', 'initial') RETURNING id`;
  await one("topOfMinds", [tom]);
  const [entry] = await t.sql`
    INSERT INTO top_of_mind_entries (top_of_mind_id, type, body, sort_order)
    VALUES (${tom.id}, 'hypothesis', ${"You build rooms you can trust."}, 0) RETURNING id`;
  await one("topOfMindEntries", [entry]);
  await one(
    "topOfMindEntrySignals",
    await t.sql`
      INSERT INTO top_of_mind_entry_signals (entry_id, signal_id, owner_profile_id)
      VALUES (${entry.id}, ${sig.id}, ${profileId}) RETURNING id`,
  );

  await one(
    "homeLineChoices",
    await t.sql`
      INSERT INTO home_line_choices (profile_id, top_of_mind_id, entry_id, candidates, shadow_pick, rule, reactions_read)
      VALUES (${profileId}, ${tom.id}, ${entry.id}, '[{"type":"hypothesis","move":"thought","ground":"one","score":24}]'::jsonb, 0, 'landing-1', 0) RETURNING id`,
  );

  await one(
    "lineReactions",
    await t.sql`
      INSERT INTO line_reactions (profile_id, top_of_mind_id, entry_id, body_revision, kind)
      VALUES (${profileId}, ${tom.id}, ${entry.id}, 1, 'moved') RETURNING id`,
  );

  const [principle] = await t.sql`
    INSERT INTO principles (profile_id, statement, type, state, origin, rank, chosen_over, unless_when)
    VALUES (${profileId}, ${"Depth over breadth."}, 'maxim', 'held', 'minted', 1, 'breadth', 'a deadline') RETURNING id`;
  await one("principles", [principle]);
  await one(
    "principleSignals",
    await t.sql`
      INSERT INTO principle_signals (profile_id, principle_id, signal_id)
      VALUES (${profileId}, ${principle.id}, ${sig.id}) RETURNING id`,
  );
  await one(
    "principleStatements",
    await t.sql`
      INSERT INTO principle_statements (profile_id, principle_id, statement, reason)
      VALUES (${profileId}, ${principle.id}, ${"Depth over breadth."}, 'minted') RETURNING id`,
  );

  await one(
    "consultations",
    await t.sql`
      INSERT INTO consultations (profile_id, surface) VALUES (${profileId}, 'signals') RETURNING id`,
  );
  await one(
    "suppressions",
    await t.sql`
      INSERT INTO suppressions
        (profile_id, anchor_signal_id, anchor_statement, candidate_statement, similarity)
      VALUES (${profileId}, ${sig.id}, ${"You keep choosing depth."},
              ${"Depth is your habit."}, ${0.9}) RETURNING id`,
  );
  await one(
    "feedback",
    await t.sql`
      INSERT INTO feedback (profile_id, target_type, target_id, value)
      VALUES (${profileId}, 'signal', ${sig.id}, 'true') RETURNING id`,
  );
  const [otherSide] = await t.sql`
    INSERT INTO signals (profile_id, statement, status, confidence)
    VALUES (${profileId}, ${"You avoid depth."}, 'emerging', 0) RETURNING id`;
  ids.signals!.push(otherSide.id as string);
  await one(
    "signalContradictions",
    await t.sql`
      INSERT INTO signal_contradictions (profile_id, a_signal_id, b_signal_id)
      VALUES (${profileId}, LEAST(${sig.id}::uuid, ${otherSide.id}::uuid),
              GREATEST(${sig.id}::uuid, ${otherSide.id}::uuid)) RETURNING id`,
  );
  const [decision] = await t.sql`
    INSERT INTO inspirations (profile_id, text, kind, source)
    VALUES (${profileId}, ${"chose the smaller scope"}, 'decision', 'agent') RETURNING id`;
  ids.inspirations!.push(decision.id as string);
  await one(
    "decisionPrincipleCitations",
    await t.sql`
      INSERT INTO decision_principle_citations (profile_id, inspiration_id, principle_id)
      VALUES (${profileId}, ${decision.id}, ${principle.id}) RETURNING id`,
  );

  return ids;
}

function appFor(person: Person): Hono<AuthEnv> {
  const app = new Hono<AuthEnv>();
  const authAs = async (
    c: { set: (k: "session", v: AuthenticatedSession) => void },
    next: () => Promise<void>,
  ) => {
    c.set("session", person.session);
    await next();
  };
  app.route(
    "/api/export",
    createExportRoute({
      getDatabase: () => t.db as never,
      authMiddleware: authAs as never,
    }),
  );
  return app;
}

afterAll(async () => {
  await t?.cleanup();
});

describe("the export: everything visible, and only yours", () => {
  beforeEach(async () => {
    t ??= await createTestDatabase();
    await t.truncateAll();
  });

  it("bundles every row of every layer for the profile, and zero rows of any other", async () => {
    const owner = await seedPerson("Owner");
    const other = await seedPerson("Someone-Else");
    const ownRows = await seedStack(owner.profileId);
    const otherRows = await seedStack(other.profileId);

    const res = await appFor(owner).request("/api/export");
    expect(res.status).toBe(200);
    const { export: bundle } = (await res.json()) as {
      export: Record<string, Array<{ id: string }> | { id: string } | null>;
    };

    expect((bundle.profile as { id: string }).id).toBe(owner.profileId);
    /* The person's own export carries what their principle was chosen over. */
    expect((bundle.principles as Array<Record<string, unknown>>)[0]).toMatchObject({ chosenOver: 'breadth', unlessWhen: 'a deadline', chosenOverByOwner: false });

    for (const [table, expectedIds] of Object.entries(ownRows)) {
      const served = (bundle[table] as Array<{ id: string }>).map((row) => row.id).sort();
      expect(served, `${table}: every row of the profile, exactly`).toEqual(
        [...expectedIds].sort(),
      );
    }
    for (const [table, foreignIds] of Object.entries(otherRows)) {
      const served = new Set(
        (bundle[table] as Array<{ id: string }>).map((row) => row.id),
      );
      for (const id of foreignIds) {
        expect(served.has(id), `${table}: a row of another profile crossed the egress`).toBe(
          false,
        );
      }
    }
  });

  it("is deterministic — the same stack serves the same bytes twice", async () => {
    const owner = await seedPerson("Owner");
    await seedStack(owner.profileId);

    const first = await appFor(owner).request("/api/export");
    const second = await appFor(owner).request("/api/export");
    /* the export's own consultation rows accrue between calls — the record
       working — so the comparison excludes the consultation list, whose
       content is pinned in the case below */
    const strip = (body: { export: Record<string, unknown> }) => {
      const { consultations: _, ...rest } = body.export;
      return JSON.stringify(rest);
    };
    expect(strip((await first.json()) as never)).toBe(strip((await second.json()) as never));
  });

  it("refuses an agent-bound credential — leaving with the archive is the person's act", async () => {
    const agent = await seedPerson("Courier", "agent");
    const res = await appFor(agent).request("/api/export");
    expect(res.status).toBe(403);
    const [{ n }] = await t.sql`
      SELECT count(*)::int AS n FROM consultations WHERE profile_id = ${agent.profileId}`;
    expect(n, "a refused door writes no serve record").toBe(0);
  });

  it("returns an ordered complete archive across pages within the size bound", async () => {
    const owner = await seedPerson("Owner");
    const other = await seedPerson("Other");
    await t.sql`INSERT INTO inspirations (profile_id, text, kind, source, created_at)
      SELECT ${owner.profileId}, 'inspiration ' || n, 'note', 'app',
             now() + n * interval '1 second' FROM generate_series(1, 140) n`;
    await t.sql`INSERT INTO inspirations (profile_id, text, kind, source)
      VALUES (${other.profileId}, 'foreign inspiration', 'note', 'app')`;
    const res = await appFor(owner).request("/api/export");
    expect(res.status).toBe(200);
    const body = await res.json() as { export: { inspirations: Array<{ text: string }> } };
    expect(body.export.inspirations.map(row => row.text))
      .toEqual(Array.from({ length: 140 }, (_, index) => "inspiration " + (index + 1)));
  });

  it("refuses excess bytes without returning a partial archive or recording a serve", async () => {
    const owner = await seedPerson("Owner");
    await t.sql`INSERT INTO inspirations (profile_id, text, kind, source)
      SELECT ${owner.profileId}, repeat('note ', 6800), 'note', 'app'
      FROM generate_series(1, 64)`;
    const res = await appFor(owner).request("/api/export");
    expect(res.status).toBe(413);
    expect(await res.json()).toEqual({ error: "This profile is too large to download here", code: "export_too_large" });
    const [{ n }] = await t.sql`SELECT count(*)::int AS n FROM consultations WHERE profile_id = ${owner.profileId}`;
    expect(n).toBe(0);
  });

  it("puts its own serve on the record", async () => {
    const owner = await seedPerson("Owner");
    await appFor(owner).request("/api/export");
    const rows = await t.sql`
      SELECT surface, session_id FROM consultations WHERE profile_id = ${owner.profileId}`;
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ surface: "export", session_id: owner.session.sessionId });
  });

  /** What two people have between them, and what one has alone beside it: a row of `who` in every section that was missing (2026-12-29). */
  async function seedBetween(who: Person, other: Person, words: string, ground: { cohort: string; meeting: string; introduction: string; side: "a" | "b" }) {
    const [save] = await t.sql`INSERT INTO inspirations (profile_id, text) VALUES (${who.profileId}, ${`${words} saved`}) RETURNING id`;
    const [second] = await t.sql`INSERT INTO inspirations (profile_id, text) VALUES (${who.profileId}, ${`${words} saved too`}) RETURNING id`;
    const id = save!.id as string;
    await t.sql`INSERT INTO save_reactions (profile_id, inspiration_id, line, question, options, why, answered_at) VALUES (${who.profileId}, ${id}, ${`${words} line`}, ${`${words} asked`}, ${[words, `${words} too`]}, ${`${words} mattered`}, now())`;
    await t.sql`INSERT INTO save_moments (profile_id, inspiration_id, outcome) VALUES (${who.profileId}, ${id}, 'none')`;
    await t.sql`INSERT INTO save_twins (profile_id, inspiration_id, twin_id, why_similarity, topic_similarity, why_rank, topic_rank, candidates) VALUES (${who.profileId}, ${id}, ${second!.id}, 0.5, 0.5, 0.5, 0.5, 1)`;
    await t.sql`INSERT INTO hunches (profile_id, body, inspiration_ids) VALUES (${who.profileId}, ${`${words} thought`}, ${[id]})`;
    await t.sql`INSERT INTO chat_openings (profile_id, subject_hash, line, asks, inspiration_id) VALUES (${who.profileId}, ${`h-${id}`}, ${`${words} opening`}, '["next?"]'::jsonb, ${id})`;
    await t.sql`INSERT INTO mcp_reads (profile_id, key_kind, key_id, tool, detail) VALUES (${who.profileId}, 'keeper', gen_random_uuid(), 'recall', ${`${words} looked for`})`;
    await t.sql`INSERT INTO week_readings (group_id, profile_id, body, inspiration_ids, saves_read) VALUES (${ground.cohort}, ${who.profileId}, ${`${words} week`}, ${[id]}, 2)`;
    await t.sql`INSERT INTO tonight_lines (group_id, profile_id, evening, body, inspiration_ids, trace) VALUES (${ground.cohort}, ${who.profileId}, '2027-01-20', ${`${words} evening`}, ${[id]}, '{}')`;
    await t.sql`INSERT INTO brought_back (group_id, profile_id, inspiration_id, kind, answer, answered_at) VALUES (${ground.cohort}, ${who.profileId}, ${id}, 'stayed', 'gone_quiet', now())`;
    await t.sql`INSERT INTO cohort_meeting_answers (meeting_id, group_id, profile_id, answer) VALUES (${ground.meeting}, ${ground.cohort}, ${who.profileId}, ${ground.side === "a" ? "keep_talking" : "not_now"})`;
    await t.sql`INSERT INTO pod_opt_ins (group_id, profile_id, city) VALUES (${ground.cohort}, ${who.profileId}, ${`${words} city`})`;
    const [pod] = await t.sql`INSERT INTO groups (name, kind, join_code, parent_group_id) VALUES (${`a line about ${other.session.profile.name}`}, 'pod', ${`pod-${id}`}, ${ground.cohort}) RETURNING id`;
    await t.sql`INSERT INTO group_members (group_id, profile_id, role) VALUES (${pod!.id}, ${who.profileId}, 'member')`;
    await t.sql`INSERT INTO pod_meetings (group_id, profile_id, how) VALUES (${pod!.id}, ${who.profileId}, 'online')`;
    await t.sql`INSERT INTO introduction_consents (profile_id, enabled) VALUES (${who.profileId}, true)`;
    await t.sql`INSERT INTO introduction_messages (introduction_id, side, body) VALUES (${ground.introduction}, ${ground.side}, ${`${words} hello`})`;
    await t.sql`INSERT INTO group_top_of_mind_proposals (group_id, proposed_by_profile_id, kind, body) VALUES (${ground.cohort}, ${who.profileId}, 'add_entry', ${`${words} proposal`})`;
    await t.sql`INSERT INTO group_top_of_mind_affirmations (proposal_id, profile_id) SELECT id, ${who.profileId} FROM group_top_of_mind_proposals WHERE proposed_by_profile_id = ${who.profileId}`;
  }
  async function twoPeople() {
    const people = [await seedPerson("Quince"), await seedPerson("Marigold")].sort((a, b) => (a.profileId < b.profileId ? -1 : 1)) as [Person, Person];
    const [a, b] = people;
    const [cohort] = await t.sql`INSERT INTO groups (name, kind, join_code) VALUES ('Winter week', 'cohort', 'WINTER27') RETURNING id`;
    for (const one of people) await t.sql`INSERT INTO group_members (group_id, profile_id, role) VALUES (${cohort!.id}, ${one.profileId}, 'member')`;
    const [meeting] = await t.sql`INSERT INTO cohort_meetings (group_id, first_profile_id, second_profile_id) VALUES (${cohort!.id}, ${a.profileId}, ${b.profileId}) RETURNING id`;
    const [introduction] = await t.sql`INSERT INTO introductions (profile_a_id, profile_b_id, theme_key, hello_a_at, hello_b_at, both_hello_at, answer_a, answer_b, answered_a_at, answered_b_at)
      VALUES (${a.profileId}, ${b.profileId}, 'making-by-hand', '2026-12-01', '2026-12-02', '2026-12-02', 'yes', 'yes', '2026-12-03', '2026-12-04') RETURNING id`;
    const ground = { cohort: cohort!.id as string, meeting: meeting!.id as string, introduction: introduction!.id as string };
    await seedBetween(a, b, "applewood", { ...ground, side: "a" });
    await seedBetween(b, a, "thistledown", { ...ground, side: "b" });
    return { a, b, ground };
  }

  it("holds what was missing, and between two people only their own side of it", async () => {
    const { a, b, ground } = await twoPeople();
    for (const [who, other, own, theirs] of [[a, b, "applewood", "thistledown"], [b, a, "thistledown", "applewood"]] as const) {
      const text = await (await appFor(who).request("/api/export")).text();
      const { export: file } = JSON.parse(text) as { export: Record<string, Array<Record<string, unknown>>> };
      for (const name of ["saveReactions", "saveMoments", "saveTwins", "hunches", "chatOpenings", "mcpReads", "weekReadings", "tonightLines", "broughtBack", "cohortMeetings", "cohortMeetingAnswers", "podOptIns", "podMeetings",
        "introductionConsents", "introductions", "introductionMessages", "groupTopOfMindProposals", "groupTopOfMindAnswers"]) expect(file[name], name).toHaveLength(1);
      expect(file.groupMemberships!.map((row) => [row.kind, row.name]).sort()).toEqual([["cohort", "Winter week"], ["pod", null]]);
      expect(file.saveReactions![0]).toMatchObject({ line: `${own} line`, question: `${own} asked`, options: [own, `${own} too`] });
      /* nothing of the other: not a word, a name, an address, an id, an answer or when they gave it */
      for (const theirThing of [theirs, other.session.profile.name, "Marigold", "Quince", other.profileId, ground.meeting, ground.introduction].filter((word) => word !== who.session.profile.name)) expect(text, theirThing).not.toContain(theirThing);
      expect(file.cohortMeetingAnswers).toEqual([{ groupId: ground.cohort, answer: who === a ? "keep_talking" : "not_now", answeredAt: expect.any(String) }]);
      expect(Object.keys(file.cohortMeetings![0]!).sort()).toEqual(["groupId", "suggestedAt"]);
      const day = who === a ? ["2026-12-01", "2026-12-03"] : ["2026-12-02", "2026-12-04"];
      expect([file.introductions![0]!.saidHelloAt, file.introductions![0]!.approvedAt].map((at) => String(at).slice(0, 10))).toEqual(day);
      expect(file.introductionMessages!.map((row) => row.body)).toEqual([`${own} hello`]);
      expect(text).not.toMatch(/passwordHash|tokenHash|joinCode/);
    }
  });

  it("an introduction the other turned down is written as the silence it is shown as", async () => {
    const { a, b } = await twoPeople();
    await t.sql`UPDATE introductions SET both_hello_at = NULL, hello_b_at = NULL, answer_a = NULL, answer_b = NULL, answered_a_at = NULL, answered_b_at = NULL`;
    const read = async () => { const body = (await (await appFor(a).request("/api/export")).json()) as { export: Record<string, unknown> }; return JSON.stringify([body.export.introductions, body.export.introductionMessages]); };
    const silence = await read();
    expect(silence, "the line is there only once it could be read").toContain('"line":null');
    await t.sql`UPDATE introductions SET declined_b_at = now(), updated_at = now()`;
    expect(await read()).toBe(silence);
    void b;
  });

  it("every table of the database is one the schema names, so none can be missed by the list", async () => {
    const { getTableName, is } = await import("drizzle-orm"); const { PgTable } = await import("drizzle-orm/pg-core");
    const named = new Set(Object.values(await import("../db/index.js") as Record<string, unknown>).filter((one): one is InstanceType<typeof PgTable> => is(one, PgTable)).map((one) => getTableName(one)));
    const rows = await t.sql`SELECT table_name FROM information_schema.tables WHERE table_schema = current_schema() AND table_type = 'BASE TABLE'`;
    expect(rows.length).toBeGreaterThan(100);
    expect(rows.map((row) => row.table_name as string).filter((name) => !named.has(name) && !/migrations/.test(name))).toEqual([]);
  });

  /* ── NO SIZE IS TOO MUCH (2026-12-29) ─────────────────────────────── */
  const parts = async (who: Person) => {
    const all: Array<{ export: Record<string, unknown[]>; next: string | null }> = [];
    for (let next: string | null = ""; next !== null;) {
      const res: Response = await appFor(who).request(`/api/export?after=${encodeURIComponent(next)}`);
      expect(res.status).toBe(200);
      const text = await res.text();
      expect(Buffer.byteLength(text), "one answer fits what the server may send").toBeLessThan(4 * 1024 * 1024);
      all.push(JSON.parse(text)); next = all.at(-1)!.next;
    }
    return all;
  };

  it("an archive the door refused comes out whole in parts, each row once, and goes on the record once", async () => {
    const owner = await seedPerson("Owner"), other = await seedPerson("Other");
    await seedStack(owner.profileId); await seedStack(other.profileId);
    /* many at the very same moment, and moments a millionth of a second apart: a clock alone would skip or repeat some */
    await t.sql`INSERT INTO inspirations (profile_id, text, created_at) SELECT ${owner.profileId}, 'long ' || n || repeat(' word', 1200), timestamptz '2026-11-01' + (n / 7) * interval '1 microsecond' FROM generate_series(1, 900) n`;
    await t.sql`INSERT INTO inspirations (profile_id, text) SELECT ${other.profileId}, 'another person''s ' || n FROM generate_series(1, 200) n`;
    expect((await appFor(owner).request("/api/export")).status, "never a part that looks like the whole").toBe(413);
    const all = await parts(owner);
    expect(all.length).toBeGreaterThan(2);
    const rows = all.flatMap((part) => part.export.inspirations ?? []) as Array<{ id: string; text: string }>;
    const [{ n }] = await t.sql`SELECT count(*)::int AS n FROM inspirations WHERE profile_id = ${owner.profileId}`;
    expect([rows.length, new Set(rows.map((row) => row.id)).size]).toEqual([n, n]);
    expect(JSON.stringify(all)).not.toContain("another person");
    /* put together, the parts are the bundle */
    const { assembleProfileExport } = await import("../lib/profile-export.js");
    const whole = JSON.parse(JSON.stringify(await assembleProfileExport(t.db as never, owner.profileId, { bytes: 90_000, ms: 8_000 }))) as Record<string, unknown>;
    const together: Record<string, unknown> = {};
    for (const part of all) for (const [name, value] of Object.entries(part.export)) together[name] = Array.isArray(together[name]) ? [...together[name] as unknown[], ...value] : value;
    delete whole.consultations; delete together.consultations;
    expect(together).toEqual(whole);
    expect(await t.sql`SELECT 1 FROM consultations WHERE profile_id = ${owner.profileId} AND surface = 'export'`).toHaveLength(1);
  });

  it("a part begun by hand is on the record too, a place that is not one is refused, and nobody's place opens another's", async () => {
    const owner = await seedPerson("Owner"), other = await seedPerson("Other");
    await seedStack(owner.profileId); await seedStack(other.profileId);
    const place = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url");
    const ask = (after: string) => appFor(owner).request(`/api/export?after=${encodeURIComponent(after)}`);
    for (const bad of ["x", place(["nothing", null]), place(["constructor", null]), place(["inspirations", ["yesterday-ish", "id"]]), place(["inspirations", ["2026-01-01", "id"]]), place(["inspirations", ["1"]]), "y".repeat(3_000)]) {
      const res = await ask(bad);
      expect([res.status, (await res.json() as { code: string }).code], bad.slice(0, 60)).toEqual([400, "export_cursor_invalid"]);
    }
    expect(await t.sql`SELECT 1 FROM consultations WHERE surface = 'export'`).toHaveLength(0);
    const from = await ask(place(["signals", null]));
    expect(from.status).toBe(200);
    const [theirs] = await t.sql`SELECT id FROM signals WHERE profile_id = ${other.profileId}`;
    expect(await from.text()).not.toContain(theirs!.id);
    expect(await t.sql`SELECT 1 FROM consultations WHERE profile_id = ${owner.profileId} AND surface = 'export'`).toHaveLength(1);
  });

  it("one part at a time for one person: the others are told to wait, and another person is not", async () => {
    const owner = await seedPerson("Owner"), other = await seedPerson("Other");
    await seedStack(owner.profileId);
    const url = new URL(process.env.DB_CONNECTION_URL!);
    url.searchParams.set("options", `-c search_path=${t.schemaName}`);
    const elsewhere = postgres(url.toString(), { max: 1, prepare: false, onnotice: () => {} });
    let letGo = () => {}; const held = new Promise<void>((resolve) => { letGo = resolve; });
    let holds = () => {}; const holding = new Promise<void>((resolve) => { holds = resolve; });
    const first = elsewhere.begin(async (sql) => { await sql`SELECT pg_advisory_xact_lock(hashtextextended(${`profile-export:${owner.profileId}`}, 0))`; holds(); await held; });
    await holding;
    const busy = await appFor(owner).request("/api/export?after=");
    const others = await appFor(other).request("/api/export?after=");
    letGo(); await first; await elsewhere.end();
    expect([busy.status, busy.headers.get("retry-after"), (await busy.json() as { code: string }).code]).toEqual([429, "2", "export_busy"]);
    expect(others.status).toBe(200);
    expect((await appFor(owner).request("/api/export?after=")).status).toBe(200);
    /* a part asked for as somebody else is not given: two people never stand in one file */
    expect((await appFor(owner).request(`/api/export?after=&as=${owner.profileId}`)).status).toBe(200);
    const another = await appFor(other).request(`/api/export?after=&as=${owner.profileId}`);
    expect([another.status, (await another.json() as { code: string }).code]).toEqual([409, "another_account"]);
  });
});
