/** WHAT THIS MOCKS, AND WHY (gate G6): nothing. The clock is an argument and the zone the
 * machine's own, so every edge is read back in local time, as the list draws its months. */
import { describe, expect, it } from 'vitest';
import { timeSaid, whenAsked } from '../src/lib/time-words';

const NOW = new Date(2026, 11, 28, 18).getTime();
const day = (ms: number) => { const d = new Date(ms); return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}${d.getHours() || d.getMinutes() ? '!' : ''}`; };
const read = (query: string, zone: 'north' | 'south' | 'none' = 'north', now = NOW) => { const said = timeSaid(query, now, zone); return said && { first: said.times[0] && `${day(said.times[0].from)}..${day(said.times[0].to)}`, said: said.said, beside: said.beside, many: said.times.length }; };

describe('a time said in the search field', () => {
  it.each([
    ['8월', '2026-8-1..2026-9-1', '8월', ''], ['August', '2026-8-1..2026-9-1', 'August', ''], ['in august', '2026-8-1..2026-9-1', 'August', ''],
    ['12월에', '2026-12-1..2027-1-1', '12월', ''], ['팔월', '2026-8-1..2026-9-1', '팔월', ''], ['십이월', '2026-12-1..2027-1-1', '십이월', ''],
    ['작년 12월', '2025-12-1..2026-1-1', '작년 12월', ''], ['2025년 8월', '2025-8-1..2025-9-1', '2025년 8월', ''], ['aug 2025', '2025-8-1..2025-9-1', 'Aug 2025', ''],
    ['지난 여름', '2026-6-1..2026-9-1', '지난 여름', ''], ['지난여름에', '2026-6-1..2026-9-1', '지난여름', ''], ['last summer', '2026-6-1..2026-9-1', 'last summer', ''],
    ['작년 겨울', '2025-12-1..2026-3-1', '작년 겨울', ''], ['지난 겨울', '2025-12-1..2026-3-1', '지난 겨울', ''], ['이번 겨울', '2026-12-1..2027-3-1', '이번 겨울', ''], ['올여름', '2026-6-1..2026-9-1', '올여름', ''],
    ['지난달', '2026-11-1..2026-12-1', '지난달', ''], ['this month', '2026-12-1..2027-1-1', 'this month', ''], ['작년', '2025-1-1..2026-1-1', '작년', ''], ['last year', '2025-1-1..2026-1-1', 'last year', ''],
    ['8월 14일', '2026-8-14..2026-8-15', '8월 14일', ''], ['Aug 14th', '2026-8-14..2026-8-15', 'Aug 14th', ''],
    ['8월 간판', '2026-8-1..2026-9-1', '8월', '간판'], ['간판 작년 여름에 본', '2025-6-1..2025-9-1', '작년 여름', '간판 본'], ['bench last summer', '2026-6-1..2026-9-1', 'last summer', 'bench'],
  ])('%s', (query, first, said, beside) => expect(read(query)).toMatchObject({ first, said, beside }));

  it('a month with no year is every one there has been, never one that has not begun', () => {
    expect(timeSaid('8월', NOW, 'north')!.times.map(one => day(one.from)).slice(0, 2)).toEqual(['2026-8-1', '2025-8-1']);
    expect(read('8월', 'north', new Date(2026, 2, 5).getTime())?.first).toBe('2025-8-1..2025-9-1');
    expect(read('last august', 'north', new Date(2026, 7, 5).getTime())?.first).toBe('2025-8-1..2025-9-1');
  });
  it('seasons run the way they run here, and where there are none a season is a word', () => {
    expect(read('여름', 'south')?.first).toBe('2026-12-1..2027-3-1'); expect(read('last winter', 'south')?.first).toBe('2026-6-1..2026-9-1');
    expect(read('여름', 'none')).toBeNull(); expect(read('8월', 'none')).not.toBeNull();
    /* In January this winter began last year. */
    expect(read('이번 겨울', 'north', new Date(2027, 0, 9).getTime())?.first).toBe('2026-12-1..2027-3-1');
  });
  it.each(['간판', '8월호', '13월', 'mayor', 'dismay', '봄날', '2025', '2월 31일', '', '해봄', 'summertime', '세 달'])('%s names no time', query => expect(read(query)).toBeNull());
  it('asks in instants and says no zone', () => expect(whenAsked(timeSaid('작년 12월', NOW, 'north')!)).toBe(`${new Date(2025, 11, 1).toISOString()}/${new Date(2026, 0, 1).toISOString()}`));
});
