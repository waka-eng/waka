import { useLayoutEffect, useMemo, useRef, useState, type UIEvent } from 'react';
import { profileStorageKey, type ProfileStorageScope } from './profile-storage';

export type ListViewState = {
  query: string;
  category: string | null;
  scrollTop: number;
  searchPages?: number;
  archivePages?: number;
  /** Called when what is looked for changes, so a reload can bring it back. */
  keep?: () => void;
};

const createListViewState = (): ListViewState => ({ query: '', category: null, scrollTop: 0 });

/* A SEARCH OUTLIVES A RELOAD (2026-12-28), in this tab alone (`sessionStorage`):
   gone with the tab, and on signing out (`draft-eviction`). */
const SEARCHES = 'listSearch:';
const kept = (scope: ProfileStorageScope | null, list: string): ListViewState => {
  const key = profileStorageKey(scope, SEARCHES + list), view = createListViewState();
  if (!key) return view;
  try {
    const row = JSON.parse(sessionStorage.getItem(key) ?? 'null') as { query?: unknown; category?: unknown } | null;
    if (typeof row?.query === 'string') view.query = row.query;
    if (typeof row?.category === 'string') view.category = row.category;
  } catch { /* the whole list, then */ }
  view.keep = () => { try {
    if (view.query || view.category) sessionStorage.setItem(key, JSON.stringify({ query: view.query, category: view.category }));
    else sessionStorage.removeItem(key);
  } catch { /* it lasts until the page is loaded again */ } };
  return view;
};
export function forgetSearches(scope: ProfileStorageScope): void {
  for (const list of ['inspirations', 'chats']) { const key = profileStorageKey(scope, SEARCHES + list);
    try { if (key) sessionStorage.removeItem(key); } catch { /* best effort */ } }
}

/** Only UI preferences, held for this mounted account. No records or drafts. */
export function useProfileListViews(scope: ProfileStorageScope | null) {
  const profiles = useMemo(() => new Map<string, { inspirations: ListViewState; chats: ListViewState }>(), [scope?.accountId]);
  /* Another account here ends the last one's searches, kept copies too. */
  const last = useRef<{ accountId: string; profiles: typeof profiles } | null>(null);
  if (scope && last.current?.accountId !== scope.accountId) {
    const before = last.current;
    if (before) for (const profileId of before.profiles.keys()) forgetSearches({ accountId: before.accountId, profileId });
    last.current = { accountId: scope.accountId, profiles };
  }
  const key = scope?.profileId ?? '';
  let views = profiles.get(key);
  if (!views) {
    views = { inspirations: kept(scope, 'inspirations'), chats: kept(scope, 'chats') };
    profiles.set(key, views);
  }
  return views;
}

export function useListFilters(viewState?: ListViewState) {
  const [memory] = useState(() => viewState ?? createListViewState());
  const [filters, setFilters] = useState(() => ({ query: memory.query, category: memory.category }));
  const change = (patch: Partial<typeof filters>) => {
    if ((patch.query === undefined || patch.query === memory.query) &&
      (patch.category === undefined || patch.category === memory.category)) return;
    Object.assign(memory, patch, { scrollTop: 0, searchPages: 1 });
    memory.keep?.();
    setFilters(previous => ({ ...previous, ...patch }));
  };
  return { ...filters, memory,
    setQuery: (query: string) => change({ query }),
    setCategory: (category: string | null) => change({ category }),
    clearFilters: () => change({ query: '', category: null }),
  };
}

/** Loading placeholders and note editors must never replace the list position. */
export function useListScroll(memory: ListViewState, ready: boolean, filterKey: string, topRequest = 0) {
  const ref = useRef<HTMLDivElement>(null);
  const previousTopRequest = useRef(topRequest);
  useLayoutEffect(() => {
    if (previousTopRequest.current === topRequest) return;
    previousTopRequest.current = topRequest;
    memory.scrollTop = 0;
    if (ref.current) {
      ref.current.scrollTop = 0;
      ref.current.focus({ preventScroll: true });
    }
  }, [memory, topRequest]);
  useLayoutEffect(() => {
    if (ready && ref.current) ref.current.scrollTop = memory.scrollTop;
  }, [memory, ready, filterKey]);
  const onScroll = (event: UIEvent<HTMLDivElement>) => {
    if (ready) memory.scrollTop = event.currentTarget.scrollTop;
  };
  return { ref, onScroll };
}
