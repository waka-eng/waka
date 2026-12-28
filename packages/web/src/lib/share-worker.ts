/**
 * PUTS `public/share-worker.js` IN PLACE, only where a phone's share menu can
 * send WAKA a picture: Android, or WAKA installed as an app on a computer whose
 * share menu knows it. An iPhone and an ordinary desktop tab never load it.
 *
 * Its scope is one address no page lives at, so it stands in front of nothing.
 * The file is asked for again on every open, past the browser's own cache, so
 * a new one (or the one that turns it off) is on the phone at the next open.
 */
import { isMobileBuild } from './platform';
import { dropOldSharedPictures } from './shared-pictures';

export const SHARE_IN = '/share/in';

export function canBeSharedTo(win: Window = window): boolean {
  if (isMobileBuild || !win.navigator.serviceWorker) return false;
  if ('standalone' in win.navigator) return false; /* Safari on an iPhone or iPad */
  return /Android/i.test(win.navigator.userAgent) || win.matchMedia?.('(display-mode: standalone)').matches === true;
}

async function putInPlace(): Promise<void> {
  void dropOldSharedPictures();
  try {
    const worker = await navigator.serviceWorker.register('/share-worker.js', { scope: SHARE_IN, updateViaCache: 'none' });
    await worker.update();
  } catch { /* offline, or not allowed here: a share is then answered without it */ }
}

export function installShareWorker(): void {
  if (!canBeSharedTo()) return;
  /* after the page itself: it never competes with the first screen */
  if (document.readyState === 'complete') void putInPlace();
  else window.addEventListener('load', () => { void putInPlace(); }, { once: true });
}
