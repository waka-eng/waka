/** ONE LANGUAGE AT A TIME (2026-12-30, `lib/i18n/words.ts`): what is not here yet is
 * said in what is, nobody is let in before their own words are here, and a
 * language that did not come is asked for again.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6). Nothing. The modules are read afresh for
 * every test, so that they hold no words, and bring the real catalogues. */
import { beforeEach, expect, it, vi } from 'vitest';
import en from '../src/lib/i18n/messages/en-US.json';
import ko from '../src/lib/i18n/messages/ko-KR.json';

const fresh = async () => ({ ...await import('../src/lib/i18n'), ...await import('../src/lib/i18n/words') });
beforeEach(() => { vi.resetModules(); });

it('says it in the language that is here, and tells once more when the other comes', async () => {
  const { bringWords, bringTheRest, isMessageKey, speaks, t } = await fresh(), draw = vi.fn();
  await bringWords('ko-KR');
  expect(speaks('en-US')).toBe(false);
  expect(t('ko-KR', 'onboardingBegin')).toBe(ko.onboardingBegin);
  expect(isMessageKey('onboardingBegin')).toBe(true);
  bringTheRest(draw);
  expect(t('en-US', 'onboardingBegin')).toBe(ko.onboardingBegin);
  await vi.waitFor(() => expect(draw).toHaveBeenCalled());
  expect(t('en-US', 'onboardingBegin')).toBe(en.onboardingBegin);
});
it('the hello’s few words are not taken for a whole language', async () => {
  const { speaks } = await fresh();
  await import('../src/lib/i18n/hello-words');
  expect(speaks('en-US')).toBe(false);
  expect(speaks('ko-KR')).toBe(false);
});
it('lets nobody in before their language is here, and a refusal goes through as it was', async () => {
  const { inTheirWords, speaks } = await fresh();
  const viewer = { profile: { preferredLocale: 'ko-KR' } };
  expect(await inTheirWords(Promise.resolve(viewer))).toBe(viewer);
  expect(speaks('ko-KR')).toBe(true);
  await expect(inTheirWords(Promise.reject(new Error('no')))).rejects.toThrow('no');
});
it('asks once for one that is on its way', async () => {
  const { bringWords } = await fresh();
  expect(bringWords('ko-KR')).toBe(bringWords('ko-KR'));
});
