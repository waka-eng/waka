/**
 * WHAT IS SHOWN BACK TO THEM, AND WHAT NEVER IS (`lib/own-words`, `lib/line-from-before`,
 * `lib/hard-words`; 2026-12-29).
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): nothing. Rules over words, and two source
 * files read side by side.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { Inspiration } from '../src/lib/data';
import { isHard } from '../src/lib/hard-words';
import { isALine, ownWords } from '../src/lib/own-words';
import { fromTheDayBefore, lineOf } from '../src/lib/line-from-before';

const LINE = '의자를 고치다가 알았다. 나는 새것보다 고친 것을 더 오래 쓴다';
it('is what they wrote, as they wrote it, without the addresses in it', () => {
  expect(ownWords(LINE)).toBe(LINE);
  expect(ownWords('  one\n two https://example.test/a?b=1 ')).toBe('one two');
  for (const none of ['', '  ', 'https://example.test/a', '…!']) expect(ownWords(none), none).toBe('');
});
it('opens a later day on a line, and not on a label, a number or a code', () => {
  expect(isALine(LINE)).toBe(true);
  for (const not of ['김하늘', 'Dana Whitfield', 'call her 010-0000-0000 today', '현관 비밀번호 바뀜 기억하기', 'the door code is 48213']) expect(isALine(not), not).toBe(false);
});

describe('pain', () => {
  it('is known in either language', () => {
    for (const text of ['죽고 싶다는 생각이 자꾸 든다', '오늘 헤어졌다. 아직 실감이 안 난다', '너무 외로워서 라디오를 켜 놨다', 'I want to kill myself', 'We broke up today and I still set two plates', 'I cried in the car again']) expect(isHard(text), text).toBe(true);
    expect(isHard('의외로 바람이 시원했다')).toBe(false);
  });
  it('counts what may mean it as well as what says it', () => {
    for (const text of ['다 끝내고 싶어', '이제 그만하고 싶다', 'what is the point anymore', '죽는 게 낫겠다', 'better off without me']) expect(isHard(text), text).toBe(true);
    for (const text of ['알바 끝나고 붕어빵을 사 먹었다', 'The chair is mended']) expect(isHard(text), text).toBe(false);
  });
  it('does not hear it in dough, porridge or hoping; and what could be either is pain', () => {
    for (const text of [...['반죽은 재촉하면 티가 난다', '가죽은 오래 쓸수록 예쁘다', '호박죽은 식어도 맛있다', '팥죽이 끓는다', '폭죽은 멀리서 봐야 예쁘다', '아프리카 음악을 들었다', '연애도 공부라고 했다', '혼자해 본 첫 배선'], '비가 오길 희망한다', '만두를 빚었다', '새끼 고양이가 따라왔다', '서울다운 골목']) expect(isHard(text), text).toBe(false);
    for (const text of [...['죽은 화분', '반죽은 듯이 누워 있었다', '내가죽은 뒤', '소가죽은 날', '호박죽은 할머니가 돌아가신 뒤로 처음', '자해', '제사'], '빚은 다 갚았다', '완전 망했다', '새끼 고양이가 죽었다']) expect(isHard(text), text).toBe(true);
  });
  it('knows pain by the chat’s own words for it, letter for letter', () => {
    const of = (path: string, name: string) => new RegExp(`const ${name} = (/.+/[a-z]*);`).exec(readFileSync(resolve(__dirname, path), 'utf8'))?.[1];
    for (const [name, from] of [['HARD_DAY', 'asked-before-gates'], ['TENDER', 'asked-before-gates'], ['SOUNDS_ALIKE', 'asked-before-gates']] as const) {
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
    const texts = [{ id: 'link', text: 'https://example.test', capturedMs: at(9), mayRecall: true }, { id: 'line', text: LINE, capturedMs: at(9, 9), mayRecall: true }];
    expect(lineOf(texts)).toMatchObject({ id: 'line', at: at(9, 9) });
    expect(lineOf([...texts, { id: 'hard', text: '오늘 헤어졌다', capturedMs: at(9, 7), mayRecall: true }])).toBeNull();
    /* A pain that no list knows (2026-12-30): one of the day not judged, or judged to be left alone, and nothing is said of it. */
    expect(lineOf([...texts, { id: 'clock', text: '할머니 방 시계가 멈춰 있었다', capturedMs: at(9, 7), mayRecall: false }])).toBeNull();
    expect(lineOf(texts.map(one => ({ ...one, mayRecall: false })))).toBeNull();
    expect(lineOf([texts[0]!])).toBeNull();
  });
});
