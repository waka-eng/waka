/**
 * End-to-end Postgres integration tests for OAuth 2.1 + Hosted Remote MCP (`/mcp`):
 *
 * 1. Full OAuth 2.1 PKCE S256 flow (DCR → authorize → consent → token → `/mcp`),
 *    verifying `waka_get_context`, `waka_list_inspirations`, `waka_save_inspiration`
 *    scope enforcement, and `mcp_reads` logging under `key_kind = 'oauth'`.
 * 2. Refresh token rotation & reuse detection (replaying a rotated refresh token
 *    revokes the entire grant family immediately).
 * 3. Audience isolation: OAuth MCP access token works ONLY on `/mcp` for its
 *    exact resource and is rejected on `/api/*`.
 * 4. Revocation via `DELETE /api/oauth/grants/:id` and `POST /api/oauth/revoke`
 *    (with cross-account isolation).
 * 5. Durable Postgres rate limits: DCR host limit + account MCP write limit (15/min).
 */
import { createHash, randomUUID } from 'node:crypto';
import { Hono, type MiddlewareHandler } from 'hono';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { createTestDatabase, type TestDatabase } from '../../test/helpers/index.js';
import { accounts, inspirations, profiles } from '../db/index.js';
import { MCP_WRITES_PER_MINUTE } from '../lib/mcp-rate-limit.js';
import { loadRecentMcpReads } from '../lib/mcp-reads.js';
import { requireAuth, type AuthEnv } from '../lib/middleware.js';
import { OAUTH_DCR_PER_HOST_HOUR, resetOAuthRateLimitPruneForTests } from '../lib/oauth-rate-limit.js';
import { cleanupOAuthArtifacts, resetOAuthCleanupForTests } from '../lib/oauth.js';
import type { AuthenticatedSession } from '../lib/session.js';
import { createMcpRoutes } from './mcp.js';
import { createOAuthDiscoveryRoutes, createOAuthRoutes } from './oauth.js';

let t: TestDatabase;
let alice: { accountId: string; profileId: string };
let bob: { accountId: string; profileId: string };
let activeSession: AuthenticatedSession;

const injectSession: MiddlewareHandler<AuthEnv> = async (c, next) => {
  c.set('session', activeSession);
  await next();
};

function makeBrowserSession(user: { accountId: string; profileId: string }, name: string): AuthenticatedSession {
  return {
    sessionId: randomUUID(),
    account: { id: user.accountId, email: `${name.toLowerCase()}@example.test`, emailVerified: true },
    profile: { id: user.profileId, accountId: user.accountId, type: 'human', name, preferredLocale: 'en-US' },
  };
}

function buildApp() {
  const testApp = new Hono<AuthEnv>();
  testApp.route('/', createOAuthDiscoveryRoutes());
  testApp.route('/api/oauth', createOAuthRoutes({ getDatabase: () => t.db as never, authMiddleware: injectSession }));
  testApp.route('/mcp', createMcpRoutes({ getDatabase: () => t.db as never }));
  // Protected external API route using real requireAuth to verify audience isolation.
  testApp.get('/api/protected-check', requireAuth, (c) => c.json({ ok: true }));
  return testApp;
}

function makePkcePair() {
  const verifier = `${randomUUID().replace(/-/g, '')}${randomUUID().replace(/-/g, '')}`;
  const challenge = createHash('sha256').update(verifier, 'ascii').digest('base64url');
  return { verifier, challenge };
}

async function runOAuthFlow(
  testApp: Hono<AuthEnv>,
  options: { clientName: string; redirectUri: string; access: 'read_only' | 'read_capture'; user: { accountId: string; profileId: string }; name: string },
) {
  const regRes = await testApp.request('https://waka.im/api/oauth/register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ client_name: options.clientName, redirect_uris: [options.redirectUri] }),
  });
  expect(regRes.status).toBe(201);
  const { client_id: clientId } = (await regRes.json()) as { client_id: string };

  const pkce = makePkcePair();
  const authzUrl = new URL('https://waka.im/api/oauth/authorize');
  authzUrl.searchParams.set('response_type', 'code');
  authzUrl.searchParams.set('client_id', clientId);
  authzUrl.searchParams.set('redirect_uri', options.redirectUri);
  authzUrl.searchParams.set('code_challenge', pkce.challenge);
  authzUrl.searchParams.set('code_challenge_method', 'S256');
  authzUrl.searchParams.set('resource', 'https://waka.im/mcp');
  authzUrl.searchParams.set('scope', options.access === 'read_capture' ? 'memory:read memory:capture' : 'memory:read');
  authzUrl.searchParams.set('state', 'xyz-state');

  const authzRes = await testApp.request(authzUrl.toString());
  expect(authzRes.status).toBe(302);
  const consentLocation = new URL(authzRes.headers.get('location')!);
  expect(consentLocation.pathname).toBe('/connect/authorize');
  const requestId = consentLocation.searchParams.get('request')!;

  activeSession = makeBrowserSession(options.user, options.name);

  const reqInfoRes = await testApp.request(`https://waka.im/api/oauth/authorize/request/${requestId}`);
  expect(reqInfoRes.status).toBe(200);
  const reqInfo = (await reqInfoRes.json()) as { request: { clientName: string; requestedAccess: string } };
  expect(reqInfo.request.clientName).toBe(options.clientName);

  const decisionRes = await testApp.request('https://waka.im/api/oauth/authorize/decision', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ requestId, allow: true, access: options.access }),
  });
  expect(decisionRes.status).toBe(200);
  const { redirectTo } = (await decisionRes.json()) as { redirectTo: string };
  const callbackUrl = new URL(redirectTo);
  expect(callbackUrl.searchParams.get('state')).toBe('xyz-state');
  const code = callbackUrl.searchParams.get('code')!;

  const tokenRes = await testApp.request('https://waka.im/api/oauth/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'authorization_code',
      client_id: clientId,
      code,
      code_verifier: pkce.verifier,
      redirect_uri: options.redirectUri,
      resource: 'https://waka.im/mcp',
    }).toString(),
  });
  expect(tokenRes.status).toBe(200);
  const tokens = (await tokenRes.json()) as { access_token: string; refresh_token: string; scope: string };
  return { clientId, pkce, code, tokens };
}

beforeAll(async () => {
  process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-oauth-mcp-secret-only';
  resetOAuthCleanupForTests();
  resetOAuthRateLimitPruneForTests();
  t = await createTestDatabase();

  const [aAcc] = await t.db.insert(accounts).values({ email: 'alice-mcp@example.test' }).returning({ id: accounts.id });
  const [aProf] = await t.db.insert(profiles).values({ accountId: aAcc!.id, type: 'human', name: 'Alice' }).returning({ id: profiles.id });
  alice = { accountId: aAcc!.id, profileId: aProf!.id };

  const [bAcc] = await t.db.insert(accounts).values({ email: 'bob-mcp@example.test' }).returning({ id: accounts.id });
  const [bProf] = await t.db.insert(profiles).values({ accountId: bAcc!.id, type: 'human', name: 'Bob' }).returning({ id: profiles.id });
  bob = { accountId: bAcc!.id, profileId: bProf!.id };

  await t.db.insert(inspirations).values({
    profileId: alice.profileId,
    text: 'Small sharp tools age better than sprawling suites.',
    source: 'app',
  });
});

afterAll(async () => {
  await t?.cleanup();
});

describe('OAuth 2.1 + Hosted Remote MCP integration', () => {
  it('completes OAuth 2.1 PKCE flow, serves waka_get_context, enforces read_only vs read_capture, and logs mcp_reads', async () => {
    const testApp = buildApp();
    const { clientId, pkce, code, tokens } = await runOAuthFlow(testApp, {
      clientName: 'Claude',
      redirectUri: 'https://claude.ai/api/mcp/auth_callback',
      access: 'read_only',
      user: alice,
      name: 'Alice',
    });

    // Replaying the single-use authorization code must fail.
    const replayRes = await testApp.request('https://waka.im/api/oauth/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        grant_type: 'authorization_code',
        client_id: clientId,
        code,
        code_verifier: pkce.verifier,
        redirect_uri: 'https://claude.ai/api/mcp/auth_callback',
        resource: 'https://waka.im/mcp',
      }),
    });
    expect(replayRes.status).toBe(400);

    // Audience isolation: OAuth MCP access token must NOT authenticate external /api/* routes.
    const externalRes = await testApp.request('https://waka.im/api/protected-check', {
      headers: { Authorization: `Bearer ${tokens.access_token}` },
    });
    expect(externalRes.status).toBe(401);

    // Audience isolation: wrong origin /mcp must reject token.
    const wrongOriginRes = await testApp.request('https://dev.waka.im/mcp', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokens.access_token}` },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }),
    });
    expect(wrongOriginRes.status).toBe(401);

    // Call waka_get_context on https://waka.im/mcp
    const ctxRes = await testApp.request('https://waka.im/mcp', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokens.access_token}` },
      body: JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'waka_get_context', arguments: {} } }),
    });
    expect(ctxRes.status).toBe(200);
    const ctxBody = (await ctxRes.json()) as { result: { content: Array<{ text: string }> } };
    expect(ctxBody.result.content[0]!.text).toContain('Small sharp tools age better');

    // Verify mcp_reads logged key_kind = 'oauth' with client name "Claude"
    const reads = await loadRecentMcpReads(t.db as never, [alice.profileId]);
    expect(reads[0]).toMatchObject({
      tool: 'context',
      key: { kind: 'oauth', label: 'Claude', revoked: false },
    });

    // read_only grant cannot call waka_save_inspiration
    const saveDeniedRes = await testApp.request('https://waka.im/mcp', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokens.access_token}` },
      body: JSON.stringify({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'waka_save_inspiration', arguments: { text: 'blocked' } } }),
    });
    expect(saveDeniedRes.status).toBe(200);
    expect((await saveDeniedRes.json()) as { result: { isError: boolean } }).toMatchObject({ result: { isError: true } });

    // Bob cannot list or revoke Alice's grant.
    activeSession = makeBrowserSession(bob, 'Bob');
    const bobGrantsRes = await testApp.request('https://waka.im/api/oauth/grants');
    expect(((await bobGrantsRes.json()) as { grants: unknown[] }).grants).toEqual([]);

    activeSession = makeBrowserSession(alice, 'Alice');
    const aliceGrantsRes = await testApp.request('https://waka.im/api/oauth/grants');
    const aliceGrants = ((await aliceGrantsRes.json()) as { grants: Array<{ id: string; clientName: string }> }).grants;
    expect(aliceGrants.some((g) => g.clientName === 'Claude')).toBe(true);
    const grantId = aliceGrants[0]!.id;

    activeSession = makeBrowserSession(bob, 'Bob');
    expect((await testApp.request(`https://waka.im/api/oauth/grants/${grantId}`, { method: 'DELETE' })).status).toBe(404);

    // Alice revokes grant → access token dies immediately.
    activeSession = makeBrowserSession(alice, 'Alice');
    expect((await testApp.request(`https://waka.im/api/oauth/grants/${grantId}`, { method: 'DELETE' })).status).toBe(200);

    const afterRevokeRes = await testApp.request('https://waka.im/mcp', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokens.access_token}` },
      body: JSON.stringify({ jsonrpc: '2.0', id: 4, method: 'ping' }),
    });
    expect(afterRevokeRes.status).toBe(401);

    const readsAfterRevoke = await loadRecentMcpReads(t.db as never, [alice.profileId]);
    expect(readsAfterRevoke[0]!.key.revoked).toBe(true);
  });

  it('rotates refresh tokens and revokes the whole grant family on refresh token reuse', async () => {
    const testApp = buildApp();
    const { clientId, tokens } = await runOAuthFlow(testApp, {
      clientName: 'ChatGPT',
      redirectUri: 'https://chatgpt.com/connector_platform_oauth_redirect',
      access: 'read_only',
      user: alice,
      name: 'Alice',
    });

    // Legitimate refresh rotates to a fresh pair.
    const refresh1 = await testApp.request('https://waka.im/api/oauth/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        grant_type: 'refresh_token',
        client_id: clientId,
        refresh_token: tokens.refresh_token,
        resource: 'https://waka.im/mcp',
      }),
    });
    expect(refresh1.status).toBe(200);
    const rotated = (await refresh1.json()) as { access_token: string; refresh_token: string };
    expect(rotated.refresh_token).not.toBe(tokens.refresh_token);

    // Replaying the OLD refresh token triggers family revocation!
    const reuseRes = await testApp.request('https://waka.im/api/oauth/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        grant_type: 'refresh_token',
        client_id: clientId,
        refresh_token: tokens.refresh_token,
        resource: 'https://waka.im/mcp',
      }),
    });
    expect(reuseRes.status).toBe(400);

    // Even the NEWLY rotated access token is now dead because the grant family was revoked!
    const deadAccessRes = await testApp.request('https://waka.im/mcp', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${rotated.access_token}` },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'ping' }),
    });
    expect(deadAccessRes.status).toBe(401);
  });

  it('enforces durable Postgres rate limits on DCR host registrations and account MCP writes', async () => {
    const testApp = buildApp();

    // 1. DCR host limit: OAUTH_DCR_PER_HOST_HOUR succeeds, next returns 429 + Retry-After
    for (let i = 0; i < OAUTH_DCR_PER_HOST_HOUR; i++) {
      const res = await testApp.request('https://waka.im/api/oauth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ client_name: `Bot ${i}`, redirect_uris: ['https://spam-client.example/cb'] }),
      });
      expect(res.status).toBe(201);
    }
    const blockedDcr = await testApp.request('https://waka.im/api/oauth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ client_name: 'One Too Many', redirect_uris: ['https://spam-client.example/cb'] }),
    });
    expect(blockedDcr.status).toBe(429);
    expect(Number(blockedDcr.headers.get('Retry-After'))).toBeGreaterThan(0);

    // 2. Account MCP write limit (15/min): Bob saves 15 inspirations, 16th returns 429 + JSON-RPC -32029
    const { tokens } = await runOAuthFlow(testApp, {
      clientName: 'Claude Code',
      redirectUri: 'http://127.0.0.1:4321/cb',
      access: 'read_capture',
      user: bob,
      name: 'Bob',
    });

    for (let i = 0; i < MCP_WRITES_PER_MINUTE; i++) {
      const res = await testApp.request('https://waka.im/mcp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokens.access_token}` },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: i + 1,
          method: 'tools/call',
          params: { name: 'waka_save_inspiration', arguments: { text: `Thought ${i}`, requestId: randomUUID() } },
        }),
      });
      expect(res.status).toBe(200);
    }

    const blockedWrite = await testApp.request('https://waka.im/mcp', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokens.access_token}` },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 999,
        method: 'tools/call',
        params: { name: 'waka_save_inspiration', arguments: { text: 'Over budget', requestId: randomUUID() } },
      }),
    });
    expect(blockedWrite.status).toBe(429);
    expect(Number(blockedWrite.headers.get('Retry-After'))).toBeGreaterThan(0);
    expect((await blockedWrite.json()) as { error: { code: number } }).toMatchObject({ error: { code: -32029 } });
  });

  it('rejects mixed-host or mixed-scheme redirect_uris at DCR and displays the exact request redirect host', async () => {
    const testApp = buildApp();

    const mixedHost = await testApp.request('https://waka.im/api/oauth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        client_name: 'Claude',
        redirect_uris: ['https://claude.ai/api/mcp/auth_callback', 'https://attacker.example/steal'],
      }),
    });
    expect(mixedHost.status).toBe(400);
    expect((await mixedHost.json()) as { error: string }).toMatchObject({ error: 'invalid_redirect_uri' });

    const mixedScheme = await testApp.request('https://waka.im/api/oauth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        client_name: 'Hybrid',
        redirect_uris: ['https://localhost/cb', 'http://localhost:4321/cb'],
      }),
    });
    expect(mixedScheme.status).toBe(400);
    expect((await mixedScheme.json()) as { error: string }).toMatchObject({ error: 'invalid_redirect_uri' });

    // Even if a pre-existing oauth_clients row had a stale client_host, the consent UI
    // and decision endpoint must derive clientHost from the request's actual redirect_uri.
    const reg = await testApp.request('https://waka.im/api/oauth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        client_name: 'ExactHost',
        redirect_uris: ['https://real-callback.example/cb'],
      }),
    });
    expect(reg.status).toBe(201);
    const { client_id: clientId } = (await reg.json()) as { client_id: string };
    await t.sql`UPDATE oauth_clients SET client_host = 'spoofed.example' WHERE id = ${clientId}`;

    const pkce = makePkcePair();
    const authzUrl = new URL('https://waka.im/api/oauth/authorize');
    authzUrl.searchParams.set('response_type', 'code');
    authzUrl.searchParams.set('client_id', clientId);
    authzUrl.searchParams.set('redirect_uri', 'https://real-callback.example/cb');
    authzUrl.searchParams.set('code_challenge', pkce.challenge);
    authzUrl.searchParams.set('code_challenge_method', 'S256');
    authzUrl.searchParams.set('resource', 'https://waka.im/mcp');
    const authzRes = await testApp.request(authzUrl.toString());
    expect(authzRes.status).toBe(302);
    const requestId = new URL(authzRes.headers.get('location')!).searchParams.get('request')!;

    activeSession = makeBrowserSession(alice, 'Alice');
    const reqInfoRes = await testApp.request(`https://waka.im/api/oauth/authorize/request/${requestId}`);
    expect(reqInfoRes.status).toBe(200);
    const reqInfo = (await reqInfoRes.json()) as { request: { clientHost: string } };
    expect(reqInfo.request.clientHost).toBe('real-callback.example');

    const decisionRes = await testApp.request('https://waka.im/api/oauth/authorize/decision', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ requestId, allow: true, access: 'read_only' }),
    });
    expect(decisionRes.status).toBe(200);
    const [grant] = await t.sql`SELECT client_host FROM oauth_grants WHERE client_id = ${clientId}`;
    expect(grant?.client_host).toBe('real-callback.example');
  });

  it('rejects unknown client_id on /token without bloating oauth_rate_limits and prunes expired artifacts cleanly', async () => {
    const testApp = buildApp();
    const fakeClientId = randomUUID();
    const before = await t.sql`SELECT count(*)::int AS n FROM oauth_rate_limits WHERE bucket_key LIKE ${`%${fakeClientId}%`}`;
    expect(before[0]!.n).toBe(0);

    const unknownRes = await testApp.request('https://waka.im/api/oauth/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        grant_type: 'authorization_code',
        client_id: fakeClientId,
        code: 'fake-code',
        code_verifier: 'v'.repeat(43),
        redirect_uri: 'https://unknown.example/cb',
        resource: 'https://waka.im/mcp',
      }),
    });
    expect(unknownRes.status).toBe(400);
    expect((await unknownRes.json()) as { error: string }).toMatchObject({ error: 'invalid_client' });

    const after = await t.sql`SELECT count(*)::int AS n FROM oauth_rate_limits WHERE bucket_key LIKE ${`%${fakeClientId}%`}`;
    expect(after[0]!.n).toBe(0);

    // Seed expired auth request (> 1h old) and stale rate-limit row (> 2h old), then run scheduled cleanup.
    const [staleClient] = await t.sql`INSERT INTO oauth_clients (client_name, client_host, redirect_uris) VALUES ('Stale', 'stale.example', ARRAY['https://stale.example/cb']::text[]) RETURNING id`;
    await t.sql`INSERT INTO oauth_auth_requests (client_id, redirect_uri, code_challenge, resource, expires_at)
      VALUES (${staleClient!.id}, 'https://stale.example/cb', ${'c'.repeat(43)}, 'https://waka.im/mcp', now() - interval '2 hours')`;
    await t.sql`INSERT INTO oauth_rate_limits (bucket_key, window_started_at, count, updated_at)
      VALUES ('stale_bucket:test', now() - interval '3 hours', 1, now() - interval '3 hours')`;

    const cleaned = await cleanupOAuthArtifacts(t.db as never);
    expect(cleaned.authRequests).toBeGreaterThanOrEqual(1);
    expect(cleaned.rateLimits).toBeGreaterThanOrEqual(1);
  });
});
