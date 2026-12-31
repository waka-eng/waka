/**
 * ═══ BEING TOLD ON THE PHONE (2026-12-29, extended 2026-12-31) ══════════
 *
 * Only in the installed mobile app (`VITE_PUSH_PLATFORMS`), and only where the server says
 * it can reach this kind of phone (`/api/devices/push`): the phone's own question comes once,
 * and a yes to something that cannot be sent is spent. Offered once on Home when the person
 * is in a program or has somebody to hear from; Settings keeps it. People's own news
 * (`/api/people/device`) goes to the same phone where the server has people.
 *
 * A phone asks once. Asked at the first opening it is asked about nothing, and
 * a no there is for good. So WAKA waits until there is a program or somebody to
 * hear from, says in one line what will be told, and the phone's own question
 * comes only from their press on it. Any answer is the last; Settings keeps the way.
 *
 * THEIR ANSWER IS THEIR PROFILE'S, not the phone's: the next person to sign in
 * here said nothing yet, though the phone may already allow it (and Android 12
 * and older allow it before anybody was asked). And it is an answer to what was asked: a yes
 * from when the line spoke of people alone is not one to a program's news, so WAKA asks again.
 * A no from then stays.
 *
 * OFF MEANS FORGOTTEN. The server deletes this phone's address, and where it could not be
 * reached that is owed: asked again whenever the app is looked at, until it is done. The
 * phone's own switch counts the same, the next time WAKA is open to see it.
 */
import { useSyncExternalStore } from 'react';

import { anybodyToHearFrom, forgetThisPhone, tellThisPhone } from './api/people-device';
import { fetchPushAvailability, registerPushDevice, unregisterPushDevice } from './api/push-devices';
import { ApiError } from './api/http';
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
/** The night this phone was handed over with, or null: another one is another place on earth. */
let told: number | null = null;
let off = false;
let devicesOn = false;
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

const answerKey = (profileId: string) => `waka:notices-program:${profileId}`;
/** What was answered when the line spoke of people alone. */
const olderKey = (profileId: string) => `waka:notices:${profileId}`;
const saidBefore = (profileId: string): string | null => { try { return localStorage.getItem(olderKey(profileId)); } catch { return null; } };
let owedBefore: string | null = null;
const readAnswer = (profileId: string): Now['answer'] => {
  try {
    const kept = localStorage.getItem(answerKey(profileId));
    if (kept === 'yes' || kept === 'no') return kept;
    return localStorage.getItem(olderKey(profileId)) === 'no' ? 'no' : null;
  } catch {
    return null;
  }
};
function answered(answer: 'yes' | 'no') {
  try {
    if (now.profileId) {
      localStorage.setItem(answerKey(now.profileId), answer);
      localStorage.removeItem(olderKey(now.profileId));
    }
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

const phoneNotices = async (): Promise<PhoneNotices | null> =>
  isMobileBuild ? (await platformServices().catch(() => null))?.notices ?? null : null;

const OWED = 'waka:notices-owed';
const owes = (): string | null => {
  try {
    return localStorage.getItem(OWED);
  } catch {
    return null;
  }
};
const settled = () => {
  try {
    localStorage.removeItem(OWED);
  } catch {
    /* nothing was kept */
  }
};
/** Both places it can be in, whichever this opening has heard of: an address left in one
    is an address kept. A server without that place (404) has none. Only whose phone it was
    may take it away, so another person's turn leaves it owed; their own yes moves the row. */
async function forget(profileId: string): Promise<void> {
  try {
    localStorage.setItem(OWED, profileId);
  } catch {
    /* tried once, then */
  }
  const id = thisInstallation();
  const gone = await Promise.all(
    [unregisterPushDevice(id), forgetThisPhone(id)].map((one) =>
      one.then(
        () => true,
        (error: unknown) => error instanceof ApiError && error.status === 404,
      ),
    ),
  );
  if (gone.every(Boolean)) settled();
}

async function syncTokenToServer(platform: 'ios' | 'android', token: string, night: number): Promise<boolean> {
  const id = thisInstallation();
  const locale = readStoredLocale();
  if (!devicesOn) return false;
  const tasks = [registerPushDevice({ installation: id, platform, token, night, locale })];
  if (peopleOn) {
    tasks.push(tellThisPhone({ installation: id, platform, token, night }));
  }
  const results = await Promise.allSettled(tasks);
  return results.some((r) => r.status === 'fulfilled');
}

async function register(notices: PhoneNotices): Promise<void> {
  const profileId = now.profileId;
  await notices
    .register(t(readStoredLocale(), 'noticesName'), (token) => {
      if (now.profileId !== profileId || now.answer !== 'yes') return;
      /* Not reached: asked again when they come back to the app. */
      const night = nightHere();
      void syncTokenToServer(notices.platform, token, night).then((ok) => {
        if (!ok) return;
        told = night;
        settled();
      });
    })
    .catch(() => undefined);
}

/** Who is signed in now, or nobody. Again whenever they come back to the app:
    a program or somebody may have arrived, and the phone's own settings may have changed. */
export async function noticesFor(profileId: string | null): Promise<void> {
  if (!isMobileBuild) return;
  if (profileId !== now.profileId) {
    told = null;
    off = false;
    devicesOn = false;
    peopleOn = false;
    become({ ...NOBODY, profileId, answer: profileId ? readAnswer(profileId) : null });
  }
  const mine = ++round;
  const notices = profileId ? await phoneNotices() : null;
  if (!notices) return;
  const phone = await notices.permission().catch(() => null);
  if (mine !== round) return;
  become({ phone });
  if (profileId && (owes() === profileId || (now.answer === 'yes' && phone === 'no'))) {
    told = null;
    await forget(profileId);
    if (mine !== round) return;
  }

  /* A yes from when the line spoke of people alone had handed this phone to a program's news as well. That place forgets it until they are asked. */
  if (profileId && now.answer === null && owedBefore !== profileId && saidBefore(profileId) === 'yes') {
    owedBefore = profileId;
    await unregisterPushDevice(thisInstallation()).catch(() => { owedBefore = null; });
    if (mine !== round) return;
  }

  if (!off && (!devicesOn || !now.somebody)) {
    const availability = await fetchPushAvailability(notices.platform);
    if (mine !== round) return;
    if (availability === 'off') {
      off = true;
      devicesOn = false;
      become({ available: false, somebody: false });
    } else if (availability.available) {
      devicesOn = true;
      peopleOn = availability.peopleEnabled;
      let offer = availability.offer;
      if (!offer && peopleOn) {
        offer = (await anybodyToHearFrom()) === true;
        if (mine !== round) return;
      }
      become({ available: true, somebody: offer });
    }
  }

  if (now.answer === 'yes' && phone === 'yes') {
    if (told !== nightHere()) await register(notices);
  }
}

/** From their press, and only from it. */
export async function takeNotices(): Promise<void> {
  const notices = await phoneNotices();
  if (!notices || !now.profileId || !now.available) return;
  const profileId = now.profileId;
  const phone = await notices.ask().catch(() => 'no' as const);
  if (now.profileId !== profileId) return;
  become({ phone });
  answered(phone === 'yes' ? 'yes' : 'no');
  if (phone === 'yes') await register(notices);
}

export function declineNotices(): void {
  const profileId = now.profileId;
  let before: string | null = null;
  try {
    before = profileId && localStorage.getItem(olderKey(profileId));
  } catch {
    /* nothing was kept */
  }
  answered('no');
  if (profileId && before === 'yes') void forget(profileId);
}

export async function endNotices(): Promise<void> {
  answered('no');
  told = null;
  const profileId = now.profileId;
  const notices = await phoneNotices();
  await Promise.allSettled([notices?.unregister(), profileId ? forget(profileId) : undefined]);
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

export async function listenForNotices(go: (path: string) => void): Promise<() => void> {
  return (await (await phoneNotices())?.onPress((data) => go(placeOfNotice(data)))) ?? (() => undefined);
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
