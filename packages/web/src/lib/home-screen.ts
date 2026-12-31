/**
 * ═══ WAKA ON THE HOME SCREEN (2026-12-29) ═══════════════════════════════
 *
 * There is no WAKA in a store, so the day after somebody signs up the only way
 * back is an address they have to remember. The phone can hold WAKA beside its
 * apps instead. How that is done depends on where this page stands:
 *
 *   ask        Chrome on Android handed over its own question
 *              (`beforeinstallprompt`): one press and the phone asks
 *   by-hand    an iPhone, and Samsung Internet: only the person can do it,
 *              from the browser's own menu, so the page says how
 *   elsewhere  inside KakaoTalk, Instagram and the like: a real browser first
 *   null       it is there already, this is the app, or this is a computer
 *
 * OFFERED ONCE, BY THE CREATURE, behind a thought of theirs that has landed
 * (`pages/Home`, `promptLines`), and any answer is the last: it is never asked
 * again on this browser. Settings keeps the way. What is remembered is that
 * they answered, on this device; nothing is sent, counted or told to anyone.
 */
import { useSyncExternalStore } from 'react';

import { insideAnApp } from './in-app-browser';
import { ANSWERED, answerHomeScreen, phone, subscribe } from './home-screen-watch';
import { isMobileBuild } from './platform';

export type HomeScreenWay = 'ask' | 'by-hand' | 'elsewhere' | null;
/** Opened from the home screen, with no browser around it. */
export function onHomeScreen(): boolean {
  return (navigator as { standalone?: boolean }).standalone === true
    || typeof window.matchMedia === 'function' && window.matchMedia('(display-mode: standalone)').matches;
}

export function homeScreenWay(): HomeScreenWay {
  if (isMobileBuild || typeof navigator === 'undefined' || onHomeScreen()) return null;
  const agent = navigator.userAgent, android = /Android/i.test(agent);
  /* An iPad says it is a Mac; only Safari on a phone or tablet has `standalone`. */
  const apple = /\b(?:iPhone|iPad|iPod)\b/.test(agent) || 'standalone' in navigator && navigator.maxTouchPoints > 1;
  if (!android && !apple) return null;
  if (insideAnApp()) return 'elsewhere';
  return phone.held ? 'ask' : 'by-hand';
}

/** Whether the creature may still offer it. A browser on Android that has not
    handed over its question may hold WAKA on the home screen already, so there
    it is only in Settings; Samsung Internet does not say either way. */
export function homeScreenOffer(): HomeScreenWay {
  if (phone.answered) return null;
  try { if (localStorage.getItem(ANSWERED) !== null) return null; } catch { /* asked until it is answered on this page */ }
  const way = homeScreenWay();
  return way === 'by-hand' && /Android/i.test(navigator.userAgent) && !/SamsungBrowser/i.test(navigator.userAgent) ? null : way;
}

/** The phone's own question, from inside the press that asked for it. It can be
    asked once; what they said to it is theirs. */
export async function askThePhone(): Promise<boolean> {
  const question = phone.held;
  if (!question) return false;
  phone.held = null;
  try {
    await question.prompt();
    return (await question.userChoice)?.outcome === 'accepted';
  } catch { return false; } finally { answerHomeScreen(); }
}

const now = () => phone.version;
export function useHomeScreenOffer(): HomeScreenWay { useSyncExternalStore(subscribe, now); return homeScreenOffer(); }
export function useHomeScreenWay(): HomeScreenWay { useSyncExternalStore(subscribe, now); return homeScreenWay(); }
