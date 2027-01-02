// @vitest-environment jsdom
/** WHAT THIS MOCKS, AND WHY (gate G6): `lib/data` supplies the initial archive
 * window and full-note reads; `lib/api` supplies paginated server matches and
 * mutations, with deliberately delayed replies. `helpers/archive` mounts the
 * real recorder; `helpers/note-actions` opens the real menu. Database search
 * and tenant isolation are covered separately by API SQL tests. */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { Archive } from './helpers/archive';
import { openNoteActions } from './helpers/note-actions';
import { fetchInspirationPage, updateInspiration, type ApiInspirationPage, type ApiInspirationSummary } from '../src/lib/api';
import { invalidateSourceRequest } from '../src/lib/inspiration-snapshots';
import type { ListViewState } from '../src/lib/list-view-state';

vi.mock('../src/lib/data', async original => ({ ...await original<typeof import('../src/lib/data')>(),
  loadInspirations: async () => ({ total: 2100, short: true, inspirations: ['Work', 'Life'].map((category, index) => ({
    id: `recent-${index}`, category, preview: `${category} capture`, capturedMs: Date.now(), attachments: [],
  })) }),
  loadInspiration: async (id: string) => ({ id, preview: 'An older capture', text: 'Deep inside: needle', capturedMs: Date.now(), updatedMs: Date.now(), attachments: [], reflections: [] }),
}));
vi.mock('../src/lib/api', async original => ({ ...await original<typeof import('../src/lib/api')>(),
  fetchInspirationPage: vi.fn(), listDeletedInspirations: async () => [], updateInspiration: vi.fn(async () => ({})), deleteInspiration: vi.fn(async () => ({})),
}));

const summary = (id: string, textPreview = `Capture ${id}`): ApiInspirationSummary => ({ id, textPreview, category: 'Work', kind: 'note', source: 'app',
  visibility: 'private', createdAt: '2020-01-01T12:00:00Z', updatedAt: '2020-01-01T12:00:00Z', attachmentSummary: [], reflectionCount: 0 });
let root: Root, host: HTMLDivElement, profile: string, closeNote: (() => void) | null;
let memories: Map<string, ListViewState>;
beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  vi.useFakeTimers(); localStorage.clear(); profile = 'noah'; closeNote = null; memories = new Map();
  vi.mocked(fetchInspirationPage).mockReset().mockResolvedValue({ inspirations: [summary('older')], total: 1 });
  vi.mocked(updateInspiration).mockClear();
  host = document.createElement('div'); document.body.append(host); root = createRoot(host);
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); vi.useRealTimers(); });
async function show(nextProfile = profile, visible = true) {
  profile = nextProfile;
  if (!memories.has(profile)) memories.set(profile, { query: '', category: null, scrollTop: 0 });
  await act(async () => root.render(<>{visible ? <Archive key={profile} profileId={profile}
    scope={{ accountId: 'account', profileId: profile }} viewState={memories.get(profile)} locale="en-US" title="Inspirations"
    onBack={() => {}} onNoteOpen={closer => { closeNote = closer; }} /> : null}</>));
}
async function settle() { await act(async () => { await vi.advanceTimersByTimeAsync(201); }); }
async function search(value: string) {
  /* Search is a glyph until it is asked for, on a desk too (2026-12-27). */
  if (!host.querySelector('input')) await act(async () => host.querySelector<HTMLButtonElement>('.waka-days-find-open')!.click());
  await act(async () => {
    const input = host.querySelector('input')!;
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  }); await settle();
}
async function click(label: string) {
  const button = [...document.querySelectorAll<HTMLButtonElement>('button')].find(node => node.textContent?.trim() === label || node.getAttribute('aria-label') === label || node.querySelector('.waka-list-lead')?.textContent === label);
  expect(button, label).toBeTruthy(); await act(async () => button!.click());
}
const leads = () => [...host.querySelectorAll('.waka-list-lead')].map(node => node.textContent);

it('uses full-profile search even when words are outside the preview, opens older results, and clears search cleanly', async () => {
  await show(); await search('needle');
  expect(vi.mocked(fetchInspirationPage).mock.lastCall?.[0]).toMatchObject({ profile: 'noah', q: 'needle' });
  expect(leads()).toEqual(['Capture older']);
  expect(host.querySelector('.waka-list-index')).toBeNull(); // No invented ordinal for a result outside the initial window.
  await click('Capture older'); expect(host.querySelector('textarea')?.value).toBe('Deep inside: needle');
  await act(async () => closeNote?.()); expect(leads()).toEqual(['Capture older']);
  vi.mocked(fetchInspirationPage).mockResolvedValue({ inspirations: [], total: 0 });
  await search('absent');
  await act(async () => host.querySelector<HTMLButtonElement>('.waka-over-find-clear')!.click());
  await settle();
  expect(host.querySelector('input')?.value).toBe('');
  expect(leads()).toEqual(['Life capture', 'Work capture']); expect(document.activeElement).toBe(host.querySelector('input'));
});

it('paginates on demand, keeps existing results on a page failure, and restores loaded pages and scroll on return', async () => {
  let fail = true;
  vi.mocked(fetchInspirationPage).mockImplementation(async options => {
    if (!options?.cursor) return { inspirations: [summary('first')], total: 2, nextCursor: 'next-page' };
    if (fail) throw new Error('offline');
    return { inspirations: [summary('second')], total: 2 };
  });
  await show(); await search('needle'); expect(leads()).toEqual(['Capture first']);
  await click('More results'); expect(leads()).toEqual(['Capture first']); expect(host.querySelector('[role="alert"]')).not.toBeNull();
  fail = false; await click('Try again'); expect(leads()).toEqual(['Capture first', 'Capture second']);
  const list = host.querySelector<HTMLDivElement>('.waka-over')!;
  await act(async () => { list.scrollTop = 400; list.dispatchEvent(new Event('scroll')); });
  await show(profile, false); await show(); await settle();
  expect(leads()).toEqual(['Capture first', 'Capture second']); expect(host.querySelector('.waka-over')?.scrollTop).toBe(400);
});

it('ignores stale queries and late results after switching profiles', async () => {
  const pending: Array<{ options: Parameters<typeof fetchInspirationPage>[0]; resolve: (page: ApiInspirationPage) => void }> = [];
  vi.mocked(fetchInspirationPage).mockImplementation(options => new Promise(resolve => pending.push({ options, resolve })));
  await show(); await search('first'); await search('second');
  await act(async () => pending[1]!.resolve({ inspirations: [summary('current')] }));
  await act(async () => pending[0]!.resolve({ inspirations: [summary('stale')] }));
  expect(leads()).toEqual(['Capture current']);
  await search('third'); await show('anotherone'); await search('third');
  expect(pending.at(-1)?.options?.profile).toBe('anotherone');
  await act(async () => pending.at(-1)!.resolve({ inspirations: [summary('anotherone')] }));
  await act(async () => pending[2]!.resolve({ inspirations: [summary('noah-private')] }));
  expect(leads()).toEqual(['Capture anotherone']);
});

it('refreshes a search after an edit and keeps a deleted result out of it', async () => {
  await show(); await search('needle'); await click('Capture older');
  await act(async () => {
    const input = host.querySelector('textarea')!;
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(input, 'Changed words');
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  vi.mocked(fetchInspirationPage).mockResolvedValue({ inspirations: [], total: 0 });
  await act(async () => closeNote?.()); await settle();
  expect(updateInspiration).toHaveBeenCalledWith('older', { text: 'Changed words', was: expect.any(String) }, { profile: 'noah' });
  expect(leads()).toEqual([]);
  vi.mocked(fetchInspirationPage).mockResolvedValue({ inspirations: [summary('older')], total: 1 });
  await search('changed'); await click('Capture older'); await openNoteActions(); await click('Delete');
  await act(async () => document.querySelector<HTMLButtonElement>(".waka-dock-tool--erase")!.click());
  expect(leads()).toEqual([]);
  /* No Undo (founder, 2026-11-26): it went to Trash, and stays out. */
  await settle(); expect(leads()).toEqual([]);
});


it('restores results before the background read finishes and retains them with a retry if refresh fails', async () => {
  await show(); await search('needle'); await show(profile, false);
  let reject!: (error: Error) => void;
  vi.mocked(fetchInspirationPage).mockImplementationOnce(() => new Promise((_resolve, fail) => { reject = fail; }));
  await show();
  expect(leads()).toEqual(['Capture older']);
  await settle();
  expect(leads()).toEqual(['Capture older']);
  await act(async () => reject(new Error('offline')));
  expect(leads()).toEqual(['Capture older']); expect(host.textContent).toContain('Showing earlier results');
  vi.mocked(fetchInspirationPage).mockResolvedValueOnce({ inspirations: [summary('fresh')], total: 1 });
  await click('Try again'); await settle();
  expect(leads()).toEqual(['Capture fresh']);
});

it('never reuses cached results after a source write or a different account view', async () => {
  await show(); await search('needle'); await show(profile, false);
  invalidateSourceRequest('/api/inspirations/older');
  vi.mocked(fetchInspirationPage).mockResolvedValueOnce({ inspirations: [summary('updated')], total: 1 });
  await show(); expect(leads()).toEqual([]); await settle(); expect(leads()).toEqual(['Capture updated']);
  await show(profile, false);
  memories.set(profile, { query: 'needle', category: null, scrollTop: 0 });
  vi.mocked(fetchInspirationPage).mockResolvedValueOnce({ inspirations: [], total: 0 });
  await show(); expect(leads()).toEqual([]); await settle(); expect(leads()).toEqual([]);
});

/* JOURNEYS AUDIT, ITEM 8 (2026-12-06): "craft that takes time" found
   nothing though two saves were exactly that. When the server adds saves
   close in meaning, they come under a line that says so, after any word
   match, never passed off as one; and a press opens them like any other. */
it('shows saves close in meaning under their own line, after the word matches, and opens them', async () => {
  vi.mocked(fetchInspirationPage).mockResolvedValue({ inspirations: [summary('worded', 'Craft words'), summary('cabin', 'A cabin built alone')], total: 1, meaning: ['cabin'] });
  await show(); await search('craft that takes time');
  const text = host.textContent ?? '';
  expect(text).toContain('Close in meaning');
  expect(text.indexOf('Craft words')).toBeLessThan(text.indexOf('Close in meaning'));
  expect(text.indexOf('Close in meaning')).toBeLessThan(text.indexOf('A cabin built alone'));
  await click('A cabin built alone');
  expect(host.querySelector('textarea')).not.toBeNull();
  await act(async () => closeNote?.());
  vi.mocked(fetchInspirationPage).mockResolvedValue({ inspirations: [summary('older')], total: 1 });
  await search('needle');
  expect(host.textContent).not.toContain('Close in meaning');
});

/* A TIME IS A TIME (a walk of seven months, 2026-12-28: "8월" and "last summer" found nothing). */
it('reads a month in the one field, shows what was made then first, and what only says it under its own line', async () => {
  vi.setSystemTime(new Date(2026, 11, 28, 18));
  vi.mocked(fetchInspirationPage).mockResolvedValue({ inspirations: [{ ...summary('then', 'A sign with a letter gone'), createdAt: '2026-08-10T03:00:00Z', foundBy: 'time' }, { ...summary('says', 'August calendar page'), createdAt: '2026-12-01T03:00:00Z' }], total: 2 });
  await show(); await search('august');
  const asked = vi.mocked(fetchInspirationPage).mock.lastCall![0]!;
  expect(asked).toMatchObject({ q: 'august', beside: undefined });
  expect(asked.when!.split(',')[0]).toBe(`${new Date(2026, 7, 1).toISOString()}/${new Date(2026, 8, 1).toISOString()}`);
  expect(leads()).toEqual(['A sign with a letter gone', 'August calendar page']);
  const text = host.textContent ?? '';
  expect(text.indexOf('A sign')).toBeLessThan(text.indexOf('Says “august”')); expect(text.indexOf('Says “august”')).toBeLessThan(text.indexOf('August calendar'));
  await search('august sign'); expect(vi.mocked(fetchInspirationPage).mock.lastCall?.[0]).toMatchObject({ q: 'august sign', beside: 'sign' });
  await search('sign'); expect(vi.mocked(fetchInspirationPage).mock.lastCall?.[0]?.when).toBeUndefined();
});

it('an empty month says so plainly, and does not offer to save its name', async () => {
  vi.setSystemTime(new Date(2026, 11, 28, 18));
  vi.mocked(fetchInspirationPage).mockResolvedValue({ inspirations: [], total: 0 });
  await show(); await search('september'); expect(host.querySelector('.waka-over-empty')?.textContent).toContain('Nothing from September.');
  await search('september sign'); expect(host.querySelector('.waka-over-empty')?.textContent).toContain('Nothing from September says that.');
  vi.mocked(fetchInspirationPage).mockResolvedValue({ inspirations: [summary('says', 'Bought in September')], total: 1 });
  await search('september'); expect(host.textContent).toContain('Nothing from September.'); expect(leads()).toEqual(['Bought in September']);
});

it('keeps the phrase first, says when the words are apart, puts the nearest first and shows what a recording was found by', async () => {
  const voice = { ...summary('voice', ''), attachmentSummary: [{ id: 'a', type: 'audio', label: 'voice.webm' }], heard: '…rain on the window' } as ApiInspirationSummary;
  vi.mocked(fetchInspirationPage).mockResolvedValue({ inspirations: [voice, { ...summary('apart', 'Window, then rain'), foundBy: 'words' },
    { ...summary('far', 'Farther'), createdAt: '2026-01-01T12:00:00Z' }, { ...summary('near', 'Nearest'), createdAt: '2019-01-01T12:00:00Z' }], total: 2, meaning: ['near', 'far'] });
  await show(); await search('rain window');
  expect(leads()).toEqual(['…rain on the window', 'Window, then rain', 'Nearest', 'Farther']);
  expect(host.textContent).toContain('Has all the words');
});
