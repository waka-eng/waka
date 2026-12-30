import { expect, it } from 'vitest';

import { hearing, wordsStand, type HeardLine } from './said-in-talk.js';

const whoSaid = (lines: HeardLine[]) => (words: string) => hearing(lines).said(words)?.voice ?? null;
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
it('a number is what it says: its point, its minus and its unit', () => {
  for (const [typed, said] of [['매출이 15배로 늘었어요', '매출이 1.5배로 늘었어요'], ['5배로 늘었어요 정말로요', '15배로 늘었어요 정말로요'], ['We lost 20 percent last year', 'We lost -20 percent last year'], ['20 percent last year', '-20 percent last year'],
    ['we raised it by 20', 'we raised it by 20%'], ['we raised it by 20', 'we raised it by 20 million'], ['we had 1020 people then', 'we had 10-20 people then'], ['it costs 5 million', 'it costs $5 million'], ['the odds were 12 then', 'the odds were 1/2 then'], ['우리는 모두 3명이었어요', '우리는 모두 3천명이었어요'],
    ['그날 모인 돈은 약 5만', '그날 모인 돈은 약 5만 5천 원이었어요'], ['5천 원이었어요 정말로', '약 5만 5천 원이었어요 정말로'], ['we counted about 5 million', 'we counted about 5 million 200 thousand']]) expect(wordsStand(typed!, said!), `${typed} / ${said}`).toBe(false);
  for (const [typed, said] of [['매출이 1.5 배로 늘었어요', '매출이 1.5배로 늘었어요.'], ['1000명이 왔어요 그날', '1,000명이 왔어요, 그날.'], ['fell to −20% in May', 'It fell to -20 percent in May.'], ['그게2번째 항해였어요', '그게 2번째 항해였어요.'], ['in 2019, we began', 'In 2019 we began.'], ['약 5만5천 원이었어요', '약 5만 5천 원이었어요.'], ['그날 모인 돈은 약 5만', '그날 모인 돈은 약 5만. 5천 명이 왔어요.'], ['그날 온 사람은 약 5만', '그날 온 사람은 약 5만 명이었어요']]) expect(wordsStand(typed!, said!), `${typed} / ${said}`).toBe(true);
});
it('answers with how the transcript has the words', () => {
  const { said, heardIn } = hearing(talk(['우리는 “작은 배로”', true], ['시작했어요. 물이 1.5배 새요!', true]));
  expect(said('작은배로 시작했어요')).toEqual({ voice: 'speaker', words: '“작은 배로” 시작했어요.' });
  expect(said('물이 1.5배 새요')).toEqual({ voice: 'speaker', words: '물이 1.5배 새요!' }); expect(said('물이 15배 새요')).toBeNull();
  expect(heardIn('이 말이 남아요: 우리는 작은 배로 시작했어요, 라고.')).toEqual({ voice: 'speaker', words: '우리는 “작은 배로” 시작했어요.' });
});
it('finds a whole sentence, or eight words in a row, inside words of somebody\'s own', () => {
  const { heardIn, within } = hearing(talk(['We row a small boat across the whole lake before we build a bigger one.', true], ['혼자 시작해도 될까요?', false], ['혼자 시작해도 될까요, 하고 저도 물었어요.', true], ['그때는 아무도 몰랐어요.', null], ['우리 다음에 또 만나요', false]));
  expect(within('My note: row a small boat across the whole lake, they said')).toEqual({ voice: 'speaker', words: 'row a small boat across the whole lake' });
  expect(within('My note: row a small boat across the lake')).toBeNull(); expect(within('작은 이야기')).toBeNull();
  expect(within('좋은 말: 그때는 아무도 몰랐어요!')?.voice).toBe('unknown');
  expect(within('질문: 우리 다음에 또 만나요')?.voice).toBe('another'); expect(heardIn('우리 다음에 또 만나요')?.voice).toBe('another');
  /* asked by a student, and said again by the speaker: the speaker's too */
  expect(within('좋은 말: 혼자 시작해도 될까요?')?.voice).toBe('speaker');
});
it('a name, a title or a greeting is anybody\'s inside other words, and a whole sentence is not', () => {
  const { heardIn, within } = hearing(talk(['Good morning everyone.', false], ['Thank you. Start small.', true], ['오늘도 반갑습니다. 이 배는 누구의 것인가요?', false]));
  for (const words of ['Say good morning everyone, out loud', 'Thank you for coming to the first day.', 'My note: start small, always', '모두에게 오늘도 반갑습니다 하고 인사해요']) expect(heardIn(words), words).toBeNull();
  /* the line is that sentence and nothing else */
  expect(heardIn('Good morning, everyone!')?.voice).toBe('another'); expect(heardIn('Start small')?.voice).toBe('speaker');
  expect(within('질문: 이 배는 누구의 것인가요?')?.voice).toBe('another');
});
it('a long talk is read in about the time its size takes', () => {
  const lines = talk(...Array.from({ length: 12_000 }, (_, n) => [`우리는 ${n}번째 배를 저어 호수를 건넜어요. 그다음 날도 저었어요.`, n % 7 !== 0] as [string, boolean]));
  /* The work it takes, not the clock: a busy machine makes the clock long. */
  const before = process.cpuUsage(), { heardIn } = hearing(lines);
  for (let n = 0; n < 50; n += 1) heardIn(`내가 적은 ${n} 이야기 ${'그리고 또 다른 말을 길게 이어서 적어요 '.repeat(60)}`);
  expect(process.cpuUsage(before).user / 1000).toBeLessThan(6000);
});
