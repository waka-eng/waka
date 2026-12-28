/**
 * THE QUEUE IS FAIR — kind fairness, in the SQL where it lives.
 *
 * goal: no-quiet-corners, Phase 7. Found live on 2026-08-23: two hundred
 * and five bulk derivations starved two enrichment jobs for the account's
 * whole model-budget window — FIFO plus a per-account budget means bulk
 * capture makes enrichment invisible for an hour, indistinguishable from
 * breakage. The claim loop now ranks runnable rows by LAP — position
 * within their own (profile, kind) line — before age, so each of an
 * account's job kinds is served in turn.
 *
 * These cases drive the REAL store (`postgresBackgroundJobStore`) against
 * real Postgres: the ordering, the window function, and the FOR UPDATE
 * restructure it forced are exactly what is under test, and an in-memory
 * model would prove none of them. `getDb()` is pointed at this suite's
 * isolated schema before its first call — vitest gives each file its own
 * worker, so the cached connection is this file's alone.
 *
 * The budget's own suite (`queue-model-budget.test.ts`) is deliberately
 * untouched: fairness decides WHICH of an account's due jobs spends the
 * budget next, never how much budget there is.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { createTestDatabase, type TestDatabase } from "../../test/helpers/index.js";
import { postgresBackgroundJobStore } from "./queue.js";

let t: TestDatabase;
let seq = 0;

const NOW = new Date("2026-08-24T12:00:00Z");
const secondsAgo = (n: number) => new Date(NOW.getTime() - n * 1000).toISOString();

async function seedProfile(account_?: { createdSecondsAgo: number; onboarded: boolean }): Promise<string> {
  seq += 1;
  const [account] = account_
    ? await t.sql`
      INSERT INTO accounts (email, created_at, onboarding_completed_at)
      VALUES (${`fairness-${seq}@example.test`}, ${secondsAgo(account_.createdSecondsAgo)},
              ${account_.onboarded ? secondsAgo(0) : null}) RETURNING id`
    : await t.sql`
      INSERT INTO accounts (email) VALUES (${`fairness-${seq}@example.test`}) RETURNING id`;
  const [p] = await t.sql`
    INSERT INTO profiles (account_id, type, name)
    VALUES (${account.id}, 'human', 'Owner') RETURNING id`;
  return p.id as string;
}

async function seedJob(
  profileId: string,
  type: string,
  createdSecondsAgo: number,
): Promise<string> {
  const [row] = await t.sql`
    INSERT INTO background_jobs (profile_id, type, payload, status, run_after, created_at)
    VALUES (${profileId}, ${type}::background_job_type, '{}'::jsonb, 'pending',
            ${secondsAgo(createdSecondsAgo)}, ${secondsAgo(createdSecondsAgo)})
    RETURNING id`;
  return row.id as string;
}

beforeAll(async () => {
  t = await createTestDatabase();
  // Point the queue's own (cached, per-worker) connection at this suite's
  // schema before anything calls getDb().
  const url = new URL(process.env.DB_CONNECTION_URL!);
  url.searchParams.set("options", `-c search_path=${t.schemaName}`);
  process.env.DB_CONNECTION_URL = url.toString();
});

afterAll(async () => {
  await t?.cleanup();
});

describe("the queue serves each of an account's job kinds in turn", () => {
  beforeEach(async () => {
    await t.truncateAll();
  });

  it("claims the lone enrichment within the first drain pass, a hundred derivations ahead of it", async () => {
    const profileId = await seedProfile();
    // A hundred derivations enqueued first — the bulk-capture burst.
    for (let i = 0; i < 100; i += 1) {
      await seedJob(profileId, "derive_signals", 1000 - i);
    }
    // One enrichment, enqueued last of all.
    const enrichment = await seedJob(profileId, "enrich_attachment", 1);

    const first = await postgresBackgroundJobStore.claimNext(NOW);
    const second = await postgresBackgroundJobStore.claimNext(NOW);
    const claimed = [first, second].map((job) => job?.type);

    expect(
      claimed,
      "the first drain pass must reach the enrichment — lap one of each kind before lap two of any",
    ).toContain("enrich_attachment");
    expect([first?.id, second?.id]).toContain(enrichment);
    // And the burst is not punished either: its own oldest job went first.
    expect(first?.type).toBe("derive_signals");
  });

  it("keeps strict age order within one kind — fairness reorders across kinds only", async () => {
    const profileId = await seedProfile();
    const oldest = await seedJob(profileId, "derive_signals", 300);
    await seedJob(profileId, "derive_signals", 200);
    await seedJob(profileId, "derive_signals", 100);

    const first = await postgresBackgroundJobStore.claimNext(NOW);
    expect(first?.id, "one kind alone is plain FIFO, exactly as before").toBe(oldest);
  });

  it("peeks the same row the claim takes — the budget is asked about the right account", async () => {
    const profileId = await seedProfile();
    await seedJob(profileId, "derive_signals", 500);
    await seedJob(profileId, "enrich_attachment", 1);

    const head = await postgresBackgroundJobStore.headOfQueue(NOW);
    const claimed = await postgresBackgroundJobStore.claimNext(NOW);
    expect(head?.jobId, "peek and claim must choose the same row").toBe(claimed?.id);
  });
});

/* JOURNEYS AUDIT M4, 2026-12-06: onboarding waits about twenty seconds for
   the first read, which waits on each answer's derivation and a reading
   refresh. A new account still onboarding has those jobs served first,
   while fresh, ahead of everyone's older work. */
describe("a new account's first read is watched for", () => {
  beforeEach(async () => {
    await t.truncateAll();
  });

  it("serves a still-onboarding account's fresh derivation before an older backlog", async () => {
    const busy = await seedProfile();
    for (let i = 0; i < 5; i += 1) await seedJob(busy, "derive_signals", 600 - i);
    const newcomer = await seedProfile({ createdSecondsAgo: 120, onboarded: false });
    const answer = await seedJob(newcomer, "derive_signals", 5);

    const first = await postgresBackgroundJobStore.claimNext(NOW);
    expect(first?.id, "the first read's derivation waited behind someone else's backlog").toBe(answer);
  });

  it("still serves a watched save reaction first, ahead of the first read's own work", async () => {
    const newcomer = await seedProfile({ createdSecondsAgo: 120, onboarded: false });
    await seedJob(newcomer, "derive_signals", 30);
    const reaction = await seedJob(newcomer, "react_to_save", 5);
    expect((await postgresBackgroundJobStore.claimNext(NOW))?.id).toBe(reaction);
  });

  /* One start left in the hour (2026-12-29): the drawing of an opened save and the search index stood level with, or before, the thought someone watches for. */
  it("starts the thought about a save just made before a drawing, a search index or a derivation that was asked for first", async () => {
    const profileId = await seedProfile();
    for (const type of ["index_embedding", "derive_signals", "enrich_attachment"]) await seedJob(profileId, type, 50);
    const drawing = await seedJob(profileId, "draw_save", 40), reaction = await seedJob(profileId, "react_to_save", 5);
    /* This kind was served a moment ago, which the fair turn would hold against it. */
    await t.sql`INSERT INTO background_jobs(profile_id,type,payload,status,started_at) VALUES (${profileId},'react_to_save','{}','succeeded',${secondsAgo(20)})`;
    expect((await postgresBackgroundJobStore.headOfQueue(NOW))?.jobId).toBe(reaction);
    expect((await postgresBackgroundJobStore.claimNext(NOW))?.id).toBe(reaction);
    expect((await postgresBackgroundJobStore.claimNext(NOW))?.id).toBe(drawing);
  });

  /* Security audit (2026-12-10): a newcomer that never finishes onboarding
     and keeps saving must not hold the front of everyone's queue. */
  /* Founder, 2026-12-28: "답변 속도도 너무너무너무 느리고". */
  it("serves a chat reply someone is waiting on before everything, and lets an old one take its turn", async () => {
    const profileId = await seedProfile();
    await seedJob(profileId, "derive_signals", 50);
    const reaction = await seedJob(profileId, "react_to_save", 10);
    const old = await seedJob(profileId, "generate_conversation_reply", 600);
    const reply = await seedJob(profileId, "generate_conversation_reply", 2);
    expect((await postgresBackgroundJobStore.headOfQueue(NOW))?.jobId).toBe(reply);
    expect((await postgresBackgroundJobStore.claimNext(NOW))?.id).toBe(reply);
    expect((await postgresBackgroundJobStore.claimNext(NOW))?.id).toBe(reaction);
    expect((await postgresBackgroundJobStore.claimNext(NOW))?.id).not.toBe(old);
  });

  it("keeps two seats for waiting replies when four slow jobs hold the rest", async () => {
    vi.stubEnv("AWS_LAMBDA_FUNCTION_NAME", "fixture");
    try {
      for (let i = 0; i < 6; i += 1) await seedJob(await seedProfile(), "derive_signals", 100 - i);
      for (let i = 0; i < 4; i += 1) expect(await postgresBackgroundJobStore.claimNext(NOW)).not.toBeNull();
      expect(await postgresBackgroundJobStore.claimNext(NOW), "a fifth slow job took a seat").toBeNull();
      for (let i = 0; i < 3; i += 1) await seedJob(await seedProfile(), "generate_conversation_reply", 2);
      expect((await postgresBackgroundJobStore.claimNext(NOW))?.type).toBe("generate_conversation_reply");
      expect((await postgresBackgroundJobStore.claimNext(NOW))?.type).toBe("generate_conversation_reply");
      expect(await postgresBackgroundJobStore.claimNext(NOW), "replies have no ceiling").toBeNull();
    } finally { vi.unstubAllEnvs(); }
  });

  it("gives no jump to a new account that has saved more than onboarding makes", async () => {
    const busy = await seedProfile();
    const oldest = await seedJob(busy, "derive_signals", 600);
    const flooder = await seedProfile({ createdSecondsAgo: 120, onboarded: false });
    for (let i = 0; i < 7; i += 1) await t.sql`INSERT INTO inspirations (profile_id, text, source) VALUES (${flooder}, ${`save ${i}`}, 'app')`;
    await seedJob(flooder, "derive_signals", 5);

    const first = await postgresBackgroundJobStore.claimNext(NOW);
    expect(first?.id, "a new account's bulk saves jumped everyone's queue").toBe(oldest);
  });

  /* 2026-12-28. REPLACES "gives no jump once onboarding is done" (2026-12-06):
     onboarding asks nothing since 2026-12-15, so every first save is made
     after it is done and nobody new ever had the place this gives. */
  it.each(["derive_signals", "generate_hunch"])("serves a new account's first %s before an older backlog, onboarding done", async (kind) => {
    const busy = await seedProfile();
    for (let i = 0; i < 5; i += 1) await seedJob(busy, "derive_signals", 600 - i);
    const done = await seedProfile({ createdSecondsAgo: 120, onboarded: true });
    const first = await seedJob(done, kind, 5);
    expect((await postgresBackgroundJobStore.claimNext(NOW))?.id).toBe(first);
  });

  it("gives no jump to an older account or to a stale job, onboarding done or not", async () => {
    const busy = await seedProfile();
    const oldest = await seedJob(busy, "derive_signals", 600);
    const settled = await seedProfile({ createdSecondsAgo: 3 * 60 * 60, onboarded: true });
    await seedJob(settled, "derive_signals", 5);
    const old = await seedProfile({ createdSecondsAgo: 3 * 60 * 60, onboarded: false });
    await seedJob(old, "derive_signals", 5);
    const stale = await seedProfile({ createdSecondsAgo: 20 * 60, onboarded: false });
    await seedJob(stale, "derive_signals", 400);

    const first = await postgresBackgroundJobStore.claimNext(NOW);
    expect(first?.id, "a job that is nobody's first read jumped the queue").toBe(oldest);
  });
});
