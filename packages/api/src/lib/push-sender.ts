/**
 * Native APNs (iOS HTTP/2 ES256) and FCM (Android HTTP v1 OAuth2 RS256) push
 * delivery transport with zero third-party SDK dependencies.
 *
 * Security & operational invariants:
 * - Credentials are read from environment (bound only to the API Lambda via SST
 *   Secrets `ApnsKeyP8` and `FcmServiceAccountJson`).
 * - A shared module-level singleton (`defaultPushSender`) caches APNs ES256 JWTs
 *   (45 min TTL, satisfying Apple's 20-min minimum reuse window) and FCM OAuth2
 *   access tokens across requests on a warm Lambda container.
 * - All outbound fetches set `redirect: 'error'` so credentials are never
 *   forwarded across HTTP redirects.
 * - APNs HTTP/2 sessions handle `GOAWAY`, stream `close`, and synchronous
 *   `client.request()` failures cleanly, and enforce a bounded overall batch
 *   deadline so the API Lambda can record delivery counts before its 60s timeout.
 * - Neither raw device tokens, notification contents, nor private keys are ever
 *   written to logs (`log-content-gate.test.ts`).
 * - ONLY "UNREGISTERED" IS A PHONE'S END (`"dead"`: the caller deletes its row). A key,
 *   topic, project or sandbox setting of ours that is wrong is answered with
 *   `BadDeviceToken`, `DeviceTokenNotForTopic` or `SENDER_ID_MISMATCH` for every phone
 *   there is, and one such send would have forgotten all of them.
 * - Every notice says until when it is worth telling: a phone that was off gets it by
 *   then or not at all.
 */
import crypto from 'node:crypto';
import http2 from 'node:http2';

import type { PushPlatform } from '../db/schema-push.js';

export interface PushMessage {
  platform: PushPlatform;
  token: string;
  title: string;
  body: string;
  /** Validated internal app path opened on tap (e.g. `/together/c/...`). */
  path: string;
  /** Not a minute later: where the phone is, the night begins. */
  until: Date;
  /** Android notification channel ID (matches `AndroidManifest.xml` & `native.ts`). */
  channelId?: string;
}

export type PushDeliveryOutcome = 'sent' | 'dead' | 'failed' | 'unconfigured';

export interface PushBatchItemResult {
  token: string;
  platform: PushPlatform;
  outcome: PushDeliveryOutcome;
  /** Provider status/reason code for diagnostics (never contains tokens or user text). */
  reason?: string;
}

export interface PushDeliveryStatus {
  ios: {
    configured: boolean;
    sandbox: boolean;
    bundleId: string;
  };
  android: {
    configured: boolean;
  };
}

export interface PushSendOptions {
  /** Overall batch deadline in ms so callers finish before Lambda's 60s timeout. */
  deadlineMs?: number;
}

export interface PushSender {
  status(): PushDeliveryStatus;
  sendBatch(messages: readonly PushMessage[], options?: PushSendOptions): Promise<PushBatchItemResult[]>;
}

export interface ApnsConfig {
  keyP8: string;
  keyId: string;
  teamId: string;
  bundleId: string;
  sandbox: boolean;
}

export interface FcmConfig {
  projectId: string;
  clientEmail: string;
  privateKey: string;
  tokenUri: string;
}

const DEFAULT_ANDROID_CHANNEL = 'people';
const DEFAULT_FCM_TOKEN_URI = 'https://oauth2.googleapis.com/token';
const APNS_JWT_TTL_MS = 45 * 60 * 1000; // Apple allows 60m; refresh at 45m.
const APNS_REQUEST_TIMEOUT_MS = 10_000;
const FCM_REQUEST_TIMEOUT_MS = 10_000;
const DEFAULT_BATCH_DEADLINE_MS = 45_000;
const BATCH_CONCURRENCY = 16;

const APNS_ID_RE = /^[A-Z0-9]{10}$/;
const BUNDLE_ID_RE = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,62}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,62}[A-Za-z0-9])?){1,8}$/;
const PROJECT_ID_RE = /^[a-z][a-z0-9-]{3,62}$/;

function base64Url(input: Buffer | string): string {
  return Buffer.from(input).toString('base64url');
}

/** Accepts raw PEM, escaped `\n` PEM, or base64-encoded PEM so secret storage cannot mangle newlines. */
export function normalizePemMaterial(raw: string | undefined): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (trimmed.includes('-----BEGIN')) {
    return trimmed.replace(/\\n/g, '\n');
  }
  try {
    const decoded = Buffer.from(trimmed, 'base64').toString('utf8').trim();
    if (decoded.includes('-----BEGIN')) {
      return decoded.replace(/\\n/g, '\n');
    }
  } catch {
    return null;
  }
  return null;
}

export function defaultApnsBundleId(env: NodeJS.ProcessEnv = process.env): string {
  const configured = env.WAKA_APNS_BUNDLE_ID?.trim();
  if (configured && BUNDLE_ID_RE.test(configured)) return configured;
  const stage = env.WAKA_STAGE?.trim();
  if (stage === 'development' || stage === 'dev') return 'im.waka.app.dev';
  return 'im.waka.app';
}

export function parseApnsConfig(env: NodeJS.ProcessEnv = process.env): ApnsConfig | null {
  const keyP8 = normalizePemMaterial(env.APNS_KEY_P8);
  const keyId = env.WAKA_APNS_KEY_ID?.trim() ?? '';
  const teamId = env.WAKA_APNS_TEAM_ID?.trim() ?? '';
  const bundleId = defaultApnsBundleId(env);
  if (!keyP8 || !APNS_ID_RE.test(keyId) || !APNS_ID_RE.test(teamId) || !BUNDLE_ID_RE.test(bundleId)) {
    return null;
  }
  try {
    crypto.createPrivateKey(keyP8);
  } catch {
    return null;
  }
  return {
    keyP8,
    keyId,
    teamId,
    bundleId,
    sandbox: env.WAKA_APNS_SANDBOX === '1',
  };
}

/** Accepts raw JSON or base64-encoded Google Service Account JSON. */
export function parseFcmConfig(env: NodeJS.ProcessEnv = process.env): FcmConfig | null {
  const raw = env.FCM_SERVICE_ACCOUNT_JSON?.trim();
  if (!raw) return null;
  let parsed: unknown;
  try {
    const jsonText = raw.startsWith('{') ? raw : Buffer.from(raw, 'base64').toString('utf8');
    parsed = JSON.parse(jsonText);
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== 'object') return null;
  const obj = parsed as Record<string, unknown>;
  const projectId = typeof obj.project_id === 'string' ? obj.project_id.trim() : '';
  const clientEmail = typeof obj.client_email === 'string' ? obj.client_email.trim() : '';
  const privateKey = normalizePemMaterial(typeof obj.private_key === 'string' ? obj.private_key : undefined);
  const rawTokenUri = typeof obj.token_uri === 'string' ? obj.token_uri.trim() : DEFAULT_FCM_TOKEN_URI;

  if (!PROJECT_ID_RE.test(projectId) || !clientEmail.includes('@') || !privateKey) return null;
  let tokenUri = DEFAULT_FCM_TOKEN_URI;
  try {
    const url = new URL(rawTokenUri);
    if (url.protocol !== 'https:' || url.hostname !== 'oauth2.googleapis.com') return null;
    tokenUri = url.toString();
  } catch {
    return null;
  }
  try {
    crypto.createPrivateKey(privateKey);
  } catch {
    return null;
  }
  return { projectId, clientEmail, privateKey, tokenUri };
}

export function readPushDeliveryStatus(env: NodeJS.ProcessEnv = process.env): PushDeliveryStatus {
  const apns = parseApnsConfig(env);
  const fcm = parseFcmConfig(env);
  return {
    ios: {
      configured: Boolean(apns),
      sandbox: apns ? apns.sandbox : env.WAKA_APNS_SANDBOX === '1',
      bundleId: apns ? apns.bundleId : defaultApnsBundleId(env),
    },
    android: {
      configured: Boolean(fcm),
    },
  };
}

/** Signs an APNs ES256 provider JWT using raw IEEE-P1363 signature encoding. */
export function signApnsJwt(config: ApnsConfig, nowMs = Date.now()): string {
  const header = base64Url(JSON.stringify({ alg: 'ES256', kid: config.keyId }));
  const payload = base64Url(JSON.stringify({ iss: config.teamId, iat: Math.floor(nowMs / 1000) }));
  const signingInput = `${header}.${payload}`;
  const signature = crypto.sign('sha256', Buffer.from(signingInput), {
    key: config.keyP8,
    dsaEncoding: 'ieee-p1363',
  });
  return `${signingInput}.${base64Url(signature)}`;
}

/** Signs an RS256 Google OAuth2 JWT assertion for FCM HTTP v1. */
export function signFcmOAuthAssertion(config: FcmConfig, nowMs = Date.now()): string {
  const iat = Math.floor(nowMs / 1000);
  const header = base64Url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const payload = base64Url(
    JSON.stringify({
      iss: config.clientEmail,
      scope: 'https://www.googleapis.com/auth/firebase.messaging',
      aud: config.tokenUri,
      iat,
      exp: iat + 3600,
    }),
  );
  const signingInput = `${header}.${payload}`;
  const signature = crypto.sign('RSA-SHA256', Buffer.from(signingInput), config.privateKey);
  return `${signingInput}.${base64Url(signature)}`;
}

export function classifyApnsResponse(status: number, responseBody: string): { outcome: PushDeliveryOutcome; reason?: string } {
  if (status === 200) return { outcome: 'sent' };
  let reason: string | undefined;
  try {
    const parsed = JSON.parse(responseBody) as { reason?: unknown };
    if (typeof parsed?.reason === 'string' && parsed.reason.length <= 64) {
      reason = parsed.reason;
    }
  } catch {
    // Non-JSON error body
  }
  if (reason === 'Unregistered') return { outcome: 'dead', reason };
  return { outcome: 'failed', reason: reason ?? `http_${status}` };
}

export function classifyFcmResponse(status: number, responseBody: string): { outcome: PushDeliveryOutcome; reason?: string } {
  if (status >= 200 && status < 300) return { outcome: 'sent' };
  let errorCode: string | undefined;
  let errorStatus: string | undefined;
  try {
    const parsed = JSON.parse(responseBody) as {
      error?: {
        status?: unknown;
        details?: Array<{ errorCode?: unknown }>;
      };
    };
    if (typeof parsed?.error?.status === 'string') errorStatus = parsed.error.status;
    for (const detail of parsed?.error?.details ?? []) {
      if (typeof detail?.errorCode === 'string') {
        errorCode = detail.errorCode;
        break;
      }
    }
  } catch {
    // Non-JSON error body
  }
  if (errorCode === 'UNREGISTERED') return { outcome: 'dead', reason: errorCode };
  return { outcome: 'failed', reason: errorCode ?? errorStatus ?? `http_${status}` };
}

export function buildApnsPayload(message: PushMessage): string {
  return JSON.stringify({
    aps: {
      alert: {
        title: message.title,
        body: message.body,
      },
      sound: 'default',
    },
    path: message.path,
  });
}

export function buildFcmPayload(message: PushMessage, now = Date.now()): string {
  return JSON.stringify({
    message: {
      token: message.token,
      notification: {
        title: message.title,
        body: message.body,
      },
      data: {
        path: message.path,
      },
      android: {
        priority: 'high',
        ttl: `${Math.max(0, Math.floor((message.until.getTime() - now) / 1000))}s`,
        notification: {
          channel_id: message.channelId ?? DEFAULT_ANDROID_CHANNEL,
          sound: 'default',
        },
      },
    },
  });
}

export const apnsHeaders = (config: ApnsConfig, jwt: string, message: PushMessage) => ({
  ':method': 'POST',
  ':path': `/3/device/${encodeURIComponent(message.token)}`,
  authorization: `bearer ${jwt}`,
  'apns-topic': config.bundleId,
  'apns-push-type': 'alert',
  'apns-priority': '10',
  'apns-expiration': String(Math.floor(message.until.getTime() / 1000)),
  'content-type': 'application/json',
});
const tooLate = (message: PushMessage, now = Date.now()) => message.until.getTime() <= now;

async function runBounded<T, R>(
  items: readonly T[],
  limit: number,
  worker: (item: T) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let cursor = 0;
  const runners = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (cursor < items.length) {
      const idx = cursor++;
      results[idx] = await worker(items[idx]!);
    }
  });
  await Promise.all(runners);
  return results;
}

function sendOneApnsRequest(
  client: http2.ClientHttp2Session,
  config: ApnsConfig,
  jwt: string,
  message: PushMessage,
  timeoutMs: number,
): Promise<PushBatchItemResult> {
  return new Promise((resolve) => {
    let settled = false;
    const finish = (outcome: PushDeliveryOutcome, reason?: string) => {
      if (settled) return;
      settled = true;
      resolve({ token: message.token, platform: 'ios', outcome, ...(reason ? { reason } : {}) });
    };

    if (timeoutMs <= 0) {
      finish('failed', 'batch_deadline');
      return;
    }

    if (client.closed || client.destroyed) {
      finish('failed', 'session_closed');
      return;
    }

    if (tooLate(message)) {
      finish('failed', 'too_late');
      return;
    }

    let req: http2.ClientHttp2Stream;
    try {
      req = client.request(apnsHeaders(config, jwt, message));
    } catch {
      finish('failed', 'session_unavailable');
      return;
    }

    let status = 0;
    const chunks: Buffer[] = [];
    req.setTimeout(timeoutMs, () => {
      try {
        req.close(http2.constants.NGHTTP2_CANCEL);
      } catch {
        // Ignore stream close errors on timeout.
      }
      finish('failed', 'timeout');
    });
    req.on('response', (headers) => {
      status = Number(headers[':status'] ?? 0);
    });
    req.on('data', (chunk: Buffer | string) => {
      if (chunks.reduce((sum, part) => sum + part.length, 0) < 4096) {
        chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
      }
    });
    req.on('end', () => {
      const body = Buffer.concat(chunks).toString('utf8');
      const classified = classifyApnsResponse(status, body);
      finish(classified.outcome, classified.reason);
    });
    req.on('error', () => {
      finish('failed', 'stream_error');
    });
    req.on('close', () => {
      finish('failed', 'stream_closed');
    });
    try {
      req.end(buildApnsPayload(message));
    } catch {
      finish('failed', 'stream_write_error');
    }
  });
}

function closeHttp2Gracefully(session: http2.ClientHttp2Session): void {
  try {
    session.close();
  } catch {
    // Ignore close errors.
  }
  const timer = setTimeout(() => {
    if (!session.destroyed) {
      try {
        session.destroy();
      } catch {
        // Ignore destroy errors.
      }
    }
  }, 1000);
  timer.unref?.();
}

export interface LivePushSenderDeps {
  env?: NodeJS.ProcessEnv;
  fetchImpl?: typeof fetch;
  now?: () => number;
  apnsBatchExecutor?: (
    config: ApnsConfig,
    jwt: string,
    messages: readonly PushMessage[],
  ) => Promise<PushBatchItemResult[]>;
}

export function createLivePushSender(deps: LivePushSenderDeps = {}): PushSender {
  const getEnv = () => deps.env ?? process.env;
  const fetchImpl = deps.fetchImpl ?? fetch;
  const now = deps.now ?? (() => Date.now());

  let cachedApnsJwt: { fingerprint: string; jwt: string; expiresAt: number } | null = null;
  let cachedFcmToken: { fingerprint: string; accessToken: string; expiresAt: number } | null = null;

  function getApnsJwt(config: ApnsConfig): string {
    const fingerprint = `${config.keyId}:${config.teamId}:${crypto.createHash('sha256').update(config.keyP8).digest('hex').slice(0, 12)}`;
    const nowMs = now();
    if (cachedApnsJwt && cachedApnsJwt.fingerprint === fingerprint && cachedApnsJwt.expiresAt > nowMs) {
      return cachedApnsJwt.jwt;
    }
    const jwt = signApnsJwt(config, nowMs);
    cachedApnsJwt = { fingerprint, jwt, expiresAt: nowMs + APNS_JWT_TTL_MS };
    return jwt;
  }

  async function getFcmAccessToken(config: FcmConfig, remainingMs: number): Promise<string | null> {
    const fingerprint = `${config.projectId}:${config.clientEmail}:${crypto.createHash('sha256').update(config.privateKey).digest('hex').slice(0, 12)}`;
    const nowMs = now();
    if (cachedFcmToken && cachedFcmToken.fingerprint === fingerprint && cachedFcmToken.expiresAt > nowMs) {
      return cachedFcmToken.accessToken;
    }
    if (remainingMs <= 0) return null;
    const assertion = signFcmOAuthAssertion(config, nowMs);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), Math.min(FCM_REQUEST_TIMEOUT_MS, remainingMs));
    try {
      const response = await fetchImpl(config.tokenUri, {
        method: 'POST',
        redirect: 'error',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
          assertion,
        }).toString(),
        signal: controller.signal,
      });
      if (!response.ok) return null;
      const data = (await response.json()) as { access_token?: unknown; expires_in?: unknown };
      if (typeof data.access_token !== 'string' || !data.access_token) return null;
      const ttlSeconds = typeof data.expires_in === 'number' && data.expires_in > 120 ? data.expires_in - 60 : 3000;
      cachedFcmToken = {
        fingerprint,
        accessToken: data.access_token,
        expiresAt: nowMs + ttlSeconds * 1000,
      };
      return data.access_token;
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }
  }

  async function sendApnsBatch(
    config: ApnsConfig,
    messages: readonly PushMessage[],
    deadlineAt: number,
  ): Promise<PushBatchItemResult[]> {
    const jwt = getApnsJwt(config);
    if (deps.apnsBatchExecutor) {
      return deps.apnsBatchExecutor(config, jwt, messages);
    }
    const authority = config.sandbox ? 'https://api.sandbox.push.apple.com' : 'https://api.push.apple.com';
    const openedSessions: http2.ClientHttp2Session[] = [];
    const openSession = (): { session: http2.ClientHttp2Session; isDraining: () => boolean } => {
      let draining = false;
      const session = http2.connect(authority);
      session.on('error', () => {
        draining = true;
      });
      session.on('goaway', () => {
        draining = true;
      });
      session.on('close', () => {
        draining = true;
      });
      openedSessions.push(session);
      return { session, isDraining: () => draining || session.closed || session.destroyed };
    };

    let active = openSession();
    const currentSession = () => {
      if (active.isDraining()) active = openSession();
      return active.session;
    };

    try {
      return await runBounded(messages, BATCH_CONCURRENCY, (message) => {
        const remaining = deadlineAt - now();
        if (remaining <= 0) {
          return Promise.resolve({
            token: message.token,
            platform: 'ios' as const,
            outcome: 'failed' as const,
            reason: 'batch_deadline',
          });
        }
        return sendOneApnsRequest(
          currentSession(),
          config,
          jwt,
          message,
          Math.min(APNS_REQUEST_TIMEOUT_MS, remaining),
        );
      });
    } finally {
      for (const session of openedSessions) closeHttp2Gracefully(session);
    }
  }

  async function sendFcmBatch(
    config: FcmConfig,
    messages: readonly PushMessage[],
    deadlineAt: number,
  ): Promise<PushBatchItemResult[]> {
    const accessToken = await getFcmAccessToken(config, deadlineAt - now());
    if (!accessToken) {
      return messages.map((message) => ({
        token: message.token,
        platform: 'android' as const,
        outcome: 'failed' as const,
        reason: 'oauth_failed',
      }));
    }
    const endpoint = `https://fcm.googleapis.com/v1/projects/${encodeURIComponent(config.projectId)}/messages:send`;
    return runBounded(messages, BATCH_CONCURRENCY, async (message) => {
      if (tooLate(message, now())) {
        return { token: message.token, platform: 'android' as const, outcome: 'failed' as const, reason: 'too_late' };
      }
      const remaining = deadlineAt - now();
      if (remaining <= 0) {
        return {
          token: message.token,
          platform: 'android' as const,
          outcome: 'failed' as const,
          reason: 'batch_deadline',
        };
      }
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), Math.min(FCM_REQUEST_TIMEOUT_MS, remaining));
      try {
        const response = await fetchImpl(endpoint, {
          method: 'POST',
          redirect: 'error',
          headers: {
            Authorization: `Bearer ${accessToken}`,
            'Content-Type': 'application/json',
          },
          body: buildFcmPayload(message, now()),
          signal: controller.signal,
        });
        const body = await response.text();
        const classified = classifyFcmResponse(response.status, body);
        return {
          token: message.token,
          platform: 'android' as const,
          outcome: classified.outcome,
          ...(classified.reason ? { reason: classified.reason } : {}),
        };
      } catch {
        return {
          token: message.token,
          platform: 'android' as const,
          outcome: 'failed' as const,
          reason: 'network_error',
        };
      } finally {
        clearTimeout(timer);
      }
    });
  }

  return {
    status() {
      return readPushDeliveryStatus(getEnv());
    },
    async sendBatch(messages, options = {}) {
      if (!messages.length) return [];
      const env = getEnv();
      const apns = parseApnsConfig(env);
      const fcm = parseFcmConfig(env);
      const deadlineAt = now() + (options.deadlineMs ?? DEFAULT_BATCH_DEADLINE_MS);
      const iosMessages = messages.filter((m) => m.platform === 'ios');
      const androidMessages = messages.filter((m) => m.platform === 'android');

      const [iosResults, androidResults] = await Promise.all([
        iosMessages.length
          ? apns
            ? sendApnsBatch(apns, iosMessages, deadlineAt)
            : Promise.resolve(
                iosMessages.map((m) => ({
                  token: m.token,
                  platform: 'ios' as const,
                  outcome: 'unconfigured' as const,
                  reason: 'apns_unconfigured',
                })),
              )
          : Promise.resolve([]),
        androidMessages.length
          ? fcm
            ? sendFcmBatch(fcm, androidMessages, deadlineAt)
            : Promise.resolve(
                androidMessages.map((m) => ({
                  token: m.token,
                  platform: 'android' as const,
                  outcome: 'unconfigured' as const,
                  reason: 'fcm_unconfigured',
                })),
              )
          : Promise.resolve([]),
      ]);

      return [...iosResults, ...androidResults];
    },
  };
}

/** Module-level singleton preserving APNs JWT & FCM OAuth token caches across warm Lambda invocations. */
export const defaultPushSender: PushSender = createLivePushSender();
