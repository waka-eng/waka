export interface ProfileStorageScope {
  accountId: string;
  profileId: string;
}

/** Legacy unscoped drafts have no provable owner and are never auto-imported. */
export function profileStorageKey(scope: ProfileStorageScope | null, name: string): string | null {
  if (!scope?.accountId || !scope.profileId) return null;
  return `waka.profile:${encodeURIComponent(scope.accountId)}:${encodeURIComponent(scope.profileId)}:${name}`;
}

/** How every key of one account begins, whichever of its profiles it is under. */
export const accountStoragePrefix = (accountId: string): string => `waka.profile:${encodeURIComponent(accountId)}:`;

/** The account is gone: every key of it on this device, its agents' too, and
    the marks kept outside this naming under its id or the person's (which
    memory they stood in, which lines were met). */
export function forgetDevice({ accountId, profileId }: ProfileStorageScope): void {
  const mine = accountStoragePrefix(accountId), ids = [accountId, profileId].map(encodeURIComponent);
  for (const store of [localStorage, sessionStorage]) for (const key of Object.keys(store)) if (key.startsWith(mine) || (key.startsWith("waka") && !key.startsWith("waka.profile:") && key.split(":").some((part) => ids.includes(part)))) store.removeItem(key);
}

export function readProfileText(scope: ProfileStorageScope | null, name: string): string {
  const key = profileStorageKey(scope, name);
  if (!key) return "";
  try { return window.localStorage.getItem(key) ?? ""; }
  catch { return ""; }
}

export function writeProfileText(scope: ProfileStorageScope | null, name: string, value: string): void {
  const key = profileStorageKey(scope, name);
  if (!key) return;
  try {
    if (value) window.localStorage.setItem(key, value);
    else window.localStorage.removeItem(key);
  } catch { /* unavailable storage does not discard the open in-memory draft */ }
}
