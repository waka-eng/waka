import { useCallback, useEffect, useRef, useState } from 'react';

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
  /** How far up from its foot the page was left. */
  left: { current: number };
}

/** Home's line stands this long first: past its first paint, and before anyone has read it and pressed. */
const SOON_MS = 400;

/** `readingId`: null until home knows which reading stands. A reading that lands while
 * the page is open changes nothing on it: it is read when home stands again. */
export function usePastThoughts(profile: string | null, readingId: string | null, when: 'now' | 'soon' | null): Past {
  const [held, setHeld] = useState<{ profile: string; reading: string; thoughts: ApiPastThought[]; next: string | null } | null>(null);
  const [asked, setAsked] = useState<'reading' | 'failed' | null>(null);
  const left = useRef(0), asking = useRef<object | null>(null);
  const mine = held && held.profile === profile ? held : null;
  /* The latest ask is the one that is heard: a reading or a person that changed under one asks anew. */
  const ask = useCallback((before: string | null) => {
    if (!profile || !readingId) return;
    const turn = asking.current = {}; setAsked('reading');
    void fetchPastThoughts({ profile, ...(before ? { before } : {}) }).then(({ thoughts, next }) => {
      if (asking.current !== turn) return;
      asking.current = null; setAsked(null);
      if (!before) left.current = 0;
      setHeld(was => before && was?.profile === profile ? { ...was, thoughts: [...was.thoughts, ...thoughts], next } : { profile, reading: readingId, thoughts, next });
    }, () => { if (asking.current === turn) { asking.current = null; setAsked('failed'); } });
  }, [profile, readingId]);
  const wants = readingId !== null && when !== null && (when === 'now' ? !mine : mine?.reading !== readingId);
  useEffect(() => {
    if (!wants) return undefined;
    if (when === 'now') { ask(null); return undefined; }
    return whenInFront(SOON_MS, () => ask(null));
  }, [wants, when, ask]);
  const next = mine?.next ?? null;
  const older = useCallback(() => { if (!asking.current) ask(next); }, [next, ask]);
  return { thoughts: mine?.thoughts ?? [], state: asked ?? (mine ? 'read' : 'none'), more: next !== null, older, left };
}
