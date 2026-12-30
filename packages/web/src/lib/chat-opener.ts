/**
 * WHAT A NEW CHAT OPENED ON, THROUGH A RELOAD (2026-12-30). A new chat's address says
 * only that it is new, so a reload gave WAKA with no words and no questions. Kept in this
 * tab alone, for an hour, under this person, and only for the address it stood at; it goes
 * with the chat, and on signing out (`draft-eviction`). Never what they had pressed to say:
 * a reload sends nothing.
 */
import { profileStorageKey, type ProfileStorageScope } from './profile-storage';

const NAME = 'chatOpener', AN_HOUR = 3_600_000;

export function keepOpener(scope: ProfileStorageScope | null, href: string, opener: object | null): void {
  const key = profileStorageKey(scope, NAME);
  if (!key) return;
  try {
    if (opener) sessionStorage.setItem(key, JSON.stringify({ opener: { ...opener, say: undefined }, href, at: Date.now() }));
    else sessionStorage.removeItem(key);
  } catch { /* it lasts until the page is loaded again */ }
}

export function keptOpener<T extends object>(scope: ProfileStorageScope | null, href: string): T | null {
  const key = profileStorageKey(scope, NAME);
  try {
    const row = key && JSON.parse(sessionStorage.getItem(key) ?? 'null') as { opener?: T; href?: string; at?: number } | null;
    return row && row.href === href && typeof row.at === 'number' && Date.now() - row.at < AN_HOUR && row.opener ? row.opener : null;
  } catch { return null; }
}
