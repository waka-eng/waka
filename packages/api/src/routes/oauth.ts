/**
 * OAuth 2.1 Discovery + Authorization Server routes for Hosted Remote MCP (`/mcp`).
 *
 * Discovery (`createOAuthDiscoveryRoutes`, mounted at root):
 *   - GET /.well-known/oauth-protected-resource
 *   - GET /.well-known/oauth-protected-resource/mcp
 *   - GET /.well-known/oauth-authorization-server
 *
 * Authorization Server (`createOAuthRoutes`, mounted at `/api/oauth`):
 *   - POST   /api/oauth/register                  DCR (RFC 7591), rate-limited
 *   - GET    /api/oauth/authorize                 Validate OAuth request → redirect to `/connect/authorize`
 *   - GET    /api/oauth/authorize/request/:id     Consent screen metadata (human cookie/session)
 *   - POST   /api/oauth/authorize/decision        Approve/deny consent (cookie-only `humanSessionsOnly`)
 *   - POST   /api/oauth/token                     Code + PKCE S256 or rotating refresh token exchange
 *   - POST   /api/oauth/revoke                    RFC 7009 token revocation
 *   - GET    /api/oauth/grants                    List connected OAuth tools for Settings → Connect
 *   - DELETE /api/oauth/grants/:grantId           Disconnect an OAuth tool immediately
 */
import { and, desc, eq, gt, isNull } from 'drizzle-orm';
import { Hono, type Context, type MiddlewareHandler } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { z } from 'zod';

import {
  oauthAuthRequests,
  oauthClients,
  oauthCodes,
  oauthGrants,
  oauthTokens,
  profiles,
} from '../db/index.js';
import { getDb } from '../lib/db.js';
import { readRequestOrigin, resolveLoginSource } from '../lib/login-throttle.js';
import { humanSessionsOnly, requireAuth, type AuthEnv } from '../lib/middleware.js';
import {
  isValidCodeChallenge,
  looksLikeOAuthAccessToken,
  looksLikeOAuthRefreshToken,
  MAX_OAUTH_GRANTS_PER_PROFILE,
  mcpResourceUrl,
  mintOAuthCode,
  mintOAuthToken,
  normalizeMcpResource,
  OAUTH_ACCESS_TOKEN_TTL_SECONDS,
  OAUTH_AUTH_REQUEST_TTL_SECONDS,
  OAUTH_CODE_TTL_SECONDS,
  OAUTH_REFRESH_TOKEN_TTL_SECONDS,
  OAUTH_SUPPORTED_SCOPES,
  publicOriginForRequest,
  requestedAccessFromScope,
  revokeOAuthGrant,
  sanitizeClientName,
  scopeForAccess,
  validateRedirectUri,
  verifyPkceS256,
} from '../lib/oauth.js';
import {
  checkOAuthFailureBucket,
  OAUTH_AUTHZ_PER_CLIENT_10MIN,
  OAUTH_DCR_GLOBAL_HOUR,
  OAUTH_DCR_PER_HOST_HOUR,
  OAUTH_DCR_PER_SOURCE_HOUR,
  OAUTH_TOKEN_FAIL_PER_CLIENT_15MIN,
  OAUTH_TOKEN_PER_CLIENT_MINUTE,
  recordOAuthBucketFailure,
  reserveOAuthBucket,
} from '../lib/oauth-rate-limit.js';
import { hashSessionToken } from '../lib/session.js';

export interface OAuthRouteDependencies {
  getDatabase?: typeof getDb;
  authMiddleware?: MiddlewareHandler<AuthEnv>;
}

const UUID_SCHEMA = z.string().uuid();

function setPublicOAuthCors(c: Context): void {
  c.header('Access-Control-Allow-Origin', '*');
  c.header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  c.header('Access-Control-Allow-Headers', 'Content-Type, Authorization, Accept');
  c.header('Access-Control-Max-Age', '600');
}

function buildErrorRedirect(redirectUri: string, error: string, state: string | null, description?: string): string {
  const target = new URL(redirectUri);
  target.searchParams.set('error', error);
  if (description) target.searchParams.set('error_description', description);
  if (state) target.searchParams.set('state', state);
  return target.toString();
}

async function parseTokenRequestBody(c: Context): Promise<Record<string, string> | null> {
  const contentType = (c.req.header('content-type') ?? '').toLowerCase();
  if (contentType.includes('application/json')) {
    const raw = await c.req.json().catch(() => null);
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
    const out: Record<string, string> = {};
    for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
      if (typeof v === 'string') out[k] = v;
    }
    return out;
  }
  const body = await c.req.parseBody().catch(() => null);
  if (!body || typeof body !== 'object') return null;
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(body)) {
    if (typeof v === 'string') out[k] = v;
  }
  return out;
}

/** Root-level RFC 9728 & RFC 8414 metadata endpoints. */
export function createOAuthDiscoveryRoutes(): Hono {
  const routes = new Hono();

  const handleProtectedResource = (c: Context) => {
    setPublicOAuthCors(c);
    const origin = publicOriginForRequest(c);
    return c.json({
      resource: mcpResourceUrl(origin),
      authorization_servers: [origin],
      scopes_supported: [...OAUTH_SUPPORTED_SCOPES],
      bearer_methods_supported: ['header'],
      resource_name: 'WAKA',
    });
  };

  const handleAuthServer = (c: Context) => {
    setPublicOAuthCors(c);
    const origin = publicOriginForRequest(c);
    return c.json({
      issuer: origin,
      authorization_endpoint: `${origin}/api/oauth/authorize`,
      token_endpoint: `${origin}/api/oauth/token`,
      registration_endpoint: `${origin}/api/oauth/register`,
      revocation_endpoint: `${origin}/api/oauth/revoke`,
      scopes_supported: [...OAUTH_SUPPORTED_SCOPES],
      response_types_supported: ['code'],
      grant_types_supported: ['authorization_code', 'refresh_token'],
      code_challenge_methods_supported: ['S256'],
      token_endpoint_auth_methods_supported: ['none'],
      revocation_endpoint_auth_methods_supported: ['none'],
    });
  };

  routes.options('/.well-known/oauth-protected-resource', (c) => {
    setPublicOAuthCors(c);
    return c.body(null, 204);
  });
  routes.options('/.well-known/oauth-protected-resource/mcp', (c) => {
    setPublicOAuthCors(c);
    return c.body(null, 204);
  });
  routes.options('/.well-known/oauth-authorization-server', (c) => {
    setPublicOAuthCors(c);
    return c.body(null, 204);
  });

  routes.get('/.well-known/oauth-protected-resource', handleProtectedResource);
  routes.get('/.well-known/oauth-protected-resource/mcp', handleProtectedResource);
  routes.get('/.well-known/oauth-authorization-server', handleAuthServer);

  return routes;
}

const registerSchema = z
  .object({
    client_name: z.string().max(200).optional(),
    redirect_uris: z.array(z.string()).min(1).max(5),
    grant_types: z.array(z.string()).max(5).optional(),
    response_types: z.array(z.string()).max(5).optional(),
    token_endpoint_auth_method: z.string().optional(),
    scope: z.string().max(200).optional(),
  })
  .passthrough();

const decisionSchema = z
  .object({
    requestId: z.string().uuid(),
    allow: z.boolean(),
    access: z.enum(['read_only', 'read_capture']).optional(),
  })
  .strict();

export function createOAuthRoutes(deps: OAuthRouteDependencies = {}): Hono<AuthEnv> {
  const routes = new Hono<AuthEnv>();
  const getDatabase = deps.getDatabase ?? getDb;
  const authMiddleware = deps.authMiddleware ?? requireAuth;

  // CORS preflight for browser/public OAuth client calls (DCR, token, revoke)
  for (const path of ['/register', '/token', '/revoke']) {
    routes.options(path, (c) => {
      setPublicOAuthCors(c);
      return c.body(null, 204);
    });
  }

  // -------------------------------------------------------------------------
  // POST /api/oauth/register — Dynamic Client Registration (RFC 7591)
  // -------------------------------------------------------------------------
  routes.post(
    '/register',
    bodyLimit({
      maxSize: 4096,
      onError: (c) => c.json({ error: 'invalid_client_metadata', error_description: 'Request too large' }, 413),
    }),
    async (c) => {
      setPublicOAuthCors(c);
      const raw = await c.req.json().catch(() => null);
      const parsed = registerSchema.safeParse(raw);
      if (!parsed.success) {
        return c.json(
          { error: 'invalid_client_metadata', error_description: 'redirect_uris must be an array of 1 to 5 URLs' },
          400,
        );
      }

      if (parsed.data.token_endpoint_auth_method && parsed.data.token_endpoint_auth_method !== 'none') {
        return c.json(
          { error: 'invalid_client_metadata', error_description: 'Only public PKCE clients (token_endpoint_auth_method=none) are supported' },
          400,
        );
      }

      const validatedUris: string[] = [];
      let primaryHost = '';
      let primaryProtocol = '';
      for (const candidate of parsed.data.redirect_uris) {
        const checked = validateRedirectUri(candidate);
        if (!checked) {
          return c.json(
            { error: 'invalid_redirect_uri', error_description: 'Redirect URI must be a public https URL, loopback URL, or supported editor scheme' },
            400,
          );
        }
        const protocol = new URL(checked.uri).protocol;
        if (!primaryHost) {
          primaryHost = checked.host;
          primaryProtocol = protocol;
        } else if (checked.host !== primaryHost || protocol !== primaryProtocol) {
          // Security review (2027-01-02, C1): every registered callback URI
          // must share one host and scheme so `clientHost` shown on the
          // consent screen and in Settings can never be spoofed by index 0.
          return c.json(
            { error: 'invalid_redirect_uri', error_description: 'All redirect_uris must share the same host and scheme' },
            400,
          );
        }
        if (!validatedUris.includes(checked.uri)) validatedUris.push(checked.uri);
      }

      const db = getDatabase();
      const source = resolveLoginSource(readRequestOrigin(c));

      // Three layered durable rate limits ordered most-specific -> global so
      // rejected per-source or per-host bursts never burn the global hourly
      // registration budget for legitimate clients (security review, H4).
      if (source) {
        const sourceLimit = await reserveOAuthBucket(db, 'dcr_source', source, OAUTH_DCR_PER_SOURCE_HOUR, 3600);
        if (!sourceLimit.allowed) {
          c.header('Retry-After', String(sourceLimit.retryAfter));
          return c.json({ error: 'temporarily_unavailable', error_description: 'Too many client registrations from this address.' }, 429);
        }
      }
      const hostLimit = await reserveOAuthBucket(db, 'dcr_host', primaryHost, OAUTH_DCR_PER_HOST_HOUR, 3600);
      if (!hostLimit.allowed) {
        c.header('Retry-After', String(hostLimit.retryAfter));
        return c.json({ error: 'temporarily_unavailable', error_description: 'Too many registrations for this client host.' }, 429);
      }
      const globalLimit = await reserveOAuthBucket(db, 'dcr_global', 'all', OAUTH_DCR_GLOBAL_HOUR, 3600);
      if (!globalLimit.allowed) {
        c.header('Retry-After', String(globalLimit.retryAfter));
        return c.json({ error: 'temporarily_unavailable', error_description: 'Too many client registrations. Try again later.' }, 429);
      }

      const clientName = sanitizeClientName(parsed.data.client_name, primaryHost);
      const [created] = await db
        .insert(oauthClients)
        .values({
          clientName,
          clientHost: primaryHost,
          redirectUris: validatedUris,
          tokenEndpointAuthMethod: 'none',
        })
        .returning({ id: oauthClients.id, createdAt: oauthClients.createdAt });

      return c.json(
        {
          client_id: created!.id,
          client_name: clientName,
          redirect_uris: validatedUris,
          grant_types: ['authorization_code', 'refresh_token'],
          response_types: ['code'],
          token_endpoint_auth_method: 'none',
          client_id_issued_at: Math.floor(created!.createdAt.getTime() / 1000),
        },
        201,
      );
    },
  );

  // -------------------------------------------------------------------------
  // GET /api/oauth/authorize — Validate OAuth parameters → SPA consent screen
  // -------------------------------------------------------------------------
  routes.get('/authorize', async (c) => {
    const clientId = (c.req.query('client_id') ?? '').trim();
    const redirectUri = (c.req.query('redirect_uri') ?? '').trim();
    const responseType = (c.req.query('response_type') ?? '').trim();
    const codeChallenge = (c.req.query('code_challenge') ?? '').trim();
    const codeChallengeMethod = (c.req.query('code_challenge_method') ?? '').trim();
    const state = (c.req.query('state') ?? '').slice(0, 512) || null;
    const rawScope = (c.req.query('scope') ?? '').slice(0, 200);
    const rawResource = c.req.query('resource');

    // RFC 6749 §4.1.2.1: never redirect before client_id and redirect_uri are verified!
    if (!UUID_SCHEMA.safeParse(clientId).success || !redirectUri) {
      return c.json({ error: 'invalid_request', error_description: 'Valid client_id and redirect_uri are required' }, 400);
    }

    const db = getDatabase();
    const [client] = await db
      .select({
        id: oauthClients.id,
        clientName: oauthClients.clientName,
        clientHost: oauthClients.clientHost,
        redirectUris: oauthClients.redirectUris,
      })
      .from(oauthClients)
      .where(eq(oauthClients.id, clientId))
      .limit(1);

    if (!client || !client.redirectUris.includes(redirectUri)) {
      return c.json({ error: 'invalid_request', error_description: 'Unknown client_id or unregistered redirect_uri' }, 400);
    }

    const authzLimit = await reserveOAuthBucket(db, 'authz_client', client.id, OAUTH_AUTHZ_PER_CLIENT_10MIN, 600);
    if (!authzLimit.allowed) {
      c.header('Retry-After', String(authzLimit.retryAfter));
      return c.redirect(buildErrorRedirect(redirectUri, 'temporarily_unavailable', state, 'Too many authorization requests'), 302);
    }

    if (responseType !== 'code') {
      return c.redirect(buildErrorRedirect(redirectUri, 'unsupported_response_type', state, 'Only response_type=code is supported'), 302);
    }

    if (codeChallengeMethod !== 'S256' || !isValidCodeChallenge(codeChallenge)) {
      return c.redirect(buildErrorRedirect(redirectUri, 'invalid_request', state, 'PKCE S256 code_challenge is required'), 302);
    }

    const origin = publicOriginForRequest(c);
    const resource = normalizeMcpResource(rawResource, origin);
    if (!resource) {
      return c.redirect(buildErrorRedirect(redirectUri, 'invalid_target', state, 'Unsupported resource indicator'), 302);
    }

    const requestedAccess = requestedAccessFromScope(rawScope);
    const normalizedScope = scopeForAccess(requestedAccess);
    const expiresAt = new Date(Date.now() + OAUTH_AUTH_REQUEST_TTL_SECONDS * 1000);

    const [created] = await db
      .insert(oauthAuthRequests)
      .values({
        clientId: client.id,
        redirectUri,
        codeChallenge,
        codeChallengeMethod: 'S256',
        scope: normalizedScope,
        resource,
        state,
        expiresAt,
      })
      .returning({ id: oauthAuthRequests.id });

    const webOrigin = publicOriginForRequest(c);
    return c.redirect(`${webOrigin}/connect/authorize?request=${encodeURIComponent(created!.id)}`, 302);
  });

  // -------------------------------------------------------------------------
  // GET /api/oauth/authorize/request/:requestId — Consent screen details
  // -------------------------------------------------------------------------
  routes.get('/authorize/request/:requestId', authMiddleware, humanSessionsOnly, async (c) => {
    const requestId = c.req.param('requestId');
    if (!UUID_SCHEMA.safeParse(requestId).success) {
      return c.json({ error: 'Invalid authorization request' }, 400);
    }
    const db = getDatabase();
    const now = new Date();
    const [row] = await db
      .select({
        id: oauthAuthRequests.id,
        scope: oauthAuthRequests.scope,
        redirectUri: oauthAuthRequests.redirectUri,
        expiresAt: oauthAuthRequests.expiresAt,
        clientName: oauthClients.clientName,
        clientHost: oauthClients.clientHost,
      })
      .from(oauthAuthRequests)
      .innerJoin(oauthClients, eq(oauthClients.id, oauthAuthRequests.clientId))
      .where(
        and(
          eq(oauthAuthRequests.id, requestId),
          isNull(oauthAuthRequests.consumedAt),
          gt(oauthAuthRequests.expiresAt, now),
        ),
      )
      .limit(1);

    if (!row) {
      return c.json({ error: 'Authorization request expired or already used' }, 404);
    }

    const verifiedRedirect = validateRedirectUri(row.redirectUri);
    if (!verifiedRedirect) {
      return c.json({ error: 'Authorization request has an invalid redirect URI' }, 400);
    }

    return c.json({
      request: {
        id: row.id,
        clientName: row.clientName,
        clientHost: verifiedRedirect.host,
        requestedAccess: requestedAccessFromScope(row.scope),
        expiresAt: row.expiresAt.toISOString(),
      },
    });
  });

  // -------------------------------------------------------------------------
  // POST /api/oauth/authorize/decision — Interactive cookie-only consent
  // -------------------------------------------------------------------------
  routes.post(
    '/authorize/decision',
    bodyLimit({ maxSize: 1024, onError: (c) => c.json({ error: 'Request too large' }, 413) }),
    authMiddleware,
    humanSessionsOnly,
    async (c) => {
      // Interactive browser approval only: reject Bearer tokens so no CLI/MCP
      // credential can ever self-approve a fresh OAuth grant without the user.
      if (c.req.header('authorization')) {
        return c.json({ error: 'Interactive browser session required to approve access' }, 403);
      }

      const raw = await c.req.json().catch(() => null);
      const parsed = decisionSchema.safeParse(raw);
      if (!parsed.success) {
        return c.json({ error: 'Invalid authorization decision' }, 400);
      }

      const db = getDatabase();
      const session = c.get('session');
      const now = new Date();

      const result = await db.transaction(async (tx) => {
        const [reqRow] = await tx
          .update(oauthAuthRequests)
          .set({ consumedAt: now })
          .where(
            and(
              eq(oauthAuthRequests.id, parsed.data.requestId),
              isNull(oauthAuthRequests.consumedAt),
              gt(oauthAuthRequests.expiresAt, now),
            ),
          )
          .returning();

        if (!reqRow) return { ok: false as const, status: 404 as const, error: 'Authorization request expired or already used' };

        if (!parsed.data.allow) {
          return {
            ok: true as const,
            redirectTo: buildErrorRedirect(reqRow.redirectUri, 'access_denied', reqRow.state, 'The user declined the connection'),
          };
        }

        const [client] = await tx
          .select({ id: oauthClients.id, clientName: oauthClients.clientName, clientHost: oauthClients.clientHost })
          .from(oauthClients)
          .where(eq(oauthClients.id, reqRow.clientId))
          .limit(1);
        if (!client) return { ok: false as const, status: 404 as const, error: 'Client no longer exists' };

        // Lock human profile row so concurrent consents cannot bypass MAX_OAUTH_GRANTS_PER_PROFILE.
        const [humanProfile] = await tx
          .select({ id: profiles.id })
          .from(profiles)
          .where(
            and(
              eq(profiles.id, session.profile.id),
              eq(profiles.accountId, session.profile.accountId),
              eq(profiles.type, 'human'),
            ),
          )
          .for('update');
        if (!humanProfile) return { ok: false as const, status: 404 as const, error: 'Profile not found' };

        const liveGrants = await tx
          .select({ id: oauthGrants.id })
          .from(oauthGrants)
          .where(and(eq(oauthGrants.profileId, humanProfile.id), isNull(oauthGrants.revokedAt)));
        if (liveGrants.length >= MAX_OAUTH_GRANTS_PER_PROFILE) {
          return {
            ok: false as const,
            status: 409 as const,
            error: `You can connect up to ${MAX_OAUTH_GRANTS_PER_PROFILE} tools. Disconnect one in Settings first.`,
          };
        }

        const verifiedRedirect = validateRedirectUri(reqRow.redirectUri);
        if (!verifiedRedirect) {
          return { ok: false as const, status: 400 as const, error: 'Authorization request has an invalid redirect URI' };
        }

        // Default to safest read_only unless the user explicitly opted into read_capture.
        const access = parsed.data.access ?? 'read_only';
        const [grant] = await tx
          .insert(oauthGrants)
          .values({
            profileId: humanProfile.id,
            clientId: client.id,
            clientName: client.clientName,
            clientHost: verifiedRedirect.host,
            access,
            resource: reqRow.resource,
          })
          .returning({ id: oauthGrants.id });

        await tx.update(oauthClients).set({ lastUsedAt: now }).where(eq(oauthClients.id, client.id));

        const { code, codeHash } = await mintOAuthCode();
        await tx.insert(oauthCodes).values({
          codeHash,
          grantId: grant!.id,
          clientId: client.id,
          redirectUri: reqRow.redirectUri,
          codeChallenge: reqRow.codeChallenge,
          resource: reqRow.resource,
          expiresAt: new Date(now.getTime() + OAUTH_CODE_TTL_SECONDS * 1000),
        });

        const redirectUrl = new URL(reqRow.redirectUri);
        redirectUrl.searchParams.set('code', code);
        if (reqRow.state) redirectUrl.searchParams.set('state', reqRow.state);

        return { ok: true as const, redirectTo: redirectUrl.toString() };
      });

      if (!result.ok) return c.json({ error: result.error }, result.status);
      return c.json({ redirectTo: result.redirectTo });
    },
  );

  // -------------------------------------------------------------------------
  // POST /api/oauth/token — Code + PKCE S256 or rotating Refresh Token
  // -------------------------------------------------------------------------
  routes.post(
    '/token',
    bodyLimit({
      maxSize: 4096,
      onError: (c) => c.json({ error: 'invalid_request', error_description: 'Request too large' }, 413),
    }),
    async (c) => {
      setPublicOAuthCors(c);
      const body = await parseTokenRequestBody(c);
      if (!body) {
        return c.json({ error: 'invalid_request', error_description: 'Malformed token request body' }, 400);
      }

      const grantType = body.grant_type ?? '';
      if (grantType !== 'authorization_code' && grantType !== 'refresh_token') {
        return c.json(
          { error: 'unsupported_grant_type', error_description: 'Only authorization_code and refresh_token grant types are supported' },
          400,
        );
      }

      const clientId = (body.client_id ?? '').trim();
      const db = getDatabase();
      const origin = publicOriginForRequest(c);
      const source = resolveLoginSource(readRequestOrigin(c));

      const enforceTokenRateLimits = async (rateKey: string) => {
        const callLimit = await reserveOAuthBucket(db, 'token_client', rateKey, OAUTH_TOKEN_PER_CLIENT_MINUTE, 60);
        if (!callLimit.allowed) {
          c.header('Retry-After', String(callLimit.retryAfter));
          return c.json({ error: 'temporarily_unavailable', error_description: 'Too many token requests' }, 429);
        }
        const failLimit = await checkOAuthFailureBucket(db, 'token_fail', rateKey, OAUTH_TOKEN_FAIL_PER_CLIENT_15MIN, 900);
        if (!failLimit.allowed) {
          c.header('Retry-After', String(failLimit.retryAfter));
          return c.json({ error: 'temporarily_unavailable', error_description: 'Too many failed token attempts' }, 429);
        }
        return null;
      };

      const verifyRegisteredClient = async (id: string): Promise<boolean> => {
        if (!UUID_SCHEMA.safeParse(id).success) return false;
        const [known] = await db
          .select({ id: oauthClients.id })
          .from(oauthClients)
          .where(eq(oauthClients.id, id))
          .limit(1);
        return Boolean(known);
      };

      const fail = async (rateKey: string, error: string, description: string, status: 400 | 401 = 400) => {
        await recordOAuthBucketFailure(db, 'token_fail', rateKey, 900);
        return c.json({ error, error_description: description }, status);
      };

      if (grantType === 'authorization_code') {
        const code = (body.code ?? '').trim();
        const codeVerifier = (body.code_verifier ?? '').trim();
        const redirectUri = (body.redirect_uri ?? '').trim();
        if (!code || !codeVerifier || !redirectUri || !UUID_SCHEMA.safeParse(clientId).success) {
          return c.json(
            { error: 'invalid_request', error_description: 'code, code_verifier, redirect_uri, and client_id are required' },
            400,
          );
        }
        // Security review (2027-01-02, H4): verify client_id exists before
        // creating per-client rate-limit rows so forged UUIDs cannot bloat
        // oauth_rate_limits or trigger a shared 'anonymous' lockout.
        if (!(await verifyRegisteredClient(clientId))) {
          return c.json({ error: 'invalid_client', error_description: 'Unknown client_id' }, 400);
        }
        const rateBlocked = await enforceTokenRateLimits(clientId);
        if (rateBlocked) return rateBlocked;

        const requestedResource = normalizeMcpResource(body.resource, origin);
        if (!requestedResource) {
          return fail(clientId, 'invalid_target', 'Unsupported resource indicator');
        }

        const codeHash = await hashSessionToken(code);
        // Atomic single-use claim: concurrent replays see no row.
        const [codeRow] = await db
          .delete(oauthCodes)
          .where(eq(oauthCodes.codeHash, codeHash))
          .returning();

        const now = new Date();
        if (
          !codeRow ||
          codeRow.expiresAt.getTime() <= now.getTime() ||
          codeRow.clientId !== clientId ||
          codeRow.redirectUri !== redirectUri ||
          codeRow.resource !== requestedResource ||
          !verifyPkceS256(codeVerifier, codeRow.codeChallenge)
        ) {
          return fail(clientId, 'invalid_grant', 'Invalid or expired authorization code');
        }

        const [grant] = await db
          .select({ id: oauthGrants.id, access: oauthGrants.access, resource: oauthGrants.resource, revokedAt: oauthGrants.revokedAt })
          .from(oauthGrants)
          .where(eq(oauthGrants.id, codeRow.grantId))
          .limit(1);
        if (!grant || grant.revokedAt !== null) {
          return fail(clientId, 'invalid_grant', 'Connection has been revoked');
        }

        const accessMint = await mintOAuthToken('access');
        const refreshMint = await mintOAuthToken('refresh');

        await db.insert(oauthTokens).values([
          {
            grantId: grant.id,
            kind: 'access',
            tokenHash: accessMint.tokenHash,
            resource: grant.resource,
            expiresAt: new Date(now.getTime() + OAUTH_ACCESS_TOKEN_TTL_SECONDS * 1000),
          },
          {
            grantId: grant.id,
            kind: 'refresh',
            tokenHash: refreshMint.tokenHash,
            resource: grant.resource,
            expiresAt: new Date(now.getTime() + OAUTH_REFRESH_TOKEN_TTL_SECONDS * 1000),
          },
        ]);

        return c.json({
          access_token: accessMint.token,
          token_type: 'Bearer',
          expires_in: OAUTH_ACCESS_TOKEN_TTL_SECONDS,
          refresh_token: refreshMint.token,
          scope: scopeForAccess(grant.access),
        });
      }

      if (grantType === 'refresh_token') {
        const refreshToken = (body.refresh_token ?? '').trim();
        if (!looksLikeOAuthRefreshToken(refreshToken)) {
          return c.json({ error: 'invalid_grant', error_description: 'Invalid refresh token' }, 400);
        }

        if (clientId && !(await verifyRegisteredClient(clientId))) {
          return c.json({ error: 'invalid_client', error_description: 'Unknown client_id' }, 400);
        }

        const tokenHash = await hashSessionToken(refreshToken);
        const rateKey = clientId || (source ? `src:${source}` : `tok:${tokenHash.slice(0, 16)}`);
        const rateBlocked = await enforceTokenRateLimits(rateKey);
        if (rateBlocked) return rateBlocked;

        const requestedResource = normalizeMcpResource(body.resource, origin);
        if (!requestedResource) {
          return fail(rateKey, 'invalid_target', 'Unsupported resource indicator');
        }

        const now = new Date();

        const exchange = await db.transaction(async (tx) => {
          const [tokenRow] = await tx
            .select({
              id: oauthTokens.id,
              grantId: oauthTokens.grantId,
              resource: oauthTokens.resource,
              expiresAt: oauthTokens.expiresAt,
              rotatedAt: oauthTokens.rotatedAt,
              revokedAt: oauthTokens.revokedAt,
              grantClientId: oauthGrants.clientId,
              grantAccess: oauthGrants.access,
              grantRevokedAt: oauthGrants.revokedAt,
            })
            .from(oauthTokens)
            .innerJoin(oauthGrants, eq(oauthGrants.id, oauthTokens.grantId))
            .where(and(eq(oauthTokens.tokenHash, tokenHash), eq(oauthTokens.kind, 'refresh')))
            .for('update');

          if (!tokenRow) return { ok: false as const, reason: 'Invalid refresh token' };

          // Refresh token reuse detection (OAuth 2.1 §4.3.1): if this refresh
          // token was ALREADY rotated, assume theft and revoke the entire grant!
          if (tokenRow.rotatedAt !== null) {
            await tx.update(oauthGrants).set({ revokedAt: now }).where(eq(oauthGrants.id, tokenRow.grantId));
            await tx.update(oauthTokens).set({ revokedAt: now }).where(and(eq(oauthTokens.grantId, tokenRow.grantId), isNull(oauthTokens.revokedAt)));
            return { ok: false as const, reason: 'Refresh token reuse detected; connection revoked' };
          }

          if (
            tokenRow.revokedAt !== null ||
            tokenRow.grantRevokedAt !== null ||
            tokenRow.expiresAt.getTime() <= now.getTime() ||
            tokenRow.resource !== requestedResource ||
            (clientId && tokenRow.grantClientId !== clientId)
          ) {
            return { ok: false as const, reason: 'Refresh token expired or revoked' };
          }

          await tx.update(oauthTokens).set({ rotatedAt: now }).where(eq(oauthTokens.id, tokenRow.id));

          const accessMint = await mintOAuthToken('access');
          const refreshMint = await mintOAuthToken('refresh');

          await tx.insert(oauthTokens).values([
            {
              grantId: tokenRow.grantId,
              kind: 'access',
              tokenHash: accessMint.tokenHash,
              resource: tokenRow.resource,
              expiresAt: new Date(now.getTime() + OAUTH_ACCESS_TOKEN_TTL_SECONDS * 1000),
            },
            {
              grantId: tokenRow.grantId,
              kind: 'refresh',
              tokenHash: refreshMint.tokenHash,
              resource: tokenRow.resource,
              expiresAt: new Date(now.getTime() + OAUTH_REFRESH_TOKEN_TTL_SECONDS * 1000),
            },
          ]);

          return {
            ok: true as const,
            accessToken: accessMint.token,
            refreshToken: refreshMint.token,
            scope: scopeForAccess(tokenRow.grantAccess),
          };
        });

        if (!exchange.ok) return fail(rateKey, 'invalid_grant', exchange.reason);

        return c.json({
          access_token: exchange.accessToken,
          token_type: 'Bearer',
          expires_in: OAUTH_ACCESS_TOKEN_TTL_SECONDS,
          refresh_token: exchange.refreshToken,
          scope: exchange.scope,
        });
      }

      return c.json({ error: 'unsupported_grant_type', error_description: 'Only authorization_code and refresh_token grant types are supported' }, 400);
    },
  );

  // -------------------------------------------------------------------------
  // POST /api/oauth/revoke — RFC 7009 revocation
  // -------------------------------------------------------------------------
  routes.post(
    '/revoke',
    bodyLimit({ maxSize: 2048, onError: (c) => c.json({ error: 'invalid_request' }, 413) }),
    async (c) => {
      setPublicOAuthCors(c);
      const body = await parseTokenRequestBody(c);
      const token = (body?.token ?? '').trim();
      if (looksLikeOAuthAccessToken(token) || looksLikeOAuthRefreshToken(token)) {
        const db = getDatabase();
        const tokenHash = await hashSessionToken(token);
        const [found] = await db
          .select({ grantId: oauthTokens.grantId })
          .from(oauthTokens)
          .where(eq(oauthTokens.tokenHash, tokenHash))
          .limit(1);
        if (found) await revokeOAuthGrant(db, found.grantId);
      }
      // RFC 7009 §2.2: always return 200 regardless of whether token existed.
      return c.json({ ok: true });
    },
  );

  // -------------------------------------------------------------------------
  // GET /api/oauth/grants & DELETE /api/oauth/grants/:grantId — Settings UI
  // -------------------------------------------------------------------------
  routes.get('/grants', authMiddleware, humanSessionsOnly, async (c) => {
    const db = getDatabase();
    const session = c.get('session');
    const rows = await db
      .select({
        id: oauthGrants.id,
        clientName: oauthGrants.clientName,
        clientHost: oauthGrants.clientHost,
        access: oauthGrants.access,
        createdAt: oauthGrants.createdAt,
        lastUsedAt: oauthGrants.lastUsedAt,
        revokedAt: oauthGrants.revokedAt,
      })
      .from(oauthGrants)
      .where(and(eq(oauthGrants.profileId, session.profile.id), isNull(oauthGrants.revokedAt)))
      .orderBy(desc(oauthGrants.createdAt));

    return c.json({
      grants: rows.map((row) => ({
        id: row.id,
        clientName: row.clientName,
        clientHost: row.clientHost,
        access: row.access,
        createdAt: row.createdAt.toISOString(),
        lastUsedAt: row.lastUsedAt?.toISOString() ?? null,
        revokedAt: row.revokedAt?.toISOString() ?? null,
      })),
    });
  });

  routes.delete('/grants/:grantId', authMiddleware, humanSessionsOnly, async (c) => {
    const grantId = c.req.param('grantId');
    if (!UUID_SCHEMA.safeParse(grantId).success) {
      return c.json({ error: 'Invalid connection id' }, 400);
    }
    const db = getDatabase();
    const session = c.get('session');
    const revoked = await revokeOAuthGrant(db, grantId, session.profile.id);
    if (!revoked) return c.json({ error: 'Connection not found' }, 404);
    return c.json({ ok: true });
  });

  return routes;
}
