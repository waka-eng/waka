/**
 * WHAT IS SAID BACK, AND WHAT NEVER IS (`lib/last-words`, `lib/line-from-before`,
 * `lib/hard-words`; 2026-12-29). The rule was read as a person over two hundred
 * invented saves; these are the ones it got wrong on the way, and one of each kind.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): nothing. Rules over words, and two source
 * files read side by side.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { Inspiration } from '../src/lib/data';
import { isHard } from '../src/lib/hard-words';
import { lastWords } from '../src/lib/last-words';
import { fromTheDayBefore, lineOf } from '../src/lib/line-from-before';

const LINES = [
  '비 오는 날 버스 창가에 앉으면 왜 꼭 옛날 노래가 듣고 싶어질까?',
  '할머니가 끓여 주던 보리차 냄새가 갑자기 났다. 부엌에는 아무도 없었는데',
  '오늘 회의에서 아무 말도 못 했다. 그런데 집에 오는 길에 할 말이 다 생각났다',
  '의자를 고치다가 알았다. 나는 새것보다 고친 것을 더 오래 쓴다',
  'I keep rearranging the kitchen shelves when what I really want is to call my brother',
  'The baker on the corner closes early on rainy days, and I think about that more than I should',
];

describe('the end of their own words', () => {
  it('is always whole words of theirs, and the line it ends', () => {
    for (const text of LINES) {
      const found = lastWords(text);
      expect(found.kind, text).toBe('said');
      if (found.kind !== 'said') continue;
      const words = text.split(/\s+/), said = found.said.replace(/^…/u, '').split(' ');
      expect(words.slice(-said.length).join(' ').replace(/[.]$/u, ''), text).toBe(said.join(' ').replace(/[.]$/u, ''));
      expect(said.length, `one word of "${text}"`).toBeGreaterThan(1);
      if (found.line) expect(found.line.endsWith(said.join(' ')), 'the lit line does not end in what is said').toBe(true);
    }
  });
  /* found by reading: an end that leans on what is missing is not said, so nothing is */
  it('would rather say it heard than quote an end that does not stand', () => {
    expect(lastWords('Why do I always remember the song and never the name of the person who played it to me?').kind).toBe('heard');
  });
  it('says a short line whole, with nothing over it', () => {
    for (const text of ['그런 거 아니었음?', '양말은 왜 늘 한 짝일까']) {
      const found = lastWords(text);
      if (found.kind === 'said') expect([found.line, found.said]).toEqual([null, text]);
      else expect(found.kind).toBe('heard');
    }
  });
  it('quotes no name, number, list, address or empty save', () => {
    for (const text of ['김하늘', '010-0000-0000', '4821', '- 우유\n- 달걀\n- 식빵', 'Milk\n2. Eggs\n3. Bread', 'Dana Whitfield']) expect(lastWords(text).kind, text).toBe('heard');
    for (const text of ['', '   ', 'https://example.test/a/b?c=1']) expect(lastWords(text).kind, text).toBe('none');
  });
  it('never says pain back, in either language', () => {
    for (const text of ['죽고 싶다는 생각이 자꾸 든다', '오늘 헤어졌다. 아직 실감이 안 난다', '너무 외로워서 라디오를 켜 놨다', 'I want to kill myself', 'We broke up today and I still set two plates', 'I cried in the car again']) {
      expect(isHard(text), text).toBe(true); expect(lastWords(text)).toEqual({ kind: 'quiet' });
    }
    expect(isHard('의외로 바람이 시원했다')).toBe(false);
  });
  it('knows pain by the chat’s own words for it, letter for letter', () => {
    const of = (path: string, name: string) => new RegExp(`const ${name} = (/.+/[a-z]*);`).exec(readFileSync(resolve(__dirname, path), 'utf8'))?.[1];
    for (const [name, from] of [['HEAVY', 'conversation-turn'], ['HARD_DAY', 'asked-before-gates'], ['TENDER', 'asked-before-gates']] as const) {
      const theirs = of(`../../api/src/lib/${from}.ts`, name);
      expect(theirs, name).toBeTruthy(); expect(of('../src/lib/hard-words.ts', name), name).toBe(theirs);
    }
  });
});

describe('the line of the day before', () => {
  const now = new Date(2026, 5, 10, 9).getTime(), at = (day: number, hour = 20) => new Date(2026, 5, day, hour).getTime();
  const row = (id: string, capturedMs: number, source = 'app') => ({ id, capturedMs, source }) as Inspiration;
  it('looks at the last day they saved, and at nothing once they saved today', () => {
    expect(fromTheDayBefore([row('a', at(9, 8)), row('b', at(9)), row('c', at(7))], now).map(one => one.id)).toEqual(['b', 'a']);
    expect(fromTheDayBefore([row('a', at(9)), row('t', at(10, 1))], now)).toEqual([]);
    expect(fromTheDayBefore([row('a', at(9), 'agent')], now), 'not written here').toEqual([]);
    expect(fromTheDayBefore([], now)).toEqual([]);
  });
  it('says the newest line that can be said, and nothing of a day with pain in it', () => {
    const texts = [{ id: 'link', text: 'https://example.test', capturedMs: at(9) }, { id: 'line', text: LINES[3]!, capturedMs: at(9, 9) }];
    expect(lineOf(texts)).toMatchObject({ id: 'line', at: at(9, 9) });
    expect(lineOf([...texts, { id: 'hard', text: '오늘 헤어졌다', capturedMs: at(9, 7) }])).toBeNull();
    expect(lineOf([texts[0]!])).toBeNull();
  });
});
