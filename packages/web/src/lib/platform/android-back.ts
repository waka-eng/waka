/** WHO HEARS ANDROID'S BACK: a sheet, then a page (`components/SurfaceHeader`),
    then the app itself. Kept from the header, which the first page does not carry. */
import { useEffect } from 'react';

import { isMobileBuild } from './index';

export function openSheet(): HTMLElement | null {
  /* `.waka-listening` IS A LAYER TOO (code review, 2026-11-09): the full-screen
     listening view covers the page, so a native back is its Escape (Done),
     never the page's "<" opening a question under it. */
  return [...document.querySelectorAll<HTMLElement>('[aria-modal="true"], [role="menu"], .waka-account, .waka-listening')]
    .filter(node => !node.closest('[hidden], [aria-hidden="true"], [inert]')).at(-1) ?? null;
}

/** An open sheet takes Android's Back as its Escape. False: there is none. */
export function escapeSheet(): boolean {
  const sheet = openSheet();
  const target = sheet?.contains(document.activeElement) ? document.activeElement : sheet;
  target?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
  return sheet !== null;
}

/** How many surfaces hear Android's Back now. */
let surfacesHearing = 0;
export function surfaceHears(): () => void { surfacesHearing += 1; return () => { surfacesHearing -= 1; }; }
/** ANDROID'S BACK WITH NOTHING OPEN (2026-12-29). With no listener the plugin goes
    back in the page's history, and at its start does nothing at all: Back on home
    never left the app. On home it puts the app away now, as any app does. */
export function useBackLeavesHome(): void {
  useEffect(() => {
    if (!isMobileBuild) return;
    let disposed = false, remove: (() => void) | undefined;
    void import('@capacitor/core').then(async ({ Capacitor }) => {
      if (Capacitor.getPlatform() !== 'android') return;
      const { App } = await import('@capacitor/app');
      if (disposed) return;
      const listener = await App.addListener('backButton', ({ canGoBack }) => {
        if (surfacesHearing > 0) return;
        if (escapeSheet()) return;
        if (canGoBack && window.location.pathname + window.location.search !== '/') window.history.back();
        else void App.minimizeApp();
      });
      if (disposed) void listener.remove(); else remove = () => { void listener.remove(); };
    }).catch(() => undefined);
    return () => { disposed = true; remove?.(); };
  }, []);
}
