/** WHAT THEY JUST SAID NO TO, TAKEN OFF THE READING THIS PAGE HOLDS.
 * WHAT THIS MOCKS, AND WHY (gate G6): nothing. Two pure rules, on invented lines. */
import { expect, it } from 'vitest';
import type { Entry } from '../src/lib/data';
import { homeLines } from '../src/lib/home-lines';
import { withoutRefused } from '../src/lib/just-refused';
import { isTheSameSentence } from '../src/lib/same-thought';

const NO = '문제를 고를 때마다 작은 연습실을 먼저 찾고 있다.', LINE = '문제를 고를 때마다 작은 연습실을 먼저 찾고 있어요.', ASK = '작은 연습실 대신 복도는 어때요?', OTHER = '저녁은 셋이 먹을 때 제일 길어요.';
const line = (id: string, body: string, more: Partial<Entry> = {}) => ({ id, body, sortOrder: Number(id), pinned: false, locked: false, dismissed: false, citedSignals: [], groundSaves: [], asks: [], ...more }) as unknown as Entry;
const said = (rows: Entry[]) => { const { first, behind } = homeLines(withoutRefused(rows, [NO])); return [first?.from === 'nothing' ? null : first?.body ?? null, ...behind.map(row => row.body)]; };

it('a pattern written for a card and a line said to them are one sentence, and its denial is not', () => {
  expect(isTheSameSentence(LINE, [NO])).toBe(true);
  expect(isTheSameSentence('문제를 고를 때마다 작은 연습실을 먼저 찾지 않고 있어요.', [NO])).toBe(false);
  expect(isTheSameSentence(OTHER, [NO])).toBe(false);
});
it('is said neither as a line, nor in the place of one that asks', () => {
  expect(said([line('0', LINE), line('1', OTHER)])).toEqual([OTHER]);
  expect(said([line('0', ASK, { states: { signalId: 'no', text: LINE } })])).toEqual([null, ASK]);
  const cited = [{ id: 'no', statement: LINE, answered: false, locked: false, contested: false }];
  expect(said([line('0', ASK, { citedSignals: cited as Entry['citedSignals'] })]), 'an older server').toEqual([null, ASK]);
});
it('what they pinned, rewrote or put right stays', () => {
  for (const more of [{ pinned: true }, { locked: true }, { old: OTHER }]) expect(said([line('0', LINE, more)])).toEqual([LINE]);
  const rows = [line('0', ASK, { states: { signalId: 'no', text: 'With people I know.', old: LINE } })];
  expect(withoutRefused(rows, [NO])).toEqual(rows);
  expect(withoutRefused(rows, [])).toBe(rows);
});
it('nor from what else could be said first, which is not lost with the line that carried it', () => {
  const also = [{ entryId: 'e1', text: LINE }, { entryId: 'e2', text: OTHER }];
  const yesterday = (rows: Entry[]) => homeLines(withoutRefused(rows, [NO]), body => body === ASK ? null : '2026-06-01').first?.body;
  expect(yesterday([line('0', ASK, { states: { signalId: 'no', text: LINE }, also })])).toBe(OTHER);
  expect(yesterday([line('0', LINE, { also }), line('1', ASK)]), 'it went with the refused line').toBe(OTHER);
  /* their own words over it stay */
  expect(yesterday([line('0', ASK, { also: [{ entryId: 'e1', text: LINE, old: OTHER }] })])).toBe(LINE);
});
