/** WHAT THIS MOCKS, AND WHY: nothing. The destination rule both provider
 * callbacks share is a pure function of its input and the web origin. */
import { describe, expect, it } from 'vitest';
import { providerLanding, safeReturnTo } from './return-to.js';

const HOSTILE_RETURNS = ['/.//evil.com', '/.//evil.com/x', '//evil.com', '/\\evil.com', '/%2F%2Fevil.com', '/%252F%252Fevil.com',
  '\t//evil.com', '/\t/evil.com', '/\n/evil.com', 'https://evil.com', '/..//evil.com', '/a/../..//evil.com', '/%5Cevil.com'];
const WEB = 'https://waka.im';

describe('a provider sign in lands', () => {
  it.each(HOSTILE_RETURNS)('on the web origin home for %j', (value) => {
    expect(safeReturnTo(value)).toBe('/');
    expect(new URL(providerLanding(value, WEB)).origin).toBe(WEB);
    expect(providerLanding(value, WEB)).toBe(`${WEB}/`);
  });
  it('where the person was going, when that is an in-app path', () => {
    expect(safeReturnTo('/saves?x=1#y')).toBe('/saves?x=1#y');
    expect(providerLanding('/saves?x=1#y', WEB)).toBe(`${WEB}/saves?x=1#y`);
    expect(safeReturnTo('/login')).toBe('/');
  });
});
