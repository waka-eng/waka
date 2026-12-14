/**
 * The reading eval's people hold the shape the goal promises
 * (docs/goals/wow-insights.md, phase 0): eight of them, 12 to 30 saves over
 * 3 to 6 months, mixed kinds, two Korean and one mixed-language, three to
 * five hidden truths each, and phrases they actually use.
 *
 * WHAT THIS MOCKS, AND WHY: nothing; the fixtures are data.
 */
import { describe, expect, it } from 'vitest';

import { personas, saveWords } from './fixtures/wow-personas/index.js';

const DAY = 86_400_000;
const hangul = (text: string) => /\p{Script=Hangul}/u.test(text);

describe('the reading eval personas', () => {
  it('are eight distinct people, at least two Korean and one writing in both languages', () => {
    expect(personas).toHaveLength(8);
    expect(new Set(personas.map(persona => persona.id)).size).toBe(8);
    expect(personas.filter(persona => persona.locale === 'ko-KR').length).toBeGreaterThanOrEqual(2);
    const mixed = personas.filter(persona => {
      const words = persona.saves.map(saveWords);
      return words.some(hangul) && words.some(text => /[A-Za-z]{4,}/u.test(text.replace(/^(?:Words|Image):/gmu, '')) && !hangul(text));
    });
    expect(mixed.map(persona => persona.id)).toContain('daniel');
  });

  it.each(personas.map(persona => [persona.id, persona] as const))('%s has 12 to 30 dated saves over 3 to 6 months, in order', (_id, persona) => {
    expect(persona.saves.length).toBeGreaterThanOrEqual(12);
    expect(persona.saves.length).toBeLessThanOrEqual(30);
    const times = persona.saves.map(save => new Date(save.at).getTime());
    expect(times.every(Number.isFinite)).toBe(true);
    expect([...times].sort((a, b) => a - b)).toEqual(times);
    const months = (times.at(-1)! - times[0]!) / DAY / 30;
    expect(months).toBeGreaterThanOrEqual(3);
    expect(months).toBeLessThanOrEqual(6.1);
  });

  it.each(personas.map(persona => [persona.id, persona] as const))('%s mixes kinds and answers onboarding with its question', (_id, persona) => {
    const kinds = new Set(persona.saves.map(save => save.kind));
    for (const kind of ['note', 'screenshot', 'link', 'voice', 'onboarding'] as const) expect(kinds).toContain(kind);
    for (const save of persona.saves) {
      if (save.kind === 'onboarding') expect(save.question.trim()).not.toBe('');
      if (save.kind === 'screenshot') { expect(save.words.trim()).not.toBe(''); expect(save.scene.trim()).not.toBe(''); }
      if (save.kind === 'link') { expect(() => new URL(save.url)).not.toThrow(); expect(save.excerpt.trim()).not.toBe(''); }
      if (save.kind === 'voice') expect(save.transcript.trim()).not.toBe('');
      expect(saveWords(save).trim()).not.toBe('');
    }
  });

  it.each(personas.map(persona => [persona.id, persona] as const))('%s has three to five hidden truths and phrases its saves really use', (_id, persona) => {
    expect(persona.truths.length).toBeGreaterThanOrEqual(3);
    expect(persona.truths.length).toBeLessThanOrEqual(5);
    expect(new Set(persona.truths.map(truth => truth.id)).size).toBe(persona.truths.length);
    for (const truth of persona.truths) expect(truth.markers.length).toBeGreaterThan(0);
    const all = persona.saves.map(saveWords).join('\n').toLowerCase();
    expect(persona.phrases.length).toBeGreaterThan(0);
    for (const phrase of persona.phrases) expect(all, phrase).toContain(phrase.toLowerCase());
  });
});
