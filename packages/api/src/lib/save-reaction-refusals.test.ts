/** WHY A SAVE'S LINE WAS REFUSED, AS A CODE (2026-12-11).
 *
 * About one save in five got no line in the live eval, and nothing said
 * which check refused it. Each refusal now names its check, never the words.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): nothing. The gate is pure. */
import { describe, expect, it } from 'vitest';
import { gateSaveReaction, judgeSaveReaction } from './save-reaction-gates.js';

const ground = 'A studio with one chair in it, rented by the hour.';
const context = { ground, recent: [], preferredLocale: 'en-US' as const };
const judge = (line: string, anchor = 'chair', connectsTo: string[] = []) => judgeSaveReaction({ line, anchor, connectsTo }, context);

describe('a refused line says which check refused it', () => {
  it('passes a grounded line through unchanged, as gateSaveReaction does', () => {
    expect(judge('One chair, by the hour. Small on purpose?')).toEqual({ line: 'One chair, by the hour. Small on purpose?', connectsTo: [] });
    expect(gateSaveReaction({ line: 'One chair, by the hour. Small on purpose?', anchor: 'chair', connectsTo: [] }, context)).not.toBeNull();
  });

  it('names each check', () => {
    expect(judge('')).toEqual({ refused: 'empty' });
    expect(judge('One chair — small on purpose?')).toEqual({ refused: 'dash' });
    expect(judge('One chair, by the hour.', 'piano')).toEqual({ refused: 'anchor' });
    expect(judge('One chair, by the hour.', 'chair', ['not-offered'])).toEqual({ refused: 'uncited_save' });
    expect(judge(`One chair. ${'Small on purpose, and quiet, and yours. '.repeat(8)}`)).toEqual({ refused: 'too_long' });
    expect(judge('의자 하나, 시간 단위로.')).toEqual({ refused: 'wrong_language' });
    expect(judge('By the hour. Small on purpose?', 'studio')).toEqual({ refused: 'anchor_unused' });
  });

  it('refuses in gateSaveReaction exactly when it names a reason', () => {
    for (const line of ['', 'One chair — yes.', 'By the hour.', 'One chair, by the hour.']) {
      const judged = judgeSaveReaction({ line, anchor: 'chair', connectsTo: [] }, context);
      expect(gateSaveReaction({ line, anchor: 'chair', connectsTo: [] }, context) === null).toBe('refused' in judged);
    }
  });
});
