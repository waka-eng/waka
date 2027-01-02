// @vitest-environment jsdom
/** WHAT THIS MOCKS, AND WHY (gate G6): `lib/data` supplies small archives
 * and delayed reloads; `lib/api` supplies deleted rows; `lib/api/conversations`
 * supplies chats. `helpers/archive` mounts the real recorder provider. Real
 * lists and profile view memory run. JSDOM supplies scrollTop, not layout. */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { Archive } from './helpers/archive';
import { ConversationsOverlay } from '../src/components/ConversationsOverlay';
import { useProfileListViews } from '../src/lib/list-view-state';
import { clearUnsentDrafts } from '../src/lib/draft-eviction';
import { listConversations } from '../src/lib/api/conversations';

const pending = vi.hoisted(() => ({ hold: false, release: null as (() => void) | null, searchRelease: null as (() => void) | null }));
vi.mock('../src/lib/data', async original => {
  const row = (id: string, category: string) => ({ id, preview: `${category} idea`, text: `${category} idea`, category,
    capturedMs: Date.now(), updatedMs: Date.now(), attachments: [], reflections: [] });
  const rows = [row('one', 'Work'), row('two', 'Life')];
  return { ...await original<typeof import('../src/lib/data')>(),
    loadInspirations: async () => {
      if (pending.hold) await new Promise<void>(resolve => { pending.release = resolve; });
      return { inspirations: rows, total: rows.length, short: false };
    },
    loadInspiration: async (id: string) => rows.find(row => row.id === id),
  };
});
vi.mock('../src/lib/api', async original => ({ ...await original<typeof import('../src/lib/api')>(), listDeletedInspirations: async () => [],
  fetchInspirationPage: async ({ q, category }: { q?: string; category?: string }) => {
    if (pending.hold) await new Promise<void>(resolve => { pending.searchRelease = resolve; });
    const rows = ['Work', 'Life'].filter(name => (!q || `${name} idea`.toLowerCase().includes(q.toLowerCase())) && (!category || name === category))
      .map(name => ({ id: name === 'Work' ? 'one' : 'two', category: name, textPreview: `${name} idea`, kind: 'note', source: 'app', visibility: 'private',
        createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), attachmentSummary: [], reflectionCount: 0 }));
    return { inspirations: rows, total: rows.length };
  },
}));
vi.mock('../src/lib/api/conversations', async original => ({ ...await original<typeof import('../src/lib/api/conversations')>(),
  listConversations: vi.fn(async (profileId: string) => ({ profileId, generationEnabled: false,
    conversations: [{ id: `${profileId}-chat`, profileId, revision: 1, preview: 'Walk ideas', updatedAt: new Date().toISOString() }] })),
}));

let root: Root, host: HTMLDivElement, closeNote: (() => void) | null;
function Lists({ account = 'account', profile = 'noah', tab = 'inspirations' }: { account?: string; profile?: string; tab?: 'inspirations' | 'chats' | 'home' }) {
  const scope = { accountId: account, profileId: profile };
  const views = useProfileListViews(scope);
  return tab === 'home' ? null : tab === 'inspirations'
    ? <Archive key={`${account}:${profile}:saves`} scope={scope} profileId={profile} viewState={views.inspirations}
        locale="en-US" title="Inspirations" onBack={() => {}} onNoteOpen={closer => { closeNote = closer; }} />
    : <ConversationsOverlay key={`${account}:${profile}:chats`} profileId={profile} viewState={views.chats}
        locale="en-US" title="Chats" onBack={() => {}} onOpen={() => {}} />;
}
beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  vi.useFakeTimers(); pending.hold = false; pending.release = null; pending.searchRelease = null; closeNote = null;
  localStorage.clear(); sessionStorage.clear(); vi.mocked(listConversations).mockClear();
  host = document.createElement('div'); document.body.append(host); root = createRoot(host);
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); vi.useRealTimers(); });
async function settleSearch() { await act(async () => { await vi.advanceTimersByTimeAsync(201); }); }
async function show(props: Parameters<typeof Lists>[0] = {}) { await act(async () => root.render(<Lists {...props} />)); await settleSearch(); }
async function search(value: string) {
  /* SEARCH IS A GLYPH UNTIL IT IS ASKED FOR (2026-12-27), on both lists and
     every width: the glyph is pressed first where the field is not open. */
  if (!host.querySelector('input')) await act(async () => host.querySelector<HTMLButtonElement>('.waka-days-find-open')!.click());
  await act(async () => {
    const input = host.querySelector('input')!;
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await act(async () => { await vi.advanceTimersByTimeAsync(201); });
}
const surface = () => host.querySelector<HTMLDivElement>('.waka-over')!;
async function scrollTo(top: number) { await act(async () => { surface().scrollTop = top; surface().dispatchEvent(new Event('scroll')); }); }
async function category(name: string) { await act(async () => [...host.querySelectorAll<HTMLButtonElement>('[role="tab"]')].find(tab => tab.textContent === name)!.click()); await settleSearch(); }

it('restores independent searches and scroll across tabs, including after an async reload', async () => {
  await show(); await search('Work'); await scrollTo(420);
  await show({ tab: 'chats' }); await search('walk'); await scrollTo(180);
  pending.hold = true; await show();
  expect(host.querySelector('input')?.value).toBe('Work');
  expect(surface().scrollTop).toBe(420); // Cached results restore immediately during the refresh.
  expect(host.textContent).toContain('Work idea');
  await act(async () => { pending.hold = false; pending.release?.(); pending.searchRelease?.(); }); await settleSearch();
  expect(surface().scrollTop).toBe(420);
  expect(host.textContent).toContain('Work idea'); expect(host.textContent).not.toContain('Life idea');
  await show({ tab: 'chats' });
  expect(host.querySelector('input')?.value).toBe('walk'); expect(surface().scrollTop).toBe(180);
  expect(vi.mocked(listConversations).mock.lastCall?.[2]).toBe('walk');
  await search('other'); expect(surface().scrollTop).toBe(0);
});

it('keeps each profile independent and clears preferences when the account changes', async () => {
  await show(); await search('Work'); await scrollTo(220);
  await show({ profile: 'anotherone' });
  expect(host.querySelector('input')?.value ?? '', 'an empty search is the glyph, or an empty field').toBe(''); expect(surface().scrollTop).toBe(0);
  await search('Life'); await scrollTo(90);
  await show(); expect(host.querySelector('input')?.value).toBe('Work'); expect(surface().scrollTop).toBe(220);
  await show({ profile: 'anotherone' }); expect(host.querySelector('input')?.value).toBe('Life'); expect(surface().scrollTop).toBe(90);
  await show({ account: 'other-account' }); expect(host.querySelector('input')?.value ?? '', 'an empty search is the glyph, or an empty field').toBe(''); expect(surface().scrollTop).toBe(0);
  await show(); expect(host.querySelector('input')?.value ?? '', 'an empty search is the glyph, or an empty field').toBe('');
});

it('retains list position through an opened note and resets it when the search changes', async () => {
  await show(); await scrollTo(350);
  await act(async () => host.querySelector<HTMLButtonElement>('.waka-list-row')!.click());
  expect(closeNote).not.toBeNull(); await scrollTo(20);
  await act(async () => closeNote?.()); expect(surface().scrollTop).toBe(350);
  await search('Life'); expect(surface().scrollTop).toBe(0);
});

/* An audit of a student's first week, 2026-12-28: a search was gone when the page was loaded again. */
it('brings a search back after the page is loaded again, for that person alone, until it is cleared or they sign out', async () => {
  const reload = async (props: Parameters<typeof Lists>[0] = {}) => { await act(async () => root.unmount()); root = createRoot(host); await show(props); };
  await show(); await search('Work'); await show({ tab: 'chats' }); await search('walk');
  await reload();
  expect(host.querySelector('input')?.value).toBe('Work');
  await show({ tab: 'chats' }); expect(host.querySelector('input')?.value).toBe('walk');
  await reload({ account: 'other' }); expect(host.querySelector('input')?.value ?? '').toBe('');
  await reload(); await search(''); await reload();
  expect(host.querySelector('input')?.value ?? '').toBe('');
  await search('idea'); vi.setSystemTime(Date.now() + 2 * 3_600_000); await reload();
  expect(host.querySelector('input')?.value ?? '', 'the list opened later on an old search').toBe('');
  await search('idea');
  await act(async () => { void clearUnsentDrafts({ accountId: 'account', profileId: 'noah' }); });
  expect(Object.keys(sessionStorage).filter(key => key.includes('listSearch'))).toEqual([]);
});

/* A walk, 2026-12-30: a word that found nothing was searched, home was visited, and the whole list was one line saying there is none. */
it('opens whole again once a search that found nothing was left, in both lists', async () => {
  await show(); await search('zebra'); await show({ tab: 'home' }); await show();
  expect(host.querySelector('input')?.value ?? '').toBe(''); expect(host.textContent).toContain('Work idea');
  vi.mocked(listConversations).mockResolvedValueOnce({ profileId: 'noah', generationEnabled: false, conversations: [{ id: 'chat', profileId: 'noah', revision: 1, preview: 'Walk ideas', updatedAt: new Date().toISOString() }] } as never)
    .mockResolvedValueOnce({ profileId: 'noah', generationEnabled: false, conversations: [] } as never);
  await show({ tab: 'chats' }); await search('zebra'); expect(host.textContent).not.toContain('Walk ideas'); await show({ tab: 'home' }); await show({ tab: 'chats' });
  expect(host.querySelector('input')?.value ?? '').toBe('');
});

/* 2026-12-29: a note reloaded and closed landed at the top of a list left far below. */
it('comes back to the place in the list, and the row, after the page is loaded again with a note open', async () => {
  await show(); await scrollTo(350);
  const row = host.querySelector<HTMLButtonElement>('.waka-list-row')!, id = row.closest('[data-save]')?.getAttribute('data-save') ?? row.dataset.save;
  await act(async () => row.click());
  await act(async () => root.unmount()); root = createRoot(host);
  await show();
  expect(surface().scrollTop).toBe(350);
  expect(document.activeElement?.getAttribute('data-save')).toBe(id);
  /* and from the list itself, as the page goes */
  await scrollTo(120); await act(async () => { window.dispatchEvent(new Event('pagehide')); });
  await act(async () => root.unmount()); root = createRoot(host);
  await show();
  expect(surface().scrollTop).toBe(120);
});

it('returns to the chat result opened from history after a reload', async () => {
  await show({ tab: 'chats' }); await search('walk'); await scrollTo(180);
  const row = host.querySelector<HTMLButtonElement>('.waka-thread-row')!;
  await act(async () => row.click());
  await act(async () => root.unmount()); root = createRoot(host);
  await show({ tab: 'chats' });
  expect(host.querySelector('input')?.value).toBe('walk');
  expect(surface().scrollTop).toBe(180);
  expect(document.activeElement).toBe(host.querySelector('.waka-thread-row'));
  expect(document.activeElement?.getAttribute('data-chat-row')).toBe('noah-chat');
  // A new search never retains focus to the previous result.
  await search('other'); expect(surface().scrollTop).toBe(0);
});
