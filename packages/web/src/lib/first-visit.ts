/**
 * ═══ THE FIRST VISIT, THE PARTS A TEST CAN RUN ═════════════════════════
 *
 * Founder, 2026-11-29: "it requires them to create an account even before
 * they know what they're getting themselves into, so perhaps the
 * onboarding experience needs to come first." The surface is
 * `components/FirstVisit.tsx`; what it decides without a screen lives here.
 *
 * OFF UNLESS BOTH SIDES SAY SO. The web asks the API only when it was built
 * with `VITE_FIRST_VISIT=1`, and the API answers `enabled: true` only with
 * `WAKA_FIRST_VISIT=1`. Either one off, and the door is today's door,
 * with no extra request on its first paint.
 */
import type { CreateInspirationRequest } from './api';
import { inspirationLinks } from './inspiration-input';
import type { MessageKey } from './locales';

export const firstVisitBuilt = import.meta.env.VITE_FIRST_VISIT === '1';

/** After how many saves the creature asks to remember them, and again at
    every multiple: the board's "after a few saves". */
export const REMEMBER_EVERY = 3;

/** What to call the platform's own prompt, so the button names what will
    happen (Law 1): Face ID on an iPhone, Touch ID on a Mac, a passkey
    anywhere else (Windows Hello, Android, a security key). */
export type PasskeyFlavor = 'face' | 'touch' | 'passkey';
export function passkeyFlavor(userAgent: string): PasskeyFlavor {
  if (/\biPhone\b|\biPad\b|\biPod\b/.test(userAgent)) return 'face';
  if (/\bMacintosh\b|\bMac OS X\b/.test(userAgent) && !/\bAndroid\b/.test(userAgent)) return 'touch';
  return 'passkey';
}
export const PASSKEY_LABEL: Record<PasskeyFlavor, MessageKey> = { face: 'firstVisitFaceId', touch: 'firstVisitTouchId', passkey: 'firstVisitPasskey' };
export const PASSKEY_WAIT: Record<PasskeyFlavor, MessageKey> = { face: 'firstVisitWaitFaceId', touch: 'firstVisitWaitTouchId', passkey: 'firstVisitWaitPasskey' };

/** A typed save, as the home's save sends one: the words as written, and
    each link in them as a link the server reads. */
export function writtenSave(text: string): CreateInspirationRequest {
  const words = text.trim();
  const links = inspirationLinks(words).flatMap((item) => item.url ? [{ type: 'link' as const, url: item.url }] : []);
  return { text: words, kind: links.length ? 'mixed' : 'note', source: 'app', ...(links.length ? { attachments: links } : {}) };
}

/** The line a save shows in the keep sheet: its own words, shortened. */
export function saveLabel(text: string, fallback: string): string {
  const words = text.replace(/\s+/g, ' ').trim();
  if (!words) return fallback;
  return words.length > 80 ? `${words.slice(0, 79).trimEnd()}…` : words;
}

/** What a Google or Apple error code on the door means for a first visit. */
export function keepErrorKey(code: string | null): MessageKey | null {
  if (code === 'keep_account_exists') return 'firstVisitGoogleTaken';
  if (code === 'apple_keep_account_exists') return 'firstVisitAppleTaken';
  if (code === 'apple_keep_email_exists') return 'firstVisitAppleEmailTaken';
  if (code === 'keep_guest_gone' || code === 'apple_keep_guest_gone') return 'firstVisitGone';
  return null;
}

/** Where the light motes sit around the creature, one per save (the
    board's own spots, measured from the creature's centre at 126px). */
const SPOTS: Array<[number, number]> = [[-99, -90], [97, -76], [-111, 48], [111, 64], [1, -126], [-45, 108], [55, 118]];
export function moteSpots(count: number, size: number): Array<{ x: number; y: number }> {
  const scale = size / 126;
  return SPOTS.slice(0, Math.max(0, count)).map(([x, y]) => ({ x: Math.round(x * scale), y: Math.round(y * scale) }));
}
