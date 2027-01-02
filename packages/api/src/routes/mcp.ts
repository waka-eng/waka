/**
 * Hosted Remote MCP Streamable HTTP endpoint (`/mcp`).
 *
 * Security & abuse protections:
 * - Bearer header authentication ONLY (never cookies — eliminates CSRF).
 * - Accepts audience-bound OAuth 2.1 access tokens (`waka_mcp_at_*`) AND
 *   personal keeper keys (`waka_readonly_*` / `waka_keeper_*`; rejects `share`).
 * - Unauthenticated requests return 401 with RFC 9728 `WWW-Authenticate`
 *   pointing to `/.well-known/oauth-protected-resource/mcp`.
 * - 64 KiB body limit, max 5 requests per JSON-RPC batch (stops batch
 *   amplification), 4 concurrent in-flight calls per account, and durable
 *   Postgres minute/hour read & write budgets + cohort spend metering.
 */
import { Hono, type Context } from 'hono';
import { bodyLimit } from 'hono/body-limit';

import { chargeModelSpend, combinedSpendHold } from '../lib/account-spend.js';
import { getDb } from '../lib/db.js';
import { looksLikeKeeperKey, lookupKeeperKeySession } from '../lib/keeper-key-auth.js';
import { acquireMcpInflightSlot, releaseMcpInflightSlot } from '../lib/mcp-rate-limit.js';
import { DEFAULT_MCP_VERSION, handleMcpJsonRpc, type JsonRpcRequest, type JsonRpcResponse } from './mcp-server.js';
import { meterModelSpend } from '../lib/model-spend-meter.js';
import { looksLikeOAuthAccessToken, lookupOAuthAccessTokenSession, mcpResourceUrl, publicOriginForRequest } from '../lib/oauth.js';
import { recordOperationalFault } from '../lib/operational-fault.js';
import type { AuthenticatedSession } from '../lib/session.js';

export const MAX_MCP_BODY_BYTES = 64 * 1024;
export const MAX_MCP_BATCH_SIZE = 5;

export interface McpRouteDependencies {
  getDatabase?: typeof getDb;
}

function setMcpCors(c: Context): void {
  c.header('Access-Control-Allow-Origin', '*');
  c.header('Access-Control-Allow-Methods', 'POST, GET, DELETE, OPTIONS');
  c.header('Access-Control-Allow-Headers', 'Authorization, Content-Type, Accept, MCP-Protocol-Version, Mcp-Session-Id');
  c.header('Access-Control-Expose-Headers', 'WWW-Authenticate, MCP-Protocol-Version, Retry-After');
  c.header('Access-Control-Max-Age', '600');
}

function unauthorizedChallenge(c: Context): Response {
  setMcpCors(c);
  const origin = publicOriginForRequest(c);
  const metadataUrl = `${origin}/.well-known/oauth-protected-resource/mcp`;
  c.header('WWW-Authenticate', `Bearer resource_metadata="${metadataUrl}", scope="memory:read memory:capture"`);
  return c.json({ error: 'Authentication required' }, 401);
}

function extractBearerToken(c: Context): string | null {
  const header = c.req.header('Authorization');
  if (!header || !header.toLowerCase().startsWith('bearer ')) return null;
  const token = header.slice(7).trim();
  return token.length > 0 ? token : null;
}

async function authenticateMcpBearer(
  token: string,
  expectedResource: string,
  db: ReturnType<typeof getDb>,
): Promise<AuthenticatedSession | null> {
  if (looksLikeOAuthAccessToken(token)) {
    return lookupOAuthAccessTokenSession(token, expectedResource, db);
  }
  if (looksLikeKeeperKey(token)) {
    const session = await lookupKeeperKeySession(token, db);
    // Phone share-sheet keys can only hit /api/share-door, never MCP.
    if (!session || session.keeperAccess === 'share') return null;
    return session;
  }
  return null;
}

function parseJsonRpcMessage(value: unknown): JsonRpcRequest | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const obj = value as Record<string, unknown>;
  if (obj.jsonrpc !== '2.0' || typeof obj.method !== 'string' || !obj.method) return null;
  if (obj.id !== undefined && obj.id !== null && typeof obj.id !== 'string' && typeof obj.id !== 'number') return null;
  if (obj.params !== undefined && (typeof obj.params !== 'object' || obj.params === null || Array.isArray(obj.params))) {
    return null;
  }
  return {
    jsonrpc: '2.0',
    ...(obj.id !== undefined ? { id: obj.id as string | number | null } : {}),
    method: obj.method,
    ...(obj.params ? { params: obj.params as Record<string, unknown> } : {}),
  };
}

export function createMcpRoutes(deps: McpRouteDependencies = {}): Hono {
  const routes = new Hono();
  const getDatabase = deps.getDatabase ?? getDb;

  routes.options('/', (c) => {
    setMcpCors(c);
    return c.body(null, 204);
  });

  // Stateless Streamable HTTP: no persistent SSE stream on GET.
  routes.get('/', (c) => {
    setMcpCors(c);
    c.header('Allow', 'POST, DELETE, OPTIONS');
    return c.json({ error: 'Method not allowed on stateless MCP endpoint; use POST' }, 405);
  });

  routes.delete('/', (c) => {
    setMcpCors(c);
    return c.body(null, 204);
  });

  routes.post(
    '/',
    bodyLimit({
      maxSize: MAX_MCP_BODY_BYTES,
      onError: (c) => {
        setMcpCors(c);
        return c.json({ jsonrpc: '2.0', id: null, error: { code: -32600, message: 'Payload too large (max 64 KiB)' } }, 413);
      },
    }),
    async (c) => {
      setMcpCors(c);
      const token = extractBearerToken(c);
      if (!token) return unauthorizedChallenge(c);

      const db = getDatabase();
      const expectedResource = mcpResourceUrl(publicOriginForRequest(c));
      const session = await authenticateMcpBearer(token, expectedResource, db);
      if (!session) return unauthorizedChallenge(c);

      const raw = await c.req.json().catch(() => undefined);
      if (raw === undefined) {
        return c.json({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error: invalid JSON' } }, 400);
      }

      const isBatch = Array.isArray(raw);
      const rawItems = isBatch ? raw : [raw];
      if (rawItems.length === 0 || rawItems.length > MAX_MCP_BATCH_SIZE) {
        return c.json(
          {
            jsonrpc: '2.0',
            id: null,
            error: { code: -32600, message: `Invalid batch size (1 to ${MAX_MCP_BATCH_SIZE} requests allowed)` },
          },
          400,
        );
      }

      const messages: JsonRpcRequest[] = [];
      for (const item of rawItems) {
        const parsed = parseJsonRpcMessage(item);
        if (!parsed) {
          return c.json({ jsonrpc: '2.0', id: null, error: { code: -32600, message: 'Invalid JSON-RPC 2.0 request' } }, 400);
        }
        messages.push(parsed);
      }

      if (!acquireMcpInflightSlot(session.account.id)) {
        c.header('Retry-After', '2');
        return c.json(
          { jsonrpc: '2.0', id: messages[0]?.id ?? null, error: { code: -32029, message: 'Too many concurrent MCP requests. Retry shortly.' } },
          429,
        );
      }

      try {
        const outcomes = await meterModelSpend(
          async () => {
            const results: Array<{ response: JsonRpcResponse | null; httpStatus?: number; retryAfter?: number; negotiatedVersion?: string }> = [];
            for (const msg of messages) {
              results.push(await handleMcpJsonRpc(msg, { session, token }, getDatabase));
            }
            return results;
          },
          async (micros) => {
            try {
              await chargeModelSpend(db, session.profile.id, micros, new Date());
            } catch {
              recordOperationalFault('maintenance');
            }
          },
          async () => (await combinedSpendHold(db, session.account.id, new Date())) !== null,
        );

        const negotiated = outcomes.find((o) => o.negotiatedVersion)?.negotiatedVersion ?? c.req.header('MCP-Protocol-Version') ?? DEFAULT_MCP_VERSION;
        c.header('MCP-Protocol-Version', negotiated);

        const rateLimited = outcomes.find((o) => o.httpStatus === 429);
        if (rateLimited) {
          c.header('Retry-After', String(rateLimited.retryAfter ?? 60));
          const responses = outcomes.map((o) => o.response).filter((r): r is JsonRpcResponse => r !== null);
          return c.json(isBatch ? responses : (responses[0] ?? rateLimited.response), 429);
        }

        const responses = outcomes.map((o) => o.response).filter((r): r is JsonRpcResponse => r !== null);
        if (responses.length === 0) return c.body(null, 202);
        return c.json(isBatch ? responses : responses[0]);
      } finally {
        releaseMcpInflightSlot(session.account.id);
      }
    },
  );

  return routes;
}
