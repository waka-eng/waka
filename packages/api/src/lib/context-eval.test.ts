/**
 * The context eval's arithmetic and prompts (goal: docs/goals/principles-as-context.md).
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): nothing. These are pure functions over
 * strings and verdicts; the model calls live in tools/eval/context.ts.
 */
import { describe, expect, it } from 'vitest';

import { contextQuestions } from '../../test/fixtures/wow-personas/context-questions.js';
import { personas, saveWords } from '../../test/fixtures/wow-personas/index.js';
import {
  answerPrompt, judgePrompt, parsePortrait, portraitPrompt, PORTRAIT_MAX_CHARS, pairOutcome, parseAnswer, parseWinner, principlesBesideRelevantSaves, principlesBesideSaves, rawSavesContext, relevantSavesContext, summarizeContext,
  renderContextReport, talkContext, talkSavesContext,
  type ComparisonResult, ContextReplyError,
} from './context-eval.js';

const saves = [
  { at: '2026-01-02T08:00:00Z', words: 'the old hull' },
  { at: '2026-03-04T08:00:00Z', words: 'a  starter\nthat lived' },
  { at: '2026-02-01T08:00:00Z', words: 'ferry at dawn' },
];

describe('the raw context', () => {
  it('puts the newest save first, one line each, in their words', () => {
    expect(rawSavesContext(saves, 1000)).toBe('- 2026-03-04: a starter that lived\n- 2026-02-01: ferry at dawn\n- 2026-01-02: the old hull');
  });
  it('is never longer than the principles it stands against', () => {
    for (const budget of [0, 1, 20, 37, 500]) expect(rawSavesContext(saves, budget).length).toBeLessThanOrEqual(budget);
    expect(rawSavesContext(saves, 20)).toHaveLength(20);
  });
});

describe('a comparison', () => {
  it('is a win only when both orders pick P', () => {
    expect(pairOutcome('A', 'B')).toBe('win');
    expect(pairOutcome('B', 'A')).toBe('loss');
    /* A judge that always picks the first answer it reads makes a tie, not a win. */
    expect(pairOutcome('A', 'A')).toBe('tie');
    expect(pairOutcome('B', 'B')).toBe('tie');
    expect(pairOutcome('tie', 'B')).toBe('tie');
  });

  it('reads a winner and an answer, and refuses anything else', () => {
    expect(parseWinner({ winner: 'B' })).toBe('B');
    expect(() => parseWinner({ winner: 'P' })).toThrow(ContextReplyError);
    expect(parseAnswer({ answer: '  Take it.  ' })).toBe('Take it.');
    expect(() => parseAnswer({ answer: '' })).toThrow(ContextReplyError);
  });

  it('never tells the judge which answer had which context, and never shows the answerer a truth', () => {
    const judge = judgePrompt({ question: 'q', truths: ['she fixes things'], saves, a: 'one', b: 'two' });
    expect(`${judge.system}\n${judge.user}`).not.toMatch(/principle|raw|context/iu);
    const answer = answerPrompt('Keep the hull first.', 'q');
    expect(answer.user).toContain('Keep the hull first.');
    expect(answerPrompt(null, 'q').user).toBe('Their question: q');
  });
});

describe('the gate', () => {
  const result = (against: 'raw' | 'none', outcome: ComparisonResult['outcome']): ComparisonResult =>
    ({ personaId: 'p', question: 'q', against, outcome, said: ['A', 'B'], why: ['', ''] });
  const many = (against: 'raw' | 'none', wins: number, others: number) =>
    [...Array.from({ length: wins }, () => result(against, 'win')), ...Array.from({ length: others }, () => result(against, 'tie'))];

  it('passes at 9 of 12 against raw saves and 10 of 12 against none, as written before the run', () => {
    expect(summarizeContext([...many('raw', 9, 3), ...many('none', 10, 2)]).gate).toMatchObject({ rawNeeded: 9, noneNeeded: 10, verdict: 'pass' });
    expect(summarizeContext([...many('raw', 8, 4), ...many('none', 12, 0)]).gate.verdict).toBe('fail');
    expect(summarizeContext([...many('raw', 12, 0), ...many('none', 9, 3)]).gate.verdict).toBe('fail');
  });

  it('counts a persona whose comparisons never ran against P', () => {
    /* 9 wins of the 9 that ran, but 12 were planned: 9 of 12 still passes raw, and none needs 10. */
    const summary = summarizeContext([...many('raw', 9, 0), ...many('none', 9, 0)], 12);
    expect(summary.raw.n).toBe(12);
    expect(summary.gate.nonePassed).toBe(false);
  });
});

describe('the questions', () => {
  it('give every persona two or three, in its own language, none naming a hidden truth', () => {
    for (const persona of personas) {
      const questions = contextQuestions[persona.id];
      expect(questions?.length, persona.id).toBeGreaterThanOrEqual(2);
      for (const question of questions!) {
        expect(/\p{Script=Hangul}/u.test(question), `${persona.id}: ${question}`).toBe(persona.locale === 'ko-KR');
        for (const truth of persona.truths) for (const marker of truth.markers.filter(word => word.length > 6)) {
          expect(question.toLowerCase(), `${persona.id} names "${marker}"`).not.toContain(marker.toLowerCase());
        }
      }
    }
  });
});

describe('principles beside saves', () => {
  const markdown = ['# Principles — Ann', '', '> preamble the AI does not need', '',
    '1. `p-1` (held) — Stay rather than fix.', '   From these saves:', '   - “I just sat.”', '',
    '— 1 principle · generated from patterns'].join('\n');
  it('keeps the principles, drops the preamble and footer, and fills the rest with the newest saves', () => {
    const text = principlesBesideSaves(markdown, saves, 1000);
    expect(text).toBe('Their principles:\n1. `p-1` (held) — Stay rather than fix.\n   From these saves:\n   - “I just sat.”'
      + '\n\nTheir newest saves:\n- 2026-03-04: a starter that lived\n- 2026-02-01: ferry at dawn\n- 2026-01-02: the old hull');
    expect(text).not.toContain('preamble');
  });
  it('never runs past the budget, which the raw arm also gets', () => {
    for (const budget of [0, 10, 90, 120, 400]) expect(principlesBesideSaves(markdown, saves, budget).length).toBeLessThanOrEqual(budget);
  });
});

describe('saves relevant to the question (Talk\'s shape)', () => {
  it('puts the saves sharing words with the question first, newest first among equals', () => {
    expect(relevantSavesContext(saves, 'should I take the ferry at dawn?', 1000).split('\n')[0]).toBe('- 2026-02-01: ferry at dawn');
    expect(relevantSavesContext(saves, 'nothing shared', 1000).split('\n')[0]).toBe('- 2026-03-04: a starter that lived');
  });
  it('puts the principles before those saves, at the same budget as the saves alone', () => {
    const markdown = ['# P', '', '1. `p-1` (held) — Stay.', '', '— 1 principle'].join('\n');
    const text = principlesBesideRelevantSaves(markdown, saves, 'the old hull', 1000);
    expect(text).toBe('Their principles:\n1. `p-1` (held) — Stay.\n\nTheir saves about this:\n- 2026-01-02: the old hull\n- 2026-03-04: a starter that lived\n- 2026-02-01: ferry at dawn');
    for (const budget of [0, 30, 80, 200]) expect(principlesBesideRelevantSaves(markdown, saves, 'hull', budget).length).toBeLessThanOrEqual(budget);
  });
});

describe("Talk's own context", () => {
  const sources = { question: 'q', principles: ['Stay with people.'], reading: ['Night shifts'], saves: ['the old\n hull', 'ferry at dawn'] };

  it('reads principles first, then top of mind, then the retrieved saves', () => {
    expect(talkContext(sources, 1000)).toBe('Their principles:\n- Stay with people.\n\nOn their mind lately:\n- Night shifts\n\nTheir saves about this:\n- the old hull\n- ferry at dawn');
  });

  it('leaves out a part Talk read nothing for', () => {
    expect(talkContext({ ...sources, reading: [] }, 1000)).not.toContain('On their mind');
  });

  it('R is the same saves alone, and neither arm passes its budget', () => {
    expect(talkSavesContext(sources, 1000)).toBe('- the old hull\n- ferry at dawn');
    for (const budget of [0, 20, 60]) {
      expect(talkContext(sources, budget).length).toBeLessThanOrEqual(budget);
      expect(talkSavesContext(sources, budget).length).toBeLessThanOrEqual(budget);
    }
  });
});

describe("the report shows what Talk read", () => {
  it('opens each question with Talk\'s sources when the run recorded them', () => {
    const run = { personaId: 'x', name: 'X', principles: 1, principlesMarkdown: '# p', rawContext: '', notes: [],
      answers: [{ question: 'Q?', arm: 'principles' as const, text: 'a' }],
      talk: [{ question: 'Q?', principles: ['Stay.'], reading: [], saves: ['the old hull'] }] };
    const report = renderContextReport({ label: 't' }, [run], [], summarizeContext([], 1));
    expect(report).toContain('What Talk read: 1 principle(s), 0 on their mind, 1 save(s)');
    expect(report).toContain('- the old hull');
  });
});

describe('the portrait (Phase 7c)', () => {
  it('reads every save oldest first, fenced, and never the truths', () => {
    const maren = personas.find(persona => persona.id === 'maren')!;
    const dated = maren.saves.map(save => ({ at: save.at, words: saveWords(save) }));
    const prompt = portraitPrompt([...dated].reverse());
    const days = [...prompt.user.matchAll(/^- (\d{4}-\d{2}-\d{2}):/gmu)].map(match => match[1]!);
    expect(days).toHaveLength(dated.length);
    expect([...days].sort()).toEqual(days);
    for (const truth of maren.truths) expect(prompt.user).not.toContain(truth.claim);
    expect(prompt.system).toContain('never pick a side');
  });
  it('keeps a portrait within its length and refuses an empty one', () => {
    expect(parsePortrait({ portrait: ` ${'a'.repeat(2000)} ` })).toHaveLength(PORTRAIT_MAX_CHARS);
    expect(() => parsePortrait({ portrait: '  ' })).toThrow();
    expect(() => parsePortrait({ answer: 'x' })).toThrow();
  });
});
