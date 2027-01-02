/**
 * Durable account-wide rate limits + fast in-process concurrency guard for
 * Hosted Remote MCP (`/mcp`).
 *
 * Mirrors `recall-budget.ts`: one atomic Postgres `INSERT ... ON CONFLICT DO
 * UPDATE ... WHERE ... RETURNING` enforces fixed minute & hour ceilings across
 * all Lambda containers without Redis.
 *
 * - Read calls (`waka_get_context`, `waka_recall`, `waka_list_*`, resources, prompts):
 *   60 / minute, 600 / hour per account.
 * - Write calls (`waka_save_inspiration`):
 *   15 / minute, 120 / hour per account (protects derivation/synthesis queue and DB).
 * - In-flight concurrency guard:
 *   4 concurrent `/mcp` tool executions per account per container.
 */
import { sql } from 'drizzle-orm';
import type { getDb } from './db.js';

export const MCP_READS_PER_MINUTE = 60;
export const MCP_READS_PER_HOUR = 600;
export const MCP_WRITES_PER_MINUTE = 15;
export const MCP_WRITES_PER_HOUR = 120;
export const MAX_MCP_INFLIGHT_PER_ACCOUNT = 4;

const inflightByAccount = new Map<string, number>();

export function acquireMcpInflightSlot(accountId: string): boolean {
  const current = inflightByAccount.get(accountId) ?? 0;
  if (current >= MAX_MCP_INFLIGHT_PER_ACCOUNT) return false;
  inflightByAccount.set(accountId, current + 1);
  return true;
}

export function releaseMcpInflightSlot(accountId: string): void {
  const current = inflightByAccount.get(accountId) ?? 0;
  if (current <= 1) inflightByAccount.delete(accountId);
  else inflightByAccount.set(accountId, current - 1);
}

export function resetMcpConcurrencyForTests(): void {
  inflightByAccount.clear();
}

export type McpRateLimitResult = { allowed: true; retryAfter: 0 } | { allowed: false; retryAfter: number };

/**
 * Atomically reserve one MCP call (`read` or `write`) against the account's
 * durable Postgres minute and hour ceilings.
 *
 * A `write` call consumes against BOTH the write budget and the overall read/call
 * budget in one single statement so an attacker cannot bypass the total ceiling
 * by alternating reads and writes.
 */
export async function reserveMcpAttempt(
  db: Pick<ReturnType<typeof getDb>, 'execute'>,
  accountId: string,
  kind: 'read' | 'write',
): Promise<McpRateLimitResult> {
  if (kind === 'write') {
    const rows = await db.execute(sql`INSERT INTO account_mcp_limits AS m
      (account_id, read_minute_started_at, read_minute_count, read_hour_started_at, read_hour_count,
       write_minute_started_at, write_minute_count, write_hour_started_at, write_hour_count)
      VALUES (${accountId}::uuid, clock_timestamp(), 1, clock_timestamp(), 1, clock_timestamp(), 1, clock_timestamp(), 1)
      ON CONFLICT (account_id) DO UPDATE SET
        read_minute_started_at = CASE WHEN m.read_minute_started_at <= clock_timestamp() - interval '1 minute' THEN clock_timestamp() ELSE m.read_minute_started_at END,
        read_minute_count = CASE WHEN m.read_minute_started_at <= clock_timestamp() - interval '1 minute' THEN 1 ELSE m.read_minute_count + 1 END,
        read_hour_started_at = CASE WHEN m.read_hour_started_at <= clock_timestamp() - interval '1 hour' THEN clock_timestamp() ELSE m.read_hour_started_at END,
        read_hour_count = CASE WHEN m.read_hour_started_at <= clock_timestamp() - interval '1 hour' THEN 1 ELSE m.read_hour_count + 1 END,
        write_minute_started_at = CASE WHEN m.write_minute_started_at <= clock_timestamp() - interval '1 minute' THEN clock_timestamp() ELSE m.write_minute_started_at END,
        write_minute_count = CASE WHEN m.write_minute_started_at <= clock_timestamp() - interval '1 minute' THEN 1 ELSE m.write_minute_count + 1 END,
        write_hour_started_at = CASE WHEN m.write_hour_started_at <= clock_timestamp() - interval '1 hour' THEN clock_timestamp() ELSE m.write_hour_started_at END,
        write_hour_count = CASE WHEN m.write_hour_started_at <= clock_timestamp() - interval '1 hour' THEN 1 ELSE m.write_hour_count + 1 END
      WHERE (m.read_minute_started_at <= clock_timestamp() - interval '1 minute' OR m.read_minute_count < ${MCP_READS_PER_MINUTE})
        AND (m.read_hour_started_at <= clock_timestamp() - interval '1 hour' OR m.read_hour_count < ${MCP_READS_PER_HOUR})
        AND (m.write_minute_started_at <= clock_timestamp() - interval '1 minute' OR m.write_minute_count < ${MCP_WRITES_PER_MINUTE})
        AND (m.write_hour_started_at <= clock_timestamp() - interval '1 hour' OR m.write_hour_count < ${MCP_WRITES_PER_HOUR})
      RETURNING account_id`);
    if (rows.length) return { allowed: true, retryAfter: 0 };
    const [blocked] = await db.execute<{ seconds: number }>(sql`SELECT greatest(1, ceil(greatest(
      CASE WHEN read_minute_count >= ${MCP_READS_PER_MINUTE} THEN extract(epoch FROM read_minute_started_at + interval '1 minute' - clock_timestamp()) ELSE 0 END,
      CASE WHEN read_hour_count >= ${MCP_READS_PER_HOUR} THEN extract(epoch FROM read_hour_started_at + interval '1 hour' - clock_timestamp()) ELSE 0 END,
      CASE WHEN write_minute_count >= ${MCP_WRITES_PER_MINUTE} THEN extract(epoch FROM write_minute_started_at + interval '1 minute' - clock_timestamp()) ELSE 0 END,
      CASE WHEN write_hour_count >= ${MCP_WRITES_PER_HOUR} THEN extract(epoch FROM write_hour_started_at + interval '1 hour' - clock_timestamp()) ELSE 0 END
    )))::int AS seconds FROM account_mcp_limits WHERE account_id = ${accountId}::uuid`);
    return { allowed: false, retryAfter: blocked?.seconds ?? 60 };
  }

  const rows = await db.execute(sql`INSERT INTO account_mcp_limits AS m
    (account_id, read_minute_started_at, read_minute_count, read_hour_started_at, read_hour_count,
     write_minute_started_at, write_minute_count, write_hour_started_at, write_hour_count)
    VALUES (${accountId}::uuid, clock_timestamp(), 1, clock_timestamp(), 1, clock_timestamp(), 0, clock_timestamp(), 0)
    ON CONFLICT (account_id) DO UPDATE SET
      read_minute_started_at = CASE WHEN m.read_minute_started_at <= clock_timestamp() - interval '1 minute' THEN clock_timestamp() ELSE m.read_minute_started_at END,
      read_minute_count = CASE WHEN m.read_minute_started_at <= clock_timestamp() - interval '1 minute' THEN 1 ELSE m.read_minute_count + 1 END,
      read_hour_started_at = CASE WHEN m.read_hour_started_at <= clock_timestamp() - interval '1 hour' THEN clock_timestamp() ELSE m.read_hour_started_at END,
      read_hour_count = CASE WHEN m.read_hour_started_at <= clock_timestamp() - interval '1 hour' THEN 1 ELSE m.read_hour_count + 1 END
    WHERE (m.read_minute_started_at <= clock_timestamp() - interval '1 minute' OR m.read_minute_count < ${MCP_READS_PER_MINUTE})
      AND (m.read_hour_started_at <= clock_timestamp() - interval '1 hour' OR m.read_hour_count < ${MCP_READS_PER_HOUR})
    RETURNING account_id`);
  if (rows.length) return { allowed: true, retryAfter: 0 };
  const [blocked] = await db.execute<{ seconds: number }>(sql`SELECT greatest(1, ceil(greatest(
    CASE WHEN read_minute_count >= ${MCP_READS_PER_MINUTE} THEN extract(epoch FROM read_minute_started_at + interval '1 minute' - clock_timestamp()) ELSE 0 END,
    CASE WHEN read_hour_count >= ${MCP_READS_PER_HOUR} THEN extract(epoch FROM read_hour_started_at + interval '1 hour' - clock_timestamp()) ELSE 0 END
  )))::int AS seconds FROM account_mcp_limits WHERE account_id = ${accountId}::uuid`);
  return { allowed: false, retryAfter: blocked?.seconds ?? 60 };
}
