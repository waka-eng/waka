import { useEffect } from 'react';

import { reportAllRead } from './api/top-of-mind';
import { LINE_MET_MS, whenInFront } from './line-met';

/**
 * ═══ THEY HAVE READ ALL OF IT (2026-12-29; docs/generation.md, "A new thought
 * from old inspirations") ═══
 *
 * Which lines were read is kept on this device alone (`lines-read`), so only home
 * can say that a reading holds nothing they have not read. Said once a day for one
 * reading, after home has stood in front of them for a moment: nothing on screen
 * waits for it or changes by it, and what may come of it is for another day.
 * ONLY WHEN THE SERVER SAYS SO: the reading carries `allReadReports` while the
 * setting is on. Neither the lines nor when they were read is sent.
 */
export function useAllRead(scope: string | null, readingId: string | null, allRead: boolean, day: string): void {
  useEffect(() => {
    if (!scope || !readingId || !allRead) return undefined;
    return whenInFront(LINE_MET_MS, () => {
      const key = `waka:all-read:${scope}`, said = `${day} ${readingId}`, tomorrow = new Date();
      try { if (localStorage.getItem(key) === said) return; localStorage.setItem(key, said); } catch { return; }
      tomorrow.setHours(24, 0, 0, 0);
      void reportAllRead(readingId, tomorrow.toISOString()).catch(() => { /* another day says it again */ });
    });
  }, [scope, readingId, allRead, day]);
}
