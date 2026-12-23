/**
 * What is real before the cohort arrives (the week comes home, task B1).
 * Read-only; no env file is loaded; counts only — no save's words, no names,
 * no ids are read or printed, so the output can be pasted anywhere.
 *
 *   DB_CONNECTION_URL=... pnpm --filter @waka/api exec tsx scripts/cohort-baseline.ts [--to 2026-12-23]
 *
 * Prints:
 *   - active human profiles (a save in the 30 days before --to; guests excluded)
 *   - how many of them hold 3 or more active signals
 *   - saves per active profile per week (mean and median over those 30 days)
 *   - enrolment in the live embedding space: which space each active profile
 *     reads from, and how many of their 30-day saves have a vector there
 *   - rows kept in groups, group_members, signal_shares (room-era leftovers)
 */
import { parseArgs } from "node:util";
import postgres from "postgres";

const { values } = parseArgs({ options: { to: { type: "string" }, help: { type: "boolean" } } });

const WINDOW_DAYS = 30;

if (values.help) {
  console.log("cohort-baseline [--to YYYY-MM-DD]\nRequires explicit DB_CONNECTION_URL. Read-only connection. Prints counts only.");
} else {
  if (!process.env.DB_CONNECTION_URL) throw new Error("Set DB_CONNECTION_URL explicitly; no env file is loaded");
  const to = values.to ? new Date(`${values.to}T00:00:00Z`) : new Date();
  if (Number.isNaN(to.getTime())) throw new Error("--to must be YYYY-MM-DD");
  const from = new Date(to.getTime() - WINDOW_DAYS * 24 * 60 * 60 * 1000);
  const sql = postgres(process.env.DB_CONNECTION_URL, {
    max: 1, prepare: false, connection: { default_transaction_read_only: true },
  });
  try {
    const out = await sql.begin("ISOLATION LEVEL REPEATABLE READ READ ONLY", async (tx) => {
      // One snapshot, so every number below describes the same instant.
      const active = tx`
        SELECT p.id, count(i.id)::int AS saves
        FROM profiles p
        JOIN accounts a ON a.id = p.account_id
        JOIN inspirations i ON i.profile_id = p.id
        WHERE p.type = 'human' AND a.guest_expires_at IS NULL
          AND i.created_at >= ${from} AND i.created_at < ${to}
        GROUP BY p.id`;
      const [humans] = await tx<{ n: number }[]>`
        SELECT count(*)::int AS n FROM profiles p JOIN accounts a ON a.id = p.account_id
        WHERE p.type = 'human' AND a.guest_expires_at IS NULL`;
      const [act] = await tx<{ n: number; total: number; mean: string | null; median: string | null }[]>`
        WITH active AS (${active})
        SELECT count(*)::int AS n, coalesce(sum(saves), 0)::int AS total,
          round(avg(saves) * 7.0 / ${WINDOW_DAYS}, 2)::text AS mean,
          round((percentile_cont(0.5) WITHIN GROUP (ORDER BY saves) * 7.0 / ${WINDOW_DAYS})::numeric, 2)::text AS median
        FROM active`;
      const [sig] = await tx<{ n: number }[]>`
        WITH active AS (${active})
        SELECT count(*)::int AS n FROM active
        WHERE (SELECT count(*) FROM signals s WHERE s.profile_id = active.id AND s.status = 'active') >= 3`;
      const spaces = await tx<{ space: string; profiles: number; saves: number; embedded: number }[]>`
        WITH active AS (${active}),
        spaced AS (
          SELECT a.id, coalesce(x.active_space, 'gemini-embedding-001') AS space
          FROM active a LEFT JOIN profile_embedding_indexes x ON x.profile_id = a.id)
        SELECT s.space, count(DISTINCT s.id)::int AS profiles,
          count(i.id)::int AS saves,
          count(i.id) FILTER (WHERE EXISTS (
            SELECT 1 FROM inspiration_embeddings e
            WHERE e.inspiration_id = i.id AND e.profile_id = i.profile_id
              AND e.model = s.space AND e.input_scope = 'personal'))::int AS embedded
        FROM spaced s JOIN inspirations i ON i.profile_id = s.id
          AND i.created_at >= ${from} AND i.created_at < ${to}
        GROUP BY s.space ORDER BY s.space`;
      const [kept] = await tx<{ groups: number; members: number; shares: number }[]>`
        SELECT (SELECT count(*) FROM groups)::int AS groups,
          (SELECT count(*) FROM group_members)::int AS members,
          (SELECT count(*) FROM signal_shares)::int AS shares`;
      return { humans: humans.n, act, sig: sig.n, spaces, kept };
    });
    const lines = [
      `cohort-baseline, ${WINDOW_DAYS} days to ${to.toISOString().slice(0, 10)}`,
      `human profiles (not guests):            ${out.humans}`,
      `active (a save in ${WINDOW_DAYS} days):            ${out.act.n}`,
      `active with >= 3 active signals:        ${out.sig}`,
      `saves in window by active profiles:     ${out.act.total}`,
      `saves per active profile per week:      mean ${out.act.mean ?? "-"}, median ${out.act.median ?? "-"}`,
      `embedding space of active profiles:`,
      ...out.spaces.map((s) => `  ${s.space}: ${s.profiles} profiles, ${s.embedded} of ${s.saves} window saves have a personal vector there`),
      `kept room-era rows: groups ${out.kept.groups}, group_members ${out.kept.members}, signal_shares ${out.kept.shares}`,
    ];
    process.stdout.write(lines.join("\n") + "\n");
  } finally {
    await sql.end();
  }
}
