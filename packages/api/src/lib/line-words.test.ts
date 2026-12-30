/** THE WORDS A LINE STANDS ON, NAMED BY WHO WROTE IT (2026-12-29): off by
 * default, asked for in the same call, and kept only when they are really there.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): nothing. The request, the parser and the
 * check are pure; the answers are written here as a model might give them, and
 * no model is called. Every word is invented. */
import { describe, expect, it } from 'vitest';

import { buildSaveReactionRequest, parseHunch, parseSaveReaction } from '../queue/gemini.js';
import { keptLineWords, readLineWords, storeLineWords } from './line-words.js';
import { lineWordsAvailable } from './line-words-flag.js';
import type { SaveReactionInput } from './model-provider.js';
import { litPair } from './shared-words.js';

const HALL = '공연이 끝나고 의자를 접던 사람이 콧노래를 불렀다.', BAKERY = '새벽 네 시, 빵집에 불이 켜져 있었다. 문 열려면 아직 멀었는데.';
const input: SaveReactionInput = { preferredLocale: 'ko-KR', save: { id: 'a', savedOn: '2026-12-29', material: HALL }, recent: [{ id: 'b', savedOn: '2026-12-01', excerpt: BAKERY }], earlierCount: 9 };
const asText = (request: unknown) => JSON.stringify(request);

it('is off unless it is turned on', () => {
  expect([lineWordsAvailable({}), lineWordsAvailable({ WAKA_LINE_WORDS: 'true' }), lineWordsAvailable({ WAKA_LINE_WORDS: '1' })]).toEqual([false, false, true]);
});

describe('in the same call', () => {
  it('off, nothing about it is in the request; on, one rule and one field more, for the drafts and the links', () => {
    const off = asText(buildSaveReactionRequest(input)), on = asText(buildSaveReactionRequest({ ...input, namesWords: true }));
    expect(off).not.toContain('"on":'); expect(off).not.toContain('For each draft that cites a save, and fo');
    expect(on).toContain('For each draft that cites a save, and fo'); expect(on.match(/"on":\{/g)).toHaveLength(2);
    /* What it adds to be read, in characters: said in the report as tokens. */
    expect(on.length - off.length).toBeLessThan(1_500);
  });
  it('reads them beside each line, and a malformed one costs the words, never the line', () => {
    const draft = (on: unknown) => ({ line: '끝나고 남은 사람이 있어요.', anchor: '끝나고', connectsTo: ['b'], ...(on === undefined ? {} : { on }) });
    expect(parseSaveReaction(draft({ own: ' 끝나고 ', other: '아직' })).on).toEqual({ own: '끝나고', other: '아직' });
    for (const bad of [undefined, null, 'x', { own: '끝나고' }, { own: '', other: '아직' }, { own: 1, other: 2 }]) { const read = parseSaveReaction(draft(bad)); expect(read.line).toBe('끝나고 남은 사람이 있어요.'); expect(read).not.toHaveProperty('on'); }
    expect(parseSaveReaction({ ...draft(null), links: [{ to: 'b', line: '둘 다 불이 남아요.', on: { own: '끝나고', other: '아직' } }, { to: 'c', line: '둘 다 문이 있어요.', on: 3 }] }).links)
      .toEqual([{ to: 'b', line: '둘 다 불이 남아요.', on: { own: '끝나고', other: '아직' } }, { to: 'c', line: '둘 다 문이 있어요.' }]);
  });
});

describe('kept only if they stand word for word in both', () => {
  it('keeps them, and they are what is lit where code alone finds nothing', () => {
    const named = keptLineWords({ own: '끝나고', other: '아직' }, HALL, BAKERY), line = '하나는 다 된 뒤, 하나는 되기 전이에요.';
    expect(named).toEqual({ own: '끝나고', other: '아직' });
    expect(litPair({ displayed: HALL }, { displayed: BAKERY }, line).from).toBeNull();
    const lit = litPair({ displayed: HALL }, { displayed: BAKERY }, line, named);
    expect([lit.from, lit.own.map(one => one.text), lit.earlier.map(one => one.text)]).toEqual(['quote', ['끝나고'], ['아직']]);
  });
  it.each<[string, string, string]>([
    ['one side is not there', '끝나고', '이미'], ['nearly there', '끝난 뒤', '아직'], ['one side is empty', '끝나고', ''], ['half a word', '나고', '아직'],
    ['one letter', '끝', '아직'], ['the two swapped', '아직', '끝나고'], ['a whole sentence', HALL, BAKERY], ['cut inside a word', '끝나', '아직'],
  ])('keeps neither when %s', (_name, own, other) => { expect(keptLineWords({ own, other }, HALL, BAKERY)).toBeNull(); });
  it('once the words are edited away the light is code\'s own again, and never one side alone', () => {
    const edited = '새벽 네 시, 빵집에 불이 켜져 있었다.';
    expect(litPair({ displayed: HALL }, { displayed: edited }, '둘 다 늦게까지 있어요.', { own: '끝나고', other: '아직' })).toEqual({ own: [], earlier: [], from: null });
  });
  it('reads back only what it stored: what an older column held is nothing', () => {
    expect(readLineWords(storeLineWords({ own: 'a', other: 'b' }))).toEqual({ own: 'a', other: 'b' });
    for (const other of [null, undefined, {}, { outcome: 'link_only', linkedId: 'x' }, { standsOn: { own: 'a' } }]) expect(readLineWords(other)).toBeNull();
  });
});

/* "the reactions should change depending on the thing though" (founder, 2026-12-30) */
describe('what the sentence does, named by who wrote it', () => {
  const line = '작은 문은 늦게 닫혀요.', save = (does: unknown) => parseSaveReaction({ line, anchor: '문', connectsTo: [], does });
  it('is asked for from the fixed list, in the call there already is', () => {
    expect(asText(buildSaveReactionRequest(input))).toContain('"enum":["me","idea","todo","ask"]');
  });
  it('is kept when it is on the list; anything else is no name, and never costs the line', () => {
    expect(save('idea').does).toBe('idea');
    for (const odd of [undefined, null, '', 'IDEA', 'love', 'any', 'today', 3, ['me'], {}]) { const read = save(odd); expect(read.line).toBe(line); expect(read).not.toHaveProperty('does'); }
  });
  it('the same for a guess', () => {
    const id = '00000000-0000-4000-8000-000000000001', from = { saves: [{ id, text: '작은 문.' }], declined: [] } as unknown as Parameters<typeof parseHunch>[1], guess = (does: unknown) => parseHunch({ hunch: '작은 문을 자꾸 고르는 편이에요.', inspirationIds: [id], does }, from);
    expect(guess('me')).toMatchObject({ does: 'me' });
    for (const odd of [undefined, 'us', 1]) { const read = guess(odd); expect(read).toMatchObject({ hunch: '작은 문을 자꾸 고르는 편이에요.' }); expect(read).not.toHaveProperty('does'); }
  });
});
