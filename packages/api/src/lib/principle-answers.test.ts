/** THE PERSON'S ANSWERS TO EARLIER PROPOSALS, as the principle proposer is
 * shown them (founder, 2026-12-26; person-answers.ts).
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): nothing. The proposer's context is
 * built by the real renderer from plain values and only read, never sent. */
import { describe, expect, it } from 'vitest';
import type { DistillPrinciplesInput } from './model-provider.js';
import { ANSWER_PROMPT_LINES } from './person-answers.js';
import { renderPrincipleDistillContext } from './principle-input.js';

describe('3. what the principle proposer is shown', () => {
  const input: DistillPrinciplesInput = { profileId: 'p', preferredLocale: 'en-US', currentEntries: [],
    signals: [{ id: 's1', statement: 'A signal.', evidenceCount: 3, firstEvidenceAt: null, lastEvidenceAt: null, tomAppearances: 1 }],
    currentPrinciples: [
      { id: 'a', statement: 'Ship the small thing first.', state: 'held', was: 'Prefer small, reversible experiments.' },
      { id: 'b', statement: 'Rest is a discipline.', state: 'held' },
      { id: 'c', statement: 'Always optimise for growth.', state: 'held', refused: true },
    ] };
  it('says a refused proposal is refused, not held, and shows their rewrite beside the sentence it replaced', () => {
    const text = renderPrincipleDistillContext(input);
    const held = text.slice(text.indexOf('Principles the person already holds'), text.indexOf('said no'));
    expect(held).toContain('Ship the small thing first.');
    expect(held).toContain('Rest is a discipline.');
    expect(held, 'a refused proposal was listed as a principle they hold').not.toContain('Always optimise for growth.');
    expect(text).toContain('Never propose one again, and never a paraphrase of one:\n\n<<<they said no>>>\nAlways optimise for growth.\n<<<end they said no>>>');
    expect(text).toContain('<<<they rewrote>>>\nyou wrote: Prefer small, reversible experiments.\nthey wrote: Ship the small thing first.\n<<<end they rewrote>>>');
    expect(text).toContain('in the register of their wording');
  });

  it('shows at most three of each, and nothing new when they answered nothing', () => {
    const many = renderPrincipleDistillContext({ ...input, currentPrinciples: Array.from({ length: 8 }, (_, i) =>
      ({ id: `r${i}`, statement: `Refused ${i}.`, state: 'held', refused: true as const })) });
    expect(many.match(/<<<they said no>>>/g)).toHaveLength(ANSWER_PROMPT_LINES);
    const none = renderPrincipleDistillContext({ ...input, currentPrinciples: [{ id: 'b', statement: 'Rest is a discipline.', state: 'held' }] });
    expect(none).not.toContain('they said no');
    expect(none).not.toContain('they rewrote');
  });
});
