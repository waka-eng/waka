/**
 * Hermetic unit & security tests for Hosted Remote MCP (`/mcp`) and OAuth 2.1
 * primitives (`lib/oauth.ts`, `routes/oauth.ts`, `routes/mcp.ts`, `lib/mcp-server.ts`,
 * `lib/mcp-rate-limit.ts`). Runs without a database.
 */
import { createHash, randomUUID } from 'node:crypto';
import { Hono, type MiddlewareHandler } from 'hono';
import { afterEach, describe, expect, it } from 'vitest';

import { acquireMcpInflightSlot, MAX_MCP_INFLIGHT_PER_ACCOUNT, releaseMcpInflightSlot, resetMcpConcurrencyForTests } from '../lib/mcp-rate-limit.js';
import { DEFAULT_MCP_VERSION, handleMcpJsonRpc, listToolsForSession, WAKA_MCP_INSTRUCTIONS } from './mcp-server.js';
import type { AuthEnv } from '../lib/middleware.js';
import {
  isValidCodeChallenge,
  looksLikeOAuthAccessToken,
  looksLikeOAuthRefreshToken,
  mintOAuthToken,
  normalizeMcpResource,
  requestedAccessFromScope,
  sanitizeClientName,
  scopeForAccess,
  validateRedirectUri,
  verifyPkceS256,
} from '../lib/oauth.js';
import type { AuthenticatedSession } from '../lib/session.js';
import { createMcpRoutes, MAX_MCP_BATCH_SIZE, MAX_MCP_BODY_BYTES } from './mcp.js';
import { createOAuthDiscoveryRoutes, createOAuthRoutes } from './oauth.js';

function makeSession(access: 'read_only' | 'read_capture' = 'read_only'): AuthenticatedSession {
  const accountId = randomUUID();
  return {
    sessionId: `oauth-grant:${randomUUID()}`,
    account: { id: accountId, email: 'owner@example.test', emailVerified: true },
    profile: { id: randomUUID(), accountId, type: 'human', name: 'Mina', preferredLocale: 'en-US' },
    keyScoped: true,
    keeperAccess: access,
  };
}

afterEach(() => {
  resetMcpConcurrencyForTests();
});

describe('OAuth 2.1 redirect URI validation', () => {
  it.each([
    ['https://claude.ai/api/mcp/auth_callback', 'claude.ai'],
    ['https://chatgpt.com/connector_platform_oauth_redirect', 'chatgpt.com'],
    ['https://chatgpt.com/connector/oauth/abc123', 'chatgpt.com'],
    ['http://127.0.0.1:4321/callback', '127.0.0.1'],
    ['http://localhost:8787/oauth/callback', 'localhost'],
    ['http://[::1]:9000/cb', 'localhost'],
    ['cursor://anysphere.cursor-mcp/oauth/callback', 'cursor://anysphere.cursor-mcp'],
    ['vscode://waka.mcp/callback', 'vscode://waka.mcp'],
  ])('accepts valid redirect URI %s', (uri, expectedHost) => {
    const res = validateRedirectUri(uri);
    expect(res).not.toBeNull();
    expect(res!.host).toBe(expectedHost);
  });

  it.each([
    'javascript:alert(1)',
    'data:text/html,<script>alert(1)</script>',
    'file:///etc/passwd',
    'http://evil.example/callback',
    'https://localhost/callback',
    'https://127.0.0.1/callback',
    'https://10.0.0.1/callback',
    'https://169.254.169.254/latest/meta-data',
    'https://192.168.1.10/callback',
    'https://172.16.0.5/callback',
    'https://intranet.local/callback',
    'https://metadata.internal/cb',
    'https://claude.ai/api/mcp/auth_callback#fragment',
    'https://user:pass@claude.ai/callback',
    'https://singlelabel/callback',
    '',
  ])('rejects unsafe redirect URI %s', (uri) => {
    expect(validateRedirectUri(uri)).toBeNull();
  });
});

describe('OAuth 2.1 PKCE S256 & resource audience checks', () => {
  it('verifies valid S256 verifier and rejects wrong/malformed verifiers', () => {
    const verifier = 'a'.repeat(48) + '_-09AZ';
    const challenge = createHash('sha256').update(verifier, 'ascii').digest('base64url');
    expect(isValidCodeChallenge(challenge)).toBe(true);
    expect(verifyPkceS256(verifier, challenge)).toBe(true);
    expect(verifyPkceS256(`${verifier}x`, challenge)).toBe(false);
    expect(verifyPkceS256('too-short', challenge)).toBe(false);
    expect(verifyPkceS256(verifier, 'short')).toBe(false);
  });

  it('normalizes trailing slash on resource indicator and rejects mismatched audiences', () => {
    expect(normalizeMcpResource(undefined, 'https://waka.im')).toBe('https://waka.im/mcp');
    expect(normalizeMcpResource('https://waka.im/mcp', 'https://waka.im')).toBe('https://waka.im/mcp');
    expect(normalizeMcpResource('https://waka.im/mcp/', 'https://waka.im')).toBe('https://waka.im/mcp');
    expect(normalizeMcpResource('https://evil.example/mcp', 'https://waka.im')).toBeNull();
    expect(normalizeMcpResource('https://waka.im/api/inspirations', 'https://waka.im')).toBeNull();
    expect(normalizeMcpResource('https://waka.im/mcp?x=1', 'https://waka.im')).toBeNull();
  });

  it('mints disjoint access and refresh token prefixes', async () => {
    const access = await mintOAuthToken('access');
    const refresh = await mintOAuthToken('refresh');
    expect(looksLikeOAuthAccessToken(access.token)).toBe(true);
    expect(looksLikeOAuthRefreshToken(access.token)).toBe(false);
    expect(looksLikeOAuthRefreshToken(refresh.token)).toBe(true);
    expect(looksLikeOAuthAccessToken(refresh.token)).toBe(false);
    expect(scopeForAccess('read_only')).toBe('memory:read');
    expect(scopeForAccess('read_capture')).toBe('memory:read memory:capture');
    expect(requestedAccessFromScope('memory:read memory:capture')).toBe('read_capture');
    expect(requestedAccessFromScope('memory:read')).toBe('read_only');
    expect(sanitizeClientName('  Claude\nDesktop\t ', 'claude.ai')).toBe('Claude Desktop');
    expect(sanitizeClientName('   ', 'claude.ai')).toBe('claude.ai');
  });
});

describe('OAuth discovery endpoints (RFC 9728 & RFC 8414)', () => {
  const discovery = createOAuthDiscoveryRoutes();

  it('serves RFC 9728 protected resource metadata on both root and /mcp suffix with CORS', async () => {
    for (const path of ['/.well-known/oauth-protected-resource', '/.well-known/oauth-protected-resource/mcp']) {
      const res = await discovery.request(`https://waka.im${path}`);
      expect(res.status).toBe(200);
      expect(res.headers.get('Access-Control-Allow-Origin')).toBe('*');
      expect(await res.json()).toEqual({
        resource: 'https://waka.im/mcp',
        authorization_servers: ['https://waka.im'],
        scopes_supported: ['memory:read', 'memory:capture'],
        bearer_methods_supported: ['header'],
        resource_name: 'WAKA',
      });
    }
  });

  it('serves RFC 8414 authorization server metadata with PKCE S256 and DCR', async () => {
    const res = await discovery.request('https://waka.im/.well-known/oauth-authorization-server');
    expect(res.status).toBe(200);
    expect(res.headers.get('Access-Control-Allow-Origin')).toBe('*');
    expect(await res.json()).toMatchObject({
      issuer: 'https://waka.im',
      authorization_endpoint: 'https://waka.im/api/oauth/authorize',
      token_endpoint: 'https://waka.im/api/oauth/token',
      registration_endpoint: 'https://waka.im/api/oauth/register',
      revocation_endpoint: 'https://waka.im/api/oauth/revoke',
      code_challenge_methods_supported: ['S256'],
      grant_types_supported: ['authorization_code', 'refresh_token'],
      token_endpoint_auth_methods_supported: ['none'],
    });
  });
});

describe('OAuth interactive consent hardening', () => {
  it('refuses Bearer-authenticated calls to POST /api/oauth/authorize/decision (cookie-only)', async () => {
    const humanSession: AuthenticatedSession = {
      sessionId: randomUUID(),
      account: { id: randomUUID(), email: 'owner@example.test', emailVerified: true },
      profile: { id: randomUUID(), accountId: randomUUID(), type: 'human', name: 'Owner', preferredLocale: 'en-US' },
    };
    const inject: MiddlewareHandler<AuthEnv> = async (c, next) => {
      c.set('session', humanSession);
      await next();
    };
    const oauthApp = new Hono<AuthEnv>();
    oauthApp.route('/api/oauth', createOAuthRoutes({ authMiddleware: inject }));

    const res = await oauthApp.request('/api/oauth/authorize/decision', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer some-cli-token',
      },
      body: JSON.stringify({ requestId: randomUUID(), allow: true }),
    });
    expect(res.status).toBe(403);
    expect((await res.json()) as { error: string }).toMatchObject({ error: expect.stringContaining('browser session') });
  });
});

describe('Hosted Remote MCP transport & capability security', () => {
  const mcpApp = new Hono();
  mcpApp.route('/mcp', createMcpRoutes());

  it('challenges unauthenticated POST /mcp with 401 and RFC 9728 WWW-Authenticate header', async () => {
    const res = await mcpApp.request('https://waka.im/mcp', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize' }),
    });
    expect(res.status).toBe(401);
    expect(res.headers.get('WWW-Authenticate')).toBe(
      'Bearer resource_metadata="https://waka.im/.well-known/oauth-protected-resource/mcp", scope="memory:read memory:capture"',
    );
  });

  it('ignores browser cookies on /mcp (Bearer header only, prevents CSRF)', async () => {
    const res = await mcpApp.request('https://waka.im/mcp', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: 'waka_session=fake-browser-cookie' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'ping' }),
    });
    expect(res.status).toBe(401);
  });

  it('returns 405 on GET, 204 on DELETE and OPTIONS with CORS headers', async () => {
    const getRes = await mcpApp.request('https://waka.im/mcp', { method: 'GET' });
    expect(getRes.status).toBe(405);
    expect(getRes.headers.get('Allow')).toContain('POST');

    const delRes = await mcpApp.request('https://waka.im/mcp', { method: 'DELETE' });
    expect(delRes.status).toBe(204);

    const optRes = await mcpApp.request('https://waka.im/mcp', { method: 'OPTIONS' });
    expect(optRes.status).toBe(204);
    expect(optRes.headers.get('Access-Control-Allow-Origin')).toBe('*');
  });

  it('rejects oversized payloads (> 64 KiB) with 413 before parsing', async () => {
    const res = await mcpApp.request('https://waka.im/mcp', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer waka_mcp_at_' + 'a'.repeat(64) },
      body: 'x'.repeat(MAX_MCP_BODY_BYTES + 1024),
    });
    expect(res.status).toBe(413);
  });

  it('hides waka_save_inspiration for read_only grants and exposes it for read_capture', async () => {
    const readOnly = makeSession('read_only');
    const readWrite = makeSession('read_capture');

    const roTools = listToolsForSession(readOnly);
    const rwTools = listToolsForSession(readWrite);

    expect(roTools.map((t) => t.name)).toContain('waka_get_context');
    expect(roTools.map((t) => t.name)).not.toContain('waka_save_inspiration');
    expect(rwTools.map((t) => t.name)).toContain('waka_save_inspiration');

    // Every read tool declares readOnlyHint: true and openWorldHint: false
    for (const tool of roTools) {
      expect(tool.annotations['readOnlyHint']).toBe(true);
      expect(tool.annotations['openWorldHint']).toBe(false);
    }

    // Calling waka_save_inspiration with a read_only session fails cleanly without touching DB
    const outcome = await handleMcpJsonRpc(
      { jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'waka_save_inspiration', arguments: { text: 'hello' } } },
      { session: readOnly, token: 'tok' },
      (() => {
        throw new Error('DB should not be touched for disallowed write');
      }) as never,
    );
    expect(outcome.response?.result).toMatchObject({ isError: true });
  });

  it('returns server instructions, negotiated version, resources, and prompts on initialize/list', async () => {
    const session = makeSession('read_only');
    const init = await handleMcpJsonRpc(
      { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18' } },
      { session, token: 'tok' },
      (() => ({})) as never,
    );
    expect(init.negotiatedVersion).toBe('2025-06-18');
    expect(init.response?.result).toMatchObject({
      protocolVersion: '2025-06-18',
      instructions: WAKA_MCP_INSTRUCTIONS,
      serverInfo: { name: 'waka' },
    });

    const fallbackInit = await handleMcpJsonRpc(
      { jsonrpc: '2.0', id: 2, method: 'initialize', params: { protocolVersion: '2099-01-01' } },
      { session, token: 'tok' },
      (() => ({})) as never,
    );
    expect(fallbackInit.negotiatedVersion).toBe(DEFAULT_MCP_VERSION);

    const resources = await handleMcpJsonRpc({ jsonrpc: '2.0', id: 3, method: 'resources/list' }, { session, token: 'tok' }, (() => ({})) as never);
    expect((resources.response?.result as { resources: Array<{ uri: string }> }).resources.map((r) => r.uri)).toEqual([
      'waka://context',
      'waka://principles',
      'waka://top-of-mind',
    ]);

    const prompts = await handleMcpJsonRpc({ jsonrpc: '2.0', id: 4, method: 'prompts/list' }, { session, token: 'tok' }, (() => ({})) as never);
    expect((prompts.response?.result as { prompts: Array<{ name: string }> }).prompts.map((p) => p.name)).toEqual([
      'think-with-my-waka',
      'check-against-my-principles',
    ]);
  });

  it('enforces per-account in-flight concurrency ceiling and releases cleanly', () => {
    const accountId = randomUUID();
    for (let i = 0; i < MAX_MCP_INFLIGHT_PER_ACCOUNT; i++) {
      expect(acquireMcpInflightSlot(accountId)).toBe(true);
    }
    expect(acquireMcpInflightSlot(accountId)).toBe(false);
    releaseMcpInflightSlot(accountId);
    expect(acquireMcpInflightSlot(accountId)).toBe(true);
    expect(MAX_MCP_BATCH_SIZE).toBe(5);
  });
});
