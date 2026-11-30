/** WHAT THIS MOCKS, AND WHY: nothing. `safeInAppPath` is a pure function,
 * and holds the same rule as the API's `lib/return-to.ts`. */
import { describe, expect, it } from 'vitest';
import { safeInAppPath } from '../src/lib/sign-in-destination';

const HOSTILE = ['/.//evil.com', '/.//evil.com/x', '//evil.com', '/\\evil.com', '/%2F%2Fevil.com', '/%252F%252Fevil.com',
  '\t//evil.com', '/\t/evil.com', '/\n/evil.com', 'https://evil.com', '/..//evil.com', '/%5Cevil.com', '/%2e%2e//evil.com',
  '/%2F%2Fevil.com%', '/%2F%2Fevil.com/%E0', '/%2F%E0%2Fevil.com', '/%3F/..//evil.com', '/%23/..//evil.com', '/%2F%E0evil.com', '/%252e%252e//evil.com', '/%09/evil.com'];

describe('a sign in destination', () => {
  it.each(HOSTILE)('refuses %j', (value) => { expect(safeInAppPath(value)).toBeNull(); });
  it.each(['/saves?x=1#y', '/tags/50%25off', '/s/100%', '/search?q=a%5Cb', '/w/x/100%25ad', '/w/x/100%25cafe', '/w/%E0'])('keeps the in-app path %j unchanged', (value) => {
    expect(safeInAppPath(value)).toBe(value);
  });
});
