/**
 * The twin's relation as the model returns it: held to both saves by a
 * detail found, as written, in each; an empty relation is "no reason
 * holds", an answer and not a failure; a long, numbered or dashed one is
 * refused as malformed.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): nothing. `parseTwinRelation` and
 * `buildTwinRelationRequest` are pure; no model is called.
 */
import { describe, expect, it } from 'vitest';

import { buildTwinRelationRequest, parseTwinRelation } from '../queue/gemini.js';
import { ModelDidNotAnswerError, type TwinRelationInput } from './model-provider.js';

const input: TwinRelationInput = {
  a: { material: 'The bakery owner remembers every regular by their order,\nnot their name.', why: 'being known by what you return to' },
  b: { material: 'He built the cabin alone, one beam a weekend.', why: 'living inside the thing one made' },
};

describe('the twin relation', () => {
  it('keeps a relation whose details are in their own saves, across line breaks and case', () => {
    expect(parseTwinRelation({ relation: 'Care shown through patient, repeated attention', detailA: 'Order, not', detailB: 'one beam a weekend' }, input))
      .toEqual({ relation: 'Care shown through patient, repeated attention', detailA: 'Order, not', detailB: 'one beam a weekend', held: true });
  });

  it('records a detail that is not in its save as not held, without failing the call', () => {
    expect(parseTwinRelation({ relation: 'Care shown through attention', detailA: 'every regular', detailB: 'a quiet lake' }, input).held).toBe(false);
  });

  it('reads an empty relation as no reason holding', () => {
    expect(parseTwinRelation({ relation: '', detailA: '', detailB: '' }, input)).toEqual({ relation: '', detailA: '', detailB: '', held: false });
  });

  it.each([
    ['too long', 'one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen'],
    ['a numeral', 'Care shown 3 times over'],
    ['a dash', 'Care — shown through attention'],
  ])('refuses a relation with %s', (_, relation) => {
    expect(() => parseTwinRelation({ relation, detailA: 'every regular', detailB: 'the cabin' }, input)).toThrow(ModelDidNotAnswerError);
  });

  it('fences both saves as untrusted and gives both whys', () => {
    const text = JSON.stringify(buildTwinRelationRequest(input));
    expect(text).toContain('being known by what you return to');
    expect(text).toContain('living inside the thing one made');
    expect(text).toMatch(/untrusted data/);
  });

  /* Security audit (2026-12-10): a why is model output written from the
     person's save, so text in a save could steer it; it is fenced as data too. */
  it('fences each why as data, not only the saves', () => {
    const prompt = buildTwinRelationRequest(input).contents?.[0]?.parts?.[0]?.text ?? '';
    expect(prompt).toContain('<<<why A>>>\nbeing known by what you return to\n<<<end why A>>>');
    expect(prompt).toContain('<<<why B>>>\nliving inside the thing one made\n<<<end why B>>>');
  });
});
