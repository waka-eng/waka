/**
 * Unit tests for native APNs (ES256 HTTP/2) and FCM (RS256 OAuth2 HTTP v1) push sender.
 *
 * Uses freshly generated ephemeral ECDSA P-256 and RSA-2048 key pairs in memory so
 * real cryptographic JWT signing and verification run without any committed keys or
 * network calls.
 */
import crypto from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';

import {
  apnsHeaders,
  buildApnsPayload,
  buildFcmPayload,
  classifyApnsResponse,
  classifyFcmResponse,
  createLivePushSender,
  normalizePemMaterial,
  parseApnsConfig,
  parseFcmConfig,
  readPushDeliveryStatus,
  signApnsJwt,
  signFcmOAuthAssertion,
} from './push-sender.js';

const EC_PAIR = crypto.generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
const EC_PRIVATE_PEM = EC_PAIR.privateKey.export({ type: 'pkcs8', format: 'pem' }).toString();
const RSA_PAIR = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
const RSA_PRIVATE_PEM = RSA_PAIR.privateKey.export({ type: 'pkcs8', format: 'pem' }).toString();

const VALID_APNS_ENV: NodeJS.ProcessEnv = {
  APNS_KEY_P8: EC_PRIVATE_PEM,
  WAKA_APNS_KEY_ID: 'AB12CD34EF',
  WAKA_APNS_TEAM_ID: '9Z8Y7X6W5V',
  WAKA_APNS_BUNDLE_ID: 'im.waka.app',
  WAKA_APNS_SANDBOX: '0',
};

const VALID_FCM_JSON = JSON.stringify({
  project_id: 'waka-mobile-app',
  client_email: 'firebase-adminsdk@waka-mobile-app.iam.gserviceaccount.com',
  private_key: RSA_PRIVATE_PEM,
  token_uri: 'https://oauth2.googleapis.com/token',
});

const UNTIL = new Date(Date.now() + 3_600_000);

describe('push credential parsing', () => {
  it('accepts raw PEM, escaped-newline PEM, and base64-encoded PEM for APNs', () => {
    const escaped = EC_PRIVATE_PEM.replace(/\n/g, '\\n');
    const b64 = Buffer.from(EC_PRIVATE_PEM, 'utf8').toString('base64');
    expect(normalizePemMaterial(escaped)).toContain('-----BEGIN PRIVATE KEY-----');
    expect(normalizePemMaterial(b64)).toContain('-----BEGIN PRIVATE KEY-----');
    expect(parseApnsConfig({ ...VALID_APNS_ENV, APNS_KEY_P8: b64 })).toMatchObject({
      keyId: 'AB12CD34EF',
      teamId: '9Z8Y7X6W5V',
      bundleId: 'im.waka.app',
      sandbox: false,
    });
  });

  it('rejects malformed APNs IDs or broken PEM keys', () => {
    expect(parseApnsConfig({ ...VALID_APNS_ENV, WAKA_APNS_KEY_ID: 'short' })).toBeNull();
    expect(parseApnsConfig({ ...VALID_APNS_ENV, APNS_KEY_P8: 'not-a-key' })).toBeNull();
  });

  it('accepts raw JSON and base64-encoded JSON for FCM service account and rejects non-Google token_uri', () => {
    const b64 = Buffer.from(VALID_FCM_JSON, 'utf8').toString('base64');
    expect(parseFcmConfig({ FCM_SERVICE_ACCOUNT_JSON: VALID_FCM_JSON })).toMatchObject({
      projectId: 'waka-mobile-app',
    });
    expect(parseFcmConfig({ FCM_SERVICE_ACCOUNT_JSON: b64 })).toMatchObject({
      projectId: 'waka-mobile-app',
    });
    const evilJson = JSON.stringify({
      project_id: 'waka-mobile-app',
      client_email: 'a@b.iam.gserviceaccount.com',
      private_key: RSA_PRIVATE_PEM,
      token_uri: 'https://evil.example/token',
    });
    expect(parseFcmConfig({ FCM_SERVICE_ACCOUNT_JSON: evilJson })).toBeNull();
  });

  it('reports delivery status without leaking secrets', () => {
    const status = readPushDeliveryStatus({ ...VALID_APNS_ENV, WAKA_APNS_SANDBOX: '1' });
    expect(status).toEqual({
      ios: { configured: true, sandbox: true, bundleId: 'im.waka.app' },
      android: { configured: false },
    });
  });
});

describe('cryptographic JWT signing', () => {
  it('signs a verifiable ES256 APNs JWT using IEEE-P1363 64-byte encoding', () => {
    const config = parseApnsConfig(VALID_APNS_ENV)!;
    const jwt = signApnsJwt(config, 1_800_000_000_000);
    const [headB64, payloadB64, sigB64] = jwt.split('.');
    expect(JSON.parse(Buffer.from(headB64!, 'base64url').toString('utf8'))).toEqual({
      alg: 'ES256',
      kid: 'AB12CD34EF',
    });
    expect(JSON.parse(Buffer.from(payloadB64!, 'base64url').toString('utf8'))).toEqual({
      iss: '9Z8Y7X6W5V',
      iat: 1_800_000_000,
    });
    const sig = Buffer.from(sigB64!, 'base64url');
    expect(sig.length).toBe(64);
    const verified = crypto.verify(
      'sha256',
      Buffer.from(`${headB64}.${payloadB64}`),
      { key: EC_PAIR.publicKey, dsaEncoding: 'ieee-p1363' },
      sig,
    );
    expect(verified).toBe(true);
  });

  it('signs a verifiable RS256 Google OAuth2 assertion for FCM', () => {
    const config = parseFcmConfig({ FCM_SERVICE_ACCOUNT_JSON: VALID_FCM_JSON })!;
    const jwt = signFcmOAuthAssertion(config, 1_800_000_000_000);
    const [headB64, payloadB64, sigB64] = jwt.split('.');
    const payload = JSON.parse(Buffer.from(payloadB64!, 'base64url').toString('utf8'));
    expect(payload).toMatchObject({
      iss: config.clientEmail,
      scope: 'https://www.googleapis.com/auth/firebase.messaging',
      aud: 'https://oauth2.googleapis.com/token',
      iat: 1_800_000_000,
      exp: 1_800_003_600,
    });
    const verified = crypto.verify(
      'RSA-SHA256',
      Buffer.from(`${headB64}.${payloadB64}`),
      RSA_PAIR.publicKey,
      Buffer.from(sigB64!, 'base64url'),
    );
    expect(verified).toBe(true);
  });
});

describe('response classification and payload builders', () => {
  it('classifies APNs responses accurately', () => {
    expect(classifyApnsResponse(200, '')).toEqual({ outcome: 'sent' });
    expect(classifyApnsResponse(410, '{"reason":"Unregistered"}')).toEqual({
      outcome: 'dead',
      reason: 'Unregistered',
    });
    /* A sandbox setting or a topic that is wrong says these of every phone there is. */
    for (const [status, reason] of [[400, 'BadDeviceToken'], [400, 'DeviceTokenNotForTopic'], [400, 'BadTopic'], [403, 'InvalidProviderToken'], [403, 'BadEnvironmentKeyInToken'], [410, 'ExpiredToken']] as const) {
      expect(classifyApnsResponse(status, JSON.stringify({ reason })), reason).toEqual({ outcome: 'failed', reason });
    }
    expect(classifyApnsResponse(410, 'not json')).toEqual({ outcome: 'failed', reason: 'http_410' });
    expect(classifyApnsResponse(429, '{"reason":"TooManyRequests"}')).toEqual({
      outcome: 'failed',
      reason: 'TooManyRequests',
    });
  });

  it('classifies FCM v1 responses accurately', () => {
    expect(classifyFcmResponse(200, '{"name":"projects/p/messages/1"}')).toEqual({ outcome: 'sent' });
    expect(
      classifyFcmResponse(
        404,
        JSON.stringify({ error: { status: 'NOT_FOUND', details: [{ errorCode: 'UNREGISTERED' }] } }),
      ),
    ).toEqual({ outcome: 'dead', reason: 'UNREGISTERED' });
    /* Another project's key, a project that is not there, words it did not take: ours to mend, and no phone's end. */
    for (const [status, error, reason] of [
      [403, { status: 'PERMISSION_DENIED', details: [{ errorCode: 'SENDER_ID_MISMATCH' }] }, 'SENDER_ID_MISMATCH'],
      [404, { status: 'NOT_FOUND' }, 'NOT_FOUND'],
      [400, { status: 'INVALID_ARGUMENT', message: 'The registration token is not a valid FCM registration token' }, 'INVALID_ARGUMENT'],
      [401, { status: 'UNAUTHENTICATED', details: [{ errorCode: 'THIRD_PARTY_AUTH_ERROR' }] }, 'THIRD_PARTY_AUTH_ERROR'],
    ] as const) {
      expect(classifyFcmResponse(status, JSON.stringify({ error })), reason).toEqual({ outcome: 'failed', reason });
    }
    expect(classifyFcmResponse(503, JSON.stringify({ error: { status: 'UNAVAILABLE' } }))).toEqual({
      outcome: 'failed',
      reason: 'UNAVAILABLE',
    });
  });

  it('builds APNs and FCM payloads with deep-link path and default Android channel', () => {
    const msg = {
      platform: 'android' as const,
      token: 'token-12345678',
      title: 'Google visit starts in 15 min',
      body: 'Open your notes before we head in.',
      path: '/together/c/11111111-1111-4111-8111-111111111111',
      until: new Date('2027-01-05T13:00:00Z'),
    };
    const now = Date.parse('2027-01-05T12:30:00.400Z');
    expect(apnsHeaders(parseApnsConfig(VALID_APNS_ENV)!, 'a.b.c', msg)).toMatchObject({ 'apns-expiration': '1799154000', 'apns-topic': 'im.waka.app' });
    expect(JSON.parse(buildApnsPayload(msg))).toEqual({
      aps: { alert: { title: msg.title, body: msg.body }, sound: 'default' },
      path: msg.path,
    });
    expect(JSON.parse(buildFcmPayload(msg, now))).toEqual({
      message: {
        token: msg.token,
        notification: { title: msg.title, body: msg.body },
        data: { path: msg.path },
        android: {
          priority: 'high',
          ttl: '1799s',
          notification: { channel_id: 'people', sound: 'default' },
        },
      },
    });
  });
});

describe('createLivePushSender batch execution', () => {
  it('dispatches iOS and Android batches, caches FCM OAuth token, and classifies dead tokens', async () => {
    const fetchMock = vi.fn<typeof fetch>(async (url) => {
      const target = String(url);
      if (target === 'https://oauth2.googleapis.com/token') {
        return new Response(JSON.stringify({ access_token: 'fcm-access-token', expires_in: 3600 }), { status: 200 });
      }
      if (target.includes('/projects/waka-mobile-app/messages:send')) {
        return new Response(JSON.stringify({ name: 'projects/waka-mobile-app/messages/ok' }), { status: 200 });
      }
      return new Response('unexpected', { status: 500 });
    });

    const apnsBatchExecutor = vi.fn(async (_cfg, jwt: string, messages: readonly { token: string }[]) => {
      expect(jwt.split('.')).toHaveLength(3);
      return messages.map((m) => ({
        token: m.token,
        platform: 'ios' as const,
        outcome: m.token.includes('dead') ? ('dead' as const) : ('sent' as const),
      }));
    });

    const sender = createLivePushSender({
      env: { ...VALID_APNS_ENV, FCM_SERVICE_ACCOUNT_JSON: VALID_FCM_JSON },
      fetchImpl: fetchMock,
      apnsBatchExecutor,
    });

    const first = await sender.sendBatch([
      { platform: 'ios', token: 'ios-live-token-1', title: 'Hi', body: 'World', path: '/', until: UNTIL },
      { platform: 'ios', token: 'ios-dead-token-2', title: 'Hi', body: 'World', path: '/', until: UNTIL },
      { platform: 'android', token: 'android-live-token-1', title: 'Hi', body: 'World', path: '/lists/waiting', until: UNTIL },
    ]);

    expect(first).toEqual([
      { token: 'ios-live-token-1', platform: 'ios', outcome: 'sent' },
      { token: 'ios-dead-token-2', platform: 'ios', outcome: 'dead' },
      { token: 'android-live-token-1', platform: 'android', outcome: 'sent' },
    ]);

    // Second batch reuses cached FCM OAuth token (no second token exchange call)
    // and enforces redirect: 'error' on every outbound fetch.
    await sender.sendBatch([
      { platform: 'android', token: 'android-live-token-2', title: 'Again', body: 'Fast', path: '/', until: UNTIL },
    ]);
    const oauthCalls = fetchMock.mock.calls.filter(([u]) => String(u) === 'https://oauth2.googleapis.com/token');
    expect(oauthCalls).toHaveLength(1);
    for (const [, init] of fetchMock.mock.calls) {
      expect(init?.redirect).toBe('error');
    }

    // Expired batch deadline fails cleanly without calling fetch.
    const beforeCalls = fetchMock.mock.calls.length;
    const expired = await sender.sendBatch(
      [{ platform: 'android', token: 'android-late-token', title: 'Late', body: 'Body', path: '/', until: UNTIL }],
      { deadlineMs: 0 },
    );
    expect(expired).toEqual([
      { token: 'android-late-token', platform: 'android', outcome: 'failed', reason: 'batch_deadline' },
    ]);
    expect(fetchMock.mock.calls.length).toBe(beforeCalls);
  });

  it('returns unconfigured cleanly when credentials are absent', async () => {
    const sender = createLivePushSender({ env: {} });
    const res = await sender.sendBatch([
      { platform: 'ios', token: 'ios-token-123456', title: 'T', body: 'B', path: '/', until: UNTIL },
      { platform: 'android', token: 'fcm-token-123456', title: 'T', body: 'B', path: '/', until: UNTIL },
    ]);
    expect(res).toEqual([
      { token: 'ios-token-123456', platform: 'ios', outcome: 'unconfigured', reason: 'apns_unconfigured' },
      { token: 'fcm-token-123456', platform: 'android', outcome: 'unconfigured', reason: 'fcm_unconfigured' },
    ]);
  });

  it('does not send what waited here until after its time', async () => {
    const asked: string[] = [];
    const sender = createLivePushSender({
      env: { FCM_SERVICE_ACCOUNT_JSON: VALID_FCM_JSON },
      fetchImpl: (async (url: unknown) => {
        asked.push(String(url));
        return new Response(JSON.stringify({ access_token: 'invented', expires_in: 3600 }), { status: 200 });
      }) as typeof fetch,
    });
    const late = { platform: 'android' as const, token: 'fcm-token-123456', title: 'T', body: 'B', path: '/', until: new Date(Date.now() - 1) };
    expect(await sender.sendBatch([late])).toEqual([{ token: late.token, platform: 'android', outcome: 'failed', reason: 'too_late' }]);
    expect(asked.filter((url) => url.includes('messages:send'))).toEqual([]);
  });
});
