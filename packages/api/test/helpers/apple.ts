/** A FAKE APPLE, built on node:crypto: a real RSA key, a real JWKS, real
 * RS256 signatures, so `verifyAppleIdentityToken` checks a test token the
 * way it checks Apple's. Nothing here ever reaches appleid.apple.com: the
 * keys are served by a stubbed `fetch`. All identities are synthetic. */
import { createHash, generateKeyPairSync, sign, type KeyObject } from 'node:crypto';
import { vi } from 'vitest';

const b64 = (value: unknown) => Buffer.from(typeof value === 'string' ? value : JSON.stringify(value)).toString('base64url');

export class FakeApple {
  readonly kid: string;
  readonly key: KeyObject;
  readonly publicJwk: Record<string, unknown>;
  keyFetches = 0;
  constructor(kid = 'synthetic-apple-key') {
    this.kid = kid;
    const pair = generateKeyPairSync('rsa', { modulusLength: 2048 });
    this.key = pair.privateKey;
    this.publicJwk = { ...pair.publicKey.export({ format: 'jwk' }), kid, alg: 'RS256', use: 'sig' };
  }
  /** Serve this fake's keys (and refuse every other URL) through `fetch`. */
  serveKeys(extra: Array<Record<string, unknown>> = []) {
    const fetcher = vi.fn(async (url: string | URL | Request) => {
      if (String(url) !== 'https://appleid.apple.com/auth/keys') throw new Error(`Unexpected network call to ${String(url)}`);
      this.keyFetches += 1;
      return new Response(JSON.stringify({ keys: [this.publicJwk, ...extra] }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    });
    vi.stubGlobal('fetch', fetcher);
    return fetcher;
  }
  /** An identity token with the claims given, signed by this key unless told otherwise. */
  token(claims: Record<string, unknown>, options: { kid?: string; alg?: string; signWith?: KeyObject } = {}): string {
    const head = b64({ alg: options.alg ?? 'RS256', kid: options.kid ?? this.kid });
    const body = b64(claims);
    const signature = sign('RSA-SHA256', Buffer.from(`${head}.${body}`), options.signWith ?? this.key).toString('base64url');
    return `${head}.${body}.${signature}`;
  }
}

export const appleNonceClaimFor = (raw: string) => createHash('sha256').update(raw).digest('hex');

/** The claims Apple signs for a person, with the nonce this server issued. */
export function appleClaims(input: { sub: string; aud: string; rawNonce: string; email?: string | null; verified?: boolean | string;
  relay?: boolean; exp?: number }): Record<string, unknown> {
  const now = Math.floor(Date.now() / 1000);
  return {
    iss: 'https://appleid.apple.com', aud: input.aud, sub: input.sub, iat: now, exp: input.exp ?? now + 600,
    nonce: appleNonceClaimFor(input.rawNonce), nonce_supported: true,
    ...(input.email ? { email: input.email, email_verified: input.verified ?? 'true', ...(input.relay ? { is_private_email: 'true' } : {}) } : {}),
  };
}
