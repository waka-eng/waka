/**
 * ═══ BEING TOLD ON THE PHONE (2026-12-29, hardened 2026-12-31) ══════════
 *
 * Only in the installed mobile app (`VITE_PUSH_PLATFORMS`). Supports both:
 * - App-wide & program notifications (`/api/devices/push`, always available on
 *   installed mobile builds; offered once on Home when the person is in a
 *   program, and always toggleable in Settings).
 * - People chat notifications (`/api/people/device`, mirrored when `WAKA_PEOPLE`
 *   is enabled on the server).
 *
 * Hardening invariants:
 * - Transient network failures never degrade `/api/devices/push` into a
 *   `people`-only fallback or prematurely set `told = true`.
 * - Timezone (`nightHere()`) or locale changes trigger an automatic resync on
 *   the next foreground check.
 * - `listenForNotices` binds the native press listener once at module level
 *   with a swappable router callback and pending-tap buffer so React StrictMode
 *   remounts never drop a cold-start push tap.
 * - Sign-out / account deletion call `unregisterNoticesForSignOut()` to drop
 *   the OS registration and server device row before clearing credentials.
 */
import { useSyncExternalStore } from 'react';

import { anybodyToHearFrom, forgetThisPhone, tellThisPhone } from './api/people-device';
import { fetchPushAvailability, registerPushDevice, unregisterPushDevice } from './api/push-devices';
import { readStoredLocale, t } from './locales';
import { isMobileBuild, platformServices } from './platform';
import type { NoticePermission, PhoneNotices } from './platform/contracts';

interface Now {
  profileId: string | null;
  phone: NoticePermission | null;
  /** True when the server accepts `/api/devices/push` (so Settings may toggle notifications anytime). */
  available: boolean;
  /** True when there is a cohort or active people chat to proactively offer notifications on Home. */
  somebody: boolean;
  answer: 'yes' | 'no' | null;
}

const NOBODY: Now = { profileId: null, phone: null, available: false, somebody: false, answer: null };
let now: Now = NOBODY;
let syncedKey = '';
let off = false;
let devicesMode: 'unknown' | 'on' | 'off' = 'unknown';
let peopleOn = false;
let round = 0;

const listeners = new Set<() => void>();
const subscribe = (one: () => void) => {
  listeners.add(one);
  return () => {
    listeners.delete(one);
  };
};
const become = (next: Partial<Now>) => {
  now = { ...now, ...next };
  for (const one of listeners) one();
};

const answerKey = (profileId: string) => `waka:notices:${profileId}`;
const readAnswer = (profileId: string): Now['answer'] => {
  try {
    const kept = localStorage.getItem(answerKey(profileId));
    return kept === 'yes' || kept === 'no' ? kept : null;
  } catch {
    return null;
  }
};
function answered(answer: 'yes' | 'no') {
  try {
    if (now.profileId) localStorage.setItem(answerKey(now.profileId), answer);
  } catch {
    /* remembered until the app closes */
  }
  become({ answer });
}
let installation = '';
function thisInstallation(): string {
  try {
    installation ||= localStorage.getItem('waka:installation') ?? '';
  } catch {
    /* a new one for this opening */
  }
  if (!installation) {
    installation = crypto.randomUUID();
    try {
      localStorage.setItem('waka:installation', installation);
    } catch {
      /* as above */
    }
  }
  return installation;
}
/** 22:00 here, as a minute of the UTC day: all the server learns of where they are. */
export const nightHere = (at = new Date()): number =>
  (((22 * 60 + at.getTimezoneOffset()) % 1440) + 1440) % 1440;

const currentSyncKey = (profileId: string) => `${profileId}:${nightHere()}:${readStoredLocale()}`;

const phoneNotices = async (): Promise<PhoneNotices | null> => {
  if (!isMobileBuild) return null;
  try {
    return (await platformServices())?.notices ?? null;
  } catch {
    return null;
  }
};

async function syncTokenToServer(platform: 'ios' | 'android', token: string, profileId: string): Promise<boolean> {
  const id = thisInstallation();
  const night = nightHere();
  const locale = readStoredLocale();
  if (devicesMode === 'on') {
    const devicesPromise = registerPushDevice({ installation: id, platform, token, night, locale });
    const peoplePromise = peopleOn ? tellThisPhone({ installation: id, platform, token, night }).catch(() => undefined) : Promise.resolve();
    const [devicesRes] = await Promise.allSettled([devicesPromise, peoplePromise]);
    if (devicesRes.status === 'fulfilled') {
      syncedKey = `${profileId}:${night}:${locale}`;
      return true;
    }
    return false;
  }
  if (devicesMode === 'off' && peopleOn) {
    try {
      await tellThisPhone({ installation: id, platform, token, night });
      syncedKey = `${profileId}:${night}:${locale}`;
      return true;
    } catch {
      return false;
    }
  }
  return false;
}

async function register(notices: PhoneNotices): Promise<void> {
  const profileId = now.profileId;
  if (!profileId || (devicesMode !== 'on' && !(devicesMode === 'off' && peopleOn))) return;
  await notices
    .register(t(readStoredLocale(), 'noticesName'), (token) => {
      if (now.profileId !== profileId || now.answer !== 'yes') return;
      /* Not reached: asked again when they come back to the app. */
      void syncTokenToServer(notices.platform, token, profileId);
    })
    .catch(() => undefined);
}

/** Who is signed in now, or nobody. Again whenever they come back to the app:
    a program or somebody may have arrived, and the phone's own settings or timezone may have changed. */
export async function noticesFor(profileId: string | null): Promise<void> {
  if (!isMobileBuild) return;
  if (profileId !== now.profileId) {
    syncedKey = '';
    off = false;
    devicesMode = 'unknown';
    peopleOn = false;
    become({ ...NOBODY, profileId, answer: profileId ? readAnswer(profileId) : null });
  }
  const mine = ++round;
  const notices = profileId ? await phoneNotices() : null;
  if (!notices || !profileId) return;
  const phone = await notices.permission().catch(() => null);
  if (mine !== round) return;
  become({ phone });

  if (!off && devicesMode === 'unknown') {
    const availability = await fetchPushAvailability();
    if (mine !== round) return;
    if (availability === 'error') {
      // Transient failure: do not downgrade to people-only or mark off; retry next foreground.
      return;
    }
    if (availability !== 'off') {
      if (availability.available) {
        devicesMode = 'on';
        peopleOn = availability.peopleEnabled;
        let offer = availability.offer;
        if (!offer && availability.peopleEnabled) {
          const fromPeople = await anybodyToHearFrom();
          if (mine !== round) return;
          if (fromPeople === true) offer = true;
        }
        become({ available: true, somebody: offer });
      }
    } else {
      devicesMode = 'off';
      const fromPeople = await anybodyToHearFrom();
      if (mine !== round) return;
      if (fromPeople === 'off') {
        off = true;
        become({ available: false, somebody: false });
      } else {
        peopleOn = true;
        become({ available: false, somebody: fromPeople === true });
      }
    }
  } else if (devicesMode === 'on' && !now.somebody) {
    const availability = await fetchPushAvailability();
    if (mine !== round) return;
    if (availability !== 'off' && availability !== 'error' && availability.available) {
      let offer = availability.offer;
      if (!offer && availability.peopleEnabled) {
        const fromPeople = await anybodyToHearFrom();
        if (mine !== round) return;
        if (fromPeople === true) offer = true;
      }
      if (offer) become({ somebody: true });
    }
  }

  if (now.answer === 'yes' && phone === 'yes') {
    if (syncedKey !== currentSyncKey(profileId)) {
      await register(notices);
    }
  }
}

/** From their press, and only from it. */
export async function takeNotices(): Promise<void> {
  const notices = await phoneNotices();
  if (!notices || !now.profileId) return;
  const profileId = now.profileId;
  const phone = await notices.ask().catch(() => 'no' as const);
  if (now.profileId !== profileId) return;
  become({ phone });
  answered(phone === 'yes' ? 'yes' : 'no');
  if (phone === 'yes') await register(notices);
}

export function declineNotices(): void {
  answered('no');
}

export async function endNotices(): Promise<void> {
  answered('no');
  syncedKey = '';
  const notices = await phoneNotices();
  const id = thisInstallation();
  const calls: Array<Promise<unknown>> = [];
  if (notices) calls.push(notices.unregister());
  if (devicesMode === 'on') calls.push(unregisterPushDevice(id));
  if (peopleOn || devicesMode === 'off') calls.push(forgetThisPhone(id));
  await Promise.allSettled(calls);
}

/**
 * Unregisters OS push and resets local push state after mobile sign-out or
 * account deletion. Server-side `push_devices` and `people_devices` rows are
 * deleted automatically via `ON DELETE CASCADE` on `sessions.id` (logout /
 * `revokeRetiredNativeSessions`) and `profiles.id` (account deletion).
 * Bounded so offline logout never hangs.
 */
export async function unregisterNoticesForSignOut(profileId: string | null): Promise<void> {
  if (!isMobileBuild) return;
  syncedKey = '';
  const notices = await phoneNotices();
  if (notices) {
    await Promise.race([
      notices.unregister().catch(() => undefined),
      new Promise<void>((resolve) => setTimeout(resolve, 2500)),
    ]);
  }
  // Rotate installation ID and clear profile preference after sign-out so the
  // next account starts fresh and never reuses the prior account's row ID.
  installation = '';
  try {
    localStorage.removeItem('waka:installation');
    if (profileId) localStorage.removeItem(answerKey(profileId));
  } catch {
    /* ignore storage failures during sign-out */
  }
  devicesMode = 'unknown';
  peopleOn = false;
  off = false;
  become(NOBODY);
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SAFE_NOTICE_PATHS: readonly RegExp[] = [
  /^\/$/,
  /^\/\?open=saves$/,
  /^\/lists\/waiting$/,
  /^\/lists\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
  /^\/together$/,
  /^\/together\/c\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}(?:\/(?:people|week|t\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}))?$/i,
  /^\/week$/,
  /^\/days$/,
];

/** Where a pressed notice goes. Only a verified internal path or a talk's UUID
    is accepted; anything else (external URLs, unknown routes) lands safely on Home. */
function placeOfNotice(data: unknown): string {
  const payload = data as { chatId?: unknown; path?: unknown } | null | undefined;
  const id = payload?.chatId;
  if (typeof id === 'string' && UUID.test(id)) return `/?open=talk&talk=${id}`;
  const path = payload?.path;
  if (typeof path === 'string' && path.length <= 240 && SAFE_NOTICE_PATHS.some((re) => re.test(path))) {
    return path;
  }
  return '/';
}

let activeGo: ((path: string) => void) | null = null;
let pendingPath: string | null = null;
let nativePressCleanup: (() => void) | null = null;
let nativePressBinding: Promise<void> | null = null;

export async function listenForNotices(go: (path: string) => void): Promise<() => void> {
  activeGo = go;
  if (pendingPath) {
    const next = pendingPath;
    pendingPath = null;
    go(next);
  }
  if (!nativePressBinding) {
    nativePressBinding = phoneNotices()
      .then((notices) =>
        notices?.onPress((data) => {
          const target = placeOfNotice(data);
          if (activeGo) activeGo(target);
          else pendingPath = target;
        }),
      )
      .then((cleanup) => {
        nativePressCleanup = cleanup ?? null;
      })
      .catch(() => {
        nativePressBinding = null;
      });
  }
  await nativePressBinding;
  return () => {
    if (activeGo !== go) return;
    activeGo = null;
    nativePressCleanup?.();
    nativePressCleanup = null;
    nativePressBinding = null;
  };
}

const current = () => now;
/** Whether WAKA may say its one line now. */
export function useNoticesOffer(): boolean {
  const { somebody, answer, phone } = useSyncExternalStore(subscribe, current);
  return somebody && answer === null && (phone === 'ask' || phone === 'yes');
}
/** For Settings. Null: nothing here to be told. "phone": only the phone's own settings can. */
export function useNoticesState(): 'on' | 'off' | 'phone' | null {
  const { available, somebody, answer, phone } = useSyncExternalStore(subscribe, current);
  if (phone === null || (!available && !somebody && answer !== 'yes')) return null;
  return phone === 'no' ? 'phone' : answer === 'yes' && phone === 'yes' ? 'on' : 'off';
}
