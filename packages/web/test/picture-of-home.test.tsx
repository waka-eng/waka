// @vitest-environment jsdom
/**
 * HOME, AS A PICTURE (founder, 2026-12-29: "I want a way to take a screenshot of this
 * view ... exactly the same thing as what I'm like seeing basically here but just remove
 * the bottom thought remove the settings icon and the bottom bar").
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): `lib/home-picture`'s `takeHomePicture` alone, since
 * jsdom has no canvas to draw on and lays nothing out; what it drew is compared with the
 * screen by eye and by pixel in two browsers, not here. `navigator` gets a share sheet and
 * a clipboard (`ClipboardItem` is its image wrapper), `URL` blob handles, `matchMedia` a finger or a mouse, `fetch` a spy that
 * must be sent nothing. For home itself, through `helpers/render-home`: `lib/data` (a reading
 * of three lines), `lib/api` (what a mounted home asks for), `lib/auth-context` (a
 * signed-in owner) and the canvas (`helpers/canvas-stub`). The page, the mark, the mode,
 * the share and the drawing's arithmetic are the shipped ones. For the picture with their
 * words, `decode` and `toBlob` stand in for a browser that can draw.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { act } from 'react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { installCanvasStub, setViewport } from './helpers/canvas-stub';
import { apiMockFrom, dataMockFrom, mountWorld, VIEWER_ID, type MountedWorld } from './helpers/render-home';
import { clipOf, cornersOf, gradientOf, shadowsOf, splitTop, stopsOf } from '../src/lib/css-paint';
import { LEAST_WIDE, pictureArea, pictureScale, takeHomePicture, WHOLE_VIEW } from '../src/lib/home-picture';
import { fetchAttachmentUrl } from '../src/lib/api';
import type { Entry } from '../src/lib/data';

const FACTS = vi.hoisted(() => ({ inspirations: [
  { id: 'row', text: 'The empty row in the calendar is the one I look at.', daysAgo: 1 },
  { id: 'bus', text: 'Let one bus go by on purpose.', daysAgo: 4 },
] as { id: string; text: string; daysAgo: number }[] }));
const LINES = ['You draw the empty row first, then fit the week around it.', 'The best cover came on a Saturday with nothing in it.', 'Were you clearing the waiting away, or looking for something worth it?'];
const STATE = vi.hoisted(() => ({ entries: [] as unknown[], away: false, hard: false }));
vi.mock('../src/lib/home-picture', async original => ({ ...await original<typeof import('../src/lib/home-picture')>(), takeHomePicture: vi.fn() }));
vi.mock('../src/lib/data', async original => { const read = async () => ({ id: 'reading', version: 1, reason: 'initial', createdMs: Date.now(), lineReports: true, entries: STATE.entries });
  return { ...await original<typeof import('../src/lib/data')>(), ...dataMockFrom(FACTS), loadTopOfMind: read, loadTopOfMindVersion: read }; });
vi.mock('../src/lib/api', async original => ({ ...await original<typeof import('../src/lib/api')>(), ...apiMockFrom(FACTS), fetchAttachmentUrl: vi.fn(), fetchHunch: vi.fn(async () => null),
  fetchInspiration: vi.fn(async (id: string) => { const row = FACTS.inspirations.find(one => one.id === id); if (!row || STATE.away) throw new Error('away'); return { ...row, fitToShow: !STATE.hard }; }) }));
vi.mock('../src/lib/auth-context', async original => {
  const session = { status: 'authenticated', account: { id: 'account-1', email: 'you@example.test' }, profile: { id: VIEWER_ID, name: 'You', type: 'human' }, profiles: [], refresh: async () => undefined, signOut: async () => undefined };
  return { ...await original<typeof import('../src/lib/auth-context')>(), useOptionalAuth: () => session, useAuth: () => session };
});
const entry = (id: string, body: string, sortOrder: number): Entry => ({ id, type: 'pattern', body, belief: null, prompt: null, locked: false, pinned: false, dismissed: false, sortOrder, citedSignals: [],
  groundSaves: [{ inspirationId: 'row', preview: 'The empty row in the calendar is the one I look at.', quote: null, attachments: [], savedAt: '2026-12-20T10:00:00.000Z' }], asks: [], chatId: null, createdMs: 1 }) as unknown as Entry;

let world: MountedWorld | undefined, finger = true;
const share = vi.fn(), write = vi.fn(), silent = vi.fn();
const give = (name: string, value: unknown) => Object.defineProperty(navigator, name, { configurable: true, value });
const PICTURE = new Blob(['a picture'], { type: 'image/png' });
beforeAll(() => { installCanvasStub(); setViewport(390, 664); (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true; });
beforeEach(() => {
  localStorage.clear(); finger = true;
  STATE.entries = LINES.map((line, index) => entry(`e${index}`, line, index));
  for (const mock of [share, write, silent]) mock.mockReset().mockResolvedValue(undefined);
  vi.mocked(takeHomePicture).mockReset().mockResolvedValue({ blob: PICTURE, area: { x: 0, y: 0, w: 390, h: 664 }, scale: 3 });
  give('share', share); give('canShare', () => true); give('clipboard', { write });
  vi.stubGlobal('ClipboardItem', class { constructor(readonly items: Record<string, Blob>) {} });
  const Base = URL; vi.stubGlobal('URL', class extends Base { static createObjectURL = vi.fn(() => 'blob:picture'); static revokeObjectURL = vi.fn(); });
  const asked = window.matchMedia;
  vi.spyOn(window, 'matchMedia').mockImplementation(query => query === '(pointer: coarse)' ? { matches: finger, media: query, addEventListener() {}, removeEventListener() {} } as unknown as MediaQueryList : asked(query));
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
});
afterEach(() => { world?.unmount(); world = undefined; vi.restoreAllMocks(); vi.unstubAllGlobals(); vi.useRealTimers(); for (const name of ['share', 'canShare', 'clipboard']) Reflect.deleteProperty(navigator, name); });
async function settle(turns = 6) { for (let turn = 0; turn < turns; turn += 1) { await world!.step(100); await act(async () => { await vi.advanceTimersByTimeAsync(100); }); } }
const q = <T extends HTMLElement = HTMLElement>(selector: string) => world!.container.querySelector<T>(selector) ?? document.querySelector<T>(selector);
/** Sending it stands on the thought's own page, a press on the bubble's label away (founder, 2026-12-30: "find a more subtle way"). */
const door = () => q<HTMLButtonElement>('.jar-char-bubble-door'), mark = () => q<HTMLButtonElement>('.waka-over--line .waka-line-share');
const toMark = async () => { await act(async () => door()!.click()); await settle(3); };
/** The one way back on screen: the bar's under a picture, the page's own under the rows. */
const goBack = () => { const all = [...document.querySelectorAll<HTMLButtonElement>('.waka-picture :is(.waka-back, .waka-home-bar-back)')]; expect(all, 'one way back').toHaveLength(1); return all[0]; };
const mode = () => q('.waka-picture');
/** What sends it. */
const acts = () => [...document.querySelectorAll<HTMLButtonElement>('.waka-home-bar-pill > .waka-picture-act')];
const home = async () => { world = await mountWorld(FACTS); await settle(8); };
/** The world is waited for up to STILL_BY_MS of frames; jsdom has no layout to come to rest. */
const until = async (ready: () => boolean) => { const by = Date.now() + 6000; while (!ready() && Date.now() < by) await settle(1); expect(ready(), 'it never came').toBe(true); };
const take = async () => { await toMark(); await act(async () => mark()!.click()); await until(() => Boolean(q('.waka-picture-view'))); };

describe('the way in', () => {
  it('is on the page of every one of their thoughts, and nothing on home; a question has none', async () => {
    await home();
    for (let dot = 0; dot < LINES.length - 1; dot += 1) {
      await act(async () => q('.jar-char-lines')!.querySelectorAll<HTMLButtonElement>('button')[dot]!.click()); await settle(3);
      expect(q('.jar-char-bubble-reading')?.textContent).toBe(LINES[dot]);
      expect(mark(), 'it is on home all the time').toBeNull(); await toMark();
      expect(mark()?.textContent).toBe('Share');
      await act(async () => { q('.waka-over--line')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })); }); await settle(3);
    }
    /* A question is to be answered and not shown: under it is Answer, and home offers no picture of it (2026-12-30). */
    await act(async () => q('.jar-char-lines')!.querySelectorAll<HTMLButtonElement>('button')[LINES.length - 1]!.click()); await settle(3);
    expect(q('.jar-char-bubble-reading')?.textContent).toBe(LINES.at(-1));
    expect(q('.waka-under .jar-char-bubble-act')?.textContent).toBe('Answer'); await toMark(); expect(mark()).toBeNull();
  });
  it('is not there while WAKA has no thought of theirs to say', async () => {
    STATE.entries = [];
    await home();
    expect(mark()).toBeNull();
  });
});

describe('pressed', () => {
  it('puts the bar, the corner and the dots away, opens no card, and lays the picture where it was taken', async () => {
    await home(); await take();
    expect(q('.jar')!.hasAttribute('data-picture')).toBe(true);
    const css = readFileSync(resolve(__dirname, '../src/styles/claims.css'), 'utf8');
    for (const gone of ['.waka-corners', '.jar-char-lines']) expect(css).toMatch(new RegExp(`\\.jar\\[data-picture\\] :is\\([^)]*\\${gone}[^)]*\\) \\{ opacity: 0; visibility: hidden`));
    expect(css, 'what is under WAKA stays in the picture').toMatch(/\.jar\[data-picture\] :is\(\.waka-under, \.waka-felt\) \{ opacity: 0; visibility: hidden/);
    const view = q<HTMLImageElement>('.waka-picture-view')!;
    expect([view.getAttribute('src'), view.alt, view.style.width, view.style.height]).toEqual(['blob:picture', LINES[0], '390px', '664px']);
    expect(document.querySelector('.waka-share'), 'a card opened over home').toBeNull();
    /* REPLACES "Share" alone: the way to their own words stands over it (2026-12-29). */
    expect(mode()!.textContent, 'the picture says more than home did').toBe('Decorate with my wordsShareSave image');
  });

  it('Escape and the way back both give home its controls again', async () => {
    await home(); await take();
    await act(async () => { document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })); }); await settle(3);
    expect([mode(), q('.jar')!.hasAttribute('data-picture')]).toEqual([null, false]);
    expect(q('.jar-char-bubble-reading')?.textContent).toBe(LINES[0]);
    await take();
    await act(async () => q<HTMLButtonElement>('.waka-picture-bar .waka-home-bar-back')!.click()); await settle(3);
    expect([mode(), q('.jar')!.hasAttribute('data-picture')]).toEqual([null, false]);
  });

  it('keeps a line behind the first where it is while its picture is up, however long it is looked at', async () => {
    await home();
    await act(async () => q('.jar-char-lines')!.querySelectorAll<HTMLButtonElement>('button')[1]!.click()); await settle(3);
    await take(); await settle(120);
    expect(q('.jar-char-bubble-reading')?.textContent, 'home went back to its first line under the picture').toBe(LINES[1]);
  });
});

describe('sending it', () => {
  it('waits, dim, until there is a file, then sends that file and nothing else inside the press', async () => {
    let made: (picture: Awaited<ReturnType<typeof takeHomePicture>>) => void = () => undefined;
    vi.mocked(takeHomePicture).mockReturnValue(new Promise(done => { made = done; }));
    await home();
    await toMark(); await act(async () => mark()!.click());
    await until(() => vi.mocked(takeHomePicture).mock.calls.length > 0);
    expect(acts().map(button => [button.textContent, button.disabled])).toEqual([['Share', true], ['Save image', true]]);
    made({ blob: PICTURE, area: { x: 0, y: 0, w: 390, h: 664 }, scale: 3 });
    await until(() => !acts()[0]!.disabled);
    /* No await between the press and the ask: an iPhone refuses a share that comes later. */
    act(() => { acts()[0]!.click(); expect(share).toHaveBeenCalledOnce(); });
    await settle(2);
    const sent = share.mock.calls[0]![0] as { files: File[] };
    expect(Object.keys(sent)).toEqual(['files']);
    expect([sent.files.length, sent.files[0]!.type, sent.files[0]!.size]).toEqual([1, 'image/png', PICTURE.size]);
  });

  it('sends no server the picture, or word that it was taken, and never says a share happened', async () => {
    await home(); await toMark(); vi.stubGlobal('fetch', silent);
    const beacon = vi.fn(); give('sendBeacon', beacon);
    await act(async () => mark()!.click()); await until(() => Boolean(q('.waka-picture-view'))); await act(async () => acts()[0]!.click()); await settle(2);
    expect(share).toHaveBeenCalledOnce();
    /* Home's own reads go on under it; nothing is written. */
    for (const [, options] of silent.mock.calls as [string, RequestInit | undefined][]) expect([options?.method ?? 'GET', options?.body ?? null]).toEqual(['GET', null]);
    expect(beacon).not.toHaveBeenCalled(); Reflect.deleteProperty(navigator, 'sendBeacon');
    expect(mode()!.querySelector('[role="status"]')).toBeNull();
    expect(mode()!.textContent).toBe('Decorate with my wordsShareSave image');
  });

  it('says nothing of a share they called off, and says to save it when a phone refuses', async () => {
    await home(); await take();
    share.mockRejectedValueOnce(new DOMException('', 'AbortError'));
    await act(async () => acts()[0]!.click()); await settle(2);
    expect(mode()!.textContent).toBe('Decorate with my wordsShareSave image');
    share.mockRejectedValueOnce(new DOMException('', 'NotAllowedError'));
    await act(async () => acts()[0]!.click()); await settle(2);
    expect(mode()!.querySelector('[role="status"]')?.textContent).toContain('Save the image instead.');
    expect(acts().map(button => button.textContent), 'told to save it, with nothing to press for it').toEqual(['Share', 'Save image']);
  });

  /* 2026-12-30. REPLACES "Download" and "Copy image": the same two on every picture and device. */
  it('is the same two at a desk, where Share puts it on the clipboard', async () => {
    finger = false;
    Reflect.deleteProperty(navigator, 'share'); await home(); await take();
    expect(acts().map(button => button.textContent)).toEqual(['Share', 'Save image']);
    const saved = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
    await act(async () => acts()[1]!.click());
    expect(saved).toHaveBeenCalledOnce();
    expect((saved.mock.contexts[0] as HTMLAnchorElement).download).toBe('waka.png');
    await act(async () => acts()[0]!.click()); await settle(2);
    expect((write.mock.calls[0]![0] as { items: Record<string, Blob> }[])[0]!.items['image/png']).toBe(PICTURE);
    expect(share).not.toHaveBeenCalled();
  });

  it('offers another try when it could not be made, with the way back still there', async () => {
    vi.mocked(takeHomePicture).mockRejectedValueOnce(new Error('no canvas'));
    await home(); await toMark(); await act(async () => mark()!.click());
    await until(() => Boolean(mode()!.querySelector('[role="alert"]')));
    expect(acts().map(button => button.textContent)).toEqual(['Try again']);
    expect(q('.waka-picture-bar .waka-home-bar-back')).not.toBeNull();
    await act(async () => acts()[0]!.click());
    await until(() => Boolean(q('.waka-picture-view')));
    expect(mode()!.querySelector('[role="alert"]')).toBeNull();
  });
});

describe('what the picture holds', () => {
  const inside = (area: { x: number; y: number; w: number; h: number }, view: { w: number; h: number }) => area.x >= 0 && area.y >= 0 && area.x + area.w <= view.w && area.y + area.h <= view.h;
  it('is the whole view on a phone', () => {
    for (const [w, h] of [[320, 568], [390, 664], [430, 932], [WHOLE_VIEW, 900]] as const) expect(pictureArea({ w, h }, { x: 30, y: 120, w: w - 60, h: 300 })).toEqual({ x: 0, y: 0, w, h });
  });
  it('is four wide to five tall round the thought and WAKA on a desk, with air on every side, never a wide empty window', () => {
    const subject = { x: 480, y: 190, w: 320, h: 260 };
    for (const [w, h] of [[1000, 800], [1280, 800], [1920, 1080]] as const) {
      const at = { ...subject, x: (w - 320) / 2 }, area = pictureArea({ w, h, foot: h - 92 }, at);
      expect(area.w / area.h).toBeCloseTo(0.8, 1);
      expect(inside(area, { w, h })).toBe(true);
      expect(Math.min(at.x - area.x, at.y - area.y, area.x + area.w - at.x - at.w, area.y + area.h - at.y - at.h)).toBeGreaterThanOrEqual(60);
      expect(area.y + area.h, 'the way back stands on the picture').toBeLessThanOrEqual(h - 92);
    }
  });
  it('holds all of a thought beside WAKA on a phone on its side', () => {
    const view = { w: 844, h: 390, foot: 316 }, subject = { x: 150, y: 90, w: 520, h: 180 }, area = pictureArea(view, subject);
    expect(inside(area, view)).toBe(true);
    expect([area.x <= subject.x, area.y <= subject.y, area.x + area.w >= subject.x + subject.w, area.y + area.h >= subject.y + subject.h]).toEqual([true, true, true, true]);
  });
  it('is sharp: three for one at least, a post wide at least, and never more than a phone can hold', () => {
    expect(pictureScale({ x: 0, y: 0, w: 390, h: 664 }, 2)).toBe(3);
    expect(pictureScale({ x: 0, y: 0, w: 320, h: 568 }, 1) * 320).toBeCloseTo(LEAST_WIDE);
    expect(pictureScale({ x: 0, y: 0, w: 412, h: 700 }, 3.5)).toBe(3.5);
    const area = { x: 0, y: 0, w: 1400, h: 1700 };
    expect((area.w * area.h) * pictureScale(area, 3) ** 2).toBeLessThanOrEqual(16_000_001);
  });
});

describe('the bubble is painted from what the browser computed', () => {
  /* As two engines gave them for home's bubble, 2026-12-29. */
  it('reads every form of value the bubble is made of', () => {
    const fill = gradientOf('radial-gradient(120% 95% at 50% 25%, color(srgb 0.92 0.88 0.8) 0%, color(srgb 0.9 0.85 0.78) 30%, color(srgb 0.82 0.78 0.72) 100%)', 300, 100);
    expect(fill).toMatchObject({ kind: 'radial', rx: 360, ry: 95, cx: 150, cy: 25 });
    expect(fill!.stops.map(stop => stop.at)).toEqual([0, 0.3, 1]);
    expect(gradientOf('radial-gradient(closest-side, color(srgb 1 0.94 0.86 / 0.24), color(srgb 1 0.94 0.86 / 0.14) 30%, rgba(0, 0, 0, 0))', 80, 40)).toMatchObject({ rx: 40, ry: 20 });
    expect(gradientOf('linear-gradient(rgb(6, 9, 16) 0%, rgb(5, 8, 15) 100%)', 10, 10)).toMatchObject({ kind: 'linear' });
    expect(gradientOf('url("data:image/png;base64,AA")', 10, 10)).toBeNull();
    expect(shadowsOf('color(srgb 0.88 0.84 0.77 / 0.85) 0px 0px 1.5px 1px, rgb(1, 2, 3) 0px -8px 16px 0px inset')).toEqual([
      { colour: 'color(srgb 0.88 0.84 0.77 / 0.85)', x: 0, y: 0, blur: 1.5, spread: 1, inset: false }, { colour: 'rgb(1, 2, 3)', x: 0, y: -8, blur: 16, spread: 0, inset: true }]);
    expect(clipOf('inset(8px -24px -40px)', { x: 0, y: 0, w: 16, h: 16 })).toEqual({ x: -24, y: 8, w: 64, h: 48 });
    expect(cornersOf({ borderTopLeftRadius: '50% 42%', borderTopRightRadius: '50% 42%', borderBottomRightRadius: '50% 58%', borderBottomLeftRadius: '50% 58%' } as CSSStyleDeclaration, 16, 16)[2]).toEqual([8, 9.28]);
  });
  it('fades to clear in the neighbour’s own colour, never through grey', () => {
    expect(stopsOf(['rgba(255, 255, 255, 0.12) 55%', 'rgba(0, 0, 0, 0) 75%'])[1]).toEqual({ at: 0.75, colour: 'rgba(255, 255, 255, 0)' });
    expect(stopsOf(['color(srgb 1 0.94 0.86 / 0.08) 55%', 'transparent'])[1]).toEqual({ at: 1, colour: 'color(srgb 1 0.94 0.86 / 0)' });
  });
  it('holds the stylesheet to those forms: a new kind of paint on the bubble is one to teach it', () => {
    const css = readFileSync(resolve(__dirname, '../src/styles/material.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    const rules = [...css.matchAll(/([^{}]*)\{([^{}]*)\}/g)].filter(([, selector]) => /(^|\n)\s*\.jar-char-bubble-body(::before|::after)?\s*(,|$)/.test(selector!.trimEnd()));
    expect(rules.length, 'the bubble moved, and this reads nothing').toBeGreaterThanOrEqual(3);
    const flat = (value: string) => { let now = value.replace(/\s+/g, ' ').trim(), was = ''; while (now !== was) { was = now; now = now.replace(/(color-mix|var)\([^()]*\)/g, 'red'); } return now; };
    let gradients = 0, shadows = 0;
    for (const [, selector, body] of rules) for (const [name, value] of body!.split(';').map(one => one.split(/:(.*)/s)).filter(one => one.length > 1).map(one => [one[0]!.trim(), one[1]!.trim()] as const)) {
      expect(name, `${selector!.trim()} is painted with ${name}, which a picture of it would leave out`).not.toMatch(/^(filter|backdrop-filter|mask|mask-image|border|border-image|outline|text-shadow|background-clip)$/);
      if (/^background(-image)?$/.test(name) && value !== 'none') for (const layer of splitTop(flat(value))) if (/gradient|url/.test(layer)) { gradients += 1; expect(gradientOf(layer, 300, 100), `${name}: ${layer}`).not.toBeNull(); }
      if (name === 'box-shadow') for (const shadow of shadowsOf(flat(value))) { shadows += 1; expect(shadow.colour, value).toBe('red'); }
      if (name === 'clip-path') expect(clipOf(value, { x: 0, y: 0, w: 16, h: 16 }), value).not.toBeNull();
      if (name === 'mix-blend-mode') expect(value).toBe('normal');
    }
    // The simplified bubble deliberately has one fill, three outer shadows and one fine inset rim.
    // Keep checking every paint form above; do not restore discarded effects just to meet the old count.
    expect([gradients, shadows], 'the quiet bubble paint was not fully read').toEqual([1, 4]);
  });
});

describe('with their own words in it', () => {
  const WITH_WORDS = new Blob(['a picture with words'], { type: 'image/png' });
  const press = async (button: HTMLElement) => { await act(async () => button.click()); await settle(3); };
  const lines = () => [...document.querySelectorAll('.waka-phrases-one')].map(one => one.getAttribute('aria-label'));
  const ways = () => [...document.querySelectorAll<HTMLButtonElement>('.waka-phrases-acts > button')];
  const rows = () => [...document.querySelectorAll<HTMLButtonElement>('.waka-phrase-line')];
  const pictures = () => [...document.querySelectorAll<HTMLButtonElement>('.waka-phrase-photo')];
  const way = (name: string) => ways().find(button => button.textContent === name)!;
  const row = (words: string) => rows().find(button => button.textContent === words)!;
  const EMPTY = 'The empty row in the calendar is the one I look at.', BUS = 'Let one bus go by on purpose.';
  const drawn = vi.fn();
  /** Up to the rows, and no further: nothing is chosen. */
  const dress = async (many = 2) => {
    await import('../src/components/PhrasePicture'); /* its own file: here the clock is ours and would not wait for it */
    Object.defineProperty(HTMLImageElement.prototype, 'decode', { configurable: true, value: async () => undefined });
    drawn.mockReset();
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(done => { drawn(); done(WITH_WORDS); });
    vi.mocked(takeHomePicture).mockResolvedValue({ blob: PICTURE, area: { x: 0, y: 0, w: 390, h: 664 }, scale: 3, bubble: { x: 20, y: 140, w: 350, h: 100 }, being: { x: 135, y: 250, w: 120, h: 120 } });
    await home(); await take();
    await until(() => Boolean(q('.waka-dress-ask')));
    expect(mode()!.textContent, 'a line of theirs before any press').not.toContain(BUS);
    await press(q('.waka-dress-ask')!);
    await until(() => rows().length === many);
  };
  const stands = () => until(() => lines().length > 0 && Boolean(acts()[0]) && !acts()[0]!.disabled);
  const none = (when: string) => expect([lines(), drawn.mock.calls.length, acts().length], when).toEqual([[], 0, 0]);
  afterEach(() => { STATE.away = STATE.hard = false; FACTS.inspirations.splice(2); Reflect.deleteProperty(HTMLImageElement.prototype, 'decode'); });

  /* REPLACES "stands arranged at one press": WAKA never picks (2026-12-29). */
  it('puts none of their lines beside WAKA before they press it, and then that one alone', async () => {
    await dress(); await settle(20);
    none('something stood before a press');
    expect(rows().map(button => button.textContent), 'newest first').toEqual([EMPTY, BUS]);
    expect(rows().some(button => button.hasAttribute('aria-pressed') || button.hasAttribute('data-best')), 'one row is said to be better').toBe(false);
    await press(row(BUS)); await stands();
    expect(lines()).toEqual([BUS]);
    expect(q('.waka-picture-view'), 'two pictures at once').toBeNull();
    act(() => { acts()[0]!.click(); expect(share).toHaveBeenCalledOnce(); });
    expect((share.mock.calls[0]![0] as { files: File[] }).files[0]!.size).toBe(WITH_WORDS.size);
  });
  it('asks again for other words, for one more line, and the next time it is opened', async () => {
    await dress(); await press(row(BUS)); await stands();
    await press(way('Other words')); await until(() => rows().length === 2);
    expect(acts(), 'a picture could be sent from the rows').toHaveLength(0);
    /* Their rows are a page, so the way back is the page's, in the place every page has it (2026-12-30). */
    expect(goBack()!.matches('.waka-surface-foot > .waka-bar-line > .waka-back:only-child'), 'it stood in the middle, over a row').toBe(true);
    expect(q('.waka-picture-bar')).toBeNull();
    /* The way back is to what stood. */
    await press(goBack()!);
    expect([rows().length, lines()]).toEqual([0, [BUS]]);
    await press(way('Other words')); await until(() => rows().length === 2); await press(row(EMPTY)); await stands();
    expect(lines()).toEqual([EMPTY]);
    await press(way('One more line')); await until(() => rows().length === 1);
    expect(rows().map(button => button.textContent), 'one that stands already is offered again').toEqual([BUS]);
    await press(row(BUS)); await stands();
    expect(lines().sort()).toEqual([BUS, EMPTY]);
    await press(goBack()!);
    drawn.mockReset();
    await press(q('.waka-dress-ask')!); await until(() => rows().length === 2); await settle(10);
    none('what they chose last time was put back for them');
  });
  it('shows six at a time, and more at the end of them, the second time too', async () => {
    for (let at = 0; at < 20; at += 1) FACTS.inspirations.push({ id: `more${at}`, text: `One more of theirs ${'abcdefghijklmnopqrst'[at]}`, daysAgo: 5 + at });
    /* A row is 200 tall and the page 600: jsdom lays nothing out. */
    vi.spyOn(Element.prototype, 'scrollHeight', 'get').mockImplementation(() => rows().length * 200);
    vi.spyOn(Element.prototype, 'clientHeight', 'get').mockReturnValue(600);
    await dress(6); await settle(10);
    expect(rows()).toHaveLength(6);
    const down = async () => { const list = q('.waka-phrase-choose')!; await act(async () => { list.scrollTop = rows().length * 200 - 600; list.dispatchEvent(new Event('scroll', { bubbles: true })); }); await settle(6); };
    await down(); expect(rows()).toHaveLength(12);
    await down(); await down(); expect(rows()).toHaveLength(22);
    await press(row(BUS)); await stands(); await press(way('Other words')); await settle(6);
    expect(rows()).toHaveLength(6);
    await down(); expect(rows()).toHaveLength(12);
  });
  it('draws home again, not their words, after a reload', async () => {
    await dress(); await press(row(BUS)); await stands();
    world!.unmount(); world = undefined;
    await dress(); await settle(10);
    none('a reload chose for them');
  });
  it('stands in the photo a line was saved with, and another photo only when they press one', async () => {
    const photo = (id: string) => ({ attachments: [{ id, type: 'image', label: `${id}.jpg` }] });
    FACTS.inspirations.push({ id: 'pool', text: 'Nobody was in the pool.', daysAgo: 2, ...photo('p1') } as never, { id: 'sea', text: 'The sea was loud.', daysAgo: 3, ...photo('p2') } as never);
    const opened: string[] = [];
    vi.mocked(fetchAttachmentUrl).mockImplementation(async id => { opened.push(id); return `https://files.example.test/${id}`; });
    vi.stubGlobal('fetch', vi.fn(async () => new Response('a photo')));
    await import('../src/components/PhrasePicture');
    Object.defineProperty(HTMLImageElement.prototype, 'decode', { configurable: true, value: async () => undefined });
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(done => { drawn(); done(WITH_WORDS); });
    drawn.mockReset();
    vi.mocked(takeHomePicture).mockResolvedValue({ blob: PICTURE, area: { x: 0, y: 0, w: 390, h: 664 }, scale: 3, bubble: { x: 20, y: 140, w: 350, h: 100 }, being: { x: 135, y: 250, w: 120, h: 120 } });
    await home(); await take(); await until(() => Boolean(q('.waka-dress-ask'))); await press(q('.waka-dress-ask')!);
    await until(() => rows().length === 4); await settle(10);
    none('a photo stood before a press'); expect(opened).toEqual([]);
    /* No photo of its own: home, and none of the others put behind it. */
    await press(row(BUS)); await stands();
    expect(opened).toEqual([]);
    await until(() => Boolean(way('Choose a photo')));
    await press(way('Choose a photo')); await until(() => pictures().length === 2);
    expect(opened, 'one was opened before it was pressed').toEqual([]);
    expect(document.querySelector('.waka-phrase-none-ask'), 'there is no photo to take away').toBeNull();
    await press(pictures()[1]!); expect(q('.waka-phrases [role="alert"]')).toBeNull(); await stands();
    expect([opened, lines()]).toEqual([['p2'], [BUS]]);
    /* They said which: other words do not change it. */
    await press(way('Other words')); await until(() => rows().length === 4); await press(row('Nobody was in the pool.')); await stands();
    expect([opened, lines()]).toEqual([['p2'], ['Nobody was in the pool.']]);
    await press(way('Choose a photo')); await until(() => pictures().length === 2);
    await press(q<HTMLButtonElement>('.waka-phrase-none-ask')!); await stands();
    expect([opened, way('One more line')?.textContent]).toEqual([['p2'], 'One more line']);
    /* Opened afresh, its own photo comes with it. */
    await press(goBack()!); await press(q('.waka-dress-ask')!); await until(() => rows().length === 4);
    await press(row('Nobody was in the pool.')); await stands();
    expect(opened).toEqual(['p2', 'p1']);
  });
  it('lets one be moved by the keys, and taken off, and never the last', async () => {
    await dress(); await press(row(EMPTY)); await stands();
    const one = document.querySelector<HTMLButtonElement>('.waka-phrases-one')!, was = one.style.top;
    await act(async () => { one.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true })); });
    expect(acts()[0]!.disabled, 'a picture that is no longer the one on screen could be sent').toBe(true);
    expect(one.style.top).not.toBe(was);
    await press(way('One more line')); await until(() => rows().length === 1); await press(row(BUS)); await stands();
    expect(ways().map(button => button.textContent), 'the one just put in is the one in hand').toEqual(['Other words', 'Take off']);
    await press(way('Take off'));
    expect(lines()).toEqual([EMPTY]);
    await press(document.querySelector<HTMLButtonElement>('.waka-phrases-one')!);
    expect(ways().map(button => button.textContent)).toEqual(['Other words']);
  });
  it('goes back to the plain picture, as it was, from the rows and from the picture', async () => {
    await dress();
    await press(goBack()!);
    expect([q('.waka-phrases'), Boolean(q('.waka-picture-view'))]).toEqual([null, true]);
    await press(q('.waka-dress-ask')!); await until(() => rows().length === 2); await press(row(BUS)); await stands();
    await press(goBack()!);
    expect([q('.waka-phrases'), Boolean(q('.waka-picture-view'))]).toEqual([null, true]);
    await act(async () => acts()[0]!.click());
    expect((share.mock.calls[0]![0] as { files: File[] }).files[0]!.size).toBe(PICTURE.size);
  });
  it('has no way in when nothing of theirs can be held up, or nothing came', async () => {
    for (const [away, hard] of [[true, false], [false, true]] as const) {
      Object.assign(STATE, { away, hard });
      await home(); await take(); await settle(6);
      expect(q('.waka-dress-ask'), `${away} ${hard}`).toBeNull();
      expect(mode()!.textContent).toBe('ShareSave image');
      world!.unmount(); world = undefined;
    }
  });
  it('says so when the picture could not be made, and makes it on another press', async () => {
    await dress();
    Object.defineProperty(HTMLImageElement.prototype, 'decode', { configurable: true, value: async () => { throw new Error('broken'); } });
    await press(row(BUS));
    await until(() => Boolean(q('.waka-phrases [role="alert"]')));
    expect(ways().map(button => button.textContent)).toEqual(['Try again']);
    Object.defineProperty(HTMLImageElement.prototype, 'decode', { configurable: true, value: async () => undefined });
    await press(ways()[0]!);
    await until(() => lines().length === 1);
    expect(q('.waka-phrases [role="alert"]')).toBeNull();
  });
});
