/** THE WORDS TWO SAVES SHARE (2026-12-27; lit until 2026-12-30). A pair to find asks whether two share a word at all,
 * so a word is one only when it is really there: a quote found verbatim, or content words both hold. Never an
 * approximate match, never function words, never half a character.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): nothing. Every function here is pure
 * over strings; the saves and lines are written here, in Korean and English,
 * as a person and a stored line might read. No model wrote any of them. */
import { describe, expect, it } from 'vitest';

import { ENGLISH_PAIRS, KOREAN_PAIRS } from '../../test/fixtures/shared-words-pairs.js';
import { LIT_MAX_SPANS, LIT_SCAN_CHARS, overlapSpans, quoteSpan, type LitSpan } from './shared-words.js';

/** Every span is exactly the slice it names, by JS string index. */
const exact = (displayed: string, spans: LitSpan[]) => { for (const one of spans) expect(displayed.slice(one.start, one.end)).toBe(one.text); return spans.map(one => one.text); };

describe('a stored quote, found verbatim', () => {
  it('Korean: the quoted words, at their place in the displayed text', () => {
    const shown = '새벽 두 시에 답장하던 창업자들을 나는 제일 믿었다';
    const found = quoteSpan(shown, '새벽 두 시에 답장하던 창업자들');
    expect(found).toEqual({ start: 0, end: 17, text: '새벽 두 시에 답장하던 창업자들' });
  });
  it('whitespace is the only thing normalised: a line break in the save, a space in the quote', () => {
    const shown = 'Ship the small thing\n\n  before the big one is ready.';
    const found = quoteSpan(shown, '  small thing before the big one ');
    expect(found?.text).toBe('small thing\n\n  before the big one');
    expect(shown.slice(found!.start, found!.end)).toBe(found!.text);
  });
  it('near miss: a quote that is not there word for word lights nothing', () => {
    const shown = '밤새 고친 사람의 말은 다르게 들린다';
    for (const quote of ['밤새 고치는 사람', '밤새 고친 사람들', '밤새고친 사람', '밤새 고친 사람의 말은 다르게 들린다…', 'night', '']) expect(quoteSpan(shown, quote), quote).toBeNull();
    expect(quoteSpan('Stay late and fix it', 'stay late'), 'case is not normalised').toBeNull();
    expect(quoteSpan(shown, null)).toBeNull();
  });
  it('a quote past where the displayed text was clipped lights nothing', () => {
    expect(quoteSpan('오래 남는 것은 손으로 만든…', '손으로 만든 것')).toBeNull();
  });
  it('too short to be a word lights nothing', () => {
    expect(quoteSpan('밤 새 고친', '밤')).toBeNull();
    expect(quoteSpan('to be or not', 'be')).toBeNull();
  });
  it('emoji before the quote: offsets are JS string indices and survive surrogate pairs', () => {
    const shown = '🌙🌙 밤새 고친 사람 👩‍💻 최고';
    const found = quoteSpan(shown, '밤새 고친 사람')!;
    expect(found.start).toBe(5);
    expect(shown.slice(found.start, found.end)).toBe('밤새 고친 사람');
    expect([...shown.slice(0, found.start)].length, 'two moons are two characters and four code units').toBe(3);
  });
  it('never half a character: no span inside a surrogate pair, an emoji sequence or before a combining mark', () => {
    /* "cafe" + combining acute is a different word than "cafe". */
    expect(quoteSpan('the cafe\u0301 on the corner', 'cafe')).toBeNull();
    expect(quoteSpan('the cafe\u0301 and the cafe on the corner', 'cafe')?.start, 'the clean one further on is found').toBe(18);
    /* A lone half of a pair in a stored quote matches nothing clean. */
    expect(quoteSpan('abc\ud83c\udf19def', 'abc\ud83c')).toBeNull();
    expect(quoteSpan('abc\ud83c\udf19def', '\udf19def')).toBeNull();
    /* Half of a joined emoji: woman without her laptop is not what is shown. */
    expect(quoteSpan('코딩 👩‍💻 하는', '코딩 👩')).toBeNull();
    /* A skin tone or a variation selector continues the character. */
    expect(quoteSpan('잘했다 👍🏽 진짜', '잘했다 👍')).toBeNull();
    expect(quoteSpan('별 ⭐\ufe0f 하나', '별 ⭐')).toBeNull();
  });
});

describe('content words two texts both hold', () => {
  it('Korean: the same noun under different particles, lit without its particle, in both', () => {
    const a = '밤새 고친 사람의 말은 다르게 들린다', b = '사람을 믿는 건 결국 새벽에 남는 사람이다';
    const shared = overlapSpans(a, b);
    expect(exact(a, shared.a)).toEqual(['사람']);
    expect(exact(b, shared.b)).toEqual(['사람']);
    expect(shared.b[0]!.start, 'the first place it stands').toBe(0);
  });
  it('Korean: a plural and a particle come off, so 창업자들을 meets 창업자', () => {
    const a = '창업자는 결국 버티는 사람', b = '새벽 두 시에 답장하던 창업자들을 나는 제일 믿었다';
    const shared = overlapSpans(a, b);
    expect(exact(a, shared.a)).toContain('창업자');
    expect(exact(b, shared.b)).toContain('창업자');
  });
  it('Korean: a noun that ends in a syllable that is also a particle is still itself', () => {
    const shared = overlapSpans('고양이 사진을 또 찍었다', '고양이가 창가에서 잔다');
    expect(shared.a.map(one => one.text)).toEqual(['고양이']);
    expect(shared.b.map(one => one.text)).toEqual(['고양이']);
  });
  it('adjacent shared words join into one phrase', () => {
    const a = '손으로 만든 가구는 오래 간다', b = '할머니가 손으로 만든 이불';
    const shared = overlapSpans(a, b);
    expect(exact(a, shared.a)).toEqual(['손으로 만든']);
    expect(exact(b, shared.b)).toEqual(['손으로 만든']);
  });
  it('English: lowercased, a plural s and a possessive come off, the word is lit whole', () => {
    const a = "A Founder's reply at 2am says everything", b = 'I trust founders who answer late';
    const shared = overlapSpans(a, b);
    expect(exact(a, shared.a)).toEqual(["Founder's"]);
    expect(exact(b, shared.b)).toEqual(['founders']);
  });
  it('nothing when the only words in common fit any two saves', () => {
    expect(overlapSpans('The thing that I like about this', 'This is the thing about that')).toEqual({ a: [], b: [] });
    expect(overlapSpans('우리는 그냥 지금 이런 것이 좋다', '지금 우리가 정말 그런 것을 한다')).toEqual({ a: [], b: [] });
    expect(overlapSpans('오늘은 너무 좋았다', '오늘도 너무 힘들었다')).toEqual({ a: [], b: [] });
  });
  it('nothing for a verb that fits any two, the very same form too (2026-12-30)', () => {
    const thin: Array<[string, string]> = [['만들던 걸 그냥 꺼냈다', '형이 만들던 배를 봤다'], ['친구에게 보여 줬다', '아무한테도 보여 주지 않았다'], ['종이로 만들었다', '밤에 만들었다'], ['내가 만든 의자', '누나가 만든 컵']];
    for (const [a, b] of thin) { expect(overlapSpans(a, b), a).toEqual({ a: [], b: [] }); }
  });
  it('nothing for a word too short: one syllable, two letters', () => {
    expect(overlapSpans('말 한 마디', '말 두 마리')).toEqual({ a: [], b: [] });
    expect(overlapSpans('go to UX', 'UX or go')).toEqual({ a: [], b: [] });
  });
  it('nothing across languages unless the very word is in both', () => {
    expect(overlapSpans('밤새 고친 사람', 'the person who stayed up fixing it')).toEqual({ a: [], b: [] });
    const a = '첫 MVP는 부끄러워야 한다', b = 'Ship the MVP before it feels ready';
    const shared = overlapSpans(a, b);
    expect(exact(a, shared.a)).toEqual(['MVP']);
    expect(exact(b, shared.b)).toEqual(['MVP']);
  });
  it('mixed: a Korean word and an English word shared in one pair', () => {
    const a = 'Figma 파일을 밤새 정리했다', b = '밤새 figma만 봤다';
    const shared = overlapSpans(a, b);
    expect(exact(a, shared.a).sort()).toEqual(['Figma', '밤새']);
    expect(exact(b, shared.b)).toEqual(['밤새 figma']);
  });
  it(`at most ${LIT_MAX_SPANS} spans a save, the longest words first`, () => {
    const a = '도서관 구석 자리, 비 오는 화요일, 낡은 스탠드, 커피 냄새', b = '커피 들고 도서관 가던 화요일의 스탠드 불빛과 구석 자리';
    const shared = overlapSpans(a, b);
    expect(shared.a.length).toBeLessThanOrEqual(LIT_MAX_SPANS);
    expect(shared.b.length).toBeLessThanOrEqual(LIT_MAX_SPANS);
    expect(exact(a, shared.a)).toContain('도서관 구석');
    exact(b, shared.b);
  });
  it('emoji and combining characters around the words: offsets still index the string', () => {
    const a = '👩‍💻🌙 밤새 고친 사람 🇰🇷', b = '🫶🏽 사람을 믿는다 e\u0301';
    const shared = overlapSpans(a, b);
    expect(exact(a, shared.a)).toEqual(['사람']);
    expect(exact(b, shared.b)).toEqual(['사람']);
    expect(shared.a[0]!.start).toBe(a.indexOf('사람'));
  });
  it('a very long save: work is capped, and what is lit is inside the cap', () => {
    const long = `${'가나다라 마바사아 '.repeat(4_000)}도서관`;
    const started = performance.now();
    const shared = overlapSpans(long, '도서관 구석 자리 가나다라');
    expect(performance.now() - started).toBeLessThan(500);
    expect(exact(long, shared.a)).toEqual(['가나다라']);
    expect(shared.a[0]!.end).toBeLessThanOrEqual(LIT_SCAN_CHARS);
    /* The word that only stands past the cap is not lit, on either side. */
    expect(shared.b.map(one => one.text)).toEqual(['가나다라']);
    expect(quoteSpan(long, '도서관')).toBeNull();
  });
  it('an empty side is nothing', () => {
    expect(overlapSpans('', '도서관')).toEqual({ a: [], b: [] });
    expect(overlapSpans('도서관', '')).toEqual({ a: [], b: [] });
  });
});

describe('thirty pairs, none said to share a word they do not (2026-12-29)', () => {
  it.each([...KOREAN_PAIRS, ...ENGLISH_PAIRS])('$name', ({ own, earlier, may }) => {
    /* A run of words both hold may be longer than the word it is there for. */
    const pair = overlapSpans(own, earlier);
    for (const text of exact(own, pair.a)) expect(may.own.some(word => text.includes(word)), text).toBe(true);
    for (const text of exact(earlier, pair.b)) expect(may.earlier.some(word => text.includes(word)), text).toBe(true);
    expect(Boolean(pair.a.length)).toBe(Boolean(pair.b.length));
  });
  it.each<[string, string]>([
    ['눈을 감고 파도 소리를 들었다.', '눈을 치우던 아저씨가 손을 흔들었다.'],
    ['그림을 그리다가 지우개를 다 썼다.', '그리운 사람에게 편지를 썼다.'],
    ['그 배우는 대사를 잊고도 웃었다.', '한글을 배우는 할머니가 이름을 썼다.'],
    ['나무는 가지를 다 잃고도 서 있었다.', '가지고 있던 화분을 이웃에게 줬다.'],
    ['비가 와서 경기가 취소됐다.', '경기도 끝까지 버스를 타고 갔다.'],
    ['He planned a trip and never left.', 'The plane was late and nobody minded.'],
    ['I hoped he would wave.', 'The bunny was hopping past.'],
    ['The staring contest ended in giggles.', 'Stars over the parking lot.'],
    ['The sign says do not touch.', 'He signed the wall in pencil.'],
  ])('looks alike and is not: %s / %s', (own, earlier) => {
    expect(overlapSpans(own, earlier)).toEqual({ a: [], b: [] });
  });
  it('a counted thing is lit with its number, never the counter alone (2026-12-30)', () => {
    const a = '네 명이면 저녁 하나를 다 채운다', b = '우리 동네에도 네 명이면 된다고 했다', shared = overlapSpans(a, b);
    expect(exact(a, shared.a)[0]).toMatch(/^네 명이면/u);
    expect(exact(b, shared.b)).toEqual(['네 명이면']);
    const walk = overlapSpans('산책을 한 바닷가', '바닷가에서 자랐다');
    expect(walk.a.map(one => one.text)).toEqual(['바닷가']);
  });
});
