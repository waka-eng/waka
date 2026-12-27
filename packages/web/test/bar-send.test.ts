/**
 * ONE BOX, SAVE BY DEFAULT (founder, 2026-12-26: "one box, save by default;
 * a question mark or an open chat sends to chat"). The rule that reads a
 * question off the typed words is one pure function; this holds every case
 * it was written for, in both languages.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): nothing. The function reads a string.
 */
import { describe, expect, it } from 'vitest';
import { barSendFor } from '../src/lib/bar-send';

describe('where words typed in home\'s bar go', () => {
  it.each([
    'What should I read next?',
    '요즘 내가 자꾸 돌아가는 생각이 뭘까?',
    '이건 왜 좋을까？',
    'Two lines.\nSo what do I do with it?',
    '  is this me?  \n',
    'really??',
  ])('sends a question to chat: %j', words => { expect(barSendFor(words)).toBe('chat'); });

  it.each([
    ['a thought', 'Glued the chair myself. It held.'],
    ['nothing', ''],
    ['spaces', '  \n '],
    ['a mark alone', '?'],
    ['marks alone', ' ？? '],
    ['a mark in the middle', 'Why not? Because it held.'],
    ['a quoted question', '"What would this look like if it were easy?"'],
    ['a quoted question, Korean quotes', '“왜 안 돼?”'],
    ['a quote with its author after', 'What is the work? — a teacher'],
    ['a link with a query', 'https://example.test/watch?v=abc'],
    ['a link alone that ends in a mark', 'https://example.test/search?'],
    ['a bare www link that ends in a mark', 'www.example.test/a?'],
    ['a Korean question ending with no mark', '이게 나일까'],
    ['a polite Korean question ending with no mark', '이건 뭔가요'],
    ['an exclamation after the mark', 'really?!'],
  ])('saves %s', (_what, words) => { expect(barSendFor(words)).toBe('save'); });

  it('reads a question that follows a link as a question', () => {
    expect(barSendFor('https://example.test/a what is this about?')).toBe('chat');
  });
});
