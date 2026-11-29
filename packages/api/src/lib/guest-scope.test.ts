/** A FIRST VISIT REACHES ONLY ITS OWN LIST (`guestMayPass`). Pure: no
 * database, no network. The db suite (`first-visit.db.test.ts`) proves the
 * same doors shut through the real middleware. */
import { describe, expect, it } from 'vitest';
import { guestMayPass } from './middleware.js';
import { guestLimits, guestPlaceholderEmail, isPlaceholderEmail, isReservedEmail } from './first-visit.js';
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
