/**
 * HOME SAYS A THOUGHT ONCE, AND EACH THOUGHT HAS A NEXT MOVE (2026-12-28).
 * See docs/six-laws.md, the same day.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): nothing; it reads the shipped source.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, it } from 'vitest';
import en from '../src/lib/i18n/messages/en-US.json';
import ko from '../src/lib/i18n/messages/ko-KR.json';

const home = readFileSync(resolve(__dirname, '../src/pages/Home.tsx'), 'utf8');

it('has no second bubble that repeats the first line, and no line that only announces one', () => {
  expect(home).not.toMatch(/fetchWeeklyLine|WeeklyCard|'week' \|/);
  for (const words of [en, ko] as Array<Record<string, string>>) expect(words.worldWeekOffer).toBeUndefined();
});

it("a principle's bubble ends in the question that tests it, asked in a chat on that principle", () => {
  const bubble = home.slice(home.indexOf('data-invites="star"'), home.indexOf('data-invites="star"') + 700);
  expect(bubble).toContain("chatOn({ asks: [say('worldTestPrinciple')], say: say('worldTestPrinciple') }, todaysPrinciple!.id)");
  expect(bubble).not.toContain('worldBubbleSeeAll');
});

it('a read that found nothing new says what brings the next one', () => {
  expect(home).toContain('unchanged: "worldReadEmpty"');
});
