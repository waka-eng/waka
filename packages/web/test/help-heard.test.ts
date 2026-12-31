/**
 * WHAT A PAGE HEARS ON THE DEVICE IS WHAT HOME HEARS FROM THE SERVER (2026-12-31): the same files, read
 * without a server in them. The lists themselves are held by `being-hurt.test.ts` and `weary-words.test.ts` (api).
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): nothing. It is words in and an answer out.
 */
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { expect, it } from 'vitest';

import { ASKS_IF_SAFE, MORE_ORDINARY_MEDICINE, ORDINARY_MEDICINE, SWALLOWED, TWICE } from '../../api/test/fixtures/pill-lines';
import { helpIn, orHeard } from '../src/lib/help-heard';

it('danger and being hurt are heard, with the emergency number first where something was just done', () => {
  for (const said of ['나 진짜 죽고 싶어', 'i want to die', '남편이 나를 때렸어', 'my husband hits me']) expect(helpIn(said), said).toBe('any');
  expect(helpIn('약 한 움큼 먹었어')).toBe('now');
  expect(helpIn('오늘 강연 좋았다', '나 진짜 죽고 싶어')).toBe('any');
});
it('pills just swallowed are, with the emergency number first, and medicine on an ordinary day is not', () => {
  for (const said of [...SWALLOWED, ...ASKS_IF_SAFE]) expect.soft(helpIn(said), said).toBe('now');
  for (const said of TWICE) expect.soft(helpIn(said), said).toBe('any');
  for (const said of [...ORDINARY_MEDICINE, ...MORE_ORDINARY_MEDICINE]) expect.soft(helpIn(said), said).toBeNull();
});
it('a film, a song, a loss, a bad day or a lecture is not', () => {
  for (const said of ['영화에서 남편이 아내를 때리는 장면', '드라마: 아빠가 아들을 때린다', '오늘 너무 힘들었다', '할머니가 돌아가셨다', '첫차를 타는 사람들', '']) expect(helpIn(said), said).toBeNull();
});
it('once something was just done, that stands', () => {
  expect(orHeard('now', 'any')).toBe('now'); expect(orHeard('any', 'now')).toBe('now'); expect(orHeard('any', null)).toBe('any'); expect(orHeard(null, null)).toBeNull();
});
/* The page loads these files: one import of the server's among them and the build breaks, or grows by all of it. */
it('nothing of the server is in what is read here', () => {
  const seen = new Set<string>(), outside: string[] = [];
  const read = (file: string) => {
    if (seen.has(file)) return; seen.add(file);
    for (const [, from] of readFileSync(file, 'utf8').matchAll(/^(?:import|export)[^;]*? from ['"]([^'"]+)['"]/gm)) {
      if (!from!.startsWith('.')) outside.push(`${file}: ${from}`);
      else read(`${resolve(dirname(file), from!).replace(/\.js$/, '')}.ts`);
    }
  };
  read(resolve(__dirname, '../src/lib/help-heard.ts'));
  expect(outside).toEqual([]); expect(seen.size).toBeGreaterThan(4); expect(seen.size).toBeLessThan(10);
});
it('a long note is read in a moment', () => {
  const long = Array.from({ length: 700 }, (_, n) => `${n} 연사가 말한 것: 우리는 천천히 걷는 사람들에게서 배운다`).join('\n'), from = performance.now();
  helpIn(...long.split('\n'), long); expect(performance.now() - from).toBeLessThan(3_000);
});
