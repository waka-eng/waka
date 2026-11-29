/** A FIRST VISIT REACHES ONLY ITS OWN LIST (`guestMayPass`). Pure: no
 * database, no network. The db suite (`first-visit.db.test.ts`) proves the
 * same doors shut through the real middleware. */
import { describe, expect, it } from 'vitest';
import { guestMayKeep, guestMayPass } from './middleware.js';
import { firstVisitDeploymentProblem, guestLimits, guestPlaceholderEmail, isPlaceholderEmail, isReservedEmail, sourceBucket, sourceDeclared } from './first-visit.js';
import { emailLinkAvailable, emailLinkMessage } from './email-link.js';

const id = '7f0c4b9e-1f7a-4f0e-9d3c-2a6b8c1d0e5f';

describe('what a guest session may ask for', () => {
  it.each([
    ['GET', '/api/auth/me'],
    ['PATCH', '/api/auth/guest/profile'],
    ['POST', '/api/auth/keep/password'],
    ['POST', '/api/auth/passkey/register/options'],
    ['POST', '/api/auth/passkey/register/verify'],
    ['POST', '/api/inspirations'],
    ['GET', '/api/inspirations'],
    ['GET', `/api/inspirations/${id}/reaction`],
    ['POST', `/api/inspirations/${id}/reaction/said`],
    ['GET', '/api/inspirations/reactions/unsaid'],
    ['POST', '/api/attachments/presign'],
    ['GET', `/api/attachments/${id}/url`],
  ])('lets %s %s through', (method, path) => expect(guestMayPass(method, path)).toBe(true));

  it.each([
    ['PATCH', '/api/auth/me/profile'],
    ['PATCH', '/api/auth/me/preferences'],
    ['DELETE', '/api/auth/me'],
    ['POST', '/api/auth/me/password'],
    ['GET', '/api/auth/cli/start'],
    ['POST', '/api/auth/cli/consent'],
    ['POST', '/api/agent-keys'],
    ['GET', '/api/keeper-keys'],
    ['POST', '/api/keeper-keys'],
    ['GET', '/api/export'],
    ['GET', '/api/introductions'],
    ['POST', '/api/introductions/consent'],
    ['GET', '/api/signals'],
    ['GET', '/api/top-of-mind'],
    ['POST', '/api/conversations'],
    ['GET', '/api/sessions'],
    ['GET', '/api/profiles'],
    ['POST', '/api/profiles'],
    ['GET', '/api/mcp-reads'],
    ['POST', '/api/agent-grants'],
    ['PATCH', `/api/inspirations/${id}`],
    ['DELETE', `/api/inspirations/${id}`],
    ['GET', `/api/inspirations/${id}`],
    ['POST', '/api/attachments'],
    ['DELETE', `/api/attachments/${id}`],
    ['GET', '/api/inspirations/../signals'],
    ['GET', `/api/inspirations/${id}/reaction/extra`],
    ['POST', '/api/inspirations/'],
  ])('refuses %s %s', (method, path) => expect(guestMayPass(method, path)).toBe(false));
});

describe('the placeholder address', () => {
  it('is in the reserved .invalid domain and is recognised as a placeholder', () => {
    const email = guestPlaceholderEmail();
    expect(email).toMatch(/^guest-[0-9a-f-]{36}@waka\.invalid$/);
    expect(isPlaceholderEmail(email)).toBe(true);
    expect(isPlaceholderEmail(email.replace('guest-', 'passkey-'))).toBe(true);
    expect(isPlaceholderEmail('guest-1@example.com')).toBe(false);
  });
  it('refuses any typed address in .invalid', () => {
    expect(isReservedEmail('someone@waka.invalid')).toBe(true);
    expect(isReservedEmail('SOMEONE@x.INVALID ')).toBe(true);
    expect(isReservedEmail('someone@example.com')).toBe(false);
  });
});

describe('limits and the local sender', () => {
  it('reads bounded limits and falls back on nonsense', () => {
    expect(guestLimits({}).savesPerGuest).toBe(12);
    expect(guestLimits({ WAKA_GUEST_SAVES: '3' }).savesPerGuest).toBe(3);
    expect(guestLimits({ WAKA_GUEST_SAVES: '9999' }).savesPerGuest).toBe(12);
    expect(guestLimits({ WAKA_GUEST_SAVES: '-1' }).savesPerGuest).toBe(12);
  });
  it('offers email links only on a local stack, never on a deployed one', () => {
    expect(emailLinkAvailable({ NODE_ENV: 'test', WAKA_STAGE: 'test' })).toBe(true);
    expect(emailLinkAvailable({ WAKA_STAGE: 'production' })).toBe(false);
    expect(emailLinkAvailable({ WAKA_STAGE: 'dev', SST_RESOURCE_App: '{"name":"waka","stage":"dev"}' })).toBe(false);
    expect(emailLinkAvailable({ NODE_ENV: 'production' })).toBe(false);
  });
  it('writes the message in plain words, without dashes, in the person language', () => {
    for (const locale of ['en-US', 'ko-KR'] as const) for (const intent of ['sign_in', 'keep'] as const) {
      const message = emailLinkMessage({ to: 'a@example.test', link: 'http://localhost/login?link=x', intent, locale });
      expect(message.text).toContain('http://localhost/login?link=x');
      expect(message.text.replace('http://localhost/login?link=x', '')).not.toMatch(/[‒–—―−]|\s-\s/u);
      if (locale === 'ko-KR') expect(message.text).not.toMatch(/니다|당신|영감|노트|메모리/u);
    }
  });
});

describe('with the flag off, a guest may only keep', () => {
  it.each([['GET', '/api/auth/me'], ['GET', '/api/inspirations'], ['PATCH', '/api/auth/guest/profile'], ['POST', '/api/auth/keep/password'],
    ['POST', '/api/auth/passkey/register/options'], ['GET', `/api/inspirations/${id}/reaction`], ['GET', `/api/attachments/${id}/preview-image`]])('lets %s %s through', (method, path) => expect(guestMayKeep(method, path)).toBe(true));
  it.each([['POST', '/api/inspirations'], ['POST', '/api/attachments/presign'], ['GET', `/api/inspirations/${id}`]])('refuses %s %s', (method, path) =>
    expect(guestMayKeep(method, path)).toBe(false));
});

describe('where a request came from', () => {
  it('counts an IPv6 address by its /64, and an IPv4 address whole', () => {
    expect(sourceBucket('2001:db8:1:2:aaaa:bbbb:cccc:dddd')).toBe('2001:db8:1:2::/64');
    expect(sourceBucket('2001:db8:1:2::9')).toBe(sourceBucket('2001:0db8:0001:0002:ffff::1'));
    expect(sourceBucket('2001:db8::1')).toBe('2001:db8:0:0::/64');
    expect(sourceBucket('[2001:db8:1:3::1]')).not.toBe(sourceBucket('2001:db8:1:2::1'));
    expect(sourceBucket('::ffff:203.0.113.9')).toBe('203.0.113.9');
    expect(sourceBucket('203.0.113.9')).toBe('203.0.113.9');
  });
});

describe('a deployed stage must say how to tell visitors apart', () => {
  const deployed = { WAKA_STAGE: 'production', SST_RESOURCE_App: '{"name":"waka","stage":"production"}' };
  it('fails closed without declared proxy hops, and says so at startup', () => {
    expect(sourceDeclared(deployed)).toBe(false);
    expect(firstVisitDeploymentProblem({ ...deployed, WAKA_FIRST_VISIT: '1' })).toMatch(/WAKA_TRUSTED_PROXY_HOPS/);
    expect(firstVisitDeploymentProblem({ ...deployed, WAKA_FIRST_VISIT: '1', WAKA_TRUSTED_PROXY_HOPS: '1' })).toBeNull();
    expect(firstVisitDeploymentProblem(deployed)).toBeNull();
  });
  it('lets a local stack share one bucket', () => {
    expect(sourceDeclared({ WAKA_STAGE: 'local' })).toBe(true);
    expect(sourceDeclared({})).toBe(true);
  });
});

describe('one key per caller for every source budget', () => {
  it('password and passkey failures count an IPv6 caller by its /64, as the first visit does', async () => {
    const { resolveLoginSource } = await import('./login-throttle.js');
    const before = process.env.WAKA_TRUSTED_PROXY_HOPS;
    try {
      process.env.WAKA_TRUSTED_PROXY_HOPS = '1';
      process.env.WAKA_ORIGIN_SECRET = 'synthetic-origin-secret';
      expect(resolveLoginSource({ attestedAddress: null, forwardedFor: '9.9.9.9, 2001:db8:1:2:aaaa::1', originProof: 'synthetic-origin-secret' })).toBe('2001:db8:1:2::/64');
      delete process.env.WAKA_ORIGIN_SECRET;
      process.env.WAKA_TRUSTED_PROXY_HOPS = '0';
      expect(resolveLoginSource({ attestedAddress: '2001:db8:1:2::77', forwardedFor: null })).toBe('2001:db8:1:2::/64');
      expect(resolveLoginSource({ attestedAddress: '198.51.100.10', forwardedFor: null })).toBe('198.51.100.10');
    } finally {
      if (before === undefined) delete process.env.WAKA_TRUSTED_PROXY_HOPS; else process.env.WAKA_TRUSTED_PROXY_HOPS = before;
    }
  });
});
