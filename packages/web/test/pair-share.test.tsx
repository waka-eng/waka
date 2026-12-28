// @vitest-environment jsdom
/** ASK A FRIEND (2026-12-28; `components/PairShare`, `lib/pair-card`).
 *
 * The picture of two of the person's saves, handed to whoever they choose.
 * Held here: what may be on it and what never is, that nothing leaves before
 * their own press and then only the picture, and what is there when a photo
 * is slow, refused, or was only ever described by a machine.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): `lib/pair-card`'s `renderPairCard`
 * (jsdom draws no canvas; what it is given is what is held, and its fit is
 * exercised for real with a plain measure), `lib/card-photo` (a photo's
 * bytes), `fetch` (nothing here may call it: that is the assertion), and
 * `navigator.share` with `URL`'s object urls (the device). The
 * sheet, its copy and the shared sending hook are real. All words are invented.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { PairShare } from '../src/components/PairShare';
import type { CloseSave } from '../src/lib/api';
import { cardPhoto } from '../src/lib/card-photo';
import en from '../src/lib/i18n/messages/en-US.json';
import ko from '../src/lib/i18n/messages/ko-KR.json';
import { fitPair, renderPairCard } from '../src/lib/pair-card';

vi.mock('../src/lib/card-photo', () => ({ cardPhoto: vi.fn() }));
vi.mock('../src/lib/pair-card', async original => ({ ...await original<typeof import('../src/lib/pair-card')>(), renderPairCard: vi.fn() }));

const save = (words: string, more: Partial<CloseSave> = {}): CloseSave => ({ id: words || 'photo', words, photoId: null, savedAt: '2026-12-01T00:00:00Z', ...more });
const KILN = save('The potter sits alone by the kiln.'), OVEN = save('The baker lights the oven alone.');
const share = vi.fn(async () => undefined), net = vi.fn();
const had = { share: Object.getOwnPropertyDescriptor(navigator, 'share'), canShare: Object.getOwnPropertyDescriptor(navigator, 'canShare') };
let host: HTMLDivElement, root: Root, close: ReturnType<typeof vi.fn<() => void>>;

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  vi.useFakeTimers();
  vi.mocked(renderPairCard).mockReset().mockResolvedValue(new Blob(['card'], { type: 'image/png' }));
  vi.mocked(cardPhoto).mockReset();
  share.mockClear(); net.mockClear(); close = vi.fn<() => void>();
  vi.stubGlobal('fetch', net);
  Object.assign(URL, { createObjectURL: vi.fn(() => 'blob:card'), revokeObjectURL: vi.fn() });
  Object.defineProperty(navigator, 'share', { configurable: true, value: share });
  Object.defineProperty(navigator, 'canShare', { configurable: true, value: () => true });
  host = document.body.appendChild(document.createElement('div')); root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount()); host.remove(); vi.unstubAllGlobals(); vi.useRealTimers();
  for (const name of ['share', 'canShare'] as const) { if (had[name]) Object.defineProperty(navigator, name, had[name]!); else Reflect.deleteProperty(navigator, name); }
});
const show = async (saves: [CloseSave, CloseSave], locale: 'en-US' | 'ko-KR' = 'en-US') => { await act(async () => root.render(<PairShare saves={saves} locale={locale} onClose={close} />)); await act(async () => { await vi.advanceTimersByTimeAsync(50); }); };
const button = (name: string) => [...host.querySelectorAll<HTMLButtonElement>('button')].find(one => one.textContent === name || one.getAttribute('aria-label') === name)!;
const drawn = () => vi.mocked(renderPairCard).mock.lastCall![0];

it('puts the two and a question on the picture, and nothing else of theirs', async () => {
  await show([save(KILN.words, { savedAt: '2020-02-02T00:00:00Z' }), OVEN]);
  expect(drawn()).toEqual({ sides: [{ words: KILN.words }, { words: OVEN.words }], asks: en.pairCardAsks });
  expect(host.querySelector('img')!.alt).toBe([KILN.words, OVEN.words, en.pairCardAsks].join('\n'));
});

it('sends only on their press, only the picture, and tells nobody', async () => {
  await show([KILN, OVEN]);
  expect(share).not.toHaveBeenCalled();
  await act(async () => { button(en.worldShareSheet).click(); });
  const sent = share.mock.calls[0] as unknown as [{ files: File[] }];
  expect(Object.keys(sent[0])).toEqual(['files']);
  expect(sent[0].files.map(file => file.name)).toEqual(['waka-two-of-mine.png']);
  expect(net, 'the server was told that they asked a friend').not.toHaveBeenCalled();
});

it('asks in the language of what was saved, whatever the menus are in', async () => {
  await show([save('밤에 혼자 가마 앞'), OVEN], 'en-US');
  expect(drawn().asks).toBe(ko.pairCardAsks);
  expect(host.querySelector('[role="dialog"]')!.getAttribute('aria-label')).toBe(en.pairAskFriend);
});

it('holds the card\'s place while a photo comes, and shows the photo as its card on home does', async () => {
  let come: (photo: ImageBitmap) => void = () => undefined;
  vi.mocked(cardPhoto).mockReturnValue(new Promise(resolve => { come = resolve; }));
  await show([save('', { photoId: 'p1' }), OVEN]);
  expect(host.querySelector('.jar-share-card [role="status"]')!.textContent).toBe(en.worldShareRendering);
  expect(button(en.worldShareSheet).disabled).toBe(true);
  const photo = { width: 4, height: 3, close: vi.fn() } as unknown as ImageBitmap;
  await act(async () => { come(photo); await vi.advanceTimersByTimeAsync(10); });
  expect(drawn().sides[0]!.photo).toBe(photo);
  expect(photo.close).toHaveBeenCalled();
  expect(button(en.worldShareSheet).disabled).toBe(false);
});

it('stands on the person\'s own words when a photo cannot be read', async () => {
  vi.mocked(cardPhoto).mockRejectedValue(new Error('refused'));
  await show([save(KILN.words, { photoId: 'p1', wordsAre: 'own' }), OVEN]);
  expect(drawn().sides[0]).toEqual({ words: KILN.words });
});

it('never says a machine\'s description of a photo as theirs: it says it could not, and tries again', async () => {
  vi.mocked(cardPhoto).mockRejectedValueOnce(new Error('refused')).mockResolvedValue({ width: 4, height: 3 } as ImageBitmap);
  await show([save('A photo of a kiln at night.', { photoId: 'p1', wordsAre: 'scene' }), OVEN]);
  expect(renderPairCard).not.toHaveBeenCalled();
  expect(host.querySelector('[role="alert"]')!.textContent).toContain(en.worldShareRenderFailed);
  await act(async () => { button(en.worldRetry).click(); await vi.advanceTimersByTimeAsync(10); });
  expect(drawn().sides[0]!.words).toBe('');
  expect(host.querySelector('img')!.alt).not.toContain('A photo of a kiln');
});

it('gives up on a photo that never answers', async () => {
  vi.mocked(cardPhoto).mockImplementation((_, signal) => new Promise((_resolve, reject) => { signal.addEventListener('abort', () => reject(new Error('stopped'))); }));
  await show([save('', { photoId: 'p1' }), OVEN]);
  await act(async () => { await vi.advanceTimersByTimeAsync(15_100); });
  expect(host.querySelector('[role="alert"]')).not.toBeNull();
});

const measure = (text: string, size: number) => Array.from(text).length * size;
it('sets both at one size, whole where they fit', () => {
  const { size, lines } = fitPair(['kiln at night', 'the oven at three'], 400, 354, measure);
  /* the words are plain on the night, with no boxes to fit (2026-12-28), so they start larger: it was 42 */
  expect(size).toBe(50);
  expect(lines.map(rows => rows.join(' '))).toEqual(['kiln at night', 'the oven at three']);
});
it('ends one that is too long between two words, and says that it goes on', () => {
  const long = 'one more stop on the way home '.repeat(20).trim();
  const { size, lines } = fitPair([long, 'kiln'], 400, 354, measure);
  expect(size).toBe(32);
  expect(lines[0]!.length * size * 1.5).toBeLessThanOrEqual(354);
  const last = lines[0]!.at(-1)!;
  expect(last.endsWith('…')).toBe(true);
  expect(measure(last, size)).toBeLessThanOrEqual(400);
  expect(long.split(' ')).toContain(last.slice(0, -1).split(' ').at(-1));
  expect(lines[1]).toEqual(['kiln']);
});
