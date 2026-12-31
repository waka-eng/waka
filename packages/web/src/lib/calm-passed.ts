/**
 * ═══ PRESSED ONCE, HOME IS AS EVER FOR THE REST OF THE DAY (2026-12-31) ═══
 *
 * Home opens quietly while the newest thing they saved is hard (`lib/still-days`, `calm`), and many an ordinary
 * sentence is taken for hard: a painting of a death, bread bought on a low day. Being wrong costs one press: after it
 * their thoughts stand on this device for twelve hours, however often home is opened. A newer hard one, saved here or
 * anywhere, begins it anew. Never where danger was said: that home does not pass.
 *
 * Kept: when WAKA was pressed, and nothing of what for. It goes at sign-out (`lib/draft-eviction`).
 */
import { readProfileText, writeProfileText, type ProfileStorageScope } from './profile-storage';

const PRESSED = 'lines:pressed', FOR_MS = 12 * 3_600_000;
/** When the newest hard one was saved, by this device's clock, as the server last said. */
const began = new Map<string, number>();
export function heardCalmFrom(profile: string, at: number | null): void { if (at === null) began.delete(profile); else began.set(profile, at); }
export const passCalm = (scope: ProfileStorageScope | null): void => writeProfileText(scope, PRESSED, String(Date.now()));
/** They saved again: whatever that is, what was pressed before it says nothing of it. */
export const beginAnew = (scope: ProfileStorageScope | null): void => writeProfileText(scope, PRESSED, '');
export function calmIsPassed(scope: ProfileStorageScope | null): boolean {
  const at = Number(readProfileText(scope, PRESSED)), now = Date.now();
  return at > 0 && at <= now && now - at < FOR_MS && at >= (scope && began.get(scope.profileId) || 0);
}
