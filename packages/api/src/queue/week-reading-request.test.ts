/**
 * THE WEEK'S READING REQUEST (plan F2; audit 2026-12-23 finding 4): the
 * writer is given the whole week, up to 24 saves (a hunch reads 10), in the
 * student's language, with its own instruction; its answer passes the same
 * gates as a hunch (a join must be pointed at in each save's own words).
 * It is told which talk each save came from, offers several lines, and code
 * keeps the one that reaches the most places; a line that holds one save,
 * one talk's title, or something no save says is not kept.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): nothing. Pure functions over a
 * built input; no model is called. Words mix Korean and English.
 */
import { expect, it } from 'vitest';

import { buildHunchRequest, buildWeekReadingRequest, MAX_WEEK_READING_SAVES, parseHunch, parseWeekReading, WEEK_READING_SYSTEM_INSTRUCTION } from './gemini.js';
import { aboutThePerson } from '../lib/sensitive-inference.js';
import { leavingTender } from '../lib/tender-words.js';
import { acrossTalks } from '../lib/save-talks.js';
import type { HunchInput } from '../lib/model-provider.js';

const input: HunchInput = {
  preferredLocale: 'ko-KR',
  saves: Array.from({ length: 30 }, (_, i) => ({ id: `s-${i}`, text: '', prompt: null,
    material: `saved 2027-01-25 · note\ntheir words: ${i % 2 ? '당도계 숫자를 모으고 싶다' : 'yield forecast for small farms'} ${i}` })),
  declined: [], kin: [],
};
const text = (request: ReturnType<typeof buildHunchRequest>) => request.contents[0]!.parts.map((p) => ('text' in p ? p.text : '')).join('');

it('reads the whole week, up to 24 saves, with its own instruction, in the student\'s language', () => {
  const request = buildWeekReadingRequest(input);
  const body = text(request);
  expect(MAX_WEEK_READING_SAVES).toBe(24);
  for (let i = 0; i < 24; i += 1) expect(body).toContain(`save s-${i}`);
  expect(body).not.toContain('save s-24');
  expect(body).toContain('Korean (ko-KR)');
  expect(request.systemInstruction?.parts[0]).toEqual({ text: aboutThePerson(leavingTender(WEEK_READING_SYSTEM_INSTRUCTION)) }); // its own instruction, then the shared sensitive-trait rule (2026-12-27)
  /* a hunch over the same saves reads ten */
  expect(text(buildHunchRequest(input))).not.toContain('save s-10');
});

it('its answer passes the hunch gates: a join it cannot point at is refused', () => {
  expect(() => parseHunch({ hunch: '이번 주 내내 당도계 숫자와 수확량 예측으로 돌아왔어요', inspirationIds: ['s-1', 's-2'],
    links: [{ inspirationId: 's-1', words: '당도계 숫자를 모으고' }] }, input)).toThrow();
  expect(parseHunch({ hunch: '이번 주 내내 당도계 숫자와 수확량 예측으로 돌아왔어요', inspirationIds: ['s-1', 's-2'],
    links: [{ inspirationId: 's-1', words: '당도계 숫자를 모으고' }, { inspirationId: 's-2', words: 'yield forecast for small farms' }] }, input).inspirationIds)
    .toEqual(['s-1', 's-2']);
});

/* A week with a thread: undoing, at three talks and on the bus home. */
const week: HunchInput = {
  preferredLocale: 'en-US', declined: [],
  saves: [
    ['bus', null, 'mum stacking the shop chairs after closing, nobody asked her to'],
    ['small', 'How small teams win', 'they deleted the weekly meeting and wrote one page'],
    ['small2', 'How small teams win', 'a small team decides faster because fewer people must agree'],
    ['small3', 'How small teams win', 'small teams decide quickly, fewer people to ask'],
    ['taste', 'Taste is a decision', 'a wall with the list of things they decided not to build'],
  ].map(([id, talk, words]) => ({ id: id!, talk, text: words!, prompt: null, material: `saved 2027-01-25 · note\ntheir words: ${words}` })),
};
const line = (hunch: string, ...links: Array<[string, string]>) => ({ hunch, inspirationIds: links.map(([id]) => id), links: links.map(([inspirationId, words]) => ({ inspirationId, words })) });
const oneTalk = line('Small teams that decide faster keep stopping you, with fewer people to ask.', ['small2', 'fewer people must agree'], ['small3', 'fewer people to ask']);
const threePlaces = line('You keep stopping at what someone took away or put back when nobody asked: a meeting, a list, the shop chairs.',
  ['bus', 'nobody asked her to'], ['small', 'deleted the weekly meeting'], ['taste', 'decided not to build']);
const twoPlaces = line('Both times you saved one page or one wall that replaced a lot of talking.', ['small', 'wrote one page'], ['taste', 'a wall with the list']);

it('is told where each save was made, what was already said, and what they made of it', () => {
  const body = text(buildWeekReadingRequest({ ...week, earlier: [{ body: 'You like small teams.', answer: 'knew' }, { body: 'You want to found a company.', answer: 'not_true' }] }));
  expect(body).toContain('saved in: their own time\nsaved 2027-01-25');
  expect(body).toContain('saved in: Taste is a decision');
  expect(body).toContain('earlier line 1 (true, and they already knew it)');
  expect(body).toContain('earlier line 2 (they called it not true)');
  expect(text(buildWeekReadingRequest(week))).not.toContain('Already said to them');
});

it('of several lines it keeps the one that reaches the most places, wherever the writer put it', () => {
  for (const lines of [[oneTalk, twoPlaces, threePlaces], [threePlaces, oneTalk], [twoPlaces, threePlaces]]) {
    expect(parseWeekReading({ lines }, week)).toEqual({ hunch: threePlaces.hunch, inspirationIds: ['bus', 'small', 'taste'] });
  }
  expect(parseWeekReading({ lines: [oneTalk, twoPlaces] }, week).hunch).toBe(twoPlaces.hunch);
  /* one bad line does not cost the student a good one */
  expect(parseWeekReading({ lines: [{ hunch: 'x' }, line('Are you someone who stacks chairs?', ['bus', 'shop chairs']), oneTalk] }, week).hunch).toBe(oneTalk.hunch);
});

it('keeps none that rest on one save, echo a talk\'s title, invent, or were already said', () => {
  const none = (lines: unknown[], input = week) => expect(() => parseWeekReading({ lines }, input)).toThrow();
  none([line('Your mum stacking the shop chairs after closing stayed with you.', ['bus', 'stacking the shop chairs'])]);
  none([{ ...threePlaces, hunch: 'You keep stopping at what Marcus took away: a meeting, a list, the shop chairs.' }]);
  none([threePlaces], { ...week, earlier: [{ body: threePlaces.hunch, answer: 'not_true' }] });
  const titled = { ...week, saves: week.saves.map((save) => ({ ...save, talk: save.id === 'small2' || save.id === 'small3' ? 'Fewer people must agree, fewer people to ask' : save.talk })) };
  none([oneTalk], titled);
  none([]);
});

it('a week too long to read whole is read from every talk, not from its last day', () => {
  const saves = Array.from({ length: 60 }, (_, at) => ({ id: at, talk: at < 50 ? 'last day' : at < 58 ? 'second day' : at < 59 ? null : 'first day' }));
  const read = acrossTalks(saves, 24);
  expect(read).toHaveLength(24);
  expect(read.filter((save) => save.talk === 'second day')).toHaveLength(8);
  expect(read.slice(-2).map((save) => save.id)).toEqual([58, 59]);
  expect(read[0]!.id).toBe(0);
  expect(acrossTalks(saves.slice(0, 5), 24)).toEqual(saves.slice(0, 5));
});
