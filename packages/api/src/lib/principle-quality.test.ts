/** A PRINCIPLE IN THE PERSON'S OWN NOUNS (insight goal, phase 5, 2026-11-28).
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): nothing. The gates are pure. */
import { describe, expect, it } from 'vitest';
import { principleRepairNote, principleVoiceIssue } from './principle-quality.js';
import { usesDash } from './top-of-mind-quality.js';

const saves = ['I take the stairs at work so I can think.', 'The walk to the station is the only time my head is quiet.'];

describe('principleVoiceIssue', () => {
  it('keeps a rule that names something from the saves behind it', () => {
    expect(principleVoiceIssue('Before a hard decision, take the stairs or the walk to the station first.', saves, 'en-US')).toBeNull();
    expect(principleVoiceIssue('Think on your feet: walking first, deciding after.', saves, 'en-US')).toBeNull();
  });

  it('refuses a rule that would fit anyone, and a horoscope in stock words', () => {
    expect(principleVoiceIssue('Make space for reflection before you decide.', saves, 'en-US')).toEqual({ reason: 'names_nothing' });
    expect(principleVoiceIssue('Stay true to yourself when the stairs feel long.', saves, 'en-US'))
      .toEqual({ reason: 'stock_phrase', tokens: ['Stay true to yourself'] });
    expect(principleVoiceIssue('Embrace growth on the walk to the station.', saves, 'en-US')?.reason).toBe('stock_phrase');
    expect(principleVoiceIssue('These saves suggest you take the stairs.', saves, 'en-US')?.reason).toBe('stock_phrase');
  });

  it('refuses dashes as punctuation, and judges only its own words, never a quote of theirs', () => {
    expect(principleVoiceIssue('Take the stairs — then decide.', saves, 'en-US')).toEqual({ reason: 'dash' });
    expect(principleVoiceIssue('Take the stairs - then decide.', saves, 'en-US')).toEqual({ reason: 'dash' });
    expect(principleVoiceIssue('Take the stairs first, as in "trust the process" — your words.', saves, 'en-US')).toEqual({ reason: 'dash' });
    expect(principleVoiceIssue('Take the stairs first, "trust the process" as you put it.', saves, 'en-US')).toBeNull();
  });

  it('holds Korean to the founder rule, and stays silent across scripts or without saves to name', () => {
    expect(principleVoiceIssue('결정하기 전에 계단을 먼저 오릅니다.', ['계단을 오르며 생각해요.'], 'ko-KR'))
      .toEqual({ reason: 'korean_style', tokens: ['오릅니다'] });
    expect(principleVoiceIssue('당신의 계단을 먼저 오르기.', ['계단을 오르며 생각해요.'], 'ko-KR')?.reason).toBe('korean_style');
    expect(principleVoiceIssue('결정하기 전에 계단을 먼저 올라 보기.', ['계단을 오르며 생각해요.'], 'ko-KR')).toBeNull();
    // A Korean principle of English saves cannot repeat their words.
    expect(principleVoiceIssue('결정하기 전에 먼저 걸어 보기.', saves, 'ko-KR')).toBeNull();
    // Nothing shown behind its signals (a review answer, say): nothing to name.
    expect(principleVoiceIssue('Make space for reflection before you decide.', [], 'en-US')).toBeNull();
  });
});

describe('principleRepairNote', () => {
  it('says what to change in plain words, with no dash, quoting only the candidate', () => {
    const notes = [
      principleRepairNote(0, { reason: 'names_nothing' }),
      principleRepairNote(1, { reason: 'stock_phrase', tokens: ['Stay true to yourself'] }),
      principleRepairNote(2, { reason: 'dash' }),
      principleRepairNote(0, { reason: 'korean_style', tokens: ['오릅니다'] }),
    ];
    expect(notes[0]).toMatch(/^Candidate 1: It names nothing from their saves/);
    expect(notes[1]).toContain('Change exactly: "Stay true to yourself".');
    for (const note of notes) expect(usesDash(note)).toBe(false);
  });
});
