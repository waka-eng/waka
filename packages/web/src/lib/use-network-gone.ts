import { useSyncExternalStore } from 'react';

const listen = (changed: () => void) => {
  window.addEventListener('online', changed); window.addEventListener('offline', changed);
  return () => { window.removeEventListener('online', changed); window.removeEventListener('offline', changed); };
};
/** The device says there is no network, so nothing is being read or looked for. */
export const useNetworkGone = (): boolean => useSyncExternalStore(listen, () => navigator.onLine === false, () => false);
