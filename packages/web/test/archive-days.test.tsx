// @vitest-environment jsdom
/**
 * ═══ THE ARCHIVE BY DAY (founder, 2026-11-30, choosing "C · Days") ═══════
 *
 * "inspiration the time and sequence matters ... how often this is saved ...
 * time is a very important axis, therefore it should be emphasized in how
 * people see inspirations." And: "not a bottom-up drawer but a modal".
 *
 * Held here, by pressing things:
 *   - each month has a strip with a light per date; a saved-on day is lit (a
 *     real button), a quiet day is faint (not a control), today is marked;
 *     a busier day is a brighter step, and the strip prints NO numeral;
 *   - several saves on one day sit in that day's one row;
 *   - a lit day goes where it says; scrolling, not a button, reaches older
 *     months, and reading on never stalls with the end still in view;
 *   - the top held while the thread scrolls is one element in every layout;
 *   - Escape, the dimmed home and "Back" each close it, once;
 *   - focus arrives inside, is held there, and goes home to the opener;
 *   - Korean reads as Korean.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): `lib/data` (the archive's rows are
 * fixtures; reading them is a network act), `lib/api` (only the server's
 * search, read under a tag, for the same reason), `IntersectionObserver`
 * (jsdom has none; the stand-in reports where the end of the thread is, as
 * a browser does), `requestAnimationFrame` and `cancelAnimationFrame` in
 * the one test that reads the foot's ground (jsdom paints no frames; the
 * stand-in runs the read at once) and the clock (`Date`, so "today" is a
 * known day). The archive mounts through `helpers/archive` (Home's
 * recorder provider, real); the real `SavesOverlay`, `ArchiveDays` and
 * `DialogSurface` run.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { Archive } from './helpers/archive';
import { byTime, lightLevel, monthLights } from '../src/lib/archive-days';

const state = vi.hoisted(() => ({
  rows: [] as Array<Record<string, unknown>>,
  /* When set, the first page is `rows` and the next page is this, read
     with a cursor: rows, or an error to throw. */
  older: null as null | Array<Record<string, unknown>> | Error,
  olderGate: null as null | Promise<void>,
  /* Pages after the first, each read with the cursor `p<n>`, the next
     cursor given while there is a page after it. */
  pages: null as null | Array<Array<Record<string, unknown>>>,
  reads: [] as Array<string | undefined>,
  /* The server's search (a tag): pages read with `s<n>`. */
  searchPages: [] as Array<Array<Record<string, unknown>>>,
}));
vi.mock('../src/lib/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/lib/api')>()),
  fetchInspirationPage: async (options: { cursor?: string }) => {
    const at = options.cursor ? Number(options.cursor.slice(1)) : 0;
    const page = state.searchPages[at] ?? [];
    const rows = page.map(row => ({ id: row.id, textPreview: row.preview, kind: null, source: 'human', createdAt: new Date(row.capturedMs as number).toISOString(), updatedAt: new Date(row.capturedMs as number).toISOString(), attachmentSummary: [], reflectionCount: 0, category: row.category }));
    return { inspirations: rows, total: state.searchPages.flat().length, ...(at + 1 < state.searchPages.length ? { nextCursor: `s${at + 1}` } : {}) };
  },
}));
vi.mock('../src/lib/data', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/lib/data')>()),
  loadInspirations: async (_profile: unknown, options?: { page?: { cursor?: string } }) => {
    state.reads.push(options?.page?.cursor);
    if (state.pages) {
      const cursor = options?.page?.cursor;
      const at = cursor ? Number(cursor.slice(1)) : -1;
      const rows = at < 0 ? state.rows : state.pages[at]!;
      return { inspirations: rows, total: 99, short: false, ...(at + 1 < state.pages.length ? { nextCursor: `p${at + 1}` } : {}) };
    }
    if (state.older && options?.page?.cursor) {
      await state.olderGate;
      if (state.older instanceof Error) throw state.older;
      return { inspirations: state.older, total: state.rows.length + state.older.length, short: false };
    }
    return { inspirations: state.rows, total: state.rows.length, short: false, ...(state.older ? { nextCursor: 'older' } : {}) };
  },
  loadInspiration: async (id: string) => ({ ...state.rows.find(row => row.id === id), text: '', reflections: [] }),
}));

/* Local noon on a date, the way the reader's own clock names it. */
const on = (month: number, day: number, hour = 12) => new Date(2026, month, day, hour).getTime();
const save = (id: string, at: number, preview = `Words of ${id}`) => ({ id, preview, capturedMs: at, updatedMs: at, category: null, attachments: [], isPublic: false, kind: null, source: 'human', reflectionCount: 0 });

/* THE END OF THE THREAD, WATCHED. jsdom has no IntersectionObserver; this
   one answers as a browser does: observing reports where the end is NOW
   (`endInView`), and `reach()` is the end scrolling into the margin. */
const endInView = { value: false };
const ends: EndWatch[] = [];
class EndWatch {
  private watched = new Set<Element>();
  constructor(private readonly said: (entries: Array<{ isIntersecting: boolean; target: Element }>) => void) { ends.push(this); }
  observe(node: Element) { this.watched.add(node); const now = endInView.value; queueMicrotask(() => { if (this.watched.has(node)) this.said([{ isIntersecting: now, target: node }]); }); }
  unobserve(node: Element) { this.watched.delete(node); }
  disconnect() { this.watched.clear(); }
  takeRecords() { return []; }
  reach() { for (const node of this.watched) this.said([{ isIntersecting: true, target: node }]); }
}

let host: HTMLDivElement, root: Root;
beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
  state.older = null; state.olderGate = null; state.pages = null; state.reads = []; state.searchPages = [];
  ends.length = 0; endInView.value = false;
  vi.stubGlobal('IntersectionObserver', EndWatch);
  vi.setSystemTime(new Date(2026, 10, 30, 15));
  /* Oldest first, as the archive's reader hands them over. */
  state.rows = [
    save('oct-12', on(9, 12)),
    save('nov-3a', on(10, 3, 9)), save('nov-3b', on(10, 3, 13)), save('nov-3c', on(10, 3, 20)),
    save('nov-20a', on(10, 20, 10)), save('nov-20b', on(10, 20, 18)),
    save('nov-29', on(10, 29)),
  ];
  Element.prototype.scrollIntoView = vi.fn();
  host = document.createElement('div'); document.body.append(host); root = createRoot(host);
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); document.body.innerHTML = ''; vi.useRealTimers(); vi.unstubAllGlobals(); });

async function settle() { for (let turn = 0; turn < 10; turn += 1) await act(async () => { await Promise.resolve(); }); }
async function show(props: Partial<Parameters<typeof Archive>[0]> = {}) {
  const onBack = vi.fn();
  await act(async () => root.render(<Archive locale="en-US" title="Inspirations" onBack={onBack} {...props} />));
  await settle();
  return onBack;
}
const month = (key: string) => host.querySelector<HTMLElement>(`[data-month="${key}"]`)!;
const lights = (key: string) => [...month(key).querySelectorAll<HTMLElement>('.waka-days-light')];

describe('the strip: a light per day, and never a number', () => {
  it('lights the days something was kept, leaves the rest faint, and marks today', async () => {
    await show();
    const november = lights('2026-11');
    expect(november, 'every date of the month up to today').toHaveLength(30);
    const lit = november.filter(node => node.tagName === 'BUTTON');
    expect(lit.map(node => node.getAttribute('aria-label'))).toEqual(['Tuesday, November 3', 'Friday, November 20', 'Sunday, November 29']);
    const faint = november.filter(node => node.tagName !== 'BUTTON');
    expect(faint).toHaveLength(27);
    expect(faint.every(node => node.getAttribute('aria-hidden') === 'true' && node.classList.contains('waka-days-light--0')), 'a quiet day is a control or a light').toBe(true);
    /* Busier is brighter, in steps. */
    expect(lit.map(node => [...node.classList].find(name => /--[0-3]$/.test(name)))).toEqual(['waka-days-light--3', 'waka-days-light--2', 'waka-days-light--1']);
    /* Today (the 30th, nothing kept yet) is still marked, and is not a press. */
    const today = november.at(-1)!;
    expect(today.classList.contains('waka-days-light--today')).toBe(true);
    expect(today.tagName).not.toBe('BUTTON');
    /* A past month is whole. */
    expect(lights('2026-10')).toHaveLength(31);
    expect(lights('2026-10').filter(node => node.tagName === 'BUTTON')).toHaveLength(1);
  });

  it('prints no numeral anywhere on a strip, however busy the day', async () => {
    state.rows = [...state.rows, ...Array.from({ length: 9 }, (_, n) => save(`busy-${n}`, on(10, 29, 8 + n)))];
    await show();
    for (const strip of host.querySelectorAll('.waka-days-strip')) {
      expect(strip.textContent, 'a strip printed a number').not.toMatch(/\d/);
      /* A lit day's hover label is its date, drawn from `data-tip`: never a count. */
      for (const light of strip.querySelectorAll<HTMLElement>('button.waka-days-light')) {
        expect(light.dataset.tip, 'a lit day\'s label is not its date').toMatch(/^(Mon|Tue|Wed|Thu|Fri|Sat|Sun) \d{1,2}$/);
      }
    }
    expect(host.querySelector('.jar-saved-count, .waka-list-index'), 'a count or an ordinal came back').toBeNull();
    expect(host.querySelector('.jar-saved-count, .waka-list-index'), 'a count or an ordinal came back').toBeNull();
  });

  it('steps brightness in three, and stops this month at today', () => {
    expect([0, 1, 2, 3, 12].map(lightLevel)).toEqual([0, 1, 2, 3, 3]);
    expect(monthLights({ ms: on(10, 1, 0), days: [] }, on(10, 30))).toHaveLength(30);
    expect(monthLights({ ms: on(1, 1, 0), days: [] }, on(10, 30))).toHaveLength(28);
  });
});

describe('the thread', () => {
  it('puts several saves on one day in that day\'s one row, newest month first', async () => {
    await show();
    const days = [...host.querySelectorAll<HTMLElement>('.waka-days-day')];
    expect(days.map(day => day.querySelector('.waka-days-date')?.textContent)).toEqual(['Sun 29', 'Fri 20', 'Tue 3', 'Mon 12']);
    expect(days[2]!.querySelectorAll('.waka-list-row')).toHaveLength(3);
    expect([...host.querySelectorAll('.waka-days-month-name')].map(node => node.textContent)).toEqual(['November', 'October']);
  });

  it('goes to a day when its light is pressed', async () => {
    await show();
    const twentieth = lights('2026-11').find(node => node.getAttribute('aria-label') === 'Friday, November 20')!;
    await act(async () => twentieth.click());
    const date = host.querySelector<HTMLElement>('[data-day="2026-11-20"]')!;
    expect(document.activeElement).toBe(date);
    /* The day's row is what is scrolled to: the date is held while its day
       is on screen, so it is not where the day begins. */
    const scrolled = vi.mocked(Element.prototype.scrollIntoView).mock.contexts;
    expect(scrolled.at(-1), 'the day\'s row was not what was scrolled to').toBe(date.closest('.waka-days-day'));
  });

  it('has no "Earlier months": scrolling is the way between months', async () => {
    /* Founder, 2026-11-30: "'Earlier months' is kind of ugly ... I do like
       the scrolling experience, so maybe we don't even need it." */
    await show();
    expect(month('2026-10'), 'the month before is not on the thread').not.toBeNull();
    expect(host.querySelector('.waka-days-earlier')).toBeNull();
    expect(host.textContent).not.toContain('Earlier months');
  });

  it('says what a light is only when asked: each strip is described by it, nothing stands beside it', async () => {
    /* Founder, 2026-11-30: the static line went; it is a quiet label on
       hover or focus, drawn by CSS, and the strip's description. */
    await show();
    for (const key of ['2026-11', '2026-10']) {
      const lights = month(key).querySelector<HTMLElement>('.waka-days-lights')!;
      const said = document.getElementById(lights.getAttribute('aria-describedby') ?? '');
      expect(said?.textContent, `${key}'s strip says nothing of what a light is`).toBe('Each light is a day you saved');
      expect(said?.getAttribute('role')).toBe('tooltip');
    }
  });

  it('dates a day of only pictures, the first after a month begins', async () => {
    /* Founder, 2026-11-30, at 2000px: an October day of two screenshots
       showed no date. A picture-only day after the month boundary keeps its
       date, beside its pictures. */
    const shots = (id: string) => ({ ...save(id, on(9, 31, 21), ''), attachments: [{ id: `${id}-1`, type: 'image' }, { id: `${id}-2`, type: 'image' }] });
    state.rows = [shots('oct-31'), ...state.rows.filter(row => String(row.id).startsWith('nov'))];
    await show();
    const day = month('2026-10').querySelector<HTMLElement>('.waka-days-day')!;
    expect(day.querySelector('.waka-days-date')?.textContent).toBe('Sat 31');
    expect(day.querySelectorAll('.waka-days-frame'), 'both pictures, side by side in one row').toHaveLength(2);
  });

  it('gives a tall picture (a screenshot) a taller frame once it has loaded', async () => {
    state.rows = [{ ...save('shot', on(10, 29), ''), attachments: [{ id: 'shot-1', type: 'image' }, { id: 'wide-1', type: 'image' }] }];
    await show();
    const loaded = (id: string, width: number, height: number) => {
      const frame = host.querySelector<HTMLElement>(`[data-picture="${id}"]`)!;
      const image = document.createElement('img');
      Object.defineProperty(image, 'naturalWidth', { value: width }); Object.defineProperty(image, 'naturalHeight', { value: height });
      frame.querySelector('.waka-saved-photo')!.append(image);
      return act(async () => { image.dispatchEvent(new Event('load')); });
    };
    await loaded('shot-1', 1170, 2532);
    await loaded('wide-1', 1600, 1200);
    expect(host.querySelector('[data-picture="shot-1"]')!.classList.contains('waka-days-frame--tall')).toBe(true);
    expect(host.querySelector('[data-picture="wide-1"]')!.classList.contains('waka-days-frame--tall')).toBe(false);
  });

  it('opens a save into its note on a press', async () => {
    await show();
    await act(async () => host.querySelector<HTMLButtonElement>('.waka-list-row')!.click()); await settle();
    expect(host.querySelector('.waka-over--note')).not.toBeNull();
    expect(host.querySelector('.waka-days-card')).toBeNull();
  });

  it('draws this month, unlit, over the plain empty sentence', async () => {
    state.rows = [];
    await show();
    expect(lights('2026-11')).toHaveLength(30);
    expect(host.querySelector('.waka-days-light:is(button)')).toBeNull();
    expect(host.textContent).toContain('Nothing saved yet.');
  });
});

describe('closing, and focus', () => {
  it.each([
    ['"Back"', () => host.querySelector<HTMLButtonElement>('.waka-days-card > .waka-grabber')!.click()],
    ['the dimmed home', () => host.querySelector<HTMLButtonElement>('.waka-days-scrim')!.click()],
    ['Escape', () => document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))],
  ])('closes on %s, once', async (_way, leave) => {
    const onBack = await show();
    await act(async () => { leave(); });
    expect(onBack).toHaveBeenCalledTimes(1);
  });

  it('is a dialog with no corner X, whose dim is not a control', async () => {
    await show();
    const card = host.querySelector<HTMLElement>('.waka-days-card')!;
    expect(card.getAttribute('role')).toBe('dialog');
    expect(card.getAttribute('aria-modal')).toBe('true');
    expect(card.querySelector('.waka-surface-back, [aria-label="Close"]'), 'a corner close came back').toBeNull();
    const scrim = host.querySelector<HTMLElement>('.waka-days-scrim')!;
    expect(scrim.getAttribute('aria-hidden')).toBe('true');
    expect(scrim.tabIndex).toBe(-1);
  });

  it('takes focus inside, holds Tab there, and gives it back to what opened it', async () => {
    const opener = document.createElement('button');
    opener.textContent = 'Inspirations';
    document.body.prepend(opener); opener.focus();
    /* The note hands its closer up, as it does to Home's bar and "<". */
    let closeNote: (() => void) | null = null;
    await show({ onNoteOpen: close => { closeNote = close; } });
    const card = host.querySelector<HTMLElement>('.waka-days-card')!;
    expect(card.contains(document.activeElement), 'focus did not arrive inside').toBe(true);
    const now = host.querySelector<HTMLButtonElement>('.waka-days-card > .waka-grabber')!;
    now.focus();
    await act(async () => { now.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true })); });
    expect(card.contains(document.activeElement), 'Tab walked out of the card').toBe(true);
    /* Through a note and back: focus returns to the row it was opened from. */
    await act(async () => host.querySelector<HTMLButtonElement>('[data-save="nov-20b"]')!.click()); await settle();
    expect(closeNote, 'the note handed up no way back').not.toBeNull();
    await act(async () => closeNote!()); await settle();
    expect(host.querySelector('.waka-days-card')).not.toBeNull();
    expect(document.activeElement, 'focus did not come back to the row the note was opened from').toBe(host.querySelector('[data-save="nov-20b"]'));
    /* Then closed: focus goes home to what opened the card. */
    await act(async () => root.render(<></>)); await settle();
    expect(document.activeElement).toBe(opener);
  });
});

describe('reading on as the thread nears its end (code review, 2026-11-30)', () => {
  const october = [save('oct-12', on(9, 12))], september = [save('sep-4', on(8, 4))];

  it('reads the next page when the end scrolls near, with no button pressed', async () => {
    state.rows = state.rows.filter(row => String(row.id).startsWith('nov'));
    state.pages = [october];
    await show();
    expect(month('2026-10'), 'read before the end came near').toBeNull();
    const watch = ends.at(-1)!;
    await act(async () => watch.reach()); await settle();
    expect(month('2026-10'), 'the end came near and nothing was read').not.toBeNull();
    expect(state.reads).toEqual([undefined, 'p0']);
  });

  it('keeps reading while a tall window still shows the end, and stops when there is no more', async () => {
    state.rows = state.rows.filter(row => String(row.id).startsWith('nov'));
    state.pages = [october, september];
    endInView.value = true;
    await show(); await settle();
    expect(month('2026-10')).not.toBeNull();
    expect(month('2026-09'), 'the end stayed in view and reading stalled').not.toBeNull();
    expect(state.reads).toEqual([undefined, 'p0', 'p1']);
  });

  it('reaches older months under a tag that hides most of a page', async () => {
    vi.useRealTimers();
    state.rows = state.rows.map((row, at) => ({ ...row, category: at === 6 ? 'Walks' : 'Work' }));
    state.searchPages = [[{ ...save('nov-29', on(10, 29)), category: 'Walks' }], [{ ...save('oct-2', on(9, 2)), category: 'Walks' }]];
    await show();
    endInView.value = true;
    await act(async () => [...host.querySelectorAll<HTMLButtonElement>('.waka-tab')].find(tab => tab.textContent === 'Walks')!.click());
    for (let turn = 0; turn < 20 && !host.querySelector('[data-month="2026-10"]'); turn += 1) await act(async () => { await new Promise(go => setTimeout(go, 50)); });
    expect(month('2026-10'), 'one row under the tag, the end in view, and the older month never came').not.toBeNull();
  });
});

describe('what is held at the top, in every layout (code review, 2026-11-30)', () => {
  /* A media query that can be answered either way, and changed. */
  function widths(phone: boolean) {
    const lists = new Set<{ matches: boolean; said: Set<() => void> }>();
    const was = window.matchMedia;
    window.matchMedia = ((query: string) => {
      const list = { matches: query.includes('max-width: 900px') && phone, said: new Set<() => void>(), media: query, query };
      lists.add(list);
      return { get matches() { return query.includes('max-width: 900px') && phone; }, media: query, onchange: null, dispatchEvent: () => false,
        addEventListener: (_: string, go: () => void) => list.said.add(go), removeEventListener: (_: string, go: () => void) => list.said.delete(go),
        addListener: (go: () => void) => list.said.add(go), removeListener: (go: () => void) => list.said.delete(go) };
    }) as unknown as typeof window.matchMedia;
    return {
      set: async (next: boolean) => { phone = next; await act(async () => { for (const list of lists) for (const go of list.said) go(); }); },
      restore: () => { window.matchMedia = was; },
    };
  }

  it('keeps the same search field, focus and words across the phone width', async () => {
    const width = widths(false);
    try {
      await show();
      const input = host.querySelector<HTMLInputElement>('.waka-over-search')!;
      input.focus();
      await act(async () => { const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!; set.call(input, 'walk'); input.dispatchEvent(new Event('input', { bubbles: true })); });
      await width.set(true);
      expect(host.querySelector('.waka-days-pin'), 'the phone\'s pin did not come').not.toBeNull();
      expect(host.querySelector('.waka-over-search'), 'the field was remounted').toBe(input);
      expect(document.activeElement).toBe(input);
      await width.set(false);
      expect(host.querySelector('.waka-over-search')).toBe(input);
      expect(input.value).toBe('walk');
    } finally { width.restore(); }
  });

  it('holds nothing of its own in Trash, on a phone or a desk: the shelf\'s head is held', async () => {
    for (const phone of [true, false]) {
      const width = widths(phone);
      try {
        await show({ viewState: { query: '', category: null, onShelf: true, scrollTop: 0 } });
        const top = host.querySelector<HTMLElement>('.waka-days-top')!;
        expect(top.className, `a held top in Trash (${phone ? 'phone' : 'desk'})`).toBe('waka-days-top');
        expect(host.querySelector('.waka-days-card > .waka-days-shelf-head')).not.toBeNull();
        await act(async () => root.render(<></>));
      } finally { width.restore(); }
    }
  });

  it('gives a row back its focus after its note, brought into view only as far as it needs', async () => {
    let closeNote: (() => void) | null = null;
    await show({ onNoteOpen: close => { closeNote = close; } });
    await act(async () => host.querySelector<HTMLButtonElement>('[data-save="nov-3a"]')!.click()); await settle();
    const scrolled = vi.mocked(Element.prototype.scrollIntoView); scrolled.mockClear();
    await act(async () => closeNote!()); await settle();
    const row = host.querySelector('[data-save="nov-3a"]');
    expect(document.activeElement).toBe(row);
    expect(scrolled.mock.contexts.includes(row), 'focus came back to a row that may sit under the held top').toBe(true);
    expect(scrolled.mock.calls.at(-1)?.[0]).toEqual({ block: 'nearest' });
  });

  it('holds each month\'s own name and lights, and measures each on its own month', async () => {
    await show();
    for (const key of ['2026-11', '2026-10']) {
      const held = month(key).querySelector('.waka-days-month-top');
      expect(held?.parentElement, `${key}'s held block is not its own`).toBe(month(key));
      expect(month(key).style.getPropertyValue('--days-month-h'), `${key} carries no height of its own`).not.toBe('');
    }
  });
});

describe('code review, 2026-11-30 (the width pass)', () => {
  it('closes once under reduced motion, however often "Back" is pressed', async () => {
    const before = window.matchMedia, animate = Element.prototype.animate;
    window.matchMedia = ((query: string) => ({ matches: query.includes('reduce'), media: query, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, onchange: null, dispatchEvent: () => false })) as unknown as typeof window.matchMedia;
    Element.prototype.animate = (() => ({ addEventListener() {}, cancel() {}, finish() {} })) as unknown as typeof Element.prototype.animate;
    try {
      /* A handler that keeps the archive up, so the card is still there to press. */
      const onBack = await show();
      const back = host.querySelector<HTMLButtonElement>('.waka-days-card > .waka-grabber')!;
      await act(async () => { back.click(); back.click(); });
      expect(onBack).toHaveBeenCalledTimes(1);
    } finally { window.matchMedia = before; Element.prototype.animate = animate; }
  });

  /* THE GRABBER (navigation redesign, 2026-12-06): Saves rose from the bar,
     so it leaves the way it came, from its top. The foot and its ‹ are gone. */
  it('leaves by the grabber at its top: a press, or one swipe down, never twice', async () => {
    const onBack = await show();
    const card = host.querySelector<HTMLElement>('.waka-days-card')!;
    const grabber = card.querySelector<HTMLButtonElement>('.waka-grabber')!;
    expect(grabber, 'no grabber on Saves').not.toBeNull();
    expect(card.firstElementChild, 'the grabber is not at the top of Saves').toBe(grabber);
    expect(host.querySelector('.waka-days-foot'), 'the old foot is still drawn').toBeNull();
    const at = (type: string, clientY: number) => grabber.dispatchEvent(Object.assign(new MouseEvent(type, { bubbles: true, clientY }), { pointerId: 1 }));
    await act(async () => { at('pointerdown', 100); at('pointermove', 130); });
    expect(onBack, 'a short drag closed it').not.toHaveBeenCalled();
    await act(async () => { at('pointermove', 160); at('pointermove', 220); at('pointerup', 220); grabber.click(); });
    expect(onBack, 'the swipe did not close it exactly once').toHaveBeenCalledTimes(1);
  });
});

describe('in Korean', () => {
  it('names months, days and the legend in Korean', async () => {
    await show({ locale: 'ko-KR', title: '저장한 메모' });
    expect(month('2026-11').querySelector('.waka-days-month-name')?.textContent).toBe('11월');
    expect(host.querySelector('.waka-days-date')?.textContent).toBe('29일 (일)');
    expect(host.querySelector('.waka-days-legend')?.textContent).toBe('빛 하나가 메모를 남긴 하루예요');
    expect(host.querySelector('.waka-days-card > .waka-grabber')?.textContent).toBe('돌아가기');
  });
});

describe('on a desk, the whole window with its top held', () => {
  it('holds search and chips at the top, and each month\'s name and lights under them', async () => {
    state.rows = state.rows.map((row, at) => ({ ...row, category: at % 2 ? 'Walks' : 'Work' }));
    await show();
    const top = host.querySelector<HTMLElement>('.waka-days-card > .waka-days-top')!;
    expect(top, 'no held top on a desk').not.toBeNull();
    expect(top.querySelector('.waka-over-search')).not.toBeNull();
    expect(top.querySelector('.waka-tabs')).not.toBeNull();
    expect(host.querySelectorAll('.waka-tabs'), 'the chips are said once').toHaveLength(1);
    const held = month('2026-11').querySelector<HTMLElement>('.waka-days-month-top')!;
    expect(held.querySelector('.waka-days-month-name')?.textContent).toBe('November');
    expect(held.querySelectorAll('.waka-days-light')).toHaveLength(30);
    expect(host.querySelector('.waka-days-pin'), 'the phone\'s pin on a desk').toBeNull();
  });
});

describe('on a phone (≤900px), the top is pinned', () => {
  it('pins the month, its lights and one row of chips, and opens search from a glyph', async () => {
    /* jsdom has no media queries; this one answers "a phone". */
    const before = window.matchMedia;
    window.matchMedia = ((query: string) => ({ matches: query.includes('max-width: 900px'), media: query, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, onchange: null, dispatchEvent: () => false })) as unknown as typeof window.matchMedia;
    try {
      state.rows = state.rows.map((row, at) => ({ ...row, category: at % 2 ? 'Walks' : 'Work' }));
      await show();
      const pin = host.querySelector<HTMLElement>('.waka-days-pin')!;
      expect(pin, 'no pinned top on a phone').not.toBeNull();
      expect(pin.querySelector('.waka-days-month-name')?.textContent).toBe('November');
      expect(pin.querySelectorAll('.waka-days-light')).toHaveLength(30);
      expect(host.querySelectorAll('.waka-tabs'), 'the chips are said once, in the pin').toHaveLength(1);
      expect(pin.querySelector('.waka-tabs')).not.toBeNull();
      expect(host.querySelectorAll('.waka-days-month-head'), 'a month\'s own head stood under the pin').toHaveLength(0);
      expect(host.querySelector('.waka-over-search'), 'the field is open before it was asked for').toBeNull();
      await act(async () => pin.querySelector<HTMLButtonElement>('.waka-days-find-open')!.click());
      const input = host.querySelector<HTMLInputElement>('.waka-over-search')!;
      expect(document.activeElement).toBe(input);
      expect(pin.querySelector('.waka-days-month-name'), 'the field takes the month\'s place').toBeNull();
      await act(async () => input.blur());
      expect(host.querySelector('.waka-days-find-open'), 'an empty field did not close back to its glyph').not.toBeNull();
      /* A lit day in the pin still goes to its day. */
      await act(async () => pin.querySelector<HTMLButtonElement>('button.waka-days-light')!.click());
      expect(document.activeElement).toBe(host.querySelector('[data-day="2026-11-03"]'));
    } finally { window.matchMedia = before; }
  });
});

describe('code review, 2026-11-30', () => {
  it('reads older months at the end of the thread without moving anybody', async () => {
    state.rows = state.rows.filter(row => String(row.id).startsWith('nov'));
    state.older = [save('oct-12', on(9, 12))];
    await show();
    const row = host.querySelector<HTMLButtonElement>('.waka-list-row')!;
    row.focus();
    const more = [...host.querySelectorAll<HTMLButtonElement>('.waka-search-more button')][0]!;
    await act(async () => more.click()); await settle();
    expect(month('2026-10'), 'the next page did not land').not.toBeNull();
    expect(document.activeElement, 'reading on jumped to the month it brought').not.toBe(month('2026-10').querySelector('.waka-days-month-name'));
  });

  it('puts a row brought back from Trash on its own day, never at the end', () => {
    const rows = [save('c', on(10, 29)), save('b', on(10, 20)), save('a', on(9, 12))];
    expect(byTime(rows, save('back', on(10, 3))).map(row => row.id)).toEqual(['c', 'b', 'back', 'a']);
    expect(byTime(rows, save('oldest', on(8, 1))).map(row => row.id)).toEqual(['c', 'b', 'a', 'oldest']);
    expect(byTime(rows, { ...save('b', on(10, 20)), preview: 'again' }).map(row => row.id), 'a row already there is replaced, not doubled').toEqual(['c', 'b', 'a']);
  });

  it('files a save stamped after now as today, on the strip and the thread alike', async () => {
    state.rows = [...state.rows, save('ahead', Date.now() + 5 * 60_000)];
    await show();
    const today = lights('2026-11').at(-1)!;
    expect(today.tagName, 'today\'s light is not lit for the save stamped a little ahead').toBe('BUTTON');
    expect(host.querySelector('[data-day="2026-11-30"]')?.closest('.waka-days-day')?.querySelector('[data-save="ahead"]')).not.toBeNull();
  });

  it('moves today with the clock while the card stays open', async () => {
    await show();
    expect(lights('2026-11').at(-1)!.classList.contains('waka-days-light--today')).toBe(true);
    vi.setSystemTime(new Date(2026, 11, 1, 0, 5));
    await act(async () => { vi.advanceTimersByTime(60_000); }); await settle();
    expect(lights('2026-11'), 'a past month is whole').toHaveLength(30);
    expect(host.querySelector('.waka-days-light--today'), 'yesterday is still lit as today').toBeNull();
  });

  /* "takes forever to load from your inspirations" (founder, 2026-12-19):
     a focus read every page of the archive to show the saves it named. */
  it('reads only the saves a focus names, never the archive', async () => {
    state.reads.length = 0;
    await show({ focus: { label: 'From your inspirations', ids: ['oct-12'] }, onClearFocus: vi.fn() });
    expect(state.reads, 'the archive was walked').toEqual([]);
    expect(host.querySelectorAll('[data-day="2026-10-12"]').length).toBeGreaterThan(0);
  });

  it('pins the month of the rows the thread shows, not of the archive', async () => {
    const before = window.matchMedia;
    window.matchMedia = ((query: string) => ({ matches: query.includes('max-width: 900px'), media: query, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, onchange: null, dispatchEvent: () => false })) as unknown as typeof window.matchMedia;
    try {
      await show({ focus: { label: 'From your inspirations', ids: ['oct-12'] }, onClearFocus: vi.fn() });
      const pin = host.querySelector<HTMLElement>('.waka-days-pin')!;
      expect(pin.querySelector('.waka-days-month-name')?.textContent).toBe('October');
      expect([...pin.querySelectorAll('button.waka-days-light')].map(node => node.getAttribute('aria-label'))).toEqual(['Monday, October 12']);
    } finally { window.matchMedia = before; }
  });
});
