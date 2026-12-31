import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';

import { fetchPastThoughts, type ApiPastThought } from './api/top-of-mind';
import { whenInFront } from './line-met';

/**
 * WHAT WAS ON THEIR MIND BEFORE, held by home so that its page opens at once and
 * is as it was left when they come back to it. Read once for each reading: `soon`,
 * after home has stood in front of them for a moment, or `now`, when its page is open.
 */
export interface Past {
  /** Newest first. */
  thoughts: readonly ApiPastThought[];
  /** `failed` and `reading` are of the latest ask. */
  state: 'none' | 'reading' | 'read' | 'failed';
  /** There is more before these. */
  more: boolean;
  older: () => void;
  /** Which one WAKA was saying when they left the page; null: the one that stands now. */
  said: { current: string | null };
  /** Something of theirs is gone: what is held may speak of it, and is read anew. */
  again: () => void;
  /** Heard anew with nothing leaving the page meanwhile: one said no to, deleted or found painful elsewhere is gone, and no new one comes. */
  check: () => void;
}

/** Those a picture may hold beside this one, the first first: said on an earlier moment. The list goes by what came of what, not by day. */
export const saidBefore = (thoughts: readonly ApiPastThought[], one: ApiPastThought): ApiPastThought[] =>
  thoughts.filter(held => held.mayShare && Date.parse(held.at) < Date.parse(one.at)).sort((a, b) => Date.parse(a.at) - Date.parse(b.at));

/** Home's line stands this long first: past its first paint, and before anyone has read it and pressed. */
const SOON_MS = 400;

/** Opened later than this after it was read, it is read anew: what may fall is judged on the server, and may have been changed since, elsewhere. */
const GOOD_FOR_MS = 60_000;

/** `readingId`: null until home knows which reading stands. A reading that lands while
 * the page is open changes nothing on it: it is read when home stands again. */
export function usePastThoughts(profile: string | null, readingId: string | null, when: 'now' | 'soon' | null): Past {
  const [held, setHeld] = useState<{ profile: string; reading: string; thoughts: ApiPastThought[]; next: string | null; heard: number } | null>(null);
  const [turns, setTurns] = useState(0);
  const [asked, setAsked] = useState<'reading' | 'failed' | null>(null);
  const said = useRef<string | null>(null), asking = useRef<object | null>(null);
  const mine = held && held.profile === profile ? held : null;
  /* The latest ask is the one that is heard: a reading or a person that changed under one asks anew. */
  const ask = useCallback((before: string | null) => {
    if (!profile || !readingId) return;
    const turn = asking.current = {}; setAsked('reading');
    void fetchPastThoughts({ profile, ...(before ? { before } : {}) }).then(({ thoughts, next }) => {
      if (asking.current !== turn) return;
      asking.current = null; setAsked(null);
      if (!before) said.current = null;
      setHeld(was => before && was?.profile === profile ? { ...was, thoughts: [...was.thoughts, ...thoughts], next } : { profile, reading: readingId, thoughts, next, heard: Date.now() });
    }, () => { if (asking.current === turn) { asking.current = null; setAsked('failed'); } });
  }, [profile, readingId]);
  const wants = readingId !== null && when !== null && (when === 'now' ? !mine : mine?.reading !== readingId);
  useEffect(() => {
    if (!wants) return undefined;
    if (when === 'now') { ask(null); return undefined; }
    return whenInFront(SOON_MS, () => ask(null));
  }, [wants, when, ask, turns]);
  const next = mine?.next ?? null;
  const older = useCallback(() => { if (!asking.current) ask(next); }, [next, ask]);
  const again = useCallback(() => { asking.current = null; setAsked(null); setHeld(null); setTurns(turn => turn + 1); }, []);
  const holds = useRef(mine), checks = useRef<object | null>(null); holds.current = mine;
  const check = useCallback(() => {
    const was = holds.current, turn = {};
    if (!profile || !was || asking.current || checks.current) return;
    checks.current = turn;
    void (async () => {
      const now: ApiPastThought[] = []; let next: string | null = null;
      /* A line said again in a newer reading has another id, and is the same one. */
      const of = (one: ApiPastThought) => now.findIndex(held => held.id === one.id) >= 0 ? now.findIndex(held => held.id === one.id) : now.findIndex(held => held.text === one.text);
      do { const got = await fetchPastThoughts({ profile, ...(next ? { before: next } : {}) }); now.push(...got.thoughts); next = got.next; } while (next && was.thoughts.some(one => of(one) < 0));
      /* More of them came, or another reading, while this was asked: that is newer than what this would put in its place. */
      if (holds.current !== was || asking.current) return;
      const last = Math.max(-1, ...was.thoughts.map(of));
      setHeld({ ...was, thoughts: was.thoughts.flatMap(one => of(one) < 0 ? [] : [{ ...now[of(one)]!, id: one.id }]), next: was.next !== null && last >= 0 && (next !== null || last < now.length - 1) ? now[last]!.id : null, heard: Date.now() });
    })().catch(() => { /* not known: what is here stands, and it is asked again */ }).finally(() => { if (checks.current === turn) checks.current = null; });
  }, [profile]);
  const heard = useRef<number | null>(null); heard.current = mine?.heard ?? null;
  useLayoutEffect(() => { if (when === 'now' && profile && heard.current !== null && Date.now() - heard.current > GOOD_FOR_MS) again(); }, [when === 'now']);
  return { thoughts: mine?.thoughts ?? [], state: asked ?? (mine ? 'read' : 'none'), more: next !== null, older, said, again, check };
}
