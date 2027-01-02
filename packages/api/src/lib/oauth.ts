/**
 * OAuth 2.1 primitives for Hosted Remote MCP (`/mcp`).
 *
 * Security invariants:
 * - Disjoint prefixes (`waka_mcp_at_`, `waka_mcp_rt_`) never collide with
 *   browser JWTs, keeper keys (`waka_keeper_` / `waka_readonly_`), or agent keys.
 * - Tokens and authorization codes are stored ONLY as SHA-256 hex digests.
 * - Access tokens are strictly audience-bound (`resource = <origin>/mcp`) and
 *   resolve to `keyScoped: true` on the human profile with `read_only` or
 *   `read_capture` access — never account admin or cross-profile.
 * - Refresh tokens rotate on every use; presenting an already-rotated refresh
 *   token immediately revokes the entire grant family (`oauth_grants` + all
 *   its tokens) per OAuth 2.1 §4.3.1.
 * - `last_used_at` updates are debounced (60s) to avoid write amplification.
 */
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { and, eq, gt, isNull, lt, or, sql } from 'drizzle-orm';
import type { Context } from 'hono';

import { accounts, oauthGrants, oauthTokens, profiles, type OAuthGrantAccess } from '../db/index.js';
import { getDb } from './db.js';
import { normalizeSupportedLocale } from './locales.js';
import { hashSessionToken, type AuthenticatedSession } from './session.js';

export const OAUTH_ACCESS_TOKEN_PREFIX = 'waka_mcp_at_';
export const OAUTH_REFRESH_TOKEN_PREFIX = 'waka_mcp_rt_';

export const OAUTH_ACCESS_TOKEN_TTL_SECONDS = 60 * 60; // 1 hour
export const OAUTH_REFRESH_TOKEN_TTL_SECONDS = 90 * 24 * 60 * 60; // 90 days
export const OAUTH_CODE_TTL_SECONDS = 2 * 60; // 2 minutes
export const OAUTH_AUTH_REQUEST_TTL_SECONDS = 10 * 60; // 10 minutes
export const MAX_OAUTH_GRANTS_PER_PROFILE = 20;
export const GRANT_LAST_USED_DEBOUNCE_SECONDS = 60;

export const OAUTH_SCOPE_READ = 'memory:read';
export const OAUTH_SCOPE_WRITE = 'memory:capture';
export const OAUTH_SUPPORTED_SCOPES = [OAUTH_SCOPE_READ, OAUTH_SCOPE_WRITE] as const;

const SAFE_DESKTOP_SCHEMES = new Set(['cursor:', 'vscode:', 'vscode-insiders:', 'antigravity:']);
const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '[::1]', '::1']);
const PKCE_CHARSET = /^[A-Za-z0-9._~-]{43,128}$/;
const BASE64URL_CHALLENGE = /^[A-Za-z0-9_-]{43,128}$/;

/** Canonical public origin for OAuth issuer / resource metadata. */
export function publicOriginForRequest(c: Context): string {
  const configured = process.env.PUBLIC_WEB_URL ?? process.env.PUBLIC_API_URL;
  if (configured) {
    try {
      const parsed = new URL(configured);
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        return parsed.origin;
      }
    } catch {
      /* fall back to request URL */
    }
  }
  return new URL(c.req.url).origin;
}

export function mcpResourceUrl(origin: string): string {
  return `${origin.replace(/\/+$/, '')}/mcp`;
}

/** Normalize an RFC 8707 `resource` parameter and check it matches our `/mcp` endpoint. */
export function normalizeMcpResource(raw: string | null | undefined, origin: string): string | null {
  const expected = mcpResourceUrl(origin);
  if (!raw || !raw.trim()) return expected;
  let parsed: URL;
  try {
    parsed = new URL(raw.trim());
  } catch {
    return null;
  }
  if (parsed.search || parsed.hash || parsed.username || parsed.password) return null;
  const normalized = `${parsed.origin}${parsed.pathname.replace(/\/+$/, '')}`;
  return normalized === expected ? expected : null;
}

function isPrivateOrLocalHostname(hostname: string): boolean {
  const lower = hostname.trim().toLowerCase().replace(/^\[|\]$/g, '');
  if (!lower) return true;
  if (
    lower === 'localhost' ||
    lower.endsWith('.localhost') ||
    lower.endsWith('.local') ||
    lower.endsWith('.internal') ||
    lower === '::1' ||
    lower === '::'
  ) {
    return true;
  }
  // IPv4 literal checks (RFC1918, loopback, link-local, CGNAT, 0.0.0.0/8)
  const ipv4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(lower);
  if (ipv4) {
    const a = Number(ipv4[1]);
    const b = Number(ipv4[2]);
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    return false;
  }
  // IPv6 ULA / link-local / mapped IPv4
  if (lower.includes(':')) {
    if (lower.startsWith('fc') || lower.startsWith('fd') || lower.startsWith('fe80') || lower.startsWith('::ffff:')) {
      return true;
    }
  }
  return false;
}

export interface ValidatedRedirectUri {
  uri: string;
  host: string;
}

/**
 * Strictly validate an OAuth redirect URI for DCR and authorize requests.
 *
 * Allows:
 * - Public `https://` URLs (Claude.ai, ChatGPT, web connectors)
 * - Loopback `http://127.0.0.1`, `http://localhost`, `http://[::1]` (RFC 8252 CLI/editor apps)
 * - Explicitly allowlisted desktop editor schemes (`cursor://`, `vscode://`, `vscode-insiders://`, `antigravity://`)
 *
 * Rejects fragments, userinfo, control characters, private/internal HTTPS hosts,
 * and dangerous schemes (`javascript:`, `data:`, `file:`, etc.).
 */
export function validateRedirectUri(raw: string): ValidatedRedirectUri | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (trimmed.length < 8 || trimmed.length > 512) return null;
  if (/[\u0000-\u001f\u007f\s]/.test(trimmed)) return null;

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }

  if (parsed.hash || parsed.username || parsed.password) return null;

  if (parsed.protocol === 'https:') {
    if (!parsed.hostname || isPrivateOrLocalHostname(parsed.hostname)) return null;
    if (!parsed.hostname.includes('.')) return null;
    return { uri: trimmed, host: parsed.hostname.toLowerCase() };
  }

  if (parsed.protocol === 'http:') {
    const host = parsed.hostname.toLowerCase();
    if (!LOOPBACK_HOSTS.has(host)) return null;
    return { uri: trimmed, host: host === '[::1]' || host === '::1' ? 'localhost' : host };
  }

  if (SAFE_DESKTOP_SCHEMES.has(parsed.protocol)) {
    const appName = parsed.protocol.slice(0, -1);
    const host = parsed.hostname ? `${appName}://${parsed.hostname.toLowerCase()}` : appName;
    return { uri: trimmed, host };
  }

  return null;
}

export function isValidCodeChallenge(challenge: string): boolean {
  return BASE64URL_CHALLENGE.test(challenge);
}

/** Constant-time PKCE S256 verification (RFC 7636). */
export function verifyPkceS256(codeVerifier: string, expectedChallenge: string): boolean {
  if (!PKCE_CHARSET.test(codeVerifier) || !BASE64URL_CHALLENGE.test(expectedChallenge)) return false;
  const computed = createHash('sha256').update(codeVerifier, 'ascii').digest('base64url');
  const a = Buffer.from(computed, 'ascii');
  const b = Buffer.from(expectedChallenge, 'ascii');
  return a.length === b.length && timingSafeEqual(a, b);
}

export function looksLikeOAuthAccessToken(token: string): boolean {
  return token.startsWith(OAUTH_ACCESS_TOKEN_PREFIX) && token.length === OAUTH_ACCESS_TOKEN_PREFIX.length + 64;
}

export function looksLikeOAuthRefreshToken(token: string): boolean {
  return token.startsWith(OAUTH_REFRESH_TOKEN_PREFIX) && token.length === OAUTH_REFRESH_TOKEN_PREFIX.length + 64;
}

export async function mintOAuthToken(kind: 'access' | 'refresh'): Promise<{ token: string; tokenHash: string }> {
  const prefix = kind === 'access' ? OAUTH_ACCESS_TOKEN_PREFIX : OAUTH_REFRESH_TOKEN_PREFIX;
  const token = `${prefix}${randomBytes(32).toString('hex')}`;
  const tokenHash = await hashSessionToken(token);
  return { token, tokenHash };
}

export async function mintOAuthCode(): Promise<{ code: string; codeHash: string }> {
  const code = randomBytes(32).toString('base64url');
  const codeHash = await hashSessionToken(code);
  return { code, codeHash };
}

export function scopeForAccess(access: OAuthGrantAccess): string {
  return access === 'read_capture' ? `${OAUTH_SCOPE_READ} ${OAUTH_SCOPE_WRITE}` : OAUTH_SCOPE_READ;
}

export function requestedAccessFromScope(rawScope: string | null | undefined): OAuthGrantAccess {
  const tokens = (rawScope ?? '').split(/\s+/).filter(Boolean);
  return tokens.includes(OAUTH_SCOPE_WRITE) ? 'read_capture' : 'read_only';
}

export function sanitizeClientName(raw: string | null | undefined, fallbackHost: string): string {
  const cleaned = (raw ?? '')
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 120);
  if (cleaned.length > 0) return cleaned;
  return fallbackHost.slice(0, 120) || 'AI tool';
}

/**
 * Resolve an audience-bound OAuth MCP access token to a narrow `keyScoped`
 * human session. Never accepts expired, revoked, wrong-audience, or non-human
 * grants.
 */
export async function lookupOAuthAccessTokenSession(
  token: string,
  expectedResource: string,
  db: ReturnType<typeof getDb> = getDb(),
): Promise<AuthenticatedSession | null> {
  if (!looksLikeOAuthAccessToken(token)) return null;
  const tokenHash = await hashSessionToken(token);
  const now = new Date();
  const rows = await db
    .select({
      grantId: oauthGrants.id,
      access: oauthGrants.access,
      profileId: profiles.id,
      profileName: profiles.name,
      preferredLocale: profiles.preferredLocale,
      accountId: accounts.id,
      accountEmail: accounts.email,
      emailVerifiedAt: accounts.emailVerifiedAt,
    })
    .from(oauthTokens)
    .innerJoin(oauthGrants, eq(oauthGrants.id, oauthTokens.grantId))
    .innerJoin(profiles, eq(profiles.id, oauthGrants.profileId))
    .innerJoin(accounts, eq(accounts.id, profiles.accountId))
    .where(
      and(
        eq(oauthTokens.tokenHash, tokenHash),
        eq(oauthTokens.kind, 'access'),
        eq(oauthTokens.resource, expectedResource),
        isNull(oauthTokens.revokedAt),
        gt(oauthTokens.expiresAt, now),
        isNull(oauthGrants.revokedAt),
        eq(profiles.type, 'human'),
      ),
    )
    .limit(1);

  const row = rows[0];
  if (!row) return null;

  // Debounce last_used_at updates (60s) to prevent write amplification on bursts.
  const staleBefore = new Date(now.getTime() - GRANT_LAST_USED_DEBOUNCE_SECONDS * 1000);
  void db
    .update(oauthGrants)
    .set({ lastUsedAt: now })
    .where(
      and(
        eq(oauthGrants.id, row.grantId),
        or(isNull(oauthGrants.lastUsedAt), lt(oauthGrants.lastUsedAt, staleBefore)),
      ),
    )
    .catch(() => {
      /* bookkeeping only */
    });

  return {
    sessionId: `oauth-grant:${row.grantId}`,
    account: {
      id: row.accountId,
      email: row.accountEmail,
      emailVerified: row.emailVerifiedAt !== null,
    },
    profile: {
      id: row.profileId,
      accountId: row.accountId,
      type: 'human',
      name: row.profileName,
      preferredLocale: normalizeSupportedLocale(row.preferredLocale),
    },
    keyScoped: true,
    keeperAccess: row.access,
  };
}

/**
 * Revoke an OAuth grant and all its issued access/refresh tokens immediately.
 */
export async function revokeOAuthGrant(
  db: ReturnType<typeof getDb>,
  grantId: string,
  profileId?: string,
): Promise<boolean> {
  const now = new Date();
  return db.transaction(async (tx) => {
    const whereClause = profileId
      ? and(eq(oauthGrants.id, grantId), eq(oauthGrants.profileId, profileId), isNull(oauthGrants.revokedAt))
      : and(eq(oauthGrants.id, grantId), isNull(oauthGrants.revokedAt));
    const [updated] = await tx
      .update(oauthGrants)
      .set({ revokedAt: now })
      .where(whereClause)
      .returning({ id: oauthGrants.id });
    if (!updated) return false;
    await tx
      .update(oauthTokens)
      .set({ revokedAt: now })
      .where(and(eq(oauthTokens.grantId, grantId), isNull(oauthTokens.revokedAt)));
    return true;
  });
}

/**
 * Scheduled cleanup of expired OAuth 2.1 auth requests, codes, tokens,
 * unused DCR clients, and stale rate-limit windows.
 *
 * Security review (2027-01-02, H4): awaited inside `runScheduledSweeps` in
 * `background-worker.ts` rather than fired-and-forgotten from a Lambda HTTP
 * handler, with 1-hour retention on expired short-lived auth requests & codes.
 */
export async function cleanupOAuthArtifacts(
  db: ReturnType<typeof getDb>,
  now = new Date(),
): Promise<{ authRequests: number; codes: number; tokens: number; clients: number; rateLimits: number }> {
  const shortCutoff = new Date(now.getTime() - 60 * 60 * 1000).toISOString();
  const tokenCutoff = new Date(now.getTime() - 24 * 60 * 60 * 1000).toISOString();
  const unusedClientCutoff = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000).toISOString();
  const rateLimitCutoff = new Date(now.getTime() - 2 * 60 * 60 * 1000).toISOString();
  const nowIso = now.toISOString();

  const countOf = (res: unknown): number =>
    (Array.isArray(res) ? res : (res as { rows?: unknown[] }).rows ?? []).length;

  const [authReqs, codes, tokens, clients, rateLimits] = await Promise.all([
    db.execute(sql`DELETE FROM oauth_auth_requests WHERE expires_at < ${shortCutoff}::timestamptz RETURNING id`),
    db.execute(sql`DELETE FROM oauth_codes WHERE expires_at < ${shortCutoff}::timestamptz RETURNING id`),
    db.execute(sql`DELETE FROM oauth_tokens WHERE expires_at < ${tokenCutoff}::timestamptz AND (revoked_at IS NOT NULL OR kind = 'access') RETURNING id`),
    db.execute(sql`DELETE FROM oauth_clients c
      WHERE c.created_at < ${unusedClientCutoff}::timestamptz
        AND NOT EXISTS (SELECT 1 FROM oauth_grants g WHERE g.client_id = c.id)
        AND NOT EXISTS (SELECT 1 FROM oauth_auth_requests r WHERE r.client_id = c.id AND r.expires_at > ${nowIso}::timestamptz)
      RETURNING c.id`),
    db.execute(sql`DELETE FROM oauth_rate_limits WHERE updated_at < ${rateLimitCutoff}::timestamptz RETURNING bucket_key`),
  ]);

  return {
    authRequests: countOf(authReqs),
    codes: countOf(codes),
    tokens: countOf(tokens),
    clients: countOf(clients),
    rateLimits: countOf(rateLimits),
  };
}

/** Kept as a no-op export for tests that reset cleanup state between runs. */
export function resetOAuthCleanupForTests(): void {
  // No in-process interval state remains; cleanup runs in background-worker sweeps.
}
