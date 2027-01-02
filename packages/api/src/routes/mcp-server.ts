/**
 * Hosted Remote MCP server engine (JSON-RPC 2.0, stateless Streamable HTTP).
 *
 * Dispatches tool and resource reads IN-PROCESS through a lazily-cached Hono
 * sub-router carrying the verified `AuthenticatedSession` via `AsyncLocalStorage`,
 * so:
 * - Every `/mcp` request spends ONE database auth lookup (even when
 *   `waka_get_context` fans out 4-5 parallel reads).
 * - Zero business logic or refusal/lock/consultation rule is duplicated.
 * - Zero external network hop between Lambda and Lambda.
 * - Strict capability separation: `read_only` credentials never see or invoke
 *   `waka_save_inspiration`.
 */
import { AsyncLocalStorage } from 'node:async_hooks';
import { Hono, type MiddlewareHandler } from 'hono';
import { z } from 'zod';

import { getDb } from '../lib/db.js';
import { recordDirectMcpRead } from '../lib/mcp-reads.js';
import { reserveMcpAttempt } from '../lib/mcp-rate-limit.js';
import type { AuthEnv } from '../lib/middleware.js';
import type { AuthenticatedSession } from '../lib/session.js';
import { createInspirationsRoutes } from './inspirations.js';
import { createPrincipleMarkdownRoute } from './principles.js';
import { createRecallRoutes } from './recall.js';
import { createSignalRoutes } from './signals.js';
import { createTopOfMindRoutes } from './top-of-mind.js';

export const SUPPORTED_MCP_VERSIONS = ['2025-11-25', '2025-06-18', '2025-03-26'] as const;
export const DEFAULT_MCP_VERSION = SUPPORTED_MCP_VERSIONS[0];

const MAX_CONTEXT_CHARS = 12_000;
const UUID_SCHEMA = z.string().uuid();

export const WAKA_MCP_INSTRUCTIONS = [
  'WAKA holds this person’s personal memory in four layers: saved inspirations (raw thoughts, links, and notes), signals (recurring themes WAKA distilled from those saves), top of mind (what currently matters and is in question), and principles (how they choose, ranked).',
  'When starting a meaningful conversation about goals, decisions, writing, taste, or direction, call waka_get_context once first (pass `topic` if they already named a focus) instead of making several separate calls.',
  'Use waka_recall to ask a specific topic question across their signals, and waka_list_inspirations / waka_get_inspiration when exact verbatim wording matters.',
  'Honor locked human wording and apply their principles naturally without robotic preambles or citing internal JSON.',
  'Only call waka_save_inspiration when the person explicitly asks to save or keep something into WAKA — never save background chatter unprompted.',
].join('\n');

interface InternalContext {
  session: AuthenticatedSession;
  token: string;
}

const sessionStore = new AsyncLocalStorage<InternalContext>();
const routerCache = new WeakMap<typeof getDb, Hono<AuthEnv>>();

function getInternalRouter(getDatabase: typeof getDb): Hono<AuthEnv> {
  const cached = routerCache.get(getDatabase);
  if (cached) return cached;

  const injectAuth: MiddlewareHandler<AuthEnv> = async (c, next) => {
    const ctx = sessionStore.getStore();
    if (!ctx) return c.json({ error: 'Authentication required' }, 401);
    c.set('session', ctx.session);
    c.set('sessionToken', ctx.token);
    await next();
  };

  const internal = new Hono<AuthEnv>();
  internal.route('/principles.md', createPrincipleMarkdownRoute({ getDatabase, authMiddleware: injectAuth }));
  internal.route('/top-of-mind', createTopOfMindRoutes({ getDatabase, authMiddleware: injectAuth }));
  internal.route('/signals', createSignalRoutes({ getDatabase, authMiddleware: injectAuth }));
  internal.route('/inspirations', createInspirationsRoutes({ getDatabase, authMiddleware: injectAuth }));
  internal.route('/recall', createRecallRoutes({ getDatabase, authMiddleware: injectAuth }));

  routerCache.set(getDatabase, internal);
  return internal;
}

async function internalFetch(
  getDatabase: typeof getDb,
  ctx: InternalContext,
  path: string,
  init: { method?: string; body?: string; headers?: Record<string, string> } = {},
): Promise<Response> {
  const router = getInternalRouter(getDatabase);
  return sessionStore.run(ctx, () =>
    router.request(`http://waka.internal${path}`, {
      method: init.method ?? 'GET',
      headers: {
        Accept: 'application/json',
        ...(init.body ? { 'Content-Type': 'application/json' } : {}),
        ...(init.headers ?? {}),
      },
      ...(init.body ? { body: init.body } : {}),
    }),
  );
}

export interface JsonRpcRequest {
  jsonrpc: '2.0';
  id?: string | number | null;
  method: string;
  params?: Record<string, unknown>;
}

export interface JsonRpcResponse {
  jsonrpc: '2.0';
  id: string | number | null;
  result?: unknown;
  error?: { code: number; message: string; data?: unknown };
}

export interface McpExecutionOutcome {
  response: JsonRpcResponse | null;
  httpStatus?: number;
  retryAfter?: number;
  negotiatedVersion?: string;
}

function canWriteInspirations(session: AuthenticatedSession): boolean {
  return session.keeperAccess === 'read_capture';
}

function truncateText(text: string, max: number): string {
  if (text.length <= max) return text;
  return `${text.slice(0, max - 24).trimEnd()}\n\n…(truncated for length)`;
}

function formatTopOfMindMarkdown(payload: unknown): string {
  const top = (payload as { topOfMind?: { version?: number; entries?: Array<{ type?: string; body?: string; pinned?: boolean; locked?: boolean }> } | null })?.topOfMind;
  if (!top || !Array.isArray(top.entries) || top.entries.length === 0) {
    return 'No top of mind synthesized yet.';
  }
  const lines = top.entries.map((entry) => {
    const tags = [entry.type, entry.pinned ? 'pinned' : null, entry.locked ? 'human-edited' : null].filter(Boolean).join(', ');
    return `- ${tags ? `[${tags}] ` : ''}${String(entry.body ?? '').trim()}`;
  });
  return lines.join('\n');
}

function formatSignalsMarkdown(payload: unknown): string {
  const rows = (payload as { signals?: Array<{ id?: string; statement?: string; status?: string; evidenceCount?: number; locked?: boolean }> })?.signals;
  if (!Array.isArray(rows) || rows.length === 0) return 'No distilled signals yet.';
  return rows
    .map((row) => {
      const meta = [row.status, typeof row.evidenceCount === 'number' ? `${row.evidenceCount} saves` : null, row.locked ? 'human-edited' : null]
        .filter(Boolean)
        .join(' · ');
      return `- ${String(row.statement ?? '').trim()}${meta ? ` (${meta})` : ''}`;
    })
    .join('\n');
}

function formatInspirationsMarkdown(payload: unknown): string {
  const rows = (payload as {
    inspirations?: Array<{
      id?: string;
      text?: string;
      textPreview?: string;
      createdAt?: string;
      attachmentSummary?: Array<{ label?: string; readLine?: string }>;
    }>;
  })?.inspirations;
  if (!Array.isArray(rows) || rows.length === 0) return 'No saved inspirations yet.';
  return rows
    .map((row) => {
      const rawText = String(row.textPreview ?? row.text ?? '').replace(/\s+/g, ' ').trim();
      const attachmentText = Array.isArray(row.attachmentSummary)
        ? row.attachmentSummary.map((a) => a.readLine || a.label).filter(Boolean).join(' · ')
        : '';
      const snippet = rawText || attachmentText;
      const short = snippet.length > 220 ? `${snippet.slice(0, 217)}…` : snippet;
      const day = typeof row.createdAt === 'string' ? row.createdAt.slice(0, 10) : '';
      return `- ${day ? `[${day}] ` : ''}${short}`;
    })
    .join('\n');
}

function formatRecallMarkdown(payload: unknown): string {
  const recall = (payload as {
    recall?: {
      query?: string;
      state?: string;
      matches?: Array<{ statement?: string; similarity?: number; evidenceCount?: number; locked?: boolean }>;
    };
  })?.recall;
  if (!recall || !Array.isArray(recall.matches) || recall.matches.length === 0) {
    return 'No closely matching signals found.';
  }
  return recall.matches
    .map((m) => {
      const meta = [
        typeof m.evidenceCount === 'number' ? `${m.evidenceCount} saves` : null,
        m.locked ? 'human-edited' : null,
      ]
        .filter(Boolean)
        .join(' · ');
      return `- ${String(m.statement ?? '').trim()}${meta ? ` (${meta})` : ''}`;
    })
    .join('\n');
}

async function buildContextBrief(
  getDatabase: typeof getDb,
  ctx: InternalContext,
  topic?: string,
): Promise<string> {
  const profileParam = encodeURIComponent(ctx.session.profile.id);
  const requests: Array<Promise<Response>> = [
    internalFetch(getDatabase, ctx, `/principles.md?profile=${profileParam}`, { headers: { Accept: 'text/markdown' } }),
    internalFetch(getDatabase, ctx, `/top-of-mind?profile=${profileParam}`),
    internalFetch(getDatabase, ctx, `/signals?profile=${profileParam}&limit=15`),
    internalFetch(getDatabase, ctx, `/inspirations?profile=${profileParam}&limit=8`),
  ];
  if (topic) {
    requests.push(internalFetch(getDatabase, ctx, `/recall?profile=${profileParam}&q=${encodeURIComponent(topic)}`));
  }

  const responses = await Promise.all(requests);
  const [principlesRes, topRes, signalsRes, inspirationsRes, recallRes] = responses;

  const sections: string[] = [`# WAKA Memory — ${ctx.session.profile.name || 'Personal profile'}`];

  if (recallRes && recallRes.ok) {
    const recallJson = await recallRes.json().catch(() => null);
    sections.push(`## Relevant to "${topic}"\n${formatRecallMarkdown(recallJson)}`);
  }

  if (principlesRes?.ok) {
    const md = (await principlesRes.text()).trim();
    if (md) sections.push(`## Principles (how they choose)\n${md}`);
  }

  if (topRes?.ok) {
    const topJson = await topRes.json().catch(() => null);
    sections.push(`## Top of mind (right now)\n${formatTopOfMindMarkdown(topJson)}`);
  }

  if (signalsRes?.ok) {
    const signalsJson = await signalsRes.json().catch(() => null);
    sections.push(`## Standing signals\n${formatSignalsMarkdown(signalsJson)}`);
  }

  if (inspirationsRes?.ok) {
    const insJson = await inspirationsRes.json().catch(() => null);
    sections.push(`## Recent saved inspirations\n${formatInspirationsMarkdown(insJson)}`);
  }

  return truncateText(sections.join('\n\n'), MAX_CONTEXT_CHARS);
}

interface McpToolDefinition {
  name: string;
  title: string;
  description: string;
  inputSchema: Record<string, unknown>;
  annotations: Record<string, boolean>;
}

export function listToolsForSession(session: AuthenticatedSession): McpToolDefinition[] {
  const readOnlyAnnotations = {
    ['readOnlyHint']: true,
    ['destructiveHint']: false,
    ['idempotentHint']: true,
    ['openWorldHint']: false,
  };

  const tools: McpToolDefinition[] = [
    {
      name: 'waka_get_context',
      title: 'Get WAKA memory overview',
      description:
        'Start here: returns a compact Markdown brief of this person’s Principles (layer 4), Top of Mind (layer 3), standing signals (layer 2), and recent inspirations (layer 1) in a single call. Pass an optional `topic` to include semantic recall for what you are discussing.',
      inputSchema: {
        type: 'object',
        properties: {
          topic: {
            type: 'string',
            minLength: 2,
            maxLength: 300,
            description: 'Optional topic or question to pull directly relevant signals alongside the overview.',
          },
        },
        additionalProperties: false,
      },
      annotations: readOnlyAnnotations,
    },
    {
      name: 'waka_recall',
      title: 'Ask WAKA about a topic',
      description:
        'Semantic search over standing signals: ask a plain-language question (e.g. "what do they think about small tools?") and get back the nearest distilled signals with evidence counts.',
      inputSchema: {
        type: 'object',
        properties: {
          query: {
            type: 'string',
            minLength: 2,
            maxLength: 500,
            description: 'The question or topic to search in plain words.',
          },
        },
        required: ['query'],
        additionalProperties: false,
      },
      annotations: readOnlyAnnotations,
    },
    {
      name: 'waka_get_principles',
      title: 'Read WAKA principles',
      description:
        'Layer 4: canonical ranked principles describing how this person chooses and what they value. Consult before advising or acting on their behalf.',
      inputSchema: { type: 'object', properties: {}, additionalProperties: false },
      annotations: readOnlyAnnotations,
    },
    {
      name: 'waka_get_top_of_mind',
      title: 'Read WAKA top of mind',
      description:
        'Layer 3: the single live synthesis of what currently matters, is believed, and is in question for this person.',
      inputSchema: {
        type: 'object',
        properties: {
          includeDismissed: {
            type: 'boolean',
            description: 'Include entries the person dismissed. Default false.',
          },
        },
        additionalProperties: false,
      },
      annotations: readOnlyAnnotations,
    },
    {
      name: 'waka_list_signals',
      title: 'List WAKA signals',
      description:
        'Layer 2: list recurring themes and tastes WAKA distilled from saved inspirations, with evidence counts and lock status.',
      inputSchema: {
        type: 'object',
        properties: {
          status: { type: 'string', enum: ['emerging', 'active', 'retired'] },
          limit: { type: 'integer', minimum: 1, maximum: 50 },
        },
        additionalProperties: false,
      },
      annotations: readOnlyAnnotations,
    },
    {
      name: 'waka_get_signal',
      title: 'Inspect one WAKA signal',
      description: 'Read full detail and supporting inspiration examples behind a specific signal ID.',
      inputSchema: {
        type: 'object',
        properties: {
          signalId: { type: 'string', format: 'uuid', description: 'Signal UUID from waka_list_signals or waka_recall.' },
        },
        required: ['signalId'],
        additionalProperties: false,
      },
      annotations: readOnlyAnnotations,
    },
    {
      name: 'waka_list_inspirations',
      title: 'List or search saved inspirations',
      description:
        'Layer 1 verbatim archive: list newest raw saves or search by exact keywords when wording matters.',
      inputSchema: {
        type: 'object',
        properties: {
          query: { type: 'string', minLength: 1, maxLength: 200 },
          limit: { type: 'integer', minimum: 1, maximum: 50 },
          cursor: { type: 'string', minLength: 1, maxLength: 200 },
        },
        additionalProperties: false,
      },
      annotations: readOnlyAnnotations,
    },
    {
      name: 'waka_get_inspiration',
      title: 'Read one saved inspiration',
      description: 'Read the full verbatim text and human reflections of a single saved inspiration by UUID.',
      inputSchema: {
        type: 'object',
        properties: {
          inspirationId: { type: 'string', format: 'uuid', description: 'Inspiration UUID from waka_list_inspirations.' },
        },
        required: ['inspirationId'],
        additionalProperties: false,
      },
      annotations: readOnlyAnnotations,
    },
  ];

  if (canWriteInspirations(session)) {
    tools.push({
      name: 'waka_save_inspiration',
      title: 'Save an inspiration into WAKA',
      description:
        'Layer 1: save a concise, self-contained thought, quote, or excerpt into WAKA when the user explicitly asks to keep or save something. Pass a caller-generated UUID `requestId` to guarantee idempotency on retry.',
      inputSchema: {
        type: 'object',
        properties: {
          text: {
            type: 'string',
            minLength: 1,
            maxLength: 8192,
            description: 'Concise, self-contained text to save into WAKA.',
          },
          kind: {
            type: 'string',
            enum: ['note', 'link', 'image', 'mixed'],
          },
          requestId: {
            type: 'string',
            format: 'uuid',
            description: 'Optional idempotency UUID so retries never duplicate the save.',
          },
          reflections: {
            type: 'array',
            maxItems: 3,
            items: {
              type: 'object',
              properties: {
                question: { type: 'string', minLength: 1, maxLength: 4096 },
                answer: { type: 'string', maxLength: 8192 },
              },
              required: ['question'],
            },
          },
        },
        required: ['text'],
        additionalProperties: false,
      },
      annotations: {
        ['readOnlyHint']: false,
        ['destructiveHint']: false,
        ['idempotentHint']: true,
        ['openWorldHint']: false,
      },
    });
  }

  return tools;
}

const RESOURCES = [
  {
    uri: 'waka://context',
    name: 'WAKA Memory Overview',
    description: 'Compact Markdown summary of principles, top of mind, standing signals, and recent inspirations.',
    mimeType: 'text/markdown',
  },
  {
    uri: 'waka://principles',
    name: 'WAKA Principles',
    description: 'Canonical Layer 4 principles document describing how this person chooses.',
    mimeType: 'text/markdown',
  },
  {
    uri: 'waka://top-of-mind',
    name: 'WAKA Top of Mind',
    description: 'Current Layer 3 top of mind entries.',
    mimeType: 'text/markdown',
  },
];

function listPromptsForSession(session: AuthenticatedSession) {
  const prompts: Array<{
    name: string;
    description: string;
    arguments?: Array<{ name: string; description: string; required?: boolean }>;
  }> = [
    {
      name: 'think-with-my-waka',
      description: 'Bring my WAKA principles, top of mind, and standing themes into this conversation.',
      arguments: [
        { name: 'topic', description: 'Optional topic or decision you want to think through', required: false },
      ],
    },
    {
      name: 'check-against-my-principles',
      description: 'Evaluate an idea, plan, or decision against my WAKA principles.',
      arguments: [
        { name: 'decision', description: 'The idea, option, or decision to evaluate', required: true },
      ],
    },
  ];
  if (canWriteInspirations(session)) {
    prompts.push({
      name: 'save-this-to-waka',
      description: 'Distill the key insight from our conversation and save it into my WAKA.',
    });
  }
  return prompts;
}

function toolText(text: string, isError = false) {
  return { content: [{ type: 'text', text }], ...(isError ? { isError: true } : {}) };
}

function rpcOk(id: string | number | null, result: unknown): JsonRpcResponse {
  return { jsonrpc: '2.0', id, result };
}

function rpcErr(id: string | number | null, code: number, message: string, data?: unknown): JsonRpcResponse {
  return { jsonrpc: '2.0', id, error: { code, message, ...(data !== undefined ? { data } : {}) } };
}

const getContextArgs = z.object({ topic: z.string().trim().min(2).max(300).optional() }).strict();
const recallArgs = z.object({ query: z.string().trim().min(2).max(500) }).strict();
const topOfMindArgs = z.object({ includeDismissed: z.boolean().optional() }).strict();
const listSignalsArgs = z
  .object({
    status: z.enum(['emerging', 'active', 'retired']).optional(),
    limit: z.number().int().min(1).max(50).optional(),
  })
  .strict();
const getSignalArgs = z.object({ signalId: UUID_SCHEMA }).strict();
const listInspirationsArgs = z
  .object({
    query: z.string().trim().min(1).max(200).optional(),
    limit: z.number().int().min(1).max(50).optional(),
    cursor: z.string().min(1).max(200).optional(),
  })
  .strict();
const getInspirationArgs = z.object({ inspirationId: UUID_SCHEMA }).strict();
const saveInspirationArgs = z
  .object({
    text: z.string().trim().min(1).max(8192),
    kind: z.enum(['note', 'link', 'image', 'mixed']).optional(),
    requestId: UUID_SCHEMA.optional(),
    reflections: z
      .array(
        z
          .object({
            question: z.string().trim().min(1).max(4096),
            answer: z.string().trim().max(8192).optional(),
          })
          .strict(),
      )
      .max(3)
      .optional(),
  })
  .strict();

export async function handleMcpJsonRpc(
  req: JsonRpcRequest,
  ctx: InternalContext,
  getDatabase: typeof getDb,
): Promise<McpExecutionOutcome> {
  const id = req.id === undefined ? null : req.id;
  const isNotification = req.id === undefined;

  if (req.method === 'notifications/initialized' || req.method === 'notifications/cancelled') {
    return { response: null };
  }

  if (req.method === 'ping') {
    return { response: isNotification ? null : rpcOk(id, {}) };
  }

  if (req.method === 'initialize') {
    const requestedVersion = typeof req.params?.protocolVersion === 'string' ? req.params.protocolVersion : DEFAULT_MCP_VERSION;
    const protocolVersion = (SUPPORTED_MCP_VERSIONS as readonly string[]).includes(requestedVersion)
      ? requestedVersion
      : DEFAULT_MCP_VERSION;
    return {
      negotiatedVersion: protocolVersion,
      response: rpcOk(id, {
        protocolVersion,
        capabilities: {
          tools: { listChanged: false },
          resources: { subscribe: false, listChanged: false },
          prompts: { listChanged: false },
        },
        serverInfo: {
          name: 'waka',
          title: 'WAKA',
          version: '1.0.0',
        },
        instructions: WAKA_MCP_INSTRUCTIONS,
      }),
    };
  }

  if (req.method === 'tools/list') {
    return { response: rpcOk(id, { tools: listToolsForSession(ctx.session) }) };
  }

  if (req.method === 'resources/list') {
    return { response: rpcOk(id, { resources: RESOURCES }) };
  }

  if (req.method === 'prompts/list') {
    return { response: rpcOk(id, { prompts: listPromptsForSession(ctx.session) }) };
  }

  if (req.method === 'prompts/get') {
    const name = typeof req.params?.name === 'string' ? req.params.name : '';
    const args = (req.params?.arguments && typeof req.params.arguments === 'object' ? req.params.arguments : {}) as Record<string, unknown>;

    if (name === 'think-with-my-waka') {
      const topic = typeof args.topic === 'string' ? args.topic.trim().slice(0, 300) : '';
      return {
        response: rpcOk(id, {
          description: 'Use my WAKA memory as context for this conversation.',
          messages: [
            {
              role: 'user',
              content: {
                type: 'text',
                text: topic
                  ? `Call waka_get_context with topic "${topic}" first, then help me think through this grounded in my principles and what is currently top of mind.`
                  : 'Call waka_get_context first so you know my principles, what is top of mind, and my standing themes before we talk.',
              },
            },
          ],
        }),
      };
    }

    if (name === 'check-against-my-principles') {
      const decision = typeof args.decision === 'string' ? args.decision.trim().slice(0, 1000) : '';
      return {
        response: rpcOk(id, {
          description: 'Evaluate a decision against my WAKA principles.',
          messages: [
            {
              role: 'user',
              content: {
                type: 'text',
                text: decision
                  ? `Read my WAKA principles (waka_get_principles) and relevant signals (waka_recall), then evaluate this decision honestly against how I choose:\n\n${decision}`
                  : 'Read my WAKA principles (waka_get_principles) and ask me what decision I want to check against them.',
              },
            },
          ],
        }),
      };
    }

    if (name === 'save-this-to-waka' && canWriteInspirations(ctx.session)) {
      return {
        response: rpcOk(id, {
          description: 'Save the key insight from this conversation into WAKA.',
          messages: [
            {
              role: 'user',
              content: {
                type: 'text',
                text: 'Distill the single sharpest insight from our conversation into a concise, self-contained note in my own voice, show it to me briefly, and save it to WAKA using waka_save_inspiration.',
              },
            },
          ],
        }),
      };
    }

    return { response: rpcErr(id, -32602, `Unknown prompt: ${name}`) };
  }

  // -------------------------------------------------------------------------
  // resources/read (rate-limited as read)
  // -------------------------------------------------------------------------
  if (req.method === 'resources/read') {
    const uri = typeof req.params?.uri === 'string' ? req.params.uri : '';
    const db = getDatabase();
    const budget = await reserveMcpAttempt(db, ctx.session.account.id, 'read');
    if (!budget.allowed) {
      return {
        httpStatus: 429,
        retryAfter: budget.retryAfter,
        response: rpcErr(id, -32029, `Rate limit reached. Retry after ${budget.retryAfter}s.`),
      };
    }

    const profileParam = encodeURIComponent(ctx.session.profile.id);
    if (uri === 'waka://context') {
      const md = await buildContextBrief(getDatabase, ctx);
      await recordDirectMcpRead(db, ctx.session, 'context', null);
      return { response: rpcOk(id, { contents: [{ uri, mimeType: 'text/markdown', text: md }] }) };
    }
    if (uri === 'waka://principles') {
      const res = await internalFetch(getDatabase, ctx, `/principles.md?profile=${profileParam}`, { headers: { Accept: 'text/markdown' } });
      if (!res.ok) return { response: rpcErr(id, -32000, 'Could not load principles') };
      const text = await res.text();
      await recordDirectMcpRead(db, ctx.session, 'principles', String(text.match(/^\d+\. `p-[0-9a-f]{8}`/gm)?.length ?? 0));
      return { response: rpcOk(id, { contents: [{ uri, mimeType: 'text/markdown', text }] }) };
    }
    if (uri === 'waka://top-of-mind') {
      const res = await internalFetch(getDatabase, ctx, `/top-of-mind?profile=${profileParam}`);
      if (!res.ok) return { response: rpcErr(id, -32000, 'Could not load top of mind') };
      const text = formatTopOfMindMarkdown(await res.json().catch(() => null));
      await recordDirectMcpRead(db, ctx.session, 'top_of_mind', null);
      return { response: rpcOk(id, { contents: [{ uri, mimeType: 'text/markdown', text }] }) };
    }
    return { response: rpcErr(id, -32002, `Unknown resource: ${uri}`) };
  }

  // -------------------------------------------------------------------------
  // tools/call (rate-limited durably in Postgres before execution)
  // -------------------------------------------------------------------------
  if (req.method === 'tools/call') {
    const toolName = typeof req.params?.name === 'string' ? req.params.name : '';
    const rawArgs = req.params?.arguments && typeof req.params.arguments === 'object' ? req.params.arguments : {};
    const isWrite = toolName === 'waka_save_inspiration';

    if (isWrite && !canWriteInspirations(ctx.session)) {
      return {
        response: rpcOk(
          id,
          toolText('This WAKA connection is read-only. Reconnect in WAKA Settings and enable "Also let it save inspirations for me" to save.', true),
        ),
      };
    }

    const db = getDatabase();
    const budget = await reserveMcpAttempt(db, ctx.session.account.id, isWrite ? 'write' : 'read');
    if (!budget.allowed) {
      return {
        httpStatus: 429,
        retryAfter: budget.retryAfter,
        response: rpcErr(id, -32029, `Rate limit reached. Retry after ${budget.retryAfter}s.`),
      };
    }

    const profileParam = encodeURIComponent(ctx.session.profile.id);

    if (toolName === 'waka_get_context') {
      const parsed = getContextArgs.safeParse(rawArgs);
      if (!parsed.success) return { response: rpcOk(id, toolText('Invalid arguments: topic must be 2 to 300 characters.', true)) };
      const brief = await buildContextBrief(getDatabase, ctx, parsed.data.topic);
      await recordDirectMcpRead(db, ctx.session, 'context', parsed.data.topic ?? null);
      return { response: rpcOk(id, toolText(brief)) };
    }

    if (toolName === 'waka_recall') {
      const parsed = recallArgs.safeParse(rawArgs);
      if (!parsed.success) return { response: rpcOk(id, toolText('Invalid arguments: query must be 2 to 500 characters.', true)) };
      const res = await internalFetch(getDatabase, ctx, `/recall?profile=${profileParam}&q=${encodeURIComponent(parsed.data.query)}`);
      const body = await res.json().catch(() => null) as { error?: string; recall?: { state?: string; matches?: unknown[] } } | null;
      if (res.status === 429) {
        const retryAfter = Number(res.headers.get('Retry-After') ?? '60') || 60;
        return {
          httpStatus: 429,
          retryAfter,
          response: rpcErr(id, -32029, body?.error ?? 'Recall attempt limit reached.'),
        };
      }
      if (!res.ok) {
        return { response: rpcOk(id, toolText(body?.error ?? 'Semantic recall is currently unavailable. Try waka_list_signals or waka_list_inspirations.', true)) };
      }
      await recordDirectMcpRead(db, ctx.session, 'recall', parsed.data.query);
      if (!body?.recall?.matches?.length) {
        return { response: rpcOk(id, toolText(`Nothing in memory stands near "${parsed.data.query}".`)) };
      }
      return { response: rpcOk(id, toolText(JSON.stringify(body.recall, null, 2))) };
    }

    if (toolName === 'waka_get_principles') {
      const res = await internalFetch(getDatabase, ctx, `/principles.md?profile=${profileParam}`, { headers: { Accept: 'text/markdown' } });
      if (!res.ok) return { response: rpcOk(id, toolText('Could not load principles.', true)) };
      const md = await res.text();
      await recordDirectMcpRead(db, ctx.session, 'principles', String(md.match(/^\d+\. `p-[0-9a-f]{8}`/gm)?.length ?? 0));
      return { response: rpcOk(id, toolText(md.trim() || 'No principles yet for this profile.')) };
    }

    if (toolName === 'waka_get_top_of_mind') {
      const parsed = topOfMindArgs.safeParse(rawArgs);
      if (!parsed.success) return { response: rpcOk(id, toolText('Invalid arguments.', true)) };
      const qs = parsed.data.includeDismissed ? `&includeDismissed=true` : '';
      const res = await internalFetch(getDatabase, ctx, `/top-of-mind?profile=${profileParam}${qs}`);
      if (!res.ok) return { response: rpcOk(id, toolText('Could not load top of mind.', true)) };
      const json = await res.json().catch(() => null);
      await recordDirectMcpRead(db, ctx.session, 'top_of_mind', null);
      return { response: rpcOk(id, toolText(formatTopOfMindMarkdown(json))) };
    }

    if (toolName === 'waka_list_signals') {
      const parsed = listSignalsArgs.safeParse(rawArgs);
      if (!parsed.success) return { response: rpcOk(id, toolText('Invalid arguments.', true)) };
      const params = new URLSearchParams({ profile: ctx.session.profile.id, limit: String(parsed.data.limit ?? 20) });
      if (parsed.data.status) params.set('status', parsed.data.status);
      const res = await internalFetch(getDatabase, ctx, `/signals?${params.toString()}`);
      if (!res.ok) return { response: rpcOk(id, toolText('Could not load signals.', true)) };
      const json = await res.json().catch(() => null);
      await recordDirectMcpRead(db, ctx.session, 'signals', null);
      return { response: rpcOk(id, toolText(JSON.stringify(json, null, 2))) };
    }

    if (toolName === 'waka_get_signal') {
      const parsed = getSignalArgs.safeParse(rawArgs);
      if (!parsed.success) return { response: rpcOk(id, toolText('Invalid signalId.', true)) };
      const res = await internalFetch(getDatabase, ctx, `/signals/${parsed.data.signalId}?profile=${profileParam}`);
      if (!res.ok) return { response: rpcOk(id, toolText('Signal not found.', true)) };
      const json = await res.json().catch(() => null);
      await recordDirectMcpRead(db, ctx.session, 'signals', null);
      return { response: rpcOk(id, toolText(JSON.stringify(json, null, 2))) };
    }

    if (toolName === 'waka_list_inspirations') {
      const parsed = listInspirationsArgs.safeParse(rawArgs);
      if (!parsed.success) return { response: rpcOk(id, toolText('Invalid arguments.', true)) };
      const params = new URLSearchParams({ profile: ctx.session.profile.id, limit: String(parsed.data.limit ?? 20) });
      if (parsed.data.query) params.set('q', parsed.data.query);
      if (parsed.data.cursor) params.set('cursor', parsed.data.cursor);
      const res = await internalFetch(getDatabase, ctx, `/inspirations?${params.toString()}`);
      if (!res.ok) return { response: rpcOk(id, toolText('Could not load inspirations.', true)) };
      const json = await res.json().catch(() => null);
      await recordDirectMcpRead(db, ctx.session, 'inspirations', parsed.data.query ?? null);
      return { response: rpcOk(id, toolText(JSON.stringify(json, null, 2))) };
    }

    if (toolName === 'waka_get_inspiration') {
      const parsed = getInspirationArgs.safeParse(rawArgs);
      if (!parsed.success) return { response: rpcOk(id, toolText('Invalid inspirationId.', true)) };
      const res = await internalFetch(getDatabase, ctx, `/inspirations/${parsed.data.inspirationId}?profile=${profileParam}`);
      if (!res.ok) return { response: rpcOk(id, toolText('Inspiration not found.', true)) };
      const json = await res.json().catch(() => null);
      await recordDirectMcpRead(db, ctx.session, 'inspiration', null);
      return { response: rpcOk(id, toolText(JSON.stringify(json, null, 2))) };
    }

    if (toolName === 'waka_save_inspiration') {
      const parsed = saveInspirationArgs.safeParse(rawArgs);
      if (!parsed.success) {
        return { response: rpcOk(id, toolText('Invalid arguments: provide non-empty text (up to 8192 chars).', true)) };
      }
      const headers: Record<string, string> = {};
      if (parsed.data.requestId) headers['Idempotency-Key'] = parsed.data.requestId;
      const res = await internalFetch(getDatabase, ctx, `/inspirations?profile=${profileParam}`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          text: parsed.data.text,
          source: 'app',
          ...(parsed.data.kind ? { kind: parsed.data.kind } : {}),
          ...(parsed.data.reflections ? { reflections: parsed.data.reflections } : {}),
        }),
      });
      const json = await res.json().catch(() => null) as { id?: string; inspiration?: { id?: string }; error?: string } | null;
      if (!res.ok) {
        return { response: rpcOk(id, toolText(json?.error ?? 'Could not save inspiration.', true)) };
      }
      const savedId = json?.inspiration?.id ?? json?.id ?? 'saved';
      return { response: rpcOk(id, toolText(`Saved into WAKA (id: ${savedId}).`)) };
    }

    return { response: rpcErr(id, -32601, `Unknown tool: ${toolName}`) };
  }

  return { response: rpcErr(id, -32601, `Method not found: ${req.method}`) };
}
