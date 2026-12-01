/** WHAT THIS MOCKS, AND WHY: nothing. The destination rule both provider
 * callbacks share is a pure function of its input and the web origin. */
import { describe, expect, it } from 'vitest';
import { providerLanding, safeReturnTo } from './return-to.js';

const HOSTILE_RETURNS = ['/.//evil.com', '/.//evil.com/x', '//evil.com', '/\\evil.com', '/%2F%2Fevil.com', '/%252F%252Fevil.com',
  '\t//evil.com', '/\t/evil.com', '/\n/evil.com', 'https://evil.com', '/..//evil.com', '/a/../..//evil.com', '/%5Cevil.com', '/%2e%2e//evil.com',
  '/%2F%2Fevil.com%', '/%2F%2Fevil.com/%E0', '/%2F%E0%2Fevil.com', '/%3F/..//evil.com', '/%23/..//evil.com', '/%2F%E0evil.com', '/%252e%252e//evil.com', '/%09/evil.com'];
const LEGIT = ['/saves?x=1#y', '/tags/50%25off', '/s/100%', '/w/x/100%25ad', '/w/x/100%25cafe', '/w/%E0', '/search?q=a%5Cb', '/search?q=a\\b#x\ty'];
const WEB = 'https://waka.im';

describe('a provider sign in lands', () => {
  it.each(HOSTILE_RETURNS)('on the web origin home for %j', (value) => {
    expect(safeReturnTo(value)).toBe('/');
    expect(new URL(providerLanding(value, WEB)).origin).toBe(WEB);
    expect(providerLanding(value, WEB)).toBe(`${WEB}/`);
  });
  it.each(LEGIT)('where the person was going for %j, unchanged', (value) => {
    expect(safeReturnTo(value)).toBe(new URL(value, 'https://waka.invalid').href.slice('https://waka.invalid'.length));
    expect(providerLanding(value, WEB).startsWith(`${WEB}/`)).toBe(true);
    expect(safeReturnTo(value)).not.toBe('/');
  });
  it('where the person was going, when that is an in-app path', () => {
    expect(safeReturnTo('/saves?x=1#y')).toBe('/saves?x=1#y');
    expect(providerLanding('/saves?x=1#y', WEB)).toBe(`${WEB}/saves?x=1#y`);
    expect(safeReturnTo('/login')).toBe('/');
  });
});
