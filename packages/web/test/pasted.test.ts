// @vitest-environment jsdom
/**
 * WORDS COPIED WITH A PICTURE OF THEM ARE WORDS (2026-12-29).
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): nothing is replaced. jsdom has no
 * clipboard, so each case hands over a plain object of the shape a paste
 * carries, filled with what that program really puts there.
 */
import { expect, it } from 'vitest';
import { pastedFiles } from '../src/lib/pasted';

const picture = (name = 'image.png') => new File([new Uint8Array([137, 80, 78, 71])], name, { type: 'image/png' });
const copied = (kinds: Record<string, string>, files: File[] = [picture()]) => ({ files, types: [...Object.keys(kinds), ...(files.length ? ['Files'] : [])], getData: (kind: string) => kinds[kind] ?? '' }) as unknown as DataTransfer;

it.each([
  ['Excel: cells', { 'text/plain': '이름\t점수\r\n민지\t92\r\n', 'text/html': '<html xmlns:x="urn:schemas-microsoft-com:office:excel"><style>td{mso-number-format:General}</style><body><table><tr><td>이름</td><td>점수</td></tr></table></body></html>', 'text/rtf': '{\\rtf1}' }],
  ['one cell holding a number', { 'text/plain': '92', 'text/html': '<table><tr><td>92</td></tr></table>' }],
  ['PowerPoint: words in a slide', { 'text/plain': 'What would you ask first?', 'text/html': '<html xmlns:v="urn:schemas-microsoft-com:vml"><body><p>What would you ask first?</p></body></html>' }],
  ['Word: a paragraph with a drawing in it', { 'text/plain': 'Read this twice.', 'text/html': '<body><p>Read this twice.<img src="file:///C:/msohtmlclip1/01/clip_image001.png"></p></body>' }],
  ['words with an address among them', { 'text/plain': 'Look at this\nhttps://example.com/a' }],
])('words: %s', (_from, kinds) => { expect(pastedFiles(copied(kinds))).toEqual([]); });

it.each([
  ['a screenshot', {}],
  ['a web page, Chrome', { 'text/html': '<meta charset="utf-8"><img src="https://example.com/a.png" alt="A bakery at night"/>' }],
  ['a web page, Firefox, its alternative text beside it', { 'text/plain': 'A bakery at night', 'text/html': '<img src="https://example.com/a.png" alt="A bakery at night">' }],
  ['a web page, Safari, its address beside it', { 'text/plain': 'https://example.com/a.png', 'text/uri-list': 'https://example.com/a.png' }],
  ['a picture that was a link', { 'text/plain': 'https://example.com/story', 'text/html': '<a href="https://example.com/story"><img src="a.png"></a>' }],
])('a picture: %s', (_from, kinds) => { expect(pastedFiles(copied(kinds)).map((file) => file.name)).toEqual(['image.png']); });

it('files copied in a folder come as files, though their names come as words', () => {
  const files = [picture('board.png'), new File(['%PDF-1.7'], 'week 2.pdf', { type: 'application/pdf' })];
  expect(pastedFiles(copied({ 'text/plain': 'board.png\rweek 2.pdf'.replace('\r', '\n') }, files))).toEqual(files);
});
it('nothing to take, or nothing that can be read, is no failure', () => {
  expect(pastedFiles(null)).toEqual([]); expect(pastedFiles(copied({ 'text/plain': 'words' }, []))).toEqual([]);
  const mute = { files: [picture()], getData: () => { throw new Error('denied'); } } as unknown as DataTransfer;
  expect(pastedFiles(mute)).toHaveLength(1);
});
