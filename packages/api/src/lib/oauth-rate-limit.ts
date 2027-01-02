/**
 * Durable Postgres rate-limit buckets for unauthenticated / pre-token OAuth 2.1
 * endpoints (Dynamic Client Registration, authorization requests, token exchange).
 *
 * Keyed via HMAC-SHA256 under JWT_SECRET/AUTH_SECRET so raw IP/host inputs are
 * never stored plaintext. Periodic housekeeping reaps stale buckets (>24h old).
 */
import { createHmac } from 'node:crypto';
import { lt, sql } from 'drizzle-orm';

import { oauthRateLimits } from '../db/index.js';
import type { getDb } from './db.js';

export const OAUTH_DCR_PER_HOST_HOUR = 15;
export const OAUTH_DCR_GLOBAL_HOUR = 200;
export const OAUTH_DCR_PER_SOURCE_HOUR = 10;
export const OAUTH_AUTHZ_PER_CLIENT_10MIN = 30;
export const OAUTH_TOKEN_PER_CLIENT_MINUTE = 30;
export const OAUTH_TOKEN_FAIL_PER_CLIENT_15MIN = 20;

const PRUNE_INTERVAL_MS = 15 * 60 * 1000;
const STALE_BUCKET_MS = 24 * 60 * 60 * 1000;
let lastPruneMs = 0;

function rateLimitSecret(): string {
  const secret = process.env.JWT_SECRET ?? process.env.AUTH_SECRET;
  if (!secret) throw new Error('JWT_SECRET (or AUTH_SECRET) is not set; cannot key OAuth rate limits.');
  return secret;
}

export function oauthBucketKey(scope: string, value: string): string {
  return createHmac('sha256', rateLimitSecret())
    .update(`oauth:${scope}:${value}`)
    .digest('hex');
}

export type OAuthRateLimitResult = { allowed: true; retryAfter: 0 } | { allowed: false; retryAfter: number };

/**
 * Atomically consume 1 slot from a fixed-window bucket in `oauth_rate_limits`.
 * Returns `{ allowed: false, retryAfter }` when the ceiling is reached.
 */
export async function reserveOAuthBucket(
  db: Pick<ReturnType<typeof getDb>, 'execute' | 'delete'>,
  scope: string,
  value: string,
  limit: number,
  windowSeconds: number,
): Promise<OAuthRateLimitResult> {
  const key = oauthBucketKey(scope, value);
  const rows = await db.execute(sql`INSERT INTO oauth_rate_limits AS r
    (bucket_key, window_started_at, count, updated_at)
    VALUES (${key}, clock_timestamp(), 1, clock_timestamp())
    ON CONFLICT (bucket_key) DO UPDATE SET
      window_started_at = CASE WHEN r.window_started_at <= clock_timestamp() - make_interval(secs => ${windowSeconds}) THEN clock_timestamp() ELSE r.window_started_at END,
      count = CASE WHEN r.window_started_at <= clock_timestamp() - make_interval(secs => ${windowSeconds}) THEN 1 ELSE r.count + 1 END,
      updated_at = clock_timestamp()
    WHERE r.window_started_at <= clock_timestamp() - make_interval(secs => ${windowSeconds})
       OR r.count < ${limit}
    RETURNING bucket_key`);
  void maybePruneBuckets(db);
  if (rows.length) return { allowed: true, retryAfter: 0 };
  const [blocked] = await db.execute<{ seconds: number }>(sql`SELECT greatest(1, ceil(
    extract(epoch FROM window_started_at + make_interval(secs => ${windowSeconds}) - clock_timestamp())
  ))::int AS seconds FROM oauth_rate_limits WHERE bucket_key = ${key}`);
  return { allowed: false, retryAfter: blocked?.seconds ?? windowSeconds };
}

/**
 * Read-only check on a failure counter bucket (e.g. failed token exchanges)
 * before attempting work; call `recordOAuthBucketFailure` only on invalid attempts.
 */
export async function checkOAuthFailureBucket(
  db: Pick<ReturnType<typeof getDb>, 'execute'>,
  scope: string,
  value: string,
  limit: number,
  windowSeconds: number,
): Promise<OAuthRateLimitResult> {
  const key = oauthBucketKey(scope, value);
  const [row] = await db.execute<{ count: number; seconds: number }>(sql`SELECT count,
    greatest(1, ceil(extract(epoch FROM window_started_at + make_interval(secs => ${windowSeconds}) - clock_timestamp())))::int AS seconds
    FROM oauth_rate_limits
    WHERE bucket_key = ${key}
      AND window_started_at > clock_timestamp() - make_interval(secs => ${windowSeconds})`);
  if (!row || row.count < limit) return { allowed: true, retryAfter: 0 };
  return { allowed: false, retryAfter: row.seconds };
}

export async function recordOAuthBucketFailure(
  db: Pick<ReturnType<typeof getDb>, 'execute'>,
  scope: string,
  value: string,
  windowSeconds: number,
): Promise<void> {
  const key = oauthBucketKey(scope, value);
  await db.execute(sql`INSERT INTO oauth_rate_limits AS r
    (bucket_key, window_started_at, count, updated_at)
    VALUES (${key}, clock_timestamp(), 1, clock_timestamp())
    ON CONFLICT (bucket_key) DO UPDATE SET
      window_started_at = CASE WHEN r.window_started_at <= clock_timestamp() - make_interval(secs => ${windowSeconds}) THEN clock_timestamp() ELSE r.window_started_at END,
      count = CASE WHEN r.window_started_at <= clock_timestamp() - make_interval(secs => ${windowSeconds}) THEN 1 ELSE r.count + 1 END,
      updated_at = clock_timestamp()`);
}

async function maybePruneBuckets(db: Pick<ReturnType<typeof getDb>, 'delete'>): Promise<void> {
  const now = Date.now();
  if (now - lastPruneMs < PRUNE_INTERVAL_MS) return;
  lastPruneMs = now;
  try {
    await db.delete(oauthRateLimits).where(lt(oauthRateLimits.updatedAt, new Date(now - STALE_BUCKET_MS)));
  } catch {
    /* housekeeping only */
  }
}

export function resetOAuthRateLimitPruneForTests(): void {
  lastPruneMs = 0;
}
