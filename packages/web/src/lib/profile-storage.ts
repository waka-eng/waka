export interface ProfileStorageScope {
  accountId: string;
  profileId: string;
}

/** Legacy unscoped drafts have no provable owner and are never auto-imported. */
export function profileStorageKey(scope: ProfileStorageScope | null, name: string): string | null {
  if (!scope?.accountId || !scope.profileId) return null;
  return `waka.profile:${encodeURIComponent(scope.accountId)}:${encodeURIComponent(scope.profileId)}:${name}`;
}

/** The account is gone: every key of it on this device, its agents' too. */
export function forgetDevice(accountId: string): void {
  const mine = `waka.profile:${encodeURIComponent(accountId)}:`;
  for (const store of [localStorage, sessionStorage]) for (const key of Object.keys(store)) if (key.startsWith(mine)) store.removeItem(key);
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
