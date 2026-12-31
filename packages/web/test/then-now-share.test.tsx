// @vitest-environment jsdom
/** ME THEN, ME NOW (2026-12-31; `components/ThenNowShare`).
 *
 * WAKA's words about them, on a picture they may show somebody. Held here: that they choose the two,
 * that either line can be changed or taken out before anything leaves, that a day or a thing of theirs is
 * on it only by their press, and that nothing is told to the server.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): `lib/then-now-card`'s `renderThenNow` (jsdom draws no canvas; what it is
 * given is what is held, and where things stand is held in `then-now-card.test`), `lib/card-photo` (a photo's
 * bytes), `components/SavedPhoto` (its small picture is a read), `fetch` (nothing here may call it), and
 * `navigator.share` with `URL`'s object urls (the device). The sheet, its fields and its copy are real. All words are invented.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { ThenNowShare } from '../src/components/ThenNowShare';
import type { ApiPastThought } from '../src/lib/api/top-of-mind';
import { cardPhoto } from '../src/lib/card-photo';
import en from '../src/lib/i18n/messages/en-US.json';
import ko from '../src/lib/i18n/messages/ko-KR.json';
import type { Past } from '../src/lib/past-thoughts';
import { ArtifactLayoutError } from '../src/lib/principle-artifact';
import { blankFields, renderThenNow } from '../src/lib/then-now-card';

vi.mock('../src/lib/card-photo', () => ({ cardPhoto: vi.fn() }));
vi.mock('../src/components/SavedPhoto', async original => ({ ...await original<typeof import('../src/components/SavedPhoto')>(), SavedPhoto: () => <img alt="" /> }));
vi.mock('../src/lib/then-now-card', async original => ({ ...await original<typeof import('../src/lib/then-now-card')>(), renderThenNow: vi.fn() }));

/** As home draws them (`Home`'s `pageSaves`). */
const asCards = (saves: ApiPastThought['groundSaves'] | undefined) => (saves ?? []).map(each => ({ id: each.inspirationId, words: each.preview, photoId: each.attachments[0]?.id ?? null, savedAt: each.savedAt }));
const save = (id: string, preview: string, photo = false) => ({ inspirationId: id, preview, quote: null, attachments: photo ? [{ id: `p-${id}`, type: 'image', label: 'p.jpg', unnamed: true }] : [], savedAt: '2026-11-01T00:00:00Z' }) as never;
const one = (id: string, text: string, more: Partial<ApiPastThought> = {}): ApiPastThought => ({ id, text, at: '2026-10-04T03:00:00Z', live: false, follows: true, mayShare: true, movedBy: [], groundSaves: [save('hard', 'The week I would not speak of.')], ...more });
const A = one('a', 'You want a shop with names.', { follows: false }), B = one('b', 'You like a slow day.', { at: '2026-10-12T03:00:00Z', movedBy: [save('sea', '', true)] }), C = one('c', 'You need to walk alone.', { at: '2026-11-02T03:00:00Z' }), D = one('d', 'A closed door kept it open.', { at: '2026-12-03T03:00:00Z', movedBy: [save('mom', 'Mom closed on Tuesdays.')] });
const share = vi.fn(async () => undefined), net = vi.fn(), older = vi.fn(), check = vi.fn();
const had = { share: Object.getOwnPropertyDescriptor(navigator, 'share'), canShare: Object.getOwnPropertyDescriptor(navigator, 'canShare') };
let host: HTMLDivElement, root: Root, close: ReturnType<typeof vi.fn<() => void>>;

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  vi.useFakeTimers({ now: Date.parse('2026-12-31T03:00:00Z') });
  vi.mocked(renderThenNow).mockReset().mockImplementation(async ({ format, then, now }) => ({ blob: new Blob([JSON.stringify([then, now])], { type: 'image/png' }), width: 1080, height: 1080, fields: blankFields(format, Boolean(then), Boolean(now)) }));
  vi.mocked(cardPhoto).mockReset();
  share.mockClear(); net.mockClear(); check.mockClear(); older.mockClear(); close = vi.fn<() => void>();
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
const wait = (ms = 300) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
const show = async (of = 'd', past: Partial<Past> = {}, locale: 'en-US' | 'ko-KR' = 'en-US', standing: string | null = D.text) => {
  await act(async () => root.render(<ThenNowShare past={{ thoughts: [D, C, B, A], state: 'read', more: false, older, said: { current: null }, again: () => undefined, check, ...past }} of={of} now={standing} cards={asCards} locale={locale} onClose={close} />)); await wait(); };
const button = (name: string) => [...host.querySelectorAll<HTMLButtonElement>('button')].find(each => each.textContent === name || each.getAttribute('aria-label') === name);
const press = async (name: string) => { await act(async () => { button(name)!.click(); }); await wait(); };
const drawn = () => vi.mocked(renderThenNow).mock.lastCall![0];
const lines = () => [drawn().then?.text ?? null, drawn().now?.text ?? null];
const type = async (at: number, words: string) => { const field = host.querySelectorAll('textarea')[at]!;
  await act(async () => { Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(field, words); field.dispatchEvent(new Event('input', { bubbles: true })); }); await wait(); };

it('starts with the first and the one they stand on, with no day, no save and nothing counted', async () => {
  await show();
  expect(drawn()).toEqual({ format: 'portrait', then: { label: en.thenNowThen, text: A.text }, now: { label: en.thenNowNow, text: D.text }, save: null });
  expect(host.querySelector('img')!.alt).toBe([en.thenNowThen, A.text, en.thenNowNow, D.text].join('\n'));
  expect(host.textContent).not.toMatch(/\d/);
});
it('has the other one changed by them, among those before the one they stand on', async () => {
  await show();
  await press(en.thenNowEarlier); expect(lines(), 'there is none before the first').toEqual([A.text, D.text]);
  await press(en.thenNowLater); expect(lines()).toEqual([B.text, D.text]);
  await press(en.thenNowLater); await press(en.thenNowLater); expect(lines(), 'it is never the same one twice').toEqual([C.text, D.text]);
  await press(en.thenNowEarlier); expect(lines()).toEqual([B.text, D.text]);
});
it('has nothing to press beside the older line where there is only one before it, and says so at the two ends', async () => {
  await show();
  expect([button(en.thenNowEarlier)!, button(en.thenNowLater)!].map(each => each.getAttribute('aria-disabled'))).toEqual(['true', null]);
  await press(en.thenNowLater); await press(en.thenNowLater);
  expect([button(en.thenNowEarlier)!, button(en.thenNowLater)!].map(each => each.getAttribute('aria-disabled'))).toEqual([null, 'true']);
  expect(host.querySelector('.waka-then-now [role="status"]')!.textContent, 'the other line is not heard').toBe(C.text);
  await show('b'); expect(button(en.thenNowEarlier)).toBeUndefined();
});
it('says "now" only of what WAKA says now', async () => {
  await show('c');
  expect(drawn().now).toEqual({ label: en.thenNowAfter, text: C.text });
});
it('has one line changed, and has it back as it was', async () => {
  await show();
  await type(1, 'I closed on Tuesdays.'); expect(lines()).toEqual([A.text, 'I closed on Tuesdays.']);
  await type(0, 'I wanted names.');
  const back = () => [...host.querySelectorAll<HTMLButtonElement>('[data-mark="undo"]')];
  expect(back().map(each => each.textContent)).toEqual([en.thenNowOriginal, en.thenNowOriginal]);
  await act(async () => { back()[1]!.click(); }); await wait(); expect(lines(), 'the other one went back too').toEqual(['I wanted names.', D.text]);
  await press(en.thenNowOriginal); expect(lines()).toEqual([A.text, D.text]); expect(back()).toHaveLength(0);
});
it('has either line taken out by one press, never both, and put back', async () => {
  await show();
  await press(en.thenNowLeaveOut.replace('{words}', A.text)); expect(lines()).toEqual([null, D.text]);
  expect(button(en.thenNowLeaveOut.replace('{words}', D.text)), 'both could be taken out').toBeUndefined();
  expect(document.activeElement, 'a keyboard was left nowhere').toBe(button(en.thenNowPutBack));
  await press(en.thenNowPutBack); expect(lines()).toEqual([A.text, D.text]); expect(button(en.thenNowPutBack)).toBeUndefined();
  await press(en.thenNowLeaveOut.replace('{words}', D.text)); expect(lines()).toEqual([A.text, null]);
});
it('says the days only after a press, and not after another', async () => {
  await show();
  await press(en.thenNowDates); expect([drawn().then!.label, drawn().now!.label]).toEqual([`${en.thenNowThen} · Oct 4`, `${en.thenNowNow} · Dec 3`]);
  await press(en.thenNowDates); expect(drawn().then!.label).toBe(en.thenNowThen);
});
it('offers only what the page shows between two thoughts, and puts one on it only by a press', async () => {
  await show();
  await press(en.thenNowAdd);
  expect(host.textContent, 'what a thought stands on is not offered').not.toContain('The week I would not speak of.');
  expect(drawn().save).toBeNull();
  await press('Mom closed on Tuesdays.'); expect(drawn().save).toEqual({ words: 'Mom closed on Tuesdays.', photo: null });
  expect(button(en.thenNowAdd)!.getAttribute('aria-pressed')).toBe('true'); expect(host.querySelector('.waka-then-saves'), 'the list stands over the picture it changed').toBeNull();
  await press(en.thenNowAdd); await press('Mom closed on Tuesdays.'); expect(drawn().save).toBeNull();
});
it('takes theirs off with the line it came before, and has no word for it where there is none', async () => {
  await show();
  await press(en.thenNowAdd); await press('Mom closed on Tuesdays.');
  await press(en.thenNowLeaveOut.replace('{words}', D.text)); expect(drawn().save).toBeNull();
  await show('c'); expect(button(en.thenNowAdd)).toBeUndefined();
});
it('waits for a photo, and says so and goes on without it where it cannot be read', async () => {
  vi.mocked(cardPhoto).mockRejectedValue(new Error('refused'));
  await show('b', {}, 'en-US', D.text);
  await press(en.thenNowAdd); await act(async () => { host.querySelector<HTMLButtonElement>('.waka-then-saves button')!.click(); }); await wait();
  expect(host.textContent).toContain(en.worldSharePhotoLeftOut); expect(drawn().save).toBeNull();
  expect(button(en.worldShareSheet)!.disabled).toBe(false);
});
it('a photo is on it only by their press, never one of a thought that may not be shown, and goes at once when that changes', async () => {
  const image = { width: 4, height: 3, close: vi.fn() }; vi.mocked(cardPhoto).mockResolvedValue(image as never);
  const pick = async () => { await press(en.thenNowAdd); await act(async () => { host.querySelector<HTMLButtonElement>('.waka-then-saves button[data-photo]')!.click(); }); await wait(); };
  await show('b'); expect(drawn().save, 'it was on before any press').toBeNull(); expect(cardPhoto).not.toHaveBeenCalled();
  await pick(); expect(drawn().save).toEqual({ words: '', photo: image });
  /* Its save is gone from the thought. */
  await act(async () => root.render(<ThenNowShare past={{ thoughts: [D, C, { ...B, movedBy: [] }, A], state: 'read', more: false, older, said: { current: null }, again: () => undefined, check }} of="b" now={D.text} cards={asCards} locale="en-US" onClose={close} />));
  expect(button(en.worldShareSheet)!.disabled, 'the picture with it could still leave').toBe(true); await wait();
  expect(drawn().save).toBeNull(); expect(image.close).toHaveBeenCalled(); expect(button(en.worldShareSheet)!.disabled).toBe(false);
  /* The thought it came before may not be shown any more: on "me then" it goes with it, on the other the maker does. */
  await show('d'); await press(en.thenNowLater); await pick(); expect(drawn().save?.photo).toBe(image);
  await show('d', { thoughts: [D, C, { ...B, mayShare: undefined }, A] }); expect(lines()).toEqual([A.text, D.text]); expect(drawn().save).toBeNull(); expect(host.querySelector('[data-photo]')).toBeNull();
  await show('b', { thoughts: [D, C, { ...B, mayShare: undefined }, A] }); expect(close).toHaveBeenCalled();
});
it('sends only on their press, only the picture they see, and tells nobody', async () => {
  await show();
  await type(0, 'I wanted names.');
  expect(share).not.toHaveBeenCalled();
  await press(en.worldShareSheet);
  const [sent] = share.mock.calls[0] as unknown as [{ files: File[] }];
  expect(Object.keys(sent)).toEqual(['files']); expect(sent.files.map(file => file.name)).toEqual(['waka-then-now.png']);
  expect(sent.files[0]!.size).toBe(new Blob([JSON.stringify([{ label: en.thenNowThen, text: 'I wanted names.' }, { label: en.thenNowNow, text: D.text }])]).size);
  expect(net).not.toHaveBeenCalled();
});
it('cannot send while a change is not on the picture yet', async () => {
  await show();
  const field = host.querySelectorAll('textarea')[1]!;
  await act(async () => { Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(field, 'Other.'); field.dispatchEvent(new Event('input', { bubbles: true })); });
  expect(button(en.worldShareSheet)!.disabled).toBe(true);
  await wait(); expect(button(en.worldShareSheet)!.disabled).toBe(false);
});
it('makes a square too', async () => { await show(); await press(en.worldShareLookSquare); expect(drawn().format).toBe('square'); });
it('says that a line is too long and leaves it there to be made shorter', async () => {
  await show();
  vi.mocked(renderThenNow).mockRejectedValueOnce(new ArtifactLayoutError('too_long'));
  await type(1, 'long '.repeat(300));
  expect(host.querySelector('[role="alert"]')!.textContent).toContain(en.worldShareTooLongCard);
  /* On the picture, under the longer of the two, and not in the row under it: nothing there moves. */
  expect(host.querySelector('.waka-then-frame > [role="alert"]')).not.toBeNull(); expect(host.querySelector('.waka-then-ways > p')).toBeNull();
  expect(button(en.worldShareSheet)!.disabled).toBe(true);
  await type(1, 'Short.'); expect(host.querySelector('[role="alert"]')).toBeNull(); expect(lines()[1]).toBe('Short.');
});
it('reads back to the first before it says which that is, and starts with the earliest it has where that fails', async () => {
  await show('d', { more: true });
  expect(older).toHaveBeenCalled(); expect(renderThenNow).not.toHaveBeenCalled();
  await show('d', { more: true, state: 'failed' }); expect(lines()).toEqual([A.text, D.text]);
});
it('speaks the language of the words on it, and its own controls in the menus\'', async () => {
  const k = one('k', '문 닫는 날이 있어서 오래 해요.', { at: '2026-12-01T03:00:00Z' });
  await show('k', { thoughts: [k, one('j', '이름을 아는 가게가 좋아요.')] }, 'en-US', k.text);
  expect(drawn().then!.label).toBe(ko.thenNowThen); expect(button(en.worldShareLookStory)).toBeDefined();
});
it('closes when the thought is gone', async () => { await show(); await show('gone'); expect(close).toHaveBeenCalled(); });

it('never offers one that stands on something painful or not read yet, and closes on it', async () => {
  await show('d', { thoughts: [D, { ...C, mayShare: undefined }, B, { ...A, mayShare: undefined }] });
  expect(lines()).toEqual([B.text, D.text]); expect(button(en.thenNowLater), 'there is only one').toBeUndefined(); expect(close).not.toHaveBeenCalled();
  await show('d', { thoughts: [{ ...D, mayShare: undefined }, B] }); expect(close).toHaveBeenCalled();
});
it('has only those said before it as "me then", the first of them first, whatever order the list is in', async () => {
  /* The list goes by what came of what: here C came of A, and B, said between the two, stands apart below them. */
  await show('c', { thoughts: [D, C, A, B] }); expect(lines()).toEqual([A.text, C.text]);
  await show('b', { thoughts: [D, C, A, B] }); expect(lines(), 'the first of the list has one before it').toEqual([A.text, B.text]);
  await show('a', { thoughts: [D, C, A, B] }); expect(lines(), 'a later one was "me then"').toEqual([null, A.text]);
});
it('goes with the thought where none is left, and takes out one that is gone', async () => {
  await show(); await press(en.thenNowLater); expect(lines()[0]).toBe(B.text);
  await show('d', { thoughts: [D, C, A] }); expect(lines()).toEqual([A.text, D.text]);
  await show('d', { thoughts: [] }); expect(close, 'the picture of it stood there').toHaveBeenCalled();
});
it('asks again whether both may still be shown: as it opens, while they look, and as they come back', async () => {
  await show(); expect(check).toHaveBeenCalledTimes(1);
  await wait(20_000); expect(check).toHaveBeenCalledTimes(2);
  await act(async () => { document.dispatchEvent(new Event('visibilitychange')); }); expect(check).toHaveBeenCalledTimes(3);
  await act(async () => root.render(<i />)); await wait(60_000); expect(check).toHaveBeenCalledTimes(3);
});
it('a share closed says nothing, one that failed says so, and neither takes what they typed; two presses are one', async () => {
  await show(); await type(1, 'Mine.');
  share.mockRejectedValueOnce(new DOMException('closed', 'AbortError')); await press(en.worldShareSheet);
  expect(host.querySelector('footer [role="status"]')).toBeNull(); expect(lines()[1]).toBe('Mine.');
  share.mockRejectedValueOnce(new Error('no')); await press(en.worldShareSheet);
  expect(host.querySelector('footer [role="status"]')!.textContent).toBe(en.worldShareUnavailable); expect(button(en.worldShareSheet)!.disabled).toBe(false);
  share.mockClear(); let done = (): void => undefined; share.mockImplementationOnce(() => new Promise(end => { done = () => end(undefined); }));
  await act(async () => { button(en.worldShareSheet)!.click(); }); await act(async () => { button(en.worldShareSheet)!.click(); }); expect(share).toHaveBeenCalledTimes(1);
  expect(host.querySelector('textarea')!.disabled, 'it could be changed while it leaves').toBe(true);
  await act(async () => { done(); }); expect(lines()[1]).toBe('Mine.');
});
