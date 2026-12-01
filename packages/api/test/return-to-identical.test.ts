/** WHAT THIS MOCKS, AND WHY: nothing. It reads two source files off disk:
 * the API's `src/lib/return-to.ts` and the web's
 * `src/lib/sign-in-destination.ts`. No workspace package is shared by both,
 * so the redirect rule is two copies, and this keeps them one algorithm. */
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';

const here = dirname(fileURLToPath(import.meta.url));
const block = (path: string) => {
  const source = readFileSync(resolve(here, path), 'utf8');
  const start = source.indexOf('const LEADS_ELSEWHERE');
  const end = source.indexOf('\n}\n', source.indexOf('function pathnameLeadsElsewhere'));
  expect(start).toBeGreaterThanOrEqual(0);
  expect(end).toBeGreaterThan(start);
  return source.slice(start, end + 3);
};

it('the API and the web refuse the same destinations with byte-identical code', () => {
  expect(block('../../web/src/lib/sign-in-destination.ts')).toBe(block('../src/lib/return-to.ts'));
});
