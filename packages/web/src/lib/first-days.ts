import { useEffect, useState } from 'react';

import { openingDay } from './opening-day';

/** A mark is named until they have pressed it on two different days: those days, on this device, under this person. */
export function useFirstDays(name: string, profileId: string | null | undefined): [days: readonly string[], pressed: () => void] {
  const key = profileId ? `waka:${name}:${profileId}` : null;
  const [days, setDays] = useState<readonly string[]>([]);
  useEffect(() => { if (key) try { setDays((localStorage.getItem(key) ?? '').split(',').filter(Boolean)); } catch { /* it is named again */ } }, [key]);
  return [days, () => {
    const next = [...new Set([...days, openingDay()])].slice(-2);
    setDays(next);
    if (key) try { localStorage.setItem(key, next.join(',')); } catch { /* it is named again */ }
  }];
}
