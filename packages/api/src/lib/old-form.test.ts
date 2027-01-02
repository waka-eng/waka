/** WHAT IS SAID THE OLD WAY, BY ITS WORDS (founder, 2026-12-30; `old-form.ts`).
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): nothing. Every line is invented. */
import { describe, expect, it } from 'vitest';

import en from '../../../web/src/lib/i18n/messages/en-US.json' with { type: 'json' };
import ko from '../../../web/src/lib/i18n/messages/ko-KR.json' with { type: 'json' };
import { notBehind } from './old-form.js';
import { butTheFirst } from './unshown-lines.js';

describe('a line said the old way', () => {
  it.each(['화분은 창가보다 부엌에서 더 오래 갈지도 몰라요. 물 주는 사람이 거기 있으니까요.', '아마 비 오는 날이 더 잘 써지는 것 같아요.', '만약 가게를 연다면 아침부터예요.', '먼저 물어봐도 돼요.',
    'Maybe the kitchen is where plants last.', 'If the rain stays, the desk wins.', 'You could ask her first.'])('is one: %s', line => expect(notBehind(line)).toBe(true));
  it.each(['화분은 부엌에서 더 오래 가네요.', '컵라면은 새벽에 제일 맛있어요.', '아마추어처럼 그리는 날이 더 길어요.', '바다면 충분해요, 산은 멀어요.', 'In May the garden opens before the shop.', 'The might of a small kitchen is its table.', '버튼을 누르면 열려요.', 'Plants last longer in the kitchen.', 'A kitchen keeps plants as well as a window does.'])('is not one: %s', line => expect(notBehind(line)).toBe(false));
  it.each(['비 오는 날에는 뭐가 더 잘 될까요?', 'What if the kitchen came first?', '누가 오는지 묻기 전에 상부터 차려 봐요.'])('never one that asks or offers: %s', line => expect(notBehind(line)).toBe(false));
});
it('the first line that states keeps its place, and one they pinned is first', () => {
  const row = (id: string, body: string, pinnedAt: Date | null = null) => ({ id, body, pinnedAt });
  const rows = [row('ask', 'What keeps a plant?'), row('a', 'Maybe it is the kitchen.'), row('b', 'Maybe it is the rain.')];
  expect([...butTheFirst(rows, new Set(['a', 'b']))]).toEqual(['b']);
  expect([...butTheFirst([...rows, row('c', 'Rain keeps a plant.', new Date(0))], new Set(['a', 'b']))]).toEqual(['a', 'b']);
});
it('nor is the thought on the third welcome step one', () => {
  // The first bubble is now an intention, not a generated thought. The third step is the thought.
  for (const said of [ko.onboardingReadTitle, en.onboardingReadTitle]) { expect(said.length).toBeGreaterThan(10); expect(notBehind(said), said).toBe(false); }
});
it('the first welcome step contrasts an intention with what happened, without hedging', () => {
  for (const words of [ko, en]) {
    expect(words.onboardingHello).not.toBe(words.onboardingPileTitle);
    for (const said of [words.onboardingHello, words.onboardingPileTitle]) { expect(said.trim()).not.toBe(''); expect(notBehind(said), said).toBe(false); }
  }
});
