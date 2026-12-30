/** WHAT THEY CHOSE TO DO TODAY, READ FROM THE TALK 🔥 BEGAN (2026-12-30).
 * WHAT THIS MOCKS, AND WHY (gate G6): nothing. Words in, words out. */
import { expect, it } from 'vitest';
import { homeLines } from '../src/lib/home-lines';
import type { Entry } from '../src/lib/data';
import { t } from '../src/lib/locales';
import { TRY_ASKS, whatTheyChose } from '../src/lib/tried-today';

it('knows the talk by what the row says for them, in both languages, whatever else is changed', () => {
  for (const locale of ['ko-KR', 'en-US'] as const) expect(TRY_ASKS, 'the row’s words changed: APPEND the new ones').toContain(t(locale, 'feelTryAsk'));
  expect(whatTheyChose(['오늘 뭐 먹지', '김밥'])).toBeNull();
  expect(whatTheyChose([])).toBeNull();
});
it.each([
  [['응'], null], [['좋아', '화분에 물 주기'], '화분에 물 주기'], [['그건 뭐야?', '저녁에 폰 끄기'], '저녁에 폰 끄기'],
  [['아니 별로야', '엄마한테 전화할래'], '엄마한테 전화할래'], [['고마워 잘게'], null], [[], null],
  /* never said back on home as a thing to do, whatever was chosen before it */
  [['다 끝내고 싶어'], null], [['화분에 물 주기', '사실 살기 싫어'], null],
])('%s: %s', (after, said) => { expect(whatTheyChose([TRY_ASKS[0]!, ...after])).toEqual({ said }); });

it('one that asks, moved them, and is no longer in the reading is the next of those behind, and never first', () => {
  const entry = (id: string, body: string, more: Partial<Entry> = {}) => ({ id, body, sortOrder: Number(id), pinned: false, citedSignals: [], ...more }) as unknown as Entry;
  const asks = { entryId: 'then', text: '왜 저녁만 비워 둘까요?', reaction: { kind: 'moved' as const, at: '2026-12-29T00:00:00.000Z', days: [] } };
  const reading = [entry('1', '저녁은 셋이 먹을 때 제일 길어요.', { also: [asks] }), entry('2', '걸어서 갈 수 있는 곳만 자꾸 고르네요.'), entry('3', '문을 열어 두는 쪽이 편하네요.')];
  const day = homeLines(reading, () => null, () => false, '2026-12-30');
  expect(day.first?.id).toBe('1'); expect(day.behind[0]).toMatchObject({ id: 'then', from: 'earlier' });
  expect(homeLines([{ ...reading[0]!, also: [{ ...asks, reaction: { ...asks.reaction, kind: 'me' as const } }] }, ...reading.slice(1)], () => null, () => false, '2026-12-30').behind.map(row => row.id)).toEqual(['2', '3']);
});
