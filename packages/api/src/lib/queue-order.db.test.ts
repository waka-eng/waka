/**
 * WHOSE TURN IT IS DID NOT CHANGE WHEN IT WAS ASKED FASTER (2026-12-30).
 *
 * At 7,500 due jobs of 135,000 one claim took 0.4 to 0.8 seconds, and claims go
 * one at a time, so everybody together got about one job a second. The question is
 * asked another way now (`rankedRunnableJobs`). `asBefore` below is the question as
 * it stood until then, word for word but for its constants (and for the two places given on
 * purpose that same night: the evening's line, and ten minutes to a save's answer; and for a minute that answer, then a new
 * account's first read, before the line; and on 2026-12-31 an answer up to an hour late, before what nobody
 * looks at), and on many made-up
 * queues the look at the head and the claim must each choose what it chooses: with
 * jobs alike in every way but their id, with new accounts, stale leases, waits, and
 * a place for one derivation at a time.
 *
 * Real Postgres and the real store; nothing is mocked, and no job is run. A queue
 * that chose otherwise is named by its seed. QUEUE_ORDER_FILLS=2000 asks for more.
 */
import postgres from "postgres";
import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";

import { createTestDatabase, type TestDatabase } from "../../test/helpers/index.js";
import { EMBEDDING_2_SPACE } from "./embedding-2-space.js";
import { EMBEDDING_2_CANDIDATE_POLICY } from "./embedding-policy.js";
import { postgresBackgroundJobStore as store } from "./queue.js";

const FILLS = Number(process.env.QUEUE_ORDER_FILLS ?? 60);
const NOW = new Date("2027-01-10T05:00:00Z"), at = NOW.toISOString();
const ago = (seconds: number) => new Date(NOW.getTime() - seconds * 1_000).toISOString();
let t: TestDatabase;

async function asBefore(hosted: boolean, overdue: string | null): Promise<string[]> {
  const rows = await t.sql<{ id: string }[]>`SELECT fair.id FROM (
    SELECT
      candidate.id,
      candidate.profile_id,
      (candidate.status = 'running') AS reclaimed,
      (CASE WHEN (candidate.type = 'generate_conversation_reply' AND GREATEST(candidate.created_at, candidate.run_after) > ${at}::timestamptz - interval '120 seconds') THEN 5
      WHEN candidate.type = 'react_to_save' AND GREATEST(candidate.created_at, candidate.run_after) > ${at}::timestamptz - interval '60 seconds' THEN 4
      WHEN (candidate.type IN ('enrich_attachment', 'derive_signals', 'generate_hunch', 'refresh_top_of_mind')
        AND GREATEST(candidate.created_at, candidate.run_after) > ${at}::timestamptz - interval '60 seconds'
        AND EXISTS (
          SELECT 1 FROM profiles AS owner JOIN accounts AS account ON account.id = owner.account_id
          WHERE owner.id = candidate.profile_id
            AND account.created_at <= ${at}::timestamptz
            AND account.created_at > ${at}::timestamptz - interval '30 minutes'
            AND NOT EXISTS (SELECT 1 FROM inspirations AS kept WHERE kept.profile_id = owner.id
              OFFSET 6 LIMIT 1))) THEN 3
      WHEN candidate.type = 'write_tonight_line' THEN 2
      WHEN candidate.type = 'react_to_save'
        AND GREATEST(candidate.created_at, candidate.run_after) > ${at}::timestamptz - interval '600 seconds'
        THEN 2
      WHEN (candidate.type IN ('enrich_attachment', 'derive_signals', 'generate_hunch', 'refresh_top_of_mind')
        AND GREATEST(candidate.created_at, candidate.run_after) > ${at}::timestamptz - interval '180 seconds'
        AND EXISTS (
          SELECT 1 FROM profiles AS owner JOIN accounts AS account ON account.id = owner.account_id
          WHERE owner.id = candidate.profile_id
            AND account.created_at <= ${at}::timestamptz
            AND account.created_at > ${at}::timestamptz - interval '30 minutes'
            AND NOT EXISTS (SELECT 1 FROM inspirations AS kept WHERE kept.profile_id = owner.id
              OFFSET 6 LIMIT 1))) THEN 1
      WHEN candidate.type = 'react_to_save'
        AND GREATEST(candidate.created_at, candidate.run_after) > ${at}::timestamptz - interval '3600 seconds'
        THEN 1
      ELSE 0 END) AS waited_on,
      turn.last_started,
      candidate.run_after,
      candidate.created_at
    FROM background_jobs AS candidate
    LEFT JOIN (
      SELECT prior.profile_id, prior.type, max(prior.started_at) AS last_started
      FROM background_jobs AS prior
      GROUP BY prior.profile_id, prior.type
    ) AS turn
      ON turn.profile_id = candidate.profile_id AND turn.type = candidate.type
    WHERE candidate.attempts < candidate.max_attempts
      AND ((candidate.status = 'pending' AND candidate.run_after <= ${at}::timestamptz)
        OR (candidate.status = 'running' AND candidate.locked_at < ${at}::timestamptz - interval '900 seconds'))
      AND NOT (candidate.payload->>'embeddingPolicyWaitVersion' IS NOT DISTINCT FROM candidate.request_version::text
        AND NOT EXISTS (SELECT 1 FROM profile_embedding_indexes ready WHERE ready.profile_id = candidate.profile_id
          AND ready.active_space = ${EMBEDDING_2_SPACE.id} AND ready.active_threshold_policy = ${EMBEDDING_2_CANDIDATE_POLICY}))
      AND (NOT ${hosted} OR candidate.type <> 'derive_signals' OR NOT EXISTS (SELECT 1 FROM background_jobs active
        WHERE active.profile_id = candidate.profile_id AND active.type = 'derive_signals' AND active.status = 'running'
          AND active.locked_at >= ${at}::timestamptz - interval '900 seconds'))
      AND (${overdue}::timestamptz IS NULL OR CASE WHEN candidate.status = 'pending' THEN candidate.run_after
        ELSE candidate.locked_at + interval '900 seconds' END <= ${overdue}::timestamptz)
  ) AS fair
    ORDER BY fair.waited_on DESC, fair.last_started ASC NULLS FIRST, fair.run_after ASC, fair.created_at ASC, fair.id ASC`;
  return rows.map((row) => row.id);
}

/** The same numbers for the same seed (mulberry32). */
function dice(seed: number) {
  let a = seed;
  const next = () => { a = (a + 0x6d2b79f5) | 0; let x = Math.imul(a ^ (a >>> 15), 1 | a); x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x; return ((x ^ (x >>> 14)) >>> 0) / 4_294_967_296; };
  return { of: <T,>(all: readonly T[]): T => all[Math.floor(next() * all.length)]!, chance: (part: number) => next() < part, upTo: (n: number) => Math.floor(next() * (n + 1)) };
}
const TYPES = ["react_to_save", "derive_signals", "index_embedding", "enrich_attachment", "generate_hunch", "refresh_top_of_mind", "refresh_principles", "generate_conversation_reply", "write_week_reading", "write_tonight_line"] as const;
/** On both sides of every limit there is, and few enough that many jobs are alike. */
const AGES = [-5, 0, 0, 1, 59, 60, 61, 119, 120, 121, 179, 180, 181, 599, 600, 601, 899, 900, 901, 3_599, 3_600, 3_601, 4_000] as const;

async function fill({ of, chance, upTo }: ReturnType<typeof dice>): Promise<void> {
  const people: string[] = [];
  for (let n = 0; n < 2 + upTo(4); n += 1) {
    const [account] = await t.sql`INSERT INTO accounts (email, created_at) VALUES (${`line-${n}@example.test`}, ${ago(of([-60, 0, 300, 1_799, 1_800, 90_000, 90_000]))}) RETURNING id`;
    const [profile] = await t.sql`INSERT INTO profiles (account_id, type, name) VALUES (${account!.id}, 'human', 'Owner') RETURNING id`;
    people.push(profile!.id as string);
    await t.sql`INSERT INTO inspirations (profile_id, text, source) SELECT ${profile!.id}, 'An invented line ' || k, 'app' FROM generate_series(1, ${of([0, 1, 6, 7, 9])}::int) k`;
    if (chance(0.3)) await t.sql`INSERT INTO profile_embedding_indexes (profile_id, active_space, active_epoch, active_threshold_policy) VALUES (${profile!.id}, ${EMBEDDING_2_SPACE.id}, 1, ${EMBEDDING_2_CANDIDATE_POLICY})
      ON CONFLICT (profile_id) DO UPDATE SET active_space = excluded.active_space, active_epoch = 1, active_threshold_policy = excluded.active_threshold_policy`;
  }
  const kinds = TYPES.filter(() => chance(0.6)), one = kinds.length ? kinds : TYPES;
  const jobs = Array.from({ length: 5 + upTo(45) }, () => {
    const status = of(["pending", "pending", "pending", "pending", "succeeded", "succeeded", "failed", "running"]);
    return { profile_id: of(people), type: of(one), status, attempts: of([0, 0, 0, 1, 2, 3]), run_after: ago(of(AGES)), created_at: ago(of(AGES)),
      locked_at: status === "running" ? ago(of([10, 899, 900, 901, 2_000])) : null,
      started_at: status === "pending" && chance(0.7) ? null : ago(of([0, 30, 30, 700, 700, 5_000, 90_000])),
      payload: chance(0.15) ? { embeddingPolicyWaitVersion: of(["1", "2"]) } : {} };
  });
  await t.sql`INSERT INTO background_jobs (profile_id, type, status, attempts, run_after, created_at, locked_at, started_at, payload)
    SELECT profile_id, type, status, attempts, run_after, created_at, locked_at, started_at, payload
    FROM jsonb_to_recordset(${JSON.stringify(jobs)}::text::jsonb) AS made(profile_id uuid, type background_job_type, status background_job_status, attempts int,
      run_after timestamptz, created_at timestamptz, locked_at timestamptz, started_at timestamptz, payload jsonb) ON CONFLICT DO NOTHING`;
}

beforeAll(async () => {
  t = await createTestDatabase();
  const url = new URL(process.env.DB_CONNECTION_URL!);
  url.searchParams.set("options", `-c search_path=${t.schemaName}`);
  process.env.DB_CONNECTION_URL = url.toString();
});
beforeEach(() => t.truncateAll());
afterEach(() => { vi.unstubAllEnvs(); });
afterAll(() => t?.cleanup());

it("the head and the claim choose what they chose before, queue after queue", async () => {
  let looked = 0, claimed = 0;
  for (let seed = 1; seed <= FILLS; seed += 1) {
    await t.sql`DELETE FROM background_jobs`; await t.sql`DELETE FROM accounts`;
    const roll = dice(seed), hosted = roll.chance(0.5), overdue = roll.chance(0.2) ? new Date(ago(roll.of([60, 600, 901]))) : undefined;
    vi.stubEnv("AWS_LAMBDA_FUNCTION_NAME", hosted ? "worker" : "");
    await fill(roll);
    for (let step = 0; step < 12; step += 1) {
      const [due] = await asBefore(hosted, overdue?.toISOString() ?? null), said = `queue ${seed}, step ${step}`;
      const head = await store.headOfQueue(NOW, overdue);
      expect(head?.jobId, said).toBe(due);
      looked += 1;
      if (!due) break;
      const job = await store.claimNext(NOW, overdue);
      if (job) { claimed += 1; expect(job.id, said).toBe(due); }
      /* Every place is taken: the ones at work are done. */
      if (!job || roll.chance(0.6)) await t.sql`UPDATE background_jobs SET status = 'succeeded', locked_at = NULL WHERE status = 'running' AND locked_at >= ${ago(900)}`;
    }
  }
  expect(looked).toBeGreaterThan(FILLS * 5);
  expect(claimed).toBeGreaterThan(FILLS * 4);
}, 120_000 + FILLS * 1_000);

it("jobs somebody else is writing to are stepped over, however many there are", async () => {
  const [account] = await t.sql`INSERT INTO accounts (email, created_at) VALUES ('held@example.test', ${ago(90_000)}) RETURNING id`;
  const [profile] = await t.sql`INSERT INTO profiles (account_id, type, name) VALUES (${account!.id}, 'human', 'Owner') RETURNING id`;
  await t.sql`INSERT INTO background_jobs (profile_id, type, payload, status, run_after, created_at)
    SELECT ${profile!.id}, 'index_embedding', '{}'::jsonb, 'pending', ${ago(4_000)}::timestamptz + (n || ' seconds')::interval, ${ago(4_000)} FROM generate_series(1, 300) n`;
  const line = await asBefore(false, null), other = postgres(process.env.DB_CONNECTION_URL!, { max: 1 });
  try {
    await other.begin(async (held) => {
      await held`SELECT id FROM background_jobs WHERE id = ANY(${line.slice(0, 250)}::uuid[]) FOR UPDATE`;
      expect((await store.claimNext(NOW))?.id).toBe(line[250]);
    });
  } finally { await other.end(); }
});
