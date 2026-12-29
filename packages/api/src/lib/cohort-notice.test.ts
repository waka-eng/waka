/**
 * A LOCK, NOT A MEMORY (goal `the-week-comes-home`, Phase 9): a student is asked
 * for their team, bus or tour only under a notice that names all three, in the
 * language they read it in. The constant that opens it cannot be set without
 * the words.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): nothing. The text and the constant are
 * the ones served.
 */
import { expect, it } from 'vitest';

import { COHORT_NOTICE_COVERS_GROUPINGS, COHORT_NOTICE_VERSION, cohortNotice, noticeCoversGroupings } from './cohort-notice.js';

/** 조 is one syllable and stands inside other words, so it is looked for as a word of its own, with or without what follows a noun. */
const NAMES = {
  'ko-KR': [/(?<![가-힣])조(?:[와나를는별에]|의|인지|이름)?(?![가-힣])/, /버스/, /투어/],
  'en-US': [/\bteams?\b/i, /\bbus(?:es)?\b/i, /\btours?\b/i],
} as const;
const missing = (locale: keyof typeof NAMES, text: string) => NAMES[locale].filter((name) => !name.test(text)).map(String);

it('opens teams, buses and tours only for the notice in force, and only when it names them in both languages', () => {
  if (COHORT_NOTICE_COVERS_GROUPINGS === null) { expect(noticeCoversGroupings()).toBe(false); return; }
  expect(COHORT_NOTICE_COVERS_GROUPINGS, 'a newer notice must be read again for these').toBe(COHORT_NOTICE_VERSION);
  for (const locale of ['ko-KR', 'en-US'] as const) expect(missing(locale, cohortNotice(locale).paragraphs.join('\n')), locale).toEqual([]);
});

it('knows a notice that names them from one that does not', () => {
  expect(missing('ko-KR', '내가 고른 조, 버스, 투어를 보관해요.')).toEqual([]);
  expect(missing('ko-KR', '조와 버스와 투어')).toEqual([]);
  expect(missing('ko-KR', '조용한 자리, 구조, 조금. 버스와 투어')).toHaveLength(1);
  expect(missing('en-US', 'Which team, bus and tours you picked.')).toEqual([]);
  expect(missing('en-US', 'Steam, business and tourists.')).toHaveLength(3);
});
