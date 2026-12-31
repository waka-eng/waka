/**
 * THE PHONE'S OWN QUESTION, CAUGHT AND KEPT (`lib/home-screen.ts` is what is done
 * with it). The browser asks once, soon after the page opens, so whatever opens
 * first listens, the first screen too, and that is all it carries (2026-12-31).
 */
import { isMobileBuild } from './platform';

export interface PhoneQuestion extends Event { prompt: () => Promise<unknown>; userChoice?: Promise<{ outcome: string }> }

export const ANSWERED = 'waka:home-screen-answered';
export const phone: { held: PhoneQuestion | null; answered: boolean; version: number } = { held: null, answered: false, version: 0 };
const listeners = new Set<() => void>();
const changed = () => { phone.version += 1; for (const one of listeners) one(); };
export const subscribe = (one: () => void) => { listeners.add(one); return () => { listeners.delete(one); }; };

/** Before anything is drawn: the browser says it once, soon after the page
    opens. Kept from asking by itself, since it would ask on arrival. */
export function watchForHomeScreen(): void {
  if (isMobileBuild || typeof window === 'undefined') return;
  window.addEventListener('beforeinstallprompt', event => { event.preventDefault(); phone.held = event as PhoneQuestion; changed(); });
  window.addEventListener('appinstalled', () => { phone.held = null; answerHomeScreen(); });
}

/** Yes or no, it has been answered. */
export function answerHomeScreen(): void {
  phone.answered = true;
  try { localStorage.setItem(ANSWERED, '1'); } catch { /* it is only remembered until this page closes */ }
  changed();
}
