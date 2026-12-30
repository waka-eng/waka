import { expect, it } from 'vitest';

import { whoSaid, wordsStand, type HeardLine } from './said-in-talk.js';

const talk = (...lines: Array<[string, boolean | null]>): HeardLine[] => lines.map(([text, bySpeaker]) => ({ text, bySpeaker }));

it('reads one voice across its lines, and never through somebody else', () => {
  const voice = whoSaid(talk(['We started small.', true], ['We fixed the leak.', true], ['How long did it take?', false], ['A year, or so.', true]));
  expect(voice('started small. We fixed')).toBe('speaker');
  expect(voice('How long did it take?')).toBe('another');
  expect(voice('We fixed the leak. How long')).toBe('another');
  expect(voice('We fixed the leak. A year')).toBeNull();
  expect(voice('Nobody said this.')).toBeNull();
  expect(voice(' … ')).toBeNull();
});
it('says it does not know where the file does not say', () => {
  const voice = whoSaid(talk(['작은 배로 시작했어요.', null], ['얼마나 걸렸어요?', false]));
  expect(voice('작은 배로 시작했어요')).toBe('unknown'); expect(voice('얼마나 걸렸어요')).toBe('another');
});
it('compares letters: commas, capitals and spaces do not make another line, and a short word is not found inside one', () => {
  expect(wordsStand('we STARTED — small', 'So: we started, small.')).toBe(true);
  expect(wordsStand('작은배로 시작했어요', '우리는 작은 배로 시작했어요.')).toBe(true);
  expect(wordsStand('art', 'We start small')).toBe(false); expect(wordsStand('', 'We start small')).toBe(false);
});
