/**
 * ═══ BEING TOLD ON THE PHONE (2026-12-29) ═══════════════════════════════
 *
 * Only in the installed app, and only about people: they both said yes, a
 * message, the day two of them meet (`people_tellings` on the server decides
 * which, and is silent from 22:00 to 09:00 where they are).
 *
 * A phone asks once. Asked at the first opening it is asked about nothing, and
 * a no there is for good. So WAKA waits until there is somebody to hear from,
 * says in one line what will be told, and the phone's own question comes only
 * from their press on it. Any answer is the last; Settings keeps the way.
 *
 * THEIR ANSWER IS THEIR PROFILE'S, not the phone's: the next person to sign in
 * here said nothing yet, though the phone may already allow it (and Android 12
 * and older allow it before anybody was asked).
 */
import { useSyncExternalStore } from 'react';

import { anybodyToHearFrom, forgetThisPhone, tellThisPhone } from './api/people-device';
import { readStoredLocale, t } from './locales';
import { isMobileBuild, platformServices } from './platform';
import type { NoticePermission, PhoneNotices } from './platform/contracts';

interface Now { profileId: string | null; phone: NoticePermission | null; somebody: boolean; answer: 'yes' | 'no' | null }
const NOBODY: Now = { profileId: null, phone: null, somebody: false, answer: null };
let now: Now = NOBODY;
let told = false, off = false, round = 0;
const listeners = new Set<() => void>();
const subscribe = (one: () => void) => { listeners.add(one); return () => { listeners.delete(one); }; };
const become = (next: Partial<Now>) => { now = { ...now, ...next }; for (const one of listeners) one(); };

const answerKey = (profileId: string) => `waka:notices:${profileId}`;
const readAnswer = (profileId: string): Now['answer'] => { try { const kept = localStorage.getItem(answerKey(profileId)); return kept === 'yes' || kept === 'no' ? kept : null; } catch { return null; } };
function answered(answer: 'yes' | 'no') {
  try { if (now.profileId) localStorage.setItem(answerKey(now.profileId), answer); } catch { /* remembered until the app closes */ }
  become({ answer });
}
let installation = '';
function thisInstallation(): string {
  try { installation ||= localStorage.getItem('waka:installation') ?? ''; } catch { /* a new one for this opening */ }
  if (!installation) { installation = crypto.randomUUID(); try { localStorage.setItem('waka:installation', installation); } catch { /* as above */ } }
  return installation;
}
/** 22:00 here, as a minute of the UTC day: all the server learns of where they are. */
export const nightHere = (at = new Date()): number => (((22 * 60 + at.getTimezoneOffset()) % 1440) + 1440) % 1440;

const phoneNotices = async (): Promise<PhoneNotices | null> => isMobileBuild ? (await platformServices().catch(() => null))?.notices ?? null : null;

async function register(notices: PhoneNotices): Promise<void> {
  const profileId = now.profileId;
  await notices.register(t(readStoredLocale(), 'noticesName'), token => {
    if (now.profileId !== profileId || now.answer !== 'yes') return;
    /* Not reached: asked again when they come back to the app. */
    void tellThisPhone({ installation: thisInstallation(), platform: notices.platform, token, night: nightHere() }).then(() => { told = true; }, () => undefined);
  }).catch(() => undefined);
}

/** Who is signed in now, or nobody. Again whenever they come back to the app:
    somebody may have arrived, and the phone's own settings may have changed. */
export async function noticesFor(profileId: string | null): Promise<void> {
  if (!isMobileBuild) return;
  if (profileId !== now.profileId) { told = false; off = false; become({ ...NOBODY, profileId, answer: profileId ? readAnswer(profileId) : null }); }
  const mine = ++round, notices = profileId ? await phoneNotices() : null;
  if (!notices) return;
  const phone = await notices.permission().catch(() => null);
  if (mine !== round) return;
  become({ phone });
  if (now.answer === 'yes' && phone === 'yes') { if (!told) await register(notices); return; }
  if (off) return;
  const somebody = await anybodyToHearFrom();
  if (mine !== round) return;
  off = somebody === 'off';
  become({ somebody: somebody === true });
}

/** From their press, and only from it. */
export async function takeNotices(): Promise<void> {
  const notices = await phoneNotices();
  if (!notices || !now.profileId) return;
  const profileId = now.profileId, phone = await notices.ask().catch(() => 'no' as const);
  if (now.profileId !== profileId) return;
  become({ phone });
  answered(phone === 'yes' ? 'yes' : 'no');
  if (phone === 'yes') await register(notices);
}
export function declineNotices(): void { answered('no'); }
export async function endNotices(): Promise<void> {
  answered('no'); told = false;
  const notices = await phoneNotices();
  await Promise.allSettled([forgetThisPhone(thisInstallation()), notices?.unregister()]);
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** Where a pressed notice goes. It carries a talk's id and nothing else. This is
    the ONE place that knows the talk's address: `readViewLocation` reads an
    `open` it has no page for as home, so until talks have one it opens home. */
function placeOfNotice(data: unknown): string {
  const id = (data as { chatId?: unknown } | null | undefined)?.chatId;
  return typeof id === 'string' && UUID.test(id) ? `/?open=talk&talk=${id}` : '/';
}
export async function listenForNotices(go: (path: string) => void): Promise<() => void> {
  return await (await phoneNotices())?.onPress(data => go(placeOfNotice(data))) ?? (() => undefined);
}

const current = () => now;
/** Whether WAKA may say its one line now. */
export function useNoticesOffer(): boolean {
  const { somebody, answer, phone } = useSyncExternalStore(subscribe, current);
  return somebody && answer === null && (phone === 'ask' || phone === 'yes');
}
/** For Settings. Null: nothing here to be told. "phone": only the phone's own settings can. */
export function useNoticesState(): 'on' | 'off' | 'phone' | null {
  const { somebody, answer, phone } = useSyncExternalStore(subscribe, current);
  if (phone === null || !somebody && answer !== 'yes') return null;
  return phone === 'no' ? 'phone' : answer === 'yes' && phone === 'yes' ? 'on' : 'off';
}
