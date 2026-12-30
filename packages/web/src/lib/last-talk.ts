import { useEffect, useState } from 'react';

import { fetchLastTalk, type LastTalk } from './api/conversations';
import { openingDay } from './opening-day';
import { whenInFront } from './line-met';

/** Home stands this long first, so its first load waits for nothing. */
const SOON_MS = 600;

/**
 * THE TALK WAKA MAY ASK TO GO ON WITH (2026-12-29), held by home so that the press
 * opens on the question at once and it never changes under them. Read when home has
 * stood a moment, and again after a chat or the list of them was open: something may
 * have been said in one, or one deleted. Not read, it is none, and nothing is asked.
 */
export function useLastTalk(profile: string | null, chatsOpen: boolean): LastTalk | null {
  const [last, setLast] = useState<{ profile: string; talk: LastTalk | null } | null>(null);
  useEffect(() => {
    if (!profile || chatsOpen) return undefined;
    const abort = new AbortController();
    let asked = false;
    const stop = whenInFront(SOON_MS, () => {
      if (asked) return;
      asked = true;
      fetchLastTalk(profile, abort.signal).then(talk => setLast({ profile, talk }), () => { /* nothing is asked */ });
    });
    return () => { stop(); abort.abort(); };
  }, [profile, chatsOpen]);
  return last && last.profile === profile ? last.talk : null;
}

/** Which day it was, as they would say it. A day begins when home's does. */
export function talkedWhen(at: string, now = Date.now()): 'today' | 'yesterday' | 'before' {
  const day = openingDay(Date.parse(at));
  if (day === openingDay(now)) return 'today';
  const noon = new Date(now); noon.setDate(noon.getDate() - 1);
  return day === openingDay(noon.getTime()) ? 'yesterday' : 'before';
}
