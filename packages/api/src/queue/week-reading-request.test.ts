/**
 * THE WEEK'S READING REQUEST (plan F2; audit 2026-12-23 finding 4): the
 * writer is given the whole week, up to 24 saves (a hunch reads 10), in the
 * student's language, with its own instruction; its answer passes the same
 * gates as a hunch (a join must be pointed at in each save's own words).
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): nothing. Pure functions over a
 * built input; no model is called. Words mix Korean and English.
 */
import { expect, it } from 'vitest';

import { buildHunchRequest, buildWeekReadingRequest, MAX_WEEK_READING_SAVES, parseHunch, WEEK_READING_SYSTEM_INSTRUCTION } from './gemini.js';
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
  expect(request.systemInstruction?.parts[0]).toEqual({ text: WEEK_READING_SYSTEM_INSTRUCTION });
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
