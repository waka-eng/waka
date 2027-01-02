import { useEffect, useLayoutEffect, useMemo, useRef, useState, type UIEvent } from 'react';
import { profileStorageKey, type ProfileStorageScope } from './profile-storage';

export type ListViewState = {
  query: string;
  /** One-shot request from the home search shortcut; never persisted. */
  findOnOpen?: boolean;
  category: string | null;
  scrollTop: number;
  searchPages?: number;
  archivePages?: number;
  /** The row a note was opened from: it takes focus back when that closes. */
  from?: string;
  /** The place the list was left in: a program's id, or none for their own; and the sessions standing open in it. */
  place?: string;
  openSessions?: string[];
  /** Called when what is looked for changes, a row is opened or the page goes, so a reload can bring it back. */
  keep?: () => void;
};

const createListViewState = (): ListViewState => ({ query: '', category: null, scrollTop: 0 });

/* A SEARCH OUTLIVES A RELOAD (2026-12-28), in this tab alone (`sessionStorage`):
   gone with the tab, after an hour (the list is not opened tomorrow on
   yesterday's search), and on signing out (`draft-eviction`).
   AND SO DOES THE PLACE IN IT (2026-12-29): how far down, how much of it had
   been read, and the row an open note came from. A note reloaded and closed
   landed at the top of a list left far below. */
const SEARCHES = 'listSearch:', AN_HOUR = 3_600_000;
const kept = (scope: ProfileStorageScope | null, list: string): ListViewState => {
  const key = profileStorageKey(scope, SEARCHES + list), view = createListViewState();
  if (!key) return view;
  const keep = () => { try {
    if (view.query || view.category || view.scrollTop || view.from || view.place) sessionStorage.setItem(key, JSON.stringify({ query: view.query, category: view.category,
      scrollTop: view.scrollTop, searchPages: view.searchPages, archivePages: view.archivePages, from: view.from, place: view.place, openSessions: view.openSessions, at: Date.now() }));
    else sessionStorage.removeItem(key);
  } catch { /* it lasts until the page is loaded again */ } };
  try {
    const row = JSON.parse(sessionStorage.getItem(key) ?? 'null') as { [name in keyof ListViewState | 'at']?: unknown } | null;
    if (typeof row?.at !== 'number' || Date.now() - row.at > AN_HOUR) return Object.assign(view, { keep });
    if (typeof row?.query === 'string') view.query = row.query;
    if (typeof row?.category === 'string') view.category = row.category;
    if (typeof row?.from === 'string') view.from = row.from;
    if (typeof row?.place === 'string') view.place = row.place;
    if (Array.isArray(row?.openSessions)) view.openSessions = row.openSessions.filter((one): one is string => typeof one === 'string');
    for (const name of ['scrollTop', 'searchPages', 'archivePages'] as const) if (typeof row?.[name] === 'number') view[name] = row[name];
  } catch { /* the whole list, then */ }
  return Object.assign(view, { keep });
};
/* THE BUTTON SAYS 내 영감, SO IT OPENS THEIRS (January 10 walked, 2026-12-30). Left on a program's place, the next
   press on it opened the program, with nothing they had saved in it. A step back and a reload still come to the
   place they left. */
export function atTheirOwn(view: ListViewState): void {
  if (!view.place) return;
  view.place = undefined; view.scrollTop = 0;
}
export function forgetSearches(scope: ProfileStorageScope): void {
  for (const list of ['inspirations', 'chats']) { const key = profileStorageKey(scope, SEARCHES + list);
    try { if (key) sessionStorage.removeItem(key); } catch { /* best effort */ } }
}

/** Only UI preferences, held for this mounted account. No records or drafts. */
export function useProfileListViews(scope: ProfileStorageScope | null) {
  const profiles = useMemo(() => new Map<string, { inspirations: ListViewState; chats: ListViewState }>(), [scope?.accountId]);
  /* Another account here ends the last one's searches, kept copies too. */
  const last = useRef<{ accountId: string; profiles: typeof profiles } | null>(null);
  if (scope) {
    const before = last.current;
    if (before && before.accountId !== scope.accountId) for (const profileId of before.profiles.keys()) forgetSearches({ accountId: before.accountId, profileId });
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

/** A search that found nothing is over when its list is left: kept, the next
    look at everything they saved was one line saying there is none. */
export function useNothingFound(memory: ListViewState, nothing: boolean) {
  const last = useRef(nothing);
  last.current = nothing;
  useEffect(() => () => {
    if (!last.current) return;
    Object.assign(memory, { query: '', scrollTop: 0, searchPages: 1 });
    memory.keep?.();
  }, [memory]);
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
  useEffect(() => {
    const keep = () => memory.keep?.();
    window.addEventListener('pagehide', keep);
    return () => window.removeEventListener('pagehide', keep);
  }, [memory]);
  const onScroll = (event: UIEvent<HTMLDivElement>) => {
    if (ready) memory.scrollTop = event.currentTarget.scrollTop;
  };
  return { ref, onScroll };
}
