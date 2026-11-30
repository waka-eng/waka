/** WHAT THIS MOCKS, AND WHY: Apple's key endpoint is a stubbed `fetch`
 * serving a key made here (`test/helpers/apple.ts`), so every signature is
 * real RS256 and nothing calls Apple. The verifier, the configuration
 * parser and the address rules run unchanged. */
import { generateKeyPairSync } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { appleClaims, FakeApple } from '../../test/helpers/apple.js';
import {
  appleAccountEmail, appleConfiguration, appleDisplayName, appleLinkableEmail, AppleTokenError, resetAppleKeyCache, verifyAppleIdentityToken,
} from './apple-sign-in.js';

const WEB_ID = 'im.waka.signin';
const RAW = 'r'.repeat(43);
let apple: FakeApple;
beforeEach(() => { resetAppleKeyCache(); apple = new FakeApple(); apple.serveKeys(); });
afterEach(() => { vi.unstubAllGlobals(); });

const reason = async (promise: Promise<unknown>) => {
  try { await promise; } catch (error) { return error instanceof AppleTokenError ? error.reason : `other:${String(error)}`; }
  return 'accepted';
};
const verify = (token: string, audiences = [WEB_ID], rawNonce = RAW) => verifyAppleIdentityToken(token, { audiences, rawNonce });

describe('an Apple identity token', () => {
  it('is accepted with a real signature, the right issuer, audience, expiry and nonce', async () => {
    const identity = await verify(apple.token(appleClaims({ sub: '000123.abc', aud: WEB_ID, rawNonce: RAW, email: 'Person@Example.test' })));
    expect(identity).toEqual({ sub: '000123.abc', audience: WEB_ID, email: 'person@example.test', emailVerified: true, privateRelay: false });
  });

  it('is refused when signed by any other key', async () => {
    const stranger = generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey;
    expect(await reason(verify(apple.token(appleClaims({ sub: 's', aud: WEB_ID, rawNonce: RAW }), { signWith: stranger })))).toBe('bad_signature');
  });

  it('is refused when its claims were changed after signing', async () => {
    const [head, , signature] = apple.token(appleClaims({ sub: 'victim', aud: WEB_ID, rawNonce: RAW })).split('.');
    const forged = Buffer.from(JSON.stringify(appleClaims({ sub: 'attacker', aud: WEB_ID, rawNonce: RAW }))).toString('base64url');
    expect(await reason(verify(`${head}.${forged}.${signature}`))).toBe('bad_signature');
  });

  it('is refused for any algorithm but RS256, before a key is looked up', async () => {
    const claims = Buffer.from(JSON.stringify(appleClaims({ sub: 's', aud: WEB_ID, rawNonce: RAW }))).toString('base64url');
    const none = `${Buffer.from(JSON.stringify({ alg: 'none', kid: apple.kid })).toString('base64url')}.${claims}.`;
    expect(await reason(verify(none))).toBe('bad_signature');
    expect(await reason(verify(apple.token(appleClaims({ sub: 's', aud: WEB_ID, rawNonce: RAW }), { alg: 'HS256' })))).toBe('bad_signature');
    expect(apple.keyFetches).toBe(0);
  });

  it('is refused from another issuer', async () => {
    expect(await reason(verify(apple.token({ ...appleClaims({ sub: 's', aud: WEB_ID, rawNonce: RAW }), iss: 'https://accounts.google.com' })))).toBe('wrong_issuer');
  });

  it('is refused for another audience, and for the app id on the web path', async () => {
    expect(await reason(verify(apple.token(appleClaims({ sub: 's', aud: 'com.someone.else', rawNonce: RAW }))))).toBe('wrong_audience');
    expect(await reason(verify(apple.token(appleClaims({ sub: 's', aud: 'im.waka.app', rawNonce: RAW }))))).toBe('wrong_audience');
    expect(await reason(verify(apple.token({ ...appleClaims({ sub: 's', aud: WEB_ID, rawNonce: RAW }), aud: [WEB_ID] })))).toBe('wrong_audience');
  });

  it('is refused once it has expired, or when it claims to be issued in the future', async () => {
    const past = Math.floor(Date.now() / 1000) - 1;
    expect(await reason(verify(apple.token(appleClaims({ sub: 's', aud: WEB_ID, rawNonce: RAW, exp: past }))))).toBe('expired');
    expect(await reason(verify(apple.token({ ...appleClaims({ sub: 's', aud: WEB_ID, rawNonce: RAW }), iat: Math.floor(Date.now() / 1000) + 3600 })))).toBe('expired');
  });

  it('is refused when its nonce is not the hash of the nonce this round trip holds', async () => {
    expect(await reason(verify(apple.token(appleClaims({ sub: 's', aud: WEB_ID, rawNonce: 'x'.repeat(43) }))))).toBe('nonce_mismatch');
    const { nonce: _dropped, ...withoutNonce } = appleClaims({ sub: 's', aud: WEB_ID, rawNonce: RAW });
    expect(await reason(verify(apple.token(withoutNonce)))).toBe('nonce_mismatch');
    /* the raw nonce itself, signed in place of its hash, is not the hash */
    expect(await reason(verify(apple.token({ ...appleClaims({ sub: 's', aud: WEB_ID, rawNonce: RAW }), nonce: RAW })))).toBe('nonce_mismatch');
  });

  it('is refused when malformed', async () => {
    expect(await reason(verify('not-a-token'))).toBe('malformed');
    expect(await reason(verify('a.b'))).toBe('malformed');
    expect(await reason(verify(`${'x'.repeat(9000)}.a.b`))).toBe('malformed');
  });

  it('marks a private relay address, which may make an account but never links one', async () => {
    const relay = await verify(apple.token(appleClaims({ sub: 's', aud: WEB_ID, rawNonce: RAW, email: 'abc123@privaterelay.appleid.com', relay: true })));
    expect(relay).toMatchObject({ email: 'abc123@privaterelay.appleid.com', emailVerified: true, privateRelay: true });
    expect(appleLinkableEmail(relay)).toBeNull();
    expect(appleAccountEmail(relay)).toBe('abc123@privaterelay.appleid.com');
    /* the relay domain alone marks it, whatever the flag says */
    const unflagged = await verify(apple.token(appleClaims({ sub: 's', aud: WEB_ID, rawNonce: RAW, email: 'abc@privaterelay.appleid.com' })));
    expect(unflagged.privateRelay).toBe(true);
  });

  it('carries no address on a later sign in that sent none, and treats an unverified one as none', async () => {
    const later = await verify(apple.token(appleClaims({ sub: 's', aud: WEB_ID, rawNonce: RAW })));
    expect(later).toMatchObject({ sub: 's', email: null, emailVerified: false });
    expect(appleAccountEmail(later)).toBeNull();
    const unverified = await verify(apple.token(appleClaims({ sub: 's', aud: WEB_ID, rawNonce: RAW, email: 'p@example.test', verified: 'false' })));
    expect(appleLinkableEmail(unverified)).toBeNull();
    expect(appleAccountEmail(unverified)).toBeNull();
    const boolean = await verify(apple.token(appleClaims({ sub: 's', aud: WEB_ID, rawNonce: RAW, email: 'p@example.test', verified: true })));
    expect(appleLinkableEmail(boolean)).toBe('p@example.test');
  });
});

describe("Apple's keys", () => {
  it('are fetched once and cached', async () => {
    for (let i = 0; i < 3; i++) await verify(apple.token(appleClaims({ sub: 's', aud: WEB_ID, rawNonce: RAW })));
    expect(apple.keyFetches).toBe(1);
  });

  it('are fetched again for a key Apple rotated in, but not for every invented kid', async () => {
    await verify(apple.token(appleClaims({ sub: 's', aud: WEB_ID, rawNonce: RAW })));
    const rotated = new FakeApple('rotated-key');
    const fetcher = apple.serveKeys([rotated.publicJwk]);
    vi.useFakeTimers({ now: Date.now() + 61_000, toFake: ['Date'] });
    try {
      await verify(rotated.token(appleClaims({ sub: 's', aud: WEB_ID, rawNonce: RAW })));
      expect(fetcher).toHaveBeenCalledTimes(1);
      for (let i = 0; i < 5; i++) expect(await reason(verify(apple.token(appleClaims({ sub: 's', aud: WEB_ID, rawNonce: RAW }), { kid: `invented-${i}` })))).toBe('bad_signature');
      expect(fetcher).toHaveBeenCalledTimes(1);
    } finally { vi.useRealTimers(); }
  });

  it('say unavailable, never accepted, when Apple cannot be reached and no key is held', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('nope', { status: 503 })));
    expect(await reason(verify(apple.token(appleClaims({ sub: 's', aud: WEB_ID, rawNonce: RAW }))))).toBe('keys_unavailable');
  });
});

describe('the configuration', () => {
  it('is off when unset, empty or malformed', () => {
    expect(appleConfiguration({})).toBeNull();
    expect(appleConfiguration({ WAKA_APPLE_CLIENT_IDS: ' , ' })).toBeNull();
    expect(appleConfiguration({ WAKA_APPLE_CLIENT_IDS: 'not an id' })).toBeNull();
  });
  it('sorts the web Services ID from the installed app ids', () => {
    expect(appleConfiguration({ WAKA_APPLE_CLIENT_IDS: 'im.waka.signin, im.waka.app' })).toEqual({ servicesId: 'im.waka.signin', nativeIds: ['im.waka.app'] });
    expect(appleConfiguration({ WAKA_APPLE_CLIENT_IDS: 'im.waka.app.dev' })).toEqual({ servicesId: null, nativeIds: ['im.waka.app.dev'] });
    /* two web ids leave the web unconfigured rather than guessing */
    expect(appleConfiguration({ WAKA_APPLE_CLIENT_IDS: 'im.waka.a,im.waka.b' })).toBeNull();
    expect(appleConfiguration({ WAKA_APPLE_CLIENT_IDS: 'im.waka.a,im.waka.b,im.waka.app' })).toEqual({ servicesId: null, nativeIds: ['im.waka.app'] });
  });
});

it('reads the name Apple sends once, plainly', () => {
  expect(appleDisplayName('  Ada ', 'Lovelace')).toBe('Ada Lovelace');
  expect(appleDisplayName(undefined, null)).toBe('');
  expect(appleDisplayName('지은', undefined)).toBe('지은');
});

it('is checked by the stage policy before a deploy carries it', async () => {
  // @ts-expect-error The policy is a plain Node script shared with deploys.
  const { validateStageOptions, STAGE_OPTION_KEYS } = await import('../../../../scripts/stage-env-policy.mjs');
  expect(STAGE_OPTION_KEYS).toContain('WAKA_APPLE_CLIENT_IDS');
  expect(() => validateStageOptions({ WAKA_APPLE_CLIENT_IDS: 'im.waka.signin,im.waka.app' })).not.toThrow();
  expect(() => validateStageOptions({ WAKA_APPLE_CLIENT_IDS: 'im.waka.a,im.waka.b' })).toThrow(/WAKA_APPLE_CLIENT_IDS/);
  expect(() => validateStageOptions({ WAKA_APPLE_CLIENT_IDS: 'not an id' })).toThrow(/WAKA_APPLE_CLIENT_IDS/);
});
