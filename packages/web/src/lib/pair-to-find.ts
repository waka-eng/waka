/**
 * ═══ A PAIR TO FIND, ONE A DAY (founder, 2026-12-28; `components/PairToFind`) ═══
 * Which pair home asks about today, what was picked, and what this device has
 * already played. The pair comes from the server (`fetchPairToFind`); the
 * picking is kept here and never sent: nothing about how someone played is
 * known to anybody, and nothing counts it.
 */
import { useCallback, useEffect, useRef, useState } from 'react';

import { fetchPairToFind, type CloseSave, type PairToFind } from './api';
import { dayKey } from './archive-days';
import { readProfileText, writeProfileText, type ProfileStorageScope } from './profile-storage';

const PLAYED = 'pairs-found';
/** As many as one request may name (the server's `PAIR_PLAYED_MAX`). */
const PLAYED_KEPT = 60;
const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu;

/** The day the last one was played, and whose pairs were, the newest last. */
export function readPlayed(scope: ProfileStorageScope | null): { day: string; ids: string[] } {
  try {
    const kept = JSON.parse(readProfileText(scope, PLAYED) || '{}') as { day?: unknown; ids?: unknown };
    return { day: typeof kept.day === 'string' ? kept.day : '', ids: Array.isArray(kept.ids) ? kept.ids.filter((id): id is string => typeof id === 'string' && ID.test(id)).slice(-PLAYED_KEPT) : [] };
  } catch { return { day: '', ids: [] }; }
}
const keepPlayed = (scope: ProfileStorageScope | null, day: string, id: string) =>
  writeProfileText(scope, PLAYED, JSON.stringify({ day, ids: [...readPlayed(scope).ids.filter(one => one !== id), id].slice(-PLAYED_KEPT) }));

/** The two to pick between, the joined one on a side of its own: the same for
    that pair every time, and as often one side as the other. */
export function pairSides(pair: PairToFind): [CloseSave, CloseSave] {
  let mix = 0;
  for (const char of pair.own.id + pair.pair.save.id) mix = (Math.imul(mix, 31) + char.charCodeAt(0)) >>> 0;
  return (mix ^ (mix >>> 7) ^ (mix >>> 15)) & 1 ? [pair.other, pair.pair.save] : [pair.pair.save, pair.other];
}

export interface PairGame { pair: PairToFind; /** The save they pressed; null while they have not. */ picked: string | null }

/**
 * `free`: home stands at rest on the person's own wall, so there is somewhere
 * to ask. `home`: they have not left it (a save opened from a card is still
 * home). A played pair stays until they leave; an unplayed one is looked at
 * again each time they come back, so one whose save has since been deleted or
 * changed is never asked about.
 */
export function usePairToFind(scope: ProfileStorageScope | null, free: boolean, home: boolean) {
  const [held, setHeld] = useState<(PairGame & { owner: string }) | null>(null);
  const asked = useRef('');
  const owner = scope ? `${scope.accountId}:${scope.profileId}` : null;
  const game = held && held.owner === owner ? held : null;
  const played = Boolean(game?.picked);
  const scopeRef = useRef(scope); scopeRef.current = scope;
  useEffect(() => { if (!free) asked.current = ''; }, [free]);
  useEffect(() => { if (!home) setHeld(was => was?.picked ? null : was); }, [home]);
  useEffect(() => {
    if (!free || !owner || played) return undefined;
    const own = scopeRef.current!, day = dayKey(Date.now()), before = readPlayed(own);
    if (before.day === day) { setHeld(null); return undefined; }
    if (asked.current === `${owner}:${day}`) return undefined;
    asked.current = `${owner}:${day}`;
    const stop = new AbortController();
    void fetchPairToFind(day, before.ids, { profile: own.profileId }, stop.signal)
      /* One already played while this was on its way is left as it stands. */
      .then(pair => { if (!stop.signal.aborted) setHeld(was => was?.owner === owner && was.picked ? was : pair ? { owner, pair, picked: null } : null); })
      .catch(() => { /* No pair today: nothing is said about it. */ });
    return () => { stop.abort(); asked.current = ''; };
  }, [free, owner, played]);
  const pick = useCallback((id: string) => setHeld(was => {
    if (!was || was.picked) return was;
    keepPlayed(scopeRef.current, dayKey(Date.now()), was.pair.own.id);
    return { ...was, picked: id };
  }), []);
  /** A save was deleted here: a pair it stood in is not shown again. */
  const gone = useCallback((id: string) => setHeld(was => was && [was.pair.own.id, was.pair.pair.save.id, was.pair.other.id].includes(id) ? null : was), []);
  return { game: game as PairGame | null, pick, gone };
}
