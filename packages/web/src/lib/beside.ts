import { useEffect, useState } from 'react';

import { fetchBeside, type BesideOwn } from './api';

/** The others already written about together with this one (`save-beside.ts`),
    read on home while the sentence about it stands, so its page knows on
    opening whether there is another to put beside it: nothing on the page
    changes places under a finger. Read again on each coming home, so one they
    said no to is not offered. Null: none, not known, or not reached. */
export function useBeside(profileId: string | null, id: string | null, home: boolean): BesideOwn | null {
  const [read, setRead] = useState<{ id: string; found: BesideOwn } | null>(null);
  useEffect(() => {
    if (!profileId || !id || !home) return undefined;
    const stop = new AbortController();
    void fetchBeside(id, { profile: profileId }, stop.signal).then(found => setRead({ id, found }), () => { /* the page is whole without it */ });
    return () => stop.abort();
  }, [profileId, id, home]);
  return read && read.id === id ? read.found : null;
}
