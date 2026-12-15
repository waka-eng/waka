/**
 * ═══ WHAT TO CALL THE PLATFORM'S OWN PROMPT ═════════════════════════════
 *
 * Once the first visit's helpers; that screen was removed on 2026-12-15
 * (it was switched off on every stage). What stays is the passkey's name,
 * which the door's passkey way (`DoorWaysBack.tsx`) uses.
 */
import type { MessageKey } from './locales';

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
